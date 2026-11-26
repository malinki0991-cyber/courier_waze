import * as THREE from 'three';
import { WorldCollisionData } from './terrain';
import { GameTextureSet } from './textures';

/**
 * Generic zero-GC O(1) Object Pool with swap-and-pop release
 * and automatic oldest-active recycling under mass-destruction load.
 */
export class ObjectPool<T> {
  private readonly allItems: T[] = [];
  private readonly freeStack: T[] = [];
  public readonly activeList: T[] = [];

  constructor(capacity: number, factory: (index: number) => T) {
    for (let i = 0; i < capacity; i++) {
      const item = factory(i);
      this.allItems.push(item);
      this.freeStack.push(item);
    }
  }

  public get capacity(): number {
    return this.allItems.length;
  }

  public get activeCount(): number {
    return this.activeList.length;
  }

  public acquire(): T | null {
    const item = this.freeStack.pop();
    if (item !== undefined) {
      this.activeList.push(item);
      return item;
    }
    return null;
  }

  /**
   * Acquires a free slot, or recycles the oldest active item (index 0)
   * when saturated so mass multiplayer explosions never allocate or fail.
   */
  public acquireOrRecycleOldest(): { item: T; recycled: boolean } {
    const free = this.freeStack.pop();
    if (free !== undefined) {
      this.activeList.push(free);
      return { item: free, recycled: false };
    }
    // Recycle oldest active slot in-place (rotate index 0 to end)
    const oldest = this.activeList.shift()!;
    this.activeList.push(oldest);
    return { item: oldest, recycled: true };
  }

  public releaseAt(activeIndex: number): T {
    const item = this.activeList[activeIndex];
    const lastIdx = this.activeList.length - 1;
    if (activeIndex !== lastIdx) {
      this.activeList[activeIndex] = this.activeList[lastIdx];
    }
    this.activeList.pop();
    this.freeStack.push(item);
    return item;
  }

  public releaseAll(onRelease?: (item: T) => void): void {
    while (this.activeList.length > 0) {
      const item = this.activeList.pop()!;
      onRelease?.(item);
      this.freeStack.push(item);
    }
  }

  public forEachItem(fn: (item: T) => void): void {
    for (let i = 0; i < this.allItems.length; i++) {
      fn(this.allItems[i]);
    }
  }
}

// ==================== POOLED SMOKE & DUST PARTICLE SYSTEM (1 DRAW CALL) ====================

export interface PooledSmokeParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  drag: number;
  gravity: number;
  r: number;
  g: number;
  b: number;
  rot: number;
  rotSpeed: number;
}

export interface PooledAdditiveParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  gravity: number;
  bounce: boolean;
  r: number;
  g: number;
  b: number;
}

interface PooledShockwave {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface PooledExplosionLight {
  light: THREE.PointLight;
  life: number;
  maxLife: number;
  baseIntensity: number;
}

const _poolColorTmp = new THREE.Color();

export class ExplosionVfxObjectPool {
  private scene: THREE.Scene;

  // 1. Pooled Normal-Blended Smoke & Dust Cloud Particles (1 draw call)
  private smokePool: ObjectPool<PooledSmokeParticle>;
  private smokeGeo: THREE.BufferGeometry;
  private smokeMat: THREE.ShaderMaterial;
  private smokePoints: THREE.Points;
  private sPos: Float32Array;
  private sColorAlpha: Float32Array;
  private sVisual: Float32Array; // scale, rotation

  // 2. Pooled Additive Fireball & Spark Particles (1 draw call)
  private addPool: ObjectPool<PooledAdditiveParticle>;
  private addGeo: THREE.BufferGeometry;
  private addMat: THREE.ShaderMaterial;
  private addPoints: THREE.Points;
  private aPos: Float32Array;
  private aColorAlpha: Float32Array;
  private aScale: Float32Array;

  // 3. Pooled Shockwave Rings (shared RingGeometry + pre-allocated meshes)
  private shockwaveGeo: THREE.RingGeometry;
  private shockwavePool: ObjectPool<PooledShockwave>;

  // 4. Pooled Explosion Flash PointLights (pre-allocated, bounded shader count)
  private lightPool: ObjectPool<PooledExplosionLight>;

  constructor(scene: THREE.Scene, textures: GameTextureSet, isSoftwareGl: boolean) {
    this.scene = scene;

    // --- 1. Smoke & Dust Object Pool ---
    const smokeCap = isSoftwareGl ? 160 : 320;
    this.smokePool = new ObjectPool<PooledSmokeParticle>(smokeCap, () => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      startScale: 1,
      endScale: 2,
      baseOpacity: 0.65,
      drag: 0,
      gravity: 0,
      r: 0.4,
      g: 0.4,
      b: 0.4,
      rot: 0,
      rotSpeed: 0,
    }));

    this.sPos = new Float32Array(smokeCap * 3);
    this.sColorAlpha = new Float32Array(smokeCap * 4);
    this.sVisual = new Float32Array(smokeCap * 2);

    this.smokeGeo = new THREE.BufferGeometry();
    const sPosAttr = new THREE.BufferAttribute(this.sPos, 3);
    sPosAttr.setUsage(THREE.DynamicDrawUsage);
    const sColAttr = new THREE.BufferAttribute(this.sColorAlpha, 4);
    sColAttr.setUsage(THREE.DynamicDrawUsage);
    const sVisAttr = new THREE.BufferAttribute(this.sVisual, 2);
    sVisAttr.setUsage(THREE.DynamicDrawUsage);
    this.smokeGeo.setAttribute('position', sPosAttr);
    this.smokeGeo.setAttribute('aColorAlpha', sColAttr);
    this.smokeGeo.setAttribute('aVisual', sVisAttr);
    this.smokeGeo.setDrawRange(0, 0);

    this.smokeMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: textures.smoke },
        uViewportH: { value: typeof window !== 'undefined' ? window.innerHeight : 900 },
        uAmbientTint: { value: new THREE.Color(0xffffff) },
        uFogColor: { value: new THREE.Color(0x8096a3) },
        uFogDensity: { value: 0.0046 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aColorAlpha;
        attribute vec2 aVisual;

        uniform float uViewportH;

        varying vec4 vColorAlpha;
        varying float vRot;
        varying float vDepth;

        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(0.35, -mvPosition.z);
          vDepth = dist;
          vColorAlpha = aColorAlpha;
          vRot = aVisual.y;

          gl_PointSize = clamp(aVisual.x * (uViewportH * 0.78) / dist, 1.5, 220.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uAmbientTint;
        uniform vec3 uFogColor;
        uniform float uFogDensity;

        varying vec4 vColorAlpha;
        varying float vRot;
        varying float vDepth;

        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float c = cos(vRot);
          float s = sin(vRot);
          vec2 rUv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + 0.5;
          if (rUv.x < 0.0 || rUv.x > 1.0 || rUv.y < 0.0 || rUv.y > 1.0) discard;

          vec4 tex = texture2D(uMap, rUv);
          float alpha = tex.a * vColorAlpha.a;
          if (alpha < 0.01) discard;

          vec3 col = tex.rgb * vColorAlpha.rgb * uAmbientTint;
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.smokePoints = new THREE.Points(this.smokeGeo, this.smokeMat);
    this.smokePoints.frustumCulled = false;
    this.smokePoints.renderOrder = 4;
    this.scene.add(this.smokePoints);

    // --- 2. Additive Fireball & Spark Object Pool ---
    const addCap = isSoftwareGl ? 110 : 240;
    this.addPool = new ObjectPool<PooledAdditiveParticle>(addCap, () => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.5,
      startScale: 0.3,
      endScale: 0.3,
      baseOpacity: 0.9,
      gravity: 0,
      bounce: false,
      r: 1,
      g: 0.6,
      b: 0.2,
    }));

    this.aPos = new Float32Array(addCap * 3);
    this.aColorAlpha = new Float32Array(addCap * 4);
    this.aScale = new Float32Array(addCap);

    this.addGeo = new THREE.BufferGeometry();
    const aPosAttr = new THREE.BufferAttribute(this.aPos, 3);
    aPosAttr.setUsage(THREE.DynamicDrawUsage);
    const aColAttr = new THREE.BufferAttribute(this.aColorAlpha, 4);
    aColAttr.setUsage(THREE.DynamicDrawUsage);
    const aScaleAttr = new THREE.BufferAttribute(this.aScale, 1);
    aScaleAttr.setUsage(THREE.DynamicDrawUsage);
    this.addGeo.setAttribute('position', aPosAttr);
    this.addGeo.setAttribute('aColorAlpha', aColAttr);
    this.addGeo.setAttribute('aScale', aScaleAttr);
    this.addGeo.setDrawRange(0, 0);

    this.addMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: textures.spark },
        uViewportH: { value: typeof window !== 'undefined' ? window.innerHeight : 900 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aColorAlpha;
        attribute float aScale;

        uniform float uViewportH;

        varying vec4 vColorAlpha;

        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(0.35, -mvPosition.z);
          vColorAlpha = aColorAlpha;
          gl_PointSize = clamp(aScale * (uViewportH * 0.78) / dist, 1.5, 220.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec4 vColorAlpha;

        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float alpha = tex.a * vColorAlpha.a;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(tex.rgb * vColorAlpha.rgb, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.addPoints = new THREE.Points(this.addGeo, this.addMat);
    this.addPoints.frustumCulled = false;
    this.addPoints.renderOrder = 5;
    this.scene.add(this.addPoints);

    // --- 3. Pooled Shockwave Rings ---
    this.shockwaveGeo = new THREE.RingGeometry(0.45, 0.95, 28);
    this.shockwavePool = new ObjectPool<PooledShockwave>(16, () => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd29a,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.scene.add(mesh);
      return { mesh, mat, life: 0, maxLife: 0.46, maxScale: 8 };
    });

    // --- 4. Pooled Explosion Flash Lights ---
    this.lightPool = new ObjectPool<PooledExplosionLight>(6, () => {
      const light = new THREE.PointLight(0xff8c36, 0, 30, 1.5);
      light.visible = false;
      this.scene.add(light);
      return { light, life: 0, maxLife: 0.36, baseIntensity: 13 };
    });
  }

  public spawnSmoke(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
    startScale: number,
    endScale: number,
    maxLife: number,
    baseOpacity = 0.65,
    drag = 0.25,
    gravity = 0
  ): void {
    const { item } = this.smokePool.acquireOrRecycleOldest();
    _poolColorTmp.setHex(colorHex);
    item.x = x;
    item.y = y;
    item.z = z;
    item.vx = vx;
    item.vy = vy;
    item.vz = vz;
    item.life = 0;
    item.maxLife = Math.max(0.05, maxLife);
    item.startScale = startScale;
    item.endScale = endScale;
    item.baseOpacity = baseOpacity;
    item.drag = drag;
    item.gravity = gravity;
    item.r = _poolColorTmp.r;
    item.g = _poolColorTmp.g;
    item.b = _poolColorTmp.b;
    item.rot = Math.random() * Math.PI * 2;
    item.rotSpeed = (Math.random() - 0.5) * 1.1;
  }

  public spawnFireball(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
    startScale: number,
    endScale: number,
    maxLife: number,
    baseOpacity = 0.94
  ): void {
    const { item } = this.addPool.acquireOrRecycleOldest();
    _poolColorTmp.setHex(colorHex);
    item.x = x;
    item.y = y;
    item.z = z;
    item.vx = vx;
    item.vy = vy;
    item.vz = vz;
    item.life = 0;
    item.maxLife = Math.max(0.05, maxLife);
    item.startScale = startScale;
    item.endScale = endScale;
    item.baseOpacity = baseOpacity;
    item.gravity = 0;
    item.bounce = false;
    item.r = _poolColorTmp.r;
    item.g = _poolColorTmp.g;
    item.b = _poolColorTmp.b;
  }

  public spawnSpark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
    scale: number,
    maxLife: number,
    baseOpacity = 0.95
  ): void {
    const { item } = this.addPool.acquireOrRecycleOldest();
    _poolColorTmp.setHex(colorHex);
    item.x = x;
    item.y = y;
    item.z = z;
    item.vx = vx;
    item.vy = vy;
    item.vz = vz;
    item.life = 0;
    item.maxLife = Math.max(0.05, maxLife);
    item.startScale = scale;
    item.endScale = scale * 0.72;
    item.baseOpacity = baseOpacity;
    item.gravity = 20;
    item.bounce = true;
    item.r = _poolColorTmp.r;
    item.g = _poolColorTmp.g;
    item.b = _poolColorTmp.b;
  }

  public spawnShockwave(x: number, y: number, z: number, maxScale: number, maxLife = 0.46): void {
    const { item } = this.shockwavePool.acquireOrRecycleOldest();
    item.life = 0;
    item.maxLife = maxLife;
    item.maxScale = maxScale;
    item.mesh.position.set(x, y, z);
    item.mesh.scale.setScalar(0.6);
    item.mat.opacity = 0.75;
    item.mesh.visible = true;
  }

  public spawnExplosionLight(
    x: number,
    y: number,
    z: number,
    radius: number,
    baseIntensity = 13,
    maxLife = 0.36
  ): void {
    const { item } = this.lightPool.acquireOrRecycleOldest();
    item.life = 0;
    item.maxLife = maxLife;
    item.baseIntensity = baseIntensity;
    item.light.position.set(x, y, z);
    item.light.distance = radius * 3.0;
    item.light.intensity = baseIntensity;
    item.light.visible = true;
  }

  /**
   * Spawns full pooled explosion burst: flash light, shockwave ring, sparks, fireballs,
   * thick soot smoke and billowing lingering dust clouds — with ZERO allocations.
   */
  public spawnExplosionBurst(pos: THREE.Vector3, groundY: number, radius: number): void {
    this.spawnExplosionLight(pos.x, Math.max(groundY + 1.2, pos.y + 0.8), pos.z, radius, 13, 0.36);
    this.spawnShockwave(pos.x, groundY + 0.25, pos.z, radius * 1.12, 0.46);

    // 16 pooled sparks
    for (let s = 0; s < 16; s++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 6 + Math.random() * 14;
      this.spawnSpark(
        pos.x,
        pos.y + 0.35,
        pos.z,
        Math.cos(ang) * spd,
        5 + Math.random() * 11,
        Math.sin(ang) * spd,
        s % 3 === 0 ? 0xffe49e : 0xff7a2e,
        0.32 + Math.random() * 0.28,
        0.55 + Math.random() * 0.55,
        0.95
      );
    }

    // 6 pooled fireballs + 14 pooled smoke & post-blast billowing dust clouds
    for (let i = 0; i < 6; i++) {
      this.spawnFireball(
        pos.x + (Math.random() - 0.5) * 2.2,
        pos.y + 0.45 + Math.random() * 1.2,
        pos.z + (Math.random() - 0.5) * 2.2,
        (Math.random() - 0.5) * 4.2,
        3.5 + Math.random() * 3.0,
        (Math.random() - 0.5) * 4.2,
        i % 2 === 0 ? 0xffae42 : 0xff5a1f,
        2.5,
        6.0,
        0.52 + Math.random() * 0.25,
        0.94
      );
    }

    for (let i = 0; i < 14; i++) {
      const isLowDust = i >= 8;
      const ang = Math.random() * Math.PI * 2;
      const spd = isLowDust ? 2.4 + Math.random() * 3.4 : 1.0 + Math.random() * 2.2;
      this.spawnSmoke(
        pos.x + (Math.random() - 0.5) * 2.6,
        isLowDust ? groundY + 0.35 + Math.random() * 0.7 : pos.y + 0.6 + Math.random() * 1.5,
        pos.z + (Math.random() - 0.5) * 2.6,
        Math.cos(ang) * spd,
        isLowDust ? 0.55 + Math.random() * 0.9 : 2.3 + Math.random() * 2.8,
        Math.sin(ang) * spd,
        isLowDust ? 0x7e7668 : i < 4 ? 0x3b3b38 : 0x565550,
        isLowDust ? 1.8 : 2.1,
        isLowDust ? 6.8 : 7.8,
        isLowDust ? 4.8 + Math.random() * 3.0 : 3.2 + Math.random() * 1.8,
        isLowDust ? 0.52 : 0.74,
        isLowDust ? 0.95 : 0.32,
        isLowDust ? 0.12 : 0
      );
    }
  }

  public update(
    dt: number,
    collisions: WorldCollisionData,
    walkableHeightFn: (x: number, z: number, refY: number, col: WorldCollisionData) => { y: number },
    viewportHeight: number
  ): void {
    // Sync fog & ambient lighting from scene
    this.smokeMat.uniforms.uViewportH.value = viewportHeight;
    this.addMat.uniforms.uViewportH.value = viewportHeight;
    const fog = this.scene.fog;
    if (fog instanceof THREE.FogExp2) {
      this.smokeMat.uniforms.uFogColor.value.copy(fog.color);
      this.smokeMat.uniforms.uFogDensity.value = fog.density;
      const lum = fog.color.r * 0.299 + fog.color.g * 0.587 + fog.color.b * 0.114;
      const amb = THREE.MathUtils.clamp(0.55 + lum * 1.05, 0.45, 1.15);
      this.smokeMat.uniforms.uAmbientTint.value.setRGB(amb, amb, amb);
    }

    // 1. Step Smoke & Dust Pool -> Pack contiguous GPU attributes
    const sActive = this.smokePool.activeList;
    for (let i = sActive.length - 1; i >= 0; i--) {
      const p = sActive[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.smokePool.releaseAt(i);
        continue;
      }
      if (p.drag > 0) {
        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vz *= damp;
      }
      if (p.gravity !== 0) {
        p.vy -= p.gravity * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.rotSpeed * dt;
    }

    const sCount = sActive.length;
    for (let i = 0; i < sCount; i++) {
      const p = sActive[i];
      const t = p.life / p.maxLife;
      const scale = p.startScale + (p.endScale - p.startScale) * t;
      const fadeIn = t < 0.08 ? t / 0.08 : 1;
      const alpha = fadeIn * (1 - t) * p.baseOpacity;

      const i3 = i * 3;
      const i4 = i * 4;
      const i2 = i * 2;
      this.sPos[i3 + 0] = p.x;
      this.sPos[i3 + 1] = p.y;
      this.sPos[i3 + 2] = p.z;

      this.sColorAlpha[i4 + 0] = p.r;
      this.sColorAlpha[i4 + 1] = p.g;
      this.sColorAlpha[i4 + 2] = p.b;
      this.sColorAlpha[i4 + 3] = alpha;

      this.sVisual[i2 + 0] = scale;
      this.sVisual[i2 + 1] = p.rot;
    }
    this.smokeGeo.setDrawRange(0, sCount);
    if (sCount > 0) {
      (this.smokeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.smokeGeo.attributes.aColorAlpha as THREE.BufferAttribute).needsUpdate = true;
      (this.smokeGeo.attributes.aVisual as THREE.BufferAttribute).needsUpdate = true;
    }

    // 2. Step Additive Fireball & Spark Pool -> Pack contiguous GPU attributes
    const aActive = this.addPool.activeList;
    for (let i = aActive.length - 1; i >= 0; i--) {
      const p = aActive[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.addPool.releaseAt(i);
        continue;
      }
      if (p.gravity !== 0) {
        p.vy -= p.gravity * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.bounce) {
        const gy = walkableHeightFn(p.x, p.z, p.y + 0.3, collisions).y;
        if (p.y < gy + 0.08) {
          p.y = gy + 0.08;
          p.vy = Math.abs(p.vy) * 0.42;
          p.vx *= 0.65;
          p.vz *= 0.65;
        }
      }
    }

    const aCount = aActive.length;
    for (let i = 0; i < aCount; i++) {
      const p = aActive[i];
      const t = p.life / p.maxLife;
      const scale = p.startScale + (p.endScale - p.startScale) * t;
      const alpha = (1 - t) * p.baseOpacity;

      const i3 = i * 3;
      const i4 = i * 4;
      this.aPos[i3 + 0] = p.x;
      this.aPos[i3 + 1] = p.y;
      this.aPos[i3 + 2] = p.z;

      this.aColorAlpha[i4 + 0] = p.r;
      this.aColorAlpha[i4 + 1] = p.g;
      this.aColorAlpha[i4 + 2] = p.b;
      this.aColorAlpha[i4 + 3] = alpha;

      this.aScale[i] = scale;
    }
    this.addGeo.setDrawRange(0, aCount);
    if (aCount > 0) {
      (this.addGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.addGeo.attributes.aColorAlpha as THREE.BufferAttribute).needsUpdate = true;
      (this.addGeo.attributes.aScale as THREE.BufferAttribute).needsUpdate = true;
    }

    // 3. Step Shockwave Ring Pool
    const swActive = this.shockwavePool.activeList;
    for (let i = swActive.length - 1; i >= 0; i--) {
      const sw = swActive[i];
      sw.life += dt;
      if (sw.life >= sw.maxLife) {
        sw.mesh.visible = false;
        this.shockwavePool.releaseAt(i);
        continue;
      }
      const t = sw.life / sw.maxLife;
      const scale = THREE.MathUtils.lerp(0.6, sw.maxScale, Math.sqrt(t));
      sw.mesh.scale.setScalar(scale);
      sw.mat.opacity = (1 - t) * 0.72;
    }

    // 4. Step Explosion Light Pool
    const lActive = this.lightPool.activeList;
    for (let i = lActive.length - 1; i >= 0; i--) {
      const el = lActive[i];
      el.life += dt;
      if (el.life >= el.maxLife) {
        el.light.intensity = 0;
        el.light.visible = false;
        this.lightPool.releaseAt(i);
      } else {
        const k = 1 - el.life / el.maxLife;
        el.light.intensity = el.baseIntensity * k * k;
      }
    }
  }

  public releaseAll(): void {
    this.smokePool.releaseAll();
    this.smokeGeo.setDrawRange(0, 0);

    this.addPool.releaseAll();
    this.addGeo.setDrawRange(0, 0);

    this.shockwavePool.releaseAll((sw) => {
      sw.mesh.visible = false;
    });
    this.lightPool.releaseAll((el) => {
      el.light.intensity = 0;
      el.light.visible = false;
    });
  }

  public dispose(): void {
    this.releaseAll();
    this.scene.remove(this.smokePoints);
    this.smokeGeo.dispose();
    this.smokeMat.dispose();

    this.scene.remove(this.addPoints);
    this.addGeo.dispose();
    this.addMat.dispose();

    this.shockwavePool.forEachItem((sw) => {
      this.scene.remove(sw.mesh);
      sw.mat.dispose();
    });
    this.shockwaveGeo.dispose();

    this.lightPool.forEachItem((el) => {
      this.scene.remove(el.light);
    });
  }
}
