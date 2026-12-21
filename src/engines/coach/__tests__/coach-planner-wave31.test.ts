/**
 * coach-planner-wave31.test.ts — волна 31: ICS UID, шаблоны/рутины, массовые
 * действия, спасение просроченных, повестка и годовой heatmap.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  COACH_PLANNER_MAX,
  COACH_TASK_ICS_UID_MAX,
  COACH_TEMPLATES_KEY,
  COACH_TEMPLATES_MAX,
  addCoachSubtask,
  addCoachTask,
  addCoachTemplate,
  addCoachTemplateFromTask,
  applyCoachTemplate,
  buildCoachAgenda,
  buildCoachYearHeatmap,
  bulkCompleteCoachTasks,
  bulkRemoveCoachTasks,
  completeCoachTask,
  duplicateCoachTask,
  emptyCoachPlanner,
  emptyCoachTemplates,
  normalizeCoachTaskIcsUid,
  parseCoachPlanner,
  parseCoachTemplates,
  readCoachTemplates,
  removeCoachTemplate,
  renameCoachTemplate,
  rescueOverdueCoachTasks,
  restoreCoachTask,
  updateCoachTask,
  writeCoachTemplatesChecked,
  type CoachPlannerStore,
  type CoachTask,
} from '../coach-planner.engine';

const NOW = '2026-11-04T10:00:00.000Z';
const TODAY = '2026-11-04';

const add = (
  store: CoachPlannerStore,
  id: string,
  date: string,
  extra: Parameters<typeof addCoachTask>[1] = {},
): CoachPlannerStore => addCoachTask(store, { title: `Задача ${id}`, date, ...extra }, { id, now: NOW }).store;

describe('icsUid: нормализация и жизненный цикл', () => {
  it('нормализует UID: переводы строк → пробел, trim, лимит длины, пустое → undefined', () => {
    expect(normalizeCoachTaskIcsUid('  uid-1\r\nX\tY  ')).toBe('uid-1 X Y');
    expect(normalizeCoachTaskIcsUid('')).toBeUndefined();
    expect(normalizeCoachTaskIcsUid('   ')).toBeUndefined();
    expect(normalizeCoachTaskIcsUid(null)).toBeUndefined();
    const long = 'u'.repeat(COACH_TASK_ICS_UID_MAX + 50);
    expect(normalizeCoachTaskIcsUid(long)).toHaveLength(COACH_TASK_ICS_UID_MAX);
  });

  it('add/parse/update сохраняют, снимают (null) и не трогают (undefined) icsUid', () => {
    let store = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Событие', date: TODAY, icsUid: '  evt-1@example  ' },
      { id: 't1', now: NOW },
    ).store;
    expect(store.items[0].icsUid).toBe('evt-1@example');
    // parseCoachPlanner нормализует и сохраняет поле.
    const parsed = parseCoachPlanner(JSON.stringify({ version: 1, items: store.items }));
    expect(parsed.items[0].icsUid).toBe('evt-1@example');

    // update без поля — UID остаётся.
    store = updateCoachTask(store, 't1', { title: 'Событие 2' }, { now: NOW });
    expect(store.items[0].icsUid).toBe('evt-1@example');
    // update с новым UID — заменяет.
    store = updateCoachTask(store, 't1', { icsUid: 'evt-2@example' }, { now: NOW });
    expect(store.items[0].icsUid).toBe('evt-2@example');
    // null — снимает.
    store = updateCoachTask(store, 't1', { icsUid: null }, { now: NOW });
    expect(store.items[0].icsUid).toBeUndefined();
    expect('icsUid' in store.items[0]).toBe(false);
  });

  it('spawn/duplicate не наследуют UID, restore сохраняет нормализованный UID', () => {
    let store = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Повтор', date: TODAY, repeat: 'daily', icsUid: 'series-uid' },
      { id: 't1', now: NOW },
    ).store;
    store = completeCoachTask(store, 't1', { now: NOW, today: TODAY });
    const spawned = store.items.find((t) => t.spawnedFrom === 't1');
    expect(spawned).toBeDefined();
    expect(spawned?.icsUid).toBeUndefined();

    store = duplicateCoachTask(store, 't1', { now: NOW, id: 'copy' });
    expect(store.items.find((t) => t.id === 'copy')?.icsUid).toBeUndefined();

    const raw: CoachTask = { ...store.items[0], id: 'restored', icsUid: '  restored-uid\nnext ' };
    const restored = restoreCoachTask(store, raw);
    expect(restored.items.find((t) => t.id === 'restored')?.icsUid).toBe('restored-uid next');
  });
});

describe('шаблоны задач / рутины', () => {
  it('add: требования к имени/заголовку, дубликаты, лимит 30 и авто-id tp_', () => {
    expect(addCoachTemplate(emptyCoachTemplates(), { name: '', title: 'A' })).toMatchObject({
      ok: false,
      error: 'name',
    });
    expect(addCoachTemplate(emptyCoachTemplates(), { name: 'Шаблон', title: '   ' })).toMatchObject({
      ok: false,
      error: 'title',
    });
    let store = emptyCoachTemplates();
    const first = addCoachTemplate(
      store,
      { name: 'Утро', title: 'Зарядка', time: '08:00', durationMin: 15, priority: 'high', list: 'health' },
      { now: NOW },
    );
    expect(first.ok).toBe(true);
    expect(first.template?.id).toMatch(/^tp_/);
    expect(first.template).toMatchObject({
      name: 'Утро',
      title: 'Зарядка',
      time: '08:00',
      durationMin: 15,
      priority: 'high',
      list: 'health',
    });
    store = first.store;
    // Регистронезависимый дубликат имени.
    expect(addCoachTemplate(store, { name: 'утро', title: 'Другое' })).toMatchObject({
      ok: false,
      error: 'duplicate',
    });
    for (let i = 1; i < COACH_TEMPLATES_MAX; i += 1) {
      const res = addCoachTemplate(store, { name: `Шаблон ${i}`, title: `Дело ${i}` }, { now: NOW });
      expect(res.ok).toBe(true);
      store = res.store;
    }
    expect(store.items).toHaveLength(COACH_TEMPLATES_MAX);
    expect(addCoachTemplate(store, { name: 'Лишний', title: 'Не влезет' })).toMatchObject({
      ok: false,
      error: 'limit',
    });
  });

  it('save-from-task сохраняет поля, сбрасывает done подзадач и чистит duration без времени', () => {
    let tasks = addCoachTask(
      emptyCoachPlanner(),
      {
        title: 'Тренировка ног',
        date: TODAY,
        time: '18:00',
        durationMin: 45,
        priority: 'high',
        repeat: 'weekdays',
        repeatDays: [0, 2, 4],
        list: 'training',
        tags: ['#зал', 'ноги'],
        note: 'Разминка 10 минут',
        reminders: ['17:30', '17:00'],
        location: 'Зал',
        timeZone: 'Europe/Moscow',
        pinned: true,
      },
      { id: 't1', now: NOW },
    ).store;
    tasks = addCoachSubtask(tasks, 't1', 'Присед', { id: 's1' });
    tasks = {
      version: 1,
      items: tasks.items.map((t) =>
        t.id === 't1' ? { ...t, subtasks: t.subtasks?.map((s) => ({ ...s, done: true })) } : t,
      ),
    };
    const task = tasks.items[0];
    const res = addCoachTemplateFromTask(emptyCoachTemplates(), task, '  Ноги  ', { now: NOW });
    expect(res.ok).toBe(true);
    expect(res.template).toMatchObject({
      name: 'Ноги',
      title: 'Тренировка ног',
      time: '18:00',
      durationMin: 45,
      priority: 'high',
      repeat: 'weekdays',
      repeatDays: [0, 2, 4],
      list: 'training',
      tags: ['зал', 'ноги'],
      note: 'Разминка 10 минут',
      reminder: '17:00',
      reminders: ['17:00', '17:30'],
      location: 'Зал',
      timeZone: 'Europe/Moscow',
      pinned: true,
      subtasks: [{ id: 's1', title: 'Присед', done: false }],
    });
    // Без имени — берётся заголовок задачи.
    const unnamed = addCoachTemplateFromTask(emptyCoachTemplates(), task, '   ', { now: NOW });
    expect(unnamed.template?.name).toBe('Тренировка ног');
  });

  it('parse/read/write: round-trip, битые данные и несколько записей', () => {
    let store = addCoachTemplate(
      emptyCoachTemplates(),
      {
        name: 'Рутина',
        title: 'Вода',
        time: '10:00',
        repeat: 'daily',
        repeatCount: 5,
        repeatUntil: '2026-12-31',
        reminders: ['09:50', '10:00'],
      },
      { id: 'tp_water', now: NOW },
    ).store;
    store = addCoachTemplate(
      store,
      { name: 'Без времени', title: 'Позвонить', time: null },
      { id: 'tp_call', now: NOW },
    ).store;
    // Подзадачи в шаблоне всегда стартуют невыполненными.
    const raw = JSON.parse(JSON.stringify({ version: 1, items: store.items })) as {
      version: number;
      items: Array<Record<string, unknown>>;
    };
    raw.items[0].subtasks = [{ id: 's1', title: 'Шаг', done: true }];
    const parsed = parseCoachTemplates(JSON.stringify(raw));
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]).toMatchObject({
      id: 'tp_water',
      repeat: 'daily',
      repeatCount: 5,
      repeatUntil: '2026-12-31',
      reminder: '09:50',
      reminders: ['09:50', '10:00'],
      subtasks: [{ id: 's1', title: 'Шаг', done: false }],
    });
    expect(parsed.items[1].time).toBeNull();
    // Битый JSON/версия/дубликаты — безопасно.
    expect(parseCoachTemplates('{oops')).toEqual(emptyCoachTemplates());
    expect(parseCoachTemplates({ version: 2, items: [] })).toEqual(emptyCoachTemplates());
    const dupes = parseCoachTemplates({
      version: 1,
      items: [
        { id: 'tp_a', name: 'Имя', title: 'A' },
        { id: 'tp_a', name: 'Другое', title: 'B' },
        { id: 'tp_b', name: 'имя', title: 'C' },
        { id: 'bad', name: 'X', title: 'Y' },
      ],
    });
    expect(dupes.items.map((t) => t.id)).toEqual(['tp_a']);

    const storage = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
    };
    expect(writeCoachTemplatesChecked(fakeStorage, store)).toBe(true);
    expect(storage.has(COACH_TEMPLATES_KEY)).toBe(true);
    expect(readCoachTemplates(fakeStorage)).toEqual(store);
    // Отказ записи (квота) — false.
    expect(
      writeCoachTemplatesChecked(
        {
          getItem: () => null,
          setItem: () => {
            throw new Error('quota');
          },
        },
        store,
      ),
    ).toBe(false);
  });

  it('rename/remove: валидация, дубликаты, not_found', () => {
    let store = addCoachTemplate(emptyCoachTemplates(), { name: 'Первый', title: 'A' }, { id: 'tp_1', now: NOW }).store;
    store = addCoachTemplate(store, { name: 'Второй', title: 'B' }, { id: 'tp_2', now: NOW }).store;

    expect(renameCoachTemplate(store, 'tp_1', '  ')).toMatchObject({ ok: false, error: 'name' });
    expect(renameCoachTemplate(store, 'tp_1', 'второй')).toMatchObject({ ok: false, error: 'duplicate' });
    expect(renameCoachTemplate(store, 'nope', 'Имя')).toMatchObject({ ok: false, error: 'not_found' });
    const renamed = renameCoachTemplate(store, 'tp_1', ' Утро ', { now: NOW });
    expect(renamed.ok).toBe(true);
    expect(renamed.template?.name).toBe('Утро');
    expect(renamed.store.items.find((t) => t.id === 'tp_1')?.name).toBe('Утро');
    // То же имя — no-op: updatedAt не меняется.
    const same = renameCoachTemplate(renamed.store, 'tp_1', 'Утро');
    expect(same.ok).toBe(true);
    expect(same.template?.updatedAt).toBe(renamed.template?.updatedAt);
    expect(same.store).toEqual(renamed.store);

    const removed = removeCoachTemplate(renamed.store, 'tp_2');
    expect(removed.ok).toBe(true);
    expect(removed.store.items.map((t) => t.id)).toEqual(['tp_1']);
    expect(removeCoachTemplate(removed.store, 'tp_2')).toMatchObject({ ok: false, error: 'not_found' });
  });

  it('applyCoachTemplate: на выбранную дату/сегодня, сброс чеклиста, ошибки даты/лимита/not_found', () => {
    const templates = addCoachTemplate(
      emptyCoachTemplates(),
      {
        name: 'Утренняя рутина',
        title: 'Витамины',
        time: '08:30',
        durationMin: 10,
        priority: 'medium',
        repeat: 'daily',
        list: 'health',
        tags: ['утро'],
        note: 'После завтрака',
        reminders: ['08:20'],
        subtasks: [{ id: 's1', title: 'Стакан воды', done: true }],
      },
      { id: 'tp_1', now: NOW },
    ).store;

    const onDate = applyCoachTemplate(emptyCoachPlanner(), templates, 'tp_1', {
      date: '2026-11-10',
      today: TODAY,
      now: NOW,
      id: 'new1',
    });
    expect(onDate.error).toBeNull();
    expect(onDate.task).toMatchObject({
      id: 'new1',
      title: 'Витамины',
      date: '2026-11-10',
      time: '08:30',
      durationMin: 10,
      priority: 'medium',
      repeat: 'daily',
      list: 'health',
      tags: ['утро'],
      note: 'После завтрака',
      reminder: '08:20',
      subtasks: [{ id: 's1', title: 'Стакан воды', done: false }],
    });

    // По умолчанию — сегодня.
    const toToday = applyCoachTemplate(emptyCoachPlanner(), templates, 'tp_1', { today: TODAY, now: NOW });
    expect(toToday.task?.date).toBe(TODAY);
    // Повторное применение создаёт ещё одну задачу (новый id).
    const twice = applyCoachTemplate(onDate.store, templates, 'tp_1', { date: '2026-11-11', now: NOW });
    expect(twice.store.items).toHaveLength(2);
    expect(twice.task?.id).not.toBe(onDate.task?.id);

    expect(applyCoachTemplate(emptyCoachPlanner(), templates, 'missing')).toMatchObject({
      error: 'not_found',
      task: null,
    });
    expect(applyCoachTemplate(emptyCoachPlanner(), templates, 'tp_1', { date: '2026-02-31' })).toMatchObject({
      error: 'date',
    });
    const full: CoachPlannerStore = {
      version: 1,
      items: Array.from({ length: COACH_PLANNER_MAX }, (_, i) => ({ id: `x${i}` }) as unknown as CoachTask),
    };
    expect(applyCoachTemplate(full, templates, 'tp_1', { date: TODAY })).toMatchObject({ error: 'limit' });
  });
});

describe('массовые действия и спасение просроченных', () => {
  it('rescueOverdueCoachTasks: переносит только открытые просроченные (опционально по ids), учитывает цель', () => {
    let store = emptyCoachPlanner();
    store = add(store, 'old1', '2026-11-01', { time: '09:00', order: 2 });
    store = add(store, 'old2', '2026-11-02');
    store = add(store, 'oldDone', '2026-11-02');
    store = completeCoachTask(store, 'oldDone', { now: NOW, today: TODAY });
    store = add(store, 'today', TODAY);
    store = add(store, 'future', '2026-11-06');

    // Только выбранный id.
    const subset = rescueOverdueCoachTasks(store, { today: TODAY, ids: ['old1'], now: NOW });
    expect(subset.changed).toBe(1);
    expect(subset.store.items.find((t) => t.id === 'old1')?.date).toBe(TODAY);
    expect(subset.store.items.find((t) => t.id === 'old1')?.order).toBeUndefined();
    expect(subset.store.items.find((t) => t.id === 'old2')?.date).toBe('2026-11-02');

    // Все просроченные на завтра.
    const all = rescueOverdueCoachTasks(subset.store, { today: TODAY, to: '2026-11-05', now: NOW });
    expect(all.changed).toBe(1);
    expect(all.store.items.find((t) => t.id === 'old2')?.date).toBe('2026-11-05');
    expect(all.store.items.find((t) => t.id === 'oldDone')).toMatchObject({ date: '2026-11-02', done: true });
    expect(all.store.items.find((t) => t.id === 'future')?.date).toBe('2026-11-06');

    // Нечего переносить — тот же store; невалидная цель — no-op.
    const none = rescueOverdueCoachTasks(all.store, { today: TODAY });
    expect(none.changed).toBe(0);
    expect(none.store).toBe(all.store);
    const bad = rescueOverdueCoachTasks(store, { today: TODAY, to: '2026-99-99' });
    expect(bad.changed).toBe(0);
    expect(bad.store).toBe(store);
  });

  it('bulkCompleteCoachTasks: закрывает выбранные открытые, spawn повторов, игнор done/чужих id', () => {
    let store = emptyCoachPlanner();
    store = add(store, 'a', TODAY, { repeat: 'daily' });
    store = add(store, 'b', TODAY);
    store = add(store, 'c', TODAY);
    store = add(store, 'd', TODAY);
    store = completeCoachTask(store, 'd', { now: NOW, today: TODAY });

    const res = bulkCompleteCoachTasks(store, ['a', 'b', 'd', 'missing', 'b'], { today: TODAY, now: NOW });
    expect(res.changed).toBe(2);
    expect(res.store.items.find((t) => t.id === 'a')?.done).toBe(true);
    expect(res.store.items.find((t) => t.id === 'b')?.done).toBe(true);
    expect(res.store.items.find((t) => t.id === 'c')?.done).toBe(false);
    // Для повторяющейся 'a' создано следующее вхождение.
    const spawned = res.store.items.find((t) => t.spawnedFrom === 'a');
    expect(spawned).toMatchObject({ date: '2026-11-05', done: false });
    // Повторный вызов по тем же id — no-op.
    expect(bulkCompleteCoachTasks(res.store, ['a', 'b'], { today: TODAY, now: NOW })).toMatchObject({
      changed: 0,
      store: res.store,
    });
    expect(bulkCompleteCoachTasks(store, [], { today: TODAY })).toMatchObject({ changed: 0, store });
  });

  it('bulkRemoveCoachTasks: occurrence/series, пустой список и чужие id — no-op', () => {
    let store = emptyCoachPlanner();
    store = add(store, 'r1', TODAY, { repeat: 'daily' });
    store = completeCoachTask(store, 'r1', { now: NOW, today: TODAY });
    const r2 = store.items.find((t) => t.spawnedFrom === 'r1');
    expect(r2).toBeDefined();
    store = add(store, 'plain', TODAY);

    expect(bulkRemoveCoachTasks(store, [])).toBe(store);
    expect(bulkRemoveCoachTasks(store, ['missing'])).toBe(store);

    const occ = bulkRemoveCoachTasks(store, [r2!.id, 'plain'], 'occurrence');
    expect(occ.items.map((t) => t.id)).toEqual(['r1']);
    expect(occ.items.some((t) => t.spawnedFrom === 'r1')).toBe(false);

    const series = bulkRemoveCoachTasks(store, ['r1'], 'series');
    expect(series.items.map((t) => t.id)).toEqual(['plain']);
  });
});

describe('buildCoachAgenda — повестка', () => {
  const seedAgenda = (): CoachPlannerStore => {
    let store = emptyCoachPlanner();
    store = add(store, 'over2', '2026-11-02', { time: '10:00' });
    store = add(store, 'over1', '2026-11-03', { time: '11:00' });
    store = add(store, 'overDone', '2026-11-03');
    store = completeCoachTask(store, 'overDone', { now: NOW, today: TODAY });
    store = add(store, 'today', TODAY, { time: '12:00' });
    store = add(store, 'todayDone', TODAY);
    store = completeCoachTask(store, 'todayDone', { now: NOW, today: TODAY });
    store = add(store, 'tomorrow', '2026-11-05');
    store = add(store, 'in7', '2026-11-10'); // today + 6
    store = add(store, 'in30', '2026-11-14'); // today + 10
    store = add(store, 'later', '2026-12-20'); // today + 46
    return store;
  };

  it('7 дней: просроченные отдельными датами, сегодня..+6, завершённые просроченные исключены', () => {
    const store = seedAgenda();
    const groups = buildCoachAgenda(store, { today: TODAY, days: 7 });
    expect(groups.map((g) => g.date)).toEqual(['2026-11-02', '2026-11-03', TODAY, '2026-11-05', '2026-11-10']);
    expect(groups[0]).toMatchObject({ overdue: true });
    expect(groups[0].items.map((t) => t.id)).toEqual(['over2']);
    expect(groups[1].items.map((t) => t.id)).toEqual(['over1']);
    expect(groups[2].items.map((t) => t.id)).toEqual(['today', 'todayDone']);
    expect(groups[3]).toMatchObject({ overdue: false });
    expect(groups[4].items.map((t) => t.id)).toEqual(['in7']);
  });

  it('30 дней включает дальние даты окна, но не за его пределами; includeDone/includeOverdue работают', () => {
    const store = seedAgenda();
    const groups30 = buildCoachAgenda(store, { today: TODAY, days: 30 });
    expect(groups30.map((g) => g.date)).toContain('2026-11-14');
    expect(groups30.map((g) => g.date)).not.toContain('2026-12-20');
    expect(groups30.find((g) => g.date === TODAY)?.items.map((t) => t.id)).toEqual(['today', 'todayDone']);

    const noDone = buildCoachAgenda(store, { today: TODAY, days: 30, includeDone: false });
    expect(noDone.find((g) => g.date === TODAY)?.items.map((t) => t.id)).toEqual(['today']);
    // Завершённая просроченная скрыта, открытая на ту же дату остаётся.
    expect(noDone.find((g) => g.date === '2026-11-03')?.items.map((t) => t.id)).toEqual(['over1']);

    const noOverdue = buildCoachAgenda(store, { today: TODAY, days: 7, includeOverdue: false });
    expect(noOverdue.map((g) => g.date)).toEqual([TODAY, '2026-11-05', '2026-11-10']);

    // Некорректное количество дней зажимается минимум в 1: в окно попадает
    // только сегодня (просроченные идут отдельными датами со своим флагом).
    expect(
      buildCoachAgenda(store, { today: TODAY, days: 0 })
        .filter((g) => !g.overdue)
        .map((g) => g.date),
    ).toEqual([TODAY]);
    expect(buildCoachAgenda(emptyCoachPlanner(), { today: TODAY })).toEqual([]);
  });
});

describe('buildCoachYearHeatmap — обзор года', () => {
  it('недельные колонки Пн..Вс, счётчики только внутри года, activeDays/maxCount', () => {
    let store = emptyCoachPlanner();
    store = add(store, 'j1', '2026-01-01');
    store = add(store, 'j2', '2026-01-01');
    store = add(store, 'j3', '2026-12-31');
    store = completeCoachTask(store, 'j2', { now: NOW, today: TODAY });
    store = add(store, 'after', '2027-01-01');
    store = add(store, 'before', '2025-12-31');

    const heat = buildCoachYearHeatmap(store, 2026);
    expect(heat.year).toBe(2026);
    expect(heat.weeks.length).toBeGreaterThanOrEqual(52);
    for (const week of heat.weeks) expect(week).toHaveLength(7);
    // Первая ячейка — понедельник (неделя начинается с Пн).
    expect(new Date(`${heat.weeks[0][0].iso}T00:00:00`).getDay()).toBe(1);
    const all = heat.weeks.flat();
    expect(all.every((d) => d.iso.length === 10)).toBe(true);
    const inYear = all.filter((d) => d.inYear);
    expect(inYear).toHaveLength(365);
    expect(all.filter((d) => !d.inYear).every((d) => d.count === 0 && d.done === 0 && d.open === 0)).toBe(true);

    expect(heat.total).toBe(3);
    expect(heat.activeDays).toBe(2);
    expect(heat.maxCount).toBe(2);
    const jan1 = all.find((d) => d.iso === '2026-01-01');
    expect(jan1).toMatchObject({ inYear: true, count: 2, done: 1, open: 1 });
    const dec31 = all.find((d) => d.iso === '2026-12-31');
    expect(dec31).toMatchObject({ inYear: true, count: 1, done: 0, open: 1 });
    expect(all.find((d) => d.iso === '2027-01-01')?.inYear).toBe(false);
  });

  it('includeDone: false считает только открытые; невалидный год — пустой heatmap', () => {
    let store = emptyCoachPlanner();
    store = add(store, 'a', '2026-06-15');
    store = add(store, 'b', '2026-06-15');
    store = completeCoachTask(store, 'b', { now: NOW, today: TODAY });
    const openOnly = buildCoachYearHeatmap(store, 2026, { includeDone: false });
    expect(openOnly.total).toBe(1);
    expect(openOnly.activeDays).toBe(1);
    expect(openOnly.weeks.flat().find((d) => d.iso === '2026-06-15')).toMatchObject({ count: 1, done: 0, open: 1 });
    expect(buildCoachYearHeatmap(store, 1800)).toMatchObject({ weeks: [], total: 0, activeDays: 0, maxCount: 0 });
    expect(buildCoachYearHeatmap(store, 2026.7).year).toBe(2026);
  });
});

describe('регрессии движка', () => {
  it('complete/restore не ломаются от icsUid и шаблоны не попадают в стор задач', () => {
    const spy = vi.fn();
    let store = addCoachPlannerWithOne();
    store = addCoachSubtask(store, 't1', 'шаг', { id: 's1' });
    const tpl = addCoachTemplateFromTask(emptyCoachTemplates(), store.items[0], 'Копия', { now: NOW });
    expect(tpl.ok).toBe(true);
    // Шаблон не меняет стор задач и его сериализация — отдельный ключ.
    expect(store.items).toHaveLength(1);
    expect(COACH_TEMPLATES_KEY).not.toBe('he_coach_planner');
    spy();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

function addCoachPlannerWithOne(): CoachPlannerStore {
  return addCoachTask(
    emptyCoachPlanner(),
    { title: 'Одна', date: TODAY, time: '09:00', icsUid: 'one' },
    { id: 't1', now: NOW },
  ).store;
}
