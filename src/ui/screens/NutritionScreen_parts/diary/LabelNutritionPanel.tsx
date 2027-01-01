import React, { useMemo, useState } from 'react';
import {
  canScaleLabelToGrams,
  parseNutritionLabel,
  scaleLabelFieldToGrams,
  scaleLabelToGrams,
  type LabelNutrition,
} from './nutrition-label-parser';
import {
  computeNutriScore2023,
  NUTRI_SCORE_2023_FIELD_LABELS,
  type NutriScoreGrade,
} from '../../../../engines/nutri-score-2023.engine';
import { ruCount, type RuPluralForms } from '../../../../engines/ru-plural';

export interface LabelDraftView {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  fiber: number;
  barcode: string;
  confidence: number;
  basis: '100g' | 'serving' | 'unknown';
  warnings: string[];
  savedToBase: boolean;
}

export interface LabelScanProps {
  open: boolean;
  loading: boolean;
  progress: number;
  hint: string;
  error: string;
  draft: LabelDraftView | null;
  rawText: string;
  barcodeLoading: boolean;
  onCamera: () => void;
  onGallery: () => void;
  onClose: () => void;
  onFieldChange: (field: 'name' | 'kcal' | 'p' | 'f' | 'c' | 'fiber' | 'barcode', value: string) => void;
  onSaveToBase: () => void;
  onAddToDiary: () => void;
  onScanBarcode: () => void;
  onManualDraft?: () => void;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '10px 12px',
  borderRadius: 10,
  background: 'var(--surface-2, #181d26)',
  border: '1px solid rgba(255,255,255,0.08)',
  color: '#fff',
  fontSize: 16,
  outline: 'none',
  minHeight: 44,
};

const primaryBtn: React.CSSProperties = {
  flex: 1,
  padding: '12px',
  borderRadius: 12,
  border: 'none',
  cursor: 'pointer',
  background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
  color: '#000',
  fontWeight: 800,
  fontSize: 12,
  minHeight: 48,
};

const secondaryBtn: React.CSSProperties = {
  flex: 1,
  padding: '11px',
  borderRadius: 12,
  cursor: 'pointer',
  border: '1px solid rgba(255,255,255,0.10)',
  background: 'rgba(255,255,255,0.04)',
  color: 'rgba(255,255,255,0.82)',
  fontWeight: 700,
  fontSize: 12,
  minHeight: 46,
};

const LabelScanPanel: React.FC<LabelScanProps> = ({
  open,
  loading,
  progress,
  hint,
  error,
  draft,
  rawText,
  barcodeLoading,
  onCamera,
  onGallery,
  onClose,
  onFieldChange,
  onSaveToBase,
  onAddToDiary,
  onScanBarcode,
  onManualDraft,
}) => {
  if (!open) return null;
  const pct = Math.max(0, Math.min(100, Math.round(progress <= 1 ? progress * 100 : progress)));
  return (
    <div
      className="nd-label-panel"
      style={{
        padding: 14,
        borderRadius: 16,
        background: 'linear-gradient(135deg, rgba(0,230,138,0.07), rgba(0,200,160,0.02))',
        border: '1px solid rgba(0,230,138,0.18)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <span
          style={{
            width: 30,
            height: 30,
            borderRadius: 9,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,230,138,0.14)',
            fontSize: 15,
          }}
        >
          🏷
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#00e68a' }}>КБЖУ с упаковки</div>
          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.45)', marginTop: 1 }}>
            камера → распознавание → база продуктов
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть распознавание упаковки"
          className="nd-label-close"
          style={{
            minWidth: 44,
            minHeight: 44,
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.08)',
            background: 'rgba(255,255,255,0.04)',
            color: 'rgba(255,255,255,0.7)',
            fontSize: 16,
            cursor: 'pointer',
          }}
        >
          ✕
        </button>
      </div>

      {!draft && (
        <>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.62)', lineHeight: 1.45, marginBottom: 10 }}>
            Сфотографируйте блок «Пищевая ценность» на упаковке. Значения распознаются на 100 г и сразу сохраняются в
            вашу базу продуктов. Если OCR не разберёт блик или мелкий шрифт — цифры прочитает нейросеть.
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={onCamera}
              disabled={loading}
              aria-label="Снять упаковку камерой"
              className="nd-label-camera"
              style={{ ...primaryBtn, opacity: loading ? 0.6 : 1 }}
            >
              {loading ? '⏳ Распознаём…' : '📷 Снять камерой'}
            </button>
            <button
              type="button"
              onClick={onGallery}
              disabled={loading}
              aria-label="Выбрать фото упаковки из галереи"
              className="nd-label-gallery"
              style={{ ...secondaryBtn, opacity: loading ? 0.6 : 1 }}
            >
              🖼 Галерея
            </button>
          </div>
          {loading && (
            <div style={{ marginTop: 10 }}>
              <div style={{ height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${Math.max(4, pct)}%`,
                    height: '100%',
                    borderRadius: 999,
                    background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                    transition: 'width 0.25s ease',
                  }}
                />
              </div>
              <div style={{ marginTop: 6, fontSize: 10, color: 'rgba(255,255,255,0.6)', textAlign: 'center' }}>
                {hint || 'Готовим распознавание…'}
              </div>
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="nd-label-err"
              style={{
                marginTop: 10,
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(239,68,68,0.10)',
                border: '1px solid rgba(239,68,68,0.28)',
                color: '#fca5a5',
                fontSize: 11,
                lineHeight: 1.4,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <span>{error}</span>
              {onManualDraft && (
                <button
                  type="button"
                  onClick={onManualDraft}
                  style={{
                    minHeight: 44,
                    padding: '8px 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(255,255,255,0.18)',
                    background: 'rgba(255,255,255,0.08)',
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  ✏️ Заполнить вручную
                </button>
              )}
            </div>
          )}
          {rawText && (
            <details
              className="nd-label-raw"
              style={{
                marginTop: 8,
                padding: '8px 10px',
                borderRadius: 10,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid rgba(255,255,255,0.06)',
                color: 'rgba(255,255,255,0.6)',
                fontSize: 11,
              }}
            >
              <summary style={{ cursor: 'pointer', color: 'rgba(255,255,255,0.8)' }}>
                Распознанный текст (для проверки)
              </summary>
              <pre
                style={{
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  marginTop: 6,
                  maxHeight: 140,
                  overflowY: 'auto',
                }}
              >
                {rawText.slice(0, 1800)}
              </pre>
            </details>
          )}
        </>
      )}

      {draft && (
        <div className="nd-label-draft">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: 9,
                fontWeight: 800,
                padding: '3px 8px',
                borderRadius: 999,
                background: 'rgba(0,230,138,0.12)',
                color: '#00e68a',
                border: '1px solid rgba(0,230,138,0.22)',
              }}
            >
              {draft.savedToBase ? '✓ сохранено в базу' : 'готово к сохранению'}
            </span>
            <span
              style={{
                fontSize: 9,
                padding: '3px 8px',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.05)',
                color: 'rgba(255,255,255,0.55)',
              }}
            >
              точность {Math.round(draft.confidence * 100)}%
            </span>
            {draft.basis === 'serving' && <span style={{ fontSize: 9, color: '#fbbf24' }}>пересчитано с порции</span>}
          </div>

          <input
            value={draft.name}
            onChange={(e) => onFieldChange('name', e.target.value)}
            aria-label="Название продукта с упаковки"
            className="nd-label-name"
            style={{ ...inputStyle, marginBottom: 8 }}
          />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 5, marginBottom: 8 }}>
            {(
              [
                { key: 'kcal', label: 'Ккал', value: draft.kcal },
                { key: 'p', label: 'Б', value: draft.p },
                { key: 'f', label: 'Ж', value: draft.f },
                { key: 'c', label: 'У', value: draft.c },
                { key: 'fiber', label: 'Клетч.', value: draft.fiber },
              ] as const
            ).map((field) => (
              <div key={field.key}>
                <div
                  style={{
                    fontSize: 9,
                    color: 'rgba(255,255,255,0.5)',
                    marginBottom: 3,
                    textAlign: 'center',
                    fontWeight: 600,
                  }}
                >
                  {field.label}
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  value={field.value}
                  onChange={(e) => onFieldChange(field.key, e.target.value)}
                  aria-label={field.label}
                  className={`nd-label-${field.key}`}
                  style={{ ...inputStyle, padding: '8px 4px', textAlign: 'center', fontSize: 14 }}
                />
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <input
              value={draft.barcode}
              onChange={(e) => onFieldChange('barcode', e.target.value)}
              inputMode="numeric"
              placeholder="Штрихкод упаковки (необязательно)"
              aria-label="Штрихкод упаковки"
              className="nd-label-barcode"
              style={{ ...inputStyle, flex: 1, fontSize: 13 }}
            />
            <button
              type="button"
              onClick={onScanBarcode}
              disabled={barcodeLoading}
              aria-label="Сканировать штрихкод упаковки"
              className="nd-label-scan"
              style={{
                minWidth: 48,
                minHeight: 44,
                borderRadius: 10,
                border: '1px solid rgba(0,230,138,0.25)',
                background: 'rgba(0,230,138,0.08)',
                color: '#00e68a',
                fontSize: 16,
                cursor: barcodeLoading ? 'wait' : 'pointer',
              }}
            >
              {barcodeLoading ? '⏳' : '📷'}
            </button>
          </div>
          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.4)', marginTop: -3, marginBottom: 8 }}>
            Со штрихкодом продукт сразу находится сканером — даже без интернета.
          </div>

          {draft.warnings.length > 0 && (
            <div
              style={{
                marginBottom: 8,
                padding: '8px 10px',
                borderRadius: 10,
                background: 'rgba(245,158,11,0.08)',
                border: '1px solid rgba(245,158,11,0.20)',
                color: '#fbbf24',
                fontSize: 10,
                lineHeight: 1.45,
              }}
            >
              {draft.warnings.map((warning, index) => (
                <div key={index}>⚠ {warning}</div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <button
              type="button"
              onClick={onSaveToBase}
              aria-label="Сохранить продукт в базу"
              className="nd-label-save"
              style={primaryBtn}
            >
              💾 {draft.savedToBase ? 'Обновить в базе' : 'Сохранить в базу'}
            </button>
            {/* FIX button-audit: подпись «В дневник» врала — обработчик кладёт
                продукт только в очередь, сохранение делает пользователь. */}
            <button
              type="button"
              onClick={onAddToDiary}
              aria-label="Добавить продукт в очередь"
              className="nd-label-add"
              style={secondaryBtn}
            >
              ➕ В очередь
            </button>
          </div>

          <button
            type="button"
            onClick={onCamera}
            disabled={loading}
            aria-label="Переснять упаковку"
            className="nd-label-retake"
            style={{ width: '100%', ...secondaryBtn, opacity: loading ? 0.6 : 1 }}
          >
            {loading ? '⏳ Распознаём…' : '📷 Переснять упаковку'}
          </button>

          {rawText && (
            <details
              className="nd-label-raw"
              style={{
                marginTop: 8,
                padding: '8px 10px',
                borderRadius: 10,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid rgba(255,255,255,0.06)',
                color: 'rgba(255,255,255,0.6)',
                fontSize: 11,
              }}
            >
              <summary style={{ cursor: 'pointer', color: 'rgba(255,255,255,0.8)' }}>
                Распознанный текст (для проверки)
              </summary>
              <pre
                style={{
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  marginTop: 6,
                  maxHeight: 140,
                  overflowY: 'auto',
                }}
              >
                {rawText.slice(0, 1800)}
              </pre>
            </details>
          )}
        </div>
      )}

      {error && draft && (
        <div
          role="alert"
          className="nd-label-err"
          style={{
            marginTop: 8,
            padding: '9px 11px',
            borderRadius: 10,
            background: 'rgba(239,68,68,0.10)',
            border: '1px solid rgba(239,68,68,0.28)',
            color: '#fca5a5',
            fontSize: 11,
          }}
        >
          {error}
        </div>
      )}
    </div>
  );
};

// ─── Вставка текста этикетки → таблица «Пищевая ценность» → КБЖУ формы ──

export interface LabelNutritionApplyMacros {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
}

export interface LabelNutritionImportProps {
  /**
   * Подставить КБЖУ в форму рецепта: значения на 100 г (если база этикетки
   * пересчитывается) либо как на этикетке, когда база/масса порции неизвестны.
   */
  onApply: (macros: LabelNutritionApplyMacros) => void;
  /** Начальный текст этикетки (например, из OCR или теста). */
  initialText?: string;
}

export type LabelNutritionPanelProps = LabelScanProps | LabelNutritionImportProps;

type LabelFieldKey = 'kcal' | 'protein' | 'fat' | 'carbs' | 'satFat' | 'sugar' | 'salt';

const LABEL_ROWS: ReadonlyArray<{ key: LabelFieldKey; label: string; unit: string }> = [
  { key: 'kcal', label: 'Калорийность', unit: 'ккал' },
  { key: 'protein', label: 'Белки', unit: 'г' },
  { key: 'fat', label: 'Жиры', unit: 'г' },
  { key: 'carbs', label: 'Углеводы', unit: 'г' },
  { key: 'satFat', label: 'Насыщенные жиры', unit: 'г' },
  { key: 'sugar', label: 'Сахар', unit: 'г' },
  { key: 'salt', label: 'Соль', unit: 'г' },
];

const CORE_LABEL_KEYS: readonly LabelFieldKey[] = ['kcal', 'protein', 'fat', 'carbs'];

function roundTo1(value: number): number {
  return Math.round(value * 10) / 10;
}

function formatLabelValue(value: number | undefined, kcal: boolean): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  const rounded = kcal ? Math.round(value) : Math.round(value * 100) / 100;
  return String(rounded);
}

function labelBasisNote(label: LabelNutrition): { note: string; per100g: boolean } {
  if (label.basis === '100g') return { note: 'На 100 г', per100g: true };
  if (label.basis === 'portion' && (label.portionGrams ?? 0) > 0) {
    return { note: `На порцию ${label.portionGrams} г — пересчитано на 100 г`, per100g: true };
  }
  if (label.basis === 'portion') {
    return { note: 'На порцию — масса порции не указана, значения как на этикетке', per100g: false };
  }
  return { note: 'База не указана — значения как на этикетке', per100g: false };
}

const labelPastePanelStyle: React.CSSProperties = {
  padding: 12,
  borderRadius: 14,
  background: 'var(--card-bg)',
  border: '1px solid var(--border)',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
};

const labelPasteTextareaStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '10px 12px',
  borderRadius: 10,
  background: 'var(--input-bg)',
  border: '1px solid var(--input-border)',
  color: 'var(--text)',
  fontSize: 12,
  lineHeight: 1.4,
  resize: 'vertical',
  minHeight: 76,
  outline: 'none',
};

const RU_SCORE_FORMS: RuPluralForms = ['балл', 'балла', 'баллов'];

/** Бейдж Nutri-Score: только токены темы, без сырых цветов и градиентов. */
const NUTRI_SCORE_BADGE_STYLE: Record<NutriScoreGrade, React.CSSProperties> = {
  A: { color: 'var(--ok)', background: 'var(--ok-soft)', border: '1px solid var(--ok)' },
  B: { color: 'var(--info)', background: 'var(--info-soft)', border: '1px solid var(--info)' },
  C: { color: 'var(--warn)', background: 'var(--warn-soft)', border: '1px solid var(--warn)' },
  D: { color: 'var(--danger)', background: 'var(--danger-soft)', border: '1px solid var(--danger)' },
  E: { color: 'var(--surface-1)', background: 'var(--danger)', border: '1px solid var(--danger)' },
};

const LabelNutritionPastePanel: React.FC<LabelNutritionImportProps> = ({ onApply, initialText = '' }) => {
  const [text, setText] = useState(initialText);
  const parsed = useMemo(() => parseNutritionLabel(text), [text]);
  const hasText = text.trim().length > 0;
  const hasAnyValue = LABEL_ROWS.some((row) => parsed[row.key] !== undefined);
  const scalable = canScaleLabelToGrams(parsed);
  const canApply = hasAnyValue && (scalable || CORE_LABEL_KEYS.some((key) => parsed[key] !== undefined));
  const basisInfo = labelBasisNote(parsed);
  // Nutri-Score считается только для честной базы «на 100 г»: для порции/неизвестной
  // базы значения на этикетке не сопоставимы с таблицей на 100 г.
  const nutriScore = useMemo(
    () =>
      parsed.basis === '100g'
        ? computeNutriScore2023({
            kcal: parsed.kcal,
            sugarsG: parsed.sugar,
            satFatG: parsed.satFat,
            saltG: parsed.salt,
            proteinG: parsed.protein,
            fiberG: parsed.fiber,
            fruitsVegNutsPct: parsed.fruitsVegNutsPct,
          })
        : null,
    [parsed],
  );

  const displayValue = (key: LabelFieldKey): number | undefined => {
    const rawValue = parsed[key];
    if (rawValue === undefined) return undefined;
    return basisInfo.per100g ? scaleLabelFieldToGrams(rawValue, parsed, 100) : rawValue;
  };

  const handleApply = (): void => {
    if (!canApply) return;
    if (scalable) {
      onApply(scaleLabelToGrams(parsed, 100));
      return;
    }
    onApply({
      kcal: Math.round(parsed.kcal ?? 0),
      protein: roundTo1(parsed.protein ?? 0),
      fat: roundTo1(parsed.fat ?? 0),
      carbs: roundTo1(parsed.carbs ?? 0),
    });
  };

  return (
    <div className="label-nut-panel" style={labelPastePanelStyle}>
      <textarea
        className="label-nut-input"
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label="Текст этикетки Пищевая ценность"
        placeholder={'Вставьте строки с этикетки:\nБелки 12 г\nЖиры 3,2 г\nУглеводы 14 г\nКалорийность 210 ккал'}
        rows={4}
        style={labelPasteTextareaStyle}
      />

      {hasText && !hasAnyValue && (
        <div
          role="alert"
          className="label-nut-empty"
          style={{
            fontSize: 11,
            lineHeight: 1.4,
            color: 'var(--danger)',
            background: 'var(--danger-dim)',
            border: '1px solid var(--danger)',
            borderRadius: 9,
            padding: '8px 10px',
          }}
        >
          Не удалось распознать пищевую ценность. Вставьте строки вида «Белки 12 г», «Жиры 3,2 г», «Углеводы 14 г»,
          «Калорийность 210 ккал» или «Энергетическая ценность 880 кДж».
        </div>
      )}

      {hasText && hasAnyValue && (
        <div className="label-nut-preview" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="label-nut-basis" style={{ fontSize: 11, lineHeight: 1.4, color: 'var(--text-muted)' }}>
            {basisInfo.note}
          </div>
          <table
            className="label-nut-table"
            aria-label="Пищевая ценность"
            style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, color: 'var(--text)' }}
          >
            <caption
              className="label-nut-caption"
              style={{
                captionSide: 'top',
                textAlign: 'left',
                fontSize: 12,
                fontWeight: 800,
                color: 'var(--text)',
                paddingBottom: 4,
              }}
            >
              Пищевая ценность
            </caption>
            <tbody>
              {LABEL_ROWS.map((row) => {
                const value = displayValue(row.key);
                return (
                  <tr key={row.key} className={`label-nut-row label-nut-row-${row.key}`}>
                    <th
                      scope="row"
                      style={{
                        textAlign: 'left',
                        fontWeight: 600,
                        padding: '6px 4px',
                        borderBottom: '1px solid var(--border)',
                        color: 'var(--text)',
                      }}
                    >
                      {row.label}
                    </th>
                    <td
                      className="label-nut-value"
                      style={{
                        textAlign: 'right',
                        fontWeight: 700,
                        padding: '6px 4px',
                        borderBottom: '1px solid var(--border)',
                        color: row.key === 'kcal' ? 'var(--accent)' : 'var(--text)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatLabelValue(value, row.key === 'kcal')}
                      {value !== undefined ? ` ${row.unit}` : ''}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {hasAnyValue && parsed.basis === '100g' && nutriScore && (
        <section
          className="label-nut-ns"
          data-nutri-score={nutriScore.grade ?? 'insufficient'}
          aria-label="Nutri-Score (ориентир)"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--surface-2)',
            border: '1px solid var(--border)',
          }}
        >
          <div className="label-nut-ns-title" style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)' }}>
            Nutri-Score (ориентир)
          </div>
          {nutriScore.grade !== null && nutriScore.score !== null ? (
            <>
              <div
                className="label-nut-ns-row"
                style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
              >
                <span
                  className={`label-nut-ns-badge label-nut-ns-grade-${nutriScore.grade.toLowerCase()}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 10px',
                    borderRadius: 10,
                    fontWeight: 900,
                    ...NUTRI_SCORE_BADGE_STYLE[nutriScore.grade],
                  }}
                >
                  <span className="label-nut-ns-letter" style={{ fontSize: 16, lineHeight: 1.1 }}>
                    {nutriScore.grade}
                  </span>
                  <span className="label-nut-ns-score" style={{ fontSize: 11, fontWeight: 700 }}>
                    {ruCount(nutriScore.score, RU_SCORE_FORMS)}
                  </span>
                </span>
                {nutriScore.energyFromKcal && (
                  <span className="label-nut-ns-conv" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    Энергия пересчитана из ккал (×4,184)
                  </span>
                )}
              </div>
              <p
                className="label-nut-ns-note"
                style={{ margin: 0, fontSize: 10, lineHeight: 1.45, color: 'var(--text-muted)' }}
              >
                {nutriScore.note}
              </p>
            </>
          ) : (
            <div
              className="label-nut-ns-missing"
              role="status"
              style={{ display: 'flex', flexDirection: 'column', gap: 3 }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>
                Недостаточно данных для Nutri-Score
              </span>
              {nutriScore.missing.length > 0 && (
                <span style={{ fontSize: 10, lineHeight: 1.45, color: 'var(--text-muted)' }}>
                  Не хватает: {nutriScore.missing.map((field) => NUTRI_SCORE_2023_FIELD_LABELS[field]).join(', ')}.
                </span>
              )}
            </div>
          )}
        </section>
      )}

      <button
        type="button"
        className="label-nut-apply"
        onClick={handleApply}
        disabled={!canApply}
        style={{
          minHeight: 44,
          padding: '10px 12px',
          borderRadius: 11,
          border: '1px solid var(--accent)',
          background: canApply ? 'var(--accent-dim)' : 'var(--input-bg)',
          color: canApply ? 'var(--accent)' : 'var(--text-muted)',
          fontSize: 12,
          fontWeight: 800,
          cursor: canApply ? 'pointer' : 'not-allowed',
          opacity: canApply ? 1 : 0.6,
        }}
      >
        Подставить КБЖУ
      </button>

      {hasAnyValue && (
        <div className="label-nut-hint" style={{ fontSize: 10, lineHeight: 1.4, color: 'var(--text-muted)' }}>
          {scalable
            ? 'В КБЖУ рецепта подставятся значения на 100 г.'
            : 'Масса для пересчёта не задана — подставятся значения как на этикетке.'}
        </div>
      )}
    </div>
  );
};

function isLabelImportProps(props: LabelNutritionPanelProps): props is LabelNutritionImportProps {
  return 'onApply' in props;
}

/**
 * Два режима в одном компоненте:
 *  - OCR-сканирование упаковки (`open`, `loading`, `draft`, …) — прежний экран;
 *  - вставка текста этикетки (`onApply`) — таблица «Пищевая ценность» и кнопка
 *    «Подставить КБЖУ» (используется в форме создания рецепта).
 */
export const LabelNutritionPanel: React.FC<LabelNutritionPanelProps> = (props) => {
  if (isLabelImportProps(props)) return <LabelNutritionPastePanel {...props} />;
  return <LabelScanPanel {...props} />;
};
