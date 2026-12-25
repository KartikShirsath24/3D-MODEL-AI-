"""
Atelier Plan — Professional PBR Material Library for Blender 4.0+ (Principled BSDF v2).

Every architectural material uses world-space Object/Box coordinates (physical meter scale),
multi-octave procedural noise, roughness variation, bump/normal relief, ambient-occlusion
crevice darkening, and realistic specular/IOR/transmission values. No flat solid colors.
"""

from __future__ import annotations

import bpy
from typing import Dict, Tuple


def _srgb_hex(hex_str: str) -> Tuple[float, float, float, float]:
    h = hex_str.lstrip("#")
    vals = []
    for i in (0, 2, 4):
        c = int(h[i : i + 2], 16) / 255.0
        # Approximate sRGB -> linear
        lin = c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
        vals.append(lin)
    return (vals[0], vals[1], vals[2], 1.0)


def _new_material(name: str):
    if name in bpy.data.materials:
        mat = bpy.data.materials[name]
    else:
        mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (900, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (550, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat, nt, bsdf, out


def _add_coord_mapping(nt, scale=(1.0, 1.0, 1.0), use_object=True):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    tc.location = (-950, 0)
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.location = (-760, 0)
    mp.inputs["Scale"].default_value = scale
    nt.links.new(
        tc.outputs["Object" if use_object else "UV"],
        mp.inputs["Vector"],
    )
    return mp


def _mix_ao(nt, color_socket, distance=0.35, dark_strength=0.22):
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.location = (40, 260)
    ao.samples = 8
    ao.inputs["Distance"].default_value = distance
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.location = (300, 180)
    mix.inputs["Factor"].default_value = dark_strength
    nt.links.new(color_socket, mix.inputs[6])  # A
    nt.links.new(ao.outputs["Color"], mix.inputs[7])  # B
    return mix.outputs[2]


def _set_input(node, name: str, value):
    if name in node.inputs:
        node.inputs[name].default_value = value


def _build_noise_pbr(
    name: str,
    col_a: str,
    col_b: str,
    scale: float = 2.0,
    detail: float = 8.0,
    rough_min: float = 0.45,
    rough_max: float = 0.8,
    bump_strength: float = 0.14,
    bump_dist: float = 0.015,
    metallic: float = 0.0,
    coat: float = 0.0,
    coat_rough: float = 0.12,
    ao_dist: float = 0.35,
    ao_strength: float = 0.22,
    stretch=(1.0, 1.0, 1.0),
    wave_dir: str | None = None,
    distortion: float = 1.6,
    displacement_scale: float = 0.0,
):
    mat, nt, bsdf, out = _new_material(name)
    mp = _add_coord_mapping(nt, scale=(scale * stretch[0], scale * stretch[1], scale * stretch[2]))

    if wave_dir:
        tex = nt.nodes.new("ShaderNodeTexWave")
        tex.location = (-480, 120)
        tex.wave_type = "BANDS"
        tex.bands_direction = wave_dir
        tex.wave_profile = "SIN"
        tex.inputs["Scale"].default_value = 3.2
        tex.inputs["Distortion"].default_value = distortion
        tex.inputs["Detail"].default_value = detail
        tex.inputs["Detail Scale"].default_value = 2.0
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        fac_out = tex.outputs["Fac"]
    else:
        tex = nt.nodes.new("ShaderNodeTexNoise")
        tex.location = (-480, 120)
        tex.inputs["Scale"].default_value = 2.4
        tex.inputs["Detail"].default_value = detail
        tex.inputs["Roughness"].default_value = 0.58
        tex.inputs["Distortion"].default_value = distortion * 0.25
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        fac_out = tex.outputs["Fac"]

    # Micro detail noise mixed in for close-up realism
    micro = nt.nodes.new("ShaderNodeTexNoise")
    micro.location = (-480, -160)
    micro.inputs["Scale"].default_value = 24.0
    micro.inputs["Detail"].default_value = 6.0
    nt.links.new(mp.outputs["Vector"], micro.inputs["Vector"])

    # Base color ramp
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (-180, 180)
    ramp.color_ramp.elements[0].position = 0.28
    ramp.color_ramp.elements[0].color = _srgb_hex(col_a)
    ramp.color_ramp.elements[1].position = 0.74
    ramp.color_ramp.elements[1].color = _srgb_hex(col_b)
    nt.links.new(fac_out, ramp.inputs["Fac"])

    ao_col = _mix_ao(nt, ramp.outputs["Color"], distance=ao_dist, dark_strength=ao_strength)
    nt.links.new(ao_col, bsdf.inputs["Base Color"])

    # Roughness variation
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.location = (60, -80)
    mr.inputs["From Min"].default_value = 0.2
    mr.inputs["From Max"].default_value = 0.8
    mr.inputs["To Min"].default_value = rough_min
    mr.inputs["To Max"].default_value = rough_max
    nt.links.new(fac_out, mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])

    _set_input(bsdf, "Metallic", metallic)
    _set_input(bsdf, "Coat Weight", coat)
    _set_input(bsdf, "Coat Roughness", coat_rough)

    # Combined bump (macro + micro)
    bump_micro = nt.nodes.new("ShaderNodeBump")
    bump_micro.location = (80, -290)
    bump_micro.inputs["Strength"].default_value = bump_strength * 0.45
    bump_micro.inputs["Distance"].default_value = bump_dist * 0.5
    nt.links.new(micro.outputs["Fac"], bump_micro.inputs["Height"])

    bump_macro = nt.nodes.new("ShaderNodeBump")
    bump_macro.location = (300, -260)
    bump_macro.inputs["Strength"].default_value = bump_strength
    bump_macro.inputs["Distance"].default_value = bump_dist
    nt.links.new(fac_out, bump_macro.inputs["Height"])
    nt.links.new(bump_micro.outputs["Normal"], bump_macro.inputs["Normal"])
    nt.links.new(bump_macro.outputs["Normal"], bsdf.inputs["Normal"])

    if displacement_scale > 0.0:
        disp = nt.nodes.new("ShaderNodeDisplacement")
        disp.location = (550, -340)
        disp.inputs["Scale"].default_value = displacement_scale
        nt.links.new(fac_out, disp.inputs["Height"])
        nt.links.new(disp.outputs["Displacement"], out.inputs["Displacement"])

    return mat


def _build_brick_like_pbr(
    name: str,
    col_a: str,
    col_b: str,
    mortar: str,
    scale: float,
    brick_w: float,
    row_h: float,
    mortar_size: float,
    rough_min: float,
    rough_max: float,
    bump_strength: float,
):
    mat, nt, bsdf, _ = _new_material(name)
    mp = _add_coord_mapping(nt, scale=(scale, scale, scale))
    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.location = (-360, 120)
    brick.offset = 0.5
    brick.inputs["Color1"].default_value = _srgb_hex(col_a)
    brick.inputs["Color2"].default_value = _srgb_hex(col_b)
    brick.inputs["Mortar"].default_value = _srgb_hex(mortar)
    brick.inputs["Scale"].default_value = 1.0
    brick.inputs["Mortar Size"].default_value = mortar_size
    brick.inputs["Mortar Smooth"].default_value = 0.25
    brick.inputs["Brick Width"].default_value = brick_w
    brick.inputs["Row Height"].default_value = row_h
    nt.links.new(mp.outputs["Vector"], brick.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.location = (-360, -180)
    noise.inputs["Scale"].default_value = 14.0
    noise.inputs["Detail"].default_value = 8.0
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])

    ao_col = _mix_ao(nt, brick.outputs["Color"], distance=0.4, dark_strength=0.25)
    nt.links.new(ao_col, bsdf.inputs["Base Color"])

    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.location = (40, -60)
    mr.inputs["To Min"].default_value = rough_min
    mr.inputs["To Max"].default_value = rough_max
    nt.links.new(noise.outputs["Fac"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (260, -240)
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.015
    nt.links.new(brick.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _build_glass(name: str, tint_hex: str, roughness: float, ior: float = 1.52, transmission: float = 0.94):
    mat, nt, bsdf, _ = _new_material(name)
    _set_input(bsdf, "Base Color", _srgb_hex(tint_hex))
    _set_input(bsdf, "Roughness", roughness)
    _set_input(bsdf, "IOR", ior)
    _set_input(bsdf, "Transmission Weight", transmission)
    _set_input(bsdf, "Specular IOR Level", 0.58)
    _set_input(bsdf, "Coat Weight", 0.25)
    _set_input(bsdf, "Coat Roughness", 0.02)
    mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "OPAQUE"
    return mat


def _build_water(name: str):
    mat, nt, bsdf, _ = _new_material(name)
    mp = _add_coord_mapping(nt, scale=(1.4, 1.4, 1.4))
    n1 = nt.nodes.new("ShaderNodeTexNoise")
    n1.location = (-420, -60)
    n1.inputs["Scale"].default_value = 2.8
    n1.inputs["Detail"].default_value = 6.0
    n1.inputs["Roughness"].default_value = 0.45
    nt.links.new(mp.outputs["Vector"], n1.inputs["Vector"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (180, -140)
    bump.inputs["Strength"].default_value = 0.08
    bump.inputs["Distance"].default_value = 0.03
    nt.links.new(n1.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    _set_input(bsdf, "Base Color", _srgb_hex("#5ec4cf"))
    _set_input(bsdf, "Roughness", 0.025)
    _set_input(bsdf, "IOR", 1.333)
    _set_input(bsdf, "Transmission Weight", 0.96)
    _set_input(bsdf, "Coat Weight", 0.6)
    _set_input(bsdf, "Coat Roughness", 0.015)
    return mat


def _build_emissive(name: str, color_hex: str, strength: float):
    mat, nt, bsdf, _ = _new_material(name)
    col = _srgb_hex(color_hex)
    _set_input(bsdf, "Base Color", col)
    _set_input(bsdf, "Emission Color", col)
    _set_input(bsdf, "Emission Strength", strength)
    _set_input(bsdf, "Roughness", 0.25)
    return mat


def _build_foliage_sss(name: str, col_dark: str, col_light: str, rough: float = 0.48, sss: float = 0.28):
    mat, nt, bsdf, _ = _new_material(name)
    mp = _add_coord_mapping(nt, scale=(3.5, 3.5, 3.5))
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.location = (-460, 100)
    noise.inputs["Scale"].default_value = 4.5
    noise.inputs["Detail"].default_value = 6.0
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])

    # Vary leaf color slightly across objects/world for natural canopy depth
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    geom.location = (-680, 260)
    wn = nt.nodes.new("ShaderNodeTexNoise")
    wn.location = (-460, 280)
    wn.inputs["Scale"].default_value = 0.65
    nt.links.new(geom.outputs["Position"], wn.inputs["Vector"])

    mix_fac = nt.nodes.new("ShaderNodeMath")
    mix_fac.operation = "MULTIPLY_ADD"
    mix_fac.location = (-260, 160)
    mix_fac.inputs[1].default_value = 0.55
    nt.links.new(noise.outputs["Fac"], mix_fac.inputs[0])
    nt.links.new(wn.outputs["Fac"], mix_fac.inputs[2])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (-80, 160)
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = _srgb_hex(col_dark)
    ramp.color_ramp.elements[1].position = 1.05
    ramp.color_ramp.elements[1].color = _srgb_hex(col_light)
    nt.links.new(mix_fac.outputs["Value"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    _set_input(bsdf, "Roughness", rough)
    _set_input(bsdf, "Specular IOR Level", 0.38)
    _set_input(bsdf, "Subsurface Weight", sss)
    _set_input(bsdf, "Subsurface Scale", 0.03)

    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (220, -160)
    bump.inputs["Strength"].default_value = 0.14
    bump.inputs["Distance"].default_value = 0.01
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _build_fabric(name: str, col_a: str, col_b: str, scale: float = 28.0, sheen: float = 0.65):
    mat = _build_noise_pbr(
        name,
        col_a,
        col_b,
        scale=scale,
        detail=10.0,
        rough_min=0.82,
        rough_max=0.98,
        bump_strength=0.18,
        bump_dist=0.004,
        ao_strength=0.28,
        distortion=0.6,
    )
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    _set_input(bsdf, "Sheen Weight", sheen)
    _set_input(bsdf, "Sheen Roughness", 0.65)
    return mat


def build_pbr_library() -> Dict[str, bpy.types.Material]:
    """Creates and returns the complete Atelier Plan PBR material dictionary keyed by MaterialId."""
    mats: Dict[str, bpy.types.Material] = {
        # Marbles & Granites (delicate organic veining, no harsh zebra stripes)
        "marble_calacatta": _build_noise_pbr(
            "AP_marble_calacatta", "#f4f1eb", "#cfc7bb", scale=0.38, detail=12.0,
            rough_min=0.06, rough_max=0.18, bump_strength=0.018, coat=0.78, coat_rough=0.04,
            distortion=11.5, ao_strength=0.10,
        ),
        "marble_emperador": _build_noise_pbr(
            "AP_marble_emperador", "#3c3028", "#9c826a", scale=0.55, detail=10.0,
            rough_min=0.08, rough_max=0.22, bump_strength=0.03, coat=0.68, coat_rough=0.06,
            distortion=10.0, ao_strength=0.14,
        ),
        "granite_flamed": _build_noise_pbr(
            "AP_granite_flamed", "#4b4e52", "#7d8084", scale=6.5, detail=12.0,
            rough_min=0.45, rough_max=0.72, bump_strength=0.22, bump_dist=0.008, distortion=1.2,
        ),
        # Concrete & Natural Stones
        "concrete_boardformed": _build_brick_like_pbr(
            "AP_concrete_boardformed", "#a9a69f", "#8e8c85", "#5f5d58",
            scale=0.55, brick_w=1.8, row_h=0.35, mortar_size=0.009,
            rough_min=0.68, rough_max=0.90, bump_strength=0.22,
        ),
        "concrete_smooth": _build_noise_pbr(
            "AP_concrete_smooth", "#c7c4bc", "#aba8a0", scale=0.9, detail=8.0,
            rough_min=0.58, rough_max=0.82, bump_strength=0.09, ao_strength=0.25,
        ),
        "stone_travertine": _build_brick_like_pbr(
            "AP_stone_travertine", "#dcd1be", "#c9bca4", "#8a7f6f",
            scale=0.75, brick_w=1.2, row_h=0.6, mortar_size=0.010,
            rough_min=0.44, rough_max=0.68, bump_strength=0.16,
        ),
        "stone_limestone": _build_noise_pbr(
            "AP_stone_limestone", "#d4cbb9", "#bbb19d", scale=1.4, detail=9.0,
            rough_min=0.55, rough_max=0.78, bump_strength=0.16,
        ),
        "stone_slate": _build_brick_like_pbr(
            "AP_stone_slate", "#2f3237", "#42464d", "#1c1e21",
            scale=0.85, brick_w=1.1, row_h=0.55, mortar_size=0.01,
            rough_min=0.36, rough_max=0.58, bump_strength=0.20,
        ),
        # Woods
        "wood_oak": _build_noise_pbr(
            "AP_wood_oak", "#a67d52", "#c8a378", scale=1.5, detail=8.0,
            rough_min=0.32, rough_max=0.52, bump_strength=0.10, bump_dist=0.006,
            stretch=(0.35, 3.8, 1.0), wave_dir="X", distortion=3.6, coat=0.18, coat_rough=0.28,
        ),
        "wood_walnut": _build_noise_pbr(
            "AP_wood_walnut", "#362317", "#61402b", scale=1.8, detail=9.0,
            rough_min=0.26, rough_max=0.44, bump_strength=0.12, bump_dist=0.005,
            stretch=(0.32, 4.0, 1.0), wave_dir="X", distortion=4.2, coat=0.25, coat_rough=0.22,
        ),
        "wood_cedar": _build_noise_pbr(
            "AP_wood_cedar", "#7c4524", "#a86238", scale=1.8, detail=9.0,
            rough_min=0.46, rough_max=0.70, bump_strength=0.18, bump_dist=0.008,
            stretch=(0.35, 4.2, 1.0), wave_dir="X", distortion=3.2, ao_strength=0.26,
        ),
        "wood_teak": _build_brick_like_pbr(
            "AP_wood_teak", "#885c32", "#a67444", "#322316",
            scale=1.1, brick_w=0.18, row_h=2.4, mortar_size=0.010,
            rough_min=0.38, rough_max=0.58, bump_strength=0.20,
        ),
        # Masonry
        "brick_handlaid": _build_brick_like_pbr(
            "AP_brick_handlaid", "#8f4a36", "#a8614a", "#bfb7ab",
            scale=2.2, brick_w=0.24, row_h=0.075, mortar_size=0.016,
            rough_min=0.72, rough_max=0.92, bump_strength=0.38,
        ),
        # Glazing
        "glass_low_iron": _build_glass("AP_glass_low_iron", "#dceef0", roughness=0.015, ior=1.515, transmission=0.95),
        "glass_railing": _build_glass("AP_glass_railing", "#d4eaec", roughness=0.025, ior=1.52, transmission=0.92),
        "glass_frosted": _build_glass("AP_glass_frosted", "#eef2f2", roughness=0.28, ior=1.52, transmission=0.78),
        # Metals
        "metal_bronze": _build_noise_pbr(
            "AP_metal_bronze", "#2b241e", "#463a2e", scale=12.0, detail=6.0,
            rough_min=0.22, rough_max=0.36, bump_strength=0.04, metallic=0.95, stretch=(8.0, 0.8, 1.0),
        ),
        "metal_black_steel": _build_noise_pbr(
            "AP_metal_black_steel", "#1b1c1f", "#2c2f34", scale=8.0, detail=6.0,
            rough_min=0.28, rough_max=0.46, bump_strength=0.05, metallic=0.92,
        ),
        "metal_brass": _build_noise_pbr(
            "AP_metal_brass", "#c9994a", "#e4bc72", scale=16.0, detail=5.0,
            rough_min=0.14, rough_max=0.26, bump_strength=0.03, metallic=0.98, stretch=(10.0, 0.8, 1.0),
        ),
        "metal_chrome": _build_noise_pbr(
            "AP_metal_chrome", "#dde2e7", "#eef1f4", scale=10.0, detail=4.0,
            rough_min=0.04, rough_max=0.09, bump_strength=0.01, metallic=1.0,
        ),
        # Ceramics
        "ceramic_porcelain": _build_brick_like_pbr(
            "AP_ceramic_porcelain", "#e8e4dc", "#dbd6cd", "#a8a298",
            scale=0.9, brick_w=0.9, row_h=0.9, mortar_size=0.008,
            rough_min=0.18, rough_max=0.34, bump_strength=0.10,
        ),
        "ceramic_glazed_white": _build_noise_pbr(
            "AP_ceramic_glazed_white", "#f4f2ec", "#ebe7df", scale=4.0, detail=4.0,
            rough_min=0.08, rough_max=0.16, bump_strength=0.02, coat=0.88, coat_rough=0.04,
        ),
        "ceramic_pool_mosaic": _build_brick_like_pbr(
            "AP_ceramic_pool_mosaic", "#1d7d96", "#2ea0b8", "#c2dce0",
            scale=4.5, brick_w=0.08, row_h=0.08, mortar_size=0.015,
            rough_min=0.10, rough_max=0.20, bump_strength=0.14,
        ),
        # Architectural Paints & Plasters
        "paint_plaster_warm": _build_noise_pbr(
            "AP_paint_plaster_warm", "#ece5d9", "#dfd7c9", scale=1.6, detail=7.0,
            rough_min=0.72, rough_max=0.88, bump_strength=0.09, bump_dist=0.008, ao_strength=0.24,
        ),
        "paint_plaster_ivory": _build_noise_pbr(
            "AP_paint_plaster_ivory", "#f6f3ed", "#eae5dc", scale=1.8, detail=7.0,
            rough_min=0.70, rough_max=0.86, bump_strength=0.07, bump_dist=0.007, ao_strength=0.22,
        ),
        "paint_plaster_charcoal": _build_noise_pbr(
            "AP_paint_plaster_charcoal", "#353331", "#464340", scale=1.6, detail=8.0,
            rough_min=0.68, rough_max=0.86, bump_strength=0.11, bump_dist=0.008, ao_strength=0.28,
        ),
        # Fabrics & Leather
        "fabric_boucle": _build_fabric("AP_fabric_boucle", "#eee7da", "#dfd6c6", scale=26.0, sheen=0.75),
        "fabric_linen_oat": _build_fabric("AP_fabric_linen_oat", "#cfc4b0", "#bcae99", scale=32.0, sheen=0.55),
        "fabric_linen_white": _build_fabric("AP_fabric_linen_white", "#f4f2ee", "#e6e2da", scale=30.0, sheen=0.55),
        "fabric_leather_cognac": _build_noise_pbr(
            "AP_fabric_leather_cognac", "#8a4e2b", "#a96338", scale=18.0, detail=8.0,
            rough_min=0.28, rough_max=0.45, bump_strength=0.12, bump_dist=0.003, coat=0.28, coat_rough=0.32,
        ),
        "fabric_rug_wool": _build_fabric("AP_fabric_rug_wool", "#c5b9a6", "#a89b87", scale=18.0, sheen=0.82),
        # Nature & Landscape
        "grass_meadow": _build_noise_pbr(
            "AP_grass_meadow", "#365022", "#5d7d34", scale=0.45, detail=10.0,
            rough_min=0.72, rough_max=0.94, bump_strength=0.35, bump_dist=0.04, distortion=2.2,
        ),
        "soil_mulch": _build_noise_pbr(
            "AP_soil_mulch", "#2c1e14", "#4b3523", scale=4.2, detail=12.0,
            rough_min=0.85, rough_max=0.98, bump_strength=0.42, bump_dist=0.02,
        ),
        "bark_oak": _build_noise_pbr(
            "AP_bark_oak", "#33261b", "#5c4735", scale=3.2, detail=12.0,
            rough_min=0.80, rough_max=0.96, bump_strength=0.55, bump_dist=0.025,
            stretch=(3.2, 0.5, 0.5), wave_dir="X", distortion=5.5,
        ),
        "foliage_broadleaf": _build_foliage_sss("AP_foliage_broadleaf", "#234218", "#588030", rough=0.44, sss=0.32),
        "foliage_cypress": _build_foliage_sss("AP_foliage_cypress", "#1c3520", "#3a5c36", rough=0.52, sss=0.22),
        "foliage_palm": _build_foliage_sss("AP_foliage_palm", "#2c501c", "#648c32", rough=0.36, sss=0.38),
        "flower_bougainvillea": _build_foliage_sss("AP_flower_bougainvillea", "#9c1d52", "#d93d7e", rough=0.45, sss=0.45),
        "flower_lavender": _build_foliage_sss("AP_flower_lavender", "#4f3a8a", "#856bc4", rough=0.55, sss=0.35),
        # Water & Civil
        "water_pool": _build_water("AP_water_pool"),
        "asphalt_road": _build_noise_pbr(
            "AP_asphalt_road", "#25272b", "#393c42", scale=3.5, detail=12.0,
            rough_min=0.72, rough_max=0.95, bump_strength=0.28, bump_dist=0.012,
        ),
        "paver_granite": _build_brick_like_pbr(
            "AP_paver_granite", "#8d8a84", "#6e6b66", "#403e3b",
            scale=1.6, brick_w=0.4, row_h=0.2, mortar_size=0.02,
            rough_min=0.62, rough_max=0.84, bump_strength=0.22,
        ),
        "solar_monocrystalline": _build_brick_like_pbr(
            "AP_solar_monocrystalline", "#0e1829", "#15253f", "#8a99ad",
            scale=1.8, brick_w=0.22, row_h=0.22, mortar_size=0.012,
            rough_min=0.08, rough_max=0.16, bump_strength=0.08,
        ),
        "gravel_roof_ballast": _build_noise_pbr(
            "AP_gravel_roof_ballast", "#6e6e6c", "#9c9b98", scale=9.0, detail=12.0,
            rough_min=0.80, rough_max=0.96, bump_strength=0.42, bump_dist=0.02,
        ),
        # Emissives
        "emissive_warm_led": _build_emissive("AP_emissive_warm_led", "#ffd7a0", strength=14.0),
        "emissive_window_warm": _build_emissive("AP_emissive_window_warm", "#e8c088", strength=1.4),
        "emissive_pool_led": _build_emissive("AP_emissive_pool_led", "#4ae2ff", strength=8.0),
        "emissive_fire": _build_emissive("AP_emissive_fire", "#ff7720", strength=24.0),
        # Vehicles
        "car_paint_slate": _build_noise_pbr(
            "AP_car_paint_slate", "#1e252e", "#2b3542", scale=6.0, detail=4.0,
            rough_min=0.14, rough_max=0.22, bump_strength=0.01, metallic=0.85, coat=1.0, coat_rough=0.04,
        ),
    }

    # Add solar metallic sheen
    solar_bsdf = next(n for n in mats["solar_monocrystalline"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    _set_input(solar_bsdf, "Metallic", 0.72)
    _set_input(solar_bsdf, "Coat Weight", 0.95)
    _set_input(solar_bsdf, "Coat Roughness", 0.04)

    return mats
