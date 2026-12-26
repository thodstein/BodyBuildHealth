import { describe, expect, it } from 'vitest';
import {
  ARM_VARIANTS_LEGACY_KEY,
  ARM_VARIANTS_V2_KEY,
  readArmVariantStore,
  syncArmVariantStores,
  writeArmVariantStore,
} from '../arm-variants';
import type { ArmPlan } from '../arm-types';

function memStore(initial: Record<string, string> = {}, failOn?: { key: string; times?: number }) {
  const map = new Map(Object.entries(initial));
  let fails = failOn?.times ?? 1;
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      if (failOn && k === failOn.key && fails > 0) {
        fails--;
        throw new Error('quota');
      }
      map.set(k, v);
    },
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  } as unknown as Storage & { map: Map<string, string> };
}

const plan = (sets = 3, week = 1) =>
  ({
    pattern: { id: 'p', name: 'P', schedule: [] },
    weeks: [
      {
        week,
        phase: 'accumulation',
        sessions: [{ day: 1, sessionTag: 'TableHeavy', character: 'тяжёлая', exercises: [{ name: 'X', sets }] }],
      },
    ],
    rotationMuscleVolume: {},
    rationale: [],
  }) as unknown as ArmPlan;

describe('arm-variants — единое хранилище v2↔legacy', () => {
  it('читает legacy-варианты, добирает sets из плана и не теряет данные', () => {
    const s = memStore({
      [ARM_VARIANTS_LEGACY_KEY]: JSON.stringify([
        { id: 'l1', name: 'Старый', dateIso: '2026-12-01', plan: plan(5) },
        null,
        { id: 'broken' },
      ]),
    });
    const list = readArmVariantStore(s);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'l1', name: 'Старый', savedAtIso: '2026-12-01', sets: 5, week: 1 });
    expect(list[0].plan).toBeTruthy();
  });

  it('пишет канон v2 и зеркало legacy, читает оба и дедуплицирует по id (v2 приоритет)', () => {
    const s = memStore({
      [ARM_VARIANTS_LEGACY_KEY]: JSON.stringify([{ id: 'same', name: 'Legacy', dateIso: '2026-12-01', plan: plan(3) }]),
    });
    const merged = readArmVariantStore(s);
    expect(merged).toHaveLength(1);
    const ok = writeArmVariantStore(
      [...merged, { id: 'v2', name: 'Новый', sets: 7, week: 2, savedAtIso: '2026-12-02', plan: plan(7, 2) }],
      s,
    );
    expect(ok).toBe(true);
    const v2 = JSON.parse(s.map.get(ARM_VARIANTS_V2_KEY)!);
    const legacy = JSON.parse(s.map.get(ARM_VARIANTS_LEGACY_KEY)!);
    expect(v2.map((x: any) => x.id)).toEqual(['same', 'v2']);
    expect(legacy.map((x: any) => x.id)).toEqual(['same', 'v2']);
    expect(legacy[1]).toMatchObject({ id: 'v2', name: 'Новый', dateIso: '2026-12-02' });
    expect(readArmVariantStore(s).map((x) => x.id)).toEqual(['same', 'v2']);
  });

  it('откатывает обе записи при частичном сбое Storage (quota)', () => {
    const s = memStore({}, { key: ARM_VARIANTS_LEGACY_KEY });
    const ok = writeArmVariantStore([{ id: 'a', name: 'A', sets: 3, week: 1, plan: plan(3) } as any], s);
    expect(ok).toBe(false);
    expect(s.map.has(ARM_VARIANTS_V2_KEY)).toBe(false);
    expect(s.map.has(ARM_VARIANTS_LEGACY_KEY)).toBe(false);
  });

  it('кап 10 хранит новые варианты и синхронизирует legacy→v2', () => {
    const s = memStore({
      [ARM_VARIANTS_LEGACY_KEY]: JSON.stringify(
        Array.from({ length: 12 }, (_, i) => ({
          id: `id${i}`,
          name: `N${i}`,
          dateIso: '2026-12-01',
          plan: plan(i + 1),
        })),
      ),
    });
    const res = syncArmVariantStores(s);
    expect(res.ok).toBe(true);
    const v2 = JSON.parse(s.map.get(ARM_VARIANTS_V2_KEY)!);
    expect(v2).toHaveLength(10);
    expect(v2[0].id).toBe('id2');
    expect(v2[9].id).toBe('id11');
  });
});
