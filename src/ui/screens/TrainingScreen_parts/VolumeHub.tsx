/** VolumeHub.tsx — ЕДИНЫЙ хаб объёма без дублей (полированный, как Интеллект).
 *  Объединяет VolumeOptimizerTab (MEV/MAV/MRV), TonnageCalcTab (тоннаж/КПШ/УОИ) и PlateCalcTab (блины).
 *  Единый персистентный VolumeInput (localStorage), живые KPI на карточках, 44px тачи.
 */
import React, { useMemo, useState, useEffect } from 'react';
import { VolumeOptimizerTab, DEFAULT_VOLUME_ROWS, type VolumeDivision } from './VolumeOptimizerTab';
import { TonnageCalcTab } from './TonnageCalcTab';
import { PlateCalcTab } from './PlateCalcTab';
import { getExerciseById } from '../../../core/exercise-catalog';
import type { ProExerciseRow } from '../../../engines/volume-optimizer-pro.engine';
import { ruCount } from '../../../engines/ru-plural';
import { notifyIntelUpdated } from '../../../engines/pro/intel-signals.engine';
import { MetricRow, Worksheet, ActionRow, EmptyState } from './StudioKit';
import {
  FractionalVolumeCard,
  PlatePreview,
  ProgressionCard,
  WeightPickerSheet,
  roundToStep,
} from './StudioVolumeExtras';
import { ExplainSheet } from './StudioExplainSheet';
import { StudioBodyMapStage } from './StudioBodyMapStage';
import { StudioTonnageAnalyticsCard } from './StudioTonnageAnalyticsCard';
import { PlatformExtrasSection } from './StudioPlatformExtras';
import { ProgramCompare } from './StudioQualityExtras';
import { divisionForProgram, pickCompareSide, programToCompareSide } from './program-compare-side';
import { PopupSelect } from '../SRCBBScreen_parts/TrainingPopups';
import { loadUserPrograms } from '../../../engines/user-program/program-store';
import { effectiveVolumeByMuscle } from '../../../engines/volume-canonical.engine';
import { getVolumeLandmarks } from '../../../engines/volume-landmarks.engine';
import { activeGymProfile, weightStepForExercise } from '../../../engines/gym-profile.engine';
import {
  applyProgressionRules,
  presetProgressionRules,
  type ProgressionRule,
} from '../../../engines/studios/progression-dsl.engine';
import { getProfile } from '../../../core/profile-manager';

const ACCENT = 'var(--ts-signal, var(--warning, #f59e0b))';
const ROWS_KEY = 'he_volume_hub_rows_v1';
const RU_ROWS: readonly [string, string, string] = ['строка', 'строки', 'строк'];
const CARD: React.CSSProperties = {
  background: 'var(--ts-surface, var(--surface-1, #12161d))',
  border: '1px solid var(--ts-rule, var(--border-subtle, rgba(255, 255, 255, 0.08)))',
  borderRadius: 12,
  padding: 12,
  marginBottom: 10,
  transition: 'border-color 0.14s ease',
};

type HubMode = 'volume' | 'tonnage' | 'plates';

const MODE_DEFS: Array<{ m: HubMode; label: string; icon: string; desc: string; accent: string; hint: string }> = [
  {
    m: 'volume',
    label: 'Объём',
    icon: '📐',
    accent: 'var(--success, #2ed573)',
    desc: 'MEV/MAV/MRV, оптимизация, SFR, прогрессия',
    hint: 'По мышцам · сеты vs MEV/MAV/MRV · частота · SFR',
  },
  {
    m: 'tonnage',
    label: 'Тоннаж',
    icon: '⚖️',
    accent: 'var(--info, #1e90ff)',
    desc: 'Тоннаж/КПШ/УОИ, Прилепин + INOL',
    hint: 'вес×репы×сеты · INOL · зоны Прилепина · становая ×0.75',
  },
  {
    m: 'plates',
    label: 'Блины',
    icon: '🥞',
    accent: 'var(--warning, #ffa502)',
    desc: 'Грифы 8 типов, блины, %1RM, разминка',
    hint: 'Подбор блинов · 1RM-пресеты · SVG грифа · разминка',
  },
];

function queryHubInit(initialMode?: HubMode, initialWeight?: number): { mode: HubMode; weight?: number } {
  if (typeof window === 'undefined') return { mode: initialMode ?? 'volume', weight: initialWeight };
  try {
    const q = new URLSearchParams(window.location.search);
    const m = q.get('volmode');
    const mode: HubMode = m === 'tonnage' || m === 'plates' || m === 'volume' ? m : (initialMode ?? 'volume');
    const wRaw = q.get('weight');
    const w = wRaw !== null ? Number(wRaw) : initialWeight;
    return { mode, weight: typeof w === 'number' && w > 0 ? w : undefined };
  } catch {
    return { mode: initialMode ?? 'volume', weight: initialWeight };
  }
}

function loadSavedRows(): ProExerciseRow[] {
  try {
    const raw = localStorage.getItem(ROWS_KEY);
    if (!raw) return DEFAULT_VOLUME_ROWS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_VOLUME_ROWS;
  } catch {
    return DEFAULT_VOLUME_ROWS;
  }
}

export const VolumeHub: React.FC<{
  initialMode?: HubMode;
  initialWeight?: number;
  division?: VolumeDivision;
  calVersion?: number;
}> = ({ initialMode, initialWeight, division, calVersion }) => {
  const [queryInit] = useState(() =>
    queryHubInit(initialMode ?? (division === 'pl' ? 'tonnage' : undefined), initialWeight),
  );
  const [mode, setMode] = useState<HubMode>(queryInit.mode);
  const [rowsEdited, setRowsEdited] = useState(false);

  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  const active = MODE_DEFS.find((d) => d.m === mode)!;

  const [hubRows, setHubRows] = useState<ProExerciseRow[]>(loadSavedRows);
  const [explainTopic, setExplainTopic] = useState<string | null>(null);
  const [progressPreset, setProgressPreset] = useState<'linear' | 'greyskull' | 'double' | 'triple' | 'add_time'>(
    'double',
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerRowId, setPickerRowId] = useState<string | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem(ROWS_KEY, JSON.stringify(hubRows));
      notifyIntelUpdated();
    } catch {
      /* ignore */
    }
  }, [hubRows]);

  const updateRows: React.Dispatch<React.SetStateAction<ProExerciseRow[]>> = (next) => {
    setRowsEdited(true);
    setHubRows(next);
  };

  // L-Q3: сравнение двух сохранённых программ (A/B) — живые данные из he_user_programs.
  const [compareTick, setCompareTick] = useState(0);
  useEffect(() => {
    const bump = () => setCompareTick((n) => n + 1);
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === 'he_user_programs') bump();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
      window.addEventListener('focus', bump);
      window.addEventListener('he-intel-updated', bump);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener('focus', bump);
        window.removeEventListener('he-intel-updated', bump);
      }
    };
  }, []);
  const savedPrograms = useMemo(() => {
    try {
      return loadUserPrograms();
    } catch {
      return [];
    }
  }, [compareTick]);
  const [compareA, setCompareA] = useState('');
  const [compareB, setCompareB] = useState('');
  const compareIds = useMemo(() => savedPrograms.map((p) => p.meta.id), [savedPrograms]);
  const programOptions = useMemo(
    () =>
      savedPrograms.map((p) => ({
        id: p.meta.id,
        label: p.meta.title || 'Программа',
        desc: `${p.meta.daysPerWeek} дн/нед · ${p.meta.weeks} нед`,
      })),
    [savedPrograms],
  );
  const effectiveA = compareIds.includes(compareA) ? compareA : compareIds[0] || '';
  const fallbackB = compareIds.find((id) => id !== effectiveA) || '';
  const effectiveB = compareIds.includes(compareB) && compareB !== effectiveA ? compareB : fallbackB;
  const programA = savedPrograms.find((p) => p.meta.id === effectiveA) || null;
  const programB = savedPrograms.find((p) => p.meta.id === effectiveB) || null;
  const sideA = useMemo(
    () => programToCompareSide(programA, divisionForProgram(programA), programA?.meta?.level),
    [programA],
  );
  const sideB = useMemo(
    () => programToCompareSide(programB, divisionForProgram(programB), programB?.meta?.level),
    [programB],
  );
  // Одна и та же программа не может стоять с двух сторон: выбор A, равный текущей B,
  // меняет стороны местами (и наоборот).
  const pickCompare = (side: 'a' | 'b', v: string) => {
    const next = pickCompareSide(programOptions, effectiveA, effectiveB, side, v);
    setCompareA(next.aId);
    setCompareB(next.bId);
  };
  const pickCompareA = (v: string) => pickCompare('a', v);
  const pickCompareB = (v: string) => pickCompare('b', v);

  const totalSets = useMemo(() => hubRows.reduce((s, r) => s + (Number(r.sets) || 0), 0), [hubRows]);
  const totalTonnage = useMemo(
    () =>
      Math.round(
        hubRows.reduce((s, r) => s + (Number(r.weight) || 0) * (Number(r.reps) || 0) * (Number(r.sets) || 0), 0),
      ),
    [hubRows],
  );
  const topWeight = useMemo(() => hubRows.reduce((m, r) => Math.max(m, r.weight || 0), 0), [hubRows]);
  const plateExercises = useMemo(
    () =>
      hubRows.map((r) => {
        const ex = getExerciseById(r.exerciseId) as { name?: string } | undefined;
        return { id: r.id, label: ex?.name || r.exerciseId, weight: r.weight > 0 ? r.weight : undefined };
      }),
    [hubRows],
  );

  const handlePlateApply = (actualWeight: number, exerciseId?: string) => {
    if (!exerciseId) return;
    updateRows((prev) => prev.map((r) => (r.id === exerciseId ? { ...r, weight: actualWeight } : r)));
  };

  // L-V2: дробный объём (канон volume-canonical: direct + indirect-коэффициенты).
  const fractionalRows = useMemo(() => {
    try {
      const level = String((getProfile() as any)?.settings?.training?.level || 'intermediate');
      const ev = effectiveVolumeByMuscle(
        hubRows.map((r) => ({
          exerciseId: r.exerciseId,
          day: Number(r.day) || 1,
          sets: Number(r.sets) || 0,
          weight: Number(r.weight) || 0,
        })),
      );
      const keys = Array.from(new Set([...Object.keys(ev.direct), ...Object.keys(ev.indirect)]));
      return keys
        .map((k) => {
          const lm = getVolumeLandmarks(level, k);
          return {
            muscle: k,
            label: k,
            directSets: Math.round((ev.direct[k] || 0) * 100) / 100,
            secondarySets: Math.round((ev.indirect[k] || 0) * 100) / 100,
            effectiveSets: Math.round((ev.effective[k] || 0) * 100) / 100,
            mev: lm?.mev,
            mav: lm?.mav,
            mrv: lm?.mrv,
          };
        })
        .filter((r) => r.directSets > 0 || (r.secondarySets || 0) > 0)
        .sort((a, b) => (b.effectiveSets || 0) - (a.effectiveSets || 0));
    } catch {
      return [];
    }
  }, [hubRows]);

  // L-V4: умная прогрессия по правилу (пресеты linear/Greyskull/double/triple/add_time).
  const progressionRules: ProgressionRule[] = useMemo(() => presetProgressionRules(progressPreset), [progressPreset]);
  const progressionRow = hubRows[0] || null;
  const progressionDecision = useMemo(() => {
    if (!progressionRow) return null;
    const reps = Number(progressionRow.reps) || 0;
    const sets = Math.max(1, Number(progressionRow.sets) || 1);
    return applyProgressionRules(
      {
        weightKg: Number(progressionRow.weight) || 0,
        repsTop: reps,
        repsDone: Array.from({ length: sets }, () => reps),
        sets,
        rpe: progressionRow.rpe,
        rir: progressionRow.rpe != null ? Math.max(0, 10 - Number(progressionRow.rpe)) : undefined,
      },
      progressionRules,
    );
  }, [progressionRow, progressionRules]);

  const pickerRow = useMemo(() => hubRows.find((r) => r.id === pickerRowId) || null, [hubRows, pickerRowId]);
  const pickerExerciseName = pickerRow
    ? (getExerciseById(pickerRow.exerciseId) as { name?: string } | undefined)?.name || pickerRow.exerciseId
    : '';
  const gymProfile = useMemo(() => {
    try {
      return activeGymProfile();
    } catch {
      return null;
    }
  }, []);
  const pickerStep = useMemo(() => {
    try {
      return weightStepForExercise(pickerExerciseName, gymProfile) || 2.5;
    } catch {
      return 2.5;
    }
  }, [pickerExerciseName, gymProfile]);

  const kpiText = (m: HubMode) =>
    m === 'volume'
      ? `${totalSets} сет. · ${hubRows.length} упр.`
      : m === 'tonnage'
        ? `${totalTonnage.toLocaleString('ru-RU')} кг`
        : topWeight > 0
          ? `пик ${topWeight} кг`
          : '—';

  return (
    <div
      className="train-volumehub tstudio"
      data-studio="load"
      style={{ padding: '4px 0 18px', color: 'var(--ts-text, var(--text, #f8fafc))', maxWidth: 820, margin: '0 auto' }}
    >
      <header className="tstudio-masthead" style={{ paddingTop: 0 }}>
        <div className="tstudio-small tstudio-muted">Интеллект тренировки</div>
        <h2 className="tstudio-stage-title" style={{ marginTop: 4 }}>
          Объём — единый хаб
        </h2>
        <p className="tstudio-stage-sub">
          MEV/MAV/MRV + тоннаж/КПШ + блины — один расчёт без дублей. Строки общие для всех трёх режимов.
        </p>
        <MetricRow
          ariaLabel="Сводка объёма"
          items={[
            { label: 'Подходы', value: totalSets },
            { label: 'Упражнения', value: hubRows.length },
            {
              label: 'Тоннаж',
              value: totalTonnage.toLocaleString('ru-RU'),
              unit: 'кг',
            },
            {
              label: 'Пик веса',
              value: topWeight > 0 ? topWeight : '—',
              unit: topWeight > 0 ? 'кг' : undefined,
            },
          ]}
        />
      </header>

      <div className="tstudio-seg" aria-label="Режимы объёма" style={{ marginTop: 12 }}>
        {MODE_DEFS.map(({ m, label, desc }) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            title={desc}
            aria-pressed={mode === m}
            className="tstudio-seg-tab"
          >
            {label}
          </button>
        ))}
      </div>

      <Worksheet label={active.label} desc={active.desc}>
        {mode === 'volume' && (
          <>
            <VolumeOptimizerTab rows={hubRows} onRowsChange={updateRows} division={division} calVersion={calVersion} />
            <Worksheet label="Дробный объём" desc="Канон volume-canonical: direct + indirect по коэффициентам движка">
              <FractionalVolumeCard
                rows={fractionalRows}
                title="Дробный объём по мышцам"
                initialMode="effective"
                onExplain={() => setExplainTopic('mev')}
              />
            </Worksheet>
            <Worksheet label="Карта тела" desc="Объём по мышцам · восстановление (SRA) · мышцы без нагрузки">
              <StudioBodyMapStage rows={hubRows} />
            </Worksheet>
            <Worksheet label="Умная прогрессия" desc="Правило → следующий вес, подходы и повторы">
              <div className="tstudio-seg" aria-label="Пресет прогрессии">
                {(
                  [
                    ['linear', 'Линейная'],
                    ['greyskull', 'Greyskull'],
                    ['double', 'Двойная'],
                    ['triple', 'Тройная'],
                    ['add_time', '+время'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setProgressPreset(id)}
                    aria-pressed={progressPreset === id}
                    className="tstudio-seg-tab"
                  >
                    {label}
                  </button>
                ))}
              </div>
              {progressionDecision && progressionRow ? (
                <ProgressionCard
                  decision={{
                    action: progressionDecision.action,
                    weightKg: progressionDecision.weightKg,
                    sets: progressionDecision.sets,
                    reps: progressionDecision.reps,
                    reason: progressionDecision.reason,
                    matchedRuleName: progressionDecision.matchedRuleName,
                  }}
                  preset={progressPreset}
                  onPresetChange={(p) => setProgressPreset(p)}
                  onApply={() => {
                    updateRows((prev) =>
                      prev.map((r) =>
                        r.id === progressionRow.id
                          ? {
                              ...r,
                              weight: progressionDecision.weightKg,
                              sets: progressionDecision.sets,
                              reps: progressionDecision.reps,
                            }
                          : r,
                      ),
                    );
                  }}
                  inputSummary={`Строка: ${(getExerciseById(progressionRow.exerciseId) as { name?: string } | undefined)?.name || progressionRow.exerciseId} · ${progressionRow.weight} кг × ${progressionRow.reps} × ${progressionRow.sets}`}
                />
              ) : (
                <EmptyState title="Нет строк для прогрессии" hint="Добавьте упражнение в таблицу объёма." />
              )}
            </Worksheet>
            <Worksheet label="Выбор веса" desc="Weight picker под инвентарь активного зала">
              <ActionRow>
                <button
                  type="button"
                  className="tstudio-btn"
                  onClick={() => {
                    setPickerRowId(progressionRow?.id || hubRows[0]?.id || null);
                    setPickerOpen(true);
                  }}
                >
                  Подобрать вес
                </button>
                {gymProfile?.name ? (
                  <span className="tstudio-small tstudio-muted">
                    Зал: {gymProfile.name} · шаг {pickerStep} кг
                  </span>
                ) : null}
              </ActionRow>
              {progressionRow ? (
                <PlatePreview
                  weightKg={Number(progressionRow.weight) || 0}
                  barKg={Number((gymProfile as any)?.barWeightKg ?? 20)}
                />
              ) : null}
            </Worksheet>
          </>
        )}
        {mode === 'tonnage' && <TonnageCalcTab sharedRows={hubRows} onSharedRowsChange={updateRows} />}
        {mode === 'plates' && (
          <PlateCalcTab
            initialWeight={!rowsEdited && queryInit.weight ? queryInit.weight : topWeight > 0 ? topWeight : undefined}
            exerciseOptions={plateExercises}
            onApply={handlePlateApply}
            applyLabel="✅ Вернуть вес в строки"
          />
        )}
      </Worksheet>

      {mode !== 'plates' ? <StudioTonnageAnalyticsCard /> : null}

      <div className="tstudio-actionrow">
        {mode !== 'volume' && (
          <button type="button" className="tstudio-btn" onClick={() => setMode('volume')}>
            ← Объём
          </button>
        )}
        {mode !== 'tonnage' && (
          <button type="button" className="tstudio-btn" onClick={() => setMode('tonnage')}>
            {mode === 'volume' ? 'Строки → Тоннаж' : '→ Тоннаж'}
          </button>
        )}
        {mode !== 'plates' && (
          <button type="button" className="tstudio-btn" onClick={() => setMode('plates')}>
            {mode === 'tonnage' ? 'Вес → Блины' : '→ Блины'}
          </button>
        )}
      </div>

      <PlatformExtrasSection onImported={() => setRowsEdited(true)} />

      <Worksheet
        label="Сравнение программ"
        desc="Две сохранённые программы A/B: оценка, дни, сеты, мышцы, оборудование"
      >
        {savedPrograms.length >= 2 && programA && programB ? (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                <PopupSelect label="Программа A" value={effectiveA} options={programOptions} onChange={pickCompareA} />
              </div>
              <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                <PopupSelect label="Программа B" value={effectiveB} options={programOptions} onChange={pickCompareB} />
              </div>
            </div>
            <ProgramCompare
              a={sideA}
              b={sideB}
              onSwap={() => {
                setCompareA(effectiveB);
                setCompareB(effectiveA);
              }}
            />
          </>
        ) : (
          <EmptyState
            title="Нужно минимум две программы"
            hint="Сохраните две программы в планировщике — здесь появится сравнение A/B."
          />
        )}
      </Worksheet>

      <ExplainSheet open={explainTopic !== null} topic={explainTopic || ''} onClose={() => setExplainTopic(null)} />
      <WeightPickerSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        exerciseName={pickerExerciseName || 'Упражнение'}
        currentKg={Number(pickerRow?.weight) || 0}
        stepKg={pickerStep}
        profileName={gymProfile?.name}
        onPick={(kg) => {
          if (!pickerRow) return;
          const nextWeight = roundToStep(kg, pickerStep);
          updateRows((prev) => prev.map((r) => (r.id === pickerRow.id ? { ...r, weight: nextWeight } : r)));
          setPickerOpen(false);
        }}
        onOpenGymProfile={() => {
          try {
            window.dispatchEvent(new CustomEvent('he-open-gym-profile'));
          } catch {
            /* игнорируем в средах без window */
          }
        }}
      />

      <p
        style={{
          fontSize: 12,
          color: 'var(--ts-dim, var(--text-dim, rgba(248, 250, 252, 0.68)))',
          marginTop: 12,
          lineHeight: 1.45,
          maxWidth: '64ch',
        }}
      >
        «Объём» — по мышцам (сеты vs MEV/MAV/MRV, частота). «Тоннаж» — вес×репы×сеты + INOL + зоны Прилепина. «Блины» —
        подбор блинов под гриф/вес, 1RM-% пресеты. Строки сохраняются автоматически и общие для всех 3 вкладок.
        Источники: Israetel MEV/MAV/MRV, Helms 2019, Schoenfeld 2017, Prilepin 1974 + Hristov INOL. Строк:{' '}
        {ruCount(hubRows.length, RU_ROWS)}. Deep-link: ?volmode=volume|tonnage|plates&amp;weight=КГ.
      </p>
    </div>
  );
};

export default VolumeHub;
