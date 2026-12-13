/**
 * aas-context.ts — AAS-контекст точечного ассистента БАДов.
 * Чистые функции: без React, без localStorage. Новых медицинских чисел ноль:
 * названия и классы — из PHARMA_DB, фазы — маппинг уже существующих фаз профиля.
 */
import { PHARMA_DB } from '../../core/pharma-database';

export interface AasCompound {
  id: string;
  nameRu: string;
  doseValue: number;
  doseUnit: string;
  frequency: string | number;
}

export interface AasContext {
  phase: 'off' | 'course' | 'pct' | 'trt' | 'fertility';
  week?: number;
  compounds: AasCompound[];
  isOn: boolean;
  label: string;
}

type AasPhase = AasContext['phase'];

/** Только AAS-классы: ПКТ-препараты (ХГЧ, анастрозол) в контекст не попадают. */
const AAS_CLASSES = new Set([
  'testosterone',
  'trenbolone',
  'nandrolone',
  'boldenone',
  'primobolan',
  'oral_17aa',
  'drostanolone',
  'dht_inject',
  'dht_derivative',
  'sarm',
  'sarm_s23',
  'sarms',
]);

const PHASE_MAP: Record<string, AasPhase> = {
  baseline: 'off',
  course: 'course',
  bridge: 'course',
  pct: 'pct',
  post_pct: 'off',
  fertility: 'fertility',
  trt: 'trt',
  base: 'trt',
};

export function buildAasContext(input: { course?: unknown[] | null; phase?: string; week?: number }): AasContext {
  const phase = phaseOf(input?.phase);
  const week = finiteNumber(input?.week);
  const compounds = compoundsOf(input?.course);
  const isOn = compounds.length > 0 && (phase === 'course' || phase === 'trt');

  return { phase, week, compounds, isOn, label: labelOf(phase, week, compounds) };
}

function phaseOf(raw: unknown): AasPhase {
  const key = String(raw ?? '')
    .trim()
    .toLowerCase();
  return PHASE_MAP[key] ?? 'off';
}

function compoundsOf(course: unknown): AasCompound[] {
  if (!Array.isArray(course)) return [];
  const out: AasCompound[] = [];
  for (const entry of course) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const id = typeof e.substanceId === 'string' ? e.substanceId.trim() : '';
    if (!id) continue;
    const substance = PHARMA_DB[id];
    if (!substance || !AAS_CLASSES.has(substance.class)) continue;
    out.push({
      id,
      nameRu: substance.name || id,
      doseValue: finiteNumber(e.doseValue) ?? 0,
      doseUnit: typeof e.doseUnit === 'string' ? e.doseUnit.trim() : '',
      frequency: frequencyOf(e.frequency),
    });
  }
  return out;
}

function frequencyOf(value: unknown): string | number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') return value.trim();
  return '';
}

function finiteNumber(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function weekSuffix(week?: number): string {
  if (week === undefined || week <= 0) return '';
  return `${Math.round(week)}-я неделя`;
}

function compoundText(compound: AasCompound): string {
  const dose = [compound.doseValue, compound.doseUnit, compound.frequency]
    .map((part) => String(part ?? '').trim())
    .filter((part) => part !== '')
    .join(' ');
  return dose ? `${compound.nameRu} ${dose}` : compound.nameRu;
}

function labelOf(phase: AasPhase, week: number | undefined, compounds: AasCompound[]): string {
  const suffix = weekSuffix(week);
  const withWeek = (text: string) => (suffix ? `${text} · ${suffix}` : text);

  if (compounds.length === 0) {
    if (phase === 'pct') return 'ПКТ';
    if (phase === 'trt') return 'ТЗТ';
    if (phase === 'fertility') return 'фертильность';
    return 'вне курса';
  }
  // ПКТ — всегда «ПКТ»: это не курс, даже если в записях остались ААС.
  if (phase === 'pct') return 'ПКТ';
  if (phase === 'fertility') return withWeek(`фертильность: ${compounds.length} ${compoundWord(compounds.length)}`);

  if (compounds.length === 1) return withWeek(compoundText(compounds[0]));

  const prefix = phase === 'trt' ? 'ТЗТ' : 'на курсе';
  return withWeek(`${prefix}: ${compounds.length} ${compoundWord(compounds.length)}`);
}

function compoundWord(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'препарат';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'препарата';
  return 'препаратов';
}
