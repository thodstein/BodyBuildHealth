/**
 * ToolScreenShell — общий каркас самостоятельных экранов-инструментов
 * (Календарь, Заметки, Журнал, Режим тренера).
 *
 * Они вынесены из профиля в отдельные экраны (свои lazy-чанки в App), но
 * визуально остаются в том же языке: тёмная шапка, safe-area, крупная
 * кнопка «назад» 44×44, прокручиваемое тело.
 */
import React from 'react';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { tr, useLocale } from './profile-i18n';

export interface ToolScreenShellProps {
  title: string;
  subtitle?: string;
  icon: NativeIconName;
  color: string;
  /** Кнопка «назад». Если не передана — шапка без стрелки (нижняя навигация всё равно на экране). */
  onBack?: () => void;
  testId?: string;
  children: React.ReactNode;
}

export const ToolScreenShell: React.FC<ToolScreenShellProps> = ({
  title,
  subtitle,
  icon,
  color,
  onBack,
  testId,
  children,
}) => {
  const locale = useLocale();
  useAndroidBackHandler(!!onBack, () => onBack?.());

  return (
    <div
      className="tool-screen ath-scope"
      data-screen={testId}
      style={{
        display: 'flex',
        flexDirection: 'column',
        // В App экран лежит во flex-колонке и забирает ровно доступную высоту
        // (с учётом баннеров и safe-area), height — фолбэк вне flex-контейнера.
        flex: '1 1 0',
        height: 'calc(100dvh - 120px)',
        minHeight: 0,
        background: 'var(--surface-canvas, #090b0f)',
      }}
    >
      <div
        className="tool-screen-head"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          // Справа всегда резервируем место под глобальные Sync/EN (absolute top-right),
          // сверху — TG safe-top на web/TG (в APK safe-area уже держит #app).
          padding: 'calc(var(--tg-safe-top, 0px) + 10px) 104px 10px 12px',
          flexShrink: 0,
          background: 'var(--surface-1, #12161d)',
          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        }}
      >
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={tr(locale, 'Назад')}
            style={{
              padding: 0,
              cursor: 'pointer',
              fontSize: 17,
              color: 'var(--text, #f8fafc)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-2, #181d26)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 44,
              minWidth: 44,
              borderRadius: 'var(--ath-radius-sm, 10px)',
              flexShrink: 0,
            }}
          >
            ←
          </button>
        )}
        <span
          aria-hidden="true"
          style={{
            width: 36,
            height: 36,
            borderRadius: 'var(--ath-radius-sm, 10px)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color,
            background: 'var(--surface-2, #181d26)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            flexShrink: 0,
          }}
        >
          <NativeIcon name={icon} size={18} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 16,
              fontWeight: 800,
              color: 'var(--text, #f8fafc)',
              letterSpacing: -0.3,
              lineHeight: 1.15,
            }}
          >
            {title}
          </div>
          {subtitle && (
            <div
              style={{
                fontSize: 10,
                color: 'var(--text-dim, rgba(248,250,252,0.68))',
                fontWeight: 600,
                letterSpacing: '0.3px',
                marginTop: 1,
              }}
            >
              {subtitle}
            </div>
          )}
        </div>
      </div>
      <div
        className="tool-screen-body"
        style={{
          flex: '1 1 0',
          height: 0,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          // Нижняя навигация плавающая (position:fixed) — резервируем её высоту
          // из переменных платформы, а не константой 96px.
          padding:
            '12px 12px calc(var(--nav-height, 68px) + max(env(safe-area-inset-bottom, 0px), var(--tg-safe-bottom, 0px)) + 24px)',
          scrollbarWidth: 'thin',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {children}
      </div>
    </div>
  );
};

/** Разбор `initialSubTab` вида `athlete:<id>` → id атлета для фильтра. */
export function athleteIdFromSubTab(initialSubTab?: string): string | undefined {
  const raw = String(initialSubTab ?? '');
  if (!raw.startsWith('athlete:')) return undefined;
  const id = raw.slice('athlete:'.length).trim();
  return id || undefined;
}

/** Безопасный decodeURIComponent: битое %-кодирование → undefined, а не исключение. */
function decodeSubTabId(raw: string): string | undefined {
  if (!raw) return undefined;
  try {
    const id = decodeURIComponent(raw).trim();
    return id || undefined;
  } catch {
    return undefined;
  }
}

const SUBTAB_ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidSubTabDate(raw: string): boolean {
  const m = SUBTAB_ISO_DATE_RE.exec(raw);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const date = new Date(year, month - 1, day);
  // Дата должна существовать без «переката» (2026-02-31 → март не принимаем).
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

/**
 * Разбор `initialSubTab` вида `note:<encodeURIComponent(noteId)>` → id заметки.
 * Пустой/чужой/битый subtab → undefined (экран покажет все заметки).
 */
export function noteIdFromSubTab(initialSubTab?: string): string | undefined {
  const raw = String(initialSubTab ?? '');
  if (!raw.startsWith('note:')) return undefined;
  return decodeSubTabId(raw.slice('note:'.length));
}

/**
 * Разбор `initialSubTab` вида `task:<YYYY-MM-DD>:<encodeURIComponent(taskId)>`
 * → `{ date, id }` задачи для открытия карточки в календаре.
 * Невалидная дата, пустой id или битое %-кодирование → undefined
 * (безопасный откат к календарю без выбранной задачи).
 */
export function taskFromSubTab(initialSubTab?: string): { date: string; id: string } | undefined {
  const raw = String(initialSubTab ?? '');
  if (!raw.startsWith('task:')) return undefined;
  const rest = raw.slice('task:'.length);
  const sep = rest.indexOf(':');
  if (sep <= 0) return undefined;
  const date = rest.slice(0, sep).trim();
  if (!isValidSubTabDate(date)) return undefined;
  const id = decodeSubTabId(rest.slice(sep + 1));
  if (!id) return undefined;
  return { date, id };
}
