/**
 * strength-sport-derived.engine.ts — пересборка производных полей плана после
 * ручной правки сетов в конструкторе: карточки mock/заявок не должны показывать
 * веса, которых в плане уже нет.
 *
 * Чистый движок: не читает storage/UI, не мутирует weeksData; меняет только
 * strongmanMock (из фактической mock-недели), mockMeet (IWF 3+3 из фактических
 * заявок недели), прогноз, wlMeetPlan, аудиты и живую validation (волна 15).
 */
import { buildStrongmanMockFromWeek } from './strength-sport-sm-mock.engine';
import { mockMeetFromExplicitWeek } from './strength-sport-ta-mock.engine';
import { buildWLMeetPlan } from './strength-sport-attempts.engine';
import { auditVolumeAndIntensity } from './strength-sport-ta-volume-audit.engine';
import { auditInol } from './strength-sport-ta-inol.engine';
import { forecastPeak } from './strength-sport-ta-forecast.engine';
import { usedPlaceholderKeysForPlan } from './strength-sport-pool.engine';
import { checkStrengthSportPlanLive } from './strength-sport-plan-validate.engine';
import type { StrengthSportPlan } from './strength-sport.types';

export function refreshStrengthSportDerived(plan: StrengthSportPlan): StrengthSportPlan {
  // Стронг-mock: только если у сводки есть неделя-источник. Projection по ПМ
  // (week === undefined) от правки сетов не зависит.
  if (plan.strongmanMock?.week) {
    const week = plan.weeksData.find((w) => w.week === plan.strongmanMock!.week);
    plan.strongmanMock = buildStrongmanMockFromWeek(week, plan.workMax, plan.strongmanMock.strategy);
  }

  // Сохранённые планы до 2026-12 не имеют mockMeetWeek: бэкфиллим из card.week,
  // иначе первый же refresh с null потеряет неделю навсегда.
  if (plan.mockMeetWeek == null && plan.mockMeet?.week != null) plan.mockMeetWeek = plan.mockMeet.week;

  // IWF mockMeet: неделя-источник — у самой карточки или на уровне плана (после
  // временного mockMeet=null). Fallback-проекция по ПМ (недели нет) от правки
  // сетов не зависит. Нет 3+3 синглов — карточка честно гаснет, но mockMeetWeek
  // сохраняется: вернут вес — вернётся и карточка.
  const prevMockMeet = plan.mockMeet;
  const mockWeekNo = plan.mockMeet?.week ?? plan.mockMeetWeek;
  if (mockWeekNo != null) {
    const week = plan.weeksData.find((w) => w.week === mockWeekNo);
    const strategy = plan.mockMeet?.strategy ?? plan.inputSnapshot?.contestStrategy ?? 'balanced';
    const attemptMax = plan.attemptBasis === 'projected' && plan.forecast ? plan.forecast.projectedMax : plan.workMax;
    const next = mockMeetFromExplicitWeek(week, strategy, {
      entryTotalKg: plan.inputSnapshot?.entryTotalKg,
      snatchMax: Number(attemptMax.snatch) || undefined,
      cleanJerkMax: Number(attemptMax.cleanJerk || attemptMax.clean) || undefined,
    });
    if (next) {
      // Разминка и IWF-правила не выводятся из синглов недели — переносим из прежней карточки.
      if (prevMockMeet?.snatchWarmup) next.snatchWarmup = prevMockMeet.snatchWarmup;
      if (prevMockMeet?.cleanJerkWarmup) next.cleanJerkWarmup = prevMockMeet.cleanJerkWarmup;
      // Warnings пересчитываются из новых попыток (20-кг правило/прыжки/порядок),
      // а не переносятся от старой проекции.
      plan.mockMeetWarnings = next.warnings.length ? [...next.warnings] : undefined;
      // Rationale «карточка = план» тоже должен обновиться, иначе текст врёт.
      const prefix = `🏁 Mock-неделя ${mockWeekNo}: заявки из явной разметки недели`;
      if (plan.rationale.some((r) => r.startsWith(prefix))) {
        const line = `${prefix} (карточка = план: ${next.snatch.join('/')} + ${next.cleanJerk.join('/')})`;
        plan.rationale = plan.rationale.map((r) => (r.startsWith(prefix) ? line : r));
      }
    }
    plan.mockMeet = next;
  }

  // Прогноз — ДО заявок: при attemptBasis='projected' wlMeetPlan берёт projectedMax.
  if (plan.forecast) {
    try {
      const next = forecastPeak(plan.workMax, {
        weeks: plan.weeks,
        level: plan.level,
        goal: plan.goal,
        sex: plan.inputSnapshot?.sex,
        peds: plan.inputSnapshot?.peds,
        courseIntensity: plan.inputSnapshot?.courseIntensity,
      });
      if (next) plan.forecast = next;
    } catch {
      /* прогноз необязателен */
    }
  }

  // ТА-заявки: тот же attemptMax, что использовал builder/finalize (current/projected).
  const snatch = Number(plan.workMax?.snatch);
  const cleanJerk = Number(plan.workMax?.cleanJerk || plan.workMax?.clean);
  if (plan.mode === 'weightlifting' && snatch > 0 && cleanJerk > 0) {
    const attemptMax = plan.attemptBasis === 'projected' && plan.forecast ? plan.forecast.projectedMax : plan.workMax;
    const aSnatch = Number(attemptMax.snatch || snatch);
    const aCleanJerk = Number(attemptMax.cleanJerk || attemptMax.clean || cleanJerk);
    const wcProto: any = (plan.inputSnapshot as any)?.weightCutProtocolSS || (plan as any).weightCutProtocol;
    plan.wlMeetPlan = buildWLMeetPlan(aSnatch, aCleanJerk, (plan.inputSnapshot?.contestStrategy as any) || 'balanced', {
      bodyweight: plan.inputSnapshot?.bodyweight as any,
      sex: plan.inputSnapshot?.sex as any,
      age: plan.inputSnapshot?.age as any,
      entryTotalKg: plan.inputSnapshot?.entryTotalKg,
      weighInHours: wcProto?.weighInType === 'same_day_2h' ? 2 : undefined,
    });
  }

  // Аудиты тоже зависят от весов: без пересборки карточки показывают
  // объём/INOL от старой раскладки.
  try {
    plan.volumeAudit = auditVolumeAndIntensity(plan);
  } catch {
    /* аудит необязателен */
  }
  try {
    plan.inolAudit = auditInol(plan);
  } catch {
    /* аудит необязателен */
  }

  // Placeholder-ПМ: после ручных правок сетов/ПМ поле должно совпадать с фактом.
  const keys = usedPlaceholderKeysForPlan(plan.weeksData, plan.workMax);
  plan.usedPlaceholderWorkMax = keys.length ? keys : undefined;

  // Волна 15 (P1): снимок validation устаревает после любой правки сетов/весов/ПМ —
  // пересчитываем живую проверку по текущему плану (без чтения plan.validation).
  // Волна 16 (P2-2): buildWarnings (предупреждения сборки/финализации) не трогаем —
  // live-проверка пишет только validation, гейт мезоцикла читает buildWarnings.
  plan.validation = checkStrengthSportPlanLive(plan);

  return plan;
}
