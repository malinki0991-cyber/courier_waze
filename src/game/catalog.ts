import {
  ACCESSORY_STYLE_OPTIONS,
  BACKPACK_STYLE_OPTIONS,
  BALACLAVA_STYLE_OPTIONS,
  BODY_BUILD_OPTIONS,
  BOOTS_STYLE_OPTIONS,
  CAMO_PATTERN_OPTIONS,
  CHARACTER_CLASSES,
  CHEST_RIG_STYLE_OPTIONS,
  DEFAULT_CHARACTER_CUSTOMIZATION,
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
  TOP_STYLE_OPTIONS,
  VEST_STYLE_OPTIONS,
  enforceSlotCompatibility,
  mapBackpackToLegacy,
  mapCamoToLegacyUniform,
  mapHelmetToLegacy,
  mapLegacyToHelmet,
  mapLegacyUniformToCamo,
  mapVestToLegacy,
} from '../shared/character';
import {
  BackpackId,
  GameModeId,
  GameSettings,
  GadgetId,
  HelmetId,
  MapBiomeId,
  OpticId,
  PlayerCareerStats,
  PlayerLoadout,
  PrimaryWeaponId,
  SaveProgress,
  SecondaryWeaponId,
  SquadBehaviorType,
  SquadClassId,
  SquadMemberProfile,
  TimeOfDayMode,
  UniformId,
  VehicleKind,
  VestId,
  WeatherMode,
} from './types';

export interface PrimaryWeaponSpec {
  id: PrimaryWeaponId;
  name: string;
  code: string;
  role: string;
  damage: number;
  rpm: number;
  magSize: number;
  reserve: number;
  spread: number;
  recoil: number;
  suppressed: boolean;
  velocity: number;
  range: number;
  unlockLevel: number;
  description: string;
}

export interface SecondaryWeaponSpec {
  id: SecondaryWeaponId;
  name: string;
  code: string;
  damage: number;
  rpm: number;
  magSize: number;
  reserve: number;
  spread: number;
  recoil: number;
  auto: boolean;
  unlockLevel: number;
  description: string;
}

export interface OpticSpec {
  id: OpticId;
  name: string;
  zoomFactor: number;
  adsFov: number;
  reticleType: 'iron' | 'holo' | 'acog' | 'thermal';
  unlockLevel: number;
  description: string;
}

export interface UniformSpec {
  id: UniformId;
  name: string;
  shirtColor: number;
  pantsColor: number;
  sleeveColor: string;
  stealthBonus: number;
  unlockLevel: number;
  description: string;
}

export interface HelmetSpec {
  id: HelmetId;
  name: string;
  armorBonus: number;
  headshotResist: number;
  color: number;
  unlockLevel: number;
  description: string;
}

export interface VestSpec {
  id: VestId;
  name: string;
  maxArmor: number;
  movePenalty: number;
  color: number;
  unlockLevel: number;
  description: string;
}

export interface BackpackSpec {
  id: BackpackId;
  name: string;
  extraMags: number;
  extraMedkits: number;
  extraGrenades: number;
  signalBoost: number;
  color: number;
  unlockLevel: number;
  description: string;
}

export interface GadgetSpec {
  id: GadgetId;
  name: string;
  unlockLevel: number;
  description: string;
}

export interface VehicleSpec {
  kind: VehicleKind;
  name: string;
  shortName: string;
  maxSpeed: number;
  reverseSpeed: number;
  accel: number;
  turnSpeed: number;
  maxHp: number;
  hasTurret: boolean;
  isAircraft: boolean;
  description: string;
}

export interface GameModeMeta {
  id: GameModeId;
  name: string;
  shortLabel: string;
  description: string;
  objectiveSummary: string;
}

export interface MapCatalogEntry {
  id: MapBiomeId;
  name: string;
  subtitle: string;
  description: string;
  defaultWeather: WeatherMode;
  defaultTime: TimeOfDayMode;
  tacticalFeatures: string;
  vehicles: VehicleKind[];
}

export interface AchievementSpec {
  id: string;
  title: string;
  description: string;
  xpReward: number;
  check: (stats: PlayerCareerStats, progress: SaveProgress) => boolean;
}

export const PRIMARY_WEAPONS: Record<PrimaryWeaponId, PrimaryWeaponSpec> = {
  ak12m: {
    id: 'ak12m',
    name: 'АК-12М «Шторм»',
    code: '5.45×39',
    role: 'Штурмовая винтовка',
    damage: 34,
    rpm: 680,
    magSize: 30,
    reserve: 150,
    spread: 0.011,
    recoil: 0.018,
    suppressed: false,
    velocity: 880,
    range: 240,
    unlockLevel: 1,
    description: 'Надёжный штатный автомат сбалансированной кучности и темпа огня.',
  },
  val: {
    id: 'val',
    name: 'АС «Вал»',
    code: '9×39 СП-6',
    role: 'Бесшумный карабин',
    damage: 39,
    rpm: 780,
    magSize: 20,
    reserve: 140,
    spread: 0.008,
    recoil: 0.014,
    suppressed: true,
    velocity: 620,
    range: 190,
    unlockLevel: 2,
    description: 'Интегрированный глушитель снижает радиус обнаружения при стрельбе.',
  },
  pkp: {
    id: 'pkp',
    name: 'ПКП «Печенег»',
    code: '7.62×54R',
    role: 'Единый пулемёт',
    damage: 42,
    rpm: 610,
    magSize: 100,
    reserve: 200,
    spread: 0.019,
    recoil: 0.025,
    suppressed: false,
    velocity: 840,
    range: 270,
    unlockLevel: 4,
    description: 'Высокая плотность подавляющего огня и короб на 100 патронов.',
  },
  svd: {
    id: 'svd',
    name: 'СВД-М «Корд»',
    code: '7.62×54R',
    role: 'Снайперская винтовка',
    damage: 88,
    rpm: 165,
    magSize: 10,
    reserve: 60,
    spread: 0.0022,
    recoil: 0.038,
    suppressed: false,
    velocity: 980,
    range: 340,
    unlockLevel: 3,
    description: 'Полуавтоматическая марксманская винтовка для дальнего поражения.',
  },
};

export const SECONDARY_WEAPONS: Record<SecondaryWeaponId, SecondaryWeaponSpec> = {
  pya: {
    id: 'pya',
    name: 'ПЯ «Грач»',
    code: '9×19',
    damage: 25,
    rpm: 360,
    magSize: 18,
    reserve: 54,
    spread: 0.015,
    recoil: 0.014,
    auto: false,
    unlockLevel: 1,
    description: 'Армейский полуавтоматический пистолет с ёмким магазином.',
  },
  aps: {
    id: 'aps',
    name: 'АПС «Стечкин»',
    code: '9×18',
    damage: 21,
    rpm: 650,
    magSize: 20,
    reserve: 80,
    spread: 0.021,
    recoil: 0.017,
    auto: true,
    unlockLevel: 2,
    description: 'Автоматический пистолет для плотного ближнего боя внутри зданий.',
  },
};

export const OPTICS: Record<OpticId, OpticSpec> = {
  iron: {
    id: 'iron',
    name: 'Механический',
    zoomFactor: 1.25,
    adsFov: 56,
    reticleType: 'iron',
    unlockLevel: 1,
    description: 'Открытые прицельные приспособления, быстрое вскидывание.',
  },
  holo: {
    id: 'holo',
    name: 'Коллиматор «Кречет»',
    zoomFactor: 1.45,
    adsFov: 50,
    reticleType: 'holo',
    unlockLevel: 1,
    description: 'Широкое окно обзора и чёткая красная марка для динамичного боя.',
  },
  acog: {
    id: 'acog',
    name: 'ПСО-4М (4×)',
    zoomFactor: 2.5,
    adsFov: 32,
    reticleType: 'acog',
    unlockLevel: 2,
    description: 'Четырёхкратная оптика с дальномерной сеткой.',
  },
  thermal: {
    id: 'thermal',
    name: 'ТПК-3 «Ночь»',
    zoomFactor: 2.2,
    adsFov: 36,
    reticleType: 'thermal',
    unlockLevel: 5,
    description: 'Тепловизионный прицел — выделяет цели в тумане, снегу и темноте.',
  },
};

export const UNIFORMS: Record<UniformId, UniformSpec> = {
  woodland: {
    id: 'woodland',
    name: 'КЗС «Лес»',
    shirtColor: 0x3b4933,
    pantsColor: 0x313c2b,
    sleeveColor: '#3b4933',
    stealthBonus: 0.08,
    unlockLevel: 1,
    description: 'Классический лесной камуфляж для просек и зарослей.',
  },
  urban: {
    id: 'urban',
    name: 'СПЕКТР «Бетон»',
    shirtColor: 0x45494e,
    pantsColor: 0x34383d,
    sleeveColor: '#45494e',
    stealthBonus: 0.06,
    unlockLevel: 2,
    description: 'Серо-графитовый комплект для городских кварталов и заводов.',
  },
  arctic: {
    id: 'arctic',
    name: 'МАСКХАЛАТ «Буран»',
    shirtColor: 0xc2c8cc,
    pantsColor: 0x9aa2a8,
    sleeveColor: '#aeb6bc',
    stealthBonus: 0.1,
    unlockLevel: 3,
    description: 'Зимний маскхалат для заснеженных гор и перевалов.',
  },
  spetsnaz: {
    id: 'spetsnaz',
    name: 'РАТНИК «Тень»',
    shirtColor: 0x2a2e2b,
    pantsColor: 0x222523,
    sleeveColor: '#2a2e2b',
    stealthBonus: 0.14,
    unlockLevel: 4,
    description: 'Тёмный тактический комплект для ночных спецопераций.',
  },
  desert: {
    id: 'desert',
    name: 'ОХРА «Степь»',
    shirtColor: 0x6f6149,
    pantsColor: 0x574c39,
    sleeveColor: '#6f6149',
    stealthBonus: 0.05,
    unlockLevel: 2,
    description: 'Песчано-оливковая форма для полей, аэродромов и открытых равнин.',
  },
};

export const HELMETS: Record<HelmetId, HelmetSpec> = {
  pasgt: {
    id: 'pasgt',
    name: 'Шлем 6Б47',
    armorBonus: 12,
    headshotResist: 0.25,
    color: 0x3a4334,
    unlockLevel: 1,
    description: 'Стандартный общевойсковой шлем.',
  },
  fast_nvg: {
    id: 'fast_nvg',
    name: 'ТШ-2 «Сокол» с ПНВ',
    armorBonus: 15,
    headshotResist: 0.28,
    color: 0x474a42,
    unlockLevel: 2,
    description: 'Облегчённый шлем с креплением ночного видения и гарнитурой.',
  },
  altyn: {
    id: 'altyn',
    name: 'Штурмовой «Алтын»',
    armorBonus: 32,
    headshotResist: 0.55,
    color: 0x323833,
    unlockLevel: 4,
    description: 'Титановый штурмовой шлем с забралом для тяжёлого контакта.',
  },
  boonie: {
    id: 'boonie',
    name: 'Панама разведчика',
    armorBonus: 0,
    headshotResist: 0.05,
    color: 0x565941,
    unlockLevel: 1,
    description: 'Лёгкий головной убор для маскировки и скорости передвижения.',
  },
};

export const VESTS: Record<VestId, VestSpec> = {
  light_rig: {
    id: 'light_rig',
    name: 'Разгрузка «Смерш»',
    maxArmor: 35,
    movePenalty: 0,
    color: 0x4a5040,
    unlockLevel: 1,
    description: 'Минимальный вес и высокая подвижность при базовой защите.',
  },
  plate_6b45: {
    id: 'plate_6b45',
    name: 'Бронежилет 6Б45',
    maxArmor: 70,
    movePenalty: 0.05,
    color: 0x3a4236,
    unlockLevel: 2,
    description: 'Полноценные керамические бронеплиты 5А класса защиты.',
  },
  heavy_jugg: {
    id: 'heavy_jugg',
    name: 'Штурм-пакет «Форт»',
    maxArmor: 115,
    movePenalty: 0.12,
    color: 0x2e3330,
    unlockLevel: 5,
    description: 'Максимальное бронирование корпуса для прорыва укреплений.',
  },
};

export const BACKPACKS: Record<BackpackId, BackpackSpec> = {
  assault_25l: {
    id: 'assault_25l',
    name: 'Штурмовой 25л',
    extraMags: 1,
    extraMedkits: 1,
    extraGrenades: 1,
    signalBoost: 0,
    color: 0x3f4638,
    unlockLevel: 1,
    description: 'Сбалансированный ранец: +1 магазин, +1 аптечка, +1 граната.',
  },
  medic_bag: {
    id: 'medic_bag',
    name: 'Медрюкзак «Эгида»',
    extraMags: 0,
    extraMedkits: 3,
    extraGrenades: 0,
    signalBoost: 0,
    color: 0x5c3632,
    unlockLevel: 2,
    description: 'Расширенный запас перевязочных средств (+3 аптечки).',
  },
  radio_pack: {
    id: 'radio_pack',
    name: 'Рюкзак связи РЭБ',
    extraMags: 1,
    extraMedkits: 1,
    extraGrenades: 0,
    signalBoost: 0.25,
    color: 0x38444d,
    unlockLevel: 3,
    description: 'Усиленная антенна: +25% устойчивости дрона в зоне РЭБ.',
  },
  ammo_carrier: {
    id: 'ammo_carrier',
    name: 'Боеукладка БК-120',
    extraMags: 3,
    extraMedkits: 0,
    extraGrenades: 2,
    signalBoost: 0,
    color: 0x4b4a38,
    unlockLevel: 3,
    description: 'Повышенный боезапас (+3 магазина и +2 осколочные гранаты).',
  },
};

export const GADGETS: Record<GadgetId, GadgetSpec> = {
  recon_drone: {
    id: 'recon_drone',
    name: 'БПЛА «Орлан-М»',
    unlockLevel: 1,
    description: 'Разведывательный квадрокоптер с зумом и подсветкой целей.',
  },
  fpv_drone: {
    id: 'fpv_drone',
    name: 'Ударный FPV «Шершень»',
    unlockLevel: 1,
    description: 'Скоростной барражирующий дрон-камикадзе для точечных ударов.',
  },
  rangefinder: {
    id: 'rangefinder',
    name: 'Дальномер ЛПР-3',
    unlockLevel: 2,
    description: 'Ускоренное целеуказание и стабилизация отдачи при прицеливании.',
  },
  field_medkit: {
    id: 'field_medkit',
    name: 'Аптечный блок АИ-4',
    unlockLevel: 3,
    description: 'Повышает эффективность полевого лечения на +30 HP.',
  },
};

export const SQUAD_CLASSES: Record<
  SquadClassId,
  { label: string; summary: string; defaultBehavior: SquadBehaviorType }
> = {
  commander: {
    label: 'Командир',
    summary: 'Координирует отряд, стабилизирует строй и подаёт целеуказание.',
    defaultBehavior: 'tactical',
  },
  scout: {
    label: 'Разведчик',
    summary: 'Быстрое перемещение, раннее обнаружение патрулей и засад.',
    defaultBehavior: 'recon',
  },
  assault: {
    label: 'Штурмовик',
    summary: 'Агрессивный ближний бой, прикрытие прорыва и броски на точки.',
    defaultBehavior: 'aggressive',
  },
  drone_op: {
    label: 'Оператор БПЛА',
    summary: 'Снижает помехи РЭБ отряда и фиксирует воздушные угрозы.',
    defaultBehavior: 'tactical',
  },
  medic: {
    label: 'Медик',
    summary: 'Оперативно поднимает раненых бойцов и подлечивает отряд.',
    defaultBehavior: 'defensive',
  },
  heavy: {
    label: 'Пулемётчик',
    summary: 'Повышенная живучесть и плотный подавляющий огонь по секторам.',
    defaultBehavior: 'defensive',
  },
  sapper: {
    label: 'Сапёр',
    summary: 'Ускоренно отключает узлы РЭБ и ремонтирует союзную технику.',
    defaultBehavior: 'tactical',
  },
  sniper: {
    label: 'Снайпер',
    summary: 'Дальняя точная стрельба из-за укрытий по приоритетным целям.',
    defaultBehavior: 'recon',
  },
};

export const SQUAD_BEHAVIOR_LABELS: Record<SquadBehaviorType, string> = {
  aggressive: 'Штурмовой натиск',
  tactical: 'Тактический строй',
  defensive: 'Удержание укрытий',
  recon: 'Фланговая разведка',
};

export const SQUAD_TEMPLATES: SquadMemberProfile[] = [
  {
    id: 'voron',
    callsign: 'Ворон',
    classId: 'commander',
    roleTitle: 'Командир',
    behavior: 'tactical',
    level: 1,
    xp: 0,
    maxHpBonus: 15,
    accuracyBonus: 0.08,
    speedBonus: 0,
    color: 0x3f4c38,
    gearAccent: 0x5d684a,
    helmet: 'fast_nvg',
    vest: 'plate_6b45',
    backpack: 'radio_pack',
    weapon: 'ak12m',
  },
  {
    id: 'sokol',
    callsign: 'Сокол',
    classId: 'scout',
    roleTitle: 'Разведчик',
    behavior: 'recon',
    level: 1,
    xp: 0,
    maxHpBonus: 0,
    accuracyBonus: 0.09,
    speedBonus: 0.6,
    color: 0x3b4636,
    gearAccent: 0x736c4f,
    helmet: 'boonie',
    vest: 'light_rig',
    backpack: 'assault_25l',
    weapon: 'val',
  },
  {
    id: 'molot',
    callsign: 'Молот',
    classId: 'assault',
    roleTitle: 'Штурмовик',
    behavior: 'aggressive',
    level: 1,
    xp: 0,
    maxHpBonus: 20,
    accuracyBonus: 0.05,
    speedBonus: 0.2,
    color: 0x454d3f,
    gearAccent: 0x4f554b,
    helmet: 'pasgt',
    vest: 'plate_6b45',
    backpack: 'assault_25l',
    weapon: 'ak12m',
  },
  {
    id: 'iskra',
    callsign: 'Искра',
    classId: 'drone_op',
    roleTitle: 'Оператор БПЛА',
    behavior: 'tactical',
    level: 1,
    xp: 0,
    maxHpBonus: 0,
    accuracyBonus: 0.05,
    speedBonus: 0.15,
    color: 0x39433b,
    gearAccent: 0x4a5d66,
    helmet: 'fast_nvg',
    vest: 'light_rig',
    backpack: 'radio_pack',
    weapon: 'val',
  },
  {
    id: 'dok',
    callsign: 'Док',
    classId: 'medic',
    roleTitle: 'Медик',
    behavior: 'defensive',
    level: 1,
    xp: 0,
    maxHpBonus: 10,
    accuracyBonus: 0.03,
    speedBonus: 0.25,
    color: 0x3e493c,
    gearAccent: 0x844038,
    helmet: 'pasgt',
    vest: 'light_rig',
    backpack: 'medic_bag',
    weapon: 'ak12m',
  },
  {
    id: 'granit',
    callsign: 'Гранит',
    classId: 'heavy',
    roleTitle: 'Пулемётчик',
    behavior: 'defensive',
    level: 1,
    xp: 0,
    maxHpBonus: 45,
    accuracyBonus: 0.04,
    speedBonus: -0.3,
    color: 0x363d34,
    gearAccent: 0x595748,
    helmet: 'altyn',
    vest: 'heavy_jugg',
    backpack: 'ammo_carrier',
    weapon: 'pkp',
  },
  {
    id: 'shmel',
    callsign: 'Шмель',
    classId: 'sapper',
    roleTitle: 'Сапёр',
    behavior: 'tactical',
    level: 1,
    xp: 0,
    maxHpBonus: 15,
    accuracyBonus: 0.05,
    speedBonus: 0.1,
    color: 0x464839,
    gearAccent: 0x7c623d,
    helmet: 'pasgt',
    vest: 'plate_6b45',
    backpack: 'ammo_carrier',
    weapon: 'ak12m',
  },
  {
    id: 'yastreb',
    callsign: 'Ястреб',
    classId: 'sniper',
    roleTitle: 'Снайпер',
    behavior: 'recon',
    level: 1,
    xp: 0,
    maxHpBonus: 0,
    accuracyBonus: 0.16,
    speedBonus: 0.2,
    color: 0x374033,
    gearAccent: 0x626b51,
    helmet: 'boonie',
    vest: 'light_rig',
    backpack: 'assault_25l',
    weapon: 'svd',
  },
];

export const VEHICLES_CATALOG: Record<VehicleKind, VehicleSpec> = {
  suv: {
    kind: 'suv',
    name: 'Бронеавтомобиль «Тигр-М»',
    shortName: 'Тигр-М 4×4',
    maxSpeed: 24,
    reverseSpeed: 9,
    accel: 16,
    turnSpeed: 1.9,
    maxHp: 420,
    hasTurret: false,
    isAircraft: false,
    description: 'Быстрый армейский внедорожник с усиленной подвеской.',
  },
  truck: {
    kind: 'truck',
    name: 'Армейский КАМАЗ «Урал»',
    shortName: 'Урал 6×6',
    maxSpeed: 19,
    reverseSpeed: 7,
    accel: 11,
    turnSpeed: 1.45,
    maxHp: 620,
    hasTurret: false,
    isAircraft: false,
    description: 'Тяжёлый полноприводный грузовик снабжения.',
  },
  apc: {
    kind: 'apc',
    name: 'БТР-82А (Автопушка)',
    shortName: 'БТР-82А',
    maxSpeed: 20,
    reverseSpeed: 8,
    accel: 12,
    turnSpeed: 1.55,
    maxHp: 900,
    hasTurret: true,
    isAircraft: false,
    description: 'Колёсный бронетранспортёр с 30-мм башенной автопушкой [ЛКМ].',
  },
  civilian: {
    kind: 'civilian',
    name: 'Гражданский внедорожник',
    shortName: 'УАЗ Гражд.',
    maxSpeed: 22,
    reverseSpeed: 8,
    accel: 14,
    turnSpeed: 2.0,
    maxHp: 240,
    hasTurret: false,
    isAircraft: false,
    description: 'Лёгкий гражданский автомобиль для быстрого перемещения по дорогам.',
  },
  atv: {
    kind: 'atv',
    name: 'Армейский квадроцикл АМ-1',
    shortName: 'Квадроцикл',
    maxSpeed: 26,
    reverseSpeed: 9,
    accel: 21,
    turnSpeed: 2.5,
    maxHp: 170,
    hasTurret: false,
    isAircraft: false,
    description: 'Манёвренный вездеход для лесных троп и бездорожья.',
  },
  heli: {
    kind: 'heli',
    name: 'Транспортный Ми-8АМТШ',
    shortName: 'Вертолёт Ми-8',
    maxSpeed: 32,
    reverseSpeed: 12,
    accel: 18,
    turnSpeed: 1.5,
    maxHp: 780,
    hasTurret: false,
    isAircraft: true,
    description: 'Воздушный транспорт: [Пробел] подъём, [Ctrl] снижение, [W/A/S/D] полёт.',
  },
};

export const GAME_MODES: GameModeMeta[] = [
  {
    id: 'campaign',
    name: 'Сюжетная кампания',
    shortLabel: 'Кампания',
    description: '10 последовательных боевых операций с диалогами, выборами и побочными задачами.',
    objectiveSummary: 'Пройти этапы операции и выполнить приказ командования',
  },
  {
    id: 'freeroam',
    name: 'Свободный патруль',
    shortLabel: 'Песочница',
    description: 'Открытая карта со случайными стычками, техникой, динамическими событиями и РЭБ.',
    objectiveSummary: 'Исследуйте сектор, управляйте техникой и эвакуируйтесь по готовности',
  },
  {
    id: 'multi_stage',
    name: 'Спецоперация',
    shortLabel: 'Многоэтапная',
    description: 'Генерируемая операция из 3 этапов на любой выбранной карте и погоде.',
    objectiveSummary: 'Подавить РЭБ, зачистить укрепрайон и удержать эвакуацию',
  },
  {
    id: 'skirmish',
    name: 'Встречный бой',
    shortLabel: 'Столкновение',
    description: 'Союзный взвод ИИ против волн противника в борьбе за ключевые рубежи карты.',
    objectiveSummary: 'Захватите 3 рубежа при поддержке союзного взвода',
  },
  {
    id: 'defense',
    name: 'Оборона базы',
    shortLabel: 'Оборона',
    description: 'Удерживайте укреплённый опорный пункт против 5 нарастающих штурмовых волн.',
    objectiveSummary: 'Сохранить командный узел до конца 5-й волны',
  },
  {
    id: 'convoy_escort',
    name: 'Сопровождение колонны',
    shortLabel: 'Конвой',
    description: 'Проведите бронеколонну через засады вдоль дороги, расчищая путь и чиня технику.',
    objectiveSummary: 'Довести бронегрузовик до северного выхода целым',
  },
  {
    id: 'search_rescue',
    name: 'Поиск и спасение',
    shortLabel: 'Спасение',
    description: 'Найдите 3 пропавших разведчиков и чёрные ящики в постройках, затем дойдите до LZ.',
    objectiveSummary: 'Спасти всех специалистов и выйти к точке эвакуации',
  },
  {
    id: 'survival',
    name: 'Выживание',
    shortLabel: 'Выживание',
    description: 'Бесконечные волны с меняющейся погодой и временем суток, сбросом припасов и БТР.',
    objectiveSummary: 'Продержаться как можно дольше и набрать максимум очков',
  },
  {
    id: 'training',
    name: 'Военный полигон',
    shortLabel: 'Тренировка',
    description: 'Стрельбище с падающими мишенями, трасса вождения, полёты на вертолёте и БПЛА.',
    objectiveSummary: 'Отработайте стрельбу, вождение техники и управление дронами',
  },
];

export const MAPS_CATALOG: MapCatalogEntry[] = [
  {
    id: 'forest_frontier',
    name: 'Северный лес',
    subtitle: 'Густая лесополоса и окопы',
    description: 'Хвойно-берёзовый массив с передовыми окопами, блиндажами и лесным кордоном.',
    defaultWeather: 'mist',
    defaultTime: 'dawn',
    tacticalFeatures: 'Густая крона, траншеи, узел РЭБ, квадроциклы.',
    vehicles: ['atv', 'suv'],
  },
  {
    id: 'river_kpp',
    name: 'Речной каньон и КПП',
    subtitle: 'Воронки, переправа и блокпост',
    description: 'Кратерное поле перед речной долиной с мостом и укреплённым дорожным КПП.',
    defaultWeather: 'overcast',
    defaultTime: 'day',
    tacticalFeatures: 'Водная преграда, мосты, бетонные доты, БТР.',
    vehicles: ['suv', 'apc'],
  },
  {
    id: 'rural_village',
    name: 'Хутор Заречье',
    subtitle: 'Заброшенная деревня с дворами',
    description: 'Десятки сельских домов с интерьерами, подвалами, плетнями и вышкой РЭБ.',
    defaultWeather: 'rain',
    defaultTime: 'day',
    tacticalFeatures: 'Проходимые дома и подвалы, разрушаемые стёкла и заборы.',
    vehicles: ['civilian', 'suv', 'atv'],
  },
  {
    id: 'ruined_city',
    name: 'Разрушенный город',
    subtitle: 'Многоэтажный квартал и завалы',
    description: 'Проспект с многоэтажными руинами, проходными лестницами, балконами и техникой.',
    defaultWeather: 'storm',
    defaultTime: 'dusk',
    tacticalFeatures: 'Двухуровневый бой, лестничные пролёты, плотные руины.',
    vehicles: ['apc', 'suv'],
  },
  {
    id: 'alpine_base',
    name: 'Высокогорная база',
    subtitle: 'Заснеженный укрепрайон',
    description: 'Бетонный периметр базы, ангары, прожекторы, командный бункер и вертолётная площадка.',
    defaultWeather: 'snow',
    defaultTime: 'dusk',
    tacticalFeatures: 'Прожекторный периметр, ангары, бункер, вертолёт Ми-8.',
    vehicles: ['heli', 'apc', 'truck'],
  },
  {
    id: 'industrial_zone',
    name: 'Промзона «Вектор»',
    subtitle: 'Заводские цеха и склады',
    description: 'Крупный промышленный комплекс с проходными цехами, мостиками, трубами и кранами.',
    defaultWeather: 'overcast',
    defaultTime: 'day',
    tacticalFeatures: 'Простор внутри цехов, металлические галереи, бочки и ящики.',
    vehicles: ['truck', 'apc', 'atv'],
  },
  {
    id: 'mountain_ridge',
    name: 'Перевал «Гранит»',
    subtitle: 'Горный хребет и серпантин',
    description: 'Высокогорный серпантин с крутыми склонами, скальными уступами, дотами и бункерами.',
    defaultWeather: 'mist',
    defaultTime: 'dawn',
    tacticalFeatures: 'Перепады высот, подземные бетонные бункеры, дальний обзор.',
    vehicles: ['atv', 'suv', 'heli'],
  },
  {
    id: 'farmlands',
    name: 'Совхозные поля',
    subtitle: 'Аграрная зона с амбарами и садами',
    description: 'Холмистые пашни, сараи с сеновалами, силосные башни, усадьба с погребом и тракторы.',
    defaultWeather: 'clear',
    defaultTime: 'day',
    tacticalFeatures: 'Открытые сектора прострела, амбары с лестницами, хуторские усадьбы.',
    vehicles: ['civilian', 'atv', 'truck'],
  },
  {
    id: 'coastal_port',
    name: 'Морской порт «Восток»',
    subtitle: 'Причалы, контейнеры и маяк',
    description: 'Береговая линия, грузовые причалы, контейнерный терминал, портовые краны и маяк.',
    defaultWeather: 'rain',
    defaultTime: 'dawn',
    tacticalFeatures: 'Контейнерный лабиринт, портовый ангар, башня маяка.',
    vehicles: ['truck', 'suv', 'apc'],
  },
  {
    id: 'abandoned_airfield',
    name: 'Аэродром «Западный»',
    subtitle: 'ВПП, арочные ангары и вышка КДП',
    description: 'Широкая взлётно-посадочная полоса, 3 арочных ангара, диспетчерская вышка и топливные баки.',
    defaultWeather: 'clear',
    defaultTime: 'night',
    tacticalFeatures: 'Длинная ВПП для разгона и посадки Ми-8, КДП, топливный склад.',
    vehicles: ['heli', 'suv', 'apc'],
  },
  {
    id: 'rail_station',
    name: 'Узловая станция',
    subtitle: 'Железнодорожный вокзал и депо',
    description: 'Магистральные пути с составом товарных вагонов, вокзал с залом и подвалом, семафоры.',
    defaultWeather: 'overcast',
    defaultTime: 'night',
    tacticalFeatures: 'Проходные вагоны, здание вокзала, грузовой двор и ночное освещение.',
    vehicles: ['suv', 'truck', 'atv'],
  },
];

export const WEATHER_OPTIONS: { id: WeatherMode; label: string }[] = [
  { id: 'clear', label: 'Ясно' },
  { id: 'mist', label: 'Утренний туман' },
  { id: 'overcast', label: 'Пасмурно' },
  { id: 'rain', label: 'Дождь' },
  { id: 'storm', label: 'Грозовой шторм' },
  { id: 'snow', label: 'Снегопад' },
];

export const TIME_OF_DAY_OPTIONS: { id: TimeOfDayMode; label: string }[] = [
  { id: 'dawn', label: 'Рассвет' },
  { id: 'day', label: 'День' },
  { id: 'dusk', label: 'Сумерки' },
  { id: 'night', label: 'Ночь (ПНВ/Фонарь)' },
];

export function syncLoadoutWithCharacter(loadout: PlayerLoadout): PlayerLoadout {
  const baseChar = loadout.character
    ? enforceSlotCompatibility(loadout.character)
    : enforceSlotCompatibility({
        ...DEFAULT_CHARACTER_CUSTOMIZATION,
        camoPattern: mapLegacyUniformToCamo(loadout.uniform),
        ...mapLegacyToHelmet(loadout.helmet),
        vest: loadout.vest,
        backpack: loadout.backpack,
      });

  return {
    ...loadout,
    uniform: mapCamoToLegacyUniform(baseChar.camoPattern),
    helmet: mapHelmetToLegacy(baseChar.helmet, baseChar.headwear),
    vest: mapVestToLegacy(baseChar.vest),
    backpack: mapBackpackToLegacy(baseChar.backpack),
    character: baseChar,
  };
}

export const DEFAULT_LOADOUT: PlayerLoadout = {
  name: 'Штатный штурмовик',
  primary: 'ak12m',
  secondary: 'pya',
  optic: 'holo',
  uniform: 'woodland',
  helmet: 'pasgt',
  vest: 'light_rig',
  backpack: 'assault_25l',
  gadget: 'recon_drone',
  character: { ...CHARACTER_CLASSES.assault.defaultCharacter },
};

export const DEFAULT_PRESETS: PlayerLoadout[] = [
  { ...DEFAULT_LOADOUT },
  {
    name: 'Ночной разведчик',
    primary: 'val',
    secondary: 'aps',
    optic: 'thermal',
    uniform: 'spetsnaz',
    helmet: 'fast_nvg',
    vest: 'plate_6b45',
    backpack: 'radio_pack',
    gadget: 'recon_drone',
    character: { ...CHARACTER_CLASSES.drone_op.defaultCharacter },
  },
  {
    name: 'Тяжёлый штурм',
    primary: 'pkp',
    secondary: 'pya',
    optic: 'acog',
    uniform: 'urban',
    helmet: 'altyn',
    vest: 'heavy_jugg',
    backpack: 'ammo_carrier',
    gadget: 'fpv_drone',
    character: { ...CHARACTER_CLASSES.engineer.defaultCharacter },
  },
  {
    name: 'Полевой снайпер',
    primary: 'svd',
    secondary: 'aps',
    optic: 'acog',
    uniform: 'woodland',
    helmet: 'boonie',
    vest: 'light_rig',
    backpack: 'assault_25l',
    gadget: 'rangefinder',
    character: { ...CHARACTER_CLASSES.sniper.defaultCharacter },
  },
];

export const DEFAULT_SETTINGS: GameSettings = {
  difficulty: 'soldier',
  graphicsQuality: 'high',
  mouseSensitivity: 1.0,
  fov: 75,
  masterVolume: 0.75,
  sfxVolume: 0.85,
  ambientVolume: 0.72,
  uiVolume: 0.8,
  radioVolume: 0.9,
  musicVolume: 0.45,
  rainEnabled: true,
  dynamicWeather: true,
  dynamicTimeOfDay: true,
};

export function xpForLevel(level: number): number {
  const clamped = Math.max(1, level);
  return 250 * clamped * (clamped - 1) + 300;
}

export function computeLevelFromXp(xp: number): number {
  let lvl = 1;
  while (lvl < 25 && xp >= xpForLevel(lvl + 1)) {
    lvl += 1;
  }
  return lvl;
}

export function getUnlockedIdsForLevel(level: number): string[] {
  const unlocked = new Set<string>();
  Object.values(PRIMARY_WEAPONS).forEach((w) => {
    if (w.unlockLevel <= level) unlocked.add(`primary:${w.id}`);
  });
  Object.values(SECONDARY_WEAPONS).forEach((w) => {
    if (w.unlockLevel <= level) unlocked.add(`secondary:${w.id}`);
  });
  Object.values(OPTICS).forEach((o) => {
    if (o.unlockLevel <= level) unlocked.add(`optic:${o.id}`);
  });
  Object.values(UNIFORMS).forEach((u) => {
    if (u.unlockLevel <= level) unlocked.add(`uniform:${u.id}`);
  });
  Object.values(HELMETS).forEach((h) => {
    if (h.unlockLevel <= level) unlocked.add(`helmet:${h.id}`);
  });
  Object.values(VESTS).forEach((v) => {
    if (v.unlockLevel <= level) unlocked.add(`vest:${v.id}`);
  });
  Object.values(BACKPACKS).forEach((b) => {
    if (b.unlockLevel <= level) unlocked.add(`backpack:${b.id}`);
  });
  Object.values(GADGETS).forEach((g) => {
    if (g.unlockLevel <= level) unlocked.add(`gadget:${g.id}`);
  });

  const charPools: [string, { id: string; unlockLevel: number }[]][] = [
    ['body', BODY_BUILD_OPTIONS],
    ['face', FACE_TYPE_OPTIONS],
    ['skin', SKIN_TONE_OPTIONS],
    ['facial', FACIAL_DETAIL_OPTIONS],
    ['hair', HAIR_STYLE_OPTIONS],
    ['hairColor', HAIR_COLOR_OPTIONS],
    ['camo', CAMO_PATTERN_OPTIONS],
    ['gearScheme', GEAR_SCHEME_OPTIONS],
    ['top', TOP_STYLE_OPTIONS],
    ['pants', PANTS_STYLE_OPTIONS],
    ['gloves', GLOVES_STYLE_OPTIONS],
    ['boots', BOOTS_STYLE_OPTIONS],
    ['headwear', HEADWEAR_STYLE_OPTIONS],
    ['helmet', HELMET_STYLE_OPTIONS],
    ['balaclava', BALACLAVA_STYLE_OPTIONS],
    ['eyewear', EYEWEAR_STYLE_OPTIONS],
    ['headset', HEADSET_STYLE_OPTIONS],
    ['vest', VEST_STYLE_OPTIONS],
    ['chestRig', CHEST_RIG_STYLE_OPTIONS],
    ['backpack', BACKPACK_STYLE_OPTIONS],
    ['pouches', POUCH_STYLE_OPTIONS],
    ['radio', RADIO_STYLE_OPTIONS],
    ['kneePads', KNEEPAD_STYLE_OPTIONS],
    ['accessory', ACCESSORY_STYLE_OPTIONS],
  ];
  for (const [prefix, list] of charPools) {
    for (const item of list) {
      if (item.unlockLevel <= level) {
        unlocked.add(`${prefix}:${item.id}`);
      }
    }
  }

  return Array.from(unlocked);
}

export const ACHIEVEMENTS_CATALOG: AchievementSpec[] = [
  {
    id: 'first_blood',
    title: 'Боевое крещение',
    description: 'Уничтожьте первого противника в бою.',
    xpReward: 100,
    check: (s) => s.totalKills >= 1,
  },
  {
    id: 'marksman_25',
    title: 'Ворошиловский стрелок',
    description: 'Сделайте 25 точных попаданий в голову.',
    xpReward: 250,
    check: (s) => s.headshots >= 25,
  },
  {
    id: 'sky_cleaner',
    title: 'Охотник за дронами',
    description: 'Сбейте 10 вражеских БПЛА и FPV-дронов.',
    xpReward: 200,
    check: (s) => s.dronesDestroyed >= 10,
  },
  {
    id: 'ew_breaker',
    title: 'Тишина в эфире',
    description: 'Подавите 5 станций радиоэлектронной борьбы.',
    xpReward: 220,
    check: (s) => s.jammersDisabled >= 5,
  },
  {
    id: 'road_warrior',
    title: 'Механик-водитель',
    description: 'Проедьте или пролетите 1000 метров на военной технике.',
    xpReward: 180,
    check: (s) => s.vehiclesDrivenMeters >= 1000,
  },
  {
    id: 'guardian_angel',
    title: 'Своих не бросаем',
    description: 'Эвакуируйте 5 разведчиков или выживших специалистов.',
    xpReward: 220,
    check: (s) => s.survivorsRescued >= 5,
  },
  {
    id: 'tactical_3',
    title: 'Командир отделения',
    description: 'Завершите не менее 3 сюжетных операций.',
    xpReward: 300,
    check: (_s, p) => p.completedMissions.length >= 3,
  },
  {
    id: 'campaign_master',
    title: 'Герой фронта',
    description: 'Пройдите все 10 операций сюжетной кампании.',
    xpReward: 800,
    check: (_s, p) => p.completedMissions.length >= 10,
  },
  {
    id: 'veteran_100',
    title: 'Сталь и опыт',
    description: 'Ликвидируйте 100 противников за карьеру.',
    xpReward: 350,
    check: (s) => s.totalKills >= 100,
  },
  {
    id: 'mode_explorer',
    title: 'Универсальный солдат',
    description: 'Примите участие минимум в 4 боевых операциях разных режимов.',
    xpReward: 240,
    check: (s) => s.modesPlayed >= 4,
  },
  {
    id: 'level_5',
    title: 'Старший сержант',
    description: 'Достигните 5-го боевого уровня профиля.',
    xpReward: 250,
    check: (_s, p) => p.level >= 5,
  },
  {
    id: 'endurance_15m',
    title: 'Ветеран передовой',
    description: 'Проведите в боевых выходах более 15 минут.',
    xpReward: 200,
    check: (s) => s.playTimeSeconds >= 900,
  },
];
