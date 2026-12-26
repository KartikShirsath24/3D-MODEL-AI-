import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Unified Cinematic Finish Shader:
 * - Screen-space Crepuscular God Rays radiating from projected sun direction
 * - Subtle horizontal Anamorphic Lens Flare streak on bright highlights
 * - Gentle screen-space edge Vignette & soft warm/cool filmic color grade
 */
const CINEMATIC_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uSunScreenPos: { value: new THREE.Vector2(0.75, 0.78) },
    uSunVisible: { value: 0.65 },
    uSunColor: { value: new THREE.Color(0xffd59e) },
    uGodRaysStrength: { value: 0.16 },
    uAnamorphicStrength: { value: 0.18 },
    uVignette: { value: 0.24 },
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
    uniform vec2 uSunScreenPos;
    uniform float uSunVisible;
    uniform vec3 uSunColor;
    uniform float uGodRaysStrength;
    uniform float uAnamorphicStrength;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 col = base.rgb;

      // 1. Lightweight screen-space Crepuscular God Rays (radial bright march)
      if (uSunVisible > 0.02 && uGodRaysStrength > 0.005) {
        vec2 delta = (uSunScreenPos - vUv) * (1.0 / 12.0) * 0.78;
        vec2 coord = vUv;
        float illum = 1.0;
        vec3 rays = vec3(0.0);
        for (int i = 0; i < 12; i++) {
          coord += delta;
          vec3 s = texture2D(tDiffuse, clamp(coord, 0.0, 1.0)).rgb;
          float lum = dot(s, vec3(0.299, 0.587, 0.114));
          rays += s * smoothstep(0.78, 1.25, lum) * illum * 0.11;
          illum *= 0.88;
        }
        col += rays * uSunColor * uGodRaysStrength * uSunVisible;
      }

      // 2. Subtle horizontal Anamorphic Lens Flare streak across bright speculars/lamps
      if (uAnamorphicStrength > 0.005) {
        vec3 streak = vec3(0.0);
        float wSum = 0.0;
        for (int i = -4; i <= 4; i++) {
          float fi = float(i);
          float w = exp(-abs(fi) * 0.42);
          vec2 off = vec2(fi * 0.011, 0.0);
          vec3 s = texture2D(tDiffuse, clamp(vUv + off, 0.0, 1.0)).rgb;
          float lum = dot(s, vec3(0.299, 0.587, 0.114));
          streak += s * smoothstep(0.92, 1.45, lum) * w;
          wSum += w;
        }
        // Iconic cool sapphire-amber architectural anamorphic tint
        col += (streak / wSum) * vec3(0.72, 0.86, 1.15) * uAnamorphicStrength;
      }

      // 3. Soft warm/cool filmic split-tone grade + gentle contrast S-curve
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = vec3(0.97, 0.99, 1.04);
      vec3 highlightTint = vec3(1.03, 1.00, 0.96);
      col *= mix(shadowTint, highlightTint, smoothstep(0.15, 0.85, luma));
      vec3 cClamped = clamp(col, 0.0, 1.0);
      vec3 cCurved = cClamped * cClamped * (3.0 - 2.0 * cClamped);
      col = max(col + (cCurved - cClamped) * 0.14, vec3(0.0));

      // 4. Micro-vignette framing the architectural composition
      vec2 vc = vUv - 0.5;
      float vig = 1.0 - dot(vc, vc) * uVignette * 2.0;
      col *= clamp(vig, 0.72, 1.0);

      gl_FragColor = vec4(col, base.a);
    }
  `,
};

export interface CinematicPipeline {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  cinematicPass: ShaderPass;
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
  camera: THREE.Camera,
  width: number,
  height: number
): CinematicPipeline {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
    0.26, // restrained architectural bloom
    0.45,
    0.94  // only true lamps, solar glints & fire embers bloom
  );
  composer.addPass(bloomPass);

  const cinematicPass = new ShaderPass(CINEMATIC_SHADER);
  composer.addPass(cinematicPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const resize = (w: number, h: number, pr: number) => {
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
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
    const visibility = isNight ? 0.0 : onScreen ? Math.min(1, Math.max(0, facing * 1.4)) : 0.0;
    cinematicPass.uniforms.uSunVisible.value = visibility;
    cinematicPass.uniforms.uGodRaysStrength.value = isNight ? 0.0 : 0.19;
    cinematicPass.uniforms.uAnamorphicStrength.value = isNight ? 0.24 : 0.15;
    bloomPass.strength = isNight ? 0.34 : 0.22;
  };

  return {
    composer,
    bloomPass,
    cinematicPass,
    resize,
    updateSun,
    render: () => composer.render(),
    dispose: () => {
      bloomPass.dispose();
      outputPass.dispose();
      composer.dispose();
    },
  };
}
