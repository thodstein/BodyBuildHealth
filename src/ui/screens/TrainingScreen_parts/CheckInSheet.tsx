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

export const CheckInSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  onApply: (rec: CheckInRecommendation & { input: CheckInInput }) => void;
  initial?: Partial<CheckInInput>;
}> = ({ open, onClose, onApply, initial }) => {
  const [input, setInput] = useState<CheckInInput>(() => mergeInput(initial));
  useEffect(() => {
    if (open) setInput(mergeInput(initial));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const rec = useMemo(() => buildCheckInRecommendation(input), [input]);
  const setField = (key: keyof CheckInInput, value: number) => {
    setInput((prev) => ({ ...prev, [key]: value }));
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
}> = ({ rec, onOpen, onApply, onDismiss }) => (
  <section aria-label="Чек-ин восстановления">
    <StageTitle
      title="Чек-ин восстановления"
      hint="Утренняя готовность: сон, DOMS, стресс, боль — и вердикт на тренировку."
    />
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

export default CheckInSheet;
