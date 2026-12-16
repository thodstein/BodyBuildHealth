import React from 'react';
import { FOOD_DB, calcBBQualityScore, findFoodById } from '../../../core/nutrition-database';
import { ModernHero, modernCardBg } from './nutrition-modern-kit';

interface VisualizerProps {
  items: { id: string; name: string; weightG: number; color?: string }[];
  maxItems?: number;
}

const FOOD_COLORS: Record<string, string> = {
  chicken_breast: '#00e68a', beef_lean: '#ef4444', salmon: '#f97316', egg_whole: '#f59e0b',
  rice_white: '#e0e0e0', oats: '#c8a96e', buckwheat: '#8B4513', pasta_durum: '#f0d9b5',
  broccoli: '#22c55e', spinach: '#4ade80', avocado: '#65a30d', olive_oil: '#a3e635',
  almonds: '#92400e', walnuts: '#78350f', milk: '#f5f5dc',
  whey_protein: '#e2e8f0', creatine: '#d4d4d8',
};

export const MealVisualizer: React.FC<VisualizerProps> = ({ items, maxItems = 6 }) => {
  const display = items.slice(0, maxItems);
  const totalW = display.reduce((s, i) => s + (i.weightG || 0), 0) || 1;

  return (
    <div className="nut-visualizer" style={{ marginTop: 8 }}>
      <ModernHero icon="🍽️" title="Визуализатор" subtitle="Наглядная тарелка — баланс продуктов в граммах и качестве." />
      {display.length === 0 ? (
        <div style={{ ...modernCardBg, padding: 16, textAlign: 'center', fontSize: 12, color: 'rgba(255,255,255,0.65)' }}>
          Пока нет данных за сегодня — добавьте продукты в дневник или соберите день в планировщике.
        </div>
      ) : (
        <div style={{ ...modernCardBg, padding: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#fff', marginBottom: 8 }}>
            🍽 Визуализатор блюда ({Math.round(totalW)} г)
          </div>
          <div style={{ display: 'flex', height: 16, borderRadius: 8, overflow: 'hidden', background: 'rgba(255,255,255,0.06)' }}>
            {display.map((item, i) => {
              const pct = (item.weightG / totalW) * 100;
              const food = findFoodById(item.id);
              const color = FOOD_COLORS[item.id] || `hsl(${(i * 57) % 360}, 65%, 52%)`;
              const bb = food?.bb_quality_score;
              const opacity = bb && bb >= 6 ? 1 : bb && bb >= 4 ? 0.78 : 0.6;
              return (
                <div
                  key={item.id + i}
                  title={`${item.name} (${item.weightG}г)`}
                  style={{
                    width: `${pct}%`,
                    height: '100%',
                    background: color,
                    opacity,
                    borderRight: i < display.length - 1 ? '1px solid rgba(0,0,0,0.25)' : 'none',
                  }}
                />
              );
            })}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {display.map((item, i) => {
              const food = findFoodById(item.id);
              const bb = food?.bb_quality_score;
              const color = FOOD_COLORS[item.id] || `hsl(${(i * 57) % 360}, 65%, 52%)`;
              const pct = Math.round((item.weightG / totalW) * 100);
              return (
                <div
                  key={item.id + '_l' + i}
                  style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: 'rgba(255,255,255,0.85)' }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: color, opacity: bb && bb >= 6 ? 1 : 0.7, flexShrink: 0 }} />
                  <span>{item.name}</span>
                  <span style={{ color: 'rgba(255,255,255,0.55)' }}>
                    {item.weightG}г ({pct}%)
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
