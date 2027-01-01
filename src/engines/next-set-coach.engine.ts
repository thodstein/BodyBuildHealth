/**
 * next-set-coach.engine.ts — единая рекомендация «следующий подход».
 *
 * Сводит в одно место то, что раньше жило разрозненными эвристиками в UI:
 * отклонение RPE/RIR от цели, прошлый лучший результат, VBT-совет и готовность.
 * Правила:
 *  - рекомендация ничего не пишет в план и не применяется молча (решение за пользователем);
 *  - RIR не выдумывается: нет назначенного RIR — `rir: null`;
 *  - шаг веса приходит из профиля зала;
 *  - в красной зоне готовности вес не повышается.
 */

export interface CoachTarget {
  weight: number;
  reps: number;
  rir?: number | null;
}

export interface CoachLastSet {
  weight: number;
  reps: number;
  rpe?: number | null;
  rir?: number | null;
  rirMissing?: boolean;
  setType?: string | null;
}

export interface CoachVbtAdvice {
  nextWeight?: number | null;
  reason?: string | null;
  actionable?: boolean;
}

export interface NextSetSuggestion {
  weight: number;
  reps: number;
  rir: number | null;
  deltaWeight: number;
  deltaReps: number;
  /** Можно применить к незаписанному подходу (отличается от текущего плана). */
  actionable: boolean;
  source: 'plan' | 'rpe' | 'rir' | 'vbt' | 'repeat' | 'readiness';
  reason: string;
  label: string;
}

export interface NextSetInput {
  target: CoachTarget;
  lastSet?: CoachLastSet | null;
  previousBest?: { weight?: number; reps?: number; e1rm?: number } | null;
  /** Положительный шаг веса, кг (из профиля зала; по умолчанию 2.5). */
  stepKg?: number;
  vbt?: CoachVbtAdvice | null;
  readinessLevel?: 'green' | 'yellow' | 'red';
}

function clampWeight(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(500, Math.round(n * 100) / 100));
}

function clampReps(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(100, Math.round(n)));
}

function cleanRir(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 10) return null;
  return Math.round(n);
}

export function suggestNextSet(input: NextSetInput): NextSetSuggestion {
  const target = {
    weight: clampWeight(Number(input.target?.weight) || 0),
    reps: clampReps(Number(input.target?.reps) || 1),
    rir: cleanRir(input.target?.rir),
  };
  const stepRaw = Number(input.stepKg);
  const step = Number.isFinite(stepRaw) && stepRaw > 0 ? Math.max(0.25, Math.min(50, stepRaw)) : 2.5;
  const last = input.lastSet ?? null;
  const readiness = input.readinessLevel ?? 'green';

  let weight = target.weight;
  let reps = target.reps;
  let source: NextSetSuggestion['source'] = 'plan';
  let reason = 'По плану';

  const lastWeight = last ? clampWeight(Number(last.weight) || 0) : 0;
  const lastReps = last ? clampReps(Number(last.reps) || 1) : 0;
  const isWarmupLast = String(last?.setType ?? '').toLowerCase() === 'warmup';

  if (last && isWarmupLast) {
    // Разминочный подход не задаёт рабочий вес — следующий идёт по плану.
    source = 'plan';
    reason = 'После разминочного — по плану';
  } else if (last) {
    const rpe = Number(last.rpe);
    const rpeKnown = Number.isFinite(rpe) && rpe > 0;
    const lastRir = cleanRir(last.rir);
    const rirKnown = !last.rirMissing && lastRir !== null;

    // 1) Явно измеренный RPE важнее: сравниваем с целевым RPE = 10 − RIR.
    if (target.rir !== null && rpeKnown) {
      const targetRpe = 10 - target.rir;
      const delta = rpe - targetRpe;
      weight = lastWeight;
      reps = lastReps;
      if (delta > 1) {
        weight = clampWeight(lastWeight - step);
        source = 'rpe';
        reason = `RPE ${rpe} выше цели ${targetRpe} → −${step} кг`;
      } else if (delta < -1) {
        weight = clampWeight(lastWeight + step);
        source = 'rpe';
        reason = `RPE ${rpe} ниже цели ${targetRpe} → +${step} кг`;
      } else {
        source = 'repeat';
        reason = `RPE ${rpe} в цели ${targetRpe} → держим ${lastWeight} кг`;
        if (lastReps < target.reps) {
          reps = target.reps;
          reason = `RPE ${rpe} в цели → держим вес, добираем повторы до ${target.reps}`;
        }
      }
    } else if (target.rir !== null && rirKnown) {
      // 2) Измеренный RIR (без RPE): ниже цели — тяжелее, выше цели на 2+ — легче.
      const lastRirVal = lastRir as number;
      const diff = target.rir - lastRirVal; // >0 — было тяжелее цели
      weight = lastWeight;
      reps = lastReps;
      if (diff > 0) {
        weight = clampWeight(lastWeight - step);
        source = 'rir';
        reason = `RIR ${lastRirVal} ниже цели ${target.rir} → −${step} кг`;
      } else if (diff < -1) {
        weight = clampWeight(lastWeight + step);
        source = 'rir';
        reason = `RIR ${lastRirVal} выше цели ${target.rir} → +${step} кг`;
      } else {
        source = 'repeat';
        reason = `RIR ${lastRirVal} в цели ${target.rir} → держим ${lastWeight} кг`;
        if (lastReps < target.reps) reps = target.reps;
      }
    } else {
      // 3) Оценки нагрузки нет — не выдумываем: повторяем фактический вес,
      //    при недоборе повторов цель — добрать плановые повторы.
      weight = lastWeight;
      reps = lastReps < target.reps ? target.reps : lastReps;
      source = 'repeat';
      reason =
        lastReps < target.reps
          ? `Без оценки нагрузки → тот же вес ${lastWeight} кг, цель ${target.reps} повт.`
          : `Без оценки нагрузки → повтор ${lastWeight}×${lastReps}`;
    }
  } else if (input.previousBest && Number(input.previousBest.weight) > 0) {
    // Первый подход: подсказка о прошлом результате остаётся в UI отдельно;
    // рекомендация — план (не подменяем прескрипцию прошлым максимумом).
    source = 'plan';
    reason = 'По плану';
  }

  // VBT-совет (если передан и реально меняет вес) важнее RPE-эвристики: он
  // учитывает потерю скорости в уже сделанных подходах этой сессии.
  const vbtWeightRaw = Number(input.vbt?.nextWeight);
  if (input.vbt && Number.isFinite(vbtWeightRaw) && vbtWeightRaw >= 0) {
    const vbtWeight = clampWeight(vbtWeightRaw);
    if (Math.abs(vbtWeight - weight) >= 0.01 || input.vbt.actionable === true) {
      weight = vbtWeight;
      source = 'vbt';
      reason = String(input.vbt.reason ?? '').trim() || `VBT → ${vbtWeight} кг`;
    }
  }

  // Красная зона готовности: не повышаем вес относительно прошлого подхода/плана.
  if (readiness === 'red') {
    const ceiling = last && !isWarmupLast ? lastWeight : target.weight;
    if (weight > ceiling) {
      weight = ceiling;
      source = 'readiness';
      reason = `${reason} · готовность красная: без увеличения веса`;
    }
  }

  weight = clampWeight(weight);
  reps = clampReps(reps);
  const rir = target.rir;
  const deltaWeight = Math.round((weight - target.weight) * 100) / 100;
  const deltaReps = reps - target.reps;
  const actionable = Math.abs(deltaWeight) >= 0.01 || deltaReps !== 0;
  const rirLabel = rir === null ? 'RIR —' : `RIR ${rir}`;
  return {
    weight,
    reps,
    rir,
    deltaWeight,
    deltaReps,
    actionable,
    source,
    reason,
    label: `${weight}×${reps} · ${rirLabel}`,
  };
}

/* ── One-question адаптация следующего подхода (D-19) ────────────────────────
 *
 * После завершённого подхода пользователь отвечает на один вопрос «как прошёл
 * подход?», и предложение следующего подхода корректируется детерминированно:
 *  - 'easy' → +2.5% веса (округление до 0.5 кг, минимум +0.5 кг); для упражнений
 *    с нулевым весом (своё тело) — +1 повтор;
 *  - 'ok'   → без изменений;
 *  - 'hard' → −1 повтор (минимум 1); если повтор уже 1 — −2.5% веса
 *    (округление до 0.5 кг, вес не уходит ниже 0).
 * Вес зажат в 0..500 кг, повторы — в 1..100; RIR переносится без изменений
 * (не выдумываем). Исходный `suggestNextSet` не меняется.
 */

export type NextSetAnswer = 'easy' | 'ok' | 'hard';

export interface NextSetAdaptationState {
  weight: number;
  reps: number;
  rir?: number | null;
}

export interface AdaptedNextSet {
  weight: number;
  reps: number;
  rir: number | null;
  deltaWeight: number;
  deltaReps: number;
  /** Предложение отличается от базового (вес ≥ 0.01 кг или другие повторы). */
  changed: boolean;
  answer: NextSetAnswer;
  reason: string;
}

export interface NextSetQuestionOption {
  id: NextSetAnswer;
  label: string;
}

export interface NextSetQuestion {
  text: string;
  options: NextSetQuestionOption[];
}

const ADAPT_PERCENT = 0.025;

/** Копии опций вопроса: вызывающий код не может мутировать общий массив. */
export const NEXT_SET_ANSWER_OPTIONS: readonly NextSetQuestionOption[] = [
  { id: 'easy', label: 'Легко' },
  { id: 'ok', label: 'Нормально' },
  { id: 'hard', label: 'Тяжело' },
];

function cleanAnswer(value: unknown): NextSetAnswer {
  return value === 'easy' || value === 'hard' ? value : 'ok';
}

function roundToHalfKg(n: number): number {
  return Math.round(n * 2) / 2;
}

/** Один вопрос после подхода: текст (с именем упражнения, если передано) и 3 опции. */
export function buildAdaptationQuestion(exerciseName?: string): NextSetQuestion {
  const name = String(exerciseName ?? '').trim();
  return {
    text: name ? `Как прошёл подход? · ${name}` : 'Как прошёл подход?',
    options: NEXT_SET_ANSWER_OPTIONS.map((o) => ({ ...o })),
  };
}

/** Скорректированное предложение следующего подхода по ответу на вопрос. */
export function adaptNextSetFromAnswer(state: NextSetAdaptationState, answer: NextSetAnswer): AdaptedNextSet {
  const baseWeight = clampWeight(Number(state?.weight) || 0);
  const baseReps = clampReps(Number(state?.reps) || 1);
  const rir = cleanRir(state?.rir);
  const clean = cleanAnswer(answer);
  let weight = baseWeight;
  let reps = baseReps;
  let reason = 'Как есть — предложение без изменений';

  if (clean === 'easy') {
    if (baseWeight > 0) {
      const inc = Math.max(0.5, roundToHalfKg(baseWeight * ADAPT_PERCENT));
      weight = clampWeight(baseWeight + inc);
      reason =
        weight > baseWeight
          ? `Легко → +2.5% веса: ${baseWeight} → ${weight} кг`
          : `Легко → вес на максимуме ${weight} кг`;
    } else {
      reps = clampReps(baseReps + 1);
      reason = reps > baseReps ? `Легко → +1 повтор: ${baseReps} → ${reps}` : `Легко → повторы на максимуме`;
    }
  } else if (clean === 'hard') {
    if (baseReps > 1) {
      reps = clampReps(baseReps - 1);
      reason = `Тяжело → −1 повтор: ${baseReps} → ${reps}`;
    } else if (baseWeight > 0) {
      const dec = Math.max(0.5, roundToHalfKg(baseWeight * ADAPT_PERCENT));
      weight = clampWeight(baseWeight - dec);
      reason = `Тяжело → −2.5% веса: ${baseWeight} → ${weight} кг`;
    } else {
      reason = 'Тяжело → ниже некуда: 0 кг × 1';
    }
  }

  const deltaWeight = Math.round((weight - baseWeight) * 100) / 100;
  const deltaReps = reps - baseReps;
  return {
    weight,
    reps,
    rir,
    deltaWeight,
    deltaReps,
    changed: Math.abs(deltaWeight) >= 0.01 || deltaReps !== 0,
    answer: clean,
    reason,
  };
}

/* ── Хранение выбора ответа: he_next_set_adaptation_v1 ───────────────────────
 *
 * У коуча нет собственной сериализуемой структуры состояния (suggestNextSet —
 * чистая функция), поэтому выбор пользователя хранится отдельно: карта
 * `${упражнение}::${номер подхода}` → { answer, weight, reps }, не более 40
 * записей. Чтение безопасное: битый JSON/чужие формы/нечисловые значения
 * отбрасываются; запись не бросает при квоте или приватном режиме.
 */

export const NEXT_SET_ADAPTATION_KEY = 'he_next_set_adaptation_v1';
export const NEXT_SET_ADAPTATION_MAX = 40;

export interface StoredNextSetAdaptation {
  answer: NextSetAnswer;
  weight: number;
  reps: number;
}

type NextSetAdaptationStore = Record<string, StoredNextSetAdaptation>;

function adaptStorageGet(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(NEXT_SET_ADAPTATION_KEY);
  } catch {
    return null;
  }
}

function adaptStorageSet(value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(NEXT_SET_ADAPTATION_KEY, value);
  } catch {
    /* квота или приватный режим */
  }
}

/** Ключ записи: имя упражнения (нормализованное) + номер подхода. */
export function nextSetAdaptationKey(exerciseName: string, setIndex: number): string {
  const name = String(exerciseName ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const rawIdx = Number(setIndex);
  const idx = Number.isFinite(rawIdx) ? Math.max(0, Math.floor(rawIdx)) : 0;
  return `${name || 'exercise'}::${idx}`;
}

function cleanStoredAdaptation(raw: unknown): StoredNextSetAdaptation | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (rec.answer !== 'easy' && rec.answer !== 'ok' && rec.answer !== 'hard') return null;
  const weightNum = Number(rec.weight);
  const repsNum = Number(rec.reps);
  if (!Number.isFinite(weightNum) || !Number.isFinite(repsNum)) return null;
  return {
    answer: rec.answer,
    weight: clampWeight(weightNum),
    reps: clampReps(repsNum),
  };
}

function readAdaptationStore(): NextSetAdaptationStore {
  const raw = adaptStorageGet();
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: NextSetAdaptationStore = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!key.trim()) continue;
      const clean = cleanStoredAdaptation(value);
      if (clean) out[key] = clean;
    }
    return out;
  } catch {
    return {};
  }
}

function writeAdaptationStore(store: NextSetAdaptationStore): void {
  const keys = Object.keys(store);
  const kept = keys.slice(Math.max(0, keys.length - NEXT_SET_ADAPTATION_MAX));
  const trimmed: NextSetAdaptationStore = {};
  for (const key of kept) trimmed[key] = store[key];
  adaptStorageSet(JSON.stringify(trimmed));
}

export function loadNextSetAdaptation(key: string): StoredNextSetAdaptation | null {
  const k = String(key ?? '').trim();
  if (!k) return null;
  return readAdaptationStore()[k] ?? null;
}

export function saveNextSetAdaptation(key: string, value: StoredNextSetAdaptation): StoredNextSetAdaptation | null {
  const k = String(key ?? '').trim();
  const clean = k ? cleanStoredAdaptation(value) : null;
  if (!k || !clean) return null;
  const store = readAdaptationStore();
  // Перезапись переносит ключ в конец — при обрезке выживают свежие записи.
  delete store[k];
  store[k] = clean;
  writeAdaptationStore(store);
  return clean;
}

export function clearNextSetAdaptation(key: string): void {
  const k = String(key ?? '').trim();
  if (!k) return;
  const store = readAdaptationStore();
  if (!(k in store)) return;
  delete store[k];
  writeAdaptationStore(store);
}

export function clearAllNextSetAdaptations(): void {
  adaptStorageSet('{}');
}
