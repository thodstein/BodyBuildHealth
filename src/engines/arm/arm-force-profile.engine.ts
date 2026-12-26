/**
 * arm-force-profile.engine.ts — P1-1: профиль силы ARM (изометрические тесты 3×3 с / 3×20 с).
 *
 * Закрывает дорожную карту ARM: тесты силы по протоколам 3×3 с (максимальная сила/RFD)
 * и 3×20 с (выносливость хвата/удержание), по хватам и сторонам L/R, тренд и план vs факт.
 * Хранение — localStorage с consent-гейтом (`he_arm_consent_v1`), кап 600, как у
 * arm-weekly-checkin.engine. Никаких популяционных норм и медицинских вердиктов:
 * асимметрия L/R — только ориентир для наблюдения (см. ARM_FORCE_PROFILE_EVIDENCE).
 */
import { isIsoDate } from '../../core/local-date';
import { armConsentGranted } from './arm-consent';

export type ArmForceProtocolId = 'iso_3x3' | 'iso_3x20';
export type ArmForceGrip = 'pron' | 'cup' | 'rising' | 'side' | 'back' | 'hammer';
export type ArmForceSide = 'left' | 'right';

export interface ArmForceProtocolDef {
  id: ArmForceProtocolId;
  labelRu: string;
  labelEn: string;
  focusRu: string;
  focusEn: string;
}

export const ARM_FORCE_PROTOCOLS: readonly ArmForceProtocolDef[] = [
  {
    id: 'iso_3x3',
    labelRu: 'Изометрия 3×3 с',
    labelEn: 'Isometric 3×3 s',
    focusRu: '3 подхода по 3 с · максимальная сила и RFD',
    focusEn: '3 sets × 3 s · max strength and RFD',
  },
  {
    id: 'iso_3x20',
    labelRu: 'Изометрия 3×20 с',
    labelEn: 'Isometric 3×20 s',
    focusRu: '3×20 с · выносливость хвата и удержание',
    focusEn: '3×20 s · grip endurance and hold',
  },
];

export interface ArmForceGripDef {
  id: ArmForceGrip;
  labelRu: string;
  labelEn: string;
}

export const ARM_FORCE_GRIPS: readonly ArmForceGripDef[] = [
  { id: 'pron', labelRu: 'Пронация', labelEn: 'Pronation' },
  { id: 'cup', labelRu: 'Cupping', labelEn: 'Cupping' },
  { id: 'rising', labelRu: 'Rising', labelEn: 'Rising' },
  { id: 'side', labelRu: 'Боковое давление (Side pressure)', labelEn: 'Side pressure' },
  { id: 'back', labelRu: 'Тяга на себя (Back pressure)', labelEn: 'Back pressure' },
  { id: 'hammer', labelRu: 'Hammer (молот)', labelEn: 'Hammer' },
];

export const ARM_FORCE_PROFILE_EVIDENCE = {
  label: 'наблюдение/практика, не норматив',
  labelEn: 'observation/practice, not a normative',
  items: [
    {
      id: 'coletta_2025',
      citation: 'Coletta 2025, PMID 40030076, doi:10.1519/JSC.0000000000005071',
      note: 'n=9 vs 9, элитные vs силовые: выше момент в 3×3 с и 3×20 с, RFD выше только в 3×3 с, сильнее падение оксигенации в 3×20 с — не популяционная норма',
      noteEn:
        'n=9 vs 9, elite vs strength: higher torque in 3×3 s and 3×20 s, RFD higher only in 3×3 s, stronger oxygenation drop in 3×20 s — not a population norm',
    },
    {
      id: 'gonzaga_2026',
      citation: 'Gonzaga 2026, PMID 41696553',
      note: 'n=17, поперечное; не норматив',
      noteEn: 'n=17, cross-sectional; not a normative',
    },
  ],
} as const;

export const ARM_FORCE_PROFILE_DISCLAIMER =
  'наблюдение/практика; без популяционных норм; не диагноз; L/R-асимметрия — ориентир для наблюдения, не медицинский порог';

export interface ArmForceProfileRecord {
  id: string;
  dateIso: string;
  protocol: ArmForceProtocolId;
  grip: ArmForceGrip;
  side: ArmForceSide;
  valueKg?: number;
  rfdKgPerSec?: number;
  holdSec?: number;
  bodyWeightKg?: number;
  note?: string;
}

const PROTOCOL_IDS: readonly ArmForceProtocolId[] = ['iso_3x3', 'iso_3x20'];
const GRIP_IDS: readonly ArmForceGrip[] = ['pron', 'cup', 'rising', 'side', 'back', 'hammer'];
const SIDES: readonly ArmForceSide[] = ['left', 'right'];

function isProtocol(v: unknown): v is ArmForceProtocolId {
  return typeof v === 'string' && (PROTOCOL_IDS as readonly string[]).includes(v);
}

function isGrip(v: unknown): v is ArmForceGrip {
  return typeof v === 'string' && (GRIP_IDS as readonly string[]).includes(v);
}

function isSide(v: unknown): v is ArmForceSide {
  return v === 'left' || v === 'right';
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

interface OptionalNumber {
  present: boolean;
  valid: boolean;
  value?: number;
}

function parseOptionalNumber(v: unknown): OptionalNumber {
  if (v === null || v === undefined) return { present: false, valid: true };
  if (typeof v === 'string') {
    const raw = v.trim();
    if (!raw) return { present: false, valid: true };
    const n = Number(raw.replace(',', '.'));
    if (!Number.isFinite(n)) return { present: true, valid: false };
    return { present: true, valid: true, value: n };
  }
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return { present: true, valid: false };
    return { present: true, valid: true, value: v };
  }
  return { present: true, valid: false };
}

/**
 * Валидация и нормализация записи профиля силы.
 * Невалидная запись → null (не сохраняется и не попадает в аналитику).
 * Числа округляются до 0.1; note обрезается до 200 символов.
 */
export function cleanArmForceProfileRecord(raw: unknown): ArmForceProfileRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = r.id;
  const dateIso = r.dateIso;
  const protocol = r.protocol;
  const grip = r.grip;
  const side = r.side;
  if (typeof id !== 'string' || !id.trim()) return null;
  if (typeof dateIso !== 'string' || !isIsoDate(dateIso)) return null;
  if (!isProtocol(protocol) || !isGrip(grip) || !isSide(side)) return null;

  const readNum = (key: string, min: number, max: number): { ok: boolean; value?: number } => {
    const p = parseOptionalNumber(r[key]);
    if (!p.valid) return { ok: false };
    if (!p.present) return { ok: true };
    const n = p.value as number;
    if (n < min || n > max) return { ok: false };
    return { ok: true, value: round1(n) };
  };

  const valueKg = readNum('valueKg', 1, 400);
  const rfdKgPerSec = readNum('rfdKgPerSec', 0, 5000);
  const holdSec = readNum('holdSec', 0, 120);
  const bodyWeightKg = readNum('bodyWeightKg', 25, 350);
  if (!valueKg.ok || !rfdKgPerSec.ok || !holdSec.ok || !bodyWeightKg.ok) return null;
  if (valueKg.value === undefined && rfdKgPerSec.value === undefined && holdSec.value === undefined) return null;

  let note: string | undefined;
  if (r.note !== null && r.note !== undefined) {
    if (typeof r.note !== 'string') return null;
    const trimmed = r.note.trim();
    if (trimmed) note = trimmed.slice(0, 200);
  }

  return {
    id: id.trim(),
    dateIso,
    protocol,
    grip,
    side,
    ...(valueKg.value !== undefined ? { valueKg: valueKg.value } : {}),
    ...(rfdKgPerSec.value !== undefined ? { rfdKgPerSec: rfdKgPerSec.value } : {}),
    ...(holdSec.value !== undefined ? { holdSec: holdSec.value } : {}),
    ...(bodyWeightKg.value !== undefined ? { bodyWeightKg: bodyWeightKg.value } : {}),
    ...(note ? { note } : {}),
  };
}

function gripDef(grip: ArmForceGrip): ArmForceGripDef {
  return (
    ARM_FORCE_GRIPS.find((g) => g.id === grip) || {
      id: grip,
      labelRu: grip,
      labelEn: grip,
    }
  );
}

function protocolDef(id: ArmForceProtocolId): ArmForceProtocolDef {
  return (
    ARM_FORCE_PROTOCOLS.find((p) => p.id === id) || {
      id,
      labelRu: id,
      labelEn: id,
      focusRu: '',
      focusEn: '',
    }
  );
}

function sideLabelRu(side: ArmForceSide): string {
  return side === 'left' ? 'Левая' : 'Правая';
}

function cmpByDateThenId(a: ArmForceProfileRecord, b: ArmForceProfileRecord): number {
  if (a.dateIso !== b.dateIso) return a.dateIso < b.dateIso ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

function sortNewestFirst(list: readonly ArmForceProfileRecord[]): ArmForceProfileRecord[] {
  return [...list].sort((a, b) => cmpByDateThenId(b, a));
}

function sortChronological(list: readonly ArmForceProfileRecord[]): ArmForceProfileRecord[] {
  return [...list].sort(cmpByDateThenId);
}

/* ── Storage (localStorage + consent gate) ───────────────────────────────── */

export const ARM_FORCE_PROFILE_KEY = 'he_arm_force_profile_v1';
export const ARM_FORCE_PROFILE_CAP = 600;

function cleanList(records: unknown): ArmForceProfileRecord[] {
  if (!Array.isArray(records)) return [];
  const out: ArmForceProfileRecord[] = [];
  for (const item of records) {
    const clean = cleanArmForceProfileRecord(item);
    if (clean) out.push(clean);
  }
  return out;
}

/** Сырое чтение без consent-гейта (внутреннее: публичный load гейтит). */
function loadArmForceProfileRaw(): ArmForceProfileRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(ARM_FORCE_PROFILE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortNewestFirst(cleanList(parsed)).slice(0, ARM_FORCE_PROFILE_CAP);
  } catch {
    return [];
  }
}

/** Записи профиля силы (новейшие первыми). Без согласия `he_arm_consent_v1='1'` → []. */
export function loadArmForceProfile(): ArmForceProfileRecord[] {
  if (!armConsentGranted()) return [];
  return loadArmForceProfileRaw();
}

/**
 * Upsert по id, кап 600, порядок — новейшие первыми.
 * [] = не сохранено (нет согласия, невалидная запись или хранилище недоступно).
 */
export function saveArmForceProfileRecord(record: ArmForceProfileRecord): ArmForceProfileRecord[] {
  if (!armConsentGranted()) return [];
  const clean = cleanArmForceProfileRecord(record);
  if (!clean) return [];
  try {
    if (typeof localStorage === 'undefined') return [];
  } catch {
    return [];
  }
  const current = loadArmForceProfileRaw();
  const next = sortNewestFirst([clean, ...current.filter((r) => r.id !== clean.id)]).slice(0, ARM_FORCE_PROFILE_CAP);
  try {
    localStorage.setItem(ARM_FORCE_PROFILE_KEY, JSON.stringify(next));
  } catch {
    return [];
  }
  return next;
}

/**
 * Массовое сохранение (импорт JSON): валидные записи мержатся с текущими по id,
 * кап 600, одна запись в Storage. [] = не сохранено (нет согласия/нет валидных/сбой).
 */
export function saveArmForceProfileMany(records: readonly ArmForceProfileRecord[]): ArmForceProfileRecord[] {
  if (!armConsentGranted()) return [];
  try {
    if (typeof localStorage === 'undefined') return [];
  } catch {
    return [];
  }
  const valid = cleanList(records);
  if (valid.length === 0) return [];
  const byId = new Map<string, ArmForceProfileRecord>();
  for (const r of loadArmForceProfileRaw()) byId.set(r.id, r);
  for (const r of valid) byId.set(r.id, r);
  const next = sortNewestFirst(Array.from(byId.values())).slice(0, ARM_FORCE_PROFILE_CAP);
  try {
    localStorage.setItem(ARM_FORCE_PROFILE_KEY, JSON.stringify(next));
  } catch {
    return [];
  }
  return next;
}

/**
 * Удалить запись. `null` = не удалено (нет согласия или сбой хранилища);
 * иначе новый список (новейшие первыми).
 */
export function removeArmForceProfileRecord(id: string): ArmForceProfileRecord[] | null {
  if (!armConsentGranted()) return null;
  try {
    if (typeof localStorage === 'undefined') return null;
  } catch {
    return null;
  }
  const next = loadArmForceProfileRaw().filter((r) => r.id !== id);
  try {
    localStorage.setItem(ARM_FORCE_PROFILE_KEY, JSON.stringify(next));
  } catch {
    return null;
  }
  return next;
}

export function clearArmForceProfile(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ARM_FORCE_PROFILE_KEY);
  } catch {
    /* noop */
  }
}

/* ── Аналитика ───────────────────────────────────────────────────────────── */

export type ArmForceLatestByProtocol = Partial<Record<ArmForceProtocolId, { left?: number; right?: number }>>;

export interface ArmForceGripSummary {
  grip: ArmForceGrip;
  labelRu: string;
  labelEn: string;
  latestLeft: number | null;
  latestRight: number | null;
  bestLeft: number | null;
  bestRight: number | null;
  asymmetryPct: number | null;
  asymmetryNote: string;
  latestByProtocol: ArmForceLatestByProtocol;
  trendPct: { left: number | null; right: number | null };
  planVsFact?: ArmForceTargetComparison[];
}

export interface ArmForceProfileSummary {
  total: number;
  byProtocol: Record<ArmForceProtocolId, number>;
  grips: ArmForceGripSummary[];
  warnings: string[];
  disclaimer: string;
  evidence: string[];
}

/**
 * Сводка профиля силы по хватам: последние/лучшие значения L/R, асимметрия
 * (только пара L/R одного протокола), тренд по дате (dateIso, затем id) и
 * раздельные значения по протоколам. Без норм и медицинских вердиктов.
 */
export function summarizeArmForceProfile(records: readonly ArmForceProfileRecord[]): ArmForceProfileSummary {
  const list = Array.isArray(records) ? records : [];
  const clean: ArmForceProfileRecord[] = [];
  let skipped = 0;
  for (const raw of list) {
    const c = cleanArmForceProfileRecord(raw);
    if (c) clean.push(c);
    else skipped += 1;
  }
  const sorted = sortChronological(clean);
  const byProtocol: Record<ArmForceProtocolId, number> = { iso_3x3: 0, iso_3x20: 0 };
  for (const r of sorted) byProtocol[r.protocol] += 1;

  const warnings: string[] = [];
  if (skipped > 0) warnings.push(`Пропущено некорректных записей: ${skipped}.`);
  if (sorted.length === 0) warnings.push('Записей профиля силы нет — сохраните первый тест.');

  const grips: ArmForceGripSummary[] = [];
  for (const def of ARM_FORCE_GRIPS) {
    const recs = sorted.filter((r) => r.grip === def.id);
    if (recs.length === 0) continue;

    const valRecs = recs.filter((r): r is ArmForceProfileRecord & { valueKg: number } => typeof r.valueKg === 'number');
    const sideValRecs = (side: ArmForceSide) => valRecs.filter((r) => r.side === side);
    const leftRecs = sideValRecs('left');
    const rightRecs = sideValRecs('right');
    const latestLeftRec = leftRecs.length ? leftRecs[leftRecs.length - 1] : null;
    const latestRightRec = rightRecs.length ? rightRecs[rightRecs.length - 1] : null;
    const latestLeft = latestLeftRec ? latestLeftRec.valueKg : null;
    const latestRight = latestRightRec ? latestRightRec.valueKg : null;
    const bestLeft = leftRecs.length ? Math.max(...leftRecs.map((r) => r.valueKg)) : null;
    const bestRight = rightRecs.length ? Math.max(...rightRecs.map((r) => r.valueKg)) : null;

    let asymmetryPct: number | null = null;
    let asymmetryNote = 'Недостаточно пары L/R одного протокола для расчёта асимметрии.';
    if (
      latestLeftRec &&
      latestRightRec &&
      latestLeftRec.protocol === latestRightRec.protocol &&
      latestLeft !== null &&
      latestRight !== null
    ) {
      const max = Math.max(latestLeft, latestRight);
      asymmetryPct = max > 0 ? round1((Math.abs(latestLeft - latestRight) / max) * 100) : null;
      if (asymmetryPct !== null) {
        // Асимметрия >10% — только повод присмотреться, не диагноз и не норматив.
        asymmetryNote =
          asymmetryPct > 10
            ? `Асимметрия L/R ${asymmetryPct}% — наблюдение, не диагноз/не норматив.`
            : `Асимметрия L/R ${asymmetryPct}% — наблюдение.`;
        if (asymmetryPct > 10) {
          warnings.push(`Хват «${def.labelRu}»: асимметрия L/R ${asymmetryPct}% — наблюдение, не диагноз/не норматив.`);
        }
      }
    }

    const latestByProtocol: ArmForceLatestByProtocol = {};
    for (const pid of PROTOCOL_IDS) {
      const pRecs = valRecs.filter((r) => r.protocol === pid);
      if (pRecs.length === 0) continue;
      const entry: { left?: number; right?: number } = {};
      const pLeft = pRecs.filter((r) => r.side === 'left');
      const pRight = pRecs.filter((r) => r.side === 'right');
      if (pLeft.length) entry.left = pLeft[pLeft.length - 1].valueKg;
      if (pRight.length) entry.right = pRight[pRight.length - 1].valueKg;
      if (entry.left !== undefined || entry.right !== undefined) latestByProtocol[pid] = entry;
    }

    const trendFor = (side: ArmForceSide): number | null => {
      const values = sideValRecs(side);
      if (values.length < 2) return null;
      const last = values[values.length - 1];
      let prev: (ArmForceProfileRecord & { valueKg: number }) | null = null;
      // Предыдущее значение ТОЛЬКО того же протокола — 3×3 с и 3×20 с не смешиваются.
      for (let i = values.length - 2; i >= 0; i--) {
        if (values[i].protocol === last.protocol) {
          prev = values[i];
          break;
        }
      }
      if (!prev || prev.valueKg <= 0) return null;
      return round1(((last.valueKg - prev.valueKg) / prev.valueKg) * 100);
    };

    grips.push({
      grip: def.id,
      labelRu: def.labelRu,
      labelEn: def.labelEn,
      latestLeft,
      latestRight,
      bestLeft,
      bestRight,
      asymmetryPct,
      asymmetryNote,
      latestByProtocol,
      trendPct: { left: trendFor('left'), right: trendFor('right') },
    });
  }

  return {
    total: sorted.length,
    byProtocol,
    grips,
    warnings,
    disclaimer: ARM_FORCE_PROFILE_DISCLAIMER,
    evidence: ARM_FORCE_PROFILE_EVIDENCE.items.map((it) => `${it.citation} — ${it.note}`),
  };
}

/* ── План vs факт ────────────────────────────────────────────────────────── */

export interface ArmForceTarget {
  left?: number;
  right?: number;
  protocol?: ArmForceProtocolId;
}

export type ArmForceTargets = Partial<Record<ArmForceGrip, ArmForceTarget>>;

export interface ArmForceTargetComparison {
  grip: ArmForceGrip;
  side: ArmForceSide;
  latestKg: number | null;
  targetKg: number;
  deltaKg: number | null;
  deltaPct: number | null;
  label: string;
}

/**
 * Сравнение факта (последнее значение valueKg) с целями по хвату/стороне.
 * Цель может ограничивать протокол; без данных — `latestKg/deltaKg/deltaPct = null`
 * и «нет данных» в label (RU, без raw enum).
 */
export function compareArmForceToTargets(
  records: readonly ArmForceProfileRecord[],
  targets: ArmForceTargets,
): ArmForceTargetComparison[] {
  const clean = cleanList(Array.isArray(records) ? records : []);
  const sorted = sortChronological(clean);
  const targetMap: ArmForceTargets = targets && typeof targets === 'object' ? targets : {};
  const out: ArmForceTargetComparison[] = [];

  for (const def of ARM_FORCE_GRIPS) {
    const t = targetMap[def.id];
    if (!t || typeof t !== 'object') continue;
    const proto = isProtocol(t.protocol) ? t.protocol : undefined;
    for (const side of SIDES) {
      const rawTarget = side === 'left' ? t.left : t.right;
      const targetKg = typeof rawTarget === 'number' && Number.isFinite(rawTarget) ? round1(rawTarget) : NaN;
      if (!Number.isFinite(targetKg) || targetKg <= 0) continue;

      const candidates = sorted.filter(
        (r) =>
          r.grip === def.id && r.side === side && typeof r.valueKg === 'number' && (!proto || r.protocol === proto),
      );
      const lastRec = candidates.length ? candidates[candidates.length - 1] : null;
      const latestKg = lastRec && typeof lastRec.valueKg === 'number' ? lastRec.valueKg : null;
      const deltaKg = latestKg !== null ? round1(latestKg - targetKg) : null;
      const deltaPct = latestKg !== null ? round1(((latestKg - targetKg) / targetKg) * 100) : null;
      const protoNote = proto ? ` (${protocolDef(proto).labelRu})` : '';
      const label =
        latestKg !== null && deltaPct !== null
          ? `${def.labelRu} · ${sideLabelRu(side)}${protoNote}: ${latestKg} кг / цель ${targetKg} кг (${deltaPct > 0 ? '+' : ''}${deltaPct}%)`
          : `${def.labelRu} · ${sideLabelRu(side)}${protoNote}: нет данных (цель ${targetKg} кг)`;
      out.push({ grip: def.id, side, latestKg, targetKg, deltaKg, deltaPct, label });
    }
  }
  return out;
}

/* ── Экспорт / импорт ────────────────────────────────────────────────────── */

const FORMULA_PREFIX = /^[=+\-@\t]/;

/** CSV-ячейка: `;`-разделитель, формульная защита (= + - @ TAB), переносы строк → `\n`. */
function csvCell(value: unknown): string {
  let s = String(value ?? '').replace(/\r\n|\r|\n/g, '\\n');
  if (FORMULA_PREFIX.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** CSV профиля силы: `;`, RU-заголовки, новейшие первыми, защита от CSV-инъекций. */
export function buildArmForceProfileCsv(records: readonly ArmForceProfileRecord[]): string {
  const clean = cleanList(Array.isArray(records) ? records : []);
  const sorted = sortNewestFirst(clean);
  const head = [
    'Дата',
    'Протокол',
    'Хват',
    'Сторона',
    'Вес, кг',
    'RFD, кг/с',
    'Удержание, с',
    'Вес тела, кг',
    'Заметка',
  ];
  const lines: string[] = [head.map(csvCell).join(';')];
  for (const r of sorted) {
    lines.push(
      [
        r.dateIso,
        protocolDef(r.protocol).labelRu,
        gripDef(r.grip).labelRu,
        sideLabelRu(r.side),
        r.valueKg ?? '',
        r.rfdKgPerSec ?? '',
        r.holdSec ?? '',
        r.bodyWeightKg ?? '',
        r.note ?? '',
      ]
        .map(csvCell)
        .join(';'),
    );
  }
  return lines.join('\n');
}

const SCRUB_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function scrubJsonParse(text: string): unknown {
  try {
    const clean = String(text ?? '').replace(/^\uFEFF/, '');
    return JSON.parse(clean, (key, value) => (SCRUB_KEYS.has(key) ? undefined : value));
  } catch {
    return undefined;
  }
}

/** JSON профиля силы (файл с метаданными + records). Детерминированный, без времени. */
export function buildArmForceProfileJson(records: readonly ArmForceProfileRecord[]): string {
  const clean = cleanList(Array.isArray(records) ? records : []);
  const sorted = sortNewestFirst(clean);
  return JSON.stringify(
    {
      kind: 'arm-force-profile',
      version: 1,
      disclaimer: ARM_FORCE_PROFILE_DISCLAIMER,
      records: sorted,
    },
    null,
    2,
  );
}

export interface ArmForceProfileParseResult {
  records: ArmForceProfileRecord[];
  rejected: number;
}

/**
 * Разбор JSON профиля силы: принимает как файл экспорта ({records}), так и голый массив.
 * `__proto__`/`constructor`/`prototype` вычищаются, невалидные записи отбрасываются,
 * кап 600 (лишние считаются отклонёнными). На мусоре не бросает.
 */
export function parseArmForceProfileJson(text: string): ArmForceProfileParseResult {
  const parsed = scrubJsonParse(text);
  let rawList: unknown;
  if (Array.isArray(parsed)) rawList = parsed;
  else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { records?: unknown }).records)) {
    rawList = (parsed as { records: unknown[] }).records;
  } else {
    return { records: [], rejected: 0 };
  }

  let rejected = 0;
  const byId = new Map<string, ArmForceProfileRecord>();
  for (const item of rawList as unknown[]) {
    const clean = cleanArmForceProfileRecord(item);
    if (!clean) {
      rejected += 1;
      continue;
    }
    byId.set(clean.id, clean);
  }
  const all = sortNewestFirst(Array.from(byId.values()));
  if (all.length > ARM_FORCE_PROFILE_CAP) {
    rejected += all.length - ARM_FORCE_PROFILE_CAP;
  }
  return { records: all.slice(0, ARM_FORCE_PROFILE_CAP), rejected };
}
