import React from 'react';

/**
 * DiarySection — единая обёртка секций таба «День» дневника питания.
 * Убирает «кашу»: каждый смысловой блок (действия/приёмы/микро/качество/
 * аналитика/данные) получает заголовок с иконкой и счётчиком.
 * Только подача: логика/движки/строки не тронуты, все старые nd-хуки на месте.
 */
interface DiarySectionProps {
  icon: string;
  title: string;
  sub?: string;
  count?: string | number | null;
  color?: string;
  /** суффикс хука: секция получает классы `nd-section nd-sec-<id>` */
  id: string;
  /** Растянуть секцию на всю высоту родителя (полноэкранный лист добавления). */
  fill?: boolean;
  /**
   * Сворачиваемая аналитика: заголовок получает кнопку ▲/▼, тело при закрытии
   * прячется через display:none (дети остаются смонтированы: чарты/тесты не ломаются).
   * Состояние запоминается по `he_nd_section_<id>`; без prop — секция как раньше (развёрнута).
   */
  collapsible?: boolean;
  /** Начальное состояние свёрнутой секции (только без сохранённого выбора пользователя). */
  defaultOpen?: boolean;
  children: React.ReactNode;
}

export const DiarySection: React.FC<DiarySectionProps> = ({
  icon,
  title,
  sub,
  count,
  color = '#00e68a',
  id,
  fill = false,
  collapsible = false,
  defaultOpen = true,
  children,
}) => {
  const storageKey = `he_nd_section_${id}`;
  const [open, setOpen] = React.useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved === 'open') return true;
      if (saved === 'closed') return false;
    } catch {
      /* ignore */
    }
    return defaultOpen;
  });
  const toggle = React.useCallback(() => {
    setOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(storageKey, next ? 'open' : 'closed');
      } catch {
        /* ignore */
      }
      return next;
    });
  }, [storageKey]);
  const bodyHidden = collapsible && !open;
  return (
    <section
      className={`nd-section nd-sec-${id}`}
      aria-label={title}
      style={{
        padding: 12,
        borderRadius: 18,
        background: 'linear-gradient(135deg, #18181b 0%, #1e1e22 100%)',
        border: '1px solid rgba(255,255,255,0.06)',
        boxShadow: '0 4px 20px rgba(0,0,0,0.18)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        ...(fill ? { flex: 1, minHeight: 0 } : null),
      }}
    >
      <header className="nd-sec-head" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span
          aria-hidden
          style={{
            width: 26,
            height: 26,
            borderRadius: 8,
            flexShrink: 0,
            background: `linear-gradient(135deg, ${color}, ${color}99)`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            boxShadow: `0 2px 8px ${color}30`,
          }}
        >
          {icon}
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', letterSpacing: -0.2, lineHeight: 1.1 }}>
            {title}
          </div>
          {sub ? <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.45)', marginTop: 1 }}>{sub}</div> : null}
        </div>
        {count !== undefined && count !== null && count !== '' ? (
          <span
            className="nd-sec-count"
            style={{
              marginLeft: 'auto',
              flexShrink: 0,
              fontSize: 9,
              fontWeight: 700,
              padding: '3px 8px',
              borderRadius: 999,
              background: `${color}14`,
              color,
              border: `1px solid ${color}2e`,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {count}
          </span>
        ) : null}
        {collapsible && (
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-label={(open ? 'Свернуть' : 'Развернуть') + ' раздел «' + title + '»'}
            className="nd-sec-toggle"
            style={{
              marginLeft: count !== undefined && count !== null && count !== '' ? 0 : 'auto',
              flexShrink: 0,
              minWidth: 44,
              minHeight: 44,
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'rgba(255,255,255,0.04)',
              color: 'rgba(255,255,255,0.7)',
              cursor: 'pointer',
              fontSize: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {open ? '▲' : '▼'}
          </button>
        )}
      </header>
      <div
        className="nd-sec-body"
        style={{
          display: bodyHidden ? 'none' : 'flex',
          flexDirection: 'column',
          gap: 8,
          ...(fill ? { flex: 1, minHeight: 0 } : null),
        }}
      >
        {children}
      </div>
    </section>
  );
};
