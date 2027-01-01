/**
 * labs-filters-blank-ui.test.tsx — UI-локи волны D-12:
 *  - сохранённые фильтры таблицы результатов (сохранить → применить → удалить);
 *  - кнопка «Бланк PDF/печать» и HTML-бланк через printHtmlApk;
 *  - блок «Сильные колебания» в результатах и дневнике.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LabsResults, buildLabsBlankHtml, buildLabsBlankText } from '../LabsResults';
import { LabDiaryTab } from '../LabDiaryTab';
import { LAB_FILTERS_KEY } from '../../../../engines/lab-filters.engine';
import type { LabPoint } from '../../../../core/types';

const printState = vi.hoisted(() => ({
  calls: [] as Array<{ html: string; filename: string; fallback?: string }>,
}));

vi.mock('../../../../core/apk-share', () => ({
  printHtmlApk: vi.fn(async (html: string, filename: string, fallback?: string) => {
    printState.calls.push({ html, filename, fallback });
    return 'saved';
  }),
}));

const lab = (code: string, name: string, value: number, date: string, extra: Partial<LabPoint> = {}): LabPoint => ({
  id: `${code}-${date}-${value}`,
  code,
  name,
  value,
  unit: 'U/L',
  date,
  phase: 'baseline',
  ...extra,
});

const LABS: LabPoint[] = [
  lab('ALT', 'АЛТ', 55, '2026-02-01', { refLow: 0, refHigh: 40, source: 'Инвитро' }),
  lab('AST', 'АСТ', 25, '2026-02-01', { refLow: 0, refHigh: 40, source: 'Инвитро' }),
  lab('GLU', 'Глюкоза', 5.2, '2026-01-01', { unit: 'mmol/L', refLow: 3.5, refHigh: 5.5, source: 'Хеликс' }),
];

const datesOf = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('[data-lab-date]')).map((el) => el.getAttribute('data-lab-date'));

const systemButton = (container: HTMLElement, label: string) =>
  Array.from(container.querySelectorAll('.labs-filter-row button')).find((b) =>
    (b.textContent || '').includes(label),
  ) as HTMLButtonElement;

beforeEach(() => {
  localStorage.clear();
  printState.calls.length = 0;
});

afterEach(cleanup);

describe('бланк PDF/печать', () => {
  it('кнопка есть, печатает HTML-бланк через printHtmlApk и показывает статус', async () => {
    const { container } = render(<LabsResults labs={LABS} />);
    const btn = container.querySelector('[data-lab-print-blank]') as HTMLButtonElement | null;
    expect(btn).not.toBeNull();
    expect(btn!.textContent).toContain('Бланк PDF/печать');
    expect(btn!.disabled).toBe(false);

    fireEvent.click(btn!);
    await waitFor(() => expect(printState.calls).toHaveLength(1));
    const call = printState.calls[0];
    expect(call.filename).toMatch(/^lab-blank-\d{4}-\d{2}-\d{2}\.html$/);
    expect(call.html).toContain('Бланк лабораторных результатов');
    expect(call.html).toContain('Дата формирования');
    expect(call.html).toContain('АЛТ');
    expect(call.html).toContain('55 U/L');
    expect(call.html).toContain('0–40 U/L');
    expect(call.html).toContain('выше референса');
    expect(call.html).toContain('Инвитро');
    expect(call.html).toContain('не диагноз');
    expect(call.fallback).toContain('не диагноз');
    await screen.findByText('Бланк сформирован');
  });

  it('buildLabsBlankHtml экранирует пользовательские строки и печатает источник', () => {
    const html = buildLabsBlankHtml([lab('ALT', '<script>alert(1)</script>', 55, '2026-02-01', { source: 'A&B' })], {
      generatedAt: '2026-03-01',
    });
    expect(html).toContain('2026-03-01');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('A&amp;B');
    expect(html).toContain('не диагноз');
    const text = buildLabsBlankText([lab('ALT', 'АЛТ', 55, '2026-02-01')], { generatedAt: '2026-03-01' });
    expect(text).toContain('2026-03-01');
    expect(text).toContain('АЛТ');
    expect(text).toContain('не диагноз');
  });
});

describe('сохранённые фильтры таблицы', () => {
  it('сохраняет, применяет и удаляет фильтр', () => {
    const { container } = render(<LabsResults labs={LABS} />);
    expect(datesOf(container)).toEqual(['2026-02-01', '2026-01-01']);

    fireEvent.click(systemButton(container, 'Печень'));
    expect(datesOf(container)).toEqual(['2026-02-01']);

    const nameInput = screen.getByLabelText('Название фильтра');
    fireEvent.change(nameInput, { target: { value: 'Моя печень' } });
    fireEvent.click(container.querySelector('[data-lab-save-filter]')!);

    const stored = JSON.parse(localStorage.getItem(LAB_FILTERS_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ name: 'Моя печень', categories: ['hepatic'] });

    const chip = container.querySelector('[data-lab-filter]') as HTMLButtonElement | null;
    expect(chip).not.toBeNull();
    expect(chip!.getAttribute('aria-pressed')).toBe('true');
    expect(chip!.textContent).toContain('Моя печень');

    // Сброс системы возвращает обе даты, загрузка сохранённого — снова одну.
    fireEvent.click(systemButton(container, 'Все системы'));
    expect(datesOf(container)).toEqual(['2026-02-01', '2026-01-01']);
    fireEvent.click(container.querySelector('[data-lab-filter]')!);
    expect(datesOf(container)).toEqual(['2026-02-01']);
    expect(container.querySelector('[data-lab-filter]')!.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(container.querySelector('[data-lab-filter-delete]')!);
    expect(container.querySelector('[data-lab-filter]')).toBeNull();
    expect(container.textContent).toContain('Сохранённых фильтров пока нет.');
    expect(JSON.parse(localStorage.getItem(LAB_FILTERS_KEY) || '[]')).toEqual([]);
  });

  it('пустое имя — ошибка, фильтр не пишется', () => {
    const { container } = render(<LabsResults labs={LABS} />);
    fireEvent.click(container.querySelector('[data-lab-save-filter]')!);
    expect(container.querySelector('[data-lab-filter-error]')?.textContent).toContain('Введите название фильтра');
    expect(JSON.parse(localStorage.getItem(LAB_FILTERS_KEY) || '[]')).toEqual([]);
  });

  it('поиск и «Только отклонения» фильтруют таблицу', () => {
    const { container } = render(<LabsResults labs={LABS} />);
    const search = screen.getByLabelText('Поиск по названию или коду');
    fireEvent.change(search, { target: { value: 'глюкоз' } });
    expect(datesOf(container)).toEqual(['2026-01-01']);

    fireEvent.change(search, { target: { value: '' } });
    expect(datesOf(container)).toEqual(['2026-02-01', '2026-01-01']);

    fireEvent.click(screen.getByText('Только отклонения'));
    expect(datesOf(container)).toEqual(['2026-02-01']);
    const rows = Array.from(container.querySelectorAll('[data-lab-row]')).map((el) => el.getAttribute('data-lab-row'));
    expect(rows).toEqual(['ALT']);
    expect(container.textContent).toContain('1 маркеров');
  });
});

describe('сильные колебания в результатах', () => {
  it('мало данных — честное сообщение, без выдуманного колебания', () => {
    const { container } = render(<LabsResults labs={[lab('ALT', 'АЛТ', 55, '2026-02-01')]} />);
    const card = container.querySelector('[data-lab-fluctuations]');
    expect(card).not.toBeNull();
    expect(card!.textContent).toContain('Пока недостаточно парных измерений');
    expect(container.querySelector('[data-lab-fluctuation]')).toBeNull();
  });

  it('значимый рост показывается с процентом, переходом референса и дисклеймером', () => {
    const { container } = render(
      <LabsResults
        labs={[
          lab('ALT', 'АЛТ', 20, '2026-01-01', { refLow: 0, refHigh: 40 }),
          lab('ALT', 'АЛТ', 55, '2026-02-01', { refLow: 0, refHigh: 40 }),
        ]}
      />,
    );
    const items = container.querySelectorAll('[data-lab-fluctuation]');
    expect(items).toHaveLength(1);
    expect(items[0].getAttribute('data-lab-fluctuation')).toBe('ALT');
    expect(items[0].getAttribute('data-fluctuation-direction')).toBe('up');
    expect(items[0].getAttribute('data-fluctuation-crossed')).toBe('yes');
    expect(items[0].textContent).toContain('+175%');
    const card = container.querySelector('[data-lab-fluctuations]');
    expect(card!.textContent).toContain('повод обсудить с врачом');
    expect(card!.textContent).toContain('не диагноз');
  });
});

describe('сильные колебания в дневнике', () => {
  it('обзор дневника показывает колебание из сохранённых дней', () => {
    localStorage.setItem(
      'he_lab_diary',
      JSON.stringify([
        {
          date: '2026-01-01',
          totalMarkers: 1,
          abnormalCount: 0,
          markers: [{ code: 'ALT', name: 'АЛТ', value: 20, unit: 'U/L', lln: 0, uln: 40, inRange: true }],
        },
        {
          date: '2026-02-01',
          totalMarkers: 1,
          abnormalCount: 1,
          markers: [{ code: 'ALT', name: 'АЛТ', value: 55, unit: 'U/L', lln: 0, uln: 40, inRange: false }],
        },
      ]),
    );
    const { container } = render(<LabDiaryTab labs={[]} />);
    const card = container.querySelector('[data-lab-fluctuations]');
    expect(card).not.toBeNull();
    expect(card!.textContent).toContain('Сильные колебания');
    const items = container.querySelectorAll('[data-lab-fluctuation]');
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain('+175%');
    expect(card!.textContent).toContain('не диагноз');
  });
});
