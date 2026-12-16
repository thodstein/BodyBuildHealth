import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import {
  PELVIC_LOG_KEY,
  StrengthPelvicFloorCard,
  loadPelvicLog,
  pelvicLogSummary,
  pushPelvicCheck,
} from '../StrengthPelvicFloorCard';

describe('P1-6 UI: карточка «Тазовое дно» и трекер симптомов', () => {
  it('показывает факты с PMID, дисклеймер «не диагноз» и «нет данных» по РКИ в ТА', () => {
    const { container } = render(<StrengthPelvicFloorCard />);
    fireEvent.click(screen.getByRole('button', { name: /Тазовое дно/ }));
    const text = container.textContent || '';
    expect(text).toContain('39918585');
    expect(text).toContain('38413133');
    expect(text).toContain('32661839');
    expect(text).toContain('42160459');
    expect(text).toContain('41605767');
    expect(text).toContain('нет данных');
    expect(text).toContain('не диагноз');
    expect(text).toContain('«фазовые нормы» не доказаны');
    expect(container.querySelector('select')).toBeNull();
  });

  it('отметка уровня сохраняется в localStorage и отражается в сводке', () => {
    try {
      localStorage.removeItem(PELVIC_LOG_KEY);
    } catch {}
    render(<StrengthPelvicFloorCard />);
    fireEvent.click(screen.getByRole('button', { name: /Тазовое дно/ }));
    const btn = document.querySelector('[data-pelvic-level="2"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    const saved = JSON.parse(localStorage.getItem(PELVIC_LOG_KEY) || '[]');
    expect(saved.length).toBe(1);
    expect(saved[saved.length - 1].level).toBe(2);
    expect(loadPelvicLog().length).toBe(1);
    expect(document.querySelector('[data-pelvic-trend]')).not.toBeNull();
  });

  it('engine-хелперы: push заменяет день, summary считает дни с симптомами', () => {
    let list = pushPelvicCheck([], 0, '2026-12-01');
    list = pushPelvicCheck(list, 2, '2026-12-02');
    list = pushPelvicCheck(list, 3, '2026-12-02');
    expect(list.length).toBe(2);
    const s = pelvicLogSummary(list);
    expect(s.count).toBe(2);
    expect(s.daysWithSymptoms).toBe(1);
    expect(s.avgLevel).toBe(1.5);
  });

  it('loadPelvicLog отфильтровывает нечисловой level', () => {
    localStorage.setItem(
      PELVIC_LOG_KEY,
      JSON.stringify([
        { date: '2026-12-01', level: 'abc' },
        { date: '2026-12-02', level: 2 },
        { date: '2026-12-03', level: '3' },
        { date: '2026-12-04' },
      ]),
    );
    const loaded = loadPelvicLog();
    expect(loaded.map((e) => e.date)).toEqual(['2026-12-02', '2026-12-03']);
    expect(loaded.map((e) => e.level)).toEqual([2, 3]);
    localStorage.removeItem(PELVIC_LOG_KEY);
  });

  it('отказ localStorage.setItem → data-pelvic-save-error вместо «сохранено»; успех снимает', () => {
    localStorage.removeItem(PELVIC_LOG_KEY);
    const { container } = render(<StrengthPelvicFloorCard />);
    fireEvent.click(screen.getByRole('button', { name: /Тазовое дно/ }));
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const btn = container.querySelector('[data-pelvic-level="2"]') as HTMLButtonElement;
    fireEvent.click(btn);
    const err = container.querySelector('[data-pelvic-save-error]');
    expect(err).toBeTruthy();
    expect(err!.textContent || '').toContain('Не сохранено локально');
    expect(container.querySelector('[data-pelvic-saved]')).toBeNull();

    spy.mockRestore();
    fireEvent.click(container.querySelector('[data-pelvic-level="1"]') as HTMLButtonElement);
    expect(container.querySelector('[data-pelvic-save-error]')).toBeNull();
    expect(container.querySelector('[data-pelvic-saved]')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(PELVIC_LOG_KEY) || '[]').length).toBe(1);
  });
});
