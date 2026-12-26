import type { GoogleGenAI } from '@google/genai';
import { solveCanonicalBuilding } from '../src/scene/canonicalSolver';
import type {
  AccentCladding,
  AgentToolTrace,
  AgentUiAction,
  ArchitecturalBlueprint,
  BlueprintRoomSpec,
  BrainBuildStage,
  BuildingStyle,
  FlooringType,
  InteriorThemeId,
  RoofType,
  RoomFunctionType,
} from '../src/data/blueprintTypes';
import type { LightingPresetId } from '../src/data/buildingData';

export interface IncomingAgentMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface AgentStreamEvent {
  event: 'status' | 'thinking' | 'tool' | 'action' | 'text' | 'done' | 'error';
  data: unknown;
}

export interface RunArchitectAgentInput {
  ai: GoogleGenAI;
  messages: IncomingAgentMessage[];
  currentBlueprint: ArchitecturalBlueprint | null;
  imageAttachment?: { mimeType: string; data: string } | null;
  sanitizeBlueprint: (raw: Record<string, unknown>) => ArchitecturalBlueprint;
  emit: (evt: AgentStreamEvent) => void;
}

const VALID_ROOM_TYPES = new Set<RoomFunctionType>([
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

const VALID_VIEWS = new Set(['exterior', 'street', 'cutaway', 'level1', 'level2', 'top']);
const VALID_LIGHTING = new Set<LightingPresetId>(['morning', 'noon', 'golden', 'dusk', 'night']);
const VALID_THEMES = new Set<InteriorThemeId>(['ivory-walnut', 'warm-oak', 'dark-obsidian']);
const VALID_ROOFS = new Set<RoofType>(['flat', 'gable', 'shed']);
const VALID_STYLES = new Set<BuildingStyle>([
  'modern-pavilion',
  'coastal-villa',
  'scandinavian-gable',
  'desert-courtyard',
  'urban-loft',
  'luxury-tower',
]);
const VALID_CLADDING = new Set<AccentCladding>(['cedar', 'concrete', 'plasterDark', 'walnut']);
const VALID_FLOORING = new Set<FlooringType>(['oak', 'travertine', 'concrete', 'marble']);

function buildFlagshipBaseline(): ArchitecturalBlueprint {
  const raw: ArchitecturalBlueprint = {
    id: 'flagship-courtyard-pavilion',
    name: 'Courtyard Pavilion',
    tagline: 'Two-story contemporary limestone and cedar courtyard residence.',
    style: 'modern-pavilion',
    buildingKind: 'villa',
    interiorTheme: 'ivory-walnut',
    stories: 2,
    footprintWidth: 14.5,
    footprintDepth: 9.6,
    wallHeight: 3.2,
    roofType: 'flat',
    palette: {
      exteriorWall: '#ece7de',
      accentCladding: 'cedar',
      roofColor: '#25282c',
      flooring: 'oak',
      lightingPreset: 'golden',
    },
    features: {
      hasPool: true,
      hasSolar: false,
      hasSkylight: true,
      hasBalcony: true,
      treeCount: 8,
    },
    rooms: [
      { id: 'living', name: 'Living Room', shortLabel: 'Living', level: 1, type: 'living', description: 'Open-plan South-facing living room opening onto the terrace.' },
      { id: 'dining', name: 'Dining Room', shortLabel: 'Dining', level: 1, type: 'dining', description: 'Garden-facing dining space linked to the kitchen.' },
      { id: 'kitchen', name: 'Kitchen', shortLabel: 'Kitchen', level: 1, type: 'kitchen', description: 'North-side modern kitchen with ribbon daylight window.' },
      { id: 'study', name: 'Study', shortLabel: 'Study', level: 1, type: 'study', description: 'Quiet home office off the entrance hall.' },
      { id: 'guest-wc', name: 'Guest WC', shortLabel: 'WC', level: 1, type: 'bathroom', description: 'Powder room with frosted privacy glazing.' },
      { id: 'primary', name: 'Primary Suite', shortLabel: 'Primary', level: 2, type: 'primary-bedroom', description: 'Upper-level primary bedroom with balcony slider.' },
      { id: 'ensuite', name: 'Primary Ensuite', shortLabel: 'Ensuite', level: 2, type: 'bathroom', description: 'Spa bathroom with frosted clerestory light.' },
      { id: 'guest-bed', name: 'Guest Bedroom', shortLabel: 'Guest', level: 2, type: 'bedroom', description: 'Bright upper guest suite.' },
      { id: 'lounge', name: 'Upper Lounge', shortLabel: 'Lounge', level: 2, type: 'lounge', description: 'Gallery lounge overlooking the south courtyard.' },
    ],
  };
  return solveCanonicalBuilding(raw).blueprint;
}

function summarizeBlueprint(bp: ArchitecturalBlueprint) {
  const solved = bp.canonicalSpec ? { blueprint: bp, spec: bp.canonicalSpec } : solveCanonicalBuilding(bp);
  const spec = solved.spec;
  const openings = spec.walls.flatMap((w) => w.openings);
  return {
    id: bp.id,
    name: bp.name,
    style: bp.style,
    buildingKind: bp.buildingKind ?? 'villa',
    stories: bp.stories,
    footprintWidthM: bp.footprintWidth,
    footprintDepthM: bp.footprintDepth,
    wallHeightM: bp.wallHeight,
    roofType: bp.roofType,
    interiorTheme: bp.interiorTheme ?? 'ivory-walnut',
    palette: bp.palette,
    features: bp.features,
    rooms: bp.rooms.map((r) => ({ id: r.id, name: r.name, level: r.level, type: r.type })),
    canonicalStats: {
      totalWalls: spec.walls.length,
      exteriorWalls: spec.walls.filter((w) => w.role === 'exterior').length,
      interiorWalls: spec.walls.filter((w) => w.role === 'interior').length,
      cadWalls: spec.walls.filter((w) => w.role === 'cad').length,
      columns: spec.columns.length,
      hasStair: Boolean(spec.stair),
      stairClearanceM: spec.stair
        ? { entry: spec.stair.entryClearanceM, landing: spec.stair.landingClearanceM, risers: spec.stair.risers }
        : null,
      openings: {
        doors: openings.filter((o) => o.type === 'door' || o.type === 'entry-door').length,
        slidingDoors: openings.filter((o) => o.type === 'sliding-door').length,
        windows: openings.filter((o) => o.type === 'window').length,
        frostedWindows: openings.filter((o) => o.type === 'frosted-window').length,
        kitchenRibbonWindows: openings.filter((o) => o.type === 'window' && o.sillM >= 1.0).length,
      },
      solverNotes: spec.solverNotes.slice(0, 8),
    },
    verificationReport: bp.verificationReport
      ? {
          passed: bp.verificationReport.passed,
          checksRun: bp.verificationReport.checksRun,
          autoFixedCount: bp.verificationReport.autoFixedCount,
          issues: bp.verificationReport.issues.map((i) => ({
            severity: i.severity,
            category: i.category,
            title: i.title,
            detail: i.detail,
          })),
        }
      : null,
  };
}

function runMathematicalSpatialAudit(bp: ArchitecturalBlueprint) {
  const solved = bp.canonicalSpec ? { blueprint: bp, spec: bp.canonicalSpec } : solveCanonicalBuilding(bp);
  const spec = solved.spec;
  const extWalls = spec.walls.filter((w) => w.role === 'exterior');
  const intWalls = spec.walls.filter((w) => w.role === 'interior');
  const findings: Array<{ severity: 'error' | 'warning' | 'pass'; check: string; detail: string }> = [];

  // 1. Opening overflow check
  let overflowCount = 0;
  for (const ew of extWalls) {
    const len = Math.hypot(ew.x2 - ew.x1, ew.z2 - ew.z1);
    for (const op of ew.openings) {
      if (op.offsetM < -0.01 || op.offsetM + op.widthM > len + 0.01) overflowCount++;
    }
  }
  findings.push({
    severity: overflowCount === 0 ? 'pass' : 'error',
    check: 'Exterior opening bounds',
    detail: overflowCount === 0
      ? `All ${extWalls.reduce((s, w) => s + w.openings.length, 0)} exterior openings fit cleanly inside their wall piers.`
      : `${overflowCount} opening(s) exceed host wall segment bounds.`,
  });

  // 2. Interior partition vs exterior glazing join collisions
  let joinCollisions = 0;
  for (const iw of intWalls) {
    for (const [px, pz] of [[iw.x1, iw.z1], [iw.x2, iw.z2]]) {
      for (const ew of extWalls) {
        if (ew.level !== iw.level) continue;
        const dx = ew.x2 - ew.x1;
        const dz = ew.z2 - ew.z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.01) continue;
        const t = ((px - ew.x1) * dx + (pz - ew.z1) * dz) / (len * len);
        if (t < 0 || t > 1) continue;
        const cx = ew.x1 + t * dx;
        const cz = ew.z1 + t * dz;
        if (Math.hypot(px - cx, pz - cz) > 0.25) continue;
        const s = t * len;
        for (const op of ew.openings) {
          if (s > op.offsetM + 0.04 && s < op.offsetM + op.widthM - 0.04) joinCollisions++;
        }
      }
    }
  }
  findings.push({
    severity: joinCollisions === 0 ? 'pass' : 'error',
    check: 'Partition-to-window joins',
    detail: joinCollisions === 0
      ? 'Zero interior partitions terminate inside exterior glass windows or doors.'
      : `${joinCollisions} interior partition(s) intersect an exterior glazed opening.`,
  });

  // 3. Stair core clearance
  let stairHits = 0;
  if (spec.stair) {
    const st = spec.stair;
    for (const w of intWalls) {
      const minX = Math.min(w.x1, w.x2);
      const maxX = Math.max(w.x1, w.x2);
      const minZ = Math.min(w.z1, w.z2);
      const maxZ = Math.max(w.z1, w.z2);
      if (maxX > st.cutX1 + 0.08 && minX < st.cutX2 - 0.08 && maxZ > st.cutZ1 + 0.08 && minZ < st.cutZ2 - 0.08) {
        stairHits++;
      }
    }
    findings.push({
      severity: stairHits === 0 ? 'pass' : 'error',
      check: 'Stair void clearance',
      detail: stairHits === 0
        ? `Stair core (${st.risers} risers, ${Math.round(st.riserHeight * 1000)} mm rise) is free of wall collisions.`
        : `${stairHits} wall segment(s) intrude into the stair void cutout.`,
    });
  }

  // 4. Minimum room clear widths
  const tightRooms: string[] = [];
  for (const r of spec.rooms) {
    const rw = r.x2 - r.x1;
    const rd = r.z2 - r.z1;
    const minDim = Math.min(rw, rd);
    const req = r.type === 'bathroom' || r.type === 'foyer' ? 1.65 : r.type === 'living' ? 3.2 : 2.3;
    if (minDim < req) {
      tightRooms.push(`${r.name} (${minDim.toFixed(1)}m < ${req.toFixed(1)}m)`);
    }
  }
  findings.push({
    severity: tightRooms.length === 0 ? 'pass' : 'warning',
    check: 'Minimum room widths',
    detail: tightRooms.length === 0
      ? `All ${spec.rooms.length} zoned rooms meet minimum clear span guidelines.`
      : `Narrow zone(s): ${tightRooms.join(', ')}. Consider widening the footprint or removing a crowded room.`,
  });

  // 5. Level stacking on 2-story plans
  if (bp.stories === 2) {
    const l2Count = spec.rooms.filter((r) => r.level === 2).length;
    findings.push({
      severity: l2Count > 0 ? 'pass' : 'error',
      check: 'Upper-level occupancy',
      detail: l2Count > 0
        ? `Level 2 has ${l2Count} zoned rooms cleanly stacked above Level 1.`
        : 'Level 2 is empty on a 2-story building.',
    });
  }

  // 6. Wet-room privacy glazing check
  const frostedCount = extWalls.flatMap((w) => w.openings).filter((o) => o.type === 'frosted-window').length;
  const bathCount = spec.rooms.filter((r) => r.type === 'bathroom').length;
  findings.push({
    severity: bathCount === 0 || frostedCount > 0 ? 'pass' : 'warning',
    check: 'Bathroom privacy glazing',
    detail: `${frostedCount} frosted glazing unit(s) provided for ${bathCount} bathroom(s).`,
  });

  return {
    passed: findings.every((f) => f.severity !== 'error'),
    errorCount: findings.filter((f) => f.severity === 'error').length,
    warningCount: findings.filter((f) => f.severity === 'warning').length,
    findings,
  };
}

const AGENT_TOOLS = [
  {
    type: 'function' as const,
    name: 'inspect_current_plan',
    description:
      'Inspect the exact current 3D architectural blueprint, dimensions, room list, wall/opening counts, stair clearance, and latest 3D verification report.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'run_spatial_audit',
    description:
      'Run a strict mathematical BIM & geometry audit on the current house checking exterior opening bounds, partition-to-window joins, stair void clearance, minimum clear room widths, upper-level occupancy, and bathroom privacy glazing.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'modify_building_dimensions',
    description:
      'Change the house footprint width, depth, ceiling wallHeight, stories (1 or 2), or roofType. Automatically re-solves all walls, openings, stairs, and updates the live 3D viewport.',
    parameters: {
      type: 'object',
      properties: {
        footprintWidth: { type: 'number', description: 'Width in meters (11.6 to 18.0).' },
        footprintDepth: { type: 'number', description: 'Depth in meters (8.2 to 12.0).' },
        wallHeight: { type: 'number', description: 'Ceiling height in meters (2.9 to 3.6).' },
        stories: { type: 'integer', description: 'Number of stories: 1 or 2.' },
        roofType: { type: 'string', enum: ['flat', 'gable', 'shed'] },
        name: { type: 'string', description: 'Optional updated building name.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'edit_rooms',
    description:
      'Add, remove, or update rooms on the current house blueprint, then re-solve canonical walls, exterior openings, doors, and update the live 3D house.',
    parameters: {
      type: 'object',
      properties: {
        operations: {
          type: 'array',
          description: 'List of room mutations to apply sequentially.',
          items: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['add', 'remove', 'update'] },
              roomId: { type: 'string', description: 'Existing room id or name fragment (for remove/update).' },
              name: { type: 'string', description: 'Room name (e.g., Home Office, Spa Bath).' },
              shortLabel: { type: 'string', description: '1-word label (e.g., Office, Spa).' },
              level: { type: 'integer', description: 'Floor level: 1 or 2.' },
              type: {
                type: 'string',
                enum: ['living', 'dining', 'kitchen', 'primary-bedroom', 'bedroom', 'bathroom', 'study', 'lounge', 'foyer'],
              },
              description: { type: 'string' },
            },
            required: ['action'],
          },
        },
      },
      required: ['operations'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_materials_and_features',
    description:
      'Update architectural exterior cladding, flooring, palette hex colors, interior theme, lighting preset, or exterior features (hasPool, hasSolar, hasSkylight, hasBalcony, treeCount).',
    parameters: {
      type: 'object',
      properties: {
        exteriorWall: { type: 'string', description: '6-digit hex color for main exterior plaster/stucco.' },
        accentCladding: { type: 'string', enum: ['cedar', 'concrete', 'plasterDark', 'walnut'] },
        flooring: { type: 'string', enum: ['oak', 'travertine', 'concrete', 'marble'] },
        roofColor: { type: 'string', description: '6-digit hex color for roof fascia and standing seam.' },
        interiorTheme: { type: 'string', enum: ['ivory-walnut', 'warm-oak', 'dark-obsidian'] },
        lightingPreset: { type: 'string', enum: ['morning', 'noon', 'golden', 'dusk', 'night'] },
        hasPool: { type: 'boolean' },
        hasSolar: { type: 'boolean' },
        hasSkylight: { type: 'boolean' },
        hasBalcony: { type: 'boolean' },
        treeCount: { type: 'integer', description: 'Number of landscape trees (4 to 12).' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'create_new_house',
    description:
      'Design and build a brand-new architectural house blueprint from scratch, re-solve it with canonical geometry, and optionally open the 6-stage Build Rail.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        tagline: { type: 'string' },
        style: {
          type: 'string',
          enum: ['modern-pavilion', 'coastal-villa', 'scandinavian-gable', 'desert-courtyard', 'urban-loft'],
        },
        stories: { type: 'integer' },
        footprintWidth: { type: 'number' },
        footprintDepth: { type: 'number' },
        wallHeight: { type: 'number' },
        roofType: { type: 'string', enum: ['flat', 'gable', 'shed'] },
        exteriorWall: { type: 'string' },
        roofColor: { type: 'string' },
        accentCladding: { type: 'string', enum: ['cedar', 'concrete', 'plasterDark', 'walnut'] },
        flooring: { type: 'string', enum: ['oak', 'travertine', 'concrete', 'marble'] },
        lightingPreset: { type: 'string', enum: ['morning', 'noon', 'golden', 'dusk', 'night'] },
        interiorTheme: { type: 'string', enum: ['ivory-walnut', 'warm-oak', 'dark-obsidian'] },
        hasPool: { type: 'boolean' },
        hasSolar: { type: 'boolean' },
        hasSkylight: { type: 'boolean' },
        hasBalcony: { type: 'boolean' },
        treeCount: { type: 'integer' },
        startBuildRail: { type: 'boolean', description: 'If true, opens the step-by-step 6-stage build rail at Stage 01.' },
        rooms: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              shortLabel: { type: 'string' },
              level: { type: 'integer' },
              type: {
                type: 'string',
                enum: ['living', 'dining', 'kitchen', 'primary-bedroom', 'bedroom', 'bathroom', 'study', 'lounge', 'foyer'],
              },
              description: { type: 'string' },
            },
            required: ['name', 'level', 'type'],
          },
        },
      },
      required: ['name', 'stories', 'rooms'],
    },
  },
  {
    type: 'function' as const,
    name: 'control_viewport',
    description:
      'Control the live 3D viewer camera, lighting time of day, interior theme, room focus, 6-stage AI Build Rail stage, or Studio Export/QC modal tab.',
    parameters: {
      type: 'object',
      properties: {
        viewMode: { type: 'string', enum: ['exterior', 'street', 'cutaway', 'level1', 'level2', 'top'] },
        lightingPreset: { type: 'string', enum: ['morning', 'noon', 'golden', 'dusk', 'night'] },
        interiorTheme: { type: 'string', enum: ['ivory-walnut', 'warm-oak', 'dark-obsidian'] },
        buildStage: { type: 'integer', description: '1..6 to show step-by-step build stage, or 0 to show full model and exit rail.' },
        focusRoomQuery: { type: 'string', description: 'Room name or label to fly the camera inside (e.g., living, kitchen, primary).' },
        openStudioTab: { type: 'string', enum: ['blender', 'qc', 'higgsfield'] },
      },
    },
  },
];

const SYSTEM_INSTRUCTION =
  'You are Atelier AI — a calm, incisive, senior principal architect, BIM engineer, and 3D visualization director embedded inside Atelier Plan. ' +
  'Think carefully through spatial logic, circulation, daylighting, structure, privacy, material realism, and buildability before answering or editing. ' +
  'CRITICAL RULES: ' +
  '(1) Whenever the user asks to inspect, audit, resize, add/remove rooms, restyle, create a new house, switch views/lighting/stages, or fix spatial issues, ALWAYS call the appropriate tool(s) first — never pretend you changed the 3D scene without executing a tool. ' +
  '(2) If the user attaches a 3D viewport image or floor plan image, analyze concrete visual issues candidly (wall alignment, window/door placement, stair clearances, ceiling/soffit material separation, furniture proportions, lighting, greenery). ' +
  '(3) Respect real architectural standards: clear room widths, sunlit South public rooms, frosted privacy glazing on bathrooms, kitchen ribbon windows (sill >= 1.0 m), unobstructed entry corridor, safe stair cutout, matte white plaster interior ceilings vs cedar exterior soffits. ' +
  '(4) Write crisp, structured, direct Markdown responses with concrete metric measurements (m, m²). No hype, no emojis, no fluff. After making edits, briefly summarize exactly what changed and any remaining recommendation.';

function extractThoughtText(steps: unknown[]): string {
  const chunks: string[] = [];
  for (const raw of steps) {
    const step = raw as { type?: string; summary?: Array<{ type?: string; text?: string }> };
    if (step?.type === 'thought' && Array.isArray(step.summary)) {
      const txt = step.summary
        .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text as string)
        .join('')
        .trim();
      if (txt) chunks.push(txt);
    }
  }
  return chunks.join('\n\n').trim();
}

function makeRoomId(name: string, idx: number): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20);
  return `${slug || 'room'}-${idx}`;
}

export async function runArchitectAgent(input: RunArchitectAgentInput): Promise<void> {
  const { ai, sanitizeBlueprint, emit } = input;
  let workingBp: ArchitecturalBlueprint | null = input.currentBlueprint
    ? structuredClone(input.currentBlueprint)
    : null;

  const ensureEditableBp = (): ArchitecturalBlueprint => {
    if (!workingBp) {
      workingBp = buildFlagshipBaseline();
    }
    return workingBp;
  };

  // Build stateless multi-turn conversation history
  const trimmedHistory = input.messages.slice(-14);
  const conversationInput: Array<Record<string, unknown>> = [];

  for (let i = 0; i < trimmedHistory.length; i++) {
    const msg = trimmedHistory[i];
    const isLastUser = i === trimmedHistory.length - 1 && msg.role === 'user';
    if (msg.role === 'user') {
      const blocks: Array<Record<string, unknown>> = [];
      if (isLastUser && input.imageAttachment) {
        blocks.push({
          type: 'image',
          mime_type: input.imageAttachment.mimeType,
          data: input.imageAttachment.data,
        });
      }
      const contextPrefix =
        isLastUser
          ? `[Live Scene Context: ${
              workingBp
                ? `"${workingBp.name}" (${workingBp.stories}F, ${workingBp.footprintWidth}×${workingBp.footprintDepth}m, ${workingBp.rooms.length} rooms, roof=${workingBp.roofType}, theme=${workingBp.interiorTheme ?? 'ivory-walnut'})`
                : 'Default Courtyard Pavilion (2F, 14.5×9.6m, 9 rooms)'
            }]\n\n`
          : '';
      blocks.push({ type: 'text', text: `${contextPrefix}${msg.text}` });
      conversationInput.push({ type: 'user_input', content: blocks });
    } else {
      conversationInput.push({
        type: 'model_output',
        content: [{ type: 'text', text: msg.text }],
      });
    }
  }

  const executeTool = (name: string, args: Record<string, unknown>): { result: unknown; trace: AgentToolTrace; actions: AgentUiAction[] } => {
    const id = `tool-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const actions: AgentUiAction[] = [];

    try {
      if (name === 'inspect_current_plan') {
        const bp = ensureEditableBp();
        const info = summarizeBlueprint(bp);
        return {
          result: info,
          actions,
          trace: {
            id,
            name,
            label: 'Inspected plan',
            status: 'done',
            summary: `${info.name} · ${info.stories}F · ${info.footprintWidthM}×${info.footprintDepthM} m · ${info.rooms.length} rooms`,
          },
        };
      }

      if (name === 'run_spatial_audit') {
        const bp = ensureEditableBp();
        const audit = runMathematicalSpatialAudit(bp);
        return {
          result: audit,
          actions,
          trace: {
            id,
            name,
            label: 'Spatial BIM audit',
            status: 'done',
            summary: audit.passed
              ? `Passed (${audit.warningCount} warning${audit.warningCount === 1 ? '' : 's'})`
              : `${audit.errorCount} error(s), ${audit.warningCount} warning(s)`,
          },
        };
      }

      if (name === 'modify_building_dimensions') {
        const prev = ensureEditableBp();
        const nextRaw: Record<string, unknown> = {
          ...prev,
          footprintWidth: args.footprintWidth ?? prev.footprintWidth,
          footprintDepth: args.footprintDepth ?? prev.footprintDepth,
          wallHeight: args.wallHeight ?? prev.wallHeight,
          stories: args.stories === 1 || args.stories === 2 ? args.stories : prev.stories,
          roofType:
            typeof args.roofType === 'string' && VALID_ROOFS.has(args.roofType as RoofType)
              ? args.roofType
              : prev.roofType,
          name: typeof args.name === 'string' && args.name.trim() ? args.name.trim() : prev.name,
        };
        const sanitized = sanitizeBlueprint(nextRaw);
        const solved = solveCanonicalBuilding(sanitized);
        workingBp = solved.blueprint;
        actions.push({ type: 'apply_blueprint', blueprint: workingBp, saveNew: false });
        return {
          result: { status: 'updated', plan: summarizeBlueprint(workingBp) },
          actions,
          trace: {
            id,
            name,
            label: 'Re-solved dimensions',
            status: 'done',
            summary: `${workingBp.footprintWidth}×${workingBp.footprintDepth} m · ${workingBp.stories}F · ${workingBp.roofType} roof`,
          },
        };
      }

      if (name === 'edit_rooms') {
        const prev = ensureEditableBp();
        const ops = Array.isArray(args.operations) ? args.operations : [];
        let rooms: BlueprintRoomSpec[] = prev.rooms.map((r) => ({ ...r }));
        const changes: string[] = [];

        for (const rawOp of ops) {
          if (!rawOp || typeof rawOp !== 'object') continue;
          const op = rawOp as Record<string, unknown>;
          const action = String(op.action || '');
          const q = String(op.roomId || op.name || '').toLowerCase().trim();

          if (action === 'add' && rooms.length < 10) {
            const roomName = String(op.name || 'New Room').trim().slice(0, 32);
            const rType =
              typeof op.type === 'string' && VALID_ROOM_TYPES.has(op.type as RoomFunctionType)
                ? (op.type as RoomFunctionType)
                : 'study';
            const lvl: 1 | 2 = prev.stories === 1 ? 1 : Number(op.level) === 2 ? 2 : 1;
            rooms.push({
              id: makeRoomId(roomName, rooms.length + 1),
              name: roomName,
              shortLabel: String(op.shortLabel || roomName.split(' ')[0]).slice(0, 14),
              level: lvl,
              type: rType,
              description: String(op.description || `${roomName} on Level ${lvl}.`).slice(0, 180),
            });
            changes.push(`+ ${roomName} (L${lvl})`);
          } else if (action === 'remove' && rooms.length > 1) {
            const idx = rooms.findIndex(
              (r) =>
                r.id.toLowerCase() === q ||
                r.name.toLowerCase().includes(q) ||
                r.shortLabel.toLowerCase() === q
            );
            if (idx !== -1) {
              const removed = rooms.splice(idx, 1)[0];
              changes.push(`− ${removed.name}`);
            }
          } else if (action === 'update') {
            const target = rooms.find(
              (r) =>
                r.id.toLowerCase() === q ||
                r.name.toLowerCase().includes(q) ||
                r.shortLabel.toLowerCase() === q
            );
            if (target) {
              if (typeof op.name === 'string' && op.name.trim()) target.name = op.name.trim().slice(0, 32);
              if (typeof op.shortLabel === 'string' && op.shortLabel.trim()) {
                target.shortLabel = op.shortLabel.trim().slice(0, 14);
              }
              if (op.level === 1 || op.level === 2) {
                target.level = prev.stories === 1 ? 1 : (op.level as 1 | 2);
              }
              if (typeof op.type === 'string' && VALID_ROOM_TYPES.has(op.type as RoomFunctionType)) {
                target.type = op.type as RoomFunctionType;
              }
              if (typeof op.description === 'string' && op.description.trim()) {
                target.description = op.description.trim().slice(0, 180);
              }
              changes.push(`~ ${target.name}`);
            }
          }
        }

        const sanitized = sanitizeBlueprint({ ...prev, rooms });
        const solved = solveCanonicalBuilding(sanitized);
        workingBp = solved.blueprint;
        actions.push({ type: 'apply_blueprint', blueprint: workingBp, saveNew: false });
        return {
          result: { status: 'updated', changes, plan: summarizeBlueprint(workingBp) },
          actions,
          trace: {
            id,
            name,
            label: 'Updated room program',
            status: 'done',
            summary: changes.length > 0 ? changes.join(', ') : `${workingBp.rooms.length} rooms re-solved`,
          },
        };
      }

      if (name === 'update_materials_and_features') {
        const prev = ensureEditableBp();
        const nextPalette = { ...prev.palette };
        const nextFeatures = { ...prev.features };
        const notes: string[] = [];

        if (typeof args.exteriorWall === 'string' && /^#[0-9a-fA-F]{6}$/.test(args.exteriorWall.trim())) {
          nextPalette.exteriorWall = args.exteriorWall.trim();
          notes.push(`facade ${nextPalette.exteriorWall}`);
        }
        if (typeof args.roofColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(args.roofColor.trim())) {
          nextPalette.roofColor = args.roofColor.trim();
          notes.push(`roof ${nextPalette.roofColor}`);
        }
        if (typeof args.accentCladding === 'string' && VALID_CLADDING.has(args.accentCladding as AccentCladding)) {
          nextPalette.accentCladding = args.accentCladding as AccentCladding;
          notes.push(nextPalette.accentCladding);
        }
        if (typeof args.flooring === 'string' && VALID_FLOORING.has(args.flooring as FlooringType)) {
          nextPalette.flooring = args.flooring as FlooringType;
          notes.push(`${nextPalette.flooring} floors`);
        }
        if (typeof args.lightingPreset === 'string' && VALID_LIGHTING.has(args.lightingPreset as LightingPresetId)) {
          nextPalette.lightingPreset = args.lightingPreset as LightingPresetId;
          notes.push(`${nextPalette.lightingPreset} light`);
        }
        for (const key of ['hasPool', 'hasSolar', 'hasSkylight', 'hasBalcony'] as const) {
          if (typeof args[key] === 'boolean') {
            nextFeatures[key] = args[key] as boolean;
            notes.push(`${key.replace('has', '').toLowerCase()}:${args[key] ? 'on' : 'off'}`);
          }
        }
        if (typeof args.treeCount === 'number' && Number.isFinite(args.treeCount)) {
          nextFeatures.treeCount = Math.max(4, Math.min(12, Math.round(args.treeCount)));
          notes.push(`${nextFeatures.treeCount} trees`);
        }
        const nextTheme =
          typeof args.interiorTheme === 'string' && VALID_THEMES.has(args.interiorTheme as InteriorThemeId)
            ? (args.interiorTheme as InteriorThemeId)
            : prev.interiorTheme;
        if (nextTheme && nextTheme !== prev.interiorTheme) notes.push(nextTheme);

        const sanitized = sanitizeBlueprint({
          ...prev,
          palette: nextPalette,
          features: nextFeatures,
          interiorTheme: nextTheme,
        });
        const solved = solveCanonicalBuilding(sanitized);
        workingBp = solved.blueprint;
        actions.push({ type: 'apply_blueprint', blueprint: workingBp, saveNew: false });
        return {
          result: { status: 'updated', changes: notes, plan: summarizeBlueprint(workingBp) },
          actions,
          trace: {
            id,
            name,
            label: 'Updated materials & site',
            status: 'done',
            summary: notes.slice(0, 4).join(' · ') || 'Palette updated',
          },
        };
      }

      if (name === 'create_new_house') {
        const stories: 1 | 2 = Number(args.stories) === 1 ? 1 : 2;
        const rawRooms = Array.isArray(args.rooms) ? args.rooms : [];
        const sanitized = sanitizeBlueprint({
          id: `agent-bp-${Date.now()}`,
          name: String(args.name || 'Custom Residence').slice(0, 48),
          tagline: String(args.tagline || 'Custom house designed with Atelier AI.').slice(0, 120),
          style:
            typeof args.style === 'string' && VALID_STYLES.has(args.style as BuildingStyle)
              ? args.style
              : 'modern-pavilion',
          buildingKind: 'villa',
          interiorTheme:
            typeof args.interiorTheme === 'string' && VALID_THEMES.has(args.interiorTheme as InteriorThemeId)
              ? args.interiorTheme
              : 'ivory-walnut',
          stories,
          footprintWidth: args.footprintWidth ?? 14.8,
          footprintDepth: args.footprintDepth ?? 9.6,
          wallHeight: args.wallHeight ?? 3.2,
          roofType:
            typeof args.roofType === 'string' && VALID_ROOFS.has(args.roofType as RoofType)
              ? args.roofType
              : 'flat',
          palette: {
            exteriorWall: args.exteriorWall ?? '#ede8df',
            accentCladding: args.accentCladding ?? 'cedar',
            roofColor: args.roofColor ?? '#25282c',
            flooring: args.flooring ?? 'oak',
            lightingPreset: args.lightingPreset ?? 'golden',
          },
          features: {
            hasPool: args.hasPool ?? true,
            hasSolar: args.hasSolar ?? false,
            hasSkylight: args.hasSkylight ?? true,
            hasBalcony: args.hasBalcony ?? stories === 2,
            treeCount: typeof args.treeCount === 'number' ? Math.max(4, Math.min(12, Math.round(args.treeCount))) : 8,
          },
          rooms: rawRooms,
        });
        const solved = solveCanonicalBuilding(sanitized);
        workingBp = solved.blueprint;
        const startRail = args.startBuildRail === true;
        actions.push({
          type: 'apply_blueprint',
          blueprint: workingBp,
          saveNew: true,
          startBuildRail: startRail,
        });
        return {
          result: { status: 'created', startBuildRail: startRail, plan: summarizeBlueprint(workingBp) },
          actions,
          trace: {
            id,
            name,
            label: 'Designed new house',
            status: 'done',
            summary: `${workingBp.name} · ${workingBp.stories}F · ${workingBp.footprintWidth}×${workingBp.footprintDepth} m · ${workingBp.rooms.length} rooms`,
          },
        };
      }

      if (name === 'control_viewport') {
        const parts: string[] = [];
        if (typeof args.viewMode === 'string' && VALID_VIEWS.has(args.viewMode)) {
          actions.push({
            type: 'set_view_mode',
            viewMode: args.viewMode as 'exterior' | 'street' | 'cutaway' | 'level1' | 'level2' | 'top',
          });
          parts.push(`view → ${args.viewMode}`);
        }
        if (typeof args.lightingPreset === 'string' && VALID_LIGHTING.has(args.lightingPreset as LightingPresetId)) {
          actions.push({
            type: 'set_lighting_preset',
            preset: args.lightingPreset as LightingPresetId,
          });
          parts.push(`lighting → ${args.lightingPreset}`);
        }
        if (typeof args.interiorTheme === 'string' && VALID_THEMES.has(args.interiorTheme as InteriorThemeId)) {
          actions.push({
            type: 'set_interior_theme',
            theme: args.interiorTheme as InteriorThemeId,
          });
          parts.push(`theme → ${args.interiorTheme}`);
        }
        if (typeof args.buildStage === 'number') {
          const st = Math.round(args.buildStage);
          actions.push({
            type: 'set_build_stage',
            stage: st >= 1 && st <= 6 ? (st as BrainBuildStage) : null,
          });
          parts.push(st >= 1 && st <= 6 ? `stage → 0${st}` : 'exited build rail');
        }
        if (typeof args.focusRoomQuery === 'string' && args.focusRoomQuery.trim()) {
          actions.push({ type: 'focus_room', roomQuery: args.focusRoomQuery.trim() });
          parts.push(`focus → ${args.focusRoomQuery.trim()}`);
        }
        if (
          args.openStudioTab === 'blender' ||
          args.openStudioTab === 'qc' ||
          args.openStudioTab === 'higgsfield'
        ) {
          actions.push({ type: 'open_studio_tab', tab: args.openStudioTab });
          parts.push(`studio → ${args.openStudioTab}`);
        }
        return {
          result: { status: 'applied', applied: parts },
          actions,
          trace: {
            id,
            name,
            label: 'Updated 3D studio',
            status: 'done',
            summary: parts.join(' · ') || 'No viewport changes requested',
          },
        };
      }

      return {
        result: { error: `Unknown tool: ${name}` },
        actions,
        trace: { id, name, label: name, status: 'error', summary: 'Unknown tool requested' },
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Tool execution error';
      return {
        result: { error: message },
        actions,
        trace: { id, name, label: name, status: 'error', summary: message.slice(0, 120) },
      };
    }
  };

  emit({ event: 'status', data: { label: 'Thinking through the architecture…' } });

  const allThinking: string[] = [];
  let finalText = '';
  const MAX_ROUNDS = 4;

  const isTransientError = (err: unknown): boolean => {
    const msg = err instanceof Error ? err.message : String(err);
    const status = (err as { status?: number })?.status;
    if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
      return true;
    }
    return /429|500|502|503|504|rate limit|overloaded|fetch failed|ECONNRESET|ETIMEDOUT|socket hang up/i.test(msg);
  };

  const callInteractionWithRetry = async (round: number) => {
    const thinkingLevel = round === 0 ? 'medium' : 'low';
    for (let attempt = 0; attempt < 2; attempt++) {
      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error('AI request timed out. Please try again.'));
          }, 45_000);
        });
        const res = await Promise.race([
          ai.interactions.create({
            model: 'gemini-helium',
            system_instruction: SYSTEM_INSTRUCTION,
            input: conversationInput as never,
            tools: AGENT_TOOLS,
            generation_config: { thinking_level: thinkingLevel },
            store: false,
          }),
          timeoutPromise,
        ]);
        if (timer) clearTimeout(timer);
        return res;
      } catch (err) {
        if (timer) clearTimeout(timer);
        if (attempt === 0 && isTransientError(err)) {
          emit({ event: 'status', data: { label: 'Connection hiccup — retrying…' } });
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        throw err;
      }
    }
    throw new Error('Unable to reach Atelier AI right now.');
  };

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const interaction = await callInteractionWithRetry(round);

    const steps = (interaction.steps ?? []) as unknown[];
    const thought = extractThoughtText(steps);
    if (thought) {
      allThinking.push(thought);
      emit({ event: 'thinking', data: { text: allThinking.join('\n\n') } });
    }

    const pendingCalls = steps.filter(
      (s): s is { type: 'function_call'; id: string; name: string; arguments?: Record<string, unknown> } =>
        Boolean(s) && typeof s === 'object' && (s as { type?: string }).type === 'function_call'
    );

    if (pendingCalls.length === 0) {
      finalText = (interaction.output_text ?? '').trim();
      break;
    }

    // Preserve exact model steps (including thought signatures & tool calls) for stateless replay
    conversationInput.push(...(steps as Array<Record<string, unknown>>));

    const resultSteps: Array<Record<string, unknown>> = [];
    for (const call of pendingCalls) {
      emit({ event: 'status', data: { label: `Running ${call.name.replace(/_/g, ' ')}…` } });
      const { result, trace, actions } = executeTool(
        call.name,
        call.arguments && typeof call.arguments === 'object' ? call.arguments : {}
      );
      emit({ event: 'tool', data: trace });
      for (const act of actions) {
        emit({ event: 'action', data: act });
      }
      resultSteps.push({
        type: 'function_result',
        call_id: call.id,
        name: call.name,
        result: JSON.stringify(result),
      });
    }

    conversationInput.push(...resultSteps);
    emit({ event: 'status', data: { label: 'Reviewing updated geometry…' } });
  }

  if (!finalText) {
    finalText = 'Completed the requested architectural updates in the 3D viewport.';
  }

  emit({ event: 'text', data: { text: finalText } });
  emit({ event: 'done', data: { hasBlueprintUpdate: Boolean(workingBp) } });
}
