/**
 * strength-sport-wizard-nav.ts — навигация/черновик мастера ТА-стронг и чек-лист
 * «Готовность к сборке» (паритет с BB-Auto: `bb-auto-nav` + `bb-plan-validation-view`).
 *
 * Чистые функции без обращения к DOM/localStorage: персист делает конструктор.
 * Черновик — отдельный ключ `he_ss_wizard_draft_v1`, чтобы не смешиваться с
 * `he_ss_wizard_state_v1` (9 полей хука) и собранным планом.
 */

export const SS_WIZARD_DRAFT_KEY = 'he_ss_wizard_draft_v1';

export type SSStep = 'params' | 'athlete' | 'outside' | 'split' | 'plan' | 'quality' | 'export';

/** Порядок шагов мастера (1–7), совпадает с пилюлями навигации. */
export const SS_STEPS: SSStep[] = ['params', 'athlete', 'outside', 'split', 'plan', 'quality', 'export'];

/**
 * Валидный шаг для открытия после перезагрузки.
 * Мусор/неизвестное значение → `params` (стартовый шаг).
 * Без собранного плана шаги `plan`/`quality`/`export` пусты или залочены, поэтому
 * возвращаем `split` — ближайший рабочий шаг сборки (там кнопка «Собрать план»).
 * Если плана нет, а шаг — `params`/`athlete`/`outside`/`split`, оставляем его как есть.
 */
export function resolveSsOpenStep(step: unknown, hasPlan: boolean): SSStep {
  if (typeof step !== 'string' || !(SS_STEPS as string[]).includes(step)) return 'params';
  const s = step as SSStep;
  if (!hasPlan && (s === 'plan' || s === 'quality' || s === 'export')) return 'split';
  return s;
}

/**
 * Разобрать черновик мастера. Формат: `{ v: 1, step?, ...поля }`.
 * Терпимости ради принимает и вложенный `{ v: 1, step, data: {...} }`.
 * Битый JSON / null / не-объект / чужой `v` → null (без throw).
 */
export function parseSsWizardDraft(raw: string | null): { step?: SSStep; data: Record<string, any> } | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (parsed.v !== 1) return null;
  const data: Record<string, any> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (k === 'v' || k === 'step' || k === 'data') continue;
    data[k] = v;
  }
  if (parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)) {
    for (const [k, v] of Object.entries(parsed.data)) data[k] = v;
  }
  const step =
    typeof parsed.step === 'string' && (SS_STEPS as string[]).includes(parsed.step)
      ? (parsed.step as SSStep)
      : undefined;
  return step ? { step, data } : { data };
}

/** Сериализовать черновик мастера в JSON с версией `v: 1`. */
export function serializeSsWizardDraft(d: Record<string, any>): string {
  const src = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  return JSON.stringify({ ...src, v: 1 });
}

// ─── «Готовность к сборке» (чек-лист до сборки плана) ───

export type SSReadinessStatus = 'ok' | 'warn';
export type SSReadinessAction = 'params' | 'athlete';

export interface SSReadinessCheck {
  id: 'workmax' | 'cycle' | 'dates' | 'contest';
  status: SSReadinessStatus;
  text: string;
  action?: SSReadinessAction;
  actionLabel?: string;
}

export interface SSReadinessInput {
  mode: 'weightlifting' | 'strongman' | 'hybrid';
  workMax?: Record<string, number | null | undefined> | null;
  cycleId?: string | null;
  cycleBlocked?: string | null;
  cycleTitle?: string | null;
  startDate?: string | null;
  competitionDate?: string | null;
  hasContest?: boolean;
}

/** Ключевые и рекомендуемые ПМ ТА (порядок как в карточке «Рабочие максимумы»). */
export const SS_WL_KEY_LIFTS = ['snatch', 'cleanJerk', 'backSquat'] as const;
export const SS_WL_RECOMMENDED_LIFTS = ['frontSquat', 'deadlift', 'overheadPress'] as const;
export const SS_WL_ALL_LIFTS = [...SS_WL_KEY_LIFTS, ...SS_WL_RECOMMENDED_LIFTS] as const;

/** Стронг-ивенты с отдельными ПМ. */
export const SS_SM_EVENT_KEYS = [
  'yokeWalk',
  'farmersWalk',
  'frameCarry',
  'husafellCarry',
  'atlasStone',
  'sandbagLoad',
  'kegToss',
  'carDeadlift',
  'axlePress',
  'logPress',
  'tire',
  'sled',
] as const;

function wmNum(workMax: Record<string, number | null | undefined> | null | undefined, key: string): number {
  const v = workMax ? Number((workMax as any)[key]) : 0;
  return Number.isFinite(v) && v > 0 ? v : 0;
}

function isoLike(v: unknown): string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : '';
}

/**
 * Чек-лист перед сборкой (не блокирует кнопку «Собрать план» — только предупреждения
 * с переходами на нужный шаг). Возвращает 3 пункта (ПМ, цикл, даты) + контест для стронга.
 */
export function buildSSReadinessChecks(input: SSReadinessInput): SSReadinessCheck[] {
  const mode = input?.mode || 'weightlifting';
  const wm = input?.workMax || {};
  const checks: SSReadinessCheck[] = [];

  // 1. ПМ
  // frontSquat без явного ПМ считается как 85% от backSquat (pool engine: basePmFallbackKey
  // для front_squat === null при заданном backSquat) — это НЕ placeholder, не пугаем им.
  const smHasEvent = SS_SM_EVENT_KEYS.some((k) => wmNum(wm, k) > 0);
  const filledCount = SS_WL_ALL_LIFTS.filter((k) => wmNum(wm, k) > 0).length;
  const wlMissing = SS_WL_ALL_LIFTS.filter((k) => {
    if (wmNum(wm, k) > 0) return false;
    if (k === 'frontSquat' && wmNum(wm, 'backSquat') > 0) return false;
    return true;
  });
  const wlRelevant = filledCount > 0;
  // anyFilled — только mode-релевантные лифты: скрытые SM-дефолты (yokeWalk и т.п.)
  // не должны превращать «ПМ не заданы» в «ПМ частичны» для ТА.
  const anyFilled =
    mode === 'strongman'
      ? smHasEvent || wmNum(wm, 'backSquat') > 0 || wmNum(wm, 'deadlift') > 0
      : mode === 'hybrid'
        ? wlRelevant || smHasEvent || wmNum(wm, 'backSquat') > 0 || wmNum(wm, 'deadlift') > 0
        : wlRelevant;
  let full = false;
  let partialDetail = '';
  if (mode === 'strongman') {
    const hasBase = wmNum(wm, 'backSquat') > 0 || wmNum(wm, 'deadlift') > 0;
    full = smHasEvent && hasBase;
    if (!smHasEvent) partialDetail = 'нет ни одного стронг-ивента';
    else if (!hasBase) partialDetail = 'нет ПМ приседа/тяги';
  } else if (mode === 'hybrid') {
    const hasLift = wmNum(wm, 'snatch') > 0 || wmNum(wm, 'cleanJerk') > 0 || smHasEvent;
    const hasBase = wmNum(wm, 'backSquat') > 0 || wmNum(wm, 'deadlift') > 0;
    full = hasLift && hasBase;
    if (!hasLift) partialDetail = 'нет ПМ классики/ивентов';
    else if (!hasBase) partialDetail = 'нет ПМ приседа/тяги';
  } else {
    full = wlMissing.length === 0;
    if (!full) partialDetail = `не заданы: ${wlMissing.join(', ')}`;
  }
  if (full) {
    checks.push({
      id: 'workmax',
      status: 'ok',
      text:
        mode === 'weightlifting'
          ? `ПМ заданы полностью (${filledCount}/${SS_WL_ALL_LIFTS.length})`
          : 'ПМ заданы — веса будут персональными',
    });
  } else if (!anyFilled) {
    checks.push({
      id: 'workmax',
      status: 'warn',
      text: 'ПМ не заданы — веса будут от placeholder 60/80/100/120 (демо); заполните ПМ на шаге «1 Параметры».',
      action: 'params',
      actionLabel: 'К ПМ',
    });
  } else {
    checks.push({
      id: 'workmax',
      status: 'warn',
      text: `ПМ частичны${partialDetail ? ` (${partialDetail})` : ''} — незаданные лифты будут от placeholder 60/80/100/120 (демо); заполните ПМ на шаге «1 Параметры».`,
      action: 'params',
      actionLabel: 'К ПМ',
    });
  }

  // 2. Цикл
  if (input?.cycleId) {
    if (input.cycleBlocked) {
      checks.push({
        id: 'cycle',
        status: 'warn',
        text: `Цикл заблокирован: ${input.cycleBlocked} — нужно подтверждение или другой выбор.`,
        action: 'params',
        actionLabel: 'К параметрам',
      });
    } else {
      checks.push({
        id: 'cycle',
        status: 'ok',
        text: `Цикл: ${input.cycleTitle || input.cycleId}`,
      });
    }
  } else {
    checks.push({ id: 'cycle', status: 'ok', text: 'Цикл не выбран — параметрический план' });
  }

  // 3. Даты старта/соревнования
  const start = isoLike(input?.startDate);
  const comp = isoLike(input?.competitionDate);
  if (comp && start && start > comp) {
    checks.push({
      id: 'dates',
      status: 'warn',
      text: 'Дата старта позже даты соревнования — тейпер не построится',
      action: 'athlete',
      actionLabel: 'К атлету',
    });
  } else if (comp) {
    checks.push({
      id: 'dates',
      status: 'ok',
      text: start
        ? `Дата конкурса ${comp} учтена (старт ${start}) — тейпер привязан к старту`
        : `Дата конкурса ${comp} учтена — тейпер привязан к старту`,
    });
  } else {
    checks.push({ id: 'dates', status: 'ok', text: 'Дата конкурса не задана — тейпер не привязан к дате старта' });
  }

  // 4. Стронг: контест (информационно, не блокирует сборку)
  if (mode === 'strongman') {
    checks.push(
      input?.hasContest
        ? { id: 'contest', status: 'ok', text: 'Контест задан — план строится под ивенты' }
        : { id: 'contest', status: 'warn', text: 'Контест не задан — будет базовый силовой блок' },
    );
  }

  return checks;
}
