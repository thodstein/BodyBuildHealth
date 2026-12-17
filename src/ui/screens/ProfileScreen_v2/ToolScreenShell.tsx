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
  useAndroidBackHandler(!!onBack, () => onBack?.());

  return (
    <div
      className="tool-screen"
      data-screen={testId}
      style={{
        display: 'flex',
        flexDirection: 'column',
        // В App экран лежит во flex-колонке и забирает ровно доступную высоту
        // (с учётом баннеров и safe-area), height — фолбэк вне flex-контейнера.
        flex: '1 1 0',
        height: 'calc(100dvh - 120px)',
        minHeight: 0,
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
          background: 'rgba(16,16,18,0.85)',
          backdropFilter: 'blur(20px) saturate(160%)',
          WebkitBackdropFilter: 'blur(20px) saturate(160%)',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Назад"
            style={{
              padding: 0,
              cursor: 'pointer',
              fontSize: 17,
              color: '#fff',
              border: '1px solid rgba(255,255,255,0.12)',
              background: 'rgba(255,255,255,0.06)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 44,
              minWidth: 44,
              borderRadius: 13,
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
            borderRadius: 12,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color,
            background: `linear-gradient(135deg, ${color}2e, ${color}0d)`,
            border: `1px solid ${color}44`,
            flexShrink: 0,
          }}
        >
          <NativeIcon name={icon} size={18} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#fff', letterSpacing: -0.3, lineHeight: 1.15 }}>
            {title}
          </div>
          {subtitle && (
            <div
              style={{
                fontSize: 10,
                color: 'rgba(255,255,255,0.55)',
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
