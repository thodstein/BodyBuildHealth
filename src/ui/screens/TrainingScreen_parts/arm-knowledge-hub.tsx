/**
 * arm-knowledge-hub.tsx — «Методика и источники» ARM-планировщика.
 * Показывает принципы методики с уровнями доказательности и ссылками (PMID/DOI/практика),
 * а также поиск по глоссарию. Честно помечает эвристики и не выдаёт их за медицинские нормы.
 */
import React, { useMemo, useState } from 'react';
import {
  ARM_EVIDENCE_LEVEL_RU,
  ARM_METHODOLOGY_PRINCIPLES,
  type ArmMethodologyPrinciple,
} from '../../../engines/arm/arm-methodology';
import { ARM_GLOSSARY, type ArmGlossaryTerm } from '../../../engines/arm/arm-glossary';
import { ArmBadge, ArmSheet } from './arm-ui-states';

type KnowledgeTab = 'principles' | 'glossary';

const LEVEL_TONE: Record<string, 'ok' | 'info' | 'warn' | 'muted'> = {
  'SR/MA': 'ok',
  RCT: 'ok',
  observational: 'info',
  practice: 'warn',
};

function levelLabel(level: string): string {
  return ARM_EVIDENCE_LEVEL_RU[level] || level || 'практика';
}

export function ArmKnowledgeHub(props: { open: boolean; onClose: () => void; initialTab?: KnowledgeTab }) {
  const [tab, setTab] = useState<KnowledgeTab>(props.initialTab || 'principles');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  React.useEffect(() => {
    if (props.open) {
      setTab(props.initialTab || 'principles');
      setQ('');
    }
  }, [props.open, props.initialTab]);

  const principles = useMemo(
    () =>
      ARM_METHODOLOGY_PRINCIPLES.filter((p) => {
        const query = q.trim().toLowerCase();
        if (!query) return true;
        return `${p.title} ${p.text} ${p.source}`.toLowerCase().includes(query);
      }),
    [q],
  );

  const glossary = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return ARM_GLOSSARY;
    return ARM_GLOSSARY.filter((t) =>
      `${t.termId} ${t.title} ${t.shortDef} ${t.body} ${t.source || ''}`.toLowerCase().includes(query),
    );
  }, [q]);

  const withCitation = useMemo(
    () => ARM_METHODOLOGY_PRINCIPLES.filter((p) => /PMID|DOI|doi/i.test(p.source)).length,
    [],
  );

  return (
    <ArmSheet
      open={props.open}
      onClose={props.onClose}
      title="Методика и источники"
      tabs={
        <div className="av2-tabs av2-scroll-row" role="tablist" aria-label="Разделы базы знаний">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'principles'}
            className="av2-tab"
            data-arm="knowledge-tab-principles"
            onClick={() => setTab('principles')}
          >
            Принципы ({ARM_METHODOLOGY_PRINCIPLES.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'glossary'}
            className="av2-tab"
            data-arm="knowledge-tab-glossary"
            onClick={() => setTab('glossary')}
          >
            Глоссарий ({ARM_GLOSSARY.length})
          </button>
        </div>
      }
    >
      <div data-arm="arm-knowledge-hub">
        <p className="av2-sub">
          {tab === 'principles'
            ? `${ARM_METHODOLOGY_PRINCIPLES.length} принципов методики, из них ${withCitation} с PMID/DOI. Где доказательств нет — честно указано «практика» или «эвристика»; это не медицинское назначение и не дозирование препаратов.`
            : `${ARM_GLOSSARY.length} терминов простыми словами: MEV/MAV/MRV, RIR, ACWR, TEMPO, TUT, изометрия, старт и другие.`}
        </p>

        <label className="av2-field" style={{ marginBottom: 10 }}>
          <span className="av2-label">
            {tab === 'principles' ? 'Поиск по принципам и источникам' : 'Поиск термина'}
          </span>
          <input
            className="av2-input"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tab === 'principles' ? 'Например: сухожилия, сон, PMID…' : 'Например: RIR, MEV, тейпер…'}
            aria-label={tab === 'principles' ? 'Поиск по принципам' : 'Поиск по глоссарию'}
          />
        </label>

        {tab === 'principles' ? (
          principles.length === 0 ? (
            <div className="av2-card av2-card-tight">
              <p className="av2-sub">Ничего не найдено — измените запрос.</p>
            </div>
          ) : (
            <div className="av2-stack">
              {principles.map((p: ArmMethodologyPrinciple) => {
                const expanded = openId === p.id;
                return (
                  <div key={p.id} className="av2-card av2-card-tight" data-arm="knowledge-principle">
                    <button
                      type="button"
                      className="av2-accordion-head"
                      aria-expanded={expanded}
                      onClick={() => setOpenId(expanded ? null : p.id)}
                    >
                      <span className="av2-accordion-title">{p.title}</span>
                      <span className="av2-row" style={{ gap: 6 }}>
                        <ArmBadge tone={LEVEL_TONE[p.level] || 'muted'}>{levelLabel(p.level)}</ArmBadge>
                        <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
                      </span>
                    </button>
                    {expanded ? (
                      <div className="av2-principle-body">
                        <p>{p.text}</p>
                        <p className="av2-cap">Источник: {p.source}</p>
                      </div>
                    ) : (
                      <p className="av2-sub" style={{ marginTop: 4 }}>
                        {p.text.length > 140 ? `${p.text.slice(0, 140)}…` : p.text}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : glossary.length === 0 ? (
          <div className="av2-card av2-card-tight">
            <p className="av2-sub">Термин не найден — попробуйте короче.</p>
          </div>
        ) : (
          <div className="av2-stack">
            {glossary.map((t: ArmGlossaryTerm) => (
              <details key={t.termId} className="av2-card av2-card-tight" data-arm="knowledge-term">
                <summary className="av2-term-summary">
                  <strong>{t.title}</strong>
                  <span className="av2-sub">{t.shortDef}</span>
                </summary>
                <p style={{ margin: '8px 0 4px' }}>{t.body}</p>
                {t.source ? <p className="av2-cap">Источник: {t.source}</p> : null}
              </details>
            ))}
          </div>
        )}
      </div>
    </ArmSheet>
  );
}
