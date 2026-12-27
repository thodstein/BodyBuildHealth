/**
 * arm-pain-feedback.engine.ts — P1-2: замкнутый контур боли локтя/кисти/плеча ARM.
 *
 * Сводит недельные чек-ины, 24/48ч монитор боли и live-боль сессии в одно
 * решение: наблюдать / снизить объём / стоп-нагрузка и к врачу. Это НЕ диагноз
 * и НЕ лечение: пороги — практика/эвристика проекта и модель Silbernagel PMM,
 * внешние наблюдения — exploratory/Level 4 (Melkonyan 2026, Öğümsöğütlü 2026).
 *
 * Персистентность решений — как у чек-инов: только при явном согласии ARM
 * (`armConsentGranted`), ключ `he_arm_pain_decisions_v1`, кап 20.
 */
import { isIsoDate } from '../../core/local-date';
import { armConsentGranted } from './arm-consent';
import { armPainMonitor, type ArmPainMonitorInput, type ArmPainMonitorResult } from './arm-pain-monitor.engine';
import {
  armCheckinTrend,
  type ArmPainRedFlagId,
  type ArmPainRegion,
  type ArmPainTiming,
} from './arm-weekly-checkin.engine';
import type { ArmWeeklyCheckin } from './arm-types';

export type { ArmPainRedFlagId, ArmPainRegion, ArmPainTiming } from './arm-weekly-checkin.engine';

export interface ArmPainCheckin extends ArmWeeklyCheckin {
  painTiming?: ArmPainTiming;
  painRegion?: ArmPainRegion;
  redFlags?: ArmPainRedFlagId[];
}

export interface ArmPainRedFlag {
  id: ArmPainRedFlagId;
  labelRu: string;
  labelEn: string;
  actionRu: string;
  actionEn: string;
}

const RED_FLAG_ACTION_RU = 'Стоп-нагрузка и к врачу';
const RED_FLAG_ACTION_EN = 'Stop loading and see a doctor';

export const ARM_PAIN_RED_FLAGS: ArmPainRedFlag[] = [
  {
    id: 'night_pain',
    labelRu: 'Ночная боль',
    labelEn: 'Night pain',
    actionRu: RED_FLAG_ACTION_RU,
    actionEn: RED_FLAG_ACTION_EN,
  },
  {
    id: 'sharp_pain',
    labelRu: 'Резкая боль',
    labelEn: 'Sharp pain',
    actionRu: RED_FLAG_ACTION_RU,
    actionEn: RED_FLAG_ACTION_EN,
  },
  {
    id: 'numbness',
    labelRu: 'Онемение',
    labelEn: 'Numbness',
    actionRu: RED_FLAG_ACTION_RU,
    actionEn: RED_FLAG_ACTION_EN,
  },
  {
    id: 'weakness',
    labelRu: 'Слабость в кисти',
    labelEn: 'Hand weakness',
    actionRu: RED_FLAG_ACTION_RU,
    actionEn: RED_FLAG_ACTION_EN,
  },
  {
    id: 'swelling',
    labelRu: 'Отёк',
    labelEn: 'Swelling',
    actionRu: RED_FLAG_ACTION_RU,
    actionEn: RED_FLAG_ACTION_EN,
  },
  {
    id: 'locking',
    labelRu: 'Блокировка / щелчки',
    labelEn: 'Locking / catching',
    actionRu: RED_FLAG_ACTION_RU,
    actionEn: RED_FLAG_ACTION_EN,
  },
  {
    id: 'fever',
    labelRu: 'Лихорадка',
    labelEn: 'Fever',
    actionRu: RED_FLAG_ACTION_RU,
    actionEn: RED_FLAG_ACTION_EN,
  },
];

export interface ArmPainClosedLoopSource {
  id: string;
  citation: string;
  /** EN-эквивалент citation, если RU-строка не читается в EN (опционально). */
  citationEn?: string;
  note: string;
  noteEn: string;
}

export const ARM_PAIN_CLOSED_LOOP_SOURCES: ArmPainClosedLoopSource[] = [
  {
    id: 'melkonyan_2026',
    citation: 'Melkonyan 2026, PMID 42741895, doi:10.23736/S0022-4707.26.18112-2',
    note: '46 соревнующихся (armwrestling): локоть 54.3%, плечо 23.9%, кисть 13.0%; hook–локоть OR 2.5 (95% CI 1.1–5.8), exploratory, опрос без клинической верификации — не диагноз.',
    noteEn:
      '46 competitive armwrestlers (armwrestling): elbow 54.3%, shoulder 23.9%, hand 13.0%; hook–elbow OR 2.5 (95% CI 1.1–5.8), exploratory, survey without clinical verification — not a diagnosis.',
  },
  {
    id: 'ogumsogutlu_2026',
    citation: 'Öğümsöğütlü 2026, PMID 42204597',
    note: '74 травмы vs 74 контроля; защитная зона/ось — видеоанализ, Level 4 (наблюдательное, не причинность).',
    noteEn:
      '74 injuries vs 74 controls; protective zone/axis — video analysis, Level 4 (observational, not causation).',
  },
  {
    id: 'silbernagel_pmm',
    citation: 'Silbernagel pain-monitoring model — PMC9528703; AJSM 2007; JOSPT 2015',
    note: 'Правило ≤5/10 во время и <5 на следующее утро; ночная/резкая боль — стоп-нагрузка (как в arm-pain-monitor).',
    noteEn: 'Rule ≤5/10 during and <5 the next morning; night/sharp pain — stop loading (as in arm-pain-monitor).',
  },
  {
    id: 'two_week_practice',
    citation: 'Практика/эвристика проекта (не РКИ)',
    citationEn: 'Project practice/heuristic (not an RCT)',
    note: 'Порог «2 недели ≥4/10» — практика/эвристика проекта, не РКИ.',
    noteEn: 'The “2 weeks ≥4/10” threshold is project practice/heuristic, not an RCT.',
  },
];

export const ARM_PAIN_CLOSED_LOOP_DISCLAIMER =
  'Это не диагноз и не лечение: при стойкой боли 2–3 недели или красных флагах остановите нагрузку и обратитесь к врачу.';

export type ArmPainFeedbackAction = 'reduce_volume' | 'swap_exercise' | 'stop_and_doctor' | 'none';

export type ArmPainFeedbackDecisionOptionId = 'reduce_volume' | 'swap_exercise' | 'decline';

export interface ArmPainFeedbackOption {
  id: ArmPainFeedbackDecisionOptionId;
  labelRu: string;
  labelEn: string;
  deltaSets?: number;
}

export interface ArmPainFeedbackEvaluation {
  required: boolean;
  action: ArmPainFeedbackAction;
  severity: 'none' | 'caution' | 'warn' | 'stop';
  weeksHighPain: number;
  painAvgLast2: number | null;
  redFlags: ArmPainRedFlagId[];
  titleRu: string;
  titleEn: string;
  bodyRu: string;
  bodyEn: string;
  whyLinesRu: string[];
  whyLinesEn: string[];
  sources: string[];
  options: ArmPainFeedbackOption[];
}

const MELKONYAN_WHY_RU =
  'Melkonyan 2026 (PMID 42741895): наблюдение, hook и боль локтя OR 2.5 (95% CI 1.1–5.8), exploratory — не диагноз и не причинность.';
const MELKONYAN_WHY_EN =
  'Melkonyan 2026 (PMID 42741895): observational, hook and elbow pain OR 2.5 (95% CI 1.1–5.8), exploratory — not a diagnosis or causation.';
const OGUM_WHY_RU =
  'Öğümsöğütlü 2026 (PMID 42204597): 74 травмы vs 74 контроля, защитная зона/ось — видеоанализ, Level 4.';
const OGUM_WHY_EN =
  'Öğümsöğütlü 2026 (PMID 42204597): 74 injuries vs 74 controls, protective zone/axis — video analysis, Level 4.';
const THRESHOLD_WHY_RU = 'Порог «2 недели ≥4/10» — практика/эвристика проекта, не РКИ.';
const THRESHOLD_WHY_EN = 'The “2 weeks ≥4/10” threshold is project practice/heuristic, not an RCT.';

function redFlagById(id: ArmPainRedFlagId): ArmPainRedFlag | undefined {
  return ARM_PAIN_RED_FLAGS.find((f) => f.id === id);
}

function redFlagLabel(id: ArmPainRedFlagId, locale: 'ru' | 'en'): string {
  const hit = redFlagById(id);
  if (!hit) return id;
  return locale === 'en' ? hit.labelEn : hit.labelRu;
}

function sanitizeRedFlags(value: unknown): ArmPainRedFlagId[] {
  if (!Array.isArray(value)) return [];
  const out: ArmPainRedFlagId[] = [];
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim() as ArmPainRedFlagId;
    if (!redFlagById(id)) continue;
    if (out.includes(id)) continue;
    if (out.length >= ARM_PAIN_RED_FLAGS.length) break;
    out.push(id);
  }
  return out;
}

function isValidCheckin(v: unknown): v is ArmPainCheckin {
  if (!v || typeof v !== 'object') return false;
  const r = v as any;
  return (
    typeof r.id === 'string' &&
    r.id.length > 0 &&
    Number.isInteger(Number(r.week)) &&
    Number(r.week) >= 1 &&
    typeof r.dateIso === 'string' &&
    isIsoDate(r.dateIso)
  );
}

function painValue(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  if (typeof raw !== 'number' && typeof raw !== 'string') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 10) return null;
  return Math.round(n * 10) / 10;
}

function livePainValue(raw: unknown): number {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === 'string' && raw.trim() === '') return 0;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function fmt(n: number): string {
  return String(Math.round(n * 10) / 10);
}

/**
 * Замкнутый контур боли: чек-ины (2 разные недели ≥4/10), 24/48ч монитор
 * (stop/deload/caution) и live-боль сессии (≥7 — стоп, 4–6 — наблюдение).
 * Детерминированно; никаких медицинских назначений — только сигнал/разгрузка/врач.
 */
export function evaluateArmPainClosedLoop(
  checkins?: readonly ArmPainCheckin[] | null,
  opts?: {
    daily?: ArmPainMonitorInput | null;
    livePain?: { maxElbow?: number; maxWrist?: number } | null;
  },
): ArmPainFeedbackEvaluation {
  const valid = (Array.isArray(checkins) ? checkins : [])
    .filter(isValidCheckin)
    .slice()
    .sort((a, b) => {
      const da = String(a.dateIso);
      const db = String(b.dateIso);
      if (da !== db) return da < db ? -1 : 1;
      return Number(a.week) - Number(b.week);
    });
  const trend = armCheckinTrend(valid);
  const painEntries = valid.filter((c) => painValue(c.elbowPain010) != null).slice(-2);
  const highWeeks = new Set(
    painEntries.filter((c) => (painValue(c.elbowPain010) ?? 0) >= 4).map((c) => Number(c.week)),
  );
  const weeksHighPain = highWeeks.size;
  const painAvgLast2 = trend.painAvgLast2;

  const dailyInput = opts?.daily ?? null;
  const dailyResult: ArmPainMonitorResult | null = dailyInput ? armPainMonitor(dailyInput) : null;
  const dailyVerdict = dailyResult?.verdict ?? 'no_data';
  const dailyFlagIds: ArmPainRedFlagId[] = [];
  if (dailyVerdict === 'stop') {
    if (dailyInput?.nightPain === true) dailyFlagIds.push('night_pain');
    if (dailyInput?.sharp === true) dailyFlagIds.push('sharp_pain');
  }

  const checkinFlags: ArmPainRedFlagId[] = [];
  for (const c of valid.slice(-2)) {
    for (const id of sanitizeRedFlags(c.redFlags)) {
      if (!checkinFlags.includes(id)) checkinFlags.push(id);
    }
  }

  const liveElbow = livePainValue(opts?.livePain?.maxElbow);
  const liveWrist = livePainValue(opts?.livePain?.maxWrist);
  const liveMax = Math.max(liveElbow, liveWrist);
  const liveStop = liveMax >= 7;
  const liveCaution = liveMax >= 4 && liveMax < 7;

  const redFlags: ArmPainRedFlagId[] = [];
  const pushFlag = (id: ArmPainRedFlagId) => {
    if (!redFlags.includes(id)) redFlags.push(id);
  };
  checkinFlags.forEach(pushFlag);
  dailyFlagIds.forEach(pushFlag);
  if (liveStop) pushFlag('sharp_pain');

  const stop = checkinFlags.length > 0 || dailyVerdict === 'stop' || liveStop;
  const warn = !stop && (trend.painWarn || dailyVerdict === 'deload');
  const caution = !stop && !warn && (weeksHighPain === 1 || dailyVerdict === 'caution' || liveCaution);

  let severity: ArmPainFeedbackEvaluation['severity'];
  let action: ArmPainFeedbackAction;
  let required = false;
  if (stop) {
    severity = 'stop';
    action = 'stop_and_doctor';
    required = true;
  } else if (warn) {
    severity = 'warn';
    action = 'reduce_volume';
    required = true;
  } else if (caution) {
    severity = 'caution';
    action = 'none';
  } else {
    severity = 'none';
    action = 'none';
  }

  const whyLinesRu: string[] = [];
  const whyLinesEn: string[] = [];

  if (stop) {
    if (checkinFlags.length) {
      whyLinesRu.push(
        `Красные флаги в последних чек-инах: ${checkinFlags
          .map((id) => redFlagLabel(id, 'ru'))
          .join(', ')} — стоп-нагрузка и к врачу; это не диагноз.`,
      );
      whyLinesEn.push(
        `Red flags in recent check-ins: ${checkinFlags
          .map((id) => redFlagLabel(id, 'en'))
          .join(', ')} — stop loading and see a doctor; this is not a diagnosis.`,
      );
    }
    if (dailyVerdict === 'stop') {
      const dailyRu = dailyFlagIds.length
        ? dailyFlagIds.map((id) => redFlagLabel(id, 'ru')).join(', ')
        : 'ночная/резкая боль';
      const dailyEn = dailyFlagIds.length
        ? dailyFlagIds.map((id) => redFlagLabel(id, 'en')).join(', ')
        : 'night/sharp pain';
      whyLinesRu.push(
        `24/48ч мониторинг (Silbernagel, PMC9528703): стоп-нагрузка — ${dailyRu}; к врачу, это не диагноз.`,
      );
      whyLinesEn.push(
        `24/48h monitor (Silbernagel, PMC9528703): stop loading — ${dailyEn}; see a doctor, not a diagnosis.`,
      );
    }
    if (liveStop) {
      whyLinesRu.push(`Боль в сессии ${fmt(liveMax)}/10 ≥7 — красный флаг, стоп-нагрузка и к врачу; это не диагноз.`);
      whyLinesEn.push(
        `Session pain ${fmt(liveMax)}/10 ≥7 — red flag, stop loading and see a doctor; this is not a diagnosis.`,
      );
    }
  } else if (warn) {
    if (trend.painWarn) {
      whyLinesRu.push(
        `Боль локтя ≥4/10 две разные недели (среднее за 2 недели: ${
          painAvgLast2 != null ? fmt(painAvgLast2) : '—'
        }/10) — сигнал разгрузки.`,
      );
      whyLinesEn.push(
        `Elbow pain ≥4/10 in two distinct weeks (2-week average: ${
          painAvgLast2 != null ? fmt(painAvgLast2) : '—'
        }/10) — deload signal.`,
      );
    }
    if (dailyVerdict === 'deload') {
      whyLinesRu.push(
        '24/48ч мониторинг (Silbernagel, PMC9528703): вердикт «разгрузка» — снизить объём; это не диагноз.',
      );
      whyLinesEn.push(
        '24/48h monitor (Silbernagel, PMC9528703): deload verdict — reduce volume; this is not a diagnosis.',
      );
    }
  } else {
    if (weeksHighPain === 1) {
      whyLinesRu.push(
        `Одна неделя с болью локтя ≥4/10${
          painAvgLast2 != null ? ` (среднее: ${fmt(painAvgLast2)}/10)` : ''
        } — для сигнала разгрузки нужна вторая неделя.`,
      );
      whyLinesEn.push(
        `One week with elbow pain ≥4/10${
          painAvgLast2 != null ? ` (average: ${fmt(painAvgLast2)}/10)` : ''
        } — a second week is needed for a deload signal.`,
      );
    }
    if (dailyVerdict === 'caution') {
      whyLinesRu.push(
        '24/48ч мониторинг (Silbernagel, PMC9528703): «осторожно» — удержать нагрузку и перепроверить; это не диагноз.',
      );
      whyLinesEn.push(
        '24/48h monitor (Silbernagel, PMC9528703): caution — hold load and re-check; this is not a diagnosis.',
      );
    }
    if (liveCaution) {
      whyLinesRu.push(`Боль в сессии ${fmt(liveMax)}/10 — зона наблюдения (красный флаг ≥7); это не диагноз.`);
      whyLinesEn.push(`Session pain ${fmt(liveMax)}/10 — watch zone (red flag ≥7); this is not a diagnosis.`);
    }
    if (!whyLinesRu.length) {
      if (painAvgLast2 != null) {
        whyLinesRu.push(
          `Боль локтя ниже порога разгрузки (среднее за 2 недели: ${fmt(painAvgLast2)}/10) — сигнала нет; это не диагноз.`,
        );
        whyLinesEn.push(
          `Elbow pain below the deload threshold (2-week average: ${fmt(painAvgLast2)}/10) — no signal; this is not a diagnosis.`,
        );
      } else {
        whyLinesRu.push('Данных боли недостаточно — правило разгрузки не применено; это не диагноз.');
        whyLinesEn.push('Not enough pain data — deload rule not applied; this is not a diagnosis.');
      }
    }
  }

  whyLinesRu.push(MELKONYAN_WHY_RU, OGUM_WHY_RU, THRESHOLD_WHY_RU);
  whyLinesEn.push(MELKONYAN_WHY_EN, OGUM_WHY_EN, THRESHOLD_WHY_EN);

  let titleRu: string;
  let titleEn: string;
  let bodyRu: string;
  let bodyEn: string;
  let options: ArmPainFeedbackOption[];
  if (severity === 'stop') {
    titleRu = 'Стоп, к врачу';
    titleEn = 'Stop, see a doctor';
    bodyRu = 'Стоп-нагрузка: уберите провоцирующее движение и обратитесь к врачу; это не диагноз.';
    bodyEn = 'Stop loading: remove the provoking movement and see a doctor; this is not a diagnosis.';
    options = [{ id: 'decline', labelRu: 'Понятно, к врачу', labelEn: 'Understood, see a doctor' }];
  } else if (severity === 'warn') {
    titleRu = 'Боль локтя: сигнал разгрузки';
    titleEn = 'Elbow pain: deload signal';
    bodyRu = 'Сигнал разгрузки: снизьте объём на 1 сет или замените упражнение; это не диагноз.';
    bodyEn = 'Deload signal: reduce volume by 1 set or swap the exercise; this is not a diagnosis.';
    options = [
      { id: 'reduce_volume', labelRu: 'Снизить объём (−1 сет)', labelEn: 'Reduce volume (−1 set)', deltaSets: -1 },
      { id: 'swap_exercise', labelRu: 'Заменить упражнение', labelEn: 'Swap exercise' },
      { id: 'decline', labelRu: 'Отклонить', labelEn: 'Decline' },
    ];
  } else if (severity === 'caution') {
    titleRu = 'Боль локтя: наблюдение';
    titleEn = 'Elbow pain: watch';
    bodyRu = 'Пока наблюдение, а не сигнал разгрузки: не повышайте нагрузку и следите за болью; это не диагноз.';
    bodyEn =
      'Watch and monitor for now — not yet a deload signal: do not increase load and keep tracking pain; this is not a diagnosis.';
    options = [];
  } else {
    titleRu = 'Боль локтя: сигнала нет';
    titleEn = 'Elbow pain: no signal';
    bodyRu = 'Правило разгрузки по боли локтя не сработало — данных мало или боль ниже порога; это не диагноз.';
    bodyEn =
      'The elbow-pain deload rule has not triggered — little data or pain below threshold; this is not a diagnosis.';
    options = [];
  }

  return {
    required,
    action,
    severity,
    weeksHighPain,
    painAvgLast2,
    redFlags,
    titleRu,
    titleEn,
    bodyRu,
    bodyEn,
    whyLinesRu,
    whyLinesEn,
    sources: ARM_PAIN_CLOSED_LOOP_SOURCES.map((s) => s.citation),
    options,
  };
}

/* ── Решения замкнутого контура (consent-gated, localStorage) ─────────────── */

export const ARM_PAIN_DECISION_KEY = 'he_arm_pain_decisions_v1';
export const ARM_PAIN_DECISION_CAP = 20;

export interface ArmPainDecision {
  id: string;
  week: number;
  dateIso: string;
  action: ArmPainFeedbackDecisionOptionId;
  painAvgLast2: number | null;
  redFlags: ArmPainRedFlagId[];
  note?: string;
}

const DECISION_ACTIONS: readonly ArmPainFeedbackDecisionOptionId[] = ['reduce_volume', 'swap_exercise', 'decline'];

function sortDecisionsNewestFirst(a: ArmPainDecision, b: ArmPainDecision): number {
  const da = String(a?.dateIso || '');
  const db = String(b?.dateIso || '');
  if (da !== db) return da < db ? 1 : -1;
  const wa = Number(a?.week) || 0;
  const wb = Number(b?.week) || 0;
  if (wa !== wb) return wb - wa;
  return String(a?.id || '').localeCompare(String(b?.id || ''));
}

function cleanDecision(raw: any): ArmPainDecision | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;
  const week = Number(raw.week);
  if (!Number.isInteger(week) || week < 1) return null;
  if (typeof raw.dateIso !== 'string' || !isIsoDate(raw.dateIso)) return null;
  if (typeof raw.action !== 'string' || !(DECISION_ACTIONS as readonly string[]).includes(raw.action)) return null;
  let painAvgLast2: number | null = null;
  if (raw.painAvgLast2 !== null && raw.painAvgLast2 !== undefined && raw.painAvgLast2 !== '') {
    const n = Number(raw.painAvgLast2);
    if (Number.isFinite(n)) painAvgLast2 = Math.max(0, Math.min(10, Math.round(n * 10) / 10));
  }
  return {
    id: id.slice(0, 120),
    week,
    dateIso: raw.dateIso,
    action: raw.action as ArmPainFeedbackDecisionOptionId,
    painAvgLast2,
    redFlags: sanitizeRedFlags(raw.redFlags),
    ...(typeof raw.note === 'string' && raw.note.trim() ? { note: raw.note.trim().slice(0, 300) } : {}),
  };
}

function loadArmPainDecisionsRaw(): ArmPainDecision[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(ARM_PAIN_DECISION_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    return arr
      .map(cleanDecision)
      .filter((x): x is ArmPainDecision => !!x)
      .sort(sortDecisionsNewestFirst)
      .slice(0, ARM_PAIN_DECISION_CAP);
  } catch {
    return [];
  }
}

export function loadArmPainDecisions(): ArmPainDecision[] {
  if (!armConsentGranted()) return [];
  return loadArmPainDecisionsRaw();
}

/**
 * Upsert по id/неделе (решение недели заменяет старое), кап 20, новейшие первыми.
 * [] = не сохранено (нет согласия, невалидная запись или сбой Storage).
 */
export function saveArmPainDecision(decision: ArmPainDecision): ArmPainDecision[] {
  if (!armConsentGranted()) return [];
  try {
    if (typeof localStorage === 'undefined') return [];
  } catch {
    return [];
  }
  const clean = cleanDecision(decision);
  if (!clean) return [];
  const next = [
    clean,
    ...loadArmPainDecisions().filter((d) => d.id !== clean.id && Number(d.week) !== Number(clean.week)),
  ]
    .sort(sortDecisionsNewestFirst)
    .slice(0, ARM_PAIN_DECISION_CAP);
  try {
    localStorage.setItem(ARM_PAIN_DECISION_KEY, JSON.stringify(next));
  } catch {
    return [];
  }
  return next;
}

export function clearArmPainDecisions(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ARM_PAIN_DECISION_KEY);
  } catch {
    /* noop */
  }
}

export function latestArmPainDecision(
  decisions: readonly ArmPainDecision[] | null | undefined,
  week?: number,
): ArmPainDecision | null {
  if (!Array.isArray(decisions) || !decisions.length) return null;
  const list = decisions.filter((d): d is ArmPainDecision => !!d && typeof d === 'object');
  const hasWeek = week != null && Number.isFinite(Number(week));
  const weekNum = hasWeek ? Math.max(1, Math.round(Number(week))) : null;
  const filtered = weekNum != null ? list.filter((d) => Number(d.week) === weekNum) : list;
  if (!filtered.length) return null;
  return filtered.slice().sort(sortDecisionsNewestFirst)[0] ?? null;
}

export function armPainDecisionLabel(action: ArmPainDecision['action'], locale: 'ru' | 'en' = 'ru'): string {
  const en = locale === 'en';
  switch (action) {
    case 'reduce_volume':
      return en ? 'Reduce volume (−1 set)' : 'Снизить объём (−1 сет)';
    case 'swap_exercise':
      return en ? 'Swap exercise' : 'Заменить упражнение';
    case 'decline':
      return en ? 'Declined' : 'Отклонено';
    default:
      return String(action ?? '');
  }
}

/**
 * Предлагать ли решение в эту неделю: только при required=true и если в этой
 * неделе решения ещё нет. Decline/подтверждение стопа подавляют повтор в ту же
 * неделю, но на следующей при сохраняющейся боли предложение возвращается.
 */
export function shouldPromptArmPainDecision(
  evaluation: ArmPainFeedbackEvaluation | null | undefined,
  latest: ArmPainDecision | null | undefined,
  currentWeek?: number,
): boolean {
  if (!evaluation || !evaluation.required) return false;
  if (!latest) return true;
  if (currentWeek != null && Number.isFinite(Number(currentWeek))) {
    const weekNum = Math.max(1, Math.round(Number(currentWeek)));
    return Number(latest.week) !== weekNum;
  }
  return false;
}
