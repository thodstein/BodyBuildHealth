/**
 * ProfileSearchOverlay — глобальный поиск по профилю (F7).
 *
 * Портал в document.body с z-index выше дока/FAB (2400): оверлей не обрезается
 * стеком профиля и перекрывает нижнюю навигацию. Пока открыт — блокируется
 * скролл body, работает focus trap/автофокус, Escape и Android Back закрывают.
 * Слушает событие `he-profile-search-open` (кнопка в hero и в шапке вкладки).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { NativeIcon } from '../../native/NativeIcons';
import { colors, withAlpha } from './ui';
import { pick, useLocale } from './profile-i18n';
import {
  PROFILE_SEARCH_EVENT,
  PROFILE_SEARCH_MIN_QUERY,
  searchProfile,
  type ProfileSearchDiaryView,
  type ProfileSearchOutput,
  type ProfileSearchResult,
} from './profile-search-index';

export interface ProfileSearchOverlayProps {
  /** Переход на самостоятельный экран (заметки/планер/журнал/тренер). */
  onNavigate?: (screen: string) => void;
  /** Открыть вкладку «Дневники» сразу на нужном дневнике. */
  onOpenDiary?: (view: ProfileSearchDiaryView) => void;
  /** Открыть вкладку «Отчёты» на архиве. */
  onOpenReportsArchive?: () => void;
}

const HINT_BOX: React.CSSProperties = {
  padding: '18px 12px',
  textAlign: 'center',
  border: '1px dashed rgba(255,255,255,0.12)',
  borderRadius: 14,
  margin: '8px 2px',
  background: 'rgba(255,255,255,0.025)',
};

export const ProfileSearchOverlay: React.FC<ProfileSearchOverlayProps> = ({
  onNavigate,
  onOpenDiary,
  onOpenReportsArchive,
}) => {
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ version: number; output: ProfileSearchOutput } | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const reqRef = useRef(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const normalizedQuery = query.trim();
  const queryKey = normalizedQuery.toLowerCase();
  // Защита от кадра со старыми результатами при смене запроса или данных.
  const freshOutput =
    result && result.version === dataVersion && result.output.query === queryKey ? result.output : null;

  const flat = useMemo<ProfileSearchResult[]>(() => {
    if (!freshOutput) return [];
    return freshOutput.groups.flatMap((group) => group.items);
  }, [freshOutput]);

  const itemIndex = useMemo(() => {
    const map = new Map<string, number>();
    flat.forEach((item, idx) => map.set(item.id, idx));
    return map;
  }, [flat]);

  const close = useCallback(() => {
    reqRef.current += 1;
    setOpen(false);
    setQuery('');
    setResult(null);
    setLoading(false);
    setActiveIndex(-1);
  }, []);

  const openOverlay = useCallback(() => {
    reqRef.current += 1;
    setQuery('');
    setResult(null);
    setLoading(false);
    setActiveIndex(-1);
    setOpen(true);
  }, []);

  // Кнопки в hero/шапке шлют событие — оверлей смонтирован в обоих состояниях экрана.
  useEffect(() => {
    const onOpen = () => openOverlay();
    window.addEventListener(PROFILE_SEARCH_EVENT, onOpen);
    return () => window.removeEventListener(PROFILE_SEARCH_EVENT, onOpen);
  }, [openOverlay]);

  useAndroidBackHandler(open, close);

  // Блокировка прокрутки фона + возврат прежнего значения при закрытии.
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const body = document.body;
    const prevOverflow = body.style.overflow;
    body.style.overflow = 'hidden';
    return () => {
      body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Автофокус в поле и возврат фокуса туда, откуда открыли поиск.
  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null;
    try {
      inputRef.current?.focus();
    } catch {
      /* старый WebView */
    }
    return () => {
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      try {
        prev?.focus?.();
      } catch {
        /* ignore */
      }
    };
  }, [open]);

  // Пока оверлей открыт, результаты должны обновляться, если данные профиля
  // изменились в другой вкладке (storage) или после возврата фокуса/вкладки.
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const refresh = () => setDataVersion((v) => v + 1);
    const onVisibility = () => {
      try {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      } catch {
        /* ignore */
      }
      refresh();
    };
    try {
      window.addEventListener('storage', refresh);
      window.addEventListener('focus', refresh);
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    } catch {
      /* non-DOM окружение */
    }
    return () => {
      try {
        window.removeEventListener('storage', refresh);
        window.removeEventListener('focus', refresh);
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      } catch {
        /* ignore */
      }
    };
  }, [open]);

  // Отложенный поиск по локальным данным с защитой от устаревшего ответа.
  useEffect(() => {
    if (!open) return;
    if (queryKey.length < PROFILE_SEARCH_MIN_QUERY) {
      setResult(null);
      setLoading(false);
      setActiveIndex(-1);
      return;
    }
    let alive = true;
    const req = (reqRef.current += 1);
    const version = dataVersion;
    setResult(null);
    setLoading(true);
    void searchProfile(normalizedQuery, undefined, locale)
      .then((res) => {
        if (!alive || req !== reqRef.current) return;
        setResult({ version, output: res });
        setLoading(false);
        setActiveIndex(res.groups.some((g) => g.items.length > 0) ? 0 : -1);
      })
      .catch(() => {
        if (!alive || req !== reqRef.current) return;
        setResult({ version, output: { query: queryKey, total: 0, groups: [] } });
        setLoading(false);
        setActiveIndex(-1);
      });
    return () => {
      alive = false;
    };
  }, [open, normalizedQuery, queryKey, dataVersion, locale]);

  // Держим активную строку в пределах выдачи.
  useEffect(() => {
    if (flat.length === 0) {
      if (activeIndex !== -1) setActiveIndex(-1);
    } else if (activeIndex < 0 || activeIndex >= flat.length) {
      setActiveIndex(0);
    }
  }, [flat, activeIndex]);

  // Прокрутка к активной строке при навигации с клавиатуры.
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const root = dialogRef.current;
    if (!root) return;
    const el = root.querySelector(`[data-search-index="${activeIndex}"]`) as HTMLElement | null;
    try {
      el?.scrollIntoView?.({ block: 'nearest' });
    } catch {
      /* jsdom/старый WebView */
    }
  }, [activeIndex, open]);

  // Escape закрывает, даже если фокус вне диалога (например, после клика по фону).
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, close]);

  const openResult = useCallback(
    (item: ProfileSearchResult) => {
      close();
      if (item.target.kind === 'screen') {
        onNavigate?.(item.target.screen);
      } else if (item.target.kind === 'note') {
        // Динамический subtab: App маршрутизирует `note:<id>` в «Заметки»,
        // NotesScreen разбирает id и открывает нужную заметку.
        onNavigate?.(`note:${encodeURIComponent(item.target.id)}`);
      } else if (item.target.kind === 'task') {
        // `task:<YYYY-MM-DD>:<encodeURIComponent(taskId)>` → «Календарь».
        onNavigate?.(`task:${item.target.date}:${encodeURIComponent(item.target.id)}`);
      } else if (item.target.kind === 'diary') {
        onOpenDiary?.(item.target.view);
      } else if (item.target.kind === 'reports-archive') {
        onOpenReportsArchive?.();
      }
    },
    [close, onNavigate, onOpenDiary, onOpenReportsArchive],
  );

  const trapFocus = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const root = dialogRef.current;
    if (!root) return;
    const focusables = Array.from(
      root.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (focusables.length === 0) return;
    const active = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const idx = active ? focusables.indexOf(active) : -1;
    if (e.shiftKey) {
      if (idx <= 0) {
        e.preventDefault();
        focusables[focusables.length - 1].focus();
      }
    } else if (idx === -1 || idx === focusables.length - 1) {
      e.preventDefault();
      focusables[0].focus();
    }
  };

  const onDialogKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (flat.length === 0) return;
      e.preventDefault();
      setActiveIndex((cur) => {
        if (cur < 0) return e.key === 'ArrowDown' ? 0 : flat.length - 1;
        return e.key === 'ArrowDown' ? (cur + 1) % flat.length : (cur - 1 + flat.length) % flat.length;
      });
      return;
    }
    if (e.key === 'Enter') {
      const target = e.target as HTMLElement | null;
      if (target === inputRef.current && flat.length > 0) {
        const idx = activeIndex >= 0 && activeIndex < flat.length ? activeIndex : 0;
        e.preventDefault();
        openResult(flat[idx]);
      }
      return;
    }
    if (e.key === 'Tab') {
      trapFocus(e);
    }
  };

  if (!open || typeof document === 'undefined' || !document.body) return null;

  let body: React.ReactNode = null;
  if (normalizedQuery.length === 0) {
    body = (
      <div data-search-hint="empty" style={HINT_BOX}>
        <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', marginBottom: 4 }}>
          {pick(locale, 'Поиск по профилю', 'Profile search')}
        </div>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', lineHeight: 1.5 }}>
          {pick(
            locale,
            `Заметки, задачи, дневники, атлеты и архив отчётов. Введите минимум ${PROFILE_SEARCH_MIN_QUERY} символа.`,
            `Notes, tasks, diaries, athletes and report archive. Enter at least ${PROFILE_SEARCH_MIN_QUERY} characters.`,
          )}
        </div>
      </div>
    );
  } else if (normalizedQuery.length < PROFILE_SEARCH_MIN_QUERY) {
    const remaining = PROFILE_SEARCH_MIN_QUERY - normalizedQuery.length;
    body = (
      <div data-search-hint="min" style={HINT_BOX}>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)', lineHeight: 1.5 }}>
          {pick(
            locale,
            `Введите ещё хотя бы ${remaining} символ, чтобы начать поиск.`,
            `Enter at least ${remaining} more character${remaining === 1 ? '' : 's'} to start searching.`,
          )}
        </div>
      </div>
    );
  } else if (loading || !freshOutput) {
    body = (
      <div data-search-state="loading" role="status" style={HINT_BOX}>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)' }}>{pick(locale, 'Поиск…', 'Searching…')}</div>
      </div>
    );
  } else if (freshOutput.total === 0) {
    body = (
      <div data-search-empty="1" style={HINT_BOX}>
        <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', marginBottom: 4 }}>
          {pick(locale, 'Ничего не найдено', 'Nothing found')}
        </div>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', lineHeight: 1.5 }}>
          {pick(
            locale,
            `По запросу «${normalizedQuery}» совпадений нет. Проверьте раскладку или измените запрос.`,
            `No matches for “${normalizedQuery}”. Check your keyboard layout or change the query.`,
          )}
        </div>
      </div>
    );
  } else {
    body = (
      <>
        <div
          role="status"
          aria-live="polite"
          data-search-count="1"
          style={{ padding: '4px 6px 2px', fontSize: 10.5, fontWeight: 700, color: 'rgba(255,255,255,0.55)' }}
        >
          {pick(locale, 'Найдено:', 'Found:')} {freshOutput.total}
        </div>
        <div id="pf-search-results" role="listbox" aria-label={pick(locale, 'Результаты поиска', 'Search results')}>
          {freshOutput.groups.map((group) => (
            <div
              key={group.id}
              data-search-group={group.id}
              role="group"
              aria-label={group.label}
              style={{ marginTop: 6 }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 6px 4px',
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: '0.8px',
                  textTransform: 'uppercase',
                  color: colors.textSubtle,
                }}
              >
                <span>{group.label}</span>
                <span data-search-group-count={group.id} style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {group.total > group.items.length
                    ? pick(locale, `${group.items.length} из ${group.total}`, `${group.items.length} of ${group.total}`)
                    : group.total}
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {group.items.map((item) => {
                  const idx = itemIndex.get(item.id) ?? -1;
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      id={`pf-search-option-${idx}`}
                      role="option"
                      aria-selected={active}
                      data-search-result={item.group}
                      data-search-index={idx}
                      data-search-id={item.id}
                      onClick={() => openResult(item)}
                      onMouseEnter={() => {
                        if (idx >= 0) setActiveIndex(idx);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        width: '100%',
                        minHeight: 44,
                        padding: '8px 10px',
                        textAlign: 'left',
                        cursor: 'pointer',
                        borderRadius: 12,
                        border: active ? `1px solid ${colors.primary}` : '1px solid rgba(255,255,255,0.07)',
                        background: active ? withAlpha(colors.primary, '1f') : 'rgba(255,255,255,0.035)',
                        color: '#fff',
                        boxSizing: 'border-box',
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 10,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          color: item.color,
                          background: withAlpha(item.color, '1f'),
                          border: `1px solid ${withAlpha(item.color, '44')}`,
                        }}
                      >
                        <NativeIcon name={item.icon} size={15} />
                      </span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span
                          style={{
                            display: 'block',
                            fontSize: 13,
                            fontWeight: 800,
                            lineHeight: 1.2,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.title}
                        </span>
                        {item.subtitle && (
                          <span
                            style={{
                              display: 'block',
                              fontSize: 11,
                              color: 'rgba(255,255,255,0.58)',
                              lineHeight: 1.3,
                              marginTop: 2,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {item.subtitle}
                          </span>
                        )}
                      </span>
                      {item.badge && (
                        <span
                          style={{
                            flexShrink: 0,
                            fontSize: 10,
                            fontWeight: 800,
                            padding: '3px 7px',
                            borderRadius: 999,
                            background: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.1)',
                            color: 'rgba(255,255,255,0.75)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.badge}
                        </span>
                      )}
                      <span
                        aria-hidden="true"
                        style={{ flexShrink: 0, fontSize: 12, fontWeight: 800, color: 'rgba(255,255,255,0.38)' }}
                      >
                        →
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </>
    );
  }

  return createPortal(
    <div
      className="pf-search-overlay"
      data-profile-search-overlay="1"
      style={{
        position: 'fixed',
        inset: 0,
        // Выше дока (100), CoachCornerButton (1180) и FAB (1200).
        zIndex: 2400,
        background: 'rgba(0,0,0,0.72)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding:
          'calc(max(var(--app-safe-top, 0px), env(safe-area-inset-top, 0px), var(--tg-safe-top, 0px)) + 10px) 12px calc(max(env(safe-area-inset-bottom, 0px), var(--tg-safe-bottom, 0px), 8px) + 10px)',
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={pick(locale, 'Поиск по профилю', 'Profile search')}
        data-profile-search-dialog="1"
        onKeyDown={onDialogKeyDown}
        style={{
          width: '100%',
          maxWidth: 560,
          maxHeight: '100%',
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          background: 'rgba(18,18,22,0.98)',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 20,
          boxShadow: '0 24px 64px rgba(0,0,0,0.6)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 10px',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            flexShrink: 0,
          }}
        >
          <span
            aria-hidden="true"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 36,
              height: 36,
              borderRadius: 12,
              flexShrink: 0,
              color: colors.primary,
              background: withAlpha(colors.primary, '1f'),
              border: `1px solid ${withAlpha(colors.primary, '47')}`,
            }}
          >
            <NativeIcon name="search" size={18} />
          </span>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={pick(
              locale,
              'Заметки, задачи, дневники, атлеты, отчёты…',
              'Notes, tasks, diaries, athletes, reports…',
            )}
            aria-label={pick(
              locale,
              'Поиск по заметкам, задачам, дневникам, атлетам и отчётам',
              'Search notes, tasks, diaries, athletes and reports',
            )}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={flat.length > 0}
            aria-controls="pf-search-results"
            aria-activedescendant={activeIndex >= 0 && flat.length > 0 ? `pf-search-option-${activeIndex}` : undefined}
            autoComplete="off"
            enterKeyHint="search"
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 44,
              padding: '10px 4px',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: '#fff',
              fontSize: 16,
              fontWeight: 600,
              fontFamily: 'inherit',
            }}
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                try {
                  inputRef.current?.focus();
                } catch {
                  /* ignore */
                }
              }}
              aria-label={pick(locale, 'Очистить поиск', 'Clear search')}
              title={pick(locale, 'Очистить', 'Clear')}
              style={{
                minHeight: 44,
                minWidth: 44,
                padding: 0,
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.12)',
                background: 'rgba(255,255,255,0.05)',
                color: 'rgba(255,255,255,0.75)',
                fontSize: 16,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              ×
            </button>
          )}
          <button
            type="button"
            onClick={close}
            aria-label={pick(locale, 'Закрыть поиск', 'Close search')}
            title={pick(locale, 'Закрыть', 'Close')}
            className="pf-search-close"
            style={{
              minHeight: 44,
              minWidth: 44,
              padding: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.12)',
              background: 'rgba(255,255,255,0.05)',
              color: '#fff',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <NativeIcon name="x" size={18} />
          </button>
        </div>
        <div
          data-profile-search-body="1"
          style={{
            flex: '1 1 auto',
            minHeight: 0,
            overflowY: 'auto',
            padding: '6px 8px 10px',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {body}
        </div>
      </div>
    </div>,
    document.body,
  );
};
