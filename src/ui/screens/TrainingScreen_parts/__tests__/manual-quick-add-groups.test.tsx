/**
 * manual-quick-add-groups.test.tsx — «Быстрое добавление» в ручном ББ-редакторе:
 * карточки групп мышц (GROUP_RU) → реальный пул каталога (все упражнения группы,
 * а не 6; гранулярные biceps/quads/delt_* / abs/traps/forearms/full — не пустые),
 * плюс маппинг регионов «Лаборатории упражнений» на фактические ключи target-muscle-db.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach } from 'vitest';
import { BBEditor } from '../ProgramEditorComponents';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { GROUP_RU } from '../program-types';
import { QUICK_ADD_GROUP_KEYS, catalogPoolForQuickGroup, quickAddExercisesForGroup } from '../manual-quick-groups';
import { getExerciseRegion } from '../ExerciseLabShared';
import { createBlank } from '../../../../engines/user-program/program-store';
import type { BBProgramBody, UserBlock } from '../../../../engines/user-program/user-program.types';
import { EXERCISE_CATALOG } from '../../../../core/exercise-catalog';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('quick-add: группа → пул упражнений каталога', () => {
  it('каждая карточка GROUP_RU даёт непустой пул (раньше biceps/quads/delt_* были пустыми)', () => {
    const empty: string[] = [];
    for (const key of Object.keys(GROUP_RU)) {
      const pool = catalogPoolForQuickGroup(key);
      if (pool.length === 0) empty.push(key);
      expect(pool.length, `группа ${key}`).toBeGreaterThan(0);
    }
    expect(empty).toEqual([]);
    expect([...QUICK_ADD_GROUP_KEYS].sort()).toEqual(Object.keys(GROUP_RU).sort());
  });

  it('«Грудь» отдаёт всю группу (десятки, не 6); гранулярные группы — профильные упражнения', () => {
    const chest = catalogPoolForQuickGroup('chest');
    expect(chest.length).toBeGreaterThanOrEqual(70);
    const rows = quickAddExercisesForGroup('chest', null);
    expect(rows.length).toBeGreaterThan(30);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);

    const biceps = quickAddExercisesForGroup('biceps', null);
    expect(biceps.length).toBeGreaterThan(5);
    expect(biceps.some((r) => /бицепс|молот|подъ[её]м/i.test(r.name))).toBe(true);

    const quads = catalogPoolForQuickGroup('quads');
    expect(quads.length).toBeGreaterThan(10);
    expect(quads.some((e) => /приседани|выпад|жим ногами/i.test(e.name))).toBe(true);

    expect(catalogPoolForQuickGroup('delt_front').length).toBeGreaterThan(0);
    expect(catalogPoolForQuickGroup('delt_mid').length).toBeGreaterThan(0);
    expect(catalogPoolForQuickGroup('delt_rear').length).toBeGreaterThan(0);
    expect(catalogPoolForQuickGroup('forearms').length).toBeGreaterThan(0);
    expect(catalogPoolForQuickGroup('abs').length).toBeGreaterThan(10);
    expect(catalogPoolForQuickGroup('glutes').length).toBeGreaterThan(5);
    expect(catalogPoolForQuickGroup('hamstrings').length).toBeGreaterThan(5);
    expect(catalogPoolForQuickGroup('full').length).toBeGreaterThan(300);
  });

  it('неизвестный ключ — []; профиль: избранное/слабые наверху, исключённые убраны', () => {
    expect(catalogPoolForQuickGroup('unknown-group')).toEqual([]);
    expect(quickAddExercisesForGroup('unknown-group', {})).toEqual([]);

    const all = quickAddExercisesForGroup('chest', null);
    const favId = all[all.length - 1].id;
    const rows = quickAddExercisesForGroup('chest', { favoriteExercises: [favId], weakPoints: ['chest'] });
    expect(rows[0].id).toBe(favId);
    expect(rows[0].isFavorite).toBe(true);
    expect(rows.every((r) => r.isWeak)).toBe(true);

    const excludedId = all[0].id;
    const filtered = quickAddExercisesForGroup('chest', { excludedExercises: [excludedId] });
    expect(filtered.some((r) => r.id === excludedId)).toBe(false);
  });

  it('регионы: фактические ключи target-muscle-db маппятся в REGION_MAP (раньше давали 0)', () => {
    expect(getExerciseRegion('db_svend_press', 'chest')).toBe('inner');
    expect(getExerciseRegion('bench_bar', 'chest')).toBe('mid');
    expect(getExerciseRegion('incline_bar', 'chest')).toBe('upper');
    expect(getExerciseRegion('pullup', 'back')).toBe('lats');
    expect(getExerciseRegion('chinup', 'back')).toBe('lower_lats');
    expect(getExerciseRegion('lateral_raise', 'shoulders')).toBe('mid');
    expect(getExerciseRegion('ohp', 'shoulders')).toBe('front');
    expect(getExerciseRegion('rear_delt_machine', 'shoulders')).toBe('rear');
    expect(getExerciseRegion('nonexistent_ex', 'chest')).toBe('all');
    // Кросс-групповые ключи не возвращают чужой id: face_pull (rhomboid → у плеч задняя дельта).
    expect(getExerciseRegion('face_pull', 'shoulders')).toBe('rear');
    expect(getExerciseRegion('rear_delt_fly', 'shoulders')).toBe('rear');
    // Раньше пустые регионы: «Предплечье» у рук и «Поясница» у кора.
    expect(
      EXERCISE_CATALOG.filter((e) => e.group === 'arms' && getExerciseRegion(e.id, 'arms') === 'forearm').length,
    ).toBeGreaterThan(0);
    expect(
      EXERCISE_CATALOG.filter((e) => e.group === 'core' && getExerciseRegion(e.id, 'core') === 'lower_back').length,
    ).toBeGreaterThan(0);
  });

  it('регион каждого упражнения валиден для своей группы (входит в REGION_MAP[group] или all)', () => {
    const regionIds: Record<string, Set<string>> = {
      chest: new Set(['all', 'upper', 'mid', 'lower', 'inner']),
      back: new Set(['all', 'lats', 'lower_lats', 'upper_back', 'lower_back']),
      legs: new Set(['all', 'quads', 'hamstrings', 'glutes', 'calves']),
      shoulders: new Set(['all', 'front', 'mid', 'rear']),
      arms: new Set(['all', 'biceps', 'triceps', 'forearm']),
      core: new Set(['all', 'abs', 'obliques', 'lower_back']),
    };
    const bad: string[] = [];
    for (const e of EXERCISE_CATALOG) {
      const g = e.group ?? '';
      if (!regionIds[g]) continue;
      const r = getExerciseRegion(e.id, g);
      if (!regionIds[g].has(r)) bad.push(`${e.id} (${g}): ${r}`);
    }
    expect(bad).toEqual([]);
  });
});

function bbBodyWithEmptyDay(): BBProgramBody {
  const base = createBlank('bb').bb!;
  return {
    ...base,
    weeks: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [{ id: 's1', name: 'День 1', focus: '', dayOfWeek: 0, blocks: [] }],
      },
    ],
  };
}

function renderBB() {
  const onChange = vi.fn();
  const utils = render(
    <ConfirmDialogProvider>
      <BBEditor body={bbBodyWithEmptyDay()} level="intermediate" onChange={onChange} />
    </ConfirmDialogProvider>,
  );
  return { ...utils, onChange };
}

describe('BBEditor quick-add UI', () => {
  it('«Бицепс» показывает упражнения (раньше — «нет упражнений»)', () => {
    const { container } = renderBB();
    const card = container.querySelector('[data-quick-group="biceps"]') as HTMLElement;
    expect(card).toBeTruthy();
    fireEvent.click(card);
    const list = container.querySelector('[data-quick-list="biceps"]') as HTMLElement;
    expect(list).toBeTruthy();
    const buttons = list.querySelectorAll('[data-quick-ex]');
    expect(buttons.length).toBeGreaterThan(3);
    expect(list.textContent).toMatch(/бицепс|молот|подъ[её]м/i);
    expect(list.textContent).not.toContain('Не нашлось');
  });

  it('«Грудь» показывает всю группу и счётчик (раньше резалось до 6); список листается порциями', () => {
    const total = EXERCISE_CATALOG.filter((e) => e.group === 'chest').length;
    const { container } = renderBB();
    fireEvent.click(container.querySelector('[data-quick-group="chest"]') as HTMLElement);
    const list = container.querySelector('[data-quick-list="chest"]') as HTMLElement;
    expect(list).toBeTruthy();
    // Первая порция — 48 кнопок (не 6), в шапке — полный счётчик группы.
    expect(list.querySelectorAll('[data-quick-ex]').length).toBe(Math.min(48, total));
    expect(list.parentElement?.textContent || '').toContain(`${total} упр.`);
    const more = list.querySelector('[data-quick-more]') as HTMLElement | null;
    if (total > 48) {
      expect(more).toBeTruthy();
      fireEvent.click(more!);
      expect(list.querySelectorAll('[data-quick-ex]').length).toBe(total);
      expect(list.querySelector('[data-quick-more]')).toBeNull();
    }
  });

  it('поиск фильтрует внутри всей группы', () => {
    const { container } = renderBB();
    fireEvent.click(container.querySelector('[data-quick-group="chest"]') as HTMLElement);
    const input = container.querySelector('[data-quick-list="chest"]')
      ? (container
          .querySelector('[data-quick-list="chest"]')!
          .parentElement!.querySelector('input') as HTMLInputElement)
      : null;
    expect(input).toBeTruthy();
    fireEvent.change(input!, { target: { value: 'наклонной' } });
    const buttons = container.querySelectorAll('[data-quick-list="chest"] [data-quick-ex]');
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.length).toBeLessThan(20);
    expect(container.querySelector('[data-quick-list="chest"]')?.textContent || '').toMatch(/наклонн/i);
  });

  it('второй блок (в дне уже есть упражнения): кнопки ≥44px, клик добавляет блок с гранулярной мышцей', () => {
    const base = createBlank('bb').bb!;
    const block: UserBlock = {
      id: 'b0',
      type: 'compound',
      exerciseName: 'Жим штанги лёжа',
      muscle: 'chest',
      role: 'primary',
      sets: [{ reps: 8, rir: 2, weight: 60 }],
    };
    const body: BBProgramBody = {
      ...base,
      weeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          sessions: [{ id: 's1', name: 'День 1', focus: '', dayOfWeek: 0, blocks: [block] }],
        },
      ],
    };
    const onChange = vi.fn();
    const { container } = render(
      <ConfirmDialogProvider>
        <BBEditor body={body} level="intermediate" onChange={onChange} />
      </ConfirmDialogProvider>,
    );
    fireEvent.click(container.querySelector('[data-quick-group="biceps"]') as HTMLElement);
    const list = container.querySelector('[data-quick-list="biceps"]') as HTMLElement;
    expect(list).toBeTruthy();
    const btn = list.querySelector('[data-quick-ex]') as HTMLElement;
    expect(btn).toBeTruthy();
    expect(btn.style.minHeight).toBe('44px');
    expect(list.textContent || '').not.toContain('нет — попробуйте другой фильтр');
    const name = /Добавить «(.+?)»/.exec(btn.getAttribute('title') || '')?.[1];
    fireEvent.click(btn);
    const next = onChange.mock.calls.at(-1)?.[0] as BBProgramBody;
    const blocks = next.weeks[0].sessions[0].blocks;
    const added = blocks[blocks.length - 1];
    expect(added.exerciseName).toBe(name);
    expect(added.muscle).toBe('biceps');
  });
});
