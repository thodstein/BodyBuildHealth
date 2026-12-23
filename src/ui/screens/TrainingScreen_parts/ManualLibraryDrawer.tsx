import React, { useMemo, useState } from 'react';
import type { FullProgram } from '../../../engines/complete-program-library.engine';
import { buildManualLibraryPrograms, getStrengthLmsCycles } from './manual-library-sources';
import { useOriginalPrograms } from './useOriginalPrograms';
import { GROUP_RU } from './program-types';
import { DAY_TEMPLATES } from './ProgramEditorComponents';
import { ruCount, RU_CYCLES } from '../../../engines/ru-plural';

type TabKey = 'bb' | 'pl' | 'templates' | 'fav';

const TAB_LABELS: Record<TabKey, { label: string; icon: string }> = {
  bb: { label: 'ББ Библиотека', icon: '💪' },
  pl: { label: 'ПЛ Циклы', icon: '🏋️' },
  templates: { label: 'Шаблоны дней', icon: '🗂' },
  fav: { label: '⭐ Избранное', icon: '⭐' },
};

export const ManualLibraryDrawer: React.FC<{
  onSelectBB: (p: FullProgram) => void;
  onSelectPL: (cycleId: string) => void;
  onAddTemplate: (tmplIdx: number) => void;
  favIds?: string[];
}> = ({ onSelectBB, onSelectPL, onAddTemplate, favIds = [] }) => {
  const [tab, setTab] = useState<TabKey>('bb');
  const [search, setSearch] = useState('');
  const originalPrograms = useOriginalPrograms();

  const allBB = useMemo(() => buildManualLibraryPrograms(originalPrograms), [originalPrograms]);
  const strengthCycles = useMemo(() => getStrengthLmsCycles(), []);

  const filteredBB = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return allBB;
    return allBB.filter((p) => `${p.name} ${p.author} ${p.goal} ${p.type}`.toLowerCase().includes(s));
  }, [allBB, search]);

  const filteredPL = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return strengthCycles;
    return strengthCycles.filter((c) => `${c.meta.title} ${c.meta.id} ${c.meta.period}`.toLowerCase().includes(s));
  }, [search, strengthCycles]);

  const templates = DAY_TEMPLATES;

  const favList = useMemo(() => {
    const s = search.trim().toLowerCase();
    const favSet = new Set(favIds);
    const bbFav = allBB.filter((p) => favSet.has(p.id) && (!s || `${p.name} ${p.goal}`.toLowerCase().includes(s)));
    const plFav = strengthCycles.filter((c) => favSet.has(c.meta.id) && (!s || c.meta.title.toLowerCase().includes(s)));
    return { bbFav, plFav };
  }, [allBB, favIds, search, strengthCycles]);

  return (
    <div className="train-manlibdrawer lib-drawer" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Tabs */}
      <div
        className="lib-seg"
        style={{
          display: 'flex',
          gap: 4,
          overflowX: 'auto',
          paddingBottom: 4,
          borderBottom: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        {(Object.keys(TAB_LABELS) as TabKey[]).map((k) => {
          const active = tab === k;
          return (
            <button
              key={k}
              onClick={() => setTab(k)}
              style={{
                flex: '0 0 auto',
                padding: '6px 12px',
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                background: active ? 'rgba(0,230,138,0.14)' : 'rgba(255,255,255,0.04)',
                border: active ? '1px solid rgba(0,230,138,0.35)' : '1px solid rgba(255,255,255,0.06)',
                color: active ? '#00e68a' : 'rgba(255,255,255,0.65)',
              }}
            >
              {TAB_LABELS[k].icon} {TAB_LABELS[k].label}
            </button>
          );
        })}
      </div>
      <input
        className="lib-search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="🔍 Поиск: название, автор, цель..."
        style={{
          width: '100%',
          padding: '8px 10px',
          borderRadius: 8,
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          background: 'rgba(0,0,0,0.25)',
          color: 'var(--text, #f8fafc)',
          fontSize: 11,
        }}
      />
      <div
        className="lib-list"
        style={{
          maxHeight: '50vh',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          paddingRight: 4,
        }}
      >
        {tab === 'bb' && (
          <>
            <div style={{ fontSize: 10, color: 'var(--text-faint, rgba(248,250,252,0.48))' }}>
              Найдено {filteredBB.length} из {allBB.length} программ
            </div>
            {filteredBB.slice(0, 50).map((p) => (
              <button
                key={p.id}
                className="lib-row"
                onClick={() => onSelectBB(p)}
                style={{
                  textAlign: 'left',
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: 'var(--text, #f8fafc)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
                  {p.name}{' '}
                  <span style={{ fontWeight: 400, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
                    · {p.durationWeeks}н · {p.daysPerWeek}д · {p.level}
                  </span>
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))', marginTop: 2 }}>
                  {p.type} · 🎯 {p.goal} · {p.author}
                </div>
              </button>
            ))}
            {filteredBB.length === 0 && (
              <div style={{ fontSize: 11, color: 'var(--text-faint, rgba(248,250,252,0.48))', textAlign: 'center', padding: 12 }}>
                Ничего не найдено
              </div>
            )}
          </>
        )}
        {tab === 'pl' && (
          <>
            <div style={{ fontSize: 10, color: 'var(--text-faint, rgba(248,250,252,0.48))' }}>
              Найдено {ruCount(filteredPL.length, RU_CYCLES)}
            </div>
            {filteredPL.map((c) => (
              <button
                key={c.meta.id}
                className="lib-row"
                onClick={() => onSelectPL(c.meta.id)}
                style={{
                  textAlign: 'left',
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(167,139,250,0.08)',
                  border: '1px solid rgba(167,139,250,0.15)',
                  color: 'var(--text, #f8fafc)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
                  {c.meta.title}{' '}
                  <span style={{ fontWeight: 400, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
                    · {c.meta.weeks}н · {c.meta.sessionsPerWeek}×
                  </span>
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
                  {c.meta.period} · {c.meta.level} · {c.meta.direction}
                </div>
              </button>
            ))}
          </>
        )}
        {tab === 'templates' && (
          <>
            <div style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
              10 шаблонов — 1 клик добавит день с упражнениями
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px,1fr))', gap: 6 }}>
              {templates.map((t, idx) => (
                <button
                  key={t.label}
                  onClick={() => onAddTemplate(idx)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    color: 'var(--text, #f8fafc)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                  }}
                >
                  <span style={{ fontSize: 14 }}>{t.icon}</span>
                  <span style={{ fontSize: 11, fontWeight: 700 }}>{t.label}</span>
                  <span style={{ fontSize: 10, color: 'var(--text-faint, rgba(248,250,252,0.48))' }}>{t.focus}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {tab === 'fav' && (
          <>
            {favList.bbFav.length === 0 && favList.plFav.length === 0 ? (
              <div style={{ fontSize: 11, color: 'var(--text-faint, rgba(248,250,252,0.48))', textAlign: 'center', padding: 12 }}>
                Нет избранного — нажмите ⭐ в списках программ/циклов
              </div>
            ) : (
              <>
                {favList.bbFav.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => onSelectBB(p)}
                    style={{
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'rgba(245,158,11,0.08)',
                      border: '1px solid rgba(245,158,11,0.18)',
                      color: 'var(--text, #f8fafc)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--warning, #f59e0b)' }}>⭐ {p.name}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
                      {p.durationWeeks}н · {p.daysPerWeek}д · {p.level}
                    </div>
                  </button>
                ))}
                {favList.plFav.map((c) => (
                  <button
                    key={c.meta.id}
                    onClick={() => onSelectPL(c.meta.id)}
                    style={{
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'rgba(245,158,11,0.08)',
                      border: '1px solid rgba(245,158,11,0.18)',
                      color: 'var(--text, #f8fafc)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--warning, #f59e0b)' }}>⭐ {c.meta.title}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
                      {c.meta.weeks}н · {c.meta.sessionsPerWeek}×
                    </div>
                  </button>
                ))}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};
export default ManualLibraryDrawer;
