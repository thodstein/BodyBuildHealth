/**
 * StrengthGlossaryProCard.tsx — расширенный глоссарий ТА/стронга (Волна 7):
 * правила IWF, форматы/ивенты стронга, группы атлетов и уровни доказательности.
 * Только статический образовательный контент приложения: без медицинских
 * рекомендаций, дозировок и выдуманных нормативов.
 */
import React from 'react';
import { ACCENT, BTN_SMALL, INPUT, SectionCard, TEXT_3 } from './StrengthUI';
import { copyText } from './clipboard';
import { useSsT } from './strength-sport-i18n';
import {
  GLOSSARY_PRO_CATEGORIES,
  GLOSSARY_PRO_FAQ,
  GLOSSARY_PRO_TERMS,
  glossaryProFaqAsText,
  glossaryProTermAsText,
  searchGlossaryPro,
} from '../../../engines/strength-sport/strength-sport-glossary-pro';

const entryStyle: React.CSSProperties = {
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  borderRadius: 12,
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  background: 'var(--surface-2, #181d26)',
};

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.45,
};

const sourceStyle: React.CSSProperties = {
  fontSize: 10,
  color: TEXT_3,
  lineHeight: 1.4,
  opacity: 0.78,
  overflowWrap: 'anywhere',
};

const copyBtnStyle: React.CSSProperties = {
  ...BTN_SMALL,
  minHeight: 44,
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
};

export interface StrengthGlossaryProCardProps {
  /** Открыта ли карточка по умолчанию (глоссарий всегда можно свернуть/развернуть). */
  defaultOpen?: boolean;
}

export const StrengthGlossaryProCard: React.FC<StrengthGlossaryProCardProps> = ({ defaultOpen = true }) => {
  const { L } = useSsT();
  const [query, setQuery] = React.useState('');
  const [copyStatus, setCopyStatus] = React.useState<{ id: string; label: string; ok: boolean } | null>(null);
  const copySeqRef = React.useRef(0);
  const result = React.useMemo(() => searchGlossaryPro(query), [query]);

  const handleCopy = async (id: string, label: string, text: string) => {
    const seq = ++copySeqRef.current;
    const ok = await copyText(text);
    // Устаревший ответ (быстрый клик A→B) не перетирает свежий статус.
    if (seq !== copySeqRef.current) return;
    setCopyStatus({ id, label, ok });
  };

  const groups = GLOSSARY_PRO_CATEGORIES.map((category) => ({
    category,
    terms: result.terms.filter((item) => item.category === category.id),
    faq: result.faq.filter((item) => item.category === category.id),
  })).filter((group) => group.terms.length > 0 || group.faq.length > 0);

  return (
    <div data-ss="glossary-pro">
      <SectionCard
        icon="📖"
        title={L(
          'Глоссарий PRO: правила, стронг, атлеты, доказательность',
          'PRO glossary: rules, strongman, athletes, evidence',
        )}
        subtitle={L(
          'IWF · форматы/ивенты стронга · женщины/Masters/youth · уровни доказательности',
          'IWF · strongman formats/events · women/Masters/youth · evidence levels',
        )}
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={L(
          `${GLOSSARY_PRO_TERMS.length} терминов · ${GLOSSARY_PRO_FAQ.length} вопросов FAQ`,
          `${GLOSSARY_PRO_TERMS.length} terms · ${GLOSSARY_PRO_FAQ.length} FAQ questions`,
        )}
      >
        <div style={cardStyle}>
          {copyStatus && (
            <span
              data-ss="glossary-pro-copy-status"
              data-copy-ok={copyStatus.ok ? 'ok' : 'fail'}
              role="status"
              aria-live="polite"
              style={{ fontSize: 11, color: copyStatus.ok ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
            >
              {copyStatus.ok
                ? L(`Скопировано: ${copyStatus.label}`, `Copied: ${copyStatus.label}`)
                : L('Не удалось скопировать — буфер недоступен', 'Copy failed — clipboard unavailable')}
            </span>
          )}
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: TEXT_3 }}>
            {L('Поиск по глоссарию PRO', 'Search the PRO glossary')}
            <input
              type="search"
              data-ss="glossary-pro-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={L(
                'Поиск по правилам, стронгу, атлетам, доказательности…',
                'Search rules, strongman, athletes, evidence…',
              )}
              aria-label={L('Поиск по глоссарию PRO', 'Search the PRO glossary')}
              style={{ ...INPUT, minHeight: 44, padding: '10px 12px', fontSize: 16 }}
            />
          </label>

          <div
            data-ss="glossary-pro-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            {L(
              `Показано ${result.terms.length} из ${result.totalTerms} терминов и ${result.faq.length} из ${result.totalFaq} вопросов FAQ`,
              `Showing ${result.terms.length} of ${result.totalTerms} terms and ${result.faq.length} of ${result.totalFaq} FAQ questions`,
            )}
          </div>

          {result.isEmpty && (
            <div data-ss="glossary-pro-empty" role="status" style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
              {L(
                'Ничего не найдено — попробуйте другое слово или откройте FAQ.',
                'Nothing found — try another word or open the FAQ.',
              )}
            </div>
          )}

          {!result.isEmpty &&
            groups.map(({ category, terms, faq }) => (
              <div
                key={category.id}
                data-glossary-pro-category={category.id}
                style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                <div
                  data-glossary-pro-category-heading={category.id}
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: ACCENT,
                    lineHeight: 1.3,
                    letterSpacing: 0.02 * 12,
                    paddingLeft: 8,
                    borderLeft: `2px solid ${ACCENT}`,
                  }}
                >
                  {category.label}
                </div>
                {terms.map((item) => (
                  <div
                    key={item.id}
                    data-glossary-pro-term={item.id}
                    data-glossary-pro-kind="term"
                    data-glossary-pro-entry-category={item.category}
                    style={entryStyle}
                  >
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.3 }}>{item.term}</div>
                    <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>{item.definition}</div>
                    {item.note && (
                      <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.82 }}>{item.note}</div>
                    )}
                    {item.source && (
                      <div style={sourceStyle}>
                        {L('Источник:', 'Source:')} {item.source}
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        data-ss="glossary-pro-copy"
                        data-copy-id={item.id}
                        aria-label={L(`Скопировать: ${item.term}`, `Copy: ${item.term}`)}
                        onClick={() => void handleCopy(item.id, item.term, glossaryProTermAsText(item))}
                        style={copyBtnStyle}
                      >
                        {L('📋 Копировать', '📋 Copy')}
                      </button>
                    </div>
                  </div>
                ))}
                {faq.map((item) => (
                  <div
                    key={item.id}
                    data-glossary-pro-faq={item.id}
                    data-glossary-pro-kind="faq"
                    data-glossary-pro-entry-category={item.category}
                    style={entryStyle}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.3 }}>
                        {item.question}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: ACCENT,
                          background: 'var(--surface-2, #181d26)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          borderRadius: 6,
                          padding: '1px 6px',
                        }}
                      >
                        FAQ
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>{item.definition}</div>
                    {item.note && (
                      <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.82 }}>{item.note}</div>
                    )}
                    {item.source && (
                      <div style={sourceStyle}>
                        {L('Источник:', 'Source:')} {item.source}
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        data-ss="glossary-pro-copy"
                        data-copy-id={item.id}
                        aria-label={L(`Скопировать: ${item.question}`, `Copy: ${item.question}`)}
                        onClick={() => void handleCopy(item.id, item.question, glossaryProFaqAsText(item))}
                        style={copyBtnStyle}
                      >
                        {L('📋 Копировать', '📋 Copy')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}

          <div
            data-ss="glossary-pro-disclaimer"
            style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}
          >
            {L(
              'Образовательный словарь приложения, не официальный документ федерации и не медицинская рекомендация; регламент конкретных соревнований задаёт организатор; при боли/травме — к специалисту.',
              'An educational glossary of the app, not an official federation document and not medical advice; the organizer sets the rules of a specific competition; for pain/injury consult a specialist.',
            )}
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
