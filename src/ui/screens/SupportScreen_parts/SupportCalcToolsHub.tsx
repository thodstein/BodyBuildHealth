/**
 * SupportCalcToolsHub.tsx — хаб «Точечные расчёты» (бывший «Расчёты выбора препаратов»).
 *
 * Позиционирование (docs/SUPPORT-CALC-HUB-MASTER-PLAN-2026-12.md §0.1):
 *  - ГЛАВНЫЙ калькулятор — калькулятор поддержки (`AutoCalculator`), он строит план;
 *  - этот хаб — точечный помощник: 6 независимых инструментов, по одному вопросу;
 *  - «6 в 1 / один выбор питает все расчёты» — снятое обещание: общего стейта здесь нет;
 *  - для ААС/рецептурных — не дозируем, а ведём в главный калькулятор;
 *  - медицинская рамка — `MedicalDisclaimer`.
 */
import React, { useEffect, useState } from 'react';
import { SupportBioavailability } from './SupportBioavailability';
import { SupportEffectiveDose } from './SupportEffectiveDose';
import { UnifiedSynergyCalculator } from './UnifiedSynergyCalculator';
import { SupportTimingPlanner } from './SupportTimingPlanner';
import { SupportAnalogCalculator } from './SupportAnalogCalculator';
import { SupportSubstancePassport } from './SupportSubstancePassport';
import { MedicalDisclaimer } from './MedicalDisclaimer';
import { useCalcT } from '../support-calc-i18n';

const ACCENT = '#00e68a';
const GLASS: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  transition: 'all 0.18s ease',
} as any;
const CARD: React.CSSProperties = { ...GLASS, borderRadius: 14, padding: 12, marginBottom: 10 } as any;

type CalcToolsMode = 'bioavailability' | 'dose' | 'synergy_calc' | 'timing' | 'analog' | 'passport';

const MODE_DEFS: Array<{ m: CalcToolsMode; label: string; icon: string; desc: string; accent: string; hint: string }> =
  [
    {
      m: 'bioavailability',
      label: 'Биодоступность',
      icon: '🧬',
      desc: 'Формы, эквивалент, усилители',
      accent: '#a78bfa',
      hint: 'Точечно: формы и био конкретного вещества',
    },
    {
      m: 'dose',
      label: 'Расчёт дозы',
      icon: '🧮',
      desc: 'Доза по весу/цели и анализам',
      accent: '#00e68a',
      hint: 'Окно · предел · ориентир плана',
    },
    {
      m: 'synergy_calc',
      label: 'Синергия',
      icon: '🧬',
      desc: 'Совместимость стека',
      accent: '#60a5fa',
      hint: 'Совместимость · конфликты · истощения',
    },
    {
      m: 'timing',
      label: 'Тайминг',
      icon: '⏰',
      desc: 'Расписание приёма',
      accent: '#f59e0b',
      hint: 'Утро/день/вечер · еда · ААС-зона',
    },
    {
      m: 'analog',
      label: 'Аналоги',
      icon: '🔄',
      desc: 'Замены среди БАДов',
      accent: '#ec4899',
      hint: 'Только БАД ↔ БАД, без ААС',
    },
    {
      m: 'passport',
      label: 'Паспорт',
      icon: '📄',
      desc: 'Всё о веществе',
      accent: '#22d3ee',
      hint: 'Био + доза + тайминг + лабы',
    },
  ];

const MODE_STORAGE_KEY = 'he_calchub_mode_v1';

function readStoredMode(): CalcToolsMode | null {
  try {
    const raw = localStorage.getItem(MODE_STORAGE_KEY);
    return MODE_DEFS.some((d) => d.m === raw) ? (raw as CalcToolsMode) : null;
  } catch {
    return null;
  }
}

export interface SupportCalcToolsHubProps {
  s: Record<string, any>;
  initialMode?: CalcToolsMode;
  labs?: Array<{ code?: string; name?: string; value?: number; unit?: string; date?: string }>;
  course?: Array<{
    substanceId?: string;
    doseValue?: number;
    doseUnit?: string;
    frequency?: string | number;
    startWeek?: number;
    endWeek?: number;
  }>;
  phase?: string;
  courseWeek?: number;
  onOpenMainCalculator?: () => void;
}

export const SupportCalcToolsHub: React.FC<SupportCalcToolsHubProps> = ({
  s,
  initialMode,
  labs,
  course,
  phase,
  courseWeek,
  onOpenMainCalculator,
}) => {
  const { t } = useCalcT();
  const [mode, setMode] = useState<CalcToolsMode>(() => initialMode ?? readStoredMode() ?? 'bioavailability');
  const active = MODE_DEFS.find((d) => d.m === mode)!;
  useEffect(() => {
    try {
      localStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch {
      /* quota/private */
    }
  }, [mode]);

  return (
    <div
      className="sup-calctools"
      data-hub="point"
      style={{
        padding: '8px 4px 24px',
        color: '#fff',
        maxWidth: 760,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <div
        style={{
          ...CARD,
          padding: 16,
          background: 'var(--surface-1, #12161d)',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          position: 'relative',
          overflow: 'hidden',
          borderRadius: 18,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, position: 'relative' }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'var(--accent, #00e68a)',
              color: 'var(--accent-contrast, #06281c)',
              fontWeight: 900,
              fontSize: 18,
              boxShadow: 'none',
              flexShrink: 0,
            }}
          >
            🧮
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--text, #f8fafc)', lineHeight: 1.15, letterSpacing: '-0.3px' }}>
              {t('Точечные расчёты')}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary, rgba(248,250,252,0.82))', lineHeight: 1.35 }}>
              {t('6 инструментов · помощник, не второй калькулятор')}
            </div>
          </div>
          <button
            data-main-calc-handoff="1"
            onClick={() => onOpenMainCalculator?.()}
            style={{
              padding: '8px 12px',
              borderRadius: 20,
              cursor: 'pointer',
              minHeight: 44,
              minWidth: 44,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              color: ACCENT,
              fontSize: 11,
              fontWeight: 800,
              whiteSpace: 'nowrap',
            }}
          >
            {t('Калькулятор поддержки')}
          </button>
        </div>
        <div
          style={{
            fontSize: 11.5,
            color: 'var(--text-secondary, rgba(248,250,252,0.82))',
            background: 'var(--surface-2, #181d26)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            borderRadius: 12,
            padding: '10px 12px',
            lineHeight: 1.5,
            position: 'relative',
          }}
        >
          <b style={{ color: 'var(--text, #f8fafc)' }}>{t('Как это работает:')}</b>
          {t(' каждый инструмент отвечает на один точечный вопрос (форма, доза, синергия, тайминг, замена, паспорт). Полный план, стек и расписание строит')}
          <b style={{ color: ACCENT }}>{t(' калькулятор поддержки')}</b>
          {t('. ААС и рецептурные здесь не дозируются.')}
        </div>
      </div>

      <MedicalDisclaimer compact />

      <div
        style={{
          position: 'static',
          top: 0,
          zIndex: 5,
          margin: '0 0 10px',
          padding: '8px 8px',
          background: 'var(--surface-1, #12161d)',
          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          display: 'flex',
          gap: 6,
          overflowX: 'auto',
          scrollbarWidth: 'none',
        }}
      >
        {MODE_DEFS.map(({ m, label, icon, desc, accent }) => {
          const labelT = t(label);
          const descT = t(desc);
          const isActive = mode === m;
          return (
            <button
              key={m}
              className="support-pill"
              data-active={isActive}
              aria-pressed={isActive}
              onClick={() => setMode(m)}
              title={descT}
              style={{
                flex: '0 0 auto',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 11px',
                minHeight: 44,
                minWidth: 44,
                borderRadius: 20,
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 800,
                whiteSpace: 'nowrap',
                border: isActive ? `1px solid ${accent}` : '1px solid rgba(255,255,255,0.08)',
                background: isActive ? `${accent}18` : 'rgba(255,255,255,0.04)',
                color: isActive ? accent : '#fff',
                transition: 'all 0.16s',
              }}
            >
              <span>{icon}</span> {labelT}
            </button>
          );
        })}
      </div>

      <div style={{ ...CARD, padding: 0, overflow: 'hidden', background: 'rgba(24,24,27,0.30)' }}>
        <div
          style={{
            padding: '8px 10px',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span
            style={{
              width: 26,
              height: 26,
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: `${active.accent}18`,
              border: `1px solid ${active.accent}33`,
              fontSize: 14,
            }}
          >
            {active.icon}
          </span>
          <div>
            <div style={{ fontSize: 12, fontWeight: 900, color: active.accent }}>
              {t(active.label)} · {t(active.desc)}
            </div>
            <div style={{ fontSize: 10, color: '#fff' }}>{t(active.hint)}</div>
          </div>
        </div>
        <div style={{ padding: 10 }}>
          {mode === 'bioavailability' && <SupportBioavailability s={s} />}
          {mode === 'dose' && (
            <SupportEffectiveDose
              labs={labs}
              course={course}
              phase={phase}
              courseWeek={courseWeek}
              onOpenMainCalculator={onOpenMainCalculator}
            />
          )}
          {mode === 'synergy_calc' && <UnifiedSynergyCalculator s={s} />}
          {mode === 'timing' && <SupportTimingPlanner />}
          {mode === 'analog' && <SupportAnalogCalculator />}
          {mode === 'passport' && <SupportSubstancePassport />}
        </div>
      </div>

      <div
        style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', textAlign: 'center', marginTop: 10, lineHeight: 1.45 }}
      >
        {t('Точечный помощник: один вопрос — один ответ. План, стек и расписание — в калькуляторе поддержки.')}
      </div>
    </div>
  );
};

export default SupportCalcToolsHub;
