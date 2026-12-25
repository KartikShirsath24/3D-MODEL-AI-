import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';

export interface BlenderSceneSettings {
  buildingName: string;
  glbFilename: string;
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  fovDeg: number;
  animateTurntable: boolean;
  isTower?: boolean;
  towerFloors?: number;
  activeFloor?: number;
}

function sanitizeFilename(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'atelier-plan-model';
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Exports a Three.js Object3D hierarchy directly as a binary glTF 2.0 (.glb) file
 * preserving PBR materials, embedded procedural textures, and exact metric scale (1 unit = 1m).
 */
export async function exportSceneToGLB(
  target: THREE.Object3D,
  buildingName: string
): Promise<string> {
  const exporter = new GLTFExporter();
  const base = sanitizeFilename(buildingName);
  const filename = `${base}.glb`;

  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      target,
      (res) => {
        if (res instanceof ArrayBuffer) {
          resolve(res);
        } else {
          reject(new Error('Expected binary GLB output from exporter.'));
        }
      },
      (err) => reject(err instanceof Error ? err : new Error('GLB export failed.')),
      {
        binary: true,
        onlyVisible: true,
        includeCustomExtensions: false,
      }
    );
  });

  triggerDownload(
    new Blob([buffer], { type: 'model/gltf-binary' }),
    filename
  );
  return filename;
}

/**
 * Exports a Three.js Object3D hierarchy as universal Wavefront OBJ (.obj) geometry.
 */
export function exportSceneToOBJ(
  target: THREE.Object3D,
  buildingName: string
): string {
  const exporter = new OBJExporter();
  const base = sanitizeFilename(buildingName);
  const filename = `${base}.obj`;
  const objText = exporter.parse(target);
  triggerDownload(new Blob([objText], { type: 'text/plain;charset=utf-8' }), filename);
  return filename;
}

/**
 * Exports a Three.js Object3D hierarchy as editable JSON glTF 2.0 (.gltf) with embedded textures.
 */
export async function exportSceneToGLTF(
  target: THREE.Object3D,
  buildingName: string
): Promise<string> {
  const exporter = new GLTFExporter();
  const base = sanitizeFilename(buildingName);
  const filename = `${base}.gltf`;

  const json = await new Promise<Record<string, unknown>>((resolve, reject) => {
    exporter.parse(
      target,
      (res) => {
        if (res && typeof res === 'object' && !(res instanceof ArrayBuffer)) {
          resolve(res as Record<string, unknown>);
        } else {
          reject(new Error('Expected JSON GLTF output from exporter.'));
        }
      },
      (err) => reject(err instanceof Error ? err : new Error('GLTF export failed.')),
      {
        binary: false,
        onlyVisible: true,
        includeCustomExtensions: false,
      }
    );
  });

  triggerDownload(
    new Blob([JSON.stringify(json, null, 2)], { type: 'model/gltf+json;charset=utf-8' }),
    filename
  );
  return filename;
}

/**
 * Downloads a structured JSON deliverable (material schedule, validation report, QC patch).
 */
export function downloadJsonFile(data: unknown, filename: string): void {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]+/g, '-');
  triggerDownload(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' }),
    safeName
  );
}

/**
 * Shared Blender Python Cycles + AgX + Nishita Sky configuration snippet.
 */
function buildCyclesWorldSnippet(sunElevRad: string, sunAzRad: string): string {
  return `# Configure Cycles Renderer & AgX Architectural Color Management
scene.render.engine = 'CYCLES'
scene.cycles.device = 'GPU'
scene.cycles.samples = 192
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 8
scene.cycles.diffuse_bounces = 4
scene.cycles.glossy_bounces = 4
scene.cycles.transmission_bounces = 8
scene.render.resolution_x = 1920
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'

scene.view_settings.view_transform = 'AgX'
try:
    scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass
scene.view_settings.exposure = -0.15

# Configure Physical Nishita Sky matching Atelier Plan sun angles
world = bpy.data.worlds.new("AtelierSky")
scene.world = world
world.use_nodes = True
nodes = world.node_tree.nodes
links = world.node_tree.links
nodes.clear()

sky = nodes.new(type='ShaderNodeTexSky')
sky.sky_type = 'NISHITA'
sky.sun_disc = True
sky.sun_elevation = ${sunElevRad}
sky.sun_rotation = ${sunAzRad}
sky.air_density = 1.05
sky.dust_density = 0.75
sky.ozone_density = 1.0

bg = nodes.new(type='ShaderNodeBackground')
bg.inputs['Strength'].default_value = 0.35

out = nodes.new(type='ShaderNodeOutputWorld')
links.new(sky.outputs['Color'], bg.inputs['Color'])
links.new(bg.outputs['Background'], out.inputs['Surface'])`;
}

/**
 * Generates a Blender 4.x Python (bpy) ArchViz script that imports the exported .glb,
 * upgrades materials with Cycles Ambient Occlusion crevice shading, micro Bevel edge
 * catchlights, and Fresnel glass shaders, builds a multi-camera shot pack, configures
 * Cycles + AgX + Nishita Sky, and optionally adds a 360-degree turntable animation.
 */
export function exportBlenderPythonScript(settings: BlenderSceneSettings): string {
  const base = sanitizeFilename(settings.buildingName);
  const scriptFilename = `${base}_blender_setup.py`;
  const safeName = JSON.stringify(settings.buildingName);
  const safeGlb = JSON.stringify(settings.glbFilename || `${base}.glb`);

  // Convert Three.js Y-up (x, y, z) -> Blender Z-up (x, -z, y)
  const cx = settings.cameraPos[0].toFixed(3);
  const cy = (-settings.cameraPos[2]).toFixed(3);
  const cz = settings.cameraPos[1].toFixed(3);

  const tx = settings.cameraTarget[0].toFixed(3);
  const ty = (-settings.cameraTarget[2]).toFixed(3);
  const tz = settings.cameraTarget[1].toFixed(3);

  const sunElevRad = ((Math.max(4, Math.min(86, settings.sunElevationDeg)) * Math.PI) / 180).toFixed(4);
  const sunAzRad = ((settings.sunAzimuthDeg * Math.PI) / 180).toFixed(4);
  const fovRad = ((Math.max(20, Math.min(90, settings.fovDeg)) * Math.PI) / 180).toFixed(4);

  const turntableBlock = settings.animateTurntable
    ? `
# Optional 360-degree architectural turntable camera rig (120 frames @ 24fps = 5s)
pivot = bpy.data.objects.new("CameraPivot", None)
pivot.location = Vector((${tx}, ${ty}, ${tz}))
scene.collection.objects.link(pivot)
cam_obj.parent = pivot
cam_obj.matrix_parent_inverse = pivot.matrix_world.inverted()

scene.frame_start = 1
scene.frame_end = 120
scene.render.fps = 24
pivot.rotation_euler = (0.0, 0.0, 0.0)
pivot.keyframe_insert(data_path="rotation_euler", frame=1)
pivot.rotation_euler = (0.0, 0.0, math.radians(360.0))
pivot.keyframe_insert(data_path="rotation_euler", frame=120)
if pivot.animation_data and pivot.animation_data.action:
    for fcurve in pivot.animation_data.action.fcurves:
        for kp in fcurve.keyframe_points:
            kp.interpolation = 'LINEAR'
`
    : '';

  const py = `"""
Atelier Plan -> Blender 4.x Cycles ArchViz Upgrade Script
Project: ${settings.buildingName.replace(/[\r\n]/g, ' ')}

What this script does automatically:
  1. Imports ${settings.glbFilename || `${base}.glb`} at exact metric scale (1 unit = 1m).
  2. Upgrades materials with Cycles Ambient Occlusion crevice shading,
     micro-Bevel edge catchlights, and physical architectural glass/marble BSDF settings.
  3. Configures Cycles GPU + OpenImageDenoise + AgX Medium High Contrast + Nishita Sky.
  4. Adds an architectural multi-camera rig matching your active viewport.
  5. Saves a ready-to-render .blend file beside this script.

How to run:
  Blender 4.x -> Scripting tab -> Open this file -> Run Script
  OR headless: blender --background --python ${scriptFilename}
"""

import math
import os
import bpy
from mathutils import Vector

PROJECT_NAME = ${safeName}
GLB_FILENAME = ${safeGlb}

# Reset scene cleanly
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.0

# Locate exported .glb next to this script
script_dir = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
glb_path = os.path.join(script_dir, GLB_FILENAME)
if not os.path.exists(glb_path):
    glb_path = os.path.join(os.getcwd(), GLB_FILENAME)

if os.path.exists(glb_path):
    bpy.ops.import_scene.gltf(filepath=glb_path)
    print(f"[Atelier Plan] Imported {glb_path}")
else:
    print(f"[Atelier Plan] WARNING: Could not find {glb_path}. Import manually via File -> Import -> glTF 2.0.")

# ArchViz Shader Enhancement Pass: AO crevice mix + micro Bevel edge highlights
def upgrade_archviz_material(mat):
    if not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf:
        return

    name_l = mat.name.lower()
    # Skip emissive lighting strips
    emit_input = bsdf.inputs.get('Emission Strength')
    if emit_input and emit_input.default_value > 0.4:
        return

    # Architectural Bevel shader for photoreal edge specular catchlights
    if not bsdf.inputs['Normal'].is_linked:
        bevel = nt.nodes.new('ShaderNodeBevel')
        bevel.samples = 4
        bevel.inputs['Radius'].default_value = 0.015 if 'glass' not in name_l else 0.003
        nt.links.new(bevel.outputs['Normal'], bsdf.inputs['Normal'])

    # Upgrade clear/reflective architectural glass
    if 'glass' in name_l:
        bsdf.inputs['IOR'].default_value = 1.52
        if 'Coat Weight' in bsdf.inputs:
            bsdf.inputs['Coat Weight'].default_value = 1.0
            bsdf.inputs['Coat Roughness'].default_value = 0.04
        return

    # Inject subtle Cycles Ambient Occlusion darkening into wall/slab crevices
    base_inp = bsdf.inputs.get('Base Color')
    if base_inp and not base_inp.is_linked:
        ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
        ao.samples = 8
        ao.inputs['Distance'].default_value = 0.65
        col = tuple(base_inp.default_value)
        ao.inputs['Color'].default_value = col

        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 0.32
        mix.inputs[6].default_value = col
        nt.links.new(ao.outputs['AO'], mix.inputs[7])
        nt.links.new(mix.outputs[2], base_inp)

for mat in bpy.data.materials:
    upgrade_archviz_material(mat)

${buildCyclesWorldSnippet(sunElevRad, sunAzRad)}

# Helper to add named camera aimed at a Z-up target
def create_camera(name, loc, target, fov_rad):
    cam_data = bpy.data.cameras.new(name=name)
    cam_data.lens_unit = 'FOV'
    cam_data.angle = fov_rad
    cam_data.clip_start = 0.1
    cam_data.clip_end = 1000.0
    obj = bpy.data.objects.new(name=name, object_data=cam_data)
    scene.collection.objects.link(obj)
    obj.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    return obj

# Active viewport camera (exact Y-up -> Z-up match)
cam_obj = create_camera("AtelierCamera_Active", (${cx}, ${cy}, ${cz}), (${tx}, ${ty}, ${tz}), ${fovRad})
scene.camera = cam_obj

# Bonus ArchViz shot pack for instant gallery rendering
create_camera("AtelierCamera_HeroLow", (26.0, -34.0, 5.5), (0.0, 0.0, 14.0), math.radians(46.0))
create_camera("AtelierCamera_Aerial", (42.0, -52.0, 48.0), (0.0, 0.0, 18.0), math.radians(40.0))
${turntableBlock}
# Save ready-to-render .blend project
blend_out = os.path.join(script_dir, os.path.splitext(GLB_FILENAME)[0] + "_archviz.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend_out)
print(f"[Atelier Plan] Saved Cycles ArchViz scene to {blend_out}")
`;

  triggerDownload(new Blob([py], { type: 'text/x-python;charset=utf-8' }), scriptFilename);
  return scriptFilename;
}

/**
 * Generates a standalone native Blender 4.x Python (bpy) procedural generator that
 * constructs the full luxury H-shaped residential tower (Atelier Empire) from scratch
 * using native Blender modifiers (ARRAY, BEVEL), collections, timber podium colonnade,
 * vertical bronze signage, feather palm trees, open sky garden pergola, and a Cycles
 * AgX + Nishita Sky camera rig — no .glb file required!
 */
export function exportProceduralBlenderTowerScript(
  settings: Pick<
    BlenderSceneSettings,
    'buildingName' | 'sunAzimuthDeg' | 'sunElevationDeg' | 'animateTurntable' | 'towerFloors'
  >
): string {
  const floors = Math.max(6, Math.min(24, Math.round(settings.towerFloors ?? 14)));
  const base = sanitizeFilename(settings.buildingName || 'atelier-empire');
  const scriptFilename = `${base}_native_tower_builder.py`;
  const sunElevRad = ((Math.max(4, Math.min(86, settings.sunElevationDeg)) * Math.PI) / 180).toFixed(4);
  const sunAzRad = ((settings.sunAzimuthDeg * Math.PI) / 180).toFixed(4);

  const turntableBlock = settings.animateTurntable
    ? `
pivot = bpy.data.objects.new("HeroTurntable", None)
pivot.location = Vector((0.0, 0.0, total_h * 0.45))
scene.collection.objects.link(pivot)
cam_hero.parent = pivot
cam_hero.matrix_parent_inverse = pivot.matrix_world.inverted()
scene.frame_start = 1
scene.frame_end = 120
scene.render.fps = 24
pivot.rotation_euler = (0.0, 0.0, 0.0)
pivot.keyframe_insert(data_path="rotation_euler", frame=1)
pivot.rotation_euler = (0.0, 0.0, math.radians(360.0))
pivot.keyframe_insert(data_path="rotation_euler", frame=120)
if pivot.animation_data and pivot.animation_data.action:
    for fcurve in pivot.animation_data.action.fcurves:
        for kp in fcurve.keyframe_points:
            kp.interpolation = 'LINEAR'
`
    : '';

  const py = `"""
Atelier Empire — Standalone Procedural Blender 4.x H-Tower Generator (bpy)
Zero external files needed! Builds a clean, editable ${floors}-story luxury
residential tower natively inside Blender using Collections, Bevel & Array modifiers,
Cycles GPU rendering, AgX color management, and physical Nishita sky.

How to run:
  1. Open Blender 4.x -> Scripting tab -> Open this file -> Run Script
  2. Or headless: blender --background --python ${scriptFilename}
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector

FLOORS = ${floors}
PODIUM_H = 4.6
FLOOR_H = 3.2
total_h = PODIUM_H + FLOORS * FLOOR_H

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'

def make_collection(name):
    col = bpy.data.collections.new(name)
    scene.collection.children.link(col)
    return col

col_podium = make_collection("01_Podium_Site")
col_tower = make_collection("02_Tower_Structure")
col_balc = make_collection("03_Glass_Balconies")
col_roof = make_collection("04_Sky_Garden")
col_cams = make_collection("05_Cameras")

def link_only(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)

def make_pbr(name, color, rough=0.72, metal=0.0, coat=0.0, emit=0.0, bevel_r=0.015):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emit > 0 and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit
    if bevel_r > 0:
        bv = nt.nodes.new("ShaderNodeBevel")
        bv.samples = 4
        bv.inputs["Radius"].default_value = bevel_r
        nt.links.new(bv.outputs["Normal"], bsdf.inputs["Normal"])
    return mat

mat_white = make_pbr("Arch_WhiteConcrete", (0.91, 0.90, 0.87), rough=0.72, bevel_r=0.018)
mat_spandrel = make_pbr("Arch_DarkBronzeWall", (0.17, 0.15, 0.14), rough=0.78, metal=0.08)
mat_glass = make_pbr("Arch_ReflectiveGlass", (0.14, 0.24, 0.31), rough=0.06, metal=0.65, coat=1.0, bevel_r=0.004)
mat_lit = make_pbr("Arch_WarmLitWindow", (0.98, 0.82, 0.56), rough=0.2, emit=2.6, bevel_r=0.0)
mat_bronze = make_pbr("Arch_AnodizedBronze", (0.34, 0.26, 0.19), rough=0.38, metal=0.82)
mat_wood = make_pbr("Arch_WalnutTimber", (0.42, 0.26, 0.14), rough=0.58)
mat_stone = make_pbr("Arch_TravertineDeck", (0.80, 0.76, 0.69), rough=0.74)
mat_grass = make_pbr("Arch_Lawn", (0.20, 0.34, 0.14), rough=0.94, bevel_r=0.0)
mat_water = make_pbr("Arch_PoolWater", (0.12, 0.54, 0.68), rough=0.05, coat=1.0, bevel_r=0.0)

def add_box(name, size, loc, mat, col, bevel=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    if bevel > 0:
        mod = obj.modifiers.new("ArchBevel", type='BEVEL')
        mod.width = bevel
        mod.segments = 2
    link_only(obj, col)
    return obj

def add_array_z(obj, count, step_z):
    mod = obj.modifiers.new("FloorArray", type='ARRAY')
    mod.count = count
    mod.use_relative_offset = False
    mod.use_constant_offset = True
    mod.constant_offset_displace = (0.0, 0.0, step_z)
    return mod

# Ground Plane & Podium Plinth
add_box("Site_Ground", (160, 160, 0.4), (0, 0, -0.2), mat_stone, col_podium, bevel=0.0)
add_box("Podium_Plinth", (35.0, 24.0, 0.28), (0, 0, 0.14), mat_stone, col_podium)
add_box("Podium_Core", (31.0, 19.6, PODIUM_H - 0.2), (0, 0, PODIUM_H / 2 + 0.1), mat_spandrel, col_podium)
add_box("Podium_Cornice", (32.4, 21.4, 0.36), (0, 0, PODIUM_H + 0.04), mat_white, col_podium)

# Podium Glazed Lobby Front + Timber Slats
add_box("Podium_LobbyGlass", (20.4, 0.12, PODIUM_H - 0.6), (0, -9.85, PODIUM_H / 2), mat_glass, col_podium, bevel=0.0)
for i in range(-3, 4):
    add_box(f"Podium_Col_{i}", (0.58, 0.72, PODIUM_H), (i * 4.7, -10.3, PODIUM_H / 2), mat_white, col_podium)
for s in range(-12, 13):
    add_box(f"Podium_SlatL_{s}", (0.09, 0.18, PODIUM_H - 0.4), (-14.2 + s * 0.2, -10.05, PODIUM_H / 2), mat_wood, col_podium, bevel=0.0)

# Swimming Pool Terrace in Front of Podium
add_box("Pool_Deck", (18.0, 7.2, 0.22), (0, -14.8, 0.11), mat_stone, col_podium)
add_box("Pool_Water", (12.0, 4.2, 0.08), (0, -14.8, 0.21), mat_water, col_podium, bevel=0.0)

# Native H-Tower Single Story Prototype Modules + ARRAY Modifier (instant editable stack!)
wings = [
    ("WestWing", -8.9, 0.0, 10.2, 17.2, 4),
    ("EastWing",  8.9, 0.0, 10.2, 17.2, 4),
    ("CoreBridge", 0.0, 0.0,  7.6, 10.8, 3),
]

for wname, cx, cy, w, d, bays in wings:
    slab = add_box(f"{wname}_Slab", (w, d + 0.44, 0.24), (cx, cy, PODIUM_H + 0.12), mat_white, col_tower)
    add_array_z(slab, FLOORS, FLOOR_H)
    core = add_box(f"{wname}_Core", (w - 0.36, d - 0.46, FLOOR_H - 0.24), (cx, cy, PODIUM_H + FLOOR_H / 2 + 0.1), mat_spandrel, col_tower, bevel=0.0)
    add_array_z(core, FLOORS, FLOOR_H)

    bay_w = w / bays
    for b in range(bays + 1):
        fx = cx - w / 2 + b * bay_w
        if wname == "CoreBridge" and (b == 0 or b == bays):
            continue
        for ysign in (-1, 1):
            fin = add_box(f"{wname}_Fin_{b}_{ysign}", (0.26, 0.56, FLOOR_H), (fx, cy + ysign * (d / 2 + 0.02), PODIUM_H + FLOOR_H / 2), mat_white, col_tower)
            add_array_z(fin, FLOORS, FLOOR_H)

    for b in range(bays):
        bcx = cx - w / 2 + (b + 0.5) * bay_w
        for ysign in (-1, 1):
            gm = mat_lit if (b + ysign) % 5 == 0 else mat_glass
            win = add_box(f"{wname}_Win_{b}_{ysign}", (bay_w - 0.44, 0.1, FLOOR_H - 0.62), (bcx, cy + ysign * (d / 2 - 0.14), PODIUM_H + FLOOR_H / 2 + 0.05), gm, col_tower, bevel=0.0)
            add_array_z(win, FLOORS, FLOOR_H)
            mull = add_box(f"{wname}_Mul_{b}_{ysign}", (0.06, 0.14, FLOOR_H - 0.58), (bcx, cy + ysign * (d / 2 - 0.1), PODIUM_H + FLOOR_H / 2 + 0.05), mat_bronze, col_tower, bevel=0.0)
            add_array_z(mull, FLOORS, FLOOR_H)

    # Stacked Glass Balconies on Outer Wings
    if wname != "CoreBridge":
        for ysign in (-1, 1):
            by = cy + ysign * (d / 2 + 0.78)
            bslab = add_box(f"{wname}_BalSlab_{ysign}", (w - 0.24, 1.32, 0.15), (cx, by, PODIUM_H + 0.12), mat_white, col_balc)
            add_array_z(bslab, FLOORS, FLOOR_H)
            brail = add_box(f"{wname}_BalRail_{ysign}", (w - 0.36, 0.05, 0.98), (cx, by + ysign * 0.6, PODIUM_H + 0.7), mat_glass, col_balc, bevel=0.0)
            add_array_z(brail, FLOORS, FLOOR_H)

# Vertical Bronze Tower Signage Blades flanking South corner wings
add_box("TowerSign_West", (1.2, 0.18, total_h * 0.45), (-14.1, -9.2, PODIUM_H + total_h * 0.52), mat_bronze, col_tower)
add_box("TowerSign_East", (1.2, 0.18, total_h * 0.45), (14.1, -9.2, PODIUM_H + total_h * 0.52), mat_bronze, col_tower)

# Open Landscaped Rooftop Sky Garden + Parapets + Cedar Pergola
for wname, cx, cy, w, d, _ in wings:
    add_box(f"Roof_{wname}_Slab", (w + 0.3, d + 0.3, 0.28), (cx, cy, total_h + 0.14), mat_white, col_roof)
    add_box(f"Roof_{wname}_ParapetS", (w + 0.3, 0.28, 1.0), (cx, cy - d / 2 - 0.06, total_h + 0.72), mat_white, col_roof)
    add_box(f"Roof_{wname}_ParapetN", (w + 0.3, 0.28, 1.0), (cx, cy + d / 2 + 0.06, total_h + 0.72), mat_white, col_roof)
    if wname != "CoreBridge":
        add_box(f"Roof_{wname}_Garden", (7.4, 12.6, 0.18), (cx, cy, total_h + 0.34), mat_grass, col_roof)

add_box("Roof_Bulkhead", (4.8, 4.2, 2.8), (0.0, 2.5, total_h + 1.6), mat_spandrel, col_roof)
for r in range(10):
    add_box(f"Roof_PergolaRafter_{r}", (0.09, 4.0, 0.18), (-2.7 + r * 0.6, -2.5, total_h + 2.9), mat_wood, col_roof)

# Simple Arching Tropical Palm Generator along Podium Front
for idx, px in enumerate((-15.0, -9.5, 9.5, 15.0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.18, depth=6.2, location=(px, -16.2, 3.1))
    trunk = bpy.context.active_object
    trunk.name = f"PalmTrunk_{idx}"
    trunk.data.materials.append(mat_wood)
    link_only(trunk, col_podium)
    for fi in range(8):
        ang = fi * (math.pi * 2 / 8)
        f = add_box(f"PalmFrond_{idx}_{fi}", (0.45, 2.2, 0.04), (px + math.cos(ang) * 1.0, -16.2 + math.sin(ang) * 1.0, 6.1), mat_grass, col_podium, bevel=0.0)
        f.rotation_euler = (0.38, 0.0, ang - math.pi / 2)

${buildCyclesWorldSnippet(sunElevRad, sunAzRad)}

def create_camera(name, loc, target, fov_deg):
    cam_data = bpy.data.cameras.new(name=name)
    cam_data.lens_unit = 'FOV'
    cam_data.angle = math.radians(fov_deg)
    cam_data.clip_end = 1000.0
    obj = bpy.data.objects.new(name=name, object_data=cam_data)
    link_only(obj, col_cams)
    obj.location = Vector(loc)
    obj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return obj

cam_hero = create_camera("Cam_HeroExterior", (34.0, -48.0, total_h * 0.56), (0.0, 0.0, total_h * 0.44), 44.0)
create_camera("Cam_PodiumLow", (20.0, -28.0, 4.2), (0.0, -2.0, 12.0), 48.0)
create_camera("Cam_AerialOverview", (46.0, -56.0, total_h * 1.25), (0.0, 0.0, total_h * 0.42), 40.0)
scene.camera = cam_hero
${turntableBlock}
script_dir = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
blend_out = os.path.join(script_dir, "${base}_native.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend_out)
print(f"[Atelier Empire] Native Blender H-Tower saved to {blend_out}")
`;

  triggerDownload(new Blob([py], { type: 'text/x-python;charset=utf-8' }), scriptFilename);
  return scriptFilename;
}
