import React, { useEffect, useState } from 'react';
import { saveUserRecipe, deleteUserRecipe, recipeKey, RecipeStorageError, type UserRecipeRecord } from './user-recipes';
import { DIARY_SAVE_FAILED_TOAST } from './diary-save-toast';
import {
  IngredientRowsEditor,
  componentsToIngredientRows,
  emptyIngredientRow,
  rowsToComponents,
  rowsToIngredientLines,
  sumIngredientComponents,
  type IngredientRowDraft,
} from './IngredientRowsEditor';
import { componentsFromIngredientLines } from './recipe-to-diary';
import { LabelNutritionPanel } from './LabelNutritionPanel';
import {
  buildRecipeDraftFromSchema,
  parseRecipeImport,
  type SchemaRecipe,
} from '../../../../engines/studios/recipe-import.engine';

interface RecipeCreateModalProps {
  open: boolean;
  onClose: () => void;
  /** Созданный рецепт уже сохранён в обе базы пользовательских рецептов. */
  onSaved?: (recipe: UserRecipeRecord) => void;
  /** Куда попадёт рецепт по умолчанию (breakfast/lunch/dinner/snack). */
  defaultMeal?: string;
  /** Подставить название, например из строки поиска. */
  initialName?: string;
  /** Открыть на редактирование существующего рецепта. */
  initialRecipe?: UserRecipeRecord | null;
}

const MEALS: Array<{ id: string; label: string; icon: string }> = [
  { id: 'breakfast', label: 'Завтрак', icon: '🌅' },
  { id: 'lunch', label: 'Обед', icon: '☀️' },
  { id: 'dinner', label: 'Ужин', icon: '🌙' },
  { id: 'snack', label: 'Перекус', icon: '🍿' },
];

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '12px 14px',
  borderRadius: 12,
  background: 'var(--surface-2, #181d26)',
  border: '1px solid rgba(255,255,255,0.07)',
  color: '#fff',
  fontSize: 14,
  boxSizing: 'border-box',
  outline: 'none',
};

const labelStyle: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  color: 'rgba(255,255,255,0.6)',
  marginBottom: 4,
  letterSpacing: 0.4,
  textTransform: 'uppercase',
};

/**
 * Создание своего рецепта — та же функция, что в «Кухне», но доступная прямо
 * из дневника: заполнил название/состав/КБЖУ и сразу добавляешь блюдо в приём.
 * Рецепт сохраняется в оба пользовательских хранилища (Кухня + планировщик).
 */
export const RecipeCreateModal: React.FC<RecipeCreateModalProps> = ({
  open,
  onClose,
  onSaved,
  defaultMeal = 'lunch',
  initialName = '',
  initialRecipe = null,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [meal, setMeal] = useState(defaultMeal);
  const [prepTime, setPrepTime] = useState(10);
  const [ingredientRows, setIngredientRows] = useState<IngredientRowDraft[]>([emptyIngredientRow()]);
  const [instructions, setInstructions] = useState('');
  const [kcal, setKcal] = useState(0);
  const [protein, setProtein] = useState(0);
  const [fat, setFat] = useState(0);
  const [carbs, setCarbs] = useState(0);
  const [tags, setTags] = useState('');
  const [error, setError] = useState('');
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [importRecipe, setImportRecipe] = useState<SchemaRecipe | null>(null);
  const [importTotalBasis, setImportTotalBasis] = useState(false);
  const [importNotice, setImportNotice] = useState('');

  // Каждое открытие: либо чистая форма (с названием из поиска), либо
  // заполненная карточка существующего рецепта — состав уже с КБЖУ.
  useEffect(() => {
    if (!open) return;
    if (initialRecipe) {
      const saved = initialRecipe;
      setName(saved.name || '');
      setDescription(saved.description || '');
      setMeal(saved.meal || defaultMeal || 'lunch');
      setPrepTime(saved.prepTimeMin ?? 10);
      const rows =
        saved.ingredientRows && saved.ingredientRows.length > 0
          ? componentsToIngredientRows(saved.ingredientRows)
          : componentsToIngredientRows(componentsFromIngredientLines(saved.ingredients || []));
      setIngredientRows(rows.length > 0 ? rows : [emptyIngredientRow()]);
      setInstructions((saved.instructions || []).join('\n'));
      setKcal(saved.kcal || 0);
      setProtein(saved.protein || 0);
      setFat(saved.fat || 0);
      setCarbs(saved.carbs || 0);
      setTags((saved.tags || []).join(', '));
      setError('');
      setImportText('');
      setImportError('');
      setImportRecipe(null);
      setImportTotalBasis(false);
      setImportNotice('');
      return;
    }
    setName(initialName || '');
    setDescription('');
    setMeal(defaultMeal || 'lunch');
    setPrepTime(10);
    setIngredientRows([emptyIngredientRow()]);
    setInstructions('');
    setKcal(0);
    setProtein(0);
    setFat(0);
    setCarbs(0);
    setTags('');
    setError('');
    setImportText('');
    setImportError('');
    setImportRecipe(null);
    setImportTotalBasis(false);
    setImportNotice('');
  }, [open, defaultMeal, initialName, initialRecipe]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const importDraft = importRecipe
    ? buildRecipeDraftFromSchema(importRecipe, undefined, importTotalBasis ? 'total' : 'serving')
    : null;

  const parseImport = () => {
    const result = parseRecipeImport(importText);
    if (!result.ok || !result.recipe) {
      setImportRecipe(null);
      setImportNotice('');
      setImportError(result.errors.length > 0 ? result.errors.join(' ') : 'Не удалось разобрать рецепт');
      return;
    }
    setImportRecipe(result.recipe);
    setImportTotalBasis(false);
    setImportError('');
    setImportNotice('');
  };

  const applyImportDraft = () => {
    if (!importDraft) return;
    setName(importDraft.name);
    if (importDraft.description) setDescription(importDraft.description);
    if (importDraft.prepTimeMin > 0) setPrepTime(importDraft.prepTimeMin);
    if (importDraft.ingredients.length > 0) {
      setIngredientRows(
        importDraft.ingredients.map((item) => ({
          name: item.name,
          grams: item.grams !== null ? String(item.grams) : '',
          kcal: '',
          protein: '',
          fat: '',
          carbs: '',
        })),
      );
    }
    if (importDraft.instructions.length > 0) setInstructions(importDraft.instructions.join('\n'));
    if (importDraft.hasNutrition) {
      setKcal(importDraft.kcal);
      setProtein(importDraft.protein);
      setFat(importDraft.fat);
      setCarbs(importDraft.carbs);
    }
    if (importDraft.tags.length > 0) setTags(importDraft.tags.join(', '));
    setError('');
    setImportNotice(
      importDraft.hasNutrition
        ? 'Форма заполнена из JSON-LD — проверьте состав и нажмите «Сохранить рецепт».'
        : 'Форма заполнена из JSON-LD; КБЖУ в источнике не указано — впишите его вручную или из этикетки.',
    );
  };

  const macro = (label: string, value: string, set: (v: number) => void) => (
    <input
      type="number"
      inputMode="decimal"
      value={value === '0' ? '' : value}
      onChange={(e) => set(Math.max(0, Number.parseFloat(e.target.value) || 0))}
      aria-label={label}
      placeholder="0"
      style={{ ...inputStyle, textAlign: 'center', padding: '10px 6px' }}
    />
  );

  const save = () => {
    if (!name.trim()) {
      setError('Укажите название рецепта');
      return;
    }
    // Состав с КБЖУ — источник истины: если по ингредиентам что-то посчитано,
    // итог берём из суммы (так правка одного продукта сразу меняет калорийность).
    const components = rowsToComponents(ingredientRows);
    const totals = sumIngredientComponents(components);
    const finalKcal = totals.kcal > 0 ? Math.round(totals.kcal) : kcal;
    if (!(finalKcal > 0)) {
      setError('Укажите калорийность рецепта или КБЖУ ингредиентов — иначе блюдо не попадёт в расчёт');
      return;
    }
    // FIX (аудит NUT-37): сначала пишем новую запись, старую удаляем только после
    // успеха. Раньше переименование удаляло рецепт до записи — при квоте
    // пользователь терял блюдо и получал «ошибку сохранения».
    let recipe: UserRecipeRecord;
    try {
      recipe = saveUserRecipe({
        name,
        description,
        meal,
        prepTimeMin: prepTime,
        ingredients: rowsToIngredientLines(ingredientRows),
        ingredientRows: components,
        instructions,
        kcal: finalKcal,
        protein: totals.p > 0 ? Math.round(totals.p * 10) / 10 : protein,
        fat: totals.f > 0 ? Math.round(totals.f * 10) / 10 : fat,
        carbs: totals.c > 0 ? Math.round(totals.c * 10) / 10 : carbs,
        tags,
      });
    } catch (error) {
      if (!(error instanceof RecipeStorageError)) throw error;
      // Форму не закрываем и не зовём onSaved: рецепт не сохранился.
      setError(DIARY_SAVE_FAILED_TOAST);
      return;
    }
    // Переименование: новая запись уже на диске — теперь можно убрать старую.
    // Если удаление не легло (квота), дубль безопаснее потери рецепта.
    if (initialRecipe && recipeKey(initialRecipe.name) !== recipeKey(name)) {
      try {
        deleteUserRecipe({ id: initialRecipe.id, name: initialRecipe.name });
      } catch {
        /* старая запись останется; новая сохранена */
      }
    }
    onSaved?.(recipe);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={initialRecipe ? 'Изменить рецепт' : 'Создать рецепт'}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 320,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.72)',
        padding: 12,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 440,
          maxHeight: '88vh',
          overflowY: 'auto',
          padding: 16,
          borderRadius: 18,
          background: 'var(--surface-1, #12161d)',
          border: '1px solid rgba(0,230,138,0.14)',
          boxShadow: '0 20px 40px rgba(0,0,0,0.45)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 14,
            }}
          >
            🍳
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>
              {initialRecipe ? 'Изменить рецепт' : 'Создать рецепт'}
            </div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)' }}>
              {initialRecipe ? 'Изменения сохранятся в Кухню и в планировщик' : 'Сохранится в Кухню и в планировщик'}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть создание рецепта"
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'rgba(255,255,255,0.04)',
              color: 'rgba(255,255,255,0.6)',
              cursor: 'pointer',
              fontSize: 14,
            }}
          >
            ✕
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <div style={labelStyle}>Название</div>
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              aria-label="Название рецепта"
              placeholder="Например: Овсяноблин Power"
              style={inputStyle}
            />
          </div>

          <div>
            <div style={labelStyle}>Описание (необязательно)</div>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              aria-label="Описание рецепта"
              placeholder="Чем полезен, когда есть, на что заменить…"
              rows={2}
              style={{ ...inputStyle, resize: 'vertical', minHeight: 50, fontSize: 12 }}
            />
          </div>

          <div
            className="recipe-import-block"
            style={{
              padding: 10,
              borderRadius: 12,
              border: '1px dashed var(--border)',
              background: 'var(--card-bg)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={labelStyle}>Вставить из JSON-LD/HTML (schema.org)</div>
            <textarea
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value);
                setImportError('');
                setImportNotice('');
              }}
              aria-label="JSON-LD или HTML рецепта"
              placeholder="Вставьте JSON-LD, HTML страницы рецепта или JSON с @type Recipe"
              rows={3}
              className="recipe-import-input"
              style={{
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
                minHeight: 64,
                outline: 'none',
              }}
            />
            <button
              type="button"
              onClick={parseImport}
              aria-label="Разобрать рецепт из JSON-LD или HTML"
              className="recipe-import-parse"
              style={{
                minHeight: 44,
                padding: '8px 12px',
                borderRadius: 10,
                border: '1px solid var(--accent)',
                background: 'var(--accent-dim)',
                color: 'var(--accent)',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              Разобрать
            </button>
            {importError && (
              <div
                role="alert"
                className="recipe-import-error"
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
                {importError}
              </div>
            )}
            {importDraft && (
              <div
                className="recipe-import-preview"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  padding: 10,
                  borderRadius: 10,
                  background: 'var(--card-bg)',
                  border: '1px solid var(--border)',
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{importDraft.name}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                    {[
                      importDraft.servings > 0 ? `Выход: ${importDraft.servings} порц.` : '',
                      importDraft.prepTimeMin > 0 ? `Время: ${importDraft.prepTimeMin} мин` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Выход и время не указаны'}
                  </div>
                </div>
                {importDraft.description && (
                  <div style={{ fontSize: 11, lineHeight: 1.4, color: 'var(--text-muted)' }}>
                    {importDraft.description}
                  </div>
                )}
                <div>
                  <div style={labelStyle}>КБЖУ на порцию</div>
                  {importDraft.hasNutrition ? (
                    <>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>
                        {importDraft.kcal} ккал · Б {importDraft.protein} · Ж {importDraft.fat} · У {importDraft.carbs}
                      </div>
                      {importDraft.servings > 1 && (
                        <button
                          type="button"
                          aria-pressed={importTotalBasis}
                          onClick={() => setImportTotalBasis((value) => !value)}
                          className="recipe-import-basis"
                          style={{
                            marginTop: 6,
                            minHeight: 44,
                            padding: '8px 12px',
                            borderRadius: 10,
                            border: '1px solid var(--border)',
                            background: importTotalBasis ? 'var(--accent-dim)' : 'var(--input-bg)',
                            color: importTotalBasis ? 'var(--accent)' : 'var(--text)',
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {importTotalBasis
                            ? `КБЖУ на всё блюдо (÷ ${importDraft.servings}) — нажмите, чтобы считать на порцию`
                            : `КБЖУ в источнике на всё блюдо (÷ ${importDraft.servings})`}
                        </button>
                      )}
                    </>
                  ) : (
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      КБЖУ в источнике не указано — поля КБЖУ не изменятся.
                    </div>
                  )}
                </div>
                <div>
                  <div style={labelStyle}>Ингредиенты из источника</div>
                  <ul
                    className="recipe-import-ingredients"
                    style={{ margin: 0, paddingLeft: 18, fontSize: 11, lineHeight: 1.5, color: 'var(--text)' }}
                  >
                    {importDraft.ingredients.map((item, index) => (
                      <li key={`${index}-${item.raw}`}>{item.raw}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div style={labelStyle}>Шаги из источника</div>
                  {importDraft.instructions.length > 0 ? (
                    <ol
                      className="recipe-import-steps"
                      style={{ margin: 0, paddingLeft: 18, fontSize: 11, lineHeight: 1.5, color: 'var(--text)' }}
                    >
                      {importDraft.instructions.map((step, index) => (
                        <li key={index}>{step}</li>
                      ))}
                    </ol>
                  ) : (
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Шаги не указаны</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={applyImportDraft}
                  aria-label="Заполнить форму из импорта"
                  className="recipe-import-apply"
                  style={{
                    minHeight: 44,
                    padding: '10px 12px',
                    borderRadius: 11,
                    border: '1px solid var(--accent)',
                    background: 'var(--accent-dim)',
                    color: 'var(--accent)',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  Заполнить форму
                </button>
              </div>
            )}
            {importNotice && (
              <div
                role="status"
                className="recipe-import-notice"
                style={{ fontSize: 11, lineHeight: 1.4, color: 'var(--accent)' }}
              >
                {importNotice}
              </div>
            )}
          </div>

          <div>
            <div style={labelStyle}>Приём</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {MEALS.map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMeal(m.id)}
                  aria-pressed={meal === m.id}
                  style={{
                    minHeight: 44,
                    padding: '8px 12px',
                    borderRadius: 10,
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 700,
                    border: meal === m.id ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.07)',
                    background: meal === m.id ? 'rgba(0,230,138,0.14)' : 'var(--surface-2, #181d26)',
                    color: meal === m.id ? '#00e68a' : 'rgba(255,255,255,0.65)',
                  }}
                >
                  {m.icon} {m.label}
                </button>
              ))}
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginLeft: 'auto' }}>
                <input
                  type="number"
                  min={0}
                  value={prepTime}
                  onChange={(e) => setPrepTime(Math.max(0, Number.parseInt(e.target.value, 10) || 0))}
                  aria-label="Время готовки"
                  style={{ ...inputStyle, width: 64, padding: '8px 6px', textAlign: 'center' }}
                />
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }}>мин</span>
              </div>
            </div>
          </div>

          <div>
            <div style={labelStyle}>КБЖУ из этикетки</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 6, lineHeight: 1.4 }}>
              Вставьте текст «Пищевая ценность» с упаковки — таблица пересчитает значения на 100 г и подставит их в поля
              КБЖУ.
            </div>
            <LabelNutritionPanel
              onApply={(macros) => {
                setKcal(macros.kcal);
                setProtein(macros.protein);
                setFat(macros.fat);
                setCarbs(macros.carbs);
                setError('');
              }}
            />
          </div>

          <div>
            <div style={labelStyle}>КБЖУ на порцию</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6 }}>
              {[
                { l: 'Ккал', v: String(kcal), s: setKcal, c: '#00e68a' },
                { l: 'Белки', v: String(protein), s: setProtein, c: '#60a5fa' },
                { l: 'Жиры', v: String(fat), s: setFat, c: '#fbbf24' },
                { l: 'Углеводы', v: String(carbs), s: setCarbs, c: '#fb923c' },
              ].map((m) => (
                <div
                  key={m.l}
                  style={{
                    textAlign: 'center',
                    background: 'var(--surface-2, #181d26)',
                    borderRadius: 12,
                    padding: '8px 4px',
                    border: `1px solid ${m.c}18`,
                  }}
                >
                  {macro(m.l, m.v, m.s)}
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: 'rgba(255,255,255,0.45)',
                      marginTop: 4,
                      letterSpacing: 0.4,
                      textTransform: 'uppercase',
                    }}
                  >
                    {m.l}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div style={labelStyle}>Ингредиенты и их КБЖУ</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)', marginBottom: 6, lineHeight: 1.4 }}>
              КБЖУ — на указанный вес продукта. Пустые поля подставятся из базы, если продукт там есть; итог рецепта
              соберётся из состава.
            </div>
            <IngredientRowsEditor
              rows={ingredientRows}
              onChange={setIngredientRows}
              onUseTotals={(totals) => {
                setKcal(Math.round(totals.kcal));
                setProtein(Math.round(totals.p * 10) / 10);
                setFat(Math.round(totals.f * 10) / 10);
                setCarbs(Math.round(totals.c * 10) / 10);
              }}
            />
          </div>

          <div>
            <div style={labelStyle}>Приготовление</div>
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              aria-label="Приготовление"
              placeholder="Коротко шаги..."
              rows={2}
              style={{ ...inputStyle, resize: 'vertical', minHeight: 54, fontSize: 12 }}
            />
          </div>

          <div>
            <div style={labelStyle}>Теги (через запятую)</div>
            <input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              aria-label="Теги"
              placeholder="высокий белок, сушка, быстро"
              style={{ ...inputStyle, fontSize: 12 }}
            />
          </div>

          {error && (
            <div
              role="alert"
              style={{
                fontSize: 11,
                color: '#fca5a5',
                padding: '8px 10px',
                borderRadius: 9,
                background: 'rgba(239,68,68,0.10)',
                border: '1px solid rgba(239,68,68,0.25)',
              }}
            >
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={save}
            aria-label="Сохранить рецепт"
            style={{
              width: '100%',
              padding: '13px',
              borderRadius: 12,
              cursor: 'pointer',
              border: 'none',
              minHeight: 48,
              background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
              color: '#000',
              fontSize: 13,
              fontWeight: 800,
              boxShadow: '0 6px 16px rgba(0,230,138,0.25)',
            }}
          >
            ✓ Сохранить рецепт
          </button>
        </div>
      </div>
    </div>
  );
};
