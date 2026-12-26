/**
 * arm-program-library.ts — wave 9: единая библиотека готовых ARM-программ.
 *
 * Два существующих источника (без новых фактов, без Date/random):
 *  - ARM_CYCLE_LIBRARY → kind 'cycle', id `cycle:${c.id}`, недели/описание из шаблона;
 *  - ARM_SPLIT_PATTERNS → kind 'split', id `split:${p.id}`, окно планирования 6 нед
 *    (4 — для пика/поддержания/дороги: сплит не задаёт длину, это окно по умолчанию).
 *
 * Уровень: цикл — минимальный доступный уровень из c.level (enhanced → advanced);
 * сплит — 'any', если уровней несколько, иначе единственный ('enhanced' → 'advanced').
 * Запись уровня 'any' проходит любой фильтр уровня.
 * Дисциплина нормализуется к 'armwrestling' | 'armlifting' | 'both'
 * (hybrid/any цикла и гибридные сплиты → 'both').
 * Теги — только по реальным полям/словам названия и описания (регулярки ниже).
 */
import { ARM_CYCLE_LIBRARY, type ArmCycleTemplate } from './arm-cycle-library.engine';
import { ARM_SPLIT_PATTERNS, type SplitPattern } from './arm-split-patterns';
import { ARM_PROGRAM_LIBRARY_EN } from '../../data/arm-programs-en';

export * from '../../data/arm-programs-en';

export type ArmProgramKind = 'cycle' | 'split';
export type ArmProgramLevel = 'beginner' | 'intermediate' | 'advanced' | 'any';
export type ArmProgramDiscipline = 'armwrestling' | 'armlifting' | 'both';

export interface ArmProgramEntry {
  id: string;
  title: string;
  kind: ArmProgramKind;
  discipline: string;
  weeks: number;
  level: ArmProgramLevel;
  tags: string[];
  description: string;
  patternId?: string;
  cycleId?: string;
  source: string;
  /** EN-локализация (аддитивно; RU-поля выше остаются дефолтом). */
  titleEn?: string;
  descriptionEn?: string;
  tagsEn?: string[];
}

export interface ArmProgramFilters {
  query?: string;
  discipline?: string | 'all';
  level?: string | 'all';
  kind?: ArmProgramKind | 'all';
  weeksMin?: number;
  weeksMax?: number;
  tag?: string | null;
}

export interface ArmProgramExtraInput {
  level?: string;
  goal?: string;
  technique?: string;
  weeks?: number;
}

/**
 * Вход для buildArmPlan:
 *  - split: `patternId` (валидный ARM_SPLIT_PATTERNS) — готов к передаче в билдер;
 *  - cycle: `cycleId` (валидный ARM_CYCLE_LIBRARY) — билдер применяет фазы цикла;
 *    сплит для цикла helper не навязывает (patternId опущен, выбор — за вызывающим).
 */
export interface ArmProgramPlanInput {
  discipline: 'armwrestling' | 'armlifting' | 'hybrid';
  patternId?: string;
  cycleId?: string;
  level: string;
  goal: 'strength' | 'peaking' | 'hypertrophy' | 'endurance' | 'maintenance';
  technique: 'hook' | 'toproll' | 'press' | 'balanced';
  weeks: number;
}

const GOALS = ['strength', 'peaking', 'hypertrophy', 'endurance', 'maintenance'] as const;
const TECHNIQUES = ['hook', 'toproll', 'press', 'balanced'] as const;

function normalizeDiscipline(raw: string): ArmProgramDiscipline {
  if (raw === 'armwrestling' || raw === 'armlifting') return raw;
  return 'both';
}

/** Минимальный доступный уровень цикла: enhanced трактуется как advanced. */
function cycleLevel(levels: string[]): ArmProgramLevel {
  if (levels.includes('beginner')) return 'beginner';
  if (levels.includes('intermediate')) return 'intermediate';
  if (levels.includes('advanced') || levels.includes('enhanced')) return 'advanced';
  return 'any';
}

/** Сплит: несколько разных уровней → 'any'; один (enhanced → advanced) → он. */
function splitLevel(levels: string[]): ArmProgramLevel {
  const uniq = Array.from(new Set(levels.map((l) => (l === 'enhanced' ? 'advanced' : l))));
  if (uniq.length !== 1) return 'any';
  const only = uniq[0];
  return only === 'beginner' || only === 'intermediate' || only === 'advanced' ? only : 'any';
}

/** Дисциплина сплита по id/названию (поле direction у всех 'both' и не различает). */
function splitDiscipline(p: SplitPattern): ArmProgramDiscipline {
  const id = String(p.id || '').toLowerCase();
  const text = `${p.id} ${p.name}`.toLowerCase();
  if (/hybrid|гибрид/.test(text)) return 'both';
  if (id.startsWith('grip_') || id.includes('armlifting') || /армлифтинг/.test(text)) return 'armlifting';
  if (id.startsWith('arm_') || /армрестлинг/.test(text)) return 'armwrestling';
  return p.direction === 'both' ? 'both' : 'armwrestling';
}

/** Окно планирования сплита: 4 нед для пика/поддержания/дороги, иначе 6 нед. */
function splitWeeks(p: SplitPattern): number {
  return /peaking|maintenance|travel/.test(String(p.id || '')) ? 4 : 6;
}

interface TagRule {
  tag: string;
  re: RegExp;
}

const CYCLE_TAG_RULES: TagRule[] = [
  { tag: 'женский', re: /женск|women/i },
  { tag: 'возврат', re: /возврат|травм|injury/i },
  { tag: 'пик', re: /пик|peaking/i },
  { tag: 'toproll', re: /toproll|топролл|верховик/i },
  { tag: 'hook', re: /hook|крюк/i },
  { tag: 'press', re: /press|жим/i },
  { tag: 'coc', re: /\bcoc\b/i },
  { tag: 'синглы', re: /сингл|singles/i },
  { tag: 'pinch', re: /pinch|щипок/i },
  { tag: 'axle', re: /axle|аполлон/i },
  { tag: 'bloodflow', re: /bloodflow|blood flow/i },
  { tag: 'хват', re: /хват|grip/i },
];

const SPLIT_TAG_RULES: TagRule[] = [
  { tag: 'стол', re: /стол|table/i },
  { tag: 'хват', re: /хват|grip/i },
  { tag: 'армлифтинг', re: /армлифтинг|armlifting/i },
  { tag: 'гибрид', re: /гибрид|hybrid/i },
  { tag: 'женский', re: /женск|women/i },
  { tag: '40+', re: /40\+|masters40/i },
  { tag: 'пик', re: /пик|peaking|контест/i },
  { tag: 'home', re: /дом|home/i },
  { tag: 'travel', re: /дорож|travel|командиров/i },
  { tag: 'press', re: /press|жим/i },
  { tag: 'toproll', re: /toproll|пронац/i },
  { tag: 'hook', re: /hook|крюк|\bcup\b/i },
  { tag: '6×', re: /6\s*×/ },
];

function addTag(out: string[], tag: string): void {
  if (!out.includes(tag)) out.push(tag);
}

function cycleTags(c: ArmCycleTemplate): string[] {
  const out: string[] = [];
  const disc = normalizeDiscipline(c.discipline);
  addTag(out, disc === 'armwrestling' ? 'армрестлинг' : disc === 'armlifting' ? 'армлифтинг' : 'гибрид');
  if (c.tablePerWeek > 0) addTag(out, 'стол');
  const text = `${c.name} ${c.note}`;
  for (const rule of CYCLE_TAG_RULES) if (rule.re.test(text)) addTag(out, rule.tag);
  return out;
}

function splitTags(p: SplitPattern): string[] {
  const out: string[] = [];
  const text = `${p.name} ${p.description} ${p.id}`;
  for (const rule of SPLIT_TAG_RULES) if (rule.re.test(text)) addTag(out, rule.tag);
  return out;
}

function buildLibrary(): ArmProgramEntry[] {
  const out: ArmProgramEntry[] = [];
  const seen = new Set<string>();
  const push = (entry: ArmProgramEntry) => {
    if (seen.has(entry.id)) return;
    seen.add(entry.id);
    out.push(entry);
  };
  for (const c of ARM_CYCLE_LIBRARY) {
    const id = `cycle:${c.id}`;
    const en = ARM_PROGRAM_LIBRARY_EN[id];
    push({
      id,
      title: c.name,
      kind: 'cycle',
      discipline: normalizeDiscipline(c.discipline),
      weeks: c.weeks,
      level: cycleLevel(c.level),
      tags: cycleTags(c),
      description: c.note,
      cycleId: c.id,
      source: 'ARM_CYCLE_LIBRARY',
      ...(en ? { titleEn: en.title, descriptionEn: en.description, tagsEn: en.tags.slice() } : {}),
    });
  }
  for (const p of ARM_SPLIT_PATTERNS) {
    const id = `split:${p.id}`;
    const en = ARM_PROGRAM_LIBRARY_EN[id];
    push({
      id,
      title: p.name,
      kind: 'split',
      discipline: splitDiscipline(p),
      weeks: splitWeeks(p),
      level: splitLevel(p.level),
      tags: splitTags(p),
      description: p.description,
      patternId: p.id,
      source: 'ARM_SPLIT_PATTERNS',
      ...(en ? { titleEn: en.title, descriptionEn: en.description, tagsEn: en.tags.slice() } : {}),
    });
  }
  return out;
}

/** Стабильный порядок: циклы (порядок ARM_CYCLE_LIBRARY), затем сплиты (порядок ARM_SPLIT_PATTERNS). */
export const ARM_PROGRAM_LIBRARY: ArmProgramEntry[] = buildLibrary();

/**
 * Фильтр библиотеки ARM-программ (стабильный порядок входа сохраняется).
 *  - `filters` может быть null/undefined → без фильтров;
 *  - `level: 'all' | 'any'` — wildcard (без фильтра уровня); записи уровня 'any'
 *    («любой уровень») проходят любой конкретный фильтр, `enhanced` → `advanced`;
 *  - `discipline: 'all'` — wildcard; `discipline: 'both'` — записи с discipline 'both'
 *    (и wildcard-записи 'all'); конкретная дисциплина включает также 'both'-записи;
 *  - отсутствующие/битые `tags` у записи трактуются как пустой список.
 */
export function filterArmPrograms(list: ArmProgramEntry[], filters: ArmProgramFilters = {}): ArmProgramEntry[] {
  const f: ArmProgramFilters = filters && typeof filters === 'object' ? filters : {};
  const q = String(f.query ?? '')
    .trim()
    .toLowerCase();
  const discRaw = String(f.discipline ?? 'all')
    .trim()
    .toLowerCase();
  const levelRaw = String(f.level ?? 'all')
    .trim()
    .toLowerCase();
  const disc = discRaw && discRaw !== 'all' ? discRaw : '';
  const levelWant = levelRaw && levelRaw !== 'all' && levelRaw !== 'any' ? levelRaw : '';
  const levelAlt = levelWant === 'enhanced' ? 'advanced' : levelWant;
  const kind = f.kind && f.kind !== 'all' ? f.kind : null;
  const hasMin = typeof f.weeksMin === 'number' && Number.isFinite(f.weeksMin);
  const hasMax = typeof f.weeksMax === 'number' && Number.isFinite(f.weeksMax);
  const tag = f.tag ? String(f.tag).trim().toLowerCase() : '';

  return list.filter((entry) => {
    const tags = Array.isArray(entry.tags) ? entry.tags : [];
    const tagsEn = Array.isArray(entry.tagsEn) ? entry.tagsEn : [];
    if (kind && entry.kind !== kind) return false;
    if (disc && entry.discipline !== disc && entry.discipline !== 'both' && entry.discipline !== 'all') return false;
    if (levelWant && entry.level !== 'any' && entry.level !== levelWant && entry.level !== levelAlt) return false;
    if (hasMin && entry.weeks < (f.weeksMin as number)) return false;
    if (hasMax && entry.weeks > (f.weeksMax as number)) return false;
    if (tag && ![...tags, ...tagsEn].some((t) => String(t).toLowerCase() === tag)) return false;
    if (q) {
      const hay =
        `${entry.title ?? ''} ${entry.description ?? ''} ${tags.join(' ')} ${entry.id ?? ''} ${entry.titleEn ?? ''} ${entry.descriptionEn ?? ''} ${tagsEn.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function planDiscipline(entry: ArmProgramEntry): 'armwrestling' | 'armlifting' | 'hybrid' {
  if (entry.discipline === 'armlifting') return 'armlifting';
  if (entry.discipline === 'armwrestling') return 'armwrestling';
  return 'hybrid';
}

/**
 * Преобразовать запись библиотеки во вход buildArmPlan.
 * Сплит → patternId; цикл → cycleId (без навязанного сплита).
 * Уровень: `extra.level` принимается только из 'beginner' | 'intermediate' | 'advanced'
 * (регистр/пробелы нормализуются); 'any' и любые неизвестные значения игнорируются →
 * конкретный `entry.level`, иначе 'intermediate'.
 * Неизвестные goal/technique → 'strength'/'balanced'; weeks — из extra или запись (1..52).
 */
export function armProgramToPlanInput(entry: ArmProgramEntry, extra: ArmProgramExtraInput = {}): ArmProgramPlanInput {
  const extraLevelRaw = typeof extra.level === 'string' ? extra.level.trim().toLowerCase() : '';
  const extraLevel =
    extraLevelRaw === 'beginner' || extraLevelRaw === 'intermediate' || extraLevelRaw === 'advanced'
      ? extraLevelRaw
      : null;
  const entryLevel =
    entry.level === 'beginner' || entry.level === 'intermediate' || entry.level === 'advanced'
      ? entry.level
      : 'intermediate';
  const level = extraLevel ?? entryLevel;
  const goal = (GOALS as readonly string[]).includes(String(extra.goal))
    ? (extra.goal as ArmProgramPlanInput['goal'])
    : 'strength';
  const technique = (TECHNIQUES as readonly string[]).includes(String(extra.technique))
    ? (extra.technique as ArmProgramPlanInput['technique'])
    : 'balanced';
  const rawWeeks =
    typeof extra.weeks === 'number' && Number.isFinite(extra.weeks) && extra.weeks > 0 ? extra.weeks : entry.weeks;
  const weeks = Math.max(1, Math.min(52, Math.round(rawWeeks)));
  const base: ArmProgramPlanInput = {
    discipline: planDiscipline(entry),
    level,
    goal,
    technique,
    weeks,
  };
  if (entry.kind === 'split' && entry.patternId) return { ...base, patternId: entry.patternId };
  if (entry.kind === 'cycle' && entry.cycleId) return { ...base, cycleId: entry.cycleId };
  return base;
}
