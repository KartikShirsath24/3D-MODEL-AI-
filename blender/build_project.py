"""
Atelier Plan — Master Blender Build & Render CLI (`build_project.py`).

Usage:
  blender --background --python blender/build_project.py -- \
    --ir path/to/scene_ir.json \
    --out blender/output/villa \
    --tier preview \
    --views exterior_front,exterior_aerial,living_room,cutaway \
    --save-blend \
    --export-glb

Runs purely headlessly with zero GUI dependencies. Designed to work identically on:
  - Low-memory dev laptops (via `--tier preview` + Windows/cloud runner scripts)
  - Linux cloud CPU/GPU render workers
  - Local Windows RTX workstations (`blender/run_local_windows.ps1`)
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

import bpy

from materials.pbr_library import build_pbr_library
from models.arch_builder import build_architecture_from_ir, try_export_ifc
from nature.vegetation import build_landscape_and_nature
from render.cycles_engine import TIER_CONFIG, configure_cycles, render_cameras, setup_world_and_lights


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Atelier Plan Blender Cycles Engine")
    parser.add_argument("--ir", required=True, help="Path to canonical Scene IR JSON file")
    parser.add_argument("--out", required=True, help="Output directory for renders & exports")
    parser.add_argument("--tier", choices=["preview", "professional", "ultra"], default="preview")
    parser.add_argument("--views", default="", help="Comma-separated camera IDs (empty = all 10 views)")
    parser.add_argument("--save-blend", action="store_true", help="Save editable .blend project file")
    parser.add_argument("--export-glb", action="store_true", help="Export WebGL-synced .glb mesh")
    parser.add_argument("--export-ifc", action="store_true", help="Export IFC4 file if ifcopenshell is available")
    parser.add_argument("--skip-render", action="store_true", help="Build geometry/exports without rendering Cycles images")
    parser.add_argument("--cpu-only", action="store_true", help="Force CPU rendering")
    return parser.parse_args(argv)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def main():
    t0 = time.time()
    args = parse_args()

    with open(args.ir, "r", encoding="utf-8") as f:
        ir = json.load(f)

    os.makedirs(args.out, exist_ok=True)
    reset_scene()
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    # 1. Configure Cycles + AgX + auto-detected denoiser
    render_info = configure_cycles(scene, tier=args.tier, use_gpu=not args.cpu_only)
    detail_scale = TIER_CONFIG[args.tier]["detail_scale"]

    # 2. Build full PBR material library
    mats = build_pbr_library()

    # 3. Build editable architectural structure, interiors, pool & context
    collections = build_architecture_from_ir(ir, mats)

    # 4. Build organic multi-species vegetation, terrain & grass instancing
    nature_col = bpy.data.collections.new("Landscape_Nature")
    scene.collection.children.link(nature_col)
    build_landscape_and_nature(ir, mats, nature_col, detail_scale=detail_scale)
    collections["nature"] = nature_col

    # 5. Physical Nishita sky / HDRI lighting & interior practicals
    setup_world_and_lights(scene, ir)

    # Scene statistics
    mesh_objs = [o for o in bpy.data.objects if o.type == "MESH"]
    total_verts = sum(len(o.data.vertices) for o in mesh_objs)
    total_polys = sum(len(o.data.polygons) for o in mesh_objs)

    manifest = {
        "project": ir["metadata"]["name"],
        "projectCode": ir["metadata"].get("projectCode", "AP"),
        "buildingKind": ir["metadata"]["buildingKind"],
        "blenderVersion": bpy.app.version_string,
        "render": render_info,
        "geometryStats": {
            "objectCount": len(bpy.data.objects),
            "meshCount": len(mesh_objs),
            "uniqueMeshDatablocks": len(bpy.data.meshes),
            "vertices": total_verts,
            "polygons": total_polys,
            "materials": len(mats),
        },
        "exports": {},
        "renders": [],
    }

    # 6. Optional editable .blend export
    if args.save_blend:
        blend_path = os.path.join(args.out, "project.blend")
        bpy.ops.wm.save_as_mainfile(filepath=blend_path)
        manifest["exports"]["blend"] = blend_path

    # 7. Optional WebGL-synced glTF/GLB export
    if args.export_glb:
        glb_path = os.path.join(args.out, "model.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            export_format="GLB",
            export_apply=True,
            export_yup=True,
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
        )
        manifest["exports"]["glb"] = glb_path
        manifest["exports"]["glbSizeBytes"] = os.path.getsize(glb_path) if os.path.exists(glb_path) else 0

    # 8. Optional IFC4 export
    if args.export_ifc:
        ifc_path = os.path.join(args.out, "project.ifc")
        manifest["exports"]["ifc"] = try_export_ifc(ir, ifc_path)

    # 9. Render Cycles views
    if not args.skip_render:
        views = [v.strip() for v in args.views.split(",") if v.strip()] or None
        manifest["renders"] = render_cameras(scene, ir, collections, args.out, requested_views=views)

    manifest["elapsedSeconds"] = round(time.time() - t0, 2)
    manifest_path = os.path.join(args.out, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    print(f"[ATELIER-BUILD] Complete in {manifest['elapsedSeconds']}s -> {manifest_path}")


if __name__ == "__main__":
    main()
