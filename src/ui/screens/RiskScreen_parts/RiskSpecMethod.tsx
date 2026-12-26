// Механизм-ориентированная модель риска — UI (качественное оформление)
// Данные курса → из linked.course (Фарма), анализы → из linked.labs, поддержка → из калькулятора
import React, { lazy, Suspense, useState, useEffect, useMemo } from 'react';
import { calculateTzSpecRisk, calculateTzSpecRiskTimeline, DRUG_CLASSES, mechanismCoverageOf, riskLabCoverage, RISK_LAB_MARKERS, LAB_COVERAGE_BASE, LAB_COVERAGE_STEP, type TzSpecInput, type TzSpecResult, type TzSpecOrganResult, type TzSpecMechanismResult } from '../../../engines/risk-engine-tz-spec';
import { courseDurationWeeks } from '../../../engines/risk-course-duration';
import { buildTzInputCore, flatLabUnit, readFlatLabs } from '../../../engines/support-plan/engine-helpers';
// Проход 169: одно имя анализа — мост «легаси-имя/подпись поля → код склада» (движок и верификация).
import { canonicalLabValues, LEGACY_LAB_CODES } from '../../../engines/lab-code-bridge';
import { useDataLink } from '../../../core/data-link';
import { ucumInfo } from '../../../core/constants';
import { getRiskColor } from '../../../core/utils/risk-colors';
import { PHARMA_DB } from '../../../core/pharma-database';
import { DRUG_DB } from '../../../data/support-db';
import { resolvePedAlias } from '../../../data/ped-alias-map';
import { courseSignature, readCalcSnapshot as readCalcSnapshotShared } from '../../../engines/tz-snapshot';
import { RiskVerificationList } from './RiskVerificationList';

const TZRisk3DModel = lazy(() => import('./TZRisk3DModel').then((m) => ({ default: m.TZRisk3DModel })));

const ACCENT = 'var(--accent, #00e68a)';
/** Пустая карта анализов: стабильная ссылка, чтобы мемо таймлайна не рвалось на каждом рендере. */
const NO_LABS: Record<string, number> = {};

const SYSTEM_COLORS: Record<string, { accent: string; bg: string; border: string }> = {
  cardio:       { accent: '#ef4444', bg: 'rgba(239,68,68,0.08)',   border: 'rgba(239,68,68,0.20)' },
  hepatic:      { accent: '#f59e0b', bg: 'rgba(245,158,11,0.08)',  border: 'rgba(245,158,11,0.20)' },
  renal:        { accent: '#3b82f6', bg: 'rgba(59,130,246,0.08)',  border: 'rgba(59,130,246,0.20)' },
  cns:          { accent: '#a855f7', bg: 'rgba(168,85,247,0.08)',  border: 'rgba(168,85,247,0.20)' },
  reproductive: { accent: '#ec4899', bg: 'rgba(236,72,153,0.08)',  border: 'rgba(236,72,153,0.20)' },
  hematologic:  { accent: '#14b8a6', bg: 'rgba(20,184,166,0.08)',  border: 'rgba(20,184,166,0.20)' },
};

// Канон цвета риска — общий для всего экрана «Риски» (единые пороги 25/50/75
// через getRiskColor). Раньше в интерфейсе жили локальные копии шкалы, из-за
// чего один и тот же процент в шапке вкладки и в карточках систем мог
// окрашиваться по-разному (20–25% — жёлтый здесь, зелёный в RiskOverview).
const riskColor = (pct: number): string => getRiskColor(pct);

const riskLabel = (pct: number): string => {
  if (pct < 25) return 'Низкий';
  if (pct < 50) return 'Умеренный';
  if (pct < 75) return 'Высокий';
  return 'Очень высокий';
};

/**
 * Классификация препарата для ТЗ-входа — ТО ЖЕ правило, что канонический
 * buildTzInput (engine-helpers): класс/форма из DRUG_DB по каноническому id.
 * Раньше тут были сабстринг-эвристики, расходившиеся с калькулятором
 * (mk677/mgf → 'aas' вместо 'gh'; trena → 'inject' вместо 'oral'),
 * и цифры вкладки отличались от заявленно-идентичных при таких курсах.
 * Экспортируется для тестов.
 */
export function classifyCourseDrug(substanceId: string): { drugClass: 'aas' | 'gh' | 'insulin' | 'thermo' | 'thyroid' | 'glp1' | 'sarm' | 'pct'; form: 'inject' | 'oral'; canon: string } {
  const id = (substanceId || '').toLowerCase();
  const canon = resolvePedAlias(id) || id;
  const entry = (DRUG_DB as any)?.[canon] || (DRUG_DB as any)?.[id];
  const rawClass = typeof entry?.class === 'string' ? entry.class : '';
  const drugClass = (rawClass in DRUG_CLASSES ? rawClass : 'aas') as 'aas' | 'gh' | 'insulin' | 'thermo' | 'thyroid' | 'glp1' | 'sarm' | 'pct';
  const form = entry?.form === 'oral' ? 'oral' : 'inject';
  return { drugClass, form: form as 'inject' | 'oral', canon: canon || 'unknown' };
}

const CARD: React.CSSProperties = {
  padding: 16, borderRadius: 'var(--ath-radius, 14px)',
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
  marginBottom: 12,
};

const GlassChip: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 4,
  padding: '4px 10px', borderRadius: 8,
  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  fontSize: 11, fontWeight: 600,
};

// ── Круговой gauge ──
const ArcGauge: React.FC<{ value: number; size?: number; stroke?: number; label?: string }> = ({ value, size = 100, stroke = 8, label }) => {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, value));
  const offset = circ - (clamped / 100) * circ * 0.7; // 0.7 = 252° arc (not full circle)
  const color = riskColor(clamped);
  const cx = size / 2;
  const cy = size / 2;
  return (
    <div style={{ position: 'relative', width: size, height: size + 20, margin: '0 auto' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <defs>
          <linearGradient id="gaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#22c55e" />
            <stop offset="40%" stopColor="#eab308" />
            <stop offset="70%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#ef4444" />
          </linearGradient>
        </defs>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={stroke} />
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={`${circ * 0.7}`} strokeDashoffset={offset}
          transform={`rotate(135 ${cx} ${cy})`} style={{ transition: 'stroke-dashoffset 0.8s ease' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontSize: size * 0.28, fontWeight: 800, color, lineHeight: 1 }}>{Math.round(clamped)}</div>
        <div style={{ fontSize: size * 0.11, color: 'var(--text, #f8fafc)', marginTop: 2 }}>{label || '%'}</div>
      </div>
    </div>
  );
};

export const RiskSpecMethod: React.FC<{ subTab?: string }> = ({ subTab }) => {
  const linked = useDataLink();
  /** Женский слой: пол профиля — тот же вход, что у экрана «Риски» и калькулятора. */
  const profileSex: 'male' | 'female' = linked.profile?.settings?.personal?.sex === 'female' ? 'female' : 'male';
  const course = linked.course || [];
  const labs = linked.labs || [];
  const [forceNoLabs, setForceNoLabs] = useState(false);
  const [supportIds, setSupportIds] = useState<string[]>([]);
  const [expandedOrgan, setExpandedOrgan] = useState<string | null>(null);
  const [showExplanation, setShowExplanation] = useState(false);
  const [showInputs, setShowInputs] = useState(false);

  useEffect(() => {
    const loadSupport = () => {
      try {
        const sr = JSON.parse(localStorage.getItem('he_support_risk') || 'null');
        if (sr && Array.isArray(sr.subs)) {
          const subs = sr.subs.map((id: string) => id.toLowerCase());
          const procs = Array.isArray(sr.procedures) ? sr.procedures.map((id: string) => id.toLowerCase()) : [];
          setSupportIds([...subs, ...procs]);
        }
      } catch {}
    };
    loadSupport();
    // Живое обновление: калькулятор может пересчитать поддержку ПОСЛЕ монтирования
    // вкладки — слушаем storage-события и возврат фокуса на окно.
    window.addEventListener('storage', loadSupport);
    window.addEventListener('focus', loadSupport);
    return () => {
      window.removeEventListener('storage', loadSupport);
      window.removeEventListener('focus', loadSupport);
    };
  }, []);

  const courseSummary = useMemo(() => {
    if (!course.length) return null;
    const validCourse = course.filter(c => { const d = Number(c.doseValue); return Number.isFinite(d) && d > 0; });
    const doses = validCourse.map(c => Number(c.doseValue));
    const totalDose = doses.reduce((s, v) => s + v, 0);
    const totalWeeks = Math.max(1, courseDurationWeeks(validCourse));
    const mapped = validCourse.map(c => classifyCourseDrug(c.substanceId || ''));
    const drugClasses: string[] = [...new Set(mapped.map(m => m.drugClass))];
    const hasAAS = drugClasses.includes('aas');
    const hasGH = drugClasses.includes('gh');
    const hasInsulin = drugClasses.includes('insulin');
    let drugClass: 'aas' | 'gh' | 'insulin' | 'thermo' | 'thyroid' | 'glp1' | 'sarm' | 'pct' = 'aas';
    if (drugClasses.length === 1) drugClass = drugClasses[0] as any;
    else if (hasAAS) drugClass = 'aas';
    else if (hasGH) drugClass = 'gh';
    else if (hasInsulin) drugClass = 'insulin';
    else if (drugClasses[0]) drugClass = drugClasses[0] as any;
    const avgDose = doses.length > 0 ? Math.round(totalDose / doses.length) : 0;
    const form: 'inject' | 'oral' = mapped.some(m => m.form === 'oral') ? 'oral' : 'inject';
    return { drugClass, avgDose, totalWeeks, form, combos: drugClasses.length, count: course.length, classes: drugClasses, invalidDoseCount: course.length - validCourse.length };
  }, [course]);

  // Проход 169: покрытие считается по кодам склада — `EGFR` (не `eGFR`) и `NA`
  // (не `Na`) раньше не совпадали с ключами, и покрытие занижалось на два анализа.
  // Проход 182: `readFlatLabs` переводит единицу бланка в единицу расчёта и
  // отдельно называет записи, которые перевести нечем (КФК-МВ Е/л против нормы
  // в нг/мл): они не исчезают молча — см. подпись под списком.
  const flatLabs = useMemo(() => readFlatLabs(labs), [labs]);
  const labMap = useMemo(() => canonicalLabValues(flatLabs.values), [flatLabs]);
  // Показ без двойного счёта: если у анализа есть канон-ключ, его прежнее имя
  // (например, `TC` рядом с `CHOL`) в списке не печатается второй строкой.
  const displayLabs = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [code, value] of Object.entries(labMap)) {
      const canon = LEGACY_LAB_CODES[code.trim().toUpperCase()];
      if (canon && labMap[canon] !== undefined) continue;
      out[code] = value;
    }
    return out;
  }, [labMap]);
  const labCount = Object.keys(displayLabs).length;

  // ── Авто-расчёт (useMemo) — результат вычисляется при изменении любых входных данных ──
  // ЕДИНЫЙ строитель входа (buildTzInputCore) с калькулятором поддержки: та же
  // нормализация анализов, тот же phase-множитель, те же nutrition/training.
  // Если калькулятор открыт — его snapshot (he_calc_tz_input) даёт полную идентичность.
  const readCalcSnapshot = (): TzSpecInput | null => {
    // Подпись текущего курса: снапшот от ДРУГОГО состава/недели отвергается,
    // иначе вкладка «Риски» показывала цифры старого курса до 24 часов.
    const sig = course.length > 0
      ? courseSignature(course.map(c => ({ id: c.substanceId || '', dose: c.doseValue || 0 })))
      : undefined;
    return readCalcSnapshotShared(sig);
  };
  // NOTE: state + storage/focus, а не useMemo([]): калькулятор может сохранить
  // свежий снапшот ПОСЛЕ монтирования вкладки — иначе «идентичные цифры»
  // молча оставались вчерашними (снапшот имел приоритет над живыми данными).
  const [calcSnapshot, setCalcSnapshot] = useState<TzSpecInput | null>(() => readCalcSnapshot());
  useEffect(() => {
    const reload = () => setCalcSnapshot(readCalcSnapshot());
    window.addEventListener('storage', reload);
    window.addEventListener('focus', reload);
    return () => {
      window.removeEventListener('storage', reload);
      window.removeEventListener('focus', reload);
    };
  }, []);
  const buildInputs = useMemo((): TzSpecInput | null => {
    // Ревью P2-1: «Без анализов» обязан работать и в ветке снапшота. Раньше
    // кнопка меняла только вид, а модель продолжала считать по анализам
    // калькулятора — рядом стояли «Штраф активирован» и штраф из снапшота.
    if (calcSnapshot) {
      const base = forceNoLabs
        ? { ...calcSnapshot, labValues: {}, labCoverage: riskLabCoverage(NO_LABS) }
        : calcSnapshot;
      const next: TzSpecInput = { ...base };
      if (profileSex === 'female') next.sex = 'female';
      else delete next.sex;
      return next;
    }
    if (!courseSummary) return null;
    // Нулевая/невалидная доза НЕ подменяется «средними 250 мг»: такой препарат
    // в расчёт не идёт (честность важнее красивой цифры).
    const drugs = course.map(c => {
      const dose = Number(c.doseValue);
      if (!Number.isFinite(dose) || dose <= 0) return null;
      const m = classifyCourseDrug(c.substanceId || '');
      return {
        drugClass: m.drugClass,
        drugName: m.canon,
        dose,
        form: m.form,
        startWeek: c.startWeek,
        endWeek: c.endWeek,
      };
    }).filter((d): d is NonNullable<typeof d> => d !== null);
    if (drugs.length === 0) return null;
    const prof: any = linked.profile?.settings || {};
    const training = prof?.lifestyle ? {
      hasHIIT: (prof.lifestyle.workoutsPerWeek || 3) >= 4,
      weeklyMinutes: (prof.lifestyle.workoutsPerWeek || 3) * (prof.lifestyle.avgWorkoutMinutes || 60),
      volumeTonnes: 8000,
      lissMinutesPerWeek: 60,
    } : undefined;
    const nutrition = prof?.nutrition ? {
      proteinPerKg: prof.nutrition.proteinGPerKg || 1.8,
      fiberG: prof.nutrition.fiberG || 25,
      omega3G: prof.nutrition.omega3 ? 1.5 : 0.5,
      sodiumG: (prof.nutrition.sodiumMg || 3000) / 1000,
      potassiumG: (prof.nutrition.potassiumMg || 3000) / 1000,
      waterL: prof.nutrition.waterL || 2,
      calories: prof.nutrition.calories || 2500,
    } : undefined;
    return buildTzInputCore({
      drugs,
      duration: courseSummary.totalWeeks,
      labs: forceNoLabs ? {} : labMap,
      phaseKey: 'course',
      training,
      nutrition,
      genetics: prof?.genetics,
      // Женские лабораторные пороги — тот же вход, что у калькулятора.
      sex: profileSex,
    }, supportIds);
  }, [courseSummary, course, forceNoLabs, labMap, supportIds, calcSnapshot, linked.profile, profileSex]);

  const result = useMemo<TzSpecResult | null>(() => {
    if (!buildInputs) return null;
    return calculateTzSpecRisk(buildInputs);
  }, [buildInputs]);
  const noData = result?.riskStatus === 'no_data';

  // Проход 207: «покрытие анализами» — то же число, что у модели. Раньше здесь
  // жил свой список 16 кодов: три анализа из него давали
  // 19 %, пока модель на той же карточке считала 0.3 + 0.04 × 3 = 0.42, и
  // недельная динамика шла по экранному числу — два счётчика одной величины.
  // Проход 207 (ревью P1): карта берётся из того, что ушло В МОДЕЛЬ, а не из
  // живого бланка: в ветке снапшота калькулятора к `labValues` уже добавлены
  // производные `HOMA`/`EGFR`, и подпись обязана считать их же.
  const inputLabs = buildInputs?.labValues ?? (forceNoLabs ? NO_LABS : labMap);
  // Ключи снапшота могут быть легаси-написаниями (`eGFR`, `TC`): модель их
  // канонизирует, поэтому счётчик считает по той же канонической карте.
  const modelLabs = canonicalLabValues(inputLabs);
  const presentCount = RISK_LAB_MARKERS.filter((c) => modelLabs[c] !== undefined).length;
  /** Сколько маркеров нужно, чтобы вес покрытия упёрся в 1 (формула модели). */
  const covSaturatesAt = Math.ceil((1 - LAB_COVERAGE_BASE) / LAB_COVERAGE_STEP);
  // Покрытие берём у модели: снапшот несёт свой `labCoverage`, собранный над его
  // картой, и пересчёт на экране мог бы разойтись с `U_i` на той же карточке.
  const dCov = result?.d_cov ?? riskLabCoverage(inputLabs);

  // ── Понедельная динамика — единый движок (PK-накопление/распад, per-drug T,
  // активные комбинации, пол). Раньше здесь жил отдельный цикл, расходившийся
  // с движком: у препарата, начатого позже, T считался от общей недели, а не
  // от недель приёма, и хвост распада не соответствовал calculateTzSpecRiskTimeline.
  const weeklyData = useMemo(() => {
    if (!buildInputs || !result) return null;
    const validCourse = course.filter(c => { const d = Number(c.doseValue); return Number.isFinite(d) && d > 0; });
    const tailWeeks = validCourse.length
      ? Math.max(
          8,
          validCourse.reduce((m, c) => {
            const hl = (PHARMA_DB as any)?.[(c.substanceId || '').toLowerCase()]?.pk?.halfLifeHours ?? 168;
            const ew = Number(c.endWeek) > 0 ? Number(c.endWeek) : 12;
            return Math.max(m, ew + Math.ceil((hl / 168) * 3));
          }, 0),
        )
      : undefined;
    const series = calculateTzSpecRiskTimeline(buildInputs, tailWeeks);
    if (series.length === 0) return null;
    return [{ week: 0, risk: 0 }, ...series.map(w => ({ week: w.week, risk: w.overallAfter }))];
  }, [buildInputs, result, course]);

  // ── Анализы (верификация) — не зависит от курса ──
  if (subTab === 'analyses') {
    return (
      <div>
        {/* Тот же набор анализов, что у движка (снапшот калькулятора приоритетнее) — иначе
            цифры верификации во вкладке расходятся с карточкой «верифицировано анализами» */}
        <RiskVerificationList labMap={buildInputs?.labValues || labMap} result={result} />
      </div>
    );
  }

  // ── 3D-вкладка: анатомическая модель бодибилдера с органами и риском ──
  if (subTab === 'tz_3d') {
    return (
      <div className="risk-3d-tab" style={{ padding: '4px 0 60px' }}>
        <div style={CARD}>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
            🧊 3D-модель бодибилдера и органов
          </div>
          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
            Анатомическое экорше: 41 группа мышц, полупрозрачная кожа и все органы (включая мозг) строго на своих
            местах. Нажмите орган на модели или кнопку ниже — покажем его риск; «Все органы» — сводка по всем системам.
          </div>
        </div>
        {!result ? (
          <div style={{ ...CARD, padding: '28px 16px', textAlign: 'center' }}>
            <div style={{ fontSize: 44, marginBottom: 10, opacity: 0.6 }}>🧊</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
              3D-модель доступна после расчёта риска
            </div>
            <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.55, maxWidth: 340, margin: '0 auto' }}>
              {!courseSummary
                ? 'Добавьте препараты с дозой во вкладке «Фарма» → «Курс» — тогда риск по органам будет реальным, а не нулевым.'
                : 'В курсе нет препаратов с корректной дозой — укажите дозу, иначе риск по органам посчитать нельзя.'}
            </div>
          </div>
        ) : (
          <Suspense
            fallback={
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--text, #f8fafc)', fontSize: 13 }}>
                Загрузка 3D-модели…
              </div>
            }
          >
            <TZRisk3DModel tzResult={result} sex={profileSex} />
          </Suspense>
        )}
      </div>
    );
  }

  // ── Нет курса ──
  if (!courseSummary) {
    return (
      <div style={{ padding: '40px 16px', textAlign: 'center' }}>
        <div style={{ fontSize: 48, marginBottom: 12, opacity: 0.6 }}>🧬</div>
        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>Механизм-ориентированная модель</div>
        <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.55, maxWidth: 320, margin: '0 auto' }}>
          Добавьте препараты во вкладке «Фарма» → «Курс», чтобы увидеть интегральный риск по 6 системам и 28 механизмам
        </div>
      </div>
    );
  }

  // Курс есть, но все дозы нулевые/невалидные: не показываем «0 %» как безопасность.
  if (!result) {
    return (
      <div style={{ padding: '40px 16px', textAlign: 'center' }}>
        <div style={{ fontSize: 48, marginBottom: 12, opacity: 0.6 }}>⚠️</div>
        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
          Риск не рассчитан
        </div>
        <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.55, maxWidth: 340, margin: '0 auto' }}>
          В курсе нет препаратов с корректной дозой — укажите дозы во вкладке «Фарма» → «Курс». Нулевая доза не
          подменяется средними значениями.
        </div>
      </div>
    );
  }

  return (
    <div className="risk-spec" style={{ padding: '4px 0 80px' }}>

      {/* ── HERO CARD: интегральный риск ── */}
      <div style={{
        ...CARD,
        padding: '20px 16px',
        background: `var(--surface-1, #12161d)`,
        border: `1px solid ${noData ? 'var(--border-subtle, rgba(255,255,255,0.08))' : `${riskColor(result.overallAfter)}18`}`,
      }}>
        <div style={{ textAlign: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>
            Интегральный риск
          </div>
          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontFamily: 'monospace', lineHeight: 1.4 }}>
            R = Σ(w × m × E × U × Π(1−k*)) · агрегация: RSS (√Σp², евклидова норма)
          </div>
          {calcSnapshot && !forceNoLabs && (
            <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700, background:'rgba(34,197,94,0.08)', border:'1px solid rgba(34,197,94,0.22)', borderRadius:8, padding:'6px 10px' }}>
              ⚡ Цифры идентичны калькулятору поддержки (единый вход: поддержка, фаза, анализы, питание)
            </div>
          )}
          {!calcSnapshot && supportIds.length === 0 && (
            <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700, background:'rgba(245,158,11,0.08)', border:'1px solid rgba(245,158,11,0.24)', borderRadius:8, padding:'6px 10px' }}>
              ⚠ Поддержка не выбрана — «с поддержкой» = «без поддержки». Откройте калькулятор поддержки, чтобы учесть план.
            </div>
          )}
          {courseSummary.invalidDoseCount > 0 && (
            <div data-invalid-dose-warning style={{ marginTop: 8, fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700, background:'rgba(245,158,11,0.08)', border:'1px solid rgba(245,158,11,0.24)', borderRadius:8, padding:'6px 10px' }}>
              ⚠ Препаратов без корректной дозы: {courseSummary.invalidDoseCount} — они не учтены в расчёте (доза не подменяется средними значениями).
            </div>
          )}
          {/* Честность: препараты без записи в DRUG_DB не моделируются, их вклад
              принят за 0 → цифры занижены. Раньше экран этого не показывал. */}
          {result && result.riskStatus !== 'ok' && (
            <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700, background:'rgba(239,68,68,0.08)', border:'1px solid rgba(239,68,68,0.24)', borderRadius:8, padding:'6px 10px', lineHeight:1.45 }}>
              {result.riskStatus === 'no_data'
                ? '⛔ Риск НЕ рассчитан: ни один препарат курса не смоделирован — проценты ниже не значат «всё хорошо».'
                : '⚠ Расчёт неполный: часть препаратов не смоделирована, их вклад принят за 0 — проценты занижены.'}
              {result.unmodeledDrugs?.length > 0 && (
                <div style={{ fontSize: 11, fontWeight: 600, opacity: 0.85, marginTop: 4 }}>
                  Не учтено: {result.unmodeledDrugs.join(', ')}
                </div>
              )}
            </div>
          )}
          {/* Честность покрытия: для веществ без кураторской записи механизмы
              выведены из токенов каталога (q='C', k ≤ 0.12). Это правдоподобная
              оценка, а не доказанная — говорим прямо, иначе % покрытия выглядит
              как посчитанный по ТЗ-таблице. */}
          {result && result.derivedSupport?.length > 0 && (
            <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 700, background:'rgba(139,92,246,0.08)', border:'1px solid rgba(139,92,246,0.28)', borderRadius:8, padding:'6px 10px', lineHeight:1.45 }}>
              ℹ️ Оценочно (механизмы выведены из каталога, q=C, k≤0.12 — не доказательная база): {result.derivedSupport.join(', ')}
            </div>
          )}
        </div>

        {result && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, flexWrap: 'wrap' }}>
              <div style={{ textAlign: 'center', minWidth: 110, flex:1, padding:'12px 8px', borderRadius:14, background:'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 800, marginBottom: 6, textTransform: 'uppercase' }}>Без поддержки</div>
                <div data-risk-overall="raw" style={{ fontSize: 42, fontWeight: 900, color: noData ? 'var(--text, #f8fafc)' : riskColor(result.overallRaw), lineHeight: 1 }}>
                  {noData ? '—' : Math.round(result.overallRaw)}
                  {!noData && <span style={{ fontSize: 16, fontWeight: 400, color: 'var(--text, #f8fafc)' }}>%</span>}
                </div>
              </div>
              <div style={{ fontSize: 22, color: 'var(--text, #f8fafc)', fontWeight: 800 }}>→</div>
              <div style={{ textAlign: 'center', minWidth: 110, flex:1, padding:'12px 8px', borderRadius:14, background:'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 800, marginBottom: 6, textTransform: 'uppercase' }}>С поддержкой</div>
                <div data-risk-overall="after" style={{ fontSize: 42, fontWeight: 900, color: noData ? 'var(--text, #f8fafc)' : riskColor(result.overallAfter), lineHeight: 1 }}>
                  {noData ? '—' : Math.round(result.overallAfter)}
                  {!noData && <span style={{ fontSize: 16, fontWeight: 400, color: 'var(--text, #f8fafc)' }}>%</span>}
                </div>
              </div>
            </div>

            <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center' }}>
              <div style={{
                padding: '6px 16px', borderRadius: 'var(--ath-radius, 14px)',
                background: noData ? 'var(--surface-subtle, rgba(255,255,255,0.045))' : riskColor(result.overallAfter) + '18',
                border: `1px solid ${noData ? 'var(--border-subtle, rgba(255,255,255,0.08))' : `${riskColor(result.overallAfter)}33`}`,
                fontSize: 12, fontWeight: 700, color: noData ? 'var(--text, #f8fafc)' : riskColor(result.overallAfter),
              }}>
                {noData ? 'Нет данных · расчёт не выполнен' : `${riskLabel(result.overallAfter)} · Kp = ${result.k_protect_overall}%`}
              </div>
            </div>

            <div style={{ marginTop: 12, height: 8, background: 'var(--surface-subtle, rgba(255,255,255,0.045))', borderRadius: 4, overflow: 'hidden' }}>
              <div style={{ height: '100%', borderRadius: 4, background: `${noData ? 'transparent' : riskColor(result.overallAfter)}`,
                width: `${noData ? 0 : Math.min(100, result.overallAfter)}%`, transition: 'width 0.6s ease' }} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 10, fontSize: 12, color: 'var(--text, #f8fafc)', flexWrap:'wrap', fontWeight:600 }}>
              <span style={{ padding:'4px 10px', borderRadius:999, background:'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>D_cov: {result.d_cov.toFixed(1)}</span>
              {/* 26 сен 2026 (E0.8): множитель U показываем и в процентах — «×1.22»
                  без расшифровки читается как «что-то с масштабом», а пользователю
                  нужно знать, насколько индекс раздут из-за нехватки анализов. */}
              <span style={{ padding:'4px 10px', borderRadius:999, background:'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                U: ×{result.u_i.toFixed(2)}{result.u_i > 1.001 ? ` (+${Math.round((result.u_i - 1) * 100)}% неопределённости)` : ' (без надбавки)'}
              </span>
              <span style={{ padding:'4px 10px', borderRadius:999, background:'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>Поддержка: {result.supportCount} веществ</span>
              {(() => {
                // Честное покрытие: доля механизмов риска, закрытых поддержкой.
                // Kp выше — снижение ОБЩЕГО риска, это разные величины.
                const mc = mechanismCoverageOf(result);
                if (mc.total === 0) return null;
                return (
                  <span title="Механизмы, дающие риск в этом курсе, которые закрыты поддержкой (k > 0). Не то же самое, что Kp."
                    style={{ padding:'4px 10px', borderRadius:999, background:'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                    Механизмы: {mc.covered}/{mc.total} закрыто
                  </span>
                );
              })()}
            </div>

            {result.overallVerification !== undefined && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, padding: '10px 12px', borderRadius: 12, minHeight:48,
                background: result.overallVerification >= 0.5 ? 'rgba(34,197,94,0.08)' : 'rgba(245,158,11,0.10)',
                border: `1px solid ${result.overallVerification >= 0.5 ? 'rgba(34,197,94,0.24)' : 'rgba(245,158,11,0.28)'}`,
                fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight:700, lineHeight:1.4,
              }}>
                {result.overallVerification >= 0.5 ? '🔬' : '⚠'} Индекс риска · верифицировано анализами: {Math.round(result.overallVerification * 100)}% систем
                {result.overallVerification < 0.5 && <span style={{ color: 'var(--text, #f8fafc)' }}>— оценка по фармакологии, сдайте анализы</span>}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── СИСТЕМЫ: ключевые карточки + быстрая навигация ── */}
      {result && (
        <div className="risk-systems" style={CARD}>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 4, height: 20, borderRadius: 2, background: ACCENT, display: 'inline-block' }} />
            Риск по системам
            <span style={{ marginLeft:'auto', fontSize:12, fontWeight:700, color: 'var(--text, #f8fafc)', padding:'4px 10px', borderRadius:999, background:'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>{result.organs.length} систем</span>
          </div>
          <div className="risk-systems-nav" style={{ display:'flex', gap:8, overflowX:'auto', padding:'2px 2px 10px', scrollbarWidth:'none' }}>
            {result.organs.map((o: TzSpecOrganResult) => (
              <button key={o.id} onClick={() => setExpandedOrgan(expandedOrgan === o.id ? null : o.id)} aria-label={o.name} style={{ flexShrink:0, minHeight:48, padding:'8px 14px', borderRadius:999, fontSize:13, fontWeight:800, cursor:'pointer', background: expandedOrgan===o.id && !noData ? `${riskColor(o.afterPercent)}26` : 'var(--surface-2, #181d26)', border: expandedOrgan===o.id && !noData ? `1px solid ${riskColor(o.afterPercent)}66` : '1px solid rgba(255,255,255,0.10)', color: 'var(--text, #f8fafc)', display:'flex', alignItems:'center', gap:6 }}>
                <span>{o.icon}</span> {noData ? '—' : `${Math.round(o.afterPercent)}%`}
              </button>
            ))}
          </div>

          {result.organs.map((organ: TzSpecOrganResult) => {
            const sc = SYSTEM_COLORS[organ.id] || { accent: ACCENT, bg: 'var(--surface-subtle, rgba(255,255,255,0.045))', border: 'var(--surface-2, #181d26)' };
            const isExpanded = expandedOrgan === organ.id;
            const delta = organ.rawPercent - organ.afterPercent;
            const protectedMechs = organ.mechanisms.filter(m => m.k_used > 0).length;
            const totalMechs = organ.mechanisms.length;

            return (
              <div key={organ.id} className="risk-system-card" data-system={organ.id} style={{
                marginBottom: 10, borderRadius: 'var(--ath-radius, 14px)', overflow: 'hidden',
                border: `1px solid ${sc.border}`,
                background: sc.bg, boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
              }}>
                {/* Header — тач 56px */}
                <div onClick={() => setExpandedOrgan(isExpanded ? null : organ.id)} role="button" tabIndex={0} onKeyDown={e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); setExpandedOrgan(isExpanded ? null : organ.id); }}} style={{
                  display: 'flex', alignItems: 'center', gap: 10, padding: '14px 12px', minHeight:64,
                  cursor: 'pointer', userSelect: 'none',
                }}>
                  <span style={{ width:44, height:44, borderRadius:13, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, fontSize: 22, background:'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>{organ.icon}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', lineHeight:1.2 }}>{organ.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 3, lineHeight:1.35 }}>
                      {totalMechs} мех. · защищено {protectedMechs}/{totalMechs}
                      {delta > 0 && <span style={{ color: '#4ade80', marginLeft: 6, fontWeight:800 }}>↓{Math.round(delta)}%</span>}
                      {organ.verification !== undefined && organ.verification < 0.5 && (
                        <span style={{ color: 'var(--text, #f8fafc)', marginLeft: 6, fontWeight:700 }}>
                          {/* 26 сен 2026 (E0.8): рядом с меткой показываем ВЕЛИЧИНУ
                              неопределённости индекса (+X%), которая реально применяется
                              в расчёте (U_i = 1 + 0.25·(1−d_cov)).
                              ВАЖНО: это НЕ то же самое, что `verification` ниже —
                              verification = доля систем с релевантными маркерами,
                              U_i = насколько расширен индекс из-за отсутствия анализов.
                              Раньше число применялось молча, и метка «не верифицировано»
                              ничего не говорила о том, насколько велик разброс. */}
                          ⚠ не верифицировано
                          <span style={{ color:'#f59e0b' }}> · индекс +{Math.round((result.u_i - 1) * 100)}%</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink:0 }}>
                    <div data-organ-percent={organ.id} style={{ fontSize: 22, fontWeight: 900, color: noData ? 'var(--text, #f8fafc)' : riskColor(organ.afterPercent), lineHeight:1 }}>
                      {noData ? '—' : Math.round(organ.afterPercent)}{!noData && <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text, #f8fafc)' }}>%</span>}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginTop:2 }}>
                      raw {noData ? '—' : `${Math.round(organ.rawPercent)}%`}
                    </div>
                  </div>
                  <span style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginLeft: 2, width:32, height:32, borderRadius:999, display:'flex', alignItems:'center', justifyContent:'center', background:'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', flexShrink:0 }}>
                    {isExpanded ? '▲' : '▼'}
                  </span>
                </div>

                {/* Progress bar */}
                <div style={{ height: 6, background: 'var(--surface-2, #181d26)', margin: '0 12px', borderRadius: 999, overflow: 'hidden' }}>
                  <div style={{
                    height: '100%', width: `${noData ? 0 : Math.min(100, organ.afterPercent)}%`,
                    background: sc.accent, borderRadius: 999, transition: 'width 0.5s ease',
                  }} />
                </div>

                {/* Expanded mechanisms */}
                {isExpanded && (
                  <div style={{ padding: '10px 12px 14px', borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', marginTop: 8 }}>
                    {organ.mechanisms.map((m: TzSpecMechanismResult) => {
                      const reduction = Math.round(m.raw - m.afterSupport);
                      const hasProtection = m.k_used > 0;
                      return (
                        <div key={m.id} style={{
                          display: 'flex', alignItems: 'center', gap: 10, padding: '10px 10px',
                          borderRadius: 12, marginBottom: 6,
                          background: hasProtection ? 'rgba(0,230,138,0.06)' : 'var(--surface-subtle, rgba(255,255,255,0.045))',
                          border: hasProtection ? '1px solid rgba(0,230,138,0.16)' : '1px solid rgba(255,255,255,0.06)',
                        }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)', lineHeight: 1.4 }}>
                              {m.name}
                            </div>
                            <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap:'wrap' }}>
                              <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 700, ...GlassChip, padding: '4px 9px' }}>
                                w={m.weight}
                              </span>
                              <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 700, ...GlassChip, padding: '4px 9px' }}>
                                m={m.m_i}
                              </span>
                              <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 700, ...GlassChip, padding: '4px 9px' }}>
                                E={m.E_i.toFixed(1)}
                              </span>
                            </div>
                          </div>
                          <div style={{ textAlign: 'right', whiteSpace: 'nowrap', flexShrink:0 }}>
                            <div style={{ fontSize: 13, fontWeight: 800, color: noData ? 'var(--text, #f8fafc)' : hasProtection ? '#4ade80' : '#f87171' }}>
                              {noData ? '—' : `${m.rawPercent}% → ${m.afterPercent}%`}
                            </div>
                            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text, #f8fafc)', marginTop:2 }}>
                              {noData ? '—' : `${Math.round(m.raw)} → ${Math.round(m.afterSupport)} баллов`}
                            </div>
                            {hasProtection && !noData && (
                              <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 700, marginTop:2 }}>
                                ↓{m.k_used}% · Q={m.q_label}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {organ.floors && organ.floors.length > 0 && (
                      <div style={{ marginTop: 6, padding: '10px 12px', borderRadius: 12, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.24)' }}>
                        {organ.floors.map((f, i) => (
                          <div key={i} style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.5, fontWeight:600 }}>
                            ⚓ {f.label}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── ПОНЕДЕЛЬНАЯ ДИНАМИКА ── */}
      {!noData && weeklyData && weeklyData.length > 0 && (
        <div className="risk-weekly" style={CARD}>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 4, height: 20, borderRadius: 2, background: '#3b82f6', display: 'inline-block' }} />
            Динамика риска по неделям
          </div>
          <WeeklyRiskChartSVG data={weeklyData} />
        </div>
      )}

      {/* ── ВХОДНЫЕ ДАННЫЕ (сворачиваемые) — APK PRO: 44px, белый ── */}
      <div className="risk-inputs" style={CARD}>
        <div onClick={() => setShowInputs(!showInputs)} role="button" tabIndex={0} onKeyDown={e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); setShowInputs(!showInputs); }}} style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight:48,
          cursor: 'pointer', userSelect: 'none',
        }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
            📋 Входные данные расчёта
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', gap: 6, fontSize: 12, fontWeight:700 }}>
              <span style={{ color: 'var(--text, #f8fafc)', padding:'4px 9px', borderRadius:999, background:'rgba(139,92,246,0.12)', border:'1px solid rgba(139,92,246,0.22)' }}>{courseSummary.count} преп.</span>
              <span style={{ color: 'var(--text, #f8fafc)', padding:'4px 9px', borderRadius:999, background:'rgba(59,130,246,0.12)', border:'1px solid rgba(59,130,246,0.22)' }}>{presentCount} марк.</span>
              <span style={{ color: 'var(--text, #f8fafc)', padding:'4px 9px', borderRadius:999, background:'rgba(34,197,94,0.12)', border:'1px solid rgba(34,197,94,0.22)' }}>{supportIds.length} поддерж.</span>
            </div>
            <span style={{ fontSize: 12, color: 'var(--text, #f8fafc)', width:32, height:32, borderRadius:999, display:'flex', alignItems:'center', justifyContent:'center', background:'var(--surface-2, #181d26)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>{showInputs ? '▲' : '▼'}</span>
          </div>
        </div>

        {showInputs && (
          <div style={{ marginTop: 12 }}>
            {/* Курс */}
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>💉 Курс</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                {[
                  { label: 'Класс', value: `${DRUG_CLASSES[courseSummary.drugClass]?.icon || ''} ${courseSummary.classes.join(' + ') || '—'}`, color: 'var(--text, #f8fafc)' },
                  { label: 'Препаратов', value: `${courseSummary.count} шт`, color: 'var(--text, #f8fafc)' },
                  { label: 'Средняя доза', value: courseSummary.classes.length > 1 ? 'смешанный курс' : `${courseSummary.avgDose} ${DRUG_CLASSES[courseSummary.drugClass]?.doseLabel || ''}`, color: 'var(--text, #f8fafc)' },
                  { label: 'Длительность', value: `${courseSummary.totalWeeks} нед`, color: 'var(--text, #f8fafc)' },
                  { label: 'Форма', value: courseSummary.form === 'oral' ? 'Перорально' : 'Инъекции', color: 'var(--text, #f8fafc)' },
                  { label: 'Комбинаций', value: `${courseSummary.combos}`, color: 'var(--text, #f8fafc)' },
                ].map((item, i) => (
                  <div key={i} style={{ padding: '10px 10px', borderRadius: 12, background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))' }}>
                    <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>{item.label}</div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: item.color, marginTop:2 }}>{item.value}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Лаборатория */}
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>🧪 Лаборатория</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button onClick={() => setForceNoLabs(!forceNoLabs)} style={{
                  minHeight:48, padding: '10px 16px', borderRadius: 999, fontSize: 13, fontWeight: 800, cursor: 'pointer',
                  background: forceNoLabs ? 'rgba(239,68,68,0.15)' : 'rgba(59,130,246,0.10)',
                  border: forceNoLabs ? '1px solid rgba(239,68,68,0.45)' : '1px solid rgba(59,130,246,0.28)',
                  color: 'var(--text, #f8fafc)',
                }}>
                  {forceNoLabs ? 'Штраф активирован' : 'Без анализов'}
                </button>
                <span
                  style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 600 }}
                  title={`Покрытие модели (d_cov) = ${Math.round(dCov * 100)} %: вес насыщается на ${covSaturatesAt} маркерах, поэтому 100 % не значит «все ${RISK_LAB_MARKERS.length} сданы»`}
                >
                  {`${presentCount} из ${RISK_LAB_MARKERS.length} маркеров модели · штраф неопределённости ×${(result?.u_i ?? 1 + 0.25 * (1 - dCov)).toFixed(2)}`}
                </span>
              </div>
              {labCount > 0 && !forceNoLabs && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                  {Object.entries(displayLabs).slice(0, 16).map(([code, val]) => {
                    // Проход 183: число без единицы читается неверно — HCT 45 и 0.45,
                    // E2 45 пг/мл и 45 пмоль/л — разные клинические факты. Число показано
                    // в единице расчёта, её и печатаем (`flatLabUnit`); у индексов без
                    // единицы (HOMA-IR, INR) приписки нет.
                    const unit = flatLabUnit(code);
                    return (
                      <span key={code} style={{ ...GlassChip, fontSize: 12, fontWeight:700, padding:'6px 10px', background: 'rgba(59,130,246,0.10)', border: '1px solid rgba(59,130,246,0.22)', color: 'var(--text, #f8fafc)' }}>
                        {code}: {val}{unit ? ` ${unit}` : ''}
                      </span>
                    );
                  })}
                  {Object.keys(displayLabs).length > 16 && (
                    <span style={{ fontSize: 12, color: 'var(--text, #f8fafc)', padding: '6px 0' }}>
                      +{Object.keys(displayLabs).length - 16} ещё
                    </span>
                  )}
                </div>
              )}
              {flatLabs.unread.length > 0 && !forceNoLabs && (
                <div data-labs-unread style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                  {flatLabs.unread.map(u => (
                    <span key={u.code} style={{ ...GlassChip, fontSize: 11, fontWeight: 700, padding: '6px 10px', background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,0.30)', color: 'var(--text, #f8fafc)' }}>
                      ⚠ {ucumInfo(u.code)?.name ?? u.code}: {u.value} {u.unit} — пересчёта в {flatLabUnit(u.code)} нет, в расчёт не вошло
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Поддержка */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>💊 Поддержка</div>
              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight:1.5 }}>
                {supportIds.length > 0
                  ? `Активна: ${supportIds.join(', ')} (${supportIds.length} веществ)`
                  : 'Нет активной поддержки. Добавьте в «Поддержка» → «Калькулятор».'}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── ОБОСНОВАНИЕ ── */}
      {result && (
        <div style={CARD}>
          <button onClick={() => setShowExplanation(!showExplanation)} style={{
            width: '100%', minHeight:48, padding: '12px 14px', borderRadius: 12, cursor: 'pointer', textAlign: 'center',
            background: 'rgba(0,230,138,0.08)', border: '1px solid rgba(0,230,138,0.20)',
            color: 'var(--text, #f8fafc)', fontSize: 13, fontWeight: 800, letterSpacing: 0.3,
          }}>
            {showExplanation ? '▲ Скрыть обоснование' : '▼ Пошаговое обоснование расчёта'}
          </button>
          {showExplanation && (
            <div style={{
              marginTop: 8, padding: 14, borderRadius: 12,
              background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.7,
              whiteSpace: 'pre-wrap', fontFamily: 'monospace',
            }}>
              {result.explanation}
            </div>
          )}
        </div>
      )}

      {/* ── МЕТОДОЛОГИЯ ── */}
      <div style={{ ...CARD, border: '1px solid rgba(0,230,138,0.20)' }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 8 }}>📐 Методология</div>
        <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.65 }}>
          <b>R = Σ(w × m × E × U × Π(1−k*))</b><br />
          <b>w</b> (1–4) — вес механизма · <b>m</b> (0–3) — выраженность · <b>E</b> = D×T×F×C — экспозиция<br />
          <b>U</b> — штраф за неполноту лабораторных данных · <b>k*</b> — скорректированная защита поддержкой<br />
          Категории: <span style={{ color: 'var(--text, #f8fafc)', fontWeight:700 }}>0–24% низкий</span> · <span style={{ color: 'var(--text, #f8fafc)', fontWeight:700 }}>25–49% умеренный</span> · <span style={{ color: 'var(--text, #f8fafc)', fontWeight:700 }}>50–74% высокий</span> · <span style={{ color: 'var(--text, #f8fafc)', fontWeight:700 }}>75–100% очень высокий</span>
        </div>
      </div>
    </div>
  );
};

// ── SVG Chart Component ──
const WeeklyRiskChartSVG: React.FC<{ data: { week: number; risk: number }[] }> = ({ data }) => {
  const chartH = 120;
  const chartW = 320;
  const pad = { t: 16, r: 8, b: 28, l: 32 };
  const plotW = chartW - pad.l - pad.r;
  const plotH = chartH - pad.t - pad.b;
  const maxRisk = Math.max(...data.map(d => d.risk), 20);
  const maxW = data.length > 0 ? data[data.length - 1].week : 12;

  const pathD = data.map((d, i) => {
    const x = pad.l + (d.week / Math.max(1, maxW)) * plotW;
    const y = pad.t + (1 - d.risk / maxRisk) * plotH;
    return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
  }).join(' ');

  const areaD = pathD + ` L ${pad.l + plotW} ${pad.t + plotH} L ${pad.l} ${pad.t + plotH} Z`;

  const yTicks = [0, 25, 50, 75, 100].filter(v => v <= maxRisk * 1.1);

  return (
    <div>
      <svg viewBox={`0 0 ${chartW} ${chartH}`} style={{ width: '100%', height: 'auto' }}>
        <defs>
          <linearGradient id="areaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={riskColor(data[data.length - 1]?.risk || 30)} stopOpacity="0.20" />
            <stop offset="100%" stopColor={riskColor(data[data.length - 1]?.risk || 30)} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Grid lines */}
        {yTicks.map(v => {
          const y = pad.t + (1 - v / maxRisk) * plotH;
          const color = riskColor(v);
          return (
            <g key={v}>
              <line x1={pad.l} y1={y} x2={pad.l + plotW} y2={y} stroke={color} strokeOpacity={0.12} strokeWidth={0.5} strokeDasharray="4,4" />
              <text x={pad.l - 6} y={y + 3} textAnchor="end" fill={color} fillOpacity={0.6} fontSize={8}>{v}%</text>
            </g>
          );
        })}

        {/* Area fill */}
        <path d={areaD} fill="url(#areaGrad)" />

        {/* Line */}
        <path d={pathD} fill="none" stroke={riskColor(data[Math.floor(data.length / 2)]?.risk || 30)} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />

        {/* Data points */}
        {data.filter((_, i) => i % Math.max(1, Math.floor(data.length / 16)) === 0 || i === 0 || i === data.length - 1).map(d => {
          const x = pad.l + (d.week / Math.max(1, maxW)) * plotW;
          const y = pad.t + (1 - d.risk / maxRisk) * plotH;
          return (
            <g key={d.week}>
              <circle cx={x} cy={y} r={3} fill={riskColor(d.risk)} stroke="var(--text, #f8fafc)" strokeWidth={0.5} />
              <text x={x} y={pad.t + plotH + 14} textAnchor="middle" fill="var(--text, #f8fafc)" fontSize={10} fontWeight={700}>
                {d.week}н
              </text>
            </g>
          );
        })}

        {/* X axis */}
        <line x1={pad.l} y1={pad.t + plotH} x2={pad.l + plotW} y2={pad.t + plotH} stroke="rgba(255,255,255,0.12)" strokeWidth={0.5} />
      </svg>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 8 }}>
        {data.filter((_, i) => i % Math.max(1, Math.floor(data.length / 12)) === 0).map(d => (
          <span key={d.week} style={{
            fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)',
            padding: '6px 12px', borderRadius: 999,
            background: riskColor(d.risk) + '22',
            border: `1px solid ${riskColor(d.risk)}44`,
          }}>
            Нед {d.week}: {Math.round(d.risk)}%
          </span>
        ))}
      </div>
    </div>
  );
};
