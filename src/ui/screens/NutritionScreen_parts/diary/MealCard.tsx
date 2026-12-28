import React from 'react';
import { type DiaryItem } from '../types';
import { RecipeComponentsList } from './RecipeComponentsList';
import { analyzeMealMps } from './leucine-mps';
import { diaryFoodStateLabel, diarySourceLabel, isValidItemTime, resolveFoodState } from './diary-item-stamp';

interface MealCardProps {
  mealName: string;
  items: any[];
  onEditItem: (meal: string, idx: number, item: any) => void;
  onDeleteItem: (meal: string, idx: number) => void;
  onCopyMeal: (meal: string) => void;
  onSavePreset: (meal: string, items: any[]) => void;
  onAddToMeal?: (meal: string) => void;
  /** Заметка к приёму пищи (кафе, самочувствие, замена) — аддитивное поле дня. */
  note?: string;
  onSaveNote?: (note: string) => void;
  userWeightKg?: number;
  userAge?: number;
}

export const MealCard: React.FC<MealCardProps> = ({
  mealName,
  items,
  onEditItem,
  onDeleteItem,
  onCopyMeal,
  onSavePreset,
  onAddToMeal,
  note,
  onSaveNote,
  userWeightKg,
  userAge,
}) => {
  const [noteOpen, setNoteOpen] = React.useState(false);
  const [noteDraft, setNoteDraft] = React.useState(note || '');
  React.useEffect(() => {
    setNoteDraft(note || '');
  }, [note]);
  const saveNoteDraft = () => {
    onSaveNote?.(noteDraft.trim().slice(0, 300));
    setNoteOpen(false);
  };
  const mealKcal = items.reduce((s: number, i: any) => s + (i.kcal || 0), 0);
  const mealP = items.reduce((s: number, i: any) => s + (i.p || 0), 0);
  const mealF = items.reduce((s: number, i: any) => s + (i.f || 0), 0);
  const mealC = items.reduce((s: number, i: any) => s + (i.c || 0), 0);
  const mps = analyzeMealMps(items, { weightKg: userWeightKg, age: userAge });
  const accent = (() => {
    const n = mealName.toLowerCase();
    if (n.includes('завтрак'))
      return { bg: 'rgba(245,158,11,0.08)', border: 'rgba(245,158,11,0.15)', color: '#f59e0b', dot: '#f59e0b' };
    if (n.includes('обед'))
      return { bg: 'rgba(0,230,138,0.08)', border: 'rgba(0,230,138,0.15)', color: '#00e68a', dot: '#00e68a' };
    if (n.includes('ужин'))
      return { bg: 'rgba(139,92,246,0.08)', border: 'rgba(139,92,246,0.15)', color: '#a78bfa', dot: '#a78bfa' };
    if (n.includes('перекус') || n.includes('полдник'))
      return { bg: 'rgba(59,130,246,0.07)', border: 'rgba(59,130,246,0.15)', color: '#60a5fa', dot: '#60a5fa' };
    if (n.includes('трениров'))
      return { bg: 'rgba(236,72,153,0.07)', border: 'rgba(236,72,153,0.15)', color: '#ec4899', dot: '#ec4899' };
    return { bg: 'rgba(0,230,138,0.06)', border: 'rgba(0,230,138,0.1)', color: '#00e68a', dot: '#00e68a' };
  })();
  /** Рецепт в карточке раскрывается: название, продукты и КБЖУ каждого. */
  const [expandedRecipes, setExpandedRecipes] = React.useState<Record<number, boolean>>({});
  /** Диапазон времени приёма по штампам записей (старые записи без времени — просто без подписи). */
  const itemTimes = items
    .map((i: any) => i?.time)
    .filter(isValidItemTime)
    .sort();
  const timeRange =
    itemTimes.length > 0
      ? itemTimes[0] === itemTimes[itemTimes.length - 1]
        ? itemTimes[0]
        : `${itemTimes[0]}–${itemTimes[itemTimes.length - 1]}`
      : null;

  return (
    <div
      className="nut-mealcard nd-mealcard"
      style={{
        marginBottom: 10,
        borderRadius: 16,
        background: 'var(--surface-1, #12161d)',
        border: '1px solid rgba(255,255,255,0.06)',
        overflow: 'hidden',
        boxShadow: '0 2px 12px rgba(0,0,0,0.15)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '10px 12px',
          background: accent.bg,
          borderBottom: `1px solid ${accent.border}`,
          borderLeft: `3px solid ${accent.dot}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              background: accent.dot,
              boxShadow: `0 0 6px ${accent.dot}60`,
            }}
          />
          <span style={{ fontWeight: 700, fontSize: 12, color: accent.color }}>{mealName}</span>
          <span
            style={{
              fontSize: 11,
              color: 'rgba(255,255,255,0.5)',
              background: 'rgba(255,255,255,0.06)',
              padding: '2px 8px',
              borderRadius: 6,
            }}
          >
            {items.length} поз.
          </span>
          {timeRange && (
            <span
              className="nd-mealtime"
              style={{
                fontSize: 11,
                color: 'rgba(255,255,255,0.55)',
                background: 'rgba(255,255,255,0.06)',
                padding: '2px 8px',
                borderRadius: 6,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              🕐 {timeRange}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div
            className="nd-mealmeta"
            style={{
              fontSize: 11,
              color: 'rgba(255,255,255,0.65)',
              marginRight: 2,
              display: 'flex',
              gap: 4,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span style={{ color: '#60a5fa' }}>Б{Math.round(mealP)}</span>
            <span style={{ color: 'rgba(255,255,255,0.2)' }}>·</span>
            <span style={{ color: '#f59e0b' }}>Ж{Math.round(mealF)}</span>
            <span style={{ color: 'rgba(255,255,255,0.2)' }}>·</span>
            <span style={{ color: '#f97316' }}>У{Math.round(mealC)}</span>
          </div>
          <span style={{ fontSize: 14, fontWeight: 800, color: accent.color }}>{Math.round(mealKcal)}</span>
          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }}>ккал</span>
        </div>
      </div>
      {onSaveNote && (
        <div
          className="nd-mealnote"
          style={{
            padding: '6px 12px',
            borderBottom: '1px solid rgba(255,255,255,0.04)',
            background: note ? 'rgba(96,165,250,0.04)' : 'transparent',
          }}
        >
          {noteOpen ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="text"
                value={noteDraft}
                maxLength={300}
                onChange={(e) => setNoteDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveNoteDraft();
                  if (e.key === 'Escape') {
                    setNoteDraft(note || '');
                    setNoteOpen(false);
                  }
                }}
                placeholder="Заметка к приёму: кафе, самочувствие, замена…"
                aria-label={`Заметка к приёму ${mealName}`}
                className="nd-mealnote-input"
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: 44,
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(96,165,250,0.3)',
                  background: 'var(--surface-1, #12161d)',
                  color: '#fff',
                  fontSize: 12,
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              <button
                type="button"
                onClick={saveNoteDraft}
                aria-label="Сохранить заметку"
                className="nd-mealnote-save"
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  borderRadius: 10,
                  border: '1px solid rgba(0,230,138,0.3)',
                  background: 'rgba(0,230,138,0.12)',
                  color: '#00e68a',
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ✓
              </button>
              <button
                type="button"
                onClick={() => {
                  setNoteDraft(note || '');
                  setNoteOpen(false);
                }}
                aria-label="Отменить заметку"
                className="nd-mealnote-cancel"
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  borderRadius: 10,
                  border: '1px solid rgba(255,255,255,0.1)',
                  background: 'rgba(255,255,255,0.04)',
                  color: 'rgba(255,255,255,0.7)',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
          ) : note ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                className="nd-mealnote-text"
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 11,
                  color: 'rgba(255,255,255,0.72)',
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                  lineHeight: 1.35,
                }}
              >
                📝 {note}
              </span>
              <button
                type="button"
                onClick={() => {
                  setNoteDraft(note);
                  setNoteOpen(true);
                }}
                aria-label={`Изменить заметку к приёму ${mealName}`}
                className="nd-mealnote-edit"
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  borderRadius: 10,
                  border: '1px solid rgba(96,165,250,0.24)',
                  background: 'rgba(96,165,250,0.1)',
                  color: '#93c5fd',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                ✎
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setNoteDraft('');
                setNoteOpen(true);
              }}
              aria-label={`Добавить заметку к приёму ${mealName}`}
              className="nd-mealnote-add"
              style={{
                width: '100%',
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: 0,
                background: 'transparent',
                border: 'none',
                color: 'rgba(255,255,255,0.42)',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              📝 Добавить заметку
            </button>
          )}
        </div>
      )}
      {mealP > 0 && (
        <div
          className="nd-meal-mps"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '5px 12px',
            background: mps.hitMps ? 'rgba(0,230,138,0.05)' : 'rgba(251,191,36,0.05)',
            borderBottom: '1px solid rgba(255,255,255,0.04)',
            fontSize: 10,
          }}
        >
          <span style={{ fontWeight: 700, color: mps.hitMps ? '#00e68a' : '#fbbf24' }}>
            {mps.hitMps
              ? `🧬 mTOR ✓ · ${(mps.leucineMg / 1000).toFixed(1)} г лейцина`
              : `⚡ ${(mps.leucineMg / 1000).toFixed(1)}/${(mps.leucineTargetMg / 1000).toFixed(1)} г лейц. · +${mps.proteinShortfallG}г Б до mTOR`}
          </span>
          <span style={{ color: 'rgba(255,255,255,0.55)', fontVariantNumeric: 'tabular-nums' }}>
            Б {Math.round(mps.proteinG)}/{mps.proteinTargetG}г
          </span>
        </div>
      )}

      <div className="nd-mealitems" style={{ padding: '4px 8px 8px' }}>
        {items.map((item: any, idx: number) => {
          const components = Array.isArray(item.recipe?.components) ? item.recipe.components : [];
          const hasRecipe = components.length > 0;
          const isRecipeOpen = !!expandedRecipes[idx];
          return (
            <div key={idx} className="nd-mealitem-wrap">
              <div
                className="nd-mealitem"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 6px',
                  fontSize: 12,
                  color: 'rgba(255,255,255,0.8)',
                  borderBottom: '1px solid rgba(255,255,255,0.03)',
                  minHeight: 52,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, flexWrap: 'wrap' }}>
                    {/* Названия из сетей длинные — переносим целиком, а не режем «…» */}
                    <span style={{ fontWeight: 500, whiteSpace: 'normal', overflowWrap: 'anywhere', lineHeight: 1.3 }}>
                      {item.name}
                    </span>
                    {hasRecipe && (
                      <span
                        style={{
                          fontSize: 10,
                          color: '#fbbf24',
                          fontWeight: 700,
                          background: 'rgba(245,158,11,0.12)',
                          padding: '1px 5px',
                          borderRadius: 4,
                        }}
                      >
                        🍲 рецепт
                      </span>
                    )}
                    {typeof item.confidence === 'number' && item.confidence < 0.5 && (
                      <span
                        style={{
                          fontSize: 10,
                          color: '#f59e0b',
                          fontWeight: 700,
                          background: 'rgba(245,158,11,0.12)',
                          padding: '1px 5px',
                          borderRadius: 4,
                        }}
                      >
                        ⚠
                      </span>
                    )}
                    {/* Штамп записи (diary-item-stamp): время, состояние продукта из FOOD_DB
                        (граммы относятся именно к нему: «рис 200 г» сухого ≠ варёного) и источник КБЖУ. */}
                    {isValidItemTime(item.time) && (
                      <span
                        className="nd-itemtime"
                        style={{
                          fontSize: 10,
                          color: 'rgba(255,255,255,0.55)',
                          fontWeight: 600,
                          background: 'rgba(255,255,255,0.06)',
                          padding: '1px 5px',
                          borderRadius: 4,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        🕐 {item.time}
                      </span>
                    )}
                    {(() => {
                      const st = resolveFoodState(item);
                      const label = diaryFoodStateLabel(st);
                      if (!label) return null;
                      const isDry = st === 'dry';
                      return (
                        <span
                          className="nd-itemstate"
                          data-food-state={st}
                          title={
                            isDry
                              ? 'Граммы — сухого продукта: в варёном виде вес будет больше'
                              : 'Граммы относятся к состоянию: ' + label
                          }
                          style={{
                            fontSize: 10,
                            color: isDry ? '#fbbf24' : 'rgba(255,255,255,0.65)',
                            fontWeight: 600,
                            background: isDry ? 'rgba(251,191,36,0.12)' : 'rgba(255,255,255,0.06)',
                            border: isDry ? '1px solid rgba(251,191,36,0.3)' : '1px solid transparent',
                            padding: '1px 5px',
                            borderRadius: 4,
                          }}
                        >
                          {label}
                        </span>
                      );
                    })()}
                    {(() => {
                      const label = diarySourceLabel(item.source);
                      if (!label) return null;
                      return (
                        <span
                          className="nd-itemsource"
                          data-source={item.source}
                          style={{
                            fontSize: 10,
                            color: 'rgba(255,255,255,0.5)',
                            background: 'rgba(255,255,255,0.04)',
                            padding: '1px 5px',
                            borderRadius: 4,
                          }}
                        >
                          {label}
                        </span>
                      );
                    })()}
                  </div>
                  <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', flexShrink: 0 }}>
                    {typeof item.qty === 'number' ? `${Math.round(item.qty)} г` : item.qty || '100 г'}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', fontVariantNumeric: 'tabular-nums' }}>
                    {Math.round(item.kcal || 0)} ккал
                  </span>
                  <button
                    onClick={() => onEditItem(mealName, idx, item)}
                    aria-label="Изменить"
                    className="nd-itemedit"
                    style={{
                      padding: '6px 8px',
                      borderRadius: 10,
                      border: 'none',
                      cursor: 'pointer',
                      background: 'rgba(59,130,246,0.12)',
                      color: '#3b82f6',
                      fontSize: 12,
                      minWidth: 44,
                      minHeight: 44,
                    }}
                  >
                    ✎
                  </button>
                  <button
                    onClick={() => onDeleteItem(mealName, idx)}
                    aria-label="Удалить"
                    className="nd-itemdel"
                    style={{
                      padding: '6px 8px',
                      borderRadius: 10,
                      border: 'none',
                      cursor: 'pointer',
                      background: 'rgba(239,68,68,0.12)',
                      color: '#ef4444',
                      fontSize: 12,
                      minWidth: 44,
                      minHeight: 44,
                    }}
                  >
                    ✕
                  </button>
                </div>
              </div>
              {hasRecipe && (
                <div style={{ padding: '0 6px 6px' }}>
                  <button
                    type="button"
                    onClick={() => setExpandedRecipes((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                    aria-expanded={isRecipeOpen}
                    aria-label={`Состав рецепта ${item.name}`}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '7px 9px',
                      borderRadius: 9,
                      cursor: 'pointer',
                      minHeight: 44,
                      background: 'rgba(245,158,11,0.06)',
                      border: '1px solid rgba(245,158,11,0.16)',
                      color: '#fbbf24',
                      fontSize: 10,
                      fontWeight: 700,
                      textAlign: 'left',
                    }}
                  >
                    <span>{isRecipeOpen ? '▼' : '▶'}</span>
                    <span>
                      Состав: {components.length} прод. ·{' '}
                      {Math.round(components.reduce((s: number, c: any) => s + (c.kcal || 0), 0))} ккал
                    </span>
                    <span style={{ marginLeft: 'auto', color: 'rgba(255,255,255,0.45)', fontWeight: 600 }}>
                      КБЖУ по продуктам
                    </span>
                  </button>
                  {isRecipeOpen && <RecipeComponentsList components={components} compact title="Продукты рецепта" />}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="nd-mealfoot" style={{ display: 'flex', gap: 6, padding: '0 8px 8px', flexWrap: 'wrap' }}>
        {onAddToMeal && (
          <button
            type="button"
            onClick={() => onAddToMeal(mealName)}
            aria-label={`Добавить в ${mealName}`}
            className="nd-mealbtn nd-mealbtn-add"
            style={{
              flex: 1,
              padding: '10px',
              borderRadius: 12,
              border: '1px solid rgba(59,130,246,0.28)',
              background: 'rgba(59,130,246,0.12)',
              color: '#93c5fd',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              minHeight: 44,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
            }}
          >
            ＋ Добавить
          </button>
        )}
        <button
          onClick={() => onCopyMeal(mealName)}
          aria-label="Копировать приём"
          className="nd-mealbtn"
          style={{
            flex: 1,
            padding: '10px',
            borderRadius: 12,
            border: '1px solid rgba(139,92,246,0.2)',
            background: 'rgba(139,92,246,0.08)',
            color: '#8b5cf6',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: 8,
              background: 'rgba(139,92,246,0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
            }}
          >
            📋
          </span>{' '}
          Копировать
        </button>
        <button
          onClick={() => onSavePreset(mealName, items)}
          aria-label="Сохранить пресет"
          className="nd-mealbtn"
          style={{
            flex: 1,
            padding: '10px',
            borderRadius: 12,
            border: '1px solid rgba(0,230,138,0.2)',
            background: 'rgba(0,230,138,0.08)',
            color: '#00e68a',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: 8,
              background: 'rgba(0,230,138,0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
            }}
          >
            💾
          </span>{' '}
          Пресет
        </button>
      </div>
    </div>
  );
};
