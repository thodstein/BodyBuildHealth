/**
 * strength-sport-plan-io.engine.ts — импорт/экспорт плана ТА/стронг (P1-9).
 *
 * JSON-конверт `{ format: 'bbh-ss-plan', version: 1, unit, exportedAt, athleteName?, plan }`
 * (round-trip kg без потерь, lb с конвертацией весов), CSV в формате `buildStrengthCsv`
 * (16 колонок через `;`, единый источник — `strength-sport-export.ts`), «пакет тренеру»
 * (HTML-печать + попытки из `wlMeetPlan`) и конвертация весов kg ↔ lb.
 *
 * Единицы/коэффициенты: 1 lb = 0.45359237 kg (международный фунт, exact).
 */
import type {
  StrengthSportExercise,
  StrengthSportGoal,
  StrengthSportInput,
  StrengthSportLevel,
  StrengthSportMode,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
  StrengthSportWeek,
  StrengthSportWorkMax,
} from './strength-sport.types';
import type { WLMeetPlan } from './strength-sport-attempts.engine';
import {
  buildExerciseWhySection,
  buildMethodologySection,
  buildStrengthCsv,
  buildStrengthPrintHtml,
} from './strength-sport-export';
import { basePmFallbackKey, SS_EX_META } from './strength-sport-pool.engine';
import { isBodyweightExerciseSS } from './strength-sport-load-model';
import { legacyWorkSets } from './strength-sport-storage';
import { plannedTonnageForExerciseSS } from './strength-sport-aggregates';
import { isPlanSourceShape } from './strength-sport-plan-source.engine';

export const PLAN_IO_FORMAT = 'bbh-ss-plan';
export const PLAN_IO_VERSION = 1;
export type PlanWeightUnit = 'kg' | 'lb';
export const KG_PER_LB = 0.45359237;

/** Кг → фунты. Невалидное/нечисловое значение безопасно превращается в 0 (без NaN/throw). */
export function kgToLb(kg: number): number {
  const n = Number(kg);
  if (!Number.isFinite(n)) return 0;
  return n / KG_PER_LB;
}

/** Фунты → кг. Невалидное/нечисловое значение безопасно превращается в 0 (без NaN/throw). */
export function lbToKg(lb: number): number {
  const n = Number(lb);
  if (!Number.isFinite(n)) return 0;
  return n * KG_PER_LB;
}

/**
 * Иммутабельная конвертация весов плана.
 * `toUnit` — ЦЕЛЕВАЯ единица: 'lb' переводит кг→фунты, 'kg' — фунты→кг
 * (поэтому двойной проход kg→lb→kg восстанавливает веса).
 * Конвертируются только весовые числа (кг):
 * - workMax (все числовые поля), forecast.projectedMax и forecast.totalRange [a,b];
 * - weeksData: exercises[].weight, workSets[].weight, warmupSets[].weight, week.totalTonnage;
 * - inputSnapshot: bodyweight, leanMass, workMax, wlCategoryKg, entryTotalKg, weightCutKg,
 *   weightCutProtocolSS/weightCutProtocol (targetLossKg/startWeightKg/targetWeightKg),
 *   contest (events[].weight, events[].ladderWeights[]), wlMeetPlan;
 * - wlMeetPlan (snatch/cleanJerk: opener/second/third/target/warmup[].weight, total);
 * - mockMeet (snatch/cleanJerk 3 попытки, total, warmup[].weight);
 * - strongmanMock (events[].pm/attempts/weight/ladder, medley.events[].weight, totalLoadKg);
 * - weightCutProtocol на уровне плана (targetLossKg/startWeightKg/targetWeightKg).
 * pct/rir/reps/sets/weeksOut/noisePct/sinclair/строки не трогаются; undefined/нечисловые
 * остаются как есть; вход не мутируется. volumeAudit/inolAudit/ratioWarnings кг-чисел не
 * содержат (только проценты/сеты/коэффициенты/ratio) — не конвертируются.
 */
export function convertPlanWeights(plan: StrengthSportPlan, toUnit: PlanWeightUnit): StrengthSportPlan {
  if (!plan || typeof plan !== 'object') return plan;
  const factor = toUnit === 'kg' ? KG_PER_LB : 1 / KG_PER_LB;
  const conv = (v: number): number => v * factor;
  const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

  const convertWorkMax = (wm: StrengthSportWorkMax | undefined): StrengthSportWorkMax | undefined => {
    if (!wm || typeof wm !== 'object' || Array.isArray(wm)) return wm;
    const out: any = { ...wm };
    for (const key of Object.keys(out)) {
      if (isNum(out[key])) out[key] = conv(out[key]);
    }
    return out as StrengthSportWorkMax;
  };

  const convertSet = (set: StrengthSportSet): StrengthSportSet => {
    if (!set || typeof set !== 'object') return set;
    const out: StrengthSportSet = { ...set };
    if (isNum(out.weight)) out.weight = conv(out.weight);
    return out;
  };

  const convertExercise = (ex: StrengthSportExercise): StrengthSportExercise => {
    if (!ex || typeof ex !== 'object') return ex;
    const out: StrengthSportExercise = { ...ex };
    if (isNum(out.weight)) out.weight = conv(out.weight);
    if (Array.isArray(out.workSets)) out.workSets = out.workSets.map(convertSet);
    if (Array.isArray(out.warmupSets)) out.warmupSets = out.warmupSets.map(convertSet);
    return out;
  };

  const convertSession = (sess: StrengthSportSession): StrengthSportSession => {
    if (!sess || typeof sess !== 'object') return sess;
    const out: StrengthSportSession = { ...sess };
    if (Array.isArray(out.exercises)) out.exercises = out.exercises.map(convertExercise);
    return out;
  };

  const convertWeek = (wk: StrengthSportWeek): StrengthSportWeek => {
    if (!wk || typeof wk !== 'object') return wk;
    const out: StrengthSportWeek = { ...wk };
    if (Array.isArray(out.sessions)) out.sessions = out.sessions.map(convertSession);
    if (isNum(out.totalTonnage)) out.totalTonnage = conv(out.totalTonnage);
    return out;
  };

  const convertWarmup = (w: any): any => {
    if (!w || typeof w !== 'object' || Array.isArray(w)) return w;
    const nw: any = { ...w };
    if (isNum(nw.weight)) nw.weight = conv(nw.weight);
    return nw;
  };

  const convertLiftPlan = (lift: any): any => {
    if (!lift || typeof lift !== 'object') return lift;
    const out: any = { ...lift };
    for (const key of ['opener', 'second', 'third', 'target']) {
      if (isNum(out[key])) out[key] = conv(out[key]);
    }
    if (Array.isArray(out.warmup)) out.warmup = out.warmup.map(convertWarmup);
    return out;
  };

  const convertMeetPlan = (wl: WLMeetPlan | null | undefined): WLMeetPlan | null | undefined => {
    if (!wl || typeof wl !== 'object') return wl;
    const out: any = { ...wl };
    if (out.snatch !== undefined) out.snatch = convertLiftPlan(out.snatch);
    if (out.cleanJerk !== undefined) out.cleanJerk = convertLiftPlan(out.cleanJerk);
    if (isNum(out.total)) out.total = conv(out.total);
    // sinclair — безразмерный коэффициент, не кг; category/rulesWarnings — строки.
    return out as WLMeetPlan;
  };

  // WeightCutProtocolSS / WeightCutProtocol: кг-поля; weeksOut/фолбэк-граммы/ORS — не веса.
  const convertWeightCutProtocol = (p: any): any => {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return p;
    const out: any = { ...p };
    for (const key of ['targetLossKg', 'startWeightKg', 'targetWeightKg']) {
      if (isNum(out[key])) out[key] = conv(out[key]);
    }
    return out;
  };

  // StrongmanContest: вес снаряда и ступени лестницы — кг; heightCm/distanceM/timeCapS/repsTarget — нет.
  const convertContest = (c: any): any => {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return c;
    const out: any = { ...c };
    if (Array.isArray(out.events)) {
      out.events = out.events.map((ev: any) => {
        if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return ev;
        const eo: any = { ...ev };
        if (isNum(eo.weight)) eo.weight = conv(eo.weight);
        if (Array.isArray(eo.ladderWeights)) {
          eo.ladderWeights = eo.ladderWeights.map((w: any) => (isNum(w) ? conv(w) : w));
        }
        return eo;
      });
    }
    return out;
  };

  const convertForecast = (f: any): any => {
    if (!f || typeof f !== 'object' || Array.isArray(f)) return f;
    const out: any = { ...f };
    if (out.projectedMax !== undefined) {
      const pm = convertWorkMax(out.projectedMax);
      if (pm !== undefined) out.projectedMax = pm;
    }
    if (Array.isArray(out.totalRange)) out.totalRange = out.totalRange.map((v: any) => (isNum(v) ? conv(v) : v));
    // noisePct — процент, note/source — строки.
    return out;
  };

  const convertMockMeet = (mock: any): any => {
    if (!mock || typeof mock !== 'object' || Array.isArray(mock)) return mock;
    const out: any = { ...mock };
    for (const key of ['snatch', 'cleanJerk']) {
      if (Array.isArray(out[key])) out[key] = out[key].map((v: any) => (isNum(v) ? conv(v) : v));
    }
    if (isNum(out.total)) out.total = conv(out.total);
    for (const key of ['snatchWarmup', 'cleanJerkWarmup']) {
      if (Array.isArray(out[key])) out[key] = out[key].map(convertWarmup);
    }
    return out;
  };

  // Волна 22 (B-7): meta проекционной mock-карточки ТА — entryTotalKg это вес (кг);
  // note/strategy — строки. Не мутирует вход.
  const convertMockMeetProjectedMeta = (meta: any): any => {
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return meta;
    const out: any = { ...meta };
    if (isNum(out.entryTotalKg)) out.entryTotalKg = conv(out.entryTotalKg);
    return out;
  };

  const convertStrongmanMock = (mock: any): any => {
    if (!mock || typeof mock !== 'object' || Array.isArray(mock)) return mock;
    const out: any = { ...mock };
    if (isNum(out.totalLoadKg)) out.totalLoadKg = conv(out.totalLoadKg);
    if (Array.isArray(out.events)) {
      out.events = out.events.map((ev: any) => {
        if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return ev;
        const eo: any = { ...ev };
        if (isNum(eo.pm)) eo.pm = conv(eo.pm);
        if (isNum(eo.weight)) eo.weight = conv(eo.weight);
        if (Array.isArray(eo.attempts)) eo.attempts = eo.attempts.map((v: any) => (isNum(v) ? conv(v) : v));
        if (Array.isArray(eo.ladder)) eo.ladder = eo.ladder.map((v: any) => (isNum(v) ? conv(v) : v));
        if (eo.medley && typeof eo.medley === 'object' && !Array.isArray(eo.medley)) {
          const mo: any = { ...eo.medley };
          if (Array.isArray(mo.events)) {
            mo.events = mo.events.map((sub: any) => {
              if (!sub || typeof sub !== 'object' || Array.isArray(sub)) return sub;
              const so: any = { ...sub };
              if (isNum(so.weight)) so.weight = conv(so.weight);
              return so;
            });
          }
          eo.medley = mo;
        }
        return eo;
      });
    }
    return out;
  };

  const convertInputSnapshot = (snap: StrengthSportInput): StrengthSportInput => {
    if (!snap || typeof snap !== 'object') return snap;
    const out: any = { ...snap };
    for (const key of ['bodyweight', 'leanMass', 'wlCategoryKg', 'entryTotalKg', 'weightCutKg']) {
      if (isNum(out[key])) out[key] = conv(out[key]);
    }
    if (out.workMax !== undefined) {
      const wm = convertWorkMax(out.workMax);
      if (wm !== undefined) out.workMax = wm;
    }
    if (out.weightCutProtocolSS) out.weightCutProtocolSS = convertWeightCutProtocol(out.weightCutProtocolSS);
    if (out.weightCutProtocol) out.weightCutProtocol = convertWeightCutProtocol(out.weightCutProtocol);
    if (out.contest) out.contest = convertContest(out.contest);
    if (out.wlMeetPlan !== undefined) out.wlMeetPlan = convertMeetPlan(out.wlMeetPlan);
    return out as StrengthSportInput;
  };

  const next: StrengthSportPlan = { ...plan };
  if (plan.workMax !== undefined) next.workMax = convertWorkMax(plan.workMax) as StrengthSportWorkMax;
  if (Array.isArray(plan.weeksData)) next.weeksData = plan.weeksData.map(convertWeek);
  if (plan.inputSnapshot !== undefined) next.inputSnapshot = convertInputSnapshot(plan.inputSnapshot);
  if (plan.wlMeetPlan !== undefined) next.wlMeetPlan = convertMeetPlan(plan.wlMeetPlan);
  if ((plan as any).forecast !== undefined) (next as any).forecast = convertForecast((plan as any).forecast);
  if ((plan as any).mockMeet !== undefined) (next as any).mockMeet = convertMockMeet((plan as any).mockMeet);
  if ((plan as any).mockMeetProjectedMeta !== undefined) {
    (next as any).mockMeetProjectedMeta = convertMockMeetProjectedMeta((plan as any).mockMeetProjectedMeta);
  }
  if ((plan as any).strongmanMock !== undefined) {
    (next as any).strongmanMock = convertStrongmanMock((plan as any).strongmanMock);
  }
  if ((plan as any).strongmanMockProjectedMeta !== undefined) {
    // В meta стронга только строки/массив строк — весовая конвертация не нужна.
    (next as any).strongmanMockProjectedMeta = (plan as any).strongmanMockProjectedMeta;
  }
  if ((plan as any).weightCutProtocol !== undefined) {
    (next as any).weightCutProtocol = convertWeightCutProtocol((plan as any).weightCutProtocol);
  }
  return next;
}

export interface PlanExportOpts {
  unit?: PlanWeightUnit;
  exportedAt?: string;
  athleteName?: string;
}

/** JSON-экспорт: { format, version, unit, exportedAt, athleteName?, plan }. План не мутируется. */
export function exportPlanJson(plan: StrengthSportPlan, opts?: PlanExportOpts): string {
  const unit: PlanWeightUnit = opts?.unit === 'lb' ? 'lb' : 'kg';
  const outPlan = unit === 'lb' ? convertPlanWeights(plan, 'lb') : plan;
  return JSON.stringify(
    {
      format: PLAN_IO_FORMAT,
      version: PLAN_IO_VERSION,
      unit,
      exportedAt: opts?.exportedAt ?? new Date().toISOString(),
      athleteName: opts?.athleteName,
      plan: outPlan,
    },
    null,
    2,
  );
}

export type PlanImportResult = { ok: true; plan: StrengthSportPlan; warnings: string[] } | { ok: false; error: string };

const VALID_MODES: StrengthSportMode[] = ['weightlifting', 'strongman', 'hybrid'];
const VALID_GOALS: StrengthSportGoal[] = ['strength', 'hypertrophy', 'peaking', 'technique', 'maintenance'];
const VALID_LEVELS: StrengthSportLevel[] = ['beginner', 'intermediate', 'advanced', 'enhanced'];

function parseFirstPositiveInt(raw: unknown, fallback: number): number {
  const m = String(raw ?? '').match(/\d+/);
  if (!m) return fallback;
  const n = parseInt(m[0], 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Числовое значение из числа/строки (в т.ч. с запятой); null — не число. */
function coerceFiniteNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const s = v.trim().replace(',', '.');
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function generateImportedPlanId(): string {
  return `ss_imp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function sumWeekSets(wk: any): number {
  let total = 0;
  for (const sess of Array.isArray(wk?.sessions) ? wk.sessions : []) {
    for (const ex of Array.isArray(sess?.exercises) ? sess.exercises : []) {
      const n = Number(ex?.sets);
      total += Number.isFinite(n) ? n : 0;
    }
  }
  return total;
}

/**
 * Фолбэк суммы недели при импорте без `week.totalTonnage`.
 * F-5: силовой тоннаж только по обычным workSets — event-сеты (distanceM/timeCapS>0)
 * дают 0; legacy без workSets — как plannedTonnageForExerciseSS (сеты не меняются).
 */
function sumWeekTonnage(wk: any): number {
  let total = 0;
  for (const sess of Array.isArray(wk?.sessions) ? wk.sessions : []) {
    for (const ex of Array.isArray(sess?.exercises) ? sess.exercises : []) {
      total += plannedTonnageForExerciseSS(ex);
    }
  }
  return total;
}

/**
 * Структурная валидация/нормализация импортированного плана (до миграции):
 * weeksData/weeks/sessions/exercises/workMax/inputSnapshot, id/name, workSets → sets.
 * Возвращает текст ошибки (без префикса) или null; правит только распарсенную копию.
 */
function validateImportedPlanStructure(plan: any, added: Set<string>): string | null {
  if (!Array.isArray(plan.weeksData)) return 'weeksData отсутствует или не массив';
  if (typeof plan.id !== 'string' || !plan.id.trim()) {
    plan.id = generateImportedPlanId();
    added.add('id');
  }
  if (typeof plan.goal !== 'string' || !VALID_GOALS.includes(plan.goal as StrengthSportGoal)) {
    plan.goal = 'strength';
    added.add('goal');
  }
  if (typeof plan.level !== 'string' || !VALID_LEVELS.includes(plan.level as StrengthSportLevel)) {
    plan.level = 'intermediate';
    added.add('level');
  }
  if (typeof plan.patternId !== 'string' || !plan.patternId.trim()) {
    plan.patternId = 'imported-json';
    added.add('patternId');
  }
  const seenWeekNos = new Set<number>();
  for (let wi = 0; wi < plan.weeksData.length; wi++) {
    const wk = plan.weeksData[wi];
    if (!wk || typeof wk !== 'object' || Array.isArray(wk)) {
      return `weeksData[${wi}] должен быть объектом`;
    }
    if (wk.week === undefined || wk.week === null) {
      wk.week = wi + 1;
      added.add('weeksData[].week');
    } else if (typeof wk.week !== 'number' || !Number.isFinite(wk.week)) {
      return `weeksData[${wi}].week должен быть конечным числом`;
    }
    if (seenWeekNos.has(wk.week)) {
      return `weeksData[${wi}].week ${wk.week} повторяется`;
    }
    seenWeekNos.add(wk.week);
    if (wk.sessions === undefined || wk.sessions === null) {
      wk.sessions = [];
      added.add('weeksData[].sessions');
    } else if (!Array.isArray(wk.sessions)) {
      return `weeksData[${wi}].sessions должен быть массивом`;
    }
    for (let si = 0; si < wk.sessions.length; si++) {
      const sess = wk.sessions[si];
      if (!sess || typeof sess !== 'object' || Array.isArray(sess)) {
        return `weeksData[${wi}].sessions[${si}] должен быть объектом`;
      }
      if (sess.day === undefined || sess.day === null || sess.day === '') {
        sess.day = si + 1;
        added.add('sessions[].day');
      } else {
        const dayN = coerceFiniteNumber(sess.day);
        if (dayN === null) return `weeksData[${wi}].sessions[${si}].day должен быть конечным числом`;
        sess.day = dayN;
      }
      if (sess.week === undefined || sess.week === null || sess.week === '') {
        sess.week = wk.week;
        added.add('sessions[].week');
      } else {
        const sessWeekN = coerceFiniteNumber(sess.week);
        if (sessWeekN === null) return `weeksData[${wi}].sessions[${si}].week должен быть конечным числом`;
        sess.week = sessWeekN;
      }
      if (sess.exercises === undefined || sess.exercises === null) {
        sess.exercises = [];
        added.add('sessions[].exercises');
      } else if (!Array.isArray(sess.exercises)) {
        return `weeksData[${wi}].sessions[${si}].exercises должен быть массивом`;
      }
      for (let ei = 0; ei < sess.exercises.length; ei++) {
        const ex = sess.exercises[ei];
        if (!ex || typeof ex !== 'object' || Array.isArray(ex)) {
          return `weeksData[${wi}].sessions[${si}].exercises[${ei}] должен быть объектом`;
        }
        if (typeof ex.id !== 'string' || ex.id.trim() === '') {
          return `weeksData[${wi}].sessions[${si}].exercises[${ei}] без корректного id`;
        }
        if (ex.name === undefined || ex.name === null) added.add('exercises[].name');
        ex.name = String(ex.name ?? ex.id);
        if (!Array.isArray(ex.workSets)) {
          ex.workSets = legacyWorkSets(ex);
          // F-5: legacy event-упражнение (distanceM/timeCapS на упражнении) сохраняет
          // event-единицы в синтезированных workSets — иначе фолбэк totalTonnage
          // посчитал бы вес×повторы как силовой тоннаж.
          const legacyDist = coerceFiniteNumber(ex.distanceM);
          const legacyCap = coerceFiniteNumber(ex.timeCapS);
          if (legacyDist !== null && legacyDist > 0) {
            for (const ws of ex.workSets) if (ws.distanceM == null) ws.distanceM = legacyDist;
          }
          if (legacyCap !== null && legacyCap > 0) {
            for (const ws of ex.workSets) if (ws.timeCapS == null) ws.timeCapS = legacyCap;
          }
          added.add('exercises[].workSets');
        } else {
          // Валидируем/нормализуем каждый сет: null/нечисловые reps/weight ломают UI/раннер/печать.
          for (let wsi = 0; wsi < ex.workSets.length; wsi++) {
            const ws = ex.workSets[wsi];
            if (!ws || typeof ws !== 'object' || Array.isArray(ws)) {
              return `weeksData[${wi}].sessions[${si}].exercises[${ei}].workSets[${wsi}] должен быть объектом`;
            }
            const repsN = Number(ws.reps);
            const weightN = Number(ws.weight);
            if (!Number.isFinite(repsN) || !Number.isFinite(weightN)) {
              return `weeksData[${wi}].sessions[${si}].exercises[${ei}].workSets[${wsi}] без числовых reps/weight`;
            }
            ws.reps = repsN;
            ws.weight = weightN;
            for (const key of ['pct', 'rpe', 'rir', 'restSeconds'] as const) {
              if (typeof ws[key] === 'string') {
                const n = coerceFiniteNumber(ws[key]);
                if (n !== null) ws[key] = n;
              }
            }
            ws.rir = Number.isFinite(Number(ws.rir)) ? Number(ws.rir) : 0;
          }
        }
        for (const key of ['weight', 'reps', 'rir'] as const) {
          if (typeof ex[key] === 'string') {
            const n = coerceFiniteNumber(ex[key]);
            if (n !== null) ex[key] = n;
          }
        }
        ex.sets = ex.workSets.length;
      }
    }
  }
  if (plan.workMax === undefined) {
    plan.workMax = {};
    added.add('workMax');
  } else if (!plan.workMax || typeof plan.workMax !== 'object' || Array.isArray(plan.workMax)) {
    return 'workMax должен быть объектом';
  }
  if (plan.inputSnapshot === undefined || plan.inputSnapshot === null) {
    plan.inputSnapshot = {};
    added.add('inputSnapshot');
  } else if (typeof plan.inputSnapshot !== 'object' || Array.isArray(plan.inputSnapshot)) {
    return 'inputSnapshot должен быть объектом';
  }
  return null;
}

/** Дозаполнение отсутствующих полей (как migratePlan в strength-sport-storage). */
function migrateImportedPlan(plan: any, added: Set<string>): void {
  if (!Array.isArray(plan.rationale)) {
    plan.rationale = [];
    added.add('rationale');
  }
  if (!plan.validation || typeof plan.validation !== 'object' || Array.isArray(plan.validation)) {
    plan.validation = { ok: true, warnings: [], errors: [] };
    added.add('validation');
  }
  // Волна 2A (P2-8): buildWarningsStale — только boolean; битое значение отбрасываем.
  if (plan.buildWarningsStale !== undefined && typeof plan.buildWarningsStale !== 'boolean') {
    delete plan.buildWarningsStale;
  }
  const weekCount = Array.isArray(plan.weeksData) ? plan.weeksData.length : 0;
  if (typeof plan.weeks !== 'number' || !Number.isFinite(plan.weeks) || plan.weeks !== weekCount) {
    plan.weeks = weekCount;
    added.add('weeks');
  }
  for (const wk of plan.weeksData) {
    if (wk.taper === undefined || wk.taper === null) {
      wk.taper = false;
      added.add('weeksData[].taper');
    }
    if (wk.phase === undefined || wk.phase === null) {
      wk.phase = 'accumulation';
      added.add('weeksData[].phase');
    }
    if (wk.totalSets === undefined) {
      wk.totalSets = sumWeekSets(wk);
      added.add('weeksData[].totalSets');
    }
    if (wk.totalTonnage === undefined) {
      wk.totalTonnage = sumWeekTonnage(wk);
      added.add('weeksData[].totalTonnage');
    }
  }
}

/**
 * Локальный пересчёт usedPlaceholderWorkMax для импортированного плана:
 * ключи workMax, для которых basePmFallbackKey дал placeholder-фолбэк (60/80/100/120).
 * Bodyweight-упражнения пропускаются; пусто → поле не выставляется.
 */
function inferUsedPlaceholderWorkMax(plan: StrengthSportPlan): string[] {
  const out = new Set<string>();
  const wm = plan.workMax || {};
  for (const wk of plan.weeksData || []) {
    for (const sess of wk?.sessions || []) {
      for (const ex of sess?.exercises || []) {
        if (!ex?.id) continue;
        if (isBodyweightExerciseSS(ex.id)) continue;
        if (!Object.prototype.hasOwnProperty.call(SS_EX_META, ex.id)) continue;
        const key = basePmFallbackKey(ex.id, wm);
        if (key) out.add(key);
      }
    }
  }
  return [...out].sort();
}

/** Импорт JSON: валидация конверта/структуры, миграция полей, lb→kg, человекочитаемые ошибки. */
export function importPlanJson(raw: string): PlanImportResult {
  let data: any;
  try {
    data = JSON.parse(String(raw));
  } catch (e) {
    return { ok: false, error: `Некорректный JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: 'Некорректный JSON: ожидается объект файла плана.' };
  }
  if (data.format !== PLAN_IO_FORMAT) {
    return {
      ok: false,
      error: `Файл не является экспортом плана BodyBuildHealth: ожидается format «${PLAN_IO_FORMAT}», получено «${String(data.format)}».`,
    };
  }
  if (data.version !== PLAN_IO_VERSION) {
    return {
      ok: false,
      error: `Неподдерживаемая версия формата: ${String(data.version)}. Поддерживается версия ${PLAN_IO_VERSION}.`,
    };
  }
  if (data.unit !== 'kg' && data.unit !== 'lb') {
    return { ok: false, error: `Некорректная единица веса «${String(data.unit)}»: ожидается kg или lb.` };
  }
  const planObj = data.plan;
  if (!planObj || typeof planObj !== 'object' || Array.isArray(planObj)) {
    return { ok: false, error: 'В файле нет объекта плана (поле plan).' };
  }
  if (!Array.isArray(planObj.weeksData)) {
    return { ok: false, error: 'Некорректная структура плана: weeksData отсутствует или не массив.' };
  }
  if (typeof planObj.mode !== 'string' || !VALID_MODES.includes(planObj.mode as StrengthSportMode)) {
    return {
      ok: false,
      error: 'Повреждённый план: некорректный или отсутствующий mode (ожидается weightlifting, strongman или hybrid).',
    };
  }
  try {
    const plan: any = planObj;
    const added = new Set<string>();
    const structError = validateImportedPlanStructure(plan, added);
    if (structError) return { ok: false, error: `Некорректная структура плана: ${structError}.` };
    // Волна 2A: source сохраняется, только если форма валидна (isPlanSourceShape);
    // legacy без source → undefined, невалидный source отбрасывается с предупреждением.
    let droppedInvalidSource = false;
    if (plan.source !== undefined && !isPlanSourceShape(plan.source)) {
      delete plan.source;
      droppedInvalidSource = true;
    }
    const normalized: StrengthSportPlan =
      data.unit === 'lb' ? convertPlanWeights(plan as StrengthSportPlan, 'kg') : (plan as StrengthSportPlan);
    migrateImportedPlan(normalized, added);
    const placeholderKeys = inferUsedPlaceholderWorkMax(normalized);
    if (placeholderKeys.length) normalized.usedPlaceholderWorkMax = placeholderKeys;
    else delete normalized.usedPlaceholderWorkMax;
    const warnings: string[] = [];
    if (added.size) warnings.push(`Добавлены отсутствующие поля: ${Array.from(added).join(', ')}`);
    if (droppedInvalidSource) {
      warnings.push('Поле source отброшено: некорректная форма происхождения плана');
    }
    return { ok: true, plan: normalized, warnings };
  } catch (e) {
    return {
      ok: false,
      error: `Не удалось импортировать план: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

/** CSV-экспорт: единый источник формата 16 колонок — buildStrengthCsv. */
export function exportPlanCsv(plan: StrengthSportPlan): string {
  return buildStrengthCsv(plan);
}

const CSV_COLUMNS = [
  'Неделя',
  'Фаза',
  'День',
  'Тренировка',
  'Характер',
  'Упражнение',
  'Сеты',
  'Повторы',
  'Вес',
  '%ПМ',
  'RIR',
  'Темп',
  'Отдыхс',
  'Дист',
  'ВремяCap',
  'Комментарий',
] as const;

/** Парсер CSV: разделитель `;`, кавычки `"..."` с `""`, BOM, CRLF/LF, переводы строк внутри кавычек. */
function parseCsvRows(raw: string): string[][] {
  const text = String(raw ?? '').replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === '"') {
      field += ch;
    } else if (ch === ';') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function parseNumOrDefault(raw: string | undefined, fallback: number): number {
  const s = String(raw ?? '')
    .trim()
    .replace(',', '.');
  if (!s) return fallback;
  const n = Number(s);
  return Number.isFinite(n) ? n : fallback;
}

/** Необязательное положительное число из CSV-ячейки; пусто/мусор/≤0 → undefined. */
function parseOptionalPositiveNum(raw: string | undefined): number | undefined {
  const s = String(raw ?? '')
    .trim()
    .replace(',', '.');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function parseRequiredPositiveInt(raw: string | undefined): number | null {
  const s = String(raw ?? '')
    .trim()
    .replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1) return null;
  return n;
}

function slugExerciseName(name: string): string {
  const slug = String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, '_')
    .replace(/^_+|_+$/g, '');
  return slug || 'exercise';
}

/**
 * CSV-импорт формата buildStrengthCsv: план-скелет без дат и ПМ.
 * Строки группируются по неделям (сортировка по week) и дням (по day);
 * упражнение из строки — id=slug имени, group/pattern='custom', role='accessory'.
 */
export function importPlanCsv(raw: string, opts?: { mode?: StrengthSportMode }): PlanImportResult {
  if (typeof raw !== 'string' || raw.replace(/^\uFEFF/, '').trim() === '') {
    return { ok: false, error: 'CSV пуст: нет данных для импорта.' };
  }
  const rows = parseCsvRows(raw);
  let headerRowIdx = -1;
  let headerRow: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].some((c) => String(c ?? '').trim() !== '')) {
      headerRowIdx = i;
      headerRow = rows[i];
      break;
    }
  }
  if (headerRowIdx < 0) return { ok: false, error: 'CSV пуст: нет данных для импорта.' };

  const colIndex = new Map<string, number>();
  headerRow.forEach((h, i) => {
    const name = String(h ?? '')
      .replace(/^\uFEFF/, '')
      .trim();
    if (name && !colIndex.has(name)) colIndex.set(name, i);
  });
  const missing = CSV_COLUMNS.filter((col) => !colIndex.has(col));
  if (missing.length) {
    return {
      ok: false,
      error: `В заголовке CSV отсутствуют колонки: ${missing.join(', ')}. Ожидается формат экспорта плана (разделитель «;», 16 колонок).`,
    };
  }
  const cell = (row: string[], col: (typeof CSV_COLUMNS)[number]): string => {
    const idx = colIndex.get(col);
    if (idx === undefined || idx < 0 || idx >= row.length) return '';
    return String(row[idx] ?? '');
  };

  interface Bucket {
    week: number;
    phase: string;
    sessions: Map<
      number,
      {
        day: number;
        sessionTag: string;
        character: 'тяж' | 'памп' | 'лёг';
        exercises: StrengthSportExercise[];
      }
    >;
  }
  const buckets = new Map<number, Bucket>();
  let maxWeek = 0;

  for (let ri = headerRowIdx + 1; ri < rows.length; ri++) {
    const row = rows[ri];
    if (!row) continue;
    if (row.every((c) => String(c ?? '').trim() === '')) continue;
    const lineNo = ri + 1;

    const weekRaw = cell(row, 'Неделя');
    const week = parseRequiredPositiveInt(weekRaw);
    if (week === null) {
      return {
        ok: false,
        error: `Строка ${lineNo}: некорректная неделя «${weekRaw}» (ожидается целое число ≥ 1).`,
      };
    }
    const dayRaw = cell(row, 'День');
    const day = parseRequiredPositiveInt(dayRaw);
    if (day === null) {
      return {
        ok: false,
        error: `Строка ${lineNo}: некорректный день «${dayRaw}» (ожидается целое число ≥ 1).`,
      };
    }
    const setsRaw = cell(row, 'Сеты');
    const sets = parseRequiredPositiveInt(setsRaw);
    if (sets === null) {
      return {
        ok: false,
        error: `Строка ${lineNo}: некорректное число сетов «${setsRaw}» (ожидается целое число ≥ 1).`,
      };
    }

    const phase = cell(row, 'Фаза').trim() || 'accumulation';
    const tag = cell(row, 'Тренировка');
    const charRaw = cell(row, 'Характер').trim();
    const character: 'тяж' | 'памп' | 'лёг' =
      charRaw === 'тяж' || charRaw === 'памп' || charRaw === 'лёг' ? charRaw : 'тяж';
    const name = cell(row, 'Упражнение');
    const repsRaw = cell(row, 'Повторы');
    const repsNum = parseFirstPositiveInt(repsRaw, 5);
    const weight = parseNumOrDefault(cell(row, 'Вес'), 0);
    const pct = parseNumOrDefault(cell(row, '%ПМ'), 0);
    const rir = parseNumOrDefault(cell(row, 'RIR'), 0);
    const tempo = cell(row, 'Темп');
    const restSeconds = parseNumOrDefault(cell(row, 'Отдыхс'), 0);
    const distanceM = parseOptionalPositiveNum(cell(row, 'Дист'));
    const timeCapS = parseOptionalPositiveNum(cell(row, 'ВремяCap'));
    const comment = cell(row, 'Комментарий');

    const workSets: StrengthSportSet[] = Array.from({ length: sets }, () => ({
      reps: repsNum,
      rir,
      weight,
      pct,
      tempo,
      restSeconds,
      ...(distanceM !== undefined ? { distanceM } : {}),
      ...(timeCapS !== undefined ? { timeCapS } : {}),
    }));
    const exercise: StrengthSportExercise = {
      id: slugExerciseName(name),
      name,
      group: 'custom',
      pattern: 'custom',
      role: 'accessory',
      character,
      sets,
      reps: repsRaw,
      rir,
      weight,
      workSets,
      tempo,
      restSeconds,
      comment,
    };

    let bucket = buckets.get(week);
    if (!bucket) {
      bucket = { week, phase, sessions: new Map() };
      buckets.set(week, bucket);
    }
    let sess = bucket.sessions.get(day);
    if (!sess) {
      sess = { day, sessionTag: tag, character, exercises: [] };
      bucket.sessions.set(day, sess);
    }
    sess.exercises.push(exercise);
    if (week > maxWeek) maxWeek = week;
  }

  if (!buckets.size) return { ok: false, error: 'CSV не содержит строк плана.' };

  const mode: StrengthSportMode = opts?.mode ?? 'weightlifting';
  const weeksData: StrengthSportWeek[] = Array.from(buckets.values())
    .sort((a, b) => a.week - b.week)
    .map((bucket) => {
      const sessions: StrengthSportSession[] = Array.from(bucket.sessions.values())
        .sort((a, b) => a.day - b.day)
        .map((s) => ({
          day: s.day,
          week: bucket.week,
          sessionTag: s.sessionTag,
          character: s.character,
          exercises: s.exercises,
        }));
      const wk: StrengthSportWeek = {
        week: bucket.week,
        phase: bucket.phase as StrengthSportWeek['phase'],
        taper: false,
        sessions,
        totalSets: sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0),
        // F-5: event-сеты (Дист/ВремяCap в CSV) дают сеты, но не силовой тоннаж.
        totalTonnage: sessions.reduce(
          (a, s) => a + s.exercises.reduce((x, e) => x + plannedTonnageForExerciseSS(e), 0),
          0,
        ),
      };
      return wk;
    });
  const maxSessions = weeksData.reduce((a, w) => Math.max(a, w.sessions.length), 0);
  const plan: StrengthSportPlan = {
    id: `imported_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    mode,
    goal: 'strength',
    level: 'intermediate',
    weeks: maxWeek,
    patternId: 'imported-csv',
    weeksData,
    workMax: {},
    validation: { ok: true, warnings: [], errors: [] },
    rationale: ['Импорт CSV'],
    inputSnapshot: {
      mode,
      goal: 'strength',
      level: 'intermediate',
      weeks: maxWeek,
      daysPerWeek: Math.min(6, Math.max(2, maxSessions || 2)),
      workMax: {},
    },
  };
  return { ok: true, plan, warnings: [] };
}

function escHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Формат веса для пакета тренеру: кг/фунты (1 кг = 2.2046226218 lb), округление до 0.01. */
function formatCoachWeight(v: unknown, unit: PlanWeightUnit): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  const value = unit === 'lb' ? kgToLb(n) : n;
  const rounded = Math.round(value * 100) / 100;
  return `${rounded} ${unit}`;
}

function buildCoachAttemptsHtml(wl: WLMeetPlan | null | undefined, unit: PlanWeightUnit, athleteName?: string): string {
  const who = athleteName ? ` · ${escHtml(athleteName)}` : '';
  const head = `<h2 style="font-size:16px;font-weight:800;margin:0 0 8px;letter-spacing:-0.01em">📋 Заявки на старт (пакет тренеру${who})</h2>`;
  const hasMeet = !!wl && typeof wl === 'object' && !!wl.snatch && !!wl.cleanJerk;
  if (!hasMeet) {
    return `<section data-coach-attempts="1" style="margin:16px 0;padding:14px 16px;border:1px solid #e5e7eb;border-radius:12px;background:#fff">${head}<p style="font-size:12px;margin:4px 0;color:#374151">Попытки: нет данных о заявках (план попыток не рассчитан).</p><p style="font-size:10px;margin:4px 0;color:#6b7280">Единица веса: ${escHtml(unit)}. Методика и обоснование упражнений — в разделах выше или ниже.</p></section>`;
  }
  const meet = wl as WLMeetPlan;
  const th = (label: string) =>
    `<th style="border:1px solid #ddd;padding:6px 8px;background:#f3f4f6;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;text-align:left">${escHtml(label)}</th>`;
  const row = (label: string, lift: { opener?: number; second?: number; third?: number } | undefined) =>
    `<tr><td style="border:1px solid #e5e7eb;padding:5px 8px;font-size:12px;font-weight:700">${escHtml(label)}</td>` +
    `<td style="border:1px solid #e5e7eb;padding:5px 8px;font-size:12px">${escHtml(formatCoachWeight(lift?.opener, unit))}</td>` +
    `<td style="border:1px solid #e5e7eb;padding:5px 8px;font-size:12px">${escHtml(formatCoachWeight(lift?.second, unit))}</td>` +
    `<td style="border:1px solid #e5e7eb;padding:5px 8px;font-size:12px">${escHtml(formatCoachWeight(lift?.third, unit))}</td></tr>`;
  const strategyText = meet.strategy ? ` · стратегия: ${escHtml(String(meet.strategy))}` : '';
  const totalText = formatCoachWeight((meet as any).total, unit);
  return (
    `<section data-coach-attempts="1" style="margin:16px 0;padding:14px 16px;border:1px solid #e5e7eb;border-radius:12px;background:#fff">` +
    head +
    `<table style="width:100%;border-collapse:collapse"><tr>${th('Упражнение')}${th('1-я попытка')}${th('2-я попытка')}${th('3-я попытка')}</tr>` +
    row('Рывок', meet.snatch) +
    row('Толчок', meet.cleanJerk) +
    `</table>` +
    `<p style="font-size:13px;margin:8px 0 4px;font-weight:800">Тотал: ${escHtml(totalText)}</p>` +
    `<p style="font-size:10px;margin:4px 0;color:#6b7280">Итоговый тотал — сумма третьих попыток рывка и толчка${strategyText}. Единица веса: ${escHtml(unit)}; значения попыток округлены до 0.01 ${escHtml(unit)}. Методика тренинга и обоснование упражнений («что / зачем / почему») — в разделах печати выше.</p>` +
    `</section>`
  );
}

/**
 * «Пакет тренеру»: HTML-печать плана (buildStrengthPrintHtml) + блок попыток из wlMeetPlan
 * (рывок/толчок 1–3 + тотал, иначе «нет данных о заявках»).
 * Базовая печать всегда строится в кг (подписи «кг» соответствуют значениям), а секция
 * `data-coach-attempts` — в выбранной единице unit: 'lb' пересчитывает значения попыток
 * ×2.2046226218 (1/KG_PER_LB) с суффиксом lb и округлением до 0.01, 'kg' — как есть.
 */
export function buildCoachPackageHtml(
  plan: StrengthSportPlan,
  opts?: { unit?: PlanWeightUnit; athleteName?: string },
): string {
  const unit: PlanWeightUnit = opts?.unit === 'lb' ? 'lb' : 'kg';
  const base = buildStrengthPrintHtml(plan);
  const attempts = buildCoachAttemptsHtml(plan.wlMeetPlan, unit, opts?.athleteName);
  const fallbackMethodology = base.includes('Методика тренинга') ? '' : buildMethodologySection(plan.mode);
  const fallbackWhy = base.includes('Что / зачем / почему') ? '' : buildExerciseWhySection(plan);
  const extras = `${fallbackMethodology}${fallbackWhy}${attempts}`;
  const closeIdx = base.lastIndexOf('</body>');
  if (closeIdx >= 0) return `${base.slice(0, closeIdx)}${extras}${base.slice(closeIdx)}`;
  return `${base}${extras}`;
}
