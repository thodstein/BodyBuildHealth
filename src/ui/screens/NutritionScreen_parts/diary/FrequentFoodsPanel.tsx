/**
 * FrequentFoodsPanel - Quick access to frequently consumed foods
 * Shows top N most eaten foods for quick logging
 */

import React, { useState, useCallback } from 'react';
import { useFrequentFoods } from '../useNutritionDiary';
import { type DiaryMealItem } from '../diary-storage-v2';
import { aggregateShoppingList, formatShoppingList } from './shopping-list';
import { copyOrShareText } from '../../../../core/apk-share';
import { formatDate } from '../../../../core/utils/date-utils';

interface FrequentFoodsPanelProps {
  diary: Record<string, any>;
  onAddFood: (food: DiaryMealItem, mealType: string) => void;
  maxItems?: number;
  defaultMealType?: string;
  mealTypes?: string[];
}

const DEFAULT_MEAL_TYPES: string[] = ['Завтрак', 'Обед', 'Ужин', 'Перекус', 'До тренировки', 'После тренировки'];

export const FrequentFoodsPanel: React.FC<FrequentFoodsPanelProps> = ({
  diary,
  onAddFood,
  maxItems = 10,
  defaultMealType = 'Перекус',
  mealTypes,
}) => {
  const availableTypes = mealTypes && mealTypes.length > 0 ? mealTypes : DEFAULT_MEAL_TYPES;
  const [selectedMealType, setSelectedMealType] = useState<string>(defaultMealType || 'Перекус');
  const [showAll, setShowAll] = useState(false);
  const [collapsed, setCollapsed] = useState(true);
  const [shopDays, setShopDays] = useState<null | 3 | 7>(null);
  const [shopNote, setShopNote] = useState('');

  React.useEffect(() => {
    if (defaultMealType) setSelectedMealType(defaultMealType);
  }, [defaultMealType]);

  const frequentFoods = useFrequentFoods(diary, showAll ? 50 : maxItems);

  const handleAdd = useCallback(
    (food: DiaryMealItem) => {
      onAddFood(food, selectedMealType);
    },
    [onAddFood, selectedMealType],
  );

  if (frequentFoods.length === 0) {
    return null;
  }

  const parseQty = (qty: any): number => {
    if (typeof qty === 'number' && Number.isFinite(qty)) return qty;
    if (typeof qty === 'string') {
      const m = qty.match(/[\d.,]+/);
      if (m) return Math.max(10, Math.round(parseFloat(m[0].replace(',', '.')))) || 100;
    }
    return 100;
  };

  const shopItems = shopDays
    ? aggregateShoppingList(diary, { days: shopDays, endDateISO: formatDate(new Date()) }).slice(0, 15)
    : [];

  const formatShopGrams = (grams: number): string =>
    grams >= 1000 ? `${(grams / 1000).toFixed(1).replace('.', ',')} кг` : `${grams} г`;

  return (
    <div
      className="nd-freq"
      style={{
        padding: 14,
        borderRadius: 18,
        background: 'linear-gradient(135deg, rgba(18,18,20,0.9), rgba(24,24,27,0.8))',
        border: '1px solid rgba(255,255,255,0.06)',
        backdropFilter: 'blur(16px)',
        boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div
          role="button"
          tabIndex={0}
          aria-expanded={!collapsed}
          aria-label="Быстрое добавление"
          className="nd-freqhead"
          onClick={() => setCollapsed(!collapsed)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setCollapsed(!collapsed);
            }
          }}
          style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, cursor: 'pointer' }}
        >
          <span
            style={{
              width: 28,
              height: 28,
              borderRadius: 9,
              background: 'linear-gradient(135deg,#00e68a,#00c8a0)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 14,
              boxShadow: '0 2px 8px rgba(0,230,138,0.25)',
            }}
          >
            ⚡
          </span>
          <div style={{ flex: 1 }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 800,
                color: '#fff',
                letterSpacing: -0.2,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              Частые продукты{' '}
              <span
                style={{
                  fontSize: 9,
                  background: 'rgba(0,230,138,0.12)',
                  color: '#00e68a',
                  padding: '2px 6px',
                  borderRadius: 999,
                  border: '1px solid rgba(0,230,138,0.18)',
                }}
              >
                {frequentFoods.length}
              </span>
            </div>
            <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.45)' }}>
              {collapsed ? 'Нажми чтобы развернуть' : `${frequentFoods.length} частых • ${selectedMealType}`} • тап =
              1-клик в {selectedMealType}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {!collapsed && (
            <button
              onClick={() => setShowAll(!showAll)}
              aria-label="Показать все частые"
              className="nd-freqmore"
              style={{
                padding: '10px 14px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                minHeight: 44,
                background: showAll ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.04)',
                border: `1px solid ${showAll ? 'rgba(0,230,138,0.2)' : 'rgba(255,255,255,0.06)'}`,
                color: showAll ? '#00e68a' : 'rgba(255,255,255,0.6)',
              }}
            >
              {showAll ? '▲ Скрыть' : 'Ещё'}
            </button>
          )}
          <button
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Развернуть частые' : 'Свернуть частые'}
            className="nd-freqtoggle"
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: collapsed ? 'rgba(255,255,255,0.04)' : 'rgba(0,230,138,0.12)',
              border: `1px solid ${collapsed ? 'rgba(255,255,255,0.06)' : 'rgba(0,230,138,0.2)'}`,
              color: collapsed ? 'rgba(255,255,255,0.6)' : '#00e68a',
              cursor: 'pointer',
              fontSize: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {collapsed ? '▼' : '▲'}
          </button>
        </div>
      </div>
      {!collapsed && (
        <>
          <div
            className="nd-freqchips"
            style={{ display: 'flex', gap: 6, flexWrap: 'nowrap', overflowX: 'auto', paddingBottom: 4 }}
          >
            {availableTypes.map((type) => {
              const isActive = selectedMealType === type;
              const icon =
                type === 'Завтрак'
                  ? '🌅'
                  : type === 'Обед'
                    ? '☀️'
                    : type === 'Ужин'
                      ? '🌙'
                      : type === 'Перекус'
                        ? '🍿'
                        : type.includes('тренировки')
                          ? '💪'
                          : '🍽';
              return (
                <button
                  key={type}
                  onClick={() => setSelectedMealType(type)}
                  aria-pressed={isActive}
                  data-active={isActive}
                  className="nd-freqchip"
                  style={{
                    padding: '10px 14px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: isActive ? 700 : 500,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    flexShrink: 0,
                    minHeight: 44,
                    background: isActive ? 'linear-gradient(135deg,#00e68a,#00c8a0)' : 'rgba(255,255,255,0.04)',
                    border: `1px solid ${isActive ? '#00e68a' : 'rgba(255,255,255,0.06)'}`,
                    color: isActive ? '#000' : 'rgba(255,255,255,0.65)',
                    boxShadow: isActive ? '0 2px 8px rgba(0,230,138,0.2)' : 'none',
                    transition: 'all 0.15s',
                  }}
                >
                  <span style={{ fontSize: 11 }}>{icon}</span> {type}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 8 }}>
            {frequentFoods.map((food, idx) => {
              const qty = parseQty(food.qty);
              // FIX button-audit: запись дневника уже хранит КБЖУ на ВСЮ порцию
              // (saveItemsToDiary/handleDirectAdd умножают на qty/100). Повторное
              // масштабирование давало «200 г → 660 ккал» в превью, хотя в приём
              // уходило 330. Флага per100 в diary-storage-v2 нет — старые записи
              // трактуем как порцию (onAddFood получает item без изменений).
              const kcal = Math.round(Number(food.kcal) || 0);
              const p = Math.round((Number(food.p) || 0) * 10) / 10;
              const f = Math.round((Number(food.f) || 0) * 10) / 10;
              const c = Math.round((Number(food.c) || 0) * 10) / 10;
              return (
                <button
                  key={`${food.name}-${idx}`}
                  onClick={() => handleAdd(food)}
                  className="nd-freqitem"
                  style={{
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'linear-gradient(135deg, rgba(0,230,138,0.06), rgba(0,200,160,0.03))',
                    border: '1px solid rgba(0,230,138,0.12)',
                    backdropFilter: 'blur(8px)',
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    minHeight: 56,
                  }}
                  onMouseEnter={(e) =>
                    (e.currentTarget.style.background =
                      'linear-gradient(135deg, rgba(0,230,138,0.10), rgba(0,200,160,0.06))')
                  }
                  onMouseLeave={(e) =>
                    (e.currentTarget.style.background =
                      'linear-gradient(135deg, rgba(0,230,138,0.06), rgba(0,200,160,0.03))')
                  }
                  title={`${food.name}\n${kcal} ккал | Б: ${p} Ж: ${f} У: ${c}`}
                >
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: '#fff',
                      whiteSpace: 'normal',
                      overflowWrap: 'anywhere',
                      lineHeight: 1.3,
                    }}
                  >
                    {food.name}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
                    <span
                      style={{
                        background: 'rgba(0,230,138,0.12)',
                        color: '#00e68a',
                        padding: '2px 6px',
                        borderRadius: 6,
                        fontWeight: 700,
                      }}
                    >
                      {qty}г
                    </span>
                    <span style={{ color: 'rgba(255,255,255,0.6)' }}>→</span>
                    <span style={{ color: '#00e68a', fontWeight: 700 }}>{kcal} ккал</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, fontSize: 10, color: 'rgba(255,255,255,0.5)' }}>
                    <span style={{ color: '#60a5fa' }}>Б{p}</span>
                    <span style={{ color: '#f59e0b' }}>Ж{f}</span>
                    <span style={{ color: '#fb923c' }}>У{c}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => {
                setShopDays(shopDays === 3 ? null : 3);
                setShopNote('');
              }}
              aria-pressed={shopDays === 3}
              className="nd-shop3"
              style={{
                flex: 1,
                padding: '10px 14px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: shopDays === 3 ? 700 : 600,
                cursor: 'pointer',
                minHeight: 44,
                background: shopDays === 3 ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.04)',
                border: `1px solid ${shopDays === 3 ? 'rgba(0,230,138,0.2)' : 'rgba(255,255,255,0.06)'}`,
                color: shopDays === 3 ? '#00e68a' : 'rgba(255,255,255,0.75)',
              }}
            >
              🛒 На 3 дня
            </button>
            <button
              onClick={() => {
                setShopDays(shopDays === 7 ? null : 7);
                setShopNote('');
              }}
              aria-pressed={shopDays === 7}
              className="nd-shop7"
              style={{
                flex: 1,
                padding: '10px 14px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: shopDays === 7 ? 700 : 600,
                cursor: 'pointer',
                minHeight: 44,
                background: shopDays === 7 ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.04)',
                border: `1px solid ${shopDays === 7 ? 'rgba(0,230,138,0.2)' : 'rgba(255,255,255,0.06)'}`,
                color: shopDays === 7 ? '#00e68a' : 'rgba(255,255,255,0.75)',
              }}
            >
              🛒 На 7 дней
            </button>
          </div>
          {shopDays !== null && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {shopItems.length > 0 ? (
                <ul style={{ margin: 0, padding: '0 0 0 18px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {shopItems.map((item) => (
                    <li key={item.name} style={{ fontSize: 12, color: 'rgba(255,255,255,0.85)' }}>
                      {item.name} — {formatShopGrams(item.grams)}
                    </li>
                  ))}
                </ul>
              ) : (
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>
                  🛒 Список покупок пуст: за этот период в дневнике ничего нет.
                </div>
              )}
              <button
                onClick={async () => {
                  if (shopDays === null) return;
                  const outcome = await copyOrShareText(formatShoppingList(shopItems, shopDays), 'Список покупок');
                  setShopNote(
                    outcome === 'failed'
                      ? '❌ Не удалось поделиться'
                      : outcome === 'copied'
                        ? '📋 Список скопирован'
                        : '📋 Список отправлен',
                  );
                }}
                aria-label="Поделиться списком покупок"
                className="nd-shopshare"
                style={{
                  padding: '10px 14px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  minHeight: 44,
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.06)',
                  color: 'rgba(255,255,255,0.75)',
                }}
              >
                Поделиться списком
              </button>
              {shopNote && (
                <div
                  role="status"
                  aria-live="polite"
                  style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)', textAlign: 'center' }}
                >
                  {shopNote}
                </div>
              )}
            </div>
          )}

          <div
            style={{
              fontSize: 9,
              color: 'rgba(255,255,255,0.35)',
              textAlign: 'center',
              padding: '6px 8px',
              background: 'rgba(255,255,255,0.02)',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.04)',
            }}
          >
            Нажмите на продукт, чтобы добавить в «{selectedMealType}» • {frequentFoods.length} продуктов
          </div>
        </>
      )}
    </div>
  );
};

export default FrequentFoodsPanel;
