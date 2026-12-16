/**
 * ConfirmDialog.tsx — F4: replacement for window.confirm() with app-style glass UI.
 *
 * Usage:
 *   const { confirm } = useConfirmDialog();
 *   const ok = await confirm({ title: 'Удалить?', message: 'Будет потеряно N элементов', confirmLabel: 'Удалить', danger: true });
 *   if (ok) doDelete();
 */
import React, {
  useState,
  useCallback,
  useMemo,
  useRef,
  useEffect,
  useId,
  createContext,
  useContext,
  type ReactNode,
} from 'react';
import { ACCENT, BTN, BTN_GHOST } from './training-ui';
import { useAndroidBackHandler } from '../../../core/use-android-back';

interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export type ConfirmChoice = 'confirm' | 'cancel' | 'dismiss';

interface ConfirmDialogState {
  open: boolean;
  options: ConfirmOptions;
  resolve: ((choice: ConfirmChoice) => void) | null;
}

interface ConfirmDialogApi {
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  confirmChoice: (opts: ConfirmOptions) => Promise<ConfirmChoice>;
}

const ConfirmDialogContext = createContext<ConfirmDialogApi | null>(null);

export const ConfirmDialogProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [state, setState] = useState<ConfirmDialogState>({ open: false, options: { message: '' }, resolve: null });
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const pendingRef = useRef<((choice: ConfirmChoice) => void) | null>(null);
  const titleId = useId();
  const messageId = useId();

  const confirmChoice = useCallback((opts: ConfirmOptions): Promise<ConfirmChoice> => {
    return new Promise<ConfirmChoice>((resolve) => {
      // Повторный вызов при уже открытом диалоге: прежний промис не должен
      // «зависнуть» навсегда — закрываем его как dismiss.
      pendingRef.current?.('dismiss');
      pendingRef.current = resolve;
      setState({ open: true, options: opts, resolve });
    });
  }, []);

  // Размонтирование провайдера с открытым диалогом: ожидающий промис не виснет.
  useEffect(
    () => () => {
      pendingRef.current?.('dismiss');
      pendingRef.current = null;
    },
    [],
  );

  const confirm = useCallback(
    (opts: ConfirmOptions): Promise<boolean> => confirmChoice(opts).then((choice) => choice === 'confirm'),
    [confirmChoice],
  );

  // Раньше value создавался инлайн: каждый показ/скрытие диалога
  // перерисовывал всех потребителей `confirm()` (12 мест).
  const contextValue = useMemo(() => ({ confirm, confirmChoice }), [confirm, confirmChoice]);

  const handleClose = (choice: ConfirmChoice) => {
    // pendingRef — тот же resolve, что в state: резолвим один раз и чистим оба.
    if (pendingRef.current === state.resolve) pendingRef.current = null;
    state.resolve?.(choice);
    setState({ open: false, options: { message: '' }, resolve: null });
  };

  // АПК: системная «назад» закрывает диалог (dismiss, а не выбор пользователя).
  useAndroidBackHandler(state.open, () => handleClose('dismiss'));

  const danger = state.options.danger;
  const confirmColor = danger ? '#ef4444' : ACCENT;
  const confirmBg = danger ? 'linear-gradient(135deg,#ef4444,#dc2626)' : 'linear-gradient(135deg,#00e68a,#00c8a0)';

  // Свежий handleClose для keydown-слушателя: пока диалог открыт, options могут
  // смениться повторным confirmChoice, а слушатель перевзводить не нужно.
  const handleCloseRef = useRef(handleClose);
  handleCloseRef.current = handleClose;

  useEffect(() => {
    if (!state.open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    // Danger-подтверждение: фокус на безопасной «Отмене» (Enter не удаляет).
    // Обычное подтверждение: фокус на «OK» (текущее поведение autoFocus).
    const initialFocus = danger ? cancelRef.current : confirmRef.current;
    (initialFocus ?? cancelRef.current)?.focus?.();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // Верхний слой: гасим событие в capture-фазе, чтобы TrainingModal /
        // ExerciseLabPicker под диалогом не закрылись тем же Escape.
        event.preventDefault();
        event.stopPropagation();
        handleCloseRef.current('dismiss');
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => !el.hasAttribute('disabled'));
        if (focusable.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (
          event.shiftKey &&
          (active === first || active === dialogRef.current || !dialogRef.current.contains(active))
        ) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (active === last || !dialogRef.current.contains(active))) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      previousFocus?.focus?.();
    };
  }, [state.open, danger]);

  return (
    <ConfirmDialogContext.Provider value={contextValue}>
      {children}
      {state.open && (
        <div
          className="train-confirm"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleClose('dismiss');
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: 'rgba(0,0,0,0.7)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={state.options.title ? titleId : undefined}
            aria-label={state.options.title ? undefined : 'Подтверждение действия'}
            aria-describedby={messageId}
            tabIndex={-1}
            className="train-confirm-card"
            style={{
              background: 'rgba(26,28,38,0.95)',
              backdropFilter: 'blur(20px) saturate(160%)',
              border: `1px solid ${confirmColor}44`,
              borderRadius: 16,
              padding: 20,
              maxWidth: 360,
              width: '100%',
              boxShadow: `0 20px 60px rgba(0,0,0,0.6), 0 0 0 1px ${confirmColor}22`,
              outline: 'none',
            }}
          >
            {state.options.title && (
              <div id={titleId} style={{ fontSize: 14, fontWeight: 800, color: confirmColor, marginBottom: 8 }}>
                {danger ? '⚠ ' : ''}
                {state.options.title}
              </div>
            )}
            <div id={messageId} style={{ fontSize: 12, color: '#fff', lineHeight: 1.5, marginBottom: 16 }}>
              {state.options.message}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                ref={cancelRef}
                type="button"
                onClick={() => handleClose('cancel')}
                style={{ ...BTN_GHOST, flex: 1, borderColor: 'rgba(255,255,255,0.15)', color: '#fff' }}
              >
                {state.options.cancelLabel || 'Отмена'}
              </button>
              <button
                ref={confirmRef}
                type="button"
                onClick={() => handleClose('confirm')}
                style={{ ...BTN, flex: 1, background: confirmBg, color: danger ? '#fff' : '#06281c' }}
              >
                {state.options.confirmLabel || 'OK'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmDialogContext.Provider>
  );
};

const fallbackConfirmChoice = (opts: ConfirmOptions): Promise<ConfirmChoice> =>
  Promise.resolve(window.confirm(opts.message) ? 'confirm' : 'cancel');
const fallbackConfirm = (opts: ConfirmOptions): Promise<boolean> => Promise.resolve(window.confirm(opts.message));
const FALLBACK_API: ConfirmDialogApi = { confirm: fallbackConfirm, confirmChoice: fallbackConfirmChoice };

export function useConfirmDialog(): ConfirmDialogApi {
  const ctx = useContext(ConfirmDialogContext);
  if (!ctx) {
    // Fallback to window.confirm if provider is not mounted (e.g., in tests)
    return FALLBACK_API;
  }
  return ctx;
}
