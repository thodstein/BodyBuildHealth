/**
 * MacrocyclePanel.tsx — годовое планирование ПЛ-авто (Этап T0 UI).
 * Таймлайн 5 фаз года (endurance→strength→peak→competition→transition),
 * выбор недели соревнований, клик по блоку → применить активный цикл.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildMacrocycle,
  buildMacrocycleMulti,
  rebalanceMacrocycle,
  resizeMacroBlock,
  splitMacroPhaseIntoCycles,
  mergeMacroPhase,
  setMacroBlockCycle,
  macrocycleToActiveCycle,
  serializeMacro,
  deserializeMacro,
  estimateCompetitionWeek,
  buildBbMacrocycle,
  rebalanceBbMacrocycle,
  resizeBbMacroBlock,
  serializeBbMacro,
  deserializeBbMacro,
  macroWeekStartDate,
  macroWeekEndDate,
  weeksUntilWeek,
  formatMacroDate,
  projectPmGrowthMultiplier,
  taperWeeksForBlock,
  moveMacroBlock,
  PHASE_COLOR,
  PHASE_LABEL_RU,
  BB_PHASE_COLOR,
  BB_PHASE_LABEL_RU,
  BB_PHASE_ICON,
  type Macrocycle,
  type MacroBlock,
  type MacroPhase,
  type MacroInput,
  type BBMacrocycle,
  type BBMacroBlock,
  type BBMacroPhase,
  type CompetitionEvent,
} from '../../../engines/lms/macrocycle.engine';
import type { BBTrainingFocus } from '../../../engines/bb/bb-goal-types';
import {
  buildPLTaperCurve,
  TAPER_MODE_LABELS,
  TAPER_WEIGHT_GOAL_LABELS,
  type TaperMode,
  type TaperWeightGoal,
} from '../../../engines/lms/lms-taper.engine';
import { getCycleById, LMS_CYCLES, normalizeCycleDirection } from '../../../data/lms-cycles/lms-cycle-index';
import { originalCycleWeeks } from '../../../engines/lms/lms-builder.engine';
import { reanchorCompetitionWeeks } from '../../../engines/lms/pl-meet-registry.engine';
import { periodLabelRu } from '../../../data/lms-cycles/period-labels';
import { CARD, SMALL, H, IN, BTN, BTN_GHOST, BbCard } from '../TrainingScreen_parts/training-ui';
import {
  PL_PHASE_VISUAL,
  BB_PHASE_VISUAL,
  COMPETITION_PRIORITY_VISUAL,
} from '../TrainingScreen_parts/phase-visual-tokens';
import { PopupNumber, PopupSelect } from './TrainingPopups';
import { printHtmlApk, copyOrShareText, saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { SPLIT_PATTERNS } from '../../../engines/bb/bb-split-patterns';
import { rankBBSplits } from '../../../engines/bb/bb-selector.engine';
import { applyMacrocycleToBBPlan, type BBPlan } from '../../../engines/bb/bb-builder.engine';
import {
  applyPeakWeekOverlayToBBPlan,
  buildBBContestPrep,
  normalizeContestCategory,
  isoToday,
  isoAddDays,
  PHASE_LABELS_RU,
  PEAK_PHASE_COLORS,
  CONTEST_SPECIALIZATION_LABELS,
  deserializeBBPrepConfig,
  type BBContestPrepConfig,
  type BBContestPrepResult,
} from '../../../engines/bb/bb-contest-prep.engine';
import { autodraftBBPlanAsync } from '../../../engines/bb/bb-build-async';
import { createFromBuild } from '../../../engines/user-program/program-store';
import { applyToPlanner } from '../TrainingScreen_parts/planner-bridge';
import { getProfile } from '../../../core/profile-manager';
import { localIsoDate } from '../../../core/local-date';
import { getWeightLog, type WeightEntry } from '../../../engines/profile-store';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { toDailyLoads, acuteChronicRatio, type ACWRZone } from '../../../engines/pro/training-load.engine';
import {
  loadCardioCycles,
  cardioCycleSummary,
  compareCardioCycles,
  formatCardioComparison,
} from '../../../engines/lms/cardio.engine';
import {
  annualPlanFromMacro,
  syncAnnualPlan,
  buildAnnualBlock,
  buildAnnualPlan,
  composeAnnualProgram,
  planStatusFromBlocks,
  setAnnualBlockConfig,
  setAnnualBlockKind,
  annualProgramFromBlock,
  validateAnnualPlan,
  activeBlockForWeek,
  recommendKindForPhase,
  cloneBlockConfigFrom,
  importProgramIntoAnnualBlock,
  weekForDate,
  bbPlanFromUserWeeks,
} from '../../../engines/annual-training/block-builders.engine';
import { buildAnnualPrintHtml } from '../../../engines/annual-training/annual-training-print';
import {
  annualCardioSpecs,
  annualCardioText,
  annualCardioWeekMinutes,
} from '../../../engines/annual-training/annual-training-cardio.engine';
import {
  saveAnnualScenario,
  loadAnnualScenarios,
  removeAnnualScenario,
  restoreAnnualScenario,
  compareAnnualScenarios,
  annualPlanStorageBytes,
  loadAnnualCardioCycles,
  type AnnualScenario,
  type AnnualScenarioDiff,
} from '../../../engines/annual-training/annual-training-storage';
import type {
  AnnualTrainingPlan,
  AnnualBlockConfig,
  AnnualBlockKind,
  AnnualBuildOptions,
} from '../../../engines/annual-training/annual-training.types';
import {
  loadAnnualTrainingPlan,
  saveAnnualTrainingPlan,
} from '../../../engines/annual-training/annual-training-storage';
import { ARM_CYCLE_LIBRARY } from '../../../engines/arm/arm-cycle-library.engine';
import { annualBlockCycleSuggestion, armWorkMaxOnly } from '../../../engines/arm/arm-annual';
import { armProfileSnapshot } from '../../../engines/arm/arm-profile.adapter';
import { loadArmliftAnnualOverlay } from '../../../engines/arm/armlift-annual-bridge.engine';
import {
  ruAdjCount,
  ruCount,
  RU_ADJ_BUILT,
  RU_BLOCKS,
  RU_CYCLES,
  RU_SESSIONS,
  RU_WEEKS,
} from '../../../engines/ru-plural';

/** Единый канон недели для даты (P2-1): движок block-builders.engine, не дублируем. */
export const macroWeekForDate = weekForDate;

/** Кардио-фазы (кардио-слой в «Итог года»). */
const CARDIO_PHASE_LABEL_RU: Record<string, string> = {
  base: 'База',
  build: 'Наращивание',
  maintenance: 'Поддержание',
  contest_prep: 'Prep',
  taper: 'Taper',
  peak: 'Пик',
  transition: 'Переход',
};

/** Периоды СРЦ-циклов, подходящие фазам макроцикла (канон pickCycleForPhase). */
const PHASE_CYCLE_PERIODS: Record<MacroPhase, string[]> = {
  endurance: ['endurance', 'mixed'],
  strength: ['strength', 'mixed'],
  peak: ['peak', 'strength'],
  competition: ['peak', 'strength'],
  transition: ['mixed', 'endurance'],
};

/** Маппинг названий категорий профиля → id категорий движка пик-недели. */
const PEAK_CATEGORY_MAP: Record<string, string> = {
  mens_physique: 'mens_physique',
  "men's physique": 'mens_physique',
  'менс физик': 'mens_physique',
  classic: 'classic',
  'classic physique': 'classic',
  классик: 'classic',
  bb_212: 'bb_212',
  '212': 'bb_212',
  open: 'open',
  'open bodybuilding': 'open',
  bikini: 'bikini',
  бикини: 'bikini',
  figure: 'figure',
  фигура: 'figure',
  wellness: 'wellness',
  велнес: 'wellness',
};

export const PEAK_CATEGORY_OPTIONS: { id: string; label: string }[] = [
  { id: 'mens_physique', label: 'Men’s Physique' },
  { id: 'classic', label: 'Classic Physique' },
  { id: 'bb_212', label: '212' },
  { id: 'open', label: 'Open Bodybuilding' },
  { id: 'bikini', label: 'Bikini' },
  { id: 'figure', label: 'Figure' },
  { id: 'wellness', label: 'Wellness' },
];

/** Параметры пик-недели из профиля (вес/пол/категория) с безопасными дефолтами. */
export function profilePeakDefaults(): { weight: number; category: string; sex: 'male' | 'female' } {
  try {
    const settings = getProfile()?.settings as Record<string, any> | undefined;
    const rawWeight = Number(settings?.personal?.weight);
    const weight = Number.isFinite(rawWeight) && rawWeight > 30 ? rawWeight : 80;
    const sex: 'male' | 'female' = settings?.personal?.sex === 'female' ? 'female' : 'male';
    const rawCat = String(settings?.goals?.bbCategory ?? '').toLowerCase();
    const category = PEAK_CATEGORY_MAP[rawCat] ?? 'mens_physique';
    return { weight, category, sex };
  } catch {
    return { weight: 80, category: 'mens_physique', sex: 'male' };
  }
}

/** Доступные дни тренировок из профиля (BB: 3–6, дефолт 4). */
export function profileTrainingDays(): number {
  try {
    const settings = getProfile()?.settings as Record<string, any> | undefined;
    const raw = Number(settings?.training?.daysPerWeek);
    return Number.isFinite(raw) && raw > 0 ? Math.min(6, Math.max(3, Math.round(raw))) : 4;
  } catch {
    return 4;
  }
}

/** Снимок профиля для ARM-блока (возраст/состав тела/восстановление); null — недоступен. */
function currentArmProfile(): ReturnType<typeof armProfileSnapshot> | null {
  try {
    return armProfileSnapshot(getProfile());
  } catch {
    return null;
  }
}

/**
 * ARM: профиль (возраст/состав тела/восстановление) и дисциплина — через opts
 * сборки, а НЕ через config блока: configHashOf хэширует config+ref, поэтому
 * дописывание полей в config помечало бы собранные блоки stale при каждой сборке.
 * Дисциплина: явный config ARM-блока (выбранного/первого), иначе армрестлинг.
 */
function armBuildOpts(
  plan: AnnualTrainingPlan | null,
  preferredBlockKey?: string,
): Partial<AnnualBuildOptions> & {
  bodyWeightKg?: number;
  targetWeightKg?: number;
  workMaxByExercise?: Record<string, number>;
  diary?: Array<{ dateIso: string; srpe?: number; durationMin?: number }>;
} {
  const snap = currentArmProfile();
  const armBlocks = plan?.blocks.filter((b) => b.ref.kind === 'ARM') ?? [];
  const preferred = preferredBlockKey ? armBlocks.find((b) => b.ref.blockKey === preferredBlockKey) : undefined;
  // Для сборки года дисциплину не задаём глобально: каждый блок берёт свою
  // config.discipline, иначе missing-config блоки наследовали бы первый ARM.
  const discipline = preferredBlockKey ? preferred?.config.discipline || 'armwrestling' : undefined;
  // BB-ключи (chest/back/…) не должны попадать в ARM-план: профиль общий,
  // а планировщик ARM знает только свои мышцы/legacy-алиасы.
  const workMax = snap ? armWorkMaxOnly(snap.workMax) : {};
  // Волна 20: live-данные профиля/дневника для ARM-блока (opts не входят в
  // configHash — config блока не мутируем, stale не появляется). Вес тела уже в
  // снимке; целевой вес и веса по exerciseId — из профиля, sRPE-дневник — тот же
  // источник, что у «📈 Дневник»/одиночной сборки ArmAutoConstructor.
  let targetWeightKg: number | undefined;
  let workMaxByExercise: Record<string, number> | undefined;
  try {
    const settings = getProfile()?.settings as Record<string, any> | undefined;
    const tw = Number(settings?.goals?.targetWeight);
    if (Number.isFinite(tw) && tw > 30) targetWeightKg = tw;
    const rawByEx = settings?.training?.workMaxByExercise;
    if (rawByEx && typeof rawByEx === 'object') {
      const clean: Record<string, number> = {};
      for (const [key, value] of Object.entries(rawByEx)) {
        const n = Number(value);
        if (key && Number.isFinite(n) && n > 0) clean[key] = n;
      }
      if (Object.keys(clean).length) workMaxByExercise = clean;
    }
  } catch {
    /* профиль недоступен */
  }
  let diary:
    | Array<{
        dateIso: string;
        srpe?: number;
        durationMin?: number;
        velocityLossPct?: number;
        elbowPain?: number;
        wristPain?: number;
      }>
    | undefined;
  try {
    const sessions = loadSRPESessions();
    if (sessions.length) {
      diary = sessions.slice(-28).map((s: any) => ({
        dateIso: s.date,
        ...(Number.isFinite(Number(s.sRPE)) && Number(s.sRPE) > 0 ? { srpe: Number(s.sRPE) } : {}),
        ...(Number.isFinite(Number(s.durationMin)) && Number(s.durationMin) > 0
          ? { durationMin: Number(s.durationMin) }
          : {}),
        // Волна 20 (review): те же поля, что в конструкторе — VBT-потеря и боль
        // из импортированных/legacy sRPE-записей не теряются в годовых блоках панели.
        ...(s?.velocityLossPct != null && Number.isFinite(Number(s.velocityLossPct))
          ? { velocityLossPct: Number(s.velocityLossPct) }
          : {}),
        ...(Number.isFinite(Number(s?.elbowPain)) && Number(s.elbowPain) > 0 ? { elbowPain: Number(s.elbowPain) } : {}),
        ...(Number.isFinite(Number(s?.wristPain)) && Number(s.wristPain) > 0 ? { wristPain: Number(s.wristPain) } : {}),
      }));
    }
  } catch {
    /* дневник недоступен */
  }
  return {
    ...(snap?.ageYears != null ? { ageYears: snap.ageYears } : {}),
    ...(snap?.bodyWeightKg != null ? { bodyWeightKg: snap.bodyWeightKg } : {}),
    ...(snap?.bodyFat != null ? { bodyFat: snap.bodyFat } : {}),
    ...(snap?.leanMass != null ? { leanMass: snap.leanMass } : {}),
    ...(snap?.hrvMs != null ? { hrvMs: snap.hrvMs } : {}),
    ...(snap?.sleepHours != null ? { sleepHours: snap.sleepHours } : {}),
    ...(snap?.stressLevel != null ? { stressLevel: snap.stressLevel } : {}),
    ...(snap?.injuries?.length ? { injuries: snap.injuries } : {}),
    ...(snap?.mobilityRestrictions?.length ? { mobilityRestrictions: snap.mobilityRestrictions } : {}),
    ...(snap?.favoriteExercises?.length ? { favoriteExercises: snap.favoriteExercises } : {}),
    ...(snap?.excludedExercises?.length ? { excludedExercises: snap.excludedExercises } : {}),
    ...(snap?.equipment?.length ? { equipment: snap.equipment } : {}),
    ...(snap?.sex ? { sex: snap.sex } : {}),
    ...(Object.keys(workMax).length ? { workMax } : {}),
    ...(targetWeightKg != null ? { targetWeightKg } : {}),
    ...(workMaxByExercise ? { workMaxByExercise } : {}),
    ...(diary?.length ? { diary } : {}),
    ...(discipline ? { discipline } : {}),
  };
}

/**
 * Массовая дисциплина ARM: один выбор на весь год (селект в карточке сборки),
 * а не по блоку. ПЛ/ББ/ручные блоки не меняются.
 */
const ARM_DISCIPLINE_ALL_OPTIONS: { id: string; label: string; desc?: string }[] = [
  { id: 'armwrestling', label: 'Армрестлинг', desc: 'Стол: старт, пронация, супинация' },
  { id: 'armlifting', label: 'Армлифтинг', desc: 'Гриф: rolling thunder, CoC, статика' },
  { id: 'hybrid', label: 'Гибрид', desc: 'Стол + гриф' },
];
const ARM_DISCIPLINE_ALL_LABELS: Record<'armwrestling' | 'armlifting' | 'hybrid', string> = {
  armwrestling: 'армрестлинг',
  armlifting: 'армлифтинг',
  hybrid: 'гибрид',
};

export interface MacroScenario {
  id: string;
  label: string;
  ts: number;
  data: Macrocycle | BBMacrocycle;
}

const SCENARIOS_KEY = 'he_macro_scenarios';
const SCENARIOS_CAP = 6;

function scenariosStorage(): MacroScenario[] {
  try {
    const v = JSON.parse(localStorage.getItem(SCENARIOS_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Сохранить снимок текущего макро как сценарий (кап 6, новые первыми). */
export function saveMacroScenario(label: string, src: Macrocycle | BBMacrocycle): MacroScenario[] {
  const list: MacroScenario[] = [{ id: 'sc_' + Date.now().toString(36), label, ts: Date.now(), data: src }];
  for (const s of scenariosStorage()) {
    if (s && s.id && s.data && Array.isArray(s.data.blocks) && s.data.totalWeeks) list.push(s);
  }
  const capped = list.slice(0, SCENARIOS_CAP);
  try {
    localStorage.setItem(SCENARIOS_KEY, JSON.stringify(capped));
  } catch {
    /* ignore */
  }
  return capped;
}

export function loadMacroScenarios(): MacroScenario[] {
  return scenariosStorage().filter((s) => s && s.id && s.data && Array.isArray(s.data.blocks));
}

export function removeMacroScenario(id: string): MacroScenario[] {
  const next = loadMacroScenarios().filter((s) => s.id !== id);
  try {
    localStorage.setItem(SCENARIOS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export interface ScenarioPhaseDiff {
  phase: string;
  weeksA: number;
  weeksB: number;
  diff: number;
}

/** Сравнение двух макро по неделям фаз (для снапшотов-сценариев). */
export function compareMacroScenarios(a: Macrocycle | BBMacrocycle, b: Macrocycle | BBMacrocycle): ScenarioPhaseDiff[] {
  const sum = (src: Macrocycle | BBMacrocycle): Record<string, number> => {
    const m: Record<string, number> = {};
    for (const blk of src.blocks) {
      const key =
        'cycleId' in blk
          ? (PHASE_LABEL_RU[blk.phase as MacroPhase] ?? blk.phase)
          : (BB_PHASE_LABEL_RU[blk.phase as BBMacroPhase] ?? blk.phase);
      m[key] = (m[key] || 0) + blk.weeks;
    }
    return m;
  };
  const ma = sum(a);
  const mb = sum(b);
  const keys = Array.from(new Set([...Object.keys(ma), ...Object.keys(mb)]));
  return keys.map((k) => ({ phase: k, weeksA: ma[k] || 0, weeksB: mb[k] || 0, diff: (mb[k] || 0) - (ma[k] || 0) }));
}

/** Сводная строка сценария: «Макроцикл: N нед · M соревн.». */
export function scenarioSummary(src: Macrocycle | BBMacrocycle): string {
  return `Макроцикл: ${src.totalWeeks} нед · ${(src.competitions ?? []).length} соревн.`;
}

export interface DiaryMacroStats {
  sessions7: number; // сессий за последние 7 дней
  sessions28: number; // за 28 дней
  acwr: { ratio: number; zone: ACWRZone } | null;
  lastSessionDate: string | null;
  lastSessionWeek: number | null; // неделя макро по последней сессии (неделя 1 = reference/сегодня)
}

export const ACWR_ZONE_LABEL: Record<ACWRZone, string> = {
  undertrained: 'недогруз',
  optimal: 'норма',
  caution: 'осторожно (1.3–1.5)',
  dangerous: 'опасно (>1.5)',
};

export interface PrepCheckInStats {
  last: { date: string; weight: number } | null;
  change7: number | null; // кг: последний вес минус самый ранний за последние 7 дней
  change14: number | null; // кг: за 14 дней
  inPrepCount: number; // записей с начала prep (prepStartIso)
  inPrepStart: { date: string; weight: number } | null;
  target: number | null;
  progressPct: number | null; // (start − last) / (start − target) × 100
}

/** Чек-ин prep (D15): динамика веса из дневника к целевому весу. Чистая функция. */
export function prepCheckInStats(
  log: WeightEntry[],
  prepStartIso?: string,
  target?: number | null,
  reference?: Date | string,
): PrepCheckInStats {
  const entries = log.filter((e) => Number.isFinite(e.weight)).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (entries.length === 0)
    return {
      last: null,
      change7: null,
      change14: null,
      inPrepCount: 0,
      inPrepStart: null,
      target: target ?? null,
      progressPct: null,
    };
  const last = entries[entries.length - 1];
  const now =
    reference == null ? Date.now() : reference instanceof Date ? reference.getTime() : new Date(reference).getTime();
  const dayMs = 86400000;
  const earliestIn = (windowDays: number): { date: string; weight: number } | null => {
    const inWindow = entries.filter((e) => now - new Date(e.date).getTime() <= windowDays * dayMs);
    return inWindow.length > 0 ? inWindow[0] : null;
  };
  const e7 = earliestIn(7);
  const e14 = earliestIn(14);
  const prepEntries = prepStartIso ? entries.filter((e) => e.date >= prepStartIso) : [];
  const inPrepStart = prepEntries.length > 0 ? prepEntries[0] : null;
  let progressPct: number | null = null;
  if (inPrepStart && target != null && target > 0 && inPrepStart.weight !== target) {
    progressPct = Math.max(
      0,
      Math.min(100, Math.round(((inPrepStart.weight - last.weight) / (inPrepStart.weight - target)) * 100)),
    );
  }
  return {
    last: { date: last.date, weight: last.weight },
    change7: e7 ? Math.round((last.weight - e7.weight) * 10) / 10 : null,
    change14: e14 ? Math.round((last.weight - e14.weight) * 10) / 10 : null,
    inPrepCount: prepEntries.length,
    inPrepStart,
    target: target ?? null,
    progressPct,
  };
}

/** Статистика дневника (sRPE) для макроцикла: сессии, ACWR, последняя неделя. */
export function diaryMacroStats(reference?: Date | string): DiaryMacroStats {
  const sessions = loadSRPESessions();
  if (sessions.length === 0)
    return { sessions7: 0, sessions28: 0, acwr: null, lastSessionDate: null, lastSessionWeek: null };
  const now =
    reference == null ? Date.now() : reference instanceof Date ? reference.getTime() : new Date(reference).getTime();
  const dayMs = 86400000;
  const last = sessions.reduce((a, b) => (a.date > b.date ? a : b));
  return {
    sessions7: sessions.filter((s) => now - new Date(s.date).getTime() <= 7 * dayMs).length,
    sessions28: sessions.filter((s) => now - new Date(s.date).getTime() <= 28 * dayMs).length,
    acwr: (() => {
      try {
        const r = acuteChronicRatio(toDailyLoads(sessions), undefined, 7, 28);
        return r && Number.isFinite(r.ratio) && r.ratio > 0
          ? { ratio: Math.round(r.ratio * 100) / 100, zone: r.zone }
          : null;
      } catch {
        return null;
      }
    })(),
    lastSessionDate: last.date,
    lastSessionWeek: macroWeekForDate(last.date, reference),
  };
}

/** Фокусируемые элементы попапа параметра (Tab-ловушка). */
const POPUP_FOCUSABLE_SELECTOR =
  'button:not([disabled]):not([tabindex="-1"]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const focusableInPopup = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(POPUP_FOCUSABLE_SELECTOR));
const CONTROL_POPUP_TITLE_ID = 'macrocycle-control-popup-title';

/** Заголовок секции годового планировщика (акцентная линия слева). */
const SectionHead: React.FC<{ icon: string; title: string; right?: React.ReactNode }> = ({ icon, title, right }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      marginBottom: 8,
      borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
      paddingBottom: 6,
    }}
  >
    <span style={{ fontSize: 13 }}>{icon}</span>
    <span
      style={{
        fontSize: 11,
        fontWeight: 800,
        textTransform: 'uppercase',
        letterSpacing: 0.3,
        color: 'var(--text, #f8fafc)',
        flex: 1,
        minWidth: 0,
      }}
    >
      {title}
    </span>
    {right}
  </div>
);

/* SectionCard-дубль удалён (ПЛ-Фаза 3): карточки годового планировщика —
   единый кит `BbCard` (иконка-тайл + заголовок 12.5/800 + верхняя кромка). */

const PL_PHASES: MacroPhase[] = ['endurance', 'strength', 'peak', 'competition', 'transition'];
const BB_PHASES: BBMacroPhase[] = ['hypertrophy', 'strength', 'contest_prep', 'transition'];
const PHASE_ICON: Record<MacroPhase, string> = {
  endurance: '🏃',
  strength: '🏋️',
  peak: '⛰️',
  competition: '🏁',
  transition: '🧘',
};
const PL_VISUAL = PL_PHASE_VISUAL as Record<MacroPhase, { color: string; icon: string; label: string }>;
const BB_VISUAL = BB_PHASE_VISUAL as Record<BBMacroPhase, { color: string; icon: string; label: string }>;

const STORAGE_KEY = 'he_pl_macro';
const BB_STORAGE_KEY = 'he_bb_macro';
const UI_PREFS_KEY = 'he_macrocycle_ui_prefs';
const SCHEMA_VERSION = 2;

interface MacrocycleUiPrefs {
  density: 'comfortable' | 'compact';
  contrast: 'normal' | 'high';
  showIcons: boolean;
}

const DEFAULT_UI_PREFS: MacrocycleUiPrefs = { density: 'comfortable', contrast: 'normal', showIcons: true };

export function normalizeMacrocycleUiPrefs(value: unknown): MacrocycleUiPrefs {
  const parsed = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return {
    density: parsed.density === 'compact' ? 'compact' : DEFAULT_UI_PREFS.density,
    contrast: parsed.contrast === 'high' ? 'high' : DEFAULT_UI_PREFS.contrast,
    showIcons: parsed.showIcons !== false,
  };
}

function loadUiPrefs(): MacrocycleUiPrefs {
  try {
    const parsed = JSON.parse(localStorage.getItem(UI_PREFS_KEY) || 'null');
    return normalizeMacrocycleUiPrefs(parsed);
  } catch {
    return DEFAULT_UI_PREFS;
  }
}

/**
 * Текстовое «расписание» макроцикла: фазы с неделями и долями года, циклы, соревнования.
 * Используется для карточки «📊 Итог года» и экспорта «📋 Копировать сводку».
 */
export function buildMacroSummary(src: Macrocycle | BBMacrocycle): string[] {
  const total = Math.max(1, src.totalWeeks);
  const lines: string[] = [];
  lines.push(`🗓 Макроцикл: ${total} нед (${Math.round((total / 7) * 10) / 10} мес)`);
  for (const b of src.blocks) {
    const pct = Math.round((b.weeks / total) * 100);
    const phaseLabel =
      'cycleId' in b
        ? (PHASE_LABEL_RU[b.phase as MacroPhase] ?? b.phase)
        : (BB_PHASE_LABEL_RU[b.phase as BBMacroPhase] ?? b.phase);
    const cycleInfo =
      'cycleId' in b && b.cycleId ? ` · цикл «${getCycleById(b.cycleId)?.meta.title ?? b.cycleId}»` : '';
    lines.push(
      `  ${phaseLabel}: нед ${b.weekOffset}–${b.weekOffset + b.weeks - 1} (${b.weeks} нед, ${pct}%)${cycleInfo}`,
    );
  }
  const comps = src.competitions ?? [];
  if (comps.length > 0) {
    lines.push(`🏁 Соревнования (${comps.length}):`);
    for (const c of [...comps].sort((a, b) => a.week - b.week)) {
      const v = COMPETITION_PRIORITY_VISUAL[c.priority];
      lines.push(`  ${v.icon} [${c.priority}] ${c.name} — нед ${c.week}${c.date ? ` (${c.date})` : ''}`);
    }
  }
  return lines;
}

/** HTML-экранирование пользовательского ввода (названия соревнований и т.п.) для печати. */
function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Экранирование значений ICS (запятая/точка с запятой/перевод строки). */
function escapeIcs(value: string): string {
  return value.replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n');
}

/** Дата в формате ICS: YYYYMMDD (без часового пояса). */
function icsDate(d: Date | null): string {
  if (!d || !Number.isFinite(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

/** Дата + 1 день (ICS DTEND — эксклюзивна: событие «неделя» должно заканчиваться утром следующей недели). */
function icsDatePlusOne(d: Date | null): string {
  if (!d || !Number.isFinite(d.getTime())) return '';
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  return icsDate(next);
}

/**
 * Экспорт макроцикла в календарь (.ics): блоки фаз (диапазоны дат от «сегодня»)
 * и соревнования (дата или воскресенье недели).
 * P2-4 (Aug 18 2026): DTEND = начало + 1 день (стандарт ICS: конец — эксклюзивный).
 */
export function buildMacroIcs(src: Macrocycle | BBMacrocycle, reference?: Date | string): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BodyBuildHealth//Macrocycle//RU',
    'CALSCALE:GREGORIAN',
  ];
  for (const b of src.blocks) {
    const label =
      'cycleId' in b
        ? (PHASE_LABEL_RU[b.phase as MacroPhase] ?? b.phase)
        : (BB_PHASE_LABEL_RU[b.phase as BBMacroPhase] ?? b.phase);
    const ds = icsDate(macroWeekStartDate(b.weekOffset, reference));
    const de = icsDatePlusOne(macroWeekEndDate(b.weekOffset + b.weeks - 1, reference));
    if (!ds || !de) continue;
    lines.push(
      'BEGIN:VEVENT',
      `SUMMARY:${escapeIcs(label)} (нед ${b.weekOffset}–${b.weekOffset + b.weeks - 1})`,
      `DTSTART;VALUE=DATE:${ds}`,
      `DTEND;VALUE=DATE:${de}`,
      'END:VEVENT',
    );
  }
  for (const c of src.competitions ?? []) {
    const dd = c.date ? c.date.replace(/-/g, '') : icsDate(macroWeekEndDate(c.week, reference));
    if (!dd) continue;
    lines.push(
      'BEGIN:VEVENT',
      `SUMMARY:🏁 ${escapeIcs(c.name)} [${c.priority}]`,
      `DTSTART;VALUE=DATE:${dd}`,
      `DTEND;VALUE=DATE:${addIcsDay(dd)}`,
      `DESCRIPTION:${escapeIcs(`Неделя ${c.week} макроцикла`)}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/** YYYYMMDD + 1 день (для однодневного события ICS). */
function addIcsDay(yyyymmdd: string): string {
  if (!/^\d{8}$/.test(yyyymmdd)) return yyyymmdd;
  const d = new Date(Number(yyyymmdd.slice(0, 4)), Number(yyyymmdd.slice(4, 6)) - 1, Number(yyyymmdd.slice(6, 8)) + 1);
  return icsDate(d);
}

/** HTML-страница для печати макроцикла (фазы, циклы, соревнования, итог года). */
export function buildMacroPrintHtml(src: Macrocycle | BBMacrocycle): string {
  const lines = buildMacroSummary(src);
  const body = lines.map((l) => escapeHtml(l)).join('\n');
  return (
    `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Макроцикл — ${src.totalWeeks} нед</title>` +
    `<style>body{font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#111;max-width:720px;margin:0 auto}` +
    `h1{font-size:18px;border-bottom:2px solid #00c853;padding-bottom:8px}` +
    `.l{font-size:13px;line-height:1.65;white-space:pre-wrap}` +
    `</style></head><body><h1>🗓 Годовой макроцикл (${src.totalWeeks} нед)</h1><div class="l">${body}</div></body></html>`
  );
}

/** Миграция storage: v1 → v2 (добавлен kind в массив блоков). */
function migrateStorage(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    if (!o || !Array.isArray(o.b)) return raw; // не наш формат
    // Проверить, есть ли уже kind в блоках (v2+). Если нет — мигрировать.
    let migrated = false;
    const b = o.b.map((block: any) => {
      const next = Array.isArray(block) ? [...block] : block;
      if (Array.isArray(next) && (!next[3] || (next[3] !== 'SRC' && next[3] !== 'BB'))) {
        // v1: kind отсутствует или невалиден → default 'SRC'
        next[3] = 'SRC';
        migrated = true;
      }
      return next;
    });
    if (migrated) {
      // Не понижать уже мигрированную запись v3-v6 до v2: десериализатор
      // поддерживает все эти версии, а новые поля должны сохраниться.
      const version = Number.isInteger(o.v) && o.v >= SCHEMA_VERSION ? o.v : SCHEMA_VERSION;
      const updated = JSON.stringify({ ...o, b, v: version });
      try {
        localStorage.setItem(STORAGE_KEY, updated);
      } catch {
        /* ignore */
      }
      return updated;
    }
    return raw;
  } catch {
    return raw;
  }
}

interface Props {
  level: string;
  goal: 'powerlifting' | 'bodybuilding' | 'general';
  onApplyCycle?: (cycleId: string, weeks: number) => void;
  /** Применить весь макроцикл; если не задан, доступно только применение блока. */
  onApplyMacrocycle?: (macro: Macrocycle | BBMacrocycle, sourceChangeConsent?: boolean) => void;
  /** Опционально: callback при изменении level (для редактируемого селектора). */
  onLevelChange?: (level: string) => void;
  /** Опционально: callback при изменении goal (для редактируемого селектора). */
  onGoalChange?: (goal: 'powerlifting' | 'bodybuilding' | 'general') => void;
  /** MC-4: Storage key для изоляции storage контекстов (по умолчанию he_pl_macro / he_bb_macro). */
  storageKey?: string;
  /** 🏁 Схема тапера, выбранная в ПЛ-авто (канон lms-taper.engine) — карточка
   *  «Тапер к старту» показывает реальные цифры схемы. */
  taperMode?: TaperMode;
  /** 📝 MC-5: callback при редактировании цикла в блоке.
   *  Вызывается при нажатии «✏️ Редактировать цикл» — открывает конструктор
   *  с предзагруженными данными цикла и возвращает обновлённый cycleId/weeks. */
  onEditMicrocycle?: (cycleId: string, weeks: number, phase: string, isBB: boolean, blockIdx?: number) => void;
}

export const MacrocyclePanel: React.FC<Props> = ({
  level,
  goal,
  onApplyCycle,
  onApplyMacrocycle,
  onLevelChange,
  onGoalChange,
  storageKey,
  taperMode,
  onEditMicrocycle,
}) => {
  // Локальные редактируемые значения (если onLevelChange/onGoalChange не переданы — селекторы disabled)
  const [localLevel, setLocalLevel] = useState<string>(level);
  const [localGoal, setLocalGoal] = useState<'powerlifting' | 'bodybuilding' | 'general'>(goal);
  const effLevel = onLevelChange ? level : localLevel;
  const effGoal = onGoalChange ? goal : localGoal;
  const isBB = effGoal === 'bodybuilding';
  // MC-4: use storageKey prop for isolation (default to STORAGE_KEY/BB_STORAGE_KEY)
  const plKey = storageKey ?? STORAGE_KEY;
  // P2-3 (Aug 18 2026): bbKey больше не зависит от isBB — в изолированном контексте
  // (storageKey='he_bb_macro') оба направления читают СВОЙ ключ, а не глобальный.
  const bbKey = storageKey ?? BB_STORAGE_KEY;
  const [macro, setMacro] = useState<Macrocycle | null>(() => {
    try {
      const raw = localStorage.getItem(plKey);
      const migrated = migrateStorage(raw);
      return migrated ? deserializeMacro(migrated) : null;
    } catch {
      return null;
    }
  });
  const [bbMacro, setBbMacro] = useState<BBMacrocycle | null>(() => {
    try {
      const raw = localStorage.getItem(bbKey);
      return raw ? deserializeBbMacro(raw) : null;
    } catch {
      return null;
    }
  });
  const macroSerializedRef = useRef<string | null>(null);
  const bbSerializedRef = useRef<string | null>(null);
  const [compWeek, setCompWeek] = useState<number>(macro?.competitionWeek ?? 44);
  const [totalWeeks, setTotalWeeks] = useState<number>(macro?.totalWeeks ?? 52);
  const [trainingFocus, setTrainingFocus] = useState<BBTrainingFocus>('hypertrophy');
  const [selectedBlockIdx, setSelectedBlockIdx] = useState<number>(-1);
  const [editWeeks, setEditWeeks] = useState<Record<string, number>>({});
  const [editBlockWeeks, setEditBlockWeeks] = useState<number | null>(null);
  // ✂️ Разбиение выбранной ПЛ-фазы на два цикла: [id, недели] для каждого.
  const [splitCycles, setSplitCycles] = useState<Array<{ cycleId: string; weeks: number }>>([
    { cycleId: '', weeks: 0 },
    { cycleId: '', weeks: 0 },
  ]); // Явное сохранение: кратковременный флеш «Сохранено» (автосохранение уже есть).
  const [macroSavedFlash, setMacroSavedFlash] = useState(false);
  const [macroSaveError, setMacroSaveError] = useState(false);
  // Флеш «Сводка скопирована» / «Отправлено» (copyOrShareText outcome).
  const [copyFlash, setCopyFlash] = useState<'copied' | 'shared' | null>(null);
  // Честный исход печати/копирования/ICS (shareOutcomeLabel).
  const [macroIoNote, setMacroIoNote] = useState<string | null>(null);
  // Статус «📦 Весь год → программа».
  const [yearNote, setYearNote] = useState<string | null>(null);
  // ➕ Кросс-направление: выбор «чужого» цикла в настройках блока (ПЛ←→ББ).
  const [crossPick, setCrossPick] = useState<null | { key: string; kind: 'bb' | 'pl' }>(null);
  // 🧩 Годовой план по конструкторам (состояния блоков ПЛ/ББ/ручной + результат сборки).
  const [annualPlan, setAnnualPlan] = useState<AnnualTrainingPlan | null>(() => loadAnnualTrainingPlan());
  const [annualStatusNote, setAnnualStatusNote] = useState<string | null>(null);
  // 🎭 Пик-неделя (тапер ББ): развёрнутый протокол в карточке prep-блока + применение в сборщике.
  const [peakWeekOpen, setPeakWeekOpen] = useState(false);
  const [builderPeakWeek, setBuilderPeakWeek] = useState(true);
  const [builderCategory, setBuilderCategory] = useState<string>(profilePeakDefaults().category);
  // 📸 Сценарии года (снапшоты макро для сравнения).
  const [scenarios, setScenarios] = useState<MacroScenario[]>(loadMacroScenarios);
  const [compareWith, setCompareWith] = useState<MacroScenario | null>(null);
  // Маркер текущей недели (1-индекс). По умолчанию неделя 1 = "сегодня" (начало макро).
  const [currentWeekIdx, setCurrentWeekIdx] = useState<number>(1);
  // Несколько соревнований: восстанавливаем из macro.competitions (если есть) или одиночное compWeek.
  const [competitions, setCompetitions] = useState<CompetitionEvent[]>(
    macro?.competitions ?? bbMacro?.competitions ?? [],
  );
  const [buildError, setBuildError] = useState<string | null>(null);
  // ⚙️ Сборка цикла ББ: индекс блока, выбранный сплит, недели фаз, собранный план.
  const [builderForBlock, setBuilderForBlock] = useState<number>(-1);
  const [builderSplit, setBuilderSplit] = useState<string>('');
  const [builderWeeks, setBuilderWeeks] = useState<Record<BBMacroPhase, number>>({
    hypertrophy: 0,
    strength: 0,
    contest_prep: 0,
    transition: 0,
  });
  const [builderPlan, setBuilderPlan] = useState<{ plan: BBPlan; total: number; label: string } | null>(null);
  const [builderMsg, setBuilderMsg] = useState<string | null>(null);
  const [uiPrefs, setUiPrefs] = useState<MacrocycleUiPrefs>(loadUiPrefs);
  const [showUiPrefs, setShowUiPrefs] = useState(false);
  const [activePopup, setActivePopup] = useState<'level' | 'goal' | 'duration' | 'focus' | 'competition' | null>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const popupOpenerRef = useRef<HTMLElement | null>(null);
  const popupWasOpenRef = useRef(false);
  const openControlPopup = (kind: 'level' | 'goal' | 'duration' | 'focus', opener: HTMLElement | null) => {
    popupOpenerRef.current = opener;
    setActivePopup(kind);
  };
  const isCompact = uiPrefs.density === 'compact';
  const isHighContrast = uiPrefs.contrast === 'high';
  const cardStyle = { ...CARD, padding: isCompact ? 8 : 12 };
  const levelOptions = [
    'beginner',
    'novice',
    'III-KMS',
    'II-KMS',
    'I-KMS',
    'MS',
    'intermediate',
    'advanced',
    'enhanced',
  ];
  const macroLevelRu = (v: string): string =>
    (
      ({
        beginner: 'Новичок',
        novice: 'Новичок',
        intermediate: 'Средний',
        advanced: 'Продвинутый',
        enhanced: 'На курсе (продвинутый+)',
        'III-KMS': 'III–КМС',
        'II-KMS': 'II–КМС',
        'I-KMS': 'I–КМС',
        MS: 'МС',
        'KMS-MS': 'КМС–МС',
        elite: 'Элита',
      }) as Record<string, string>
    )[v] || v;
  const levelLabel = effLevel ? macroLevelRu(effLevel) : 'Не выбран';
  const goalLabel = effGoal === 'powerlifting' ? 'Пауэрлифтинг' : effGoal === 'bodybuilding' ? 'Бодибилдинг' : 'Общее';
  const focusLabel =
    trainingFocus === 'strength' ? 'Сила' : trainingFocus === 'endurance' ? 'Выносливость' : 'Гипертрофия';
  // 🔒 ОРИГИНАЛ ЦИКЛА: применение макроцикла с подгонкой недель под блоки
  // (растяжение/сжатие/повтор) допускается только по явному согласию пользователя.
  // Сам шаблон при этом не изменяется — строится производная раскладка.
  const macroFitChanges = useMemo(() => {
    if (isBB || !macro)
      return [] as Array<{
        blockIdx: number;
        cycleId: string;
        title: string;
        cycleWeeks: number;
        blockWeeks: number;
        weekFrom: number;
        weekTo: number;
      }>;
    return macro.blocks.flatMap((block, blockIdx) => {
      if (block.kind !== 'SRC' || !block.cycleId) return [];
      const cycle = getCycleById(block.cycleId);
      if (!cycle) return [];
      const cycleWeeks = originalCycleWeeks(cycle);
      if (cycleWeeks === block.weeks) return [];
      return [
        {
          blockIdx,
          cycleId: block.cycleId,
          title: cycle.meta.title,
          cycleWeeks,
          blockWeeks: block.weeks,
          weekFrom: block.weekOffset,
          weekTo: block.weekOffset + block.weeks - 1,
        },
      ];
    });
  }, [isBB, macro]);
  const [macroFitConsent, setMacroFitConsent] = useState(false);
  const macroFitSignature = macroFitChanges.map((ch) => `${ch.blockIdx}:${ch.cycleId}:${ch.blockWeeks}`).join('|');
  useEffect(() => {
    setMacroFitConsent(false);
  }, [macroFitSignature]);
  const macroFitLocked = !isBB && macroFitChanges.length > 0 && !macroFitConsent;
  useEffect(() => {
    // The panel can stay mounted while the user switches PL/BB. Reload the
    // matching persisted plan instead of keeping the previous direction's state.
    try {
      if (isBB) {
        const raw = localStorage.getItem(bbKey);
        const restored = raw ? deserializeBbMacro(raw) : null;
        setBbMacro(restored);
        setTotalWeeks(restored?.totalWeeks ?? 52);
        setTrainingFocus(restored?.trainingFocus ?? 'hypertrophy');
        setCompetitions(restored?.competitions ?? []);
      } else {
        const raw = localStorage.getItem(plKey);
        const migrated = migrateStorage(raw);
        const restored = migrated ? deserializeMacro(migrated) : null;
        setMacro(restored);
        setTotalWeeks(restored?.totalWeeks ?? 52);
        setCompWeek(restored?.competitionWeek ?? 44);
        setCompetitions(restored?.competitions ?? []);
      }
      setSelectedBlockIdx(-1);
      setEditWeeks({});
      setEditBlockWeeks(null);
    } catch {
      setMacro(null);
      setBbMacro(null);
    }
  }, [isBB, plKey, bbKey]);

  useEffect(() => {
    try {
      localStorage.setItem(UI_PREFS_KEY, JSON.stringify(uiPrefs));
    } catch {
      /* ignore */
    }
  }, [uiPrefs]);
  useAndroidBackHandler(activePopup !== null, () => setActivePopup(null));
  // Escape закрывает попап параметра; Tab/Shift+Tab циклически ходят только внутри него.
  useEffect(() => {
    if (!activePopup) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setActivePopup(null);
        return;
      }
      if (event.key !== 'Tab') return;
      const popup = popupRef.current;
      if (!popup) return;
      const focusable = focusableInPopup(popup);
      if (focusable.length === 0) {
        event.preventDefault();
        popup.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && popup.contains(active);
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activePopup]);
  // Начальный фокус (опция/поле) + возврат фокуса на открывший контрол при закрытии.
  useEffect(() => {
    if (activePopup) {
      popupWasOpenRef.current = true;
      const popup = popupRef.current;
      if (!popup) return;
      const initial =
        activePopup === 'duration'
          ? popup.querySelector<HTMLElement>('input')
          : (popup.querySelector<HTMLElement>('.macrocycle-popup-options button.is-active') ??
            popup.querySelector<HTMLElement>('.macrocycle-popup-options button'));
      (initial ?? focusableInPopup(popup)[0] ?? popup).focus();
      return;
    }
    if (popupWasOpenRef.current) {
      popupWasOpenRef.current = false;
      const opener = popupOpenerRef.current;
      popupOpenerRef.current = null;
      if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
    }
  }, [activePopup]);
  useEffect(() => {
    if (isBB && bbMacro) {
      setTrainingFocus(bbMacro.trainingFocus);
      setTotalWeeks(bbMacro.totalWeeks);
      setCompetitions(bbMacro.competitions ?? []);
    }
  }, [bbMacro, isBB]);
  const competitionValidation = useMemo(() => {
    const seen = new Set<number>();
    let mainCount = 0;
    for (const competition of competitions) {
      if (!competition.name.trim()) return 'Укажите название каждого соревнования.';
      if (!Number.isFinite(competition.week) || competition.week < 1 || competition.week > totalWeeks) {
        return 'Неделя соревнования должна быть внутри макроцикла.';
      }
      if (seen.has(competition.week)) return 'Нельзя назначить два соревнования на одну неделю.';
      seen.add(competition.week);
      if (competition.priority === 'A') mainCount += 1;
    }
    if (mainCount > 1) return 'Можно назначить только одно главное соревнование (приоритет A).';
    return null;
  }, [competitions, totalWeeks]);
  // Персист правок соревнований года: раньше competitions менялись только в state
  // и попадали в macro лишь при «Построить макроцикл» — терялись при перезагрузке.
  useEffect(() => {
    if (!macro || isBB) return;
    const cur = JSON.stringify(macro.competitions ?? []);
    const next = JSON.stringify(competitions ?? []);
    if (cur === next) return;
    setMacro({ ...macro, competitions: competitions.length > 0 ? competitions : undefined });
  }, [competitions, macro, isBB]);

  useEffect(() => {
    if (macro && !isBB) {
      try {
        const serialized = serializeMacro(macro);
        macroSerializedRef.current = serialized;
        localStorage.setItem(plKey, serialized);
        window.dispatchEvent(new CustomEvent('he-pl-macrocycle-updated', { detail: serialized }));
      } catch {
        /* ignore */
      }
    }
  }, [macro, isBB, plKey]);
  useEffect(() => {
    if (bbMacro && isBB) {
      try {
        const serialized = serializeBbMacro(bbMacro);
        bbSerializedRef.current = serialized;
        localStorage.setItem(bbKey, serialized);
        window.dispatchEvent(new CustomEvent('he-bb-macrocycle-updated', { detail: serialized }));
      } catch {
        /* ignore */
      }
    }
  }, [bbMacro, isBB, bbKey]);

  useEffect(() => {
    const sync = (raw?: string | null) => {
      const serialized = raw ?? localStorage.getItem(plKey);
      if (!serialized) return;
      if (serialized === macroSerializedRef.current) return;
      const restored = deserializeMacro(serialized);
      if (!restored) return;
      if (isBB) return;
      setMacro(restored);
      setTotalWeeks(restored.totalWeeks);
      setCompWeek(restored.competitionWeek ?? 44);
      setCompetitions(restored.competitions ?? []);
      setSelectedBlockIdx(-1);
      setEditWeeks({});
      setEditBlockWeeks(null);
    };
    const syncBb = (raw?: string | null) => {
      const serialized = raw ?? localStorage.getItem(bbKey);
      if (!serialized || serialized === bbSerializedRef.current) return;
      const restored = deserializeBbMacro(serialized);
      if (!restored || !isBB) return;
      setBbMacro(restored);
      setTotalWeeks(restored.totalWeeks);
      setTrainingFocus(restored.trainingFocus);
      setCompetitions(restored.competitions ?? []);
      setSelectedBlockIdx(-1);
      setEditWeeks({});
      setEditBlockWeeks(null);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === plKey) sync(event.newValue);
      if (event.key === bbKey) syncBb(event.newValue);
    };
    const onMacroUpdated = (event: Event) => {
      sync((event as CustomEvent<string>).detail);
    };
    const onBbMacroUpdated = (event: Event) => {
      syncBb((event as CustomEvent<string>).detail);
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('he-pl-macrocycle-updated', onMacroUpdated);
    window.addEventListener('he-bb-macrocycle-updated', onBbMacroUpdated);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('he-pl-macrocycle-updated', onMacroUpdated);
      window.removeEventListener('he-bb-macrocycle-updated', onBbMacroUpdated);
    };
  }, [isBB, plKey, bbKey]);

  const build = () => {
    if (competitionValidation) {
      setBuildError(competitionValidation);
      return;
    }
    try {
      // Недели стартов хранятся как АБСОЛЮТНЫЕ недели прошлой сборки. План строится
      // от «сегодня = неделя 1», поэтому перед сборкой пере-привязываем week к датам,
      // иначе старый старт уедет в прошлое и buildMacrocycleMulti упадёт.
      const anchored = competitions.length > 0 ? reanchorCompetitionWeeks(competitions, isoToday()) : competitions;
      if (isBB) {
        const m = buildBbMacrocycle({
          level: effLevel,
          totalWeeks,
          competitions: anchored.length > 0 ? anchored : undefined,
          trainingFocus,
        });
        setBbMacro(m);
      } else if (anchored.length > 0) {
        const m = buildMacrocycleMulti(anchored, { level: effLevel, goal: effGoal, totalWeeks });
        setMacro(m);
      } else {
        const input: MacroInput = { level: effLevel, goal: effGoal, competitionWeek: compWeek, totalWeeks };
        const m = buildMacrocycle(input);
        setMacro(m);
      }
      setBuildError(null);
      // Если недели стартов пере-привязались — фиксируем их в состоянии, чтобы
      // сохранённый he_pl_macro/bb-макро нёс те же значения, что и собранный план.
      if (anchored.some((c, i) => c.week !== competitions[i]?.week)) setCompetitions(anchored);
      setSelectedBlockIdx(-1);
      setEditWeeks({});
      setCurrentWeekIdx(1);
    } catch (error) {
      setBuildError((error as Error).message || 'Не удалось построить макроцикл.');
    }
  };

  const applyEdit = () => {
    if (isBB && bbMacro) {
      const next = rebalanceBbMacrocycle(bbMacro, editWeeks, { preserveTotalWeeks: false });
      setBbMacro(next);
      setTotalWeeks(next.totalWeeks);
      setEditWeeks({});
      return;
    }
    if (!macro) return;
    const edits = PL_PHASES.map((phase: MacroPhase) => ({
      phase,
      weeks:
        editWeeks[phase] ??
        macro.blocks.filter((block) => block.phase === phase).reduce((sum, block) => sum + block.weeks, 0),
    })).filter((edit) => edit.weeks > 0);
    const next = rebalanceMacrocycle(macro, edits, { preserveTotalWeeks: false });
    setMacro(next);
    setTotalWeeks(next.totalWeeks);
    setEditWeeks({});
  };

  const applyBlockEdit = (idx: number) => {
    const weeks = editBlockWeeks;
    if (weeks == null || !Number.isFinite(weeks) || weeks < 1) return;
    if (isBB && bbMacro) {
      const next = resizeBbMacroBlock(bbMacro, idx, weeks);
      setBbMacro(next);
      setTotalWeeks(next.totalWeeks);
    } else if (macro) {
      const next = resizeMacroBlock(macro, idx, weeks);
      setMacro(next);
      setTotalWeeks(next.totalWeeks);
    }
    setEditBlockWeeks(null);
  };

  const applyBlock = (idx: number) => {
    if (isBB && bbMacro) {
      onApplyMacrocycle?.(bbMacro, true);
      return;
    }
    if (!macro) return;
    const block = macro.blocks[idx];
    if (!block || !block.cycleId) return;
    onApplyCycle?.(block.cycleId, block.weeks);
  };

  // ⇄ Перемещение блока по таймлайну (C10): сдвиг + пересчёт недель.
  const moveBlock = (dir: -1 | 1) => {
    const src = isBB ? bbMacro : macro;
    if (!src || selectedBlockIdx < 0) return;
    const to = selectedBlockIdx + dir;
    if (to < 0 || to >= src.blocks.length) return;
    const moved = moveMacroBlock(src, selectedBlockIdx, to);
    if (!moved) return;
    if (isBB && bbMacro) setBbMacro(moved as BBMacrocycle);
    else if (macro) setMacro(moved as Macrocycle);
    setSelectedBlockIdx(to);
  };

  // ── ⚙️ Сборка цикла ББ: сплит + фазы ББ-макроцикла → BBPlan → ручной режим / ББ-авто ──
  const openBuilder = (blockIdx: number) => {
    const src = bbMacro;
    if (!src) return;
    const block = src.blocks[blockIdx];
    if (!block) return;
    // M2 (аудит женского слоя): пол профиля — иначе селектор считает пол
    // неизвестным и не предлагает женские glute-сплиты (а на 5 днях раньше
    // отдавал «Женский Glute Focus» даже без пола).
    const ranked = rankBBSplits({
      level: effLevel,
      goal: 'hypertrophy' as any,
      daysPerWeek: profileTrainingDays(),
      sex: profilePeakDefaults().sex,
    });
    setBuilderForBlock(blockIdx);
    setBuilderSplit(ranked[0]?.pattern.id ?? SPLIT_PATTERNS[0].id);
    setBuilderWeeks({ hypertrophy: 0, strength: 0, contest_prep: 0, transition: 0, [block.phase]: block.weeks });
    setBuilderPlan(null);
    setBuilderMsg(null);
    setBuilderPeakWeek(block.phase === 'contest_prep');
  };
  const buildCycleFromBuilder = async () => {
    if (!bbMacro || builderForBlock < 0) return;
    const block = bbMacro.blocks[builderForBlock];
    if (!block) return;
    const pattern = SPLIT_PATTERNS.find((p) => p.id === builderSplit) ?? SPLIT_PATTERNS[0];
    const total = BB_PHASES.reduce((s, phase) => s + (builderWeeks[phase] || 0), 0);
    if (total < 4) {
      setBuilderMsg('Суммарно нужно минимум 4 недели — добавьте недели фазам.');
      return;
    }
    try {
      // Черновик = полная сборка BB-плана (~240 мс) — считаем в воркере.
      const draft = await autodraftBBPlanAsync({
        level: effLevel,
        goal: 'hypertrophy',
        daysPerWeek: pattern.sessionsPerRotation,
        weeks: total,
        splitPattern: pattern.id,
        equipment: [],
        weakPoints: [],
        sex: profilePeakDefaults().sex,
        trainingFocus: block.trainingFocus ?? 'hypertrophy',
      });
      // Синтезируем ББ-макроцикл из настроенных фаз → объём/RIR по фазам (Helms 2022).
      let offset = 1;
      const phaseBlocks: BBMacrocycle['blocks'] = BB_PHASES.filter((phase) => (builderWeeks[phase] || 0) > 0).map(
        (phase) => {
          const weeks = builderWeeks[phase] || 0;
          const b = {
            phase,
            weeks,
            weekOffset: offset,
            description: '',
            trainingFocus: (phase === 'contest_prep' ? 'endurance' : phase) as BBTrainingFocus,
          };
          offset += weeks;
          return b;
        },
      );
      const phaseMacro: BBMacrocycle = {
        totalWeeks: total,
        trainingFocus: block.trainingFocus ?? 'hypertrophy',
        blocks: phaseBlocks,
        rationale: [],
      };
      let plan = applyMacrocycleToBBPlan(draft, phaseMacro);
      // 🎭 Пик-неделя (тапер ББ): единая система — применяем к последней неделе contest_prep.
      if (builderPeakWeek) {
        const prepBlock = phaseBlocks.find((b) => b.phase === 'contest_prep');
        const lastPrepWeek = prepBlock ? prepBlock.weekOffset + prepBlock.weeks - 1 : null;
        if (lastPrepWeek != null) {
          const pk = profilePeakDefaults();
          const category = normalizeContestCategory(builderCategory || pk.category, pk.sex);
          const comp = (bbMacro?.competitions ?? []).find((c) => c.id === block.competitionId);
          const showDate = comp?.date ?? isoAddDays(isoToday(), Math.max(0, lastPrepWeek - 1) * 7);
          // База — конфиг из профиля (goals.bbPeakConfig): стратегии, специализация,
          // соревнования и главный старт переиспользуются единой системой.
          const goals = (getProfile()?.settings as any)?.goals;
          const storedCfg = goals?.bbPeakConfig ? deserializeBBPrepConfig(goals.bbPeakConfig) : null;
          const prepCfg: BBContestPrepConfig = {
            ...(storedCfg ?? {}),
            sex: pk.sex,
            category,
            weightKg: Math.max(40, Math.min(200, pk.weight)),
            experienceLevel: storedCfg?.experienceLevel ?? 'intermediate',
            enhanced: storedCfg?.enhanced ?? false,
            prepCount: storedCfg?.prepCount ?? 0,
            showDate,
            weeksOut: Math.min(storedCfg?.weeksOut ?? 3, prepBlock?.weeks ?? 3),
            trainingProtocol: storedCfg?.trainingProtocol ?? 'bb',
            carbLoadStrategy: storedCfg?.carbLoadStrategy ?? 'moderate',
            waterStrategy: storedCfg?.waterStrategy ?? 'minimal',
            sodiumStrategy: storedCfg?.sodiumStrategy ?? 'constant',
          };
          plan = applyPeakWeekOverlayToBBPlan(plan, prepCfg, { weekNumber: lastPrepWeek });
        }
      }
      const phasesLabel = phaseBlocks.map((b) => `${BB_PHASE_LABEL_RU[b.phase]} ${b.weeks}н`).join(' → ');
      setBuilderPlan({
        plan,
        total,
        label: `${pattern.name} · ${phasesLabel}${builderPeakWeek && phaseBlocks.some((b) => b.phase === 'contest_prep') ? ' · 🎭 пик-неделя' : ''}`,
      });
      setBuilderMsg(null);
    } catch (error) {
      setBuilderMsg(`Ошибка сборки: ${(error as Error).message}`);
    }
  };
  const sendCycleToManual = () => {
    if (!builderPlan) return;
    try {
      const prog = createFromBuild(builderPlan.plan, {
        goal: 'hypertrophy',
        level: effLevel,
        title: 'Сборка цикла ББ: ' + builderPlan.label,
      });
      applyToPlanner({ kind: 'program', label: builderPlan.label, data: { program: prog } });
      setBuilderMsg('✅ Передано в ручной конструктор — подтвердите в баннере «Калькулятор рекомендует».');
      setBuilderForBlock(-1);
    } catch (error) {
      setBuilderMsg(`Ошибка передачи: ${(error as Error).message}`);
    }
  };
  const sendCycleToBbAuto = () => {
    if (!builderPlan) return;
    try {
      localStorage.setItem(
        'he_bb_plan_saved',
        JSON.stringify({ plan: builderPlan.plan, date: new Date().toISOString() }),
      );
      window.dispatchEvent(new CustomEvent('he-bb-plan-saved'));
      setBuilderMsg('🚀 План передан в ББ-авто — откройте шаг «План».');
    } catch {
      setBuilderMsg('Не удалось сохранить план в ББ-авто.');
    }
  };

  // ── 🧩 Сборка года по конструкторам: каждый блок — своим конструктором ──
  const currentMacroSource = () => (isBB ? bbMacro : macro);
  // Авто-синхронизация состояния блоков с текущей макро-разметкой (без сборки):
  // правка макро сразу подсвечивает «устаревшие» блоки, результат не теряется.
  useEffect(() => {
    const src = currentMacroSource();
    if (!src) return;
    try {
      const existing = loadAnnualTrainingPlan();
      const plan = existing ? syncAnnualPlan(existing, src) : annualPlanFromMacro(src);
      // Сохраняем сразу: подписчики he-annual-training-plan-updated (питание и др.)
      // и повторные сессии видят актуальную разметку, а не только память.
      setAnnualPlan(saveAnnualTrainingPlan(plan));
    } catch {
      /* ignore */
    }
  }, [macro, bbMacro, isBB]);
  // Живое обновление: ручной конструктор вернул блок (completeAnnualBlockImport)
  // или другой экран изменил план → перечитать хранилище.
  useEffect(() => {
    const onUpdated = () => {
      const fresh = loadAnnualTrainingPlan();
      if (fresh) setAnnualPlan(fresh);
    };
    // P0-1: quota при сохранении (план слишком большой) — явный флеш вместо тихой потери.
    const onQuota = (e: Event) => {
      const bytes = (e as CustomEvent<{ bytes?: number }>).detail?.bytes ?? 0;
      const mb = (bytes / 1024 / 1024).toFixed(1);
      setAnnualStatusNote(
        `⚠ План не сохранён — превышен лимит хранилища (~5 МБ, сейчас ${mb} МБ). Уменьшите год или соберите блоки по отдельности.`,
      );
    };
    window.addEventListener('he-annual-training-plan-updated', onUpdated);
    window.addEventListener('he-annual-plan-quota-error', onQuota);
    return () => {
      window.removeEventListener('he-annual-training-plan-updated', onUpdated);
      window.removeEventListener('he-annual-plan-quota-error', onQuota);
    };
  }, []);

  /** Пик-неделя по умолчанию для BB-блока: профиль (вес/пол/категория) +
   *  сохранённый bbPeakConfig; дата шоу из соревнования блока или оценка. */
  const defaultPrepConfigForBlock = (
    startWeek: number,
    weeks: number,
    competitionId?: string,
  ): Record<string, unknown> => {
    const pk = profilePeakDefaults();
    const category = normalizeContestCategory(pk.category, pk.sex);
    const src = currentMacroSource();
    const comp = (src?.competitions ?? []).find((c) => c.id === competitionId);
    const lastWeek = startWeek + weeks - 1;
    const showDate = comp?.date ?? isoAddDays(isoToday(), Math.max(0, lastWeek - 1) * 7);
    const goals = (getProfile()?.settings as any)?.goals;
    const storedCfg = goals?.bbPeakConfig ? deserializeBBPrepConfig(goals.bbPeakConfig) : null;
    return {
      sex: pk.sex,
      category,
      weightKg: Math.max(40, Math.min(200, pk.weight)),
      experienceLevel: storedCfg?.experienceLevel ?? 'intermediate',
      enhanced: storedCfg?.enhanced ?? false,
      prepCount: storedCfg?.prepCount ?? 0,
      showDate,
      weeksOut: Math.min(storedCfg?.weeksOut ?? 3, Math.max(1, weeks)),
      trainingProtocol: storedCfg?.trainingProtocol ?? 'bb',
      carbLoadStrategy: storedCfg?.carbLoadStrategy ?? 'moderate',
      waterStrategy: storedCfg?.waterStrategy ?? 'minimal',
      sodiumStrategy: storedCfg?.sodiumStrategy ?? 'constant',
    };
  };

  /** Перед сборкой: BB-блокам с включённым пиком без явного конфига подставить
   *  дефолтный из профиля (единая система bb-contest-prep). */
  const withDefaultPeakConfigs = (plan: AnnualTrainingPlan): AnnualTrainingPlan => ({
    ...plan,
    blocks: plan.blocks.map((b) => {
      if (b.ref.kind === 'BB' && b.config.peakWeek && !b.config.peakConfig) {
        return {
          ...b,
          config: {
            ...b.config,
            peakConfig: defaultPrepConfigForBlock(b.ref.startWeek, b.ref.weeks, b.ref.competitionId),
          },
        };
      }
      return b;
    }),
  });

  const applyAnnualConfig = (blockKey: string, patch: Partial<AnnualBlockConfig>) => {
    const plan = annualPlan;
    if (!plan) {
      setAnnualStatusNote('⚠ Сначала постройте макроцикл');
      return;
    }
    const next = saveAnnualTrainingPlan(setAnnualBlockConfig(plan, blockKey, patch));
    setAnnualPlan(next);
    setAnnualStatusNote('⚙️ Настройки блока сохранены — блок помечен устаревшим: пересоберите («⚙️ Собрать блок»)');
  };

  /** Массово: дисциплина всем ARM-блокам года (не-ARM не трогаем). */
  const applyArmDisciplineAll = (discipline: 'armwrestling' | 'armlifting' | 'hybrid') => {
    const plan = annualPlan;
    if (!plan) {
      setAnnualStatusNote('⚠ Сначала постройте макроцикл');
      return;
    }
    const armBlocks = plan.blocks.filter((b) => b.ref.kind === 'ARM');
    if (!armBlocks.length) {
      setAnnualStatusNote('⚠ В плане года нет ARM-блоков');
      return;
    }
    let next = plan;
    for (const block of armBlocks) next = setAnnualBlockConfig(next, block.ref.blockKey, { discipline });
    next = saveAnnualTrainingPlan(next);
    setAnnualPlan(next);
    setAnnualStatusNote(
      `💪 Дисциплина всех ARM: ${ARM_DISCIPLINE_ALL_LABELS[discipline]} — обновлено блоков: ${armBlocks.length} (не-ARM не тронуты). Пересоберите ARM-блоки.`,
    );
  };

  const applyAnnualKind = (blockKey: string, kind: AnnualBlockKind) => {
    const plan = annualPlan;
    if (!plan) {
      setAnnualStatusNote('⚠ Сначала постройте макроцикл');
      return;
    }
    const next = saveAnnualTrainingPlan(setAnnualBlockKind(plan, blockKey, kind));
    setAnnualPlan(next);
    setAnnualStatusNote(
      `⚙️ Конструктор блока изменён на ${kind === 'PL' ? 'ПЛ' : kind === 'BB' ? 'ББ' : kind === 'ARM' ? '💪 Арм' : 'ручной'} — пересоберите блок`,
    );
  };

  // ➕ Кросс-направление: смена конструктора + конфиг атомарно (иначе повторный
  // saveAnnualTrainingPlan из замыкания затрёт предыдущую правку).
  const applyAnnualCross = (blockKey: string, kind: AnnualBlockKind, patch: Partial<AnnualBlockConfig>) => {
    const plan = annualPlan;
    if (!plan) {
      setAnnualStatusNote('⚠ Сначала постройте макроцикл');
      return;
    }
    let next = setAnnualBlockKind(plan, blockKey, kind);
    next = setAnnualBlockConfig(next, blockKey, patch);
    next = saveAnnualTrainingPlan(next);
    setAnnualPlan(next);
    setAnnualStatusNote(
      `➕ Блок переключён на ${kind === 'PL' ? 'ПЛ (СРЦ-цикл)' : 'ББ (масса/сушка)'} и помечен устаревшим — «⚙️ Собрать блок»`,
    );
  };

  // 📥 Импорт сохранённого плана ББ-авто (he_bb_plan_saved) в выбранный блок.
  const importBbSavedIntoBlock = (blockKey: string) => {
    try {
      const raw = localStorage.getItem('he_bb_plan_saved');
      if (!raw) {
        setAnnualStatusNote('⚠ Нет сохранённого плана ББ-авто — соберите его в ББ-авто (шаг «План»), затем повторите');
        return;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.plan) {
        setAnnualStatusNote('⚠ Сохранённый план ББ-авто пуст');
        return;
      }
      const plan = annualPlan;
      if (!plan) {
        setAnnualStatusNote('⚠ Сначала постройте макроцикл');
        return;
      }
      const prog = createFromBuild(parsed.plan, {
        title: `Импорт ББ-авто в блок`,
        goal: 'hypertrophy',
        level: effLevel,
      });
      const next = saveAnnualTrainingPlan(importProgramIntoAnnualBlock(plan, blockKey, prog));
      setAnnualPlan(next);
      setAnnualStatusNote('📥 План из ББ-авто импортирован в блок — статус «собран»');
    } catch (e) {
      setAnnualStatusNote(`⚠ Импорт из ББ-авто: ${(e as Error).message}`);
    }
  };

  // 🖨 Печать сводки годового плана по блокам (APK: .html в Documents + Share, web: окно печати).
  const printAnnualPlan = async () => {
    const plan = annualPlan;
    if (!plan) {
      setAnnualStatusNote('⚠ Сначала постройте макроцикл');
      return;
    }
    // ❤️ Кардио-сводка года (Этап 4): если кардио-циклы собраны по блокам (he_annual_cardio_cycles).
    const specs = annualCardioSpecs(plan);
    const cardioMap = loadAnnualCardioCycles();
    const lib = loadCardioCycles();
    const cycles: Record<string, ReturnType<typeof loadCardioCycles>[number]> = {};
    for (const s of specs) {
      const cid = cardioMap[s.blockKey];
      const c = cid ? lib.find((x) => x.id === cid) : undefined;
      if (c) cycles[s.blockKey] = c;
    }
    const cardioText = annualCardioText(specs, cycles);
    const html = buildAnnualPrintHtml(plan, undefined, cardioText);
    try {
      const outcome = await printHtmlApk(html, `macrocycle-year-${localIsoDate()}.html`);
      setAnnualStatusNote(shareOutcomeLabel(outcome));
    } catch {
      setAnnualStatusNote('⚠ Не удалось напечатать сводку года');
    }
  };

  // 📸 Снапшоты сборки года: сохранить/сравнить/восстановить.
  const [scenarioList, setScenarioList] = useState<AnnualScenario[]>(loadAnnualScenarios);
  const [scenarioNote, setScenarioNote] = useState<string | null>(null);
  // п.19: полный список диффов сравнения сценариев (по блокам + поля конфига).
  const [scenarioCompare, setScenarioCompare] = useState<{ label: string; diffs: AnnualScenarioDiff[] } | null>(null);
  const snapshotAnnual = () => {
    const plan = annualPlan;
    if (!plan) {
      setAnnualStatusNote('⚠ Сначала постройте макроцикл');
      return;
    }
    setScenarioList(saveAnnualScenario(plan, `Снапшот ${plan.status} · ${plan.totalWeeks} нед`));
    setScenarioNote(
      `📸 Снапшот сохранён (${ruCount(plan.blocks.filter((b) => b.status === 'built').length, RU_BLOCKS)} собрано)`,
    );
  };
  const compareScenario = (id: string) => {
    const current = annualPlan;
    const other = loadAnnualScenarios().find((s) => s.id === id);
    if (!current || !other) {
      setScenarioNote('⚠ Снапшот не найден');
      return;
    }
    const { summary, diffs } = compareAnnualScenarios({ id, label: '', ts: 0, plan: current }, other);
    setScenarioCompare({ label: other.label, diffs });
    const first = diffs[0];
    setScenarioNote(
      `⇄ ${other.label}: ${summary}${first ? ` · нед ${first.startWeek}: ${first.kindA ?? '—'}→${first.kindB ?? '—'} ${first.statusA ?? '—'}→${first.statusB ?? '—'}` : ''}`,
    );
  };
  const restoreScenario = (id: string) => {
    const restored = restoreAnnualScenario(id);
    if (!restored) {
      setScenarioNote('⚠ Снапшот не найден');
      return;
    }
    // Ресинхронизация с текущей макро-разметкой (снапшот мог ссылаться на старую).
    const src = currentMacroSource();
    const plan = src ? syncAnnualPlan(restored, src) : restored;
    saveAnnualTrainingPlan(plan);
    setAnnualPlan(plan);
    setScenarioNote(
      `📥 Снапшот восстановлен — ${ruAdjCount(plan.blocks.filter((b) => b.status === 'built').length, RU_ADJ_BUILT, RU_BLOCKS)}, статус ${plan.status}`,
    );
  };
  const dropScenario = (id: string) => setScenarioList(removeAnnualScenario(id));

  // ⧉ Копирование настроек блока из другого блока.
  const copyBlockFrom = (sourceKey: string) => {
    const plan = annualPlan;
    if (!plan || selectedBlockIdx < 0 || selectedBlockIdx >= plan.blocks.length) return;
    const targetKey = plan.blocks[selectedBlockIdx].ref.blockKey;
    if (sourceKey === targetKey) return;
    const next = saveAnnualTrainingPlan(cloneBlockConfigFrom(plan, targetKey, sourceKey));
    setAnnualPlan(next);
    setAnnualStatusNote(
      `⧉ Настройки скопированы в блок «${next.blocks[selectedBlockIdx].ref.description ?? next.blocks[selectedBlockIdx].ref.phase}» — пересоберите`,
    );
  };

  const runAnnualBuild = (mode: 'all' | 'stale' | 'block' | 'export' | 'editor') => {
    const src = currentMacroSource();
    if (!src) {
      setAnnualStatusNote('⚠ Сначала постройте макроцикл');
      return;
    }
    try {
      if (mode === 'editor') {
        const plan = annualPlan;
        if (!plan || selectedBlockIdx < 0 || selectedBlockIdx >= plan.blocks.length) {
          setAnnualStatusNote('⚠ Выберите собранный блок (клик по строке в списке)');
          return;
        }
        const block = plan.blocks[selectedBlockIdx];
        if (block.status !== 'built' || !block.result) {
          setAnnualStatusNote('⚠ Блок не собран — сначала «⚙️ Собрать блок»');
          return;
        }
        const program = annualProgramFromBlock(block);
        if (!program) {
          setAnnualStatusNote('⚠ В блоке нет сохранённой программы — пересоберите его');
          return;
        }
        applyToPlanner({
          kind: 'annual_block',
          label: `Блок года: ${block.ref.description ?? block.ref.phase} (${block.ref.kind})`,
          data: { blockKey: block.ref.blockKey, program },
        });
        setAnnualStatusNote('✍ Блок открыт в ручном конструкторе — сохраните программу, изменения вернутся в блок');
        return;
      }
      if (mode === 'export') {
        const plan = loadAnnualTrainingPlan();
        if (!plan || !plan.blocks.some((b) => b.status === 'built' && b.result)) {
          setAnnualStatusNote('⚠ Сначала соберите хотя бы один блок («📦 Собрать весь год» или «⚙️ Собрать блок»)');
          return;
        }
        const prog = composeAnnualProgram(plan);
        if (!prog) {
          setAnnualStatusNote('⚠ Не удалось собрать программу года');
          return;
        }
        applyToPlanner({ kind: 'program', label: prog.meta.title, data: { program: prog } });
        // P1-1: несобранные блоки заполнены пустыми неделями — честно сообщаем.
        const missing = plan.blocks
          .filter((b) => b.status !== 'built')
          .map(
            (b) =>
              `«${b.ref.description ?? b.ref.phase}» (нед ${b.ref.startWeek}–${b.ref.startWeek + b.ref.weeks - 1})`,
          );
        const note = missing.length
          ? `✅ «${prog.meta.title}» передана в ручной конструктор · ⚠ блоки ${missing.join(', ')} не собраны — их недели пустые`
          : `✅ «${prog.meta.title}» передана в ручной конструктор — подтвердите в баннере «Калькулятор рекомендует»`;
        setAnnualStatusNote(note);
        return;
      }
      let plan = withDefaultPeakConfigs(loadAnnualTrainingPlan() ?? annualPlanFromMacro(src));
      if (mode === 'block') {
        plan = syncAnnualPlan(plan, src);
        if (selectedBlockIdx < 0 || selectedBlockIdx >= plan.blocks.length) {
          setAnnualStatusNote('⚠ Выберите блок на таймлайне (клик по карточке блока)');
          return;
        }
        // ARM: профиль/дисциплина — через opts сборки (config блока не мутируем,
        // иначе configHash меняется и собранные блоки становятся stale).
        const target = plan.blocks[selectedBlockIdx];
        const next = buildAnnualBlock(target, plan, src, {
          daysPerWeek: 4,
          level: effLevel,
          strictCycleConsent: true,
          ...armBuildOpts(plan, target.ref.blockKey),
        });
        const blocks = plan.blocks.map((b, i) => (i === selectedBlockIdx ? next : b));
        plan = saveAnnualTrainingPlan({
          ...plan,
          blocks,
          status: planStatusFromBlocks(blocks),
          updatedAt: new Date().toISOString(),
        });
        setAnnualPlan(plan);
        if (next.status === 'built') {
          const warn = next.result?.warnings?.length ? ` · ⚠ ${next.result.warnings[0]}` : '';
          setAnnualStatusNote(`✅ Блок «${next.ref.description ?? next.ref.phase}» собран (${next.ref.kind}${warn})`);
        } else {
          setAnnualStatusNote(`⚠ Блок не собран: ${next.error ?? 'неизвестная ошибка'}`);
        }
        return;
      }
      // п.21: «Собрать stale» — пересборка только устаревших/несобранных/ошибочных,
      // готовые built не пересобираются (дефолтное поведение buildAnnualPlan).
      const staleBefore = mode === 'stale' ? plan.blocks.filter((b) => b.status === 'stale').length : 0;
      const unbuiltBefore =
        mode === 'stale' ? plan.blocks.filter((b) => b.status === 'unbuilt' || b.status === 'error').length : 0;
      // ARM-блокам года — профиль/дисциплина через opts сборки (не в config:
      // иначе configHash меняется и блоки stale; fallback в движке — на его стороне).
      const outcome = buildAnnualPlan(plan, src, {
        daysPerWeek: 4,
        level: effLevel,
        strictCycleConsent: true,
        ...armBuildOpts(plan),
      });
      plan = saveAnnualTrainingPlan(outcome.plan);
      setAnnualPlan(plan);
      const parts = [`собрано +${outcome.built}`];
      if (outcome.skipped) parts.push(`готовых пропущено ${outcome.skipped}`);
      if (outcome.failed) parts.push(`ошибок ${outcome.failed}`);
      setAnnualStatusNote(
        mode === 'stale'
          ? `📦 Stale-блоки пересобраны: ${parts.join(' · ')}${staleBefore || unbuiltBefore ? ` (устарело ${staleBefore} · не собрано ${unbuiltBefore})` : ''}`
          : `📦 Годовой план: ${parts.join(' · ')}${outcome.failed ? ` (первая: ${outcome.errors[0]?.message})` : ''}`,
      );
    } catch (e) {
      setAnnualStatusNote(`⚠ Сборка года: ${(e as Error).message}`);
    }
  };

  /** Показать честный исход выдачи файла/текста (shareOutcomeLabel). */
  const flashMacroIo = (note: string) => {
    setMacroIoNote(note);
    window.setTimeout(() => setMacroIoNote(null), 2500);
  };

  // 📋 Копировать текстовую сводку макроцикла (copyOrShareText: native Share, web clipboard/fallback).
  const copyMacroSummary = async () => {
    const src = isBB ? bbMacro : macro;
    if (!src) return;
    const lines = buildMacroSummary(src);
    // п.20: кардио-сводка года в «📋 Сводка» (если кардио-циклы собраны по блокам).
    try {
      const plan = loadAnnualTrainingPlan();
      if (plan) {
        const specs = annualCardioSpecs(plan);
        const cardioMap = loadAnnualCardioCycles();
        const lib = loadCardioCycles();
        const cycles: Record<string, ReturnType<typeof loadCardioCycles>[number]> = {};
        for (const s of specs) {
          const cid = cardioMap[s.blockKey];
          const c = cid ? lib.find((x) => x.id === cid) : undefined;
          if (c) cycles[s.blockKey] = c;
        }
        const cardioText = annualCardioText(specs, cycles);
        if (cardioText.length > 0) {
          lines.push('', '❤️ Кардио-сводка года:', ...cardioText);
        }
      }
    } catch {
      /* ignore */
    }
    const text = lines.join('\n');
    try {
      const outcome = await copyOrShareText(text, 'Макроцикл');
      if (outcome === 'copied' || outcome === 'shared') {
        setCopyFlash(outcome);
        window.setTimeout(() => setCopyFlash(null), 2000);
      } else {
        setCopyFlash(null);
      }
      flashMacroIo(shareOutcomeLabel(outcome));
    } catch {
      setCopyFlash(null);
      flashMacroIo('⚠ Не удалось скопировать сводку');
    }
  };

  // 🖨 Печать макроцикла (APK: .html в Documents + Share, web: окно печати).
  const printMacro = async () => {
    const src = isBB ? bbMacro : macro;
    if (!src) return;
    try {
      const outcome = await printHtmlApk(buildMacroPrintHtml(src), `macrocycle-${localIsoDate()}.html`);
      flashMacroIo(shareOutcomeLabel(outcome));
    } catch {
      flashMacroIo('⚠ Не удалось напечатать макроцикл');
    }
  };

  // 📅 Экспорт макроцикла в календарь (.ics): native — Documents + Share, web — скачивание.
  const downloadIcs = async () => {
    const src = isBB ? bbMacro : macro;
    if (!src) return;
    try {
      const outcome = await saveTextFileApk('macrocycle.ics', buildMacroIcs(src), 'text/calendar;charset=utf-8');
      flashMacroIo(shareOutcomeLabel(outcome));
    } catch {
      flashMacroIo('⚠ Не удалось сохранить календарь (.ics)');
    }
  };

  // 📦 «Весь год в программу»: autodraftBBPlan (≤16 нед) → цикл недель до totalWeeks
  // → applyMacrocycleToBBPlan (объём/RIR по фазам макроцикла).
  const buildWholeYearPlan = async (): Promise<{ plan: BBPlan; total: number; label: string } | null> => {
    if (!bbMacro) return null;
    const total = bbMacro.totalWeeks;
    const pattern = SPLIT_PATTERNS.find((p) => p.id === builderSplit) ?? SPLIT_PATTERNS[0];
    const draft = await autodraftBBPlanAsync({
      level: effLevel,
      goal: 'hypertrophy',
      daysPerWeek: pattern.sessionsPerRotation,
      weeks: Math.min(total, 16),
      splitPattern: pattern.id,
      equipment: [],
      weakPoints: [],
      sex: profilePeakDefaults().sex,
      trainingFocus: bbMacro.trainingFocus ?? 'hypertrophy',
    });
    const weeks = Array.from({ length: total }, (_, i) => ({ ...draft.weeks[i % draft.weeks.length], week: i + 1 }));
    const plan = applyMacrocycleToBBPlan({ ...draft, weeks }, bbMacro);
    return { plan, total, label: `Весь год: ${pattern.name} · ${total} нед` };
  };
  const sendWholeYearToManual = async () => {
    try {
      const built = await buildWholeYearPlan();
      if (!built) return;
      const prog = createFromBuild(built.plan, {
        goal: 'hypertrophy',
        level: effLevel,
        title: 'Годовой план ББ: ' + built.label,
      });
      applyToPlanner({ kind: 'program', label: built.label, data: { program: prog } });
      setYearNote('✅ Год отправлен в ручной конструктор — подтвердите в баннере «Калькулятор рекомендует».');
    } catch (error) {
      setYearNote(`Ошибка сборки года: ${(error as Error).message}`);
    }
  };
  const sendWholeYearToBbAuto = async () => {
    try {
      const built = await buildWholeYearPlan();
      if (!built) return;
      localStorage.setItem('he_bb_plan_saved', JSON.stringify({ plan: built.plan, date: new Date().toISOString() }));
      window.dispatchEvent(new CustomEvent('he-bb-plan-saved'));
      setYearNote('🚀 Год передан в ББ-авто — откройте шаг «План».');
    } catch (error) {
      setYearNote(`Ошибка передачи года: ${(error as Error).message}`);
    }
  };

  const activeBlock = useMemo(() => {
    const src = isBB ? bbMacro : macro;
    if (!src) return null;
    if (selectedBlockIdx >= 0) return src.blocks[selectedBlockIdx] ?? null;
    return null;
  }, [macro, bbMacro, selectedBlockIdx, isBB]);

  return (
    <div className="macrocycle-panel ath-scope">
      {/* Параметры */}
      <div
        style={{
          ...cardStyle,
          borderColor: isHighContrast
            ? 'var(--border-strong, rgba(255,255,255,0.16))'
            : 'var(--border-subtle, rgba(255,255,255,0.08))',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={H}>🗓 Годовое планирование {isBB ? 'ББ' : 'ПЛ'}</div>
          <button
            type="button"
            onClick={() => setShowUiPrefs((value) => !value)}
            style={{ ...BTN_GHOST, minHeight: 44, padding: '5px 8px', fontSize: 10 }}
            aria-expanded={showUiPrefs}
          >
            ⚙ Вид
          </button>
        </div>
        {showUiPrefs && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: 6,
              marginBottom: 8,
              padding: 8,
              borderRadius: 8,
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <PopupSelect
              label="Плотность"
              value={uiPrefs.density}
              hint="Плотность карточек и отступов годового плана"
              options={[
                { id: 'comfortable', label: 'Комфортная' },
                { id: 'compact', label: 'Компактная' },
              ]}
              onChange={(v) =>
                setUiPrefs((prev) => ({ ...prev, density: v === 'compact' ? 'compact' : 'comfortable' }))
              }
            />
            <PopupSelect
              label="Контраст"
              value={uiPrefs.contrast}
              hint="Контраст границ карточек годового плана"
              options={[
                { id: 'normal', label: 'Обычный' },
                { id: 'high', label: 'Высокий' },
              ]}
              onChange={(v) => setUiPrefs((prev) => ({ ...prev, contrast: v === 'high' ? 'high' : 'normal' }))}
            />
            <button
              type="button"
              role="switch"
              aria-checked={uiPrefs.showIcons}
              aria-label="Иконки фаз"
              onClick={() => setUiPrefs((prev) => ({ ...prev, showIcons: !prev.showIcons }))}
              style={{
                ...BTN_GHOST,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                width: '100%',
                minHeight: 44,
                minWidth: 44,
                padding: '10px 12px',
                fontSize: 11,
                fontWeight: 700,
                borderColor: uiPrefs.showIcons
                  ? 'var(--accent-line, rgba(0,230,138,0.45))'
                  : 'var(--border-strong, rgba(255,255,255,0.16))',
                color: uiPrefs.showIcons ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
              }}
            >
              <span>Иконки фаз</span>
              <span aria-hidden="true">{uiPrefs.showIcons ? '✓' : '○'}</span>
            </button>
          </div>
        )}
        <div style={{ ...SMALL, marginBottom: 8 }}>
          {isBB
            ? 'Последовательность фаз ББ: гипертрофия → сила → contest prep → переход. Клик по блоку → применить макроцикл.'
            : 'Последовательность фаз ПЛ: выносливость → силовой → выход на пик → соревнования → переход. Клик по блоку → применить цикл.'}
        </div>
        <div className="macrocycle-control-cards">
          <button
            type="button"
            className="macrocycle-control-card"
            onClick={(event) => openControlPopup('level', event.currentTarget)}
          >
            <span>🎓 Уровень спортсмена</span>
            <strong>{levelLabel}</strong>
            <small>Изменить</small>
          </button>
          <button
            type="button"
            className="macrocycle-control-card"
            onClick={(event) => openControlPopup('goal', event.currentTarget)}
          >
            <span>🎯 Направление</span>
            <strong>{goalLabel}</strong>
            <small>Изменить</small>
          </button>
          <button
            type="button"
            className="macrocycle-control-card"
            onClick={(event) => openControlPopup('duration', event.currentTarget)}
          >
            <span>🗓 Горизонт</span>
            <strong>{ruCount(totalWeeks, RU_WEEKS)}</strong>
            <small>Ввести значение</small>
          </button>
          {isBB && (
            <button
              type="button"
              className="macrocycle-control-card"
              onClick={(event) => openControlPopup('focus', event.currentTarget)}
            >
              <span>💪 Фокус ББ</span>
              <strong>{focusLabel}</strong>
              <small>Изменить</small>
            </button>
          )}
        </div>
        {activePopup && (
          <div
            ref={popupRef}
            className="macrocycle-control-popup"
            role="dialog"
            aria-modal="true"
            aria-labelledby={CONTROL_POPUP_TITLE_ID}
            tabIndex={-1}
          >
            <div className="macrocycle-control-popup__header">
              <strong id={CONTROL_POPUP_TITLE_ID}>
                {activePopup === 'level'
                  ? '🎓 Уровень спортсмена'
                  : activePopup === 'goal'
                    ? '🎯 Направление'
                    : activePopup === 'duration'
                      ? '🗓 Горизонт планирования'
                      : '💪 Фокус ББ'}
              </strong>
              <button type="button" aria-label="Закрыть" onClick={() => setActivePopup(null)}>
                ✕
              </button>
            </div>
            {activePopup === 'level' && (
              <div className="macrocycle-popup-options">
                {levelOptions.map((option) => (
                  <button
                    type="button"
                    key={option}
                    className={option === effLevel ? 'is-active' : ''}
                    onClick={() => {
                      onLevelChange?.(option);
                      setLocalLevel(option);
                      setActivePopup(null);
                    }}
                  >
                    {macroLevelRu(option)}
                  </button>
                ))}
              </div>
            )}
            {activePopup === 'goal' && (
              <div className="macrocycle-popup-options">
                {(['powerlifting', 'bodybuilding', 'general'] as const).map((option) => (
                  <button
                    type="button"
                    key={option}
                    className={option === effGoal ? 'is-active' : ''}
                    onClick={() => {
                      const v = option;
                      if (onGoalChange) onGoalChange(v);
                      else setLocalGoal(v);
                      // Сбросить cycleId/cycleIds в соревнованиях, не подходящих под новое направление.
                      const newWantStrength = v === 'powerlifting';
                      const newWantBB = v === 'bodybuilding';
                      const dropBad = (cid?: string): string | undefined => {
                        if (!cid) return undefined;
                        const cyc = getCycleById(cid);
                        if (!cyc) return undefined;
                        const nd = normalizeCycleDirection(cyc.meta.direction);
                        if (newWantStrength && nd !== 'strength') return undefined;
                        if (newWantBB && nd !== 'bodybuilding') return undefined;
                        return cid;
                      };
                      setCompetitions((prev) =>
                        prev.map((comp) => {
                          const cleanCycleIds = comp.cycleIds
                            ? comp.cycleIds.map(dropBad).filter((x): x is string => Boolean(x))
                            : undefined;
                          const cleanCycleId =
                            cleanCycleIds && cleanCycleIds.length > 0 ? cleanCycleIds[0] : dropBad(comp.cycleId);
                          return {
                            ...comp,
                            cycleId: cleanCycleId,
                            cycleIds: cleanCycleIds && cleanCycleIds.length > 0 ? cleanCycleIds : undefined,
                          };
                        }),
                      );
                      setActivePopup(null);
                    }}
                  >
                    {option === 'powerlifting' ? 'Пауэрлифтинг' : option === 'bodybuilding' ? 'Бодибилдинг' : 'Общее'}
                  </button>
                ))}
              </div>
            )}
            {activePopup === 'duration' && (
              <label className="macrocycle-popup-input">
                Недель (12–104)
                <input
                  type="number"
                  min={12}
                  max={104}
                  value={totalWeeks}
                  style={{ minHeight: 48 }}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    if (Number.isFinite(value)) setTotalWeeks(Math.max(12, Math.min(104, Math.round(value))));
                  }}
                />
                <button type="button" onClick={() => setActivePopup(null)}>
                  Готово
                </button>
              </label>
            )}
            {activePopup === 'focus' && (
              <div className="macrocycle-popup-options">
                {(['hypertrophy', 'strength', 'endurance'] as BBTrainingFocus[]).map((option) => (
                  <button
                    type="button"
                    key={option}
                    className={option === trainingFocus ? 'is-active' : ''}
                    onClick={() => {
                      setTrainingFocus(option);
                      setActivePopup(null);
                    }}
                  >
                    {option === 'hypertrophy'
                      ? 'Гипертрофия'
                      : option === 'strength'
                        ? 'Сила'
                        : 'Выносливость / детализация'}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Менеджер соревнований (несколько) */}
        <div
          style={{
            marginTop: 10,
            padding: 10,
            borderRadius: 8,
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
              🏁 Соревнования ({competitions.length})
            </span>
            <button
              onClick={() => {
                const newId = 'comp_' + Date.now().toString(36);
                const usedWeeks = new Set(competitions.map((competition) => competition.week));
                const lastCompetitionWeek = competitions.reduce(
                  (latest, competition) => Math.max(latest, competition.week),
                  compWeek,
                );
                const preferredWeek = Math.min(totalWeeks, lastCompetitionWeek + 8);
                const week =
                  Array.from({ length: totalWeeks }, (_, index) => index + 1).find(
                    (candidate) => candidate >= preferredWeek && !usedWeeks.has(candidate),
                  ) ??
                  Array.from({ length: totalWeeks }, (_, index) => index + 1).find(
                    (candidate) => !usedWeeks.has(candidate),
                  );
                const newComp: CompetitionEvent = {
                  id: newId,
                  name: 'Соревнование ' + (competitions.length + 1),
                  week: week ?? 1,
                  priority: competitions.length === 0 ? 'A' : 'B',
                };
                setCompetitions([...competitions, newComp]);
              }}
              style={{ ...BTN_GHOST, padding: '4px 10px', fontSize: 10, minHeight: 44 }}
            >
              + Добавить
            </button>
          </div>
          <div style={{ fontSize: 10, color: SMALL.color, marginBottom: 6 }}>
            {competitions.length === 0
              ? 'Одиночный режим: укажите неделю соревнований ниже. Для нескольких — добавьте события (A — главное, B — контрольное, C — тренировочное).'
              : 'A — главное (полный пик), B — контрольное (короткий пик), C — тренировочное (встроено в подготовку).'}
          </div>
          {competitions.length === 0 && (
            <div style={{ marginBottom: 6 }}>
              <PopupNumber
                label="Неделя главного соревнования"
                value={compWeek}
                min={1}
                max={totalWeeks}
                hint={`Неделя соревнований в макроцикле (1–${totalWeeks}). Пик подстраивается автоматически.`}
                onChange={(v) =>
                  setCompWeek(Number.isFinite(v) ? Math.max(1, Math.min(totalWeeks, Math.round(v))) : compWeek)
                }
              />
            </div>
          )}
          {competitions.map((c, i) => {
            // Фильтр циклов по направлению: powerlifting → strength, bodybuilding → bodybuilding, general → все.
            const wantStrength = effGoal === 'powerlifting';
            const wantBB = effGoal === 'bodybuilding';
            const filteredCycles = LMS_CYCLES.filter((cyc) => {
              const nd = normalizeCycleDirection(cyc.meta.direction);
              if (wantStrength) return nd === 'strength';
              if (wantBB) return nd === 'bodybuilding';
              return true; // general — все
            });
            const setComp = (patch: Partial<CompetitionEvent>) =>
              setCompetitions(competitions.map((cc, j) => (j === i ? { ...cc, ...patch } : cc)));
            // Список слотов циклов: cycleIds[] (новое) или [cycleId] (legacy); пусто → один слот «Авто».
            const slots: string[] =
              c.cycleIds && c.cycleIds.length > 0 ? [...c.cycleIds] : c.cycleId ? [c.cycleId] : [''];
            const setSlot = (k: number, val: string) =>
              setCompetitions(
                competitions.map((cc, j) => {
                  if (j !== i) return cc;
                  const cur =
                    cc.cycleIds && cc.cycleIds.length > 0 ? [...cc.cycleIds] : cc.cycleId ? [cc.cycleId] : [''];
                  cur[k] = val;
                  // Не выкидываем пустые слоты («Авто»): иначе после выбора цикла
                  // в одном слоте остальные строки схлопывались в одну.
                  const hasCycle = cur.some((x) => Boolean(x));
                  return {
                    ...cc,
                    cycleIds: hasCycle ? cur : undefined,
                    cycleId: cur.find((x) => Boolean(x)) ?? undefined,
                  };
                }),
              );
            const removeSlot = (k: number) =>
              setCompetitions(
                competitions.map((cc, j) => {
                  if (j !== i) return cc;
                  const cur = cc.cycleIds && cc.cycleIds.length > 0 ? [...cc.cycleIds] : cc.cycleId ? [cc.cycleId] : [];
                  cur.splice(k, 1);
                  const cleaned = cur.filter((x): x is string => Boolean(x));
                  return { ...cc, cycleIds: cleaned.length > 0 ? cleaned : undefined, cycleId: cleaned[0] };
                }),
              );
            const cycleOptions = [
              { id: '', label: 'Авто', desc: 'Авто-подбор цикла под фазу пика' },
              // Сначала циклы с совпадающим уровнем, затем остальные (по алфавиту).
              ...[...filteredCycles]
                .sort((a, b) => {
                  const am = a.meta.level === effLevel ? 0 : 1;
                  const bm = b.meta.level === effLevel ? 0 : 1;
                  return am - bm || a.meta.title.localeCompare(b.meta.title, 'ru');
                })
                .map((cyc) => ({
                  id: cyc.meta.id,
                  label: cyc.meta.title,
                  desc: `${cyc.meta.level} · ${cyc.meta.sessionsPerWeek} д/нед · ${cyc.meta.weeks} нед · период «${periodLabelRu(cyc.meta.period)}»`,
                })),
            ];
            const chosenCycles = slots.filter(Boolean).length || (c.cycleId ? 1 : 0);
            return (
              <div
                key={c.id}
                style={{
                  marginBottom: 8,
                  padding: 10,
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                {/* Название + неделя (попап) + дублировать + удалить */}
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
                  <input
                    aria-label={`Название соревнования ${c.name}`}
                    style={{ ...IN, flex: 1, padding: '4px 10px', fontSize: 12, minHeight: 48 }}
                    value={c.name}
                    placeholder="Название (например, «Первенство области»)"
                    onChange={(e) => setComp({ name: e.target.value })}
                  />
                  <div style={{ width: 104, flexShrink: 0 }}>
                    <PopupNumber
                      label="Неделя"
                      value={c.week}
                      min={1}
                      max={totalWeeks}
                      hint={`Неделя соревнования в макроцикле (1–${totalWeeks}). При вводе даты неделя пересчитается автоматически.`}
                      onChange={(v) =>
                        setComp({ week: Math.max(1, Math.min(totalWeeks, Math.round(v))), date: undefined })
                      }
                    />
                  </div>
                  <button
                    aria-label={`Дублировать соревнование ${c.name}`}
                    onClick={() => {
                      const used = new Set(competitions.map((x) => x.week));
                      let w = Math.min(totalWeeks, c.week + 8);
                      while (used.has(w) && w < totalWeeks) w += 1;
                      if (used.has(w))
                        w = Array.from({ length: totalWeeks }, (_, i) => i + 1).find((x) => !used.has(x)) ?? 1;
                      const dup: CompetitionEvent = {
                        ...c,
                        id: 'comp_' + Date.now().toString(36) + '_dup',
                        name: c.name + ' (копия)',
                        week: w,
                        date: undefined,
                        priority: c.priority === 'A' ? 'B' : c.priority,
                      };
                      setCompetitions([...competitions, dup]);
                    }}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text, #f8fafc)',
                      cursor: 'pointer',
                      fontSize: 14,
                      padding: 4,
                      minHeight: 44,
                      minWidth: 44,
                      flexShrink: 0,
                    }}
                    title="Дублировать соревнование"
                  >
                    ⧉
                  </button>
                  <button
                    aria-label={`Удалить соревнование ${c.name}`}
                    onClick={() => setCompetitions(competitions.filter((_, j) => j !== i))}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--danger, #ff4757)',
                      cursor: 'pointer',
                      fontSize: 14,
                      padding: 4,
                      minHeight: 44,
                      minWidth: 44,
                      flexShrink: 0,
                    }}
                    title="Удалить соревнование"
                  >
                    ✕
                  </button>
                </div>
                {/* Дата → авто-расчёт недели */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)', flexShrink: 0 }}>📅 Дата:</span>
                  <input
                    type="date"
                    aria-label={`Дата соревнования ${c.name}`}
                    value={c.date ?? ''}
                    style={{
                      ...IN,
                      flex: 1,
                      padding: '4px 8px',
                      fontSize: 11,
                      minHeight: 48,
                      color: c.date ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                    }}
                    onChange={(e) => {
                      const d = e.target.value;
                      if (!d) {
                        setComp({ date: undefined });
                        return;
                      }
                      setComp({
                        date: d,
                        week: Math.max(1, Math.min(totalWeeks, estimateCompetitionWeek(d, totalWeeks))),
                      });
                    }}
                  />
                  {c.date && (
                    <span style={{ fontSize: 10, color: 'var(--accent, #00e68a)', flexShrink: 0 }}>→ нед {c.week}</span>
                  )}
                </div>
                {/* ⏳ Обратный отсчёт до старта + дата недели */}
                <div
                  style={{
                    display: 'flex',
                    gap: 6,
                    alignItems: 'center',
                    marginBottom: 8,
                    fontSize: 10,
                    color: 'var(--text, #f8fafc)',
                  }}
                >
                  <span>
                    {(() => {
                      const left = weeksUntilWeek(c.week, currentWeekIdx);
                      if (left < 0) return '⏳ старт прошёл';
                      if (left === 0) return '⏳ эта неделя — старт!';
                      return `⏳ до старта: ${left} нед`;
                    })()}
                  </span>
                  <span>·</span>
                  <span>📅 {c.date ?? `~ ${formatMacroDate(macroWeekStartDate(c.week))}`}</span>
                </div>
                {/* Приоритет — сегментные чипы с цветами */}
                <div
                  role="radiogroup"
                  aria-label={`Приоритет соревнования ${c.name}`}
                  style={{ display: 'flex', gap: 4, marginBottom: 8 }}
                >
                  {(['A', 'B', 'C'] as const).map((p) => {
                    const v = COMPETITION_PRIORITY_VISUAL[p];
                    const active = c.priority === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={`Приоритет ${p} — ${v.label}`}
                        onClick={() => setComp({ priority: p })}
                        style={{
                          flex: 1,
                          minHeight: 44,
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          cursor: 'pointer',
                          fontWeight: 700,
                          fontSize: 11,
                          textAlign: 'center',
                          background: active
                            ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                            : 'var(--surface-subtle, rgba(255,255,255,0.045))',
                          border: active
                            ? `1px solid ${v.color}`
                            : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          color: active ? v.color : 'var(--text, #f8fafc)',
                        }}
                      >
                        {v.icon} {p} — {v.label}
                      </button>
                    );
                  })}
                </div>
                {/* Циклы на пик (только A и B): карточки-попапы */}
                {c.priority !== 'C' && (
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 4,
                      }}
                    >
                      <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>
                        🔗 Циклы на пик: {chosenCycles} выбр.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          // Добавить ещё один цикл (пустой = автоподбор).
                          // Неявная строка «Авто» становится явным слотом (''),
                          // иначе первый клик не давал видимого результата.
                          const current =
                            c.cycleIds && c.cycleIds.length > 0 ? [...c.cycleIds] : c.cycleId ? [c.cycleId] : [''];
                          setCompetitions(
                            competitions.map((cc, j) => (j === i ? { ...cc, cycleIds: [...current, ''] } : cc)),
                          );
                        }}
                        style={{ ...BTN_GHOST, padding: '4px 10px', fontSize: 10, minHeight: 44 }}
                        title="Добавить ещё один цикл на пик"
                      >
                        + Цикл
                      </button>
                    </div>
                    {slots.map((cid, k) => {
                      const sel = cid ? getCycleById(cid) : undefined;
                      const mismatch = sel && sel.meta.level !== effLevel;
                      return (
                        <div key={k} style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 4 }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <PopupSelect
                              label={`Цикл ${k + 1}${mismatch ? ' ⚠' : ''}`}
                              value={cid}
                              options={cycleOptions}
                              hint={
                                mismatch
                                  ? `Уровень выбранного цикла (${macroLevelRu(sel?.meta.level || '')}) не совпадает с уровнем ${macroLevelRu(effLevel)}.`
                                  : 'Цикл для под-фазы пика соревнования. «Авто» — подбор по фазе и уровню.'
                              }
                              onChange={(v) => setSlot(k, v)}
                            />
                          </div>
                          {slots.length > 1 && (
                            <button
                              aria-label={`Удалить цикл ${k + 1}`}
                              onClick={() => removeSlot(k)}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: 'var(--danger, #ff4757)',
                                cursor: 'pointer',
                                fontSize: 11,
                                padding: 2,
                                minHeight: 44,
                                minWidth: 44,
                                lineHeight: 1,
                                flexShrink: 0,
                              }}
                              title="Удалить цикл"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="macrocycle-actions" style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button onClick={build} style={BTN}>
            Построить макроцикл
          </button>
          {(isBB ? bbMacro : macro) && (
            <button
              onClick={() => {
                if (isBB) {
                  setBbMacro(null);
                  try {
                    localStorage.removeItem(bbKey);
                  } catch {}
                } else {
                  setMacro(null);
                  try {
                    localStorage.removeItem(plKey);
                  } catch {}
                }
              }}
              style={BTN_GHOST}
            >
              Сбросить
            </button>
          )}
        </div>
        {competitionValidation && (
          <div role="alert" style={{ marginTop: 8, color: 'var(--danger, #ff4757)', fontSize: 11 }}>
            ⚠ {competitionValidation}
          </div>
        )}
        {buildError && !competitionValidation && (
          <div role="alert" style={{ marginTop: 8, color: 'var(--danger, #ff4757)', fontSize: 11 }}>
            ⚠ {buildError}
          </div>
        )}
      </div>

      {/* Таймлайн */}
      {(isBB ? bbMacro : macro) && (
        <div style={CARD}>
          <div style={H}>📅 Таймлайн ({isBB ? bbMacro!.totalWeeks : macro!.totalWeeks} нед)</div>
          {/* 🔔 «Что тренировать сегодня»: активный блок + ближайший старт + быстрые действия */}
          {(() => {
            const src = isBB ? bbMacro! : macro!;
            const blockIdx = src.blocks.findIndex(
              (b) => currentWeekIdx >= b.weekOffset && currentWeekIdx < b.weekOffset + b.weeks,
            );
            const block = blockIdx >= 0 ? src.blocks[blockIdx] : null;
            const nextComp = (src.competitions ?? [])
              .filter((c) => c.week >= currentWeekIdx)
              .sort((a, b) => a.week - b.week)[0];
            const blockLabel = block
              ? 'cycleId' in block
                ? (PHASE_LABEL_RU[block.phase as MacroPhase] ?? block.phase)
                : (BB_PHASE_LABEL_RU[block.phase as BBMacroPhase] ?? block.phase)
              : null;
            const cycleTitle =
              block && 'cycleId' in block && block.cycleId
                ? (getCycleById(block.cycleId)?.meta.title ?? block.cycleId)
                : null;
            // 🧠 Готовность недели к старту (мини-тренерский score): ближе к старту —
            // выше готовность в зоне пика; после старта — пост-восстановление.
            const compWeek = nextComp?.week ?? null;
            const weeksLeft = compWeek != null ? compWeek - currentWeekIdx : null;
            const pastComp = (src.competitions ?? [])
              .filter((c) => c.week < currentWeekIdx)
              .sort((a, b) => b.week - a.week)[0];
            const isPostMeet = pastComp != null && compWeek == null;
            const readiness =
              compWeek == null
                ? isPostMeet
                  ? { score: 70, label: '🔄 пост-старт восстановление' }
                  : null
                : (weeksLeft ?? 99) === 0
                  ? { score: 100, label: '🏁 Старт сегодня — пик формы' }
                  : (weeksLeft ?? 99) <= 2
                    ? { score: 92, label: '📉 Тапер — разгрузка к пику' }
                    : (weeksLeft ?? 99) <= 4
                      ? { score: 85, label: '🎯 Пик-блок — готовность растёт' }
                      : { score: 75, label: '✅ База/подготовка' };
            const rdColor = readiness
              ? readiness.score >= 90
                ? 'var(--success, #22c55e)'
                : readiness.score >= 80
                  ? 'var(--warning, #ffa502)'
                  : 'var(--info, #1e90ff)'
              : 'var(--text, #f8fafc)';
            return (
              <div
                style={{
                  marginBottom: 8,
                  padding: 10,
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                }}
                className="macrocycle-today-card"
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    marginBottom: 4,
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
                    🔔 Сегодня — нед {currentWeekIdx} ({formatMacroDate(macroWeekStartDate(currentWeekIdx))})
                  </div>
                  {readiness && (
                    <span
                      title={readiness.label}
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '2px 8px',
                        borderRadius: 8,
                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        border: `1px solid ${rdColor}`,
                        color: rdColor,
                      }}
                    >
                      🧠 готовность {readiness.score}% · {readiness.label}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
                  {blockLabel
                    ? `Фаза: ${blockLabel}${cycleTitle ? ` · цикл «${cycleTitle}»` : ''}`
                    : 'Макроцикл ещё не покрывает эту неделю'}
                  {nextComp
                    ? ` · ⏳ до старта «${nextComp.name}»: ${Math.max(0, nextComp.week - currentWeekIdx)} нед`
                    : ''}
                </div>
                {block && blockIdx >= 0 && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                    {isBB ? (
                      <>
                        <button
                          type="button"
                          onClick={() => openBuilder(blockIdx)}
                          style={{ ...BTN_GHOST, fontSize: 10, padding: '6px 10px', minHeight: 44 }}
                        >
                          ⚙️ Собрать этот блок
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditMicrocycle?.('', block.weeks, block.phase, true, blockIdx)}
                          style={{ ...BTN_GHOST, fontSize: 10, padding: '6px 10px', minHeight: 44, marginLeft: 8 }}
                        >
                          ✏️ Редактировать микроцикл
                        </button>
                      </>
                    ) : 'cycleId' in block && block.cycleId ? (
                      <>
                        <button
                          type="button"
                          onClick={() => applyBlock(blockIdx)}
                          style={{ ...BTN_GHOST, fontSize: 10, padding: '6px 10px', minHeight: 44 }}
                        >
                          ✓ Применить цикл
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onEditMicrocycle?.(block.cycleId as string, block.weeks, block.phase, false, blockIdx)
                          }
                          style={{ ...BTN_GHOST, fontSize: 10, padding: '6px 10px', minHeight: 44, marginLeft: 8 }}
                        >
                          ✏️ Редактировать микроцикл
                        </button>
                      </>
                    ) : null}
                  </div>
                )}
              </div>
            );
          })()}
          {/* Карточки блоков года (в несколько строк, не ужимаются) + маркер текущей недели */}
          <div
            className="macrocycle-week-cards"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(172px, 1fr))',
              gap: 8,
              marginBottom: 4,
            }}
          >
            {(isBB ? bbMacro!.blocks : macro!.blocks).map((b: MacroBlock | BBMacroBlock, i: number) => {
              const src = isBB ? bbMacro! : macro!;
              const isSel = selectedBlockIdx === i;
              const isCompBlock = b.phase === 'competition' || b.phase === 'contest_prep';
              const compForThisBlock =
                isCompBlock && b.competitionId ? src.competitions?.find((c) => c.id === b.competitionId) : undefined;
              const isCompWeek =
                'competitionWeek' in src &&
                src.competitionWeek != null &&
                src.competitionWeek >= b.weekOffset &&
                src.competitionWeek < b.weekOffset + b.weeks;
              const isComp = isCompBlock || isCompWeek;
              const phaseVisual = isBB ? BB_VISUAL[b.phase as BBMacroPhase] : PL_VISUAL[b.phase as MacroPhase];
              const phaseColor =
                phaseVisual?.color ??
                (isBB ? BB_PHASE_COLOR[b.phase as BBMacroPhase] : PHASE_COLOR[b.phase as MacroPhase]) ??
                'var(--text-muted, rgba(248,250,252,0.58))';
              const phaseLabel =
                phaseVisual?.label ??
                (isBB ? BB_PHASE_LABEL_RU[b.phase as BBMacroPhase] : PHASE_LABEL_RU[b.phase as MacroPhase]) ??
                b.phase;
              const phaseIcon =
                phaseVisual?.icon ??
                (isBB ? BB_PHASE_ICON[b.phase as BBMacroPhase] : PHASE_ICON[b.phase as MacroPhase]) ??
                '';
              const cycTitle =
                'cycleId' in b && b.cycleId
                  ? (getCycleById(b.cycleId)?.meta.title ?? b.cycleId)
                  : 'trainingFocus' in b && b.trainingFocus
                    ? b.trainingFocus === 'strength'
                      ? 'Сила'
                      : b.trainingFocus === 'endurance'
                        ? 'Выносливость'
                        : 'Гипертрофия'
                    : null;
              const isCurrent = currentWeekIdx >= b.weekOffset && currentWeekIdx < b.weekOffset + b.weeks;
              return (
                <div
                  key={i}
                  onClick={() => setSelectedBlockIdx(i)}
                  role="button"
                  tabIndex={0}
                  aria-label={`${phaseLabel}: недели ${b.weekOffset}-${b.weekOffset + b.weeks - 1}${cycTitle ? ` · ${cycTitle}` : ''}`}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelectedBlockIdx(i);
                    }
                  }}
                  className="macrocycle-week-card"
                  style={{
                    background: 'var(--surface-2, #181d26)',
                    border: isSel
                      ? `1.5px solid ${phaseColor}`
                      : isCurrent
                        ? '1px solid var(--text, #f8fafc)'
                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    cursor: 'pointer',
                    padding: '8px 10px',
                    position: 'relative',
                    boxShadow: 'none',
                    outline: isCurrent ? '1.5px solid var(--border-strong, rgba(255,255,255,0.16))' : 'none',
                  }}
                  title={`${phaseLabel}: нед ${b.weekOffset}-${b.weekOffset + b.weeks - 1}${compForThisBlock ? ' · 🏁 ' + compForThisBlock.name : ''}`}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    {uiPrefs.showIcons && <span style={{ fontSize: 14 }}>{phaseIcon}</span>}
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        color: phaseColor,
                        flex: 1,
                        minWidth: 0,
                        overflowWrap: 'anywhere',
                        wordBreak: 'break-word',
                      }}
                    >
                      {phaseLabel}
                    </span>
                    {isComp && (
                      <span
                        aria-label={
                          compForThisBlock
                            ? `Соревнование ${compForThisBlock.name}, приоритет ${compForThisBlock.priority}`
                            : 'Соревновательный блок'
                        }
                        className="macrocycle-competition-badge"
                        style={{
                          fontSize: 10,
                          lineHeight: 1,
                          color: compForThisBlock
                            ? COMPETITION_PRIORITY_VISUAL[compForThisBlock.priority].color
                            : 'var(--danger, #ff4757)',
                          flexShrink: 0,
                        }}
                        title={compForThisBlock?.name}
                      >
                        {compForThisBlock ? COMPETITION_PRIORITY_VISUAL[compForThisBlock.priority].icon : '🏁'}
                        <b>{compForThisBlock?.priority ?? ''}</b>
                      </span>
                    )}
                  </div>
                  {cycTitle && (
                    <div
                      style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        color: 'var(--text, #f8fafc)',
                        lineHeight: 1.35,
                        marginBottom: 4,
                        overflowWrap: 'anywhere',
                        wordBreak: 'break-word',
                      }}
                    >
                      {cycTitle}
                    </div>
                  )}
                  <div style={{ fontSize: 9.5, color: 'var(--text, #f8fafc)', lineHeight: 1.4 }}>
                    Нед {b.weekOffset}–{b.weekOffset + b.weeks - 1} ({b.weeks}н) · 📅{' '}
                    {formatMacroDate(macroWeekStartDate(b.weekOffset))}
                  </div>
                  {isCurrent && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 5,
                        right: 6,
                        fontSize: 9,
                        fontWeight: 800,
                        color: 'var(--accent-contrast, #06281c)',
                        background: 'var(--accent, #00e68a)',
                        padding: '1px 5px',
                        borderRadius: 6,
                      }}
                    >
                      📍 нед {currentWeekIdx}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Линейка недель — выровнена по границам блоков */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 9,
              color: 'var(--text-dim, rgba(248,250,252,0.68))',
            }}
          >
            {(() => {
              const src = isBB ? bbMacro! : macro!;
              const total = src.totalWeeks;
              const ticks = [1, Math.ceil(total / 4), Math.ceil(total / 2), Math.ceil((total * 3) / 4), total];
              return ticks.map((t, i) => <span key={i}>Нед {t}</span>);
            })()}
          </div>
          {/* Линейка дат (неделя 1 = сегодня) */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 8,
              color: 'var(--text-dim, rgba(255,255,255,0.3))',
              marginBottom: 8,
            }}
          >
            {(() => {
              const src = isBB ? bbMacro! : macro!;
              const total = src.totalWeeks;
              const ticks = [1, Math.ceil(total / 4), Math.ceil(total / 2), Math.ceil((total * 3) / 4), total];
              return ticks.map((t, i) => <span key={i}>· {formatMacroDate(macroWeekStartDate(t))}</span>);
            })()}
          </div>
          {/* Маркер текущей недели — редактор (степпер-кнопки) */}
          <div
            className="macrocycle-current-week"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              marginBottom: 10,
              fontSize: 10,
              color: 'var(--text, #f8fafc)',
            }}
          >
            <span>📍 Текущая неделя:</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
              <button
                type="button"
                aria-label="Предыдущая неделя"
                title="Предыдущая неделя"
                onClick={() => setCurrentWeekIdx((w) => Math.max(1, w - 1))}
                style={{
                  minHeight: 44,
                  minWidth: 44,
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  color: 'var(--text, #f8fafc)',
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                −
              </button>
              <span
                aria-label={`Текущая неделя ${currentWeekIdx}`}
                style={{
                  minWidth: 52,
                  textAlign: 'center',
                  fontWeight: 800,
                  fontSize: 13,
                  color: 'var(--accent, #00e68a)',
                  padding: '10px 6px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                }}
              >
                {currentWeekIdx} / {isBB ? bbMacro!.totalWeeks : macro!.totalWeeks}
              </span>
              <button
                type="button"
                aria-label="Следующая неделя"
                title="Следующая неделя"
                onClick={() =>
                  setCurrentWeekIdx((w) =>
                    Math.min(isBB ? (bbMacro?.totalWeeks ?? 1) : (macro?.totalWeeks ?? 1), w + 1),
                  )
                }
                style={{
                  minHeight: 44,
                  minWidth: 44,
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  color: 'var(--text, #f8fafc)',
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                +
              </button>
              <button
                type="button"
                aria-label="К началу макроцикла"
                title="К началу макроцикла (неделя 1)"
                onClick={() => setCurrentWeekIdx(1)}
                style={{
                  minHeight: 44,
                  minWidth: 44,
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  color: 'var(--accent, #00e68a)',
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                ⟲
              </button>
            </div>
            {(() => {
              const d = diaryMacroStats();
              if (!d.lastSessionWeek) return null;
              return (
                <button
                  type="button"
                  aria-label="По дневнику"
                  onClick={() => {
                    const w = diaryMacroStats().lastSessionWeek;
                    if (w != null) setCurrentWeekIdx(w);
                  }}
                  title={`Последняя сессия: ${d.lastSessionDate ?? ''} — неделя ${d.lastSessionWeek}. Кнопка переведёт маркер на неё.`}
                  style={{
                    minHeight: 44,
                    padding: '0 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    color: 'var(--accent-purple, #a78bfa)',
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  📈 По дневнику (нед {d.lastSessionWeek})
                </button>
              );
            })()}
            <span style={{ color: 'var(--text, #f8fafc)' }}>(маркер на таймлайне)</span>
          </div>

          {/* Обзор соревнований (если есть) */}
          {(isBB ? bbMacro!.competitions : macro!.competitions) &&
            (isBB ? bbMacro!.competitions!.length : macro!.competitions!.length) > 0 && (
              <div
                style={{
                  marginBottom: 10,
                  padding: 8,
                  borderRadius: 8,
                  background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--danger, #ff4757)', marginBottom: 4 }}>
                  🏁 Соревнования в макроцикле:
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {[...(isBB ? bbMacro!.competitions : macro!.competitions)!]
                    .sort((a, b) => a.week - b.week)
                    .map((c) => {
                      const src = isBB ? bbMacro! : macro!;
                      const block = src.blocks.find(
                        (b) => b.competitionId === c.id && b.phase === (isBB ? 'contest_prep' : 'competition'),
                      );
                      const priorityColor =
                        c.priority === 'A'
                          ? 'var(--danger, #ff4757)'
                          : c.priority === 'B'
                            ? 'var(--warning, #ffa502)'
                            : 'var(--accent-purple, #a78bfa)';
                      return (
                        <div
                          key={c.id}
                          aria-label={`${c.name}, неделя ${c.week}, приоритет ${c.priority}`}
                          className="macrocycle-competition-summary-row"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            fontSize: 10,
                            color: 'var(--text-light, #f8fafc)',
                          }}
                        >
                          <span style={{ color: priorityColor, fontWeight: 700 }}>
                            {c.priority === 'A' ? '🔴' : c.priority === 'B' ? '🟡' : '🟣'} [{c.priority}]
                          </span>
                          <span style={{ fontWeight: 600 }}>{c.name}</span>
                          <span style={{ color: 'var(--text, #f8fafc)' }}>
                            · нед {c.week}
                            {block ? ` (блок ${block.weekOffset})` : ''}
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

          {/* Детали выбранного блока */}
          {activeBlock &&
            (() => {
              const abColor = isBB
                ? (BB_PHASE_COLOR[activeBlock.phase as BBMacroPhase] ?? 'var(--text-muted, rgba(248,250,252,0.58))')
                : PHASE_COLOR[activeBlock.phase as MacroPhase];
              const abIcon = isBB
                ? (BB_PHASE_ICON[activeBlock.phase as BBMacroPhase] ?? '')
                : PHASE_ICON[activeBlock.phase as MacroPhase];
              const abLabel = isBB
                ? (BB_PHASE_LABEL_RU[activeBlock.phase as BBMacroPhase] ?? '')
                : PHASE_LABEL_RU[activeBlock.phase as MacroPhase];
              return (
                <div
                  className="macrocycle-active-block"
                  style={{
                    padding: 10,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    marginBottom: 8,
                  }}
                >
                  <div
                    className="macrocycle-active-block__header"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}
                  >
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: 'var(--text-light, #f8fafc)',
                        borderLeft: `3px solid ${abColor}`,
                        paddingLeft: 6,
                      }}
                    >
                      {abIcon} {abLabel}
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
                        Нед {activeBlock.weekOffset}–{activeBlock.weekOffset + activeBlock.weeks - 1} (
                        {activeBlock.weeks} нед ·{' '}
                        {Math.round(
                          (activeBlock.weeks / Math.max(1, isBB ? bbMacro!.totalWeeks : macro!.totalWeeks)) * 100,
                        )}
                        % года)
                      </span>
                      {(isBB ? bbMacro!.blocks.length : macro!.blocks.length) > 1 && (
                        <span style={{ display: 'flex', gap: 2 }}>
                          <button
                            type="button"
                            aria-label="Переместить блок влево"
                            title="Переместить блок раньше"
                            onClick={() => moveBlock(-1)}
                            style={{
                              minHeight: 44,
                              minWidth: 44,
                              borderRadius: 8,
                              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                              color: 'var(--text, #f8fafc)',
                              cursor: 'pointer',
                              fontSize: 12,
                            }}
                          >
                            ◀
                          </button>
                          <button
                            type="button"
                            aria-label="Переместить блок вправо"
                            title="Переместить блок позже"
                            onClick={() => moveBlock(1)}
                            style={{
                              minHeight: 44,
                              minWidth: 44,
                              borderRadius: 8,
                              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                              color: 'var(--text, #f8fafc)',
                              cursor: 'pointer',
                              fontSize: 12,
                            }}
                          >
                            ▶
                          </button>
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="macrocycle-active-block__description" style={{ ...SMALL, marginBottom: 6 }}>
                    {activeBlock.description}
                  </div>
                  <div style={{ ...SMALL, marginBottom: 6, fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                    🗓 {formatMacroDate(macroWeekStartDate(activeBlock.weekOffset))}–
                    {formatMacroDate(macroWeekEndDate(activeBlock.weekOffset + activeBlock.weeks - 1))}
                  </div>
                  {'cycleId' in activeBlock &&
                    activeBlock.cycleId &&
                    (() => {
                      const cyc = getCycleById(activeBlock.cycleId);
                      return (
                        <div style={{ ...SMALL, marginBottom: 8 }}>
                          {cyc ? (
                            <>
                              <div>
                                <b style={{ color: 'var(--text, #f8fafc)' }}>Цикл:</b> «{cyc.meta.title}»
                              </div>
                              <div style={{ marginTop: 2, color: 'var(--text, #f8fafc)' }}>
                                {cyc.meta.sessionsPerWeek} дн/нед · {macroLevelRu(cyc.meta.level)} ·{' '}
                                {periodLabelRu(cyc.meta.period)}
                              </div>
                              {cyc.meta.howItWorks && (
                                <div style={{ marginTop: 4, color: 'var(--text, #f8fafc)', fontSize: 10 }}>
                                  {cyc.meta.howItWorks.slice(0, 160)}
                                  {cyc.meta.howItWorks.length > 160 ? '…' : ''}
                                </div>
                              )}
                            </>
                          ) : (
                            <div style={{ color: 'var(--danger, #ff4757)' }}>Цикл {activeBlock.cycleId} не найден</div>
                          )}
                        </div>
                      );
                    })()}
                  {/* 🏁 Тапер к старту + 📈 прогрессия ПМ (ПЛ-блоки с циклом) */}
                  {!isBB &&
                    'cycleId' in activeBlock &&
                    activeBlock.cycleId &&
                    (() => {
                      const cyc = getCycleById(activeBlock.cycleId);
                      if (!cyc) return null;
                      // Канон (lms-taper.engine): реальные цифры выбранной схемы тапера.
                      const taper = buildPLTaperCurve({ taperWeeks: 2, mode: taperMode ?? 'classic' });
                      const weeksToStart = Math.max(
                        0,
                        activeBlock.weekOffset + activeBlock.weeks - 1 - currentWeekIdx + 1,
                      );
                      const pmMult = projectPmGrowthMultiplier(cyc, weeksToStart);
                      return (
                        <div
                          style={{
                            marginTop: 6,
                            padding: 8,
                            borderRadius: 8,
                            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            fontSize: 10,
                            color: 'var(--text, #f8fafc)',
                            lineHeight: 1.6,
                          }}
                        >
                          <div>
                            🏁 Тапер к старту (
                            {(taperMode ?? 'classic') === 'pl'
                              ? 'ПЛ-пик-протокол'
                              : (taperMode ?? 'classic') === 'pro'
                                ? 'про-тапер'
                                : (taperMode ?? 'classic') === 'wf'
                                  ? 'Classic WF'
                                  : 'классика Bosquet'}
                            ):{' '}
                            {taper
                              .map(
                                (t) =>
                                  `нед ${t.week} — ${t.label.toLowerCase()}, объём ×${t.volumePct}, RIR ${t.rirTarget != null ? `→${t.rirTarget}` : `+${t.rirShift}`}`,
                              )
                              .join(' · ')}
                          </div>
                          <div>
                            📈 Прогрессия цикла {Math.round((cyc.meta.correctionPct ?? 0.005) * 1000) / 10}%/нед → к
                            старту ПМ ×{pmMult.toFixed(2)}
                          </div>
                        </div>
                      );
                    })()}
                  {'cycleId' in activeBlock && activeBlock.cycleId && (
                    <div style={{ display: 'flex', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                      <button
                        onClick={() => applyBlock(selectedBlockIdx)}
                        style={{ ...BTN, fontSize: 11, padding: '8px 12px', minHeight: 44, flex: 1 }}
                      >
                        ✓ Применить как активный цикл
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onEditMicrocycle?.(
                            activeBlock.cycleId as string,
                            activeBlock.weeks,
                            activeBlock.phase,
                            false,
                            selectedBlockIdx,
                          )
                        }
                        style={{ ...BTN_GHOST, fontSize: 11, padding: '8px 12px', minHeight: 44, flex: 1 }}
                      >
                        ✏️ Редактировать микроцикл
                      </button>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
                    <PopupNumber
                      label="Недель блока"
                      value={editBlockWeeks ?? activeBlock.weeks}
                      min={1}
                      max={104}
                      suffix=" нед"
                      onChange={(v) =>
                        setEditBlockWeeks(Number.isFinite(v) ? Math.max(1, Math.round(v)) : editBlockWeeks)
                      }
                    />
                    <button
                      type="button"
                      onClick={() => applyBlockEdit(selectedBlockIdx)}
                      style={{ ...BTN_GHOST, minHeight: 44, fontSize: 10 }}
                    >
                      Пересчитать блок
                    </button>
                  </div>
                  {!isBB && (
                    <div style={{ ...SMALL, marginTop: 6, color: 'var(--text, #f8fafc)', fontSize: 10 }}>
                      Тапер и прикидки применяются автоматически при «✓ Применить макроцикл»: тапер к финалу peak-блока,
                      meet-неделя (прикиды + разминка) на неделе соревнований, mock meet и пост-старт разгрузка.
                      Раскладка/весовая цель — настройки над панелью; отдельный тапер-калькулятор — вкладка «🏁
                      Пик/Соревнования».
                    </div>
                  )}
                  {!isBB &&
                    activeBlock &&
                    (() => {
                      const phaseBlocks = (macro?.blocks ?? [])
                        .map((b, i) => ({ block: b, index: i }))
                        .filter((x) => x.block.phase === activeBlock.phase);
                      const phaseTotal = phaseBlocks.reduce((sum, x) => sum + x.block.weeks, 0);
                      const cycleOptions = [
                        { id: '', label: '— цикл —', desc: '' },
                        ...LMS_CYCLES.filter(
                          (c) =>
                            normalizeCycleDirection(c.meta.direction) === 'strength' &&
                            (PHASE_CYCLE_PERIODS[activeBlock.phase as MacroPhase] ?? []).includes(c.meta.period),
                        ).map((c) => ({
                          id: c.meta.id,
                          label: c.meta.title,
                          desc: `${macroLevelRu(c.meta.level)} · ${c.meta.sessionsPerWeek} д/нед · ${c.meta.weeks} нед`,
                        })),
                      ];
                      const splitTotal = splitCycles.reduce((sum, slot) => sum + (slot.weeks || 0), 0);
                      const splitReady = splitCycles.filter((slot) => slot.cycleId).length >= 2;
                      const persistCycles = (next: Macrocycle, note: string) => {
                        setMacro(next);
                        setTotalWeeks(next.totalWeeks);
                        try {
                          const existing = loadAnnualTrainingPlan();
                          const synced = syncAnnualPlan(existing ?? annualPlanFromMacro(next), next);
                          setAnnualPlan(synced);
                          saveAnnualTrainingPlan(synced);
                          setAnnualStatusNote(`${note} — блоки помечены устаревшими, пересоберите год`);
                        } catch {
                          setAnnualStatusNote(`${note} (годовой план пересинхронизируется при сборке)`);
                        }
                      };
                      return (
                        <div
                          style={{
                            marginTop: 8,
                            padding: 8,
                            borderRadius: 'var(--ath-radius-sm, 10px)',
                            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          }}
                          className="macrocycle-phase-cycles"
                        >
                          <div
                            style={{
                              fontSize: 10,
                              fontWeight: 800,
                              color: 'var(--accent-purple, #a78bfa)',
                              marginBottom: 4,
                            }}
                          >
                            🔄 Циклы фазы «{PHASE_LABEL_RU[activeBlock.phase as MacroPhase] ?? activeBlock.phase}» ·{' '}
                            {ruCount(phaseBlocks.length, RU_BLOCKS)} · всего {phaseTotal} нед
                          </div>
                          {phaseBlocks.map(({ block, index }) => (
                            <div
                              key={index}
                              style={{
                                display: 'grid',
                                gridTemplateColumns: '1fr 1fr',
                                gap: 4,
                                marginBottom: 4,
                                padding: 6,
                                borderRadius: 8,
                                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                              }}
                            >
                              <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', gridColumn: '1 / -1' }}>
                                Блок {index + 1} · нед {block.weekOffset}–{block.weekOffset + block.weeks - 1} ·{' '}
                                {block.cycleId
                                  ? `«${getCycleById(block.cycleId)?.meta.title ?? block.cycleId}»`
                                  : 'без цикла'}
                              </div>
                              <PopupSelect
                                label={`Цикл блока ${index + 1}`}
                                value={block.cycleId ?? ''}
                                options={cycleOptions}
                                onChange={(v) => {
                                  if (!macro) return;
                                  persistCycles(setMacroBlockCycle(macro, index, v), '✅ Цикл блока изменён');
                                }}
                              />
                              <PopupNumber
                                label="Недель блока"
                                value={block.weeks}
                                min={1}
                                max={104}
                                suffix=" нед"
                                onChange={(v) => {
                                  if (!macro) return;
                                  persistCycles(resizeMacroBlock(macro, index, v), '✅ Длина блока изменена');
                                }}
                              />
                            </div>
                          ))}
                          <div style={{ marginTop: 4 }}>
                            {phaseBlocks.length === 1 ? (
                              <>
                                <div
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                                    gap: 6,
                                  }}
                                >
                                  {splitCycles.map((slot, index) => (
                                    <div key={index} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                      <PopupSelect
                                        label={`Новый цикл ${index + 1}`}
                                        value={slot.cycleId}
                                        options={cycleOptions}
                                        onChange={(v) =>
                                          setSplitCycles((prev) =>
                                            prev.map((p, i) => (i === index ? { ...p, cycleId: v } : p)),
                                          )
                                        }
                                      />
                                      <PopupNumber
                                        label={`Недель ${index + 1} (0 = поровну)`}
                                        value={slot.weeks}
                                        min={0}
                                        max={52}
                                        suffix=" нед"
                                        onChange={(v) =>
                                          setSplitCycles((prev) =>
                                            prev.map((p, i) =>
                                              i === index
                                                ? {
                                                    ...p,
                                                    weeks: Number.isFinite(v) ? Math.max(0, Math.round(v)) : p.weeks,
                                                  }
                                                : p,
                                            ),
                                          )
                                        }
                                      />
                                    </div>
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  disabled={!splitReady}
                                  onClick={() => {
                                    if (!macro) return;
                                    const next = splitMacroPhaseIntoCycles(
                                      macro,
                                      activeBlock.phase as MacroPhase,
                                      splitCycles.map((s) => s.cycleId),
                                      splitCycles.map((s) => s.weeks || 0),
                                    );
                                    setSplitCycles([
                                      { cycleId: '', weeks: 0 },
                                      { cycleId: '', weeks: 0 },
                                    ]);
                                    persistCycles(next, '✂️ Фаза разбита на 2 цикла и сохранена');
                                  }}
                                  style={{
                                    ...BTN_GHOST,
                                    width: '100%',
                                    minHeight: 44,
                                    fontSize: 10,
                                    marginTop: 6,
                                    opacity: splitReady ? 1 : 0.5,
                                    cursor: splitReady ? 'pointer' : 'not-allowed',
                                  }}
                                >
                                  ✂️ Разбить и сохранить
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!macro) return;
                                  persistCycles(
                                    mergeMacroPhase(macro, activeBlock.phase as MacroPhase),
                                    '↔ Фаза сведена в один цикл и сохранена',
                                  );
                                }}
                                style={{ ...BTN_GHOST, width: '100%', minHeight: 44, fontSize: 10 }}
                              >
                                ↔ Свести в один цикл
                              </button>
                            )}
                            <div
                              style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 4, textAlign: 'center' }}
                            >
                              Изменения сохраняются сразу
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  {isBB && activeBlock && (
                    <>
                      <button
                        type="button"
                        onClick={() => openBuilder(selectedBlockIdx)}
                        style={{
                          ...BTN_GHOST,
                          fontSize: 11,
                          padding: '8px 12px',
                          minHeight: 44,
                          marginTop: 6,
                          width: '100%',
                          borderColor: 'var(--accent-line, rgba(0,230,138,0.45))',
                          color: 'var(--accent, #00e68a)',
                        }}
                      >
                        ⚙️ Собрать этот цикл (сплит + фазы)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onEditMicrocycle?.('', activeBlock.weeks, activeBlock.phase, true, selectedBlockIdx)
                        }
                        style={{
                          ...BTN_GHOST,
                          fontSize: 11,
                          padding: '8px 12px',
                          minHeight: 44,
                          marginTop: 6,
                          width: '100%',
                        }}
                      >
                        ✏️ Редактировать микроцикл
                      </button>
                      {/* 🎭 Пик-неделя (тапер ББ): единая система — протокол для prep-блока */}
                      {activeBlock.phase === 'contest_prep' &&
                        (() => {
                          const pk = profilePeakDefaults();
                          const category = normalizeContestCategory(pk.category, pk.sex);
                          const comp = (bbMacro?.competitions ?? []).find((c) => c.id === activeBlock.competitionId);
                          const showDate =
                            comp?.date ??
                            isoAddDays(isoToday(), Math.max(0, activeBlock.weekOffset + activeBlock.weeks - 2) * 7);
                          let res: BBContestPrepResult | null = null;
                          try {
                            // База — конфиг из профиля (специализация/соревнования/стратегии).
                            const goals = (getProfile()?.settings as any)?.goals;
                            const storedCfg = goals?.bbPeakConfig ? deserializeBBPrepConfig(goals.bbPeakConfig) : null;
                            const prepCfg: BBContestPrepConfig = {
                              ...(storedCfg ?? {}),
                              sex: pk.sex,
                              category,
                              weightKg: Math.max(40, Math.min(200, pk.weight)),
                              experienceLevel: storedCfg?.experienceLevel ?? 'intermediate',
                              enhanced: storedCfg?.enhanced ?? false,
                              prepCount: storedCfg?.prepCount ?? 0,
                              showDate,
                              weeksOut: Math.min(storedCfg?.weeksOut ?? 3, activeBlock.weeks ?? 3),
                              trainingProtocol: storedCfg?.trainingProtocol ?? 'bb',
                              carbLoadStrategy: storedCfg?.carbLoadStrategy ?? 'moderate',
                              waterStrategy: storedCfg?.waterStrategy ?? 'minimal',
                              sodiumStrategy: storedCfg?.sodiumStrategy ?? 'constant',
                            };
                            res = buildBBContestPrep(prepCfg);
                          } catch {
                            res = null;
                          }
                          const proto = res?.peakWeek ?? [];
                          return (
                            <div
                              style={{
                                marginTop: 6,
                                padding: 10,
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                background: 'var(--surface-2, #181d26)',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                fontSize: 10,
                                color: 'var(--text, #f8fafc)',
                                lineHeight: 1.5,
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  flexWrap: 'wrap',
                                  gap: 6,
                                }}
                              >
                                {proto.length > 0 && (
                                  <div
                                    style={{ display: 'flex', gap: 3, alignItems: 'center', order: 1 }}
                                    title="Фазы пик-недели: деплеция → загрузка → пик → шоу"
                                  >
                                    {proto.map((d) => (
                                      <span
                                        key={d.day}
                                        title={`День ${d.day}: ${PHASE_LABELS_RU[d.phase]}`}
                                        style={{
                                          width: 10,
                                          height: 10,
                                          borderRadius: 3,
                                          background: PEAK_PHASE_COLORS[d.phase],
                                          boxShadow: d.day === 7 ? `0 0 6px ${PEAK_PHASE_COLORS[d.phase]}` : 'none',
                                        }}
                                      />
                                    ))}
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setPeakWeekOpen((v) => !v)}
                                  style={{
                                    order: 2,
                                    background: 'none',
                                    border: 'none',
                                    padding: 0,
                                    cursor: 'pointer',
                                    fontSize: 11,
                                    fontWeight: 800,
                                    color: 'var(--warning, #ffa502)',
                                    marginLeft: 'auto',
                                  }}
                                  title="Пик-неделя (тапер ББ): вода/натрий/карбы/позы — 7 дней к сцене"
                                >
                                  {peakWeekOpen ? '▼' : '▶'} 🎭 Пик-неделя (тапер ББ)
                                </button>
                              </div>
                              {res?.config?.specialization && res.config.specialization !== 'none' && (
                                <div style={{ marginTop: 4, fontSize: 9, color: 'var(--accent-purple, #a78bfa)' }}>
                                  ⭐ Специализация: {CONTEST_SPECIALIZATION_LABELS[res.config.specialization]} — упор в
                                  тапере и пик-неделе.
                                </div>
                              )}
                              {peakWeekOpen && (
                                <>
                                  <div
                                    style={{
                                      marginTop: 6,
                                      display: 'grid',
                                      gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
                                      gap: 3,
                                    }}
                                  >
                                    {proto.map((d) => {
                                      const phColor = PEAK_PHASE_COLORS[d.phase];
                                      return (
                                        <div
                                          key={d.day}
                                          style={{
                                            display: 'flex',
                                            gap: 6,
                                            alignItems: 'center',
                                            padding: '3px 6px',
                                            borderRadius: 6,
                                            borderLeft: `3px solid ${phColor}`,
                                            background:
                                              d.day === 7
                                                ? 'var(--warn-soft, rgba(255,165,2,0.14))'
                                                : 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                          }}
                                        >
                                          <span
                                            style={{
                                              fontWeight: 700,
                                              minWidth: 34,
                                              color: d.day === 7 ? 'var(--warning, #ffa502)' : 'var(--text, #f8fafc)',
                                            }}
                                          >
                                            День {d.day}
                                          </span>
                                          <span
                                            style={{
                                              minWidth: 74,
                                              padding: '1px 6px',
                                              borderRadius: 999,
                                              fontSize: 8,
                                              fontWeight: 700,
                                              textAlign: 'center',
                                              background: 'var(--surface-2, #181d26)',
                                              color: phColor,
                                              border: `1px solid ${phColor}`,
                                            }}
                                          >
                                            {PHASE_LABELS_RU[d.phase]}
                                          </span>
                                          <span
                                            style={{
                                              color: 'var(--text, #f8fafc)',
                                              flex: 1,
                                              minWidth: 0,
                                              overflow: 'hidden',
                                              textOverflow: 'ellipsis',
                                              whiteSpace: 'nowrap',
                                            }}
                                          >
                                            💧{d.waterLiters}л · 🧂{d.sodiumMg}мг · 🍚{d.carbsG}г ·{' '}
                                            {d.training.minutes ? `🏋️${d.training.minutes}м` : 'отдых'} · 🎭
                                            {d.posingMinutes}м
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                  {res && res.rationale.length > 0 && (
                                    <div style={{ marginTop: 6, color: 'var(--text, #f8fafc)' }}>
                                      {res.rationale.slice(0, 2).map((r, i) => (
                                        <div key={i}>• {r}</div>
                                      ))}
                                    </div>
                                  )}
                                  {res && res.warnings.length > 0 && (
                                    <div style={{ marginTop: 4, color: 'var(--warning, #ffa502)' }}>
                                      ⚠ {res.warnings[0]}
                                    </div>
                                  )}
                                  <div style={{ marginTop: 4, color: 'var(--text, #f8fafc)' }}>
                                    Протокол на {pk.weight} кг · {pk.category} — при сборке цикла применяется
                                    автоматически (галочка в попапе).
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })()}
                      {/* ⚖️ Чек-ин prep (D15): динамика веса из дневника к целевому */}
                      {activeBlock.phase === 'contest_prep' &&
                        (() => {
                          const prepStartIso = (() => {
                            const d = macroWeekStartDate(activeBlock.weekOffset);
                            return d ? localIsoDate(d) : '';
                          })();
                          const targetW = (() => {
                            try {
                              const s = getProfile()?.settings as any;
                              const w = Number(s?.goals?.targetWeight);
                              return Number.isFinite(w) && w > 30 ? w : null;
                            } catch {
                              return null;
                            }
                          })();
                          const ci = prepCheckInStats(getWeightLog(), prepStartIso, targetW);
                          if (!ci.last) {
                            return (
                              <div
                                style={{
                                  marginTop: 6,
                                  padding: 8,
                                  borderRadius: 8,
                                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                  border: '1px dashed var(--border-strong, rgba(255,255,255,0.16))',
                                  fontSize: 10,
                                  color: 'var(--text, #f8fafc)',
                                  lineHeight: 1.5,
                                }}
                              >
                                ⚖️ <b style={{ color: 'var(--success, #22c55e)' }}>Чек-ин prep</b>: записывайте вес в
                                «📓 Дневники → Вес» — динамика и прогресс к цели появятся здесь.
                              </div>
                            );
                          }
                          const delta7 = ci.change7 != null ? `${ci.change7 > 0 ? '+' : ''}${ci.change7} кг/7д` : null;
                          const delta14 =
                            ci.change14 != null ? `${ci.change14 > 0 ? '+' : ''}${ci.change14} кг/14д` : null;
                          return (
                            <div
                              style={{
                                marginTop: 6,
                                padding: 8,
                                borderRadius: 8,
                                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                fontSize: 10,
                                color: 'var(--text, #f8fafc)',
                                lineHeight: 1.6,
                              }}
                              className="macrocycle-prep-checkin"
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'baseline',
                                  gap: 6,
                                  flexWrap: 'wrap',
                                }}
                              >
                                <span>
                                  <b style={{ color: 'var(--success, #22c55e)' }}>⚖️ Чек-ин prep:</b> {ci.last.weight}{' '}
                                  кг ({ci.last.date})
                                </span>
                                <span style={{ color: 'var(--text, #f8fafc)' }}>
                                  {ci.inPrepCount > 0 ? `замеров в prep: ${ci.inPrepCount}` : ''}
                                </span>
                              </div>
                              <div style={{ color: 'var(--text, #f8fafc)' }}>
                                {[delta7, delta14].filter(Boolean).join(' · ') || 'нет замеров за 14 дней'}
                                {ci.target != null && ` · цель ${ci.target} кг`}
                              </div>
                              {ci.target != null && ci.progressPct != null && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                                  <div
                                    style={{
                                      flex: 1,
                                      height: 5,
                                      borderRadius: 3,
                                      background: 'var(--surface-2, #181d26)',
                                      overflow: 'hidden',
                                    }}
                                  >
                                    <div
                                      style={{
                                        width: `${ci.progressPct}%`,
                                        height: '100%',
                                        background: 'var(--accent, #00e68a)',
                                        borderRadius: 3,
                                      }}
                                    />
                                  </div>
                                  <span style={{ fontSize: 9, color: 'var(--success, #22c55e)', fontWeight: 700 }}>
                                    {ci.progressPct}%
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                    </>
                  )}
                </div>
              );
            })()}

          {/* ⚙️ Фазы: правка длительности фаз (перенесено после активного блока) */}
          <BbCard icon="⚙️" accent="var(--info, #1e90ff)" title="Фазы" style={{ marginTop: 12 }}>
            <div className="macrocycle-phase-editor">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
                Правка длительности фаз
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(82px, 1fr))',
                  gap: isCompact ? 4 : 6,
                }}
              >
                {(isBB ? BB_PHASES : PL_PHASES).map((phase: BBMacroPhase | MacroPhase) => {
                  const src = isBB ? bbMacro! : macro!;
                  const phaseWeeks = src.blocks.filter((b) => b.phase === phase).reduce((sum, b) => sum + b.weeks, 0);
                  if (phaseWeeks === 0) return null;
                  const pc = isBB ? BB_PHASE_COLOR[phase as BBMacroPhase] : PHASE_COLOR[phase as MacroPhase];
                  const pi = isBB ? BB_PHASE_ICON[phase as BBMacroPhase] : PHASE_ICON[phase as MacroPhase];
                  const pl = isBB ? BB_PHASE_LABEL_RU[phase as BBMacroPhase] : PHASE_LABEL_RU[phase as MacroPhase];
                  return (
                    <div key={phase}>
                      <div style={{ fontSize: 9, color: pc, textAlign: 'center', fontWeight: 700, marginBottom: 3 }}>
                        {pi} {pl}
                      </div>
                      <PopupNumber
                        label="Недель"
                        value={editWeeks[phase] ?? phaseWeeks}
                        min={1}
                        max={Math.max(1, src.totalWeeks)}
                        suffix=" нед"
                        hint={`Длительность фазы «${pl}» (сумма блоков сейчас: ${phaseWeeks})`}
                        onChange={(v) => {
                          if (Number.isFinite(v) && v >= 1)
                            setEditWeeks((prev) => ({ ...prev, [phase]: Math.min(src.totalWeeks, Math.round(v)) }));
                        }}
                      />
                      <div style={{ fontSize: 8, color: 'var(--text, #f8fafc)', textAlign: 'center' }}>
                        сумма блоков: {phaseWeeks}
                      </div>
                    </div>
                  );
                })}
              </div>
              <button
                onClick={applyEdit}
                style={{ ...BTN_GHOST, fontSize: 11, padding: '6px 12px', minHeight: 44, marginTop: 6 }}
              >
                Пересчитать
              </button>
            </div>
          </BbCard>

          {/* 🧩 Сборка года по конструкторам: каждый блок — своим конструктором (ПЛ/ББ/ручной) */}
          {(isBB ? bbMacro : macro) && (
            <BbCard
              icon="🧩"
              accent="var(--accent-purple, #a78bfa)"
              title="Сборка года по конструкторам"
              className="macrocycle-annual-build"
              desc="Каждый блок года собирается СВОИМ конструктором: ПЛ-блоки — СРЦ-циклами, ББ-блоки — ББ-авто, ручные — в редакторе. Собранные блоки не пересобираются без изменений; правка макро помечает блок «устарел»."
              style={{ marginTop: 12, background: 'var(--surface-1, #12161d)' }}
            >
              <div
                className="macrocycle-build-grid"
                style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}
              >
                <button
                  type="button"
                  onClick={() => runAnnualBuild('all')}
                  style={{
                    ...BTN_GHOST,
                    width: '100%',
                    fontSize: 11,
                    padding: '9px 10px',
                    minHeight: 44,
                    border: '1px solid var(--accent-purple, #a78bfa)',
                    color: 'var(--accent, #00e68a)',
                  }}
                  title="Собрать все несобранные/устаревшие блоки их конструкторами"
                >
                  📦 Собрать весь год
                </button>
                <button
                  type="button"
                  onClick={() => runAnnualBuild('block')}
                  style={{ ...BTN_GHOST, width: '100%', fontSize: 11, padding: '9px 10px', minHeight: 44 }}
                  title="Собрать выбранный блок его конструктором"
                >
                  ⚙️ Собрать блок
                </button>
                <button
                  type="button"
                  onClick={() => runAnnualBuild('stale')}
                  style={{
                    ...BTN_GHOST,
                    width: '100%',
                    fontSize: 11,
                    padding: '9px 10px',
                    minHeight: 44,
                    border: '1px solid var(--warning, #ffa502)',
                    color: 'var(--warning, #ffa502)',
                  }}
                  title="Пересобрать только устаревшие/несобранные блоки, готовые не трогать"
                >
                  📦 Собрать stale
                </button>
                <button
                  type="button"
                  onClick={() => runAnnualBuild('export')}
                  style={{ ...BTN_GHOST, width: '100%', fontSize: 11, padding: '9px 10px', minHeight: 44 }}
                  title="Объединить собранные блоки в одну программу и передать в ручной конструктор"
                >
                  📥 В ручной режим
                </button>
                <button
                  type="button"
                  onClick={printAnnualPlan}
                  style={{ ...BTN_GHOST, width: '100%', fontSize: 11, padding: '9px 10px', minHeight: 44 }}
                  title="Открыть сводку года по блокам в окне печати (PDF)"
                >
                  🖨 Сводка (PDF)
                </button>
                <button
                  type="button"
                  onClick={snapshotAnnual}
                  style={{ ...BTN_GHOST, width: '100%', fontSize: 11, padding: '9px 10px', minHeight: 44 }}
                  title="Сохранить снимок сборки года (кап 6)"
                >
                  📸 Снапшот
                </button>
              </div>
              {annualPlan &&
                (() => {
                  // Массовая дисциплина: один селект на год, не на блок.
                  // ПЛ/ББ/ручные блоки не трогаем — только config.discipline ARM.
                  const armBlocks = annualPlan.blocks.filter((b) => b.ref.kind === 'ARM');
                  if (armBlocks.length === 0) return null;
                  // Показываем значение, только если оно явно задано у ВСЕХ ARM и совпадает:
                  // иначе «Выбрать…» (массовое действие ещё не применялось).
                  const values = armBlocks.map((b) => b.config.discipline).filter(Boolean) as string[];
                  const value = values.length === armBlocks.length && new Set(values).size === 1 ? values[0] : '';
                  return (
                    <div data-arm="arm-discipline-all" style={{ marginTop: 6, maxWidth: 320 }}>
                      <PopupSelect
                        label="Дисциплина всех ARM"
                        value={value}
                        hint="Применить дисциплину ко всем ARM-блокам года. ПЛ/ББ/ручные блоки не меняются."
                        options={ARM_DISCIPLINE_ALL_OPTIONS}
                        onChange={(v) => applyArmDisciplineAll(v as 'armwrestling' | 'armlifting' | 'hybrid')}
                      />
                    </div>
                  );
                })()}
              {annualPlan &&
                (() => {
                  // Read-only потребитель годового overlay армлифтинга (armlift-annual-bridge):
                  // показываем ориентир для ARM-блока, план автоматически не мутируем.
                  const hasArm = annualPlan.blocks.some((b) => b.ref.kind === 'ARM');
                  if (!hasArm) return null;
                  const overlay = loadArmliftAnnualOverlay();
                  if (!overlay || !Array.isArray(overlay.weeks) || overlay.weeks.length === 0) return null;
                  const weeks = overlay.weeks;
                  const focusWeeks = weeks.filter(
                    (w) =>
                      w &&
                      ((Array.isArray(w.focus) && w.focus.length > 0) ||
                        (typeof w.note === 'string' && /спец/i.test(w.note))),
                  );
                  const shown = focusWeeks.slice(0, 4);
                  const rest = focusWeeks.length - shown.length;
                  return (
                    <div
                      data-arm="armlift-annual-overlay"
                      style={{
                        marginTop: 6,
                        padding: '6px 8px',
                        borderRadius: 8,
                        fontSize: 10,
                        lineHeight: 1.5,
                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        border: '1px dashed var(--border-strong, rgba(255,255,255,0.16))',
                        color: 'var(--text, #f8fafc)',
                      }}
                    >
                      <div>
                        🎯 Армлифтинг-ориентир года: старт с нед {overlay.startWeek} · {weeks.length} нед
                      </div>
                      {shown.length > 0 && (
                        <div>
                          {shown
                            .map((w) => {
                              const focus =
                                Array.isArray(w.focus) && w.focus.length > 0 ? `${w.focus.join(', ')} — ` : '';
                              const note = typeof w.note === 'string' ? w.note : '';
                              return `нед ${w.week}: ${focus}${note}`;
                            })
                            .join(' · ')}
                          {rest > 0 ? ` · +${rest} нед` : ''}
                        </div>
                      )}
                      <div style={{ opacity: 0.75 }}>
                        Учтено как ориентир для ARM-блока (план автоматически не меняется).
                      </div>
                    </div>
                  );
                })()}
              {annualPlan &&
                (() => {
                  const v = validateAnnualPlan(annualPlan);
                  if (v.warnings.length === 0) return null;
                  return (
                    <div
                      style={{
                        marginTop: 6,
                        padding: '6px 8px',
                        borderRadius: 8,
                        fontSize: 10,
                        lineHeight: 1.5,
                        background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        color: 'var(--danger, #ff4757)',
                      }}
                    >
                      ⚠ Разметка года: {v.warnings.join('; ')}
                    </div>
                  );
                })()}
              {annualPlan &&
                (() => {
                  const ds = diaryMacroStats();
                  if (ds.sessions7 === 0 && ds.sessions28 === 0) return null;
                  const zone = ds.acwr ? ACWR_ZONE_LABEL[ds.acwr.zone] : null;
                  return (
                    <div
                      style={{
                        marginTop: 6,
                        padding: '6px 8px',
                        borderRadius: 8,
                        fontSize: 10,
                        lineHeight: 1.5,
                        background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        color: 'var(--text, #f8fafc)',
                      }}
                    >
                      📈 Дневник: {ruCount(ds.sessions7, RU_SESSIONS)} (7д) · {ds.sessions28} (28д)
                      {ds.acwr ? ` · ⚡ ACWR ${ds.acwr.ratio} — ${zone}` : ''}
                      {ds.lastSessionWeek != null && (
                        <button
                          type="button"
                          onClick={() => setCurrentWeekIdx(ds.lastSessionWeek!)}
                          style={{ ...BTN_GHOST, marginLeft: 6, fontSize: 9, padding: '2px 6px', minHeight: 44 }}
                          title={`Перевести маркер на неделю последней сессии (${ds.lastSessionWeek})`}
                        >
                          📍 по дневнику: нед {ds.lastSessionWeek}
                        </button>
                      )}
                    </div>
                  );
                })()}
              {annualPlan &&
                (() => {
                  const active = activeBlockForWeek(annualPlan, currentWeekIdx);
                  if (!active) return null;
                  const statusIcon =
                    active.status === 'built'
                      ? '✅'
                      : active.status === 'stale'
                        ? '⚠'
                        : active.status === 'error'
                          ? '❌'
                          : '·';
                  const statusLabel =
                    active.status === 'built'
                      ? 'собран'
                      : active.status === 'stale'
                        ? 'устарел'
                        : active.status === 'error'
                          ? 'ошибка'
                          : 'не собран';
                  const kindIcon =
                    active.ref.kind === 'PL'
                      ? 'ПЛ'
                      : active.ref.kind === 'BB'
                        ? 'ББ'
                        : active.ref.kind === 'ARM'
                          ? '💪'
                          : '✍';
                  return (
                    <div
                      onClick={() => {
                        const idx = annualPlan.blocks.findIndex((x) => x.ref.blockKey === active.ref.blockKey);
                        if (idx >= 0) setSelectedBlockIdx(idx);
                      }}
                      style={{
                        marginTop: 6,
                        padding: '6px 8px',
                        borderRadius: 8,
                        fontSize: 10,
                        lineHeight: 1.5,
                        cursor: 'pointer',
                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        color: 'var(--text, #f8fafc)',
                      }}
                    >
                      📍 Текущая неделя {currentWeekIdx}: нед {active.ref.startWeek}–
                      {active.ref.startWeek + active.ref.weeks - 1} · {active.ref.phase} · {kindIcon} {statusIcon}{' '}
                      {statusLabel} — клик: выбрать блок
                    </div>
                  );
                })()}
              {annualPlan && (
                <div style={{ marginTop: 6, fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.6 }}>
                  {(() => {
                    const built = annualPlan.blocks.filter((b) => b.status === 'built').length;
                    const stale = annualPlan.blocks.filter((b) => b.status === 'stale').length;
                    const errs = annualPlan.blocks.filter((b) => b.status === 'error').length;
                    return `Блоки: ${annualPlan.blocks.length} · ✅ ${built}${stale ? ` · ⚠ устарело ${stale}` : ''}${errs ? ` · ❌ ошибок ${errs}` : ''} · статус: ${annualPlan.status}`;
                  })()}
                  {(() => {
                    // P0-1: размер плана в хранилище (компактная форма) — предупреждение до переполнения.
                    const bytes = annualPlanStorageBytes(annualPlan);
                    const mb = bytes / 1024 / 1024;
                    const danger = mb > 4;
                    return (
                      <div
                        style={{
                          marginTop: 4,
                          fontSize: 9,
                          fontWeight: 700,
                          color: danger ? 'var(--danger, #ff4757)' : 'var(--text, #f8fafc)',
                        }}
                        title="Компактная форма: без снапшотов BBPlan/program BB-блоков (восстанавливаются при передаче)"
                      >
                        🗄 План: {(mb * 1024).toFixed(0)} КБ (лимит ~5 МБ)
                        {danger ? ' — близко к лимиту, соберите блоки по отдельности' : ''}
                      </div>
                    );
                  })()}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                      gap: 6,
                      marginTop: 6,
                    }}
                  >
                    {annualPlan.blocks.map((b, i) => {
                      const statusIcon =
                        b.status === 'built' ? '✅' : b.status === 'stale' ? '⚠' : b.status === 'error' ? '❌' : '·';
                      const kindLabel =
                        b.ref.kind === 'PL'
                          ? 'ПЛ'
                          : b.ref.kind === 'BB'
                            ? 'ББ'
                            : b.ref.kind === 'ARM'
                              ? '💪 Арм'
                              : '✍ Ручной';
                      const note =
                        b.status === 'stale'
                          ? 'изменился — пересоберите'
                          : b.status === 'error'
                            ? (b.error ?? 'ошибка')
                            : b.status === 'unbuilt'
                              ? 'не собран'
                              : 'собран';
                      const phaseColor =
                        (isBB ? BB_PHASE_COLOR[b.ref.phase as BBMacroPhase] : PHASE_COLOR[b.ref.phase as MacroPhase]) ??
                        'var(--text-muted, rgba(248,250,252,0.58))';
                      const phaseIcon = isBB
                        ? (BB_PHASE_ICON[b.ref.phase as BBMacroPhase] ?? '')
                        : (PHASE_ICON[b.ref.phase as MacroPhase] ?? '');
                      const phaseLabel = isBB
                        ? (BB_PHASE_LABEL_RU[b.ref.phase as BBMacroPhase] ?? b.ref.phase)
                        : (PHASE_LABEL_RU[b.ref.phase as MacroPhase] ?? b.ref.phase);
                      const isSel = selectedBlockIdx === i;
                      return (
                        <div
                          key={b.ref.blockKey}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedBlockIdx(i)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              setSelectedBlockIdx(i);
                            }
                          }}
                          aria-label={`Блок ${phaseLabel}: недели ${b.ref.startWeek}-${b.ref.startWeek + b.ref.weeks - 1} · ${kindLabel} · ${note}`}
                          className="macrocycle-week-card"
                          style={{
                            background: 'var(--surface-2, #181d26)',
                            border: isSel
                              ? `1.5px solid ${phaseColor}`
                              : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            borderRadius: 'var(--ath-radius-sm, 10px)',
                            padding: '8px 10px',
                            cursor: 'pointer',
                            opacity: b.status === 'built' ? 1 : 0.8,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 3,
                          }}
                        >
                          <div
                            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}
                          >
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 800,
                                color: phaseColor,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {phaseIcon} {phaseLabel}
                            </span>
                            <span style={{ fontSize: 10, flexShrink: 0 }} title={note}>
                              {statusIcon}
                            </span>
                          </div>
                          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                            Нед {b.ref.startWeek}–{b.ref.startWeek + b.ref.weeks - 1}
                          </span>
                          <span
                            style={{
                              fontSize: 9,
                              color: 'var(--text, #f8fafc)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {kindLabel} · {note}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {/* 📸 Снапшоты сборки года: сравнение и восстановление */}
              {scenarioList.length > 0 && (
                <div style={{ marginTop: 6, fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.6 }}>
                  {scenarioList.map((s) => (
                    <div
                      key={s.id}
                      style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap', padding: '2px 0' }}
                    >
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        📸 {s.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => compareScenario(s.id)}
                        style={{ ...BTN_GHOST, fontSize: 9, padding: '2px 6px', minHeight: 44 }}
                        title="Сравнить с текущим планом"
                      >
                        ⇄ Сравнить
                      </button>
                      <button
                        type="button"
                        onClick={() => restoreScenario(s.id)}
                        style={{ ...BTN_GHOST, fontSize: 9, padding: '2px 6px', minHeight: 44, minWidth: 44 }}
                        title="Восстановить этот снапшот"
                      >
                        📥
                      </button>
                      <button
                        type="button"
                        onClick={() => dropScenario(s.id)}
                        style={{ ...BTN_GHOST, fontSize: 9, padding: '2px 6px', minHeight: 44, minWidth: 44 }}
                        title="Удалить снапшот"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  {scenarioNote && <div style={{ color: 'var(--text, #f8fafc)', marginTop: 2 }}>{scenarioNote}</div>}
                  {scenarioCompare && (
                    <div
                      style={{
                        marginTop: 4,
                        padding: 6,
                        borderRadius: 8,
                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                      className="macrocycle-scenario-compare-detail"
                    >
                      <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--accent, #00e68a)', marginBottom: 3 }}>
                        ⇄ {scenarioCompare.label} — блоки:
                      </div>
                      {scenarioCompare.diffs.length === 0 && (
                        <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>идентичны — изменений нет</div>
                      )}
                      {scenarioCompare.diffs.map((d) => (
                        <div key={d.blockKey} style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
                          <span style={{ fontWeight: 700, color: 'var(--text, #f8fafc)' }}>Нед {d.startWeek}:</span>{' '}
                          {d.phase}
                          {d.kindA && d.kindB && (
                            <span>
                              {' '}
                              · {d.kindA}→{d.kindB}
                            </span>
                          )}
                          {d.statusA && d.statusB && (
                            <span>
                              {' '}
                              · {d.statusA}→{d.statusB}
                            </span>
                          )}
                          {d.configChanged && d.configFields && d.configFields.length > 0 && (
                            <div style={{ marginLeft: 10, color: 'var(--warning, #ffa502)' }}>
                              {d.configFields.map((f) => (
                                <div key={f.field}>
                                  ⚙ {f.label}: {f.a} → {f.b}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {/* ⚙️ Настройки выбранного блока (конструктор/цикл/сплит/taper/пик) */}
              {annualPlan &&
                selectedBlockIdx >= 0 &&
                selectedBlockIdx < annualPlan.blocks.length &&
                (() => {
                  const b = annualPlan.blocks[selectedBlockIdx];
                  const taperCfg = b.config.taper;
                  const recommended = recommendKindForPhase(b.ref.phase, isBB ? 'bb' : 'pl');
                  const otherBlocks = annualPlan.blocks.filter((x) => x.ref.blockKey !== b.ref.blockKey);
                  const kindOptions: { id: AnnualBlockKind; label: string }[] = [
                    { id: 'PL', label: 'ПЛ (СРЦ-цикл)' },
                    { id: 'BB', label: 'ББ (ББ-авто)' },
                    { id: 'ARM', label: '💪 Арм (арм-авто)' },
                    { id: 'MANUAL', label: '✍ Ручной' },
                  ];
                  const templateBlocks = annualPlan.blocks.filter(
                    (x) => x.ref.blockKey !== b.ref.blockKey && x.status === 'built' && x.result?.weeks?.length,
                  );
                  return (
                    <div
                      style={{
                        marginTop: 6,
                        padding: 8,
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                      className="macrocycle-annual-block-config"
                    >
                      <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--accent, #00e68a)', marginBottom: 4 }}>
                        ⚙️ Блок: нед {b.ref.startWeek}–{b.ref.startWeek + b.ref.weeks - 1} · {b.ref.phase}
                        {recommended !== b.ref.kind && (
                          <button
                            type="button"
                            onClick={() => applyAnnualKind(b.ref.blockKey, recommended)}
                            style={{
                              marginLeft: 6,
                              padding: '2px 6px',
                              borderRadius: 8,
                              fontSize: 9,
                              fontWeight: 700,
                              minHeight: 44,
                              cursor: 'pointer',
                              border: '1px dashed var(--success, #22c55e)',
                              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                              color: 'var(--success, #22c55e)',
                            }}
                            title="Рекомендуемый конструктор по фазе года"
                          >
                            💡 Рекомендуем: {recommended === 'PL' ? 'ПЛ' : recommended === 'BB' ? 'ББ' : 'ручной'}
                          </button>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
                        {kindOptions.map((k) => (
                          <button
                            key={k.id}
                            type="button"
                            onClick={() => applyAnnualKind(b.ref.blockKey, k.id)}
                            style={{
                              padding: '4px 8px',
                              borderRadius: 8,
                              fontSize: 10,
                              fontWeight: 700,
                              minHeight: 44,
                              cursor: 'pointer',
                              border:
                                b.ref.kind === k.id
                                  ? '1px solid var(--accent)'
                                  : '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                              background:
                                b.ref.kind === k.id ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'transparent',
                              color: b.ref.kind === k.id ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                            }}
                          >
                            {k.label}
                          </button>
                        ))}
                      </div>
                      {/* ➕ Кросс-направление: вставить цикл другого конструктора (ПЛ←→ББ) */}
                      <div
                        style={{
                          marginTop: 6,
                          padding: 8,
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                          border: '1px dashed var(--border-strong, rgba(255,255,255,0.16))',
                        }}
                      >
                        <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.5, marginBottom: 4 }}>
                          ➕ Вставить цикл другого направления: в ПЛ-год можно поставить ББ-цикл (масса/сушка), в ББ-год
                          — ПЛ-цикл из каталога.
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {b.ref.kind !== 'BB' && (
                            <button
                              type="button"
                              onClick={() => setCrossPick({ key: b.ref.blockKey, kind: 'bb' })}
                              style={{
                                ...BTN_GHOST,
                                fontSize: 10,
                                padding: '4px 10px',
                                minHeight: 44,
                                borderColor: 'var(--success, #22c55e)',
                                color: 'var(--success, #22c55e)',
                              }}
                              title="Блок будет собран ББ-конструктором (масса/сушка)"
                            >
                              🏋️ ББ-цикл (масса/сушка)
                            </button>
                          )}
                          {b.ref.kind !== 'PL' && (
                            <button
                              type="button"
                              onClick={() => setCrossPick({ key: b.ref.blockKey, kind: 'pl' })}
                              style={{
                                ...BTN_GHOST,
                                fontSize: 10,
                                padding: '4px 10px',
                                minHeight: 44,
                                borderColor: 'var(--info, #1e90ff)',
                                color: 'var(--info)',
                              }}
                              title="Выбрать ПЛ-цикл из каталога СРЦ"
                            >
                              🏋️ ПЛ-цикл из каталога
                            </button>
                          )}
                        </div>
                        {crossPick &&
                          crossPick.key === b.ref.blockKey &&
                          (crossPick.kind === 'bb' ? (
                            <div style={{ marginTop: 6 }}>
                              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
                                Какой ББ-цикл вставить в этот блок?
                              </div>
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                {(
                                  [
                                    ['mass', 'Масса'],
                                    ['cut', 'Сушка'],
                                    ['hypertrophy', 'Гипертрофия'],
                                    ['strength_mass', 'Сила+масса'],
                                  ] as [string, string][]
                                ).map(([goal, label]) => (
                                  <button
                                    key={goal}
                                    type="button"
                                    onClick={() => {
                                      applyAnnualCross(b.ref.blockKey, 'BB', {
                                        goal,
                                        cycleId: undefined,
                                        splitPattern: undefined,
                                      });
                                      setCrossPick(null);
                                    }}
                                    style={{
                                      padding: '5px 10px',
                                      borderRadius: 8,
                                      fontSize: 10,
                                      fontWeight: 700,
                                      minHeight: 44,
                                      cursor: 'pointer',
                                      border: '1px solid var(--success, #22c55e)',
                                      background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                      color: 'var(--success, #22c55e)',
                                    }}
                                  >
                                    {label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <div style={{ marginTop: 6 }}>
                              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
                                Какой ПЛ-цикл из каталога вставить?
                              </div>
                              <PopupSelect
                                label="ПЛ-цикл из каталога"
                                value=""
                                options={LMS_CYCLES.filter(
                                  (c) => normalizeCycleDirection(c.meta.direction) === 'strength',
                                ).map((c) => ({
                                  id: c.meta.id,
                                  label: c.meta.title,
                                  desc: `${macroLevelRu(c.meta.level)} · ${c.meta.sessionsPerWeek} д/нед · ${c.meta.weeks} нед`,
                                }))}
                                onChange={(v) => {
                                  if (v) {
                                    applyAnnualCross(b.ref.blockKey, 'PL', {
                                      cycleId: v,
                                      goal: undefined,
                                      splitPattern: undefined,
                                    });
                                    setCrossPick(null);
                                  }
                                }}
                              />
                            </div>
                          ))}
                      </div>
                      {b.ref.kind === 'PL' && (
                        <div
                          style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}
                        >
                          <PopupSelect
                            label="СРЦ-цикл блока"
                            value={b.config.cycleId ?? b.ref.cycleId ?? ''}
                            hint="Цикл СРЦ для блока; «— авто-цикл по фазе —» — подбор по фазе при сборке"
                            options={[
                              { id: '', label: '— авто-цикл по фазе —', desc: '' },
                              ...LMS_CYCLES.map((c) => ({
                                id: c.meta.id,
                                label: c.meta.title,
                                desc: `${macroLevelRu(c.meta.level)} · ${c.meta.sessionsPerWeek} д/нед · ${c.meta.weeks} нед`,
                              })),
                            ]}
                            onChange={(v) =>
                              applyAnnualConfig(b.ref.blockKey, { cycleId: v || undefined, cycleConsent: undefined })
                            }
                          />
                          <button
                            type="button"
                            aria-pressed={!!b.config.cycleConsent}
                            onClick={() =>
                              applyAnnualConfig(b.ref.blockKey, {
                                cycleConsent: b.config.cycleConsent ? undefined : true,
                              })
                            }
                            style={{
                              ...BTN_GHOST,
                              fontSize: 10,
                              padding: '4px 10px',
                              minHeight: 44,
                              borderColor: b.config.cycleConsent
                                ? 'var(--success, #22c55e)'
                                : 'var(--border-strong, rgba(255,255,255,0.16))',
                              color: b.config.cycleConsent ? 'var(--success, #22c55e)' : 'var(--text, #f8fafc)',
                            }}
                            title="Разрешить производную подгонку длины цикла; исходный цикл останется неизменным"
                          >
                            {b.config.cycleConsent ? '✓ Изменение длины разрешено' : '⚠ Нужно согласие на длину цикла'}
                          </button>
                        </div>
                      )}
                      {b.ref.kind === 'ARM' &&
                        (() => {
                          // Потребитель suggest-моста: совет именного арм-цикла по фазе
                          // блока + селект. Конфиг уходит в buildArmBlock (цикл реально
                          // строится, R4-passthrough); пусто — generic-план как раньше.
                          let sugg: { cycleId: string; note: string } | null = null;
                          try {
                            const ph = String(b.ref.phase || '');
                            const mapped =
                              ph === 'strength'
                                ? 'strength'
                                : ph === 'peak' || ph === 'competition'
                                  ? 'peaking'
                                  : ph === 'transition'
                                    ? 'transition'
                                    : 'base';
                            sugg = annualBlockCycleSuggestion(mapped as 'base' | 'strength' | 'peaking' | 'transition');
                          } catch {
                            sugg = null;
                          }
                          // Чужая ПЛ-метка (напр. cycle-16 после смены конструктора) — не арм-цикл:
                          // селект её не показывает, совет не прячется, билдер неизвестные id игнорит.
                          const cur = ARM_CYCLE_LIBRARY.some((c) => c.id === b.config.cycleId)
                            ? (b.config.cycleId as string)
                            : '';
                          return (
                            <div
                              style={{
                                display: 'flex',
                                gap: 4,
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                marginBottom: 4,
                              }}
                            >
                              <PopupSelect
                                label="Арм-цикл блока"
                                value={cur}
                                hint="Именной цикл (StrengthLog/СРЦ №4/CoC/...) для блока; пусто — generic-план"
                                options={[
                                  { id: '', label: '— generic-план —', desc: '' },
                                  ...ARM_CYCLE_LIBRARY.map((c) => ({
                                    id: c.id,
                                    label: c.name,
                                    desc: `${c.weeks} нед · ${c.daysPerWeek}×/нед`,
                                  })),
                                ]}
                                onChange={(v) =>
                                  applyAnnualConfig(b.ref.blockKey, {
                                    cycleId: v || undefined,
                                    cycleConsent: undefined,
                                  })
                                }
                              />
                              {sugg && !cur && (
                                <span style={{ fontSize: 10, color: 'var(--success, rgb(34,197,94))' }}>
                                  💡 Совет: {sugg.note}{' '}
                                  <button
                                    type="button"
                                    onClick={() => applyAnnualConfig(b.ref.blockKey, { cycleId: sugg!.cycleId })}
                                    style={{
                                      ...BTN_GHOST,
                                      fontSize: 10,
                                      padding: '4px 10px',
                                      minHeight: 44,
                                      borderColor: 'var(--success, rgb(34,197,94))',
                                      color: 'var(--success, rgb(34,197,94))',
                                    }}
                                  >
                                    Применить цикл
                                  </button>
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      {b.ref.kind === 'ARM' && (
                        <div
                          style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}
                        >
                          <PopupSelect
                            label="Дисциплина блока"
                            value={b.config.discipline || 'armwrestling'}
                            hint="Специализация ARM-блока: стол (армрестлинг), гриф (армлифтинг) или гибрид"
                            options={[
                              { id: 'armwrestling', label: 'Армрестлинг', desc: 'Стол: старт, пронация, супинация' },
                              { id: 'armlifting', label: 'Армлифтинг', desc: 'Гриф: rolling thunder, CoC, статика' },
                              { id: 'hybrid', label: 'Гибрид', desc: 'Стол + гриф' },
                            ]}
                            onChange={(v) =>
                              applyAnnualConfig(b.ref.blockKey, {
                                discipline: v as 'armwrestling' | 'armlifting' | 'hybrid',
                              })
                            }
                          />
                          <PopupNumber
                            label="PRO-5 цикл %/нед"
                            value={Number(b.config.cyclePctPerWeek ?? 0)}
                            min={0}
                            max={5}
                            step={0.5}
                            hint="Внутрицикловой % (0 — legacy-коррекция)"
                            onChange={(v) =>
                              applyAnnualConfig(b.ref.blockKey, { cyclePctPerWeek: v > 0 ? Math.min(5, v) : undefined })
                            }
                          />
                          <PopupNumber
                            label="PRO-5 мезо %"
                            value={Number(b.config.mesoRatePct ?? 0)}
                            min={0}
                            max={5}
                            step={0.5}
                            hint="Кросс-мезо ставка (0 — legacy/дефолт)"
                            onChange={(v) =>
                              applyAnnualConfig(b.ref.blockKey, { mesoRatePct: v > 0 ? Math.min(5, v) : undefined })
                            }
                          />
                          <PopupNumber
                            label="PRO-5 hook-кап"
                            value={Number(b.config.hookCapSets ?? 0)}
                            min={0}
                            max={30}
                            step={1}
                            hint="Кап hook-объёма/нед (0 — по умолчанию)"
                            onChange={(v) =>
                              applyAnnualConfig(b.ref.blockKey, { hookCapSets: v > 0 ? Math.round(v) : undefined })
                            }
                          />
                          <button
                            type="button"
                            aria-pressed={!!b.config.rpeParity}
                            aria-label="PRO-5 RIR-паритет"
                            onClick={() =>
                              applyAnnualConfig(b.ref.blockKey, { rpeParity: !b.config.rpeParity ? true : undefined })
                            }
                            style={{
                              ...BTN_GHOST,
                              fontSize: 10,
                              padding: '4px 10px',
                              minHeight: 44,
                              borderColor: b.config.rpeParity
                                ? 'var(--success, rgb(34,197,94))'
                                : 'var(--border-strong, rgba(255,255,255,0.16))',
                              color: b.config.rpeParity
                                ? 'var(--success, rgb(34,197,94))'
                                : 'var(--text, rgb(248,250,252))',
                            }}
                          >
                            📊 RIR-паритет{b.config.rpeParity ? ' ✓' : ''}
                          </button>
                        </div>
                      )}
                      {b.ref.kind === 'ARM' &&
                        (() => {
                          // Профиль, который реально уходит в блок: явный config (если
                          // задан) важнее снимка профиля, иначе — снимок из настроек.
                          const snap = currentArmProfile();
                          const age = b.config.ageYears ?? snap?.ageYears;
                          const sleep = b.config.sleepHours ?? snap?.sleepHours;
                          const stress = b.config.stressLevel ?? snap?.stressLevel;
                          const parts: string[] = [];
                          if (age != null) parts.push(`возраст ${age}`);
                          if (sleep != null) parts.push(`сон ${sleep} ч`);
                          if (stress != null) parts.push(`стресс ${stress}/10`);
                          if (parts.length === 0) return null;
                          return (
                            <div
                              data-arm="arm-profile"
                              style={{
                                fontSize: 10,
                                color: 'var(--text, rgb(248,250,252))',
                                marginBottom: 4,
                                lineHeight: 1.4,
                              }}
                            >
                              {`профиль: ${parts.join(' · ')}`}
                            </div>
                          );
                        })()}
                      {b.ref.kind === 'BB' && (
                        <div
                          style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}
                        >
                          <PopupSelect
                            label="Сплит блока"
                            value={b.config.splitPattern ?? ''}
                            hint="Сплит ББ-блока; «— авто-сплит —» — подбор по фазе при сборке"
                            options={[
                              { id: '', label: '— авто-сплит —', desc: '' },
                              ...SPLIT_PATTERNS.map((p) => ({ id: p.id, label: p.name, desc: '' })),
                            ]}
                            onChange={(v) => applyAnnualConfig(b.ref.blockKey, { splitPattern: v || undefined })}
                          />
                          <PopupSelect
                            label="Цель блока"
                            value={b.config.goal ?? ''}
                            hint="Цель ББ-блока; «— цель по фазе —» — по фазе макроцикла"
                            options={[
                              { id: '', label: '— цель по фазе —', desc: '' },
                              { id: 'mass', label: 'Масса', desc: '' },
                              { id: 'cut', label: 'Сушка', desc: '' },
                              { id: 'recomp', label: 'Рекомпозиция', desc: '' },
                              { id: 'maintenance', label: 'Поддержание', desc: '' },
                              { id: 'strength_mass', label: 'Сила + масса', desc: '' },
                            ]}
                            onChange={(v) => applyAnnualConfig(b.ref.blockKey, { goal: v || undefined })}
                          />
                          <button
                            type="button"
                            aria-pressed={!!b.config.peakWeek}
                            aria-label="Пик-неделя"
                            onClick={() =>
                              applyAnnualConfig(b.ref.blockKey, {
                                peakWeek: !b.config.peakWeek,
                                peakConfig: !b.config.peakWeek ? b.config.peakConfig : undefined,
                              })
                            }
                            style={{
                              ...BTN_GHOST,
                              fontSize: 10,
                              padding: '4px 10px',
                              minHeight: 44,
                              borderColor: b.config.peakWeek
                                ? 'var(--warning, #ffa502)'
                                : 'var(--border-strong, rgba(255,255,255,0.16))',
                              color: b.config.peakWeek ? 'var(--warning, #ffa502)' : 'var(--text, #f8fafc)',
                            }}
                          >
                            🎭 Пик-неделя{b.config.peakWeek ? ' ✓' : ''}
                          </button>
                          <button
                            type="button"
                            aria-pressed={!!b.config.prep}
                            aria-label="Prep-цикл"
                            onClick={() => {
                              if (b.config.prep) {
                                applyAnnualConfig(b.ref.blockKey, { prep: undefined });
                                return;
                              }
                              let cat = 'mens_physique',
                                accent: string[] = [],
                                minimal: string[] = [],
                                minMode = 'reduce_direct_to_floor';
                              try {
                                const stored = JSON.parse(localStorage.getItem('he_prep_cycle_v1') || '{}');
                                if (stored?.cat) cat = String(stored.cat);
                                if (Array.isArray(stored?.accent)) accent = stored.accent;
                                if (Array.isArray(stored?.minimal)) minimal = stored.minimal;
                                if (stored?.minMode) minMode = String(stored.minMode);
                              } catch {
                                /* silent */
                              }
                              const showDate = isoAddDays(isoToday(), b.ref.weeks * 7);
                              applyAnnualConfig(b.ref.blockKey, {
                                prep: {
                                  category: cat,
                                  showDate,
                                  accentMuscles: accent,
                                  minimalMuscles: minimal,
                                  minimalMode: minMode,
                                  taperWeeks: 3,
                                },
                              });
                              setAnnualStatusNote(
                                '🏁 Prep-цикл для блока включён (акценты/минимум из сохранённого Prep-цикла, дата = конец блока). Соберите блок.',
                              );
                            }}
                            style={{
                              ...BTN_GHOST,
                              fontSize: 10,
                              padding: '4px 10px',
                              minHeight: 44,
                              borderColor: b.config.prep
                                ? 'var(--accent-pink, #f472b6)'
                                : 'var(--border-strong, rgba(255,255,255,0.16))',
                              color: b.config.prep ? 'var(--accent-pink, #f472b6)' : 'var(--text, #f8fafc)',
                            }}
                          >
                            🏁 Prep-цикл{b.config.prep ? ' ✓' : ''}
                          </button>
                        </div>
                      )}
                      {b.ref.kind === 'MANUAL' && (
                        <div
                          style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}
                        >
                          <PopupSelect
                            label="Шаблон ручного блока"
                            value={b.config.templateFromBlockKey ?? ''}
                            hint="Шаблон структуры из собранного блока; «— пустой скелет —» — чистые сессии"
                            options={[
                              { id: '', label: '— пустой скелет —', desc: '' },
                              ...templateBlocks.map((t) => ({
                                id: t.ref.blockKey,
                                label: `нед ${t.ref.startWeek}–${t.ref.startWeek + t.ref.weeks - 1} · ${t.ref.phase}`,
                                desc: '',
                              })),
                            ]}
                            onChange={(v) =>
                              applyAnnualConfig(b.ref.blockKey, { templateFromBlockKey: v || undefined })
                            }
                          />
                        </div>
                      )}
                      <div style={{ marginTop: 2 }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          <button
                            type="button"
                            aria-pressed={!!taperCfg?.enabled}
                            onClick={() =>
                              applyAnnualConfig(b.ref.blockKey, {
                                taper: { ...(taperCfg ?? { weeks: 2, mode: 'classic' }), enabled: !taperCfg?.enabled },
                              })
                            }
                            style={{
                              ...BTN_GHOST,
                              fontSize: 10,
                              padding: '4px 10px',
                              minHeight: 44,
                              borderColor: taperCfg?.enabled
                                ? 'var(--warning, #ffa502)'
                                : 'var(--border-strong, rgba(255,255,255,0.16))',
                              color: taperCfg?.enabled ? 'var(--warning, #ffa502)' : 'var(--text, #f8fafc)',
                            }}
                          >
                            📉 Taper внутри блока{taperCfg?.enabled ? ` (${taperCfg.weeks ?? 2} нед) ✓` : ''}
                          </button>
                          <div style={{ marginLeft: 'auto', display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {b.ref.kind === 'BB' && b.status === 'built' && Boolean(b.result) && (
                              <button
                                type="button"
                                onClick={() => {
                                  try {
                                    // P0-1: после перезагрузки bbPlan не хранится (компактное хранение) —
                                    // пересобираем блок (движок детерминирован) и берём свежий снапшот.
                                    let bbPlan = b.result?.bbPlan ?? null;
                                    if (!bbPlan && b.result?.editedFromProgram && b.result.weeks?.length) {
                                      bbPlan = bbPlanFromUserWeeks(b.result.weeks, b.config.level ?? effLevel);
                                    }
                                    if (!bbPlan) {
                                      const src = currentMacroSource();
                                      const planForRebuild = loadAnnualTrainingPlan() ?? annualPlanFromMacro(src!);
                                      const rebuilt = src
                                        ? buildAnnualBlock(
                                            planForRebuild.blocks.find((x) => x.ref.blockKey === b.ref.blockKey) ??
                                              planForRebuild.blocks[0],
                                            planForRebuild,
                                            src,
                                            { daysPerWeek: 4, level: effLevel, strictCycleConsent: true },
                                          )
                                        : null;
                                      bbPlan = rebuilt?.result?.bbPlan ?? null;
                                      if (rebuilt?.status !== 'built' || !bbPlan) {
                                        setAnnualStatusNote(
                                          '⚠ Не удалось пересобрать блок для передачи — «⚙️ Собрать блок» и повторите',
                                        );
                                        return;
                                      }
                                    }
                                    localStorage.setItem(
                                      'he_bb_plan_saved',
                                      JSON.stringify({ plan: bbPlan, date: new Date().toISOString() }),
                                    );
                                    // Контекст передачи блока: ББ-авто предзаполняет шаг «🏁 Contest prep».
                                    localStorage.setItem(
                                      'he_bb_plan_saved_ctx',
                                      JSON.stringify({
                                        blockKey: b.ref.blockKey,
                                        phase: b.ref.phase,
                                        weeks: b.ref.weeks,
                                        peakWeek: !!b.config.peakWeek,
                                        peakConfig: b.config.peakConfig ?? null,
                                        taper: b.config.taper ?? null,
                                        // Аудит навигации 2026-11: метка времени передачи.
                                        // ББ-авто предзаполняет «🏁 Contest prep» только по
                                        // свежему контексту (иначе старый хвост в хранилище
                                        // выглядел как самопроизвольный переход в тапер).
                                        ts: Date.now(),
                                      }),
                                    );
                                    window.dispatchEvent(new CustomEvent('he-bb-plan-saved'));
                                    setAnnualStatusNote(
                                      '🚀 Блок передан в ББ-авто — откройте шаг «План»' +
                                        (b.config.peakWeek ? ' (пик-неделя предзаполнена в «🏁 Contest prep»)' : ''),
                                    );
                                  } catch {
                                    setAnnualStatusNote('⚠ Не удалось передать блок в ББ-авто');
                                  }
                                }}
                                style={{ ...BTN_GHOST, fontSize: 10, padding: '4px 10px', minHeight: 44 }}
                                title="Передать собранный BBPlan блока в ББ-авто (шаг «План»)"
                              >
                                🚀 В ББ-авто
                              </button>
                            )}
                            {b.ref.kind === 'PL' && b.status === 'built' && (b.config.cycleId ?? b.ref.cycleId) && (
                              <button
                                type="button"
                                onClick={() => {
                                  const cycleId = b.config.cycleId ?? b.ref.cycleId;
                                  if (cycleId && onApplyCycle) {
                                    onApplyCycle(cycleId, b.ref.weeks);
                                    setAnnualStatusNote('✓ СРЦ-цикл блока передан в ПЛ-авто');
                                  } else {
                                    setAnnualStatusNote('⚠ Применение цикла недоступно в этом контексте');
                                  }
                                }}
                                style={{ ...BTN_GHOST, fontSize: 10, padding: '4px 10px', minHeight: 44 }}
                                title="Передать СРЦ-цикл блока в ПЛ-авто (построить план)"
                              >
                                ✓ В ПЛ-авто
                              </button>
                            )}
                            {b.ref.kind === 'BB' && (
                              <button
                                type="button"
                                onClick={() => importBbSavedIntoBlock(b.ref.blockKey)}
                                style={{ ...BTN_GHOST, fontSize: 10, padding: '4px 10px', minHeight: 44 }}
                                title="Импортировать последний сохранённый план из ББ-авто (he_bb_plan_saved) в этот блок"
                              >
                                📥 Из ББ-авто
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => runAnnualBuild('editor')}
                              style={{ ...BTN_GHOST, fontSize: 10, padding: '4px 10px', minHeight: 44 }}
                              title="Открыть собранный блок в ручном конструкторе; после сохранения изменения вернутся в блок"
                            >
                              ✍ В редактор
                            </button>
                          </div>
                        </div>
                        {taperCfg?.enabled && (
                          <div
                            style={{
                              marginTop: 6,
                              padding: 8,
                              borderRadius: 'var(--ath-radius-sm, 10px)',
                              background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            }}
                          >
                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                                gap: 6,
                              }}
                            >
                              <PopupNumber
                                label="Недель тапера"
                                value={taperCfg.weeks ?? 2}
                                min={1}
                                max={4}
                                suffix=" нед"
                                hint="Реальная taper-кривая (Bosquet / ПЛ-пик / про / Classic WF) на финале блока"
                                onChange={(v) =>
                                  applyAnnualConfig(b.ref.blockKey, {
                                    taper: { ...taperCfg, weeks: Math.max(1, Math.min(4, Math.round(v))) },
                                  })
                                }
                              />
                              {b.ref.kind === 'PL' && (
                                <>
                                  <PopupSelect
                                    label="Раскладка тапера"
                                    value={taperCfg.mode ?? 'classic'}
                                    options={(['classic', 'pl', 'pro', 'wf'] as TaperMode[]).map((m) => ({
                                      id: m,
                                      label: TAPER_MODE_LABELS[m],
                                    }))}
                                    hint="Канон lms-taper.engine: классика — разгрузка Bosquet; ПЛ-пик — интенсификация 90/95/100%; про — усталость-зависимая кривая; Classic WF"
                                    onChange={(v) =>
                                      applyAnnualConfig(b.ref.blockKey, { taper: { ...taperCfg, mode: v } })
                                    }
                                  />
                                  <PopupSelect
                                    label="Весовая цель"
                                    value={taperCfg.weightGoal ?? 'auto'}
                                    options={(['auto', 'lose', 'gain', 'maintain'] as TaperWeightGoal[]).map((g) => ({
                                      id: g,
                                      label: TAPER_WEIGHT_GOAL_LABELS[g],
                                    }))}
                                    hint="Сгонка к категории — объём кривой ×0.9; набор/стабильный — полный объём"
                                    onChange={(v) =>
                                      applyAnnualConfig(b.ref.blockKey, { taper: { ...taperCfg, weightGoal: v } })
                                    }
                                  />
                                </>
                              )}
                            </div>
                            {b.ref.kind === 'PL' && (
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                                <button
                                  type="button"
                                  aria-pressed={!!taperCfg.mockMeet}
                                  onClick={() =>
                                    applyAnnualConfig(b.ref.blockKey, {
                                      taper: { ...taperCfg, mockMeet: !taperCfg.mockMeet },
                                    })
                                  }
                                  style={{
                                    ...BTN_GHOST,
                                    fontSize: 10,
                                    padding: '4px 10px',
                                    minHeight: 44,
                                    borderColor: taperCfg.mockMeet
                                      ? 'var(--accent-purple, #a78bfa)'
                                      : 'var(--border-strong, rgba(255,255,255,0.16))',
                                    color: taperCfg.mockMeet ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                                  }}
                                >
                                  🎯 Mock meet (прикиды){taperCfg.mockMeet ? ' ✓' : ''}
                                </button>
                                <button
                                  type="button"
                                  aria-pressed={!!taperCfg.postMeet}
                                  onClick={() =>
                                    applyAnnualConfig(b.ref.blockKey, {
                                      taper: { ...taperCfg, postMeet: !taperCfg.postMeet },
                                    })
                                  }
                                  style={{
                                    ...BTN_GHOST,
                                    fontSize: 10,
                                    padding: '4px 10px',
                                    minHeight: 44,
                                    borderColor: taperCfg.postMeet
                                      ? 'var(--success, #22c55e)'
                                      : 'var(--border-strong, rgba(255,255,255,0.16))',
                                    color: taperCfg.postMeet ? 'var(--success, #22c55e)' : 'var(--text, #f8fafc)',
                                  }}
                                >
                                  🔄 Пост-старт{taperCfg.postMeet ? ' ✓' : ''}
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      {(() => {
                        // 📉 Отображение taper/пик-недель блока (как в ББ-авто «Недели taper»).
                        const weeks = b.result?.weeks;
                        if (!weeks || weeks.length === 0) return null;
                        const rows = weeks.filter((w) => {
                          const hasTaper = w.sessions.some((s) =>
                            s.blocks.some(
                              (bl) => bl.note?.includes('[annual-taper:') || bl.note?.includes('[annual-pl-taper:'),
                            ),
                          );
                          const isPeak = (w as { phase?: string }).phase === 'peaking';
                          return hasTaper || isPeak || w.deload;
                        });
                        if (rows.length === 0) return null;
                        return (
                          <div style={{ marginTop: 6 }}>
                            <div
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                color: 'var(--accent-pink, #f472b6)',
                                marginBottom: 4,
                              }}
                            >
                              📉 Недели taper (тренировочный цикл в плане)
                            </div>
                            <div style={{ overflowX: 'auto' }}>
                              <table style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse', minWidth: 420 }}>
                                <thead>
                                  <tr style={{ color: 'var(--text, #f8fafc)', textAlign: 'left' }}>
                                    <th style={{ padding: '4px 6px' }}>Нед</th>
                                    <th style={{ padding: '4px 6px' }}>Фаза</th>
                                    <th style={{ padding: '4px 6px', textAlign: 'right' }}>Сетов</th>
                                    <th style={{ padding: '4px 6px', textAlign: 'right' }}>RIR</th>
                                    <th style={{ padding: '4px 6px' }}>Нагрузка</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {rows.map((w) => {
                                    const totalSets = w.sessions.reduce(
                                      (a, s) => a + s.blocks.reduce((bb, blk) => bb + blk.sets.length, 0),
                                      0,
                                    );
                                    const rirs = w.sessions
                                      .flatMap((s) => s.blocks.flatMap((blk) => blk.sets.map((st) => Number(st.rir))))
                                      .filter(Number.isFinite);
                                    const rirMin = rirs.length ? Math.min(...rirs) : 3;
                                    const firstBlock = w.sessions[0]?.blocks?.[0];
                                    const isPeak = (w as { phase?: string }).phase === 'peaking';
                                    const phaseLabel = isPeak ? '🎭 Пик-неделя' : w.deload ? '📉 Делод' : '📉 Тапер';
                                    const phaseColor = isPeak
                                      ? 'var(--accent-pink, #f472b6)'
                                      : 'var(--accent-pink, #f472b6)';
                                    return (
                                      <tr
                                        key={w.week}
                                        style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}
                                      >
                                        <td style={{ padding: '4px 6px', fontWeight: 700 }}>{w.week}</td>
                                        <td style={{ padding: '4px 6px', color: phaseColor, fontWeight: 700 }}>
                                          {phaseLabel}
                                        </td>
                                        <td style={{ padding: '4px 6px', textAlign: 'right' }}>{totalSets}</td>
                                        <td style={{ padding: '4px 6px', textAlign: 'right' }}>{rirMin}–4</td>
                                        <td style={{ padding: '4px 6px', color: 'var(--text, #f8fafc)' }}>
                                          {firstBlock
                                            ? `${firstBlock.exerciseName}${firstBlock.sets?.[0]?.weight ? ` · ${firstBlock.sets[0].weight} кг` : ''}`
                                            : 'памп/отдых'}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                            <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 3 }}>
                              Объём снижается, веса сохраняются, RIR 2–4, без отказа и новых упражнений. Изменения
                              настроек выше пересобирают эти недели.
                            </div>
                          </div>
                        );
                      })()}
                      {otherBlocks.length > 0 && (
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
                          <PopupSelect
                            label="⧉ Копировать настройки из блока…"
                            value=""
                            hint="Скопировать конструктор/конфиг (цикл, сплит, taper, пик, шаблон) из другого блока"
                            options={otherBlocks.map((x) => ({
                              id: x.ref.blockKey,
                              label: `нед ${x.ref.startWeek}–${x.ref.startWeek + x.ref.weeks - 1} · ${x.ref.phase} · ${x.ref.kind === 'PL' ? 'ПЛ' : x.ref.kind === 'BB' ? 'ББ' : x.ref.kind === 'ARM' ? '💪 Арм' : '✍'}`,
                              desc: '',
                            }))}
                            onChange={(v) => {
                              if (v) copyBlockFrom(v);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}
              {annualStatusNote && (
                <div
                  role="status"
                  style={{
                    marginTop: 6,
                    padding: '8px 10px',
                    borderRadius: 8,
                    fontSize: 11,
                    lineHeight: 1.5,
                    background: annualStatusNote.startsWith('⚠')
                      ? 'var(--warn-soft, rgba(255,165,2,0.14))'
                      : 'var(--accent-soft, rgba(0,230,138,0.14))',
                    border: `1px solid ${annualStatusNote.startsWith('⚠') ? 'var(--warning, #ffa502)' : 'var(--accent-line, rgba(0,230,138,0.45))'}`,
                    color: annualStatusNote.startsWith('⚠') ? 'var(--warning, #ffa502)' : 'var(--accent, #00e68a)',
                  }}
                >
                  {annualStatusNote}
                </div>
              )}
            </BbCard>
          )}

          {/* 📖 Обоснование (rationale) — тренерская карточка на русском */}
          {(isBB ? bbMacro : macro) &&
            (() => {
              const src = isBB
                ? (bbMacro as unknown as {
                    blocks: Array<{
                      phase: string;
                      weeks: number;
                      weekOffset: number;
                      description?: string;
                      cycleId?: string;
                    }>;
                    totalWeeks: number;
                    trainingFocus?: string;
                    rationale: string[];
                  })
                : (macro as unknown as {
                    blocks: Array<{
                      phase: string;
                      weeks: number;
                      weekOffset: number;
                      description?: string;
                      cycleId?: string;
                    }>;
                    totalWeeks: number;
                    rationale: string[];
                  });
              const rationale = src.rationale ?? [];
              const coachByPhase: Record<string, string> = {
                endurance:
                  'базовая выносливость и техника: нарабатываем объём, укрепляем связки и суставы, готовим тело к более тяжёлой работе',
                strength: 'силовой блок: растим рабочие веса и адаптируем нервную систему к максимальным усилиям',
                peak: 'пик формы: концентрируемся на готовности к старту, снижаем утомление, сохраняем интенсивность',
                competition: 'старт: выход на пик к дате соревнования, контроль веса и психологическая настройка',
                transition:
                  'восстановление: снимаем объём, даём организму перестроиться и не допускаем перетренированности',
                hypertrophy: 'гипертрофия: объёмная работа в целевом диапазоне повторов для роста мышечной массы',
                contest_prep: 'сушка: дефицит калорий при сохранении мышечной ткани, подготовка к сцене',
              };
              return (
                <div
                  className="macrocycle-rationale"
                  style={{
                    marginTop: 12,
                    padding: 12,
                    borderRadius: 'var(--ath-radius, 14px)',
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 18 }}>📖</span>
                    <div>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: 'var(--accent, #00e68a)',
                          textTransform: 'uppercase',
                          letterSpacing: 0.4,
                        }}
                      >
                        Обоснование плана
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                        Тренерская логика года — почему он устроен именно так
                      </div>
                    </div>
                  </div>
                  <div
                    style={{
                      marginTop: 8,
                      padding: 8,
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                      🎯 Периодизация на {src.totalWeeks} нед
                      {isBB ? ` · фокус: ${(src as { trainingFocus?: string }).trainingFocus ?? 'гипертрофия'}` : ''}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.55, marginTop: 3 }}>
                      Год — это последовательность фаз, где каждая готовит фундамент для следующей. Тренировочный стимул
                      меняется, а разгрузочные периоды защищают от перетренированности и накопления усталости — так
                      прогресс становится устойчивым, а не «взрывным и с откатом».
                    </div>
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
                      🗓 Фазы и их роль
                    </div>
                    {src.blocks.map((b, i) => {
                      const phase = b.phase as string;
                      const label = isBB
                        ? (BB_PHASE_LABEL_RU[phase as BBMacroPhase] ?? phase)
                        : (PHASE_LABEL_RU[phase as MacroPhase] ?? phase);
                      const color = isBB
                        ? (BB_PHASE_COLOR[phase as BBMacroPhase] ?? 'var(--text-muted, rgba(248,250,252,0.58))')
                        : (PHASE_COLOR[phase as MacroPhase] ?? 'var(--text-muted, rgba(248,250,252,0.58))');
                      const icon = isBB
                        ? (BB_PHASE_ICON[phase as BBMacroPhase] ?? '')
                        : (PHASE_ICON[phase as MacroPhase] ?? '');
                      return (
                        <div
                          key={i}
                          style={{
                            display: 'flex',
                            gap: 8,
                            alignItems: 'flex-start',
                            padding: '5px 0',
                            borderTop: i === 0 ? 'none' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          }}
                        >
                          <span style={{ fontSize: 13, width: 18, textAlign: 'center', flexShrink: 0 }}>{icon}</span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 10.5, fontWeight: 700, color }}>
                              {label} · нед {b.weekOffset}–{b.weekOffset + b.weeks - 1}
                              {b.cycleId ? ' · цикл' : ''}
                            </div>
                            <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
                              {coachByPhase[phase] ?? 'период плана'}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
                      ✅ Что учтено в расчёте
                    </div>
                    {rationale.length > 0 ? (
                      rationale.map((r, i) => (
                        <div
                          key={i}
                          style={{
                            fontSize: 10,
                            color: 'var(--text, #f8fafc)',
                            lineHeight: 1.55,
                            padding: '2px 0 2px 14px',
                            position: 'relative',
                          }}
                        >
                          <span
                            style={{
                              position: 'absolute',
                              left: 2,
                              top: 4,
                              color: 'var(--accent, #00e68a)',
                              fontSize: 10,
                            }}
                          >
                            ▸
                          </span>
                          {r}
                        </div>
                      ))
                    ) : (
                      <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                        Обоснование появится после построения макроцикла.
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

          {/* ❤️ Кардио: привязанный CardioCycle (ссылка в macrocycle.cardioCycleId) */}
          {(isBB ? bbMacro : macro) &&
            (() => {
              const src = isBB ? bbMacro! : macro!;
              const total = Math.max(1, src.totalWeeks);
              return (
                <div
                  style={{
                    marginTop: 12,
                    padding: 10,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                  className="macro-cardio-layer"
                >
                  <SectionHead icon="❤️" title="Кардио" />
                  {(() => {
                    const cardioId = (src as { cardioCycleId?: string }).cardioCycleId;
                    if (!cardioId)
                      return (
                        <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                          Кардио-цикл не привязан. Постройте цикл в конструкторе кардио и привяжите его (🔗 Интеграции →
                          годовой план).
                        </div>
                      );
                    const cardio = loadCardioCycles().find((c) => c.id === cardioId);
                    if (!cardio) {
                      return (
                        <div style={{ marginTop: 8, fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                          ❤️ Кардио привязано ({cardioId}), но цикл не найден в библиотеке.
                        </div>
                      );
                    }
                    const cs = cardioCycleSummary(cardio);
                    const cardioPhaseColor: Record<string, string> = {
                      base: 'var(--success, #22c55e)',
                      build: 'var(--info, #1e90ff)',
                      maintenance: 'var(--accent-purple, #a78bfa)',
                      contest_prep: 'var(--warning, #ffa502)',
                      taper: 'var(--warning, #ffa502)',
                      peak: 'var(--danger, #ff4757)',
                      transition: 'var(--text-muted, rgba(248,250,252,0.58))',
                    };
                    const cw = cardio.weeks.find(
                      (x) => x.week === Math.min(cardio.totalWeeks, Math.max(1, currentWeekIdx)),
                    );
                    return (
                      <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                          <span style={{ fontWeight: 700 }}>❤️ Кардио: {cardio.name}</span>
                          <span>
                            {cardio.totalWeeks} нед · {cs.avgMinutesPerWeek} мин/нед · {cs.avgKcalPerWeek} ккал/нед ·{' '}
                            {cs.hiitWeeks} HIIT-нед
                          </span>
                          {cw && (
                            <span style={{ color: 'var(--text, #f8fafc)' }}>
                              📍 сейчас: {CARDIO_PHASE_LABEL_RU[cw.phase]}
                              {cw.deload ? ' · делод' : ''}
                              {cw.taper ? ' · taper' : ''}
                            </span>
                          )}
                        </div>
                        <div style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                          {Array.from({ length: total }, (_, i) => {
                            const w = i + 1;
                            const c = cardio.weeks.find((x) => x.week === w);
                            const active = w === currentWeekIdx;
                            return (
                              <div
                                key={w}
                                title={
                                  c
                                    ? `Нед ${w}: ${CARDIO_PHASE_LABEL_RU[c.phase]} · ${c.totalMinutes} мин`
                                    : `Нед ${w}: вне кардио-цикла`
                                }
                                aria-label={`Нед ${w}: ${c ? CARDIO_PHASE_LABEL_RU[c.phase] : '—'}`}
                                style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: 2,
                                  background: c
                                    ? (cardioPhaseColor[c.phase] ?? 'var(--text-muted, rgba(248,250,252,0.58))')
                                    : 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                  outline: active ? '1.5px solid var(--text, #f8fafc)' : 'none',
                                }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })()}

          {/* 📸 Сценарии года: снапшоты для сравнения планов */}
          {(isBB ? bbMacro : macro) && (
            <div
              style={{
                marginTop: 10,
                padding: 10,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
              className="macrocycle-scenarios"
            >
              <SectionHead
                icon="📸"
                title="Сценарии года"
                right={
                  <button
                    type="button"
                    onClick={() => {
                      const src = isBB ? bbMacro : macro;
                      if (!src) return;
                      setScenarios(saveMacroScenario(`Сценарий ${scenarios.length + 1} · ${src.totalWeeks} нед`, src));
                    }}
                    style={{ ...BTN_GHOST, padding: '4px 10px', fontSize: 10, minHeight: 44 }}
                    title="Снимок текущего макроцикла как сценарий"
                  >
                    📸 Снимок
                  </button>
                }
              />
              {scenarios.length === 0 && (
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
                  Сохраните сценарий (например, соревнование в июне), перестройте план (например, сентябрь) — и сравните
                  фазы.
                </div>
              )}
              {scenarios.map((s) => (
                <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <span
                    style={{
                      fontSize: 10,
                      color: 'var(--text, #f8fafc)',
                      flex: 1,
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {s.label}
                  </span>
                  <span style={{ fontSize: 9, color: 'var(--text, #f8fafc)', flexShrink: 0 }}>
                    {new Date(s.ts).toLocaleDateString('ru-RU')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCompareWith(compareWith?.id === s.id ? null : s)}
                    style={{ ...BTN_GHOST, padding: '4px 8px', fontSize: 10, minHeight: 44 }}
                    title="Сравнить с текущим макроциклом"
                  >
                    {compareWith?.id === s.id ? '✕ Закрыть' : '⇄ Сравнить'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Удалить сценарий ${s.label}`}
                    onClick={() => setScenarios(removeMacroScenario(s.id))}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--danger, #ff4757)',
                      cursor: 'pointer',
                      fontSize: 11,
                      padding: 4,
                      minHeight: 44,
                      minWidth: 44,
                      flexShrink: 0,
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
              {compareWith &&
                (() => {
                  const src = isBB ? bbMacro : macro;
                  if (!src) return null;
                  const diffs = compareMacroScenarios(compareWith.data, src);
                  return (
                    <div
                      style={{
                        marginTop: 8,
                        padding: 8,
                        borderRadius: 8,
                        background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                        border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                      }}
                      className="macrocycle-scenario-compare"
                    >
                      <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--accent, #00e68a)', marginBottom: 4 }}>
                        ⇄ {compareWith.label} → текущий ({src.totalWeeks} нед)
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
                        {scenarioSummary(compareWith.data)} → {scenarioSummary(src)}
                      </div>
                      {diffs.map((d) => (
                        <div key={d.phase} style={{ display: 'flex', gap: 6, fontSize: 10, alignItems: 'baseline' }}>
                          <span
                            style={{
                              flex: 1,
                              color: 'var(--text, #f8fafc)',
                              minWidth: 0,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {d.phase}
                          </span>
                          <span style={{ color: 'var(--text, #f8fafc)', flexShrink: 0 }}>
                            {d.weeksA} → {d.weeksB} нед
                          </span>
                          <span
                            style={{
                              fontWeight: 700,
                              flexShrink: 0,
                              color:
                                d.diff > 0
                                  ? 'var(--accent, #00e68a)'
                                  : d.diff < 0
                                    ? 'var(--danger, #ff4757)'
                                    : 'var(--text-muted, rgba(248,250,252,0.58))',
                            }}
                          >
                            {d.diff > 0 ? `+${d.diff}` : d.diff}
                          </span>
                        </div>
                      ))}
                      {(() => {
                        // E4: сравнение кардио-циклов двух сценариев (если оба привязаны и в библиотеке).
                        const caId = (compareWith.data as { cardioCycleId?: string }).cardioCycleId;
                        const cbId = (src as { cardioCycleId?: string }).cardioCycleId;
                        if (!caId || !cbId) return null;
                        const lib = loadCardioCycles();
                        const ca = lib.find((x) => x.id === caId);
                        const cb = lib.find((x) => x.id === cbId);
                        if (!ca || !cb) return null;
                        const cmp = compareCardioCycles(ca, cb);
                        return (
                          <div
                            style={{ marginTop: 4, fontSize: 10, color: 'var(--warning, #ffa502)', fontWeight: 600 }}
                          >
                            ❤️ Кардио: {ca.name} → {cb.name} · {formatCardioComparison(cmp)}
                          </div>
                        );
                      })()}
                    </div>
                  );
                })()}
            </div>
          )}

          {/* 📊 Итог года: фазы с долями и прогресс-барами */}
          {(isBB ? bbMacro : macro) &&
            (() => {
              const src = isBB ? bbMacro! : macro!;
              const total = Math.max(1, src.totalWeeks);
              const comps = src.competitions ?? [];
              const blocks = src.blocks.map((b) => {
                const pct = Math.round((b.weeks / total) * 100);
                const color =
                  'cycleId' in b
                    ? (PHASE_COLOR[b.phase as MacroPhase] ?? 'var(--text-muted, rgba(248,250,252,0.58))')
                    : (BB_PHASE_COLOR[b.phase as BBMacroPhase] ?? 'var(--text-muted, rgba(248,250,252,0.58))');
                const label =
                  'cycleId' in b
                    ? (PHASE_LABEL_RU[b.phase as MacroPhase] ?? b.phase)
                    : (BB_PHASE_LABEL_RU[b.phase as BBMacroPhase] ?? b.phase);
                const icon =
                  'cycleId' in b
                    ? (PHASE_ICON[b.phase as MacroPhase] ?? '')
                    : (BB_PHASE_ICON[b.phase as BBMacroPhase] ?? '');
                const cycleTitle =
                  'cycleId' in b && b.cycleId ? (getCycleById(b.cycleId)?.meta.title ?? b.cycleId) : '';
                const isActive = currentWeekIdx >= b.weekOffset && currentWeekIdx < b.weekOffset + b.weeks;
                return { ...b, pct, color, label, icon, cycleTitle, isActive };
              });
              const activeLabel = blocks.find((b) => b.isActive)?.label ?? null;
              return (
                <div
                  style={{
                    marginTop: 12,
                    padding: 10,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                  className="macrocycle-year-stats"
                >
                  <SectionHead
                    icon="📊"
                    title={`Итог года — ${total} нед`}
                    right={
                      <span style={{ fontSize: 9, color: 'var(--text, #f8fafc)', fontWeight: 600 }}>
                        {comps.length > 0 ? `🏁 ${comps.length} соревн.` : ''}
                        {activeLabel ? ` · 📍 сейчас: ${activeLabel}` : ''}
                      </span>
                    }
                  />
                  {blocks.map((b, i) => (
                    <div
                      key={i}
                      style={{
                        marginBottom: 4,
                        padding: b.isActive ? '4px 6px' : 0,
                        borderRadius: 6,
                        background: b.isActive ? 'var(--surface-2, #181d26)' : 'transparent',
                        border: b.isActive ? `1px solid ${b.color}` : '1px solid transparent',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'baseline',
                          gap: 6,
                          fontSize: 10,
                        }}
                      >
                        <span
                          style={{
                            color: 'var(--text, #f8fafc)',
                            fontWeight: b.isActive ? 800 : 600,
                            flex: 1,
                            minWidth: 0,
                            overflowWrap: 'anywhere',
                            wordBreak: 'break-word',
                          }}
                        >
                          {b.isActive ? '📍 ' : ''}
                          {b.icon} {b.label}
                          {b.cycleTitle ? ` — ${b.cycleTitle}` : ''}
                        </span>
                        <span style={{ color: 'var(--text, #f8fafc)', flexShrink: 0 }}>
                          нед {b.weekOffset}–{b.weekOffset + b.weeks - 1} · {b.weeks}н · {b.pct}%
                        </span>
                      </div>
                      <div
                        style={{
                          height: 5,
                          borderRadius: 3,
                          background: 'var(--surface-2, #181d26)',
                          overflow: 'hidden',
                          marginTop: 2,
                        }}
                      >
                        <div style={{ width: `${b.pct}%`, height: '100%', background: b.color, borderRadius: 3 }} />
                      </div>
                    </div>
                  ))}
                  {comps.length > 0 && (
                    <div
                      style={{
                        marginTop: 6,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3,
                        fontSize: 10,
                        color: 'var(--text, #f8fafc)',
                      }}
                    >
                      {[...comps]
                        .sort((a, b) => a.week - b.week)
                        .map((c) => {
                          const v = COMPETITION_PRIORITY_VISUAL[c.priority];
                          // 🧠 Матрица готовности старта: тапер-окно (непрерывные peak/competition недели перед стартом).
                          let taperWeeks = 0;
                          for (let wk = c.week - 1; wk >= 1; wk--) {
                            const b = blocks.find((x) => wk >= x.weekOffset && wk < x.weekOffset + x.weeks);
                            if (b && (b.phase === 'peak' || b.phase === 'contest_prep' || b.phase === 'competition'))
                              taperWeeks++;
                            else break;
                          }
                          const taperOk = taperWeeks >= 2;
                          const rdColor = taperOk
                            ? 'var(--success, #22c55e)'
                            : taperWeeks === 1
                              ? 'var(--warning, #ffa502)'
                              : 'var(--danger, #ff4757)';
                          return (
                            <div key={c.id} style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                              <span>{v.icon}</span>
                              <span style={{ fontWeight: 700, color: v.color }}>[{c.priority}]</span>
                              <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                                {c.name}
                              </span>
                              <span style={{ color: 'var(--text, #f8fafc)' }}>
                                нед {c.week}
                                {c.date ? ` (${c.date})` : ''}
                              </span>
                              <span
                                title={
                                  taperOk
                                    ? 'Тапер-окно ≥2 нед перед стартом — разгрузка выполнена'
                                    : taperWeeks === 1
                                      ? 'Тапер-окно 1 нед — разгрузка короткая, увеличьте peak-блок'
                                      : 'Нет тапер-окна перед стартом — добавьте peak-блок ≥2 нед'
                                }
                                style={{
                                  padding: '1px 6px',
                                  borderRadius: 6,
                                  fontSize: 9,
                                  fontWeight: 800,
                                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                                  border: `1px solid ${rdColor}`,
                                  color: rdColor,
                                }}
                              >
                                🧠 готовность {taperOk ? '100%' : taperWeeks === 1 ? '75%' : '50%'} · тапер {taperWeeks}{' '}
                                нед
                              </span>
                            </div>
                          );
                        })}
                    </div>
                  )}
                  {/* 🗺 Heatmap фаз по неделям (интенсивность) + ❤️ кардио-слой */}
                  {(() => {
                    // Кардио-слой heatmap: минуты недели из годовых кардио-циклов (he_annual_cardio_cycles),
                    // fallback — одиночный цикл, привязанный к макро (macro.cardioCycleId).
                    const cardioByBlock: Record<string, ReturnType<typeof loadCardioCycles>[number]> = {};
                    if (annualPlan) {
                      const amap = loadAnnualCardioCycles();
                      const lib = loadCardioCycles();
                      for (const s of annualCardioSpecs(annualPlan)) {
                        const cid = amap[s.blockKey];
                        const c = cid ? lib.find((x) => x.id === cid) : undefined;
                        if (c) cardioByBlock[s.blockKey] = c;
                      }
                    }
                    const singleCardio =
                      !annualPlan && (src as { cardioCycleId?: string }).cardioCycleId
                        ? loadCardioCycles().find((c) => c.id === (src as { cardioCycleId?: string }).cardioCycleId)
                        : undefined;
                    const cardioMin = (w: number): number => {
                      if (annualPlan && Object.keys(cardioByBlock).length > 0) {
                        return annualCardioWeekMinutes(annualPlan, cardioByBlock, w);
                      }
                      if (singleCardio) {
                        const cw = singleCardio.weeks.find(
                          (x) => x.week === Math.min(singleCardio.totalWeeks, Math.max(1, w)),
                        );
                        return cw ? cw.totalMinutes : 0;
                      }
                      return 0;
                    };
                    let cardioMax = 0;
                    for (let w = 1; w <= total; w++) cardioMax = Math.max(cardioMax, cardioMin(w));
                    const hasCardio = cardioMax > 0;
                    return (
                      <div style={{ marginTop: 8 }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2 }} className="macro-week-heatmap">
                          {Array.from({ length: total }, (_, i) => {
                            const w = i + 1;
                            const block = blocks.find((b) => w >= b.weekOffset && w < b.weekOffset + b.weeks);
                            const active = w === currentWeekIdx;
                            const cmin = cardioMin(w);
                            return (
                              <div
                                key={w}
                                className="macro-week-cell"
                                aria-label={`Нед ${w}: ${block?.label ?? '—'}${cmin > 0 ? ` · ❤️ кардио ${cmin} мин` : ''}`}
                                title={`Нед ${w}: ${block?.label ?? '—'}${block ? ` · ${block.weeks}н` : ''}${cmin > 0 ? ` · ❤️ кардио ${cmin} мин` : ''}`}
                                style={{
                                  position: 'relative',
                                  width: 8,
                                  height: 8,
                                  borderRadius: 2,
                                  background: block?.color ?? 'var(--surface-2, #181d26)',
                                  outline: active ? '1.5px solid var(--text, #f8fafc)' : 'none',
                                  overflow: 'hidden',
                                }}
                              >
                                {hasCardio && cmin > 0 && (
                                  <div
                                    style={{
                                      position: 'absolute',
                                      left: 0,
                                      bottom: 0,
                                      height: 3,
                                      width: `${Math.max(25, Math.round((cmin / cardioMax) * 100))}%`,
                                      background: 'var(--warning, #ffa502)',
                                      borderRadius: 1,
                                    }}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                        {hasCardio && (
                          <div style={{ fontSize: 9, color: 'var(--warning, #ffa502)', marginTop: 3, fontWeight: 600 }}>
                            ▮ Кардио-слой: минуты/нед (макс {cardioMax} мин
                            {annualPlan ? ' · по блокам года' : ' · цикл макро'})
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  {/* ⚡ ACWR из дневника (sRPE) + сессии */}
                  {(() => {
                    const d = diaryMacroStats();
                    if (!d.acwr && d.sessions7 === 0) {
                      return (
                        <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                          🗺 Фазы по неделям (ACWR появится, когда в дневнике будут sRPE-сессии).
                        </div>
                      );
                    }
                    const zoneColor =
                      d.acwr?.zone === 'dangerous'
                        ? 'var(--danger, #ff4757)'
                        : d.acwr?.zone === 'caution'
                          ? 'var(--warning, #ffa502)'
                          : d.acwr?.zone === 'undertrained'
                            ? 'var(--text, #f8fafc)'
                            : 'var(--accent, #00e68a)';
                    return (
                      <div
                        style={{
                          marginTop: 6,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 2,
                          fontSize: 10,
                          color: 'var(--text, #f8fafc)',
                        }}
                      >
                        <div>
                          📈 Дневник: {ruCount(d.sessions7, RU_SESSIONS)} (7д) · {d.sessions28} (28д)
                          {d.lastSessionDate ? ` · последняя ${d.lastSessionDate}` : ''}
                        </div>
                        {d.acwr && (
                          <div style={{ color: zoneColor, fontWeight: 700 }}>
                            ⚡ ACWR {d.acwr.ratio} — {ACWR_ZONE_LABEL[d.acwr.zone]}
                            {d.acwr.zone === 'caution' && ' · перед пиком снизьте объём'}
                            {d.acwr.zone === 'dangerous' && ' · обязателен делод перед стартом'}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })()}

          {/* 📈 Макроцикл (вертикальная картинка-график) */}
          {(isBB ? bbMacro : macro) &&
            (() => {
              const src = isBB ? bbMacro! : macro!;
              const total = Math.max(1, src.totalWeeks);
              return (
                <BbCard
                  icon="📈"
                  accent="var(--info, #1e90ff)"
                  title={`Макроцикл (вертикально) — ${total} нед`}
                  style={{ marginTop: 12 }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {src.blocks.map((b, i) => {
                      const pct = (b.weeks / total) * 100;
                      const isBBb = 'cycleId' in b;
                      const color = isBBb
                        ? (PHASE_COLOR[b.phase as MacroPhase] ?? 'var(--text-muted, rgba(248,250,252,0.58))')
                        : (BB_PHASE_COLOR[b.phase as BBMacroPhase] ?? 'var(--text-muted, rgba(248,250,252,0.58))');
                      const label = isBBb
                        ? (PHASE_LABEL_RU[b.phase as MacroPhase] ?? b.phase)
                        : (BB_PHASE_LABEL_RU[b.phase as BBMacroPhase] ?? b.phase);
                      const icon = isBBb
                        ? (PHASE_ICON[b.phase as MacroPhase] ?? '')
                        : (BB_PHASE_ICON[b.phase as BBMacroPhase] ?? '');
                      const cycTitle =
                        'cycleId' in b && b.cycleId ? (getCycleById(b.cycleId)?.meta.title ?? b.cycleId) : null;
                      const isCurrent = currentWeekIdx >= b.weekOffset && currentWeekIdx < b.weekOffset + b.weeks;
                      return (
                        <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
                          <div style={{ width: 6, borderRadius: 3, background: color, minHeight: 20, flexShrink: 0 }} />
                          <div
                            onClick={() => setSelectedBlockIdx(i)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedBlockIdx(i);
                              }
                            }}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              padding: '6px 10px',
                              borderRadius: 8,
                              cursor: 'pointer',
                              background: isCurrent
                                ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                                : 'var(--surface-2, #181d26)',
                              border: `1px solid ${isCurrent ? 'var(--text, #f8fafc)' : color}`,
                              outline: isCurrent ? '1.5px solid var(--border-strong, rgba(255,255,255,0.16))' : 'none',
                            }}
                            title={`${label}: нед ${b.weekOffset}-${b.weekOffset + b.weeks - 1}`}
                          >
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                gap: 8,
                                flexWrap: 'wrap',
                                alignItems: 'baseline',
                              }}
                            >
                              <span style={{ fontSize: 11, fontWeight: 800, color }}>
                                {icon} {label}
                              </span>
                              <span style={{ fontSize: 9, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>
                                нед {b.weekOffset}–{b.weekOffset + b.weeks - 1} · {b.weeks}н · {Math.round(pct)}%
                              </span>
                            </div>
                            {cycTitle && (
                              <div
                                style={{
                                  fontSize: 10,
                                  color: 'var(--text, #f8fafc)',
                                  fontWeight: 700,
                                  marginTop: 2,
                                  overflowWrap: 'anywhere',
                                  wordBreak: 'break-word',
                                }}
                              >
                                {cycTitle}
                              </div>
                            )}
                            <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
                              📅 {formatMacroDate(macroWeekStartDate(b.weekOffset))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 6 }}>
                    Клик по блоку — выбрать его. Маркер «📍 нед N» показывает текущую неделю.
                  </div>
                </BbCard>
              );
            })()}

          {/* 🎯 Действия: применение макроцикла, сохранение, экспорт, год → конструкторы */}
          <SectionHead icon="🎯" title="Действия" />
          {!isBB && macroFitChanges.length > 0 && (
            <div
              data-pl="macro-fit-consent"
              role="alert"
              style={{
                marginTop: 6,
                padding: 10,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                background: macroFitConsent
                  ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                  : 'var(--warn-soft, rgba(255,165,2,0.14))',
                border: `1px solid ${macroFitConsent ? 'var(--success, #22c55e)' : 'var(--warning, #ffa502)'}`,
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: macroFitConsent ? 'var(--success, #22c55e)' : 'var(--warning, #ffa502)',
                  marginBottom: 4,
                }}
              >
                {macroFitConsent
                  ? `✓ Согласие дано: ${ruCount(macroFitChanges.length, RU_CYCLES)} будут адаптированы под длину блоков`
                  : `⚠️ Требуется согласие: ${ruCount(macroFitChanges.length, RU_CYCLES)} будут растянуты/сжаты/повторены под блоки`}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', lineHeight: 1.5, marginBottom: 4 }}>
                {macroFitChanges.map((ch) => (
                  <div key={`${ch.blockIdx}-${ch.cycleId}`}>
                    • «{ch.title}» — {ch.cycleWeeks} нед цикла → {ch.blockWeeks} нед блока (нед {ch.weekFrom}–
                    {ch.weekTo})
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 9.5, color: 'var(--text, #f8fafc)', lineHeight: 1.45, marginBottom: 6 }}>
                Оригинал цикла не изменяется — строится производная раскладка. Либо отредактируйте длину блока (⚙️
                Фазы), чтобы совпала с длиной цикла.
              </div>
              {!macroFitConsent ? (
                <button
                  data-pl="macro-fit-consent-ok"
                  onClick={() => setMacroFitConsent(true)}
                  style={{ ...BTN, fontSize: 11, padding: '8px 12px', minHeight: 44 }}
                >
                  ✓ Согласен, применить адаптацию
                </button>
              ) : (
                <button
                  data-pl="macro-fit-consent-revoke"
                  onClick={() => setMacroFitConsent(false)}
                  style={{ ...BTN_GHOST, fontSize: 11, padding: '8px 12px', minHeight: 44 }}
                >
                  ↩ Отозвать согласие
                </button>
              )}
            </div>
          )}
          {onApplyMacrocycle && (isBB ? bbMacro : macro) && (
            <button
              data-pl="apply-macro"
              disabled={macroFitLocked}
              title={
                macroFitLocked ? 'Сначала подтвердите адаптацию циклов под блоки (оригинал не изменяется)' : undefined
              }
              onClick={() => {
                if (macroFitLocked) return;
                const source = isBB ? bbMacro : macro;
                if (source) onApplyMacrocycle(source, isBB ? true : macroFitConsent);
              }}
              style={{
                ...BTN_GHOST,
                fontSize: 11,
                padding: '8px 12px',
                minHeight: 44,
                marginTop: 6,
                width: '100%',
                opacity: macroFitLocked ? 0.5 : 1,
                cursor: macroFitLocked ? 'not-allowed' : 'pointer',
              }}
            >
              🗓 Применить весь макроцикл
            </button>
          )}

          {/* Действия годового плана: сохранить + сводка + «Начать работу по циклу» */}
          {(isBB ? bbMacro : macro) && (
            <>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <button
                  onClick={() => {
                    setMacroSaveError(false);
                    try {
                      if (isBB && bbMacro) {
                        localStorage.setItem(bbKey, serializeBbMacro(bbMacro));
                      } else if (macro) {
                        localStorage.setItem(plKey, serializeMacro(macro));
                      } else {
                        throw new Error('no macro');
                      }
                      setMacroSavedFlash(true);
                      window.setTimeout(() => setMacroSavedFlash(false), 2000);
                    } catch {
                      setMacroSavedFlash(false);
                      setMacroSaveError(true);
                      window.setTimeout(() => setMacroSaveError(false), 3000);
                    }
                  }}
                  style={{ ...BTN_GHOST, flex: 1, fontSize: 11, padding: '8px 12px', minHeight: 44 }}
                >
                  {macroSavedFlash ? '✅ Сохранено' : '💾 Сохранить'}
                </button>
                <button
                  onClick={copyMacroSummary}
                  style={{ ...BTN_GHOST, flex: 1, fontSize: 11, padding: '8px 12px', minHeight: 44 }}
                  title="Скопировать текстовую сводку макроцикла"
                >
                  {copyFlash === 'copied'
                    ? '✅ Сводка скопирована'
                    : copyFlash === 'shared'
                      ? '📤 Отправлено'
                      : '📋 Сводка'}
                </button>
                <button
                  data-pl="start-macro"
                  disabled={macroFitLocked}
                  title={
                    macroFitLocked
                      ? 'Сначала подтвердите адаптацию циклов под блоки (оригинал не изменяется)'
                      : undefined
                  }
                  onClick={() => {
                    if (macroFitLocked) return;
                    const source = isBB ? bbMacro : macro;
                    if (!source) return;
                    if (onApplyMacrocycle) onApplyMacrocycle(source, isBB ? true : macroFitConsent);
                    else if (onApplyCycle) {
                      const cid = (source as any).blocks?.[0]?.cycleId;
                      if (cid) onApplyCycle(cid, source.totalWeeks);
                    }
                  }}
                  style={{ ...BTN, flex: 1, fontSize: 11, padding: '8px 12px', minHeight: 44 }}
                >
                  ▶️ Начать работу по циклу
                </button>
              </div>
              {macroSaveError && (
                <div
                  role="alert"
                  data-testid="macro-save-error"
                  style={{
                    marginTop: 6,
                    padding: '8px 10px',
                    borderRadius: 8,
                    fontSize: 11,
                    lineHeight: 1.5,
                    background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                    border: '1px solid var(--warning, #ffa502)',
                    color: 'var(--warning, #ffa502)',
                  }}
                >
                  ⚠ Не сохранено: хранилище недоступно
                </div>
              )}
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <button
                  onClick={printMacro}
                  style={{ ...BTN_GHOST, flex: 1, fontSize: 11, padding: '8px 12px', minHeight: 44 }}
                  title="Открыть макроцикл в окне печати"
                >
                  🖨 Печать макроцикла
                </button>
                <button
                  onClick={downloadIcs}
                  style={{ ...BTN_GHOST, flex: 1, fontSize: 11, padding: '8px 12px', minHeight: 44 }}
                  title="Скачать макроцикл как календарь (.ics)"
                >
                  📅 Календарь (.ics)
                </button>
              </div>
              {macroIoNote && (
                <div
                  role="status"
                  style={{
                    marginTop: 6,
                    padding: '8px 10px',
                    borderRadius: 8,
                    fontSize: 11,
                    lineHeight: 1.5,
                    background: 'var(--glass-bg, rgba(255,255,255,0.04))',
                    border: '1px solid var(--glass-border, rgba(255,255,255,0.09))',
                    color: 'var(--text, #f8fafc)',
                  }}
                >
                  {macroIoNote}
                </div>
              )}
              {isBB && (
                <>
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    <button
                      type="button"
                      onClick={sendWholeYearToManual}
                      style={{ ...BTN_GHOST, flex: 1, fontSize: 11, padding: '8px 12px', minHeight: 44 }}
                      title="Собрать весь год в одну программу и отправить в ручной конструктор"
                    >
                      📦 Год → ручной режим
                    </button>
                    <button
                      type="button"
                      onClick={sendWholeYearToBbAuto}
                      style={{ ...BTN_GHOST, flex: 1, fontSize: 11, padding: '8px 12px', minHeight: 44 }}
                      title="Собрать весь год в одну программу и передать в ББ-авто"
                    >
                      📦 Год → ББ-авто
                    </button>
                  </div>
                  {yearNote && (
                    <div
                      role="status"
                      style={{
                        marginTop: 6,
                        padding: '8px 10px',
                        borderRadius: 8,
                        fontSize: 11,
                        lineHeight: 1.5,
                        background:
                          yearNote.startsWith('✅') || yearNote.startsWith('🚀')
                            ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                            : 'var(--warn-soft, rgba(255,165,2,0.14))',
                        border: `1px solid ${yearNote.startsWith('✅') || yearNote.startsWith('🚀') ? 'var(--accent-line, rgba(0,230,138,0.45))' : 'var(--warning, #ffa502)'}`,
                        color:
                          yearNote.startsWith('✅') || yearNote.startsWith('🚀')
                            ? 'var(--accent, #00e68a)'
                            : 'var(--warning, #ffa502)',
                      }}
                    >
                      {yearNote}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* ⚙️ Сборка цикла ББ: сплит + фазы → расписать в ручной режим / ББ-авто */}
      {isBB &&
        builderForBlock >= 0 &&
        bbMacro &&
        (() => {
          const block = bbMacro.blocks[builderForBlock];
          if (!block) return null;
          const total = BB_PHASES.reduce((s, phase) => s + (builderWeeks[phase] || 0), 0);
          const splitOptions = SPLIT_PATTERNS.map((p) => ({
            id: p.id,
            label: p.name,
            desc: `${p.sessionsPerRotation} дн/нед · ${p.description ?? ''}`,
          }));
          return (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Сборка цикла ББ"
              onClick={() => setBuilderForBlock(-1)}
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 260,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(0,0,0,0.85)',
                padding: 12,
              }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: '92%',
                  maxWidth: 440,
                  maxHeight: '84vh',
                  overflow: 'auto',
                  borderRadius: 'var(--ath-radius, 14px)',
                  background: 'var(--surface-1, #12161d)',
                  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                }}
              >
                <div style={{ height: 3, background: 'var(--accent, #00e68a)' }} />
                <div style={{ padding: '14px 16px' }}>
                  <div
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}
                  >
                    <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
                      ⚙️ Сборка цикла ББ
                    </div>
                    <button
                      type="button"
                      aria-label="Закрыть"
                      onClick={() => setBuilderForBlock(-1)}
                      style={{
                        minWidth: 44,
                        minHeight: 44,
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--text, #f8fafc)',
                        cursor: 'pointer',
                        fontSize: 15,
                      }}
                    >
                      ✕
                    </button>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginBottom: 10, lineHeight: 1.5 }}>
                    Блок «{BB_PHASE_LABEL_RU[block.phase]}» ({block.weeks} нед). Выберите сплит, настройте фазы
                    ББ-макроцикла и соберите цикл — затем отправьте его в ручной конструктор или ББ-авто.
                  </div>
                  <div style={{ marginBottom: 10 }}>
                    <PopupSelect
                      label="Сплит (генератор сплитов)"
                      value={builderSplit}
                      options={splitOptions}
                      hint="Раскладка тренировочных дней цикла. Рекомендуемый — первым в списке."
                      onChange={(v) => {
                        setBuilderSplit(v);
                        setBuilderPlan(null);
                        setBuilderMsg(null);
                      }}
                    />
                  </div>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      color: 'var(--text, #f8fafc)',
                      textTransform: 'uppercase',
                      letterSpacing: 0.3,
                      margin: '8px 0 6px',
                    }}
                  >
                    Фазы ББ-макроцикла (недель)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    {BB_PHASES.map((phase) => (
                      <div key={phase}>
                        <PopupNumber
                          label={`${BB_PHASE_ICON[phase]} ${BB_PHASE_LABEL_RU[phase]}`}
                          value={builderWeeks[phase] || 0}
                          min={0}
                          max={52}
                          suffix=" нед"
                          hint={`Недель фазы «${BB_PHASE_LABEL_RU[phase]}» в цикле (0 — фаза не входит).`}
                          onChange={(v) => {
                            setBuilderWeeks((prev) => ({ ...prev, [phase]: Math.max(0, Math.round(v)) }));
                            setBuilderPlan(null);
                            setBuilderMsg(null);
                          }}
                        />
                      </div>
                    ))}
                  </div>
                  <div
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '8px 0' }}
                  >
                    <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>Итого недель:</span>
                    <span
                      style={{
                        fontSize: 16,
                        fontWeight: 800,
                        color: total >= 4 ? 'var(--accent, #00e68a)' : 'var(--warning, #ffa502)',
                      }}
                    >
                      {total}
                    </span>
                  </div>
                  {(builderWeeks.contest_prep || 0) > 0 && (
                    <>
                      <div style={{ marginBottom: 8 }}>
                        <PopupSelect
                          label="🎭 Категория шоу"
                          value={builderCategory}
                          options={PEAK_CATEGORY_OPTIONS}
                          hint="Категория влияет на протокол пик-недели (лёгкие категории — меньше натрия/углеводов). Значение — из профиля."
                          onChange={(v) => {
                            setBuilderCategory(v);
                            setBuilderPlan(null);
                            setBuilderMsg(null);
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={builderPeakWeek}
                        aria-label="Применить пик-неделю (тапер ББ)"
                        onClick={() => {
                          setBuilderPeakWeek((v) => !v);
                          setBuilderPlan(null);
                          setBuilderMsg(null);
                        }}
                        style={{
                          ...BTN_GHOST,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          width: '100%',
                          marginBottom: 8,
                          padding: '8px 10px',
                          minHeight: 44,
                          minWidth: 44,
                          borderRadius: 8,
                          textAlign: 'left',
                          fontSize: 11,
                          color: 'var(--text, #f8fafc)',
                          background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            flexShrink: 0,
                            width: 18,
                            height: 18,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: 4,
                            border: '1px solid var(--warning, #ffa502)',
                            color: 'var(--warning, #ffa502)',
                          }}
                        >
                          {builderPeakWeek ? '✓' : ''}
                        </span>
                        <span>
                          🎭 Применить пик-неделю (тапер ББ) к последней неделе contest prep — вода/натрий/карбы/позы
                        </span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      void buildCycleFromBuilder();
                    }}
                    style={{ ...BTN, width: '100%', minHeight: 44, fontSize: 13 }}
                  >
                    ⚙️ Собрать и расписать ({total} нед)
                  </button>
                  {builderMsg && (
                    <div
                      role="status"
                      style={{
                        marginTop: 8,
                        padding: '8px 10px',
                        borderRadius: 8,
                        fontSize: 11,
                        lineHeight: 1.5,
                        background:
                          builderMsg.startsWith('✅') || builderMsg.startsWith('🚀')
                            ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                            : 'var(--warn-soft, rgba(255,165,2,0.14))',
                        border: `1px solid ${builderMsg.startsWith('✅') || builderMsg.startsWith('🚀') ? 'var(--accent-line, rgba(0,230,138,0.45))' : 'var(--warning, #ffa502)'}`,
                        color:
                          builderMsg.startsWith('✅') || builderMsg.startsWith('🚀')
                            ? 'var(--accent, #00e68a)'
                            : 'var(--warning, #ffa502)',
                      }}
                    >
                      {builderMsg}
                    </div>
                  )}
                  {builderPlan && (
                    <div
                      style={{
                        marginTop: 10,
                        padding: 10,
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                        border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                      }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent, #00e68a)', marginBottom: 4 }}>
                        ✅ Цикл собран:
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', lineHeight: 1.5, marginBottom: 8 }}>
                        {builderPlan.label}
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          onClick={sendCycleToManual}
                          style={{ ...BTN_GHOST, flex: 1, minHeight: 44, fontSize: 11 }}
                        >
                          📥 В ручной режим
                        </button>
                        <button
                          type="button"
                          onClick={sendCycleToBbAuto}
                          style={{ ...BTN, flex: 1, minHeight: 44, fontSize: 11 }}
                        >
                          🚀 В ББ-авто
                        </button>
                      </div>
                    </div>
                  )}
                  <div
                    style={{
                      marginTop: 10,
                      padding: 8,
                      borderRadius: 8,
                      background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      fontSize: 10,
                      color: 'var(--text, #f8fafc)',
                      lineHeight: 1.5,
                    }}
                  >
                    🏁 <b style={{ color: 'var(--warning, #ffa502)' }}>Тапер для ББ — единая система</b>: галочка выше
                    накладывает пик-неделю на последнюю неделю contest prep (вода/натрий/карбы/позы). Полный протокол с
                    настройками (категория, стратегии загрузки, день шоу по часам) — во вкладке «🏁 Тапер ББ» блока
                    питания.
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
};

export default MacrocyclePanel;
