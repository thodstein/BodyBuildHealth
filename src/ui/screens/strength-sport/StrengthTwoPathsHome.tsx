/**
 * StrengthTwoPathsHome.tsx — стартовый выбор пути силового планировщика (W3A, TP-A-04):
 * «Готовая программа» (каталог) и «Собрать по данным» (мастер), отдельная кнопка
 * «Мои планы» и слот переключателя режима в шапке.
 *
 * Только kit-стили/константы StrengthUI: без raw hex, без эмодзи, кнопки type="button",
 * тач-цели ≥44px, дисклеймер — видимым текстом (не только в title).
 */
import React from 'react';
import { SS_CYCLES } from '../../../data/ss-cycles/ss-cycle-index';
import {
  ACCENT,
  ACCENT_HAIRLINE,
  ACCENT_STRONG,
  BTN,
  BTN_PRIMARY,
  BTN_SMALL,
  GLASS_BORDER,
  RADIUS_LG,
  SEPARATOR,
  TEXT_1,
  TEXT_2,
  TEXT_3,
} from './StrengthUI';

export const TWO_PATHS_HOME_DISCLAIMER = 'Параметры — не персональная медицинская рекомендация; ПЭД не дозируется.';

export interface StrengthTwoPathsHomeProps {
  onPickCatalog: () => void;
  onPickBuilder: () => void;
  onOpenSaved?: () => void;
  workModeSlot?: React.ReactNode;
  disclaimer?: string;
}

function pathCardStyle(accent: string): React.CSSProperties {
  return {
    flex: '1 1 260px',
    minWidth: 0,
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    padding: 14,
    borderRadius: RADIUS_LG,
    background: 'rgba(58,58,60,0.42)',
    border: `0.5px solid ${GLASS_BORDER}`,
    borderTop: `3px solid ${accent}`,
  };
}

const eyebrowStyle = (color: string): React.CSSProperties => ({
  fontSize: 12,
  fontWeight: 700,
  letterSpacing: 0.06 * 12,
  textTransform: 'uppercase',
  lineHeight: 1.2,
  color,
});

const cardTitleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 18,
  fontWeight: 750,
  lineHeight: 1.3,
  color: TEXT_1,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const bodyTextStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 14,
  lineHeight: 1.5,
  color: TEXT_2,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const metaTextStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 12.5,
  lineHeight: 1.45,
  color: TEXT_3,
};

export const StrengthTwoPathsHome: React.FC<StrengthTwoPathsHomeProps> = ({
  onPickCatalog,
  onPickBuilder,
  onOpenSaved,
  workModeSlot,
  disclaimer,
}) => (
  <section
    data-ss="two-paths-home"
    style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 12,
      width: '100%',
      maxWidth: 1200,
      margin: '0 auto',
      minWidth: 0,
      boxSizing: 'border-box',
    }}
  >
    <header
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 12,
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        minWidth: 0,
      }}
    >
      <div style={{ flex: '1 1 240px', minWidth: 0 }}>
        <h2
          style={{
            margin: 0,
            fontSize: 22,
            fontWeight: 800,
            lineHeight: 1.2,
            color: TEXT_1,
            letterSpacing: -0.02 * 22,
          }}
        >
          Что делаем?
        </h2>
        <p style={{ ...bodyTextStyle, marginTop: 6, color: TEXT_2 }}>
          Возьмите готовую программу и адаптируйте под себя или соберите план по своим данным.
        </p>
      </div>
      {workModeSlot ? (
        <div data-ss="two-paths-home-mode" style={{ flex: '0 1 auto', minWidth: 0, maxWidth: '100%' }}>
          {workModeSlot}
        </div>
      ) : null}
    </header>

    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'stretch', minWidth: 0 }}>
      <section aria-labelledby="ss-two-paths-catalog-title" style={pathCardStyle(ACCENT)}>
        <span style={eyebrowStyle(ACCENT)}>Путь A</span>
        <h3 id="ss-two-paths-catalog-title" style={cardTitleStyle}>
          Готовая программа
        </h3>
        <p style={bodyTextStyle}>
          {SS_CYCLES.length} шаблонов ТА, стронга и гибрида + внешние шаблоны LMS только для чтения: фильтры, превью,
          сравнение и адаптация под себя.
        </p>
        <p style={metaTextStyle}>Каталог · происхождение · сравнение · адаптация</p>
        <button
          type="button"
          data-ss="path-catalog"
          aria-label="Открыть каталог готовых программ"
          onClick={onPickCatalog}
          style={{ ...BTN_PRIMARY, minHeight: 52, width: '100%', marginTop: 'auto' }}
        >
          Открыть каталог
        </button>
      </section>

      <section aria-labelledby="ss-two-paths-builder-title" style={pathCardStyle(ACCENT_STRONG)}>
        <span style={eyebrowStyle(ACCENT_STRONG)}>Путь B</span>
        <h3 id="ss-two-paths-builder-title" style={cardTitleStyle}>
          Собрать по данным
        </h3>
        <p style={bodyTextStyle}>
          Мастер по вашим данным: вид спорта, цель, даты, инвентарь, травмы и ограничения. Безопасность и пояснения
          «почему» на каждом шаге.
        </p>
        <p style={metaTextStyle}>Все параметры · гейты безопасности · пояснения</p>
        <button
          type="button"
          data-ss="path-builder"
          aria-label="Собрать по данным — открыть мастер"
          onClick={onPickBuilder}
          style={{ ...BTN, minHeight: 52, width: '100%', marginTop: 'auto' }}
        >
          Собрать по данным
        </button>
      </section>
    </div>

    {onOpenSaved ? (
      <section
        aria-labelledby="ss-two-paths-saved-title"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 12px',
          borderRadius: RADIUS_LG,
          border: `0.5px solid ${SEPARATOR}`,
          background: 'rgba(58,58,60,0.30)',
          minWidth: 0,
        }}
      >
        <div style={{ flex: '1 1 220px', minWidth: 0 }}>
          <h3 id="ss-two-paths-saved-title" style={{ ...cardTitleStyle, fontSize: 15.5 }}>
            Мои планы
          </h3>
          <p style={{ ...metaTextStyle, marginTop: 2 }}>
            Сохранённые вами планы: открыть, сравнить, переименовать. Это не каталог готовых программ.
          </p>
        </div>
        <button
          type="button"
          data-ss="path-saved"
          aria-label="Открыть мои планы"
          onClick={onOpenSaved}
          style={{ ...BTN_SMALL, minHeight: 44 }}
        >
          Мои планы
        </button>
      </section>
    ) : null}

    <p
      data-ss="two-paths-home-disclaimer"
      style={{
        margin: 0,
        padding: '8px 10px',
        borderRadius: 10,
        borderLeft: `3px solid ${ACCENT_HAIRLINE}`,
        fontSize: 13,
        lineHeight: 1.5,
        color: TEXT_2,
        overflowWrap: 'anywhere',
        wordBreak: 'break-word',
      }}
    >
      {disclaimer ?? TWO_PATHS_HOME_DISCLAIMER}
    </p>
  </section>
);
