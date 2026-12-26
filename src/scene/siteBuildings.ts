import * as THREE from 'three';

export interface SiteBuildingFootprint {
  id: string;
  points: Array<[number, number]>; // [xM, zM] relative to pin (+X East, +Z South)
  heightM: number;
  levels?: number;
  kind?: string;
}

export interface SiteBuildingsLoadResult {
  loaded: boolean;
  count: number;
  error?: string;
}

interface BuildingEntry {
  group: THREE.Group;
  mesh: THREE.Mesh;
  centroidX: number;
  centroidZ: number;
  radiusM: number;
  points: Array<[number, number]>;
}

/**
 * Renders real-world neighboring 3D buildings (150 m radius) extruded from
 * OpenStreetMap footprints and heights in clean matte architectural massing.
 * Zero API key, zero AI quota, and automatic hero-footprint overlap clearing.
 */
export function createSiteBuildingsManager(scene: THREE.Scene) {
  const root = new THREE.Group();
  root.name = 'real-site-context-buildings';
  root.visible = false;
  scene.add(root);

  // Clean matte architectural study-model palette varied gently by building height
  const matLow = new THREE.MeshStandardMaterial({
    color: 0xece8e1,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.42,
  });
  const matMid = new THREE.MeshStandardMaterial({
    color: 0xdfdad1,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.4,
  });
  const matTall = new THREE.MeshStandardMaterial({
    color: 0xd2ccc2,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.44,
  });
  const edgeMat = new THREE.LineBasicMaterial({
    color: 0x8b847a,
    transparent: true,
    opacity: 0.24,
  });

  let entries: BuildingEntry[] = [];
  let lastKey = '';
  let requestId = 0;
  let allowShadows = true;
  let lastExclusion: {
    cx: number;
    cz: number;
    rotDeg: number;
    halfW: number;
    halfD: number;
  } = { cx: 0, cz: 0, rotDeg: 0, halfW: 8.5, halfD: 6.0 };

  function clearBuildings() {
    for (const e of entries) {
      e.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.LineSegments).isLineSegments) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
      root.remove(e.group);
    }
    entries = [];
  }

  function applyExclusion() {
    const rad = (lastExclusion.rotDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const pad = 1.4; // courtyard breathing clearance around hero house
    const hx = lastExclusion.halfW + pad;
    const hz = lastExclusion.halfD + pad;

    const overlapsHero = (px: number, pz: number): boolean => {
      const dx = px - lastExclusion.cx;
      const dz = pz - lastExclusion.cz;
      // Rotate world point into hero house local frame (matches building.root rotation.y = -rad)
      const lx = dx * cos + dz * sin;
      const lz = -dx * sin + dz * cos;
      return Math.abs(lx) <= hx && Math.abs(lz) <= hz;
    };

    for (const e of entries) {
      let hide = overlapsHero(e.centroidX, e.centroidZ);
      if (!hide) {
        // Also check vertices so a large neighbor wrapping under the hero house is cleared cleanly
        for (const [vx, vz] of e.points) {
          if (overlapsHero(vx, vz)) {
            hide = true;
            break;
          }
        }
      }
      e.group.visible = !hide;
    }
  }

  function buildMeshes(buildings: SiteBuildingFootprint[]) {
    clearBuildings();

    for (const b of buildings) {
      if (!Array.isArray(b.points) || b.points.length < 3) continue;

      const shape = new THREE.Shape();
      let sumX = 0;
      let sumZ = 0;
      for (let i = 0; i < b.points.length; i++) {
        const [xM, zM] = b.points[i];
        sumX += xM;
        sumZ += zM;
        // Map (xM East, zM South) -> shape (sx = xM, sy = -zM) so rotateX(-PI/2) restores (+X East, +Y Up, +Z South)
        if (i === 0) shape.moveTo(xM, -zM);
        else shape.lineTo(xM, -zM);
      }
      shape.closePath();

      let geo: THREE.ExtrudeGeometry;
      try {
        geo = new THREE.ExtrudeGeometry(shape, {
          depth: b.heightM,
          bevelEnabled: false,
          curveSegments: 1,
        });
        geo.rotateX(-Math.PI / 2);
        geo.computeVertexNormals();
      } catch {
        continue;
      }

      const mat = b.heightM <= 8 ? matLow : b.heightM <= 18 ? matMid : matTall;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = allowShadows;
      mesh.receiveShadow = true;
      // Slightly seat base below ground to avoid floating on slight edges
      mesh.position.y = -0.04;

      const bGroup = new THREE.Group();
      bGroup.add(mesh);

      // Subtle architectural maquette crease lines
      const edgeGeo = new THREE.EdgesGeometry(geo, 32);
      const edges = new THREE.LineSegments(edgeGeo, edgeMat);
      edges.position.y = -0.03;
      bGroup.add(edges);

      bGroup.matrixAutoUpdate = false;
      bGroup.updateMatrixWorld(true);
      root.add(bGroup);

      const cx = sumX / b.points.length;
      const cz = sumZ / b.points.length;
      let maxR = 0;
      for (const [vx, vz] of b.points) {
        maxR = Math.max(maxR, Math.hypot(vx - cx, vz - cz));
      }

      entries.push({
        group: bGroup,
        mesh,
        centroidX: cx,
        centroidZ: cz,
        radiusM: maxR,
        points: b.points,
      });
    }

    applyExclusion();
  }

  async function load(
    lat: number,
    lng: number,
    radius = 150
  ): Promise<SiteBuildingsLoadResult | null> {
    const key = `${lat.toFixed(4)}:${lng.toFixed(4)}:${radius}`;
    if (key === lastKey && entries.length > 0) {
      return { loaded: true, count: entries.length };
    }

    const thisReq = ++requestId;
    try {
      const res = await fetch(
        `/api/site-buildings?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}&radius=${radius}`
      );
      if (thisReq !== requestId) return null;

      if (!res.ok) {
        return {
          loaded: false,
          count: 0,
          error: 'Surrounding 3D buildings unavailable right now.',
        };
      }

      const data = (await res.json()) as { buildings?: SiteBuildingFootprint[] };
      if (thisReq !== requestId) return null;

      const list = Array.isArray(data?.buildings) ? data.buildings : [];
      buildMeshes(list);
      lastKey = key;
      return { loaded: true, count: list.length };
    } catch {
      if (thisReq !== requestId) return null;
      return {
        loaded: false,
        count: 0,
        error: 'Could not reach surrounding building data.',
      };
    }
  }

  return {
    group: root,
    load,
    setVisible(visible: boolean) {
      root.visible = visible;
    },
    setHeroExclusion(cx: number, cz: number, rotDeg: number, halfW: number, halfD: number) {
      lastExclusion = { cx, cz, rotDeg, halfW, halfD };
      if (entries.length > 0) {
        applyExclusion();
      }
    },
    setCastShadows(enabled: boolean) {
      allowShadows = enabled;
      for (const e of entries) {
        e.mesh.castShadow = enabled;
      }
    },
    dispose() {
      requestId++;
      clearBuildings();
      matLow.dispose();
      matMid.dispose();
      matTall.dispose();
      edgeMat.dispose();
      scene.remove(root);
    },
  };
}
