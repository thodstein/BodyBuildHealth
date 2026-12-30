import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { FoodQuickAddSheet } from '../FoodQuickAddSheet';
import { readDiaryV2, writeDiaryV2, type DiaryData } from '../../NutritionScreen_parts/diary-storage-v2';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';

const DIARY_KEY = 'nutrition_diary_v2';

function seedDiary(data: DiaryData): void {
  writeDiaryV2(data);
}

function block(name: 'text' | 'yesterday' | 'usual' | 'recent'): HTMLElement {
  const el = document.querySelector(`[data-block="${name}"]`);
  if (!el) throw new Error(`Блок ${name} не найден`);
  return el as HTMLElement;
}

function mealButton(name: string): HTMLElement {
  return screen.getByRole('button', { name });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('FoodQuickAddSheet — текст (X-05) и дедуп (R-10)', () => {
  it('«2 яйца, банан, бутерброд»: распознано 2, непонятое честно показано, выбор aria-pressed, запись и повтор без дублей', () => {
    const onCommitted = vi.fn();
    render(<FoodQuickAddSheet onCommitted={onCommitted} />);
    fireEvent.click(mealButton('Завтрак'));
    const ta = screen.getByLabelText('Быстрый ввод еды текстом') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '2 яйца, банан, бутерброд' } });

    const textBlock = block('text');
    expect(within(textBlock).getByText('Распознано: 2')).toBeTruthy();
    expect(textBlock.textContent).toContain('Не распознано: бутерброд');
    const list = within(textBlock).getByRole('list', { name: 'Распознанные продукты' });
    const toggles = within(list).getAllByRole('button');
    expect(toggles).toHaveLength(2);
    expect(toggles.every((b) => b.getAttribute('aria-pressed') === 'true')).toBe(true);

    const banana = within(list).getByRole('button', { name: /Банан/ });
    fireEvent.click(banana);
    expect(banana.getAttribute('aria-pressed')).toBe('false');
    const addOne = within(textBlock).getByRole('button', { name: 'Добавить выбранные (1)' }) as HTMLButtonElement;
    expect(addOne.disabled).toBe(false);
    fireEvent.click(banana);
    expect(banana.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(within(textBlock).getByRole('button', { name: 'Добавить выбранные (2)' }));
    expect(document.body.textContent).toContain('Добавлено: 2 · дублей: 0');
    expect(onCommitted).toHaveBeenCalledWith({ added: 2, duplicates: 0 });
    expect(ta.value).toBe('');

    const today = localIsoDate();
    const items = readDiaryV2()[today]?.meals?.['Завтрак'] || [];
    expect(items).toHaveLength(2);
    expect(items.map((i) => i.name)).toContain('Банан');
    expect(items.some((i) => i.foodId === 'egg_whole')).toBe(true);
    expect(items.some((i) => i.name.includes('бутерброд'))).toBe(false);
    expect(items.every((i) => Number.isFinite(i.kcal) && i.kcal >= 0 && i.p >= 0 && i.f >= 0 && i.c >= 0)).toBe(true);

    // Повторный ввод тех же позиций — дубли, дневник не растёт.
    fireEvent.change(ta, { target: { value: '2 яйца, банан' } });
    fireEvent.click(within(textBlock).getByRole('button', { name: 'Добавить выбранные (2)' }));
    expect(document.body.textContent).toContain('Добавлено: 0 · дублей: 2');
    expect(onCommitted).toHaveBeenLastCalledWith({ added: 0, duplicates: 2 });
    expect(readDiaryV2()[today].meals['Завтрак']).toHaveLength(2);
  });

  it('«в обед курица 200 г»: приём из фразы предлагается кнопкой и пишется в «Обед»', () => {
    render(<FoodQuickAddSheet />);
    fireEvent.click(mealButton('Завтрак'));
    fireEvent.change(screen.getByLabelText('Быстрый ввод еды текстом'), {
      target: { value: 'в обед курица 200 г' },
    });
    const textBlock = block('text');
    expect(textBlock.textContent).toContain('Распознано: 1');
    fireEvent.click(within(textBlock).getByRole('button', { name: 'В тексте «Обед» — выбрать' }));
    expect(mealButton('Обед').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(textBlock).getByRole('button', { name: 'Добавить выбранные (1)' }));

    const diary = readDiaryV2();
    const slot = diary[localIsoDate()]?.meals?.['Обед'] || [];
    expect(slot).toHaveLength(1);
    expect(slot[0].foodId).toBe('chicken_breast');
    expect(slot[0].qty).toBe(200);
  });

  it('непонятный текст: «Добавить выбранные (0)» отключена, дневник не создаётся', () => {
    render(<FoodQuickAddSheet />);
    fireEvent.click(mealButton('Завтрак'));
    fireEvent.change(screen.getByLabelText('Быстрый ввод еды текстом'), {
      target: { value: 'бутерброд с колбасой' },
    });
    const textBlock = block('text');
    expect(textBlock.textContent).toContain('Распознано: 0');
    expect(textBlock.textContent).toContain('Не распознано: бутерброд с колбасой');
    const addBtn = within(textBlock).getByRole('button', { name: 'Добавить выбранные (0)' }) as HTMLButtonElement;
    expect(addBtn.disabled).toBe(true);
    expect(localStorage.getItem(DIARY_KEY)).toBeNull();
  });

  it('слоты «До тренировки» / «После тренировки» пишутся в одноимённые приёмы дневника', () => {
    render(<FoodQuickAddSheet />);
    fireEvent.click(mealButton('После тренировки'));
    expect(mealButton('После тренировки').getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(screen.getByLabelText('Быстрый ввод еды текстом'), {
      target: { value: '100 г творога' },
    });
    const textBlock = block('text');
    expect(textBlock.textContent).toContain('Распознано: 1');
    fireEvent.click(within(textBlock).getByRole('button', { name: 'Добавить выбранные (1)' }));
    const saved = readDiaryV2()[localIsoDate()]?.meals?.['После тренировки'] || [];
    expect(saved).toHaveLength(1);
    expect(saved[0].foodId).toBe('cottage_cheese_5');
    expect(saved[0].qty).toBe(100);
  });
});

describe('FoodQuickAddSheet — «Как вчера»', () => {
  it('показывает вчерашний приём, переносит выбранные позиции сегодня; для другого приёма честно «нет»', () => {
    const today = localIsoDate();
    const yesterday = shiftIsoDate(today, -1);
    seedDiary({
      [yesterday]: {
        meals: {
          Обед: [
            { name: 'Гречка (вареная)', kcal: 220, p: 8, f: 2, c: 45, qty: 200, foodId: 'buckwheat' },
            { name: 'Куриная грудка (вареная)', kcal: 330, p: 62, f: 7.2, c: 0, qty: 200, foodId: 'chicken_breast' },
          ],
        },
      },
    });
    render(<FoodQuickAddSheet />);
    fireEvent.click(mealButton('Обед'));

    const yesterdayBlock = block('yesterday');
    expect(yesterdayBlock.textContent).toContain('Гречка (вареная)');
    expect(yesterdayBlock.textContent).toContain('Куриная грудка (вареная)');
    const list = within(yesterdayBlock).getByRole('list', { name: 'Вчерашний приём' });
    expect(within(list).getAllByRole('button')).toHaveLength(2);

    // Снимаем выбор курицы — добавится только гречка.
    fireEvent.click(within(list).getByRole('button', { name: /Куриная грудка/ }));
    fireEvent.click(within(yesterdayBlock).getByRole('button', { name: 'Добавить как вчера (1)' }));
    expect(document.body.textContent).toContain('Добавлено: 1 · дублей: 0');
    const saved = readDiaryV2()[today]?.meals?.['Обед'] || [];
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ name: 'Гречка (вареная)', qty: 200, kcal: 220, foodId: 'buckwheat' });

    // Ужина вчера не было — честное сообщение, а не пустой список.
    fireEvent.click(mealButton('Ужин'));
    expect(block('yesterday').textContent).toContain('Вчера этого приёма нет');
    expect(block('yesterday').textContent).toContain('Вчера были: Обед');
  });
});

describe('FoodQuickAddSheet — «Обычно вместе»', () => {
  it('2 дня с одним приёмом → шаблон с basedOnDays=2 и добавление; 1 день — честное пустое состояние', () => {
    const today = localIsoDate();
    const d1 = shiftIsoDate(today, -1);
    const d2 = shiftIsoDate(today, -2);
    const day = {
      meals: {
        Ужин: [
          { name: 'Творог 5%', kcal: 121, p: 16, f: 5, c: 3, qty: 200, foodId: 'cottage_cheese_5' },
          { name: 'Яблоко', kcal: 94, p: 0.5, f: 0.3, c: 25, qty: 180, foodId: 'apple' },
        ],
      },
    };
    seedDiary({ [d1]: day, [d2]: day });
    render(<FoodQuickAddSheet />);
    fireEvent.click(mealButton('Ужин'));

    const usualBlock = block('usual');
    expect(usualBlock.textContent).toContain('за 14 дней (2 дн.)');
    expect(usualBlock.textContent).toContain('Творог 5%');
    expect(usualBlock.textContent).toContain('Яблоко');
    expect(usualBlock.textContent).toContain('· 2 дн.');
    fireEvent.click(within(usualBlock).getByRole('button', { name: 'Добавить обычные (2)' }));
    expect(document.body.textContent).toContain('Добавлено: 2 · дублей: 0');
    const saved = readDiaryV2()[today]?.meals?.['Ужин'] || [];
    expect(saved).toHaveLength(2);
    expect(saved.map((i) => i.name).sort()).toEqual(['Творог 5%', 'Яблоко'].sort());

    cleanup();
    localStorage.clear();
    seedDiary({ [d1]: day });
    render(<FoodQuickAddSheet />);
    fireEvent.click(mealButton('Ужин'));
    expect(block('usual').textContent).toContain('Обычных приёмов пока нет');
  });
});

describe('FoodQuickAddSheet — «Повторить недавнее» (Eat again)', () => {
  it('вчерашний продукт есть в списке, старше 7 дней — нет, дубли по ключу схлопываются, добавление сегодня', () => {
    const today = localIsoDate();
    const yesterday = shiftIsoDate(today, -1);
    const day2 = shiftIsoDate(today, -2);
    const old = shiftIsoDate(today, -8);
    seedDiary({
      [yesterday]: {
        meals: {
          Обед: [
            { name: 'Лосось атлантический', kcal: 208, p: 20, f: 13, c: 0, qty: 100, foodId: 'salmon_atlantic' },
            { name: 'Рис (вареный)', kcal: 130, p: 2.7, f: 0.3, c: 28, qty: 150, foodId: 'rice_cooked' },
          ],
        },
      },
      [day2]: {
        meals: {
          Обед: [{ name: 'Лосось атлантический', kcal: 208, p: 20, f: 13, c: 0, qty: 100, foodId: 'salmon_atlantic' }],
        },
      },
      [old]: {
        meals: {
          Обед: [{ name: 'Старый продукт', kcal: 100, p: 1, f: 1, c: 1, qty: 100, foodId: 'old_food' }],
        },
      },
    });
    render(<FoodQuickAddSheet />);
    fireEvent.click(mealButton('Обед'));

    const recentBlock = block('recent');
    const list = within(recentBlock).getByRole('list', { name: 'Недавние продукты' });
    const buttons = within(list).getAllByRole('button');
    expect(buttons).toHaveLength(2);
    expect(recentBlock.textContent).toContain('Лосось атлантический');
    expect(recentBlock.textContent).toContain('Рис (вареный)');
    expect(recentBlock.textContent).not.toContain('Старый продукт');
    // Свежее — первым: вчерашний приём раньше позавчерашнего дубля.
    expect(buttons[0].textContent).toContain('Лосось атлантический');
    expect(buttons[1].textContent).toContain('Рис (вареный)');

    fireEvent.click(buttons[1]);
    fireEvent.click(within(recentBlock).getByRole('button', { name: 'Добавить недавние (1)' }));
    expect(document.body.textContent).toContain('Добавлено: 1 · дублей: 0');
    const saved = readDiaryV2()[today]?.meals?.['Обед'] || [];
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      name: 'Лосось атлантический',
      foodId: 'salmon_atlantic',
      qty: 100,
      kcal: 208,
    });
  });
});

describe('FoodQuickAddSheet — квота, пустое состояние, подсказка', () => {
  it('квота localStorage → «хранилище переполнено», дневник не изменён, текст не очищен', () => {
    const onCommitted = vi.fn();
    render(<FoodQuickAddSheet onCommitted={onCommitted} />);
    fireEvent.click(mealButton('Завтрак'));
    const ta = screen.getByLabelText('Быстрый ввод еды текстом') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '2 яйца, банан' } });

    const original = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === DIARY_KEY) throw new DOMException('quota', 'QuotaExceededError');
      original(key, value);
    });
    try {
      fireEvent.click(within(block('text')).getByRole('button', { name: 'Добавить выбранные (2)' }));
      expect(document.body.textContent).toContain('Не удалось сохранить: хранилище переполнено');
      expect(localStorage.getItem(DIARY_KEY)).toBeNull();
      expect(onCommitted).not.toHaveBeenCalled();
      expect(ta.value).toBe('2 яйца, банан');
      expect(within(block('text')).getByText('Распознано: 2')).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it('read-back провал (write прошёл, но запись не читается) → честная ошибка записи, позиция не добавлена', () => {
    const onCommitted = vi.fn();
    render(<FoodQuickAddSheet onCommitted={onCommitted} />);
    fireEvent.click(mealButton('Завтрак'));
    const ta = screen.getByLabelText('Быстрый ввод еды текстом') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '2 яйца, банан' } });

    const original = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      // Пишем «в никуда»: без исключения и без сохранения — read-back не найдёт позиции.
      if (key === DIARY_KEY) return;
      original(key, value);
    });
    try {
      fireEvent.click(within(block('text')).getByRole('button', { name: 'Добавить выбранные (2)' }));
      expect(screen.getByRole('status').textContent).toContain(
        'Не удалось сохранить: запись в дневник не подтвердилась',
      );
      expect(document.body.textContent).not.toContain('Добавлено: 2');
      expect(onCommitted).not.toHaveBeenCalled();
      expect(localStorage.getItem(DIARY_KEY)).toBeNull();
      expect(readDiaryV2()[localIsoDate()]).toBeUndefined();
      expect(ta.value).toBe('2 яйца, банан');
      expect(within(block('text')).getByText('Распознано: 2')).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it('пустой дневник: честные пустые состояния, 6 чипов приёма, один выбран, подсказка про штрихкод/OFF', () => {
    const { container } = render(<FoodQuickAddSheet />);
    expect(container.querySelector('[data-block="text"]')).not.toBeNull();
    expect(block('yesterday').textContent).toContain('Вчерашних записей нет');
    expect(block('usual').textContent).toContain('Обычных приёмов пока нет');
    expect(block('recent').textContent).toContain('Недавних продуктов нет');

    const group = screen.getByRole('group', { name: 'Приём пищи для быстрого ввода' });
    const chips = within(group).getAllByRole('button');
    expect(chips).toHaveLength(6);
    expect(chips.map((c) => c.textContent)).toEqual([
      'Завтрак',
      'Обед',
      'Ужин',
      'Перекус',
      'До тренировки',
      'После тренировки',
    ]);
    expect(chips.filter((c) => c.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
    // Никаких нативных checkbox/select в разметке.
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.querySelector('select')).toBeNull();

    const bodyText = (document.body.textContent || '').replace(/\s+/g, ' ');
    expect(bodyText).toContain(
      'Штрихкод, Open Food Facts, Nutri-Score/NOVA — в дневнике питания: Добавить → Штрихкод (сканирование/ручной ввод)',
    );
  });
});
