/**
 * strength-sport-derived.engine.ts — пересборка производных полей плана после
 * ручной правки сетов в конструкторе: карточки mock/заявок не должны показывать
 * веса, которых в плане уже нет.
 *
 * Чистый движок: не читает storage/UI, не мутирует weeksData; меняет только
 * strongmanMock (из фактической mock-недели или проекция по ПМ), mockMeet
 * (IWF 3+3 из фактических заявок недели или проекция по ПМ), прогноз, wlMeetPlan,
 * аудиты и живую validation (волна 15).
 */
import {
  buildStrongmanMock,
  buildStrongmanMockFromWeek,
  isStrongmanMockEventId,
} from './strength-sport-sm-mock.engine';
import { buildMockMeet, mockMeetFromExplicitWeek } from './strength-sport-ta-mock.engine';
import { buildWLMeetPlan } from './strength-sport-attempts.engine';
import { auditVolumeAndIntensity } from './strength-sport-ta-volume-audit.engine';
import { auditInol } from './strength-sport-ta-inol.engine';
import { forecastPeak } from './strength-sport-ta-forecast.engine';
import { usedPlaceholderKeysForPlan } from './strength-sport-pool.engine';
import { checkStrengthSportPlanLive } from './strength-sport-plan-validate.engine';
import type { StrengthSportPlan } from './strength-sport.types';

/**
 * Волна 21 (B-7): eventIds для восстановления погасшей проекции стронга, когда
 * карточки (и её events) уже нет. Источник — те же сессии, что у builder
 * (event_day/overhead_day/deadlift_day); если таких тегов нет (цикл/импорт) —
 * все сессии плана. Только id соревновательных ивентов стронга, без дублей.
 */
function collectStrongmanProjectionEventIds(plan: StrengthSportPlan): string[] {
  const weeks = Array.isArray(plan.weeksData) ? plan.weeksData : [];
  const collect = (tagFilter?: (tag: string) => boolean): string[] => {
    const ids: string[] = [];
    for (const wk of weeks) {
      if (!wk || typeof wk !== 'object' || !Array.isArray(wk.sessions)) continue;
      for (const sess of wk.sessions) {
        if (!sess || typeof sess !== 'object' || !Array.isArray(sess.exercises)) continue;
        if (tagFilter && !tagFilter(String(sess.sessionTag || ''))) continue;
        for (const ex of sess.exercises) {
          const id = ex && typeof ex === 'object' ? ex.id : undefined;
          if (typeof id === 'string' && id && isStrongmanMockEventId(id) && !ids.includes(id)) ids.push(id);
        }
      }
    }
    return ids;
  };
  const tagged = collect((tag) => tag === 'event_day' || tag === 'overhead_day' || tag === 'deadlift_day');
  return tagged.length ? tagged : collect();
}

type MockStrategySS = 'conservative' | 'balanced' | 'aggressive';

function isMockStrategySS(v: unknown): v is MockStrategySS {
  return v === 'conservative' || v === 'balanced' || v === 'aggressive';
}

/** Валидные id соревновательных ивентов стронга (порядок сохраняется, дубли убираются). */
function validStrongmanEventIdsOf(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id === 'string' && id.length > 0 && isStrongmanMockEventId(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * Волна 22 (B-7): слияние снимка пользовательских параметров проекционной mock-карточки ТА.
 * Обновляет только присутствующие валидные поля (отсутствующие/пустые не затирают meta).
 */
function mergeMockMeetMeta(
  prev: StrengthSportPlan['mockMeetProjectedMeta'],
  source: { note?: unknown; strategy?: unknown; entryTotalKg?: unknown },
): StrengthSportPlan['mockMeetProjectedMeta'] {
  const out: NonNullable<StrengthSportPlan['mockMeetProjectedMeta']> =
    prev && typeof prev === 'object' ? { ...prev } : {};
  if (typeof source.note === 'string' && source.note.trim() !== '') out.note = source.note;
  if (isMockStrategySS(source.strategy)) out.strategy = source.strategy;
  if (typeof source.entryTotalKg === 'number' && Number.isFinite(source.entryTotalKg)) {
    out.entryTotalKg = source.entryTotalKg;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Волна 22 (B-7): слияние снимка пользовательских параметров проекционной strongman-mock-карточки.
 * eventIds фильтруются до известных ивентов стронга; пустые списки не затирают ранее сохранённые.
 */
function mergeStrongmanMockMeta(
  prev: StrengthSportPlan['strongmanMockProjectedMeta'],
  source: { note?: unknown; strategy?: unknown; eventIds?: unknown },
): StrengthSportPlan['strongmanMockProjectedMeta'] {
  const out: NonNullable<StrengthSportPlan['strongmanMockProjectedMeta']> =
    prev && typeof prev === 'object' ? { ...prev } : {};
  if (typeof source.note === 'string' && source.note.trim() !== '') out.note = source.note;
  if (isMockStrategySS(source.strategy)) out.strategy = source.strategy;
  const ids = validStrongmanEventIdsOf(source.eventIds);
  if (ids.length) out.eventIds = ids;
  if (out.eventIds) out.eventIds = [...out.eventIds];
  return Object.keys(out).length ? out : undefined;
}

export function refreshStrengthSportDerived(plan: StrengthSportPlan): StrengthSportPlan {
  // Прогноз — ДО mock-карточек и заявок: при attemptBasis='projected' и mock-проекции,
  // и wlMeetPlan берут projectedMax, и после смены ПМ/калибровки он должен быть новым.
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
      // ПМ рывка/толчка обнулены/не заданы — forecastPeak честно null: старый
      // прогноз (и projected attemptMax) не должен держать проекционные карточки.
      if (next) plan.forecast = next;
      else plan.forecast = undefined;
    } catch {
      /* прогноз необязателен */
    }
  }

  // Тот же attemptMax, что использовал builder/finalize (current/projected).
  const attemptMax = plan.attemptBasis === 'projected' && plan.forecast ? plan.forecast.projectedMax : plan.workMax;
  const strategy = plan.inputSnapshot?.contestStrategy ?? 'balanced';

  // Стронг-mock: явная неделя-источник пересобирается из факта недели (как раньше).
  // Проекция по ПМ (week === undefined) — от нового attemptMax + eventIds/strategy,
  // чтобы после калибровки ПМ/undo карточка не показывала старые веса.
  const prevStrongmanMock = plan.strongmanMock;
  if (prevStrongmanMock) {
    if (prevStrongmanMock.week != null) {
      const week = plan.weeksData.find((w) => w.week === prevStrongmanMock.week);
      const refreshedSm = buildStrongmanMockFromWeek(week, plan.workMax, prevStrongmanMock.strategy);
      plan.strongmanMock = refreshedSm;
      if (!refreshedSm) {
        // Карточка стронг-mock погасла (веса ивентов обнулены/убраны) — её
        // rationale-строка про симуляцию конкретной недели больше не актуальна.
        const smPrefix = `🏁 Mock-неделя ${prevStrongmanMock.week}: симуляция ивентов`;
        if (Array.isArray(plan.rationale) && plan.rationale.some((r) => r.startsWith(smPrefix))) {
          plan.rationale = plan.rationale.filter((r) => !r.startsWith(smPrefix));
        }
      }
    } else {
      // Волна 22 (B-7): проекционная карточка стронга — сохраняем пользовательские
      // note/strategy/eventIds в strongmanMockProjectedMeta (переживают погасание в null).
      const rawEventIds = Array.isArray(prevStrongmanMock.events)
        ? prevStrongmanMock.events.map((e) => (e && typeof e === 'object' ? e.id : undefined))
        : [];
      let smMeta = mergeStrongmanMockMeta(plan.strongmanMockProjectedMeta, {
        note: prevStrongmanMock.note,
        strategy: prevStrongmanMock.strategy,
        eventIds: rawEventIds,
      });
      if (smMeta) plan.strongmanMockProjectedMeta = smMeta;
      const eventIds = smMeta?.eventIds?.length ? smMeta.eventIds : validStrongmanEventIdsOf(rawEventIds);
      if (eventIds.length) {
        try {
          const effStrategy = smMeta?.strategy ?? prevStrongmanMock.strategy ?? strategy;
          const next = buildStrongmanMock(attemptMax, eventIds, effStrategy);
          if (next) {
            // Заметка карточки (в т.ч. авторская «проекция для параметрического пика») сохраняется.
            const effNote = smMeta?.note ?? prevStrongmanMock.note;
            if (effNote) next.note = effNote;
            smMeta = mergeStrongmanMockMeta(smMeta, {
              note: next.note,
              strategy: next.strategy,
              eventIds: next.events.map((e) => e.id),
            });
            if (smMeta) plan.strongmanMockProjectedMeta = smMeta;
            // Если проекция не изменилась (например, правили только неделю), не плодим новый объект.
            if (JSON.stringify(next) !== JSON.stringify(prevStrongmanMock)) plan.strongmanMock = next;
          } else {
            // ПМ обнулены/не заданы — buildStrongmanMock честно null: проекционная
            // карточка со старыми весами гаснет, её rationale-строка удаляется
            // (чужие строки не трогаем). meta с пользовательскими параметрами сохраняется.
            plan.strongmanMock = null;
            if (smMeta) plan.strongmanMockProjectedMeta = smMeta;
            if (Array.isArray(plan.rationale)) {
              plan.rationale = plan.rationale.filter(
                (r) =>
                  typeof r === 'string' &&
                  !r.startsWith('🏁 Mock-старт (стронг)') &&
                  !/^🏁 Mock-неделя \d+: симуляция ивентов/.test(r),
              );
            }
          }
        } catch {
          /* проекция необязательна: оставляем прежнюю карточку */
        }
      }
    }
  } else if (plan.strongmanMockProjected === true) {
    // Волна 22 (B-7): проекционная карточка стронга погасла при обнулённых ПМ
    // (buildStrongmanMock → null), но якорь strongmanMockProjected и meta сохранились.
    // ПМ снова валидны — пересобираем проекцию от нового attemptMax + сохранённых
    // meta.eventIds/strategy/note (приоритетнее inputSnapshot); eventIds текущих
    // недель — только фолбэк, если meta нет. Якорь не снимаем (цепочка 0 → ПМ → 0 → ПМ).
    try {
      const meta = plan.strongmanMockProjectedMeta;
      const metaEventIds = validStrongmanEventIdsOf(meta?.eventIds);
      const eventIds = metaEventIds.length ? metaEventIds : collectStrongmanProjectionEventIds(plan);
      if (eventIds.length) {
        const effStrategy = meta?.strategy ?? (strategy || 'balanced');
        const next = buildStrongmanMock(attemptMax, eventIds, effStrategy);
        if (next) {
          if (meta?.note) next.note = meta.note;
          plan.strongmanMock = next;
          const nextMeta = mergeStrongmanMockMeta(meta, {
            note: next.note,
            strategy: next.strategy,
            eventIds: next.events.map((e) => e.id),
          });
          if (nextMeta) plan.strongmanMockProjectedMeta = nextMeta;
          const compDate = plan.inputSnapshot?.competitionDate;
          if (
            typeof compDate === 'string' &&
            compDate.trim() !== '' &&
            Array.isArray(plan.rationale) &&
            !plan.rationale.some((r) => typeof r === 'string' && r.startsWith('🏁 Mock-старт (стронг) к '))
          ) {
            plan.rationale.push(
              `🏁 Mock-старт (стронг) к ${compDate}: ${next.events.map((e) => e.label).join(', ')} — проекция по ПМ, не IWF 3+3`,
            );
          }
        } else {
          plan.strongmanMock = null;
        }
      }
    } catch {
      /* проекция необязательна: остаёмся с null до следующего refresh */
    }
  }

  // Сохранённые планы до 2026-12 не имеют mockMeetWeek: бэкфиллим из card.week,
  // иначе первый же refresh с null потеряет неделю навсегда.
  if (plan.mockMeetWeek == null && plan.mockMeet?.week != null) plan.mockMeetWeek = plan.mockMeet.week;

  // IWF mockMeet: неделя-источник — у самой карточки или на уровне плана (после
  // временного mockMeet=null). Fallback-проекция по ПМ (недели нет) пересобирается
  // от нового attemptMax + сохранённых strategy/entryTotalKg (после калибровки ПМ/undo).
  // Нет 3+3 синглов — карточка честно гаснет, но mockMeetWeek сохраняется:
  // вернут вес — вернётся и карточка.
  const prevMockMeet = plan.mockMeet;
  const mockWeekNo = prevMockMeet?.week ?? plan.mockMeetWeek;
  if (mockWeekNo != null) {
    const week = plan.weeksData.find((w) => w.week === mockWeekNo);
    const mockStrategy = prevMockMeet?.strategy ?? strategy;
    const next = mockMeetFromExplicitWeek(week, mockStrategy, {
      entryTotalKg: plan.inputSnapshot?.entryTotalKg,
      snatchMax: Number(attemptMax.snatch) || undefined,
      cleanJerkMax: Number(attemptMax.cleanJerk || attemptMax.clean) || undefined,
    });
    const mockRationalePrefix = `🏁 Mock-неделя ${mockWeekNo}: заявки из явной разметки недели`;
    if (next) {
      // Разминка: свежая из недели (mockMeetFromExplicitWeek уже построил её от
      // нового opener/warmupSets) приоритетнее; старую переносим только если
      // opener тот же и свежей нет — иначе карточка показывала бы разминку к
      // старому opener.
      if (!next.snatchWarmup && prevMockMeet?.snatchWarmup && prevMockMeet.snatch?.[0] === next.snatch[0]) {
        next.snatchWarmup = prevMockMeet.snatchWarmup;
      }
      if (!next.cleanJerkWarmup && prevMockMeet?.cleanJerkWarmup && prevMockMeet.cleanJerk?.[0] === next.cleanJerk[0]) {
        next.cleanJerkWarmup = prevMockMeet.cleanJerkWarmup;
      }
      // Warnings пересчитываются из новых попыток (20-кг правило/прыжки/порядок),
      // а не переносятся от старой проекции.
      plan.mockMeetWarnings = next.warnings.length ? [...next.warnings] : undefined;
      // Rationale «карточка = план» тоже должен обновиться, иначе текст врёт.
      if (Array.isArray(plan.rationale) && plan.rationale.some((r) => r.startsWith(mockRationalePrefix))) {
        const line = `${mockRationalePrefix} (карточка = план: ${next.snatch.join('/')} + ${next.cleanJerk.join('/')})`;
        plan.rationale = plan.rationale.map((r) => (r.startsWith(mockRationalePrefix) ? line : r));
      }
    } else {
      // Mock-неделя размечена явно, но валидных синглов больше нет (вес обнулён
      // и т.п.): карточка честно гаснет — stale warnings/rationale от прошлой
      // карточки не должны висеть в отчёте/коуче. Чужие rationale-строки не трогаем.
      plan.mockMeetWarnings = undefined;
      if (Array.isArray(plan.rationale) && plan.rationale.some((r) => r.startsWith(mockRationalePrefix))) {
        plan.rationale = plan.rationale.filter((r) => !r.startsWith(mockRationalePrefix));
      }
    }
    plan.mockMeet = next;
  } else if (prevMockMeet) {
    // Проекционная карточка по ПМ (без недели-источника).
    try {
      // Волна 22 (B-7): снимок пользовательских параметров в mockMeetProjectedMeta
      // (note/strategy/entryTotalKg) — переживает погасание в null; meta приоритетнее
      // дефолтов inputSnapshot. Кастомная разминка переносится при том же opener.
      let mmMeta = mergeMockMeetMeta(plan.mockMeetProjectedMeta, {
        note: prevMockMeet.note,
        strategy: prevMockMeet.strategy,
        entryTotalKg: plan.mockMeetProjectedMeta?.entryTotalKg ?? plan.inputSnapshot?.entryTotalKg,
      });
      if (mmMeta) plan.mockMeetProjectedMeta = mmMeta;
      const effStrategy = mmMeta?.strategy ?? prevMockMeet.strategy ?? strategy;
      const effEntryTotal = mmMeta?.entryTotalKg ?? plan.inputSnapshot?.entryTotalKg;
      const next = buildMockMeet(attemptMax, effStrategy, effEntryTotal);
      if (next) {
        // Заметка и пользовательская разминка сохраняются; но при смене opener разминка
        // должна соответствовать новым попыткам, поэтому переносим её только при том же opener.
        if (mmMeta?.note) next.note = mmMeta.note;
        else if (prevMockMeet.note) next.note = prevMockMeet.note;
        if (prevMockMeet.snatchWarmup && prevMockMeet.snatch?.[0] === next.snatch[0]) {
          next.snatchWarmup = prevMockMeet.snatchWarmup;
        }
        if (prevMockMeet.cleanJerkWarmup && prevMockMeet.cleanJerk?.[0] === next.cleanJerk[0]) {
          next.cleanJerkWarmup = prevMockMeet.cleanJerkWarmup;
        }
        mmMeta = mergeMockMeetMeta(mmMeta, {
          note: next.note,
          strategy: next.strategy,
          entryTotalKg: effEntryTotal,
        });
        if (mmMeta) plan.mockMeetProjectedMeta = mmMeta;
        // Если проекция не изменилась (правили только неделю), не плодим новый объект.
        if (JSON.stringify(next) !== JSON.stringify(prevMockMeet)) {
          plan.mockMeetWarnings = next.warnings.length ? [...next.warnings] : undefined;
          plan.mockMeet = next;
        }
      } else {
        // ПМ рывка/толчка обнулены/не заданы — проекционная карточка по ПМ
        // честно гаснет (весов, которых в плане уже нет, она не показывает);
        // stale warnings/rationale про mock-старт убираем, чужие строки целы.
        // meta с пользовательскими параметрами сохраняется для восстановления.
        plan.mockMeet = null;
        plan.mockMeetWarnings = undefined;
        if (mmMeta) plan.mockMeetProjectedMeta = mmMeta;
        if (Array.isArray(plan.rationale)) {
          plan.rationale = plan.rationale.filter((r) => typeof r === 'string' && !r.startsWith('🏁 Mock-старт к '));
        }
      }
    } catch {
      /* проекция необязательна: оставляем прежнюю карточку */
    }
  } else if (plan.mockMeetProjected === true) {
    // Волна 22 (B-7): проекционная карточка ТА погасла при обнулённых ПМ
    // (mockMeet=null, якорь mockMeetProjected и meta сохранились) — ПМ снова
    // валидны, пересобираем проекцию от нового attemptMax + meta.strategy/
    // entryTotalKg/note (приоритетнее дефолтов inputSnapshot). Якорь остаётся
    // true (цепочка 0 → ПМ → 0 → ПМ работает). Разминка после null строится
    // buildMockMeet заново от нового opener (в meta не храним — контракт meta:
    // примитивы note/strategy/entryTotalKg).
    try {
      const meta = plan.mockMeetProjectedMeta;
      const effStrategy = meta?.strategy ?? (strategy || 'balanced');
      const effEntryTotal = meta?.entryTotalKg ?? plan.inputSnapshot?.entryTotalKg;
      const next = buildMockMeet(attemptMax, effStrategy, effEntryTotal);
      if (next) {
        if (meta?.note) next.note = meta.note;
        plan.mockMeet = next;
        const nextMeta = mergeMockMeetMeta(meta, {
          note: next.note,
          strategy: next.strategy,
          entryTotalKg: effEntryTotal,
        });
        if (nextMeta) plan.mockMeetProjectedMeta = nextMeta;
        plan.mockMeetWarnings = next.warnings.length ? [...next.warnings] : undefined;
        const compDate = plan.inputSnapshot?.competitionDate;
        if (
          typeof compDate === 'string' &&
          compDate.trim() !== '' &&
          Array.isArray(plan.rationale) &&
          !plan.rationale.some((r) => typeof r === 'string' && r.startsWith('🏁 Mock-старт к '))
        ) {
          plan.rationale.push(
            `🏁 Mock-старт к ${compDate}: 3+3 (opener 90% / 2-й 96% / 3-й 101%, 1 кг, 20-кг правило); симуляция, не реальный старт`,
          );
        }
      } else {
        plan.mockMeet = null;
      }
    } catch {
      /* проекция необязательна: остаёмся с null до следующего refresh */
    }
  }

  // ТА-заявки: тот же attemptMax, что использовал builder/finalize (current/projected).
  const snatch = Number(plan.workMax?.snatch);
  const cleanJerk = Number(plan.workMax?.cleanJerk || plan.workMax?.clean);
  if (plan.mode === 'weightlifting' && snatch > 0 && cleanJerk > 0) {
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
  } else if (plan.mode === 'weightlifting' && plan.wlMeetPlan) {
    // ПМ рывка/толчка обнулены/не заданы — прежние заявки показывали бы веса,
    // которых в плане уже нет (builder/цикл строят wlMeetPlan только при обоих ПМ).
    plan.wlMeetPlan = undefined;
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
