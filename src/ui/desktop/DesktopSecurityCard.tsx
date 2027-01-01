/**
 * DesktopSecurityCard.tsx — карточка настроек блокировки Windows-версии.
 *
 * Только desktop: включение/смена/выключение PIN, единый выбор способа
 * разблокировки (PIN / Windows Hello WebAuthn / системный Windows Hello),
 * автоблокировка. Самостоятельная (без пропсов) — экран настроек просто
 * монтирует её. Вне desktop возвращает null, поэтому APK/iOS/web не меняются.
 *
 * Честные границы: PIN защищает экран приложения, но не шифрует файлы; Windows
 * Hello — необязательный дополнительный фактор, включается явно и не блокирует
 * вход по PIN.
 */

import React, { useEffect, useState } from 'react';
import { isDesktopApp } from '../../core/app-platform';
import { desktopHelloAvailability } from '../../core/desktop-bridge';
import { isBiometricAvailable } from '../../core/native-bridge';
import {
  DESKTOP_AUTO_LOCK_OPTIONS,
  DESKTOP_PIN_MAX,
  DESKTOP_PIN_MIN,
  desktopPinPolicyError,
  desktopPinPolicyErrorText,
  desktopUnlockPolicy,
  disableDesktopLock,
  loadDesktopLock,
  setDesktopAutoLock,
  setDesktopPin,
  setDesktopUnlockMethod,
  verifyDesktopPin,
  type DesktopAutoLockMinutes,
  type DesktopLockSettings,
  type DesktopPinError,
  type DesktopPinVerifyResult,
  type DesktopUnlockMethod,
  type DesktopUnlockMethodError,
} from '../../core/desktop-lock';
import { pick, useLocale, type Locale } from '../../data/interactions-labels';

type PinMode = 'idle' | 'enable' | 'change' | 'disable';
type NativeHelloStatus = 'checking' | 'available' | 'unavailable' | 'unknown';

const cardStyle: React.CSSProperties = {
  background: 'linear-gradient(160deg, rgba(255,255,255,0.055), rgba(255,255,255,0.02))',
  border: '1px solid rgba(255,255,255,0.10)',
  borderRadius: 16,
  padding: 14,
  color: 'var(--text, #f4f7ff)',
};

const titleStyle: React.CSSProperties = {
  fontSize: 13.5,
  fontWeight: 800,
  color: 'var(--text, #f4f7ff)',
};

const subStyle: React.CSSProperties = {
  fontSize: 11,
  lineHeight: 1.45,
  color: 'var(--text-muted, rgba(226,236,255,0.65))',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 11,
  fontWeight: 700,
  color: 'var(--text-muted, rgba(226,236,255,0.65))',
  marginBottom: 4,
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 44,
  boxSizing: 'border-box',
  borderRadius: 12,
  border: '1px solid rgba(255,255,255,0.12)',
  background: 'rgba(255,255,255,0.06)',
  color: 'var(--text, #f4f7ff)',
  fontSize: 16,
  padding: '10px 12px',
  letterSpacing: 2,
  outline: 'none',
};

function buttonStyle(tone: 'primary' | 'ghost' | 'danger'): React.CSSProperties {
  return {
    minHeight: 44,
    padding: '8px 12px',
    borderRadius: 10,
    fontSize: 12,
    fontWeight: 800,
    cursor: 'pointer',
    border:
      tone === 'primary'
        ? '1px solid transparent'
        : `1px solid ${tone === 'danger' ? 'rgba(239,68,68,0.45)' : 'rgba(255,255,255,0.14)'}`,
    color:
      tone === 'primary'
        ? 'var(--accent-contrast, #04222a)'
        : tone === 'danger'
          ? 'var(--danger, #fca5a5)'
          : 'var(--text, rgba(255,255,255,0.82))',
    background:
      tone === 'primary'
        ? 'var(--accent-gradient)'
        : tone === 'danger'
          ? 'rgba(239,68,68,0.14)'
          : 'rgba(255,255,255,0.05)',
  };
}

const selectStyle: React.CSSProperties = {
  ...inputStyle,
  letterSpacing: 0,
  cursor: 'pointer',
};

const AUTO_LOCK_LABEL_RU: Record<DesktopAutoLockMinutes, string> = {
  0: 'Выключена',
  5: 'Через 5 минут',
  15: 'Через 15 минут',
  30: 'Через 30 минут',
  60: 'Через 1 час',
};

const AUTO_LOCK_LABEL_EN: Record<DesktopAutoLockMinutes, string> = {
  0: 'Off',
  5: 'After 5 minutes',
  15: 'After 15 minutes',
  30: 'After 30 minutes',
  60: 'After 1 hour',
};

const errorStyle: React.CSSProperties = {
  marginTop: 8,
  fontSize: 11.5,
  lineHeight: 1.45,
  color: 'var(--danger, #f87171)',
};

const noticeStyle: React.CSSProperties = {
  marginTop: 8,
  fontSize: 11.5,
  lineHeight: 1.45,
  color: 'var(--text-muted, rgba(226,236,255,0.75))',
};

function pinErrorText(error: DesktopPinError, locale: Locale): string {
  if (locale !== 'en') return desktopPinPolicyErrorText(error) || 'Не удалось сохранить PIN.';
  switch (error) {
    case 'short':
      return `PIN is shorter than ${DESKTOP_PIN_MIN} digits — too easy to guess.`;
    case 'long':
      return `PIN is longer than ${DESKTOP_PIN_MAX} digits — hard to remember and no extra protection.`;
    case 'nondigit':
      return 'PIN must contain digits only (0–9).';
    case 'weak-storage':
      return 'WebCrypto is unavailable on this device — the PIN cannot be stored securely.';
    case 'storage':
      return 'Could not save the setting to storage. Free up space and try again.';
    default:
      return 'Could not save the PIN.';
  }
}

function verifyFailText(res: DesktopPinVerifyResult, locale: Locale): string {
  if (res.locked || res.remainingMs > 0) {
    const sec = Math.max(1, Math.ceil(res.remainingMs / 1000));
    return pick(
      locale,
      `Слишком много неверных попыток. Повторите через ${sec} с.`,
      `Too many incorrect attempts. Try again in ${sec} s.`,
    );
  }
  return pick(
    locale,
    `Неверный PIN. Осталось попыток: ${res.remainingAttempts}.`,
    `Incorrect PIN. Attempts left: ${res.remainingAttempts}.`,
  );
}

function unlockMethodErrorText(error: DesktopUnlockMethodError, locale: Locale, nativeChecking = false): string {
  switch (error) {
    case 'no-pin':
      return pick(
        locale,
        'Сначала включите PIN: способ разблокировки работает как дополнение к нему.',
        'Enable PIN first: the unlock method works as an addition to it.',
      );
    case 'unavailable':
      return nativeChecking
        ? pick(
            locale,
            'Доступность системного Windows Hello ещё проверяется — попробуйте чуть позже.',
            'System Windows Hello availability is still being checked — try again in a moment.',
          )
        : pick(
            locale,
            'Windows Hello недоступен на этом устройстве или для этого способа запуска. Вход по PIN продолжает работать.',
            'Windows Hello is unavailable on this device or for this launch method. PIN sign-in keeps working.',
          );
    case 'failed':
      return pick(
        locale,
        'Windows Hello не подтверждён (отмена или ошибка). Вход по PIN продолжает работать.',
        'Windows Hello was not confirmed (cancelled or failed). PIN sign-in keeps working.',
      );
    case 'storage':
      return pick(
        locale,
        'Не удалось сохранить способ разблокировки. Вход по PIN продолжает работать.',
        'Could not save the unlock method. PIN sign-in keeps working.',
      );
    default:
      return pick(
        locale,
        'Не удалось сохранить способ разблокировки. Вход по PIN продолжает работать.',
        'Could not save the unlock method. PIN sign-in keeps working.',
      );
  }
}

function unlockMethodNoticeText(method: DesktopUnlockMethod, locale: Locale): string {
  switch (method) {
    case 'webauthn':
      return pick(
        locale,
        'Windows Hello (WebAuthn) подключён. На экране блокировки появится кнопка входа; PIN остаётся запасным.',
        'Windows Hello (WebAuthn) connected. A sign-in button will appear on the lock screen; PIN remains the fallback.',
      );
    case 'native':
      return pick(
        locale,
        'Выбран системный Windows Hello. На экране блокировки появится кнопка входа; PIN остаётся запасным.',
        'System Windows Hello selected. A sign-in button will appear on the lock screen; PIN remains the fallback.',
      );
    default:
      return pick(
        locale,
        'Способ разблокировки — PIN. Windows Hello отключён.',
        'Unlock method is PIN. Windows Hello is disabled.',
      );
  }
}

export function DesktopSecurityCard() {
  const desktop = isDesktopApp();
  const locale = useLocale();
  const [settings, setSettings] = useState<DesktopLockSettings>(() => loadDesktopLock());
  const [mode, setMode] = useState<PinMode>('idle');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const [helloAvailable, setHelloAvailable] = useState<boolean | null>(null);
  const [nativeHello, setNativeHello] = useState<NativeHelloStatus>('checking');
  const [methodBusy, setMethodBusy] = useState(false);
  const [methodError, setMethodError] = useState<string | null>(null);
  const [methodNotice, setMethodNotice] = useState<string | null>(null);
  const [autoLockBusy, setAutoLockBusy] = useState(false);
  const [autoLockError, setAutoLockError] = useState<string | null>(null);
  const [autoLockNotice, setAutoLockNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!desktop) return;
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
  }, [desktop]);

  useEffect(() => {
    if (!desktop) return;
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
  }, [desktop]);

  if (!desktop) return null;

  const resetForm = () => {
    setMode('idle');
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setPinError(null);
  };

  const openMode = (next: Exclude<PinMode, 'idle'>) => {
    setMode(mode === next ? 'idle' : next);
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setPinError(null);
    setPinNotice(null);
    setAutoLockError(null);
    setAutoLockNotice(null);
    setMethodError(null);
    setMethodNotice(null);
  };

  const changeAutoLock = (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (autoLockBusy || !settings.enabled) return;
    const minutes = Number(e.target.value);
    setAutoLockBusy(true);
    setAutoLockError(null);
    setAutoLockNotice(null);
    setMethodError(null);
    setMethodNotice(null);
    try {
      const res = setDesktopAutoLock(minutes);
      setSettings(res.settings);
      if (res.ok) setAutoLockNotice(pick(locale, 'Автоблокировка обновлена.', 'Auto-lock updated.'));
      else setAutoLockError(pick(locale, 'Не удалось сохранить автоблокировку.', 'Could not save auto-lock.'));
    } catch {
      setAutoLockError(pick(locale, 'Не удалось сохранить автоблокировку.', 'Could not save auto-lock.'));
    } finally {
      setAutoLockBusy(false);
    }
  };

  const changeUnlockMethod = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (methodBusy || !settings.enabled) return;
    const raw = e.target.value;
    if (raw !== 'pin' && raw !== 'webauthn' && raw !== 'native') return;
    const next: DesktopUnlockMethod = raw;
    if (next === desktopUnlockPolicy(settings).method) return;
    setMethodBusy(true);
    setMethodError(null);
    setMethodNotice(null);
    setAutoLockError(null);
    setAutoLockNotice(null);
    try {
      const res = await setDesktopUnlockMethod(next, { nativeAvailable: nativeHello === 'available' });
      setSettings(res.settings);
      if (!res.ok) {
        if (res.error === 'unavailable' && next === 'webauthn') setHelloAvailable(false);
        setMethodError(unlockMethodErrorText(res.error, locale, next === 'native' && nativeHello === 'checking'));
        return;
      }
      setMethodNotice(unlockMethodNoticeText(next, locale));
    } catch {
      setMethodError(
        pick(
          locale,
          'Не удалось сохранить способ разблокировки. Вход по PIN продолжает работать.',
          'Could not save the unlock method. PIN sign-in keeps working.',
        ),
      );
    } finally {
      setMethodBusy(false);
    }
  };

  const filterDigits = (value: string): string => value.replace(/\D/g, '').slice(0, DESKTOP_PIN_MAX);

  const submitPinForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || mode === 'idle') return;
    setPinError(null);
    setPinNotice(null);
    setAutoLockError(null);
    setAutoLockNotice(null);
    setMethodError(null);
    setMethodNotice(null);

    if (mode === 'enable' || mode === 'change') {
      const policy = desktopPinPolicyError(newPin);
      if (policy) {
        setPinError(pinErrorText(policy, locale));
        return;
      }
      if (newPin !== confirmPin) {
        setPinError(pick(locale, 'PIN и подтверждение не совпадают.', 'PIN and confirmation do not match.'));
        return;
      }
    }

    if (mode === 'enable') {
      setBusy(true);
      try {
        const res = await setDesktopPin(newPin);
        setSettings(res.settings);
        if (!res.ok) {
          setPinError(pinErrorText(res.error, locale));
          return;
        }
        setPinNotice(
          pick(
            locale,
            'Блокировка включена. При следующем запуске приложение попросит PIN.',
            'Lock enabled. On the next launch the app will ask for the PIN.',
          ),
        );
        resetForm();
      } catch {
        setPinError(
          pick(locale, 'Не удалось сохранить PIN. Попробуйте ещё раз.', 'Could not save the PIN. Please try again.'),
        );
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!/^\d+$/.test(currentPin)) {
      setPinError(pick(locale, 'Введите текущий PIN.', 'Enter the current PIN.'));
      return;
    }

    setBusy(true);
    try {
      const check = await verifyDesktopPin(currentPin);
      if (!check.ok) {
        setPinError(verifyFailText(check, locale));
        return;
      }
      if (mode === 'change') {
        const res = await setDesktopPin(newPin);
        setSettings(res.settings);
        if (!res.ok) {
          setPinError(pinErrorText(res.error, locale));
          return;
        }
        setPinNotice(pick(locale, 'PIN изменён.', 'PIN changed.'));
        resetForm();
        return;
      }
      const result = disableDesktopLock();
      setSettings(result.settings);
      if (!result.ok) {
        setPinError(
          pick(
            locale,
            'Не удалось сохранить отключение блокировки. Проверьте хранилище и повторите.',
            'Could not save lock disablement. Check storage and try again.',
          ),
        );
        return;
      }
      setPinNotice(
        pick(
          locale,
          'Блокировка выключена. PIN и Windows Hello сняты.',
          'Lock disabled. PIN and Windows Hello removed.',
        ),
      );
      setMethodError(null);
      setMethodNotice(null);
      resetForm();
    } catch {
      setPinError(
        pick(
          locale,
          'Не удалось выполнить действие. Попробуйте ещё раз.',
          'Could not complete the action. Please try again.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const policy = desktopUnlockPolicy(settings);

  const methodLabel =
    policy.method === 'webauthn'
      ? 'Windows Hello (WebAuthn)'
      : policy.method === 'native'
        ? pick(locale, 'Windows Hello (системный)', 'Windows Hello (system)')
        : 'PIN';

  const helloStatus = settings.hello
    ? pick(locale, 'подключён', 'connected')
    : helloAvailable === null
      ? pick(locale, 'проверяем…', 'checking…')
      : helloAvailable
        ? pick(locale, 'не подключён', 'not connected')
        : pick(locale, 'недоступен', 'unavailable');

  const helloHint = settings.hello
    ? pick(
        locale,
        'WebAuthn-ключ подключён и используется на экране блокировки, пока выбран этот способ.',
        'The WebAuthn key is connected and used on the lock screen while this method is selected.',
      )
    : helloAvailable === null
      ? pick(
          locale,
          'Проверяем доступность Windows Hello (WebAuthn)…',
          'Checking Windows Hello (WebAuthn) availability…',
        )
      : helloAvailable === false
        ? pick(
            locale,
            'Windows Hello (WebAuthn) недоступен на этом устройстве или для этого способа запуска. Вход по PIN продолжает работать.',
            'Windows Hello (WebAuthn) is unavailable on this device or for this launch method. PIN sign-in keeps working.',
          )
        : !settings.enabled
          ? pick(
              locale,
              'Сначала включите PIN — Windows Hello работает как дополнение к нему.',
              'Enable the PIN first — Windows Hello works as an addition to it.',
            )
          : pick(
              locale,
              'Выберите «Windows Hello (WebAuthn)» в способе разблокировки: система попросит подтвердить личность и создаст ключ.',
              'Select "Windows Hello (WebAuthn)" as the unlock method: the system will ask you to confirm your identity and create a key.',
            );

  const methodHint = !settings.enabled
    ? pick(
        locale,
        'Сначала включите блокировку — способ разблокировки станет доступен.',
        'Enable the lock first — the unlock method will become available.',
      )
    : policy.method === 'pin'
      ? pick(locale, 'На экране блокировки останется только ввод PIN.', 'The lock screen will ask for the PIN only.')
      : policy.method === 'webauthn'
        ? helloAvailable === null
          ? pick(
              locale,
              'Проверяем доступность Windows Hello (WebAuthn)…',
              'Checking Windows Hello (WebAuthn) availability…',
            )
          : helloAvailable === false
            ? pick(
                locale,
                'Windows Hello (WebAuthn) недоступен на этом устройстве или для этого способа запуска. Вход по PIN продолжает работать.',
                'Windows Hello (WebAuthn) is unavailable on this device or for this launch method. PIN sign-in keeps working.',
              )
            : pick(
                locale,
                'На экране блокировки появится кнопка Windows Hello (WebAuthn); PIN остаётся запасным.',
                'A Windows Hello (WebAuthn) button will appear on the lock screen; PIN remains the fallback.',
              )
        : nativeHello === 'checking'
          ? pick(
              locale,
              'Проверяем доступность системного Windows Hello…',
              'Checking system Windows Hello availability…',
            )
          : nativeHello === 'available'
            ? pick(
                locale,
                'На экране блокировки появится системная кнопка Windows Hello; PIN остаётся запасным.',
                'A system Windows Hello button will appear on the lock screen; PIN remains the fallback.',
              )
            : pick(
                locale,
                'Системный Windows Hello недоступен на этом устройстве. Вход по PIN продолжает работать.',
                'System Windows Hello is unavailable on this device. PIN sign-in keeps working.',
              );

  const nativeHelloStatus =
    nativeHello === 'checking'
      ? pick(locale, 'проверяем…', 'checking…')
      : nativeHello === 'available'
        ? pick(locale, 'доступен', 'available')
        : nativeHello === 'unavailable'
          ? pick(locale, 'недоступен', 'unavailable')
          : pick(locale, 'неизвестно', 'unknown');

  const nativeHelloHint =
    nativeHello === 'available'
      ? pick(
          locale,
          'Доступен. Включается выбором «Windows Hello (системный)» в способе разблокировки; PIN остаётся запасным.',
          'Available. Enable it by selecting "Windows Hello (system)" as the unlock method; PIN remains the fallback.',
        )
      : nativeHello === 'checking'
        ? pick(locale, 'Проверяем доступность системного Windows Hello…', 'Checking system Windows Hello availability…')
        : pick(
            locale,
            'Недоступен на этом устройстве или для этого способа запуска; вход по PIN продолжает работать.',
            'Unavailable on this device or for this launch method; PIN sign-in keeps working.',
          );

  return (
    <div data-desktop="security-card" aria-label={pick(locale, 'Блокировка приложения', 'App lock')} style={cardStyle}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 160 }}>
          <div style={titleStyle}>{pick(locale, 'Блокировка приложения (Windows)', 'App lock (Windows)')}</div>
          <div data-desktop="lock-status" style={{ ...subStyle, marginTop: 2 }}>
            {settings.enabled
              ? pick(locale, 'Блокировка включена', 'Lock enabled')
              : pick(locale, 'Блокировка выключена', 'Lock disabled')}
            {' · '}PIN:{' '}
            {settings.enabled ? pick(locale, 'установлен', 'set') : pick(locale, 'не установлен', 'not set')}
            {' · '}
            {pick(locale, 'Способ', 'Method')}: {methodLabel}
          </div>
        </div>
        {!settings.enabled ? (
          <button
            type="button"
            data-desktop="lock-enable-open"
            aria-expanded={mode === 'enable'}
            onClick={() => openMode('enable')}
            style={buttonStyle('primary')}
          >
            {pick(locale, 'Включить блокировку', 'Enable lock')}
          </button>
        ) : (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-desktop="lock-change-open"
              aria-expanded={mode === 'change'}
              onClick={() => openMode('change')}
              style={buttonStyle('ghost')}
            >
              {pick(locale, 'Изменить PIN', 'Change PIN')}
            </button>
            <button
              type="button"
              data-desktop="lock-disable-open"
              aria-expanded={mode === 'disable'}
              onClick={() => openMode('disable')}
              style={buttonStyle('danger')}
            >
              {pick(locale, 'Выключить блокировку', 'Disable lock')}
            </button>
          </div>
        )}
      </div>

      {mode !== 'idle' && (
        <form
          data-desktop="pin-form"
          onSubmit={(e) => void submitPinForm(e)}
          style={{ marginTop: 12, display: 'grid', gap: 8 }}
        >
          {mode === 'disable' && (
            <div data-desktop="pin-disable-hint" style={subStyle}>
              {pick(
                locale,
                'Введите текущий PIN, чтобы снять блокировку. Windows Hello тоже будет отключён.',
                'Enter the current PIN to disable the lock. Windows Hello will be disconnected too.',
              )}
            </div>
          )}
          {(mode === 'change' || mode === 'disable') && (
            <div>
              <label style={labelStyle} htmlFor="desktop-pin-current">
                {pick(locale, 'Текущий PIN', 'Current PIN')}
              </label>
              <input
                id="desktop-pin-current"
                data-desktop="pin-current"
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={DESKTOP_PIN_MAX}
                value={currentPin}
                onChange={(e) => setCurrentPin(filterDigits(e.target.value))}
                style={inputStyle}
              />
            </div>
          )}
          {(mode === 'enable' || mode === 'change') && (
            <>
              <div>
                <label style={labelStyle} htmlFor="desktop-pin-new">
                  {mode === 'change'
                    ? pick(
                        locale,
                        `Новый PIN (${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} цифр)`,
                        `New PIN (${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} digits)`,
                      )
                    : pick(
                        locale,
                        `PIN (${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} цифр)`,
                        `PIN (${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} digits)`,
                      )}
                </label>
                <input
                  id="desktop-pin-new"
                  data-desktop="pin-new"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={DESKTOP_PIN_MAX}
                  value={newPin}
                  onChange={(e) => setNewPin(filterDigits(e.target.value))}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle} htmlFor="desktop-pin-confirm">
                  {pick(locale, 'Повторите PIN', 'Confirm PIN')}
                </label>
                <input
                  id="desktop-pin-confirm"
                  data-desktop="pin-confirm"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={DESKTOP_PIN_MAX}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(filterDigits(e.target.value))}
                  style={inputStyle}
                />
              </div>
              <div data-desktop="pin-hint" style={subStyle}>
                {pick(
                  locale,
                  `PIN — только цифры, ${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} знаков. Он защищает экран приложения на этом ПК и не шифрует файлы данных.`,
                  `PIN is digits only, ${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} characters. It protects the app screen on this PC and does not encrypt data files.`,
                )}
              </div>
            </>
          )}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="submit"
              data-desktop="pin-submit"
              disabled={busy}
              style={{ ...buttonStyle(mode === 'disable' ? 'danger' : 'primary'), opacity: busy ? 0.6 : 1 }}
            >
              {busy
                ? pick(locale, 'Сохраняем…', 'Saving…')
                : mode === 'enable'
                  ? pick(locale, 'Включить', 'Enable')
                  : mode === 'change'
                    ? pick(locale, 'Сохранить PIN', 'Save PIN')
                    : pick(locale, 'Подтвердить выключение', 'Confirm disable')}
            </button>
            <button
              type="button"
              data-desktop="pin-cancel"
              onClick={resetForm}
              disabled={busy}
              style={buttonStyle('ghost')}
            >
              {pick(locale, 'Отмена', 'Cancel')}
            </button>
          </div>
        </form>
      )}

      {pinError && (
        <div role="alert" data-desktop="pin-error" style={errorStyle}>
          {pinError}
        </div>
      )}
      {pinNotice && (
        <div role="status" data-desktop="pin-notice" style={noticeStyle}>
          {pinNotice}
        </div>
      )}

      <div data-desktop="auto-lock" style={{ marginTop: 12 }}>
        <label style={labelStyle} htmlFor="desktop-auto-lock">
          {pick(locale, 'Автоблокировка при бездействии', 'Auto-lock on inactivity')}
        </label>
        <select
          id="desktop-auto-lock"
          data-desktop="auto-lock-select"
          aria-describedby="desktop-auto-lock-hint"
          value={settings.autoLockMinutes}
          disabled={!settings.enabled || autoLockBusy}
          onChange={changeAutoLock}
          style={{
            ...selectStyle,
            opacity: !settings.enabled || autoLockBusy ? 0.55 : 1,
            cursor: !settings.enabled || autoLockBusy ? 'default' : 'pointer',
          }}
        >
          {DESKTOP_AUTO_LOCK_OPTIONS.map((minutes) => (
            <option key={minutes} value={minutes}>
              {pick(locale, AUTO_LOCK_LABEL_RU[minutes], AUTO_LOCK_LABEL_EN[minutes])}
            </option>
          ))}
        </select>
        <div id="desktop-auto-lock-hint" data-desktop="auto-lock-hint" style={{ ...subStyle, marginTop: 4 }}>
          {settings.enabled
            ? pick(
                locale,
                'Если приложение не используется, экран блокируется. Отсчёт идёт по бездействию Windows (клавиатура/мышь).',
                'When the app is idle, the screen locks. The timer follows Windows inactivity (keyboard/mouse).',
              )
            : pick(
                locale,
                'Сначала включите блокировку — настройка станет доступной.',
                'Enable the lock first — the setting will become available.',
              )}
        </div>
        {autoLockError && (
          <div role="alert" data-desktop="auto-lock-error" style={errorStyle}>
            {autoLockError}
          </div>
        )}
        {autoLockNotice && (
          <div role="status" data-desktop="auto-lock-notice" style={noticeStyle}>
            {autoLockNotice}
          </div>
        )}
      </div>

      <div data-desktop="unlock-method" style={{ marginTop: 12 }}>
        <label style={labelStyle} htmlFor="desktop-unlock-method">
          {pick(locale, 'Способ разблокировки', 'Unlock method')}
        </label>
        <select
          id="desktop-unlock-method"
          data-desktop="unlock-method-select"
          aria-describedby="desktop-unlock-method-hint"
          aria-invalid={methodError ? true : undefined}
          value={policy.method}
          disabled={!settings.enabled || methodBusy}
          onChange={(e) => void changeUnlockMethod(e)}
          style={{
            ...selectStyle,
            opacity: !settings.enabled || methodBusy ? 0.55 : 1,
            cursor: !settings.enabled || methodBusy ? 'default' : 'pointer',
          }}
        >
          <option value="pin">PIN</option>
          <option value="webauthn">Windows Hello (WebAuthn)</option>
          <option value="native">{pick(locale, 'Windows Hello (системный)', 'Windows Hello (system)')}</option>
        </select>
        <div id="desktop-unlock-method-hint" data-desktop="unlock-method-hint" style={{ ...subStyle, marginTop: 4 }}>
          {methodHint}
        </div>
        {methodError && (
          <div role="alert" data-desktop="unlock-method-error" style={errorStyle}>
            {methodError}
          </div>
        )}
        {methodNotice && (
          <div role="status" data-desktop="unlock-method-notice" style={noticeStyle}>
            {methodNotice}
          </div>
        )}
      </div>

      <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', marginTop: 12, marginBottom: 10 }} />

      <div>
        <div style={{ ...titleStyle, fontSize: 12.5 }}>Windows Hello</div>
        <div data-desktop="hello-status" style={{ ...subStyle, marginTop: 2 }}>
          Windows Hello (WebAuthn): {helloStatus}
        </div>
        <div data-desktop="hello-hint" style={{ ...subStyle, marginTop: 4 }}>
          {helloHint}
        </div>
        <div data-desktop="native-hello" style={{ marginTop: 10 }}>
          <div data-desktop="native-hello-status" style={subStyle}>
            {pick(locale, 'Windows Hello (системный): ', 'Windows Hello (system): ')}
            {nativeHelloStatus}
          </div>
          <div data-desktop="native-hello-hint" style={{ ...subStyle, marginTop: 2 }}>
            {nativeHelloHint}
          </div>
        </div>
      </div>

      <div
        style={{ marginTop: 10, fontSize: 10.5, lineHeight: 1.45, color: 'var(--text-muted, rgba(226,236,255,0.55))' }}
      >
        {pick(
          locale,
          'PIN защищает экран приложения на этом ПК и не шифрует файлы данных. Дополнительный способ (WebAuthn или системный Windows Hello) необязателен и включается явно; PIN всегда остаётся запасным.',
          'PIN protects the app screen on this PC and does not encrypt data files. The extra method (WebAuthn or system Windows Hello) is optional and enabled explicitly; PIN always remains the fallback.',
        )}
      </div>
    </div>
  );
}

export default DesktopSecurityCard;
