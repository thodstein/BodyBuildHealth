/** TrainingIntelligenceDashboard.tsx — командный центр «Интеллект тренировки».
 *  Категории с цветными заголовками, живые KPI-бейджи на всех 16 хабах, блок «Умные действия сегодня»,
 *  фильтр по виду спорта, закрепление избранного (⭐), недавние хабы и экспорт «Отчёта атлета PRO». */
import React, { useState, useMemo, useEffect } from 'react';
import type { ManualResult } from './program-types';
import type { WorkoutLog } from '../../../core/types';
import type { TrainingTab } from './shared';
import { ruCount } from '../../../engines/ru-plural';
import {
  collectIntelSignals,
  readHubBadgeMap,
  buildIntelDailyBrief,
  buildAthleteProReportText,
  buildAthleteProReportHtml,
  type HubBadge,
} from '../../../engines/pro/intel-signals.engine';
import { isCapacitorNative } from '../../../core/app-platform';
import { saveTextFile } from '../../../core/native-bridge';
import { copyOrShareText } from '../../../core/apk-share';
import { localIsoDate } from '../../../core/local-date';

const COLLAPSED_KEY = 'he_intel_dash_collapsed_v1';
const RECENT_KEY = 'he_intel_dash_recent_v1';
const FAVORITES_KEY = 'he_intel_dash_favorites_v1';
const RU_TOOLS: readonly [string, string, string] = ['инструмент', 'инструмента', 'инструментов'];

type SportFilter = 'all' | 'bb' | 'pl' | 'wl' | 'arm' | 'sm';

const SPORT_FILTERS: Array<{ id: SportFilter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'bb', label: 'ББ' },
  { id: 'pl', label: 'ПЛ' },
  { id: 'wl', label: 'ТА' },
  { id: 'arm', label: 'Арм' },
  { id: 'sm', label: 'Стронг' },
];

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
  sports: SportFilter[];
  badge?: HubBadge;
}

type Category = {
  icon: string;
  label: string;
  color: string;
  tools: ToolCard[];
};

function notifyToast(msg: string, kind: 'success' | 'warning' | 'info' = 'info') {
  try {
    (window as any).showToast?.(msg, kind);
  } catch {
    /* ignore */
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
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  });
  const [sport, setSport] = useState<SportFilter>('all');
  const [search, setSearch] = useState('');
  const [tick, setTick] = useState(0);
  const [reportMsg, setReportMsg] = useState('');

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    const events = [
      'storage',
      'focus',
      'profile-updated',
      'he-intel-updated',
      'he-strength-sport-plan-saved',
      'he-arm-plan-saved',
    ];
    for (const ev of events) window.addEventListener(ev, bump);
    return () => {
      for (const ev of events) window.removeEventListener(ev, bump);
    };
  }, []);

  const toggle = (label: string) =>
    setCollapsed((prev) => {
      const next = { ...prev, [label]: !prev[label] };
      try {
        localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });

  const toggleFavorite = (tabKey: string) => {
    setFavorites((prev) => {
      const exists = prev.includes(tabKey);
      const next = exists ? prev.filter((x) => x !== tabKey) : [tabKey, ...prev].slice(0, 8);
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const handleOpenTool = (tab: TrainingTab) => {
    const key = String(tab);
    setRecentTabs((prev) => {
      const next = [key, ...prev.filter((x) => x !== key)].slice(0, 3);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    p.onOpenTool(tab);
  };

  const signals = useMemo(
    () => collectIntelSignals(p.readinessRecovery),
    [tick, p.readinessRecovery, p.historyWorkouts.length],
  );
  const badges = useMemo(() => readHubBadgeMap(signals), [signals]);
  const dailyBrief = useMemo(() => buildIntelDailyBrief(signals), [signals]);

  const categories: Category[] = useMemo(
    () => [
      {
        icon: '📊',
        label: 'Показатели',
        color: '#3b82f6',
        tools: [
          {
            icon: '🏋️',
            label: 'Сила',
            desc: '1RM, VBT, нормативы, относительная сила, аналитика',
            tab: 'strength_analysis',
            sports: ['all', 'bb', 'pl', 'wl', 'arm', 'sm'],
            badge: badges.strength_analysis,
          },
          {
            icon: '⚡',
            label: 'Интеллект — единый пульт',
            desc: 'Нагрузка → восстановление → авторегуляция → прогноз. Один расчёт, без дублей (ACWR/Banister + PRI + прогноз)',
            tab: 'intelligence_hub' as any,
            sports: ['all', 'bb', 'pl', 'wl', 'arm', 'sm'],
            badge: badges.intelligence_hub,
          },
          {
            icon: '🦴',
            label: 'Суставы и ортопедия',
            desc: 'Единый инструмент: JSI теплокарта + анатомия риска + нагрузка + геометрия + недельный план + прехаб/FMS + замены',
            tab: 'joints_ortho' as any,
            sports: ['all', 'bb', 'pl', 'wl', 'arm', 'sm'],
            badge: badges.joints_ortho,
          },
          {
            icon: '⚖️',
            label: 'Метаболика',
            desc: 'Вода/шаги/КБЖУ/жир/кортизол — с/без ААС, один снапшот (EFSA/Helms/Navy)',
            tab: 'metabolic_hub' as any,
            sports: ['all', 'bb', 'pl', 'wl', 'arm', 'sm'],
            badge: badges.metabolic_hub,
          },
        ],
      },
      {
        icon: '🎯',
        label: 'Качество и диагностика',
        color: '#a855f7',
        tools: [
          {
            icon: '⭐',
            label: 'Качество',
            desc: '0-100 + MEV/MAV/MRV, проверка программы и авто-лечение',
            tab: 'quality_hub' as any,
            sports: ['all', 'bb', 'pl'],
            badge: badges.quality_hub,
          },
          {
            icon: '🔬',
            label: 'Диагностика',
            desc: 'Мастер движения 12 лифтов + видео + срывы (дневник)',
            tab: 'diagnostics_hub' as any,
            sports: ['all', 'bb', 'pl', 'wl', 'sm'],
          },
          {
            icon: '🤝',
            label: 'Арм-диагностика',
            desc: 'PRO арм: 8 движений × РУ/РА, хват, tendon, humerus → в Арм-конструктор',
            tab: 'arm_diagnostics_hub' as any,
            sports: ['all', 'arm'],
            badge: badges.arm_diagnostics_hub,
          },
          {
            icon: '🏋️',
            label: 'Армлифтинг-диагностика',
            desc: 'Снаряды: RT/Axle/Pinch/CoC/Hub/Excalibur → %WR → в Арм-конструктор',
            tab: 'arm_lifting_diagnostics' as any,
            sports: ['all', 'arm'],
            badge: badges.arm_lifting_diagnostics,
          },
          {
            icon: '🏋️',
            label: 'ТА-диагностика',
            desc: 'PRO ТА: рывок/взятие/толчок × фазы/углы/VBT/bar path → в ТА',
            tab: 'wl_diagnostics_hub' as any,
            sports: ['all', 'wl'],
            badge: badges.wl_diagnostics_hub,
          },
          {
            icon: '🏋️‍♂️',
            label: 'Стронг-диагностика',
            desc: 'PRO стронг: лог/йок/фермер/камни × хват/кор → в Стронг',
            tab: 'strongman_diagnostics_hub' as any,
            sports: ['all', 'sm'],
            badge: badges.strongman_diagnostics_hub,
          },
          {
            icon: '💪',
            label: 'ББ-диагностика',
            desc: 'PRO ББ: слабые/симметрия/стимул × MEV/ACWR/OHS/VBT → в ББ-авто',
            tab: 'bb_diagnostics_hub' as any,
            sports: ['all', 'bb'],
            badge: badges.bb_diagnostics_hub,
          },
        ],
      },
      {
        icon: '🛠',
        label: 'Инструменты сборки',
        color: '#22c55e',
        tools: [
          {
            icon: '📐',
            label: 'Объём-хаб',
            desc: 'Единый: MEV/MAV/MRV + тоннаж/КПШ + блины',
            tab: 'volume_hub' as any,
            sports: ['all', 'bb', 'pl', 'wl', 'sm'],
            badge: badges.volume_hub,
          },
          {
            icon: '🏋️',
            label: 'Лаборатория упражнений',
            desc: 'Каталог, биомеханика, умные замены под травму/зал',
            tab: 'exercise_lab',
            sports: ['all', 'bb', 'pl', 'wl', 'arm', 'sm'],
            badge: badges.exercise_lab,
          },
          {
            icon: '⏱️',
            label: 'Темп повторений',
            desc: 'Эксцентрика/пауза/концентрика + аудио/вибро метроном TUT',
            tab: 'tempo_hub' as any,
            sports: ['all', 'bb', 'pl', 'arm'],
            badge: badges.tempo_hub,
          },
        ],
      },
      {
        icon: '⚕',
        label: 'Периодизация',
        color: '#f59e0b',
        tools: [
          {
            icon: '🔄',
            label: 'Периодизация и тапер',
            desc: 'Единый: дизайнер/прогрессия/шаблоны/трекер/делоад + тейпер Banister + сплиты',
            tab: 'periodization_taper_hub' as any,
            sports: ['all', 'bb', 'pl', 'wl', 'arm', 'sm'],
            badge: badges.periodization_taper_hub,
          },
        ],
      },
      {
        icon: '💊',
        label: 'Подготовка к тренировке',
        color: '#ec4899',
        tools: [
          {
            icon: '🧪',
            label: 'Миксы',
            desc: 'Единый хаб: тренировочные (пред/интра/пост + контроль кофеина) + пресеты здоровья',
            tab: 'mix_hub' as any,
            sports: ['all', 'bb', 'pl', 'wl', 'arm', 'sm'],
            badge: badges.mix_hub,
          },
        ],
      },
    ],
    [badges],
  );

  const allTools = useMemo(() => categories.flatMap((c) => c.tools), [categories]);
  const favoriteCards = useMemo(
    () => favorites.map((t) => allTools.find((x) => String(x.tab) === t)).filter(Boolean) as ToolCard[],
    [favorites, allTools],
  );
  const recentCards = useMemo(
    () => recentTabs.map((t) => allTools.find((x) => String(x.tab) === t)).filter(Boolean) as ToolCard[],
    [recentTabs, allTools],
  );

  const q = search.trim().toLowerCase().replace(/ё/g, 'е');
  const visibleCategories = useMemo(() => {
    return categories
      .map((cat) => ({
        ...cat,
        tools: cat.tools.filter((t) => {
          const matchSport = sport === 'all' || t.sports.includes(sport);
          const matchQuery = !q || `${t.label} ${t.desc} ${cat.label}`.toLowerCase().replace(/ё/g, 'е').includes(q);
          return matchSport && matchQuery;
        }),
      }))
      .filter((cat) => cat.tools.length > 0);
  }, [q, sport, categories]);

  const handleExportAthleteReport = async (format: 'html' | 'text') => {
    try {
      if (format === 'text') {
        const text = buildAthleteProReportText(signals);
        const res = await copyOrShareText(text, 'Отчёт атлета PRO');
        const msg = res === 'failed' ? '⚠️ Не удалось скопировать отчёт' : '📋 Отчёт атлета PRO скопирован';
        setReportMsg(msg);
        notifyToast(msg, res === 'failed' ? 'warning' : 'success');
      } else {
        const html = buildAthleteProReportHtml(signals);
        const fileName = `athlete-pro-report-${localIsoDate()}.html`;
        if (isCapacitorNative()) {
          const ok = await saveTextFile(fileName, html);
          const msg = ok ? `📥 ${fileName} сохранён` : '⚠️ Не удалось сохранить отчёт';
          setReportMsg(msg);
          notifyToast(msg, ok ? 'success' : 'warning');
        } else {
          const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          setReportMsg(`📥 ${fileName} выгружен`);
          notifyToast(`📥 ${fileName} выгружен`, 'success');
        }
      }
      window.setTimeout(() => setReportMsg(''), 3500);
    } catch {
      setReportMsg('⚠️ Ошибка формирования отчёта');
      window.setTimeout(() => setReportMsg(''), 3500);
    }
  };

  return (
    <div className="train-inteldash" style={{ padding: '2px 0 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ padding: '0 4px', marginBottom: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 180 }}>
          <h3 style={{ margin: '0 0 2px', fontSize: 15, fontWeight: 800, color: '#fff' }}>
            ⚡ Интеллект тренировки
          </h3>
          <p style={{ margin: 0, fontSize: 10, color: '#fff', opacity: 0.85, lineHeight: 1.35 }}>
            Командный центр: живые KPI всех 16 хабов, сигналы на сегодня и единый отчёт атлета
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            data-testid="intel-report-copy"
            onClick={() => handleExportAthleteReport('text')}
            style={{
              minHeight: 44,
              padding: '8px 10px',
              borderRadius: 10,
              border: '1px solid rgba(59,130,246,0.35)',
              background: 'rgba(59,130,246,0.12)',
              color: '#93c5fd',
              fontSize: 10,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            📋 Отчёт
          </button>
          <button
            type="button"
            data-testid="intel-report-html"
            onClick={() => handleExportAthleteReport('html')}
            style={{
              minHeight: 44,
              padding: '8px 10px',
              borderRadius: 10,
              border: '1px solid rgba(0,230,138,0.35)',
              background: 'rgba(0,230,138,0.1)',
              color: '#00e68a',
              fontSize: 10,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            📄 Отчёт PRO
          </button>
        </div>
      </div>

      {reportMsg && (
        <div role="status" style={{ fontSize: 11, fontWeight: 700, color: '#00e68a', padding: '0 4px' }}>
          {reportMsg}
        </div>
      )}

      {/* Умные действия сегодня */}
      {!q && dailyBrief.length > 0 && (
        <div
          data-testid="intel-daily-brief"
          style={{
            borderRadius: 14,
            padding: 10,
            background: 'linear-gradient(135deg, rgba(16,185,129,0.08), rgba(59,130,246,0.08))',
            border: '1px solid rgba(0,230,138,0.22)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 800, color: '#00e68a', letterSpacing: 0.3 }}>
            ⚡ Умные действия сегодня
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 6 }}>
            {dailyBrief.map((sig) => {
              const col = sig.severity === 'critical' ? '#ef4444' : sig.severity === 'warning' ? '#f59e0b' : '#60a5fa';
              return (
                <div
                  key={sig.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'rgba(24,24,27,0.55)',
                    borderLeft: `3px solid ${col}`,
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ fontSize: 16 }}>{sig.icon}</span>
                  <div style={{ flex: 1, minWidth: 140 }}>
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#fff' }}>{sig.title}</div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)', lineHeight: 1.3 }}>{sig.detail}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenTool(sig.targetTab as TrainingTab)}
                    style={{
                      minHeight: 44,
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: `1px solid ${col}55`,
                      background: `${col}18`,
                      color: col,
                      fontSize: 10,
                      fontWeight: 800,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {sig.ctaLabel} →
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Быстрый поиск по 16 хабам */}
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

      {/* Фильтр по виду спорта */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Фильтр по виду спорта">
        {SPORT_FILTERS.map((sf) => {
          const active = sport === sf.id;
          return (
            <button
              key={sf.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSport(sf.id)}
              style={{
                minHeight: 44,
                padding: '6px 12px',
                borderRadius: 20,
                border: active ? '1px solid #00e68a' : '1px solid rgba(255,255,255,0.1)',
                background: active ? 'rgba(0,230,138,0.14)' : 'rgba(24,24,27,0.45)',
                color: active ? '#00e68a' : '#fff',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {sf.label}
            </button>
          );
        })}
      </div>

      {/* Избранные хабы (⭐) */}
      {!q && favoriteCards.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }} data-testid="intel-favorites">
          <span style={{ fontSize: 10, color: '#fbbf24', fontWeight: 800 }}>⭐ Избранные:</span>
          {favoriteCards.map((t) => (
            <button
              key={`fav-${t.tab}`}
              type="button"
              onClick={() => handleOpenTool(t.tab)}
              style={{
                minHeight: 44,
                padding: '6px 12px',
                borderRadius: 20,
                border: '1px solid rgba(251,191,36,0.38)',
                background: 'rgba(251,191,36,0.1)',
                color: '#fde68a',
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
        <div
          style={{
            padding: 14,
            borderRadius: 12,
            textAlign: 'center',
            fontSize: 12,
            color: 'rgba(255,255,255,0.75)',
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid rgba(255,255,255,0.08)',
          }}
        >
          По запросу «{search}» хабы не найдены.
        </div>
      )}

      {visibleCategories.map((cat) => {
        const isCollapsed = !q && sport === 'all' && !!collapsed[cat.label];
        return (
          <div
            key={cat.label}
            style={{
              borderRadius: 14,
              overflow: 'hidden',
              background: 'rgba(24,24,27,0.22)',
              borderTop: `1px solid ${isCollapsed ? 'rgba(255,255,255,0.04)' : cat.color + '22'}`,
              borderRight: `1px solid ${isCollapsed ? 'rgba(255,255,255,0.04)' : cat.color + '22'}`,
              borderBottom: `1px solid ${isCollapsed ? 'rgba(255,255,255,0.04)' : cat.color + '22'}`,
              borderLeft: `3px solid ${cat.color}`,
            }}
          >
            <button
              type="button"
              onClick={() => toggle(cat.label)}
              aria-expanded={!isCollapsed}
              style={{
                width: '100%',
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '10px 12px',
                cursor: 'pointer',
                border: 'none',
                textAlign: 'left',
                background: isCollapsed
                  ? `linear-gradient(135deg, ${cat.color}14, rgba(255,255,255,0.01))`
                  : `linear-gradient(135deg, ${cat.color}22, ${cat.color}0F)`,
                borderBottom: isCollapsed ? 'none' : `1px solid ${cat.color}1E`,
                transition: 'all 0.2s ease',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: `linear-gradient(135deg, ${cat.color}, ${cat.color}CC)`,
                    boxShadow: `0 2px 10px ${cat.color}35`,
                    fontSize: 14,
                    flexShrink: 0,
                  }}
                >
                  {cat.icon}
                </span>
                <span style={{ minWidth: 0 }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      color: cat.color,
                      textTransform: 'uppercase',
                      letterSpacing: 0.4,
                      display: 'block',
                      lineHeight: 1,
                    }}
                  >
                    {cat.label}
                  </span>
                  <span style={{ fontSize: 10, color: '#fff', opacity: 0.65, display: 'block', marginTop: 2 }}>
                    {ruCount(cat.tools.length, RU_TOOLS)}
                  </span>
                </span>
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <span
                  style={{
                    fontSize: 10,
                    padding: '2px 7px',
                    borderRadius: 20,
                    background: isCollapsed ? 'rgba(255,255,255,0.06)' : cat.color + '18',
                    border: `1px solid ${isCollapsed ? 'rgba(255,255,255,0.08)' : cat.color + '28'}`,
                    color: isCollapsed ? 'rgba(255,255,255,0.55)' : cat.color,
                    fontWeight: 700,
                  }}
                >
                  {cat.tools.length}
                </span>
                <span
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 6,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: isCollapsed ? 'rgba(255,255,255,0.06)' : cat.color + '18',
                    border: `1px solid ${isCollapsed ? 'rgba(255,255,255,0.08)' : cat.color + '28'}`,
                    color: isCollapsed ? 'rgba(255,255,255,0.55)' : cat.color,
                    fontSize: 10,
                    transform: isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                    transition: 'transform 0.2s',
                  }}
                >
                  {isCollapsed ? '▶' : '▼'}
                </span>
              </span>
            </button>

            {!isCollapsed && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, padding: '6px' }}>
                {cat.tools.map((t) => {
                  const key = String(t.tab);
                  const isFav = favorites.includes(key);
                  return (
                    <div
                      key={t.tab}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        borderRadius: 10,
                        background: 'rgba(255,255,255,0.03)',
                        border: `1px solid ${isFav ? 'rgba(251,191,36,0.35)' : 'rgba(255,255,255,0.05)'}`,
                        position: 'relative',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenTool(t.tab)}
                        style={{
                          flex: 1,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                          padding: '10px 38px 10px 8px',
                          minHeight: 44,
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                          textAlign: 'left',
                          color: '#fff',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 1, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 15 }}>{t.icon}</span>
                          <span style={{ fontSize: 11, fontWeight: 700, color: cat.color, lineHeight: 1.2 }}>
                            {t.label}
                          </span>
                        </div>
                        {t.badge && (
                          <span
                            style={{
                              alignSelf: 'flex-start',
                              fontSize: 10,
                              fontWeight: 700,
                              color: t.badge.color,
                              padding: '1px 6px',
                              borderRadius: 4,
                              background: t.badge.color + '18',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {t.badge.text}
                          </span>
                        )}
                        <span style={{ fontSize: 10, color: '#fff', opacity: 0.9, lineHeight: 1.3 }}>{t.desc}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={isFav ? `Убрать ${t.label} из избранного` : `Закрепить ${t.label} в избранном`}
                        aria-pressed={isFav}
                        onClick={() => toggleFavorite(key)}
                        style={{
                          position: 'absolute',
                          top: 2,
                          right: 2,
                          width: 36,
                          minHeight: 44,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                          color: isFav ? '#fbbf24' : 'rgba(255,255,255,0.4)',
                          fontSize: 14,
                        }}
                      >
                        {isFav ? '★' : '☆'}
                      </button>
                    </div>
                  );
                })}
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
              padding: '10px 12px',
              borderRadius: 10,
              cursor: 'pointer',
              border: '1px solid rgba(0,230,138,0.25)',
              background: 'rgba(0,230,138,0.06)',
              color: '#00e68a',
              fontWeight: 700,
              fontSize: 11,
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
