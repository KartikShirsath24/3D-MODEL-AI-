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
  bakeEnvironment: (renderer: THREE.WebGLRenderer, force?: boolean) => THREE.Texture;
  setTowerScale: (isTower: boolean) => void;
  applyShadowQuality: (size: number, enabled: boolean) => void;
  setCloudOctaves: (octaves: number) => void;
  setTime: (timeSec: number) => void;
  getAtmosphereState: () => {
    sunDir: THREE.Vector3;
    sunColor: THREE.Color;
    skyHorizon: THREE.Color;
    skyZenith: THREE.Color;
    isNight: boolean;
    isGoldenOrNight: boolean;
  };
  dispose: () => void;
}

const _zenithDay = new THREE.Color(0x3a6fa8);
const _zenithGolden = new THREE.Color(0x2d416e);
const _zenithNight = new THREE.Color(0x091120);

const _horizonDay = new THREE.Color(0xd5e4f0);
const _horizonGolden = new THREE.Color(0xeba168);
const _horizonDusk = new THREE.Color(0x6e4f6e);
const _horizonNight = new THREE.Color(0x142038);

const _sunDay = new THREE.Color(0xfff4df);
const _sunGolden = new THREE.Color(0xffab5e);
const _sunMoon = new THREE.Color(0x90addb);

const _zenith = new THREE.Color();
const _horizon = new THREE.Color();
const _sunCol = new THREE.Color();
const _groundBounce = new THREE.Color();
const _sunDir = new THREE.Vector3(0.5, 0.55, 0.6).normalize();

const SKY_VERT = `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Physical gradient + horizon Mie glow + crisp solar disc + soft wispy cirrus cloud deck
const SKY_FRAG = `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunGlow;
  uniform float uCloudStrength;
  uniform float uCloudOctaves;
  uniform float uTime;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm2(vec2 p) {
    return noise2(p) * 0.667 + noise2(p * 2.04) * 0.333;
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      v += amp * noise2(p);
      p *= 2.04;
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldPos);
    if (dir.y < 0.0) {
      float g = clamp(-dir.y * 2.5, 0.0, 1.0);
      gl_FragColor = vec4(mix(uHorizon, uGround, g), 1.0);
      return;
    }

    float h = clamp(dir.y, 0.0, 1.0);
    vec3 col = mix(uHorizon, uZenith, pow(h, 0.54));

    // Soft atmospheric horizon scattering haze
    float haze = pow(1.0 - h, 4.5);
    col = mix(col, mix(uHorizon, uSunColor, 0.22 * uSunGlow), haze * 0.42);

    // Volumetric layered cumulus / cirrus clouds with Mie silver-lining & self-shadowing
    if (uCloudOctaves > 0.5 && uCloudStrength > 0.01 && dir.y > 0.03) {
      vec3 normSun = normalize(uSunDir);
      float sunAmtC = max(dot(dir, normSun), 0.0);
      vec2 wind = vec2(uTime * 0.008, -uTime * 0.004);
      vec2 uv = dir.xz / (dir.y + 0.20) * 0.88 + vec2(0.42, -0.18) + wind;
      float horizonFade = smoothstep(0.03, 0.26, dir.y);

      if (uCloudOctaves >= 3.5) {
        // Multi-layer volumetric ray-marched cloud deck (Beer-powder + directional shadow sample)
        vec2 sunStep = normSun.xz * 0.055;
        float accum = 0.0;
        float transmittance = 1.0;
        vec3 cloudAccum = vec3(0.0);
        vec3 baseShadow = mix(uHorizon, uZenith, 0.35) * 0.62;
        vec3 baseLit = mix(vec3(0.98, 0.98, 1.0), uSunColor * 1.18, 0.42 * uSunGlow);
        float miePhase = 0.55 + pow(sunAmtC, 6.0) * 0.85 * uSunGlow;

        for (int i = 0; i < 4; i++) {
          float layer = float(i);
          float hScale = 1.0 + layer * 0.24;
          vec2 p = uv * hScale + vec2(layer * 0.73, -layer * 0.41);
          float d1 = fbm(p * 1.38);
          float d2 = fbm(p * 2.95 + vec2(2.3, -1.7));
          float density = smoothstep(0.44, 0.84, d1 * 0.72 + d2 * 0.28) * (1.0 - layer * 0.14);
          if (density > 0.005) {
            // Directional light march toward sun for volumetric self-shadowing
            float shadowDens = fbm((p + sunStep) * 1.38);
            float lightEnergy = exp(-max(0.0, shadowDens - 0.38) * 2.4) * (1.0 - exp(-density * 3.0));
            vec3 cCol = mix(baseShadow, baseLit * miePhase, clamp(lightEnergy * 1.35 + layer * 0.16, 0.0, 1.0));
            float stepAlpha = density * 0.42;
            cloudAccum += cCol * stepAlpha * transmittance;
            transmittance *= (1.0 - stepAlpha);
            accum += stepAlpha;
            if (transmittance < 0.06) break;
          }
        }
        float alpha = clamp((1.0 - transmittance) * horizonFade * uCloudStrength * 1.15, 0.0, 1.0);
        vec3 finalCloud = accum > 0.001 ? cloudAccum / max(1.0 - transmittance, 0.001) : baseLit;
        col = mix(col, finalCloud, alpha);
      } else {
        float cloud = smoothstep(0.46, 0.82, fbm2(uv * 1.55));
        vec3 cloudBase = mix(uHorizon, vec3(0.98, 0.98, 1.0), 0.72);
        vec3 cloudLit = mix(cloudBase, uSunColor * 1.08, pow(sunAmtC, 4.0) * 0.45 * uSunGlow);
        col = mix(col, cloudLit, cloud * horizonFade * uCloudStrength);
      }
    }

    // Mie forward scatter halo + tight solar disc
    float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
    col += uSunColor * pow(sunAmt, 12.0) * 0.26 * uSunGlow;
    col += uSunColor * pow(sunAmt, 180.0) * 0.85 * uSunGlow;
    col += uSunColor * smoothstep(0.9991, 0.9997, sunAmt) * 2.2 * uSunGlow;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createLightingRig(
  scene: THREE.Scene,
  isSoftwareGl: boolean
): LightingRig {
  const skyGeo = new THREE.SphereGeometry(340, 40, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: _zenithDay.clone() },
      uHorizon: { value: _horizonDay.clone() },
      uGround: { value: new THREE.Color(0x4b5142) },
      uSunDir: { value: _sunDir.clone() },
      uSunColor: { value: _sunDay.clone() },
      uSunGlow: { value: 0.72 },
      uCloudStrength: { value: 0.56 },
      uCloudOctaves: { value: isSoftwareGl ? 0.0 : 2.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);

  // Subtle crisp aerial perspective matching daylight/golden/night horizon
  scene.fog = new THREE.FogExp2(0xd5e4f0, 0.0028);

  // Primary Sun Key Directional Light (2K shadows: crisp mullions/rafters at 4x lower GPU cost than 4K)
  const sunLight = new THREE.DirectionalLight(0xfff4df, 3.35);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(isSoftwareGl ? 1024 : 2048, isSoftwareGl ? 1024 : 2048);
  let sunRadius = 40;
  const applyShadowBounds = (isTower: boolean) => {
    const d = isTower ? 50 : 22;
    sunRadius = isTower ? 92 : 42;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = isTower ? 220 : 105;
    sunLight.shadow.camera.updateProjectionMatrix();
    sunLight.position.copy(_sunDir).multiplyScalar(sunRadius);
  };
  // Tight contact bias so columns, furniture legs, railings & basalt plinths stay grounded
  sunLight.shadow.bias = -0.00026;
  sunLight.shadow.normalBias = 0.02;
  sunLight.shadow.radius = 2.6;
  applyShadowBounds(false);
  scene.add(sunLight);

  // Restrained cool opposite bounce light preserving deep architectural shadow contrast
  const fillLight = new THREE.DirectionalLight(0x9fbce4, 0.34);
  fillLight.position.set(-28, 22, -26);
  scene.add(fillLight);

  // Sky / warm-lawn bounce Hemisphere Light (balanced low enough to keep crisp shadow depth)
  const hemiLight = new THREE.HemisphereLight(0xd4e6fa, 0x5c5749, 0.52);
  scene.add(hemiLight);

  // Procedural sky environment baking cache (reuses one PMREMGenerator to prevent shader stalls)
  let currentEnvTex: THREE.Texture | null = null;
  let lastEnvKey = '';
  let cachedPmrem: THREE.PMREMGenerator | null = null;

  const bakeEnvironment = (renderer: THREE.WebGLRenderer, force = false): THREE.Texture => {
    const key = [
      Math.round(_sunDir.x * 3),
      Math.round(_sunDir.y * 4),
      Math.round(_sunDir.z * 3),
      skyMat.uniforms.uZenith.value.getHex(),
      skyMat.uniforms.uHorizon.value.getHex(),
    ].join(':');
    if (!force && currentEnvTex && key === lastEnvKey) {
      return currentEnvTex;
    }

    if (!cachedPmrem) {
      cachedPmrem = new THREE.PMREMGenerator(renderer);
      cachedPmrem.compileEquirectangularShader();
    }
    const envScene = new THREE.Scene();
    const envDome = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 14), skyMat);
    envScene.add(envDome);

    // Subtle sunlit ground ring so bottom glass & chrome reflections feel grounded
    const gDisk = new THREE.Mesh(
      new THREE.CircleGeometry(18, 20),
      new THREE.MeshBasicMaterial({ color: skyMat.uniforms.uGround.value })
    );
    gDisk.rotation.x = -Math.PI / 2;
    gDisk.position.y = -2.2;
    envScene.add(gDisk);

    const rt = cachedPmrem.fromScene(envScene, 0.015);
    envDome.geometry.dispose();
    gDisk.geometry.dispose();
    (gDisk.material as THREE.Material).dispose();

    if (currentEnvTex) currentEnvTex.dispose();
    currentEnvTex = rt.texture;
    lastEnvKey = key;
    scene.environment = currentEnvTex;
    return currentEnvTex;
  };

  const setTowerScale = (isTower: boolean) => {
    applyShadowBounds(isTower);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.density = isTower ? 0.0021 : 0.0034;
    }
  };

  const applyShadowQuality = (size: number, enabled: boolean) => {
    sunLight.castShadow = enabled;
    const clamped = Math.max(512, Math.min(2048, size));
    if (sunLight.shadow.mapSize.x !== clamped || sunLight.shadow.mapSize.y !== clamped) {
      sunLight.shadow.mapSize.set(clamped, clamped);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }
  };

  const setCloudOctaves = (octaves: number) => {
    skyMat.uniforms.uCloudOctaves.value = octaves;
  };

  let lastIsNight = false;
  let lastIsGoldenOrNight = false;

  const setTime = (timeSec: number) => {
    skyMat.uniforms.uTime.value = timeSec;
  };

  const getAtmosphereState = () => ({
    sunDir: _sunDir,
    sunColor: _sunCol,
    skyHorizon: _horizon,
    skyZenith: _zenith,
    isNight: lastIsNight,
    isGoldenOrNight: lastIsGoldenOrNight,
  });

  const update: LightingRig['update'] = ({ azimuthDeg, elevationDeg, isNight }) => {
    lastIsNight = isNight;
    lastIsGoldenOrNight = isNight || elevationDeg < 26;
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
      _zenith.copy(_zenithNight);
      _horizon.copy(_horizonNight);
      _sunCol.copy(_sunMoon);
      sunLight.intensity = 0.62;
      fillLight.intensity = 0.16;
      hemiLight.intensity = 0.22;
      _groundBounce.setHex(0x161b22);
      skyMat.uniforms.uSunGlow.value = 0.16;
      skyMat.uniforms.uCloudStrength.value = 0.18;
      scene.environmentIntensity = 0.34;
    } else if (elevationDeg < 14) {
      // Dramatic warm sunset / dusk blue-hour transition
      const t = THREE.MathUtils.clamp((elevationDeg - 4) / 10, 0, 1);
      _zenith.copy(_zenithNight).lerp(_zenithGolden, t * 0.9);
      _horizon.copy(_horizonDusk).lerp(_horizonGolden, t * 0.72);
      _sunCol.copy(_sunGolden);
      sunLight.intensity = THREE.MathUtils.lerp(0.85, 2.55, t);
      fillLight.intensity = THREE.MathUtils.lerp(0.18, 0.28, t);
      hemiLight.intensity = THREE.MathUtils.lerp(0.24, 0.42, t);
      _groundBounce.setHex(0x3a2e28);
      skyMat.uniforms.uSunGlow.value = 1.05;
      skyMat.uniforms.uCloudStrength.value = 0.68;
      scene.environmentIntensity = THREE.MathUtils.lerp(0.45, 0.85, t);
    } else if (elevationDeg < 30) {
      // Golden Hour / Morning
      const t = THREE.MathUtils.clamp((elevationDeg - 14) / 16, 0, 1);
      _zenith.copy(_zenithGolden).lerp(_zenithDay, t);
      _horizon.copy(_horizonGolden).lerp(_horizonDay, t);
      _sunCol.copy(_sunGolden).lerp(_sunDay, t * 0.78);
      sunLight.intensity = THREE.MathUtils.lerp(2.75, 3.35, t);
      fillLight.intensity = THREE.MathUtils.lerp(0.28, 0.36, t);
      hemiLight.intensity = THREE.MathUtils.lerp(0.44, 0.54, t);
      _groundBounce.setHex(0x5d5648);
      skyMat.uniforms.uSunGlow.value = 0.92;
      skyMat.uniforms.uCloudStrength.value = 0.6;
      scene.environmentIntensity = THREE.MathUtils.lerp(0.88, 1.08, t);
    } else {
      // Crisp sunlit architectural daylight
      _zenith.copy(_zenithDay);
      _horizon.copy(_horizonDay);
      _sunCol.copy(_sunDay);
      sunLight.intensity = THREE.MathUtils.lerp(3.25, 3.55, normEl);
      fillLight.intensity = 0.35;
      hemiLight.intensity = 0.52;
      _groundBounce.setHex(0x5c584c);
      skyMat.uniforms.uSunGlow.value = 0.72;
      skyMat.uniforms.uCloudStrength.value = 0.56;
      scene.environmentIntensity = 1.08;
    }

    sunLight.color.copy(_sunCol);
    hemiLight.color.copy(_horizon).lerp(new THREE.Color(0xffffff), 0.18);
    hemiLight.groundColor.copy(_groundBounce);

    skyMat.uniforms.uZenith.value.copy(_zenith);
    skyMat.uniforms.uHorizon.value.copy(_horizon);
    skyMat.uniforms.uGround.value.copy(_groundBounce);
    skyMat.uniforms.uSunDir.value.copy(_sunDir);
    skyMat.uniforms.uSunColor.value.copy(_sunCol);

    scene.background = _horizon;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(_horizon);
    }
  };

  const dispose = () => {
    if (currentEnvTex) currentEnvTex.dispose();
    if (cachedPmrem) {
      cachedPmrem.dispose();
      cachedPmrem = null;
    }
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
    bakeEnvironment,
    setTowerScale,
    applyShadowQuality,
    setCloudOctaves,
    setTime,
    getAtmosphereState,
    dispose,
  };
}

export function applyInteriorLighting(
  building: BuildingModel,
  materials: ArchitecturalMaterials,
  enabled: boolean,
  dimmer: number,
  maxHeroPointLights = 8
) {
  const mult = enabled ? THREE.MathUtils.clamp(dimmer, 0, 1.35) : 0;
  // Prioritize hero living/dining/kitchen/primary lights (indices 0,1,2,5,3,4,6,7,8)
  const priorityOrder = [1, 2, 0, 5, 3, 4, 6, 7, 8];
  const activeIndices = new Set<number>();
  if (mult > 0.01 && maxHeroPointLights > 0) {
    for (const idx of priorityOrder) {
      if (idx < building.interiorPointLights.length && activeIndices.size < maxHeroPointLights) {
        activeIndices.add(idx);
      }
    }
    // Also allow any extra lights on blueprint builds up to maxHeroPointLights
    for (let i = 0; i < building.interiorPointLights.length && activeIndices.size < maxHeroPointLights; i++) {
      activeIndices.add(i);
    }
  }

  building.interiorPointLights.forEach((pl, i) => {
    const isActive = activeIndices.has(i);
    const base = i === 1 || i === 2 ? 22 : 17;
    pl.intensity = isActive ? base * mult : 0;
    pl.visible = isActive;
  });
  const poolActive = mult > 0.01 && maxHeroPointLights >= 2;
  building.poolLight.intensity = poolActive ? 9.5 * mult : 0;
  building.poolLight.visible = poolActive;

  // Keep warm emissive lamps glowing richly across every quality tier
  materials.emissiveWarm.emissiveIntensity = enabled ? 0.65 + 2.45 * mult : 0.06;
  materials.emissiveFire.emissiveIntensity = enabled ? 1.4 + 1.9 * mult : 0.9;
  materials.emissivePool.emissiveIntensity = enabled ? 0.55 + 1.85 * mult : 0.08;
}
