/**
 * Тесты сессий растяжки (stretch-session.engine.ts): генератор по фокусу,
 * лимит времени, типы подходов, лог и статистика.
 */
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import {
  STRETCH_FOCUSES,
  buildStretchSession,
  stretchExerciseLabel,
  loadStretchLog,
  upsertStretchLog,
  stretchLogForDate,
  stretchStats,
  sanitizeStretchLog,
  STRETCH_LOG_KEY,
  MOBILITY_ROUTINES_KEY,
  MOBILITY_STREAK_KEY,
  MAX_ROUTINES,
  MAX_ROUTINE_STEPS,
  createMobilityRoutine,
  validateRoutineStep,
  saveMobilityRoutine,
  listMobilityRoutines,
  deleteMobilityRoutine,
  routineTimedSeconds,
  exportRoutineCsv,
  importRoutineCsv,
  buildDefaultMobilityRoutine,
  computeMobilityStreak,
  loadRoutineDoneDates,
  markRoutineDone,
  mobilityRoutineStreak,
  createRoutinePlayer,
  startRoutinePlayer,
  pauseRoutinePlayer,
  resumeRoutinePlayer,
  toggleRoutinePause,
  tickRoutinePlayer,
  incrementRoutineReps,
  completeRoutineStep,
  nextRoutineStep,
  stopRoutinePlayer,
  type MobilityRoutine,
} from '../stretch-session.engine';
import { localIsoDateOffset } from '../../core/local-date';

// TZ-фикс (Oct 2026): хелпер был `toISOString().slice(0,10)` — UTC-день. Движок
// считает неделю по ЛОКАЛЬНОМУ понедельнику, поэтому на машинах с положительным
// смещением «2 дня назад» уезжало на UTC-11-е (вне недели) → weekMin 15 вместо 25.
// Календарные даты — только канон core/local-date.
const daysAgo = (n: number) => localIsoDateOffset(-n);

// PRO-3 (детерминизм): тест сеял записи «1-3 дня назад» и проверял недельную
// сумму при неделе, начинающейся с понедельника. На понедельник/вторник часть
// записей уезжает в ПРЕДЫДУЩУЮ неделю → `weekMin` был 15/0 вместо 25, и лог
// падал в зависимости от дня запуска (воспроизведено вторником 13.10.2026).
// Часы фиксируются на среде: 1 день назад = вт, 2 = пн (обе внутри недели),
// 3 = вс (предыдущая неделя — и та запись не выполнена).
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-14T12:00:00'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('STRETCH_FOCUSES и buildStretchSession', () => {
  it('5 фокусов с подписями и группами', () => {
    expect(STRETCH_FOCUSES.length).toBe(5);
    for (const f of STRETCH_FOCUSES) {
      expect(f.label).toBeTruthy();
      expect(f.groups.length).toBeGreaterThan(0);
    }
  });

  it('всё тело 15 мин: блоки с подходами и типами', () => {
    const plan = buildStretchSession('fullbody', 15);
    expect(plan.blocks.length).toBeGreaterThan(3);
    expect(plan.focusLabel).toBe('Всё тело');
    const ex = plan.blocks[0].exercises[0];
    expect(ex.sets).toBeGreaterThan(0);
    expect(['static', 'pnf']).toContain(ex.type);
    expect(plan.totalSec).toBeLessThanOrEqual(16 * 60);
    expect(plan.totalSec).toBeGreaterThan(5 * 60);
  });

  it('ноги: содержит квадрицепс и икры; верх: грудь', () => {
    const legs = buildStretchSession('legs', 15);
    const legIds = legs.blocks.map((b) => b.exercises[0].id);
    expect(legIds).toContain('quad_stretch');
    expect(legIds).toContain('calf_stretch');
    const upper = buildStretchSession('upper', 15);
    expect(upper.blocks.map((b) => b.exercises[0].id)).toContain('chest_stretch');
  });

  it('длительность ограничивает объём (10 < 20 мин)', () => {
    const s10 = buildStretchSession('fullbody', 10);
    const s20 = buildStretchSession('fullbody', 20);
    expect(s10.blocks.length).toBeLessThanOrEqual(s20.blocks.length);
    expect(s10.totalSec).toBeLessThanOrEqual(s20.totalSec);
    expect(Math.round(s10.totalSec / 60)).toBeLessThanOrEqual(11);
    expect(Math.round(s20.totalSec / 60)).toBeLessThanOrEqual(21);
  });

  it('stretchExerciseLabel — русское название с fallback', () => {
    expect(stretchExerciseLabel('quad_stretch')).toContain('квадрицепса');
    expect(stretchExerciseLabel('нет_такого')).toBe('нет_такого');
  });
});

describe('Лог сессий растяжки', () => {
  beforeEach(() => localStorage.clear());

  it('upsert по дате: добавляет и заменяет', () => {
    upsertStretchLog({ date: daysAgo(1), focus: 'fullbody', durationMin: 15, done: true, quality: 4 });
    expect(loadStretchLog().length).toBe(1);
    upsertStretchLog({ date: daysAgo(1), focus: 'legs', durationMin: 20, done: true, quality: 5 });
    const list = loadStretchLog();
    expect(list.length).toBe(1);
    expect(list[0].focus).toBe('legs');
    expect(list[0].durationMin).toBe(20);
    expect(stretchLogForDate(daysAgo(1))?.quality).toBe(5);
  });

  it('устойчив к битому JSON; sanitize отбрасывает мусор', () => {
    localStorage.setItem(STRETCH_LOG_KEY, '{"broken":');
    expect(loadStretchLog()).toEqual([]);
    expect(sanitizeStretchLog(null)).toBeNull();
    expect(sanitizeStretchLog({ date: 'вчера', done: true })).toBeNull();
    expect(sanitizeStretchLog({ date: '2026-01-01', focus: 'неизвестно', done: true })?.focus).toBe('fullbody');
  });

  it('stretchStats: счётчик, суммарные минуты, минуты недели', () => {
    const empty = stretchStats();
    expect(empty.count).toBe(0);
    upsertStretchLog({ date: daysAgo(1), focus: 'fullbody', durationMin: 15, done: true, quality: 4 });
    upsertStretchLog({ date: daysAgo(2), focus: 'legs', durationMin: 10, done: true, quality: 3 });
    upsertStretchLog({ date: daysAgo(3), focus: 'upper', durationMin: 20, done: false, quality: null });
    const s = stretchStats();
    expect(s.count).toBe(2); // только выполненные
    expect(s.totalMin).toBe(25);
    expect(s.weekMin).toBe(25); // всё в текущей неделе
    expect(s.lastDate).toBe(daysAgo(1));
  });
});

describe('Рутины мобильности: шаги «время ИЛИ повторы» (D-10)', () => {
  it('time-шаг хранит seconds и обнуляет reps; reps-шаг — наоборот', () => {
    const r = createMobilityRoutine('Утро', [
      { name: '  Наклон вперёд  ', type: 'time', seconds: 40, instructions: '  мягко, без боли  ' },
      { name: 'Круги плечами', type: 'reps', reps: 10 },
    ]);
    expect(r.name).toBe('Утро');
    expect(r.steps).toHaveLength(2);
    expect(r.steps[0]).toMatchObject({
      name: 'Наклон вперёд',
      type: 'time',
      seconds: 40,
      reps: null,
      instructions: 'мягко, без боли',
    });
    expect(r.steps[1]).toMatchObject({
      name: 'Круги плечами',
      type: 'reps',
      seconds: null,
      reps: 10,
      instructions: '',
    });
    expect(r.steps[0].id).toBeTruthy();
    expect(r.steps[0].id).not.toBe(r.steps[1].id);
    expect(routineTimedSeconds(r)).toBe(40);
  });

  it('валидация: нельзя задать и время, и повторы одновременно', () => {
    expect(() => validateRoutineStep({ name: 'Ш', type: 'time', seconds: 30, reps: 5 })).toThrow(/одновременно/);
    expect(() => validateRoutineStep({ name: 'Ш', type: 'reps', seconds: 30, reps: 5 })).toThrow(/одновременно/);
  });

  it('валидация: ни времени, ни повторов; неверные значения и тип', () => {
    expect(() => validateRoutineStep({ name: 'Ш', type: 'time' })).toThrow(/укажите секунды/);
    expect(() => validateRoutineStep({ name: 'Ш', type: 'reps' })).toThrow(/укажите количество повторов/);
    expect(() => validateRoutineStep({ name: '', type: 'time', seconds: 10 })).toThrow(/название/);
    expect(() => validateRoutineStep({ name: 'Ш', type: 'hold' as never, seconds: 10 })).toThrow(/тип/);
    for (const bad of [0, -5, 1.5, 3601, Number.NaN]) {
      expect(() => validateRoutineStep({ name: 'Ш', type: 'time', seconds: bad })).toThrow(/секунды/);
    }
    for (const bad of [0, -1, 2.5, 1000, Number.NaN]) {
      expect(() => validateRoutineStep({ name: 'Ш', type: 'reps', reps: bad })).toThrow(/повторы/);
    }
    expect(validateRoutineStep({ name: 'Границы', type: 'time', seconds: 3600 }).seconds).toBe(3600);
    expect(validateRoutineStep({ name: 'Границы', type: 'reps', reps: 999 }).reps).toBe(999);
  });

  it('createMobilityRoutine: пустое имя, пустые шаги и превышение лимита шагов', () => {
    expect(() => createMobilityRoutine('  ', [{ name: 'Ш', type: 'time', seconds: 10 }])).toThrow(/название/);
    expect(() => createMobilityRoutine('Р', [])).toThrow(/хотя бы один шаг/);
    const many = Array.from({ length: MAX_ROUTINE_STEPS + 1 }, () => ({
      name: 'Ш',
      type: 'time' as const,
      seconds: 5,
    }));
    expect(() => createMobilityRoutine('Р', many)).toThrow(/Слишком много шагов/);
  });
});

describe('Рутины мобильности: CRUD и хранение', () => {
  beforeEach(() => localStorage.clear());

  it('save → list → upsert → delete', () => {
    const r = createMobilityRoutine('Утро', [{ name: 'Шаг', type: 'time', seconds: 30 }]);
    const saved = saveMobilityRoutine(r);
    expect(listMobilityRoutines().map((x) => x.id)).toEqual([saved.id]);
    expect(localStorage.getItem(MOBILITY_ROUTINES_KEY)).toContain('Утро');

    const updated = saveMobilityRoutine({
      ...saved,
      name: 'Утро (правка)',
      steps: [{ ...saved.steps[0], seconds: 45 }],
    });
    expect(updated.id).toBe(saved.id);
    expect(listMobilityRoutines()).toHaveLength(1);
    expect(listMobilityRoutines()[0].name).toBe('Утро (правка)');
    expect(listMobilityRoutines()[0].steps[0].seconds).toBe(45);

    const rest = deleteMobilityRoutine(saved.id);
    expect(rest).toEqual([]);
    expect(listMobilityRoutines()).toEqual([]);
  });

  it('лимит рутин: максимум MAX_ROUTINES', () => {
    for (let i = 0; i < MAX_ROUTINES; i += 1) {
      saveMobilityRoutine(createMobilityRoutine(`Рутина ${i}`, [{ name: 'Ш', type: 'time', seconds: 10 }]));
    }
    expect(listMobilityRoutines()).toHaveLength(MAX_ROUTINES);
    expect(() =>
      saveMobilityRoutine(createMobilityRoutine('Лишняя', [{ name: 'Ш', type: 'time', seconds: 10 }])),
    ).toThrow(/лимит/i);
  });

  it('битый JSON/мусорные записи пропускаются; сбой записи — честная ошибка', () => {
    localStorage.setItem(MOBILITY_ROUTINES_KEY, '{"broken":');
    expect(listMobilityRoutines()).toEqual([]);
    localStorage.setItem(
      MOBILITY_ROUTINES_KEY,
      JSON.stringify([
        {
          id: 'ok',
          name: 'Живая',
          steps: [{ id: 's1', name: 'Ш', type: 'reps', seconds: null, reps: 5, instructions: '' }],
        },
        { id: 'bad', name: 'Оба', steps: [{ name: 'Ш', type: 'time', seconds: 10, reps: 5 }] },
        null,
      ]),
    );
    expect(listMobilityRoutines().map((r) => r.id)).toEqual(['ok']);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('Quota');
    });
    expect(() =>
      saveMobilityRoutine(createMobilityRoutine('Не влезет', [{ name: 'Ш', type: 'time', seconds: 10 }])),
    ).toThrow(/Не удалось сохранить рутину/);
    spy.mockRestore();
  });

  it('buildDefaultMobilityRoutine строит time-шаги из плана растяжки', () => {
    const r = buildDefaultMobilityRoutine('fullbody', 10);
    expect(r.name).toContain('растяжка');
    expect(r.steps.length).toBeGreaterThan(0);
    for (const s of r.steps) {
      expect(s.type).toBe('time');
      expect(s.seconds).toBeGreaterThan(0);
      expect(s.seconds).toBeLessThanOrEqual(3600);
      expect(s.reps).toBeNull();
      expect(s.name.length).toBeGreaterThan(0);
    }
  });
});

describe('Рутины мобильности: CSV', () => {
  const routine = () =>
    createMobilityRoutine('Моя рутина', [
      {
        name: 'Наклон "вперёд", мягко',
        type: 'time',
        seconds: 40,
        instructions: 'Дыхание ровное,\nбез рывков',
      },
      { name: 'Круги плечами', type: 'reps', reps: 12, instructions: 'Медленно' },
    ]);

  it('экспорт: заголовок и экранирование кавычек/запятых/переносов', () => {
    const csv = exportRoutineCsv(routine());
    const lines = csv.split('\n');
    expect(lines[0]).toBe('name,type,seconds,reps,instructions');
    expect(csv).toContain('"Наклон ""вперёд"", мягко",time,40,,"Дыхание ровное,\nбез рывков"');
    expect(csv.endsWith('Круги плечами,reps,,12,Медленно')).toBe(true);
  });

  it('round-trip export → import сохраняет шаги', () => {
    const src = routine();
    const back = importRoutineCsv(exportRoutineCsv(src), src.name);
    expect(back.name).toBe('Моя рутина');
    expect(back.steps).toHaveLength(2);
    expect(
      back.steps.map((s) => ({
        name: s.name,
        type: s.type,
        seconds: s.seconds,
        reps: s.reps,
        instructions: s.instructions,
      })),
    ).toEqual(
      src.steps.map((s) => ({
        name: s.name,
        type: s.type,
        seconds: s.seconds,
        reps: s.reps,
        instructions: s.instructions,
      })),
    );
  });

  it('импорт без имени рутины даёт понятное имя по умолчанию', () => {
    const csv = 'name,type,seconds,reps,instructions\nПланка,time,30,,';
    const r = importRoutineCsv(csv);
    expect(r.name).toBe('Импортированная рутина');
    expect(r.steps[0]).toMatchObject({ name: 'Планка', type: 'time', seconds: 30, reps: null });
  });

  it('битый CSV и нарушения формата → честная ошибка', () => {
    expect(() => importRoutineCsv('')).toThrow(/CSV пуст/);
    expect(() => importRoutineCsv('   ')).toThrow(/CSV пуст/);
    expect(() => importRoutineCsv('a,b,c\n1,2,3')).toThrow(/заголовок/i);
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions')).toThrow(/нет ни одного шага/);
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions\nПланка,time,30')).toThrow(
      /Строка 2.*5 колонок/,
    );
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions\n,time,30,,')).toThrow(/Строка 2.*название/);
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions\nШ,hold,30,,')).toThrow(/Строка 2.*тип/);
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions\nШ,time,30,5,')).toThrow(/одновременно/);
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions\nШ,time,,,')).toThrow(/укажите секунды/);
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions\nШ,reps,,,')).toThrow(
      /укажите количество повторов/,
    );
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions\nШ,time,12.5,,')).toThrow(/Строка 2.*секунды/);
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions\nШ,time,0,,')).toThrow(/Строка 2.*секунды/);
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions\nШ,time,3601,,')).toThrow(/Строка 2.*секунды/);
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions\nШ,reps,,1000,')).toThrow(/Строка 2.*повторы/);
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions\n"Ш,time,30,,')).toThrow(/незакрытая кавычка/);
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions\n"Ш"х,time,30,,')).toThrow(/после закрывающей/);
    expect(() => importRoutineCsv('name,type,seconds,reps,instructions\nШ"x,time,30,,')).toThrow(/кавычка внутри/);
  });
});

describe('Рутины мобильности: streak', () => {
  beforeEach(() => localStorage.clear());

  it('пустой список → нули', () => {
    expect(computeMobilityStreak([], '2026-10-14')).toEqual({
      current: 0,
      longest: 0,
      doneToday: false,
      totalDays: 0,
      lastDate: null,
    });
  });

  it('дни подряд считаются; разрыв рвёт серию', () => {
    const s = computeMobilityStreak(['2026-10-12', '2026-10-13', '2026-10-14'], '2026-10-14');
    expect(s).toMatchObject({ current: 3, longest: 3, doneToday: true, lastDate: '2026-10-14', totalDays: 3 });

    const gap = computeMobilityStreak(['2026-10-10', '2026-10-11', '2026-10-13', '2026-10-14'], '2026-10-14');
    expect(gap).toMatchObject({ current: 2, longest: 2, doneToday: true, totalDays: 4 });

    const broken = computeMobilityStreak(['2026-10-11', '2026-10-12'], '2026-10-14');
    expect(broken).toMatchObject({ current: 0, longest: 2, doneToday: false });
  });

  it('якорь вчера: сегодня ещё не выполнено — серия не обнуляется', () => {
    const s = computeMobilityStreak(['2026-10-11', '2026-10-12', '2026-10-13'], '2026-10-14');
    expect(s).toMatchObject({ current: 3, longest: 3, doneToday: false, lastDate: '2026-10-13' });
  });

  it('дубли, невалидные и будущие даты игнорируются', () => {
    const s = computeMobilityStreak(
      ['2026-10-13', '2026-10-13', '2026-13-99', 'вчера', '2026-10-15', '2026-10-14'],
      '2026-10-14',
    );
    expect(s).toMatchObject({ current: 2, longest: 2, totalDays: 2, doneToday: true });
  });

  it('markRoutineDone пишет he_mobility_streak_v1, дедуплицирует и возвращает серию', () => {
    expect(markRoutineDone('2026-10-13').current).toBe(1);
    const s = markRoutineDone('2026-10-14');
    expect(s).toMatchObject({ current: 2, longest: 2, doneToday: true, totalDays: 2 });
    markRoutineDone('2026-10-14');
    expect(loadRoutineDoneDates()).toEqual(['2026-10-13', '2026-10-14']);
    expect(mobilityRoutineStreak('2026-10-14').current).toBe(2);
    expect(localStorage.getItem(MOBILITY_STREAK_KEY)).toContain('2026-10-14');
  });

  it('битый ключ streak → пустые даты без падения', () => {
    localStorage.setItem(MOBILITY_STREAK_KEY, '{"broken":');
    expect(loadRoutineDoneDates()).toEqual([]);
    expect(mobilityRoutineStreak('2026-10-14').current).toBe(0);
  });
});

describe('Плеер рутины: машина состояний', () => {
  const routine: MobilityRoutine = createMobilityRoutine('Смешанная', [
    { name: 'Дыхание', type: 'time', seconds: 2, instructions: 'Вдох-выдох' },
    { name: 'Круги плечами', type: 'reps', reps: 2 },
    { name: 'Растяжка', type: 'time', seconds: 1 },
  ]);

  it('create/start/stop: первый шаг, статусы и остаток', () => {
    const idle = createRoutinePlayer(routine);
    expect(idle).toMatchObject({
      routineId: routine.id,
      stepIndex: 0,
      remainingSec: 2,
      repsDone: 0,
      completedSteps: 0,
      status: 'idle',
    });
    const running = startRoutinePlayer(routine);
    expect(running.status).toBe('running');
    expect(stopRoutinePlayer(routine)).toEqual(idle);
    expect(createRoutinePlayer({ ...routine, steps: [] }).status).toBe('done');
  });

  it('time-шаг: тик уменьшает остаток, на нуле переходит к следующему шагу', () => {
    let state = startRoutinePlayer(routine);
    const t1 = tickRoutinePlayer(state, routine);
    expect(t1.state.remainingSec).toBe(1);
    expect(t1.advanced).toBe(false);
    const t2 = tickRoutinePlayer(t1.state, routine);
    expect(t2.advanced).toBe(true);
    expect(t2.completed).toBe(false);
    expect(t2.state).toMatchObject({
      stepIndex: 1,
      remainingSec: 0,
      repsDone: 0,
      completedSteps: 1,
      status: 'running',
    });
    expect(tickRoutinePlayer(t2.state, routine, 5).state.stepIndex).toBe(1);
  });

  it('reps-шаг: тик не двигает, повторы копятся, на цели — переход', () => {
    let state = tickRoutinePlayer(startRoutinePlayer(routine), routine).state;
    state = tickRoutinePlayer(state, routine, 10).state;
    expect(state.stepIndex).toBe(1);
    const r1 = incrementRoutineReps(state, routine);
    expect(r1.state.repsDone).toBe(1);
    expect(r1.advanced).toBe(false);
    const r2 = incrementRoutineReps(r1.state, routine);
    expect(r2.advanced).toBe(true);
    expect(r2.state).toMatchObject({ stepIndex: 2, repsDone: 0, remainingSec: 1, completedSteps: 2 });
    // последний шаг: тик до нуля завершает рутину
    const end = tickRoutinePlayer(r2.state, routine);
    expect(end).toMatchObject({ completed: true, advanced: false });
    expect(end.state).toMatchObject({ status: 'done', completedSteps: 3 });
    // после done тики — no-op
    expect(tickRoutinePlayer(end.state, routine).state.status).toBe('done');
  });

  it('reps: отрицательная дельта не уводит ниже нуля', () => {
    const state = incrementRoutineReps(startRoutinePlayer(routine), routine, 1).state;
    const repsState = tickRoutinePlayer(state, routine, 2).state;
    const down = incrementRoutineReps(repsState, routine, -5);
    expect(down.state.repsDone).toBe(0);
  });

  it('пауза/продолжить: тик и повторы на паузе не двигают', () => {
    const running = startRoutinePlayer(routine);
    const paused = pauseRoutinePlayer(running);
    expect(paused.status).toBe('paused');
    expect(tickRoutinePlayer(paused, routine).state.remainingSec).toBe(2);
    expect(incrementRoutineReps(paused, routine).state.repsDone).toBe(0);
    expect(resumeRoutinePlayer(paused).status).toBe('running');
    expect(toggleRoutinePause(running).status).toBe('paused');
    expect(toggleRoutinePause(paused).status).toBe('running');
  });

  it('«Сделано» засчитывает шаг и сохраняет статус; «Следующий» пропускает без зачёта', () => {
    const running = startRoutinePlayer(routine);
    const done = completeRoutineStep(running, routine);
    expect(done.state).toMatchObject({ stepIndex: 1, completedSteps: 1, status: 'running' });
    const skipped = nextRoutineStep(running, routine);
    expect(skipped.state).toMatchObject({ stepIndex: 1, completedSteps: 0, status: 'running' });

    const paused = pauseRoutinePlayer(running);
    expect(completeRoutineStep(paused, routine).state.status).toBe('paused');
    expect(nextRoutineStep(paused, routine).state.status).toBe('paused');
    // на idle и после done — no-op
    expect(completeRoutineStep(createRoutinePlayer(routine), routine).advanced).toBe(false);
    expect(nextRoutineStep(createRoutinePlayer(routine), routine).advanced).toBe(false);
  });

  it('завершение через «Сделано» на последнем шаге → done; чужая рутина — no-op', () => {
    let state = startRoutinePlayer(routine);
    state = completeRoutineStep(state, routine).state; // шаг 1 → 2
    state = completeRoutineStep(state, routine).state; // шаг 2 → 3
    expect(state.stepIndex).toBe(2);
    const final = completeRoutineStep(state, routine);
    expect(final.completed).toBe(true);
    expect(final.state).toMatchObject({ status: 'done', completedSteps: 3 });
    const other = { ...routine, id: 'other' };
    expect(tickRoutinePlayer(startRoutinePlayer(routine), other).advanced).toBe(false);
    expect(incrementRoutineReps(startRoutinePlayer(routine), other).advanced).toBe(false);
  });
});
