/**
 * DesktopSecurityCard.tsx — карточка настроек блокировки Windows-версии.
 *
 * Только desktop: включение/смена/выключение PIN, подключение и отключение
 * Windows Hello. Самостоятельная (без пропсов) — экран настроек просто
 * монтирует её. Вне desktop возвращает null, поэтому APK/iOS/web не меняются.
 *
 * Честные границы: PIN защищает экран приложения, но не шифрует файлы; Windows
 * Hello — необязательный дополнительный фактор и не блокирует вход по PIN.
 */

import React, { useEffect, useState } from 'react';
import { isDesktopApp } from '../../core/app-platform';
import { isBiometricAvailable } from '../../core/native-bridge';
import {
  DESKTOP_AUTO_LOCK_OPTIONS,
  DESKTOP_PIN_MAX,
  DESKTOP_PIN_MIN,
  desktopPinPolicyError,
  desktopPinPolicyErrorText,
  disableDesktopLock,
  loadDesktopLock,
  setDesktopAutoLock,
  setDesktopHello,
  setDesktopPin,
  verifyDesktopPin,
  type DesktopAutoLockMinutes,
  type DesktopHelloError,
  type DesktopLockSettings,
  type DesktopPinError,
  type DesktopPinVerifyResult,
} from '../../core/desktop-lock';

type PinMode = 'idle' | 'enable' | 'change' | 'disable';

const ACCENT_FOCUS = 'var(--accent, #00e68a)';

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

const AUTO_LOCK_LABEL: Record<DesktopAutoLockMinutes, string> = {
  0: 'Выключена',
  5: 'Через 5 минут',
  15: 'Через 15 минут',
  30: 'Через 30 минут',
  60: 'Через 1 час',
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

function pinErrorText(error: DesktopPinError): string {
  const text = desktopPinPolicyErrorText(error);
  return text || 'Не удалось сохранить PIN.';
}

function verifyFailText(res: DesktopPinVerifyResult): string {
  if (res.locked || res.remainingMs > 0) {
    const sec = Math.max(1, Math.ceil(res.remainingMs / 1000));
    return `Слишком много неверных попыток. Повторите через ${sec} с.`;
  }
  return `Неверный PIN. Осталось попыток: ${res.remainingAttempts}.`;
}

function helloErrorText(error: DesktopHelloError): string {
  switch (error) {
    case 'no-pin':
      return 'Сначала включите PIN: Windows Hello работает как дополнение к нему.';
    case 'unavailable':
      return 'Windows Hello недоступен на этом устройстве или для этого способа запуска. Вход по PIN продолжает работать.';
    case 'failed':
      return 'Windows Hello не подтверждён (отмена или ошибка). Вход по PIN продолжает работать.';
    default:
      return 'Не удалось подключить Windows Hello. Вход по PIN продолжает работать.';
  }
}

export function DesktopSecurityCard() {
  const desktop = isDesktopApp();
  const [settings, setSettings] = useState<DesktopLockSettings>(() => loadDesktopLock());
  const [mode, setMode] = useState<PinMode>('idle');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const [helloAvailable, setHelloAvailable] = useState<boolean | null>(null);
  const [helloBusy, setHelloBusy] = useState(false);
  const [helloError, setHelloError] = useState<string | null>(null);
  const [helloNotice, setHelloNotice] = useState<string | null>(null);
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
  };

  const changeAutoLock = (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (autoLockBusy || !settings.enabled) return;
    const minutes = Number(e.target.value);
    setAutoLockBusy(true);
    setAutoLockError(null);
    setAutoLockNotice(null);
    try {
      const res = setDesktopAutoLock(minutes);
      setSettings(res.settings);
      if (res.ok) setAutoLockNotice('Автоблокировка обновлена.');
      else setAutoLockError('Не удалось сохранить автоблокировку.');
    } catch {
      setAutoLockError('Не удалось сохранить автоблокировку.');
    } finally {
      setAutoLockBusy(false);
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

    if (mode === 'enable' || mode === 'change') {
      const policy = desktopPinPolicyError(newPin);
      if (policy) {
        setPinError(pinErrorText(policy));
        return;
      }
      if (newPin !== confirmPin) {
        setPinError('PIN и подтверждение не совпадают.');
        return;
      }
    }

    if (mode === 'enable') {
      setBusy(true);
      try {
        const res = await setDesktopPin(newPin);
        setSettings(res.settings);
        if (!res.ok) {
          setPinError(pinErrorText(res.error));
          return;
        }
        setPinNotice('Блокировка включена. При следующем запуске приложение попросит PIN.');
        resetForm();
      } catch {
        setPinError('Не удалось сохранить PIN. Попробуйте ещё раз.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!/^\d+$/.test(currentPin)) {
      setPinError('Введите текущий PIN.');
      return;
    }

    setBusy(true);
    try {
      const check = await verifyDesktopPin(currentPin);
      if (!check.ok) {
        setPinError(verifyFailText(check));
        return;
      }
      if (mode === 'change') {
        const res = await setDesktopPin(newPin);
        setSettings(res.settings);
        if (!res.ok) {
          setPinError(pinErrorText(res.error));
          return;
        }
        setPinNotice('PIN изменён.');
        resetForm();
        return;
      }
      const result = disableDesktopLock();
      setSettings(result.settings);
      if (!result.ok) {
        setPinError('Не удалось сохранить отключение блокировки. Проверьте хранилище и повторите.');
        return;
      }
      setPinNotice('Блокировка выключена. PIN и Windows Hello сняты.');
      setHelloError(null);
      setHelloNotice(null);
      resetForm();
    } catch {
      setPinError('Не удалось выполнить действие. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  };

  const connectHello = async () => {
    if (helloBusy) return;
    setHelloBusy(true);
    setHelloError(null);
    setHelloNotice(null);
    setAutoLockError(null);
    setAutoLockNotice(null);
    try {
      const res = await setDesktopHello(true);
      setSettings(res.settings);
      if (res.ok) setHelloNotice('Windows Hello подключён. На экране блокировки появится кнопка входа.');
      else setHelloError(helloErrorText(res.error));
    } catch {
      setHelloError('Не удалось подключить Windows Hello. Вход по PIN продолжает работать.');
    } finally {
      setHelloBusy(false);
    }
  };

  const disconnectHello = async () => {
    if (helloBusy) return;
    setHelloBusy(true);
    setHelloError(null);
    setHelloNotice(null);
    setAutoLockError(null);
    setAutoLockNotice(null);
    try {
      const res = await setDesktopHello(false);
      setSettings(res.settings);
      if (res.ok) setHelloNotice('Windows Hello отключён. Вход по PIN остаётся.');
      else setHelloError('Не удалось сохранить отключение Windows Hello.');
    } catch {
      setHelloError('Не удалось отключить Windows Hello. Вход по PIN продолжает работать.');
    } finally {
      setHelloBusy(false);
    }
  };

  const helloStatus = settings.hello
    ? 'подключён'
    : helloAvailable === null
      ? 'проверяем…'
      : helloAvailable
        ? 'не подключён'
        : 'недоступен';

  const helloHint = settings.hello
    ? 'Windows Hello подключён и дополняет PIN на экране блокировки.'
    : helloAvailable === null
      ? 'Проверяем доступность Windows Hello…'
      : helloAvailable === false
        ? 'Windows Hello недоступен на этом устройстве или для этого способа запуска. Вход по PIN продолжает работать.'
        : !settings.enabled
          ? 'Сначала включите PIN — Windows Hello работает как дополнение к нему.'
          : 'Можно подключить Windows Hello: система попросит подтвердить личность, и на экране блокировки появится кнопка входа.';

  const helloConnectDisabled = helloBusy || helloAvailable !== true || !settings.enabled;

  return (
    <div data-desktop="security-card" aria-label="Блокировка приложения" style={cardStyle}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 160 }}>
          <div style={titleStyle}>Блокировка приложения (Windows)</div>
          <div data-desktop="lock-status" style={{ ...subStyle, marginTop: 2 }}>
            {settings.enabled ? 'Блокировка включена' : 'Блокировка выключена'}
            {' · '}PIN: {settings.enabled ? 'установлен' : 'не установлен'}
            {' · '}Windows Hello: {helloStatus}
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
            Включить блокировку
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
              Изменить PIN
            </button>
            <button
              type="button"
              data-desktop="lock-disable-open"
              aria-expanded={mode === 'disable'}
              onClick={() => openMode('disable')}
              style={buttonStyle('danger')}
            >
              Выключить блокировку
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
              Введите текущий PIN, чтобы снять блокировку. Windows Hello тоже будет отключён.
            </div>
          )}
          {(mode === 'change' || mode === 'disable') && (
            <div>
              <label style={labelStyle} htmlFor="desktop-pin-current">
                Текущий PIN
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
                    ? `Новый PIN (${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} цифр)`
                    : `PIN (${DESKTOP_PIN_MIN}–${DESKTOP_PIN_MAX} цифр)`}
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
                  Повторите PIN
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
                PIN — только цифры, {DESKTOP_PIN_MIN}–{DESKTOP_PIN_MAX} знаков. Он защищает экран приложения на этом ПК
                и не шифрует файлы данных.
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
                ? 'Сохраняем…'
                : mode === 'enable'
                  ? 'Включить'
                  : mode === 'change'
                    ? 'Сохранить PIN'
                    : 'Подтвердить выключение'}
            </button>
            <button
              type="button"
              data-desktop="pin-cancel"
              onClick={resetForm}
              disabled={busy}
              style={buttonStyle('ghost')}
            >
              Отмена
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
          Автоблокировка при бездействии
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
              {AUTO_LOCK_LABEL[minutes]}
            </option>
          ))}
        </select>
        <div id="desktop-auto-lock-hint" data-desktop="auto-lock-hint" style={{ ...subStyle, marginTop: 4 }}>
          {settings.enabled
            ? 'Если приложение не используется, экран блокируется. Отсчёт идёт по бездействию Windows (клавиатура/мышь).'
            : 'Сначала включите блокировку — настройка станет доступной.'}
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

      <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', marginTop: 12, marginBottom: 10 }} />

      <div>
        <div style={{ ...titleStyle, fontSize: 12.5 }}>Windows Hello</div>
        <div data-desktop="hello-hint" style={{ ...subStyle, marginTop: 2, marginBottom: 8 }}>
          {helloHint}
        </div>
        {settings.hello ? (
          <button
            type="button"
            data-desktop="hello-disconnect"
            onClick={() => void disconnectHello()}
            disabled={helloBusy}
            style={{ ...buttonStyle('ghost'), opacity: helloBusy ? 0.6 : 1 }}
          >
            {helloBusy ? 'Отключаем…' : 'Отключить Windows Hello'}
          </button>
        ) : (
          <button
            type="button"
            data-desktop="hello-connect"
            onClick={() => void connectHello()}
            disabled={helloConnectDisabled}
            title={
              helloAvailable === false
                ? 'Windows Hello недоступен — вход по PIN продолжает работать'
                : !settings.enabled
                  ? 'Сначала включите PIN'
                  : undefined
            }
            style={{
              ...buttonStyle('ghost'),
              opacity: helloConnectDisabled ? 0.55 : 1,
              cursor: helloConnectDisabled ? 'default' : 'pointer',
              border: `1px solid ${helloConnectDisabled ? 'rgba(255,255,255,0.12)' : ACCENT_FOCUS}`,
            }}
          >
            {helloBusy ? 'Проверяем…' : 'Подключить Windows Hello'}
          </button>
        )}
        {helloError && (
          <div role="alert" data-desktop="hello-error" style={errorStyle}>
            {helloError}
          </div>
        )}
        {helloNotice && (
          <div role="status" data-desktop="hello-notice" style={noticeStyle}>
            {helloNotice}
          </div>
        )}
      </div>

      <div
        style={{ marginTop: 10, fontSize: 10.5, lineHeight: 1.45, color: 'var(--text-muted, rgba(226,236,255,0.55))' }}
      >
        PIN защищает экран приложения на этом ПК и не шифрует файлы данных. Windows Hello необязателен: если он
        недоступен, вход по PIN продолжает работать.
      </div>
    </div>
  );
}

export default DesktopSecurityCard;
