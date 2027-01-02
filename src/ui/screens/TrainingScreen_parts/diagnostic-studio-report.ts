/**
 * diagnostic-studio-report.ts — единый «Диагностический отчёт» студии (волна 3).
 *
 * Собирает один офлайн-отчёт по кейсу: факты → гипотезы → коррекции →
 * упражнения → техника → динамика (+ красные флаги и реестр доказательности).
 * Только чистые функции форматирования: без сети, без внешних CSS/шрифтов,
 * без скрытых запросов; все строки экранируются.
 *
 * Форматы: HTML (печать / сохранение), CSV (таблица для таблиц/аналитики),
 * JSON (экспорт кейса — см. `diagnostic-studio-case.ts`).
 */
import type { DiagLocale } from './diagnostic-studio-i18n';
import { diagText } from './diagnostic-studio-i18n';
import { localIsoDate } from '../../../core/local-date';
import {
  caseStageCoverage,
  effectiveCaseStatus,
  exportDiagCaseJson,
  nextCaseRetest,
  type DiagnosticCase,
  type DiagCaseStatus,
} from './diagnostic-studio-case';
import { evidenceOrNull, evidenceIdLine, type DiagEvidenceEntry } from './diagnostic-studio-evidence';
import { DIAG_DIRECTIONS_BY_ID, DIAG_STAGES, type DiagStageId } from './diagnostic-studio-model';

export interface DiagReportOptions {
  locale?: DiagLocale;
  now?: Date;
  /** Заголовок отчёта (по умолчанию — «Диагностический отчёт»). */
  title?: string;
}

const CONF_RU: Record<string, string> = { low: 'низкая', medium: 'средняя', high: 'высокая' };
const CONF_EN: Record<string, string> = { low: 'low', medium: 'medium', high: 'high' };
const STATUS_RU: Record<DiagCaseStatus, string> = {
  draft: 'черновик',
  active: 'активен',
  'retest-due': 'пора на ретест',
  closed: 'закрыт',
};
const STATUS_EN: Record<DiagCaseStatus, string> = {
  draft: 'draft',
  active: 'active',
  'retest-due': 'retest due',
  closed: 'closed',
};
const KIND_RU: Record<string, string> = {
  test: 'тест',
  measure: 'замер',
  video: 'видео',
  diary: 'дневник',
  profile: 'профиль',
};
const KIND_EN: Record<string, string> = {
  test: 'test',
  measure: 'measure',
  video: 'video',
  diary: 'diary',
  profile: 'profile',
};

function confLabel(locale: DiagLocale, c: string): string {
  return (locale === 'en' ? CONF_EN : CONF_RU)[c] ?? c;
}
function statusLabel(locale: DiagLocale, s: DiagCaseStatus): string {
  return (locale === 'en' ? STATUS_EN : STATUS_RU)[s] ?? s;
}
function kindLabel(locale: DiagLocale, k: string): string {
  return (locale === 'en' ? KIND_EN : KIND_RU)[k] ?? k;
}

export function escapeReportHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function csvCell(value: unknown): string {
  const s = String(value ?? '');
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function factValueText(value: DiagnosticCase['facts'][number]['value'], locale: DiagLocale): string {
  if (typeof value === 'boolean') return value ? diagText(locale, 'да', 'yes') : diagText(locale, 'нет', 'no');
  return String(value);
}

/** Факты + словесные сигналы движка (notes) — отчёт не должен их терять. */
function hypSupportText(h: DiagnosticCase['hypotheses'][number]): string[] {
  return [...h.supportingFactIds, ...(h.supportingNotes ?? [])];
}
function hypContraText(h: DiagnosticCase['hypotheses'][number]): string[] {
  return [...h.contradictingFactIds, ...(h.contradictingNotes ?? [])];
}

/** Строки CSV-отчёта: по одной сущности на строку, с секцией в первом столбце. */
export function buildDiagReportCsvRows(c: DiagnosticCase, locale: DiagLocale = 'ru'): string[][] {
  const rows: string[][] = [];
  const head = [
    diagText(locale, 'секция', 'section'),
    diagText(locale, 'id', 'id'),
    diagText(locale, 'название', 'label'),
    diagText(locale, 'значение', 'value'),
    diagText(locale, 'единица', 'unit'),
    diagText(locale, 'дата', 'at'),
    diagText(locale, 'источник', 'source'),
    diagText(locale, 'уверенность/приоритет', 'confidence/priority'),
    diagText(locale, 'статус', 'status'),
  ];
  rows.push(head);
  for (const f of c.facts) {
    rows.push([
      'fact',
      f.id,
      f.label,
      factValueText(f.value, locale),
      f.unit ?? '',
      f.at,
      f.sourceRef ?? '',
      kindLabel(locale, f.kind),
      '',
    ]);
  }
  for (const h of c.hypotheses) {
    rows.push([
      'hypothesis',
      h.id,
      h.label,
      `${diagText(locale, 'подтверждают', 'supports')}: ${hypSupportText(h).join('|')}; ${diagText(locale, 'опровергают', 'contradicts')}: ${hypContraText(h).join('|')}`,
      '',
      '',
      h.causeRef ?? '',
      confLabel(locale, h.confidence),
      diagText(locale, 'гипотеза', 'hypothesis'),
    ]);
  }
  for (const k of c.corrections) {
    rows.push([
      'correction',
      k.id,
      k.title,
      [
        k.goal,
        k.dose,
        k.cue,
        k.regression ? `${diagText(locale, 'регрессия', 'regression')}: ${k.regression}` : '',
        k.progression ? `${diagText(locale, 'прогрессия', 'progression')}: ${k.progression}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      '',
      k.appliedAt ?? '',
      k.sourceRef ?? '',
      `P${k.priority}`,
      k.appliedAt ? diagText(locale, 'перенесено', 'applied') : diagText(locale, 'не перенесено', 'not applied'),
    ]);
  }
  for (const e of c.exercises) {
    rows.push([
      'exercise',
      e.id,
      e.title,
      [e.target, e.dosage, e.cue].filter(Boolean).join(' · '),
      '',
      '',
      e.sourceRef ?? '',
      e.exerciseId ?? '',
      '',
    ]);
  }
  if (c.technique) {
    rows.push([
      'technique',
      'technique',
      c.technique.error,
      [c.technique.cue, c.technique.drill, c.technique.recheck].filter(Boolean).join(' · '),
      '',
      '',
      c.technique.sourceRef ?? '',
      '',
      '',
    ]);
  }
  for (const r of c.retests) {
    rows.push([
      'retest',
      r.id,
      r.factId,
      r.delta !== undefined ? String(r.delta) : '',
      r.unit ?? '',
      r.dueAt,
      r.conditions ?? '',
      '',
      r.doneAt ? `${diagText(locale, 'выполнен', 'done')} ${r.doneAt}` : diagText(locale, 'ожидает', 'pending'),
    ]);
  }
  for (const rf of c.redFlags) {
    rows.push(['red-flag', rf.id, rf.label ?? rf.action, rf.action, '', rf.at, '', '', '']);
  }
  return rows;
}

export function buildDiagReportCsv(c: DiagnosticCase, locale: DiagLocale = 'ru'): string {
  return buildDiagReportCsvRows(c, locale)
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n');
}

interface ReportSectionBullet {
  label: string;
  body: string;
  meta?: string;
}

function evidenceBlock(entries: DiagEvidenceEntry[], locale: DiagLocale): string {
  if (!entries.length) {
    return `<p class="muted">${escapeReportHtml(diagText(locale, 'Источники для порогов не указаны — «нет данных».', 'No sources for thresholds — “no data”.'))}</p>`;
  }
  return `<ul class="ev">${entries
    .map(
      (e) =>
        `<li><b>${escapeReportHtml(e.title)}</b> — ${escapeReportHtml(e.level)}; ${escapeReportHtml(
          evidenceIdLine(e),
        )}${e.verifiedAt ? ` · ${escapeReportHtml(diagText(locale, 'сверено', 'verified'))} ${escapeReportHtml(e.verifiedAt)}` : ''}${
          e.caveat ? `<br><span class="muted">${escapeReportHtml(e.caveat)}</span>` : ''
        }</li>`,
    )
    .join('')}</ul>`;
}

const REPORT_CSS = `
:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;padding:24px;font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:#f6f7f9;color:#101828}
main{max-width:860px;margin:0 auto;background:#fff;border:1px solid #d0d5dd;border-radius:14px;padding:24px}
h1{font-size:22px;line-height:1.2;margin:0 0 6px}
h2{font-size:16px;margin:22px 0 8px;padding-bottom:4px;border-bottom:1px solid #e4e7ec}
h3{font-size:14px;margin:12px 0 4px}
.meta{color:#475467;font-size:12px}
.muted{color:#667085;font-size:12px}
.badge{display:inline-block;border:1px solid #d0d5dd;border-radius:999px;padding:1px 8px;font-size:11px;margin-right:6px}
.warn{border:1px solid #f5c2c0;background:#fff5f5;border-radius:10px;padding:10px 12px}
.note{border:1px solid #d0d5dd;background:#f9fafb;border-radius:10px;padding:10px 12px}
ul{margin:4px 0 8px;padding-left:18px}
li{margin:2px 0}
table{width:100%;border-collapse:collapse;font-size:12px}
th,td{border:1px solid #e4e7ec;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#f2f4f7}
.ev li{margin-bottom:6px}
.card{border:1px solid #e4e7ec;border-radius:10px;padding:8px 10px;margin:6px 0}
@media print{body{padding:0;background:#fff}main{border:0;border-radius:0;padding:0}h2{break-after:avoid}li,tr,.card{break-inside:avoid}}
@media (prefers-color-scheme:dark){body{background:#0b0f14;color:#e6edf3}main{background:#111820;border-color:#2a3542}h2{border-color:#2a3542}.meta,.muted{color:#9aa7b4}.badge{border-color:#2a3542}.note{background:#0f1620;border-color:#2a3542}.warn{background:#2a1515;border-color:#7a2d2d}th{background:#0f1620}th,td{border-color:#2a3542}}
`;

/** Полный самотоятельный HTML-отчёт (офлайн, печать, без внешних ресурсов). */
export function buildDiagReportHtml(c: DiagnosticCase, opts: DiagReportOptions = {}): string {
  const locale: DiagLocale = opts.locale ?? 'ru';
  const now = opts.now ?? new Date();
  const dir = DIAG_DIRECTIONS_BY_ID[c.direction];
  const dirTitle = dir ? diagText(locale, dir.title, dirTitleEn(c.direction)) : c.direction;
  const title = opts.title ?? diagText(locale, 'Диагностический отчёт', 'Diagnostic report');
  const status = effectiveCaseStatus(c, now.getTime());
  const coverage = caseStageCoverage(c);
  const nextRetest = nextCaseRetest(c);
  const evidence = (c.evidenceIds ?? []).map((id) => evidenceOrNull(id)).filter((e): e is DiagEvidenceEntry => !!e);

  const factsTableRows = c.facts
    .map(
      (f) =>
        `<tr><td>${escapeReportHtml(kindLabel(locale, f.kind))}</td><td>${escapeReportHtml(f.label)}</td><td>${escapeReportHtml(
          factValueText(f.value, locale),
        )}${f.unit ? ` ${escapeReportHtml(f.unit)}` : ''}</td><td>${escapeReportHtml(f.at)}</td><td>${escapeReportHtml(
          f.sourceRef ?? '—',
        )}</td></tr>`,
    )
    .join('');

  const hypothesList = c.hypotheses.length
    ? `<ul>${c.hypotheses
        .map((h) => {
          const support = hypSupportText(h);
          const contra = hypContraText(h);
          return `<li><b>${escapeReportHtml(h.label)}</b> <span class="badge">${escapeReportHtml(
            diagText(locale, 'уверенность', 'confidence'),
          )}: ${escapeReportHtml(confLabel(locale, h.confidence))}</span>${
            support.length || contra.length
              ? `<br><span class="muted">${escapeReportHtml(
                  diagText(locale, 'подтверждают', 'supports'),
                )}: ${escapeReportHtml(support.join('; ') || '—')}; ${escapeReportHtml(
                  diagText(locale, 'опровергают', 'contradicting'),
                )}: ${escapeReportHtml(contra.join('; ') || '—')}</span>`
              : ''
          }</li>`;
        })
        .join('')}</ul>`
    : `<p class="muted">${escapeReportHtml(diagText(locale, 'Данных для гипотез недостаточно.', 'Not enough data for hypotheses.'))}</p>`;

  const correctionsList = c.corrections.length
    ? c.corrections
        .map(
          (k) =>
            `<div class="card"><b>P${k.priority} · ${escapeReportHtml(k.title)}</b>${
              k.goal
                ? `<br><span class="muted">${escapeReportHtml(diagText(locale, 'цель', 'goal'))}: ${escapeReportHtml(k.goal)}</span>`
                : ''
            }${k.dose ? `<br>${escapeReportHtml(diagText(locale, 'доза', 'dose'))}: ${escapeReportHtml(k.dose)}` : ''}${
              k.cue ? `<br>${escapeReportHtml(diagText(locale, 'кью', 'cue'))}: ${escapeReportHtml(k.cue)}` : ''
            }${
              k.regression || k.progression
                ? `<br><span class="muted">${escapeReportHtml(diagText(locale, 'регрессия', 'regression'))}: ${escapeReportHtml(
                    k.regression ?? '—',
                  )} · ${escapeReportHtml(diagText(locale, 'прогрессия', 'progression'))}: ${escapeReportHtml(k.progression ?? '—')}</span>`
                : ''
            }${
              k.appliedAt
                ? `<br><span class="badge">${escapeReportHtml(diagText(locale, 'перенесено в план', 'applied to plan'))}: ${escapeReportHtml(k.appliedAt)}</span>`
                : ''
            }</div>`,
        )
        .join('')
    : `<p class="muted">${escapeReportHtml(diagText(locale, 'Коррекции пока не выбраны.', 'No corrections yet.'))}</p>`;

  const exercisesList = c.exercises.length
    ? `<ul>${c.exercises
        .map(
          (e) =>
            `<li><b>${escapeReportHtml(e.title)}</b>${e.target ? ` — ${escapeReportHtml(e.target)}` : ''}${
              e.dosage
                ? `<br><span class="muted">${escapeReportHtml(dosageWord(locale))}: ${escapeReportHtml(e.dosage)}</span>`
                : ''
            }${e.cue ? `<br>${escapeReportHtml(diagText(locale, 'кью', 'cue'))}: ${escapeReportHtml(e.cue)}` : ''}</li>`,
        )
        .join('')}</ul>`
    : `<p class="muted">${escapeReportHtml(diagText(locale, 'Упражнения не подобраны.', 'No exercises selected.'))}</p>`;

  const techniqueBlock = c.technique
    ? `<div class="card"><b>${escapeReportHtml(diagText(locale, 'Ошибка', 'Error'))}:</b> ${escapeReportHtml(c.technique.error)}<br><b>${escapeReportHtml(
        diagText(locale, 'Подсказка', 'Cue'),
      )}:</b> ${escapeReportHtml(c.technique.cue)}${
        c.technique.drill
          ? `<br><b>${escapeReportHtml(diagText(locale, 'Дрилл/ограничение', 'Drill/restriction'))}:</b> ${escapeReportHtml(c.technique.drill)}`
          : ''
      }${
        c.technique.recheck
          ? `<br><b>${escapeReportHtml(diagText(locale, 'Повторная проверка', 'Recheck'))}:</b> ${escapeReportHtml(c.technique.recheck)}`
          : ''
      }</div>`
    : `<p class="muted">${escapeReportHtml(diagText(locale, 'Сценарий техники не заполнен.', 'Technique scenario is empty.'))}</p>`;

  const retestsList = c.retests.length
    ? `<ul>${c.retests
        .map(
          (r) =>
            `<li><b>${escapeReportHtml(r.factId)}</b> · ${escapeReportHtml(diagText(locale, 'срок', 'due'))}: ${escapeReportHtml(
              r.dueAt,
            )}${r.doneAt ? ` · ${escapeReportHtml(diagText(locale, 'выполнен', 'done'))}: ${escapeReportHtml(r.doneAt)}` : ''}${
              r.delta !== undefined
                ? ` · Δ ${escapeReportHtml(String(r.delta))}${r.unit ? ` ${escapeReportHtml(r.unit)}` : ''}`
                : ''
            }${r.conditions ? `<br><span class="muted">${escapeReportHtml(diagText(locale, 'условия', 'conditions'))}: ${escapeReportHtml(r.conditions)}</span>` : ''}</li>`,
        )
        .join('')}</ul>`
    : `<p class="muted">${escapeReportHtml(diagText(locale, 'Ретест не запланирован.', 'No retest planned.'))}</p>`;

  const redFlagsBlock = c.redFlags.length
    ? `<div class="warn"><b>${escapeReportHtml(diagText(locale, 'Красные флаги — остановиться и обратиться к врачу', 'Red flags — stop and consult a doctor'))}</b><ul>${c.redFlags
        .map(
          (f) =>
            `<li>${escapeReportHtml(f.label ?? f.action)} — ${escapeReportHtml(f.at)} (${escapeReportHtml(f.action)})</li>`,
        )
        .join('')}</ul></div>`
    : '';

  const coverageRow = DIAG_STAGES.map(
    (s) =>
      `<span class="badge">${escapeReportHtml(s.num)} ${escapeReportHtml(diagText(locale, s.label, stageEn(s.id)))}: ${
        coverage[s.id] ? '✓' : '—'
      }</span>`,
  ).join('');

  const sections = [
    {
      id: 'diagnose',
      title: diagText(locale, '01 · Диагностика — факты', '01 · Diagnostics — facts'),
      body: c.facts.length
        ? `<table><thead><tr><th>${escapeReportHtml(diagText(locale, 'тип', 'kind'))}</th><th>${escapeReportHtml(
            diagText(locale, 'факт', 'fact'),
          )}</th><th>${escapeReportHtml(diagText(locale, 'значение', 'value'))}</th><th>${escapeReportHtml(
            diagText(locale, 'дата', 'date'),
          )}</th><th>${escapeReportHtml(diagText(locale, 'источник', 'source'))}</th></tr></thead><tbody>${factsTableRows}</tbody></table>`
        : `<p class="muted">${escapeReportHtml(diagText(locale, 'Фактов пока нет — данных недостаточно.', 'No facts yet — not enough data.'))}</p>`,
    },
    {
      id: 'cause',
      title: diagText(locale, '02 · Причина — гипотезы (не диагноз)', '02 · Cause — hypotheses (not a diagnosis)'),
      body: hypothesList,
    },
    {
      id: 'correct',
      title: diagText(locale, '03 · Коррекция', '03 · Correction'),
      body: correctionsList,
    },
    {
      id: 'exercise',
      title: diagText(locale, '04 · Упражнения', '04 · Exercises'),
      body: exercisesList,
    },
    {
      id: 'technique',
      title: diagText(locale, '05 · Техника', '05 · Technique'),
      body: techniqueBlock,
    },
    {
      id: 'retest',
      title: diagText(locale, '06 · Динамика — повторная проверка', '06 · Dynamics — retest'),
      body: retestsList,
    },
  ];

  const backLink = `BodyBuildHealth · ${escapeReportHtml(diagText(locale, 'Студия диагностики', 'Diagnostic Studio'))}`;
  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeReportHtml(title)} · ${escapeReportHtml(dirTitle)}</title>
<style>${REPORT_CSS}</style>
</head>
<body>
<main>
<h1>${escapeReportHtml(title)} · ${escapeReportHtml(dirTitle)}</h1>
<p class="meta">${escapeReportHtml(diagText(locale, 'Кейс', 'Case'))} ${escapeReportHtml(c.id)} · ${escapeReportHtml(
    diagText(locale, 'создан', 'created'),
  )} ${escapeReportHtml(c.createdAt)} · ${escapeReportHtml(diagText(locale, 'обновлён', 'updated'))} ${escapeReportHtml(
    c.updatedAt,
  )} · ${escapeReportHtml(diagText(locale, 'статус', 'status'))}: <b>${escapeReportHtml(statusLabel(locale, status))}</b></p>
<p class="meta">${escapeReportHtml(diagText(locale, 'Этапы', 'Stages'))}: ${coverageRow}${
    nextRetest
      ? ` · ${escapeReportHtml(diagText(locale, 'ближайший ретест', 'next retest'))}: ${escapeReportHtml(nextRetest.dueAt)}`
      : ''
  }</p>
<p class="note">${escapeReportHtml(
    diagText(
      locale,
      'Отчёт — не диагноз и не заменяет врача. Причины сформулированы как гипотезы с уверенностью; красные флаги, острая боль, травма или неврологические симптомы — остановиться и обратиться к специалисту.',
      'This report is not a diagnosis and does not replace a doctor. Causes are hypotheses with confidence; red flags, acute pain, injury or neurological symptoms — stop and consult a specialist.',
    ),
  )}</p>
${redFlagsBlock}
${sections.map((s) => `<section data-report-section="${s.id}"><h2>${escapeReportHtml(s.title)}</h2>${s.body}</section>`).join('\n')}
<section data-report-section="evidence"><h2>${escapeReportHtml(diagText(locale, 'Реестр доказательности', 'Evidence registry'))}</h2>${evidenceBlock(
    evidence,
    locale,
  )}</section>
<p class="muted">${backLink} · ${escapeReportHtml(diagText(locale, 'сформировано', 'generated'))} ${escapeReportHtml(
    now.toISOString(),
  )} · ${escapeReportHtml(diagText(locale, 'офлайн, без сети', 'offline, no network'))}</p>
</main>
</body>
</html>`;
}

function dosageWord(locale: DiagLocale): string {
  return diagText(locale, 'доза', 'dosage');
}

function dirTitleEn(id: DiagnosticCase['direction']): string {
  return (
    {
      bb: 'Bodybuilding',
      movement: 'PL · Movement',
      wl: 'Weightlifting',
      strongman: 'Strongman',
      arm: 'Armwrestling',
      armlift: 'Armlifting',
    } as const
  )[id];
}

function stageEn(id: DiagStageId): string {
  return (
    {
      diagnose: 'Diagnostics',
      cause: 'Cause',
      correct: 'Correction',
      exercise: 'Exercises',
      technique: 'Technique',
      retest: 'Dynamics',
    } as const
  )[id];
}

export interface DiagReportBundle {
  html: string;
  csv: string;
  json: string;
  fileNameBase: string;
}

/** Все три формата отчёта разом + безопасная база имени файла. */
export function buildDiagReportBundle(c: DiagnosticCase, opts: DiagReportOptions = {}): DiagReportBundle {
  const now = opts.now ?? new Date();
  const locale: DiagLocale = opts.locale ?? 'ru';
  const stamp = localIsoDate(now);
  const dateTag = diagText(locale, 'отчет', 'report');
  return {
    html: buildDiagReportHtml(c, { ...opts, now }),
    // BOM — чтобы Excel/«Таблицы» увидели UTF-8 (кириллица не кракозябрится).
    csv: `\uFEFF${buildDiagReportCsv(c, locale)}`,
    json: exportDiagCaseJson(c, now),
    fileNameBase: `diag-${c.direction}-${stamp}-${dateTag}`,
  };
}
