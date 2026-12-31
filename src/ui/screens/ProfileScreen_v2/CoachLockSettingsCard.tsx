/**
 * CoachLockSettingsCard — PIN и автовыход в режиме тренера.
 *
 * Настройки устройства, а не атлета: ключ `he_coach_lock` не переключается
 * вместе с пространством. Здесь же — короткий журнал действий (только виды
 * событий, без имён и текстов).
 *
 * Честные границы прямо на экране:
 *  • PIN защищает вход в профиль от «случайного взгляда», а не шифрует базу;
 *  • на старых WebView без WebCrypto используется слабый хэш — это написано;
 *  • забытый PIN нельзя «подобрать обратно»: данные на месте, но вход закрыт.
 */
import React, { useEffect, useRef, useState } from 'react';
import { colors, withAlpha } from './ui';
import { formatProfileDate, pick, shareOutcomeText, useLocale, type Locale } from './profile-i18n';
import { isBiometricAvailable } from '../../../core/native-bridge';
import { localIsoDate } from '../../../core/local-date';
import {
  COACH_PIN_MAX,
  COACH_PIN_MIN,
  clampAutoLock,
  clearCoachPinThrottle,
  createCoachLock,
  disableCoachLock,
  pinPolicyError,
  pinPolicyErrorText,
  setCoachLockBiometry,
  verifyCoachPinThrottled,
  type CoachLockSettings,
} from '../../../engines/coach/coach-lock.engine';
import {
  COACH_AUDIT_MAX,
  auditLabel,
  formatCoachAuditTime,
  recentAudit,
  type CoachAuditKind,
  type CoachAuditStore,
} from '../../../engines/coach/coach-audit.engine';

const ACCENT = colors.primary;

export type CoachLockCardMode = 'idle' | 'enable' | 'disable';

interface Props {
  settings: CoachLockSettings;
  audit: CoachAuditStore;
  /** Возвращает true, только если настройка реально сохранилась в хранилище. */
  onChange: (next: CoachLockSettings) => boolean;
  onEvent: (kind: 'pin-enabled' | 'pin-disabled') => void;
  /** Режим формы ведёт родитель: аппаратная «назад» закрывает форму PIN. */
  mode?: CoachLockCardMode;
  onModeChange?: (mode: CoachLockCardMode) => void;
}

const SAVE_ERROR_TEXT = 'Не хватило места в хранилище — настройка доступа не сохранена. Освободите место и повторите.';

const AUDIT_LABEL_EN: Record<CoachAuditKind, string> = {
  'athlete-added': 'athlete added',
  'athlete-updated': 'athlete card updated',
  'athlete-status': 'status changed',
  'athlete-removed': 'athlete card deleted',
  'athlete-data-deleted': 'athlete data deleted',
  'athletes-forgotten': 'all athletes forgotten',
  'space-entered': 'athlete data opened',
  'invite-created': 'athlete phone invite created',
  'invite-rotated': 'access code rotated',
  'invite-revoked': 'phone access revoked',
  'space-joined': 'coach data connected',
  'space-left': 'coach data disconnected',
  'program-saved': 'program saved to library',
  'program-issued': 'program issued',
  'program-imported': 'program imported from file',
  'program-exported': 'program exported to file',
  'assignment-saved': 'assignment saved to library',
  'assignment-exported': 'assignment exported to file',
  'assignment-imported': 'assignment imported from file',
  'assignment-deleted': 'assignment deleted from library',
  'nutrition-issued': 'nutrition plan issued',
  'supplements-issued': 'supplement protocol issued',
  'course-issued': 'course issued',
  'lab-order-created': 'lab tests ordered',
  'sheet-printed': 'prescription sheet printed',
  'copy-exported': 'athlete copy exported',
  'copy-imported': 'athlete restored from copy',
  'reminders-enabled': 'reminders enabled',
  'reminders-disabled': 'reminders disabled',
  'pin-enabled': 'PIN enabled',
  'pin-disabled': 'PIN disabled',
  locked: 'profile locked',
};

const PIN_ERROR_EN: Record<string, string> = {
  short: 'PIN is shorter than the minimum — such a PIN is too easy to guess.',
  long: 'PIN is longer than the maximum — hard to remember and no safer.',
  nondigit: 'PIN — digits only: it is entered with the numeric keypad on a phone.',
  'weak-storage': 'This device has no WebCrypto — the PIN will only protect against a casual glance.',
};

const pinPolicyText = (error: Parameters<typeof pinPolicyErrorText>[0], locale: Locale): string => {
  const ru = pinPolicyErrorText(error);
  return pick(locale, ru, error ? (PIN_ERROR_EN[error] ?? ru) : ru);
};

const auditTimeText = (
  at: string | null | undefined,
  locale: Locale,
  opts: { year?: boolean; seconds?: boolean } = {},
): string => {
  if (locale === 'ru') return formatCoachAuditTime(at, opts);
  if (!at) return '-';
  const d = new Date(at);
  if (!Number.isFinite(d.getTime())) return '-';
  const pad = (n: number): string => String(n).padStart(2, '0');
  const dateOpts: Intl.DateTimeFormatOptions = opts.year
    ? { month: '2-digit', day: '2-digit', year: 'numeric' }
    : { month: '2-digit', day: '2-digit' };
  const date = formatProfileDate(d, 'en', dateOpts);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}${opts.seconds ? `:${pad(d.getSeconds())}` : ''}`;
  return `${date} ${time}`;
};

const auditLabelText = (kind: CoachAuditKind, locale: Locale): string => {
  const ru = auditLabel(kind);
  return pick(locale, ru, AUDIT_LABEL_EN[kind] ?? ru);
};

const ls = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

const pinCooldownText = (remainingMs: number, locale: Locale = 'ru'): string => {
  const sec = Math.max(1, Math.ceil(remainingMs / 1000));
  return pick(
    locale,
    `Слишком много неверных попыток. Повторите через ${sec} с.`,
    `Too many incorrect attempts. Try again in ${sec} s.`,
  );
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 44,
  borderRadius: 12,
  padding: '10px 12px',
  // 16px — порог iOS: меньший шрифт в поле включает авто-зум страницы.
  fontSize: 16,
  color: 'var(--ink, #fff)',
  background: 'var(--surface-2, rgba(255,255,255,0.06))',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.12))',
  outline: 'none',
  boxSizing: 'border-box',
  letterSpacing: 2,
};

const btn = (tone: 'primary' | 'ghost' | 'danger'): React.CSSProperties => ({
  minHeight: 44,
  padding: '8px 12px',
  borderRadius: 10,
  fontSize: 12,
  fontWeight: 800,
  cursor: 'pointer',
  border:
    tone === 'primary'
      ? '1px solid transparent'
      : `1px solid ${tone === 'danger' ? 'rgba(239,68,68,0.45)' : 'var(--border-subtle, rgba(255,255,255,0.14))'}`,
  color:
    tone === 'primary'
      ? 'var(--accent-contrast, #04222a)'
      : tone === 'danger'
        ? '#fca5a5'
        : 'var(--ink-dim, rgba(255,255,255,0.82))',
  background:
    tone === 'primary'
      ? `linear-gradient(135deg, ${ACCENT}, ${withAlpha(ACCENT, 'cc')})`
      : tone === 'danger'
        ? 'rgba(239,68,68,0.14)'
        : 'var(--surface-2, rgba(255,255,255,0.05))',
});

const cardStyle: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.10))',
  borderRadius: 16,
  padding: 14,
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 11,
  fontWeight: 700,
  color: colors.textMuted,
  marginBottom: 4,
};

const AUTO_OPTIONS: { value: number; label: string; labelEn: string }[] = [
  { value: 1, label: 'через 1 минуту', labelEn: 'in 1 minute' },
  { value: 5, label: 'через 5 минут', labelEn: 'in 5 minutes' },
  { value: 15, label: 'через 15 минут', labelEn: 'in 15 minutes' },
  { value: 30, label: 'через 30 минут', labelEn: 'in 30 minutes' },
  { value: 60, label: 'через час', labelEn: 'in 1 hour' },
  { value: 0, label: 'не выходить автоматически', labelEn: 'never auto-lock' },
];

/** Возврат из данных атлета — отдельная настройка, работает и без PIN. */
const SPACE_EXIT_OPTIONS: { value: number; label: string; labelEn: string }[] = [
  { value: 0, label: 'не возвращать', labelEn: 'do not switch back' },
  { value: 5, label: 'через 5 минут без действий', labelEn: 'after 5 minutes idle' },
  { value: 15, label: 'через 15 минут без действий', labelEn: 'after 15 minutes idle' },
  { value: 30, label: 'через 30 минут без действий', labelEn: 'after 30 minutes idle' },
  { value: 60, label: 'через час без действий', labelEn: 'after 1 hour idle' },
];

export function CoachLockSettingsCard({
  settings,
  audit,
  onChange,
  onEvent,
  mode: controlledMode,
  onModeChange,
}: Props) {
  const locale = useLocale();
  const [innerMode, setInnerMode] = useState<CoachLockCardMode>('idle');
  const mode = controlledMode ?? innerMode;
  const setMode = (next: CoachLockCardMode) => {
    if (controlledMode === undefined) setInnerMode(next);
    onModeChange?.(next);
  };
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [auditNotice, setAuditNotice] = useState<string | null>(null);
  /** Есть ли на телефоне отпечаток/Face — спрашиваем ОС, а не угадываем. */
  const [bioAvailable, setBioAvailable] = useState(false);
  const [focusedField, setFocusedField] = useState<'pin' | 'confirm' | 'off' | null>(null);

  // Родитель закрыл форму (аппаратная «назад») — введённый PIN не оставляем в памяти.
  const prevModeRef = useRef<CoachLockCardMode>(mode);
  useEffect(() => {
    if (prevModeRef.current !== 'idle' && mode === 'idle') {
      setPin('');
      setConfirmPin('');
      setError(null);
    }
    prevModeRef.current = mode;
  }, [mode]);

  const fieldStyle = (field: 'pin' | 'confirm' | 'off'): React.CSSProperties => ({
    ...inputStyle,
    borderColor: focusedField === field ? withAlpha(ACCENT, '99') : 'var(--border-subtle, rgba(255,255,255,0.12))',
    boxShadow: focusedField === field ? `0 0 0 3px ${withAlpha(ACCENT, '22')}` : 'none',
  });

  useEffect(() => {
    let alive = true;
    void isBiometricAvailable().then((ok) => {
      if (alive) setBioAvailable(ok);
    });
    return () => {
      alive = false;
    };
  }, []);

  /** Выгрузка журнала: человек должен мочь показать его, а не только листать. */
  const exportAudit = async () => {
    setAuditNotice(null);
    try {
      const mod = await import('../../../core/apk-share');
      const lines = recentAudit(audit, COACH_AUDIT_MAX).map((e) => {
        const at = auditTimeText(e.at, locale, { year: true, seconds: true });
        return `${at}\t${auditLabelText(e.kind, locale)}${e.athleteId ? `\t${e.athleteId}` : ''}`;
      });
      const text = [
        pick(locale, 'Журнал действий тренера', 'Coach activity log'),
        pick(
          locale,
          'Только вид события, время и id атлета. Без имён, программ и текстов заметок.',
          'Only event type, time and athlete id. No names, programs or note texts.',
        ),
        '',
        ...lines,
      ].join('\n');
      const res = await mod.saveTextFileApk(
        // Проход 173: имя выгрузки — календарный день пользователя.
        `coach-audit-${localIsoDate()}.txt`,
        text,
        'text/plain;charset=utf-8',
      );
      setAuditNotice(shareOutcomeText(res, locale));
    } catch {
      setAuditNotice(pick(locale, 'Не удалось сохранить журнал.', 'Could not save the log.'));
    }
  };

  const reset = () => {
    setPin('');
    setConfirmPin('');
    setError(null);
    setMode('idle');
  };

  const enable = async () => {
    setError(null);
    const policy = pinPolicyError(pin);
    if (policy) {
      setError(pinPolicyText(policy, locale));
      return;
    }
    if (pin !== confirmPin) {
      setError(pick(locale, 'PIN и подтверждение не совпадают.', 'PIN and confirmation do not match.'));
      return;
    }
    setBusy(true);
    try {
      const res = await createCoachLock(pin, {
        autoLockMin: settings.autoLockMin,
        autoExitSpaceMin: settings.autoExitSpaceMin,
        biometry: settings.biometry,
      });
      if (res.error || !res.settings) {
        setError(pinPolicyText(res.error, locale));
        return;
      }
      if (!onChange(res.settings)) {
        // Форму не сбрасываем и в журнал не пишем: PIN не сохранён.
        setError(
          pick(
            locale,
            SAVE_ERROR_TEXT,
            'Not enough storage — access setting was not saved. Free some space and try again.',
          ),
        );
        return;
      }
      clearCoachPinThrottle(ls());
      onEvent('pin-enabled');
      reset();
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await verifyCoachPinThrottled(ls(), pin, Date.now(), settings);
      if (!res.ok) {
        const cooldown = pinCooldownText(res.remainingMs, locale);
        setError(
          res.throttled
            ? cooldown
            : res.remainingMs > 0
              ? pick(
                  locale,
                  `PIN не подошёл — выключение отменено. ${cooldown}`,
                  `PIN didn't match — disabling cancelled. ${cooldown}`,
                )
              : pick(
                  locale,
                  `PIN не подошёл — выключение отменено. Осталось попыток: ${res.attemptsLeft}.`,
                  `PIN didn't match — disabling cancelled. Attempts left: ${res.attemptsLeft}.`,
                ),
        );
        return;
      }
      if (!onChange(disableCoachLock(settings, { now: new Date().toISOString() }))) {
        setError(
          pick(
            locale,
            SAVE_ERROR_TEXT,
            'Not enough storage — access setting was not saved. Free some space and try again.',
          ),
        );
        return;
      }
      clearCoachPinThrottle(ls());
      onEvent('pin-disabled');
      reset();
    } finally {
      setBusy(false);
    }
  };

  const saveErrorForLocale = () =>
    pick(locale, SAVE_ERROR_TEXT, 'Not enough storage — access setting was not saved. Free some space and try again.');

  const changeAutoLock = (value: number) => {
    setError(null);
    const next = { ...settings, autoLockMin: clampAutoLock(value), updatedAt: new Date().toISOString() };
    if (!onChange(next)) setError(saveErrorForLocale());
  };

  const changeSpaceExit = (value: number) => {
    setError(null);
    const next = { ...settings, autoExitSpaceMin: clampAutoLock(value), updatedAt: new Date().toISOString() };
    if (!onChange(next)) setError(saveErrorForLocale());
  };

  const toggleBiometry = () => {
    setError(null);
    if (!onChange(setCoachLockBiometry(settings, !settings.biometry))) setError(saveErrorForLocale());
  };

  const autoOption = AUTO_OPTIONS.find((o) => o.value === settings.autoLockMin);
  const autoLockStatus = autoOption
    ? pick(locale, autoOption.label, autoOption.labelEn)
    : pick(locale, 'автовыход настроен', 'auto-lock configured');

  return (
    <div data-coach="lock-card" style={cardStyle}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 140 }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--ink, #fff)' }}>
            {pick(locale, 'Доступ к профилю тренера', 'Coach profile access')}
          </div>
          <div style={{ fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}>
            {settings.enabled
              ? `${pick(locale, 'PIN включён', 'PIN enabled')} · ${autoLockStatus}`
              : pick(
                  locale,
                  'PIN по желанию — по умолчанию профиль открыт без кода.',
                  'PIN is optional — by default the profile opens without a code.',
                )}
          </div>
        </div>
        {settings.enabled ? (
          <button
            type="button"
            data-coach="lock-disable-open"
            onClick={() => {
              setMode(mode === 'disable' ? 'idle' : 'disable');
              setPin('');
              setError(null);
            }}
            style={{ ...btn('ghost'), fontSize: 11.5 }}
          >
            {pick(locale, 'Выключить PIN', 'Disable PIN')}
          </button>
        ) : (
          <button
            type="button"
            data-coach="lock-enable-open"
            onClick={() => {
              setMode(mode === 'enable' ? 'idle' : 'enable');
              setPin('');
              setConfirmPin('');
              setError(null);
            }}
            style={{ ...btn('primary'), fontSize: 11.5 }}
          >
            {pick(locale, 'Включить PIN', 'Enable PIN')}
          </button>
        )}
      </div>

      {settings.enabled && (
        <div style={{ marginTop: 10 }}>
          <div id="coach-auto-lock-label" style={labelStyle}>
            {pick(locale, 'Выходить без действий', 'Auto-lock after inactivity')}
          </div>
          <div
            role="group"
            aria-labelledby="coach-auto-lock-label"
            data-coach="lock-auto"
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          >
            {AUTO_OPTIONS.map((o) => {
              const active = settings.autoLockMin === o.value;
              return (
                <button
                  key={o.value}
                  type="button"
                  data-coach="lock-auto-option"
                  data-value={String(o.value)}
                  aria-pressed={active}
                  onClick={() => changeAutoLock(o.value)}
                  style={{ ...btn(active ? 'primary' : 'ghost'), minHeight: 44, padding: '6px 10px', fontSize: 11.5 }}
                >
                  {pick(locale, o.label, o.labelEn)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {settings.enabled && bioAvailable && (
        <button
          type="button"
          role="switch"
          aria-checked={settings.biometry}
          data-coach="lock-biometry"
          onClick={toggleBiometry}
          style={{
            marginTop: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: '100%',
            minHeight: 44,
            padding: '8px 10px',
            borderRadius: 12,
            border: `1px solid ${settings.biometry ? withAlpha(ACCENT, '80') : 'var(--border-subtle, rgba(255,255,255,0.12))'}`,
            background: settings.biometry ? withAlpha(ACCENT, '22') : 'rgba(255,255,255,0.04)',
            color: 'rgba(255,255,255,0.88)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <span aria-hidden="true">{settings.biometry ? '✓' : '○'}</span>
          {pick(locale, 'Разблокировать отпечатком или Face', 'Unlock with fingerprint or Face')}
        </button>
      )}

      <div style={{ marginTop: 10 }}>
        <div id="coach-space-exit-label" style={labelStyle}>
          {pick(locale, 'Возвращать к своим данным из данных атлета', 'Return to your own data from athlete data')}
        </div>
        <div
          role="group"
          aria-labelledby="coach-space-exit-label"
          data-coach="space-exit"
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
        >
          {SPACE_EXIT_OPTIONS.map((o) => {
            const active = settings.autoExitSpaceMin === o.value;
            return (
              <button
                key={o.value}
                type="button"
                data-coach="space-exit-option"
                data-value={String(o.value)}
                aria-pressed={active}
                onClick={() => changeSpaceExit(o.value)}
                style={{ ...btn(active ? 'primary' : 'ghost'), minHeight: 44, padding: '6px 10px', fontSize: 11.5 }}
              >
                {pick(locale, o.label, o.labelEn)}
              </button>
            );
          })}
        </div>
        <div style={{ marginTop: 4, fontSize: 10.5, color: colors.textSubtle, lineHeight: 1.45 }}>
          {pick(
            locale,
            'Работает и без PIN: телефон вернули владельцу — чужие дневники не остаются на экране.',
            'Works without PIN too: when the phone is handed back to the owner, someone else’s diaries do not stay on screen.',
          )}
        </div>
      </div>

      {mode === 'enable' && (
        <div data-coach="lock-enable" style={{ marginTop: 10, display: 'grid', gap: 8 }}>
          <div>
            <label style={labelStyle} htmlFor="coach-pin">
              {pick(
                locale,
                `PIN (${COACH_PIN_MIN}–${COACH_PIN_MAX} цифр)`,
                `PIN (${COACH_PIN_MIN}–${COACH_PIN_MAX} digits)`,
              )}
            </label>
            <input
              id="coach-pin"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={COACH_PIN_MAX}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              onFocus={() => setFocusedField('pin')}
              onBlur={() => setFocusedField((f) => (f === 'pin' ? null : f))}
              data-coach="lock-pin"
              aria-describedby="coach-pin-hint"
              style={fieldStyle('pin')}
            />
          </div>
          <div>
            <label style={labelStyle} htmlFor="coach-pin-confirm">
              {pick(locale, 'Повторите PIN', 'Confirm PIN')}
            </label>
            <input
              id="coach-pin-confirm"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={COACH_PIN_MAX}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
              onFocus={() => setFocusedField('confirm')}
              onBlur={() => setFocusedField((f) => (f === 'confirm' ? null : f))}
              data-coach="lock-pin-confirm"
              aria-describedby="coach-pin-hint"
              style={fieldStyle('confirm')}
            />
          </div>
          <div
            id="coach-pin-hint"
            data-coach="lock-pin-hint"
            style={{ fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}
          >
            {pick(
              locale,
              `PIN — только цифры, ${COACH_PIN_MIN}–${COACH_PIN_MAX} знаков. Он защищает вход в профиль на этом устройстве и не шифрует базу.`,
              `PIN — digits only, ${COACH_PIN_MIN}–${COACH_PIN_MAX} characters. It protects profile access on this device and does not encrypt the database.`,
            )}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-coach="lock-enable-save"
              onClick={() => void enable()}
              disabled={busy}
              style={{ ...btn('primary'), opacity: busy ? 0.6 : 1 }}
            >
              {busy ? pick(locale, 'Сохраняем…', 'Saving…') : pick(locale, 'Включить', 'Enable')}
            </button>
            <button type="button" data-coach="lock-cancel" onClick={reset} style={btn('ghost')}>
              {pick(locale, 'Отмена', 'Cancel')}
            </button>
          </div>
        </div>
      )}

      {mode === 'disable' && (
        <div data-coach="lock-disable" style={{ marginTop: 10, display: 'grid', gap: 8 }}>
          <div>
            <label style={labelStyle} htmlFor="coach-pin-off">
              {pick(locale, 'Текущий PIN', 'Current PIN')}
            </label>
            <input
              id="coach-pin-off"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={COACH_PIN_MAX}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              onFocus={() => setFocusedField('off')}
              onBlur={() => setFocusedField((f) => (f === 'off' ? null : f))}
              data-coach="lock-disable-pin"
              style={fieldStyle('off')}
            />
          </div>
          <div data-coach="lock-disable-hint" style={{ fontSize: 11, color: colors.textSubtle, lineHeight: 1.45 }}>
            {pick(
              locale,
              'Забыли PIN? Его можно сбросить на экране входа кнопкой «Забыли PIN? Сбросить доступ к тренеру» — данные при этом остаются на месте.',
              'Forgot PIN? You can reset it on the sign-in screen with “Forgot PIN? Reset coach access” — your data stays in place.',
            )}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-coach="lock-disable-save"
              onClick={() => void disable()}
              disabled={busy}
              style={{ ...btn('danger'), opacity: busy ? 0.6 : 1 }}
            >
              {busy ? pick(locale, 'Проверяем…', 'Checking…') : pick(locale, 'Выключить PIN', 'Disable PIN')}
            </button>
            <button type="button" data-coach="lock-cancel" onClick={reset} style={btn('ghost')}>
              {pick(locale, 'Отмена', 'Cancel')}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          data-coach="lock-error"
          role="alert"
          style={{ marginTop: 8, fontSize: 11.5, color: colors.danger, lineHeight: 1.45 }}
        >
          {error}
        </div>
      )}

      <div style={{ marginTop: 8, fontSize: 10.5, color: colors.textSubtle, lineHeight: 1.45 }}>
        {pick(
          locale,
          'PIN защищает вход в профиль на этом устройстве, но не шифрует базу. Забытый PIN можно сбросить на экране входа: вход откроется без кода, данные останутся на месте.',
          'PIN protects profile access on this device but does not encrypt the database. A forgotten PIN can be reset on the sign-in screen: access opens without a code and your data stays in place.',
        )}
        {settings.enabled && settings.algo === 'fnv1a'
          ? pick(
              locale,
              ' На этом устройстве нет WebCrypto — используется слабый хэш.',
              ' This device has no WebCrypto — a weak hash is used.',
            )
          : ''}
      </div>

      <details data-coach="audit" style={{ marginTop: 10 }}>
        <summary style={{ fontSize: 11, color: colors.textMuted, cursor: 'pointer' }}>
          {pick(
            locale,
            `Журнал действий (последние ${recentAudit(audit, 10).length})`,
            `Activity log (last ${recentAudit(audit, 10).length})`,
          )}
        </summary>
        {audit.items.length === 0 ? (
          <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 6 }}>
            {pick(locale, 'Пока пусто.', 'Empty for now.')}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 6 }}>
            {recentAudit(audit, 10).map((e) => (
              <div key={e.id} style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.72)' }}>
                <span style={{ color: colors.textSubtle, fontVariantNumeric: 'tabular-nums' }}>
                  {auditTimeText(e.at, locale)}
                </span>{' '}
                {auditLabelText(e.kind, locale)}
                {e.athleteId ? ` · ${e.athleteId}` : ''}
              </div>
            ))}
          </div>
        )}
        <div style={{ marginTop: 4, fontSize: 10, color: colors.textSubtle }}>
          {pick(
            locale,
            'Без имён и содержимого: только вид события, время и id.',
            'No names or content: only event type, time and id.',
          )}
        </div>
        <div style={{ marginTop: 6, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            data-coach="audit-export"
            onClick={() => void exportAudit()}
            style={{ ...btn('ghost'), minHeight: 44, fontSize: 11 }}
          >
            {pick(locale, 'Выгрузить журнал', 'Export log')}
          </button>
          {auditNotice && (
            <span data-coach="audit-notice" style={{ fontSize: 10.5, color: colors.textMuted }}>
              {auditNotice}
            </span>
          )}
        </div>
      </details>

      <div aria-hidden="true" style={{ height: 1, background: withAlpha(ACCENT, '22'), marginTop: 10 }} />
    </div>
  );
}
