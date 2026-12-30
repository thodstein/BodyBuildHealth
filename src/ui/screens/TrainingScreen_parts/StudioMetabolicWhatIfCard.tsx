/** StudioMetabolicWhatIfCard.tsx — R-08: карточка «Что если (what-if)» в «Метаболике».
 *
 * Пересчитывает ТЕ ЖЕ формулы движка (`metabolic-hub.engine.ts`) с изменёнными
 * входами и показывает Δ к текущим значениям. Только представление: вся
 * математика — в `metabolic-what-if.engine.ts`. Примитивы StudioKit, классы
 * `.tstudio-whatif-*`, токены темы, 44px-цели, без нативных select/checkbox.
 */
import React, { useMemo, useState } from 'react';
import type { MetabolicInput } from '../../../engines/metabolic-hub.engine';
import {
  METABOLIC_WHAT_IF_RANGES,
  computeMetabolicWhatIf,
  metabolicEffectiveDeficit,
  type MetabolicWhatIfItem,
  type MetabolicWhatIfMetricKey,
  type MetabolicWhatIfOverrides,
} from '../../../engines/studios/metabolic-what-if.engine';
import { LedgerTable, Note, StatusTag, Stepper, StudioWorkbench, Worksheet, type LedgerColumn } from './StudioKit';
import './StudioMetabolicWhatIfCard.css';

const DASH = '—';

const DIGITS: Record<MetabolicWhatIfMetricKey, number> = {
  tdeeKcal: 0,
  waterMl: 0,
  kcal: 0,
  proteinG: 0,
  ea: 1,
  stressLoad: 0,
  bodyFatPct: 1,
  lbmPreservePct: 0,
  hctPct: 1,
};

/** Детерминированное форматирование числа (русская запятая, минус U+2212); null → «—». */
function formatValue(key: MetabolicWhatIfMetricKey, v: number | null): string {
  if (v == null || !Number.isFinite(v)) return DASH;
  const digits = DIGITS[key] ?? 1;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  const raw = digits > 0 ? rounded.toFixed(digits).replace(/\.?0+$/, '') : String(rounded);
  return raw.replace('.', ',').replace('-', '−');
}

function formatDelta(key: MetabolicWhatIfMetricKey, v: number | null): string {
  if (v == null || !Number.isFinite(v)) return DASH;
  const body = formatValue(key, v);
  return v > 0 ? `+${body}` : body;
}

/** Цвет Δ: рост Stress Load — хуже (красный), снижение — лучше (зелёный);
 *  для остальных метрик рост — зелёный, снижение — красный; 0 — нейтрально. */
function deltaTone(key: MetabolicWhatIfMetricKey, delta: number): 'neutral' | 'ok' | 'danger' {
  if (delta === 0) return 'neutral';
  if (key === 'stressLoad') return delta > 0 ? 'danger' : 'ok';
  return delta > 0 ? 'ok' : 'danger';
}

const COLUMNS: LedgerColumn<MetabolicWhatIfItem>[] = [
  {
    key: 'metric',
    label: 'Метрика',
    render: (it) => (
      <span className="tstudio-whatif-metric" data-whatif-metric={it.key}>
        {it.label}
        {it.unit ? <span className="tstudio-whatif-unit"> · {it.unit}</span> : null}
      </span>
    ),
  },
  {
    key: 'base',
    label: 'Сейчас',
    align: 'right',
    render: (it) => (
      <span className="tstudio-whatif-num" data-whatif-base={it.key}>
        {formatValue(it.key, it.base)}
      </span>
    ),
  },
  {
    key: 'next',
    label: 'Что если',
    align: 'right',
    render: (it) => (
      <span className="tstudio-whatif-num" data-whatif-next={it.key}>
        {formatValue(it.key, it.next)}
      </span>
    ),
  },
  {
    key: 'delta',
    label: 'Δ',
    align: 'right',
    render: (it) => {
      if (it.delta == null) {
        return (
          <span className="tstudio-whatif-num" data-whatif-delta={it.key} data-whatif-empty="true">
            {DASH}
          </span>
        );
      }
      const tone = deltaTone(it.key, it.delta);
      return (
        <StatusTag tone={tone}>
          <span className="tstudio-whatif-num" data-whatif-delta={it.key}>
            {formatDelta(it.key, it.delta)}
          </span>
        </StatusTag>
      );
    },
  },
];

export const StudioMetabolicWhatIfCard: React.FC<{
  input: MetabolicInput;
  /** Фактический приём ккал/сут из дневника (как в хабе); undefined → цель КБЖУ. */
  intakeKcal?: number | null;
}> = ({ input, intakeKcal }) => {
  const [overrides, setOverrides] = useState<MetabolicWhatIfOverrides>({});
  const baseEffectiveDeficit = useMemo(() => metabolicEffectiveDeficit(input), [input]);
  const result = useMemo(
    () => computeMetabolicWhatIf(input, overrides, { intakeKcal }),
    [input, overrides, intakeKcal],
  );

  const setLever = (key: keyof MetabolicWhatIfOverrides, value: number) => {
    if (!Number.isFinite(value)) return;
    setOverrides((prev) => ({ ...prev, [key]: value }));
  };
  const reset = () => setOverrides({});
  const isDirty = Object.keys(overrides).length > 0;

  // Показание рычага: тронутый рычаг = override, нетронутый = вход хаба (дельта 0).
  const sleep = overrides.sleepHours ?? input.sleepHours ?? 7;
  const stress = overrides.stress ?? input.stress ?? 5;
  const steps = overrides.steps ?? input.steps ?? 0;
  const deficit = overrides.deficitKcal ?? input.deficitKcal ?? baseEffectiveDeficit;
  const alcohol = overrides.alcoholG ?? input.alcoholG ?? 0;
  const caffeine = overrides.caffeineMg ?? input.caffeineMg ?? 0;
  const weightDelta = overrides.weightDeltaKg ?? 0;

  return (
    <StudioWorkbench className="tstudio-whatif-card">
      <Worksheet
        id="mh-what-if"
        className="tstudio-whatif-worksheet"
        label="Что если (what-if)"
        desc="Пересчёт тех же формул с изменёнными входами — не прогноз и не мед. рекомендация"
      >
        <div className="tstudio-grid-3 tstudio-whatif-levers">
          <div>
            <div className="tstudio-small tstudio-muted tstudio-whatif-lever-label">Сон, ч/сут</div>
            <Stepper
              label="Сон"
              value={sleep}
              onChange={(v) => setLever('sleepHours', v)}
              min={METABOLIC_WHAT_IF_RANGES.sleepHours.min}
              max={METABOLIC_WHAT_IF_RANGES.sleepHours.max}
              step={METABOLIC_WHAT_IF_RANGES.sleepHours.step}
              unit="ч"
            />
          </div>
          <div>
            <div className="tstudio-small tstudio-muted tstudio-whatif-lever-label">Стресс, 0–10</div>
            <Stepper
              label="Стресс"
              value={stress}
              onChange={(v) => setLever('stress', v)}
              min={METABOLIC_WHAT_IF_RANGES.stress.min}
              max={METABOLIC_WHAT_IF_RANGES.stress.max}
              step={METABOLIC_WHAT_IF_RANGES.stress.step}
            />
          </div>
          <div>
            <div className="tstudio-small tstudio-muted tstudio-whatif-lever-label">Шаги, шаг/сут</div>
            <Stepper
              label="Шаги"
              value={steps}
              onChange={(v) => setLever('steps', v)}
              min={METABOLIC_WHAT_IF_RANGES.steps.min}
              max={METABOLIC_WHAT_IF_RANGES.steps.max}
              step={METABOLIC_WHAT_IF_RANGES.steps.step}
              unit="шаг"
            />
          </div>
          <div>
            <div className="tstudio-small tstudio-muted tstudio-whatif-lever-label">Дефицит, ккал/сут</div>
            <Stepper
              label="Дефицит"
              value={deficit}
              onChange={(v) => setLever('deficitKcal', v)}
              min={METABOLIC_WHAT_IF_RANGES.deficitKcal.min}
              max={METABOLIC_WHAT_IF_RANGES.deficitKcal.max}
              step={METABOLIC_WHAT_IF_RANGES.deficitKcal.step}
              unit="ккал"
            />
          </div>
          <div>
            <div className="tstudio-small tstudio-muted tstudio-whatif-lever-label">Алкоголь, г/сут</div>
            <Stepper
              label="Алкоголь"
              value={alcohol}
              onChange={(v) => setLever('alcoholG', v)}
              min={METABOLIC_WHAT_IF_RANGES.alcoholG.min}
              max={METABOLIC_WHAT_IF_RANGES.alcoholG.max}
              step={METABOLIC_WHAT_IF_RANGES.alcoholG.step}
              unit="г"
            />
          </div>
          <div>
            <div className="tstudio-small tstudio-muted tstudio-whatif-lever-label">Кофеин, мг/сут</div>
            <Stepper
              label="Кофеин"
              value={caffeine}
              onChange={(v) => setLever('caffeineMg', v)}
              min={METABOLIC_WHAT_IF_RANGES.caffeineMg.min}
              max={METABOLIC_WHAT_IF_RANGES.caffeineMg.max}
              step={METABOLIC_WHAT_IF_RANGES.caffeineMg.step}
              unit="мг"
            />
          </div>
          <div>
            <div className="tstudio-small tstudio-muted tstudio-whatif-lever-label">Вес, Δ кг</div>
            <Stepper
              label="Вес Δ"
              value={weightDelta}
              onChange={(v) => setLever('weightDeltaKg', v)}
              min={METABOLIC_WHAT_IF_RANGES.weightDeltaKg.min}
              max={METABOLIC_WHAT_IF_RANGES.weightDeltaKg.max}
              step={METABOLIC_WHAT_IF_RANGES.weightDeltaKg.step}
              unit="кг"
            />
          </div>
        </div>
        <div className="tstudio-actionrow tstudio-whatif-actions">
          <button
            type="button"
            className="tstudio-btn"
            onClick={reset}
            disabled={!isDirty}
            aria-label="Сбросить что-если к исходным входам"
          >
            Сбросить
          </button>
          <span className="tstudio-small tstudio-muted">
            {isDirty ? 'Сценарий изменён — Δ считается к текущим входам хаба' : 'Рычаги на исходных значениях — Δ = 0'}
          </span>
        </div>
        <div className="tstudio-whatif-result">
          <LedgerTable
            ariaLabel="Что если — метрики"
            className="tstudio-whatif-table"
            columns={COLUMNS}
            rows={result.items}
            rowKey={(it) => it.key}
            empty="Нет метрик для пересчёта."
          />
        </div>
        <Note>
          Ориентир: это пересчёт тех же формул движка при изменённых входах — не прогноз и не медицинская рекомендация.
          Формулы и пороги не меняются; при отсутствии данных метрика честно показывает «—».
        </Note>
      </Worksheet>
    </StudioWorkbench>
  );
};

export default StudioMetabolicWhatIfCard;
