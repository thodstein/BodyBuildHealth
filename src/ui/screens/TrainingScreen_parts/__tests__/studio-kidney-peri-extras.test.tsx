import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import {
  KidneyHeatmap,
  PeriMealSuggestions,
  SupplementTimeline,
  WhatIfSliders,
  type KidneyHeatmapProps,
  type PeriMealSuggestionsProps,
  type SupplementTimelineProps,
  type WhatIfSlidersProps,
} from '../StudioKidneyPeriExtras';
import { EXPLAIN_LIBRARY } from '../StudioExplainSheet';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

/* ── KidneyHeatmap ─────────────────────────────────────────────────────── */

const GFR_ROWS = ['G1', 'G2', 'G3', 'G4', 'G5'] as const;
const ALBUMINURIA_COLS = ['A1', 'A2', 'A3'] as const;

function makeKidneyCells(): KidneyHeatmapProps['cells'] {
  return GFR_ROWS.flatMap((gfr, gi) =>
    ALBUMINURIA_COLS.map((albuminuria, ai) => {
      const active = gfr === 'G2' && albuminuria === 'A2';
      let risk: KidneyHeatmapProps['cells'][number]['risk'] = 'low';
      if (active) risk = 'very_high';
      else if (gfr === 'G3' && albuminuria === 'A2') risk = 'moderate';
      else if (gfr === 'G4' && albuminuria === 'A3') risk = 'high';
      return {
        gfrCategory: gfr,
        albuminuria,
        label: `${gfr} ${albuminuria}`,
        risk,
        active: active && gi === 1 && ai === 1,
      };
    }),
  );
}

describe('KidneyHeatmap — сетка KDIGO', () => {
  it('рендерит 5×3 ячеек, заголовки строк/колонок, подписи риска и активную ячейку текстом', () => {
    const cells = makeKidneyCells();
    const { container } = render(<KidneyHeatmap cells={cells} gfrLabel="СКФ" albuminuriaLabel="Альбуминурия" />);

    expect(screen.getByRole('table', { name: /Сетка KDIGO 2024/ })).toBeInTheDocument();
    expect(container.querySelectorAll('.tstudio-kidney-cell')).toHaveLength(15);
    expect(screen.getAllByRole('cell')).toHaveLength(15);
    expect(container.querySelectorAll('.tstudio-kidney-risk')).toHaveLength(15);

    for (const gfr of GFR_ROWS) {
      expect(screen.getByRole('rowheader', { name: gfr })).toBeInTheDocument();
    }
    for (const albuminuria of ALBUMINURIA_COLS) {
      expect(screen.getByRole('columnheader', { name: albuminuria })).toBeInTheDocument();
    }
    expect(screen.getByText('СКФ')).toBeInTheDocument();
    expect(screen.getByText('Альбуминурия')).toBeInTheDocument();

    expect(screen.getByText('G1 A1')).toBeInTheDocument();
    expect(screen.getAllByText('низкий').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('умеренный')).toBeInTheDocument();
    expect(screen.getByText('высокий')).toBeInTheDocument();
    expect(screen.getByText('очень высокий')).toBeInTheDocument();

    const active = container.querySelector('.tstudio-kidney-cell[aria-current="true"]') as HTMLElement | null;
    expect(active).not.toBeNull();
    expect(active).toHaveAttribute('data-active', 'true');
    expect(active?.textContent).toContain('● текущее');
    expect(active?.getAttribute('aria-label')).toContain('текущее');
    expect(active?.getAttribute('aria-label')).toContain('риск: очень высокий');
    expect(active?.textContent).toContain('G2 A2');

    const inactive = container.querySelector('.tstudio-kidney-cell[data-active="true"]');
    expect(inactive).toBe(active);

    const riskWords = /низкий|умеренный|высокий|очень высокий|нет данных/;
    for (const cell of Array.from(container.querySelectorAll('.tstudio-kidney-cell'))) {
      expect(cell.textContent || '').toMatch(riskWords);
    }

    expect(screen.getByText('Сетка KDIGO 2024; не диагноз — интерпретация врача')).toBeInTheDocument();
  });

  it('пустые cells безопасны: 15 ячеек с «—» и «нет данных», без активной', () => {
    const { container } = render(<KidneyHeatmap cells={[]} />);

    expect(screen.getAllByRole('cell')).toHaveLength(15);
    const labels = Array.from(container.querySelectorAll('.tstudio-kidney-cell-label'));
    expect(labels).toHaveLength(15);
    expect(labels.every((el) => el.textContent === '—')).toBe(true);
    expect(screen.getAllByText('нет данных')).toHaveLength(15);
    expect(screen.queryByText('● текущее')).toBeNull();
    expect(container.querySelector('[aria-current]')).toBeNull();
  });

  it('неизвестный риск подписан «нет данных», а не только цветом', () => {
    const { container } = render(
      <KidneyHeatmap
        cells={[
          {
            gfrCategory: 'g1',
            albuminuria: 'a1',
            label: 'Нет анализа',
            risk: 'unknown',
            active: false,
          },
        ]}
      />,
    );

    expect(screen.getByText('Нет анализа')).toBeInTheDocument();
    const firstCell = container.querySelector('.tstudio-kidney-cell') as HTMLElement;
    expect(firstCell?.textContent).toContain('Нет анализа');
    expect(firstCell?.textContent).toContain('нет данных');
    expect(firstCell?.getAttribute('aria-label')).toContain('риск: нет данных');
    expect(firstCell?.getAttribute('aria-current')).toBeNull();
  });
});

/* ── WhatIfSliders ─────────────────────────────────────────────────────── */

const WHAT_IF_LINES: WhatIfSlidersProps['lines'] = [
  { id: 'protein-kg', label: 'Белок на кг', value: 1.8, unit: 'г/кг', note: 'внимание', tone: 'warn' },
  { id: 'water', label: 'Вода', value: 2500, unit: 'мл', note: 'норма', tone: 'ok' },
  { id: 'load', label: 'Нагрузка', value: 5, unit: 'дн', note: 'выше', tone: 'danger' },
  { id: 'risk', label: 'Запас', value: 0, unit: '', note: '—', tone: 'neutral' },
];

describe('WhatIfSliders — «Что-если»', () => {
  it('степперы белка, воды и тренировок вызывают onChange нужным патчем', () => {
    const onChange = vi.fn();
    const onExplain = vi.fn();
    const { container } = render(
      <WhatIfSliders
        proteinGPerDay={140}
        waterMlPerDay={2500}
        weightKg={82}
        trainingDays={4}
        onChange={onChange}
        lines={WHAT_IF_LINES}
        onExplain={onExplain}
      />,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'Что-если' })).toBeInTheDocument();
    expect(screen.getByText('Вес тела')).toBeInTheDocument();
    expect(screen.getByText('82 кг')).toBeInTheDocument();

    const protein = screen.getByLabelText('Белок г/сут');
    expect(protein).toHaveValue(140);
    expect(protein).toHaveAttribute('min', '40');
    expect(protein).toHaveAttribute('max', '400');
    expect(protein).toHaveAttribute('step', '5');

    const water = screen.getByLabelText('Вода мл/сут');
    expect(water).toHaveValue(2500);
    expect(water).toHaveAttribute('min', '500');
    expect(water).toHaveAttribute('max', '6000');
    expect(water).toHaveAttribute('step', '100');

    const training = screen.getByLabelText('Тренировок/нед');
    expect(training).toHaveValue(4);
    expect(training).toHaveAttribute('min', '0');
    expect(training).toHaveAttribute('max', '14');

    fireEvent.click(screen.getByRole('button', { name: 'Белок г/сут: увеличить' }));
    expect(onChange).toHaveBeenLastCalledWith({ proteinGPerDay: 145 });

    fireEvent.click(screen.getByRole('button', { name: 'Вода мл/сут: увеличить' }));
    expect(onChange).toHaveBeenLastCalledWith({ waterMlPerDay: 2600 });

    fireEvent.click(screen.getByRole('button', { name: 'Тренировок/нед: увеличить' }));
    expect(onChange).toHaveBeenLastCalledWith({ trainingDays: 5 });

    fireEvent.click(screen.getByRole('button', { name: 'Тренировок/нед: уменьшить' }));
    expect(onChange).toHaveBeenLastCalledWith({ trainingDays: 3 });

    expect(container.querySelector('input[type="range"], select, input[type="checkbox"]')).toBeNull();
  });

  it('строки показывают значение с единицей и текстовый тег тона; кнопка «Как считается» работает', () => {
    const onExplain = vi.fn();
    const { container } = render(
      <WhatIfSliders proteinGPerDay={120} onChange={vi.fn()} lines={WHAT_IF_LINES} onExplain={onExplain} />,
    );

    expect(container.querySelectorAll('.tstudio-peri-line')).toHaveLength(4);
    expect(screen.getByText('Белок на кг')).toBeInTheDocument();
    expect(screen.getByText('1,8 г/кг')).toBeInTheDocument();
    expect(screen.getByText('2500 мл')).toBeInTheDocument();

    const warnTag = screen.getByText('внимание').closest('.tstudio-status-tag');
    expect(warnTag).toHaveAttribute('data-tone', 'warn');
    const okTag = screen.getByText('норма').closest('.tstudio-status-tag');
    expect(okTag).toHaveAttribute('data-tone', 'ok');
    const dangerTag = screen.getByText('выше').closest('.tstudio-status-tag');
    expect(dangerTag).toHaveAttribute('data-tone', 'danger');

    fireEvent.click(screen.getByRole('button', { name: 'Как считается' }));
    expect(onExplain).toHaveBeenCalledTimes(1);
  });

  it('без воды и onExplain рендерит белок и тренировки, пустые строки — честная подсказка', () => {
    const onChange = vi.fn();
    render(<WhatIfSliders proteinGPerDay={100} onChange={onChange} lines={[]} />);

    expect(screen.queryByLabelText('Вода мл/сут')).toBeNull();
    expect(screen.getByLabelText('Белок г/сут')).toHaveValue(100);
    expect(screen.getByLabelText('Тренировок/нед')).toHaveValue(0);
    expect(screen.getByText('Нет строк для оценки — измените параметры.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Как считается' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Тренировок/нед: увеличить' }));
    expect(onChange).toHaveBeenLastCalledWith({ trainingDays: 1 });
  });
});

/* ── PeriMealSuggestions ───────────────────────────────────────────────── */

const PERI_SUGGESTIONS: PeriMealSuggestionsProps['suggestions'] = [
  {
    id: 'rice',
    name: 'Рис отварной',
    grams: 200,
    kcal: 260,
    carbsG: 56,
    proteinG: 5,
    reason: 'Быстрые углеводы до тренировки',
  },
  {
    id: 'chicken',
    name: 'Куриная грудка',
    grams: 150,
    kcal: 248,
    carbsG: 0,
    proteinG: 46,
    reason: 'Белок для восстановления после нагрузки',
  },
];

describe('PeriMealSuggestions — подсказки к пери-приёму', () => {
  it('рендерит название, граммы, макросы, причину и вызывает onLog по id', () => {
    const onLog = vi.fn();
    render(<PeriMealSuggestions title="Что добавить до тренировки" suggestions={PERI_SUGGESTIONS} onLog={onLog} />);

    expect(screen.getByRole('heading', { name: 'Что добавить до тренировки' })).toBeInTheDocument();
    expect(screen.getByText('Рис отварной')).toBeInTheDocument();
    expect(screen.getByText('Куриная грудка')).toBeInTheDocument();
    expect(screen.getByText('200 г')).toBeInTheDocument();
    expect(screen.getByText('150 г')).toBeInTheDocument();
    expect(screen.getByText('260 ккал · У: 56 г · Б: 5 г')).toBeInTheDocument();
    expect(screen.getByText('248 ккал · У: 0 г · Б: 46 г')).toBeInTheDocument();
    expect(screen.getByText('Быстрые углеводы до тренировки')).toBeInTheDocument();
    expect(screen.getByText('Белок для восстановления после нагрузки')).toBeInTheDocument();

    const buttons = screen.getAllByRole('button', { name: 'Записать' });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]);
    expect(onLog).toHaveBeenCalledWith('rice');
    fireEvent.click(buttons[1]);
    expect(onLog).toHaveBeenCalledWith('chicken');
  });

  it('пустой список показывает emptyHint или честный текст по умолчанию', () => {
    const { rerender } = render(<PeriMealSuggestions title="Перекус" suggestions={[]} />);

    const fallback = screen.getByText('Нет подходящих продуктов в базе');
    expect(fallback.tagName).toBe('P');
    expect(screen.queryByRole('button', { name: 'Записать' })).toBeNull();

    rerender(<PeriMealSuggestions title="Перекус" suggestions={[]} emptyHint="Добавьте продукты в дневник" />);
    expect(screen.getByText('Добавьте продукты в дневник').tagName).toBe('P');
    expect(screen.queryByText('Нет подходящих продуктов в базе')).toBeNull();
  });

  it('без onLog кнопки «Записать» не показываются', () => {
    render(<PeriMealSuggestions title="Перекус" suggestions={PERI_SUGGESTIONS} />);
    expect(screen.queryByRole('button', { name: 'Записать' })).toBeNull();
  });

  it('кнопка «Как считаются порции» открывает пояснение peri_pre_post', () => {
    render(<PeriMealSuggestions title="Перекус" suggestions={PERI_SUGGESTIONS} />);
    fireEvent.click(screen.getByRole('button', { name: 'Как считаются порции' }));
    const dialog = screen.getByRole('dialog', { name: EXPLAIN_LIBRARY.peri_pre_post.title });
    expect(within(dialog).getByText(EXPLAIN_LIBRARY.peri_pre_post.source)).toBeInTheDocument();
    expect(within(dialog).getByText(/не назначение/i)).toBeInTheDocument();
  });
});

/* ── SupplementTimeline ────────────────────────────────────────────────── */

const SUPPLEMENT_RESULT: SupplementTimelineProps['result'] = {
  slots: [
    {
      id: 'morning',
      label: 'Утро',
      items: [
        {
          id: 'caffeine',
          name: 'Кофеин',
          dose: '1 таблетка',
          note: 'За 30 минут до еды',
          source: 'DailyMed',
          caffeineMg: 200,
        },
      ],
    },
    {
      id: 'preworkout',
      label: 'До тренировки',
      items: [
        { id: 'creatine', name: 'Креатин', dose: '5 г', note: 'С водой', caffeineMg: 0 },
        {
          id: 'pre',
          name: 'Пре-воркаут',
          dose: '1 порция',
          note: 'Проверить состав',
          source: 'PubChem',
          caffeineMg: 150,
        },
      ],
    },
    { id: 'evening', label: 'Вечер', items: [] },
  ],
  totalCaffeineMg: 350,
  caffeineWarning: 'Суммарно больше 300 мг кофеина в день — обсудите с врачом.',
  notes: ['Не заменяет консультацию врача.', 'Источник: DailyMed'],
};

describe('SupplementTimeline — таймлайн добавок', () => {
  it('рендерит слоты по порядку, элементы, дозы, источники, кофеин, итог, предупреждение и заметки', () => {
    const { container } = render(<SupplementTimeline result={SUPPLEMENT_RESULT} />);

    const slotLabels = Array.from(container.querySelectorAll('.tstudio-supp-slot-label')).map((n) => n.textContent);
    expect(slotLabels).toEqual(['Утро', 'До тренировки', 'Вечер']);

    expect(screen.getByText('Кофеин')).toBeInTheDocument();
    expect(screen.getByText('1 таблетка')).toBeInTheDocument();
    expect(screen.getByText('За 30 минут до еды')).toBeInTheDocument();
    expect(screen.getByText('DailyMed')).toBeInTheDocument();
    expect(screen.getByText('200 мг')).toBeInTheDocument();

    expect(screen.getByText('Креатин')).toBeInTheDocument();
    expect(screen.getByText('5 г')).toBeInTheDocument();
    expect(screen.getByText('0 мг')).toBeInTheDocument();
    expect(screen.getByText('Пре-воркаут')).toBeInTheDocument();
    expect(screen.getByText('150 мг')).toBeInTheDocument();
    expect(screen.getByText('PubChem')).toBeInTheDocument();

    expect(screen.getByText('Нет добавок в этом слоте')).toBeInTheDocument();
    expect(screen.getByText('Всего кофеина: 350 мг')).toBeInTheDocument();

    const warning = screen.getByText('Суммарно больше 300 мг кофеина в день — обсудите с врачом.');
    expect(warning.closest('.tstudio-note')).toHaveAttribute('data-tone', 'warn');

    expect(screen.getByText('Не заменяет консультацию врача.')).toBeInTheDocument();
    expect(screen.getByText('Источник: DailyMed')).toBeInTheDocument();
    expect(container.querySelectorAll('.tstudio-supp-notes .tstudio-supp-note')).toHaveLength(2);
  });

  it('пустые слоты честно пишут «Таймлайн пуст — выберите добавки»', () => {
    const { container, rerender } = render(
      <SupplementTimeline result={{ slots: [], totalCaffeineMg: 0, caffeineWarning: null, notes: [] }} />,
    );

    expect(screen.getByText('Таймлайн пуст — выберите добавки')).toBeInTheDocument();
    expect(container.querySelector('.tstudio-supp-slot')).toBeNull();
    expect(screen.getByText('Всего кофеина: 0 мг')).toBeInTheDocument();
    expect(container.querySelector('.tstudio-note')).toBeNull();

    rerender(
      <SupplementTimeline
        result={{
          slots: [{ id: 'empty', label: 'Утро', items: [] }],
          totalCaffeineMg: 0,
          caffeineWarning: null,
          notes: [],
        }}
      />,
    );
    expect(screen.getByText('Таймлайн пуст — выберите добавки')).toBeInTheDocument();
  });

  it('кнопка «Откуда дозы и предупреждения» открывает пояснение supplement_dose', () => {
    const { container } = render(<SupplementTimeline result={SUPPLEMENT_RESULT} />);
    const btn = screen.getByRole('button', { name: 'Откуда дозы и предупреждения' });
    expect(btn.closest('.tstudio-supp-timeline')).not.toBeNull();
    fireEvent.click(btn);
    const dialog = screen.getByRole('dialog', { name: EXPLAIN_LIBRARY.supplement_dose.title });
    expect(within(dialog).getByText(EXPLAIN_LIBRARY.supplement_dose.source)).toBeInTheDocument();
    expect(within(dialog).getByText(/не назначение/i)).toBeInTheDocument();
    expect(container.querySelector('.tstudio-supp-timeline')).not.toBeNull();
  });
});

/* ── Запрещённые контролы и стили ──────────────────────────────────────── */

describe('StudioKidneyPeriExtras — отсутствие нативных контролов и запрещённых стилей', () => {
  it('в TSX нет нативных select/checkbox и TODO/FIXME, в CSS нет raw hex, градиентов и backdrop', () => {
    const tsx = fs.readFileSync(
      path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/StudioKidneyPeriExtras.tsx'),
      'utf8',
    );
    const css = fs.readFileSync(
      path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/StudioKidneyPeriExtras.css'),
      'utf8',
    );

    expect(tsx).not.toMatch(/<select\b|type=["']checkbox["']|TODO|FIXME/i);
    expect(tsx).not.toMatch(/backdropFilter|linear-gradient|radial-gradient/i);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/gradient\s*\(|backdrop-filter/i);
    expect(css).toMatch(/\.tstudio-kidney-/);
    expect(css).toMatch(/\.tstudio-peri-/);
    expect(css).toMatch(/\.tstudio-supp-/);
    expect(css).toMatch(/min-height:\s*44px/);

    const { container } = render(
      <>
        <KidneyHeatmap cells={makeKidneyCells()} />
        <WhatIfSliders proteinGPerDay={120} onChange={vi.fn()} lines={WHAT_IF_LINES} />
        <PeriMealSuggestions title="Перекус" suggestions={PERI_SUGGESTIONS} />
        <SupplementTimeline result={SUPPLEMENT_RESULT} />
      </>,
    );
    expect(
      container.querySelector('select, input[type="checkbox"], input[type="radio"], input[type="range"]'),
    ).toBeNull();
  });
});
