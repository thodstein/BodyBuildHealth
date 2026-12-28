import { useMemo, useState } from 'react';
import type { ArmBuilderInput } from '../../../engines/arm/arm-types';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import {
  ARM_MEASUREMENT_KEYS,
  ARM_MEASUREMENT_LABEL,
  ARM_MEASUREMENT_UNIT,
  measurementsToArmBench,
  normalizeArmMeasurements,
  type ArmMeasurements,
} from '../../../engines/arm/arm-measurements.engine';
import { loadArmMeasurements, patchArmMeasurements } from '../../../engines/arm/arm-measurements.store';
import { recalibrateArmWeights, type ArmWeightFactRow } from '../../../engines/arm/arm-weight-recalibration.engine';
import { calibrateArmMevV2 } from '../../../engines/arm/arm-mev-calibration-v2.engine';
import { suggestArmPlateauReplacement } from '../../../engines/arm/arm-plateau-replace.engine';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { armExerciseName } from '../../../engines/arm/arm-exercises-en';
import { loadHubDiarySessions } from '../../../engines/hub-diary.engine';
import { ArmExSwapSheet } from './arm-ex-swap-sheet';
import { ArmNotice } from './arm-ui-states';
import { armL, armLDeep, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';

function numOrUndef(v: string): number | undefined {
  if (v.trim() === '') return undefined;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

function exerciseTitle(id: string, locale: ArmLang): string {
  const ru = ARM_EXERCISES.find((e) => e.id === id)?.name || id;
  const en = armExerciseName(id, 'en') || ru;
  return armPick(locale, ru, en);
}

function measurementLabel(key: string): string {
  return armL((ARM_MEASUREMENT_LABEL as Record<string, string>)[key] || key);
}

function measurementUnitLabel(unit: string, locale: ArmLang): string {
  if (unit === 'с') return armPick(locale, 'с', 's');
  return armL(unit);
}

/** ARM-R15: единый ввод замеров (RT/Axle/Pinch/Hub/Block/Saxon/CoC/…) — один профиль для всех экранов. */
export function ArmMeasurementsCard(props: { onApplyBench?: (bench: Record<string, number>) => void }) {
  const locale = useArmLang();
  const [values, setValues] = useState<ArmMeasurements>(() => loadArmMeasurements());
  const [saved, setSaved] = useState<string | null>(null);
  const setKey = (k: (typeof ARM_MEASUREMENT_KEYS)[number], v: string) => {
    const n = numOrUndef(v);
    setValues((prev) => {
      const next = normalizeArmMeasurements(prev);
      if (n == null) delete next.values[k];
      else next.values[k] = n;
      return next;
    });
  };
  return (
    <div className="av2-card" data-arm="v2-measurements">
      <h3 className="av2-card-title">{armL('Единый профиль замеров')}</h3>
      <p className="av2-sub">
        {armL(
          'Один ввод RT/Axle/Pinch/Hub/Block/Saxon/CoC/Silver Bullet и др. — используется конструктором, библиотекой и диагностикой.',
        )}
      </p>
      <div className="av2-grid3">
        {ARM_MEASUREMENT_KEYS.map((k) => (
          <label key={k} className="av2-field">
            <span className="av2-label">{armL(ARM_MEASUREMENT_LABEL[k])}</span>
            <input
              className="av2-input"
              inputMode="decimal"
              value={values.values[k] ?? ''}
              onChange={(e) => setKey(k, e.target.value)}
              aria-label={`${armL(ARM_MEASUREMENT_LABEL[k])} (${measurementUnitLabel(ARM_MEASUREMENT_UNIT[k], locale)})`}
              placeholder={measurementUnitLabel(ARM_MEASUREMENT_UNIT[k], locale)}
            />
          </label>
        ))}
      </div>
      <div className="av2-row" style={{ marginTop: 8 }}>
        <button
          type="button"
          className="av2-btn av2-btn-primary"
          onClick={() => {
            const res = patchArmMeasurements(values);
            setSaved(res.updatedAt ? `Сохранено (${res.updatedAt.slice(0, 19)}).` : 'Сохранено.');
          }}
        >
          {armL('Сохранить замеры')}
        </button>
        <button
          type="button"
          className="av2-btn"
          onClick={() => {
            const bench = measurementsToArmBench(values);
            props.onApplyBench?.(bench);
            setSaved('Бенчмарки переданы в конструктор.');
          }}
        >
          {armL('Применить как бенчмарки')}
        </button>
        {saved ? <span className="av2-sub">{armL(saved)}</span> : null}
      </div>
    </div>
  );
}

/** ARM-R16: шаг «Реальные веса» — факт → e1RM → workMaxByExercise (предложение с источником). */
export function ArmRecalibrateCard(props: {
  baseWorkMaxByExercise?: Record<string, number>;
  onApply?: (workMaxByExercise: Record<string, number>, rationale: string[]) => void;
  onApplyBench?: (bench: Record<string, number>) => void;
}) {
  const locale = useArmLang();
  const [exerciseId, setExerciseId] = useState(ARM_EXERCISES[0]?.id || 'wrist_curl_belt');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('8');
  const [hold, setHold] = useState('');
  const [result, setResult] = useState<ReturnType<typeof recalibrateArmWeights> | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const run = () => {
    const facts: ArmWeightFactRow[] = [
      {
        exerciseId,
        weightKg: numOrUndef(weight),
        reps: numOrUndef(reps),
        holdSec: numOrUndef(hold),
      },
    ];
    const res = recalibrateArmWeights({
      workMaxByExercise: props.baseWorkMaxByExercise || {},
      facts,
      merge: 'replace',
    });
    setResult(res);
  };

  const pullFromDiary = () => {
    try {
      const sessions = loadHubDiarySessions() as any[];
      const nameToId = new Map<string, string>();
      for (const ex of ARM_EXERCISES) nameToId.set(ex.name.toLowerCase().trim(), ex.id);
      const facts: ArmWeightFactRow[] = [];
      for (const sess of sessions || []) {
        for (const ex of sess?.exercises || []) {
          const exName = String(ex?.name || '')
            .toLowerCase()
            .trim();
          const matchedId = ex?.exerciseId || nameToId.get(exName);
          if (!matchedId) continue;
          let bestW = 0;
          let bestR = 0;
          for (const s of ex?.sets || []) {
            const w = Number(s?.weightKg ?? s?.weight ?? 0);
            const r = Number(s?.reps ?? 0);
            if (w > 0 && r > 0 && w >= bestW) {
              bestW = w;
              bestR = r;
            }
          }
          if (bestW > 0 && bestR > 0) facts.push({ exerciseId: String(matchedId), weightKg: bestW, reps: bestR });
        }
      }
      if (!facts.length) {
        setInfo('В дневнике пока не найдено выполненных ARM-упражнений.');
        return;
      }
      const res = recalibrateArmWeights({
        workMaxByExercise: props.baseWorkMaxByExercise || {},
        facts,
        merge: 'replace',
      });
      setResult(res);
      setInfo(`Подтянуто из дневника: ${facts.length} совпадений.`);
    } catch {
      setInfo('Не удалось прочитать дневник.');
    }
  };

  const pullFromMeasurements = () => {
    try {
      const m = loadArmMeasurements();
      const bench = measurementsToArmBench(m);
      if (!Object.keys(bench).length) {
        setInfo('В едином профиле замеров пока нет данных.');
        return;
      }
      props.onApplyBench?.(bench);
      setInfo(
        `Подтянуты замеры: ${Object.keys(bench)
          .map((k) => measurementLabel(k))
          .join(', ')}.`,
      );
    } catch {
      setInfo('Не удалось прочитать профиль замеров.');
    }
  };

  return (
    <div className="av2-card" data-arm="v2-recalibrate">
      <h3 className="av2-card-title">{armL('Реальные веса → перекалибровка')}</h3>
      <p className="av2-sub">
        {armL(
          'Оценка e1RM по факту (Epley ≤10 повторов / hold) или подтяните реальные данные из дневника и замеров. Применяется только по вашему нажатию.',
        )}
      </p>
      <div className="av2-row" style={{ marginBottom: 8 }}>
        <button type="button" className="av2-btn" onClick={pullFromDiary}>
          {armL('Подтянуть из дневника')}
        </button>
        <button type="button" className="av2-btn" onClick={pullFromMeasurements}>
          {armL('Подтянуть из замеров')}
        </button>
      </div>
      <div className="av2-grid3">
        <div className="av2-field">
          <span className="av2-label">{armL('Упражнение')}</span>
          <button
            type="button"
            className="av2-btn"
            style={{ width: '100%', justifyContent: 'space-between', textAlign: 'left' }}
            aria-label={armL('Упражнение для перекалибровки')}
            onClick={() => setPickerOpen(true)}
          >
            <span>{exerciseTitle(exerciseId, locale)}</span>
            <span aria-hidden="true">▾</span>
          </button>
        </div>
        <label className="av2-field">
          <span className="av2-label">{armL('Вес, кг')}</span>
          <input className="av2-input" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
        </label>
        <label className="av2-field">
          <span className="av2-label">{armL('Повторы (или холд, сек)')}</span>
          <div className="av2-row">
            <input
              className="av2-input"
              inputMode="numeric"
              value={reps}
              onChange={(e) => setReps(e.target.value)}
              aria-label={armL('Повторы')}
              style={{ flex: 1 }}
            />
            <input
              className="av2-input"
              inputMode="numeric"
              value={hold}
              onChange={(e) => setHold(e.target.value)}
              aria-label={armL('Холд, сек')}
              placeholder={armL('сек')}
              style={{ flex: 1 }}
            />
          </div>
        </label>
      </div>
      <div className="av2-row" style={{ marginTop: 8 }}>
        <button type="button" className="av2-btn" onClick={run}>
          {armL('Рассчитать перекалибровку')}
        </button>
        {result?.applied.length && props.onApply ? (
          <button
            type="button"
            className="av2-btn av2-btn-primary"
            onClick={() => props.onApply?.(result.workMaxByExercise, result.rationale)}
          >
            {armL('Применить к рабочим весам')}
          </button>
        ) : null}
      </div>
      {info ? <ArmNotice tone="info">{armL(info)}</ArmNotice> : null}
      {result ? (
        <ArmNotice tone={result.applied.length ? 'ok' : 'info'}>
          {armLDeep(result.rationale).join(' ')}
          {result.applied
            .map((a) => {
              const nm = exerciseTitle(a.exerciseId, locale);
              return ` ${nm}: ${a.previous ?? '—'} → ${a.next} ${armL('кг')} (${armL(a.note)}).`;
            })
            .join('')}
        </ArmNotice>
      ) : null}
      <ArmExSwapSheet
        open={pickerOpen}
        title={armL('Выберите упражнение для калибровки')}
        currentExerciseId={exerciseId}
        onSelect={(ex) => setExerciseId(ex.id)}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
}

/** ARM-R16: 3-сигнальная MEV-калибровка (pump/soreness/performance). */
export function ArmMevV2Card(props: {
  level?: string;
  onApply?: (result: ReturnType<typeof calibrateArmMevV2>) => void;
  onToast?: (msg: string) => void;
}) {
  useArmLang();
  const [muscle, setMuscle] = useState('wrist_flexors');
  const [pump, setPump] = useState('3');
  const [soreness, setSoreness] = useState('2');
  const [perf, setPerf] = useState('3');
  const [appliedMsg, setAppliedMsg] = useState<string | null>(null);
  const result = useMemo(
    () =>
      calibrateArmMevV2({
        level: props.level || 'intermediate',
        signals: [
          {
            muscle,
            pump: numOrUndef(pump),
            soreness: numOrUndef(soreness),
            performance: numOrUndef(perf),
          },
        ],
      }),
    [muscle, pump, soreness, perf, props.level],
  );
  return (
    <div className="av2-card" data-arm="v2-mev-v2">
      <h3 className="av2-card-title">{armL('MEV-калибровка v2 (3 сигнала)')}</h3>
      <p className="av2-sub">
        {armL('Эвристика/практика: насос, болезненность, работоспособность 0–5. Не медицинская шкала.')}
      </p>
      <div className="av2-grid2">
        <label className="av2-field">
          <span className="av2-label">{armL('Мышца')}</span>
          <div className="av2-row">
            {ARM_MUSCLES.map((m) => (
              <button
                key={m}
                type="button"
                className="av2-chip"
                aria-pressed={muscle === m}
                onClick={() => setMuscle(m)}
              >
                {armL(ARM_MUSCLE_RU[m] || m)}
              </button>
            ))}
          </div>
        </label>
        <div className="av2-grid3">
          <label className="av2-field">
            <span className="av2-label">{armL('Насос 0–5')}</span>
            <input className="av2-input" inputMode="numeric" value={pump} onChange={(e) => setPump(e.target.value)} />
          </label>
          <label className="av2-field">
            <span className="av2-label">{armL('Болезненность 0–5')}</span>
            <input
              className="av2-input"
              inputMode="numeric"
              value={soreness}
              onChange={(e) => setSoreness(e.target.value)}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{armL('Работоспособность 0–5')}</span>
            <input className="av2-input" inputMode="numeric" value={perf} onChange={(e) => setPerf(e.target.value)} />
          </label>
        </div>
      </div>
      <p className="av2-sub">{armLDeep(result.summary).join(' · ')}</p>
      {props.onApply ? (
        <button
          type="button"
          className="av2-btn av2-btn-primary"
          onClick={() => {
            props.onApply?.(result);
            const msg = armL(`MEV-калибровка применена (${armL(ARM_MUSCLE_RU[muscle] || muscle)}).`);
            setAppliedMsg(msg);
            props.onToast?.(msg);
          }}
        >
          {armL('Применить MEV-калибровку')}
        </button>
      ) : null}
      {appliedMsg ? <ArmNotice tone="ok">{appliedMsg}</ArmNotice> : null}
    </div>
  );
}

/** ARM-R16: подбор замены при плато. */
export function ArmPlateauCard(props: { onApplySwap?: (fromId: string, toId: string, toName: string) => void }) {
  const locale = useArmLang();
  const [exerciseId, setExerciseId] = useState(ARM_EXERCISES[0]?.id || 'wrist_curl_belt');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [stalled, setStalled] = useState('3');
  const res = useMemo(
    () => suggestArmPlateauReplacement({ exerciseId, stalledWeeks: Number(stalled) || 0 }),
    [exerciseId, stalled],
  );
  const targetEx = useMemo(
    () => (res.replaceWith ? ARM_EXERCISES.find((e) => e.id === res.replaceWith!.id) : undefined),
    [res.replaceWith],
  );
  return (
    <div className="av2-card" data-arm="v2-plateau">
      <h3 className="av2-card-title">{armL('Застой/плато → замена')}</h3>
      <div className="av2-grid2">
        <div className="av2-field">
          <span className="av2-label">{armL('Упражнение')}</span>
          <button
            type="button"
            className="av2-btn"
            style={{ width: '100%', justifyContent: 'space-between', textAlign: 'left' }}
            onClick={() => setPickerOpen(true)}
          >
            <span>{exerciseTitle(exerciseId, locale)}</span>
            <span aria-hidden="true">▾</span>
          </button>
        </div>
        <label className="av2-field">
          <span className="av2-label">{armL('Недель застоя')}</span>
          <input
            className="av2-input"
            inputMode="numeric"
            value={stalled}
            onChange={(e) => setStalled(e.target.value)}
          />
        </label>
      </div>
      <ArmNotice tone={res.replaceWith ? 'ok' : 'info'}>{armL(res.reason)}</ArmNotice>
      {res.replaceWith && targetEx && props.onApplySwap ? (
        <div className="av2-row" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="av2-btn av2-btn-primary"
            onClick={() => props.onApplySwap?.(exerciseId, targetEx.id, targetEx.name)}
          >
            {armL('Применить замену:')} {exerciseTitle(targetEx.id, locale)}
          </button>
        </div>
      ) : null}
      <ArmExSwapSheet
        open={pickerOpen}
        title={armL('Выберите упражнение в плато')}
        currentExerciseId={exerciseId}
        onSelect={(ex) => setExerciseId(ex.id)}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
}
