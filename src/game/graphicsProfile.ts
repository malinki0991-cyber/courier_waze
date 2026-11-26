import { GraphicsQuality } from './types';

export interface RenderProfile {
  quality: GraphicsQuality;
  isMobile: boolean;
  isSoftwareGl: boolean;
  dprCap: number;
  antialias: boolean;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowFrustumHalf: number;
  useBloom: boolean;
  terrainSegments: number;
  terrainDetailTier: number; // 0 = fast, 1 = standard, 2 = ultra/high
  foliageDensityScale: number;
  grassDrawDist: number;
  bushDrawDist: number;
  charLodDetailDist: number;
  charLodShadowDist: number;
  maxActorUpdateDist: number;
  weatherParticleScale: number;
}

export function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const smallViewport = Math.min(window.innerWidth || 1280, window.innerHeight || 720) <= 680;
  const touchPts = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  const uaMobile =
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(navigator.userAgent || '');
  return uaMobile || (coarsePointer && touchPts) || (smallViewport && touchPts);
}

export function normalizeGraphicsQuality(val: unknown, fallback: GraphicsQuality = 'high'): GraphicsQuality {
  if (val === 'low' || val === 'medium' || val === 'high' || val === 'ultra') {
    return val;
  }
  return fallback;
}

export function resolveRenderProfile(
  quality: GraphicsQuality,
  isSoftwareGl: boolean,
  isMobile = detectMobileDevice()
): RenderProfile {
  const mobScale = isMobile ? 0.68 : 1.0;

  let base: Omit<RenderProfile, 'quality' | 'isMobile' | 'isSoftwareGl'>;
  if (quality === 'low') {
    base = {
      dprCap: isMobile ? 0.85 : 1.0,
      antialias: false,
      shadowsEnabled: false,
      shadowMapSize: 512,
      shadowFrustumHalf: 38,
      useBloom: false,
      terrainSegments: isMobile ? 96 : 116,
      terrainDetailTier: 0,
      foliageDensityScale: 0.45 * mobScale,
      grassDrawDist: isMobile ? 54 : 72,
      bushDrawDist: isMobile ? 92 : 120,
      charLodDetailDist: 14,
      charLodShadowDist: 0,
      maxActorUpdateDist: 130,
      weatherParticleScale: 0.4,
    };
  } else if (quality === 'medium') {
    base = {
      dprCap: isMobile ? 1.0 : 1.3,
      antialias: !isMobile,
      shadowsEnabled: true,
      shadowMapSize: isMobile ? 768 : 1024,
      shadowFrustumHalf: 52,
      useBloom: false,
      terrainSegments: isMobile ? 124 : 156,
      terrainDetailTier: 1,
      foliageDensityScale: 0.74 * mobScale,
      grassDrawDist: isMobile ? 72 : 96,
      bushDrawDist: isMobile ? 115 : 148,
      charLodDetailDist: 22,
      charLodShadowDist: isMobile ? 22 : 34,
      maxActorUpdateDist: 155,
      weatherParticleScale: 0.7,
    };
  } else if (quality === 'high') {
    base = {
      dprCap: isMobile ? 1.25 : 1.7,
      antialias: !isMobile,
      shadowsEnabled: true,
      shadowMapSize: isMobile ? 1024 : 2048,
      shadowFrustumHalf: 64,
      useBloom: !isMobile,
      terrainSegments: isMobile ? 148 : 192,
      terrainDetailTier: 2,
      foliageDensityScale: 1.0 * mobScale,
      grassDrawDist: isMobile ? 86 : 122,
      bushDrawDist: isMobile ? 132 : 172,
      charLodDetailDist: 30,
      charLodShadowDist: isMobile ? 30 : 48,
      maxActorUpdateDist: 185,
      weatherParticleScale: 1.0,
    };
  } else {
    // 'ultra'
    base = {
      dprCap: isMobile ? 1.5 : 2.0,
      antialias: true,
      shadowsEnabled: true,
      shadowMapSize: isMobile ? 1536 : 2048,
      shadowFrustumHalf: 78,
      useBloom: !isMobile,
      terrainSegments: isMobile ? 168 : 224,
      terrainDetailTier: 2,
      foliageDensityScale: 1.26 * mobScale,
      grassDrawDist: isMobile ? 104 : 148,
      bushDrawDist: isMobile ? 155 : 196,
      charLodDetailDist: 42,
      charLodShadowDist: isMobile ? 38 : 64,
      maxActorUpdateDist: 210,
      weatherParticleScale: 1.25,
    };
  }

  // IMPORTANT: isSoftwareGl only scales rendering cost (DPR, AA, shadows, bloom)
  // and NEVER alters scene content, terrain segments, or foliage counts.
  if (isSoftwareGl) {
    return {
      ...base,
      quality,
      isMobile,
      isSoftwareGl: true,
      dprCap: 1.0,
      antialias: false,
      shadowsEnabled: false,
      useBloom: false,
    };
  }

  return {
    ...base,
    quality,
    isMobile,
    isSoftwareGl: false,
  };
}
