import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  HEALTH_STACK_KEY,
  HEALTH_STACK_LOG_KEY,
  STACK_SLOT_LABELS,
  STACK_TIMINGS,
  addStackItem,
  readHealthStack,
  readStackLog,
  removeStackItem,
  saveHealthStack,
  scheduleStackView,
  stackAdherence,
  stackMonthlyCost,
  stackSupplyStatus,
  takeStackItem,
  unmarkStackItem,
  updateStackItem,
  type HealthStackItem,
} from '../supp-stack-view';

function item(patch: Partial<HealthStackItem> & { id: string; name: string }): HealthStackItem {
  return {
    substanceId: patch.id,
    doseText: '',
    timing: ['day'],
    dosesPerDay: 1,
    daysLeft: null,
    dosesLeft: null,
    pricePerPack: null,
    pillsPerPack: null,
    ...patch,
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('supp-stack-view: чтение и валидация хранилища', () => {
  it('пустое хранилище / битый JSON → пустой стек', () => {
    expect(readHealthStack()).toEqual({ items: [] });
    localStorage.setItem(HEALTH_STACK_KEY, '{broken');
    expect(readHealthStack()).toEqual({ items: [] });
    localStorage.setItem(HEALTH_STACK_KEY, JSON.stringify({ items: 'nope' }));
    expect(readHealthStack()).toEqual({ items: [] });
  });

  it('валидирует записи: оставляет валидные, чистит время, числа и id', () => {
    localStorage.setItem(
      HEALTH_STACK_KEY,
      JSON.stringify({
        items: [
          {
            id: ' a ',
            name: ' Магний ',
            substanceId: ' magnesium ',
            doseText: ' 400 мг ',
            timing: ['morning', 'bogus', 'morning'],
            daysLeft: '5',
            dosesPerDay: 2,
            pricePerPack: 900,
            pillsPerPack: 30,
            withFood: true,
            startedAt: '2026-01-05',
            form: 'цитрат',
          },
          { name: 'без id' },
          { id: 'b' },
          { id: 'a', name: 'дубль id' },
          { id: 'c', name: 'Цинк', timing: [] },
        ],
      }),
    );
    const stack = readHealthStack();
    expect(stack.items.map((i) => i.id)).toEqual(['a', 'c']);
    const a = stack.items[0];
    expect(a.name).toBe('Магний');
    expect(a.substanceId).toBe('magnesium');
    expect(a.doseText).toBe('400 мг');
    expect(a.timing).toEqual(['morning']);
    expect(a.daysLeft).toBe(5);
    expect(a.dosesPerDay).toBe(2);
    expect(a.pricePerPack).toBe(900);
    expect(a.pillsPerPack).toBe(30);
    expect(a.withFood).toBe(true);
    expect(a.startedAt).toBe('2026-01-05');
    expect(a.form).toBe('цитрат');
    const c = stack.items[1];
    expect(c.timing).toEqual(['day']);
    expect(c.substanceId).toBe('c');
    expect(c.daysLeft).toBeNull();
  });

  it('принимает legacy-массив записей и не даёт сохранить пустой name', () => {
    localStorage.setItem(HEALTH_STACK_KEY, JSON.stringify([{ id: 'x', name: 'Цинк' }]));
    expect(readHealthStack().items.map((i) => i.id)).toEqual(['x']);
    localStorage.removeItem(HEALTH_STACK_KEY);
    const before = addStackItem({ name: '   ' });
    expect(before.items).toEqual([]);
    expect(localStorage.getItem(HEALTH_STACK_KEY)).toBeNull();
  });
});

describe('supp-stack-view: add / update / remove / save', () => {
  it('добавляет, обновляет и удаляет позиции, сохраняя в he_health_stack_v1', () => {
    const s1 = addStackItem({
      id: 'it-1',
      substanceId: 'magnesium',
      name: 'Магний',
      doseText: '400 мг',
      timing: ['evening'],
      daysLeft: 5,
    });
    expect(s1.items).toHaveLength(1);
    expect(s1.items[0]).toMatchObject({
      id: 'it-1',
      substanceId: 'magnesium',
      name: 'Магний',
      timing: ['evening'],
      daysLeft: 5,
    });
    const stored = JSON.parse(localStorage.getItem(HEALTH_STACK_KEY) || '{}') as { items: HealthStackItem[] };
    expect(stored.items[0].id).toBe('it-1');

    const s2 = addStackItem({ id: 'it-2', name: 'Цинк', timing: ['morning'], dosesLeft: 6, dosesPerDay: 2 });
    expect(s2.items.map((i) => i.id)).toEqual(['it-1', 'it-2']);
    expect(s2.items[1].dosesLeft).toBe(6);
    expect(s2.items[1].daysLeft).toBeNull();

    const s3 = updateStackItem('it-1', { daysLeft: 12, withFood: true });
    expect(s3.items[0].daysLeft).toBe(12);
    expect(s3.items[0].withFood).toBe(true);
    expect(updateStackItem('nope', { daysLeft: 1 }).items).toEqual(s3.items);

    const s4 = removeStackItem('it-2');
    expect(s4.items.map((i) => i.id)).toEqual(['it-1']);
    expect(removeStackItem('nope').items).toEqual(s4.items);
  });

  it('генерирует уникальный id, если не передан; saveHealthStack чистит и возвращает true', () => {
    const s1 = addStackItem({ name: 'Омега-3', timing: ['morning'] });
    const s2 = addStackItem({ name: 'Витамин D3', timing: ['morning'] });
    expect(s1.items[0].id).toBeTruthy();
    expect(s2.items[1].id).toBeTruthy();
    expect(s2.items[0].id).not.toBe(s2.items[1].id);
    expect(s1.items[0].substanceId).toBe('омега-3');

    expect(saveHealthStack({ items: [item({ id: 'x', name: 'Цинк', timing: ['bogus' as never] })] })).toBe(true);
    const saved = readHealthStack();
    expect(saved.items[0].timing).toEqual(['day']);
  });
});

describe('supp-stack-view: расписание по слотам', () => {
  it('7 слотов в порядке утро → день → вечер → ночь → натощак → до/после тренировки', () => {
    const slots = scheduleStackView([]);
    expect(slots.map((s) => s.id)).toEqual([...STACK_TIMINGS]);
    expect(slots.slice(0, 5).map((s) => s.label)).toEqual(['Утро', 'День', 'Вечер', 'Ночь', 'Натощак']);
    expect(slots.every((s) => s.items.length === 0)).toBe(true);
  });

  it('раскладывает позицию во все её слоты и переносит форму/еду', () => {
    const slots = scheduleStackView([
      item({
        id: 'a',
        name: 'Магний',
        doseText: '400 мг',
        timing: ['morning', 'evening'],
        withFood: true,
        form: 'глицинат',
      }),
      item({ id: 'b', name: 'Креатин', timing: ['day'], doseText: '5 г' }),
      item({ id: 'c', name: 'Кофеин', timing: ['pre_workout'] }),
    ]);
    const byId = new Map(slots.map((s) => [s.id, s]));
    expect(byId.get('morning')!.items.map((i) => i.id)).toEqual(['a']);
    expect(byId.get('day')!.items.map((i) => i.id)).toEqual(['b']);
    expect(byId.get('evening')!.items.map((i) => i.id)).toEqual(['a']);
    expect(byId.get('pre_workout')!.items.map((i) => i.id)).toEqual(['c']);
    expect(byId.get('night')!.items).toEqual([]);
    const a = byId.get('morning')!.items[0];
    expect(a.withFood).toBe(true);
    expect(a.form).toBe('глицинат');
    expect(STACK_SLOT_LABELS.pre_workout).toBe('До тренировки');
  });
});

describe('supp-stack-view: запас и стоимость', () => {
  it('статусы запаса: ok / ending (≤7) / overdue (0 и меньше) / unknown', () => {
    const rows = stackSupplyStatus([
      item({ id: 'ok', name: 'OK', daysLeft: 10 }),
      item({ id: 'end', name: 'END', daysLeft: 7 }),
      item({ id: 'zero', name: 'ZERO', daysLeft: 0 }),
      item({ id: 'neg', name: 'NEG', daysLeft: -3 }),
      item({ id: 'unk', name: 'UNK', daysLeft: null, dosesLeft: null }),
      item({ id: 'derived', name: 'DER', daysLeft: null, dosesLeft: 20, dosesPerDay: 4 }),
      item({ id: 'derivedZero', name: 'DZ', daysLeft: null, dosesLeft: 0, dosesPerDay: 2 }),
      item({ id: 'derivedOk', name: 'DO', daysLeft: null, dosesLeft: 40, dosesPerDay: 4 }),
      item({ id: 'noPerDay', name: 'NPD', daysLeft: null, dosesLeft: 5, dosesPerDay: 0 }),
    ]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get('ok')).toMatchObject({ daysLeft: 10, status: 'ok' });
    expect(byId.get('end')).toMatchObject({ daysLeft: 7, status: 'ending' });
    expect(byId.get('zero')).toMatchObject({ daysLeft: 0, status: 'overdue' });
    expect(byId.get('neg')).toMatchObject({ daysLeft: -3, status: 'overdue' });
    expect(byId.get('unk')).toMatchObject({ daysLeft: null, status: 'unknown' });
    expect(byId.get('derived')).toMatchObject({ daysLeft: 5, status: 'ending' });
    expect(byId.get('derivedZero')).toMatchObject({ daysLeft: 0, status: 'overdue' });
    expect(byId.get('derivedOk')).toMatchObject({ daysLeft: 10, status: 'ok' });
    expect(byId.get('noPerDay')).toMatchObject({ daysLeft: 5, status: 'ending' });
  });

  it('месячная стоимость: цена ÷ таблеток × приёмов/день × 30; null без цен', () => {
    expect(stackMonthlyCost([])).toBeNull();
    expect(stackMonthlyCost([item({ id: 'a', name: 'A' })])).toBeNull();
    expect(stackMonthlyCost([item({ id: 'zero', name: 'Z', pricePerPack: 0, pillsPerPack: 30 })])).toBeNull();
    expect(stackMonthlyCost([item({ id: 'a', name: 'A', pricePerPack: 1000, pillsPerPack: 60, dosesPerDay: 2 })])).toBe(
      1000,
    );
    expect(stackMonthlyCost([item({ id: 'a', name: 'A', pricePerPack: 900, pillsPerPack: 30, dosesPerDay: 1 })])).toBe(
      900,
    );
    const mixed = stackMonthlyCost([
      item({ id: 'a', name: 'A', pricePerPack: 600, pillsPerPack: 30, dosesPerDay: 1 }), // 600
      item({ id: 'b', name: 'B', pricePerPack: 500, pillsPerPack: 50, dosesPerDay: 2 }), // 600
      item({ id: 'c', name: 'C' }),
    ]);
    expect(mixed).toBe(1200);
  });
});

describe('supp-stack-view: приверженность и отметки приёма', () => {
  it('take/unmark пишут he_health_stack_log_v1 и чистят пустой день', () => {
    const l1 = takeStackItem('a', '2026-01-10');
    expect(l1).toEqual({ '2026-01-10': { a: true } });
    expect(JSON.parse(localStorage.getItem(HEALTH_STACK_LOG_KEY) || '{}')).toEqual(l1);

    const l2 = takeStackItem('b', '2026-01-10');
    expect(l2['2026-01-10']).toEqual({ a: true, b: true });

    const l3 = unmarkStackItem('a', '2026-01-10');
    expect(l3['2026-01-10']).toEqual({ b: true });
    const l4 = unmarkStackItem('b', '2026-01-10');
    expect(l4).toEqual({});

    expect(takeStackItem('', '2026-01-10')).toEqual({});
    expect(takeStackItem('x', 'not-a-date')).toEqual({});
    localStorage.setItem(HEALTH_STACK_LOG_KEY, '{bad');
    expect(readStackLog()).toEqual({});
  });

  it('7-дневное окно: учитывает startedAt и отметки только внутри окна', () => {
    const now = new Date(2026, 0, 10, 12, 0, 0);
    const items = [item({ id: 'a', name: 'Магний' }), item({ id: 'b', name: 'Цинк', startedAt: '2026-01-08' })];
    const logs = {
      '2026-01-03': { a: true }, // вне окна
      '2026-01-04': { a: true },
      '2026-01-08': { b: true },
      '2026-01-10': { a: true, b: true, ghost: true },
    };
    const adh = stackAdherence(items, logs, now);
    expect(adh.windowStart).toBe('2026-01-04');
    expect(adh.windowEnd).toBe('2026-01-10');
    expect(adh.days).toBe(7);
    expect(adh.expected).toBe(10); // a: 7 + b: 3 (8, 9, 10)
    expect(adh.taken).toBe(4);
    expect(adh.pct).toBe(40);
    const byId = new Map(adh.perItem.map((r) => [r.id, r]));
    expect(byId.get('a')).toMatchObject({ takenDays: 2, expectedDays: 7, pct: 29 });
    expect(byId.get('b')).toMatchObject({ takenDays: 2, expectedDays: 3, pct: 67 });
  });

  it('пустой стек / будущий старт / битые logs → pct null без деления на ноль', () => {
    const now = new Date(2026, 0, 10, 12, 0, 0);
    expect(stackAdherence([], {}, now).pct).toBeNull();
    expect(stackAdherence([], null, now).expected).toBe(0);
    const future = stackAdherence([item({ id: 'f', name: 'F', startedAt: '2026-01-12' })], {}, now);
    expect(future.expected).toBe(0);
    expect(future.pct).toBeNull();
    expect(future.perItem[0]).toMatchObject({ expectedDays: 0, pct: null });
    expect(stackAdherence([item({ id: 'a', name: 'A' })], null, now).taken).toBe(0);
  });
});
