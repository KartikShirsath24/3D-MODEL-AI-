import type { ZipEntry } from './zipWriter';
import { COURTYARD_PAVILION_MANIFEST } from '../src/scene/sceneManifest';

export type BlenderRenderPreset = 'preview' | 'professional' | 'ultra';

export interface BlenderBundleRequest {
  buildingName: string;
  preset: BlenderRenderPreset;
  animateTurntable: boolean;
  renderImages: boolean;
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  blueprint: Record<string, unknown>;
  qcCorrections?: Array<{
    id: string;
    category: string;
    blenderFixDirective: string;
    autoFixAction?: string;
  }>;
}

export const RENDER_PRESETS: Record<
  BlenderRenderPreset,
  {
    label: string;
    samples: number;
    width: number;
    height: number;
    maxBounces: number;
    useDenoise: boolean;
    description: string;
  }
> = {
  preview: {
    label: 'Preview Quality',
    samples: 64,
    width: 1280,
    height: 720,
    maxBounces: 4,
    useDenoise: true,
    description: 'Fast geometry & composition check (64 spp · 720p).',
  },
  professional: {
    label: 'Professional Quality',
    samples: 192,
    width: 1920,
    height: 1080,
    maxBounces: 8,
    useDenoise: true,
    description: 'Balanced client presentation render (192 spp · 1080p).',
  },
  ultra: {
    label: 'Ultra Quality',
    samples: 512,
    width: 3840,
    height: 2160,
    maxBounces: 12,
    useDenoise: true,
    description: '4K studio portfolio hero render (512 spp · 2160p).',
  },
};

export const PBR_MATERIAL_CATALOG = [
  'Natural Wood Grain (Oak & Walnut)',
  'Calacatta Marble with Veins',
  'Honed Speckled Granite',
  'Board-Formed Architectural Concrete',
  'Honed Dark Basalt Plinth',
  'Natural Travertine Stone',
  'Running-Bond Exterior Brick',
  'Rectified Ceramic Tile',
  'Thin Fresnel Architectural Glass',
  'Brushed Bronze, Brass & Drainage Zinc',
  'Matte Painted Lime Plaster',
  'Woven Boucle & Linen Fabric',
  'Full-Grain Aniline Leather',
  'Varied Organic Grass & Soil',
  'Rippled Reflective Pool Water',
  'Botanical Foliage (Oak, Olive, Cypress) & Florals',
];

export const BLENDER_PIPELINE_MODULES = [
  'modules/materials.py',
  'modules/structural.py',
  'modules/architecture.py',
  'modules/facade.py',
  'modules/interiors.py',
  'modules/furniture.py',
  'modules/landscaping.py',
  'modules/lighting.py',
  'modules/cameras.py',
  'modules/rendering.py',
  'modules/qc_validator.py',
  'modules/ifc_export.py',
];

function safeSlug(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return s || 'atelier-project';
}

/* -------------------------------------------------------------------------- */
/*  1. modules/materials.py — 28 Procedural PBR Materials w/ AO & Micro-Bevel */
/* -------------------------------------------------------------------------- */
const MATERIALS_PY = `"""
modules/materials.py — Atelier Studio Procedural PBR Material Library (33 materials)
Uses real-world metric texture mapping, bump/displacement variation, Ambient Occlusion
crevice darkening (safely splicing upstream links), micro-Bevel edge catchlights,
thin-sheet Fresnel architectural glass with shadow-ray bypass, dual-scale organic grass,
dark honed basalt plinths, weathered drainage bronze/zinc, and multi-species foliage.
"""

import bpy


def _clear_and_bsdf(name):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (660, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (280, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-860, 0)
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.location = (-660, 0)
    nt.links.new(tex_coord.outputs["Object"], mapping.inputs["Vector"])
    return mat, nt, out, bsdf, mapping


def _add_displacement(mat, nt, out, height_socket, scale=0.018, midlevel=0.5):
    if "Displacement" not in out.inputs or height_socket is None:
        return
    disp = nt.nodes.new("ShaderNodeDisplacement")
    disp.location = (420, -240)
    disp.inputs["Scale"].default_value = scale
    disp.inputs["Midlevel"].default_value = midlevel
    nt.links.new(height_socket, disp.inputs["Height"])
    nt.links.new(disp.outputs["Displacement"], out.inputs["Displacement"])
    try:
        mat.displacement_method = "BUMP"
    except Exception:
        pass


def _add_ao_mix(nt, bsdf, fallback_rgba=(0.8, 0.8, 0.8, 1.0), distance=0.55, factor=0.28):
    base_inp = bsdf.inputs["Base Color"]
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 8
    ao.inputs["Distance"].default_value = distance
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = factor
    if base_inp.is_linked:
        src_socket = base_inp.links[0].from_socket
        for link in list(base_inp.links):
            nt.links.remove(link)
        nt.links.new(src_socket, ao.inputs["Color"])
        nt.links.new(src_socket, mix.inputs[6])
    else:
        ao.inputs["Color"].default_value = fallback_rgba
        mix.inputs[6].default_value = fallback_rgba
    nt.links.new(ao.outputs["AO"], mix.inputs[7])
    nt.links.new(mix.outputs[2], base_inp)


def _add_bevel_bump(nt, bsdf, height_socket=None, bump_strength=0.12, bevel_r=0.014):
    bevel = nt.nodes.new("ShaderNodeBevel")
    bevel.samples = 4
    bevel.inputs["Radius"].default_value = bevel_r
    if height_socket is not None:
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.012
        nt.links.new(height_socket, bump.inputs["Height"])
        nt.links.new(bevel.outputs["Normal"], bump.inputs["Normal"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        nt.links.new(bevel.outputs["Normal"], bsdf.inputs["Normal"])


def _procedural_wood(name, col_a, col_b, scale_vec=(1.2, 8.0, 1.2), rough=0.46, disp_scale=0.008):
    mat, nt, out, bsdf, mapping = _clear_and_bsdf(name)
    mapping.inputs["Scale"].default_value = scale_vec
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "RINGS"
    wave.rings_direction = "X"
    wave.inputs["Scale"].default_value = 4.6
    wave.inputs["Distortion"].default_value = 6.8
    wave.inputs["Detail"].default_value = 6.0
    nt.links.new(mapping.outputs["Vector"], wave.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = col_a
    ramp.color_ramp.elements[1].color = col_b
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.inputs["To Min"].default_value = max(0.18, rough - 0.14)
    rmap.inputs["To Max"].default_value = min(0.86, rough + 0.14)
    nt.links.new(wave.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    if "Coat Weight" in bsdf.inputs and rough < 0.48:
        bsdf.inputs["Coat Weight"].default_value = 0.24
        bsdf.inputs["Coat Roughness"].default_value = 0.34
    _add_bevel_bump(nt, bsdf, wave.outputs["Fac"], bump_strength=0.16, bevel_r=0.01)
    _add_displacement(mat, nt, out, wave.outputs["Fac"], scale=disp_scale)
    return mat


def _procedural_marble(name, base_col=(0.94, 0.93, 0.90, 1.0), vein_col=(0.42, 0.39, 0.36, 1.0)):
    mat, nt, out, bsdf, mapping = _clear_and_bsdf(name)
    mapping.inputs["Scale"].default_value = (0.45, 0.45, 0.45)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.6
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Roughness"].default_value = 0.62
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])

    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.inputs["Scale"].default_value = 1.65
    wave.inputs["Distortion"].default_value = 11.0
    wave.inputs["Detail"].default_value = 7.5
    nt.links.new(noise.outputs["Color"], wave.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.12
    ramp.color_ramp.elements[0].color = vein_col
    ramp.color_ramp.elements[1].position = 0.34
    ramp.color_ramp.elements[1].color = base_col
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.14
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.88
        bsdf.inputs["Coat Roughness"].default_value = 0.08
    _add_bevel_bump(nt, bsdf, wave.outputs["Fac"], bump_strength=0.06, bevel_r=0.008)
    _add_displacement(mat, nt, out, wave.outputs["Fac"], scale=0.004)
    return mat


def _procedural_noise_mineral(name, col_a, col_b, scale=12.0, rough_min=0.65, rough_max=0.9, bump=0.24, disp_scale=0.016):
    mat, nt, out, bsdf, mapping = _clear_and_bsdf(name)
    mapping.inputs["Scale"].default_value = (1.0, 1.0, 1.0)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 10.0
    noise.inputs["Roughness"].default_value = 0.68
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = col_a
    ramp.color_ramp.elements[1].color = col_b
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.inputs["To Min"].default_value = rough_min
    rmap.inputs["To Max"].default_value = rough_max
    nt.links.new(noise.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    _add_bevel_bump(nt, bsdf, noise.outputs["Fac"], bump_strength=bump, bevel_r=0.014)
    if disp_scale > 0.0:
        _add_displacement(mat, nt, out, noise.outputs["Fac"], scale=disp_scale)
    return mat


def _procedural_grass(name):
    """Multi-scale organic lawn combining broad dry/lush turf patches with fine blade bump."""
    mat, nt, out, bsdf, mapping = _clear_and_bsdf(name)
    mapping.inputs["Scale"].default_value = (1.0, 1.0, 1.0)

    macro = nt.nodes.new("ShaderNodeTexNoise")
    macro.inputs["Scale"].default_value = 0.42
    macro.inputs["Detail"].default_value = 5.0
    macro.inputs["Roughness"].default_value = 0.58
    nt.links.new(mapping.outputs["Vector"], macro.inputs["Vector"])

    micro = nt.nodes.new("ShaderNodeTexNoise")
    micro.inputs["Scale"].default_value = 26.0
    micro.inputs["Detail"].default_value = 10.0
    micro.inputs["Roughness"].default_value = 0.78
    nt.links.new(mapping.outputs["Vector"], micro.inputs["Vector"])

    macro_ramp = nt.nodes.new("ShaderNodeValToRGB")
    macro_ramp.color_ramp.elements[0].position = 0.28
    macro_ramp.color_ramp.elements[0].color = (0.14, 0.24, 0.09, 1.0)
    macro_ramp.color_ramp.elements[1].position = 0.74
    macro_ramp.color_ramp.elements[1].color = (0.31, 0.38, 0.16, 1.0)
    nt.links.new(macro.outputs["Fac"], macro_ramp.inputs["Fac"])

    micro_ramp = nt.nodes.new("ShaderNodeValToRGB")
    micro_ramp.color_ramp.elements[0].color = (0.12, 0.22, 0.08, 1.0)
    micro_ramp.color_ramp.elements[1].color = (0.28, 0.43, 0.15, 1.0)
    nt.links.new(micro.outputs["Fac"], micro_ramp.inputs["Fac"])

    blend = nt.nodes.new("ShaderNodeMix")
    blend.data_type = "RGBA"
    blend.blend_type = "MIX"
    blend.inputs["Factor"].default_value = 0.46
    nt.links.new(macro_ramp.outputs["Color"], blend.inputs[6])
    nt.links.new(micro_ramp.outputs["Color"], blend.inputs[7])
    nt.links.new(blend.outputs[2], bsdf.inputs["Base Color"])

    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.inputs["To Min"].default_value = 0.84
    rmap.inputs["To Max"].default_value = 0.99
    nt.links.new(micro.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.44
    bump.inputs["Distance"].default_value = 0.025
    nt.links.new(micro.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    _add_displacement(mat, nt, out, micro.outputs["Fac"], scale=0.032)
    return mat


def _procedural_botanical_leaf(name, col_a, col_b, rough=0.58):
    mat, nt, _out, bsdf, mapping = _clear_and_bsdf(name)
    mapping.inputs["Scale"].default_value = (8.0, 8.0, 8.0)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 14.0
    noise.inputs["Detail"].default_value = 6.0
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = col_a
    ramp.color_ramp.elements[1].color = col_b
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.28
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.16
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.20
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _procedural_brick(name):
    mat, nt, out, bsdf, mapping = _clear_and_bsdf(name)
    mapping.inputs["Scale"].default_value = (2.4, 2.4, 2.4)
    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.inputs["Color1"].default_value = (0.48, 0.24, 0.17, 1.0)
    brick.inputs["Color2"].default_value = (0.36, 0.19, 0.14, 1.0)
    brick.inputs["Mortar"].default_value = (0.72, 0.70, 0.65, 1.0)
    brick.inputs["Scale"].default_value = 5.0
    brick.inputs["Mortar Size"].default_value = 0.025
    nt.links.new(mapping.outputs["Vector"], brick.inputs["Vector"])
    nt.links.new(brick.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.86
    _add_bevel_bump(nt, bsdf, brick.outputs["Fac"], bump_strength=0.38, bevel_r=0.01)
    _add_displacement(mat, nt, out, brick.outputs["Fac"], scale=0.024)
    return mat


def _procedural_tile(name, tile_col=(0.86, 0.84, 0.80, 1.0), grout_col=(0.56, 0.54, 0.51, 1.0)):
    mat, nt, out, bsdf, mapping = _clear_and_bsdf(name)
    mapping.inputs["Scale"].default_value = (1.6, 1.6, 1.6)
    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.0
    brick.inputs["Color1"].default_value = tile_col
    brick.inputs["Color2"].default_value = (tile_col[0] * 0.96, tile_col[1] * 0.96, tile_col[2] * 0.96, 1.0)
    brick.inputs["Mortar"].default_value = grout_col
    brick.inputs["Scale"].default_value = 3.2
    brick.inputs["Brick Width"].default_value = 0.6
    brick.inputs["Row Height"].default_value = 0.6
    brick.inputs["Mortar Size"].default_value = 0.012
    nt.links.new(mapping.outputs["Vector"], brick.inputs["Vector"])
    nt.links.new(brick.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.34
    _add_bevel_bump(nt, bsdf, brick.outputs["Fac"], bump_strength=0.18, bevel_r=0.005)
    _add_displacement(mat, nt, out, brick.outputs["Fac"], scale=0.008)
    return mat


def _procedural_glass(name, tint=(0.86, 0.93, 0.96, 1.0), rough=0.025):
    """Architectural thin-sheet Fresnel glass (Transparent + Glossy w/ Is Shadow Ray bypass)."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (640, 0)

    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp.location = (-80, 120)
    transp.inputs["Color"].default_value = tint

    shadow_transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    shadow_transp.location = (180, -140)
    shadow_transp.inputs["Color"].default_value = (0.97, 0.98, 0.99, 1.0)

    glossy = nt.nodes.new("ShaderNodeBsdfGlossy")
    glossy.location = (-80, -40)
    glossy.inputs["Color"].default_value = (0.95, 0.98, 1.0, 1.0)
    glossy.inputs["Roughness"].default_value = rough

    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.location = (-320, 220)
    lw.inputs["Blend"].default_value = 0.22

    mix_glass = nt.nodes.new("ShaderNodeMixShader")
    mix_glass.location = (180, 60)
    nt.links.new(lw.outputs["Facing"], mix_glass.inputs["Fac"])
    nt.links.new(transp.outputs["BSDF"], mix_glass.inputs[1])
    nt.links.new(glossy.outputs["BSDF"], mix_glass.inputs[2])

    lp = nt.nodes.new("ShaderNodeLightPath")
    lp.location = (180, 260)

    mix_shadow = nt.nodes.new("ShaderNodeMixShader")
    mix_shadow.location = (420, 40)
    nt.links.new(lp.outputs["Is Shadow Ray"], mix_shadow.inputs["Fac"])
    nt.links.new(mix_glass.outputs["Shader"], mix_shadow.inputs[1])
    nt.links.new(shadow_transp.outputs["BSDF"], mix_shadow.inputs[2])
    nt.links.new(mix_shadow.outputs["Shader"], out.inputs["Surface"])
    return mat


def _procedural_metal(name, color, rough=0.28, metal=0.95):
    mat, nt, _out, bsdf, mapping = _clear_and_bsdf(name)
    mapping.inputs["Scale"].default_value = (1.0, 28.0, 1.0)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 16.0
    noise.inputs["Detail"].default_value = 4.0
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = metal
    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.inputs["To Min"].default_value = max(0.08, rough - 0.08)
    rmap.inputs["To Max"].default_value = min(0.62, rough + 0.1)
    nt.links.new(noise.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    _add_bevel_bump(nt, bsdf, noise.outputs["Fac"], bump_strength=0.06, bevel_r=0.008)
    return mat


def _procedural_water(name):
    mat, nt, _out, bsdf, mapping = _clear_and_bsdf(name)
    mapping.inputs["Scale"].default_value = (1.8, 1.8, 1.8)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 7.2
    noise.inputs["Detail"].default_value = 7.0
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
    bsdf.inputs["Base Color"].default_value = (0.16, 0.56, 0.68, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.025
    bsdf.inputs["IOR"].default_value = 1.333
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 0.88
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.11
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _procedural_emissive(name, color=(1.0, 0.86, 0.62, 1.0), strength=4.2):
    mat, _nt, _out, bsdf, _mapping = _clear_and_bsdf(name)
    bsdf.inputs["Base Color"].default_value = color
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = color
        bsdf.inputs["Emission Strength"].default_value = strength
    bsdf.inputs["Roughness"].default_value = 0.2
    return mat


def build_material_library():
    lib = {
        "oak": _procedural_wood("PBR_OakWood", (0.48, 0.34, 0.20, 1.0), (0.68, 0.52, 0.34, 1.0), rough=0.44, disp_scale=0.006),
        "walnut": _procedural_wood("PBR_WalnutWood", (0.16, 0.10, 0.06, 1.0), (0.34, 0.21, 0.13, 1.0), rough=0.36, disp_scale=0.006),
        "cedar": _procedural_wood("PBR_CedarCladding", (0.36, 0.19, 0.10, 1.0), (0.56, 0.33, 0.18, 1.0), rough=0.58, disp_scale=0.012),
        "marble": _procedural_marble("PBR_CalacattaMarble"),
        "granite": _procedural_noise_mineral("PBR_Granite", (0.20, 0.21, 0.22, 1.0), (0.46, 0.45, 0.43, 1.0), scale=28.0, rough_min=0.22, rough_max=0.42, bump=0.14, disp_scale=0.008),
        "basalt": _procedural_noise_mineral("PBR_HonedBasalt", (0.11, 0.12, 0.13, 1.0), (0.20, 0.21, 0.23, 1.0), scale=14.0, rough_min=0.42, rough_max=0.64, bump=0.20, disp_scale=0.014),
        "concrete": _procedural_noise_mineral("PBR_BoardConcrete", (0.58, 0.57, 0.54, 1.0), (0.76, 0.74, 0.70, 1.0), scale=6.2, rough_min=0.68, rough_max=0.92, bump=0.28, disp_scale=0.022),
        "stone": _procedural_noise_mineral("PBR_TravertineStone", (0.72, 0.67, 0.59, 1.0), (0.86, 0.82, 0.75, 1.0), scale=8.5, rough_min=0.56, rough_max=0.78, bump=0.22, disp_scale=0.016),
        "brick": _procedural_brick("PBR_ExteriorBrick"),
        "tile": _procedural_tile("PBR_CeramicTile"),
        "glass": _procedural_glass("PBR_ArchitecturalGlass"),
        "bronze": _procedural_metal("PBR_BrushedBronze", (0.26, 0.20, 0.15, 1.0), rough=0.34, metal=0.88),
        "drain_metal": _procedural_metal("PBR_WeatheredZincBronze", (0.22, 0.23, 0.24, 1.0), rough=0.42, metal=0.84),
        "brass": _procedural_metal("PBR_BrushedBrass", (0.84, 0.66, 0.36, 1.0), rough=0.22, metal=0.96),
        "steel": _procedural_metal("PBR_MatteSteel", (0.12, 0.13, 0.14, 1.0), rough=0.36, metal=0.86),
        "chrome": _procedural_metal("PBR_StainlessChrome", (0.84, 0.86, 0.89, 1.0), rough=0.14, metal=0.98),
        "plaster": _procedural_noise_mineral("PBR_LimePlaster", (0.88, 0.86, 0.82, 1.0), (0.94, 0.92, 0.88, 1.0), scale=9.0, rough_min=0.78, rough_max=0.94, bump=0.10, disp_scale=0.006),
        "dark_wall": _procedural_noise_mineral("PBR_DarkSpandrel", (0.16, 0.15, 0.14, 1.0), (0.24, 0.22, 0.20, 1.0), scale=10.0, rough_min=0.68, rough_max=0.86, bump=0.16, disp_scale=0.010),
        "fabric": _procedural_noise_mineral("PBR_BoucleFabric", (0.82, 0.79, 0.74, 1.0), (0.92, 0.89, 0.84, 1.0), scale=42.0, rough_min=0.88, rough_max=0.98, bump=0.28, disp_scale=0.008),
        "rug": _procedural_noise_mineral("PBR_WovenRug", (0.68, 0.64, 0.58, 1.0), (0.80, 0.76, 0.70, 1.0), scale=54.0, rough_min=0.92, rough_max=0.99, bump=0.34, disp_scale=0.010),
        "ceramic": _procedural_noise_mineral("PBR_MatteCeramic", (0.76, 0.71, 0.64, 1.0), (0.86, 0.82, 0.76, 1.0), scale=24.0, rough_min=0.46, rough_max=0.66, bump=0.08, disp_scale=0.004),
        "leather": _procedural_noise_mineral("PBR_AnilineLeather", (0.36, 0.18, 0.09, 1.0), (0.48, 0.26, 0.14, 1.0), scale=36.0, rough_min=0.34, rough_max=0.52, bump=0.18, disp_scale=0.005),
        "grass": _procedural_grass("PBR_OrganicGrass"),
        "soil": _procedural_noise_mineral("PBR_RichSoil", (0.14, 0.10, 0.07, 1.0), (0.25, 0.18, 0.12, 1.0), scale=20.0, rough_min=0.92, rough_max=0.99, bump=0.46, disp_scale=0.032),
        "foliage": _procedural_botanical_leaf("PBR_BroadLeaf", (0.11, 0.26, 0.09, 1.0), (0.30, 0.48, 0.16, 1.0), rough=0.54),
        "leaf_olive": _procedural_botanical_leaf("PBR_OliveLeaf", (0.24, 0.31, 0.21, 1.0), (0.42, 0.49, 0.36, 1.0), rough=0.62),
        "leaf_cypress": _procedural_botanical_leaf("PBR_CypressNeedle", (0.07, 0.16, 0.08, 1.0), (0.16, 0.29, 0.13, 1.0), rough=0.66),
        "flower_coral": _procedural_botanical_leaf("PBR_FlowerCoral", (0.76, 0.30, 0.24, 1.0), (0.94, 0.56, 0.44, 1.0), rough=0.64),
        "flower_ivory": _procedural_botanical_leaf("PBR_FlowerIvory", (0.86, 0.84, 0.76, 1.0), (0.98, 0.96, 0.90, 1.0), rough=0.66),
        "bark": _procedural_wood("PBR_TreeBark", (0.19, 0.14, 0.10, 1.0), (0.32, 0.24, 0.18, 1.0), scale_vec=(6.0, 2.0, 6.0), rough=0.92, disp_scale=0.028),
        "water": _procedural_water("PBR_PoolWater"),
        "led_warm": _procedural_emissive("PBR_WarmLED", (1.0, 0.87, 0.64, 1.0), strength=4.5),
        "tv_screen": _procedural_metal("PBR_OLEDGlass", (0.02, 0.02, 0.03, 1.0), rough=0.08, metal=0.25),
    }

    # Add crevice AO darkening to plaster, concrete, stone, dark spandrel (splicing upstream links)
    for k in ("plaster", "concrete", "stone", "dark_wall"):
        nt = lib[k].node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf and "Base Color" in bsdf.inputs:
            _add_ao_mix(nt, bsdf, tuple(bsdf.inputs["Base Color"].default_value))

    return lib
`;

/* -------------------------------------------------------------------------- */
/*  2. modules/structural.py — Foundations, Slabs, Columns & Basalt Plinths   */
/* -------------------------------------------------------------------------- */
const STRUCTURAL_PY = `"""
modules/structural.py — Structural Geometry Module
Shared primitive helpers plus foundations, floor slabs, structural columns, beams,
and dark honed basalt stone water-table plinths separating exterior walls from grade.
"""

import math
import bpy


def link_only(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def make_beveled_box(name, size, loc, mat, col, bevel=0.015, rot=(0.0, 0.0, 0.0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    if bevel > 0.0:
        mod = obj.modifiers.new("ArchBevel", type="BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
    link_only(obj, col)
    return obj


def add_exterior_plinth(name, p1, p2, z0, height, thickness, mats, col):
    dx = p2[0] - p1[0]
    dy = p2[1] - p1[1]
    length = math.hypot(dx, dy)
    if length < 0.2:
        return
    ang = math.atan2(dy, dx)
    cx, cy = (p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5
    make_beveled_box(
        f"{name}_BasaltPlinth",
        (length, thickness, height),
        (cx, cy, z0 + height * 0.5),
        mats["basalt"],
        col,
        bevel=0.008,
        rot=(0.0, 0.0, ang),
    )
    make_beveled_box(
        f"{name}_DripCap",
        (length + 0.04, thickness + 0.03, 0.028),
        (cx, cy, z0 + height + 0.014),
        mats["bronze"],
        col,
        bevel=0.004,
        rot=(0.0, 0.0, ang),
    )


def build_structural_shell(manifest, mats, col_struct):
    bp = manifest["blueprint"]
    is_tower = bp.get("buildingKind") == "tower" or bp.get("style") == "luxury-tower"
    w = float(bp.get("footprintWidth", 14.5))
    d = float(bp.get("footprintDepth", 9.6))
    wall_h = float(bp.get("wallHeight", 3.2))
    stories = int(bp.get("stories", 2))

    if is_tower:
        floors = max(6, min(20, int(bp.get("towerFloors", 14))))
        podium_h = 4.6
        floor_h = 3.2
        total_h = podium_h + floors * floor_h

        make_beveled_box("Podium_Plinth", (35.0, 24.0, 0.28), (0, 0, 0.14), mats["basalt"], col_struct, 0.02)
        make_beveled_box("Podium_Core", (31.0, 19.6, podium_h - 0.2), (0, 0, podium_h * 0.5 + 0.1), mats["dark_wall"], col_struct, 0.01)
        make_beveled_box("Podium_Cornice", (32.6, 21.6, 0.38), (0, 0, podium_h + 0.04), mats["plaster"], col_struct, 0.025)
        for i in range(-3, 4):
            make_beveled_box(f"Podium_Column_{i}", (0.58, 0.74, podium_h), (i * 4.7, -10.35, podium_h * 0.5), mats["plaster"], col_struct, 0.02)

        wings = [
            ("WestWing", -8.9, 0.0, 10.2, 17.2, 4),
            ("EastWing", 8.9, 0.0, 10.2, 17.2, 4),
            ("CoreBridge", 0.0, 0.0, 7.6, 10.8, 3),
        ]
        for wname, cx, cy, ww, wd, _bays in wings:
            slab = make_beveled_box(f"{wname}_Slab", (ww, wd + 0.44, 0.24), (cx, cy, podium_h + 0.12), mats["plaster"], col_struct, 0.02)
            mod = slab.modifiers.new("FloorArray", type="ARRAY")
            mod.count = floors
            mod.use_relative_offset = False
            mod.use_constant_offset = True
            mod.constant_offset_displace = (0.0, 0.0, floor_h)

            core = make_beveled_box(f"{wname}_Core", (ww - 0.36, wd - 0.46, floor_h - 0.24), (cx, cy, podium_h + floor_h * 0.5 + 0.1), mats["dark_wall"], col_struct, 0.0)
            cmod = core.modifiers.new("FloorArray", type="ARRAY")
            cmod.count = floors
            cmod.use_relative_offset = False
            cmod.use_constant_offset = True
            cmod.constant_offset_displace = (0.0, 0.0, floor_h)

        return {
            "is_tower": True,
            "floors": floors,
            "podium_h": podium_h,
            "floor_h": floor_h,
            "total_h": total_h,
            "width": 28.0,
            "depth": 17.2,
            "wall_h": floor_h,
            "stories": floors,
            "floor_y": podium_h + floor_h * 4,
            "wings": wings,
        }

    # Villa / Residence foundations, floor slabs, steel columns & basalt water-table plinths
    hw, hd = w * 0.5, d * 0.5
    make_beveled_box("FloorSlab_L1", (w + 1.8, d + 2.4, 0.28), (0, 0, 0.14), mats["stone"], col_struct, 0.02)
    make_beveled_box("FinishFloor_L1", (w - 0.2, d - 0.2, 0.05), (0, 0, 0.3), mats["oak"] if bp.get("palette", {}).get("flooring") == "oak" else mats["marble"], col_struct, 0.006)
    add_exterior_plinth("Plinth_W", (-hw - 0.05, -hd), (-hw - 0.05, hd), 0.0, 0.34, 0.08, mats, col_struct)
    add_exterior_plinth("Plinth_E", (hw + 0.05, -hd), (hw + 0.05, hd), 0.0, 0.34, 0.08, mats, col_struct)
    add_exterior_plinth("Plinth_N", (-hw, hd + 0.05), (hw, hd + 0.05), 0.0, 0.34, 0.08, mats, col_struct)

    for cx in (-hw + 0.4, 0.0, hw - 0.4):
        make_beveled_box(f"Col_South_{cx:.1f}", (0.22, 0.22, wall_h), (cx, -hd - 0.9, 0.32 + wall_h * 0.5), mats["steel"], col_struct, 0.012)

    # Canonical staircase placement (offset cleanly east of EntryDoor_North so foyer stays open!)
    stair_steps = 14
    stair_w = 1.16
    stair_run = min(3.64, max(2.8, hw - 2.0))
    stair_x0 = max(1.05, min(hw - stair_run - 0.9, 1.15))
    stair_y = hd - 1.6
    cut_x1 = stair_x0 - 0.12
    cut_x2 = stair_x0 + stair_run + 0.06
    cut_y1 = stair_y - stair_w * 0.5 - 0.08
    cut_y2 = stair_y + stair_w * 0.5 + 0.08

    def add_slab_with_cutout(name_prefix, sw, sd, thick, z_center, mat, bevel=0.02):
        min_x, max_x = -sw * 0.5, sw * 0.5
        min_y, max_y = -sd * 0.5, sd * 0.5
        cx1, cx2 = max(min_x + 0.1, cut_x1), min(max_x - 0.1, cut_x2)
        cy1, cy2 = max(min_y + 0.1, cut_y1), min(max_y - 0.1, cut_y2)
        if cx1 > min_x:
            make_beveled_box(f"{name_prefix}_W", (cx1 - min_x, sd, thick), ((min_x + cx1) * 0.5, 0.0, z_center), mat, col_struct, bevel)
        if max_x > cx2:
            make_beveled_box(f"{name_prefix}_E", (max_x - cx2, sd, thick), ((cx2 + max_x) * 0.5, 0.0, z_center), mat, col_struct, bevel)
        if cy1 > min_y:
            make_beveled_box(f"{name_prefix}_S", (cx2 - cx1, cy1 - min_y, thick), ((cx1 + cx2) * 0.5, (min_y + cy1) * 0.5, z_center), mat, col_struct, bevel)
        if max_y > cy2:
            make_beveled_box(f"{name_prefix}_N", (cx2 - cx1, max_y - cy2, thick), ((cx1 + cx2) * 0.5, (cy2 + max_y) * 0.5, z_center), mat, col_struct, bevel)

    top_z = 0.32 + wall_h
    if stories == 2:
        add_slab_with_cutout("FloorSlab_L2", w + 1.4, d + 2.2, 0.28, top_z + 0.14, mats["concrete"], 0.02)
        z2 = top_z + 0.28
        add_slab_with_cutout("FinishFloor_L2", w - 0.4, d - 0.4, 0.05, z2 + 0.025, mats["oak"], 0.005)
        top_z = z2 + wall_h

    return {
        "is_tower": False,
        "width": w,
        "depth": d,
        "wall_h": wall_h,
        "stories": stories,
        "total_h": top_z + 1.2,
        "floor_y": 0.32,
        "roof_base_z": top_z,
        "stair": {
            "x0": stair_x0,
            "y": stair_y,
            "run": stair_run,
            "w": stair_w,
            "steps": stair_steps,
            "cut": [cut_x1, cut_y1, cut_x2, cut_y2],
        },
    }
`;

/* -------------------------------------------------------------------------- */
/*  3. modules/architecture.py — Walls, Doors, Stairs & Entrance Canopy       */
/* -------------------------------------------------------------------------- */
const ARCHITECTURE_PY = `"""
modules/architecture.py — Architectural Components Module
Builds thick perimeter & interior walls with skirting, framed doors with levers,
floating staircases with glass guardrails, cantilevered entrance canopy w/ steel
tension tie-rods & threshold trench drain grate, and roof structures.
"""

import math
import bpy
from modules.structural import make_beveled_box, link_only


def add_wall_with_skirting(name, p1, p2, z0, height, thickness, mat_wall, mat_trim, col):
    dx = p2[0] - p1[0]
    dy = p2[1] - p1[1]
    length = math.hypot(dx, dy)
    if length < 0.15:
        return None
    angle = math.atan2(dy, dx)
    cx = (p1[0] + p2[0]) * 0.5
    cy = (p1[1] + p2[1]) * 0.5
    wall = make_beveled_box(
        name,
        (length, thickness, height),
        (cx, cy, z0 + height * 0.5),
        mat_wall,
        col,
        bevel=0.01,
        rot=(0.0, 0.0, angle),
    )
    make_beveled_box(
        f"{name}_Skirt",
        (length, thickness + 0.028, 0.11),
        (cx, cy, z0 + 0.055),
        mat_trim,
        col,
        bevel=0.005,
        rot=(0.0, 0.0, angle),
    )
    return wall


def add_door_assembly(name, loc, width, height, mats, col, swing_rad=0.55):
    x, y, z0 = loc
    make_beveled_box(f"{name}_FrameL", (0.07, 0.22, height), (x - width * 0.5, y, z0 + height * 0.5), mats["bronze"], col, 0.006)
    make_beveled_box(f"{name}_FrameR", (0.07, 0.22, height), (x + width * 0.5, y, z0 + height * 0.5), mats["bronze"], col, 0.006)
    make_beveled_box(f"{name}_Header", (width + 0.14, 0.22, 0.08), (x, y, z0 + height + 0.04), mats["bronze"], col, 0.006)
    leaf = make_beveled_box(
        f"{name}_Leaf",
        (width - 0.06, 0.055, height - 0.04),
        (x - width * 0.5 + math.cos(swing_rad) * (width * 0.48), y + math.sin(swing_rad) * (width * 0.48), z0 + (height - 0.04) * 0.5),
        mats["walnut"],
        col,
        0.008,
        rot=(0.0, 0.0, swing_rad),
    )
    make_beveled_box(
        f"{name}_Handle",
        (0.14, 0.035, 0.03),
        (leaf.location.x + math.cos(swing_rad) * width * 0.34, leaf.location.y + math.sin(swing_rad) * width * 0.34, z0 + 1.02),
        mats["brass"],
        col,
        0.004,
        rot=(0.0, 0.0, swing_rad),
    )


def add_staircase(name, origin, rise_total, width, steps, mats, col, run_len=None):
    ox, oy, oz = origin
    riser_h = rise_total / max(1, steps)
    tread_d = (run_len / max(1, steps)) if run_len is not None else 0.29
    for i in range(steps):
        make_beveled_box(
            f"{name}_Tread_{i}",
            (tread_d + 0.03, width, 0.055),
            (ox + (i + 0.5) * tread_d, oy, oz + (i + 1) * riser_h - 0.028),
            mats["oak"],
            col,
            0.008,
        )
        make_beveled_box(
            f"{name}_Riser_{i}",
            (0.035, width - 0.04, riser_h),
            (ox + i * tread_d, oy, oz + i * riser_h + riser_h * 0.5),
            mats["steel"],
            col,
            0.004,
        )
    run_len = steps * tread_d
    slope = math.atan2(rise_total, run_len)
    hyp = math.hypot(run_len, rise_total)
    for side in (-1, 1):
        ry = oy + side * (width * 0.5 + 0.03)
        make_beveled_box(
            f"{name}_GlassRail_{side}",
            (hyp, 0.024, 0.92),
            (ox + run_len * 0.46, ry, oz + rise_total * 0.5 + 0.48),
            mats["glass"],
            col,
            0.0,
            rot=(0.0, -slope, 0.0),
        )
        make_beveled_box(
            f"{name}_Handrail_{side}",
            (hyp, 0.05, 0.045),
            (ox + run_len * 0.46, ry, oz + rise_total * 0.5 + 0.96),
            mats["brass"],
            col,
            0.008,
            rot=(0.0, -slope, 0.0),
        )


def add_entrance_canopy_with_tierods(origin, w, d, mats, col):
    ox, oy, oz = origin
    make_beveled_box("EntryCanopy_Slab", (w, d, 0.2), (ox, oy + d * 0.5, oz), mats["concrete"], col, 0.015)
    make_beveled_box("EntryCanopy_Soffit", (w - 0.16, d - 0.14, 0.04), (ox, oy + d * 0.5, oz - 0.11), mats["cedar"], col, 0.006)
    make_beveled_box("EntryCanopy_Fascia", (w + 0.08, 0.07, 0.08), (ox, oy + d, oz + 0.08), mats["bronze"], col, 0.006)
    # Paired steel tension tie-rods anchoring cantilevered canopy to upper wall clevis plates
    for sx in (-1, 1):
        rx = ox + sx * (w * 0.42)
        make_beveled_box(f"EntryCanopy_Clevis_{sx}", (0.12, 0.03, 0.12), (rx, oy + 0.02, oz + 1.3), mats["steel"], col, 0.004)
        rod_len = math.hypot(d * 0.85, 1.3)
        rod_pitch = math.atan2(1.3, d * 0.85)
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=12,
            radius=0.018,
            depth=rod_len,
            location=(rx, oy + d * 0.42, oz + 0.65),
            rotation=(rod_pitch, 0.0, 0.0),
        )
        rod = bpy.context.active_object
        rod.name = f"EntryCanopy_TieRod_{sx}"
        rod.data.materials.append(mats["chrome"])
        link_only(rod, col)
    # Threshold linear trench drain grate
    make_beveled_box("EntryDrain_Channel", (w * 0.65, 0.16, 0.03), (ox, oy + 0.42, 0.04), mats["steel"], col, 0.0)
    for i in range(10):
        gx = ox - w * 0.3 + i * (w * 0.6 / 9)
        make_beveled_box(f"EntryDrain_Bar_{i}", (0.028, 0.14, 0.036), (gx, oy + 0.42, 0.046), mats["drain_metal"], col, 0.002)


def build_architectural_components(manifest, info, mats, col_arch, col_roof):
    if info["is_tower"]:
        total_h = info["total_h"]
        for wname, cx, cy, ww, wd, _bays in info["wings"]:
            make_beveled_box(f"Roof_{wname}_Slab", (ww + 0.34, wd + 0.34, 0.28), (cx, cy, total_h + 0.14), mats["stone"], col_roof, 0.02)
        make_beveled_box("Roof_Bulkhead", (4.8, 4.2, 2.8), (0.0, 2.4, total_h + 1.6), mats["dark_wall"], col_roof, 0.02)
        return

    bp = manifest["blueprint"]
    w, d, wall_h, stories = info["width"], info["depth"], info["wall_h"], info["stories"]
    hw, hd = w * 0.5, d * 0.5
    roof_type = bp.get("roofType", "flat")
    cad_walls = bp.get("cadWalls") or []
    canonical = bp.get("canonicalSpec") or None
    c_walls = (canonical.get("walls") if isinstance(canonical, dict) else None) or []

    def _build_canonical_wall_seg(seg):
        lvl = int(seg.get("level", 1))
        z_base = 0.32 if lvl == 1 else 0.32 + wall_h + 0.28
        x1, y1 = float(seg["x1"]), -float(seg["z1"])
        x2, y2 = float(seg["x2"]), -float(seg["z2"])
        dx, dy = x2 - x1, y2 - y1
        seg_len = math.hypot(dx, dy)
        if seg_len < 0.16:
            return
        t = float(seg.get("thickness", 0.16))
        ux, uy = dx / seg_len, dy / seg_len
        m_role = seg.get("materialRole", "plaster")
        w_mat = mats["cedar"] if m_role == "accent" else (mats["plaster"] if m_role == "extWall" else mats["plaster"])
        openings = sorted(seg.get("openings") or [], key=lambda o: float(o.get("offsetM", 0)))
        cursor = 0.0
        for oi, op in enumerate(openings):
            ow = float(op.get("widthM", 0.9))
            os = max(cursor, float(op.get("offsetM", 0)))
            oe = min(seg_len, os + ow)
            if oe - os < 0.3:
                continue
            if os - cursor > 0.05:
                add_wall_with_skirting(
                    f"{seg['id']}_p{oi}",
                    (x1 + ux * cursor, y1 + uy * cursor),
                    (x1 + ux * os, y1 + uy * os),
                    z_base, wall_h, t, w_mat, mats["walnut"], col_arch,
                )
            mx = x1 + ux * ((os + oe) * 0.5)
            my = y1 + uy * ((os + oe) * 0.5)
            ang = math.atan2(dy, dx)
            sill = max(0.0, float(op.get("sillM", 0)))
            head = min(wall_h, float(op.get("headM", wall_h - 0.3)))
            if sill > 0.04:
                make_beveled_box(f"{seg['id']}_sill{oi}", (oe - os, t, sill), (mx, my, z_base + sill * 0.5), w_mat, col_arch, 0.008, rot=(0, 0, ang))
            if wall_h - head > 0.04:
                hh = wall_h - head
                make_beveled_box(f"{seg['id']}_hdr{oi}", (oe - os, t, hh), (mx, my, z_base + head + hh * 0.5), w_mat, col_arch, 0.008, rot=(0, 0, ang))
            otype = op.get("type", "window")
            if otype in ("door", "entry-door"):
                add_door_assembly(f"{seg['id']}_door{oi}", (mx, my, z_base), oe - os, head - sill, mats, col_arch, swing_rad=-0.45)
            else:
                g_mat = mats["frosted_glass"] if "frosted_glass" in mats and otype == "frosted-window" else mats["glass"]
                make_beveled_box(f"{seg['id']}_glass{oi}", (max(0.2, oe - os - 0.06), 0.028, max(0.2, head - sill - 0.06)), (mx, my, z_base + sill + (head - sill) * 0.5), g_mat, col_arch, 0.0, rot=(0, 0, ang))
            cursor = oe
        if seg_len - cursor > 0.05:
            add_wall_with_skirting(
                f"{seg['id']}_end",
                (x1 + ux * cursor, y1 + uy * cursor),
                (x2, y2),
                z_base, wall_h, t, w_mat, mats["walnut"], col_arch,
            )

    if c_walls:
        for seg in c_walls:
            if int(seg.get("level", 1)) == 1 or stories == 2:
                _build_canonical_wall_seg(seg)
    elif cad_walls:
        for idx, seg in enumerate(cad_walls):
            lvl = int(seg.get("level", 1))
            z_base = 0.32 if lvl == 1 else 0.32 + wall_h + 0.24
            t = float(seg.get("thickness", 0.18))
            add_wall_with_skirting(
                f"CAD_Wall_{idx}",
                (float(seg["x1"]), -float(seg["z1"])),
                (float(seg["x2"]), -float(seg["z2"])),
                z_base,
                wall_h,
                t,
                mats["plaster"],
                mats["walnut"],
                col_arch,
            )
    else:
        ext_t = 0.24
        # North exterior wall SPLIT cleanly around EntryDoor_North opening X:[-0.62, +0.62]
        add_wall_with_skirting("Wall_NorthL", (-hw, hd), (-0.62, hd), 0.32, wall_h, ext_t, mats["plaster"], mats["walnut"], col_arch)
        add_wall_with_skirting("Wall_NorthR", (0.62, hd), (hw, hd), 0.32, wall_h, ext_t, mats["plaster"], mats["walnut"], col_arch)
        make_beveled_box("Wall_NorthHeader", (1.28, ext_t, wall_h - 2.28), (0.0, hd, 0.32 + 2.28 + (wall_h - 2.28) * 0.5), mats["plaster"], col_arch, 0.01)
        add_wall_with_skirting("Wall_West", (-hw, -hd), (-hw, hd), 0.32, wall_h, ext_t, mats["cedar"], mats["walnut"], col_arch)
        add_wall_with_skirting("Wall_East", (hw, -hd), (hw, hd), 0.32, wall_h, ext_t, mats["plaster"], mats["walnut"], col_arch)
        add_wall_with_skirting("Wall_SouthL", (-hw, -hd), (-hw + 3.2, -hd), 0.32, wall_h, ext_t, mats["plaster"], mats["walnut"], col_arch)
        add_wall_with_skirting("Wall_SouthR", (hw - 3.2, -hd), (hw, -hd), 0.32, wall_h, ext_t, mats["plaster"], mats["walnut"], col_arch)
        add_door_assembly("EntryDoor_North", (0.0, hd, 0.32), 1.24, 2.28, mats, col_arch, swing_rad=-0.55)
        # Level 1 interior dividing wall with real framed doorway opening X:[-2.9, -1.9]
        add_wall_with_skirting("IntWall_SpineL", (-hw + 0.24, 0.0), (-2.9, 0.0), 0.32, wall_h, 0.16, mats["plaster"], mats["walnut"], col_arch)
        add_wall_with_skirting("IntWall_SpineM", (-1.9, 0.0), (0.8, 0.0), 0.32, wall_h, 0.16, mats["plaster"], mats["walnut"], col_arch)
        make_beveled_box("IntWall_SpineHeader", (1.0, 0.16, wall_h - 2.2), (-2.4, 0.0, 0.32 + 2.2 + (wall_h - 2.2) * 0.5), mats["plaster"], col_arch, 0.01)
        add_door_assembly("IntDoor_Study", (-2.4, 0.0, 0.32), 1.0, 2.2, mats, col_arch, swing_rad=0.52)

    add_entrance_canopy_with_tierods((0.0, hd, 0.32 + 2.76), 4.6, 1.85, mats, col_arch)

    if stories == 2:
        z2 = 0.32 + wall_h + 0.28
        st = info["stair"]
        cx1, cy1, cx2, cy2 = st["cut"]
        add_staircase("MainStair_L1_L2", (st["x0"], st["y"], 0.32), wall_h + 0.28, st["w"], st["steps"], mats, col_arch, run_len=st["run"])
        # Level 2 glass guardrails around the 3 drop edges of the stairwell opening (east landing stays open)
        make_beveled_box("StairVoid_GlassN", (cx2 - cx1, 0.025, 0.96), ((cx1 + cx2) * 0.5, cy2, z2 + 0.48), mats["glass"], col_arch, 0.0)
        make_beveled_box("StairVoid_RailN", (cx2 - cx1, 0.05, 0.04), ((cx1 + cx2) * 0.5, cy2, z2 + 0.98), mats["brass"], col_arch, 0.005)
        make_beveled_box("StairVoid_GlassS", (cx2 - cx1, 0.025, 0.96), ((cx1 + cx2) * 0.5, cy1, z2 + 0.48), mats["glass"], col_arch, 0.0)
        make_beveled_box("StairVoid_RailS", (cx2 - cx1, 0.05, 0.04), ((cx1 + cx2) * 0.5, cy1, z2 + 0.98), mats["brass"], col_arch, 0.005)
        make_beveled_box("StairVoid_GlassW", (0.025, cy2 - cy1, 0.96), (cx1, (cy1 + cy2) * 0.5, z2 + 0.48), mats["glass"], col_arch, 0.0)
        make_beveled_box("StairVoid_RailW", (0.05, cy2 - cy1, 0.04), (cx1, (cy1 + cy2) * 0.5, z2 + 0.98), mats["brass"], col_arch, 0.005)
        if not c_walls:
            # Level 2 exterior enclosure matching Glazing_L2_South width (w * 0.84)
            l2_half_gap = w * 0.42
            add_wall_with_skirting("Wall_L2_N", (-w * 0.48, d * 0.48), (w * 0.48, d * 0.48), z2, wall_h, 0.22, mats["plaster"], mats["walnut"], col_arch)
            add_wall_with_skirting("Wall_L2_W", (-w * 0.48, -d * 0.48), (-w * 0.48, d * 0.48), z2, wall_h, 0.22, mats["cedar"], mats["walnut"], col_arch)
            add_wall_with_skirting("Wall_L2_E", (w * 0.48, -d * 0.48), (w * 0.48, d * 0.48), z2, wall_h, 0.22, mats["plaster"], mats["walnut"], col_arch)
            add_wall_with_skirting("Wall_L2_SL", (-w * 0.48, -d * 0.48), (-l2_half_gap, -d * 0.48), z2, wall_h, 0.22, mats["plaster"], mats["walnut"], col_arch)
            add_wall_with_skirting("Wall_L2_SR", (l2_half_gap, -d * 0.48), (w * 0.48, -d * 0.48), z2, wall_h, 0.22, mats["plaster"], mats["walnut"], col_arch)
            # Level 2 Primary Suite / Ensuite interior partition with framed doorway
            add_wall_with_skirting("IntWall_L2_Ensuite", (-w * 0.48 + 0.2, -0.25), (-2.9, -0.25), z2, wall_h, 0.16, mats["plaster"], mats["walnut"], col_arch)
            add_wall_with_skirting("IntWall_L2_EnsuiteN", (-1.9, -0.25), (-1.2, -0.25), z2, wall_h, 0.16, mats["plaster"], mats["walnut"], col_arch)
            make_beveled_box("IntWall_L2_EnsuiteHeader", (1.0, 0.16, wall_h - 2.2), (-2.4, -0.25, z2 + 2.2 + (wall_h - 2.2) * 0.5), mats["plaster"], col_arch, 0.01)
            add_door_assembly("IntDoor_L2_Ensuite", (-2.4, -0.25, z2), 1.0, 2.2, mats, col_arch, swing_rad=0.52)

    top_z = info["roof_base_z"]
    if roof_type == "gable":
        for side in (-1, 1):
            make_beveled_box(
                f"Roof_Gable_{side}",
                (w + 2.4, d * 0.62 + 1.0, 0.24),
                (0, side * (d * 0.27), top_z + 1.0),
                mats["dark_wall"],
                col_roof,
                0.02,
                rot=(side * 0.34, 0.0, 0.0),
            )
    elif roof_type == "shed":
        make_beveled_box("Roof_Shed", (w + 2.4, d + 2.8, 0.26), (0, 0, top_z + 0.85), mats["dark_wall"], col_roof, 0.02, rot=(0.14, 0.0, 0.0))
    else:
        make_beveled_box("Roof_Slab", (w + 2.2, d + 2.6, 0.28), (0, 0, top_z + 0.14), mats["concrete"], col_roof, 0.025)
`;

/* -------------------------------------------------------------------------- */
/*  4. modules/facade.py — Glazing, Mullions, Louvers, Copings & Downspouts   */
/* -------------------------------------------------------------------------- */
const FACADE_PY = `"""
modules/facade.py — Facade Detailing, Fenestration & Drainage Module
Builds multi-part curtain walls, aluminum mullions/sills, glass balustrades,
cedar brise-soleil louvers, parapet copings w/ expansion joints, and rainwater
scuppers, collector hoppers, vertical downspouts, wall straps & gravel splash pads.
"""

import math
from modules.structural import make_beveled_box


def add_framed_window_bay(name, center, width, height, mats, col, axis="x"):
    cx, cy, cz = center
    frame_t = 0.075
    frame_d = 0.18
    if axis == "x":
        make_beveled_box(f"{name}_Head", (width, frame_d, frame_t), (cx, cy, cz + height * 0.5), mats["bronze"], col, 0.006)
        make_beveled_box(f"{name}_Sill", (width + 0.08, frame_d + 0.06, frame_t), (cx, cy, cz - height * 0.5), mats["bronze"], col, 0.006)
        make_beveled_box(f"{name}_JambL", (frame_t, frame_d, height), (cx - width * 0.5, cy, cz), mats["bronze"], col, 0.006)
        make_beveled_box(f"{name}_JambR", (frame_t, frame_d, height), (cx + width * 0.5, cy, cz), mats["bronze"], col, 0.006)
        make_beveled_box(f"{name}_Mullion", (0.048, frame_d * 0.7, height - frame_t), (cx, cy, cz), mats["bronze"], col, 0.004)
        make_beveled_box(f"{name}_Glass", (width - frame_t, 0.024, height - frame_t), (cx, cy, cz), mats["glass"], col, 0.0)
    else:
        make_beveled_box(f"{name}_Head", (frame_d, width, frame_t), (cx, cy, cz + height * 0.5), mats["bronze"], col, 0.006)
        make_beveled_box(f"{name}_Sill", (frame_d + 0.06, width + 0.08, frame_t), (cx, cy, cz - height * 0.5), mats["bronze"], col, 0.006)
        make_beveled_box(f"{name}_JambL", (frame_d, frame_t, height), (cx, cy - width * 0.5, cz), mats["bronze"], col, 0.006)
        make_beveled_box(f"{name}_JambR", (frame_d, frame_t, height), (cx, cy + width * 0.5, cz), mats["bronze"], col, 0.006)
        make_beveled_box(f"{name}_Mullion", (frame_d * 0.7, 0.048, height - frame_t), (cx, cy, cz), mats["bronze"], col, 0.004)
        make_beveled_box(f"{name}_Glass", (0.024, width - frame_t, height - frame_t), (cx, cy, cz), mats["glass"], col, 0.0)


def add_rainwater_downspout(name, x, y, z0, z1, facing, mats, col):
    pipe_h = max(0.8, z1 - z0 - 0.18)
    dx, dy = {"px": (0.08, 0.0), "nx": (-0.08, 0.0), "pz": (0.0, -0.08), "nz": (0.0, 0.08)}.get(facing, (0.08, 0.0))
    make_beveled_box(f"{name}_Scupper", (0.22, 0.14, 0.14), (x, y, z1 - 0.06), mats["drain_metal"], col, 0.005)
    make_beveled_box(f"{name}_Hopper", (0.24, 0.20, 0.22), (x + dx, y + dy, z1 - 0.2), mats["drain_metal"], col, 0.006)
    make_beveled_box(f"{name}_Pipe", (0.085, 0.085, pipe_h), (x + dx, y + dy, z0 + pipe_h * 0.5 + 0.08), mats["drain_metal"], col, 0.004)
    strap_count = max(2, int(pipe_h // 1.55))
    for i in range(strap_count + 1):
        sz = z0 + 0.45 + (i * (pipe_h - 0.65)) / max(1, strap_count)
        make_beveled_box(f"{name}_Strap_{i}", (0.125, 0.125, 0.036), (x + dx, y + dy, sz), mats["steel"], col, 0.003)
    make_beveled_box(f"{name}_SplashPad", (0.38, 0.42, 0.05), (x + dx * 2.2, y + dy * 2.2, z0 + 0.025), mats["basalt"], col, 0.006)


def add_parapet_with_coping_joints(name, cx, cy, z_base, length, axis, mats, col):
    if axis == "x":
        make_beveled_box(f"{name}_Wall", (length, 0.24, 0.42), (cx, cy, z_base + 0.21), mats["concrete"], col, 0.015)
        make_beveled_box(f"{name}_Coping", (length + 0.12, 0.34, 0.08), (cx, cy, z_base + 0.44), mats["bronze"], col, 0.008)
        joints = max(2, int(length // 2.8))
        for i in range(1, joints):
            jx = cx - length * 0.5 + (length * i) / joints
            make_beveled_box(f"{name}_Joint_{i}", (0.045, 0.365, 0.102), (jx, cy, z_base + 0.44), mats["steel"], col, 0.003)
    else:
        make_beveled_box(f"{name}_Wall", (0.24, length, 0.42), (cx, cy, z_base + 0.21), mats["concrete"], col, 0.015)
        make_beveled_box(f"{name}_Coping", (0.34, length + 0.12, 0.08), (cx, cy, z_base + 0.44), mats["bronze"], col, 0.008)
        joints = max(2, int(length // 2.8))
        for i in range(1, joints):
            jy = cy - length * 0.5 + (length * i) / joints
            make_beveled_box(f"{name}_Joint_{i}", (0.365, 0.045, 0.102), (cx, jy, z_base + 0.44), mats["steel"], col, 0.003)


def build_facade_detailing(info, scene_manifest, mats, col_facade):
    if info["is_tower"]:
        podium_h, floor_h, floors, total_h = info["podium_h"], info["floor_h"], info["floors"], info["total_h"]
        add_framed_window_bay("Podium_LobbyGlass", (0, -9.85, podium_h * 0.5), 18.4, podium_h - 0.65, mats, col_facade, axis="x")
        for s in range(-10, 11):
            make_beveled_box(f"Podium_TimberSlatL_{s}", (0.085, 0.18, podium_h - 0.35), (-13.6 + s * 0.22, -10.05, podium_h * 0.5), mats["cedar"], col_facade, 0.008)
            make_beveled_box(f"Podium_TimberSlatR_{s}", (0.085, 0.18, podium_h - 0.35), (13.6 + s * 0.22, -10.05, podium_h * 0.5), mats["cedar"], col_facade, 0.008)
        for wname, cx, cy, ww, wd, bays in info["wings"]:
            bay_w = ww / bays
            for b in range(bays + 1):
                if wname == "CoreBridge" and (b == 0 or b == bays):
                    continue
                fx = cx - ww * 0.5 + b * bay_w
                for ys in (-1, 1):
                    fin = make_beveled_box(f"{wname}_Fin_{b}_{ys}", (0.27, 0.58, floor_h), (fx, cy + ys * (wd * 0.5 + 0.03), podium_h + floor_h * 0.5), mats["plaster"], col_facade, 0.02)
                    fmod = fin.modifiers.new("FloorArray", type="ARRAY")
                    fmod.count = floors
                    fmod.use_relative_offset = False
                    fmod.use_constant_offset = True
                    fmod.constant_offset_displace = (0.0, 0.0, floor_h)
            for b in range(bays):
                bcx = cx - ww * 0.5 + (b + 0.5) * bay_w
                for ys in (-1, 1):
                    gm = mats["led_warm"] if (b + ys) % 5 == 0 else mats["glass"]
                    win = make_beveled_box(f"{wname}_Win_{b}_{ys}", (bay_w - 0.44, 0.08, floor_h - 0.62), (bcx, cy + ys * (wd * 0.5 - 0.16), podium_h + floor_h * 0.5 + 0.04), gm, col_facade, 0.0)
                    wmod = win.modifiers.new("FloorArray", type="ARRAY")
                    wmod.count = floors
                    wmod.use_relative_offset = False
                    wmod.use_constant_offset = True
                    wmod.constant_offset_displace = (0.0, 0.0, floor_h)
            if wname != "CoreBridge":
                for ys in (-1, 1):
                    by = cy + ys * (wd * 0.5 + 0.78)
                    bslab = make_beveled_box(f"{wname}_BalSlab_{ys}", (ww - 0.24, 1.32, 0.15), (cx, by, podium_h + 0.12), mats["plaster"], col_facade, 0.015)
                    bmod = bslab.modifiers.new("FloorArray", type="ARRAY")
                    bmod.count = floors
                    bmod.use_relative_offset = False
                    bmod.use_constant_offset = True
                    bmod.constant_offset_displace = (0.0, 0.0, floor_h)
                    brail = make_beveled_box(f"{wname}_BalRail_{ys}", (ww - 0.36, 0.04, 0.98), (cx, by + ys * 0.6, podium_h + 0.7), mats["glass"], col_facade, 0.0)
                    rmod = brail.modifiers.new("FloorArray", type="ARRAY")
                    rmod.count = floors
                    rmod.use_relative_offset = False
                    rmod.use_constant_offset = True
                    rmod.constant_offset_displace = (0.0, 0.0, floor_h)
            add_parapet_with_coping_joints(f"Roof_{wname}_ParS", cx, cy - wd * 0.5 - 0.06, total_h + 0.28, ww + 0.34, "x", mats, col_facade)
            add_parapet_with_coping_joints(f"Roof_{wname}_ParN", cx, cy + wd * 0.5 + 0.06, total_h + 0.28, ww + 0.34, "x", mats, col_facade)
        make_beveled_box("Tower_SignBlade_W", (1.15, 0.16, total_h * 0.44), (-14.0, -9.1, podium_h + total_h * 0.5), mats["bronze"], col_facade, 0.01)
        make_beveled_box("Tower_SignBlade_E", (1.15, 0.16, total_h * 0.44), (14.0, -9.1, podium_h + total_h * 0.5), mats["bronze"], col_facade, 0.01)
        return

    w, d, wall_h, stories = info["width"], info["depth"], info["wall_h"], info["stories"]
    hw, hd = w * 0.5, d * 0.5
    add_framed_window_bay("Glazing_SouthMain", (0, -hd, 0.32 + wall_h * 0.5), max(3.2, w - 6.4), wall_h - 0.18, mats, col_facade, axis="x")

    if stories == 2:
        z2 = 0.32 + wall_h + 0.28
        add_framed_window_bay("Glazing_L2_South", (0, -d * 0.48, z2 + wall_h * 0.5), w * 0.84, wall_h - 0.22, mats, col_facade, axis="x")
        make_beveled_box("Balcony_Glass_L2", (w * 0.92, 0.03, 1.05), (0, -d * 0.5 - 0.95, z2 + 0.52), mats["glass"], col_facade, 0.0)
        make_beveled_box("Balcony_Rail_L2", (w * 0.92, 0.06, 0.045), (0, -d * 0.5 - 0.95, z2 + 1.06), mats["brass"], col_facade, 0.006)
        # Cedar brise-soleil privacy louver screen on West upper facade
        for i in range(9):
            ly = -1.1 + i * 0.28
            make_beveled_box(f"Louver_W_{i}", (0.045, 0.12, wall_h - 0.16), (-hw - 0.28, ly, z2 + wall_h * 0.5), mats["cedar"], col_facade, 0.004)

    top_z = info["roof_base_z"] + 0.28
    add_parapet_with_coping_joints("Parapet_S", 0.0, -hd - 1.2, top_z, w + 2.2, "x", mats, col_facade)
    add_parapet_with_coping_joints("Parapet_N", 0.0, hd + 1.2, top_z, w + 2.2, "x", mats, col_facade)
    add_parapet_with_coping_joints("Parapet_W", -hw - 1.0, 0.0, top_z, d + 2.2, "y", mats, col_facade)
    add_parapet_with_coping_joints("Parapet_E", hw + 1.0, 0.0, top_z, d + 2.2, "y", mats, col_facade)

    # Rainwater scuppers, collector hoppers & downspouts synchronized from scene_manifest.json
    for ds in scene_manifest.get("downspouts", []):
        add_rainwater_downspout(
            f"Drain_{ds['id']}",
            float(ds["x"]),
            -float(ds["z"]),
            float(ds["yBottom"]),
            min(top_z, float(ds["yTop"])),
            str(ds["facing"]),
            mats,
            col_facade,
        )
`;

/* -------------------------------------------------------------------------- */
/*  5. modules/interiors.py — Cove Ceilings, Marble TV Wall, Kitchen & Bath   */
/* -------------------------------------------------------------------------- */
const INTERIORS_PY = `"""
modules/interiors.py — Interior Architecture, Millwork, Kitchen & Bath Fixtures
Builds cove ceilings with LED strips, backlit Calacatta marble TV feature wall,
fluted walnut slats, kitchen island/cabinets/appliances, and freestanding soaking tub.
"""

import bpy
from modules.structural import make_beveled_box, link_only


def add_ceiling_cove(name, cx, cy, z_ceil, w, d, mats, col):
    make_beveled_box(f"{name}_BandN", (w, 0.34, 0.16), (cx, cy + d * 0.5 - 0.17, z_ceil - 0.08), mats["plaster"], col, 0.008)
    make_beveled_box(f"{name}_BandS", (w, 0.34, 0.16), (cx, cy - d * 0.5 + 0.17, z_ceil - 0.08), mats["plaster"], col, 0.008)
    make_beveled_box(f"{name}_LedN", (w - 0.6, 0.04, 0.03), (cx, cy + d * 0.5 - 0.34, z_ceil - 0.05), mats["led_warm"], col, 0.0)
    make_beveled_box(f"{name}_LedS", (w - 0.6, 0.04, 0.03), (cx, cy - d * 0.5 + 0.34, z_ceil - 0.05), mats["led_warm"], col, 0.0)


def add_backlit_marble_tv_wall(origin, width, height, mats, col):
    ox, oy, oz = origin
    marble_w = width * 0.56
    wing_w = (width - marble_w) * 0.5
    make_beveled_box("TVWall_MarbleSlab", (marble_w, 0.06, height), (ox, oy, oz + height * 0.5), mats["marble"], col, 0.008)
    for side in (-1, 1):
        cx = ox + side * (marble_w * 0.5 + wing_w * 0.5)
        make_beveled_box(f"TVWall_Back_{side}", (wing_w, 0.03, height), (cx, oy - 0.02, oz + height * 0.5), mats["steel"], col, 0.0)
        slats = max(5, int(wing_w / 0.11))
        for i in range(slats):
            sx = cx - wing_w * 0.5 + 0.05 + i * ((wing_w - 0.1) / max(1, slats - 1))
            make_beveled_box(f"TVWall_Slat_{side}_{i}", (0.048, 0.055, height - 0.04), (sx, oy + 0.015, oz + height * 0.5), mats["walnut"], col, 0.005)
        make_beveled_box(f"TVWall_LED_{side}", (0.028, 0.03, height - 0.14), (ox + side * (marble_w * 0.5 + 0.012), oy + 0.03, oz + height * 0.5), mats["led_warm"], col, 0.0)
    make_beveled_box("TV_Bezel", (1.76, 0.038, 1.02), (ox, oy + 0.065, oz + 1.48), mats["steel"], col, 0.006)
    make_beveled_box("TV_Screen", (1.70, 0.012, 0.96), (ox, oy + 0.088, oz + 1.48), mats["tv_screen"], col, 0.0)
    make_beveled_box("MediaConsole_White", (width * 0.86, 0.44, 0.34), (ox, oy + 0.24, oz + 0.48), mats["plaster"], col, 0.018)
    make_beveled_box("MediaConsole_Walnut", (width * 0.44, 0.04, 0.24), (ox + width * 0.18, oy + 0.46, oz + 0.48), mats["walnut"], col, 0.01)
    make_beveled_box("MediaConsole_LED", (width * 0.78, 0.035, 0.022), (ox, oy + 0.36, oz + 0.30), mats["led_warm"], col, 0.0)


def add_kitchen_island(origin, mats, col):
    ox, oy, oz = origin
    make_beveled_box("Kitchen_ToeKick", (3.2, 0.58, 0.1), (ox, oy, oz + 0.05), mats["steel"], col, 0.004)
    make_beveled_box("Kitchen_BaseCabs", (3.2, 0.64, 0.8), (ox, oy, oz + 0.5), mats["plaster"], col, 0.012)
    make_beveled_box("Kitchen_Counter", (3.26, 0.70, 0.055), (ox, oy, oz + 0.92), mats["marble"], col, 0.01)
    make_beveled_box("Kitchen_UpperCabs", (2.4, 0.38, 0.8), (ox - 0.35, oy - 0.14, oz + 1.96), mats["oak"], col, 0.012)
    make_beveled_box("Kitchen_UnderLED", (2.25, 0.04, 0.024), (ox - 0.35, oy - 0.08, oz + 1.54), mats["led_warm"], col, 0.0)
    make_beveled_box("Kitchen_Fridge", (0.86, 0.72, 2.25), (ox + 2.06, oy + 0.02, oz + 1.125), mats["chrome"], col, 0.018)
    make_beveled_box("Kitchen_IslandTop", (2.1, 0.92, 0.06), (ox, oy + 1.55, oz + 0.91), mats["marble"], col, 0.014)
    make_beveled_box("Kitchen_IslandBase", (1.92, 0.72, 0.88), (ox, oy + 1.55, oz + 0.44), mats["walnut"], col, 0.016)


def add_bath_suite(origin, mats, col):
    ox, oy, oz = origin
    make_beveled_box("Bath_Vanity", (1.5, 0.54, 0.62), (ox, oy, oz + 0.56), mats["walnut"], col, 0.014)
    make_beveled_box("Bath_VanityTop", (1.54, 0.58, 0.05), (ox, oy, oz + 0.89), mats["marble"], col, 0.008)
    make_beveled_box("Bath_Mirror", (1.42, 0.03, 0.98), (ox, oy - 0.26, oz + 1.56), mats["chrome"], col, 0.004)
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.44, depth=0.62, location=(ox - 1.35, oy + 1.05, oz + 0.31))
    tub = bpy.context.active_object
    tub.name = "Bath_SoakingTub"
    tub.scale = (1.85, 1.0, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    tub.data.materials.append(mats["plaster"])
    link_only(tub, col)


def populate_interiors(info, mats, col_int):
    if info["is_tower"]:
        return
    fz = info["floor_y"]
    w, d, wall_h = info["width"], info["depth"], info["wall_h"]
    add_ceiling_cove("Cove_L1", 0.0, -d * 0.24, fz + wall_h, w - 0.8, d * 0.45, mats, col_int)
    add_backlit_marble_tv_wall((-4.85, -0.15, fz), 3.2, 2.85, mats, col_int)
    add_kitchen_island((4.2, -1.2, fz), mats, col_int)
    if info["stories"] == 2:
        add_bath_suite((-4.6, 2.35, fz + wall_h + 0.28), mats, col_int)
`;

/* -------------------------------------------------------------------------- */
/*  6. modules/furniture.py — Multi-Part Beveled Furniture & Outdoor Lounge   */
/* -------------------------------------------------------------------------- */
const FURNITURE_PY = `"""
modules/furniture.py — Multi-Part Architectural Furniture & Outdoor Pergola
Uses beveled rounded cushions with throw pillows, woven area rug, styled marble/walnut
coffee table, beveled oak dining suite with 6 sculpted chairs, bedroom suite, and pergola.
"""

import math
import bpy
from modules.structural import make_beveled_box, link_only


def add_area_rug(origin, w, d, mats, col):
    ox, oy, oz = origin
    make_beveled_box("Living_AreaRug", (w, d, 0.018), (ox, oy, oz + 0.009), mats["rug"], col, 0.008)


def add_sectional_sofa(origin, mats, col):
    ox, oy, oz = origin
    make_beveled_box("Sofa_Base", (2.8, 0.94, 0.18), (ox, oy, oz + 0.18), mats["walnut"], col, 0.02)
    make_beveled_box("Sofa_Seat1", (1.36, 0.9, 0.22), (ox - 0.68, oy + 0.02, oz + 0.36), mats["fabric"], col, 0.06)
    make_beveled_box("Sofa_Seat2", (1.36, 0.9, 0.22), (ox + 0.68, oy + 0.02, oz + 0.36), mats["fabric"], col, 0.06)
    make_beveled_box("Sofa_Chaise", (0.98, 0.82, 0.22), (ox + 0.88, oy + 0.76, oz + 0.36), mats["fabric"], col, 0.06)
    make_beveled_box("Sofa_Back", (2.8, 0.24, 0.46), (ox, oy - 0.34, oz + 0.58), mats["fabric"], col, 0.065)
    make_beveled_box("Sofa_ArmL", (0.22, 0.92, 0.34), (ox - 1.32, oy, oz + 0.5), mats["fabric"], col, 0.055)
    # Four angled throw pillows (alternating leather and warm ceramic/linen tone)
    pillows = [
        (-1.02, -0.14, 0.24, 0.18, mats["leather"]),
        (-0.56, -0.16, -0.16, -0.12, mats["fabric"]),
        (0.48, -0.15, 0.14, 0.16, mats["leather"]),
        (1.06, -0.12, -0.22, -0.20, mats["fabric"]),
    ]
    for i, (dx, dy, rx, rz, pmat) in enumerate(pillows):
        make_beveled_box(
            f"Sofa_Pillow_{i}",
            (0.44, 0.14, 0.40),
            (ox + dx, oy + dy, oz + 0.64),
            pmat,
            col,
            0.05,
            rot=(rx, 0.0, rz),
        )
    for lx in (-1.24, 1.24):
        for ly in (-0.36, 0.36):
            make_beveled_box(f"Sofa_Leg_{lx}_{ly}", (0.045, 0.045, 0.12), (ox + lx, oy + ly, oz + 0.06), mats["steel"], col, 0.004)


def add_round_coffee_table(origin, mats, col):
    ox, oy, oz = origin
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=0.66, depth=0.055, location=(ox, oy, oz + 0.36))
    top = bpy.context.active_object
    top.name = "CoffeeTable_MarbleTop"
    top.data.materials.append(mats["marble"])
    link_only(top, col)
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.30, depth=0.34, location=(ox, oy, oz + 0.17))
    base = bpy.context.active_object
    base.name = "CoffeeTable_WalnutDrum"
    base.data.materials.append(mats["walnut"])
    link_only(base, col)
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.34, depth=0.024, location=(ox, oy, oz + 0.012))
    ring = bpy.context.active_object
    ring.name = "CoffeeTable_BrassPlinth"
    ring.data.materials.append(mats["brass"])
    link_only(ring, col)
    # Walnut styling tray, stacked art books & matte ceramic vase
    make_beveled_box("CoffeeTable_Tray", (0.48, 0.32, 0.028), (ox - 0.12, oy + 0.04, oz + 0.402), mats["walnut"], col, 0.006, rot=(0.0, 0.0, 0.22))
    make_beveled_box("CoffeeTable_BookA", (0.28, 0.21, 0.032), (ox + 0.20, oy - 0.12, oz + 0.404), mats["plaster"], col, 0.004, rot=(0.0, 0.0, -0.18))
    make_beveled_box("CoffeeTable_BookB", (0.24, 0.18, 0.026), (ox + 0.20, oy - 0.12, oz + 0.433), mats["leather"], col, 0.004, rot=(0.0, 0.0, -0.05))
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.075, depth=0.22, location=(ox - 0.16, oy + 0.06, oz + 0.525))
    vase = bpy.context.active_object
    vase.name = "CoffeeTable_Vase"
    vase.data.materials.append(mats["ceramic"])
    link_only(vase, col)


def add_dining_suite(origin, mats, col):
    ox, oy, oz = origin
    tw, td, th = 2.45, 1.06, 0.76
    make_beveled_box("Dining_Top", (tw, td, 0.055), (ox, oy, oz + th - 0.028), mats["oak"], col, 0.018)
    for sx in (-1, 1):
        for sy in (-1, 1):
            make_beveled_box(
                f"Dining_Leg_{sx}_{sy}",
                (0.085, 0.085, th - 0.04),
                (ox + sx * (tw * 0.39), oy + sy * (td * 0.36), oz + (th - 0.04) * 0.5),
                mats["walnut"],
                col,
                0.01,
                rot=(sy * 0.06, -sx * 0.08, 0.0),
            )
    # 6 sculpted dining chairs (steel frame, bouclé seat, curved walnut backrest)
    for side in (-1, 1):
        for i in (-1, 0, 1):
            cx = ox + i * 0.76
            cy = oy + side * (td * 0.5 + 0.36)
            cname = f"DiningChair_{side}_{i}"
            make_beveled_box(f"{cname}_Seat", (0.48, 0.46, 0.065), (cx, cy, oz + 0.46), mats["fabric"], col, 0.022)
            make_beveled_box(f"{cname}_Back", (0.50, 0.048, 0.28), (cx, cy + side * 0.21, oz + 0.72), mats["walnut"], col, 0.016, rot=(-side * 0.14, 0.0, 0.0))
            for lx in (-0.19, 0.19):
                for ly in (-0.18, 0.18):
                    make_beveled_box(f"{cname}_Leg_{lx}_{ly}", (0.028, 0.028, 0.44), (cx + lx, cy + ly, oz + 0.22), mats["steel"], col, 0.004)


def add_bed_suite(origin, mats, col):
    ox, oy, oz = origin
    make_beveled_box("Bed_Base", (2.06, 2.18, 0.24), (ox, oy, oz + 0.14), mats["walnut"], col, 0.018)
    make_beveled_box("Bed_Mattress", (1.92, 2.02, 0.26), (ox, oy, oz + 0.38), mats["fabric"], col, 0.05)
    make_beveled_box("Bed_Headboard", (2.48, 0.16, 1.12), (ox, oy + 1.06, oz + 0.68), mats["leather"], col, 0.04)
    for sx in (-1, 1):
        make_beveled_box(f"Bed_Pillow_{sx}", (0.68, 0.42, 0.14), (ox + sx * 0.46, oy + 0.66, oz + 0.56), mats["plaster"], col, 0.045, rot=(-0.22, 0.0, 0.0))


def add_pergola(name, origin, w, d, h, mats, col):
    ox, oy, oz = origin
    for sx in (-1, 1):
        for sy in (-1, 1):
            make_beveled_box(f"{name}_Post_{sx}_{sy}", (0.14, 0.14, h), (ox + sx * (w * 0.48), oy + sy * (d * 0.48), oz + h * 0.5), mats["steel"], col, 0.01)
    make_beveled_box(f"{name}_BeamN", (w, 0.14, 0.22), (ox, oy + d * 0.48, oz + h), mats["bronze"], col, 0.01)
    make_beveled_box(f"{name}_BeamS", (w, 0.14, 0.22), (ox, oy - d * 0.48, oz + h), mats["bronze"], col, 0.01)
    rafters = max(7, int(w / 0.42))
    for i in range(rafters):
        rx = ox - w * 0.46 + i * ((w * 0.92) / max(1, rafters - 1))
        make_beveled_box(f"{name}_Rafter_{i}", (0.075, d, 0.16), (rx, oy, oz + h + 0.02), mats["cedar"], col, 0.008)


def populate_furniture(info, mats, col_furn):
    fz = info["floor_y"]
    if info["is_tower"]:
        add_pergola("SkyGarden_Pergola", (0.0, -2.5, info["total_h"] + 0.28), 6.2, 4.2, 2.8, mats, col_furn)
        return
    add_area_rug((-4.85, -2.2, fz), 4.0, 3.2, mats, col_furn)
    add_sectional_sofa((-4.85, -3.1, fz), mats, col_furn)
    add_round_coffee_table((-4.85, -1.6, fz), mats, col_furn)
    add_dining_suite((0.65, -2.15, fz), mats, col_furn)
    if info["stories"] == 2:
        add_bed_suite((-4.85, -1.45, fz + info["wall_h"] + 0.28), mats, col_furn)
    add_pergola("Terrace_Pergola", (-5.2, -6.4, 0.16), 6.0, 2.75, 3.02, mats, col_furn)
`;

/* -------------------------------------------------------------------------- */
/*  7. modules/landscaping.py — Branching Trees + Leaf Sprays (NO Spheres!)   */
/* -------------------------------------------------------------------------- */
const LANDSCAPING_PY = `"""
modules/landscaping.py — Botanical Landscaping & Environment Engine
Reads canonical tree species/positions & flowering beds from scene_manifest.json.
Builds recursive branching deciduous trees, olive trees, layered cypress plumes,
and flowering perennial beds from angled leaf-spray cards — ZERO sphere canopies!
"""

import math
import random
import bpy
from mathutils import Vector
from modules.structural import make_beveled_box, link_only


def _add_branch(name, p_a, p_b, r_bot, r_top, mat, col):
    va, vb = Vector(p_a), Vector(p_b)
    diff = vb - va
    length = max(0.02, diff.length)
    mid = (va + vb) * 0.5
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=(r_bot + r_top) * 0.5, depth=length, location=mid)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = diff.normalized().to_track_quat("Z", "Y").to_euler()
    obj.data.materials.append(mat)
    link_only(obj, col)
    return obj


def _add_leaf_card(name, loc, width, height, rot, mat, col):
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=loc, rotation=rot)
    card = bpy.context.active_object
    card.name = name
    card.scale = (width, height, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    card.data.materials.append(mat)
    link_only(card, col)
    return card


def add_branching_tree(name, loc, height, species, seed, mats, col):
    rng = random.Random(seed)
    ox, oy, oz = loc
    s = height / 5.6

    if species == "cypress":
        _add_branch(f"{name}_Stem", (ox, oy, oz), (ox, oy, oz + height * 0.94), 0.13 * s, 0.02 * s, mats["bark"], col)
        for i in range(28):
            t = 0.16 + (i / 28.0) * 0.80
            prof = math.sin(pow((t - 0.1) / 0.9, 0.72) * math.pi)
            rad = (0.14 + prof * 0.56) * s * rng.uniform(0.45, 0.95)
            ang = i * 2.39996 + rng.uniform(-0.3, 0.3)
            _add_leaf_card(
                f"{name}_Plume_{i}",
                (ox + math.cos(ang) * rad, oy + math.sin(ang) * rad, oz + t * height),
                0.56 * s,
                0.82 * s,
                (0.95 + rng.uniform(-0.2, 0.2), rng.uniform(-0.25, 0.25), ang),
                mats["leaf_cypress"],
                col,
            )
        return

    leaf_mat = mats["leaf_olive"] if species == "olive" else mats["foliage"]
    trunk_h = height * (0.34 if species == "olive" else 0.42)
    p0 = (ox, oy, oz)
    p1 = (ox + rng.uniform(-0.18, 0.18) * s, oy + rng.uniform(-0.18, 0.18) * s, oz + trunk_h)
    _add_branch(f"{name}_Trunk", p0, p1, 0.20 * s, 0.11 * s, mats["bark"], col)

    anchors = []
    primaries = 6 if species == "olive" else 5
    for b in range(primaries):
        ang = (b * math.pi * 2 / primaries) + rng.uniform(-0.3, 0.3)
        elev = rng.uniform(0.55, 0.92)
        blen = height * rng.uniform(0.28, 0.38)
        end = (
            p1[0] + math.cos(ang) * math.cos(elev) * blen,
            p1[1] + math.sin(ang) * math.cos(elev) * blen,
            p1[2] + math.sin(elev) * blen,
        )
        _add_branch(f"{name}_Limb_{b}", p1, end, 0.08 * s, 0.036 * s, mats["bark"], col)
        anchors.append(end)
        for sb in range(2):
            sa = ang + (sb - 0.5) * 0.85
            se = elev * rng.uniform(0.55, 1.05)
            slen = blen * 0.55
            send = (
                end[0] + math.cos(sa) * math.cos(se) * slen,
                end[1] + math.sin(sa) * math.cos(se) * slen,
                end[2] + math.sin(se) * slen,
            )
            _add_branch(f"{name}_Twig_{b}_{sb}", end, send, 0.032 * s, 0.014 * s, mats["bark"], col)
            anchors.append(send)

    # Clustered tilted botanical leaf-spray cards around real branch & twig tips
    for i, a in enumerate(anchors):
        for c in range(2):
            _add_leaf_card(
                f"{name}_Spray_{i}_{c}",
                (a[0] + rng.uniform(-0.38, 0.38) * s, a[1] + rng.uniform(-0.38, 0.38) * s, a[2] + rng.uniform(-0.22, 0.30) * s),
                0.98 * s,
                0.92 * s,
                (rng.uniform(0.55, 1.45), rng.uniform(-0.6, 0.6), rng.uniform(0, math.pi * 2)),
                leaf_mat,
                col,
            )


def add_feather_palm(name, loc, height, seed, mats, col):
    rng = random.Random(seed)
    ox, oy, oz = loc
    lean_x, lean_y = rng.uniform(-0.35, 0.35), rng.uniform(-0.35, 0.35)
    segs = 8
    cx, cy = ox, oy
    for i in range(segs):
        t = i / segs
        nx = ox + lean_x * (t ** 1.5)
        ny = oy + lean_y * (t ** 1.5)
        _add_branch(f"{name}_Seg_{i}", (cx, cy, oz + i * (height / segs)), (nx, ny, oz + (i + 1) * (height / segs)), max(0.09, 0.2 - t * 0.09), max(0.08, 0.18 - t * 0.09), mats["bark"], col)
        cx, cy = nx, ny
    for fi in range(10):
        ang = fi * (math.pi * 2 / 10) + rng.uniform(-0.18, 0.18)
        _add_leaf_card(
            f"{name}_Frond_{fi}",
            (cx + math.cos(ang) * 1.05, cy + math.sin(ang) * 1.05, oz + height - 0.1),
            0.46,
            2.35,
            (0.42 + rng.uniform(-0.12, 0.16), 0.0, ang - math.pi * 0.5),
            mats["leaf_olive"],
            col,
        )


def add_flowering_bed(name, x, y, w, d, seed, has_flowers, mats, col):
    rng = random.Random(seed)
    make_beveled_box(f"{name}_Curb", (w, d, 0.22), (x, y, 0.11), mats["concrete"], col, 0.01)
    make_beveled_box(f"{name}_Cap", (w + 0.05, d + 0.05, 0.04), (x, y, 0.23), mats["basalt"], col, 0.005)
    make_beveled_box(f"{name}_Mulch", (w - 0.18, d - 0.18, 0.06), (x, y, 0.235), mats["soil"], col, 0.0)
    span = max(w, d) - 0.5
    count = max(3, int(span / 0.8))
    is_x = w >= d
    for i in range(count):
        t = -0.5 + i / max(1, count - 1)
        px = x + (t * span if is_x else rng.uniform(-w * 0.15, w * 0.15))
        py = y + (rng.uniform(-d * 0.15, d * 0.15) if is_x else t * span)
        mat = mats["flower_coral"] if (has_flowers and i % 3 == 0) else (mats["flower_ivory"] if (has_flowers and i % 3 == 1) else mats["foliage"])
        _add_leaf_card(f"{name}_Plant_{i}", (px, py, 0.48), 0.58, 0.58, (1.1 + rng.uniform(-0.2, 0.2), rng.uniform(-0.2, 0.2), rng.uniform(0, 6.28)), mat, col)


def add_grass_tuft_strips(strips, mats, col):
    """Builds curved/tapered 3D grass blade clumps along terrace, coping & path seams."""
    rng = random.Random(409)
    verts = []
    faces = []
    v_idx = 0
    for sx, sy, w, d, count in strips:
        for _ in range(count):
            bx = sx + rng.uniform(-w * 0.5, w * 0.5)
            by = sy + rng.uniform(-d * 0.5, d * 0.5)
            h = rng.uniform(0.08, 0.20)
            bw = rng.uniform(0.014, 0.026)
            ang = rng.uniform(0.0, math.pi * 2.0)
            lean = rng.uniform(0.03, 0.09)
            ca, sa = math.cos(ang), math.sin(ang)
            px, py = -sa * bw * 0.5, ca * bw * 0.5
            verts.extend([
                (bx - px, by - py, -0.02),
                (bx + px, by + py, -0.02),
                (bx + ca * lean, by + sa * lean, h),
            ])
            faces.append((v_idx, v_idx + 1, v_idx + 2))
            v_idx += 3
    mesh = bpy.data.meshes.new("Site_GrassTufts_Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Site_GrassTufts", mesh)
    obj.data.materials.append(mats["foliage"])
    link_only(obj, col)
    return obj


def populate_environment(info, scene_manifest, mats, col_nature):
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=24, y_subdivisions=24, size=150.0, location=(0, 0, -0.04))
    ground = bpy.context.active_object
    ground.name = "Site_TerrainLawn"
    for v in ground.data.vertices:
        if math.hypot(v.co.x, v.co.y) > 26.0:
            v.co.z += math.sin(v.co.x * 0.08) * math.cos(v.co.y * 0.07) * 0.55
    ground.data.materials.append(mats["grass"])
    link_only(ground, col_nature)

    make_beveled_box("Site_Driveway", (7.4, 18.0, 0.08), (0.0, 21.0, 0.02), mats["concrete"], col_nature, 0.01)
    for s in range(6):
        make_beveled_box(f"Site_StonePath_{s}", (1.35, 0.72, 0.06), (3.8, -11.5 - s * 1.15, 0.03), mats["stone"], col_nature, 0.015)

    pz = -14.8 if info["is_tower"] else -10.0
    make_beveled_box("Pool_TerraceDeck", (17.2, 6.8, 0.22), (0, pz, 0.11), mats["stone"], col_nature, 0.02)
    make_beveled_box("Pool_Basin", (10.0, 4.4, 0.12), (-0.5, pz, 0.15), mats["concrete"], col_nature, 0.0)
    make_beveled_box("Pool_Water", (9.9, 4.3, 0.04), (-0.5, pz, 0.22), mats["water"], col_nature, 0.0)
    # Travertine bullnose coping overhang lip around all 4 pool edges for crisp waterline shadows
    make_beveled_box("Pool_Coping_N", (10.42, 0.28, 0.055), (-0.5, pz + 2.19, 0.255), mats["stone"], col_nature, 0.012)
    make_beveled_box("Pool_Coping_S", (10.42, 0.28, 0.055), (-0.5, pz - 2.19, 0.255), mats["stone"], col_nature, 0.012)
    make_beveled_box("Pool_Coping_W", (0.28, 4.18, 0.055), (-5.57, pz, 0.255), mats["stone"], col_nature, 0.012)
    make_beveled_box("Pool_Coping_E", (0.28, 4.18, 0.055), (4.57, pz, 0.255), mats["stone"], col_nature, 0.012)

    add_grass_tuft_strips([
        (0.0, pz - 3.65, 17.6, 0.55, 180),
        (-8.85, pz, 0.55, 7.2, 85),
        (8.85, pz, 0.55, 7.2, 85),
        (3.8, -14.2, 2.2, 7.4, 140),
        (-4.5, 6.2, 9.5, 0.65, 105),
    ], mats, col_nature)

    if info["is_tower"]:
        for i, px in enumerate((-14.6, -9.2, 9.2, 14.6)):
            add_feather_palm(f"Palm_{i}", (px, pz + 2.8, 0.2), 5.8 + (i % 2) * 0.7, 10 + i * 7, mats, col_nature)
        for i, (tx, ty) in enumerate(((-20.0, -4.0), (20.0, -5.0), (-21.0, 12.0), (21.0, 12.0))):
            add_branching_tree(f"Tree_{i}", (tx, ty, 0.0), 6.2 + (i % 3) * 1.1, "oak", 41 + i * 13, mats, col_nature)
    else:
        for t in scene_manifest.get("trees", []):
            add_branching_tree(
                f"Tree_{t['id']}",
                (float(t["x"]), -float(t["z"]), float(t.get("y", 0.0))),
                float(t["height"]),
                str(t.get("species", "oak")),
                int(t.get("seed", 1)),
                mats,
                col_nature,
            )
        for bed in scene_manifest.get("flowerBeds", []):
            add_flowering_bed(
                f"Bed_{bed['id']}",
                float(bed["x"]),
                -float(bed["z"]),
                float(bed["width"]),
                float(bed["depth"]),
                int(bed.get("seed", 1)),
                bool(bed.get("hasFlowers", True)),
                mats,
                col_nature,
            )
`;

/* -------------------------------------------------------------------------- */
/*  8. modules/lighting.py — Day / Sunset / Night Nishita Sky & Practicals    */
/* -------------------------------------------------------------------------- */
const LIGHTING_PY = `"""
modules/lighting.py — Physical Sky, HDRI & Day/Sunset/Night Architectural Lighting
Supports 'day', 'sunset', and 'night' presets via ATELIER_LIGHTING_PRESET env var
or project_manifest.json ('lightingPreset'). Uses Nishita physical sun/sky or an
optional .hdr/.exr HDRI environment map plus warm practical architectural lights.
"""

import os
import math
import bpy
from mathutils import Vector
from modules.structural import link_only


LIGHTING_PRESETS = {
    "day": {
        "sun_elev_rad": math.radians(32.0),
        "sun_az_offset": 0.0,
        "air_density": 1.05,
        "dust_density": 0.68,
        "ozone_density": 1.1,
        "sky_strength": 0.36,
        "exposure": -0.18,
        "look": "AgX - Medium High Contrast",
        "practical_mult": 1.0,
        "exterior_sconces": False,
    },
    "sunset": {
        "sun_elev_rad": math.radians(8.5),
        "sun_az_offset": math.radians(28.0),
        "air_density": 1.35,
        "dust_density": 2.15,
        "ozone_density": 1.85,
        "sky_strength": 0.42,
        "exposure": 0.12,
        "look": "AgX - Punchy",
        "practical_mult": 1.75,
        "exterior_sconces": True,
    },
    "night": {
        "sun_elev_rad": math.radians(-2.5),
        "sun_az_offset": math.radians(40.0),
        "air_density": 1.6,
        "dust_density": 0.9,
        "ozone_density": 3.4,
        "sky_strength": 0.045,
        "exposure": 0.55,
        "look": "AgX - Medium High Contrast",
        "practical_mult": 3.4,
        "exterior_sconces": True,
    },
}


def setup_world_and_lights(scene, info, sun_elev_rad, sun_az_rad, col_lights, hdri_path=None, preset_key="day"):
    pk = (preset_key or "day").lower().strip()
    if pk not in LIGHTING_PRESETS:
        pk = "day"
    cfg = LIGHTING_PRESETS[pk]

    world = bpy.data.worlds.new(f"AtelierStudioSky_{pk}")
    scene.world = world
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputWorld")
    bg = nodes.new("ShaderNodeBackground")
    if hdri_path and os.path.exists(hdri_path):
        env = nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(hdri_path)
        bg.inputs["Strength"].default_value = 0.25 if pk == "night" else 1.0
        links.new(env.outputs["Color"], bg.inputs["Color"])
    else:
        sky = nodes.new("ShaderNodeTexSky")
        sky.sky_type = "NISHITA"
        sky.sun_disc = pk != "night"
        sky.sun_elevation = float(cfg["sun_elev_rad"]) if pk != "day" else float(sun_elev_rad)
        sky.sun_rotation = float(sun_az_rad) + float(cfg["sun_az_offset"])
        sky.air_density = float(cfg["air_density"])
        sky.dust_density = float(cfg["dust_density"])
        sky.ozone_density = float(cfg["ozone_density"])
        bg.inputs["Strength"].default_value = float(cfg["sky_strength"])
        links.new(sky.outputs["Color"], bg.inputs["Color"])
    links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Color management tuned per lighting preset
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = cfg["look"]
    except Exception:
        pass
    scene.view_settings.exposure = float(cfg["exposure"])

    pm = float(cfg["practical_mult"])
    # Warm practical interior & exterior architectural accent lights
    specs = [
        ("Key_Living", (-4.3, -1.9, 2.75), 140.0 * pm, (1.0, 0.84, 0.64), 0.35),
        ("Key_Dining", (0.65, -2.15, 3.05), 160.0 * pm, (1.0, 0.82, 0.60), 0.45),
        ("Key_Kitchen", (5.0, -0.2, 2.75), 150.0 * pm, (1.0, 0.88, 0.74), 0.35),
        ("Pool_Bounce", (-0.5, -10.0, 0.85), 90.0 * (1.8 if pk == "night" else 1.0), (0.34, 0.84, 0.96), 0.55),
    ]
    if cfg["exterior_sconces"] and not info["is_tower"]:
        specs.extend([
            ("Sconce_EntryL", (-1.8, 5.1, 2.35), 85.0 * (1.6 if pk == "night" else 1.0), (1.0, 0.78, 0.52), 0.28),
            ("Sconce_EntryR", (1.8, 5.1, 2.35), 85.0 * (1.6 if pk == "night" else 1.0), (1.0, 0.78, 0.52), 0.28),
            ("Bollard_PoolW", (-7.6, -12.8, 0.72), 45.0 * (1.6 if pk == "night" else 1.0), (1.0, 0.82, 0.56), 0.22),
            ("Bollard_PoolE", (7.6, -12.8, 0.72), 45.0 * (1.6 if pk == "night" else 1.0), (1.0, 0.82, 0.56), 0.22),
        ])
    if info["is_tower"]:
        specs = [("Podium_LobbyGlow", (0.0, -8.5, 3.6), 420.0 * pm, (1.0, 0.85, 0.64), 1.4)]

    for lname, loc, energy, col_rgb, rad in specs:
        ldata = bpy.data.lights.new(name=lname, type="POINT")
        ldata.energy = energy
        ldata.color = col_rgb
        ldata.shadow_soft_size = rad
        lobj = bpy.data.objects.new(name=lname, object_data=ldata)
        lobj.location = Vector(loc)
        link_only(lobj, col_lights)
    return pk
`;

/* -------------------------------------------------------------------------- */
/*  9. modules/cameras.py — All 11 Canonical Acceptance Benchmark Cameras     */
/* -------------------------------------------------------------------------- */
const CAMERAS_PY = `"""
modules/cameras.py — Canonical 11-Shot Architectural Acceptance Camera Pack
Synchronized 1:1 from scene_manifest.json (converting Three.js Y-up meters
[x, y, z] -> Blender Z-up meters [x, -z, y]) with optional 360 turntable rig.
"""

import math
import bpy
from mathutils import Vector
from modules.structural import link_only


def create_camera(name, loc, target, fov_deg, col, use_dof=False, fstop=5.6):
    data = bpy.data.cameras.new(name=name)
    data.lens_unit = "FOV"
    data.angle = math.radians(fov_deg)
    data.clip_start = 0.1
    data.clip_end = 1000.0
    if use_dof:
        data.dof.use_dof = True
        data.dof.focus_distance = (Vector(target) - Vector(loc)).length
        data.dof.aperture_fstop = fstop
    obj = bpy.data.objects.new(name=name, object_data=data)
    link_only(obj, col)
    obj.location = Vector(loc)
    obj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return obj


def _y_up_to_z_up(pt):
    return (float(pt[0]), -float(pt[2]), float(pt[1]))


def setup_camera_pack(scene, info, scene_manifest, col_cams, animate_turntable=True):
    h = info["total_h"]
    cams = []
    if info["is_tower"]:
        hero = create_camera("Cam_01_HeroExterior", (34.0, -48.0, h * 0.56), (0.0, 0.0, h * 0.44), 44.0, col_cams)
        cams = [
            hero,
            create_camera("Cam_02_AerialOverview", (46.0, -56.0, h * 1.25), (0.0, 0.0, h * 0.42), 40.0, col_cams),
            create_camera("Cam_03_PodiumLow", (20.0, -29.0, 4.2), (0.0, -2.0, 12.0), 48.0, col_cams),
            create_camera("Cam_04_FacadeCloseup", (18.0, -20.0, h * 0.48), (0.0, -8.5, h * 0.48), 36.0, col_cams),
        ]
    else:
        raw_cams = scene_manifest.get("acceptanceCameras", [])
        for idx, spec in enumerate(raw_cams):
            cname = f"Cam_{idx + 1:02d}_{spec['id'].replace('-', '_')}"
            loc = _y_up_to_z_up(spec["pos"])
            tgt = _y_up_to_z_up(spec["target"])
            use_dof = spec["id"] in ("hero-final", "interior-living", "interior-kitchen", "interior-bedroom")
            cams.append(create_camera(cname, loc, tgt, float(spec.get("fov", 42)), col_cams, use_dof=use_dof, fstop=5.6 if "interior" in spec["id"] else 8.0))
        hero = cams[-1] if cams else create_camera("Cam_Hero", (16.5, -18.8, 5.8), (-0.4, -1.4, 3.1), 38.0, col_cams)

    scene.camera = hero

    if animate_turntable:
        pivot = bpy.data.objects.new("HeroTurntable", None)
        pivot.location = Vector((0.0, 0.0, h * 0.42))
        link_only(pivot, col_cams)
        hero.parent = pivot
        hero.matrix_parent_inverse = pivot.matrix_world.inverted()
        scene.frame_start = 1
        scene.frame_end = 120
        scene.render.fps = 24
        pivot.rotation_euler = (0.0, 0.0, 0.0)
        pivot.keyframe_insert(data_path="rotation_euler", frame=1)
        pivot.rotation_euler = (0.0, 0.0, math.radians(360.0))
        pivot.keyframe_insert(data_path="rotation_euler", frame=120)
    return cams
`;

/* -------------------------------------------------------------------------- */
/*  10. modules/rendering.py — Cycles GPU + OIDN + AgX + Multi-Shot Output    */
/* -------------------------------------------------------------------------- */
const RENDERING_PY = `"""
modules/rendering.py — Blender Cycles Photorealistic Rendering Pipeline
Configures Cycles GPU + OpenImageDenoise + AgX color management + Preview /
Professional / Ultra 4K presets and renders every acceptance benchmark camera.
"""

import os
import bpy

PRESETS = {
    "preview": {"samples": 64, "w": 1280, "h": 720, "bounces": 4},
    "professional": {"samples": 192, "w": 1920, "h": 1080, "bounces": 8},
    "ultra": {"samples": 512, "w": 3840, "h": 2160, "bounces": 12},
}


def configure_cycles(scene, preset_key):
    cfg = PRESETS.get(preset_key, PRESETS["professional"])
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    scene.cycles.samples = cfg["samples"]
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = cfg["bounces"]
    scene.cycles.diffuse_bounces = max(2, cfg["bounces"] // 2)
    scene.cycles.glossy_bounces = max(2, cfg["bounces"] // 2)
    scene.cycles.transmission_bounces = max(4, cfg["bounces"])
    scene.render.resolution_x = cfg["w"]
    scene.render.resolution_y = cfg["h"]
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"

    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.15


def render_camera_pack(scene, cams, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    rendered = []
    for cam in cams:
        scene.camera = cam
        out_path = os.path.join(out_dir, f"{cam.name}.png")
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        rendered.append(out_path)
    return rendered
`;

/* -------------------------------------------------------------------------- */
/*  Bonus Module 11: modules/qc_validator.py                                  */
/* -------------------------------------------------------------------------- */
const QC_VALIDATOR_PY = `"""
modules/qc_validator.py — Automated Blender Geometry Validation & Correction Pass
Inspects every mesh for negative/zero scale, floating placement, missing materials,
and applies AI QC correction directives from project_manifest.json.
"""

import json
import bpy
from mathutils import Vector


def run_geometry_audit(out_path, qc_corrections=None):
    issues = []
    mesh_count = 0
    untextured = []
    bad_scale = []
    floating = []

    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        mesh_count += 1
        sx, sy, sz = obj.scale
        if sx <= 0.001 or sy <= 0.001 or sz <= 0.001:
            bad_scale.append(obj.name)
        if len(obj.data.materials) == 0:
            untextured.append(obj.name)
        if obj.name.startswith(("Pool_", "Site_", "Palm_", "Tree_", "Drain_")):
            world_corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
            min_z = min(v.z for v in world_corners)
            if min_z > 0.65:
                floating.append({"name": obj.name, "min_z": round(min_z, 3)})

    if bad_scale:
        issues.append({"severity": "critical", "type": "non_positive_scale", "objects": bad_scale[:25]})
    if untextured:
        issues.append({"severity": "warning", "type": "missing_material", "objects": untextured[:25]})
    if floating:
        issues.append({"severity": "warning", "type": "floating_asset", "objects": floating[:25]})

    applied_fixes = []
    for fix in (qc_corrections or []):
        action = str(fix.get("autoFixAction") or "")
        if action == "apply_scale":
            for obj in bpy.data.objects:
                if obj.type == "MESH":
                    obj.select_set(True)
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            applied_fixes.append("Applied uniform scale across all meshes")
        elif action == "ground_floating":
            for item in floating:
                obj = bpy.data.objects.get(item["name"])
                if obj:
                    obj.location.z -= item["min_z"]
            applied_fixes.append(f"Grounded {len(floating)} floating site assets")

    report = {
        "meshCount": mesh_count,
        "issueCount": len(issues),
        "issues": issues,
        "appliedFixes": applied_fixes,
        "status": "pass_with_warnings" if issues else "clean",
    }
    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2)
    return report
`;

/* -------------------------------------------------------------------------- */
/*  Bonus Module 12: modules/ifc_export.py                                    */
/* -------------------------------------------------------------------------- */
const IFC_EXPORT_PY = `"""
modules/ifc_export.py — Optional IFC4 BIM Export (uses ifcopenshell if installed)
Gracefully falls back to writing a structured BIM interchange JSON file when
ifcopenshell is not present in Blender's Python runtime.
"""

import json
import os


def export_ifc_or_bim_json(manifest, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    try:
        import ifcopenshell  # type: ignore
        ifc_path = os.path.join(out_dir, "model.ifc")
        model = ifcopenshell.file(schema="IFC4")
        project = model.create_entity("IfcProject", Name=manifest.get("buildingName", "AtelierProject"))
        site = model.create_entity("IfcSite", Name="PrimarySite")
        building = model.create_entity("IfcBuilding", Name=manifest.get("buildingName", "AtelierBuilding"))
        model.create_entity("IfcRelAggregates", RelatingObject=project, RelatedObjects=[site])
        model.create_entity("IfcRelAggregates", RelatingObject=site, RelatedObjects=[building])
        model.write(ifc_path)
        return {"format": "IFC4", "path": ifc_path}
    except Exception:
        bim_path = os.path.join(out_dir, "bim_interchange.json")
        bp = manifest.get("blueprint", {})
        payload = {
            "schema": "Atelier-BIM-Interchange-1.0",
            "note": "Install ifcopenshell inside Blender Python to emit binary/STEP .ifc files automatically.",
            "buildingName": manifest.get("buildingName"),
            "planAnalysis": bp.get("planAnalysis"),
            "rooms": bp.get("rooms", []),
            "cadWallCount": len(bp.get("cadWalls") or []),
        }
        with open(bim_path, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, indent=2)
        return {"format": "BIM_JSON_FALLBACK", "path": bim_path}
`;

export function buildBlenderStudioZipEntries(req: BlenderBundleRequest): ZipEntry[] {
  const slug = safeSlug(req.buildingName);
  const sunElevRad = ((Math.max(4, Math.min(86, req.sunElevationDeg)) * Math.PI) / 180).toFixed(4);
  const sunAzRad = ((req.sunAzimuthDeg * Math.PI) / 180).toFixed(4);
  const presetInfo = RENDER_PRESETS[req.preset] ?? RENDER_PRESETS.professional;

  const manifest = {
    buildingName: req.buildingName,
    slug,
    renderPreset: req.preset,
    renderSettings: presetInfo,
    animateTurntable: req.animateTurntable,
    renderImages: req.renderImages,
    sunElevationRad: Number(sunElevRad),
    sunAzimuthRad: Number(sunAzRad),
    materialsCatalog: PBR_MATERIAL_CATALOG,
    pipelineModules: BLENDER_PIPELINE_MODULES,
    blueprint: req.blueprint,
    qcCorrections: req.qcCorrections ?? [],
    generatedAt: new Date().toISOString(),
  };

  const buildProjectPy = `"""
build_project.py — Master Orchestrator for Atelier Studio Blender 4.x Package
Project: ${req.buildingName.replace(/[\r\n]/g, ' ')}
Quality Preset: ${presetInfo.label} (${presetInfo.samples} spp, ${presetInfo.width}x${presetInfo.height})
Architecture: 10 production modeling/rendering modules + QC validator + IFC4 exporter

How to run:
  blender --background --python build_project.py
"""

import json
import os
import sys
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from modules.materials import build_material_library
from modules.structural import build_structural_shell
from modules.architecture import build_architectural_components
from modules.facade import build_facade_detailing
from modules.interiors import populate_interiors
from modules.furniture import populate_furniture
from modules.landscaping import populate_environment
from modules.lighting import setup_world_and_lights
from modules.cameras import setup_camera_pack
from modules.rendering import configure_cycles, render_camera_pack
from modules.qc_validator import run_geometry_audit
from modules.ifc_export import export_ifc_or_bim_json


def make_col(name, scene):
    col = bpy.data.collections.new(name)
    scene.collection.children.link(col)
    return col


def main():
    with open(os.path.join(SCRIPT_DIR, "project_manifest.json"), "r", encoding="utf-8") as fh:
        manifest = json.load(fh)
    with open(os.path.join(SCRIPT_DIR, "scene_manifest.json"), "r", encoding="utf-8") as fh:
        scene_manifest = json.load(fh)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    col_struct = make_col("01_Structural", scene)
    col_arch = make_col("02_Architecture", scene)
    col_facade = make_col("03_Facade_Drainage", scene)
    col_roof = make_col("04_Roof_Structure", scene)
    col_int = make_col("05_Interiors", scene)
    col_furn = make_col("06_Furniture", scene)
    col_nature = make_col("07_Landscaping_Site", scene)
    col_lights = make_col("08_Lighting", scene)
    col_cams = make_col("09_Cameras", scene)

    mats = build_material_library()
    info = build_structural_shell(manifest, mats, col_struct)
    build_architectural_components(manifest, info, mats, col_arch, col_roof)
    build_facade_detailing(info, scene_manifest, mats, col_facade)
    populate_interiors(info, mats, col_int)
    populate_furniture(info, mats, col_furn)
    populate_environment(info, scene_manifest, mats, col_nature)
    configure_cycles(scene, manifest.get("renderPreset", "professional"))
    lighting_preset = os.environ.get("ATELIER_LIGHTING_PRESET") or manifest.get("lightingPreset", "day")
    active_lighting = setup_world_and_lights(
        scene,
        info,
        float(manifest.get("sunElevationRad", 0.55)),
        float(manifest.get("sunAzimuthRad", 1.2)),
        col_lights,
        hdri_path=os.environ.get("ATELIER_HDRI_PATH") or None,
        preset_key=lighting_preset,
    )
    cams = setup_camera_pack(scene, info, scene_manifest, col_cams, bool(manifest.get("animateTurntable", True)))

    out_dir = os.path.join(SCRIPT_DIR, "deliverables")
    os.makedirs(out_dir, exist_ok=True)

    qc_report = run_geometry_audit(
        os.path.join(out_dir, "qc_geometry_audit.json"),
        manifest.get("qcCorrections", []),
    )
    print(f"[Atelier Studio] QC Audit: {qc_report['status']} ({qc_report['meshCount']} meshes, {len(cams)} cameras, lighting={active_lighting})")

    blend_path = os.path.join(out_dir, f"{manifest.get('slug', 'atelier')}.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    bpy.ops.export_scene.gltf(filepath=os.path.join(out_dir, "model.glb"), export_format="GLB")
    bpy.ops.export_scene.gltf(filepath=os.path.join(out_dir, "model.gltf"), export_format="GLTF_SEPARATE")
    try:
        bpy.ops.wm.obj_export(filepath=os.path.join(out_dir, "model.obj"))
    except Exception:
        pass

    bim_res = export_ifc_or_bim_json(manifest, out_dir)
    print(f"[Atelier Studio] BIM Output: {bim_res['format']} -> {bim_res['path']}")

    should_render = os.environ.get("ATELIER_RENDER_IMAGES") == "1" or bool(manifest.get("renderImages", False))
    if should_render:
        render_dir = os.path.join(out_dir, "renders", active_lighting)
        render_camera_pack(scene, cams, render_dir)
        print(f"[Atelier Studio] Finished Cycles {len(cams)}-shot render pack -> {render_dir}")


if __name__ == "__main__":
    main()
`;

  const renderAllPresetsSh = `#!/usr/bin/env bash
set -euo pipefail
# Renders the full 11-camera Blender 4.x Cycles showcase pack across Day, Sunset, and Night.
# Usage: bash render_all_presets.sh [/path/to/optional.hdr]

HDRI_PATH="\${1:-}"
for PRESET in day sunset night; do
  echo "=== Rendering Cycles preset: \${PRESET} ==="
  ATELIER_LIGHTING_PRESET="\${PRESET}" \\
  ATELIER_RENDER_IMAGES=1 \\
  ATELIER_HDRI_PATH="\${HDRI_PATH}" \\
  blender --background --python build_project.py
done
echo "Done. Renders saved to ./deliverables/renders/{day,sunset,night}/"
`;

  const readmeMd = `# ${req.buildingName} — Atelier Studio Blender 4.x Package (v2.1)

Production-separated Blender 4.x Cycles project synchronized with the web viewport via \`scene_manifest.json\`.

## 10 Core Pipeline Modules + QC & BIM
1. \`modules/materials.py\` — 33 procedural PBR materials (thin Fresnel glass w/ shadow-ray bypass, Displacement + bump nodes, AO crevice splicing, dual-scale grass, micro-bevels, basalt plinth, drainage zinc/bronze, woven rug, ceramic, multi-species botanical foliage & florals)
2. \`modules/structural.py\` — Foundations, slabs, structural columns, basalt water-table plinths
3. \`modules/architecture.py\` — Walls w/ skirting, doors w/ handles, stairs w/ glass guardrails, cantilevered entrance canopy w/ steel tension tie-rods & threshold trench drain
4. \`modules/facade.py\` — Framed glazing, mullions, balconies, louvers, parapet copings w/ expansion joints, rainwater scuppers/hoppers/downspouts/straps
5. \`modules/interiors.py\` — Cove ceilings, backlit Calacatta marble TV wall, fluted walnut slats, kitchen island/cabinets, soaking tub & vanity
6. \`modules/furniture.py\` — Multi-part sectional sofa w/ throw pillows, woven area rug, styled marble/walnut coffee table, oak dining suite w/ 6 chairs, bed suite, terrace pergola
7. \`modules/landscaping.py\` — Branching deciduous/olive/cypress trees with angled leaf-spray cards (**zero sphere/cone canopies**), feather palms, flowering perennial beds, 3D grass blade clumps, bullnose pool coping & terrain
8. \`modules/lighting.py\` — **Day / Sunset / Night** Nishita physical sky presets, optional HDRI loader, warm practical interior & exterior sconce/bollard lights
9. \`modules/cameras.py\` — All **11 canonical cameras** converted cleanly from \`scene_manifest.json\` (including \`exterior-front\`, \`exterior-aerial\`, \`facade-closeup\`, \`landscape-closeup\`, \`interior-living\`, and \`roof-detail\`)
10. \`modules/rendering.py\` — Cycles GPU + OpenImageDenoise + AgX + Preview / Professional / Ultra 4K
- \`modules/qc_validator.py\` — Automated scale/material/floating geometry audit & correction pass
- \`modules/ifc_export.py\` — IFC4 export via \`ifcopenshell\` (gracefully outputs \`bim_interchange.json\` otherwise)

## Local Execution Workflow (Blender 4.x)
Single preset (builds \`.blend\`, \`.glb\`, \`.gltf\`, \`.obj\`, QC report, BIM JSON):
\`\`\`bash
blender --background --python build_project.py
\`\`\`
Render all 11 cameras for a specific lighting preset (\`day\`, \`sunset\`, or \`night\`):
\`\`\`bash
ATELIER_LIGHTING_PRESET=sunset ATELIER_RENDER_IMAGES=1 blender --background --python build_project.py
\`\`\`
Render all 3 presets back-to-back (optional HDRI path argument):
\`\`\`bash
bash render_all_presets.sh
# or with a custom HDRI:
bash render_all_presets.sh /path/to/studio_sky.hdr
\`\`\`
All deliverables are saved inside \`./deliverables/\` and renders inside \`./deliverables/renders/<preset>/\`.
`;

  return [
    { name: 'README.md', data: readmeMd },
    { name: 'render_all_presets.sh', data: renderAllPresetsSh },
    { name: 'project_manifest.json', data: JSON.stringify(manifest, null, 2) },
    { name: 'scene_manifest.json', data: JSON.stringify(COURTYARD_PAVILION_MANIFEST, null, 2) },
    { name: 'build_project.py', data: buildProjectPy },
    { name: 'modules/__init__.py', data: '' },
    { name: 'modules/materials.py', data: MATERIALS_PY },
    { name: 'modules/structural.py', data: STRUCTURAL_PY },
    { name: 'modules/architecture.py', data: ARCHITECTURE_PY },
    { name: 'modules/facade.py', data: FACADE_PY },
    { name: 'modules/interiors.py', data: INTERIORS_PY },
    { name: 'modules/furniture.py', data: FURNITURE_PY },
    { name: 'modules/landscaping.py', data: LANDSCAPING_PY },
    { name: 'modules/lighting.py', data: LIGHTING_PY },
    { name: 'modules/cameras.py', data: CAMERAS_PY },
    { name: 'modules/rendering.py', data: RENDERING_PY },
    { name: 'modules/qc_validator.py', data: QC_VALIDATOR_PY },
    { name: 'modules/ifc_export.py', data: IFC_EXPORT_PY },
  ];
}
