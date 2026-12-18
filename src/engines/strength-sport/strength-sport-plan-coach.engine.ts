/**
 * strength-sport-plan-coach.engine.ts — план-осознанный коуч ТА/стронга (волна 8).
 *
 * Собирает подсказки «что проверить в текущем плане» ТОЛЬКО из существующих полей
 * StrengthSportPlan и уже проверенных движков/текстов (ratioWarnings, volumeAudit,
 * inolAudit, forecast, readiness, masters, female, mockMeet, wlMeetPlan,
 * autoregulation, validation, weeklyLoadVolatility, sessionLogAnalytics, scoreCheckin).
 *
 * Новых числовых порогов, формул, PMID и медицинских рекомендаций здесь нет:
 * тексты либо цитируются из полей/движков, либо являются короткими обёртками.
 * Это подсказки (не автоправка весов); часть параметров — эвристики/методика,
 * РКИ в соревновательной ТА по большинству тем отсутствуют.
 */

import type { StrengthSportPlan } from './strength-sport.types';
import { sessionLogAnalytics, type SSessionSetLog } from './strength-sport-session-runner.engine';
import { weeklyLoadVolatility } from './strength-sport-trends.engine';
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
  /** Меньше = выше в списке; только сортировка, не порог. */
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

function isObj(x: unknown): x is Record<string, any> {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}

function tx(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function finiteNum(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function pushTip(
  tips: PlanCoachTip[],
  tip: Omit<PlanCoachTip, 'severity' | 'priority' | 'section'> & {
    severity: PlanCoachSeverity;
    priority: number;
    section: PlanCoachSection;
  },
) {
  if (!tip.text.trim()) return;
  tips.push(tip);
}

function stepAction(step: PlanCoachStep, label: string): PlanCoachAction {
  return { kind: 'step', step, label };
}

/**
 * Чистая сборка подсказок по плану и (опционально) журналу/чек-инам.
 * plan == null → пустой отчёт с честным summary.
 */
export function buildPlanCoach(
  plan: StrengthSportPlan | null | undefined,
  opts: PlanCoachOptions = {},
): PlanCoachReport {
  if (!plan || !isObj(plan)) {
    return {
      tips: [],
      counts: { warn: 0, info: 0 },
      summary: 'Плана нет — подсказки появятся после сборки.',
      disclaimer: PLAN_COACH_DISCLAIMER,
      hasLogs: false,
    };
  }

  const tips: PlanCoachTip[] = [];
  const p: any = plan;
  const snap: any = isObj(p.inputSnapshot) ? p.inputSnapshot : {};
  const weeksData: any[] = Array.isArray(p.weeksData) ? p.weeksData : [];

  // 1) Ошибки живой валидации по текущему плану (снимок plan.validation устаревает
  // после ручных правок/пересборки — читаем checkStrengthSportPlanLive).
  const errors: string[] = checkStrengthSportPlanLive(plan).errors;
  if (errors.length > 0) {
    tips.push({
      id: 'coach_validation_errors',
      severity: 'warn',
      priority: 5,
      section: 'data',
      title: 'Ошибки валидации плана',
      text: errors.join(' · '),
      source:
        'checkStrengthSportPlanLive(plan).errors; strength-sport-plan-validate.engine.ts; strength-sport-builder.engine.ts:1882',
      action: stepAction('params', 'К параметрам'),
    });
  }

  // 2) Placeholder-ПМ (демо-веса).
  const placeholders: string[] = Array.isArray(p.usedPlaceholderWorkMax)
    ? p.usedPlaceholderWorkMax.map((x: unknown) => String(x)).filter(Boolean)
    : [];
  if (placeholders.length > 0) {
    tips.push({
      id: 'coach_placeholder',
      severity: 'warn',
      priority: 10,
      section: 'data',
      title: 'План на placeholder-ПМ (демо-веса)',
      text:
        `Не заданы ПМ: ${placeholders.join(', ')} — веса от placeholder-базы 60/80/100/120 (демо); ` +
        'план не персональный. Заполните ПМ и пересоберите план.',
      source:
        'plan.usedPlaceholderWorkMax; strength-sport-pool.engine.ts:671-689; strength-sport-builder.engine.ts:1637-1644',
      action: stepAction('params', 'К ПМ'),
    });
  }

  // 3) Мягкие предупреждения соотношений лифтов (тексты уже рассчитаны).
  for (const r of Array.isArray(p.ratioWarnings) ? p.ratioWarnings : []) {
    if (!isObj(r)) continue;
    const txt = tx(r.text);
    if (!txt) continue;
    tips.push({
      id: `coach_ratio_${tx(r.id) || 'lift'}`,
      severity: 'warn',
      priority: 15,
      section: 'plan',
      title: `Соотношение лифтов: ${tx(r.label) || tx(r.id) || 'проверьте'}`,
      text: `${txt} (значение ${String(r.value)}; коридор ${Array.isArray(r.band) ? r.band.join('–') : '—'}).`,
      source: `${tx(r.source) || 'docs/TA-PLANNER-AUDIT-2026-11.md §6.3'}; strength-sport-ta-ratios.engine.ts:66-69`,
      action: stepAction('params', 'К параметрам'),
    });
  }

  // 4) Авторегуляция (ACWR/VBT/HRV/e1RM) — только готовые flags/advice/note.
  const auto = isObj(p.autoregulation) ? p.autoregulation : null;
  if (
    auto &&
    ((Array.isArray(auto.flags) && auto.flags.length) || (Array.isArray(auto.advice) && auto.advice.length))
  ) {
    const lvl = String(auto.level || 'ok');
    const sev: PlanCoachSeverity = lvl === 'high' ? 'warn' : 'info';
    tips.push({
      id: 'coach_autoregulation',
      severity: sev,
      priority: lvl === 'high' ? 20 : 65,
      section: 'health',
      title: lvl === 'high' ? 'Авторегуляция: высокий сигнал' : 'Авторегуляция: к сведению',
      text: [
        ...(Array.isArray(auto.flags) ? auto.flags : []),
        ...(Array.isArray(auto.advice) ? auto.advice : []),
        tx(auto.note),
      ]
        .filter(Boolean)
        .join(' · '),
      source: `${tx(auto.source) || 'strength-sport-ta-autoregulation.engine.ts'}; plan.autoregulation`,
    });
  }

  // 5) Предупреждения mock-старта / правил попыток.
  const meetWarnings: string[] = [];
  if (Array.isArray(p.mockMeetWarnings)) meetWarnings.push(...p.mockMeetWarnings.map(String));
  if (Array.isArray(p.mockMeet?.warnings)) meetWarnings.push(...p.mockMeet.warnings.map(String));
  const meetRule = tx(p.wlMeetPlan?.entryRuleWarning);
  const meetRules: string[] = Array.isArray(p.wlMeetPlan?.rulesWarnings) ? p.wlMeetPlan.rulesWarnings.map(String) : [];
  const allMeetWarnings = Array.from(
    new Set([...meetWarnings, ...(meetRule ? [meetRule] : []), ...meetRules].filter(Boolean)),
  );
  if (allMeetWarnings.length > 0) {
    tips.push({
      id: 'coach_meet_rules',
      severity: 'warn',
      priority: 25,
      section: 'meet',
      title: 'Правила попыток / mock-старт',
      text: allMeetWarnings.join(' · '),
      source:
        'plan.mockMeetWarnings / plan.wlMeetPlan.rulesWarnings; strength-sport-attempts.engine.ts:296-314; strength-sport-derived.engine.ts:47-54; strength-sport-builder.engine.ts:1793',
    });
  }

  // 6) Даты: старт позже соревнования.
  const startDate = tx(snap.startDate);
  const compDate = tx(snap.competitionDate);
  if (startDate && compDate && startDate > compDate) {
    tips.push({
      id: 'coach_dates_order',
      severity: 'warn',
      priority: 30,
      section: 'taper',
      title: 'Порядок дат старта и соревнования',
      text: 'Дата старта позже даты соревнования — тейпер не построится.',
      source: 'plan.inputSnapshot.startDate/competitionDate; strength-sport-wizard-nav.ts:250-261',
      action: stepAction('athlete', 'К атлету'),
    });
  }

  // 7) Стронгмен без контеста.
  const contestEvents = Array.isArray(snap.contest?.events) ? snap.contest.events : [];
  if (p.mode === 'strongman' && contestEvents.length === 0) {
    tips.push({
      id: 'coach_strongman_no_contest',
      severity: 'warn',
      priority: 32,
      section: 'meet',
      title: 'Контест не задан',
      text: 'Контест не задан — будет базовый силовой блок.',
      source:
        'plan.inputSnapshot.contest; strength-sport-wizard-nav.ts:274-281; strength-sport-builder.engine.ts:913-940',
      action: stepAction('params', 'К параметрам'),
    });
  }

  // 8) Пик без даты старта.
  const hasPeaking =
    snap.goal === 'peaking' || p.goal === 'peaking' || weeksData.some((w) => isObj(w) && w.phase === 'peaking');
  if (hasPeaking && !compDate) {
    tips.push({
      id: 'coach_peaking_no_date',
      severity: 'info',
      priority: 35,
      section: 'taper',
      title: 'Пик без даты старта',
      text: 'Цель/фаза пика без даты старта: тейпер не привязан к дате соревнования.',
      source:
        'plan.inputSnapshot.competitionDate; strength-sport-builder.engine.ts:737-740; strength-sport-progression.ts:243-258; strength-sport-taper.engine.ts',
      action: stepAction('athlete', 'К атлету'),
    });
  }

  // 9) Волатильность недельной нагрузки (готовое warning из trends.engine).
  const vol = weeklyLoadVolatility(weeksData as any);
  if (vol.warning) {
    tips.push({
      id: 'coach_weekly_volatility',
      severity: 'warn',
      priority: 38,
      section: 'volume',
      title: 'Скачок недельного объёма',
      text: vol.warning,
      source: 'strength-sport-trends.engine.ts:327,347-377 (weeklyLoadVolatility)',
    });
  }

  // 10) Готовность новичка (IWF L1) — готовая запись plan.readiness.
  const readiness = isObj(p.readiness) ? p.readiness : null;
  if (readiness) {
    if (readiness.stage === 'power_only') {
      tips.push({
        id: 'coach_readiness_power_only',
        severity: 'warn',
        priority: 40,
        section: 'health',
        title: 'Готовность новичка: power-only',
        text: [
          tx(readiness.note),
          Array.isArray(readiness.missing) && readiness.missing.length
            ? `Не хватает: ${readiness.missing.join(', ')}`
            : '',
        ]
          .filter(Boolean)
          .join(' · '),
        source:
          'plan.readiness; strength-sport-ta-readiness.engine.ts:23-53; strength-sport-builder.engine.ts:523-526,1749-1752',
      });
    } else if (readiness.assessed === false) {
      tips.push({
        id: 'coach_readiness_not_assessed',
        severity: 'info',
        priority: 55,
        section: 'health',
        title: 'Готовность новичка не оценена',
        text: tx(readiness.note) || 'Чек-лист IWF L1 не заполнен — план строится с оглядкой на базу.',
        source: 'plan.readiness; strength-sport-ta-readiness.engine.ts:23-53',
      });
    }
  }

  // 11) Masters: превышение возрастного лимита частоты (кап из plan.masters).
  const masters = isObj(p.masters) ? p.masters : null;
  if (masters) {
    const cap = finiteNum(masters.frequencyCap);
    const maxSessions = weeksData.reduce(
      (mx, w) => Math.max(mx, isObj(w) && Array.isArray(w.sessions) ? w.sessions.length : 0),
      0,
    );
    // Фактический максимум сессий в неделю по плану важнее запрошенного слайдера:
    // masters-cap уже мог срезать дни (5 запрошено → 3 в плане) — не врём о превышении.
    const days = maxSessions > 0 ? maxSessions : (finiteNum(snap.daysPerWeek) ?? 0);
    const over = cap != null && days > cap;
    tips.push({
      id: over ? 'coach_masters_frequency' : 'coach_masters',
      severity: over ? 'warn' : 'info',
      priority: over ? 45 : 70,
      section: 'health',
      title: over ? 'Masters: частота выше возрастного капa' : 'Masters: возрастные ориентиры',
      text: [
        over ? `Частота ${days} дн/нед выше капa ${cap} для ${tx(masters.ageGroup) || 'возрастной группы'}.` : '',
        tx(masters.note),
        tx(masters.periodizationNote),
      ]
        .filter(Boolean)
        .join(' · '),
      source:
        'plan.masters; strength-sport-ta-masters.engine.ts:43-82; strength-sport-builder.engine.ts:1648-1652,1753-1756',
    });
  }

  // 12) Женский скрининг — только подсказки, не диагноз.
  const female = isObj(p.female) ? p.female : null;
  if (female && Array.isArray(female.flags) && female.flags.length > 0) {
    const prompts: string[] = Array.isArray(female.prompts) ? female.prompts.slice(0, 6).map(String) : [];
    tips.push({
      id: 'coach_female_flags',
      severity: 'info',
      priority: 60,
      section: 'health',
      title: 'Женский скрининг: подсказки',
      text: [
        prompts.join(' · '),
        tx(female.note),
        tx(female.phasePolicy),
        tx(female.ironPrompt),
        tx(female.contraceptionNote),
      ]
        .filter(Boolean)
        .join(' · '),
      source: 'plan.female; strength-sport-ta-female.engine.ts:147-170 (подсказки, не диагноз)',
    });
  }

  // 13) Объём/интенсивность: high/low недели (готовые поля volumeAudit).
  const va = isObj(p.volumeAudit) ? p.volumeAudit : null;
  if (va) {
    const highWeeks: number[] = Array.isArray(va.highWeeks) ? va.highWeeks : [];
    const lowWeeks: number[] = Array.isArray(va.lowWeeks) ? va.lowWeeks : [];
    if (highWeeks.length > 0) {
      tips.push({
        id: 'coach_volume_high',
        severity: 'warn',
        priority: 48,
        section: 'volume',
        title: 'Объём выше среднего по рабочим неделям',
        text: `Недели выше среднего: ${highWeeks.join(', ')}. ${tx(va.note)}`.trim(),
        source: 'plan.volumeAudit.highWeeks; strength-sport-ta-volume-audit.engine.ts:160-163,169',
      });
    }
    if (lowWeeks.length > 0) {
      tips.push({
        id: 'coach_volume_low',
        severity: 'info',
        priority: 49,
        section: 'volume',
        title: 'Объём ниже среднего по рабочим неделям',
        text: `Недели ниже среднего: ${lowWeeks.join(', ')}. ${tx(va.note)}`.trim(),
        source: 'plan.volumeAudit.lowWeeks; strength-sport-ta-volume-audit.engine.ts:160-163,169',
      });
    }
  }

  // 14) INOL: статусы недель и предупреждения сессий (готовые поля inolAudit).
  const inol = isObj(p.inolAudit) ? p.inolAudit : null;
  if (inol && Array.isArray(inol.weeks)) {
    for (const w of inol.weeks) {
      if (!isObj(w)) continue;
      if (w.status === 'high' || w.status === 'low') {
        const target = Array.isArray(w.target) ? ` (цель ${w.target.join('–')})` : '';
        tips.push({
          id: `coach_inol_week_${String(w.week)}`,
          severity: w.status === 'high' ? 'warn' : 'info',
          priority: w.status === 'high' ? 50 : 51,
          section: 'volume',
          title:
            w.status === 'high' ? `INOL недели ${String(w.week)} выше цели` : `INOL недели ${String(w.week)} ниже цели`,
          text: `${tx(w.phase) || 'неделя'} · INOL ${String(w.compInol)}${target} · статус ${String(w.status)}. ${tx(inol.note)}`.trim(),
          source: 'plan.inolAudit.weeks; strength-sport-ta-inol.engine.ts:90-102,170-177',
        });
      }
      for (const s of Array.isArray(w.sessions) ? w.sessions : []) {
        if (!isObj(s) || !Array.isArray(s.warnings)) continue;
        for (const warning of s.warnings) {
          const txt = tx(warning);
          if (!txt) continue;
          tips.push({
            id: `coach_inol_session_${String(s.week)}_${String(s.day)}_${tips.length}`,
            severity: 'warn',
            priority: 52,
            section: 'volume',
            title: `INOL сессии: нед ${String(s.week)}, день ${String(s.day)}`,
            text: txt,
            source: 'plan.inolAudit.weeks[].sessions[].warnings; strength-sport-ta-inol.engine.ts:152-158',
          });
        }
      }
    }
  }

  // 15) Прогноз пика + заявки от прогноза.
  const forecast = isObj(p.forecast) ? p.forecast : null;
  if (forecast) {
    const range = Array.isArray(forecast.totalRange) ? forecast.totalRange : null;
    tips.push({
      id: 'coach_forecast',
      severity: 'info',
      priority: 58,
      section: 'plan',
      title: 'Прогноз пика (ориентир)',
      text: [
        tx(forecast.note),
        range ? `Диапазон тотала: ${range[0]}–${range[1]} кг (шум ±${String(forecast.noisePct)}%).` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      source: `${tx(forecast.source) || 'strength-sport-ta-forecast.engine.ts:15-25,88-99'}; plan.forecast`,
    });
  }
  if (p.attemptBasis === 'projected' && forecast) {
    tips.push({
      id: 'coach_attempt_basis',
      severity: 'info',
      priority: 59,
      section: 'meet',
      title: 'Заявки от прогноза пика',
      text: 'Заявки от прогноза пика (attemptsFromForecast) — не от текущего ПМ; проверьте их перед стартом.',
      source: 'plan.attemptBasis; strength-sport-builder.engine.ts:1770-1772,1875',
    });
  }

  // 16) Чек-ин (через существующий scoreCheckin; без своей шкалы).
  if (Array.isArray(opts.checkins) && opts.checkins.length > 0) {
    const last: any = opts.checkins[opts.checkins.length - 1];
    if (isObj(last) && ['eventFatigue', 'grip', 'back', 'sleep', 'appetite'].every((k) => finiteNum(last[k]) != null)) {
      try {
        const scored = scoreCheckin({
          eventFatigue: Number(last.eventFatigue),
          grip: Number(last.grip),
          back: Number(last.back),
          sleep: Number(last.sleep),
          appetite: Number(last.appetite),
        });
        if (scored.suggestDeload) {
          tips.push({
            id: 'coach_checkin',
            severity: 'warn',
            priority: 76,
            section: 'health',
            title: 'Чек-ин советует делод',
            text: `Последний недельный чек-ин: ${scored.score}/5 — scoreCheckin советует делод; обсудите с тренером.`,
            source: 'opts.checkins; strength-sport-planner-pro.engine.ts:102-106; strength-sport-trends.engine.ts',
          });
        }
      } catch {
        /* битый чек-ин не ломает отчёт */
      }
    }
  }

  // 17) Журнал сессий: пусто/advоизоры (готовые тексты sessionLogAnalytics).
  const logs = Array.isArray(opts.logs) ? opts.logs : [];
  const analytics = sessionLogAnalytics(plan, logs, { nowMs: opts.nowMs });
  const hasLogs = analytics.totalSets > 0;
  if (!hasLogs) {
    tips.push({
      id: 'coach_log_empty',
      severity: 'info',
      priority: 85,
      section: 'log',
      title: 'Журнал сессий пуст',
      text: 'Журнал сессий пуст — отметьте подходы в «Тренировке», чтобы появились make/miss и объём 7 д.',
      source: 'opts.logs; strength-sport-session-runner.engine.ts:21,58-68,575-683',
    });
  } else {
    for (const adv of analytics.advisories) {
      tips.push({
        id: `coach_log_${adv.id}`,
        severity: 'warn',
        priority: 80,
        section: 'log',
        title: 'Журнал сессий: эвристика',
        text: adv.text,
        source: 'strength-sport-session-runner.engine.ts:646-668 (sessionLogAnalytics.advisories)',
      });
    }
  }

  tips.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const warn = tips.filter((t) => t.severity === 'warn').length;
  const info = tips.length - warn;
  const summary =
    tips.length === 0
      ? 'Критичных подсказок нет — план выглядит согласованным.'
      : `${tips.length} подсказок: ${warn} важных · ${info} к сведению`;
  return {
    tips,
    counts: { warn, info },
    summary,
    disclaimer: PLAN_COACH_DISCLAIMER,
    hasLogs,
  };
}
