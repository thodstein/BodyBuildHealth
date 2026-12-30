/**
 * AppBar.tsx — стеклянный верхний ContextBar Lumen Ledger (презентационный):
 * назад · крошки · контекстная строка · действия · поиск · аватар→Профиль.
 * Заголовок экрана (h1) — ScreenHeader; AppBar показывает контекст/крошки и
 * намеренно не является heading-ролью. Подключение к App/навигации — волна UI-W1.
 */
import React from 'react';
import { Icon } from './Icon';

const MAC_PLATFORM_RE = /Mac|iPhone|iPad|iPod/i;

function defaultSearchHint(): string {
  const platform = typeof navigator !== 'undefined' ? `${navigator.platform || ''} ${navigator.userAgent || ''}` : '';
  return MAC_PLATFORM_RE.test(platform) ? '⌘K' : 'Ctrl K';
}

export interface AppBarCrumb {
  label: string;
}

export interface AppBarProps {
  title: string;
  /** Оверлайн, если крошек нет. */
  overline?: string;
  crumbs?: readonly AppBarCrumb[];
  onBack?: () => void;
  backLabel?: string;
  actions?: React.ReactNode;
  onSearch?: () => void;
  searchLabel?: string;
  searchHint?: string;
  onAvatar?: () => void;
  avatarLabel?: string;
  /** Текст в аватаре (инициал/эмодзи-нет: буква). По умолчанию — иконка user. */
  avatarText?: string;
  className?: string;
  sticky?: boolean;
  /** Скрыть поиск (например, на экране самой палитры). */
  hideSearch?: boolean;
}

export const AppBar: React.FC<AppBarProps> = ({
  title,
  overline,
  crumbs,
  onBack,
  backLabel = 'Назад',
  actions,
  onSearch,
  searchLabel = 'Поиск',
  searchHint,
  onAvatar,
  avatarLabel = 'Профиль',
  avatarText,
  className,
  sticky = true,
  hideSearch,
}) => {
  const cls = ['lx-bar', sticky ? '' : 'lx-bar--static', className || ''].filter(Boolean).join(' ');
  const list = Array.isArray(crumbs) ? crumbs : [];
  const hint = searchHint ?? defaultSearchHint();
  return (
    <header className={cls} data-lx-bar>
      {onBack && (
        <button type="button" className="lx-bar__back" aria-label={backLabel} onClick={onBack}>
          <Icon name="chevronLeft" size={20} />
        </button>
      )}
      <div className="lx-bar__titles">
        {list.length > 0 ? (
          <nav className="lx-bar__crumbs" aria-label="Навигационная цепочка">
            {list.map((c, i) => {
              const last = i === list.length - 1;
              return (
                <React.Fragment key={`${c.label}-${i}`}>
                  {i > 0 && (
                    <span className="lx-bar__crumb-sep" aria-hidden="true">
                      <Icon name="chevronRight" size={12} strokeWidth={1.8} />
                    </span>
                  )}
                  <span className="lx-bar__crumb" aria-current={last ? 'page' : undefined}>
                    {c.label}
                  </span>
                </React.Fragment>
              );
            })}
          </nav>
        ) : (
          overline && <span className="lx-overline lx-bar__overline">{overline}</span>
        )}
        <span className="lx-bar__title">{title}</span>
      </div>
      <div className="lx-bar__actions">
        {actions}
        {onSearch && !hideSearch && (
          <button type="button" className="lx-bar__search" aria-label={`${searchLabel} (${hint})`} onClick={onSearch}>
            <Icon name="search" size={16} />
            <span className="lx-bar__search-label">{searchLabel}</span>
            <span className="lx-bar__kbd" aria-hidden="true">
              {hint}
            </span>
          </button>
        )}
        {onAvatar && (
          <button type="button" className="lx-bar__avatar" aria-label={avatarLabel} onClick={onAvatar}>
            {avatarText ? avatarText.slice(0, 1).toUpperCase() : <Icon name="user" size={18} />}
          </button>
        )}
      </div>
    </header>
  );
};
