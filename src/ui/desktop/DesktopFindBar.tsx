/**
 * DesktopFindBar.tsx — плавающая панель «Найти на странице» (Ctrl+F) Windows-оболочки.
 *
 * Ввод текста с дебаунсом 180 мс запускает Electron findInPage; Enter/Shift+Enter
 * (и кнопки-стрелки) переходят к следующему/предыдущему совпадению. Esc и кнопка
 * закрытия снимают подсветку и закрывают панель. Устаревшие ответы моста
 * игнорируются по номеру запроса.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { desktopFindInPage, desktopStopFindInPage, type DesktopFindInPageResult } from '../../core/desktop-bridge';
import { pick, useLocale } from '../../data/interactions-labels';
import { DesktopIcon } from './DesktopIcons';

export interface DesktopFindBarProps {
  open: boolean;
  onClose: () => void;
  /** Счётчик открытий из Ctrl+F: повторное нажатие возвращает фокус в поле. */
  focusToken?: number;
}

const FIND_DEBOUNCE_MS = 180;

function stopFindSafely(): void {
  try {
    Promise.resolve(desktopStopFindInPage('clearSelection')).catch(() => undefined);
  } catch {
    /* мост недоступен — просто закрываем панель */
  }
}

export const DesktopFindBar: React.FC<DesktopFindBarProps> = ({ open, onClose, focusToken = 0 }) => {
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const [count, setCount] = useState<DesktopFindInPageResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef = useRef(0);

  const clearDebounce = useCallback(() => {
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }, []);

  const runSearch = useCallback(async (raw: string, options?: { forward?: boolean; findNext?: boolean }) => {
    const seq = ++seqRef.current;
    const text = raw.trim();
    if (!text) {
      setCount(null);
      stopFindSafely();
      return;
    }
    let result: DesktopFindInPageResult | null = null;
    try {
      result = await desktopFindInPage(text, options);
    } catch {
      result = null;
    }
    if (seq !== seqRef.current) return;
    setCount(result);
  }, []);

  const handleClose = useCallback(() => {
    clearDebounce();
    seqRef.current += 1;
    setCount(null);
    stopFindSafely();
    onClose();
  }, [clearDebounce, onClose]);

  // При открытии (и по повторному Ctrl+F) фокусируем поле и выделяем текст.
  useEffect(() => {
    if (!open) return;
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [open, focusToken]);

  // Закрытие/размонтирование открытой панели снимает подсветку и отменяет дебаунс.
  useEffect(() => {
    if (!open) return;
    return () => {
      clearDebounce();
      seqRef.current += 1;
      stopFindSafely();
    };
  }, [open, clearDebounce]);

  // Esc в любом месте страницы, пока панель открыта.
  useEffect(() => {
    if (!open) return;
    const handleDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      handleClose();
    };
    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => document.removeEventListener('keydown', handleDocumentKeyDown);
  }, [open, handleClose]);

  if (!open) return null;

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setQuery(value);
    seqRef.current += 1;
    clearDebounce();
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      void runSearch(value, { forward: true });
    }, FIND_DEBOUNCE_MS);
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      handleClose();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      clearDebounce();
      void runSearch(query, { forward: !event.shiftKey, findNext: true });
    }
  };

  const stepMatch = (forward: boolean) => {
    clearDebounce();
    void runSearch(query, { forward, findNext: true });
  };

  const trimmedQuery = query.trim();
  const countText =
    !trimmedQuery || !count
      ? ''
      : count.matches <= 0
        ? pick(locale, 'Нет совпадений', 'No matches')
        : pick(
            locale,
            `${count.activeMatchOrdinal} из ${count.matches}`,
            `${count.activeMatchOrdinal} of ${count.matches}`,
          );

  return (
    <div className="d-findbar" role="search" aria-label={pick(locale, 'Поиск по странице', 'Search the page')}>
      <DesktopIcon name="search" size={16} />
      <input
        ref={inputRef}
        type="text"
        className="d-findbar-input"
        autoFocus
        maxLength={200}
        value={query}
        placeholder={pick(locale, 'Найти на странице', 'Find on page')}
        aria-label={pick(locale, 'Текст для поиска', 'Search text')}
        onChange={handleChange}
        onKeyDown={handleInputKeyDown}
      />
      <span className="d-findbar-count" aria-live="polite">
        {countText}
      </span>
      <button
        type="button"
        className="d-findbar-btn"
        data-act="prev"
        aria-label={pick(locale, 'Предыдущее совпадение', 'Previous match')}
        onClick={() => stepMatch(false)}
      >
        <DesktopIcon name="back" size={16} />
      </button>
      <button
        type="button"
        className="d-findbar-btn"
        data-act="next"
        aria-label={pick(locale, 'Следующее совпадение', 'Next match')}
        onClick={() => stepMatch(true)}
      >
        <DesktopIcon name="forward" size={16} />
      </button>
      <button
        type="button"
        className="d-findbar-btn"
        data-act="close"
        aria-label={pick(locale, 'Закрыть поиск', 'Close search')}
        onClick={handleClose}
      >
        <DesktopIcon name="close" size={16} />
      </button>
    </div>
  );
};
