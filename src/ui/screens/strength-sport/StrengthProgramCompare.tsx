/**
 * StrengthProgramCompare.tsx — сравнение фактов 2–3 программ каталога (W3A, TP-A-10):
 * только параметры из движка compareProgramCatalog, без «лучше/хуже» и рекомендаций.
 * Подпись «Сравнение параметров, не рекомендация» всегда видима.
 */
import React from 'react';
import {
  PROGRAM_CATALOG_COMPARE_DISCLAIMER,
  compareProgramCatalog,
  type StrengthSportProgramCatalogItem,
} from '../../../engines/strength-sport/strength-sport-program-catalog.engine';
import { BTN_SMALL, GLASS_BORDER, RADIUS_MD, SEPARATOR, TEXT_1, TEXT_2 } from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

export interface StrengthProgramCompareProps {
  items: StrengthSportProgramCatalogItem[];
  onClose?: () => void;
}

const panelStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: 12,
  borderRadius: RADIUS_MD,
  border: `0.5px solid ${GLASS_BORDER}`,
  background: 'rgba(58,58,60,0.36)',
  minWidth: 0,
  boxSizing: 'border-box',
};

const thStyle: React.CSSProperties = {
  textAlign: 'left',
  verticalAlign: 'top',
  padding: '6px 8px',
  borderBottom: `0.5px solid ${SEPARATOR}`,
  fontWeight: 700,
  color: TEXT_1,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
  minWidth: 0,
};

const rowHeadStyle: React.CSSProperties = {
  textAlign: 'left',
  verticalAlign: 'top',
  padding: '6px 8px',
  borderTop: `0.5px solid ${SEPARATOR}`,
  fontWeight: 700,
  color: TEXT_2,
  fontSize: 12,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
  minWidth: 0,
};

const tdStyle: React.CSSProperties = {
  verticalAlign: 'top',
  padding: '6px 8px',
  borderTop: `0.5px solid ${SEPARATOR}`,
  color: TEXT_1,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
  minWidth: 0,
};

export const StrengthProgramCompare: React.FC<StrengthProgramCompareProps> = ({ items, onClose }) => {
  const { L } = useSsT();
  const list = (Array.isArray(items) ? items : []).filter(Boolean);
  if (list.length < 2) {
    return (
      <section
        data-ss="catalog-compare-panel"
        data-empty="true"
        role="region"
        aria-label={L('Сравнение программ', 'Program comparison')}
        style={panelStyle}
      >
        <div data-ss="catalog-compare-empty" role="status" style={{ fontSize: 13, color: TEXT_2, lineHeight: 1.45 }}>
          {L('Для сравнения параметров нужно выбрать две программы.', 'Select two programs to compare parameters.')}
        </div>
        {onClose ? (
          <button
            type="button"
            data-ss="catalog-compare-close"
            aria-label={L('Закрыть сравнение программ', 'Close program comparison')}
            onClick={onClose}
            style={{ ...BTN_SMALL, minHeight: 44 }}
          >
            {L('Закрыть', 'Close')}
          </button>
        ) : null}
      </section>
    );
  }

  const cmp = compareProgramCatalog(list[0], list[1], list[2]);
  return (
    <section
      data-ss="catalog-compare-panel"
      role="region"
      aria-label={L('Сравнение программ', 'Program comparison')}
      style={panelStyle}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          alignItems: 'center',
          justifyContent: 'space-between',
          minWidth: 0,
        }}
      >
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, lineHeight: 1.3, color: TEXT_1 }}>
          {L('Сравнение программ', 'Program comparison')}
        </h2>
        <button
          type="button"
          data-ss="catalog-compare-close"
          aria-label={L('Закрыть сравнение программ', 'Close program comparison')}
          onClick={() => onClose?.()}
          style={{ ...BTN_SMALL, minHeight: 44 }}
        >
          {L('Закрыть', 'Close')}
        </button>
      </div>

      <div data-ss="catalog-compare-disclaimer" style={{ fontSize: 13, color: TEXT_2, lineHeight: 1.45 }}>
        {cmp.disclaimer || PROGRAM_CATALOG_COMPARE_DISCLAIMER}
      </div>

      <div style={{ overflowX: 'auto', minWidth: 0 }}>
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: 12.5,
            lineHeight: 1.45,
            color: TEXT_1,
          }}
        >
          <thead>
            <tr>
              <th scope="col" style={thStyle}>
                {L('Показатель', 'Metric')}
              </th>
              {cmp.items.map((item) => (
                <th key={item.id} scope="col" style={thStyle}>
                  {item.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cmp.facts.map((fact) => (
              <tr key={fact.label} data-ss="catalog-compare-row" data-fact={fact.label}>
                <th scope="row" style={rowHeadStyle}>
                  {fact.label}
                </th>
                {fact.values.map((value, index) => (
                  <td key={`${fact.label}-${index}`} style={tdStyle}>
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};
