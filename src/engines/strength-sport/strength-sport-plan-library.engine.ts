/**
 * strength-sport-plan-library.engine.ts — менеджер сохранённых планов ТА/стронг (P2-6).
 *
 * Обёртка над strength-sport-storage: список / переименование / удаление / краткая сводка.
 * Ничего не выдумывает: отсутствующие поля пропускаются (или заменяются авто-именем),
 * любые ошибки localStorage приводятся к безопасному пустому результату (без throw).
 * `plan.name` хранится как опциональное поле (тип StrengthSportPlan не меняем).
 */
import type { StrengthSportMode, StrengthSportPlan } from './strength-sport.types';
import { loadStrengthSportPlan, loadStrengthSportPlans, removeStrengthSportPlan } from './strength-sport-storage';
import { plannedTonnageForExerciseSS } from './strength-sport-aggregates';
import { isPlanSourceShape } from './strength-sport-plan-source.engine';

const LIST_KEY = 'he_strength_sport_plans_v1';
const PLAN_KEY = 'he_strength_sport_plan_v1';

export interface SavedSSPlanView {
  id: string;
  name: string; // plan.name || авто-имя
  autoName: string; // `ТА/стронг · ${modeLabel} · ${weeks} нед · ${levelLabel}`
  mode: StrengthSportMode;
  weeks: number;
  level: string;
  savedAt: string | null;
  isCurrent: boolean; // id === loadStrengthSportPlan()?.id
}

const MODE_LABEL_RU: Record<StrengthSportMode, string> = {
  weightlifting: 'Тяжёлая атлетика',
  strongman: 'Силовой экстрим',
  hybrid: 'Гибрид',
};

const LEVEL_LABEL_RU: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'На курсе',
};

const WORK_MAX_LABEL_RU: Record<string, string> = {
  snatch: 'рывок',
  cleanJerk: 'толчок',
  clean: 'взятие',
  jerk: 'швунг',
  frontSquat: 'фронт-присед',
  backSquat: 'присед',
  deadlift: 'тяга',
  overheadPress: 'жим стоя',
  bench: 'жим лёжа',
  logPress: 'лог',
  axlePress: 'жим с осью',
  yokeWalk: 'йок',
  farmersWalk: 'фермер',
  atlasStone: 'камень',
  axleDeadlift: 'тяга с осью',
  circusDbPress: 'circus db',
  frameCarry: 'фрейм',
  husafellCarry: 'хусафелл',
  sandbagLoad: 'мешок',
  kegToss: 'кег',
  carDeadlift: 'машина',
  tire: 'покрышка',
  sled: 'сани',
};

function knownMode(v: unknown): StrengthSportMode | null {
  return v === 'weightlifting' || v === 'strongman' || v === 'hybrid' ? v : null;
}

function levelLabelOf(v: unknown): string {
  if (typeof v !== 'string') return '';
  const key = v.trim();
  if (!key) return '';
  return LEVEL_LABEL_RU[key] ?? key;
}

function weeksOf(plan: any): number {
  const w = Number(plan?.weeks);
  if (Number.isFinite(w) && w > 0) return Math.round(w);
  if (Array.isArray(plan?.weeksData) && plan.weeksData.length > 0) return plan.weeksData.length;
  return 0;
}

function autoNameFor(plan: any): string {
  const parts = ['ТА/стронг'];
  const mode = knownMode(plan?.mode);
  if (mode) parts.push(MODE_LABEL_RU[mode]);
  const weeks = weeksOf(plan);
  if (weeks > 0) parts.push(`${weeks} нед`);
  const level = levelLabelOf(plan?.level);
  if (level) parts.push(level);
  return parts.join(' · ');
}

/** Сохранённые планы в порядке стора (newest-first). Мусор/битый JSON → безопасный результат. */
export function listSavedSSPlans(): SavedSSPlanView[] {
  try {
    const rawList = loadStrengthSportPlans();
    const currentId = loadStrengthSportPlan()?.id ?? null;
    const out: SavedSSPlanView[] = [];
    for (const plan of rawList) {
      try {
        if (!plan || typeof plan !== 'object') continue;
        const rawId = (plan as any).id;
        if (typeof rawId !== 'string' || !rawId.trim()) continue;
        const mode = knownMode((plan as any).mode);
        if (!mode) continue;
        const autoName = autoNameFor(plan);
        const rawName = (plan as any).name;
        const customName = typeof rawName === 'string' ? rawName.trim() : '';
        const savedAtRaw = (plan as any).savedAt;
        out.push({
          id: rawId,
          name: customName || autoName,
          autoName,
          mode,
          weeks: weeksOf(plan),
          level: typeof (plan as any).level === 'string' ? (plan as any).level : '',
          savedAt: typeof savedAtRaw === 'string' && savedAtRaw ? savedAtRaw : null,
          isCurrent: currentId === rawId,
        });
      } catch {
        // битая запись списка не должна ронять остальные
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Переименовать сохранённый план: пишет `plan.name` (trim, ≤80) в список и,
 * если это текущий план, в KEY. Пустое имя / несуществующий id → false.
 * true возвращается только при реальной записи в localStorage.
 */
export function renameSavedSSPlan(id: string, newName: string): boolean {
  try {
    const targetId = typeof id === 'string' ? id.trim() : '';
    if (!targetId) return false;
    const capped = String(newName ?? '')
      .trim()
      .slice(0, 80);
    if (!capped) return false;

    let foundInList = false;
    const list = loadStrengthSportPlans();
    const next = list.map((p: any) => {
      if (!p || typeof p !== 'object' || p.id !== targetId) return p;
      foundInList = true;
      return { ...p, name: capped };
    });

    const cur = loadStrengthSportPlan() as any;
    const isCurrent = !!cur && typeof cur === 'object' && cur.id === targetId;
    if (!foundInList && !isCurrent) return false;

    // Обе записи (список и текущий KEY) — атомарно: при квоте на второй
    // откатываем первую, чтобы не оставить частичное переименование.
    const prevList = localStorage.getItem(LIST_KEY);
    const prevPlan = localStorage.getItem(PLAN_KEY);
    try {
      if (foundInList) localStorage.setItem(LIST_KEY, JSON.stringify(next));
      if (isCurrent) localStorage.setItem(PLAN_KEY, JSON.stringify({ ...cur, name: capped }));
    } catch (e) {
      try {
        if (prevList == null) localStorage.removeItem(LIST_KEY);
        else localStorage.setItem(LIST_KEY, prevList);
      } catch {}
      try {
        if (prevPlan == null) localStorage.removeItem(PLAN_KEY);
        else localStorage.setItem(PLAN_KEY, prevPlan);
      } catch {}
      throw e;
    }
    return true;
  } catch (e) {
    try {
      console.warn('[SS plan library] переименование не выполнено:', e);
    } catch {}
    return false;
  }
}

/** Удалить сохранённый план. true — план был в списке/текущем и удаление запущено. */
export function deleteSavedSSPlan(id: string): boolean {
  try {
    const targetId = typeof id === 'string' ? id.trim() : '';
    if (!targetId) return false;
    const hadInList = loadStrengthSportPlans().some((p: any) => p && typeof p === 'object' && p.id === targetId);
    const cur = loadStrengthSportPlan() as any;
    const wasCurrent = !!cur && typeof cur === 'object' && cur.id === targetId;
    if (!hadInList && !wasCurrent) return false;
    removeStrengthSportPlan(targetId);
    return true;
  } catch {
    return false;
  }
}

/**
 * Одна строка для строки списка: режим · недели · уровень · тотал ПМ
 * (рывок+толчок, иначе top workMax). Отсутствующие поля пропускаются.
 */
export function formatSSPlanSummary(plan: StrengthSportPlan): string {
  try {
    if (!plan || typeof plan !== 'object') return '';
    const parts: string[] = [];
    const mode = knownMode((plan as any).mode);
    if (mode) parts.push(MODE_LABEL_RU[mode]);
    const weeks = weeksOf(plan);
    if (weeks > 0) parts.push(`${weeks} нед`);
    const level = levelLabelOf((plan as any).level);
    if (level) parts.push(level);

    const wm: any = (plan as any).workMax;
    if (wm && typeof wm === 'object') {
      const nums: Array<[string, number]> = [];
      for (const key of Object.keys(wm)) {
        const v = wm[key];
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) nums.push([key, v]);
      }
      const snatch = typeof wm.snatch === 'number' && Number.isFinite(wm.snatch) && wm.snatch > 0 ? wm.snatch : null;
      const cleanJerk =
        typeof wm.cleanJerk === 'number' && Number.isFinite(wm.cleanJerk) && wm.cleanJerk > 0 ? wm.cleanJerk : null;
      if (snatch != null && cleanJerk != null) {
        parts.push(`тотал ПМ ${snatch + cleanJerk} кг (рывок ${snatch} / толчок ${cleanJerk})`);
      } else if (nums.length) {
        const [topKey, topVal] = nums.reduce((a, b) => (b[1] > a[1] ? b : a));
        const label = WORK_MAX_LABEL_RU[topKey] || topKey;
        parts.push(`топ ПМ: ${label} ${topVal} кг`);
      }
    }
    return parts.join(' · ');
  } catch {
    return '';
  }
}

// ─── Сравнение двух сохранённых планов (параметры, не рекомендация) ───

/**
 * Волна 2A: сводка происхождения стороны сравнения (из `plan.source`).
 * Аддитивное поле: старые поля `SSPlanCompareSide` не меняются; при отсутствии
 * валидного source поле `source` не заполняется.
 */
export interface SSPlanCompareSource {
  path: 'catalog' | 'builder';
  origin: string;
  programId?: string;
  programTitle?: string;
  mode?: string;
  sourceStatus?: 'explicit' | 'not_stated';
  adaptationsCount: number;
}

export interface SSPlanCompareSide {
  id: string;
  name: string;
  mode: StrengthSportMode;
  goal?: string;
  level?: string;
  weeks: number;
  daysPerWeek: number;
  cycleId?: string;
  totalSets: number;
  totalTonnageKg: number;
  topWeightKg: number;
  keyPm: { snatch?: number; cleanJerk?: number; backSquat?: number; deadlift?: number };
  /** Волна 2A: сводка `plan.source` (путь/происхождение/программа/режим/статус/адаптации). */
  source?: SSPlanCompareSource;
}

export interface SSPlanCompareResult {
  a: SSPlanCompareSide;
  b: SSPlanCompareSide;
  delta: {
    weeks: number;
    totalSets: number;
    totalTonnageKg: number;
    topWeightKg: number;
    snatch?: number;
    cleanJerk?: number;
    backSquat?: number;
    deadlift?: number;
  };
}

const COMPARE_PM_KEYS = ['snatch', 'cleanJerk', 'backSquat', 'deadlift'] as const;

/** Волна 2A: сводка происхождения для сравнения; невалидный/отсутствующий source → undefined. */
function compareSourceOf(raw: unknown): SSPlanCompareSource | undefined {
  if (!isPlanSourceShape(raw)) return undefined;
  const out: SSPlanCompareSource = {
    path: raw.path,
    origin: raw.origin,
    adaptationsCount: Array.isArray(raw.adaptations) ? raw.adaptations.length : 0,
  };
  if (typeof raw.programId === 'string' && raw.programId.trim()) out.programId = raw.programId.trim();
  if (typeof raw.programTitle === 'string' && raw.programTitle.trim()) out.programTitle = raw.programTitle.trim();
  if (typeof raw.mode === 'string' && raw.mode) out.mode = raw.mode;
  if (raw.provenance && typeof raw.provenance.sourceStatus === 'string') {
    out.sourceStatus = raw.provenance.sourceStatus;
  }
  return out;
}

/** Сводка стороны сравнения: недели/сеты/тоннаж/топ-вес считаются по workSets, ПМ — из workMax (>0). */
function compareSideOf(raw: unknown): SSPlanCompareSide {
  const plan: any = raw && typeof raw === 'object' ? raw : {};
  const snap: any = plan.inputSnapshot && typeof plan.inputSnapshot === 'object' ? plan.inputSnapshot : {};
  const mode: StrengthSportMode = knownMode(plan.mode) || knownMode(snap.mode) || 'weightlifting';
  const wd: any[] = Array.isArray(plan.weeksData) ? plan.weeksData : [];

  let totalSets = 0;
  let totalTonnageKg = 0;
  let topWeightKg = 0;
  let maxSessions = 0;
  for (const wk of wd) {
    const sessions: any[] = Array.isArray(wk?.sessions) ? wk.sessions : [];
    if (sessions.length > maxSessions) maxSessions = sessions.length;
    // F-5: недельный totalTonnage (пересчитанный по политике event-сетов) — приоритет;
    // без него считаем по workSets через plannedTonnageForExerciseSS (event-сеты → 0).
    const weekTonnage =
      typeof wk?.totalTonnage === 'number' && Number.isFinite(wk.totalTonnage) ? wk.totalTonnage : null;
    let weekTonnageFallback = 0;
    for (const s of sessions) {
      const exercises: any[] = Array.isArray(s?.exercises) ? s.exercises : [];
      for (const ex of exercises) {
        const workSets: any[] = Array.isArray(ex?.workSets) ? ex.workSets : [];
        for (const ws of workSets) {
          if (!ws || typeof ws !== 'object') continue;
          totalSets += 1;
          const w = Number(ws.weight);
          if (Number.isFinite(w) && w > 0 && w > topWeightKg) topWeightKg = w;
        }
        weekTonnageFallback += plannedTonnageForExerciseSS(ex);
      }
    }
    totalTonnageKg += weekTonnage !== null ? weekTonnage : weekTonnageFallback;
  }

  const weeks = wd.length > 0 ? wd.length : weeksOf(plan);
  const snapDays = Number(snap.daysPerWeek);
  const daysPerWeek = Number.isFinite(snapDays) && snapDays > 0 ? Math.round(snapDays) : maxSessions;

  const wm: any = plan.workMax && typeof plan.workMax === 'object' ? plan.workMax : {};
  const keyPm: SSPlanCompareSide['keyPm'] = {};
  for (const k of COMPARE_PM_KEYS) {
    const v = wm[k];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) keyPm[k] = v;
  }

  const id = typeof plan.id === 'string' ? plan.id.trim() : plan.id != null ? String(plan.id) : '';
  const rawName = typeof plan.name === 'string' ? plan.name.trim() : '';
  const name = rawName || autoNameFor(plan) || id;
  const goal =
    typeof plan.goal === 'string' && plan.goal.trim()
      ? plan.goal.trim()
      : typeof snap.goal === 'string' && snap.goal.trim()
        ? snap.goal.trim()
        : undefined;
  const level =
    typeof plan.level === 'string' && plan.level.trim()
      ? plan.level.trim()
      : typeof snap.level === 'string' && snap.level.trim()
        ? snap.level.trim()
        : undefined;
  const cycleId =
    typeof snap.cycleId === 'string' && snap.cycleId.trim()
      ? snap.cycleId.trim()
      : typeof plan.cycleId === 'string' && plan.cycleId.trim()
        ? plan.cycleId.trim()
        : undefined;

  const side: SSPlanCompareSide = {
    id,
    name,
    mode,
    weeks,
    daysPerWeek,
    totalSets,
    totalTonnageKg,
    topWeightKg,
    keyPm,
  };
  if (goal) side.goal = goal;
  if (level) side.level = level;
  if (cycleId) side.cycleId = cycleId;
  const sourceSummary = compareSourceOf(plan.source);
  if (sourceSummary) side.source = sourceSummary;
  return side;
}

/**
 * Сравнить два плана: сводки A/B по workSets + дельты B−A. Чистая функция без DOM/storage;
 * входы не мутирует. Дельта ПМ — только если значение задано (>0) с обеих сторон.
 */
export function compareSSPlans(a: StrengthSportPlan, b: StrengthSportPlan): SSPlanCompareResult {
  const sa = compareSideOf(a);
  const sb = compareSideOf(b);
  const delta: SSPlanCompareResult['delta'] = {
    weeks: sb.weeks - sa.weeks,
    totalSets: sb.totalSets - sa.totalSets,
    totalTonnageKg: sb.totalTonnageKg - sa.totalTonnageKg,
    topWeightKg: sb.topWeightKg - sa.topWeightKg,
  };
  for (const k of COMPARE_PM_KEYS) {
    const x = sa.keyPm[k];
    const y = sb.keyPm[k];
    if (x !== undefined && y !== undefined) delta[k] = y - x;
  }
  return { a: sa, b: sb, delta };
}
