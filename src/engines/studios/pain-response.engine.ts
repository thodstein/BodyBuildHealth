/**
 * pain-response.engine.ts — J-04: pain-contingent авторегуляция и замены.
 *
 * Чистый детерминированный движок (без React/DOM):
 *  - читает записи дневника симптомов (JointSymptomEntry) за 14-дневное окно и строит
 *    очередь ответов на боль: регрессия нагрузки, joint-friendly замена, делод, смена фазы;
 *  - красные флаги (`detectJointRedFlags` из joint-symptom-log.engine.ts) идут ПЕРВЫМИ,
 *    никогда не подавляются и не маскируются предложением «подкрутить план»: для сустава
 *    с красным флагом очередь отдаёт только danger-пункт «остановиться и обратиться к врачу»
 *    без действий в планировщике;
 *  - каждое предложение несёт «почему» и числа из дневника (`evidence`), а также готовый
 *    payload для planner-bridge (`applyToPlanner`); сам вызов моста делает UI.
 *    Действия в план есть только у регрессии/делода (`pri`: объём/RIR). `substitute`
 *    (замены) и `phase_change` — справочные: канал `limiter` без протокола/недели ничего
 *    не добавляет (PlannerEditor `limiterHandler`/`appendLimiterToPL` требует
 *    `limiterProtocolMap[key]`), поэтому замены не отправляются в план, а показываются
 *    для ручного переноса — никакого ложного «применено»;
 *  - пороги не выдуманы: источники перечислены в `PAIN_RESPONSE_THRESHOLDS` и в комментариях
 *    рядом с правилами (pain-insights.engine.ts, joint-symptom-log.engine.ts,
 *    JointMasterCard.tsx, DeloadSchedulerTab.tsx, autoregulation.engine.ts);
 *    собственные эвристики приложения помечены «эвристика приложения, не медицинская норма»;
 *  - применённые действия хранятся в localStorage `he_pain_response_v1`
 *    (`{ version: 1, applied: [{ id, itemId, joint, kind, appliedAt, undo }] }`) с санитизацией;
 *    запись подтверждается обратным чтением хранилища (quota → `null`, не «успех»);
 *    `undo` — снимок ТОЛЬКО того ключа, который пишет `applyToPlanner` (`he_planner_apply`):
 *    `he_user_programs`/`he_pl_runtime` не снимаются и не перезаписываются, чтобы откат не
 *    затирал более поздние правки пользователя. Откат пишет снимок обратно и шлёт то же
 *    событие `planner-apply`, что и `applyToPlanner` (`restorePlannerSnapshot`).
 *
 * Дневник и очередь — не диагноз и не лечение.
 *
 * @module pain-response-engine
 */

import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';
import { weightStepForExercise, type GymProfile } from '../gym-profile.engine';
import {
  JOINT_LABELS_RU,
  JOINT_SYMPTOM_DISCLAIMER_RU,
  detectJointRedFlags,
  jointSymptomTrendFromEntries,
  validateSymptomEntry,
  type JointRedFlag,
  type JointSymptomEntry,
  type JointSymptomTrendResult,
} from './joint-symptom-log.engine';

// ═══════════════════════════════════════════════════════════════════════════
// Пороги и константы (источники — существующие движки приложения)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Пороги и коэффициенты ответа на боль.
 *
 * Откуда взяты числа (никаких новых медицинских норм):
 *  - `highPain: 7` — pain-insights.engine.ts: `highZones` (последняя боль ≥ 7 → alert
 *    «снизить нагрузку и обратиться к специалисту»), `getTodayPainStatus` (≥ 7 → alert «не тренировать зону»);
 *  - `watchPain: 4` — pain-insights.engine.ts: `worseningZones` (тренд вверх при последней боли ≥ 4),
 *    `getTodayPainStatus` (≥ 4 → watch «снизить интенсивность»);
 *  - `redFlagPain: 8` — joint-symptom-log.engine.ts: `detectJointRedFlags` (боль ≥ 8 → «прекратите нагрузку»);
 *  - `acutePain: 6` — JointMasterCard.tsx: `alertHigh` (последняя боль ≥ 6 → фаза 1 «Разгрузка»,
 *    −40% объёма) и 4-фазный таймлайн возврата («Боль ≥6 · −40% объёма, стоп триггеров»);
 *  - `riseDelta: 2` — JointMasterCard.tsx: `alertHigh` (`delta7 >= 2` → «Рост боли»);
 *    окно `riseWindowDays: 3` и свежесть красных флагов `redFlagWindowDays: 7` —
 *    эвристика приложения, не медицинская норма;
 *  - `volumeMultAcute: 0.6`, `rirShiftAcute: 2` — JointMasterCard.tsx (недельный план в острой фазе:
 *    `volMult = 0.6`, `rirShift = 2`) и quality-hub-helpers.ts `sendQualityDeloadFix`;
 *  - `volumeMultWatch: 0.8`, `rirShiftWatch: 1` — autoregulation.engine.ts: PRI 50–70
 *    «Консервативный режим» (`volumeMod: 0.80`, `rirAdd: 1`);
 *  - `volumeMultDeload: 0.5`, `rirShiftDeload: 3` — DeloadSchedulerTab.tsx (профиль делода:
 *    `volumeMult: 0.5, rirShift: 3`).
 */
export const PAIN_RESPONSE_THRESHOLDS = {
  highPain: 7,
  watchPain: 4,
  redFlagPain: 8,
  acutePain: 6,
  riseDelta: 2,
  riseWindowDays: 3,
  trendWindowDays: 14,
  redFlagWindowDays: 7,
  volumeMultAcute: 0.6,
  rirShiftAcute: 2,
  volumeMultWatch: 0.8,
  rirShiftWatch: 1,
  volumeMultDeload: 0.5,
  rirShiftDeload: 3,
} as const;

/** Дисклеймер очереди — тот же текст, что у дневника симптомов («не диагноз»). */
export const PAIN_RESPONSE_DISCLAIMER = JOINT_SYMPTOM_DISCLAIMER_RU;

/**
 * Ключи планировщика, сырые значения которых снимаются ДО применения (для отката).
 * Только `he_planner_apply` — единственный ключ, который пишет `applyToPlanner`;
 * `he_user_programs`/`he_pl_runtime` пишет редактор/рантайм, их откат затирал бы
 * более поздние правки пользователя (см. `restorePlannerSnapshot`).
 */
export const PAIN_RESPONSE_PLANNER_KEYS = ['he_planner_apply'] as const;

/** Ключ хранилища применённых ответов. */
export const PAIN_RESPONSE_KEY = 'he_pain_response_v1';
export const PAIN_RESPONSE_VERSION = 1 as const;
const MAX_APPLIED = 50;
const MAX_SNAPSHOT_VALUE_LENGTH = 1_000_000;

const TREND_RU: Record<JointSymptomTrendResult['trend'], string> = {
  improving: 'улучшение',
  worsening: 'ухудшение',
  stable: 'стабильно',
  no_data: 'нет данных',
};

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export type PainResponseKind = 'regress' | 'substitute' | 'deload' | 'phase_change';
export type PainResponseSeverity = 'info' | 'warn' | 'danger';

/** Payload для `applyToPlanner` с kind `pri` (объём/RIR — как в JointMasterCard). */
export interface PainResponsePriPayload {
  kind: 'pri';
  label: string;
  data: { volumeMult: number; rirShift: number };
}

/**
 * Единственный исполняемый payload очереди: `pri` (объём/RIR). Замены (`substitute`)
 * и смена фазы (`phase_change`) справочные и действий в планировщике не имеют.
 */
export type PainResponsePlannerPayload = PainResponsePriPayload;

export interface PainResponseAction {
  kind: 'applyToPlanner';
  payload: PainResponsePlannerPayload;
}

export interface PainResponseItem {
  id: string;
  joint: string;
  kind: PainResponseKind;
  title: string;
  /** «Почему» — с явными порогами и пометкой эвристик; не диагноз. */
  why: string;
  /** Числа из дневника (дата, боль, Δ7, окно 3 дня, среднее за 7 дней и т.п.). */
  evidence: string[];
  severity: PainResponseSeverity;
  /**
   * Действия в план. Нет у красных флагов (сначала врач), у `substitute`
   * (ориентир для ручной замены — канал limiter без протокола ничего не добавляет)
   * и у `phase_change` (справочный шаг).
   */
  actions?: PainResponseAction[];
}

export interface PainResponseQueue {
  today: string;
  /** Были ли валидные записи в 14-дневном окне (для честного пустого состояния). */
  hasEntries: boolean;
  flags: { redFlags: JointRedFlag[] };
  items: PainResponseItem[];
}

export interface BuildPainResponseInput {
  entries: JointSymptomEntry[];
  /** Сегодняшняя дата YYYY-MM-DD; по умолчанию — `localIsoDate()`. */
  today?: string;
  /** Профиль зала — фильтрует joint-friendly замены по доступному оборудованию. */
  gymProfile?: GymProfile | null;
}

export interface PainResponseUndoSnapshot {
  /**
   * Сырые значения ключей планировщика до применения (`null` — ключа не было).
   * Снимается только `he_planner_apply` (см. `PAIN_RESPONSE_PLANNER_KEYS`).
   */
  keys: Record<string, string | null>;
}

export interface PainResponseApplied {
  id: string;
  itemId: string;
  joint: string;
  kind: PainResponseKind;
  appliedAt: string;
  undo: PainResponseUndoSnapshot;
}

export interface PainResponseStore {
  version: typeof PAIN_RESPONSE_VERSION;
  applied: PainResponseApplied[];
}

// ═══════════════════════════════════════════════════════════════════════════
// Guarded localStorage
// ═══════════════════════════════════════════════════════════════════════════

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    /* quota / приватный режим / SSR — молча */
  }
}

function storageRemove(key: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(key);
  } catch {
    /* quota / приватный режим / SSR — молча */
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Joint-friendly замены (кураторская карта + оборудование зала)
// ═══════════════════════════════════════════════════════════════════════════

type EquipmentKey = 'bodyweight' | 'dumbbell' | 'barbell' | 'machine' | 'cable' | 'band' | 'kettlebell';

const EQUIPMENT_RU: Record<EquipmentKey, string> = {
  bodyweight: 'своё тело',
  dumbbell: 'гантели',
  barbell: 'штанга',
  machine: 'тренажёр',
  cable: 'блок',
  band: 'резинка',
  kettlebell: 'гиря',
};

/** Оборудование, для которого `weightStepForExercise` даёт осмысленный шаг веса. */
const STEP_EQUIPMENT: ReadonlySet<EquipmentKey> = new Set<EquipmentKey>([
  'dumbbell',
  'barbell',
  'machine',
  'cable',
  'kettlebell',
]);

interface CuratedAlternative {
  name: string;
  equipment: EquipmentKey;
}

interface JointSubstitutionRule {
  /** Типовые движения, которые чаще раздражают сустав (обобщённые паттерны, не диагноз). */
  avoid: string[];
  /** Щадящие варианты по типу движения (имена согласованы с протоколами/каталогом). */
  alternatives: CuratedAlternative[];
}

/**
 * Кураторская карта «раздражающий паттерн → щадящие варианты».
 *
 * Почему не `exercise-substitution.engine.ts` / `exercise-catalog-v2.engine.ts`:
 * там нет фильтра по конкретному суставу — `jointStress` (low/med/high) общий для
 * всего каталога и не говорит, какой сустав страдает (например, «низкий износ»
 * не значит «безопасно для колена»). Поэтому для сустава берём явную карту, а
 * оборудование фильтруем по профилю зала (`GymProfile.equipment`).
 * Формулировка честная: «замена по типу движения; не медицинская рекомендация».
 */
const JOINT_SUBSTITUTIONS: Record<string, JointSubstitutionRule> = {
  shoulder: {
    avoid: [
      'жимы над головой (армейский жим, жим гантелей стоя)',
      'широкие жимы лёжа со штангой',
      'разведения с большим весом',
    ],
    alternatives: [
      { name: 'Тяга к лицу (face pull)', equipment: 'cable' },
      { name: 'Внешняя ротация с резинкой (лёжа на боку)', equipment: 'band' },
      { name: 'Тяга гантели в наклоне одной рукой', equipment: 'dumbbell' },
      { name: 'Лопаточные отжимания (scapular push-up)', equipment: 'bodyweight' },
    ],
  },
  elbow: {
    avoid: ['подъёмы на бицепс со штангой/EZ', 'разгибания на трицепс с большим весом', 'узкий жим лёжа'],
    alternatives: [
      { name: 'Молотки (нейтральный хват)', equipment: 'dumbbell' },
      { name: 'Сгибание запястья с лёгкой гантелью (эксцентрика)', equipment: 'dumbbell' },
      { name: 'Изометрия сгибания локтя с резинкой', equipment: 'band' },
      { name: 'Сгибание и разгибание локтя без веса (безболезненная амплитуда)', equipment: 'bodyweight' },
    ],
  },
  wrist: {
    avoid: [
      'сгибания/разгибания запястий со штангой',
      'упоры на кисти под весом',
      'толкающие движения с разогнутой кистью',
    ],
    alternatives: [
      { name: 'CARs запястья (круги в обе стороны)', equipment: 'bodyweight' },
      { name: 'Сгибание и разгибание кисти без веса', equipment: 'bodyweight' },
      { name: 'Молотки (нейтральный хват)', equipment: 'dumbbell' },
      { name: 'Изометрия сгибания локтя с резинкой', equipment: 'band' },
    ],
  },
  spine: {
    avoid: ['становая тяга и наклоны со штангой', 'осевые приседания со штангой', 'скручивания с весом'],
    alternatives: [
      { name: 'Ягодичный мост на полу', equipment: 'bodyweight' },
      { name: 'Планка на предплечьях', equipment: 'bodyweight' },
      { name: '«Кошка–корова» (cat-cow)', equipment: 'bodyweight' },
      { name: 'Тяга с упором грудью', equipment: 'machine' },
    ],
  },
  hip: {
    avoid: ['глубокие приседания со штангой', 'выпады с большим весом', 'рывковые движения тазом'],
    alternatives: [
      { name: 'Ягодичный мост на полу', equipment: 'bodyweight' },
      { name: 'Отведение бедра в тренажёре (abduction)', equipment: 'machine' },
      { name: 'Жим ногами (45°)', equipment: 'machine' },
      { name: 'CARs тазобедренного сустава', equipment: 'bodyweight' },
    ],
  },
  knee: {
    avoid: ['глубокие приседания со штангой', 'выпады и прыжки', 'бег'],
    alternatives: [
      { name: 'Жим ногами (45°)', equipment: 'machine' },
      { name: 'Ягодичный мост на полу', equipment: 'bodyweight' },
      { name: 'Разгибания ног в тренажёре (лёгкий вес)', equipment: 'machine' },
      { name: 'Присед на ящик (box squat) без веса', equipment: 'bodyweight' },
    ],
  },
  ankle: {
    avoid: ['прыжки и бег', 'подъёмы на носки с большим весом'],
    alternatives: [
      { name: 'Мобилизация голеностопа с лентой (колено вперёд)', equipment: 'band' },
      { name: 'Подъёмы на носки без веса', equipment: 'bodyweight' },
      { name: 'Ягодичный мост на полу', equipment: 'bodyweight' },
      { name: 'Наклон колена к стене (knee-to-wall)', equipment: 'bodyweight' },
    ],
  },
  neck: {
    avoid: ['шраги со штангой', 'жимы над головой с большим весом', 'борцовские мосты'],
    alternatives: [
      { name: 'Втягивание подбородка (chin tuck)', equipment: 'bodyweight' },
      { name: 'Медленные повороты головы в стороны', equipment: 'bodyweight' },
      { name: 'Тяга к лицу (face pull)', equipment: 'cable' },
      { name: 'Тяга к лицу с лёгкой резинкой', equipment: 'band' },
    ],
  },
};

/** Нормализация свободных ключей `GymProfile.equipment` в ключи оборудования. */
function normalizeEquipmentTokens(profile: GymProfile | null | undefined): Set<string> | null {
  const raw = profile?.equipment;
  if (!Array.isArray(raw) || raw.length === 0) return null; // профиль не задан — не фильтруем
  const tokens = new Set<string>();
  for (const item of raw) {
    const t = String(item ?? '')
      .trim()
      .toLowerCase();
    if (!t) continue;
    let matched = false;
    if (/dumbbell|гантел/.test(t)) {
      tokens.add('dumbbell');
      matched = true;
    }
    if (/barbell|штанга|штанги/.test(t)) {
      tokens.add('barbell');
      matched = true;
    }
    if (/machine|тренаж/.test(t)) {
      tokens.add('machine');
      matched = true;
    }
    if (/cable|блок|кроссовер/.test(t)) {
      tokens.add('cable');
      matched = true;
    }
    if (/band|резинк|эспандер/.test(t)) {
      tokens.add('band');
      matched = true;
    }
    if (/kettlebell|гир/.test(t)) {
      tokens.add('kettlebell');
      matched = true;
    }
    if (/bodyweight|body only|своё тело|свое тело/.test(t)) {
      tokens.add('bodyweight');
      matched = true;
    }
    if (/plate|блин|smith|смит|suspension|петл|rope|канат/.test(t)) {
      matched = true;
    }
    if (!matched) tokens.add(t); // свободное значение — вдруг совпадёт с ключом оборудования
  }
  return tokens.size > 0 ? tokens : null;
}

function isEquipmentAvailable(equipment: EquipmentKey, available: Set<string> | null): boolean {
  if (!available) return true;
  if (equipment === 'bodyweight') return true;
  return available.has(equipment);
}

interface SelectedAlternatives {
  alternatives: CuratedAlternative[];
  /** true — фильтр по оборудованию применён. */
  filtered: boolean;
  availableLabels: string[];
}

function selectAlternatives(joint: string, profile: GymProfile | null | undefined): SelectedAlternatives {
  const rule = JOINT_SUBSTITUTIONS[joint];
  if (!rule) return { alternatives: [], filtered: false, availableLabels: [] };
  const available = normalizeEquipmentTokens(profile);
  if (!available) return { alternatives: rule.alternatives.slice(), filtered: false, availableLabels: [] };
  const picked = rule.alternatives.filter((alt) => isEquipmentAvailable(alt.equipment, available));
  // «Своё тело» доступно всегда — если профиль отсеял всё, оставляем хотя бы его.
  const alternatives = picked.length > 0 ? picked : rule.alternatives.filter((alt) => alt.equipment === 'bodyweight');
  const availableLabels = [...available]
    .map((token) => EQUIPMENT_RU[token as EquipmentKey] ?? token)
    .sort((a, b) => a.localeCompare(b));
  return { alternatives, filtered: true, availableLabels };
}

function buildSubstituteEvidence(selected: SelectedAlternatives, profile: GymProfile | null | undefined): string[] {
  const out: string[] = [];
  if (profile) {
    const eq =
      selected.filtered && selected.availableLabels.length > 0 ? selected.availableLabels.join(', ') : 'не указано';
    out.push(`Профиль зала: ${profile.name} · оборудование: ${eq}`);
  } else {
    out.push('Профиль зала не задан — оборудование не фильтруется');
  }
  for (const alt of selected.alternatives) {
    const label = EQUIPMENT_RU[alt.equipment];
    if (profile && STEP_EQUIPMENT.has(alt.equipment)) {
      const step = weightStepForExercise(label, profile);
      out.push(`${alt.name} — ${label}, шаг веса ${fmtEvNum(step)} кг`);
    } else {
      out.push(`${alt.name} — ${label}`);
    }
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// Форматирование
// ═══════════════════════════════════════════════════════════════════════════

function fmtEvNum(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return String(rounded).replace('.', ',');
}

function fmtSigned(delta: number): string {
  const rounded = Math.round(delta * 10) / 10;
  if (rounded > 0) return `+${fmtEvNum(rounded)}`;
  if (rounded < 0) return `−${fmtEvNum(Math.abs(rounded))}`;
  return '0';
}

/** «+2 балла» / «+1 балл» / «0 баллов» — числительное по модулю дельты. */
function pointsLabel(delta: number): string {
  const rounded = Math.round(delta * 10) / 10;
  const whole = Math.round(Math.abs(rounded));
  const mod100 = whole % 100;
  const mod10 = whole % 10;
  let word = 'баллов';
  if (mod100 < 11 || mod100 > 14) {
    if (mod10 === 1) word = 'балл';
    else if (mod10 >= 2 && mod10 <= 4) word = 'балла';
  }
  return `${fmtSigned(rounded)} ${word}`;
}

function jointLabel(joint: string): string {
  return JOINT_LABELS_RU[joint] ?? joint;
}

function resolveToday(today?: string): string {
  return typeof today === 'string' && isIsoDate(today) ? today : localIsoDate();
}

// ═══════════════════════════════════════════════════════════════════════════
// Расчёт окна быстрого роста и evidence
// ═══════════════════════════════════════════════════════════════════════════

interface RiseWindow {
  from: number;
  to: number;
  delta: number;
  days: number;
}

/**
 * Рост боли за последние `windowDays` календарных дней (сегодня включительно):
 * последняя боль минус самая ранняя боль внутри окна. Если в окне < 2 записей — null.
 * Окно 3 дня — эвристика приложения, не медицинская норма.
 */
function computeRiseWindow(list: JointSymptomEntry[], today: string, windowDays: number): RiseWindow | null {
  const days = Math.max(1, Math.floor(windowDays));
  const start = shiftIsoDate(today, -(days - 1));
  const recent = list.filter((e) => e.date >= start && e.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  if (recent.length < 2) return null;
  const first = recent[0];
  const last = recent[recent.length - 1];
  return { from: first.pain, to: last.pain, delta: last.pain - first.pain, days };
}

function latestEntryEvidence(entry: JointSymptomEntry): string[] {
  const out: string[] = [`${entry.date}: боль ${entry.pain}/10`];
  if (typeof entry.swelling === 'number' && entry.swelling > 0) {
    out.push(`${entry.date}: отёк ${entry.swelling}/10`);
  }
  if (typeof entry.stiffness === 'number' && entry.stiffness > 0) {
    out.push(`${entry.date}: скованность ${entry.stiffness}/10`);
  }
  return out;
}

function entryEvidenceForFlag(entry: JointSymptomEntry): string[] {
  const out = latestEntryEvidence(entry);
  const note = typeof entry.note === 'string' ? entry.note.trim() : '';
  if (note) {
    out.push(`${entry.date}: заметка «${note.length > 160 ? `${note.slice(0, 160)}…` : note}»`);
  }
  return out;
}

function buildTrendEvidence(
  latest: JointSymptomEntry,
  trend: JointSymptomTrendResult,
  rise: RiseWindow | null,
): string[] {
  const out = latestEntryEvidence(latest);
  if (trend.delta7 !== null) out.push(`Δ7: ${pointsLabel(trend.delta7)}`);
  if (rise) out.push(`За ${rise.days} дн.: ${rise.from}→${rise.to} (${fmtSigned(rise.delta)})`);
  if (trend.avg7 !== null) out.push(`Среднее за 7 дн.: ${fmtEvNum(trend.avg7)}/10`);
  out.push(`Тренд: ${TREND_RU[trend.trend]}`);
  return out;
}

function describeRise(delta7: number | null, rise: RiseWindow | null): string {
  const parts: string[] = [];
  if (rise && rise.delta >= PAIN_RESPONSE_THRESHOLDS.riseDelta) {
    parts.push(`${fmtSigned(rise.delta)} за ${rise.days} дн. (${rise.from}→${rise.to})`);
  }
  if (delta7 !== null && delta7 >= PAIN_RESPONSE_THRESHOLDS.riseDelta) {
    parts.push(`Δ7 ${fmtSigned(delta7)}`);
  }
  return parts.join(', ');
}

// ═══════════════════════════════════════════════════════════════════════════
// Actions (payload для planner-bridge)
// ═══════════════════════════════════════════════════════════════════════════

function priAction(label: string, volumeMult: number, rirShift: number): PainResponseAction {
  return { kind: 'applyToPlanner', payload: { kind: 'pri', label, data: { volumeMult, rirShift } } };
}

// ═══════════════════════════════════════════════════════════════════════════
// Queue builder
// ═══════════════════════════════════════════════════════════════════════════

const SEVERITY_RANK: Record<PainResponseSeverity, number> = { danger: 0, warn: 1, info: 2 };

interface JointResult {
  joint: string;
  latestPain: number;
  /** true — есть активный повод для ответа (не красный флаг, не «улучшение»). */
  trigger: boolean;
  items: PainResponseItem[];
}

/**
 * Очередь ответов на боль по дневнику симптомов.
 *
 * Правила (все числа — из `PAIN_RESPONSE_THRESHOLDS`):
 *  1. Красные флаги (`detectJointRedFlags`, свежие записи за 7 дней + всегда последняя запись):
 *     danger-пункты «остановиться и обратиться к врачу» идут ПЕРВЫМИ; для сустава с красным
 *     флагом другие виды ответа не предлагаются.
 *  2. Сустав без красных флагов:
 *     - `high` (боль ≥ 7): делод (pri ×0.5, RIR +3) + смена фазы + замена;
 *     - `acuteTrigger` (боль ≥ 6 ИЛИ рост ≥ 2 за 3 дня/Δ7): регрессия (pri ×0.6, RIR +2) +
 *       смена фазы (фаза 1 «Разгрузка») + замена;
 *     - `watchOnly` (тренд ухудшения при боли ≥ 4): мягкая регрессия (pri ×0.8, RIR +1) + замена;
 *     - тренд улучшается и нет высокой боли/роста → пунктов нет (стабилизация после отдыха);
 *     - стабильная/низкая боль → пунктов нет.
 *  3. Если активных суставов ≥ 2 и делод ещё не предложен — общий делод (id `deload:multiple`).
 *
 * Делод здесь отправляется как `pri` (×0.5, RIR +3): мост `kind: 'deload'` требует список
 * недель (`weeks`), а движок не знает номер текущей недели программы; `pri` применяет
 * коррекцию объёма/RIR сразу и работает и для ББ, и для ПЛ.
 */
export function buildPainResponseQueue(input: BuildPainResponseInput): PainResponseQueue {
  const today = resolveToday(input?.today);
  const rawEntries = Array.isArray(input?.entries) ? input.entries : [];
  const profile = input?.gymProfile ?? null;
  const trendWindow = PAIN_RESPONSE_THRESHOLDS.trendWindowDays;
  const trendStart = shiftIsoDate(today, -(trendWindow - 1));

  // 1) Валидация и группировка по суставам в пределах 14-дневного окна (≤ today).
  const byJoint = new Map<string, JointSymptomEntry[]>();
  for (const raw of rawEntries) {
    if (!raw || typeof raw !== 'object') continue;
    const res = validateSymptomEntry(raw);
    if (!res.ok || !res.entry) continue;
    const entry = res.entry;
    if (entry.date > today || entry.date < trendStart) continue;
    const list = byJoint.get(entry.joint);
    if (list) list.push(entry);
    else byJoint.set(entry.joint, [entry]);
  }

  const redFlagItems: PainResponseItem[] = [];
  const redFlags: JointRedFlag[] = [];
  const seenFlagIds = new Set<string>();
  const jointResults: JointResult[] = [];

  const flagStart = shiftIsoDate(today, -(PAIN_RESPONSE_THRESHOLDS.redFlagWindowDays - 1));
  const joints = [...byJoint.keys()].sort((a, b) => a.localeCompare(b));

  for (const joint of joints) {
    const list = byJoint.get(joint);
    if (!list || list.length === 0) continue;
    list.sort((a, b) => a.date.localeCompare(b.date));
    const latest = list[list.length - 1];
    const trend = jointSymptomTrendFromEntries(list, joint, trendWindow, today);
    if (trend.latestPain === null) continue;
    const label = jointLabel(joint);
    const latestPain = trend.latestPain;

    // 2) Красные флаги: свежие записи (7 дней — эвристика приложения) + всегда последняя запись.
    const flagEntries = list.filter((e) => e.date >= flagStart || e.date === latest.date);
    const flagsById = new Map<string, { flag: JointRedFlag; entry: JointSymptomEntry }>();
    for (const entry of flagEntries) {
      for (const flag of detectJointRedFlags({ pain: entry.pain, swelling: entry.swelling, note: entry.note })) {
        // Последняя по дате запись перекрывает раннюю с тем же флагом (свежие цифры в evidence).
        flagsById.set(flag.id, { flag, entry });
      }
    }
    if (flagsById.size > 0) {
      const jointFlags = [...flagsById.values()].sort((a, b) => Number(b.flag.urgent) - Number(a.flag.urgent));
      for (const { flag, entry } of jointFlags) {
        if (!seenFlagIds.has(flag.id)) {
          seenFlagIds.add(flag.id);
          redFlags.push({ id: flag.id, text: flag.text, urgent: flag.urgent });
        }
        redFlagItems.push({
          id: `rf:${joint}:${flag.id}`,
          joint,
          kind: 'phase_change',
          severity: 'danger',
          title: `${label}: красный флаг — остановиться и обратиться к врачу`,
          why:
            `${flag.text}. ${JOINT_SYMPTOM_DISCLAIMER_RU} ` +
            'Коррекция тренировочного плана не заменяет осмотр врача: сначала остановите нагрузку на сустав.',
          evidence: entryEvidenceForFlag(entry),
        });
      }
      // Сустав с красным флагом не получает предложений «подкрутить план».
      jointResults.push({ joint, latestPain, trigger: false, items: [] });
      continue;
    }

    // 3) Обычные правила.
    const delta7 = trend.delta7;
    const rise = computeRiseWindow(list, today, PAIN_RESPONSE_THRESHOLDS.riseWindowDays);
    const high = latestPain >= PAIN_RESPONSE_THRESHOLDS.highPain;
    const acute = latestPain >= PAIN_RESPONSE_THRESHOLDS.acutePain;
    const rising7 = delta7 !== null && delta7 >= PAIN_RESPONSE_THRESHOLDS.riseDelta;
    const rising3 = rise !== null && rise.delta >= PAIN_RESPONSE_THRESHOLDS.riseDelta;
    const rising = rising7 || rising3;
    const acuteTrigger = acute || rising;
    const watchOnly = !acuteTrigger && latestPain >= PAIN_RESPONSE_THRESHOLDS.watchPain && trend.trend === 'worsening';
    const improving = trend.trend === 'improving';

    // Стабилизация после отдыха: тренд улучшается, высокой боли и нового роста нет → очередь пуста.
    if (improving && !high && !rising) {
      jointResults.push({ joint, latestPain, trigger: false, items: [] });
      continue;
    }
    if (!acuteTrigger && !watchOnly) {
      jointResults.push({ joint, latestPain, trigger: false, items: [] });
      continue;
    }

    const items: PainResponseItem[] = [];
    const evidence = buildTrendEvidence(latest, trend, rise);
    const riseText = describeRise(delta7, rise);
    const severity: PainResponseSeverity = high ? 'danger' : 'warn';

    if (high) {
      items.push({
        id: `deload:${joint}`,
        joint,
        kind: 'deload',
        severity: 'danger',
        title: `${label}: разгрузочная неделя (делод)`,
        why:
          `Боль ${latestPain}/10 ≥ ${PAIN_RESPONSE_THRESHOLDS.highPain} — порог «высокая боль» ` +
          '(pain-insights: «снизить нагрузку и обратиться к специалисту», «не тренировать зону»). ' +
          `Разгрузка плана: объём ×${PAIN_RESPONSE_THRESHOLDS.volumeMultDeload} (−50%), ` +
          `RIR +${PAIN_RESPONSE_THRESHOLDS.rirShiftDeload} (как делод-профиль DeloadSchedulerTab). ` +
          'Это не лечение и не диагноз; если боль не снижается — к врачу.',
        evidence,
        actions: [
          priAction(
            `Делод (боль ${label}): объём ×${PAIN_RESPONSE_THRESHOLDS.volumeMultDeload}, RIR +${PAIN_RESPONSE_THRESHOLDS.rirShiftDeload}`,
            PAIN_RESPONSE_THRESHOLDS.volumeMultDeload,
            PAIN_RESPONSE_THRESHOLDS.rirShiftDeload,
          ),
        ],
      });
    } else {
      const mult = acuteTrigger ? PAIN_RESPONSE_THRESHOLDS.volumeMultAcute : PAIN_RESPONSE_THRESHOLDS.volumeMultWatch;
      const rir = acuteTrigger ? PAIN_RESPONSE_THRESHOLDS.rirShiftAcute : PAIN_RESPONSE_THRESHOLDS.rirShiftWatch;
      const whyParts: string[] = [];
      if (acute) {
        whyParts.push(
          `Боль ${latestPain}/10 ≥ ${PAIN_RESPONSE_THRESHOLDS.acutePain} — порог фазы 1 «Разгрузка» (JointMasterCard): ` +
            `объём ×${mult} (−40%), RIR +${rir}.`,
        );
      }
      if (rising) {
        whyParts.push(
          `Рост боли ${riseText} — порог +${PAIN_RESPONSE_THRESHOLDS.riseDelta} балла` +
            `${rising3 ? ` за ${PAIN_RESPONSE_THRESHOLDS.riseWindowDays} дн. (окно — эвристика приложения, не медицинская норма)` : ''} ` +
            '(JointMasterCard: рост боли → фаза 1 «Разгрузка»).',
        );
      }
      if (watchOnly) {
        whyParts.push(
          `Тренд ухудшения при боли ${latestPain}/10 ≥ ${PAIN_RESPONSE_THRESHOLDS.watchPain} ` +
            `(pain-insights: «снизить интенсивность»): консервативный режим объём ×${mult}, RIR +${rir}.`,
        );
      }
      whyParts.push('Снизить объём/вес на проблемный сустав и не работать через боль; это не лечение и не диагноз.');
      items.push({
        id: `regress:${joint}`,
        joint,
        kind: 'regress',
        severity,
        title: `${label}: снизить нагрузку на сустав`,
        why: whyParts.join(' '),
        evidence,
        actions: [priAction(`Боль ${label}: объём ×${mult}, RIR +${rir}`, mult, rir)],
      });
    }

    if (acuteTrigger) {
      items.push({
        id: `phase:${joint}`,
        joint,
        kind: 'phase_change',
        severity,
        title: `${label}: перейти в фазу 1 «Разгрузка» (4 фазы возврата к нагрузке)`,
        why:
          `Боль ${latestPain}/10${acute ? ` ≥ ${PAIN_RESPONSE_THRESHOLDS.acutePain}` : ''}` +
          `${riseText ? `, рост ${riseText}` : ''} — по 4-фазной шкале возврата к нагрузке (JointMasterCard) ` +
          'это фаза 1 «Разгрузка»: −40% объёма (×0.6), RIR +2, стоп триггеров; фаза 2 «Изометрия» — боль 3–5, ' +
          'фаза 3 «Контроль» — ≤2, фаза 4 «Возврат» — 0–1. Ориентир плана, не диагноз.',
        evidence,
      });
    }

    // Замены — справочный пункт без действия: канал `limiter` добавляет упражнения только
    // с валидным `limiterProtocolMap[key]` и только в custom-ПЛ (appendLimiterToPL), а для
    // ББ/каталога циклов молча пропускает, но тостит «добавлено». Честнее не отправлять
    // замену автоматически: пользователь переносит вариант в план вручную.
    const substitution = JOINT_SUBSTITUTIONS[joint];
    if (substitution) {
      const selected = selectAlternatives(joint, profile);
      const altNames = selected.alternatives.map((alt) => alt.name);
      const profileNote = profile ? '' : ' Профиль зала не задан — оборудование не фильтруется.';
      items.push({
        id: `substitute:${joint}`,
        joint,
        kind: 'substitute',
        severity: acuteTrigger || high ? 'warn' : 'info',
        title: `${label}: joint-friendly замена — щадящие варианты`,
        why:
          `Замена по типу движения; не медицинская рекомендация. Раздражающие движения: ${substitution.avoid.join('; ')}. ` +
          `Щадящие варианты для ручной замены: ${altNames.join(', ') || 'подберите вариант под доступное оборудование'}.${profileNote} ` +
          'В план автоматически не отправляется — замените движение вручную.',
        evidence: buildSubstituteEvidence(selected, profile),
      });
    }

    jointResults.push({ joint, latestPain, trigger: true, items });
  }

  // 4) Общий делод, если активных суставов несколько и делода ещё нет.
  const active = jointResults.filter((r) => r.trigger);
  const flat = jointResults.flatMap((r) => r.items);
  const hasDeload = flat.some((item) => item.kind === 'deload');
  const nonRedItems: PainResponseItem[] = [];
  if (active.length >= 2 && !hasDeload) {
    const sortedActive = [...active].sort((a, b) => b.latestPain - a.latestPain || a.joint.localeCompare(b.joint));
    const worst = sortedActive[0];
    nonRedItems.push({
      id: 'deload:multiple',
      joint: worst.joint,
      kind: 'deload',
      severity: 'warn',
      title: 'Боль в нескольких суставах: разгрузочная неделя (делод)',
      why:
        `Одновременно болят ${active.length} сустава: ` +
        `${sortedActive.map((r) => `${jointLabel(r.joint)} ${r.latestPain}/10`).join(', ')}. ` +
        `Общая разгрузка плана: объём ×${PAIN_RESPONSE_THRESHOLDS.volumeMultDeload}, ` +
        `RIR +${PAIN_RESPONSE_THRESHOLDS.rirShiftDeload} (как делод-профиль DeloadSchedulerTab). ` +
        'Это не лечение и не диагноз; при сохранении боли обратитесь к врачу.',
      evidence: sortedActive.map((r) => `${jointLabel(r.joint)}: боль ${r.latestPain}/10`),
      actions: [
        priAction(
          `Делод (несколько суставов): объём ×${PAIN_RESPONSE_THRESHOLDS.volumeMultDeload}, RIR +${PAIN_RESPONSE_THRESHOLDS.rirShiftDeload}`,
          PAIN_RESPONSE_THRESHOLDS.volumeMultDeload,
          PAIN_RESPONSE_THRESHOLDS.rirShiftDeload,
        ),
      ],
    });
  }

  // 5) Порядок: красные флаги — всегда первыми; остальные по важности (danger → warn → info),
  // внутри важности — стабильный порядок (общий делод → суставы по алфавиту).
  const orderedNonRed = [...nonRedItems, ...flat]
    .map((item, index) => ({ item, index }))
    .sort((a, b) => SEVERITY_RANK[a.item.severity] - SEVERITY_RANK[b.item.severity] || a.index - b.index)
    .map(({ item }) => item);

  redFlags.sort((a, b) => Number(b.urgent) - Number(a.urgent));

  return {
    today,
    hasEntries: byJoint.size > 0,
    flags: { redFlags },
    items: [...redFlagItems, ...orderedNonRed],
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Applied queue + undo (guarded localStorage)
// ═══════════════════════════════════════════════════════════════════════════

const PAIN_RESPONSE_KINDS: readonly PainResponseKind[] = ['regress', 'substitute', 'deload', 'phase_change'];
const ALLOWED_PLANNER_KEYS: ReadonlySet<string> = new Set<string>(PAIN_RESPONSE_PLANNER_KEYS);

function isPainResponseKind(value: unknown): value is PainResponseKind {
  return typeof value === 'string' && (PAIN_RESPONSE_KINDS as readonly string[]).includes(value);
}

function sanitizeSnapshot(raw: unknown): PainResponseUndoSnapshot {
  const keys: Record<string, string | null> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { keys };
  const src = (raw as { keys?: unknown }).keys;
  if (!src || typeof src !== 'object' || Array.isArray(src)) return { keys };
  for (const [key, value] of Object.entries(src as Record<string, unknown>)) {
    // Восстанавливать можно ТОЛЬКО известные ключи планировщика — чужие отбрасываем.
    if (!ALLOWED_PLANNER_KEYS.has(key)) continue;
    if (value === null) {
      keys[key] = null;
      continue;
    }
    // Слишком большой снимок не обрезаем (обрезка сломала бы JSON при откате) — ключ пропускаем.
    if (typeof value === 'string' && value.length <= MAX_SNAPSHOT_VALUE_LENGTH) keys[key] = value;
  }
  return { keys };
}

function sanitizeApplied(raw: unknown): PainResponseApplied | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Partial<PainResponseApplied>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  const itemId = typeof r.itemId === 'string' ? r.itemId.trim() : '';
  const joint = typeof r.joint === 'string' ? r.joint.trim() : '';
  const appliedAt = typeof r.appliedAt === 'string' ? r.appliedAt.trim() : '';
  if (!id || !itemId || !joint || !appliedAt) return null;
  if (!isPainResponseKind(r.kind)) return null;
  return {
    id: id.slice(0, 120),
    itemId: itemId.slice(0, 160),
    joint: joint.slice(0, 60),
    kind: r.kind,
    appliedAt: appliedAt.slice(0, 64),
    undo: sanitizeSnapshot(r.undo),
  };
}

/**
 * Записать применённые ответы с проверкой обратным чтением: `storageSet` глотает
 * quota/private-mode, поэтому «успехом» считаем только точное совпадение `getItem`.
 */
function persistApplied(applied: PainResponseApplied[]): boolean {
  const payload = JSON.stringify({ version: PAIN_RESPONSE_VERSION, applied: applied.slice(-MAX_APPLIED) });
  storageSet(PAIN_RESPONSE_KEY, payload);
  return storageGet(PAIN_RESPONSE_KEY) === payload;
}

/** Прочитать хранилище применённых ответов (битые записи отбрасываются, чужие ключи снимка — тоже). */
export function loadPainResponseStore(): PainResponseStore {
  const raw = storageGet(PAIN_RESPONSE_KEY);
  if (!raw) return { version: PAIN_RESPONSE_VERSION, applied: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { version: PAIN_RESPONSE_VERSION, applied: [] };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { version: PAIN_RESPONSE_VERSION, applied: [] };
  }
  const listRaw = (parsed as { applied?: unknown }).applied;
  if (!Array.isArray(listRaw)) return { version: PAIN_RESPONSE_VERSION, applied: [] };
  const applied: PainResponseApplied[] = [];
  for (const item of listRaw) {
    const clean = sanitizeApplied(item);
    if (clean) applied.push(clean);
  }
  return { version: PAIN_RESPONSE_VERSION, applied: applied.slice(-MAX_APPLIED) };
}

export function listAppliedPainResponses(): PainResponseApplied[] {
  return loadPainResponseStore().applied;
}

/**
 * Локальная дата (YYYY-MM-DD) момента применения — для отличения «применено сегодня»
 * от истории прошлых дней. Невалидный `appliedAt` → null.
 */
export function painResponseAppliedLocalDate(appliedAt: string): string | null {
  if (typeof appliedAt !== 'string' || !appliedAt.trim()) return null;
  const date = new Date(appliedAt);
  if (Number.isNaN(date.getTime())) return null;
  return localIsoDate(date);
}

/**
 * Снимок сырых значений ключей планировщика ДО `applyToPlanner` (для отката).
 * Снимается только `he_planner_apply` (см. `PAIN_RESPONSE_PLANNER_KEYS`).
 */
export function capturePlannerSnapshot(): PainResponseUndoSnapshot {
  const keys: Record<string, string | null> = {};
  for (const key of PAIN_RESPONSE_PLANNER_KEYS) keys[key] = storageGet(key);
  return { keys };
}

/**
 * Записать применение item'а в `he_pain_response_v1` и вернуть запись.
 * Снимок `opts.snapshot` (см. `capturePlannerSnapshot`) сохраняется для `undo`.
 */
export interface ApplyPainResponseOptions {
  snapshot?: PainResponseUndoSnapshot | null;
  /** Момент применения (ISO-строка); по умолчанию — `new Date().toISOString()`. */
  appliedAt?: string;
}

let applySeq = 0;

export function applyPainResponse(
  item: Pick<PainResponseItem, 'id' | 'joint' | 'kind'>,
  opts: ApplyPainResponseOptions = {},
): PainResponseApplied | null {
  if (!item || typeof item !== 'object') return null;
  const itemId = typeof item.id === 'string' ? item.id.trim() : '';
  const joint = typeof item.joint === 'string' ? item.joint.trim() : '';
  if (!itemId || !joint || !isPainResponseKind(item.kind)) return null;
  const store = loadPainResponseStore();
  const appliedAtRaw = typeof opts.appliedAt === 'string' ? opts.appliedAt.trim() : '';
  const appliedAt = appliedAtRaw ? appliedAtRaw.slice(0, 64) : new Date().toISOString();
  const record: PainResponseApplied = {
    id: `pr_${Date.now().toString(36)}_${++applySeq}_${store.applied.length + 1}`,
    itemId: itemId.slice(0, 160),
    joint: joint.slice(0, 60),
    kind: item.kind,
    appliedAt,
    undo: sanitizeSnapshot(opts.snapshot),
  };
  // Запись подтверждаем обратным чтением: при quota/private-mode → null (не «успех»).
  if (!persistApplied([...store.applied, record])) return null;
  return record;
}

/** Что произошло со снимком плана при отмене. */
export type PainResponseRestoreOutcome = 'restored' | 'empty' | 'failed' | 'none';

export interface PainResponseUndoResult {
  ok: boolean;
  removed: PainResponseApplied | null;
  remaining: PainResponseApplied[];
  /**
   * `restored` — снимок `he_planner_apply` записан обратно и подтверждён;
   * `empty` — в снимке нечего восстанавливать (запись просто снята);
   * `failed` — восстановить снимок не удалось, запись оставлена для повтора;
   * `none` — записи применения не было.
   */
  restore: PainResponseRestoreOutcome;
}

/**
 * Отменить последнее применение по `id` записи или по `itemId`.
 *
 * Порядок важен (P3-7): СНАЧАЛА восстанавливается снимок плана (`he_planner_apply`) и
 * рассылается событие моста, и только при успехе снимается запись из `he_pain_response_v1`.
 * Если восстановить снимок не удалось — запись остаётся, пользователь может повторить отмену.
 * `he_user_programs`/`he_pl_runtime` не снимаются и не перезаписываются: откат не затирает
 * более поздние правки пользователя.
 */
export function undoPainResponse(idOrItemId: string): PainResponseUndoResult {
  const key = typeof idOrItemId === 'string' ? idOrItemId.trim() : '';
  const store = loadPainResponseStore();
  if (!key) return { ok: false, removed: null, remaining: store.applied, restore: 'none' };
  let idx = -1;
  for (let i = store.applied.length - 1; i >= 0; i--) {
    const rec = store.applied[i];
    if (rec.id === key || rec.itemId === key) {
      idx = i;
      break;
    }
  }
  if (idx < 0) return { ok: false, removed: null, remaining: store.applied, restore: 'none' };
  const target = store.applied[idx];
  const hasSnapshot = !!target.undo && Object.keys(target.undo.keys).length > 0;
  let restore: PainResponseRestoreOutcome = 'empty';
  if (hasSnapshot) {
    if (!restorePlannerSnapshot(target.undo)) {
      return { ok: false, removed: null, remaining: store.applied, restore: 'failed' };
    }
    restore = 'restored';
  }
  const remaining = store.applied.filter((_, i) => i !== idx);
  if (!persistApplied(remaining)) {
    return { ok: false, removed: null, remaining: loadPainResponseStore().applied, restore };
  }
  return { ok: true, removed: target, remaining, restore };
}

/** Разобрать восстановленный `he_planner_apply` в payload для события `planner-apply`. */
function parseRestoredPlannerApply(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Записать снимок обратно в localStorage: `null` — удалить ключ, строка — восстановить.
 * Единственный допустимый ключ — `he_planner_apply` (см. `PAIN_RESPONSE_PLANNER_KEYS`);
 * чужие ключи игнорируются (`sanitizeSnapshot`), поэтому `he_user_programs`/`he_pl_runtime`
 * не трогаются. После успешной записи шлёт то же событие `planner-apply`, что и
 * `applyToPlanner` (подписчики `subscribePlannerApply` перечитывают состояние).
 * Возвращает true, если все ключи снимка совпали с хранилищем после записи.
 */
export function restorePlannerSnapshot(snapshot: PainResponseUndoSnapshot | null | undefined): boolean {
  const clean = sanitizeSnapshot(snapshot);
  const entries = Object.entries(clean.keys);
  if (entries.length === 0) return false;
  if (typeof localStorage === 'undefined') return false;
  for (const [key, value] of entries) {
    if (value === null) storageRemove(key);
    else storageSet(key, value);
  }
  for (const [key, value] of entries) {
    if (storageGet(key) !== value) return false;
  }
  // Миррорим событие planner-bridge (applyToPlanner: CustomEvent('planner-apply', { detail })).
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      const detail = parseRestoredPlannerApply(clean.keys.he_planner_apply ?? null);
      window.dispatchEvent(new CustomEvent('planner-apply', { detail }));
    }
  } catch {
    /* среда без window/CustomEvent (SSR) — событие не нужно */
  }
  return true;
}
