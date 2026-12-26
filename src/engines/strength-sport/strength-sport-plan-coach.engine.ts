/**
 * strength-sport-plan-coach.engine.ts — Plan-aware Coach (Волна 8, 2026-12).
 *
 * Собирает подсказки по УЖЕ собранному плану ТА/стронга и журналу сессий.
 * Источники истины — только существующие поля плана и тексты движков:
 *  - builder/finalize (validation, rationale, usedPlaceholderWorkMax);
 *  - ta-ratios (ratioWarnings), ta-volume-audit (volumeAudit), ta-inol (inolAudit);
 *  - ta-forecast (forecast), ta-readiness (readiness), ta-masters (masters);
 *  - ta-female (female), ta-autoregulation (autoregulation);
 *  - attempts (wlMeetPlan.rulesWarnings/entryRuleWarning), derived (mockMeetWarnings);
 *  - session-runner (sessionLogAnalytics), trends (weeklyLoadVolatility/buildRecoveryTrends);
 *  - planner-pro (scoreCheckin), wizard-nav (формулировки проверок дат/контеста).
 *
 * Новых чисел, порогов и внешних ссылок здесь нет: тексты либо берутся
 * из полей плана дословно, либо это короткие обёртки без новых порогов.
 * Ничего не мутирует, веса не автокорректирует; не медицинская рекомендация.
 * Чистый движок, без DOM/localStorage.
 */

import type { StrengthSportInput, StrengthSportPlan } from './strength-sport.types';
import { sessionLogAnalytics, type SSessionSetLog } from './strength-sport-session-runner.engine';
import { buildRecoveryTrends, weeklyLoadVolatility } from './strength-sport-trends.engine';
import { scoreCheckin } from './strength-sport-planner-pro.engine';
import { checkStrengthSportPlanLive } from './strength-sport-plan-validate.engine';

export type PlanCoachSeverity = 'warn' | 'info';
export type PlanCoachSection = 'data' | 'plan' | 'volume' | 'taper' | 'meet' | 'health' | 'log';
export type PlanCoachStep = 'params' | 'athlete' | 'quality' | 'plan';

export interface PlanCoachAction {
  kind: 'step';
  step: PlanCoachStep;
  label: string;
}

export interface PlanCoachTip {
  id: string;
  severity: PlanCoachSeverity;
  priority: number;
  section: PlanCoachSection;
  title: string;
  text: string;
  source: string;
  action?: PlanCoachAction;
}

export interface PlanCoachReport {
  tips: PlanCoachTip[];
  counts: { warn: number; info: number };
  summary: string;
  disclaimer: string;
  hasLogs: boolean;
}

export interface PlanCoachOptions {
  logs?: SSessionSetLog[];
  checkins?: unknown[];
  nowMs?: number;
}

export const PLAN_COACH_DISCLAIMER =
  'Подсказки собраны из полей плана и журнала приложения (не автоправка весов, не медицинская рекомендация); часть параметров — эвристики/методика, РКИ в соревновательной ТА по большинству тем отсутствуют.';

export const PLAN_COACH_EMPTY_SUMMARY = 'План без замечаний — критичных подсказок нет';
export const PLAN_COACH_NO_PLAN_SUMMARY = 'Плана нет — подсказки появятся после сборки';

function stepAction(step: PlanCoachStep, label: string): PlanCoachAction {
  return { kind: 'step', step, label };
}

function fmtNumber(v: unknown): string {
  const n = Number(v);
  return v != null && Number.isFinite(n) ? String(n) : '—';
}

type FiveScaleCheckin = {
  eventFatigue: number;
  grip: number;
  back: number;
  sleep: number;
  appetite: number;
};

/**
 * Привести чек-ин к 5 шкалам planner-pro. Если передан только общий балл
 * (score/checkinScore), он дублируется во все 5 шкал — scoreCheckin вернёт
 * тот же балл и ту же эвристику suggestDeload, без новых порогов.
 */
function normalizeCheckin(raw: unknown): FiveScaleCheckin | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const scalarRaw = o.score ?? o.checkinScore;
  if (scalarRaw != null) {
    const scalar = Number(scalarRaw);
    if (Number.isFinite(scalar) && scalar > 0) {
      return { eventFatigue: scalar, grip: scalar, back: scalar, sleep: scalar, appetite: scalar };
    }
  }
  const keys = ['eventFatigue', 'grip', 'back', 'sleep', 'appetite'] as const;
  const vals: number[] = [];
  for (const key of keys) {
    if (o[key] == null) return null;
    const n = Number(o[key]);
    if (!Number.isFinite(n)) return null;
    vals.push(n);
  }
  return { eventFatigue: vals[0], grip: vals[1], back: vals[2], sleep: vals[3], appetite: vals[4] };
}

function advisoryTitle(id: string): string {
  if (id.startsWith('backoff_')) return 'Журнал: разгрузка упражнения';
  if (id === 'top_band') return 'Журнал: тяжёлая зона';
  if (id === 'volume_drop') return 'Журнал: объём за 7 д';
  return `Журнал: ${id}`;
}

export function buildPlanCoach(plan: StrengthSportPlan | null | undefined, opts?: PlanCoachOptions): PlanCoachReport {
  if (plan == null) {
    return {
      tips: [],
      counts: { warn: 0, info: 0 },
      summary: PLAN_COACH_NO_PLAN_SUMMARY,
      disclaimer: PLAN_COACH_DISCLAIMER,
      hasLogs: false,
    };
  }

  const tips: PlanCoachTip[] = [];
  const weeksData = Array.isArray(plan.weeksData) ? plan.weeksData : [];
  const snap: Partial<StrengthSportInput> = (plan.inputSnapshot || {}) as Partial<StrengthSportInput>;

  const push = (tip: PlanCoachTip) => {
    tips.push(tip);
  };

  // 1. Ошибки живой валидации текущего плана — самые приоритетные.
  // Снимок plan.validation устаревает после ручных правок/пересборки, поэтому
  // читаем checkStrengthSportPlanLive(plan).errors (контракт волны 15).
  const validationErrors = checkStrengthSportPlanLive(plan).errors;
  if (validationErrors.length > 0) {
    push({
      id: 'coach_validation_errors',
      severity: 'warn',
      priority: 5,
      section: 'data',
      title: 'Ошибки валидации плана',
      text: `Ошибки валидации плана: ${validationErrors.join(' · ')}`,
      source: 'checkStrengthSportPlanLive(plan).errors; strength-sport-plan-validate.engine.ts:72-391',
      action: stepAction('params', 'К параметрам'),
    });
  }

  // 2. Placeholder-ПМ: план не персональный (текст builder).
  const placeholderKeys = Array.isArray(plan.usedPlaceholderWorkMax) ? plan.usedPlaceholderWorkMax : [];
  if (placeholderKeys.length > 0) {
    push({
      id: 'coach_placeholder',
      severity: 'warn',
      priority: 10,
      section: 'data',
      title: 'Демо-веса: ПМ не заданы',
      text:
        `ПМ не заданы/некорректны (${placeholderKeys.join(', ')}) — веса считаются от placeholder-базы ` +
        '60/80/100/120 (демо), а не от ваших максимумов; план не персональный.',
      source: 'strength-sport-builder.engine.ts:1693-1700 · strength-sport.types.ts:486',
      action: stepAction('params', 'К ПМ'),
    });
  }

  // 3. Жёсткие сигналы авторегуляции (high/dangerous — warn).
  const auto = plan.autoregulation;
  if (auto) {
    const flags = Array.isArray(auto.flags) ? auto.flags : [];
    const advice = Array.isArray(auto.advice) ? auto.advice : [];
    if (flags.length > 0 || advice.length > 0 || auto.level !== 'ok') {
      const dangerous = auto.level === 'high' || flags.some((f) => /dangerous/i.test(String(f)));
      const parts: string[] = [];
      if (flags.length > 0) parts.push(`Флаги: ${flags.join(' · ')}.`);
      if (advice.length > 0) parts.push(advice.map((a) => `↳ ${a}`).join(' '));
      if (auto.note) parts.push(auto.note);
      push({
        id: 'coach_autoregulation',
        severity: dangerous ? 'warn' : 'info',
        priority: dangerous ? 15 : 22,
        section: 'health',
        title: `Авторегуляция (${auto.level})`,
        text: parts.join(' '),
        source: 'strength-sport-ta-autoregulation.engine.ts:29-94 · strength-sport.types.ts:421-429,526',
      });
    }
  }

  // 4. Чек-ин советует делод (порог и формулировка — planner-pro/trends).
  const checkinTriggers: FiveScaleCheckin[] = [];
  const snapScoreRaw = snap.checkinScore;
  if (snapScoreRaw != null) {
    const snapNorm = normalizeCheckin({ checkinScore: snapScoreRaw });
    if (snapNorm && scoreCheckin(snapNorm).suggestDeload) checkinTriggers.push(snapNorm);
  }
  const checkins = Array.isArray(opts?.checkins) ? opts.checkins : [];
  if (checkins.length > 0) {
    const lastNorm = normalizeCheckin(checkins[checkins.length - 1]);
    if (lastNorm && scoreCheckin(lastNorm).suggestDeload) checkinTriggers.push(lastNorm);
  }
  if (checkinTriggers.length > 0) {
    const deloadWarning = buildRecoveryTrends({ checkins: [checkinTriggers[0]] }).warnings.find((w) =>
      w.includes('делод'),
    );
    if (deloadWarning) {
      push({
        id: 'coach_checkin',
        severity: 'warn',
        priority: 70,
        section: 'health',
        title: 'Чек-ин: предложить делод',
        text: deloadWarning,
        source: 'strength-sport-planner-pro.engine.ts:135-140 · strength-sport-trends.engine.ts:207-209',
      });
    }
  }

  // 5. Мягкие предупреждения соотношений лифтов — текст и источник из плана.
  const ratioWarnings = Array.isArray(plan.ratioWarnings) ? plan.ratioWarnings : [];
  for (const r of ratioWarnings) {
    if (!r || !r.id || !r.text) continue;
    push({
      id: `coach_ratio_${r.id}`,
      severity: 'warn',
      priority: 20,
      section: 'data',
      title: `Соотношение: ${r.label || r.id}`,
      text: r.text,
      source: `strength-sport-ta-ratios.engine.ts:54-70 · ${r.source || 'strength-sport.types.ts:490'}`,
      action: stepAction('params', 'К параметрам'),
    });
  }

  // 6. Дата старта позже даты соревнования (формулировка wizard-nav).
  const startDate = typeof snap.startDate === 'string' ? snap.startDate : '';
  const competitionDate = typeof snap.competitionDate === 'string' ? snap.competitionDate : '';
  if (startDate && competitionDate && startDate > competitionDate) {
    push({
      id: 'coach_dates_order',
      severity: 'warn',
      priority: 25,
      section: 'taper',
      title: 'Порядок дат старта и соревнования',
      text: 'Дата старта позже даты соревнования — тейпер не построится',
      source: 'strength-sport-wizard-nav.ts:630-641',
      action: stepAction('athlete', 'К атлету'),
    });
  }

  // 7. Стронг без контеста (формулировка wizard-nav).
  if (
    plan.mode === 'strongman' &&
    !(snap.contest && Array.isArray(snap.contest.events) && snap.contest.events.length > 0)
  ) {
    push({
      id: 'coach_strongman_no_contest',
      severity: 'warn',
      priority: 26,
      section: 'plan',
      title: 'Стронг: контест не задан',
      text: 'Контест не задан — будет базовый силовой блок',
      source: 'strength-sport-wizard-nav.ts:654-661',
      action: stepAction('params', 'К параметрам'),
    });
  }

  // 8. Предупреждения mock-старта и правил заявок IWF — дословно.
  const seenWarnings = new Set<string>();
  const pushRawWarning = (id: string, warning: string, title: string, source: string) => {
    const text = String(warning ?? '').trim();
    if (!text || seenWarnings.has(text)) return;
    seenWarnings.add(text);
    push({ id, severity: 'warn', priority: 28, section: 'meet', title, text, source });
  };
  const mockWarnings =
    Array.isArray(plan.mockMeetWarnings) && plan.mockMeetWarnings.length > 0
      ? plan.mockMeetWarnings
      : Array.isArray(plan.mockMeet?.warnings)
        ? plan.mockMeet!.warnings
        : [];
  mockWarnings.forEach((w, i) =>
    pushRawWarning(
      `coach_mock_or_meet_rules_mock_${i}`,
      w,
      'Mock-старт: предупреждение',
      'strength-sport-derived.engine.ts:269,319,359 · strength-sport.types.ts:513',
    ),
  );
  const meetRules = Array.isArray(plan.wlMeetPlan?.rulesWarnings) ? plan.wlMeetPlan!.rulesWarnings! : [];
  meetRules.forEach((w, i) =>
    pushRawWarning(
      `coach_mock_or_meet_rules_rule_${i}`,
      w,
      'Правила попыток IWF',
      'strength-sport-attempts.engine.ts:296-314',
    ),
  );
  if (plan.wlMeetPlan?.entryRuleWarning) {
    pushRawWarning(
      'coach_mock_or_meet_rules_entry',
      plan.wlMeetPlan.entryRuleWarning,
      'Правила попыток IWF: вход',
      'strength-sport-attempts.engine.ts:220-223,314',
    );
  }

  // 9. Тяжёлые сессии INOL — предупреждения сессий дословно.
  const inol = plan.inolAudit;
  if (inol && Array.isArray(inol.weeks)) {
    for (const w of inol.weeks) {
      const sessions = Array.isArray(w.sessions) ? w.sessions : [];
      for (const s of sessions) {
        const warnings = Array.isArray(s.warnings) ? s.warnings : [];
        warnings.forEach((warning, idx) => {
          const id =
            idx === 0 ? `coach_inol_session_${w.week}_${s.day}` : `coach_inol_session_${w.week}_${s.day}_${idx}`;
          push({
            id,
            severity: 'warn',
            priority: 30,
            section: 'volume',
            title: `INOL: тяжёлая сессия · нед ${w.week} · день ${s.day}`,
            text: warning,
            source: 'strength-sport-ta-inol.engine.ts:152-158',
          });
        });
      }
    }
  }

  // 10. Волатильность объёма до тейпера (warning дословно).
  const volatility = weeklyLoadVolatility(weeksData);
  if (volatility.warning) {
    push({
      id: 'coach_weekly_volatility',
      severity: 'warn',
      priority: 35,
      section: 'volume',
      title: 'Волатильность объёма до тейпера',
      text: volatility.warning,
      source: 'strength-sport-trends.engine.ts:347-377 · strength-sport.types.ts:464',
    });
  }

  // 11. Недели объёма high/low — относительные ориентиры движка.
  const volume = plan.volumeAudit;
  if (volume && Array.isArray(volume.highWeeks) && volume.highWeeks.length > 0) {
    push({
      id: 'coach_volume_high',
      severity: 'warn',
      priority: 40,
      section: 'volume',
      title: 'Объём: high-недели',
      text: `High-недели объёма: нед ${volume.highWeeks.join(', ')} — ${volume.note}`,
      source: 'strength-sport-ta-volume-audit.engine.ts:154-170 · strength-sport.types.ts:491',
    });
  }
  if (volume && Array.isArray(volume.lowWeeks) && volume.lowWeeks.length > 0) {
    push({
      id: 'coach_volume_low',
      severity: 'info',
      priority: 41,
      section: 'volume',
      title: 'Объём: low-недели',
      text: `Low-недели объёма: нед ${volume.lowWeeks.join(', ')} — ${volume.note}`,
      source: 'strength-sport-ta-volume-audit.engine.ts:154-170 · strength-sport.types.ts:491',
    });
  }

  // 12. Недели INOL вне целевого коридора фазы.
  if (inol && Array.isArray(inol.weeks)) {
    for (const w of inol.weeks) {
      if (w.status !== 'high' && w.status !== 'low') continue;
      const targetText = w.target ? `, цель ${w.target[0]}–${w.target[1]}` : '';
      const high = w.status === 'high';
      push({
        id: `coach_inol_week_${w.week}`,
        severity: high ? 'warn' : 'info',
        priority: high ? 42 : 43,
        section: 'volume',
        title: `INOL: неделя ${w.week} (${w.status})`,
        text: `Нед ${w.week} (${w.phase}): Comp INOL ${w.compInol}${targetText} — статус ${w.status}. ${inol.note}`,
        source: 'strength-sport-ta-inol.engine.ts:170-185 · strength-sport.types.ts:492',
      });
    }
  }

  // 13. Прогноз пика — только если поле есть.
  if (plan.forecast) {
    const f = plan.forecast;
    const projected = f.projectedMax || {};
    const lifts: string[] = [];
    if (projected.snatch != null) lifts.push(`рывок ${fmtNumber(projected.snatch)}`);
    if (projected.cleanJerk != null) lifts.push(`толчок ${fmtNumber(projected.cleanJerk)}`);
    if (projected.backSquat != null) lifts.push(`присед ${fmtNumber(projected.backSquat)}`);
    push({
      id: 'coach_forecast',
      severity: 'info',
      priority: 44,
      section: 'data',
      title: 'Прогноз пика (эвристика)',
      text:
        `Прогноз пика: ${lifts.length ? `${lifts.join(' · ')} · ` : ''}тотал ${f.totalRange[0]}–${f.totalRange[1]} кг ` +
        `(шумовая полоса ±${f.noisePct}%). ${f.note}`,
      source: 'strength-sport-ta-forecast.engine.ts:93-100 · strength-sport.types.ts:493',
    });
  }

  // 14. Заявки от прогноза, а не от текущего ПМ.
  if (plan.attemptBasis === 'projected' && plan.forecast) {
    push({
      id: 'coach_attempt_basis',
      severity: 'info',
      priority: 45,
      section: 'meet',
      title: 'Заявки от прогноза пика',
      text: 'Заявки от прогноза пика (attemptBasis = projected) — не от текущего ПМ.',
      source: 'strength-sport-builder.engine.ts:1823-1825,1951 · strength-sport.types.ts:527',
    });
  }

  // 15. Цель/фаза пика без даты старта — тейпер не привязан.
  const peakingNoDate =
    (snap.goal === 'peaking' || plan.goal === 'peaking' || weeksData.some((w) => w.phase === 'peaking')) &&
    !snap.competitionDate;
  if (peakingNoDate) {
    push({
      id: 'coach_peaking_no_date',
      severity: 'info',
      priority: 50,
      section: 'taper',
      title: 'Пик без даты старта',
      text: 'Цель/фаза пика без даты старта: тейпер не привязан к дате старта',
      source: 'strength-sport-wizard-nav.ts:630-652 · strength-sport.types.ts:460,464,529',
      action: stepAction('athlete', 'К атлету'),
    });
  }

  // 16. Готовность новичка: не оценена (info) / power-блок (warn).
  const readiness = plan.readiness;
  if (readiness && (readiness.assessed === false || readiness.stage === 'power_only')) {
    const powerOnly = readiness.stage === 'power_only';
    const missing = Array.isArray(readiness.missing) ? readiness.missing : [];
    const missingText = missing.length > 0 ? ` Не отмечено: ${missing.join(', ')}.` : '';
    push({
      id: 'coach_readiness',
      severity: powerOnly ? 'warn' : 'info',
      priority: 55,
      section: 'health',
      title: powerOnly ? 'Готовность новичка: power-блок' : 'Готовность новичка: не оценена',
      text: `${readiness.note}${missingText}`,
      source: 'strength-sport-ta-readiness.engine.ts:23-54 · strength-sport.types.ts:58-64,494',
    });
  }

  // 17. Masters: частота/периодизация; предупреждение builder при превышении капа.
  const masters = plan.masters;
  if (masters) {
    const maxSessionsPerWeek = weeksData.reduce(
      (m, w) => Math.max(m, Array.isArray(w.sessions) ? w.sessions.length : 0),
      0,
    );
    const snapDays = Number(snap.daysPerWeek);
    const actualFrequency =
      maxSessionsPerWeek > 0
        ? maxSessionsPerWeek
        : Number.isFinite(snapDays) && snapDays > 0
          ? Math.round(snapDays)
          : 0;
    const overCap = actualFrequency > masters.frequencyCap;
    const extra = `${masters.note}${masters.periodizationNote ? ` ${masters.periodizationNote}` : ''}`;
    push({
      id: 'coach_masters',
      severity: overCap ? 'warn' : 'info',
      priority: 60,
      section: 'health',
      title: `Masters ${masters.ageGroup}`,
      text: overCap
        ? `Masters ${masters.ageGroup}: ${actualFrequency} сессий/нед > ориентира ${masters.frequencyCap}/нед (IMWA/Huebner) — план превышает частотный ориентир. ${extra}`
        : `Masters ${masters.ageGroup}: частота в плане ${actualFrequency}/нед (ориентир ≤${masters.frequencyCap}/нед). ${extra}`,
      source:
        'strength-sport-builder.engine.ts:1702-1708 · strength-sport-ta-masters.engine.ts:43-83 · strength-sport.types.ts:495',
    });
  }

  // 18. Женский скрининг — только подсказки, не диагноз (info).
  const female = plan.female;
  if (female && Array.isArray(female.flags) && female.flags.length > 0) {
    const parts: string[] = [`Флаги: ${female.flags.join(', ')}.`];
    const prompts = Array.isArray(female.prompts) ? female.prompts.slice(0, 6) : [];
    if (prompts.length > 0) parts.push(prompts.join(' '));
    if (female.phasePolicy) parts.push(female.phasePolicy);
    if (female.ironPrompt) parts.push(female.ironPrompt);
    if (female.contraceptionNote) parts.push(female.contraceptionNote);
    if (female.note) parts.push(female.note);
    push({
      id: 'coach_female',
      severity: 'info',
      priority: 62,
      section: 'health',
      title: 'Женский скрининг: подсказка, не диагноз',
      text: parts.join(' '),
      source: 'strength-sport-ta-female.engine.ts:147-175 · strength-sport.types.ts:74-85,496',
    });
  }

  // 19. Журнал сессий: пусто (info) или advisories (warn, текст дословно).
  const logs = Array.isArray(opts?.logs) ? opts.logs : [];
  const analytics = sessionLogAnalytics(plan, logs, { nowMs: opts?.nowMs });
  const hasLogs = analytics.totalSets > 0;
  if (analytics.totalSets === 0) {
    push({
      id: 'coach_log_empty',
      severity: 'info',
      priority: 90,
      section: 'log',
      title: 'Журнал сессий пуст',
      text:
        'Журнал сессий пуст — отметьте подходы в «Тренировке» (журнал хранится локально на устройстве), ' +
        'и коуч разберёт make/miss и объём.',
      source: 'strength-sport-session-runner.engine.ts:116-127,1025-1041',
    });
  } else {
    for (const adv of analytics.advisories) {
      push({
        id: `coach_log_${adv.id}`,
        severity: 'warn',
        priority: 85,
        section: 'log',
        title: advisoryTitle(adv.id),
        text: adv.text,
        source: 'strength-sport-session-runner.engine.ts:1102-1124',
      });
    }
  }

  tips.sort((a, b) => a.priority - b.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const counts = {
    warn: tips.filter((t) => t.severity === 'warn').length,
    info: tips.filter((t) => t.severity === 'info').length,
  };
  const summary =
    tips.length === 0
      ? PLAN_COACH_EMPTY_SUMMARY
      : `${tips.length} подсказок: ${counts.warn} важных · ${counts.info} к сведению`;

  return {
    tips,
    counts,
    summary,
    disclaimer: PLAN_COACH_DISCLAIMER,
    hasLogs,
  };
}
