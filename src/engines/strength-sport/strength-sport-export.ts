/**
 * strength-sport-export.ts — экспорт плана Стронг+ТА (порт pl-export, изолированно)
 * CSV/HTML печать + текстовый отчёт + бинарный XLSX (SheetJS) с HTML-XLS фолбэком.
 * Волна 21 (F-7): в HTML-печати упражнение из суперсета получает компактную пометку
 * «⛓ суперсет A» (метка по порядку групп сессии); CSV (16 колонок) и XLSX не меняются.
 */
import type { StrengthSportPlan, StrengthSportSession, StrengthSportWeek } from './strength-sport.types';
import { buildWLMeetPlan } from './strength-sport-attempts.engine';
import { buildSMEventPlan, SM_EVENT_LABEL, type SMStrategy } from './strength-sport-strongman-attempts.engine';
import { basePmFor } from './strength-sport-pool.engine';
import { CONTEST_FORMAT_RU } from './strength-sport-contest.types';
import { SM_SIMULATOR_NOTE } from './strength-sport-contest-simulator.engine';
import { isIsoDate, localIsoDate, parseLocalIsoDate } from '../../core/local-date';
import { saveBlobApk, saveCsvApk, saveTextFileApk } from '../../core/apk-share';
import { sessionDateFor } from './strength-sport-ta-dates.engine';
import { strongmanCessationSummary, taperCessationSummary } from './strength-sport-taper.engine';
import { exerciseWhy } from './strength-sport-exercise-why';
import { normalizeSupersetGroup, supersetGroupOrder } from './strength-sport-supersets.engine';
import { taMethodologyRows, type TaMethodologyMode } from './strength-sport-ta-methodology';
import { escCsv } from './strength-sport-log-export.engine';
import { formatPlanSourceText } from './strength-sport-plan-source.engine';
import {
  buildStrengthPlanExplanations,
  type StrengthSportExplanationNode,
} from './strength-sport-plan-explanations.engine';
import {
  evidenceTagText,
  EVIDENCE_LEVEL_RU,
  EVIDENCE_TAPER,
  EVIDENCE_OPENER,
  EVIDENCE_WEIGHT_CUT,
  EVIDENCE_BAR_PATH,
  EVIDENCE_POSE,
} from './strength-sport-evidence';
import { buildStrengthSportPedContext, formatPedContextText } from './strength-sport-ped-context.engine';
import * as XLSXNS from 'xlsx';
const XLSX: any = (XLSXNS as any).default || XLSXNS;

function escHtml(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Волна 2A (TP-M-6): подпись режима мастера для печати/XLSX/дайджеста (только при наличии поля). */
function workModeLabelSS(plan: StrengthSportPlan): string | null {
  const wm = (plan.inputSnapshot as any)?.workMode;
  if (wm === 'quick') return 'Быстрый';
  if (wm === 'normal') return 'Обычный';
  if (wm === 'pro') return 'Про';
  return null;
}

interface PedExportContext {
  pedCtx: ReturnType<typeof buildStrengthSportPedContext>;
  fullText: string;
  shortText: string;
}

/**
 * W6C: единый ПЭД-контекст для экспорта (печать/XLSX/дайджест/Telegram).
 * null — если в inputSnapshot нет ни веществ профиля (peds), ни pedContext.
 * Строится тем же движком; названия профильных веществ и дозы не выводятся.
 */
function buildPedExportContext(plan: StrengthSportPlan): PedExportContext | null {
  const snap: any = plan?.inputSnapshot || {};
  const hasPeds = Array.isArray(snap.peds) && snap.peds.length > 0;
  if (!hasPeds && !snap.pedContext) return null;
  const substances = Array.isArray(snap.peds)
    ? snap.peds.filter((x: unknown): x is string => typeof x === 'string')
    : [];
  const pedCtx = buildStrengthSportPedContext({
    substances,
    phase: snap.pedContext?.phase,
    contested: snap.pedContext?.contested === true,
  });
  return {
    pedCtx,
    fullText: formatPedContextText(pedCtx, 'full'),
    shortText: formatPedContextText(pedCtx, 'short'),
  };
}

/** Полный ПЭД-текст + нейтральная строка статуса (mrvMult = 1.00; дозы не назначаются). */
function pedExportFullText(ped: PedExportContext): string {
  const statusLine = ped.shortText.split('\n').pop() || '';
  return statusLine ? `${ped.fullText}\n${statusLine}` : ped.fullText;
}

/** Волна 2A (TP-C-10): краткая строка происхождения (+ режим мастера) для дайджеста/Telegram. */
function buildProvenanceShareText(plan: StrengthSportPlan): string {
  const lines = [formatPlanSourceText(plan.source)];
  const wm = workModeLabelSS(plan);
  if (wm) lines.push(`Режим мастера: ${wm}`);
  const pedExport = buildPedExportContext(plan);
  if (pedExport) {
    const noticeIds = pedExport.pedCtx.notices.filter((n) => n.id !== 'PED-R17').map((n) => n.id);
    const shortLine = pedExport.shortText.replace(/\n/g, ' | ');
    lines.push(`ПЭД-контекст: ${shortLine}${noticeIds.length ? ` · ID предупреждений: ${noticeIds.join(', ')}` : ''}`);
  }
  return lines.join('\n');
}

// ——— W5C (E2/§3.5): пояснения L0–L3 в печати и XLSX (additive) ———

const EXPLANATION_LEVEL_RU: Record<string, string> = {
  plan: 'L0 · план',
  week: 'L1 · неделя',
  day: 'L2 · день',
  exercise: 'L3 · упражнение',
  set: 'L4 · сет/вес',
  source: 'L5 · источник',
};

const EXPLANATION_UNCERTAINTY_RU: Record<string, string> = {
  expert: 'экспертная оценка/методика',
  heuristic: 'эвристика',
  no_data: 'нет данных',
  derived: 'производное (расчёт)',
};

const EXPLANATION_ENGINE_MAX_NODES = 300;
const MAX_PRINT_EXPLANATION_ENTRIES = 160;
const MAX_XLSX_EXPLANATION_ROWS = 150;
const MAX_XLSX_EXPLANATION_CELL = 30000;

function explanationEvidenceLevelRu(level: string | undefined | null): string {
  if (!level || level === 'no_data') return 'нет данных';
  const ru = (EVIDENCE_LEVEL_RU as Record<string, string>)[level];
  return ru || level;
}

function explanationSourceCell(node: StrengthSportExplanationNode): string {
  const src = (Array.isArray(node.source) ? node.source : []).map((s) => String(s ?? '').trim()).filter(Boolean);
  return src.length ? src.join('; ') : 'источник не указан';
}

function explanationMetaText(node: StrengthSportExplanationNode): string {
  const parts = [`уровень доказательности: ${explanationEvidenceLevelRu(node.evidence?.level)}`];
  const unc = node.uncertainty?.level;
  if (unc) parts.push(`уверенность: ${EXPLANATION_UNCERTAINTY_RU[unc] || unc}`);
  if (node.handEdited === true) parts.push('изменено вручную');
  if (node.provenance === 'trace') parts.push('происхождение: decisionTrace');
  else if (node.provenance === 'manual') parts.push('происхождение: ручная правка');
  else if (node.provenance === 'derived') parts.push('происхождение: расчёт по полям плана');
  return parts.join(' · ');
}

function explanationDetailsCell(node: StrengthSportExplanationNode): string {
  const lines = [
    ...(Array.isArray(node.details) ? node.details : []),
    ...(Array.isArray(node.dataGaps) ? node.dataGaps.map((g) => `Пробел: ${g}`) : []),
  ]
    .map((s) => String(s ?? '').trim())
    .filter(Boolean);
  const text = lines.join('\n');
  return text.length > MAX_XLSX_EXPLANATION_CELL ? `${text.slice(0, MAX_XLSX_EXPLANATION_CELL)}…` : text;
}

interface ExplanationSelection {
  nodes: StrengthSportExplanationNode[];
  engineTruncated: boolean;
  totalUniqueExercises: number;
  skippedExercises: number;
}

/**
 * Отбор узлов L0–L3 для экспорта: L0 один, L1 все недели (в пределах бюджета),
 * L2 все дни (в пределах бюджета), L3 — уникальные exerciseId (первое вхождение),
 * без дублей повторяющихся упражнений по неделям/дням. Детерминированно; при
 * любой ошибке движка возвращает пустой список (экспорт не падает).
 */
function selectExplanationNodesForExport(plan: StrengthSportPlan, maxEntries: number): ExplanationSelection {
  try {
    const all = buildStrengthPlanExplanations(plan, plan.inputSnapshot, {
      includeSets: false,
      maxNodes: EXPLANATION_ENGINE_MAX_NODES,
    });
    const engineTruncated = all.some((n) =>
      (Array.isArray(n.dataGaps) ? n.dataGaps : []).some((g) => String(g).includes('maxNodes')),
    );
    const planNodes = all.filter((n) => n.level === 'plan').slice(0, 1);
    const weekNodes = all.filter((n) => n.level === 'week');
    const dayNodes = all.filter((n) => n.level === 'day');
    const seenExercise = new Set<string>();
    const uniqueExerciseNodes: StrengthSportExplanationNode[] = [];
    for (const n of all) {
      if (n.level !== 'exercise') continue;
      const key = String(n.ref?.exerciseId || n.id);
      if (!key || seenExercise.has(key)) continue;
      seenExercise.add(key);
      uniqueExerciseNodes.push(n);
    }
    const budget = Math.max(0, Math.floor(maxEntries));
    const exReserve = Math.min(30, uniqueExerciseNodes.length);
    const coreBudget = Math.max(0, budget - planNodes.length - exReserve);
    const weeksTaken = weekNodes.slice(0, coreBudget);
    const daysTaken = dayNodes.slice(0, Math.max(0, coreBudget - weeksTaken.length));
    const used = planNodes.length + weeksTaken.length + daysTaken.length;
    const exercisesTaken = uniqueExerciseNodes.slice(0, Math.max(0, budget - used));
    const nodes = [...planNodes, ...weeksTaken, ...daysTaken, ...exercisesTaken];
    return {
      nodes,
      engineTruncated,
      totalUniqueExercises: uniqueExerciseNodes.length,
      skippedExercises: uniqueExerciseNodes.length - exercisesTaken.length,
    };
  } catch {
    return { nodes: [], engineTruncated: false, totalUniqueExercises: 0, skippedExercises: 0 };
  }
}

/** Секция печати «Пояснения и источники» (data-print="explanations"); пустая строка при сбое движка. */
function buildPrintExplanationsSection(plan: StrengthSportPlan): string {
  try {
    const sel = selectExplanationNodesForExport(plan, MAX_PRINT_EXPLANATION_ENTRIES);
    if (!sel.nodes.length) return '';
    const planNode = sel.nodes.find((n) => n.level === 'plan');
    const weekNodes = sel.nodes.filter((n) => n.level === 'week');
    const dayNodes = sel.nodes.filter((n) => n.level === 'day');
    const exerciseNodes = sel.nodes.filter((n) => n.level === 'exercise');
    const parts: string[] = [];
    parts.push(
      `<div style="font-weight:800;color:#1f2937;font-size:14px;margin-bottom:4px">Пояснения и источники (L0–L3)</div>`,
      `<div style="font-size:10.5px;color:#64748b;margin-bottom:6px">Пояснения собраны движком из полей плана и inputSnapshot; указаны источник и уровень доказательности; это не медицинская рекомендация.</div>`,
    );
    if (planNode) {
      const details = (Array.isArray(planNode.details) ? planNode.details : []).slice(0, 3);
      parts.push(
        `<div data-explain-level="plan" data-explain-id="${escHtml(planNode.id)}" style="margin:6px 0;padding:8px 10px;border:1px solid #e2e8f0;border-radius:8px;background:#fff">` +
          `<div style="font-weight:800">${escHtml(planNode.title)}</div>` +
          `<div>${escHtml(planNode.summary)}</div>` +
          details.map((d) => `<div>• ${escHtml(d)}</div>`).join('') +
          `<div style="color:#475569;font-size:10.5px">${escHtml(explanationMetaText(planNode))}</div>` +
          `<div style="color:#64748b;font-size:10.5px">Источник: ${escHtml(explanationSourceCell(planNode))}</div>` +
          `</div>`,
      );
    }
    if (weekNodes.length) {
      parts.push(
        `<div style="font-weight:800;margin-top:6px">L1 · недели (${weekNodes.length})</div>` +
          weekNodes
            .map(
              (n) =>
                `<div data-explain-level="week" data-explain-id="${escHtml(n.id)}" style="margin:2px 0 2px 8px">• <b>${escHtml(n.title)}</b> — ${escHtml(n.summary)} <span style="color:#64748b;font-size:10.5px">[${escHtml(explanationEvidenceLevelRu(n.evidence?.level))}${n.uncertainty?.level ? ` · ${escHtml(EXPLANATION_UNCERTAINTY_RU[n.uncertainty.level] || n.uncertainty.level)}` : ''}]</span></div>`,
            )
            .join(''),
      );
    }
    if (dayNodes.length) {
      parts.push(
        `<div style="font-weight:800;margin-top:6px">L2 · дни (${dayNodes.length})</div>` +
          dayNodes
            .map(
              (n) =>
                `<div data-explain-level="day" data-explain-id="${escHtml(n.id)}" style="margin:2px 0 2px 8px">• <b>${escHtml(n.title)}</b> — ${escHtml(n.summary)} <span style="color:#64748b;font-size:10.5px">[${escHtml(explanationEvidenceLevelRu(n.evidence?.level))}${n.uncertainty?.level ? ` · ${escHtml(EXPLANATION_UNCERTAINTY_RU[n.uncertainty.level] || n.uncertainty.level)}` : ''}]</span></div>`,
            )
            .join(''),
      );
    }
    if (exerciseNodes.length) {
      parts.push(
        `<div style="font-weight:800;margin-top:6px">L3 · упражнения (уникальные: ${exerciseNodes.length})</div>` +
          exerciseNodes
            .map((n) => {
              const src = (Array.isArray(n.source) ? n.source : []).filter(Boolean);
              const srcText = src.length
                ? `${src.slice(0, 2).join('; ')}${src.length > 2 ? `; … ещё ${src.length - 2}` : ''}`
                : 'источник не указан';
              return (
                `<div data-explain-level="exercise" data-explain-id="${escHtml(n.id)}" style="margin:4px 0 4px 8px;padding:6px 8px;border:1px solid #eef2f7;border-radius:6px;background:#fff">` +
                `<div><b>${escHtml(n.title)}</b> <span style="color:#64748b;font-size:10.5px">[${escHtml(explanationEvidenceLevelRu(n.evidence?.level))}${n.uncertainty?.level ? ` · ${escHtml(EXPLANATION_UNCERTAINTY_RU[n.uncertainty.level] || n.uncertainty.level)}` : ''}]</span></div>` +
                `<div>${escHtml(n.summary)}</div>` +
                `<div style="color:#64748b;font-size:10.5px">Источник: ${escHtml(srcText)}</div>` +
                `</div>`
              );
            })
            .join(''),
      );
    }
    const gaps: string[] = [];
    const seenGaps = new Set<string>();
    for (const n of sel.nodes) {
      for (const raw of Array.isArray(n.dataGaps) ? n.dataGaps : []) {
        const g = String(raw ?? '').trim();
        if (!g || seenGaps.has(g)) continue;
        seenGaps.add(g);
        gaps.push(g);
      }
    }
    if (gaps.length) {
      const shown = gaps.slice(0, 5);
      parts.push(
        `<div data-print="explanations-gaps" style="margin-top:6px;color:#64748b;font-size:10.5px">Пробелы/ограничения: ${escHtml(shown.join('; '))}${gaps.length > shown.length ? `; … ещё ${gaps.length - shown.length}` : ''}</div>`,
      );
    }
    if (sel.skippedExercises > 0) {
      parts.push(
        `<div data-print="explanations-truncated" style="margin-top:4px;color:#64748b;font-size:10.5px">Показаны ${exerciseNodes.length} из ${sel.totalUniqueExercises} уникальных упражнений — полный список в XLSX и в «Почему?» плана.</div>`,
      );
    }
    if (sel.engineTruncated) {
      parts.push(
        `<div style="margin-top:4px;color:#64748b;font-size:10.5px">Движок обрезал список пояснений по лимиту узлов (${EXPLANATION_ENGINE_MAX_NODES}); часть пояснений не показана.</div>`,
      );
    }
    return `<section data-print="explanations" style="margin:12px 0;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:11px;line-height:1.5;color:#334155">${parts.join('')}</section>`;
  } catch {
    return '';
  }
}

interface ExplanationTableRows {
  header: string[];
  rows: string[][];
}

const EXPLANATION_XLSX_HEADER = ['Уровень', 'Название', 'Кратко', 'Детали', 'Источник', 'Уровень доказательности'];

/** Строки листа/таблицы «Пояснения» (L0–L3, ≤150 строк, без формульной обработки — её делают вызывающие). */
function buildExplanationTableRows(plan: StrengthSportPlan): ExplanationTableRows {
  const sel = selectExplanationNodesForExport(plan, MAX_XLSX_EXPLANATION_ROWS);
  const rows = sel.nodes.map((n) => [
    EXPLANATION_LEVEL_RU[n.level] || String(n.level),
    String(n.title ?? ''),
    String(n.summary ?? ''),
    explanationDetailsCell(n),
    explanationSourceCell(n),
    explanationEvidenceLevelRu(n.evidence?.level),
  ]);
  return { header: EXPLANATION_XLSX_HEADER, rows };
}

/** Волна 21 (F-8): пользовательское название блока недели (trim; пустое → ''). */
function weekPhaseTitleSS(w: { phaseTitle?: unknown } | null | undefined): string {
  return w && typeof w.phaseTitle === 'string' ? w.phaseTitle.trim() : '';
}
// P1 (аудит 2026-10): CSV был открыт формульной инъекции Excel. Значение,
// начинающееся с `=`, `+`, `-` или `@`, Excel/Sheets исполняют как формулу —
// имя упражнения вида `=cmd|' /C calc'!A0` выполнялось при открытии файла.
// Префикс `'` гасит исполнение, сохраняя содержимое (прецедент: трен-дневник).
// CSV-экранирование (вкл. обёртку значений с `\r`) — единое из strength-sport-log-export.engine.
const CSV_FORMULA = /^[=+\-@]/;
// Та же защита от формул для строковых ячеек бинарного XLSX: префикс `'`
// гасит исполнение в Excel/Sheets, числа остаются числами.
function escXlsxCell(v: unknown): string | number {
  if (typeof v === 'number') return v;
  const s = String(v ?? '');
  return CSV_FORMULA.test(s) ? `'${s}` : s;
}

export interface StrengthExportRow {
  week: number;
  phase: string;
  day: number;
  date?: string;
  tag: string;
  character: string;
  exercise: string;
  sets: number;
  reps: string;
  weight: number;
  pct: number;
  rir: number;
  tempo: string;
  rest: number;
  comment: string;
  distanceM?: number;
  timeCapS?: number;
  /** Волна 21 (F-7): буквенная метка суперсета сессии (A/B/…; только для печати). */
  supersetLabel?: string;
}

/**
 * Дней в неделю плана: сначала фактический максимум сессий (rolling 3/1 = 6),
 * затем запрошенный слайдер, иначе — фактическое число сессий 1-й недели.
 */
function sessionsPerWeekOf(plan: StrengthSportPlan): number | null {
  const snap = plan.inputSnapshot;
  const actualWeek = Number(snap?.sessionsPerWeekActual);
  if (Number.isInteger(actualWeek) && actualWeek >= 2 && actualWeek <= 6) return actualWeek;
  const requested = Number(snap?.daysPerWeek);
  if (Number.isInteger(requested) && requested >= 2 && requested <= 6) return requested;
  const actual = plan.weeksData?.[0]?.sessions?.length;
  return Number.isInteger(actual) && actual >= 2 && actual <= 6 ? actual : null;
}

/**
 * Дата сессии для экспорта. Приоритет — `sess.date`, который положил builder/цикл:
 * пересчёт по `day` игнорировал реальную дату и для 5-дневки рисовал 5 дней подряд.
 * Без личной даты сетка считается от старта по учебным дням
 * (`sessionDateFor`), а не consecutive `day-1`.
 */
export function sessionDateIso(
  plan: StrengthSportPlan,
  wk: StrengthSportWeek,
  sess: StrengthSportSession,
  startDateOverride?: string,
): string | null {
  // Явно заданный старт (ICS «с новой даты»/экспорт) пересчитывает сетку от
  // override, даже если у сессии уже есть сохранённая sess.date.
  if (typeof startDateOverride === 'string' && isIsoDate(startDateOverride)) {
    return sessionDateFor(startDateOverride, wk.week, sess.day, sessionsPerWeekOf(plan));
  }
  if (typeof sess.date === 'string' && isIsoDate(sess.date)) return sess.date;
  const snapStart = (plan.inputSnapshot as any)?.startDate;
  const start = (typeof snapStart === 'string' && isIsoDate(snapStart) && snapStart) || localIsoDate();
  return sessionDateFor(start, wk.week, sess.day, sessionsPerWeekOf(plan));
}

export function strengthExportRows(plan: StrengthSportPlan): StrengthExportRow[] {
  const rows: StrengthExportRow[] = [];
  const weeksData = Array.isArray(plan?.weeksData) ? plan.weeksData : [];
  for (const wk of weeksData) {
    for (const sess of wk?.sessions || []) {
      const supersetLabelByGroup = new Map<string, string>();
      for (const item of supersetGroupOrder(sess)) supersetLabelByGroup.set(item.group, item.label);
      for (const ex of sess?.exercises || []) {
        const ws0: any = ex.workSets[0];
        const supersetKey = normalizeSupersetGroup(ex.supersetGroup);
        const supersetLabel = supersetKey ? supersetLabelByGroup.get(supersetKey) || undefined : undefined;
        // Planner PRO: посетовые маркеры в комментарий строки (видны в CSV/печати/XLSX/XLS разом).
        // Дедуп: builder уже пишет opener/grip-предупреждения в comment — добавляем только недостающее.
        let comment = ex.comment || '';
        try {
          const sets: any[] = Array.isArray(ex.workSets) ? ex.workSets : [];
          if (sets.some((s) => s && (s as any).rpeCapped) && !comment.includes('RPE-cap'))
            comment = comment ? `${comment} · RPE-cap −2.5%` : 'RPE-cap −2.5%';
          if (sets.some((s) => s && (s as any).opener) && !comment.includes('Opener'))
            comment = comment ? `${comment} · Opener 90% 1×1` : 'Opener 90% 1×1';
        } catch {
          /* no-op */
        }
        rows.push({
          week: wk.week,
          phase: wk.phase,
          day: sess.day,
          date: sessionDateIso(plan, wk, sess) || undefined,
          tag: sess.sessionTag,
          character: sess.character,
          exercise: ex.name,
          sets: ex.sets,
          reps: ex.reps,
          weight: ex.weight,
          pct: ws0?.pct || 0,
          rir: ex.rir,
          tempo: ex.tempo || '',
          rest: ex.restSeconds || 0,
          comment,
          distanceM: ws0?.distanceM,
          timeCapS: ws0?.timeCapS,
          ...(supersetLabel ? { supersetLabel } : {}),
        });
      }
    }
  }
  return rows;
}

export function buildStrengthCsv(plan: StrengthSportPlan): string {
  const header = [
    'Неделя',
    'Фаза',
    'День',
    'Тренировка',
    'Характер',
    'Упражнение',
    'Сеты',
    'Повторы',
    'Вес',
    '%ПМ',
    'RIR',
    'Темп',
    'Отдыхс',
    'Дист',
    'ВремяCap',
    'Комментарий',
  ];
  const rows = strengthExportRows(plan);
  const lines = [header.map(escCsv).join(';')];
  for (const r of rows)
    lines.push(
      [
        r.week,
        r.phase,
        r.day,
        r.tag,
        r.character,
        r.exercise,
        r.sets,
        r.reps,
        r.weight,
        r.pct,
        r.rir,
        r.tempo,
        r.rest,
        r.distanceM || '',
        r.timeCapS || '',
        r.comment,
      ]
        .map(escCsv)
        .join(';'),
    );
  return lines.join('\n');
}

const PHASE_COLOR_SS: Record<string, string> = {
  accumulation: '#0A84FF',
  intensification: '#FF9F0A',
  integration: '#7C3AED',
  peaking: '#FF3B30',
  deload: '#8E8E93',
  transition: '#636366',
  taper: '#30D158',
};
const PHASE_RU_SS: Record<string, string> = {
  accumulation: 'Накопление',
  intensification: 'Интенсиф.',
  integration: 'Интеграция',
  peaking: 'Пик',
  deload: 'Разгр.',
  transition: 'Переход',
  taper: 'Тапер',
};
// Planner PRO P6: алиас вместо дубля таблицы (StrengthUI.PHASE_RU — канон для UI).
export const PHASE_RU = PHASE_RU_SS;

function buildPrintHeader(plan: StrengthSportPlan): string {
  const title = `Стронг+ТА ${escHtml(plan.mode)} ${plan.weeks}нед · ${escHtml(plan.level)}`;
  const hash = (() => {
    try {
      const s = JSON.stringify({ id: plan.id, mode: plan.mode });
      let h = 0;
      for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
      return h.toString(36).slice(0, 6);
    } catch {
      return '';
    }
  })();
  const date = new Date().toLocaleDateString('ru-RU');
  return `<header style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding:16px 20px;background:linear-gradient(135deg, #0A84FF 0%, #30D158 100%);color:#fff;border-radius:14px;margin-bottom:14px;box-shadow:0 4px 16px rgba(10,132,255,0.25)">
    <div style="display:flex;align-items:center;gap:12px"><div style="width:46px;height:46px;border-radius:13px;background:rgba(255,255,255,0.18);display:flex;align-items:center;justify-content:center;font-size:24px;border:1px solid rgba(255,255,255,0.25)">🏋️</div><div><div style="font-size:17px;font-weight:800;letter-spacing:-0.02em">${title}</div><div style="font-size:12px;opacity:0.94;margin-top:2px">BodyBuildHealth · ${date} · ${escHtml(plan.patternId)} · #${hash}</div></div></div>
    <div style="width:72px;height:72px;background:#fff;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:10px;color:#111;text-align:center;line-height:1.3;border:1px solid #e5e7eb;font-weight:700">QR<br/>#${hash}<br/>${escHtml(plan.mode)}</div>
  </header>`;
}

function buildPhaseGantt(plan: StrengthSportPlan): string {
  const total = plan.weeks;
  const weeksData = Array.isArray(plan.weeksData) ? plan.weeksData : [];
  const segs = weeksData.map((w) => {
    const isTaper = (w as any).taper;
    const key = isTaper ? 'taper' : w.phase;
    return { key, phase: key, weeks: 1, color: PHASE_COLOR_SS[key] || '#8E8E93' };
  });
  // группируем подряд одинаковые фазы
  const grouped: { key: string; weeks: number; color: string; label: string }[] = [];
  for (const s of segs) {
    const last = grouped[grouped.length - 1];
    if (last && last.key === s.key) last.weeks++;
    else grouped.push({ key: s.key, weeks: 1, color: s.color, label: PHASE_RU_SS[s.key] || s.key });
  }
  const ganttBar = `<div style="display:flex;height:30px;border-radius:10px;overflow:hidden;border:1px solid #e5e7eb;background:#f9fafb">${grouped.map((g) => `<div style="flex:${g.weeks};background:${g.color};display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:800" title="${escHtml(g.label)} ${g.weeks}нед">${g.weeks >= 2 ? escHtml(g.label) : ''}</div>`).join('')}</div>`;
  const legend = `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">${grouped.map((g) => `<span style="font-size:11px;display:flex;align-items:center;gap:5px;color:#374151"><span style="width:12px;height:12px;border-radius:4px;background:${g.color};display:inline-block"></span>${escHtml(g.label)} ${g.weeks}нед</span>`).join('')}</div>`;
  const weeksRow = `<div style="display:flex;justify-content:space-between;font-size:10px;color:#6b7280;margin-top:5px"><span>Нед 1</span><span>Нед ${total}</span></div>`;
  return `<section class="gantt" style="margin:12px 0;padding:14px 16px;border:1px solid #e5e7eb;border-radius:12px;background:#fff"><div style="font-size:14px;font-weight:800;margin-bottom:8px;letter-spacing:-0.01em">🗓️ Gantt фаз · taper отдельно</div>${ganttBar}${legend}${weeksRow}</section>`;
}

function buildStrengthProSection(snap: any): string {
  // Planner PRO D8: секция из inputSnapshot (билдер кладёт туда весь input 1-в-1). CSV (16 колонок) не тронут.
  try {
    if (!snap || typeof snap !== 'object') return '';
    const parts: string[] = [];
    if (snap.weightClass)
      parts.push(
        `<b>Класс:</b> ${escHtml(snap.weightClass)}${typeof snap.bodyweight === 'number' ? ` · ${escHtml(snap.bodyweight)}кг` : ''}`,
      );
    if (snap.rpeCap) parts.push(`<b>RPE-cap:</b> ${escHtml(snap.rpeCap)}`);
    if (snap.deadliftGrip)
      parts.push(
        `<b>Хват:</b> ${escHtml(snap.deadliftGrip === 'mixed' ? 'разнохват (≥85% — hook/лямки)' : snap.deadliftGrip)}`,
      );
    if (snap.blockModel && snap.blockModel !== 'strong5')
      parts.push(
        `<b>Модель:</b> ${escHtml(snap.blockModel === 'toro4' ? 'Torokhtiy 4-фаз (тапер ×0.65)' : 'Wave/DUP')}`,
      );
    if (snap.autoDeload === false) parts.push('<b>Делоды:</b> выкл');
    if (snap.conditioningDay === false) parts.push('<b>Cond_day:</b> выкл');
    if (snap.openerSingles === true) parts.push('<b>Opener:</b> 90% 1×1 в последнюю неделю');
    if (!parts.length) return '';
    return `<section style="margin:12px 0;padding:12px 14px;border:1px solid #e5e7eb;border-radius:12px;background:#fff"><div style="font-size:14px;font-weight:800;margin-bottom:6px;letter-spacing:-0.01em">🏆 Стронг-PRO</div><div style="font-size:11px;margin:4px 0">${parts.join(' · ')}</div></section>`;
  } catch {
    return '';
  }
}

function buildMedleySection(plan: StrengthSportPlan): string {
  const contestImplements: string[] | null = (() => {
    const c = (plan.inputSnapshot as any)?.contest;
    if (c?.events?.length) {
      const ce = c.events.find((e: any) => e.implements?.length >= 2);
      if (ce) return ce.implements as string[];
    }
    return null;
  })();
  const weeksData = Array.isArray(plan.weeksData) ? plan.weeksData : [];
  const hasMedley =
    weeksData.some((w) =>
      (w?.sessions || []).some((s) =>
        (s?.exercises || []).some(
          (e) => (e.comment || '').includes('Medley') || (e.comment || '').includes('Contest Medley'),
        ),
      ),
    ) || !!contestImplements;
  if (!hasMedley || plan.mode !== 'strongman') {
    // если контест задал implements но medley comment ещё не в плане (короткий цикл) — всё равно секция по контесту
    if (!contestImplements) return '';
  }
  const rows = weeksData
    .flatMap((w) =>
      (w?.sessions || [])
        .filter((s) => s.sessionTag === 'event_day')
        .flatMap((s) =>
          (s?.exercises || []).filter((e) => (e.comment || '').includes('Medley')).map((e) => ({ w, e })),
        ),
    )
    .map(
      ({ w, e }) =>
        `<tr><td style="border:1px solid #e5e7eb;padding:6px 8px;font-size:11px">Н${w.week}${weekPhaseTitleSS(w) ? ` «${escHtml(weekPhaseTitleSS(w))}»` : ''} · ${escHtml(w.phase)}${(w as any).taper ? ' · taper' : ''}</td><td style="border:1px solid #e5e7eb;padding:6px 8px;font-size:11px">${escHtml(e.name)} ${e.weight}кг ${(e.workSets[0] as any)?.distanceM || 20}м cap ${(e.workSets[0] as any)?.timeCapS || 60}с · 90с переход ${(e.comment || '').includes('Contest') ? ' · Contest' : ''} ${contestImplements ? `· implements ${escHtml(contestImplements.join('→'))}` : ''} ${(plan.inputSnapshot as any)?.contest?.events?.find((ev: any) => ev.id === e.id)?.heightCm ? `· ${escHtml(String((plan.inputSnapshot as any).contest.events.find((ev: any) => ev.id === e.id).heightCm))}см` : ''}</td><td style="border:1px solid #e5e7eb;padding:6px 8px;font-size:11px">${escHtml(e.comment || '')}</td></tr>`,
    )
    .join('');
  if (!rows) return '';
  return `<section style="margin:12px 0"><h3 style="font-size:15px;font-weight:800;margin:0 0 8px;letter-spacing:-0.01em">⛓️ Medley цепь — 2+1 (carry+stone)</h3><table style="width:100%;border-collapse:collapse">${`<tr><th style="border:1px solid #ddd;padding:6px 8px;background:#f3f4f6;font-size:11px;text-transform:uppercase;letter-spacing:0.04em">Неделя/фаза</th><th style="border:1px solid #ddd;padding:6px 8px;background:#f3f4f6;font-size:11px;text-transform:uppercase;letter-spacing:0.04em">Ивент (дист · cap)</th><th style="border:1px solid #ddd;padding:6px 8px;background:#f3f4f6;font-size:11px;text-transform:uppercase;letter-spacing:0.04em">Состав цепи</th></tr>`}${rows}</table></section>`;
}

/**
 * Честная секция «Стронг: попытки по ивентам»: каждый ивент карточки контеста
 * (`inputSnapshot.contest.events`) с проекцией попыток от ПМ (`buildSMEventPlan`).
 * Веса подписаны как проекция от ПМ, а не результат; регламент (снаряд/дистанция/
 * cap/ступени/состав medley) — из карточки контеста. Нет контеста — нет секции;
 * ТА-режим не затронут.
 */
function buildStrongmanAttemptsSection(plan: StrengthSportPlan): string {
  if (plan.mode === 'weightlifting') return '';
  const contest = plan.inputSnapshot?.contest;
  if (!contest || !Array.isArray(contest.events) || contest.events.length === 0) return '';
  const strategy: SMStrategy = plan.inputSnapshot?.contestStrategy || 'balanced';
  // Без единого введённого ПМ basePmFor отдаёт плейсхолдеры 60/80/100/120 —
  // печатать их как попытки атлета нельзя: показываем регламент и «нет данных ПМ».
  const hasAnyMax = Object.values(plan.workMax || {}).some((v) => Number.isFinite(Number(v)) && Number(v) > 0);
  const td = (html: string) =>
    `<td style="border:1px solid #e5e7eb;padding:5px 8px;font-size:11px;vertical-align:top">${html}</td>`;
  const th = (label: string) =>
    `<th style="border:1px solid #ddd;padding:6px 8px;background:#f3f4f6;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;text-align:left">${label}</th>`;
  const rows = contest.events
    .map((ev) => {
      const id = String(ev?.id || '');
      const label = SM_EVENT_LABEL[id] || id;
      const reg: string[] = [];
      const format = ev?.format ? CONTEST_FORMAT_RU[ev.format] : '';
      if (format) reg.push(escHtml(format));
      const weight = Number(ev?.weight);
      if (Number.isFinite(weight) && weight > 0) reg.push(`снаряд ${weight}кг`);
      const dist = Number(ev?.distanceM);
      if (Number.isFinite(dist) && dist > 0) reg.push(`${dist}м`);
      const cap = Number(ev?.timeCapS);
      if (Number.isFinite(cap) && cap > 0) reg.push(`cap ${cap}с`);
      const reps = Number(ev?.repsTarget);
      if (Number.isFinite(reps) && reps > 0) reg.push(`${reps} повт`);
      if (ev?.turn === true) reg.push('разворот 180°');
      const height = Number(ev?.heightCm);
      if (Number.isFinite(height) && height > 0) reg.push(`платформа ${height}см`);
      if (Array.isArray(ev?.ladderWeights) && ev.ladderWeights.length)
        reg.push(`ступени ${ev.ladderWeights.map((w) => escHtml(String(w))).join('/')}кг`);
      if (Array.isArray(ev?.implements) && ev.implements.length >= 2)
        reg.push(
          `состав: ${ev.implements.map((sub) => escHtml(SM_EVENT_LABEL[String(sub)] || String(sub))).join(' → ')}`,
        );
      const pm = Number(basePmFor(id, plan.workMax));
      // Регламент старта сильнее класса EVENT_META: лог на повторы не печатается
      // как три попытки «к максимуму».
      const fmtForEngine = (() => {
        const f = String(ev?.format || '');
        if (!f) return undefined;
        if (f === 'max') return 'max' as const;
        if (f === 'medley_distance' || f === 'medley_time' || f === 'carry' || f === 'hold') return 'medley' as const;
        if (f === 'reps_60s' || f === 'reps_75s' || f === 'ladder' || f === 'loading_race') return 'reps' as const;
        return undefined;
      })();
      const attemptPlan =
        hasAnyMax && Number.isFinite(pm) && pm > 0 ? buildSMEventPlan(id, pm, strategy, fmtForEngine) : null;
      // Движок попыток (2026-12) помечает ивенты без кг-попыток (повторы/медли/
      // высота) через attemptsApplicable/formatLines. Поля читаем опционально:
      // в более старой версии движка их нет — тогда печатаем цепочку как раньше.
      const formatPlanned = attemptPlan as { attemptsApplicable?: boolean; formatLines?: string[] } | null;
      const noKgAttempts = formatPlanned?.attemptsApplicable === false;
      const formatLines: string[] = Array.isArray(formatPlanned?.formatLines)
        ? (formatPlanned?.formatLines as string[])
        : [];
      const planParts: string[] = [];
      if (attemptPlan) {
        if (attemptPlan.ladder) {
          // Камни/лестница: план — ступени, а не «три попытки».
          planParts.push(`лестница (проекция): ${attemptPlan.ladder.weights.join(' → ')} кг`);
          planParts.push(`ПМ ${pm}кг · ${escHtml(strategy)}`);
        } else if (noKgAttempts && formatLines.length) {
          for (const line of formatLines) planParts.push(escHtml(line));
          planParts.push(`ПМ ${pm}кг · ${escHtml(strategy)}`);
        } else {
          planParts.push(
            `<b>${attemptPlan.attempts.opener} → ${attemptPlan.attempts.second} → ${attemptPlan.attempts.third} кг</b>`,
          );
          planParts.push(`ПМ ${pm}кг · ${escHtml(strategy)}`);
        }
      } else {
        planParts.push('нет данных ПМ — попытки не рассчитаны');
      }
      const title =
        label === id ? escHtml(label) : `<b>${escHtml(label)}</b> <span style="color:#6b7280">${escHtml(id)}</span>`;
      return `<tr>${td(title)}${td(reg.join(' · ') || '—')}${td(planParts.join('<br/>'))}</tr>`;
    })
    .join('');
  return `<section style="margin:12px 0"><h3 style="font-size:15px;font-weight:800;margin:0 0 4px;letter-spacing:-0.01em">🏗️ Стронг: попытки по ивентам</h3><p style="font-size:10px;color:#6b7280;margin:0 0 8px">Попытки — проекция от ПМ (${escHtml(strategy)}), не результат и не гарантия; не введённый ПМ ивента движок берёт по фолбэку (родственное движение/дефолт), регламент — из карточки контеста.</p><table style="width:100%;border-collapse:collapse"><tr>${th('Ивент')}${th('Регламент')}${th('Попытки (проекция от ПМ)')}</tr>${rows}</table></section>`;
}

/**
 * Секция печати «что / зачем / почему» по уникальным упражнениям плана
 * (порядок первого появления). Все динамические строки — только через escHtml.
 * Нет ни одного упражнения с описанием — пустая строка (секция не печатается).
 */
export function buildExerciseWhySection(plan: StrengthSportPlan): string {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const wk of plan.weeksData || []) {
    for (const sess of wk.sessions || []) {
      for (const ex of sess.exercises || []) {
        const id = String(ex?.id || '').trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const w = exerciseWhy(id);
        if (!w) continue;
        const name = escHtml(ex.name || w.name);
        items.push(
          `<div style="margin:8px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">` +
            `<div style="font-size:13px;font-weight:800;margin-bottom:4px">${name}</div>` +
            `<div style="font-size:11px;margin:2px 0"><b>Что развивает:</b> ${escHtml(w.what)}</div>` +
            `<div style="font-size:11px;margin:2px 0"><b>Зачем в плане:</b> ${escHtml(w.why)}</div>` +
            `<div style="font-size:11px;margin:2px 0"><b>Техника:</b> ${escHtml(w.technique)}</div>` +
            `<div style="font-size:11px;margin:2px 0"><b>Ошибка:</b> ${escHtml(w.mistakes)}</div>` +
            `<div style="font-size:11px;margin:2px 0"><b>Порядок в сессии:</b> ${escHtml(w.order)} · <b>Прогрессия:</b> ${escHtml(w.progression)}</div>` +
            `<div style="font-size:10px;margin:2px 0;color:#6b7280"><b>Источник:</b> ${escHtml(w.source)}</div>` +
            `</div>`,
        );
      }
    }
  }
  if (!items.length) return '';
  return `<section style="margin:12px 0"><h3 style="font-size:15px;font-weight:800;margin:0 0 8px;letter-spacing:-0.01em">Что / зачем / почему: упражнения плана</h3>${items.join('')}</section>`;
}

/**
 * Секция печати «Методика тренинга: что, зачем, почему» по режиму плана
 * (strongman-строка — только для стронга/гибрида). Все строки — через escHtml.
 */
export function buildMethodologySection(mode: string): string {
  const rows = taMethodologyRows(mode as TaMethodologyMode);
  if (!rows.length) return '';
  const items = rows
    .map(
      (r) =>
        `<div style="margin:8px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">` +
        `<div style="font-size:13px;font-weight:800;margin-bottom:4px">${escHtml(r.title)}</div>` +
        `<div style="font-size:11px;margin:2px 0;line-height:1.5">${escHtml(r.body)}</div>` +
        `<div style="font-size:10px;margin:2px 0;color:#6b7280"><b>Источник:</b> ${escHtml(r.source)}</div>` +
        `</div>`,
    )
    .join('');
  return `<section style="margin:12px 0"><h3 style="font-size:15px;font-weight:800;margin:0 0 8px;letter-spacing:-0.01em">Методика тренинга: что, зачем, почему</h3>${items}</section>`;
}

export function buildStrengthPrintHtml(plan: StrengthSportPlan): string {
  const title = `Стронг+ТА ${escHtml(plan.mode)} ${plan.weeks}нед ${escHtml(plan.level)}`;
  const rows = strengthExportRows(plan);
  const header = `<tr>${['Нед', 'Дата', 'Фаза', 'День', 'Тренировка', 'Упражнение', 'Сеты×Повт', 'Вес', '%', 'RIR', 'Темп', 'Отдых', 'Дист', 'Кап', 'Коммент'].map((h) => `<th style="border:1px solid #ddd;padding:6px 8px;background:#0A84FF;color:#fff;font-size:11px;text-transform:uppercase;letter-spacing:0.04em">${escHtml(h)}</th>`).join('')}</tr>`;
  const body = rows
    .map((r) => {
      // Неделю ищем по номеру, а не по индексу массива: weeksData может
      // начинаться не с 1 или иметь пропуски (импорт/кастомный план).
      const wkRow = plan.weeksData.find((w) => Number(w.week) === r.week) as any;
      const wkPhaseTitle = weekPhaseTitleSS(wkRow);
      const phaseCell =
        escHtml(r.phase) + (wkRow?.taper ? ' · taper' : '') + (wkPhaseTitle ? ` · ${escHtml(wkPhaseTitle)}` : '');
      const exerciseCell = escHtml(r.exercise) + (r.supersetLabel ? ` ⛓ суперсет ${escHtml(r.supersetLabel)}` : '');
      return `<tr>${[r.week, escHtml(r.date || ''), phaseCell, r.day, escHtml(r.tag), exerciseCell, `${r.sets}×${escHtml(r.reps)}`, `${r.weight}кг`, r.pct ? `${r.pct}%` : '', r.rir, escHtml(r.tempo), r.rest ? `${r.rest}с` : '', r.distanceM ? `${r.distanceM}м` : '', r.timeCapS ? `${r.timeCapS}с` : '', escHtml(r.comment)].map((v) => `<td style="border:1px solid #e5e7eb;padding:5px 8px;font-size:11px">${v}</td>`).join('')}</tr>`;
    })
    .join('');
  let extra = '';
  try {
    const snap: any = plan.inputSnapshot || {};
    if (plan.mode === 'strongman')
      extra += `<p data-print="sim-note" style="font-size:11px;margin:4px 0"><b>Симулятор стронга:</b> ${escHtml(SM_SIMULATOR_NOTE)}</p>`;
    if (snap.cycleId)
      extra += `<p style="font-size:11px;margin:4px 0"><b>Интернет-цикл:</b> ${escHtml(snap.cycleId)} · ${escHtml(snap.cycleMode || 'faithful')}${snap.cycleMode === 'adapt' ? ' (с гардами ACWR/VBT)' : ' (дословно)'}</p>`;
    if (snap.contest?.events?.length)
      extra += `<p style="font-size:11px;margin:4px 0"><b>Контест:</b> ${snap.contest.events.map((e: any) => escHtml(String(e.id))).join(' + ')}${snap.contest.name ? ` · ${escHtml(snap.contest.name)}` : ''} · ${escHtml(String(snap.contestStrategy || 'balanced'))}</p>`;
    if (snap.weightCutProtocolSS) {
      extra += `<p style="font-size:11px;margin:4px 0"><b>Весогонка ТА:</b> ${escHtml(String(snap.weightCutProtocolSS.targetLossKg))}кг · вода ${escHtml(String(snap.weightCutProtocolSS.waterMode ?? ''))} · Na ${escHtml(String(snap.weightCutProtocolSS.sodiumMode ?? ''))}</p>`;
      // P0-3: весогонка — образовательный блок, не мед. рекомендация и не назначение доз.
      extra += `<p style="font-size:11px;margin:4px 0;padding:6px 8px;background:#fffbeb;border:1px solid #f59e0b;border-radius:8px;color:#92400e;font-weight:700">⚠ Весогонка — образовательная информация, не медицинская рекомендация; дозы не назначаются.</p>`;
    }
    if (snap.weakPoints && snap.weakPoints.length)
      extra += `<p style="font-size:11px;margin:4px 0"><b>Слабые лифты:</b> ${escHtml(snap.weakPoints.join(', '))} · объём ×1.15</p>`;
    const pedExport = buildPedExportContext(plan);
    if (pedExport) {
      extra += `<p data-print="ped-context" style="font-size:11px;margin:4px 0"><b>ПЭД-контекст:</b> ${escHtml(
        pedExportFullText(pedExport),
      ).replace(/\n/g, '<br/>')}</p>`;
    }
    if (snap.competitionDate)
      extra +=
        plan.mode === 'weightlifting'
          ? `<p style="font-size:11px;margin:4px 0"><b>Taper ТА:</b> 10-14д, объём −30…−40%, интенсивность 88-92% (WL_TAPER); ${escHtml(taperCessationSummary((plan.inputSnapshot as any)?.sex))}</p>`
          : `<p style="font-size:11px;margin:4px 0"><b>Taper:</b> Winwood step 8.6д vol -45%; ${escHtml(strongmanCessationSummary((plan.inputSnapshot as any)?.sex))}</p>`;
    if (
      plan.mode === 'weightlifting' &&
      (snap.snatch || plan.workMax.snatch) &&
      (snap.cleanJerk || plan.workMax.cleanJerk)
    ) {
      try {
        // Канон — заявки, уже посчитанные планом (с weighInHours/прогнозом/возрастом);
        // пересчёт только для legacy-планов без wlMeetPlan.
        const existingMeet = (plan as any).wlMeetPlan;
        const meet =
          existingMeet && existingMeet.snatch && existingMeet.cleanJerk
            ? existingMeet
            : buildWLMeetPlan(
                snap.snatch || (plan.workMax.snatch as number),
                snap.cleanJerk || (plan.workMax.cleanJerk as number),
                snap.contestStrategy || 'balanced',
                {
                  bodyweight: snap.bodyweight,
                  sex: snap.sex,
                  age: snap.age,
                  entryTotalKg: snap.entryTotalKg,
                  weighInHours: snap.weightCutProtocolSS?.weighInType === 'same_day_2h' ? 2 : undefined,
                },
              );
        if (meet)
          extra += `<p style="font-size:11px;margin:4px 0"><b>Попытки:</b> рывок ${meet.snatch.opener}/${meet.snatch.second}/${meet.snatch.third} · толчок ${meet.cleanJerk.opener}/${meet.cleanJerk.second}/${meet.cleanJerk.third} · тотал ${meet.total}кг ${meet.sinclair ? `· Sinclair ${meet.sinclair}` : ''}${meet.entryRuleWarning ? ` · ⚠ ${escHtml(String(meet.entryRuleWarning))}` : ''}</p>`;
      } catch {}
    }
  } catch {}
  const medleySection = buildMedleySection(plan);
  const smAttemptsSection = buildStrongmanAttemptsSection(plan);
  const proSection = buildStrengthProSection((plan as any).inputSnapshot);
  const methodologySection = buildMethodologySection(plan.mode);
  const whySection = buildExerciseWhySection(plan);
  const gantt = buildPhaseGantt(plan);
  const headerHtml = buildPrintHeader(plan);
  // P1 (аудит 2026-10): rationale несёт пользовательский текст моста (слабые
  // точки, имя контеста). В HTML он обязан быть экранирован — иначе `<script>`
  // в имени точки исполнялся при печати плана.
  const weeksDataForSummary = Array.isArray(plan.weeksData) ? plan.weeksData : [];
  const rationaleForSummary = Array.isArray(plan.rationale) ? plan.rationale : [];
  const summary = `<div style="margin:10px 0;padding:12px 14px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;font-size:12px;line-height:1.55;color:#1f2937"><b>${title}</b> · ${weeksDataForSummary.map((w) => `Н${w.week}${weekPhaseTitleSS(w) ? ` «${escHtml(weekPhaseTitleSS(w))}»` : ''}:${escHtml(w.phase)}${(w as any).taper ? ' taper' : ''}${w.deload ? ' дел' : ''} ${w.totalSets}сет`).join(' | ')}<br/>Бюджет: ${escHtml(rationaleForSummary.join(' | '))}</div>`;
  // P0-3: водяной знак placeholder-весов в печати (список уже экранируется).
  const placeholderList = plan.usedPlaceholderWorkMax || [];
  const placeholderBanner = placeholderList.length
    ? `<div style="margin:10px 0;padding:10px 12px;background:#fffbeb;border:1px solid #f59e0b;border-radius:10px;color:#92400e;font-size:12px;font-weight:700">⚠ Демо-веса: не введены ПМ: ${escHtml(placeholderList.join(', '))} — план не персональный (placeholder 60/80/100/120).</div>`
    : '';
  // Волна 2A (TP-C-10/TP-M-6): блок «Происхождение» (legacy → честная подпись) + режим мастера.
  const provenanceText = formatPlanSourceText(plan.source);
  const workModeText = workModeLabelSS(plan);
  const provenanceSection = `<section data-print="provenance" style="margin:10px 0;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:11px;line-height:1.5;color:#334155"><div style="font-weight:700;color:#1f2937">Происхождение</div><div>${escHtml(provenanceText)}</div>${workModeText ? `<div><b>Режим мастера:</b> ${escHtml(workModeText)}</div>` : ''}</section>`;
  // P0-5: уровни доказательности порогов/рекомендаций в печати (источник · дизайн · уровень).
  const evidenceLines: string[] = [];
  try {
    const autoEv = (plan as any).autoregulation?.evidence;
    if (autoEv && typeof autoEv === 'object') {
      for (const [k, tag] of Object.entries(autoEv)) {
        if (tag && typeof tag === 'object')
          evidenceLines.push(`<b>${escHtml(String(k))}</b>: ${escHtml(evidenceTagText(tag as any))}`);
      }
    }
  } catch {
    /* no-op */
  }
  for (const tag of [EVIDENCE_TAPER, EVIDENCE_OPENER, EVIDENCE_WEIGHT_CUT, EVIDENCE_BAR_PATH, EVIDENCE_POSE]) {
    evidenceLines.push(escHtml(evidenceTagText(tag)));
  }
  const evidenceSection = `<section data-print="evidence" style="margin:10px 0;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:10.5px;line-height:1.5;color:#475569"><div style="font-weight:700;color:#1f2937;margin-bottom:4px">Уровни доказательности (низкий/эвристика — не автоправка веса; формулировки «оптимально» не норма)</div>${evidenceLines.map((l) => `<div>${l}</div>`).join('')}</section>`;
  // W5C (§3.5): секция «Пояснения и источники» (L0–L3) после существующих блоков; additive.
  const explanationsSection = buildPrintExplanationsSection(plan);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>body{font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif;padding:20px;max-width:1020px;margin:0 auto;color:#111;line-height:1.45} table{border-collapse:collapse;width:100%} table tr:nth-child(even) td{background:#f8fafc} @media print{body{padding:0;max-width:none} header{break-inside:avoid} section.gantt{break-inside:avoid} table{break-inside:auto} tr{break-inside:avoid}}</style></head><body>${headerHtml}${placeholderBanner}${provenanceSection}${gantt}${extra}${smAttemptsSection}${proSection}${medleySection}${methodologySection}${whySection}${evidenceSection}${explanationsSection}${summary}<table>${header}${body}</table><script>window.onload=()=> setTimeout(()=> window.print(), 300)</script></body></html>`;
}

/**
 * Скачивание CSV плана через core/apk-share (native — Documents+Share, web —
 * <a download>). Честный статус для UI: true если выдача не завершилась
 * ошибкой; false — при сбое (не бросает).
 */
export async function downloadStrengthCsv(plan: StrengthSportPlan): Promise<boolean> {
  try {
    const out = await saveCsvApk(`strength_${plan.mode}_${plan.weeks}w.csv`, buildStrengthCsv(plan));
    return out !== 'failed';
  } catch {
    return false;
  }
}

export function buildStrengthXlsxHtml(plan: StrengthSportPlan): string {
  const rows = strengthExportRows(plan);
  const esc = escHtml;
  // P1 (аудит 2026-10): XLS-HTML тоже исполняет формулы Excel — ячейка,
  // начинающаяся с `=`, должна быть погашена префиксом (как в CSV).
  const escCell = (v: string | number) => {
    const t = String(v);
    return esc(CSV_FORMULA.test(t) ? `'${t}` : t);
  };
  const title = `Стронг+ТА ${esc(plan.mode)} ${plan.weeks}нед ${esc(plan.level)} — ${new Date().toLocaleDateString('ru-RU')}`;
  const header = [
    'Неделя',
    'Фаза',
    'День',
    'Тренировка',
    'Характер',
    'Упражнение',
    'Сеты',
    'Повторы',
    'Вес',
    '%ПМ',
    'RIR',
    'Темп',
    'Отдыхс',
    'Дист',
    'ВремяCap',
    'Комментарий',
  ];
  const th = header
    .map(
      (h) =>
        `<th style="background:#0A84FF;color:#fff;font-weight:700;padding:6px;border:1px solid #1e40af">${esc(h)}</th>`,
    )
    .join('');
  const tr = rows
    .map(
      (r) =>
        `<tr>${[r.week, esc(r.phase), r.day, esc(r.tag), esc(r.character), escCell(r.exercise), r.sets, escCell(r.reps), r.weight, r.pct, r.rir, escCell(r.tempo), r.rest, r.distanceM || '', r.timeCapS || '', escCell(r.comment)].map((v, i) => `<td style="padding:4px 6px;border:1px solid #d1d5db;${i === 5 ? 'font-weight:600' : ''}">${v}</td>`).join('')}</tr>`,
    )
    .join('');
  // P0-3: водяной знак placeholder-ПМ в HTML-XLS (тот же список, что в печати; экранируем).
  const placeholderList = Array.isArray(plan.usedPlaceholderWorkMax) ? plan.usedPlaceholderWorkMax : [];
  const watermarkBanner = placeholderList.length
    ? `<div data-xlsx-watermark="1" style="margin:10px 0;padding:10px 12px;background:#fffbeb;border:1px solid #f59e0b;border-radius:8px;color:#92400e;font-weight:700;font-family:Arial">⚠ Демо-веса: не введены ПМ: ${esc(placeholderList.join(', '))} — план не персональный (placeholder 60/80/100/120).</div>`
    : '';
  // Волна 2A (TP-C-10/TP-M-6): происхождение и режим мастера в HTML-XLS (вне таблицы, 16 колонок не тронуты).
  // W6C: ПЭД-контекст (полный текст предупреждений) — только при наличии peds/pedContext.
  const workModeText = workModeLabelSS(plan);
  const pedExport = buildPedExportContext(plan);
  const pedProvenanceHtml = pedExport
    ? `<div data-xlsx-ped-context="1"><b>ПЭД-контекст:</b> ${esc(pedExportFullText(pedExport)).replace(/\n/g, '<br/>')}</div>`
    : '';
  const provenanceHtml = `<div data-xlsx-provenance="1" style="margin:10px 0;padding:8px 10px;border:1px solid #e2e8f0;border-radius:6px;font-family:Arial;font-size:11px;color:#334155"><div><b>Происхождение</b></div><div>${esc(formatPlanSourceText(plan.source))}</div>${workModeText ? `<div><b>Режим мастера:</b> ${esc(workModeText)}</div>` : ''}${pedProvenanceHtml}</div>`;
  // W5C (§3.5): таблица «Пояснения» (L0–L3) в HTML-XLS фолбэке — additive, вне основной 16-колоночной таблицы.
  const explTable = buildExplanationTableRows(plan);
  const explTh = explTable.header
    .map(
      (h) =>
        `<th style="background:#0A84FF;color:#fff;font-weight:700;padding:6px;border:1px solid #1e40af;text-align:left">${esc(h)}</th>`,
    )
    .join('');
  const explTr = explTable.rows
    .map(
      (r) =>
        `<tr>${r.map((v) => `<td style="padding:4px 6px;border:1px solid #d1d5db;white-space:pre-wrap;vertical-align:top">${escCell(v)}</td>`).join('')}</tr>`,
    )
    .join('');
  const explanationsHtml = `<div style="margin:10px 0"><h3 style="font-family:Arial;font-size:13px;margin:0 0 6px">Пояснения (L0–L3)</h3><table data-xlsx-explanations="1" border="1"><tr>${explTh}</tr>${explTr}</table></div>`;
  const weeksCount = Array.isArray(plan.weeksData) ? plan.weeksData.length : 0;
  // Excel-compatible HTML with BOM, meta, column widths and header styles (proper Excel header)
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Strength</x:Name><x:WorksheetOptions><x:DisplayGridlines/><x:Print><x:ValidPrinterInfo/><x:PaperSizeIndex>9</x:PaperSizeIndex></x:Print></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]--><style>table{border-collapse:collapse} th{background:#0A84FF;color:#fff} td{vertical-align:top}</style></head><body><h2 style="font-family:Arial">${title}</h2>${watermarkBanner}${provenanceHtml}${explanationsHtml}<table border="1"><colgroup><col width="50"><col width="80"><col width="50"><col width="90"><col width="60"><col width="180"><col width="40"><col width="60"><col width="60"><col width="50"><col width="40"><col width="80"><col width="60"><col width="50"><col width="60"><col width="220"></colgroup><tr>${th}</tr>${tr}</table><p style="font-size:9px;color:#6b7280">BodyBuildHealth · ${esc(plan.patternId)} · ${weeksCount} нед · ${rows.length} строк</p></body></html>`;
}
/**
 * Бинарный XLSX (SheetJS, как в combat/bb): листы «План» (16 колонок, те же
 * значения, что CSV/HTML-XLS), «Упражнения» (что/зачем/почему, дедуп по id),
 * «Методика» (по режиму плана), «Происхождение» и additive «Пояснения» (L0–L3,
 * ≤150 строк, источники/уровень доказательности). Строковые ячейки проходят
 * формульную защиту.
 */
export function buildStrengthXlsxBuffer(plan: StrengthSportPlan): Uint8Array {
  try {
    const wb = XLSX.utils.book_new();
    // Лист 1: План
    const header = [
      'Неделя',
      'Фаза',
      'День',
      'Тренировка',
      'Характер',
      'Упражнение',
      'Сеты',
      'Повторы',
      'Вес',
      '%ПМ',
      'RIR',
      'Темп',
      'Отдыхс',
      'Дист',
      'ВремяCap',
      'Комментарий',
    ];
    const rows: any[][] = [];
    // P0-3: первая строка-водяной знак placeholder-ПМ (16 колонок, чтобы структура листа
    // оставалась табличной); без placeholder строки/заголовок не меняются.
    const placeholderKeys = Array.isArray(plan.usedPlaceholderWorkMax) ? plan.usedPlaceholderWorkMax : [];
    if (placeholderKeys.length) {
      const wmText = `⚠ Демо-веса: не введены ПМ: ${placeholderKeys.join(', ')} — план не персональный (placeholder 60/80/100/120).`;
      rows.push(Array.from({ length: header.length }, (_, i) => (i === 0 ? escXlsxCell(wmText) : '')));
    }
    rows.push(header.map(escXlsxCell));
    for (const r of strengthExportRows(plan)) {
      rows.push([
        escXlsxCell(r.week),
        escXlsxCell(r.phase),
        escXlsxCell(r.day),
        escXlsxCell(r.tag),
        escXlsxCell(r.character),
        escXlsxCell(r.exercise),
        escXlsxCell(r.sets),
        escXlsxCell(r.reps),
        escXlsxCell(r.weight),
        escXlsxCell(r.pct),
        escXlsxCell(r.rir),
        escXlsxCell(r.tempo),
        escXlsxCell(r.rest),
        escXlsxCell(r.distanceM || ''),
        escXlsxCell(r.timeCapS || ''),
        escXlsxCell(r.comment),
      ]);
    }
    const ws1 = XLSX.utils.aoa_to_sheet(rows);
    ws1['!cols'] = [
      { wch: 8 },
      { wch: 14 },
      { wch: 6 },
      { wch: 14 },
      { wch: 10 },
      { wch: 24 },
      { wch: 6 },
      { wch: 8 },
      { wch: 8 },
      { wch: 6 },
      { wch: 6 },
      { wch: 10 },
      { wch: 8 },
      { wch: 8 },
      { wch: 9 },
      { wch: 34 },
    ];
    XLSX.utils.book_append_sheet(wb, ws1, 'План');
    // Лист 2: Упражнения — уникальные по id, порядок первого появления
    const exHeader = [
      'Упражнение',
      'ID',
      'Семейство',
      'Что развивает',
      'Зачем в плане',
      'Техника',
      'Ошибка',
      'Порядок в сессии',
      'Прогрессия',
      'Источник',
    ];
    const exRows: any[][] = [exHeader.map(escXlsxCell)];
    const seen = new Set<string>();
    for (const wk of plan.weeksData || []) {
      for (const sess of wk.sessions || []) {
        for (const ex of sess.exercises || []) {
          const id = String(ex?.id || '').trim();
          if (!id || seen.has(id)) continue;
          seen.add(id);
          const w = exerciseWhy(id);
          if (!w) continue;
          exRows.push([
            escXlsxCell(ex.name || w.name),
            escXlsxCell(w.id),
            escXlsxCell(w.familyLabel),
            escXlsxCell(w.what),
            escXlsxCell(w.why),
            escXlsxCell(w.technique),
            escXlsxCell(w.mistakes),
            escXlsxCell(w.order),
            escXlsxCell(w.progression),
            escXlsxCell(w.source),
          ]);
        }
      }
    }
    const ws2 = XLSX.utils.aoa_to_sheet(exRows);
    ws2['!cols'] = [
      { wch: 26 },
      { wch: 20 },
      { wch: 18 },
      { wch: 40 },
      { wch: 44 },
      { wch: 42 },
      { wch: 36 },
      { wch: 34 },
      { wch: 38 },
      { wch: 46 },
    ];
    XLSX.utils.book_append_sheet(wb, ws2, 'Упражнения');
    // Лист 3: Методика — по режиму плана
    const methRows: any[][] = [['Тема', 'Что и почему', 'Источник'].map(escXlsxCell)];
    for (const r of taMethodologyRows(plan.mode as TaMethodologyMode)) {
      methRows.push([escXlsxCell(r.title), escXlsxCell(r.body), escXlsxCell(r.source)]);
    }
    const ws3 = XLSX.utils.aoa_to_sheet(methRows);
    ws3['!cols'] = [{ wch: 28 }, { wch: 80 }, { wch: 60 }];
    XLSX.utils.book_append_sheet(wb, ws3, 'Методика');
    // Лист 4: Происхождение (TP-C-10/TP-M-6) — additive к 3 листам; режим мастера только при наличии.
    // W6C: ПЭД-контекст (фаза/классы/предупреждения PED-R с источниками) — только при наличии peds/pedContext.
    const provRows: any[][] = [['Параметр', 'Значение'].map(escXlsxCell)];
    provRows.push([escXlsxCell('Происхождение'), escXlsxCell(formatPlanSourceText(plan.source))]);
    const workModeLabel = workModeLabelSS(plan);
    if (workModeLabel) provRows.push([escXlsxCell('Режим мастера'), escXlsxCell(workModeLabel)]);
    const pedExport = buildPedExportContext(plan);
    if (pedExport) provRows.push([escXlsxCell('ПЭД-контекст'), escXlsxCell(pedExport.fullText)]);
    const ws4 = XLSX.utils.aoa_to_sheet(provRows);
    ws4['!cols'] = [{ wch: 24 }, { wch: 100 }];
    XLSX.utils.book_append_sheet(wb, ws4, 'Происхождение');
    // Лист 5: Пояснения (W5C / §3.5) — additive L0–L3 (≤150 строк); формульная защита как в остальных листах.
    const expl = buildExplanationTableRows(plan);
    const explRows: any[][] = [expl.header.map(escXlsxCell)];
    for (const row of expl.rows) explRows.push(row.map(escXlsxCell));
    const ws5 = XLSX.utils.aoa_to_sheet(explRows);
    ws5['!cols'] = [{ wch: 16 }, { wch: 34 }, { wch: 60 }, { wch: 70 }, { wch: 50 }, { wch: 24 }];
    XLSX.utils.book_append_sheet(wb, ws5, 'Пояснения');
    const out: any = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    if (out instanceof ArrayBuffer) return new Uint8Array(out);
    if (out instanceof Uint8Array) return out;
    if (Array.isArray(out)) return new Uint8Array(out as number[]);
    if (out && typeof out.byteLength === 'number') return new Uint8Array(out as ArrayBuffer);
    if (out && typeof out.length === 'number') return new Uint8Array(out);
    throw new Error('xlsx write returned unexpected');
  } catch (e) {
    throw e instanceof Error ? e : new Error('xlsx write failed');
  }
}

export async function downloadStrengthXlsx(plan: StrengthSportPlan): Promise<'xlsx' | 'xls' | false> {
  try {
    const buf = buildStrengthXlsxBuffer(plan);
    const blob = new Blob([buf as any], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const out = await saveBlobApk(`strength_${plan.mode}_${plan.weeks}w.xlsx`, blob);
    if (out !== 'failed') return 'xlsx';
  } catch {
    /* буфер не собрался или выдача не удалась — честный фолбэк на HTML-XLS ниже */
  }
  try {
    const html = buildStrengthXlsxHtml(plan);
    const out = await saveTextFileApk(`strength_${plan.mode}_${plan.weeks}w.xls`, html, 'application/vnd.ms-excel');
    return out !== 'failed' ? 'xls' : false;
  } catch {
    return false;
  }
}

/** Базовая строка дайджеста (без provenance/workMode): от неё считается share-hash. */
function baseStrengthDigest(plan: StrengthSportPlan): string {
  const weeksData = Array.isArray(plan.weeksData) ? plan.weeksData : [];
  const w1 = weeksData[0];
  const s = w1
    ? (w1.sessions || [])
        .map((sess) => `${sess.sessionTag} ${(sess.exercises || []).map((e) => e.name).join(', ')}`)
        .join(' | ')
    : '';
  return `Стронг+ТА ${plan.mode} ${plan.weeks}нед ${plan.level} · ${s}`.slice(0, 1800);
}

/**
 * Дайджест для копирования/шеринга: база + происхождение (+ «Режим мастера» при
 * `inputSnapshot.workMode`) — совпадает с текстом `buildStrengthDigestWithHash` (до хэша) и Telegram.
 */
export function shareStrengthDigest(plan: StrengthSportPlan): string {
  return `${baseStrengthDigest(plan)}\n${buildProvenanceShareText(plan)}`;
}

// P2: telegram hash share (порт pl-export hash)
export function buildStrengthShareHash(plan: StrengthSportPlan): string {
  try {
    const payload = {
      id: plan.id,
      mode: plan.mode,
      weeks: plan.weeks,
      level: plan.level,
      workMax: plan.workMax,
      patternId: plan.patternId,
      digest: baseStrengthDigest(plan).slice(0, 500),
    };
    const json = JSON.stringify(payload);
    // btoa utf8
    const b64 =
      typeof btoa !== 'undefined'
        ? btoa(unescape(encodeURIComponent(json)))
        : Buffer.from(json, 'utf8').toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return '';
  }
}
export function buildStrengthTelegramUrl(plan: StrengthSportPlan): string {
  const h = buildStrengthShareHash(plan);
  const d = shareStrengthDigest(plan);
  return `https://t.me/share/url?url=${encodeURIComponent(`https://app.local/#strength-${h}`)}&text=${encodeURIComponent(d)}`;
}
export function buildStrengthDigestWithHash(plan: StrengthSportPlan): string {
  const h = buildStrengthShareHash(plan);
  return `${shareStrengthDigest(plan)}\n\n#strength-${h}`;
}

/** Экранирование текстовых полей ICS по RFC 5545. */
function escIcsText(s: unknown): string {
  return String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** UTC-метка RFC 5545: YYYYMMDDTHHMMSSZ. */
function icsUtcStamp(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

export function buildStrengthIcs(plan: StrengthSportPlan, startDate?: string, now?: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmt = (d: Date, hour = 9) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(hour)}0000`;
  const stampDate = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
  const dtstamp = icsUtcStamp(stampDate);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//BodyBuildHealth//Strength ${plan.mode}//RU`];
  // Волна 2A (TP-C-10): краткое происхождение в DESCRIPTION каждого события (legacy → подпись).
  const provenanceLine = formatPlanSourceText(plan.source);
  for (const wk of Array.isArray(plan.weeksData) ? plan.weeksData : []) {
    for (const sess of wk?.sessions || []) {
      // Дата события — из sess.date (её поставил builder/цикл), иначе сетка от
      // старта по учебным дням; явный startDate (ICS) пересчитывает от него.
      const iso = sessionDateIso(plan, wk, sess, startDate);
      const d = parseLocalIsoDate(iso || '') || new Date();
      const hour = sess.time === 'evening' ? 18 : 9;
      const dt = fmt(d, hour);
      const end = fmt(d, hour + 1);
      const wkPhaseTitle = weekPhaseTitleSS(wk);
      const summary = escIcsText(
        `${plan.mode} Н${wk.week}${wkPhaseTitle ? ` «${wkPhaseTitle}»` : ''} ${sess.sessionTag} (${sess.character})`,
      );
      const exerciseLines = sess.exercises
        .map((e) => {
          // Planner PRO: opener-маркер в событие календаря (видят все ICS-потребители).
          let extra = '';
          try {
            if (Array.isArray(e.workSets) && (e.workSets as any[]).some((ws: any) => ws && ws.opener))
              extra = ' · Opener 90% 1×1';
          } catch {
            /* no-op */
          }
          return `${e.name} ${e.sets}x${e.reps} ${Number(e.weight) > 0 ? `${e.weight}кг` : 'свой вес'}${extra}`;
        })
        .join('\n');
      const descRaw = exerciseLines ? `${exerciseLines}\n${provenanceLine}` : provenanceLine;
      const desc = escIcsText(descRaw);
      lines.push(
        'BEGIN:VEVENT',
        `DTSTAMP:${dtstamp}`,
        `DTSTART:${dt}`,
        `DTEND:${end}`,
        `SUMMARY:${summary}`,
        `DESCRIPTION:${desc}`,
        `UID:ss-${plan.id}-${wk.week}-${sess.day}@bbhealth`,
        'END:VEVENT',
      );
    }
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Скачивание .ics плана через core/apk-share (native — Documents+Share, web —
 * <a download>). Честный статус для UI: true если выдача не завершилась
 * ошибкой; false — при сбое (не бросает).
 */
export async function downloadStrengthIcs(plan: StrengthSportPlan, startDate?: string): Promise<boolean> {
  try {
    const ics = buildStrengthIcs(plan, startDate);
    const out = await saveTextFileApk(`strength_${plan.mode}_${plan.weeks}w.ics`, ics, 'text/calendar;charset=utf-8');
    return out !== 'failed';
  } catch {
    return false;
  }
}
