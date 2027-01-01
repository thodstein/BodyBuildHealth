import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  canScaleLabelToGrams,
  parseNutritionLabel,
  scaleLabelFieldToGrams,
  scaleLabelToGrams,
} from '../nutrition-label-parser';
import { LabelNutritionPanel } from '../LabelNutritionPanel';
import { RecipeCreateModal } from '../RecipeCreateModal';

describe('parseNutritionLabel (RU/EN, 100 г / порция)', () => {
  it('читает RU-этикетку на 100 г: запятая, строки макросов, ккал', () => {
    const label = parseNutritionLabel(
      'Пищевая ценность на 100 г\nБелки 12 г\nЖиры 3,2 г\nУглеводы 14 г\nКалорийность 210 ккал',
    );
    expect(label).toMatchObject({ basis: '100g', kcal: 210, protein: 12, fat: 3.2, carbs: 14 });
    expect(label.satFat).toBeUndefined();
    expect(label.salt).toBeUndefined();
    expect(label.sugar).toBeUndefined();
    expect(label.portionGrams).toBeUndefined();
    expect(label.raw).toHaveLength(5);
    expect(scaleLabelToGrams(label, 150)).toEqual({ kcal: 315, protein: 18, fat: 4.8, carbs: 21 });
  });

  it('переводит кДж в ккал, когда ккал не указаны', () => {
    const label = parseNutritionLabel(
      'Пищевая ценность на 100 г\nЭнергетическая ценность 880 кДж\nБелки 12 г\nЖиры 3,2 г',
    );
    expect(label.basis).toBe('100g');
    expect(label.kcal).toBe(210);
    expect(label.protein).toBe(12);
    expect(label.fat).toBe(3.2);
  });

  it('в строке «880 кДж / 210 ккал» берёт ккал, а не первое число', () => {
    const label = parseNutritionLabel(
      'Пищевая ценность на 100 г\nЭнергетическая ценность 880 кДж / 210 ккал\nБелки 12 г',
    );
    expect(label.kcal).toBe(210);
    expect(label.protein).toBe(12);
  });

  it('читает пару «кДж/ккал»: 1256/300 → 300 ккал, а не 1256', () => {
    const label = parseNutritionLabel(
      'Пищевая ценность на 100 г\nЭнергетическая ценность, кДж/ккал\n1256/300\nБелки 5 г',
    );
    expect(label.kcal).toBe(300);
    expect(label.protein).toBe(5);
  });

  it('читает EN-этикетку Nutrition Facts / Per 100 g', () => {
    const label = parseNutritionLabel(
      'Nutrition Facts\nPer 100 g\nProtein 10 g\nFat 2 g\nCarbohydrates 3.6 g\nEnergy 75 kcal',
    );
    expect(label).toMatchObject({ basis: '100g', kcal: 75, protein: 10, fat: 2, carbs: 3.6 });
  });

  it('насыщенные жиры не подменяют общие жиры; сахар и соль читаются отдельно', () => {
    const label = parseNutritionLabel(
      [
        'Пищевая ценность на 100 г',
        'Насыщенные жиры 1,2 г',
        'Жиры 3,2 г',
        'Сахар 5 г',
        'Соль 0,8 г',
        'Белки 12 г',
        'Углеводы 14 г',
      ].join('\n'),
    );
    expect(label).toMatchObject({
      basis: '100g',
      protein: 12,
      fat: 3.2,
      carbs: 14,
      satFat: 1.2,
      sugar: 5,
      salt: 0.8,
    });
  });

  it('читает таблицу, где подпись и значение на разных строках', () => {
    const label = parseNutritionLabel(
      [
        'Пищевая ценность на 100 г',
        'Белки, г',
        '12,5',
        'Жиры, г',
        '3,2',
        'Углеводы, г',
        '14',
        'Калорийность, ккал',
        '210',
      ].join('\n'),
    );
    expect(label).toMatchObject({ basis: '100g', kcal: 210, protein: 12.5, fat: 3.2, carbs: 14 });
  });

  it('явные нули сохраняются как 0, а не превращаются в пустые поля', () => {
    const label = parseNutritionLabel('Пищевая ценность на 100 г\nБелки 0 г\nЖиры 0 г\nУглеводы 0 г');
    expect(label.protein).toBe(0);
    expect(label.fat).toBe(0);
    expect(label.carbs).toBe(0);
    expect(label.kcal).toBeUndefined();
  });

  it('порция с известной массой: значения хранятся как на этикетке и пересчитываются на граммы', () => {
    const label = parseNutritionLabel(
      'Пищевая ценность на порцию (40 г):\nбелки 4 г\nжиры 5 г\nуглеводы 20 г\n140 ккал',
    );
    expect(label).toMatchObject({
      basis: 'portion',
      portionGrams: 40,
      kcal: 140,
      protein: 4,
      fat: 5,
      carbs: 20,
    });
    expect(canScaleLabelToGrams(label)).toBe(true);
    expect(scaleLabelToGrams(label, 100)).toEqual({ kcal: 350, protein: 10, fat: 12.5, carbs: 50 });
    expect(scaleLabelToGrams(label, 80)).toEqual({ kcal: 280, protein: 8, fat: 10, carbs: 40 });
    expect(scaleLabelFieldToGrams(5, label, 100)).toBe(12.5);
  });

  it('порция без массы: честно не масштабирует и не выдумывает массу из соседних строк', () => {
    const label = parseNutritionLabel(
      'Пищевая ценность в порции\nБелки 24 г\nЖиры 2 г\nУглеводы 3 г\nКалорийность 125 ккал',
    );
    expect(label).toMatchObject({ basis: 'portion', kcal: 125, protein: 24, fat: 2, carbs: 3 });
    expect(label.portionGrams).toBeUndefined();
    expect(canScaleLabelToGrams(label)).toBe(false);
    expect(scaleLabelToGrams(label, 100)).toEqual({ kcal: 0, protein: 0, fat: 0, carbs: 0 });
    expect(scaleLabelFieldToGrams(24, label, 100)).toBeUndefined();
  });

  it('не принимает за массу порции значение соседнего нутриента («Порция: Соль 0,8 г»)', () => {
    const saltAfterPortion = parseNutritionLabel(
      'Пищевая ценность на порцию\nСоль 0,8 г\nБелки 24 г\nЖиры 2 г\nКалорийность 125 ккал',
    );
    expect(saltAfterPortion.basis).toBe('portion');
    expect(saltAfterPortion.portionGrams).toBeUndefined();
    expect(saltAfterPortion.salt).toBe(0.8);
    expect(saltAfterPortion.protein).toBe(24);

    const sugarAfterPortion = parseNutritionLabel('Пищевая ценность на порцию\nСахар 5 г\nБелки 12 г');
    expect(sugarAfterPortion.portionGrams).toBeUndefined();
    expect(sugarAfterPortion.sugar).toBe(5);

    const sugarBeforePortion = parseNutritionLabel('Сахар 5 г (1 порция)\nБелки 12 г');
    expect(sugarBeforePortion.portionGrams).toBeUndefined();
    expect(sugarBeforePortion.sugar).toBe(5);
  });

  it('масса порции понимается в формах «весом 40 г» и «40 г (1 порция)»', () => {
    const withWord = parseNutritionLabel('Пищевая ценность на порцию весом 40 г\nБелки 4 г');
    expect(withWord).toMatchObject({ basis: 'portion', portionGrams: 40, protein: 4 });

    const gramsFirst = parseNutritionLabel('40 г (1 порция)\nБелки 4 г\nЖиры 2 г');
    expect(gramsFirst).toMatchObject({ basis: 'portion', portionGrams: 40, protein: 4, fat: 2 });
  });

  it('мусор и текст без чисел: база unknown, поля пустые, raw сохранён', () => {
    const label = parseNutritionLabel('Состав: молоко, сахар, соль');
    expect(label.basis).toBe('unknown');
    expect(label.kcal).toBeUndefined();
    expect(label.protein).toBeUndefined();
    expect(label.fat).toBeUndefined();
    expect(label.carbs).toBeUndefined();
    expect(label.satFat).toBeUndefined();
    expect(label.salt).toBeUndefined();
    expect(label.sugar).toBeUndefined();
    expect(label.raw).toEqual(['Состав: молоко, сахар, соль']);
    expect(scaleLabelToGrams(label, 100)).toEqual({ kcal: 0, protein: 0, fat: 0, carbs: 0 });
    expect(parseNutritionLabel('').raw).toEqual([]);
  });

  it('значения на 100 г не масштабируются повторно при запросе 100 г', () => {
    const label = parseNutritionLabel('Пищевая ценность на 100 г\nБелки 12 г\nЖиры 3,2 г\nУглеводы 14 г\n210 ккал');
    expect(scaleLabelToGrams(label, 100)).toEqual({ kcal: 210, protein: 12, fat: 3.2, carbs: 14 });
  });

  it('читает пищевые волокна (клетчатку) и долю фруктов/овощей/орехов', () => {
    const label = parseNutritionLabel(
      [
        'Пищевая ценность на 100 г',
        'Белки 12 г',
        'Жиры 3,2 г',
        'Углеводы 14 г',
        'Пищевые волокна 5,2 г',
        'Фрукты/овощи/орехи 45 %',
        'Калорийность 210 ккал',
      ].join('\n'),
    );
    expect(label).toMatchObject({ basis: '100g', fiber: 5.2, fruitsVegNutsPct: 45 });
  });

  it('читает EN-клетчатку (Fibre/Fiber) и проценты фруктов/овощей', () => {
    const label = parseNutritionLabel(
      'Nutrition Facts\nPer 100 g\nProtein 10 g\nFibre 4.2 g\nFruits, vegetables, nuts 40%',
    );
    expect(label).toMatchObject({ basis: '100g', protein: 10, fiber: 4.2, fruitsVegNutsPct: 40 });

    const multiLine = parseNutritionLabel(
      'Пищевая ценность на 100 г\nКлетчатка, г\n3,5\nДоля фруктов, овощей и орехов: 60 %\nБелки 8 г',
    );
    expect(multiLine.fiber).toBe(3.5);
    expect(multiLine.fruitsVegNutsPct).toBe(60);
  });

  it('«фруктоза 15 %» — не фрукты, а без процентов доля не выдумывается', () => {
    const fructose = parseNutritionLabel('Пищевая ценность на 100 г\nФруктоза 15 %\nБелки 5 г');
    expect(fructose.fruitsVegNutsPct).toBeUndefined();
    const noPct = parseNutritionLabel('Пищевая ценность на 100 г\nФрукты и овощи в составе\nБелки 5 г');
    expect(noPct.fruitsVegNutsPct).toBeUndefined();
  });
});

describe('LabelNutritionPanel — вставка этикетки и предпросмотр «Пищевая ценность»', () => {
  afterEach(() => {
    cleanup();
  });

  it('показывает таблицу, пустые поля — «—» (не 0), кнопка отдаёт КБЖУ на 100 г', () => {
    const onApply = vi.fn();
    render(<LabelNutritionPanel onApply={onApply} />);

    const textarea = screen.getByLabelText('Текст этикетки Пищевая ценность');
    const button = screen.getByRole('button', { name: 'Подставить КБЖУ' });
    expect(button).toBeDisabled();
    expect(screen.queryByRole('table')).toBeNull();

    fireEvent.change(textarea, {
      target: {
        value: 'Пищевая ценность на 100 г\nБелки 12 г\nЖиры 3,2 г\nУглеводы 14 г\nКалорийность 210 ккал',
      },
    });

    const table = screen.getByRole('table', { name: 'Пищевая ценность' });
    const rowText = (label: string): string => {
      const row = within(table).getByText(label).closest('tr');
      return row?.textContent ?? '';
    };

    expect(rowText('Калорийность')).toContain('210 ккал');
    expect(rowText('Белки')).toContain('12 г');
    expect(rowText('Жиры')).toContain('3.2 г');
    expect(rowText('Углеводы')).toContain('14 г');
    expect(rowText('Насыщенные жиры')).toContain('—');
    expect(rowText('Сахар')).toContain('—');
    expect(rowText('Соль')).toContain('—');
    expect(rowText('Сахар')).not.toContain('0');

    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith({ kcal: 210, protein: 12, fat: 3.2, carbs: 14 });
  });

  it('нормирует порцию на 100 г и подставляет пересчитанные значения', () => {
    const onApply = vi.fn();
    render(<LabelNutritionPanel onApply={onApply} />);
    fireEvent.change(screen.getByLabelText('Текст этикетки Пищевая ценность'), {
      target: {
        value: 'Пищевая ценность на порцию (40 г):\nбелки 4 г\nжиры 5 г\nуглеводы 20 г\n140 ккал',
      },
    });

    expect(screen.getByText(/пересчитано на 100 г/i)).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Пищевая ценность' });
    const proteinRow = within(table).getByText('Белки').closest('tr');
    const fatRow = within(table).getByText('Жиры').closest('tr');
    const kcalRow = within(table).getByText('Калорийность').closest('tr');
    expect(proteinRow?.textContent).toContain('10 г');
    expect(fatRow?.textContent).toContain('12.5 г');
    expect(kcalRow?.textContent).toContain('350 ккал');

    fireEvent.click(screen.getByRole('button', { name: 'Подставить КБЖУ' }));
    expect(onApply).toHaveBeenCalledWith({ kcal: 350, protein: 10, fat: 12.5, carbs: 50 });
  });

  it('на 100 г показывает бейдж Nutri-Score (ориентир), балл, note и пересчёт из ккал', () => {
    render(<LabelNutritionPanel onApply={() => {}} />);
    fireEvent.change(screen.getByLabelText('Текст этикетки Пищевая ценность'), {
      target: {
        value: [
          'Пищевая ценность на 100 г',
          'Калорийность 500 ккал',
          'Белки 6 г',
          'Жиры 10 г',
          'Насыщенные жиры 5 г',
          'Углеводы 30 г',
          'Сахар 25 г',
          'Соль 1,2 г',
          'Клетчатка 2 г',
          'Фрукты/овощи/орехи 0 %',
        ].join('\n'),
      },
    });
    const block = document.querySelector('[data-nutri-score]');
    expect(block).not.toBeNull();
    expect(block!.getAttribute('data-nutri-score')).toBe('E');
    expect(block!.textContent).toContain('Nutri-Score (ориентир)');
    const badge = block!.querySelector('.label-nut-ns-badge');
    expect(badge).not.toBeNull();
    expect(badge!.textContent).toContain('E');
    expect(badge!.textContent).toContain('22 балла');
    expect(block!.textContent).toContain('не официальный знак Nutri-Score');
    expect(block!.textContent).toContain('из ккал');
  });

  it('при нехватке полей пишет «Недостаточно данных для Nutri-Score» и чего не хватает', () => {
    render(<LabelNutritionPanel onApply={() => {}} />);
    fireEvent.change(screen.getByLabelText('Текст этикетки Пищевая ценность'), {
      target: { value: 'Пищевая ценность на 100 г\nБелки 12 г\nКалорийность 210 ккал' },
    });
    const block = document.querySelector('[data-nutri-score]');
    expect(block).not.toBeNull();
    expect(block!.getAttribute('data-nutri-score')).toBe('insufficient');
    expect(block!.textContent).toContain('Недостаточно данных для Nutri-Score');
    expect(block!.textContent).toContain('Не хватает:');
    expect(block!.textContent).toContain('сахара');
    expect(block!.textContent).toContain('соль');
    expect(block!.textContent).toContain('клетчатка');
    expect(block!.querySelector('.label-nut-ns-badge')).toBeNull();
  });

  it('без базы «на 100 г» (порция) Nutri-Score не считается', () => {
    render(<LabelNutritionPanel onApply={() => {}} />);
    fireEvent.change(screen.getByLabelText('Текст этикетки Пищевая ценность'), {
      target: {
        value:
          'Пищевая ценность на порцию (40 г):\nбелки 4 г\nжиры 5 г\nуглеводы 20 г\nсахар 10 г\nсоль 0,5 г\n140 ккал',
      },
    });
    expect(document.querySelector('[data-nutri-score]')).toBeNull();
  });

  it('текст без КБЖУ: честная ошибка и неактивная кнопка', () => {
    const onApply = vi.fn();
    render(<LabelNutritionPanel onApply={onApply} />);
    fireEvent.change(screen.getByLabelText('Текст этикетки Пищевая ценность'), {
      target: { value: 'Состав: молоко, сахар, соль' },
    });
    expect(screen.getByRole('alert').textContent).toMatch(/Не удалось распознать пищевую ценность/i);
    expect(screen.queryByRole('table')).toBeNull();
    const button = screen.getByRole('button', { name: 'Подставить КБЖУ' });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onApply).not.toHaveBeenCalled();
  });

  it('старый режим OCR-панели (open/loading/draft) продолжает работать', () => {
    const noop = () => {};
    render(
      <LabelNutritionPanel
        open
        loading={false}
        progress={0}
        hint=""
        error=""
        draft={null}
        rawText=""
        barcodeLoading={false}
        onCamera={noop}
        onGallery={noop}
        onClose={noop}
        onFieldChange={noop}
        onSaveToBase={noop}
        onAddToDiary={noop}
        onScanBarcode={noop}
      />,
    );
    expect(screen.getByText('КБЖУ с упаковки')).toBeInTheDocument();
  });
});

const MODAL_RECIPE_JSONLD = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Recipe',
  name: 'Импортированный боул',
  description: 'Рецепт из JSON-LD',
  recipeYield: ['2 порции'],
  prepTime: 'PT20M',
  recipeIngredient: ['200 г курицы', '2 яйца'],
  recipeInstructions: [
    { '@type': 'HowToStep', text: 'Отварить курицу.' },
    { '@type': 'HowToStep', text: 'Добавить яйца.' },
  ],
  nutrition: {
    '@type': 'NutritionInformation',
    calories: '350 kcal',
    proteinContent: '30 g',
    fatContent: '10 g',
    carbohydrateContent: '25 g',
  },
});

const MODAL_RECIPE_HTML = `<html><head><script type="application/ld+json">${MODAL_RECIPE_JSONLD}</script></head><body></body></html>`;

describe('RecipeCreateModal — импорт JSON-LD и КБЖУ из этикетки', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('разбирает JSON-LD, показывает предпросмотр, заполняет форму и сохраняет существующим путём', () => {
    const onClose = vi.fn();
    render(<RecipeCreateModal open onClose={onClose} />);

    fireEvent.change(screen.getByLabelText('JSON-LD или HTML рецепта'), {
      target: { value: MODAL_RECIPE_HTML },
    });
    fireEvent.click(screen.getByRole('button', { name: /Разобрать/i }));

    expect(screen.getByText('Импортированный боул')).toBeInTheDocument();
    expect(screen.getByText('200 г курицы')).toBeInTheDocument();
    expect(screen.getByText('2 яйца')).toBeInTheDocument();
    expect(screen.getByText('Отварить курицу.')).toBeInTheDocument();
    expect(screen.getByText('Добавить яйца.')).toBeInTheDocument();
    expect(screen.getByText(/350 ккал · Б 30 · Ж 10 · У 25/)).toBeInTheDocument();
    expect(screen.getByText(/Выход: 2 порц\./)).toBeInTheDocument();
    expect(screen.getByText(/Время: 20 мин/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Заполнить форму/i }));

    expect(screen.getByLabelText('Название рецепта')).toHaveValue('Импортированный боул');
    expect(screen.getByLabelText('Описание рецепта')).toHaveValue('Рецепт из JSON-LD');
    expect(screen.getByLabelText('Время готовки')).toHaveValue(20);
    expect(screen.getByLabelText('Ккал')).toHaveValue(350);
    expect(screen.getByLabelText('Белки')).toHaveValue(30);
    expect(screen.getByLabelText('Жиры')).toHaveValue(10);
    expect(screen.getByLabelText('Углеводы')).toHaveValue(25);
    expect(screen.getByLabelText('Ингредиент 1: название')).toHaveValue('курицы');
    expect(screen.getByLabelText('Ингредиент 1: граммы')).toHaveValue('200');
    expect(screen.getByLabelText('Ингредиент 2: название')).toHaveValue('яйца');
    expect(screen.getByLabelText('Ингредиент 2: граммы')).toHaveValue('120');
    expect(screen.getByLabelText('Приготовление')).toHaveValue('Отварить курицу.\nДобавить яйца.');

    fireEvent.click(screen.getByRole('button', { name: /Сохранить рецепт/i }));
    expect(onClose).toHaveBeenCalledTimes(1);

    const saved = JSON.parse(localStorage.getItem('he_recipes') || '[]') as Array<Record<string, unknown>>;
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      name: 'Импортированный боул',
      kcal: 350,
      protein: 30,
      fat: 10,
      carbs: 25,
      ingredients: ['курицы 200 г', 'яйца 120 г'],
      instructions: ['Отварить курицу.', 'Добавить яйца.'],
      description: 'Рецепт из JSON-LD',
      prepTimeMin: 20,
    });
  });

  it('переключатель «на всё блюдо» делит КБЖУ на число порций рецепта', () => {
    const totalRecipe = JSON.stringify({
      '@type': 'Recipe',
      name: 'Суп на двоих',
      recipeYield: 2,
      recipeIngredient: ['1 л воды'],
      recipeInstructions: 'Вскипятить.',
      nutrition: { calories: '500 kcal', proteinContent: '40 g', fatContent: '20 g', carbohydrateContent: '30 g' },
    });
    render(<RecipeCreateModal open onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('JSON-LD или HTML рецепта'), { target: { value: totalRecipe } });
    fireEvent.click(screen.getByRole('button', { name: /Разобрать/i }));
    expect(screen.getByText(/500 ккал · Б 40 · Ж 20 · У 30/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /КБЖУ в источнике на всё блюдо/i }));
    expect(screen.getByText(/250 ккал · Б 20 · Ж 10 · У 15/)).toBeInTheDocument();
  });

  it('мусор вместо JSON-LD → честная ошибка без предпросмотра', () => {
    render(<RecipeCreateModal open onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('JSON-LD или HTML рецепта'), {
      target: { value: 'просто текст' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Разобрать/i }));
    expect(screen.getByRole('alert').textContent).toMatch(/не найден блок/i);
    expect(screen.queryByRole('button', { name: /Заполнить форму/i })).toBeNull();
  });

  it('блок «КБЖУ из этикетки» подставляет КБЖУ в поля формы рецепта', () => {
    render(<RecipeCreateModal open onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('Текст этикетки Пищевая ценность'), {
      target: {
        value: 'Пищевая ценность на 100 г\nБелки 20 г\nЖиры 10 г\nУглеводы 30 г\nКалорийность 300 ккал',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Подставить КБЖУ' }));
    expect(screen.getByLabelText('Ккал')).toHaveValue(300);
    expect(screen.getByLabelText('Белки')).toHaveValue(20);
    expect(screen.getByLabelText('Жиры')).toHaveValue(10);
    expect(screen.getByLabelText('Углеводы')).toHaveValue(30);
  });
});
