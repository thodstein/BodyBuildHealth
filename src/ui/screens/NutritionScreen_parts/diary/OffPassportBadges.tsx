/**
 * OffPassportBadges.tsx — «паспорт продукта» из Open Food Facts (ODbL):
 * Nutri-Score (A–E), группа NOVA (1–4), nutrient_levels (жиры/насыщенные жиры/сахара/соль),
 * аллергены/следы/метки и состав.
 *
 * Показываем только то, что реально пришло из OFF (движок `openfoodfacts.engine`):
 * отсутствующие поля не выдумываем — блок просто не рисуется (или «нет данных» при showEmpty).
 * Это справочные данные упаковки и маркировки, не медицинская оценка и не диагноз.
 */
import React from 'react';
import {
  parseNutriScore,
  parseNovaGroup,
  parseNutrientLevels,
  type OffPassport,
} from '../../../../engines/off-passport';

/**
 * Цветовая кодировка Nutri-Score A–E: насыщенные оттенки (700-е), чтобы белая буква
 * на плашке читалась (контраст ≥ 4.5:1), а текст чипов шёл токеном темы — читаемо
 * и в тёмной, и в светлой теме.
 */
const NUTRI_COLOR: Record<string, string> = {
  a: '#15803d',
  b: '#4d7c0f',
  c: '#a16207',
  d: '#c2410c',
  e: '#b91c1c',
};

const LEVEL_RU: Record<string, string> = {
  low: 'низкое',
  medium: 'среднее',
  high: 'высокое',
};

const LEVEL_COLOR: Record<string, string> = {
  low: '#15803d',
  medium: '#a16207',
  high: '#b91c1c',
};

const NOVA_NOTE: Record<number, string> = {
  1: 'необработанные или минимально обработанные продукты',
  2: 'кулинарные ингредиенты',
  3: 'переработанные продукты',
  4: 'ультрапереработанные продукты (UPF)',
};

const LEVEL_KEYS: ReadonlyArray<{ key: 'fat' | 'saturatedFat' | 'sugars' | 'salt'; label: string }> = [
  { key: 'fat', label: 'жиры' },
  { key: 'saturatedFat', label: 'насыщ. жиры' },
  { key: 'sugars', label: 'сахара' },
  { key: 'salt', label: 'соль' },
];

const chipStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '2px 6px',
  borderRadius: 8,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.14))',
  background: 'var(--surface-2, rgba(255,255,255,0.05))',
  color: 'var(--text, #f8fafc)',
  fontSize: 10,
  fontWeight: 700,
  lineHeight: 1.5,
};

const lineStyle: React.CSSProperties = {
  marginTop: 4,
  fontSize: 10,
  color: 'var(--text-muted, #94a3b8)',
  lineHeight: 1.45,
};

export interface OffPassportBadgesProps {
  passport: OffPassport | null | undefined;
  /** Показать «Паспорт OFF: нет данных», когда OFF не отдал ни одного поля. */
  showEmpty?: boolean;
}

export const OffPassportBadges: React.FC<OffPassportBadgesProps> = ({ passport, showEmpty = false }) => {
  const p = passport;
  // Защитная валидация и здесь (компонент могут вызвать не только через offPassport()).
  const nutri = parseNutriScore(p?.nutriScore) ?? null;
  const nova = parseNovaGroup(p?.novaGroup) ?? null;
  const levels = parseNutrientLevels(p?.nutrientLevels) ?? null;
  const hasNutri = nutri != null;
  const hasNova = nova != null;
  const hasLevels = !!levels && LEVEL_KEYS.some(({ key }) => levels[key] != null);
  const allergens = p?.allergens ?? [];
  const traces = p?.traces ?? [];
  const labels = p?.labels ?? [];
  const ingredients = p?.ingredientsText ?? null;
  const hasAny =
    hasNutri || hasNova || hasLevels || allergens.length > 0 || traces.length > 0 || labels.length > 0 || !!ingredients;

  if (!hasAny) {
    if (!showEmpty) return null;
    return (
      <div data-testid="off-passport" data-off-passport="empty" style={{ marginTop: 6 }}>
        <span style={{ fontSize: 10, color: 'var(--text-muted, #94a3b8)' }}>
          Паспорт продукта Open Food Facts: нет данных
        </span>
      </div>
    );
  }

  const nutriLetter = hasNutri ? String(nutri).toUpperCase() : '';
  const nutriColor = hasNutri ? NUTRI_COLOR[String(nutri)] : undefined;
  const novaTitle = nova != null ? `NOVA ${nova}: ${NOVA_NOTE[nova]}` : undefined;

  return (
    <div
      data-testid="off-passport"
      data-off-passport="true"
      style={{ marginTop: 6 }}
      role="group"
      aria-label="Паспорт продукта Open Food Facts"
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
        {hasNutri && (
          <span
            data-off="nutriscore"
            data-grade={String(nutri)}
            title={`Nutri-Score: ${nutriLetter}`}
            aria-label={`Nutri-Score: ${nutriLetter}`}
            style={{ ...chipStyle, borderColor: nutriColor }}
          >
            <span
              aria-hidden="true"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 14,
                height: 14,
                borderRadius: 3,
                background: nutriColor,
                color: '#fff',
                fontSize: 10,
                fontWeight: 900,
              }}
            >
              {nutriLetter}
            </span>
            Nutri-Score {nutriLetter}
          </span>
        )}
        {nova != null && (
          <span data-off="nova" data-nova={nova} title={novaTitle} aria-label={novaTitle} style={chipStyle}>
            NOVA {nova}
            {nova === 4 ? ' · UPF' : ''}
          </span>
        )}
        {hasLevels &&
          LEVEL_KEYS.map(({ key, label }) => {
            const lvl = levels![key];
            if (lvl == null) return null;
            const text = `${label}: ${LEVEL_RU[lvl] ?? lvl}`;
            return (
              <span
                key={key}
                data-off={`level-${key}`}
                data-level={lvl}
                title={`${text} (на 100 г / 100 мл, Open Food Facts)`}
                aria-label={text}
                style={{ ...chipStyle, borderColor: LEVEL_COLOR[lvl] }}
              >
                {text}
              </span>
            );
          })}
      </div>

      {allergens.length > 0 && (
        <div style={lineStyle} data-off="allergens">
          Аллергены: {allergens.join(', ')}
        </div>
      )}
      {traces.length > 0 && (
        <div style={lineStyle} data-off="traces">
          Следы: {traces.join(', ')}
        </div>
      )}
      {labels.length > 0 && (
        <div style={lineStyle} data-off="labels">
          Метки: {labels.join(', ')}
        </div>
      )}
      {ingredients && (
        <details style={{ marginTop: 4 }} data-off="ingredients">
          <summary style={{ minHeight: 44, cursor: 'pointer', fontSize: 10, color: 'var(--text-muted, #94a3b8)' }}>
            Состав ({ingredients.length} симв.)
          </summary>
          <div style={{ ...lineStyle, color: 'var(--text, #f8fafc)' }}>{ingredients}</div>
        </details>
      )}

      <div style={{ marginTop: 3, fontSize: 9, color: 'var(--text-muted, #94a3b8)', opacity: 0.8 }}>
        Данные Open Food Facts (ODbL) · маркировка упаковки, не медицинская оценка
      </div>
    </div>
  );
};

export default OffPassportBadges;
