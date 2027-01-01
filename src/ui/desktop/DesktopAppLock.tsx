/**
 * DesktopAppLock.tsx — полноэкранный замок Windows-версии Health Engine.
 *
 * Только desktop-платформа (App.tsx грузит компонент ленивым desktop-чанком
 * и рендерит его вместо APK-шного NativeAppLock). Основной путь — локальный
 * PIN (проверка PBKDF2-SHA256 в `core/desktop-lock`). Дополнительный способ
 * (WebAuthn или нативный UserConsentVerifier) берётся ТОЛЬКО из единой
 * настройки `unlockMethod`: кнопка появляется, только если способ выбран в
 * настройках И ОС подтверждает доступность; нативный Hello не вызывается и
 * не показывается при выключенной настройке. Ошибка или отмена Hello никогда
 * не блокирует вход по PIN.
 *
 * Стили — только inline и CSS-переменные темы (styles-desktop.css не трогаем).
 */

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { desktopHelloAvailability, desktopHelloVerify, type NativeHelloAvailability } from '../../core/desktop-bridge';
import {
  DESKTOP_PIN_MAX,
  DESKTOP_PIN_MIN,
  canShowDesktopNativeHelloUnlock,
  canShowDesktopWebAuthnUnlock,
  loadDesktopLock,
  verifyDesktopPin,
  type DesktopLockSettings,
} from '../../core/desktop-lock';
import { authenticateWithBiometrics, isBiometricAvailable } from '../../core/native-bridge';
import { pick, useLocale } from '../../data/interactions-labels';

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

type NativeHelloState = 'checking' | NativeHelloAvailability;

function readLockSettings(): DesktopLockSettings | null {
  try {
    return loadDesktopLock();
  } catch {
    return null;
  }
}

export function DesktopAppLock({ onUnlocked }: DesktopAppLockProps) {
  const locale = useLocale();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [settings] = useState<DesktopLockSettings | null>(readLockSettings);
  const webAuthnAllowed = canShowDesktopWebAuthnUnlock(settings);
  const nativeHelloAllowed = canShowDesktopNativeHelloUnlock(settings);
  const [helloAvailable, setHelloAvailable] = useState(false);
  const [helloBusy, setHelloBusy] = useState(false);
  const [nativeHello, setNativeHello] = useState<NativeHelloState>(() =>
    nativeHelloAllowed ? 'checking' : 'unavailable',
  );
  const [nativeHelloBusy, setNativeHelloBusy] = useState(false);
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
    if (!nativeHelloAllowed) return;
    let alive = true;
    Promise.resolve(desktopHelloAvailability())
      .then((res) => {
        if (!alive) return;
        setNativeHello(res.status === 'available' || res.status === 'unavailable' ? res.status : 'unknown');
      })
      .catch(() => {
        if (alive) setNativeHello('unknown');
      });
    return () => {
      alive = false;
    };
  }, [nativeHelloAllowed]);

  useEffect(() => {
    if (!webAuthnAllowed) return;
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
  }, [webAuthnAllowed]);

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
  const lockoutText = isLockedOut
    ? pick(
        locale,
        `Слишком много неверных попыток. Повторите через ${remainingSec} с.`,
        `Too many incorrect attempts. Try again in ${remainingSec} s.`,
      )
    : null;
  const message = lockoutText ?? error;
  const showHello = webAuthnAllowed && helloAvailable;
  const showNativeHello = nativeHelloAllowed && nativeHello === 'available';

  const submit = async () => {
    if (submittingRef.current || busy) return;
    if (lockedUntil && Date.now() < lockedUntil) return;
    const clean = pin.replace(/\D/g, '').slice(0, DESKTOP_PIN_MAX);
    if (!clean) return;
    if (clean.length < DESKTOP_PIN_MIN) {
      setError(
        pick(
          locale,
          `PIN — ${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} цифр.`,
          `PIN — ${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} digits.`,
        ),
      );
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
      setError(
        pick(
          locale,
          `Неверный PIN. Осталось попыток: ${res.remainingAttempts}.`,
          `Incorrect PIN. Attempts left: ${res.remainingAttempts}.`,
        ),
      );
      setPin('');
      try {
        inputRef.current?.focus();
      } catch {
        /* ignore */
      }
    } catch {
      setError(
        pick(locale, 'Не удалось проверить PIN. Попробуйте ещё раз.', 'Could not verify the PIN. Please try again.'),
      );
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const unlockWithHello = async () => {
    if (helloBusy || busy || !webAuthnAllowed) return;
    setHelloBusy(true);
    setError(null);
    try {
      const ok = await authenticateWithBiometrics(pick(locale, 'Разблокировка Health Engine', 'Unlock Health Engine'));
      if (ok) {
        onUnlocked();
        return;
      }
      setError(
        pick(
          locale,
          'Windows Hello не подтверждён — введите PIN.',
          'Windows Hello was not confirmed — enter your PIN.',
        ),
      );
    } catch {
      setError(
        pick(locale, 'Windows Hello недоступен — введите PIN.', 'Windows Hello is unavailable — enter your PIN.'),
      );
    } finally {
      setHelloBusy(false);
    }
  };

  const unlockWithNativeHello = async () => {
    if (nativeHelloBusy || helloBusy || busy || !nativeHelloAllowed || nativeHello !== 'available') return;
    setNativeHelloBusy(true);
    setError(null);
    try {
      const res = await desktopHelloVerify(pick(locale, 'Разблокировка Health Engine', 'Unlock Health Engine'));
      if (res.status === 'verified') {
        onUnlocked();
        return;
      }
      if (res.status === 'unavailable') {
        setNativeHello('unavailable');
        setError(
          pick(
            locale,
            'Системный Windows Hello недоступен — введите PIN.',
            'System Windows Hello is unavailable — enter your PIN.',
          ),
        );
        return;
      }
      if (res.status === 'unknown') {
        setNativeHello('unknown');
        setError(
          pick(
            locale,
            'Не удалось проверить Windows Hello — введите PIN.',
            'Could not verify Windows Hello — enter your PIN.',
          ),
        );
        return;
      }
      setError(
        pick(
          locale,
          'Windows Hello не подтверждён — введите PIN.',
          'Windows Hello was not confirmed — enter your PIN.',
        ),
      );
    } catch {
      setNativeHello('unknown');
      setError(
        pick(
          locale,
          'Не удалось проверить Windows Hello — введите PIN.',
          'Could not verify Windows Hello — enter your PIN.',
        ),
      );
    } finally {
      setNativeHelloBusy(false);
    }
  };

  if (typeof document === 'undefined' || !document.body) return null;
  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={pick(locale, 'Приложение заблокировано', 'App locked')}
      aria-describedby={message ? 'desktop-lock-message' : undefined}
      data-desktop="app-lock"
      style={overlayStyle}
    >
      <div aria-hidden="true" style={{ fontSize: 46, marginBottom: 8 }}>
        🔒
      </div>
      <h1 style={titleStyle}>{pick(locale, 'Приложение заблокировано', 'App locked')}</h1>
      <div style={subtitleStyle}>
        {webAuthnAllowed || nativeHelloAllowed
          ? pick(
              locale,
              'Введите PIN или подтвердите личность, чтобы открыть Health Engine на этом компьютере',
              'Enter your PIN or confirm your identity to open Health Engine on this computer',
            )
          : pick(
              locale,
              'Введите PIN, чтобы открыть Health Engine на этом компьютере',
              'Enter your PIN to open Health Engine on this computer',
            )}
      </div>

      {showNativeHello && (
        <button
          type="button"
          className="d-btn d-btn-primary"
          data-desktop="lock-hello-native"
          aria-label={pick(locale, 'Windows Hello (системный)', 'Windows Hello (system)')}
          onClick={() => void unlockWithNativeHello()}
          disabled={nativeHelloBusy || busy || helloBusy}
          style={{
            ...helloButtonStyle,
            marginTop: 0,
            marginBottom: 12,
            border: 'none',
            background: 'var(--accent-gradient)',
            color: 'var(--accent-contrast, #0a1a08)',
            fontWeight: 800,
            opacity: nativeHelloBusy || busy || helloBusy ? 0.6 : 1,
            cursor: nativeHelloBusy || busy || helloBusy ? 'default' : 'pointer',
          }}
        >
          {nativeHelloBusy ? pick(locale, 'Ждите…', 'Please wait…') : 'Windows Hello'}
        </button>
      )}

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
          placeholder={pick(
            locale,
            `${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} цифр`,
            `${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} digits`,
          )}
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
          {busy ? pick(locale, 'Проверяем…', 'Checking…') : pick(locale, 'Разблокировать', 'Unlock')}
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
          {helloBusy ? pick(locale, 'Ждите…', 'Please wait…') : 'Windows Hello'}
        </button>
      )}
    </div>,
    document.body,
  );
}

export default DesktopAppLock;
