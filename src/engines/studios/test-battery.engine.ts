/**
 * test-battery.engine.ts — J-03: батарея суставных тестов, ретесты и L/R-симметрия.
 *
 * Чистый детерминированный движок (без React/UI):
 *  - справочная батарея нейтральных измерений (ROM/см) по 8 суставам;
 *  - хранение результатов в localStorage под `he_joint_test_battery_v1`
 *    (upsert по date+joint+testId+side, сортировка по дате);
 *  - сравнение ретеста: first → latest, delta, pctDelta, direction up/down/flat/no_data;
 *  - симметрия L/R: последняя общая дата (или последние записи по каждой стороне),
 *    diffPct = |L − R| / max(L, R) × 100 (0.1°), note всегда содержит «не диагноз».
 *
 * Тесты — ориентиры для сравнения себя с собой, не диагноз и не норматив.
 *
 * @module test-battery-engine
 */

import { isIsoDate } from '../../core/local-date';
import type { JointIdLike } from './joint-symptom-log.engine';

export type TestSide = 'L' | 'R' | 'bilateral';

export interface JointTestResult {
  date: string;
  joint: JointIdLike;
  testId: string;
  testName?: string;
  value: number;
  unit?: string;
  side?: TestSide;
  note?: string;
}

export interface TestBatteryItem {
  id: string;
  name: string;
  joint: string;
  unit: string;
  description: string;
}

export interface RetestComparison {
  first: JointTestResult | null;
  latest: JointTestResult | null;
  delta: number | null;
  pctDelta: number | null;
  direction: 'up' | 'down' | 'flat' | 'no_data';
  history: JointTestResult[];
}

export interface LrSymmetryResult {
  left: number | null;
  right: number | null;
  diffPct: number | null;
  note: string;
}

export const JOINT_TESTS_KEY = 'he_joint_test_battery_v1';

export const TEST_BATTERY: TestBatteryItem[] = [
  {
    id: 'knee_rom_flexion',
    name: 'Сгибание колена (ROM)',
    joint: 'knee',
    unit: '°',
    description: 'Угол активного сгибания колена, измеряется угломером; ориентир для сравнения себя с собой, не норма.',
  },
  {
    id: 'knee_extension_rom',
    name: 'Разгибание колена (ROM)',
    joint: 'knee',
    unit: '°',
    description: 'Угол разгибания колена (0° — полное разгибание); важна динамика, а не единичное значение.',
  },
  {
    id: 'ankle_knee_to_wall',
    name: 'Колено к стене (дорсифлексия голеностопа)',
    joint: 'ankle',
    unit: 'см',
    description: 'Расстояние от носка до стены при касании коленом стены, пятка на полу; сравнение с прошлым замером.',
  },
  {
    id: 'shoulder_flexion_rom',
    name: 'Сгибание плеча (ROM)',
    joint: 'shoulder',
    unit: '°',
    description: 'Угол подъёма прямой руки вперёд/вверх лёжа на спине; не диагноз, ориентир динамики.',
  },
  {
    id: 'hip_flexion_rom',
    name: 'Сгибание бедра (ROM)',
    joint: 'hip',
    unit: '°',
    description: 'Угол сгибания бедра лёжа на спине с нейтральным тазом; ориентир для сравнения замеров.',
  },
  {
    id: 'spine_toe_touch',
    name: 'Наклон вперёд стоя (toe-touch)',
    joint: 'spine',
    unit: 'см',
    description: 'Расстояние от кончиков пальцев до пола при наклоне вперёд, см; меньше — ближе к полу.',
  },
  {
    id: 'wrist_flexion_rom',
    name: 'Сгибание запястья (ROM)',
    joint: 'wrist',
    unit: '°',
    description: 'Угол сгибания запястья ладонью вверх; ориентир динамики, не норма.',
  },
  {
    id: 'elbow_flexion_rom',
    name: 'Сгибание локтя (ROM)',
    joint: 'elbow',
    unit: '°',
    description: 'Угол сгибания локтя; сравнение с прошлым замером.',
  },
  {
    id: 'neck_rotation_rom',
    name: 'Поворот шеи (ROM)',
    joint: 'neck',
    unit: '°',
    description: 'Угол поворота головы в сторону без наклона; ориентир динамики.',
  },
];

// ═══════════════════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════════════════

const round1 = (v: number): number => Math.round(v * 10) / 10;
const round2 = (v: number): number => Math.round(v * 100) / 100;

const SIDE_RANK: Record<TestSide, number> = { bilateral: 0, L: 1, R: 2 };

function sideKey(side: unknown): TestSide {
  return side === 'L' || side === 'R' || side === 'bilateral' ? side : 'bilateral';
}

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    /* quota / приватный режим / SSR — молча */
  }
}

function readRawArray(key: string): unknown[] {
  const raw = storageGet(key);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function sanitizeTestResult(raw: unknown): JointTestResult | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Partial<JointTestResult>;
  if (typeof r.date !== 'string' || !isIsoDate(r.date)) return null;
  const joint = typeof r.joint === 'string' ? r.joint.trim() : '';
  if (!joint) return null;
  const testId = typeof r.testId === 'string' ? r.testId.trim() : '';
  if (!testId) return null;
  if (typeof r.value !== 'number' || !Number.isFinite(r.value) || r.value < 0) return null;
  if (r.side !== undefined && r.side !== null && r.side !== 'L' && r.side !== 'R' && r.side !== 'bilateral')
    return null;

  const out: JointTestResult = {
    date: r.date,
    joint,
    testId,
    value: r.value,
    side: r.side === undefined || r.side === null ? 'bilateral' : r.side,
  };
  if (typeof r.testName === 'string' && r.testName.trim()) out.testName = r.testName.trim();
  if (typeof r.unit === 'string' && r.unit.trim()) out.unit = r.unit.trim();
  if (typeof r.note === 'string' && r.note.trim()) out.note = r.note.trim().slice(0, 500);
  return out;
}

function sortResults(list: JointTestResult[]): JointTestResult[] {
  return [...list].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.joint.localeCompare(b.joint) ||
      a.testId.localeCompare(b.testId) ||
      SIDE_RANK[sideKey(a.side)] - SIDE_RANK[sideKey(b.side)],
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Storage
// ═══════════════════════════════════════════════════════════════════════════

export function loadTestResults(): JointTestResult[] {
  const byKey = new Map<string, JointTestResult>();
  for (const raw of readRawArray(JOINT_TESTS_KEY)) {
    const clean = sanitizeTestResult(raw);
    if (!clean) continue;
    byKey.set(`${clean.date}|${clean.joint}|${clean.testId}|${clean.side}`, clean);
  }
  return sortResults([...byKey.values()]);
}

/** Upsert результата по date+joint+testId+side; side по умолчанию — 'bilateral'. */
export function saveTestResult(result: JointTestResult): JointTestResult[] {
  const current = loadTestResults();
  const clean = sanitizeTestResult(result);
  if (!clean) return current;
  const side = sideKey(clean.side);
  const idx = current.findIndex(
    (r) => r.date === clean.date && r.joint === clean.joint && r.testId === clean.testId && sideKey(r.side) === side,
  );
  if (idx >= 0) current[idx] = clean;
  else current.push(clean);
  const sorted = sortResults(current);
  storageSet(JOINT_TESTS_KEY, JSON.stringify(sorted));
  return sorted;
}

// ═══════════════════════════════════════════════════════════════════════════
// Retest comparison
// ═══════════════════════════════════════════════════════════════════════════

/** Чистое сравнение ретеста по переданным результатам (без чтения storage). */
export function compareRetestFromResults(
  results: JointTestResult[],
  testId: string,
  joint: string,
  side?: TestSide,
): RetestComparison {
  const wantTest = typeof testId === 'string' ? testId.trim() : '';
  const wantJoint = typeof joint === 'string' ? joint.trim() : '';
  const wantSide = sideKey(side);

  const history: JointTestResult[] = [];
  for (const raw of Array.isArray(results) ? results : []) {
    const clean = sanitizeTestResult(raw);
    if (!clean) continue;
    if (clean.testId !== wantTest || clean.joint !== wantJoint) continue;
    if (sideKey(clean.side) !== wantSide) continue;
    history.push(clean);
  }
  history.sort((a, b) => a.date.localeCompare(b.date));

  const first = history.length > 0 ? history[0] : null;
  const latest = history.length > 0 ? history[history.length - 1] : null;
  if (!first || !latest || history.length < 2) {
    return { first, latest, delta: null, pctDelta: null, direction: 'no_data', history };
  }

  const rawDelta = latest.value - first.value;
  const delta = round2(rawDelta);
  const pctDelta = first.value === 0 ? null : round1((rawDelta / first.value) * 100);
  const direction: RetestComparison['direction'] = rawDelta > 0 ? 'up' : rawDelta < 0 ? 'down' : 'flat';
  return { first, latest, delta, pctDelta, direction, history };
}

export function compareRetest(testId: string, joint: string, side?: TestSide): RetestComparison {
  return compareRetestFromResults(loadTestResults(), testId, joint, side);
}

// ═══════════════════════════════════════════════════════════════════════════
// L/R symmetry
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Симметрия L/R: при указанной дате берутся записи этой даты; иначе — последняя дата,
 * где есть обе стороны; если общих дат нет — последние записи по каждой стороне.
 * diffPct = |L − R| / max(L, R) × 100, округление до 0.1; max = 0 → null.
 */
export function lrSymmetry(testId: string, joint: string, date?: string): LrSymmetryResult {
  const wantTest = typeof testId === 'string' ? testId.trim() : '';
  const wantJoint = typeof joint === 'string' ? joint.trim() : '';
  const all = loadTestResults().filter((r) => r.testId === wantTest && r.joint === wantJoint);
  const leftEntries = all.filter((r) => r.side === 'L');
  const rightEntries = all.filter((r) => r.side === 'R');

  let leftVal: number | null = null;
  let rightVal: number | null = null;
  const dateKey = typeof date === 'string' && isIsoDate(date) ? date : null;

  if (dateKey) {
    const l = leftEntries.filter((r) => r.date === dateKey);
    const r = rightEntries.filter((x) => x.date === dateKey);
    leftVal = l.length > 0 ? l[l.length - 1].value : null;
    rightVal = r.length > 0 ? r[r.length - 1].value : null;
  } else {
    const leftDates = new Set(leftEntries.map((e) => e.date));
    const commonDates = [...new Set(rightEntries.map((e) => e.date))]
      .filter((d) => leftDates.has(d))
      .sort((a, b) => a.localeCompare(b));
    if (commonDates.length > 0) {
      const latestCommon = commonDates[commonDates.length - 1];
      const l = leftEntries.filter((e) => e.date === latestCommon);
      const r = rightEntries.filter((e) => e.date === latestCommon);
      leftVal = l[l.length - 1].value;
      rightVal = r[r.length - 1].value;
    } else {
      const l = [...leftEntries].sort((a, b) => a.date.localeCompare(b.date));
      const r = [...rightEntries].sort((a, b) => a.date.localeCompare(b.date));
      leftVal = l.length > 0 ? l[l.length - 1].value : null;
      rightVal = r.length > 0 ? r[r.length - 1].value : null;
    }
  }

  let diffPct: number | null = null;
  if (leftVal !== null && rightVal !== null) {
    const maxVal = Math.max(leftVal, rightVal);
    if (maxVal > 0) diffPct = round1((Math.abs(leftVal - rightVal) / maxVal) * 100);
  }

  let note: string;
  if (leftVal === null && rightVal === null) {
    note = 'Нет данных по левой и правой стороне — сравнение не рассчитано; не диагноз.';
  } else if (leftVal === null || rightVal === null) {
    note = `Есть данные только ${leftVal !== null ? 'слева (L)' : 'справа (R)'} — симметрия не рассчитана; не диагноз.`;
  } else if (diffPct === null) {
    note = `L ${leftVal} / R ${rightVal}: оба значения 0 — процент различия не считается; не диагноз.`;
  } else {
    note = `L ${leftVal} / R ${rightVal}: различие ${diffPct}% — ориентир для сравнения себя с собой, не диагноз.`;
  }

  return { left: leftVal, right: rightVal, diffPct, note };
}
