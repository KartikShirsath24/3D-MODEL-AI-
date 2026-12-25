"""
Atelier Plan — Independent AI Quality-Control Inspector (`qc/inspector.py`).

Performs deterministic architectural, geometric, material, vegetation, lighting,
and render-output verification against the canonical Scene IR. Emits structured
pass/fail findings and actionable correction instructions that can be fed back
into `blender/build_project.py` (automated retry loop or human sign-off).
"""

from __future__ import annotations

import argparse
import json
import math
import os
from typing import Dict, List, Tuple


def _bounds_overlap_2d(a: Tuple[float, float, float, float], b: Tuple[float, float, float, float], tol: float = 0.08) -> bool:
    ax1, az1, ax2, az2 = min(a[0], a[2]), min(a[1], a[3]), max(a[0], a[2]), max(a[1], a[3])
    bx1, bz1, bx2, bz2 = min(b[0], b[2]), min(b[1], b[3]), max(b[0], b[2]), max(b[1], b[3])
    return (ax1 + tol < bx2 - tol) and (ax2 - tol > bx1 + tol) and (az1 + tol < bz2 - tol) and (az2 - tol > bz1 + tol)


def inspect_scene(ir: dict, render_dir: str | None = None) -> dict:
    checks: List[dict] = []
    corrections: List[dict] = []

    def add_check(check_id: str, category: str, passed: bool, detail: str, severity: str = "error", fix: str | None = None):
        checks.append({
            "id": check_id,
            "category": category,
            "passed": passed,
            "severity": severity,
            "detail": detail,
        })
        if not passed and fix:
            corrections.append({
                "checkId": check_id,
                "category": category,
                "severity": severity,
                "instruction": fix,
            })

    meta = ir.get("metadata", {})
    kind = meta.get("buildingKind", "villa")
    walls = ir.get("walls", [])
    rooms = ir.get("rooms", [])
    slabs = ir.get("slabs", [])
    landscape = ir.get("landscape", {})
    trees = landscape.get("trees", [])
    shrubs = landscape.get("shrubs", [])
    cameras = ir.get("cameras", [])
    lighting = ir.get("lighting", {})
    render_settings = ir.get("renderSettings", {})

    # 1. Dimension preservation & metadata sanity
    fw = float(meta.get("footprintWidth", 0))
    fd = float(meta.get("footprintDepth", 0))
    add_check(
        "dim_positive",
        "dimensions",
        fw > 3.0 and fd > 3.0 and meta.get("stories", 0) >= 1,
        f"Footprint {fw:.2f}m x {fd:.2f}m across {meta.get('stories', 0)} floor(s).",
        fix="Verify CAD/plan scale units before geometry extrusion.",
    )
    add_check(
        "dim_preserved",
        "dimensions",
        bool(meta.get("dimensionPreserved", False)),
        "Original drawing dimensions preserved." if meta.get("dimensionPreserved") else "Drawing dimensions were inferred or rescaled.",
        severity="warning",
        fix="Upload dimensioned DXF/SVG with preserveScale=true or review inferred dimensions with architect.",
    )

    # 2. Structural walls & openings (required for villas; tower uses H-core facade generator)
    if kind == "villa":
        add_check(
            "walls_present",
            "geometry",
            len(walls) >= 4,
            f"{len(walls)} wall segment(s) defined.",
            fix="Ensure at least 4 exterior perimeter walls exist in Scene IR.",
        )
        openings_total = sum(len(w.get("openings", [])) for w in walls)
        add_check(
            "openings_present",
            "openings",
            openings_total >= 2,
            f"{openings_total} door/window opening(s) carved in walls.",
            severity="warning",
            fix="Add real door and window openings (never leave solid unpierced CAD walls).",
        )
        # Check degenerate walls & valid opening bounds
        bad_openings = 0
        for w in walls:
            wl = math.hypot(float(w["x2"]) - float(w["x1"]), float(w["z2"]) - float(w["z1"]))
            for op in w.get("openings", []):
                if float(op.get("offset", 0)) + float(op.get("width", 0)) > wl + 0.15:
                    bad_openings += 1
        add_check(
            "openings_in_bounds",
            "openings",
            bad_openings == 0,
            f"{bad_openings} out-of-bounds opening(s) detected.",
            fix="Clamp opening offset + width to fit inside host wall length.",
        )
    else:
        tw = ir.get("tower", {})
        add_check(
            "tower_spec_valid",
            "geometry",
            bool(tw) and int(tw.get("floorCount", 0)) >= 4,
            f"Tower configured with {tw.get('floorCount', 0)} floors, active slice F{tw.get('activeFloor', 0)}.",
            fix="Provide valid towerSpec with floorCount >= 4.",
        )

    # 3. Room overlaps per level
    overlaps = 0
    for i in range(len(rooms)):
        for j in range(i + 1, len(rooms)):
            ri, rj = rooms[i], rooms[j]
            if ri.get("level") == rj.get("level") and len(ri.get("bounds", [])) == 4 and len(rj.get("bounds", [])) == 4:
                if _bounds_overlap_2d(tuple(ri["bounds"]), tuple(rj["bounds"]), tol=0.25):
                    overlaps += 1
    add_check(
        "rooms_no_overlap",
        "geometry",
        overlaps == 0,
        f"{overlaps} overlapping room bounding box pair(s).",
        severity="warning",
        fix="Adjust room partition boundaries so adjacent rooms do not overlap.",
    )

    # 4. Material assignment coverage
    mat_ids = set()
    for s in slabs:
        mat_ids.add(s.get("materialTop"))
        mat_ids.add(s.get("materialBottom"))
    for w in walls:
        mat_ids.add(w.get("materialExterior"))
        mat_ids.add(w.get("materialInterior"))
    for r in rooms:
        mat_ids.add(r.get("materialFloor"))
    mat_ids.discard(None)
    add_check(
        "materials_assigned",
        "materials",
        len(mat_ids) >= 2,
        f"{len(mat_ids)} distinct PBR material IDs assigned.",
        fix="Assign architectural PBR materials from the shared MaterialId library.",
    )

    # 5. Vegetation diversity & collision check (no trees inside driveway, pool, or house!)
    species = {t.get("species") for t in trees}
    add_check(
        "vegetation_diversity",
        "landscape",
        len(trees) >= 4 and len(species) >= 2,
        f"{len(trees)} trees across {len(species)} species ({', '.join(sorted(species)) if species else 'none'}); {len(shrubs)} shrubs.",
        severity="warning",
        fix="Add at least 4 trees spanning 2+ botanical species plus flowering shrubs.",
    )
    drv = landscape.get("driveway")
    pool = landscape.get("pool")
    tree_collisions = []
    for t in trees:
        tx, tz = float(t.get("x", 0)), float(t.get("z", 0))
        if abs(tx) < fw / 2 + 0.4 and abs(tz) < fd / 2 + 0.4:
            tree_collisions.append(f"{t.get('id')}:building")
        if drv and abs(tx - float(drv["x"])) < float(drv["width"]) / 2 + 0.5 and abs(tz - float(drv["z"])) < float(drv["depth"]) / 2 + 0.5:
            tree_collisions.append(f"{t.get('id')}:driveway")
        if pool and abs(tx - float(pool["x"])) < float(pool["width"]) / 2 + 0.5 and abs(tz - float(pool["z"])) < float(pool["depth"]) / 2 + 0.5:
            tree_collisions.append(f"{t.get('id')}:pool")
    add_check(
        "vegetation_no_collisions",
        "landscape",
        len(tree_collisions) == 0,
        "No trees overlap building, pool, or driveway." if not tree_collisions else f"Collisions: {', '.join(tree_collisions)}.",
        severity="error",
        fix="Relocate colliding tree coordinates clear of footprint, pool coping, and driveway apron.",
    )

    # 6. Lighting & color management
    el = float(lighting.get("sunElevationDeg", 0))
    add_check(
        "lighting_valid",
        "lighting",
        2.0 <= el <= 86.0 and render_settings.get("engine") == "CYCLES" and render_settings.get("colorManagement") == "AgX",
        f"Sun elevation {el:.1f}°, engine={render_settings.get('engine')}, view={render_settings.get('colorManagement')}.",
        fix="Use CYCLES with AgX color management and sun elevation between 2° and 86°.",
    )

    # 7. Camera suite coverage (10 commercial studio views)
    expected_views = {
        "exterior_front", "exterior_aerial", "side_elevation", "facade_closeup",
        "landscape_closeup", "living_room", "kitchen", "bedroom", "roof_view", "cutaway",
    }
    present_views = {c.get("id") for c in cameras}
    missing = sorted(expected_views - present_views)
    add_check(
        "camera_suite_complete",
        "cameras",
        len(missing) == 0,
        "All 10 studio views configured." if not missing else f"Missing views: {', '.join(missing)}.",
        severity="warning",
        fix="Add missing camera presets to Scene IR before final render pass.",
    )

    # 8. Optional render artifact inspection
    if render_dir and os.path.isdir(render_dir):
        pngs = [f for f in os.listdir(render_dir) if f.lower().endswith(".png")]
        tiny = [f for f in pngs if os.path.getsize(os.path.join(render_dir, f)) < 5000]
        add_check(
            "renders_present",
            "renders",
            len(pngs) > 0 and len(tiny) == 0,
            f"{len(pngs)} rendered PNG(s) found ({len(tiny)} suspiciously small/corrupt).",
            fix="Re-run Blender Cycles render pass for missing or corrupt frames.",
        )

    errors_failed = sum(1 for c in checks if not c["passed"] and c["severity"] == "error")
    warnings_failed = sum(1 for c in checks if not c["passed"] and c["severity"] != "error")
    passed_count = sum(1 for c in checks if c["passed"])
    score = round((passed_count / max(1, len(checks))) * 100)

    return {
        "project": meta.get("name", "Untitled"),
        "status": "PASS" if errors_failed == 0 and warnings_failed == 0 else "PASS_WITH_WARNINGS" if errors_failed == 0 else "FAIL",
        "score": score,
        "summary": {
            "totalChecks": len(checks),
            "passed": passed_count,
            "errors": errors_failed,
            "warnings": warnings_failed,
        },
        "checks": checks,
        "corrections": corrections,
        "requiresHumanApproval": errors_failed > 0 or len(meta.get("warnings", [])) > 0,
    }


def main():
    p = argparse.ArgumentParser(description="Atelier Plan Independent QC Inspector")
    p.add_argument("--ir", required=True)
    p.add_argument("--renders", default=None)
    p.add_argument("--out", default=None)
    args = p.parse_args()

    with open(args.ir, "r", encoding="utf-8") as f:
        ir = json.load(f)
    report = inspect_scene(ir, args.renders)
    txt = json.dumps(report, indent=2)
    if args.out:
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        with open(args.out, "w", encoding="utf-8") as f:
            f.write(txt)
    print(txt)


if __name__ == "__main__":
    main()
