"""
Atelier Plan — Professional Blender Cycles Rendering Engine.

Features:
  - Physical Nishita sky / HDRI lighting with natural sunlight elevation & azimuth
  - Global Illumination, realistic shadows, reflections & refractive glazing
  - AgX color management with dynamic look probing (compatible with both official
    Blender 4.x builds and Ubuntu apt Blender 4.0.2)
  - Auto-detected OpenImageDenoise (falls back gracefully if build lacks OIDN)
  - 3 studio render tiers: `preview`, `professional`, `ultra`
  - 10 architectural studio camera presets + cutaway visibility control
"""

from __future__ import annotations

import math
import os
import bpy
from mathutils import Vector
from typing import Dict, List, Optional


TIER_CONFIG = {
    "preview": {
        "width": 640,
        "height": 360,
        "samples": 24,
        "max_bounces": 4,
        "diffuse_bounces": 2,
        "glossy_bounces": 2,
        "transmission_bounces": 4,
        "adaptive_threshold": 0.04,
        "detail_scale": 0.65,
    },
    "professional": {
        "width": 1280,
        "height": 720,
        "samples": 96,
        "max_bounces": 8,
        "diffuse_bounces": 4,
        "glossy_bounces": 4,
        "transmission_bounces": 8,
        "adaptive_threshold": 0.015,
        "detail_scale": 1.0,
    },
    "ultra": {
        "width": 1920,
        "height": 1080,
        "samples": 256,
        "max_bounces": 12,
        "diffuse_bounces": 6,
        "glossy_bounces": 6,
        "transmission_bounces": 12,
        "adaptive_threshold": 0.008,
        "detail_scale": 1.25,
    },
}


def configure_cycles(scene: bpy.types.Scene, tier: str = "professional", use_gpu: bool = True) -> dict:
    cfg = TIER_CONFIG.get(tier, TIER_CONFIG["professional"])
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    gpu_used = False

    if use_gpu:
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            for backend in ("OPTIX", "CUDA", "HIP", "METAL"):
                try:
                    prefs.compute_device_type = backend
                    prefs.get_devices()
                    devs = [d for d in prefs.devices if d.type == backend]
                    if devs:
                        for d in prefs.devices:
                            d.use = (d.type == backend)
                        scene.cycles.device = "GPU"
                        gpu_used = True
                        break
                except Exception:
                    continue
        except Exception:
            pass

    scene.render.resolution_x = cfg["width"]
    scene.render.resolution_y = cfg["height"]
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.cycles.samples = cfg["samples"]
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = cfg["adaptive_threshold"]
    scene.cycles.max_bounces = cfg["max_bounces"]
    scene.cycles.diffuse_bounces = cfg["diffuse_bounces"]
    scene.cycles.glossy_bounces = cfg["glossy_bounces"]
    scene.cycles.transmission_bounces = cfg["transmission_bounces"]
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.sample_clamp_indirect = 10.0

    # Auto-detect OpenImageDenoise (missing in some minimal apt builds)
    denoiser_items = [
        i.identifier for i in scene.cycles.bl_rna.properties["denoiser"].enum_items
    ]
    denoising_active = False
    if "OPENIMAGEDENOISE" in denoiser_items:
        scene.cycles.use_denoising = True
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
        denoising_active = True
    else:
        scene.cycles.use_denoising = False

    # AgX Color Management with safe look probing across Blender 4.0 builds
    vs = scene.view_settings
    for vt in ("AgX", "Filmic", "Standard"):
        try:
            vs.view_transform = vt
            break
        except Exception:
            continue
    look_items = [i.identifier for i in vs.bl_rna.properties["look"].enum_items]
    for candidate in ("AgX - Medium High Contrast", "Medium High Contrast", "High Contrast", "None"):
        if candidate in look_items:
            try:
                vs.look = candidate
                break
            except Exception:
                continue

    return {
        "tier": tier,
        "device": "GPU" if gpu_used else "CPU",
        "width": cfg["width"],
        "height": cfg["height"],
        "samples": cfg["samples"],
        "viewTransform": vs.view_transform,
        "look": vs.look,
        "denoising": denoising_active,
        "denoiser": scene.cycles.denoiser if denoising_active else "none (OIDN unavailable in this build)",
    }


def setup_world_and_lights(scene: bpy.types.Scene, ir: dict):
    lighting = ir.get("lighting", {})
    az_deg = float(lighting.get("sunAzimuthDeg", 236.0))
    el_deg = float(lighting.get("sunElevationDeg", 18.0))
    ev = float(lighting.get("exposureEv", 0.15))
    preset = lighting.get("preset", "golden")
    hdri_path = lighting.get("hdriPath")

    scene.view_settings.exposure = (ev - 1.25) if preset != "night" else ev - 1.4

    world = scene.world or bpy.data.worlds.new("AP_World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    out.location = (600, 0)
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.location = (300, 0)
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    if hdri_path and os.path.isfile(hdri_path):
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.location = (-100, 0)
        env.image = bpy.data.images.load(hdri_path)
        bg.inputs["Strength"].default_value = 0.95
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    else:
        sky = nt.nodes.new("ShaderNodeTexSky")
        sky.location = (-100, 0)
        sky.sky_type = "NISHITA"
        sky.sun_disc = True
        sky.sun_size = math.radians(0.65)
        sky.sun_intensity = 0.85 if preset == "golden" else 1.0 if preset != "night" else 0.04
        sky.sun_elevation = math.radians(max(2.0, min(86.0, el_deg)))
        # Convert WebGL azimuth to Blender Nishita rotation
        sky.sun_rotation = math.radians(az_deg)
        sky.altitude = 120.0
        sky.air_density = 1.35 if preset in ("golden", "dusk") else 1.0
        sky.dust_density = 2.1 if preset in ("golden", "dusk") else 1.0
        sky.ozone_density = 1.8 if preset in ("dusk", "night") else 1.0
        bg.inputs["Strength"].default_value = (
            0.06 if preset == "night" else 0.25 if preset == "dusk" else 0.36 if preset == "golden" else 0.48
        )
        nt.links.new(sky.outputs["Color"], bg.inputs["Color"])

    # Warm interior practical area lights
    if lighting.get("interiorLightsEnabled", True):
        dimmer = float(lighting.get("interiorDimmer", 0.72))
        light_col = bpy.data.collections.new("Lighting")
        scene.collection.children.link(light_col)
        for room in ir.get("rooms", [])[:8]:
            b = room.get("bounds")
            if not b or len(b) != 4:
                continue
            cx = (b[0] + b[2]) / 2
            cz = (b[1] + b[3]) / 2
            lvl_num = int(room.get("level", 1))
            lvl_elev = next((lv["elevation"] for lv in ir.get("levels", []) if lv["number"] == lvl_num), 0.24)
            ceil_h = float(room.get("ceilingHeight", 3.0))
            ld = bpy.data.lights.new(f"Light_{room['id']}", type="AREA")
            ld.energy = 160.0 * dimmer
            ld.color = (1.0, 0.84, 0.64)
            ld.size = min(2.4, max(0.8, abs(b[2] - b[0]) * 0.45))
            lo = bpy.data.objects.new(ld.name, ld)
            lo.location = (cx, -cz, lvl_elev + ceil_h - 0.18)
            light_col.objects.link(lo)


def _create_camera(cam_spec: dict, col: bpy.types.Collection) -> bpy.types.Object:
    px, py, pz = cam_spec["position"]
    tx, ty, tz = cam_spec["target"]
    b_pos = Vector((px, -pz, py))
    b_tgt = Vector((tx, -tz, ty))

    cd = bpy.data.cameras.new(f"Cam_{cam_spec['id']}")
    cd.lens = float(cam_spec.get("focalLengthMm", 28.0))
    cd.clip_start = 0.1
    cd.clip_end = 500.0
    if cam_spec.get("useDof", False):
        cd.dof.use_dof = True
        cd.dof.focus_distance = (b_tgt - b_pos).length
        cd.dof.aperture_fstop = float(cam_spec.get("fStop", 5.6))

    co = bpy.data.objects.new(cd.name, cd)
    co.location = b_pos
    direction = b_tgt - b_pos
    co.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    col.objects.link(co)
    return co


def render_cameras(
    scene: bpy.types.Scene,
    ir: dict,
    collections: Dict[str, bpy.types.Collection],
    output_dir: str,
    requested_views: Optional[List[str]] = None,
) -> List[dict]:
    os.makedirs(output_dir, exist_ok=True)
    cam_col = bpy.data.collections.new("Cameras")
    scene.collection.children.link(cam_col)

    results = []
    roof_col = collections.get("roof")
    cameras = ir.get("cameras", [])
    if requested_views:
        req = set(requested_views)
        cameras = [c for c in cameras if c["id"] in req]

    for cam_spec in cameras:
        cam_obj = _create_camera(cam_spec, cam_col)
        scene.camera = cam_obj
        hide_roof = bool(cam_spec.get("hideRoof", False))
        if roof_col:
            roof_col.hide_render = hide_roof
            roof_col.hide_viewport = hide_roof

        out_file = os.path.join(output_dir, f"{cam_spec['id']}.png")
        scene.render.filepath = out_file
        bpy.ops.render.render(write_still=True)

        results.append({
            "id": cam_spec["id"],
            "label": cam_spec.get("label", cam_spec["id"]),
            "path": out_file,
            "sizeBytes": os.path.getsize(out_file) if os.path.exists(out_file) else 0,
            "hideRoof": hide_roof,
        })

    # Restore roof visibility for saved .blend file
    if roof_col:
        roof_col.hide_render = False
        roof_col.hide_viewport = False

    return results
