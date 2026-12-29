import React, { Suspense, useState, useEffect } from 'react';
import { useProfileRefresh } from '../../core/profile-manager';
import { getAppPlatform } from '../../core/app-platform';
import { DashboardNative } from './DashboardScreen.native';

/** Windows desktop: «Пульт» — отдельный desktop-only чанк (web/APK его не грузят). */
const DesktopHome = React.lazy(() => import('../desktop/DesktopHome'));
import { HeroImg } from '../HeroImg';
import { getSymptomDiaryStats } from '../../engines/symptom-diary.engine';
import { getAdherenceStats } from '../../engines/symptom-adherence.engine';
import { NativeIcon } from '../native/NativeIcons';
import { ruAdjCount, ruCount, RU_SYMPTOMS } from '../../engines/ru-plural';

type ScreenId =
  | 'dashboard'
  | 'pharma'
  | 'course'
  | 'peptides'
  | 'nutrition'
  | 'plan'
  | 'substances'
  | 'labs'
  | 'risks'
  | 'profile'
  | 'predictive'
  | 'marketplace'
  | 'articles'
  | 'assistant'
  | 'gamification'
  | 'fertility-pct'
  | 'reports'
  | 'integrations'
  | 'role-management'
  | 'support'
  | 'training'
  | 'training:runtime'
  | 'calendar'
  | 'notes';

interface Props {
  onNavigate?: (screen: ScreenId) => void;
}

const ATH_CARD: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  borderRadius: 'var(--ath-radius, 14px)',
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
  minWidth: 0,
  boxSizing: 'border-box',
};

const RU_FINDINGS = ['находка', 'находки', 'находок'] as const;
const RU_PRESCRIPTIONS = ['назначение', 'назначения', 'назначений'] as const;

const QUICK_ACTIONS: { id: ScreenId; icon: string; label: string; color: string }[] = [
  { id: 'profile', icon: 'user', label: 'Профиль', color: 'var(--accent-purple, #a78bfa)' },
  { id: 'marketplace', icon: 'bag', label: 'Магазин', color: 'var(--warning, #f59e0b)' },
  { id: 'articles', icon: 'bookOpen', label: 'Статьи', color: 'var(--accent-cyan, #38bdf8)' },
];

export const DashboardScreen: React.FC<Props> = ({ onNavigate }) => {
  const [symptomStats, setSymptomStats] = useState(() => getSymptomDiaryStats());
  const [adherence, setAdherence] = useState(() => getAdherenceStats());
  const [drugWarnings, setDrugWarnings] = useState<{
    date: string;
    count: number;
    highCount: number;
    warnings: string[];
  } | null>(() => {
    try {
      const d = localStorage.getItem('he_drug_warnings');
      return d ? JSON.parse(d) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    setSymptomStats(getSymptomDiaryStats());
    setAdherence(getAdherenceStats());
    try {
      const d = localStorage.getItem('he_drug_warnings');
      setDrugWarnings(d ? JSON.parse(d) : null);
    } catch {}
  }, []);

  // Telegram Mini App: высота вьюпорта + safe-area, чтобы херо был ровно на весь экран без обрезки сверху/снизу
  useEffect(() => {
    try {
      const tg = (window as any).Telegram?.WebApp;
      if (!tg) return;
      const setH = () => {
        const h = tg.viewportHeight || tg.viewportStableHeight;
        if (h && h > 0) document.documentElement.style.setProperty('--tg-viewport-height', h + 'px');
        const st = tg.safeAreaInsetTop ?? tg.safeAreaInset?.top ?? 0;
        const sb = tg.safeAreaInsetBottom ?? tg.safeAreaInset?.bottom ?? 0;
        document.documentElement.style.setProperty('--tg-safe-top', st + 'px');
        document.documentElement.style.setProperty('--tg-safe-bottom', sb + 'px');
      };
      setH();
      tg.onEvent?.('viewportChanged', setH);
      return () => {
        try {
          tg.offEvent?.('viewportChanged', setH);
        } catch {}
      };
    } catch {}
  }, []);

  // APK: PRO-домашний экран. Windows: «Пульт» (DesktopHome). Telegram/web — Athletic Precision hero.
  const platform = getAppPlatform();
  if (platform === 'desktop') {
    return (
      <Suspense fallback={<div className="screen dashboard" data-desktop="home-loading" />}>
        <DesktopHome onNavigate={(target) => onNavigate?.(target as ScreenId)} />
      </Suspense>
    );
  }
  const isNative = platform === 'native';

  return isNative ? (
    <DashboardNative onNavigate={onNavigate} />
  ) : (
    <div
      className="screen dashboard ath-scope"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: 'var(--tg-viewport-height, 100dvh)',
        minHeight: 'var(--tg-viewport-height, 100dvh)',
        maxHeight: 'var(--tg-viewport-height, 100dvh)',
        overflowY: 'auto',
        overflowX: 'hidden',
        WebkitOverflowScrolling: 'touch' as any,
        background: 'var(--surface-canvas, #090b0f)',
        isolation: 'isolate',
        padding: 0,
        boxSizing: 'border-box',
        contain: 'paint' as any,
      }}
    >
      <HeroImg
        webp="/hero-main.webp?v=20260910"
        src="/hero-main.png?v=20260910"
        alt=""
        decoding="async"
        fetchPriority={'high' as any}
        draggable={false}
        className="hero-fullscreen-img"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'center center',
          background: 'var(--surface-canvas, #090b0f)',
          opacity: 0.38,
          transform: 'translateZ(0)',
          pointerEvents: 'none',
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(9,11,15,0.88) 0%, rgba(9,11,15,0.8) 20%, rgba(9,11,15,0.72) 42%, rgba(9,11,15,0.84) 68%, var(--surface-canvas, #090b0f) 94%)',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          position: 'relative',
          zIndex: 1,
          width: '100%',
          maxWidth: 760,
          margin: '0 auto',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          padding:
            'calc(22px + env(safe-area-inset-top, 0px) + var(--tg-safe-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) calc(var(--tabbar-clear, 120px) + 16px) max(16px, env(safe-area-inset-left, 0px))',
        }}
      >
        <header style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: 'var(--text-dim, rgba(248,250,252,0.68))',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 6,
                height: 6,
                borderRadius: 999,
                background: 'var(--accent, #00e68a)',
                display: 'inline-block',
                flexShrink: 0,
              }}
            />
            BodyBuildHealth · Anabolic Insight
          </div>
          <h1
            style={{
              margin: 0,
              fontSize: 'clamp(26px, 6vw, 36px)',
              lineHeight: 1.05,
              fontWeight: 900,
              letterSpacing: '-0.02em',
              color: 'var(--text, #f8fafc)',
            }}
          >
            Точные данные. Сильный результат.
          </h1>
          <p
            style={{
              margin: 0,
              maxWidth: 520,
              fontSize: 13.5,
              lineHeight: 1.45,
              color: 'var(--text-dim, rgba(248,250,252,0.68))',
              letterSpacing: '-0.01em',
            }}
          >
            Тренировки, питание, анализы и фарма-контроль — в одном месте.
          </p>
        </header>

        {(symptomStats.activeSymptoms > 0 || (drugWarnings && drugWarnings.highCount > 0)) && (
          <div style={{ display: 'grid', gap: 10 }}>
            {symptomStats.activeSymptoms > 0 && (
              <div style={{ ...ATH_CARD, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 10,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                      color: 'var(--warning, #f59e0b)',
                    }}
                  >
                    <NativeIcon name="activity" size={18} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="ath-micro-label" style={{ color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
                      Дневник симптомов
                    </div>
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 800,
                        letterSpacing: '-0.02em',
                        lineHeight: 1.25,
                        color: 'var(--text, #f8fafc)',
                      }}
                    >
                      {ruAdjCount(symptomStats.activeSymptoms, ['активный', 'активных', 'активных'], RU_SYMPTOMS)}
                    </div>
                  </div>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                    gap: 8,
                  }}
                >
                  {[
                    { label: 'Лучше', value: symptomStats.improving, color: 'var(--ok, #22c55e)' },
                    { label: 'Стабильно', value: symptomStats.stable, color: 'var(--warning, #f59e0b)' },
                    { label: 'Хуже', value: symptomStats.worsening, color: 'var(--danger, #ef4444)' },
                    {
                      label: 'Закрыто',
                      value: symptomStats.resolved,
                      color: 'var(--text-dim, rgba(248,250,252,0.68))',
                    },
                  ].map((m) => (
                    <div
                      key={m.label}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        minWidth: 0,
                      }}
                    >
                      <div
                        className="ath-num"
                        style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.1, color: m.color }}
                      >
                        {m.value}
                      </div>
                      <div
                        style={{
                          marginTop: 2,
                          fontSize: 10,
                          color: 'var(--text-dim, rgba(248,250,252,0.68))',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {m.label}
                      </div>
                    </div>
                  ))}
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    flexWrap: 'wrap',
                    marginTop: 10,
                    fontSize: 11.5,
                    color: 'var(--text-dim, rgba(248,250,252,0.68))',
                  }}
                >
                  <span>
                    Средний балл:{' '}
                    <b className="ath-num" style={{ color: 'var(--text, #f8fafc)' }}>
                      {symptomStats.todayScore}/10
                    </b>
                  </span>
                  {adherence.activeCount > 0 && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <NativeIcon name="pill" size={13} />
                      {ruCount(adherence.activeCount, RU_PRESCRIPTIONS)} · приверженность{' '}
                      <b className="ath-num" style={{ color: 'var(--text, #f8fafc)' }}>
                        {adherence.adherence7d}%
                      </b>
                    </span>
                  )}
                </div>
              </div>
            )}

            {drugWarnings && drugWarnings.highCount > 0 && (
              <div
                style={{
                  ...ATH_CARD,
                  padding: 14,
                  borderLeft: '3px solid var(--danger, #ef4444)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 10,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                      color: 'var(--danger, #ef4444)',
                    }}
                  >
                    <NativeIcon name="alertTriangle" size={18} />
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="ath-micro-label" style={{ color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
                      Лекарственные взаимодействия
                    </div>
                    <div
                      style={{
                        fontSize: 14,
                        fontWeight: 800,
                        letterSpacing: '-0.02em',
                        lineHeight: 1.25,
                        color: 'var(--text, #f8fafc)',
                      }}
                    >
                      {ruCount(drugWarnings.count, RU_FINDINGS)} ·{' '}
                      <span style={{ color: 'var(--danger, #ef4444)' }}>
                        {ruAdjCount(drugWarnings.highCount, ['критическая', 'критические', 'критических'], RU_FINDINGS)}
                      </span>
                    </div>
                  </div>
                </div>
                {Array.isArray(drugWarnings.warnings) && drugWarnings.warnings.length > 0 && (
                  <div
                    style={{
                      marginTop: 8,
                      fontSize: 11.5,
                      lineHeight: 1.45,
                      color: 'var(--text-dim, rgba(248,250,252,0.68))',
                    }}
                  >
                    {(drugWarnings.warnings || []).join(' · ')}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div style={{ display: 'grid', gap: 10 }}>
          <div
            className="ath-micro-label"
            style={{ letterSpacing: '0.08em', color: 'var(--text-dim, rgba(248,250,252,0.68))' }}
          >
            Быстрый доступ
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
            {QUICK_ACTIONS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => onNavigate?.(a.id)}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border-strong, rgba(255,255,255,0.16))';
                  e.currentTarget.style.background = 'var(--surface-2, #181d26)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border-subtle, rgba(255,255,255,0.08))';
                  e.currentTarget.style.background = 'var(--surface-1, #12161d)';
                }}
                style={{
                  ...ATH_CARD,
                  minHeight: 92,
                  padding: 12,
                  justifyContent: 'space-between',
                  alignItems: 'stretch',
                  cursor: 'pointer',
                  textAlign: 'left',
                  color: 'var(--text, #f8fafc)',
                  fontFamily: 'inherit',
                  transition: 'background-color 0.16s ease, border-color 0.16s ease',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    color: a.color,
                  }}
                >
                  <NativeIcon name={a.icon} size={20} />
                </span>
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    width: '100%',
                    fontSize: 13,
                    fontWeight: 700,
                    letterSpacing: '-0.01em',
                    color: 'var(--text, #f8fafc)',
                  }}
                >
                  {a.label}
                  <span
                    aria-hidden="true"
                    style={{
                      marginLeft: 'auto',
                      display: 'inline-flex',
                      color: 'var(--text-faint, rgba(248,250,252,0.48))',
                    }}
                  >
                    <NativeIcon name="chevronRight" size={14} />
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
