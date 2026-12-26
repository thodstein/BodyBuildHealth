/**
 * cb-knowledge-hub.tsx — «Методика и источники» планировщика единоборств:
 * 19 принципов с уровнями доказательности/ссылками и глоссарий терминов.
 * UI-only, офлайн; ничего не пишет в план и хранилища.
 */
import React from 'react';
import {
  COMBAT_EVIDENCE_LEVEL_RU,
  COMBAT_GLOSSARY,
  COMBAT_PRINCIPLES,
  type CombatEvidenceLevel,
} from '../../../engines/combat/combat-knowledge';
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
import { useCombatI18n } from './combat-i18n';

function norm(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim();
}

const LEVEL_COLOR: Record<CombatEvidenceLevel, string> = {
  Г: 'var(--info, #1e90ff)',
  'SR/MA': 'var(--accent, #00e68a)',
  RCT: 'var(--accent-pink, #f472b6)',
  К: 'var(--warning, #ffa502)',
  Э: 'var(--text-dim, rgba(248,250,252,0.68))',
};

export const CbCombatKnowledgeHub: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { L, locale } = useCombatI18n();
  const [tab, setTab] = React.useState<'principles' | 'glossary'>('principles');
  const [query, setQuery] = React.useState('');

  const q = norm(query);
  const principles = React.useMemo(
    () =>
      COMBAT_PRINCIPLES.filter((p) => {
        if (!q) return true;
        return norm(
          [p.title, p.text, p.category, p.level, ...p.sources.map((s) => `${s.ref} ${s.label}`)].join(' '),
        ).includes(q);
      }),
    [q],
  );
  const glossary = React.useMemo(
    () =>
      COMBAT_GLOSSARY.filter((g) => {
        if (!q) return true;
        return norm([g.term, g.definition, g.category].join(' ')).includes(q);
      }),
    [q],
  );

  return (
    <div
      className="cb-knowledge-hub"
      data-cb="knowledge-hub"
      style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}
    >
      <div style={{ ...CARD_ACCENT, padding: 12, gap: 8 }}>
        <div
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 15, fontWeight: 900, color: TEXT_1 }}>
              {L('📘 Методика и источники', '📘 Methodology & sources')}
            </span>
            <span style={HINT_SM}>
              {COMBAT_PRINCIPLES.length} {L('принципов с уровнями доказательности', 'principles with evidence levels')}{' '}
              · {COMBAT_GLOSSARY.length} {L('терминов глоссария', 'glossary terms')} · {L('офлайн', 'offline')}
            </span>
            {locale === 'en' && (
              <span
                data-cb="knowledge-en-note"
                style={{ fontSize: 10.5, color: 'var(--warning, #ffa502)', lineHeight: 1.4 }}
              >
                Methodology/glossary body text is RU-first in this build; navigation and labels are EN.
              </span>
            )}
          </div>
          <button
            type="button"
            data-cb="knowledge-back"
            onClick={onBack}
            style={{ ...BTN_GHOST, minHeight: 44, padding: '10px 12px', fontSize: 12 }}
          >
            {L('← К планировщику', '← Back to planner')}
          </button>
        </div>
        <div
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          role="group"
          aria-label={L('Раздел базы знаний', 'Knowledge base section')}
        >
          <button
            type="button"
            data-cb="knowledge-tab"
            data-tab="principles"
            aria-pressed={tab === 'principles'}
            onClick={() => setTab('principles')}
            style={{
              ...(tab === 'principles'
                ? { ...BTN_SMALL, background: ACCENT_SOFT, border: `1px solid ${ACCENT}`, color: ACCENT }
                : BTN_SMALL),
              minHeight: 44,
            }}
          >
            {L('Принципы', 'Principles')} · {COMBAT_PRINCIPLES.length}
          </button>
          <button
            type="button"
            data-cb="knowledge-tab"
            data-tab="glossary"
            aria-pressed={tab === 'glossary'}
            onClick={() => setTab('glossary')}
            style={{
              ...(tab === 'glossary'
                ? { ...BTN_SMALL, background: ACCENT_SOFT, border: `1px solid ${ACCENT}`, color: ACCENT }
                : BTN_SMALL),
              minHeight: 44,
            }}
          >
            {L('Глоссарий', 'Glossary')} · {COMBAT_GLOSSARY.length}
          </button>
        </div>
        <input
          type="search"
          inputMode="search"
          aria-label={L('Поиск по методике и глоссарию', 'Search methodology and glossary')}
          placeholder={
            tab === 'principles'
              ? L('Поиск: тейпер, весогонка, шея, HIIT…', 'Search: taper, weight cut, neck, HIIT…')
              : L('Поиск термина: RIR, MEV, ACWR…', 'Search term: RIR, MEV, ACWR…')
          }
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-cb="knowledge-search"
          style={{ ...INPUT, minHeight: 44 }}
        />
        <div data-cb="knowledge-count" style={{ fontSize: 11, color: TEXT_3, fontWeight: 700 }}>
          {L('Показано', 'Shown')}{' '}
          {tab === 'principles'
            ? `${principles.length} ${L('из', 'of')} ${COMBAT_PRINCIPLES.length}`
            : `${glossary.length} ${L('из', 'of')} ${COMBAT_GLOSSARY.length}`}
        </div>
      </div>

      {tab === 'principles' ? (
        principles.length === 0 ? (
          <div style={{ ...CARD, padding: 14, textAlign: 'center', fontSize: 12, color: TEXT_3 }}>
            {L('Ничего не найдено — измените запрос.', 'Nothing found — adjust the search.')}
          </div>
        ) : (
          principles.map((p) => {
            const color = LEVEL_COLOR[p.level] || ACCENT;
            return (
              <div
                key={p.id}
                className="cb-principle-card"
                data-cb="principle-card"
                data-principle-id={p.id}
                style={{ ...CARD, padding: 12, gap: 6 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span
                    title={COMBAT_EVIDENCE_LEVEL_RU[p.level]}
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      color,
                      background: 'var(--surface-2, #181d26)',
                      border: `1px solid ${color}`,
                      borderRadius: 999,
                      padding: '3px 7px',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {p.level}
                  </span>
                  <span style={{ fontSize: 10.5, color: TEXT_3, fontWeight: 700 }}>{p.category}</span>
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: TEXT_1, lineHeight: 1.35 }}>{p.title}</div>
                <div style={{ fontSize: 12, color: TEXT_1, opacity: 0.88, lineHeight: 1.5 }}>{p.text}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span style={{ fontSize: 10, color: ACCENT, fontWeight: 800, letterSpacing: 0.3 }}>
                    {L('ИСТОЧНИКИ', 'SOURCES')} · {COMBAT_EVIDENCE_LEVEL_RU[p.level]}
                  </span>
                  {p.sources.map((s) => (
                    <span
                      key={`${p.id}-${s.ref}-${s.label}`}
                      style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}
                    >
                      {s.url ? (
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: ACCENT, textDecoration: 'underline' }}
                        >
                          {s.ref} · {s.label}
                        </a>
                      ) : (
                        <>
                          {s.ref} · {s.label}
                        </>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            );
          })
        )
      ) : glossary.length === 0 ? (
        <div style={{ ...CARD, padding: 14, textAlign: 'center', fontSize: 12, color: TEXT_3 }}>
          {L('Ничего не найдено — измените запрос.', 'Nothing found — adjust the search.')}
        </div>
      ) : (
        glossary.map((g) => (
          <div
            key={g.id}
            className="cb-glossary-item"
            data-cb="glossary-item"
            data-glossary-id={g.id}
            style={{ ...CARD, padding: '10px 12px', gap: 4 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: TEXT_1 }}>{g.term}</span>
              <span style={{ fontSize: 10, color: TEXT_3, fontWeight: 700 }}>· {g.category}</span>
            </div>
            <div style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.45 }}>{g.definition}</div>
          </div>
        ))
      )}
    </div>
  );
};
