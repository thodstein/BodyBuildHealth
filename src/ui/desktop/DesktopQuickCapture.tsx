/**
 * DesktopQuickCapture.tsx — Spotlight быстрого ввода (Ctrl+Shift+N, план 3.0 §6.3).
 *
 * Живой разбор строки через `parseQuickCapture`, превью записи, подсказки
 * формата; Enter сохраняет через `applyQuickCapture` в существующие дневники,
 * после успеха показывает summary и «Отменить» (5 с). Esc/клик по подложке
 * закрывают и возвращают фокус; Tab удерживается внутри панели.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import {
  parseQuickCapture,
  quickCaptureKindLabel,
  QUICK_CAPTURE_EXAMPLES,
  type QuickCaptureError,
  type QuickCaptureKind,
  type QuickCapturePayload,
} from '../../core/desktop-quick-capture';
import { applyQuickCapture, type QuickCaptureApplyError } from '../../core/desktop-quick-capture-apply';

export interface DesktopQuickCaptureSavedInfo {
  kind: string;
  summary: string;
  undo: () => void;
}

export interface DesktopQuickCaptureProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (info: DesktopQuickCaptureSavedInfo) => void;
  initialText?: string;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const KIND_ICON: Record<QuickCaptureKind, string> = {
  weight: '⚖',
  bp: '♥',
  sleep: '☾',
  water: '≈',
  meal: '◍',
  note: '✎',
  workout: '▲',
  reminder: '◷',
};

function formatNumber(value: number, locale: 'ru' | 'en'): string {
  return locale === 'en' ? String(value) : String(value).replace('.', ',');
}

function describePayload(payload: QuickCapturePayload, locale: 'ru' | 'en'): string {
  switch (payload.kind) {
    case 'weight':
      return locale === 'en'
        ? `Weight ${payload.kg} kg → weight diary`
        : `Вес ${formatNumber(payload.kg, locale)} кг → дневник веса`;
    case 'bp': {
      const pulse =
        payload.pulse === null ? '' : locale === 'en' ? `, pulse ${payload.pulse}` : `, пульс ${payload.pulse}`;
      const reading = `${payload.systolic}/${payload.diastolic}${pulse}`;
      return locale === 'en'
        ? `Blood pressure ${reading} → blood pressure diary`
        : `Давление ${reading} → дневник давления`;
    }
    case 'sleep':
      return locale === 'en'
        ? `Sleep ${payload.hours} h → sleep diary`
        : `Сон ${formatNumber(payload.hours, locale)} ч → дневник сна`;
    case 'water':
      return locale === 'en' ? `Water ${payload.ml} ml → today's water` : `Вода ${payload.ml} мл → вода за сегодня`;
    case 'meal': {
      const ru: string[] = [];
      const en: string[] = [];
      if (payload.kcal !== null) {
        ru.push(`${payload.kcal} ккал`);
        en.push(`${payload.kcal} kcal`);
      }
      if (payload.protein !== null) {
        ru.push(`Б ${formatNumber(payload.protein, locale)} г`);
        en.push(`P ${payload.protein} g`);
      }
      if (payload.fat !== null) {
        ru.push(`Ж ${formatNumber(payload.fat, locale)} г`);
        en.push(`F ${payload.fat} g`);
      }
      if (payload.carbs !== null) {
        ru.push(`У ${formatNumber(payload.carbs, locale)} г`);
        en.push(`C ${payload.carbs} g`);
      }
      if (locale === 'en') {
        const name = payload.name ? `"${payload.name}": ` : '';
        return `Meal ${name}${en.join(', ')} → food diary`;
      }
      const name = payload.name ? `«${payload.name}»: ` : '';
      return `Приём пищи ${name}${ru.join(', ')} → дневник питания`;
    }
    case 'note':
      return locale === 'en' ? `Note: ${payload.text}` : `Заметка: ${payload.text}`;
    case 'workout':
      return locale === 'en'
        ? `Workout: ${payload.text} → training log`
        : `Тренировка: ${payload.text} → журнал тренировок`;
    case 'reminder':
      return locale === 'en' ? `Reminder for today: ${payload.text}` : `Напоминание на сегодня: ${payload.text}`;
    default:
      return '';
  }
}

function parseErrorText(error: QuickCaptureError | undefined, locale: 'ru' | 'en'): string {
  switch (error) {
    case 'empty':
      return pick(
        locale,
        'Введите запись, например: «вес 82,5» или «вода 300».',
        'Type an entry, e.g. "weight 82.5" or "water 300".',
      );
    case 'unknown':
      return pick(
        locale,
        'Формат не распознан. Примеры — ниже: нажмите на пример, чтобы подставить.',
        'Format not recognized. See examples below: click one to fill it in.',
      );
    case 'invalid':
    default:
      return pick(
        locale,
        'Значение вне допустимого диапазона — проверьте число.',
        'Value is out of the allowed range — check the number.',
      );
  }
}

function applyErrorText(error: QuickCaptureApplyError | string, locale: 'ru' | 'en'): string {
  switch (error) {
    case 'unsupported':
      return pick(
        locale,
        'Этот тип записи пока нельзя сохранить из быстрого ввода.',
        'This entry type cannot be saved from Quick Capture yet.',
      );
    case 'storage':
      return pick(
        locale,
        'Не удалось сохранить: хранилище недоступно или переполнено.',
        'Could not save: storage is unavailable or full.',
      );
    case 'limit':
      return pick(
        locale,
        'Достигнут лимит записей — удалите лишние в разделе «Заметки».',
        'Record limit reached — remove some entries in Notes first.',
      );
    default:
      return pick(locale, 'Не удалось сохранить запись.', 'Could not save the entry.');
  }
}

export const DesktopQuickCapture: React.FC<DesktopQuickCaptureProps> = ({ open, onClose, onSaved, initialText }) => {
  const locale = useLocale();
  const [input, setInput] = useState('');
  const [saved, setSaved] = useState<DesktopQuickCaptureSavedInfo | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const overlayCloseGuardRef = useRef(false);

  const parsed = useMemo(() => parseQuickCapture(input), [input]);
  const title = pick(locale, 'Быстрый ввод', 'Quick capture');
  const placeholder = pick(
    locale,
    'вес 82,5 · давление 120/80 пульс 64 · вода 300 · заметка: …',
    'weight 82.5 · bp 120/80 pulse 64 · water 300 · note: …',
  );

  // Открытие: запоминаем фокус, сбрасываем строку/статус, фокус в поле.
  useEffect(() => {
    if (!open) return;
    const previous = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    prevFocusRef.current = previous && previous !== document.body ? previous : null;
    overlayCloseGuardRef.current = false;
    setInput(initialText ?? '');
    setSaved(null);
    setApplyError(null);
    try {
      inputRef.current?.focus();
    } catch {
      /* focus is best-effort */
    }
    return () => {
      const prev = prevFocusRef.current;
      prevFocusRef.current = null;
      try {
        if (prev && prev.isConnected && typeof prev.focus === 'function') prev.focus();
      } catch {
        /* focus return is best-effort */
      }
    };
  }, [open, initialText]);

  // «Отменить» доступно 5 секунд после успешного сохранения.
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => {
      setSaved(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [saved]);

  // Esc закрывает, Tab удерживается внутри панели.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (!active || active === first || !panel.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !panel.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleSave = useCallback(() => {
    const parsedNow = parseQuickCapture(input);
    if (!parsedNow.ok) return;
    const result = applyQuickCapture(parsedNow);
    if (!result.ok) {
      setApplyError(result.error);
      return;
    }
    setApplyError(null);
    const summary = pick(locale, result.summaryRu, result.summaryEn);
    const info: DesktopQuickCaptureSavedInfo = { kind: result.kind, summary, undo: result.undo };
    setInput('');
    setSaved(info);
    try {
      onSaved?.(info);
    } catch {
      /* подписчик тоста не должен ломать сохранение */
    }
  }, [input, locale, onSaved]);

  const handleUndo = useCallback(() => {
    if (!saved) return;
    try {
      saved.undo();
    } catch {
      /* undo — best-effort */
    }
    setSaved(null);
    setApplyError(null);
    setInput('');
    try {
      inputRef.current?.focus();
    } catch {
      /* focus is best-effort */
    }
  }, [saved]);

  const requestOverlayClose = useCallback(() => {
    if (overlayCloseGuardRef.current) return;
    overlayCloseGuardRef.current = true;
    onClose();
  }, [onClose]);

  if (!open) return null;

  const showParseError = !saved && !parsed.ok;
  const showSaved = saved !== null;

  return (
    <div
      className="d-qc-overlay d-dialog-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestOverlayClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestOverlayClose();
      }}
    >
      <div className="d-qc-panel" role="dialog" aria-modal="true" aria-label={title} ref={panelRef}>
        <input
          ref={inputRef}
          className="d-qc-input"
          type="text"
          value={input}
          placeholder={placeholder}
          aria-label={title}
          aria-invalid={!parsed.ok && input.trim() !== '' ? true : undefined}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setInput(event.target.value);
            setApplyError(null);
            if (saved) setSaved(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              handleSave();
            }
          }}
        />

        <div className="d-qc-chips">
          {!showSaved && parsed.ok && parsed.payload ? (
            <span className="d-qc-chip">
              <span aria-hidden="true">{KIND_ICON[parsed.payload.kind]}</span>
              {quickCaptureKindLabel(parsed.payload.kind, locale)}
            </span>
          ) : null}
          {!showSaved && !parsed.ok && input.trim() !== '' ? (
            <span className="d-qc-chip d-qc-chip--error">{pick(locale, 'Не распознано', 'Not recognized')}</span>
          ) : null}
        </div>

        {!showSaved && parsed.ok && parsed.payload ? (
          <div className="d-qc-preview">{describePayload(parsed.payload, locale)}</div>
        ) : null}

        {showParseError ? (
          <div className="d-qc-error" role="alert">
            {parseErrorText(parsed.error, locale)}
          </div>
        ) : null}

        {applyError && !showSaved ? (
          <div className="d-qc-error" role="alert">
            {applyErrorText(applyError, locale)}
          </div>
        ) : null}

        {showSaved && saved ? (
          <div className="d-qc-saved" role="status">
            <span>{saved.summary}</span>
            <button type="button" className="d-qc-example d-qc-undo" onClick={handleUndo}>
              {pick(locale, 'Отменить', 'Undo')}
            </button>
          </div>
        ) : null}

        <div className="d-qc-examples">
          {QUICK_CAPTURE_EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              className="d-qc-example"
              onClick={() => {
                setInput(example);
                setApplyError(null);
                if (saved) setSaved(null);
                try {
                  inputRef.current?.focus();
                } catch {
                  /* focus is best-effort */
                }
              }}
            >
              {example}
            </button>
          ))}
        </div>

        <div className="d-qc-help">
          <kbd className="d-qc-key">Enter</kbd> — {pick(locale, 'сохранить', 'save')} ·{' '}
          <kbd className="d-qc-key">Esc</kbd> — {pick(locale, 'закрыть', 'close')}
        </div>
      </div>
    </div>
  );
};

export default DesktopQuickCapture;
