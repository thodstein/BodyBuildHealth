/**
 * combat-round-timer.ts — P1-6: таймер раундов / «режим перчаток» для боевой
 * кондиции и структурного боя.
 *
 * Чистый слой без Date.now: часы передаёт вызывающий (`nowMs`), поэтому
 * расписание, переходы фаз и сигналы детерминированно тестируются.
 *
 * Синхронизация с планом:
 *  - `fightSim` — готовый блок `ConditioningSession.fightSim` (combat-fight-sim);
 *  - `fightMinutes` — длина раунда в минутах как `CombatInput.fightMinutes`
 *    (кламп 1..12 мин, как в `buildCombatFightSim`);
 *  - без явных чисел берётся канон `cardio-combat-8` через
 *    `FIGHT_SIM_WORK_SEC=180` / `FIGHT_SIM_REST_SEC=60`, а число раундов
 *    считается из бюджета `minutes` как `floor(бюджет / цикл)`.
 *
 * Границы честности:
 *  - это формат/таймер, а не медицинский норматив: пульс/пороги не заявляем;
 *  - нулевой/противоречивый вход → `{ ok: false, reason }`, без NaN;
 *  - отдых после последнего раунда в расписание не входит: таймер
 *    заканчивается на конце работы последнего раунда;
 *  - превышение бюджета `minutes` не обрезается молча — `fitsBudget: false`
 *    и строка в `note`;
 *  - предупреждающие сигналы (`warningSec`) — настройка таймера (по умолчанию
 *    10 с до конца отрезка), а не физиологический порог.
 */
import {
  FIGHT_MINUTES_MAX,
  FIGHT_MINUTES_MIN,
  FIGHT_SIM_REST_SEC,
  FIGHT_SIM_WORK_SEC,
  formatCombatFightSimLine,
  type CombatFightSim,
} from './combat-fight-sim.engine';
import type { CombatPlan } from './combat.types';
import { ruCount } from '../ru-plural';

// ─── Технические рамки таймера (защита от мусора, не нормативы) ─────────────

export const ROUND_TIMER_WORK_MIN_SEC = 5;
export const ROUND_TIMER_WORK_MAX_SEC = 1800;
export const ROUND_TIMER_REST_MAX_SEC = 1800;
export const ROUND_TIMER_ROUNDS_MAX = 99;
export const ROUND_TIMER_EMOM_WORK_MAX_SEC = 60;
export const ROUND_TIMER_PREP_MAX_SEC = 600;
export const ROUND_TIMER_WARNING_DEFAULT_SEC: readonly number[] = [10];
/** Шаг тика UI: 250 мс — секунды не отстают, а сигналы ловятся точно. */
export const ROUND_TIMER_TICK_MS = 250;

export type CombatRoundPhase = 'prep' | 'work' | 'rest' | 'done';

export interface CombatRoundSegment {
  /** 1-based номер раунда; для prep — 1. */
  round: number;
  phase: 'prep' | 'work' | 'rest';
  /** Смещение от старта таймера, целые секунды. */
  startSec: number;
  endSec: number;
  durationSec: number;
}

export type CombatRoundSignalKind = 'warning' | 'prep-end' | 'work-end' | 'rest-end' | 'done';

/** Абсолютный (от старта плана) сигнал: на каком пороге звучать/вибрировать. */
export interface CombatRoundSignal {
  atSec: number;
  kind: CombatRoundSignalKind;
  phase: 'prep' | 'work' | 'rest';
  round: number;
  /** Для `warning` — сколько секунд осталось до конца отрезка. */
  remainingSec?: number;
  /** Короткая русская подсказка (что происходит). */
  label: string;
}

export interface CombatRoundPlan {
  mode: 'rounds' | 'emom';
  rounds: number;
  workSec: number;
  restSec: number;
  prepSec: number;
  totalSec: number;
  /** Бюджет из `minutes` (сек) или null, если бюджет не задавали. */
  budgetSec: number | null;
  /** Укладывается ли `totalSec` в бюджет; null — бюджета нет. */
  fitsBudget: boolean | null;
  segments: CombatRoundSegment[];
  signals: CombatRoundSignal[];
  /** Отсортированные пороги предупреждений (секунды до конца отрезка). */
  warningSec: number[];
  /** Что стало источником чисел: блок боя плана, явные поля или бюджет минут. */
  source: 'fightSim' | 'explicit' | 'minutes';
  /** Что поджали/проигнорировали — показываем честно, а не молчим. */
  adjustments: string[];
  /** Человекочитаемая строка о формате и границах (не норматив). */
  note: string;
}

export type CombatRoundPlanBuild = { ok: true; plan: CombatRoundPlan } | { ok: false; reason: string };

export interface CombatRoundTimerInput {
  /** Бюджет таймера, минуты (длительность сессии кондиции/пресета). */
  minutes?: number | null;
  /** Явное число раундов (1..99). Без него — из `minutes` или `fightSim`. */
  rounds?: number | null;
  /** Работа раунда, секунды (приоритет над fightMinutes/fightSim/каноном). */
  workSec?: number | null;
  /** Отдых между раундами, секунды (EMOM: всегда 60 − работа). */
  restSec?: number | null;
  /** EMOM: работа каждую минуту, отдых = 60 − workSec внутри минуты. */
  emom?: boolean;
  /** Длина раунда в минутах, как `CombatInput.fightMinutes` (кламп 1..12 мин). */
  fightMinutes?: number | null;
  /** Готовый блок боя из плана (`ConditioningSession.fightSim`). */
  fightSim?: Pick<CombatFightSim, 'mode' | 'rounds' | 'workSec' | 'restSec'> | null;
  /** Подготовка перед первым раундом, секунды (по умолчанию 0 — не выдумываем). */
  prepSec?: number | null;
  /** Порог(и) предупреждения, секунды до конца отрезка (по умолчанию [10]). */
  warningSec?: number | number[] | null;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const pluralSec = (sec: number): string => {
  if (!isNum(sec) || sec <= 0) return '0 с';
  if (sec % 60 === 0) return `${sec / 60} мин`;
  return `${sec} с`;
};

/**
 * Построить детерминированное расписание раундов/отдыха/EMOM.
 *
 * Приоритет источников: явные `workSec`/`fightMinutes`/`rounds`/`restSec` →
 * `fightSim` из плана → канон `cardio-combat-8` (180/60) и расчёт раундов из
 * `minutes`. Если не из чего собрать хотя бы один раунд — `{ ok: false }`.
 */
export function buildCombatRoundPlan(input: CombatRoundTimerInput | null | undefined): CombatRoundPlanBuild {
  const inp: CombatRoundTimerInput = input && typeof input === 'object' ? input : {};
  const adjustments: string[] = [];

  // 1. Бюджет минут (0/отрицательный — честный отказ, а не пустой таймер).
  let budgetSec: number | null = null;
  if (isNum(inp.minutes)) {
    if (inp.minutes <= 0) {
      return { ok: false, reason: '0 минут — таймеру нечего вести' };
    }
    budgetSec = Math.round(inp.minutes * 60);
    if (budgetSec < 1) {
      return { ok: false, reason: 'Бюджет меньше секунды — таймер не запускается' };
    }
  } else if (inp.minutes != null) {
    adjustments.push('minutes: некорректное значение проигнорировано');
  }

  // 2. Блок боя из плана (валидный — если есть работа и число раундов).
  const fsRaw = inp.fightSim && typeof inp.fightSim === 'object' ? inp.fightSim : null;
  const fsWorkRaw = fsRaw && isNum(fsRaw.workSec) && fsRaw.workSec > 0 ? Math.trunc(fsRaw.workSec) : null;
  const fsRoundsRaw = fsRaw && isNum(fsRaw.rounds) && fsRaw.rounds >= 1 ? Math.trunc(fsRaw.rounds) : null;
  const fsRestRaw = fsRaw && isNum(fsRaw.restSec) && fsRaw.restSec >= 0 ? Math.trunc(fsRaw.restSec) : null;
  const fsValid = !!fsRaw && fsWorkRaw != null && fsRoundsRaw != null;
  const fsWork = fsValid ? fsWorkRaw : null;
  const fsRounds = fsValid ? fsRoundsRaw : null;
  const fsRest = fsValid ? fsRestRaw : null;

  const emom = inp.emom === true ? true : inp.emom === false ? false : fsValid && fsRaw!.mode === 'emom';
  let usedExplicit = false;
  let usedFightSim = false;

  // 3. Работа раунда.
  let workSec: number | null = null;
  if (isNum(inp.workSec) && inp.workSec > 0) {
    workSec = Math.trunc(inp.workSec);
    usedExplicit = true;
  } else if (isNum(inp.fightMinutes) && inp.fightMinutes > 0) {
    const clampedMin = Math.min(FIGHT_MINUTES_MAX, Math.max(FIGHT_MINUTES_MIN, inp.fightMinutes));
    if (clampedMin !== inp.fightMinutes) {
      adjustments.push(`fightMinutes ${inp.fightMinutes} → ${clampedMin} мин (рамки канона 1..12)`);
    }
    workSec = Math.round(clampedMin * 60);
    usedExplicit = true;
  } else if (fsWork != null) {
    workSec = fsWork;
    usedFightSim = true;
  } else if (emom) {
    // EMOM по умолчанию — полная минута работы.
    workSec = ROUND_TIMER_EMOM_WORK_MAX_SEC;
  } else if (budgetSec != null || (isNum(inp.rounds) && inp.rounds >= 1) || fsValid) {
    workSec = FIGHT_SIM_WORK_SEC;
  }
  if (workSec == null) {
    return {
      ok: false,
      reason: 'Не задано время раунда: нужны workSec/fightMinutes/fightSim, минуты или раунды',
    };
  }
  if (emom && workSec > ROUND_TIMER_EMOM_WORK_MAX_SEC) {
    return {
      ok: false,
      reason: `EMOM: работа ${workSec} с не укладывается в минуту (максимум ${ROUND_TIMER_EMOM_WORK_MAX_SEC} с)`,
    };
  }
  if (workSec < ROUND_TIMER_WORK_MIN_SEC) {
    adjustments.push(`workSec ${workSec} → ${ROUND_TIMER_WORK_MIN_SEC} с (минимум)`);
    workSec = ROUND_TIMER_WORK_MIN_SEC;
  }
  if (workSec > ROUND_TIMER_WORK_MAX_SEC) {
    adjustments.push(`workSec ${workSec} → ${ROUND_TIMER_WORK_MAX_SEC} с (максимум)`);
    workSec = ROUND_TIMER_WORK_MAX_SEC;
  }

  // 4. Отдых: EMOM — остаток минуты; иначе явный → fightSim → канон 60 с.
  let restSec: number;
  if (emom) {
    restSec = Math.max(0, 60 - workSec);
    if (inp.restSec != null && isNum(inp.restSec) && Math.trunc(inp.restSec) !== restSec) {
      adjustments.push(`EMOM: отдых = 60 − работа = ${restSec} с (restSec ${inp.restSec} с игнорирован)`);
    }
  } else if (isNum(inp.restSec)) {
    restSec = Math.max(0, Math.trunc(inp.restSec));
    if (restSec !== inp.restSec) adjustments.push(`restSec ${inp.restSec} → ${restSec} с`);
    usedExplicit = true;
  } else if (inp.restSec != null) {
    adjustments.push('restSec: некорректное значение проигнорировано');
    restSec = fsRest != null ? fsRest : FIGHT_SIM_REST_SEC;
    usedFightSim = fsRest != null;
  } else if (fsRest != null) {
    restSec = fsRest;
    usedFightSim = true;
  } else {
    restSec = FIGHT_SIM_REST_SEC;
  }
  if (restSec > ROUND_TIMER_REST_MAX_SEC) {
    adjustments.push(`restSec ${restSec} → ${ROUND_TIMER_REST_MAX_SEC} с (максимум)`);
    restSec = ROUND_TIMER_REST_MAX_SEC;
  }

  // 5. Число раундов: явно → fightSim → из бюджета минут.
  let rounds: number | null = null;
  if (isNum(inp.rounds) && inp.rounds >= 1) {
    rounds = Math.trunc(inp.rounds);
    usedExplicit = true;
  } else if (inp.rounds != null && !isNum(inp.rounds)) {
    adjustments.push('rounds: некорректное значение проигнорировано');
  } else if (fsRounds != null) {
    rounds = fsRounds;
    usedFightSim = true;
  } else if (budgetSec != null) {
    const cycleSec = emom ? 60 : workSec + restSec;
    const fits = Math.floor(budgetSec / cycleSec);
    if (fits < 1) {
      return {
        ok: false,
        reason: `В бюджет ${pluralSec(budgetSec)} не влезает ни одного раунда (цикл ${workSec} с + ${restSec} с)`,
      };
    }
    rounds = fits;
  }
  if (rounds == null) {
    return { ok: false, reason: 'Не задано число раундов: нужны rounds, минуты или fightSim' };
  }
  if (rounds > ROUND_TIMER_ROUNDS_MAX) {
    adjustments.push(`rounds ${rounds} → ${ROUND_TIMER_ROUNDS_MAX} (максимум таймера)`);
    rounds = ROUND_TIMER_ROUNDS_MAX;
  }
  if (rounds < 1) rounds = 1;

  // 6. Подготовка (только явно; 0 — не выдумываем).
  let prepSec = 0;
  if (isNum(inp.prepSec) && inp.prepSec > 0) {
    prepSec = Math.trunc(inp.prepSec);
    if (prepSec > ROUND_TIMER_PREP_MAX_SEC) {
      adjustments.push(`prepSec ${prepSec} → ${ROUND_TIMER_PREP_MAX_SEC} с (максимум)`);
      prepSec = ROUND_TIMER_PREP_MAX_SEC;
    }
  } else if (inp.prepSec != null && !isNum(inp.prepSec)) {
    adjustments.push('prepSec: некорректное значение проигнорировано');
  }

  // 7. Пороги предупреждений (настройка таймера, не норматив).
  const warningRaw: unknown[] = Array.isArray(inp.warningSec)
    ? inp.warningSec
    : inp.warningSec != null
      ? [inp.warningSec]
      : [...ROUND_TIMER_WARNING_DEFAULT_SEC];
  const warningSec = [
    ...new Set(
      warningRaw
        .filter((v): v is number => isNum(v))
        .map((v) => Math.trunc(v))
        .filter((v) => v >= 1),
    ),
  ].sort((a, b) => a - b);

  // 8. Сегменты: prep (если задан) → работа/отдых по раундам, без отдыха в конце.
  const segments: CombatRoundSegment[] = [];
  let cursor = 0;
  if (prepSec > 0) {
    segments.push({ round: 1, phase: 'prep', startSec: 0, endSec: prepSec, durationSec: prepSec });
    cursor = prepSec;
  }
  for (let r = 1; r <= rounds; r++) {
    segments.push({ round: r, phase: 'work', startSec: cursor, endSec: cursor + workSec, durationSec: workSec });
    cursor += workSec;
    if (r < rounds && restSec > 0) {
      segments.push({
        round: r,
        phase: 'rest',
        startSec: cursor,
        endSec: cursor + restSec,
        durationSec: restSec,
      });
      cursor += restSec;
    }
  }
  const totalSec = cursor;
  const signals = buildCombatRoundSignals(segments, warningSec, rounds);

  // 9. Бюджет и честная строка о формате.
  const fitsBudget = budgetSec == null ? null : totalSec <= budgetSec;
  const source: CombatRoundPlan['source'] = usedExplicit ? 'explicit' : usedFightSim ? 'fightSim' : 'minutes';
  const noteParts: string[] = [
    emom
      ? `EMOM: ${rounds}×${pluralSec(workSec)} (отдых ${restSec} с внутри минуты)`
      : `Раунды: ${rounds}×${formatCombatClock(workSec)} / отдых ${pluralSec(restSec)}`,
    `всего ${formatCombatClock(totalSec)}`,
  ];
  if (prepSec > 0) noteParts.push(`подготовка ${pluralSec(prepSec)}`);
  noteParts.push('отдых после последнего раунда не входит');
  if (source === 'fightSim') noteParts.push('формат из блока боя плана (fight-sim)');
  if (fitsBudget === false && budgetSec != null) {
    noteParts.push(`не укладывается в бюджет ${pluralSec(budgetSec)}`);
  }
  noteParts.push('формат, не медицинский норматив');

  return {
    ok: true,
    plan: {
      mode: emom ? 'emom' : 'rounds',
      rounds,
      workSec,
      restSec,
      prepSec,
      totalSec,
      budgetSec,
      fitsBudget,
      segments,
      signals,
      warningSec,
      source,
      adjustments,
      note: noteParts.join(' · '),
    },
  };
}

function buildCombatRoundSignals(
  segments: CombatRoundSegment[],
  warningSec: number[],
  rounds: number,
): CombatRoundSignal[] {
  const out: CombatRoundSignal[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg.phase === 'prep') {
      out.push({
        atSec: seg.endSec,
        kind: 'prep-end',
        phase: 'prep',
        round: 1,
        label: 'Подготовка окончена — раунд 1',
      });
      continue;
    }
    for (const w of warningSec) {
      if (w >= seg.durationSec) continue;
      out.push({
        atSec: seg.endSec - w,
        kind: 'warning',
        phase: seg.phase,
        round: seg.round,
        remainingSec: w,
        label: seg.phase === 'work' ? `До конца раунда ${seg.round} — ${w} с` : `До конца отдыха — ${w} с`,
      });
    }
    const isLast = i === segments.length - 1;
    if (seg.phase === 'work') {
      if (isLast) {
        out.push({
          atSec: seg.endSec,
          kind: 'done',
          phase: 'work',
          round: seg.round,
          label: `Готово: ${ruCount(rounds, ['раунд', 'раунда', 'раундов'])}`,
        });
      } else {
        out.push({
          atSec: seg.endSec,
          kind: 'work-end',
          phase: 'work',
          round: seg.round,
          label: `Раунд ${seg.round} окончен — отдых`,
        });
      }
    } else {
      out.push({
        atSec: seg.endSec,
        kind: 'rest-end',
        phase: 'rest',
        round: seg.round,
        label: `Отдых окончен — раунд ${Math.min(rounds, seg.round + 1)}`,
      });
    }
  }
  return out.sort((a, b) => a.atSec - b.atSec || a.kind.localeCompare(b.kind));
}

// ─── Форматирование и пресеты ───────────────────────────────────────────────

/** `mm:ss` (секунды → «03:00»); отрицательное/NaN → «00:00». */
export function formatCombatClock(sec: number): string {
  const total = isNum(sec) && sec > 0 ? Math.floor(sec) : 0;
  const mm = Math.floor(total / 60);
  const ss = total % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/** Одна строка формата боя — тем же форматтером, что и `fightSim` в плане. */
export function formatCombatRoundPlanLine(plan: CombatRoundPlan | null | undefined): string {
  if (!plan) return '';
  return formatCombatFightSimLine({
    mode: plan.mode,
    rounds: plan.rounds,
    workSec: plan.workSec,
    restSec: plan.restSec,
    note: plan.note,
  });
}

export interface CombatRoundTimerPreset {
  id: string;
  emoji: string;
  title: string;
  subtitle: string;
  /** Провенанс формата: канон репозитория `cardio-combat-8`, не «норматив». */
  source: string;
  input: CombatRoundTimerInput;
}

/**
 * Явные пресеты таймера — только числа из канона `cardio-combat-8`
 * (`src/data/cardio-cycles/cardio-combat-8.ts`, структурные блоки).
 */
export const COMBAT_ROUND_TIMER_PRESETS: CombatRoundTimerPreset[] = [
  {
    id: 'sim-5x3',
    emoji: '🥊',
    title: 'Бой · 5×3 мин',
    subtitle: '3 мин работа / 1 мин отдых',
    source: 'cardio-combat-8 · нед. 3: симуляция 5×3 мин',
    input: { rounds: 5, workSec: 180, restSec: 60 },
  },
  {
    id: 'test-3x5',
    emoji: '🏆',
    title: 'Тест-бой · 3×5 мин',
    subtitle: '5 мин работа / 1 мин отдых',
    source: 'cardio-combat-8 · нед. 8: тест-бой 3×5 мин',
    input: { rounds: 3, workSec: 300, restSec: 60 },
  },
  {
    id: 'tech-3x2',
    emoji: '🧤',
    title: 'Техника · 3×2 мин',
    subtitle: '2 мин работа / 1 мин отдых',
    source: 'cardio-combat-8 · нед. 4 (делод): 3×2 мин',
    input: { rounds: 3, workSec: 120, restSec: 60 },
  },
  {
    id: 'emom-30-30',
    emoji: '⏱️',
    title: 'EMOM 30/30 · 12 раундов',
    subtitle: '30 с бой / 30 с отдых каждую минуту',
    source: 'cardio-combat-8 · 30-30: структурный блок 30/30 × 12',
    input: { emom: true, rounds: 12, workSec: 30 },
  },
];

/** Вход таймера из готового блока боя плана (для синхронизации с fightSim). */
export function roundTimerInputFromFightSim(
  fightSim: CombatFightSim | Pick<CombatFightSim, 'mode' | 'rounds' | 'workSec' | 'restSec'> | null | undefined,
): CombatRoundTimerInput | null {
  if (!fightSim || typeof fightSim !== 'object') return null;
  return {
    fightSim: {
      mode: fightSim.mode,
      rounds: fightSim.rounds,
      workSec: fightSim.workSec,
      restSec: fightSim.restSec,
    },
  };
}

/**
 * Найти блок боя в плане (по неделе 1-based и/или дню 0-based = Пн) и вернуть
 * `fightSim`. Приоритет — сессия, у которой `suggestedDays` содержит день.
 * Нет плана/блока — null (таймер не выдумывает формат).
 */
export function combatFightSimFromPlan(
  plan: CombatPlan | null | undefined,
  week?: number | null,
  day?: number | null,
): CombatFightSim | null {
  const weeks = plan?.conditioning?.sessions;
  if (!Array.isArray(weeks)) return null;
  const weekIdx = isNum(week) ? Math.trunc(week) - 1 : -1;
  const scan = weekIdx >= 0 && weekIdx < weeks.length ? [weeks[weekIdx]] : weeks;
  const preferred: CombatFightSim[] = [];
  const fallback: CombatFightSim[] = [];
  for (const w of scan) {
    for (const s of w || []) {
      const fs = s?.fightSim;
      if (!fs) continue;
      const days = Array.isArray(s.suggestedDays) ? s.suggestedDays : [];
      const hit = isNum(day) && days.includes(Math.trunc(day));
      (hit ? preferred : fallback).push(fs);
    }
  }
  const first = preferred[0] || fallback[0];
  if (!first) return null;
  return {
    mode: first.mode,
    rounds: first.rounds,
    workSec: first.workSec,
    restSec: first.restSec,
    note: typeof first.note === 'string' ? first.note : '',
  };
}

// ─── Чистое состояние таймера (без Date.now: nowMs передаётся) ──────────────

export type CombatRoundTimerStatus = 'idle' | 'running' | 'paused' | 'done';

export interface CombatRoundTimerState {
  status: CombatRoundTimerStatus;
  /** Накопленное время (мс) на момент якоря `anchorMs`. */
  elapsedMs: number;
  /** `nowMs` старта/возобновления текущего прогона; null — не идёт. */
  anchorMs: number | null;
}

export interface CombatRoundTimerSnapshot {
  status: CombatRoundTimerStatus;
  phase: CombatRoundPhase;
  currentRound: number;
  rounds: number;
  segmentIndex: number;
  elapsedSec: number;
  totalSec: number;
  remainingSec: number;
  phaseElapsedSec: number;
  phaseRemainingSec: number;
  phaseDurationSec: number;
  /** Прогресс 0..1. */
  progress: number;
  isDone: boolean;
}

export interface CombatRoundTickResult {
  state: CombatRoundTimerState;
  snapshot: CombatRoundTimerSnapshot;
  /** Сигналы, перейдённые между прошлым состоянием и `nowMs` (каждый — один раз). */
  signals: CombatRoundSignal[];
}

export function createCombatRoundTimer(): CombatRoundTimerState {
  return { status: 'idle', elapsedMs: 0, anchorMs: null };
}

export function resetCombatRoundTimer(): CombatRoundTimerState {
  return createCombatRoundTimer();
}

function normalizeState(state: CombatRoundTimerState | null | undefined): CombatRoundTimerState {
  if (!state || typeof state !== 'object') return createCombatRoundTimer();
  const status: CombatRoundTimerStatus =
    state.status === 'running' || state.status === 'paused' || state.status === 'done' ? state.status : 'idle';
  return {
    status,
    elapsedMs: isNum(state.elapsedMs) ? Math.max(0, state.elapsedMs) : 0,
    anchorMs: isNum(state.anchorMs) ? state.anchorMs : null,
  };
}

function rawElapsedMs(state: CombatRoundTimerState, nowMs: number): number {
  const base = isNum(state.elapsedMs) ? Math.max(0, state.elapsedMs) : 0;
  if (state.status !== 'running') return base;
  const anchor = isNum(state.anchorMs) ? state.anchorMs : isNum(nowMs) ? nowMs : null;
  if (anchor == null) return base;
  const now = isNum(nowMs) ? nowMs : anchor;
  return base + Math.max(0, now - anchor);
}

function safePlan(plan: CombatRoundPlan | null | undefined): CombatRoundPlan | null {
  if (!plan || typeof plan !== 'object') return null;
  if (!isNum(plan.totalSec) || plan.totalSec <= 0) return null;
  if (!Array.isArray(plan.segments) || plan.segments.length === 0) return null;
  if (!Array.isArray(plan.signals)) return null;
  return plan;
}

/** Проекция состояния на момент `nowMs`: фаза, раунд, остаток, прогресс. */
export function combatRoundTimerSnapshot(
  state: CombatRoundTimerState | null | undefined,
  plan: CombatRoundPlan | null | undefined,
  nowMs: number,
): CombatRoundTimerSnapshot {
  const st = normalizeState(state);
  const p = safePlan(plan);
  if (!p) {
    return {
      status: st.status,
      phase: 'done',
      currentRound: 0,
      rounds: 0,
      segmentIndex: 0,
      elapsedSec: 0,
      totalSec: 0,
      remainingSec: 0,
      phaseElapsedSec: 0,
      phaseRemainingSec: 0,
      phaseDurationSec: 0,
      progress: 0,
      isDone: true,
    };
  }
  const totalMs = p.totalSec * 1000;
  const raw = st.status === 'done' ? totalMs : rawElapsedMs(st, nowMs);
  const clampedMs = Math.min(totalMs, Math.max(0, raw));
  if (clampedMs >= totalMs) {
    return {
      status: 'done',
      phase: 'done',
      currentRound: p.rounds,
      rounds: p.rounds,
      segmentIndex: p.segments.length,
      elapsedSec: p.totalSec,
      totalSec: p.totalSec,
      remainingSec: 0,
      phaseElapsedSec: 0,
      phaseRemainingSec: 0,
      phaseDurationSec: 0,
      progress: 1,
      isDone: true,
    };
  }
  let segIndex = p.segments.length - 1;
  for (let i = 0; i < p.segments.length; i++) {
    const seg = p.segments[i];
    if (clampedMs < seg.endSec * 1000) {
      segIndex = i;
      break;
    }
  }
  const seg = p.segments[Math.max(0, Math.min(p.segments.length - 1, segIndex))];
  const startMs = seg.startSec * 1000;
  const endMs = seg.endSec * 1000;
  const phaseElapsedSec = Math.max(0, Math.min(seg.durationSec, Math.floor((clampedMs - startMs) / 1000)));
  const phaseRemainingSec = Math.max(0, Math.min(seg.durationSec, Math.ceil((endMs - clampedMs) / 1000)));
  const elapsedSec = Math.min(p.totalSec, Math.floor(clampedMs / 1000));
  const remainingSec = Math.max(0, Math.ceil((totalMs - clampedMs) / 1000));
  return {
    status: st.status,
    phase: seg.phase,
    currentRound: seg.phase === 'prep' ? 1 : Math.max(1, Math.min(p.rounds, seg.round)),
    rounds: p.rounds,
    segmentIndex: Math.max(0, Math.min(p.segments.length - 1, segIndex)),
    elapsedSec,
    totalSec: p.totalSec,
    remainingSec,
    phaseElapsedSec,
    phaseRemainingSec,
    phaseDurationSec: seg.durationSec,
    progress: Math.min(1, Math.max(0, clampedMs / totalMs)),
    isDone: false,
  };
}

/**
 * Продвинуть таймер к `nowMs`. Чисто: `Date.now` не вызывается; при running
 * состояние переякоривается на `nowMs`, поэтому тик не «уплывает» в фоне.
 * Пересечённые сигналы возвращаются ровно один раз (от прошлого elapsed к
 * новому). Достигли `totalSec` → status 'done', elapsed = total.
 */
export function tickCombatRoundTimer(
  state: CombatRoundTimerState | null | undefined,
  plan: CombatRoundPlan | null | undefined,
  nowMs: number,
): CombatRoundTickResult {
  const st = normalizeState(state);
  const p = safePlan(plan);
  if (!p) {
    return { state: st, snapshot: combatRoundTimerSnapshot(st, p, nowMs), signals: [] };
  }
  if (st.status !== 'running') {
    const same = state && typeof state === 'object' ? state : st;
    return { state: same, snapshot: combatRoundTimerSnapshot(st, p, nowMs), signals: [] };
  }
  const totalMs = p.totalSec * 1000;
  const baseMs = Math.min(totalMs, Math.max(0, isNum(st.elapsedMs) ? st.elapsedMs : 0));
  const anchor = isNum(st.anchorMs) ? st.anchorMs : isNum(nowMs) ? nowMs : null;
  const now = isNum(nowMs) ? nowMs : anchor;
  const delta = anchor != null && now != null ? Math.max(0, now - anchor) : 0;
  const raw = baseMs + delta;
  const clampedMs = Math.min(totalMs, Math.max(0, raw));
  const signals = diffCombatRoundSignals(p, baseMs / 1000, clampedMs / 1000);
  if (raw >= totalMs) {
    const next: CombatRoundTimerState = { status: 'done', elapsedMs: totalMs, anchorMs: null };
    return { state: next, snapshot: combatRoundTimerSnapshot(next, p, nowMs), signals };
  }
  const nextAnchor = anchor != null && now != null ? Math.max(anchor, now) : anchor;
  if (clampedMs === baseMs && nextAnchor === anchor && st.anchorMs === nextAnchor) {
    const same = state && typeof state === 'object' ? state : st;
    return { state: same, snapshot: combatRoundTimerSnapshot(st, p, nowMs), signals };
  }
  const next: CombatRoundTimerState = { status: 'running', elapsedMs: clampedMs, anchorMs: nextAnchor };
  return { state: next, snapshot: combatRoundTimerSnapshot(next, p, nowMs), signals };
}

/** Старт/возобновление (из idle/paused); из done — заново с нуля; running — no-op. */
export function startCombatRoundTimer(
  state: CombatRoundTimerState | null | undefined,
  plan: CombatRoundPlan | null | undefined,
  nowMs: number,
): CombatRoundTimerState {
  const st = normalizeState(state);
  if (st.status === 'running') return state && typeof state === 'object' ? state : st;
  const p = safePlan(plan);
  if (!p) return createCombatRoundTimer();
  const totalMs = p.totalSec * 1000;
  const anchorMs = isNum(nowMs) ? nowMs : null;
  if (st.status === 'done') {
    return { status: 'running', elapsedMs: 0, anchorMs };
  }
  const base = Math.min(totalMs, Math.max(0, isNum(st.elapsedMs) ? st.elapsedMs : 0));
  if (base >= totalMs) {
    return { status: 'running', elapsedMs: 0, anchorMs };
  }
  return { status: 'running', elapsedMs: base, anchorMs };
}

/** Пауза: замораживает фактически прошедшее время на `nowMs`. */
export function pauseCombatRoundTimer(
  state: CombatRoundTimerState | null | undefined,
  plan: CombatRoundPlan | null | undefined,
  nowMs: number,
): CombatRoundTimerState {
  const st = normalizeState(state);
  if (st.status !== 'running') return state && typeof state === 'object' ? state : st;
  const p = safePlan(plan);
  if (!p) return { status: 'paused', elapsedMs: st.elapsedMs, anchorMs: null };
  const totalMs = p.totalSec * 1000;
  const elapsed = Math.min(totalMs, Math.max(0, rawElapsedMs(st, nowMs)));
  if (elapsed >= totalMs) {
    return { status: 'done', elapsedMs: totalMs, anchorMs: null };
  }
  return { status: 'paused', elapsedMs: elapsed, anchorMs: null };
}

/** Сигналы плана с `atSec` в интервале `(fromSec, toSec]` — без повторов. */
export function diffCombatRoundSignals(
  plan: CombatRoundPlan | null | undefined,
  fromSec: number,
  toSec: number,
): CombatRoundSignal[] {
  const p = safePlan(plan);
  if (!p) return [];
  const from = isNum(fromSec) ? fromSec : 0;
  const to = isNum(toSec) ? toSec : from;
  if (!(to > from)) return [];
  return p.signals.filter((s) => s.atSec > from && s.atSec <= to);
}

/** Ближайший сигнал строго после `elapsedSec` (подсказка «что дальше»). */
export function nextCombatRoundSignal(
  plan: CombatRoundPlan | null | undefined,
  elapsedSec: number,
): CombatRoundSignal | null {
  const p = plan && typeof plan === 'object' && Array.isArray(plan.signals) ? plan : null;
  if (!p) return null;
  const e = isNum(elapsedSec) ? elapsedSec : 0;
  return p.signals.find((s) => s.atSec > e) ?? null;
}
