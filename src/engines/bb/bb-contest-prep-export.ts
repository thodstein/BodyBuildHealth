/**
 * bb-contest-prep-export.ts — экспортеры Contest Prep (ICS-календарь,
 * JSON-снапшот для тренера, недельный HTML-отчёт и CSV чек-инов),
 * вынесенные из `bb-contest-prep.engine.ts`.
 */

import { icsProperty } from '../ics-format';
import { CONTEST_CATEGORY_LABELS } from './bb-contest-prep-tables';
import {
  buildShowChecklist,
  configFromPlan,
  isoAddDays,
  latestTestPeakWeek,
  prepPhaseForDate,
  resolvePeakStrategy,
  type BBContestPrepPlan,
} from './bb-contest-prep.engine';
import type { PostShowWeekEntry } from './bb-prep-post-show-log.engine';

function escHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escCsvCell(v: unknown): string {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Фазы contest prep → .ics (события на каждый день фазы; show day — отдельно; RFC 5545 UID/DTSTAMP/folding). */
export function buildPrepIcs(plan: BBContestPrepPlan): string {
  const now = new Date();
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const dtStamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;
  const uidBase = String(plan.id || plan.showDate || 'prep').replace(/[^A-Za-z0-9_-]/g, '_');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BodyBuildHealth//ContestPrep//RU',
    'CALSCALE:GREGORIAN',
  ];
  for (const p of plan.phases) {
    if (p.key === 'show_day') continue;
    const start = p.dateStart.replace(/-/g, '');
    const end = isoAddDays(p.dateEnd, 1).replace(/-/g, '');
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:prep-${uidBase}-${p.key}-${start}@bodybuildhealth`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${start}`);
    lines.push(`DTEND;VALUE=DATE:${end}`);
    lines.push(icsProperty('SUMMARY', `🏁 ${p.label} (contest prep)`));
    lines.push(icsProperty('DESCRIPTION', p.note || ''));
    lines.push('END:VEVENT');
  }
  lines.push('BEGIN:VEVENT');
  lines.push(`UID:prep-${uidBase}-show-${plan.showDate.replace(/-/g, '')}@bodybuildhealth`);
  lines.push(`DTSTAMP:${dtStamp}`);
  lines.push(`DTSTART;VALUE=DATE:${plan.showDate.replace(/-/g, '')}`);
  lines.push(`DTEND;VALUE=DATE:${isoAddDays(plan.showDate, 1).replace(/-/g, '')}`);
  lines.push(icsProperty('SUMMARY', '🎬 Show day'));
  lines.push(
    icsProperty('DESCRIPTION', `${CONTEST_CATEGORY_LABELS[plan.category] ?? plan.category} — выход на сцену`),
  );
  lines.push('END:VEVENT');
  for (const item of buildShowChecklist(plan.showDate)) {
    const safeId = String(item.id || item.date).replace(/[^A-Za-z0-9_-]/g, '_');
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:prep-${uidBase}-chk-${safeId}@bodybuildhealth`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${item.date.replace(/-/g, '')}`);
    lines.push(`DTEND;VALUE=DATE:${isoAddDays(item.date, 1).replace(/-/g, '')}`);
    lines.push(icsProperty('SUMMARY', `📋 ${item.label}`));
    lines.push(icsProperty('DESCRIPTION', item.detail ?? ''));
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/** JSON-снапшот плана для тренера (компактный, без лишних полей). */
export function buildPrepCoachJson(
  plan: BBContestPrepPlan,
  opts?: { postShowLog?: PostShowWeekEntry[] },
): string {
  return JSON.stringify(
    {
      id: plan.id,
      showDate: plan.showDate,
      category: plan.category,
      sex: plan.sex,
      status: plan.status,
      preparation: plan.preparation,
      taper: plan.taper,
      peakWeek: { ...plan.peakWeek, resolvedStrategy: resolvePeakStrategy(plan) },
      config: plan.config ?? configFromPlan(plan),
      trial: plan.testPeakWeekId ? latestTestPeakWeek(plan.id) : null,
      phases: plan.phases.map((p) => ({
        key: p.key,
        label: p.label,
        weekStart: p.weekStart,
        weekEnd: p.weekEnd,
        dateStart: p.dateStart,
        dateEnd: p.dateEnd,
      })),
      adjustments: plan.adjustments ?? [],
      safety: plan.safety,
      postShowLog: opts?.postShowLog ?? [],
      updatedAt: plan.updatedAt,
    },
    null,
    2,
  );
}

export interface PrepWeeklyReportCheckin {
  week: number;
  date?: string;
  weightAvg?: number;
  waistCm?: number;
  sleepAvg?: number;
  stepsAvg?: number;
  sessionsDone?: number;
  psyche?: number;
  advice?: string;
  note?: string;
}

export interface PrepWeeklyReportInput {
  checkins: PrepWeeklyReportCheckin[];
  strengthDowns: Array<{ exercise: string; before: number; after: number; deltaPct: number }>;
}

/** HTML-отчёт тренеру: недели (фаза/даты/чек-ины) + сила-тренд + протокол + safety + история. */
export function buildPrepWeeklyReportHtml(plan: BBContestPrepPlan, extra?: PrepWeeklyReportInput): string {
  const checkins = extra?.checkins ?? [];
  const byWeek = new Map<number, PrepWeeklyReportCheckin>();
  for (const c of checkins) {
    if (Number.isFinite(c.week)) byWeek.set(c.week, c);
  }
  const total = Math.max(1, Math.min(52, Math.round(plan.preparation.weeks + plan.taper.weeks + 1)));
  const strategy = resolvePeakStrategy(plan);
  const rows: string[] = [];
  for (let w = 1; w <= total; w++) {
    const dateStart = isoAddDays(plan.preparation.startDate, (w - 1) * 7);
    const dateEnd = isoAddDays(plan.preparation.startDate, w * 7 - 1);
    const ph = prepPhaseForDate(plan, dateStart);
    const c = byWeek.get(w);
    rows.push(
      `<tr><td>${w}</td><td>${escHtml(dateStart)} – ${escHtml(dateEnd)}</td>` +
        `<td>${escHtml(ph?.label ?? '')}</td>` +
        `<td>${c?.weightAvg ?? '—'}</td><td>${c?.waistCm ?? '—'}</td>` +
        `<td>${c?.sleepAvg ?? '—'}</td><td>${c?.stepsAvg ?? '—'}</td><td>${c?.sessionsDone ?? '—'}</td>` +
        `<td>${c?.psyche ?? '—'}</td><td>${escHtml(c?.advice ?? '—')}</td></tr>`,
    );
  }
  const downs = (extra?.strengthDowns ?? [])
    .map((s) => `<li>${escHtml(s.exercise)}: e1RM ${s.before} → ${s.after} кг (${s.deltaPct}%)</li>`)
    .join('');
  const adjustments = (plan.adjustments ?? [])
    .map((a) => {
      const d = Number(a.caloriesDelta) || 0;
      return `<li>${escHtml(a.date)}: ${escHtml(a.reason)} (${d > 0 ? '+' : ''}${d} ккал)</li>`;
    })
    .join('');
  const safety = plan.safety.warnings.map((w) => `<li>${escHtml(w)}</li>`).join('');
  return (
    `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Отчёт prep ${escHtml(plan.showDate)}</title></head><body>` +
    `<h1>🏁 Contest prep — отчёт тренеру (шоу ${escHtml(plan.showDate)}, ${escHtml(CONTEST_CATEGORY_LABELS[plan.category] ?? plan.category)})</h1>` +
    `<p>Подготовка ${plan.preparation.weeks} нед · тапер ${plan.taper.weeks} нед · темп ${plan.preparation.targetRatePctPerWeek}%/нед · ${plan.preparation.currentCalories} ккал</p>` +
    `<h2>📊 Недели и чек-ины</h2>` +
    `<table border="1" cellpadding="4" cellspacing="0"><thead><tr><th>Нед</th><th>Даты</th><th>Фаза</th><th>Вес ср</th><th>Талия</th><th>Сон</th><th>Шаги</th><th>Сесс</th><th>Пси</th><th>Статус</th></tr></thead><tbody>${rows.join('')}<tr><td>Show</td><td>${escHtml(plan.showDate)}</td><td>Show day</td><td colspan="7">Выход на сцену</td></tr></tbody></table>` +
    (downs ? `<h2>📉 Сила-тренд (падение на дефиците)</h2><ul>${downs}</ul>` : '') +
    `<h2>🎭 Протокол пика</h2><p>Стратегия: ${escHtml(strategy)} · вода ${escHtml(plan.peakWeek.waterMode)} · натрий ${escHtml(plan.peakWeek.sodiumMode)}</p>` +
    (safety ? `<h2>⚠ Safety</h2><ul>${safety}</ul>` : '') +
    (adjustments ? `<h2>📝 История корректировок</h2><ul>${adjustments}</ul>` : '') +
    `</body></html>`
  );
}

/** CSV чек-инов недель (неделя/дата/вес/талия/сон/шаги/сессии/психика/статус/заметка). */
export function buildPrepCheckinsCsv(checkins: PrepWeeklyReportCheckin[]): string {
  const hasNotes = checkins.some((c) => c.note != null && c.note !== '');
  const head = hasNotes
    ? ['week', 'date', 'weightAvg', 'waistCm', 'sleepAvg', 'stepsAvg', 'sessionsDone', 'psyche', 'advice', 'note']
    : ['week', 'date', 'weightAvg', 'waistCm', 'sleepAvg', 'stepsAvg', 'sessionsDone', 'psyche', 'advice'];
  const lines = [head.join(',')];
  for (const c of [...checkins].sort((a, b) => a.week - b.week)) {
    const cells: unknown[] = [
      c.week,
      c.date ?? '',
      c.weightAvg ?? '',
      c.waistCm ?? '',
      c.sleepAvg ?? '',
      c.stepsAvg ?? '',
      c.sessionsDone ?? '',
      c.psyche ?? '',
      c.advice ?? '',
    ];
    if (hasNotes) cells.push(c.note ?? '');
    lines.push(cells.map(escCsvCell).join(','));
  }
  return lines.join('\n');
}
