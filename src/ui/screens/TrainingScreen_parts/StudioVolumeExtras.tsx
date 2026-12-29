/** StudioVolumeExtras.tsx — элементы студии объёма: дробный объём,
 * выбор рабочего веса, умная прогрессия и превью блинов.
 *
 * Только представление: все числа/решения приходят готовыми пропсами
 * (структурные типы ниже), движков и расчётов нагрузки здесь нет.
 * Направление «Тренировочный журнал мастера»: примитивы StudioKit,
 * классы `.tstudio-volume-*`, токены темы, 44px-цели, без нативных select.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActionRow,
  EmptyState,
  InlineSheet,
  LedgerTable,
  MetricFigure,
  MetricRow,
  Note,
  SegTextTabs,
  StageTitle,
  StatusTag,
  Stepper,
  ZoneBar,
  type LedgerColumn,
  type MetricItem,
  type SegTabItem,
} from './StudioKit';
import './TrainingStudio.css';
import './StudioVolumeExtras.css';

/* ── Форматирование (детерминированное, русская локаль) ─────────────────── */

const DASH = '—';

function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  const raw = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  return raw.replace('.', ',');
}

function nonNeg(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function landmarkOf(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Ближайший шаг веса: результат ≥ 0; шаг ≤ 0 / NaN оставляет вес как есть. */
export function roundToStep(weightKg: number, stepKg: number): number {
  const w = Number.isFinite(weightKg) ? Math.max(0, weightKg) : 0;
  const step = Number.isFinite(stepKg) && stepKg > 0 ? stepKg : 0;
  if (step <= 0) return Math.round(w * 100) / 100;
  const steps = Math.round(w / step);
  return Math.max(0, Math.round(steps * step * 1000) / 1000);
}

/* ── Дробный объём ──────────────────────────────────────────────────────── */

export interface FractionalVolumeRow {
  muscle: string;
  label?: string;
  directSets: number;
  secondarySets?: number;
  /** Готовый эффективный объём (например, канон volume-canonical direct+indirect). */
  effectiveSets?: number;
  mev?: number;
  mav?: number;
  mrv?: number;
}

export type FractionalVolumeMode = 'full' | 'effective';

export type FractionalZoneTone = 'neutral' | 'ok' | 'warn' | 'danger';

export interface FractionalZoneStatus {
  label: string;
  tone: FractionalZoneTone;
}

/** Эффективный объём: прямые подходы + 0.5 × вторичные (канон volume-canonical). */
export function fractionalEffectiveSets(row: Pick<FractionalVolumeRow, 'directSets' | 'secondarySets'>): number {
  return nonNeg(row.directSets) + 0.5 * nonNeg(row.secondarySets);
}

/** Текстовый статус зоны (не только цвет): пороги MEV/MAV/MRV из строки. */
export function fractionalZoneStatus(
  value: number,
  landmarks: { mev?: number | null; mav?: number | null; mrv?: number | null },
): FractionalZoneStatus {
  const v = Number.isFinite(value) && value > 0 ? value : 0;
  const mev = landmarkOf(landmarks.mev);
  const mav = landmarkOf(landmarks.mav);
  const mrv = landmarkOf(landmarks.mrv);
  if (mev == null && mav == null && mrv == null) return { label: 'нет ориентиров', tone: 'neutral' };
  if (mev != null && v < mev) return { label: 'ниже MEV', tone: 'warn' };
  if (mrv != null && v > mrv) return { label: 'выше MRV', tone: 'danger' };
  if (mav != null && v > mav && mrv != null) return { label: 'в зоне MAV–MRV', tone: 'warn' };
  if (mev != null && mav != null) return { label: 'в зоне MEV–MAV', tone: 'ok' };
  return { label: 'в зоне', tone: 'ok' };
}

interface CalcVolumeRow {
  key: string;
  name: string;
  direct: number;
  secondary: number;
  full: number;
  effective: number;
  mev: number | null;
  mav: number | null;
  mrv: number | null;
  hasLandmarks: boolean;
}

function toCalcRow(row: FractionalVolumeRow, index: number): CalcVolumeRow {
  const direct = nonNeg(row.directSets);
  const secondary = nonNeg(row.secondarySets);
  const mev = landmarkOf(row.mev);
  const mav = landmarkOf(row.mav);
  const mrv = landmarkOf(row.mrv);
  const effectiveOverride =
    row.effectiveSets != null && Number.isFinite(Number(row.effectiveSets)) ? nonNeg(row.effectiveSets) : null;
  return {
    key: `${row.muscle || 'muscle'}-${index}`,
    name: row.label || row.muscle || 'Мышца',
    direct,
    secondary,
    full: direct + secondary,
    effective: effectiveOverride != null ? effectiveOverride : direct + 0.5 * secondary,
    mev,
    mav,
    mrv,
    hasLandmarks: mev != null || mav != null || mrv != null,
  };
}

function VolumeZoneCell({ row, value, mode }: { row: CalcVolumeRow; value: number; mode: FractionalVolumeMode }) {
  const status = fractionalZoneStatus(value, row);
  const lower = row.mev ?? row.mav ?? row.mrv ?? 0;
  const upperRaw = row.mrv ?? row.mav ?? row.mev ?? lower;
  const upper = upperRaw > lower ? upperRaw : lower + 1;
  const minLabel =
    row.mev != null ? `MEV ${fmtNum(row.mev)}` : row.mav != null ? `MAV ${fmtNum(row.mav)}` : `MRV ${fmtNum(row.mrv)}`;
  const maxLabel =
    row.mrv != null ? `MRV ${fmtNum(row.mrv)}` : row.mav != null ? `MAV ${fmtNum(row.mav)}` : `MEV ${fmtNum(row.mev)}`;
  return (
    <div className="tstudio-volume-zone" data-zone={status.label}>
      {row.hasLandmarks ? (
        <ZoneBar
          min={lower}
          max={upper}
          value={value}
          minLabel={minLabel}
          maxLabel={maxLabel}
          valueLabel={fmtNum(value)}
          ariaLabel={`${row.name} (${status.label}, ${mode === 'effective' ? 'эффективный' : 'полный'} объём)`}
        />
      ) : null}
      <StatusTag tone={status.tone}>{status.label}</StatusTag>
    </div>
  );
}

export const FractionalVolumeCard: React.FC<{
  rows: FractionalVolumeRow[];
  title?: string;
  initialMode?: 'full' | 'effective';
  onExplain?: () => void;
}> = ({ rows, title, initialMode = 'full', onExplain }) => {
  const [mode, setMode] = useState<FractionalVolumeMode>(initialMode === 'effective' ? 'effective' : 'full');
  const cardTitle = title && title.trim() ? title : 'Дробный объём';

  const modeItems: SegTabItem<FractionalVolumeMode>[] = [
    { id: 'full', label: 'Полный объём' },
    { id: 'effective', label: 'Эффективный' },
  ];

  const calcRows = useMemo(() => (Array.isArray(rows) ? rows : []).map(toCalcRow), [rows]);

  const totals = useMemo(
    () =>
      calcRows.reduce(
        (acc, r) => ({
          direct: acc.direct + r.direct,
          secondary: acc.secondary + r.secondary,
          full: acc.full + r.full,
          effective: acc.effective + r.effective,
        }),
        { direct: 0, secondary: 0, full: 0, effective: 0 },
      ),
    [calcRows],
  );

  const columns: LedgerColumn<CalcVolumeRow>[] = [
    {
      key: 'muscle',
      label: 'Мышца',
      render: (r) => <span className="tstudio-volume-muscle">{r.name}</span>,
    },
    { key: 'direct', label: 'Прямые', align: 'right', render: (r) => fmtNum(r.direct) },
    { key: 'secondary', label: 'Вторичные', align: 'right', render: (r) => fmtNum(r.secondary) },
    {
      key: 'volume',
      label: mode === 'effective' ? 'Эффективный' : 'Полный',
      align: 'right',
      render: (r) => (
        <span className="tstudio-volume-value" data-mode={mode}>
          {fmtNum(mode === 'effective' ? r.effective : r.full)}
        </span>
      ),
    },
    {
      key: 'zone',
      label: 'Зона',
      render: (r) => <VolumeZoneCell row={r} value={mode === 'effective' ? r.effective : r.full} mode={mode} />,
    },
  ];

  const activeTotal = mode === 'effective' ? totals.effective : totals.full;

  return (
    <section className="tstudio-volume-card" aria-label={cardTitle}>
      <StageTitle
        title={cardTitle}
        hint="Прямые и вторичные подходы по мышцам: полный объём или эффективный (вторичные × 0.5)."
      />
      <SegTextTabs
        ariaLabel="Режим учёта объёма"
        items={modeItems}
        value={mode}
        onChange={setMode}
        className="tstudio-volume-mode-tabs"
      />
      <p className="tstudio-small tstudio-muted tstudio-volume-hint">
        Эффективный объём = прямые подходы + 0.5 × вторичные: secondary sets считаются как 0.5 — канон effective volume.
      </p>
      <p className="tstudio-small tstudio-muted tstudio-volume-source">secondary 0.5 · volume-canonical</p>

      {calcRows.length === 0 ? (
        <EmptyState title="Нет строк объёма" />
      ) : (
        <>
          <LedgerTable
            ariaLabel="Дробный объём по мышцам"
            className="tstudio-volume-ledger"
            columns={columns}
            rows={calcRows}
            rowKey={(r) => r.key}
            empty="Нет строк объёма"
          />
          <div className="tstudio-volume-total" role="group" aria-label="Итог по объёму">
            <span className="tstudio-volume-total-label">Итого</span>
            <span className="tstudio-volume-total-main">
              <span className="tstudio-volume-total-k">
                {mode === 'effective' ? 'Эффективный объём' : 'Полный объём'}
              </span>
              <span className="tstudio-volume-total-v">{fmtNum(activeTotal)}</span>
            </span>
            <span className="tstudio-volume-total-item">
              <span className="tstudio-volume-total-k">Прямые</span>
              <span className="tstudio-volume-total-v">{fmtNum(totals.direct)}</span>
            </span>
            <span className="tstudio-volume-total-item">
              <span className="tstudio-volume-total-k">Вторичные</span>
              <span className="tstudio-volume-total-v">{fmtNum(totals.secondary)}</span>
            </span>
            <span className="tstudio-volume-total-item">
              <span className="tstudio-volume-total-k">Мышц</span>
              <span className="tstudio-volume-total-v">{calcRows.length}</span>
            </span>
          </div>
        </>
      )}

      {onExplain ? (
        <ActionRow>
          <button type="button" className="tstudio-btn" onClick={onExplain}>
            Как считается объём
          </button>
        </ActionRow>
      ) : null}
    </section>
  );
};

/* ── Выбор рабочего веса ────────────────────────────────────────────────── */

const QUICK_PERCENTS = [-10, -5, 5, 10] as const;

export const WeightPickerSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  exerciseName: string;
  currentKg?: number;
  stepKg?: number;
  profileName?: string;
  unit?: 'kg' | 'lb';
  onPick: (kg: number) => void;
  onOpenGymProfile?: () => void;
}> = ({ open, onClose, exerciseName, currentKg, stepKg, profileName, unit = 'kg', onPick, onOpenGymProfile }) => {
  const step = stepKg != null && Number.isFinite(stepKg) && stepKg > 0 ? stepKg : 2.5;
  const base = currentKg != null && Number.isFinite(currentKg) && currentKg >= 0 ? currentKg : 0;
  const unitLabel = unit === 'lb' ? 'lb' : 'кг';
  const [weight, setWeight] = useState<number>(base);

  useEffect(() => {
    if (open) setWeight(base);
  }, [open, base]);

  const pctButton = (pct: number) => {
    const raw = weight * (1 + pct / 100);
    let target = raw <= 0 ? 0 : roundToStep(raw, step);
    if (pct < 0) target = Math.min(weight, target);
    if (pct > 0) target = Math.max(weight, target);
    const noChange = Math.abs(target - weight) < 1e-9;
    return {
      key: `pct-${pct}`,
      label: pct < 0 ? `−${Math.abs(pct)}%` : `+${pct}%`,
      target,
      disabled: raw < 0 || noChange,
    };
  };

  const quick: { key: string; label: string; target: number; disabled: boolean }[] = [
    pctButton(QUICK_PERCENTS[0]),
    pctButton(QUICK_PERCENTS[1]),
    { key: 'current', label: 'Текущий', target: base, disabled: false },
    pctButton(QUICK_PERCENTS[2]),
    pctButton(QUICK_PERCENTS[3]),
  ];

  const chosen = roundToStep(weight, step);
  const canPick = Number.isFinite(chosen) && chosen >= 0;

  return (
    <InlineSheet open={open} onClose={onClose} title="Выбор рабочего веса" closeLabel="Закрыть">
      <div className="tstudio-volume-picker">
        <p className="tstudio-volume-picker-ex">{exerciseName}</p>
        {profileName ? (
          <p className="tstudio-small tstudio-muted tstudio-volume-picker-meta">{`Профиль зала: ${profileName}`}</p>
        ) : null}

        <div className="tstudio-volume-picker-figure">
          <MetricFigure value={fmtNum(weight)} unit={unitLabel} label="Рабочий вес" />
        </div>

        <div className="tstudio-volume-picker-controls">
          <Stepper label="Рабочий вес" value={weight} onChange={setWeight} min={0} step={step} unit={unitLabel} />
        </div>

        <div className="tstudio-volume-picker-chips" role="group" aria-label="Быстрый выбор веса">
          {quick.map((q) => (
            <button
              key={q.key}
              type="button"
              className="tstudio-btn tstudio-volume-chip"
              disabled={q.disabled}
              onClick={() => setWeight(q.target)}
            >
              {q.label}
            </button>
          ))}
        </div>

        <Note>Доступные блины и шаг округления веса задаются в профиле зала.</Note>

        <ActionRow>
          {onOpenGymProfile ? (
            <button type="button" className="tstudio-link" onClick={onOpenGymProfile}>
              Профиль зала
            </button>
          ) : null}
          <button
            type="button"
            className="tstudio-btn tstudio-volume-picker-pick"
            data-kind="primary"
            disabled={!canPick}
            onClick={() => {
              if (canPick) onPick(chosen);
            }}
          >
            Выбрать
          </button>
        </ActionRow>
      </div>
    </InlineSheet>
  );
};

/* ── Умная прогрессия ───────────────────────────────────────────────────── */

export type ProgressionAction = 'increase' | 'keep' | 'reduce' | 'deload';

export type ProgressionPreset = 'linear' | 'greyskull' | 'double' | 'triple' | 'add_time';

export interface ProgressionDecision {
  action: ProgressionAction;
  weightKg: number;
  sets: number;
  reps: number;
  reason: string;
  matchedRuleName: string | null;
}

export interface ProgressionCardProps {
  decision: ProgressionDecision;
  preset: ProgressionPreset;
  onPresetChange: (preset: ProgressionPreset) => void;
  onApply?: () => void;
  inputSummary?: string;
}

export const PROGRESSION_PRESET_LABELS: Record<ProgressionPreset, string> = {
  linear: 'Линейная',
  greyskull: 'Greyskull',
  double: 'Двойная',
  triple: 'Тройная',
  add_time: '+время',
};

export const PROGRESSION_ACTION_LABELS: Record<ProgressionAction, string> = {
  increase: 'Повысить вес',
  keep: 'Оставить вес',
  reduce: 'Снизить вес',
  deload: 'Разгрузка',
};

const ACTION_TONE: Record<ProgressionAction, 'neutral' | 'ok' | 'warn' | 'danger'> = {
  increase: 'ok',
  keep: 'neutral',
  reduce: 'warn',
  deload: 'danger',
};

const PRESET_ORDER: ProgressionPreset[] = ['linear', 'greyskull', 'double', 'triple', 'add_time'];

const PRESET_ITEMS: SegTabItem<ProgressionPreset>[] = PRESET_ORDER.map((id) => ({
  id,
  label: PROGRESSION_PRESET_LABELS[id],
}));

export const ProgressionCard: React.FC<ProgressionCardProps> = ({
  decision,
  preset,
  onPresetChange,
  onApply,
  inputSummary,
}) => {
  const action = decision.action;
  const actionLabel = PROGRESSION_ACTION_LABELS[action] ?? String(action);
  const tone = ACTION_TONE[action] ?? 'neutral';
  const ruleName =
    decision.matchedRuleName && decision.matchedRuleName.trim() ? decision.matchedRuleName.trim() : 'не подобрано';

  const metrics: MetricItem[] = [
    { label: 'Подходы', value: fmtNum(decision.sets, 0) },
    { label: 'Повторы', value: fmtNum(decision.reps, 0) },
  ];

  return (
    <section className="tstudio-volume-progression" aria-label="Умная прогрессия">
      <StageTitle
        title="Умная прогрессия"
        hint="Следующий вес и объём по выбранному правилу; применение — только по явному нажатию."
      />
      <SegTextTabs
        ariaLabel="Схема прогрессии"
        items={PRESET_ITEMS}
        value={preset}
        onChange={onPresetChange}
        className="tstudio-volume-preset-tabs"
      />

      <div className="tstudio-volume-prog-head">
        <MetricFigure value={fmtNum(decision.weightKg)} unit="кг" label="Новый вес" tone={tone} />
        <div className="tstudio-volume-prog-side">
          <div className="tstudio-volume-prog-actions">
            <StatusTag tone={tone}>{actionLabel}</StatusTag>
          </div>
          <MetricRow items={metrics} ariaLabel="Параметры следующей тренировки" />
        </div>
      </div>

      <p className="tstudio-volume-prog-reason">{decision.reason || DASH}</p>
      <p className="tstudio-small tstudio-muted tstudio-volume-prog-rule">{`Правило: ${ruleName}`}</p>
      {inputSummary ? <p className="tstudio-small tstudio-muted tstudio-volume-prog-input">{inputSummary}</p> : null}

      {onApply ? (
        <ActionRow>
          <button type="button" className="tstudio-btn" data-kind="primary" onClick={onApply}>
            Применить к строке
          </button>
        </ActionRow>
      ) : null}
    </section>
  );
};

/* ── Превью блинов ──────────────────────────────────────────────────────── */

export const DEFAULT_BAR_KG = 20;
export const DEFAULT_PLATE_KG: readonly number[] = [25, 20, 15, 10, 5, 2.5, 1.25];

/** Жадный подбор блинов на одну сторону: крупные первыми, остаток не добирается. */
export function derivePlatesPerSide(
  weightKg: number,
  barKg: number = DEFAULT_BAR_KG,
  plates: readonly number[] = DEFAULT_PLATE_KG,
): number[] {
  const w = Number.isFinite(weightKg) ? Math.max(0, weightKg) : 0;
  const bar = Number.isFinite(barKg) ? Math.max(0, barKg) : DEFAULT_BAR_KG;
  if (w <= bar) return [];
  let left = (w - bar) / 2;
  const sorted = plates
    .map(Number)
    .filter((p) => Number.isFinite(p) && p > 0)
    .sort((a, b) => b - a);
  const out: number[] = [];
  for (const plate of sorted) {
    let guard = 0;
    while (left + 1e-9 >= plate && guard < 500) {
      out.push(plate);
      left = Math.round((left - plate) * 100) / 100;
      guard += 1;
    }
  }
  return out;
}

export function formatPlatesPerSide(plates: number[]): string {
  const list = (Array.isArray(plates) ? plates : [])
    .map(Number)
    .filter((p) => Number.isFinite(p) && p > 0)
    .sort((a, b) => b - a);
  if (list.length === 0) return 'нет';
  const counts = new Map<number, number>();
  for (const p of list) {
    const key = Math.round(p * 100) / 100;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([plate, count]) => (count > 1 ? `${count}×${fmtNum(plate, 2)}` : fmtNum(plate, 2)))
    .join(' + ');
}

export interface PlatePreviewProps {
  weightKg: number;
  barKg?: number;
  platesPerSide?: number[];
  unit?: 'kg' | 'lb';
}

export const PlatePreview: React.FC<PlatePreviewProps> = ({ weightKg, barKg, platesPerSide, unit = 'kg' }) => {
  const bar = barKg != null && Number.isFinite(barKg) ? Math.max(0, barKg) : DEFAULT_BAR_KG;
  const unitText = unit === 'lb' ? 'lb' : 'кг';

  const plates = useMemo(() => {
    if (Array.isArray(platesPerSide)) {
      return platesPerSide
        .map(Number)
        .filter((p) => Number.isFinite(p) && p > 0)
        .sort((a, b) => b - a);
    }
    return derivePlatesPerSide(weightKg, bar);
  }, [platesPerSide, weightKg, bar]);

  const text = `Гриф ${fmtNum(bar, 2)} ${unitText} · блины на сторону: ${formatPlatesPerSide(plates)}`;

  const visual = plates.slice(0, 10);
  const maxPlate = visual.length > 0 ? Math.max(25, ...visual) : 25;

  return (
    <div className="tstudio-volume-platepreview">
      <svg className="tstudio-volume-plates-svg" viewBox="0 0 360 72" role="img" aria-label={text} focusable="false">
        <rect className="tstudio-volume-platebar" x="4" y="32" width="352" height="8" rx="4" />
        <rect className="tstudio-volume-platesleeve" x="96" y="27" width="34" height="18" rx="2" />
        <rect className="tstudio-volume-platesleeve" x="230" y="27" width="34" height="18" rx="2" />
        {visual.map((p, i) => {
          const h = Math.max(12, 10 + (p / maxPlate) * 38);
          const y = 36 - h / 2;
          return (
            <React.Fragment key={`plate-${i}-${p}`}>
              <rect className="tstudio-volume-plate" x={90 - i * 8} y={y} width={6} height={h} rx={1.5} />
              <rect className="tstudio-volume-plate" x={264 + i * 8} y={y} width={6} height={h} rx={1.5} />
            </React.Fragment>
          );
        })}
      </svg>
      <p className="tstudio-volume-platepreview-text">{text}</p>
    </div>
  );
};

export default FractionalVolumeCard;
