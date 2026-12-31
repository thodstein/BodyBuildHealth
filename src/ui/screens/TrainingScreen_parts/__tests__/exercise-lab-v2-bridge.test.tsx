/**
 * exercise-lab-v2-bridge.test.tsx — мост «Каталог v2» ↔ «Лаборатория упражнений»:
 *  - «Выбрать в лаборатории» выбирает упражнение лаборатории и закрывает v2;
 *  - неизвестное упражнение v2 (EN-имя/id free-exercise-db) → «Своё упражнение»
 *    с предзаполненными полями и тост, v2 закрывается, выбор лаборатории не меняется;
 *  - персист he_exercise_lab_v1 сохраняет history при записи selectedId;
 *  - альтернативы в досье берутся из v2 при совпадении, иначе — broadGroup;
 *  - onSubstitute резолвит legacy id → v2 id → имя → legacy;
 *  - неразрешённая альтернатива v2 → «Своё упражнение» с полями из v2, досье закрывается;
 *  - альтернатива, которой нет и в v2 → честный тост, досье остаётся открытым;
 *  - «Свои упражнения» из he_custom_exercises_v1 видны и открываются в досье.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const LAB_KEY = 'he_exercise_lab_v1';
const CUSTOM_KEY = 'he_custom_exercises_v1';
const V2_RU_DB_ID = 'v2_ru_bench_db';
const V2_UNKNOWN_ID = 'v2_unknown_xyz';

const V2_CATALOG = vi.hoisted(() => [
  {
    id: 'bench_bar',
    name: 'Barbell Bench Press - Medium Grip',
    force: 'push',
    level: 'beginner',
    mechanic: 'compound',
    equipment: 'barbell',
    primary: ['chest'],
    secondary: ['triceps'],
    category: 'strength',
    instructions: ['Lie back on a flat bench.'],
  },
  {
    id: 'v2_pec_fly_special',
    name: 'Жим гантелей лёжа',
    force: 'push',
    level: 'beginner',
    mechanic: 'compound',
    equipment: 'dumbbell',
    primary: ['chest'],
    secondary: ['triceps'],
    category: 'strength',
    instructions: [],
  },
  {
    id: 'v2_ru_bench_db',
    name: 'жим гантелей лёжа',
    force: 'pull',
    level: 'intermediate',
    mechanic: 'isolation',
    equipment: 'dumbbell',
    primary: ['lats'],
    secondary: ['biceps'],
    category: 'strength',
    instructions: [],
  },
  {
    id: 'v2_unknown_xyz',
    name: 'Zzz Unknown Exercise',
    force: 'static',
    level: 'expert',
    mechanic: 'isolation',
    equipment: 'body only',
    primary: ['calves'],
    secondary: [],
    category: 'cardio',
    instructions: [],
  },
  // Реальные записи free-exercise-db (EN-имя/id) — проверка продакшн-нейминга.
  {
    id: 'Crunches',
    name: 'Crunches',
    force: 'pull',
    level: 'beginner',
    mechanic: 'isolation',
    equipment: 'body only',
    primary: ['abdominals'],
    secondary: [],
    category: 'strength',
    instructions: [
      'Lie flat on your back with your feet flat on the ground, or resting on a bench with your knees bent at a 90 degree angle. If you are resting your feet on a bench, place them three to four inches apart and point your toes inward so they touch.',
      "Now place your hands lightly on either side of your head keeping your elbows in. Tip: Don't lock your fingers behind your head.",
      'While pushing the small of your back down in the floor to better isolate your abdominal muscles, begin to roll your shoulders off the floor.',
      'Continue to push down as hard as you can with your lower back as you contract your abdominals and exhale.',
      'After the one second contraction, begin to come down slowly again to the starting position as you inhale.',
      'Repeat for the recommended amount of repetitions.',
    ],
  },
  {
    id: 'Plank',
    name: 'Plank',
    force: 'static',
    level: 'beginner',
    mechanic: 'isolation',
    equipment: 'body only',
    primary: ['abdominals'],
    secondary: [],
    category: 'strength',
    instructions: [
      'Get into a prone position on the floor, supporting your weight on your toes and your forearms. Your arms are bent and directly below the shoulder.',
      'Keep your body straight at all times, and hold this position as long as possible. To increase difficulty, an arm or leg can be raised.',
    ],
  },
]);

function v2Norm(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е');
}

vi.mock('../../../../engines/studios/exercise-catalog-v2.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/studios/exercise-catalog-v2.engine')>();
  const catalog = V2_CATALOG as Array<Record<string, any>>;
  const find = (key: string) => {
    const raw = String(key || '').trim();
    if (!raw) return undefined;
    const lower = v2Norm(raw);
    return (
      catalog.find((ex) => ex.id === raw) ||
      catalog.find((ex) => v2Norm(ex.id) === lower) ||
      catalog.find((ex) => v2Norm(ex.name) === lower)
    );
  };
  const alternatives = (id: string) => {
    const self = find(id);
    if (!self) return [];
    const primary = new Set((self.primary || []).map(v2Norm));
    return catalog
      .filter((ex) => {
        if (ex.id === self.id) return false;
        const shared = (ex.primary || []).some((m: string) => primary.has(v2Norm(m)));
        const sameMechanicCategory = ex.mechanic === self.mechanic && ex.category === self.category;
        return shared || sameMechanicCategory;
      })
      .slice(0, 6);
  };

  return {
    ...actual,
    loadExerciseCatalogV2: () =>
      catalog.map((ex) => ({
        ...ex,
        primary: [...(ex.primary || [])],
        secondary: [...(ex.secondary || [])],
        instructions: [...(ex.instructions || [])],
      })),
    catalogV2Stats: () => ({
      total: catalog.length,
      muscles: Array.from(new Set(catalog.flatMap((ex) => [...(ex.primary || []), ...(ex.secondary || [])]))).sort(),
      equipment: Array.from(new Set(catalog.map((ex) => ex.equipment).filter(Boolean))).sort(),
      levels: Array.from(new Set(catalog.map((ex) => ex.level).filter(Boolean))).sort(),
      categories: Array.from(new Set(catalog.map((ex) => ex.category).filter(Boolean))).sort(),
    }),
    searchExerciseCatalogV2: (filters: Record<string, any> = {}, input?: unknown[]) => {
      const list = (Array.isArray(input) ? input : catalog) as Array<Record<string, any>>;
      const q = String(filters.query || '')
        .trim()
        .toLowerCase();
      return list
        .filter((ex) => {
          if (filters.muscle && ![...(ex.primary || []), ...(ex.secondary || [])].includes(filters.muscle))
            return false;
          if (filters.equipment && ex.equipment !== filters.equipment) return false;
          if (filters.level && ex.level !== filters.level) return false;
          if (filters.mechanic && ex.mechanic !== filters.mechanic) return false;
          if (
            q &&
            !String(ex.name || '')
              .toLowerCase()
              .includes(q)
          )
            return false;
          return true;
        })
        .slice(0, typeof filters.limit === 'number' ? filters.limit : 50);
    },
    getExerciseV2: (key: string) => find(key),
    exerciseV2Alternatives: (id: string) => alternatives(id),
  };
});

import ExerciseLabMerged from '../ExerciseLabMerged';

async function openV2(container: HTMLElement) {
  fireEvent.click(screen.getByRole('button', { name: 'Каталог v2' }));
  await screen.findByRole('heading', { level: 2, name: 'Каталог упражнений v2' });
  return container.querySelector('[data-exv2="root"]') as HTMLElement;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete (window as any).showToast;
  vi.clearAllMocks();
});

describe('ExerciseLabMerged ↔ StudioExerciseV2 (мост E-02/E-03/E-05/E-08)', () => {
  it('«Выбрать в лаборатории» выбирает упражнение лаборатории и закрывает v2', async () => {
    const { container } = render(<ExerciseLabMerged />);
    await openV2(container);

    const item = container.querySelector(`[data-exv2-id="${V2_RU_DB_ID}"]`) as HTMLElement | null;
    expect(item).not.toBeNull();
    fireEvent.click(item as HTMLElement);

    const useButton = screen.getByRole('button', { name: 'Выбрать в лаборатории' });
    expect(useButton).toHaveAttribute('data-kind', 'primary');
    fireEvent.click(useButton);

    await waitFor(() => expect(container.querySelector('[data-exv2="root"]')).toBeNull());
    expect(
      screen.getByRole('heading', { level: 2, name: /Лаборатория упражнений — единый центр/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('✓ Жим гантелей лёжа')).toBeInTheDocument();
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(LAB_KEY) || 'null');
      expect(saved?.selectedId).toBe('bench_db');
    });
  });

  it('EN-упражнение free-exercise-db без пары в legacy: открывает «Своё упражнение» с полями и не меняет выбор', async () => {
    const toast = vi.fn();
    (window as any).showToast = toast;
    localStorage.setItem(LAB_KEY, JSON.stringify({ selectedId: 'bench_bar' }));
    const { container } = render(<ExerciseLabMerged />);

    expect(screen.getByText('✓ Жим штанги лёжа')).toBeInTheDocument();
    await openV2(container);

    fireEvent.click(container.querySelector('[data-exv2-id="Crunches"]') as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Выбрать в лаборатории' }));

    expect(toast).toHaveBeenCalledWith(
      'Упражнения нет в каталоге лаборатории — добавьте своё (поля заполнены)',
      'info',
    );
    expect(container.querySelector('[data-exv2="root"]')).toBeNull();

    const dialog = screen.getByRole('dialog', { name: 'Своё упражнение' });
    expect(within(dialog).getByLabelText('Название')).toHaveValue('Crunches');
    expect(within(dialog).getByLabelText('Оборудование')).toHaveValue('body only');
    expect(within(dialog).getByLabelText('Основные мышцы')).toHaveValue('abdominals');
    expect(within(dialog).getByLabelText('Дополнительные мышцы')).toHaveValue('');
    expect(within(dialog).getByLabelText('Паттерн движения')).toHaveValue('strength');
    expect(within(dialog).getByRole('button', { name: 'Односуставное' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByRole('button', { name: 'Многосуставное' })).toHaveAttribute('aria-pressed', 'false');
    const crunches = V2_CATALOG.find((ex) => ex.id === 'Crunches') as { instructions: string[] };
    expect(within(dialog).getByLabelText('Заметки')).toHaveValue(crunches.instructions.slice(0, 3).join(' '));

    expect(screen.getByText('✓ Жим штанги лёжа')).toBeInTheDocument();
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(LAB_KEY) || 'null');
      expect(saved?.selectedId).toBe('bench_bar');
    });
  });

  it('pendingV2Id из палитры (волна 17): неизвестное v2 → «Своё упражнение», ключ очищается, выбор сохранён', async () => {
    localStorage.setItem(
      LAB_KEY,
      JSON.stringify({ selectedId: 'bench_bar', pendingV2Id: V2_UNKNOWN_ID, history: [{ exId: 'keep_me' }] }),
    );
    render(<ExerciseLabMerged />);

    const dialog = await screen.findByRole('dialog', { name: 'Своё упражнение' });
    expect(within(dialog).getByLabelText('Название')).toHaveValue('Zzz Unknown Exercise');
    expect(within(dialog).getByLabelText('Оборудование')).toHaveValue('body only');
    expect(screen.getByText('✓ Жим штанги лёжа')).toBeInTheDocument();
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(LAB_KEY) || 'null');
      expect(saved?.pendingV2Id).toBeUndefined();
      expect(saved?.selectedId).toBe('bench_bar');
      // Прежняя история лаборатории не теряется (компонент дописывает текущий выбор).
      expect(Array.isArray(saved?.history)).toBe(true);
      expect(saved.history.some((h: { exId?: string }) => h.exId === 'keep_me')).toBe(true);
    });
  });

  it('pendingV2Id из палитры с парой в лаборатории выбирает lab-упражнение и чистит ключ', async () => {
    localStorage.setItem(LAB_KEY, JSON.stringify({ selectedId: 'squat', pendingV2Id: V2_RU_DB_ID }));
    render(<ExerciseLabMerged />);

    await waitFor(() => expect(screen.getByText('✓ Жим гантелей лёжа')).toBeInTheDocument());
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(LAB_KEY) || 'null');
      expect(saved?.selectedId).toBe('bench_db');
      expect(saved?.pendingV2Id).toBeUndefined();
    });
    expect(screen.queryByRole('dialog', { name: 'Своё упражнение' })).toBeNull();
  });

  it('неизвестное упражнение v2: «Своё упражнение» открывается с подсказкой, панель закрывается', async () => {
    const toast = vi.fn();
    (window as any).showToast = toast;
    const { container } = render(<ExerciseLabMerged />);
    await openV2(container);

    fireEvent.click(container.querySelector(`[data-exv2-id="${V2_UNKNOWN_ID}"]`) as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Выбрать в лаборатории' }));

    expect(toast).toHaveBeenCalledWith(
      'Упражнения нет в каталоге лаборатории — добавьте своё (поля заполнены)',
      'info',
    );
    expect(container.querySelector('[data-exv2="root"]')).toBeNull();
    expect(
      screen.getByRole('heading', { level: 2, name: /Лаборатория упражнений — единый центр/ }),
    ).toBeInTheDocument();

    const dialog = screen.getByRole('dialog', { name: 'Своё упражнение' });
    expect(within(dialog).getByLabelText('Название')).toHaveValue('Zzz Unknown Exercise');
    expect(within(dialog).getByLabelText('Оборудование')).toHaveValue('body only');
    expect(within(dialog).getByRole('button', { name: 'Односуставное' })).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(localStorage.getItem(LAB_KEY) || 'null')?.selectedId).toBeNull();
  });

  it('персист he_exercise_lab_v1 сохраняет history и прочие ключи при записи selectedId', async () => {
    localStorage.setItem(
      LAB_KEY,
      JSON.stringify({
        history: [{ exId: 'keep_me', name: 'Старое упражнение', score: 77, flags: [], date: '2026-12-01' }],
        note: 'keep',
      }),
    );

    render(<ExerciseLabMerged />);

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(LAB_KEY) || 'null');
      expect(saved?.history).toHaveLength(1);
      expect(saved?.history?.[0]?.exId).toBe('keep_me');
      expect(saved?.note).toBe('keep');
      expect(saved?.selectedId).toBeNull();
    });
  });

  it('альтернативы досье берутся из v2 при совпадении; «Заменить» резолвит v2 id → имя → legacy', async () => {
    localStorage.setItem(LAB_KEY, JSON.stringify({ selectedId: 'bench_bar' }));
    render(<ExerciseLabMerged />);

    fireEvent.click(screen.getByRole('button', { name: 'Досье упражнения' }));
    await screen.findByRole('heading', { level: 2, name: 'Жим штанги лёжа' });

    const replaceButtons = screen.getAllByRole('button', { name: 'Заменить' });
    expect(replaceButtons).toHaveLength(1);
    expect(screen.getByText('Жим гантелей лёжа')).toBeInTheDocument();
    expect(screen.queryByText('Отжимания на брусьях (грудной стиль)')).toBeNull();

    fireEvent.click(replaceButtons[0]);

    await waitFor(() => expect(screen.getByText('✓ Жим гантелей лёжа')).toBeInTheDocument());
    expect(document.querySelector('.tstudio-exercise-detail')).toBeNull();
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(LAB_KEY) || 'null');
      expect(saved?.selectedId).toBe('bench_db');
    });
  });

  it('неразрешённая альтернатива v2 в досье: «Своё упражнение» с полями из v2, досье закрывается', async () => {
    localStorage.setItem(LAB_KEY, JSON.stringify({ selectedId: 'plank' }));
    const toast = vi.fn();
    (window as any).showToast = toast;
    render(<ExerciseLabMerged />);

    fireEvent.click(screen.getByRole('button', { name: 'Досье упражнения' }));
    await screen.findByRole('heading', { level: 2, name: 'Планка' });

    const altItem = (screen.getByText('Crunches') as HTMLElement).closest('li') as HTMLElement;
    expect(altItem).not.toBeNull();
    fireEvent.click(within(altItem).getByRole('button', { name: 'Заменить' }));

    expect(toast).toHaveBeenCalledWith(
      'Замены нет в каталоге лаборатории — добавьте своё упражнение (поля заполнены)',
      'info',
    );
    expect(screen.queryByRole('heading', { level: 2, name: 'Планка' })).toBeNull();
    expect(
      screen.getByRole('heading', { level: 2, name: /Лаборатория упражнений — единый центр/ }),
    ).toBeInTheDocument();

    const dialog = screen.getByRole('dialog', { name: 'Своё упражнение' });
    expect(within(dialog).getByLabelText('Название')).toHaveValue('Crunches');
    expect(within(dialog).getByLabelText('Оборудование')).toHaveValue('body only');
    expect(within(dialog).getByLabelText('Основные мышцы')).toHaveValue('abdominals');
    expect(within(dialog).getByLabelText('Дополнительные мышцы')).toHaveValue('');
    expect(within(dialog).getByLabelText('Паттерн движения')).toHaveValue('strength');
    expect(within(dialog).getByRole('button', { name: 'Односуставное' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByRole('button', { name: 'Многосуставное' })).toHaveAttribute('aria-pressed', 'false');
    const crunches = V2_CATALOG.find((ex) => ex.id === 'Crunches') as { instructions: string[] };
    expect(within(dialog).getByLabelText('Заметки')).toHaveValue(crunches.instructions.slice(0, 3).join(' '));

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(LAB_KEY) || 'null');
      expect(saved?.selectedId).toBe('plank');
    });
  });

  it('альтернатива, которой нет и в v2: тост, досье остаётся открытым, выбор не меняется', async () => {
    localStorage.setItem(LAB_KEY, JSON.stringify({ selectedId: 'plank' }));
    const toast = vi.fn();
    (window as any).showToast = toast;
    render(<ExerciseLabMerged />);

    fireEvent.click(screen.getByRole('button', { name: 'Досье упражнения' }));
    await screen.findByRole('heading', { level: 2, name: 'Планка' });

    const altItem = (screen.getByText('Crunches') as HTMLElement).closest('li') as HTMLElement;
    expect(altItem).not.toBeNull();
    // Убираем запись из каталога v2 уже после отрисовки досье — альтернатива остаётся
    // в списке, но не резолвится ни в legacy, ни в v2.
    const idx = V2_CATALOG.findIndex((ex) => ex.id === 'Crunches');
    expect(idx).toBeGreaterThanOrEqual(0);
    const [removed] = V2_CATALOG.splice(idx, 1);
    try {
      fireEvent.click(within(altItem).getByRole('button', { name: 'Заменить' }));

      expect(toast).toHaveBeenCalledWith('Замена недоступна в каталоге лаборатории', 'info');
      expect(screen.getByRole('heading', { level: 2, name: 'Планка' })).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: 'Своё упражнение' })).toBeNull();
      await waitFor(() => {
        const saved = JSON.parse(localStorage.getItem(LAB_KEY) || 'null');
        expect(saved?.selectedId).toBe('plank');
      });
    } finally {
      V2_CATALOG.splice(idx, 0, removed);
    }
  });

  it('без совпадения в v2 альтернативы досье — прежний список broadGroup', async () => {
    localStorage.setItem(LAB_KEY, JSON.stringify({ selectedId: 'squat' }));
    render(<ExerciseLabMerged />);

    fireEvent.click(screen.getByRole('button', { name: 'Досье упражнения' }));
    await screen.findByRole('heading', { level: 2, name: 'Приседания со штангой' });

    expect(screen.getAllByRole('button', { name: 'Заменить' }).length).toBeGreaterThan(1);
    expect(screen.getByText('Фронтальные приседания')).toBeInTheDocument();
  });

  it('«Свои упражнения»: пустой hint, затем список из he_custom_exercises_v1 и досье с заметками', () => {
    const emptyRender = render(<ExerciseLabMerged />);
    expect(screen.getByText('Свои упражнения')).toBeInTheDocument();
    expect(screen.getByText(/Создайте своё упражнение кнопкой/)).toBeInTheDocument();
    emptyRender.unmount();

    localStorage.setItem(
      CUSTOM_KEY,
      JSON.stringify([
        {
          id: 'custom_test_1',
          name: 'Тяга к поясу своя',
          primaryMuscles: ['lats', 'biceps'],
          secondaryMuscles: ['forearms'],
          equipment: 'dumbbell',
          notes: 'Локоть вдоль корпуса',
          createdAt: '2026-12-30T10:00:00.000Z',
          updatedAt: '2026-12-30T10:00:00.000Z',
        },
      ]),
    );

    const { container } = render(<ExerciseLabMerged />);
    const item = container.querySelector('[data-custom-ex-id="custom_test_1"]') as HTMLElement | null;
    expect(item).not.toBeNull();
    expect(item?.textContent).toContain('Тяга к поясу своя');
    expect(item?.textContent).toContain('Гантели');
    expect(item?.textContent).toContain('Широчайшие');
    expect(item?.textContent).toContain('Бицепс');

    fireEvent.click(item as HTMLElement);
    expect(screen.getByRole('heading', { level: 2, name: 'Тяга к поясу своя' })).toBeInTheDocument();
    expect(screen.getByText('Оборудование: гантели')).toBeInTheDocument();
    expect(screen.getByText('Локоть вдоль корпуса')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '← К упражнению' }));
    expect(
      screen.getByRole('heading', { level: 2, name: /Лаборатория упражнений — единый центр/ }),
    ).toBeInTheDocument();
  });

  it('сохранение своего упражнения через лист обновляет раздел «Свои упражнения»', () => {
    const { container } = render(<ExerciseLabMerged />);
    fireEvent.click(screen.getByRole('button', { name: 'Своё упражнение' }));

    const dialog = screen.getByRole('dialog', { name: 'Своё упражнение' });
    fireEvent.change(within(dialog).getByLabelText('Название'), { target: { value: 'Моё упражнение' } });
    fireEvent.change(within(dialog).getByLabelText('Оборудование'), { target: { value: 'barbell' } });
    fireEvent.change(within(dialog).getByLabelText('Основные мышцы'), { target: { value: 'chest' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(screen.queryByRole('dialog', { name: 'Своё упражнение' })).toBeNull();
    const section = container.querySelector('[data-testid="lab-custom-exercises"]') as HTMLElement;
    expect(section.textContent).toContain('Моё упражнение');
    expect(section.textContent).toContain('Штанга');
    const saved = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]');
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe('Моё упражнение');
  });
});
