import * as THREE from 'three';
import { ObjectPool } from './particlePool';
import { groundHeightAt, WorldCollisionData } from './terrain';
import { BuildingDamageMark, MapBiomeId, TerrainModification } from './types';

// ==================== SHARED PROCEDURAL BLAST DAMAGE SHADER ====================
// Used on wall, floor, roof, road and hard-covering explosion decals.
// Shares ONE compiled GPU program & ONE material instance across all decals;
// per-decal seed, spawn time, intensity & surface type live in `aDamageData` vertex attribute.

export interface BlastDecalMaterialHandle {
  material: THREE.MeshStandardMaterial;
  uTime: { value: number };
  dispose: () => void;
}

const DECAL_GLSL_HELPERS = /* glsl */ `
float blastHash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

vec2 blastHash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float blastNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(blastHash21(i), blastHash21(i + vec2(1.0, 0.0)), u.x),
    mix(blastHash21(i + vec2(0.0, 1.0)), blastHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float blastFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * blastNoise(p);
    p = rot * p * 2.04 + vec2(17.3, 9.2);
    a *= 0.5;
  }
  return v;
}

// Returns vec2(minCellDist, edgeBorderDist) for concrete/masonry spalling & cracks
vec2 blastVoronoi(vec2 p) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float md1 = 8.0;
  float md2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = blastHash22(n + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md1) {
        md2 = md1;
        md1 = d;
      } else if (d < md2) {
        md2 = d;
      }
    }
  }
  float d1 = sqrt(md1);
  float d2 = sqrt(md2);
  return vec2(d1, d2 - d1);
}

// Evaluates blast relief height (used both for shading cavities and analytic bump normals)
float evalBlastHeight(vec2 uv, float seed, float surfaceKind) {
  vec2 c = uv * 2.0 - 1.0;
  float r = length(c);
  float ang = atan(c.y, c.x);
  vec2 sOff = vec2(seed * 13.7, seed * 29.3);

  float nMacro = blastFbm(c * 3.1 + sOff);
  float nMicro = blastNoise(c * 14.5 + sOff * 1.7);
  vec2 vor = blastVoronoi(c * (surfaceKind > 0.5 ? 5.2 : 6.4) + sOff * 0.6);

  // Spalled inner pocket + jagged crack ridges
  float chipZone = 1.0 - smoothstep(0.14, 0.58, r + (nMacro - 0.5) * 0.24);
  float chipPocket = smoothstep(0.32, 0.72, vor.x + (nMicro - 0.5) * 0.28) * chipZone;
  float crackLine = (1.0 - smoothstep(0.015, 0.085, vor.y)) * (1.0 - smoothstep(0.30, 0.84, r + (nMacro - 0.5) * 0.2));
  float radialRays = pow(0.5 + 0.5 * sin(ang * 11.0 + nMacro * 6.28 + seed * 7.0), 3.0) * (1.0 - smoothstep(0.18, 0.92, r));

  return -chipPocket * 0.65 - crackLine * 0.55 + radialRays * 0.08 + (nMicro - 0.5) * 0.08;
}
`;

export function createBlastDamageDecalMaterial(): BlastDecalMaterialHandle {
  const uTime = { value: 0 };

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.04,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -2,
    side: THREE.FrontSide,
  });

  material.customProgramCacheKey = () => 'frontline_blast_damage_decal_v2';

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBlastTime = uTime;

    shader.vertexShader =
      `attribute vec4 aDamageData;\nattribute vec2 aBlastUv;\nvarying vec2 vBlastUv;\nvarying vec4 vDamageData;\nvarying vec3 vBlastTangent;\nvarying vec3 vBlastBitangent;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBlastUv = aBlastUv;
        vDamageData = aDamageData;
        vBlastTangent = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
        vBlastBitangent = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));`
      );

    shader.fragmentShader =
      `uniform float uBlastTime;\nvarying vec2 vBlastUv;\nvarying vec4 vDamageData;\nvarying vec3 vBlastTangent;\nvarying vec3 vBlastBitangent;\n` +
      DECAL_GLSL_HELPERS +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
          #include <map_fragment>
          vec2 bCentered = vBlastUv * 2.0 - 1.0;
          float bDist = length(bCentered);
          float bAngle = atan(bCentered.y, bCentered.x);
          float bSeed = vDamageData.x;
          float bSpawn = vDamageData.y;
          float bIntensity = clamp(vDamageData.z, 0.25, 1.25);
          float bSurface = vDamageData.w;
          vec2 bOff = vec2(bSeed * 13.7, bSeed * 29.3);

          float fbmOuter = blastFbm(bCentered * 2.8 + bOff);
          float fbmFine = blastFbm(bCentered * 9.5 + bOff * 1.4);
          float streakNoise = blastNoise(vec2(bAngle * 4.5 + bSeed * 11.0, bDist * 2.2 + fbmOuter * 2.0));
          float rayFactor = pow(clamp(streakNoise, 0.0, 1.0), 1.65);

          // Organic torn outer silhouette — soot reaches further along radial blast rays
          float warpedR = bDist - (fbmOuter - 0.5) * 0.30 - rayFactor * 0.24;
          float sootAlpha = (1.0 - smoothstep(0.32, 0.96, warpedR)) * (0.68 + 0.32 * fbmFine);

          // Voronoi fractures & masonry/asphalt spalling
          vec2 vor = blastVoronoi(bCentered * (bSurface > 0.5 ? 5.2 : 6.4) + bOff * 0.6);
          float crackMask = (1.0 - smoothstep(0.015, 0.088, vor.y)) * (1.0 - smoothstep(0.28, 0.85, bDist + (fbmOuter - 0.5) * 0.22));
          float spallZone = 1.0 - smoothstep(0.14, 0.56, bDist + (fbmOuter - 0.5) * 0.22);
          float spallChip = smoothstep(0.34, 0.66, vor.x + (fbmFine - 0.5) * 0.34) * spallZone;
          float spallRim = smoothstep(0.26, 0.36, vor.x + (fbmFine - 0.5) * 0.34) * (1.0 - spallChip) * spallZone;

          // Soot core & heat-blistered ochre/amber rim
          float charCore = 1.0 - smoothstep(0.08, 0.54, warpedR + (fbmFine - 0.5) * 0.14);
          float heatHalo = smoothstep(0.20, 0.52, warpedR) * (1.0 - smoothstep(0.52, 0.84, warpedR));

          vec3 sootColor = vec3(0.032, 0.028, 0.025);
          vec3 outerAshColor = mix(vec3(0.14, 0.125, 0.11), vec3(0.09, 0.085, 0.08), fbmFine);
          vec3 blisterColor = vec3(0.18, 0.11, 0.075);

          // Exposed raw masonry/concrete/aggregate chips inside spalled pockets
          vec3 rawAggregate = bSurface > 0.5
            ? mix(vec3(0.29, 0.28, 0.26), vec3(0.45, 0.42, 0.38), fbmFine)
            : mix(vec3(0.36, 0.33, 0.29), vec3(0.54, 0.48, 0.41), fbmFine);

          vec3 decalCol = mix(outerAshColor, blisterColor, heatHalo * 0.55);
          decalCol = mix(decalCol, sootColor, clamp(charCore * 0.92 + rayFactor * 0.35, 0.0, 1.0));
          // Chipped concrete/brick pockets stand out inside the blast zone while retaining dark soot recesses
          decalCol = mix(decalCol, rawAggregate, clamp(spallChip * 0.88, 0.0, 0.92));
          decalCol = mix(decalCol, rawAggregate * 0.72, clamp(spallRim * 0.65, 0.0, 0.7));
          // Deep black fractures / cracks
          decalCol = mix(decalCol, vec3(0.018, 0.016, 0.015), clamp(crackMask * 0.95, 0.0, 0.95));

          float finalAlpha = clamp(max(sootAlpha, max(spallChip * 0.95, crackMask * 0.9)) * bIntensity, 0.0, 0.96);
          if (finalAlpha < 0.02) discard;

          diffuseColor.rgb = decalCol;
          diffuseColor.a = finalAlpha;
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          roughnessFactor = clamp(mix(0.88, 0.99, clamp(charCore + spallChip * 0.6, 0.0, 1.0)), 0.75, 1.0);
          `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
          #include <normal_fragment_maps>
          float hC = evalBlastHeight(vBlastUv, vDamageData.x, vDamageData.w);
          float hX = evalBlastHeight(vBlastUv + vec2(0.012, 0.0), vDamageData.x, vDamageData.w);
          float hY = evalBlastHeight(vBlastUv + vec2(0.0, 0.012), vDamageData.x, vDamageData.w);
          vec2 grad = vec2(hX - hC, hY - hC) * 4.2;
          normal = normalize(normal - vBlastTangent * grad.x - vBlastBitangent * grad.y);
          `
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
          #include <emissivemap_fragment>
          float blastAge = max(0.0, uBlastTime - vDamageData.y);
          float emberFade = exp(-blastAge * 0.14) * step(-20.0, vDamageData.y);
          if (emberFade > 0.015) {
            vec2 eVor = blastVoronoi((vBlastUv * 2.0 - 1.0) * 6.0 + vec2(vDamageData.x * 13.7, vDamageData.x * 29.3));
            float eCrack = (1.0 - smoothstep(0.015, 0.08, eVor.y)) * (1.0 - smoothstep(0.15, 0.62, length(vBlastUv * 2.0 - 1.0)));
            float ePulse = 0.72 + 0.28 * sin(uBlastTime * 3.8 + vDamageData.x * 19.0 + eVor.x * 5.0);
            totalEmissiveRadiance += vec3(1.15, 0.32, 0.05) * eCrack * emberFade * ePulse * 1.45;
          }
          `
        );
  };

  return {
    material,
    uTime,
    dispose: () => {
      material.dispose();
    },
  };
}

export function createBlastDecalGeometry(
  size: number,
  seed: number,
  spawnTime: number,
  intensity: number,
  surfaceKind: number
): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(size, size);
  const count = geo.attributes.position.count;
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    data[i * 4 + 0] = seed;
    data[i * 4 + 1] = spawnTime;
    data[i * 4 + 2] = intensity;
    data[i * 4 + 3] = surfaceKind;
  }
  geo.setAttribute('aDamageData', new THREE.BufferAttribute(data, 4));
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  geo.setAttribute('aBlastUv', new THREE.BufferAttribute(new Float32Array(uvAttr.array), 2));
  return geo;
}

export function deterministicMarkSeed(mark: { x: number; y: number; z: number; radius: number }): number {
  const raw = Math.sin(mark.x * 12.9898 + mark.y * 78.233 + mark.z * 37.719 + mark.radius * 19.13) * 43758.5453;
  return raw - Math.floor(raw);
}

// ==================== PERSISTENT DUST / ASH / SMOLDER PARTICLE SYSTEM + 3D SPALL CHIPS ====================

interface SpallSlotState {
  active: boolean;
}

interface PooledBurstDustSlot {
  ox: number;
  oy: number;
  oz: number;
  vx: number;
  vy: number;
  vz: number;
  spawnTime: number;
  maxLife: number;
  expireAt: number;
  size: number;
  kind: number;
}

interface PooledPersistentZone {
  zoneIndex: number;
  x: number;
  y: number;
  z: number;
  radius: number;
}

const _dummy = new THREE.Object3D();
const _normTmp = new THREE.Vector3();
const _tanA = new THREE.Vector3();
const _tanB = new THREE.Vector3();
const _upRef = new THREE.Vector3(0, 1, 0);
const _sideRef = new THREE.Vector3(1, 0, 0);
const _spallColorTmp = new THREE.Color();

export class PersistentExplosionVfxManager {
  private scene: THREE.Scene;
  private isSoftwareGl: boolean;

  // 1. Pooled Persistent lingering dust haze, rising residual wisps, and floating ash motes
  private zoneParticles: number;
  private maxZones: number;
  private maxPersistent: number;
  private zonePool: ObjectPool<PooledPersistentZone>;
  private persistentGeo: THREE.BufferGeometry;
  private persistentMat: THREE.ShaderMaterial;
  private persistentPoints: THREE.Points;
  private pOrigin: Float32Array;
  private pDrift: Float32Array;
  private pParams: Float32Array; // phase, size, speed, kind (0=dust haze, 1=rising wisp, 2=ash/ember mote)
  private pMeta: Float32Array; // seed, spawnTime, radius, alphaScale

  // 2. Pooled Post-blast fallout dust burst (dense swap-with-last GPU packing -> 0 draw vertices when idle)
  private maxBurst: number;
  private burstPool: ObjectPool<PooledBurstDustSlot>;
  private burstGeo: THREE.BufferGeometry;
  private burstMat: THREE.ShaderMaterial;
  private burstPoints: THREE.Points;
  private bOrigin: Float32Array;
  private bVel: Float32Array;
  private bParams: Float32Array; // spawnTime, maxLife, size, kind (0=dust cloud, 1=pulverized concrete/spall powder)
  private burstDirty = false;

  // 3. Instanced 3D concrete/masonry/asphalt spall fragments (1 draw call)
  private maxSpall: number;
  private spallGeo: THREE.BufferGeometry;
  private spallMat: THREE.MeshStandardMaterial;
  private spallMesh: THREE.InstancedMesh;
  private spallSlots: SpallSlotState[] = [];
  private spallWriteIdx = 0;
  private spallActiveCount = 0;

  private lastElapsed = 0;

  constructor(scene: THREE.Scene, isSoftwareGl: boolean) {
    this.scene = scene;
    this.isSoftwareGl = isSoftwareGl;

    this.zoneParticles = isSoftwareGl ? 6 : 12;
    this.maxZones = isSoftwareGl ? 54 : 80;
    this.maxPersistent = this.zoneParticles * this.maxZones;
    this.maxBurst = isSoftwareGl ? 180 : 420;
    this.maxSpall = isSoftwareGl ? 110 : 220;

    this.zonePool = new ObjectPool<PooledPersistentZone>(this.maxZones, (idx) => ({
      zoneIndex: idx,
      x: 0,
      y: 0,
      z: 0,
      radius: 1,
    }));

    this.burstPool = new ObjectPool<PooledBurstDustSlot>(this.maxBurst, () => ({
      ox: 0,
      oy: 0,
      oz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spawnTime: 0,
      maxLife: 1,
      expireAt: 0,
      size: 1,
      kind: 0,
    }));

    // --- Persistent Particle System ---
    this.pOrigin = new Float32Array(this.maxPersistent * 3);
    this.pDrift = new Float32Array(this.maxPersistent * 3);
    this.pParams = new Float32Array(this.maxPersistent * 4);
    this.pMeta = new Float32Array(this.maxPersistent * 4);

    this.persistentGeo = new THREE.BufferGeometry();
    this.persistentGeo.setAttribute('position', new THREE.BufferAttribute(this.pOrigin, 3));
    this.persistentGeo.setAttribute('aDrift', new THREE.BufferAttribute(this.pDrift, 3));
    this.persistentGeo.setAttribute('aParams', new THREE.BufferAttribute(this.pParams, 4));
    this.persistentGeo.setAttribute('aMeta', new THREE.BufferAttribute(this.pMeta, 4));
    this.persistentGeo.setDrawRange(0, 0);

    this.persistentMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uViewportH: { value: typeof window !== 'undefined' ? window.innerHeight : 900 },
        uAmbientTint: { value: new THREE.Color(0xb8b2a6) },
        uFogColor: { value: new THREE.Color(0x8096a3) },
        uFogDensity: { value: 0.0046 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aDrift;
        attribute vec4 aParams;
        attribute vec4 aMeta;

        uniform float uTime;
        uniform float uViewportH;

        varying float vKind;
        varying float vAlpha;
        varying float vHeat;
        varying float vSeed;
        varying float vDepth;

        void main() {
          float phase = aParams.x;
          float baseSize = aParams.y;
          float speed = aParams.z;
          float kind = aParams.w;

          float seed = aMeta.x;
          float spawnTime = aMeta.y;
          float spreadR = aMeta.z;
          float alphaScale = aMeta.w;
          if (alphaScale <= 0.001) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vAlpha = 0.0;
            vKind = kind;
            vHeat = 0.0;
            vSeed = seed;
            vDepth = 0.0;
            return;
          }

          vec3 pos = position;
          float lifeAlpha = 1.0;
          float sizeMul = 1.0;

          if (kind < 0.5) {
            // Kind 0: Slow lingering suspended mineral dust near craters & chipped walls
            float swirl = uTime * (0.28 + speed * 0.25) + phase * 6.2831;
            pos.x += sin(swirl) * spreadR * 0.42 + cos(swirl * 0.7 + seed * 5.0) * 0.35;
            pos.z += cos(swirl * 0.92 + seed * 3.0) * spreadR * 0.42;
            pos.y += 0.25 + sin(swirl * 1.15) * 0.22;
            lifeAlpha = 0.22 + 0.10 * sin(uTime * 0.65 + phase * 6.2831);
            sizeMul = 1.0 + 0.18 * sin(uTime * 0.5 + seed * 12.0);
          } else if (kind < 1.5) {
            // Kind 1: Continuously rising & dissipating fine dust/ash wisps from damaged surfaces
            float tCycle = fract(uTime * speed + phase);
            pos += aDrift * (tCycle * (1.8 + spreadR * 0.65));
            pos.x += sin(uTime * 0.9 + phase * 11.0 + tCycle * 3.14) * 0.45 * tCycle;
            pos.z += cos(uTime * 0.8 + seed * 9.0 + tCycle * 3.14) * 0.45 * tCycle;
            lifeAlpha = sin(tCycle * 3.14159265) * 0.34;
            sizeMul = 0.65 + tCycle * 1.15;
          } else {
            // Kind 2: Suspended fine ash / dust flecks & cooling embers
            float tCycle = fract(uTime * speed + phase);
            pos += aDrift * (tCycle * 1.45);
            pos.x += sin(uTime * 1.9 + seed * 21.0 + tCycle * 6.28) * 0.32;
            pos.z += cos(uTime * 1.7 + seed * 17.0 + tCycle * 6.28) * 0.32;
            lifeAlpha = sin(tCycle * 3.14159265) * 0.75;
            sizeMul = 0.75 + 0.35 * sin(tCycle * 3.14159265);
          }

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          float dist = -mvPosition.z;
          vDepth = max(0.0, dist);
          float distFade = 1.0 - smoothstep(60.0, 96.0, dist);

          // Cooling ember heat fades over 22s for newly spawned blasts; loaded marks have spawnTime = -100
          float blastAge = max(0.0, uTime - spawnTime);
          vHeat = (kind > 1.5 && spawnTime > -20.0) ? exp(-blastAge * 0.16) : 0.0;
          vKind = kind;
          vSeed = seed;
          vAlpha = lifeAlpha * distFade * alphaScale;

          gl_PointSize = clamp(baseSize * sizeMul * (uViewportH * 0.62) / max(1.0, dist), 1.5, 92.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uAmbientTint;
        uniform vec3 uFogColor;
        uniform float uFogDensity;

        varying float vKind;
        varying float vAlpha;
        varying float vHeat;
        varying float vSeed;
        varying float vDepth;

        float ptHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        float ptNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(ptHash(i), ptHash(i + vec2(1.0, 0.0)), u.x),
            mix(ptHash(i + vec2(0.0, 1.0)), ptHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec2 uv = gl_PointCoord * 2.0 - 1.0;
          float r = length(uv);
          if (r > 1.0) discard;

          float soft = pow(1.0 - r, 1.85);
          float wispTex = 0.65 + 0.35 * ptNoise(uv * 2.8 + vec2(vSeed * 19.0, vSeed * 7.0));

          vec3 dustColor = vec3(0.56, 0.52, 0.46) * uAmbientTint;
          vec3 wispColor = vec3(0.32, 0.30, 0.28) * uAmbientTint;
          vec3 ashColor = mix(vec3(0.48, 0.46, 0.43) * uAmbientTint, vec3(1.1, 0.42, 0.09), vHeat);

          vec3 col = vKind < 0.5 ? dustColor : (vKind < 1.5 ? wispColor : ashColor);
          float a = vAlpha * soft * (vKind > 1.5 ? 1.0 : wispTex);
          if (a < 0.01) discard;

          // Match scene exponential fog
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, clamp(a, 0.0, 0.85));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.persistentPoints = new THREE.Points(this.persistentGeo, this.persistentMat);
    this.persistentPoints.frustumCulled = false;
    this.persistentPoints.renderOrder = 3;
    this.scene.add(this.persistentPoints);

    // --- Post-Blast Fallout Dust Burst System ---
    this.bOrigin = new Float32Array(this.maxBurst * 3);
    this.bVel = new Float32Array(this.maxBurst * 3);
    this.bParams = new Float32Array(this.maxBurst * 4);

    this.burstGeo = new THREE.BufferGeometry();
    const bPosAttr = new THREE.BufferAttribute(this.bOrigin, 3);
    bPosAttr.setUsage(THREE.DynamicDrawUsage);
    const bVelAttr = new THREE.BufferAttribute(this.bVel, 3);
    bVelAttr.setUsage(THREE.DynamicDrawUsage);
    const bParAttr = new THREE.BufferAttribute(this.bParams, 4);
    bParAttr.setUsage(THREE.DynamicDrawUsage);
    this.burstGeo.setAttribute('position', bPosAttr);
    this.burstGeo.setAttribute('aVel', bVelAttr);
    this.burstGeo.setAttribute('aBurstParams', bParAttr);
    this.burstGeo.setDrawRange(0, 0);

    this.burstMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uViewportH: { value: typeof window !== 'undefined' ? window.innerHeight : 900 },
        uAmbientTint: { value: new THREE.Color(0xb8b2a6) },
        uFogColor: { value: new THREE.Color(0x8096a3) },
        uFogDensity: { value: 0.0046 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aVel;
        attribute vec4 aBurstParams;

        uniform float uTime;
        uniform float uViewportH;

        varying float vAlpha;
        varying float vKind;
        varying float vDepth;

        void main() {
          float spawnTime = aBurstParams.x;
          float maxLife = max(0.5, aBurstParams.y);
          float baseSize = aBurstParams.z;
          float kind = aBurstParams.w;

          float age = uTime - spawnTime;
          if (age < 0.0 || age > maxLife) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vAlpha = 0.0;
            vKind = kind;
            vDepth = 0.0;
            return;
          }

          float t = age / maxLife;
          // Rapid drag deceleration so dust bursts expand fast then hang and settle slowly
          float drag = 1.0 - exp(-age * 1.45);
          vec3 pos = position + aVel * (drag / 1.45);
          // Fine powder falls gradually while lighter dust floats sideways
          pos.y -= kind > 0.5 ? (age * age * 0.38) : (t * t * 0.28 - t * 0.65);

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          float dist = -mvPosition.z;
          vDepth = max(0.0, dist);

          float fadeIn = smoothstep(0.0, 0.08, t);
          float fadeOut = 1.0 - smoothstep(0.38, 1.0, t);
          vAlpha = fadeIn * fadeOut * (kind > 0.5 ? 0.65 : 0.44);
          vKind = kind;

          float grow = kind > 0.5 ? (0.8 + t * 0.7) : (0.7 + t * 2.2);
          gl_PointSize = clamp(baseSize * grow * (uViewportH * 0.62) / max(1.0, dist), 1.5, 110.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uAmbientTint;
        uniform vec3 uFogColor;
        uniform float uFogDensity;

        varying float vAlpha;
        varying float vKind;
        varying float vDepth;

        void main() {
          if (vAlpha <= 0.01) discard;
          vec2 uv = gl_PointCoord * 2.0 - 1.0;
          float r = length(uv);
          if (r > 1.0) discard;

          float soft = pow(1.0 - r, vKind > 0.5 ? 1.45 : 2.1);
          vec3 col = (vKind > 0.5 ? vec3(0.46, 0.43, 0.39) : vec3(0.58, 0.54, 0.49)) * uAmbientTint;
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, clamp(vAlpha * soft, 0.0, 0.85));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.burstPoints = new THREE.Points(this.burstGeo, this.burstMat);
    this.burstPoints.frustumCulled = false;
    this.burstPoints.renderOrder = 3;
    this.scene.add(this.burstPoints);

    // --- 3D Instanced Spall Chips (Chipped Concrete / Masonry / Asphalt Shards) ---
    this.spallGeo = new THREE.DodecahedronGeometry(0.14, 0);
    this.spallMat = new THREE.MeshStandardMaterial({
      color: 0x3b3732,
      roughness: 0.94,
      metalness: 0.04,
    });
    this.spallMesh = new THREE.InstancedMesh(this.spallGeo, this.spallMat, this.maxSpall);
    this.spallMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.spallMesh.castShadow = false;
    this.spallMesh.receiveShadow = true;
    this.spallMesh.frustumCulled = false;
    this.spallMesh.count = 0;

    for (let i = 0; i < this.maxSpall; i++) {
      this.spallSlots.push({ active: false });
    }
    this.scene.add(this.spallMesh);
  }

  public clearAll(): void {
    this.zonePool.releaseAll();
    this.persistentGeo.setDrawRange(0, 0);

    this.burstPool.releaseAll();
    this.burstDirty = false;
    this.burstGeo.setDrawRange(0, 0);

    this.spallWriteIdx = 0;
    this.spallActiveCount = 0;
    this.spallMesh.count = 0;
    for (let i = 0; i < this.spallSlots.length; i++) {
      this.spallSlots[i].active = false;
    }
  }

  public dispose(): void {
    this.scene.remove(this.persistentPoints);
    this.persistentGeo.dispose();
    this.persistentMat.dispose();

    this.scene.remove(this.burstPoints);
    this.burstGeo.dispose();
    this.burstMat.dispose();

    this.scene.remove(this.spallMesh);
    this.spallGeo.dispose();
    this.spallMat.dispose();
  }

  private acquireOrCoalesceZone(x: number, y: number, z: number, radius: number): PooledPersistentZone {
    // Coalesce blasts inside 1.8m radius during mass multiplayer destructions so particle slots stay dense
    const activeZones = this.zonePool.activeList;
    for (let i = 0; i < activeZones.length; i++) {
      const zSlot = activeZones[i];
      if (Math.hypot(zSlot.x - x, zSlot.y - y, zSlot.z - z) < 1.8) {
        zSlot.radius = Math.max(zSlot.radius, radius);
        return zSlot;
      }
    }
    const { item } = this.zonePool.acquireOrRecycleOldest();
    item.x = x;
    item.y = y;
    item.z = z;
    item.radius = radius;
    return item;
  }

  private writePersistentSlot(
    idx: number,
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    phase: number,
    size: number,
    speed: number,
    kind: 0 | 1 | 2,
    seed: number,
    spawnTime: number,
    spreadR: number,
    alphaScale: number
  ): void {
    const i3 = idx * 3;
    const i4 = idx * 4;
    this.pOrigin[i3 + 0] = ox;
    this.pOrigin[i3 + 1] = oy;
    this.pOrigin[i3 + 2] = oz;

    this.pDrift[i3 + 0] = dx;
    this.pDrift[i3 + 1] = dy;
    this.pDrift[i3 + 2] = dz;

    this.pParams[i4 + 0] = phase;
    this.pParams[i4 + 1] = size;
    this.pParams[i4 + 2] = speed;
    this.pParams[i4 + 3] = kind;

    this.pMeta[i4 + 0] = seed;
    this.pMeta[i4 + 1] = spawnTime;
    this.pMeta[i4 + 2] = spreadR;
    this.pMeta[i4 + 3] = alphaScale;
  }

  private commitPersistentAttributes(): void {
    (this.persistentGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.persistentGeo.attributes.aDrift as THREE.BufferAttribute).needsUpdate = true;
    (this.persistentGeo.attributes.aParams as THREE.BufferAttribute).needsUpdate = true;
    (this.persistentGeo.attributes.aMeta as THREE.BufferAttribute).needsUpdate = true;
    this.persistentGeo.setDrawRange(0, this.zonePool.activeCount * this.zoneParticles);
  }

  private pushBurstParticle(
    ox: number,
    oy: number,
    oz: number,
    vx: number,
    vy: number,
    vz: number,
    spawnTime: number,
    maxLife: number,
    size: number,
    kind: 0 | 1
  ): void {
    const { item } = this.burstPool.acquireOrRecycleOldest();
    item.ox = ox;
    item.oy = oy;
    item.oz = oz;
    item.vx = vx;
    item.vy = vy;
    item.vz = vz;
    item.spawnTime = spawnTime;
    item.maxLife = maxLife;
    item.expireAt = spawnTime + maxLife;
    item.size = size;
    item.kind = kind;
    this.burstDirty = true;
  }

  private syncBurstGpuBuffers(): void {
    const active = this.burstPool.activeList;
    const count = active.length;
    for (let i = 0; i < count; i++) {
      const slot = active[i];
      const i3 = i * 3;
      const i4 = i * 4;
      this.bOrigin[i3 + 0] = slot.ox;
      this.bOrigin[i3 + 1] = slot.oy;
      this.bOrigin[i3 + 2] = slot.oz;

      this.bVel[i3 + 0] = slot.vx;
      this.bVel[i3 + 1] = slot.vy;
      this.bVel[i3 + 2] = slot.vz;

      this.bParams[i4 + 0] = slot.spawnTime;
      this.bParams[i4 + 1] = slot.maxLife;
      this.bParams[i4 + 2] = slot.size;
      this.bParams[i4 + 3] = slot.kind;
    }
    if (count > 0) {
      (this.burstGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.burstGeo.attributes.aVel as THREE.BufferAttribute).needsUpdate = true;
      (this.burstGeo.attributes.aBurstParams as THREE.BufferAttribute).needsUpdate = true;
    }
    this.burstGeo.setDrawRange(0, count);
    this.burstDirty = false;
  }

  private pushSpallInstance(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rx: number,
    ry: number,
    rz: number,
    colorHex: number
  ): void {
    const idx = this.spallWriteIdx;
    this.spallWriteIdx = (this.spallWriteIdx + 1) % this.maxSpall;
    this.spallActiveCount = Math.min(this.maxSpall, this.spallActiveCount + 1);
    this.spallSlots[idx].active = true;

    _dummy.position.set(x, y, z);
    _dummy.rotation.set(rx, ry, rz);
    _dummy.scale.set(sx, sy, sz);
    _dummy.updateMatrix();
    this.spallMesh.setMatrixAt(idx, _dummy.matrix);
    this.spallMesh.setColorAt(idx, _spallColorTmp.setHex(colorHex));
  }

  private commitSpallInstances(): void {
    this.spallMesh.count = this.spallActiveCount;
    this.spallMesh.instanceMatrix.needsUpdate = true;
    if (this.spallMesh.instanceColor) {
      this.spallMesh.instanceColor.needsUpdate = true;
    }
  }

  /**
   * Registers persistent lingering dust, residual smoke wisps, cooling ash motes,
   * 3D chipped masonry/asphalt spall fragments, and optional post-blast fallout burst
   * at a ground crater.
   */
  public addCraterDamageSite(
    pos: THREE.Vector3,
    craterRadius: number,
    mapId: MapBiomeId,
    isFreshExplosion: boolean
  ): void {
    const spawnTime = isFreshExplosion ? this.lastElapsed : -100;
    const baseSeed = deterministicMarkSeed({ x: pos.x, y: pos.y, z: pos.z, radius: craterRadius });

    // 1. Pooled persistent lingering dust + rising wisps + ash motes around crater
    const zone = this.acquireOrCoalesceZone(pos.x, pos.y, pos.z, craterRadius);
    const slotBase = zone.zoneIndex * this.zoneParticles;
    for (let i = 0; i < this.zoneParticles; i++) {
      const s = (baseSeed * 13.37 + i * 0.6180339) % 1;
      const ang = s * Math.PI * 2;
      const dist = craterRadius * (0.15 + ((s * 7.13) % 1) * 0.78);
      const px = pos.x + Math.cos(ang) * dist;
      const pz = pos.z + Math.sin(ang) * dist;
      const py = groundHeightAt(px, pz, mapId) + 0.14;

      const kind: 0 | 1 | 2 = i % 3 === 0 ? 0 : i % 3 === 1 ? 1 : 2;
      const size = kind === 0 ? 1.8 + s * 1.4 : kind === 1 ? 1.15 + s * 1.05 : 0.18 + s * 0.14;
      const speed = kind === 0 ? 0.35 + s * 0.4 : kind === 1 ? 0.14 + s * 0.12 : 0.22 + s * 0.25;
      this.writePersistentSlot(
        slotBase + i,
        px,
        py,
        pz,
        Math.cos(ang) * 0.25,
        kind === 1 ? 1.25 : 0.65,
        Math.sin(ang) * 0.25,
        s,
        size,
        speed,
        kind,
        s,
        spawnTime,
        craterRadius * 0.6,
        kind === 0 ? 0.82 : 0.9
      );
    }
    this.commitPersistentAttributes();

    // 2. Pooled post-blast dust fallout plume (bridges 2-4s blast flash into 8-12s settling dust haze)
    if (isFreshExplosion) {
      const burstCount = this.isSoftwareGl ? 10 : 22;
      for (let i = 0; i < burstCount; i++) {
        const ang = (i / burstCount) * Math.PI * 2 + Math.random() * 0.5;
        const r = Math.random() * craterRadius * 0.85;
        const bx = pos.x + Math.cos(ang) * r;
        const bz = pos.z + Math.sin(ang) * r;
        const by = groundHeightAt(bx, bz, mapId) + 0.25 + Math.random() * 0.6;
        const spd = 1.6 + Math.random() * 3.8;
        const isPowder = i % 3 === 0;
        this.pushBurstParticle(
          bx,
          by,
          bz,
          Math.cos(ang) * spd,
          isPowder ? 2.4 + Math.random() * 2.8 : 0.9 + Math.random() * 1.6,
          Math.sin(ang) * spd,
          this.lastElapsed,
          isPowder ? 4.5 + Math.random() * 2.8 : 7.5 + Math.random() * 4.5,
          isPowder ? 0.45 + Math.random() * 0.4 : 1.7 + Math.random() * 1.6,
          isPowder ? 1 : 0
        );
      }
      this.syncBurstGpuBuffers();
    }

    // 3. 3D settled spall fragments / rock chips around crater rim
    const shardCount = this.isSoftwareGl ? 4 : 7;
    for (let i = 0; i < shardCount; i++) {
      const frac = ((baseSeed * 19.7 + i * 0.371) % 1);
      const ang = (i / shardCount) * Math.PI * 2 + frac * 0.85;
      const dist = craterRadius * (0.58 + frac * 0.56);
      const sx = pos.x + Math.cos(ang) * dist;
      const sz = pos.z + Math.sin(ang) * dist;
      const sy = groundHeightAt(sx, sz, mapId);
      const col = i % 3 === 0 ? 0x262320 : i % 3 === 1 ? 0x453e37 : 0x565049;
      this.pushSpallInstance(
        sx,
        sy + 0.04,
        sz,
        0.95 + frac * 1.1,
        0.42 + frac * 0.45,
        0.78 + frac * 0.9,
        frac * 2.1,
        ang,
        frac * 1.7,
        col
      );
    }
    this.commitSpallInstances();
  }

  /**
   * Registers persistent dust wisps, ash motes & wall-chip spall debris at a wall or hard covering mark.
   */
  public addWallOrSurfaceDamageSite(
    mark: BuildingDamageMark,
    mapId: MapBiomeId,
    collisions: WorldCollisionData | null,
    isFreshExplosion: boolean
  ): void {
    const spawnTime = isFreshExplosion ? this.lastElapsed : -100;
    const seed = deterministicMarkSeed(mark);

    _normTmp.set(mark.nx, mark.ny, mark.nz).normalize();
    const ref = Math.abs(_normTmp.y) > 0.85 ? _sideRef : _upRef;
    _tanA.crossVectors(ref, _normTmp).normalize();
    _tanB.crossVectors(_normTmp, _tanA).normalize();

    // 1. Pooled persistent lingering dust & rising smoke/ash wisps clinging to damaged wall/surface
    const zone = this.acquireOrCoalesceZone(mark.x, mark.y, mark.z, mark.radius);
    const slotBase = zone.zoneIndex * this.zoneParticles;
    const activeSubCount = this.isSoftwareGl ? 3 : 6;
    for (let i = 0; i < this.zoneParticles; i++) {
      if (i >= activeSubCount) {
        this.writePersistentSlot(slotBase + i, 0, -999, 0, 0, 0, 0, 0, 0, 0, 0, 0, -100, 0, 0);
        continue;
      }
      const s = (seed * 23.17 + i * 0.419) % 1;
      const ang = s * Math.PI * 2;
      const rad = mark.radius * 0.55 * ((s * 3.7) % 1);
      const px = mark.x + _normTmp.x * 0.24 + (_tanA.x * Math.cos(ang) + _tanB.x * Math.sin(ang)) * rad;
      const py = mark.y + _normTmp.y * 0.24 + (_tanA.y * Math.cos(ang) + _tanB.y * Math.sin(ang)) * rad;
      const pz = mark.z + _normTmp.z * 0.24 + (_tanA.z * Math.cos(ang) + _tanB.z * Math.sin(ang)) * rad;

      const kind: 0 | 1 | 2 = i === 0 ? 0 : i % 2 === 1 ? 1 : 2;
      this.writePersistentSlot(
        slotBase + i,
        px,
        py,
        pz,
        _normTmp.x * 0.45,
        0.85 + Math.abs(_normTmp.y) * 0.3,
        _normTmp.z * 0.45,
        s,
        kind === 0 ? 1.35 + s * 0.7 : kind === 1 ? 0.9 + s * 0.65 : 0.16 + s * 0.1,
        kind === 0 ? 0.35 : kind === 1 ? 0.16 + s * 0.1 : 0.26,
        kind,
        s,
        spawnTime,
        mark.radius * 0.45,
        0.85
      );
    }
    this.commitPersistentAttributes();

    // 2. Pooled post-impact pulverized concrete/brick dust burst projecting off the wall/surface normal
    if (isFreshExplosion) {
      const bCount = this.isSoftwareGl ? 4 : 9;
      for (let i = 0; i < bCount; i++) {
        const s = Math.random();
        const a = s * Math.PI * 2;
        const spread = mark.radius * 0.35;
        const bx = mark.x + _normTmp.x * 0.18 + (_tanA.x * Math.cos(a) + _tanB.x * Math.sin(a)) * spread;
        const by = mark.y + _normTmp.y * 0.18 + (_tanA.y * Math.cos(a) + _tanB.y * Math.sin(a)) * spread;
        const bz = mark.z + _normTmp.z * 0.18 + (_tanA.z * Math.cos(a) + _tanB.z * Math.sin(a)) * spread;

        const outSpd = 1.4 + Math.random() * 2.5;
        const latSpd = (Math.random() - 0.5) * 2.2;
        this.pushBurstParticle(
          bx,
          by,
          bz,
          _normTmp.x * outSpd + _tanA.x * latSpd,
          _normTmp.y * outSpd + 0.6 + Math.random() * 1.4,
          _normTmp.z * outSpd + _tanB.z * latSpd,
          this.lastElapsed,
          6.0 + Math.random() * 4.5,
          1.05 + Math.random() * 1.15,
          i % 3 === 0 ? 1 : 0
        );
      }
      this.syncBurstGpuBuffers();
    }

    // 3. Fallen masonry/concrete chips resting directly at base of damaged wall or on horizontal covering
    const isHorizontalSurface = Math.abs(mark.ny) > 0.65;
    const chipCount = this.isSoftwareGl ? 2 : 3;
    for (let i = 0; i < chipCount; i++) {
      const frac = (seed * 31.1 + i * 0.43) % 1;
      const offLat = (frac - 0.5) * mark.radius * 1.1;
      const sx = mark.x + _normTmp.x * (isHorizontalSurface ? 0.08 : 0.45 + frac * 0.55) + _tanA.x * offLat;
      const sz = mark.z + _normTmp.z * (isHorizontalSurface ? 0.08 : 0.45 + frac * 0.55) + _tanA.z * offLat;
      let sy = isHorizontalSurface ? mark.y + 0.03 : groundHeightAt(sx, sz, mapId) + 0.03;
      if (!isHorizontalSurface && collisions) {
        // Clamp onto nearby walkable floor if impact is on an elevated deck/building interior
        for (let b = 0; b < collisions.boxes.length; b++) {
          const box = collisions.boxes[b];
          if (box.maxY <= -99) continue;
          if (sx >= box.minX && sx <= box.maxX && sz >= box.minZ && sz <= box.maxZ && box.maxY <= mark.y + 0.25 && box.maxY > sy) {
            sy = box.maxY + 0.03;
          }
        }
      }
      this.pushSpallInstance(
        sx,
        sy,
        sz,
        0.55 + frac * 0.65,
        0.32 + frac * 0.28,
        0.5 + frac * 0.55,
        frac * 2.4,
        frac * 4.1,
        frac * 1.8,
        i % 2 === 0 ? 0x5c574f : 0x33302c
      );
    }
    this.commitSpallInstances();
  }

  /**
   * Re-hydrates persistent dust emitters and 3D spall chips for saved/synced craters.
   */
  public hydrateSavedCraters(mods: TerrainModification[], mapId: MapBiomeId): void {
    for (let i = 0; i < mods.length; i++) {
      const m = mods[i];
      if (m.op !== 'crater') continue;
      const py = groundHeightAt(m.x, m.z, mapId);
      _normTmp.set(m.x, py, m.z);
      this.addCraterDamageSite(_normTmp, m.radius, mapId, false);
    }
  }

  public update(elapsed: number, viewportHeight: number): void {
    this.lastElapsed = elapsed;
    this.persistentMat.uniforms.uTime.value = elapsed;
    this.persistentMat.uniforms.uViewportH.value = viewportHeight;

    this.burstMat.uniforms.uTime.value = elapsed;
    this.burstMat.uniforms.uViewportH.value = viewportHeight;

    // Reclaim expired burst dust slots back into pool & pack active GPU buffer densely
    const activeBursts = this.burstPool.activeList;
    for (let i = activeBursts.length - 1; i >= 0; i--) {
      if (elapsed >= activeBursts[i].expireAt) {
        this.burstPool.releaseAt(i);
        this.burstDirty = true;
      }
    }
    if (this.burstDirty) {
      this.syncBurstGpuBuffers();
    }

    // Sync fog & ambient lighting smoothly from scene
    const fog = this.scene.fog;
    if (fog instanceof THREE.FogExp2) {
      this.persistentMat.uniforms.uFogColor.value.copy(fog.color);
      this.persistentMat.uniforms.uFogDensity.value = fog.density;
      this.burstMat.uniforms.uFogColor.value.copy(fog.color);
      this.burstMat.uniforms.uFogDensity.value = fog.density;

      // Infer day/night brightness cleanly from fog luminance (bright daylight vs moody night)
      const lum = fog.color.r * 0.299 + fog.color.g * 0.587 + fog.color.b * 0.114;
      const ambientScale = THREE.MathUtils.clamp(0.45 + lum * 1.2, 0.42, 1.15);
      this.persistentMat.uniforms.uAmbientTint.value.setRGB(ambientScale, ambientScale, ambientScale * 0.98);
      this.burstMat.uniforms.uAmbientTint.value.setRGB(ambientScale, ambientScale, ambientScale * 0.98);
    }
  }
}
