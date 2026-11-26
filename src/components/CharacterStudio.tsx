import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Camera,
  Check,
  Crosshair,
  Eye,
  Lock,
  Play,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ACCESSORY_STYLE_OPTIONS,
  BACKPACK_STYLE_OPTIONS,
  BALACLAVA_STYLE_OPTIONS,
  BODY_BUILD_OPTIONS,
  BOOTS_STYLE_OPTIONS,
  CAMO_PATTERN_OPTIONS,
  CHARACTER_CLASSES,
  CHEST_RIG_STYLE_OPTIONS,
  EYEWEAR_STYLE_OPTIONS,
  FACE_TYPE_OPTIONS,
  FACIAL_DETAIL_OPTIONS,
  GEAR_SCHEME_OPTIONS,
  GLOVES_STYLE_OPTIONS,
  HAIR_COLOR_OPTIONS,
  HAIR_STYLE_OPTIONS,
  HEADSET_STYLE_OPTIONS,
  HEADWEAR_STYLE_OPTIONS,
  HELMET_STYLE_OPTIONS,
  KNEEPAD_STYLE_OPTIONS,
  PANTS_STYLE_OPTIONS,
  POUCH_STYLE_OPTIONS,
  RADIO_STYLE_OPTIONS,
  SKIN_TONE_OPTIONS,
  STUDIO_ANIMATIONS,
  STUDIO_CAMERA_PRESETS,
  TOP_STYLE_OPTIONS,
  VEST_STYLE_OPTIONS,
  type CharacterClassId,
  type CharacterCustomization,
  type CharacterOptionMeta,
  type StudioAnimationId,
  type StudioCameraPresetId,
  characterFingerprint,
  computeCharacterStats,
  enforceSlotCompatibility,
} from '../shared/character';
import {
  GADGETS,
  OPTICS,
  PRIMARY_WEAPONS,
  SECONDARY_WEAPONS,
  syncLoadoutWithCharacter,
} from '../game/catalog';
import { buildDetailedSoldierRig, type BuiltSoldierRig } from '../game/characterBuilder';
import type { PlayerLoadout, SaveProgress } from '../game/types';

type StudioTabId =
  | 'class'
  | 'appearance'
  | 'clothing'
  | 'head'
  | 'armor'
  | 'pack'
  | 'weapons'
  | 'presets';

const STUDIO_TABS: { id: StudioTabId; label: string }[] = [
  { id: 'class', label: 'Класс' },
  { id: 'appearance', label: 'Внешность' },
  { id: 'clothing', label: 'Одежда' },
  { id: 'head', label: 'Голова' },
  { id: 'armor', label: 'Броня' },
  { id: 'pack', label: 'Рюкзак' },
  { id: 'weapons', label: 'Оружие' },
  { id: 'presets', label: 'Комплекты' },
];

const CAMERA_PRESETS: Record<
  StudioCameraPresetId,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  full: { pos: [0.65, 1.25, 2.75], target: [0, 0.94, 0] },
  front: { pos: [0, 1.15, 2.45], target: [0, 0.96, 0] },
  back: { pos: [0, 1.2, -2.45], target: [0, 0.96, 0] },
  side: { pos: [2.4, 1.15, 0.15], target: [0, 0.96, 0] },
  head: { pos: [0.34, 1.72, 0.95], target: [0, 1.66, 0.02] },
  torso: { pos: [0.55, 1.32, 1.38], target: [0, 1.24, 0] },
  legs: { pos: [0.58, 0.54, 1.48], target: [0, 0.44, 0] },
};

interface CharacterStudioProps {
  save: SaveProgress;
  onApplyLoadout: (loadout: PlayerLoadout) => void;
  onSavePreset: (slotIndex: number, loadout: PlayerLoadout) => void;
  onBack?: () => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoft = /swiftshader|llvmpipe|software/i.test(rendererStr);
    const lose = gl.getExtension('WEBGL_lose_context');
    lose?.loseContext();
    return isSoft;
  } catch {
    return true;
  }
}

export const CharacterStudio: React.FC<CharacterStudioProps> = ({
  save,
  onApplyLoadout,
  onSavePreset,
}) => {
  const initialSynced = useMemo(() => syncLoadoutWithCharacter(save.activeLoadout), [save.activeLoadout]);
  const [draft, setDraft] = useState<PlayerLoadout>(initialSynced);
  const [activeTab, setActiveTab] = useState<StudioTabId>('class');
  const [activeAnim, setActiveAnim] = useState<StudioAnimationId>('stance');
  const [cameraPreset, setCameraPreset] = useState<StudioCameraPresetId>('full');
  const [selectedPresetSlot, setSelectedPresetSlot] = useState<number>(0);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState<boolean>(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<BuiltSoldierRig | null>(null);
  const soldierAnchorRef = useRef<THREE.Group | null>(null);
  const animRef = useRef<StudioAnimationId>(activeAnim);
  const cameraLerpRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(...CAMERA_PRESETS.full.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.full.target),
  });
  const zoomDeltaRef = useRef<number>(0);

  animRef.current = activeAnim;

  useEffect(() => {
    setDraft(syncLoadoutWithCharacter(save.activeLoadout));
  }, [save.activeLoadout]);

  const char: CharacterCustomization = useMemo(
    () => draft.character ?? CHARACTER_CLASSES.assault.defaultCharacter,
    [draft.character]
  );

  const charFingerprint = useMemo(
    () => `${characterFingerprint(char)}:${draft.primary}:${draft.optic}`,
    [char, draft.primary, draft.optic]
  );

  const stats = useMemo(() => computeCharacterStats(char), [char]);
  const classSpec = CHARACTER_CLASSES[char.classId] ?? CHARACTER_CLASSES.assault;

  const isUnlocked = (prefix: string, id: string, unlockLevel: number): boolean =>
    save.level >= unlockLevel || save.unlockedItems.includes(`${prefix}:${id}`);

  const showToast = (msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => {
      setStatusToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const updateChar = (patch: Partial<CharacterCustomization>, resetHeadwearNotice?: boolean) => {
    setDraft((prev) => {
      const curChar = prev.character ?? CHARACTER_CLASSES.assault.defaultCharacter;
      const merged = enforceSlotCompatibility({ ...curChar, ...patch });
      if (resetHeadwearNotice && patch.helmet && patch.helmet !== 'none' && curChar.headwear !== 'none') {
        showToast('Головной убор снят: надет шлем');
      }
      return syncLoadoutWithCharacter({ ...prev, character: merged });
    });
  };

  const handleSelectClass = (classId: CharacterClassId) => {
    const spec = CHARACTER_CLASSES[classId];
    const nextLoadout = syncLoadoutWithCharacter({
      ...draft,
      name: spec.name,
      primary: isUnlocked('primary', spec.defaultPrimary, PRIMARY_WEAPONS[spec.defaultPrimary].unlockLevel)
        ? spec.defaultPrimary
        : draft.primary,
      secondary: isUnlocked(
        'secondary',
        spec.defaultSecondary,
        SECONDARY_WEAPONS[spec.defaultSecondary].unlockLevel
      )
        ? spec.defaultSecondary
        : draft.secondary,
      optic: isUnlocked('optic', spec.defaultOptic, OPTICS[spec.defaultOptic].unlockLevel)
        ? spec.defaultOptic
        : draft.optic,
      gadget: isUnlocked('gadget', spec.defaultGadget, GADGETS[spec.defaultGadget].unlockLevel)
        ? spec.defaultGadget
        : draft.gadget,
      character: { ...spec.defaultCharacter },
    });
    setDraft(nextLoadout);
    showToast(`Выбран класс: ${spec.name}`);
  };

  const focusCameraPreset = (presetId: StudioCameraPresetId) => {
    setCameraPreset(presetId);
    const p = CAMERA_PRESETS[presetId];
    cameraLerpRef.current = {
      active: true,
      pos: new THREE.Vector3(...p.pos),
      target: new THREE.Vector3(...p.target),
    };
  };

  // ── Mount Three.js Studio Scene ────────────────────────────────────────────
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const isSoftGl = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftGl,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftGl ? 1 : 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 560);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c110e);
    scene.fog = new THREE.FogExp2(0x0c110e, 0.055);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      36,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 560),
      0.1,
      40
    );
    camera.position.set(...CAMERA_PRESETS.full.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.full.target);
    controls.enableDamping = !isSoftGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 0.72;
    controls.maxDistance = 4.2;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.addEventListener('start', () => {
      cameraLerpRef.current.active = false;
    });
    controls.update();

    // Three-point Studio Lighting
    const hemi = new THREE.HemisphereLight(0xcfdce0, 0x1a221c, 0.75);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.1);
    keyLight.position.set(2.4, 3.8, 3.2);
    if (!isSoftGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 12;
      keyLight.shadow.camera.left = -1.8;
      keyLight.shadow.camera.right = 1.8;
      keyLight.shadow.camera.top = 2.4;
      keyLight.shadow.camera.bottom = -0.5;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x9dc2d9, 0.85);
    fillLight.position.set(-2.8, 1.9, 1.5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x7be495, 1.15);
    rimLight.position.set(-1.2, 2.6, -2.8);
    scene.add(rimLight);

    // Studio Turntable Platform & Floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(9, 48),
      new THREE.MeshStandardMaterial({ color: 0x0d120f, roughness: 0.92, metalness: 0.08 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const pedestalGroup = new THREE.Group();
    const basePlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.82, 0.92, 0.07, 40),
      new THREE.MeshStandardMaterial({ color: 0x1a211c, roughness: 0.55, metalness: 0.45 })
    );
    basePlinth.position.y = 0.035;
    basePlinth.receiveShadow = true;

    const topPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.74, 0.76, 0.025, 40),
      new THREE.MeshStandardMaterial({ color: 0x242c26, roughness: 0.68, metalness: 0.3 })
    );
    topPlate.position.y = 0.075;
    topPlate.receiveShadow = true;

    const glowRing = new THREE.Mesh(
      new THREE.RingGeometry(0.745, 0.768, 48),
      new THREE.MeshBasicMaterial({ color: 0x7be495, side: THREE.DoubleSide })
    );
    glowRing.rotation.x = -Math.PI / 2;
    glowRing.position.y = 0.089;

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.47, 40),
      new THREE.MeshBasicMaterial({ color: 0x3b4d40, side: THREE.DoubleSide })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.089;

    pedestalGroup.add(basePlinth, topPlate, glowRing, innerRing);
    scene.add(pedestalGroup);

    const soldierAnchor = new THREE.Group();
    soldierAnchor.position.set(0, 0.088, 0);
    scene.add(soldierAnchor);
    soldierAnchorRef.current = soldierAnchor;

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = Math.max(1, container.clientHeight || 560);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let disposed = false;
    let rafId = 0;
    let lastTime = performance.now();

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (cameraLerpRef.current.active) {
        camera.position.lerp(cameraLerpRef.current.pos, Math.min(1, dt * 6.5));
        controls.target.lerp(cameraLerpRef.current.target, Math.min(1, dt * 6.5));
        if (camera.position.distanceTo(cameraLerpRef.current.pos) < 0.015) {
          cameraLerpRef.current.active = false;
        }
      }

      if (zoomDeltaRef.current !== 0) {
        const dir = new THREE.Vector3().subVectors(camera.position, controls.target);
        const curDist = dir.length();
        const nextDist = THREE.MathUtils.clamp(curDist + zoomDeltaRef.current, 0.72, 4.2);
        dir.normalize().multiplyScalar(nextDist);
        camera.position.copy(controls.target).add(dir);
        zoomDeltaRef.current = 0;
      }

      rigRef.current?.studioAnim?.update(dt);
      controls.update();
      renderer.render(scene, camera);

      if (isSoftGl) {
        setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(tick);
        }, 16);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      if (rigRef.current) {
        soldierAnchor.remove(rigRef.current.root);
        rigRef.current.disposeResources();
        rigRef.current = null;
      }
      soldierAnchorRef.current = null;
      controls.dispose();
      envTarget.dispose();
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // ── Rebuild 3D Character Rig live when customization / weapon changes ──────
  useEffect(() => {
    const anchor = soldierAnchorRef.current;
    if (!anchor) return;

    if (rigRef.current) {
      anchor.remove(rigRef.current.root);
      rigRef.current.disposeResources();
      rigRef.current = null;
    }

    const built = buildDetailedSoldierRig({
      customization: char,
      weapon: draft.primary,
      optic: draft.optic,
      isAlly: true,
      withAnimationMixer: true,
    });
    built.studioAnim?.play(animRef.current, 0.01);
    anchor.add(built.root);
    rigRef.current = built;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [charFingerprint]);

  // ── Switch Animation Smoothly ──────────────────────────────────────────────
  useEffect(() => {
    rigRef.current?.studioAnim?.play(activeAnim, 0.25);
  }, [activeAnim]);

  const equippedInspectorRows: {
    label: string;
    valueName: string;
    cameraZone: StudioCameraPresetId;
    onClear?: () => void;
  }[] = useMemo(() => {
    const findName = <T extends string>(list: CharacterOptionMeta<T>[], id: T) =>
      list.find((o) => o.id === id)?.name ?? String(id);

    const rows: {
      label: string;
      valueName: string;
      cameraZone: StudioCameraPresetId;
      onClear?: () => void;
    }[] = [
      {
        label: 'Камуфляж',
        valueName: findName(CAMO_PATTERN_OPTIONS, char.camoPattern),
        cameraZone: 'full',
      },
      {
        label: 'Верх / низ',
        valueName: `${findName(TOP_STYLE_OPTIONS, char.top)} · ${findName(PANTS_STYLE_OPTIONS, char.pants)}`,
        cameraZone: 'torso',
      },
    ];

    if (char.helmet !== 'none') {
      rows.push({
        label: 'Шлем',
        valueName: findName(HELMET_STYLE_OPTIONS, char.helmet),
        cameraZone: 'head',
        onClear: () => updateChar({ helmet: 'none' }),
      });
    }
    if (char.headwear !== 'none') {
      rows.push({
        label: 'Головной убор',
        valueName: findName(HEADWEAR_STYLE_OPTIONS, char.headwear),
        cameraZone: 'head',
        onClear: () => updateChar({ headwear: 'none' }),
      });
    }
    if (char.balaclava !== 'none') {
      rows.push({
        label: 'Маска',
        valueName: findName(BALACLAVA_STYLE_OPTIONS, char.balaclava),
        cameraZone: 'head',
        onClear: () => updateChar({ balaclava: 'none' }),
      });
    }
    if (char.eyewear !== 'none') {
      rows.push({
        label: 'Оптика / ПНВ',
        valueName: findName(EYEWEAR_STYLE_OPTIONS, char.eyewear),
        cameraZone: 'head',
        onClear: () => updateChar({ eyewear: 'none' }),
      });
    }
    if (char.headset !== 'none') {
      rows.push({
        label: 'Гарнитура',
        valueName: findName(HEADSET_STYLE_OPTIONS, char.headset),
        cameraZone: 'head',
        onClear: () => updateChar({ headset: 'none' }),
      });
    }
    if (char.vest !== 'none') {
      rows.push({
        label: 'Бронежилет',
        valueName: findName(VEST_STYLE_OPTIONS, char.vest),
        cameraZone: 'torso',
        onClear: () => updateChar({ vest: 'none' }),
      });
    }
    if (char.chestRig !== 'none') {
      rows.push({
        label: 'Нагрудник',
        valueName: findName(CHEST_RIG_STYLE_OPTIONS, char.chestRig),
        cameraZone: 'torso',
        onClear: () => updateChar({ chestRig: 'none' }),
      });
    }
    if (char.backpack !== 'none') {
      rows.push({
        label: 'Рюкзак',
        valueName: findName(BACKPACK_STYLE_OPTIONS, char.backpack),
        cameraZone: 'back',
        onClear: () => updateChar({ backpack: 'none' }),
      });
    }
    if (char.pouches !== 'none') {
      rows.push({
        label: 'Подсумки',
        valueName: findName(POUCH_STYLE_OPTIONS, char.pouches),
        cameraZone: 'legs',
        onClear: () => updateChar({ pouches: 'none' }),
      });
    }
    if (char.radio !== 'none') {
      rows.push({
        label: 'Рация',
        valueName: findName(RADIO_STYLE_OPTIONS, char.radio),
        cameraZone: 'torso',
        onClear: () => updateChar({ radio: 'none' }),
      });
    }
    if (char.kneePads !== 'none') {
      rows.push({
        label: 'Наколенники',
        valueName: findName(KNEEPAD_STYLE_OPTIONS, char.kneePads),
        cameraZone: 'legs',
        onClear: () => updateChar({ kneePads: 'none' }),
      });
    }
    if (char.accessory !== 'none') {
      rows.push({
        label: 'Аксессуар',
        valueName: findName(ACCESSORY_STYLE_OPTIONS, char.accessory),
        cameraZone: 'torso',
        onClear: () => updateChar({ accessory: 'none' }),
      });
    }
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [char]);

  const renderOptionGroup = <T extends string>(
    title: string,
    prefix: string,
    options: CharacterOptionMeta<T>[],
    selected: T,
    onSelect: (id: T) => void,
    withSwatches = false
  ) => (
    <div className="border-b border-white/10 pb-3 last:border-0">
      <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#9aa596]">
        <span>{title}</span>
        <span className="font-mono-tabular text-[11px] text-[#7be495]">
          {options.find((o) => o.id === selected)?.name ?? selected}
        </span>
      </div>
      <div className={withSwatches ? 'grid grid-cols-2 gap-1.5' : 'grid grid-cols-1 gap-1.5'}>
        {options.map((opt) => {
          const unlocked = isUnlocked(prefix, opt.id, opt.unlockLevel);
          const active = selected === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={!unlocked}
              onClick={() => onSelect(opt.id)}
              className={`flex items-center justify-between gap-2 border px-2.5 py-2 text-left text-xs transition-colors ${
                active
                  ? 'border-[#7be495] bg-[#18281e] text-white'
                  : unlocked
                  ? 'border-white/12 bg-[#121814] text-[#cfd6cc] hover:border-white/30 cursor-pointer'
                  : 'border-white/8 bg-[#0e120f] text-[#6d756b] opacity-65 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {opt.colorHex && (
                  <span
                    className="h-3.5 w-3.5 shrink-0 border border-white/25"
                    style={{ backgroundColor: opt.colorHex }}
                  />
                )}
                <div className="min-w-0">
                  <div className="truncate font-medium">{opt.name}</div>
                  {!withSwatches && (
                    <div className="truncate text-[10px] text-[#8d9689]">{opt.description}</div>
                  )}
                </div>
              </div>
              {!unlocked ? (
                <span className="flex items-center gap-1 text-[10px] text-[#eb5757] shrink-0">
                  <Lock className="h-3 w-3" />
                  {opt.unlockLevel}
                </span>
              ) : active ? (
                <Check className="h-3.5 w-3.5 text-[#7be495] shrink-0" />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );

  const handleConfirm = () => {
    const synced = syncLoadoutWithCharacter(draft);
    onApplyLoadout(synced);
    showToast('Боец и снаряжение применены');
  };

  const handleReset = () => {
    setDraft(syncLoadoutWithCharacter(save.activeLoadout));
    showToast('Изменения сброшены');
  };

  return (
    <div className="flex h-full w-full max-w-[1440px] flex-col gap-3 border border-white/15 bg-[#0c120e]/95 p-3 sm:p-4">
      {/* MAIN 3-COLUMN STUDIO AREA */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
        {/* LEFT COLUMN: CUSTOMIZATION CATEGORIES & CONTROLS */}
        <div className="lg:col-span-4 xl:col-span-3 flex min-h-[280px] lg:min-h-0 flex-col border border-white/12 bg-[#101612]">
          <div className="border-b border-white/10 p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-[#7be495]" />
                <h2 className="font-display text-lg font-bold tracking-wide text-white">
                  Редактор 3D-бойца
                </h2>
              </div>
              <span className="font-mono-tabular text-[11px] text-[#d9a441]">
                Уровень {save.level}
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-4 gap-1">
              {STUDIO_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`border py-1.5 px-1 text-[11px] font-medium transition-colors cursor-pointer truncate ${
                    activeTab === t.id
                      ? 'border-[#7be495] bg-[#1a2b20] text-white'
                      : 'border-white/10 bg-[#131915] text-[#9aa596] hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {activeTab === 'class' && (
              <div className="space-y-2">
                <div className="text-xs text-[#9aa596]">
                  Выбор тактического класса задаёт специализацию, базовую экипировку и бонусы отряда.
                </div>
                {(Object.keys(CHARACTER_CLASSES) as CharacterClassId[]).map((cid) => {
                  const spec = CHARACTER_CLASSES[cid];
                  const active = char.classId === cid;
                  return (
                    <button
                      key={cid}
                      type="button"
                      onClick={() => handleSelectClass(cid)}
                      className={`w-full border p-3 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#7be495] bg-[#18261d]'
                          : 'border-white/12 bg-[#131915] hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">{spec.name}</span>
                        <span
                          className="font-mono-tabular text-[10px] font-semibold"
                          style={{ color: spec.accentHex }}
                        >
                          {spec.shortTag}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#aeb8aa] leading-snug">
                        {spec.description}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 font-mono-tabular text-[10px] text-[#8d9689]">
                        <span>Броня +{spec.baseArmor}</span>
                        <span>Скрытность {spec.stealthMod >= 0 ? '+' : ''}{Math.round(spec.stealthMod * 100)}%</span>
                        <span>Скорость {spec.speedMod >= 0 ? '+' : ''}{Math.round(spec.speedMod * 100)}%</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === 'appearance' && (
              <div className="space-y-3">
                {renderOptionGroup('Телосложение', 'body', BODY_BUILD_OPTIONS, char.bodyBuild, (id) =>
                  updateChar({ bodyBuild: id })
                )}
                {renderOptionGroup('Черты лица', 'face', FACE_TYPE_OPTIONS, char.faceType, (id) =>
                  updateChar({ faceType: id })
                )}
                {renderOptionGroup(
                  'Оттенок кожи',
                  'skin',
                  SKIN_TONE_OPTIONS,
                  char.skinTone,
                  (id) => updateChar({ skinTone: id }),
                  true
                )}
                {renderOptionGroup(
                  'Детали лица',
                  'facial',
                  FACIAL_DETAIL_OPTIONS,
                  char.facialDetail,
                  (id) => updateChar({ facialDetail: id })
                )}
                {renderOptionGroup('Причёска', 'hair', HAIR_STYLE_OPTIONS, char.hairStyle, (id) =>
                  updateChar({ hairStyle: id })
                )}
                {renderOptionGroup(
                  'Цвет волос',
                  'hairColor',
                  HAIR_COLOR_OPTIONS,
                  char.hairColor,
                  (id) => updateChar({ hairColor: id }),
                  true
                )}
              </div>
            )}

            {activeTab === 'clothing' && (
              <div className="space-y-3">
                {renderOptionGroup(
                  'Камуфляж униформы',
                  'camo',
                  CAMO_PATTERN_OPTIONS,
                  char.camoPattern,
                  (id) => updateChar({ camoPattern: id }),
                  true
                )}
                {renderOptionGroup(
                  'Расцветка снаряжения',
                  'gearScheme',
                  GEAR_SCHEME_OPTIONS,
                  char.gearScheme,
                  (id) => updateChar({ gearScheme: id }),
                  true
                )}
                {renderOptionGroup('Куртка / Китель', 'top', TOP_STYLE_OPTIONS, char.top, (id) =>
                  updateChar({ top: id })
                )}
                {renderOptionGroup('Брюки', 'pants', PANTS_STYLE_OPTIONS, char.pants, (id) =>
                  updateChar({ pants: id })
                )}
                {renderOptionGroup('Перчатки', 'gloves', GLOVES_STYLE_OPTIONS, char.gloves, (id) =>
                  updateChar({ gloves: id })
                )}
                {renderOptionGroup('Обувь', 'boots', BOOTS_STYLE_OPTIONS, char.boots, (id) =>
                  updateChar({ boots: id })
                )}
              </div>
            )}

            {activeTab === 'head' && (
              <div className="space-y-3">
                {renderOptionGroup(
                  'Защитный шлем',
                  'helmet',
                  HELMET_STYLE_OPTIONS,
                  char.helmet,
                  (id) => updateChar({ helmet: id }, true)
                )}
                {renderOptionGroup(
                  'Головной убор (без шлема)',
                  'headwear',
                  HEADWEAR_STYLE_OPTIONS,
                  char.headwear,
                  (id) =>
                    updateChar({
                      headwear: id,
                      helmet: id !== 'none' ? 'none' : char.helmet,
                    })
                )}
                {renderOptionGroup(
                  'Балаклава / Маска',
                  'balaclava',
                  BALACLAVA_STYLE_OPTIONS,
                  char.balaclava,
                  (id) => updateChar({ balaclava: id })
                )}
                {renderOptionGroup(
                  'Очки и ПНВ',
                  'eyewear',
                  EYEWEAR_STYLE_OPTIONS,
                  char.eyewear,
                  (id) => updateChar({ eyewear: id })
                )}
                {renderOptionGroup(
                  'Гарнитура связи',
                  'headset',
                  HEADSET_STYLE_OPTIONS,
                  char.headset,
                  (id) => updateChar({ headset: id })
                )}
              </div>
            )}

            {activeTab === 'armor' && (
              <div className="space-y-3">
                {renderOptionGroup('Бронежилет', 'vest', VEST_STYLE_OPTIONS, char.vest, (id) =>
                  updateChar({ vest: id })
                )}
                {renderOptionGroup(
                  'Нагрудник / Разгрузка',
                  'chestRig',
                  CHEST_RIG_STYLE_OPTIONS,
                  char.chestRig,
                  (id) => updateChar({ chestRig: id })
                )}
                {renderOptionGroup(
                  'Подсумки и кобура',
                  'pouches',
                  POUCH_STYLE_OPTIONS,
                  char.pouches,
                  (id) => updateChar({ pouches: id })
                )}
                {renderOptionGroup(
                  'Наколенники',
                  'kneePads',
                  KNEEPAD_STYLE_OPTIONS,
                  char.kneePads,
                  (id) => updateChar({ kneePads: id })
                )}
              </div>
            )}

            {activeTab === 'pack' && (
              <div className="space-y-3">
                {renderOptionGroup('Рюкзак / Ранец', 'backpack', BACKPACK_STYLE_OPTIONS, char.backpack, (id) =>
                  updateChar({ backpack: id })
                )}
                {renderOptionGroup('Радиостанция', 'radio', RADIO_STYLE_OPTIONS, char.radio, (id) =>
                  updateChar({ radio: id })
                )}
                {renderOptionGroup(
                  'Тактические аксессуары',
                  'accessory',
                  ACCESSORY_STYLE_OPTIONS,
                  char.accessory,
                  (id) => updateChar({ accessory: id })
                )}
              </div>
            )}

            {activeTab === 'weapons' && (
              <div className="space-y-3">
                <div className="border-b border-white/10 pb-3">
                  <div className="mb-2 text-xs font-semibold text-[#9aa596]">Основное оружие</div>
                  <div className="space-y-1.5">
                    {Object.values(PRIMARY_WEAPONS).map((w) => {
                      const unlocked = isUnlocked('primary', w.id, w.unlockLevel);
                      const active = draft.primary === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => setDraft((p) => ({ ...p, primary: w.id }))}
                          className={`w-full border p-2.5 text-left text-xs ${
                            active
                              ? 'border-[#7be495] bg-[#18281e] text-white'
                              : unlocked
                              ? 'border-white/12 bg-[#121814] text-[#cfd6cc] hover:border-white/30 cursor-pointer'
                              : 'border-white/8 bg-[#0e120f] text-[#6d756b] opacity-65 cursor-not-allowed'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold">{w.name}</span>
                            {!unlocked ? (
                              <span className="text-[10px] text-[#eb5757]">Ур. {w.unlockLevel}</span>
                            ) : (
                              <span className="font-mono-tabular text-[10px] text-[#d9a441]">{w.code}</span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[10px] text-[#8d9689]">
                            Урон {w.damage} · {w.rpm} в/м · Маг. {w.magSize}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-b border-white/10 pb-3">
                  <div className="mb-2 text-xs font-semibold text-[#9aa596]">Прицел</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {Object.values(OPTICS).map((o) => {
                      const unlocked = isUnlocked('optic', o.id, o.unlockLevel);
                      const active = draft.optic === o.id;
                      return (
                        <button
                          key={o.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => setDraft((p) => ({ ...p, optic: o.id }))}
                          className={`border p-2 text-left text-xs ${
                            active
                              ? 'border-[#7be495] bg-[#18281e] text-white'
                              : unlocked
                              ? 'border-white/12 bg-[#121814] text-[#cfd6cc] cursor-pointer'
                              : 'border-white/8 bg-[#0e120f] opacity-65 cursor-not-allowed'
                          }`}
                        >
                          <div className="font-medium truncate">{o.name}</div>
                          <div className="text-[10px] text-[#8d9689]">
                            {unlocked ? `${o.zoomFactor}×` : `Ур. ${o.unlockLevel}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-b border-white/10 pb-3">
                  <div className="mb-2 text-xs font-semibold text-[#9aa596]">Пистолет</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {Object.values(SECONDARY_WEAPONS).map((w) => {
                      const unlocked = isUnlocked('secondary', w.id, w.unlockLevel);
                      const active = draft.secondary === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => setDraft((p) => ({ ...p, secondary: w.id }))}
                          className={`border p-2 text-left text-xs ${
                            active
                              ? 'border-[#7be495] bg-[#18281e] text-white'
                              : unlocked
                              ? 'border-white/12 bg-[#121814] text-[#cfd6cc] cursor-pointer'
                              : 'border-white/8 bg-[#0e120f] opacity-65 cursor-not-allowed'
                          }`}
                        >
                          <div className="font-medium truncate">{w.name}</div>
                          <div className="text-[10px] text-[#8d9689]">
                            {unlocked ? `${w.damage} ур.` : `Ур. ${w.unlockLevel}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-semibold text-[#9aa596]">Спецсредство</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {Object.values(GADGETS).map((g) => {
                      const unlocked = isUnlocked('gadget', g.id, g.unlockLevel);
                      const active = draft.gadget === g.id;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => setDraft((p) => ({ ...p, gadget: g.id }))}
                          className={`border p-2 text-left text-xs ${
                            active
                              ? 'border-[#7be495] bg-[#18281e] text-white'
                              : unlocked
                              ? 'border-white/12 bg-[#121814] text-[#cfd6cc] cursor-pointer'
                              : 'border-white/8 bg-[#0e120f] opacity-65 cursor-not-allowed'
                          }`}
                        >
                          <div className="font-medium truncate">{g.name}</div>
                          <div className="text-[10px] text-[#8d9689]">
                            {unlocked ? 'Доступно' : `Ур. ${g.unlockLevel}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'presets' && (
              <div className="space-y-2.5">
                <div className="text-xs text-[#9aa596]">
                  Сохранённые профили бойца синхронизируются с вашей учётной записью и сервером.
                </div>
                {save.savedPresets.map((preset, idx) => {
                  const pChar = preset.character ?? CHARACTER_CLASSES.assault.defaultCharacter;
                  const pCls = CHARACTER_CLASSES[pChar.classId] ?? CHARACTER_CLASSES.assault;
                  return (
                    <div
                      key={idx}
                      className={`border p-3 ${
                        selectedPresetSlot === idx
                          ? 'border-[#7be495] bg-[#17241b]'
                          : 'border-white/12 bg-[#121814]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-white">
                            Слот {idx + 1}: {preset.name}
                          </div>
                          <div className="text-[10px] text-[#8d9689]">
                            {pCls.name} · {PRIMARY_WEAPONS[preset.primary]?.name}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPresetSlot(idx);
                              setDraft(syncLoadoutWithCharacter(preset));
                              showToast(`Загружен слот ${idx + 1}`);
                            }}
                            className="border border-white/15 bg-[#19221c] px-2.5 py-1 text-[11px] text-white hover:border-[#7be495] cursor-pointer"
                          >
                            Выбрать
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const synced = syncLoadoutWithCharacter(draft);
                              onSavePreset(idx, synced);
                              setSelectedPresetSlot(idx);
                              showToast(`Сохранено в слот ${idx + 1}`);
                            }}
                            className="border border-[#7be495]/45 bg-[#203526] px-2.5 py-1 text-[11px] text-[#7be495] hover:bg-[#2a4732] cursor-pointer"
                          >
                            Записать
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* CENTER COLUMN: 3D STUDIO VIEWPORT */}
        <div className="lg:col-span-5 xl:col-span-6 relative flex min-h-[320px] sm:min-h-[420px] flex-col border border-white/15 bg-[#0a0f0c]">
          {/* Camera Angle & Zoom Controls Strip */}
          <div className="z-10 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0e1411] px-3 py-2">
            <div className="flex flex-wrap items-center gap-1">
              <Camera className="mr-1 h-3.5 w-3.5 text-[#9aa596]" />
              {STUDIO_CAMERA_PRESETS.map((cp) => (
                <button
                  key={cp.id}
                  type="button"
                  onClick={() => focusCameraPreset(cp.id)}
                  className={`border px-2 py-1 text-[11px] transition-colors cursor-pointer ${
                    cameraPreset === cp.id
                      ? 'border-[#7be495] bg-[#1a2b20] text-white'
                      : 'border-white/10 bg-[#131915] text-[#9aa596] hover:text-white'
                  }`}
                >
                  {cp.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  zoomDeltaRef.current -= 0.35;
                }}
                title="Приблизить камеру"
                className="border border-white/12 bg-[#131915] p-1.5 text-[#cfd6cc] hover:text-white cursor-pointer"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  zoomDeltaRef.current += 0.35;
                }}
                title="Отдалить камеру"
                className="border border-white/12 bg-[#131915] p-1.5 text-[#cfd6cc] hover:text-white cursor-pointer"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Isolated Three.js Canvas Mount */}
          <div className="relative flex-1 min-h-0">
            <div ref={viewportRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

            {contextLost && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#0b100d] text-xs text-[#eb5757]">
                Контекст WebGL временно приостановлен. Восстановление 3D-студии...
              </div>
            )}

            <div className="pointer-events-none absolute left-3 top-2.5 text-[11px] text-[#8d9689]">
              ЛКМ — вращение 360° · Колесо — зум
            </div>

            {statusToast && (
              <div className="pointer-events-none absolute right-3 top-2.5 border border-[#7be495]/55 bg-[#122017] px-3 py-1.5 text-xs font-medium text-[#7be495]">
                {statusToast}
              </div>
            )}
          </div>

          {/* Animation Selector Strip */}
          <div className="z-10 flex flex-wrap items-center gap-1.5 border-t border-white/10 bg-[#0e1411] px-3 py-2">
            <Play className="mr-0.5 h-3.5 w-3.5 text-[#7be495]" />
            {STUDIO_ANIMATIONS.map((anim) => (
              <button
                key={anim.id}
                type="button"
                onClick={() => setActiveAnim(anim.id)}
                className={`border px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
                  activeAnim === anim.id
                    ? 'border-[#7be495] bg-[#1a2b20] text-white'
                    : 'border-white/10 bg-[#131915] text-[#9aa596] hover:text-white'
                }`}
              >
                {anim.label}
              </button>
            ))}
          </div>
        </div>

        {/* RIGHT COLUMN: CLASS OVERVIEW, STATS & EQUIPPED ITEMS INSPECTOR */}
        <div className="lg:col-span-3 flex min-h-0 flex-col border border-white/12 bg-[#101612]">
          <div className="border-b border-white/10 p-3">
            <div className="flex items-center justify-between">
              <span
                className="font-mono-tabular text-[10px] font-semibold"
                style={{ color: classSpec.accentHex }}
              >
                КЛАСС · {classSpec.shortTag}
              </span>
              <span className="font-mono-tabular text-[11px] text-[#9aa596]">
                Слотов: {stats.equippedSlotsCount}
              </span>
            </div>
            <div className="mt-0.5 font-display text-2xl font-bold text-white">
              {classSpec.name}
            </div>
            <p className="mt-1 text-[11px] text-[#aeb8aa] leading-snug">{classSpec.description}</p>
          </div>

          {/* Tactical Attributes */}
          <div className="border-b border-white/10 p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#9aa596]">
              <Shield className="h-3.5 w-3.5 text-[#7be495]" />
              <span>Тактические показатели</span>
            </div>
            <div className="grid grid-cols-2 gap-2 font-mono-tabular text-xs">
              <div className="border border-white/10 bg-[#131915] p-2">
                <div className="text-[10px] text-[#8d9689]">Бронезащита</div>
                <div className="text-sm font-bold text-white">{stats.armor} ед.</div>
              </div>
              <div className="border border-white/10 bg-[#131915] p-2">
                <div className="text-[10px] text-[#8d9689]">Скрытность</div>
                <div className="text-sm font-bold text-[#7be495]">+{stats.stealthPct}%</div>
              </div>
              <div className="border border-white/10 bg-[#131915] p-2">
                <div className="text-[10px] text-[#8d9689]">Подвижность</div>
                <div className="text-sm font-bold text-white">{stats.mobilityPct}%</div>
              </div>
              <div className="border border-white/10 bg-[#131915] p-2">
                <div className="text-[10px] text-[#8d9689]">Доп. БК / Мед</div>
                <div className="text-sm font-bold text-[#d9a441]">
                  +{stats.extraMags} маг · +{stats.extraMedkits} апт
                </div>
              </div>
            </div>
          </div>

          {/* Equipped Items Breakdown + Click-to-Inspect / Unequip */}
          <div className="flex-1 overflow-y-auto p-3">
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#9aa596]">
              <span className="flex items-center gap-1.5">
                <Sliders className="h-3.5 w-3.5" />
                Надетая экипировка
              </span>
              <span className="text-[10px] text-[#7be495]">Клик — осмотр</span>
            </div>
            <div className="space-y-1.5">
              {equippedInspectorRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-2 border border-white/10 bg-[#131915] px-2.5 py-1.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => focusCameraPreset(row.cameraZone)}
                    className="flex-1 text-left cursor-pointer hover:text-[#7be495] min-w-0"
                  >
                    <div className="text-[10px] text-[#8d9689]">{row.label}</div>
                    <div className="truncate font-medium text-white">{row.valueName}</div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => focusCameraPreset(row.cameraZone)}
                      title="Навести камеру"
                      className="p-1 text-[#9aa596] hover:text-white cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    {row.onClear && (
                      <button
                        type="button"
                        onClick={row.onClear}
                        title="Снять предмет"
                        className="p-1 text-[#9aa596] hover:text-[#eb5757] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <div className="border border-white/10 bg-[#131915] px-2.5 py-1.5 text-xs">
                <div className="text-[10px] text-[#8d9689]">Вооружение</div>
                <div className="truncate font-medium text-white">
                  {PRIMARY_WEAPONS[draft.primary]?.name} · {OPTICS[draft.optic]?.name}
                </div>
                <div className="truncate text-[10px] text-[#aeb8aa]">
                  {SECONDARY_WEAPONS[draft.secondary]?.name} · {GADGETS[draft.gadget]?.name}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM ACTION BAR: PRESET NAME, SAVE, RESET, CONFIRM */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 border-t border-white/12 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center border border-white/15 bg-[#121814]">
            <span className="px-2.5 text-[11px] text-[#8d9689]">Комплект</span>
            <input
              type="text"
              maxLength={28}
              value={draft.name}
              onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              className="w-32 sm:w-44 bg-transparent px-2 py-1.5 text-xs text-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1">
            {save.savedPresets.map((p, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setSelectedPresetSlot(idx);
                  setDraft(syncLoadoutWithCharacter(p));
                  showToast(`Слот ${idx + 1}: ${p.name}`);
                }}
                className={`border px-2.5 py-1.5 text-xs cursor-pointer ${
                  selectedPresetSlot === idx
                    ? 'border-[#7be495] bg-[#1a291f] text-white'
                    : 'border-white/12 bg-[#121814] text-[#9aa596] hover:text-white'
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              const synced = syncLoadoutWithCharacter(draft);
              onSavePreset(selectedPresetSlot, synced);
              showToast(`Сохранено в слот ${selectedPresetSlot + 1}`);
            }}
            className="flex items-center gap-1.5 border border-white/15 bg-[#141b16] px-3 py-1.5 text-xs font-medium text-white hover:border-[#7be495]/60 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5 text-[#7be495]" />
            <span>Сохранить в слот {selectedPresetSlot + 1}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1.5 border border-white/15 bg-[#141b16] px-4 py-2 text-xs font-medium text-[#cfd6cc] hover:text-white cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Сбросить</span>
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            className="flex items-center gap-2 border border-[#7be495]/55 bg-[#3c5e3a] px-5 py-2 text-xs font-semibold text-white hover:bg-[#4b7449] cursor-pointer"
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>Применить и сохранить</span>
          </button>
        </div>
      </div>
    </div>
  );
};
