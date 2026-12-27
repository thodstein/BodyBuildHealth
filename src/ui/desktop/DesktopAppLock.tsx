/**
 * DesktopAppLock.tsx — полноэкранный замок Windows-версии Health Engine.
 *
 * Только desktop-платформа (App.tsx грузит компонент ленивым desktop-чанком
 * и рендерит его вместо APK-шного NativeAppLock). Основной путь — локальный
 * PIN (проверка PBKDF2-SHA256 в `core/desktop-lock`). Windows Hello —
 * необязательная кнопка: она появляется только если пользователь подключил
 * Hello в настройках И система подтверждает доступность WebAuthn; ошибка или
 * отмена Hello никогда не блокирует вход по PIN.
 *
 * Стили — только inline и CSS-переменные темы (styles-desktop.css не трогаем).
 */

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DESKTOP_PIN_MAX, DESKTOP_PIN_MIN, loadDesktopLock, verifyDesktopPin } from '../../core/desktop-lock';
import { authenticateWithBiometrics, isBiometricAvailable } from '../../core/native-bridge';

export interface DesktopAppLockProps {
  onUnlocked: () => void;
}

const LOCK_Z_INDEX = 2147483000;

const overlayStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: LOCK_Z_INDEX,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 24,
  background: 'radial-gradient(circle at 50% 28%, #0d1a2b 0%, #050b16 72%)',
  color: 'var(--text, #f4f7ff)',
  textAlign: 'center',
  fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Inter', 'Segoe UI', Roboto, sans-serif",
};

const titleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 24,
  fontWeight: 900,
  letterSpacing: -0.4,
  color: 'var(--text, #f4f7ff)',
};

const subtitleStyle: React.CSSProperties = {
  marginTop: 8,
  marginBottom: 20,
  fontSize: 13,
  lineHeight: 1.5,
  maxWidth: 320,
  color: 'var(--text-muted, rgba(226,236,255,0.7))',
};

const formStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  gap: 10,
  width: 'min(300px, 100%)',
};

const labelStyle: React.CSSProperties = {
  textAlign: 'left',
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: 0.4,
  textTransform: 'uppercase',
  color: 'var(--text-muted, rgba(226,236,255,0.65))',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 54,
  boxSizing: 'border-box',
  borderRadius: 14,
  border: '1px solid rgba(255,255,255,0.16)',
  background: 'rgba(255,255,255,0.06)',
  color: 'var(--text, #f4f7ff)',
  fontSize: 22,
  fontWeight: 800,
  letterSpacing: 8,
  textAlign: 'center',
  padding: '10px 14px',
  outline: 'none',
};

const primaryButtonStyle: React.CSSProperties = {
  minHeight: 52,
  borderRadius: 16,
  border: 'none',
  cursor: 'pointer',
  fontSize: 15,
  fontWeight: 800,
  color: 'var(--accent-contrast, #0a1a08)',
  background: 'var(--accent-gradient)',
  padding: '12px 20px',
};

const helloButtonStyle: React.CSSProperties = {
  marginTop: 12,
  minHeight: 46,
  width: 'min(300px, 100%)',
  borderRadius: 14,
  border: '1px solid rgba(255,255,255,0.18)',
  background: 'rgba(255,255,255,0.05)',
  color: 'var(--text, #f4f7ff)',
  cursor: 'pointer',
  fontSize: 13,
  fontWeight: 700,
  padding: '10px 16px',
};

const messageStyle: React.CSSProperties = {
  marginTop: 12,
  maxWidth: 320,
  fontSize: 12.5,
  lineHeight: 1.45,
  color: 'var(--danger, #f87171)',
};

function readHelloSaved(): boolean {
  try {
    return loadDesktopLock().hello === true;
  } catch {
    return false;
  }
}

export function DesktopAppLock({ onUnlocked }: DesktopAppLockProps) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [helloSaved] = useState(readHelloSaved);
  const [helloAvailable, setHelloAvailable] = useState(false);
  const [helloBusy, setHelloBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    try {
      inputRef.current?.focus();
    } catch {
      /* фокус — удобство, не критично */
    }
  }, []);

  useEffect(() => {
    if (!helloSaved) return;
    let alive = true;
    Promise.resolve(isBiometricAvailable())
      .then((ok) => {
        if (alive) setHelloAvailable(ok === true);
      })
      .catch(() => {
        if (alive) setHelloAvailable(false);
      });
    return () => {
      alive = false;
    };
  }, [helloSaved]);

  useEffect(() => {
    if (!lockedUntil) return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= lockedUntil) setLockedUntil(0);
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  const remainingSec = lockedUntil > now ? Math.max(1, Math.ceil((lockedUntil - now) / 1000)) : 0;
  const isLockedOut = remainingSec > 0;
  const lockoutText = isLockedOut ? `Слишком много неверных попыток. Повторите через ${remainingSec} с.` : null;
  const message = lockoutText ?? error;
  const showHello = helloSaved && helloAvailable;

  const submit = async () => {
    if (submittingRef.current || busy) return;
    if (lockedUntil && Date.now() < lockedUntil) return;
    const clean = pin.replace(/\D/g, '').slice(0, DESKTOP_PIN_MAX);
    if (!clean) return;
    if (clean.length < DESKTOP_PIN_MIN) {
      setError(`PIN — ${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} цифр.`);
      return;
    }
    submittingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await verifyDesktopPin(clean);
      if (res.ok) {
        setPin('');
        onUnlocked();
        return;
      }
      if (res.locked || res.remainingMs > 0) {
        const wait = Math.max(1, res.remainingMs);
        setLockedUntil(Date.now() + wait);
        setNow(Date.now());
        setError(null);
        return;
      }
      setError(`Неверный PIN. Осталось попыток: ${res.remainingAttempts}.`);
      setPin('');
      try {
        inputRef.current?.focus();
      } catch {
        /* ignore */
      }
    } catch {
      setError('Не удалось проверить PIN. Попробуйте ещё раз.');
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const unlockWithHello = async () => {
    if (helloBusy || busy) return;
    setHelloBusy(true);
    setError(null);
    try {
      const ok = await authenticateWithBiometrics('Разблокировка Health Engine');
      if (ok) {
        onUnlocked();
        return;
      }
      setError('Windows Hello не подтверждён — введите PIN.');
    } catch {
      setError('Windows Hello недоступен — введите PIN.');
    } finally {
      setHelloBusy(false);
    }
  };

  if (typeof document === 'undefined' || !document.body) return null;
  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Приложение заблокировано"
      aria-describedby={message ? 'desktop-lock-message' : undefined}
      data-desktop="app-lock"
      style={overlayStyle}
    >
      <div aria-hidden="true" style={{ fontSize: 46, marginBottom: 8 }}>
        🔒
      </div>
      <h1 style={titleStyle}>Приложение заблокировано</h1>
      <div style={subtitleStyle}>Введите PIN, чтобы открыть Health Engine на этом компьютере</div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        style={formStyle}
      >
        <label htmlFor="desktop-lock-pin" style={labelStyle}>
          PIN
        </label>
        <input
          id="desktop-lock-pin"
          ref={inputRef}
          data-desktop="lock-pin"
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          maxLength={DESKTOP_PIN_MAX}
          value={pin}
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, '').slice(0, DESKTOP_PIN_MAX));
            if (error) setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void submit();
            }
          }}
          disabled={busy}
          aria-invalid={Boolean(message)}
          aria-describedby={message ? 'desktop-lock-message' : undefined}
          placeholder={`${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} цифр`}
          style={inputStyle}
        />
        <button
          type="submit"
          data-desktop="lock-submit"
          disabled={busy || isLockedOut}
          style={{
            ...primaryButtonStyle,
            opacity: busy || isLockedOut ? 0.6 : 1,
            cursor: busy || isLockedOut ? 'default' : 'pointer',
          }}
        >
          {busy ? 'Проверяем…' : 'Разблокировать'}
        </button>
      </form>

      {message && (
        <div id="desktop-lock-message" role="alert" data-desktop="lock-message" style={messageStyle}>
          {message}
        </div>
      )}

      {showHello && (
        <button
          type="button"
          data-desktop="lock-hello"
          onClick={() => void unlockWithHello()}
          disabled={helloBusy || busy}
          style={{ ...helloButtonStyle, opacity: helloBusy || busy ? 0.6 : 1 }}
        >
          {helloBusy ? 'Ждите…' : 'Windows Hello'}
        </button>
      )}
    </div>,
    document.body,
  );
}

export default DesktopAppLock;
