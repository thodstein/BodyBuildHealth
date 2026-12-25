/**
 * cb-exercise-library.tsx — просмотр библиотеки упражнений единоборств
 * (86 карточек из combat-exercise-library.ts): поиск, фильтр по группе,
 * карточка с «зачем / как / мышцы / риски / альтернативы / доказательность».
 * UI-only: не входит в CombatInput и не меняет план.
 */
import React from 'react';
import {
  getCombatExerciseInfo,
  listCombatExerciseLibraryIds,
  type CombatExerciseLibraryEntry,
} from '../../../engines/combat/combat-exercise-library';
import { COMBAT_GROUP_RU, COMBAT_PATTERN_RU } from '../../../engines/combat/combat-knowledge';
import {
  ACCENT,
  ACCENT_SOFT,
  BTN_GHOST,
  BTN_SMALL,
  CARD,
  CARD_ACCENT,
  HINT_SM,
  INPUT,
  TEXT_1,
  TEXT_3,
} from './CombatUI';

const ALL_ENTRIES: CombatExerciseLibraryEntry[] = listCombatExerciseLibraryIds().map((id) => getCombatExerciseInfo(id));
const NAME_BY_ID: Record<string, string> = Object.fromEntries(ALL_ENTRIES.map((e) => [e.id, e.name]));
const GROUP_ORDER = ['chest', 'back', 'shoulders', 'legs', 'core', 'neck', 'grip'];

function norm(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim();
}

function nameOf(id: string): string {
  return NAME_BY_ID[id] || getCombatExerciseInfo(id).name || id;
}

export const CbExerciseLibrary: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [query, setQuery] = React.useState('');
  const [group, setGroup] = React.useState<string>('all');
  const [expanded, setExpanded] = React.useState<string | null>(null);

  const groupOptions = React.useMemo(() => {
    const counts: Record<string, number> = {};
    for (const e of ALL_ENTRIES) counts[e.group] = (counts[e.group] || 0) + 1;
    const keys = GROUP_ORDER.filter((g) => counts[g]).concat(
      Object.keys(counts).filter((g) => !GROUP_ORDER.includes(g)),
    );
    return keys.map((g) => ({ id: g, label: COMBAT_GROUP_RU[g] || g, count: counts[g] || 0 }));
  }, []);

  const filtered = React.useMemo(() => {
    const q = norm(query);
    return ALL_ENTRIES.filter((e) => {
      if (group !== 'all' && e.group !== group) return false;
      if (!q) return true;
      const hay = norm(
        [
          e.name,
          e.id,
          COMBAT_GROUP_RU[e.group] || e.group,
          COMBAT_PATTERN_RU[e.pattern] || e.pattern,
          e.why,
          e.how,
          ...(e.muscles || []),
        ].join(' '),
      );
      return hay.includes(q);
    });
  }, [group, query]);

  return (
    <div
      className="cb-ex-library"
      data-cb="exercise-library"
      style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}
    >
      <div style={{ ...CARD_ACCENT, padding: 12, gap: 8 }}>
        <div
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 15, fontWeight: 900, color: TEXT_1 }}>
              🏋 Упражнения единоборств · {ALL_ENTRIES.length}
            </span>
            <span style={HINT_SM}>Биомеханика, техника, мышцы, риски, альтернативы и доказательная база — офлайн.</span>
          </div>
          <button
            type="button"
            data-cb="exercise-back"
            onClick={onBack}
            style={{ ...BTN_GHOST, minHeight: 44, padding: '10px 12px', fontSize: 12 }}
          >
            ← К планировщику
          </button>
        </div>
        <input
          type="search"
          inputMode="search"
          aria-label="Поиск по упражнениям"
          placeholder="Поиск: жим, шея, хват, ротация…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-cb="exercise-search"
          style={{ ...INPUT, minHeight: 44 }}
        />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Группа упражнений">
          <button
            type="button"
            data-cb="exercise-filter"
            data-group="all"
            aria-pressed={group === 'all'}
            onClick={() => setGroup('all')}
            style={{
              ...(group === 'all'
                ? { ...BTN_SMALL, background: ACCENT_SOFT, border: `1px solid ${ACCENT}`, color: ACCENT }
                : BTN_SMALL),
              minHeight: 44,
              padding: '8px 11px',
              fontSize: 12,
            }}
          >
            Все · {ALL_ENTRIES.length}
          </button>
          {groupOptions.map((g) => (
            <button
              key={g.id}
              type="button"
              data-cb="exercise-filter"
              data-group={g.id}
              aria-pressed={group === g.id}
              onClick={() => setGroup(g.id)}
              style={{
                ...(group === g.id
                  ? { ...BTN_SMALL, background: ACCENT_SOFT, border: `1px solid ${ACCENT}`, color: ACCENT }
                  : BTN_SMALL),
                minHeight: 44,
                padding: '8px 11px',
                fontSize: 12,
              }}
            >
              {g.label} · {g.count}
            </button>
          ))}
        </div>
        <div data-cb="exercise-count" style={{ fontSize: 11, color: TEXT_3, fontWeight: 700 }}>
          Показано {filtered.length} из {ALL_ENTRIES.length}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div style={{ ...CARD, padding: 14, alignItems: 'center', textAlign: 'center', gap: 6 }}>
          <span aria-hidden style={{ fontSize: 30 }}>
            🔎
          </span>
          <span style={{ fontSize: 12, color: TEXT_3 }}>
            Ничего не найдено — измените запрос или выберите другую группу.
          </span>
        </div>
      ) : (
        filtered.map((e) => {
          const open = expanded === e.id;
          const detailId = `cb-ex-${e.id}-detail`;
          return (
            <div
              key={e.id}
              className="cb-ex-card"
              data-cb="exercise-card"
              data-ex-id={e.id}
              style={{ ...CARD, padding: 12, gap: 6 }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 800, color: TEXT_1 }}>{e.name}</span>
                <span style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: ACCENT,
                      background: ACCENT_SOFT,
                      border: '1px solid rgba(167,139,250,0.28)',
                      borderRadius: 999,
                      padding: '3px 7px',
                    }}
                  >
                    {COMBAT_GROUP_RU[e.group] || e.group}
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: TEXT_3,
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderRadius: 999,
                      padding: '3px 7px',
                    }}
                  >
                    {COMBAT_PATTERN_RU[e.pattern] || e.pattern}
                  </span>
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.45 }}>{e.why}</div>
              <button
                type="button"
                data-cb="exercise-more"
                aria-expanded={open}
                aria-controls={detailId}
                onClick={() => setExpanded(open ? null : e.id)}
                style={{ ...BTN_SMALL, minHeight: 44, alignSelf: 'flex-start', padding: '8px 12px', fontSize: 12 }}
              >
                {open ? 'Свернуть' : 'Подробнее: техника, риски, доказательства'}
              </button>
              {open && (
                <div
                  id={detailId}
                  data-cb="exercise-detail"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    padding: '9px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    fontSize: 11.5,
                    color: TEXT_1,
                    lineHeight: 1.5,
                  }}
                >
                  <div>
                    <b style={{ color: ACCENT }}>Как выполнять:</b> {e.how}
                  </div>
                  <div>
                    <b style={{ color: ACCENT }}>Мышцы:</b> {(e.muscles || []).join(', ') || '—'}
                  </div>
                  <div>
                    <b style={{ color: ACCENT }}>Риски:</b> {(e.risks || []).join('; ') || '—'}
                  </div>
                  <div>
                    <b style={{ color: ACCENT }}>Альтернативы:</b>{' '}
                    {(e.alternatives || []).length
                      ? (e.alternatives || []).map(nameOf).join(', ')
                      : 'подберите доступное упражнение того же паттерна'}
                  </div>
                  <div>
                    <b style={{ color: ACCENT }}>Доказательность:</b> {e.evidence}
                  </div>
                  {e.caveat && (
                    <div style={{ color: 'var(--warning, #ffa502)', fontSize: 11 }}>⚠ Оговорка: {e.caveat}</div>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
};
