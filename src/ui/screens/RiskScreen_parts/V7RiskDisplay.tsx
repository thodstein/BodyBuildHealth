import React, { useState, useMemo } from 'react';
import { SYSTEM_NAMES_RU, MECHANISM_NAMES } from '../../../engines/risk-engine-v7-matrix';
import type { V7RiskResult } from '../../../engines/risk-engine-v7';
import { sensitivityAnalysis } from '../../../engines/risk-engine-v7-core';
import { useDataLink } from '../../../core/data-link';
import { SYSTEM_MECHANISMS } from '../../../core/system-mechanisms';
import { PHARMA_DB } from '../../../core/pharma-database';
import { getProfile, updateProfile } from '../../../core/profile-manager';

/** V7 — исследовательский механистический индекс (усл. ед. 0–100), не вероятность события и не диагноз. */
export const V7_MODEL_DISCLAIMER =
  'Механистическая модель V7 — исследовательский индекс (эвристика, усл. ед. 0–100), не вероятность события, не диагноз и не медицинская рекомендация; не валидирована в клинических когортах. Не заменяет врача и анализы.';

function getSubstanceName(id: string): string {
  const entry = PHARMA_DB[id];
  return entry ? entry.name : id;
}

/** Единый баннер V7 «не учтено в модели»: V7RiskDisplay и сводки RiskScreen. */
export const V7UnmodeledBanner: React.FC<{ drugs: string[]; style?: React.CSSProperties }> = ({ drugs, style }) => {
  if (!drugs || drugs.length === 0) return null;
  return (
    <div role="alert" style={{ padding: '12px 14px', borderRadius: 'var(--ath-radius, 14px)', background: 'var(--surface-1, #12161d)', border: '1px solid var(--warning-border, rgba(245,158,11,0.55))', borderLeft: '4px solid var(--warning, #f59e0b)', ...style }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--warning-text, #fbbf24)' }}>⚠️ Не учтено в модели V7</div>
      <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 4, lineHeight: 1.5 }}>
        {drugs.map(id => getSubstanceName(id)).join(', ')} — вклад этих веществ в индекс V7 не рассчитан (это не значит, что он нулевой).
      </div>
    </div>
  );
};

const ORGAN_LABELS_V7: Record<string, string> = {
  heart: '❤️ Сердце', vessels: '🩸 Сосуды', liver: '🫁 Печень', kidney: '🫘 Почки',
  blood: '🩸 Кровь', endocrine: '⚖️ Эндокринная', metabolic: '⚡ Метаболизм',
  ghigf: '📈 GH/IGF', ins_axis: '🍬 Инсулин',
  musculoskeletal: '💪 Опорно-двигательная', neuro_toxicity: '🧠 Нейротоксичность',
  reproductive: '🧬 Репродуктивная',
};

const V7_ORGAN_TO_SYSTEM: Record<string, string> = {
  heart: 'cardio', vessels: 'vessels', liver: 'hepatic', kidney: 'renal',
  blood: 'blood', endocrine: 'endocrine', metabolic: 'metabolic',
  ghigf: 'ghigf', ins_axis: 'ins_axis',
  musculoskeletal: 'musculoskeletal', neuro_toxicity: 'neuro_toxicity',
  reproductive: 'reproductive',
};

function getMechName(sysKey: string, mechIdx: number): string {
  const smKey = V7_ORGAN_TO_SYSTEM[sysKey] || sysKey;
  if (MECHANISM_NAMES[smKey]?.[mechIdx]) {
    const name = MECHANISM_NAMES[smKey][mechIdx];
    if (name && name.length > 1) return name;
  }
  const mechs = SYSTEM_MECHANISMS[smKey];
  if (mechs) {
    const found = mechs.find(m => m.num === mechIdx);
    if (found?.label && found.label.length > 1) return found.label;
  }
  return '';
}

function hasValidMech(sysKey: string, mechIdx: number): boolean {
  return getMechName(sysKey, mechIdx) !== '';
}

// Форма модели берётся из самой матрицы, а не из зашитой строки: после удаления
// неописанных систем и фантомных слотов зашитое «18 систем × 7-9 механизмов»
// перестало соответствовать тому, что реально считает движок.
function v7ModelShape(matrix: { systems?: Record<string, { mechanisms?: Record<string, unknown> }> }): string {
  const counts = Object.values(matrix.systems ?? {}).map(s => Object.keys(s.mechanisms ?? {}).length);
  if (counts.length === 0) return 'нет описанных систем в модели';
  const min = Math.min(...counts);
  const max = Math.max(...counts);
  return counts.length + ' систем · ' + (min === max ? String(min) : min + '–' + max) + ' механизмов; значения — усл. ед. эвристики';
}

const SENSITIVITY_LABELS: Record<string, string> = {
  proteinPerKg: 'Белок (г/кг)', fiberG: 'Клетчатка', omega3G: 'Омега-3',
  sodiumG: 'Натрий', potassiumG: 'Калий', sleepHours: 'Сон',
  stressLevel: 'Стресс', activityLevel: 'Активность',
  workoutsPerWeek: 'Тренировок/нед', avgWorkoutMinutes: 'Минут/трен',
  lissMinutes: 'LISS (мин/нед)', hasHIIT: 'HIIT',
  volumeTonnes: 'Тоннаж', stazhWeeks: 'Стаж',
  avgKcal: 'Калории', avgProtein: 'Белки',
  avgFat: 'Жиры', avgCarbs: 'Углеводы',
  age: 'Возраст', weight: 'Вес', waterL: 'Вода',
};



export const V7RiskDisplay: React.FC<{
  result: V7RiskResult;
  organWeek?: number;
  onWeekChange?: (w: number) => void;
  mcEnabled?: boolean;
  onToggleMC?: () => void;
  forcedTab?: string;
}> = ({ result, organWeek: externalWeek, onWeekChange: externalWeekChange, mcEnabled: externalMc, onToggleMC: externalToggleMc, forcedTab }) => {
  const [expandedOrgan, setExpandedOrgan] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>('organs');
  const [selectedDay, setSelectedDay] = useState<number>(42);
  const [pkDay, setPkDay] = useState(42);
  const [internalMc, setInternalMc] = useState<boolean>(false);
  const [internalWeek, setInternalWeek] = useState<number>(0);
  const linked = useDataLink();

  const mcEnabled = externalMc !== undefined ? externalMc : internalMc;
  const organWeek = externalWeek !== undefined ? externalWeek : internalWeek;

  const setOrganWeek = (w: number) => {
    setInternalWeek(w);
    if (externalWeekChange) externalWeekChange(w);
  };

  const toggleMC = () => {
    if (externalToggleMc) {
      externalToggleMc();
    } else {
      const next = !internalMc;
      setInternalMc(next);
      const p = getProfile();
      // Единый путь настройки: settings.system.mcRuns (его читают движок и профиль).
      p.settings.system = (p.settings.system || {}) as any;
      p.settings.system.mcRuns = next ? 50 : 0;
      updateProfile(p);
    }
  };

  const { matrix, organSummary, globalRiskRaw, globalRiskNet, dataQuality, mcResult, pkTimeSeries, weeklyOrganData = {}, weeklyGlobalData = [], dailyOrganStates = {} } = result;
  const v7Unmodeled: string[] = Array.isArray((matrix as any)?.unmodeledDrugs) ? (matrix as any).unmodeledDrugs : [];

  // Deterministic organ risk for the current week selection
  const detOrganRisk = (key: string, weekIdx: number): number => {
    if (weekIdx > 0 && weeklyOrganData[key] && weeklyOrganData[key].length >= weekIdx) {
      return weeklyOrganData[key][weekIdx - 1] ?? 0;
    }
    return organSummary[key]?.meanS ?? 0;
  };

  const effectiveOrganRisk = (key: string): number => {
    const weekIdx = organWeek;
    // When a specific week is selected, only show deterministic (weekly) value
    // MC result is averaged over full period and cannot scale per-week data
    if (weekIdx > 0) return detOrganRisk(key, weekIdx);
    // When showing average (weekIdx === 0), use MC if enabled
    if (mcEnabled && mcResult && mcResult.organSummary[key]) {
      return mcResult.organSummary[key].meanS;
    }
    return detOrganRisk(key, weekIdx);
  };

  // Scale helpers: значения V7 — индекс в усл. ед. 0–100 (эвристика), не проценты/вероятность.
  // globalRiskRaw/Net are already in 0-100 (engine multiplies by 100)
  // organ meanS/chronic/acute/fibrosis are in 0-1 (p5S/p95S — только у МК-агрегата)
  // matrix mech P_raw/P_net are in 0-1
  // matrix system raw/net are in 0-100
  const fmtIndex100 = (v: number) => Math.round(v);         // for 0-100 values
  const fmtIndex01 = (v: number) => Math.round(v * 100);    // for 0-1 values

  const sensitivityResults = useMemo(() => {
    if (!linked.profile) return [];
    const s = linked.profile.settings as any;
    const baseParams: Record<string, number> = {
      proteinPerKg: s.nutrition?.proteinPerKg ?? 1.8, fiberG: s.nutrition?.fiberG ?? 25,
      omega3G: s.nutrition?.omega3G ?? 1.5, sodiumG: s.nutrition?.sodiumG ?? 3.5,
      potassiumG: s.nutrition?.potassiumG ?? 3.0, sleepHours: s.lifestyle?.sleepHours ?? 7,
      stressLevel: s.lifestyle?.stressLevel ?? 5, activityLevel: s.lifestyle?.activityLevel ?? 5,
      workoutsPerWeek: s.training?.daysPerWeek ?? 3, avgWorkoutMinutes: s.training?.minutesPerSession ?? 60,
      lissMinutes: s.system?.lissMinutesPerWeek ?? 90, hasHIIT: s.system?.hasHIIT ? 1 : 0,
      volumeTonnes: s.system?.volumeTonnes ?? 8000, stazhWeeks: (s.pharma?.totalCycles ?? 0) * 12,
    };
    // Use a lightweight compute function based on the existing matrix result
    // instead of re-running full V7 simulation for each perturbation
    const baseNet = globalRiskNet;
    if (baseNet <= 0) return [];

    const computeFnFast = (params: Record<string, number>): number => {
      // Simple linear sensitivity: adjust globalRiskNet by relative changes
      const totalPerturb = Object.entries(params).reduce((sum, [key, val]) => {
        const orig = baseParams[key];
        if (!orig || orig === 0) return sum;
        return sum + Math.abs((val - orig) / orig) * 0.5;
      }, 0);
      return baseNet * Math.max(0.2, 1 + totalPerturb * Math.sign(baseNet - 50) * 0.3);
    };

    return sensitivityAnalysis(computeFnFast, baseParams, [-0.15, -0.08, 0.08, 0.15]);
  }, [linked.profile, globalRiskNet]);

  const timeSeriesData = useMemo(() => {
    const organKeys = Object.keys(organSummary);
    // 1. Реальные дневные состояния органа из движка (без синтетического синуса).
    const dailyLen = Math.max(0, ...organKeys.map(k => dailyOrganStates?.[k]?.length ?? 0));
    if (dailyLen > 0) {
      const organDaily: Record<string, number[]> = {};
      for (const key of organKeys) {
        const src = dailyOrganStates?.[key] ?? [];
        organDaily[key] = Array.from({ length: dailyLen }, (_, d) => Math.min(1, Math.max(0, src[d] ?? 0)));
      }
      return { days: Array.from({ length: dailyLen }, (_, i) => i), organDaily };
    }
    // 2. Иначе — реальные недельные средние (шаг 7 дней), не выдуманная кривая.
    const weeks = Math.max(0, ...organKeys.map(k => weeklyOrganData?.[k]?.length ?? 0));
    if (weeks > 0) {
      const days = weeks * 7;
      const organDaily: Record<string, number[]> = {};
      for (const key of organKeys) {
        organDaily[key] = Array.from({ length: days }, (_, d) =>
          Math.min(1, Math.max(0, weeklyOrganData?.[key]?.[Math.floor(d / 7)] ?? organSummary[key]?.meanS ?? 0)));
      }
      return { days: Array.from({ length: days }, (_, i) => i), organDaily };
    }
    return null;
  }, [dailyOrganStates, weeklyOrganData, organSummary]);

  // Helper: get organ risk for selected week (0 = avg over full period)
  const getOrganRisk = (key: string): number => effectiveOrganRisk(key);

  const renderOrgans = () => (
    <div className="risk-v7-organs">
      <div className="card" style={{ marginBottom: 12, padding:16, borderRadius: 'var(--ath-radius, 14px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))' }}>
        <h3 style={{ margin: '0 0 10px 0', fontSize:15, fontWeight:800, color: 'var(--text, #f8fafc)' }}>🔬 V7 — механистический индекс (эвристика)</h3>
          <div style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight:700, color: 'var(--text, #f8fafc)' }}>Временной срез:</span>
              <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                {organWeek === 0 ? 'Среднее' : `Неделя ${organWeek}`}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight:800, color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap', minWidth: 26, textAlign: 'right' }}>∅</span>
              <input type="range" min={0} max={12} value={organWeek} aria-label="Временной срез (недели)" onChange={e => setOrganWeek(parseFloat(e.target.value) || 0)}
                style={{ flex: 1, accentColor: 'var(--accent, #00e68a)', height: 28, cursor: 'pointer' }} />
              <span style={{ fontSize: 12, fontWeight:800, color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap', minWidth: 26 }}>12</span>
            </div>
            {organWeek > 0 && weeklyGlobalData[organWeek - 1] && (
              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 4, textAlign: 'center' }}>
                Индекс динамики (сырой): <b style={{ color: '#60a5fa', fontVariantNumeric: 'tabular-nums' }}>{fmtIndex01(weeklyGlobalData[organWeek - 1].raw)} усл. ед.</b>
              </div>
            )}
          </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
          <div style={{ background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '12px 8px', borderRadius: 14, textAlign: 'center' }}>
            <div style={{ fontSize: 12, fontWeight:700, color: 'var(--text, #f8fafc)' }}>Сырой индекс</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: '#60a5fa', fontVariantNumeric: 'tabular-nums' }}>{fmtIndex100(globalRiskRaw)} <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>усл. ед.</span></div>
          </div>
          <div style={{ background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '12px 8px', borderRadius: 14, textAlign: 'center' }}>
            <div style={{ fontSize: 12, fontWeight:700, color: 'var(--text, #f8fafc)' }}>С поддержкой</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--accent, #00e68a)', fontVariantNumeric: 'tabular-nums' }}>{fmtIndex100(globalRiskNet)} <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>усл. ед.</span></div>
          </div>
          <div style={{ background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '12px 8px', borderRadius: 14, textAlign: 'center' }}>
            <div style={{ fontSize: 12, fontWeight:700, color: 'var(--text, #f8fafc)' }}>Полнота анализов</div>
            <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text, #f8fafc)', fontVariantNumeric: 'tabular-nums' }}>{(dataQuality * 100).toFixed(0)}%</div>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
          <button
            onClick={toggleMC}
            style={{
              minHeight:48, maxWidth:'100%', padding: '12px 20px', borderRadius: 999, fontSize: 13, fontWeight: 800, cursor: 'pointer', textAlign: 'center', lineHeight: 1.25, whiteSpace: 'normal',
              background: mcEnabled ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
              border: mcEnabled ? '1px solid #8b5cf6' : '1px solid rgba(255,255,255,0.12)',
              color: 'var(--text, #f8fafc)',
              boxShadow: mcEnabled ? 'none' : 'none',
              transition: 'all 0.3s',
            }}
          >
            🎲 Монте-Карло (разброс индекса): {mcEnabled ? 'ВКЛ' : 'ВЫКЛ'}
          </button>
        </div>
      </div>

      <div className="card" style={{ padding:16, borderRadius: 'var(--ath-radius, 14px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
        <h3 style={{ margin: '0 0 4px', fontSize:15, fontWeight:800, color: 'var(--text, #f8fafc)' }}>🫀 Состояние органов (усл. ед. модели)</h3>
        <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.5 }}>Шкала 0–100 усл. ед. — эвристическая нагрузка, не риск и не диагноз</p>
        {Object.entries(organSummary).map(([sysKey, sysData]: [string, any]) => {
          const label = ORGAN_LABELS_V7[sysKey] || sysKey;
          const isExpanded = expandedOrgan === sysKey;
          const organVal = getOrganRisk(sysKey);
          const organIdx = fmtIndex01(organVal);
          return (
            <div key={sysKey} data-v7-organ={sysKey}
              style={{ background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius: 14, marginBottom: 10, overflow: 'hidden',
                borderLeft: '4px solid #60a5fa' }}>
              <div className="row" style={{ cursor: 'pointer', marginBottom: 0, padding: '12px', minHeight:56, flexWrap:'wrap', gap:8 }} onClick={() => setExpandedOrgan(isExpanded ? null : sysKey)}>
                <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', minWidth:0 }}>{label}</span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink:0 }}>
                  <div style={{ width: 60, background: 'var(--surface-2, #181d26)', borderRadius: 999, height: 8, overflow: 'hidden' }}>
                    <div style={{ width: `${Math.min(100, organIdx)}%`, height: '100%', background: '#60a5fa', borderRadius: 999 }} />
                  </div>
                  <span style={{ padding: '5px 12px', borderRadius: 999, fontWeight: 800, fontSize: 13, color: 'var(--text, #f8fafc)', background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', minWidth: 44, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{organIdx} усл. ед.</span>
                  <span aria-hidden="true" style={{ fontSize: 12, color: 'var(--text, #f8fafc)', transition: 'transform 0.2s', transform: isExpanded ? 'rotate(180deg)' : 'rotate(0)', width:32, height:32, borderRadius:999, display:'inline-flex', alignItems:'center', justifyContent:'center', background:'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>▾</span>
                </div>
              </div>
              {isExpanded && (
                <div style={{ padding: '2px 10px 10px' }}>
                  {sysData.mechanisms && (typeof sysData.mechanisms === 'object') && Object.keys(sysData.mechanisms).length > 0 && (
                    <div style={{ marginBottom: 8 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>Вклад механизмов (усл. ед., эвристика)</div>
                      {Object.entries(sysData.mechanisms).map(([idx, mechData]: [string, any]) => {
                        // mechanisms — массив (Object.values), idx 0-based → mechIdx 1-based.
                        const mechIdx = Number(idx) + 1;
                        if (!hasValidMech(sysKey, mechIdx)) return null;
                        const mechName = getMechName(sysKey, mechIdx);
                        const netVal = Math.round((mechData.P_net ?? mechData.p5 ?? 0) * 100);
                        const rawVal = Math.round((mechData.P_raw ?? mechData.raw ?? 0) * 100);
                        return (
                          <div key={mechIdx} style={{ marginBottom: 6 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems:'center', gap:8, fontSize: 12, flexWrap: 'wrap' }}>
                              <span style={{ color: 'var(--text, #f8fafc)', fontWeight:600 }}>{mechName}</span>
                              <div style={{ display: 'flex', gap: 6, alignItems:'center' }}>
                                <span style={{ color: 'var(--text-dim, rgba(248,250,252,0.68))', fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>сырой {rawVal} · с поддержкой {netVal} усл. ед.</span>
                                {mechData.geneticMult > 1.05 && <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>🧬{mechData.geneticMult.toFixed(2)}</span>}
                              </div>
                            </div>
                            <div style={{ background: 'var(--surface-2, #181d26)', borderRadius: 999, height: 6, overflow: 'hidden', marginTop:4 }}>
                              <div style={{ width: Math.min(100, netVal) + '%', height: '100%', background: '#60a5fa', borderRadius: 999, transition: 'width 0.3s' }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: 8 }}>
                    <div style={{ background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '8px 6px', borderRadius: 12, textAlign: 'center' }}>
                      <div style={{ fontSize: 11, fontWeight:700, color: 'var(--text, #f8fafc)' }}>Острый</div>
                      <div style={{ fontSize: 14, fontWeight: 800, marginTop:2, color: '#60a5fa', fontVariantNumeric: 'tabular-nums' }}>{fmtIndex01(sysData.acute ?? 0)} <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>усл. ед.</span></div>
                    </div>
                    <div style={{ background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '8px 6px', borderRadius: 12, textAlign: 'center' }}>
                      <div style={{ fontSize: 11, fontWeight:700, color: 'var(--text, #f8fafc)' }}>Хронич.</div>
                      <div style={{ fontSize: 14, fontWeight: 800, marginTop:2, color: '#60a5fa', fontVariantNumeric: 'tabular-nums' }}>{fmtIndex01(sysData.chronic ?? 0)} <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>усл. ед.</span></div>
                    </div>
                    <div style={{ background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '8px 6px', borderRadius: 12, textAlign: 'center' }}>
                      <div style={{ fontSize: 11, fontWeight:700, color: 'var(--text, #f8fafc)' }}>Фиброз</div>
                      <div style={{ fontSize: 14, fontWeight: 800, marginTop:2, color: '#60a5fa', fontVariantNumeric: 'tabular-nums' }}>{fmtIndex01(sysData.fibrosis ?? 0)} <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>усл. ед.</span></div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderMatrix = () => (
    <div className="card" style={{ marginBottom: 12, padding:16, borderRadius: 'var(--ath-radius, 14px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
      <h3 style={{ margin: '0 0 6px 0', fontSize:15, fontWeight:800, color: 'var(--text, #f8fafc)' }}>🔲 Матрица механизмов V7 (эвристика, усл. ед.)</h3>
      <p style={{ fontSize: 12, color: 'var(--text, #f8fafc)', margin: '0 0 12px 0' }}>{v7ModelShape(matrix)}</p>
      {Object.entries(matrix.systems).map(([sysKey, sysData]: [string, any]) => {
        const label = SYSTEM_NAMES_RU[sysKey] || sysKey;
        return (
          <div key={sysKey} style={{ marginBottom: 10, background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '12px', borderRadius: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap:8, marginBottom: 8, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 800, fontSize: 13, color: 'var(--text, #f8fafc)' }}>{label}</span>
              <span style={{ fontSize: 12, fontWeight:700, color: 'var(--text, #f8fafc)', fontVariantNumeric: 'tabular-nums' }}>сырой <b style={{ color: '#60a5fa' }}>{Math.round(sysData.raw)}</b> · с поддержкой <b style={{ color: 'var(--accent, #00e68a)' }}>{Math.round(sysData.net)}</b> усл. ед.</span>
            </div>
            {Object.entries(sysData.mechanisms).map(([mechStr, mech]: [string, any]) => {
              const mechIdx = Number(mechStr);
              const mechName = MECHANISM_NAMES[sysKey]?.[mechIdx];
              if (!mechName) return null;
              const netVal = Math.round(mech.P_net * 100);
              return (
                <div key={mechStr} style={{ marginBottom: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems:'center', gap:8, fontSize: 12 }}>
                    <span style={{ color: 'var(--text, #f8fafc)', fontWeight:600 }}>{mechIdx}. {mechName}</span>
                    <div style={{ display: 'flex', gap: 6, alignItems:'center' }}>
                      <span style={{ color: '#60a5fa', fontWeight:800, fontVariantNumeric: 'tabular-nums' }}>{netVal} усл. ед.</span>
                      {mech.geneticMult > 1.05 && <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>🧬{mech.geneticMult.toFixed(2)}</span>}
                    </div>
                  </div>
                  <div style={{ background: 'var(--surface-2, #181d26)', borderRadius: 999, height: 6, overflow: 'hidden', marginTop:4 }}>
                    <div style={{ width: Math.min(100, netVal) + '%', height: '100%', background: '#60a5fa', borderRadius: 999, transition: 'width 0.3s' }} />
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );

  const renderTimeSeries = () => {
    if (!timeSeriesData) return <div style={{ textAlign: 'center', padding: 40, color: 'var(--text, #f8fafc)' }}>Нет данных для графика динамики индекса</div>;
    const { days, organDaily } = timeSeriesData;
    const maxDay = days.length - 1;

    return (
      <div className="risk-v7-timeseries">
        <div className="card" style={{ marginBottom: 12, padding:16, borderRadius: 'var(--ath-radius, 14px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap:8, marginBottom: 8 }}>
            <h3 style={{ margin: 0, fontSize:15, fontWeight:800, color: 'var(--text, #f8fafc)' }}>📈 Динамика индекса (усл. ед., эвристика)</h3>
            <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)', background: 'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '6px 12px', borderRadius: 999, whiteSpace:'nowrap' }}>
              День {selectedDay} / {maxDay}
            </span>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text, #f8fafc)', margin: '0 0 10px 0' }}>Динамика индекса по органным системам (усл. ед., эвристика)</p>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 12, fontWeight:700, color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap' }}>{(selectedDay / 7).toFixed(1)} нед</span>
            <input type="range" min={0} max={maxDay} value={selectedDay} onChange={e => setSelectedDay(parseFloat(e.target.value) || 0)}
              style={{ flex: 1, accentColor: 'var(--accent)', height: 28, cursor:'pointer' }} />
            <span style={{ fontSize: 12, fontWeight:700, color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap' }}>{((maxDay - selectedDay) / 7).toFixed(1)} нед</span>
          </div>
        </div>

        {Object.entries(organDaily).map(([organKey, values]: [string, any]) => {
          const label = ORGAN_LABELS_V7[organKey] || organKey;
          const maxVal = Math.max(...values);
          const valAtDay = values[selectedDay] || 0;
          const valAtStart = values[0] || 0;
          const valAtEnd = values[values.length - 1] || 0;
          const delta = valAtDay - valAtStart;
          const deltaStr = delta > 0 ? `+${(delta * 100).toFixed(1)} усл. ед.` : `${(delta * 100).toFixed(1)} усл. ед.`;

          return (
            <div key={organKey} className="card" style={{ marginBottom: 8, padding: '12px 14px', borderRadius: 'var(--ath-radius, 14px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap:8, marginBottom: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{label}</span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end', fontVariantNumeric: 'tabular-nums' }}>
                  <span style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>{(valAtStart * 100).toFixed(1)} усл. ед.</span>
                  <span style={{ fontSize: 15, fontWeight: 800, color: '#60a5fa' }}>{(valAtDay * 100).toFixed(1)} усл. ед.</span>
                  <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 800 }}>{deltaStr}</span>
                  <span style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>{(valAtEnd * 100).toFixed(1)} усл. ед.</span>
                </div>
              </div>
              <div style={{ position: 'relative' }}>
                <div style={{ display: 'flex', gap: 1, height: 36, borderRadius: 6, overflow: 'hidden', alignItems: 'flex-end' }}>
                  {values.map((v: number, i: number) => {
                    const isSelected = i === selectedDay;
                    return (
                      <div key={i} style={{
                        flex: 1, background: isSelected ? 'var(--accent, #00e68a)' : '#60a5fa',
                        height: `${Math.max(3, v / Math.max(0.01, maxVal) * 100)}%`,
                        borderRadius: '1px 1px 0 0', minHeight: 2, opacity: isSelected ? 1 : 0.6,
                      }} />
                    );
                  })}
                </div>
                <div style={{ position: 'absolute', left: `${(selectedDay / maxDay) * 100}%`, top: 0, bottom: 0, width: 2, background: 'var(--accent)', opacity: 0.8 }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                <span>0</span><span>2</span><span>4</span><span>6</span><span>8</span><span>10</span><span>12 нед</span>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderSensitivity = () => {
    if (!linked.profile) return <div style={{ textAlign: 'center', padding: 40, color: 'var(--text, #f8fafc)' }}>Загрузка профиля...</div>;
    if (!linked.course || linked.course.length === 0) return (
      <div style={{ textAlign: 'center', padding: 40, color: 'var(--text, #f8fafc)' }}>
        <div style={{ fontSize: 28, marginBottom: 8 }}>📊</div>
        <div>Добавьте препараты в курс на вкладке 💊 Фарма</div>
        <div style={{ fontSize: 11, marginTop: 4, color: 'var(--text, #f8fafc)' }}>для анализа чувствительности</div>
      </div>
    );
    if (!sensitivityResults || sensitivityResults.length === 0) return (
      <div style={{ textAlign: 'center', padding: 40, color: 'var(--text, #f8fafc)' }}>
        <div>Недостаточно данных для анализа чувствительности</div>
        <div style={{ fontSize: 11, marginTop: 8 }}>Настройте параметры в Профиле {'>'} Параметры V7</div>
      </div>
    );

    const top10 = sensitivityResults.slice(0, 10);
    const maxElasticity = Math.max(...top10.map(r => r.elasticity), 0.001);

    return (
      <div className="risk-v7-sensitivity">
        <div className="card" style={{ marginBottom: 12, padding:16, borderRadius: 'var(--ath-radius, 14px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
          <h3 style={{ margin: '0 0 6px 0', fontSize:15, fontWeight:800, color: 'var(--text, #f8fafc)' }}>🔬 Чувствительность индекса (эвристика)</h3>
          <p style={{ fontSize: 12, color: 'var(--text, #f8fafc)', margin: 0, lineHeight:1.5 }}>
            Какие параметры сильнее всего влияют на индекс (усл. ед.)? Эластичность — безразмерная эвристическая оценка: относительное изменение индекса на единицу относительного изменения параметра (не вероятность).
          </p>
        </div>
        {top10.map((result, idx) => {
          const label = SENSITIVITY_LABELS[result.parameter] || result.parameter;
          const barWidth = Math.max(2, (result.elasticity / maxElasticity) * 100);
          const elasticityColor = '#60a5fa';
          return (
            <div key={result.parameter} className="card" style={{ marginBottom: 8, padding: '12px 14px', borderRadius: 'var(--ath-radius, 14px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap:'wrap', gap:8, marginBottom: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth:0 }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)', flexShrink:0 }}>#{result.rank}</span>
                  <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)', minWidth:0 }}>{label}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink:0 }}>
                  <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>Базовое: {typeof result.baseValue === 'number' ? result.baseValue.toFixed(2) : result.baseValue}</span>
                  <span style={{ fontSize: 13, fontWeight: 800, color: elasticityColor }}>Оµ = {result.elasticity.toFixed(3)}</span>
                </div>
              </div>
              <div style={{ background: 'var(--surface-2, #181d26)', borderRadius: 999, height: 8, overflow: 'hidden' }}>
                <div style={{ width: `${barWidth}%`, height: '100%', background: elasticityColor, borderRadius: 999, transition: 'width 0.3s' }} />
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const tabs: { id: string; label: string }[] = [
    { id: 'organs', label: 'Органы' }, { id: 'matrix', label: 'Матрица' },
    { id: 'timeseries', label: 'Динамика' }, { id: 'sensitivity', label: 'Чувствительность' },
    { id: 'pk', label: 'PK' },
  ];

  const pkContent = pkTimeSeries && Object.keys(pkTimeSeries).length > 0 ? (
    <div className="card risk-v7-pk" style={{ marginBottom: 12, padding:16, borderRadius: 'var(--ath-radius, 14px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
      <h3 style={{ margin: '0 0 6px 0', fontSize:15, fontWeight:800, color: 'var(--text, #f8fafc)' }}>💊 Фармакокинетика ({Object.keys(pkTimeSeries).length} преп.)</h3>
      <p style={{ fontSize: 12, color: 'var(--text, #f8fafc)', margin: '0 0 10px 0' }}>Недельная динамика концентраций препаратов</p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
        <span style={{ fontSize: 12, fontWeight:700, color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap' }}>{(pkDay / 7).toFixed(1)} нед</span>
        <input type="range" min={0} max={83} value={pkDay} onChange={e => setPkDay(parseFloat(e.target.value) || 0)} style={{ flex: 1, accentColor: 'var(--accent)', height: 28, cursor:'pointer' }} />
        <span style={{ fontSize: 12, fontWeight:700, color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap' }}>{((83 - pkDay) / 7).toFixed(1)} нед ост.</span>
      </div>
      {Object.entries(pkTimeSeries).map(([subId, concs]: [string, any]) => {
        const vals = concs as number[];
        const maxConc = Math.max(...vals, 0.001);
        const currentVal = vals[pkDay] || 0;
        const startVal = vals[0] || 0;
        return (
          <div key={subId} style={{ marginBottom: 10, background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '12px', borderRadius: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap:8, marginBottom: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{getSubstanceName(subId)}</span>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>Нач: {startVal.toFixed(2)}</span>
                <span style={{ fontSize: 14, fontWeight: 800, color: '#60a5fa' }}>{currentVal.toFixed(2)}</span>
                <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>Cmax: {maxConc.toFixed(2)}</span>
              </div>
            </div>
            <div style={{ position: 'relative' }}>
              <div style={{ display: 'flex', gap: 1, height: 40, borderRadius: 6, overflow: 'hidden', alignItems: 'flex-end' }}>
                {vals.filter((_, i) => i % 2 === 0).map((c: number, i: number) => {
                  const idx = i * 2;
                  const isSelected = idx === pkDay || Math.abs(idx - pkDay) <= 1;
                  return (
                    <div key={i} style={{
                      flex: 1, background: isSelected ? 'var(--accent, #00e68a)' : '#60a5fa',
                      height: `${Math.max(3, (c / maxConc) * 100)}%`, borderRadius: '1px 1px 0 0', minHeight: 2, opacity: isSelected ? 1 : 0.6,
                    }} />
                  );
                })}
              </div>
              <div style={{ position: 'absolute', left: `${(pkDay / 83) * 100}%`, top: 0, bottom: 0, width: 2, background: 'var(--accent)', opacity: 0.8 }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
              <span>0</span><span>2</span><span>4</span><span>6</span><span>8</span><span>10</span><span>12 нед</span>
            </div>
          </div>
        );
      })}
    </div>
  ) : <div style={{ textAlign: 'center', padding: 40, color: 'var(--text, #f8fafc)', fontSize:13 }}>Нет данных PK. Добавьте препараты в курс.</div>;

  // Map user-facing page names to V7 internal tab names
  const tabMap: Record<string, string> = {
    organs: 'organs', dynamics: 'timeseries', sensitivity: 'sensitivity', pk: 'pk',
  };
  const effectiveTab = forcedTab ? (tabMap[forcedTab] || 'organs') : activeTab;

  return (
    <div style={{ padding: '0 0 80px 0' }}>
      <div data-v7-disclaimer role="note" style={{ marginBottom: 12, padding: '10px 12px', borderRadius: 'var(--ath-radius, 14px)', background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderLeft: '4px solid var(--accent, #00e68a)', color: 'var(--text, #f8fafc)', fontSize: 12, lineHeight: 1.5 }}>
        {V7_MODEL_DISCLAIMER}
      </div>
      {/* MC toggle bar — always show */}
      <div style={{ marginBottom:12, padding:14, borderRadius: 'var(--ath-radius, 14px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', display:'flex', alignItems:'center', gap:12, flexWrap:'wrap' }}>
        <div style={{ flex:1, minWidth:150 }}>
          <div style={{ fontSize:14, fontWeight:800, color: 'var(--text, #f8fafc)' }}>🎲 Монте-Карло: разброс индекса (эвристика)</div>
          <div style={{ fontSize:12, color: 'var(--text, #f8fafc)', marginTop:4, lineHeight:1.5, fontVariantNumeric: 'tabular-nums' }}>
            {mcEnabled ? mcResult ? `МК: ${((mcResult as any).meanGlobalRisk*100||0).toFixed(1)} усл. ед. [P5–P95: ${((mcResult as any).p5GlobalRisk*100||0).toFixed(1)}–${((mcResult as any).p95GlobalRisk*100||0).toFixed(1)} усл. ед.] — разброс индекса по сценариям, не вероятность` : 'Загрузка...' : 'Детерминированный режим (эвристика)'}
          </div>
        </div>
        <button onClick={toggleMC} style={{ minHeight:48, padding:'12px 18px', borderRadius:999, fontSize:13, fontWeight:800, cursor:'pointer', whiteSpace:'normal', textAlign:'center', lineHeight:1.25, maxWidth:'100%', background:mcEnabled?'var(--accent-soft, rgba(0,230,138,0.14))':'var(--surface-2, #181d26)', border:mcEnabled?'1px solid #8b5cf6':'1px solid rgba(255,255,255,0.12)', color: 'var(--text, #f8fafc)', boxShadow:mcEnabled?'none':'none', transition:'all 0.3s' }}>🎲 Монте-Карло (разброс индекса): {mcEnabled?'ВКЛ':'ВЫКЛ'}</button>
      </div>
      <V7UnmodeledBanner drugs={v7Unmodeled} style={{ marginBottom: 12 }} />
      {/* Tab bar — only when forcedTab is not provided */}
      {!forcedTab && (
        <div className="risk-v7-tabs" style={{ display:'flex', gap:8, overflowX:'auto', marginBottom:12, scrollbarWidth:'none', paddingBottom:2 }}>
          {tabs.map(t => (
            <button key={t.id} onClick={() => setActiveTab(t.id)} style={{
              minHeight:48, padding:'10px 18px', borderRadius:999, fontSize:13, fontWeight:800, whiteSpace:'nowrap', cursor:'pointer', flexShrink:0,
              background: activeTab === t.id ? 'var(--accent)' : 'var(--surface-2, #181d26)',
              color: activeTab === t.id ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))',
              border: activeTab === t.id ? '1px solid var(--accent)' : '1px solid rgba(255,255,255,0.10)',
              boxShadow: activeTab === t.id ? 'none' : 'none',
            }}>{t.label}</button>
          ))}
        </div>
      )}
      {(effectiveTab === 'organs' || forcedTab === 'organs') && renderOrgans()}
      {(effectiveTab === 'organs' || effectiveTab === 'matrix' || (forcedTab === 'organs')) && renderMatrix()}
      {effectiveTab === 'timeseries' && renderTimeSeries()}
      {effectiveTab === 'sensitivity' && renderSensitivity()}
      {effectiveTab === 'pk' && pkContent}
    </div>
  );
};
