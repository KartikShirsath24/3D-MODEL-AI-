import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { parseDxfToBlueprint, parseSvgToBlueprint } from './server/cadParser';
import { createStudioRouter } from './server/studioRoutes';

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.disable('x-powered-by');
app.use('/api', createStudioRouter());
const smallJsonParser = express.json({ limit: '16kb' });

// Shared server-side Gemini client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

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

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a world-class residential architect creating structured JSON specifications for a high-detail real-time 3D architectural building viewer. Every design automatically receives luxury interior craftsmanship (backlit Calacatta marble TV feature wall, fluted walnut slat panels with LED seams, cove ceiling lighting, floating two-tone media console, stainless steel modern kitchen). Set buildingKind to "tower" and style to "luxury-tower" with towerFloors (8 to 16) whenever the user mentions high-rise, skyscraper, apartment building, tower, condo, or multi-floor residential complex; otherwise use "villa". Prefer glossy "marble" flooring and "ivory-walnut" theme for bright modern luxury requests, and set hasSkylineView=true for urban towers/lofts. Use refined muted architectural hex colors (no neon) and balanced room programs.',
      input: `${prompt}${constraints.length ? `\nConstraints: ${constraints.join(' ')}` : ''}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: BLUEPRINT_SCHEMA,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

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

    res.json({ blueprint });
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
      };
      res.json({ blueprint });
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
      };
      res.json({ blueprint });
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
      res.json({ blueprint });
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

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a licensed residential architect reading an uploaded CAD diagram, blueprint, or floor plan drawing. Extract the building name (or create a fitting one), accurate story count (1 or 2), realistic footprint dimensions in meters (width 11-17.5, depth 7.6-11.6), roof type, tasteful material palette matching the style, features (pool, skylight, solar, balcony), and EVERY clearly visible room label with level 1 or 2 and matching room type. Do not invent neon colors.',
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
        thinking_level: 'low',
      },
      store: false,
    });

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
    };
    res.json({ blueprint });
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

    const bpInteraction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a Pritzker-level luxury residential architect designing a flagship bespoke residence or high-rise tower tailored specifically to a real-world site. Every interior includes backlit Calacatta marble TV walls, fluted walnut slat panels, recessed cove ceiling lighting, and modern stainless kitchens. Use buildingKind="tower" and style="luxury-tower" with towerFloors (8..16) for dense urban city parcels/apartments, otherwise "villa". Use authentic architectural roof geometry, muted material hex palette, ideal lighting preset, and 6 to 9 well-proportioned rooms.',
      input: `Site Coordinates: ${lat}, ${lng}\n\nReal-World Site Brief:\n${briefText}${constraints.length ? `\n\nDesign Constraints:\n${constraints.join(' ')}` : ''}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: BLUEPRINT_SCHEMA,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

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

    res.json({ blueprint });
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
