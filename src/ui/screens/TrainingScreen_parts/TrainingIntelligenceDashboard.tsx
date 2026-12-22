/** TrainingIntelligenceDashboard.tsx — визуальная сетка карточек инструментов.
 *  Категории с цветными заголовками, каждая карточка — иконка + название + описание.
 *  Поиск по хабам, закрепление последних открытых, живые доменные бейджи, 44px тачи. */
import React, { useState, useMemo, useEffect } from 'react';
import type { ManualResult } from './program-types';
import type { WorkoutLog } from '../../../core/types';
import type { TrainingTab } from './shared';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { acuteChronicRatio, toDailyLoads, ACWR_ZONE_META } from '../../../engines/pro/training-load.engine';
import { dotsScore } from '../../../engines/pro/relative-strength.engine';
import { ruCount } from '../../../engines/ru-plural';

const COLLAPSED_KEY = 'he_intel_dash_collapsed_v1';
const RECENT_KEY = 'he_intel_dash_recent_v1';
const RU_TOOLS: readonly [string, string, string] = ['инструмент', 'инструмента', 'инструментов'];

interface Props {
  manualResult: ManualResult | null;
  level: string;
  historyWorkouts: WorkoutLog[];
  tprofile: any;
  readinessRecovery: number;
  readinessFatigue: number;
  mesoLength: number;
  onBuildPlan: () => void;
  onOpenTool: (tab: TrainingTab) => void;
}

interface ToolCard {
  icon: string;
  label: string;
  desc: string;
  tab: TrainingTab;
  badge?: { text: string; color: string };
}

type Category = {
  icon: string;
  label: string;
  color: string;
  tools: ToolCard[];
};

function readStrengthBadge(): { text: string; color: string } | undefined {
  try {
    const raw = localStorage.getItem('he_strength_hub_snapshot_v1');
    if (!raw) return undefined;
    const s = JSON.parse(raw);
    const total = (Number(s?.squat) || 0) + (Number(s?.bench) || 0) + (Number(s?.dead) || 0);
    const bw = Number(s?.bw) || 0;
    if (total <= 0 || bw <= 0) return undefined;
    const dots = dotsScore(total, bw, s?.sex === 'female' ? 'female' : 'male');
    return { text: `${total} кг · ${Math.round(dots)} DOTS`, color: '#60a5fa' };
  } catch {
    return undefined;
  }
}

export default function TrainingIntelligenceDashboard(p: Props) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(COLLAPSED_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [recentTabs, setRecentTabs] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 3) : [];
    } catch {
      return [];
    }
  });
  const [search, setSearch] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    window.addEventListener('storage', bump);
    window.addEventListener('focus', bump);
    return () => {
      window.removeEventListener('storage', bump);
      window.removeEventListener('focus', bump);
    };
  }, []);

  const toggle = (label: string) =>
    setCollapsed((prev) => {
      const next = { ...prev, [label]: !prev[label] };
      try {
        localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });

  const handleOpenTool = (tab: TrainingTab) => {
    const key = String(tab);
    setRecentTabs((prev) => {
      const next = [key, ...prev.filter((x) => x !== key)].slice(0, 3);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
    p.onOpenTool(tab);
  };

  const acwr = useMemo(() => {
    const srpe = loadSRPESessions();
    return srpe.length >= 2 ? acuteChronicRatio(toDailyLoads(srpe), undefined, 7, 28, { method: 'ewma_uncoupled' }) : null;
  }, [tick, p.historyWorkouts.length]);
  const acwrColor = acwr ? ACWR_ZONE_META[acwr.zone].color : '#888';
  const strengthBadge = useMemo(() => readStrengthBadge(), [tick]);

  const categories: Category[] = [
    {
      icon: '📊', label: 'Показатели', color: '#3b82f6',
      tools: [
        {
          icon: '🏋️', label: 'Сила', desc: '1RM, VBT, нормативы, относительная сила, аналитика', tab: 'strength_analysis',
          badge: strengthBadge,
        },
        {
          icon: '⚡', label: 'Интеллект — единый пульт', desc: 'Нагрузка → восстановление → авторегуляция → прогноз. Один расчёт, без дублей (ACWR/Banister + PRI + прогноз)', tab: 'intelligence_hub' as any,
          badge: { text: `${p.readinessRecovery}% · ACWR ${acwr ? acwr.ratio.toFixed(1) : '—'}`, color: acwr ? acwrColor : p.readinessRecovery >= 70 ? '#22c55e' : '#eab308' },
        },
        { icon: '🦴', label: 'Суставы и ортопедия', desc: 'Единый инструмент: JSI теплокарта + анатомия риска + нагрузка + геометрия + недельный план + прехаб/FMS + замены (9 калькуляторов)', tab: 'joints_ortho' as any },
        { icon: '⚖️', label: 'Метаболика', desc: 'Вода/шаги/КБЖУ/жир/кортизол — с/без ААС, один снапшот (EFSA/Helms/Navy)', tab: 'metabolic_hub' as any },
      ],
    },
    {
      icon: '🎯', label: 'Качество и диагностика', color: '#a855f7',
      tools: [
        { icon: '⭐', label: 'Качество', desc: '0-100 + MEV/MAV/MRV, проверка программы', tab: 'quality_hub' as any },
        { icon: '🔬', label: 'Диагностика', desc: 'Мастер движения 9 лифтов + видео + срывы (дневник)', tab: 'diagnostics_hub' as any },
        { icon: '🤝', label: 'Арм-диагностика', desc: 'PRO арм: 8 движений × РУ/РА, хват, tendon, humerus → в Арм-конструктор', tab: 'arm_diagnostics_hub' as any },
        { icon: '🏋️', label: 'Армлифтинг-диагностика', desc: 'Снаряды: RT/Axle/Pinch/CoC/Hub/Excalibur → %WR → в Арм-конструктор (армлифтинг)', tab: 'arm_lifting_diagnostics' as any },
        { icon: '🏋️', label: 'ТА-диагностика', desc: 'PRO ТА: рывок/взятие/толчок × фазы/углы/VBT/бар path → в ТА', tab: 'wl_diagnostics_hub' as any },
        { icon: '🏋️‍♂️', label: 'Стронг-диагностика', desc: 'PRO стронг: лог/йок/фермер/камни × хват/кор → в Стронг', tab: 'strongman_diagnostics_hub' as any },
        { icon: '💪', label: 'ББ-диагностика', desc: 'PRO ББ: слабые/симметрия/стимул × MEV/ACWR/OHS/VBT → в ББ-авто', tab: 'bb_diagnostics_hub' as any },
      ],
    },
    {
      icon: '🛠', label: 'Инструменты сборки', color: '#22c55e',
      tools: [
        { icon: '📐', label: 'Объём-хаб', desc: 'Единый: MEV/MAV/MRV + тоннаж/КПШ + блины', tab: 'volume_hub' as any },
        { icon: '🏋️', label: 'Лаборатория упражнений', desc: 'Каталог, биомеханика, подбор по группе', tab: 'exercise_lab' },
        { icon: '⏱️', label: 'Темп повторений', desc: 'Эксцентрика/пауза/концентрика/пауза по цели — полный контроль TUT', tab: 'tempo_hub' as any },
      ],
    },
    {
      icon: '⚕', label: 'Периодизация', color: '#f59e0b',
      tools: [
        { icon: '🔄', label: 'Периодизация и тапер', desc: 'Единый: дизайнер/прогрессия/трекер/микро/делод + тейпер/пик + сплиты', tab: 'periodization_taper_hub' as any },
      ],
    },
    {
      icon: '💊', label: 'Подготовка к тренировке', color: '#ec4899',
      tools: [
        { icon: '🧪', label: 'Миксы', desc: 'Единый хаб: тренировочные (пред/интра/пост по цели) + пресеты здоровья (7 составов) — аналог Объём-хаба', tab: 'mix_hub' as any },
      ],
    },
  ];

  const allTools = useMemo(() => categories.flatMap((c) => c.tools), [p.readinessRecovery, acwr, strengthBadge]);
  const recentCards = useMemo(
    () => recentTabs.map((t) => allTools.find((x) => String(x.tab) === t)).filter(Boolean) as ToolCard[],
    [recentTabs, allTools],
  );
  const q = search.trim().toLowerCase().replace(/ё/g, 'е');
  const visibleCategories = useMemo(() => {
    if (!q) return categories;
    return categories
      .map((cat) => ({
        ...cat,
        tools: cat.tools.filter((t) =>
          `${t.label} ${t.desc} ${cat.label}`.toLowerCase().replace(/ё/g, 'е').includes(q),
        ),
      }))
      .filter((cat) => cat.tools.length > 0);
  }, [q, categories]);

  return (
    <div className="train-inteldash" style={{ padding: '2px 0 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ padding: '0 4px', marginBottom: 2 }}>
        <h3 style={{ margin: '0 0 2px', fontSize: 15, fontWeight: 800, color: '#fff' }}>
          ⚡ Интеллект тренировки
        </h3>
        <p style={{ margin: 0, fontSize: 10, color: '#fff', lineHeight: 1.35 }}>
          Инструменты анализа, сборки и контроля качества тренировочного процесса
        </p>
      </div>

      {/* Быстрый поиск по 15 хабам */}
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="🔎 Поиск хаба или калькулятора (1RM, VBT, ACWR, суставы…)"
        aria-label="Поиск по хабам тренировок"
        style={{
          width: '100%',
          minHeight: 44,
          padding: '10px 12px',
          borderRadius: 12,
          border: '1px solid rgba(255,255,255,0.1)',
          background: 'rgba(24,24,27,0.55)',
          color: '#fff',
          fontSize: 13,
          boxSizing: 'border-box',
          outline: 'none',
        }}
      />

      {/* Недавние хабы */}
      {!q && recentCards.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', fontWeight: 700 }}>Недавние:</span>
          {recentCards.map((t) => (
            <button
              key={`recent-${t.tab}`}
              type="button"
              onClick={() => handleOpenTool(t.tab)}
              style={{
                minHeight: 44,
                padding: '6px 12px',
                borderRadius: 20,
                border: '1px solid rgba(0,230,138,0.28)',
                background: 'rgba(0,230,138,0.08)',
                color: '#00e68a',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      )}

      {visibleCategories.length === 0 && (
        <div style={{ padding: 14, borderRadius: 12, textAlign: 'center', fontSize: 12, color: 'rgba(255,255,255,0.75)', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
          По запросу «{search}» хабы не найдены.
        </div>
      )}

      {visibleCategories.map((cat) => {
        const isCollapsed = !q && !!collapsed[cat.label];
        return (
          <div key={cat.label} style={{
            borderRadius: 14, overflow: 'hidden',
            background: 'rgba(24,24,27,0.22)', border: `1px solid ${isCollapsed ? 'rgba(255,255,255,0.04)' : cat.color + '22'}`,
            borderLeft: `3px solid ${cat.color}`,
          }}>
            <button
              type="button"
              onClick={() => toggle(cat.label)}
              aria-expanded={!isCollapsed}
              style={{
                width: '100%', minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                padding: '10px 12px', cursor: 'pointer', border: 'none', textAlign: 'left',
                background: isCollapsed
                  ? `linear-gradient(135deg, ${cat.color}14, rgba(255,255,255,0.01))`
                  : `linear-gradient(135deg, ${cat.color}22, ${cat.color}0F)`,
                borderBottom: isCollapsed ? 'none' : `1px solid ${cat.color}1E`,
                transition: 'all 0.2s ease',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span style={{ width: 28, height: 28, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', background: `linear-gradient(135deg, ${cat.color}, ${cat.color}CC)`, boxShadow: `0 2px 10px ${cat.color}35`, fontSize: 14, flexShrink: 0 }}>{cat.icon}</span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: cat.color, textTransform: 'uppercase', letterSpacing: 0.4, display: 'block', lineHeight: 1 }}>{cat.label}</span>
                  <span style={{ fontSize: 10, color: '#fff', opacity: 0.65, display: 'block', marginTop: 2 }}>{ruCount(cat.tools.length, RU_TOOLS)}</span>
                </span>
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <span style={{ fontSize: 10, padding: '2px 7px', borderRadius: 20, background: isCollapsed ? 'rgba(255,255,255,0.06)' : cat.color + '18', border: `1px solid ${isCollapsed ? 'rgba(255,255,255,0.08)' : cat.color + '28'}`, color: isCollapsed ? 'rgba(255,255,255,0.55)' : cat.color, fontWeight: 700 }}>{cat.tools.length}</span>
                <span style={{ width: 22, height: 22, borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', background: isCollapsed ? 'rgba(255,255,255,0.06)' : cat.color + '18', border: `1px solid ${isCollapsed ? 'rgba(255,255,255,0.08)' : cat.color + '28'}`, color: isCollapsed ? 'rgba(255,255,255,0.55)' : cat.color, fontSize: 10, transform: isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>{isCollapsed ? '▶' : '▼'}</span>
              </span>
            </button>

            {!isCollapsed && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, padding: '6px' }}>
                {cat.tools.map((t) => (
                  <button
                    key={t.tab}
                    type="button"
                    onClick={() => handleOpenTool(t.tab)}
                    style={{
                      display: 'flex', flexDirection: 'column', gap: 3,
                      padding: '10px 8px', borderRadius: 10, minHeight: 44,
                      background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)',
                      cursor: 'pointer', textAlign: 'left', color: '#fff',
                      transition: 'all 0.15s',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 1, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 15 }}>{t.icon}</span>
                      <span style={{ fontSize: 11, fontWeight: 700, color: cat.color, lineHeight: 1.2 }}>
                        {t.label}
                      </span>
                      {t.badge && (
                        <span style={{
                          marginLeft: 'auto', fontSize: 10, fontWeight: 700,
                          color: t.badge.color, padding: '1px 5px', borderRadius: 4,
                          background: t.badge.color + '15',
                          whiteSpace: 'nowrap',
                        }}>
                          {t.badge.text}
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: 10, color: '#fff', lineHeight: 1.3 }}>
                      {t.desc}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 2 }}>
        {!p.manualResult && (
          <button
            type="button"
            onClick={p.onBuildPlan}
            style={{
              gridColumn: '1 / -1',
              minHeight: 44,
              padding: '10px 12px', borderRadius: 10, cursor: 'pointer',
              border: '1px solid rgba(0,230,138,0.25)',
              background: 'rgba(0,230,138,0.06)',
              color: '#00e68a', fontWeight: 700, fontSize: 11,
              textAlign: 'center',
            }}
          >
            → Построить план тренировок
          </button>
        )}
      </div>
    </div>
  );
}
