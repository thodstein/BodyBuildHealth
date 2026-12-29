import { describe, expect, it } from 'vitest';
import { referenceMg } from '../../mix-evidence-doses.engine';
import { buildSupplementTimeline, type TimelineSlotId } from '../supplement-timeline.engine';

const SLOT_IDS: TimelineSlotId[] = ['morning', 'pre', 'intra', 'post', 'evening', 'sleep'];

function slotOf(result: ReturnType<typeof buildSupplementTimeline>, id: TimelineSlotId) {
  return result.slots.find((s) => s.id === id)!;
}

function allItems(result: ReturnType<typeof buildSupplementTimeline>) {
  return result.slots.flatMap((s) => s.items);
}

describe('supplement-timeline: пустой вход', () => {
  it('6 слотов с пустыми items, totalCaffeine=0, warning=null, честная подсказка', () => {
    const r = buildSupplementTimeline({});
    expect(r.slots.map((s) => s.id)).toEqual(SLOT_IDS);
    expect(r.slots.every((s) => s.items.length === 0)).toBe(true);
    expect(r.totalCaffeineMg).toBe(0);
    expect(r.caffeineWarning).toBeNull();
    expect(r.notes[0]).toBe('Выберите добавки/микс — таймлайн появится');
    expect(r.notes.some((n) => n.includes('Не медицинская рекомендация'))).toBe(true);

    const onlyPresets = buildSupplementTimeline({ healthPresets: [{ id: 'sleep', name: 'Сон' }] });
    expect(allItems(onlyPresets)).toHaveLength(0);
    expect(onlyPresets.totalCaffeineMg).toBe(0);
  });
});

describe('supplement-timeline: раскладка по слотам и дозы движка', () => {
  const input = {
    selectedIds: [
      'creatine',
      'caffeine',
      'citrulline',
      'beta_alanine',
      'protein',
      'omega3',
      'magnesium',
      'melatonin',
      'zinc',
    ],
    weightKg: 80,
  };
  const r = buildSupplementTimeline(input);

  it('креатин/омега-3 — утро, кофеин/цитруллин/бета-аланин — до, белок — после, магний/мелатонин — сон', () => {
    expect(slotOf(r, 'morning').items.map((i) => i.id)).toEqual(['creatine', 'omega3']);
    expect(slotOf(r, 'pre').items.map((i) => i.id)).toEqual(['caffeine', 'citrulline', 'beta_alanine']);
    expect(slotOf(r, 'post').items.map((i) => i.id)).toEqual(['protein']);
    expect(slotOf(r, 'sleep').items.map((i) => i.id)).toEqual(['magnesium', 'melatonin']);
    expect(slotOf(r, 'evening').items.map((i) => i.id)).toEqual(['zinc']);
    expect(slotOf(r, 'intra').items).toEqual([]);
    for (const s of r.slots) expect(s.label.length).toBeGreaterThan(0);
  });

  it('дозы из EVIDENCE_DOSES/referenceMg, источники и заметки на месте', () => {
    const byId = new Map(allItems(r).map((i) => [i.id, i]));
    expect(byId.get('creatine')!.dose).toBe('5 г');
    expect(byId.get('creatine')!.source).toContain('mix-evidence-doses');
    expect(byId.get('caffeine')!.dose).toBe('240 мг');
    expect(byId.get('caffeine')!.caffeineMg).toBe(240);
    expect(byId.get('caffeine')!.note).toContain('3–6 мг/кг');
    expect(byId.get('protein')!.dose).toBe('32 г');
    expect(byId.get('protein')!.note).toContain('0.4 г/кг');
    expect(byId.get('magnesium')!.dose).toBe('400 мг');
    expect(byId.get('melatonin')!.dose).toBe('3 мг');
    expect(byId.get('citrulline')!.dose).toBe('6 г');
    expect(byId.get('beta_alanine')!.dose).toBe('4.8 г');
    expect(byId.get('omega3')!.dose).toBe('2 г');
    expect(byId.get('zinc')!.dose).toBe('25 мг');
    expect(byId.get('creatine')!.caffeineMg).toBeUndefined();
    for (const item of allItems(r)) {
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.note.length).toBeGreaterThan(0);
      expect(item.dose.length).toBeGreaterThan(0);
    }
  });

  it('суммарный кофеин = сумме caffeineMg; без перебора — без warning', () => {
    expect(r.totalCaffeineMg).toBe(referenceMg('caffeine', 80));
    expect(r.totalCaffeineMg).toBe(240);
    expect(r.caffeineWarning).toBeNull();
  });

  it('доза от веса: 60 кг → 180 мг кофеина; без веса — расчёт движка на 80 кг с пометкой', () => {
    const light = buildSupplementTimeline({ selectedIds: ['caffeine'], weightKg: 60 });
    expect(slotOf(light, 'pre').items[0].dose).toBe('180 мг');
    expect(light.totalCaffeineMg).toBe(180);

    const noWeight = buildSupplementTimeline({ selectedIds: ['caffeine'] });
    expect(noWeight.totalCaffeineMg).toBe(240);
    expect(slotOf(noWeight, 'pre').items[0].note).toContain('Вес не указан');
  });

  it('неизвестная добавка: доза «по инструкции», имя из healthPresets, без выдуманных чисел', () => {
    const r2 = buildSupplementTimeline({
      selectedIds: ['mystery_supp', 'vitamin_d'],
      healthPresets: [{ id: 'mystery_supp', name: 'Мистик' }],
    });
    const byId = new Map(allItems(r2).map((i) => [i.id, i]));
    expect(byId.get('mystery_supp')!.name).toBe('Мистик');
    expect(byId.get('mystery_supp')!.dose).toBe('по инструкции');
    expect(byId.get('mystery_supp')!.source).toBeUndefined();
    expect(byId.get('mystery_supp')!.note).toContain('Нет эталонной дозы');
    expect(byId.get('vitamin_d')!.name).toBe('Витамин D');
    expect(byId.get('vitamin_d')!.dose).toBe('по инструкции');
    // vitamin_d — с едой, содержащей жир (утро).
    expect(slotOf(r2, 'morning').items.map((i) => i.id)).toEqual(['mystery_supp', 'vitamin_d']);
  });

  it('upper-case id из каталога нормализуются (CAFFEINE, BETA_ALANINE)', () => {
    const r3 = buildSupplementTimeline({ selectedIds: ['CAFFEINE', 'BETA_ALANINE'], weightKg: 80 });
    expect(slotOf(r3, 'pre').items.map((i) => i.id)).toEqual(['CAFFEINE', 'BETA_ALANINE']);
    expect(r3.totalCaffeineMg).toBe(240);
  });
});

describe('supplement-timeline: кофеин и safety gates', () => {
  it('суммарный кофеин > 400 мг → warning с порогом движка', () => {
    const r = buildSupplementTimeline({
      selectedIds: ['caffeine'],
      weightKg: 100,
      sessionTime: '09:00',
      preWorkoutMix: [{ id: 'caffeine', caffeineMg: 420 }],
    });
    expect(r.totalCaffeineMg).toBe(420);
    expect(r.caffeineWarning).not.toBeNull();
    expect(r.caffeineWarning!).toContain('Суммарный кофеин > 400 мг/сут');
    expect(r.caffeineWarning!).toContain('кап 400 мг/сут');
    // Один и тот же id не дублируется: явный caffeineMg перекрывает расчёт по весу.
    expect(slotOf(r, 'pre').items).toHaveLength(1);
    expect(slotOf(r, 'pre').items[0].dose).toBe('420 мг');
  });

  it('вечерняя тренировка + кофеин → предупреждение из mix-safety-gates', () => {
    const morning = buildSupplementTimeline({
      selectedIds: ['caffeine'],
      weightKg: 80,
      sessionTime: '08:00',
    });
    expect(morning.caffeineWarning).toBeNull();

    const evening = buildSupplementTimeline({
      selectedIds: ['caffeine'],
      weightKg: 80,
      sessionTime: '20:00',
    });
    expect(evening.caffeineWarning).not.toBeNull();
    expect(evening.caffeineWarning!.toLowerCase()).toContain('сон');
    expect(evening.totalCaffeineMg).toBe(240);
  });

  it('кофеин выше 6 мг/кг, но ≤ 400 мг → weight-warning движка', () => {
    const r = buildSupplementTimeline({
      selectedIds: ['caffeine'],
      weightKg: 50,
      preWorkoutMix: [{ id: 'caffeine', caffeineMg: 350 }],
      sessionTime: '10:00',
    });
    expect(r.totalCaffeineMg).toBe(350);
    expect(r.caffeineWarning).not.toBeNull();
    expect(r.caffeineWarning!).toContain('6 мг/кг');
  });

  it('preWorkoutMix без id: синтетическая позиция в pre, caffeine суммируется', () => {
    const r = buildSupplementTimeline({
      preWorkoutMix: [{ caffeineMg: 200 }],
    });
    expect(r.totalCaffeineMg).toBe(200);
    expect(r.caffeineWarning).toBeNull();
    const pre = slotOf(r, 'pre').items;
    expect(pre).toHaveLength(1);
    expect(pre[0]).toMatchObject({ id: 'preworkout_caffeine', dose: '200 мг', caffeineMg: 200 });
  });

  it('прочие гейты движка попадают в notes (например, цинк 25 мг → медь)', () => {
    const r = buildSupplementTimeline({ selectedIds: ['zinc'] });
    // 25 мг ≥ порога 25 в mix-safety-gates → info-гейт про медь.
    expect(r.notes.some((n) => n.includes('Цинк 25 мг/сут') && n.includes('медь'))).toBe(true);
    expect(r.notes.some((n) => n.includes('Не медицинская рекомендация'))).toBe(true);
    expect(r.caffeineWarning).toBeNull();
  });
});

describe('supplement-timeline: детерминизм', () => {
  it('одинаковый вход → одинаковый результат, вход не мутируется', () => {
    const input = {
      selectedIds: ['creatine', 'caffeine', 'protein', 'magnesium'],
      weightKg: 82,
      sessionTime: '18:30',
      sleepTime: '23:00',
      preWorkoutMix: [{ id: 'caffeine', caffeineMg: 180 }, { caffeineMg: 60 }],
      healthPresets: [{ id: 'sleep', name: 'Сон' }],
    };
    const snapshot = JSON.stringify(input);
    const a = buildSupplementTimeline(input);
    const b = buildSupplementTimeline(input);
    expect(b).toEqual(a);
    expect(JSON.stringify(input)).toBe(snapshot);
    expect(a.totalCaffeineMg).toBe(240);
  });
});
