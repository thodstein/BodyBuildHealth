/**
 * arm-workmax-editor.tsx — понятный редактор рабочих максимумов (WorkMax) и бенчмарков ARM
 * вместо raw JSON: поля по мышцам и снарядам с единицами измерения.
 * Пустое поле = значение не задано (движок использует % по RIR/эвристику, без выдуманных весов).
 */
import React from 'react';
import { ARM_ES, armPick, getArmLang, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { ruCount } from '../../../engines/ru-plural';

const WORKMAX_FORMS = ['значение', 'значения', 'значений'] as const;
const BENCH_FORMS = ['тест', 'теста', 'тестов'] as const;

/** Точный словарный ES-перевод без шаблонного матчинга (для строк движков). */
function pickExact(locale: ArmLang, ru: string, en: string): string {
  if (locale === 'ru') return ru;
  if (locale === 'en') return en;
  const direct = ARM_ES[ru];
  if (direct != null) return direct;
  return ARM_ES[ru.replace(/\s+/g, ' ').trim()] ?? en;
}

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

const BENCH_EN: Record<string, { label: string; unit: string }> = {
  rtKg: { label: 'Rolling Thunder', unit: 'kg' },
  axleKg: { label: 'Apollon Axle', unit: 'kg' },
  pinchKg: { label: 'Pinch grip', unit: 'kg' },
  hubKg: { label: 'IronMind Hub', unit: 'kg' },
  sideKg: { label: 'Side pressure', unit: 'kg' },
  wristCurlLb: { label: 'Wrist curl 1RM', unit: 'lb' },
  pronHoldSec: { label: 'Pronation hold', unit: 's' },
  cupHoldSec: { label: 'Cup hold', unit: 's' },
  cocLevel: { label: 'CoC gripper', unit: 'level' },
};

const ARM_MUSCLE_EN: Record<string, string> = {
  wrist_flexors: 'Wrist flexors (cup)',
  wrist_extensors: 'Wrist extensors',
  pronators: 'Pronators',
  supinators: 'Supinators',
  risers: 'Finger extensors (rising)',
  ulnar_deviators: 'Ulnar deviators',
  radial_deviators: 'Radial deviators',
  brachialis: 'Brachialis',
  biceps_long: 'Biceps / elbow flexors',
  biceps_short: 'Biceps (short head)',
  brachioradialis: 'Brachioradialis',
  back_pressure: 'Back pressure',
  side_pressure: 'Side pressure',
  grip_support: 'Grip — support',
  grip_pinch: 'Grip — pinch',
  grip_crush: 'Grip — crush',
  thumb: 'Thumb',
  shoulder_stab: 'Shoulder stabilizers',
  core_anchor: 'Core / anchor',
};

export function armWorkMaxSummary(workMax: Record<string, number> | undefined, locale: ArmLang = getArmLang()): string {
  const n = workMax ? Object.values(workMax).filter((v) => Number.isFinite(Number(v)) && Number(v) > 0).length : 0;
  if (!n) return armPick(locale, 'не задано — веса по RIR', 'not set — weights by RIR');
  if (locale === 'ru') return ruCount(n, WORKMAX_FORMS);
  return `${n} ${armPick(locale, n === 1 ? 'значение' : 'значений', n === 1 ? 'value' : 'values')}`;
}

export function armBenchSummary(bench: Record<string, number> | undefined, locale: ArmLang = getArmLang()): string {
  const n = bench ? Object.values(bench).filter((v) => Number.isFinite(Number(v)) && Number(v) > 0).length : 0;
  if (!n) return armPick(locale, 'не задано', 'not set');
  if (locale === 'ru') return ruCount(n, BENCH_FORMS);
  return `${n} ${armPick(locale, n === 1 ? 'тест' : 'тестов', n === 1 ? 'test' : 'tests')}`;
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
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  return (
    <div className="av2-workmax-editor" data-arm="v2-workmax-editor">
      <details open={props.defaultOpen}>
        <summary className="av2-accordion-head">
          <span className="av2-accordion-title">
            {t('Рабочие максимумы по мышцам (кг)', 'Working maxes by muscle (kg)')}
          </span>
          <span className="av2-hint">{armWorkMaxSummary(workMax, locale)}</span>
        </summary>
        <p className="av2-hint">
          {t(
            'Рабочий вес для 5–8 повторов с запасом 1–2 повтора. Если поле пустое — веса будут по RIR без выдуманных чисел.',
            'Working weight for 5–8 reps with 1–2 reps in reserve. If a field is empty, weights will be prescribed by RIR with no made-up numbers.',
          )}
        </p>
        <div className="av2-workmax-grid">
          {ARM_MUSCLES.map((m) => {
            const label = pickExact(locale, ARM_MUSCLE_RU[m] || m, ARM_MUSCLE_EN[m] || ARM_MUSCLE_RU[m] || m);
            return (
              <label key={m} className="av2-field">
                <span className="av2-label">{label}</span>
                <input
                  className="av2-input"
                  inputMode="decimal"
                  value={workMax && workMax[m] != null ? String(workMax[m]) : ''}
                  onChange={(e) => props.onChangeWorkMax(setKey(workMax, m, e.target.value))}
                  placeholder={t('кг', 'kg')}
                  aria-label={t(`WorkMax: ${label}, кг`, `WorkMax: ${label}, kg`)}
                />
              </label>
            );
          })}
        </div>
      </details>
      <details open={props.defaultOpen}>
        <summary className="av2-accordion-head">
          <span className="av2-accordion-title">{t('Бенчмарки силы и хвата', 'Strength & grip benchmarks')}</span>
          <span className="av2-hint">{armBenchSummary(bench, locale)}</span>
        </summary>
        <p className="av2-hint">
          {t(
            'Тесты для калибровки нагрузки и уровня. Необязательно; можно заполнить позже в замерах ARM.',
            'Tests to calibrate load and level. Optional; you can fill them in later in ARM measurements.',
          )}
        </p>
        <div className="av2-workmax-grid">
          {ARM_BENCH_FIELDS.map((b) => {
            const label = t(b.label, BENCH_EN[b.id]?.label || b.label);
            const unit = t(b.unit, BENCH_EN[b.id]?.unit || b.unit);
            return (
              <label key={b.id} className="av2-field">
                <span className="av2-label">
                  {label} ({unit})
                </span>
                <input
                  className="av2-input"
                  inputMode="decimal"
                  value={bench && bench[b.id] != null ? String(bench[b.id]) : ''}
                  onChange={(e) => props.onChangeBench(setKey(bench, b.id, e.target.value))}
                  placeholder={b.placeholder}
                  aria-label={t(`Бенчмарк: ${label}, ${unit}`, `Benchmark: ${label}, ${unit}`)}
                />
              </label>
            );
          })}
        </div>
      </details>
    </div>
  );
}

export default ArmWorkMaxEditor;
