/**
 * health-assistant.engine.ts — X4 «AI-ассистент (опционально)» студии «Здоровье».
 *
 * Два режима:
 *  • локальные детерминированные ответы строго по данным пользователя (без сети,
 *    работают всегда) — `answerHealthQuestion`;
 *  • текстовый отчёт-снимок для опционального AI-коуча (BYOK) — `buildHealthAssistantReport`
 *    и короткая сводка `buildHealthAssistantSummary` (сеть — только по нажатию в AiCoachSheet).
 *
 * Все числа берутся из существующих движков (health-pulse, health-system-status,
 * health-watch, health-actions, prevention-due, labs-panels, health-body-map,
 * health-baselines, health-correlations, health-timeline, health-visit-report,
 * supp-stack-view). Нет данных → «нет данных» / «данных пока нет», нули и догадки
 * не подставляются. Никаких назначений, доз и лечения — только данные и «(не диагноз)».
 *
 * Модуль без React и сети; никогда не бросает: каждый источник обёрнут в safe().
 */
import type { LabPoint, UserProfile } from '../../core/types';
import { ucumInfo } from '../../core/constants';
import { localIsoDate } from '../../core/local-date';
import { getProfile } from '../../core/profile-manager';
import { getUnifiedHealthEntries, type UnifiedHealthEntry } from '../health-diary.engine';
import { getLabDiary } from '../lab-diary.engine';
import { interpretLabs, type LabCompositeResult, type LabInterpretation } from '../lab-analysis.engine';
import { readDiaryEntries } from '../diary-storage';
import { ruCount, RU_DAYS } from '../ru-plural';
import { computeProfileHealthScore, readHealthPulseSync, type HealthPulseSync } from './health-pulse.engine';
import {
  computeSystemStatuses,
  summarizeSystemStatuses,
  HEALTH_SYSTEM_STATUS_LABELS,
  type HealthSystemRow,
} from './health-system-status.engine';
import { buildHealthWatch, type HealthWatchEvent } from './health-watch.engine';
import { buildHealthActions, getDismissedHealthActions, type HealthAction } from './health-actions.engine';
import { buildPreventionPlan, summarizePrevention, type PreventionItem } from './prevention-due.engine';
import { buildLabPanels, type LabPanelStatus } from './labs-panels.engine';
import { resolveHealthAasLens, type HealthAasLensId, type HealthLensPharmaInput } from './health-lens';
import { computeBodyZoneStats, type BodyZoneStat } from './health-body-map.engine';
import { readHealthStack, stackSupplyStatus, type HealthStack, type StackSupplyRow } from './supp-stack-view';
import {
  readHrvBaselineView,
  readSleepBaselineView,
  SLEEP_TARGET_REFERENCE_HOURS,
  type BaselineStatus,
  type HrvBaselineView,
  type SleepBaselineView,
} from './health-baselines.engine';
import {
  CORRELATION_DIRECTION_LABELS,
  CORRELATION_STRENGTH_LABELS,
  computeHealthCorrelations,
  type CorrelationDirection,
  type CorrelationStrength,
  type HealthCorrelationRow,
} from './health-correlations.engine';
import {
  buildHealthPeriodReport,
  collectHealthTimelineInput,
  healthMetricDirectionLabel,
  type HealthInputSeed,
  type HealthPeriodReport,
} from './health-timeline.engine';
import { buildVisitReport, type VisitReport } from './health-visit-report';

export const HEALTH_ASSISTANT_DISCLAIMER =
  'Ассистент отвечает только по вашим локальным данным; это не диагноз и не назначение.';

/** Потолок отчёта: меньше `AI_COACH_MAX_INPUT_CHARS` (6000) из ai-coach.engine. */
export const HEALTH_ASSISTANT_REPORT_MAX_CHARS = 5500;

export interface HealthAssistantQuestion {
  id: string;
  question: string;
  keywords: string[];
}

export const HEALTH_ASSISTANT_QUESTIONS: HealthAssistantQuestion[] = [
  {
    id: 'labs',
    question: 'Что с анализами?',
    keywords: ['анализ', 'кровь', 'лаборатор', 'биохим', 'маркер'],
  },
  {
    id: 'actions',
    question: 'Что делать?',
    keywords: ['что делать', 'действ', 'план', 'сегодня'],
  },
  {
    id: 'prevention',
    question: 'Что по профилактике?',
    keywords: ['профилактик', 'сдать', 'чекап', 'обслед', 'диспансер'],
  },
  {
    id: 'pain',
    question: 'Что с болью?',
    keywords: ['бол', 'тело', 'спина', 'колен', 'плеч', 'зон'],
  },
  {
    id: 'devices',
    question: 'Что с соном и HRV?',
    keywords: ['сон', 'hrv', 'пульс', 'шаг', 'устройств', 'час', 'носим'],
  },
  {
    id: 'supps',
    question: 'Что в моём стеке БАД?',
    keywords: ['бад', 'добавк', 'стек', 'витамин', 'препарат'],
  },
  {
    id: 'score',
    question: 'Какой у меня индекс здоровья?',
    keywords: ['индекс', 'систем', 'здоров', 'линз'],
  },
  {
    id: 'dynamics',
    question: 'Что в динамике?',
    keywords: ['динамик', 'тренд', 'эпизод', 'вес', 'истори', 'что изменилось'],
  },
];

export type HealthAssistantIntent =
  'labs' | 'actions' | 'prevention' | 'pain' | 'devices' | 'supps' | 'score' | 'dynamics' | 'visit' | 'unknown';

export interface HealthAssistantProfileLike {
  settings?: unknown;
}

export interface HealthAssistantInput {
  labs?: LabPoint[] | null;
  labAnalysis?: LabCompositeResult | null;
  profile?: HealthAssistantProfileLike | null;
  now?: Date;
}

export interface HealthAssistantScoreBreakdownItem {
  key: string;
  label: string;
  score: number;
  message: string;
}

export interface HealthAssistantScore {
  overall: number;
  label: string;
  breakdown: HealthAssistantScoreBreakdownItem[];
}

export interface HealthAssistantSystemProblem {
  id: string;
  label: string;
  status: string;
  statusLabel: string;
  detail: string;
}

export interface HealthAssistantSystems {
  ok: number;
  attention: number;
  unknown: number;
  total: number;
  problem: HealthAssistantSystemProblem[];
}

export interface HealthAssistantWatch {
  count: number;
  high: number;
}

export interface HealthAssistantAction {
  title: string;
  priority: number;
}

export type HealthAssistantLabFlag = 'low' | 'high' | 'critical_high';

export interface HealthAssistantLabMarker {
  code: string;
  label: string;
  value: number;
  unit: string;
  flag: HealthAssistantLabFlag;
}

export interface HealthAssistantPanelItem {
  id: string;
  label: string;
  status: LabPanelStatus;
  total: number;
  inRange: number;
  outOfRange: number;
  critical: number;
}

export interface HealthAssistantPanels {
  measured: number;
  total: number;
  totalMarkers: number;
  inRange: number;
  outOfRange: number;
  critical: number;
  items: HealthAssistantPanelItem[];
  outMarkers: HealthAssistantLabMarker[];
}

export interface HealthAssistantPrevention {
  overdue: number;
  now: number;
  soon: number;
  planned: number;
  overdueTitles: string[];
}

export interface HealthAssistantZone {
  id: string;
  label: string;
  avg: number;
  max: number;
  days: number;
}

export interface HealthAssistantPain {
  avg7: number | null;
  topZones7: HealthAssistantZone[];
  topZones30: HealthAssistantZone[];
}

export interface HealthAssistantStack {
  count: number;
  ending: string[];
  overdue: string[];
}

export interface HealthAssistantSleepHrv {
  hrvStatus: BaselineStatus;
  hrvBaseline: number | null;
  hrvLast: number | null;
  hrvDeltaPct: number | null;
  hrvN: number;
  sleepStatus: BaselineStatus;
  sleepAvgHours: number | null;
  sleepDebt: number | null;
  sleepTargetHours: number;
  sleepTargetIsReference: boolean;
  sleepN: number;
}

export interface HealthAssistantLens {
  id: HealthAasLensId;
  label: string;
}

export interface HealthAssistantCorrelationItem {
  id: string;
  label: string;
  r: number;
  n: number;
  lag: number;
  strength: CorrelationStrength;
  direction: CorrelationDirection;
  note: string;
}

export interface HealthAssistantCorrelations {
  top: HealthAssistantCorrelationItem[];
  note: string;
}

export interface HealthAssistantData {
  score?: HealthAssistantScore;
  systems?: HealthAssistantSystems;
  watch?: HealthAssistantWatch;
  actions?: HealthAssistantAction[];
  panels?: HealthAssistantPanels;
  prevention?: HealthAssistantPrevention;
  pain?: HealthAssistantPain;
  stack?: HealthAssistantStack;
  sleepHrv?: HealthAssistantSleepHrv;
  lens?: HealthAssistantLens;
  diaryDays?: number;
  correlations?: HealthAssistantCorrelations;
}

export interface HealthAssistantAnswer {
  intent: HealthAssistantIntent;
  matched: boolean;
  answer: string;
  sources: string[];
}

const UNKNOWN_ANSWER =
  'В ваших данных нет ответа на этот вопрос. Попробуйте: «Что с анализами?», «Что делать?», «Профилактика», «Сон и HRV».';

const NOT_DIAGNOSIS_TAG = '(не диагноз)';

const SCORE_SUBSCALES: Array<{ key: keyof ReturnType<typeof computeProfileHealthScore>['breakdown']; label: string }> =
  [
    { key: 'pharma', label: 'Фарма-риск' },
    { key: 'labs', label: 'Свежесть анализов' },
    { key: 'nutrition', label: 'Питание' },
    { key: 'training', label: 'Тренировки' },
    { key: 'recovery', label: 'Восстановление' },
    { key: 'bodyComp', label: 'Вес и состав' },
  ];

const RU_POSITIONS = ['позиция', 'позиции', 'позиций'] as const;

type IntentId = Exclude<HealthAssistantIntent, 'unknown'>;

const INTENT_KEYWORDS: Array<{ intent: IntentId; keywords: string[] }> = [
  { intent: 'visit', keywords: ['визит', 'врач', 'вопрос', 'документ', 'анализы сдать врачу'] },
  { intent: 'supps', keywords: ['бад', 'добавк', 'стек', 'витамин', 'препарат'] },
  { intent: 'pain', keywords: ['бол', 'тело', 'спина', 'колен', 'плеч', 'зон'] },
  { intent: 'devices', keywords: ['сон', 'hrv', 'пульс', 'шаг', 'устройств', 'час', 'носим'] },
  { intent: 'prevention', keywords: ['профилактик', 'сдать', 'чекап', 'обслед', 'диспансер'] },
  { intent: 'actions', keywords: ['что делать', 'действ', 'план', 'сегодня'] },
  { intent: 'labs', keywords: ['анализ', 'кровь', 'лаборатор', 'биохим', 'маркер'] },
  { intent: 'score', keywords: ['индекс', 'систем', 'здоров', 'линз'] },
  { intent: 'dynamics', keywords: ['динамик', 'тренд', 'эпизод', 'вес', 'истори', 'что изменилось'] },
];

type Rec = Record<string, unknown>;

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

function asRecord(value: unknown): Rec {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : {};
}

function finiteNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function fmtNum(value: number | null | undefined, digits = 1): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const factor = 10 ** Math.max(0, Math.min(2, digits));
  const rounded = Math.round(value * factor) / factor;
  return String(rounded).replace('.', ',');
}

function flagRu(flag: HealthAssistantLabFlag): string {
  if (flag === 'low') return 'ниже нормы';
  if (flag === 'critical_high') return 'критически высоко';
  return 'выше нормы';
}

function baselineStatusRu(status: BaselineStatus): string {
  if (status === 'nodata') return 'нет данных';
  if (status === 'watch') return 'отклонение от личной цели/базы';
  return 'в пределах личной цели/базы';
}

function isAbnormalFlag(status: LabInterpretation['status']): status is HealthAssistantLabFlag {
  return status === 'low' || status === 'high' || status === 'critical_high';
}

/* ── Нормализация вопроса и интент ──────────────────────────────────────── */

function normalizeQuestion(raw: string): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenMatches(token: string, keyword: string): boolean {
  if (!token || !keyword) return false;
  // Короткие частые основы, где префикс ловит лишние слова ("сейчас"/"часто", "вести").
  if (keyword === 'час') return /^час(а|у|ом|ы|ов|ам|ах|ами)?$/.test(token);
  if (keyword === 'вес') return /^вес(а|у|ом|е|ы|ов|ам|ах|ами)?$/.test(token);
  if (token.startsWith(keyword)) return true;
  const stem = keyword.replace(/[аеёиоуыэюяйь]$/, '');
  return stem.length >= 3 && stem !== keyword && token.startsWith(stem);
}

function questionMatchesKeyword(q: string, tokens: string[], keyword: string): boolean {
  const kw = normalizeQuestion(keyword);
  if (!kw) return false;
  if (kw.includes(' ')) {
    if (q.includes(kw)) return true;
    const words = kw.split(' ').filter(Boolean);
    return words.length > 0 && words.every((word) => tokens.some((token) => tokenMatches(token, word)));
  }
  return tokens.some((token) => tokenMatches(token, kw));
}

function detectIntent(q: string): IntentId | null {
  if (!q) return null;
  const tokens = q.match(/[a-zа-я0-9]+/g) || [];
  for (const def of INTENT_KEYWORDS) {
    for (const keyword of def.keywords) {
      if (questionMatchesKeyword(q, tokens, keyword)) return def.intent;
    }
  }
  return null;
}

/* ── Сбор входов (profile/labs/labAnalysis) ─────────────────────────────── */

interface ResolvedProfileParts {
  personal: Rec;
  pharma: Rec;
  lifestyle: Rec;
}

interface ResolvedHealthAssistantInput {
  now: Date;
  labs: LabPoint[];
  labAnalysis: LabCompositeResult | null;
  profile: HealthAssistantProfileLike | null;
  parts: ResolvedProfileParts;
  phase: string;
  sex: 'male' | 'female';
  pharmaInput: HealthLensPharmaInput;
}

function getProfileSafe(): HealthAssistantProfileLike | null {
  try {
    return getProfile();
  } catch {
    return null;
  }
}

function readProfileParts(profile: HealthAssistantProfileLike | null | undefined): ResolvedProfileParts {
  const settings = asRecord(profile?.settings);
  return {
    personal: asRecord(settings.personal),
    pharma: asRecord(settings.pharma),
    lifestyle: asRecord(settings.lifestyle),
  };
}

function toPharmaInput(pharmaRaw: Rec): HealthLensPharmaInput {
  const currentRaw = pharmaRaw.currentSubstances;
  const currentSubstances = Array.isArray(currentRaw)
    ? currentRaw
        .filter((s): s is Rec => !!s && typeof s === 'object' && !Array.isArray(s))
        .map((s) => ({
          id: typeof s.id === 'string' ? s.id : undefined,
          name: typeof s.name === 'string' ? s.name : undefined,
        }))
    : [];
  const monthsRaw = finiteNumberOrNull(pharmaRaw.monthsSinceLastCourse);
  return {
    phase: typeof pharmaRaw.phase === 'string' ? pharmaRaw.phase : '',
    currentSubstances,
    monthsSinceLastCourse: monthsRaw ?? undefined,
  };
}

/** Анализы из синхронного зеркала `he_lab_diary` → LabPoint[] (как в health-digest). */
function readLabsFromDiary(): LabPoint[] {
  try {
    const days = getLabDiary();
    const out: LabPoint[] = [];
    for (const day of Array.isArray(days) ? days : []) {
      if (!day || typeof day.date !== 'string' || !Array.isArray(day.markers)) continue;
      for (let i = 0; i < day.markers.length; i += 1) {
        const m = day.markers[i];
        const value = Number(m?.value);
        if (!m || !m.code || !Number.isFinite(value)) continue;
        out.push({
          id: `lab-diary:${day.date}:${m.code}:${i}`,
          code: String(m.code),
          name: String(m.name || m.code),
          value,
          unit: String(m.unit || ''),
          date: day.date,
          phase: 'baseline',
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

function resolveInputs(input?: HealthAssistantInput | null, nowOverride?: Date): ResolvedHealthAssistantInput {
  const src: HealthAssistantInput = input && typeof input === 'object' ? input : {};
  const nowRaw = nowOverride ?? src.now;
  const now = nowRaw instanceof Date && Number.isFinite(nowRaw.getTime()) ? nowRaw : new Date();
  const profile = src.profile !== undefined ? src.profile : getProfileSafe();
  const parts = readProfileParts(profile);
  const phase = typeof parts.pharma.phase === 'string' ? parts.pharma.phase : '';
  const sex: 'male' | 'female' = parts.personal.sex === 'female' ? 'female' : 'male';
  const liveLabs = Array.isArray(src.labs) && src.labs.length > 0 ? src.labs : null;
  const labs = liveLabs ?? readLabsFromDiary();
  let labAnalysis: LabCompositeResult | null = src.labAnalysis ?? null;
  if (!labAnalysis && labs.length > 0) {
    try {
      labAnalysis = interpretLabs(labs, sex === 'female' ? 'female' : undefined);
    } catch {
      labAnalysis = null;
    }
  }
  return {
    now,
    labs,
    labAnalysis,
    profile,
    parts,
    phase,
    sex,
    pharmaInput: toPharmaInput(parts.pharma),
  };
}

/* ── Сбор снимка данных ─────────────────────────────────────────────────── */

function buildLatestLabPointMap(labs: LabPoint[]): Map<string, LabPoint> {
  const map = new Map<string, LabPoint>();
  for (const p of Array.isArray(labs) ? labs : []) {
    if (!p || p.archived === true) continue;
    const code = String(p.code || '')
      .trim()
      .toUpperCase();
    const date = String(p.date || '').slice(0, 10);
    if (!code || !date) continue;
    const prev = map.get(code);
    if (!prev || date >= String(prev.date || '').slice(0, 10)) map.set(code, p);
  }
  return map;
}

function topPainZones(entries: UnifiedHealthEntry[], days: number, now: Date): HealthAssistantZone[] {
  const stats = safe<BodyZoneStat[]>(() => computeBodyZoneStats(entries, days, now), []);
  return stats
    .filter((z) => z.avg > 0 || z.max > 0)
    .sort((a, b) => b.avg - a.avg || b.max - a.max || b.days - a.days || a.id.localeCompare(b.id))
    .slice(0, 3)
    .map((z) => ({ id: z.id, label: z.label, avg: z.avg, max: z.max, days: z.days }));
}

function collectFromResolved(r: ResolvedHealthAssistantInput): HealthAssistantData {
  const data: HealthAssistantData = {};

  const entriesRaw = safe<UnifiedHealthEntry[]>(() => getUnifiedHealthEntries(), []);
  const entries: UnifiedHealthEntry[] = Array.isArray(entriesRaw) ? entriesRaw : [];
  const pulse = safe<HealthPulseSync | null>(() => readHealthPulseSync(r.now), null);
  const hrvView = safe<HrvBaselineView | null>(() => readHrvBaselineView(), null);
  const sleepView = safe<SleepBaselineView | null>(() => readSleepBaselineView(), null);
  const stackRaw = safe<HealthStack>(() => readHealthStack(), { items: [] });
  const stackItems = Array.isArray(stackRaw?.items) ? stackRaw.items : [];
  const weightRows = safe<Array<{ date?: string; weight?: number }>>(
    () => readDiaryEntries<{ date?: string; weight?: number }>('he_weight_log'),
    [],
  );
  const weightCount = Array.isArray(weightRows)
    ? weightRows.filter(
        (w) => w && typeof w.date === 'string' && Number.isFinite(Number(w.weight)) && Number(w.weight) > 0,
      ).length
    : 0;

  const pharmaSubstances = Array.isArray(r.pharmaInput.currentSubstances) ? r.pharmaInput.currentSubstances.length : 0;
  const hrvN = hrvView?.n ?? 0;
  const sleepN = sleepView?.n ?? 0;
  const hasHealthData =
    entries.length > 0 || r.labs.length > 0 || sleepN > 0 || hrvN > 0 || weightCount > 0 || pharmaSubstances > 0;

  const lens = safe<ReturnType<typeof resolveHealthAasLens>>(
    () => resolveHealthAasLens(r.pharmaInput),
    resolveHealthAasLens(null),
  );
  data.lens = { id: lens.id, label: lens.label };

  if (entries.length > 0) data.diaryDays = entries.length;

  if (hasHealthData) {
    const scoreOut = safe<ReturnType<typeof computeProfileHealthScore> | null>(
      () => computeProfileHealthScore(r.now),
      null,
    );
    if (scoreOut) {
      data.score = {
        overall: scoreOut.overallScore,
        label: scoreOut.label,
        breakdown: SCORE_SUBSCALES.map(({ key, label }) => ({
          key,
          label,
          score: scoreOut.breakdown[key].score,
          message: scoreOut.breakdown[key].message,
        })),
      };
    }
  }

  const systemsRows = safe<HealthSystemRow[]>(
    () => computeSystemStatuses({ labAnalysis: r.labAnalysis, entries, now: r.now }),
    [],
  );
  if (Array.isArray(systemsRows) && systemsRows.length > 0) {
    const sum = safe<{ ok: number; attention: number; unknown: number; total: number }>(
      () => summarizeSystemStatuses(systemsRows),
      {
        ok: 0,
        attention: 0,
        unknown: 0,
        total: systemsRows.length,
      },
    );
    const problem: HealthAssistantSystemProblem[] = systemsRows
      .filter((row) => row.status !== 'unknown' && row.tone !== 'ok')
      .map((row) => ({
        id: row.id,
        label: row.label,
        status: row.status,
        statusLabel: HEALTH_SYSTEM_STATUS_LABELS[row.status],
        detail: row.detail,
      }));
    data.systems = { ok: sum.ok, attention: sum.attention, unknown: sum.unknown, total: sum.total, problem };
  }

  let preventionItems: PreventionItem[] = [];
  if (hasHealthData) {
    preventionItems = safe<PreventionItem[]>(
      () => buildPreventionPlan({ labs: r.labs, phase: r.phase, now: r.now }),
      [],
    );
    const prevSum = summarizePrevention(preventionItems);
    data.prevention = {
      overdue: prevSum.overdue,
      now: prevSum.now,
      soon: prevSum.soon,
      planned: prevSum.planned,
      overdueTitles: preventionItems.filter((p) => p.state === 'overdue').map((p) => p.title),
    };
  }

  const overdueEvents = preventionItems
    .filter((p) => p.state === 'overdue')
    .map((p) => ({
      system: p.id,
      name: p.title,
      count: p.markers?.length || 1,
      markers: p.markers || [],
    }));
  const watchAll = safe<HealthWatchEvent[]>(
    () =>
      buildHealthWatch({
        labs: r.labs,
        labAnalysis: r.labAnalysis,
        entries,
        overdue: overdueEvents,
        now: r.now,
      }),
    [],
  );
  if (hasHealthData) {
    data.watch = {
      count: watchAll.length,
      high: watchAll.filter((ev) => ev.severity === 'high').length,
    };
  }

  const dismissed = safe<string[]>(() => getDismissedHealthActions(), []);
  const overdueMarkers = preventionItems
    .filter((p) => p.state === 'overdue')
    .reduce((n, it) => n + (it.markers?.length || 0), 0);
  const actionList = safe<HealthAction[]>(
    () =>
      buildHealthActions({
        systems: Array.isArray(systemsRows) ? systemsRows : [],
        watch: watchAll,
        lens,
        hasLabs: r.labs.length > 0,
        overdueCount: data.prevention?.overdue ?? 0,
        overdueMarkers,
      }),
    [],
  );
  data.actions = actionList
    .filter((a) => !dismissed.includes(a.id))
    .map((a) => ({ title: a.title, priority: a.priority }));

  const interpretations = r.labAnalysis?.interpretations;
  if (Array.isArray(interpretations) && interpretations.length > 0) {
    const panelSummary = safe<ReturnType<typeof buildLabPanels> | null>(() => buildLabPanels(interpretations), null);
    if (panelSummary && panelSummary.totalMarkers > 0) {
      const latestByCode = buildLatestLabPointMap(r.labs);
      const seenCodes = new Set<string>();
      const outMarkers: HealthAssistantLabMarker[] = [];
      for (const panel of panelSummary.panels) {
        for (const marker of panel.markers) {
          const flag = marker.status;
          if (!isAbnormalFlag(flag)) continue;
          const code = String(marker.code || '')
            .trim()
            .toUpperCase();
          if (!code || seenCodes.has(code)) continue;
          seenCodes.add(code);
          const point = latestByCode.get(code);
          const info = ucumInfo(code);
          const value = point && Number.isFinite(Number(point.value)) ? Number(point.value) : Number(marker.value);
          if (!Number.isFinite(value)) continue;
          outMarkers.push({
            code,
            label: String(point?.name || info?.name || code),
            value,
            unit: String(point?.unit || info?.prefUnit || ''),
            flag,
          });
        }
      }
      data.panels = {
        measured: panelSummary.measuredPanels,
        total: panelSummary.totalPanels,
        totalMarkers: panelSummary.totalMarkers,
        inRange: panelSummary.inRange,
        outOfRange: panelSummary.outOfRange,
        critical: panelSummary.critical,
        items: panelSummary.panels.map((p) => ({
          id: p.id,
          label: p.label,
          status: p.status,
          total: p.total,
          inRange: p.inRange,
          outOfRange: p.outOfRange,
          critical: p.critical,
        })),
        outMarkers,
      };
    }
  }

  const avg7 = pulse && typeof pulse.painAvg7 === 'number' && Number.isFinite(pulse.painAvg7) ? pulse.painAvg7 : null;
  const topZones7 = topPainZones(entries, 7, r.now);
  const topZones30 = topPainZones(entries, 30, r.now);
  if (avg7 != null || topZones7.length > 0 || topZones30.length > 0) {
    data.pain = { avg7, topZones7, topZones30 };
  }

  if (stackItems.length > 0) {
    const supply = safe<StackSupplyRow[]>(() => stackSupplyStatus(stackItems, r.now), []);
    data.stack = {
      count: stackItems.length,
      ending: supply.filter((s) => s.status === 'ending').map((s) => s.name),
      overdue: supply.filter((s) => s.status === 'overdue').map((s) => s.name),
    };
  }

  const hrvFallback: Pick<HrvBaselineView, 'status' | 'baseline' | 'last' | 'deltaPct' | 'n'> = {
    status: 'nodata',
    baseline: null,
    last: null,
    deltaPct: null,
    n: 0,
  };
  const sleepFallback: Pick<
    SleepBaselineView,
    'status' | 'avgHours' | 'debt' | 'targetHours' | 'targetIsReference' | 'n'
  > = {
    status: 'nodata',
    avgHours: null,
    debt: null,
    targetHours: SLEEP_TARGET_REFERENCE_HOURS,
    targetIsReference: true,
    n: 0,
  };
  const hrv = hrvView ?? hrvFallback;
  const sleep = sleepView ?? sleepFallback;
  data.sleepHrv = {
    hrvStatus: hrv.status,
    hrvBaseline: hrv.baseline,
    hrvLast: hrv.last,
    hrvDeltaPct: hrv.deltaPct,
    hrvN: hrv.n,
    sleepStatus: sleep.status,
    sleepAvgHours: sleep.avgHours,
    sleepDebt: sleep.debt,
    sleepTargetHours: sleep.targetHours,
    sleepTargetIsReference: sleep.targetIsReference,
    sleepN: sleep.n,
  };

  const corrRows = safe<HealthCorrelationRow[]>(
    () => computeHealthCorrelations({ windowDays: 30, today: localIsoDate(r.now) }),
    [],
  );
  const significant = corrRows
    .filter((row) => row.sufficient && row.r !== null && row.strength !== 'none')
    .sort((a, b) => Math.abs(b.r ?? 0) - Math.abs(a.r ?? 0) || a.id.localeCompare(b.id))
    .slice(0, 3);
  const top: HealthAssistantCorrelationItem[] = significant.map((row) => ({
    id: row.id,
    label: `${row.labelA} ↔ ${row.labelB}`,
    r: Number(row.r),
    n: row.n,
    lag: row.lag,
    strength: row.strength,
    direction: row.direction,
    note: row.note,
  }));
  let correlationNote: string;
  if (top.length > 0) correlationNote = `значимых связей: ${top.length} из ${corrRows.length} пар (окно 30 дн.)`;
  else if (!corrRows.some((row) => row.sufficient)) correlationNote = 'мало данных';
  else correlationNote = 'значимых связей не выявлено (|r| < 0.3)';
  data.correlations = { top, note: correlationNote };

  return data;
}

/** Снимок данных для ассистента. Никогда не бросает; ошибка источника → поле отсутствует. */
export function collectHealthAssistantData(input?: HealthAssistantInput | null): HealthAssistantData {
  try {
    return collectFromResolved(resolveInputs(input));
  } catch {
    return {};
  }
}

/* ── Сводка для AiCoachSheet и детерминированный отчёт ──────────────────── */

/** Одна строка для `AiCoachSheet summary` (без выдуманных чисел). */
export function buildHealthAssistantSummary(data?: HealthAssistantData): string {
  const d: HealthAssistantData = data && typeof data === 'object' ? data : collectHealthAssistantData();
  const scorePart = d.score ? `Индекс здоровья ${d.score.overall}/100` : 'Индекс здоровья: нет данных';
  const lensPart = `Линза: ${d.lens?.label ?? 'нет данных'}`;
  const preventionPart = d.prevention
    ? `Просрочено профилактики: ${d.prevention.overdue}`
    : 'Просрочено профилактики: нет данных';
  return [scorePart, lensPart, preventionPart].join(' · ');
}

function zoneListText(zones: HealthAssistantZone[]): string {
  return zones.map((z) => `${z.label} (средняя ${fmtNum(z.avg)}/10, ${ruCount(z.days, RU_DAYS)})`).join('; ');
}

function metricValueText(value: number | null | undefined, precision: number): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return fmtNum(value, precision);
}

/** Детерминированный текстовый отчёт по снимку (≤ 5500 символов). Никогда не бросает. */
export function buildHealthAssistantReportFromData(data: HealthAssistantData): string {
  try {
    return buildHealthAssistantReportText(data);
  } catch {
    return `${HEALTH_ASSISTANT_DISCLAIMER}\n\nОтчёт временно недоступен: данные в неожиданном формате.`;
  }
}

function buildHealthAssistantReportText(data: HealthAssistantData): string {
  const d: HealthAssistantData = data && typeof data === 'object' ? data : {};
  const lines: string[] = [];

  lines.push('ОТЧЁТ «ЗДОРОВЬЕ» ПО ВАШИМ ЛОКАЛЬНЫМ ДАННЫМ');
  lines.push(HEALTH_ASSISTANT_DISCLAIMER);
  lines.push('');

  lines.push('ИНДЕКС ЗДОРОВЬЯ');
  if (d.score) {
    lines.push(`- ${d.score.overall}/100 — ${d.score.label}`);
    if (d.score.breakdown.length > 0) {
      lines.push(`- Подшкалы: ${d.score.breakdown.map((b) => `${b.label} ${b.score}`).join(' · ')}`);
    }
  } else {
    lines.push('- нет данных');
  }
  lines.push('');

  lines.push('СТАТУСЫ СИСТЕМ');
  if (d.systems) {
    lines.push(
      `- В норме: ${d.systems.ok} из ${d.systems.total} · требуют внимания: ${d.systems.attention} · без данных: ${d.systems.unknown}`,
    );
    const problems = d.systems.problem.slice(0, 5);
    if (problems.length > 0) {
      const extra =
        d.systems.problem.length > problems.length ? `; и ещё ${d.systems.problem.length - problems.length}` : '';
      lines.push(
        `- Требуют внимания: ${problems.map((p) => `${p.label} (${p.statusLabel}: ${p.detail})`).join('; ')}${extra}`,
      );
    } else {
      lines.push('- Систем, требующих внимания, нет');
    }
  } else {
    lines.push('- нет данных');
  }
  lines.push('');

  lines.push('ЧТО ИЗМЕНИЛОСЬ И ЧТО ДЕЛАТЬ');
  if (d.watch) {
    lines.push(
      d.watch.count > 0
        ? `- Изменения: событий ${d.watch.count}, из них высоких ${d.watch.high}`
        : '- Изменения: событий нет',
    );
  } else {
    lines.push('- Изменения: нет данных');
  }
  if (d.actions && d.actions.length > 0) {
    lines.push(
      `- Действия: ${d.actions
        .slice(0, 5)
        .map((a, i) => `${i + 1}) ${a.title}`)
        .join('; ')}`,
    );
  } else {
    lines.push('- Действия: нет данных');
  }
  lines.push('');

  lines.push('АНАЛИЗЫ');
  if (d.panels) {
    lines.push(
      `- Панелей измерено: ${d.panels.measured} из ${d.panels.total} · маркеров: ${d.panels.totalMarkers} · в норме: ${d.panels.inRange} · вне нормы: ${d.panels.outOfRange} · критических: ${d.panels.critical}`,
    );
    if (d.panels.outMarkers.length > 0) {
      const shown = d.panels.outMarkers.slice(0, 10).map((m) => {
        const value = m.unit ? `${fmtNum(m.value)} ${m.unit}` : fmtNum(m.value);
        return `${m.label} ${value} (${flagRu(m.flag)})`;
      });
      const extra =
        d.panels.outMarkers.length > shown.length ? `; и ещё ${d.panels.outMarkers.length - shown.length}` : '';
      lines.push(`- Вне нормы: ${shown.join('; ')}${extra}`);
    } else {
      lines.push('- Маркеров вне нормы нет');
    }
  } else {
    lines.push('- нет данных');
  }
  lines.push('');

  lines.push('ПРОФИЛАКТИКА');
  if (d.prevention) {
    lines.push(
      `- Просрочено: ${d.prevention.overdue} · сейчас: ${d.prevention.now} · скоро: ${d.prevention.soon} · план: ${d.prevention.planned}`,
    );
    if (d.prevention.overdueTitles.length > 0) {
      const titles = d.prevention.overdueTitles.slice(0, 5).map((t) => `«${t}»`);
      const extra =
        d.prevention.overdueTitles.length > titles.length
          ? ` и ещё ${d.prevention.overdueTitles.length - titles.length}`
          : '';
      lines.push(`- Просрочено: ${titles.join(', ')}${extra}`);
    }
  } else {
    lines.push('- нет данных');
  }
  lines.push('');

  lines.push('БОЛЬ');
  if (d.pain) {
    lines.push(`- Средняя за 7 дней: ${d.pain.avg7 != null ? `${fmtNum(d.pain.avg7)}/10` : 'нет оценок'}`);
    if (d.pain.topZones7.length > 0) lines.push(`- Топ-зоны за 7 дней: ${zoneListText(d.pain.topZones7)}`);
    if (d.pain.topZones30.length > 0) lines.push(`- Топ-зоны за 30 дней: ${zoneListText(d.pain.topZones30)}`);
  } else {
    lines.push('- нет данных');
  }
  lines.push('');

  lines.push('БАД-СТЕК');
  if (d.stack) {
    lines.push(`- Позиций: ${d.stack.count}`);
    const ending = d.stack.ending.length > 0 ? d.stack.ending.slice(0, 8).join(', ') : 'нет';
    const overdue = d.stack.overdue.length > 0 ? d.stack.overdue.slice(0, 8).join(', ') : 'нет';
    lines.push(`- Заканчивается: ${ending} · Просрочено: ${overdue}`);
  } else {
    lines.push('- нет данных');
  }
  lines.push('');

  lines.push('СОН И HRV');
  if (d.sleepHrv) {
    const h = d.sleepHrv;
    if (h.hrvStatus === 'nodata' && h.hrvN === 0) {
      lines.push('- HRV: нет данных');
    } else {
      const parts: string[] = [`статус: ${baselineStatusRu(h.hrvStatus)}`];
      if (h.hrvLast != null) parts.push(`последний ${fmtNum(h.hrvLast)} мс`);
      if (h.hrvBaseline != null) parts.push(`личная база ${fmtNum(h.hrvBaseline)} мс`);
      if (h.hrvDeltaPct != null) parts.push(`отклонение ${h.hrvDeltaPct > 0 ? '+' : ''}${fmtNum(h.hrvDeltaPct)}%`);
      parts.push(`замеров: ${h.hrvN}`);
      lines.push(`- HRV: ${parts.join(' · ')}`);
    }
    if (h.sleepStatus === 'nodata' && h.sleepN === 0) {
      lines.push('- Сон: нет данных');
    } else {
      const parts: string[] = [`статус: ${baselineStatusRu(h.sleepStatus)}`, `записей: ${h.sleepN}`];
      if (h.sleepAvgHours != null) parts.push(`средний за 7 дней: ${fmtNum(h.sleepAvgHours)} ч`);
      if (h.sleepDebt != null) parts.push(`недобор за 7 дней: ${fmtNum(h.sleepDebt)} ч`);
      parts.push(`${h.sleepTargetIsReference ? 'ориентир' : 'цель'}: ${fmtNum(h.sleepTargetHours)} ч`);
      lines.push(`- Сон: ${parts.join(' · ')}`);
    }
  } else {
    lines.push('- нет данных');
  }
  lines.push('');

  lines.push('КОРРЕЛЯЦИИ (30 дней)');
  if (d.correlations && d.correlations.top.length > 0) {
    for (const c of d.correlations.top.slice(0, 3)) {
      const strength = CORRELATION_STRENGTH_LABELS[c.strength];
      const direction = CORRELATION_DIRECTION_LABELS[c.direction];
      const relation = c.strength === 'none' ? 'значимой связи нет' : `${strength} ${direction} связь`;
      lines.push(`- ${c.label}: r=${c.r.toFixed(2)}, n=${c.n}, лаг ${c.lag} дн (${relation})`);
    }
    lines.push('- корреляция ≠ причина; связь может быть случайной или объясняться третьим фактором');
  } else {
    lines.push(`- ${d.correlations?.note ?? 'мало данных'}; корреляция ≠ причина`);
  }
  lines.push('');

  lines.push(`ЛИНЗА ААС: ${d.lens?.label ?? 'нет данных'}`);
  if (d.diaryDays != null) lines.push(`ДНЕВНИК ЗДОРОВЬЯ: записей ${d.diaryDays}`);
  lines.push('');
  lines.push(HEALTH_ASSISTANT_DISCLAIMER);

  let report = lines.join('\n');
  if (report.length > HEALTH_ASSISTANT_REPORT_MAX_CHARS) {
    report = `${report.slice(0, HEALTH_ASSISTANT_REPORT_MAX_CHARS - 1)}…`;
  }
  return report;
}

/** Отчёт по живым данным (собирает снимок сам). */
export function buildHealthAssistantReport(input?: HealthAssistantInput | null): string {
  return buildHealthAssistantReportFromData(collectHealthAssistantData(input));
}

/* ── Локальные детерминированные ответы ─────────────────────────────────── */

function isEmptyAssistantData(d: HealthAssistantData): boolean {
  const h = d.sleepHrv;
  const hasSleepHrv = !!h && (h.hrvN > 0 || h.sleepN > 0);
  return !d.score && !d.panels && !d.pain && !d.diaryDays && !hasSleepHrv;
}

function buildDynamicsAnswer(resolved: ResolvedHealthAssistantInput): string | null {
  try {
    const seed: HealthInputSeed = {
      labs: resolved.labs,
      profile: resolved.profile as unknown as UserProfile | null,
      now: resolved.now,
    };
    const input = collectHealthTimelineInput(seed);
    const report: HealthPeriodReport = buildHealthPeriodReport(input, 30);
    const c = report.counts;
    const hasData =
      c.events > 0 ||
      c.diaryDays > 0 ||
      c.labVisits > 0 ||
      c.weightPoints > 0 ||
      c.painDays > 0 ||
      c.symptomDays > 0 ||
      c.episodes > 0;
    if (!hasData) return null;
    const parts: string[] = [];
    parts.push(
      `За 30 дней: событий ${c.events}, записей дневника ${c.diaryDays}, визитов анализов ${c.labVisits}, точек веса ${c.weightPoints}, эпизодов ${c.episodes}.`,
    );
    if (report.topChanges.length > 0) {
      const changes = report.topChanges
        .slice(0, 2)
        .map(
          (m) =>
            `${m.label}: ${metricValueText(m.a, m.precision)} → ${metricValueText(m.b, m.precision)}${
              m.unit ? ` ${m.unit}` : ''
            } (${healthMetricDirectionLabel(m)})`,
        );
      parts.push(`Изменения к прошлому периоду: ${changes.join('; ')}.`);
    } else {
      parts.push('Значимых изменений к прошлому 30-дневному периоду не выявлено.');
    }
    parts.push(NOT_DIAGNOSIS_TAG);
    return parts.join(' ');
  } catch {
    return null;
  }
}

function buildVisitAnswer(resolved: ResolvedHealthAssistantInput): string | null {
  const entriesRaw = safe<UnifiedHealthEntry[]>(() => getUnifiedHealthEntries(), []);
  const entries: UnifiedHealthEntry[] = Array.isArray(entriesRaw) ? entriesRaw : [];
  const personal = resolved.parts.personal;
  const visit = safe<VisitReport | null>(
    () =>
      buildVisitReport({
        now: resolved.now,
        patient: {
          age: finiteNumberOrNull(personal.age),
          sex: personal.sex === 'female' ? 'female' : personal.sex === 'male' ? 'male' : null,
          heightCm: finiteNumberOrNull(personal.height),
          weightKg: finiteNumberOrNull(personal.weight),
        },
        pharma: resolved.pharmaInput,
        diaryEntries: entries,
        labs: resolved.labs,
        labInterpretations: resolved.labAnalysis?.interpretations ?? null,
        phase: resolved.phase,
      }),
    null,
  );
  if (!visit) return null;
  const overdue = visit.prevention.overdue.length;
  const outOfRange = visit.labs.outOfRange;
  const critical = visit.labs.critical;
  const complaints = visit.complaints.zones.length + visit.complaints.symptoms.length;
  if (visit.labs.totalMarkers === 0 && overdue === 0 && complaints === 0) return null;
  const parts: string[] = [];
  parts.push(
    `К визиту: маркеров вне нормы — ${outOfRange}${
      critical > 0 ? ` (критических — ${critical})` : ''
    }, просрочено профилактики — ${overdue}, жалоб за 30 дней — ${complaints}.`,
  );
  if (visit.complaints.zones.length > 0) {
    const zones = visit.complaints.zones
      .slice(0, 2)
      .map((z) => `${z.label} (средняя ${fmtNum(z.avg)}/10)`)
      .join('; ');
    parts.push(`Топ-зоны боли: ${zones}.`);
  } else if (visit.complaints.symptoms.length > 0) {
    const symptoms = visit.complaints.symptoms
      .slice(0, 2)
      .map((s) => `${s.name} (${ruCount(s.count, RU_DAYS)})`)
      .join('; ');
    parts.push(`Симптомы: ${symptoms}.`);
  }
  parts.push(`Вопросы врачу добавьте в разделе «Визит и документы» ${NOT_DIAGNOSIS_TAG}.`);
  return parts.join(' ');
}

function buildLabsAnswer(data: HealthAssistantData): HealthAssistantAnswer {
  const sources = ['labs-panels.engine', 'lab-analysis.engine'];
  if (!data.panels) {
    return {
      intent: 'labs',
      matched: true,
      answer: 'По анализам данных пока нет — сдайте базовую панель, и панели со статусами появятся. (не диагноз)',
      sources,
    };
  }
  const p = data.panels;
  const parts: string[] = [];
  parts.push(
    `Анализы: панелей ${p.measured} из ${p.total}, маркеров ${p.totalMarkers}: в норме ${p.inRange}, вне нормы ${p.outOfRange}${
      p.critical > 0 ? `, критических ${p.critical}` : ''
    }.`,
  );
  if (p.outMarkers.length > 0) {
    const shown = p.outMarkers.slice(0, 5).map((m) => {
      const value = m.unit ? `${fmtNum(m.value)} ${m.unit}` : fmtNum(m.value);
      return `${m.label} ${value} (${flagRu(m.flag)})`;
    });
    parts.push(
      `Вне нормы: ${shown.join(', ')}${
        p.outMarkers.length > shown.length ? ` и ещё ${p.outMarkers.length - shown.length}` : ''
      }.`,
    );
  } else {
    parts.push('Маркеров вне нормы нет.');
  }
  parts.push(NOT_DIAGNOSIS_TAG);
  return { intent: 'labs', matched: true, answer: parts.join(' '), sources };
}

function buildActionsAnswer(data: HealthAssistantData, empty: boolean): HealthAssistantAnswer {
  const sources = ['health-actions.engine', 'health-system-status.engine'];
  const actions = data.actions ?? [];
  if (empty) {
    const first = actions[0]?.title;
    return {
      intent: 'actions',
      matched: true,
      answer: first
        ? `Для плана действий данных пока нет — начните со шага «${first}» в разделе «Анализы». ${NOT_DIAGNOSIS_TAG}`
        : `Для плана действий данных пока нет — заполните дневник и внесите анализы. ${NOT_DIAGNOSIS_TAG}`,
      sources,
    };
  }
  if (actions.length === 0) {
    return {
      intent: 'actions',
      matched: true,
      answer: `Все карточки действий скрыты — верните их в разделе «Пульт». ${NOT_DIAGNOSIS_TAG}`,
      sources,
    };
  }
  const shown = actions.slice(0, 3).map((a, i) => `${i + 1}) ${a.title}`);
  const extra = actions.length > shown.length ? ` Всего действий: ${actions.length}.` : '';
  return {
    intent: 'actions',
    matched: true,
    answer: `План действий по приоритету: ${shown.join('; ')}.${extra} ${NOT_DIAGNOSIS_TAG}`,
    sources,
  };
}

function buildPreventionAnswer(data: HealthAssistantData): HealthAssistantAnswer {
  const sources = ['prevention-due.engine'];
  if (!data.prevention) {
    return {
      intent: 'prevention',
      matched: true,
      answer:
        'Для плана профилактики данных пока нет — сдайте базовую панель, чтобы увидеть сроки и просрочки. (не диагноз)',
      sources,
    };
  }
  const pr = data.prevention;
  const parts: string[] = [];
  parts.push(`Профилактика: просрочено ${pr.overdue}, сейчас ${pr.now}, скоро ${pr.soon}, в плане ${pr.planned}.`);
  if (pr.overdueTitles.length > 0) {
    const titles = pr.overdueTitles.slice(0, 3).map((t) => `«${t}»`);
    const extra = pr.overdueTitles.length > titles.length ? ` и ещё ${pr.overdueTitles.length - titles.length}` : '';
    parts.push(`Просрочено: ${titles.join(', ')}${extra}.`);
  } else {
    parts.push('Просроченных пунктов нет.');
  }
  parts.push(NOT_DIAGNOSIS_TAG);
  return { intent: 'prevention', matched: true, answer: parts.join(' '), sources };
}

function buildPainAnswer(data: HealthAssistantData): HealthAssistantAnswer {
  const sources = ['health-body-map.engine', 'health-pulse.engine'];
  if (!data.pain) {
    return {
      intent: 'pain',
      matched: true,
      answer: 'По боли данных пока нет — отметьте боль в дневнике или на карте тела. (не диагноз)',
      sources,
    };
  }
  const pain = data.pain;
  const parts: string[] = [];
  if (pain.avg7 != null) parts.push(`Средняя боль за 7 дней: ${fmtNum(pain.avg7)}/10.`);
  else parts.push('Оценок боли за 7 дней нет.');
  if (pain.topZones7.length > 0) {
    const zones = pain.topZones7
      .slice(0, 2)
      .map((z) => `${z.label} (средняя ${fmtNum(z.avg)}/10, ${ruCount(z.days, RU_DAYS)})`)
      .join('; ');
    parts.push(`Чаще всего за 7 дней: ${zones}.`);
  } else if (pain.topZones30.length > 0) {
    const zones = pain.topZones30
      .slice(0, 2)
      .map((z) => `${z.label} (средняя ${fmtNum(z.avg)}/10, ${ruCount(z.days, RU_DAYS)})`)
      .join('; ');
    parts.push(`За 30 дней: ${zones}.`);
  } else {
    parts.push('Отмеченных зон боли нет.');
  }
  parts.push(NOT_DIAGNOSIS_TAG);
  return { intent: 'pain', matched: true, answer: parts.join(' '), sources };
}

function buildDevicesAnswer(data: HealthAssistantData): HealthAssistantAnswer {
  const sources = ['health-baselines.engine'];
  const sh = data.sleepHrv;
  if (!sh || (sh.hrvStatus === 'nodata' && sh.sleepStatus === 'nodata' && sh.hrvN === 0 && sh.sleepN === 0)) {
    return {
      intent: 'devices',
      matched: true,
      answer: 'По сну и HRV данных пока нет — заполните дневник сна или импортируйте данные часов. (не диагноз)',
      sources,
    };
  }
  const parts: string[] = [];
  if (sh.hrvN > 0 || sh.hrvStatus !== 'nodata') {
    if (sh.hrvLast != null && sh.hrvBaseline != null) {
      const delta =
        sh.hrvDeltaPct != null ? `, отклонение ${sh.hrvDeltaPct > 0 ? '+' : ''}${fmtNum(sh.hrvDeltaPct)}%` : '';
      const status = sh.hrvStatus === 'watch' ? ' — ниже личной базы' : '';
      parts.push(`HRV: последний ${fmtNum(sh.hrvLast)} мс, личная база ${fmtNum(sh.hrvBaseline)} мс${delta}${status}.`);
    } else if (sh.hrvLast != null) {
      parts.push(
        `HRV: последний ${fmtNum(sh.hrvLast)} мс; для личной базы нужно минимум 2 замера (сейчас ${sh.hrvN}).`,
      );
    } else {
      parts.push('HRV: валидных замеров пока нет.');
    }
  } else {
    parts.push('HRV: данных пока нет.');
  }
  if (sh.sleepN > 0 || sh.sleepStatus !== 'nodata') {
    if (sh.sleepAvgHours != null) {
      const debt = sh.sleepDebt != null && sh.sleepDebt > 0 ? `, недобор за 7 дней ${fmtNum(sh.sleepDebt)} ч` : '';
      const target = `${sh.sleepTargetIsReference ? 'ориентир' : 'цель'} ${fmtNum(sh.sleepTargetHours)} ч`;
      const status = sh.sleepStatus === 'watch' ? ' — ниже цели/ориентира' : '';
      parts.push(`Сон: средний за 7 дней ${fmtNum(sh.sleepAvgHours)} ч${debt} (${target})${status}.`);
    } else {
      parts.push(`Сон: записей ${sh.sleepN}, но за последние 7 дней записей нет.`);
    }
  } else {
    parts.push('Сон: данных пока нет.');
  }
  parts.push(NOT_DIAGNOSIS_TAG);
  return { intent: 'devices', matched: true, answer: parts.join(' '), sources };
}

function buildSuppsAnswer(data: HealthAssistantData): HealthAssistantAnswer {
  const sources = ['supp-stack-view'];
  const st = data.stack;
  if (!st || st.count === 0) {
    return {
      intent: 'supps',
      matched: true,
      answer: 'По стеку БАД данных пока нет — добавьте позиции в разделе «БАД и препараты». (не диагноз)',
      sources,
    };
  }
  const parts: string[] = [`В стеке БАД: ${ruCount(st.count, RU_POSITIONS)}.`];
  const supplyParts: string[] = [];
  if (st.ending.length > 0) {
    const names = st.ending.slice(0, 4);
    supplyParts.push(
      `заканчивается: ${names.join(', ')}${st.ending.length > names.length ? ` и ещё ${st.ending.length - names.length}` : ''}`,
    );
  }
  if (st.overdue.length > 0) {
    const names = st.overdue.slice(0, 4);
    supplyParts.push(
      `просрочено: ${names.join(', ')}${st.overdue.length > names.length ? ` и ещё ${st.overdue.length - names.length}` : ''}`,
    );
  }
  parts.push(
    supplyParts.length > 0 ? `По запасам — ${supplyParts.join('; ')}.` : 'Заканчивающихся и просроченных позиций нет.',
  );
  parts.push(NOT_DIAGNOSIS_TAG);
  return { intent: 'supps', matched: true, answer: parts.join(' '), sources };
}

function buildScoreAnswer(data: HealthAssistantData): HealthAssistantAnswer {
  const sources = ['health-pulse.engine', 'health-score-v2.engine', 'health-lens'];
  const lensLabel = data.lens?.label ?? 'нет данных';
  if (!data.score) {
    return {
      intent: 'score',
      matched: true,
      answer: `Линза ААС: ${lensLabel}; для индекса здоровья данных пока нет — заполните дневник, анализы или профиль. ${NOT_DIAGNOSIS_TAG}`,
      sources,
    };
  }
  const sc = data.score;
  const weakest = [...sc.breakdown].sort((a, b) => a.score - b.score || a.key.localeCompare(b.key)).slice(0, 2);
  const weakText = weakest.map((b) => `${b.label} ${b.score}`).join(', ');
  return {
    intent: 'score',
    matched: true,
    answer: `Индекс здоровья ${sc.overall}/100 — «${sc.label}»${
      weakText ? `; слабее всего: ${weakText}` : ''
    } (линза ААС: ${lensLabel}). ${NOT_DIAGNOSIS_TAG}`,
    sources,
  };
}

function buildDynamicsIntentAnswer(resolved: ResolvedHealthAssistantInput): HealthAssistantAnswer {
  const sources = ['health-timeline.engine'];
  const answer = buildDynamicsAnswer(resolved);
  if (!answer) {
    return {
      intent: 'dynamics',
      matched: true,
      answer: 'Для динамики данных пока нет — нужны записи дневника, веса или анализов за период. (не диагноз)',
      sources,
    };
  }
  return { intent: 'dynamics', matched: true, answer, sources };
}

function buildVisitIntentAnswer(resolved: ResolvedHealthAssistantInput, empty: boolean): HealthAssistantAnswer {
  const sources = ['health-visit-report', 'prevention-due.engine', 'labs-panels.engine'];
  if (empty) {
    return {
      intent: 'visit',
      matched: true,
      answer: 'Для подготовки к визиту данных пока нет — добавьте анализы или записи дневника. (не диагноз)',
      sources,
    };
  }
  const answer = buildVisitAnswer(resolved);
  if (!answer) {
    return {
      intent: 'visit',
      matched: true,
      answer: 'Для подготовки к визиту данных пока нет — добавьте анализы или записи дневника. (не диагноз)',
      sources,
    };
  }
  return { intent: 'visit', matched: true, answer, sources };
}

/**
 * Локальный детерминированный ответ на вопрос (без сети). Неизвестный вопрос →
 * `matched: false`, `intent: 'unknown'` и подсказка с примерами. Никогда не бросает.
 */
export function answerHealthQuestion(
  question: string,
  input?: HealthAssistantInput | null,
  now?: Date,
): HealthAssistantAnswer {
  const q = normalizeQuestion(question);
  const intent = detectIntent(q);
  if (!intent) {
    return { intent: 'unknown', matched: false, answer: UNKNOWN_ANSWER, sources: [] };
  }
  try {
    const resolved = resolveInputs(input, now);
    const data = collectFromResolved(resolved);
    const empty = isEmptyAssistantData(data);
    switch (intent) {
      case 'labs':
        return buildLabsAnswer(data);
      case 'actions':
        return buildActionsAnswer(data, empty);
      case 'prevention':
        return buildPreventionAnswer(data);
      case 'pain':
        return buildPainAnswer(data);
      case 'devices':
        return buildDevicesAnswer(data);
      case 'supps':
        return buildSuppsAnswer(data);
      case 'score':
        return buildScoreAnswer(data);
      case 'dynamics':
        return buildDynamicsIntentAnswer(resolved);
      case 'visit':
        return buildVisitIntentAnswer(resolved, empty);
    }
  } catch {
    return {
      intent,
      matched: true,
      answer: `Не удалось собрать данные для ответа — попробуйте ещё раз. ${NOT_DIAGNOSIS_TAG}`,
      sources: [],
    };
  }
  return {
    intent,
    matched: true,
    answer: `Не удалось собрать данные для ответа — попробуйте ещё раз. ${NOT_DIAGNOSIS_TAG}`,
    sources: [],
  };
}
