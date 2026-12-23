/**
 * BbProgramLibraryPicker.tsx — расширенный пикер готовых программ для ББ-авто конструктора.
 *
 * В отличие от обычного PopupSelect — поддерживает:
 *  - фильтр-чипсы по категории (Все / 🚺 Женские / 💪 Масса / ✂️ Сушка / ⚡ Памп / 🎯 Сила+масса)
 *  - живой поиск по названию/автору/описанию
 *  - раскрываемое описание программы
 *  - группировку по источнику (Библиотека / Авторские / ПРОФ-циклы)
 *
 * Сам компонент берёт готовый список программ (агрегат FULL+WOMENS+CUSTOM+bbCycle)
 * из BbAutoConstructor и не зависит от того, как именно они получены.
 */
import React, { useEffect, useMemo, useState } from 'react';
import ReactDOM from 'react-dom';
import { cardBtnStyle } from '../SRCBBScreen_parts/TrainingPopups';
import type { FullProgram } from '../../../engines/complete-program-library.engine';
import { ruCount, RU_PROGRAMS } from '../../../engines/ru-plural';

const ACCENT = 'var(--accent, #00e68a)';
const LIB_LEVEL_RU: Record<string, string> = {
  beginner: 'новичок',
  intermediate: 'средний',
  advanced: 'опытный',
  enhanced: 'на курсе',
};
const LIB_GOAL_RU: Record<string, string> = {
  hypertrophy: 'гипертрофия',
  strength: 'сила',
  bodybuilding: 'бодибилдинг',
  peaking: 'пикинг',
  powerlifting: 'пауэрлифтинг',
  strength_mass: 'сила+масса',
  mass: 'масса',
  cut: 'сушка',
  recomp: 'рекомпозиция',
  athletic: 'атлетизм',
  rehab: 'реабилитация',
};
const LIB_DIR_RU: Record<string, string> = {
  bodybuilding: 'Бодибилдинг',
  strength: 'Сила',
  both: 'Сила + ББ',
  powerbuilding: 'Пауэрбилдинг',
};

const PortalOverlay: React.FC<{ onClose: () => void; children: React.ReactNode }> = ({ onClose, children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (typeof document === 'undefined') return null;
  return ReactDOM.createPortal(
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 280,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(6,8,12,0.82)',
      }}
    >
      {children}
    </div>,
    document.body,
  );
};

// P2.14: унификация — канонические значения goal + daysPerWeek + level
type FilterKey =
  | 'all'
  | 'women'
  | 'mass'
  | 'cut'
  | 'pump'
  | 'strength_mass'
  | 'rehab'
  | 'beginner'
  | 'intermediate'
  | 'advanced'
  | '3d'
  | '4d'
  | '5d'
  | '6d';

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'Все' },
  { key: 'women', label: '🚺 Женские' },
  { key: 'mass', label: '💪 Масса' },
  { key: 'cut', label: '✂️ Сушка' },
  { key: 'pump', label: '🔥 Пампинг' },
  { key: 'strength_mass', label: '🎯 Сила+Масса' },
  { key: 'rehab', label: '⚕️ Реабилитация' },
  { key: 'beginner', label: '🌱 Новичок' },
  { key: 'intermediate', label: '📈 Средний' },
  { key: 'advanced', label: '🏆 Продвинутый' },
  { key: '3d', label: '📅 3 дн' },
  { key: '4d', label: '📅 4 дн' },
  { key: '5d', label: '📅 5 дн' },
  { key: '6d', label: '📅 6 дн' },
];

/** Источник программы — для визуальной пометки в списке. */
function sourceTag(p: FullProgram): { text: string; color: string } | null {
  const id = p.id || '';
  if (id.startsWith('women_')) return { text: '🚺 Ж', color: 'var(--accent-pink, #ec4899)' };
  if (id.startsWith('bb_cycle_') || id.startsWith('cycle-bb')) return { text: '🏋', color: 'var(--accent-purple, #a78bfa)' };
  // Всё, что не в полном библиотечном наборе — считаем «авторским/addon»
  // (FULL_PROGRAM_LIBRARY come from complete-program-library.engine без id-префиксов)
  return null;
}

function matchFilter(p: FullProgram, key: FilterKey): boolean {
  if (key === 'all') return true;
  if (key === 'women') return p.id.startsWith('women_') || /женск|жен/i.test(p.name);
  // P2.14: унифицированный goal — теперь ищем по goal в любом регистре
  if (key === 'mass')
    return /mass|hypertrophy|bodybuilding|масс|гиперт/i.test((p.goal || '') + (p.type || '') + p.name);
  if (key === 'cut') return /peaking|cut|рельеф|сушк/i.test((p.goal || '') + (p.type || '') + p.name);
  if (key === 'pump') return /pump|памп|hypertrophy/i.test((p.goal || '') + (p.type || '') + p.name);
  if (key === 'strength_mass')
    return (
      /strength_mass|сила \+ масса|powerbuild/i.test((p.goal || '') + (p.type || '') + p.name) || p.direction === 'both'
    );
  if (key === 'rehab') return p.goal === 'rehab' || /реабил/i.test((p.type || '') + p.name);
  // P2.14: фильтры по уровню
  if (key === 'beginner') return p.level === 'beginner';
  if (key === 'intermediate') return p.level === 'intermediate';
  if (key === 'advanced') return (p.level as string) === 'advanced' || (p.level as string) === 'enhanced';
  // P2.14: фильтры по дням в неделю
  if (key === '3d') return p.daysPerWeek === 3;
  if (key === '4d') return p.daysPerWeek === 4;
  if (key === '5d') return p.daysPerWeek === 5;
  if (key === '6d') return p.daysPerWeek === 6;
  return true;
}

export const BbProgramLibraryPicker: React.FC<{
  value: string | null;
  label: string;
  programs: FullProgram[];
  onSelect: (program: FullProgram) => void;
  disabledIds?: string[];
}> = ({ value, label, programs, onSelect, disabledIds }) => {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('he_bb_lib_favs_v1') : null;
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const toggleFavorite = (id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem('he_bb_lib_favs_v1', JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const trapTab = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return;
    const nodes = Array.from(
      e.currentTarget.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const deduped = useMemo(() => {
    const seen = new Set<string>();
    const out: FullProgram[] = [];
    for (const p of programs) {
      if (!p || !p.id || seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(p);
    }
    // Избранные — первыми, остальные в исходном порядке библиотеки.
    return [...out].sort((a, b) => Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)));
  }, [programs, favorites]);

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return deduped.filter((p) => {
      if (favOnly && !favorites.includes(p.id)) return false;
      if (!matchFilter(p, filter)) return false;
      if (s) {
        const hay =
          `${p.name} ${p.author} ${p.type} ${p.description || ''} ${p.goal} ${p.direction || ''}`.toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [deduped, filter, search, favOnly, favorites]);

  const sel = deduped.find((p) => p.id === value);
  const disabled = useMemo(() => new Set(disabledIds || []), [disabledIds]);

  return (
    <div className="train-bblib lib-picker">
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{ ...cardBtnStyle(!!value), width: '100%', minHeight: 44 }}
      >
        <div style={{ fontSize: 11, color: 'var(--text, #fff)', fontWeight: 600, marginBottom: 2 }}>{label}</div>
        <div style={{ fontSize: 12, color: value ? ACCENT : 'var(--text, #fff)' }}>
          {sel
            ? `${sel.name} · ${sel.durationWeeks} нед · ${sel.daysPerWeek}×/нед · ${LIB_LEVEL_RU[sel.level] || sel.level}`
            : 'Выбрать программу...'}
        </div>
        {value && (
          <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginTop: 2 }}>
            Всего в библиотеке: {ruCount(deduped.length, RU_PROGRAMS)}
          </div>
        )}
      </button>
      {open && (
        <PortalOverlay onClose={() => setOpen(false)}>
          <div className="lib-picker" style={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
            <div
              className="lib-sheet"
              role="dialog"
              aria-modal="true"
              aria-label={label}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={trapTab}
              style={{
                width: '92%',
                maxWidth: 460,
                maxHeight: '80vh',
                borderRadius: 16,
                background: 'var(--surface, #18181b)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                overflow: 'hidden',
              }}
            >
              <div style={{ height: 3, background: 'var(--accent, #00e68a)' }} />
              <div
                className="lib-sheetbody"
                style={{
                  padding: '12px 14px',
                  paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
                  maxHeight: 'calc(80vh - 3px)',
                  overflowY: 'auto',
                }}
              >
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}
                >
                  <div style={{ fontSize: 14, fontWeight: 700, color: ACCENT }}>{label}</div>
                  <button
                    type="button"
                    aria-label="Закрыть"
                    className="lib-sheet-close"
                    onClick={() => setOpen(false)}
                    style={{
                      padding: '4px 8px',
                      borderRadius: 8,
                      border: 'none',
                      background: 'var(--surface-2, #181d26)',
                      color: 'var(--text, #fff)',
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: 'pointer',
                      minHeight: 44,
                      minWidth: 44,
                    }}
                  >
                    ✕
                  </button>
                </div>
                <div className="lib-count" style={{ fontSize: 10, color: 'var(--text, #fff)', marginBottom: 8 }}>
                  Библиотека: {ruCount(deduped.length, RU_PROGRAMS)} · фильтр: {filtered.length}
                </div>
                <input
                  className="lib-search"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="🔍 Поиск: название, автор, цель..."
                  autoFocus
                  style={{
                    width: '100%',
                    minHeight: 48,
                    padding: '10px 12px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'var(--surface-2, #181d26)',
                    color: 'var(--text, #f8fafc)',
                    fontSize: 16,
                    boxSizing: 'border-box',
                    marginBottom: 10,
                  }}
                />
                <div className="lib-chips" style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }}>
                  <button
                    type="button"
                    data-bb="lib-fav-filter"
                    aria-pressed={favOnly}
                    onClick={() => setFavOnly((v) => !v)}
                    style={{
                      padding: '6px 10px',
                      minHeight: 44,
                      borderRadius: 999,
                      cursor: 'pointer',
                      fontSize: 10,
                      fontWeight: 700,
                      background: favOnly ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--surface-2, #181d26)',
                      border: favOnly ? '1px solid var(--warn-soft, rgba(255,165,2,0.14))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      color: favOnly ? 'var(--warning, #f59e0b)' : 'var(--text, #fff)',
                    }}
                  >
                    ★ Избранное
                  </button>
                  {FILTERS.map((f) => {
                    const active = filter === f.key;
                    return (
                      <button
                        type="button"
                        key={f.key}
                        onClick={() => setFilter(f.key)}
                        style={{
                          padding: '6px 10px',
                          minHeight: 44,
                          borderRadius: 999,
                          cursor: 'pointer',
                          fontSize: 10,
                          fontWeight: 700,
                          background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                          border: active ? '1px solid var(--accent-soft, rgba(0,230,138,0.14))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          color: active ? ACCENT : 'var(--text, #fff)',
                        }}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
                <div className="lib-list" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {filtered.length === 0 && (
                    <div
                      style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text, #fff)', fontSize: 11 }}
                    >
                      Ничего не найдено. Сбросьте фильтр или измените запрос.
                    </div>
                  )}
                  {filtered.map((p) => {
                    const isSel = p.id === value;
                    const isDisabled = disabled.has(p.id);
                    const isFav = favorites.includes(p.id);
                    const srcTag = sourceTag(p);
                    return (
                      <div key={p.id} style={{ display: 'flex', alignItems: 'stretch', gap: 4 }}>
                        <button
                          type="button"
                          className="lib-opt"
                          data-bb="lib-option"
                          data-sel={isSel ? 'true' : 'false'}
                          disabled={isDisabled}
                          onClick={() => {
                            if (isDisabled) return;
                            onSelect(p);
                            setOpen(false);
                          }}
                          style={{
                            display: 'block',
                            flex: 1,
                            minWidth: 0,
                            minHeight: 44,
                            padding: '9px 11px',
                            borderRadius: 10,
                            cursor: isDisabled ? 'not-allowed' : 'pointer',
                            opacity: isDisabled ? 0.55 : 1,
                            textAlign: 'left',
                            fontSize: 11,
                            fontWeight: isSel ? 700 : 500,
                            background: isSel ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                            border: isSel ? '1px solid var(--accent-soft, rgba(0,230,138,0.14))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            color: isSel ? ACCENT : 'var(--text, #fff)',
                          }}
                        >
                          <div
                            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}
                          >
                            <span style={{ flex: 1 }}>
                              {srcTag && <span style={{ color: srcTag.color, marginRight: 4 }}>{srcTag.text}</span>}
                              {p.name}
                              {isSel && <span style={{ fontSize: 10, marginLeft: 4 }}>✓</span>}
                            </span>
                            <span style={{ fontSize: 11, color: 'var(--text, #fff)', whiteSpace: 'nowrap' }}>
                              {p.durationWeeks} нед · {p.daysPerWeek}× · {LIB_LEVEL_RU[p.level] || p.level}
                            </span>
                          </div>
                          <div
                            style={{ display: 'flex', gap: 6, marginTop: 3, fontSize: 11, color: 'var(--text, #fff)' }}
                          >
                            {p.type && <span>📋 {p.type}</span>}
                            {p.goal && <span>🎯 {LIB_GOAL_RU[p.goal] || p.goal}</span>}
                            {p.direction && <span>🗺️ {LIB_DIR_RU[p.direction] || p.direction}</span>}
                          </div>
                          {p.author && (
                            <div
                              style={{ fontSize: 11, color: 'var(--text-dim, rgba(255,255,255,0.72))', marginTop: 2 }}
                            >
                              Автор: {p.author}
                            </div>
                          )}
                          {p.description && (
                            <div style={{ fontSize: 11, color: 'var(--text, #fff)', marginTop: 3, lineHeight: 1.4 }}>
                              {p.description}
                            </div>
                          )}
                          {isDisabled && (
                            <div style={{ fontSize: 11, color: 'rgba(255,107,107,0.7)', marginTop: 3 }}>
                              Недоступно для текущей конфигурации
                            </div>
                          )}
                        </button>
                        <button
                          type="button"
                          data-bb="lib-fav"
                          aria-label={isFav ? `Убрать из избранного: ${p.name}` : `В избранное: ${p.name}`}
                          aria-pressed={isFav}
                          onClick={() => toggleFavorite(p.id)}
                          style={{
                            minHeight: 44,
                            minWidth: 44,
                            borderRadius: 10,
                            cursor: 'pointer',
                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            background: isFav ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--surface-2, #181d26)',
                            color: isFav ? 'var(--warning, #f59e0b)' : 'var(--text-dim, rgba(255,255,255,0.65))',
                            fontSize: 16,
                            fontWeight: 700,
                          }}
                        >
                          {isFav ? '★' : '☆'}
                        </button>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  style={{
                    width: '100%',
                    marginTop: 12,
                    padding: '10px',
                    borderRadius: 8,
                    minHeight: 44,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'transparent',
                    color: 'var(--text, #fff)',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Закрыть
                </button>
              </div>
            </div>
          </div>
        </PortalOverlay>
      )}
    </div>
  );
};

export default BbProgramLibraryPicker;
