/**
 * health-visit-report.ts — V1 «Подготовка к визиту» раздела «Визит и документы»
 * студии «Здоровье» (Training Ledger v2).
 *
 * Собирает одностраничник для приёма у врача строго из существующих данных:
 *  - пациент-контекст: возраст/пол профиля + линза ААС (`health-lens.ts`);
 *  - активные жалобы за 30 дней: топ зон боли (`health-body-map.engine.ts`) и симптомы
 *    дневника здоровья (`health-diary.engine.ts`);
 *  - текущие препараты / лекарства / БАД (переданы из профиля/курса без домыслов);
 *  - последние анализы вне нормы с датами — по панелям `labs-panels.engine.ts`
 *    (интерпретации — из `interpretLabs`, дата/единица — из `labs_log`);
 *  - просроченная профилактика (`prevention-due.engine.ts`);
 *  - сводка клинических риск-скоров — готовые блоки `clinical-risk-scores.ts`
 *    (пороги не пересчитываются и не дублируются);
 *  - вопросы врачу из V2 (`visit-questions.ts`).
 *
 * Форматы: автономный HTML для печати/PDF (`renderVisitReportHtml`: без внешних
 * ресурсов, экранирование всех строк, печать — белый фон/чёрный текст независимо
 * от тёмной темы браузера) и обычный текст (`visitReportToText`). Модуль чистый:
 * без React и без обращений к localStorage.
 */
import type { LabPoint } from '../../core/types';
import { ucumInfo } from '../../core/constants';
import type { LabInterpretation } from '../lab-analysis.engine';
import { CLINICAL_RISK_DISCLAIMER, type ClinicalRiskResult, type ClinicalRiskStatus } from '../clinical-risk-scores';
import type { UnifiedHealthEntry } from '../health-diary.engine';
import { localIsoDate, shiftIsoDate } from '../../core/local-date';
import { ruForm } from '../ru-plural';
import { computeBodyZoneStats } from './health-body-map.engine';
import { buildLabPanels, panelForCode } from './labs-panels.engine';
import { buildPreventionPlan, type PreventionItem } from './prevention-due.engine';
import { resolveHealthAasLens, type HealthAasLens, type HealthLensPharmaInput } from './health-lens';
import { VISIT_QUESTION_STATUS_LABELS, type VisitQuestion } from './visit-questions';

export type VisitReportLabStatus = 'low' | 'high' | 'critical_high';

export interface VisitReportPatient {
  age: number | null;
  sex: 'male' | 'female' | null;
  heightCm: number | null;
  weightKg: number | null;
  phase: string | null;
  lens: HealthAasLens;
}

export interface VisitReportMedicationItem {
  name: string;
  detail?: string;
}

export interface VisitReportComplaintZone {
  id: string;
  label: string;
  avg: number;
  max: number;
  days: number;
  trend: 'up' | 'down' | 'same';
}

export interface VisitReportSymptom {
  name: string;
  count: number;
  maxSeverity: number;
  lastDate: string;
}

export interface VisitReportLabsItem {
  code: string;
  name: string;
  value: number;
  unit: string;
  date: string;
  status: VisitReportLabStatus;
  panelId: string | null;
  panelLabel: string | null;
}

export interface VisitReportRiskBlock {
  id: string;
  title: string;
  status: ClinicalRiskStatus;
  value?: string;
  summary: string;
}

export interface VisitReport {
  schema: 'he.health.visit.v1';
  /** Локальная календарная дата формирования YYYY-MM-DD. */
  date: string;
  /** ISO-момент формирования. */
  generatedAt: string;
  patient: VisitReportPatient;
  complaints: {
    windowDays: number;
    daysWithPain: number;
    zones: VisitReportComplaintZone[];
    symptoms: VisitReportSymptom[];
  };
  medications: {
    preparations: VisitReportMedicationItem[];
    medications: VisitReportMedicationItem[];
    supplements: VisitReportMedicationItem[];
  };
  labs: {
    /** Дата последнего бланка (ISO), null — анализов с датой нет. */
    date: string | null;
    totalMarkers: number;
    inRange: number;
    outOfRange: number;
    critical: number;
    items: VisitReportLabsItem[];
  };
  prevention: {
    overdue: PreventionItem[];
  };
  risk: {
    blocks: VisitReportRiskBlock[];
    disclaimer: string;
  } | null;
  questions: VisitQuestion[];
  disclaimer: string;
}

export interface VisitReportInput {
  now?: Date;
  patient?: {
    age?: number | null;
    sex?: 'male' | 'female' | null;
    heightCm?: number | null;
    weightKg?: number | null;
  } | null;
  pharma?: HealthLensPharmaInput | null;
  preparations?: Array<{ name?: string; detail?: string }> | null;
  medications?: Array<{ name?: string; detail?: string }> | null;
  supplements?: Array<{ name?: string; detail?: string }> | null;
  diaryEntries?: UnifiedHealthEntry[] | null;
  labs?: LabPoint[] | null;
  labInterpretations?: Array<Pick<LabInterpretation, 'code' | 'value' | 'status'>> | null;
  phase?: string | null;
  /** Готовый результат `evaluateClinicalRiskScores` (пороги — только из него). */
  risk?: ClinicalRiskResult | null;
  questions?: VisitQuestion[] | null;
}

export const VISIT_REPORT_SCHEMA = 'he.health.visit.v1' as const;
export const VISIT_REPORT_WINDOW_DAYS = 30;
export const VISIT_REPORT_DISCLAIMER =
  'Подготовка к визиту составлена по данным приложения и не является диагнозом, назначением или заменой врача. Обсудите результаты с врачом; при острых симптомах обратитесь за медицинской помощью.';

const ZONE_LIMIT = 5;
const SYMPTOM_LIMIT = 5;
const MED_LIMIT = 30;

const LAB_STATUS_RU: Record<VisitReportLabStatus, string> = {
  low: 'ниже нормы',
  high: 'выше нормы',
  critical_high: 'критически высоко',
};

const RISK_STATUS_RU: Record<ClinicalRiskStatus, string> = {
  ok: 'в норме',
  attention: 'внимание',
  high: 'отклонение',
  unknown: 'нет данных',
};

const AGE_FORMS = ['год', 'года', 'лет'] as const;

function finitePositive(v: unknown): number | null {
  const n = Number(v);
  return typeof v === 'number' && Number.isFinite(n) && n > 0 ? n : null;
}

function normalizeMedItems(
  items: Array<{ name?: string; detail?: string }> | null | undefined,
): VisitReportMedicationItem[] {
  const out: VisitReportMedicationItem[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(items) ? items : []) {
    const name = String(raw?.name ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const detail = String(raw?.detail ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    const item: VisitReportMedicationItem = { name: name.slice(0, 160) };
    if (detail) item.detail = detail.slice(0, 240);
    out.push(item);
    if (out.length >= MED_LIMIT) break;
  }
  return out;
}

function buildComplaints(entries: UnifiedHealthEntry[] | null | undefined, now: Date): VisitReport['complaints'] {
  const list = Array.isArray(entries) ? entries : [];
  const today = localIsoDate(now);
  const from = shiftIsoDate(today, -(VISIT_REPORT_WINDOW_DAYS - 1));
  let daysWithPain = 0;
  const symptomMap = new Map<string, VisitReportSymptom>();

  for (const e of list) {
    const date = String(e?.date || '');
    if (!date || date < from || date > today) continue;
    if (e?.pain) {
      const zones = e.pain.zones || {};
      const hasZone = Object.values(zones).some((v) => Number(v) > 0);
      if (Number(e.pain.totalScore) > 0 || hasZone) daysWithPain += 1;
    }
    for (const s of Array.isArray(e?.symptoms) ? e.symptoms : []) {
      const name = String(s?.name || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const sevRaw = Number(s?.severity);
      const severity = Number.isFinite(sevRaw) ? sevRaw : 0;
      const cur = symptomMap.get(key);
      if (!cur) {
        symptomMap.set(key, { name, count: 1, maxSeverity: severity, lastDate: date });
      } else {
        cur.count += 1;
        if (severity > cur.maxSeverity) cur.maxSeverity = severity;
        if (date > cur.lastDate) cur.lastDate = date;
      }
    }
  }

  const zones = computeBodyZoneStats(list, VISIT_REPORT_WINDOW_DAYS, now)
    .filter((z) => z.avg > 0 || z.max > 0)
    .sort((a, b) => b.avg - a.avg || b.max - a.max || b.days - a.days || a.id.localeCompare(b.id))
    .slice(0, ZONE_LIMIT)
    .map((z) => ({
      id: z.id,
      label: z.label,
      avg: z.avg,
      max: z.max,
      days: z.days,
      trend: z.trend,
    }));

  const symptoms = [...symptomMap.values()]
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.maxSeverity - a.maxSeverity ||
        b.lastDate.localeCompare(a.lastDate) ||
        a.name.localeCompare(b.name, 'ru'),
    )
    .slice(0, SYMPTOM_LIMIT);

  return { windowDays: VISIT_REPORT_WINDOW_DAYS, daysWithPain, zones, symptoms };
}

function buildLabs(
  labs: LabPoint[] | null | undefined,
  interpretations: Array<Pick<LabInterpretation, 'code' | 'value' | 'status'>> | null | undefined,
): VisitReport['labs'] {
  const validLabs = (Array.isArray(labs) ? labs : []).filter((p) => {
    if (!p || p.archived) return false;
    const d = String(p.date || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(d);
  });
  const interps = (Array.isArray(interpretations) ? interpretations : []).filter(
    (it) => it && typeof it.code === 'string' && it.code.trim() !== '' && Number.isFinite(Number(it.value)),
  );

  let latestDate: string | null = null;
  for (const p of validLabs) {
    const d = String(p.date).slice(0, 10);
    if (!latestDate || d > latestDate) latestDate = d;
  }

  // Панели строим тем же движком, что и раздел «Анализы»: подписи панелей оттуда.
  const panels = buildLabPanels(interps);
  const panelLabels = new Map<string, string>(panels.panels.map((p) => [p.id as string, p.label]));

  const items: VisitReportLabsItem[] = [];
  let inRange = 0;
  let critical = 0;
  for (const it of interps) {
    if (it.status === 'normal') {
      inRange += 1;
      continue;
    }
    if (it.status === 'critical_high') critical += 1;
    const code = String(it.code).trim().toUpperCase();
    const panelId = panelForCode(code);
    let latest: LabPoint | null = null;
    for (const p of validLabs) {
      if (
        String(p.code || '')
          .trim()
          .toUpperCase() !== code
      )
        continue;
      if (!latest || String(p.date).slice(0, 10) >= String(latest.date).slice(0, 10)) latest = p;
    }
    const info = ucumInfo(code);
    const name = String(latest?.name || '').trim() || info?.name || code;
    const unit = String(latest?.unit || '').trim() || info?.prefUnit || '';
    items.push({
      code,
      name,
      value: Number(it.value),
      unit,
      date: latest ? String(latest.date).slice(0, 10) : '',
      status: it.status,
      panelId,
      panelLabel: panelId ? panelLabels.get(panelId) || null : null,
    });
  }
  const rank: Record<VisitReportLabStatus, number> = { critical_high: 0, high: 1, low: 1 };
  items.sort(
    (a, b) =>
      rank[a.status] - rank[b.status] || (b.date || '').localeCompare(a.date || '') || a.code.localeCompare(b.code),
  );

  return {
    date: latestDate,
    totalMarkers: interps.length,
    inRange,
    outOfRange: interps.length - inRange,
    critical,
    items,
  };
}

function buildRiskSummary(risk: ClinicalRiskResult | null | undefined): VisitReport['risk'] {
  if (!risk || !Array.isArray(risk.blocks)) return null;
  return {
    blocks: risk.blocks.map((b) => ({
      id: b.id,
      title: b.title,
      status: b.status,
      ...(b.value ? { value: b.value } : {}),
      summary: b.summary,
    })),
    disclaimer: risk.disclaimer || CLINICAL_RISK_DISCLAIMER,
  };
}

/** Собирает структуру одностраничника «Подготовка к визиту». */
export function buildVisitReport(input: VisitReportInput = {}): VisitReport {
  const now = input.now || new Date();
  const rawAge = input.patient?.age;
  const age =
    typeof rawAge === 'number' && Number.isFinite(rawAge) && rawAge > 0 && rawAge < 130 ? Math.round(rawAge) : null;
  const sex: 'male' | 'female' | null =
    input.patient?.sex === 'male' ? 'male' : input.patient?.sex === 'female' ? 'female' : null;
  const heightCm = finitePositive(input.patient?.heightCm);
  const weightKg = finitePositive(input.patient?.weightKg);
  const phaseRaw = input.phase ?? input.pharma?.phase;
  const phase = typeof phaseRaw === 'string' && phaseRaw.trim() ? phaseRaw.trim() : null;
  const lens = resolveHealthAasLens(input.pharma || null);

  const labs = buildLabs(input.labs, input.labInterpretations);
  const prevention = buildPreventionPlan({ labs: input.labs || [], phase: phase || '', now }).filter(
    (p) => p.state === 'overdue',
  );
  const questions = Array.isArray(input.questions)
    ? input.questions.filter((q) => q && typeof q.text === 'string' && q.text.trim() !== '')
    : [];

  return {
    schema: VISIT_REPORT_SCHEMA,
    date: localIsoDate(now),
    generatedAt: now.toISOString(),
    patient: { age, sex, heightCm, weightKg, phase, lens },
    complaints: buildComplaints(input.diaryEntries, now),
    medications: {
      preparations: normalizeMedItems(input.preparations),
      medications: normalizeMedItems(input.medications),
      supplements: normalizeMedItems(input.supplements),
    },
    labs,
    prevention: { overdue: prevention },
    risk: buildRiskSummary(input.risk),
    questions,
    disclaimer: VISIT_REPORT_DISCLAIMER,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Текстовое и HTML-представления
// ─────────────────────────────────────────────────────────────────────────────

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 100) return String(Math.round(v));
  if (abs >= 10) return String(Math.round(v * 10) / 10);
  return String(Math.round(v * 100) / 100);
}

function ageRu(age: number | null): string {
  return age != null ? `${age} ${ruForm(age, AGE_FORMS)}` : '—';
}

function sexRu(sex: 'male' | 'female' | null): string {
  return sex === 'male' ? 'мужской' : sex === 'female' ? 'женский' : '—';
}

function medLine(it: VisitReportMedicationItem): string {
  return it.detail ? `${it.name} (${it.detail})` : it.name;
}

const VISIT_REPORT_CSS = `
:root{color-scheme:light}
*{box-sizing:border-box}
html,body{background:#ffffff;color:#111827}
body{margin:0;padding:20px;font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
main.vr{max-width:840px;margin:0 auto}
.vr h1{font-size:20px;line-height:1.2;margin:0 0 4px;color:#111827}
.vr h2{font-size:14px;line-height:1.3;margin:16px 0 6px;padding-bottom:3px;border-bottom:1px solid #d1d5db;color:#111827;break-after:avoid}
.vr p{margin:4px 0}
.vr-meta{font-size:12px;color:#374151}
.vr-grid{display:flex;flex-wrap:wrap;gap:2px 20px;font-size:12px;margin:2px 0 4px}
.vr-muted{font-size:11.5px;color:#4b5563}
.vr-empty{font-size:12px;color:#4b5563}
.vr-list{margin:4px 0 0;padding-left:18px}
.vr-list li{margin:2px 0}
.vr-table{width:100%;border-collapse:collapse;font-size:12px;margin-top:4px}
.vr-table th,.vr-table td{border:1px solid #d1d5db;padding:4px 6px;text-align:left;vertical-align:top}
.vr-table th{background:#f3f4f6;font-weight:600}
.vr-code{font-size:10.5px;color:#4b5563}
.vr-st-critical_high{color:#991b1b;font-weight:700}
.vr-st-high,.vr-st-low{color:#92400e;font-weight:600}
.vr-block{border:1px solid #d1d5db;border-radius:6px;padding:6px 8px;margin:4px 0;break-inside:avoid}
.vr-block-title{font-weight:700}
.vr-note{font-size:11px;color:#4b5563;margin-top:14px;border-top:1px solid #e5e7eb;padding-top:6px}
@media print{body{padding:0;background:#ffffff;color:#000000}main.vr{max-width:none}.vr h1,.vr h2{color:#000000}.vr-note{color:#000000}tr,li,.vr-block{break-inside:avoid}@page{margin:12mm}}
@media (prefers-color-scheme:dark){html,body{background:#ffffff;color:#111827}}
`;

/**
 * Автономный HTML для печати/PDF: без внешних ресурсов, все строки экранированы,
 * печать — белый фон и чёрный текст независимо от тёмной темы браузера.
 */
export function renderVisitReportHtml(report: VisitReport): string {
  const p = report.patient;
  const meds = report.medications;

  const medList = (title: string, items: VisitReportMedicationItem[]): string =>
    items.length > 0
      ? `<p><b>${esc(title)}:</b> ${esc(items.map(medLine).join('; '))}</p>`
      : `<p><b>${esc(title)}:</b> <span class="vr-muted">нет данных</span></p>`;

  const complaintLines: string[] = [];
  if (report.complaints.zones.length > 0) {
    complaintLines.push(
      `<li><b>Зоны боли за ${esc(report.complaints.windowDays)} дней:</b> ${esc(
        report.complaints.zones
          .map((z) => `${z.label} — средняя ${fmtNum(z.avg)}/10, пик ${fmtNum(z.max)}/10, ${z.days} дн.`)
          .join('; '),
      )}</li>`,
    );
  }
  if (report.complaints.symptoms.length > 0) {
    complaintLines.push(
      `<li><b>Симптомы за ${esc(report.complaints.windowDays)} дней:</b> ${esc(
        report.complaints.symptoms
          .map((s) => `${s.name} — ${s.count} дн., макс. ${fmtNum(s.maxSeverity)}/5, последняя ${s.lastDate}`)
          .join('; '),
      )}</li>`,
    );
  }

  const labsBlock =
    report.labs.items.length > 0
      ? `<table class="vr-table" data-visit-section="labs-table">
<thead><tr><th>Маркер</th><th>Значение</th><th>Дата</th><th>Панель</th><th>Статус</th></tr></thead>
<tbody>${report.labs.items
          .map(
            (it) =>
              `<tr data-status="${esc(it.status)}"><td>${esc(it.name)} <span class="vr-code">${esc(it.code)}</span></td><td>${esc(
                fmtNum(it.value),
              )}${it.unit ? ` ${esc(it.unit)}` : ''}</td><td>${esc(it.date || '—')}</td><td>${esc(
                it.panelLabel || '—',
              )}</td><td class="vr-st-${esc(it.status)}">${esc(LAB_STATUS_RU[it.status] || it.status)}</td></tr>`,
          )
          .join('')}</tbody>
</table>`
      : report.labs.totalMarkers === 0
        ? `<p class="vr-empty">Анализов нет — отклонений показать нечего.</p>`
        : `<p class="vr-empty">Отклонений вне нормы нет.</p>`;

  const preventionBlock =
    report.prevention.overdue.length > 0
      ? `<ul class="vr-list">${report.prevention.overdue
          .map(
            (it) =>
              `<li><b>${esc(it.title)}</b> — ${esc(it.detail)}${it.dueDate ? ` · срок ${esc(it.dueDate)}` : ''}</li>`,
          )
          .join('')}</ul>`
      : `<p class="vr-empty">Просроченной профилактики нет.</p>`;

  const riskBlock = report.risk
    ? `<div>${report.risk.blocks
        .map(
          (b) =>
            `<div class="vr-block" data-risk-status="${esc(b.status)}"><span class="vr-block-title">${esc(b.title)}</span> — ${esc(
              RISK_STATUS_RU[b.status] || b.status,
            )}${b.value ? ` · <b>${esc(b.value)}</b>` : ''}<br><span class="vr-muted">${esc(b.summary)}</span></div>`,
        )
        .join('')}</div><p class="vr-muted">${esc(report.risk.disclaimer)}</p>`
    : `<p class="vr-empty">Клинические шкалы не рассчитаны — нет входных данных.</p>`;

  const questionsBlock =
    report.questions.length > 0
      ? `<ol class="vr-list">${report.questions
          .map(
            (q) =>
              `<li data-q-source="${esc(q.source)}"><b>${esc(q.text)}</b><br><span class="vr-muted">${esc(
                VISIT_QUESTION_STATUS_LABELS[q.status] || q.status,
              )} · P${esc(q.priority)} · ${esc(q.reason)}</span></li>`,
          )
          .join('')}</ol>`
      : `<p class="vr-empty">Вопросы врачу не добавлены.</p>`;

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Подготовка к визиту — ${esc(report.date)}</title>
<style>${VISIT_REPORT_CSS}</style>
</head>
<body>
<main class="vr" data-visit-report="he.health.visit.v1">
<header>
<h1>Подготовка к визиту</h1>
<p class="vr-meta">Дата: ${esc(report.date)} · сформировано: ${esc(report.generatedAt)}</p>
</header>

<section data-visit-section="patient">
<h2>Пациент и контекст</h2>
<div class="vr-grid">
<span>Возраст: <b>${esc(ageRu(p.age))}</b></span>
<span>Пол: <b>${esc(sexRu(p.sex))}</b></span>
<span>Рост/вес: <b>${p.heightCm != null ? `${esc(p.heightCm)} см` : '—'} / ${
    p.weightKg != null ? `${esc(p.weightKg)} кг` : '—'
  }</b></span>
<span>Фаза: <b>${esc(p.phase || '—')}</b></span>
</div>
<p><b>Линза ААС:</b> ${esc(p.lens.label)} — ${esc(p.lens.detail)}</p>
</section>

<section data-visit-section="complaints">
<h2>Жалобы и эпизоды за ${esc(report.complaints.windowDays)} дней</h2>
${
  complaintLines.length > 0
    ? `<ul class="vr-list">${complaintLines.join('')}</ul><p class="vr-muted">Дней с болью: ${esc(
        report.complaints.daysWithPain,
      )}.</p>`
    : `<p class="vr-empty">Записей о боли и симптомах за ${esc(report.complaints.windowDays)} дней нет.</p>`
}
</section>

<section data-visit-section="medications">
<h2>Текущие препараты, лекарства и БАД</h2>
${medList('Препараты', meds.preparations)}
${medList('Лекарства', meds.medications)}
${medList('БАД', meds.supplements)}
</section>

<section data-visit-section="labs">
<h2>Последние анализы вне нормы</h2>
<p class="vr-muted">Последний бланк: ${esc(report.labs.date || 'нет данных')} · маркеров: ${esc(
    report.labs.totalMarkers,
  )} · вне нормы: ${esc(report.labs.outOfRange)} · критических: ${esc(report.labs.critical)}</p>
${labsBlock}
</section>

<section data-visit-section="prevention">
<h2>Просроченная профилактика</h2>
${preventionBlock}
</section>

<section data-visit-section="risk">
<h2>Клинические риск-скоры (сводка)</h2>
${riskBlock}
</section>

<section data-visit-section="questions">
<h2>Вопросы врачу</h2>
${questionsBlock}
</section>

<p class="vr-note">${esc(report.disclaimer)}<br>BodyBuildHealth · сформировано ${esc(
    report.generatedAt,
  )} · офлайн, без внешних ресурсов</p>
</main>
</body>
</html>`;
}

/** Текстовая версия отчёта для копирования/фолбэка (без HTML-разметки). */
export function visitReportToText(report: VisitReport): string {
  const lines: string[] = [];
  const p = report.patient;
  lines.push(`ПОДГОТОВКА К ВИЗИТУ — ${report.date}`);
  lines.push('');
  lines.push('ПАЦИЕНТ И КОНТЕКСТ');
  lines.push(`Возраст: ${ageRu(p.age)}; пол: ${sexRu(p.sex)}`);
  lines.push(
    `Рост/вес: ${p.heightCm != null ? `${p.heightCm} см` : '—'} / ${p.weightKg != null ? `${p.weightKg} кг` : '—'}`,
  );
  lines.push(`Фаза: ${p.phase || '—'}; линза ААС: ${p.lens.label} — ${p.lens.detail}`);
  lines.push('');

  lines.push(`ЖАЛОБЫ И ЭПИЗОДЫ ЗА ${report.complaints.windowDays} ДНЕЙ`);
  if (report.complaints.zones.length > 0) {
    lines.push(
      `Зоны боли: ${report.complaints.zones
        .map((z) => `${z.label} — средняя ${fmtNum(z.avg)}/10, пик ${fmtNum(z.max)}/10, ${z.days} дн.`)
        .join('; ')}`,
    );
  }
  if (report.complaints.symptoms.length > 0) {
    lines.push(
      `Симптомы: ${report.complaints.symptoms
        .map((s) => `${s.name} — ${s.count} дн., макс. ${fmtNum(s.maxSeverity)}/5, последняя ${s.lastDate}`)
        .join('; ')}`,
    );
  }
  if (report.complaints.zones.length === 0 && report.complaints.symptoms.length === 0) {
    lines.push('— (записей нет)');
  } else {
    lines.push(`Дней с болью: ${report.complaints.daysWithPain}`);
  }
  lines.push('');

  lines.push('ТЕКУЩИЕ ПРЕПАРАТЫ, ЛЕКАРСТВА И БАД');
  const pushMeds = (title: string, items: VisitReportMedicationItem[]) => {
    lines.push(`${title}: ${items.length > 0 ? items.map(medLine).join('; ') : 'нет данных'}`);
  };
  pushMeds('Препараты', report.medications.preparations);
  pushMeds('Лекарства', report.medications.medications);
  pushMeds('БАД', report.medications.supplements);
  lines.push('');

  lines.push('ПОСЛЕДНИЕ АНАЛИЗЫ ВНЕ НОРМЫ');
  lines.push(
    `Последний бланк: ${report.labs.date || 'нет данных'}; маркеров: ${report.labs.totalMarkers}; вне нормы: ${report.labs.outOfRange}; критических: ${report.labs.critical}`,
  );
  if (report.labs.items.length > 0) {
    for (const it of report.labs.items) {
      lines.push(
        `- ${it.name} (${it.code}): ${fmtNum(it.value)}${it.unit ? ` ${it.unit}` : ''} · ${
          it.date || 'дата —'
        } · ${LAB_STATUS_RU[it.status] || it.status}${it.panelLabel ? ` · ${it.panelLabel}` : ''}`,
      );
    }
  } else {
    lines.push(report.labs.totalMarkers === 0 ? '— анализов нет' : '— отклонений вне нормы нет');
  }
  lines.push('');

  lines.push('ПРОСРОЧЕННАЯ ПРОФИЛАКТИКА');
  if (report.prevention.overdue.length > 0) {
    for (const it of report.prevention.overdue) {
      lines.push(`- ${it.title}: ${it.detail}${it.dueDate ? ` · срок ${it.dueDate}` : ''}`);
    }
  } else {
    lines.push('— просроченной профилактики нет');
  }
  lines.push('');

  lines.push('КЛИНИЧЕСКИЕ РИСК-СКОРЫ (СВОДКА)');
  if (report.risk && report.risk.blocks.length > 0) {
    for (const b of report.risk.blocks) {
      lines.push(
        `- ${b.title}: ${RISK_STATUS_RU[b.status] || b.status}${b.value ? ` · ${b.value}` : ''} — ${b.summary}`,
      );
    }
    lines.push(report.risk.disclaimer);
  } else {
    lines.push('— клинические шкалы не рассчитаны');
  }
  lines.push('');

  lines.push('ВОПРОСЫ ВРАЧУ');
  if (report.questions.length > 0) {
    for (const q of report.questions) {
      lines.push(`- [${VISIT_QUESTION_STATUS_LABELS[q.status] || q.status} · P${q.priority}] ${q.text} (${q.reason})`);
    }
  } else {
    lines.push('— вопросы не добавлены');
  }
  lines.push('');
  lines.push(report.disclaimer);
  lines.push(`BodyBuildHealth · сформировано ${report.generatedAt}`);
  return lines.join('\n');
}
