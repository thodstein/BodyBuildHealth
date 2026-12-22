/**
 * strength-sport-report.engine.ts — текстовый отчёт плана (вынесено из finalize).
 */
import type { StrengthSportPlan } from './strength-sport.types';
import { ruCount, RU_SESSIONS, RU_SETS } from '../ru-plural';
import { calcDOTS, calcWilks } from '../pl-points.engine';
import { calcGAMX } from './strength-sport-gamx.engine';
import { formatPlanSourceText } from './strength-sport-plan-source.engine';
import { calcSinclair, getIWFCategoryForAge } from './strength-sport-classification.engine';

export function buildStrengthSportReport(plan: StrengthSportPlan): string {
  const lines: string[] = [];
  const sexRu = (s?: string) => (s === 'female' ? 'жен' : s === 'male' ? 'муж' : s || '');
  lines.push(`Силовой экстрим/ТА: ${plan.mode} · ${plan.goal} · ${plan.level} · ${plan.weeks} нед · ${plan.patternId}`);
  // Волна 2A (TP-C-10): происхождение плана; legacy без source → «Происхождение не записано (старый план)».
  lines.push(formatPlanSourceText(plan.source));
  if (plan.inputSnapshot?.focus)
    lines.push(
      `Фокус: ${plan.inputSnapshot.focus} · Методика: ${plan.inputSnapshot.methodology || 'compound_first'} · DUP: ${plan.inputSnapshot.dupMode || 'off'} · Техника: ${plan.inputSnapshot.intensityTech || 'none'}`,
    );
  // P1/P3: Wilks/DOTS/IPF GL + Sinclair для ТА + IWF категория + Masters
  const bw = (plan.inputSnapshot as any)?.bodyweight as number | undefined;
  const age = (plan.inputSnapshot as any)?.age as number | undefined;
  const sex = (plan.inputSnapshot as any)?.sex as string | undefined;
  if (typeof bw === 'number' && bw > 30) {
    const wm = plan.workMax || {};
    let total = 0;
    if (plan.mode === 'weightlifting') total = (wm.snatch || 0) + (wm.cleanJerk || wm.clean || 0);
    else if (plan.mode === 'strongman')
      total = (wm.deadlift || 0) + (wm.logPress || wm.overheadPress || 0) + (wm.backSquat || 0);
    else total = (wm.snatch || 0) + (wm.cleanJerk || 0) + (wm.backSquat || 0);
    if (total > 0) {
      if (plan.mode === 'weightlifting') {
        const dots = calcDOTS(bw, total);
        const wilks = calcWilks(bw, total);
        const sinclair = calcSinclair(total, bw, sex || 'male');
        const gamx = calcGAMX(total, bw, sex || 'male');
        const cat = getIWFCategoryForAge(bw, sex || 'male', age);
        // Sinclair/GAMX здесь — по ПМ плана, не по заявкам: подпись «ПМ» снимает
        // расхождение с карточкой попыток, где очки считаются от тотала заявок.
        lines.push(
          `Вес: ${bw}кг ${sexRu(sex)} кат. ${cat} · Тотал ~${total}кг · Sinclair ${sinclair} (ПМ) · GAMX ${gamx ?? '—'} · DOTS ${dots} · Wilks ${wilks}`,
        );
      } else {
        // DOTS/Wilks/IPF GL — пауэрлифтерские метрики от SBD-тотала. У стронга/гибрида
        // тут сумма ПМ разных ивентов, а не соревновательный тотал: очки не считаем.
        lines.push(
          `Вес: ${bw}кг ${sexRu(sex)} · Сумма ПМ ~${total}кг (не соревновательный тотал) · DOTS/Wilks/IPF GL — не применимо (метрики пауэрлифтинга)`,
        );
      }
    }
  }
  // Masters: Q-Masters считается IMWA, а не Sinclair; тейпер/частота — ориентиры
  // практики (Huebner 2022, Winwood 2026), а не медицинское предписание.
  if (plan.masters) {
    lines.push(
      `Masters ${plan.masters.ageGroup}: Q-Masters — IMWA (не Sinclair); практика 3-4 сессии/нед; тейпер 5-9 дней, объём −40-45% (Winwood 2026)`,
    );
  }
  if (plan.mockMeet)
    lines.push(
      `Mock-старт: рывок ${plan.mockMeet.snatch.join('/')} · толчок ${plan.mockMeet.cleanJerk.join('/')} · тотал ${plan.mockMeet.total}кг (симуляция 3+3, 1 кг, 20-кг правило)`,
    );
  if (plan.strongmanMock) {
    const ev = plan.strongmanMock.events.map((e) => {
      if (e.kind === 'max' && e.attempts?.length) return `${e.label} ${e.attempts.join('/')}`;
      if (e.kind === 'ladder' && e.ladder?.length) return `${e.label} ${e.ladder.join('→')}`;
      if (e.kind === 'medley' && e.medley)
        return `${e.label} (${e.medley.events.map((x) => `${x.id} ${x.weight}кг`).join(' → ')})`;
      const reps = e.reps && e.reps > 1 ? `×${e.reps}` : '';
      return `${e.label} ${e.weight ?? '—'}${reps}`;
    });
    lines.push(
      `Mock-старт (стронг): ${ev.join(' · ')} · сумма ${plan.strongmanMock.totalLoadKg}кг (${
        plan.strongmanMock.week
          ? `симуляция ивентов по факту mock-недели ${plan.strongmanMock.week}`
          : 'проекция по ПМ: mock-недели с фактическими весами нет'
      }, не IWF)`,
    );
  }
  lines.push(
    `Сеты/нед: ${plan.weeksData.map((w) => `Н${w.week}:${w.totalSets}${w.deload ? ' (делод)' : ''}`).join(' | ')}`,
  );
  lines.push(
    `Тоннаж/нед: ${plan.weeksData.map((w) => `Н${w.week}:${Math.round((w.totalTonnage || 0) / 1000)}т`).join(' | ')}`,
  );
  // heatmap per lift
  for (const wk of plan.weeksData) {
    const sn = wk.sessions
      .flatMap((s) =>
        s.exercises.filter((e) => ['snatch', 'hang_snatch', 'power_snatch', 'muscle_snatch'].includes(e.id)),
      )
      .reduce((a, e) => a + e.workSets.reduce((x, s) => x + s.reps, 0), 0);
    const sq = wk.sessions
      .flatMap((s) => s.exercises.filter((e) => ['back_squat', 'front_squat', 'squat', 'hack_squat'].includes(e.id)))
      .reduce((a, e) => a + e.sets, 0);
    lines.push(
      `Нед ${wk.week} ${wk.phase}: рывок ${sn} подъёмов, присед ${ruCount(sq, RU_SETS)}, ${ruCount(wk.sessions.length, RU_SESSIONS)}`,
    );
  }
  if (plan.outsideMetrics)
    lines.push(
      `Вне зала: ${plan.outsideMetrics.weeklyLoad} load → ×${plan.outsideMetrics.volumeMultiplier} (${plan.outsideMetrics.interference}) ${plan.outsideMetrics.rationale.join(' | ')}`,
    );
  lines.push(`Rationale: ${plan.rationale.slice(0, 5).join(' | ')}`);
  if (plan.validation?.warnings.length)
    lines.push(
      `Предупреждения (${plan.validation.warnings.length}): ${plan.validation.warnings.slice(0, 5).join(' | ')}`,
    );
  if (plan.validation && !plan.validation.ok) lines.push(`Ошибки: ${plan.validation.errors.join(' | ')}`);
  return lines.join('\n');
}
