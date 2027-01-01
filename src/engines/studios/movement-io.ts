/**
 * movement-io.ts — JT W12: импорт результатов OpenCap (TRC/MOT/CSV/JSON) и экспорт
 * OpenSim-совместимых TRC/MOT + CSV/JSON (SX-03, SX-04).
 *
 * Форматы:
 *  - TRC (Motion Analysis): маркеры-точки, строки кадров (Frame#, Time, X Y Z ...);
 *  - MOT (.mot, OpenSim): таблица «время + углы/координаты» (inDegrees=yes);
 *  - CSV: время + углы (колонки knee_l/knee_r/trunk_lean и синонимы);
 *  - JSON: наш `movement-analysis` v1 (summary + curves).
 * Битые файлы → понятная ошибка (`MovementIoError`), без исключений «в никуда».
 */
import type { MovementAnalysis } from './movement-analysis.engine';
import type { MovementResultJson } from './movement-analysis.engine';
import { segmentReps, type MovementFrameAngles } from './movement-analysis.engine';
import type { MovementModeProfile } from '../../data/studios/movement-profiles';

export class MovementIoError extends Error {
  code: 'empty' | 'format' | 'no_columns' | 'no_rows' | 'invalid_json';
  constructor(code: MovementIoError['code'], message: string) {
    super(message);
    this.name = 'MovementIoError';
    this.code = code;
  }
}

/** Маркеры landmarks для экспорта TRC (33 точки MediaPipe Pose). */
export const LANDMARK_MARKERS = [
  'NOSE',
  'L_EYE_INNER',
  'L_EYE',
  'L_EYE_OUTER',
  'R_EYE_INNER',
  'R_EYE',
  'R_EYE_OUTER',
  'L_EAR',
  'R_EAR',
  'MOUTH_LEFT',
  'MOUTH_RIGHT',
  'L_SHOULDER',
  'R_SHOULDER',
  'L_ELBOW',
  'R_ELBOW',
  'L_WRIST',
  'R_WRIST',
  'L_PINKY',
  'R_PINKY',
  'L_INDEX',
  'R_INDEX',
  'L_THUMB',
  'R_THUMB',
  'L_HIP',
  'R_HIP',
  'L_KNEE',
  'R_KNEE',
  'L_ANKLE',
  'R_ANKLE',
  'L_HEEL',
  'R_HEEL',
  'L_FOOT_INDEX',
  'R_FOOT_INDEX',
] as const;

export interface TrcData {
  dataRate: number;
  frames: Array<{ frame: number; t: number; markers: Record<string, [number, number, number]> }>;
  markers: string[];
}

/** Разбор TRC. Пустой/битый файл → MovementIoError. */
export function parseTrc(text: string): TrcData {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 5) throw new MovementIoError('empty', 'TRC: файл пуст или слишком короткий');
  // Стандарт TRC: 1) PathFileType, 2) имена полей, 3) значения полей (DataRate CameraRate ...),
  // 4) Frame# Time X1 Y1 Z1 ..., 5) имена маркеров, далее строки данных.
  const meta = lines[2].split(/\s+/);
  const dataRate = Number(meta[0]) || 100;
  const numMarkers = Number(meta[3]) || 0;
  const header = lines[3].split(/\s+/);
  const markerNames = lines[4]
    .split(/\t/)
    .map((s) => s.trim())
    .filter(Boolean);
  // Иногда имена разделены пробелами (2 колонки Frame#, Time + маркеры)
  let names = markerNames;
  if (numMarkers > 0 && names.length < numMarkers) {
    names = lines[4].split(/\s+/).filter(Boolean);
  }
  if (!names.length || numMarkers === 0) {
    names = [];
    for (let i = 1; i <= Math.floor((header.length - 2) / 3); i += 1) names.push(`M${i}`);
  }
  if (header.length < 5) throw new MovementIoError('format', 'TRC: нет колонок данных');
  const frames: TrcData['frames'] = [];
  for (const line of lines.slice(5)) {
    const parts = line.split(/\s+/);
    if (parts.length < 4) continue;
    const frame = Number(parts[0]);
    const t = Number(parts[1]);
    if (!Number.isFinite(frame) || !Number.isFinite(t)) continue;
    const markers: Record<string, [number, number, number]> = {};
    for (let i = 0; i < names.length; i += 1) {
      const base = 2 + i * 3;
      const x = Number(parts[base]);
      const y = Number(parts[base + 1]);
      const z = Number(parts[base + 2]);
      if ([x, y, z].every((v) => Number.isFinite(v))) markers[names[i]] = [x, y, z];
    }
    frames.push({ frame, t, markers });
  }
  if (frames.length === 0) throw new MovementIoError('no_rows', 'TRC: нет строк кадров');
  return { dataRate, frames, markers: names };
}

/** Экспорт landmarks-кадров в TRC (маркеры LANDMARK_MARKERS, координаты как в позе, z — вперёд). */
export function buildTrc(
  frames: Array<{ t: number; landmarks: Array<{ x: number; y: number; z?: number } | undefined> }>,
  dataRate = 10,
): string {
  if (!frames.length) throw new MovementIoError('no_rows', 'TRC-экспорт: нет кадров');
  const header = [
    'PathFileType\t4\t(X/Y/Z)\tmovement-export.trc',
    `DataRate\tCameraRate\tNumFrames\tNumMarkers\tUnits\tOrigDataRate\tOrigDataStartFrame\tOrigNumFrames`,
    `${dataRate}\t${dataRate}\t${frames.length}\t${LANDMARK_MARKERS.length}\tm\ts${dataRate}\t1\t${frames.length}`,
    `Frame#\tTime\t${LANDMARK_MARKERS.map((_, i) => `X${i + 1}\tY${i + 1}\tZ${i + 1}`).join('\t')}`,
    `\t\t${LANDMARK_MARKERS.join('\t\t\t')}`,
  ];
  const rows = frames.map((f, idx) => {
    const vals: string[] = [];
    for (let i = 0; i < LANDMARK_MARKERS.length; i += 1) {
      const p = f.landmarks[i];
      if (p) vals.push(p.x.toFixed(4), p.y.toFixed(4), (p.z ?? 0).toFixed(4));
      else vals.push('0.0000', '0.0000', '0.0000');
    }
    return `${idx + 1}\t${f.t.toFixed(4)}\t${vals.join('\t')}`;
  });
  return `${header.join('\n')}\n${rows.join('\n')}\n`;
}

export interface MotData {
  columns: string[];
  units: Record<string, string>;
  rows: Array<{ t: number; values: Record<string, number> }>;
}

/** Разбор .mot (OpenSim): заголовок до endheader, затем строка колонок и числовые строки. */
export function parseMot(text: string): MotData {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (!lines.length) throw new MovementIoError('empty', 'MOT: файл пуст');
  const endIdx = lines.findIndex((l) => /^endheader$/i.test(l));
  if (endIdx < 0) throw new MovementIoError('format', 'MOT: нет строки endheader');
  const metaLines = lines.slice(0, endIdx);
  const units: Record<string, string> = {};
  for (const ml of metaLines) {
    const m = /inDegrees\s*=\s*(\w+)/i.exec(ml);
    if (m) units._inDegrees = m[1];
  }
  if (lines.length < endIdx + 3) throw new MovementIoError('no_rows', 'MOT: нет данных после endheader');
  const columns = lines[endIdx + 1].split(/\s+/);
  if (columns.length < 2) throw new MovementIoError('no_columns', 'MOT: меньше двух колонок');
  const rows: MotData['rows'] = [];
  for (const line of lines.slice(endIdx + 2)) {
    const parts = line.split(/\s+/).map(Number);
    if (parts.length < 2 || parts.some((v) => !Number.isFinite(v))) continue;
    const values: Record<string, number> = {};
    for (let i = 1; i < columns.length && i < parts.length; i += 1) values[columns[i]] = parts[i];
    rows.push({ t: parts[0], values });
  }
  if (!rows.length) throw new MovementIoError('no_rows', 'MOT: нет числовых строк');
  return { columns, units, rows };
}

export interface ImportedCurves {
  kind: 'trc' | 'mot' | 'csv' | 'json';
  source: string;
  t: number[];
  kneeL: Array<number | null>;
  kneeR: Array<number | null>;
  trunkLean: Array<number | null>;
  /** Для TRC — имена маркеров и число кадров. */
  markers?: string[];
  pointsNote?: string;
}

export interface ImportedMovementSummary {
  frames: number;
  durationSec: number;
  kneeMinDeg: number | null;
  kneeRomDeg: number | null;
  trunkLeanMaxDeg: number | null;
  symmetryDeltaDeg: number | null;
  repCount: number | null;
  stepCount: number | null;
  cadenceStepsPerMin: number | null;
}

/** Собрать сводку из кривых углов (импорт CSV/MOT/JSON) — сегментация повторов как в движке. */
export function summarizeCurves(curves: ImportedCurves, mode: MovementModeProfile): ImportedMovementSummary {
  const frames: MovementFrameAngles[] = curves.t.map((t, i) => ({
    t,
    kneeL: curves.kneeL[i] ?? null,
    kneeR: curves.kneeR[i] ?? null,
    hipL: null,
    hipR: null,
    ankleL: null,
    ankleR: null,
    trunkLean: curves.trunkLean[i] ?? null,
    pelvicTilt: null,
    kneeInL: null,
    kneeInR: null,
    visibility: 1,
  }));
  const kneeVals: number[] = [];
  let trunkMax: number | null = null;
  let both = 0;
  let deltaSum = 0;
  for (const f of frames) {
    const vals = [f.kneeL, f.kneeR].filter((v): v is number => v != null);
    if (vals.length) kneeVals.push(vals.reduce((s, v) => s + v, 0) / vals.length);
    if (f.trunkLean != null) trunkMax = trunkMax == null ? f.trunkLean : Math.max(trunkMax, f.trunkLean);
    if (f.kneeL != null && f.kneeR != null) {
      both += 1;
      deltaSum += Math.abs(f.kneeL - f.kneeR);
    }
  }
  const round1 = (v: number) => Math.round(v * 10) / 10;
  const kneeMin = kneeVals.length ? round1(Math.min(...kneeVals)) : null;
  const kneeMax = kneeVals.length ? round1(Math.max(...kneeVals)) : null;
  const duration = curves.t.length >= 2 ? Math.round((curves.t[curves.t.length - 1] - curves.t[0]) * 1000) / 1000 : 0;
  const reps =
    curves.kneeL.some((v) => v != null) || curves.kneeR.some((v) => v != null)
      ? segmentReps(frames, mode.id === 'gait' ? { dropDeg: 6, riseDeg: 6, minRomDeg: 12 } : { minRomDeg: 20 })
      : [];
  const isGait = mode.id === 'gait';
  return {
    frames: frames.length,
    durationSec: duration,
    kneeMinDeg: kneeMin,
    kneeRomDeg: kneeMin != null && kneeMax != null ? round1(kneeMax - kneeMin) : null,
    trunkLeanMaxDeg: trunkMax != null ? round1(trunkMax) : null,
    symmetryDeltaDeg: both ? round1(deltaSum / both) : null,
    repCount: !isGait && mode.repBased ? reps.length : null,
    stepCount: isGait ? reps.length : null,
    cadenceStepsPerMin: isGait && reps.length > 0 && duration > 1 ? Math.round((reps.length / duration) * 60) : null,
  };
}

function parseCsvCurves(text: string): {
  t: number[];
  kneeL: Array<number | null>;
  kneeR: Array<number | null>;
  trunkLean: Array<number | null>;
} {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) throw new MovementIoError('empty', 'CSV: файл пуст');
  if (lines.length < 2) throw new MovementIoError('no_rows', 'CSV: нет строк данных');
  const sep = lines[0].includes(';') ? ';' : ',';
  const cols = lines[0].split(sep).map((c) => c.trim().toLowerCase().replace(/^"|"$/g, ''));
  const find = (names: string[]) => cols.findIndex((c) => names.includes(c));
  const tIdx = find(['time', 't', 'time_s', 'time(s)', 'time_sec']);
  const klIdx = find(['knee_l', 'kneel', 'knee_l_deg', 'knee_left', 'left_knee', 'knee_l_angle']);
  const krIdx = find(['knee_r', 'kneer', 'knee_r_deg', 'knee_right', 'right_knee', 'knee_r_angle']);
  const trIdx = find(['trunk_lean', 'trunk', 'trunklean', 'trunk_lean_deg']);
  if (tIdx < 0 || (klIdx < 0 && krIdx < 0 && trIdx < 0)) {
    throw new MovementIoError('no_columns', 'CSV: нужны колонка time и хотя бы один угол (knee_l/knee_r/trunk_lean)');
  }
  const t: number[] = [];
  const kneeL: Array<number | null> = [];
  const kneeR: Array<number | null> = [];
  const trunkLean: Array<number | null> = [];
  for (const line of lines.slice(1)) {
    const parts = line.split(sep).map((p) => Number(p.trim()));
    if (!Number.isFinite(parts[tIdx])) continue;
    t.push(parts[tIdx]);
    kneeL.push(klIdx >= 0 && Number.isFinite(parts[klIdx]) ? parts[klIdx] : null);
    kneeR.push(krIdx >= 0 && Number.isFinite(parts[krIdx]) ? parts[krIdx] : null);
    trunkLean.push(trIdx >= 0 && Number.isFinite(parts[trIdx]) ? parts[trIdx] : null);
  }
  if (!t.length) throw new MovementIoError('no_rows', 'CSV: нет числовых строк');
  return { t, kneeL, kneeR, trunkLean };
}

function curvesFromMot(mot: MotData): {
  t: number[];
  kneeL: Array<number | null>;
  kneeR: Array<number | null>;
  trunkLean: Array<number | null>;
} {
  const col = (re: RegExp) => mot.columns.find((c) => re.test(c));
  const klCol = col(/knee[_\s]?l|knee_left|left_knee|knee_angle_l/i);
  const krCol = col(/knee[_\s]?r|knee_right|right_knee|knee_angle_r/i);
  const trCol = col(/trunk|pelvis_tilt|torso/i);
  if (!klCol && !krCol && !trCol) {
    throw new MovementIoError('no_columns', 'MOT: не найдены колонки углов колена/туловища');
  }
  return {
    t: mot.rows.map((r) => r.t),
    kneeL: mot.rows.map((r) => (klCol && Number.isFinite(r.values[klCol]) ? r.values[klCol] : null)),
    kneeR: mot.rows.map((r) => (krCol && Number.isFinite(r.values[krCol]) ? r.values[krCol] : null)),
    trunkLean: mot.rows.map((r) => (trCol && Number.isFinite(r.values[trCol]) ? r.values[trCol] : null)),
  };
}

/** Импорт файла по имени/расширению (TRC/MOT/CSV/JSON). Ошибки — MovementIoError. */
export function importMovementFile(fileName: string, text: string): ImportedCurves {
  const name = (fileName || '').toLowerCase();
  const body = String(text || '');
  if (!body.trim()) throw new MovementIoError('empty', 'Файл пуст');
  if (name.endsWith('.trc')) {
    const trc = parseTrc(body);
    return {
      kind: 'trc',
      source: fileName,
      t: trc.frames.map((f) => f.t),
      kneeL: trc.frames.map(() => null),
      kneeR: trc.frames.map(() => null),
      trunkLean: trc.frames.map(() => null),
      markers: trc.markers,
      pointsNote: `TRC: ${trc.frames.length} кадров, маркеров: ${trc.markers.length}; углы в TRC не хранятся`,
    };
  }
  if (name.endsWith('.mot')) {
    const mot = parseMot(body);
    const c = curvesFromMot(mot);
    return { kind: 'mot', source: fileName, ...c };
  }
  if (name.endsWith('.json')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      throw new MovementIoError('invalid_json', 'JSON: не удалось разобрать файл');
    }
    const p = parsed as Partial<MovementResultJson> & {
      curves?: Array<{ t: number; kneeL: number | null; kneeR: number | null; trunkLean: number | null }>;
    };
    if (!p || !Array.isArray(p.curves) || p.curves.length === 0) {
      throw new MovementIoError('invalid_json', 'JSON: нет массива curves (ожидается экспорт раздела «Движение»)');
    }
    return {
      kind: 'json',
      source: fileName,
      t: p.curves.map((c) => Number(c.t) || 0),
      kneeL: p.curves.map((c) => (typeof c.kneeL === 'number' ? c.kneeL : null)),
      kneeR: p.curves.map((c) => (typeof c.kneeR === 'number' ? c.kneeR : null)),
      trunkLean: p.curves.map((c) => (typeof c.trunkLean === 'number' ? c.trunkLean : null)),
    };
  }
  if (name.endsWith('.csv')) {
    const c = parseCsvCurves(body);
    return { kind: 'csv', source: fileName, ...c };
  }
  // По содержимому: TRC-заголовок / MOT-заголовок / CSV
  if (/PathFileType/i.test(body)) return importMovementFile('file.trc', body);
  if (/endheader/i.test(body)) return importMovementFile('file.mot', body);
  return importMovementFile('file.csv', body);
}

/** Экспорт MOT (OpenSim): время + углы колена L/R + наклон туловища. */
export function buildMot(analysis: MovementAnalysis): string {
  const frames = analysis.frames;
  if (!frames.length) throw new MovementIoError('no_rows', 'MOT-экспорт: нет кадров');
  const head = [
    'Coordinates',
    'version=1',
    `nRows=${frames.length}`,
    'nColumns=4',
    'inDegrees=yes',
    'endheader',
    'time\tknee_angle_l\tknee_angle_r\ttrunk_lean',
  ];
  const rows = frames.map((f) =>
    [
      f.t.toFixed(4),
      f.kneeL != null ? f.kneeL.toFixed(2) : 'nan',
      f.kneeR != null ? f.kneeR.toFixed(2) : 'nan',
      f.trunkLean != null ? f.trunkLean.toFixed(2) : 'nan',
    ].join('\t'),
  );
  return `${head.join('\n')}\n${rows.join('\n')}\n`;
}

/** Экспорт CSV кривых углов. */
export function buildCurvesCsv(analysis: MovementAnalysis): string {
  const lines = ['time,knee_l,knee_r,trunk_lean'];
  for (const f of analysis.frames) {
    lines.push(
      [
        f.t.toFixed(3),
        f.kneeL != null ? f.kneeL.toFixed(2) : '',
        f.kneeR != null ? f.kneeR.toFixed(2) : '',
        f.trunkLean != null ? f.trunkLean.toFixed(2) : '',
      ].join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}
