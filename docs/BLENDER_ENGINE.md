# Atelier Plan — Premium Blender Cycles Engine

This branch (`premium-3d-engine`) adds a canonical Architectural Scene IR (`schema/scene_ir.schema.json`), a full Blender 4.0+ `bpy` modeling/nature/PBR/Cycles engine (`blender/`), an independent QC inspector (`qc/inspector.py`), a geometry-locked Higgsfield video manifest exporter (`blender/higgsfield_pipeline.py`), and WebGL GLB synchronization inside the existing Atelier Plan UI (`Studio / Export`).

## Low-Memory Laptop & Workstation Workflows

### 1. Local Windows GPU Rendering (RTX / HIP / Metal)
```powershell
.\blender\run_local_windows.ps1 `
  -IrPath ".\blender\output\villa_ir.json" `
  -OutDir ".\blender\output\villa_pro" `
  -Tier "professional"
```
Official Blender 4.x builds automatically enable **GPU rendering (OPTIX/CUDA/HIP/METAL)** and **OpenImageDenoise (OIDN)**.

### 2. Cloud / Linux Headless Worker
```bash
./blender/run_render.sh blender/output/villa_ir.json blender/output/villa_pro professional
```

### 3. Render Modes
| Mode | Resolution | Samples | Max Bounces | Use Case |
| :--- | :---: | :---: | :---: | :--- |
| `preview` | 640×360 | 24 | 4 | Fast laptop & CI verification |
| `professional` | 1280×720 | 96 | 8 | Client review stills |
| `ultra` | 1920×1080 | 256 | 12 | Final commercial deliverables |

## Independent QC Loop
```bash
python3 qc/inspector.py --ir path/to/scene_ir.json --renders path/to/renders --out qc_report.json
```
Checks: footprint dimensions, unit preservation flag, wall/opening validity, room overlaps, PBR material coverage, botanical species diversity, **tree-vs-building/pool/driveway collisions**, Cycles + AgX settings, all 10 camera presets, and rendered PNG health.

## Higgsfield Video Manifest (Geometry-Locked)
```bash
python3 blender/higgsfield_pipeline.py \
  --ir blender/output/villa_ir.json \
  --renders blender/output/villa_v2 \
  --sequence cinematic_showcase \
  --out exports/higgsfield_manifest.json
```
Set `HIGGSFIELD_API_KEY` and `HIGGSFIELD_API_ENDPOINT` in your environment to enable live API submission.

## Known Environment Notes
- Ubuntu apt `blender` 4.0.2 omits **OpenImageDenoise (OIDN)** and `python3-numpy` (installed manually for glTF export). Official Blender 4.x builds on Windows/macOS/Linux include both natively.
- `ifcopenshell` is optional; IFC4 export hooks are ready in `blender/models/arch_builder.py` (`try_export_ifc`).
