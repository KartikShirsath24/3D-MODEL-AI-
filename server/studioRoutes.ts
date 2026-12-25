import express from 'express';
import fs from 'fs';
import path from 'path';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import { compileBlueprintToSceneIR, compileFlagshipVillaIR } from '../src/data/sceneIRCompiler';
import type { ArchitecturalBlueprint, InteriorThemeId } from '../src/data/blueprintTypes';
import type { RenderTier } from '../src/data/sceneIR';

const execFileAsync = promisify(execFile);

interface RenderJob {
  id: string;
  projectName: string;
  tier: RenderTier;
  status: 'queued' | 'running' | 'completed' | 'failed';
  createdAt: string;
  finishedAt?: string;
  outputDir: string;
  error?: string;
  renders?: Array<{ id: string; label: string; url: string; sizeBytes: number }>;
  glbUrl?: string;
  blendPath?: string;
  qc?: Record<string, unknown>;
  logTail: string[];
}

const renderJobs = new Map<string, RenderJob>();
const OUTPUT_ROOT = path.resolve(process.cwd(), 'blender', 'output', 'jobs');
const PROJECTS_FILE = path.resolve(process.cwd(), 'data', 'projects.json');

function safeJobId(id: string): boolean {
  return /^[a-z0-9-]+$/i.test(id) && id.length <= 48;
}

function safeFileName(name: string): boolean {
  return /^[a-z0-9_.-]+$/i.test(name) && !name.includes('..') && name.length <= 64;
}

async function detectEngineCapabilities() {
  let blenderInstalled = false;
  let blenderVersion = '';
  let pythonInstalled = false;
  let ifcAvailable = false;

  try {
    const { stdout } = await execFileAsync('blender', ['--version'], { timeout: 5000 });
    blenderInstalled = true;
    blenderVersion = stdout.split('\n')[0]?.trim() || 'Blender';
  } catch {
    blenderInstalled = false;
  }

  try {
    await execFileAsync('python3', ['--version'], { timeout: 5000 });
    pythonInstalled = true;
    try {
      await execFileAsync('python3', ['-c', 'import ifcopenshell'], { timeout: 5000 });
      ifcAvailable = true;
    } catch {
      ifcAvailable = false;
    }
  } catch {
    pythonInstalled = false;
  }

  return {
    blenderInstalled,
    blenderVersion,
    pythonInstalled,
    ifcAvailable,
    higgsfieldConfigured: Boolean(process.env.HIGGSFIELD_API_KEY && process.env.HIGGSFIELD_API_ENDPOINT),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    supportedTiers: ['preview', 'professional', 'ultra'] as const,
  };
}

function loadPersistedProjects(): ArchitecturalBlueprint[] {
  try {
    if (!fs.existsSync(PROJECTS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(PROJECTS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed.slice(0, 50) : [];
  } catch {
    return [];
  }
}

function savePersistedProjects(projects: ArchitecturalBlueprint[]) {
  fs.mkdirSync(path.dirname(PROJECTS_FILE), { recursive: true });
  fs.writeFileSync(PROJECTS_FILE, JSON.stringify(projects.slice(0, 50), null, 2));
}

export function createStudioRouter() {
  const router = express.Router();
  const bodyParser = express.json({ limit: '4mb' });

  // 1. Live engine capability probe
  router.get('/engine-status', async (_req, res) => {
    const caps = await detectEngineCapabilities();
    res.json(caps);
  });

  // 2. Compile blueprint (or flagship villa) to canonical Scene IR v1.0
  router.post('/scene-ir', bodyParser, (req, res) => {
    try {
      const bp = (req.body?.blueprint as ArchitecturalBlueprint | null) ?? null;
      const tierRaw = String(req.body?.tier ?? 'professional');
      const tier: RenderTier =
        tierRaw === 'preview' || tierRaw === 'ultra' ? tierRaw : 'professional';
      const theme = (req.body?.theme as InteriorThemeId | undefined) ?? 'ivory-walnut';
      const activeTowerFloor = Number.isFinite(Number(req.body?.activeTowerFloor))
        ? Number(req.body.activeTowerFloor)
        : undefined;
      const ir = bp
        ? compileBlueprintToSceneIR(bp, { tier, theme, activeTowerFloor })
        : compileFlagshipVillaIR(theme, 'golden', tier);
      res.json({ ir });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to compile Scene IR.' });
    }
  });

  // 3. Independent AI QC inspection via qc/inspector.py
  router.post('/qc-inspect', bodyParser, async (req, res) => {
    try {
      const bp = (req.body?.blueprint as ArchitecturalBlueprint | null) ?? null;
      const ir =
        req.body?.ir && typeof req.body.ir === 'object'
          ? req.body.ir
          : compileBlueprintToSceneIR(bp, { tier: 'preview' });
      const tmpDir = path.resolve(process.cwd(), '.qc_cache');
      fs.mkdirSync(tmpDir, { recursive: true });
      const tmpFile = path.join(tmpDir, `ir-${Date.now()}.json`);
      fs.writeFileSync(tmpFile, JSON.stringify(ir, null, 2));
      try {
        const { stdout } = await execFileAsync('python3', ['qc/inspector.py', '--ir', tmpFile], {
          timeout: 15000,
        });
        res.json({ report: JSON.parse(stdout) });
      } finally {
        fs.rmSync(tmpFile, { force: true });
      }
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'QC inspection failed.' });
    }
  });

  // 4. Higgsfield geometry-locked video manifest export
  router.post('/higgsfield-export', bodyParser, async (req, res) => {
    try {
      const bp = (req.body?.blueprint as ArchitecturalBlueprint | null) ?? null;
      const sequence = String(req.body?.sequence ?? 'cinematic_showcase');
      const ir =
        req.body?.ir && typeof req.body.ir === 'object'
          ? req.body.ir
          : compileBlueprintToSceneIR(bp, { tier: 'professional' });
      const tmpDir = path.resolve(process.cwd(), '.qc_cache');
      fs.mkdirSync(tmpDir, { recursive: true });
      const irFile = path.join(tmpDir, `hf-ir-${Date.now()}.json`);
      const outFile = path.join(tmpDir, `hf-manifest-${Date.now()}.json`);
      fs.writeFileSync(irFile, JSON.stringify(ir, null, 2));
      const renderDir = req.body?.jobId && safeJobId(String(req.body.jobId))
        ? path.join(OUTPUT_ROOT, String(req.body.jobId))
        : path.resolve(process.cwd(), 'blender', 'output', 'villa_v2');
      try {
        const { stdout } = await execFileAsync(
          'python3',
          ['blender/higgsfield_pipeline.py', '--ir', irFile, '--renders', renderDir, '--sequence', sequence, '--out', outFile],
          { timeout: 15000 }
        );
        res.json({ manifest: JSON.parse(stdout) });
      } finally {
        fs.rmSync(irFile, { force: true });
        fs.rmSync(outFile, { force: true });
      }
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Higgsfield manifest export failed.' });
    }
  });

  // 5. Launch real headless Blender Cycles render job
  router.post('/render-job', bodyParser, async (req, res) => {
    const caps = await detectEngineCapabilities();
    if (!caps.blenderInstalled) {
      res.status(503).json({
        error: 'Blender is not installed on this server. Use blender/run_local_windows.ps1 on your workstation or deploy a Blender worker.',
      });
      return;
    }

    const bp = (req.body?.blueprint as ArchitecturalBlueprint | null) ?? null;
    const tierRaw = String(req.body?.tier ?? 'preview');
    const tier: RenderTier =
      tierRaw === 'preview' || tierRaw === 'ultra' ? tierRaw : 'professional';
    const viewsInput = Array.isArray(req.body?.views)
      ? (req.body.views as unknown[]).filter((v): v is string => typeof v === 'string' && /^[a-z_]+$/.test(v)).slice(0, 10)
      : ['exterior_front', 'living_room', 'cutaway'];

    const ir =
      req.body?.ir && typeof req.body.ir === 'object'
        ? req.body.ir
        : compileBlueprintToSceneIR(bp, { tier });

    const jobId = `job-${Date.now().toString(36)}`;
    const outDir = path.join(OUTPUT_ROOT, jobId);
    fs.mkdirSync(outDir, { recursive: true });
    const irPath = path.join(outDir, 'scene_ir.json');
    fs.writeFileSync(irPath, JSON.stringify(ir, null, 2));

    const job: RenderJob = {
      id: jobId,
      projectName: ir.metadata?.name ?? 'Untitled Project',
      tier,
      status: 'running',
      createdAt: new Date().toISOString(),
      outputDir: outDir,
      logTail: [],
    };
    renderJobs.set(jobId, job);

    const args = [
      '--background',
      '--python',
      'blender/build_project.py',
      '--',
      '--ir',
      irPath,
      '--out',
      outDir,
      '--tier',
      tier,
      '--save-blend',
      '--export-glb',
      '--cpu-only',
    ];
    if (viewsInput.length > 0) {
      args.push('--views', viewsInput.join(','));
    }

    const proc = spawn('blender', args, { cwd: process.cwd() });
    const pushLog = (chunk: Buffer) => {
      const lines = chunk.toString().split(/\r?\n/).filter(Boolean);
      job.logTail.push(...lines);
      if (job.logTail.length > 40) job.logTail = job.logTail.slice(-40);
    };
    proc.stdout.on('data', pushLog);
    proc.stderr.on('data', pushLog);

    proc.on('close', async (code) => {
      job.finishedAt = new Date().toISOString();
      if (code === 0) {
        const manifestPath = path.join(outDir, 'manifest.json');
        if (fs.existsSync(manifestPath)) {
          try {
            const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
            job.renders = (manifest.renders ?? []).map((r: { id: string; label: string; sizeBytes: number }) => ({
              id: r.id,
              label: r.label,
              url: `/api/renders/${jobId}/${r.id}.png`,
              sizeBytes: r.sizeBytes,
            }));
            if (manifest.exports?.glb) {
              job.glbUrl = `/api/renders/${jobId}/model.glb`;
            }
            if (manifest.exports?.blend) {
              job.blendPath = manifest.exports.blend;
            }
          } catch {
            // Leave metadata partial
          }
        }
        try {
          const { stdout } = await execFileAsync('python3', ['qc/inspector.py', '--ir', irPath, '--renders', outDir], { timeout: 10000 });
          job.qc = JSON.parse(stdout);
        } catch {
          // Optional QC post-pass
        }
        job.status = 'completed';
      } else {
        job.status = 'failed';
        job.error = `Blender exited with code ${code}`;
      }
    });

    res.status(202).json({ job });
  });

  // 6. Poll render job status
  router.get('/render-job/:id', (req, res) => {
    const id = String(req.params.id);
    if (!safeJobId(id)) {
      res.status(400).json({ error: 'Invalid job ID.' });
      return;
    }
    const job = renderJobs.get(id);
    if (!job) {
      res.status(404).json({ error: 'Render job not found.' });
      return;
    }
    res.json({ job });
  });

  // 7. Serve rendered PNGs and synced GLB files safely
  router.get('/renders/:jobId/:file', (req, res) => {
    const { jobId, file } = req.params;
    if (!safeJobId(jobId) || !safeFileName(file)) {
      res.status(400).json({ error: 'Invalid artifact path.' });
      return;
    }
    const full = path.join(OUTPUT_ROOT, jobId, file);
    if (!full.startsWith(OUTPUT_ROOT) || !fs.existsSync(full)) {
      res.status(404).json({ error: 'Rendered file not found.' });
      return;
    }
    res.sendFile(full);
  });

  // 8. Lightweight file-backed project persistence (breaks localStorage 6-item limit)
  router.get('/projects', (_req, res) => {
    res.json({ projects: loadPersistedProjects() });
  });

  router.post('/projects', bodyParser, (req, res) => {
    const bp = req.body?.blueprint as ArchitecturalBlueprint | undefined;
    if (!bp || typeof bp.id !== 'string' || typeof bp.name !== 'string') {
      res.status(400).json({ error: 'Valid blueprint object required.' });
      return;
    }
    const current = loadPersistedProjects();
    const next = [bp, ...current.filter((p) => p.id !== bp.id)].slice(0, 50);
    savePersistedProjects(next);
    res.json({ saved: true, count: next.length });
  });

  return router;
}
