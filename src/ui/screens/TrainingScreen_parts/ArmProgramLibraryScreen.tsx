/**
 * ArmProgramLibraryScreen.tsx — wave 21 (P2 #11): отдельный полноэкранный
 * менеджер библиотеки программ ARM. Оборачивает существующий
 * ArmProgramLibraryPicker (поиск/фильтры/список), добавляет заголовок, кнопку
 * закрытия, Escape/Tab-трап, возврат фокуса и Android back — на конструкторе
 * открывается кнопкой, не заменяя встроенный блок «Библиотека программ».
 *
 * Без raw-hex (только CSS-токены/var), без нативных select/checkbox,
 * тач-цели ≥44 px, portal в body для корректного fixed-оверлея в WebView.
 */
import React from 'react';
import ReactDOM from 'react-dom';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import type { ArmProgramEntry } from '../../../engines/arm/arm-program-library';
import { useLocale } from '../../../data/interactions-labels';
import { ArmProgramLibraryPicker } from './ArmProgramLibraryPicker';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]):not([tabindex="-1"]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const focusableIn = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true',
  );

export const ArmProgramLibraryScreen: React.FC<{
  open: boolean;
  onClose: () => void;
  onPick?: (entry: ArmProgramEntry) => void;
  onPickBuild?: (entry: ArmProgramEntry) => void;
}> = ({ open, onClose, onPick, onPickBuild }) => {
  const locale = useLocale();
  const t = (ru: string, en: string) => (locale === 'en' ? en : ru);
  const titleId = React.useId();
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const restoreRef = React.useRef<HTMLElement | null>(null);
  // Колбэк закрытия держим в ref: при inline-пропсе из родителя эффект фокуса
  // не должен перезапускаться/возвращать фокус наружу на каждом ре-рендере.
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;
  const closeStable = React.useCallback(() => {
    onCloseRef.current?.();
  }, []);
  useAndroidBackHandler(open, closeStable);

  React.useEffect(() => {
    if (!open) return;
    restoreRef.current = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (e.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = focusableIn(dialog);
      if (focusable.length === 0) {
        e.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && dialog.contains(active);
      const onDialog = active === dialog;
      if (e.shiftKey && (active === first || onDialog || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || onDialog || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      restoreRef.current?.focus?.();
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const finish = (fn?: (entry: ArmProgramEntry) => void) => (entry: ArmProgramEntry) => {
    fn?.(entry);
    onClose();
  };

  return ReactDOM.createPortal(
    <div className="train-arm ath-scope" data-arm="program-library-screen-portal">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-arm="program-library-screen"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 6000,
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--surface-canvas)',
          color: 'var(--text)',
          paddingTop: 'max(0px, env(safe-area-inset-top))',
          paddingBottom: 'max(0px, env(safe-area-inset-bottom))',
          boxSizing: 'border-box',
        }}
      >
        <header
          style={{
            flex: '0 0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 12px',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <h2
            id={titleId}
            style={{
              margin: 0,
              fontSize: 15,
              fontWeight: 800,
              color: 'var(--text)',
            }}
          >
            {t('📚 Библиотека программ ARM', '📚 ARM program library')}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="ad-btn"
            data-variant="ghost"
            data-arm="program-library-screen-close"
            aria-label={t('Закрыть библиотеку программ', 'Close program library')}
            onClick={onClose}
            style={{ minHeight: 44, minWidth: 44 }}
          >
            {t('✕ Закрыть', '✕ Close')}
          </button>
        </header>
        <div
          data-arm="program-library-screen-body"
          style={{
            flex: '1 1 auto',
            minHeight: 0,
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
            padding: '10px 12px 16px',
            boxSizing: 'border-box',
          }}
        >
          <div className="ad-muted" style={{ fontSize: 11, marginBottom: 8 }}>
            {t(
              'Полный экран библиотеки: поиск, фильтры и выбор программы; «Выбрать» заполнит параметры конструктора, «⚡ Выбрать и собрать» сразу построит план.',
              'Full-screen library: search, filters and program selection; "Select" fills the constructor parameters, "⚡ Select and build" builds the plan right away.',
            )}
          </div>
          <ArmProgramLibraryPicker onPick={finish(onPick)} onPickBuild={finish(onPickBuild)} />
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default ArmProgramLibraryScreen;
