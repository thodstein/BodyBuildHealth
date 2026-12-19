/**
 * diary-features-e2e.test.tsx — фактическая проверка 9 улучшений дневника
 * питания через полный рендер NutritionDiary и пользовательские клики:
 *  1) время записи + состояние продукта + бейджи; 2) таймлайн тренировки;
 *  3) календарь месяца + серия; 4) кофеин/алкоголь; 5) подсказка по весу;
 *  6) голосовой ввод в OCR-текст; 7) список покупок; 8) сворачивание секций;
 *  9) бейдж источника записи.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NutritionDiary } from '../../NutritionDiary';
import { readDiaryV2, writeDiaryV2 } from '../../diary-storage-v2';
import { localIsoDate } from '../../../../../core/local-date';
import { formatDate, parseDateOnly } from '../../../../../core/utils/date-utils';
import { FOOD_DB } from '../../../../../core/nutrition-database';

const speechMock = vi.hoisted(() => ({
  startDictation: vi.fn(),
  openMicrophoneSettings: vi.fn(async () => true),
}));
vi.mock('../../../../../engines/note-speech', () => ({
  startDictation: speechMock.startDictation,
  openMicrophoneSettings: speechMock.openMicrophoneSettings,
}));

const shareMock = vi.hoisted(() => ({
  copyOrShareText: vi.fn(async () => 'copied'),
}));
vi.mock('../../../../../core/apk-share', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, copyOrShareText: shareMock.copyOrShareText };
});

const TARGETS = { kcal: 2000, protein: 150, fats: 60, carbs: 220 };

const shiftIso = (baseIso: string, days: number): string => {
  const d = parseDateOnly(baseIso);
  d.setDate(d.getDate() + days);
  return formatDate(d);
};

const openAddTab = () => {
  sessionStorage.setItem('he:nut-diary-tab', 'add');
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  speechMock.startDictation.mockReset();
  shareMock.copyOrShareText.mockClear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

describe('дневник питания: 9 улучшений работают фактически', () => {
  it('1. быстрые КБЖУ штампуются временем и источником, время правится в редакторе', () => {
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);

    fireEvent.click(screen.getByRole('button', { name: 'Быстрые КБЖУ' }));
    fireEvent.change(screen.getByLabelText('Название для быстрых КБЖУ'), {
      target: { value: 'Еда для штампа QA' },
    });
    fireEvent.change(screen.getByLabelText('Белки (г)'), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText('Жиры (г)'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Углеводы (г)'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Записать быстрые КБЖУ' }));

    const today = localIsoDate();
    const saved = readDiaryV2()[today]?.meals || {};
    const item = Object.values(saved)
      .flat()
      .find((i: any) => i.name === 'Еда для штампа QA');
    expect(item).toBeTruthy();
    expect((item as any).time).toMatch(/^\d{2}:\d{2}$/);
    expect((item as any).source).toBe('manual');

    // Бейджи видны в карточке приёма: время в шапке и у позиции, бейдж источника
    expect(document.querySelector('.nd-mealtime')?.textContent).toContain((item as any).time);
    expect(document.querySelector('.nd-itemtime')?.textContent).toContain((item as any).time);
    expect(document.querySelector('.nd-itemsource')?.getAttribute('data-source')).toBe('manual');
    expect(document.querySelector('.nd-itemsource')?.textContent).toContain('вручную');

    // Редактор порции меняет время записи
    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    const timeInput = screen.getByLabelText('Время приёма');
    fireEvent.change(timeInput, { target: { value: '19:45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить изменения' }));

    const after = Object.values(readDiaryV2()[today]?.meals || {})
      .flat()
      .find((i: any) => i.name === 'Еда для штампа QA');
    expect((after as any)?.time).toBe('19:45');
    expect(document.querySelector('.nd-itemtime')?.textContent).toContain('19:45');
    expect(document.querySelector('.nd-mealtime')?.textContent).toContain('19:45');
  });

  it('2. бейдж состояния продукта из FOOD_DB появляется у записи без явного foodState', () => {
    const today = localIsoDate();
    // FOOD_DB-продукт с foodState: dry (берём реальный из базы)
    const dryFood = (FOOD_DB as any[]).find((f) => f.foodState === 'dry');
    expect(dryFood).toBeTruthy();
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [{ name: dryFood.name, qty: 80, kcal: 280, p: 6, f: 2, c: 62, foodId: dryFood.id }],
        },
      },
    });
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
    const badge = document.querySelector('.nd-itemstate');
    expect(badge?.getAttribute('data-food-state')).toBe('dry');
    expect(badge?.textContent).toBe('сухое');
  });

  it('3. кофеин/алкоголь: чипы накапливают день, показывают бюджет и предупреждения', () => {
    const today = localIsoDate();
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);

    const card = document.querySelector('.nd-stimulant-card') as HTMLElement;
    expect(card).toBeTruthy();

    fireEvent.click(within(card).getByLabelText('Кофеин: добавить 100 мг'));
    expect(card.getAttribute('data-caffeine-mg')).toBe('100');
    expect(card.textContent).toContain('100 / 400 мг');
    expect(JSON.parse(localStorage.getItem('he_stimulant_log') || '[]')).toEqual([
      { date: today, caffeineMg: 100, alcoholG: 0 },
    ]);

    fireEvent.click(within(card).getByLabelText('Кофеин: добавить 200 мг (предтрен или энергетик)'));
    fireEvent.click(within(card).getByLabelText('Кофеин: добавить 200 мг (предтрен или энергетик)'));
    expect(card.getAttribute('data-caffeine-mg')).toBe('500');
    expect(card.textContent).toMatch(/Кофеин ≥ 400 мг/);

    fireEvent.click(within(card).getByLabelText('Кофеин: убавить 100 мг'));
    expect(card.getAttribute('data-caffeine-mg')).toBe('400');

    fireEvent.click(within(card).getByLabelText('Алкоголь: добавить 14 граммов этанола (бокал)'));
    expect(card.getAttribute('data-alcohol-g')).toBe('14');
    expect(card.textContent).toContain('· 14 г');
    expect(card.textContent).toMatch(/Алкоголь сегодня/);
    fireEvent.click(within(card).getByLabelText('Алкоголь: убавить 14 граммов'));
    expect(card.getAttribute('data-alcohol-g')).toBe('0');
    expect(card.textContent).not.toMatch(/Алкоголь сегодня/);

    // Состояние переживает перемонтирование (новый рендер читает localStorage)
    cleanup();
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
    expect((document.querySelector('.nd-stimulant-card') as HTMLElement).getAttribute('data-caffeine-mg')).toBe('400');
  });

  it('4. сворачиваемая аналитика: секции закрыты по умолчанию, клик открывает и запоминает', () => {
    const today = localIsoDate();
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [
            {
              name: 'Курица',
              qty: 200,
              kcal: 330,
              p: 60,
              f: 7,
              c: 0,
              micros: { calcium_mg: 40, fiber_g: 2 },
            },
          ],
        },
      },
    });
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);

    const quality = document.querySelector('.nd-sec-quality') as HTMLElement;
    const charts = document.querySelector('.nd-sec-charts') as HTMLElement;
    const micros = document.querySelector('.nd-sec-micros') as HTMLElement;
    expect(quality).toBeTruthy();
    expect(charts).toBeTruthy();
    expect(micros).toBeTruthy();

    const bodyOf = (sec: HTMLElement) => sec.querySelector('.nd-sec-body') as HTMLElement;
    expect(bodyOf(quality).style.display).toBe('none');
    expect(bodyOf(charts).style.display).toBe('none');
    expect(bodyOf(micros).style.display).toBe('none');
    // Приёмы пищи — не сворачиваются
    expect((document.querySelector('.nd-sec-meals .nd-sec-body') as HTMLElement).style.display).toBe('flex');

    const toggle = within(quality).getByRole('button', { name: 'Развернуть раздел «Качество дня»' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(bodyOf(quality).style.display).toBe('flex');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(localStorage.getItem('he_nd_section_quality')).toBe('open');

    // Выбор пользователя переживает перемонтирование
    cleanup();
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
    const quality2 = document.querySelector('.nd-sec-quality') as HTMLElement;
    expect((quality2.querySelector('.nd-sec-body') as HTMLElement).style.display).toBe('flex');
  });

  it('5. таймлайн тренировки: сессия дня, белок до/после по времени, кнопки пресетов открывают лист', () => {
    const today = localIsoDate();
    localStorage.setItem('he_workout_log_v2', JSON.stringify([{ id: 'qa-sess', date: today, startTime: '18:30' }]));
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [{ name: 'Курица', qty: 150, kcal: 250, p: 30, f: 5, c: 0, time: '17:00', source: 'db' }],
          Ужин: [{ name: 'Творог', qty: 200, kcal: 220, p: 40, f: 10, c: 6, time: '19:30', source: 'db' }],
        },
      },
    });
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);

    const tl = document.querySelector('.nd-training-timeline') as HTMLElement;
    expect(tl).toBeTruthy();
    expect(tl.getAttribute('data-start-time')).toBe('18:30');
    const text = tl.textContent || '';
    expect(text).toContain('🏋 Тренировка в 18:30');
    expect(text).toContain('Белка до тренировки: 30 г');
    expect(text).toContain('последний приём в 17:00');
    expect(text).toContain('Белка после: 40 г');
    expect(text).not.toMatch(/белка после тренировки пока нет/);

    fireEvent.click(within(tl).getByLabelText('Добавить приём после тренировки'));
    expect(document.querySelector('.food-diary')?.getAttribute('data-tab')).toBe('add');
    const chip = screen.getByLabelText('Приём: После тренировки');
    expect(chip.getAttribute('aria-pressed')).toBe('true');
  });

  it('6. календарь месяца в табе «Неделя»: уровни дней, серия и клик по дню', () => {
    const today = localIsoDate();
    const yesterday = shiftIso(today, -1);
    const makeDay = (name: string) => ({
      meals: { Обед: [{ name, qty: 100, kcal: 2000, p: 150, f: 60, c: 200 }] },
    });
    writeDiaryV2({ [yesterday]: makeDay('Вчера'), [today]: makeDay('Сегодня') });

    const { container } = render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Неделя' }));

    const heat = container.querySelector('.nd-monthheat') as HTMLElement;
    expect(heat).toBeTruthy();
    expect(heat.querySelector(`button[data-date="${today}"]`)?.getAttribute('data-level')).toBe('3');
    expect(heat.querySelector(`button[data-date="${yesterday}"]`)?.getAttribute('data-level')).toBe('3');
    expect(heat.textContent).toContain('🔥 2 дн. в цели');
    expect(heat.textContent).toContain('Календарь месяца');

    // Клик по дню переводит на «День» с этой датой
    fireEvent.click(heat.querySelector(`button[data-date="${yesterday}"]`) as HTMLElement);
    expect(container.querySelector('.food-diary')?.getAttribute('data-tab')).toBe('day');
    expect((container.querySelector('.nd-sec-meals') as HTMLElement).textContent).toContain(yesterday);
  });

  it('7. подсказка по весу в табе «Неделя»: плоский вес на массе при соблюдении → +150 ккал', () => {
    const today = localIsoDate();
    const data: Record<string, any> = {};
    for (let i = 0; i < 14; i++) {
      const iso = shiftIso(today, -i);
      data[iso] = { meals: { Обед: [{ name: 'Рацион', qty: 100, kcal: 2000, p: 150, f: 60, c: 200 }] } };
    }
    writeDiaryV2(data);
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([-13, -10, -6, -2].map((off) => ({ date: shiftIso(today, off), weight: 80.0 }))),
    );

    const { container } = render(<NutritionDiary foodEntries={[]} targets={TARGETS} goal="mass" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Неделя' }));

    const hint = container.querySelector('.nd-weighthint') as HTMLElement;
    expect(hint).toBeTruthy();
    expect(hint.textContent).toContain('Подсказка по весу');
    expect(hint.textContent).toContain('+150');
    expect(hint.textContent).toContain('Цель автоматически не меняется');
  });

  it('8. голосовой ввод: interim «Слышу…», нормализация чисел/единиц, фразы с новой строки, стоп, нет движка → ошибка', async () => {
    const stop = vi.fn();
    let captured: any = null;
    speechMock.startDictation.mockImplementation(async (opts: any) => {
      captured = opts;
      return { source: 'web', stop };
    });

    openAddTab();
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
    fireEvent.click(screen.getByLabelText('Текст'));
    const textarea = screen.getByLabelText('Текст для распознавания') as HTMLTextAreaElement;

    fireEvent.click(screen.getByLabelText('Начать голосовой ввод текста'));
    await waitFor(() => {
      expect(screen.getByLabelText('Остановить голосовой ввод')).toBeTruthy();
    });
    expect(speechMock.startDictation).toHaveBeenCalledTimes(1);
    expect(speechMock.startDictation.mock.calls[0][0].lang).toBe('ru-RU');
    // Подсказка формата, пока ничего не распознано
    expect(screen.getByText(/Скажите, например: «Курица двести грамм»/)).toBeTruthy();

    // Промежуточная гипотеза — только строка «Слышу…», в textarea не пишем
    await act(async () => {
      captured.onText('курица двести', false);
    });
    expect(screen.getByText('Слышу: курица двести')).toBeTruthy();
    expect(textarea.value).toBe('');

    // Финал: числа/единицы нормализованы под парсер
    await act(async () => {
      captured.onText('Курица двести грамм', true);
    });
    expect(textarea.value).toBe('Курица 200 г');
    expect(screen.queryByText(/Слышу:/)).toBeNull();

    // Следующая финальная фраза — с новой строки (парсер разбирает построчно)
    await act(async () => {
      captured.onText('творог сто грамм, белки двадцать', true);
    });
    expect(textarea.value).toBe('Курица 200 г\nтворог 100 г, Б 20');

    fireEvent.click(screen.getByLabelText('Остановить голосовой ввод'));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Начать голосовой ввод текста')).toBeTruthy();

    // Нет движка — кнопка не молчит, показывает причину
    speechMock.startDictation.mockResolvedValueOnce(null);
    fireEvent.click(screen.getByLabelText('Начать голосовой ввод текста'));
    await waitFor(() => {
      expect(screen.getByText(/Голос недоступен на этом устройстве/)).toBeTruthy();
    });
  });

  it('9. список покупок из частых продуктов: 3/7 дней, состав, шаринг', async () => {
    const today = localIsoDate();
    const yesterday = shiftIso(today, -1);
    const item = { name: 'Курица', qty: 200, kcal: 330, p: 60, f: 7, c: 0 };
    writeDiaryV2({
      [yesterday]: { meals: { Обед: [{ ...item }] } },
      [today]: { meals: { Обед: [{ ...item }] } },
    });

    openAddTab();
    render(<NutritionDiary foodEntries={[]} targets={TARGETS} />);
    fireEvent.click(screen.getByLabelText('Развернуть частые'));

    fireEvent.click(screen.getByText('🛒 На 3 дня'));
    expect(screen.getByText('Курица — 400 г')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Поделиться списком покупок'));
    await waitFor(() => {
      expect(screen.getByText('📋 Список скопирован')).toBeTruthy();
    });
    expect(shareMock.copyOrShareText).toHaveBeenCalledTimes(1);
    const [sharedText] = shareMock.copyOrShareText.mock.calls[0] as unknown as [string];
    expect(sharedText).toContain('🛒 Список покупок на 3 дн.:');
    expect(sharedText).toContain('Курица — 400 г (×2)');

    // Переключение на 7 дней и сворачивание повторным кликом
    fireEvent.click(screen.getByText('🛒 На 7 дней'));
    expect(screen.getByText('Курица — 400 г')).toBeTruthy();
    fireEvent.click(screen.getByText('🛒 На 7 дней'));
    expect(screen.queryByLabelText('Поделиться списком покупок')).toBeNull();
  });
});
