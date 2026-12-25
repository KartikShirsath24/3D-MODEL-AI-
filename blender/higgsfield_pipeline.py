"""
Atelier Plan — Higgsfield Geometry-Locked Cinematic Video Pipeline.

Generates camera-locked architectural walkthrough manifests from approved Scene IR
and Blender renders so AI video enhancement NEVER mutates building geometry or
floorplan proportions. When HIGGSFIELD_API_KEY is configured, supports submitting
jobs to the configured Higgsfield endpoint; otherwise operates cleanly in export-only mode.
"""

from __future__ import annotations

import argparse
import json
import os
import urllib.request
import urllib.error
from typing import Dict, List


SHOT_PRESETS: Dict[str, List[str]] = {
    "exterior_flyover": ["exterior_front", "side_elevation", "exterior_aerial"],
    "interior_walkthrough": ["living_room", "kitchen", "bedroom"],
    "landscape_presentation": ["landscape_closeup", "exterior_front"],
    "day_to_night": ["exterior_front"],
    "cinematic_showcase": [
        "exterior_front",
        "facade_closeup",
        "landscape_closeup",
        "living_room",
        "kitchen",
        "cutaway",
    ],
}


def build_higgsfield_manifest(ir: dict, render_dir: str, sequence: str = "cinematic_showcase") -> dict:
    shot_ids = SHOT_PRESETS.get(sequence, SHOT_PRESETS["cinematic_showcase"])
    cam_map = {c["id"]: c for c in ir.get("cameras", [])}
    shots = []
    for i, cid in enumerate(shot_ids):
        cam = cam_map.get(cid)
        if not cam:
            continue
        frame_path = os.path.join(render_dir, f"{cid}.png")
        shots.append({
            "index": i,
            "cameraId": cid,
            "label": cam.get("label", cid),
            "durationSec": 4.0 if sequence != "day_to_night" else 8.0,
            "motionLock": "strict_geometry_preserve",
            "prompt": (
                f"Photorealistic architectural visualization shot of {ir['metadata']['name']} ({cid}). "
                "STRICTLY preserve exact building geometry, window grid, roof profile, materials, and proportions. "
                "Smooth cinematic dolly motion, natural subtle leaf sway and water shimmer only."
            ),
            "negativePrompt": "warped walls, altered windows, extra floors, morphing geometry, cartoon foliage, text overlays",
            "cameraPose": {
                "position": cam["position"],
                "target": cam["target"],
                "focalLengthMm": cam.get("focalLengthMm", 28),
            },
            "referenceFrame": frame_path,
            "referenceExists": os.path.isfile(frame_path),
            "lightingTransition": "golden_to_night" if sequence == "day_to_night" else ir.get("lighting", {}).get("preset", "golden"),
        })

    return {
        "pipeline": "atelier-plan-higgsfield-v1",
        "project": ir["metadata"]["name"],
        "sequence": sequence,
        "geometryLocked": True,
        "apiConfigured": bool(os.environ.get("HIGGSFIELD_API_KEY")),
        "shotCount": len(shots),
        "totalDurationSec": sum(s["durationSec"] for s in shots),
        "shots": shots,
    }


def maybe_submit_job(manifest: dict) -> dict:
    api_key = os.environ.get("HIGGSFIELD_API_KEY", "").strip()
    endpoint = os.environ.get("HIGGSFIELD_API_ENDPOINT", "").strip()
    if not api_key or not endpoint:
        return {
            "submitted": False,
            "mode": "export-ready",
            "reason": "Set HIGGSFIELD_API_KEY and HIGGSFIELD_API_ENDPOINT in environment variables to submit live jobs.",
        }
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(manifest).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
            "User-Agent": "AtelierPlan/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            body = resp.read().decode("utf-8")
            return {"submitted": True, "status": resp.status, "response": body[:1000]}
    except urllib.error.URLError as exc:
        return {"submitted": False, "error": str(exc)}


def main():
    p = argparse.ArgumentParser(description="Atelier Plan Higgsfield Manifest Exporter")
    p.add_argument("--ir", required=True)
    p.add_argument("--renders", required=True)
    p.add_argument("--sequence", choices=list(SHOT_PRESETS.keys()), default="cinematic_showcase")
    p.add_argument("--out", required=True)
    p.add_argument("--submit", action="store_true")
    args = p.parse_args()

    with open(args.ir, "r", encoding="utf-8") as f:
        ir = json.load(f)
    manifest = build_higgsfield_manifest(ir, args.renders, args.sequence)
    if args.submit:
        manifest["submission"] = maybe_submit_job(manifest)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
