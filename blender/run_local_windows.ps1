param(
  [Parameter(Mandatory=$true)][string]$IrPath,
  [Parameter(Mandatory=$true)][string]$OutDir,
  [ValidateSet("preview","professional","ultra")][string]$Tier = "professional",
  [string]$Views = "",
  [string]$BlenderExe = "C:\Program Files\Blender Foundation\Blender 4.2\blender.exe"
)

if (-not (Test-Path $BlenderExe)) {
  $cmd = Get-Command blender -ErrorAction SilentlyContinue
  if ($cmd) { $BlenderExe = $cmd.Source }
  else {
    Write-Error "Blender executable not found at '$BlenderExe'. Install Blender 4.0+ or pass -BlenderExe."
    exit 2
  }
}

$argsList = @("--background", "--python", "blender/build_project.py", "--", "--ir", $IrPath, "--out", $OutDir, "--tier", $Tier, "--save-blend", "--export-glb")
if ($Views -ne "") {
  $argsList += @("--views", $Views)
}

Write-Host "[Atelier Plan] Starting local Windows Blender Cycles render ($Tier) -> $OutDir"
& $BlenderExe @argsList
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "[Atelier Plan] Running QC inspection..."
python qc/inspector.py --ir $IrPath --renders $OutDir --out (Join-Path $OutDir "qc_report.json")
