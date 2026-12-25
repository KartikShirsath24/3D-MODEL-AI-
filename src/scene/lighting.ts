import * as THREE from 'three';
import type { ArchitecturalMaterials } from './materials';
import type { BuildingModel } from './building';

export interface LightingRig {
  sunLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  skyDome: THREE.Mesh;
  update: (params: {
    azimuthDeg: number;
    elevationDeg: number;
    isNight: boolean;
    interiorLights: boolean;
    interiorDimmer: number;
    isSoftwareGl: boolean;
  }) => void;
  setTowerScale: (isTower: boolean) => void;
  dispose: () => void;
}

const _zenithDay = new THREE.Color(0x4f7eb3);
const _zenithGolden = new THREE.Color(0x3a4d78);
const _zenithNight = new THREE.Color(0x0c1322);

const _horizonDay = new THREE.Color(0xdbe6ef);
const _horizonGolden = new THREE.Color(0xe6a87c);
const _horizonDusk = new THREE.Color(0x705675);
const _horizonNight = new THREE.Color(0x162033);

const _sunDay = new THREE.Color(0xfff5e4);
const _sunGolden = new THREE.Color(0xffb56e);
const _sunMoon = new THREE.Color(0x8fa9d6);

const _zenith = new THREE.Color();
const _horizon = new THREE.Color();
const _sunCol = new THREE.Color();
const _groundBounce = new THREE.Color();
const _sunDir = new THREE.Vector3();

export function createLightingRig(
  scene: THREE.Scene,
  isSoftwareGl: boolean
): LightingRig {
  // Procedural vertical gradient + sun halo sky dome (generous radius beyond skyline ring)
  const skyGeo = new THREE.SphereGeometry(340, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x4f7eb3) },
      uHorizon: { value: new THREE.Color(0xdbe6ef) },
      uSunDir: { value: new THREE.Vector3(0.5, 0.5, 0.5).normalize() },
      uSunColor: { value: new THREE.Color(0xfff4dd) },
      uSunGlow: { value: 0.4 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunGlow;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.58));
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 16.0) * 0.28 * uSunGlow;
        col += uSunColor * pow(sunAmt, 240.0) * 0.9 * uSunGlow;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);

  // Subtle crisp horizon haze so high-rise towers & skyline stay sharp
  scene.fog = new THREE.FogExp2(0xdbe6ef, 0.0028);

  // Main Sun Key Directional Light (only shadow caster for clean performance)
  const sunLight = new THREE.DirectionalLight(0xfff3de, 2.6);
  sunLight.castShadow = !isSoftwareGl;
  const shadowRes = isSoftwareGl ? 1024 : 4096;
  sunLight.shadow.mapSize.set(shadowRes, shadowRes);
  let sunRadius = 42;
  const applyShadowBounds = (isTower: boolean) => {
    const d = isTower ? 54 : 28;
    sunRadius = isTower ? 88 : 42;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = isTower ? 220 : 110;
    sunLight.shadow.camera.updateProjectionMatrix();
    sunLight.position.copy(_sunDir).multiplyScalar(sunRadius);
  };
  sunLight.shadow.bias = -0.00028;
  sunLight.shadow.normalBias = 0.025;
  applyShadowBounds(false);
  scene.add(sunLight);

  // Subtle cool fill light from opposite side (no shadow)
  const fillLight = new THREE.DirectionalLight(0xb6cceb, 0.62);
  fillLight.position.set(-28, 24, -26);
  scene.add(fillLight);

  // Sky / Ground bounce Hemisphere Light
  const hemiLight = new THREE.HemisphereLight(0xdceaff, 0x625a4d, 0.72);
  scene.add(hemiLight);

  const setTowerScale = (isTower: boolean) => {
    applyShadowBounds(isTower);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.density = isTower ? 0.0024 : 0.0042;
    }
  };

  const update: LightingRig['update'] = ({
    azimuthDeg,
    elevationDeg,
    isNight,
  }) => {
    const az = THREE.MathUtils.degToRad(azimuthDeg);
    const el = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(elevationDeg, 4, 86));

    _sunDir.set(
      Math.cos(el) * Math.sin(az),
      Math.sin(el),
      Math.cos(el) * Math.cos(az)
    );
    sunLight.position.copy(_sunDir).multiplyScalar(sunRadius);

    const normEl = THREE.MathUtils.clamp((elevationDeg - 5) / 60, 0, 1);

    if (isNight) {
      // Clear architectural blue-hour night with moonlight key
      _zenith.copy(_zenithNight);
      _horizon.copy(_horizonNight);
      _sunCol.copy(_sunMoon);
      sunLight.intensity = 0.72;
      fillLight.intensity = 0.25;
      hemiLight.intensity = 0.28;
      _groundBounce.setHex(0x1f2228);
      skyMat.uniforms.uSunGlow.value = 0.18;
      scene.environmentIntensity = 0.28;
    } else if (elevationDeg < 14) {
      // Twilight / Dusk
      const t = THREE.MathUtils.clamp((elevationDeg - 4) / 10, 0, 1);
      _zenith.copy(_zenithNight).lerp(_zenithGolden, t * 0.85);
      _horizon.copy(_horizonDusk).lerp(_horizonGolden, t * 0.6);
      _sunCol.copy(_sunGolden);
      sunLight.intensity = THREE.MathUtils.lerp(0.65, 1.9, t);
      fillLight.intensity = THREE.MathUtils.lerp(0.28, 0.45, t);
      hemiLight.intensity = THREE.MathUtils.lerp(0.32, 0.54, t);
      _groundBounce.setHex(0x3b3532);
      skyMat.uniforms.uSunGlow.value = 0.85;
      scene.environmentIntensity = THREE.MathUtils.lerp(0.34, 0.62, t);
    } else if (elevationDeg < 30) {
      // Golden Hour / Morning
      const t = THREE.MathUtils.clamp((elevationDeg - 14) / 16, 0, 1);
      _zenith.copy(_zenithGolden).lerp(_zenithDay, t);
      _horizon.copy(_horizonGolden).lerp(_horizonDay, t);
      _sunCol.copy(_sunGolden).lerp(_sunDay, t * 0.75);
      sunLight.intensity = THREE.MathUtils.lerp(2.35, 2.85, t);
      fillLight.intensity = THREE.MathUtils.lerp(0.48, 0.62, t);
      hemiLight.intensity = THREE.MathUtils.lerp(0.6, 0.78, t);
      _groundBounce.setHex(0x63594a);
      skyMat.uniforms.uSunGlow.value = 0.9;
      scene.environmentIntensity = THREE.MathUtils.lerp(0.72, 0.95, t);
    } else {
      // Crisp Architectural Daylight
      _zenith.copy(_zenithDay);
      _horizon.copy(_horizonDay);
      _sunCol.copy(_sunDay);
      sunLight.intensity = THREE.MathUtils.lerp(2.85, 3.05, normEl);
      fillLight.intensity = 0.65;
      hemiLight.intensity = 0.82;
      _groundBounce.setHex(0x6c685e);
      skyMat.uniforms.uSunGlow.value = 0.65;
      scene.environmentIntensity = 1.0;
    }

    sunLight.color.copy(_sunCol);
    hemiLight.color.copy(_horizon).lerp(new THREE.Color(0xffffff), 0.25);
    hemiLight.groundColor.copy(_groundBounce);

    skyMat.uniforms.uZenith.value.copy(_zenith);
    skyMat.uniforms.uHorizon.value.copy(_horizon);
    skyMat.uniforms.uSunDir.value.copy(_sunDir);
    skyMat.uniforms.uSunColor.value.copy(_sunCol);

    scene.background = _horizon;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(_horizon);
    }
  };

  const dispose = () => {
    skyGeo.dispose();
    skyMat.dispose();
    scene.remove(skyDome, sunLight, fillLight, hemiLight);
  };

  return {
    sunLight,
    fillLight,
    hemiLight,
    skyDome,
    update,
    setTowerScale,
    dispose,
  };
}

export function applyInteriorLighting(
  building: BuildingModel,
  materials: ArchitecturalMaterials,
  enabled: boolean,
  dimmer: number
) {
  const mult = enabled ? THREE.MathUtils.clamp(dimmer, 0, 1.2) : 0;
  building.interiorPointLights.forEach((pl, i) => {
    const base = i === 1 || i === 2 ? 20 : 15;
    pl.intensity = base * mult;
    pl.visible = mult > 0.01;
  });
  building.poolLight.intensity = mult > 0.01 ? 8 * mult : 0;
  building.poolLight.visible = mult > 0.01;

  materials.emissiveWarm.emissiveIntensity = enabled ? 0.4 + 2.1 * mult : 0.05;
  materials.emissiveFire.emissiveIntensity = enabled ? 1.2 + 1.8 * mult : 0.9;
  materials.emissivePool.emissiveIntensity = enabled ? 0.35 + 1.6 * mult : 0.08;
}

/**
 * Generates an outdoor sky/horizon/ground bounce environment cubemap via PMREM
 * so glazing, water, bronze mullions, and Calacatta marble reflect authentic
 * daylight/golden-hour/dusk skies rather than an indoor studio box.
 */
export function createOutdoorEnvTexture(
  renderer: THREE.WebGLRenderer,
  mode: 'day' | 'golden' | 'night' = 'golden'
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const topCol = mode === 'night' ? 0x0b1224 : mode === 'golden' ? 0x3b588c : 0x4b82bd;
  const horCol = mode === 'night' ? 0x1b273d : mode === 'golden' ? 0xf0b284 : 0xdde9f2;
  const gndCol = mode === 'night' ? 0x14171c : mode === 'golden' ? 0x5c5244 : 0x626658;
  const sunCol = mode === 'night' ? 0x9cb4db : mode === 'golden' ? 0xffd092 : 0xfff8ea;

  const skySphere = new THREE.Mesh(
    new THREE.SphereGeometry(24, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uTop: { value: new THREE.Color(topCol) },
        uHor: { value: new THREE.Color(horCol) },
        uGnd: { value: new THREE.Color(gndCol) },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uHor;
        uniform vec3 uGnd;
        varying vec3 vPos;
        void main() {
          float y = normalize(vPos).y;
          vec3 col = y >= 0.0
            ? mix(uHor, uTop, pow(y, 0.55))
            : mix(uHor * 0.72, uGnd, clamp(-y * 2.2, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  envScene.add(skySphere);

  // Bright solar reflection disc for crisp specular glints on glass & water
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(mode === 'golden' ? 2.6 : 1.8, 24),
    new THREE.MeshBasicMaterial({ color: sunCol })
  );
  sunDisc.position.set(mode === 'golden' ? -14 : 10, mode === 'golden' ? 6.5 : 14, mode === 'golden' ? -10 : 8);
  sunDisc.lookAt(0, 0, 0);
  envScene.add(sunDisc);

  const rt = pmrem.fromScene(envScene, 0.035);
  skySphere.geometry.dispose();
  (skySphere.material as THREE.Material).dispose();
  sunDisc.geometry.dispose();
  (sunDisc.material as THREE.Material).dispose();
  pmrem.dispose();
  return rt.texture;
}

