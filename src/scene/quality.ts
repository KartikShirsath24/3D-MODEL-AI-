export type QualityPreference = 'auto' | 'performance' | 'balanced' | 'high';
export type QualityTier = 'performance' | 'balanced' | 'high';

export interface QualityProfile {
  tier: QualityTier;
  maxDprIdle: number;
  maxDprDrag: number;
  antialias: boolean;
  shadowEnabled: boolean;
  shadowMapSize: number;
  heroTreeShadows: boolean;
  neighborTreeShadows: boolean;
  maxHeroPointLights: number;
  streetPointLights: boolean;
  cloudOctaves: number;
  usePhysicalFinish: boolean;
  texScale: number;
  foliageDensity: number;
  grassDensity: number;
}

export const QUALITY_STORAGE_KEY = 'atelier_quality_pref_v1';

export function loadQualityPreference(): QualityPreference {
  try {
    const raw = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'auto' || raw === 'performance' || raw === 'balanced' || raw === 'high') {
      return raw;
    }
  } catch {
    // Ignore storage access errors in private/restricted browsers.
  }
  return 'auto';
}

export function saveQualityPreference(pref: QualityPreference): void {
  try {
    window.localStorage.setItem(QUALITY_STORAGE_KEY, pref);
  } catch {
    // Ignore storage access errors in private/restricted browsers.
  }
}

export function getGpuRendererString(gl?: WebGLRenderingContext | WebGL2RenderingContext | null): string {
  if (!gl) return '';
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const val = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      if (typeof val === 'string') return val;
    }
    const fallback = gl.getParameter(gl.RENDERER);
    return typeof fallback === 'string' ? fallback : '';
  } catch {
    return '';
  }
}

export function detectDeviceTier(isSoftwareGl: boolean, gpuRenderer = ''): QualityTier {
  if (isSoftwareGl) return 'performance';

  const r = gpuRenderer.toLowerCase();
  if (/swiftshader|llvmpipe|software|angle.*warp|microsoft basic render/.test(r)) {
    return 'performance';
  }

  let score = 0;

  // CPU cores
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  if (cores >= 8) score += 2;
  else if (cores >= 4) score += 1;
  else score -= 2;

  // RAM hint (Chromium)
  const mem = typeof navigator !== 'undefined' ? (navigator as { deviceMemory?: number }).deviceMemory : undefined;
  if (typeof mem === 'number') {
    if (mem >= 8) score += 2;
    else if (mem >= 4) score += 0;
    else score -= 2;
  }

  // Mobile / tablet hints
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua);
  const coarsePointer = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const smallScreen = typeof window !== 'undefined' && Math.min(window.screen?.width || 1920, window.screen?.height || 1080) < 768;
  if (isMobileUa || coarsePointer) score -= 2;
  if (smallScreen) score -= 1;

  // GPU class hints
  if (/nvidia|geforce|rtx|gtx|radeon rx|radeon pro|apple m[1-9]|apple gpu/.test(r)) {
    // Apple M-series or discrete desktop GPU
    if (!isMobileUa) score += 3;
    else score += 1;
  } else if (/intel.*(iris|arc)/.test(r)) {
    score += 1;
  } else if (/intel.*(uhd|hd graphics)|vega|adreno|mali|powervr|img|xclipse/.test(r)) {
    score -= 1;
  }

  if (score <= -1) return 'performance';
  if (score >= 4) return 'high';
  return 'balanced';
}

export function resolveQualityTier(pref: QualityPreference, isSoftwareGl: boolean, gpuRenderer = ''): QualityTier {
  if (pref === 'auto') {
    return detectDeviceTier(isSoftwareGl, gpuRenderer);
  }
  return pref;
}

export function getQualityProfile(tier: QualityTier, isSoftwareGl: boolean): QualityProfile {
  if (isSoftwareGl || tier === 'performance') {
    return {
      tier: 'performance',
      maxDprIdle: isSoftwareGl ? 1.0 : 1.0,
      maxDprDrag: 0.75,
      antialias: false,
      shadowEnabled: !isSoftwareGl,
      shadowMapSize: 1024,
      heroTreeShadows: false,
      neighborTreeShadows: false,
      maxHeroPointLights: 0,
      streetPointLights: false,
      cloudOctaves: 0,
      usePhysicalFinish: false,
      texScale: 0.5,
      foliageDensity: 0.48,
      grassDensity: 0.35,
    };
  }

  if (tier === 'balanced') {
    return {
      tier: 'balanced',
      maxDprIdle: 1.5,
      maxDprDrag: 1.0,
      antialias: true,
      shadowEnabled: true,
      shadowMapSize: 1536,
      heroTreeShadows: true,
      neighborTreeShadows: false,
      maxHeroPointLights: 4,
      streetPointLights: false,
      cloudOctaves: 2,
      usePhysicalFinish: true,
      texScale: 1.0,
      foliageDensity: 0.72,
      grassDensity: 0.6,
    };
  }

  return {
    tier: 'high',
    maxDprIdle: 2.0,
    maxDprDrag: 1.25,
    antialias: true,
    shadowEnabled: true,
    shadowMapSize: 2048,
    heroTreeShadows: true,
    neighborTreeShadows: true,
    maxHeroPointLights: 8,
    streetPointLights: true,
    cloudOctaves: 4,
    usePhysicalFinish: true,
    texScale: 1.0,
    foliageDensity: 1.0,
    grassDensity: 1.0,
  };
}

export function stepDownTier(tier: QualityTier): QualityTier | null {
  if (tier === 'high') return 'balanced';
  if (tier === 'balanced') return 'performance';
  return null;
}

export function formatTierLabel(tier: QualityTier): string {
  if (tier === 'performance') return 'Fast';
  if (tier === 'balanced') return 'Balanced';
  return 'High';
}
