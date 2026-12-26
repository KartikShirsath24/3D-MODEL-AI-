export type QualityPreference = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type QualityTier = 'low' | 'medium' | 'high' | 'ultra';
export type AntiAliasMode = 'none' | 'fxaa' | 'smaa';

export interface QualityProfile {
  tier: QualityTier;
  maxDprIdle: number;
  maxDprDrag: number;
  antialias: boolean;
  aaMode: AntiAliasMode;
  shadowEnabled: boolean;
  shadowMapSize: number;
  heroTreeShadows: boolean;
  neighborTreeShadows: boolean;
  maxHeroPointLights: number;
  streetPointLights: boolean;
  cloudOctaves: number;
  usePhysicalFinish: boolean;
  texScale: number; // 0.5 = 256/128, 1.0 = 512/256, 2.0 = 1024/512 crisp luxury maps
  foliageDensity: number;
  grassDensity: number;
  planarReflections: boolean;
  showroomPostFx: boolean;
  allowDof: boolean;
  aoStrength: number;
}

export const QUALITY_STORAGE_KEY = 'atelier_quality_pref_v2';
const LEGACY_QUALITY_STORAGE_KEY = 'atelier_quality_pref_v1';

export function loadQualityPreference(): QualityPreference {
  try {
    const raw = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'auto' || raw === 'low' || raw === 'medium' || raw === 'high' || raw === 'ultra') {
      return raw;
    }
    const legacy = window.localStorage.getItem(LEGACY_QUALITY_STORAGE_KEY);
    if (legacy === 'performance') return 'low';
    if (legacy === 'balanced') return 'medium';
    if (legacy === 'high') return 'high';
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
  if (isSoftwareGl) return 'low';

  const r = gpuRenderer.toLowerCase();
  if (/swiftshader|llvmpipe|software|angle.*warp|microsoft basic render/.test(r)) {
    return 'low';
  }

  let score = 0;

  // CPU cores
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  if (cores >= 10) score += 3;
  else if (cores >= 8) score += 2;
  else if (cores >= 4) score += 1;
  else score -= 2;

  // RAM hint (Chromium)
  const mem = typeof navigator !== 'undefined' ? (navigator as { deviceMemory?: number }).deviceMemory : undefined;
  if (typeof mem === 'number') {
    if (mem >= 16) score += 3;
    else if (mem >= 8) score += 2;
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
  if (/rtx\s*[345]\d{3}|rx\s*[6789]\d{3}|apple m[234]\s*(pro|max|ultra)|radeon pro w/.test(r)) {
    score += isMobileUa ? 1 : 4;
  } else if (/nvidia|geforce|rtx|gtx|radeon rx|radeon pro|apple m[1-9]|apple gpu/.test(r)) {
    score += isMobileUa ? 1 : 3;
  } else if (/intel.*(iris|arc)/.test(r)) {
    score += 1;
  } else if (/intel.*(uhd|hd graphics)|vega|adreno|mali|powervr|img|xclipse/.test(r)) {
    score -= 1;
  }

  if (score <= -1) return 'low';
  if (score >= 7) return 'ultra';
  if (score >= 4) return 'high';
  return 'medium';
}

export function resolveQualityTier(pref: QualityPreference, isSoftwareGl: boolean, gpuRenderer = ''): QualityTier {
  if (pref === 'auto') {
    return detectDeviceTier(isSoftwareGl, gpuRenderer);
  }
  return pref;
}

export function getQualityProfile(tier: QualityTier, isSoftwareGl: boolean): QualityProfile {
  if (isSoftwareGl || tier === 'low') {
    return {
      tier: 'low',
      maxDprIdle: 1.0,
      maxDprDrag: 0.75,
      antialias: false,
      aaMode: 'none',
      shadowEnabled: !isSoftwareGl,
      shadowMapSize: 1024,
      heroTreeShadows: false,
      neighborTreeShadows: false,
      maxHeroPointLights: 0,
      streetPointLights: false,
      cloudOctaves: 0,
      usePhysicalFinish: false,
      texScale: 0.5,
      foliageDensity: 0.45,
      grassDensity: 0.35,
      planarReflections: false,
      showroomPostFx: false,
      allowDof: false,
      aoStrength: 0.35,
    };
  }

  if (tier === 'medium') {
    return {
      tier: 'medium',
      maxDprIdle: 1.35,
      maxDprDrag: 1.0,
      antialias: true,
      aaMode: 'fxaa',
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
      planarReflections: false,
      showroomPostFx: true,
      allowDof: false,
      aoStrength: 0.48,
    };
  }

  if (tier === 'high') {
    return {
      tier: 'high',
      maxDprIdle: 1.75,
      maxDprDrag: 1.25,
      antialias: true,
      aaMode: 'smaa',
      shadowEnabled: true,
      shadowMapSize: 2048,
      heroTreeShadows: true,
      neighborTreeShadows: true,
      maxHeroPointLights: 8,
      streetPointLights: true,
      cloudOctaves: 3,
      usePhysicalFinish: true,
      texScale: 2.0,
      foliageDensity: 1.0,
      grassDensity: 1.0,
      planarReflections: true,
      showroomPostFx: true,
      allowDof: false,
      aoStrength: 0.56,
    };
  }

  return {
    tier: 'ultra',
    maxDprIdle: 2.0,
    maxDprDrag: 1.35,
    antialias: true,
    aaMode: 'smaa',
    shadowEnabled: true,
    shadowMapSize: 4096,
    heroTreeShadows: true,
    neighborTreeShadows: true,
    maxHeroPointLights: 12,
    streetPointLights: true,
    cloudOctaves: 4,
    usePhysicalFinish: true,
    texScale: 2.0,
    foliageDensity: 1.0,
    grassDensity: 1.0,
    planarReflections: true,
    showroomPostFx: true,
    allowDof: true,
    aoStrength: 0.62,
  };
}

export function stepDownTier(tier: QualityTier): QualityTier | null {
  if (tier === 'ultra') return 'high';
  if (tier === 'high') return 'medium';
  if (tier === 'medium') return 'low';
  return null;
}

export function formatTierLabel(tier: QualityTier): string {
  if (tier === 'low') return 'Low';
  if (tier === 'medium') return 'Medium';
  if (tier === 'high') return 'High';
  return 'Ultra';
}
