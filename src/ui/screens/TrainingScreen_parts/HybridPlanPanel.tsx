/**
 * HybridPlanPanel.tsx — powerbuilder (сила + масса): ПЛ-цикл (faithful) +
 * ББ-аксессуары. ПЛ-цикл immutable; аксессуары генерируются движком.
 *
 * U1: подключён к data flow — принимает program/hybrid как prop и при изменении
 * обновляет обратно через onChange. Раньше компонент использовал свой локальный state
 * и данные терялись при сохранении.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { LMS_CYCLES, getCycleById } from '../../../data/lms-cycles/lms-cycle-index';
import type { SRCycleTemplate } from '../../../data/lms-cycles/lms-types';
import { expandCycleWeeks } from '../../../engines/lms/lms-to-pl';
import { buildHybridPlan, type HybridPlan, type HybridDay } from '../../../engines/bb/hybrid-plan.engine';
import type { LMSPlanExercise, LMSPlanWeek, LMSWorkSet } from '../../../engines/lms/lms-builder.engine';
import type { UserProgram, HybridProgramBody, Phase } from '../../../engines/user-program/user-program.types';
import { GROUP_RU } from './program-types';
import { CARD, ACCENT, IN, SMALL, DIM, DIM_STRONG, BTN } from './training-ui';
import { EditorPopupSelect } from './EditorPopup';

const LIFT_LABEL: Record<string, string> = {
  squat: '🦵 Присед',
  bench: '💪 Жим',
  deadlift: '🏋 Тяга',
  other: '⚙ Другое',
};
const LIFT_COLOR: Record<string, string> = {
  squat: '#f59e0b',
  bench: '#00e68a',
  deadlift: '#a78bfa',
  other: '#60a5fa',
};

const HYBRID_MAX_WEEKS = 16;
const clampHybridWeeks = (value: number): number => {
  if (!Number.isFinite(value)) return 8;
  return Math.max(1, Math.min(HYBRID_MAX_WEEKS, Math.round(value)));
};

/**
 * Available-канон волны 17: meta.weeks цикла доверяем только в пределах реально
 * развёрнутой раскладки (`expandCycleWeeks`). `declaredRaw` — объявленная длина
 * (программа / цикл); fallback без weeksOverride ограничен available.
 */
function hybridFallbackWeeks(cycle: SRCycleTemplate | undefined, declaredRaw: number): number {
  const available = cycle ? expandCycleWeeks(cycle).length : 0;
  const declared = Math.max(1, Number.isFinite(declaredRaw) && declaredRaw > 0 ? declaredRaw : 4);
  return available > 0 ? Math.min(declared, available) : declared;
}

/** Длина цикла для UI (sourceWeeks / выбор цикла): сам цикл (meta.weeks → available). */
function cycleOwnWeeks(cycle: SRCycleTemplate | undefined, programMetaWeeks: number): number {
  return hybridFallbackWeeks(cycle, cycle?.meta.weeks || programMetaWeeks || 4);
}

/**
 * Дефолт недель панели: явный `weeksOverride` — приоритетнее всего (внешняя
 * правка meta.weeks его не перебивает); без override — fallback от meta.weeks
 * программы, ограниченный available-раскладкой выбранного цикла.
 */
function defaultHybridWeeks(
  programMetaWeeks: number,
  cycle: SRCycleTemplate | undefined,
  override: number | undefined,
): number {
  if (typeof override === 'number' && Number.isFinite(override)) return clampHybridWeeks(override);
  const fallback = hybridFallbackWeeks(cycle, programMetaWeeks || cycle?.meta.weeks || 4);
  return clampHybridWeeks(fallback);
}

function fmtHeavy(ex: LMSPlanExercise): string {
  const sets = ex.workSets.reduce((s: number, w: LMSWorkSet) => s + w.sets, 0);
  const top = ex.workSets[ex.workSets.length - 1];
  return `${sets}×${top?.reps ?? '?'} @${Math.round(top?.weight ?? 0)}кг (${Math.round((top?.pct ?? 0) * 100)}%) RIR${ex.rir}`;
}

/** Фаза BB-недели из недели LMS-цикла (без применения делод-протокола −30%/RIR+2). */
function phaseFromHeavyWeek(heavyWeek?: LMSPlanWeek): { phase: Phase; deload: boolean } {
  if (!heavyWeek) return { phase: 'accumulation', deload: false };
  if (heavyWeek.deload === true || heavyWeek.sourcePhase === 'deload') {
    return { phase: 'deload', deload: true };
  }
  if (heavyWeek.taperWeek || heavyWeek.sourcePhase === 'peak' || heavyWeek.meetWeek) {
    return { phase: 'peaking', deload: false };
  }
  if (heavyWeek.sourcePhase === 'build') return { phase: 'intensification', deload: false };
  return { phase: 'accumulation', deload: false };
}

export const HybridPlanPanel: React.FC<{
  program: UserProgram;
  onChange: (hybrid: HybridProgramBody) => void;
  onSave: (note?: string, override?: UserProgram) => boolean | void;
}> = ({ program, onChange, onSave }) => {
  // PL cycles = powerlifting direction OR strength period.
  const plCycles = useMemo(
    () => LMS_CYCLES.filter((c) => c.meta.direction === 'powerlifting' || c.meta.period === 'strength'),
    [],
  );
  const resolveCycle = (id: string): SRCycleTemplate | undefined => {
    if (!id) return plCycles[0];
    return getCycleById(id) ?? plCycles.find((c) => c.meta.id === id);
  };
  const initial = program.hybrid;
  const initialCycleId = initial?.plRef?.sourceCycleId || plCycles[0]?.meta.id || '';
  const initialWeeks = defaultHybridWeeks(program.meta.weeks, resolveCycle(initialCycleId), initial?.weeksOverride);
  const [cycleId, setCycleId] = useState<string>(initialCycleId);
  const [squat, setSquat] = useState(initial?.workMax?.squat ?? 120);
  const [bench, setBench] = useState(initial?.workMax?.bench ?? 100);
  const [dead, setDead] = useState(initial?.workMax?.deadlift ?? 140);
  const [weeks, setWeeks] = useState<number>(initialWeeks);
  const [weeksDraft, setWeeksDraft] = useState<string>(String(initialWeeks));
  const [level, setLevel] = useState(program.meta.level || initial?.level || 'intermediate');
  const [built, setBuilt] = useState<HybridPlan | null>(null);
  const [sourceConsent, setSourceConsent] = useState(false);
  const [buildError, setBuildError] = useState('');
  const [applyError, setApplyError] = useState('');
  const [notes, setNotes] = useState(initial?.notes || '');
  const sourceCycle = useMemo(
    () => (cycleId ? (getCycleById(cycleId) ?? plCycles.find((c) => c.meta.id === cycleId)) : plCycles[0]),
    [plCycles, cycleId],
  );
  // Показываем реальную длину цикла (available-канон), а не раздутый meta.weeks.
  const sourceWeeks = sourceCycle ? cycleOwnWeeks(sourceCycle, program.meta.weeks) : weeks;
  const sourceLengthChanged = sourceCycle ? weeks !== sourceWeeks : false;

  // Синхронизация с props: не только смена id, но и внешние правки hybrid/meta
  // (Параметры, undo, макрос) — иначе apply вернул бы устаревшие значения.
  useEffect(() => {
    const next = program.hybrid;
    if (!next) return;
    const nextCycleId = next.plRef?.sourceCycleId || plCycles[0]?.meta.id || '';
    setCycleId(nextCycleId);
    setSquat(next.workMax?.squat ?? 120);
    setBench(next.workMax?.bench ?? 100);
    setDead(next.workMax?.deadlift ?? 140);
    // Явный weeksOverride — приоритетнее внешнего meta.weeks; без override
    // внешняя правка meta.weeks меняет fallback (в пределах available-раскладки).
    const syncedWeeks = defaultHybridWeeks(program.meta.weeks, resolveCycle(nextCycleId), next.weeksOverride);
    setWeeks(syncedWeeks);
    setWeeksDraft(String(syncedWeeks));
    setLevel(program.meta.level || next.level || 'intermediate');
    setNotes(next.notes || '');
    setSourceConsent(false);
    setBuilt(null);
    setBuildError('');
    setApplyError('');
  }, [program.meta.id, program.hybrid, program.meta.weeks, program.meta.level, plCycles]);

  const build = () => {
    try {
      const derivedWm: Record<string, number> = {
        quads: Math.round(squat * 0.78),
        hamstrings: Math.round(squat * 0.6),
        glutes: Math.round(squat * 0.75),
        chest: Math.round(bench * 0.85),
        back: Math.round(dead * 0.65),
        shoulders: Math.round(bench * 0.55),
        biceps: Math.round(bench * 0.35),
        triceps: Math.round(bench * 0.42),
        calves: Math.round(squat * 0.65),
        forearms: Math.round(dead * 0.25),
        abs: 40,
      };
      const next = buildHybridPlan({
        cycleId,
        pmMap: { squat, bench, dead },
        weeks,
        sourceChangeConsent: sourceConsent,
        level,
        equipment: ['barbell', 'dumbbell', 'cable', 'machine'],
        workMax: derivedWm,
      });
      if (!next) {
        setBuilt(null);
        setBuildError('Не удалось собрать план: цикл не найден или параметры некорректны');
        return;
      }
      setBuilt(next);
      setBuildError('');
    } catch (err) {
      setBuilt(null);
      setBuildError(err instanceof Error ? err.message : 'Не удалось собрать hybrid-план');
    }
  };

  // Применить собранный план к program.hybrid
  const apply = () => {
    if (!built) return;
    // sessionIndices — фактические дни ПЛ-цикла (не пустой массив: иначе шапка «0 ПЛ»).
    const heavyDayIndices = (built.heavyWeeks[0]?.days ?? []).map((_, i) => i);
    const dayIndices = (built.daysByWeek[0] ?? []).map((d) => d.dayIdx);
    const sessionIndices = heavyDayIndices.length ? heavyDayIndices : dayIndices.length ? dayIndices : [0];
    const parsedDraft = parseInt(weeksDraft, 10);
    const safeWeeks = clampHybridWeeks(Number.isFinite(parsedDraft) ? parsedDraft : weeks);
    setWeeks(safeWeeks);
    setWeeksDraft(String(safeWeeks));
    const actualWeeks = built.daysByWeek.length || safeWeeks;
    const newHybrid: HybridProgramBody = {
      direction: 'hybrid',
      plRef: { sourceCycleId: built.cycle.meta.id, sessionIndices },
      bbWeeks: built.daysByWeek.map((days, wi) => ({
        week: wi + 1,
        ...phaseFromHeavyWeek(built.heavyWeeks[wi]),
        sessions: days.map((d, di) => ({
          id: 'ses_h_' + wi + '_' + di,
          name: `${LIFT_LABEL[d.mainLift] || 'День'} ${di + 1}`,
          focus: d.mainLift,
          blocks: [
            ...d.heavy.exercises.map((e, ei) => ({
              id: 'blk_h_' + wi + '_' + di + '_h' + ei,
              type: 'compound' as const,
              exerciseName: e.name,
              muscle: (d.mainLift === 'squat' ? 'quads' : d.mainLift === 'bench' ? 'chest' : 'back') as any,
              role: 'primary' as const,
              sets:
                e.workSets.length > 0
                  ? e.workSets.flatMap((ws) =>
                      Array.from({ length: Math.max(1, Number(ws.sets) || 1) }, () => ({
                        reps: ws.reps || 5,
                        rir: e.rir,
                        weight: ws.weight || 0,
                        restSec: 180,
                      })),
                    )
                  : [{ reps: 5, rir: e.rir, weight: 0, restSec: 180 }],
            })),
            ...d.accessories.map((a, ai) => ({
              id: 'blk_h_' + wi + '_' + di + '_a' + ai,
              type: 'accessory' as const,
              exerciseName: a.name,
              muscle: a.muscle as any,
              role: 'accessory' as const,
              sets:
                Array.isArray(a.workSets) && a.workSets.length > 0
                  ? a.workSets.map((ws) => ({
                      reps: ws.reps || 10,
                      rir: ws.rir ?? a.rir,
                      weight: ws.weight || 0,
                      restSec: ws.restSeconds ?? 90,
                    }))
                  : Array.from({ length: Math.max(1, a.sets || 3) }, () => ({
                      reps: 10,
                      rir: a.rir,
                      weight: 0,
                      restSec: 90,
                    })),
            })),
          ],
        })),
      })),
      workMax: { squat, bench, deadlift: dead },
      level,
      weeksOverride: actualWeeks,
      notes,
      plInBbWeeks: true,
    };
    const updatedProgram: UserProgram = {
      ...program,
      meta: { ...program.meta, level, weeks: actualWeeks },
      hybrid: newHybrid,
    };
    // Сначала сохраняем override: при отказе не трогаем состояние редактора и
    // undo-историю (иначе onChange записывал бы фантомный шаг отмены).
    const saved = onSave('Hybrid powerbuilder-план', updatedProgram);
    if (saved === false) {
      setApplyError('Не удалось сохранить план: проверьте ошибки валидации или свободное место в хранилище.');
      return;
    }
    onChange(newHybrid);
    setApplyError('');
  };

  return (
    <div className="train-hybrid" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: '#3b82f6' }}>⚡ Powerbuilder (сила + масса)</div>
      <div style={{ fontSize: 11, color: DIM }}>
        Проф. ПЛ-цикл (тяжёлые присед/жим/тяга, immutable) + ББ-аксессуары на мышцы-антагонисты после каждого тяжёлого
        дня.
      </div>

      <div
        className="manual-hybrid-form"
        style={{ ...CARD, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}
      >
        <label style={{ ...SMALL, display: 'flex', flexDirection: 'column', gap: 4 }}>
          ПЛ-цикл (источник силы)
          <EditorPopupSelect
            value={cycleId}
            options={plCycles.map((c) => ({
              id: c.meta.id,
              label: `${c.meta.title} · ${c.meta.sessionsPerWeek}д/нед · ${cycleOwnWeeks(c, program.meta.weeks)}нед · ${c.meta.level}`,
            }))}
            onChange={(v) => {
              setCycleId(v);
              setSourceConsent(false);
              setBuilt(null);
              setBuildError('');
              const c = resolveCycle(v);
              if (c) {
                const nextWeeks = clampHybridWeeks(cycleOwnWeeks(c, program.meta.weeks));
                setWeeks(nextWeeks);
                setWeeksDraft(String(nextWeeks));
              }
            }}
            ariaLabel="ПЛ-цикл (источник силы)"
            title="ПЛ-цикл (источник силы)"
          />
        </label>
        <div style={{ display: 'flex', gap: 6 }}>
          {(
            [
              ['Присед', squat, setSquat],
              ['Жим', bench, setBench],
              ['Тяга', dead, setDead],
            ] as const
          ).map(([lbl, v, set]) => (
            <label key={lbl} style={{ ...SMALL, flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
              {lbl} PM (кг)
              <input
                type="number"
                style={IN}
                value={v}
                onChange={(e) => {
                  set(parseFloat(e.target.value) || 0);
                  setBuilt(null);
                }}
              />
            </label>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <label style={{ ...SMALL, flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
            Недель
            <input
              type="number"
              style={IN}
              value={weeksDraft}
              min={1}
              max={HYBRID_MAX_WEEKS}
              onChange={(e) => {
                setWeeksDraft(e.target.value);
                setWeeks(clampHybridWeeks(parseInt(e.target.value, 10)));
                setSourceConsent(false);
                setBuilt(null);
                setBuildError('');
              }}
              onBlur={() => {
                const clamped = clampHybridWeeks(parseInt(weeksDraft, 10));
                setWeeks(clamped);
                setWeeksDraft(String(clamped));
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
            />
          </label>
          <label style={{ ...SMALL, flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
            Уровень
            <EditorPopupSelect
              value={level}
              options={[
                { id: 'beginner', label: 'Новичок' },
                { id: 'intermediate', label: 'Средний' },
                { id: 'advanced', label: 'Опытный' },
                { id: 'enhanced', label: 'Enhanced' },
              ]}
              onChange={(v) => {
                setLevel(v);
                setBuilt(null);
              }}
              ariaLabel="Уровень подготовки"
              title="Уровень подготовки"
            />
          </label>
        </div>
        {sourceLengthChanged && (
          <div
            role="status"
            style={{ ...SMALL, padding: 8, border: '1px solid rgba(245,158,11,0.45)', borderRadius: 8, color: '#fff' }}
          >
            Длина исходного цикла изменится: {sourceWeeks} → {weeks} нед. Оригинал останется неизменным.
            {sourceConsent ? (
              ' ✅ Согласие получено.'
            ) : (
              <button
                type="button"
                style={{ ...BTN, marginTop: 6, width: '100%' }}
                onClick={() => setSourceConsent(true)}
              >
                Разрешить изменение длины
              </button>
            )}
          </div>
        )}
        {buildError && (
          <div
            role="alert"
            style={{ ...SMALL, color: '#fff', border: '1px solid rgba(239,68,68,0.5)', borderRadius: 8, padding: 8 }}
          >
            {buildError}
          </div>
        )}
        {applyError && (
          <div
            role="alert"
            data-testid="hybrid-apply-error"
            style={{ ...SMALL, color: '#fff', border: '1px solid rgba(239,68,68,0.5)', borderRadius: 8, padding: 8 }}
          >
            {applyError}
          </div>
        )}
        <div style={{ display: 'flex', gap: 6 }}>
          <button style={{ ...BTN, flex: 1 }} onClick={build}>
            🔧 Собрать powerbuilder-план
          </button>
          {built && (
            <button style={{ ...BTN, flex: 1, background: '#3b82f6' }} onClick={apply}>
              💾 Применить к программе
            </button>
          )}
        </div>
        <label style={{ ...SMALL, display: 'flex', flexDirection: 'column', gap: 2 }}>
          Заметки
          <textarea
            style={{ ...IN, minHeight: 50, resize: 'vertical' }}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Акценты, адаптации под восстановление"
          />
        </label>
      </div>

      {built && (
        <div
          className="manual-hybrid-result"
          style={{
            ...CARD,
            padding: 10,
            background: 'rgba(59,130,246,0.05)',
            border: '1px solid rgba(59,130,246,0.2)',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: '#3b82f6', marginBottom: 4 }}>
            📋 {built.cycle.meta.title}
          </div>
          <div style={{ fontSize: 11, color: DIM, marginBottom: 8, lineHeight: 1.4 }}>{built.rationale}</div>
          {built.daysByWeek.map((days, wi) => (
            <div key={wi} style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: DIM_STRONG, marginBottom: 4 }}>
                Неделя {built.heavyWeeks[wi].week}
              </div>
              {days.map((d: HybridDay, di) => (
                <div
                  key={di}
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.02)',
                    marginBottom: 6,
                    borderLeft: `3px solid ${LIFT_COLOR[d.mainLift]}`,
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: LIFT_COLOR[d.mainLift], marginBottom: 4 }}>
                    {LIFT_LABEL[d.mainLift]} — день {d.dayIdx + 1}
                  </div>
                  <div style={{ fontSize: 11, color: '#fff', marginBottom: 2 }}>🏋 Сила (цикл):</div>
                  {d.heavy.exercises.map((ex, ei) => (
                    <div key={ei} style={{ fontSize: 11, color: DIM_STRONG, padding: '2px 0 2px 8px' }}>
                      <b>{ex.name}</b> — {fmtHeavy(ex)}
                    </div>
                  ))}
                  {d.accessories.length > 0 && (
                    <>
                      <div style={{ fontSize: 11, color: ACCENT, marginTop: 4, marginBottom: 2 }}>
                        💪 Масса (аксессуары):
                      </div>
                      {d.accessories.map((a, ai) => (
                        <div key={ai} style={{ fontSize: 11, color: '#fff', padding: '2px 0 2px 8px' }}>
                          <b>{a.name}</b> — {a.sets}×{a.workSets[0]?.reps} @{a.workSets[0]?.weight}кг RIR{a.rir}{' '}
                          <span style={{ opacity: 0.6 }}>({GROUP_RU[a.muscle] || a.muscle})</span>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
