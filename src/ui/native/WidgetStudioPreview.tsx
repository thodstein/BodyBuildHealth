/**
 * WidgetStudioPreview.tsx — живые превью 12 home-виджетов для «Студии виджетов».
 *
 * Данные берутся из реальных локальных источников (collectSummary / collectTraining /
 * collectCompliance / рутина на сегодня); где живого счётчика нет — честный
 * описательный снимок без выдуманных чисел. Коллекторы читаются после монтирования
 * (SSR не трогает localStorage) и обёрнуты в try/catch: тесты или веб могут мокать
 * widget-sync частично.
 */
import React from 'react';
import type { SummaryWidgetSnapshot, WidgetKind } from '../../core/widget-bridge';
import {
  formatSetReps,
  formatTonnage,
  formatWeight,
  formatWeightDelta,
  weightFromDisplay,
  type ProfileUnits,
} from '../../core/profile-units';
import { localIsoDate } from '../../core/local-date';
import { loadRoutineTemplates, routineForWeekday } from '../../engines/routine-templates.engine';
import * as widgetSync from './widget-sync';

export interface WidgetPreviewRoutine {
  name: string;
  exerciseCount: number;
  setCount: number;
}

export interface WidgetPreviewTraining {
  title: string;
  subtitle: string;
  live: boolean;
  progress: number;
  weekProgress: number;
}

export interface WidgetPreviewCompliance {
  pct: number;
  label: string;
  detail: string;
}

export interface WidgetPreviewData {
  todayIso: string;
  summary: SummaryWidgetSnapshot | null;
  training: WidgetPreviewTraining | null;
  compliance: WidgetPreviewCompliance | null;
  routine: WidgetPreviewRoutine | null;
}

export interface WidgetPreviewContent {
  lines: string[];
  accessible: string;
  tone: 'data' | 'empty' | 'info';
  source: 'summary' | 'routine' | 'training' | 'compliance' | 'description';
}

export function emptyWidgetPreviewData(): WidgetPreviewData {
  return {
    todayIso: localIsoDate(),
    summary: null,
    training: null,
    compliance: null,
    routine: null,
  };
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Доступ к коллектору widget-sync без падения, если модуль замокан частично. */
function collectSafe(name: string): unknown {
  try {
    const mod = widgetSync as unknown as Record<string, unknown>;
    const fn = mod?.[name];
    if (typeof fn !== 'function') return null;
    const value = (fn as () => unknown)();
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function sanitizeSummary(raw: unknown): SummaryWidgetSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<SummaryWidgetSnapshot>;
  const rawWeeks = s.weeks;
  if (!Array.isArray(rawWeeks)) return null;
  const weeks: SummaryWidgetSnapshot['weeks'] = rawWeeks
    .filter((w) => !!w && typeof w === 'object')
    .map((w) => ({
      start: String(w.start ?? ''),
      sessions: Math.max(0, Math.round(num(w.sessions))),
      sets: Math.max(0, Math.round(num(w.sets))),
      volumeKg: Math.max(0, num(w.volumeKg)),
      durationMin: Math.max(0, num(w.durationMin)),
    }));
  const days = Array.isArray(s.days) ? s.days : [];
  const prs = Array.isArray(s.prs) ? s.prs : [];
  const exerciseOrder: string[] = Array.isArray(s.exerciseOrder)
    ? s.exerciseOrder.filter((n) => typeof n === 'string' && !!n)
    : [];
  const exercises: SummaryWidgetSnapshot['exercises'] =
    s.exercises && typeof s.exercises === 'object' && !Array.isArray(s.exercises) ? s.exercises : {};
  return {
    version: 1,
    updatedAt: num(s.updatedAt),
    units: s.units === 'imperial' ? 'imperial' : 'metric',
    goalSessionsPerWeek: Math.max(0, Math.min(7, Math.round(num(s.goalSessionsPerWeek)))),
    streakWeeks: Math.max(0, Math.round(num(s.streakWeeks))),
    restDaysThisWeek: Math.max(0, Math.round(num(s.restDaysThisWeek))),
    weeks,
    days,
    prs,
    weekPr: s.weekPr ?? null,
    exerciseOrder,
    exercises,
  };
}

function sanitizeTraining(raw: unknown): WidgetPreviewTraining | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  if (typeof t.title !== 'string' || !t.title.trim()) return null;
  return {
    title: t.title.trim(),
    subtitle: typeof t.subtitle === 'string' ? t.subtitle.trim() : '',
    live: t.live === true,
    progress: Math.max(0, Math.min(100, Math.round(num(t.progress)))),
    weekProgress: Math.max(0, Math.min(100, Math.round(num(t.weekProgress)))),
  };
}

function sanitizeCompliance(raw: unknown): WidgetPreviewCompliance | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  if (c.pct == null || !Number.isFinite(Number(c.pct))) return null;
  return {
    pct: Math.max(0, Math.min(100, Math.round(num(c.pct)))),
    label: typeof c.label === 'string' ? c.label.trim() : '',
    detail: typeof c.detail === 'string' ? c.detail.trim() : '',
  };
}

/** Снимок данных для превью: всё читается из локальных источников, без выдуманных чисел. */
export function collectWidgetPreviewData(): WidgetPreviewData {
  const todayIso = localIsoDate();
  let routine: WidgetPreviewRoutine | null = null;
  try {
    const tpl = routineForWeekday(loadRoutineTemplates(), todayIso);
    if (tpl && tpl.name) {
      const exercises = Array.isArray(tpl.exercises) ? tpl.exercises : [];
      const exerciseCount = exercises.length;
      const setCount = exercises.reduce((sum, ex) => sum + (Array.isArray(ex.sets) ? ex.sets.length : 0), 0);
      routine = { name: String(tpl.name), exerciseCount, setCount };
    }
  } catch {
    routine = null;
  }
  return {
    todayIso,
    summary: sanitizeSummary(collectSafe('collectSummary')),
    training: sanitizeTraining(collectSafe('collectTraining')),
    compliance: sanitizeCompliance(collectSafe('collectCompliance')),
    routine,
  };
}

/**
 * Строка подхода из summary_json («100×5», «220.5×5», «свой вес × 10», «80 кг»,
 * «176.4 lb») в единицах целевого профиля.
 *
 * `sourceUnits` — единицы, в которых строку уже отформатировал снапшот
 * (`SummaryWidgetSnapshot.units`). Если они совпадают с целевыми, возвращаем
 * строку как есть (без двойного пересчёта). Свой вес не содержит веса —
 * сохраняется всегда; вес/подход конвертируем через канонические кг.
 */
export function localizeSummarySetText(
  text: string,
  units: ProfileUnits,
  sourceUnits: ProfileUnits = 'metric',
): string {
  const raw = String(text ?? '').trim();
  if (!raw || raw === '—') return raw || '—';
  if (sourceUnits === units) return raw;
  // Свой вес: множитель — повторы, вес конвертировать нечего.
  if (/^свой вес\s*×\s*\d+$/.test(raw) || /^×\d+$/.test(raw)) return raw;
  const weighted = /^(\d+(?:[.,]\d+)?)×(\d+)$/.exec(raw);
  if (weighted) {
    const kg = weightFromDisplay(Number(weighted[1].replace(',', '.')), sourceUnits);
    return formatSetReps(kg, Number(weighted[2]), units);
  }
  const kgOnly = /^(\d+(?:[.,]\d+)?)\s*кг$/i.exec(raw);
  if (kgOnly) {
    const kg = weightFromDisplay(Number(kgOnly[1].replace(',', '.')), 'metric');
    return formatWeight(kg, units);
  }
  const lbOnly = /^(\d+(?:[.,]\d+)?)\s*lb$/i.exec(raw);
  if (lbOnly) {
    const kg = weightFromDisplay(Number(lbOnly[1].replace(',', '.')), 'imperial');
    return formatWeight(kg, units);
  }
  return raw;
}

/** Описательные снимки для виджетов без лёгкого локального счётчика (не числа). */
const NEUTRAL_RU: Partial<Record<WidgetKind, string[]>> = {
  timer: ['Пресеты 0:30–3:00', 'Старт/пауза на самом виджете', 'Текущий отдых — во время тренировки'],
  nutrition: ['КБЖУ дня и вода', 'Чипы «как обычно» · ＋ Еда', 'Быстрые действия на рабочем столе'],
  nutrition_panel: [
    'Две половины: ккал / Б / Ж / У / вода',
    'Своя метрика и период в каждой',
    'Настраивается на виджете',
  ],
  water: ['Прогресс воды дня', '＋250 мл в один тап', 'Значение — из записей воды'],
  calendar: ['День / неделя / месяц', 'Новая задача с рабочего стола', 'События из планёра приложения'],
  notes: [
    'Закреплённые и свежие заметки',
    'Новая заметка без открытия приложения',
    'Свежие заметки — из хранилища заметок',
  ],
};

const NEUTRAL_EN: Partial<Record<WidgetKind, string[]>> = {
  timer: ['Presets 0:30–3:00', 'Start/pause on the widget itself', 'Current rest — during a workout'],
  nutrition: ['Day macros and water', '“As usual” chips · + Food', 'Quick actions on the home screen'],
  nutrition_panel: [
    'Two halves: kcal / P / F / C / water',
    'Own metric and period in each',
    'Configured on the widget',
  ],
  water: ['Daily water progress', '+250 ml in one tap', 'Value comes from water entries'],
  calendar: ['Day / week / month', 'New task from the home screen', 'Events from the in-app planner'],
  notes: ['Pinned and recent notes', 'New note without opening the app', 'Recent notes come from the notes store'],
};

export function buildWidgetPreviewContent(
  kind: WidgetKind,
  data: WidgetPreviewData,
  units: ProfileUnits,
  locale: string,
): WidgetPreviewContent {
  const en = locale === 'en';
  const noDataText = en ? 'no data' : 'нет данных';
  const make = (
    lines: string[],
    tone: WidgetPreviewContent['tone'],
    source: WidgetPreviewContent['source'],
  ): WidgetPreviewContent => {
    const clean = lines.map((line) => String(line ?? '').trim()).filter(Boolean);
    const finalLines = clean.length > 0 ? clean.slice(0, 3) : [noDataText];
    return { lines: finalLines, accessible: finalLines.join(' · '), tone, source };
  };
  const empty = (source: WidgetPreviewContent['source'], hint?: string): WidgetPreviewContent =>
    make(hint ? [noDataText, hint] : [noDataText], 'empty', source);

  switch (kind) {
    case 'workout': {
      if (data.routine) {
        return make(
          [
            data.routine.name,
            en
              ? `${data.routine.exerciseCount} ex. · ${data.routine.setCount} sets`
              : `${data.routine.exerciseCount} упр. · ${data.routine.setCount} подх.`,
          ],
          'data',
          'routine',
        );
      }
      if (data.training) {
        return make([data.training.title, data.training.subtitle], 'data', 'training');
      }
      return empty('routine', en ? 'No routine assigned for today' : 'Рутина на сегодня не назначена');
    }
    case 'training': {
      if (!data.training) {
        return empty('training', en ? 'Day plan appears after training setup' : 'План дня появится после настройки');
      }
      const t = data.training;
      const progressLine = t.live
        ? en
          ? `Progress: ${t.progress}%`
          : `Прогресс: ${t.progress}%`
        : en
          ? `Week: ${t.weekProgress}%`
          : `Неделя: ${t.weekProgress}%`;
      return make([t.title, t.subtitle, progressLine], 'data', 'training');
    }
    case 'compliance': {
      if (!data.compliance) {
        return empty('compliance', en ? 'Percent appears after plan data' : 'Процент появится после данных плана');
      }
      const c = data.compliance;
      return make([`${c.pct}%`, c.label, c.detail], 'data', 'compliance');
    }
    case 'summary': {
      if (!data.summary) {
        return empty('summary', en ? 'Summary appears after sync' : 'Сводка появится после синхронизации');
      }
      const s = data.summary;
      const week = s.weeks.length > 0 ? s.weeks[s.weeks.length - 1] : null;
      if (!week || (week.sessions <= 0 && week.sets <= 0 && week.volumeKg <= 0)) {
        return empty('summary', en ? 'No workouts this week' : 'За текущую неделю тренировок нет');
      }
      const goal = s.goalSessionsPerWeek;
      return make(
        [
          en ? `${week.sessions} workouts · ${week.sets} sets` : `${week.sessions} трен. · ${week.sets} подх.`,
          formatTonnage(week.volumeKg, units),
          goal > 0
            ? en
              ? `Goal: ${goal}/week`
              : `Цель: ${goal} трен./нед`
            : en
              ? 'No weekly goal'
              : 'Цель недели не задана',
        ],
        'data',
        'summary',
      );
    }
    case 'streak': {
      if (!data.summary) {
        return empty('summary', en ? 'Streak appears after sync' : 'Серия появится после синхронизации');
      }
      const s = data.summary;
      return make(
        [
          s.streakWeeks > 0
            ? en
              ? `Streak: ${s.streakWeeks} wk`
              : `Серия: ${s.streakWeeks} нед.`
            : en
              ? 'No streak yet'
              : 'Серии пока нет',
          s.goalSessionsPerWeek > 0
            ? en
              ? `Goal: ${s.goalSessionsPerWeek}/week`
              : `Цель: ${s.goalSessionsPerWeek} трен./нед`
            : en
              ? 'No weekly goal'
              : 'Цель недели не задана',
          en ? `Rest days: ${s.restDaysThisWeek}` : `Дней отдыха: ${s.restDaysThisWeek}`,
        ],
        'data',
        'summary',
      );
    }
    case 'record': {
      if (!data.summary) {
        return empty('summary', en ? 'Record appears after sync' : 'Рекорд появится после синхронизации');
      }
      const s = data.summary;
      const sourceUnits: ProfileUnits = s.units === 'imperial' ? 'imperial' : 'metric';
      const name = s.exerciseOrder[0] || '';
      const stat = name ? s.exercises[name] : undefined;
      if (!name || !stat) {
        return empty('summary', en ? 'No exercises with sets yet' : 'Нет упражнений с подходами');
      }
      const e1rm =
        stat.bestE1rm > 0 ? `e1RM ${formatWeight(stat.bestE1rm, units)}` : en ? 'e1RM no data' : 'e1RM нет данных';
      // bestSet/lastSet/weekPr.text снапшот уже отформатировал в своих units:
      // при совпадении с текущими единицами профиля показываем строку как есть.
      const bestSet =
        stat.bestSet && stat.bestSet !== '—' ? ` · ${localizeSummarySetText(stat.bestSet, units, sourceUnits)}` : '';
      const delta =
        stat.delta4wKg != null
          ? en
            ? `4-wk Δ: ${formatWeightDelta(stat.delta4wKg, units)}`
            : `Δ 4 нед: ${formatWeightDelta(stat.delta4wKg, units)}`
          : en
            ? '4-wk Δ: no baseline'
            : 'Δ 4 нед: нет базы';
      return make([name, `${e1rm}${bestSet}`, delta], 'data', 'summary');
    }
    default: {
      const neutral = (en ? NEUTRAL_EN : NEUTRAL_RU)[kind];
      if (neutral && neutral.length > 0) return make(neutral, 'info', 'description');
      return empty('description');
    }
  }
}

const SR_ONLY: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
};

export const WidgetStudioPreview: React.FC<{
  kind: WidgetKind;
  name: string;
  content: WidgetPreviewContent;
}> = ({ kind, name, content }) => (
  <div
    data-testid={`widget-preview-${kind}`}
    data-preview-tone={content.tone}
    data-preview-source={content.source}
    style={{ position: 'relative', marginTop: 8 }}
  >
    <div
      aria-hidden="true"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
        padding: '8px 10px',
        borderRadius: 10,
        background: 'rgba(8, 10, 14, 0.55)',
        border: '1px solid rgba(255,255,255,0.08)',
        minWidth: 0,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          fontSize: 8.5,
          fontWeight: 800,
          letterSpacing: 0.4,
          textTransform: 'uppercase',
          color: 'var(--accent)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        HE · {name}
      </div>
      {content.lines.map((line, idx) => (
        <div
          key={idx}
          style={{
            fontSize: idx === 0 ? 11.5 : 10,
            fontWeight: idx === 0 ? 800 : 600,
            lineHeight: 1.3,
            color: idx === 0 ? '#fff' : 'rgba(255,255,255,0.72)',
            overflowWrap: 'anywhere',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {line}
        </div>
      ))}
    </div>
    <span style={SR_ONLY}>{`${name}: ${content.accessible}`}</span>
  </div>
);

export default WidgetStudioPreview;
