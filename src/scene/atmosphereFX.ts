import * as THREE from 'three';

/**
 * Real GLSL Sphere-Traced Signed Distance Field (SDF) Courtyard Sculpture:
 * Smooth-min (`smin`) twisted bronze infinity torus rising from a dark honed plinth
 * with analytical normals, soft SDF self-shadowing, and ambient occlusion.
 */
const SDF_VERT = `
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  void main() {
    vLocalPos = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SDF_FRAG = `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyColor;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  float smin(float a, float b, float k) {
    float h = max(k - abs(a - b), 0.0) / k;
    return min(a, b) - h * h * k * 0.25;
  }

  float sdTorus(vec3 p, vec2 t) {
    vec2 q = vec2(length(p.xz) - t.x, p.y);
    return length(q) - t.y;
  }

  float sdSphere(vec3 p, float r) {
    return length(p) - r;
  }

  mat2 rot(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c, -s, s, c);
  }

  // Smoothly fused architectural infinity ring + floating inner core
  float mapSDF(vec3 p) {
    vec3 q = p - vec3(0.0, 0.05, 0.0);
    q.xz *= rot(uTime * 0.28);
    q.yz *= rot(0.65);
    float ringA = sdTorus(q, vec2(0.42, 0.11));

    vec3 q2 = p - vec3(0.0, 0.05, 0.0);
    q2.xz *= rot(-uTime * 0.22 + 1.57);
    q2.xy *= rot(1.1);
    float ringB = sdTorus(q2, vec2(0.32, 0.085));

    float core = sdSphere(p - vec3(0.0, 0.05 + sin(uTime * 1.1) * 0.03, 0.0), 0.125);
    return smin(smin(ringA, ringB, 0.14), core, 0.12);
  }

  vec3 calcNormal(vec3 p) {
    vec2 e = vec2(0.0025, -0.0025);
    return normalize(
      e.xyy * mapSDF(p + e.xyy) +
      e.yyx * mapSDF(p + e.yyx) +
      e.yxy * mapSDF(p + e.yxy) +
      e.xxx * mapSDF(p + e.xxx)
    );
  }

  float calcAO(vec3 p, vec3 n) {
    float occ = 0.0;
    float sca = 1.0;
    for (int i = 0; i < 4; i++) {
      float h = 0.04 + 0.1 * float(i);
      float d = mapSDF(p + h * n);
      occ += (h - d) * sca;
      sca *= 0.68;
    }
    return clamp(1.0 - 2.4 * occ, 0.0, 1.0);
  }

  float softShadow(vec3 ro, vec3 rd) {
    float res = 1.0;
    float t = 0.04;
    for (int i = 0; i < 12; i++) {
      float h = mapSDF(ro + rd * t);
      res = min(res, 8.0 * h / t);
      t += clamp(h, 0.03, 0.18);
      if (res < 0.01 || t > 1.8) break;
    }
    return clamp(res, 0.08, 1.0);
  }

  void main() {
    // Transform camera ray into local sculpture cube space
    vec3 worldCam = cameraPosition;
    vec3 localCenter = vWorldPos - vLocalPos;
    vec3 ro = worldCam - localCenter;
    vec3 rd = normalize(vWorldPos - worldCam);

    float t = 0.0;
    float hit = -1.0;
    for (int i = 0; i < 36; i++) {
      vec3 p = ro + rd * t;
      float d = mapSDF(p);
      if (d < 0.004) { hit = t; break; }
      t += d;
      if (t > 4.2 || length(p) > 1.45) break;
    }
    if (hit < 0.0) discard;

    vec3 p = ro + rd * hit;
    vec3 n = calcNormal(p);
    vec3 l = normalize(uSunDir);
    vec3 v = -rd;
    vec3 h = normalize(l + v);

    float ao = calcAO(p, n);
    float sh = softShadow(p + n * 0.012, l);
    float diff = max(dot(n, l), 0.0) * sh;
    float spec = pow(max(dot(n, h), 0.0), 48.0) * sh;
    float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);

    vec3 bronze = vec3(0.76, 0.56, 0.32);
    vec3 col = bronze * (0.28 * ao * uSkyColor + 1.15 * diff * uSunColor);
    col += uSunColor * spec * 1.1;
    col += mix(uSkyColor, vec3(1.0, 0.86, 0.65), 0.5) * fres * 0.55;

    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Ray-marched warm rising pool vapor + low-lying drifting flow-map mist layer.
 */
const VAPOR_VERT = `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const VAPOR_FRAG = `
  uniform float uTime;
  uniform vec3 uMistColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  // Lightweight 4-slice ray-marched vapor integration across uv plane
  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float radialMask = smoothstep(1.0, 0.22, length(centered));

    float density = 0.0;
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      vec2 flow = vec2(uTime * 0.08 * (1.0 + fi * 0.15), -uTime * 0.05);
      vec2 sampleUv = vUv * (2.6 + fi * 0.9) + flow + vec2(fi * 1.7, -fi * 0.9);
      float n = noise2(sampleUv) * 0.65 + noise2(sampleUv * 2.1 + vec2(2.4)) * 0.35;
      density += smoothstep(0.42, 0.85, n) * (1.0 - fi * 0.18);
    }
    density *= 0.28 * radialMask;
    if (density < 0.005) discard;

    gl_FragColor = vec4(uMistColor, density * uOpacity);
  }
`;

export interface AtmosphereFXAssembly {
  group: THREE.Group;
  update: (params: {
    timeSec: number;
    sunDir: THREE.Vector3;
    sunColor: THREE.Color;
    skyHorizon: THREE.Color;
    isGoldenOrNight: boolean;
  }) => void;
  setDetailedFX: (enabled: boolean) => void;
  dispose: () => void;
}

export function buildAtmosphereFX(): AtmosphereFXAssembly {
  const group = new THREE.Group();
  group.name = 'atmosphere-sdf-and-vapor';

  // 1. SDF Sculptural Courtyard Art Piece on Honed Dark Plinth (West Courtyard Lawn)
  const sdfGroup = new THREE.Group();
  const plinthGeo = new THREE.BoxGeometry(0.95, 0.88, 0.95);
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x26292e,
    roughness: 0.48,
    metalness: 0.15,
  });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = 0.44;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  sdfGroup.add(plinth);

  const sdfVolGeo = new THREE.BoxGeometry(1.5, 1.5, 1.5);
  const sdfMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.5).normalize() },
      uSunColor: { value: new THREE.Color(0xfff0d0) },
      uSkyColor: { value: new THREE.Color(0xb8d4f0) },
    },
    vertexShader: SDF_VERT,
    fragmentShader: SDF_FRAG,
    transparent: false,
  });
  const sdfMesh = new THREE.Mesh(sdfVolGeo, sdfMat);
  sdfMesh.position.y = 1.6;
  sdfGroup.add(sdfMesh);
  sdfGroup.position.set(-9.2, 0.08, 3.2);
  group.add(sdfGroup);

  // 2. Ray-Marched Pool Vapor & Flow-Map Mist Layers
  const vaporGeo = new THREE.PlaneGeometry(10.6, 5.0);
  vaporGeo.rotateX(-Math.PI / 2);
  const vaporMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMistColor: { value: new THREE.Color(0xf2e7d8) },
      uOpacity: { value: 0.24 },
    },
    vertexShader: VAPOR_VERT,
    fragmentShader: VAPOR_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const poolVapor = new THREE.Mesh(vaporGeo, vaporMat);
  poolVapor.position.set(-0.5, 0.24, 10.0);
  poolVapor.renderOrder = 3;
  group.add(poolVapor);

  // Distant low-lying valley mist band drifting gently across the ridged terrain foothills
  const valleyMistGeo = new THREE.PlaneGeometry(240, 120);
  valleyMistGeo.rotateX(-Math.PI / 2);
  const valleyMistMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMistColor: { value: new THREE.Color(0xd5e4f0) },
      uOpacity: { value: 0.3 },
    },
    vertexShader: VAPOR_VERT,
    fragmentShader: VAPOR_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const valleyMist = new THREE.Mesh(valleyMistGeo, valleyMistMat);
  valleyMist.position.set(-15, 2.2, -98);
  group.add(valleyMist);

  const update: AtmosphereFXAssembly['update'] = (p) => {
    sdfMat.uniforms.uTime.value = p.timeSec;
    sdfMat.uniforms.uSunDir.value.copy(p.sunDir);
    sdfMat.uniforms.uSunColor.value.copy(p.sunColor);
    sdfMat.uniforms.uSkyColor.value.copy(p.skyHorizon);

    vaporMat.uniforms.uTime.value = p.timeSec;
    vaporMat.uniforms.uMistColor.value.copy(p.skyHorizon).lerp(new THREE.Color(0xfff5ea), 0.38);
    vaporMat.uniforms.uOpacity.value = p.isGoldenOrNight ? 0.32 : 0.16;

    valleyMistMat.uniforms.uTime.value = p.timeSec * 0.4;
    valleyMistMat.uniforms.uMistColor.value.copy(p.skyHorizon);
    valleyMistMat.uniforms.uOpacity.value = p.isGoldenOrNight ? 0.38 : 0.22;
  };

  return {
    group,
    update,
    setDetailedFX: (enabled) => {
      sdfMesh.visible = enabled;
      poolVapor.visible = enabled;
      valleyMist.visible = enabled;
    },
    dispose: () => {
      plinthGeo.dispose();
      plinthMat.dispose();
      sdfVolGeo.dispose();
      sdfMat.dispose();
      vaporGeo.dispose();
      vaporMat.dispose();
      valleyMistGeo.dispose();
      valleyMistMat.dispose();
    },
  };
}
