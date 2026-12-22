import * as THREE from 'three';

export type RealGroundLayer = 'satellite' | 'streets';

export interface SiteGroundLoadResult {
  loaded: boolean;
  attribution: string;
  sourceLayer: 'satellite' | 'sentinel' | 'streets';
  error?: string;
}

const TILE_PX = 256;
const GRID_N = 3; // 3x3 mosaic (~250-350 m across at z=17 depending on latitude)
const CANVAS_PX = TILE_PX * GRID_N;

const ATTRIBUTION: Record<'satellite' | 'sentinel' | 'streets', string> = {
  satellite: 'Imagery © Esri, Maxar, Earthstar Geographics',
  sentinel: 'Sentinel-2 cloudless by EOX (CC BY 4.0)',
  streets: '© OpenStreetMap contributors',
};

function latLngToTileFloat(lat: number, lng: number, z: number) {
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const normLng = ((((lng + 180) % 360) + 360) % 360) - 180;
  const latRad = (clampedLat * Math.PI) / 180;
  const n = Math.pow(2, z);
  const xTile = ((normLng + 180) / 360) * n;
  const yTile =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const metersPerPixel = (156543.03392 * Math.cos(latRad)) / n;
  const metersPerTile = metersPerPixel * TILE_PX;
  return { xTile, yTile, metersPerTile, n };
}

function loadTileImage(
  layer: 'satellite' | 'sentinel' | 'streets',
  z: number,
  x: number,
  y: number
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    let settled = false;
    const finish = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(null), 7000);
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = `/api/site-tile?layer=${layer}&z=${z}&x=${x}&y=${y}`;
  });
}

async function buildMosaicCanvas(
  lat: number,
  lng: number,
  layer: 'satellite' | 'sentinel' | 'streets',
  z: number
): Promise<{
  canvas: HTMLCanvasElement;
  successCount: number;
  centerOk: boolean;
  planeSize: number;
  offsetX: number;
  offsetZ: number;
}> {
  const { xTile, yTile, metersPerTile, n } = latLngToTileFloat(lat, lng, z);
  const centerX = Math.floor(xTile);
  const centerY = Math.floor(yTile);
  const fx = xTile - centerX; // 0..1 within center tile (west -> east)
  const fy = yTile - centerY; // 0..1 within center tile (north -> south)

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_PX;
  canvas.height = CANVAS_PX;
  const ctx = canvas.getContext('2d')!;

  // Base tone prevents harsh gaps if an edge tile drops
  ctx.fillStyle = layer === 'streets' ? '#dbd8d0' : '#434b42';
  ctx.fillRect(0, 0, CANVAS_PX, CANVAS_PX);

  const jobs: Array<Promise<{ dx: number; dy: number; img: HTMLImageElement | null }>> = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = ((centerX + dx) % n + n) % n;
      const ty = Math.max(0, Math.min(n - 1, centerY + dy));
      jobs.push(loadTileImage(layer, z, tx, ty).then((img) => ({ dx, dy, img })));
    }
  }

  const tiles = await Promise.all(jobs);
  let successCount = 0;
  let centerOk = false;

  for (const t of tiles) {
    if (!t.img) continue;
    successCount++;
    if (t.dx === 0 && t.dy === 0) centerOk = true;
    const drawX = (t.dx + 1) * TILE_PX;
    const drawY = (t.dy + 1) * TILE_PX;
    ctx.drawImage(t.img, drawX, drawY, TILE_PX, TILE_PX);
  }

  // Soft radial edge feather so the 3x3 real-world parcel melts into the horizon fog
  ctx.globalCompositeOperation = 'destination-in';
  const cx = CANVAS_PX / 2;
  const cy = CANVAS_PX / 2;
  const grad = ctx.createRadialGradient(cx, cy, CANVAS_PX * 0.34, cx, cy, CANVAS_PX * 0.495);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.88)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_PX, CANVAS_PX);
  ctx.globalCompositeOperation = 'source-over';

  const planeSize = metersPerTile * GRID_N;
  // Sub-tile shift so exact (lat, lng) rests at world origin (0, 0) beneath the house
  const offsetX = (0.5 - fx) * metersPerTile;
  const offsetZ = (0.5 - fy) * metersPerTile;

  return { canvas, successCount, centerOk, planeSize, offsetX, offsetZ };
}

export function createSiteGroundManager(scene: THREE.Scene) {
  const group = new THREE.Group();
  group.name = 'real-site-ground';
  group.visible = false;
  scene.add(group);

  // Broad horizon ground apron underneath the feathered satellite mosaic so no void shows at low angles
  const apronGeo = new THREE.CircleGeometry(185, 64);
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x4b5349,
    roughness: 1.0,
    metalness: 0.0,
  });
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.rotation.x = -Math.PI / 2;
  apronMesh.position.y = -0.14;
  apronMesh.receiveShadow = true;
  group.add(apronMesh);

  let mosaicMesh: THREE.Mesh | null = null;
  let currentTex: THREE.CanvasTexture | null = null;
  let currentGeo: THREE.PlaneGeometry | null = null;
  let currentMat: THREE.MeshStandardMaterial | null = null;
  let lastKey = '';
  let lastAttribution = '';
  let requestId = 0;

  function clearMosaic() {
    if (mosaicMesh) {
      group.remove(mosaicMesh);
      mosaicMesh = null;
    }
    currentGeo?.dispose();
    currentMat?.dispose();
    currentTex?.dispose();
    currentGeo = null;
    currentMat = null;
    currentTex = null;
  }

  async function load(
    lat: number,
    lng: number,
    mode: RealGroundLayer,
    maxAniso: number
  ): Promise<SiteGroundLoadResult | null> {
    const key = `${mode}:${lat.toFixed(5)}:${lng.toFixed(5)}`;
    if (key === lastKey && mosaicMesh) {
      group.visible = true;
      return {
        loaded: true,
        attribution: lastAttribution,
        sourceLayer: lastAttribution.includes('OpenStreetMap')
          ? 'streets'
          : lastAttribution.includes('Sentinel-2')
            ? 'sentinel'
            : 'satellite',
      };
    }

    const thisReq = ++requestId;
    apronMat.color.setHex(mode === 'streets' ? 0xd2cec6 : 0x4b5349);

    let sourceLayer: 'satellite' | 'sentinel' | 'streets' =
      mode === 'streets' ? 'streets' : 'satellite';
    let mosaic = await buildMosaicCanvas(lat, lng, sourceLayer, 17);

    // Graceful fallback to Sentinel-2 cloudless (z=14, CC BY 4.0) if Esri satellite fails
    if (mode === 'satellite' && (!mosaic.centerOk || mosaic.successCount < 4)) {
      const fallback = await buildMosaicCanvas(lat, lng, 'sentinel', 14);
      if (fallback.successCount > mosaic.successCount) {
        mosaic = fallback;
        sourceLayer = 'sentinel';
      }
    }

    // Drop stale response if another coordinate or mode superseded this load
    if (thisReq !== requestId) {
      return null;
    }

    if (mosaic.successCount === 0) {
      return {
        loaded: false,
        attribution: ATTRIBUTION[sourceLayer],
        sourceLayer,
        error: 'Real-world imagery tiles could not be loaded right now.',
      };
    }

    clearMosaic();

    const tex = new THREE.CanvasTexture(mosaic.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
    tex.needsUpdate = true;

    const geo = new THREE.PlaneGeometry(mosaic.planeSize, mosaic.planeSize);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      roughness: 0.94,
      metalness: 0.0,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(mosaic.offsetX, -0.055, mosaic.offsetZ);
    mesh.receiveShadow = true;
    mesh.renderOrder = 0;

    group.add(mesh);
    mosaicMesh = mesh;
    currentTex = tex;
    currentGeo = geo;
    currentMat = mat;
    lastKey = key;
    lastAttribution = ATTRIBUTION[sourceLayer];
    group.visible = true;

    return {
      loaded: true,
      attribution: lastAttribution,
      sourceLayer,
    };
  }

  return {
    group,
    load,
    setVisible(visible: boolean) {
      group.visible = visible;
    },
    getAttribution() {
      return lastAttribution;
    },
    dispose() {
      requestId++;
      clearMosaic();
      apronGeo.dispose();
      apronMat.dispose();
      scene.remove(group);
    },
  };
}
