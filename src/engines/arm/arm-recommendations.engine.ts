/**
 * arm-recommendations.engine.ts — wave 9: приоритетный агрегатор рекомендаций ARM.
 *
 * Собирает уже существующие сигналы хаба диагностики в один детерминированный
 * список «что делать» без новых медицинских порогов:
 *  - план → `scoreArmPlan` (band weak/fair → слабые подшкалы, source 'arm-plan-score');
 *  - «план ↔ факт» → `armSetFeedbackSummary` + `ArmSetFeedbackRow.suggestion`
 *    (behind → техника, missed → объём);
 *  - готовность → `ArmReadinessResult` (red/yellow — recovery/stop первыми);
 *  - ACWR → зона `armAcwrZoneFor` (danger/caution → volume);
 *  - боль 24/48ч → вердикт `armPainMonitor` (stop/deload/caution → safety);
 *  - WAF 2026 → `buildWafStartCard` (eligibilityNote/approxNote/multiEntryNote);
 *  - пробелы данных → честные info-подсказки («заполните дневник…»).
 *
 * Приоритет: stop = 1, warn = 2, info = 3; сортировка — priority → severity → id
 * (стабильно). Секции — фиксированный порядок safety → recovery → volume →
 * technique → plan → data. `source` называет движок/правило.
 *
 * Чистый детерминированный модуль: без Date/Math.random/storage/UI. Любой
 * пустой/битый вход безопасен и не бросает; тексты — практика/эвристика,
 * не медицинское назначение.
 */
import type { ArmSetFeedbackRow } from './arm-set-feedback.engine';
import { armSetFeedbackSummary } from './arm-set-feedback.engine';
import type { ArmReadinessResult } from './arm-readiness.engine';
import {
  ARM_PLAN_SCORE_KEYS,
  ARM_PLAN_SCORE_LABELS,
  scoreArmPlan,
  type ArmPlanScoreResult,
} from './arm-plan-score.engine';
import { armAcwrZoneFor } from './arm-acwr.engine';
import type { ArmPainMonitorResult } from './arm-pain-monitor.engine';
import { buildWafStartCard } from './arm-waf.engine';

export type ArmRecommendationSectionId = 'safety' | 'recovery' | 'volume' | 'technique' | 'plan' | 'data';
export type ArmRecommendationSeverity = 'stop' | 'warn' | 'info';
export type ArmRecommendationPriority = 1 | 2 | 3;

export interface ArmRecommendation {
  id: string;
  section: ArmRecommendationSectionId;
  priority: ArmRecommendationPriority;
  severity: ArmRecommendationSeverity;
  text: string;
  source: string;
}

export interface ArmRecommendationSection {
  id: ArmRecommendationSectionId;
  title: string;
  items: ArmRecommendation[];
}

export interface ArmRecommendationsInput {
  plan?: any | null;
  setFeedback?: ArmSetFeedbackRow[] | null;
  readiness?: ArmReadinessResult | null;
  acwr?: number | null;
  pain?: ArmPainMonitorResult | null;
  waf?: {
    ageYears?: number;
    sex?: string;
    para?: string;
    bodyWeightKg?: number;
  } | null;
  discipline?: string | null;
}

export interface ArmRecommendationsResult {
  items: ArmRecommendation[];
  summary: string[];
  sections: ArmRecommendationSection[];
}

/** Фиксированный порядок секций вывода. */
export const ARM_RECOMMENDATION_SECTION_DEFS: ReadonlyArray<{ id: ArmRecommendationSectionId; title: string }> = [
  { id: 'safety', title: 'Безопасность' },
  { id: 'recovery', title: 'Восстановление' },
  { id: 'volume', title: 'Объём и нагрузка' },
  { id: 'technique', title: 'Техника и подходы' },
  { id: 'plan', title: 'План и допуск' },
  { id: 'data', title: 'Данные' },
];

const PRIORITY_BY_SEVERITY: Record<ArmRecommendationSeverity, ArmRecommendationPriority> = {
  stop: 1,
  warn: 2,
  info: 3,
};

const SEVERITY_RANK: Record<ArmRecommendationSeverity, number> = {
  stop: 0,
  warn: 1,
  info: 2,
};

/** Русские подписи важности для пользовательской сводки (поле severity остаётся машинным). */
const SEVERITY_RU: Record<ArmRecommendationSeverity, string> = {
  stop: 'СТОП',
  warn: 'ВНИМАНИЕ',
  info: 'ИНФО',
};

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function cleanList(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    const text = cleanText(raw);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
    if (out.length >= limit) break;
  }
  return out;
}

function compareRecommendations(a: ArmRecommendation, b: ArmRecommendation): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  const sevDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
  if (sevDiff !== 0) return sevDiff;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function feedbackNames(rows: ArmSetFeedbackRow[], key: 'exerciseName' | 'muscle'): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const value = cleanText((row as any)?.[key]);
    if (!value) continue;
    const norm = value.toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push(value);
    if (out.length >= 3) break;
  }
  return out;
}

/**
 * Приоритетные рекомендации ARM (детерминированно).
 * Пустой/битый вход не бросает: возвращает честные info-пробелы данных.
 */
export function buildArmRecommendations(input?: ArmRecommendationsInput | null): ArmRecommendationsResult {
  const src: ArmRecommendationsInput = input && typeof input === 'object' ? input : {};
  const collected: ArmRecommendation[] = [];
  const seenIds = new Set<string>();
  let hadSignal = false;

  const add = (
    id: string,
    section: ArmRecommendationSectionId,
    severity: ArmRecommendationSeverity,
    text: unknown,
    source: string,
  ): void => {
    const body = cleanText(text);
    if (!id || !body || seenIds.has(id)) return;
    seenIds.add(id);
    collected.push({
      id,
      section,
      priority: PRIORITY_BY_SEVERITY[severity],
      severity,
      text: body,
      source,
    });
  };

  const rawPlan: any = src.plan && typeof src.plan === 'object' ? src.plan : null;
  const planHasWeeks = !!rawPlan && Array.isArray(rawPlan.weeks) && rawPlan.weeks.length > 0;
  if (planHasWeeks) hadSignal = true;
  const discipline = cleanText(src.discipline) || cleanText(rawPlan?.discipline);

  const rawAcwr: any = (src as any).acwr;
  const acwrNum = typeof rawAcwr === 'number' || typeof rawAcwr === 'string' ? Number(rawAcwr) : NaN;
  const acwr = Number.isFinite(acwrNum) && acwrNum > 0 ? acwrNum : null;

  // ── 1. План ARM: scoreArmPlan → band weak/fair и слабые подшкалы ───────────
  let planScore: ArmPlanScoreResult | null = null;
  if (planHasWeeks) {
    try {
      planScore = scoreArmPlan(rawPlan, acwr != null ? { acwrRatio: acwr } : {});
    } catch {
      planScore = null;
    }
  }
  if (!planHasWeeks) {
    add(
      'data-plan',
      'data',
      'info',
      `Нет плана ARM${discipline ? ` (${discipline})` : ''} — соберите мезоцикл в Арм-конструкторе: появятся оценка плана, объём/сухожилия и подсказки по слабым точкам.`,
      'arm-plan-score',
    );
  } else if (planScore && (planScore.band === 'weak' || planScore.band === 'fair')) {
    const scoreRes = planScore;
    const band = scoreRes.band;
    add(
      'plan-band',
      'plan',
      'warn',
      `План ARM: ${scoreRes.score}/100 — ${band}. ${
        band === 'weak'
          ? 'Сначала устраните слабые подшкалы (ниже), затем выполняйте.'
          : 'Есть слабые подшкалы — подтяните их до выполнения.'
      }`,
      'arm-plan-score',
    );
    const weakSubs = ARM_PLAN_SCORE_KEYS.map((key, idx) => ({
      key,
      idx,
      sub: scoreRes.subscores?.[key],
    }))
      .filter(({ sub }) => !!sub && sub.max > 0 && sub.score < sub.max)
      .sort((a, b) => {
        const ra = a.sub.score / a.sub.max;
        const rb = b.sub.score / b.sub.max;
        if (ra !== rb) return ra - rb;
        return a.idx - b.idx;
      });
    const usedNotes = new Set<string>();
    let added = 0;
    for (const { key, sub } of weakSubs) {
      if (added >= 2) break;
      const note = cleanList(sub.notes, 1)[0] || '';
      if (note && usedNotes.has(note)) continue;
      if (note) usedNotes.add(note);
      const label = ARM_PLAN_SCORE_LABELS[key] || key;
      add(
        `plan-${key}`,
        'plan',
        'warn',
        `${label}: ${sub.score}/${sub.max}${note ? ` — ${note}` : ''}.`,
        'arm-plan-score',
      );
      added += 1;
    }
    if (added === 0) {
      const warning = cleanList(scoreRes.warnings, 1)[0];
      if (warning) add('plan-warning', 'plan', 'warn', warning, 'arm-plan-score');
    }
  } else if (!planScore) {
    add(
      'plan-score-error',
      'plan',
      'info',
      'Не удалось оценить план ARM (битый формат) — пересоберите план в Арм-конструкторе.',
      'arm-plan-score',
    );
  }

  // ── 2. «План ↔ факт»: behind → техника, missed → объём ───────────────────
  const rawFeedback = Array.isArray(src.setFeedback) ? src.setFeedback : [];
  const feedbackRows = rawFeedback.filter(
    (row): row is ArmSetFeedbackRow => !!row && typeof row === 'object' && typeof (row as any).status === 'string',
  );
  if (feedbackRows.length > 0) hadSignal = true;
  const fbSummary = feedbackRows.length > 0 ? armSetFeedbackSummary(feedbackRows) : [];
  const fbSummaryLine = cleanText(fbSummary[0]);
  const behind = feedbackRows.filter((r) => r.status === 'behind');
  const missed = feedbackRows.filter((r) => r.status === 'missed');
  const noData = feedbackRows.filter((r) => r.status === 'no_data');

  if (behind.length > 0) {
    const exercises = feedbackNames(behind, 'exerciseName').slice(0, 2);
    const muscles = feedbackNames(behind, 'muscle').slice(0, 2);
    const who = [exercises.join(', '), muscles.join(', ')].filter(Boolean).join(' / ');
    const suggestion = cleanText(behind[0].suggestion) || 'Факт тяжелее плана — вес не повышать, добавить запас RIR.';
    add(
      'sets-behind',
      'technique',
      'warn',
      `«План ↔ факт»: факт тяжелее плана ${behind.length} поз.${who ? ` — ${who}` : ''}. ${suggestion}${
        fbSummaryLine ? ` ${fbSummaryLine}` : ''
      }`,
      'arm-set-feedback',
    );
  }
  if (missed.length > 0) {
    const exercises = feedbackNames(missed, 'exerciseName').slice(0, 2);
    const muscles = feedbackNames(missed, 'muscle').slice(0, 2);
    const who = [exercises.join(', '), muscles.join(', ')].filter(Boolean).join(' / ');
    const missedSets = missed.reduce((sum, r) => sum + Math.max(0, Number(r.missedSets) || 0), 0);
    const suggestion =
      cleanText(missed[0].suggestion) || 'Не все плановые сеты выполнены — добрать объём, проверить восстановление.';
    add(
      'sets-missed',
      'volume',
      'warn',
      `«План ↔ факт»: недобор сетов ${missed.length} поз.${who ? ` — ${who}` : ''} (недобрано ${missedSets}). ${suggestion}${
        fbSummaryLine ? ` ${fbSummaryLine}` : ''
      }`,
      'arm-set-feedback',
    );
  }
  if (feedbackRows.length === 0) {
    add(
      'data-set-feedback',
      'data',
      'info',
      'Нет строк «план ↔ факт» — заполните дневник тренировок (подходы/повторы/RIR): появятся подсказки по недоборам, тяжести и технике.',
      'arm-set-feedback',
    );
  } else if (behind.length === 0 && missed.length === 0 && noData.length > 0) {
    add(
      'sets-no-data',
      'data',
      'info',
      `Нет факта дневника по упражнениям плана (${noData.length} поз.) — заполните дневник тренировок (подходы/повторы/RIR): появятся подсказки «план ↔ факт».${
        fbSummaryLine ? ` ${fbSummaryLine}` : ''
      }`,
      'arm-set-feedback',
    );
  }

  // ── 3. Готовность: red → stop/recovery, yellow → warn/recovery ───────────
  const readiness: any = src.readiness && typeof src.readiness === 'object' ? src.readiness : null;
  const readinessStatus = cleanText(readiness?.status).toLowerCase();
  if (readinessStatus === 'red' || readinessStatus === 'yellow' || readinessStatus === 'green') hadSignal = true;
  if (readinessStatus === 'red') {
    const reasons = cleanList(readiness?.reasons, 3);
    const rec = cleanText(readiness?.recommendation) || 'Остановить нагрузку и проверить симптомы.';
    add(
      'readiness-red',
      'recovery',
      'stop',
      `Готовность красная: ${rec}${reasons.length ? ` (${reasons.join('; ')})` : ''}`,
      'arm-readiness',
    );
  } else if (readinessStatus === 'yellow') {
    const reasons = cleanList(readiness?.reasons, 3);
    const rec = cleanText(readiness?.recommendation) || 'Сохранить осторожный объём без накрутки.';
    add(
      'readiness-yellow',
      'recovery',
      'warn',
      `Готовность жёлтая: ${rec}${reasons.length ? ` (${reasons.join('; ')})` : ''}`,
      'arm-readiness',
    );
  } else if (readinessStatus !== 'green') {
    add(
      'data-readiness',
      'data',
      'info',
      'Нет сигналов готовности (сон/HRV/боль/sRPE) — заполните чек-ин или дневник: появится статус red/yellow/green и приоритет восстановления.',
      'arm-readiness',
    );
  }

  // ── 4. ACWR: danger/caution → volume warn (зона из armAcwrZoneFor) ────────
  if (acwr != null) hadSignal = true;
  if (acwr == null) {
    add(
      'data-acwr',
      'data',
      'info',
      'ACWR не рассчитан — заполните дневник sRPE: появится зона ok/caution/danger и подсказка по наращиванию объёма.',
      'arm-acwr',
    );
  } else {
    const zone = armAcwrZoneFor(acwr);
    const shown = Math.round(acwr * 100) / 100;
    if (zone === 'danger') {
      add(
        'acwr-danger',
        'volume',
        'warn',
        `ACWR ${shown} — danger (arm-acwr): срезать скачок нагрузки, объём не наращивать, проверить восстановление.`,
        'arm-acwr',
      );
    } else if (zone === 'caution') {
      add(
        'acwr-caution',
        'volume',
        'warn',
        `ACWR ${shown} — caution (arm-acwr): объём не наращивать, проверить восстановление.`,
        'arm-acwr',
      );
    }
  }

  // ── 5. Боль-монитор 24/48ч: stop/deload/caution → safety ──────────────────
  const pain: any = src.pain && typeof src.pain === 'object' ? src.pain : null;
  const painVerdict = cleanText(pain?.verdict).toLowerCase();
  const painReasons = cleanList(pain?.reasons, 2);
  const painStep = cleanText(pain?.nextStep);
  const painSuffix = painReasons.length ? ` (${painReasons.join('; ')})` : '';
  if (painVerdict === 'stop' || painVerdict === 'deload' || painVerdict === 'caution' || painVerdict === 'ok') {
    hadSignal = true;
  }
  if (painVerdict === 'stop') {
    add(
      'pain-stop',
      'safety',
      'stop',
      `Боль-монитор (stop): ${
        painStep ||
        'стоп-нагрузка — убрать провоцирующее движение, оставить безболевые варианты; ночная/резкая/стойкая боль — к врачу.'
      }${painSuffix}`,
      'arm-pain-monitor',
    );
  } else if (painVerdict === 'deload') {
    add(
      'pain-deload',
      'safety',
      'warn',
      `Боль-монитор (deload): ${
        painStep || 'снизить объём/амплитуду/темп до стихания боли, перепроверка по правилу.'
      }${painSuffix}`,
      'arm-pain-monitor',
    );
  } else if (painVerdict === 'caution') {
    add(
      'pain-caution',
      'safety',
      'warn',
      `Боль-монитор (caution): ${
        painStep || 'удержать объём и вес, замерить боль во время и на утро, затем перепроверка.'
      }${painSuffix}`,
      'arm-pain-monitor',
    );
  } else if (painVerdict !== 'ok') {
    add(
      'data-pain',
      'data',
      'info',
      'Боль-монитор не заполнен — укажите боль до/во время/на утро: появится вердикт правила нагрузки (не диагноз).',
      'arm-pain-monitor',
    );
  }

  // ── 6. WAF 2026: eligibility/approx/multiEntry заметки из buildWafStartCard ─
  const rawWaf: any = src.waf && typeof src.waf === 'object' ? src.waf : null;
  const wafProvided =
    !!rawWaf &&
    ['ageYears', 'bodyWeightKg', 'sex', 'para'].some((key) => {
      const value = rawWaf[key];
      return value != null && value !== '';
    });
  if (wafProvided) hadSignal = true;
  if (!wafProvided) {
    add(
      'data-waf',
      'data',
      'info',
      'Профиль WAF не заполнен (возраст/вес/пол) — заполните профиль: появятся заметки по возрастной группе, категории и мульти-зачёту.',
      'arm-waf-2026',
    );
  } else {
    try {
      const card = buildWafStartCard({
        sex: rawWaf.sex != null ? String(rawWaf.sex) : undefined,
        ageYears: rawWaf.ageYears != null ? Number(rawWaf.ageYears) : undefined,
        bodyWeightKg: rawWaf.bodyWeightKg != null ? Number(rawWaf.bodyWeightKg) : undefined,
        para: rawWaf.para != null ? (String(rawWaf.para) as any) : undefined,
      });
      const eligibility = cleanText(card.eligibilityNote);
      if (eligibility) add('waf-eligibility', 'plan', 'warn', eligibility, 'arm-waf-2026');
      const approx = cleanText(card.approxNote);
      if (approx) add('waf-approx', 'plan', 'info', approx, 'arm-waf-2026');
      const multi = cleanText(card.multiEntryNote);
      if (multi) add('waf-multi-entry', 'plan', 'info', multi, 'arm-waf-2026');
    } catch {
      /* битый профиль WAF — заметки не строим, без throw */
    }
  }

  // ── All-clear: все сигналы переданы и в норме (collected пуст) ────────────
  // Это не «нет данных», а честное «критичных рекомендаций нет».
  if (collected.length === 0 && hadSignal) {
    add(
      'all-clear',
      'plan',
      'info',
      'Сигналы в норме — критичных рекомендаций нет; продолжайте по плану и следите за дневником.',
      'arm-recommendations',
    );
  }

  // ── Сортировка, секции, сводка ────────────────────────────────────────────
  collected.sort(compareRecommendations);

  const sections: ArmRecommendationSection[] = [];
  for (const def of ARM_RECOMMENDATION_SECTION_DEFS) {
    const items = collected.filter((item) => item.section === def.id);
    if (items.length > 0) sections.push({ id: def.id, title: def.title, items });
  }

  const summary: string[] = [];
  if (collected.length === 1 && collected[0].id === 'all-clear') {
    summary.push('Сигналы в норме — критичных рекомендаций нет.');
    summary.push('Данные: план/дневник/готовность/ACWR/боль/WAF проверены.');
  } else if (collected.length === 0) {
    summary.push('Рекомендаций ARM нет — данных для разбора не найдено.');
  } else {
    const countOf = (sev: ArmRecommendationSeverity) => collected.filter((item) => item.severity === sev).length;
    summary.push(
      `Рекомендаций ARM: ${collected.length} · stop ${countOf('stop')} · warn ${countOf('warn')} · info ${countOf('info')}.`,
    );
    for (const item of collected.slice(0, 2)) {
      summary.push(`${SEVERITY_RU[item.severity] || item.severity.toUpperCase()}: ${item.text}`);
    }
  }

  return { items: collected, summary, sections };
}
