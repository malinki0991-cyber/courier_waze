import * as THREE from 'three';
import {
  FlyingObjectKind,
  FlyingObjectStateCode,
  GameSettings,
  PrimaryWeaponId,
  SecondaryWeaponId,
  VehicleKind,
} from './types';

export type SurfaceType =
  | 'forest'
  | 'grass'
  | 'dirt'
  | 'sand'
  | 'mud'
  | 'rubble'
  | 'concrete'
  | 'wood'
  | 'water'
  | 'snow';

export class SpatialAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private uiGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private indoorFilter: BiquadFilterNode | null = null;
  private indoorDryGain: GainNode | null = null;
  private indoorReverb: ConvolverNode | null = null;
  private indoorWetGain: GainNode | null = null;
  private isIndoors = false;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private riverGain: GainNode | null = null;
  private industrialHumGain: GainNode | null = null;
  private biomeKind: 'forest' | 'village' | 'industrial' | 'open' = 'open';
  private ewStaticGain: GainNode | null = null;
  private droneOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private enemyDroneOsc: OscillatorNode | null = null;
  private enemyDroneGain: GainNode | null = null;
  private enemyDronePanner: PannerNode | null = null;
  private heliGain: GainNode | null = null;
  private heliPanner: PannerNode | null = null;
  private heliLfo: OscillatorNode | null = null;
  private vehEngineOsc: OscillatorNode | null = null;
  private vehSubOsc: OscillatorNode | null = null;
  private vehFilter: BiquadFilterNode | null = null;
  private vehGain: GainNode | null = null;
  private musicNextStep = 0;
  private musicStepIdx = 0;
  private noiseBuffer: AudioBuffer | null = null;
  private nextChirpTime = 0;
  private initialized = false;
  private settings: GameSettings;

  constructor(settings: GameSettings) {
    this.settings = { ...settings };
  }

  public init(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.ambientGain = this.ctx.createGain();
    this.uiGain = this.ctx.createGain();
    this.radioGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();

    this.indoorFilter = this.ctx.createBiquadFilter();
    this.indoorFilter.type = 'lowpass';
    this.indoorFilter.frequency.value = 21500;
    this.indoorFilter.Q.value = 0.7;

    this.indoorDryGain = this.ctx.createGain();
    this.indoorDryGain.gain.value = 1.0;

    this.indoorWetGain = this.ctx.createGain();
    this.indoorWetGain.gain.value = 0.0;

    this.indoorReverb = this.ctx.createConvolver();
    this.indoorReverb.buffer = this.createRoomImpulseBuffer(0.42);

    this.masterGain.connect(this.ctx.destination);
    this.sfxGain.connect(this.indoorFilter);
    this.indoorFilter.connect(this.indoorDryGain);
    this.indoorDryGain.connect(this.masterGain);
    this.indoorFilter.connect(this.indoorReverb);
    this.indoorReverb.connect(this.indoorWetGain);
    this.indoorWetGain.connect(this.masterGain);

    this.ambientGain.connect(this.masterGain);
    this.uiGain.connect(this.masterGain);
    this.radioGain.connect(this.masterGain);
    this.musicGain.connect(this.masterGain);

    this.applyVolumes();
    this.noiseBuffer = this.createNoiseBuffer(3.0);

    this.setupAmbientWind();
    this.setupAmbientRain();
    this.setupAmbientRiver();
    this.setupIndustrialHum();
    this.setupEwStatic();
    this.setupDroneLoops();
    this.setupHelicopterLoop();
    this.setupVehicleEngineLoop();

    this.initialized = true;
  }

  private createRoomImpulseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const decay = Math.pow(1 - i / length, 2.8);
        data[i] = (Math.random() * 2 - 1) * decay * 0.45;
      }
    }
    return buffer;
  }

  public setIndoorAcoustic(inside: boolean): void {
    this.isIndoors = inside;
    if (!this.ctx || !this.indoorFilter || !this.indoorDryGain || !this.indoorWetGain) return;
    const now = this.ctx.currentTime;
    this.indoorFilter.frequency.setTargetAtTime(inside ? 2350 : 21500, now, 0.08);
    this.indoorDryGain.gain.setTargetAtTime(inside ? 0.88 : 1.0, now, 0.08);
    this.indoorWetGain.gain.setTargetAtTime(inside ? 0.22 : 0.0, now, 0.08);
  }

  public setBiomeAmbience(kind: 'forest' | 'village' | 'industrial' | 'open'): void {
    this.biomeKind = kind;
  }

  public updateSettings(settings: GameSettings): void {
    this.settings = { ...settings };
    this.applyVolumes();
  }

  public setMusicVolume(volume: number): void {
    this.settings.musicVolume = volume;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.radioGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.settings.masterVolume, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, now, 0.05);
    if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(this.settings.ambientVolume ?? 0.72, now, 0.06);
    }
    if (this.uiGain) {
      this.uiGain.gain.setTargetAtTime(this.settings.uiVolume ?? 0.8, now, 0.05);
    }
    this.radioGain.gain.setTargetAtTime(this.settings.radioVolume, now, 0.05);
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(this.settings.musicVolume ?? 0.42, now, 0.08);
    }
  }

  private createNoiseBuffer(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.15;
    }
    return buffer;
  }

  private setupAmbientWind(): void {
    const dest = this.ambientGain ?? this.sfxGain;
    if (!this.ctx || !this.noiseBuffer || !dest) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 340;
    this.windFilter.Q.value = 1.4;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.16;

    src.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(dest);
    src.start();
  }

  private setupAmbientRain(): void {
    const dest = this.ambientGain ?? this.sfxGain;
    if (!this.ctx || !this.noiseBuffer || !dest) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2100;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;

    src.connect(filter);
    filter.connect(this.rainGain);
    this.rainGain.connect(dest);
    src.start();
  }

  private setupAmbientRiver(): void {
    const dest = this.ambientGain ?? this.sfxGain;
    if (!this.ctx || !this.noiseBuffer || !dest) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 680;
    filter.Q.value = 0.7;

    this.riverGain = this.ctx.createGain();
    this.riverGain.gain.value = 0;

    src.connect(filter);
    filter.connect(this.riverGain);
    this.riverGain.connect(dest);
    src.start();
  }

  private setupIndustrialHum(): void {
    const dest = this.ambientGain ?? this.sfxGain;
    if (!this.ctx || !dest) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 50;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 140;
    this.industrialHumGain = this.ctx.createGain();
    this.industrialHumGain.gain.value = 0;
    osc.connect(f);
    f.connect(this.industrialHumGain);
    this.industrialHumGain.connect(dest);
    osc.start();
  }

  private setupEwStatic(): void {
    if (!this.ctx || !this.noiseBuffer || !this.radioGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    filter.Q.value = 2.8;

    this.ewStaticGain = this.ctx.createGain();
    this.ewStaticGain.gain.value = 0;

    src.connect(filter);
    filter.connect(this.ewStaticGain);
    this.ewStaticGain.connect(this.radioGain);
    src.start();
  }

  private setupDroneLoops(): void {
    if (!this.ctx || !this.sfxGain) return;

    this.droneOsc = this.ctx.createOscillator();
    this.droneOsc.type = 'sawtooth';
    this.droneOsc.frequency.value = 135;

    const droneFilter = this.ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 480;

    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0;

    this.droneOsc.connect(droneFilter);
    droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.sfxGain);
    this.droneOsc.start();

    this.enemyDroneOsc = this.ctx.createOscillator();
    this.enemyDroneOsc.type = 'sawtooth';
    this.enemyDroneOsc.frequency.value = 185;

    const enemyFilter = this.ctx.createBiquadFilter();
    enemyFilter.type = 'bandpass';
    enemyFilter.frequency.value = 540;
    enemyFilter.Q.value = 1.5;

    this.enemyDroneGain = this.ctx.createGain();
    this.enemyDroneGain.gain.value = 0;

    this.enemyDronePanner = this.ctx.createPanner();
    this.enemyDronePanner.panningModel = 'HRTF';
    this.enemyDronePanner.distanceModel = 'inverse';
    this.enemyDronePanner.refDistance = 8;
    this.enemyDronePanner.maxDistance = 90;
    this.enemyDronePanner.rolloffFactor = 1.4;

    this.enemyDroneOsc.connect(enemyFilter);
    enemyFilter.connect(this.enemyDroneGain);
    this.enemyDroneGain.connect(this.enemyDronePanner);
    this.enemyDronePanner.connect(this.sfxGain);
    this.enemyDroneOsc.start();
  }

  private setupHelicopterLoop(): void {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain) return;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;

    const chopGain = this.ctx.createGain();
    chopGain.gain.value = 0.55;

    this.heliLfo = this.ctx.createOscillator();
    this.heliLfo.type = 'sine';
    this.heliLfo.frequency.value = 11.5;
    const lfoDepth = this.ctx.createGain();
    lfoDepth.gain.value = 0.42;
    this.heliLfo.connect(lfoDepth);
    lfoDepth.connect(chopGain.gain);

    this.heliGain = this.ctx.createGain();
    this.heliGain.gain.value = 0;

    this.heliPanner = this.ctx.createPanner();
    this.heliPanner.panningModel = 'HRTF';
    this.heliPanner.distanceModel = 'inverse';
    this.heliPanner.refDistance = 24;
    this.heliPanner.maxDistance = 280;
    this.heliPanner.rolloffFactor = 0.9;

    noise.connect(filter);
    filter.connect(chopGain);
    chopGain.connect(this.heliGain);
    this.heliGain.connect(this.heliPanner);
    this.heliPanner.connect(this.sfxGain);

    noise.start();
    this.heliLfo.start();
  }

  private setupVehicleEngineLoop(): void {
    if (!this.ctx || !this.sfxGain) return;
    this.vehEngineOsc = this.ctx.createOscillator();
    this.vehEngineOsc.type = 'sawtooth';
    this.vehEngineOsc.frequency.value = 54;

    this.vehSubOsc = this.ctx.createOscillator();
    this.vehSubOsc.type = 'triangle';
    this.vehSubOsc.frequency.value = 27;

    this.vehFilter = this.ctx.createBiquadFilter();
    this.vehFilter.type = 'lowpass';
    this.vehFilter.frequency.value = 240;

    this.vehGain = this.ctx.createGain();
    this.vehGain.gain.value = 0;

    this.vehEngineOsc.connect(this.vehFilter);
    this.vehSubOsc.connect(this.vehFilter);
    this.vehFilter.connect(this.vehGain);
    this.vehGain.connect(this.sfxGain);

    this.vehEngineOsc.start();
    this.vehSubOsc.start();
  }

  public updateVehicleAudio(kind: VehicleKind | null, speedRatio: number): void {
    if (!this.ctx || this.ctx.state !== 'running' || !this.vehGain || !this.vehEngineOsc || !this.vehSubOsc || !this.vehFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!kind) {
      this.vehGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }
    const clamped = THREE.MathUtils.clamp(speedRatio, 0, 1.3);
    const baseFreq =
      kind === 'apc'
        ? 44
        : kind === 'truck'
        ? 48
        : kind === 'atv'
        ? 72
        : kind === 'heli'
        ? 110
        : 58;
    const targetFreq = baseFreq * (1 + clamped * (kind === 'heli' ? 0.45 : 1.15));
    this.vehEngineOsc.frequency.setTargetAtTime(targetFreq, now, 0.06);
    this.vehSubOsc.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.06);
    this.vehFilter.frequency.setTargetAtTime(kind === 'heli' ? 520 + clamped * 400 : 180 + clamped * 320, now, 0.08);
    this.vehGain.gain.setTargetAtTime(kind === 'heli' ? 0.18 : 0.14 + clamped * 0.08, now, 0.08);
  }

  public updateMusic(inCombat: boolean, isMenu: boolean): void {
    if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
    if ((this.settings.musicVolume ?? 0.42) <= 0.01) return;
    const now = this.ctx.currentTime;
    if (now < this.musicNextStep) return;

    const stepDur = inCombat ? 0.25 : isMenu ? 0.9 : 0.65;
    this.musicNextStep = now + stepDur;
    const step = this.musicStepIdx++;

    // D minor / Phrygian tactical motif
    const scale = [73.42, 77.78, 87.31, 98.0, 110.0, 116.54, 146.83];
    const bassPattern = inCombat ? [0, 0, 3, 0, 4, 1, 0, 5] : [0, 4, 2, 0];
    const noteHz = scale[bassPattern[step % bassPattern.length]];

    // Warm sub/pad pulse
    const osc = this.ctx.createOscillator();
    osc.type = inCombat ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(noteHz, now);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(inCombat ? 420 : 240, now);
    filter.frequency.exponentialRampToValueAtTime(110, now + stepDur * 0.95);

    const g = this.ctx.createGain();
    const peak = inCombat ? 0.14 : isMenu ? 0.09 : 0.07;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 1.15);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + stepDur * 1.2);

    // Subtle combat percussion tick & high tension shimmer on even beats
    if (inCombat && step % 2 === 0 && this.noiseBuffer) {
      const kick = this.ctx.createOscillator();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(92, now);
      kick.frequency.exponentialRampToValueAtTime(34, now + 0.12);
      const kg = this.ctx.createGain();
      kg.gain.setValueAtTime(0.16, now);
      kg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      kick.connect(kg);
      kg.connect(this.musicGain);
      kick.start(now);
      kick.stop(now + 0.15);
    } else if (step % 4 === 0) {
      const pad = this.ctx.createOscillator();
      pad.type = 'sine';
      pad.frequency.setValueAtTime(noteHz * 4, now);
      const pg = this.ctx.createGain();
      pg.gain.setValueAtTime(0.001, now);
      pg.gain.linearRampToValueAtTime(0.035, now + 0.25);
      pg.gain.exponentialRampToValueAtTime(0.0005, now + stepDur * 2.2);
      pad.connect(pg);
      pg.connect(this.musicGain);
      pad.start(now);
      pad.stop(now + stepDur * 2.25);
    }
  }

  public updateListenerAndEnvironment(
    listenerPos: THREE.Vector3,
    listenerForward: THREE.Vector3,
    listenerUp: THREE.Vector3,
    windStrength: number,
    rainIntensity: number,
    inForest: boolean,
    ewInterference: number,
    playerDroneActive: boolean,
    playerDroneSpeed: number,
    nearestEnemyDrone: { pos: THREE.Vector3; isFpv: boolean; distance: number } | null,
    heliPos: THREE.Vector3 | null,
    time: number,
    riverProximity = 0,
    isNight = false
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const listener = this.ctx.listener;

    if (listener.positionX) {
      listener.positionX.setTargetAtTime(listenerPos.x, now, 0.02);
      listener.positionY.setTargetAtTime(listenerPos.y, now, 0.02);
      listener.positionZ.setTargetAtTime(listenerPos.z, now, 0.02);
      listener.forwardX.setTargetAtTime(listenerForward.x, now, 0.02);
      listener.forwardY.setTargetAtTime(listenerForward.y, now, 0.02);
      listener.forwardZ.setTargetAtTime(listenerForward.z, now, 0.02);
      listener.upX.setTargetAtTime(listenerUp.x, now, 0.02);
      listener.upY.setTargetAtTime(listenerUp.y, now, 0.02);
      listener.upZ.setTargetAtTime(listenerUp.z, now, 0.02);
    }

    const indoorAtten = this.isIndoors ? 0.36 : 1.0;

    if (this.windFilter && this.windGain) {
      const gust = 0.5 + 0.5 * Math.sin(time * 0.45) * Math.cos(time * 0.21);
      const baseFreq = this.isIndoors ? 190 : inForest ? 620 : 280;
      this.windFilter.frequency.setTargetAtTime(baseFreq + gust * (inForest ? 340 : 240), now, 0.2);
      this.windGain.gain.setTargetAtTime(
        (0.08 + windStrength * 0.14 + (inForest ? 0.065 : 0)) * (0.7 + gust * 0.42) * indoorAtten,
        now,
        0.2
      );
    }

    if (this.rainGain) {
      const targetRain = this.settings.rainEnabled ? rainIntensity * 0.24 * (this.isIndoors ? 0.45 : 1.0) : 0;
      this.rainGain.gain.setTargetAtTime(targetRain, now, 0.3);
    }

    if (this.riverGain) {
      this.riverGain.gain.setTargetAtTime(THREE.MathUtils.clamp(riverProximity, 0, 1) * 0.19 * indoorAtten, now, 0.25);
    }

    if (this.industrialHumGain) {
      const targetHum = this.biomeKind === 'industrial' ? (this.isIndoors ? 0.036 : 0.022) : 0;
      this.industrialHumGain.gain.setTargetAtTime(targetHum, now, 0.4);
    }

    const ambDest = this.ambientGain ?? this.sfxGain;
    if ((inForest || this.biomeKind === 'village') && rainIntensity < 0.35 && time > this.nextChirpTime && ambDest && !this.isIndoors) {
      if (!isNight) {
        this.nextChirpTime = time + 2.1 + Math.random() * 4.2;
        if (this.biomeKind === 'village' && Math.random() < 0.32) {
          // Distant village rooster / rural crow harmonic
          const osc = this.ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.linearRampToValueAtTime(640, now + 0.12);
          osc.frequency.linearRampToValueAtTime(420, now + 0.28);
          const cg = this.ctx.createGain();
          cg.gain.setValueAtTime(0.001, now);
          cg.gain.linearRampToValueAtTime(0.022, now + 0.04);
          cg.gain.exponentialRampToValueAtTime(0.0005, now + 0.3);
          osc.connect(cg);
          cg.connect(ambDest);
          osc.start(now);
          osc.stop(now + 0.32);
        } else {
          const notes = 2 + Math.floor(Math.random() * 2);
          const baseF = 2150 + Math.random() * 1450;
          for (let n = 0; n < notes; n++) {
            const offset = n * (0.085 + Math.random() * 0.04);
            const osc = this.ctx.createOscillator();
            osc.type = 'sine';
            const nf = baseF * (1 + (n % 2 === 0 ? 0.14 : -0.09));
            osc.frequency.setValueAtTime(nf, now + offset);
            osc.frequency.exponentialRampToValueAtTime(nf * 1.24, now + offset + 0.045);
            osc.frequency.exponentialRampToValueAtTime(nf * 0.88, now + offset + 0.095);
            const cg = this.ctx.createGain();
            cg.gain.setValueAtTime(0.001, now + offset);
            cg.gain.linearRampToValueAtTime(0.024, now + offset + 0.018);
            cg.gain.exponentialRampToValueAtTime(0.0005, now + offset + 0.11);
            osc.connect(cg);
            cg.connect(ambDest);
            osc.start(now + offset);
            osc.stop(now + offset + 0.12);
          }
        }
      } else {
        // Distant forest night owl / nocturnal call
        this.nextChirpTime = time + 5.5 + Math.random() * 6.5;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(410, now);
        osc.frequency.linearRampToValueAtTime(340, now + 0.28);
        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(0.001, now);
        cg.gain.linearRampToValueAtTime(0.022, now + 0.06);
        cg.gain.exponentialRampToValueAtTime(0.0005, now + 0.34);
        osc.connect(cg);
        cg.connect(ambDest);
        osc.start(now);
        osc.stop(now + 0.36);
      }
    }

    if (this.ewStaticGain) {
      this.ewStaticGain.gain.setTargetAtTime(ewInterference * 0.15, now, 0.1);
    }

    if (this.droneGain && this.droneOsc) {
      this.droneGain.gain.setTargetAtTime(playerDroneActive ? 0.095 : 0, now, 0.08);
      this.droneOsc.frequency.setTargetAtTime(132 + Math.min(85, playerDroneSpeed * 4), now, 0.08);
    }

    if (this.enemyDroneGain && this.enemyDroneOsc && this.enemyDronePanner) {
      if (nearestEnemyDrone && nearestEnemyDrone.distance < 95) {
        const { pos, isFpv, distance } = nearestEnemyDrone;
        if (this.enemyDronePanner.positionX) {
          this.enemyDronePanner.positionX.setTargetAtTime(pos.x, now, 0.03);
          this.enemyDronePanner.positionY.setTargetAtTime(pos.y, now, 0.03);
          this.enemyDronePanner.positionZ.setTargetAtTime(pos.z, now, 0.03);
        }
        const pitch = isFpv ? 330 + Math.max(0, 1 - distance / 60) * 190 : 175;
        this.enemyDroneOsc.frequency.setTargetAtTime(pitch, now, 0.05);
        this.enemyDroneGain.gain.setTargetAtTime(isFpv ? 0.24 : 0.14, now, 0.05);
      } else {
        this.enemyDroneGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }

    if (this.heliGain && this.heliPanner) {
      if (heliPos) {
        if (this.heliPanner.positionX) {
          this.heliPanner.positionX.setTargetAtTime(heliPos.x, now, 0.04);
          this.heliPanner.positionY.setTargetAtTime(heliPos.y, now, 0.04);
          this.heliPanner.positionZ.setTargetAtTime(heliPos.z, now, 0.04);
        }
        this.heliGain.gain.setTargetAtTime(0.42, now, 0.25);
      } else {
        this.heliGain.gain.setTargetAtTime(0, now, 0.25);
      }
    }
  }

  private createSpatialDestination(pos?: THREE.Vector3): AudioNode {
    if (!this.ctx || !this.sfxGain) throw new Error('Audio not initialized');
    if (!pos) return this.sfxGain;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 8;
    panner.maxDistance = 240;
    panner.rolloffFactor = 1.1;
    panner.positionX.value = pos.x;
    panner.positionY.value = pos.y;
    panner.positionZ.value = pos.z;
    panner.connect(this.sfxGain);
    return panner;
  }

  public playGunshot(
    weaponOrPistol: boolean | PrimaryWeaponId | SecondaryWeaponId = false,
    pos?: THREE.Vector3,
    pitchJitter = 1
  ): void {
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);

    const weaponId =
      typeof weaponOrPistol === 'boolean' ? (weaponOrPistol ? 'pya' : 'ak12m') : weaponOrPistol;
    const isPistol = weaponId === 'pya' || weaponId === 'aps';
    const isSuppressed = weaponId === 'val';
    const isHeavy = weaponId === 'pkp' || weaponId === 'svd';

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const centerFreq = isSuppressed
      ? 2400
      : isPistol
      ? 1950
      : weaponId === 'svd'
      ? 1720
      : weaponId === 'pkp'
      ? 1240
      : 1520;
    filter.frequency.setValueAtTime(centerFreq * pitchJitter, now);
    filter.frequency.exponentialRampToValueAtTime(isSuppressed ? 620 : 240, now + (isPistol || isSuppressed ? 0.08 : 0.2));
    filter.Q.value = isSuppressed ? 1.8 : 0.85;

    const gain = this.ctx.createGain();
    const vol = isSuppressed ? 0.18 : pos ? (isHeavy ? 0.68 : 0.58) : isHeavy ? 0.58 : 0.48;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isSuppressed ? 0.075 : isPistol ? 0.12 : isHeavy ? 0.3 : 0.24));

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    noise.start(now, Math.random() * 0.5, 0.32);

    const osc = this.ctx.createOscillator();
    osc.type = isSuppressed ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime((isSuppressed ? 180 : isPistol ? 210 : isHeavy ? 120 : 155) * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (isSuppressed ? 0.055 : 0.09));

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(isSuppressed ? 0.16 : pos ? 0.36 : 0.34, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (isSuppressed ? 0.065 : 0.1));

    osc.connect(oscGain);
    oscGain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.11);

    if (!isPistol && !isSuppressed) {
      const echo = this.ctx.createBufferSource();
      echo.buffer = this.noiseBuffer;
      const echoFilter = this.ctx.createBiquadFilter();
      echoFilter.type = 'lowpass';
      echoFilter.frequency.setValueAtTime(isHeavy ? 640 : 520, now + 0.07);
      echoFilter.frequency.exponentialRampToValueAtTime(150, now + (isHeavy ? 0.72 : 0.52));

      const echoGain = this.ctx.createGain();
      echoGain.gain.setValueAtTime(0.001, now);
      echoGain.gain.setValueAtTime(pos ? 0.12 : isHeavy ? 0.2 : 0.15, now + 0.065);
      echoGain.gain.exponentialRampToValueAtTime(0.001, now + (isHeavy ? 0.74 : 0.52));

      echo.connect(echoFilter);
      echoFilter.connect(echoGain);
      echoGain.connect(dest);
      echo.start(now + 0.06, Math.random() * 0.7, 0.65);
    }
  }

  public playAutocannon(pos?: THREE.Vector3): void {
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.22);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.65, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(og);
    og.connect(dest);
    osc.start(now);
    osc.stop(now + 0.25);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(980, now);
    f.frequency.exponentialRampToValueAtTime(180, now + 0.36);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.58, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    noise.connect(f);
    f.connect(ng);
    ng.connect(dest);
    noise.start(now, Math.random() * 0.4, 0.4);
  }

  public playToggleClick(): void {
    const dest = this.uiGain ?? this.sfxGain;
    if (!this.ctx || !dest || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1420, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.03);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playReload(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const clickTimes = [0, 0.52, 1.02];
    const freqs = [960, 1280, 1650];
    clickTimes.forEach((offset, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freqs[idx], now + offset);
      osc.frequency.exponentialRampToValueAtTime(340, now + offset + 0.045);

      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.085, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.055);

      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.06);
    });
  }

  public playWeaponInspect(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [0, 0.35].forEach((offset, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 720 : 1120, now + offset);
      osc.frequency.exponentialRampToValueAtTime(280, now + offset + 0.035);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.055, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.045);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.05);
    });
  }

  public playFootstep(surface: SurfaceType, sprinting: boolean): void {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = surface === 'water' ? 'lowpass' : 'bandpass';
    const freq =
      surface === 'water'
        ? 1150
        : surface === 'snow'
        ? 1620
        : surface === 'sand'
        ? 1380
        : surface === 'mud'
        ? 390
        : surface === 'concrete'
        ? 1260
        : surface === 'wood'
        ? 410
        : surface === 'rubble'
        ? 980
        : surface === 'dirt'
        ? 500
        : surface === 'forest'
        ? 760
        : 610;
    filter.frequency.value = freq + (Math.random() - 0.5) * 180;
    filter.Q.value =
      surface === 'wood' ? 2.6 : surface === 'snow' || surface === 'sand' ? 1.8 : 1.4;

    const g = this.ctx.createGain();
    const vol =
      surface === 'water' || surface === 'mud'
        ? sprinting
          ? 0.2
          : 0.12
        : surface === 'snow' || surface === 'sand'
        ? sprinting
          ? 0.21
          : 0.13
        : sprinting
        ? 0.17
        : 0.095;
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(
      0.001,
      now +
        (surface === 'water' || surface === 'mud'
          ? 0.18
          : surface === 'snow' || surface === 'sand'
          ? 0.14
          : 0.095)
    );

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random() * 0.8, surface === 'water' ? 0.2 : 0.14);

    if (surface === 'wood' || surface === 'concrete') {
      const thud = this.ctx.createOscillator();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(surface === 'wood' ? 135 : 190, now);
      thud.frequency.exponentialRampToValueAtTime(48, now + 0.055);
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(sprinting ? 0.09 : 0.055, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      thud.connect(tg);
      tg.connect(this.sfxGain);
      thud.start(now);
      thud.stop(now + 0.065);
    } else if (surface === 'forest' || surface === 'grass') {
      // Crisp leaf / dry twig / grass blade rustle layer
      const rustle = this.ctx.createBufferSource();
      rustle.buffer = this.noiseBuffer;
      const rf = this.ctx.createBiquadFilter();
      rf.type = 'highpass';
      rf.frequency.value = surface === 'forest' ? 1950 : 2450;
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(sprinting ? 0.085 : 0.048, now);
      rg.gain.exponentialRampToValueAtTime(0.001, now + (surface === 'forest' ? 0.11 : 0.09));
      rustle.connect(rf);
      rf.connect(rg);
      rg.connect(this.sfxGain);
      rustle.start(now, Math.random() * 0.6, 0.12);
    }
  }

  public playFoliageRustle(intensity = 0.65, pos?: THREE.Vector3): void {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200 + Math.random() * 650, now);
    filter.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(THREE.MathUtils.clamp(intensity, 0.15, 1) * 0.075, now + 0.035);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(now, Math.random() * 0.7, 0.24);
  }

  public playExplosion(pos: THREE.Vector3, distant = false): void {
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);

    if (!distant) {
      const snap = this.ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const snapFilter = this.ctx.createBiquadFilter();
      snapFilter.type = 'bandpass';
      snapFilter.frequency.setValueAtTime(1600, now);
      snapFilter.frequency.exponentialRampToValueAtTime(220, now + 0.25);

      const snapGain = this.ctx.createGain();
      snapGain.gain.setValueAtTime(0.9, now);
      snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      snap.connect(snapFilter);
      snapFilter.connect(snapGain);
      snapGain.connect(dest);
      snap.start(now, 0, 0.3);
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(distant ? 320 : 920, now);
    filter.frequency.exponentialRampToValueAtTime(62, now + (distant ? 2.4 : 1.75));

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(distant ? 0.52 : 1.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (distant ? 2.5 : 1.85));

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    noise.start(now, 0, 2.6);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(108, now);
    sub.frequency.exponentialRampToValueAtTime(21, now + 0.85);
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(distant ? 0.45 : 0.95, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    sub.connect(subGain);
    subGain.connect(dest);
    sub.start(now);
    sub.stop(now + 0.95);

    if (!distant) {
      const debris = this.ctx.createBufferSource();
      debris.buffer = this.noiseBuffer;
      const dFilter = this.ctx.createBiquadFilter();
      dFilter.type = 'highpass';
      dFilter.frequency.setValueAtTime(1850, now + 0.15);
      const dGain = this.ctx.createGain();
      dGain.gain.setValueAtTime(0.001, now);
      dGain.gain.setValueAtTime(0.28, now + 0.16);
      dGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
      debris.connect(dFilter);
      dFilter.connect(dGain);
      dGain.connect(dest);
      debris.start(now + 0.14, 0.2, 1.15);
    }
  }

  public playThunder(): void {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + 2.6);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.45, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.8);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now, 0, 2.9);
  }

  public playBulletImpact(pos: THREE.Vector3): void {
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400 + Math.random() * 700;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(now, Math.random() * 0.5, 0.09);
  }

  public playGlassBreak(pos?: THREE.Vector3): void {
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.setValueAtTime(2900, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.4, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(f);
    f.connect(g);
    g.connect(dest);
    src.start(now, Math.random() * 0.3, 0.24);

    [2650, 3480, 4120].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq + Math.random() * 240, now + idx * 0.025);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.65, now + idx * 0.025 + 0.07);
      const og = this.ctx!.createGain();
      og.gain.setValueAtTime(0.09, now + idx * 0.025);
      og.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.025 + 0.08);
      osc.connect(og);
      og.connect(dest);
      osc.start(now + idx * 0.025);
      osc.stop(now + idx * 0.025 + 0.085);
    });
  }

  public playHitMarker(headshot = false): void {
    const dest = this.uiGain ?? this.sfxGain;
    if (!this.ctx || !dest || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(headshot ? 1780 : 1160, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 2360 : 720, now + 0.045);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playRadioSquelch(corrupted = false): void {
    if (!this.ctx || !this.radioGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = corrupted ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(corrupted ? 620 : 1080, now);
    osc.frequency.setValueAtTime(corrupted ? 410 : 1320, now + 0.05);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(g);
    g.connect(this.radioGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playPickup(): void {
    const dest = this.uiGain ?? this.sfxGain;
    if (!this.ctx || !dest || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.setValueAtTime(780, now + 0.06);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playLockerOpen(pos?: THREE.Vector3): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playClassAbility(): void {
    const dest = this.uiGain ?? this.sfxGain;
    if (!this.ctx || !dest || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    [440, 660, 880].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.045);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.09, now + i * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.14);
      osc.connect(g);
      g.connect(dest);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.15);
    });
  }

  public playDoorToggle(pos?: THREE.Vector3): void {
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(145, now + 0.18);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 540;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(f);
    f.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playWoodBreak(pos?: THREE.Vector3): void {
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(720, now);
    f.frequency.exponentialRampToValueAtTime(260, now + 0.22);
    f.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(f);
    f.connect(g);
    g.connect(dest);
    src.start(now, Math.random() * 0.4, 0.26);
  }

  public playMetalHit(pos?: THREE.Vector3): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(840 + Math.random() * 180, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playDigSoil(soil: 'dirt' | 'sand' | 'snow' | 'mud', pos?: THREE.Vector3): void {
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    const baseFreq =
      soil === 'sand' ? 1480 : soil === 'snow' ? 1750 : soil === 'mud' ? 420 : 680;
    f.frequency.setValueAtTime(baseFreq, now);
    f.frequency.exponentialRampToValueAtTime(baseFreq * 0.58, now + 0.19);
    f.Q.value = soil === 'mud' ? 2.1 : 1.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    src.connect(f);
    f.connect(g);
    g.connect(dest);
    src.start(now, Math.random() * 0.4, 0.24);

    // Metallic spade bite clink
    const clink = this.ctx.createOscillator();
    clink.type = 'triangle';
    clink.frequency.setValueAtTime(soil === 'snow' ? 420 : 690, now);
    clink.frequency.exponentialRampToValueAtTime(210, now + 0.08);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.09, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    clink.connect(cg);
    cg.connect(dest);
    clink.start(now);
    clink.stop(now + 0.1);
  }

  public playPlaceObject(pos?: THREE.Vector3): void {
    if (!this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.11);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.14);

    const latch = this.ctx.createOscillator();
    latch.type = 'sine';
    latch.frequency.setValueAtTime(920, now + 0.04);
    latch.frequency.setValueAtTime(1240, now + 0.08);
    const lg = this.ctx.createGain();
    lg.gain.setValueAtTime(0.08, now + 0.04);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    latch.connect(lg);
    lg.connect(dest);
    latch.start(now + 0.04);
    latch.stop(now + 0.15);
  }

  public playSwitchLight(on: boolean, pos?: THREE.Vector3): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(on ? 1180 : 760, now);
    osc.frequency.setValueAtTime(on ? 1560 : 520, now + 0.025);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playPropImpact(metal: boolean, pos?: THREE.Vector3): void {
    if (metal) {
      this.playMetalHit(pos);
    } else {
      this.playWoodBreak(pos);
    }
  }

  public playFlyingBuzzPulse(
    pos: THREE.Vector3,
    stateOrFalling: boolean | FlyingObjectStateCode,
    kind: FlyingObjectKind = 'geran'
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const dest = this.createSpatialDestination(pos);
    const mode: FlyingObjectStateCode =
      typeof stateOrFalling === 'boolean'
        ? stateOrFalling
          ? 'falling'
          : 'patrol'
        : stateOrFalling;

    const osc = this.ctx.createOscillator();
    osc.type = kind === 'geran' ? 'sawtooth' : 'triangle';

    if (mode === 'falling') {
      osc.frequency.setValueAtTime(450, now);
      osc.frequency.exponentialRampToValueAtTime(108, now + 0.34);
    } else if (mode === 'damaged') {
      // Irregular sputtering twin-stroke hum
      const base = kind === 'geran' ? 132 : 178;
      osc.frequency.setValueAtTime(base + Math.random() * 18, now);
      osc.frequency.setValueAtTime(base * 0.68, now + 0.11);
      osc.frequency.linearRampToValueAtTime(base * 1.08, now + 0.26);
    } else {
      const base = kind === 'geran' ? 142 : kind === 'recon_wing' ? 210 : 122;
      osc.frequency.setValueAtTime(base + Math.random() * 12, now);
      osc.frequency.linearRampToValueAtTime(base + 11, now + 0.28);
    }

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = mode === 'falling' ? 720 : mode === 'damaged' ? 420 : kind === 'geran' ? 350 : 480;
    filter.Q.value = mode === 'damaged' ? 2.8 : 2.0;

    const g = this.ctx.createGain();
    const vol = mode === 'falling' ? 0.17 : mode === 'damaged' ? 0.12 : 0.088;
    g.gain.setValueAtTime(vol, now);
    if (mode === 'damaged') {
      g.gain.setValueAtTime(vol * 0.35, now + 0.12);
      g.gain.setValueAtTime(vol * 0.95, now + 0.18);
    }
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc.connect(filter);
    filter.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  public dispose(): void {
    try {
      this.droneOsc?.stop();
      this.enemyDroneOsc?.stop();
      this.heliLfo?.stop();
      this.vehEngineOsc?.stop();
      this.vehSubOsc?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.initialized = false;
    this.ctx = null;
  }
}
