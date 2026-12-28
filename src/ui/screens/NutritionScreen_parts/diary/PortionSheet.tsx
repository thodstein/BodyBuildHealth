import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { per100Food } from './food-basis';
import { diaryFoodStateLabel, resolveFoodState } from './diary-item-stamp';
import { findFoodStateCounterpart } from './food-state-swap';

/**
 * PortionSheet — всплывающее окно «сколько грамм?» при добавлении продукта
 * из поиска. Раньше «＋» молча клал 100 г, и чтобы получить 180 г нужно было
 * потом искать позицию в очереди и править её вручную.
 *
 * Сделано по мотивам MyFitnessPal/FatSecret: продукт → порция → добавить.
 * КБЖУ пересчитывается на лету, поэтому видно, что именно попадёт в дневник.
 */

export interface PortionFoodLike {
  id?: string | number;
  name?: string;
  kcal?: number;
  protein?: number;
  fat?: number;
  carbs?: number;
  category?: string;
  brand?: string;
  barcode?: string;
  servingSize?: string;
  /** Микросы на 100 г — пересчитываются вместе с КБЖУ. */
  micros?: Record<string, number | undefined>;
  /** Типовая порция продукта, г (сухие порошки/добавки: 10 г вместо 100 г). */
  defaultPortion?: number;
  /** Состояние продукта (готовое/сухое/сырое…): граммы относятся именно к нему. */
  foodState?: string;
}

interface Props {
  open: boolean;
  food: PortionFoodLike | null;
  onClose: () => void;
  onAddToQueue: (food: PortionFoodLike, grams: number) => void;
  onAddDirect?: (food: PortionFoodLike, grams: number) => void;
  onAddToBase: (food: PortionFoodLike) => void;
}

const QUICK_GRAMS = [50, 100, 150, 200, 250];
/** Быстрые чипы для сухих порошков/добавок: 100–250 г такого продукта — не порция. */
const QUICK_GRAMS_SMALL = [1, 5, 10, 25, 50];
// Нижняя граница — 1 г, а не 10: чайная ложка псиллиума весит ~4 г по этикетке,
// и «минимум 10 г» молча завышал порцию сухой клетчатки в 2,5 раза.
const clampGrams = (v: number) => Math.max(1, Math.min(2000, Math.round(v || 100)));
const round1 = (v: number) => Math.round(v * 10) / 10;

/** Стартовая порция: типовая порция продукта (порошок 10 г), иначе привычные 100 г. */
const defaultGrams = (food: { defaultPortion?: number } | null): string => {
  const portion = Number(food?.defaultPortion);
  return Number.isFinite(portion) && portion > 0 ? String(clampGrams(portion)) : '100';
};

export const PortionSheet: React.FC<Props> = ({ open, food, onClose, onAddToQueue, onAddDirect, onAddToBase }) => {
  const [gramsRaw, setGramsRaw] = useState('100');
  /** Выбранный парный продукт другого состояния (сухое ↔ готовое). */
  const [swapFood, setSwapFood] = useState<PortionFoodLike | null>(null);

  // Каждый новый продукт начинается со своей типовой порции: у сухих порошков
  // (клетчатка) — 10 г, у обычной еды — привычные 100 г.
  useEffect(() => {
    if (open) setGramsRaw(defaultGrams(food));
    setSwapFood(null);
  }, [open, food?.id, food?.name, food?.defaultPortion]);

  const activeFood = swapFood ?? food;
  const activeState = useMemo(() => {
    if (!activeFood) return undefined;
    return resolveFoodState({
      foodId: String(activeFood.id ?? ''),
      name: activeFood.name,
      foodState: activeFood.foodState,
    });
  }, [activeFood]);
  const activeStateLabel = diaryFoodStateLabel(activeState);
  /** Парный продукт с другим состоянием (только явные пары из FOOD_DB). */
  const counterpart = useMemo(() => {
    if (!activeFood) return undefined;
    return findFoodStateCounterpart(activeFood);
  }, [activeFood]);
  const counterpartLabel = diaryFoodStateLabel(
    counterpart?.foodState ?? resolveFoodState({ foodId: counterpart?.id, name: counterpart?.name }),
  );

  const grams = clampGrams(Number.parseFloat(gramsRaw.replace(',', '.')) || 100);
  // Порция с упаковки («60 г», «1 шт = 45 г») — как в MFP: быстрый чип рядом
  // с 50/100/150. Если порция совпадает с обычной — не дублируем.
  const servingGrams = useMemo(() => {
    // Порция с упаковки («60 г», «1 шт = 45 г», «1 ч. л. (4 г)»): сначала ищем
    // граммы — иначе из «1 ч. л. (4 г)» бралась бы единица, и чип превращался
    // в «1 г · порция».
    const text = String(activeFood?.servingSize || '');
    const m = text.match(/(\d+(?:[.,]\d+)?)\s*г/) || text.match(/(\d+(?:[.,]\d+)?)/);
    if (!m) return null;
    const g = clampGrams(Number.parseFloat(m[1].replace(',', '.')));
    return g !== 100 ? g : null;
  }, [activeFood]);
  const quickChips = useMemo(() => {
    // У продуктов с типовой малой порцией (сухая клетчатка) 150–250 г — не порция:
    // набор чипов начинается с 1–50 г, но порция с упаковки остаётся первой.
    const small = Number(activeFood?.defaultPortion) > 0;
    const base = small ? QUICK_GRAMS_SMALL : QUICK_GRAMS;
    return servingGrams ? Array.from(new Set([servingGrams, ...base])).sort((a, b) => a - b) : base;
  }, [servingGrams, activeFood?.defaultPortion]);
  // FIX button-audit: fast_food в FOOD_DB хранит КБЖУ порции (Big Mac — 540 ккал
  // на 220 г). Считаем всё от пересчёта на 100 г: иначе 220 г давали 1188 ккал.
  const baseFood = useMemo(() => per100Food(activeFood), [activeFood]);
  const totals = useMemo(() => {
    const f = grams / 100;
    return {
      kcal: Math.round((baseFood?.kcal || 0) * f),
      p: round1((baseFood?.protein || 0) * f),
      f: round1((baseFood?.fat || 0) * f),
      c: round1((baseFood?.carbs || 0) * f),
    };
  }, [baseFood, grams]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !activeFood) return null;
  const shownFood = baseFood ?? activeFood;

  const action = (fn: () => void) => {
    fn();
    onClose();
  };

  /**
   * Продукт наружу уходит со своим состоянием (если оно явное или id есть в FOOD_DB):
   * штамп дневника запишет его в foodState. По одному имени состояние не навязываем —
   * это делает stampDiaryItem при сохранении, а тестовый/внешний продукт не мутируем.
   */
  const withFoodState = (f: PortionFoodLike): PortionFoodLike => {
    const explicit = typeof f.foodState === 'string' && f.foodState.trim() ? f.foodState.trim() : undefined;
    const st = explicit || (f.id !== undefined && f.id !== '' ? resolveFoodState({ foodId: String(f.id) }) : undefined);
    return st ? { ...f, foodState: st } : f;
  };

  const sheet = (
    <div
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(0,0,0,0.62)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Порция: ${activeFood.name || 'продукт'}`}
        className="nd-portion-sheet"
        style={{
          width: '100%',
          maxWidth: 560,
          maxHeight: '90dvh',
          overflowY: 'auto',
          background: 'linear-gradient(180deg,#1d1d21,#161619)',
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          border: '1px solid rgba(255,255,255,0.08)',
          borderBottom: 'none',
          boxShadow: '0 -18px 50px rgba(0,0,0,0.55)',
          padding: '14px 14px calc(14px + max(env(safe-area-inset-bottom, 0px), 12px))',
          color: '#fff',
        }}
      >
        {/* Ручка-хват */}
        <div
          style={{
            width: 42,
            height: 4,
            borderRadius: 999,
            background: 'rgba(255,255,255,0.2)',
            margin: '0 auto 12px',
          }}
        />

        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.3, overflowWrap: 'anywhere' }}>
              {activeFood.name || 'Продукт'}
            </div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', marginTop: 3 }}>
              {activeFood.brand ? `${activeFood.brand} · ` : ''}КБЖУ на 100 г
              {activeStateLabel ? ` ${activeStateLabel}` : ''}: {Math.round(shownFood.kcal || 0)} ккал · Б{' '}
              {round1(shownFood.protein || 0)} · Ж {round1(shownFood.fat || 0)} · У {round1(shownFood.carbs || 0)}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 5 }}>
              {activeStateLabel && (
                <span
                  className="nd-portion-state"
                  data-food-state={activeState}
                  title="Граммы относятся именно к этому состоянию продукта"
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 999,
                    color: activeState === 'dry' ? '#fbbf24' : 'rgba(255,255,255,0.8)',
                    background: activeState === 'dry' ? 'rgba(251,191,36,0.14)' : 'rgba(255,255,255,0.07)',
                    border:
                      activeState === 'dry' ? '1px solid rgba(251,191,36,0.35)' : '1px solid rgba(255,255,255,0.1)',
                  }}
                >
                  100 г · {activeStateLabel}
                </span>
              )}
            </div>
            {counterpart && (
              <div style={{ marginTop: 6 }}>
                <button
                  type="button"
                  onClick={() => setSwapFood(counterpart)}
                  aria-label={`Переключить на ${counterpartLabel || 'другое состояние'}: ${counterpart.name}`}
                  className="nd-portion-swap"
                  style={{
                    width: '100%',
                    minHeight: 44,
                    padding: '7px 10px',
                    borderRadius: 10,
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#93c5fd',
                    background: 'rgba(59,130,246,0.10)',
                    border: '1px solid rgba(59,130,246,0.28)',
                  }}
                >
                  ↔ {counterpart.name} · {Math.round(counterpart.kcal || 0)} ккал/100 г
                </button>
                <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.45)', marginTop: 3, lineHeight: 1.3 }}>
                  Граммы не пересчитываются автоматически: сухой и готовый продукт — разный вес порции.
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть выбор порции"
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'rgba(255,255,255,0.05)',
              color: 'rgba(255,255,255,0.8)',
              fontSize: 16,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            ✕
          </button>
        </div>

        {/* Крупный ввод граммов */}
        <label
          htmlFor="nd-portion-grams"
          style={{
            fontSize: 10,
            fontWeight: 700,
            color: 'rgba(255,255,255,0.6)',
            textTransform: 'uppercase',
            letterSpacing: 0.4,
          }}
        >
          Порция
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, marginBottom: 10 }}>
          <input
            id="nd-portion-grams"
            type="number"
            inputMode="decimal"
            min={1}
            max={2000}
            step={1}
            value={gramsRaw}
            aria-label="Порция в граммах"
            onChange={(e) => setGramsRaw(e.target.value)}
            onBlur={() => setGramsRaw(String(grams))}
            style={{
              flex: 1,
              minWidth: 0,
              padding: '12px 14px',
              borderRadius: 14,
              fontSize: 24,
              fontWeight: 800,
              textAlign: 'center',
              color: '#fff',
              fontVariantNumeric: 'tabular-nums',
              background: '#242428',
              border: '1px solid rgba(0,230,138,0.35)',
              outline: 'none',
              minHeight: 56,
              boxSizing: 'border-box',
            }}
          />
          <span style={{ fontSize: 15, fontWeight: 700, color: 'rgba(255,255,255,0.55)' }}>г</span>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          {quickChips.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setGramsRaw(String(v))}
              aria-pressed={grams === v}
              aria-label={`${v} грамм`}
              style={{
                flex: '1 1 56px',
                minHeight: 44,
                borderRadius: 12,
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 700,
                background: grams === v ? 'rgba(0,230,138,0.16)' : 'rgba(255,255,255,0.04)',
                border: `1px solid ${grams === v ? 'rgba(0,230,138,0.4)' : 'rgba(255,255,255,0.08)'}`,
                color: grams === v ? '#00e68a' : 'rgba(255,255,255,0.72)',
              }}
            >
              {v} г{v === servingGrams ? ' · порция' : ''}
            </button>
          ))}
        </div>

        {/* Итог на выбранную порцию */}
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 14,
            background: 'rgba(0,230,138,0.07)',
            border: '1px solid rgba(0,230,138,0.18)',
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)', fontWeight: 700 }}>Сколько добавится</span>
            <span style={{ fontSize: 19, fontWeight: 900, color: '#00e68a', fontVariantNumeric: 'tabular-nums' }}>
              {totals.kcal} ккал
            </span>
          </div>
          <div style={{ display: 'flex', gap: 12, fontSize: 11, fontWeight: 700, flexWrap: 'wrap' }}>
            <span style={{ color: '#60a5fa' }}>Б {totals.p} г</span>
            <span style={{ color: '#fbbf24' }}>Ж {totals.f} г</span>
            <span style={{ color: '#fb923c' }}>У {totals.c} г</span>
            <span style={{ color: 'rgba(255,255,255,0.5)', marginLeft: 'auto' }}>{grams} г</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => action(() => onAddToQueue(withFoodState(shownFood), grams))}
            aria-label="Добавить в очередь"
            className="nd-portion-add"
            style={{
              flex: 1.5,
              minHeight: 52,
              borderRadius: 14,
              border: 'none',
              cursor: 'pointer',
              background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
              color: '#000',
              fontWeight: 900,
              fontSize: 13,
            }}
          >
            ＋ В очередь
          </button>
          {onAddDirect && (
            <button
              type="button"
              onClick={() => action(() => onAddDirect(withFoodState(shownFood), grams))}
              aria-label="Сразу в дневник"
              className="nd-portion-direct"
              style={{
                flex: 1,
                minHeight: 52,
                borderRadius: 14,
                border: '1px solid rgba(96,165,250,0.35)',
                background: 'rgba(96,165,250,0.12)',
                color: '#93c5fd',
                fontWeight: 800,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              ⚡ В дневник
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => action(() => onAddToBase(withFoodState(shownFood)))}
          aria-label="Добавить в мою базу продуктов"
          className="nd-portion-base"
          style={{
            width: '100%',
            marginTop: 8,
            minHeight: 46,
            borderRadius: 14,
            border: '1px solid rgba(139,92,246,0.3)',
            background: 'rgba(139,92,246,0.10)',
            color: '#c4b5fd',
            fontWeight: 700,
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          🏷 Добавить в мою базу продуктов
        </button>
      </div>
    </div>
  );

  return createPortal(sheet, document.body);
};
