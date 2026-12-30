/**
 * desktop-find-bar.test.tsx — панель «Найти на странице» (Ctrl+F) Windows-оболочки:
 * фокус/выделение, дебаунс 180 мс, счётчик «N из M» / «Нет совпадений», Enter/Shift+Enter,
 * prev/next, Esc/кнопка закрытия, очистка при размонтировании, защита от устаревших
 * ответов моста и EN-локаль.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { desktopFindInPage, desktopStopFindInPage } from '../../core/desktop-bridge';
import { setLocale } from '../../data/interactions-labels';
import { DesktopFindBar } from '../desktop/DesktopFindBar';

vi.mock('../../core/desktop-bridge', () => ({
  desktopFindInPage: vi.fn(),
  desktopStopFindInPage: vi.fn(),
}));

const findMock = vi.mocked(desktopFindInPage);
const stopMock = vi.mocked(desktopStopFindInPage);

function renderBar(open = true) {
  const onClose = vi.fn();
  const view = render(<DesktopFindBar open={open} onClose={onClose} />);
  return { ...view, onClose };
}

async function advanceDebounce(ms = 180) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function flushPromises() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function countText(container: HTMLElement): string {
  return container.querySelector('.d-findbar-count')?.textContent ?? '';
}

beforeEach(() => {
  vi.useFakeTimers();
  findMock.mockReset();
  stopMock.mockReset();
  stopMock.mockResolvedValue(true);
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setLocale('ru');
});

describe('DesktopFindBar', () => {
  it('1. закрытая панель возвращает null, не слушает Esc и не трогает мост', () => {
    const { container, onClose } = renderBar(false);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('search')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(findMock).not.toHaveBeenCalled();
    expect(stopMock).not.toHaveBeenCalled();
  });

  it('2. открытая панель: role=search, поле в фокусе, подписи и пустой счётчик', () => {
    const { container } = renderBar(true);
    const bar = screen.getByRole('search', { name: 'Поиск по странице' });
    expect(bar.classList.contains('d-findbar')).toBe(true);
    const input = screen.getByLabelText('Текст для поиска') as HTMLInputElement;
    expect(input.classList.contains('d-findbar-input')).toBe(true);
    expect(input.getAttribute('placeholder')).toBe('Найти на странице');
    expect(document.activeElement).toBe(input);
    expect(countText(container)).toBe('');
    expect(container.querySelector('[data-act="prev"]')?.getAttribute('aria-label')).toBe('Предыдущее совпадение');
    expect(container.querySelector('[data-act="next"]')?.getAttribute('aria-label')).toBe('Следующее совпадение');
    expect(container.querySelector('[data-act="close"]')?.getAttribute('aria-label')).toBe('Закрыть поиск');
  });

  it('3. ввод запускает поиск после дебаунса 180 мс и показывает «1 из 3»', async () => {
    findMock.mockResolvedValue({ matches: 3, activeMatchOrdinal: 1 });
    const { container } = renderBar(true);
    const input = screen.getByLabelText('Текст для поиска');
    fireEvent.change(input, { target: { value: 'жим' } });
    expect(findMock).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(179);
    });
    expect(findMock).not.toHaveBeenCalled();
    await advanceDebounce(1);
    expect(findMock).toHaveBeenCalledTimes(1);
    expect(findMock).toHaveBeenCalledWith('жим', { forward: true });
    expect(countText(container)).toBe('1 из 3');
  });

  it('4. пустой/пробельный текст останавливает поиск и очищает счётчик', async () => {
    findMock.mockResolvedValue({ matches: 5, activeMatchOrdinal: 2 });
    const { container } = renderBar(true);
    const input = screen.getByLabelText('Текст для поиска');
    fireEvent.change(input, { target: { value: 'присед' } });
    await advanceDebounce();
    expect(countText(container)).toBe('2 из 5');

    stopMock.mockClear();
    fireEvent.change(input, { target: { value: '   ' } });
    await advanceDebounce();
    expect(stopMock).toHaveBeenCalledWith('clearSelection');
    expect(findMock).toHaveBeenCalledTimes(1);
    expect(countText(container)).toBe('');
  });

  it('5. Enter/Shift+Enter и кнопки-стрелки ищут следующее/предыдущее без дебаунса', async () => {
    findMock.mockResolvedValueOnce({ matches: 4, activeMatchOrdinal: 2 });
    const { container } = renderBar(true);
    const input = screen.getByLabelText('Текст для поиска');
    fireEvent.change(input, { target: { value: 'тяга' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await flushPromises();
    expect(findMock).toHaveBeenLastCalledWith('тяга', { forward: true, findNext: true });
    expect(countText(container)).toBe('2 из 4');
    // Отложенный дебаунс отменён — повторного поиска нет.
    await advanceDebounce();
    expect(findMock).toHaveBeenCalledTimes(1);

    findMock.mockResolvedValueOnce({ matches: 4, activeMatchOrdinal: 1 });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    await flushPromises();
    expect(findMock).toHaveBeenLastCalledWith('тяга', { forward: false, findNext: true });
    expect(countText(container)).toBe('1 из 4');

    findMock.mockResolvedValueOnce({ matches: 4, activeMatchOrdinal: 3 });
    fireEvent.click(container.querySelector('[data-act="next"]') as HTMLElement);
    await flushPromises();
    expect(findMock).toHaveBeenLastCalledWith('тяга', { forward: true, findNext: true });
    expect(countText(container)).toBe('3 из 4');

    findMock.mockResolvedValueOnce({ matches: 4, activeMatchOrdinal: 4 });
    fireEvent.click(container.querySelector('[data-act="prev"]') as HTMLElement);
    await flushPromises();
    expect(findMock).toHaveBeenLastCalledWith('тяга', { forward: false, findNext: true });
    expect(countText(container)).toBe('4 из 4');
  });

  it('6. Esc в поле, Esc на document и кнопка закрытия снимают поиск и вызывают onClose', async () => {
    const { container, onClose } = renderBar(true);
    const input = screen.getByLabelText('Текст для поиска');

    fireEvent.change(input, { target: { value: 'жим' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(stopMock).toHaveBeenCalledWith('clearSelection');
    expect(onClose).toHaveBeenCalledTimes(1);
    await advanceDebounce();
    expect(findMock).not.toHaveBeenCalled();

    stopMock.mockClear();
    onClose.mockClear();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(stopMock).toHaveBeenCalledWith('clearSelection');
    expect(onClose).toHaveBeenCalledTimes(1);

    stopMock.mockClear();
    onClose.mockClear();
    fireEvent.click(container.querySelector('[data-act="close"]') as HTMLElement);
    expect(stopMock).toHaveBeenCalledWith('clearSelection');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('7. устаревший ответ игнорируется (два запроса, ответы в обратном порядке)', async () => {
    let resolveFirst!: (value: { matches: number; activeMatchOrdinal: number } | null) => void;
    let resolveSecond!: (value: { matches: number; activeMatchOrdinal: number } | null) => void;
    const first = new Promise<{ matches: number; activeMatchOrdinal: number } | null>((resolve) => {
      resolveFirst = resolve;
    });
    const second = new Promise<{ matches: number; activeMatchOrdinal: number } | null>((resolve) => {
      resolveSecond = resolve;
    });
    findMock.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const { container } = renderBar(true);
    const input = screen.getByLabelText('Текст для поиска');

    fireEvent.change(input, { target: { value: 'жим' } });
    await act(async () => {
      vi.advanceTimersByTime(180);
    });
    expect(findMock).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: 'жим лежа' } });
    await act(async () => {
      vi.advanceTimersByTime(180);
    });
    expect(findMock).toHaveBeenCalledTimes(2);
    expect(findMock).toHaveBeenLastCalledWith('жим лежа', { forward: true });

    await act(async () => {
      resolveSecond({ matches: 4, activeMatchOrdinal: 2 });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(countText(container)).toBe('2 из 4');

    await act(async () => {
      resolveFirst({ matches: 99, activeMatchOrdinal: 9 });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(countText(container)).toBe('2 из 4');
  });

  it('8. ошибка/пустой ответ моста не ломают панель; «Нет совпадений» только при matches === 0', async () => {
    const { container } = renderBar(true);
    const input = screen.getByLabelText('Текст для поиска');

    findMock.mockRejectedValueOnce(new Error('ipc failed'));
    fireEvent.change(input, { target: { value: 'ошибка' } });
    await advanceDebounce();
    expect(countText(container)).toBe('');

    findMock.mockResolvedValueOnce(null);
    fireEvent.change(input, { target: { value: 'пусто' } });
    await advanceDebounce();
    expect(countText(container)).toBe('');

    findMock.mockResolvedValueOnce({ matches: 0, activeMatchOrdinal: 0 });
    fireEvent.change(input, { target: { value: 'нет' } });
    await advanceDebounce();
    expect(countText(container)).toBe('Нет совпадений');
  });

  it('9. размонтирование и закрытие открытой панели снимают поиск', () => {
    const onClose = vi.fn();
    const { rerender, unmount } = render(<DesktopFindBar open onClose={onClose} />);
    expect(stopMock).not.toHaveBeenCalled();
    rerender(<DesktopFindBar open={false} onClose={onClose} />);
    expect(stopMock).toHaveBeenCalledWith('clearSelection');

    stopMock.mockClear();
    rerender(<DesktopFindBar open onClose={onClose} />);
    expect(stopMock).not.toHaveBeenCalled();
    unmount();
    expect(stopMock).toHaveBeenCalledWith('clearSelection');
  });

  it('10. повторное открытие сохраняет текст, фокусирует и выделяет поле', async () => {
    const onClose = vi.fn();
    findMock.mockResolvedValue({ matches: 1, activeMatchOrdinal: 1 });
    const { rerender } = render(<DesktopFindBar open onClose={onClose} />);
    const input = screen.getByLabelText('Текст для поиска') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'жим' } });
    await advanceDebounce();

    rerender(<DesktopFindBar open={false} onClose={onClose} />);
    expect(screen.queryByRole('search')).toBeNull();
    stopMock.mockClear();

    rerender(<DesktopFindBar open onClose={onClose} />);
    const reopened = screen.getByLabelText('Текст для поиска') as HTMLInputElement;
    expect(reopened.value).toBe('жим');
    expect(document.activeElement).toBe(reopened);
    expect(reopened.selectionStart).toBe(0);
    expect(reopened.selectionEnd).toBe(3);
  });

  it('11. EN-локаль: английские подписи, плейсхолдер и счётчик', async () => {
    setLocale('en');
    findMock.mockResolvedValue({ matches: 2, activeMatchOrdinal: 1 });
    const { container } = renderBar(true);
    expect(screen.getByRole('search', { name: 'Search the page' })).not.toBeNull();
    const input = screen.getByLabelText('Search text') as HTMLInputElement;
    expect(input.getAttribute('placeholder')).toBe('Find on page');
    expect(container.querySelector('[data-act="prev"]')?.getAttribute('aria-label')).toBe('Previous match');
    expect(container.querySelector('[data-act="next"]')?.getAttribute('aria-label')).toBe('Next match');
    expect(container.querySelector('[data-act="close"]')?.getAttribute('aria-label')).toBe('Close search');

    fireEvent.change(input, { target: { value: 'press' } });
    await advanceDebounce();
    expect(countText(container)).toBe('1 of 2');

    findMock.mockResolvedValue({ matches: 0, activeMatchOrdinal: 0 });
    fireEvent.change(input, { target: { value: 'zzz' } });
    await advanceDebounce();
    expect(countText(container)).toBe('No matches');
  });
});
