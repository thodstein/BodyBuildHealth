import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './arm-design.css';
import './arm-design-v2.css';
import type { ArmBuilderInput, ArmPlan } from '../../../engines/arm/arm-types';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { buildArmPlan } from '../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../engines/arm/arm-finalize.engine';
import { armPlanSnapshotId, refreshArmPlanSnapshot } from '../../../engines/arm/arm-plan-snapshot.engine';
import { attachArmExplanations } from '../../../engines/arm/arm-rationale.engine';
import { ARM_GLOSSARY } from '../../../engines/arm/arm-glossary';
import { buildArmQuickStartInput } from '../../../engines/arm/arm-compat';
import { getArmFeatureFlags } from '../../../engines/arm/arm-feature-flags';
import { migrateArmStorage } from '../../../engines/arm/arm-storage-migrations';
import { ArmAnnualTimelineV2 } from './arm-annual-timeline-v2';
import { ArmPedCard, ArmPedConsole, type ArmPedUiPatch } from './arm-ped-ui';
import { ArmPlanViewerV2 } from './arm-plan-viewer-v2';
import { ArmProgramLibraryV2 } from './arm-program-library-v2';
import { ArmBackupRestoreCard, ArmCoachWorkspaceCard, ArmProtocolImportCard } from './arm-v3-tools';
import { ArmMeasurementsCard, ArmMevV2Card, ArmPlateauCard, ArmRecalibrateCard } from './arm-advanced-cards';
import {
  ArmErrorBoundary,
  ArmErrorState,
  ArmLoading,
  ArmModeSwitch,
  ArmNotice,
  ArmOfflinePill,
  ArmSheet,
} from './arm-ui-states';

type Mode = 'fast' | 'standard' | 'pro';
type Screen = 'home' | 'library' | 'fast' | 'standard' | 'pro' | 'plan' | 'year';

const LAST_PLAN_KEY = 'he_arm_last_plan';
const MODE_KEY = 'he_arm_mode_v2';

function readLastPlan(): ArmPlan | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LAST_PLAN_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return p && Array.isArray(p.weeks) ? p : null;
  } catch {
    return null;
  }
}

function readMode(): Mode {
  try {
    const m = typeof localStorage !== 'undefined' ? localStorage.getItem(MODE_KEY) : null;
    return m === 'fast' || m === 'pro' ? m : 'standard';
  } catch {
    return 'standard';
  }
}

function persistPlan(plan: ArmPlan): boolean {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LAST_PLAN_KEY, JSON.stringify(plan));
    return true;
  } catch {
    return false;
  }
}

function clearLastPlan() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(LAST_PLAN_KEY);
  } catch {
    /* ignore */
  }
}

function parseNumber(v: string): number | undefined {
  if (v === '' || v == null) return undefined;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

function parseJsonSafe<T>(v: string, fallback: T): T {
  try {
    const t = v.trim();
    if (!t) return fallback;
    return JSON.parse(t) as T;
  } catch {
    return fallback;
  }
}

function ChipRow<T extends string>(props: {
  label: string;
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="av2-field" role="group" aria-label={props.label}>
      <span className="av2-label">{props.label}</span>
      <div className="av2-row">
        {props.options.map((o) => (
          <button
            key={o.id}
            type="button"
            className="av2-chip"
            aria-pressed={props.value === o.id}
            onClick={() => props.onChange(o.id)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const DISC_OPTS = [
  { id: 'armwrestling', label: 'Армрестлинг' },
  { id: 'armlifting', label: 'Армлифтинг' },
  { id: 'hybrid', label: 'Гибрид' },
] as const;
const GOAL_OPTS = [
  { id: 'strength', label: 'Сила' },
  { id: 'peaking', label: 'Пик к старту' },
  { id: 'hypertrophy', label: 'Гипертрофия' },
  { id: 'endurance', label: 'Выносливость' },
  { id: 'maintenance', label: 'Поддержание' },
] as const;
const LEVEL_OPTS = [
  { id: 'beginner', label: 'Новичок' },
  { id: 'intermediate', label: 'Средний' },
  { id: 'advanced', label: 'Продвинутый' },
  { id: 'enhanced', label: 'На курсе' },
] as const;
const TECH_OPTS = [
  { id: 'balanced', label: 'Баланс' },
  { id: 'hook', label: 'Hook' },
  { id: 'toproll', label: 'Toproll' },
  { id: 'press', label: 'Press' },
] as const;
const GYM_OPTS = [
  { id: 'full_gym', label: 'Полный зал' },
  { id: 'home_minimal', label: 'Дом' },
  { id: 'travel', label: 'Минимум/поездка' },
] as const;
const VOLUME_OPTS = [
  { id: 'mev', label: 'MEV (минимум)' },
  { id: 'mav', label: 'MAV (база)' },
  { id: 'mrv', label: 'MRV (максимум)' },
] as const;
const LOAD_OPTS = [
  { id: 'auto', label: 'Авто' },
  { id: 'linear', label: 'Линейная' },
  { id: 'double_progression', label: 'Двойная' },
  { id: 'wave', label: 'Волна' },
  { id: 'mixed_weekly', label: 'Микс качеств' },
  { id: 'rpe_based', label: 'RIR/RPE' },
] as const;

function defaultForm(): Partial<ArmBuilderInput> {
  return {
    discipline: 'armwrestling',
    goal: 'strength',
    level: 'intermediate',
    technique: 'balanced',
    weeks: 8,
    daysPerWeek: 4,
    patternId: 'auto',
    autoSplit: true,
    gymProfileId: 'full_gym',
    volumeGoal: 'mav',
    loadStrategy: 'auto',
  };
}

function buildFinalPlan(input: ArmBuilderInput, withExplanations = true): ArmPlan {
  const built = buildArmPlan(input);
  const finalized = finalizeArmPlan(built, { level: String(input.level || 'intermediate') });
  const withExp = withExplanations ? attachArmExplanations(finalized, input) : finalized;
  // Снимок считаем ПОСЛЕ attach объяснений: planSnapshotId должен совпадать с финальным планом.
  return refreshArmPlanSnapshot(withExp, String(input.level || 'intermediate')) as ArmPlan;
}

export function ArmPlannerV2(props: { onExit?: () => void; onOpenLegacy?: () => void }) {
  const [flags] = useState(() => getArmFeatureFlags());
  const [mode, setModeState] = useState<Mode>(() => (flags.armModes ? readMode() : 'standard'));
  const [screen, setScreen] = useState<Screen>('home');
  const [form, setForm] = useState<Partial<ArmBuilderInput>>(() => defaultForm());
  const [plan, setPlan] = useState<ArmPlan | null>(() => readLastPlan());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [proTab, setProTab] = useState<
    'data' | 'generation' | 'ped' | 'plan' | 'library' | 'year' | 'export' | 'coach' | 'import' | 'backup'
  >('data');
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [proWorkMaxText, setProWorkMaxText] = useState('{}');
  const [proBenchText, setProBenchText] = useState('{}');
  const [proPeaksText, setProPeaksText] = useState('[]');
  const [proPattern, setProPattern] = useState('auto');

  useEffect(() => {
    try {
      migrateArmStorage();
    } catch {
      /* миграция не должна блокировать экран */
    }
  }, []);

  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, [mode]);

  const setMode = useCallback((m: Mode) => setModeState(flags.armModes ? m : 'standard'), [flags.armModes]);
  const patch = useCallback((p: Partial<ArmBuilderInput>) => setForm((prev) => ({ ...prev, ...p })), []);
  const flash = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
  }, []);

  const validate = (input: Partial<ArmBuilderInput>): string[] => {
    const out: string[] = [];
    const w = Number(input.weeks);
    const d = Number(input.daysPerWeek);
    if (!Number.isFinite(w) || w < 1 || w > 52) out.push('Недели: 1–52.');
    if (!Number.isFinite(d) || d < 1 || d > 7) out.push('Дней в неделю: 1–7.');
    if (!input.discipline) out.push('Выберите дисциплину.');
    if (!input.goal) out.push('Выберите цель.');
    return out;
  };

  const runBuild = useCallback(
    (inputOverride?: ArmBuilderInput) => {
      const baseInput: ArmBuilderInput = (inputOverride || {
        ...(buildArmQuickStartInput(
          {
            discipline: form.discipline as any,
            goal: form.goal as any,
            level: form.level as any,
            technique: form.technique as any,
            weeks: form.weeks,
            daysPerWeek: form.daysPerWeek,
            gymProfileId: form.gymProfileId,
          },
          { ...form, mode, path: form.path || 'data' },
        ) as any),
      }) as ArmBuilderInput;
      const errs = validate(baseInput);
      if (errs.length) {
        setError(errs.join(' '));
        return;
      }
      setBusy(true);
      setError(null);
      setTimeout(() => {
        try {
          const next = buildFinalPlan({ ...baseInput, mode, inputVersion: 2 }, flags.armExplanations);
          const persisted = persistPlan(next);
          setPlan(next);
          setScreen('plan');
          flash(
            `План собран: ${next.weeks.length} нед, ${next.weeks.reduce((a, w) => a + w.sessions.length, 0)} сессий.${
              persisted ? '' : ' Внимание: не удалось сохранить план в Storage.'
            }`,
          );
        } catch (e: any) {
          setError(String(e?.message || e));
        } finally {
          setBusy(false);
        }
      }, 0);
    },
    [form, mode, flash, flags],
  );

  const applyPlanCore = useCallback(
    (p: ArmPlan, message: string) => {
      let next = p;
      let enriched = false;
      if (flags.armExplanations) {
        const hasExplanations = Array.isArray((next as any).explanations) && (next as any).explanations.length > 0;
        let firstExercise: any = null;
        for (const wk of next.weeks || []) {
          for (const sess of wk.sessions || []) {
            if (Array.isArray(sess.exercises) && sess.exercises.length) {
              firstExercise = sess.exercises[0];
              break;
            }
          }
          if (firstExercise) break;
        }
        const hasRationaleRefs =
          !firstExercise || (Array.isArray(firstExercise.rationaleRefs) && firstExercise.rationaleRefs.length > 0);
        if (!hasExplanations || !hasRationaleRefs) {
          try {
            next = attachArmExplanations(next, (next as any).inputSnapshot || undefined);
            enriched = true;
          } catch {
            /* объяснения не должны блокировать применение программы */
          }
        }
      }
      const needsRefresh =
        enriched ||
        !(next as any).validation ||
        !(next as any).planSnapshotId ||
        (next as any).planSnapshotId !== armPlanSnapshotId(next);
      if (needsRefresh) {
        try {
          const level = String((next as any).level || (next as any).inputSnapshot?.level || 'intermediate');
          next = refreshArmPlanSnapshot(next, level) as ArmPlan;
        } catch {
          /* валидация опциональна */
        }
      }
      const persisted = persistPlan(next);
      setPlan(next);
      setScreen('plan');
      flash(persisted ? message : `${message} Внимание: не удалось сохранить план в Storage.`);
    },
    [flash, flags],
  );
  const applyProgramPlan = useCallback((p: ArmPlan) => applyPlanCore(p, 'Готовая программа собрана.'), [applyPlanCore]);

  const applyPedPatch = useCallback((p: ArmPedUiPatch) => {
    setForm((prev) => ({
      ...prev,
      pedContext: p.pedContext,
      pedStatus: p.pedStatus,
      pharmaPhase: p.pharmaPhase,
      linkedSubstances: p.linkedSubstances,
    }));
  }, []);

  const activePlan = plan;
  const libraryProfile = {
    goal: form.goal ? String(form.goal) : undefined,
    level: form.level ? String(form.level) : undefined,
    technique: form.technique ? String(form.technique) : undefined,
    weeks: Number(form.weeks) || undefined,
    discipline: form.discipline ? String(form.discipline) : undefined,
    daysPerWeek: Number(form.daysPerWeek) || undefined,
    equipment: Array.isArray((form as any).equipment)
      ? ((form as any).equipment as unknown[]).map((x) => String(x)).filter(Boolean)
      : undefined,
    gymProfileId:
      form.gymProfileId === 'full_gym' || form.gymProfileId === 'home_minimal' || form.gymProfileId === 'travel'
        ? form.gymProfileId
        : undefined,
    injuries: Array.isArray(form.injuries)
      ? (form.injuries as unknown[])
          .map((x: any) => (typeof x === 'string' ? x : String(x?.type || x?.id || '')))
          .filter(Boolean)
      : undefined,
    weakPoints: Array.isArray(form.weakPoints)
      ? (form.weakPoints as unknown[]).map((x) => String(x)).filter(Boolean)
      : undefined,
    sex: form.sex === 'female' ? ('female' as const) : form.sex === 'male' ? ('male' as const) : undefined,
    ageYears: Number(form.ageYears) || undefined,
  };
  const proInput = (): ArmBuilderInput => {
    const wm = parseJsonSafe<Record<string, number>>(proWorkMaxText, {});
    const bench = parseJsonSafe<Record<string, number>>(proBenchText, {});
    const peaks = parseJsonSafe<any[]>(proPeaksText, []);
    const input: any = {
      ...form,
      patternId: proPattern || form.patternId || 'auto',
      autoSplit: (proPattern || 'auto') === 'auto',
      ...(Object.keys(wm).length ? { workMax: wm } : {}),
      ...(Object.keys(bench).length ? { bench } : {}),
      ...(Array.isArray(peaks) && peaks.length ? { peaks } : {}),
      mode: 'pro',
      path: form.path || 'data',
      inputVersion: 2,
    };
    return input as ArmBuilderInput;
  };

  const renderHome = () => (
    <div data-arm="v2-home">
      <div className="av2-card" style={{ padding: 0, background: 'transparent', border: 'none', boxShadow: 'none' }}>
        <div className="av2-header">
          <div>
            <h1 className="av2-title">АРМ-планировщик</h1>
            <p className="av2-sub">Армрестлинг и армлифтинг: готовые программы или генерация по твоим данным.</p>
          </div>
          <div className="av2-actions">
            <ArmOfflinePill />
            {flags.armModes ? <ArmModeSwitch value={mode} onChange={setMode} /> : null}
          </div>
        </div>
      </div>
      {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
      <div className="av2-grid2">
        {flags.armReadyPrograms ? (
          <button type="button" className="av2-path-card" data-arm="v2-path-ready" onClick={() => setScreen('library')}>
            <span className="av2-path-title">📚 Готовые программы</span>
            <span className="av2-sub">
              64 полные программы: армрестлинг, армлифтинг, гибрид, special. Фильтры, сравнение, «точно» или
              «адаптировать».
            </span>
            <span className="av2-badge av2-badge-info">Путь A · библиотека</span>
          </button>
        ) : null}
        <button
          type="button"
          className="av2-path-card"
          data-arm="v2-path-data"
          onClick={() => setScreen(mode === 'fast' ? 'fast' : mode === 'pro' ? 'pro' : 'standard')}
        >
          <span className="av2-path-title">⚙ Собрать по моим данным</span>
          <span className="av2-sub">
            {mode === 'pro'
              ? 'Все параметры, диагностика, ПЭД, год — в Про-режиме.'
              : 'Цель, стиль, условия, объём, восстановление → план с пояснениями.'}
          </span>
          <span className="av2-badge av2-badge-ok">Путь B · генерация</span>
        </button>
      </div>
      {activePlan ? (
        <div className="av2-card av2-card-tight" data-arm="v2-continue">
          <div className="av2-row av2-row-between">
            <div>
              <strong>Мой план</strong>
              <p className="av2-sub">
                {activePlan.weeks?.length || 0} нед · {String(activePlan.goal || '')} ·{' '}
                {String(activePlan.technique || '')} · {String(activePlan.discipline || '')}
              </p>
            </div>
            <div className="av2-actions">
              <button type="button" className="av2-btn" onClick={() => setScreen('plan')}>
                Открыть план
              </button>
              <button
                type="button"
                className="av2-btn av2-btn-ghost"
                onClick={() => {
                  clearLastPlan();
                  setPlan(null);
                }}
              >
                Скрыть
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <div className="av2-card av2-card-tight">
        <div className="av2-row">
          <button
            type="button"
            className="av2-btn"
            onClick={() => setScreen(mode === 'fast' ? 'fast' : mode === 'pro' ? 'pro' : 'standard')}
          >
            Собрать план
          </button>
          {mode === 'pro' ? (
            <button type="button" className="av2-btn" onClick={() => setScreen('pro')}>
              Открыть Про-режим
            </button>
          ) : null}
          <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('year')}>
            Годовой план
          </button>
          <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setGlossaryOpen(true)}>
            Словарь и термины
          </button>
          {props.onOpenLegacy ? (
            <button type="button" className="av2-btn av2-btn-ghost" onClick={props.onOpenLegacy}>
              Классический конструктор
            </button>
          ) : null}
          {props.onExit ? (
            <button type="button" className="av2-btn av2-btn-ghost" onClick={props.onExit}>
              Выйти
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );

  const renderFast = () => (
    <div data-arm="v2-fast">
      <div className="av2-header">
        <div>
          <h2 className="av2-title">Быстрый старт</h2>
          <p className="av2-sub">6–10 ответов — и план. Поля из профиля уже подставлены.</p>
        </div>
        <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('home')}>
          ← На главную
        </button>
      </div>
      {error ? <ArmErrorState message={error} onRetry={() => setError(null)} /> : null}
      <div className="av2-card">
        <div className="av2-grid2">
          <ChipRow
            label="Дисциплина"
            value={String(form.discipline || 'armwrestling') as any}
            options={DISC_OPTS as any}
            onChange={(v) => patch({ discipline: v })}
          />
          <ChipRow
            label="Стиль/техника"
            value={String(form.technique || 'balanced') as any}
            options={TECH_OPTS as any}
            onChange={(v) => patch({ technique: v })}
          />
          <ChipRow
            label="Цель"
            value={String(form.goal || 'strength') as any}
            options={GOAL_OPTS as any}
            onChange={(v) => patch({ goal: v })}
          />
          <ChipRow
            label="Уровень"
            value={String(form.level || 'intermediate') as any}
            options={LEVEL_OPTS as any}
            onChange={(v) => patch({ level: v })}
          />
        </div>
        <div className="av2-grid3" style={{ marginTop: 12 }}>
          <label className="av2-field">
            <span className="av2-label">Недель (1–52)</span>
            <input
              className="av2-input"
              inputMode="numeric"
              value={String(form.weeks ?? 8)}
              onChange={(e) => patch({ weeks: Math.max(1, Math.min(52, Math.round(Number(e.target.value) || 8))) })}
              aria-label="Недель"
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">Дней в неделю (1–7)</span>
            <input
              className="av2-input"
              inputMode="numeric"
              value={String(form.daysPerWeek ?? 3)}
              onChange={(e) =>
                patch({ daysPerWeek: Math.max(1, Math.min(7, Math.round(Number(e.target.value) || 3))) })
              }
              aria-label="Дней в неделю"
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">Лимит времени сессии, мин (0 = без лимита)</span>
            <input
              className="av2-input"
              inputMode="numeric"
              value={String(form.maxSessionMinutes ?? 0)}
              onChange={(e) => {
                const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                patch({ maxSessionMinutes: n > 0 ? n : undefined });
              }}
              aria-label="Лимит времени сессии"
            />
          </label>
        </div>
        <div style={{ marginTop: 12 }}>
          <ChipRow
            label="Оборудование"
            value={String(form.gymProfileId || 'full_gym') as any}
            options={GYM_OPTS as any}
            onChange={(v) => patch({ gymProfileId: v })}
          />
        </div>
        {busy ? <ArmLoading text="Собираем быстрый план…" /> : null}
        <div className="av2-footer-cta">
          <button type="button" className="av2-btn av2-btn-primary" disabled={busy} onClick={() => runBuild()}>
            Собрать план
          </button>
          <button type="button" className="av2-btn" onClick={() => setScreen('standard')}>
            Открыть Обычный
          </button>
        </div>
      </div>
    </div>
  );

  const renderStandard = () => {
    const steps = ['Цель и формат', 'Атлет и условия', 'Объём и прогрессия', 'Фарма-контекст', 'Сборка'];
    const errs = validate(form);
    return (
      <div data-arm="v2-standard">
        <div className="av2-header">
          <div>
            <h2 className="av2-title">Обычный режим · шаг {step + 1}/5</h2>
            <p className="av2-sub">{steps[step]}</p>
          </div>
          <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('home')}>
            ← На главную
          </button>
        </div>
        <div className="av2-tabs" role="tablist" aria-label="Шаги мастера">
          {steps.map((s, i) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={i === step}
              className="av2-tab"
              onClick={() => setStep(i)}
            >
              {i + 1}. {s}
            </button>
          ))}
        </div>
        {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
        {error ? <ArmErrorState message={error} onRetry={() => setError(null)} /> : null}
        {errs.length ? <ArmNotice tone="warn">{errs.join(' ')}</ArmNotice> : null}

        {step === 0 ? (
          <div className="av2-card">
            <div className="av2-grid2">
              <ChipRow
                label="Дисциплина"
                value={String(form.discipline || 'armwrestling') as any}
                options={DISC_OPTS as any}
                onChange={(v) => patch({ discipline: v, path: 'data' })}
              />
              <ChipRow
                label="Стиль/техника"
                value={String(form.technique || 'balanced') as any}
                options={TECH_OPTS as any}
                onChange={(v) => patch({ technique: v })}
              />
              <ChipRow
                label="Цель"
                value={String(form.goal || 'strength') as any}
                options={GOAL_OPTS as any}
                onChange={(v) => patch({ goal: v })}
              />
              <ChipRow
                label="Уровень"
                value={String(form.level || 'intermediate') as any}
                options={LEVEL_OPTS as any}
                onChange={(v) => patch({ level: v })}
              />
            </div>
            <div className="av2-grid3" style={{ marginTop: 12 }}>
              <label className="av2-field">
                <span className="av2-label">Недель (1–52)</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={String(form.weeks ?? 8)}
                  onChange={(e) => patch({ weeks: Math.max(1, Math.min(52, Math.round(Number(e.target.value) || 8))) })}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">Дней в неделю (1–7)</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={String(form.daysPerWeek ?? 4)}
                  onChange={(e) =>
                    patch({ daysPerWeek: Math.max(1, Math.min(7, Math.round(Number(e.target.value) || 4))) })
                  }
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">Дата старта (YYYY-MM-DD)</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  placeholder="2027-01-04"
                  value={String(form.planStartWeek || '')}
                  onChange={(e) => patch({ planStartWeek: e.target.value.trim() || undefined })}
                />
              </label>
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="av2-card">
            <div className="av2-grid3">
              <label className="av2-field">
                <span className="av2-label">Возраст</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={String(form.ageYears ?? '')}
                  onChange={(e) => patch({ ageYears: parseNumber(e.target.value) })}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">Вес, кг</span>
                <input
                  className="av2-input"
                  inputMode="decimal"
                  value={String(form.bodyWeightKg ?? '')}
                  onChange={(e) => patch({ bodyWeightKg: parseNumber(e.target.value) })}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">Стаж, лет</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={String(form.trainingYears ?? '')}
                  onChange={(e) => patch({ trainingYears: parseNumber(e.target.value) })}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">Лимит сессии, мин</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={String(form.maxSessionMinutes ?? 0)}
                  onChange={(e) => {
                    const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                    patch({ maxSessionMinutes: n > 0 ? n : undefined });
                  }}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">Сон, часов</span>
                <input
                  className="av2-input"
                  inputMode="decimal"
                  value={String(form.sleepHours ?? '')}
                  onChange={(e) => patch({ sleepHours: parseNumber(e.target.value) })}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">Стресс 0–10</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={String(form.stressLevel ?? '')}
                  onChange={(e) => patch({ stressLevel: parseNumber(e.target.value) })}
                />
              </label>
            </div>
            <div style={{ marginTop: 12 }}>
              <ChipRow
                label="Оборудование"
                value={String(form.gymProfileId || 'full_gym') as any}
                options={GYM_OPTS as any}
                onChange={(v) => patch({ gymProfileId: v })}
              />
            </div>
            <div style={{ marginTop: 12 }}>
              <ChipRow
                label="Пол"
                value={String(form.sex || 'male') as any}
                options={
                  [
                    { id: 'male', label: 'Мужской' },
                    { id: 'female', label: 'Женский' },
                  ] as any
                }
                onChange={(v) => patch({ sex: v })}
              />
            </div>
            <label className="av2-field" style={{ marginTop: 12 }}>
              <span className="av2-label">Слабые зоны (нажмите, чтобы выбрать)</span>
              <div className="av2-row">
                {ARM_MUSCLES.map((m) => {
                  const active = (form.weakPoints || []).includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      className="av2-chip"
                      aria-pressed={active}
                      onClick={() =>
                        patch({
                          weakPoints: active
                            ? (form.weakPoints || []).filter((x) => x !== m)
                            : [...(form.weakPoints || []), m].slice(0, 2),
                        })
                      }
                    >
                      {ARM_MUSCLE_RU[m] || m}
                    </button>
                  );
                })}
              </div>
            </label>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="av2-card">
            <div className="av2-grid2">
              <ChipRow
                label="Целевой объём"
                value={String(form.volumeGoal || 'mav') as any}
                options={VOLUME_OPTS as any}
                onChange={(v) => patch({ volumeGoal: v })}
              />
              <ChipRow
                label="Стратегия прогрессии"
                value={String(form.loadStrategy || 'auto') as any}
                options={LOAD_OPTS as any}
                onChange={(v) => patch({ loadStrategy: v as any })}
              />
            </div>
            <div className="av2-row" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={!!form.volumeWave}
                onClick={() => patch({ volumeWave: !form.volumeWave })}
              >
                Волна объёма внутри фазы
              </button>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={!!form.autoDeload}
                onClick={() => patch({ autoDeload: !form.autoDeload })}
              >
                Авто-делоад по ACWR/готовности
              </button>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={form.avoidAxialLoad === true}
                onClick={() => patch({ avoidAxialLoad: !form.avoidAxialLoad })}
              >
                Ограничить осевую нагрузку
              </button>
            </div>
            <div style={{ marginTop: 12 }}>
              <ChipRow
                label="Вход в мезоцикл"
                value={String(form.volumeRamp || 'standard') as any}
                options={
                  [
                    { id: 'standard', label: 'Стандартный' },
                    { id: 'preloaded', label: 'С предзагрузкой' },
                    { id: 'flat', label: 'Ровный' },
                  ] as any
                }
                onChange={(v) => patch({ volumeRamp: v as any })}
              />
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          flags.armPedContext ? (
            <ArmPedCard ageYears={form.ageYears} sex={form.sex} onChange={applyPedPatch} />
          ) : (
            <ArmNotice tone="info">ПЭД-контекст отключён в настройках.</ArmNotice>
          )
        ) : null}

        {step === 4 ? (
          <div className="av2-card">
            <h3 className="av2-card-title">Проверьте настройки и соберите план</h3>
            <dl className="av2-kv">
              <dt>Дисциплина / стиль</dt>
              <dd>
                {String(form.discipline || '—')} / {String(form.technique || '—')}
              </dd>
              <dt>Цель / уровень</dt>
              <dd>
                {String(form.goal || '—')} / {String(form.level || '—')}
              </dd>
              <dt>Горизонт</dt>
              <dd>
                {form.weeks || 8} нед · {form.daysPerWeek || 4} дн/нед{' '}
                {form.maxSessionMinutes ? `· ≤${form.maxSessionMinutes} мин` : ''}
              </dd>
              <dt>Оборудование</dt>
              <dd>{String(form.gymProfileId || 'full_gym')}</dd>
              <dt>Объём / прогрессия</dt>
              <dd>
                {String(form.volumeGoal || 'mav')} / {String(form.loadStrategy || 'auto')}
              </dd>
              <dt>ПЭД-статус</dt>
              <dd>{String(form.pedStatus || 'none')} (без доз и назначений)</dd>
            </dl>
            <div className="av2-grid2" style={{ marginTop: 12 }}>
              <label className="av2-field">
                <span className="av2-label">WorkMax (кг, JSON — необязательно)</span>
                <textarea
                  className="av2-textarea"
                  value={proWorkMaxText}
                  onChange={(e) => setProWorkMaxText(e.target.value)}
                  placeholder='{"wrist_flexors":30,"pronators":22}'
                  aria-label="WorkMax JSON"
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">Бенчмарки (JSON — необязательно)</span>
                <textarea
                  className="av2-textarea"
                  value={proBenchText}
                  onChange={(e) => setProBenchText(e.target.value)}
                  placeholder='{"rtKg":60,"pinchKg":20,"axleKg":150}'
                  aria-label="Бенчмарки JSON"
                />
              </label>
            </div>
            {busy ? <ArmLoading text="Собираем план с объяснениями…" /> : null}
            <div className="av2-footer-cta">
              <button type="button" className="av2-btn" disabled={busy} onClick={() => setStep(3)}>
                Назад
              </button>
              <button
                type="button"
                className="av2-btn av2-btn-primary"
                disabled={busy}
                onClick={() => {
                  const wm = parseJsonSafe<Record<string, number>>(proWorkMaxText, {});
                  const bench = parseJsonSafe<Record<string, number>>(proBenchText, {});
                  runBuild({
                    ...(buildArmQuickStartInput({}, { ...form, mode: 'standard', path: 'data' } as any) as any),
                    ...(Object.keys(wm).length ? { workMax: wm } : {}),
                    ...(Object.keys(bench).length ? { bench } : {}),
                  } as ArmBuilderInput);
                }}
              >
                Собрать план
              </button>
            </div>
          </div>
        ) : null}

        <div className="av2-footer-cta">
          <button
            type="button"
            className="av2-btn"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            Назад
          </button>
          {step < 4 ? (
            <button
              type="button"
              className="av2-btn av2-btn-primary"
              onClick={() => setStep((s) => Math.min(4, s + 1))}
            >
              Далее
            </button>
          ) : null}
        </div>
      </div>
    );
  };

  const renderPro = () => (
    <div data-arm="v2-pro">
      <div className="av2-header">
        <div>
          <h2 className="av2-title">Арм-планировщик · Про</h2>
          <p className="av2-sub">Все параметры, библиотека, ПЭД, годовой план, объяснения, экспорт.</p>
        </div>
        <div className="av2-actions">
          <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('home')}>
            ← На главную
          </button>
          <button
            type="button"
            className="av2-btn av2-btn-primary"
            disabled={busy}
            onClick={() => runBuild(proInput())}
          >
            Собрать план
          </button>
        </div>
      </div>
      {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
      {error ? <ArmErrorState message={error} onRetry={() => setError(null)} /> : null}
      <div className="av2-tabs" role="tablist" aria-label="Разделы Про-режима">
        {(
          [
            ['data', 'Данные'],
            ['generation', 'Генерация'],
            ['ped', 'ПЭД'],
            ['library', 'Библиотека'],
            ['year', 'Год'],
            ['export', 'Экспорт'],
            ['coach', 'Тренер'],
            ['import', 'Протокол'],
            ['backup', 'Бэкап'],
          ] as const
        )
          .filter(([id]) => (id === 'ped' ? flags.armPedContext : id === 'library' ? flags.armReadyPrograms : true))
          .map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={proTab === id}
              className="av2-tab"
              onClick={() => setProTab(id)}
            >
              {label}
            </button>
          ))}
        <button
          type="button"
          role="tab"
          aria-selected={proTab === 'plan'}
          className="av2-tab"
          onClick={() => setProTab('plan')}
        >
          План
        </button>
      </div>
      {proTab === 'data' ? (
        <div className="av2-card">
          <div className="av2-grid2">
            <ChipRow
              label="Дисциплина"
              value={String(form.discipline || 'armwrestling') as any}
              options={DISC_OPTS as any}
              onChange={(v) => patch({ discipline: v })}
            />
            <ChipRow
              label="Цель"
              value={String(form.goal || 'strength') as any}
              options={GOAL_OPTS as any}
              onChange={(v) => patch({ goal: v })}
            />
            <ChipRow
              label="Уровень"
              value={String(form.level || 'intermediate') as any}
              options={LEVEL_OPTS as any}
              onChange={(v) => patch({ level: v })}
            />
            <ChipRow
              label="Стиль"
              value={String(form.technique || 'balanced') as any}
              options={TECH_OPTS as any}
              onChange={(v) => patch({ technique: v })}
            />
            <ChipRow
              label="Оборудование"
              value={String(form.gymProfileId || 'full_gym') as any}
              options={GYM_OPTS as any}
              onChange={(v) => patch({ gymProfileId: v })}
            />
            <ChipRow
              label="Пол"
              value={String(form.sex || 'male') as any}
              options={
                [
                  { id: 'male', label: 'Мужской' },
                  { id: 'female', label: 'Женский' },
                ] as any
              }
              onChange={(v) => patch({ sex: v })}
            />
          </div>
          <div className="av2-grid3" style={{ marginTop: 12 }}>
            <label className="av2-field">
              <span className="av2-label">Недель</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.weeks ?? 8)}
                onChange={(e) => patch({ weeks: Math.max(1, Math.min(52, Math.round(Number(e.target.value) || 8))) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Дней/нед</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.daysPerWeek ?? 4)}
                onChange={(e) =>
                  patch({ daysPerWeek: Math.max(1, Math.min(7, Math.round(Number(e.target.value) || 4))) })
                }
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Дата старта</span>
              <input
                className="av2-input"
                inputMode="numeric"
                placeholder="2027-01-04"
                value={String(form.planStartWeek || '')}
                onChange={(e) => patch({ planStartWeek: e.target.value.trim() || undefined })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Сплит (auto или id)</span>
              <input
                className="av2-input"
                value={proPattern}
                onChange={(e) => setProPattern(e.target.value.trim())}
                aria-label="Сплит"
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Возраст</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.ageYears ?? '')}
                onChange={(e) => patch({ ageYears: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Вес, кг</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.bodyWeightKg ?? '')}
                onChange={(e) => patch({ bodyWeightKg: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Старж, лет</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.trainingYears ?? '')}
                onChange={(e) => patch({ trainingYears: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Целевой вес, кг</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.targetWeightKg ?? '')}
                onChange={(e) => patch({ targetWeightKg: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Дата соревнования (YYYY-MM-DD)</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.competitionDateIso || '')}
                onChange={(e) => patch({ competitionDateIso: e.target.value.trim() || undefined })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Сон, ч</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.sleepHours ?? '')}
                onChange={(e) => patch({ sleepHours: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Стресс 0–10</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.stressLevel ?? '')}
                onChange={(e) => patch({ stressLevel: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">HRV, мс</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.hrvMs ?? '')}
                onChange={(e) => patch({ hrvMs: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">HRV baseline, мс</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.hrvBaselineMs ?? '')}
                onChange={(e) => patch({ hrvBaselineMs: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">HRV z-оценка</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.hrvBaselineZ ?? '')}
                onChange={(e) => patch({ hrvBaselineZ: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Болезненность 0–10</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.soreness010 ?? '')}
                onChange={(e) => patch({ soreness010: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Множитель восстановления 0.6–1.5</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.recoveryMultOverride ?? '')}
                onChange={(e) => patch({ recoveryMultOverride: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Шаг нагрузки, кг</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.loadIncrementKg ?? '')}
                onChange={(e) => patch({ loadIncrementKg: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Лимит сессии, мин</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.maxSessionMinutes ?? 0)}
                onChange={(e) => {
                  const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                  patch({ maxSessionMinutes: n > 0 ? n : undefined });
                }}
              />
            </label>
          </div>
          <div className="av2-grid2" style={{ marginTop: 12 }}>
            <label className="av2-field">
              <span className="av2-label">WorkMax (JSON)</span>
              <textarea
                className="av2-textarea"
                value={proWorkMaxText}
                onChange={(e) => setProWorkMaxText(e.target.value)}
                placeholder='{"wrist_flexors":30}'
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Бенчмарки (JSON)</span>
              <textarea
                className="av2-textarea"
                value={proBenchText}
                onChange={(e) => setProBenchText(e.target.value)}
                placeholder='{"rtKg":60,"axleKg":150}'
              />
            </label>
          </div>
          <label className="av2-field" style={{ marginTop: 12 }}>
            <span className="av2-label">Пики (JSON-массив: week, priority A/B/C, name)</span>
            <textarea className="av2-textarea" value={proPeaksText} onChange={(e) => setProPeaksText(e.target.value)} />
          </label>
          <div className="av2-row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="av2-chip"
              aria-pressed={form.autoDeload === true}
              onClick={() => patch({ autoDeload: !form.autoDeload })}
            >
              Авто-делоад
            </button>
            <button
              type="button"
              className="av2-chip"
              aria-pressed={form.volumeWave === true}
              onClick={() => patch({ volumeWave: !form.volumeWave })}
            >
              Волна объёма
            </button>
            <button
              type="button"
              className="av2-chip"
              aria-pressed={form.avoidAxialLoad === true}
              onClick={() => patch({ avoidAxialLoad: !form.avoidAxialLoad })}
            >
              Ограничить осевую нагрузку
            </button>
            <button
              type="button"
              className="av2-chip"
              aria-pressed={form.fewerCompound === true}
              onClick={() => patch({ fewerCompound: !form.fewerCompound })}
            >
              Меньше многосуставных
            </button>
          </div>
          <div style={{ marginTop: 12 }}>
            {flags.armUnifiedMeasurements ? (
              <ArmMeasurementsCard
                onApplyBench={(bench) => {
                  setProBenchText(JSON.stringify(bench));
                  patch({ bench: bench as any });
                  flash('Бенчмарки из единого профиля замеров применены.');
                }}
              />
            ) : (
              <ArmNotice tone="info">Единый профиль замеров отключён флагом (armUnifiedMeasurements).</ArmNotice>
            )}
          </div>
        </div>
      ) : null}
      {proTab === 'generation' ? (
        <div className="av2-card">
          <div className="av2-grid2">
            <ChipRow
              label="Целевой объём"
              value={String(form.volumeGoal || 'mav') as any}
              options={VOLUME_OPTS as any}
              onChange={(v) => patch({ volumeGoal: v })}
            />
            <ChipRow
              label="Стратегия прогрессии"
              value={String(form.loadStrategy || 'auto') as any}
              options={LOAD_OPTS as any}
              onChange={(v) => patch({ loadStrategy: v as any })}
            />
            <ChipRow
              label="Вход в мезоцикл"
              value={String(form.volumeRamp || 'standard') as any}
              options={
                [
                  { id: 'standard', label: 'Стандартный' },
                  { id: 'preloaded', label: 'С предзагрузкой' },
                  { id: 'flat', label: 'Ровный' },
                ] as any
              }
              onChange={(v) => patch({ volumeRamp: v as any })}
            />
            <ChipRow
              label="Тип делоада"
              value={String(form.deloadType || 'volume') as any}
              options={
                [
                  { id: 'volume', label: 'Объёмный' },
                  { id: 'neural', label: 'Нейральный' },
                  { id: 'mini', label: 'Мини' },
                  { id: 'full_rest', label: 'Полный отдых' },
                ] as any
              }
              onChange={(v) => patch({ deloadType: v as any })}
            />
          </div>
          <p className="av2-sub" style={{ marginTop: 8 }}>
            В Про-режиме доступны все входы: объём (MEV/MAV/MRV), ramp/wave, стратегии, делоад, специализация,
            платформа, авто-делоад, ограничения. Изменения сразу видны в предпросмотре плана.
          </p>
          <div style={{ marginTop: 12 }}>
            <ArmRecalibrateCard
              baseWorkMaxByExercise={form.workMaxByExercise}
              onApply={(wm, rationale) => {
                patch({ workMaxByExercise: wm });
                setProWorkMaxText(JSON.stringify(wm));
                flash(rationale.join(' '));
              }}
            />
            <ArmMevV2Card
              level={String(form.level || 'intermediate')}
              onApply={(res) => patch({ mevCalibration: res as any })}
            />
            <ArmPlateauCard />
          </div>
          <div className="av2-footer-cta">
            <button
              type="button"
              className="av2-btn av2-btn-primary"
              disabled={busy}
              onClick={() => runBuild(proInput())}
            >
              Собрать план (Про)
            </button>
          </div>
        </div>
      ) : null}
      {flags.armPedContext && proTab === 'ped' ? (
        <ArmPedConsole ageYears={form.ageYears} sex={form.sex} onChange={applyPedPatch} />
      ) : null}
      {proTab === 'coach' ? (
        <ArmCoachWorkspaceCard
          plan={activePlan}
          onToast={flash}
          onOpenPlan={(p) => applyPlanCore(p, 'План атлета открыт.')}
        />
      ) : null}
      {proTab === 'import' ? <ArmProtocolImportCard onToast={flash} /> : null}
      {proTab === 'backup' ? <ArmBackupRestoreCard /> : null}
      {flags.armReadyPrograms && proTab === 'library' ? (
        <ArmProgramLibraryV2 profile={libraryProfile} onPickPlan={applyProgramPlan} onToast={flash} />
      ) : null}
      {proTab === 'year' ? (
        <ArmAnnualTimelineV2
          initialWeeks={Number(form.weeks) || 16}
          initialStartDate={String(form.planStartWeek || '')}
          onApplyPeaks={(peaks, weeks, startDate) => {
            patch({ peaks: peaks as any, weeks, ...(startDate ? { planStartWeek: startDate } : {}) });
            setProPeaksText(JSON.stringify(peaks));
            flash(`Пики применены: ${peaks.length}, недель: ${weeks}.`);
          }}
        />
      ) : null}
      {proTab === 'plan' ? (
        activePlan ? (
          <ArmPlanViewerV2
            plan={activePlan}
            onBack={() => setProTab('data')}
            onUpdatePlan={(p) => setActivePlanAndPersist(p, setPlan, persistPlan)}
            onToast={flash}
            runtimeEnabled={flags.armRuntimeBridge}
          />
        ) : (
          <ArmNotice tone="info">План ещё не собран. Нажмите «Собрать план» или откройте библиотеку.</ArmNotice>
        )
      ) : null}
      {proTab === 'export' ? (
        activePlan ? (
          <ArmPlanViewerV2
            plan={activePlan}
            initialTab="export"
            onUpdatePlan={(p) => setActivePlanAndPersist(p, setPlan, persistPlan)}
            onToast={flash}
            runtimeEnabled={flags.armRuntimeBridge}
          />
        ) : (
          <ArmNotice tone="info">Сначала соберите план — затем доступен экспорт.</ArmNotice>
        )
      ) : null}
    </div>
  );

  const renderYear = () => (
    <div>
      <div className="av2-header">
        <h2 className="av2-title">Годовой план</h2>
        <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('home')}>
          ← На главную
        </button>
      </div>
      <ArmAnnualTimelineV2
        initialWeeks={Number(form.weeks) || 16}
        initialStartDate={String(form.planStartWeek || '')}
        onApplyPeaks={(peaks, weeks, startDate) => {
          patch({ peaks: peaks as any, weeks, ...(startDate ? { planStartWeek: startDate } : {}) });
          flash(`Пики применены: ${peaks.length}, недель: ${weeks}.`);
          setScreen('standard');
        }}
      />
    </div>
  );

  return (
    <ArmErrorBoundary>
      <div className="arm-v2 train-arm ath-scope" data-arm="v2-app">
        {screen === 'home' ? renderHome() : null}
        {screen === 'library' && flags.armReadyPrograms ? (
          <ArmProgramLibraryV2
            profile={libraryProfile}
            onBack={() => setScreen('home')}
            onPickPlan={applyProgramPlan}
            onToast={flash}
          />
        ) : null}
        {screen === 'fast' ? renderFast() : null}
        {screen === 'standard' ? renderStandard() : null}
        {screen === 'pro' ? renderPro() : null}
        {screen === 'year' ? renderYear() : null}
        {screen === 'plan' && activePlan ? (
          <>
            {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
            <ArmPlanViewerV2
              plan={activePlan}
              onBack={() => setScreen(mode === 'pro' ? 'pro' : mode === 'fast' ? 'fast' : 'standard')}
              onUpdatePlan={(p) => setActivePlanAndPersist(p, setPlan, persistPlan)}
              onToast={flash}
              runtimeEnabled={flags.armRuntimeBridge}
            />
          </>
        ) : null}
        {screen === 'plan' && !activePlan ? (
          <ArmNotice tone="warn">План не найден — вернитесь на главную и соберите его.</ArmNotice>
        ) : null}
        <ArmSheet open={glossaryOpen} title="Словарь ARM" onClose={() => setGlossaryOpen(false)}>
          <p className="av2-sub">Термины и определения ({ARM_GLOSSARY.length}).</p>
          <div style={{ maxHeight: '50vh', overflow: 'auto' }}>
            {ARM_GLOSSARY.map((t) => (
              <div key={t.termId} style={{ padding: '8px 0', borderBottom: '1px solid var(--av2-line)' }}>
                <strong>{t.title}</strong>
                <p className="av2-sub" style={{ margin: '4px 0 0' }}>
                  {t.shortDef}
                </p>
              </div>
            ))}
          </div>
        </ArmSheet>
      </div>
    </ArmErrorBoundary>
  );
}

export function setActivePlanAndPersist(plan: ArmPlan, setPlan: (p: ArmPlan) => void, persist: (p: ArmPlan) => void) {
  let next = plan;
  try {
    const level = String((plan as any)?.level || (plan as any)?.inputSnapshot?.level || 'intermediate');
    const hadExplanations = Array.isArray((plan as any)?.explanations) && (plan as any).explanations.length > 0;
    // Сначала explanations, затем snapshot: planSnapshotId хеширует explanations/refs.
    let prepared: ArmPlan = plan;
    if (hadExplanations) {
      try {
        prepared = attachArmExplanations(plan, (plan as any)?.inputSnapshot || undefined);
      } catch {
        prepared = plan;
      }
    }
    next = refreshArmPlanSnapshot(prepared, level) as ArmPlan;
  } catch {
    next = plan;
  }
  setPlan(next);
  persist(next);
}

export default ArmPlannerV2;
