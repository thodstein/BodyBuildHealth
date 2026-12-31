/**
 * desktop-home-layout.test.ts — редактируемая раскладка «Пульта» (W2-03):
 * whitelist виджетов, нормализация (неизвестные/дубли/все скрыты), move/toggle
 * (включая запрет скрыть последний видимый), load/save с безопасным JSON и
 * битым хранилищем, сброс.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_HOME_LAYOUT,
  HOME_LAYOUT_STORAGE_KEY,
  HOME_WIDGET_IDS,
  hiddenWidgets,
  loadHomeLayout,
  moveWidget,
  normalizeHomeLayout,
  resetHomeLayout,
  saveHomeLayout,
  toggleWidget,
  visibleWidgets,
  type HomeLayout,
  type HomeWidgetId,
} from '../desktop-home-layout';

const ALL: HomeWidgetId[] = [...HOME_WIDGET_IDS];

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string): string | null => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key: string, value: string): void => {
      map.set(key, String(value));
    },
    dump: (): Record<string, string> => Object.fromEntries(map.entries()),
  };
}

beforeEach(() => {
  localStorage.removeItem(HOME_LAYOUT_STORAGE_KEY);
});

afterEach(() => {
  localStorage.removeItem(HOME_LAYOUT_STORAGE_KEY);
});

describe('desktop-home-layout: константы и дефолт', () => {
  it('ключ хранилища и whitelist виджетов — ровно 7 id в порядке bento-сетки', () => {
    expect(HOME_LAYOUT_STORAGE_KEY).toBe('he_desktop_home_layout_v1');
    expect(HOME_WIDGET_IDS).toEqual(['reminders', 'week', 'quick', 'last', 'control', 'weeklyReview', 'insights']);
    expect(new Set(HOME_WIDGET_IDS).size).toBe(7);
  });

  it('DEFAULT_HOME_LAYOUT: version 1, порядок как в HOME_WIDGET_IDS, hidden пуст', () => {
    expect(DEFAULT_HOME_LAYOUT).toEqual({
      version: 1,
      order: ['reminders', 'week', 'quick', 'last', 'control', 'weeklyReview', 'insights'],
      hidden: [],
    });
    expect(DEFAULT_HOME_LAYOUT.order).toEqual([...HOME_WIDGET_IDS]);
  });

  it('функции не мутируют DEFAULT_HOME_LAYOUT и возвращают свежие массивы', () => {
    const before = JSON.parse(JSON.stringify(DEFAULT_HOME_LAYOUT));
    const reset = resetHomeLayout();
    reset.order.push('weeklyReview');
    reset.order.reverse();
    reset.hidden.push('quick');
    const normalized = normalizeHomeLayout(undefined);
    normalized.order.pop();
    normalized.hidden.push('week');
    const loaded = loadHomeLayout(memoryStorage());
    loaded.hidden.push('last');
    expect(DEFAULT_HOME_LAYOUT).toEqual(before);
  });
});

describe('desktop-home-layout: normalizeHomeLayout', () => {
  it.each([undefined, null, 0, 42, true, 'not json', '[]', [], ''])('мусор %p → дефолтная раскладка', (raw) => {
    expect(normalizeHomeLayout(raw)).toEqual(DEFAULT_HOME_LAYOUT);
  });

  it('принимает JSON-строку и нормализует её как объект', () => {
    const raw = JSON.stringify({ version: 1, order: ['quick', 'reminders'], hidden: ['last'] });
    const layout = normalizeHomeLayout(raw);
    expect(layout.order).toEqual(['quick', 'reminders', 'week', 'last', 'control', 'weeklyReview', 'insights']);
    expect(layout.hidden).toEqual(['last']);
  });

  it('order: отбрасывает неизвестные/дубли и дописывает отсутствующие id в конец', () => {
    const layout = normalizeHomeLayout({
      version: 7,
      order: ['quick', 'bogus', 'quick', 42, null, 'reminders', 'last'],
      hidden: [],
    });
    expect(layout.version).toBe(1);
    expect(layout.order).toEqual(['quick', 'reminders', 'last', 'week', 'control', 'weeklyReview', 'insights']);
    expect(new Set(layout.order).size).toBe(7);
  });

  it('hidden: только известные id без дублей; неизвестные отбрасываются', () => {
    const layout = normalizeHomeLayout({
      order: [...ALL],
      hidden: ['nope', 'quick', 'quick', 123, 'control', '', 'weeklyReview'],
    });
    expect(layout.hidden).toEqual(['quick', 'control', 'weeklyReview']);
    expect(visibleWidgets(layout)).toEqual(['reminders', 'week', 'last', 'insights']);
  });

  it('не-массивы order/hidden → дефолт вместо падения', () => {
    expect(normalizeHomeLayout({ order: 'quick', hidden: 5 })).toEqual(DEFAULT_HOME_LAYOUT);
    expect(normalizeHomeLayout({ order: { 0: 'quick' }, hidden: null })).toEqual(DEFAULT_HOME_LAYOUT);
  });

  it('нельзя скрыть все виджеты: полный hidden сбрасывается к []', () => {
    const layout = normalizeHomeLayout({ order: [...ALL], hidden: [...ALL] });
    expect(layout.hidden).toEqual([]);
    expect(visibleWidgets(layout)).toEqual([...HOME_WIDGET_IDS]);
  });

  it('полный hidden сдублями/мусором тоже сбрасывается к []', () => {
    const layout = normalizeHomeLayout({
      order: [...ALL].reverse(),
      hidden: ['bogus', ...ALL, ...ALL, 'quick'],
    });
    expect(layout.hidden).toEqual([]);
    expect(visibleWidgets(layout)).toEqual([...ALL].reverse());
  });

  it('возвращает version 1 независимо от входной версии', () => {
    expect(normalizeHomeLayout({ version: 99, order: [...ALL], hidden: [] }).version).toBe(1);
    expect(normalizeHomeLayout({ order: [...ALL], hidden: [] }).version).toBe(1);
  });

  it('не мутирует входные массивы', () => {
    const order = ['quick', 'reminders'];
    const hidden = ['last'];
    const raw = { order, hidden };
    const layout = normalizeHomeLayout(raw);
    layout.order.reverse();
    layout.hidden.push('week');
    expect(order).toEqual(['quick', 'reminders']);
    expect(hidden).toEqual(['last']);
    expect(raw.hidden).toEqual(['last']);
  });
});

describe('desktop-home-layout: visibleWidgets / hiddenWidgets', () => {
  it('дефолт: видимы все 7 в порядке order, скрытых нет', () => {
    expect(visibleWidgets(DEFAULT_HOME_LAYOUT)).toEqual([...HOME_WIDGET_IDS]);
    expect(hiddenWidgets(DEFAULT_HOME_LAYOUT)).toEqual([]);
  });

  it('visible = order без hidden; hiddenWidgets идут в порядке order, не массива hidden', () => {
    const layout: HomeLayout = {
      version: 1,
      order: ['quick', 'reminders', 'week', 'last', 'control', 'weeklyReview', 'insights'],
      hidden: ['week', 'quick'],
    };
    expect(visibleWidgets(layout)).toEqual(['reminders', 'last', 'control', 'weeklyReview', 'insights']);
    expect(hiddenWidgets(layout)).toEqual(['quick', 'week']);
  });

  it('невалидная раскладка (все скрыты) читается как дефолтная', () => {
    const broken = { version: 1, order: [...ALL], hidden: [...ALL] } as HomeLayout;
    expect(visibleWidgets(broken)).toEqual([...HOME_WIDGET_IDS]);
    expect(hiddenWidgets(broken)).toEqual([]);
  });
});

describe('desktop-home-layout: moveWidget', () => {
  it('двигает виджет на соседнюю видимую позицию (-1 и +1)', () => {
    const movedEarlier = moveWidget(DEFAULT_HOME_LAYOUT, 'quick', -1);
    expect(movedEarlier.order).toEqual(['reminders', 'quick', 'week', 'last', 'control', 'weeklyReview', 'insights']);
    expect(visibleWidgets(movedEarlier)).toEqual(movedEarlier.order);

    const movedLater = moveWidget(DEFAULT_HOME_LAYOUT, 'reminders', 1);
    expect(movedLater.order).toEqual(['week', 'reminders', 'quick', 'last', 'control', 'weeklyReview', 'insights']);
  });

  it('первый виджет не уходит раньше, последний — позже (без изменений)', () => {
    expect(moveWidget(DEFAULT_HOME_LAYOUT, 'reminders', -1)).toEqual(DEFAULT_HOME_LAYOUT);
    expect(moveWidget(DEFAULT_HOME_LAYOUT, 'insights', 1)).toEqual(DEFAULT_HOME_LAYOUT);
  });

  it('пропускает скрытые виджеты и меняет местами с соседним ВИДИМЫМ', () => {
    const layout: HomeLayout = { version: 1, order: [...HOME_WIDGET_IDS], hidden: ['week', 'quick'] };
    const moved = moveWidget(layout, 'reminders', 1);
    expect(moved.order).toEqual(['last', 'week', 'quick', 'reminders', 'control', 'weeklyReview', 'insights']);
    expect(visibleWidgets(moved)).toEqual(['last', 'reminders', 'control', 'weeklyReview', 'insights']);
    expect(moved.hidden).toEqual(['week', 'quick']);

    const back = moveWidget(moved, 'reminders', -1);
    expect(visibleWidgets(back)).toEqual(['reminders', 'last', 'control', 'weeklyReview', 'insights']);
    expect(back.order).toEqual(['reminders', 'week', 'quick', 'last', 'control', 'weeklyReview', 'insights']);
  });

  it('скрытый или неизвестный id — без изменений', () => {
    const layout: HomeLayout = { version: 1, order: [...HOME_WIDGET_IDS], hidden: ['quick'] };
    expect(moveWidget(layout, 'quick', -1)).toEqual(normalizeHomeLayout(layout));
    expect(moveWidget(layout, 'bogus' as HomeWidgetId, 1)).toEqual(normalizeHomeLayout(layout));
  });

  it('не мутирует исходную раскладку и сохраняет полный набор id', () => {
    const layout: HomeLayout = { version: 1, order: [...HOME_WIDGET_IDS], hidden: [] };
    const snapshot = JSON.parse(JSON.stringify(layout));
    const moved = moveWidget(layout, 'control', -1);
    expect(layout).toEqual(snapshot);
    expect(moved.order).toHaveLength(7);
    expect(new Set(moved.order)).toEqual(new Set(HOME_WIDGET_IDS));
    expect(moved.order).not.toEqual(DEFAULT_HOME_LAYOUT.order);
  });
});

describe('desktop-home-layout: toggleWidget', () => {
  it('скрывает и показывает виджет обратно', () => {
    const hidden = toggleWidget(DEFAULT_HOME_LAYOUT, 'quick');
    expect(hidden.hidden).toEqual(['quick']);
    expect(visibleWidgets(hidden)).not.toContain('quick');
    expect(hidden.order).toEqual([...HOME_WIDGET_IDS]);

    const shown = toggleWidget(hidden, 'quick');
    expect(shown.hidden).toEqual([]);
    expect(visibleWidgets(shown)).toEqual([...HOME_WIDGET_IDS]);
  });

  it('нельзя скрыть последний видимый виджет; остальные скрываются', () => {
    let layout = resetHomeLayout();
    const toHide: HomeWidgetId[] = ['reminders', 'week', 'quick', 'last', 'control', 'weeklyReview'];
    for (const id of toHide) {
      layout = toggleWidget(layout, id);
    }
    expect(layout.hidden).toEqual(toHide);
    expect(visibleWidgets(layout)).toEqual(['insights']);

    const attempt = toggleWidget(layout, 'insights');
    expect(attempt.hidden).toEqual(toHide);
    expect(visibleWidgets(attempt)).toEqual(['insights']);
    expect(visibleWidgets(attempt)).toHaveLength(1);
  });

  it('после скрытия 6 виджетов показ любого возвращает его в visible', () => {
    let layout = resetHomeLayout();
    for (const id of ['reminders', 'week', 'quick', 'last', 'control', 'weeklyReview'] as HomeWidgetId[]) {
      layout = toggleWidget(layout, id);
    }
    const shown = toggleWidget(layout, 'week');
    expect(visibleWidgets(shown)).toEqual(['week', 'insights']);
    expect(shown.hidden).toEqual(['reminders', 'quick', 'last', 'control', 'weeklyReview']);
  });

  it('неизвестный id игнорируется', () => {
    expect(toggleWidget(DEFAULT_HOME_LAYOUT, 'bogus' as HomeWidgetId)).toEqual(DEFAULT_HOME_LAYOUT);
  });

  it('не мутирует исходную раскладку', () => {
    const layout = resetHomeLayout();
    const snapshot = JSON.parse(JSON.stringify(layout));
    toggleWidget(layout, 'last');
    expect(layout).toEqual(snapshot);
  });
});

describe('desktop-home-layout: loadHomeLayout / saveHomeLayout', () => {
  it('пустое хранилище → дефолт, без записи', () => {
    const storage = memoryStorage();
    expect(loadHomeLayout(storage)).toEqual(DEFAULT_HOME_LAYOUT);
    expect(storage.dump()).toEqual({});
  });

  it('save пишет безопасный JSON version 1 по ключу he_desktop_home_layout_v1', () => {
    const storage = memoryStorage();
    const layout: HomeLayout = {
      version: 1,
      order: ['quick', 'reminders', 'week', 'last', 'control', 'weeklyReview', 'insights'],
      hidden: ['last'],
    };
    const saved = saveHomeLayout(layout, storage);
    expect(saved).toEqual(layout);
    const dump = storage.dump();
    expect(Object.keys(dump)).toEqual([HOME_LAYOUT_STORAGE_KEY]);
    expect(JSON.parse(dump[HOME_LAYOUT_STORAGE_KEY])).toEqual(layout);
    expect(loadHomeLayout(storage)).toEqual(layout);
  });

  it('save нормализует раскладку перед записью и возвращает сохранённое', () => {
    const storage = memoryStorage();
    const raw = { version: 1, order: ['quick', 'bogus', 'quick'], hidden: ['nope', 'last', 'last'] } as HomeLayout;
    const saved = saveHomeLayout(raw, storage);
    expect(saved.order).toEqual(['quick', 'reminders', 'week', 'last', 'control', 'weeklyReview', 'insights']);
    expect(saved.hidden).toEqual(['last']);
    expect(saved.version).toBe(1);
    expect(loadHomeLayout(storage)).toEqual(saved);
  });

  it.each([
    ['битый JSON', '{"order": ['],
    ['не объект', '42'],
    ['массив', '[]'],
    ['null', 'null'],
    ['строка', '"quick"'],
    ['order не массив', '{"order":"quick","hidden":[]}'],
  ])('битое хранилище (%s) → дефолт без исключений', (_label, raw) => {
    const storage = memoryStorage({ [HOME_LAYOUT_STORAGE_KEY]: raw });
    expect(loadHomeLayout(storage)).toEqual(DEFAULT_HOME_LAYOUT);
  });

  it('load нормализует сохранённые неизвестные id и все скрытые', () => {
    const storage = memoryStorage({
      [HOME_LAYOUT_STORAGE_KEY]: JSON.stringify({
        version: 1,
        order: ['insights', 'bogus', 'insights'],
        hidden: ['bogus', ...ALL, ...ALL],
      }),
    });
    const layout = loadHomeLayout(storage);
    expect(layout.order).toEqual(['insights', 'reminders', 'week', 'quick', 'last', 'control', 'weeklyReview']);
    expect(layout.hidden).toEqual([]);
  });

  it('работает с localStorage по умолчанию (без аргумента storage)', () => {
    const layout: HomeLayout = {
      version: 1,
      order: ['insights', 'weeklyReview', 'reminders', 'week', 'quick', 'last', 'control'],
      hidden: ['control'],
    };
    saveHomeLayout(layout);
    const raw = localStorage.getItem(HOME_LAYOUT_STORAGE_KEY);
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw as string)).toEqual(layout);
    expect(loadHomeLayout()).toEqual(layout);
  });

  it('исключения storage не всплывают: load → дефолт, save → нормализованное', () => {
    const throwing = {
      getItem: (): string | null => {
        throw new Error('storage denied');
      },
      setItem: (): void => {
        throw new Error('quota exceeded');
      },
    };
    expect(loadHomeLayout(throwing)).toEqual(DEFAULT_HOME_LAYOUT);
    const layout: HomeLayout = { version: 1, order: [...HOME_WIDGET_IDS], hidden: ['quick'] };
    expect(saveHomeLayout(layout, throwing)).toEqual(layout);
  });
});

describe('desktop-home-layout: resetHomeLayout', () => {
  it('возвращает дефолтный порядок и пустой hidden', () => {
    const changed = toggleWidget(moveWidget(DEFAULT_HOME_LAYOUT, 'quick', -1), 'last');
    expect(changed.order).not.toEqual(DEFAULT_HOME_LAYOUT.order);
    expect(changed.hidden).toEqual(['last']);
    expect(resetHomeLayout()).toEqual(DEFAULT_HOME_LAYOUT);
    expect(resetHomeLayout()).not.toBe(DEFAULT_HOME_LAYOUT);
  });
});
