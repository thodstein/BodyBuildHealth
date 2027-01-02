/**
 * BiomechanicsVideoWhatIfPanel.tsx — UI «Правка техники (What-If)» видео-студии (ТЗ §5.7, DoD-11):
 * слой EditedTrackDelta поверх OriginalTrack. Управление правками (суставы/корпус, стопы/колени, инвентарь/параметры,
 * сплайн траектории грифа), пресеты, Undo/Redo/сброс, MuscleDeltaList «Факт → Правка», ErrorDiff, моменты суставов,
 * параметры повтора, экспорт JSON целевого ориентира (biomechanics.whatif.v1) и сохранение ориентира.
 *
 * Границы честности: модельная 2D-оценка по 33 точкам MediaPipe и антропометрии de Leva (Winter) — статические моменты
 * силы тяжести на кадре; не измерение на человеке, не диагноз и не эталон техники. Все числа приходят из
 * VideoWhatIfResult (движок video-whatif.ts); пороги/диапазоны — из WHATIF_LIMITS, здесь не дублируются.
 * Scoped CSS `.bv-whatif-*` на переменных студии (--bv-*), тёмный blueprint в любой теме.
 */
import React, { useId } from 'react';
import {
  WHATIF_LIMITS,
  defaultBarPathNodes,
  whatIfPresets,
  type VideoWhatIfEdits,
  type VideoWhatIfResult,
  type WhatIfBarNode,
  type WhatIfMuscleRow,
  type WhatIfScope,
} from '../../../engines/biomechanics/video-whatif';
import { biomechT, useBiomechT, type Locale } from './BiomechanicsI18n';
import {
  whatifErrorLabelEn,
  whatifErrorThresholdEn,
  whatifGroupEn,
  whatifMuscleNameEn,
  whatifNoteEn,
  whatifParamsNoteEn,
  whatifSummaryEn,
  whatifUiEn,
} from './biomechanics-video-whatif-en';
import { BiomechanicsSportsReflectorAdvisory } from './BiomechanicsSportsReflectorAdvisory';
import './BiomechanicsVideoWhatIfPanel.css';

/** Числовые поля VideoWhatIfEdits (всё, кроме массива узлов сплайна и булева флага замкнутой цепи). */
export type WhatIfEditNumericKey = Exclude<keyof VideoWhatIfEdits, 'barPathNodes' | 'closedChainIk'>;

export interface WhatIfRomZonesView {
  bottom: Record<string, number>;
  mid: Record<string, number>;
  top: Record<string, number>;
}

export interface WhatIfKineticLeakView {
  id: string;
  rootCauseRu: string;
  rootCauseEn: string;
  chainRu?: string;
  chainEn?: string;
  cueRu?: string;
  cueEn?: string;
  severity: 'warning' | 'danger' | 'info';
}

export interface BiomechanicsVideoWhatIfPanelProps {
  result: VideoWhatIfResult;
  edits: VideoWhatIfEdits;
  scope: WhatIfScope;
  onScope: (scope: WhatIfScope) => void;
  /** Применить готовый набор правок (слайдеры, узлы сплайна). */
  onChange: (next: VideoWhatIfEdits) => void;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onPreset: (id: string) => void;
  /** Кнопки ± у слайдера: дельта прибавляется к текущему значению поля. */
  onNudge: (param: WhatIfEditNumericKey, delta: number) => void;
  onExportJson: () => void;
  onSaveCue: () => void;
  cueStatus: string;
  showAllMuscles: boolean;
  onToggleAll: () => void;
  frameIndex: number;
  totalFrames: number;
  exerciseName: string;
  /** Разбивка долей пучков по зонам амплитуды Bottom / Mid / Top (от @video-engine). Опционально. */
  romZones?: WhatIfRomZonesView | null;
  /** Утечки кинетической цепи (от detectKineticChainLeaks). Опционально. */
  kineticChainLeaks?: ReadonlyArray<WhatIfKineticLeakView> | null;
  /** Индикатор живой синхронизации правок с 3D PBR Ghost в Split-Screen. Опционально. */
  live3dSynced?: boolean;
  /** Slug упражнения биомеханики для справочной карточки SportsReflector (не влияет на расчёт What-If). */
  exerciseSlug?: string | null;
}

const SCOPES: ReadonlyArray<{ id: WhatIfScope; label: string }> = [
  { id: 'frame', label: 'Только этот кадр' },
  { id: 'phase', label: 'Эта фаза' },
  { id: 'set', label: 'Весь подход' },
];

type ParamGroup = 'joints' | 'lower' | 'equipment';

interface ParamDef {
  key: WhatIfEditNumericKey;
  label: string;
  unit: string;
  step: number;
  group: ParamGroup;
  digits: number;
  /** Абсолютный параметр (не дельта): без знака «+». */
  absolute?: boolean;
}

const PARAMS: readonly ParamDef[] = [
  { key: 'elbowFlexDeg', label: 'Сгибание локтя (+ = сгибание)', unit: '°', step: 5, group: 'joints', digits: 0 },
  { key: 'shoulderFlexDeg', label: 'Сгибание плеча', unit: '°', step: 5, group: 'joints', digits: 0 },
  { key: 'elbowFlareDeg', label: 'Отведение локтей (+ развести)', unit: '°', step: 5, group: 'joints', digits: 0 },
  { key: 'forearmStackDeg', label: 'Предплечье (stack)', unit: '°', step: 5, group: 'joints', digits: 0 },
  { key: 'wristExtDeg', label: 'Залом кисти', unit: '°', step: 5, group: 'joints', digits: 0 },
  { key: 'torsoLeanDeg', label: 'Наклон корпуса', unit: '°', step: 5, group: 'joints', digits: 0 },
  { key: 'pelvicTiltDeg', label: 'Наклон таза (APT+/PPT−)', unit: '°', step: 5, group: 'joints', digits: 0 },
  { key: 'hipShiftCm', label: 'Сдвиг таза', unit: 'см', step: 1, group: 'joints', digits: 0 },
  { key: 'lumbarDeltaDeg', label: 'L4–L5 (поясница)', unit: '°', step: 5, group: 'joints', digits: 0 },
  { key: 'thoracicDeltaDeg', label: 'T1–T12 (грудной отдел)', unit: '°', step: 5, group: 'joints', digits: 0 },
  { key: 'cervicalDeltaDeg', label: 'C1–C7 (шея)', unit: '°', step: 5, group: 'joints', digits: 0 },
  { key: 'hipFlexDeg', label: 'Сгибание ТБС', unit: '°', step: 5, group: 'lower', digits: 0 },
  { key: 'kneeFlexDeg', label: 'Сгибание колена', unit: '°', step: 5, group: 'lower', digits: 0 },
  { key: 'ankleFlexDeg', label: 'Сгибание голеностопа', unit: '°', step: 5, group: 'lower', digits: 0 },
  { key: 'kneeValgusDeg', label: 'Вальгус колена (+ внутрь)', unit: '°', step: 5, group: 'lower', digits: 0 },
  { key: 'heelLiftCm', label: 'Подъём пятки (каблук)', unit: 'см', step: 0.5, group: 'lower', digits: 1 },
  { key: 'stanceWidthCm', label: 'Ширина постановки', unit: 'см', step: 1, group: 'lower', digits: 0 },
  { key: 'toeOutDeg', label: 'Разворот носков', unit: '°', step: 5, group: 'lower', digits: 0 },
  { key: 'barWeightKg', label: 'Вес грифа (Δ)', unit: 'кг', step: 5, group: 'equipment', digits: 0 },
  {
    key: 'gripWidthRatio',
    label: 'Ширина хвата (× к видео)',
    unit: '×',
    step: 0.01,
    group: 'equipment',
    digits: 2,
    absolute: true,
  },
  { key: 'benchAngleDeg', label: 'Наклон скамьи', unit: '°', step: 5, group: 'equipment', digits: 0, absolute: true },
  { key: 'tempoSec', label: 'Темп повтора', unit: 'с', step: 0.5, group: 'equipment', digits: 1 },
  { key: 'pauseSec', label: 'Пауза в нижней точке', unit: 'с', step: 0.5, group: 'equipment', digits: 1 },
  { key: 'romPct', label: 'Амплитуда (ROM)', unit: '%', step: 5, group: 'equipment', digits: 0, absolute: true },
  { key: 'barOffsetXCm', label: 'Смещение грифа X', unit: 'см', step: 1, group: 'equipment', digits: 0 },
  { key: 'barOffsetYCm', label: 'Смещение грифа Y', unit: 'см', step: 1, group: 'equipment', digits: 0 },
];

const GROUP_TITLE: Record<ParamGroup, string> = {
  joints: 'Суставы и корпус',
  lower: 'Стопы и колени',
  equipment: 'Инвентарь и параметры',
};

const GROUP_ORDER: readonly ParamGroup[] = ['joints', 'lower', 'equipment'];

/** Ключевые регионы для крупных кнопок ± (дублируют drag-хэндлы сцены для клавиатуры/касания). */
const QUICK_NUDGES: ReadonlyArray<{
  id: 'elbow' | 'knee' | 'hip' | 'shoulder' | 'torso' | 'ankle' | 'barX' | 'barY';
  param: WhatIfEditNumericKey;
  label: string;
  step: number;
  unit: string;
}> = [
  { id: 'elbow', param: 'elbowFlexDeg', label: 'Локоть', step: 5, unit: '°' },
  { id: 'shoulder', param: 'shoulderFlexDeg', label: 'Плечо', step: 5, unit: '°' },
  { id: 'torso', param: 'torsoLeanDeg', label: 'Корпус', step: 5, unit: '°' },
  { id: 'hip', param: 'hipFlexDeg', label: 'ТБС', step: 5, unit: '°' },
  { id: 'knee', param: 'kneeFlexDeg', label: 'Колено', step: 5, unit: '°' },
  { id: 'ankle', param: 'ankleFlexDeg', label: 'Голеностоп', step: 5, unit: '°' },
  { id: 'barX', param: 'barOffsetXCm', label: 'Гриф X', step: 1, unit: 'см' },
  { id: 'barY', param: 'barOffsetYCm', label: 'Гриф Y', step: 1, unit: 'см' },
];

const BAR_NODE_SLOTS = [0, 1, 2] as const;

function isParamEdited(def: ParamDef, value: number): boolean {
  if (!Number.isFinite(value)) return false;
  if (def.key === 'gripWidthRatio') return Math.abs(value - 1) > 0.005;
  if (def.key === 'romPct') return Math.abs(value - 100) > 0.5;
  return Math.abs(value) > 0.05;
}

function sliderPercent(key: WhatIfEditNumericKey, value: number): number {
  const [lo, hi] = limitsOf(key);
  if (hi <= lo || !Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, ((value - lo) / (hi - lo)) * 100));
}

const JOINT_RU: Record<string, string> = {
  ELBOW: 'Локоть',
  SHOULDER: 'Плечо',
  HIP: 'ТБС',
  KNEE: 'Колено',
  ANKLE: 'Голеностоп',
  WRIST: 'Кисть',
  LUMBAR: 'L4–L5',
  CERVICAL: 'C1–C7',
};

const SIDE_RU: Record<string, string> = {
  LEFT: 'лев.',
  RIGHT: 'прав.',
};

function limitsOf(key: WhatIfEditNumericKey): readonly [number, number] {
  const lim = WHATIF_LIMITS[key] as readonly [number, number];
  return lim;
}

function withNumericEdit(edits: VideoWhatIfEdits, key: WhatIfEditNumericKey, value: number): VideoWhatIfEdits {
  const next: VideoWhatIfEdits = { ...edits };
  (next as unknown as Record<WhatIfEditNumericKey, number>)[key] = value;
  return next;
}

function barNodeView(edits: VideoWhatIfEdits): WhatIfBarNode[] {
  const fallback = defaultBarPathNodes();
  const base = edits.barPathNodes && edits.barPathNodes.length ? edits.barPathNodes : fallback;
  return BAR_NODE_SLOTS.map((i) => base[i] ?? fallback[i]);
}

function withBarNodeEdit(
  edits: VideoWhatIfEdits,
  index: number,
  field: 'dxCm' | 'dyCm',
  value: number,
): VideoWhatIfEdits {
  const fallback = defaultBarPathNodes();
  const base: WhatIfBarNode[] = (edits.barPathNodes && edits.barPathNodes.length ? edits.barPathNodes : fallback).map(
    (n) => ({ ...n }),
  );
  while (base.length <= index) {
    base.push({ ...(fallback[base.length] ?? { phasePct: 50, dxCm: 0, dyCm: 0 }) });
  }
  base[index] = { ...base[index], [field]: value };
  return { ...edits, barPathNodes: base };
}

function signed(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return '—';
  const pow = 10 ** digits;
  const r = Math.round(v * pow) / pow;
  if (r === 0) return digits === 0 ? '0' : (0).toFixed(digits);
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(digits)}`;
}

function fmtParamValue(def: ParamDef, value: number, locale: Locale): string {
  const v = Number.isFinite(value) ? value : 0;
  if (def.unit === '×') return `×${v.toFixed(2)}`;
  const unit = biomechT(locale, def.unit);
  const sep = def.unit === '°' || def.unit === '%' ? '' : ' ';
  if (def.absolute) {
    const pow = 10 ** def.digits;
    return `${Math.round(v * pow) / pow}${sep}${unit}`;
  }
  return `${signed(v, def.digits)}${sep}${unit}`;
}

function fmtNum1(v: number | null | undefined): string {
  return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(1) : '—';
}

function fmtSigned1(v: number | null | undefined): string {
  return typeof v === 'number' && Number.isFinite(v) ? signed(v, 1) : '—';
}

const MuscleRow: React.FC<{ row: WhatIfMuscleRow; maxPct: number; testId: string }> = ({ row, maxPct, testId }) => {
  const { locale, L } = useBiomechT();
  const denom = Math.max(1, maxPct);
  const beforeW = Math.max(0, Math.min(100, (row.beforePct / denom) * 100));
  const afterW = Math.max(0, Math.min(100, (row.afterPct / denom) * 100));
  return (
    <div
      className="bv-whatif-muscle"
      data-testid={testId}
      data-bundle-id={row.bundleId}
      data-before={row.beforePct}
      data-after={row.afterPct}
    >
      <div className="bv-whatif-muscle-top">
        <span className="bv-whatif-muscle-name">
          {whatifMuscleNameEn(locale, row.nameRu)}
          <em>{whatifGroupEn(locale, row.groupRu)}</em>
        </span>
        <span className="bv-whatif-muscle-delta">
          {fmtSigned1(row.deltaPct)} {L('п.п.')}
        </span>
      </div>
      <div className="bv-whatif-muscle-vals">
        <span>
          {L('Было')} {row.beforePct.toFixed(1)}% → {L('Стало')} {row.afterPct.toFixed(1)}%
        </span>
        <span>
          {fmtSigned1(row.deltaNm)} {L('Н·м')}
        </span>
      </div>
      <div className="bv-whatif-muscle-bars" aria-hidden="true">
        <div className="bv-whatif-track">
          <span className="bv-whatif-fill bv-whatif-fill--before" style={{ width: `${beforeW.toFixed(1)}%` }} />
        </div>
        <div className="bv-whatif-track">
          <span className="bv-whatif-fill bv-whatif-fill--after" style={{ width: `${afterW.toFixed(1)}%` }} />
        </div>
      </div>
    </div>
  );
};

export const BiomechanicsVideoWhatIfPanel: React.FC<BiomechanicsVideoWhatIfPanelProps> = ({
  result,
  edits,
  scope,
  onScope,
  onChange,
  onUndo,
  onRedo,
  onReset,
  canUndo,
  canRedo,
  onPreset,
  onNudge,
  onExportJson,
  onSaveCue,
  cueStatus,
  showAllMuscles,
  onToggleAll,
  frameIndex,
  totalFrames,
  exerciseName,
  romZones = null,
  kineticChainLeaks = null,
  live3dSynced = false,
  exerciseSlug = null,
}) => {
  const { locale, L } = useBiomechT();
  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const presets = whatIfPresets();
  const maxPct = result.muscles.length
    ? Math.max(1, ...result.muscles.map((m) => Math.max(m.beforePct, m.afterPct)))
    : 1;
  const topJoints = [...result.joints].sort((a, b) => Math.abs(b.deltaNm ?? 0) - Math.abs(a.deltaNm ?? 0)).slice(0, 6);
  const barNodes = barNodeView(edits);
  const canSave = result.edited;
  const closedChainOn = edits.closedChainIk === true;
  const closedChain = result.closedChain;
  const ikInfo = closedChain.enabled
    ? L(
        `Two-Bone IK: руки ${closedChain.armsSolved} · ноги ${closedChain.legsSolved} · невязка ${closedChain.residualCm.toFixed(1)} см${closedChain.reachClamped ? ' · цель вне досягаемости (упор в длину звеньев)' : ''}`,
        `Two-Bone IK: arms ${closedChain.armsSolved} · legs ${closedChain.legsSolved} · residual ${closedChain.residualCm.toFixed(1)} cm${closedChain.reachClamped ? ' · target out of reach (limited by limb length)' : ''}`,
      )
    : closedChainOn
      ? L('Two-Bone IK: не применяется на этом кадре (недостаточно точек или вне области действия правки)')
      : L('Two-Bone IK выключена');

  return (
    <section
      className="bv-whatif"
      data-testid="whatif-panel"
      data-feasible={result.feasible ? 'true' : 'false'}
      aria-label={L('Правка техники What-If: факт → правка (модельная 2D-оценка, не диагноз)')}
    >
      {/* ── Сводка «Факт → Правка» ── */}
      <div className="bv-whatif-card bv-whatif-head">
        <div className="bv-whatif-head-row">
          <span className="bv-chip bv-chip--amber bv-whatif-badge">{L('Факт → Правка')}</span>
          <span className="bv-whatif-count" data-testid="whatif-edit-count">
            {L('Правок:')} {result.editCount}
          </span>
          <span className="bv-chip bv-chip--cyan">
            {result.scope === 'frame'
              ? L(`кадр ${frameIndex + 1}/${totalFrames}`, `frame ${frameIndex + 1}/${totalFrames}`)
              : result.scope === 'phase'
                ? L(`фаза · вес ${result.weight.toFixed(2)}`, `phase · weight ${result.weight.toFixed(2)}`)
                : L('весь подход')}
          </span>
          <span
            className={live3dSynced ? 'bv-whatif-sync-badge bv-whatif-sync-badge--on' : 'bv-whatif-sync-badge'}
            data-testid="whatif-live3d-badge"
            title={whatifUiEn(
              locale,
              'Доступно во вкладке «3D Split-Screen» — правки углов мгновенно вращают 3D Ghost и обновляют Heatmap.',
            )}
          >
            <i aria-hidden="true" />
            {whatifUiEn(locale, live3dSynced ? '3D Ghost синхр.' : '3D Split-Screen готов')}
          </span>
        </div>
        <div className="bv-whatif-exercise">
          {exerciseName} · {L('кадр')} {frameIndex + 1}/{totalFrames} · {result.schema}
        </div>
        <div className="bv-whatif-summary" data-testid="whatif-summary">
          {whatifSummaryEn(locale, result.summaryRu)}
        </div>
        <div className="bv-whatif-note" data-testid="whatif-note">
          {whatifNoteEn(locale, result.noteRu)}
        </div>
        {result.romClamped.length > 0 && (
          <div className="bv-whatif-rom" data-testid="whatif-rom-clamp" role="status">
            {L(
              `⚠ ROM-ограничение: ${result.romClamped.join(', ')} — правка ограничена анатомическим диапазоном сустава.`,
              `⚠ ROM limit: ${result.romClamped.join(', ')} — the edit is limited by the joint's anatomical range.`,
            )}
          </div>
        )}
      </div>

      {/* ── Действия: undo/redo/reset, охват, экспорт, ориентир ── */}
      <div className="bv-whatif-card">
        <div className="bv-whatif-actions">
          <button
            type="button"
            className="bv-whatif-btn bv-whatif-btn--ghost"
            data-testid="whatif-undo"
            disabled={!canUndo}
            onClick={onUndo}
          >
            {L('↶ Отменить')}
          </button>
          <button
            type="button"
            className="bv-whatif-btn bv-whatif-btn--ghost"
            data-testid="whatif-redo"
            disabled={!canRedo}
            onClick={onRedo}
          >
            {L('↷ Повторить')}
          </button>
          <button
            type="button"
            className="bv-whatif-btn bv-whatif-btn--ghost"
            data-testid="whatif-reset"
            disabled={!result.edited && !canUndo && !canRedo}
            onClick={onReset}
          >
            {L('⟲ Сбросить к факту')}
          </button>
        </div>

        <div className="bv-whatif-scopes" role="group" aria-label={L('Охват правки (Gaussian blending)')}>
          {SCOPES.map((s) => (
            <button
              key={s.id}
              type="button"
              className={scope === s.id ? 'bv-whatif-scope bv-whatif-scope--on' : 'bv-whatif-scope'}
              data-testid={`whatif-scope-${s.id}`}
              aria-pressed={scope === s.id}
              onClick={() => onScope(s.id)}
            >
              {whatifUiEn(locale, s.label)}
            </button>
          ))}
        </div>

        <div className="bv-whatif-ik">
          <button
            type="button"
            className="bv-whatif-btn bv-whatif-btn--ghost bv-whatif-toggle"
            data-testid="whatif-closed-chain"
            aria-pressed={closedChainOn}
            aria-label={L(
              'Замкнутая цепь (Two-Bone IK): кисти на грифе, стопы на полу — длины звеньев сохраняются; правки ТБС/колена/стопы пересчитываются IK',
            )}
            onClick={() => onChange({ ...edits, closedChainIk: !closedChainOn })}
          >
            {L('Замкнутая цепь (Two-Bone IK)')}
          </button>
          <div className="bv-whatif-hint">
            {L(
              'кисти на грифе, стопы на полу — длины звеньев сохраняются; правки ТБС/колена/стопы в 2D пересчитываются IK к опорной стопе (могут нейтрализоваться — используйте постановку/сдвиг таза)',
            )}
          </div>
          <div className="bv-whatif-sub" data-testid="whatif-ik-info" role="status" aria-live="polite">
            {ikInfo}
          </div>
        </div>

        <div className="bv-whatif-presets" role="group" aria-label={L('Пресеты правки техники')}>
          {presets.map((p) => {
            const pLabel = whatifUiEn(locale, p.labelRu);
            const pDesc = whatifUiEn(locale, p.descriptionRu);
            return (
              <button
                key={p.id}
                type="button"
                className="bv-whatif-preset"
                data-testid={`whatif-preset-${p.id}`}
                title={pDesc}
                aria-label={`${pLabel} — ${pDesc}`}
                onClick={() => onPreset(p.id)}
              >
                {pLabel}
              </button>
            );
          })}
        </div>

        <div className="bv-whatif-actions">
          <button
            type="button"
            className="bv-whatif-btn bv-whatif-btn--accent"
            data-testid="whatif-export-json"
            disabled={!canSave}
            onClick={onExportJson}
          >
            {L('⬇ Экспорт JSON (ориентир)')}
          </button>
          <button
            type="button"
            className="bv-whatif-btn bv-whatif-btn--ok"
            data-testid="whatif-save-cue"
            disabled={!canSave}
            onClick={onSaveCue}
          >
            {L('★ Сохранить как целевой ориентир')}
          </button>
        </div>
        <div className="bv-whatif-cue-status" data-testid="whatif-cue-status" role="status" aria-live="polite">
          {cueStatus}
        </div>
      </div>

      {/* ── Быстрые кнопки ± для всех ключевых регионов (дубль drag-хэндлов сцены) ── */}
      <div className="bv-whatif-card">
        <div className="bv-whatif-card-title">{whatifUiEn(locale, 'Ключевые регионы · быстрый сдвиг')}</div>
        <div className="bv-whatif-nudges" role="group" aria-label={L('Быстрая правка суставов')}>
          {QUICK_NUDGES.map((q) => {
            const lim = limitsOf(q.param);
            const value = edits[q.param];
            const qLabel = whatifUiEn(locale, q.label);
            const def = PARAMS.find((p) => p.key === q.param) as ParamDef;
            const unitTxt = biomechT(locale, q.unit);
            const edited = isParamEdited(def, value);
            const pct = sliderPercent(q.param, value);
            const zeroPct = sliderPercent(q.param, 0);
            const leftPct = Math.min(pct, zeroPct);
            const widthPct = Math.abs(pct - zeroPct);
            return (
              <div
                key={q.id}
                className={edited ? 'bv-whatif-nudge bv-whatif-nudge--edited' : 'bv-whatif-nudge'}
                data-edited={edited ? 'true' : 'false'}
              >
                <span className="bv-whatif-nudge-label">
                  <span>{qLabel}</span>
                  <b>{fmtParamValue(def, value, locale)}</b>
                </span>
                <div className="bv-whatif-nudge-track" aria-hidden="true">
                  <span className="bv-whatif-nudge-zero" style={{ left: `${zeroPct.toFixed(1)}%` }} />
                  <span
                    className="bv-whatif-nudge-fill"
                    style={{ left: `${leftPct.toFixed(1)}%`, width: `${widthPct.toFixed(1)}%` }}
                  />
                </div>
                <div className="bv-whatif-nudge-btns">
                  <button
                    type="button"
                    className="bv-whatif-btn bv-whatif-btn--ghost bv-whatif-step"
                    data-testid={`whatif-nudge-${q.id}-minus`}
                    aria-label={L(
                      `${q.label}: уменьшить на ${q.step}${q.unit}`,
                      `${qLabel}: decrease by ${q.step} ${unitTxt}`,
                    )}
                    disabled={value <= lim[0]}
                    onClick={() => onNudge(q.param, -q.step)}
                  >
                    −{q.step}
                    {q.unit === '°' ? '°' : ''}
                  </button>
                  <button
                    type="button"
                    className="bv-whatif-btn bv-whatif-btn--amber bv-whatif-step"
                    data-testid={`whatif-nudge-${q.id}-plus`}
                    aria-label={L(
                      `${q.label}: увеличить на ${q.step}${q.unit}`,
                      `${qLabel}: increase by ${q.step} ${unitTxt}`,
                    )}
                    disabled={value >= lim[1]}
                    onClick={() => onNudge(q.param, q.step)}
                  >
                    +{q.step}
                    {q.unit === '°' ? '°' : ''}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="bv-whatif-hint">
          {whatifUiEn(
            locale,
            'Хэндлы всех суставов (плечо/локоть/кисть/ТБС/колено/голеностоп), корпуса, грифа и узлов сплайна на сцене перетаскиваются мышью или касанием; дуга и лупа 2× показывают точный угол в реальном времени.',
          )}
        </div>
      </div>

      {/* ── Диагностика утечек кинетической цепи (опционально) ── */}
      {kineticChainLeaks && kineticChainLeaks.length > 0 && (
        <section className="bv-whatif-card bv-whatif-leaks" data-testid="whatif-kinetic-leaks">
          <div className="bv-whatif-card-title">{whatifUiEn(locale, 'Диагностика кинетической цепи')}</div>
          <div className="bv-whatif-leak-list">
            {kineticChainLeaks.map((lk) => (
              <div key={lk.id} className={`bv-whatif-leak bv-whatif-leak--${lk.severity}`}>
                <b>{locale === 'en' ? lk.rootCauseEn : lk.rootCauseRu}</b>
                {(locale === 'en' ? lk.chainEn : lk.chainRu) && (
                  <span className="bv-whatif-leak-chain">{locale === 'en' ? lk.chainEn : lk.chainRu}</span>
                )}
                {(locale === 'en' ? lk.cueEn : lk.cueRu) && (
                  <span className="bv-whatif-leak-cue">→ {locale === 'en' ? lk.cueEn : lk.cueRu}</span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── Зоны ROM: Bottom / Mid / Top (от @video-engine) ── */}
      {romZones && (
        <section className="bv-whatif-card bv-whatif-rom-zones" data-testid="whatif-rom-zones">
          <div className="bv-whatif-card-title">{whatifUiEn(locale, 'Зоны ROM · распределение нагрузки')}</div>
          <div className="bv-whatif-rom-legend" aria-hidden="true">
            <span className="bv-whatif-rom-key bv-whatif-rom-key--bottom">{whatifUiEn(locale, 'Низ (0–33%)')}</span>
            <span className="bv-whatif-rom-key bv-whatif-rom-key--mid">{whatifUiEn(locale, 'Середина (34–66%)')}</span>
            <span className="bv-whatif-rom-key bv-whatif-rom-key--top">{whatifUiEn(locale, 'Верх (67–100%)')}</span>
          </div>
          <div className="bv-whatif-rom-grid">
            {Object.keys({ ...romZones.bottom, ...romZones.mid, ...romZones.top })
              .map((bundleId) => ({
                bundleId,
                b: romZones.bottom[bundleId] ?? 0,
                m: romZones.mid[bundleId] ?? 0,
                t: romZones.top[bundleId] ?? 0,
                peak: Math.max(
                  romZones.bottom[bundleId] ?? 0,
                  romZones.mid[bundleId] ?? 0,
                  romZones.top[bundleId] ?? 0,
                ),
              }))
              .sort((a, b) => b.peak - a.peak)
              .slice(0, 6)
              .map((row) => {
                const match = result.muscles.find((x) => x.bundleId === row.bundleId);
                const label = match ? whatifMuscleNameEn(locale, match.nameRu) : row.bundleId;
                const scaleMax = Math.max(1, row.b, row.m, row.t);
                return (
                  <div key={row.bundleId} className="bv-whatif-rom-row">
                    <div className="bv-whatif-rom-name">{label}</div>
                    <div className="bv-whatif-rom-bars">
                      <div className="bv-whatif-rom-bar">
                        <span
                          className="bv-whatif-rom-fill bv-whatif-rom-fill--bottom"
                          style={{ width: `${Math.min(100, (row.b / scaleMax) * 100).toFixed(1)}%` }}
                        />
                        <em>{row.b.toFixed(1)}%</em>
                      </div>
                      <div className="bv-whatif-rom-bar">
                        <span
                          className="bv-whatif-rom-fill bv-whatif-rom-fill--mid"
                          style={{ width: `${Math.min(100, (row.m / scaleMax) * 100).toFixed(1)}%` }}
                        />
                        <em>{row.m.toFixed(1)}%</em>
                      </div>
                      <div className="bv-whatif-rom-bar">
                        <span
                          className="bv-whatif-rom-fill bv-whatif-rom-fill--top"
                          style={{ width: `${Math.min(100, (row.t / scaleMax) * 100).toFixed(1)}%` }}
                        />
                        <em>{row.t.toFixed(1)}%</em>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </section>
      )}

      {/* ── Группы слайдеров ── */}
      {GROUP_ORDER.map((group) => {
        const defs = PARAMS.filter((p) => p.group === group);
        return (
          <section key={group} className="bv-whatif-card">
            <div className="bv-whatif-card-title">{whatifUiEn(locale, GROUP_TITLE[group])}</div>
            <div className="bv-whatif-rows">
              {defs.map((def) => {
                const lim = limitsOf(def.key);
                const value = edits[def.key];
                const inputId = `${baseId}-${def.key}`;
                const atMin = value <= lim[0];
                const atMax = value >= lim[1];
                const defLabel = whatifUiEn(locale, def.label);
                const edited = isParamEdited(def, value);
                return (
                  <div
                    key={def.key}
                    className={edited ? 'bv-whatif-row bv-whatif-row--edited' : 'bv-whatif-row'}
                    data-edited={edited ? 'true' : 'false'}
                  >
                    <div className="bv-whatif-row-head">
                      <label className="bv-whatif-row-label" htmlFor={inputId}>
                        {defLabel}
                      </label>
                      <span className="bv-whatif-row-val" data-testid={`whatif-val-${def.key}`}>
                        {fmtParamValue(def, value, locale)}
                      </span>
                    </div>
                    <div className="bv-whatif-row-ctl">
                      <button
                        type="button"
                        className="bv-whatif-step"
                        data-testid={`whatif-minus-${def.key}`}
                        aria-label={L(`${def.label}: уменьшить на ${def.step}`, `${defLabel}: decrease by ${def.step}`)}
                        disabled={atMin}
                        onClick={() => onNudge(def.key, -def.step)}
                      >
                        −
                      </button>
                      <input
                        id={inputId}
                        type="range"
                        className="bv-whatif-range"
                        data-testid={`whatif-range-${def.key}`}
                        min={lim[0]}
                        max={lim[1]}
                        step={def.step}
                        value={Number.isFinite(value) ? value : 0}
                        aria-label={defLabel}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (!Number.isFinite(v)) return;
                          onChange(withNumericEdit(edits, def.key, v));
                        }}
                      />
                      <button
                        type="button"
                        className="bv-whatif-step"
                        data-testid={`whatif-plus-${def.key}`}
                        aria-label={L(`${def.label}: увеличить на ${def.step}`, `${defLabel}: increase by ${def.step}`)}
                        disabled={atMax}
                        onClick={() => onNudge(def.key, def.step)}
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {/* ── Траектория грифа: 3 узла сплайна dx/dy ── */}
      <section className="bv-whatif-card">
        <div className="bv-whatif-card-title">{whatifUiEn(locale, 'Траектория грифа · сплайн 3 узла')}</div>
        <div className="bv-whatif-sub">
          {whatifUiEn(
            locale,
            'Смещение грифа от факта в см: +dx вправо по кадру, +dy вверх; узлы привязаны к фазе повтора (Catmull-Rom).',
          )}
        </div>
        <div className="bv-whatif-actions">
          <button
            type="button"
            className="bv-whatif-btn bv-whatif-btn--ghost"
            data-testid="whatif-barpath-reset"
            onClick={() => onChange({ ...edits, barPathNodes: defaultBarPathNodes() })}
          >
            {whatifUiEn(locale, 'Сплайн: сброс (3 узла)')}
          </button>
          <button
            type="button"
            className="bv-whatif-btn bv-whatif-btn--ghost"
            data-testid="whatif-barpath-clear"
            onClick={() => onChange({ ...edits, barPathNodes: null })}
          >
            {whatifUiEn(locale, 'Убрать сплайн')}
          </button>
        </div>
        {BAR_NODE_SLOTS.map((slot) => {
          const node = barNodes[slot];
          const lim = WHATIF_LIMITS.barNodeCm as readonly [number, number];
          const title = L(
            `Узел ${slot + 1} · ${Math.round(node.phasePct)}% фазы`,
            `Node ${slot + 1} · ${Math.round(node.phasePct)}% phase`,
          );
          return (
            <div key={slot} className="bv-whatif-bar-node">
              <div className="bv-whatif-bar-node-title">{title}</div>
              {(['dxCm', 'dyCm'] as const).map((field) => {
                const value = node[field];
                const axis = field === 'dxCm' ? 'dx' : 'dy';
                const key = `barNode${slot}-${axis}`;
                const inputId = `${baseId}-${key}`;
                const label = L(
                  `Узел ${slot + 1} ${axis === 'dx' ? 'dx (вправо)' : 'dy (вверх)'}`,
                  `Node ${slot + 1} ${axis === 'dx' ? 'dx (right)' : 'dy (up)'}`,
                );
                return (
                  <div key={key} className="bv-whatif-row">
                    <div className="bv-whatif-row-head">
                      <label className="bv-whatif-row-label" htmlFor={inputId}>
                        {label}
                      </label>
                      <span className="bv-whatif-row-val" data-testid={`whatif-val-${key}`}>
                        {signed(value, 1)} {whatifUiEn(locale, 'см')}
                      </span>
                    </div>
                    <div className="bv-whatif-row-ctl">
                      <button
                        type="button"
                        className="bv-whatif-step"
                        data-testid={`whatif-minus-${key}`}
                        aria-label={L(`${label}: уменьшить`, `${label}: decrease`)}
                        disabled={value <= lim[0]}
                        onClick={() => onChange(withBarNodeEdit(edits, slot, field, Math.max(lim[0], value - 1)))}
                      >
                        −
                      </button>
                      <input
                        id={inputId}
                        type="range"
                        className="bv-whatif-range"
                        data-testid={`whatif-range-${key}`}
                        min={lim[0]}
                        max={lim[1]}
                        step={1}
                        value={Number.isFinite(value) ? value : 0}
                        aria-label={label}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (!Number.isFinite(v)) return;
                          onChange(withBarNodeEdit(edits, slot, field, v));
                        }}
                      />
                      <button
                        type="button"
                        className="bv-whatif-step"
                        data-testid={`whatif-plus-${key}`}
                        aria-label={L(`${label}: увеличить`, `${label}: increase`)}
                        disabled={value >= lim[1]}
                        onClick={() => onChange(withBarNodeEdit(edits, slot, field, Math.min(lim[1], value + 1)))}
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </section>

      {/* ── MuscleDeltaList: топ-4 и полная таблица ── */}
      <section className="bv-whatif-card">
        <div className="bv-whatif-card-title bv-whatif-card-title--split">
          <span>{L('Пучки · факт → правка')}</span>
          {result.muscles.length > 0 && (
            <button
              type="button"
              className="bv-whatif-btn bv-whatif-btn--ghost bv-whatif-toggle"
              data-testid="whatif-show-all"
              aria-expanded={showAllMuscles}
              onClick={onToggleAll}
            >
              {showAllMuscles
                ? L(`Свернуть (${result.muscles.length})`, `Collapse (${result.muscles.length})`)
                : L(`Все пучки (${result.muscles.length})`, `All bundles (${result.muscles.length})`)}
            </button>
          )}
        </div>
        {result.muscles.length === 0 ? (
          <div className="bv-whatif-none" data-testid="whatif-no-data">
            {L(
              'Нет данных по пучкам: на кадре недостаточно видимых точек позы (нужно ≥20 точек MediaPipe) — числа не выдумываются.',
            )}
          </div>
        ) : (
          <>
            <div className="bv-whatif-muscles" data-testid="whatif-top-muscles">
              {result.topMuscles.map((m) => (
                <MuscleRow key={m.bundleId} row={m} maxPct={maxPct} testId={`whatif-muscle-row-${m.bundleId}`} />
              ))}
            </div>
            {showAllMuscles && (
              <div className="bv-whatif-table-wrap">
                <table className="bv-whatif-table" data-testid="whatif-muscle-table">
                  <caption className="bv-whatif-caption">
                    {L(
                      `Все пучки (${result.muscles.length}) · доли Σ = 100%, Н·м — модельный статический момент`,
                      `All bundles (${result.muscles.length}) · shares Σ = 100%, N·m — model static moment`,
                    )}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">{L('Пучок')}</th>
                      <th scope="col">{L('Было, %')}</th>
                      <th scope="col">{L('Стало, %')}</th>
                      <th scope="col">{L('Δ, п.п.')}</th>
                      <th scope="col">{L('Δ, Н·м')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.muscles.map((m) => (
                      <tr key={m.bundleId} data-testid={`whatif-muscle-all-row-${m.bundleId}`}>
                        <td>
                          {whatifMuscleNameEn(locale, m.nameRu)}
                          <span className="bv-whatif-muted"> · {whatifGroupEn(locale, m.groupRu)}</span>
                        </td>
                        <td>{m.beforePct.toFixed(1)}</td>
                        <td>{m.afterPct.toFixed(1)}</td>
                        <td>{fmtSigned1(m.deltaPct)}</td>
                        <td>{fmtSigned1(m.deltaNm)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="bv-whatif-hint">
              {whatifUiEn(
                locale,
                'Доли — относительный вклад пучков (Σ = 100.0%); Н·м — модельный вклад статического момента силы тяжести, не измерение на человеке.',
              )}
            </div>
          </>
        )}
      </section>

      {/* ── ErrorDiff: снятые и новые ошибки по единым порогам ── */}
      <section className="bv-whatif-card">
        <div className="bv-whatif-card-title">{L('ErrorDiff · ошибки по порогам')}</div>
        <div className="bv-whatif-errors">
          {result.errors.resolved.length > 0 && (
            <div className="bv-whatif-error-group" data-testid="whatif-resolved">
              <div className="bv-whatif-sub">{L('Снято правкой')}</div>
              {result.errors.resolved.map((e) => (
                <div
                  key={e.code}
                  className="bv-whatif-error-badge bv-whatif-error-badge--ok"
                  data-testid={`whatif-resolved-${e.code}`}
                >
                  <b>
                    {L('Устранено:')} {whatifErrorLabelEn(locale, e.labelRu)}
                  </b>
                  <span>
                    {fmtSigned1(e.factValue)} → {fmtSigned1(e.editedValue)} · {L('порог')}{' '}
                    {whatifErrorThresholdEn(locale, e.thresholdRu)}
                  </span>
                </div>
              ))}
            </div>
          )}
          {result.errors.introduced.length > 0 && (
            <div className="bv-whatif-error-group" data-testid="whatif-introduced">
              <div className="bv-whatif-sub">{L('Новые ошибки / риски')}</div>
              {result.errors.introduced.map((e) => (
                <div
                  key={e.code}
                  className="bv-whatif-error-badge bv-whatif-error-badge--bad"
                  data-testid={`whatif-introduced-${e.code}`}
                >
                  <b>
                    {L('Новая ошибка:')} {whatifErrorLabelEn(locale, e.labelRu)}
                  </b>
                  <span>
                    {fmtSigned1(e.factValue)} → {fmtSigned1(e.editedValue)} · {L('порог')}{' '}
                    {whatifErrorThresholdEn(locale, e.thresholdRu)}
                  </span>
                </div>
              ))}
            </div>
          )}
          {result.errors.resolved.length === 0 && result.errors.introduced.length === 0 && (
            <div className="bv-whatif-none" data-testid="whatif-errors-none">
              {result.editCount === 0
                ? L('Правок нет — ErrorDiff не активен: ошибки факта и правки совпадают.')
                : L(
                    `ErrorDiff: снятых или новых ошибок нет (активных на факте: ${result.errors.activeFact.length}, после правки: ${result.errors.activeEdited.length}).`,
                    `ErrorDiff: no resolved or new errors (active on fact: ${result.errors.activeFact.length}, after edit: ${result.errors.activeEdited.length}).`,
                  )}
            </div>
          )}
        </div>
      </section>

      {/* ── Моменты суставов (топ-6 по |Δ|) ── */}
      <section className="bv-whatif-card">
        <div className="bv-whatif-card-title">{L('Моменты суставов · факт → правка (топ-6 по |Δ|)')}</div>
        <div className="bv-whatif-table-wrap" data-testid="whatif-joint-moments">
          {topJoints.length === 0 ? (
            <div className="bv-whatif-none">
              {L('Нет данных по моментам суставов на кадре — числа не выдумываются.')}
            </div>
          ) : (
            <table className="bv-whatif-table">
              <thead>
                <tr>
                  <th scope="col">{L('Сустав')}</th>
                  <th scope="col">{L('Факт, Н·м')}</th>
                  <th scope="col">{L('Правка, Н·м')}</th>
                  <th scope="col">{L('Δ, Н·м')}</th>
                </tr>
              </thead>
              <tbody>
                {topJoints.map((j) => (
                  <tr key={`${j.joint}-${j.side}`} data-testid={`whatif-joint-row-${j.joint}-${j.side}`}>
                    <td>
                      {L(JOINT_RU[j.joint] ?? j.joint)}
                      {j.side !== 'BILATERAL' ? ` · ${L(SIDE_RU[j.side] ?? j.side)}` : ''}
                    </td>
                    <td>{fmtNum1(j.momentFactNm)}</td>
                    <td>{fmtNum1(j.momentEditedNm)}</td>
                    <td>{fmtSigned1(j.deltaNm)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* ── Параметры повтора ── */}
      <section className="bv-whatif-card">
        <div className="bv-whatif-card-title">{L('Параметры повтора')}</div>
        <div className="bv-whatif-params" data-testid="whatif-parameters">
          <div>
            <span>{L('Вес грифа')}</span>
            <b>
              {fmtNum1(result.parameters.barWeightKg)} {L('кг')}
            </b>
          </div>
          <div>
            <span>{L('Хват')}</span>
            <b>×{result.parameters.gripWidthRatio.toFixed(2)}</b>
          </div>
          <div>
            <span>{L('Скамья')}</span>
            <b>{Math.round(result.parameters.benchAngleDeg)}°</b>
          </div>
          <div>
            <span>{L('Темп')}</span>
            <b>
              {fmtNum1(result.parameters.tempoSec)} {L('с')}
            </b>
          </div>
          <div>
            <span>{L('Пауза')}</span>
            <b>
              {fmtNum1(result.parameters.pauseSec)} {L('с')}
            </b>
          </div>
          <div>
            <span>TUT</span>
            <b>
              {fmtNum1(result.parameters.timeUnderTensionSec)} {L('с')}
            </b>
          </div>
          <div>
            <span>ROM</span>
            <b>{Math.round(result.parameters.romPct)}%</b>
          </div>
          <div>
            <span>{L('Смещение грифа')}</span>
            <b>
              {signed(result.parameters.barOffsetCm.x, 1)} / {signed(result.parameters.barOffsetCm.y, 1)} {L('см')}
            </b>
          </div>
        </div>
        <div className="bv-whatif-note" data-testid="whatif-params-note">
          {whatifParamsNoteEn(locale, result.parameters.noteRu)}
        </div>
      </section>

      {/* ── Справочник SportsReflector (ориентир; не влияет на расчёт What-If) ── */}
      {exerciseSlug ? <BiomechanicsSportsReflectorAdvisory exerciseSlug={exerciseSlug} /> : null}
    </section>
  );
};

export default BiomechanicsVideoWhatIfPanel;
