/**
 * coach-assignments-card.test.tsx — карточка «Назначения» в режиме тренера.
 *
 * Проверяем то, что видит и делает тренер:
 *  • без атлетов карточка не притворяется рабочей;
 *  • «Взять у атлета» снимает рацион в библиотеку (без дневников и веса);
 *  • «Выдать» пишет план в пространство выбранного атлета и оставляет журнал;
 *  • анализы назначаются списком маркеров и закрываются вручную;
 *  • лист назначения собирается по данным и печатается (PDF через печать).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { CoachAssignmentsCard } from '../CoachAssignmentsCard';
import { localIsoDateOffset } from '../../../../core/local-date';
import { addCoachAthlete, emptyCoachState, type CoachAthlete } from '../../../../engines/coach/coach-mode.engine';
import { athleteSpaceId, toPhysicalKey } from '../../../../core/data-space';
import { readCoachAssignments } from '../../../../engines/coach/coach-assignment-library.engine';
import { readCoachLabOrders } from '../../../../engines/coach/coach-lab-order.engine';

const share = vi.hoisted(() => ({
  saved: [] as string[],
  printed: [] as string[],
  copied: [] as string[],
}));

vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async (name: string) => {
    share.saved.push(name);
    return 'saved';
  }),
  printHtmlApk: vi.fn(async (html: string, name: string) => {
    share.printed.push(`${name}\n${html}`);
    return 'saved';
  }),
  copyOrShareText: vi.fn(async (text: string) => {
    share.copied.push(text);
    return 'copied';
  }),
  shareOutcomeLabel: (o: string) => `[${o}]`,
}));

// Каталог поддержки тяжёлый: имя БАДа подменяем, проверяем не его.
vi.mock('../../../../data/support-names', () => ({
  supportNameRu: (id: string) => `БАД:${id}`,
}));

// Каталог фармы тяжёлый и грузится отдельным чанком — в тесте он не нужен.
const pharmaMock = vi.hoisted(() => ({ fail: false }));
vi.mock('../../../../core/pharma-database', () => ({
  get PHARMA_DB() {
    if (pharmaMock.fail) throw new Error('catalog unavailable');
    return { test_e: { id: 'test_e', name: 'Тестостерон энантат', class: 'testosterone' } };
  },
}));

// База атлета: в тесте её заменяет память — проверяем контракт выдачи курса.
const courseStore = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>[]>(),
  writes: [] as { spaceId: string; rows: Record<string, unknown>[] }[],
  writeCalls: 0,
  /** Номер вызова writeCoachCourse (с 1), который должен вернуть ошибку. */
  failWriteAt: null as number | null,
  /** Ошибка чтения: null — чтение успешно. */
  readError: null as 'db' | 'read' | null,
}));

vi.mock('../../../../engines/coach/coach-course-store', () => ({
  readCourseRows: vi.fn(async (spaceId: string) => {
    if (courseStore.readError) return [];
    return courseStore.rows.get(spaceId) ?? [];
  }),
  readCourseRowsChecked: vi.fn(async (spaceId: string) => {
    if (courseStore.readError) return { ok: false, rows: [], error: courseStore.readError };
    return { ok: true, rows: courseStore.rows.get(spaceId) ?? [], error: null };
  }),
  writeCoachCourse: vi.fn(async (spaceId: string, rows: Record<string, unknown>[]) => {
    courseStore.writeCalls += 1;
    courseStore.writes.push({ spaceId, rows });
    if (courseStore.failWriteAt === courseStore.writeCalls) {
      return { ok: false, written: 0, removed: 0, error: 'write' };
    }
    courseStore.rows.set(spaceId, rows);
    return { ok: true, written: rows.length, removed: 0, error: null };
  }),
  coachCourseStoreErrorText: (error: string | null) =>
    error === 'db'
      ? 'Не удалось открыть базу атлета — курс не записан.'
      : error === 'read'
        ? 'Не удалось прочитать прежний курс атлета — выдача отменена.'
        : error === 'write'
          ? 'База атлета не приняла запись — курс не выдан.'
          : '',
}));

const PLANS = 'he_saved_nutrition_plans';
const SUPPORT = 'he_support_plan_result';
const DIARY = 'he_diary_v2';

function athletes(): CoachAthlete[] {
  let state = emptyCoachState();
  state = addCoachAthlete(
    state,
    { name: 'Иван', goal: 'присед 200' },
    { id: 'a1', now: '2026-11-01T10:00:00.000Z' },
  ).state;
  state = addCoachAthlete(state, { name: 'Пётр' }, { id: 'a2', now: '2026-11-01T10:00:00.000Z' }).state;
  return state.athletes;
}

const planJson = JSON.stringify([
  { id: 1, name: 'База 2500', date: '2026-11-10', dayPlan: { totals: { kcal: 2500 } } },
]);

/** Подменяет только localStorage.setItem: чтение/остальное идёт в настоящий. */
function installThrowingStorage(shouldThrow: (key: string) => boolean) {
  const real = window.localStorage;
  const fake = {
    getItem: (key: string) => real.getItem(key),
    setItem: (key: string, value: string) => {
      if (shouldThrow(key)) throw new Error('QuotaExceededError');
      real.setItem(key, value);
    },
    removeItem: (key: string) => real.removeItem(key),
    clear: () => real.clear(),
    key: (i: number) => real.key(i),
    get length() {
      return real.length;
    },
  } as unknown as Storage;
  return vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
}

beforeEach(() => {
  share.saved.length = 0;
  share.printed.length = 0;
  share.copied.length = 0;
  courseStore.rows.clear();
  courseStore.writes.length = 0;
  courseStore.writeCalls = 0;
  courseStore.failWriteAt = null;
  courseStore.readError = null;
  pharmaMock.fail = false;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});
afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('пустое состояние', () => {
  it('без атлетов не показывает рабочие кнопки', () => {
    const { container } = render(<CoachAssignmentsCard athletes={[]} />);
    expect(container.querySelector('[data-coach="assign-no-athletes"]')).not.toBeNull();
    expect(container.querySelector('[data-coach="assign-tab"]')).toBeNull();
  });
});

describe('каталог препаратов: загрузка, ошибка, повтор', () => {
  it('пока каталог грузится — «Загружаем…», а не «не загрузился»; при сбое есть «Повторить»', async () => {
    pharmaMock.fail = true;
    const { container } = render(<CoachAssignmentsCard athletes={athletes()} activeAthleteId="a1" />);
    fireEvent.click(container.querySelector('[data-tab="course"]') as HTMLElement);
    expect(container.querySelector('[data-coach="assign-course-loading"]')).not.toBeNull();
    expect(container.querySelector('[data-coach="assign-course-catalog"]')?.textContent).not.toContain('не загрузился');

    await waitFor(() => expect(container.querySelector('[data-coach="assign-course-error"]')).not.toBeNull());
    expect(container.querySelector('[data-coach="assign-course-error"]')?.textContent).toContain('не загрузился');
    expect(container.querySelector('[data-coach="assign-course-error"]')?.getAttribute('role')).toBe('alert');
    const retry = container.querySelector('[data-coach="assign-course-retry"]') as HTMLElement;
    expect(retry).not.toBeNull();
    expect(parseFloat(retry.style.minHeight) || 0).toBeGreaterThanOrEqual(44);

    pharmaMock.fail = false;
    fireEvent.click(retry);
    await waitFor(() => expect(container.querySelector('[data-coach="assign-course-item"]')).not.toBeNull());
    expect(container.querySelector('[data-coach="assign-course-error"]')).toBeNull();
    expect(container.querySelector('[data-coach="assign-course-loading"]')).toBeNull();
  });
});

describe('доступность вкладок и панелей', () => {
  it('role=tablist/tab/tabpanel, aria-controls, roving tabIndex и стрелки клавиатуры', async () => {
    const { container } = render(<CoachAssignmentsCard athletes={athletes()} activeAthleteId="a1" />);
    const tablist = container.querySelector('[role="tablist"]') as HTMLElement;
    expect(tablist).not.toBeNull();
    const tabs = Array.from(container.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    expect(tabs).toHaveLength(5);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].tabIndex).toBe(0);
    expect(tabs[1].tabIndex).toBe(-1);
    expect(tabs[0].getAttribute('aria-controls')).toBe('coach-assign-panel-nutrition');
    expect(tabs[0].id).toBe('coach-assign-tab-nutrition');
    const panel = container.querySelector('#coach-assign-panel-nutrition') as HTMLElement;
    expect(panel.getAttribute('role')).toBe('tabpanel');
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0].id);
    expect(panel.getAttribute('tabindex')).toBe('0');

    tabs[0].focus();
    fireEvent.keyDown(tabs[0], { key: 'ArrowRight' });
    await waitFor(() =>
      expect(container.querySelector('[role="tab"][aria-selected="true"]')?.getAttribute('data-tab')).toBe(
        'supplements',
      ),
    );
    let current = Array.from(container.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    expect(document.activeElement).toBe(current[1]);
    expect(current[1].tabIndex).toBe(0);
    expect(current[0].tabIndex).toBe(-1);
    expect(container.querySelector('#coach-assign-panel-supplements')?.getAttribute('aria-labelledby')).toBe(
      'coach-assign-tab-supplements',
    );

    fireEvent.keyDown(current[1], { key: 'ArrowLeft' });
    await waitFor(() =>
      expect(container.querySelector('[role="tab"][aria-selected="true"]')?.getAttribute('data-tab')).toBe('nutrition'),
    );
    current = Array.from(container.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    fireEvent.keyDown(current[0], { key: 'End' });
    await waitFor(() =>
      expect(container.querySelector('[role="tab"][aria-selected="true"]')?.getAttribute('data-tab')).toBe('sheet'),
    );
    expect(container.querySelector('#coach-assign-panel-sheet')?.getAttribute('role')).toBe('tabpanel');
    expect(container.querySelector('#coach-assign-panel-sheet')?.getAttribute('aria-labelledby')).toBe(
      'coach-assign-tab-sheet',
    );

    current = Array.from(container.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    fireEvent.keyDown(current[4], { key: 'Home' });
    await waitFor(() =>
      expect(container.querySelector('[role="tab"][aria-selected="true"]')?.getAttribute('data-tab')).toBe('nutrition'),
    );
  });

  it('pre листа назначения доступен с клавиатуры (tabIndex и aria-label)', async () => {
    const list = athletes();
    localStorage.setItem(toPhysicalKey(athleteSpaceId('a1'), PLANS), planJson);
    const { container } = render(<CoachAssignmentsCard athletes={list} activeAthleteId="a1" />);
    fireEvent.click(container.querySelector('[data-tab="sheet"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="assign-sheet-text"]')).not.toBeNull());
    const pre = container.querySelector('[data-coach="assign-sheet-text"]') as HTMLElement;
    expect(pre.tagName).toBe('PRE');
    expect(pre.getAttribute('tabindex')).toBe('0');
    expect(pre.getAttribute('aria-label')).toBeTruthy();
  });
});

describe('питание и БАДы', () => {
  it('«Взять у атлета» снимает рацион в библиотеку и не тащит дневник', () => {
    const list = athletes();
    const sid = athleteSpaceId('a1');
    localStorage.setItem(toPhysicalKey(sid, PLANS), planJson);
    localStorage.setItem(toPhysicalKey(sid, DIARY), '{"secret":"вес"}');

    const { container } = render(<CoachAssignmentsCard athletes={list} activeAthleteId="a1" />);
    fireEvent.click(container.querySelector('[data-coach="assign-take"]') as HTMLElement);

    expect(container.querySelector('[data-coach="assign-template"]')).not.toBeNull();
    const store = readCoachAssignments(localStorage);
    expect(store.items).toHaveLength(1);
    expect(store.items[0].kind).toBe('nutrition');
    expect(JSON.stringify(store.items[0].bundle)).toContain('База 2500');
    expect(JSON.stringify(store.items[0].bundle)).not.toContain('вес');
  });

  it('если у атлета нет рациона — говорит об этом, а не создаёт пустой шаблон', () => {
    const list = athletes();
    const { container } = render(<CoachAssignmentsCard athletes={list} activeAthleteId="a1" />);
    fireEvent.click(container.querySelector('[data-coach="assign-take"]') as HTMLElement);
    expect(container.querySelector('[data-coach="assign-error"]')?.textContent).toContain('нет сохранённого');
    expect(readCoachAssignments(localStorage).items).toHaveLength(0);
  });

  it('«Выдать» пишет рацион выбранному атлету, оставляет дневник и журнал', () => {
    const list = athletes();
    const from = athleteSpaceId('a1');
    localStorage.setItem(toPhysicalKey(from, PLANS), planJson);
    localStorage.setItem(toPhysicalKey(athleteSpaceId('a2'), DIARY), '{"keep":true}');
    const onAudit = vi.fn();

    const { container } = render(<CoachAssignmentsCard athletes={list} activeAthleteId="a1" onAudit={onAudit} />);
    fireEvent.click(container.querySelector('[data-coach="assign-take"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="assign-issue"]') as HTMLElement);

    const picks = Array.from(container.querySelectorAll('[data-coach="assign-pick"]')) as HTMLElement[];
    expect(picks).toHaveLength(2);
    fireEvent.click(picks[1]); // Пётр
    const confirm = container.querySelector('[data-coach="assign-issue-confirm"]') as HTMLElement;
    expect(confirm.textContent).toContain('(1)');
    fireEvent.click(confirm);

    const to = athleteSpaceId('a2');
    expect(localStorage.getItem(toPhysicalKey(to, PLANS))).toBe(planJson);
    expect(localStorage.getItem(toPhysicalKey(to, DIARY))).toBe('{"keep":true}');
    expect(readCoachAssignments(localStorage).items[0].issuedCount).toBe(1);
    expect(onAudit).toHaveBeenCalledWith('nutrition-issued', 'a2');
    expect(container.querySelector('[data-coach="assign-notice"]')?.textContent).toContain('Пётр');
  });

  it('БАДы живут отдельно от питания: выдача протокола не стирает рацион', () => {
    const list = athletes();
    const from = athleteSpaceId('a1');
    localStorage.setItem(toPhysicalKey(from, SUPPORT), JSON.stringify(['mag', 'd3']));
    const { container } = render(<CoachAssignmentsCard athletes={list} activeAthleteId="a1" />);

    fireEvent.click(container.querySelector('[data-tab="supplements"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="assign-take"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="assign-issue"]') as HTMLElement);
    fireEvent.click((container.querySelectorAll('[data-coach="assign-pick"]') as NodeListOf<HTMLElement>)[1]);
    fireEvent.click(container.querySelector('[data-coach="assign-issue-confirm"]') as HTMLElement);

    const to = athleteSpaceId('a2');
    expect(localStorage.getItem(toPhysicalKey(to, SUPPORT))).toBe('["mag","d3"]');
    expect(localStorage.getItem(toPhysicalKey(to, PLANS))).toBeNull();
  });
});

describe('анализы', () => {
  it('назначаются маркерами со сроком и закрываются вручную', () => {
    const list = athletes();
    const onAudit = vi.fn();
    const { container } = render(<CoachAssignmentsCard athletes={list} activeAthleteId="a1" onAudit={onAudit} />);
    fireEvent.click(container.querySelector('[data-tab="labs"]') as HTMLElement);

    const boxes = container.querySelectorAll('[data-coach="assign-lab-marker"]');
    expect(boxes.length).toBeGreaterThan(0);
    fireEvent.click(boxes[0] as HTMLElement);
    // Дата приёма — в будущем от «сегодня»: фиксированная дата со временем
    // становилась прошлой и заказ честно переходил в 'overdue'.
    const dueDate = localIsoDateOffset(30);
    fireEvent.change(container.querySelector('[data-coach="assign-lab-due"]') as HTMLElement, {
      target: { value: dueDate },
    });
    fireEvent.change(container.querySelector('[data-coach="assign-lab-comment"]') as HTMLElement, {
      target: { value: 'натощак' },
    });
    fireEvent.click(container.querySelector('[data-coach="assign-lab-create"]') as HTMLElement);

    const store = readCoachLabOrders(localStorage);
    expect(store.items).toHaveLength(1);
    expect(store.items[0]).toMatchObject({ athleteId: 'a1', dueDate, comment: 'натощак' });
    expect(store.items[0].markers).toHaveLength(1);
    expect(onAudit).toHaveBeenCalledWith('lab-order-created', 'a1');

    const order = container.querySelector('[data-coach="assign-lab-order"]') as HTMLElement;
    expect(order.getAttribute('data-state')).toBe('open');
    const done = Array.from(order.querySelectorAll('button')).find((b) => b.textContent === 'Сдано') as HTMLElement;
    fireEvent.click(done);
    expect(readCoachLabOrders(localStorage).items[0].doneAt).toBeTruthy();
    expect((container.querySelector('[data-coach="assign-lab-order"]') as HTMLElement).getAttribute('data-state')).toBe(
      'done',
    );
  });

  it('без маркеров кнопка неактивна', () => {
    const { container } = render(<CoachAssignmentsCard athletes={athletes()} activeAthleteId="a1" />);
    fireEvent.click(container.querySelector('[data-tab="labs"]') as HTMLElement);
    const create = container.querySelector('[data-coach="assign-lab-create"]') as HTMLButtonElement;
    expect(create.disabled).toBe(true);
  });

  it('удаление назначения анализов — в два шага', () => {
    const { container } = render(<CoachAssignmentsCard athletes={athletes()} activeAthleteId="a1" />);
    fireEvent.click(container.querySelector('[data-tab="labs"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="assign-lab-marker"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="assign-lab-create"]') as HTMLElement);
    expect(readCoachLabOrders(localStorage).items).toHaveLength(1);

    const del = () => container.querySelector('[data-coach="assign-lab-delete"]') as HTMLElement;
    fireEvent.click(del());
    // Первый тап только взводит подтверждение — заказ ещё на месте.
    expect(readCoachLabOrders(localStorage).items).toHaveLength(1);
    expect(del().textContent).toContain('Точно?');
    fireEvent.click(del());
    expect(readCoachLabOrders(localStorage).items).toHaveLength(0);
  });
});

describe('курс', () => {
  /** Открыть вкладку «Курс» и дождаться каталога (он грузится чанком). */
  async function openCourseTab(container: HTMLElement) {
    fireEvent.click(container.querySelector('[data-tab="course"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="assign-course-item"]')).not.toBeNull());
  }

  function addCourseItem(container: HTMLElement) {
    fireEvent.click(container.querySelector('[data-coach="assign-course-item"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-coach="assign-course-dose"]') as HTMLElement, {
      target: { value: '500' },
    });
    fireEvent.change(container.querySelector('[data-coach="assign-course-from"]') as HTMLElement, {
      target: { value: '1' },
    });
    fireEvent.change(container.querySelector('[data-coach="assign-course-to"]') as HTMLElement, {
      target: { value: '12' },
    });
    fireEvent.click(container.querySelector('[data-coach="assign-course-add"]') as HTMLElement);
  }

  it('собирается из каталога и уходит в библиотеку шаблоном', async () => {
    const onAudit = vi.fn();
    const { container } = render(<CoachAssignmentsCard athletes={athletes()} activeAthleteId="a1" onAudit={onAudit} />);
    await openCourseTab(container);
    addCourseItem(container);

    expect((container.querySelector('[data-coach="assign-course-draft"]') as HTMLElement).textContent).toContain(
      'Тестостерон энантат 500 мг',
    );

    fireEvent.click(container.querySelector('[data-coach="assign-course-save"]') as HTMLElement);
    const store = readCoachAssignments(localStorage);
    expect(store.items).toHaveLength(1);
    expect(store.items[0].kind).toBe('course');
    expect(store.items[0].bundle.coursePlan?.items[0]).toMatchObject({
      substanceId: 'test_e',
      doseValue: 500,
      startWeek: 1,
      endWeek: 12,
    });
    expect(container.querySelector('[data-coach="assign-template"][data-kind="course"]')).not.toBeNull();
    expect(onAudit).toHaveBeenCalledWith('assignment-saved', 'a1');
  });

  it('выдача пишет препараты в базу атлета и дату старта курса', async () => {
    const onAudit = vi.fn();
    const { container } = render(<CoachAssignmentsCard athletes={athletes()} activeAthleteId="a1" onAudit={onAudit} />);
    await openCourseTab(container);
    addCourseItem(container);
    fireEvent.click(container.querySelector('[data-coach="assign-course-save"]') as HTMLElement);

    fireEvent.click(container.querySelector('[data-coach="assign-issue"]') as HTMLElement);
    fireEvent.click((container.querySelectorAll('[data-coach="assign-pick"]') as NodeListOf<HTMLElement>)[1]);
    fireEvent.click(container.querySelector('[data-coach="assign-issue-confirm"]') as HTMLElement);

    await waitFor(() => expect(courseStore.writes).toHaveLength(1));
    const to = athleteSpaceId('a2');
    expect(courseStore.writes[0].spaceId).toBe(to);
    expect(courseStore.writes[0].rows[0]).toMatchObject({
      id: 'coach_course_1',
      substanceId: 'test_e',
      doseValue: 500,
    });
    expect(localStorage.getItem(toPhysicalKey(to, 'he_course_start_date'))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(readCoachAssignments(localStorage).items[0].issuedCount).toBe(1);
    expect(onAudit).toHaveBeenCalledWith('course-issued', 'a2');
  });

  it('«Взять у атлета» снимает его курс, а без курса честно говорит', async () => {
    const { container } = render(<CoachAssignmentsCard athletes={athletes()} activeAthleteId="a1" />);
    await openCourseTab(container);

    fireEvent.click(container.querySelector('[data-coach="assign-take"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="assign-error"]')?.textContent).toContain('нет курса'),
    );
    expect(readCoachAssignments(localStorage).items).toHaveLength(0);

    courseStore.rows.set(athleteSpaceId('a1'), [
      {
        id: 'own_1',
        substanceId: 'test_e',
        doseValue: 250,
        doseUnit: 'мг',
        frequency: 2,
        startWeek: 1,
        endWeek: 10,
        startDate: '2026-11-20',
      },
    ]);
    fireEvent.click(container.querySelector('[data-coach="assign-take"]') as HTMLElement);
    await waitFor(() => expect(readCoachAssignments(localStorage).items).toHaveLength(1));
    const saved = readCoachAssignments(localStorage).items[0];
    expect(saved.kind).toBe('course');
    expect(saved.bundle.coursePlan?.items[0]).toMatchObject({ substanceId: 'test_e', doseValue: 250, endWeek: 10 });
    expect(saved.bundle.coursePlan?.startDate).toBe('2026-11-20');
  });

  it('в листе назначения курс печатается препаратами', async () => {
    courseStore.rows.set(athleteSpaceId('a1'), [
      {
        id: 'coach_course_1',
        substanceId: 'test_e',
        doseValue: 500,
        doseUnit: 'мг',
        frequency: 2,
        startWeek: 1,
        endWeek: 12,
        startDate: '2026-11-20',
      },
    ]);
    const { container } = render(<CoachAssignmentsCard athletes={athletes()} activeAthleteId="a1" />);
    fireEvent.click(container.querySelector('[data-tab="sheet"]') as HTMLElement);

    await waitFor(() => {
      const text = container.querySelector('[data-coach="assign-sheet-text"]')?.textContent ?? '';
      expect(text).toContain('КУРС');
      expect(text).toContain('Тестостерон энантат 500 мг');
      expect(text).toContain('Старт: 20.11.2026');
    });
  });

  it('«Взять у атлета» при сбое чтения базы честно говорит об ошибке, а не «нет курса»', async () => {
    const { container } = render(<CoachAssignmentsCard athletes={athletes()} activeAthleteId="a1" />);
    await openCourseTab(container);
    courseStore.readError = 'db';
    fireEvent.click(container.querySelector('[data-coach="assign-take"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="assign-error"]')?.textContent).toContain(
        'Не удалось прочитать курс атлета',
      ),
    );
    expect(readCoachAssignments(localStorage).items).toHaveLength(0);
  });

  it('если прежний курс не прочитался — выдача прерывается до записи в базу', async () => {
    const onAudit = vi.fn();
    const { container } = render(<CoachAssignmentsCard athletes={athletes()} activeAthleteId="a1" onAudit={onAudit} />);
    await openCourseTab(container);
    addCourseItem(container);
    fireEvent.click(container.querySelector('[data-coach="assign-course-save"]') as HTMLElement);

    courseStore.readError = 'read';
    fireEvent.click(container.querySelector('[data-coach="assign-issue"]') as HTMLElement);
    fireEvent.click((container.querySelectorAll('[data-coach="assign-pick"]') as NodeListOf<HTMLElement>)[1]);
    fireEvent.click(container.querySelector('[data-coach="assign-issue-confirm"]') as HTMLElement);

    await waitFor(() =>
      expect(container.querySelector('[data-coach="assign-error"]')?.textContent).toContain(
        'Не удалось прочитать прежний курс атлета',
      ),
    );
    expect(courseStore.writeCalls).toBe(0);
    expect(courseStore.writes).toHaveLength(0);
    expect(readCoachAssignments(localStorage).items[0].issuedCount).toBe(0);
    expect(onAudit).not.toHaveBeenCalledWith('course-issued', 'a2');
  });

  it('сбой выдачи после записи курса возвращает прежние строки тренера', async () => {
    const to = athleteSpaceId('a2');
    const prevRows = [
      {
        id: 'coach_course_1',
        substanceId: 'old_sub',
        doseValue: 100,
        doseUnit: 'мг',
        frequency: 1,
        startWeek: 1,
        endWeek: 4,
      },
    ];
    courseStore.rows.set(to, prevRows);
    const onAudit = vi.fn();
    const { container } = render(<CoachAssignmentsCard athletes={athletes()} activeAthleteId="a1" onAudit={onAudit} />);
    await openCourseTab(container);
    addCourseItem(container);
    fireEvent.click(container.querySelector('[data-coach="assign-course-save"]') as HTMLElement);

    fireEvent.click(container.querySelector('[data-coach="assign-issue"]') as HTMLElement);
    fireEvent.click((container.querySelectorAll('[data-coach="assign-pick"]') as NodeListOf<HTMLElement>)[1]);
    const spy = installThrowingStorage((key) => key === toPhysicalKey(to, 'he_course_start_date'));
    try {
      fireEvent.click(container.querySelector('[data-coach="assign-issue-confirm"]') as HTMLElement);
      await waitFor(() =>
        expect(container.querySelector('[data-coach="assign-error"]')?.textContent).toContain('не удалось: 1'),
      );
      const err = container.querySelector('[data-coach="assign-error"]')?.textContent ?? '';
      expect(err).not.toContain('Прежний курс вернуть не удалось');
    } finally {
      spy.mockRestore();
    }
    expect(courseStore.writeCalls).toBe(2);
    expect(courseStore.writes[1].rows).toEqual(prevRows);
    expect(courseStore.rows.get(to)).toEqual(prevRows);
    expect(readCoachAssignments(localStorage).items[0].issuedCount).toBe(0);
    expect(onAudit).not.toHaveBeenCalledWith('course-issued', 'a2');
  });

  it('если откат курса не удался — сообщение честно говорит о частичном состоянии', async () => {
    const to = athleteSpaceId('a2');
    const prevRows = [
      {
        id: 'coach_course_1',
        substanceId: 'old_sub',
        doseValue: 100,
        doseUnit: 'мг',
        frequency: 1,
        startWeek: 1,
        endWeek: 4,
      },
    ];
    courseStore.rows.set(to, prevRows);
    const onAudit = vi.fn();
    const { container } = render(<CoachAssignmentsCard athletes={athletes()} activeAthleteId="a1" onAudit={onAudit} />);
    await openCourseTab(container);
    addCourseItem(container);
    fireEvent.click(container.querySelector('[data-coach="assign-course-save"]') as HTMLElement);

    fireEvent.click(container.querySelector('[data-coach="assign-issue"]') as HTMLElement);
    fireEvent.click((container.querySelectorAll('[data-coach="assign-pick"]') as NodeListOf<HTMLElement>)[1]);
    const spy = installThrowingStorage((key) => key === toPhysicalKey(to, 'he_course_start_date'));
    courseStore.failWriteAt = 2; // первая запись (новый курс) — успешна, откат — нет
    try {
      fireEvent.click(container.querySelector('[data-coach="assign-issue-confirm"]') as HTMLElement);
      await waitFor(() =>
        expect(container.querySelector('[data-coach="assign-error"]')?.textContent).toContain(
          'Не удалось вернуть прежний курс',
        ),
      );
      const err = container.querySelector('[data-coach="assign-error"]')?.textContent ?? '';
      expect(err).toContain('не удалось: 1');
      expect(err).toContain('Прежний курс вернуть не удалось');
      expect(container.querySelector('[data-coach="assign-notice"]')).toBeNull();
    } finally {
      spy.mockRestore();
    }
    expect(courseStore.writeCalls).toBe(2);
    expect(readCoachAssignments(localStorage).items[0].issuedCount).toBe(0);
    expect(onAudit).not.toHaveBeenCalledWith('course-issued', 'a2');
  });
});

describe('библиотека назначений: файл и журнал', () => {
  it('выгрузка, импорт и удаление пишут свои события журнала', async () => {
    const list = athletes();
    const from = athleteSpaceId('a1');
    localStorage.setItem(toPhysicalKey(from, PLANS), planJson);
    const onAudit = vi.fn();
    const { container } = render(<CoachAssignmentsCard athletes={list} activeAthleteId="a1" onAudit={onAudit} />);
    fireEvent.click(container.querySelector('[data-coach="assign-take"]') as HTMLElement);
    expect(onAudit.mock.calls).toContainEqual(['assignment-saved', 'a1']);

    const exportBtn = Array.from(container.querySelectorAll('[data-coach="assign-template"] button')).find(
      (b) => b.textContent === 'Файл',
    ) as HTMLElement;
    fireEvent.click(exportBtn);
    await waitFor(() => expect(share.saved).toHaveLength(1));
    expect(onAudit.mock.calls).toContainEqual(['assignment-exported']);

    const bundle = {
      app: 'bodybuildhealth',
      kind: 'coach-assignment',
      version: 1,
      assignmentKind: 'nutrition',
      createdAt: '2026-11-01T10:00:00.000Z',
      name: 'Импорт',
      keys: { he_saved_nutrition_plans: planJson },
    };
    const file = new File([JSON.stringify(bundle)], 'imp.coach-assignment.json', { type: 'application/json' });
    fireEvent.change(container.querySelector('[data-coach="assign-import"]') as HTMLElement, {
      target: { files: [file] },
    });
    await waitFor(() => expect(onAudit.mock.calls).toContainEqual(['assignment-imported']));
    expect(container.querySelectorAll('[data-coach="assign-template"]')).toHaveLength(2);

    const deleteBtn = Array.from(container.querySelectorAll('[data-coach="assign-template"] button')).find((b) =>
      (b.getAttribute('aria-label') ?? '').startsWith('Удалить шаблон'),
    ) as HTMLElement;
    fireEvent.click(deleteBtn);
    // Удаление шаблона — в два нажатия: первый тап лишь взводит подтверждение.
    expect(onAudit.mock.calls).not.toContainEqual(['assignment-deleted']);
    const confirmBtn = Array.from(container.querySelectorAll('[data-coach="assign-template"] button')).find((b) =>
      (b.getAttribute('aria-label') ?? '').startsWith('Подтвердить удаление шаблона'),
    ) as HTMLElement;
    expect(confirmBtn).toBeTruthy();
    fireEvent.click(confirmBtn);
    expect(onAudit.mock.calls).toContainEqual(['assignment-deleted']);
  });

  it('взведённое удаление шаблона сбрасывается при смене вкладки', () => {
    const list = athletes();
    const from = athleteSpaceId('a1');
    localStorage.setItem(toPhysicalKey(from, PLANS), planJson);
    const { container } = render(<CoachAssignmentsCard athletes={list} activeAthleteId="a1" />);
    fireEvent.click(container.querySelector('[data-coach="assign-take"]') as HTMLElement);
    const deleteByLabel = (prefix: string) =>
      Array.from(container.querySelectorAll('[data-coach="assign-template"] button')).find((b) =>
        (b.getAttribute('aria-label') ?? '').startsWith(prefix),
      ) as HTMLElement;

    fireEvent.click(deleteByLabel('Удалить шаблон'));
    expect(deleteByLabel('Подтвердить удаление шаблона')).toBeTruthy();

    fireEvent.click(container.querySelector('[data-tab="labs"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-tab="nutrition"]') as HTMLElement);
    expect(deleteByLabel('Подтвердить удаление шаблона')).toBeUndefined();
    expect(deleteByLabel('Удалить шаблон')).toBeTruthy();
    expect(readCoachAssignments(localStorage).items).toHaveLength(1);
  });
});

describe('лист назначения', () => {
  it('собирается по данным атлета и печатается как PDF', async () => {
    const list = athletes();
    const sid = athleteSpaceId('a1');
    localStorage.setItem(toPhysicalKey(sid, PLANS), planJson);
    localStorage.setItem(toPhysicalKey(sid, SUPPORT), JSON.stringify(['mag']));
    const onAudit = vi.fn();

    const { container } = render(<CoachAssignmentsCard athletes={list} activeAthleteId="a1" onAudit={onAudit} />);
    fireEvent.click(container.querySelector('[data-tab="sheet"]') as HTMLElement);

    await waitFor(() => {
      expect(container.querySelector('[data-coach="assign-sheet-text"]')).not.toBeNull();
    });
    const text = (container.querySelector('[data-coach="assign-sheet-text"]') as HTMLElement).textContent ?? '';
    expect(text).toContain('ЛИСТ НАЗНАЧЕНИЯ');
    expect(text).toContain('Иван');
    expect(text).toContain('База 2500');
    // Имена БАДов разворачиваются через каталог, а не показываются сырыми id.
    expect(text).toContain('БАД:mag');

    fireEvent.click(container.querySelector('[data-coach="assign-sheet-print"]') as HTMLElement);
    await waitFor(() => expect(share.printed).toHaveLength(1));
    expect(share.printed[0]).toContain('Лист назначения');
    expect(share.printed[0]).toContain('assignment-Иван-');
    expect(onAudit).toHaveBeenCalledWith('sheet-printed', 'a1');
  });

  it('копирование листа идёт через общий слой и честно говорит исход', async () => {
    const list = athletes();
    localStorage.setItem(toPhysicalKey(athleteSpaceId('a1'), PLANS), planJson);
    const { container } = render(<CoachAssignmentsCard athletes={list} activeAthleteId="a1" />);
    fireEvent.click(container.querySelector('[data-tab="sheet"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="assign-sheet-text"]')).not.toBeNull());

    const copyBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Копировать',
    ) as HTMLElement;
    fireEvent.click(copyBtn);
    await waitFor(() => expect(share.copied).toHaveLength(1));
    expect(share.copied[0]).toContain('ЛИСТ НАЗНАЧЕНИЯ');
    await waitFor(() =>
      expect(container.querySelector('[data-coach="assign-notice"]')?.textContent).toContain('[copied]'),
    );
  });
});

describe('нативные безопасные контролы назначений', () => {
  it('нет нативных select/checkbox; listbox «Кому» и единицы курса выбирают значение', async () => {
    const list = athletes();
    const { container } = render(<CoachAssignmentsCard athletes={list} activeAthleteId="a1" />);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);

    const who = container.querySelector('[data-coach="assign-athlete"]') as HTMLButtonElement;
    expect(who.tagName).toBe('BUTTON');
    expect(who.getAttribute('aria-haspopup')).toBe('listbox');
    expect(who.value).toBe('a1');
    fireEvent.click(who);
    const options = Array.from(container.querySelectorAll('[data-coach="assign-athlete-option"]')) as HTMLElement[];
    expect(options).toHaveLength(2);
    for (const opt of options) {
      expect(opt.getAttribute('role')).toBe('option');
      expect(parseFloat(opt.style.minHeight) || 0).toBeGreaterThanOrEqual(44);
    }
    fireEvent.click(container.querySelector('[data-coach="assign-athlete-option"][data-value="a2"]') as HTMLElement);
    expect(who.value).toBe('a2');

    // Вкладка «Курс»: единица дозы — listbox, без select.
    await waitFor(() => expect(container.querySelector('[data-tab="course"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-tab="course"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-coach="assign-unit"]')).not.toBeNull());
    const unit = container.querySelector('[data-coach="assign-unit"]') as HTMLButtonElement;
    expect(unit.value).toBe('мг');
    fireEvent.click(unit);
    fireEvent.click(container.querySelector('[data-coach="assign-unit-option"][data-value="мкг"]') as HTMLElement);
    expect(unit.value).toBe('мкг');
    expect(container.querySelector('select')).toBeNull();
  });

  it('выбор атлетов для выдачи и маркеров анализов — кнопки role=checkbox 44px', async () => {
    const list = athletes();
    const from = athleteSpaceId('a1');
    localStorage.setItem(toPhysicalKey(from, PLANS), planJson);
    const { container } = render(<CoachAssignmentsCard athletes={list} activeAthleteId="a1" />);
    fireEvent.click(container.querySelector('[data-coach="assign-take"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-coach="assign-issue"]') as HTMLElement);
    const picks = Array.from(container.querySelectorAll('[data-coach="assign-pick"]')) as HTMLButtonElement[];
    expect(picks).toHaveLength(2);
    for (const pick of picks) {
      expect(pick.getAttribute('role')).toBe('checkbox');
      expect(pick.getAttribute('aria-checked')).toBe('false');
      expect(parseFloat(pick.style.minHeight) || 0).toBeGreaterThanOrEqual(44);
    }
    fireEvent.click(picks[1]);
    expect(picks[1].getAttribute('aria-checked')).toBe('true');

    fireEvent.click(container.querySelector('[data-tab="labs"]') as HTMLElement);
    const markers = Array.from(container.querySelectorAll('[data-coach="assign-lab-marker"]')) as HTMLButtonElement[];
    expect(markers.length).toBeGreaterThan(0);
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    const marker = markers[0];
    expect(marker.getAttribute('role')).toBe('checkbox');
    expect(marker.getAttribute('aria-checked')).toBe('false');
    expect(parseFloat(marker.style.minHeight) || 0).toBeGreaterThanOrEqual(44);
    fireEvent.click(marker);
    expect(marker.getAttribute('aria-checked')).toBe('true');
    expect(container.querySelector('[data-coach="assign-lab-create"]')?.textContent).toContain('(1)');

    // Все кнопки карточки — тап-цели ≥44px.
    for (const btn of Array.from(container.querySelectorAll('button'))) {
      const size = Math.max(parseFloat(btn.style.minHeight) || 0, parseFloat(btn.style.height) || 0);
      expect(size, btn.outerHTML.slice(0, 100)).toBeGreaterThanOrEqual(44);
    }
  });
});
