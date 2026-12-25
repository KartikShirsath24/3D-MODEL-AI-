#!/usr/bin/env bash
set -euo pipefail

IR_PATH="${1:?Usage: ./blender/run_render.sh <scene_ir.json> <output_dir> [preview|professional|ultra] [views]}"
OUT_DIR="${2:?Missing output directory}"
TIER="${3:-preview}"
VIEWS="${4:-}"

if ! command -v blender >/dev/null 2>&1; then
  echo "ERROR: Blender is not installed. Run on a cloud worker or use blender/run_local_windows.ps1." >&2
  exit 2
fi

ARGS=(--ir "$IR_PATH" --out "$OUT_DIR" --tier "$TIER" --save-blend --export-glb)
if [[ -n "$VIEWS" ]]; then
  ARGS+=(--views "$VIEWS")
fi

echo "[Atelier Plan] Running Blender Cycles ($TIER) -> $OUT_DIR"
blender --background --python blender/build_project.py -- "${ARGS[@]}"
echo "[Atelier Plan] Running independent QC inspection..."
python3 qc/inspector.py --ir "$IR_PATH" --renders "$OUT_DIR" --out "$OUT_DIR/qc_report.json"
