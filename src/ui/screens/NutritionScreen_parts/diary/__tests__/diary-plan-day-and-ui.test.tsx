import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../useNutritionDiary', () => ({
  useFrequentFoods: () => [],
  useRecentFoods: () => [],
}));

vi.mock('../hooks/useDiaryToast', () => ({
  useDiaryToast: () => ({
    toast: null,
    showToast: () => {},
    safeSet: (key: string, data: unknown) => {
      try {
        localStorage.setItem(key, JSON.stringify(data));
      } catch {
        /* quota */
      }
    },
  }),
}));

import { NutritionDiary } from '../../NutritionDiary';
import { readDiaryV2, writeDiaryV2 } from '../../diary-storage-v2';
import { localIsoDate } from '../../../../../core/local-date';

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe('NutritionDiary: цель дня из плана, лимиты, окно питания и CSV-кнопка', () => {
  it('показывает тип дня/цель рефида и не штрафует его дефицитной целью', () => {
    const today = localIsoDate();
    writeDiaryV2({
      [today]: {
        meals: {
          Завтрак: [
            {
              name: 'Овсянка',
              kcal: 2400,
              p: 90,
              f: 50,
              c: 260,
              qty: 500,
              time: '08:00',
              micros: { sodium_mg: 2500, sugar_g: 70 },
            },
          ],
          Ужин: [{ name: 'Рыба', kcal: 200, p: 35, f: 6, c: 0, qty: 150, time: '19:00' }],
        },
      },
    });
    const { container } = render(
      <NutritionDiary
        foodEntries={[]}
        targets={{ kcal: 2200, protein: 160, fats: 60, carbs: 250 }}
        resolveDayTargets={() => ({
          targets: { kcal: 2600, protein: 170, fats: 35, carbs: 400 },
          kind: 'refeed',
          label: '🔄 рефид',
          note: 'рефид-день',
          isRefeed: true,
        })}
      />,
    );

    // Цель выбранного дня — рефидная (2600), а не плоская (2200).
    const kindBadge = container.querySelector('.nd-daykind') as HTMLElement;
    expect(kindBadge).toBeTruthy();
    expect(kindBadge.getAttribute('data-day-kind')).toBe('refeed');
    expect(kindBadge.getAttribute('data-refeed')).toBe('true');
    expect(kindBadge.textContent).toContain('рефид');
    expect(container.textContent).toContain('2600/2600 ккал');
    expect(container.textContent).not.toContain('/2200 ккал');

    // Лимиты: сахар 70 г > 65 г (10% от 2600 ккал), натрий 2500 > 2300.
    expect(container.querySelector('.nd-limits')?.getAttribute('data-over')).toBe('true');
    const warning = container.querySelector('.nd-limits-warning') as HTMLElement;
    expect(warning.textContent).toContain('Сахар');
    expect(warning.textContent).toContain('Натрий');
    expect((container.querySelector('[data-limit="sugar"]') as HTMLElement).getAttribute('data-status')).toBe('over');

    // Окно питания смонтировано в табе «День»: 08:00–19:00 = 11 ч.
    const win = container.querySelector('.nd-eating-window') as HTMLElement;
    expect(win).toBeTruthy();
    expect(win.textContent).toContain('08:00–19:00');
    expect(win.textContent).toContain('11 ч');

    // Кнопка импорта CSV в секции «Данные».
    expect(container.textContent).toContain('Импорт CSV');
  });

  it('без resolveDayTargets берёт переданные targets и не рисует бейдж типа дня', () => {
    const today = localIsoDate();
    writeDiaryV2({
      [today]: { meals: { Завтрак: [{ name: 'Каша', kcal: 300, p: 10, f: 5, c: 50, qty: 100 }] } },
    });
    const { container } = render(
      <NutritionDiary foodEntries={[]} targets={{ kcal: 2300, protein: 160, fats: 70, carbs: 280 }} />,
    );
    expect(container.querySelector('.nd-daykind')).toBeNull();
    expect(container.textContent).toContain('300/2300 ккал');
    // Нет времени у записи — карточка окна честно пишет «нет данных».
    const win = container.querySelector('.nd-eating-window') as HTMLElement;
    expect(win.getAttribute('data-status')).toBe('no_time');
    expect(win.textContent).toContain('нет данных');
  });

  it('импорт CSV из секции «Данные»: предпросмотр с количеством/днями → подтверждение → запись', async () => {
    const { container } = render(<NutritionDiary foodEntries={[]} />);
    const input = container.querySelector('input[aria-label="Импорт дневника CSV"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    const csv =
      'Date,Meal,Food,Qty (g),Kcal,Protein (g),Fat (g),Carbs (g)\n' +
      '"2026-04-01","Обед","Гречка","200","220","8","2","42"\n' +
      '"bad","Обед","Хлам","100","1","0","0","0"';
    const file = new File([csv], 'diary.csv', { type: 'text/csv' });
    fireEvent.change(input, { target: { files: [file] } });

    const dialog = await screen.findByRole('alertdialog', { name: 'Импорт дневника CSV' });
    expect(dialog.textContent).toContain('Найдено 1 поз. за 1 дн.');
    expect(dialog.textContent).toContain('Пропущено битых строк: 1');
    expect(dialog.textContent).toContain('дубликаты');
    expect(readDiaryV2()['2026-04-01']).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Импортировать' }));
    await waitFor(() => expect(readDiaryV2()['2026-04-01']?.meals['Обед']).toHaveLength(1));
    expect(readDiaryV2()['2026-04-01'].meals['Обед'][0].name).toBe('Гречка');
  });
});
