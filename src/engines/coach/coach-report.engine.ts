/**
 * coach-report.engine.ts — отчёт по атлету за период (текст, CSV, HTML).
 *
 * ЗАЧЕМ. Тренеру нужно показать итог человеку (или сохранить себе): объём, что
 * реально сделано, как менялся вес, выполнен ли план и что записано в заметках.
 *
 * ЧЕСТНЫЕ ГРАНИЦЫ:
 *  • считаем только арифметику по записям: тоннаж = Σ вес × повторы, число
 *    сессий, лучший подход по весу. НЕ считаем «оценку формы», «проценты от
 *    максимума» и не прогнозируем;
 *  • «личный максимум» — это максимум ПО ЗАПИСЯМ в дневнике за всё время, что
 *    есть на устройстве, а не «настоящий ПМ»: так и написано в отчёте;
 *  • даты — календарные `YYYY-MM-DD` (канон `core/local-date`);
 *  • HTML экранируется: имя атлета и заметки — пользовательский текст.
 */
import type { CoachLogEntry } from './coach-athlete-log.engine';

export interface ReportSetFact {
  exercise: string;
  weight: number;
  reps: number;
}

export interface ReportSession {
  date: string;
  /** Сумма вес × повторы, кг. */
  tonnage: number;
  sets: ReportSetFact[];
}

export interface ReportPeriod {
  from: string;
  to: string;
  /** Подпись для человека: «неделя 02.11–08.11» / «01.10–31.10». */
  label: string;
}

export interface ReportAthlete {
  name: string;
  direction: string;
  goal: string;
  group: string;
  startedAt: string;
}

export interface ReportInput {
  athlete: ReportAthlete;
  period: ReportPeriod;
  /** Все сессии атлета — из них берём период и личные максимумы по записям. */
  sessions: readonly ReportSession[];
  /** Взвешивания за всё время (фильтруем период внутри). */
  weights: readonly { date: string; kg: number }[];
  /** Записи журнала тренера (его собственные наблюдения). */
  coachLog?: readonly CoachLogEntry[];
  /** Заметки тренера (уже отфильтрованные по атлету). */
  notes?: readonly { createdAt: string; title: string; body: string }[];
  /** Выполнение недели, если посчитано. */
  adherenceLine?: string | null;
  /** Сгенерировано (для шапки); по умолчанию — не печатаем. */
  generatedAt?: string;
}

export interface ExerciseTotal {
  exercise: string;
  tonnage: number;
  sets: number;
  /** Лучший подход за период по весу (при равном весе — больше повторов). */
  best: ReportSetFact | null;
}

export interface PersonalBest {
  exercise: string;
  weight: number;
  reps: number;
  date: string;
  /** Достигнут ли этот максимум именно в отчётом периоде. */
  inPeriod: boolean;
}

export interface CoachReport {
  period: ReportPeriod;
  athlete: ReportAthlete;
  sessions: number;
  trainingDays: number;
  tonnage: number;
  exercises: ExerciseTotal[];
  personalBests: PersonalBest[];
  weight: {
    first: { date: string; kg: number } | null;
    last: { date: string; kg: number } | null;
    /** last.kg - first.kg; null — меньше двух взвешиваний в периоде. */
    changeKg: number | null;
    count: number;
  };
  coachLogCount: number;
  notes: { createdAt: string; title: string; body: string }[];
  adherenceLine: string | null;
  generatedAt: string | null;
}

const inPeriod = (date: string, p: ReportPeriod): boolean => date >= p.from && date <= p.to;

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Лучший подход: сначала вес, при равенстве — повторы. */
function better(a: ReportSetFact, b: ReportSetFact | null): boolean {
  if (!b) return true;
  if (a.weight !== b.weight) return a.weight > b.weight;
  return a.reps > b.reps;
}

export function buildCoachReport(input: ReportInput): CoachReport {
  const { period } = input;
  const periodSessions = input.sessions.filter((s) => inPeriod(s.date, period));
  const trainingDays = new Set(periodSessions.map((s) => s.date)).size;
  const tonnage = Math.round(periodSessions.reduce((sum, s) => sum + s.tonnage, 0));

  const byExercise = new Map<string, ExerciseTotal>();
  for (const session of periodSessions) {
    for (const set of session.sets) {
      const key = set.exercise.trim();
      if (!key || !(set.weight > 0) || !(set.reps > 0)) continue;
      const cur = byExercise.get(key) ?? { exercise: key, tonnage: 0, sets: 0, best: null };
      cur.tonnage += set.weight * set.reps;
      cur.sets += 1;
      if (better(set, cur.best)) cur.best = { ...set };
      byExercise.set(key, cur);
    }
  }
  const exercises = [...byExercise.values()]
    .map((e) => ({ ...e, tonnage: Math.round(e.tonnage) }))
    .sort((a, b) => b.tonnage - a.tonnage || a.exercise.localeCompare(b.exercise, 'ru'));

  // Личные максимумы по ЗАПИСЯМ за всю историю, что есть в дневнике.
  const allTimeBest = new Map<string, PersonalBest>();
  for (const session of input.sessions) {
    for (const set of session.sets) {
      const key = set.exercise.trim();
      if (!key || !(set.weight > 0) || !(set.reps > 0)) continue;
      const cur = allTimeBest.get(key);
      if (!cur || better(set, cur)) {
        allTimeBest.set(key, {
          exercise: key,
          weight: set.weight,
          reps: set.reps,
          date: session.date,
          inPeriod: inPeriod(session.date, period),
        });
      }
    }
  }
  const personalBests = [...allTimeBest.values()]
    .filter((b) => b.inPeriod)
    .sort((a, b) => b.weight - a.weight || a.exercise.localeCompare(b.exercise, 'ru'));

  const periodWeights = input.weights
    .filter((w) => inPeriod(w.date, period))
    .sort((a, b) => a.date.localeCompare(b.date));
  const first = periodWeights[0] ?? null;
  const last = periodWeights[periodWeights.length - 1] ?? null;

  const notes = (input.notes ?? []).filter((n) => inPeriod((n.createdAt ?? '').slice(0, 10), period)).slice(0, 50);

  const coachLogCount = (input.coachLog ?? []).filter((e) => inPeriod(e.date, period)).length;

  return {
    period,
    athlete: input.athlete,
    sessions: periodSessions.length,
    trainingDays,
    tonnage,
    exercises,
    personalBests,
    weight: {
      first,
      last,
      changeKg: first && last && first !== last ? round1(last.kg - first.kg) : null,
      count: periodWeights.length,
    },
    coachLogCount,
    notes,
    adherenceLine: input.adherenceLine ?? null,
    generatedAt: input.generatedAt ?? null,
  };
}

/** Разбор сырых записей дневника в сессии отчёта. Терпимо к старым форматам. */
export function readReportSessions(stores: Record<string, unknown[]>): ReportSession[] {
  const finite = (v: unknown): number | null => {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const isoDay = (v: unknown): string | null => {
    if (typeof v !== 'string') return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v.trim());
    return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
  };

  const out: ReportSession[] = [];
  const rows = [...(Array.isArray(stores.training_log) ? stores.training_log : [])];
  for (const raw of rows) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    const date = isoDay(row.date);
    if (!date) continue;
    const exercise = String(row.exerciseName ?? row.exercise ?? row.exerciseId ?? '').trim();
    const sets: ReportSetFact[] = [];
    if (Array.isArray(row.sets)) {
      for (const s of row.sets) {
        const set = (s ?? {}) as Record<string, unknown>;
        const weight = finite(set.weight);
        const reps = finite(set.reps);
        if (weight != null && reps != null && weight > 0 && reps > 0) {
          sets.push({ exercise: exercise || 'упражнение', weight, reps });
        }
      }
    }
    const volume = finite(row.totalVolume);
    const tonnage = sets.length
      ? sets.reduce((sum, s) => sum + s.weight * s.reps, 0)
      : volume != null && volume > 0
        ? volume
        : 0;
    out.push({ date, tonnage: Math.max(0, Math.round(tonnage)), sets });
  }
  if (out.length) return out;

  // Старый формат: сессия с вложенными упражнениями.
  for (const raw of Array.isArray(stores.workout_log) ? stores.workout_log : []) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    const date = isoDay(row.date);
    if (!date) continue;
    const sets: ReportSetFact[] = [];
    for (const e of Array.isArray(row.exercises) ? row.exercises : []) {
      const ex = (e ?? {}) as Record<string, unknown>;
      const name = String(ex.name ?? ex.exerciseName ?? ex.exerciseId ?? 'упражнение').trim();
      for (const s of Array.isArray(ex.sets) ? ex.sets : []) {
        const set = (s ?? {}) as Record<string, unknown>;
        const weight = finite(set.weight);
        const reps = finite(set.reps);
        if (weight != null && reps != null && weight > 0 && reps > 0) {
          sets.push({ exercise: name || 'упражнение', weight, reps });
        }
      }
    }
    const tonnage = sets.reduce((sum, s) => sum + s.weight * s.reps, 0);
    out.push({ date, tonnage: Math.max(0, Math.round(tonnage)), sets });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Текст и HTML                                                        */
/* ------------------------------------------------------------------ */

const num = (n: number): string => String(n).replace('.', ',');

/** Язык текстовых экспортов отчёта тренеру; по умолчанию 'ru' (RU-вывод не меняется). */
export type CoachReportLocale = 'ru' | 'en';

export interface CoachReportRenderOptions {
  locale?: CoachReportLocale;
}

function coachReportLocale(opts?: CoachReportRenderOptions): CoachReportLocale {
  return opts?.locale === 'en' ? 'en' : 'ru';
}

/** EN-дата ISO YYYY-MM-DD → MM/DD/YYYY; в RU остаётся ISO, как было. Невалидное — как есть. */
function coachReportDate(iso: string, en: boolean): string {
  if (!en) return iso;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  return m ? `${m[2]}/${m[3]}/${m[1]}` : String(iso ?? '');
}

export function buildCoachReportText(report: CoachReport, opts?: CoachReportRenderOptions): string {
  const en = coachReportLocale(opts) === 'en';
  const t = (ru: string, eng: string): string => (en ? eng : ru);
  const fmt = (n: number): string => (en ? String(n) : num(n));
  const date = (iso: string): string => coachReportDate(iso, en);
  const lines: string[] = [];
  lines.push(`${t('Отчёт', 'Report')}: ${report.athlete.name}`);
  lines.push(
    `${t('Период', 'Period')}: ${report.period.label} (${date(report.period.from)} — ${date(report.period.to)})`,
  );
  if (report.athlete.direction) lines.push(`${t('Направление', 'Direction')}: ${report.athlete.direction}`);
  if (report.athlete.goal) lines.push(`${t('Цель', 'Goal')}: ${report.athlete.goal}`);
  if (report.athlete.group) lines.push(`${t('Группа', 'Group')}: ${report.athlete.group}`);
  lines.push('');

  if (report.sessions === 0) {
    lines.push(t('Тренировок в дневнике за период нет.', 'No workouts in the diary for this period.'));
    // Выполнение недели — отдельный факт: оно известно и без тренировок в периоде
    // (например, «плана нет» или «0 из 3»), поэтому не прячем его за веткой с сессиями.
    if (report.adherenceLine) lines.push(report.adherenceLine);
  } else {
    lines.push(`${t('Тренировок', 'Workouts')}: ${report.sessions} (${t('дней', 'days')}: ${report.trainingDays})`);
    lines.push(`${t('Тоннаж', 'Tonnage')}: ${report.tonnage} ${t('кг', 'kg')}`);
    if (report.adherenceLine) lines.push(report.adherenceLine);
    if (report.exercises.length) {
      lines.push('');
      lines.push(t('Упражнения за период:', 'Exercises for the period:'));
      for (const e of report.exercises.slice(0, 12)) {
        const best = e.best
          ? `, ${t('лучший подход', 'best set')} ${fmt(e.best.weight)} ${t('кг', 'kg')} × ${e.best.reps}`
          : '';
        lines.push(`• ${e.exercise}: ${e.tonnage} ${t('кг', 'kg')}, ${t('подходов', 'sets')} ${e.sets}${best}`);
      }
    }
    if (report.personalBests.length) {
      lines.push('');
      lines.push(
        t(
          'Лучшие подходы за период, совпавшие с максимумом по записям:',
          'Best sets for the period matching the diary records:',
        ),
      );
      for (const b of report.personalBests.slice(0, 12)) {
        lines.push(`• ${b.exercise}: ${fmt(b.weight)} ${t('кг', 'kg')} × ${b.reps} (${date(b.date)})`);
      }
      lines.push(
        t(
          'Это максимум по записям в дневнике, а не «настоящий ПМ».',
          'This is the maximum from the diary records, not a true 1RM.',
        ),
      );
    }
  }

  if (report.weight.count) {
    lines.push('');
    const f = report.weight.first!;
    const l = report.weight.last!;
    lines.push(
      `${t('Вес', 'Weight')}: ${fmt(f.kg)} ${t('кг', 'kg')} (${date(f.date)}) → ${fmt(l.kg)} ${t('кг', 'kg')} (${date(l.date)})` +
        (report.weight.changeKg == null
          ? ''
          : `, ${t('изменение', 'change')} ${report.weight.changeKg > 0 ? '+' : ''}${fmt(report.weight.changeKg)} ${t('кг', 'kg')}`),
    );
  }

  if (report.coachLogCount > 0) {
    lines.push('');
    lines.push(`${t('Записей тренера за период', 'Coach log entries for the period')}: ${report.coachLogCount}`);
  }

  if (report.notes.length) {
    lines.push('');
    lines.push(t('Заметки тренера:', 'Coach notes:'));
    for (const n of report.notes.slice(0, 20)) {
      lines.push(`• ${date((n.createdAt ?? '').slice(0, 10))} ${n.title ? `${n.title}: ` : ''}${n.body}`);
    }
  }

  if (report.generatedAt) lines.push('', `${t('Сформировано', 'Generated')}: ${date(report.generatedAt)}`);
  return lines.join('\n');
}

const esc = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function buildCoachReportHtml(report: CoachReport, opts?: CoachReportRenderOptions): string {
  const en = coachReportLocale(opts) === 'en';
  const t = (ru: string, eng: string): string => (en ? eng : ru);
  const fmt = (n: number): string => (en ? String(n) : num(n));
  const date = (iso: string): string => coachReportDate(iso, en);
  const title = `${t('Отчёт', 'Report')}: ${esc(report.athlete.name)}`;
  const head =
    `<!DOCTYPE html><html lang="${en ? 'en' : 'ru'}"><head><meta charset="utf-8"><title>${title}</title>` +
    '<style>body{font-family:system-ui,sans-serif;margin:24px;color:#111}h1{font-size:20px}h2{font-size:15px;margin-top:20px}' +
    'table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:5px;font-size:12px;text-align:left}' +
    '.muted{color:#666;font-size:12px}</style></head><body>';

  const parts: string[] = [head, `<h1>${title}</h1>`];
  parts.push(
    `<div class="muted">${t('Период', 'Period')}: ${esc(report.period.label)} (${esc(date(report.period.from))} — ${esc(date(report.period.to))})` +
      (report.athlete.group ? ` · ${t('группа', 'group')}: ${esc(report.athlete.group)}` : '') +
      '</div>',
  );
  if (report.athlete.direction || report.athlete.goal) {
    parts.push(
      `<div class="muted">${report.athlete.direction ? `${t('Направление', 'Direction')}: ${esc(report.athlete.direction)}` : ''}` +
        `${report.athlete.direction && report.athlete.goal ? ' · ' : ''}${report.athlete.goal ? `${t('Цель', 'Goal')}: ${esc(report.athlete.goal)}` : ''}</div>`,
    );
  }

  if (report.sessions === 0) {
    parts.push(`<p>${t('Тренировок в дневнике за период нет.', 'No workouts in the diary for this period.')}</p>`);
    if (report.adherenceLine) parts.push(`<p>${esc(report.adherenceLine)}</p>`);
  } else {
    parts.push(
      `<h2>${t('Итоги', 'Summary')}</h2><table><tr><th>${t('Тренировок', 'Workouts')}</th><th>${t('Дней', 'Days')}</th><th>${t('Тоннаж, кг', 'Tonnage, kg')}</th></tr>` +
        `<tr><td>${report.sessions}</td><td>${report.trainingDays}</td><td>${report.tonnage}</td></tr></table>`,
    );
    if (report.adherenceLine) parts.push(`<p>${esc(report.adherenceLine)}</p>`);

    if (report.exercises.length) {
      const rows = report.exercises
        .slice(0, 20)
        .map(
          (e) =>
            `<tr><td>${esc(e.exercise)}</td><td>${e.tonnage}</td><td>${e.sets}</td><td>${
              e.best ? `${esc(fmt(e.best.weight))} × ${e.best.reps}` : '—'
            }</td></tr>`,
        )
        .join('');
      parts.push(
        `<h2>${t('Упражнения за период', 'Exercises for the period')}</h2><table><tr><th>${t('Упражнение', 'Exercise')}</th><th>${t('Тоннаж, кг', 'Tonnage, kg')}</th><th>${t('Подходов', 'Sets')}</th><th>${t('Лучший подход', 'Best set')}</th></tr>${rows}</table>`,
      );
    }

    if (report.personalBests.length) {
      const rows = report.personalBests
        .slice(0, 20)
        .map(
          (b) =>
            `<tr><td>${esc(b.exercise)}</td><td>${esc(fmt(b.weight))} ${t('кг', 'kg')} × ${b.reps}</td><td>${esc(date(b.date))}</td></tr>`,
        )
        .join('');
      parts.push(
        `<h2>${t('Максимумы по записям', 'Diary records')}</h2><table><tr><th>${t('Упражнение', 'Exercise')}</th><th>${t('Подход', 'Set')}</th><th>${t('Дата', 'Date')}</th></tr>${rows}</table>` +
          `<p class="muted">${t('Это максимум по записям в дневнике на этом устройстве, а не «настоящий ПМ».', 'This is the maximum from the diary records on this device, not a true 1RM.')}</p>`,
      );
    }
  }

  if (report.weight.count) {
    const f = report.weight.first!;
    const l = report.weight.last!;
    const change =
      report.weight.changeKg == null
        ? ''
        : ` · ${t('изменение', 'change')} ${report.weight.changeKg > 0 ? '+' : ''}${esc(fmt(report.weight.changeKg))} ${t('кг', 'kg')}`;
    parts.push(
      `<h2>${t('Вес', 'Weight')}</h2><p>${esc(fmt(f.kg))} ${t('кг', 'kg')} (${esc(date(f.date))}) → ${esc(fmt(l.kg))} ${t('кг', 'kg')} (${esc(date(l.date))})${change}</p>`,
    );
  }

  if (report.coachLogCount > 0) {
    parts.push(
      `<h2>${t('Журнал тренера', 'Coach log')}</h2><p>${t('Записей за период', 'Entries for the period')}: ${report.coachLogCount}</p>`,
    );
  }

  if (report.notes.length) {
    const rows = report.notes
      .slice(0, 50)
      .map(
        (n) =>
          `<tr><td>${esc(date((n.createdAt ?? '').slice(0, 10)))}</td><td>${esc(n.title)}</td><td>${esc(n.body)}</td></tr>`,
      )
      .join('');
    parts.push(
      `<h2>${t('Заметки тренера', 'Coach notes')}</h2><table><tr><th>${t('Дата', 'Date')}</th><th>${t('Заголовок', 'Title')}</th><th>${t('Текст', 'Text')}</th></tr>${rows}</table>`,
    );
  }

  if (report.generatedAt)
    parts.push(`<p class="muted">${t('Сформировано', 'Generated')}: ${esc(date(report.generatedAt))}</p>`);
  parts.push('</body></html>');
  return parts.join('');
}

/* ------------------------------------------------------------------ */
/* CSV                                                                 */
/* ------------------------------------------------------------------ */

const CSV_FORMULA_TRIGGER = /^[=+\-@\t\r\n]/;
const CSV_NUMERIC_LIKE = /^[+-]?\d+(?:[.,]\d+)?$/;

/**
 * Ячейка CSV: всегда в кавычках, кавычки удваиваются, ведущий формульный
 * символ (= + - @ таб/CR/LF) гасится апострофом — Excel/Sheets не исполняют
 * имя атлета или заметку как формулу. Обычные отрицательные числа не трогаем.
 */
function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = CSV_FORMULA_TRIGGER.test(raw) && !CSV_NUMERIC_LIKE.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Табличный CSV отчёта: шапка, итоги, упражнения, максимумы, вес, заметки. */
export function buildCoachReportCsv(report: CoachReport, opts?: CoachReportRenderOptions): string {
  const en = coachReportLocale(opts) === 'en';
  const t = (ru: string, eng: string): string => (en ? eng : ru);
  const fmt = (n: number): string => (en ? String(n) : num(n));
  const date = (iso: string): string => coachReportDate(iso, en);
  const rows: unknown[][] = [
    [
      t('Раздел', 'Section'),
      t('Показатель', 'Metric'),
      t('Значение', 'Value'),
      t('Дата', 'Date'),
      t('Примечание', 'Note'),
    ],
    [t('Отчёт', 'Report'), t('Атлет', 'Athlete'), report.athlete.name, '', ''],
    [
      t('Отчёт', 'Report'),
      t('Период', 'Period'),
      report.period.label,
      `${date(report.period.from)} — ${date(report.period.to)}`,
      '',
    ],
  ];
  if (report.athlete.direction)
    rows.push([t('Отчёт', 'Report'), t('Направление', 'Direction'), report.athlete.direction, '', '']);
  if (report.athlete.goal) rows.push([t('Отчёт', 'Report'), t('Цель', 'Goal'), report.athlete.goal, '', '']);
  if (report.athlete.group) rows.push([t('Отчёт', 'Report'), t('Группа', 'Group'), report.athlete.group, '', '']);
  rows.push([t('Итоги', 'Summary'), t('Тренировок', 'Workouts'), report.sessions, '', '']);
  rows.push([t('Итоги', 'Summary'), t('Дней', 'Days'), report.trainingDays, '', '']);
  rows.push([t('Итоги', 'Summary'), t('Тоннаж, кг', 'Tonnage, kg'), report.tonnage, '', '']);
  if (report.adherenceLine)
    rows.push([t('Итоги', 'Summary'), t('Выполнение', 'Adherence'), report.adherenceLine, '', '']);
  for (const e of report.exercises) {
    const best = e.best
      ? `, ${t('лучший подход', 'best set')} ${fmt(e.best.weight)} ${t('кг', 'kg')} × ${e.best.reps}`
      : '';
    rows.push([t('Упражнение', 'Exercise'), e.exercise, e.tonnage, '', `${t('подходов', 'sets')} ${e.sets}${best}`]);
  }
  for (const b of report.personalBests) {
    rows.push([
      t('Максимум по записям', 'Diary record'),
      b.exercise,
      `${fmt(b.weight)} ${t('кг', 'kg')} × ${b.reps}`,
      date(b.date),
      t('максимум по записям в дневнике, а не «настоящий ПМ»', 'maximum from diary records, not a true 1RM'),
    ]);
  }
  if (report.weight.count) {
    const f = report.weight.first!;
    const l = report.weight.last!;
    rows.push([t('Вес', 'Weight'), t('Начало', 'Start'), f.kg, date(f.date), '']);
    rows.push([t('Вес', 'Weight'), t('Конец', 'End'), l.kg, date(l.date), '']);
    if (report.weight.changeKg != null)
      rows.push([t('Вес', 'Weight'), t('Изменение, кг', 'Change, kg'), report.weight.changeKg, '', '']);
  }
  if (report.coachLogCount > 0)
    rows.push([
      t('Журнал тренера', 'Coach log'),
      t('Записей за период', 'Entries for the period'),
      report.coachLogCount,
      '',
      '',
    ]);
  for (const n of report.notes) {
    rows.push([t('Заметка тренера', 'Coach note'), n.title, n.body, date((n.createdAt ?? '').slice(0, 10)), '']);
  }
  if (report.generatedAt)
    rows.push([t('Отчёт', 'Report'), t('Сформировано', 'Generated'), date(report.generatedAt), '', '']);
  return rows.map((row) => row.map(csvCell).join(',')).join('\n');
}
