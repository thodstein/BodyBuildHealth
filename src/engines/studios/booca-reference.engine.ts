/**
 * booca-reference.engine.ts — VX-01 (волна 34): справочный слой Booca All Sports (fitness).
 *
 * Чистый офлайн-движок поверх `src/data/booca/fitness-motions.json` (генерируется
 * `scripts/import-booca-fitness.mjs --fetch`): 375 силовых движений в 8 группах с метками
 * доказательности донора (🟢 verified / 🟡 partly / ⚪ calculated), привязкой к 8 пакам
 * `fitness_*.bin`; у каждого движения — СОБСТВЕННЫЕ фазы/кадры/fps/оборудование/contactSec
 * из JSON-заголовка его блока .bin, у пака — шапка первого блока (offset 0) для совместимости.
 * Бинарные кадры НЕ импортированы и не хранятся.
 *
 * Инварианты:
 *  • сеть/диск не читаются; всё детерминировано (никаких Date.now/Math.random);
 *  • это «ориентир», а не медицинский факт: `calculated` — расчётная оценка модели Booca,
 *    не измерение; любые числа показывать только с меткой и провенансом;
 *  • данные валидируются при загрузке (parseBoocaData): битые записи отбрасываются,
 *    частичные копии возвращаются наружу, чтобы вызывающий код не мутировал каталог;
 *  • поиск нормализует регистр, «ё→е», `_`/`-`→пробел и ищет по имени, slug, id/названию
 *    группы (RU/EN).
 *
 * Источник/лицензии: Booca All Sports (github.com/marcohildebrandmh-ops/booca-all-sports),
 * код — Apache-2.0, данные — CC BY 4.0, атрибуция — Booca (booca.org).
 */
import rawFitness from '../../data/booca/fitness-motions.json';

export type BoocaTier = 'verified' | 'partly' | 'calculated';

export interface BoocaMotion {
  /** Английское имя из галереи (alt/подпись ячейки). */
  name: string;
  /** Латиница-ключ донора (имя постера/запись index.json), [a-z0-9_-]. */
  slug: string;
  tier: BoocaTier;
  /** Пак `fitness_*`, в котором лежит движение (из app/a/pakete/index.json). */
  pack?: string;
  /** Относительный путь скачанного постера (`img/<slug>.webp`) — только если файл реально скачан. */
  image?: string;
  /** Собственные кадры движения (`n` из JSON-заголовка его блока .bin). */
  frames?: number;
  /** Собственный fps движения. */
  fps?: number;
  /** Длительность движения, с (`frames / fps`, округлено до 3 знаков). */
  durationSec?: number;
  /** Индивидуальные фазы движения `[label, startSec, endSec]` из его блока .bin. */
  phases?: BoocaPackPhase[];
  /** Оборудование движения (`ding[].art`, уникальные, немецкие ключи донора). */
  equipment?: string[];
  /** Секунда контакта/минимума из `kontakt` блока движения. */
  contactSec?: number;
}

export interface BoocaGroup {
  id: string;
  /** RU-подпись группы. */
  label: string;
  labelEn?: string;
  motions: BoocaMotion[];
}

export interface BoocaPackPhase {
  label: string;
  startSec: number;
  endSec: number;
}

export interface BoocaPack {
  id: string;
  file: string;
  group?: string;
  frames: number;
  fps: number;
  durationSec: number;
  phases: BoocaPackPhase[];
  /** Значения `ding[].art` из JSON-шапки пака (оборудование демо-цикла, немецкие ключи донора). */
  equipment: string[];
  /** Длина `frei`/`fest`: наборы 66 индексов свободных/фиксированных суставов (не кадры). */
  framesFree: number;
  framesFixed: number;
  contactSec?: number;
  motionCount?: number;
  bytes?: number;
}

export interface BoocaProvenance {
  name: string;
  repo: string;
  branch: string;
  repoUrl: string;
  siteUrl: string;
  codeLicense: string;
  dataLicense: string;
  attribution: string;
  role: string;
  roleNote: string;
}

export interface BoocaFitnessData {
  source: BoocaProvenance;
  generatedAt: string;
  groups: BoocaGroup[];
  packs: BoocaPack[];
}

export interface BoocaMotionFilter {
  /** id группы: legs | glutes | chest | back | shoulders | arms | abs | full-body. */
  group?: string;
  tier?: BoocaTier;
  /** Поисковая строка: регистр/ё→е нормализуются; ищет по имени, slug и группе (RU/EN). */
  query?: string;
}

export interface BoocaStats {
  total: number;
  verified: number;
  partly: number;
  calculated: number;
  groups: number;
}

/** Провенанс донора: репо, лицензии, ссылка, роль «ориентир». */
export const BOOCA_PROVENANCE: BoocaProvenance = Object.freeze({
  name: 'Booca All Sports',
  repo: 'marcohildebrandmh-ops/booca-all-sports',
  branch: 'main',
  repoUrl: 'https://github.com/marcohildebrandmh-ops/booca-all-sports',
  siteUrl: 'https://www.booca.org/',
  codeLicense: 'Apache-2.0',
  dataLicense: 'CC BY 4.0',
  attribution: 'Booca (booca.org)',
  role: 'reference',
  roleNote:
    'ориентир Booca All Sports: метки доказательности из галереи донора; Calculated — расчётная оценка модели, не измерение и не медицинская рекомендация',
});

/** RU-подписи тиров (требование VX-01: Calculated помечать как расчёт). */
export const BOOCA_TIER_LABELS: Record<BoocaTier, string> = Object.freeze({
  verified: 'Проверено',
  partly: 'Частично подтверждено',
  calculated: 'Расчётная оценка',
});

/** Краткие пояснения тиров (из галереи/README донора, docs/BOOCA-ALLSPORTS-ANALYSIS-2026-12-31.md). */
export const BOOCA_TIER_HINTS: Record<BoocaTier, string> = Object.freeze({
  verified: 'исследования измерили мышцы именно в этом движении и в тех же фазах',
  partly: 'измерена часть мышц / средние / родственное движение',
  calculated: 'подходящего исследования нет — расчётная оценка модели, не измерение',
});

/** Обязательная пометка для UI/отчётов: «ориентир», Calculated — не измерение. */
export const BOOCA_DISCLAIMER =
  'Calculated — расчётная оценка, не измерение; ориентир Booca All Sports (Apache-2.0/CC BY 4.0)';

const TIERS: readonly BoocaTier[] = ['verified', 'partly', 'calculated'];
const SAFE_IMAGE_RE = /^img\/[a-z0-9][a-z0-9_-]*\.webp$/;
const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9_-]*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTier(value: unknown): value is BoocaTier {
  return value === 'verified' || value === 'partly' || value === 'calculated';
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function parseProvenance(raw: unknown): BoocaProvenance {
  if (!isRecord(raw)) return { ...BOOCA_PROVENANCE };
  return {
    name: nonEmptyString(raw.name) ?? BOOCA_PROVENANCE.name,
    repo: nonEmptyString(raw.repo) ?? BOOCA_PROVENANCE.repo,
    branch: nonEmptyString(raw.branch) ?? BOOCA_PROVENANCE.branch,
    repoUrl: nonEmptyString(raw.repoUrl) ?? BOOCA_PROVENANCE.repoUrl,
    siteUrl: nonEmptyString(raw.siteUrl) ?? BOOCA_PROVENANCE.siteUrl,
    codeLicense: nonEmptyString(raw.codeLicense) ?? BOOCA_PROVENANCE.codeLicense,
    dataLicense: nonEmptyString(raw.dataLicense) ?? BOOCA_PROVENANCE.dataLicense,
    attribution: nonEmptyString(raw.attribution) ?? BOOCA_PROVENANCE.attribution,
    role: nonEmptyString(raw.role) ?? BOOCA_PROVENANCE.role,
    roleNote: nonEmptyString(raw.roleNote) ?? BOOCA_PROVENANCE.roleNote,
  };
}

function parsePhaseList(raw: unknown): BoocaPackPhase[] {
  if (!Array.isArray(raw)) return [];
  const phases: BoocaPackPhase[] = [];
  for (const item of raw) {
    const phase = parsePhase(item);
    if (phase) phases.push(phase);
  }
  return phases;
}

function parseMotion(raw: unknown): BoocaMotion | null {
  if (!isRecord(raw)) return null;
  const name = nonEmptyString(raw.name);
  const slug = nonEmptyString(raw.slug);
  if (!name || !slug || !SAFE_SLUG_RE.test(slug) || !isTier(raw.tier)) return null;
  const motion: BoocaMotion = { name, slug, tier: raw.tier };
  const pack = nonEmptyString(raw.pack);
  if (pack) motion.pack = pack;
  const image = nonEmptyString(raw.image);
  if (image && SAFE_IMAGE_RE.test(image)) motion.image = image;
  const frames = finiteNumber(raw.frames);
  if (frames !== null && frames > 0) motion.frames = frames;
  const fps = finiteNumber(raw.fps);
  if (fps !== null && fps > 0) motion.fps = fps;
  const durationSec = finiteNumber(raw.durationSec);
  if (durationSec !== null && durationSec > 0) motion.durationSec = durationSec;
  const phases = parsePhaseList(raw.phases);
  if (phases.length > 0) motion.phases = phases;
  if (Array.isArray(raw.equipment)) {
    motion.equipment = raw.equipment.map((x) => nonEmptyString(x)).filter((x): x is string => Boolean(x));
  }
  const contactSec = finiteNumber(raw.contactSec);
  if (contactSec !== null && contactSec >= 0) motion.contactSec = contactSec;
  return motion;
}

function cloneMotion(motion: BoocaMotion): BoocaMotion {
  const copy: BoocaMotion = { ...motion };
  if (motion.phases) copy.phases = motion.phases.map((phase) => ({ ...phase }));
  if (motion.equipment) copy.equipment = [...motion.equipment];
  return copy;
}

function parseGroup(raw: unknown): BoocaGroup | null {
  if (!isRecord(raw)) return null;
  const id = nonEmptyString(raw.id);
  const label = nonEmptyString(raw.label);
  if (!id || !label || !Array.isArray(raw.motions)) return null;
  const motions: BoocaMotion[] = [];
  const seen = new Set<string>();
  for (const item of raw.motions) {
    const motion = parseMotion(item);
    if (!motion || seen.has(motion.slug)) continue;
    seen.add(motion.slug);
    motions.push(motion);
  }
  const group: BoocaGroup = { id, label, motions };
  const labelEn = nonEmptyString(raw.labelEn);
  if (labelEn) group.labelEn = labelEn;
  return group;
}

function parsePhase(raw: unknown): BoocaPackPhase | null {
  if (!isRecord(raw)) return null;
  const label = nonEmptyString(raw.label);
  const startSec = finiteNumber(raw.startSec);
  const endSec = finiteNumber(raw.endSec);
  if (!label || startSec === null || endSec === null || startSec < 0 || endSec <= startSec) return null;
  return { label, startSec, endSec };
}

function parsePack(raw: unknown): BoocaPack | null {
  if (!isRecord(raw)) return null;
  const id = nonEmptyString(raw.id);
  const file = nonEmptyString(raw.file);
  const frames = finiteNumber(raw.frames);
  const fps = finiteNumber(raw.fps);
  const durationSec = finiteNumber(raw.durationSec);
  if (!id || !file || frames === null || frames <= 0 || fps === null || fps <= 0 || durationSec === null) return null;
  if (!Array.isArray(raw.phases) || raw.phases.length === 0) return null;
  const phases = parsePhaseList(raw.phases);
  if (phases.length === 0) return null;
  const equipment = Array.isArray(raw.equipment)
    ? raw.equipment.map((x) => nonEmptyString(x)).filter((x): x is string => Boolean(x))
    : [];
  const framesFree = finiteNumber(raw.framesFree) ?? 0;
  const framesFixed = finiteNumber(raw.framesFixed) ?? 0;
  const pack: BoocaPack = {
    id,
    file,
    frames,
    fps,
    durationSec,
    phases,
    equipment,
    framesFree: Math.max(0, Math.round(framesFree)),
    framesFixed: Math.max(0, Math.round(framesFixed)),
  };
  const group = nonEmptyString(raw.group);
  if (group) pack.group = group;
  const contactSec = finiteNumber(raw.contactSec);
  if (contactSec !== null && contactSec >= 0) pack.contactSec = contactSec;
  const motionCount = finiteNumber(raw.motionCount);
  if (motionCount !== null && motionCount >= 0) pack.motionCount = Math.round(motionCount);
  const bytes = finiteNumber(raw.bytes);
  if (bytes !== null && bytes >= 0) pack.bytes = Math.round(bytes);
  return pack;
}

/** Валидирующая загрузка сырого JSON (битые записи отбрасываются, порядок сохраняется). */
export function parseBoocaData(raw: unknown): BoocaFitnessData {
  const root = isRecord(raw) ? raw : {};
  const groups: BoocaGroup[] = [];
  const groupIds = new Set<string>();
  if (Array.isArray(root.groups)) {
    for (const item of root.groups) {
      const group = parseGroup(item);
      if (!group || groupIds.has(group.id)) continue;
      groupIds.add(group.id);
      groups.push(group);
    }
  }
  const packs: BoocaPack[] = [];
  const packIds = new Set<string>();
  if (Array.isArray(root.packs)) {
    for (const item of root.packs) {
      const pack = parsePack(item);
      if (!pack || packIds.has(pack.id)) continue;
      packIds.add(pack.id);
      packs.push(pack);
    }
  }
  return {
    source: parseProvenance(root.source),
    generatedAt: nonEmptyString(root.generatedAt) ?? '',
    groups,
    packs,
  };
}

const DATA: BoocaFitnessData = parseBoocaData(rawFitness);

/** Нормализация поисковой строки: регистр, «ё→е», `_`/`-`→пробел, схлопывание пробелов. */
export function normalizeBoocaQuery(text: string): string {
  return text.toLowerCase().replace(/ё/g, 'е').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Список групп (копии) в порядке галереи. */
export function listBoocaGroups(): BoocaGroup[] {
  return DATA.groups.map((group) => ({
    ...group,
    motions: group.motions.map(cloneMotion),
  }));
}

/** Список паков (копии) в порядке групп. */
export function listBoocaPacks(): BoocaPack[] {
  return DATA.packs.map((pack) => ({
    ...pack,
    phases: pack.phases.map((phase) => ({ ...phase })),
    equipment: [...pack.equipment],
  }));
}

/**
 * Движения с фильтрами group/tier/query. Порядок детерминирован (порядок групп и галереи).
 * query: все слова должны найтись в нормализованной строке «имя + slug + группа (id/RU/EN)».
 */
export function listBoocaMotions(opts?: BoocaMotionFilter): BoocaMotion[] {
  const groupFilter = opts?.group;
  const tierFilter = opts?.tier;
  const tokens = normalizeBoocaQuery(opts?.query ?? '')
    .split(' ')
    .filter(Boolean);
  const out: BoocaMotion[] = [];
  for (const group of DATA.groups) {
    if (groupFilter !== undefined && group.id !== groupFilter) continue;
    const groupHay = normalizeBoocaQuery(`${group.id} ${group.label} ${group.labelEn ?? ''}`);
    for (const motion of group.motions) {
      if (tierFilter !== undefined && motion.tier !== tierFilter) continue;
      if (tokens.length > 0) {
        const motionHay = normalizeBoocaQuery(`${motion.name} ${motion.slug}`);
        const hay = `${motionHay} ${groupHay}`;
        if (!tokens.every((token) => hay.includes(token))) continue;
      }
      out.push(cloneMotion(motion));
    }
  }
  return out;
}

/** RU-подпись тира: verified → «Проверено», partly → «Частично подтверждено», calculated → «Расчётная оценка». */
export function boocaTierLabel(tier: BoocaTier): string {
  return TIERS.includes(tier) ? BOOCA_TIER_LABELS[tier] : BOOCA_TIER_LABELS.calculated;
}

/** Сводка: всего/по тирам/групп. */
export function boocaStats(): BoocaStats {
  let total = 0;
  let verified = 0;
  let partly = 0;
  let calculated = 0;
  for (const group of DATA.groups) {
    for (const motion of group.motions) {
      total += 1;
      if (motion.tier === 'verified') verified += 1;
      else if (motion.tier === 'partly') partly += 1;
      else calculated += 1;
    }
  }
  return { total, verified, partly, calculated, groups: DATA.groups.length };
}

/** Фазы пака (копии) — шапка первого блока (offset 0); неизвестный пак → []. */
export function boocaPhasesForPack(packId: string): BoocaPackPhase[] {
  const pack = DATA.packs.find((item) => item.id === packId);
  if (!pack) return [];
  return pack.phases.map((phase) => ({ ...phase }));
}

/**
 * Фазы движения (копии): собственные из его JSON-заголовка; для legacy-записей без phases —
 * фазы пака из явного аргумента `pack` (объект или id), иначе по `motion.pack`; нет данных → [].
 */
export function boocaPhasesForMotion(motion: BoocaMotion, pack?: BoocaPack | string | null): BoocaPackPhase[] {
  if (Array.isArray(motion.phases) && motion.phases.length > 0) {
    return motion.phases.map((phase) => ({ ...phase }));
  }
  if (pack && typeof pack === 'object' && Array.isArray(pack.phases) && pack.phases.length > 0) {
    return pack.phases.map((phase) => ({ ...phase }));
  }
  const packId = typeof pack === 'string' ? pack : pack ? pack.id : motion.pack;
  return packId ? boocaPhasesForPack(packId) : [];
}

/**
 * Длительность движения, с: собственная `durationSec`, иначе `frames / fps`,
 * иначе длительность пака (аргумент `pack` или `motion.pack`); нет данных → null.
 */
export function boocaMotionDurationSec(motion: BoocaMotion, pack?: BoocaPack | string | null): number | null {
  if (typeof motion.durationSec === 'number' && Number.isFinite(motion.durationSec)) return motion.durationSec;
  if (
    typeof motion.frames === 'number' &&
    Number.isFinite(motion.frames) &&
    typeof motion.fps === 'number' &&
    Number.isFinite(motion.fps) &&
    motion.fps > 0
  ) {
    return Math.round((motion.frames / motion.fps) * 1000) / 1000;
  }
  if (pack && typeof pack === 'object' && typeof pack.durationSec === 'number' && Number.isFinite(pack.durationSec)) {
    return pack.durationSec;
  }
  const packId = typeof pack === 'string' ? pack : pack ? pack.id : motion.pack;
  if (!packId) return null;
  const found = DATA.packs.find((item) => item.id === packId);
  return found ? found.durationSec : null;
}

/** Дата генерации данных (фиксированная строка из импортёра, не текущее время). */
export function boocaGeneratedAt(): string {
  return DATA.generatedAt;
}
