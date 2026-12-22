/**
 * strength-sport-constructor-helpers.ts — module-level хелперы конструктора ТА/стронг
 * (вынесены из StrengthSportConstructor.tsx без изменения поведения).
 */
import { isIsoDate, localIsoDate, parseLocalIsoDate } from '../../../core/local-date';
import { isCarry } from '../../../engines/strength-sport/strength-sport-event-types';
import { isBodyweightExerciseSS } from '../../../engines/strength-sport/strength-sport-load-model';
import {
  basePmFallbackKey,
  SS_EX_META,
  usedPlaceholderKeysForPlan,
} from '../../../engines/strength-sport/strength-sport-pool.engine';
import {
  SS_PAIN_LOG_KEY,
  assessPainSS,
  assessRedFlagsSS,
  evaluateReturnCriteriaSS,
  scaleUpGateSS,
  type PainCheckInputSS,
  type RedFlagsSS,
  type ReturnCriteriaSSInput,
} from '../../../engines/strength-sport/strength-sport-safety-advisory.engine';
import {
  isRollingPattern,
  type StrengthSportPattern,
} from '../../../engines/strength-sport/strength-sport-split-patterns';
import type {
  StrengthSportExercise,
  StrengthSportInput,
  StrengthSportPlan,
} from '../../../engines/strength-sport/strength-sport.types';
import { STRENGTH_SPORT_PARAM_SPECS } from './strength-sport-params-schema';
import type { StrengthSportStep } from './useStrengthSportWizard';

export type Step = StrengthSportStep;

/* Лёгкий haptic на навигации (guard — тишина вне устройства) */
export function buzzStep(): void {
  try {
    (navigator as any)?.vibrate?.(8);
  } catch {
    /* no-op */
  }
}
/** Подписи ПМ/стронг-ивентов. Экспорт — для теста полноты карты (tire/sled). */
export const WM_LABEL_RU: Record<string, string> = {
  backSquat: 'Присед',
  frontSquat: 'Фронт. присед',
  deadlift: 'Тяга',
  snatch: 'Рывок',
  cleanJerk: 'Толчок',
  overheadPress: 'Жим стоя',
  yokeWalk: 'Йок',
  farmersWalk: 'Фермер',
  frameCarry: 'Рама',
  husafellCarry: 'Хусафелл',
  sandbagLoad: 'Мешок загр.',
  kegToss: 'Бочка',
  carDeadlift: 'Автотяга',
  axlePress: 'Аксель-жим',
  atlasStone: 'Камень',
  axleDeadlift: 'Аксель',
  logPress: 'Лог',
  tire: 'Покрышка (снаряд)',
  sled: 'Сани (снаряд)',
};

/** Подписи 5 шкал недельного чек-ина (Field + aria-label слайдеров). */
export const CHECKIN_LABEL_RU: Record<'eventFatigue' | 'grip' | 'back' | 'sleep' | 'appetite', string> = {
  eventFatigue: 'Усталость event-дня',
  grip: 'Хват',
  back: 'Поясница',
  sleep: 'Сон',
  appetite: 'Аппетит',
};

const RU_DOW = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
/** Фактическая дата старта для UI: ISO + день недели (пн — начало недели плана). */
export function startDateLabel(iso: string): string {
  const d = parseLocalIsoDate(iso);
  return d ? `${iso} · ${RU_DOW[d.getDay()]}` : iso;
}

export function safeWorkMaxPatch(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1000) out[k] = v;
  }
  return out;
}

export function safeStringList(raw: unknown): string[] | null {
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, 40) : null;
}

export function safeBodyweightCapability(raw: unknown): { pullUpsStrict?: number; dipsStrict?: number } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: { pullUpsStrict?: number; dipsStrict?: number } = {};
  for (const k of ['pullUpsStrict', 'dipsStrict'] as const) {
    const n = Number((raw as any)[k]);
    if (Number.isFinite(n) && n > 0) out[k] = Math.max(0, Math.min(50, Math.trunc(n)));
  }
  return out.pullUpsStrict || out.dipsStrict ? out : null;
}

/** TP-B-02: bodyweightCapability в input — только ключи > 0 (0/пусто не передаём). */
export function bodyweightCapabilityForInput(
  raw: unknown,
): { pullUpsStrict?: number; dipsStrict?: number } | undefined {
  const cap = safeBodyweightCapability(raw);
  return cap || undefined;
}

/** TP-B-08: sessionDurationCapMin в input — кламп 20..300 (валидация до клампа — в build()). */
export function sessionDurationCapForInput(raw: number | null | undefined): number | undefined {
  const n = Number(raw);
  if (raw === null || raw === undefined || !Number.isFinite(n) || n <= 0) return undefined;
  return Math.max(20, Math.min(300, Math.round(n)));
}

/** Дефолты схемы параметров (для фильтра live-валидации скрытых в режиме дефолтов). */
export const SS_SCHEMA_DEFAULTS: Record<string, unknown> = (() => {
  const out: Record<string, unknown> = {};
  for (const spec of STRENGTH_SPORT_PARAM_SPECS) {
    if (spec.defaultValue !== undefined) out[spec.key] = spec.defaultValue;
  }
  return out;
})();

export function safeIsoDate(raw: unknown): string | null {
  return typeof raw === 'string' && isIsoDate(raw) ? raw : null;
}

/** Общий с PlanView ключ подтверждения демо-весов: значение — plan.id. */
export const SS_DEMO_ACK_KEY = 'he_ss_demo_ack_v1';

export function readDemoAckKey(): string | null {
  try {
    return localStorage.getItem(SS_DEMO_ACK_KEY);
  } catch {
    return null;
  }
}

/** Число из черновика мастера в допустимом диапазоне (иначе null). */
export function draftNumberInRange(raw: unknown, min: number, max: number, integer = false): number | null {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return null;
  const v = integer ? Math.trunc(n) : n;
  return v >= min && v <= max ? v : null;
}

/** ISO-дата из черновика мастера (строгий формат проекта). */
export function draftIsoDate(raw: unknown): string | null {
  return safeIsoDate(raw);
}

/** Строка или число → строка (для weightCutKg/entryTotalKg в состоянии-строке). */
export function draftStringOrNumber(raw: unknown, maxLen = 16): string | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw).slice(0, maxLen);
  if (typeof raw === 'string') return raw.trim().slice(0, maxLen);
  return null;
}

export function draftOneOf<T extends string>(raw: unknown, allowed: readonly T[]): T | null {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : null;
}

/**
 * Названия веществ из профиля (`he_profile_v2.pharma.currentSubstances`) — только имена,
 * без доз: ПЭД-карточка read-only. Битый/отсутствующий профиль → пустой список.
 */
export function readProfilePedSubstances(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem('he_profile_v2');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const pharma = parsed?.settings?.pharma ?? parsed?.pharma;
    const list = Array.isArray(pharma?.currentSubstances) ? pharma.currentSubstances : [];
    const out: string[] = [];
    for (const s of list) {
      const label = typeof s === 'string' ? s.trim() : String(s?.name || s?.id || '').trim();
      if (label && !out.includes(label)) out.push(label);
      if (out.length >= 20) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** Сдвиг ISO-даты на N дней назад в локальном календаре. */
export function minusDays(dateISO: string, n: number): string {
  const d = parseLocalIsoDate(dateISO);
  if (!d) return dateISO;
  d.setDate(d.getDate() - Math.trunc(n));
  return localIsoDate(d);
}

/**
 * Фактический список placeholder-ПМ плана по упражнениям недель (устаревшее
 * поле `usedPlaceholderWorkMax` не переживает правки). Без недель — доверяем полю.
 */
export function collectPlaceholderWorkMax(p: StrengthSportPlan | null): string[] {
  if (!p) return [];
  const out = new Set<string>();
  let sawWeek = false;
  for (const wk of p.weeksData || []) {
    sawWeek = true;
    for (const s of wk.sessions || []) {
      for (const ex of s.exercises || []) {
        if (isBodyweightExerciseSS(ex.id)) continue;
        if (!Object.prototype.hasOwnProperty.call(SS_EX_META, ex.id)) continue;
        const k = basePmFallbackKey(ex.id, p.workMax || {});
        if (k) out.add(k);
      }
    }
  }
  if (sawWeek) return [...out].sort();
  const field = Array.isArray((p as any).usedPlaceholderWorkMax)
    ? ((p as any).usedPlaceholderWorkMax as unknown[]).filter((x): x is string => typeof x === 'string')
    : [];
  return field;
}

/** Пересчитать поле плана по факту (после инъекций/замен) — печать/XLSX берут поле. */
export function recomputePlaceholderField<T extends object>(p: T): T {
  try {
    const keys = usedPlaceholderKeysForPlan((p as any)?.weeksData, (p as any)?.workMax || {});
    return { ...(p as any), usedPlaceholderWorkMax: keys.length ? keys : undefined } as T;
  } catch {
    return p;
  }
}

/**
 * Правка medley в собранном плане: дистанция/cap уходят во все workSets,
 * подпись переноски синхронизируется с форматом билдера (`${sets}×${distanceM}м`).
 * Комментарий здесь не переписывается regex-догадками — его пересчитывает
 * `recomputeMedleyComment` по фактическим workSets всей медли-группы сессии.
 * `sets` не трогаем — инвариант sets === workSets.length; у камней/загрузок
 * (не carry) диапазон повторов не переписываем.
 */
export function applyMedleyPreviewLabel(
  ex: Pick<StrengthSportExercise, 'id' | 'sets' | 'reps' | 'workSets'> & { comment?: string },
  distanceM?: number,
  timeCapS?: number,
): void {
  for (const ws of ex.workSets) {
    if (distanceM != null) ws.distanceM = distanceM;
    if (timeCapS != null) ws.timeCapS = timeCapS;
  }
  const carry = isCarry(ex.id);
  const d = distanceM ?? ex.workSets[0]?.distanceM;
  if (carry && d != null) ex.reps = `${ex.sets}×${d}м`;
}

const MEDLEY_NOTE_SEG_RE = /^(?:Contest\s+)?Medley\s*:/i;
const MEDLEY_CONTEST_SEG_RE = /^Contest\s+Medley\s*:/i;
export const MEDLEY_CARRY_IDS = [
  'yoke_walk',
  'farmers_walk_heavy',
  'frame_carry',
  'husafell_carry',
  'sandbag_carry',
  'zercher_carry',
];

/**
 * Пересчитать итоговый комментарий медли по фактическим workSets медли-группы
 * сессии (имена звеньев через ` → `, сумма дистанций, max cap серии) в формате
 * билдера: `Medley: {names} {dist}м (90с переход, cap {cap}с)`.
 * Префикс `Contest Medley:` сохраняется, если он был у группы до правки.
 * Комментарий ставится только на первом упражнении группы; старые Medley-сегменты
 * с остальных упражнений снимаются (прочие сегменты комментария сохраняются).
 */
export function recomputeMedleyComment(
  exercises: Array<Pick<StrengthSportExercise, 'id' | 'name' | 'comment' | 'workSets'>>,
  preferredIds?: readonly string[] | null,
): void {
  if (!Array.isArray(exercises) || !exercises.length) return;
  const byId = new Map(exercises.map((e) => [e.id, e]));
  let group: Array<Pick<StrengthSportExercise, 'id' | 'name' | 'comment' | 'workSets'>> = [];
  const pref: readonly string[] | null = Array.isArray(preferredIds) ? preferredIds : null;
  if (pref && pref.length >= 2) {
    for (const id of pref) {
      const ex = byId.get(id);
      if (ex && !group.includes(ex)) group.push(ex);
      if (group.length >= 4) break;
    }
  }
  if (group.length < 2) {
    group = exercises.filter((e) => isCarry(e.id)).slice(0, 2);
  }
  if (group.length < 2) return;
  const hadContestPrefix = exercises.some(
    (e) => typeof e.comment === 'string' && e.comment.split(' · ').some((p) => MEDLEY_CONTEST_SEG_RE.test(p.trim())),
  );
  for (const ex of exercises as Array<{ comment?: string }>) {
    if (typeof ex.comment !== 'string' || !ex.comment) continue;
    const kept = ex.comment
      .split(' · ')
      .filter((p) => !MEDLEY_NOTE_SEG_RE.test(p.trim()))
      .join(' · ');
    if (kept) ex.comment = kept;
    else delete ex.comment;
  }
  const names = group.map((e) => e.name || e.id).join(' → ');
  const totalDist = group.reduce((sum, e) => {
    const dm = Number((e.workSets?.[0] as any)?.distanceM);
    return sum + (Number.isFinite(dm) && dm > 0 ? Math.round(dm) : 20);
  }, 0);
  let cap = 0;
  for (const e of group) {
    for (const ws of e.workSets || []) {
      const n = Number((ws as any)?.timeCapS);
      if (Number.isFinite(n) && n > 0 && n > cap) cap = Math.round(n);
    }
  }
  if (!cap) cap = 60;
  const note = `${hadContestPrefix ? 'Contest Medley' : 'Medley'}: ${names} ${totalDist}м (90с переход, cap ${cap}с)`;
  const first = group[0] as { comment?: string };
  first.comment = first.comment ? `${first.comment} · ${note}` : note;
}

/** id медли-цепи из контест-пакета (implements medley-ивента), если заданы. */
export function contestMedleyImplementIds(inputSnapshot: any): string[] | null {
  const events = Array.isArray(inputSnapshot?.contest?.events) ? inputSnapshot.contest.events : null;
  if (!events) return null;
  const ceMed = events.find(
    (e: any) => e?.format === 'medley_distance' && Array.isArray(e?.implements) && e.implements.length >= 2,
  );
  if (ceMed) {
    return (ceMed.implements as unknown[]).filter((x: unknown): x is string => typeof x === 'string');
  }
  const med = events
    .filter((e: any) => ['medley_distance', 'medley_time'].includes(e?.format) && Array.isArray(e?.implements))
    .flatMap((e: any) => e.implements as unknown[])
    .filter((x: unknown): x is string => typeof x === 'string');
  return med.length >= 2 ? med.slice(0, 4) : null;
}

/** Подпись частоты: у rolling-цикла «N×/нед» неверна — показываем «N / M дня». */
export function patternFrequencyLabel(p: StrengthSportPattern): string {
  return isRollingPattern(p) ? `${p.sessionsPerRotation} / ${p.rotationDays} дня` : `${p.sessionsPerRotation}×/нед`;
}

/**
 * TP-B-03: снимок готовности/боли для build path из сохранённой отметки боли
 * (SS_PAIN_LOG_KEY) — пороги/правила берутся из safety-advisory.engine, не дублируются.
 * Нет лога/данных → `{ checked: false }` (честное «не проверялось», не блок).
 */
export function buildReadinessSafetySS(): NonNullable<StrengthSportInput['readinessSafety']> {
  try {
    if (typeof localStorage === 'undefined') return { checked: false };
    const raw = localStorage.getItem(SS_PAIN_LOG_KEY);
    if (!raw) return { checked: false };
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { checked: false };
    const inputSrc: any = o.input && typeof o.input === 'object' && !Array.isArray(o.input) ? o.input : o;
    const f: any = o.flags && typeof o.flags === 'object' && !Array.isArray(o.flags) ? o.flags : {};
    const painInput: PainCheckInputSS = {
      location: inputSrc.location,
      during010: inputSrc.during010 ?? null,
      nextMorning010: inputSrc.nextMorning010 ?? null,
      nightPain: inputSrc.nightPain === true,
      sharp: inputSrc.sharp === true,
      weeksRising: inputSrc.weeksRising === true,
    };
    const flags: RedFlagsSS = {
      acutePain: f.acutePain === true,
      swelling: f.swelling === true,
      numbness: f.numbness === true,
      jointClickPain: f.jointClickPain === true,
    };
    const criteriaInput: ReturnCriteriaSSInput = {
      painDuringLoad: painInput.during010 ?? null,
      painNextMorning: painInput.nextMorning010 ?? null,
      morningStiffness:
        inputSrc.morningStiffness === 'better' ||
        inputSrc.morningStiffness === 'same' ||
        inputSrc.morningStiffness === 'worse'
          ? inputSrc.morningStiffness
          : null,
      plyoTolerated: inputSrc.plyoTolerated === true ? true : inputSrc.plyoTolerated === false ? false : null,
    };
    const pain = assessPainSS(painInput);
    const flagsRes = assessRedFlagsSS(flags);
    const criteria = evaluateReturnCriteriaSS(criteriaInput);
    if (!(pain.tested || flagsRes.active || criteria.filled > 0)) return { checked: false };
    const gate = scaleUpGateSS({ pain: painInput, flags, returnCriteria: criteriaInput });
    const morningRaw = painInput.nextMorning010;
    const morningUnmeasured =
      morningRaw == null ||
      (typeof morningRaw === 'number'
        ? !Number.isFinite(morningRaw)
        : String(morningRaw).trim() === '' || !Number.isFinite(Number(morningRaw)));
    const stop = gate.level === 'stop' || flagsRes.blocked || pain.level === 'red' || criteria.blocked;
    const caution =
      !stop && (pain.level === 'yellow' || (pain.level === 'green' && morningUnmeasured) || flagsRes.active);
    const reasons: string[] = [];
    if (stop) {
      if (flagsRes.blocked) reasons.push(flagsRes.items.join(', '));
      if (pain.level === 'red') reasons.push(pain.text);
      if (criteria.blocked) {
        const failed = criteria.criteria
          .filter((c) => c.state === 'not_met')
          .map((c) => c.label)
          .join(', ');
        if (failed) reasons.push(`критерии возврата: ${failed}`);
      }
    } else if (caution) {
      if (pain.level === 'yellow') reasons.push(pain.text);
      else if (pain.level === 'green' && morningUnmeasured) reasons.push('утро не замерено');
      if (flagsRes.active) reasons.push(`красный флаг: ${flagsRes.items.join(', ')}`);
    }
    return {
      checked: true,
      ...(stop ? { stop: true } : {}),
      ...(caution ? { caution: true } : {}),
      ...(flagsRes.active ? { redFlags: true } : {}),
      ...(reasons.length ? { note: reasons.join(' · ') } : {}),
    };
  } catch {
    return { checked: false };
  }
}
