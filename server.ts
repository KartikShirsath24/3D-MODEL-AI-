import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { parseDxfToBlueprint, parseSvgToBlueprint } from './server/cadParser';
import {
  BLENDER_PIPELINE_MODULES,
  buildBlenderStudioZipEntries,
  PBR_MATERIAL_CATALOG,
  RENDER_PRESETS,
  type BlenderRenderPreset,
} from './server/blenderEngine';
import { createZipBuffer } from './server/zipWriter';
import { runArchitectBrain } from './src/scene/architectBrain';
import { solveCanonicalBuilding } from './src/scene/canonicalSolver';
import { runArchitectAgent, type IncomingAgentMessage } from './server/architectAgent';
import type { ArchitecturalBlueprint } from './src/data/blueprintTypes';

const ARCHITECT_BRAIN_RULES =
  'Mandatory Spatial & BIM Engineering Rules: ' +
  '(1) Public/Private Zoning — place living, dining, kitchen, foyer, and study on Level 1; stack primary-bedroom, bedrooms, lounge, and primary ensuite bath on Level 2 (never leave Level 2 empty on a 2-story plan, never assign Level 2 rooms on a 1-story plan). ' +
  '(2) Unobstructed Arrival & Stair Clearance — keep the centered North front entry door completely clear (>= 1.6m arrival corridor); reserve the East side of the foyer for the +Z stair run with full upper-slab cutout, >= 2.05m headroom, risers 16-22cm, and solid riser connections. ' +
  '(3) Realistic Code Dimensions — envelope width 11.6-18.0m, depth 8.2-12.0m, wallHeight 2.9-3.6m; respect minimum clear room widths (living >= 3.6m, dining >= 3.0m, kitchen >= 2.6m, bedroom >= 2.8m, bathroom >= 2.0m) so rooms never become slivers or pinch doorways. ' +
  '(4) Ceiling & Soffit Separation — interior room ceilings must stay clean matte white plaster; cedar timber soffits belong exclusively on exterior cantilevered eaves/overhangs (zero coplanar Z-fighting). ' +
  '(5) Wet-Wall Stacking & Door Swings — align bathrooms near kitchens where practical, place framed doors 0.90-1.18m wide clear of feature walls and fixtures. ' +
  '(6) Refined Palette — muted architectural hex colors (no neon), high-craft materials (matte lime plaster, warm oak/walnut/cedar, anodized warm bronze, honed limestone/marble).';

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.disable('x-powered-by');
const smallJsonParser = express.json({ limit: '16kb' });

// Shared server-side Gemini client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function isTransientAiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  return /429|500|502|503|504|rate limit|overloaded|fetch failed|ECONNRESET|ETIMEDOUT|socket hang up/i.test(msg);
}

async function callWithRetry<T>(fn: () => Promise<T>, timeoutMs = 55_000): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('AI request timed out. Please try again.')), timeoutMs);
      });
      const out = await Promise.race([fn(), timeoutPromise]);
      if (timer) clearTimeout(timer);
      return out;
    } catch (err) {
      if (timer) clearTimeout(timer);
      if (attempt === 0 && isTransientAiError(err)) {
        await new Promise((r) => setTimeout(r, 900));
        continue;
      }
      throw err;
    }
  }
  throw new Error('AI service is temporarily unavailable.');
}

const VALID_STYLES = new Set([
  'modern-pavilion',
  'coastal-villa',
  'scandinavian-gable',
  'desert-courtyard',
  'urban-loft',
  'luxury-tower',
]);
const VALID_BUILDING_KINDS = new Set(['villa', 'tower']);
const VALID_INTERIOR_THEMES = new Set(['ivory-walnut', 'warm-oak', 'dark-obsidian']);
const VALID_ROOFS = new Set(['flat', 'gable', 'shed']);
const VALID_CLADDING = new Set(['cedar', 'concrete', 'plasterDark', 'walnut']);
const VALID_FLOORING = new Set(['oak', 'travertine', 'concrete', 'marble']);
const VALID_LIGHTING = new Set(['morning', 'noon', 'golden', 'dusk', 'night']);
const VALID_ROOM_TYPES = new Set([
  'living',
  'dining',
  'kitchen',
  'primary-bedroom',
  'bedroom',
  'bathroom',
  'study',
  'lounge',
  'foyer',
  'verandah',
  'balcony',
  'utility',
  'parking',
]);

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function safeHex(v: unknown, fallback: string): string {
  if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim())) {
    return v.trim();
  }
  return fallback;
}

function safeStr(v: unknown, maxLen: number, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  const cleaned = v.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return cleaned.length > 0 ? cleaned.slice(0, maxLen) : fallback;
}

function sanitizeBlueprint(raw: Record<string, unknown>) {
  const stories: 1 | 2 = Number(raw.stories) === 1 ? 1 : 2;
  const paletteRaw =
    raw.palette && typeof raw.palette === 'object'
      ? (raw.palette as Record<string, unknown>)
      : {};
  const featuresRaw =
    raw.features && typeof raw.features === 'object'
      ? (raw.features as Record<string, unknown>)
      : {};

  const roomsInput = Array.isArray(raw.rooms) ? raw.rooms : [];
  const rooms = roomsInput
    .slice(0, 10)
    .map((item, idx) => {
      const r =
        item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      const type =
        typeof r.type === 'string' && VALID_ROOM_TYPES.has(r.type)
          ? r.type
          : idx === 0
            ? 'living'
            : 'bedroom';
      const level: 1 | 2 = stories === 1 ? 1 : Number(r.level) === 2 ? 2 : 1;
      let cadRect: [number, number, number, number] | undefined;
      if (Array.isArray(r.cadRect) && r.cadRect.length === 4) {
        const vals = r.cadRect.map((n) => Number(n));
        if (vals.every((n) => Number.isFinite(n))) {
          const x1 = clampNum(Math.min(vals[0], vals[2]), -9.5, 9.5, -2);
          const x2 = clampNum(Math.max(vals[0], vals[2]), -9.5, 9.5, 2);
          const z1 = clampNum(Math.min(vals[1], vals[3]), -6.5, 6.5, -2);
          const z2 = clampNum(Math.max(vals[1], vals[3]), -6.5, 6.5, 2);
          if (x2 - x1 >= 1.2 && z2 - z1 >= 1.2) {
            cadRect = [
              Math.round(x1 * 100) / 100,
              Math.round(z1 * 100) / 100,
              Math.round(x2 * 100) / 100,
              Math.round(z2 * 100) / 100,
            ];
          }
        }
      }
      return {
        id: safeStr(r.id, 32, `room-${idx + 1}`).toLowerCase().replace(/[^a-z0-9-]/g, '-'),
        name: safeStr(r.name, 40, `Room ${idx + 1}`),
        shortLabel: safeStr(r.shortLabel, 14, `Room ${idx + 1}`),
        level,
        type,
        description: safeStr(
          r.description,
          160,
          'Thoughtfully proportioned interior space with natural daylight.'
        ),
        ...(cadRect ? { cadRect } : {}),
      };
    });

  // Ensure sensible minimum room mix so the 3D floorplan always feels rich
  if (rooms.length < 3) {
    rooms.push(
      {
        id: 'living',
        name: 'Living Room',
        shortLabel: 'Living',
        level: 1,
        type: 'living',
        description: 'Open-plan living room framed by generous architectural glazing.',
      },
      {
        id: 'dining',
        name: 'Dining Room',
        shortLabel: 'Dining',
        level: 1,
        type: 'dining',
        description: 'Bright dining zone opening onto the terrace.',
      },
      {
        id: 'kitchen',
        name: 'Kitchen & Island',
        shortLabel: 'Kitchen',
        level: 1,
        type: 'kitchen',
        description: 'Custom cabinetry with waterfall marble island.',
      }
    );
  }

  const rawWalls = Array.isArray(raw.cadWalls) ? raw.cadWalls : [];
  const cadWalls = rawWalls
    .slice(0, 480)
    .map((seg) => {
      const s = seg && typeof seg === 'object' ? (seg as Record<string, unknown>) : null;
      if (!s) return null;
      const x1 = clampNum(s.x1, -10, 10, NaN);
      const z1 = clampNum(s.z1, -7, 7, NaN);
      const x2 = clampNum(s.x2, -10, 10, NaN);
      const z2 = clampNum(s.z2, -7, 7, NaN);
      if (![x1, z1, x2, z2].every(Number.isFinite)) return null;
      if (Math.hypot(x2 - x1, z2 - z1) < 0.2) return null;
      return {
        x1: Math.round(x1 * 100) / 100,
        z1: Math.round(z1 * 100) / 100,
        x2: Math.round(x2 * 100) / 100,
        z2: Math.round(z2 * 100) / 100,
        thickness: Math.round(clampNum(s.thickness, 0.08, 0.45, 0.16) * 100) / 100,
        level: Number(s.level) === 2 && stories === 2 ? (2 as const) : (1 as const),
      };
    })
    .filter((w): w is NonNullable<typeof w> => w !== null);

  const buildingKind: 'villa' | 'tower' =
    raw.buildingKind === 'tower' || raw.style === 'luxury-tower' ? 'tower' : 'villa';
  const towerFloors =
    buildingKind === 'tower'
      ? Math.round(clampNum(raw.towerFloors, 4, 16, 12))
      : undefined;
  const interiorTheme: 'ivory-walnut' | 'warm-oak' | 'dark-obsidian' =
    typeof raw.interiorTheme === 'string' && VALID_INTERIOR_THEMES.has(raw.interiorTheme)
      ? (raw.interiorTheme as 'ivory-walnut' | 'warm-oak' | 'dark-obsidian')
      : 'ivory-walnut';

  return {
    id: `bp-${Date.now().toString(36)}`,
    name: safeStr(raw.name, 48, buildingKind === 'tower' ? 'Skyline Residences' : 'Custom Residence'),
    tagline: safeStr(raw.tagline, 64, 'AI-Generated Architectural Plan'),
    style:
      typeof raw.style === 'string' && VALID_STYLES.has(raw.style)
        ? raw.style
        : buildingKind === 'tower'
          ? 'luxury-tower'
          : 'modern-pavilion',
    buildingKind,
    ...(towerFloors ? { towerFloors } : {}),
    interiorTheme,
    stories,
    footprintWidth: Math.round(clampNum(raw.footprintWidth, 11.0, 17.5, 14.5) * 10) / 10,
    footprintDepth: Math.round(clampNum(raw.footprintDepth, 7.6, 11.6, 9.6) * 10) / 10,
    wallHeight: Math.round(clampNum(raw.wallHeight, 2.9, 3.6, 3.2) * 10) / 10,
    roofType:
      typeof raw.roofType === 'string' && VALID_ROOFS.has(raw.roofType)
        ? raw.roofType
        : 'flat',
    palette: {
      exteriorWall: safeHex(paletteRaw.exteriorWall, '#ece6da'),
      accentCladding:
        typeof paletteRaw.accentCladding === 'string' &&
        VALID_CLADDING.has(paletteRaw.accentCladding)
          ? paletteRaw.accentCladding
          : 'cedar',
      roofColor: safeHex(paletteRaw.roofColor, '#3b3e42'),
      flooring:
        typeof paletteRaw.flooring === 'string' &&
        VALID_FLOORING.has(paletteRaw.flooring)
          ? paletteRaw.flooring
          : 'marble',
      lightingPreset:
        typeof paletteRaw.lightingPreset === 'string' &&
        VALID_LIGHTING.has(paletteRaw.lightingPreset)
          ? paletteRaw.lightingPreset
          : 'golden',
    },
    features: {
      hasPool: Boolean(featuresRaw.hasPool ?? true),
      hasSolar: Boolean(featuresRaw.hasSolar ?? true),
      hasSkylight: Boolean(featuresRaw.hasSkylight ?? true),
      hasBalcony: stories === 2 && Boolean(featuresRaw.hasBalcony ?? true),
      hasSkylineView: Boolean(featuresRaw.hasSkylineView ?? buildingKind === 'tower'),
      treeCount: Math.round(clampNum(featuresRaw.treeCount, 4, 12, 8)),
    },
    rooms,
    ...(cadWalls.length > 0 ? { cadWalls } : {}),
  };
}

const BLUEPRINT_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Refined architectural name for the home.' },
    tagline: { type: 'string', description: 'Short 3-6 word architectural tagline.' },
    style: {
      type: 'string',
      enum: [
        'modern-pavilion',
        'coastal-villa',
        'scandinavian-gable',
        'desert-courtyard',
        'urban-loft',
        'luxury-tower',
      ],
    },
    buildingKind: {
      type: 'string',
      enum: ['villa', 'tower'],
      description: 'Use "tower" for apartment high-rises/multi-story residential towers, otherwise "villa".',
    },
    towerFloors: {
      type: 'integer',
      description: 'For towers only, total floor count between 4 and 16.',
    },
    interiorTheme: {
      type: 'string',
      enum: ['ivory-walnut', 'warm-oak', 'dark-obsidian'],
      description: 'High-end interior finish palette. Prefer ivory-walnut for bright Calacatta marble luxury.',
    },
    stories: { type: 'integer', description: '1 or 2 stories (use 2 for towers).' },
    footprintWidth: { type: 'number', description: 'Width in meters between 11.5 and 17.5.' },
    footprintDepth: { type: 'number', description: 'Depth in meters between 8.0 and 11.5.' },
    wallHeight: { type: 'number', description: 'Ceiling height in meters between 2.9 and 3.6.' },
    roofType: { type: 'string', enum: ['flat', 'gable', 'shed'] },
    palette: {
      type: 'object',
      properties: {
        exteriorWall: { type: 'string', description: 'Hex color string e.g. #efe9de.' },
        accentCladding: { type: 'string', enum: ['cedar', 'concrete', 'plasterDark', 'walnut'] },
        roofColor: { type: 'string', description: 'Hex color string e.g. #34383d.' },
        flooring: { type: 'string', enum: ['oak', 'travertine', 'concrete', 'marble'] },
        lightingPreset: { type: 'string', enum: ['morning', 'noon', 'golden', 'dusk', 'night'] },
      },
      required: ['exteriorWall', 'accentCladding', 'roofColor', 'flooring', 'lightingPreset'],
    },
    features: {
      type: 'object',
      properties: {
        hasPool: { type: 'boolean' },
        hasSolar: { type: 'boolean' },
        hasSkylight: { type: 'boolean' },
        hasBalcony: { type: 'boolean' },
        hasSkylineView: { type: 'boolean' },
        treeCount: { type: 'integer' },
      },
      required: ['hasPool', 'hasSolar', 'hasSkylight', 'hasBalcony', 'treeCount'],
    },
    rooms: {
      type: 'array',
      description: '4 to 9 rooms matching the user request. Keep level 1 rooms first.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          shortLabel: { type: 'string' },
          level: { type: 'integer', description: '1 or 2' },
          type: {
            type: 'string',
            enum: [
              'living',
              'dining',
              'kitchen',
              'primary-bedroom',
              'bedroom',
              'bathroom',
              'study',
              'lounge',
              'foyer',
            ],
          },
          description: { type: 'string' },
        },
        required: ['id', 'name', 'shortLabel', 'level', 'type', 'description'],
      },
    },
  },
  required: [
    'name',
    'tagline',
    'style',
    'stories',
    'footprintWidth',
    'footprintDepth',
    'wallHeight',
    'roofType',
    'palette',
    'features',
    'rooms',
  ],
};

app.post('/api/generate-plan', smallJsonParser, async (req, res) => {
  try {
    const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!rawPrompt || rawPrompt.length < 4) {
      res.status(400).json({ error: 'Please describe the building you want to generate.' });
      return;
    }
    const prompt = rawPrompt.slice(0, 600);
    const preferredStories =
      req.body?.stories === 1 || req.body?.stories === 2 ? req.body.stories : null;
    const preferredPool =
      typeof req.body?.hasPool === 'boolean' ? req.body.hasPool : null;
    const preferredKind =
      typeof req.body?.buildingKind === 'string' && VALID_BUILDING_KINDS.has(req.body.buildingKind)
        ? (req.body.buildingKind as 'villa' | 'tower')
        : null;
    const preferredTheme =
      typeof req.body?.interiorTheme === 'string' && VALID_INTERIOR_THEMES.has(req.body.interiorTheme)
        ? (req.body.interiorTheme as 'ivory-walnut' | 'warm-oak' | 'dark-obsidian')
        : null;

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured yet in Settings > Secrets.',
      });
      return;
    }

    const constraints: string[] = [];
    if (preferredKind) constraints.push(`buildingKind must be "${preferredKind}".`);
    if (preferredTheme) constraints.push(`interiorTheme must be "${preferredTheme}".`);
    if (preferredStories && preferredKind !== 'tower') {
      constraints.push(`Stories must be exactly ${preferredStories}.`);
    }
    if (preferredPool !== null) constraints.push(`hasPool must be ${preferredPool}.`);

    const interaction = await callWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          `You are a Principal Residential Architect and BIM Spatial Engineer creating structurally sound, code-compliant JSON specifications for a high-detail real-time 3D architectural viewer and Blender Cycles engine. Every design automatically receives luxury interior craftsmanship (backlit Calacatta marble TV feature wall, fluted walnut slat panels with LED seams, cove ceiling lighting, floating two-tone media console, stainless steel modern kitchen). Set buildingKind to "tower" and style to "luxury-tower" with towerFloors (8 to 16) whenever the user mentions high-rise, skyscraper, apartment building, tower, condo, or multi-floor residential complex; otherwise use "villa". Prefer glossy "marble" flooring and "ivory-walnut" theme for bright modern luxury requests, and set hasSkylineView=true for urban towers/lofts. ${ARCHITECT_BRAIN_RULES}`,
        input: `${prompt}${constraints.length ? `\nConstraints: ${constraints.join(' ')}` : ''}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: BLUEPRINT_SCHEMA,
        },
        generation_config: {
          thinking_level: 'medium',
        },
        store: false,
      })
    );

    const jsonText = interaction.output_text?.trim();
    if (!jsonText) {
      res.status(502).json({ error: 'The model returned an empty design specification.' });
      return;
    }

    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const blueprint = sanitizeBlueprint(parsed);

    if (preferredKind === 'tower') {
      blueprint.buildingKind = 'tower';
      blueprint.style = 'luxury-tower';
      blueprint.towerFloors = blueprint.towerFloors ?? 12;
      blueprint.features.hasSkylineView = true;
    } else if (preferredKind === 'villa') {
      blueprint.buildingKind = 'villa';
      delete blueprint.towerFloors;
    }
    if (preferredTheme) {
      blueprint.interiorTheme = preferredTheme;
    }
    if (preferredStories && blueprint.buildingKind !== 'tower') {
      blueprint.stories = preferredStories;
      if (preferredStories === 1) {
        blueprint.rooms = blueprint.rooms.map((r) => ({ ...r, level: 1 as const }));
        blueprint.features.hasBalcony = false;
      }
    }
    if (preferredPool !== null) {
      blueprint.features.hasPool = preferredPool;
    }

    const { blueprint: auditedBlueprint } = solveCanonicalBuilding(blueprint as ArchitecturalBlueprint);
    res.json({ blueprint: auditedBlueprint });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to generate building plan.';
    const status =
      /API_KEY_INVALID|400/.test(message)
        ? 400
        : /PERMISSION_DENIED|403/.test(message)
          ? 403
          : /RESOURCE_EXHAUSTED|429/.test(message)
            ? 429
            : 500;
    console.error('[generate-plan error]', message);
    res.status(status).json({ error: message });
  }
});

const MAX_CAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_CAD_EXTS = new Set(['dxf', 'svg', 'json', 'png', 'jpg', 'jpeg', 'webp', 'pdf']);

function verifyMagicBytes(buf: Buffer, ext: string): boolean {
  if (ext === 'png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (ext === 'jpg' || ext === 'jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === 'webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (ext === 'pdf') {
    return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return true;
}

const cadJsonParser = express.json({ limit: '8mb' });

app.post('/api/import-cad', cadJsonParser, async (req, res) => {
  try {
    const rawName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';
    const rawData = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 300) : '';
    const preferredStories =
      req.body?.stories === 1 || req.body?.stories === 2 ? req.body.stories : null;
    const preferredPool =
      typeof req.body?.hasPool === 'boolean' ? req.body.hasPool : null;

    if (!rawName || !rawData) {
      res.status(400).json({ error: 'Please select a CAD or floor plan file to import.' });
      return;
    }

    const cleanFileName = safeStr(path.basename(rawName), 64, 'cad-plan');
    const ext = cleanFileName.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_CAD_EXTS.has(ext)) {
      res.status(415).json({
        error: 'Supported formats are DXF, SVG, JSON, PNG, JPG, WebP, and PDF floor plans.',
      });
      return;
    }

    // Strip optional data-URL prefix cleanly
    const b64Payload = rawData.includes(',') ? rawData.split(',').pop()!.trim() : rawData;
    const fileBuf = Buffer.from(b64Payload, 'base64');
    if (fileBuf.length === 0) {
      res.status(400).json({ error: 'The uploaded file appears empty or unreadable.' });
      return;
    }
    if (fileBuf.length > MAX_CAD_BYTES) {
      res.status(413).json({ error: 'File is larger than 5 MB. Please upload a smaller drawing.' });
      return;
    }

    // 1. AutoCAD ASCII DXF vector import
    if (ext === 'dxf') {
      const text = fileBuf.toString('utf8');
      if (text.includes('\u0000')) {
        res.status(415).json({
          error: 'Binary DXF files are not supported yet. Please export as ASCII DXF, SVG, PNG, or PDF.',
        });
        return;
      }
      const parsed = parseDxfToBlueprint(text, {
        fileName: cleanFileName,
        stories: preferredStories,
        hasPool: preferredPool,
      });
      const blueprint = {
        ...sanitizeBlueprint({ ...parsed }),
        cadWalls: parsed.cadWalls,
        cadStats: parsed.cadStats,
        planAnalysis: parsed.planAnalysis,
      };
      const { blueprint: auditedBlueprint } = solveCanonicalBuilding(blueprint as ArchitecturalBlueprint);
      res.json({ blueprint: auditedBlueprint });
      return;
    }

    // 2. Architectural SVG vector import
    if (ext === 'svg') {
      const text = fileBuf.toString('utf8');
      const parsed = parseSvgToBlueprint(text, {
        fileName: cleanFileName,
        stories: preferredStories,
        hasPool: preferredPool,
      });
      const blueprint = {
        ...sanitizeBlueprint({ ...parsed }),
        cadWalls: parsed.cadWalls,
        cadStats: parsed.cadStats,
        planAnalysis: parsed.planAnalysis,
      };
      const { blueprint: auditedBlueprint } = solveCanonicalBuilding(blueprint as ArchitecturalBlueprint);
      res.json({ blueprint: auditedBlueprint });
      return;
    }

    // 3. Atelier Plan JSON blueprint import
    if (ext === 'json') {
      const text = fileBuf.toString('utf8');
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const sanitized = sanitizeBlueprint(parsed);
      const blueprint = {
        ...sanitized,
        ...(preferredStories
          ? {
              stories: preferredStories,
              rooms:
                preferredStories === 1
                  ? sanitized.rooms.map((r) => ({ ...r, level: 1 as const }))
                  : sanitized.rooms,
            }
          : {}),
        features: {
          ...sanitized.features,
          ...(preferredPool !== null ? { hasPool: preferredPool } : {}),
          ...(preferredStories === 1 ? { hasBalcony: false } : {}),
        },
        cadStats: {
          format: 'JSON' as const,
          fileName: cleanFileName,
          wallCount: sanitized.cadWalls?.length ?? 0,
          roomCount: sanitized.rooms.length,
          detectedUnits: 'm',
        },
      };
      const { blueprint: auditedBlueprint } = solveCanonicalBuilding(blueprint as ArchitecturalBlueprint);
      res.json({ blueprint: auditedBlueprint });
      return;
    }

    // 4. Raster CAD drawing / Blueprint Image or PDF — analyzed via Gemini multimodal vision
    if (!verifyMagicBytes(fileBuf, ext)) {
      res.status(415).json({ error: 'The uploaded file content does not match its file extension.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured yet in Settings > Secrets for image/PDF CAD analysis.',
      });
      return;
    }

    const mimeType =
      ext === 'pdf'
        ? 'application/pdf'
        : ext === 'png'
          ? 'image/png'
          : ext === 'webp'
            ? 'image/webp'
            : 'image/jpeg';

    const constraints: string[] = [];
    if (preferredStories) constraints.push(`Stories must be exactly ${preferredStories}.`);
    if (preferredPool !== null) constraints.push(`hasPool must be ${preferredPool}.`);
    if (notes) constraints.push(`User notes: ${notes}`);

    const interaction = await callWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          `You are a licensed Principal Residential Architect and BIM Engineer auditing and extracting an uploaded CAD diagram, blueprint, or floor plan drawing. Extract the building name (or create a fitting one), accurate story count (1 or 2), realistic footprint dimensions in meters (width 11.6-18.0, depth 8.2-12.0), roof type, tasteful material palette matching the style, features (pool, skylight, solar, balcony), and EVERY clearly visible room label with level 1 or 2 and matching room type. Flag missing scales or ambiguous dimensions rather than inventing impossible layouts. ${ARCHITECT_BRAIN_RULES}`,
        input: [
          ext === 'pdf'
            ? {
                type: 'document' as const,
                mime_type: mimeType,
                data: fileBuf.toString('base64'),
              }
            : {
                type: 'image' as const,
                mime_type: mimeType,
                data: fileBuf.toString('base64'),
              },
          {
            type: 'text' as const,
            text: `Convert this uploaded architectural drawing (${cleanFileName}) into a structured 3D residential building blueprint JSON.${constraints.length ? `\n${constraints.join(' ')}` : ''}`,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: BLUEPRINT_SCHEMA,
        },
        generation_config: {
          thinking_level: 'medium',
        },
        store: false,
      })
    );

    const jsonText = interaction.output_text?.trim();
    if (!jsonText) {
      res.status(502).json({ error: 'Could not extract a floor plan from that diagram.' });
      return;
    }

    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const sanitized = sanitizeBlueprint(parsed);

    if (preferredStories) {
      sanitized.stories = preferredStories;
      if (preferredStories === 1) {
        sanitized.rooms = sanitized.rooms.map((r) => ({ ...r, level: 1 as const }));
        sanitized.features.hasBalcony = false;
      }
    }
    if (preferredPool !== null) {
      sanitized.features.hasPool = preferredPool;
    }

    const blueprint = {
      ...sanitized,
      tagline: `Imported ${ext.toUpperCase()} Blueprint · ${sanitized.rooms.length} Rooms`,
      cadStats: {
        format: (ext === 'pdf' ? 'PDF' : 'IMAGE') as 'PDF' | 'IMAGE',
        fileName: cleanFileName,
        wallCount: 0,
        roomCount: sanitized.rooms.length,
        detectedUnits: 'AI-scaled',
      },
      planAnalysis: {
        scaleStatus: 'missing' as const,
        detectedUnits: 'unconfirmed',
        wallThicknessExteriorM: 0.22,
        wallThicknessInteriorM: 0.14,
        elements: {
          doors: sanitized.rooms.length,
          windows: Math.max(4, sanitized.rooms.length),
          columns: sanitized.stories === 2 ? 4 : 2,
          beams: sanitized.stories === 2 ? 2 : 0,
          staircases: sanitized.stories === 2 ? 1 : 0,
          balconies: sanitized.features.hasBalcony ? 1 : 0,
        },
        roomDimensions: sanitized.rooms.map((r) => ({
          name: r.name,
          level: r.level,
          type: r.type,
        })),
        clarificationsNeeded: [
          `Confirm exact overall footprint dimensions (currently estimated at ${sanitized.footprintWidth} × ${sanitized.footprintDepth} m) since raster ${ext.toUpperCase()} files may lack machine-readable scale.`,
          'Verify exterior/interior wall thicknesses, door swing directions, and window sill heights before construction documentation.',
          'Confirm structural column grid and staircase location if not explicitly labeled on the drawing.',
        ],
        notes: `Extracted via Gemini multimodal architectural vision from ${cleanFileName}.`,
      },
    };
    const { blueprint: auditedBlueprint } = solveCanonicalBuilding(blueprint as ArchitecturalBlueprint);
    res.json({ blueprint: auditedBlueprint });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to import CAD file.';
    const status =
      err instanceof SyntaxError ||
      /not supported|no drawable|degenerate|no usable|empty/i.test(message)
        ? 400
        : /API_KEY_INVALID|400/.test(message)
          ? 400
          : /PERMISSION_DENIED|403/.test(message)
            ? 403
            : /RESOURCE_EXHAUSTED|429/.test(message)
              ? 429
              : 500;
    console.error('[import-cad error]', message);
    res.status(status).json({ error: message });
  }
});

const DUAL_FLOOR_SCHEMA = {
  type: 'object',
  properties: {
    floorTitle: { type: 'string' },
    rooms: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          shortLabel: { type: 'string' },
          type: {
            type: 'string',
            enum: [
              'living',
              'dining',
              'kitchen',
              'primary-bedroom',
              'bedroom',
              'bathroom',
              'study',
              'lounge',
              'foyer',
              'verandah',
              'balcony',
              'utility',
              'parking',
            ],
          },
          normX1: { type: 'number', description: 'Left edge normalized 0..1 across floor footprint' },
          normZ1: { type: 'number', description: 'Top/North edge normalized 0..1' },
          normX2: { type: 'number', description: 'Right edge normalized 0..1' },
          normZ2: { type: 'number', description: 'Bottom/South edge normalized 0..1' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          uncertaintyNote: { type: 'string' },
        },
        required: ['name', 'shortLabel', 'type', 'normX1', 'normZ1', 'normX2', 'normZ2', 'confidence'],
      },
    },
    doorCount: { type: 'number' },
    doorSwingNotes: { type: 'array', items: { type: 'string' } },
    windowCount: { type: 'number' },
    hasStaircase: { type: 'boolean' },
    stairX1: { type: 'number' },
    stairZ1: { type: 'number' },
    stairX2: { type: 'number' },
    stairZ2: { type: 'number' },
    balconyCount: { type: 'number' },
    verandahCount: { type: 'number' },
    utilityCount: { type: 'number' },
    parkingCount: { type: 'number' },
    estimatedAspectRatio: {
      type: 'number',
      description: 'Estimated footprint width divided by depth (e.g., 1.25)',
    },
    externalWallNote: { type: 'string' },
    uncertainElements: { type: 'array', items: { type: 'string' } },
    missingInfo: { type: 'array', items: { type: 'string' } },
    notes: { type: 'string' },
  },
  required: ['rooms', 'doorCount', 'windowCount', 'hasStaircase', 'uncertainElements', 'missingInfo'],
};

function sanitizeNormRect(x1: unknown, z1: unknown, x2: unknown, z2: unknown): [number, number, number, number] {
  const a = clampNum(x1, 0, 0.96, 0.05);
  const b = clampNum(z1, 0, 0.96, 0.05);
  const c = clampNum(x2, Math.min(0.99, a + 0.08), 1, Math.min(1, a + 0.25));
  const d = clampNum(z2, Math.min(0.99, b + 0.08), 1, Math.min(1, b + 0.25));
  return [Number(a.toFixed(3)), Number(b.toFixed(3)), Number(c.toFixed(3)), Number(d.toFixed(3))];
}

function sanitizeFloorSummary(raw: Record<string, unknown>, level: 1 | 2) {
  const rawRooms = Array.isArray(raw.rooms) ? raw.rooms : [];
  const rooms = rawRooms.slice(0, 18).map((item, idx) => {
    const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const rawType = typeof r.type === 'string' ? r.type.trim() : 'bedroom';
    const type = VALID_ROOM_TYPES.has(rawType) ? rawType : 'bedroom';
    const conf = r.confidence === 'high' || r.confidence === 'low' ? r.confidence : 'medium';
    const name = safeStr(r.name, 42, `Room ${idx + 1}`);
    return {
      id: `l${level}-r${idx + 1}-${type}`,
      name,
      shortLabel: safeStr(r.shortLabel, 12, name.slice(0, 10)),
      level,
      type,
      normRect: sanitizeNormRect(r.normX1, r.normZ1, r.normX2, r.normZ2),
      confidence: conf as 'high' | 'medium' | 'low',
      uncertaintyNote: typeof r.uncertaintyNote === 'string' && r.uncertaintyNote.trim()
        ? r.uncertaintyNote.trim().slice(0, 140)
        : undefined,
    };
  });

  const hasStair = Boolean(raw.hasStaircase);
  const stairNormRect = hasStair
    ? sanitizeNormRect(raw.stairX1, raw.stairZ1, raw.stairX2, raw.stairZ2)
    : null;

  return {
    level,
    rooms,
    doorCount: Math.round(clampNum(raw.doorCount, 0, 40, rooms.length)),
    doorSwingNotes: Array.isArray(raw.doorSwingNotes)
      ? raw.doorSwingNotes.map((s) => safeStr(s, 100, '')).filter(Boolean).slice(0, 12)
      : [],
    windowCount: Math.round(clampNum(raw.windowCount, 0, 40, Math.max(2, rooms.length))),
    stairNormRect,
    balconyCount: Math.round(clampNum(raw.balconyCount, 0, 10, rooms.filter((r) => r.type === 'balcony').length)),
    verandahCount: Math.round(clampNum(raw.verandahCount, 0, 6, rooms.filter((r) => r.type === 'verandah').length)),
    utilityCount: Math.round(clampNum(raw.utilityCount, 0, 6, rooms.filter((r) => r.type === 'utility').length)),
    parkingCount: Math.round(clampNum(raw.parkingCount, 0, 6, rooms.filter((r) => r.type === 'parking').length)),
    externalWallNote: safeStr(raw.externalWallNote, 140, 'Assumed continuous exterior masonry envelope (unverified scale).'),
    uncertainElements: Array.isArray(raw.uncertainElements)
      ? raw.uncertainElements.map((s) => safeStr(s, 140, '')).filter(Boolean).slice(0, 14)
      : [],
    missingInfo: Array.isArray(raw.missingInfo)
      ? raw.missingInfo.map((s) => safeStr(s, 140, '')).filter(Boolean).slice(0, 14)
      : [],
    notes: typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 260) : undefined,
    aspectRatio: clampNum(raw.estimatedAspectRatio, 0.55, 2.2, 1.3),
  };
}

app.post('/api/reconstruct-dual-plan', cadJsonParser, async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured yet in Settings > Secrets for architectural image analysis.',
      });
      return;
    }

    const splitMode = req.body?.splitMode === 'single' ? 'single' : 'dual';
    const fileName = safeStr(req.body?.fileName, 80, 'floor-plan.jpg');
    const leftRaw = typeof req.body?.groundImageBase64 === 'string' ? req.body.groundImageBase64.trim() : '';
    const rightRaw = typeof req.body?.firstImageBase64 === 'string' ? req.body.firstImageBase64.trim() : '';
    const splitRatio = clampNum(req.body?.splitRatio, 0.25, 0.75, 0.5);
    const exteriorWallMm = Math.round(clampNum(req.body?.exteriorWallMm, 100, 450, 230));
    const interiorWallMm = Math.round(clampNum(req.body?.interiorWallMm, 75, 300, 115));
    const floorHeightM = Number(clampNum(req.body?.floorHeightM, 2.6, 4.2, 3.0).toFixed(2));

    if (!leftRaw) {
      res.status(400).json({ error: 'Ground floor image payload is missing.' });
      return;
    }
    if (splitMode === 'dual' && !rightRaw) {
      res.status(400).json({ error: 'First floor image payload is missing in dual-floor mode.' });
      return;
    }

    const toB64 = (dataUrl: string) => (dataUrl.includes(',') ? dataUrl.split(',').pop()!.trim() : dataUrl);
    const detectMime = (dataUrl: string) =>
      dataUrl.startsWith('data:image/png')
        ? 'image/png'
        : dataUrl.startsWith('data:image/webp')
          ? 'image/webp'
          : 'image/jpeg';

    const analyzeOneFloor = async (imgDataUrl: string, level: 1 | 2) => {
      const label = level === 1 ? 'GROUND FLOOR' : 'FIRST FLOOR';
      const promptText =
        `Analyze this SINGLE ${label} architectural floor plan drawing (${fileName}) INDEPENDENTLY. ` +
        `Do NOT assume another floor matches this layout. ` +
        `Identify every visible room/space with normalized [0..1] bounding coordinates (normX1=left, normZ1=north/top, normX2=right, normZ2=south/bottom) preserving exact relative proportions and spatial positions. ` +
        `Include bedrooms, living, dining, kitchen, bathrooms/toilets, foyer/lobby, verandah, balcony, utility, parking. ` +
        `Count doors (and summarize visible swing directions), windows, balconies, verandah, utility, parking. Locate the staircase normalized rect if visible. ` +
        `CRITICAL HONESTY: Do NOT invent exact metric dimensions if unreadable. Mark low/medium confidence honestly and list every uncertain element and missing piece of architectural info (e.g., unreadable room labels, missing scale, unconfirmed door swings, unclear wall thickness).`;

      const interaction = await callWithRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          system_instruction:
            'You are a licensed Principal Residential Architect performing Stage 1 visual floor-plan audit. Be strictly honest about unreadable text, missing scales, and uncertain elements. Never invent verified dimensions.',
          input: [
            {
              type: 'image' as const,
              mime_type: detectMime(imgDataUrl),
              data: toB64(imgDataUrl),
            },
            { type: 'text' as const, text: promptText },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: DUAL_FLOOR_SCHEMA,
          },
          generation_config: { thinking_level: 'medium' },
          store: false,
        })
      );

      const text = interaction.output_text?.trim();
      if (!text) throw new Error(`Gemini returned empty analysis for ${label}.`);
      return sanitizeFloorSummary(JSON.parse(text) as Record<string, unknown>, level);
    };

    const groundRaw = await analyzeOneFloor(leftRaw, 1);
    let firstRaw: ReturnType<typeof sanitizeFloorSummary>;
    let missingFirstFloorWarning: string | undefined;

    if (splitMode === 'dual') {
      firstRaw = await analyzeOneFloor(rightRaw, 2);
    } else {
      firstRaw = {
        level: 2,
        rooms: [],
        doorCount: 0,
        doorSwingNotes: [],
        windowCount: 0,
        stairNormRect: null,
        balconyCount: 0,
        verandahCount: 0,
        utilityCount: 0,
        parkingCount: 0,
        externalWallNote: 'Single-floor drawing supplied — no First Floor drawing detected.',
        uncertainElements: [],
        missingInfo: ['No separate First Floor drawing was provided; reconstructed as single-storey preview without inventing an upper floor.'],
        notes: undefined,
        aspectRatio: groundRaw.aspectRatio,
      };
      missingFirstFloorWarning =
        'Only one floor drawing was supplied (no separate Right / First Floor layout). Upload a dual-floor side-by-side image to reconstruct both storeys.';
    }

    const aspect = clampNum(groundRaw.aspectRatio, 0.7, 2.0, 1.3);
    const provisionalWidthM = Number(Math.max(10.0, Math.min(18.0, 12.0 * Math.sqrt(aspect))).toFixed(2));
    const provisionalDepthM = Number(Math.max(8.0, Math.min(14.0, provisionalWidthM / aspect)).toFixed(2));

    let stairAlignmentDeltaM: number | null = null;
    let stairAligned: boolean | null = null;
    if (groundRaw.stairNormRect && firstRaw.stairNormRect) {
      const gs = groundRaw.stairNormRect;
      const fs = firstRaw.stairNormRect;
      const gcx = ((gs[0] + gs[2]) * 0.5) * provisionalWidthM;
      const gcz = ((gs[1] + gs[3]) * 0.5) * provisionalDepthM;
      const fcx = ((fs[0] + fs[2]) * 0.5) * provisionalWidthM;
      const fcz = ((fs[1] + fs[3]) * 0.5) * provisionalDepthM;
      stairAlignmentDeltaM = Number(Math.hypot(fcx - gcx, fcz - gcz).toFixed(2));
      stairAligned = stairAlignmentDeltaM <= 0.85;
    }

    const { aspectRatio: _ga, ...groundFloor } = groundRaw;
    const { aspectRatio: _fa, ...firstFloor } = firstRaw;
    void _ga;
    void _fa;

    res.json({
      draft: {
        id: `t001-${Date.now()}`,
        name: fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 36) || 'Reconstructed Residence',
        sourceFileName: fileName,
        splitMode,
        splitRatio,
        groundFloor,
        firstFloor,
        footprintWidthM: provisionalWidthM,
        footprintDepthM: provisionalDepthM,
        exteriorWallMm,
        interiorWallMm,
        floorHeightM,
        calibrationStatus: 'estimated',
        stairAlignmentDeltaM,
        stairAligned,
        missingFirstFloorWarning,
        analyzedAt: new Date().toISOString(),
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Dual-floor analysis failed.';
    console.error('[reconstruct-dual-plan error]', message);
    res.status(500).json({ error: message });
  }
});

function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

app.post('/api/design-for-location', smallJsonParser, async (req, res) => {
  try {
    const rawLat = Number(req.body?.lat);
    const rawLng = Number(req.body?.lng);
    if (
      !Number.isFinite(rawLat) ||
      !Number.isFinite(rawLng) ||
      rawLat < -90 ||
      rawLat > 90 ||
      rawLng < -180 ||
      rawLng > 180
    ) {
      res.status(400).json({ error: 'Please provide valid latitude (-90 to 90) and longitude (-180 to 180).' });
      return;
    }

    const lat = Math.round(rawLat * 100000) / 100000;
    const lng = Math.round(rawLng * 100000) / 100000;
    const stylePref = typeof req.body?.style === 'string' ? safeStr(req.body.style, 32, '') : '';
    const notes = typeof req.body?.notes === 'string' ? safeStr(req.body.notes, 320, '') : '';
    const preferredStories =
      req.body?.stories === 1 || req.body?.stories === 2 ? req.body.stories : null;
    const preferredPool =
      typeof req.body?.hasPool === 'boolean' ? req.body.hasPool : null;

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured yet in Settings > Secrets.',
      });
      return;
    }

    // Step 1: Google Maps Grounding call (never combined with JSON response_format)
    const groundingPrompt = `Provide a concise, factual architectural site brief for building a high-end luxury residence at coordinates (${lat}, ${lng}). Identify the real neighborhood/city/region, nearby landmarks/waterfronts/parks, climate & sun orientation considerations, and authentic local luxury architectural style and materials. Keep it under 180 words in clean plain text without markdown tables.`;

    let briefText = `Site located at ${lat.toFixed(4)}°, ${lng.toFixed(4)}°.`;
    const placesByUrl = new Map<string, { name?: string; url: string }>();

    try {
      const siteInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        input: groundingPrompt,
        tools: [
          {
            type: 'google_maps',
            latitude: lat,
            longitude: lng,
          },
        ],
        store: false,
      });

      if (siteInteraction.output_text?.trim()) {
        briefText = siteInteraction.output_text.trim().slice(0, 1200);
      }

      for (const step of siteInteraction.steps ?? []) {
        if (step.type === 'google_maps_result') {
          for (const resultItem of step.result ?? []) {
            for (const place of resultItem.places ?? []) {
              if (isSafeHttpUrl(place.url) && !placesByUrl.has(place.url)) {
                placesByUrl.set(place.url, {
                  name: typeof place.name === 'string' ? safeStr(place.name, 64, 'Google Maps Place') : undefined,
                  url: place.url,
                });
              }
            }
          }
        } else if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'place_citation' && isSafeHttpUrl(ann.url) && !placesByUrl.has(ann.url)) {
                  placesByUrl.set(ann.url, {
                    name: typeof ann.name === 'string' ? safeStr(ann.name, 64, 'Google Maps Place') : undefined,
                    url: ann.url,
                  });
                } else if (ann.type === 'url_citation' && isSafeHttpUrl(ann.url) && !placesByUrl.has(ann.url)) {
                  placesByUrl.set(ann.url, {
                    name: typeof ann.title === 'string' ? safeStr(ann.title, 64, 'Source') : undefined,
                    url: ann.url,
                  });
                }
              }
            }
          }
        }
      }
    } catch (groundErr: unknown) {
      const gm = groundErr instanceof Error ? groundErr.message : String(groundErr);
      console.error('[design-for-location grounding error]', gm);
      if (/API_KEY_INVALID|PERMISSION_DENIED|RESOURCE_EXHAUSTED|429|403/.test(gm)) {
        throw groundErr;
      }
      // Continue only if grounding itself returned no local map context (e.g., open ocean coordinates)
    }

    const places = Array.from(placesByUrl.values()).slice(0, 6);

    // Step 2: Structured high-end luxury blueprint generation informed by real-world site brief
    const constraints: string[] = [];
    if (stylePref && VALID_STYLES.has(stylePref)) {
      constraints.push(`Architectural style should lean toward ${stylePref}.`);
    }
    if (preferredStories) constraints.push(`Stories must be exactly ${preferredStories}.`);
    if (preferredPool !== null) constraints.push(`hasPool must be ${preferredPool}.`);
    if (notes) constraints.push(`Client preferences: ${notes}`);

    const bpInteraction = await callWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          `You are a Pritzker-level Principal Residential Architect and BIM Engineer designing a flagship bespoke residence or high-rise tower tailored specifically to a real-world site. Every interior includes backlit Calacatta marble TV walls, fluted walnut slat panels, recessed cove ceiling lighting, and modern stainless kitchens. Use buildingKind="tower" and style="luxury-tower" with towerFloors (8..16) for dense urban city parcels/apartments, otherwise "villa". Use authentic architectural roof geometry, muted material hex palette, ideal lighting preset, and 6 to 9 well-proportioned rooms. ${ARCHITECT_BRAIN_RULES}`,
        input: `Site Coordinates: ${lat}, ${lng}\n\nReal-World Site Brief:\n${briefText}${constraints.length ? `\n\nDesign Constraints:\n${constraints.join(' ')}` : ''}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: BLUEPRINT_SCHEMA,
        },
        generation_config: {
          thinking_level: 'medium',
        },
        store: false,
      })
    );

    const jsonText = bpInteraction.output_text?.trim();
    if (!jsonText) {
      res.status(502).json({ error: 'Unable to produce a residence design for those coordinates.' });
      return;
    }

    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const sanitized = sanitizeBlueprint(parsed);

    if (preferredStories) {
      sanitized.stories = preferredStories;
      if (preferredStories === 1) {
        sanitized.rooms = sanitized.rooms.map((r) => ({ ...r, level: 1 as const }));
        sanitized.features.hasBalcony = false;
      }
    }
    if (preferredPool !== null) {
      sanitized.features.hasPool = preferredPool;
    }

    // Build concise clean rationale from first 2 sentences of briefText
    const cleanBrief = briefText.replace(/\*\*/g, '').replace(/#+\s*/g, '').trim();
    const firstSentence = cleanBrief.split(/(?<=[.!?])\s+/)[0] ?? cleanBrief.slice(0, 140);
    const locationTitle = firstSentence.slice(0, 96);

    const blueprint = {
      ...sanitized,
      siteContext: {
        lat,
        lng,
        locationTitle,
        briefText: cleanBrief,
        architectRationale: `Tailored to ${lat.toFixed(4)}°, ${lng.toFixed(4)}° with ${sanitized.palette.accentCladding} cladding, ${sanitized.palette.flooring} floors, and a ${sanitized.roofType} roof profile.`,
        places,
      },
    };

    const { blueprint: auditedBlueprint } = solveCanonicalBuilding(blueprint as ArchitecturalBlueprint);
    res.json({ blueprint: auditedBlueprint });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to design residence for this site.';
    const status =
      /API_KEY_INVALID|400/.test(message)
        ? 400
        : /PERMISSION_DENIED|403/.test(message)
          ? 403
          : /RESOURCE_EXHAUSTED|429/.test(message)
            ? 429
            : 500;
    console.error('[design-for-location error]', message);
    res.status(status).json({ error: message });
  }
});

// SSRF-safe allowlisted open tile proxy so Three.js CanvasTexture remains same-origin
// (preserves PNG snapshot export without canvas tainting). Never accepts user URLs/hosts.
const TILE_LAYERS = {
  satellite: {
    maxZ: 18,
    buildUrl: (z: number, x: number, y: number) =>
      `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  },
  sentinel: {
    maxZ: 14,
    buildUrl: (z: number, x: number, y: number) =>
      `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/${z}/${y}/${x}.jpg`,
  },
  streets: {
    maxZ: 18,
    buildUrl: (z: number, x: number, y: number) =>
      `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
  },
} as const;

type TileLayerKey = keyof typeof TILE_LAYERS;

app.get('/api/site-tile', async (req, res) => {
  const layerParam = typeof req.query.layer === 'string' ? req.query.layer : '';
  if (!Object.prototype.hasOwnProperty.call(TILE_LAYERS, layerParam)) {
    res.status(400).json({ error: 'Invalid tile layer.' });
    return;
  }
  const layer = layerParam as TileLayerKey;
  const spec = TILE_LAYERS[layer];

  const zRaw = typeof req.query.z === 'string' ? req.query.z : '';
  const xRaw = typeof req.query.x === 'string' ? req.query.x : '';
  const yRaw = typeof req.query.y === 'string' ? req.query.y : '';
  if (!/^\d{1,2}$/.test(zRaw) || !/^\d{1,7}$/.test(xRaw) || !/^\d{1,7}$/.test(yRaw)) {
    res.status(400).json({ error: 'Tile coordinates must be non-negative integers.' });
    return;
  }

  const z = Number.parseInt(zRaw, 10);
  const x = Number.parseInt(xRaw, 10);
  const y = Number.parseInt(yRaw, 10);
  const maxIndex = Math.pow(2, z) - 1;
  if (z < 0 || z > spec.maxZ || x < 0 || x > maxIndex || y < 0 || y > maxIndex) {
    res.status(400).json({ error: 'Tile coordinates are out of range.' });
    return;
  }

  const url = spec.buildUrl(z, x, y);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);

  try {
    const upstream = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'AtelierPlan/1.0' },
    });
    clearTimeout(timeoutId);

    if (!upstream.ok) {
      res.status(502).json({ error: 'Imagery tile temporarily unavailable.' });
      return;
    }

    const contentType = upstream.headers.get('content-type') || '';
    if (!contentType.startsWith('image/')) {
      res.status(502).json({ error: 'Upstream did not return an image tile.' });
      return;
    }

    const contentLength = Number(upstream.headers.get('content-length') || '0');
    if (contentLength > 1_500_000) {
      res.status(502).json({ error: 'Imagery tile exceeded allowed size.' });
      return;
    }

    const arrayBuf = await upstream.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 1_500_000) {
      res.status(502).json({ error: 'Invalid imagery tile payload.' });
      return;
    }

    const safeType = contentType.includes('png') ? 'image/png' : 'image/jpeg';
    res.setHeader('Content-Type', safeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(Buffer.from(arrayBuf));
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    const msg = err instanceof Error ? err.message : 'Tile fetch failed';
    console.error('[site-tile error]', layer, z, x, y, msg);
    res.status(504).json({ error: 'Imagery tile request timed out.' });
  }
});

// Cached zero-quota geocoding search proxy (OpenStreetMap Nominatim, no API key required).
// Respects polite rate limits via 1-hour in-memory cache and proper User-Agent.
const geocodeCache = new Map<
  string,
  { expiresAt: number; results: Array<{ label: string; lat: number; lng: number }> }
>();
let lastGeocodeRequestMs = 0;

app.get('/api/geocode-search', async (req, res) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q : '';
  const query = rawQuery.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 140);
  if (query.length < 2) {
    res.json({ results: [] });
    return;
  }

  const cacheKey = query.toLowerCase();
  const cached = geocodeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json({ results: cached.results });
    return;
  }

  // Gentle spacing to honor Nominatim public usage guidelines
  const sinceLast = Date.now() - lastGeocodeRequestMs;
  if (sinceLast < 350) {
    await new Promise((r) => setTimeout(r, 350 - sinceLast));
  }
  lastGeocodeRequestMs = Date.now();

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=0&q=${encodeURIComponent(query)}`;
    const upstream = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'AtelierPlan/1.0 (architectural site placement)',
        Accept: 'application/json',
      },
    });
    clearTimeout(timeoutId);

    if (!upstream.ok) {
      res.status(502).json({ error: 'Address search is temporarily unavailable.' });
      return;
    }

    const payload = (await upstream.json()) as unknown;
    const rows = Array.isArray(payload) ? payload : [];
    const results: Array<{ label: string; lat: number; lng: number }> = [];
    for (const item of rows.slice(0, 6)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const lat = Number(rec.lat);
      const lng = Number(rec.lon);
      const label = typeof rec.display_name === 'string' ? rec.display_name.slice(0, 120) : '';
      if (Number.isFinite(lat) && Number.isFinite(lng) && label) {
        results.push({
          label,
          lat: Math.round(lat * 100000) / 100000,
          lng: Math.round(lng * 100000) / 100000,
        });
      }
    }

    // Bound memory usage
    if (geocodeCache.size > 200) {
      const oldestKey = geocodeCache.keys().next().value;
      if (oldestKey) geocodeCache.delete(oldestKey);
    }
    geocodeCache.set(cacheKey, { expiresAt: Date.now() + 3_600_000, results });
    res.json({ results });
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    const msg = err instanceof Error ? err.message : 'Geocoding failed';
    console.error('[geocode-search error]', msg);
    res.status(504).json({ error: 'Address search timed out. Try pasting coordinates.' });
  }
});

// Cached zero-quota real-world 3D building footprint proxy (OpenStreetMap Overpass API).
// Projects lat/lng vertices directly into local East (+X) / South (+Z) meters centered at pin.
interface NormalizedSiteBuilding {
  id: string;
  points: Array<[number, number]>; // [xM, zM] relative to requested (lat, lng)
  heightM: number;
  levels?: number;
  kind?: string;
}

const siteBuildingsCache = new Map<
  string,
  { expiresAt: number; buildings: NormalizedSiteBuilding[] }
>();

function parseOsmHeightM(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  const m = s.match(/^(\d+(?:\.\d+)?)\s*(m|meter|meters|ft|feet|')?$/);
  if (!m) return null;
  const val = Number(m[1]);
  if (!Number.isFinite(val) || val <= 0) return null;
  if (m[2] === 'ft' || m[2] === 'feet' || m[2] === "'") {
    return val * 0.3048;
  }
  return val;
}

function inferDefaultBuildingHeight(kind?: string): number {
  const k = (kind || '').toLowerCase();
  if (/^(garage|garages|shed|hut|kiosk|carport|roof|gazebo|cabin)$/.test(k)) return 3.4;
  if (/^(house|residential|detached|semidetached_house|bungalow|villa|terrace|farm)$/.test(k)) return 6.6;
  if (/^(apartments|dormitory|hotel)$/.test(k)) return 14.0;
  if (/^(office|commercial|retail|hospital|university|school|civic|public)$/.test(k)) return 11.5;
  if (/^(industrial|warehouse|manufacture)$/.test(k)) return 9.2;
  return 8.0;
}

app.get('/api/site-buildings', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const rawRadius = Number(req.query.radius ?? 150);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -85 ||
    lat > 85 ||
    lng < -180 ||
    lng > 180
  ) {
    res.status(400).json({ error: 'Invalid latitude or longitude.' });
    return;
  }
  const radius = Math.max(40, Math.min(200, Math.round(Number.isFinite(rawRadius) ? rawRadius : 150)));
  // Cache on ~12m grid so nudging/reloading the same plot hits memory instantly
  const cacheKey = `${lat.toFixed(4)}:${lng.toFixed(4)}:${radius}`;
  const cached = siteBuildingsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json({ buildings: cached.buildings, radius });
    return;
  }

  const overpassQuery = `[out:json][timeout:8];way["building"](around:${radius},${lat.toFixed(5)},${lng.toFixed(5)});out geom 280;`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 9500);

  try {
    const upstream = await fetch(
      `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(overpassQuery)}`,
      {
        signal: controller.signal,
        headers: {
          'User-Agent': 'AtelierPlan/1.0 (architectural 3D site context)',
          Accept: 'application/json',
        },
      }
    );
    clearTimeout(timeoutId);

    if (!upstream.ok) {
      res.status(502).json({ error: 'Surrounding building service is temporarily busy.' });
      return;
    }

    const payload = (await upstream.json()) as {
      elements?: Array<{
        id?: number | string;
        type?: string;
        geometry?: Array<{ lat?: number; lon?: number }>;
        tags?: Record<string, string>;
      }>;
    };

    const EARTH_R = 6378137;
    const lat0Rad = (lat * Math.PI) / 180;
    const cosLat0 = Math.cos(lat0Rad);
    const mercY0 = Math.log(Math.tan(Math.PI / 4 + lat0Rad / 2));

    const buildings: NormalizedSiteBuilding[] = [];
    for (const el of payload.elements ?? []) {
      if (el.type !== 'way' || !Array.isArray(el.geometry) || el.geometry.length < 3) continue;

      const pts: Array<[number, number]> = [];
      for (const node of el.geometry) {
        const nLat = Number(node.lat);
        const nLng = Number(node.lon);
        if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) continue;
        // Exact Web Mercator meter projection aligned with siteGround.ts tiles (+X East, +Z South)
        const xM = ((nLng - lng) * Math.PI / 180) * EARTH_R * cosLat0;
        const nLatRad = (Math.max(-85, Math.min(85, nLat)) * Math.PI) / 180;
        const mercY = Math.log(Math.tan(Math.PI / 4 + nLatRad / 2));
        const zM = -(mercY - mercY0) * EARTH_R * cosLat0;
        pts.push([Math.round(xM * 100) / 100, Math.round(zM * 100) / 100]);
      }

      // Drop closing duplicate vertex if present
      if (pts.length >= 4) {
        const first = pts[0];
        const last = pts[pts.length - 1];
        if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.05) {
          pts.pop();
        }
      }
      if (pts.length < 3 || pts.length > 80) continue;

      const tags = el.tags ?? {};
      const parsedHeight = parseOsmHeightM(tags.height);
      const rawLevels = Number(tags['building:levels']);
      const levels = Number.isFinite(rawLevels) && rawLevels > 0 && rawLevels <= 120 ? rawLevels : undefined;
      const kind = typeof tags.building === 'string' ? tags.building.slice(0, 32) : undefined;
      const heightM = Math.max(
        2.8,
        Math.min(
          160,
          parsedHeight ?? (levels ? levels * 3.15 : inferDefaultBuildingHeight(kind))
        )
      );

      buildings.push({
        id: String(el.id ?? buildings.length),
        points: pts,
        heightM: Math.round(heightM * 10) / 10,
        ...(levels ? { levels } : {}),
        ...(kind ? { kind } : {}),
      });
    }

    if (siteBuildingsCache.size > 120) {
      const oldestKey = siteBuildingsCache.keys().next().value;
      if (oldestKey) siteBuildingsCache.delete(oldestKey);
    }
    siteBuildingsCache.set(cacheKey, {
      expiresAt: Date.now() + 3_600_000,
      buildings,
    });
    res.json({ buildings, radius });
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    const msg = err instanceof Error ? err.message : 'Overpass fetch failed';
    console.error('[site-buildings error]', msg);
    res.status(504).json({ error: 'Surrounding buildings request timed out.' });
  }
});

// ---------------------------------------------------------------------------
// Higgsfield AI Video Render Bridge (server-side key only via HIGGSFIELD_API_KEY)
// ---------------------------------------------------------------------------
const HIGGSFIELD_API_BASE = 'https://api.higgsfield.ai';
const HIGGSFIELD_MODELS = {
  'wan-3.0': '/alibaba/wan-3.0/image-to-video',
  'wan-2.7': '/wan/v2.7/image-to-video',
  'kling-2.6-pro': '/kling-video/v2.6/pro/image-to-video',
} as const;
type HiggsfieldModelKey = keyof typeof HIGGSFIELD_MODELS;

const higgsfieldJsonParser = express.json({ limit: '9mb' });

function isAllowedUploadUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    // Block loopback, private RFC1918, and link-local cloud metadata addresses
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^169\.254\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

app.get('/api/higgsfield/config', (_req, res) => {
  const configured = Boolean((process.env.HIGGSFIELD_API_KEY || '').trim());
  res.json({
    configured,
    models: Object.keys(HIGGSFIELD_MODELS),
  });
});

app.post('/api/higgsfield/generate', higgsfieldJsonParser, async (req, res) => {
  const apiKey = (process.env.HIGGSFIELD_API_KEY || '').trim();
  if (!apiKey) {
    res.status(503).json({
      error:
        'HIGGSFIELD_API_KEY is not configured yet. Add your key from open.higgsfield.ai/api-keys in Settings -> Secrets, or download the PNG frame + copy the prompt to render on higgsfield.ai.',
    });
    return;
  }

  const body = req.body as Record<string, unknown> | undefined;
  const imageDataUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
  const promptRaw = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  const modelRaw = typeof body?.model === 'string' ? body.model : 'wan-3.0';
  const durationRaw = Number(body?.duration);
  const aspectRaw = typeof body?.aspectRatio === 'string' ? body.aspectRatio : 'adaptive';

  if (!Object.prototype.hasOwnProperty.call(HIGGSFIELD_MODELS, modelRaw)) {
    res.status(400).json({ error: 'Unsupported Higgsfield model selection.' });
    return;
  }
  const modelKey = modelRaw as HiggsfieldModelKey;
  const modelPath = HIGGSFIELD_MODELS[modelKey];

  if (!promptRaw || promptRaw.length > 500) {
    res.status(400).json({ error: 'Prompt must be between 1 and 500 characters.' });
    return;
  }

  const dataMatch = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(imageDataUrl);
  if (!dataMatch) {
    res.status(400).json({ error: 'Invalid viewport image format (expected PNG, JPEG, or WebP).' });
    return;
  }
  const contentType = dataMatch[1];
  const imageBuffer = Buffer.from(dataMatch[2], 'base64');
  if (imageBuffer.byteLength === 0 || imageBuffer.byteLength > 6_000_000) {
    res.status(400).json({ error: 'Viewport image must be under 6 MB.' });
    return;
  }

  const duration = durationRaw === 10 ? 10 : 5;
  const allowedAspects = new Set(['adaptive', '16:9', '9:16', '1:1']);
  const aspectRatio = allowedAspects.has(aspectRaw) ? aspectRaw : 'adaptive';

  const authHeader = `Key ${apiKey}`;

  try {
    // Step 1: Request pre-signed upload URL from Higgsfield API
    const uploadMetaResp = await fetch(`${HIGGSFIELD_API_BASE}/files/generate-upload-url`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ content_type: contentType }),
    });
    if (!uploadMetaResp.ok) {
      const errText = await uploadMetaResp.text();
      console.error('[higgsfield upload-url error]', uploadMetaResp.status, errText.slice(0, 240));
      res.status(502).json({ error: `Higgsfield upload init failed (${uploadMetaResp.status}).` });
      return;
    }
    const uploadMeta = (await uploadMetaResp.json()) as {
      upload_url?: string;
      public_url?: string;
      upload_headers?: Record<string, string>;
    };
    const uploadUrl = typeof uploadMeta.upload_url === 'string' ? uploadMeta.upload_url : '';
    const publicUrl = typeof uploadMeta.public_url === 'string' ? uploadMeta.public_url : '';
    if (!isAllowedUploadUrl(uploadUrl) || !isAllowedUploadUrl(publicUrl)) {
      res.status(502).json({ error: 'Higgsfield returned an invalid storage URL.' });
      return;
    }

    // Step 2: Upload binary frame directly to pre-signed URL WITHOUT Authorization header
    const putHeaders: Record<string, string> = { 'Content-Type': contentType };
    if (uploadMeta.upload_headers && typeof uploadMeta.upload_headers === 'object') {
      for (const [k, v] of Object.entries(uploadMeta.upload_headers)) {
        const lower = k.toLowerCase();
        if (lower !== 'authorization' && lower !== 'host' && typeof v === 'string') {
          putHeaders[k] = v;
        }
      }
    }
    const putResp = await fetch(uploadUrl, {
      method: 'PUT',
      headers: putHeaders,
      body: imageBuffer,
    });
    if (!putResp.ok) {
      res.status(502).json({ error: `Frame upload to Higgsfield storage failed (${putResp.status}).` });
      return;
    }

    // Step 3: Trigger asynchronous Image-to-Video render job
    const genResp = await fetch(`${HIGGSFIELD_API_BASE}${modelPath}`, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        input: {
          prompt: promptRaw,
          image_url: publicUrl,
          duration,
          resolution: '1080p',
          aspect_ratio: aspectRatio,
        },
      }),
    });
    if (!genResp.ok) {
      const errText = await genResp.text();
      console.error('[higgsfield generate error]', genResp.status, errText.slice(0, 240));
      res.status(502).json({ error: `Higgsfield generation failed (${genResp.status}).` });
      return;
    }
    const genJson = (await genResp.json()) as {
      request_id?: string;
      status?: string;
    };
    const requestId = typeof genJson.request_id === 'string' ? genJson.request_id : '';
    if (!/^[a-zA-Z0-9_-]{6,128}$/.test(requestId)) {
      res.status(502).json({ error: 'Higgsfield did not return a valid request ID.' });
      return;
    }
    res.json({
      requestId,
      status: typeof genJson.status === 'string' ? genJson.status : 'queued',
      model: modelKey,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Higgsfield request failed';
    console.error('[higgsfield error]', msg);
    res.status(502).json({ error: 'Could not reach Higgsfield API. Please try again.' });
  }
});

app.get('/api/higgsfield/job/:requestId', async (req, res) => {
  const apiKey = (process.env.HIGGSFIELD_API_KEY || '').trim();
  if (!apiKey) {
    res.status(503).json({ error: 'HIGGSFIELD_API_KEY is not configured.' });
    return;
  }
  const requestId = typeof req.params.requestId === 'string' ? req.params.requestId : '';
  if (!/^[a-zA-Z0-9_-]{6,128}$/.test(requestId)) {
    res.status(400).json({ error: 'Invalid render job ID.' });
    return;
  }

  try {
    const statusResp = await fetch(
      `${HIGGSFIELD_API_BASE}/requests/${encodeURIComponent(requestId)}/status`,
      {
        headers: {
          Authorization: `Key ${apiKey}`,
        },
      }
    );
    if (!statusResp.ok) {
      res.status(502).json({ error: `Status check failed (${statusResp.status}).` });
      return;
    }
    const data = (await statusResp.json()) as {
      status?: string;
      video?: { url?: string };
      error?: string;
    };
    const rawVideoUrl = typeof data.video?.url === 'string' ? data.video.url : undefined;
    const videoUrl = rawVideoUrl && isAllowedUploadUrl(rawVideoUrl) ? rawVideoUrl : undefined;
    res.json({
      requestId,
      status: typeof data.status === 'string' ? data.status : 'processing',
      videoUrl,
      error: typeof data.error === 'string' ? data.error.slice(0, 240) : undefined,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Status check error';
    console.error('[higgsfield status error]', msg);
    res.status(502).json({ error: 'Could not poll Higgsfield job status.' });
  }
});

// ---------------------------------------------------------------------------
// Modular Blender 4.x ArchViz Studio Bundle Endpoints
// ---------------------------------------------------------------------------
const bundleJsonParser = express.json({ limit: '2mb' });

app.get('/api/blender/templates', (_req, res) => {
  res.json({
    presets: RENDER_PRESETS,
    materialsCatalog: PBR_MATERIAL_CATALOG,
    modules: BLENDER_PIPELINE_MODULES,
    acceptanceCameras: 11,
  });
});

app.post('/api/blender/export-bundle', bundleJsonParser, (req, res) => {
  try {
    const body = req.body as Record<string, unknown> | undefined;
    const buildingName = safeStr(body?.buildingName, 64, 'Atelier Project');
    const presetRaw = typeof body?.preset === 'string' ? body.preset : 'professional';
    const preset: BlenderRenderPreset =
      presetRaw === 'preview' || presetRaw === 'ultra' ? presetRaw : 'professional';
    const animateTurntable = Boolean(body?.animateTurntable ?? true);
    const renderImages = Boolean(body?.renderImages ?? false);
    const sunAzimuthDeg = clampNum(body?.sunAzimuthDeg, 0, 360, 145);
    const sunElevationDeg = clampNum(body?.sunElevationDeg, 4, 86, 38);
    const blueprint =
      body?.blueprint && typeof body.blueprint === 'object'
        ? (body.blueprint as Record<string, unknown>)
        : {};
    const rawFixes = Array.isArray(body?.qcCorrections) ? body.qcCorrections : [];
    const qcCorrections = rawFixes
      .slice(0, 20)
      .map((item) => {
        const obj = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
        if (!obj) return null;
        return {
          id: safeStr(obj.id, 32, 'fix'),
          category: safeStr(obj.category, 24, 'geometry'),
          blenderFixDirective: safeStr(obj.blenderFixDirective, 240, ''),
          autoFixAction: typeof obj.autoFixAction === 'string' ? safeStr(obj.autoFixAction, 32, '') : undefined,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null && x.blenderFixDirective.length > 0);

    const entries = buildBlenderStudioZipEntries({
      buildingName,
      preset,
      animateTurntable,
      renderImages,
      sunAzimuthDeg,
      sunElevationDeg,
      blueprint,
      qcCorrections,
    });
    const zipBuffer = createZipBuffer(entries);
    const safeFile = buildingName
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'atelier-project';

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeFile}-blender-studio.zip"`
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(zipBuffer);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to build Blender studio bundle.';
    console.error('[blender export-bundle error]', msg);
    res.status(500).json({ error: msg });
  }
});

// ---------------------------------------------------------------------------
// Independent AI Quality-Control & Correction Agent Endpoint
// ---------------------------------------------------------------------------
const QC_REPORT_SCHEMA = {
  type: 'object',
  properties: {
    overallScore: { type: 'integer', description: 'Honest 0-100 visualization quality score.' },
    approvalStatus: {
      type: 'string',
      enum: ['needs_correction', 'requires_human_review', 'approved_preview'],
    },
    summary: { type: 'string', description: '2-sentence candid architectural QC verdict.' },
    bimAccuracyNote: {
      type: 'string',
      description: 'Explicit statement distinguishing visual preview quality from verified structural/BIM dimension accuracy.',
    },
    categoryScores: {
      type: 'object',
      properties: {
        planAlignment: { type: 'integer' },
        proportions: { type: 'integer' },
        geometryIntegrity: { type: 'integer' },
        materialsTextures: { type: 'integer' },
        natureEnvironment: { type: 'integer' },
        lightingComposition: { type: 'integer' },
      },
      required: [
        'planAlignment',
        'proportions',
        'geometryIntegrity',
        'materialsTextures',
        'natureEnvironment',
        'lightingComposition',
      ],
    },
    defects: {
      type: 'array',
      description: 'Specific concrete defects found with Blender correction directives.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          severity: { type: 'string', enum: ['critical', 'warning', 'suggestion'] },
          category: {
            type: 'string',
            enum: ['dimensions', 'architecture', 'geometry', 'materials', 'vegetation', 'lighting'],
          },
          finding: { type: 'string' },
          blenderFixDirective: { type: 'string' },
          autoFixAction: { type: 'string' },
        },
        required: ['id', 'severity', 'category', 'finding', 'blenderFixDirective'],
      },
    },
  },
  required: ['overallScore', 'approvalStatus', 'summary', 'bimAccuracyNote', 'categoryScores', 'defects'],
};

const qcJsonParser = express.json({ limit: '10mb' });

app.post('/api/qc-inspect', qcJsonParser, async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured yet in Settings > Secrets for AI Quality Control.',
      });
      return;
    }
    const body = req.body as Record<string, unknown> | undefined;
    const rawFrames = Array.isArray(body?.frames) ? body.frames : [];
    const blueprint =
      body?.blueprint && typeof body.blueprint === 'object'
        ? (body.blueprint as Record<string, unknown>)
        : {};
    const buildingName = safeStr(body?.buildingName, 64, 'Atelier Project');

    const imageBlocks: Array<{ type: 'image'; mime_type: string; data: string }> = [];
    for (const f of rawFrames.slice(0, 3)) {
      if (typeof f !== 'string') continue;
      const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(f.trim());
      if (!m) continue;
      const buf = Buffer.from(m[2], 'base64');
      if (buf.byteLength === 0 || buf.byteLength > 4_000_000) continue;
      imageBlocks.push({ type: 'image', mime_type: m[1], data: m[2] });
    }

    if (imageBlocks.length === 0) {
      res.status(400).json({ error: 'Provide at least one valid PNG, JPEG, or WebP viewport capture.' });
      return;
    }

    const planSummary = JSON.stringify({
      name: buildingName,
      buildingKind: blueprint.buildingKind,
      stories: blueprint.stories,
      towerFloors: blueprint.towerFloors,
      footprintWidth: blueprint.footprintWidth,
      footprintDepth: blueprint.footprintDepth,
      wallHeight: blueprint.wallHeight,
      roofType: blueprint.roofType,
      features: blueprint.features,
      planAnalysis: blueprint.planAnalysis,
    }).slice(0, 2600);

    const interaction = await callWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are an independent, strict AI Architectural Visualization Quality-Control Engineer inspecting real-time 3D preview captures alongside the source architectural blueprint metadata. Be candid and critical — NEVER claim a model is construction-accurate merely because it looks nice. Check for floating/intersecting geometry, missing openings/columns/railings, flat or tiled materials, unnatural vegetation, lighting/shadow flaws, and missing scale/dimension metadata. Output concrete Blender fix directives (use autoFixAction "apply_scale" or "ground_floating" when relevant).',
        input: [
          ...imageBlocks,
          {
            type: 'text',
            text: `Inspect these ${imageBlocks.length} viewport capture(s) for "${buildingName}" against the plan specification below and produce a rigorous JSON Quality Control Report.\n\nPlan Specification:\n${planSummary}`,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: QC_REPORT_SCHEMA,
        },
        generation_config: {
          thinking_level: 'medium',
        },
        store: false,
      })
    );

    const jsonText = interaction.output_text?.trim();
    if (!jsonText) {
      res.status(502).json({ error: 'Quality Control agent returned an empty inspection report.' });
      return;
    }

    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const scoresRaw =
      parsed.categoryScores && typeof parsed.categoryScores === 'object'
        ? (parsed.categoryScores as Record<string, unknown>)
        : {};
    const clampScore = (v: unknown) => Math.round(clampNum(v, 0, 100, 50));
    const statusRaw = typeof parsed.approvalStatus === 'string' ? parsed.approvalStatus : '';
    const approvalStatus =
      statusRaw === 'approved_preview' || statusRaw === 'needs_correction'
        ? statusRaw
        : 'requires_human_review';

    const defectsRaw = Array.isArray(parsed.defects) ? parsed.defects : [];
    const defects = defectsRaw.slice(0, 12).map((d, idx) => {
      const obj = d && typeof d === 'object' ? (d as Record<string, unknown>) : {};
      const sevRaw = typeof obj.severity === 'string' ? obj.severity : 'warning';
      const catRaw = typeof obj.category === 'string' ? obj.category : 'geometry';
      const severity = sevRaw === 'critical' || sevRaw === 'suggestion' ? sevRaw : 'warning';
      const allowedCats = new Set(['dimensions', 'architecture', 'geometry', 'materials', 'vegetation', 'lighting']);
      return {
        id: safeStr(obj.id, 24, `qc-${idx + 1}`),
        severity,
        category: allowedCats.has(catRaw) ? catRaw : 'geometry',
        finding: safeStr(obj.finding, 240, 'Requires architectural verification.'),
        blenderFixDirective: safeStr(obj.blenderFixDirective, 240, 'Review and refine in Blender.'),
        ...(typeof obj.autoFixAction === 'string' && obj.autoFixAction.trim()
          ? { autoFixAction: safeStr(obj.autoFixAction, 32, '') }
          : {}),
      };
    });

    res.json({
      report: {
        overallScore: clampScore(parsed.overallScore),
        approvalStatus,
        summary: safeStr(parsed.summary, 320, 'Inspection complete; review listed defects before client delivery.'),
        bimAccuracyNote: safeStr(
          parsed.bimAccuracyNote,
          280,
          'Visual inspection evaluates preview rendering quality only; verify structural dimensions against stamped CAD/BIM drawings.'
        ),
        categoryScores: {
          planAlignment: clampScore(scoresRaw.planAlignment),
          proportions: clampScore(scoresRaw.proportions),
          geometryIntegrity: clampScore(scoresRaw.geometryIntegrity),
          materialsTextures: clampScore(scoresRaw.materialsTextures),
          natureEnvironment: clampScore(scoresRaw.natureEnvironment),
          lightingComposition: clampScore(scoresRaw.lightingComposition),
        },
        defects,
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to run AI Quality Control inspection.';
    console.error('[qc-inspect error]', message);
    res.status(500).json({ error: message });
  }
});

// Deterministic Architectural AI Brain re-solver (recomputes room zones, room-matched
// exterior openings, carved doorways, stair core & column grid after user edits).
app.post('/api/brain/solve', express.json({ limit: '512kb' }), (req, res) => {
  try {
    const raw = req.body?.blueprint as ArchitecturalBlueprint | undefined;
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.rooms)) {
      res.status(400).json({ error: 'A valid blueprint object with rooms is required.' });
      return;
    }
    const { blueprint, spec } = solveCanonicalBuilding(raw);
    res.json({ blueprint, spec });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to solve building geometry.';
    res.status(400).json({ error: message });
  }
});

// Conversational Architect AI Studio Agent (SSE stream: thinking, real tool execution, live 3D actions, reply)
app.post('/api/architect-agent', express.json({ limit: '6mb' }), async (req, res) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'Gemini API key is not configured yet in Settings > Secrets.',
    });
    return;
  }

  const body = req.body as Record<string, unknown> | undefined;
  const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
  const messages: IncomingAgentMessage[] = rawMessages
    .filter((m): m is Record<string, unknown> => Boolean(m) && typeof m === 'object')
    .map((m) => ({
      role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
      text: typeof m.text === 'string' ? m.text.trim().slice(0, 6000) : '',
    }))
    .filter((m) => m.text.length > 0);

  if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
    res.status(400).json({ error: 'Send a non-empty message to Atelier AI.' });
    return;
  }

  const currentBlueprint =
    body?.currentBlueprint && typeof body.currentBlueprint === 'object'
      ? (body.currentBlueprint as ArchitecturalBlueprint)
      : null;

  let imageAttachment: { mimeType: string; data: string } | null = null;
  if (typeof body?.imageDataUrl === 'string' && body.imageDataUrl.trim()) {
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
      body.imageDataUrl.trim()
    );
    if (m) {
      const buf = Buffer.from(m[2], 'base64');
      if (buf.byteLength > 0 && buf.byteLength <= 4_000_000) {
        imageAttachment = { mimeType: m[1], data: m[2] };
      }
    }
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let closed = false;
  const heartbeat = setInterval(() => {
    if (!closed) {
      res.write(': keep-alive\n\n');
    }
  }, 10_000);

  const onClose = () => {
    closed = true;
    clearInterval(heartbeat);
  };
  req.on('close', onClose);

  const emit = (evt: { event: string; data: unknown }) => {
    if (closed) return;
    res.write(`event: ${evt.event}\ndata: ${JSON.stringify(evt.data)}\n\n`);
  };

  try {
    await runArchitectAgent({
      ai,
      messages,
      currentBlueprint,
      imageAttachment,
      sanitizeBlueprint: (raw) => sanitizeBlueprint(raw) as ArchitecturalBlueprint,
      emit,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Unable to reach Atelier AI right now.';
    console.error('[architect-agent error]', message);
    emit({ event: 'error', data: { error: message } });
  } finally {
    clearInterval(heartbeat);
    req.off('close', onClose);
    if (!closed) res.end();
  }
});

async function start() {
  const isProd = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd && !fs.existsSync(path.join(distDir, 'index.html'))) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Atelier Plan server running on http://localhost:${PORT}`);
  });
}

start();
