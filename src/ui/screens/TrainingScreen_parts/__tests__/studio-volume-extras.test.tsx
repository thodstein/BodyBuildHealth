import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import {
  DEFAULT_BAR_KG,
  DEFAULT_PLATE_KG,
  FractionalVolumeCard,
  PROGRESSION_ACTION_LABELS,
  PROGRESSION_PRESET_LABELS,
  PlatePreview,
  ProgressionCard,
  WeightPickerSheet,
  derivePlatesPerSide,
  formatPlatesPerSide,
  fractionalEffectiveSets,
  fractionalZoneStatus,
  roundToStep,
  type FractionalVolumeRow,
  type ProgressionCardProps,
} from '../StudioVolumeExtras';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

/* ── roundToStep ────────────────────────────────────────────────────────── */

describe('roundToStep — округление веса к шагу', () => {
  it('округляет к ближайшему шагу и не уходит ниже нуля', () => {
    expect(roundToStep(100, 2.5)).toBe(100);
    expect(roundToStep(60, 2.5)).toBe(60);
    expect(roundToStep(63.1, 2.5)).toBe(62.5);
    expect(roundToStep(63.8, 2.5)).toBe(65);
    expect(roundToStep(61.2, 5)).toBe(60);
    expect(roundToStep(62.5, 5)).toBe(65);
    expect(roundToStep(-10, 2.5)).toBe(0);
    expect(roundToStep(-0.1, 2.5)).toBe(0);
    expect(roundToStep(0, 2.5)).toBe(0);
    expect(roundToStep(0.3, 0.1)).toBe(0.3);
  });

  it('при невалидном шаге возвращает вес, при невалидном весе — 0', () => {
    expect(roundToStep(61.3, 0)).toBe(61.3);
    expect(roundToStep(61.3, -2.5)).toBe(61.3);
    expect(roundToStep(61.3, Number.NaN)).toBe(61.3);
    expect(roundToStep(Number.NaN, 2.5)).toBe(0);
    expect(roundToStep(-4.2, 0)).toBe(0);
  });
});

/* ── FractionalVolumeCard ───────────────────────────────────────────────── */

const VOLUME_ROWS: FractionalVolumeRow[] = [
  { muscle: 'chest', label: 'Грудь', directSets: 10, secondarySets: 2, mev: 12, mav: 16, mrv: 22 },
  { muscle: 'triceps', label: 'Трицепс', directSets: 8, secondarySets: 4, mev: 6, mav: 8, mrv: 10 },
  { muscle: 'glutes', label: 'Ягодицы', directSets: 4 },
  { muscle: 'calves', label: 'Икры', directSets: 1, secondarySets: 0, mev: 4, mav: 8, mrv: 12 },
];

function rowByName(name: string): HTMLElement {
  const cell = screen.getByText(name);
  const tr = cell.closest('tr');
  if (!tr) throw new Error(`Не найдена строка таблицы для «${name}»`);
  return tr;
}

function cellText(row: HTMLElement, label: string): string {
  return row.querySelector(`td[data-label="${label}"]`)?.textContent?.trim() || '';
}

describe('FractionalVolumeCard — дробный объём', () => {
  it('в полном режиме показывает прямые/вторичные/полный объём, ZoneBar и текстовые статусы зон', () => {
    const { container } = render(<FractionalVolumeCard rows={VOLUME_ROWS} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Дробный объём' })).toBeInTheDocument();
    const fullTab = screen.getByRole('tab', { name: 'Полный объём' });
    const effTab = screen.getByRole('tab', { name: 'Эффективный' });
    expect(fullTab).toHaveAttribute('aria-selected', 'true');
    expect(effTab).toHaveAttribute('aria-selected', 'false');

    expect(screen.getByText(/secondary sets считаются как 0\.5/)).toBeInTheDocument();
    expect(screen.getByText('secondary 0.5 · volume-canonical')).toBeInTheDocument();

    const table = screen.getByRole('table', { name: 'Дробный объём по мышцам' });
    expect(within(table).getByRole('columnheader', { name: 'Мышца' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Прямые' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Вторичные' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Полный' })).toBeInTheDocument();
    expect(within(table).queryByRole('columnheader', { name: 'Эффективный' })).toBeNull();

    const chest = rowByName('Грудь');
    expect(cellText(chest, 'Прямые')).toBe('10');
    expect(cellText(chest, 'Вторичные')).toBe('2');
    expect(cellText(chest, 'Полный')).toBe('12');
    expect(within(chest).getByText('в зоне MEV–MAV')).toBeInTheDocument();
    expect(
      within(chest).getByRole('img', { name: /^Грудь \(в зоне MEV–MAV, полный объём\): 12$/ }),
    ).toBeInTheDocument();
    expect(chest.querySelector('.tstudio-status-tag')?.getAttribute('data-tone')).toBe('ok');

    const triceps = rowByName('Трицепс');
    expect(cellText(triceps, 'Прямые')).toBe('8');
    expect(cellText(triceps, 'Вторичные')).toBe('4');
    expect(cellText(triceps, 'Полный')).toBe('12');
    expect(within(triceps).getByText('выше MRV')).toBeInTheDocument();
    expect(within(triceps).getByRole('img', { name: /^Трицепс \(выше MRV, полный объём\): 12$/ })).toBeInTheDocument();
    expect(triceps.querySelector('.tstudio-status-tag')?.getAttribute('data-tone')).toBe('danger');

    const glutes = rowByName('Ягодицы');
    expect(cellText(glutes, 'Прямые')).toBe('4');
    expect(cellText(glutes, 'Вторичные')).toBe('0');
    expect(cellText(glutes, 'Полный')).toBe('4');
    expect(within(glutes).getByText('нет ориентиров')).toBeInTheDocument();
    expect(within(glutes).queryByRole('img')).toBeNull();
    expect(glutes.querySelector('.tstudio-status-tag')?.getAttribute('data-tone')).toBe('neutral');

    const calves = rowByName('Икры');
    expect(cellText(calves, 'Полный')).toBe('1');
    expect(within(calves).getByText('ниже MEV')).toBeInTheDocument();
    expect(calves.querySelector('.tstudio-status-tag')?.getAttribute('data-tone')).toBe('warn');

    const total = screen.getByRole('group', { name: 'Итог по объёму' });
    expect(within(total).getByText('Полный объём')).toBeInTheDocument();
    expect(within(total).getByText('29')).toBeInTheDocument();
    expect(within(total).getByText('23')).toBeInTheDocument();
    expect(within(total).getByText('6')).toBeInTheDocument();
    expect(within(total).getByText('Мышц')).toBeInTheDocument();
    expect(within(total).getByText('4')).toBeInTheDocument();
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('переключение на эффективный объём меняет числа строк, итог и статусы зон', () => {
    render(<FractionalVolumeCard rows={VOLUME_ROWS} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Эффективный' }));

    expect(screen.getByRole('tab', { name: 'Эффективный' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Полный объём' })).toHaveAttribute('aria-selected', 'false');

    const table = screen.getByRole('table', { name: 'Дробный объём по мышцам' });
    expect(within(table).getByRole('columnheader', { name: 'Эффективный' })).toBeInTheDocument();
    expect(within(table).queryByRole('columnheader', { name: 'Полный' })).toBeNull();

    const chest = rowByName('Грудь');
    expect(cellText(chest, 'Прямые')).toBe('10');
    expect(cellText(chest, 'Вторичные')).toBe('2');
    expect(cellText(chest, 'Эффективный')).toBe('11');
    expect(within(chest).getByText('ниже MEV')).toBeInTheDocument();
    expect(within(chest).queryByText('в зоне MEV–MAV')).toBeNull();
    expect(within(chest).getByRole('img', { name: /^Грудь \(ниже MEV, эффективный объём\): 11$/ })).toBeInTheDocument();

    const triceps = rowByName('Трицепс');
    expect(cellText(triceps, 'Эффективный')).toBe('10');
    expect(within(triceps).getByText('в зоне MAV–MRV')).toBeInTheDocument();

    const glutes = rowByName('Ягодицы');
    expect(cellText(glutes, 'Эффективный')).toBe('4');
    expect(within(glutes).getByText('нет ориентиров')).toBeInTheDocument();

    const calves = rowByName('Икры');
    expect(cellText(calves, 'Эффективный')).toBe('1');
    expect(within(calves).getByText('ниже MEV')).toBeInTheDocument();

    const total = screen.getByRole('group', { name: 'Итог по объёму' });
    expect(within(total).getByText('Эффективный объём')).toBeInTheDocument();
    expect(within(total).getByText('26')).toBeInTheDocument();
    expect(within(total).queryByText('29')).toBeNull();
    expect(within(total).getByText('23')).toBeInTheDocument();
    expect(within(total).getByText('6')).toBeInTheDocument();
  });

  it('initialMode="effective" сразу открывает эффективный учёт', () => {
    render(<FractionalVolumeCard rows={VOLUME_ROWS} initialMode="effective" />);
    expect(screen.getByRole('tab', { name: 'Эффективный' })).toHaveAttribute('aria-selected', 'true');
    const total = screen.getByRole('group', { name: 'Итог по объёму' });
    expect(within(total).getByText('26')).toBeInTheDocument();
    expect(cellText(rowByName('Грудь'), 'Эффективный')).toBe('11');
  });

  it('пустой список показывает «Нет строк объёма» и не рисует таблицу/итог', () => {
    render(<FractionalVolumeCard rows={[]} title="Неделя 3" />);
    expect(screen.getByRole('heading', { level: 2, name: 'Неделя 3' })).toBeInTheDocument();
    expect(screen.getByText('Нет строк объёма')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Итог по объёму' })).toBeNull();
  });

  it('кнопка «Как считается объём» появляется только с onExplain и вызывает колбэк', () => {
    const onExplain = vi.fn();
    const { rerender } = render(<FractionalVolumeCard rows={VOLUME_ROWS} onExplain={onExplain} />);
    fireEvent.click(screen.getByRole('button', { name: 'Как считается объём' }));
    expect(onExplain).toHaveBeenCalledTimes(1);

    rerender(<FractionalVolumeCard rows={VOLUME_ROWS} />);
    expect(screen.queryByRole('button', { name: 'Как считается объём' })).toBeNull();
  });

  it('чистые помощники считают эффективный объём и текстовый статус зоны', () => {
    expect(fractionalEffectiveSets({ directSets: 10, secondarySets: 5 })).toBe(12.5);
    expect(fractionalEffectiveSets({ directSets: 10 })).toBe(10);
    expect(fractionalZoneStatus(11, { mev: 12, mav: 16, mrv: 22 })).toEqual({
      label: 'ниже MEV',
      tone: 'warn',
    });
    expect(fractionalZoneStatus(14, { mev: 12, mav: 16, mrv: 22 })).toEqual({
      label: 'в зоне MEV–MAV',
      tone: 'ok',
    });
    expect(fractionalZoneStatus(18, { mev: 12, mav: 16, mrv: 22 })).toEqual({
      label: 'в зоне MAV–MRV',
      tone: 'warn',
    });
    expect(fractionalZoneStatus(23, { mev: 12, mav: 16, mrv: 22 })).toEqual({
      label: 'выше MRV',
      tone: 'danger',
    });
    expect(fractionalZoneStatus(4, {})).toEqual({ label: 'нет ориентиров', tone: 'neutral' });
  });
});

/* ── WeightPickerSheet ──────────────────────────────────────────────────── */

describe('WeightPickerSheet — выбор рабочего веса', () => {
  it('при open=false ничего не рендерит', () => {
    const { container } = render(
      <WeightPickerSheet open={false} onClose={vi.fn()} exerciseName="Присед" currentKg={100} onPick={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('показывает упражнение и текущий вес; шаг по умолчанию 2.5 кг, «Выбрать» отдаёт выбранный вес', () => {
    const onPick = vi.fn();
    const onClose = vi.fn();
    render(
      <WeightPickerSheet open onClose={onClose} exerciseName="Присед со штангой" currentKg={60} onPick={onPick} />,
    );

    expect(screen.getByRole('dialog', { name: 'Выбор рабочего веса' })).toBeInTheDocument();
    expect(screen.getByText('Присед со штангой')).toBeInTheDocument();
    expect(screen.queryByText(/Профиль зала:/)).toBeNull();
    expect(screen.getByText('60')).toBeInTheDocument();
    expect(screen.getByText(/задаются в профиле зала/)).toBeInTheDocument();

    const input = screen.getByRole('spinbutton', { name: 'Рабочий вес' });
    expect(input).toHaveValue(60);

    fireEvent.click(screen.getByRole('button', { name: 'Рабочий вес: увеличить' }));
    expect(input).toHaveValue(62.5);
    fireEvent.click(screen.getByRole('button', { name: 'Рабочий вес: уменьшить' }));
    expect(input).toHaveValue(60);
    fireEvent.click(screen.getByRole('button', { name: 'Рабочий вес: уменьшить' }));
    expect(input).toHaveValue(57.5);

    fireEvent.click(screen.getByRole('button', { name: 'Выбрать' }));
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith(57.5);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Текущий' }));
    expect(input).toHaveValue(60);
    fireEvent.click(screen.getByRole('button', { name: 'Выбрать' }));
    expect(onPick).toHaveBeenLastCalledWith(60);
  });

  it('показывает профиль зала и считает быстрые ±% от текущего веса', () => {
    const onPick = vi.fn();
    render(
      <WeightPickerSheet
        open
        onClose={vi.fn()}
        exerciseName="Жим лёжа"
        currentKg={100}
        stepKg={2.5}
        profileName="Зал у дома"
        onPick={onPick}
      />,
    );
    expect(screen.getByText('Профиль зала: Зал у дома')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '−5%' }));
    expect(screen.getByRole('spinbutton', { name: 'Рабочий вес' })).toHaveValue(95);
    fireEvent.click(screen.getByRole('button', { name: 'Выбрать' }));
    expect(onPick).toHaveBeenLastCalledWith(95);

    fireEvent.click(screen.getByRole('button', { name: '+10%' }));
    expect(screen.getByRole('spinbutton', { name: 'Рабочий вес' })).toHaveValue(105);
    fireEvent.click(screen.getByRole('button', { name: 'Выбрать' }));
    expect(onPick).toHaveBeenLastCalledWith(105);
    expect(onPick).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: '−10%' }));
    expect(screen.getByRole('spinbutton', { name: 'Рабочий вес' })).toHaveValue(95);
  });

  it('закрывается кнопкой «Закрыть» и Escape; «Профиль зала» вызывает onOpenGymProfile', () => {
    const onClose = vi.fn();
    const onOpenGymProfile = vi.fn();
    const { rerender } = render(
      <WeightPickerSheet
        open
        onClose={onClose}
        exerciseName="Присед"
        currentKg={80}
        onPick={vi.fn()}
        onOpenGymProfile={onOpenGymProfile}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Профиль зала' }));
    expect(onOpenGymProfile).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);

    rerender(<WeightPickerSheet open onClose={onClose} exerciseName="Присед" currentKg={80} onPick={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Профиль зала' })).toBeNull();
  });

  it('не допускает отрицательный вес: при нуле минус-кнопки и +% отключены', () => {
    render(<WeightPickerSheet open onClose={vi.fn()} exerciseName="Планка" currentKg={0} onPick={vi.fn()} />);
    expect(screen.getByRole('button', { name: '−10%' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '−5%' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '+5%' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Рабочий вес: увеличить' }));
    expect(screen.getByRole('spinbutton', { name: 'Рабочий вес' })).toHaveValue(2.5);
    expect(screen.getByRole('button', { name: '−10%' })).toBeDisabled();
  });
});

/* ── ProgressionCard ────────────────────────────────────────────────────── */

const DECISION: ProgressionCardProps['decision'] = {
  action: 'increase',
  weightKg: 82.5,
  sets: 4,
  reps: 8,
  reason: 'Все подходы выполнены в верхней границе диапазона — добавляем шаг.',
  matchedRuleName: 'Линейная +2.5 кг',
};

describe('ProgressionCard — умная прогрессия', () => {
  it('рендерит заголовок, решение, метрики, причину и правило', () => {
    render(
      <ProgressionCard
        decision={DECISION}
        preset="linear"
        onPresetChange={vi.fn()}
        onApply={vi.fn()}
        inputSummary="Прошлый раз: 80 кг × 8 × 3"
      />,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'Умная прогрессия' })).toBeInTheDocument();
    expect(screen.getByText('82,5')).toBeInTheDocument();
    expect(screen.getByText('кг')).toBeInTheDocument();
    expect(screen.getByText(PROGRESSION_ACTION_LABELS.increase)).toBeInTheDocument();
    expect(screen.getByText(DECISION.reason)).toBeInTheDocument();

    const metrics = screen.getByRole('group', { name: 'Параметры следующей тренировки' });
    expect(within(metrics).getByText('Подходы')).toBeInTheDocument();
    expect(within(metrics).getByText('4')).toBeInTheDocument();
    expect(within(metrics).getByText('Повторы')).toBeInTheDocument();
    expect(within(metrics).getByText('8')).toBeInTheDocument();

    expect(screen.getByText('Правило: Линейная +2.5 кг')).toBeInTheDocument();
    const summary = screen.getByText('Прошлый раз: 80 кг × 8 × 3');
    expect(summary.className).toContain('tstudio-small');
    expect(summary.className).toContain('tstudio-muted');
  });

  it('селектор пресетов — вкладки-подчёркивания с русскими метками и колбэком', () => {
    const onPresetChange = vi.fn();
    render(<ProgressionCard decision={DECISION} preset="linear" onPresetChange={onPresetChange} />);

    expect(screen.getByRole('tab', { name: 'Линейная' })).toHaveAttribute('aria-selected', 'true');
    for (const label of Object.values(PROGRESSION_PRESET_LABELS)) {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Двойная' }));
    expect(onPresetChange).toHaveBeenCalledWith('double');
    fireEvent.click(screen.getByRole('tab', { name: '+время' }));
    expect(onPresetChange).toHaveBeenLastCalledWith('add_time');
    fireEvent.click(screen.getByRole('tab', { name: 'Greyskull' }));
    expect(onPresetChange).toHaveBeenLastCalledWith('greyskull');
    fireEvent.click(screen.getByRole('tab', { name: 'Тройная' }));
    expect(onPresetChange).toHaveBeenLastCalledWith('triple');
  });

  it('для каждого действия ставит свой тон StatusTag и метку', () => {
    const expectedTone: Record<ProgressionCardProps['decision']['action'], string> = {
      increase: 'ok',
      keep: 'neutral',
      reduce: 'warn',
      deload: 'danger',
    };
    const { container, rerender } = render(
      <ProgressionCard decision={DECISION} preset="double" onPresetChange={vi.fn()} />,
    );
    for (const action of Object.keys(expectedTone) as ProgressionCardProps['decision']['action'][]) {
      rerender(<ProgressionCard decision={{ ...DECISION, action }} preset="double" onPresetChange={vi.fn()} />);
      const tag = container.querySelector('.tstudio-status-tag');
      expect(tag?.textContent).toBe(PROGRESSION_ACTION_LABELS[action]);
      expect(tag?.getAttribute('data-tone')).toBe(expectedTone[action]);
    }
  });

  it('null matchedRuleName даёт «Правило: не подобрано» и не печатает null', () => {
    render(
      <ProgressionCard
        decision={{ ...DECISION, action: 'deload', reason: '', matchedRuleName: null }}
        preset="triple"
        onPresetChange={vi.fn()}
      />,
    );
    expect(screen.getByText('Правило: не подобрано')).toBeInTheDocument();
    expect(screen.queryByText(/null/)).toBeNull();
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText(PROGRESSION_ACTION_LABELS.deload)).toBeInTheDocument();
  });

  it('«Применить к строке» появляется только с onApply и вызывает колбэк', () => {
    const onApply = vi.fn();
    const { rerender } = render(
      <ProgressionCard decision={DECISION} preset="linear" onPresetChange={vi.fn()} onApply={onApply} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Применить к строке' }));
    expect(onApply).toHaveBeenCalledTimes(1);

    rerender(<ProgressionCard decision={DECISION} preset="linear" onPresetChange={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Применить к строке' })).toBeNull();
  });
});

/* ── PlatePreview ───────────────────────────────────────────────────────── */

describe('PlatePreview — превью блинов', () => {
  it('жадный подбор блинов: крупные первыми, остаток не добирается', () => {
    expect(DEFAULT_BAR_KG).toBe(20);
    expect(DEFAULT_PLATE_KG).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
    expect(derivePlatesPerSide(100, 20)).toEqual([25, 15]);
    expect(derivePlatesPerSide(102.5, 20)).toEqual([25, 15, 1.25]);
    expect(derivePlatesPerSide(102, 20)).toEqual([25, 15]);
    expect(derivePlatesPerSide(145, 20)).toEqual([25, 25, 10, 2.5]);
    expect(derivePlatesPerSide(20, 20)).toEqual([]);
    expect(derivePlatesPerSide(15, 20)).toEqual([]);
    expect(formatPlatesPerSide([20, 20, 5])).toBe('2×20 + 5');
    expect(formatPlatesPerSide([])).toBe('нет');
  });

  it('рисует SVG с role="img", aria-label и текстом; блины выводятся по обеим сторонам', () => {
    const text = 'Гриф 20 кг · блины на сторону: 25 + 15';
    const { container } = render(<PlatePreview weightKg={100} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    const img = screen.getByRole('img', { name: text });
    expect(img.tagName.toLowerCase()).toBe('svg');
    expect(container.querySelectorAll('.tstudio-volume-plate').length).toBe(4);
  });

  it('учитывает явные platesPerSide, barKg и unit; пустой набор — «нет»', () => {
    const { rerender } = render(<PlatePreview weightKg={100} platesPerSide={[20, 20, 5]} barKg={15} />);
    const custom = 'Гриф 15 кг · блины на сторону: 2×20 + 5';
    expect(screen.getByText(custom)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: custom })).toBeInTheDocument();

    rerender(<PlatePreview weightKg={15} barKg={15} />);
    const none = 'Гриф 15 кг · блины на сторону: нет';
    expect(screen.getByText(none)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: none })).toBeInTheDocument();

    rerender(<PlatePreview weightKg={20} barKg={20} unit="lb" />);
    expect(screen.getByText('Гриф 20 lb · блины на сторону: нет')).toBeInTheDocument();
  });
});
