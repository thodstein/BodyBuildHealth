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
import { armLDeep, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import { ArmBadge, ArmSheet } from './arm-ui-states';
import { ArmRecoveryEvidencePanel } from './arm-recovery-card';

type KnowledgeTab = 'principles' | 'glossary' | 'recovery';

const LEVEL_TONE: Record<string, 'ok' | 'info' | 'warn' | 'muted'> = {
  'SR/MA': 'ok',
  RCT: 'ok',
  observational: 'info',
  practice: 'warn',
};

const LEVEL_EN: Record<string, string> = {
  'SR/MA': 'review/meta-analysis',
  RCT: 'RCT',
  observational: 'observational',
  practice: 'practice',
  review: 'review',
  systematic_review: 'systematic review',
  cohort: 'cohort',
  cross_sectional: 'cross-sectional',
};

function levelLabel(level: string, locale: ArmLang): string {
  const ru = ARM_EVIDENCE_LEVEL_RU[level] || level || 'практика';
  const en = LEVEL_EN[level] || level || 'practice';
  return armPick(locale, ru, en);
}

export function ArmKnowledgeHub(props: { open: boolean; onClose: () => void; initialTab?: KnowledgeTab }) {
  const locale = useArmLang();
  const tr = (ru: string, en: string) => armPick(locale, ru, en);
  const [tab, setTab] = useState<KnowledgeTab>(props.initialTab || 'principles');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  React.useEffect(() => {
    if (props.open) {
      setTab(props.initialTab || 'principles');
      setQ('');
    }
  }, [props.open, props.initialTab]);

  const principlesAll = useMemo(() => armLDeep(ARM_METHODOLOGY_PRINCIPLES, locale), [locale]);
  const principles = useMemo(
    () =>
      principlesAll.filter((p) => {
        const query = q.trim().toLowerCase();
        if (!query) return true;
        return `${p.title} ${p.text} ${p.source}`.toLowerCase().includes(query);
      }),
    [q, principlesAll],
  );

  const glossaryAll = useMemo(() => armLDeep(ARM_GLOSSARY, locale), [locale]);
  const glossary = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return glossaryAll;
    return glossaryAll.filter((t) =>
      `${t.termId} ${t.title} ${t.shortDef} ${t.body} ${t.source || ''}`.toLowerCase().includes(query),
    );
  }, [q, glossaryAll]);

  const withCitation = useMemo(
    () => ARM_METHODOLOGY_PRINCIPLES.filter((p) => /PMID|DOI|doi/i.test(p.source)).length,
    [],
  );

  return (
    <ArmSheet
      open={props.open}
      onClose={props.onClose}
      title={tr('Методика и источники', 'Methodology and sources')}
      tabs={
        <div
          className="av2-tabs av2-scroll-row"
          role="tablist"
          aria-label={tr('Разделы базы знаний', 'Knowledge base sections')}
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'principles'}
            className="av2-tab"
            data-arm="knowledge-tab-principles"
            onClick={() => setTab('principles')}
          >
            {tr(`Принципы (${ARM_METHODOLOGY_PRINCIPLES.length})`, `Principles (${ARM_METHODOLOGY_PRINCIPLES.length})`)}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'glossary'}
            className="av2-tab"
            data-arm="knowledge-tab-glossary"
            onClick={() => setTab('glossary')}
          >
            {tr(`Глоссарий (${ARM_GLOSSARY.length})`, `Glossary (${ARM_GLOSSARY.length})`)}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'recovery'}
            className="av2-tab"
            data-arm="knowledge-tab-recovery"
            onClick={() => setTab('recovery')}
          >
            {tr('Восстановление и питание', 'Recovery and nutrition')}
          </button>
        </div>
      }
    >
      <div data-arm="arm-knowledge-hub">
        <p className="av2-sub">
          {tab === 'principles'
            ? tr(
                `${ARM_METHODOLOGY_PRINCIPLES.length} принципов методики, из них ${withCitation} с PMID/DOI. Где доказательств нет — честно указано «практика» или «эвристика»; это не медицинское назначение и не дозирование препаратов.`,
                `${ARM_METHODOLOGY_PRINCIPLES.length} methodology principles, ${withCitation} of them with PMID/DOI. Where evidence is lacking, it is honestly marked “practice” or “heuristic”; this is not medical advice or drug dosing.`,
              )
            : tab === 'glossary'
              ? tr(
                  `${ARM_GLOSSARY.length} терминов простыми словами: MEV/MAV/MRV, RIR, ACWR, TEMPO, TUT, изометрия, старт и другие.`,
                  `${ARM_GLOSSARY.length} terms in plain words: MEV/MAV/MRV, RIR, ACWR, TEMPO, TUT, isometrics, start and more.`,
                )
              : tr(
                  'Сон, энергодиступность (REDs), состав тела, белок и риски плеча — с проверенными PMID/DOI и честными границами; без дозировок и назначений.',
                  'Sleep, energy availability (REDs), body composition, protein and shoulder risks — with verified PMID/DOI and honest limits; no dosing or prescriptions.',
                )}
        </p>

        {tab === 'recovery' ? (
          <ArmRecoveryEvidencePanel />
        ) : (
          <>
            <label className="av2-field" style={{ marginBottom: 10 }}>
              <span className="av2-label">
                {tab === 'principles'
                  ? tr('Поиск по принципам и источникам', 'Search principles and sources')
                  : tr('Поиск термина', 'Search term')}
              </span>
              <input
                className="av2-input"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={
                  tab === 'principles'
                    ? tr('Например: сухожилия, сон, PMID…', 'e.g. tendons, sleep, PMID…')
                    : tr('Например: RIR, MEV, тейпер…', 'e.g. RIR, MEV, taper…')
                }
                aria-label={
                  tab === 'principles'
                    ? tr('Поиск по принципам', 'Search principles')
                    : tr('Поиск по глоссарию', 'Search glossary')
                }
              />
            </label>

            {tab === 'principles' ? (
              principles.length === 0 ? (
                <div className="av2-card av2-card-tight">
                  <p className="av2-sub">
                    {tr('Ничего не найдено — измените запрос.', 'Nothing found — change your query.')}
                  </p>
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
                            <ArmBadge tone={LEVEL_TONE[p.level] || 'muted'}>{levelLabel(p.level, locale)}</ArmBadge>
                            <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
                          </span>
                        </button>
                        {expanded ? (
                          <div className="av2-principle-body">
                            <p>{p.text}</p>
                            <p className="av2-cap">
                              {tr('Источник:', 'Source:')} {p.source}
                            </p>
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
                <p className="av2-sub">
                  {tr('Термин не найден — попробуйте короче.', 'Term not found — try a shorter query.')}
                </p>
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
                    {t.source ? (
                      <p className="av2-cap">
                        {tr('Источник:', 'Source:')} {t.source}
                      </p>
                    ) : null}
                  </details>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </ArmSheet>
  );
}
