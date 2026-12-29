import { afterEach, describe, expect, it } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import { QualityActions } from '../QualityActions';
import { composeQualityScoreV2 } from '../../../../engines/quality-score-v2.engine';

afterEach(() => {
  try {
    localStorage.removeItem('he_quality_history_v1');
  } catch {
    /* ignore */
  }
});

const BASE = {
  score: 78,
  grade: '🟡 Хорошо',
  perMuscle: [
    { muscle: 'chest', peakSets: 12, avgSets: 10, mev: 8, mav: 14, mrv: 20, status: 'ok' },
    { muscle: 'back', peakSets: 30, avgSets: 28, mev: 10, mav: 16, mrv: 24, status: 'over' },
  ],
};

const V2 = composeQualityScoreV2({
  level: 'intermediate',
  weeklySets: { chest: 12, back: 30 },
  frequency: { chest: 2, back: 2 },
  mev: { chest: 8, back: 10 },
  mav: { chest: 14, back: 16 },
  mrv: { chest: 20, back: 24 },
  deload: { hasDeload: true, totalWeeks: 8, deloadWeeks: [] },
});

const PROPS = {
  programId: 'p1',
  title: 'Тест-программа',
  division: 'bb' as const,
  level: 'intermediate',
  pedLabel: 'Натурал',
  base: BASE,
  overloadFix: { back: 16 },
  weakGroups: [] as string[],
  needsDeload: false,
};

describe('QualityActions — P6 smoke', () => {
  it('рендер с V2: скор, breakdown, фиксы, история, экспорт', () => {
    const { container } = render(<QualityActions {...PROPS} v2={V2} />);
    expect(container.querySelector('[data-q="quality-actions"]')).not.toBeNull();
    expect(container.querySelector('[data-q="v2-score"]')?.textContent).toContain(String(V2.score));
    expect(container.querySelector('[data-q="v2-issues"]')).not.toBeNull();
    expect(container.querySelector('[data-q="fix-volume"]')).not.toBeNull();
    expect(container.querySelector('[data-q="fix-deload"]')).not.toBeNull();
    expect(container.querySelector('[data-q="fix-weakpoints"]')).not.toBeNull();
    expect(container.querySelector('[data-q="q-history"]')).not.toBeNull();
    expect(container.querySelector('[data-q="export-csv"]')).not.toBeNull();
    expect(container.querySelector('[data-q="export-html"]')).not.toBeNull();
    expect(container.querySelector('[data-q="export-print"]')).not.toBeNull();
  });

  it('без V2 — честное «нет данных»', () => {
    const { container } = render(<QualityActions {...PROPS} v2={null} />);
    expect(container.querySelector('[data-q="v2-score"]')?.textContent).toContain('нет данных');
  });

  it('кнопки без целей — disabled', () => {
    const { container } = render(
      <QualityActions {...PROPS} v2={V2} overloadFix={{}} weakGroups={[]} needsDeload={false} />,
    );
    expect((container.querySelector('[data-q="fix-volume"]') as HTMLButtonElement)?.disabled).toBe(true);
    expect((container.querySelector('[data-q="fix-deload"]') as HTMLButtonElement)?.disabled).toBe(true);
    expect((container.querySelector('[data-q="fix-weakpoints"]') as HTMLButtonElement)?.disabled).toBe(true);
  });

  it('сохранение снапшота показывает статус и строку истории', () => {
    const { container } = render(<QualityActions {...PROPS} v2={V2} />);
    fireEvent.click(container.querySelector('[data-q="q-save"]')!);
    const status = container.querySelector('[role="status"]');
    expect(status?.textContent).toContain('Снапшот сохранён');
    expect(container.querySelector('[data-q="q-history"]')?.textContent).toContain('Тест-программа');
  });

  it('фикс объёма пишет мост и флеш', () => {
    const { container } = render(<QualityActions {...PROPS} v2={V2} />);
    fireEvent.click(container.querySelector('[data-q="fix-volume"]')!);
    expect(container.querySelector('[role="status"]')?.textContent).toContain('планировщик');
  });

  it('сводка S3+S4+V2 и split-кнопка', () => {
    const { container } = render(
      <QualityActions
        {...PROPS}
        v2={V2}
        proDelta={-4}
        splitCandidates={[{ muscle: 'chest', weeklySets: 18, frequency: 1 }]}
      />,
    );
    expect(container.querySelector('[data-q="combined"]')?.textContent).toContain('База 78');
    expect(container.querySelector('[data-q="combined"]')?.textContent).toContain('V2');
    const split = container.querySelector('[data-q="fix-split"]') as HTMLButtonElement;
    expect(split?.disabled).toBe(false);
    fireEvent.click(split!);
    expect(container.querySelector('[role="status"]')?.textContent).toContain('План разбиения скопирован');
  });

  it('split без кандидатов — disabled', () => {
    const { container } = render(<QualityActions {...PROPS} v2={V2} splitCandidates={[]} />);
    expect((container.querySelector('[data-q="fix-split"]') as HTMLButtonElement)?.disabled).toBe(true);
  });

  it('сравнение снапшотов: таблица ProgramCompare A/B, дельты и обмен A↔B', () => {
    const snaps = [
      {
        id: 's1',
        ts: 1767000000000,
        programId: 'p1',
        title: 'Программа Альфа',
        division: 'bb',
        score: 70,
        grade: 'B',
        v2Score: null,
        perMuscle: [
          { muscle: 'chest', peakSets: 10, status: 'ok' },
          { muscle: 'back', peakSets: 20, status: 'over' },
        ],
      },
      {
        id: 's2',
        ts: 1767100000000,
        programId: 'p1',
        title: 'Программа Бета',
        division: 'bb',
        score: 82,
        grade: 'A',
        v2Score: null,
        perMuscle: [
          { muscle: 'chest', peakSets: 12, status: 'ok' },
          { muscle: 'back', peakSets: 16, status: 'ok' },
        ],
      },
    ];
    localStorage.setItem('he_quality_history_v1', JSON.stringify(snaps));
    const { container } = render(<QualityActions {...PROPS} v2={V2} />);
    expect(container.querySelector('[data-q="q-compare-table"]')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Снапшот A' }));
    fireEvent.click(screen.getByText('Программа Альфа · 70'));
    fireEvent.click(screen.getByRole('button', { name: 'Снапшот B' }));
    fireEvent.click(screen.getByText('Программа Бета · 82'));

    const wrap = container.querySelector('[data-q="q-compare-table"]');
    expect(wrap).not.toBeNull();
    const table = wrap!.querySelector('table[aria-label="Сравнение программ A и B"]');
    expect(table).not.toBeNull();
    const text = table!.textContent || '';
    expect(text).toContain('Программа Альфа');
    expect(text).toContain('Программа Бета');
    expect(text).toContain('70 / 100');
    expect(text).toContain('82 / 100');
    expect(text).toContain('A больше на 4'); // back: 20 → 16
    expect(text).toContain('A меньше на 2'); // chest: 10 → 12

    fireEvent.click(screen.getByRole('button', { name: 'Поменять A/B' }));
    const swapped = container.querySelector('[data-q="q-compare-table"] table')!.textContent || '';
    expect(swapped).toContain('A · Программа Бета');
    expect(swapped).toContain('B · Программа Альфа');
    localStorage.removeItem('he_quality_history_v1');
  });

  it('битый снимок без perMuscle и полей: выбор A/B не бросает исключение и таблица рендерится', () => {
    const snaps = [
      { id: 'broken1', programId: 'p1', title: 'Старый снимок', score: 60 },
      {
        id: 'broken2',
        ts: 1767100000000,
        programId: 'p1',
        title: 'Без мышц',
        division: 'pl',
        score: 55,
        perMuscle: null,
      },
    ];
    localStorage.setItem('he_quality_history_v1', JSON.stringify(snaps));
    const { container } = render(<QualityActions {...PROPS} v2={V2} />);
    expect(container.querySelector('[data-q="q-history"]')?.textContent).toContain('Старый снимок');

    fireEvent.click(screen.getByRole('button', { name: 'Снапшот A' }));
    fireEvent.click(screen.getByText('Старый снимок · 60'));
    fireEvent.click(screen.getByRole('button', { name: 'Снапшот B' }));
    fireEvent.click(screen.getByText('Без мышц · 55'));

    const wrap = container.querySelector('[data-q="q-compare-table"]');
    expect(wrap).not.toBeNull();
    const table = wrap!.querySelector('table[aria-label="Сравнение программ A и B"]');
    expect(table).not.toBeNull();
    const text = table!.textContent || '';
    expect(text).toContain('Старый снимок');
    expect(text).toContain('Без мышц');
    expect(text).toContain('60 / 100');
    expect(text).toContain('55 / 100');
  });
});
