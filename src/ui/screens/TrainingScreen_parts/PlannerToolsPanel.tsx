/** PlannerToolsPanel.tsx — инструменты планирования, доступные прямо в зоне «Планировщик».
 * Только инструменты, релевантные планированию — каждый подключён к planner-bridge.
 * Состав подобран под режим (ПЛ-авто / ББ-авто / Ручной сбор).
 * ПЛ-авто: все инструменты из «⚡ Интеллект тренировки» как отдельные красивые раскрывающиеся карточки. */
import React, { useState, lazy, Suspense } from 'react';

// Инструменты грузятся по требованию: в панели одновременно раскрыт максимум
// один, а все хабы вместе — сотни килобайт, которые раньше приезжали вместе с
// ББ-авто (≈85 запросов и второй длинный таск). См. docs/UI-PERF-PASS-2026-11.md.
const UnifiedIntelligenceHub = lazy(() =>
  import('./UnifiedIntelligenceHub').then((m) => ({ default: m.UnifiedIntelligenceHub })),
);
const BiomechanicsLabHub = lazy(() =>
  import('./BiomechanicsLabHub').then((m) => ({ default: m.BiomechanicsLabHub })),
);
const StrengthAnalysisHub = lazy(() =>
  import('./StrengthAnalysisHub').then((m) => ({ default: m.StrengthAnalysisHub })),
);
const QualityHub = lazy(() => import('./QualityHub').then((m) => ({ default: m.QualityHub })));
const DiagnosticsHub = lazy(() => import('./DiagnosticsHub').then((m) => ({ default: m.DiagnosticsHub })));
const JointMasterCard = lazy(() => import('./JointMasterCard').then((m) => ({ default: m.JointMasterCard })));
const PeriodizationHub = lazy(() => import('./PeriodizationHub').then((m) => ({ default: m.PeriodizationHub })));
const ExerciseLabMerged = lazy(() => import('./ExerciseLabMerged'));
const VolumeHub = lazy(() => import('./VolumeHub').then((m) => ({ default: m.VolumeHub })));
const MixHub = lazy(() => import('./MixHub').then((m) => ({ default: m.MixHub })));
const MetabolicHub = lazy(() => import('../Shared/MetabolicHub').then((m) => ({ default: m.MetabolicHub })));
const ToolsHub = lazy(() => import('./ToolsHub').then((m) => ({ default: m.ToolsHub })));
const RirForecastHub = lazy(() => import('./RirForecastHub').then((m) => ({ default: m.RirForecastHub })));
const TrainingSafetyHub = lazy(() => import('./TrainingSafetyHub').then((m) => ({ default: m.TrainingSafetyHub })));

// ББ-специфичные (SplitGen/VolumeOptimizer удалены — без дублей)
const TempoTab = lazy(() => import('./TempoTab').then((m) => ({ default: m.TempoTab })));

interface ToolDef {
  id: string;
  title: string;
  icon: string;
  short: string;
  accent: string;
  desc: string;
  render: () => React.ReactNode;
}

const goManual = () => {
  const fn = (window as any).__navigateToTrainingTab;
  if (typeof fn === 'function') fn('programcalc');
};

// обёртки с пропсами-заглушками (берут данные из профиля/дневника внутри хабов где нужно)
const QualityWrap = () => <QualityHub onBuildPlan={goManual} />;
const DiagnosticsWrap = () => (
  <DiagnosticsHub
    sessions={[] as any}
    tprofile={{} as any}
    readinessRecovery={70}
    readinessFatigue={30}
    mesoWeeks={12}
    missedSessions={0}
    currentVolume={18}
    currentRir={null}
  />
);

const TOOLS: Record<'pl' | 'bb', ToolDef[]> = {
  // ═══ ПЛ-АВТО — все инструменты Интеллекта ═══
  pl: [
    {
      id: 'intel',
      title: 'Интеллект тренировки',
      icon: '⚡',
      accent: 'var(--accent, #00e68a)',
      short: 'Единый пульт: нагрузка → восстановление → авторегуляция → прогноз',
      desc: 'ACWR/Banister/monotony · сон/HRV/готовность · PRI/RPE-вес · Хольт/what-if — один снапшот, без дублей',
      render: () => <UnifiedIntelligenceHub />,
    },
    {
      id: 'biomechanics',
      title: 'Биомеханика · пучки · CV',
      icon: '🧬',
      accent: 'var(--accent-cyan, #38bdf8)',
      short: '3D-симулятор (PBR .glb) · пучки · видеоанализ техники · What-If · VBT',
      desc: 'Офлайн-ядро: обратная динамика, 32 упражнения, Heatmap пучков, on-device CV, VBT, Safe Zone/Rehab, матчмейкер и архетип',
      render: () => <BiomechanicsLabHub />,
    },
    {
      id: 'strength',
      title: 'Анализ силы',
      icon: '🏋️',
      accent: 'var(--info, #1e90ff)',
      short: '1RM (7 формул), VBT, относительная сила, нормативы, аналитика',
      desc: 'Один снапшот пол/вес/присед/жим/тяга → 5 секций: 1RM · VBT · отн.сила · нормативы · аналитика',
      render: () => <StrengthAnalysisHub />,
    },
    {
      id: 'diagnostics',
      title: 'Диагностика движения',
      icon: '🔬',
      accent: 'var(--info, #1e90ff)',
      short: '9 лифтов: углы, траектория штанги, скорость, видео',
      desc: 'Мастер 9 движений + мёртвые точки + лимитеры + VBT + видео — точечные коррекции в план',
      render: () => <DiagnosticsWrap />,
    },
    {
      id: 'joints',
      title: 'Суставы и ортопедия',
      icon: '🦴',
      accent: 'var(--danger, #ff4757)',
      short: 'JSI теплокарта · анатомия · нагрузка · прехаб · видео',
      desc: '9 блоков в одном скролле: JSI → анатомия → нагрузка → геометрия → прехаб → недельный план → видео',
      render: () => <JointMasterCard />,
    },
    {
      id: 'volume',
      title: 'Объём-хаб',
      icon: '📐',
      accent: 'var(--success, #22c55e)',
      short: 'MEV/MAV/MRV · тоннаж/КПШ · блины',
      desc: 'Один расчёт объёма: пер-мышца MEV/MAV/MRV · тоннаж/КПШ/УОИ · блины 8 грифов — без дублей',
      render: () => <VolumeHub division="pl" initialMode="volume" />,
    },
    {
      id: 'tempo',
      title: 'Темп повторений',
      icon: '⏱️',
      accent: 'var(--warning, #ffa502)',
      short: 'Эксцентрика/пауза/концентрика/пауза по цели — полный контроль TUT (дубль Интеллекта).',
      desc: 'Темп по цели тренировки: эксцентрика/паузы/концентрика — один источник (Интеллект → Темп)',
      render: () => <TempoTab />,
    },
    {
      id: 'lab',
      title: 'Лаборатория упражнений',
      icon: '🧬',
      accent: 'var(--accent-cyan, #38bdf8)',
      short: 'Подбор · техника · PRO+замена · сравнение',
      desc: '4 шага: подбор+нагрузка/блины/тоннаж/1RM/VBT + техника + force-векторы + сравнение — каталог drawer',
      render: () => <ExerciseLabMerged />,
    },
    {
      id: 'tools',
      title: 'PRI / схема повторов',
      icon: '🧠',
      accent: 'var(--accent-purple, #a78bfa)',
      short: 'PRI готовность → объём/RIR + схема повторов',
      desc: 'PRI-тест Masuda → целевой объём/RIR + схема повторов — источник Helms/RPE/RIR',
      render: () => <ToolsHub />,
    },
    {
      id: 'mixes',
      title: 'Миксы',
      icon: '🧪',
      accent: 'var(--accent-pink, #f472b6)',
      short: 'Тренировочные + пресеты здоровья',
      desc: 'Тренировочные (памп/сила/фокус пред/интра/пост) + 7 пресетов здоровья — ISSN/Examine',
      render: () => <MixHub />,
    },
    {
      id: 'metabolic',
      title: 'Метаболика',
      icon: '⚖️',
      accent: 'var(--accent-cyan, #38bdf8)',
      short: 'Вода · шаги · КБЖУ · жир · кортизол',
      desc: '16 режимов: EFSA/Mifflin/Navy/HPA — один снапшот с/без ААС, переключатель натурал/ААС',
      render: () => <MetabolicHub />,
    },
  ],

  // ═══ ББ-АВТО — инструменты (без дублей, только уникальный Темп из Интеллекта) ═══
  bb: [
    {
      id: 'tempo',
      title: 'Темп повторений',
      icon: '⏱️',
      accent: 'var(--warning, #ffa502)',
      short: 'Эксцентрика/пауза/концентрика/пауза по цели — полный контроль TUT (источник: Интеллект → Темп).',
      desc: 'Темп по цели тренировки: эксцентрика/паузы/концентрика — один источник (Интеллект → Темп)',
      render: () => <TempoTab />,
    },
    // — Интеллект (дубли убраны: всё в зоне «Интеллект тренировки», здесь только Темп как исключение) —
    {
      id: 'intel',
      title: 'Интеллект тренировки',
      icon: '⚡',
      accent: 'var(--accent, #00e68a)',
      short: 'Единый пульт: нагрузка → восстановление → авторегуляция → прогноз',
      desc: 'ACWR/Banister/monotony · сон/HRV/готовность · PRI/RPE-вес · Хольт/what-if — один снапшот, без дублей',
      render: () => <UnifiedIntelligenceHub />,
    },
    {
      id: 'biomechanics',
      title: 'Биомеханика · пучки · CV',
      icon: '🧬',
      accent: 'var(--accent-cyan, #38bdf8)',
      short: '3D-симулятор (PBR .glb) · пучки · видеоанализ техники · What-If · VBT',
      desc: 'Офлайн-ядро: обратная динамика, 32 упражнения, Heatmap пучков, on-device CV, VBT, Safe Zone/Rehab, матчмейкер и архетип',
      render: () => <BiomechanicsLabHub />,
    },
    {
      id: 'strength',
      title: 'Анализ силы',
      icon: '🏋️',
      accent: 'var(--info, #1e90ff)',
      short: '1RM (7 формул), VBT, относительная сила, нормативы, аналитика',
      desc: 'Один снапшот пол/вес/присед/жим/тяга → 5 секций: 1RM · VBT · отн.сила · нормативы · аналитика',
      render: () => <StrengthAnalysisHub />,
    },
    {
      id: 'diagnostics',
      title: 'Диагностика движения',
      icon: '🔬',
      accent: 'var(--info, #1e90ff)',
      short: '9 лифтов: углы, траектория штанги, скорость, видео',
      desc: 'Мастер 9 движений + мёртвые точки + лимитеры + VBT + видео — точечные коррекции в план',
      render: () => <DiagnosticsWrap />,
    },
    {
      id: 'joints',
      title: 'Суставы и ортопедия',
      icon: '🦴',
      accent: 'var(--danger, #ff4757)',
      short: 'JSI теплокарта · анатомия · нагрузка · прехаб · видео',
      desc: '9 блоков в одном скролле: JSI → анатомия → нагрузка → геометрия → прехаб → недельный план → видео',
      render: () => <JointMasterCard />,
    },
    {
      id: 'volume',
      title: 'Объём-хаб',
      icon: '📐',
      accent: 'var(--success, #22c55e)',
      short: 'MEV/MAV/MRV · тоннаж/КПШ · блины',
      desc: 'Один расчёт объёма: пер-мышца MEV/MAV/MRV · тоннаж/КПШ/УОИ · блины 8 грифов — без дублей',
      render: () => <VolumeHub division="bb" />,
    },
    {
      id: 'lab',
      title: 'Лаборатория упражнений',
      icon: '🧬',
      accent: 'var(--accent-cyan, #38bdf8)',
      short: 'Подбор · техника · PRO+замена · сравнение',
      desc: '4 шага: подбор+нагрузка/блины/тоннаж/1RM/VBT + техника + force-векторы + сравнение — каталог drawer',
      render: () => <ExerciseLabMerged />,
    },
    {
      id: 'mixes',
      title: 'Миксы',
      icon: '🧪',
      accent: 'var(--accent-pink, #f472b6)',
      short: 'Тренировочные + пресеты здоровья',
      desc: 'Тренировочные (памп/сила/фокус пред/интра/пост) + 7 пресетов здоровья — ISSN/Examine',
      render: () => <MixHub />,
    },
    {
      id: 'metabolic',
      title: 'Метаболика',
      icon: '⚖️',
      accent: 'var(--accent-cyan, #38bdf8)',
      short: 'Вода · шаги · КБЖУ · жир · кортизол',
      desc: '16 режимов: EFSA/Mifflin/Navy/HPA — один снапшот с/без ААС, переключатель натурал/ААС',
      render: () => <MetabolicHub />,
    },
  ],
};

const TITLE_RU: Record<'pl' | 'bb', string> = {
  pl: '🏆 ПЛ — Интеллект тренировки',
  bb: '💪 ББ — инструменты планирования',
};

// — красивые раскрывающиеся карточки —
const cardStyle = (accent: string, open: boolean): React.CSSProperties => ({
  background: open ? 'var(--surface-2, #181d26)' : 'var(--surface-1, #12161d)',
  border: `1px solid ${open ? accent : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
  borderLeft: `3px solid ${accent}`,
  borderRadius: 'var(--ath-radius, 14px)',
  overflow: 'hidden',
  margin: '8px 0',
  boxShadow: open ? 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))' : 'none',
  transition: 'background-color 0.14s ease, border-color 0.14s ease',
});
const headerBtnStyle = (open: boolean): React.CSSProperties => ({
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '11px 12px',
  cursor: 'pointer',
  border: 'none',
  textAlign: 'left' as const,
  background: 'transparent',
  borderBottom: open ? '1px solid var(--border-subtle, rgba(255,255,255,0.08))' : 'none',
  transition: 'background-color 0.14s ease, border-color 0.14s ease',
  minHeight: 44,
});

export const PlannerToolsPanel: React.FC<{ mode: 'pl' | 'bb' }> = ({ mode }) => {
  const [openId, setOpenId] = useState<string | null>(null);
  const tools = TOOLS[mode] || [];
  return (
    <div className="train-plannertools ath-scope" style={{ marginTop: 6, minWidth: 0, maxWidth: '100%' }}>
      <div
        style={{
          fontSize: 12,
          fontWeight: 800,
          color: 'var(--accent, #00e68a)',
          margin: '8px 0 4px',
          textTransform: 'uppercase',
          letterSpacing: 0.3,
        }}
      >
        🔧 Инструменты ({tools.length})
      </div>
      <div
        style={{
          fontSize: 10,
          color: 'var(--text-dim, rgba(248,250,252,0.68))',
          marginBottom: 8,
          lineHeight: 1.4,
          padding: '6px 10px',
          borderRadius: 'var(--ath-radius-sm, 10px)',
          background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        }}
      >
        {TITLE_RU[mode]} — каждый инструмент — отдельная красивая карточка. Раскройте — он откроется прямо здесь с
        полным интерфейсом{mode === 'pl' ? ' · Интеллект теперь внутри ПЛ-авто' : ''}.
      </div>
      {tools.map((t) => {
        const open = openId === t.id;
        return (
          <div key={t.id} style={cardStyle(t.accent, open)}>
            <button
              onClick={() => setOpenId(open ? null : t.id)}
              aria-expanded={open}
              style={headerBtnStyle(open)}
            >
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  background: 'var(--surface-2, #181d26)',
                  color: t.accent,
                  fontSize: 15,
                  fontWeight: 800,
                  boxShadow: 'none',
                  border: `1px solid ${t.accent}`,
                  transition: 'background-color 0.14s ease, border-color 0.14s ease',
                }}
              >
                {t.icon}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: open ? t.accent : 'var(--text, #f8fafc)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    lineHeight: 1.2,
                  }}
                >
                  {t.title}
                  {open && (
                    <span
                      style={{
                        fontSize: 8,
                        padding: '2px 6px',
                        borderRadius: 20,
                        background: 'var(--surface-2, #181d26)',
                        border: `1px solid ${t.accent}`,
                        color: t.accent,
                        fontWeight: 800,
                        letterSpacing: 0.3,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      открыто
                    </span>
                  )}
                </span>
                <span
                  style={{
                    fontSize: 10,
                    color: 'var(--text-muted, rgba(248,250,252,0.58))',
                    display: 'block',
                    marginTop: 1,
                    lineHeight: 1.3,
                    whiteSpace: open ? 'normal' : 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {open ? t.desc : t.short}
                </span>
              </span>
              <span
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 7,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: `1px solid ${open ? t.accent : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                  color: open ? t.accent : 'var(--text-muted, rgba(248,250,252,0.58))',
                  fontSize: 10,
                  fontWeight: 800,
                  transform: open ? 'rotate(0deg)' : 'rotate(-90deg)',
                  transition: 'transform 0.14s ease, border-color 0.14s ease',
                }}
              >
                {open ? '▼' : '▶'}
              </span>
            </button>
            {!open && null}
            {open && (
              <div
                style={{
                  padding: 6,
                  minWidth: 0,
                  maxWidth: '100%',
                  overflowX: 'hidden',
                  background: 'transparent',
                }}
              >
                <Suspense
                  fallback={
                    <div style={{ padding: '18px 12px', textAlign: 'center', fontSize: 12, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
                      Загрузка…
                    </div>
                  }
                >
                  {t.render()}
                </Suspense>
              </div>
            )}
          </div>
        );
      })}
      {mode === 'pl' && (
        <div
          style={{
            marginTop: 8,
            padding: '8px 10px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            fontSize: 10,
            color: 'var(--text-dim, rgba(248,250,252,0.68))',
            lineHeight: 1.45,
            textAlign: 'center',
          }}
        >
          Все инструменты Интеллекта теперь внутри ПЛ-авто → <b style={{ color: 'var(--accent, #00e68a)' }}>Инструменты</b>. Дубли
          убраны — один снапшот питает всё.
        </div>
      )}
    </div>
  );
};
