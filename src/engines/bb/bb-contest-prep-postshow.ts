/**
 * bb-contest-prep-postshow.ts — Post-show планы восстановления / обратной диеты,
 * печатная HTML-сводка contest prep, журнал корректировок и комплаенс тренировок.
 * Вынесено из `bb-contest-prep.engine.ts`.
 */

import { ruCount, RU_DAYS } from '../ru-plural';
import {
  CATEGORY_PROFILES,
  PREP_PHASE_LABELS,
  buildPeakWeek,
  buildShowTimeline,
  configFromPlan,
  isoAddDays,
  isoToday,
  prepFatFloorGPerKg,
  resolvePeakStrategy,
  type BBContestPrepPlan,
  type PrepPhaseKey,
} from './bb-contest-prep.engine';
import {
  postShowRecoveryMarkers,
  postShowComedownNotes,
  type PostShowWeekEntry,
} from './bb-prep-post-show-log.engine';

export interface PostShowPlan {
  durationDays: number;       // 7–14
  kcal: number;               // поддерживающий уровень (после дефицита подготовки)
  proteinG: number;
  waterLiters: number;        // стабильно
  notes: string[];            // питание/добавки
  training: string[];         // тренировки
  weightCheck: string;
}

export interface ReverseDietWeek {
  week: 1 | 2 | 3 | 4;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  note: string;
}

/** Определить актуальный вес сцены (приоритет: явный stageWeightKg / лог веса → startingWeightKg). */
export function resolveStageWeightKg(
  plan: BBContestPrepPlan,
  opts?: { stageWeightKg?: number; weightLog?: Array<{ weightKg?: number; weight?: number }> },
): number {
  if (opts?.stageWeightKg != null && Number.isFinite(opts.stageWeightKg) && opts.stageWeightKg > 30) {
    return opts.stageWeightKg;
  }
  const log = opts?.weightLog;
  if (Array.isArray(log) && log.length > 0) {
    const last = log[log.length - 1];
    const lw = Number(last?.weightKg ?? last?.weight);
    if (Number.isFinite(lw) && lw > 30) return lw;
  }
  const planStage = Number((plan as any)?.preparation?.stageWeightKg);
  if (Number.isFinite(planStage) && planStage > 30) return planStage;
  return plan.preparation.startingWeightKg;
}

export function postShowReverseDiet(
  plan: BBContestPrepPlan,
  opts?: { referenceCalories?: number; stageWeightKg?: number; weightLog?: Array<{ weightKg?: number; weight?: number }> },
): ReverseDietWeek[] {
  const w = resolveStageWeightKg(plan, opts);
  const post = buildPostShowPlan(plan, opts);
  const fatG = Math.max(30, Math.round(w * prepFatFloorGPerKg(plan.sex)));
  const proteinG = post.proteinG;
  const cap = Math.round(w * 33);
  return ([1, 2, 3, 4] as const).map(week => {
    const kcal = Math.min(cap, post.kcal + (week - 1) * 100);
    const carbsG = Math.max(50, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
    return {
      week, kcal, proteinG, fatG, carbsG,
      note: week === 1
        ? 'Обратная диета: нед 1/4 — поддержание, белок 2 г/кг, вес +1–2 кг (гликоген/вода) — норма.'
        : `Обратная диета: нед ${week}/4 — +${(week - 1) * 100} ккал к поддержанию (угли +${(week - 1) * 25} г/нед).`,
    };
  });
}

export interface RecoveryDietWeek {
  /** 1..12 — окно восстановления (Buechel 2026: 1–6 мес; кривая ведёт до plateau). */
  week: number;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  note: string;
}

export function postShowRecoveryDiet(
  plan: BBContestPrepPlan,
  opts?: { referenceCalories?: number; stageWeightKg?: number; weightLog?: Array<{ weightKg?: number; weight?: number }> },
): RecoveryDietWeek[] {
  const w = resolveStageWeightKg(plan, opts);
  const post = buildPostShowPlan(plan, opts);
  const fatG = Math.max(plan.sex === 'female' ? 40 : 30, Math.round(w * prepFatFloorGPerKg(plan.sex)));
  const proteinG = post.proteinG;
  const cap = post.kcal + 800;
  const floor = plan.sex === 'female' ? 1400 : 1200;
  return Array.from({ length: 12 }, (_, i) => {
    const week = i + 1;
    const kcal = Math.max(floor, Math.min(cap, post.kcal + 300 + (week - 1) * 75));
    const carbsG = Math.max(50, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
    return {
      week, kcal, proteinG, fatG, carbsG,
      note: week === 1
        ? 'Recovery: нед 1/12 — острый подъём до maintenance+300 (гликоген/вода вернутся, вес +1–3 кг — норма, голод спадёт). Цель regain 10–15% веса сцены за 1–6 мес (Buechel 2026).'
        : `Recovery: нед ${week}/12 — плавный набор к offseason (кап +800 ккал); восстановление — активная фаза 1–6 мес с мультисистемным контролем (сон/голод/цикл/сила).`,
    };
  });
}

/** Активная post-show кривая по треку плана (recovery — дефолт). */
export function activePostShowCurve(plan: BBContestPrepPlan): Array<ReverseDietWeek | RecoveryDietWeek> {
  return plan.postShowTrack === 'reverse' ? postShowReverseDiet(plan) : postShowRecoveryDiet(plan);
}

/** План восстановления после шоу. */
export function buildPostShowPlan(
  plan: BBContestPrepPlan,
  opts?: { referenceCalories?: number; stageWeightKg?: number; weightLog?: Array<{ weightKg?: number; weight?: number }> },
): PostShowPlan {
  const w = resolveStageWeightKg(plan, opts);
  const maintenance = Math.max(
    (opts?.referenceCalories && opts.referenceCalories > 1200 ? opts.referenceCalories : plan.preparation.currentCalories) + 300,
    Math.round(w * 26),
  );
  const proteinG = Math.round(w * 2.0);
  return {
    durationDays: 84,
    kcal: maintenance,
    proteinG,
    waterLiters: 3,
    notes: [
      `Калории на поддерживающем уровне (~${maintenance} ккал/день): неделя 1 — острый подъём к maintenance+300, далее плавный набор (кривая ниже), не уходите в профицит одним скачком.`,
      'Белок 2.0 г/кг сохраняется первые 1–2 недели — восстановление мышц после пик-недели.',
      'Вода и натрий стабильны: никаких резких манипуляций после шоу.',
      'Креатин и привычные добавки можно возвращать без ограничений.',
      'Цель восстановления: regain 10–15% веса сцены за 1–6 мес, маркеры — сон ≥7 ч, голод ≤3, возврат цикла/либидо, сила ≥95% (Buechel 2026; AUT 2026: восстановление — активная фаза с мультисистемным контролем).',
      'Не начинайте новый преп раньше, чем восстановление завершено (1–6 мес; некоторые атлеты — раз в 1–2 года).',
    ],
    training: [
      'Неделя 1: лёгкие full-body сессии 2–3×/нед (50–60% веса), ходьба/лёгкое кардио — удовольствие, не результат.',
      'Неделя 2: постепенный возврат к обычной схеме (объём +10–15%/нед), без отказных серий в первые дни.',
      'Позирование можно прекратить или оставить 10–15 мин/день по желанию.',
    ],
    weightCheck: `Контроль веса: допустимо +1–2 кг в первую неделю (гликоген/вода — норма). Если рост >2 кг за неделю — скорректируйте калории на −150 и оцените через 5–7 дней.`,
  };
}

function escHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** RED-S/железо-сигналы для женской подготовки (только предупреждения, без авто-изменений). */
export function prepNutritionSignals(plan: BBContestPrepPlan): string[] {
  if (plan.sex !== 'female') return [];
  const signals: string[] = [];
  const rate = plan.preparation.targetRatePctPerWeek;
  if (rate > 0.5) {
    signals.push(`RED-S: темп ${rate}%/нед выше безопасного 0.5% — риск низкой энергетической доступности; рекомендуемый темп 0.4–0.5%/нед (IOC REDs).`);
  }
  signals.push('Железо: дефицит типичен на женской сушке — красное мясо/печень/шпинат, контроль ферритина.');
  signals.push('Кальций: 1000–1200 мг/день — защита костей при низком % жира.');
  signals.push('Цикл: лютеиновая фаза — задержка воды +0.5–1 кг; анализ по среднему за 7 дней, не паниковать.');
  return signals;
}

export function buildContestPrepPrintHtml(
  plan: BBContestPrepPlan,
  extra?: { compliance?: PrepTrainingCompliance; postShowLog?: PostShowWeekEntry[]; monitor?: string[]; emergency?: string[] },
): string {
  const profile = CATEGORY_PROFILES[plan.category];
  const post = buildPostShowPlan(plan);
  const cfg = configFromPlan(plan);
  const peakWeek = buildPeakWeek(cfg, {
    ...(plan.peakWeek.carbDoseGPerKg != null ? { carbDoseGPerKg: plan.peakWeek.carbDoseGPerKg } : {}),
    allowPastShow: true,
  });
  const strategy = resolvePeakStrategy(plan);
  const timeline = buildShowTimeline(cfg);
  const rows = (arr: string[]): string => arr.map(n => `<li>${escHtml(n)}</li>`).join('');

  return `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8">
<title>🏁 Contest Prep — ${escHtml(plan.showDate)}</title>
<style>
  body{font-family:system-ui,sans-serif;margin:24px;color:#111;font-size:12px;line-height:1.5}
  h1{font-size:18px;margin:0 0 4px}h2{font-size:13px;margin:16px 0 6px;border-bottom:1px solid #ddd;padding-bottom:3px}
  table{border-collapse:collapse;width:100%;margin:6px 0}
  th,td{border:1px solid #ccc;padding:4px 8px;text-align:left;font-size:11px}
  th{background:#f4f4f5}.muted{color:#666;font-size:11px}.warn{color:#b91c1c;font-size:11px}
  ul{margin:4px 0 8px;padding-left:18px}li{margin:2px 0}
</style></head><body>
<h1>🏁 Contest Prep — бодибилдинг</h1>
<div class="muted">Шоу: ${escHtml(plan.showDate)} · ${escHtml(profile?.label ?? plan.category)} · ${plan.sex === 'female' ? 'жен' : 'муж'} · ${plan.preparation.startingWeightKg} кг · темп ${plan.preparation.targetRatePctPerWeek}%/нед</div>
<div class="muted">Подготовка ${plan.preparation.weeks} нед (финал ${plan.preparation.finalWeeks}) · taper ${plan.taper.weeks} нед · пик-неделя 7 дн · ${plan.preparation.currentCalories} ккал · ${plan.preparation.stepsPerDay} шагов · кардио ${plan.preparation.cardioMinutesPerWeek} мин/нед</div>
<div class="muted">Стратегия пика: ${escHtml(strategy)}${plan.peakWeek.carbDoseGPerKg != null ? ` · trial-доза ${plan.peakWeek.carbDoseGPerKg} г/кг` : ''}</div>

<h2>🗺 Фазы</h2>
<table><tr><th>Фаза</th><th>Недели</th><th>Даты</th><th>Задача</th></tr>
${plan.phases.map(p => `<tr><td><b>${escHtml(p.label)}</b></td><td>${p.key === 'show_day' ? 'день шоу' : p.key === 'post_show' ? 'после шоу' : `${p.weekStart}–${p.weekEnd}`}</td><td>${p.dateStart} — ${p.dateEnd}</td><td>${escHtml(p.note)}</td></tr>`).join('')}
</table>

<h2>📉 Кривая taper (объём ↓, интенсивность сохраняется, RIR 2–4)</h2>
<table><tr><th>Неделя</th><th>Объём</th><th>Интенсивность (вес)</th><th>RIR</th></tr>
${plan.taper.volumeProfile.map((v, i) => `<tr><td>${plan.taper.weeks - i}</td><td>${Math.round(v * 100)}%</td><td>${Math.round(plan.taper.intensityProfile[i] * 100)}%</td><td>${plan.taper.rirProfile[i]?.[0]}–${plan.taper.rirProfile[i]?.[1]}</td></tr>`).join('')}
</table>

<h2>💧 Carb Budget & SGLT1 (PRO)</h2>
<div class="muted">Бюджет загрузки: ${(() => { const loads=peakWeek.filter(d=>d.phase.startsWith('load')); const total=loads.reduce((a,d)=>a+d.carbsG,0); const perKg=(total/plan.preparation.startingWeightKg).toFixed(1); const dist=loads.map(d=>d.carbsG).join('/'); return `total ${total}г (${perKg}г/кг) — распределение ${dist}г`; })()} · SGLT1: натрий держать stable до D-1, иначе карбы не всосутся. Гликоген тащит 2.7-3г воды/г. FODMAP low: рис/хлебцы/картофель/мёд/джем — без бобовых/лука/капусты.</div>

<h2>🍚 Пик-неделя (по дням)</h2>
<table><tr><th>День</th><th>Фаза</th><th>Ккал</th><th>Б/У/Ж</th><th>💧 Вода</th><th>Na мг</th><th>🏋️ Тренировка</th><th>🎭 Позы</th></tr>
${peakWeek.map(d => `<tr><td>${d.day === 7 ? '🎬 Show' : `Д${d.day}`}</td><td>${escHtml(d.phaseLabel)}</td><td>${d.kcal}</td><td>${d.proteinG}/${d.carbsG}/${d.fatG}</td><td>${d.waterLiters} л</td><td>${d.sodiumMg}</td><td>${escHtml(d.training.type)}</td><td>${d.posingMinutes}'</td></tr>`).join('')}
</table>

<h2>🎬 Таймлайн Show Day</h2>
<table><tr><th>Время</th><th>Действие</th><th>Детали</th></tr>
${timeline.map(t => `<tr><td>${t.time}</td><td><b>${escHtml(t.action)}</b></td><td>${escHtml(t.detail)}</td></tr>`).join('')}
</table>

<h2>🔄 Post-show (${ruCount(post.durationDays, RU_DAYS)})</h2>
<ul>${rows(post.notes)}</ul>
<div class="muted">🏋️ ${escHtml(post.training.join(' '))}</div>
<div class="muted">⚖️ ${escHtml(post.weightCheck)}</div>
${(() => {
  const log = (extra?.postShowLog ?? []).filter(e => e && Number.isInteger(e.week));
  if (log.length === 0) return '';
  const last = [...log].sort((a, b) => a.week - b.week)[log.length - 1];
  const m = postShowRecoveryMarkers(last, resolveStageWeightKg(plan));
  return `<h2>🔄 Восстановление post-show (лог ${m.recoveredCount}/5)</h2>` +
    `<table><tr><th>Нед</th><th>Дата</th><th>Вес</th><th>Сон</th><th>Голод</th><th>Цикл</th><th>Сила %</th></tr>` +
    [...log].sort((a, b) => a.week - b.week).map(e =>
      `<tr><td>${e.week}</td><td>${escHtml(e.dateIso)}</td><td>${e.weightKg ?? '—'}</td>` +
      `<td>${e.sleepH ?? '—'}</td><td>${e.hunger1_5 ?? '—'}</td><td>${escHtml(e.cycle ?? '—')}</td>` +
      `<td>${e.strengthReturnPct ?? '—'}</td></tr>`).join('') +
    `</table><div class="muted">Маркеры: вес +10% ${m.weightRegained ? '✓' : '—'} · сон ${m.sleepOk ? '✓' : '—'} · голод ${m.hungerOk ? '✓' : '—'} · цикл ${m.cycleOk ? '✓' : '—'} · сила ${m.strengthOk ? '✓' : '—'}</div>` +
    `<ul>${rows(postShowComedownNotes())}</ul>`;
})()}

<h2>⚖️ Адаптация по весу</h2>
<div class="muted">Анализ средних за 7 дней; целевой темп ${plan.preparation.targetRatePctPerWeek}%/нед. Одна переменная за раз: калории ±150–175 ИЛИ кардио ±20 мин/нед. В taper/пик корректировки запрещены.</div>

${extra?.compliance ? `<h2>📈 Выполнение тренировок (план vs факт)</h2>
<table><tr><th>Нед</th><th>Фаза</th><th>План</th><th>Факт</th><th>%</th><th>Статус</th></tr>
${extra.compliance.weeks.map(c => `<tr><td>${c.week}</td><td>${escHtml(c.phase ? PREP_PHASE_LABELS[c.phase] : '—')}</td><td>${c.plannedSets}</td><td>${c.actualSets}</td><td>${Math.round(c.pct * 100)}%</td><td>${c.status}</td></tr>`).join('')}
</table>
<div class="muted">Итого: ${Math.round(extra.compliance.overallPct * 100)}% от плана · завершено недель ${extra.compliance.completedWeeks}/${extra.compliance.elapsedWeeks}. ${escHtml(extra.compliance.recommendation)}</div>` : ''}

${plan.sex === 'female' ? `<h2>♀ Питание и RED-S (женская подготовка)</h2><ul>${rows(prepNutritionSignals(plan))}</ul>` : ''}
${plan.safety.warnings.length > 0 ? `<h2>⚠️ Предупреждения</h2><ul>${rows(plan.safety.warnings)}</ul>` : ''}
${plan.safety.requiresReview ? `<div class="warn">🩺 Требуется профессиональное сопровождение: ${escHtml(plan.safety.contraindications.join(', '))}. Агрессивные режимы отключены.</div>` : ''}
${(plan.adjustments?.length ?? 0) > 0 ? `<h2>📝 История корректировок</h2><table><tr><th>Дата</th><th>Причина</th><th>Ккал</th><th>Кардио</th><th>Источник</th></tr>${(plan.adjustments ?? []).map(a => `<tr><td>${escHtml(a.date)}</td><td>${escHtml(a.reason)}</td><td>${a.caloriesDelta > 0 ? '+' : ''}${a.caloriesDelta}</td><td>${a.cardioDelta > 0 ? '+' : ''}${a.cardioDelta}</td><td>${escHtml(a.source)}</td></tr>`).join('')}</table>` : ''}
${extra?.monitor && extra.monitor.length > 0 ? `<h2>📓 Монитор пик-недели (PRO-4)</h2><ul>${rows(extra.monitor)}</ul>` : ''}
${extra?.emergency && extra.emergency.length > 0 ? `<h2>🚑 Экстренная карточка шоу-дня (PRO-4)</h2><ul>${rows(extra.emergency)}</ul><div class="warn">При спутанности/судорогах/боли в груди — немедленно медицинская помощь; это не «плохая форма».</div>` : ''}
<div class="muted" style="margin-top:16px">Расчёт не заменяет работу с врачом и тренером. Диуретики и фармакология не назначаются.</div>
</body></html>`;
}

export interface PrepAdjustment {
  date: string;            // ISO yyyy-mm-dd
  reason: string;
  caloriesDelta: number;   // ккал (0 если не менялись)
  cardioDelta: number;     // мин/нед (0 если не менялись)
  weightStatus: string;    // статус адаптации (on_track/too_fast/too_slow/...)
  source: 'user' | 'auto';
}

/** Добавить запись в историю корректировок плана (не мутирует входной объект). */
export function recordPrepAdjustment(
  plan: BBContestPrepPlan,
  adjustment: Omit<PrepAdjustment, 'date'> & { date?: string },
): BBContestPrepPlan {
  const entry: PrepAdjustment = {
    date: adjustment.date ?? isoToday(),
    reason: adjustment.reason,
    caloriesDelta: adjustment.caloriesDelta,
    cardioDelta: adjustment.cardioDelta,
    weightStatus: adjustment.weightStatus,
    source: adjustment.source,
  };
  return {
    ...plan,
    updatedAt: new Date().toISOString(),
    adjustments: [...(plan.adjustments ?? []), entry].slice(-20),
  };
}

export interface PrepTrainingWeekCompliance {
  week: number;
  phase: PrepPhaseKey | null;
  dateStart: string;
  dateEnd: string;
  plannedSets: number;
  actualSets: number;
  pct: number; // 0..1+ (факт/план)
  status: 'upcoming' | 'done' | 'partial' | 'missed';
}

export interface PrepTrainingCompliance {
  weeks: PrepTrainingWeekCompliance[];
  overallPct: number;
  completedWeeks: number;
  elapsedWeeks: number;
  recommendation: string;
}

/** Выполнение тренировочных недель contest prep по дневнику. */
export function prepTrainingCompliance(
  plan: BBContestPrepPlan,
  bbWeeks: Array<{ week: number; contestPhase?: string; plannedSets: number }>,
  sessions: Array<{ date: string; totalSets?: number }>,
): PrepTrainingCompliance {
  const today = isoToday();
  const phaseByWeek = new Map<number, PrepPhaseKey>();
  const datesByWeek = new Map<number, { start: string; end: string }>();
  for (const p of plan.phases) {
    if (p.key === 'show_day' || p.key === 'post_show') continue;
    for (let w = p.weekStart; w <= p.weekEnd; w++) {
      const offset = (w - p.weekStart) * 7;
      phaseByWeek.set(w, p.key);
      datesByWeek.set(w, { start: isoAddDays(p.dateStart, offset), end: isoAddDays(p.dateStart, offset + 6) });
    }
  }
  const weekDates = (week: number): { start: string; end: string } => {
    const d = datesByWeek.get(week);
    return d ?? { start: '', end: '' };
  };

  const weeks: PrepTrainingWeekCompliance[] = bbWeeks
    .filter(w => w.week >= 1)
    .map(w => {
      const { start, end } = weekDates(w.week);
      const actualSets = sessions
        .filter(s => s && start && end && s.date >= start && s.date <= end)
        .reduce((a, s) => a + (Number(s.totalSets) || 0), 0);
      const plannedSets = w.plannedSets || 0;
      const pct = plannedSets > 0 ? actualSets / plannedSets : (actualSets > 0 ? 1 : 0);
      let status: PrepTrainingWeekCompliance['status'];
      if (!start || start > today) status = 'upcoming';
      else if (plannedSets === 0) status = actualSets > 0 ? 'done' : 'missed';
      else if (pct >= 0.9) status = 'done';
      else if (pct >= 0.5) status = 'partial';
      else status = 'missed';
      return {
        week: w.week,
        phase: phaseByWeek.get(w.week) ?? null,
        dateStart: start,
        dateEnd: end,
        plannedSets,
        actualSets,
        pct: Math.round(pct * 100) / 100,
        status,
      };
    })
    .sort((a, b) => a.week - b.week);

  const elapsed = weeks.filter(w => w.status !== 'upcoming');
  const elapsedPlanned = elapsed.reduce((a, w) => a + w.plannedSets, 0);
  const elapsedActual = elapsed.reduce((a, w) => a + w.actualSets, 0);
  const overallPct = elapsedPlanned > 0 ? Math.round((elapsedActual / elapsedPlanned) * 100) / 100 : 0;
  const completedWeeks = elapsed.filter(w => w.status === 'done').length;

  let recommendation: string;
  if (elapsed.length === 0) {
    recommendation = 'Подготовка ещё не началась — записывайте тренировки в дневник, чтобы видеть выполнение по неделям.';
  } else if (overallPct >= 1) {
    recommendation = `Выполнение ${Math.round(overallPct * 100)}% от плана: подготовка идёт по графику. Следите за RIR (2–3) и весом по средним 7 дней.`;
  } else if (overallPct >= 0.7) {
    recommendation = `Выполнение ${Math.round(overallPct * 100)}%: несколько недель недобраны. Не повышайте калории/объём — верните дисциплину, RIR 2–3.`;
  } else {
    recommendation = `Выполнение ${Math.round(overallPct * 100)}%: пропущены тренировки (${elapsed.length - completedWeeks} из ${elapsed.length} недель). При дефиците пропуски ускоряют потерю мышц — вернитесь к плану, объём не добавляйте.`;
  }

  return { weeks, overallPct, completedWeeks, elapsedWeeks: elapsed.length, recommendation };
}
