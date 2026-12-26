import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import type { AntiAliasMode } from './quality';

/**
 * Luxury Real-Estate Showroom Finish Shader:
 * - Subtle edge-aware local contrast sharpening (crisp architectural mullions & trim)
 * - Screen-space Crepuscular God Rays radiating from projected sun direction
 * - Subtle horizontal Anamorphic Lens Flare streak on bright specular highlights
 * - Neutral-crisp showroom grade (clean whites, rich darks, subtle warm interior accents)
 * - Gentle framing micro-vignette
 */
const SHOWROOM_CINEMATIC_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uSunScreenPos: { value: new THREE.Vector2(0.75, 0.78) },
    uSunVisible: { value: 0.6 },
    uSunColor: { value: new THREE.Color(0xffe3bc) },
    uGodRaysStrength: { value: 0.14 },
    uAnamorphicStrength: { value: 0.11 },
    uVignette: { value: 0.14 },
    uSharpen: { value: 0.18 },
    uContrast: { value: 0.16 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform vec2 uSunScreenPos;
    uniform float uSunVisible;
    uniform vec3 uSunColor;
    uniform float uGodRaysStrength;
    uniform float uAnamorphicStrength;
    uniform float uVignette;
    uniform float uSharpen;
    uniform float uContrast;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 col = base.rgb;

      // 1. Subtle unsharp-mask clarity pass for ultra-crisp showroom architectural edges
      if (uSharpen > 0.005) {
        vec2 px = 1.0 / max(uResolution, vec2(1.0));
        vec3 blur =
          texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb +
          texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb +
          texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb +
          texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
        blur *= 0.25;
        vec3 detail = col - blur;
        // Clamp micro-halo so high-contrast mullions stay clean
        col += clamp(detail, vec3(-0.08), vec3(0.08)) * uSharpen;
      }

      // 2. Screen-space Crepuscular God Rays (restrained showroom clarity)
      if (uSunVisible > 0.02 && uGodRaysStrength > 0.005) {
        vec2 delta = (uSunScreenPos - vUv) * (1.0 / 12.0) * 0.72;
        vec2 coord = vUv;
        float illum = 1.0;
        vec3 rays = vec3(0.0);
        for (int i = 0; i < 12; i++) {
          coord += delta;
          vec3 s = texture2D(tDiffuse, clamp(coord, 0.0, 1.0)).rgb;
          float lum = dot(s, vec3(0.299, 0.587, 0.114));
          rays += s * smoothstep(0.84, 1.35, lum) * illum * 0.1;
          illum *= 0.88;
        }
        col += rays * uSunColor * uGodRaysStrength * uSunVisible;
      }

      // 3. Subtle horizontal Anamorphic Lens Flare across specular glints & recessed lamps
      if (uAnamorphicStrength > 0.005) {
        vec3 streak = vec3(0.0);
        float wSum = 0.0;
        for (int i = -4; i <= 4; i++) {
          float fi = float(i);
          float w = exp(-abs(fi) * 0.48);
          vec2 off = vec2(fi * 0.009, 0.0);
          vec3 s = texture2D(tDiffuse, clamp(vUv + off, 0.0, 1.0)).rgb;
          float lum = dot(s, vec3(0.299, 0.587, 0.114));
          streak += s * smoothstep(0.98, 1.55, lum) * w;
          wSum += w;
        }
        col += (streak / wSum) * vec3(0.82, 0.91, 1.08) * uAnamorphicStrength;
      }

      // 4. Ultra-crisp showroom tone grade (clean whites, subtle cool shadow separation)
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = vec3(0.98, 0.99, 1.025);
      vec3 highlightTint = vec3(1.015, 1.005, 0.985);
      col *= mix(shadowTint, highlightTint, smoothstep(0.18, 0.88, luma));
      vec3 cClamped = clamp(col, 0.0, 1.0);
      vec3 cCurved = cClamped * cClamped * (3.0 - 2.0 * cClamped);
      col = max(col + (cCurved - cClamped) * uContrast, vec3(0.0));

      // 5. Restrained architectural framing micro-vignette
      vec2 vc = vUv - 0.5;
      float vig = 1.0 - dot(vc, vc) * uVignette * 1.8;
      col *= clamp(vig, 0.8, 1.0);

      gl_FragColor = vec4(col, base.a);
    }
  `,
};

export interface CinematicPipeline {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  cinematicPass: ShaderPass;
  setQualityMode: (aaMode: AntiAliasMode, allowDof: boolean, dofEnabled: boolean) => void;
  setFocusDistance: (distance: number) => void;
  resize: (width: number, height: number, pixelRatio: number) => void;
  updateSun: (
    camera: THREE.Camera,
    sunWorldDir: THREE.Vector3,
    sunColor: THREE.Color,
    isNight: boolean
  ) => void;
  render: () => void;
  dispose: () => void;
}

const _projSun = new THREE.Vector3();
const _camDir = new THREE.Vector3();

export function createCinematicPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number
): CinematicPipeline {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bokehPass = new BokehPass(scene, camera, {
    focus: 24.0,
    aperture: 0.00018,
    maxblur: 0.0045,
  });
  bokehPass.enabled = false;
  composer.addPass(bokehPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
    0.19,
    0.42,
    0.96
  );
  composer.addPass(bloomPass);

  const cinematicPass = new ShaderPass(SHOWROOM_CINEMATIC_SHADER);
  composer.addPass(cinematicPass);

  const fxaaPass = new ShaderPass(FXAAShader);
  fxaaPass.enabled = false;
  composer.addPass(fxaaPass);

  const smaaPass = new SMAAPass();
  smaaPass.enabled = false;
  composer.addPass(smaaPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  let currentW = Math.max(1, width);
  let currentH = Math.max(1, height);
  let currentPr = 1;

  const syncResUniforms = (w: number, h: number, pr: number) => {
    currentW = Math.max(1, w);
    currentH = Math.max(1, h);
    currentPr = Math.max(0.5, pr);
    const rw = currentW * currentPr;
    const rh = currentH * currentPr;
    cinematicPass.uniforms.uResolution.value.set(rw, rh);
    fxaaPass.material.uniforms.resolution.value.set(1 / rw, 1 / rh);
  };

  const setQualityMode = (aaMode: AntiAliasMode, allowDof: boolean, dofEnabled: boolean) => {
    fxaaPass.enabled = aaMode === 'fxaa';
    smaaPass.enabled = aaMode === 'smaa';
    bokehPass.enabled = allowDof && dofEnabled;
    cinematicPass.uniforms.uSharpen.value = aaMode === 'smaa' ? 0.22 : aaMode === 'fxaa' ? 0.14 : 0.0;
  };

  const setFocusDistance = (distance: number) => {
    const u = bokehPass.uniforms as Record<string, { value: number }>;
    if (u.focus) {
      u.focus.value = THREE.MathUtils.clamp(distance, 2.0, 120.0);
    }
  };

  const resize = (w: number, h: number, pr: number) => {
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    smaaPass.setSize(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)));
    syncResUniforms(w, h, pr);
  };

  const updateSun = (
    cam: THREE.Camera,
    sunWorldDir: THREE.Vector3,
    sunColor: THREE.Color,
    isNight: boolean
  ) => {
    cam.getWorldDirection(_camDir);
    const facing = _camDir.dot(sunWorldDir);
    _projSun.copy(sunWorldDir).multiplyScalar(250).project(cam);
    const sx = _projSun.x * 0.5 + 0.5;
    const sy = _projSun.y * 0.5 + 0.5;
    cinematicPass.uniforms.uSunScreenPos.value.set(sx, sy);
    cinematicPass.uniforms.uSunColor.value.copy(sunColor);

    const onScreen = sx > -0.35 && sx < 1.35 && sy > -0.25 && sy < 1.35 && facing > 0.05;
    const visibility = isNight ? 0.0 : onScreen ? Math.min(1, Math.max(0, facing * 1.35)) : 0.0;
    cinematicPass.uniforms.uSunVisible.value = visibility;
    cinematicPass.uniforms.uGodRaysStrength.value = isNight ? 0.0 : 0.14;
    cinematicPass.uniforms.uAnamorphicStrength.value = isNight ? 0.2 : 0.1;
    bloomPass.strength = isNight ? 0.3 : 0.17;
  };

  syncResUniforms(width, height, 1);

  return {
    composer,
    bloomPass,
    cinematicPass,
    setQualityMode,
    setFocusDistance,
    resize,
    updateSun,
    render: () => composer.render(),
    dispose: () => {
      bokehPass.dispose?.();
      bloomPass.dispose();
      smaaPass.dispose?.();
      outputPass.dispose();
      composer.dispose();
    },
  };
}
