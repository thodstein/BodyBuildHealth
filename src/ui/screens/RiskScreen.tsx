import { localIsoDate } from '../../core/local-date';
import React, { useState, useMemo, useEffect } from 'react';
import { HeroImg } from '../HeroImg';
import {
  RISK_SYSTEMS,
  ALL_RISK_SYSTEMS,
  SUBSYSTEM_MAP,
  SUBSYSTEM_PARENT,
  DRUG_THRESHOLDS,
  SUPPORT_BASE_COVERAGE,
} from '../../core/constants';
import { PHARMA_DB } from '../../core/pharma-database';
import { SYSTEM_INFO, SYSTEM_INFO_ALL, MECHANISM_INFO, SYSTEM_ORGANS } from '../../core/risk-info';
import type { RiskResult, MechanismCell, LabPoint, CourseEntry } from '../../core/types';
import { calculateAggregatedRisks, type AggregatedRisk } from '../../engines/risk.engine';
import { courseDurationWeeks } from '../../engines/risk-course-duration';
import { buildMdssMarkers } from '../../engines/mdss-markers';
import { calculateTZRisk, toCompatibleResult, type TZRiskResult } from '../../engines/risk-engine-tz';
import { calculateRiskFromAnalyses } from '../../engines/risk-calculator-v2.engine';
import { calculatePenaltyCoefficients } from '../../engines/labs-penalty.engine';
import { getRiskColor } from '../../core/utils/risk-colors';
import { useDataLink, notifyDataChange } from '../../core/data-link';
import { getGlobalNoLabs, getNoLabsSystems } from './LabsScreen';
import { RiskOverview } from './RiskScreen_parts/RiskOverview';
// Проход 159: история риска — модуль с локальной датой дня (одна точка на день).
import { loadRiskHistory, saveRiskHistory, riskHistoryDate } from './RiskScreen_parts/risk-history';

import { RiskDetails } from './RiskScreen_parts/RiskDetails';
import { V7RiskDisplay, V7UnmodeledBanner, V7_MODEL_DISCLAIMER } from './RiskScreen_parts/V7RiskDisplay';
import { ClinicalRiskScores } from './RiskScreen_parts/ClinicalRiskScores';
import { WeeklyRiskChart } from './RiskScreen_parts/WeeklyRiskChart';
import { RiskInfo } from './RiskScreen_parts/RiskInfo';
import { runMDSS, type MDSSInput, type MDSSOutput, type BiomarkerInput } from '../../engines/mdss-engine';
import { RiskSpecMethod } from './RiskScreen_parts/RiskSpecMethod';
import { HysteresisChart } from './RiskScreen_parts/HysteresisChart';
import { PredictiveAnalytics } from './RiskScreen_parts/PredictiveAnalytics';
import { calculateWeeklyRiskDynamics, type WeeklyRiskDynamics } from '../../engines/weekly-risk-dynamics.engine';
import { weeklyDose } from '../../engines/pharma-frequency';
import { classifyPed } from '../../data/ped-potency-table';
import { useV7Risk } from '../hooks/useV7Risk';
import { getProfile, updateProfile } from '../../core/profile-manager';
import {
  analyzeWithCompliance,
  type ComplianceReport,
  getComplianceStatus,
  parseComplianceDate,
} from '../../engines/compliance-engine';
import { analyzeLabDrugCorrelation, type LabDrugAlert } from '../../engines/lab-pharma-correlation.engine';
import { femaleDrugThresholdView, assessFemaleAas, type FemaleDrugThresholdRow } from '../../engines/female-aas-risk';
import {
  interpretLabs,
  computeHOMA_IR,
  computeHealthIndices,
  type LabCompositeResult,
} from '../../engines/lab-analysis.engine';
import { labValueLabel } from '../../core/lab-value-label';
import { computeMarkerDeviations } from './LabsScreen_parts/lab-marker-risks';
import { cycleStateFromProfile } from '../../engines/female-cycle-phase.engine';
import { validateDiagnostics, getDiagnosticSummary } from '../../engines/diagnostics.engine';
import { readRiskBridge, type RiskBridgeData } from '../../engines/risk-bridge';
import { LABS_CARD, labsWithAlpha } from './LabsScreen_parts/LabsUI';
import { NativeIcon, type NativeIconName } from '../native/NativeIcons';
import { isNativeApp } from '../../core/app-platform';
import { copyOrShareText, saveTextFileApk, shareOutcomeLabel } from '../../core/apk-share';

/** Генетика профиля: схема хранит в settings.health.genetics; старое settings.genetics — фолбэк. */
function readProfileGenetics(settings: any): Record<string, any> {
  return (settings?.health?.genetics ?? settings?.genetics ?? {}) as Record<string, any>;
}

/** RiskHeroStats — нетто/брутто риск в hero, ТОЛЬКО APK (isNativeApp гейт). */
const RiskHeroStats: React.FC<{ net: number | null; raw: number | null }> = ({ net, raw }) => {
  const level =
    net === null ? 'нет данных' : net < 25 ? 'низкий' : net < 50 ? 'умеренный' : net < 75 ? 'высокий' : 'критический';
  return (
    <div className="risk-hero-stats" aria-label="Сводка рисков">
      <div className="risk-hero-stat">
        <span className="risk-hero-stat-v">{net === null ? '—' : `${Math.round(net)}%`}</span>
        <span className="risk-hero-stat-l">нетто · {level}</span>
      </div>
      <div className="risk-hero-stat">
        <span className="risk-hero-stat-v">{raw === null ? '—' : `${Math.round(raw)}%`}</span>
        <span className="risk-hero-stat-l">брутто</span>
      </div>
      <div className="risk-hero-stat">
        <span className="risk-hero-stat-v">6 / 28</span>
        <span className="risk-hero-stat-l">систем / механизмов</span>
      </div>
    </div>
  );
};

const TAB_LABELS: Record<string, string> = {
  overview: '📊 Обзор',
  dynamics: '📈 Динамика',
  mechanisms: '⚙️ Механизмы',
  v7: '🧪 Индекс V7',
  mdss: '🏥 MDSS',
  compliance: '✅ Комплаенс',
  clinical: '🩺 Клиника',
  info: 'ℹ️ Инфо',
  tz_spec: '🧬 Механизм-ориентированная',
  tz_3d: '🧊 3D модель',
};

/** ⚠️ Дисклеймер расчётов — APK PRO: белый текст 12px, тач-зона норм. */
const RiskDisclaimer: React.FC = () => (
  <div
    className="risk-disclaimer"
    style={{
      margin: '10px 0',
      padding: '12px 14px',
      borderRadius: 'var(--ath-radius, 14px)',
      background: 'rgba(245,158,11,0.09)',
      border: '1px solid rgba(245,158,11,0.30)',
      boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
    }}
  >
    <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 5 }}>
      ⚠️ Ознакомительная информация
    </div>
    <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.55 }}>
      Расчёты не являются медицинским инструментом и не заменяют врачебную оценку. Риски ориентировочные: они учитывают
      только текущее введённое состояние и построены на математических моделях и обобщённых данных — врачебного
      заключения они не дают. Для более точного расчёта добавьте результаты анализов (лабораторные показатели). Все
      действия и рекомендации выполняйте только под контролем врача.
    </div>
  </div>
);

export const RiskScreen: React.FC<{ initialSubTab?: string; onNavigate?: (screen: string) => void }> = ({
  initialSubTab,
  onNavigate,
}) => {
  const linked = useDataLink();
  /** Ж1/Ж4/Ж2 (фаза 2): пол профиля — единственный вход женского слоя; без female всё как раньше. */
  const profileSex: 'male' | 'female' = linked.profile?.settings?.personal?.sex === 'female' ? 'female' : 'male';
  const labAnalysis = linked.labAnalysis;
  const readinessData = linked.readiness;
  const [mainTab, setMainTab] = useState<'hero' | 'calculations' | 'clinical' | 'info' | 'tz_spec'>('hero');
  const [subTab, setSubTab] = useState<
    | 'overview'
    | 'dynamics'
    | 'mechanisms'
    | 'v7'
    | 'info'
    | 'reports'
    | 'mdss'
    | 'compliance'
    | 'clinical'
    | 'labs_risks'
  >('overview');

  useEffect(() => {
    try {
      if (localStorage.getItem('he_nav_risks') === '1') {
        localStorage.removeItem('he_nav_risks');
        setMainTab('calculations');
        setSubTab('overview');
      }
    } catch {}
  }, []);

  // Force subTab when mainTab changes (но не переопределяем явный переход «Отчёты по рискам»)
  useEffect(() => {
    if (mainTab === 'info' && subTab !== 'reports') setSubTab('info');
    else if (mainTab === 'clinical' || (mainTab === 'calculations' && calcPage === 'clinical')) setSubTab('clinical');
  }, [mainTab]);

  // Глубокий переход «Отчёт по рискам» из Профиля → открываем страницу отчётов, а не hero.
  useEffect(() => {
    if (initialSubTab === 'reports') {
      setMainTab('info');
      setSubTab('reports');
    } else if (initialSubTab === 'calculations') {
      // Windows-хаб: карточка «Механизм-ориентированная».
      setMainTab('calculations');
      setSubTab('overview');
    } else if (initialSubTab === 'clinical') {
      setMainTab('clinical');
      setSubTab('clinical');
    } else if (initialSubTab === 'info') {
      setMainTab('info');
      setSubTab('info');
    } else if (initialSubTab === 'tz_spec') {
      setMainTab('tz_spec');
    }
  }, [initialSubTab]);
  const [calcPage, setCalcPage] = useState<'hero' | 'basic' | 'montecarlo' | 'mdss' | 'clinical'>('hero');
  const [basicPage, setBasicPage] = useState<'main' | 'dynamics' | 'mechanisms' | 'key_risks' | 'history'>('main');
  const [mcPage, setMcPage] = useState<'main' | 'organs' | 'dynamics' | 'sensitivity' | 'pk'>('main');
  const resetCalcNav = () => {
    setCalcPage('hero');
    setBasicPage('main');
    setMcPage('main');
  };
  const [tick, setTick] = useState(0);
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const [weekMode, setWeekMode] = useState<'week' | 'average'>('average');
  const [organWeek, setOrganWeek] = useState(0);
  const { v7Result } = useV7Risk();
  const v7Unmodeled: string[] = Array.isArray((v7Result?.matrix as any)?.unmodeledDrugs)
    ? ((v7Result!.matrix as any).unmodeledDrugs as string[])
    : [];

  // MC toggle at RiskScreen level
  const [mcEnabled, setMcEnabled] = useState(() => {
    try {
      const st = getProfile().settings as any;
      return (st.system?.mcRuns ?? st.mcRuns ?? 0) > 0;
    } catch {
      return false;
    }
  });
  const toggleMC = () => {
    const next = !mcEnabled;
    setMcEnabled(next);
    const p = getProfile();
    p.settings.system = (p.settings.system || {}) as any;
    p.settings.system.mcRuns = next ? 50 : 0;
    updateProfile(p);
  };

  // Calculate weekly risk dynamics from course
  const weeklyDynamics = useMemo<WeeklyRiskDynamics | null>(() => {
    if (!linked.profile || !linked.activeDrugs) return null;
    const ps = linked.profile.settings as any;
    const genetics = readProfileGenetics(ps);
    return calculateWeeklyRiskDynamics(
      {
        genetics,
        // Нет данных → нейтральные 1.0 (раньше 0.8/0.7 занижали риск без оснований).
        nutritionFactor: ps.nutritionFactor ?? 1,
        trainingFactor: ps.trainingFactor ?? 1,
        activeDrugs: linked.activeDrugs,
        supportCoverage: linked.supportCoverage,
        ...(profileSex === 'female' ? { sex: 'female' as const } : {}),
      },
      linked.course || [],
    );
  }, [linked.profile, linked.activeDrugs, linked.supportCoverage, linked.course, profileSex]);

  // Ж1 (фаза 2): женские пороги препаратов — единый источник FEMALE_AAS_PROFILES
  // (только sex=female; мужской путь карточки не трогается).
  const FEMALE_LAYER_EMPTY = { rows: [] as FemaleDrugThresholdRow[], doseIndex: 0, hasData: false };
  const femaleLayer = useMemo(() => {
    if (profileSex !== 'female') return FEMALE_LAYER_EMPTY;
    try {
      const doses = (linked.course || []).map((c) => {
        const id = c.substanceId;
        const form = classifyPed(String(id || '')).startsWith('aas_oral') ? ('oral' as const) : ('inject' as const);
        return {
          id,
          pClass: 'other' as const,
          form,
          mgPerWeek: weeklyDose(Number(c.doseValue) || 0, c.doseUnit, c.frequency),
        };
      });
      return {
        rows: femaleDrugThresholdView(doses, 'female'),
        // Дозо-индекс вирилизации 0–100 (Σ min(ratio,2)×AI×10; без длительности) — assessFemaleAas.
        doseIndex: assessFemaleAas(doses).virilizationDoseIndex,
        hasData: doses.length > 0,
      };
    } catch {
      return FEMALE_LAYER_EMPTY;
    }
  }, [linked.course, profileSex]);
  const femaleThresholds = femaleLayer.rows;

  // Read penalty state from LabsScreen's global storage
  const [globalNoLabsState, setGlobalNoLabsState] = useState(getGlobalNoLabs());
  const [noLabsSystemsState, setNoLabsSystemsState] = useState(getNoLabsSystems());
  const [forceNoLabs, setForceNoLabs] = useState<boolean>(getGlobalNoLabs());
  const globalNoLabs = forceNoLabs || globalNoLabsState;
  const noLabsSystems = noLabsSystemsState;
  const [riskReportGenerated, setRiskReportGenerated] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem('he_risk_report_current')) setRiskReportGenerated(true);
    } catch {}
  }, []);
  const [riskArchive, setRiskArchive] = useState<any[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('he_risk_reports') || '[]');
    } catch {
      return [];
    }
  });
  const [reportIo, setReportIo] = useState<string | null>(null);
  const flashReportIo = (msg: string) => {
    setReportIo(msg);
    try {
      setTimeout(() => setReportIo(null), 2500);
    } catch {}
  };

  // Toggle forceNoLabs
  const toggleForceNoLabs = () => {
    const next = !forceNoLabs;
    setForceNoLabs(next);
    setGlobalNoLabsState(next);
    if (next) setNoLabsSystemsState([]);
    notifyDataChange();
  };

  // Listen for labs screen changes
  useEffect(() => {
    const interval = setInterval(() => {
      const nextGlobal = getGlobalNoLabs();
      setGlobalNoLabsState((prev) => (prev === nextGlobal ? prev : nextGlobal));
      setNoLabsSystemsState((prev) => {
        const next = getNoLabsSystems();
        return prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next;
      });
    }, 2000);
    return () => clearInterval(interval);
  }, []);
  const hasLabs = linked.labs && linked.labs.length > 0;

  // Listen for changes from LabsScreen
  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), 5000);
    return () => clearInterval(interval);
  }, []);

  // Determine if penalty should be applied
  const shouldApplyPenalty = globalNoLabs || noLabsSystems.length > 0;

  // Load support substance IDs from the support plan (for calculating support effect on risk)
  const supportSubstanceIds = useMemo<string[]>(() => {
    try {
      const sr = JSON.parse(localStorage.getItem('he_support_risk') || 'null');
      if (sr && Array.isArray(sr.subs)) return sr.subs.map((id: string) => id.toLowerCase());
    } catch {}
    return [];
  }, [tick]);

  // Честность расчёта: SupportScreen пишет `riskStatus` (ok/partial/no_data) и
  // список не смоделированных препаратов, но экран их раньше не читал — показывал
  // полные проценты, даже если часть курса в модель не попала.
  const supportCalcHonesty = useMemo<{
    riskStatus?: 'ok' | 'partial' | 'no_data';
    unmodeledDrugs: string[];
    derivedSupport: string[];
    mechanismCoverage?: { covered: number; total: number; percent: number } | null;
  } | null>(() => {
    try {
      const sr = JSON.parse(localStorage.getItem('he_support_risk') || 'null');
      const derived = Array.isArray(sr?.derivedSupport) ? sr.derivedSupport.filter(Boolean) : [];
      const mc =
        sr?.mechanismCoverage && Number.isFinite(sr.mechanismCoverage.percent) && sr.mechanismCoverage.total > 0
          ? {
              covered: Number(sr.mechanismCoverage.covered) || 0,
              total: Number(sr.mechanismCoverage.total) || 0,
              percent: Number(sr.mechanismCoverage.percent) || 0,
            }
          : null;
      if (
        sr &&
        (sr.riskStatus ||
          (Array.isArray(sr.unmodeledDrugs) && sr.unmodeledDrugs.length > 0) ||
          derived.length > 0 ||
          mc)
      ) {
        return {
          riskStatus: sr.riskStatus,
          unmodeledDrugs: Array.isArray(sr.unmodeledDrugs) ? sr.unmodeledDrugs.filter(Boolean) : [],
          derivedSupport: derived,
          mechanismCoverage: mc,
        };
      }
    } catch {}
    return null;
  }, [tick]);

  // Compute pharma risk — using TZ engine (single source of truth)
  // WITH support substances applied → overallRaw = raw risk, overallNet = risk after support reduction
  const pharmaRisk = useMemo<RiskResult | null>(() => {
    if (!linked.profile) return null;
    try {
      const s = linked.profile.settings;
      const tzResult: TZRiskResult = calculateTZRisk({
        course: linked.course || [],
        labs: linked.labs || [],
        genetics: readProfileGenetics(s),
        nutrition: {
          proteinPerKg: (s.weight || 80) > 0 ? ((s.nutritionFactor ?? 0.8) * 160) / (s.weight || 80) : 1.8,
          fiberG: 25,
          omega3G: 1.5,
          sodiumG: 3,
          potassiumG: 3,
          waterL: 2,
          calories: 2500,
        },
        training: {
          hasHIIT: (s.workoutsPerWeek ?? 3) >= 4,
          weeklyMinutes: (s.workoutsPerWeek ?? 3) * (s.avgWorkoutMinutes ?? 60),
          volumeTonnes: 8000,
          lissMinutesPerWeek: 60,
        },
        weight: s.weight ?? 80,
        age: s.age ?? 30,
        sex: profileSex,
        supportSubstances: supportSubstanceIds,
      });
      const compat = toCompatibleResult(tzResult);
      return {
        overallRaw: tzResult.overallRaw,
        overallNet: tzResult.overallNet,
        systemBreakdown: compat.systemBreakdown,
        mechanismBreakdown: compat.mechanismBreakdown as any,
        mechanismDetail: compat.mechanismDetail as any,
      } as unknown as RiskResult;
    } catch {
      return null;
    }
  }, [linked.profile, linked.course, linked.labs, supportSubstanceIds, profileSex]);

  // Compute lab risk contributions
  const labRiskContributions = useMemo(() => {
    if (!hasLabs) return null;
    const labData = (linked?.labs || []).map((l) => ({ ...l, date: l.date || localIsoDate() }));
    return calculateRiskFromAnalyses(labData, profileSex);
  }, [hasLabs, linked.labs, profileSex]);

  // Training risk (from workouts per week)
  const trainingRisk = useMemo(() => {
    const workoutsPerWeek = linked.profile?.settings?.workoutsPerWeek ?? 3;
    const avgWorkoutMinutes = linked.profile?.settings?.avgWorkoutMinutes ?? 60;
    const trainingLoadRatio = Math.min(1.5, (workoutsPerWeek * avgWorkoutMinutes) / 420);
    const risk = Math.min(100, trainingLoadRatio * 25);
    const systemBreakdown: Record<string, { raw: number; net: number }> = {};
    for (const sys of ALL_RISK_SYSTEMS) {
      const sysRisk = ['cardio', 'musculoskeletal', 'neuro'].includes(sys)
        ? risk * 1.2
        : ['endocrine', 'metabolic'].includes(sys)
          ? risk * 0.8
          : risk * 0.5;
      systemBreakdown[sys] = { raw: sysRisk, net: sysRisk * 0.7 };
    }
    return { overallRaw: risk, overallNet: risk * 0.7, systemBreakdown };
  }, [linked.profile]);

  // Nutrition risk (from nutrition factor)
  const nutritionRisk = useMemo(() => {
    const nutritionFactor = linked.profile?.settings?.nutritionFactor ?? 0.8;
    const risk = Math.min(100, (1 - nutritionFactor) * 30);
    const systemBreakdown: Record<string, { raw: number; net: number }> = {};
    for (const sys of ALL_RISK_SYSTEMS) {
      const sysRisk = ['hepatic', 'metabolic', 'endocrine', 'ins_axis'].includes(sys) ? risk * 1.3 : risk * 0.6;
      systemBreakdown[sys] = { raw: sysRisk, net: sysRisk * 0.8 };
    }
    return { overallRaw: risk, overallNet: risk * 0.8, systemBreakdown };
  }, [linked.profile]);

  // Lab analysis risk — from lab-analysis.engine (HOMA-IR, liver, cardio, etc.)
  // Проход 153: индекс без измеренных маркеров — `null`. Система с неизвестным
  // индексом не получает «ноль риска», а общий уровень считается по измеренным.
  // Нет ни одного индекса — вклада в риск нет вовсе (а не «всё в норме»).
  // Проход 194: воспаление — уже процент 0..100 (ступень модели cns2 / 3), как и
  // остальные значения таблицы. Раньше здесь стояло `× 5` под прежнюю шкалу
  // «СРБ + ферритин/100», где 8 означало «много»; с процентом это всегда упиралось
  // в потолок 100.
  const labAnalysisRisk = useMemo(() => {
    if (!labAnalysis) return null;
    const values: Record<string, number | null> = {
      hepatic: labAnalysis.liverStress,
      cardio: labAnalysis.cardioRisk,
      renal: labAnalysis.kidneyStress,
      endocrine: labAnalysis.hormoneScore,
      hematologic: labAnalysis.inflammation,
    };
    const present = Object.values(values).filter((v): v is number => v !== null);
    if (!present.length) return null;
    const mean = present.reduce((s, v) => s + v, 0) / present.length;
    const breakdown: Record<string, { raw: number; net: number }> = {};
    for (const sys of ALL_RISK_SYSTEMS) {
      const known = Object.prototype.hasOwnProperty.call(values, sys);
      const r = known ? values[sys] : mean / 2;
      if (r === null) continue;
      breakdown[sys] = { raw: Math.min(100, r), net: Math.min(100, r * 0.7) };
    }
    const overall = Math.min(100, mean);
    return { overallRaw: overall, overallNet: overall * 0.7, systemBreakdown: breakdown };
  }, [labAnalysis]);

  // Aggregated risk (pharma + labs + training + nutrition + diagnostics)
  const aggregatedRisk = useMemo<AggregatedRisk | null>(() => {
    if (!pharmaRisk) return null;
    const emptyDiag = {
      overallRaw: 0,
      overallNet: 0,
      systemBreakdown: {} as Record<string, { raw: number; net: number }>,
    };

    // Build lab contribution: real labs if available, else synthetic from penalty
    let labContribForAgg: { systemContributions: Record<string, number>; totalRisk: number };
    if (hasLabs) {
      labContribForAgg = labRiskContributions || {
        systemContributions: Object.fromEntries(ALL_RISK_SYSTEMS.map((s) => [s, 0])),
        totalRisk: 0,
      };
    } else if (shouldApplyPenalty) {
      const phase = linked.profile?.settings?.phase || 'baseline';
      const pen = calculatePenaltyCoefficients(phase, [], [], 1, linked.course, globalNoLabs);
      const totalMultiplier = 1.0 + pen.labPenalty + pen.diagnosticPenalty;
      const penaltyPct = Math.min(100, (totalMultiplier - 1) * 100);
      const penaltyContrib = Object.fromEntries(ALL_RISK_SYSTEMS.map((s) => [s, penaltyPct * 0.5]));
      labContribForAgg = { systemContributions: penaltyContrib, totalRisk: penaltyPct };
    } else {
      // Анализов нет и штраф не применяется — источник отсутствует (пустой объект),
      // чтобы не учитывать нулевой лабораторный вклад в средневзвешенном.
      labContribForAgg = { systemContributions: {}, totalRisk: 0 };
    }

    return calculateAggregatedRisks(pharmaRisk, labContribForAgg, trainingRisk, nutritionRisk, emptyDiag);
  }, [
    pharmaRisk,
    labRiskContributions,
    trainingRisk,
    nutritionRisk,
    shouldApplyPenalty,
    hasLabs,
    linked.profile,
    linked.course,
    globalNoLabs,
  ]);

  // Merge a risk source (training/nutrition) into a RiskResult
  const mergeRiskSource = (
    base: RiskResult,
    source: {
      systemBreakdown?: Record<string, { raw: number; net: number }>;
      overallRaw?: number;
      overallNet?: number;
    },
  ): RiskResult => {
    if (!source.systemBreakdown) return base;
    const newBreakdown: Record<string, { raw: number; net: number }> = {};
    for (const sys of ALL_RISK_SYSTEMS) {
      const baseVal = base.systemBreakdown[sys] || { raw: 0, net: 0 };
      const srcVal = source.systemBreakdown[sys] || { raw: 0, net: 0 };
      newBreakdown[sys] = {
        raw: Math.min(100, baseVal.raw + srcVal.raw),
        net: Math.min(100, Math.max(0, baseVal.net + srcVal.net - (baseVal.net * srcVal.net) / 100)),
      };
    }
    const rawValues = ALL_RISK_SYSTEMS.map((sys) => newBreakdown[sys].raw);
    const netValues = ALL_RISK_SYSTEMS.map((sys) => newBreakdown[sys].net);
    const geom = (arr: number[]) => {
      if (!arr.length) return 0;
      const l = arr.reduce((a, v) => a + Math.log(Math.max(0.0001, v)), 0);
      return Math.exp(l / Math.max(arr.length, 1));
    };
    return {
      ...base,
      systemBreakdown: newBreakdown,
      overallRaw: Math.min(100, Math.max(0, geom(rawValues))),
      overallNet: Math.min(100, Math.max(0, geom(netValues))),
    };
  };

  // Merge pharma + labs + training + nutrition + penalty
  const riskResult = useMemo<RiskResult | null>(() => {
    if (!pharmaRisk) return null;
    let result = pharmaRisk;
    if (hasLabs) {
      result = calculateRiskFromAnalyses(result, linked.labs, profileSex);
    }
    // Merge training risk
    result = mergeRiskSource(result, trainingRisk);
    // Merge nutrition risk
    result = mergeRiskSource(result, nutritionRisk);
    if (labAnalysisRisk) {
      result = mergeRiskSource(result, labAnalysisRisk);
    }
    if (shouldApplyPenalty) {
      result = applyPenaltyToResult(result);
    }
    // C18: Merge bridge data from SupportScreen (single source of truth for support-adjusted risk)
    const bridge = readRiskBridge();
    if (bridge && bridge.systemBreakdown) {
      const bridgeBreakdown: Record<string, { raw: number; net: number }> = {};
      for (const [sys, v] of Object.entries(bridge.systemBreakdown)) {
        bridgeBreakdown[sys] = { raw: v.raw, net: v.net };
      }
      result = {
        ...result,
        overallRaw: bridge.riskBefore,
        overallNet: bridge.riskAfter,
        systemBreakdown: { ...result.systemBreakdown, ...bridgeBreakdown },
      };
    }
    // Покрытие поддержкой из data-link: без этого riskResult.coverageMap всегда
    // пуст и секция «Покрытие поддержкой» показывала нули при любой поддержке.
    result = { ...result, coverageMap: (linked.supportCoverage || {}) as Record<string, number> };
    return result;
  }, [
    pharmaRisk,
    hasLabs,
    shouldApplyPenalty,
    noLabsSystems,
    trainingRisk,
    nutritionRisk,
    linked.supportCoverage,
    linked.labs,
    profileSex,
  ]);

  // Build synthetic lab risk contribution from penalty when no labs exist
  const syntheticLabContrib = useMemo(() => {
    if (hasLabs) return null;
    if (!shouldApplyPenalty) return null;
    const phase = linked.profile?.settings?.phase || 'baseline';
    const pen = calculatePenaltyCoefficients(phase, linked.labs || [], [], 1, linked.course, globalNoLabs);
    const totalMultiplier = 1.0 + pen.labPenalty + pen.diagnosticPenalty;
    const penaltyPct = Math.min(100, (totalMultiplier - 1) * 100);
    const penalties = Object.fromEntries(ALL_RISK_SYSTEMS.map((s) => [s, penaltyPct]));
    return { systemContributions: penalties, totalRisk: penaltyPct };
  }, [hasLabs, shouldApplyPenalty, linked.profile, linked.labs, linked.course, globalNoLabs]);

  useEffect(() => {
    if (riskResult) {
      const today = riskHistoryDate();
      // Проход 159: точка дня — ПОСЛЕДНИЙ расчёт, а не первый. Раньше день
      // записывался один раз и больше не обновлялся: человек удалял анализ или
      // закрывал курс, а «Динамика» показывала риск, посчитанный утром до этого.
      saveRiskHistory({ date: today, overallRaw: riskResult.overallRaw, overallNet: riskResult.overallNet });
    }
  }, [tick, riskResult]);

  function applyPenaltyToResult(result: RiskResult): RiskResult {
    const phase = linked.profile?.settings?.phase || 'baseline';
    const penalty = calculatePenaltyCoefficients(phase, linked.labs || [], [], 1, linked.course, globalNoLabs);
    const totalMultiplier = 1.0 + penalty.labPenalty + penalty.diagnosticPenalty;

    const finalResult: RiskResult = { ...result, systemBreakdown: { ...result.systemBreakdown } };

    if (finalResult.systemBreakdown) {
      for (const sys of ALL_RISK_SYSTEMS) {
        const sb = finalResult.systemBreakdown[sys];
        if (sb) {
          // If per-system penalty, only apply to selected systems
          const sysMultiplier = noLabsSystems.includes(sys) || globalNoLabs ? totalMultiplier : 1.0;
          finalResult.systemBreakdown[sys] = {
            raw: Math.min(100, sb.raw * sysMultiplier),
            net: Math.min(100, sb.net * sysMultiplier),
          };
        }
      }
    }

    finalResult.overallRaw = Math.min(100, result.overallRaw * totalMultiplier);
    finalResult.overallNet = Math.min(100, result.overallNet * totalMultiplier);
    return finalResult;
  }

  // MDSS result for summary card
  const mdssResult = useMemo(() => {
    try {
      const labs = linked.labs || [];
      const markers: BiomarkerInput[] = buildMdssMarkers(labs);
      // Нет распознанных анализов → нет результата (UI покажет «—»/нет данных).
      if (markers.length === 0) return null;
      const course = linked.course || [];
      const weeks = Math.max(4, courseDurationWeeks(course));
      const labDates = labs
        .map((l) => l.date)
        .filter(Boolean)
        .sort()
        .reverse();
      const weeksSinceLab = labDates[0]
        ? Math.max(0, (Date.now() - new Date(labDates[0]).getTime()) / (7 * 24 * 3600 * 1000))
        : 52;
      const geneticsMap = readProfileGenetics(linked.profile?.settings);
      return runMDSS({
        markers,
        tWeeks: Math.max(1, weeks),
        weeksSinceLab,
        genetics: Object.keys(geneticsMap)
          .filter((k) => !!geneticsMap[k])
          .slice(0, 3),
      });
    } catch {
      return null;
    }
  }, [linked.labs, linked.course, linked.profile, linked.activeDrugs, linked.supportCoverage]);

  // tick в зависимостях: записи сохраняются по ходу сессии, без него
  // страница истории не видела новые точки до перемонтирования.
  const riskHistory = useMemo(() => loadRiskHistory(), [tick]);

  const renderRiskReports = () => {
    const saveArchive = (report: any) => {
      const updated = [report, ...riskArchive].slice(0, 20);
      setRiskArchive(updated);
      try {
        localStorage.setItem('he_risk_reports', JSON.stringify(updated));
      } catch {}
    };

    const generateRiskReport = () => {
      const report = {
        id: Date.now().toString(),
        date: localIsoDate(),
        generatedAt: new Date().toISOString(),
        overallRaw: riskResult?.overallRaw || 0,
        overallNet: riskResult?.overallNet || 0,
        systems: riskResult?.systemBreakdown
          ? Object.entries(riskResult.systemBreakdown).map(([k, v]) => ({
              system: k,
              raw: v.raw,
              net: v.net,
            }))
          : [],
        pharmaRisk: pharmaRisk?.overallRaw || 0,
        trainingRisk: trainingRisk.overallRaw,
        nutritionRisk: nutritionRisk.overallRaw,
        labRisk: labRiskContributions ? 'вкл' : 'нет',
        aggregates: aggregatedRisk
          ? {
              overall: aggregatedRisk.overallNet,
              pharma: aggregatedRisk.pharma.overallNet,
              labs: aggregatedRisk.labs.overallNet,
              training: aggregatedRisk.training.overallNet,
              nutrition: aggregatedRisk.nutrition.overallNet,
            }
          : null,
        timestamp: Date.now(),
      };
      saveArchive(report);
      try {
        localStorage.setItem('he_risk_report_current', JSON.stringify(report));
      } catch {}
      setRiskReportGenerated(true);
    };

    const riskReportText = (): string => {
      const cur = (() => {
        try {
          return JSON.parse(localStorage.getItem('he_risk_report_current') || 'null');
        } catch {
          return null;
        }
      })();
      const src: any = cur || {
        overallRaw: riskResult?.overallRaw || 0,
        overallNet: riskResult?.overallNet || 0,
        systems: riskResult?.systemBreakdown
          ? Object.entries(riskResult.systemBreakdown).map(([k, v]: any) => ({ system: k, raw: v.raw, net: v.net }))
          : [],
      };
      const lines = [
        `Отчёт по рискам ${src.date || localIsoDate()} · net ${Math.round(src.overallNet || 0)}% · raw ${Math.round(src.overallRaw || 0)}%`,
        ...(Array.isArray(src.systems)
          ? src.systems.map(
              (s: any) => `• ${s.system}: raw ${Math.round(s.raw || 0)}% → net ${Math.round(s.net || 0)}%`,
            )
          : []),
      ];
      return lines.join('\n');
    };

    return (
      <div className="risk-reports" style={{ padding: '0 12px 80px' }}>
        <h3 style={{ fontSize: 17, fontWeight: 800, color: 'var(--text, #f8fafc)', margin: '0 0 4px' }}>
          📄 Отчёты по рискам
        </h3>
        <p style={{ fontSize: 12, color: 'var(--text, #f8fafc)', margin: '0 0 12px', lineHeight: 1.5 }}>
          Полный отчёт по рискам: все системы, источники, динамика
        </p>

        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <button
            onClick={generateRiskReport}
            style={{
              minHeight: 48,
              padding: '12px 20px',
              borderRadius: 999,
              cursor: 'pointer',
              fontWeight: 800,
              fontSize: 14,
              background: 'var(--accent)',
              color: 'var(--accent-contrast, #06281c)',
              border: 'none',
              flex: 1,
              boxShadow: 'none',
            }}
          >
            📄 Сгенерировать отчёт
          </button>
          <button
            onClick={() => {
              try {
                localStorage.removeItem('he_risk_reports');
                localStorage.removeItem('he_risk_report_current');
                setRiskArchive([]);
                setRiskReportGenerated(false);
              } catch {}
            }}
            style={{
              minHeight: 48,
              padding: '12px 18px',
              borderRadius: 999,
              cursor: 'pointer',
              fontWeight: 800,
              fontSize: 13,
              background: 'rgba(239,68,68,0.10)',
              color: 'var(--text, #f8fafc)',
              border: '1px solid rgba(239,68,68,0.26)',
            }}
          >
            🗑 Очистить архив
          </button>
        </div>

        {riskReportGenerated && (
          <div
            style={{
              borderRadius: 'var(--ath-radius, 14px)',
              padding: 16,
              marginBottom: 12,
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                marginBottom: 10,
              }}
            >
              <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                ✅ Отчёт сгенерирован
              </h4>
              <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>{new Date().toLocaleString()}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.6 }}>
              <b>Общий риск (raw):</b> {Math.round(riskResult?.overallRaw || 0)}%<br />
              <b>Общий риск (net):</b> {Math.round(riskResult?.overallNet || 0)}%<br />
              <b>Фарма риск:</b> {Math.round(pharmaRisk?.overallRaw || 0)}% · <b>Тренировки:</b>{' '}
              {Math.round(trainingRisk.overallRaw)}% · <b>Питание:</b> {Math.round(nutritionRisk.overallRaw)}% ·{' '}
              <b>Лабы:</b> {labRiskContributions ? `${Math.round(labRiskContributions.totalRisk || 0)}%` : 'нет данных'}
              <br />
              <b>Агрегированный:</b> {aggregatedRisk ? `${Math.round(aggregatedRisk.overallNet)}%` : '—'}
            </div>

            {riskResult?.systemBreakdown && (
              <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 2 }}>
                  Риск по системам:
                </div>
                {Object.entries(riskResult.systemBreakdown)
                  .filter(([_, v]) => (v as any).net > 0)
                  .sort(([_, a], [__, b]) => (b as any).net - (a as any).net)
                  .map(([k, v]) => {
                    const sys = v as any;
                    return (
                      <div
                        key={k}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 8,
                          padding: '8px 12px',
                          borderRadius: 12,
                          background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          fontSize: 12,
                        }}
                      >
                        <span style={{ color: 'var(--text, #f8fafc)', fontWeight: 700, minWidth: 0 }}>
                          {{
                            cardio: 'Сердечно-сосудистая',
                            hepatic: 'Печень',
                            renal: 'Почки',
                            neuro: 'Нервная',
                            endocrine: 'Эндокринная',
                            hematologic: 'Кровь',
                            reproductive: 'Репродуктивная',
                            musculoskeletal: 'Опорно-двиг.',
                            metabolic: 'Метаболизм',
                          }[k] || k}
                        </span>
                        <span style={{ fontWeight: 800, color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap' }}>
                          raw: {Math.round(sys.raw)}% · net: {Math.round(sys.net)}%
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}
            <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', textAlign: 'center', marginTop: 10 }}>
              Отчёт сохранён в архив. Доступен в Профиле → Отчёты.
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              <button
                onClick={() => {
                  void copyOrShareText(riskReportText(), 'Отчёт по рискам').then((o) =>
                    flashReportIo(shareOutcomeLabel(o)),
                  );
                }}
                style={{
                  flex: 1,
                  minHeight: 48,
                  padding: '10px 14px',
                  borderRadius: 12,
                  cursor: 'pointer',
                  fontWeight: 800,
                  fontSize: 12,
                  background: 'rgba(59,130,246,0.12)',
                  border: '1px solid rgba(59,130,246,0.30)',
                  color: 'var(--text, #f8fafc)',
                }}
              >
                📋 Копия / Share
              </button>
              <button
                onClick={() => {
                  const cur = (() => {
                    try {
                      return JSON.parse(localStorage.getItem('he_risk_report_current') || 'null');
                    } catch {
                      return null;
                    }
                  })();
                  const payload = JSON.stringify(cur || { text: riskReportText() }, null, 2);
                  void saveTextFileApk(
                    `risk-report-${localIsoDate()}.json`,
                    payload,
                    'application/json;charset=utf-8',
                  ).then((o) => flashReportIo(shareOutcomeLabel(o)));
                }}
                style={{
                  flex: 1,
                  minHeight: 48,
                  padding: '10px 14px',
                  borderRadius: 12,
                  cursor: 'pointer',
                  fontWeight: 800,
                  fontSize: 12,
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: 'var(--text, #f8fafc)',
                }}
              >
                📥 JSON
              </button>
            </div>
            {reportIo && (
              <div
                role="status"
                style={{ fontSize: 11, color: 'var(--text, #f8fafc)', textAlign: 'center', marginTop: 6 }}
              >
                {reportIo}
              </div>
            )}
          </div>
        )}

        {riskArchive.length > 0 && (
          <div>
            <h4 style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', margin: '0 0 10px' }}>
              📦 Архив отчётов ({riskArchive.length})
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {riskArchive.map((r: any) => (
                <div
                  key={r.id}
                  style={{
                    borderRadius: 14,
                    padding: '12px 14px',
                    background: 'var(--surface-1, #12161d)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                      Отчёт от {r.date}
                    </span>
                    <span
                      style={{
                        fontSize: 14,
                        color: 'var(--text, #f8fafc)',
                        fontWeight: 800,
                        padding: '4px 12px',
                        borderRadius: 999,
                        background:
                          r.overallNet > 50
                            ? 'rgba(239,68,68,0.14)'
                            : r.overallNet > 25
                              ? 'rgba(245,158,11,0.14)'
                              : 'rgba(34,197,94,0.12)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      {Math.round(r.overallNet)}%
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 6 }}>
                    Систем: {r.systems?.length || 0} · Фарма: {Math.round(r.pharmaRisk)}% · Тренировки:{' '}
                    {Math.round(r.trainingRisk)}%
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!riskReportGenerated && riskArchive.length === 0 && (
          <div
            style={{ textAlign: 'center', padding: 40, fontSize: 13, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}
          >
            Нажмите «Сгенерировать отчёт» для создания полного отчёта по рискам
          </div>
        )}
      </div>
    );
  };

  const renderContent = () => {
    if (!riskResult)
      return <div style={{ textAlign: 'center', padding: 40, color: 'var(--text, #f8fafc)' }}>Загрузка...</div>;
    const effectiveLabContrib = labRiskContributions || syntheticLabContrib;
    const isSyntheticLab = !hasLabs && shouldApplyPenalty; // lab contrib came from penalty, not real labs
    switch (subTab) {
      case 'overview':
        return (
          <RiskOverview
            riskResult={riskResult}
            globalNoLabs={globalNoLabs}
            noLabsSystems={noLabsSystems}
            labRiskContributions={effectiveLabContrib}
            riskHistory={riskHistory}
            aggregatedRisk={aggregatedRisk}
            weeklyDynamics={weeklyDynamics}
            sex={profileSex}
            femaleThresholds={femaleThresholds}
            femaleDoseIndex={femaleLayer.doseIndex}
            onOpenWomenTab={onNavigate ? () => onNavigate('support-women') : undefined}
            mechanismCoverage={supportCalcHonesty?.mechanismCoverage}
          />
        );
      case 'mechanisms':
        return (
          <RiskDetails
            riskResult={riskResult}
            labRiskContributions={effectiveLabContrib}
            isSyntheticLab={isSyntheticLab}
          />
        );
      case 'v7':
        return v7Result ? (
          <>
            <ClinicalRiskScores />
            <V7RiskDisplay
              result={v7Result}
              organWeek={organWeek}
              onWeekChange={setOrganWeek}
              mcEnabled={mcEnabled}
              onToggleMC={toggleMC}
            />
          </>
        ) : (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text, #f8fafc)' }}>Загрузка V7...</div>
        );

      case 'dynamics':
        return weeklyDynamics ? (
          <WeeklyRiskChart
            dynamics={weeklyDynamics}
            selectedWeek={selectedWeek}
            onWeekSelect={setSelectedWeek}
            mode={weekMode}
            onModeChange={setWeekMode}
          />
        ) : (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text, #f8fafc)' }}>Нет данных для динамики</div>
        );
      case 'info':
        return <RiskInfo />;
      case 'reports':
        return renderRiskReports();
      case 'mdss':
        return <MDSSRiskDisplay />;
      case 'compliance':
        return <ComplianceDisplay />;
      case 'clinical':
        return (
          <>
            <ClinicalRiskScores />
            <ClinicalRiskDisplay />
          </>
        );
      case 'labs_risks':
        return <LabsRisksTab />;
      default:
        return (
          <RiskOverview
            riskResult={riskResult}
            globalNoLabs={globalNoLabs}
            noLabsSystems={noLabsSystems}
            labRiskContributions={effectiveLabContrib}
            riskHistory={riskHistory}
            aggregatedRisk={aggregatedRisk}
            sex={profileSex}
            femaleThresholds={femaleThresholds}
            femaleDoseIndex={femaleLayer.doseIndex}
            onOpenWomenTab={onNavigate ? () => onNavigate('support-women') : undefined}
            mechanismCoverage={supportCalcHonesty?.mechanismCoverage}
          />
        );
    }
  };

  const CALC_SUBTABS = ['overview', 'dynamics', 'mechanisms', 'v7', 'mdss'] as const;
  const CLINICAL_SUBTABS = ['compliance', 'clinical', 'labs_risks'] as const;

  const SUBTAB_LABELS: Record<string, string> = {
    overview: '📊 Обзор',
    dynamics: '📈 Динамика',
    mechanisms: '⚙️ Механизмы',
    v7: '🧪 Индекс V7',
    mdss: '🏥 MDSS',
    compliance: '✅ Комплаенс',
    clinical: '🩺 Клиника',
    info: 'ℹ️ Инфо',
    labs_risks: '🩸 Анализы',
    reports: '📄 Отчёты',
    main: '📋 Главная',
    organs: '🧬 Органы и Матрицы',
    sensitivity: '📊 Чувствительность',
    pk: '💊 Фармакокинетика',
    key_risks: '🔑 Ключевые',
    history: '📜 История и пороги',
    analyses: '🔬 Анализы',
    tz_3d: '🧊 3D модель',
  };

  const SYSTEM_ICONS_V2: Record<string, string> = {
    cardio: '❤️',
    hepatic: '🫁',
    renal: '🫘',
    neuro: '🧠',
    endocrine: '⚖️',
    hematologic: '🩸',
    reproductive: '🧬',
    musculoskeletal: '💪',
    metabolic: '⚡',
    ghigf: '📈',
    ins_axis: '🍬',
    neuro_toxicity: '⚠️',
    blood: '🩸',
    vessels: '🩸',
    immunity: '🛡️',
    thyroid: '🦋',
    prostate: '🔴',
    skin: '🧴',
  };

  // Basic Calc — multi-page view
  const renderBasicCalc = () => {
    if (!riskResult)
      return <div style={{ textAlign: 'center', padding: 40, color: 'var(--text, #f8fafc)' }}>Загрузка...</div>;
    const effectiveLabContrib = labRiskContributions || syntheticLabContrib;
    const isSyntheticLab = !hasLabs && shouldApplyPenalty;

    // ── Main page: cards ──
    if (basicPage === 'main') {
      const cardDefs = [
        {
          key: 'dynamics',
          icon: 'chart' as NativeIconName,
          title: 'Динамика рисков',
          desc: 'График изменения рисков по неделям',
          color: '#3b82f6',
        },
        {
          key: 'mechanisms',
          icon: 'sliders' as NativeIconName,
          title: 'Системы и механизмы',
          desc: 'Риски по всем системам организма с описанием механизмов',
          color: '#a855f7',
        },
        {
          key: 'key_risks',
          icon: 'zap' as NativeIconName,
          title: 'Ключевые риски',
          desc: 'Основные факторы риска по каждой системе',
          color: '#ef4444',
        },
        {
          key: 'history',
          icon: 'clock' as NativeIconName,
          title: 'История и пороги препаратов',
          desc: 'Динамика рисков и пороговые дозы всей фармакологии',
          color: '#f97316',
        },
      ];
      return (
        <div>
          {/* Общий Риск — APK PRO: крупный, белый, тач 44px */}
          <div
            className="risk-overall"
            style={{
              ...LABS_CARD,
              marginBottom: 12,
              padding: 18,
              textAlign: 'center',
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
              borderRadius: 'var(--ath-radius, 14px)',
              boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 10 }}>
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                  color: 'var(--accent, #00e68a)',
                }}
              >
                <NativeIcon name="chart" size={17} />
              </span>
              <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>Общий риск</span>
              <span
                style={{
                  fontSize: 12,
                  padding: '5px 10px',
                  borderRadius: 999,
                  background: riskResult.overallNet > 50 ? 'rgba(239,68,68,0.14)' : 'rgba(0,230,138,0.14)',
                  border: `1px solid ${riskResult.overallNet > 50 ? 'rgba(239,68,68,0.20)' : 'rgba(0,230,138,0.20)'}`,
                  color: riskResult.overallNet > 50 ? '#f87171' : 'var(--accent, #00e68a)',
                  fontWeight: 800,
                }}
              >
                {riskResult.overallNet < 25
                  ? 'низкий'
                  : riskResult.overallNet < 50
                    ? 'умеренный'
                    : riskResult.overallNet < 75
                      ? 'высокий'
                      : 'критический'}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
              <div
                style={{
                  flex: 1,
                  minWidth: 120,
                  padding: '12px 10px',
                  borderRadius: 14,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>С поддержкой</div>
                <div
                  style={{
                    fontSize: 30,
                    fontWeight: 900,
                    color: getRiskColor(riskResult.overallNet),
                    lineHeight: 1,
                    marginTop: 4,
                  }}
                >
                  {Math.round(riskResult.overallNet)}%
                </div>
              </div>
              <div
                style={{
                  flex: 1,
                  minWidth: 120,
                  padding: '12px 10px',
                  borderRadius: 14,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Без поддержки</div>
                <div
                  style={{
                    fontSize: 30,
                    fontWeight: 900,
                    color: getRiskColor(riskResult.overallRaw),
                    lineHeight: 1,
                    marginTop: 4,
                  }}
                >
                  {Math.round(riskResult.overallRaw)}%
                </div>
              </div>
            </div>
            <div
              style={{
                height: 8,
                background: 'var(--surface-2, #181d26)',
                borderRadius: 999,
                overflow: 'hidden',
                marginBottom: 8,
              }}
            >
              <div
                style={{
                  width: `${Math.min(100, riskResult.overallNet)}%`,
                  height: '100%',
                  background: getRiskColor(riskResult.overallNet),
                  borderRadius: 999,
                  transition: 'width 0.5s',
                }}
              />
            </div>
            <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 600 }}>
              {riskResult.overallNet < 25
                ? 'Низкий риск'
                : riskResult.overallNet < 50
                  ? 'Умеренный риск'
                  : riskResult.overallNet < 75
                    ? 'Высокий риск'
                    : 'Критический риск'}
            </div>
            {/* ── Penalty toggle button ── */}
            <button
              onClick={toggleForceNoLabs}
              style={{
                marginTop: 10,
                minHeight: 48,
                padding: '10px 18px',
                borderRadius: 999,
                fontSize: 13,
                fontWeight: 800,
                cursor: 'pointer',
                background: forceNoLabs ? 'rgba(239,68,68,0.15)' : 'rgba(59,130,246,0.10)',
                border: forceNoLabs ? '1px solid rgba(239,68,68,0.45)' : '1px solid rgba(59,130,246,0.28)',
                color: forceNoLabs ? '#f87171' : '#60a5fa',
                transition: 'all 0.2s',
              }}
            >
              {forceNoLabs ? '✅ Штраф без анализов' : '🚫 БЕЗ АНАЛИЗОВ (Штраф)'}
            </button>
            {forceNoLabs && (
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--text, #f8fafc)',
                  marginTop: 8,
                  background: 'rgba(239,68,68,0.08)',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: '1px solid rgba(239,68,68,0.18)',
                }}
              >
                ⚠ Применён штраф к расчёту рисков. Введите данные анализов для точной оценки.
              </div>
            )}
          </div>

          {/* Риск по системам и Эффективность поддержки — удалены, относятся к вероятностной модели */}
          {/* Синхронизация с калькулятором — удалена, не относится к методам расчёта риска */}

          {supportCalcHonesty && supportCalcHonesty.riskStatus !== 'ok' && (
            <div
              className="card"
              style={{
                marginBottom: 12,
                padding: '10px 14px',
                borderRadius: 14,
                background: 'rgba(245,158,11,0.08)',
                border: '1px solid rgba(245,158,11,0.24)',
                borderLeft: '4px solid #f59e0b',
              }}
            >
              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700, lineHeight: 1.5 }}>
                {supportCalcHonesty.riskStatus === 'no_data'
                  ? '⚠ Риск с поддержкой НЕ рассчитан: ни один препарат курса не смоделирован — проценты занижены.'
                  : '⚠ Расчёт неполный: часть препаратов курса не смоделирована — проценты занижены.'}
              </div>
              {supportCalcHonesty.unmodeledDrugs.length > 0 && (
                <div
                  style={{ fontSize: 11, color: 'var(--text, #f8fafc)', opacity: 0.85, marginTop: 4, lineHeight: 1.4 }}
                >
                  Не учтено: {supportCalcHonesty.unmodeledDrugs.join(', ')}
                </div>
              )}
            </div>
          )}

          {/* Честность покрытия: часть поддержки учтена по механизмам, выведенным
              из каталога (q='C', k ≤ 0.12). Проценты валидны, но вклад этих
              веществ — оценка; без подписи «Kp» читается как доказанный. */}
          {supportCalcHonesty && supportCalcHonesty.derivedSupport.length > 0 && (
            <div
              className="card"
              style={{
                marginBottom: 12,
                padding: '10px 14px',
                borderRadius: 14,
                background: 'rgba(139,92,246,0.08)',
                border: '1px solid rgba(139,92,246,0.24)',
                borderLeft: '4px solid #8b5cf6',
              }}
            >
              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700, lineHeight: 1.5 }}>
                ℹ️ Оценочное покрытие: часть поддержки учтена по механизмам каталога (q=C, k≤0.12) — вклад
                правдоподобен, но не доказан.
              </div>
              <div
                style={{ fontSize: 11, color: 'var(--text, #f8fafc)', opacity: 0.85, marginTop: 4, lineHeight: 1.4 }}
              >
                Оценочно: {supportCalcHonesty.derivedSupport.join(', ')}
              </div>
            </div>
          )}

          {/* 4 nav cards — APK PRO: 56px+, белый текст */}
          <div className="risk-navcards" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {cardDefs.map((c) => (
              <button
                key={c.key}
                onClick={() => setBasicPage(c.key as any)}
                aria-label={c.title}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '14px 14px',
                  borderRadius: 'var(--ath-radius, 14px)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  width: '100%',
                  minHeight: 64,
                  background: 'var(--surface-1, #12161d)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: 'var(--text, #f8fafc)',
                  boxShadow:
                    'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                  transition: 'transform 0.18s, border-color 0.18s',
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLButtonElement).style.borderColor = c.color + '66';
                  (e.currentTarget as HTMLButtonElement).style.transform = 'translateY(-1px)';
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLButtonElement).style.borderColor = 'rgba(255,255,255,0.09)';
                  (e.currentTarget as HTMLButtonElement).style.transform = 'translateY(0)';
                }}
              >
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 14,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    background: c.color + '1c',
                    border: `1px solid ${c.color}30`,
                    color: c.color,
                  }}
                >
                  <NativeIcon name={c.icon as NativeIconName} size={22} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 800,
                      marginBottom: 3,
                      color: 'var(--text, #f8fafc)',
                      lineHeight: 1.2,
                    }}
                  >
                    {c.title}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.4 }}>{c.desc}</div>
                </div>
                <span
                  style={{
                    color: 'var(--text, #f8fafc)',
                    fontSize: 14,
                    fontWeight: 800,
                    minWidth: 36,
                    height: 36,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 999,
                    background: c.color + '20',
                    border: `1px solid ${c.color}30`,
                  }}
                >
                  →
                </span>
              </button>
            ))}
          </div>
        </div>
      );
    }

    // ── Dynamics page ──
    if (basicPage === 'dynamics') {
      if (!weeklyDynamics)
        return (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text, #f8fafc)' }}>Нет данных для динамики</div>
        );
      return (
        <WeeklyRiskChart
          dynamics={weeklyDynamics}
          selectedWeek={selectedWeek}
          onWeekSelect={setSelectedWeek}
          mode={weekMode}
          onModeChange={setWeekMode}
        />
      );
    }

    // ── Mechanisms page (vessels → Сосуды) ──
    if (basicPage === 'mechanisms') {
      return (
        <RiskDetails
          riskResult={riskResult}
          labRiskContributions={effectiveLabContrib}
          isSyntheticLab={isSyntheticLab}
        />
      );
    }

    // ── Key Risks page ──
    if (basicPage === 'key_risks') {
      const sorted = ALL_RISK_SYSTEMS.map((sys) => ({
        sys,
        label: SYSTEM_INFO[sys]?.label || SYSTEM_INFO_ALL[sys]?.label || sys,
        raw: riskResult.systemBreakdown?.[sys]?.raw ?? 0,
        net: riskResult.systemBreakdown?.[sys]?.net ?? 0,
      })).sort((a, b) => b.net - a.net);
      return (
        <div className="risk-keyrisks">
          <div
            className="card"
            style={{
              marginBottom: 10,
              padding: 14,
              borderRadius: 'var(--ath-radius, 14px)',
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div
              style={{
                fontSize: 14,
                fontWeight: 800,
                color: 'var(--text, #f8fafc)',
                marginBottom: 10,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 10,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(239,68,68,0.14)',
                  border: '1px solid rgba(239,68,68,0.24)',
                  color: '#f87171',
                }}
              >
                <NativeIcon name="zap" size={15} />
              </span>{' '}
              Ключевые риски по системам
            </div>
            {sorted
              .filter((s) => s.net > 5)
              .map((s) => (
                <div
                  key={s.sys}
                  style={{
                    marginBottom: 8,
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <div
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                      {SYSTEM_ICONS_V2[s.sys] || ''} {s.label}
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 800, color: getRiskColor(s.net) }}>
                      {Math.round(s.net)}%
                    </span>
                  </div>
                  <div
                    style={{
                      height: 8,
                      background: 'var(--surface-2, #181d26)',
                      borderRadius: 999,
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{ width: `${s.net}%`, height: '100%', background: getRiskColor(s.net), borderRadius: 999 }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 5, fontSize: 12, color: 'var(--text, #f8fafc)' }}>
                    <span>Без поддержки: {Math.round(s.raw)}%</span>
                  </div>
                </div>
              ))}
          </div>
        </div>
      );
    }

    // ── History + Drug Thresholds page ──
    if (basicPage === 'history') {
      // All pharmacology EXCEPT support supplements
      const SUPPORT_IDS = new Set([
        'telmi',
        'nebivolol',
        'nac',
        'tudca',
        'omega3',
        'magnesium',
        'berberine',
        'aspirin',
        'milk_thistle',
        'curcumin_sup',
        'alpha_lipoic',
        'coq10',
        'phosphatidylcholine',
        'ashwagandha',
        'tongkat_ali',
        'fadogia',
        'shilajit',
        'ginseng_sup',
        'saw_palmetto',
        'probiotics_sup',
        'taurine_sup',
        'vitamin_d3',
        'vitamin_k2',
        'zinc_sup',
        'boron',
        'selenium_sup',
        'vitamin_b6',
        'vitamin_b12',
        'folate',
      ]);
      const drugEntries = Object.entries(DRUG_THRESHOLDS)
        .filter(([k]) => !SUPPORT_IDS.has(k) && PHARMA_DB[k]?.name)
        .map(([k, v]) => ({
          id: k,
          name: PHARMA_DB[k]!.name,
          dosePerWeek: v.dosePerWeek,
          androgenicity: v.androgenicity,
        }));
      // Dedup by name (keep first)
      const seen = new Set<string>();
      const deduped = drugEntries
        .filter((d) => {
          if (seen.has(d.name)) return false;
          seen.add(d.name);
          return true;
        })
        .sort((a, b) => b.androgenicity - a.androgenicity);
      return (
        <div className="risk-history">
          {/* Risk History */}
          <div
            className="card"
            style={{
              marginBottom: 10,
              padding: 14,
              borderRadius: 'var(--ath-radius, 14px)',
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div
              style={{
                fontSize: 14,
                fontWeight: 800,
                color: 'var(--text, #f8fafc)',
                marginBottom: 10,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 10,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(0,230,138,0.12)',
                  border: '1px solid rgba(0,230,138,0.22)',
                  color: '#4ade80',
                }}
              >
                <NativeIcon name="clock" size={15} />
              </span>{' '}
              История рисков
            </div>
            {riskHistory.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', textAlign: 'center', padding: 14 }}>
                Нет сохранённой истории
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {riskHistory.map((h: any, i: number) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      fontSize: 12,
                    }}
                  >
                    <span style={{ color: 'var(--text, #f8fafc)', fontWeight: 700 }}>{h.date}</span>
                    <span style={{ color: getRiskColor(h.overallNet), fontWeight: 800 }}>
                      С поддержкой: {Math.round(h.overallNet)}%
                    </span>
                    <span style={{ color: getRiskColor(h.overallRaw), fontWeight: 700 }}>
                      Без: {Math.round(h.overallRaw)}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Drug Thresholds — only AAS/GH/Insulin, Russian names, no duplicates */}
          <div
            className="card"
            style={{
              marginBottom: 10,
              padding: 14,
              borderRadius: 'var(--ath-radius, 14px)',
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div
              style={{
                fontSize: 14,
                fontWeight: 800,
                color: 'var(--text, #f8fafc)',
                marginBottom: 10,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 10,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(139,92,246,0.14)',
                  border: '1px solid rgba(139,92,246,0.24)',
                  color: '#a78bfa',
                }}
              >
                <NativeIcon name="pill" size={15} />
              </span>{' '}
              {profileSex === 'female' ? '♀ Препараты и пороги (женские)' : 'Препараты и пороги (ААС, ГР, инсулины)'}
            </div>
            {profileSex === 'female' ? (
              <>
                <div
                  data-female-thresholds="badge"
                  style={{
                    marginBottom: 10,
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'rgba(244,114,182,0.06)',
                    border: '1px solid rgba(244,114,182,0.18)',
                    fontSize: 12,
                    color: 'var(--text, #f8fafc)',
                    lineHeight: 1.5,
                  }}
                >
                  ♀ Женские пороги (1/4–1/10 мужских) — без новых чисел, единый источник <b>FEMALE_AAS_PROFILES</b>.
                  <div data-female-dose-index style={{ marginTop: 6, fontWeight: 800 }}>
                    Дозо-индекс вирилизации: {femaleLayer.doseIndex}/100
                    {femaleLayer.hasData ? ' — по текущему стеку (доза×AI, без длительности)' : ' — стек не задан'}
                  </div>
                  <button
                    type="button"
                    data-female-aas-link
                    onClick={() => onNavigate?.('support-women')}
                    style={{
                      marginTop: 8,
                      width: '100%',
                      minHeight: 48,
                      padding: '10px 12px',
                      borderRadius: 12,
                      cursor: 'pointer',
                      background: 'rgba(244,114,182,0.10)',
                      border: '1px solid rgba(244,114,182,0.30)',
                      color: '#f9a8d4',
                      fontSize: 12,
                      fontWeight: 800,
                    }}
                  >
                    ♀ Открыть «Женщины и ААС» → Дозы / Лабы →
                  </button>
                </div>
                <div style={{ display: 'grid', gap: 8 }}>
                  {femaleThresholds.map((r) => {
                    const anColor =
                      r.androgenIndex < 0.3
                        ? '#22c55e'
                        : r.androgenIndex < 0.7
                          ? '#eab308'
                          : r.androgenIndex < 1.2
                            ? '#f97316'
                            : '#ef4444';
                    const levelChip =
                      r.level === 'contraindicated'
                        ? { text: '⛔ нельзя', color: '#ef4444' }
                        : r.level === 'red'
                          ? { text: '↑ выше красного', color: '#ef4444' }
                          : r.level === 'yellow'
                            ? { text: '≈ верхняя граница', color: '#eab308' }
                            : r.level === 'ok'
                              ? { text: '✓ в женском коридоре', color: '#22c55e' }
                              : null;
                    return (
                      <div
                        key={r.key}
                        data-female-threshold={r.key}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          padding: '10px 12px',
                          borderRadius: 12,
                          background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                            {r.contraindicated ? '⛔ ' : ''}
                            {r.name}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
                            {r.contraindicated
                              ? 'абсолютное противопоказание (любая доза)'
                              : `жёлтый ${r.yellow} → красный ${r.red} мг/нед`}
                            {r.doseMgWeek > 0 ? ` · ваш стек ${Math.round(r.doseMgWeek)} мг/нед` : ''}
                          </div>
                          {levelChip && (
                            <div style={{ fontSize: 11, color: levelChip.color, fontWeight: 800, marginTop: 3 }}>
                              {levelChip.text}
                            </div>
                          )}
                        </div>
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>Андрог.</div>
                          <div style={{ fontSize: 16, fontWeight: 800, color: anColor }}>
                            {r.androgenIndex.toFixed(1)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {deduped.map((d) => {
                  const anColor =
                    d.androgenicity < 0.3
                      ? '#22c55e'
                      : d.androgenicity < 0.7
                        ? '#eab308'
                        : d.androgenicity < 1.2
                          ? '#f97316'
                          : '#ef4444';
                  return (
                    <div
                      key={d.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                        padding: '10px 12px',
                        borderRadius: 12,
                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>{d.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
                          {d.dosePerWeek}/нед
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>Андрог.</div>
                        <div style={{ fontSize: 16, fontWeight: 800, color: anColor }}>
                          {d.androgenicity.toFixed(1)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      );
    }

    return null;
  };

  // Monte Carlo multi-page view
  const renderMonteCarlo = () => {
    if (!v7Result)
      return <div style={{ textAlign: 'center', padding: 40, color: 'var(--text, #f8fafc)' }}>Загрузка V7...</div>;

    // Main page: MC toggle + 4 nav cards
    if (mcPage === 'main') {
      const mcCards = [
        {
          key: 'organs',
          icon: 'layers' as NativeIconName,
          title: 'Органы и матрица',
          desc: 'Состояние органов, матрица механизмов и временной срез — условные единицы модели (эвристика)',
          color: '#8b5cf6',
        },
        {
          key: 'dynamics',
          icon: 'chart' as NativeIconName,
          title: 'Динамика',
          desc: 'Временной ряд индекса по дням на 12 недель (эвристика)',
          color: '#3b82f6',
        },
        {
          key: 'sensitivity',
          icon: 'target' as NativeIconName,
          title: 'Чувствительность',
          desc: 'Чувствительность индекса к параметрам образа жизни (эвристика)',
          color: '#f97316',
        },
        {
          key: 'pk',
          icon: 'pill' as NativeIconName,
          title: 'Фармакокинетика',
          desc: 'PK/PD симуляция концентрации препаратов',
          color: '#22c55e',
        },
      ];
      return (
        <div className="risk-mc">
          <ClinicalRiskScores />
          {/* MC Toggle card */}
          <div
            className="card risk-overall"
            style={{
              marginBottom: 10,
              padding: 16,
              textAlign: 'center',
              borderRadius: 'var(--ath-radius, 14px)',
              background: 'rgba(139,92,246,0.08)',
              border: '1px solid rgba(139,92,246,0.28)',
              boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
              🧪 Индекс V7 (исследовательская эвристика)
            </div>
            <div
              style={{
                fontSize: 11,
                color: 'var(--text-dim, rgba(248,250,252,0.68))',
                marginBottom: 10,
                lineHeight: 1.5,
              }}
            >
              {V7_MODEL_DISCLAIMER}
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: 10,
                marginBottom: 10,
              }}
            >
              <div
                style={{
                  padding: '12px 8px',
                  borderRadius: 14,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Сырой индекс</div>
                <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                  {Math.round(v7Result.globalRiskRaw)} <span style={{ fontSize: 12, fontWeight: 600 }}>усл. ед.</span>
                </div>
              </div>
              <div
                style={{
                  padding: '12px 8px',
                  borderRadius: 14,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>Индекс с поддержкой</div>
                <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                  {Math.round(v7Result.globalRiskNet)} <span style={{ fontSize: 12, fontWeight: 600 }}>усл. ед.</span>
                </div>
              </div>
            </div>
            <button
              onClick={toggleMC}
              style={{
                minHeight: 48,
                padding: '12px 24px',
                borderRadius: 999,
                fontSize: 14,
                fontWeight: 800,
                cursor: 'pointer',
                background: mcEnabled ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                border: mcEnabled ? '1px solid #8b5cf6' : '1px solid rgba(255,255,255,0.12)',
                color: 'var(--text, #f8fafc)',
                boxShadow: mcEnabled ? 'none' : 'none',
                transition: 'all 0.3s',
              }}
            >
              {mcEnabled ? '✅ Монте-Карло: вкл (разброс индекса)' : '▶ Монте-Карло (разброс индекса)'}
            </button>
          </div>

          <V7UnmodeledBanner drugs={v7Unmodeled} style={{ marginBottom: 10 }} />

          {/* 4 nav cards */}
          <div className="risk-navcards" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {mcCards.map((c) => (
              <button
                key={c.key}
                onClick={() => setMcPage(c.key as any)}
                aria-label={c.title}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '14px 14px',
                  borderRadius: 'var(--ath-radius, 14px)',
                  minHeight: 64,
                  cursor: 'pointer',
                  textAlign: 'left',
                  width: '100%',
                  background: 'var(--surface-1, #12161d)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: 'var(--text, #f8fafc)',
                  boxShadow:
                    'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                }}
              >
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 14,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    background: c.color + '1c',
                    border: `1px solid ${c.color}30`,
                    color: c.color,
                  }}
                >
                  <NativeIcon name={c.icon as NativeIconName} size={22} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 3, color: 'var(--text, #f8fafc)' }}>
                    {c.title}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.4 }}>{c.desc}</div>
                </div>
                <span
                  style={{
                    color: 'var(--text, #f8fafc)',
                    fontSize: 14,
                    fontWeight: 800,
                    minWidth: 36,
                    height: 36,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 999,
                    background: c.color + '20',
                    border: `1px solid ${c.color}30`,
                  }}
                >
                  →
                </span>
              </button>
            ))}
          </div>
        </div>
      );
    }

    // Sub-pages: render V7RiskDisplay with forcedTab for specific content
    const tabForPage: Record<string, string> = {
      organs: 'organs',
      dynamics: 'dynamics',
      sensitivity: 'sensitivity',
      pk: 'pk',
    };
    return (
      <V7RiskDisplay
        result={v7Result}
        organWeek={organWeek}
        onWeekChange={setOrganWeek}
        mcEnabled={mcEnabled}
        onToggleMC={toggleMC}
        forcedTab={tabForPage[mcPage] || ''}
      />
    );
  };

  const mainTabLabel =
    mainTab === 'calculations'
      ? 'Другие методы расчета'
      : mainTab === 'clinical'
        ? 'Клиника (уст.)'
        : mainTab === 'info'
          ? 'Общая информация'
          : mainTab === 'tz_spec'
            ? 'Механизм-ориентированная модель'
            : '';

  return (
    <div
      className="screen risk ath-scope"
      style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'auto', padding: 0 }}
    >
      {/* ─── HERO PAGE — на весь экран, без стекла, как в БАД/Статьи/Профиль ─── */}
      {mainTab === 'hero' && (
        <div
          className="risk-hero"
          style={{
            position: 'fixed',
            inset: 0,
            width: '100%',
            height: '100dvh',
            minHeight: '100dvh',
            zIndex: 100,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            background: 'var(--surface-canvas, #07070a)',
          }}
        >
          <HeroImg
            webp="/risk-hero.webp?v=20250827h"
            src="/risk-hero.png?v=20250827h"
            alt=""
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
            className="hero-fullscreen-img"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: 'center center',
              background: '#07070a',
              filter: 'brightness(1.06) saturate(1.04)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'linear-gradient(transparent 78%, rgba(0,0,0,0.06) 88%, rgba(0,0,0,0.18) 100%)',
            }}
          />
          <div
            style={{
              position: 'relative',
              zIndex: 2,
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end',
              padding: '12px 12px calc(102px + env(safe-area-inset-bottom,0px))',
              gap: 10,
              overflowY: 'auto',
            }}
          >
            <div>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 8px',
                  borderRadius: 'var(--ath-radius, 14px)',
                  background: 'rgba(239,68,68,0.14)',
                  border: '1px solid rgba(239,68,68,0.22)',
                  color: '#ef4444',
                  fontSize: 9,
                  fontWeight: 800,
                  letterSpacing: '0.4px',
                }}
              >
                <span
                  style={{
                    width: 5,
                    height: 5,
                    borderRadius: 5,
                    background: '#ef4444',
                    boxShadow: 'none',
                    display: 'inline-block',
                  }}
                />{' '}
                РИСКИ
              </div>
              <h1
                className="risk-hero-title"
                style={{
                  fontSize: 22,
                  fontWeight: 900,
                  color: 'var(--text, #f8fafc)',
                  margin: '8px 0 4px',
                  textShadow: '0 2px 12px rgba(0,0,0,0.9)',
                  letterSpacing: '-0.6px',
                  lineHeight: 1,
                }}
              >
                Оценка рисков
              </h1>
              <p
                className="risk-hero-sub"
                style={{
                  fontSize: 11,
                  color: 'var(--text, #f8fafc)',
                  margin: 0,
                  lineHeight: 1.4,
                  textShadow: '0 1px 6px rgba(0,0,0,0.8)',
                  maxWidth: 480,
                }}
              >
                Механизм-ориентированная модель ТЗ, вероятностные методы, клиника и справочник — всё в одном хабе
              </p>
              {isNativeApp() && (
                <RiskHeroStats
                  net={riskResult ? riskResult.overallNet : null}
                  raw={riskResult ? riskResult.overallRaw : null}
                />
              )}
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
                <span
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    padding: '3px 7px',
                    borderRadius: 'var(--ath-radius, 14px)',
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    color: 'var(--text, #f8fafc)',
                  }}
                >
                  6 систем
                </span>
                <span
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    padding: '3px 7px',
                    borderRadius: 'var(--ath-radius, 14px)',
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    color: 'var(--text, #f8fafc)',
                  }}
                >
                  28 механизмов
                </span>
                <span
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    padding: '3px 7px',
                    borderRadius: 'var(--ath-radius, 14px)',
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid rgba(239,68,68,0.16)',
                    color: '#ef4444',
                  }}
                >
                  ТЗ-модель
                </span>
              </div>
            </div>
            <div
              className="risk-hero-cards native-fade-up"
              style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              {[
                {
                  id: 'tz_spec',
                  icon: 'layers' as NativeIconName,
                  title: 'Механизм-ориентированная',
                  desc: '6 систем · 28 механизмов · полуколичественная шкала · верификация анализами.',
                  color: '#8b5cf6',
                },
                {
                  id: 'calculations',
                  icon: 'cpu' as NativeIconName,
                  title: 'Другие методы расчёта',
                  desc: 'Клинические шкалы, вероятностная модель, индекс V7 (эвристика), MDSS — в одном месте.',
                  color: '#22c55e',
                },
                {
                  id: 'info',
                  icon: 'message' as NativeIconName,
                  title: 'Общая информация',
                  desc: 'Формулы, механизмы, пороги препаратов и справочные данные.',
                  color: '#a855f7',
                },
              ].map((card, ci) => (
                <div
                  key={card.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (card.id === 'calculations') resetCalcNav();
                    setMainTab(card.id as any);
                    setSubTab(card.id === 'info' ? 'info' : card.id === 'tz_spec' ? 'overview' : 'overview');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      (e.currentTarget as HTMLDivElement).click();
                    }
                  }}
                  onMouseEnter={(e) => {
                    (e.currentTarget as HTMLDivElement).style.borderColor = `${card.color}55`;
                  }}
                  onMouseLeave={(e) => {
                    (e.currentTarget as HTMLDivElement).style.borderColor =
                      'var(--border-subtle, rgba(255,255,255,0.08))';
                  }}
                  className="risk-hero-card native-fade-up"
                  data-id={card.id}
                  style={{
                    animationDelay: `${ci * 55}ms`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '12px 14px',
                    minHeight: 64,
                    borderRadius: 'var(--ath-radius, 14px)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    width: '100%',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    boxShadow:
                      'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                    background: 'var(--surface-1, #12161d)',
                    transition: 'border-color 0.15s ease, background-color 0.15s ease',
                  }}
                >
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      background: `${card.color}22`,
                      border: `1px solid ${card.color}28`,
                      color: card.color,
                      position: 'relative',
                    }}
                  >
                    <NativeIcon name={card.icon} size={19} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 800,
                        marginBottom: 2,
                        color: 'var(--text, #f8fafc)',
                        letterSpacing: '-0.2px',
                        lineHeight: 1.2,
                      }}
                    >
                      {card.title}
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.3 }}>
                      {card.desc}
                    </div>
                  </div>
                  <span
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: `${card.color}14`,
                      border: `1px solid ${card.color}2e`,
                      color: card.color,
                      fontSize: 13,
                      flexShrink: 0,
                      fontWeight: 700,
                    }}
                  >
                    →
                  </span>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', textAlign: 'center', lineHeight: 1.3 }}>
              Нажми на раздел — откроются инструменты и данные
            </div>
          </div>
        </div>
      )}

      {/* ─── TOP NAV BAR — APK PRO: 56px, тач 44px, белый текст ─── */}
      {mainTab !== 'hero' && (
        <div
          className="risk-topnav"
          style={{
            position: 'static',
            top: 0,
            zIndex: 20,
            background: 'var(--surface-1, #12161d)',
            borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px 12px',
            flexShrink: 0,
            minHeight: 56,
          }}
        >
          <button
            onClick={() => {
              resetCalcNav();
              setMainTab('hero');
            }}
            aria-label="Назад к обзору рисков"
            style={{
              minHeight: 48,
              padding: '10px 14px',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 800,
              color: 'var(--text, #f8fafc)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-2, #181d26)',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            ← Обзор
          </button>
          <div
            style={{ width: 1, height: 24, background: 'var(--border-subtle, rgba(255,255,255,0.08))', flexShrink: 0 }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
            <span
              style={{
                width: 40,
                height: 40,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                background: mainTab === 'tz_spec' ? 'rgba(139,92,246,0.16)' : 'rgba(34,197,94,0.16)',
                border: `1px solid ${mainTab === 'tz_spec' ? 'rgba(139,92,246,0.28)' : 'rgba(34,197,94,0.28)'}`,
                color: mainTab === 'tz_spec' ? '#a78bfa' : mainTab === 'info' ? '#c4b5fd' : '#4ade80',
              }}
            >
              {mainTab === 'tz_spec' ? (
                <NativeIcon name="layers" size={18} />
              ) : mainTab === 'info' ? (
                <NativeIcon name="message" size={18} />
              ) : (
                <NativeIcon name="cpu" size={18} />
              )}
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', lineHeight: 1.15 }}>
                {mainTab === 'tz_spec'
                  ? 'Механизм-модель'
                  : mainTab === 'info'
                    ? 'Информация'
                    : mainTab === 'calculations'
                      ? 'Другие методы'
                      : 'Риски'}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--text-dim, rgba(248,250,252,0.68))',
                  lineHeight: 1.2,
                  marginTop: 2,
                }}
              >
                {riskResult
                  ? `NET ${Math.round(riskResult.overallNet)}% · RAW ${Math.round(riskResult.overallRaw)}%`
                  : 'нет данных'}
              </div>
            </div>
            {riskResult && (
              <span
                className="risk-topnav-badge"
                style={{
                  flexShrink: 0,
                  fontSize: 13,
                  fontWeight: 900,
                  padding: '8px 12px',
                  borderRadius: 999,
                  background: `${getRiskColor(riskResult.overallNet)}1a`,
                  border: `1px solid ${getRiskColor(riskResult.overallNet)}44`,
                  color: getRiskColor(riskResult.overallNet),
                }}
              >
                {Math.round(riskResult.overallNet)}%
              </span>
            )}
          </div>
        </div>
      )}

      {/* ─── SCROLLABLE CONTENT — увеличен отступ чтобы дашборд не перекрывал ─── */}
      {mainTab !== 'hero' && (
        <div
          className="risk-body"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            padding: '0 0 calc(20px + 72px + env(safe-area-inset-bottom,0px))',
          }}
        >
          <div style={{ padding: '0 12px' }}>
            {/* ───── COMPLEX CALCULATIONS SUB-HERO ───── */}
            {mainTab === 'calculations' && calcPage === 'hero' && (
              <div
                className="risk-calc-hero"
                style={{
                  padding: 14,
                  borderRadius: 'var(--ath-radius, 14px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: 'var(--surface-1, #12161d)',
                }}
              >
                <div style={{ position: 'relative' }}>
                  <div
                    style={{
                      fontSize: 15,
                      fontWeight: 800,
                      color: 'var(--text, #f8fafc)',
                      marginBottom: 2,
                      textAlign: 'center',
                    }}
                  >
                    Другие методы расчёта
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--text-dim, rgba(248,250,252,0.68))',
                      marginBottom: 10,
                      textAlign: 'center',
                      lineHeight: 1.4,
                    }}
                  >
                    Клинические шкалы · Вероятностная · Индекс V7 (эвристика) · MDSS · Клиника
                  </div>
                  {/* Summary card */}
                  <div
                    className="risk-overall"
                    style={{
                      marginTop: 6,
                      padding: 16,
                      borderRadius: 'var(--ath-radius, 14px)',
                      background: 'var(--surface-1, #12161d)',
                      border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                      boxShadow:
                        'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 14,
                        fontWeight: 800,
                        color: 'var(--text, #f8fafc)',
                        marginBottom: 10,
                        textAlign: 'center',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                      }}
                    >
                      <span
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                          border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                          color: 'var(--accent, #00e68a)',
                        }}
                      >
                        <NativeIcon name="chart" size={15} />
                      </span>{' '}
                      Средний риск курса
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {[
                        {
                          label: 'Вероятностная',
                          icon: 'file' as NativeIconName,
                          net: Math.round(riskResult?.overallNet ?? 0),
                          raw: Math.round(riskResult?.overallRaw ?? 0),
                          color: '#22c55e',
                          heuristic: false,
                        },
                        {
                          label: 'Индекс V7 (усл. ед.)',
                          icon: 'cpu' as NativeIconName,
                          net: v7Result ? Math.round(v7Result.globalRiskNet) : null,
                          raw: v7Result ? Math.round(v7Result.globalRiskRaw) : null,
                          color: '#94a3b8',
                          heuristic: true,
                        },
                        {
                          label: 'MDSS',
                          icon: 'heart' as NativeIconName,
                          net: mdssResult ? Math.round(mdssResult.overallMaxRisk) : null,
                          raw: null,
                          color: '#f97316',
                          heuristic: false,
                        },
                      ].map((item, i) => (
                        <div
                          key={i}
                          style={{
                            flex: '1 1 30%',
                            minWidth: 140,
                            textAlign: 'center',
                            padding: '12px 8px',
                            borderRadius: 14,
                            background: item.color + '12',
                            border: `1px solid ${item.color}30`,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 12,
                              color: 'var(--text, #f8fafc)',
                              fontWeight: 800,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 5,
                            }}
                          >
                            <NativeIcon name={item.icon} size={12} /> {item.label}
                          </div>
                          <div
                            style={{
                              fontSize: item.heuristic ? 18 : 24,
                              fontWeight: 900,
                              color: item.heuristic
                                ? 'var(--text, #f8fafc)'
                                : item.net != null
                                  ? getRiskColor(item.net)
                                  : 'var(--text, #f8fafc)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 4,
                              marginTop: 4,
                              flexWrap: 'wrap',
                            }}
                          >
                            <span>{item.net != null ? `${item.net}${item.heuristic ? ' усл. ед.' : '%'}` : '—'}</span>
                            <span style={{ fontSize: 14, color: 'var(--text, #f8fafc)', fontWeight: 400 }}>/</span>
                            <span
                              style={{
                                fontSize: item.heuristic ? 14 : 18,
                                color: item.heuristic
                                  ? 'var(--text, #f8fafc)'
                                  : item.raw != null
                                    ? getRiskColor(item.raw)
                                    : 'var(--text, #f8fafc)',
                              }}
                            >
                              {item.raw != null ? `${item.raw}${item.heuristic ? ' усл. ед.' : '%'}` : '—'}
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 2 }}>
                            {item.heuristic ? 'с поддержкой / сырой · эвристика' : 'с поддержкой / без'}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <V7UnmodeledBanner drugs={v7Unmodeled} style={{ marginTop: 10 }} />

                  <div
                    className="risk-navcards"
                    style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}
                  >
                    {[
                      {
                        id: 'basic',
                        icon: 'file' as NativeIconName,
                        title: 'Вероятностная модель',
                        desc: 'Мультипликативная вероятностная модель риска. Обзор, динамика, механизмы.',
                        color: '#22c55e',
                        subs: 'Обзор • Динамика • Механизмы',
                      },
                      {
                        id: 'montecarlo',
                        icon: 'cpu' as NativeIconName,
                        title: 'Клиническая оценка и индекс V7',
                        desc: 'Доказательные клинические шкалы + исследовательский индекс V7 (эвристика, не вероятность).',
                        color: '#8b5cf6',
                        subs: 'Клинические шкалы • 5 подвкладок модели',
                      },
                      {
                        id: 'mdss',
                        icon: 'heart' as NativeIconName,
                        title: 'MDSS',
                        desc: 'Medical Decision Support System — Hill+MC+Sigmoid модель прогнозирования.',
                        color: '#f97316',
                        subs: '',
                      },
                      {
                        id: 'clinical',
                        icon: 'cross' as NativeIconName,
                        title: 'Клиника',
                        desc: 'Комплаенс, клинические риски и анализы.',
                        color: '#3b82f6',
                        subs: 'Комплаенс • Патологии • Анализы',
                      },
                    ].map((card) => (
                      <button
                        key={card.id}
                        onClick={() => {
                          setCalcPage(card.id as any);
                          if (card.id === 'basic') {
                            setBasicPage('main');
                            setSubTab('overview');
                          } else if (card.id === 'montecarlo') {
                            setMcPage('main');
                            setSubTab('v7');
                          } else if (card.id === 'clinical') {
                            setSubTab('clinical');
                          } else setSubTab('mdss');
                        }}
                        aria-label={card.title}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          padding: '14px 14px',
                          borderRadius: 'var(--ath-radius, 14px)',
                          cursor: 'pointer',
                          textAlign: 'left',
                          width: '100%',
                          minHeight: 64,
                          background: 'var(--surface-1, #12161d)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          color: 'var(--text, #f8fafc)',
                          transition: 'all 0.2s',
                          boxShadow:
                            'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                        }}
                      >
                        <div
                          style={{
                            width: 48,
                            height: 48,
                            borderRadius: 14,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            background: card.color + '1c',
                            border: `1px solid ${card.color}30`,
                            color: card.color,
                          }}
                        >
                          <NativeIcon name={card.icon as NativeIconName} size={22} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{ fontSize: 14, fontWeight: 800, marginBottom: 3, color: 'var(--text, #f8fafc)' }}
                          >
                            {card.title}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.4 }}>
                            {card.desc}
                          </div>
                          {card.subs && (
                            <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 3 }}>{card.subs}</div>
                          )}
                        </div>
                        <span
                          style={{
                            color: 'var(--text, #f8fafc)',
                            fontSize: 14,
                            fontWeight: 800,
                            minWidth: 36,
                            height: 36,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: 999,
                            background: card.color + '20',
                            border: `1px solid ${card.color}30`,
                          }}
                        >
                          →
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ───── REGULAR SUB-TAB NAVIGATION ───── */}
            {(mainTab !== 'calculations' || calcPage !== 'hero') && (
              <>
                {/* Sub-tab pills + back button for calculations — APK PRO: липкая лента, тач 44px */}
                <div
                  className="risk-subtabs"
                  style={{
                    display: 'flex',
                    gap: 8,
                    overflowX: 'auto',
                    overflowY: 'hidden',
                    padding: '10px 12px',
                    margin: '0 -12px',
                    scrollbarWidth: 'none',
                    alignItems: 'center',
                    borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    flexWrap: 'nowrap' as const,
                    position: 'static',
                    background: 'var(--surface-1, #12161d)',
                  }}
                >
                  {mainTab === 'calculations' && (
                    <button
                      onClick={() => {
                        if (basicPage !== 'main') {
                          setBasicPage('main');
                          return;
                        }
                        if (mcPage !== 'main') {
                          setMcPage('main');
                          return;
                        }
                        if (calcPage === 'clinical') {
                          setCalcPage('hero');
                          setSubTab('overview');
                          return;
                        }
                        setCalcPage('hero');
                        setSubTab('overview');
                      }}
                      aria-label="Назад"
                      style={{
                        minHeight: 48,
                        padding: '10px 16px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        fontSize: 13,
                        cursor: 'pointer',
                        flexShrink: 0,
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        color: 'var(--text, #f8fafc)',
                        fontWeight: 800,
                      }}
                    >
                      ← Назад
                    </button>
                  )}
                  {(mainTab === 'calculations'
                    ? calcPage === 'basic'
                      ? basicPage === 'main'
                        ? (['main'] as const)
                        : ([basicPage] as const)
                      : calcPage === 'montecarlo'
                        ? mcPage === 'main'
                          ? (['main'] as const)
                          : ([mcPage] as const)
                        : calcPage === 'clinical'
                          ? (CLINICAL_SUBTABS as readonly string[])
                          : calcPage === 'mdss'
                            ? (['mdss'] as const)
                            : (['overview'] as const)
                    : mainTab === 'tz_spec'
                      ? (['overview', 'tz_3d', 'analyses'] as const)
                      : mainTab === 'clinical'
                        ? (CLINICAL_SUBTABS as readonly string[])
                        : (['info', 'reports'] as readonly string[])
                  ).map((t) => (
                    <button
                      key={t}
                      onClick={() => {
                        if (mainTab === 'calculations') {
                          if (calcPage === 'basic') setBasicPage(t as any);
                          else if (calcPage === 'montecarlo') setMcPage(t as any);
                          else setSubTab(t as any);
                        } else {
                          setSubTab(t as any);
                        }
                      }}
                      className="risk-subtab"
                      data-active={subTab === t || basicPage === t || mcPage === t}
                      style={{
                        minHeight: 48,
                        padding: '10px 16px',
                        fontSize: 13,
                        fontWeight: 800,
                        whiteSpace: 'nowrap',
                        cursor: 'pointer',
                        flexShrink: 0,
                        transition: 'background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease',
                        background:
                          subTab === t || basicPage === t || mcPage === t
                            ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                            : 'var(--surface-2, #181d26)',
                        border:
                          subTab === t || basicPage === t || mcPage === t
                            ? '1px solid transparent'
                            : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        boxShadow: 'none',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        marginBottom: 0,
                        color:
                          subTab === t || basicPage === t || mcPage === t
                            ? 'var(--accent-contrast, #06281c)'
                            : 'var(--text-dim, rgba(248,250,252,0.68))',
                      }}
                    >
                      {SUBTAB_LABELS[t] || t}
                    </button>
                  ))}
                </div>
                {/* ⚠️ Дисклеймер — вверху «Другие методы расчёта» и «Механизм-ориентированной модели» */}
                {(mainTab === 'calculations' || mainTab === 'tz_spec') && <RiskDisclaimer />}
                {/* BASIC CALC — multi-page */}
                {mainTab === 'calculations' && calcPage === 'basic' && riskResult && renderBasicCalc()}
                {/* MONTE CARLO — multi-page */}
                {mainTab === 'calculations' && calcPage === 'montecarlo' && renderMonteCarlo()}
                {/* Hysteresis — PK/PD simulation visible in Monte Carlo */}
                {mainTab === 'calculations' && calcPage === 'montecarlo' && (mcPage === 'main' || mcPage === 'pk') && (
                  <HysteresisChart />
                )}
                {/* Predictive Analytics — ARIMA + Holt-Winters */}
                {mainTab === 'calculations' && calcPage === 'montecarlo' && mcPage === 'main' && (
                  <PredictiveAnalytics />
                )}
                {/* CLINICAL — внутри Другие методы расчета */}
                {mainTab === 'calculations' && calcPage === 'clinical' && renderContent()}
                {/* TZ SPEC METHOD — новая вкладка */}
                {mainTab === 'tz_spec' && <RiskSpecMethod subTab={subTab} />}
                {/* All other content */}
                {!(
                  (mainTab === 'calculations' &&
                    (calcPage === 'basic' || calcPage === 'montecarlo' || calcPage === 'clinical')) ||
                  mainTab === 'tz_spec'
                ) && renderContent()}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ── MDSS Risk Display Component ──
export const MDSSRiskDisplay: React.FC = () => {
  const linked = useDataLink();
  const courseWeeks = Math.max(4, courseDurationWeeks(linked.course || []));
  const [tWeeks, setTWeeks] = useState(courseWeeks);
  // Курс/профиль подгружаются из IndexedDB позже маунта: подтягиваем значения
  // только пока пользователь не трогал поля (иначе затёрли бы ручной ввод).
  const [tWeeksTouched, setTWeeksTouched] = useState(false);
  useEffect(() => {
    if (!tWeeksTouched) setTWeeks(courseWeeks);
  }, [courseWeeks]);
  const [genetics, setGenetics] = useState<string[]>([]);
  const [mdssResult, setMdssResult] = useState<MDSSOutput | null>(null);
  const [mdssNoData, setMdssNoData] = useState(false);
  const [autoRun, setAutoRun] = useState(false);

  // Auto-fill genetics from profile (dep, а не []: профиль тоже приезжает позже)
  useEffect(() => {
    const g = readProfileGenetics(linked.profile?.settings);
    const genMap = Object.keys(g).filter((k) => !!g[k]);
    if (genMap.length > 0) setGenetics(genMap);
  }, [linked.profile]);

  // Compute weeksSinceLab from linked dates — memo + округление до часа:
  // сырой float от Date.now() менялся каждый рендер и вместе с setMdssResult
  // в эффекте ниже давал бесконечный цикл при включённом авто-режиме.
  const weeksSinceLab = useMemo(() => {
    const labs = linked.labs || [];
    if (!labs.length) return 52;
    const dates = labs
      .map((l) => l.date)
      .filter(Boolean)
      .sort()
      .reverse();
    if (!dates[0]) return 52;
    const ms = Date.now() - new Date(dates[0]).getTime();
    return Math.round(Math.max(0, ms / (7 * 24 * 3600 * 1000)) * 24) / 24;
  }, [linked.labs]);

  // Auto-run: labs в зависимостях — иначе правка анализов при включённом
  // авто-режиме молча оставляла старый расчёт (linked.labs из стора стабилен
  // по ссылке, лишних пересчётов нет).
  useEffect(() => {
    if (!autoRun) return;
    handleRun();
  }, [autoRun, tWeeks, genetics, weeksSinceLab, linked.labs]);

  const handleRun = () => {
    const labs = linked.labs || [];
    const markers: BiomarkerInput[] = buildMdssMarkers(labs);
    // Без распознанных анализов MDSS не запускаем: раньше подставлялись
    // 7 «консервативных» значений, и пользователь получал риск по выдумке.
    if (markers.length === 0) {
      setMdssResult(null);
      setMdssNoData(true);
      return;
    }
    setMdssNoData(false);
    // NOTE: минимум 1 неделя — очищенное поле даёт 0, движок ждёт tWeeks >= 1.
    setMdssResult(runMDSS({ tWeeks: Math.max(1, tWeeks), weeksSinceLab, genetics, markers }));
  };

  const ZONE_COLORS: Record<number, string> = { 0: '#22c55e', 1: '#eab308', 2: '#f97316', 3: '#ef4444' };

  return (
    <div className="risk-mdss">
      <div
        className="card"
        style={{
          marginBottom: 12,
          padding: 16,
          borderRadius: 'var(--ath-radius, 14px)',
          background: 'var(--surface-1, #12161d)',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
        }}
      >
        <h3 style={{ margin: '0 0 6px 0', fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
          🧬 MDSS — Medical Decision Support System
        </h3>
        <p style={{ fontSize: 12, color: 'var(--text, #f8fafc)', margin: '0 0 4px 0', lineHeight: 1.5 }}>
          Hill → Monte Carlo (10K) → Logistic Sigmoid. Прогноз необратимого отказа органов.
        </p>
        <p style={{ fontSize: 12, color: 'var(--text, #f8fafc)', margin: 0 }}>
          ⚡ Работает в браузере (TypeScript). Python-сервер не требуется.
        </p>
      </div>

      {!autoRun ? (
        <div
          className="card"
          style={{
            marginBottom: 12,
            padding: 16,
            textAlign: 'center',
            borderRadius: 'var(--ath-radius, 14px)',
            background: 'var(--surface-1, #12161d)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <p style={{ fontSize: 13, color: 'var(--text, #f8fafc)', marginBottom: 12, lineHeight: 1.5 }}>
            Нажмите кнопку для запуска анализа. Нужны распознанные анализы — без них расчёт не выполняется.
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            {/* Авто-режим включает эффект по autoRun: setTimeout захватил бы handleRun
                первого рендера со старыми tWeeks и затёр свежий расчёт. */}
            <button
              onClick={() => setAutoRun(true)}
              style={{
                minHeight: 48,
                padding: '12px 24px',
                borderRadius: 999,
                border: 'none',
                cursor: 'pointer',
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                color: 'var(--text, #f8fafc)',
                fontWeight: 800,
                fontSize: 14,
                boxShadow: 'none',
              }}
            >
              ▶ Запустить анализ
            </button>
            <button
              onClick={() => {
                setAutoRun(false);
                handleRun();
              }}
              style={{
                minHeight: 48,
                padding: '12px 24px',
                borderRadius: 999,
                border: '1px solid rgba(139,92,246,0.45)',
                cursor: 'pointer',
                background: 'rgba(139,92,246,0.10)',
                color: 'var(--text, #f8fafc)',
                fontWeight: 800,
                fontSize: 14,
              }}
            >
              Запустить один раз
            </button>
          </div>
        </div>
      ) : (
        <div
          className="card"
          style={{
            marginBottom: 12,
            padding: 14,
            borderRadius: 'var(--ath-radius, 14px)',
            background: 'var(--surface-1, #12161d)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>Недель экспозиции</label>
              <input
                type="number"
                min={0}
                max={100}
                value={tWeeks}
                onChange={(e) => {
                  setTWeeksTouched(true);
                  setTWeeks(parseFloat(e.target.value) || 0);
                }}
                style={{
                  width: '100%',
                  minHeight: 48,
                  marginTop: 4,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: 'var(--text, #f8fafc)',
                  fontSize: 16,
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                Генетика (через запятую)
              </label>
              <input
                type="text"
                value={genetics.join(', ')}
                onChange={(e) =>
                  setGenetics(
                    e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  )
                }
                placeholder="APOL1_mutation, COMT_slow..."
                style={{
                  width: '100%',
                  minHeight: 48,
                  marginTop: 4,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: 'var(--text, #f8fafc)',
                  fontSize: 16,
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button
              onClick={handleRun}
              style={{
                flex: 1,
                minHeight: 48,
                padding: '10px 16px',
                borderRadius: 999,
                border: '1px solid rgba(139,92,246,0.40)',
                cursor: 'pointer',
                background: 'rgba(139,92,246,0.14)',
                color: 'var(--text, #f8fafc)',
                fontWeight: 800,
                fontSize: 13,
              }}
            >
              🔄 Пересчитать
            </button>
            <button
              onClick={() => setAutoRun(false)}
              style={{
                minHeight: 48,
                padding: '10px 18px',
                borderRadius: 999,
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                cursor: 'pointer',
                background: 'var(--surface-2, #181d26)',
                color: 'var(--text, #f8fafc)',
                fontSize: 13,
                fontWeight: 800,
              }}
            >
              Выкл авто
            </button>
          </div>
          {linked.labs?.length > 0 && (
            <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 8 }}>
              ✅ Использовано {linked.labs.length} анализов из вашего профиля
            </div>
          )}
        </div>
      )}

      {mdssNoData && (
        <div
          className="card"
          style={{
            marginBottom: 12,
            padding: 14,
            borderRadius: 14,
            background: 'rgba(245,158,11,0.08)',
            border: '1px solid rgba(245,158,11,0.28)',
            fontSize: 13,
            fontWeight: 700,
            color: 'var(--text, #f8fafc)',
            lineHeight: 1.5,
          }}
        >
          ⚠️ Нет данных для расчёта MDSS: добавьте распознанные анализы в раздел «Анализы». Расчёт по выдуманным
          значениям не выполняется.
        </div>
      )}

      {mdssResult && (
        <>
          {/* Compliance penalty banner */}
          {mdssResult.compliancePenalty > 1 && (
            <div
              className="card"
              style={{
                marginBottom: 12,
                padding: '10px 14px',
                borderRadius: 14,
                background: 'rgba(239,68,68,0.08)',
                border: '1px solid rgba(239,68,68,0.20)',
                borderLeft: '4px solid #ef4444',
              }}
            >
              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700, lineHeight: 1.5 }}>
                ⚠ Штраф за просрочку анализов: ×{mdssResult.compliancePenalty}({mdssResult.weeksSinceLastLab} нед без
                анализов)
              </div>
            </div>
          )}

          {/* Overall risk */}
          <div
            className="card"
            style={{
              marginBottom: 12,
              padding: 16,
              textAlign: 'center',
              borderRadius: 'var(--ath-radius, 14px)',
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
              Максимальный риск по всем 14 системам
            </div>
            <div
              style={{ fontSize: 40, fontWeight: 900, lineHeight: 1, color: ZONE_COLORS[mdssResult.overallAlertLevel] }}
            >
              {mdssResult.overallMaxRisk}%
            </div>
            <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 6 }}>
              {mdssResult.allMarkersUsed.length} биомаркеров · {Object.keys(mdssResult.organSystemsReport).length}{' '}
              систем
            </div>
          </div>

          {/* Sorted organs */}
          {mdssResult.sortedOrgans.map((r) => (
            <div
              key={r.organKey}
              className="card risk-mdss-organ"
              style={{
                marginBottom: 10,
                padding: '12px 14px',
                borderRadius: 'var(--ath-radius, 14px)',
                background: 'var(--surface-1, #12161d)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                borderLeft: `4px solid ${ZONE_COLORS[r.alertLevel]}`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginBottom: 6,
                }}
              >
                <span style={{ fontWeight: 800, fontSize: 13, color: 'var(--text, #f8fafc)', minWidth: 0 }}>
                  {r.organName}
                </span>
                <span
                  style={{
                    fontSize: 12,
                    padding: '5px 12px',
                    borderRadius: 999,
                    background: `${ZONE_COLORS[r.alertLevel]}22`,
                    border: `1px solid ${ZONE_COLORS[r.alertLevel]}44`,
                    color: 'var(--text, #f8fafc)',
                    fontWeight: 800,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {Math.round(r.riskPercentage)}% — {r.status.split('(')[0].trim()}
                </span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: 6,
                  fontSize: 12,
                  color: 'var(--text, #f8fafc)',
                  marginBottom: 8,
                }}
              >
                <div>
                  Hill: {r.hillScore} · MC P95: {r.severity95}
                </div>
                <div>
                  Z: {r.zTotal} · Gen: ×{r.geneticFactor}
                </div>
              </div>
              <div
                style={{ background: 'var(--surface-2, #181d26)', borderRadius: 999, height: 8, overflow: 'hidden' }}
              >
                <div
                  style={{
                    width: `${Math.min(100, r.riskPercentage)}%`,
                    height: '100%',
                    background: ZONE_COLORS[r.alertLevel],
                    borderRadius: 999,
                  }}
                />
              </div>
              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 6, lineHeight: 1.5 }}>
                Маркеры ({r.markersUsed.length}): {r.markersUsed.join(', ')}
              </div>
            </div>
          ))}

          {/* Missing markers */}
          {mdssResult.markersNotFound.length > 0 && (
            <div
              className="card"
              style={{
                marginBottom: 12,
                padding: '12px 14px',
                borderRadius: 'var(--ath-radius, 14px)',
                background: 'var(--surface-1, #12161d)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 8 }}>
                🧪 Не сдано ({mdssResult.markersNotFound.length}): сдайте эти маркеры для точного прогноза
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {mdssResult.markersNotFound.map((m) => (
                  <span
                    key={m}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 999,
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      color: 'var(--text, #f8fafc)',
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    {m}
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

// ── Compliance Display Component ──
export const ComplianceDisplay: React.FC = () => {
  const linked = useDataLink();
  const s = linked.profile?.settings;
  const labs = linked.labs || [];
  const course = linked.course || [];

  const [report, setReport] = useState<ComplianceReport | null>(null);

  const today = localIsoDate();

  // Auto-computed dates from real data
  const latestLabDate = useMemo(() => {
    if (labs.length === 0) return '';
    // Только валидные даты (строгий разбор как в compliance-engine): битая строка
    // не должна перекрывать свежий валидный анализ; нет валидных — пусто (статус unknown).
    const valid = labs
      .map((l) => String(l.date || ''))
      .filter((d) => parseComplianceDate(d) !== null)
      .sort((a, b) => parseComplianceDate(b)!.getTime() - parseComplianceDate(a)!.getTime());
    return valid[0] || '';
  }, [labs]);

  const courseStartDate = useMemo(() => {
    if (course.length > 0) {
      const starts = course.map((c) => c.startWeek || 0);
      const minStart = Math.min(...starts);
      const d = new Date();
      d.setDate(d.getDate() - 7 * Math.max(1, minStart));
      return localIsoDate(d);
    }
    const d = new Date();
    d.setDate(d.getDate() - 28);
    return localIsoDate(d);
  }, [course]);

  const [cycleStart, setCycleStart] = useState(courseStartDate);
  useEffect(() => {
    setCycleStart(courseStartDate);
  }, [courseStartDate]);

  const genetics = useMemo(() => {
    const g = readProfileGenetics(s);
    return Object.keys(g).filter((k) => !!g[k]);
  }, [s]);

  // Required lab markers for compliance
  const REQUIRED_MARKERS = [
    'ALT',
    'AST',
    'GGT',
    'HCT',
    'HGB',
    'TT',
    'E2',
    'LH',
    'FSH',
    'LDL',
    'HDL',
    'TG',
    'GLU',
    'INS',
    'CRP',
    'CREATININE',
  ];

  const markers = useMemo(() => buildMdssMarkers(labs), [labs]);

  // Missing markers
  const missingMarkers = useMemo(() => {
    const present = new Set((labs || []).map((l) => String(l.code || l.name || '').toUpperCase()));
    return REQUIRED_MARKERS.filter((m) => !present.has(m));
  }, [labs]);

  const kAgg = 0.4;
  const zCrit = 12.0;

  // Auto-run — use latestLabDate directly, no stale state
  useEffect(() => {
    if (!cycleStart || !latestLabDate) {
      setReport(null);
      return;
    }
    // Нет распознанных маркеров — нет отчёта (раньше compliance возвращал 0.8%).
    if (markers.length === 0) {
      setReport(null);
      return;
    }
    const result = analyzeWithCompliance({
      cycleStartDate: cycleStart,
      latestLabDate,
      currentDate: today,
      genetics,
      markers,
      kAggressionOverride: kAgg,
      zCritOverride: zCrit,
    });
    setReport(result);
    // NOTE: зависимость — весь markers, а не markers.length: правка значения
    // анализа при том же количестве иначе не пересчитывала отчёт.
  }, [cycleStart, latestLabDate, markers, genetics]);

  const msPerWeek = 7 * 24 * 3600 * 1000;
  // Нет анализов / некорректная дата не должны давать NaN недель/ложный статус.
  const noLabs = labs.length === 0;
  const labDatesValid = !noLabs && parseComplianceDate(today) !== null && parseComplianceDate(latestLabDate) !== null;
  const weeksSinceLab = labDatesValid
    ? Math.max(0, (new Date(today).getTime() - new Date(latestLabDate).getTime()) / msPerWeek)
    : NaN;
  const compliance = labDatesValid ? getComplianceStatus(weeksSinceLab) : 'unknown';
  const complianceColors: Record<string, string> = {
    compliant: 'var(--accent, #00e68a)',
    overdue: '#f97316',
    critical: '#ef4444',
    unknown: 'var(--text-dim, rgba(248,250,252,0.68))',
  };

  return (
    <div className="risk-compliance">
      {/* Info card */}
      <div
        style={{
          marginBottom: 12,
          padding: 16,
          borderRadius: 'var(--ath-radius, 14px)',
          background: 'var(--surface-1, #12161d)',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
        }}
      >
        <div
          style={{
            fontSize: 15,
            fontWeight: 800,
            color: 'var(--text, #f8fafc)',
            marginBottom: 6,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(0,230,138,0.12)',
              border: '1px solid rgba(0,230,138,0.22)',
              color: '#4ade80',
            }}
          >
            <NativeIcon name="clock" size={16} />
          </span>{' '}
          Комплаенс — Data Decay Engine
        </div>
        <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.55 }}>
          Отслеживание дисциплины сдачи анализов. Штрафной коэффициент за устаревшие данные. Даты вычисляются
          автоматически из курса и анализов.
        </div>
      </div>

      {/* Auto dates card */}
      <div
        style={{
          marginBottom: 12,
          padding: 16,
          borderRadius: 'var(--ath-radius, 14px)',
          background: 'var(--surface-1, #12161d)',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 10,
            marginBottom: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
              Дата начала курса (авто)
            </div>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: 'var(--text, #f8fafc)',
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              🔒 {courseStartDate}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
              Последние анализы (авто)
            </div>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: 'var(--text, #f8fafc)',
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              🔒 {latestLabDate || (noLabs ? 'нет анализов' : 'некорректная дата')}
            </div>
          </div>
        </div>

        {/* Compliance status */}
        <div
          style={{
            display: 'flex',
            gap: 12,
            alignItems: 'center',
            marginTop: 6,
            padding: '12px',
            borderRadius: 14,
            background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
              Статус комплаенса
            </div>
            <div style={{ fontSize: 15, fontWeight: 800, color: complianceColors[compliance] }}>
              {compliance === 'compliant'
                ? '✅ В норме'
                : compliance === 'overdue'
                  ? '⚠️ Просрочен'
                  : compliance === 'unknown'
                    ? noLabs
                      ? '⚪ Нет данных: добавьте анализы'
                      : '⚪ Нет данных: проверьте даты'
                    : '🔴 Критический'}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>Недель с анализов</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: complianceColors[compliance] }}>
              {labDatesValid ? weeksSinceLab.toFixed(1) : '—'}
            </div>
          </div>
        </div>

        {/* Missing markers warning */}
        {missingMarkers.length > 0 && (
          <div
            style={{
              marginTop: 10,
              padding: '10px 12px',
              borderRadius: 12,
              background: 'rgba(239,68,68,0.08)',
              border: '1px solid rgba(239,68,68,0.24)',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
              ⚠️ Не хватает маркеров ({missingMarkers.length})
            </div>
            <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.55 }}>
              {missingMarkers.slice(0, 10).join(', ')}
              {missingMarkers.length > 10 ? ` +${missingMarkers.length - 10}` : ''}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
              Штраф за неполные анализы будет применён к соответствующим системам
            </div>
          </div>
        )}
      </div>

      {/* Results */}
      {report && (
        <>
          <div
            style={{
              marginBottom: 12,
              padding: '12px 14px',
              borderRadius: 'var(--ath-radius, 14px)',
              borderLeft:
                '4px solid ' + (complianceColors[report.systemWarnings.complianceStatus] ?? complianceColors.unknown),
              background:
                report.systemWarnings.complianceStatus === 'compliant'
                  ? 'rgba(0,230,138,0.07)'
                  : report.systemWarnings.complianceStatus === 'critical'
                    ? 'rgba(239,68,68,0.09)'
                    : report.systemWarnings.complianceStatus === 'unknown'
                      ? 'rgba(148,163,184,0.08)'
                      : 'rgba(249,115,22,0.07)',
              borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              borderRight: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
              ⚠️ Системные предупреждения
            </div>
            <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.55, marginBottom: 8 }}>
              {report.systemWarnings.disclaimer}
            </div>
            <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
              {report.systemWarnings.penaltyStatus}
            </div>
            <div
              style={{
                display: 'flex',
                gap: 12,
                marginTop: 6,
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--text, #f8fafc)',
              }}
            >
              <span>{report.systemWarnings.weeksOnCycle} нед на курсе</span>
              <span>{report.systemWarnings.weeksSinceLastLab} нед с анализов</span>
            </div>
          </div>

          <div
            style={{
              padding: 16,
              borderRadius: 'var(--ath-radius, 14px)',
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 10 }}>
              📊 Анализ с штрафом
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: 10,
                textAlign: 'center',
                marginBottom: 10,
              }}
            >
              <div
                style={{
                  padding: '14px 10px',
                  borderRadius: 14,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>Коэффициент штрафа</div>
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: 900,
                    marginTop: 4,
                    color: report.riskAnalysis.penaltyMultiplierApplied > 1 ? '#ef4444' : 'var(--accent, #00e68a)',
                  }}
                >
                  {report.riskAnalysis.penaltyMultiplierApplied.toFixed(1)}×
                </div>
              </div>
              <div
                style={{
                  padding: '14px 10px',
                  borderRadius: 14,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>Вероятность отказа</div>
                <div
                  style={{
                    fontSize: report.riskAnalysis.insufficientData ? 16 : 28,
                    fontWeight: 900,
                    marginTop: 4,
                    color: report.riskAnalysis.insufficientData
                      ? 'var(--text-dim, rgba(248,250,252,0.68))'
                      : report.riskAnalysis.probabilityPercent >= 80
                        ? '#ef4444'
                        : report.riskAnalysis.probabilityPercent >= 50
                          ? '#f97316'
                          : 'var(--accent, #00e68a)',
                  }}
                >
                  {report.riskAnalysis.insufficientData
                    ? 'Нет данных'
                    : `${Math.round(report.riskAnalysis.probabilityPercent)}%`}
                </div>
              </div>
            </div>
            <div style={{ height: 8, background: 'var(--surface-2, #181d26)', borderRadius: 999, overflow: 'hidden' }}>
              <div
                style={{
                  width: `${Math.min(100, report.riskAnalysis.probabilityPercent)}%`,
                  height: '100%',
                  background: report.riskAnalysis.insufficientData
                    ? 'var(--text-dim, rgba(248,250,252,0.3))'
                    : report.riskAnalysis.probabilityPercent >= 80
                      ? '#ef4444'
                      : report.riskAnalysis.probabilityPercent >= 50
                        ? '#f97316'
                        : 'var(--accent, #00e68a)',
                  borderRadius: 999,
                  transition: 'width 0.5s',
                }}
              />
            </div>
          </div>
        </>
      )}

      {!report && (
        <div style={{ textAlign: 'center', padding: 30, color: 'var(--text, #f8fafc)', fontSize: 13 }}>
          {markers.length === 0
            ? 'Нет данных: добавьте распознанные анализы в раздел «Анализы» — расчёт не выполняется по выдуманным значениям.'
            : !labDatesValid
              ? 'Нет данных: дата последних анализов некорректна — проверьте дату в разделе «Анализы».'
              : 'Загрузка анализа комплаенса...'}
        </div>
      )}
    </div>
  );
};

// ── Clinical Risk Display ──
const ClinicalRiskDisplay: React.FC = () => {
  const linked = useDataLink();
  const course = linked.course || [];
  const labs = linked.labs || [];
  const s = linked.profile?.settings;
  /** Ж3/Л11 (фаза 2): пол профиля для женских патологий стека и женских ec50 гемато. */
  const profileSex: 'male' | 'female' = (s as any)?.personal?.sex === 'female' ? 'female' : 'male';
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAnalyze = async () => {
    setLoading(true);
    setError(null);
    try {
      const [{ analyzeClinicalRisks }, { mapStackToPathologies }, { SYSTEM_GROUPS, CLINICAL_PATHOLOGIES }] =
        await Promise.all([
          import('../../engines/clinical-analyzer.engine'),
          import('../../engines/drug-mapper.engine'),
          import('../../data/clinical-pathology-db'),
        ]);

      const compounds = course.map((c) => (c.substanceId || '').toLowerCase());
      const markers = labs.map((l) => ({ code: l.code || l.name, value: l.value, unit: l.unit }));
      const clinicalGenetics = readProfileGenetics(s);
      const genetics = Object.keys(clinicalGenetics).filter((k) => !!clinicalGenetics[k]);
      const labDates = labs
        .map((l) => l.date)
        .filter(Boolean)
        .sort()
        .reverse();
      const weeksSinceLab = labDates[0] ? (Date.now() - new Date(labDates[0]).getTime()) / (7 * 24 * 3600 * 1000) : 52;
      const tWeeks = course.length > 0 ? courseDurationWeeks(course) : 4;

      // Run clinical analysis
      const clinical = analyzeClinicalRisks({
        compounds,
        markers,
        tWeeks: Math.max(1, tWeeks),
        weeksSinceLab,
        genetics,
        ...(profileSex === 'female' ? { sex: 'female' as const } : {}),
      });

      // Also run drug mapper to capture ALL drug-based pathologies
      // Ж3 (фаза 2): при sex=female добавляются женские патологии стека (вирилизация/цикл/…).
      const mapperDrugs = course.map((c) => ({ name: (c.substanceId || '').toLowerCase(), dosageMg: c.doseValue }));
      const mapper = mapStackToPathologies(mapperDrugs, profileSex === 'female' ? 'female' : undefined);

      // Merge mapper pathologies into clinical results
      const existingIds = new Set(clinical.results.map((r: any) => r.pathologyId));
      const newResults = [...clinical.results];

      for (const mp of mapper.activePathologies) {
        if (!existingIds.has(mp.pathologyId)) {
          // Find matching clinical pathology or create one
          const cp = CLINICAL_PATHOLOGIES[mp.pathologyId];
          // Ж3: женские патологии не обязаны быть в CLINICAL_PATHOLOGIES — берём метку маппера.
          const isFemalePathology = mp.pathologyId.startsWith('female_');
          if (cp || isFemalePathology) {
            newResults.push({
              pathologyId: mp.pathologyId,
              pathologyName: cp?.name ?? mp.pathologyLabel,
              systemName: cp?.systemName ?? '♀ Женские',
              systemIcon: cp?.systemIcon ?? '♀',
              hillScore: 0,
              severity95: 0,
              riskPercent: Math.min(80, Math.round(mp.cumulativeTriggerStrength * 25 * 10) / 10),
              status:
                mp.cumulativeTriggerStrength >= 2
                  ? 'высокий риск'
                  : mp.cumulativeTriggerStrength >= 1.2
                    ? 'умеренный риск'
                    : 'низкий риск',
              alertLevel: mp.cumulativeTriggerStrength >= 2 ? 2 : mp.cumulativeTriggerStrength >= 1.2 ? 1 : 0,
              markersUsed: [],
              pharmaTriggers: mp.contributingDrugs,
              instrumental: cp?.instrumentalVerification ?? [],
              contributingCompounds: mp.contributingDrugs,
            });
          }
        }
      }

      // Re-sort
      newResults.sort((a: any, b: any) => b.riskPercent - a.riskPercent);

      // Rebuild systems
      const systemMap = new Map<string, any[]>();
      for (const r of newResults) {
        const sysKey = SYSTEM_GROUPS.find((g) => g.pathologyIds.includes(r.pathologyId))?.systemKey || 'other';
        if (!systemMap.has(sysKey)) systemMap.set(sysKey, []);
        systemMap.get(sysKey)!.push(r);
      }

      const systems = SYSTEM_GROUPS.map((g) => ({
        systemKey: g.systemKey,
        systemName: g.systemName,
        icon: g.icon,
        maxRisk: Math.max(0, ...(systemMap.get(g.systemKey) || []).map((r: any) => r.riskPercent)),
        pathologies: systemMap.get(g.systemKey) || [],
      })).filter((s: any) => s.pathologies.length > 0);

      setResult({
        ...clinical,
        results: newResults,
        systems,
        overallMaxRisk: newResults.length > 0 ? newResults[0].riskPercent : 0,
        mapperPathologies: mapper.activePathologies.length,
      } as any);
    } catch (e) {
      setError('Ошибка загрузки модулей. Попробуйте перезагрузить.');
      console.error(e);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!result && !error) handleAnalyze();
  }, []);

  const zoneColors: Record<number, string> = { 0: '#22c55e', 1: '#eab308', 2: '#f97316', 3: '#ef4444' };

  return (
    <div className="risk-clinical">
      <div
        className="card"
        style={{
          marginBottom: 12,
          padding: 16,
          borderRadius: 'var(--ath-radius, 14px)',
          background: 'var(--surface-1, #12161d)',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
        }}
      >
        <h3 style={{ margin: '0 0 6px 0', fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
          🏥 Клинические патологии
        </h3>
        <p style={{ fontSize: 12, color: 'var(--text, #f8fafc)', margin: 0, lineHeight: 1.5 }}>
          28 патологий в 8 системах. Hill → MC (10K) → Sigmoid.
        </p>
      </div>

      {labs.length === 0 && course.length === 0 && !result && (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 14,
            background: 'rgba(245,158,11,0.09)',
            border: '1px solid rgba(245,158,11,0.26)',
            marginBottom: 12,
            fontSize: 12,
            color: 'var(--text, #f8fafc)',
            textAlign: 'center',
            lineHeight: 1.5,
          }}
        >
          ⚠️ Для расчёта клинических рисков необходимы данные анализов и/или активный курс. Перейдите на вкладку{' '}
          <b>«Анализы»</b>, чтобы добавить лабораторные данные.
        </div>
      )}

      {!result && (
        <button
          onClick={handleAnalyze}
          disabled={loading}
          style={{
            width: '100%',
            minHeight: 52,
            padding: '12px 16px',
            borderRadius: 'var(--ath-radius, 14px)',
            border: 'none',
            cursor: loading ? 'wait' : 'pointer',
            background: loading
              ? 'var(--surface-2, #181d26)'
              : 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
            color: loading ? 'var(--text-dim, rgba(248,250,252,0.68))' : 'var(--accent-contrast, #06281c)',
            fontWeight: 800,
            fontSize: 15,
            marginBottom: 10,
            boxShadow: 'none',
          }}
        >
          {loading
            ? '⏳ Анализ...'
            : course.length === 0 && labs.length === 0
              ? '▶ Запустить (нет данных курса)'
              : '▶ Запустить клинический анализ'}
        </button>
      )}
      {error && (
        <div
          style={{
            padding: 12,
            borderRadius: 12,
            background: 'rgba(239,68,68,0.09)',
            border: '1px solid rgba(239,68,68,0.24)',
            color: 'var(--text, #f8fafc)',
            fontSize: 12,
            marginBottom: 10,
            textAlign: 'center',
          }}
        >
          {error}
        </div>
      )}

      {result && (
        <>
          <div
            className="card"
            style={{
              marginBottom: 12,
              padding: 16,
              textAlign: 'center',
              borderRadius: 'var(--ath-radius, 14px)',
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
              Максимальный риск
            </div>
            <div
              style={{
                fontSize: 40,
                fontWeight: 900,
                lineHeight: 1,
                color: result.overallMaxRisk >= 80 ? '#ef4444' : result.overallMaxRisk >= 50 ? '#f97316' : '#22c55e',
              }}
            >
              {result.overallMaxRisk}%
            </div>
            <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 6 }}>
              {result.markersAnalyzed} маркеров · {result.results.length} патологий
            </div>
            {(result.markersUnread?.length ?? 0) > 0 && (
              <div style={{ fontSize: 11, color: '#f59e0b', marginTop: 6, lineHeight: 1.4 }}>
                ⚠️ Не прочитано в единице реестра:{' '}
                {(result.markersUnread || [])
                  .map(
                    (u: { code: string; unit: string; expectedUnit: string }) =>
                      `${u.code}${u.unit ? ` (${u.unit} ≠ ${u.expectedUnit})` : ''}`,
                  )
                  .join(', ')}
              </div>
            )}
          </div>
          <button
            onClick={handleAnalyze}
            style={{
              width: '100%',
              minHeight: 48,
              padding: '10px 16px',
              borderRadius: 999,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-2, #181d26)',
              color: 'var(--text, #f8fafc)',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 800,
              marginBottom: 10,
            }}
          >
            🔄 Пересчитать
          </button>

          {result.systems.map((system: any) => (
            <details
              key={system.systemKey}
              className="risk-clinical-system"
              style={{
                marginBottom: 10,
                borderRadius: 'var(--ath-radius, 14px)',
                background: 'var(--surface-1, #12161d)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                overflow: 'hidden',
              }}
            >
              <summary
                style={{
                  padding: '12px 14px',
                  minHeight: 56,
                  borderRadius: 0,
                  cursor: 'pointer',
                  background: 'transparent',
                  border: 'none',
                  borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  fontSize: 14,
                  fontWeight: 800,
                  color: 'var(--text, #f8fafc)',
                  listStyle: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                {system.icon} {system.systemName}
                <span
                  style={{
                    marginLeft: 'auto',
                    padding: '5px 12px',
                    borderRadius: 999,
                    fontSize: 12,
                    background:
                      system.maxRisk >= 80
                        ? 'rgba(239,68,68,0.14)'
                        : system.maxRisk >= 50
                          ? 'rgba(249,115,22,0.14)'
                          : 'rgba(0,230,138,0.10)',
                    border: `1px solid ${system.maxRisk >= 80 ? 'rgba(239,68,68,0.30)' : system.maxRisk >= 50 ? 'rgba(249,115,22,0.30)' : 'rgba(0,230,138,0.24)'}`,
                    color: 'var(--text, #f8fafc)',
                    fontWeight: 800,
                  }}
                >
                  {Math.round(system.maxRisk)}%
                </span>
              </summary>
              <div style={{ padding: '10px 10px 12px' }}>
                {system.pathologies.map((r: any) => (
                  <div
                    key={r.pathologyId}
                    className="card"
                    style={{
                      marginBottom: 8,
                      borderRadius: 12,
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderLeft: `4px solid ${zoneColors[r.alertLevel]}`,
                      padding: '10px 12px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                        fontSize: 13,
                        marginBottom: 6,
                      }}
                    >
                      <span style={{ fontWeight: 800, color: 'var(--text, #f8fafc)', minWidth: 0 }}>
                        {r.pathologyName}
                      </span>
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: 999,
                          background: `${zoneColors[r.alertLevel]}22`,
                          border: `1px solid ${zoneColors[r.alertLevel]}44`,
                          color: 'var(--text, #f8fafc)',
                          fontWeight: 800,
                          fontSize: 12,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {r.riskPercent}%
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))',
                        gap: 6,
                        fontSize: 12,
                        color: 'var(--text, #f8fafc)',
                      }}
                    >
                      <div>Hill: {r.hillScore}</div>
                      <div>MC95: {r.severity95}</div>
                      <div>Маркеры: {r.markersUsed.length}</div>
                    </div>
                    {r.contributingCompounds.length > 0 && (
                      <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                        Препараты: {r.contributingCompounds.join(', ')}
                      </div>
                    )}
                    {r.alertLevel >= 2 && (
                      <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                        🔬 {r.instrumental}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </details>
          ))}
        </>
      )}
    </div>
  );
};

// ── Labs Risks Tab (Анализы sub-tab in Clinical) ──
export const LabsRisksTab: React.FC = () => {
  const linked = useDataLink();
  const labs = linked.labs || [];
  const hasLabs = labs.length > 0;
  /** Ж4 (фаза 2): женские пороги lab-pharma в «Анализы → Риски» (без female — мужской путь). */
  const profileSex: 'male' | 'female' = linked.profile?.settings?.personal?.sex === 'female' ? 'female' : 'male';
  const [riskSections, setRiskSections] = useState<Record<string, boolean>>({
    pharma: true,
    indices: true,
    systems: true,
    markers: true,
  });

  const sysLabels: Record<string, string> = {
    cardio: 'Сердечно-сосудистая',
    hepatic: 'Печень',
    renal: 'Почки',
    neuro: 'Нервная',
    endocrine: 'Эндокринная',
    hematologic: 'Кровь',
    reproductive: 'Репродуктивная',
    musculoskeletal: 'Мышечная',
    metabolic: 'Метаболизм',
    other: 'Прочее',
  };

  const labPharmaAlerts = useMemo(() => {
    if (!hasLabs || linked.course.length === 0) return [] as LabDrugAlert[];
    // Ж4 (фаза 2): женские пороги HCT 48/52, TT>6=вирилизация, PRL, E2-оговорка — только sex=female.
    return analyzeLabDrugCorrelation(
      labs,
      linked.course,
      linked.profile?.settings?.phase || 'on_cycle',
      profileSex === 'female' ? 'female' : undefined,
    );
  }, [hasLabs, labs, linked.course, profileSex]);

  const labAnalysisRes = useMemo(() => {
    if (!hasLabs) return null;
    // Проход 77: фаза цикла из профиля — E2 у женщины по коридору её фазы.
    return interpretLabs(labs, profileSex === 'female' ? 'female' : undefined, cycleStateFromProfile(linked.profile));
  }, [hasLabs, labs, profileSex, linked.profile]);

  // Проход 153: ASI/HMI/CR — одна формула (`computeHealthIndices`) на этот экран и
  // на «Анализы → Риски»; неизмеренный показатель даёт «Нет данных», а не
  // «Хорошо» по подставленным нормам.
  const healthIndices = labAnalysisRes ? computeHealthIndices(labAnalysisRes) : null;
  const ASI = healthIndices?.asi ?? null;
  const HMI = healthIndices?.hmi ?? null;
  const CR = healthIndices?.cr ?? null;
  const statusColor = (v: number | null, inv: boolean) => {
    if (v === null) return 'var(--text, #f8fafc)';
    if (inv) return v >= 70 ? '#22c55e' : v >= 40 ? '#eab308' : '#ef4444';
    return v <= 30 ? '#22c55e' : v <= 60 ? '#eab308' : '#ef4444';
  };
  const statusLabel = (v: number | null, inv: boolean) => {
    if (v === null) return 'Н/Д';
    if (inv) return v >= 70 ? 'Хорошо' : v >= 40 ? 'Умеренно' : 'Плохо';
    return v <= 30 ? 'Хорошо' : v <= 60 ? 'Умеренно' : 'Повышен';
  };

  const labRisks = useMemo(() => {
    if (!hasLabs) return null;
    try {
      const contribs = calculateRiskFromAnalyses(labs, profileSex) as any;
      const sb: Record<string, { raw: number; net: number }> = {};
      for (const sys of ALL_RISK_SYSTEMS) {
        const c = contribs.systemContributions?.[sys] || 0;
        sb[sys] = { raw: c, net: c };
      }
      // Проход 152: список отклонений — тот же модуль, что на экране «Анализы»
      // (`computeMarkerDeviations`), а не своя копия правила. Сторону доказывает
      // `boundProvesSide`, процент считается только у точных чисел, обрезанное и
      // маркер без нормы — «без вывода» отдельным счётчиком, а не «в норме».
      // Раньше «HDL >0.5» (предел метода) давал полный процент отклонения.
      const summary = computeMarkerDeviations(labs as any, profileSex);
      return {
        systemBreakdown: sb,
        markerDeviations: summary.markerDeviations,
        deviationCount: summary.markerDeviations.length,
        unknownCount: summary.unknownCount,
        normalCount: summary.normalCount,
        // Расчёт риска по системам тоже называет неподтверждённые записи
        // (`boundUnproven`): «Все системы в норме» по «ЛВП >0.5» — вывод из
        // записи, которая сторону не доказывает.
        unprovenCount: (contribs.boundUnproven || []).length,
      };
    } catch {
      return null;
    }
  }, [hasLabs, labs, profileSex]);

  const sysColors: Record<string, string> = {
    hepatic: '#22c55e',
    renal: '#3b82f6',
    endocrine: '#a855f7',
    hematologic: '#ef4444',
    cardio: '#f97316',
    metabolic: '#eab308',
    reproductive: '#ec4899',
    neuro: '#14b8a6',
    other: '#6b7280',
  };

  return (
    <div className="risk-labs">
      {!hasLabs && (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 14,
            background: 'rgba(245,158,11,0.09)',
            border: '1px solid rgba(245,158,11,0.26)',
            marginBottom: 12,
            fontSize: 12,
            color: 'var(--text, #f8fafc)',
            textAlign: 'center',
            lineHeight: 1.5,
          }}
        >
          ⚠️ Для расчёта рисков по анализам необходимо добавить лабораторные данные. Перейдите в раздел <b>«Анализы»</b>{' '}
          в главной навигации, чтобы внести результаты.
        </div>
      )}
      {[
        {
          key: 'pharma',
          icon: 'pill' as NativeIconName,
          title: 'Лабораторно-фармацевтические риски',
          body:
            labPharmaAlerts.length > 0 ? (
              <div style={{ display: 'grid', gap: 8 }}>
                {labPharmaAlerts.map((a, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 12,
                      background:
                        a.severity === 'critical'
                          ? 'rgba(239,68,68,0.09)'
                          : a.severity === 'high'
                            ? 'rgba(249,115,22,0.09)'
                            : 'rgba(234,179,8,0.09)',
                      border: `1px solid ${a.severity === 'critical' ? 'rgba(239,68,68,0.26)' : a.severity === 'high' ? 'rgba(249,115,22,0.26)' : 'rgba(234,179,8,0.26)'}`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                        {a.marker} × {a.drugCause?.join(', ')}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          padding: '4px 10px',
                          borderRadius: 999,
                          background:
                            a.severity === 'critical' ? '#ef4444' : a.severity === 'high' ? '#f97316' : '#eab308',
                          color: 'var(--text, #f8fafc)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {a.severity === 'critical' ? 'КРИТ' : a.severity === 'high' ? 'ВЫСОК' : 'МОНИТ'}
                      </span>
                    </div>
                    <div style={{ color: 'var(--text, #f8fafc)', fontSize: 12, marginTop: 4, lineHeight: 1.5 }}>
                      {a.recommendation}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', textAlign: 'center', padding: '14px 0' }}>
                {hasLabs ? 'Не обнаружены' : 'Нет данных анализов — показаны базовые риски'}
              </div>
            ),
        },
        {
          key: 'indices',
          icon: 'grid' as NativeIconName,
          title: 'Композитные индексы здоровья',
          // Проход 207: подпись «индекс приложения» — веса композита эвристические
          // (`ASI_WEIGHTS`/`HMI_WEIGHTS`/`CR_WEIGHTS`), клинической шкалы за процентом нет.
          body: (
            <div style={{ display: 'grid', gap: 8 }}>
              {[
                {
                  label: 'ASI (Анаболический синтез)',
                  desc: 'Способность к анаболизму · индекс приложения',
                  val: ASI,
                  inv: true,
                },
                {
                  label: 'HMI (Гепатический метаболизм)',
                  desc: 'Стресс печени · индекс приложения',
                  val: HMI,
                  inv: false,
                },
                { label: 'CR (Кардиориск)', desc: 'Липиды + воспаление · индекс приложения', val: CR, inv: false },
              ].map((item) => (
                <div
                  key={item.label}
                  data-health-index={item.label.slice(0, item.label.indexOf(' '))}
                  data-health-index-value={item.val === null ? 'none' : item.val}
                  style={{
                    padding: '12px',
                    borderRadius: 14,
                    background:
                      item.val !== null
                        ? `rgba(${item.inv ? (item.val >= 70 ? '34,197,94' : item.val >= 40 ? '234,179,8' : '239,68,68') : item.val <= 30 ? '34,197,94' : item.val <= 60 ? '234,179,8' : '239,68,68'},0.08)`
                        : 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    border:
                      item.val !== null
                        ? `1px solid rgba(${item.inv ? (item.val >= 70 ? '34,197,94' : item.val >= 40 ? '234,179,8' : '239,68,68') : item.val <= 30 ? '34,197,94' : item.val <= 60 ? '234,179,8' : '239,68,68'},0.24)`
                        : '1px solid rgba(255,255,255,0.09)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{item.label}</div>
                      <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 3 }}>{item.desc}</div>
                    </div>
                    {item.val !== null ? (
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: 22, fontWeight: 900, color: statusColor(item.val, item.inv) }}>
                          {item.val}%
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>
                          {statusLabel(item.val, item.inv)}
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>Нет данных</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ),
        },
        {
          key: 'systems',
          icon: 'alertTriangle' as NativeIconName,
          title: 'Риски по системам организма',
          body:
            labRisks && Object.values(labRisks.systemBreakdown).some((v) => v.net > 0) ? (
              <div style={{ display: 'grid', gap: 8 }}>
                {Object.entries(labRisks.systemBreakdown)
                  .filter(([, v]) => v.net > 0)
                  .sort(([, a], [, b]) => b.net - a.net)
                  .map(([sys, val]) => {
                    const lvl = val.net <= 25 ? 'low' : val.net <= 50 ? 'medium' : val.net <= 75 ? 'high' : 'critical';
                    const lc = {
                      low: { bg: 'rgba(34,197,94,0.08)', text: '#22c55e', bar: '#22c55e' },
                      medium: { bg: 'rgba(234,179,8,0.08)', text: '#eab308', bar: '#eab308' },
                      high: { bg: 'rgba(249,115,22,0.08)', text: '#f97316', bar: '#f97316' },
                      critical: { bg: 'rgba(239,68,68,0.08)', text: '#ef4444', bar: '#ef4444' },
                    }[lvl];
                    return (
                      <div
                        key={sys}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '10px 12px',
                          borderRadius: 12,
                          background: lc.bg,
                          border: `1px solid ${lc.bg.replace('0.08', '0.18')}`,
                        }}
                      >
                        <span style={{ fontSize: 12, fontWeight: 800, minWidth: 64, color: 'var(--text, #f8fafc)' }}>
                          {sysLabels[sys] || sys}
                        </span>
                        <div
                          style={{
                            flex: 1,
                            height: 8,
                            background: 'var(--surface-2, #181d26)',
                            borderRadius: 999,
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${Math.min(100, val.net)}%`,
                              height: '100%',
                              background: lc.bar,
                              borderRadius: 999,
                              transition: 'width 0.4s ease',
                            }}
                          />
                        </div>
                        <span
                          style={{ fontSize: 13, fontWeight: 800, color: lc.text, minWidth: 40, textAlign: 'right' }}
                        >
                          {Math.round(val.net)}%
                        </span>
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div
                data-risk-systems-normal={hasLabs && labRisks && labRisks.unprovenCount > 0 ? 'no' : undefined}
                style={{ fontSize: 12, color: 'var(--text, #f8fafc)', textAlign: 'center', padding: '14px 0' }}
              >
                {hasLabs
                  ? labRisks && labRisks.unprovenCount > 0
                    ? `Отклонений по системам нет, но ${labRisks.unprovenCount} записей без вывода — сторона границы не доказана`
                    : 'Все системы в норме'
                  : 'Нет данных анализов — отображаются базовые значения'}
              </div>
            ),
        },
        {
          key: 'markers',
          icon: 'flask' as NativeIconName,
          title: 'Маркеры с отклонениями',
          body: (
            <div>
              {labRisks && labRisks.deviationCount > 0 ? (
                <div style={{ display: 'grid', gap: 3 }}>
                  {labRisks.markerDeviations.map((m) => {
                    // Проход 152: сторона — из `side` (доказана числом или границей), процент
                    // есть только у точного числа: у «HDL >0.5» величина неизвестна, поэтому
                    // стрелка без процента, а не полный процент от обрезанного числа.
                    const isHigh = m.side === 'high';
                    const absDev = m.deviation == null ? null : Math.abs(m.deviation);
                    const dl =
                      absDev == null
                        ? 'high'
                        : absDev <= 20
                          ? 'low'
                          : absDev <= 50
                            ? 'medium'
                            : absDev <= 100
                              ? 'high'
                              : 'critical';
                    const dc = {
                      low: { bg: 'rgba(34,197,94,0.06)', text: '#22c55e' },
                      medium: { bg: 'rgba(234,179,8,0.06)', text: '#eab308' },
                      high: { bg: 'rgba(249,115,22,0.06)', text: '#f97316' },
                      critical: { bg: 'rgba(239,68,68,0.06)', text: '#ef4444' },
                    }[dl];
                    return (
                      <div
                        key={m.code + m.value + (m.bound || '')}
                        data-risk-marker={m.code}
                        data-risk-marker-bound={m.bound ? 'yes' : undefined}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 8,
                          padding: '10px',
                          borderRadius: 12,
                          background: dc.bg,
                          border: `1px solid ${dc.bg.replace('0.06', '0.14')}`,
                        }}
                      >
                        <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 700, minWidth: 52 }}>
                          {sysLabels[m.system] || m.system}
                        </span>
                        <span
                          style={{ fontSize: 13, fontWeight: 800, flex: 1, minWidth: 0, color: 'var(--text, #f8fafc)' }}
                        >
                          {m.name}
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
                          {m.lln}–{m.uln}
                        </span>
                        <span style={{ fontSize: 13, fontWeight: 800, color: dc.text }}>
                          {labValueLabel(m.value, m.bound)}{' '}
                          <span
                            style={{
                              fontSize: 11,
                              padding: '3px 8px',
                              borderRadius: 999,
                              fontWeight: 800,
                              background: dc.text + '26',
                              color: 'var(--text, #f8fafc)',
                              border: `1px solid ${dc.text}44`,
                            }}
                          >
                            {isHigh ? '↑' : '↓'}
                            {absDev == null ? '' : absDev + '%'}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', textAlign: 'center', padding: '14px 0' }}>
                  {hasLabs
                    ? labRisks && labRisks.unknownCount > 0
                      ? 'Отклонений не найдено, но есть записи без вывода'
                      : 'Все маркеры в норме'
                    : 'Нет данных анализов — добавьте анализы для просмотра отклонений'}
                </div>
              )}
              {labRisks && labRisks.unknownCount > 0 && (
                <div
                  data-risk-unproven={labRisks.unknownCount}
                  style={{ fontSize: 11, color: 'var(--text, #f8fafc)', textAlign: 'center', paddingBottom: 8 }}
                >
                  Без вывода: {labRisks.unknownCount} — граница не доказывает сторону или норма неизвестна
                </div>
              )}
            </div>
          ),
        },
      ].map((b) => (
        <div
          key={b.key}
          className="card risk-labs-card"
          style={{
            padding: 0,
            overflow: 'hidden',
            marginBottom: 10,
            borderRadius: 'var(--ath-radius, 14px)',
            background: 'var(--surface-1, #12161d)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <button
            onClick={() => setRiskSections((s) => ({ ...s, [b.key]: !s[b.key] }))}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              width: '100%',
              minHeight: 56,
              padding: '13px 14px',
              cursor: 'pointer',
              textAlign: 'left',
              background: riskSections[b.key] ? 'var(--surface-subtle, rgba(255,255,255,0.045))' : 'transparent',
              border: 'none',
              borderBottom: riskSections[b.key] ? '1px solid rgba(255,255,255,0.07)' : 'none',
              color: 'var(--text, #f8fafc)',
              fontSize: 14,
              fontWeight: 800,
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                transition: 'transform 0.2s',
                transform: riskSections[b.key] ? 'rotate(90deg)' : 'rotate(0deg)',
                color: 'var(--text, #f8fafc)',
                width: 32,
                height: 32,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <NativeIcon name="chevronRight" size={13} />
            </span>
            <span style={{ display: 'inline-flex', color: 'var(--text, #f8fafc)' }}>
              <NativeIcon name={b.icon} size={15} />
            </span>{' '}
            {b.title}
          </button>
          {riskSections[b.key] && <div style={{ padding: '12px 12px 14px' }}>{b.body}</div>}
        </div>
      ))}
      {!hasLabs && (
        <div
          className="card"
          style={{
            textAlign: 'center',
            padding: 20,
            borderRadius: 'var(--ath-radius, 14px)',
            background: 'var(--surface-1, #12161d)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <div style={{ marginBottom: 8, color: 'var(--text, #f8fafc)', display: 'flex', justifyContent: 'center' }}>
            <NativeIcon name="flask" size={30} />
          </div>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
            Нет данных анализов
          </div>
          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
            Отображаются базовые риски без точных лабов. Для расчёта штрафа используйте кнопку «Без анализов» в общем
            обзоре.
          </div>
        </div>
      )}
    </div>
  );
};
