import React, { useMemo, useState } from 'react';
import { findFoodById, type FoodItem } from '../../../core/nutrition-database';
import { getUsefulnessCatalogFoods } from '../../../engines/product-usefulness.engine';
import { ModernHero, modernCardBg } from './nutrition-modern-kit';
import { analyzeMealMps } from './diary/leucine-mps';

interface VisualizerProps {
  items: {
    id: string;
    name: string;
    weightG: number;
    color?: string;
    kcal?: number;
    p?: number;
    f?: number;
    c?: number;
    fiber?: number;
    category?: string;
  }[];
  maxItems?: number;
}

type ViewMode = 'weight' | 'kcal' | 'protein';
type PlateQuadrant = 'protein' | 'carbs' | 'veg' | 'fat';

const FOOD_COLORS: Record<string, string> = {
  chicken_breast: '#00e68a',
  beef_lean: '#ef4444',
  salmon: '#f97316',
  egg_whole: '#f59e0b',
  rice_white: '#e0e0e0',
  oats: '#c8a96e',
  buckwheat: '#8B4513',
  pasta_durum: '#f0d9b5',
  broccoli: '#22c55e',
  spinach: '#4ade80',
  avocado: '#65a30d',
  olive_oil: '#a3e635',
  almonds: '#92400e',
  walnuts: '#78350f',
  milk: '#f5f5dc',
  whey_protein: '#e2e8f0',
  creatine: '#d4d4d8',
};

function classifyPlateQuadrant(food: any, name: string): PlateQuadrant {
  const cat = String(food?.category || '').toLowerCase();
  const n = name.toLowerCase();
  if (
    cat === 'protein' ||
    cat === 'dairy' ||
    cat === 'supplement' ||
    /куриц|индей|говяд|рыб|лосос|тунец|треск|творог|яйц|протеин|сыворот|кревет/.test(n)
  ) {
    return 'protein';
  }
  if (cat === 'veg_fruit' || /броккол|шпинат|огур|помидор|капуст|салат|перец|кабач|спарж|ягод/.test(n)) {
    return 'veg';
  }
  if (cat === 'fat' || /масло|олив|авокад|орех|миндал|грецк|арахис|семеч|льн|чиа/.test(n)) {
    return 'fat';
  }
  if (cat === 'carb' || cat === 'grain' || cat === 'legume' || /рис|греч|овсян|макарон|картоф|батат|киноа|хлеб|нут|чечев/.test(n)) {
    return 'carbs';
  }
  const p = Number(food?.protein) || 0;
  const f = Number(food?.fat) || 0;
  const c = Number(food?.carbs) || 0;
  if (p >= c && p >= f) return 'protein';
  if (f * 2.2 > c && f > p) return 'fat';
  return 'carbs';
}

const QUADRANT_META: Array<{ key: PlateQuadrant; label: string; icon: string; color: string }> = [
  { key: 'protein', label: 'Белок', icon: '🥩', color: '#60a5fa' },
  { key: 'carbs', label: 'Сложные угл.', icon: '🍚', color: '#f97316' },
  { key: 'veg', label: 'Овощи/клетч.', icon: '🥦', color: '#22c55e' },
  { key: 'fat', label: 'Жиры', icon: '🥑', color: '#fbbf24' },
];

export const MealVisualizer: React.FC<VisualizerProps> = ({ items, maxItems = 6 }) => {
  const [mode, setMode] = useState<ViewMode>('weight');
  const display = items.slice(0, maxItems);

  const { catalogById, catalogByName } = useMemo(() => {
    const byId = new Map<string, FoodItem>();
    const byName = new Map<string, FoodItem>();
    for (const f of getUsefulnessCatalogFoods()) {
      if (f.id && !byId.has(f.id)) byId.set(f.id, f);
      const n = f.name?.trim().toLowerCase();
      if (n && !byName.has(n)) byName.set(n, f);
    }
    return { catalogById: byId, catalogByName: byName };
  }, []);

  const enriched = useMemo(() => {
    return display.map((item, i) => {
      const nameClean = String(item.name || '').trim();
      const lower = nameClean.toLowerCase();
      const strippedId = String(item.id || '').replace(/_\d+$/, '');
      const food =
        findFoodById(item.id) ||
        findFoodById(strippedId) ||
        catalogById.get(item.id) ||
        catalogById.get(strippedId) ||
        (lower ? catalogByName.get(lower) : undefined);

      const weightG = Math.max(0, Number(item.weightG) || 0);
      const factor = weightG / 100;
      const kcal =
        typeof item.kcal === 'number' && Number.isFinite(item.kcal) && item.kcal >= 0
          ? Math.round(item.kcal)
          : Math.round((food ? Number(food.kcal) || 0 : 140) * factor);
      const p =
        typeof item.p === 'number' && Number.isFinite(item.p) && item.p >= 0
          ? Math.round(item.p * 10) / 10
          : Math.round((Number(food?.protein) || 0) * factor * 10) / 10;
      const f =
        typeof item.f === 'number' && Number.isFinite(item.f) && item.f >= 0
          ? Math.round(item.f * 10) / 10
          : Math.round((Number(food?.fat) || 0) * factor * 10) / 10;
      const c =
        typeof item.c === 'number' && Number.isFinite(item.c) && item.c >= 0
          ? Math.round(item.c * 10) / 10
          : Math.round((Number(food?.carbs) || 0) * factor * 10) / 10;
      const fiber =
        typeof item.fiber === 'number' && Number.isFinite(item.fiber) && item.fiber >= 0
          ? Math.round(item.fiber * 10) / 10
          : Math.round((Number(food?.fiber) || 0) * factor * 10) / 10;
      const bb = food?.bb_quality_score ?? null;
      const color = item.color || FOOD_COLORS[item.id] || FOOD_COLORS[strippedId] || `hsl(${(i * 57) % 360}, 65%, 52%)`;
      const quadrantFood = food || { protein: factor > 0 ? p / factor : 0, fat: factor > 0 ? f / factor : 0, carbs: factor > 0 ? c / factor : 0, category: item.category };
      const quadrant = classifyPlateQuadrant(quadrantFood, nameClean);

      return {
        ...item,
        weightG,
        kcal,
        p,
        f,
        c,
        fiber,
        bb,
        color,
        quadrant,
        foodId: food?.id,
        category: food?.category || item.category,
      };
    });
  }, [display, catalogById, catalogByName]);

  const totals = useMemo(() => {
    const totalW = enriched.reduce((s, it) => s + it.weightG, 0) || 1;
    const totalKcal = enriched.reduce((s, it) => s + it.kcal, 0);
    const totalP = Math.round(enriched.reduce((s, it) => s + it.p, 0) * 10) / 10;
    const totalF = Math.round(enriched.reduce((s, it) => s + it.f, 0) * 10) / 10;
    const totalC = Math.round(enriched.reduce((s, it) => s + it.c, 0) * 10) / 10;
    const totalFiber = Math.round(enriched.reduce((s, it) => s + it.fiber, 0) * 10) / 10;
    const density = Math.round((totalKcal / totalW) * 100);
    const bbItems = enriched.filter((it) => typeof it.bb === 'number');
    const avgBb = bbItems.length > 0 ? Math.round((bbItems.reduce((s, it) => s + Number(it.bb), 0) / bbItems.length) * 10) / 10 : null;
    const mps = analyzeMealMps(
      enriched.map((it) => ({ name: it.name, foodId: it.foodId, qty: it.weightG, p: it.p, category: it.category })),
    );
    const quadrantW: Record<PlateQuadrant, number> = { protein: 0, carbs: 0, veg: 0, fat: 0 };
    for (const it of enriched) quadrantW[it.quadrant] += it.weightG;
    return { totalW, totalKcal, totalP, totalF, totalC, totalFiber, density, avgBb, mps, quadrantW };
  }, [enriched]);

  const modeDenom = useMemo(() => {
    if (mode === 'kcal') return Math.max(1, totals.totalKcal);
    if (mode === 'protein') return Math.max(1, totals.totalP);
    return Math.max(1, totals.totalW);
  }, [mode, totals]);

  const plateTip = useMemo(() => {
    if (enriched.length === 0) return '';
    const vegPct = Math.round((totals.quadrantW.veg / totals.totalW) * 100);
    const protPct = Math.round((totals.quadrantW.protein / totals.totalW) * 100);
    if (protPct < 20 && totals.totalP < 25) return 'Мало белковой основы — добавьте постное мясо, рыбу, яйца или творог до mTOR-порога.';
    if (vegPct < 15) return 'Добавьте 150–250 г овощей или зелени: они снижают плотность калорий и улучшают пищеварение.';
    return 'Сбалансированная тарелка: белковая база, энергия и объём клетчатки в гармонии.';
  }, [enriched.length, totals]);

  return (
    <div className="nut-visualizer" style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <ModernHero
        icon="🍽️"
        title="Визуализатор"
        subtitle="Интерактивная тарелка атлета — баланс по весу, калориям, белку, mTOR-триггеру и плотности энергии."
      />
      {display.length === 0 ? (
        <div style={{ ...modernCardBg, padding: 16, textAlign: 'center', fontSize: 12, color: 'rgba(255,255,255,0.65)' }}>
          Пока нет данных за сегодня — добавьте продукты в дневник или соберите день в планировщике.
        </div>
      ) : (
        <div style={{ ...modernCardBg, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>
              🍽 Визуализатор блюда ({Math.round(totals.totalW)} г)
            </div>
            <div role="radiogroup" aria-label="Режим визуализации" style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {(
                [
                  { id: 'weight', label: '⚖️ По весу' },
                  { id: 'kcal', label: '🔥 По калориям' },
                  { id: 'protein', label: '🥩 По белку' },
                ] as const
              ).map((opt) => {
                const active = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setMode(opt.id)}
                    style={{
                      minHeight: 44,
                      padding: '6px 10px',
                      borderRadius: 10,
                      border: active ? '1px solid rgba(0,230,138,0.45)' : '1px solid rgba(255,255,255,0.08)',
                      background: active ? 'rgba(0,230,138,0.14)' : 'var(--surface-2, #181d26)',
                      color: active ? '#00e68a' : 'rgba(255,255,255,0.78)',
                      fontSize: 11,
                      fontWeight: active ? 700 : 500,
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* KPI strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            <div style={{ background: 'var(--surface-2, #181d26)', borderRadius: 10, padding: '8px 6px', textAlign: 'center' }}>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>Энергия</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#00e68a' }}>{totals.totalKcal}</div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }}>ккал</div>
            </div>
            <div style={{ background: 'var(--surface-2, #181d26)', borderRadius: 10, padding: '8px 6px', textAlign: 'center' }}>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>Плотность</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: totals.density > 220 ? '#fbbf24' : '#60a5fa' }}>
                {totals.density}
              </div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }}>ккал/100г</div>
            </div>
            <div style={{ background: 'var(--surface-2, #181d26)', borderRadius: 10, padding: '8px 6px', textAlign: 'center' }}>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>Б / Ж / У</div>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', marginTop: 2 }}>
                {Math.round(totals.totalP)}/{Math.round(totals.totalF)}/{Math.round(totals.totalC)}
              </div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }}>г суммарно</div>
            </div>
            <div style={{ background: 'var(--surface-2, #181d26)', borderRadius: 10, padding: '8px 6px', textAlign: 'center' }}>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)' }}>mTOR / BB</div>
              <div style={{ fontSize: 12, fontWeight: 800, color: totals.mps.hitMps ? '#00e68a' : '#fbbf24', marginTop: 2 }}>
                {totals.mps.hitMps ? '🧬 mTOR ✓' : `${(totals.mps.leucineMg / 1000).toFixed(1)}г лейц`}
              </div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)' }}>
                {totals.avgBb != null ? `BB ${totals.avgBb}/10` : `${enriched.length} поз.`}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: 'rgba(255,255,255,0.78)', padding: '6px 10px', borderRadius: 10, background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.18)' }}>
            <span>🌾 Клетчатка: <b style={{ color: '#22c55e' }}>{totals.totalFiber} г</b></span>
            <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)' }}>Вес тарелки: {Math.round(totals.totalW)} г</span>
          </div>

          {/* Segmented proportional bar */}
          <div style={{ display: 'flex', height: 18, borderRadius: 9, overflow: 'hidden', background: 'rgba(255,255,255,0.06)' }}>
            {enriched.map((item, i) => {
              const rawVal = mode === 'kcal' ? item.kcal : mode === 'protein' ? item.p : item.weightG;
              const pct = (rawVal / modeDenom) * 100;
              const opacity = item.bb && item.bb >= 6 ? 1 : item.bb && item.bb >= 4 ? 0.8 : 0.65;
              return (
                <div
                  key={item.id + i}
                  title={`${item.name} (${item.weightG}г)`}
                  style={{
                    width: `${pct}%`,
                    height: '100%',
                    background: item.color,
                    opacity,
                    borderRight: i < enriched.length - 1 ? '1px solid rgba(0,0,0,0.25)' : 'none',
                  }}
                />
              );
            })}
          </div>

          {/* Athlete Plate Quadrants */}
          <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 12, padding: 10, border: '1px solid rgba(255,255,255,0.05)' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#a78bfa', marginBottom: 6 }}>
              🥗 Тарелка атлета (состав по группам)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
              {QUADRANT_META.map((q) => {
                const qPct = Math.round((totals.quadrantW[q.key] / totals.totalW) * 100);
                return (
                  <div key={q.key} style={{ background: 'var(--surface-1, #12161d)', borderRadius: 8, padding: '6px 6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: q.color, fontWeight: 700 }}>
                      <span>{q.icon}</span>
                      <span>{qPct}%</span>
                    </div>
                    <div style={{ height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.07)', marginTop: 4, overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(100, qPct)}%`, height: '100%', background: q.color }} />
                    </div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.72)', marginTop: 3 }}>{q.label}</div>
                  </div>
                );
              })}
            </div>
            {plateTip && (
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.72)', marginTop: 6, lineHeight: 1.4 }}>{plateTip}</div>
            )}
          </div>

          {/* Item legend */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {enriched.map((item, i) => {
              const weightPct = Math.round((item.weightG / totals.totalW) * 100);
              const activeValPct = Math.round(
                ((mode === 'kcal' ? item.kcal : mode === 'protein' ? item.p : item.weightG) / modeDenom) * 100,
              );
              return (
                <div
                  key={item.id + '_l' + i}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 11,
                    color: 'rgba(255,255,255,0.88)',
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.06)',
                    borderRadius: 10,
                    padding: '6px 8px',
                  }}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: item.color,
                      opacity: item.bb && item.bb >= 6 ? 1 : 0.75,
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ fontWeight: 600 }}>{item.name}</span>
                  <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: 10 }}>
                    {mode === 'weight'
                      ? `${item.weightG}г (${weightPct}%)`
                      : mode === 'kcal'
                        ? `${item.weightG}г (${weightPct}%) · ${item.kcal} ккал (${activeValPct}%)`
                        : `${item.weightG}г (${weightPct}%) · ${item.p}г Б (${activeValPct}%)`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
