/**
 * ToolScreenShell — общий каркас самостоятельных экранов-инструментов
 * (Календарь, Заметки, Журнал, Режим тренера).
 *
 * Волна W2d (Lumen Ledger v2): обложка экрана — kit `ScreenHeader`, иконка —
 * kit `Icon`, кнопка «назад» 44×44 — `.lx-bar__back`; ни одного inline-стиля
 * или hex-фолбэка. Токены/раскладка — styles.css §127.24 (и APK-слой §127.24
 * в styles-native.css). Тема берётся из v2-переменных (dark/amoled/light).
 */
import React from 'react';
import type { NativeIconName } from '../../native/NativeIcons';
import { Icon, ScreenHeader } from '../../kit';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { tr, useLocale } from './profile-i18n';

export interface ToolScreenShellProps {
  title: string;
  subtitle?: string;
  icon: NativeIconName;
  /** Тон акцента обложки: токен (`var(--info)`/`var(--warn)`/…) или совместимый hex. */
  color: string;
  /** Кнопка «назад». Если не передана — шапка без стрелки (нижняя навигация всё равно на экране). */
  onBack?: () => void;
  testId?: string;
  children: React.ReactNode;
}

export type ToolScreenTone = 'accent' | 'info' | 'warn' | 'ok' | 'danger' | 'violet' | 'cyan';

/** Семантический тон обложки по переданному токену/цвету (без хранения hex в разметке). */
export function toolScreenTone(color: string): ToolScreenTone {
  const tokens: string[] =
    String(color || '')
      .toLowerCase()
      .match(/--[a-z0-9-]+/g) ?? [];
  const has = (token: string) => tokens.includes(token);
  if (has('--info') || has('--chart-7') || has('--chart-2')) return 'info';
  if (has('--warn') || has('--chart-3') || has('--chart-9')) return 'warn';
  if (has('--ok') || has('--chart-1') || has('--chart-6')) return 'ok';
  if (has('--danger') || has('--chart-5')) return 'danger';
  if (has('--chart-12') || has('--chart-4')) return 'violet';
  if (has('--chart-11')) return 'cyan';
  return 'accent';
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
  const tone = toolScreenTone(color);

  return (
    <div className="tool-screen ath-scope w2d-shell" data-screen={testId} data-tone={tone}>
      <div className="tool-screen-head w2d-shell__head">
        {onBack && (
          <button
            type="button"
            className="lx-bar__back w2d-shell__back"
            onClick={onBack}
            aria-label={tr(locale, 'Назад')}
          >
            <Icon name="chevronLeft" size={20} />
          </button>
        )}
        <span className="w2d-shell__icon" data-tone={tone} aria-hidden="true">
          <Icon name={icon} size={18} />
        </span>
        <ScreenHeader className="w2d-shell__header" title={title} subtitle={subtitle} as="h1" />
      </div>
      <div className="tool-screen-body w2d-shell__body">{children}</div>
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
