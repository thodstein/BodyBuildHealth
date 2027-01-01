/** CheckInSheet.tsx — утренний чек-ин восстановления (L-P1).
 *
 * Только существующие движки приложения:
 *  - readiness.engine.ts (calcReadiness) — сон/DOMS/стресс → sleep/fatigue;
 *  - autoregulation.engine.ts (calculatePRI, getPRIThreshold) — PRI;
 *  - pro/autoregulation-pro.engine.ts (autoRegulate, shouldTrainToday) —
 *    множитель объёма, сдвиг RIR, deload и вердикт «тренироваться сегодня».
 * Применение рекомендации — только по явному нажатию «Применить» (onApply).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { calcReadiness } from '../../../engines/readiness.engine';
import { calculatePRI, getPRIThreshold } from '../../../engines/autoregulation.engine';
import { autoRegulate, shouldTrainToday } from '../../../engines/pro/autoregulation-pro.engine';
import { localIsoDate } from '../../../core/local-date';
import {
  TEMP_CONSTRAINTS_MAX,
  TEMPORARY_CONSTRAINT_KINDS,
  addTemporaryConstraint,
  adjustRecommendationForConstraint,
  constraintKindLabel,
  daysRemaining,
  listTemporaryConstraints,
  removeTemporaryConstraint,
  subscribeTemporaryConstraints,
  temporaryConstraintForToday,
  type TemporaryConstraint,
  type TemporaryConstraintKind,
} from '../../../engines/studios/temporary-constraints.engine';
import {
  ActionRow,
  EmptyState,
  Field,
  InlineSheet,
  MetricRow,
  Note,
  StageTitle,
  StatusTag,
  Stepper,
} from './StudioKit';
import './TrainingStudio.css';

export interface CheckInInput {
  sleepHours: number;
  sleepQuality: number;
  stress: number;
  doms: number;
  pain: number;
  readiness: number;
}

export interface CheckInRecommendation {
  verdict: 'train' | 'reduce' | 'rest';
  verdictLabel: string;
  volumeMultiplier: number;
  rirShift: number;
  reason: string;
  readinessScore: number;
  pri: number;
  trainToday: boolean;
}

const DEFAULT_INPUT: CheckInInput = {
  sleepHours: 7,
  sleepQuality: 3,
  stress: 3,
  doms: 2,
  pain: 0,
  readiness: 70,
};

const VERDICT_TONE: Record<CheckInRecommendation['verdict'], 'ok' | 'warn' | 'danger'> = {
  train: 'ok',
  reduce: 'warn',
  rest: 'danger',
};

function clampNumber(v: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function formatMultiplier(v: number): string {
  return `×${(Number.isFinite(v) ? Math.round(v * 100) / 100 : 1).toFixed(2)}`;
}

/** Детерминированная рекомендация из чек-ина. Без побочных эффектов и случайности. */
export function buildCheckInRecommendation(input: CheckInInput): CheckInRecommendation {
  const sleepHours = clampNumber(input.sleepHours, 0, 14, 7);
  const sleepQuality5 = clampNumber(input.sleepQuality, 1, 5, 3);
  const stress = clampNumber(input.stress, 0, 10, 5);
  const doms = clampNumber(input.doms, 0, 10, 0);
  const pain = clampNumber(input.pain, 0, 10, 0);
  const readinessScore = Math.round(clampNumber(input.readiness, 0, 100, 50));
  const sleepQuality10 = Math.max(2, Math.min(10, Math.round(sleepQuality5 * 2)));

  // calcReadiness: сон/DOMS/стресс — реальные входы чек-ина. Пробуждения, HRV,
  // питание и нагрузка в чек-ине не спрашиваются → нейтральные значения (HRV 1.0 =
  // базовая норма движка; пробуждения 5 из 0–10 не дают бонус за непрерывность),
  // чтобы отсутствие данных не выглядело как «идеально».
  const base = calcReadiness({
    sleepHours,
    sleepQuality: sleepQuality10,
    nightAwakenings: 5,
    hrvRatio: 1,
    doms,
    stress,
    calRatio: 1,
    proteinRatio: 1,
    waterRatio: 1,
    fiberRatio: 1,
    trainingLoadRatio: 1,
    subjFatigue: doms,
    hrIncrease: 0,
  });

  const pri = calculatePRI(
    {
      recovery: readinessScore,
      nutrition: base.nutrition,
      support: base.support,
      fatigue: base.fatigue,
      sleep: base.sleep,
      stress,
    },
    doms,
    sleepQuality10,
    stress,
  );
  const priThreshold = getPRIThreshold(pri);

  // У autoRegulate нет отдельного маркера боли: боль 0–10 переводим в шкалу
  // усталости 0–100 (pain × 10), чтобы движок сам снизил объём/RIR. Жёсткое
  // правило «боль ≥7 или DOMS ≥8 → отдых» — эвристика приложения для
  // рекомендации «сегодня отдых», НЕ медицинский порог из источника; при острой
  // боли или травме пользователь направляется к врачу (см. restReasons).
  const fatigueForAutoReg = Math.max(0, Math.min(100, Math.max(base.fatigue, pain * 10)));
  const neutralAcwr = { ratio: 1, zone: 'optimal' as const };
  const autoReg = autoRegulate({
    readiness: readinessScore,
    acwr: neutralAcwr,
    fatigue: fatigueForAutoReg,
    hrvRatio: 1,
    sleepScore: base.sleep,
  });

  const stt = shouldTrainToday({
    readiness: readinessScore,
    acwr: neutralAcwr,
    fatigue: fatigueForAutoReg,
    hrvRatio: 1,
    sleepScore: base.sleep,
    combinedRirShift: autoReg.rirShift,
  });

  const hardStop = pain >= 7 || doms >= 8;
  const trainToday = !hardStop && !autoReg.deload && (stt.train || readinessScore >= 50);

  const volumeMultiplier = round2(Math.max(0.5, Math.min(1.05, autoReg.volumeMultiplier)));
  const rirShift = Math.max(0, Math.round(autoReg.rirShift));

  let verdict: CheckInRecommendation['verdict'];
  if (hardStop || !trainToday || autoReg.deload) verdict = 'rest';
  else if (autoReg.volumeMultiplier < 1 || rirShift > 0 || autoReg.topSetPctMultiplier < 1) verdict = 'reduce';
  else verdict = 'train';

  const verdictLabel = verdict === 'rest' ? 'Отдых' : verdict === 'reduce' ? 'Снизить нагрузку' : 'Тренироваться';

  const restReasons: string[] = [];
  if (pain >= 7) {
    restReasons.push(
      `Боль ${pain}/10 (порог 7) — тренировка сегодня не рекомендуется; при острой боли обратитесь к врачу`,
    );
  }
  if (doms >= 8) {
    restReasons.push(`DOMS ${doms}/10 (порог 8) — выраженная крепатура, нужен отдых и восстановление`);
  }
  if (autoReg.deload) {
    const deloadDecision = autoReg.decisions.find((d) => /deload/i.test(d));
    restReasons.push(deloadDecision ? `Авторегуляция: ${deloadDecision}` : 'Авторегуляция: deload');
  }
  if (!stt.train) restReasons.push(stt.reason);

  let reason: string;
  if (restReasons.length > 0) {
    reason = `${restReasons.join('; ')}. PRI ${pri} (${priThreshold.label}).`;
  } else {
    const changes = (autoReg.factors || [])
      .filter((f) => f.volumeMult !== 1 || f.topMult !== 1)
      .map((f) => `${f.label}: ${f.effect}`);
    const head = `Готовность ${readinessScore}/100, PRI ${pri} (${priThreshold.label}): ${stt.reason}`;
    reason = changes.length > 0 ? `${head}. ${changes.join('; ')}.` : `${head}.`;
  }

  return {
    verdict,
    verdictLabel,
    volumeMultiplier,
    rirShift,
    reason,
    readinessScore,
    pri,
    trainToday,
  };
}

function mergeInput(initial?: Partial<CheckInInput>): CheckInInput {
  return { ...DEFAULT_INPUT, ...(initial || {}) };
}

function fmtRuDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso || '—';
}

function useTemporaryConstraints(): {
  constraints: TemporaryConstraint[];
  active: TemporaryConstraint | null;
  setConstraints: React.Dispatch<React.SetStateAction<TemporaryConstraint[]>>;
} {
  const [constraints, setConstraints] = useState<TemporaryConstraint[]>(() => listTemporaryConstraints());
  useEffect(() => subscribeTemporaryConstraints(() => setConstraints(listTemporaryConstraints())), []);
  const todayIso = localIsoDate();
  const active = temporaryConstraintForToday(constraints, todayIso);
  return { constraints, active, setConstraints };
}

export const CheckInSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  onApply: (rec: CheckInRecommendation & { input: CheckInInput }) => void;
  initial?: Partial<CheckInInput>;
}> = ({ open, onClose, onApply, initial }) => {
  const [input, setInput] = useState<CheckInInput>(() => mergeInput(initial));
  const { constraints, active: activeConstraint, setConstraints } = useTemporaryConstraints();
  const [constraintKind, setConstraintKind] = useState<TemporaryConstraintKind>('vacation');
  const [constraintStart, setConstraintStart] = useState<string>(() => localIsoDate());
  const [constraintEnd, setConstraintEnd] = useState<string>(() => localIsoDate());
  const [constraintNote, setConstraintNote] = useState<string>('');
  const [constraintError, setConstraintError] = useState<string | null>(null);
  const formId = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const todayIso = localIsoDate();

  useEffect(() => {
    if (open) {
      setInput(mergeInput(initial));
      setConstraints(listTemporaryConstraints());
      setConstraintError(null);
      setConstraintKind('vacation');
      setConstraintStart(localIsoDate());
      setConstraintEnd(localIsoDate());
      setConstraintNote('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const rec = useMemo(() => buildCheckInRecommendation(input), [input]);
  const activeAdjustment = useMemo(
    () =>
      activeConstraint
        ? adjustRecommendationForConstraint({ volumePct: 100, intensityPct: 100 }, activeConstraint)
        : null,
    [activeConstraint],
  );
  const otherConstraints = constraints.filter((c) => c.id !== activeConstraint?.id);
  const setField = (key: keyof CheckInInput, value: number) => {
    setInput((prev) => ({ ...prev, [key]: value }));
  };
  const handleSaveConstraint = () => {
    const res = addTemporaryConstraint(
      { kind: constraintKind, startDate: constraintStart, endDate: constraintEnd, note: constraintNote },
      { today: todayIso },
    );
    if (!res.ok) {
      setConstraintError(res.error);
      return;
    }
    setConstraints(res.constraints);
    setConstraintError(null);
    setConstraintNote('');
  };
  const handleRemoveConstraint = (id: string) => {
    const res = removeTemporaryConstraint(id);
    if (!res.ok) {
      setConstraintError(res.error);
      return;
    }
    setConstraints(res.constraints);
    setConstraintError(null);
  };

  return (
    <InlineSheet open={open} onClose={onClose} title="Чек-ин восстановления" closeLabel="Закрыть">
      <p className="tstudio-small tstudio-muted">
        Утренние ощущения до тренировки. Рекомендация — эвристика приложения, не диагноз и не медицинская норма.
      </p>
      <div className="tstudio-grid-2">
        <Field label="Сон" hint="0–14 часов">
          <Stepper
            label="Сон"
            value={input.sleepHours}
            onChange={(v) => setField('sleepHours', v)}
            min={0}
            max={14}
            step={0.5}
            unit="ч"
          />
        </Field>
        <Field label="Качество сна" hint="1–5">
          <Stepper
            label="Качество сна"
            value={input.sleepQuality}
            onChange={(v) => setField('sleepQuality', v)}
            min={1}
            max={5}
            step={1}
          />
        </Field>
        <Field label="Стресс" hint="0–10">
          <Stepper
            label="Стресс"
            value={input.stress}
            onChange={(v) => setField('stress', v)}
            min={0}
            max={10}
            step={1}
          />
        </Field>
        <Field label="DOMS" hint="0–10, крепатура">
          <Stepper label="DOMS" value={input.doms} onChange={(v) => setField('doms', v)} min={0} max={10} step={1} />
        </Field>
        <Field label="Боль" hint="0–10">
          <Stepper label="Боль" value={input.pain} onChange={(v) => setField('pain', v)} min={0} max={10} step={1} />
        </Field>
        <Field label="Готовность" hint="0–100">
          <Stepper
            label="Готовность"
            value={input.readiness}
            onChange={(v) => setField('readiness', v)}
            min={0}
            max={100}
            step={5}
          />
        </Field>
      </div>

      <div className="tstudio-row" style={{ marginTop: 14 }}>
        <StatusTag tone={VERDICT_TONE[rec.verdict]}>{rec.verdictLabel}</StatusTag>
        <span className="tstudio-small tstudio-muted">
          PRI {rec.pri} ({getPRIThreshold(rec.pri).label})
        </span>
      </div>
      <MetricRow
        ariaLabel="Рекомендация чек-ина"
        items={[
          { label: 'Готовность', value: rec.readinessScore, unit: '/100' },
          { label: 'PRI', value: rec.pri },
          {
            label: 'Объём',
            value: formatMultiplier(rec.volumeMultiplier),
            tone: rec.volumeMultiplier < 1 ? 'warn' : 'neutral',
          },
          { label: 'RIR', value: `+${rec.rirShift}`, hint: 'сдвиг к отказу' },
        ]}
      />
      <Note tone={rec.verdict === 'rest' ? 'danger' : rec.verdict === 'reduce' ? 'warn' : 'neutral'}>{rec.reason}</Note>

      <section className="tstudio-review-section" aria-label="Временное ограничение" data-temp-constraint="1">
        <h3 className="tstudio-review-subtitle">Временное ограничение</h3>
        <p className="tstudio-small tstudio-muted">
          Отпуск, болезнь, поездка или разгрузка на даты — рекомендации на этот период корректируются. Это не диагноз и
          не медицинская рекомендация.
        </p>

        {activeConstraint && activeAdjustment ? (
          <div
            className="tstudio-note"
            data-tone="warn"
            data-temp-constraint-active="1"
            data-kind={activeConstraint.kind}
            data-temp-constraint-id={activeConstraint.id}
          >
            <div className="tstudio-row">
              <StatusTag tone="warn">{constraintKindLabel(activeConstraint.kind)}</StatusTag>
              <span className="tstudio-small">
                до {fmtRuDate(activeConstraint.endDate)} · Осталось {daysRemaining(activeConstraint, todayIso)} дн.
              </span>
            </div>
            {activeConstraint.note ? <p className="tstudio-small tstudio-muted">{activeConstraint.note}</p> : null}
            <p className="tstudio-small" data-temp-constraint-adjustment="1">
              Объём {activeAdjustment.volumePct}% · интенсивность {activeAdjustment.intensityPct}%
              {activeAdjustment.sessionsPerWeek !== undefined
                ? ` · сессий/нед: ${activeAdjustment.sessionsPerWeek}`
                : ''}
            </p>
            <p className="tstudio-small tstudio-muted">{activeAdjustment.note}</p>
            <ActionRow>
              <button
                type="button"
                className="tstudio-btn"
                data-temp-constraint-remove="1"
                onClick={() => handleRemoveConstraint(activeConstraint.id)}
              >
                Снять
              </button>
            </ActionRow>
          </div>
        ) : null}

        <div className="tstudio-field tstudio-review-section">
          <span className="tstudio-field-label" id={`${formId}-kind-label`}>
            Вид ограничения
          </span>
          <div className="tstudio-row" role="group" aria-labelledby={`${formId}-kind-label`}>
            {TEMPORARY_CONSTRAINT_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                className="tstudio-btn"
                data-kind={constraintKind === kind ? 'primary' : undefined}
                aria-pressed={constraintKind === kind}
                data-temp-constraint-kind={kind}
                onClick={() => {
                  setConstraintKind(kind);
                  setConstraintError(null);
                }}
              >
                {constraintKindLabel(kind)}
              </button>
            ))}
          </div>
        </div>

        <div className="tstudio-grid-2 tstudio-review-section">
          <Field label="Начало" hint="включительно, YYYY-MM-DD" htmlFor={`${formId}-start`}>
            <input
              id={`${formId}-start`}
              type="date"
              className="tstudio-input"
              value={constraintStart}
              aria-label="Дата начала ограничения"
              data-temp-constraint-field="start"
              onChange={(e) => {
                setConstraintStart(e.target.value);
                setConstraintError(null);
              }}
            />
          </Field>
          <Field label="Окончание" hint="включительно, YYYY-MM-DD" htmlFor={`${formId}-end`}>
            <input
              id={`${formId}-end`}
              type="date"
              className="tstudio-input"
              value={constraintEnd}
              aria-label="Дата окончания ограничения"
              data-temp-constraint-field="end"
              onChange={(e) => {
                setConstraintEnd(e.target.value);
                setConstraintError(null);
              }}
            />
          </Field>
        </div>

        <div className="tstudio-field tstudio-review-section">
          <label className="tstudio-field-label" htmlFor={`${formId}-note`}>
            Заметка
          </label>
          <input
            id={`${formId}-note`}
            type="text"
            className="tstudio-input"
            value={constraintNote}
            maxLength={200}
            placeholder="Например: доступно только оборудование отеля"
            aria-label="Заметка к ограничению"
            data-temp-constraint-field="note"
            onChange={(e) => {
              setConstraintNote(e.target.value);
              setConstraintError(null);
            }}
          />
          <div className="tstudio-field-hint">Необязательно, до 200 символов</div>
        </div>

        {constraintError ? (
          <p className="tstudio-note" data-tone="danger" role="alert" data-temp-constraint-error="1">
            {constraintError}
          </p>
        ) : null}

        <ActionRow>
          <button type="button" className="tstudio-btn" data-temp-constraint-save="1" onClick={handleSaveConstraint}>
            Сохранить ограничение
          </button>
        </ActionRow>

        {otherConstraints.length > 0 ? (
          <div className="tstudio-review-section" data-temp-constraint-list="1">
            <p className="tstudio-small tstudio-muted">
              Сохранённые ограничения: {constraints.length} из {TEMP_CONSTRAINTS_MAX}
            </p>
            {otherConstraints.map((c) => (
              <div className="tstudio-kv" key={c.id} data-temp-constraint-item={c.id}>
                <span className="tstudio-kv-k">
                  {constraintKindLabel(c.kind)} · {fmtRuDate(c.startDate)} – {fmtRuDate(c.endDate)}
                  {c.note ? ` · ${c.note}` : ''}
                </span>
                <button
                  type="button"
                  className="tstudio-btn"
                  data-kind="ghost"
                  aria-label={`Удалить ограничение ${constraintKindLabel(c.kind)} ${fmtRuDate(c.startDate)} – ${fmtRuDate(c.endDate)}`}
                  onClick={() => handleRemoveConstraint(c.id)}
                >
                  Удалить
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <ActionRow align="right">
        <button type="button" className="tstudio-btn" data-kind="ghost" onClick={onClose}>
          Отмена
        </button>
        <button type="button" className="tstudio-btn" data-kind="primary" onClick={() => onApply({ ...rec, input })}>
          Применить
        </button>
      </ActionRow>
    </InlineSheet>
  );
};

export const CheckInSummaryCard: React.FC<{
  rec: CheckInRecommendation | null;
  onOpen: () => void;
  onApply?: () => void;
  onDismiss?: () => void;
}> = ({ rec, onOpen, onApply, onDismiss }) => {
  const { active: activeConstraint } = useTemporaryConstraints();
  const todayIso = localIsoDate();
  return (
    <section aria-label="Чек-ин восстановления">
      <StageTitle
        title="Чек-ин восстановления"
        hint="Утренняя готовность: сон, DOMS, стресс, боль — и вердикт на тренировку."
      />
      {activeConstraint ? (
        <div className="tstudio-row" data-temp-constraint-summary="1" data-kind={activeConstraint.kind}>
          <StatusTag tone="warn">{constraintKindLabel(activeConstraint.kind)}</StatusTag>
          <span className="tstudio-small tstudio-muted">
            Временное ограничение до {fmtRuDate(activeConstraint.endDate)} · осталось{' '}
            {daysRemaining(activeConstraint, todayIso)} дн.
          </span>
        </div>
      ) : null}
      {!rec ? (
        <>
          <EmptyState
            title="Чек-ин ещё не пройден"
            hint="Пройдите утренний чек-ин — рекомендация появится до начала тренировки."
          />
          <ActionRow>
            <button type="button" className="tstudio-btn" data-kind="primary" onClick={onOpen}>
              Пройти чек-ин
            </button>
          </ActionRow>
        </>
      ) : (
        <>
          <div className="tstudio-row">
            <StatusTag tone={VERDICT_TONE[rec.verdict]}>{rec.verdictLabel}</StatusTag>
            <span className="tstudio-small tstudio-muted">
              Готовность {rec.readinessScore}/100 · PRI {rec.pri}
            </span>
          </div>
          <div className="tstudio-kv">
            <span className="tstudio-kv-k">Объём</span>
            <span className="tstudio-kv-v">{formatMultiplier(rec.volumeMultiplier)}</span>
          </div>
          <div className="tstudio-kv">
            <span className="tstudio-kv-k">Сдвиг RIR</span>
            <span className="tstudio-kv-v">+{rec.rirShift}</span>
          </div>
          <p className="tstudio-small">{rec.reason}</p>
          <ActionRow>
            <button type="button" className="tstudio-btn" onClick={onOpen}>
              Открыть чек-ин
            </button>
            {onApply ? (
              <button type="button" className="tstudio-btn" data-kind="primary" onClick={onApply}>
                Применить
              </button>
            ) : null}
            {onDismiss ? (
              <button type="button" className="tstudio-btn" data-kind="ghost" onClick={onDismiss}>
                Скрыть
              </button>
            ) : null}
          </ActionRow>
        </>
      )}
    </section>
  );
};

export default CheckInSheet;
