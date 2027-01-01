/**
 * health-supps-extras.test.tsx — R-SUPPS / HS-2: раздел «БАД и препараты» студии «Здоровье».
 * S1 подбор (findSupplements / buildStack+explainStack / optimizeStack), S2 «Мой стек»
 * (добавление, слоты, чекбокс, запас, стоимость, удаление), S3 матрица конфликтов/синергий,
 * S4 покрытие дефицитов, S6 tier-рекомендации, S5-блок и переход к главному калькулятору.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StudioHealthSuppsSection } from '../StudioHealthSuppsSection';
import { DEFICIT_COVERAGE_STATUS_LABELS, SuppCoverageMatrix, buildDeficitCoverageRows } from '../SuppCoverageMatrix';
import { deriveOptimizerFlags, deriveOptimizerRiskLevels } from '../StudioHealthSuppsFinder';
import { db } from '../../../../core/db';
import { localIsoDate } from '../../../../core/local-date';
import { LAB_TIERS } from '../../../../data/lab-tier-ranges';
import type { HealthStackItem } from '../../../../engines/studios/supp-stack-view';
import type { RiskCalculationResult } from '../../../../core/types';

const STACK_KEY = 'he_health_stack_v1';
const LOG_KEY = 'he_health_stack_log_v1';
const seededLabIds: string[] = [];

function stackItem(id: string, name: string, extra: Partial<HealthStackItem> = {}): HealthStackItem {
  return {
    id,
    substanceId: id,
    name,
    doseText: '',
    timing: ['day'],
    dosesPerDay: 1,
    daysLeft: null,
    dosesLeft: null,
    pricePerPack: null,
    pillsPerPack: null,
    ...extra,
  };
}

function seedStack(items: HealthStackItem[]) {
  localStorage.setItem(STACK_KEY, JSON.stringify({ items }));
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(async () => {
  cleanup();
  localStorage.clear();
  if (seededLabIds.length > 0) {
    try {
      await db.init();
      for (const id of seededLabIds.splice(0)) {
        await db.delete('labs_log', id);
      }
    } catch {
      seededLabIds.length = 0;
    }
  }
});

describe('StudioHealthSuppsSection — каркас разделов и сохранение S5', () => {
  it('рендерит S1/S2/S3/S4/S6 и сохраняет S5-блок + переход к главному калькулятору', async () => {
    const onNavigate = vi.fn();
    const { container } = render(<StudioHealthSuppsSection onNavigate={onNavigate} />);
    await waitFor(() => expect(container.querySelector('.health-supps')).toBeTruthy());
    const text = container.textContent || '';
    expect(text).toContain('Подбор БАД');
    expect(text).toContain('Мой стек');
    expect(text).toContain('Конфликты и синергии');
    expect(text).toContain('Покрытие дефицитов');
    expect(text).toContain('Точечно по анализам');
    expect(text).toContain('Точечные расчёты');
    expect(text).toContain('Стек пуст');
    expect(text).toContain('Нужно минимум 2 позиции');
    expect(text).toContain('Дефицитов пока нет');
    await waitFor(() => expect(container.querySelector('.sup-calctools')).toBeTruthy(), { timeout: 10000 });
    expect(text).toContain('Биодоступность');
    const handoff = container.querySelector('[data-main-calc-handoff="1"]') as HTMLElement | null;
    expect(handoff).toBeTruthy();
    fireEvent.click(handoff as HTMLElement);
    expect(onNavigate).toHaveBeenCalledWith('support-calculator');
  });
});

describe('S1 — подбор БАД и движки', () => {
  it('findSupplements → карточки, «Добавить в мой стек» пишет he_health_stack_v1', async () => {
    const { container } = render(<StudioHealthSuppsSection />);
    await waitFor(() => expect(container.querySelector('.health-supps')).toBeTruthy());
    // без цели кнопки подбора выключены
    const findBtn = screen.getByRole('button', { name: 'Подобрать БАД' });
    expect((findBtn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Цель: Печень' }));
    expect((findBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(findBtn);
    await waitFor(() => expect(container.querySelector('[aria-label="Результаты подбора БАД"]')).toBeTruthy());
    const list = container.querySelector('[aria-label="Результаты подбора БАД"]') as HTMLElement;
    const addButtons = Array.from(list.querySelectorAll('button')).filter((b) =>
      (b.getAttribute('aria-label') || '').startsWith('Добавить в мой стек:'),
    );
    expect(addButtons.length).toBeGreaterThan(0);
    fireEvent.click(addButtons[0]);
    const stored = JSON.parse(localStorage.getItem(STACK_KEY) || '{}') as { items: HealthStackItem[] };
    expect(stored.items).toHaveLength(1);
    expect(stored.items[0].name.length).toBeGreaterThan(0);
    expect(stored.items[0].substanceId.length).toBeGreaterThan(0);
    expect(stored.items[0].startedAt).toBe(localIsoDate());
    expect(container.textContent).toContain('Добавлено в стек:');
  });

  it('buildStack + explainStack → стек и «Добавить весь стек»; optimizeStack → результат', async () => {
    const { container } = render(<StudioHealthSuppsSection />);
    await waitFor(() => expect(container.querySelector('.health-supps')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Цель: Печень' }));
    fireEvent.click(screen.getByRole('button', { name: 'Собрать стек под цель' }));
    await waitFor(() => expect(container.querySelector('[aria-label="Собранный стек под цель"]')).toBeTruthy());
    const stackSection = container.querySelector('[aria-label="Собранный стек под цель"]') as HTMLElement;
    expect(stackSection.textContent).toContain('buildStack + explainStack');
    const items = stackSection.querySelectorAll('.health-supps-stack-item');
    expect(items.length).toBeGreaterThan(0);
    const addAll = Array.from(stackSection.querySelectorAll('button')).find(
      (b) => b.textContent === 'Добавить весь стек в мой стек',
    );
    expect(addAll).toBeTruthy();
    fireEvent.click(addAll as HTMLElement);
    const stored = JSON.parse(localStorage.getItem(STACK_KEY) || '{}') as { items: HealthStackItem[] };
    expect(stored.items.length).toBeGreaterThan(0);

    const optimizeBtn = screen.getByRole('button', { name: 'Оптимизировать по рискам' });
    fireEvent.click(optimizeBtn);
    await waitFor(() => expect(container.querySelector('.health-supps-opt-result')).toBeTruthy());
    const optText = (container.querySelector('.health-supps-opt-result') as HTMLElement).textContent || '';
    expect(optText.length).toBeGreaterThan(0);
    expect(container.textContent).toContain('optimizeStack');
  });

  it('deriveOptimizerRiskLevels: пороги 25/50 и ближайшие системы; deriveOptimizerFlags — классы PHARMA_DB', () => {
    const risk: RiskCalculationResult = {
      overallRaw: 0,
      overallNet: 0,
      mechanismBreakdown: {},
      systemBreakdown: {
        hepatic: { raw: 60, net: 55 },
        renal: { raw: 20, net: 20 },
        cardio: { raw: 30, net: 30 },
        metabolic: { raw: 40, net: 40 },
        musculoskeletal: { raw: 50, net: 50 },
      },
    };
    const levels = deriveOptimizerRiskLevels(risk);
    expect(levels.hepatic).toBe('high');
    expect(levels.renal).toBe('low');
    expect(levels.cardiac).toBe('medium');
    expect(levels.lipids).toBe('medium');
    expect(levels.bp).toBe('medium');
    expect(levels.joints).toBe('high');
    expect(levels.cns).toBe('low');
    const empty = deriveOptimizerRiskLevels(null);
    expect(Object.values(empty).every((v) => v === 'low')).toBe(true);
    expect(deriveOptimizerFlags(['methand', 'tren_acet', 'deca', 'hgh'])).toEqual({
      hasOrals: true,
      has19nor: true,
      hasTren: true,
      hasGH: true,
      hasInsulin: false,
    });
    expect(deriveOptimizerFlags(['test_enan'])).toMatchObject({
      hasOrals: false,
      has19nor: false,
      hasTren: false,
    });
  });
});

describe('S2 — «Мой стек»: добавление, слот, отметка, запас, стоимость, удаление', () => {
  it('ручная позиция Магний → слот «Вечер», чекбокс, +30 дней, удаление', async () => {
    const { container } = render(<StudioHealthSuppsSection />);
    await waitFor(() => expect(container.querySelector('.health-stack')).toBeTruthy());

    fireEvent.change(screen.getByLabelText('Название БАД'), { target: { value: 'Магний' } });
    fireEvent.change(screen.getByLabelText('Доза'), { target: { value: '400 мг' } });
    // убираем «День» и выбираем «Вечер»
    fireEvent.click(screen.getByRole('button', { name: 'Время приёма: День' }));
    fireEvent.click(screen.getByRole('button', { name: 'Время приёма: Вечер' }));
    fireEvent.change(screen.getByLabelText('Осталось дней'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Цена упаковки, ₽'), { target: { value: '900' } });
    fireEvent.change(screen.getByLabelText('Таблеток в упаковке'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить в стек' }));

    const stored = JSON.parse(localStorage.getItem(STACK_KEY) || '{}') as { items: HealthStackItem[] };
    expect(stored.items).toHaveLength(1);
    const saved = stored.items[0];
    expect(saved.name).toBe('Магний');
    expect(saved.substanceId).toBe('magnesium');
    expect(saved.doseText).toBe('400 мг');
    expect(saved.timing).toEqual(['evening']);
    expect(saved.daysLeft).toBe(5);
    expect(saved.pricePerPack).toBe(900);
    expect(saved.pillsPerPack).toBe(30);
    expect(container.textContent).toContain('заканчивается');
    expect(container.textContent).toContain('≈ 900 ₽');
    const eveningSlot = container.querySelector('[aria-label="Слот: Вечер"]') as HTMLElement;
    expect(eveningSlot.textContent).toContain('Магний');
    const daySlot = container.querySelector('[aria-label="Слот: День"]') as HTMLElement;
    expect(daySlot.textContent).not.toContain('Магний');

    // чекбокс «принял сегодня»
    const checkbox = screen.getByRole('checkbox', { name: 'Принял сегодня: Магний' });
    expect(checkbox.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(checkbox);
    expect(checkbox.getAttribute('aria-checked')).toBe('true');
    const log = JSON.parse(localStorage.getItem(LOG_KEY) || '{}') as Record<string, Record<string, boolean>>;
    expect(log[localIsoDate()]?.[saved.id]).toBe(true);
    expect(container.textContent).toContain('100%');

    // пополнение запаса (+30 дней) через updateStackItem
    fireEvent.click(screen.getByRole('button', { name: 'Пополнить запас на 30 дней: Магний' }));
    const afterReplenish = JSON.parse(localStorage.getItem(STACK_KEY) || '{}') as { items: HealthStackItem[] };
    expect(afterReplenish.items[0].daysLeft).toBe(35);
    expect(container.textContent).toContain('в запасе');

    // удаление
    fireEvent.click(screen.getByRole('button', { name: 'Удалить из стека: Магний' }));
    const afterDelete = JSON.parse(localStorage.getItem(STACK_KEY) || '{}') as { items: HealthStackItem[] };
    expect(afterDelete.items).toHaveLength(0);
    expect(container.textContent).toContain('Стек пуст');
  });

  it('предзаполненный стек: статусы просрочено/заканчивается, стоимость и слоты', async () => {
    seedStack([
      stackItem('s1', 'Магний', {
        substanceId: 'magnesium',
        doseText: '400 мг',
        timing: ['evening'],
        daysLeft: 5,
        pricePerPack: 900,
        pillsPerPack: 30,
        dosesPerDay: 1,
        startedAt: '2026-01-01',
      }),
      stackItem('s2', 'Цинк', {
        substanceId: 'zinc',
        doseText: '25 мг',
        timing: ['morning'],
        daysLeft: 0,
        startedAt: '2026-01-01',
      }),
    ]);
    const { container } = render(<StudioHealthSuppsSection />);
    await waitFor(() => expect(container.querySelector('.health-stack-items')).toBeTruthy());
    const text = container.textContent || '';
    expect(text).toContain('заканчивается');
    expect(text).toContain('просрочено');
    expect(text).toContain('≈ 900 ₽');
    expect(text).toContain('Осталось: 5 дн.');
    expect((container.querySelector('[aria-label="Слот: Утро"]') as HTMLElement).textContent).toContain('Цинк');
    expect((container.querySelector('[aria-label="Слот: Вечер"]') as HTMLElement).textContent).toContain('Магний');
  });
});

describe('S3 — конфликты и синергии: матрица «мой стек × стек»', () => {
  it('цинк + медь + биотин: конфликт, unknown и матрица', async () => {
    seedStack([
      stackItem('i1', 'Цинк', { substanceId: 'zinc', timing: ['evening'], daysLeft: 20 }),
      stackItem('i2', 'Медь', { substanceId: 'copper', timing: ['morning'], daysLeft: 20 }),
      stackItem('i3', 'Биотин', { substanceId: 'biotin', timing: ['morning'], daysLeft: 20 }),
    ]);
    const { container } = render(<StudioHealthSuppsSection />);
    await waitFor(() => expect(container.querySelector('.health-supps-int')).toBeTruthy());
    await waitFor(() => expect(container.textContent).toContain('Цинк + Медь'));
    const text = container.textContent || '';
    expect(text).toContain('конфликт');
    expect(text).toContain('support-interactions-db.ts:INT_ZINC_COPPER');
    const matrix = screen.getByRole('table', {
      name: 'Матрица взаимодействий: мой стек × стек',
    });
    expect(matrix).toBeTruthy();
    // цинк+медь — конфликт; цинк+биотин — ручной конфликт каталога (LOW); медь+биотин — unknown
    expect(container.querySelectorAll('.health-supps-int-mx-cell[data-kind="conflict"]').length).toBe(4);
    expect(container.querySelectorAll('.health-supps-int-mx-cell[data-kind="unknown"]').length).toBe(2);
    expect(text).toContain('Пары «нет данных» не означают безопасность');
  });
});

describe('S4 — покрытие дефицитов', () => {
  it('buildDeficitCoverageRows: витамин D частично/закрыт/не закрыт, тестостерон — нет данных движка', () => {
    const labs = [{ code: 'VITAMIN_D', value: 15, unit: 'ng/mL', date: '2026-01-05' }];
    const partial = buildDeficitCoverageRows({
      labs,
      sex: 'male',
      items: [stackItem('d3', 'Витамин D3', { substanceId: 'vitamin_d3' })],
    });
    const dRow = partial.find((r) => r.source === 'labs' && r.title === 'Витамин D');
    expect(dRow).toBeTruthy();
    expect(dRow!.status).toBe('partial');
    expect(dRow!.targetNames).toContain('Витамин D3');
    expect(dRow!.targetNames.some((name) => name.includes('K2'))).toBe(true);
    expect(dRow!.coveredBy).toEqual(['Витамин D3']);

    const covered = buildDeficitCoverageRows({
      labs,
      sex: 'male',
      items: [
        stackItem('d3', 'Витамин D3', { substanceId: 'vitamin_d3' }),
        stackItem('k2', 'Витамин K2', { substanceId: 'vitamin_k2' }),
      ],
    });
    expect(covered.find((r) => r.title === 'Витамин D')!.status).toBe('covered');
    expect(DEFICIT_COVERAGE_STATUS_LABELS.covered).toBe('закрыт');

    const uncovered = buildDeficitCoverageRows({ labs, sex: 'male', items: [] });
    expect(uncovered.find((r) => r.title === 'Витамин D')!.status).toBe('uncovered');

    const testo = buildDeficitCoverageRows({
      labs: [{ code: 'TESTOSTERONE', value: 8, unit: 'nmol/L', date: '2026-01-05' }],
      sex: 'male',
      items: [],
    });
    const tRow = testo.find((r) => r.title === 'Тестостерон');
    expect(tRow).toBeTruthy();
    expect(tRow!.status).toBe('no_data');
    expect(tRow!.targetNames).toEqual([]);
  });

  it('микронутриенты дневника: низкий витамин C закрывается позицией стека', () => {
    const microReport = buildDeficitCoverageRows({
      items: [stackItem('vc', 'Витамин C', { substanceId: 'vitamin_c' })],
      sex: 'male',
      labs: [],
      microReport: {
        hasData: true,
        days: 2,
        items: [
          {
            id: 'vitamin_c',
            label: 'Витамин C',
            unit: 'мг',
            avg: 20,
            norm: 90,
            pct: 22,
            status: 'low',
            gap: 70,
            source: 'NIH ODS / EU NRV 2019 (ориентир)',
            foods: [],
          },
        ],
        missingData: [],
        notes: [],
      },
    });
    expect(microReport).toHaveLength(1);
    expect(microReport[0]).toMatchObject({
      source: 'nutrition',
      title: 'Витамин C',
      status: 'covered',
      coveredBy: ['Витамин C'],
    });
  });

  it('компонент SuppCoverageMatrix: таблица, статусы; пусто → EmptyState', () => {
    const { container, unmount } = render(
      <SuppCoverageMatrix
        items={[stackItem('d3', 'Витамин D3', { substanceId: 'vitamin_d3' })]}
        labs={[{ code: 'VITAMIN_D', value: 15, unit: 'ng/mL', date: '2026-01-05' }]}
        sex="male"
      />,
    );
    const region = screen.getByRole('region', { name: 'Покрытие дефицитов стеком' });
    expect(region).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Покрытие дефицитов: дефицит × что закрывает в стеке' })).toBeTruthy();
    expect(container.textContent).toContain('Витамин D');
    expect(container.textContent).toContain('частично');
    unmount();

    const empty = render(<SuppCoverageMatrix items={[]} labs={[]} sex="male" />);
    expect(empty.container.textContent).toContain('Дефицитов пока нет');
  });

  it('компонент читает дневник питания (nutrition_diary_v2) и показывает дефицит из еды', () => {
    localStorage.setItem(
      'nutrition_diary_v2',
      JSON.stringify({
        '2026-01-05': {
          meals: {
            breakfast: [
              { name: 'Яблоко', kcal: 50, p: 0, f: 0, c: 10, micros: { VitC: 5 } },
              { name: 'Яблоко', kcal: 50, p: 0, f: 0, c: 10, micros: { VitC: 5 } },
            ],
          },
        },
      }),
    );
    const { container } = render(
      <SuppCoverageMatrix items={[stackItem('vc', 'Витамин C', { substanceId: 'vitamin_c' })]} labs={[]} sex="male" />,
    );
    expect(container.textContent).toContain('Витамин C');
    expect(container.textContent).toContain('дневник питания');
    expect(container.textContent).toContain('закрыт');
  });
});

describe('S6 — точечно по анализам (интеграция с useDataLink)', () => {
  it('tier-рекомендации: маркеры, добавки, STOP COURSE и покрытие дефицитов', async () => {
    const altCritical = (LAB_TIERS.ALT.emergencyHigh ?? 300) + 100;
    await db.init();
    await db.put('labs_log', {
      id: 'lab-supps-vitd',
      code: 'VITAMIN_D',
      name: 'Витамин D',
      value: 15,
      unit: 'ng/mL',
      date: '2026-01-05',
      phase: 'baseline',
    });
    await db.put('labs_log', {
      id: 'lab-supps-alt',
      code: 'ALT',
      name: 'АЛТ',
      value: altCritical,
      unit: 'U/L',
      date: '2026-01-05',
      phase: 'baseline',
    });
    seededLabIds.push('lab-supps-vitd', 'lab-supps-alt');

    const { container } = render(<StudioHealthSuppsSection />);
    await waitFor(() => expect(container.textContent).toContain('Маркеры вне нормы'), { timeout: 10000 });
    const text = container.textContent || '';
    expect(text).toContain('STOP COURSE');
    expect(text).toContain('D3 4000 МЕ');
    expect(text).toContain('Витамин D3');
    expect(text).toContain('ориентир, не назначение');
    // S4: дефицит витамина D из анализов виден в матрице, стек пуст → «не закрыт»
    expect(text).toContain('не закрыт');
    expect(text).toContain('Витамин D');
  });
});
