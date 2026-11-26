import type {
  BackpackId,
  GadgetId,
  HelmetId,
  OpticId,
  PrimaryWeaponId,
  SecondaryWeaponId,
  UniformId,
  VestId,
} from '../game/types';

export type CharacterClassId =
  | 'assault'
  | 'medic'
  | 'engineer'
  | 'scout'
  | 'support'
  | 'sniper'
  | 'drone_op'
  | 'commander';

export type BodyBuildId = 'lean' | 'standard' | 'athletic';
export type FaceTypeId = 'slavic_stern' | 'tactical_scar' | 'veteran_jaw' | 'sharp_recon';
export type SkinToneId = 'fair' | 'olive' | 'tan' | 'bronze';
export type FacialDetailId = 'clean' | 'stubble' | 'beard' | 'camo_paint';
export type HairStyleId = 'bald' | 'buzz' | 'crew' | 'undercut' | 'swept';
export type HairColorId = 'black' | 'dark_brown' | 'chestnut' | 'blond' | 'ash_gray' | 'red_brown';

export type CamoPatternId =
  | 'emr_flora'
  | 'multicam'
  | 'urban_gray'
  | 'arctic_snow'
  | 'spetsnaz_black'
  | 'desert_tan'
  | 'olive_drab'
  | 'ranger_green';

export type GearColorSchemeId = 'ranger' | 'coyote' | 'obsidian' | 'flora' | 'arctic_white';

export type TopStyleId = 'combat_shirt' | 'field_jacket' | 'tactical_tshirt' | 'hooded_anorak';
export type PantsStyleId = 'bdu_cargo' | 'crye_kneepad' | 'heavy_assault' | 'light_recon';
export type GlovesStyleId = 'none' | 'tactical_full' | 'fingerless' | 'armored_knuckle' | 'light_nomex';
export type BootsStyleId = 'combat_leather' | 'alpine_high' | 'assault_light' | 'desert_suede';

export type HeadwearStyleId = 'none' | 'patrol_cap' | 'boonie' | 'beret';
export type HelmetStyleId = 'none' | 'pasgt_6b47' | 'fast_nvg' | 'altyn' | 'mich_tac';
export type BalaclavaStyleId = 'none' | 'half_mask' | 'full_balaclava' | 'shemagh';
export type EyewearStyleId =
  | 'none'
  | 'goggles_clear'
  | 'goggles_smoke'
  | 'ballistic_glasses'
  | 'nvg_gpnvg';
export type HeadsetStyleId = 'none' | 'comtac_overear' | 'throat_mic' | 'squad_headset';
export type VestStyleId = 'none' | 'light_rig' | 'plate_6b45' | 'heavy_jugg' | 'slick_carrier';
export type ChestRigStyleId = 'none' | 'd3cr_rig' | 'bandolier' | 'medic_pouch_rig';
export type BackpackStyleId =
  | 'none'
  | 'assault_25l'
  | 'medic_bag'
  | 'radio_pack'
  | 'ammo_carrier'
  | 'hydropack';
export type PouchStyleId = 'none' | 'triple_mag' | 'ifak_side' | 'dump_gp' | 'leg_holster_rig';
export type RadioStyleId = 'none' | 'shoulder_ptt' | 'prc152_whip';
export type KneePadsStyleId = 'none' | 'hardshell_x' | 'alta_pro';
export type AccessoryStyleId =
  | 'none'
  | 'tactical_watch'
  | 'morale_patch'
  | 'ir_strobe'
  | 'carabiner_kit';

export type StudioAnimationId =
  | 'stance'
  | 'idle'
  | 'walk'
  | 'run'
  | 'crouch'
  | 'turn'
  | 'interact';

export type StudioCameraPresetId =
  | 'full'
  | 'front'
  | 'back'
  | 'side'
  | 'head'
  | 'torso'
  | 'legs';

export interface CharacterCustomization {
  classId: CharacterClassId;
  bodyBuild: BodyBuildId;
  faceType: FaceTypeId;
  skinTone: SkinToneId;
  facialDetail: FacialDetailId;
  hairStyle: HairStyleId;
  hairColor: HairColorId;
  camoPattern: CamoPatternId;
  gearScheme: GearColorSchemeId;
  top: TopStyleId;
  pants: PantsStyleId;
  gloves: GlovesStyleId;
  boots: BootsStyleId;
  headwear: HeadwearStyleId;
  helmet: HelmetStyleId;
  balaclava: BalaclavaStyleId;
  eyewear: EyewearStyleId;
  headset: HeadsetStyleId;
  vest: VestStyleId;
  chestRig: ChestRigStyleId;
  backpack: BackpackStyleId;
  pouches: PouchStyleId;
  radio: RadioStyleId;
  kneePads: KneePadsStyleId;
  accessory: AccessoryStyleId;
}

export interface CharacterOptionMeta<T extends string = string> {
  id: T;
  name: string;
  description: string;
  unlockLevel: number;
  colorHex?: string;
  armorBonus?: number;
  stealthBonus?: number;
  speedBonus?: number;
  slotBonus?: number;
}

export interface ClassAbilitySpec {
  id: string;
  name: string;
  shortName: string;
  cooldownSec: number;
  durationSec: number;
  description: string;
  accentHex: string;
}

export interface CharacterClassSpec {
  id: CharacterClassId;
  name: string;
  shortTag: string;
  description: string;
  unlockLevel: number;
  baseArmor: number;
  stealthMod: number;
  speedMod: number;
  extraMags: number;
  extraMedkits: number;
  signalBonus: number;
  accentHex: string;
  defaultPrimary: PrimaryWeaponId;
  defaultSecondary: SecondaryWeaponId;
  defaultOptic: OpticId;
  defaultGadget: GadgetId;
  defaultCharacter: CharacterCustomization;
}

export const ACTIVE_CLASS_ABILITIES: Record<CharacterClassId, ClassAbilitySpec> = {
  assault: {
    id: 'adrenaline_surge',
    name: 'Адреналиновый рывок',
    shortName: 'Рывок',
    cooldownSec: 20,
    durationSec: 8,
    description: 'Мгновенно восстанавливает 100% выносливости, ускоряет перезарядку (+35%) и снижает отдачу на 8 сек.',
    accentHex: '#7be495',
  },
  medic: {
    id: 'bio_injector',
    name: 'Полевая медсумка',
    shortName: 'Медпомощь',
    cooldownSec: 24,
    durationSec: 4,
    description: 'Лечит бойца (+48 HP) и всех союзников в радиусе 9 м (+42 HP), ускоряя подъём раненых.',
    accentHex: '#eb6b6b',
  },
  engineer: {
    id: 'field_fortify',
    name: 'Инженерный ремкомплект',
    shortName: 'Ремнабор',
    cooldownSec: 26,
    durationSec: 6,
    description: 'Чинит ближайшую технику и укрытия (+150 HP), восстанавливает броню (+35) и ускоряет взлом РЭБ.',
    accentHex: '#d9a441',
  },
  scout: {
    id: 'thermal_pulse',
    name: 'Тактический скан',
    shortName: 'Скан-импульс',
    cooldownSec: 22,
    durationSec: 9,
    description: 'Обнаруживает и помечает всех врагов и дроны в радиусе 65 м на 9 сек, ускоряя спринт (+15%).',
    accentHex: '#a3d977',
  },
  support: {
    id: 'ammo_resupply',
    name: 'Боевое снабжение',
    shortName: 'Боепитание',
    cooldownSec: 25,
    durationSec: 8,
    description: 'Пополняет +2 магазина и +1 гранату, усиливает бронестойкость отряда (+25% защиты на 8 сек).',
    accentHex: '#f2994a',
  },
  sniper: {
    id: 'steady_breath',
    name: 'Стабилизация дыхания',
    shortName: 'Фокус',
    cooldownSec: 20,
    durationSec: 8,
    description: 'Убирает дрожание прицела и увеличивает пробитие цели на 8 сек.',
    accentHex: '#8bc4d9',
  },
  drone_op: {
    id: 'signal_boost',
    name: 'Усиление канала БПЛА',
    shortName: 'Ретранслятор',
    cooldownSec: 24,
    durationSec: 10,
    description: 'Заряжает батарею дрона на +55%, ускоряет перезарядку FPV и подавляет помехи РЭБ.',
    accentHex: '#56ccf2',
  },
  commander: {
    id: 'rally_order',
    name: 'Командный импульс',
    shortName: 'Сплочение',
    cooldownSec: 26,
    durationSec: 10,
    description: 'Поднимает боевой дух отряда: +25 HP союзникам рядом, точность огня и +25% к скорости.',
    accentHex: '#e5c158',
  },
};

export const BODY_BUILD_OPTIONS: CharacterOptionMeta<BodyBuildId>[] = [
  { id: 'lean', name: 'Поджарое', description: 'Облегчённый силуэт, быстрая манёвренность', unlockLevel: 1, speedBonus: 0.04, stealthBonus: 0.04 },
  { id: 'standard', name: 'Стандартное', description: 'Сбалансированные армейские пропорции', unlockLevel: 1 },
  { id: 'athletic', name: 'Атлетичное', description: 'Усиленный плечевой пояс для тяжёлой брони', unlockLevel: 1, armorBonus: 8, speedBonus: -0.02 },
];

export const FACE_TYPE_OPTIONS: CharacterOptionMeta<FaceTypeId>[] = [
  { id: 'slavic_stern', name: 'Строгий профиль', description: 'Чёткие скулы, спокойный прищур', unlockLevel: 1 },
  { id: 'tactical_scar', name: 'Шрам ветерана', description: 'Боевой шрам через бровь и скулу', unlockLevel: 1 },
  { id: 'veteran_jaw', name: 'Массивная челюсть', description: 'Волевые черты командира штурмовой группы', unlockLevel: 1 },
  { id: 'sharp_recon', name: 'Острые черты', description: 'Собранное лицо разведчика-наблюдателя', unlockLevel: 1 },
];

export const SKIN_TONE_OPTIONS: CharacterOptionMeta<SkinToneId>[] = [
  { id: 'fair', name: 'Светлый', description: 'Северный оттенок кожи', unlockLevel: 1, colorHex: '#d4ab8e' },
  { id: 'olive', name: 'Оливковый', description: 'Смугло-оливковый тон', unlockLevel: 1, colorHex: '#c39776' },
  { id: 'tan', name: 'Загорелый', description: 'Полевой загар', unlockLevel: 1, colorHex: '#ab7c5b' },
  { id: 'bronze', name: 'Тёмно-бронзовый', description: 'Южный смуглый оттенок', unlockLevel: 1, colorHex: '#885b3f' },
];

export const FACIAL_DETAIL_OPTIONS: CharacterOptionMeta<FacialDetailId>[] = [
  { id: 'clean', name: 'Гладко выбрит', description: 'Уставной вид без растительности', unlockLevel: 1 },
  { id: 'stubble', name: 'Трёхдневная щетина', description: 'Полевая щетина разведвыхода', unlockLevel: 1 },
  { id: 'beard', name: 'Борода', description: 'Аккуратная тактическая борода', unlockLevel: 2 },
  { id: 'camo_paint', name: 'Боевой грим', description: 'Маскировочные полосы на скулах', unlockLevel: 2, stealthBonus: 0.03 },
];

export const HAIR_STYLE_OPTIONS: CharacterOptionMeta<HairStyleId>[] = [
  { id: 'bald', name: 'Налысо', description: 'Чисто выбритая голова', unlockLevel: 1 },
  { id: 'buzz', name: 'Армейский ёжик', description: 'Короткая уставная стрижка', unlockLevel: 1 },
  { id: 'crew', name: 'Полубокс', description: 'Аккуратный верх и выбритые виски', unlockLevel: 1 },
  { id: 'undercut', name: 'Андеркат', description: 'Удлинённая чёлка и короткие бока', unlockLevel: 2 },
  { id: 'swept', name: 'Зачёс назад', description: 'Плотная укладка под гарнитуру', unlockLevel: 2 },
];

export const HAIR_COLOR_OPTIONS: CharacterOptionMeta<HairColorId>[] = [
  { id: 'black', name: 'Угольно-чёрный', description: 'Тёмный пигмент', unlockLevel: 1, colorHex: '#19191b' },
  { id: 'dark_brown', name: 'Тёмно-русый', description: 'Натуральный тёмный шатен', unlockLevel: 1, colorHex: '#33261d' },
  { id: 'chestnut', name: 'Каштановый', description: 'Тёплый коричневый оттенок', unlockLevel: 1, colorHex: '#593b28' },
  { id: 'blond', name: 'Светло-русый', description: 'Выгоревший светлый тон', unlockLevel: 1, colorHex: '#a98e62' },
  { id: 'ash_gray', name: 'Седой пепел', description: 'Серебристо-серый цвет ветерана', unlockLevel: 2, colorHex: '#7d8285' },
  { id: 'red_brown', name: 'Медно-рыжий', description: 'Тёмно-рыжий оттенок', unlockLevel: 1, colorHex: '#7a4128' },
];

export const CAMO_PATTERN_OPTIONS: CharacterOptionMeta<CamoPatternId>[] = [
  { id: 'emr_flora', name: 'ЕМР «Цифра»', description: 'Российский цифровой лесной камуфляж', unlockLevel: 1, colorHex: '#43553b', stealthBonus: 0.1 },
  { id: 'olive_drab', name: 'Олива', description: 'Классическая полевая однотонная расцветка', unlockLevel: 1, colorHex: '#4f573d', stealthBonus: 0.08 },
  { id: 'ranger_green', name: 'Рейнджер-грин', description: 'Приглушённый серо-зелёный тон спецподразделений', unlockLevel: 1, colorHex: '#465041', stealthBonus: 0.1 },
  { id: 'multicam', name: 'Мультикам', description: 'Универсальный всесезонный паттерн', unlockLevel: 2, colorHex: '#6b674c', stealthBonus: 0.14 },
  { id: 'urban_gray', name: 'Городской сланец', description: 'Серые пятна для бетона и руин', unlockLevel: 2, colorHex: '#4a5156', stealthBonus: 0.12 },
  { id: 'desert_tan', name: 'Пустынный песок', description: 'Светло-охристый аридный камуфляж', unlockLevel: 3, colorHex: '#938361', stealthBonus: 0.12 },
  { id: 'arctic_snow', name: 'Арктический маскхалат', description: 'Бело-серый зимний паттерн', unlockLevel: 4, colorHex: '#c6ced2', stealthBonus: 0.16 },
  { id: 'spetsnaz_black', name: 'Ночной обсидиан', description: 'Тёмная штурмовая расцветка для ночных рейдов', unlockLevel: 5, colorHex: '#202427', stealthBonus: 0.2 },
];

export const GEAR_SCHEME_OPTIONS: CharacterOptionMeta<GearColorSchemeId>[] = [
  { id: 'ranger', name: 'Олива / Рейнджер', description: 'Зелёно-оливковая стропа и подсумки', unlockLevel: 1, colorHex: '#47503d' },
  { id: 'coyote', name: 'Койот', description: 'Песчано-коричневая кордура', unlockLevel: 1, colorHex: '#7d6b4c' },
  { id: 'obsidian', name: 'Чёрный тактик', description: 'Матовая чёрная экипировка', unlockLevel: 1, colorHex: '#212529' },
  { id: 'flora', name: 'Тёмный мох', description: 'Глубокий лесной оттенок', unlockLevel: 2, colorHex: '#354230' },
  { id: 'arctic_white', name: 'Зимний чехол', description: 'Снежно-серая маскировочная стропа', unlockLevel: 3, colorHex: '#adb6bc' },
];

export const TOP_STYLE_OPTIONS: CharacterOptionMeta<TopStyleId>[] = [
  { id: 'combat_shirt', name: 'Боевая рубаха UBACS', description: 'Дышащий торс + усиленные рукава с карманами', unlockLevel: 1 },
  { id: 'field_jacket', name: 'Полевой китель ВКПО', description: 'Плотный всепогодный китель с воротником-стойкой', unlockLevel: 1, armorBonus: 4 },
  { id: 'tactical_tshirt', name: 'Тактическая футболка', description: 'Открытые предплечья для жаркого климата', unlockLevel: 1, speedBonus: 0.03 },
  { id: 'hooded_anorak', name: 'Штурмовая куртка-анорак', description: 'Усиленная ветрозащитная куртка с капюшоном', unlockLevel: 3, armorBonus: 6, stealthBonus: 0.04 },
];

export const PANTS_STYLE_OPTIONS: CharacterOptionMeta<PantsStyleId>[] = [
  { id: 'bdu_cargo', name: 'Полевые брюки BDU', description: 'Классические карго-брюки с набедренными карманами', unlockLevel: 1 },
  { id: 'crye_kneepad', name: 'Тактические G3', description: 'Эргономичный крой со встроенными вставками', unlockLevel: 2, speedBonus: 0.02 },
  { id: 'heavy_assault', name: 'Штурмовые усиленные', description: 'Кевларовые накладки на бёдра и голени', unlockLevel: 4, armorBonus: 6, speedBonus: -0.02 },
  { id: 'light_recon', name: 'Лёгкие разведчика', description: 'Бесшумная ткань для быстрого передвижения', unlockLevel: 2, stealthBonus: 0.05, speedBonus: 0.03 },
];

export const GLOVES_STYLE_OPTIONS: CharacterOptionMeta<GlovesStyleId>[] = [
  { id: 'none', name: 'Без перчаток', description: 'Голые кисти рук', unlockLevel: 1 },
  { id: 'tactical_full', name: 'Механикс закрытые', description: 'Полнопалые стрелковые перчатки', unlockLevel: 1 },
  { id: 'fingerless', name: 'Беспалые', description: 'Максимальная чувствительность спуска', unlockLevel: 1 },
  { id: 'armored_knuckle', name: 'С карбоновыми накладками', description: 'Усиленная защита костяшек', unlockLevel: 3, armorBonus: 3 },
  { id: 'light_nomex', name: 'Номекс огнестойкие', description: 'Облегчённые штурмовые перчатки', unlockLevel: 2 },
];

export const BOOTS_STYLE_OPTIONS: CharacterOptionMeta<BootsStyleId>[] = [
  { id: 'combat_leather', name: 'Армейские берцы', description: 'Классические кожаные ботинки с высоким берцем', unlockLevel: 1 },
  { id: 'alpine_high', name: 'Горные треккинговые', description: 'Усиленный рант и высокий протектор', unlockLevel: 2, armorBonus: 2 },
  { id: 'assault_light', name: 'Кроссовки-берцы Lowa', description: 'Лёгкие штурмовые ботинки для города', unlockLevel: 2, speedBonus: 0.04 },
  { id: 'desert_suede', name: 'Пустынные замшевые', description: 'Вентилируемые замшевые ботинки', unlockLevel: 1, speedBonus: 0.02 },
];

export const HEADWEAR_STYLE_OPTIONS: CharacterOptionMeta<HeadwearStyleId>[] = [
  { id: 'none', name: 'Без головного убора', description: 'Открытая голова', unlockLevel: 1 },
  { id: 'patrol_cap', name: 'Полевая кепка', description: 'Тактическая кепка с липучкой под патч', unlockLevel: 1, stealthBonus: 0.02 },
  { id: 'boonie', name: 'Панама разведчика', description: 'Широкополая панама, разбивающая силуэт', unlockLevel: 1, stealthBonus: 0.06 },
  { id: 'beret', name: 'Командирский берет', description: 'Форменный берет элитного подразделения', unlockLevel: 3 },
];

export const HELMET_STYLE_OPTIONS: CharacterOptionMeta<HelmetStyleId>[] = [
  { id: 'none', name: 'Без шлема', description: 'Свободная голова без баллистической защиты', unlockLevel: 1 },
  { id: 'pasgt_6b47', name: '6Б47 «Ратник»', description: 'Штатный общевойсковой кевларовый шлем', unlockLevel: 1, armorBonus: 12 },
  { id: 'mich_tac', name: 'MICH-2000 тактик', description: 'Шлем средней посадки с планкой рельс', unlockLevel: 2, armorBonus: 14 },
  { id: 'fast_nvg', name: 'OPS-CORE FAST + ПНВ', description: 'Облегчённый шлем с боковыми рельсами и креплением ПНВ', unlockLevel: 3, armorBonus: 16 },
  { id: 'altyn', name: 'Алтын-М с забралом', description: 'Тяжёлый титановый штурмовой шлем с бронестеклом', unlockLevel: 6, armorBonus: 32, speedBonus: -0.04 },
];

export const BALACLAVA_STYLE_OPTIONS: CharacterOptionMeta<BalaclavaStyleId>[] = [
  { id: 'none', name: 'Открытое лицо', description: 'Без маски на лице', unlockLevel: 1 },
  { id: 'half_mask', name: 'Полумаска-бафф', description: 'Закрывает нос, челюсть и шею', unlockLevel: 1, stealthBonus: 0.02 },
  { id: 'full_balaclava', name: 'Полная балаклава', description: 'Скрывает лицо, оставляя прорезь для глаз', unlockLevel: 2, stealthBonus: 0.04 },
  { id: 'shemagh', name: 'Шемаг-арафатка', description: 'Обмотка шеи и нижней части лица', unlockLevel: 2, stealthBonus: 0.03 },
];

export const EYEWEAR_STYLE_OPTIONS: CharacterOptionMeta<EyewearStyleId>[] = [
  { id: 'none', name: 'Без очков', description: 'Открытый взгляд', unlockLevel: 1 },
  { id: 'ballistic_glasses', name: 'Баллистические очки', description: 'Противоосколочные стрелковые очки', unlockLevel: 1 },
  { id: 'goggles_clear', name: 'Тактические очки (прозр.)', description: 'Закрытая противопылевая маска', unlockLevel: 1, armorBonus: 2 },
  { id: 'goggles_smoke', name: 'Штурмовые дымчатые', description: 'Затемнённая поликарбонатная линза', unlockLevel: 2, armorBonus: 2 },
  { id: 'nvg_gpnvg', name: 'Панорамный ПНВ GPNVG', description: 'Четырёхтрубный прибор ночного видения', unlockLevel: 5, armorBonus: 3 },
];

export const HEADSET_STYLE_OPTIONS: CharacterOptionMeta<HeadsetStyleId>[] = [
  { id: 'none', name: 'Без гарнитуры', description: 'Обычный слуховой профиль', unlockLevel: 1 },
  { id: 'throat_mic', name: 'Ларингофон', description: 'Скрытный шейный датчик связи', unlockLevel: 1 },
  { id: 'comtac_overear', name: 'Активные наушники Peltor', description: 'Защита слуха и микрофон на дужке', unlockLevel: 2 },
  { id: 'squad_headset', name: 'Командная гарнитура', description: 'Двухканальная гарнитура со встроенной дужкой', unlockLevel: 3 },
];

export const VEST_STYLE_OPTIONS: CharacterOptionMeta<VestStyleId>[] = [
  { id: 'none', name: 'Без бронежилета', description: 'Только форма без бронеплит', unlockLevel: 1, armorBonus: 0, speedBonus: 0.05 },
  { id: 'slick_carrier', name: 'Скрытный Slick', description: 'Низкопрофильный плитник для разведки', unlockLevel: 1, armorBonus: 28, speedBonus: 0.02 },
  { id: 'light_rig', name: 'Штурмовой JPC', description: 'Лёгкий модульный плитник со стропами MOLLE', unlockLevel: 1, armorBonus: 38, speedBonus: 0 },
  { id: 'plate_6b45', name: 'Бронежилет 6Б45', description: 'Армейский жилет с боковой и паховой защитой', unlockLevel: 3, armorBonus: 72, speedBonus: -0.05 },
  { id: 'heavy_jugg', name: 'Штурмовой «Форт-Т»', description: 'Тяжёлый комплект с броневоротником и наплечниками', unlockLevel: 6, armorBonus: 115, speedBonus: -0.11 },
];

export const CHEST_RIG_STYLE_OPTIONS: CharacterOptionMeta<ChestRigStyleId>[] = [
  { id: 'none', name: 'Без нагрудника', description: 'Свободная передняя панель', unlockLevel: 1 },
  { id: 'd3cr_rig', name: 'Нагрудник D3CR', description: 'Компактная панель под 4 магазина и утилитарки', unlockLevel: 1, slotBonus: 1 },
  { id: 'bandolier', name: 'Бандольера пулемётчика', description: 'Дополнительные секции боепитания', unlockLevel: 2, slotBonus: 2 },
  { id: 'medic_pouch_rig', name: 'Медпанель быстрого доступа', description: 'Фронтальный органайзер с турникетами', unlockLevel: 2, slotBonus: 1 },
];

export const BACKPACK_STYLE_OPTIONS: CharacterOptionMeta<BackpackStyleId>[] = [
  { id: 'none', name: 'Без рюкзака', description: 'Минимальный силуэт спины', unlockLevel: 1 },
  { id: 'hydropack', name: 'Гидратор-спинка', description: 'Плоский ранец с питьевой системой', unlockLevel: 1, speedBonus: 0.02 },
  { id: 'assault_25l', name: 'Штурмовой ранец 25л', description: 'Сбалансированный боевой рюкзак', unlockLevel: 1, slotBonus: 1 },
  { id: 'medic_bag', name: 'Медрюкзак «Эвак»', description: 'Полевой медицинский ранец с маркировкой', unlockLevel: 2, slotBonus: 2 },
  { id: 'radio_pack', name: 'Рюкзак связи и БПЛА', description: 'Защищённый кейс с ретранслятором', unlockLevel: 3, slotBonus: 1 },
  { id: 'ammo_carrier', name: 'Короб-ранец БК', description: 'Увеличенный носимый боекомплект', unlockLevel: 5, slotBonus: 3, speedBonus: -0.03 },
];

export const POUCH_STYLE_OPTIONS: CharacterOptionMeta<PouchStyleId>[] = [
  { id: 'none', name: 'Без подсумков', description: 'Чистый пояс без навеса', unlockLevel: 1 },
  { id: 'triple_mag', name: 'Тройной подсумок АК', description: 'Быстрые подсумки на поясе и плитнике', unlockLevel: 1, slotBonus: 1 },
  { id: 'ifak_side', name: 'Аптечка IFAK', description: 'Боковой отрывной медицинский подсумок', unlockLevel: 1 },
  { id: 'dump_gp', name: 'Сбросник + утилитарка', description: 'Сумка сброса магазинов на ремне', unlockLevel: 2, slotBonus: 1 },
  { id: 'leg_holster_rig', name: 'Набедренная платформа', description: 'Кобура и спаренный подсумок на правом бедре', unlockLevel: 2, slotBonus: 1 },
];

export const RADIO_STYLE_OPTIONS: CharacterOptionMeta<RadioStyleId>[] = [
  { id: 'none', name: 'Без рации', description: 'Внешняя станция не закреплена', unlockLevel: 1 },
  { id: 'shoulder_ptt', name: 'Тангента на плече', description: 'Кнопка PTT и кабель на лямке', unlockLevel: 1 },
  { id: 'prc152_whip', name: 'Станция Р-187 + антенна', description: 'Тактическая рация с гибкой антенной за спиной', unlockLevel: 2 },
];

export const KNEEPAD_STYLE_OPTIONS: CharacterOptionMeta<KneePadsStyleId>[] = [
  { id: 'none', name: 'Без наколенников', description: 'Тканевые колени без щитков', unlockLevel: 1 },
  { id: 'alta_pro', name: 'Мягкие тактические', description: 'Анатомические накладки на стропах', unlockLevel: 1, armorBonus: 2 },
  { id: 'hardshell_x', name: 'Жёсткие X-щитки', description: 'Полимерные противоударные чашки', unlockLevel: 2, armorBonus: 4 },
];

export const ACCESSORY_STYLE_OPTIONS: CharacterOptionMeta<AccessoryStyleId>[] = [
  { id: 'none', name: 'Без доп. аксессуаров', description: 'Минималистичная сборка', unlockLevel: 1 },
  { id: 'tactical_watch', name: 'Тактические часы', description: 'Защищённые часы с люминесцентным экраном', unlockLevel: 1 },
  { id: 'morale_patch', name: 'Патч-шеврон «Беркут»', description: 'Полевой опознавательный шеврон на рукаве', unlockLevel: 1 },
  { id: 'ir_strobe', name: 'ИК-маяк на шлеме/плече', description: 'Стробоскоп опознавания свой-чужой', unlockLevel: 3 },
  { id: 'carabiner_kit', name: 'Карабины и турникет', description: 'Штурмовой карабин и жгут на груди', unlockLevel: 2 },
];

export const CHARACTER_CLASSES: Record<CharacterClassId, CharacterClassSpec> = {
  assault: {
    id: 'assault',
    name: 'Универсальный боец',
    shortTag: 'ШТУРМ',
    description: 'Сбалансированный боец передовой с усиленной бронезащитой и рывком на адреналине.',
    unlockLevel: 1,
    baseArmor: 15,
    stealthMod: 0,
    speedMod: 0,
    extraMags: 1,
    extraMedkits: 0,
    signalBonus: 0,
    accentHex: '#7be495',
    defaultPrimary: 'ak12m',
    defaultSecondary: 'pya',
    defaultOptic: 'holo',
    defaultGadget: 'recon_drone',
    defaultCharacter: {
      classId: 'assault',
      bodyBuild: 'athletic',
      faceType: 'slavic_stern',
      skinTone: 'olive',
      facialDetail: 'stubble',
      hairStyle: 'crew',
      hairColor: 'dark_brown',
      camoPattern: 'emr_flora',
      gearScheme: 'ranger',
      top: 'combat_shirt',
      pants: 'crye_kneepad',
      gloves: 'armored_knuckle',
      boots: 'combat_leather',
      headwear: 'none',
      helmet: 'pasgt_6b47',
      balaclava: 'half_mask',
      eyewear: 'goggles_smoke',
      headset: 'comtac_overear',
      vest: 'plate_6b45',
      chestRig: 'd3cr_rig',
      backpack: 'assault_25l',
      pouches: 'triple_mag',
      radio: 'shoulder_ptt',
      kneePads: 'hardshell_x',
      accessory: 'tactical_watch',
    },
  },
  scout: {
    id: 'scout',
    name: 'Разведчик',
    shortTag: 'ПОИСК',
    description: 'Минимальная заметность, высокая скорость марша и панама или лёгкий шлем для скрытных флангов.',
    unlockLevel: 1,
    baseArmor: 0,
    stealthMod: 0.14,
    speedMod: 0.08,
    extraMags: 0,
    extraMedkits: 0,
    signalBonus: 10,
    accentHex: '#a3d977',
    defaultPrimary: 'val',
    defaultSecondary: 'aps',
    defaultOptic: 'holo',
    defaultGadget: 'rangefinder',
    defaultCharacter: {
      classId: 'scout',
      bodyBuild: 'lean',
      faceType: 'sharp_recon',
      skinTone: 'tan',
      facialDetail: 'camo_paint',
      hairStyle: 'buzz',
      hairColor: 'black',
      camoPattern: 'multicam',
      gearScheme: 'flora',
      top: 'hooded_anorak',
      pants: 'light_recon',
      gloves: 'fingerless',
      boots: 'assault_light',
      headwear: 'boonie',
      helmet: 'none',
      balaclava: 'shemagh',
      eyewear: 'ballistic_glasses',
      headset: 'throat_mic',
      vest: 'slick_carrier',
      chestRig: 'd3cr_rig',
      backpack: 'hydropack',
      pouches: 'leg_holster_rig',
      radio: 'shoulder_ptt',
      kneePads: 'alta_pro',
      accessory: 'morale_patch',
    },
  },
  medic: {
    id: 'medic',
    name: 'Медик',
    shortTag: 'ЭВАК',
    description: 'Расширенный запас полевых аптечек, быстрая помощь отряду и специализированная медвыкладка.',
    unlockLevel: 1,
    baseArmor: 5,
    stealthMod: 0.03,
    speedMod: 0.03,
    extraMags: 0,
    extraMedkits: 2,
    signalBonus: 0,
    accentHex: '#eb6b6b',
    defaultPrimary: 'ak12m',
    defaultSecondary: 'pya',
    defaultOptic: 'holo',
    defaultGadget: 'field_medkit',
    defaultCharacter: {
      classId: 'medic',
      bodyBuild: 'standard',
      faceType: 'slavic_stern',
      skinTone: 'fair',
      facialDetail: 'clean',
      hairStyle: 'crew',
      hairColor: 'chestnut',
      camoPattern: 'ranger_green',
      gearScheme: 'coyote',
      top: 'combat_shirt',
      pants: 'bdu_cargo',
      gloves: 'light_nomex',
      boots: 'combat_leather',
      headwear: 'none',
      helmet: 'mich_tac',
      balaclava: 'none',
      eyewear: 'goggles_clear',
      headset: 'squad_headset',
      vest: 'light_rig',
      chestRig: 'medic_pouch_rig',
      backpack: 'medic_bag',
      pouches: 'ifak_side',
      radio: 'shoulder_ptt',
      kneePads: 'alta_pro',
      accessory: 'carabiner_kit',
    },
  },
  engineer: {
    id: 'engineer',
    name: 'Инженер',
    shortTag: 'САПЁР',
    description: 'Тяжёлое бронирование, подавление техники и расширенный носимый боекомплект.',
    unlockLevel: 1,
    baseArmor: 20,
    stealthMod: -0.04,
    speedMod: -0.02,
    extraMags: 2,
    extraMedkits: 0,
    signalBonus: 8,
    accentHex: '#d9a441',
    defaultPrimary: 'pkp',
    defaultSecondary: 'pya',
    defaultOptic: 'iron',
    defaultGadget: 'fpv_drone',
    defaultCharacter: {
      classId: 'engineer',
      bodyBuild: 'athletic',
      faceType: 'veteran_jaw',
      skinTone: 'olive',
      facialDetail: 'beard',
      hairStyle: 'buzz',
      hairColor: 'dark_brown',
      camoPattern: 'urban_gray',
      gearScheme: 'obsidian',
      top: 'field_jacket',
      pants: 'heavy_assault',
      gloves: 'armored_knuckle',
      boots: 'alpine_high',
      headwear: 'none',
      helmet: 'altyn',
      balaclava: 'full_balaclava',
      eyewear: 'none',
      headset: 'throat_mic',
      vest: 'heavy_jugg',
      chestRig: 'bandolier',
      backpack: 'ammo_carrier',
      pouches: 'dump_gp',
      radio: 'prc152_whip',
      kneePads: 'hardshell_x',
      accessory: 'carabiner_kit',
    },
  },
  sniper: {
    id: 'sniper',
    name: 'Снайпер',
    shortTag: 'ДАЛЬНИЙ',
    description: 'Точная работа на предельной дистанции, маскировка силуэта и оптика высокой кратности.',
    unlockLevel: 1,
    baseArmor: 4,
    stealthMod: 0.16,
    speedMod: 0.02,
    extraMags: 1,
    extraMedkits: 0,
    signalBonus: 5,
    accentHex: '#8bc4d9',
    defaultPrimary: 'svd',
    defaultSecondary: 'aps',
    defaultOptic: 'acog',
    defaultGadget: 'rangefinder',
    defaultCharacter: {
      classId: 'sniper',
      bodyBuild: 'lean',
      faceType: 'sharp_recon',
      skinTone: 'fair',
      facialDetail: 'camo_paint',
      hairStyle: 'swept',
      hairColor: 'ash_gray',
      camoPattern: 'olive_drab',
      gearScheme: 'flora',
      top: 'hooded_anorak',
      pants: 'light_recon',
      gloves: 'fingerless',
      boots: 'alpine_high',
      headwear: 'boonie',
      helmet: 'none',
      balaclava: 'half_mask',
      eyewear: 'ballistic_glasses',
      headset: 'comtac_overear',
      vest: 'slick_carrier',
      chestRig: 'd3cr_rig',
      backpack: 'hydropack',
      pouches: 'triple_mag',
      radio: 'shoulder_ptt',
      kneePads: 'alta_pro',
      accessory: 'tactical_watch',
    },
  },
  drone_op: {
    id: 'drone_op',
    name: 'Оператор БПЛА',
    shortTag: 'ВОЗДУХ',
    description: 'Увеличенная дальность канала управления дронами, устойчивость к РЭБ и ранец ретранслятора.',
    unlockLevel: 1,
    baseArmor: 6,
    stealthMod: 0.05,
    speedMod: 0.04,
    extraMags: 0,
    extraMedkits: 0,
    signalBonus: 26,
    accentHex: '#56ccf2',
    defaultPrimary: 'val',
    defaultSecondary: 'pya',
    defaultOptic: 'holo',
    defaultGadget: 'recon_drone',
    defaultCharacter: {
      classId: 'drone_op',
      bodyBuild: 'standard',
      faceType: 'tactical_scar',
      skinTone: 'olive',
      facialDetail: 'stubble',
      hairStyle: 'undercut',
      hairColor: 'black',
      camoPattern: 'spetsnaz_black',
      gearScheme: 'obsidian',
      top: 'combat_shirt',
      pants: 'crye_kneepad',
      gloves: 'tactical_full',
      boots: 'assault_light',
      headwear: 'none',
      helmet: 'fast_nvg',
      balaclava: 'half_mask',
      eyewear: 'nvg_gpnvg',
      headset: 'squad_headset',
      vest: 'light_rig',
      chestRig: 'd3cr_rig',
      backpack: 'radio_pack',
      pouches: 'ifak_side',
      radio: 'prc152_whip',
      kneePads: 'alta_pro',
      accessory: 'ir_strobe',
    },
  },
  commander: {
    id: 'commander',
    name: 'Командир',
    shortTag: 'ШТАБ',
    description: 'Универсальный тактический профиль с усиленной связью, координацией отряда и сбалансированной бронёй.',
    unlockLevel: 1,
    baseArmor: 12,
    stealthMod: 0.04,
    speedMod: 0.03,
    extraMags: 1,
    extraMedkits: 1,
    signalBonus: 18,
    accentHex: '#e5c158',
    defaultPrimary: 'ak12m',
    defaultSecondary: 'aps',
    defaultOptic: 'acog',
    defaultGadget: 'recon_drone',
    defaultCharacter: {
      classId: 'commander',
      bodyBuild: 'standard',
      faceType: 'veteran_jaw',
      skinTone: 'tan',
      facialDetail: 'beard',
      hairStyle: 'crew',
      hairColor: 'ash_gray',
      camoPattern: 'emr_flora',
      gearScheme: 'coyote',
      top: 'field_jacket',
      pants: 'crye_kneepad',
      gloves: 'tactical_full',
      boots: 'combat_leather',
      headwear: 'beret',
      helmet: 'none',
      balaclava: 'none',
      eyewear: 'ballistic_glasses',
      headset: 'squad_headset',
      vest: 'plate_6b45',
      chestRig: 'none',
      backpack: 'radio_pack',
      pouches: 'leg_holster_rig',
      radio: 'prc152_whip',
      kneePads: 'hardshell_x',
      accessory: 'morale_patch',
    },
  },
  support: {
    id: 'support',
    name: 'Поддержка',
    shortTag: 'ОГНЕВАЯ',
    description: 'Пулемётное подавление, увеличенный боекомплект и пополнение патронов/брони для отряда.',
    unlockLevel: 1,
    baseArmor: 22,
    stealthMod: -0.04,
    speedMod: -0.02,
    extraMags: 3,
    extraMedkits: 0,
    signalBonus: 4,
    accentHex: '#f2994a',
    defaultPrimary: 'pkp',
    defaultSecondary: 'pya',
    defaultOptic: 'holo',
    defaultGadget: 'recon_drone',
    defaultCharacter: {
      classId: 'support',
      bodyBuild: 'athletic',
      faceType: 'veteran_jaw',
      skinTone: 'olive',
      facialDetail: 'beard',
      hairStyle: 'crew',
      hairColor: 'dark_brown',
      camoPattern: 'emr_flora',
      gearScheme: 'coyote',
      top: 'field_jacket',
      pants: 'heavy_assault',
      gloves: 'armored_knuckle',
      boots: 'combat_leather',
      headwear: 'none',
      helmet: 'pasgt_6b47',
      balaclava: 'half_mask',
      eyewear: 'goggles_clear',
      headset: 'comtac_overear',
      vest: 'plate_6b45',
      chestRig: 'bandolier',
      backpack: 'ammo_carrier',
      pouches: 'triple_mag',
      radio: 'shoulder_ptt',
      kneePads: 'hardshell_x',
      accessory: 'carabiner_kit',
    },
  },
};

export const DEFAULT_CHARACTER_CUSTOMIZATION: CharacterCustomization = {
  ...CHARACTER_CLASSES.assault.defaultCharacter,
};

export const STUDIO_ANIMATIONS: { id: StudioAnimationId; label: string }[] = [
  { id: 'stance', label: 'Боевая стойка' },
  { id: 'idle', label: 'Ожидание' },
  { id: 'walk', label: 'Ходьба' },
  { id: 'run', label: 'Бег' },
  { id: 'crouch', label: 'Присед' },
  { id: 'turn', label: 'Осмотр 360°' },
  { id: 'interact', label: 'Связь / Осмотр' },
];

export const STUDIO_CAMERA_PRESETS: { id: StudioCameraPresetId; label: string }[] = [
  { id: 'full', label: 'В полный рост' },
  { id: 'front', label: 'Спереди' },
  { id: 'back', label: 'Сзади' },
  { id: 'side', label: 'Сбоку' },
  { id: 'head', label: 'Голова и лицо' },
  { id: 'torso', label: 'Броня и обвес' },
  { id: 'legs', label: 'Ноги и обувь' },
];

export function mapCamoToLegacyUniform(camo: CamoPatternId): UniformId {
  switch (camo) {
    case 'urban_gray':
      return 'urban';
    case 'arctic_snow':
      return 'arctic';
    case 'spetsnaz_black':
      return 'spetsnaz';
    case 'desert_tan':
      return 'desert';
    default:
      return 'woodland';
  }
}

export function mapLegacyUniformToCamo(uniform: UniformId): CamoPatternId {
  switch (uniform) {
    case 'urban':
      return 'urban_gray';
    case 'arctic':
      return 'arctic_snow';
    case 'spetsnaz':
      return 'spetsnaz_black';
    case 'desert':
      return 'desert_tan';
    default:
      return 'emr_flora';
  }
}

export function mapHelmetToLegacy(helmet: HelmetStyleId, headwear: HeadwearStyleId): HelmetId {
  if (helmet === 'altyn') return 'altyn';
  if (helmet === 'fast_nvg') return 'fast_nvg';
  if (helmet === 'pasgt_6b47' || helmet === 'mich_tac') return 'pasgt';
  if (headwear === 'boonie' || headwear === 'patrol_cap' || headwear === 'beret') return 'boonie';
  return 'pasgt';
}

export function mapLegacyToHelmet(helmet: HelmetId): { helmet: HelmetStyleId; headwear: HeadwearStyleId } {
  if (helmet === 'boonie') return { helmet: 'none', headwear: 'boonie' };
  if (helmet === 'altyn') return { helmet: 'altyn', headwear: 'none' };
  if (helmet === 'fast_nvg') return { helmet: 'fast_nvg', headwear: 'none' };
  return { helmet: 'pasgt_6b47', headwear: 'none' };
}

export function mapVestToLegacy(vest: VestStyleId): VestId {
  if (vest === 'heavy_jugg') return 'heavy_jugg';
  if (vest === 'plate_6b45') return 'plate_6b45';
  return 'light_rig';
}

export function mapBackpackToLegacy(pack: BackpackStyleId): BackpackId {
  if (pack === 'medic_bag') return 'medic_bag';
  if (pack === 'radio_pack') return 'radio_pack';
  if (pack === 'ammo_carrier') return 'ammo_carrier';
  return 'assault_25l';
}

export function enforceSlotCompatibility(c: CharacterCustomization): CharacterCustomization {
  const next = { ...c };
  // Helmet and soft headwear cannot occupy the same cranium slot simultaneously
  if (next.helmet !== 'none' && next.headwear !== 'none') {
    next.headwear = 'none';
  }
  // Altyn visor covers eyes: disallow panoramic NVG clipping through titanium shield
  if (next.helmet === 'altyn' && next.eyewear === 'nvg_gpnvg') {
    next.eyewear = 'none';
  }
  // Altyn ear covers prevent bulky over-ear headset clipping
  if (next.helmet === 'altyn' && next.headset === 'comtac_overear') {
    next.headset = 'throat_mic';
  }
  return next;
}

function pickAllowed<T extends string>(
  raw: unknown,
  options: CharacterOptionMeta<T>[],
  fallback: T,
  playerLevel: number,
  unlockedSet: Set<string>,
  categoryPrefix: string
): T {
  const val = typeof raw === 'string' ? raw : '';
  const match = options.find((o) => o.id === val);
  if (!match) return fallback;
  if (playerLevel < match.unlockLevel && !unlockedSet.has(`${categoryPrefix}:${match.id}`)) {
    return fallback;
  }
  return match.id;
}

export function sanitizeCharacterCustomization(
  raw: unknown,
  playerLevel = 99,
  unlockedItems: string[] = []
): CharacterCustomization {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const unlockedSet = new Set(unlockedItems);
  const classIds = Object.keys(CHARACTER_CLASSES) as CharacterClassId[];
  const classId: CharacterClassId =
    typeof obj.classId === 'string' && classIds.includes(obj.classId as CharacterClassId)
      ? (obj.classId as CharacterClassId)
      : 'assault';
  const def = CHARACTER_CLASSES[classId].defaultCharacter;

  const built: CharacterCustomization = {
    classId,
    bodyBuild: pickAllowed(obj.bodyBuild, BODY_BUILD_OPTIONS, def.bodyBuild, playerLevel, unlockedSet, 'body'),
    faceType: pickAllowed(obj.faceType, FACE_TYPE_OPTIONS, def.faceType, playerLevel, unlockedSet, 'face'),
    skinTone: pickAllowed(obj.skinTone, SKIN_TONE_OPTIONS, def.skinTone, playerLevel, unlockedSet, 'skin'),
    facialDetail: pickAllowed(obj.facialDetail, FACIAL_DETAIL_OPTIONS, def.facialDetail, playerLevel, unlockedSet, 'facial'),
    hairStyle: pickAllowed(obj.hairStyle, HAIR_STYLE_OPTIONS, def.hairStyle, playerLevel, unlockedSet, 'hair'),
    hairColor: pickAllowed(obj.hairColor, HAIR_COLOR_OPTIONS, def.hairColor, playerLevel, unlockedSet, 'hairColor'),
    camoPattern: pickAllowed(obj.camoPattern, CAMO_PATTERN_OPTIONS, def.camoPattern, playerLevel, unlockedSet, 'camo'),
    gearScheme: pickAllowed(obj.gearScheme, GEAR_SCHEME_OPTIONS, def.gearScheme, playerLevel, unlockedSet, 'gearScheme'),
    top: pickAllowed(obj.top, TOP_STYLE_OPTIONS, def.top, playerLevel, unlockedSet, 'top'),
    pants: pickAllowed(obj.pants, PANTS_STYLE_OPTIONS, def.pants, playerLevel, unlockedSet, 'pants'),
    gloves: pickAllowed(obj.gloves, GLOVES_STYLE_OPTIONS, def.gloves, playerLevel, unlockedSet, 'gloves'),
    boots: pickAllowed(obj.boots, BOOTS_STYLE_OPTIONS, def.boots, playerLevel, unlockedSet, 'boots'),
    headwear: pickAllowed(obj.headwear, HEADWEAR_STYLE_OPTIONS, def.headwear, playerLevel, unlockedSet, 'headwear'),
    helmet: pickAllowed(obj.helmet, HELMET_STYLE_OPTIONS, def.helmet, playerLevel, unlockedSet, 'helmet'),
    balaclava: pickAllowed(obj.balaclava, BALACLAVA_STYLE_OPTIONS, def.balaclava, playerLevel, unlockedSet, 'balaclava'),
    eyewear: pickAllowed(obj.eyewear, EYEWEAR_STYLE_OPTIONS, def.eyewear, playerLevel, unlockedSet, 'eyewear'),
    headset: pickAllowed(obj.headset, HEADSET_STYLE_OPTIONS, def.headset, playerLevel, unlockedSet, 'headset'),
    vest: pickAllowed(obj.vest, VEST_STYLE_OPTIONS, def.vest, playerLevel, unlockedSet, 'vest'),
    chestRig: pickAllowed(obj.chestRig, CHEST_RIG_STYLE_OPTIONS, def.chestRig, playerLevel, unlockedSet, 'chestRig'),
    backpack: pickAllowed(obj.backpack, BACKPACK_STYLE_OPTIONS, def.backpack, playerLevel, unlockedSet, 'backpack'),
    pouches: pickAllowed(obj.pouches, POUCH_STYLE_OPTIONS, def.pouches, playerLevel, unlockedSet, 'pouches'),
    radio: pickAllowed(obj.radio, RADIO_STYLE_OPTIONS, def.radio, playerLevel, unlockedSet, 'radio'),
    kneePads: pickAllowed(obj.kneePads, KNEEPAD_STYLE_OPTIONS, def.kneePads, playerLevel, unlockedSet, 'kneePads'),
    accessory: pickAllowed(obj.accessory, ACCESSORY_STYLE_OPTIONS, def.accessory, playerLevel, unlockedSet, 'accessory'),
  };

  return enforceSlotCompatibility(built);
}

export interface CharacterStatsBreakdown {
  armor: number;
  stealthPct: number;
  mobilityPct: number;
  extraMags: number;
  extraMedkits: number;
  signalBonus: number;
  equippedSlotsCount: number;
}

function findBonus<T extends string>(list: CharacterOptionMeta<T>[], id: T): CharacterOptionMeta<T> | undefined {
  return list.find((o) => o.id === id);
}

export function computeCharacterStats(c: CharacterCustomization): CharacterStatsBreakdown {
  const cls = CHARACTER_CLASSES[c.classId] ?? CHARACTER_CLASSES.assault;
  const active = [
    findBonus(BODY_BUILD_OPTIONS, c.bodyBuild),
    findBonus(FACIAL_DETAIL_OPTIONS, c.facialDetail),
    findBonus(CAMO_PATTERN_OPTIONS, c.camoPattern),
    findBonus(TOP_STYLE_OPTIONS, c.top),
    findBonus(PANTS_STYLE_OPTIONS, c.pants),
    findBonus(GLOVES_STYLE_OPTIONS, c.gloves),
    findBonus(BOOTS_STYLE_OPTIONS, c.boots),
    findBonus(HEADWEAR_STYLE_OPTIONS, c.headwear),
    findBonus(HELMET_STYLE_OPTIONS, c.helmet),
    findBonus(BALACLAVA_STYLE_OPTIONS, c.balaclava),
    findBonus(EYEWEAR_STYLE_OPTIONS, c.eyewear),
    findBonus(VEST_STYLE_OPTIONS, c.vest),
    findBonus(CHEST_RIG_STYLE_OPTIONS, c.chestRig),
    findBonus(BACKPACK_STYLE_OPTIONS, c.backpack),
    findBonus(POUCH_STYLE_OPTIONS, c.pouches),
    findBonus(KNEEPAD_STYLE_OPTIONS, c.kneePads),
  ];

  let armor = cls.baseArmor;
  let stealth = cls.stealthMod;
  let speed = cls.speedMod;
  let slots = 0;

  for (const item of active) {
    if (!item) continue;
    armor += item.armorBonus ?? 0;
    stealth += item.stealthBonus ?? 0;
    speed += item.speedBonus ?? 0;
    slots += item.slotBonus ?? 0;
  }

  const equippedItems = [
    c.headwear,
    c.helmet,
    c.balaclava,
    c.eyewear,
    c.headset,
    c.vest,
    c.chestRig,
    c.backpack,
    c.pouches,
    c.radio,
    c.kneePads,
    c.accessory,
  ].filter((x) => x !== 'none').length;

  return {
    armor: Math.max(0, Math.round(armor)),
    stealthPct: Math.max(0, Math.min(60, Math.round(stealth * 100))),
    mobilityPct: Math.max(72, Math.min(122, Math.round((1 + speed) * 100))),
    extraMags: cls.extraMags + Math.floor(slots / 2) + (c.backpack === 'ammo_carrier' ? 2 : 0),
    extraMedkits: cls.extraMedkits + (c.backpack === 'medic_bag' ? 1 : 0) + (c.pouches === 'ifak_side' ? 1 : 0),
    signalBonus: cls.signalBonus + (c.backpack === 'radio_pack' ? 20 : 0) + (c.radio === 'prc152_whip' ? 10 : 0),
    equippedSlotsCount: equippedItems,
  };
}

export function characterFingerprint(c: CharacterCustomization): string {
  return [
    c.classId,
    c.bodyBuild,
    c.faceType,
    c.skinTone,
    c.facialDetail,
    c.hairStyle,
    c.hairColor,
    c.camoPattern,
    c.gearScheme,
    c.top,
    c.pants,
    c.gloves,
    c.boots,
    c.headwear,
    c.helmet,
    c.balaclava,
    c.eyewear,
    c.headset,
    c.vest,
    c.chestRig,
    c.backpack,
    c.pouches,
    c.radio,
    c.kneePads,
    c.accessory,
  ].join('|');
}
