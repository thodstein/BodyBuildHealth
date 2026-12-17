/**
 * StrengthTaRulesCard.tsx — справочная карточка правил соревнований ТА (IWF Rules Pro, Волна 7).
 * Только проверенные факты репозитория (выдержки IWF TCRR 2025, §6.9 и движки);
 * Robi/BVDG/рекорды — «нет данных». Образовательный справочник, не официальный документ федерации.
 * Без hostile-API: kit/обычные button/input, поиск type="search" ≥44px.
 */
import React from 'react';
import { ACCENT, BTN_SMALL, INPUT, SectionCard, TEXT_3 } from './StrengthUI';
import { copyText } from './clipboard';
import {
  TA_RULES_ROWS,
  TA_RULES_SECTIONS,
  TA_RULES_VERSION_NOTE,
  searchTaRules,
  taRuleAsText,
  taRuleEvidenceLabel,
  type TaRuleRow,
} from '../../../engines/strength-sport/strength-sport-ta-rules.engine';

const DISCLAIMER =
  'Образовательный справочник, не официальный документ федерации; регламент конкретных соревнований — у организаторов.';

const entryStyle: React.CSSProperties = {
  border: '0.5px solid rgba(84,84,88,0.34)',
  borderRadius: 12,
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  background: 'rgba(58,58,60,0.30)',
};

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
  color: '#fff',
  lineHeight: 1.45,
};

const copyBtnStyle: React.CSSProperties = {
  ...BTN_SMALL,
  minHeight: 44,
  background: 'rgba(255,255,255,0.06)',
  color: '#fff',
};

export interface StrengthTaRulesCardProps {
  /** Открыта ли карточка по умолчанию (её можно свернуть/развернуть). */
  defaultOpen?: boolean;
}

export const StrengthTaRulesCard: React.FC<StrengthTaRulesCardProps> = ({ defaultOpen = true }) => {
  const [query, setQuery] = React.useState('');
  const [copyStatus, setCopyStatus] = React.useState<{ id: string; label: string; ok: boolean } | null>(null);
  const copySeqRef = React.useRef(0);
  const trimmedQuery = query.trim();

  const handleCopy = async (id: string, label: string, text: string) => {
    const seq = ++copySeqRef.current;
    const ok = await copyText(text);
    // Устаревший ответ (быстрый клик A→B) не перетирает свежий статус.
    if (seq !== copySeqRef.current) return;
    setCopyStatus({ id, label, ok });
  };

  const filtered: TaRuleRow[] = React.useMemo(
    () => (trimmedQuery ? searchTaRules(query) : TA_RULES_ROWS),
    [query, trimmedQuery],
  );

  const groups = React.useMemo(
    () =>
      TA_RULES_SECTIONS.map((section) => ({
        section,
        rows: filtered.filter((row) => row.section === section.id),
      })).filter((group) => group.rows.length > 0),
    [filtered],
  );

  const isEmpty = filtered.length === 0;

  return (
    <div data-ss="ta-rules-pro">
      <SectionCard
        icon="📜"
        title="Правила соревнований ТА — PRO"
        subtitle="IWF TCRR 2025 (выдержки репо) · попытки · таймеры · весовые · Sinclair/GAMX"
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={`${TA_RULES_ROWS.length} пунктов · ${TA_RULES_SECTIONS.length} разделов`}
      >
        <div style={cardStyle}>
          {copyStatus && (
            <span
              data-ss="ta-rules-pro-copy-status"
              data-copy-ok={copyStatus.ok ? 'ok' : 'fail'}
              role="status"
              aria-live="polite"
              style={{ fontSize: 11, color: copyStatus.ok ? '#30D158' : '#FF9F0A', lineHeight: 1.45 }}
            >
              {copyStatus.ok ? `Скопировано: ${copyStatus.label}` : 'Не удалось скопировать — буфер недоступен'}
            </span>
          )}
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: TEXT_3 }}>
            Поиск по правилам
            <input
              type="search"
              data-ss="ta-rules-pro-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по правилам: 20 кг, карточка, Sinclair…"
              aria-label="Поиск по правилам соревнований ТА"
              style={{ ...INPUT, minHeight: 44, padding: '10px 12px', fontSize: 16 }}
            />
          </label>

          <div
            data-ss="ta-rules-pro-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            Показано {filtered.length} из {TA_RULES_ROWS.length} пунктов
          </div>

          {isEmpty && (
            <div data-ss="ta-rules-pro-empty" role="status" style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
              Ничего не найдено — попробуйте другое слово.
            </div>
          )}

          {!isEmpty &&
            groups.map(({ section, rows }) => (
              <div
                key={section.id}
                data-ta-rules-section={section.id}
                style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                <div
                  data-ta-rules-section-heading={section.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                    paddingLeft: 8,
                    borderLeft: `2px solid ${ACCENT}`,
                  }}
                >
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      color: ACCENT,
                      lineHeight: 1.3,
                      letterSpacing: 0.02 * 12,
                    }}
                  >
                    {section.title}
                  </span>
                  <span style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>{section.subtitle}</span>
                </div>
                {rows.map((row) => (
                  <div key={row.id} data-ta-rule-id={row.id} data-ta-rule-evidence={row.evidence} style={entryStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#fff', lineHeight: 1.3 }}>{row.title}</span>
                      <span
                        data-ta-rule-evidence-label
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: row.evidence === 'no_data' ? TEXT_3 : ACCENT,
                          background: row.evidence === 'no_data' ? 'rgba(255,255,255,0.08)' : 'rgba(0,230,138,0.12)',
                          border:
                            row.evidence === 'no_data'
                              ? '0.5px solid rgba(255,255,255,0.14)'
                              : '0.5px solid rgba(0,230,138,0.24)',
                          borderRadius: 6,
                          padding: '1px 6px',
                        }}
                      >
                        {taRuleEvidenceLabel(row.evidence)}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: '#fff', lineHeight: 1.5 }}>{row.body}</div>
                    {row.detail && (
                      <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.82 }}>{row.detail}</div>
                    )}
                    <div data-ta-rule-source style={{ fontSize: 10, color: TEXT_3, lineHeight: 1.4, opacity: 0.78 }}>
                      Источник: {row.source}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        data-ss="ta-rules-pro-copy"
                        data-copy-id={row.id}
                        aria-label={`Скопировать: ${row.title}`}
                        onClick={() => void handleCopy(row.id, row.title, taRuleAsText(row))}
                        style={copyBtnStyle}
                      >
                        📋 Копировать
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}

          <div data-ss="ta-rules-pro-note" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}>
            <div>{TA_RULES_VERSION_NOTE}</div>
            <div>{DISCLAIMER}</div>
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
