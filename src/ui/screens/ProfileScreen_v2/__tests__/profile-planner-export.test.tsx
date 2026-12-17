/**
 * profile-planner-export.test.tsx — экспорт/импорт задач планёра (JSON + ICS).
 *
 * Проверяем:
 *  • экспорт JSON: форма `{ version, exportedAt, items }`, файл через apk-share,
 *    честный тост через toastStore;
 *  • экспорт ICS: RFC 5545-минимум — VEVENT на задачу, всё-время-дня (VALUE=DATE
 *    + следующий день), время (DTSTART + DURATION), VALARM для напоминания,
 *    экранирование текста и CRLF;
 *  • импорт — два шага (файл → подтверждение), слияние без замены существующих,
 *    коллизии id → новый id, дубликаты пропускаются, повторный импорт идемпотентен,
 *    напоминания пересобираются (queueDueNotificationSync);
 *  • ошибки: не JSON, чужая версия, пустой/битый список, квота хранилища —
 *    состояние не меняется, пользователь видит ошибку в toastStore/на экране.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { icsUnfold } from '../../../../engines/ics-format';
import { toastStore } from '../../../../core/toast';
import { localIsoDate } from '../../../../core/local-date';
import {
  COACH_PLANNER_DAMAGED_KEY,
  COACH_PLANNER_KEY,
  addCoachSubtask,
  addCoachTask,
  completeCoachTask,
  emptyCoachPlanner,
  readCoachPlanner,
  writeCoachPlanner,
  type CoachTask,
} from '../../../../engines/coach/coach-planner.engine';
import { buildPlannerExportJson, buildPlannerIcs, mergePlannerImport, parsePlannerImport } from '../planner-export';

const share = vi.hoisted(() => ({
  calls: [] as { name: string; text: string; mime: string }[],
  outcome: 'saved' as 'saved' | 'failed' | 'shared' | 'copied',
}));

vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async (name: string, text: string, mime?: string) => {
    share.calls.push({ name, text, mime: mime ?? '' });
    return share.outcome;
  }),
  shareOutcomeLabel: (o: string) => (o === 'failed' ? '⚠ Не удалось' : '💾 Сохранено'),
  copyOrShareText: vi.fn(async () => 'copied'),
}));

const notify = vi.hoisted(() => ({ queue: vi.fn() }));
vi.mock('../../../../core/notifications', () => ({
  queueDueNotificationSync: notify.queue,
}));

import { ProfilePlannerTab } from '../ProfilePlannerTab';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  share.calls = [];
  share.outcome = 'saved';
  notify.queue.mockClear();
});
afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

const today = localIsoDate();

const seedTwo = (): CoachTask[] => {
  let s = emptyCoachPlanner();
  s = addCoachTask(
    s,
    {
      title: 'Присед, "тяжёлый"; тест',
      date: today,
      time: '18:30',
      note: 'строка1\nстрока2',
      reminder: '09:30',
      priority: 'high',
      list: 'training',
      repeat: 'daily',
      tags: ['зал', 'сила'],
    },
    { id: 'a', now: '2026-12-01T10:00:00.000Z' },
  ).store;
  s = addCoachSubtask(s, 'a', 'Разминка', { id: 's1' });
  s = addCoachTask(
    s,
    { title: 'Сдать ферритин', date: '2026-12-18' },
    { id: 'b', now: '2026-12-01T10:00:00.000Z' },
  ).store;
  s = completeCoachTask(s, 'b');
  writeCoachPlanner(localStorage, s);
  return readCoachPlanner(localStorage).items;
};

const importFile = (container: HTMLElement, content: string, name = 'tasks.json') => {
  const file = new File([content], name, { type: 'application/json' });
  fireEvent.change(container.querySelector('[data-planner="import-file"]') as HTMLElement, {
    target: { files: [file] },
  });
};

const captureToasts = () => {
  const toasts: { type?: string; message: string }[] = [];
  const unsub = toastStore.subscribe((t) => toasts.push({ type: t.type, message: t.message }));
  return { toasts, unsub };
};

describe('экспорт задач', () => {
  it('JSON: форма version/exportedAt/items и файл через apk-share + тост', async () => {
    const items = seedTwo();
    const { toasts, unsub } = captureToasts();
    try {
      const { container } = render(<ProfilePlannerTab />);
      fireEvent.click(container.querySelector('[data-planner="export-json"]') as HTMLElement);
      await waitFor(() => expect(share.calls).toHaveLength(1));
      const call = share.calls[0];
      expect(call.name).toBe(`planner-tasks-${today}.json`);
      expect(call.mime).toContain('application/json');
      const parsed = JSON.parse(call.text) as { version: number; exportedAt: string; items: CoachTask[] };
      expect(parsed.version).toBe(1);
      expect(Number.isNaN(Date.parse(parsed.exportedAt))).toBe(false);
      expect(parsed.items).toEqual(items);
      await waitFor(() =>
        expect(toasts.some((t) => t.type === 'success' && t.message.includes('экспортированы'))).toBe(true),
      );
    } finally {
      unsub();
    }
  });

  it('ошибка сохранения файла честно показывается тостом, а не «сохранено»', async () => {
    seedTwo();
    share.outcome = 'failed';
    const { toasts, unsub } = captureToasts();
    try {
      const { container } = render(<ProfilePlannerTab />);
      fireEvent.click(container.querySelector('[data-planner="export-json"]') as HTMLElement);
      await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
      expect(toasts.some((t) => t.type === 'success')).toBe(false);
    } finally {
      unsub();
    }
  });

  it('ICS: VEVENT, всё-время-дня и время, VALARM, экранирование и CRLF', async () => {
    seedTwo();
    const { container } = render(<ProfilePlannerTab />);
    fireEvent.click(container.querySelector('[data-planner="export-ics"]') as HTMLElement);
    await waitFor(() => expect(share.calls).toHaveLength(1));
    const call = share.calls[0];
    expect(call.name).toBe(`planner-tasks-${today}.ics`);
    expect(call.mime).toContain('text/calendar');
    const raw = call.text;
    // RFC 5545: строки разделяются CRLF, BOM/одиноких LF нет.
    expect(raw.endsWith('\r\n')).toBe(true);
    expect(raw.replace(/\r\n/g, '')).not.toContain('\n');
    const text = icsUnfold(raw);
    expect(text).toContain('BEGIN:VCALENDAR');
    expect(text).toContain('VERSION:2.0');
    expect(text).toContain('END:VCALENDAR');
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(text.match(/BEGIN:VALARM/g)).toHaveLength(1);
    // Задача a — со временем 18:30 и напоминанием 09:30.
    expect(text).toContain(`UID:planner-a@bodybuildhealth`);
    expect(text).toContain(`DTSTART:${today.replace(/-/g, '')}T183000`);
    expect(text).toContain('DURATION:PT30M');
    expect(text).toContain('SUMMARY:Присед\\, "тяжёлый"\\; тест');
    expect(text).toContain('строка1\\nстрока2');
    expect(text).toContain('Теги: #зал #сила');
    expect(text).toContain('Повтор: Каждый день');
    expect(text).toMatch(/TRIGGER;VALUE=DATE-TIME:\d{8}T\d{6}Z/);
    expect(text).toContain('ACTION:DISPLAY');
    expect(text).toContain('Статус: выполнено');
    // Задача b — всё-время-дня: DATE + следующий день как эксклюзивный DTEND.
    expect(text).toContain('UID:planner-b@bodybuildhealth');
    expect(text).toContain('DTSTART;VALUE=DATE:20261218');
    expect(text).toContain('DTEND;VALUE=DATE:20261219');
    // В ICS задачи с напоминанием — одна VALARM; без напоминания — нет.
    expect(text).toContain('Напоминание: 09:30');
  });

  it('buildPlannerIcs без задач отдаёт валидный пустой календарь', () => {
    const ics = buildPlannerIcs(emptyCoachPlanner(), new Date('2026-12-17T10:00:00Z'));
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('END:VCALENDAR\r\n');
    expect(ics).not.toContain('BEGIN:VEVENT');
    expect(buildPlannerExportJson(emptyCoachPlanner(), new Date('2026-12-17T10:00:00Z'))).toContain(
      '"exportedAt": "2026-12-17T10:00:00.000Z"',
    );
  });

  it('ICS: RRULE для daily/weekly/monthly, у неповторяющейся задачи RRULE нет', () => {
    let s = emptyCoachPlanner();
    s = addCoachTask(
      s,
      { title: 'Ежедневно', date: '2026-12-17', repeat: 'daily' },
      { id: 'd', now: '2026-12-01T10:00:00.000Z' },
    ).store;
    s = addCoachTask(
      s,
      { title: 'Еженедельно', date: '2026-12-17', repeat: 'weekly' },
      { id: 'w', now: '2026-12-01T10:00:00.000Z' },
    ).store;
    s = addCoachTask(
      s,
      { title: 'Ежемесячно', date: '2026-12-17', repeat: 'monthly' },
      { id: 'm', now: '2026-12-01T10:00:00.000Z' },
    ).store;
    s = addCoachTask(s, { title: 'Один раз', date: '2026-12-17' }, { id: 'n', now: '2026-12-01T10:00:00.000Z' }).store;
    const text = icsUnfold(buildPlannerIcs(s, new Date('2026-12-17T10:00:00Z')));
    const blocks = text
      .split('BEGIN:VEVENT')
      .slice(1)
      .map((b) => b.split('END:VEVENT')[0]);
    const blockOf = (uid: string): string => blocks.find((b) => b.includes(`UID:${uid}`)) ?? '';
    expect(blockOf('planner-d@bodybuildhealth')).toContain('RRULE:FREQ=DAILY');
    expect(blockOf('planner-w@bodybuildhealth')).toContain('RRULE:FREQ=WEEKLY');
    expect(blockOf('planner-m@bodybuildhealth')).toContain('RRULE:FREQ=MONTHLY');
    expect(blockOf('planner-n@bodybuildhealth')).not.toContain('RRULE:');
    expect(text.match(/RRULE:/g)).toHaveLength(3);
  });

  it('ICS: остальные повторы — eod/biweekly/yearly/weekdays/custom и текст повтора в DESCRIPTION', () => {
    let s = emptyCoachPlanner();
    const add = (id: string, extra: Parameters<typeof addCoachTask>[1]): void => {
      s = addCoachTask(s, extra, { id, now: '2026-12-01T10:00:00.000Z' }).store;
    };
    add('eod', { title: 'Через день', date: '2026-12-17', repeat: 'eod' });
    add('bi', { title: 'Раз в 2 недели', date: '2026-12-17', repeat: 'biweekly' });
    add('year', { title: 'Каждый год', date: '2026-12-17', repeat: 'yearly' });
    add('wd', { title: 'Пн и Ср', date: '2026-12-17', repeat: 'weekdays', repeatDays: [0, 2] });
    add('cust', { title: 'Каждые 10 дней', date: '2026-12-17', repeat: 'custom', repeatInterval: 10 });
    const text = icsUnfold(buildPlannerIcs(s, new Date('2026-12-17T10:00:00Z')));
    const blocks = text
      .split('BEGIN:VEVENT')
      .slice(1)
      .map((b) => b.split('END:VEVENT')[0]);
    const blockOf = (uid: string): string => blocks.find((b) => b.includes(`UID:${uid}`)) ?? '';
    expect(blockOf('planner-eod@bodybuildhealth')).toContain('RRULE:FREQ=DAILY;INTERVAL=2');
    expect(blockOf('planner-bi@bodybuildhealth')).toContain('RRULE:FREQ=WEEKLY;INTERVAL=2');
    expect(blockOf('planner-year@bodybuildhealth')).toContain('RRULE:FREQ=YEARLY');
    expect(blockOf('planner-wd@bodybuildhealth')).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,WE');
    expect(blockOf('planner-cust@bodybuildhealth')).toContain('RRULE:FREQ=DAILY;INTERVAL=10');
    expect(blockOf('planner-cust@bodybuildhealth')).toContain('Повтор: Каждые 10 дн.');
  });

  it('ICS: UID стабилен между экспортами и не зависит от времени выгрузки', () => {
    const s = addCoachTask(
      emptyCoachPlanner(),
      { title: 'Стабильная', date: '2026-12-17' },
      { id: 'stable-id', now: '2026-12-01T10:00:00.000Z' },
    ).store;
    const uidsAt = (now: string): string[] =>
      icsUnfold(buildPlannerIcs(s, new Date(now)))
        .split('\r\n')
        .filter((line) => line.startsWith('UID:'))
        .map((line) => line.slice(4));
    const first = uidsAt('2026-12-17T10:00:00Z');
    const second = uidsAt('2027-01-01T23:59:59Z');
    expect(first).toEqual(['planner-stable-id@bodybuildhealth']);
    expect(second).toEqual(first);
  });
});

describe('импорт задач', () => {
  it('два шага: файл → подтверждение → слияние; до подтверждения ничего не пишется', async () => {
    const items = seedTwo();
    const exported = buildPlannerExportJson(readCoachPlanner(localStorage));
    localStorage.clear();
    cleanup();

    const { container } = render(<ProfilePlannerTab />);
    importFile(container, exported);
    await waitFor(() => expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull());
    // Шаг 1 ничего не записал.
    expect(readCoachPlanner(localStorage).items).toHaveLength(0);
    expect(container.querySelector('[data-planner="import-counts"]')?.textContent).toContain('Будет добавлено: 2');

    const { toasts, unsub } = captureToasts();
    try {
      fireEvent.click(container.querySelector('[data-planner="import-confirm"]') as HTMLElement);
      const saved = readCoachPlanner(localStorage).items;
      expect(saved).toEqual(items);
      expect(notify.queue).toHaveBeenCalled();
      expect(container.querySelector('[data-planner="import-preview"]')).toBeNull();
      expect(toasts.some((t) => t.type === 'success' && t.message.includes('Добавлено задач: 2'))).toBe(true);
    } finally {
      unsub();
    }
  });

  it('коллизия id: дубликат пропускается, изменённая задача получает новый id, новая добавляется', async () => {
    const base = seedTwo();
    const originalA = base.find((t) => t.id === 'a')!;
    const originalB = base.find((t) => t.id === 'b')!;
    const payload = {
      version: 1,
      exportedAt: '2026-12-17T00:00:00.000Z',
      items: [
        originalA, // тот же id и содержимое — дубликат
        { ...originalB, title: 'Сдать ферритин (новая версия)', done: false }, // id тот же, содержимое другое
        {
          id: 'c',
          title: 'Совсем новая',
          date: '2026-12-20',
          time: null,
          athleteId: null,
          done: false,
          note: '',
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
    };
    const { container } = render(<ProfilePlannerTab />);
    importFile(container, JSON.stringify(payload));
    await waitFor(() => expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull());
    const counts = container.querySelector('[data-planner="import-counts"]')?.textContent ?? '';
    expect(counts).toContain('Будет добавлено: 2');
    expect(counts).toContain('с новыми id: 1');
    expect(counts).toContain('уже были: 1');

    const { toasts, unsub } = captureToasts();
    try {
      fireEvent.click(container.querySelector('[data-planner="import-confirm"]') as HTMLElement);
      const items = readCoachPlanner(localStorage).items;
      expect(items.map((t) => t.id).sort()).toEqual(['a', 'b', 'b_imp', 'c'].sort());
      // Существующие задачи не заменены.
      expect(items.find((t) => t.id === 'b')?.title).toBe('Сдать ферритин');
      expect(items.find((t) => t.id === 'b_imp')?.title).toBe('Сдать ферритин (новая версия)');
      expect(items.find((t) => t.id === 'b_imp')?.done).toBe(false);
      expect(toasts.some((t) => t.type === 'success')).toBe(true);
    } finally {
      unsub();
    }

    // Повторный импорт того же файла ничего не добавляет (идемпотентность).
    const before = localStorage.getItem(COACH_PLANNER_KEY);
    importFile(container, JSON.stringify(payload));
    await waitFor(() => expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull());
    expect(container.querySelector('[data-planner="import-counts"]')?.textContent).toContain('Будет добавлено: 0');
    const confirm = container.querySelector('[data-planner="import-confirm"]') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect(localStorage.getItem(COACH_PLANNER_KEY)).toBe(before);
  });

  it('дубликат с другим id пропускается: та же задача из файла не плодит копию', async () => {
    seedTwo();
    const exported = buildPlannerExportJson(readCoachPlanner(localStorage));
    const parsed = JSON.parse(exported) as { version: number; exportedAt: string; items: CoachTask[] };
    parsed.items = parsed.items.map((t) => ({ ...t, id: `${t.id}_renamed` }));
    const { container } = render(<ProfilePlannerTab />);
    importFile(container, JSON.stringify(parsed));
    await waitFor(() => expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull());
    const counts = container.querySelector('[data-planner="import-counts"]')?.textContent ?? '';
    expect(counts).toContain('Будет добавлено: 0');
    expect(counts).toContain('уже были: 2');
    const confirm = container.querySelector('[data-planner="import-confirm"]') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect(readCoachPlanner(localStorage).items.map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('«Отмена» на шаге подтверждения ничего не пишет', async () => {
    seedTwo();
    const exported = buildPlannerExportJson(readCoachPlanner(localStorage));
    localStorage.clear();
    cleanup();
    const { container } = render(<ProfilePlannerTab />);
    importFile(container, exported);
    await waitFor(() => expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-planner="import-cancel"]') as HTMLElement);
    expect(container.querySelector('[data-planner="import-preview"]')).toBeNull();
    expect(readCoachPlanner(localStorage).items).toHaveLength(0);
  });

  it('чужие и битые файлы отклоняются тостом, состояние не меняется', async () => {
    const { container } = render(<ProfilePlannerTab />);
    const { toasts, unsub } = captureToasts();
    try {
      for (const [content, expected] of [
        ['не json', 'JSON'], // «Это не JSON-файл…»
        [JSON.stringify({ version: 2, items: [] }), 'версия'],
        [JSON.stringify({ version: 1, items: 'нет' }), 'списка задач'],
        [JSON.stringify({ version: 1, items: [] }), 'нет задач'],
        [JSON.stringify({ version: 1, items: [{ id: '', title: '', date: 'x' }] }), 'корректных задач'],
      ] as const) {
        const before = toasts.length;
        importFile(container, content);
        await waitFor(() => expect(toasts.length).toBeGreaterThan(before));
        const last = toasts[toasts.length - 1];
        expect(last.type).toBe('error');
        expect(last.message).toContain(expected);
        expect(container.querySelector('[data-planner="import-preview"]')).toBeNull();
      }
      expect(readCoachPlanner(localStorage).items).toHaveLength(0);
    } finally {
      unsub();
    }
  });

  it('отказ записи (квота) честно показывается и не меняет хранилище', async () => {
    const real = window.localStorage;
    const fake = {
      getItem: (key: string) => real.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === COACH_PLANNER_KEY) throw new Error('QuotaExceededError');
        real.setItem(key, value);
      },
      removeItem: (key: string) => real.removeItem(key),
      clear: () => real.clear(),
      key: (i: number) => real.key(i),
      get length() {
        return real.length;
      },
    } as unknown as Storage;
    const payload = buildPlannerExportJson(
      addCoachTask(emptyCoachPlanner(), { title: 'Из файла', date: today }, { id: 'imp', now: '2026-12-01T10:00:00Z' })
        .store,
    );
    const spy = vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(fake);
    const { toasts, unsub } = captureToasts();
    try {
      const { container } = render(<ProfilePlannerTab />);
      importFile(container, payload);
      await waitFor(() => expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull());
      fireEvent.click(container.querySelector('[data-planner="import-confirm"]') as HTMLElement);
      expect(container.querySelector('[data-planner="error"]')?.textContent).toContain('не сохранено');
      expect(toasts.some((t) => t.type === 'error' && t.message.includes('не сохранено'))).toBe(true);
      expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull();
    } finally {
      unsub();
      spy.mockRestore();
    }
  });

  it('повреждённое значение сохраняется в резервную копию перед импортом', async () => {
    const corrupt = '{ это не json';
    localStorage.setItem(COACH_PLANNER_KEY, corrupt);
    const payload = buildPlannerExportJson(
      addCoachTask(emptyCoachPlanner(), { title: 'После повреждения', date: today }, { id: 'imp' }).store,
    );
    const { container } = render(<ProfilePlannerTab />);
    importFile(container, payload);
    await waitFor(() => expect(container.querySelector('[data-planner="import-preview"]')).not.toBeNull());
    fireEvent.click(container.querySelector('[data-planner="import-confirm"]') as HTMLElement);
    expect(localStorage.getItem(COACH_PLANNER_DAMAGED_KEY)).toBe(corrupt);
    expect(readCoachPlanner(localStorage).items[0]).toMatchObject({ id: 'imp', title: 'После повреждения' });
  });
});

describe('чистые helpers planner-export', () => {
  it('parsePlannerImport нормализует и считает пропущенные строки', () => {
    const res = parsePlannerImport(
      JSON.stringify({
        version: 1,
        items: [
          { id: 'ok', title: 'Задача', date: '2026-12-17' },
          { id: '', title: 'Битая', date: '2026-12-17' },
        ],
      }),
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.items).toHaveLength(1);
      expect(res.skipped).toBe(1);
    }
  });

  it('mergePlannerImport соблюдает лимит и не мутирует входные задачи', () => {
    const current = addCoachTask(emptyCoachPlanner(), { title: 'Текущая', date: '2026-12-17' }, { id: 'x' }).store;
    const incoming = addCoachTask(emptyCoachPlanner(), { title: 'Входящая', date: '2026-12-18' }, { id: 'y' }).store
      .items;
    const res = mergePlannerImport(current, incoming);
    expect(res.store.items.map((t) => t.id)).toEqual(['x', 'y']);
    expect(res.added).toBe(1);
    expect(res.duplicates).toBe(0);
    expect(current.items).toHaveLength(1);
  });

  it('mergePlannerImport пропускает ту же задачу с другим id (дубликат по содержимому)', () => {
    const input = {
      title: 'Присед',
      date: '2026-12-17',
      time: '18:30',
      tags: ['зал'],
      priority: 'high' as const,
      list: 'training' as const,
      note: 'тяжёлый',
      reminder: '09:30',
      athleteId: 'a1',
    };
    const current = addCoachTask(emptyCoachPlanner(), input, { id: 'x', now: '2026-12-01T10:00:00.000Z' }).store;
    const renamedId = addCoachTask(emptyCoachPlanner(), input, {
      id: 'other-id',
      now: '2027-01-05T12:00:00.000Z',
    }).store.items;
    const res = mergePlannerImport(current, renamedId);
    expect(res.added).toBe(0);
    expect(res.duplicates).toBe(1);
    expect(res.renamed).toBe(0);
    expect(res.store.items.map((t) => t.id)).toEqual(['x']);
  });

  it('mergePlannerImport: тот же id с другим содержимым получает новый id, существующая не меняется', () => {
    const current = addCoachTask(emptyCoachPlanner(), { title: 'Старая', date: '2026-12-17' }, { id: 'x' }).store;
    const incoming = addCoachTask(emptyCoachPlanner(), { title: 'Новая', date: '2026-12-17' }, { id: 'x' }).store.items;
    const res = mergePlannerImport(current, incoming);
    expect(res.added).toBe(1);
    expect(res.renamed).toBe(1);
    expect(res.duplicates).toBe(0);
    expect(res.store.items.map((t) => t.id).sort()).toEqual(['x', 'x_imp']);
    expect(res.store.items.find((t) => t.id === 'x')?.title).toBe('Старая');
    expect(res.store.items.find((t) => t.id === 'x_imp')?.title).toBe('Новая');
  });

  it('mergePlannerImport: дубликаты по содержимому внутри самого файла тоже пропускаются', () => {
    const current = emptyCoachPlanner();
    const incoming = [
      ...addCoachTask(emptyCoachPlanner(), { title: 'Одна', date: '2026-12-17' }, { id: 'a1' }).store.items,
      ...addCoachTask(emptyCoachPlanner(), { title: 'Одна', date: '2026-12-17' }, { id: 'a2' }).store.items,
    ];
    const res = mergePlannerImport(current, incoming);
    expect(res.added).toBe(1);
    expect(res.duplicates).toBe(1);
    expect(res.store.items.map((t) => t.id)).toEqual(['a1']);
  });

  it('mergePlannerImport: выполнена та же задача или нет — это не новое содержимое', () => {
    const current = completeCoachTask(
      addCoachTask(emptyCoachPlanner(), { title: 'Витамин D', date: '2026-12-17' }, { id: 'v1' }).store,
      'v1',
    );
    const incoming = addCoachTask(emptyCoachPlanner(), { title: 'Витамин D', date: '2026-12-17' }, { id: 'v2' }).store
      .items;
    const res = mergePlannerImport(current, incoming);
    expect(res.added).toBe(0);
    expect(res.duplicates).toBe(1);
    expect(res.store.items).toHaveLength(1);
  });
});
