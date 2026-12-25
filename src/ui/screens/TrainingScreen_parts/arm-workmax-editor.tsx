/**
 * arm-workmax-editor.tsx — понятный редактор рабочих максимумов (WorkMax) и бенчмарков ARM
 * вместо raw JSON: поля по мышцам и снарядам с единицами измерения.
 * Пустое поле = значение не задано (движок использует % по RIR/эвристику, без выдуманных весов).
 */
import React from 'react';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { ruCount } from '../../../engines/ru-plural';

const WORKMAX_FORMS = ['значение', 'значения', 'значений'] as const;
const BENCH_FORMS = ['тест', 'теста', 'тестов'] as const;

export const ARM_BENCH_FIELDS: Array<{ id: string; label: string; unit: string; placeholder: string }> = [
  { id: 'rtKg', label: 'Rolling Thunder', unit: 'кг', placeholder: '60' },
  { id: 'axleKg', label: 'Apollon Axle', unit: 'кг', placeholder: '120' },
  { id: 'pinchKg', label: 'Pinch / щипок', unit: 'кг', placeholder: '22' },
  { id: 'hubKg', label: 'IronMind Hub', unit: 'кг', placeholder: '18' },
  { id: 'sideKg', label: 'Боковое давление', unit: 'кг', placeholder: '45' },
  { id: 'wristCurlLb', label: 'Wrist curl 1ПМ', unit: 'lb', placeholder: '60' },
  { id: 'pronHoldSec', label: 'Удержание пронации', unit: 'с', placeholder: '30' },
  { id: 'cupHoldSec', label: 'Удержание cup', unit: 'с', placeholder: '25' },
  { id: 'cocLevel', label: 'CoC грипер', unit: 'уровень', placeholder: '1.5' },
];

export function armWorkMaxSummary(workMax: Record<string, number> | undefined): string {
  const n = workMax ? Object.values(workMax).filter((v) => Number.isFinite(Number(v)) && Number(v) > 0).length : 0;
  return n ? ruCount(n, WORKMAX_FORMS) : 'не задано — веса по RIR';
}

export function armBenchSummary(bench: Record<string, number> | undefined): string {
  const n = bench ? Object.values(bench).filter((v) => Number.isFinite(Number(v)) && Number(v) > 0).length : 0;
  return n ? ruCount(n, BENCH_FORMS) : 'не задано';
}

function parseVal(raw: string): number | undefined {
  if (raw === '' || raw == null) return undefined;
  const n = Number(String(raw).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function setKey(src: Record<string, number> | undefined, key: string, raw: string): Record<string, number> | undefined {
  const next: Record<string, number> = { ...(src || {}) };
  const v = parseVal(raw);
  const had = Object.prototype.hasOwnProperty.call(next, key);
  if (v == null) {
    if (had) delete next[key];
    return Object.keys(next).length ? next : undefined;
  }
  next[key] = v;
  return next;
}

export function ArmWorkMaxEditor(props: {
  workMax?: Record<string, number>;
  bench?: Record<string, number>;
  onChangeWorkMax: (next: Record<string, number> | undefined) => void;
  onChangeBench: (next: Record<string, number> | undefined) => void;
  defaultOpen?: boolean;
}) {
  const { workMax, bench } = props;
  return (
    <div className="av2-workmax-editor" data-arm="v2-workmax-editor">
      <details open={props.defaultOpen}>
        <summary className="av2-accordion-head">
          <span className="av2-accordion-title">Рабочие максимумы по мышцам (кг)</span>
          <span className="av2-hint">{armWorkMaxSummary(workMax)}</span>
        </summary>
        <p className="av2-hint">
          Рабочий вес для 5–8 повторов с запасом 1–2 повтора. Если поле пустое — веса будут по RIR без выдуманных чисел.
        </p>
        <div className="av2-workmax-grid">
          {ARM_MUSCLES.map((m) => (
            <label key={m} className="av2-field">
              <span className="av2-label">{ARM_MUSCLE_RU[m] || m}</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={workMax && workMax[m] != null ? String(workMax[m]) : ''}
                onChange={(e) => props.onChangeWorkMax(setKey(workMax, m, e.target.value))}
                placeholder="кг"
                aria-label={`WorkMax: ${ARM_MUSCLE_RU[m] || m}, кг`}
              />
            </label>
          ))}
        </div>
      </details>
      <details open={props.defaultOpen}>
        <summary className="av2-accordion-head">
          <span className="av2-accordion-title">Бенчмарки силы и хвата</span>
          <span className="av2-hint">{armBenchSummary(bench)}</span>
        </summary>
        <p className="av2-hint">
          Тесты для калибровки нагрузки и уровня. Необязательно; можно заполнить позже в замерах ARM.
        </p>
        <div className="av2-workmax-grid">
          {ARM_BENCH_FIELDS.map((b) => (
            <label key={b.id} className="av2-field">
              <span className="av2-label">
                {b.label} ({b.unit})
              </span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={bench && bench[b.id] != null ? String(bench[b.id]) : ''}
                onChange={(e) => props.onChangeBench(setKey(bench, b.id, e.target.value))}
                placeholder={b.placeholder}
                aria-label={`Бенчмарк: ${b.label}, ${b.unit}`}
              />
            </label>
          ))}
        </div>
      </details>
    </div>
  );
}

export default ArmWorkMaxEditor;
