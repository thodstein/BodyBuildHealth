/**
 * StrengthMethodologyGuideCard.tsx — справочник методики, периодизации и
 * доказательности ТА/стронга (Волна 7).
 *
 * Только образовательный контент приложения: без медицинских рекомендаций и
 * выдуманных нормативов; численные параметры — настройки/эвристики методики.
 * Только kit-контролы (SectionCard + input[type=search]); без select/checkbox
 * и нативных диалогов; тапы ≥44px.
 */
import React from 'react';
import { ACCENT, BTN_SMALL, INPUT, SectionCard, TEXT_3 } from './StrengthUI';
import { copyText } from './clipboard';
import { useSsT } from './strength-sport-i18n';
import {
  MG_EVIDENCE_ROWS,
  MG_GUIDE_ITEMS,
  MG_LEVEL_RU,
  MG_SECTIONS,
  methodologyGuideAsText,
  mgGuideItemAsText,
  searchMgEvidence,
  searchMgGuide,
  type MgEvidenceRow,
  type MgGuideItem,
} from '../../../engines/strength-sport/strength-sport-methodology-guide.engine';
import { EVIDENCE_LEVEL_RU } from '../../../engines/strength-sport/strength-sport-evidence';

export interface StrengthMethodologyGuideCardProps {
  /** Открыта ли карточка по умолчанию (её всегда можно свернуть/развернуть). */
  defaultOpen?: boolean;
}

const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontSize: 12,
  color: 'var(--text, #f8fafc)',
  lineHeight: 1.45,
};

const sectionGroupStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
};

const headingStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 800,
  color: ACCENT,
  lineHeight: 1.3,
  letterSpacing: 0.02 * 12,
  paddingLeft: 8,
  borderLeft: `2px solid ${ACCENT}`,
};

const entryStyle: React.CSSProperties = {
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  borderRadius: 12,
  padding: '8px 10px',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  background: 'var(--surface-2, #181d26)',
};

const copyBtnStyle: React.CSSProperties = {
  ...BTN_SMALL,
  minHeight: 44,
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
};

const levelChipStyle: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  color: ACCENT,
  background: 'rgba(0,230,138,0.12)',
  border: '1px solid rgba(0,230,138,0.24)',
  borderRadius: 6,
  padding: '1px 6px',
  whiteSpace: 'nowrap',
};

function levelLabel(item: MgGuideItem): string | null {
  return item.level ? MG_LEVEL_RU[item.level] : null;
}

function evidenceLevelLabel(row: MgEvidenceRow): string {
  return row.levelText || EVIDENCE_LEVEL_RU[row.level];
}

export const StrengthMethodologyGuideCard: React.FC<StrengthMethodologyGuideCardProps> = ({ defaultOpen = true }) => {
  const { L } = useSsT();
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

  const filteredItems = React.useMemo(
    () => (trimmedQuery ? searchMgGuide(query) : MG_GUIDE_ITEMS),
    [query, trimmedQuery],
  );
  const filteredEvidence = React.useMemo(
    () => (trimmedQuery ? searchMgEvidence(query) : MG_EVIDENCE_ROWS),
    [query, trimmedQuery],
  );

  const groups = MG_SECTIONS.map((section) => ({
    section,
    items: filteredItems.filter((item) => item.section === section.id),
  })).filter((group) => group.items.length > 0);

  const isEmpty = filteredItems.length === 0 && filteredEvidence.length === 0;

  return (
    <div data-ss="methodology-guide">
      <SectionCard
        icon="📚"
        title={L('Методика и доказательность — PRO', 'Methodology and evidence — PRO')}
        subtitle={L(
          'периодизация · тейпер · попытки · авторегуляция · 6 уровней · 9 тегов доказательности',
          'periodization · taper · attempts · autoregulation · 6 levels · 9 evidence tags',
        )}
        collapsible
        lazyBody
        defaultOpen={defaultOpen}
        summary={L(
          `${MG_GUIDE_ITEMS.length} пунктов · ${MG_EVIDENCE_ROWS.length} тегов доказательности · ${MG_SECTIONS.length} разделов`,
          `${MG_GUIDE_ITEMS.length} items · ${MG_EVIDENCE_ROWS.length} evidence tags · ${MG_SECTIONS.length} sections`,
        )}
      >
        <div style={cardStyle}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              data-ss="methodology-guide-copy-all"
              aria-label={L('Скопировать гайд методики целиком', 'Copy the full methodology guide')}
              onClick={() => void handleCopy('all', L('гайд методики', 'methodology guide'), methodologyGuideAsText())}
              style={copyBtnStyle}
            >
              {L('📋 Копировать гайд целиком', '📋 Copy full guide')}
            </button>
          </div>
          {copyStatus && (
            <span
              data-ss="methodology-guide-copy-status"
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
            {L('Поиск по методике и доказательности', 'Search methodology and evidence')}
            <input
              type="search"
              data-ss="methodology-guide-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={L('Поиск: тейпер, попытки, HRV, RPE…', 'Search: taper, attempts, HRV, RPE…')}
              aria-label={L('Поиск по методике и доказательности', 'Search methodology and evidence')}
              style={{ ...INPUT, minHeight: 44, padding: '10px 12px', fontSize: 16 }}
            />
          </label>

          <div
            data-ss="methodology-guide-status"
            role="status"
            aria-live="polite"
            style={{ fontSize: 11, color: TEXT_3, lineHeight: 1.45 }}
          >
            {L(
              `Показано ${filteredItems.length} из ${MG_GUIDE_ITEMS.length} пунктов · ${filteredEvidence.length} из ${MG_EVIDENCE_ROWS.length} тегов доказательности`,
              `Showing ${filteredItems.length} of ${MG_GUIDE_ITEMS.length} items · ${filteredEvidence.length} of ${MG_EVIDENCE_ROWS.length} evidence tags`,
            )}
          </div>

          {isEmpty && (
            <div
              data-ss="methodology-guide-empty"
              role="status"
              style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}
            >
              {L(
                'Ничего не найдено — попробуйте другое слово или очистите поиск.',
                'Nothing found — try another word or clear the search.',
              )}
            </div>
          )}

          {groups.map(({ section, items }) => (
            <div key={section.id} data-mg-section={section.id} style={sectionGroupStyle}>
              <div data-mg-section-heading={section.id} style={headingStyle}>
                {section.title}
              </div>
              {section.subtitle && (
                <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>{section.subtitle}</div>
              )}
              {items.map((item) => {
                const lvl = levelLabel(item);
                return (
                  <div
                    key={item.id}
                    data-mg-item={item.id}
                    data-mg-item-section={item.section}
                    data-mg-level={item.level || 'none'}
                    style={entryStyle}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.3 }}>
                        {item.title}
                      </span>
                      {lvl && <span style={levelChipStyle}>{lvl}</span>}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>{item.body}</div>
                    <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}>
                      {L('Источник:', 'Source:')} {item.source}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        data-ss="methodology-guide-copy"
                        data-copy-id={item.id}
                        aria-label={L(`Скопировать: ${item.title}`, `Copy: ${item.title}`)}
                        onClick={() => void handleCopy(item.id, item.title, mgGuideItemAsText(item))}
                        style={copyBtnStyle}
                      >
                        {L('📋 Копировать', '📋 Copy')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

          {filteredEvidence.length > 0 && (
            <div
              data-ss="methodology-guide-evidence"
              style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: ACCENT, lineHeight: 1.3 }}>
                {L(
                  `Реестр доказательности (${MG_EVIDENCE_ROWS.length} тегов)`,
                  `Evidence registry (${MG_EVIDENCE_ROWS.length} tags)`,
                )}
              </div>
              {filteredEvidence.map((row) => (
                <div key={row.id} data-mg-evidence={row.id} data-mg-level={row.level} style={entryStyle}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.3 }}>{row.label}</span>
                    <span style={levelChipStyle}>{evidenceLevelLabel(row)}</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>{row.text}</div>
                  <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45 }}>
                    {row.pmids.map((p) => `PMID ${p}`).join(' · ')}
                  </div>
                  <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.9 }}>{row.honesty}</div>
                </div>
              ))}
            </div>
          )}

          <div
            data-ss="methodology-guide-disclaimer"
            style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.45, opacity: 0.85 }}
          >
            {L(
              'Методика — образовательный ориентир приложения: часть параметров — настройки/эвристики (РКИ в соревновательной ТА по большинству тем отсутствуют), не медицинская рекомендация.',
              'The methodology is an educational guide of the app: some parameters are settings/heuristics (RCTs in competitive Olympic weightlifting are absent for most topics), not medical advice.',
            )}
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
