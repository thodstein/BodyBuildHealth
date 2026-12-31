/**
 * DesktopWindowsCard.tsx — настройки Windows-версии (Electron): сворачивание
 * в трей при закрытии и автозапуск при входе в Windows.
 *
 * Самодостаточная карточка (инлайн-стили + CSS-переменные, русские подписи):
 * читает настройки через desktopGetSettings(), сохраняет патчи через
 * desktopSetSettings(patch). На web/APK мост отсутствует — карточка безопасно
 * показывает недоступное состояние и не бросает исключений.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  desktopGetReminderTaskStatus,
  desktopGetSettings,
  desktopSetSettings,
  desktopSyncReminderTasks,
  type DesktopReminderTaskInfo,
} from '../../core/desktop-bridge';
import { pick, useLocale, type Locale } from '../../data/interactions-labels';

export interface DesktopWindowsSettings {
  closeToTray: boolean;
  startAtLogin: boolean;
}

type SettingKey = keyof DesktopWindowsSettings;
type LoadState = 'loading' | 'ready' | 'unavailable';

const DEFAULT_VALUES: DesktopWindowsSettings = { closeToTray: true, startAtLogin: false };

const ROWS: { key: SettingKey; labelRu: string; labelEn: string; hintRu: string; hintEn: string }[] = [
  {
    key: 'closeToTray',
    labelRu: 'Сворачивать в трей при закрытии',
    labelEn: 'Minimize to tray on close',
    hintRu: 'Крестик прячет окно в системный трей — приложение продолжает работать.',
    hintEn: 'The close button hides the window to the system tray — the app keeps running.',
  },
  {
    key: 'startAtLogin',
    labelRu: 'Запускать при входе в Windows',
    labelEn: 'Launch at Windows sign-in',
    hintRu: 'Добавить приложение в автозапуск Windows.',
    hintEn: 'Add the app to Windows startup.',
  },
];

const SAVE_ERROR_RU = 'Не удалось сохранить настройку. Попробуйте ещё раз.';
const SAVE_ERROR_EN = 'Could not save the setting. Please try again.';
const LOAD_ERROR_RU = 'Не удалось загрузить настройки Windows-версии.';
const LOAD_ERROR_EN = 'Could not load Windows version settings.';

type LoadErrorCode = '' | 'save' | 'load';

function reminderStatusText(info: DesktopReminderTaskInfo | null, locale: Locale): string {
  if (!info) return '';
  const { enabled, status } = info;
  if (!enabled) {
    return pick(
      locale,
      'Фоновые напоминания при закрытом приложении доступны в установленной версии.',
      'Background reminders while the app is closed are available in the installed version.',
    );
  }
  if (status.skipped) {
    return pick(
      locale,
      'Фоновые задачи Планировщика Windows отключены в тестовом профиле.',
      'Windows Task Scheduler background tasks are disabled in the test profile.',
    );
  }
  if (status.lastSyncAt <= 0) {
    return pick(
      locale,
      'Фоновые задачи Планировщика Windows ещё не синхронизированы.',
      'Windows Task Scheduler background tasks have not been synced yet.',
    );
  }
  if (!status.ok) {
    return pick(
      locale,
      `Фоновые задачи не созданы${status.error ? `: ${status.error}` : ''}. Напоминания работают, пока приложение открыто; повтор синхронизации выполнится автоматически.`,
      `Background tasks were not created${status.error ? `: ${status.error}` : ''}. Reminders work while the app is open; sync will be retried automatically.`,
    );
  }
  return status.registered > 0
    ? pick(
        locale,
        `Фоновые задачи Планировщика Windows: ${status.registered} (сработают и при закрытом приложении)`,
        `Windows Task Scheduler background tasks: ${status.registered} (they run even when the app is closed)`,
      )
    : pick(
        locale,
        'Фоновые задачи Планировщика Windows: активных нет',
        'Windows Task Scheduler background tasks: none active',
      );
}

const cardStyle: React.CSSProperties = {
  background: 'var(--card-bg, rgba(20, 28, 44, 0.86))',
  border: '1px solid var(--border, rgba(255, 255, 255, 0.12))',
  borderRadius: 16,
  padding: '14px 16px',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  color: 'var(--text, #f4f7ff)',
  boxSizing: 'border-box',
};

const titleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 16,
  fontWeight: 800,
  letterSpacing: 0.2,
  color: 'var(--text, #f4f7ff)',
};

const subtitleStyle: React.CSSProperties = {
  margin: '2px 0 0',
  fontSize: 12,
  lineHeight: 1.4,
  color: 'var(--text-dim, rgba(226, 236, 255, 0.72))',
};

const statusStyle: React.CSSProperties = {
  fontSize: 12,
  lineHeight: 1.4,
  color: 'var(--text-dim, rgba(226, 236, 255, 0.72))',
};

const errorStyle: React.CSSProperties = {
  fontSize: 12,
  lineHeight: 1.4,
  padding: '8px 10px',
  borderRadius: 10,
  border: '1px solid var(--border-bright, rgba(255, 255, 255, 0.2))',
  background: 'var(--bg-tertiary, rgba(255, 255, 255, 0.06))',
  color: 'var(--text, #f4f7ff)',
};

const rowsStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
};

const rowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  minHeight: 44,
};

const rowTextStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  minWidth: 0,
};

const labelStyle: React.CSSProperties = {
  fontSize: 14,
  fontWeight: 700,
  lineHeight: 1.3,
  color: 'var(--text, #f4f7ff)',
};

const hintStyle: React.CSSProperties = {
  fontSize: 12,
  lineHeight: 1.35,
  color: 'var(--text-dim, rgba(226, 236, 255, 0.72))',
};

const noteStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 12,
  lineHeight: 1.4,
  color: 'var(--text-dim, rgba(226, 236, 255, 0.72))',
};

function switchStyle(checked: boolean, disabled: boolean): React.CSSProperties {
  return {
    position: 'relative',
    flex: '0 0 auto',
    width: 60,
    height: 44,
    padding: 4,
    boxSizing: 'border-box',
    display: 'inline-flex',
    alignItems: 'center',
    borderRadius: 22,
    border: checked
      ? '1px solid var(--accent)'
      : '1px solid var(--border-bright, var(--border, rgba(255, 255, 255, 0.2)))',
    background: checked ? 'var(--accent)' : 'var(--bg-tertiary, rgba(255, 255, 255, 0.08))',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.55 : 1,
  };
}

function thumbStyle(checked: boolean, disabled: boolean): React.CSSProperties {
  return {
    width: 28,
    height: 28,
    borderRadius: 14,
    background: checked ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(255, 255, 255, 0.75))',
    transform: checked ? 'translateX(16px)' : 'translateX(0)',
    pointerEvents: 'none',
  };
}

function parseSettings(raw: unknown): Partial<DesktopWindowsSettings> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const out: Partial<DesktopWindowsSettings> = {};
  if (typeof obj.closeToTray === 'boolean') out.closeToTray = obj.closeToTray;
  if (typeof obj.startAtLogin === 'boolean') out.startAtLogin = obj.startAtLogin;
  return Object.keys(out).length > 0 ? out : null;
}

export const DesktopWindowsCard: React.FC = () => {
  const locale = useLocale();
  const [values, setValues] = useState<DesktopWindowsSettings>(DEFAULT_VALUES);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [saving, setSaving] = useState<SettingKey | null>(null);
  const [error, setError] = useState<LoadErrorCode>('');
  const [taskInfo, setTaskInfo] = useState<DesktopReminderTaskInfo | null>(null);
  const [syncingTasks, setSyncingTasks] = useState(false);
  const mountedRef = useRef(true);
  const savingRef = useRef<SettingKey | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const raw: unknown = await desktopGetSettings();
        if (cancelled) return;
        const parsed = parseSettings(raw);
        if (parsed) {
          setValues({ ...DEFAULT_VALUES, ...parsed });
          setLoadState('ready');
        } else {
          setLoadState('unavailable');
        }
      } catch {
        if (cancelled) return;
        setError('load');
        setLoadState('unavailable');
      }
    })();
    void (async () => {
      try {
        const info = await desktopGetReminderTaskStatus();
        if (!cancelled && info) setTaskInfo(info);
      } catch {
        /* статус фоновых задач необязателен */
      }
    })();
    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, []);

  const toggle = useCallback(
    async (key: SettingKey) => {
      if (loadState !== 'ready' || savingRef.current) return;
      const nextValue = !values[key];
      const patch: Partial<DesktopWindowsSettings> =
        key === 'closeToTray' ? { closeToTray: nextValue } : { startAtLogin: nextValue };
      savingRef.current = key;
      setSaving(key);
      setError('');
      try {
        const result: unknown = await desktopSetSettings(patch);
        if (!mountedRef.current) return;
        const parsed = parseSettings(result);
        if (parsed) {
          setValues((prev) => ({ ...prev, ...parsed }));
        } else if (result === true) {
          setValues((prev) =>
            key === 'closeToTray' ? { ...prev, closeToTray: nextValue } : { ...prev, startAtLogin: nextValue },
          );
        } else {
          setError('save');
        }
      } catch {
        if (mountedRef.current) setError('save');
      } finally {
        savingRef.current = null;
        if (mountedRef.current) setSaving(null);
      }
    },
    [loadState, values],
  );

  const resyncTasks = useCallback(async () => {
    if (syncingTasks) return;
    setSyncingTasks(true);
    try {
      const info = await desktopSyncReminderTasks();
      if (mountedRef.current && info && typeof info === 'object') setTaskInfo(info);
    } catch {
      /* статус обновится при следующей синхронизации */
    } finally {
      if (mountedRef.current) setSyncingTasks(false);
    }
  }, [syncingTasks]);

  const disabled = loadState !== 'ready' || saving !== null;
  const errorText = error
    ? pick(locale, error === 'load' ? LOAD_ERROR_RU : SAVE_ERROR_RU, error === 'load' ? LOAD_ERROR_EN : SAVE_ERROR_EN)
    : '';
  const reminderStatus = reminderStatusText(taskInfo, locale);

  return (
    <section
      style={cardStyle}
      aria-labelledby="desktop-windows-card-title"
      aria-busy={saving !== null}
      data-testid="desktop-windows-card"
    >
      <div>
        <h3 id="desktop-windows-card-title" style={titleStyle}>
          {pick(locale, 'Windows-версия', 'Windows version')}
        </h3>
        <p style={subtitleStyle}>
          {pick(locale, 'Поведение приложения при закрытии и входе в систему', 'App behavior on close and sign-in')}
        </p>
      </div>

      {errorText ? (
        <div role="alert" style={errorStyle}>
          {errorText}
        </div>
      ) : null}
      {loadState === 'loading' ? (
        <div role="status" style={statusStyle}>
          {pick(locale, 'Загрузка настроек…', 'Loading settings…')}
        </div>
      ) : null}
      {loadState === 'unavailable' ? (
        <div role="status" style={statusStyle}>
          {pick(locale, 'Настройки Windows-версии недоступны.', 'Windows version settings are unavailable.')}
        </div>
      ) : null}

      <div style={rowsStyle}>
        {ROWS.map(({ key, labelRu, labelEn, hintRu, hintEn }) => {
          const checked = values[key];
          const labelId = `desktop-windows-setting-${key}`;
          const hintId = `${labelId}-hint`;
          return (
            <div key={key} style={rowStyle}>
              <div style={rowTextStyle}>
                <span id={labelId} style={labelStyle}>
                  {pick(locale, labelRu, labelEn)}
                </span>
                <span id={hintId} style={hintStyle}>
                  {pick(locale, hintRu, hintEn)}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={checked}
                aria-labelledby={labelId}
                aria-describedby={hintId}
                disabled={disabled}
                onClick={() => {
                  void toggle(key);
                }}
                data-testid={`desktop-setting-${key}`}
                style={switchStyle(checked, disabled)}
              >
                <span aria-hidden="true" style={thumbStyle(checked, disabled)} />
              </button>
            </div>
          );
        })}
      </div>

      {reminderStatus ? (
        <div
          role="status"
          data-testid="desktop-reminder-task-status"
          data-desktop="reminder-task-status"
          style={statusStyle}
        >
          {reminderStatus}
        </div>
      ) : null}

      {taskInfo?.enabled === true && taskInfo.status.skipped !== true ? (
        <div>
          <button
            type="button"
            data-testid="desktop-reminder-sync-now"
            aria-label={pick(
              locale,
              'Пересинхронизировать задачи напоминаний в Планировщике Windows',
              'Resync reminder tasks in Windows Task Scheduler',
            )}
            aria-busy={syncingTasks}
            disabled={syncingTasks}
            onClick={() => void resyncTasks()}
            style={{
              minHeight: 44,
              padding: '8px 12px',
              borderRadius: 10,
              fontSize: 12,
              fontWeight: 800,
              cursor: syncingTasks ? 'default' : 'pointer',
              opacity: syncingTasks ? 0.6 : 1,
              border: '1px solid var(--border-bright, rgba(255, 255, 255, 0.2))',
              background: 'var(--bg-tertiary, rgba(255, 255, 255, 0.06))',
              color: 'var(--text, #f4f7ff)',
            }}
          >
            {syncingTasks
              ? pick(locale, 'Синхронизируем…', 'Syncing…')
              : pick(locale, 'Пересинхронизировать задачи', 'Resync tasks')}
          </button>
        </div>
      ) : null}

      <p style={noteStyle}>
        {pick(
          locale,
          'Напоминания продолжают работать, пока приложение находится в трее, а с фоновыми задачами Планировщика Windows — и при закрытом приложении.',
          'Reminders keep working while the app is in the tray, and with Windows Task Scheduler background tasks — even when the app is closed.',
        )}
      </p>
    </section>
  );
};

export default DesktopWindowsCard;
