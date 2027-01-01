/**
 * OffPassportBadges.tsx — «паспорт продукта» из Open Food Facts (ODbL):
 * Nutri-Score (A–E), группа NOVA (1–4), nutrient_levels (жиры/насыщенные жиры/сахара/соль),
 * аллергены/следы/метки и состав, а также vegan/vegetarian/palm-oil-free, Eco-Score,
 * добавки и персональные бейджи «Аллерген:/Следы:» и «Подходит вам».
 *
 * Показываем только то, что реально пришло из OFF (движок `openfoodfacts.engine`):
 * отсутствующие поля и 'unknown' не выдумываем — бейдж просто не рисуется
 * (или «нет данных» при showEmpty). Это справочные данные упаковки и маркировки,
 * не медицинская оценка и не диагноз.
 */
import React from 'react';
import {
  parseAdditivesCount,
  parseNutriScore,
  parseNovaGroup,
  parseNutrientLevels,
  parseOffAdditives,
  parseOffEcoScoreValue,
  parseOffTriState,
  type OffPassport,
} from '../../../../engines/off-passport';
import { allergenDisplayName, matchAllergens } from '../../../../engines/allergen-match';
import { matchOffProduct } from '../../../../engines/off-match';
import { describeAdditives } from '../../../../engines/enumbers.engine';

const ADDITIVES_DECODED_LIMIT = 8;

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

/** Тон бейджа — только токены темы, без новых сырых hex. */
function toneChipStyle(tone: 'ok' | 'warn' | 'danger' | 'muted'): React.CSSProperties {
  if (tone === 'danger') {
    return { ...chipStyle, borderColor: 'var(--danger)', background: 'var(--danger-dim)' };
  }
  if (tone === 'warn') {
    return { ...chipStyle, borderColor: 'var(--warning)', background: 'var(--warning-dim)' };
  }
  if (tone === 'ok') {
    return { ...chipStyle, borderColor: 'var(--success)', background: 'var(--success-dim)' };
  }
  return { ...chipStyle, color: 'var(--text-muted)' };
}

export interface OffPassportBadgesProps {
  passport: OffPassport | null | undefined;
  /** Показать «Паспорт OFF: нет данных», когда OFF не отдал ни одного поля. */
  showEmpty?: boolean;
  /** Мои аллергены (из профиля): добавляет бейджи «Аллерген:/Следы:» и «Подходит вам». */
  myAllergens?: readonly string[];
  /** Диетические предпочтения профиля (vegan/vegetarian/…): бейдж «Подходит вам». */
  dietPrefs?: readonly string[];
}

export const OffPassportBadges: React.FC<OffPassportBadgesProps> = ({
  passport,
  showEmpty = false,
  myAllergens,
  dietPrefs,
}) => {
  const p = passport;
  // Защитная валидация и здесь (компонент могут вызвать не только через offPassport()).
  const nutri = parseNutriScore(p?.nutriScore) ?? null;
  const nova = parseNovaGroup(p?.novaGroup) ?? null;
  const levels = parseNutrientLevels(p?.nutrientLevels) ?? null;
  const hasNutri = nutri != null;
  const hasNova = nova != null;
  const hasLevels = !!levels && LEVEL_KEYS.some(({ key }) => levels[key] != null);
  const allergens = Array.isArray(p?.allergens)
    ? (p?.allergens ?? []).filter((x): x is string => typeof x === 'string')
    : [];
  const traces = Array.isArray(p?.traces) ? (p?.traces ?? []).filter((x): x is string => typeof x === 'string') : [];
  const labels = Array.isArray(p?.labels) ? (p?.labels ?? []).filter((x): x is string => typeof x === 'string') : [];
  const ingredients = typeof p?.ingredientsText === 'string' && p.ingredientsText ? p.ingredientsText : null;

  const vegan = parseOffTriState(p?.vegan);
  const vegetarian = parseOffTriState(p?.vegetarian);
  const palmOilFree = parseOffTriState(p?.palmOilFree);
  const ecoScore = parseOffEcoScoreValue(p?.ecoScore);
  const additives = parseOffAdditives(p?.additives);
  const additivesCount = parseAdditivesCount(additives.count) ?? null;
  const hasAdditives = additivesCount !== null || additives.tags.length > 0;

  const hasAny =
    hasNutri ||
    hasNova ||
    hasLevels ||
    allergens.length > 0 ||
    traces.length > 0 ||
    labels.length > 0 ||
    !!ingredients ||
    vegan !== 'unknown' ||
    vegetarian !== 'unknown' ||
    palmOilFree !== 'unknown' ||
    ecoScore !== 'unknown' ||
    hasAdditives;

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

  // Персональные проверки — только когда переданы данные профиля.
  const allergenInput = Array.isArray(myAllergens) ? myAllergens : null;
  const allergenCheck = allergenInput && allergenInput.length > 0 ? matchAllergens(p, allergenInput) : null;
  const hasAnyPref = (allergenInput?.length ?? 0) > 0 || (dietPrefs?.length ?? 0) > 0;
  const offMatch =
    (allergenInput !== null || dietPrefs !== undefined) && hasAnyPref
      ? matchOffProduct(p, { allergens: allergenInput ?? [], dietPrefs: dietPrefs ?? [] })
      : null;
  const offMatchFail = offMatch?.reasons.find((r) => r.effect === 'fail');
  const offMatchTitle = offMatch ? offMatch.reasons.map((r) => r.text).join(' · ') : undefined;

  const additivesText =
    additivesCount === 0 && additives.tags.length === 0
      ? 'Без добавок'
      : `Добавки: ${additivesCount ?? additives.tags.length}${
          additives.tags.length > 0
            ? ` · ${additives.tags.slice(0, 4).join(', ')}${additives.tags.length > 4 ? '…' : ''}`
            : ''
        }`;
  const additivesTone: 'ok' | 'warn' = additivesCount === 0 && additives.tags.length === 0 ? 'ok' : 'warn';
  // Расшифровка E-кодов: известные — «E330 — Лимонная кислота», неизвестные — только код.
  const additivesDecoded = describeAdditives(additives.tags);
  const additivesDecodedShown = additivesDecoded.slice(0, ADDITIVES_DECODED_LIMIT);
  const additivesDecodedMore = additivesDecoded.length - additivesDecodedShown.length;

  return (
    <div
      data-testid="off-passport"
      data-off-passport="true"
      style={{ marginTop: 6 }}
      role="group"
      aria-label="Паспорт продукта Open Food Facts"
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
        {allergenCheck?.status === 'match' && (
          <span
            data-off="allergen-match"
            data-tone="danger"
            data-matched={allergenCheck.matched.join(',')}
            title={allergenCheck.reason}
            aria-label={allergenCheck.reason}
            style={toneChipStyle('danger')}
          >
            Аллерген: {allergenCheck.matched.map(allergenDisplayName).join(', ')}
          </span>
        )}
        {allergenCheck?.status === 'maybe_traces' && (
          <span
            data-off="allergen-traces"
            data-tone="warn"
            data-matched={allergenCheck.matched.join(',')}
            title={allergenCheck.reason}
            aria-label={allergenCheck.reason}
            style={toneChipStyle('warn')}
          >
            Следы: {allergenCheck.matched.map(allergenDisplayName).join(', ')}
          </span>
        )}
        {offMatch && (
          <span
            data-off="off-match"
            data-status={offMatch.status}
            data-tone={offMatch.status === 'match' ? 'ok' : offMatch.status === 'no-match' ? 'danger' : 'muted'}
            title={offMatchTitle}
            aria-label={offMatchTitle}
            style={{
              ...toneChipStyle(
                offMatch.status === 'match' ? 'ok' : offMatch.status === 'no-match' ? 'danger' : 'muted',
              ),
              whiteSpace: 'normal',
              maxWidth: '100%',
            }}
          >
            {offMatch.status === 'match'
              ? 'Подходит вам'
              : offMatch.status === 'no-match'
                ? offMatchFail
                  ? `Не подходит: ${offMatchFail.text}`
                  : 'Не подходит вам'
                : 'Недостаточно данных'}
          </span>
        )}
        {vegan !== 'unknown' && (
          <span
            data-off="vegan"
            data-value={vegan ? 'true' : 'false'}
            data-tone={vegan ? 'ok' : 'warn'}
            title="Метка ingredients_analysis_tags (Open Food Facts)"
            style={toneChipStyle(vegan ? 'ok' : 'warn')}
          >
            {vegan ? 'Веган' : 'Не веган'}
          </span>
        )}
        {vegetarian !== 'unknown' && (
          <span
            data-off="vegetarian"
            data-value={vegetarian ? 'true' : 'false'}
            data-tone={vegetarian ? 'ok' : 'warn'}
            title="Метка ingredients_analysis_tags (Open Food Facts)"
            style={toneChipStyle(vegetarian ? 'ok' : 'warn')}
          >
            {vegetarian ? 'Вегетарианское' : 'Не вегетарианское'}
          </span>
        )}
        {palmOilFree !== 'unknown' && (
          <span
            data-off="palm-oil"
            data-value={palmOilFree ? 'free' : 'contains'}
            data-tone={palmOilFree ? 'ok' : 'warn'}
            title="Метка ingredients_analysis_tags (Open Food Facts)"
            style={toneChipStyle(palmOilFree ? 'ok' : 'warn')}
          >
            {palmOilFree ? 'Без пальмового масла' : 'Содержит пальмовое масло'}
          </span>
        )}
        {ecoScore !== 'unknown' && (
          <span
            data-off="ecoscore"
            data-grade={ecoScore}
            title={`Eco-Score ${ecoScore.toUpperCase()} (Open Food Facts)`}
            aria-label={`Eco-Score: ${ecoScore.toUpperCase()}`}
            style={{ ...chipStyle, borderColor: NUTRI_COLOR[ecoScore] }}
          >
            Eco-Score {ecoScore.toUpperCase()}
          </span>
        )}
        {hasAdditives && (
          <span
            data-off="additives"
            data-count={additivesCount !== null ? String(additivesCount) : undefined}
            data-tone={additivesTone}
            title={
              additives.tags.length > 0
                ? `Добавки (Open Food Facts): ${additives.tags.join(', ')}`
                : 'Добавки (Open Food Facts)'
            }
            style={toneChipStyle(additivesTone)}
          >
            {additivesText}
          </span>
        )}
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

      {additivesDecodedShown.length > 0 && (
        <div
          style={lineStyle}
          data-off="additives-decoded"
          data-known={String(additivesDecoded.filter((a) => a.known).length)}
          data-unknown={String(additivesDecoded.filter((a) => !a.known).length)}
          title="Справочная расшифровка кодов E (не оценка безопасности)"
        >
          Расшифровка добавок:{' '}
          {additivesDecodedShown.map((a, i) => (
            <React.Fragment key={a.code}>
              {i > 0 ? ', ' : ''}
              <span
                data-enumber={a.code}
                data-known={a.known ? 'true' : 'false'}
                title={a.known && a.category ? `${a.name} · ${a.category}` : 'Нет в справочнике E-кодов'}
              >
                {a.known && a.name ? `${a.code} — ${a.name}` : a.code}
              </span>
            </React.Fragment>
          ))}
          {additivesDecodedMore > 0 ? ` · ещё ${additivesDecodedMore}` : ''}
        </div>
      )}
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
