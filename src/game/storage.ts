import {
  ACHIEVEMENTS_CATALOG,
  DEFAULT_LOADOUT,
  DEFAULT_PRESETS,
  DEFAULT_SETTINGS,
  MAPS_CATALOG,
  SQUAD_TEMPLATES,
  computeLevelFromXp,
  getUnlockedIdsForLevel,
  syncLoadoutWithCharacter,
  xpForLevel,
} from './catalog';
import {
  GameModeId,
  GameSettings,
  JournalEntry,
  MapBiomeId,
  MatchHistoryEntry,
  PlayerCareerStats,
  PlayerLoadout,
  SaveProgress,
  SquadMemberProfile,
} from './types';

const STORAGE_KEY = 'frontline_campaign_save_v1';
const MAX_MISSION_INDEX = 9;

export function createDefaultStats(): PlayerCareerStats {
  return {
    totalKills: 0,
    headshots: 0,
    dronesDestroyed: 0,
    jammersDisabled: 0,
    missionsCompleted: 0,
    modesPlayed: 0,
    vehiclesDrivenMeters: 0,
    survivorsRescued: 0,
    playTimeSeconds: 0,
    matchesPlayed: 0,
    matchesWon: 0,
    shotsFired: 0,
    shotsHit: 0,
  };
}

export function createDefaultSaveProgress(): SaveProgress {
  return {
    xp: 0,
    level: 1,
    highestUnlockedMission: 0,
    completedMissions: [],
    lastMissionIndex: 0,
    selectedClassId: DEFAULT_LOADOUT.character?.classId ?? 'assault',
    unlockedItems: getUnlockedIdsForLevel(1),
    activeLoadout: { ...DEFAULT_LOADOUT },
    savedPresets: DEFAULT_PRESETS.map((p) => ({ ...p })),
    activeSquadIds: ['voron', 'sokol', 'molot', 'iskra', 'dok'],
    squadRoster: SQUAD_TEMPLATES.map((m) => ({ ...m })),
    achievements: [],
    stats: createDefaultStats(),
    journal: [],
    matchHistory: [],
    campaignChoices: {},
    settings: { ...DEFAULT_SETTINGS },
  };
}

function mergeSquadRoster(saved: SquadMemberProfile[] | undefined): SquadMemberProfile[] {
  const byId = new Map<string, SquadMemberProfile>();
  if (Array.isArray(saved)) {
    saved.forEach((m) => {
      if (m && typeof m.id === 'string') {
        byId.set(m.id, m);
      }
    });
  }
  return SQUAD_TEMPLATES.map((tpl) => {
    const existing = byId.get(tpl.id);
    if (!existing) return { ...tpl };
    return {
      ...tpl,
      ...existing,
      level: Math.max(1, Number(existing.level) || 1),
      xp: Math.max(0, Number(existing.xp) || 0),
    };
  });
}

export function loadSaveProgress(): SaveProgress {
  const defaults = createDefaultSaveProgress();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;

    const parsed = JSON.parse(raw) as Partial<SaveProgress>;
    const xp = typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) ? Math.max(0, parsed.xp) : 0;
    const level = computeLevelFromXp(xp);
    const unlockedSet = new Set<string>([
      ...getUnlockedIdsForLevel(level),
      ...(Array.isArray(parsed.unlockedItems) ? parsed.unlockedItems : []),
    ]);

    const activeSquadIds =
      Array.isArray(parsed.activeSquadIds) && parsed.activeSquadIds.length === 5
        ? parsed.activeSquadIds
        : defaults.activeSquadIds;

    const savedPresets =
      Array.isArray(parsed.savedPresets) && parsed.savedPresets.length > 0
        ? Array.from({ length: 4 }, (_, idx) => {
            const p = parsed.savedPresets?.[idx];
            return syncLoadoutWithCharacter({
              ...DEFAULT_PRESETS[idx % DEFAULT_PRESETS.length],
              ...(p ?? {}),
            });
          })
        : defaults.savedPresets;

    const syncedActive = syncLoadoutWithCharacter({
      ...DEFAULT_LOADOUT,
      ...(parsed.activeLoadout ?? {}),
    });

    return {
      xp,
      level,
      highestUnlockedMission:
        typeof parsed.highestUnlockedMission === 'number'
          ? Math.max(0, Math.min(MAX_MISSION_INDEX, parsed.highestUnlockedMission))
          : 0,
      completedMissions: Array.isArray(parsed.completedMissions)
        ? parsed.completedMissions.filter((n) => typeof n === 'number' && n >= 0 && n <= MAX_MISSION_INDEX)
        : [],
      lastMissionIndex:
        typeof parsed.lastMissionIndex === 'number'
          ? Math.max(0, Math.min(MAX_MISSION_INDEX, parsed.lastMissionIndex))
          : 0,
      selectedClassId:
        typeof parsed.selectedClassId === 'string' && parsed.selectedClassId
          ? parsed.selectedClassId
          : syncedActive.character?.classId ?? 'assault',
      unlockedItems: Array.from(unlockedSet),
      activeLoadout: syncedActive,
      savedPresets,
      activeSquadIds,
      squadRoster: mergeSquadRoster(parsed.squadRoster),
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
      stats: {
        ...createDefaultStats(),
        ...(parsed.stats ?? {}),
      },
      journal: Array.isArray(parsed.journal) ? parsed.journal.slice(0, 30) : [],
      matchHistory: Array.isArray(parsed.matchHistory) ? parsed.matchHistory.slice(0, 30) : [],
      campaignChoices:
        parsed.campaignChoices && typeof parsed.campaignChoices === 'object'
          ? parsed.campaignChoices
          : {},
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings ?? {}),
        graphicsQuality:
          parsed.settings?.graphicsQuality === 'low' ||
          parsed.settings?.graphicsQuality === 'medium' ||
          parsed.settings?.graphicsQuality === 'high' ||
          parsed.settings?.graphicsQuality === 'ultra'
            ? parsed.settings.graphicsQuality
            : DEFAULT_SETTINGS.graphicsQuality,
      },
    };
  } catch {
    return defaults;
  }
}

export function writeSaveProgress(progress: SaveProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}

export function saveSettingsOnly(settings: GameSettings): SaveProgress {
  const current = loadSaveProgress();
  const next: SaveProgress = {
    ...current,
    settings,
  };
  writeSaveProgress(next);
  return next;
}

export function saveLoadoutOnly(loadout: PlayerLoadout): SaveProgress {
  const current = loadSaveProgress();
  const synced = syncLoadoutWithCharacter(loadout);
  const next: SaveProgress = {
    ...current,
    selectedClassId: synced.character?.classId ?? current.selectedClassId,
    activeLoadout: synced,
  };
  writeSaveProgress(next);
  return next;
}

export function savePresetSlot(slotIndex: number, loadout: PlayerLoadout): SaveProgress {
  const current = loadSaveProgress();
  const presets = [...current.savedPresets];
  while (presets.length < 4) {
    presets.push(syncLoadoutWithCharacter(DEFAULT_PRESETS[presets.length % DEFAULT_PRESETS.length]));
  }
  const idx = Math.max(0, Math.min(3, slotIndex));
  presets[idx] = syncLoadoutWithCharacter(loadout);
  const next: SaveProgress = {
    ...current,
    savedPresets: presets,
  };
  writeSaveProgress(next);
  return next;
}

export function saveSquadConfig(
  activeSquadIds: string[],
  squadRoster: SquadMemberProfile[],
): SaveProgress {
  const current = loadSaveProgress();
  const next: SaveProgress = {
    ...current,
    activeSquadIds: activeSquadIds.slice(0, 5),
    squadRoster,
  };
  writeSaveProgress(next);
  return next;
}

export interface OperationOutcomeInput {
  won: boolean;
  mode: GameModeId;
  mapId: MapBiomeId;
  missionIndex: number;
  title: string;
  kills: number;
  headshots: number;
  dronesDestroyed: number;
  jammersDisabled: number;
  vehiclesDrivenMeters: number;
  survivorsRescued: number;
  elapsedSeconds: number;
  xpBonus: number;
  shotsFired?: number;
  shotsHit?: number;
  classId?: string;
  sideObjectiveDone?: boolean;
  choiceMade?: { choiceId: string; optionId: string; label: string } | null;
}

export interface OperationOutcomeSummary {
  updatedSave: SaveProgress;
  xpEarned: number;
  leveledUp: boolean;
  newLevel: number;
  newlyUnlockedAchievements: string[];
  newlyUnlockedItemsCount: number;
}

export function applyOperationOutcome(input: OperationOutcomeInput): OperationOutcomeSummary {
  const current = loadSaveProgress();
  const prevLevel = current.level;
  const prevUnlockedCount = current.unlockedItems.length;

  const baseXp = input.won ? 240 : 65;
  const combatXp =
    input.kills * 18 +
    input.headshots * 10 +
    input.dronesDestroyed * 28 +
    input.jammersDisabled * 45 +
    input.survivorsRescued * 50 +
    (input.sideObjectiveDone ? 120 : 0) +
    input.xpBonus;

  let xpEarned = Math.max(25, Math.round(baseXp + combatXp));
  const fired = Math.max(0, Math.round(input.shotsFired ?? 0));
  const hit = Math.max(0, Math.min(fired || 999999, Math.round(input.shotsHit ?? 0)));

  const nextStats: PlayerCareerStats = {
    totalKills: current.stats.totalKills + input.kills,
    headshots: current.stats.headshots + input.headshots,
    dronesDestroyed: current.stats.dronesDestroyed + input.dronesDestroyed,
    jammersDisabled: current.stats.jammersDisabled + input.jammersDisabled,
    missionsCompleted: current.stats.missionsCompleted + (input.won ? 1 : 0),
    modesPlayed: Math.min(9, Math.max(current.stats.modesPlayed, current.journal.length > 0 ? current.stats.modesPlayed + (current.journal.some((j) => j.mode === input.mode) ? 0 : 1) : 1)),
    vehiclesDrivenMeters: current.stats.vehiclesDrivenMeters + Math.round(input.vehiclesDrivenMeters),
    survivorsRescued: current.stats.survivorsRescued + input.survivorsRescued,
    playTimeSeconds: current.stats.playTimeSeconds + Math.round(input.elapsedSeconds),
    matchesPlayed: (current.stats.matchesPlayed ?? 0) + 1,
    matchesWon: (current.stats.matchesWon ?? 0) + (input.won ? 1 : 0),
    shotsFired: (current.stats.shotsFired ?? 0) + fired,
    shotsHit: (current.stats.shotsHit ?? 0) + hit,
  };

  let completedMissions = [...current.completedMissions];
  let highestUnlockedMission = current.highestUnlockedMission;
  let lastMissionIndex = current.lastMissionIndex;

  if (input.mode === 'campaign') {
    lastMissionIndex = input.missionIndex;
    if (input.won) {
      if (!completedMissions.includes(input.missionIndex)) {
        completedMissions.push(input.missionIndex);
        completedMissions.sort((a, b) => a - b);
      }
      highestUnlockedMission = Math.min(
        MAX_MISSION_INDEX,
        Math.max(highestUnlockedMission, input.missionIndex + 1),
      );
      lastMissionIndex = Math.min(MAX_MISSION_INDEX, input.missionIndex + 1);
    }
  }

  const nextChoices = { ...current.campaignChoices };
  if (input.choiceMade) {
    nextChoices[input.choiceMade.choiceId] = input.choiceMade.optionId;
  }

  // Upgrade active squadmates XP
  const squadXpGain = Math.round(xpEarned * 0.65);
  const nextSquadRoster = current.squadRoster.map((member) => {
    if (!current.activeSquadIds.includes(member.id)) return member;
    const updatedXp = member.xp + squadXpGain;
    let nextLvl = member.level;
    while (nextLvl < 10 && updatedXp >= xpForLevel(nextLvl + 1) * 0.7) {
      nextLvl += 1;
    }
    return {
      ...member,
      xp: updatedXp,
      level: nextLvl,
    };
  });

  const mapEntry = MAPS_CATALOG.find((m) => m.id === input.mapId);
  const journalEntry: JournalEntry = {
    id: `j-${Date.now()}`,
    date: new Date().toLocaleDateString('ru-RU'),
    title: input.title,
    mode: input.mode,
    mapId: input.mapId,
    outcome: input.won ? 'win' : 'loss',
    summary: `${mapEntry?.name ?? input.mapId} · Ликвидировано: ${input.kills} · Подавлено РЭБ: ${input.jammersDisabled}`,
    choiceMade: input.choiceMade?.label,
  };

  const accuracyPct = fired > 0 ? Math.min(100, Math.round((hit / fired) * 100)) : 0;
  const historyEntry: MatchHistoryEntry = {
    id: `mh-${Date.now()}`,
    date: new Date().toLocaleDateString('ru-RU'),
    title: input.title,
    mode: input.mode,
    mapId: input.mapId,
    classId: input.classId ?? current.selectedClassId ?? 'assault',
    outcome: input.won ? 'win' : 'loss',
    kills: input.kills,
    headshots: input.headshots,
    accuracyPct,
    durationSec: Math.round(input.elapsedSeconds),
    xpEarned,
  };

  // Provisional save to evaluate achievements
  const provisionalXp = current.xp + xpEarned;
  const provisionalLevel = computeLevelFromXp(provisionalXp);
  const provisionalSave: SaveProgress = {
    ...current,
    xp: provisionalXp,
    level: provisionalLevel,
    highestUnlockedMission,
    completedMissions,
    lastMissionIndex,
    squadRoster: nextSquadRoster,
    stats: nextStats,
    journal: [journalEntry, ...current.journal].slice(0, 25),
    matchHistory: [historyEntry, ...(current.matchHistory ?? [])].slice(0, 30),
    campaignChoices: nextChoices,
  };

  const newlyUnlockedAchievements: string[] = [];
  let achievementBonusXp = 0;
  for (const ach of ACHIEVEMENTS_CATALOG) {
    if (!provisionalSave.achievements.includes(ach.id) && ach.check(nextStats, provisionalSave)) {
      newlyUnlockedAchievements.push(ach.id);
      achievementBonusXp += ach.xpReward;
    }
  }

  xpEarned += achievementBonusXp;
  const finalXp = current.xp + xpEarned;
  const finalLevel = computeLevelFromXp(finalXp);
  const finalUnlocked = Array.from(
    new Set([...current.unlockedItems, ...getUnlockedIdsForLevel(finalLevel)]),
  );

  const updatedSave: SaveProgress = {
    ...provisionalSave,
    xp: finalXp,
    level: finalLevel,
    unlockedItems: finalUnlocked,
    achievements: [...current.achievements, ...newlyUnlockedAchievements],
  };

  writeSaveProgress(updatedSave);

  return {
    updatedSave,
    xpEarned,
    leveledUp: finalLevel > prevLevel,
    newLevel: finalLevel,
    newlyUnlockedAchievements,
    newlyUnlockedItemsCount: Math.max(0, finalUnlocked.length - prevUnlockedCount),
  };
}

export function hasStartedCampaign(): boolean {
  const p = loadSaveProgress();
  return (
    p.completedMissions.length > 0 ||
    p.highestUnlockedMission > 0 ||
    p.lastMissionIndex > 0 ||
    p.xp > 0
  );
}
