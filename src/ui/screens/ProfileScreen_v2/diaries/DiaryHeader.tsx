/**
 * DiaryHeader.tsx — премиальная шапка ПОЛНЫХ страниц дневников.
 * Стекло + акцентная полоска, единая типографика, меню экспорта — стекло.
 */
import React, { useEffect, useRef, useState } from 'react';
import { colors, withAlpha } from '../ui';
import { useAndroidBackHandler } from '../../../../core/use-android-back';
import { btnBase, btnPrimary, btnGhost, menuItem } from './diary-page-styles';
import { tr, useLocale } from '../profile-i18n';

export interface DiaryHeaderAction {
  label: string;
  onClick: () => void;
  danger?: boolean;
  /** Для переключаемых пунктов (например, «Архив»): aria-expanded на пункте меню. */
  expanded?: boolean;
}

export const DiaryHeader: React.FC<{
  accent: string;
  title: React.ReactNode;
  count: number | string;
  countLabel?: string;
  onClose: () => void;
  onAdd: () => void;
  addLabel?: string;
  onToday?: () => void;
  todayLabel?: string;
  undoActive?: boolean;
  onUndo?: () => void;
  undoLabel?: string;
  exportLabel?: string;
  exportTitle?: string;
  exportActions: DiaryHeaderAction[];
  badge?: React.ReactNode;
  extra?: React.ReactNode;
}> = ({
  accent,
  title,
  count,
  countLabel = 'записей',
  onClose,
  onAdd,
  addLabel = '+ Записать',
  onToday,
  todayLabel = '⚡ Сегодня',
  undoActive,
  onUndo,
  undoLabel = '↩ Отменить',
  exportLabel = '••• Ещё',
  exportTitle = 'Экспорт',
  exportActions,
  badge,
  extra,
}) => {
  const locale = useLocale();
  const L = (ru: string) => tr(locale, ru);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuId = React.useId();
  const closeMenu = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) {
      try {
        triggerRef.current?.focus();
      } catch {
        /* focus return is best-effort */
      }
    }
  };
  // Клавиатурное меню экспорта: Escape закрывает меню (не дневник) и возвращает
  // фокус на триггер, стрелки/Home/End двигают по пунктам.
  useEffect(() => {
    if (!open) return;
    const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    try {
      first?.focus();
    } catch {
      /* ignore */
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setOpen(false);
      try {
        triggerRef.current?.focus();
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);
  // Аппаратная «назад» (APK) при открытом меню закрывает меню с возвратом фокуса,
  // а не окно дневника: перехватчик регистрируется позже родительского (LIFO).
  useAndroidBackHandler(open, () => closeMenu(true));
  const onMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    if (!items.length) return;
    const current = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % items.length;
    else if (e.key === 'ArrowUp') next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    if (next >= 0) {
      e.preventDefault();
      items[next]?.focus();
    }
  };
  return (
    <header
      className="diary-header"
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 10,
        padding: '11px 14px 10px',
        display: 'flex',
        gap: 8,
        flexWrap: 'wrap',
        alignItems: 'center',
        background: 'rgba(16,16,20,0.86)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        borderBottom: '1px solid rgba(255,255,255,0.07)',
        boxShadow: '0 8px 28px rgba(0,0,0,0.32)',
      }}
    >
      {/* акцентная тонкая линия сверху */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 2,
          background: `linear-gradient(90deg, ${accent}, ${withAlpha(accent, '66')} 45%, transparent 92%)`,
          opacity: 0.95,
        }}
      />
      <button
        className="diary-header-btn"
        style={{
          minHeight: 44,
          padding: '9px 15px',
          borderRadius: 13,
          border: '1px solid rgba(255,255,255,0.14)',
          background: 'rgba(255,255,255,0.07)',
          backdropFilter: 'blur(10px)',
          WebkitBackdropFilter: 'blur(10px)',
          color: '#fff',
          fontSize: 13,
          fontWeight: 700,
          fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          boxShadow: '0 2px 10px rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.06)',
          whiteSpace: 'nowrap',
        }}
        onClick={onClose}
        aria-label={L('Назад к дневникам')}
        data-diary-close
      >
        {L('← Назад')}
      </button>

      <b
        style={{
          fontSize: 18,
          fontWeight: 800,
          letterSpacing: '-0.3px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          color: '#fff',
          lineHeight: 1,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>{title}</span>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: accent,
            background: `${withAlpha(accent, '14')}`,
            border: `1px solid ${withAlpha(accent, '30')}`,
            borderRadius: 999,
            padding: '2px 9px',
            letterSpacing: '0.2px',
          }}
        >
          {count} {L(countLabel)}
        </span>
      </b>

      {badge && <span style={{ display: 'inline-flex', alignItems: 'center' }}>{badge}</span>}

      <div style={{ flex: 1, minWidth: 12 }} />
      {extra}

      <button
        className="diary-header-btn"
        style={{
          ...btnPrimary(accent),
          minHeight: 44,
          boxShadow: `0 6px 20px ${withAlpha(accent, '35')}, inset 0 1px 0 rgba(255,255,255,0.15)`,
        }}
        onClick={onAdd}
      >
        {L(addLabel)}
      </button>

      {onToday && (
        <button className="diary-header-btn" style={{ ...btnBase(accent), minHeight: 44 }} onClick={onToday}>
          {L(todayLabel)}
        </button>
      )}

      {undoActive && onUndo && (
        <button
          className="diary-header-btn"
          style={{
            ...btnBase(accent),
            minHeight: 44,
            borderColor: `${withAlpha(accent, '55')}`,
            color: accent,
            background: `${withAlpha(accent, '10')}`,
            fontWeight: 700,
          }}
          onClick={onUndo}
        >
          {L(undoLabel)}
        </button>
      )}

      <div style={{ position: 'relative', marginLeft: 2 }}>
        <button
          ref={triggerRef}
          className="diary-header-btn"
          style={{ ...btnBase(accent), minHeight: 44, padding: '9px 14px' }}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-controls={menuId}
          aria-label={L(exportLabel)}
        >
          {L(exportLabel)}
        </button>
        {open && (
          <>
            <div
              style={{ position: 'fixed', inset: 0, zIndex: 4 }}
              onClick={() => closeMenu(false)}
              aria-hidden="true"
            />
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={L(exportTitle)}
              onKeyDown={onMenuKeyDown}
              style={{
                position: 'absolute',
                right: 0,
                top: 'calc(100% + 10px)',
                zIndex: 5,
                minWidth: 220,
                maxWidth: 'calc(100vw - 20px)',
                maxHeight: 'min(64vh, 440px)',
                overflowY: 'auto',
                padding: 6,
                borderRadius: 16,
                background: 'rgba(22,22,26,0.92)',
                backdropFilter: 'blur(20px) saturate(160%)',
                WebkitBackdropFilter: 'blur(20px) saturate(160%)',
                border: `1px solid ${withAlpha(accent, '33')}`,
                boxShadow: '0 18px 46px rgba(0,0,0,0.52), inset 0 1px 0 rgba(255,255,255,0.06)',
                display: 'grid',
                gap: 2,
              }}
            >
              <div
                style={{
                  fontSize: 10.5,
                  fontWeight: 800,
                  color: 'rgba(255,255,255,0.42)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.8px',
                  padding: '8px 11px 5px',
                }}
              >
                {L(exportTitle)}
              </div>
              {exportActions.map((a) => (
                <button
                  key={a.label}
                  style={
                    a.danger
                      ? { ...menuItem(accent), color: '#fca5a5', background: 'rgba(239,68,68,0.06)' }
                      : { ...menuItem(accent), color: 'rgba(255,255,255,0.88)' }
                  }
                  role="menuitem"
                  aria-expanded={a.expanded === undefined ? undefined : a.expanded}
                  onClick={() => {
                    closeMenu(true);
                    a.onClick();
                  }}
                >
                  {L(a.label)}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </header>
  );
};
