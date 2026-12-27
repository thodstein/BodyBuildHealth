import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BTN, BTN_GHOST, CARD, DIM, IN, SMALL } from './ManualUI';
import { TrainingModal } from './TrainingModal';
import { EditorPopupSelect } from './EditorPopup';
import { buildBBUserProgramFromProfileAsync } from './auto-fill-draft';
import { loadTrainingProfile } from './training-profile';
import { pickPlCycleForAutoFill } from './manual-library-sources';
import { periodLabelRu } from '../../../data/lms-cycles/period-labels';
import { localIsoDate } from '../../../core/local-date';
import { computePlanQualityFor } from '../../../engines/manual-constructor';
import { SPLIT_PATTERNS } from '../../../engines/bb/bb-split-patterns';
import { MUSCLE_LABEL_RU } from '../../../engines/volume-landmarks.engine';
import { ProgressBar, InfoBanner } from './ManualUI';
import {
  FOCUS_GROUP_OPTIONS,
  SPECIALIZATION_MODE_OPTIONS,
  focusGroupLabelRu,
  hybridDaySplit,
  intensityTechniqueOptions,
  isSplitPatternCompatible,
  isValidFocusGroup,
  isValidIntensityTechnique,
  resolveHybridBbSplitPattern,
  resolveSplitPatternForPlan,
  splitOptionsFor,
} from './manual-plan-params';

export type WizardDirection = 'bb' | 'pl' | 'hybrid' | 'arm';
/** Единый конструктор: визард сжат с 5 до 3 шагов без потери контроля
 *  (Тип+Цель → Формат → Превью). Старые значения 4|5 мапятся на 3 для совместимости. */
export type WizardStep = 1 | 2 | 3 | 4 | 5;

const DIRECTIONS: Array<[WizardDirection, string, string]> = [
  ['bb', '💪 Бодибилдинг', 'hypertrophy'],
  ['pl', '🏋 Пауэрлифтинг', 'powerlifting'],
  ['hybrid', '⚡ Powerbuilder', 'powerbuilding'],
  ['arm', '💪 Арм-программа', 'strength'],
];

/** RU-подписи целей (id уходят в meta.goal без изменений). Подписи переиспользуют
 *  существующие словари проекта: GOALS (program-types), GOAL_OPTS_PL/HYBRID
 *  (goals.ts), PARAMS_GOAL_RU/PARAMS_DIR_RU (bb-step-params), HybridPlanPanel. */
const GOAL_LABELS_RU: Record<string, string> = {
  hypertrophy: '💪 Мышечная масса',
  cut: '✂️ Сушка',
  recomp: '🔁 Рекомпозиция',
  maintenance: '⚖ Поддержание',
  strength_mass: '🎯 Сила + Масса',
  athletic: '🏅 Атлетизм',
  // Дефолтные цели направлений (PL/hybrid/ARM):
  powerlifting: '🏆 Пауэрлифтинг',
  powerbuilding: '⚡ Пауэрбилдинг (сила + масса)',
  strength: '🏋️ Сила',
  // Цели ПЛ/гибрид-шаблонов:
  pl_strength: '🏋️ Сила',
  pl_endurance: 'Выносливость (GPP)',
  pl_speed: 'Скорость/Координация',
  pl_peaking: 'Выход на пик',
  pb_strength: 'Сила (ПЛ+ББ)',
  pb_mass: 'Масса (гипертрофия+база)',
  pb_peaking: 'Пик (сила+сушка)',
  rehab: 'Реабилитация',
};

const goalLabelRu = (v: string): string => GOAL_LABELS_RU[v] ?? v;

/** Базовые цели шага 2 (прежнее поведение ББ). */
const BASE_GOAL_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'hypertrophy', label: GOAL_LABELS_RU.hypertrophy },
  { id: 'cut', label: GOAL_LABELS_RU.cut },
  { id: 'recomp', label: GOAL_LABELS_RU.recomp },
  { id: 'maintenance', label: GOAL_LABELS_RU.maintenance },
  { id: 'strength_mass', label: GOAL_LABELS_RU.strength_mass },
  { id: 'athletic', label: GOAL_LABELS_RU.athletic },
];

/**
 * Опции селекта цели на шаге 2: прежние ББ-цели + дефолтная цель направления
 * (PL/powerlifting, hybrid/powerbuilding, ARM/strength) и текущее значение —
 * чтобы селект не показывал placeholder «—» и в сводку не уходил сырой id.
 */
function goalOptionsForWizard(direction: WizardDirection, currentGoal: string): Array<{ id: string; label: string }> {
  const opts = BASE_GOAL_OPTIONS.map((o) => ({ ...o }));
  const directionDefaultGoal = DIRECTIONS.find(([id]) => id === direction)?.[2] ?? '';
  if (direction !== 'bb' && directionDefaultGoal && !opts.some((o) => o.id === directionDefaultGoal)) {
    opts.unshift({ id: directionDefaultGoal, label: goalLabelRu(directionDefaultGoal) });
  }
  if (currentGoal && !opts.some((o) => o.id === currentGoal)) {
    opts.unshift({ id: currentGoal, label: goalLabelRu(currentGoal) });
  }
  return opts;
}

const LEVELS = [
  ['beginner', 'Новичок'],
  ['intermediate', 'Средний'],
  ['advanced', 'Опытный'],
  ['enhanced', 'Enhanced'],
] as const;

/** ББ-параметры визарда (паритет с ББ-авто): '' = авто-подбор движка. */
const BB_FOCUS_OPTIONS = [
  { id: '', label: '🤖 Авто' },
  { id: 'strength', label: '💪 Сила' },
  { id: 'hypertrophy', label: '🏋 Масса' },
  { id: 'endurance', label: '🏃 Выносливость' },
];
const BB_LOAD_OPTIONS = [
  { id: '', label: '🤖 Авто' },
  { id: 'double_progression', label: '🔄 Double progression' },
  { id: 'linear', label: '📈 Linear' },
  { id: 'wave', label: '🌊 Wave' },
  { id: 'rpe_based', label: '🎯 RPE-based' },
];
const BB_VOLUME_OPTIONS = [
  { id: '', label: '🤖 Авто' },
  { id: 'mev', label: 'MEV — минимум' },
  { id: 'mav', label: 'MAV — оптимум' },
  { id: 'mrv', label: 'MRV — максимум' },
];
const bbFocusRu = (v: string): string =>
  ({ strength: 'Сила', hypertrophy: 'Масса', endurance: 'Выносливость' })[v] ?? v;
const bbLoadRu = (v: string): string =>
  ({ double_progression: 'Double progression', linear: 'Linear', wave: 'Wave', rpe_based: 'RPE-based' })[v] ?? v;
const bbVolumeRu = (v: string): string => ({ mev: 'MEV', mav: 'MAV', mrv: 'MRV' })[v] ?? v;
const BB_INTENSITY_OPTIONS = intensityTechniqueOptions();
const bbIntensityRu = (v: string): string => BB_INTENSITY_OPTIONS.find((o) => o.id === v)?.label ?? v;

interface Props {
  open: boolean;
  embedded?: boolean;
  step: WizardStep;
  direction: WizardDirection;
  goal: string;
  level: string;
  days: number;
  weeks: number;
  pro: boolean;
  /** ББ-параметры (паритет с ББ-авто); '' = авто-подбор. */
  splitPattern?: string;
  onSplitPattern?: (v: string) => void;
  trainingFocus?: string;
  onTrainingFocus?: (v: string) => void;
  loadStrategy?: string;
  onLoadStrategy?: (v: string) => void;
  volumeGoal?: string;
  onVolumeGoal?: (v: string) => void;
  /** Техника интенсивности (id из INTENSITY_TECHNIQUES); '' = авто-подбор. */
  intensityTechnique?: string;
  onIntensityTechnique?: (v: string) => void;
  /** Фокус-мышца специализации ББ (canonical id); '' = без специализации. */
  focusGroup?: string;
  onFocusGroup?: (v: string) => void;
  /** Режим специализации (перераспределение объёма на слабые группы профиля). */
  specializationMode?: boolean;
  onSpecializationMode?: (v: boolean) => void;
  onClose: () => void;
  onStep: (step: WizardStep) => void;
  onDirection: (direction: WizardDirection, defaultGoal: string) => void;
  onGoal: (goal: string) => void;
  onLevel: (level: string) => void;
  onDays: (days: number) => void;
  onWeeks: (weeks: number) => void;
  onCreate: (autoFill: boolean) => void;
}

export const ManualProgramWizard: React.FC<Props> = ({
  open,
  embedded = false,
  step,
  direction,
  goal,
  level,
  days,
  weeks,
  pro,
  splitPattern = '',
  onSplitPattern,
  trainingFocus = '',
  onTrainingFocus,
  loadStrategy = '',
  onLoadStrategy,
  volumeGoal = '',
  onVolumeGoal,
  intensityTechnique = '',
  onIntensityTechnique,
  focusGroup = '',
  onFocusGroup,
  specializationMode = false,
  onSpecializationMode,
  onClose,
  onStep,
  onDirection,
  onGoal,
  onLevel,
  onDays,
  onWeeks,
  onCreate,
}) => {
  // Сжатие 5→3: старые 4|5 мапятся на 3 (Превью) для совместимости с сохранённым wizardStep
  const effStep: WizardStep = (step >= 3 ? 3 : step) as WizardStep;
  const STEP_TITLES = ['Тип', 'Параметры', 'Превью'] as const;

  // Сплит: только совместимые с днями/уровнем паттерны. Несовместимый
  // splitPattern (например, после смены дней) сбрасываем через onSplitPattern('')
  // и не показываем выбранным, чтобы он не ушёл в сборку.
  // Сплит ББ-части hybrid выбирается под реальные ББ-дни (hybridDaySplit), а не под
  // общее число дней — иначе PHUL/4-дневный сплит молча отбрасывался при сборке.
  const basisDays = direction === 'hybrid' ? hybridDaySplit(days).bbDays : days;
  const splitOptions = useMemo(() => splitOptionsFor(basisDays, level), [basisDays, level]);
  const splitCompatible = !splitPattern || isSplitPatternCompatible(splitPattern, basisDays, level);
  const effectiveSplitPattern = splitCompatible ? splitPattern : '';
  const trimmedIntensity = intensityTechnique.trim();
  const effectiveIntensityTechnique = isValidIntensityTechnique(trimmedIntensity) ? trimmedIntensity : '';
  const trimmedFocusGroup = focusGroup.trim();
  const effectiveFocusGroup = isValidFocusGroup(trimmedFocusGroup) ? trimmedFocusGroup : '';
  const lastSplitResetRef = useRef('');
  useEffect(() => {
    if (!open || !splitPattern || splitCompatible) {
      lastSplitResetRef.current = '';
      return;
    }
    const resetKey = `${splitPattern}|${basisDays}|${level}`;
    if (lastSplitResetRef.current === resetKey) return;
    lastSplitResetRef.current = resetKey;
    onSplitPattern?.('');
  }, [open, splitPattern, basisDays, level, splitCompatible, onSplitPattern]);

  // ARM/ПЛ — превью без сборки плана (миллисекунды): считаем синхронно.
  // ПЛ-превью — единый селектор pickPlCycleForAutoFill: тот же цикл (и те же
  // meta.weeks/daysPerWeek), что создадут buildQuickTemplateProgram/autoFillPLDraft.
  const cheapPreview = useMemo(() => {
    if (effStep !== 3) return null;
    if (direction === 'arm') {
      return {
        kind: 'arm' as const,
        info: `${days} дн/нед × ${weeks} нед · уровень ${level}`,
        days,
        weeks,
        level,
      };
    }
    if (direction === 'pl') {
      const cycle = pickPlCycleForAutoFill({ goal, level, days, weeks });
      if (!cycle) {
        return {
          kind: 'pl' as const,
          cycle: null,
          info: 'Силовой цикл не найден — после создания выберите вручную',
        };
      }
      const m = cycle.meta;
      const periodLabel = periodLabelRu(m.period);
      const deloadWeeks = Array.isArray(m.deloadWeeks) && m.deloadWeeks.length > 0 ? m.deloadWeeks : null;
      const phases = Array.isArray(m.sourcePhases) && m.sourcePhases.length > 0 ? m.sourcePhases : null;
      return {
        kind: 'pl' as const,
        cycle,
        periodLabel,
        deloadWeeks,
        phases,
        info: `${m.title} · ${m.sessionsPerWeek} дн/нед × ${m.weeks} нед · ${periodLabel} · уровень ${m.level}`,
      };
    }
    return undefined; // ББ/Powerbuilder — ниже, асинхронно
  }, [effStep, direction, days, weeks, level, goal]);

  // ББ/Powerbuilder: превью = полная сборка плана (~240 мс). Считаем в воркере,
  // иначе переход на шаг «Превью» замирал на четверть секунды (на телефоне —
  // заметно больше). `null` = превью не нужно, `loading` = считаем.
  const [asyncPreview, setAsyncPreview] = useState<any>(() =>
    cheapPreview === undefined ? { kind: 'loading' } : null,
  );

  useEffect(() => {
    if (cheapPreview !== undefined) {
      setAsyncPreview(null);
      return;
    }
    let cancelled = false;
    setAsyncPreview({ kind: 'loading' });
    void (async () => {
      try {
        const prof = loadTrainingProfile();
        const sp = hybridDaySplit(days);
        const bbDaysOrDays = direction === 'hybrid' ? sp.bbDays : days;
        // ББ-параметры (сплит/фокус/прогрессия/объём): пустые = авто, не передаём.
        // Сплит пропускаем через resolveSplitPatternForPlan: несовместимый с днями/
        // уровнем не уходит в движок (иначе движок молча меняет дни).
        // Spread через any: поля расширяет D1 в BBUserProgramOptions (auto-fill-draft.ts).
        const bbExtras: Record<string, unknown> = {};
        // Превью hybrid идёт тем же подбором сплита, что и авто-заполнение (ровно bbDays),
        // иначе для 2 ББ-дней превью показывало 3-дневный сплит.
        const safeSplit =
          direction === 'hybrid'
            ? resolveHybridBbSplitPattern(splitPattern, bbDaysOrDays, level)
            : resolveSplitPatternForPlan(splitPattern, bbDaysOrDays, level);
        if (safeSplit) bbExtras.splitPattern = safeSplit;
        if (trainingFocus) bbExtras.trainingFocus = trainingFocus;
        if (loadStrategy) bbExtras.loadStrategy = loadStrategy;
        if (volumeGoal) bbExtras.volumeGoal = volumeGoal;
        if (effectiveIntensityTechnique) bbExtras.intensityTechnique = effectiveIntensityTechnique;
        if (direction === 'bb') {
          if (effectiveFocusGroup) bbExtras.focusGroup = effectiveFocusGroup;
          if (specializationMode) bbExtras.specialization = true;
          // Паритет с реальной авто-сборкой редактора (bbDraftOptionsFromCtx):
          // стратегия профиля, PED-контекст и дата старта при травмах влияют на план.
          if (!loadStrategy && typeof prof.loadStrategy === 'string') {
            const profStrategy = prof.loadStrategy.trim();
            if (['double_progression', 'linear', 'wave', 'rpe_based'].includes(profStrategy)) {
              bbExtras.loadStrategy = profStrategy;
            }
          }
          if (Array.isArray(prof.bbPeds) && prof.bbPeds.length > 0) bbExtras.peds = prof.bbPeds;
          if (prof.pedDoses && Object.keys(prof.pedDoses).length > 0) bbExtras.pedDoses = prof.pedDoses;
          if (typeof prof.courseIntensity === 'string' && prof.courseIntensity) {
            bbExtras.courseIntensity = prof.courseIntensity;
          }
          if (Array.isArray(prof.injuries) && prof.injuries.length > 0) bbExtras.planStartWeek = localIsoDate();
          const prog = await buildBBUserProgramFromProfileAsync({
            title: 'Превью',
            goal,
            level,
            days,
            weeks,
            prof,
            ...bbExtras,
          } as any);
          let quality: ReturnType<typeof computePlanQualityFor> | null = null;
          try {
            quality = computePlanQualityFor(prog, level);
          } catch {}
          if (cancelled) return;
          const w1 = prog.bb?.weeks[0];
          const totalEx =
            prog.bb?.weeks.reduce((s, w) => s + w.sessions.reduce((ss, se) => ss + se.blocks.length, 0), 0) ?? 0;
          const perMuscle = quality?.perMuscle.slice(0, 6) ?? [];
          setAsyncPreview({ kind: 'bb', prog, quality, w1, totalEx, perMuscle });
          return;
        }
        // hybrid
        const bbProg = await buildBBUserProgramFromProfileAsync({
          title: 'Превью hybrid',
          goal: 'hypertrophy',
          level,
          days: sp.bbDays,
          weeks,
          prof,
          ...bbExtras,
        } as any);
        if (cancelled) return;
        const actualBbDays = bbProg?.meta?.daysPerWeek ?? sp.bbDays;
        setAsyncPreview({
          kind: 'hybrid',
          bbProg,
          info: `ПЛ ${sp.plDays}д + ББ ${actualBbDays}д`,
        });
      } catch {
        if (!cancelled) setAsyncPreview({ kind: 'error' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    cheapPreview,
    direction,
    goal,
    level,
    days,
    weeks,
    splitPattern,
    trainingFocus,
    loadStrategy,
    volumeGoal,
    effectiveIntensityTechnique,
    effectiveFocusGroup,
    specializationMode,
  ]);

  // Черновики числовых полей: не клампим на каждом нажатии (иначе «12» / «45»
  // не набрать — первый символ сразу превращался в минимум). Валидное значение
  // применяем по мере ввода, остальное — по blur/при сохранении.
  const [daysDraft, setDaysDraft] = useState(String(days));
  const [weeksDraft, setWeeksDraft] = useState(String(weeks));
  useEffect(() => setDaysDraft(String(days)), [days]);
  useEffect(() => setWeeksDraft(String(weeks)), [weeks]);

  if (!open) return null;

  const commitDays = () => {
    const raw = daysDraft.trim();
    const n = Number(raw);
    const v = raw !== '' && Number.isFinite(n) ? Math.max(2, Math.min(6, Math.round(n))) : days;
    setDaysDraft(String(v));
    if (v !== days) onDays(v);
  };
  const commitWeeks = () => {
    const raw = weeksDraft.trim();
    const n = Number(raw);
    const v = raw !== '' && Number.isFinite(n) ? Math.max(4, Math.min(24, Math.round(n))) : weeks;
    setWeeksDraft(String(v));
    if (v !== weeks) onWeeks(v);
  };

  const preview = cheapPreview === undefined ? asyncPreview : cheapPreview;
  const goalOptions = goalOptionsForWizard(direction, goal);

  const content = (
    <div className="manual-wizard" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Stepper — 3 шага вместо 5 (Тип → Параметры → Превью), без потери контроля */}
      <div
        className="manual-wiz-steps"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          marginBottom: 2,
          flexWrap: 'nowrap',
          overflowX: 'auto',
          scrollbarWidth: 'none',
          minWidth: 0,
        }}
      >
        {([1, 2, 3] as WizardStep[]).map((s) => {
          const active = s === effStep;
          const done = s < effStep;
          return (
            <div key={s} style={{ flex: 1, minWidth: 44, display: 'flex', alignItems: 'center', gap: 4 }}>
              <div
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 10,
                  fontWeight: 800,
                  background: active ? '#a78bfa' : done ? '#22c55e' : 'rgba(255,255,255,0.08)',
                  color: 'var(--text, #f8fafc)',
                  border: active ? '2px solid #a78bfa' : '1px solid rgba(255,255,255,0.08)',
                }}
              >
                {done ? '✓' : s}
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: active ? '#a78bfa' : done ? '#22c55e' : '#fff',
                  fontWeight: active ? 700 : 400,
                  whiteSpace: 'nowrap',
                }}
              >
                {STEP_TITLES[s - 1]}
              </div>
              {s < 3 && (
                <div
                  style={{
                    flex: 1,
                    height: 2,
                    background: s < effStep ? '#22c55e' : 'rgba(255,255,255,0.08)',
                    borderRadius: 1,
                    marginLeft: 4,
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
      {effStep === 1 && (
        <div className="manual-wiz-dir" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 800 }}>
            Шаг 1 из 3: что вы тренируете?
          </div>
          <div style={{ fontSize: 10, color: DIM }}>
            Выберите основной тип программы. Его можно будет редактировать после создания.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
            {DIRECTIONS.map(([id, label, defaultGoal]) => (
              <button
                key={id}
                data-active={direction === id ? 'true' : 'false'}
                onClick={() => onDirection(id, defaultGoal)}
                style={{
                  ...BTN,
                  minWidth: 0,
                  minHeight: 44,
                  padding: '8px 6px',
                  fontSize: 11,
                  lineHeight: 1.15,
                  whiteSpace: 'normal',
                  background: direction === id ? 'var(--accent-purple, #a78bfa)' : '#7c3aed20',
                  color: direction === id ? '#fff' : '#a78bfa',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {effStep === 2 && (
        <div className="manual-wiz-params" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 800 }}>Шаг 2 из 3: параметры</div>
          <div style={{ fontSize: 10, color: DIM, marginBottom: 2 }}>
            Цель, уровень и формат — всё в одном шаге (было 3 шага).{' '}
            {direction === 'pl' ? 'Для ПЛ цель фиксирована.' : ''}
          </div>
          <EditorPopupSelect
            value={goal}
            options={goalOptions}
            onChange={onGoal}
            disabled={direction === 'pl'}
            ariaLabel="Цель программы"
            title="Цель программы"
          />
          <EditorPopupSelect
            value={level}
            options={LEVELS.map(([id, label]) => ({ id, label }))}
            onChange={onLevel}
            ariaLabel="Уровень подготовки"
            title="Уровень подготовки"
          />
          <div style={{ display: 'flex', gap: 6 }}>
            <label style={{ ...SMALL, flex: 1, display: 'flex', flexDirection: 'column' }}>
              Дней/нед
              <input
                type="number"
                style={IN}
                min={2}
                max={6}
                value={daysDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setDaysDraft(raw);
                  const v = Number(raw);
                  if (raw.trim() !== '' && Number.isFinite(v) && v >= 2 && v <= 6 && Math.round(v) === v) onDays(v);
                }}
                onBlur={commitDays}
                aria-label="Дней в неделю"
                inputMode="numeric"
              />
            </label>
            <label style={{ ...SMALL, flex: 1, display: 'flex', flexDirection: 'column' }}>
              Недель
              <input
                type="number"
                style={IN}
                min={4}
                max={24}
                value={weeksDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setWeeksDraft(raw);
                  const v = Number(raw);
                  if (raw.trim() !== '' && Number.isFinite(v) && v >= 4 && v <= 24 && Math.round(v) === v) onWeeks(v);
                }}
                onBlur={commitWeeks}
                aria-label="Недель в программе"
                inputMode="numeric"
              />
            </label>
          </div>
          {(direction === 'bb' || direction === 'hybrid') && (
            <div
              className="manual-wiz-bb-params"
              style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}
            >
              <EditorPopupSelect
                value={effectiveSplitPattern}
                options={splitOptions}
                onChange={(v) => onSplitPattern?.(v)}
                ariaLabel="Сплит программы"
                title="Сплит программы"
                buttonStyle={{ width: '100%' }}
              />
              <EditorPopupSelect
                value={trainingFocus}
                options={BB_FOCUS_OPTIONS}
                onChange={(v) => onTrainingFocus?.(v)}
                ariaLabel="Фокус тренировки"
                title="Фокус тренировки"
                buttonStyle={{ width: '100%' }}
              />
              <EditorPopupSelect
                value={effectiveIntensityTechnique}
                options={BB_INTENSITY_OPTIONS}
                onChange={(v) => onIntensityTechnique?.(v)}
                ariaLabel="Интенсивность"
                title="Интенсивность"
                buttonStyle={{ width: '100%' }}
              />
              {direction === 'bb' && (
                <>
                  <EditorPopupSelect
                    value={loadStrategy}
                    options={BB_LOAD_OPTIONS}
                    onChange={(v) => onLoadStrategy?.(v)}
                    ariaLabel="Стратегия прогрессии"
                    title="Стратегия прогрессии"
                    buttonStyle={{ width: '100%' }}
                  />
                  <EditorPopupSelect
                    value={volumeGoal}
                    options={BB_VOLUME_OPTIONS}
                    onChange={(v) => onVolumeGoal?.(v)}
                    ariaLabel="Цель объёма"
                    title="Цель объёма"
                    buttonStyle={{ width: '100%' }}
                  />
                  <EditorPopupSelect
                    value={effectiveFocusGroup}
                    options={FOCUS_GROUP_OPTIONS.map((o) => ({ ...o }))}
                    onChange={(v) => onFocusGroup?.(v)}
                    ariaLabel="Специализация (мышца)"
                    title="Мышца-фокус специализации (focusGroup)"
                    buttonStyle={{ width: '100%' }}
                  />
                  <EditorPopupSelect
                    value={specializationMode ? 'on' : ''}
                    options={SPECIALIZATION_MODE_OPTIONS.map((o) => ({ ...o }))}
                    onChange={(v) => onSpecializationMode?.(v === 'on')}
                    ariaLabel="Режим специализации"
                    title="Режим специализации: перераспределение объёма на слабые группы профиля"
                    buttonStyle={{ width: '100%' }}
                  />
                </>
              )}
            </div>
          )}
          <div
            className="constructor-surface constructor-surface--tinted manual-wiz-summary"
            style={{
              ...CARD,
              padding: 8,
              background: 'rgba(167,139,250,0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
              📋{' '}
              <b>
                {direction === 'bb'
                  ? 'Бодибилдинг'
                  : direction === 'pl'
                    ? 'Пауэрлифтинг'
                    : direction === 'arm'
                      ? 'Арм'
                      : 'Powerbuilder'}
              </b>{' '}
              ·{' '}
              <span data-goal-id={goal} data-goal-label={goalLabelRu(goal)}>
                {goalLabelRu(goal)}
              </span>{' '}
              · {level} · {days}д × {weeks} нед
            </div>
            {(effectiveSplitPattern ||
              trainingFocus ||
              loadStrategy ||
              volumeGoal ||
              effectiveIntensityTechnique ||
              effectiveFocusGroup ||
              specializationMode) && (
              <div
                className="manual-wiz-bb-summary"
                style={{
                  fontSize: 10,
                  color: 'var(--accent-purple, #a78bfa)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 4,
                }}
              >
                {effectiveSplitPattern && (
                  <span>
                    🧩 Сплит:{' '}
                    {SPLIT_PATTERNS.find((p) => p.id === effectiveSplitPattern)?.name ?? effectiveSplitPattern}
                  </span>
                )}
                {trainingFocus && <span>🎯 Фокус: {bbFocusRu(trainingFocus)}</span>}
                {loadStrategy && <span>📈 Прогрессия: {bbLoadRu(loadStrategy)}</span>}
                {volumeGoal && <span>📊 Объём: {bbVolumeRu(volumeGoal)}</span>}
                {effectiveIntensityTechnique && (
                  <span>⚡ Интенсивность: {bbIntensityRu(effectiveIntensityTechnique)}</span>
                )}
                {effectiveFocusGroup && <span>⭐ Специализация: {focusGroupLabelRu(effectiveFocusGroup)}</span>}
                {specializationMode && <span>♻ Режим специализации</span>}
              </div>
            )}
            <div style={{ fontSize: 10, color: DIM, lineHeight: 1.45 }}>
              {pro
                ? 'Далее — превью качественной программы (неделя-1 + балл качества).'
                : '💡 Рекомендуем «⚡ Создать и заполнить» — качественная программа в 1 клик.'}
            </div>
          </div>
        </div>
      )}
      {effStep === 3 && (
        <div className="manual-wiz-preview" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 800 }}>
            Шаг 3 из 3: превью — как будет выглядеть программа
          </div>
          <div style={{ fontSize: 10, color: DIM }} data-wiz-goal={goal}>
            🎯 Цель: {goalLabelRu(goal)}
          </div>
          {!preview ? null : (preview as any).kind === 'loading' ? (
            <InfoBanner tone="info">⏳ Собираем превью — план считается в фоне, интерфейс не замирает.</InfoBanner>
          ) : (preview as any).kind === 'error' ? (
            <InfoBanner tone="warn">
              ⚠ Не удалось собрать превью — проверьте профиль (оборудование/уровень) и попробуйте снова. Можно создать
              пустой каркас.
            </InfoBanner>
          ) : (preview as any).kind === 'bb' ? (
            <>
              <div
                style={{
                  ...CARD,
                  padding: 10,
                  borderLeft: '3px solid #00e68a',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
                    💪 ББ · {(preview as any).prog?.meta?.daysPerWeek ?? days}д/нед × {weeks} нед
                  </span>
                  {(preview as any).quality && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        color:
                          (preview as any).quality.score >= 75
                            ? '#22c55e'
                            : (preview as any).quality.score >= 50
                              ? '#f59e0b'
                              : '#ef4444',
                      }}
                    >
                      {(preview as any).quality.score}/100 {(preview as any).quality.grade}
                    </span>
                  )}
                  <span style={{ fontSize: 10, color: DIM, marginLeft: 'auto' }}>
                    {(preview as any).totalEx} упр. всего
                  </span>
                </div>
                {(preview as any).quality && (
                  <ProgressBar
                    value={(preview as any).quality.score}
                    max={100}
                    color={
                      (preview as any).quality.score >= 75
                        ? '#22c55e'
                        : (preview as any).quality.score >= 50
                          ? '#f59e0b'
                          : '#ef4444'
                    }
                    height={6}
                  />
                )}
                {(preview as any).w1 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {(preview as any).w1.sessions.map((s: any, si: number) => (
                      <div
                        key={si}
                        style={{
                          fontSize: 10,
                          color: 'var(--text, #f8fafc)',
                          background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          borderRadius: 8,
                          padding: '6px 8px',
                        }}
                      >
                        <b style={{ color: 'var(--accent, #00e68a)' }}>{s.name || `День ${si + 1}`}</b> ·{' '}
                        {s.blocks
                          .slice(0, 2)
                          .map((b: any) => b.exerciseName)
                          .join(' · ')}
                        {s.blocks.length > 2 ? ` +${s.blocks.length - 2}` : ''} · {s.blocks.length} упр.
                      </div>
                    ))}
                  </div>
                )}
                {(preview as any).quality?.perMuscle?.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {(preview as any).quality.perMuscle.slice(0, 6).map((pm: any) => {
                      const pct = pm.mrv ? Math.round((pm.peakSets / pm.mrv) * 100) : 0;
                      const clr =
                        pct > 100 ? '#ef4444' : pct >= 80 ? '#f59e0b' : pm.status === 'low' ? '#3b82f6' : '#22c55e';
                      return (
                        <span
                          key={pm.muscle}
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            color: clr,
                            background: clr + '14',
                            border: `1px solid ${clr}30`,
                            borderRadius: 6,
                            padding: '2px 6px',
                          }}
                        >
                          {MUSCLE_LABEL_RU[pm.muscle] ?? pm.muscle} {pm.peakSets}/{pm.mrv}
                        </span>
                      );
                    })}
                  </div>
                )}
                {(effectiveSplitPattern ||
                  trainingFocus ||
                  loadStrategy ||
                  volumeGoal ||
                  effectiveIntensityTechnique ||
                  effectiveFocusGroup ||
                  specializationMode) && (
                  <div
                    className="manual-wiz-preview-bb-params"
                    style={{
                      fontSize: 10,
                      color: 'var(--accent-purple, #a78bfa)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 4,
                    }}
                  >
                    {effectiveSplitPattern && (
                      <span>
                        🧩 Сплит:{' '}
                        {SPLIT_PATTERNS.find((p) => p.id === effectiveSplitPattern)?.name ?? effectiveSplitPattern}
                      </span>
                    )}
                    {trainingFocus && <span>🎯 Фокус: {bbFocusRu(trainingFocus)}</span>}
                    {loadStrategy && <span>📈 Прогрессия: {bbLoadRu(loadStrategy)}</span>}
                    {volumeGoal && <span>📊 Объём: {bbVolumeRu(volumeGoal)}</span>}
                    {effectiveIntensityTechnique && (
                      <span>⚡ Интенсивность: {bbIntensityRu(effectiveIntensityTechnique)}</span>
                    )}
                    {effectiveFocusGroup && <span>⭐ Специализация: {focusGroupLabelRu(effectiveFocusGroup)}</span>}
                    {specializationMode && <span>♻ Режим специализации</span>}
                  </div>
                )}
                <div style={{ fontSize: 10, color: DIM }}>
                  На основе профиля: уровень {level}, оборудование и слабые группы учтены. Веса по workMax.
                </div>
              </div>
            </>
          ) : (preview as any).kind === 'arm' ? (
            <div
              className="manual-wiz-preview-arm"
              data-wiz-arm-preview="1"
              style={{ ...CARD, padding: 10, borderLeft: '3px solid #f59e0b' }}
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--warning, #f59e0b)' }}>
                💪 Арм · {(preview as any).info}
              </div>
              <div style={{ fontSize: 10, color: DIM, marginTop: 4 }}>
                Создаётся редактируемый ARM-каркас: {(preview as any).weeks} нед × {(preview as any).days} дн/нед,
                сессии. После создания можно перенести готовый годовой ARM-блок.
              </div>
            </div>
          ) : (preview as any).kind === 'pl' ? (
            <div
              className="manual-wiz-preview-pl"
              data-wiz-pl-cycle={(preview as any).cycle?.meta?.id ?? 'none'}
              style={{
                ...CARD,
                padding: 10,
                borderLeft: '3px solid #a78bfa',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
                🏆 ПЛ · {(preview as any).info}
              </div>
              {(preview as any).cycle ? (
                <>
                  {(preview as any).cycle.meta.description && (
                    <div style={{ fontSize: 10, color: DIM, lineHeight: 1.45 }}>
                      {String((preview as any).cycle.meta.description).length > 140
                        ? String((preview as any).cycle.meta.description)
                            .slice(0, 140)
                            .trimEnd() + '…'
                        : (preview as any).cycle.meta.description}
                    </div>
                  )}
                  {(preview as any).deloadWeeks && (
                    <div style={{ fontSize: 10, color: 'var(--warning, #f59e0b)' }}>
                      🛌 Делод-недели: {(preview as any).deloadWeeks.join(', ')}
                    </div>
                  )}
                  {(preview as any).phases && (
                    <div style={{ fontSize: 10, color: 'var(--accent-purple, #a78bfa)' }}>
                      🧩 Фазы:{' '}
                      {(preview as any).phases
                        .map((p: any) => `${p.title ?? p.phase ?? 'фаза'} (${p.weekStart}–${p.weekEnd})`)
                        .join(' · ')}
                    </div>
                  )}
                  <div style={{ fontSize: 10, color: DIM }}>Процентки цикла неизменны.</div>
                </>
              ) : (
                <div style={{ fontSize: 10, color: DIM, marginTop: 4 }}>
                  Можно создать пустой каркас или подключить ПЛ-цикл вручную в редакторе.
                </div>
              )}
            </div>
          ) : (
            <div style={{ ...CARD, padding: 10, borderLeft: '3px solid #3b82f6' }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#3b82f6' }}>
                ⚡ Powerbuilder · {(preview as any).info}
              </div>
              <div style={{ fontSize: 10, color: DIM, marginTop: 4 }}>
                ПЛ-цикл + ББ-недели. ББ-часть показана в превью выше, ПЛ — после создания.
              </div>
            </div>
          )}
          <InfoBanner tone="info">
            💡 Это превью авто-сборки. После создания вы сможете вручную править каждое упражнение, сеты и RIR.
          </InfoBanner>
        </div>
      )}
      <div className="manual-wiz-nav" style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
        {effStep > 1 && (
          <button
            style={{ ...BTN_GHOST, flex: 1, minHeight: 44 }}
            onClick={() => onStep(Math.max(1, effStep - 1) as WizardStep)}
          >
            ← Назад
          </button>
        )}
        {effStep < 3 && (
          <button style={{ ...BTN, flex: 1, minHeight: 44 }} onClick={() => onStep((effStep + 1) as WizardStep)}>
            Далее →
          </button>
        )}
        {effStep === 3 && (
          <button
            style={{ ...BTN_GHOST, flex: 1, minHeight: 44, minWidth: 140 }}
            onClick={() => onCreate(false)}
            title="Создать пустую структуру"
          >
            📄 Пустой каркас
          </button>
        )}
        {effStep === 3 && (
          <button
            style={{
              ...BTN,
              flex: 1,
              minHeight: 44,
              minWidth: 160,
              background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
              color: '#000',
              fontWeight: 800,
            }}
            onClick={() => onCreate(true)}
          >
            ⚡ Создать и заполнить
          </button>
        )}
      </div>
    </div>
  );
  return embedded ? (
    <div
      className="constructor-surface constructor-surface--info"
      style={{ ...CARD, padding: 10, borderLeft: '3px solid #a78bfa' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent-purple, #a78bfa)' }}>
          🪄 Визард — шаг {effStep} из 3
        </span>
        <button style={{ ...BTN_GHOST, minHeight: 44 }} onClick={onClose}>
          Отмена
        </button>
      </div>
      {content}
    </div>
  ) : (
    <TrainingModal title={`🪄 Визард — шаг ${effStep} из 3`} onClose={onClose}>
      {content}
    </TrainingModal>
  );
};
