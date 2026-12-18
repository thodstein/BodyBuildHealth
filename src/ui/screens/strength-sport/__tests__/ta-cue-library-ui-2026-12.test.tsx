import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { StrengthCueLibraryCard } from '../StrengthCueLibraryCard';
import { CUE_LIBRARY } from '../../../../engines/strength-sport/strength-sport-cue-library.engine';

describe('P1-8 UI: библиотека cue/дриллов', () => {
  it('lazyBody: до раскрытия тело (поиск/записи) не монтируется', () => {
    const { container } = render(<StrengthCueLibraryCard />);
    expect(container.querySelector('[data-ss="cue-library"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-cue-id]').length).toBe(0);
    expect(container.querySelector('input[type="search"]')).toBeNull();
    const head = container.querySelector('button.ss-sec-head') as HTMLButtonElement;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(container.querySelectorAll('[data-cue-id]').length).toBeGreaterThan(0);
  });

  it('открывается, показывает записи с причиной/cue/дриллом/источником', () => {
    const { container } = render(<StrengthCueLibraryCard />);
    fireEvent.click(screen.getByRole('button', { name: /ошибка → причина → cue → дрилл/i }));
    const items = container.querySelectorAll('[data-cue-id]');
    expect(items.length).toBeGreaterThan(0);
    const first = items[0].textContent || '';
    expect(first).toContain('Причина:');
    expect(first).toContain('Cue:');
    expect(first).toContain('Дриллы:');
    // Показывается вся библиотека при «Все» (без среза 24)
    expect(items.length).toBe(CUE_LIBRARY.length);
    expect(items.length).toBeGreaterThan(24);
  });

  it('фильтр по движению и поиск работают', () => {
    const { container } = render(<StrengthCueLibraryCard />);
    fireEvent.click(screen.getByRole('button', { name: /ошибка → причина → cue → дрилл/i }));
    fireEvent.click(container.querySelector('[data-cue-lift="strongman"]') as HTMLElement);
    const strongItems = Array.from(container.querySelectorAll('[data-cue-id]'));
    expect(strongItems.length).toBeGreaterThan(0);
    expect(strongItems.every((el) => (el.textContent || '').includes('strongman'))).toBe(true);
    fireEvent.click(container.querySelector('[data-cue-lift="all"]') as HTMLElement);
    fireEvent.change(screen.getByLabelText('Поиск по библиотеке техники'), { target: { value: 'рыв' } });
    expect(container.querySelectorAll('[data-cue-id]').length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Поиск по библиотеке техники'), { target: { value: 'zzzzzz' } });
    expect(container.querySelectorAll('[data-cue-id]').length).toBe(0);
    expect(container.textContent).toContain('Ничего не найдено');
  });
});
