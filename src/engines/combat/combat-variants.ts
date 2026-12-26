/**
 * combat-variants.ts — A/B варианты плана (E6).
 *
 * В боевом конструкторе нельзя было ни сохранить «два варианта сборки», ни
 * сравнить их, ни вернуться к вчерашнему решению, не пересобирая всё заново.
 * Вариант = снимок плана + ключевые входы; хранится отдельно от плана,
 * чтобы сборка не затирала историю решений.
 */
import type { CombatPlan, CombatInput } from './combat.types';
import { getCombatStyleVariant } from './combat-discipline-variants';

export const COMBAT_VARIANTS_KEY = 'he_combat_variants_v1';
export const COMBAT_VARIANTS_CAP = 10;

export interface CombatVariant {
  id: string;
  name: string;
  createdAt: string;
  /** Снимок плана для сравнения и возврата. */
  plan: CombatPlan;
  /** Ключевые входы — по ним строится diff «почему варианты разные». */
  inputs: {
    discipline: string;
    goal: string;
    level: string;
    weeks: number;
    daysPerWeek: number;
    patternId: string;
  };
  totalSets: number;
  tonnage: number;
  hasFight: boolean;
  hasWeightCut: boolean;
}

/** Ключевые входы плана — единственный источник для diff. */
export function variantInputs(plan: CombatPlan | null | undefined): CombatVariant['inputs'] {
  const s: any = plan?.inputSnapshot || {};
  return {
    discipline: s.discipline || plan?.discipline || '—',
    goal: s.goal || plan?.goal || '—',
    level: s.level || plan?.level || '—',
    weeks: num(s.weeks ?? plan?.weeks),
    daysPerWeek: num(s.daysPerWeek),
    patternId: s.patternId || plan?.patternId || '—',
  };
}

function num(v: any): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function planTotals(plan: CombatPlan): { sets: number; tonnage: number } {
  let sets = 0,
    tonnage = 0;
  for (const w of plan.weeksData || []) {
    sets += num(w.totalSets);
    tonnage += num((w as any).totalTonnage);
  }
  return { sets, tonnage };
}

/** FNV-1a 32-bit: короткая детерминированная подпись (без RNG/Date.now). */
function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/**
 * Подпись состава плана: «неделя.день.упражнение» всех сессий, отсортированные.
 * Две разные сборки с одинаковыми суммами (разные упражнения/длина) больше не
 * получают один id — раньше второй вариант молча вытеснял первый в addCombatVariant.
 */
function compositionSignature(plan: CombatPlan): string {
  const rows: string[] = [];
  for (const w of plan.weeksData || []) {
    for (const sess of w.sessions || []) {
      for (const ex of sess.exercises || []) {
        // RIR/вес/сеты входят в подпись: A/B, различающиеся только интенсивностью,
        // больше не делят id (иначе второй молча вытеснял первый).
        const setsSig = (ex.workSets || []).map((s: any) => `${s.weight}/${s.reps}/${s.rir}`).join(',');
        rows.push(
          `${w.week ?? '?'}.${sess.day ?? '?'}.${ex.id || '?'}:${ex.weight ?? 0}:${ex.rir ?? 0}:${ex.sets ?? 0}:${setsSig}`,
        );
      }
    }
  }
  return fnv1a(rows.sort().join('|'));
}

export function variantFromPlan(plan: CombatPlan, name: string, now = new Date().toISOString()): CombatVariant {
  const { sets, tonnage } = planTotals(plan);
  const s: any = plan?.inputSnapshot || {};
  const inputs = variantInputs(plan);
  return {
    // id детерминирован по содержимому: повторное сохранение того же плана
    // не плодит дубли, и вариант переживает перезагрузку. Префикс — прежний
    // (суммы/сплит/дни), дальше дисциплина, недели и подпись состава.
    id: `cv_${sets}_${tonnage}_${inputs.patternId}_${inputs.daysPerWeek}_${inputs.discipline}_${inputs.weeks}_${compositionSignature(plan)}`,
    name: (name || '').trim() || `Вариант ${plan.weeks}нд`,
    createdAt: now,
    plan,
    inputs,
    totalSets: sets,
    tonnage,
    hasFight: typeof s.fightDate === 'string' && !!s.fightDate,
    hasWeightCut: num(s.weightCutKg) > 0 || !!s.weightCutProtocol,
  };
}

export function isCombatVariantShape(raw: any): boolean {
  if (!raw || typeof raw !== 'object') return false;
  if (typeof raw.id !== 'string' || !raw.id) return false;
  if (typeof raw.name !== 'string') return false;
  if (!raw.plan || typeof raw.plan !== 'object') return false;
  if (!Array.isArray(raw.plan.weeksData)) return false;
  if (!raw.inputs || typeof raw.inputs !== 'object') return false;
  return true;
}

export function loadCombatVariants(): CombatVariant[] {
  try {
    const raw = localStorage.getItem(COMBAT_VARIANTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isCombatVariantShape).slice(-COMBAT_VARIANTS_CAP);
  } catch {
    return [];
  }
}

export function saveCombatVariants(list: CombatVariant[]): boolean {
  try {
    localStorage.setItem(COMBAT_VARIANTS_KEY, JSON.stringify(list.slice(-COMBAT_VARIANTS_CAP)));
    return true;
  } catch {
    return false;
  }
}

/** Добавить/заменить вариант. Один и тот же id перезаписывается, кап 10. */
export function addCombatVariant(plan: CombatPlan, name: string, now?: string): CombatVariant[] {
  const v = variantFromPlan(plan, name, now);
  const list = loadCombatVariants().filter((x) => x.id !== v.id);
  list.push(v);
  return saveCombatVariants(list) ? list : loadCombatVariants();
}

export function removeCombatVariant(id: string): CombatVariant[] {
  const list = loadCombatVariants().filter((x) => x.id !== id);
  saveCombatVariants(list);
  return list;
}

/** P1-7: направление изменения B относительно A (для числовых метрик). */
export type CombatVariantMetricDirection = 'more' | 'less' | 'equal' | 'none';

export interface VariantDiffRow {
  key: keyof CombatVariant['inputs'] | 'totalSets' | 'tonnage' | 'fight' | 'weightCut';
  label: string;
  a: string;
  b: string;
  changed: boolean;
  /** P1-7: больше/меньше/равно для числовых строк; none — строки/нет данных. */
  direction: CombatVariantMetricDirection;
}

const INPUT_LABELS: Record<string, string> = {
  discipline: 'Вид спорта',
  goal: 'Цель',
  level: 'Уровень',
  weeks: 'Недели',
  daysPerWeek: 'Дней/нед',
  patternId: 'Сплит',
};

function finiteNumberOrNull(v: any): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function numericDirection(a: number | null, b: number | null): CombatVariantMetricDirection {
  if (a == null || b == null) return 'none';
  return b > a ? 'more' : b < a ? 'less' : 'equal';
}

/**
 * Diff двух вариантов. Возвращает ТОЛЬКО изменившиеся строки + ключевые
 * метрики; полная таблица одинаковых строк засоряла бы экран.
 */
export function diffCombatVariants(a: CombatVariant, b: CombatVariant): VariantDiffRow[] {
  const rows: VariantDiffRow[] = [];
  for (const k of Object.keys(INPUT_LABELS) as (keyof CombatVariant['inputs'])[]) {
    const rawA = a.inputs?.[k];
    const rawB = b.inputs?.[k];
    const av = String(rawA ?? '—');
    const bv = String(rawB ?? '—');
    const isNumericInput = k === 'weeks' || k === 'daysPerWeek';
    const direction: CombatVariantMetricDirection = isNumericInput
      ? numericDirection(finiteNumberOrNull(rawA), finiteNumberOrNull(rawB))
      : av === bv
        ? 'equal'
        : 'none';
    rows.push({ key: k, label: INPUT_LABELS[k], a: av, b: bv, changed: av !== bv, direction });
  }
  const push = (key: any, label: string, av: any, bv: any, direction: CombatVariantMetricDirection) =>
    rows.push({ key, label, a: String(av), b: String(bv), changed: String(av) !== String(bv), direction });
  const aSets = finiteNumberOrNull(a.totalSets);
  const bSets = finiteNumberOrNull(b.totalSets);
  const aTonnage = finiteNumberOrNull(a.tonnage);
  const bTonnage = finiteNumberOrNull(b.tonnage);
  push('totalSets', 'Сетов за цикл', aSets ?? '—', bSets ?? '—', numericDirection(aSets, bSets));
  push('tonnage', 'Тоннаж, кг', aTonnage ?? '—', bTonnage ?? '—', numericDirection(aTonnage, bTonnage));
  const fightA = a.hasFight ? 'да' : 'нет';
  const fightB = b.hasFight ? 'да' : 'нет';
  push('fight', 'Бой', fightA, fightB, fightA === fightB ? 'equal' : 'none');
  const cutA = a.hasWeightCut ? 'да' : 'нет';
  const cutB = b.hasWeightCut ? 'да' : 'нет';
  push('weightCut', 'Сгон', cutA, cutB, cutA === cutB ? 'equal' : 'none');
  return rows;
}

// ─── P1-7: сводные метрики вариантов A/B ────────────────────────────────────
//
// Сравниваем не только входы, но и то, что реально получилось в плане:
// недели/сессии/сеты/тоннаж из weeksData, распределение фаз, делоды/таперы,
// impact load (если сводка есть), старт/бой и стиль/дисциплина/цель.
// Никаких Date.now и выдуманных нулей: нет поля → null / «—».

const VARIANT_DISCIPLINE_LABEL: Record<string, string> = {
  boxing: 'Бокс',
  mma: 'ММА',
  wrestling: 'Борьба',
  kickboxing: 'Кикбоксинг',
  general: 'Общая',
};

const VARIANT_GOAL_LABEL: Record<string, string> = {
  power: 'Взрывная сила',
  endurance: 'Силовая выносливость',
  maintenance: 'Поддержание',
  camp: 'Кэмп к бою',
  weight_cut: 'Весогонка',
};

const VARIANT_LEVEL_LABEL: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'На курсе',
};

const VARIANT_FIGHT_STYLE_LABEL: Record<string, string> = {
  striker: 'Ударник',
  grappler: 'Борец',
  hybrid: 'Гибрид',
};

const VARIANT_PHASE_LABEL: Record<string, string> = {
  accumulation: 'Накопление',
  transmutation: 'Трансформация',
  realization: 'Реализация',
  gpp: 'ОФП',
  power: 'Сила',
  taper: 'Тапер',
  deload: 'Разгрузка',
  conjugate: 'Сопряжённая',
  linear: 'Линейная',
};

/** Канонический порядок фаз — чтобы одинаковая раскладка не считалась разной. */
const VARIANT_PHASE_ORDER = [
  'accumulation',
  'transmutation',
  'realization',
  'gpp',
  'power',
  'taper',
  'deload',
  'conjugate',
  'linear',
];

export type CombatVariantMetricGroup = 'summary' | 'phases' | 'impact' | 'context';

export interface CombatVariantMetricRow {
  key: string;
  group: CombatVariantMetricGroup;
  label: string;
  /** Готовые строки для UI: «—», если данных нет. */
  a: string;
  b: string;
  aNum: number | null;
  bNum: number | null;
  /** B − A для числовых метрик; null, если сравнить нельзя. */
  delta: number | null;
  /** B относительно A: больше/меньше/равно; none — текст/нет данных. */
  direction: CombatVariantMetricDirection;
  changed: boolean;
  /** true, если хотя бы у одного варианта поле отсутствует. */
  missing: boolean;
}

interface VariantMetricSummary {
  weeks: number | null;
  sessions: number | null;
  sets: number | null;
  tonnage: number | null;
  phases: string | null;
  deloadWeeks: number | null;
  taperWeeks: number | null;
  impactJumpSets: number | null;
  impactPlyoSets: number | null;
  impactHardSpar: number | null;
  startDate: string | null;
  fightDate: string | null;
  fightStyle: string | null;
  styleVariant: string | null;
  discipline: string | null;
  goal: string | null;
  level: string | null;
}

function nonEmptyText(v: any): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s && s !== '—' ? s : null;
}

function weekSessionsCount(w: any): number | null {
  return Array.isArray(w?.sessions) ? w.sessions.length : null;
}

function weekSetsCount(w: any): number | null {
  const fact = finiteNumberOrNull(w?.totalSets);
  if (fact != null) return fact;
  if (!Array.isArray(w?.sessions)) return null;
  let sum = 0;
  for (const s of w.sessions) {
    if (!Array.isArray(s?.exercises)) return null;
    for (const e of s.exercises) {
      const sets = finiteNumberOrNull(e?.sets);
      if (sets == null) return null;
      sum += sets;
    }
  }
  return sum;
}

function weekTonnageValue(w: any): number | null {
  const fact = finiteNumberOrNull(w?.totalTonnage);
  if (fact != null) return fact;
  if (!Array.isArray(w?.sessions)) return null;
  let sum = 0;
  for (const s of w.sessions) {
    if (!Array.isArray(s?.exercises)) return null;
    for (const e of s.exercises) {
      if (!Array.isArray(e?.workSets)) return null;
      for (const ws of e.workSets) {
        const weight = finiteNumberOrNull(ws?.weight);
        const reps = finiteNumberOrNull(ws?.reps);
        if (weight == null || reps == null) return null;
        sum += weight * reps;
      }
    }
  }
  return sum;
}

function sumOverWeeks(weeks: any[] | null, fn: (w: any) => number | null): number | null {
  if (!weeks || !weeks.length) return null;
  let total = 0;
  for (const w of weeks) {
    const v = fn(w);
    if (v == null) return null;
    total += v;
  }
  return total;
}

function phaseDistribution(weeks: any[] | null): string | null {
  if (!weeks || !weeks.length) return null;
  const counts = new Map<string, number>();
  let total = 0;
  for (const w of weeks) {
    const phase = nonEmptyText(w?.phase);
    if (!phase) continue;
    counts.set(phase, (counts.get(phase) || 0) + 1);
    total++;
  }
  if (!total) return null;
  const ordered = [...counts.keys()].sort((x, y) => {
    const ix = VARIANT_PHASE_ORDER.indexOf(x);
    const iy = VARIANT_PHASE_ORDER.indexOf(y);
    if (ix !== -1 && iy !== -1) return ix - iy;
    if (ix !== -1) return -1;
    if (iy !== -1) return 1;
    return x < y ? -1 : x > y ? 1 : 0;
  });
  return ordered
    .map((p) => `${VARIANT_PHASE_LABEL[p] || p} ${Math.round(((counts.get(p) || 0) / total) * 100)}%`)
    .join(' · ');
}

function variantMetricSummary(v: CombatVariant): VariantMetricSummary {
  const plan: any = v?.plan || {};
  const weeks: any[] | null = Array.isArray(plan.weeksData) && plan.weeksData.length > 0 ? plan.weeksData : null;
  const snap: any = plan.inputSnapshot && typeof plan.inputSnapshot === 'object' ? plan.inputSnapshot : {};
  const inputs: any = v?.inputs && typeof v.inputs === 'object' ? v.inputs : {};
  const impact: any = plan.impactLoad && typeof plan.impactLoad === 'object' ? plan.impactLoad : null;

  const discRaw = nonEmptyText(snap.discipline) || nonEmptyText(plan.discipline) || nonEmptyText(inputs.discipline);
  const goalRaw = nonEmptyText(snap.goal) || nonEmptyText(plan.goal) || nonEmptyText(inputs.goal);
  const levelRaw = nonEmptyText(snap.level) || nonEmptyText(plan.level) || nonEmptyText(inputs.level);
  const styleRaw = nonEmptyText(snap.styleVariant);
  const styleInfo = styleRaw ? getCombatStyleVariant(styleRaw) : null;
  const fightStyleRaw = nonEmptyText(snap.fightStyle);

  return {
    weeks: weeks ? weeks.length : null,
    sessions: sumOverWeeks(weeks, weekSessionsCount),
    sets: sumOverWeeks(weeks, weekSetsCount),
    tonnage: sumOverWeeks(weeks, weekTonnageValue),
    phases: phaseDistribution(weeks),
    deloadWeeks: weeks ? weeks.reduce((a, w) => a + (w?.deload ? 1 : 0), 0) : null,
    taperWeeks: weeks ? weeks.reduce((a, w) => a + (w?.taper ? 1 : 0), 0) : null,
    impactJumpSets: impact ? finiteNumberOrNull(impact.jumpSets) : null,
    impactPlyoSets: impact ? finiteNumberOrNull(impact.plyoSets) : null,
    impactHardSpar: impact ? finiteNumberOrNull(impact.hardSparSessions) : null,
    startDate: nonEmptyText(snap.startDate),
    fightDate: nonEmptyText(snap.fightDate),
    fightStyle: fightStyleRaw ? VARIANT_FIGHT_STYLE_LABEL[fightStyleRaw] || fightStyleRaw : null,
    styleVariant: styleRaw ? styleInfo?.label || styleRaw : null,
    discipline: discRaw ? VARIANT_DISCIPLINE_LABEL[discRaw] || discRaw : null,
    goal: goalRaw ? VARIANT_GOAL_LABEL[goalRaw] || goalRaw : null,
    level: levelRaw ? VARIANT_LEVEL_LABEL[levelRaw] || levelRaw : null,
  };
}

function buildMetricRow(
  key: string,
  group: CombatVariantMetricGroup,
  label: string,
  aVal: number | string | null,
  bVal: number | string | null,
  numeric: boolean,
): CombatVariantMetricRow {
  const aMissing = aVal == null;
  const bMissing = bVal == null;
  const a = aMissing ? '—' : String(aVal);
  const b = bMissing ? '—' : String(bVal);
  const aNum = numeric && typeof aVal === 'number' && Number.isFinite(aVal) ? aVal : null;
  const bNum = numeric && typeof bVal === 'number' && Number.isFinite(bVal) ? bVal : null;
  let direction: CombatVariantMetricDirection = 'none';
  let delta: number | null = null;
  if (aNum != null && bNum != null) {
    delta = Math.round((bNum - aNum) * 100) / 100;
    direction = delta > 0 ? 'more' : delta < 0 ? 'less' : 'equal';
  } else if (!aMissing && !bMissing) {
    direction = a === b ? 'equal' : 'none';
  }
  return {
    key,
    group,
    label,
    a,
    b,
    aNum,
    bNum,
    delta,
    direction,
    changed: a !== b,
    missing: aMissing || bMissing,
  };
}

/**
 * P1-7: чистое сравнение сводных метрик двух вариантов.
 * Возвращает полный список строк (в отличие от diffCombatVariants, который
 * показывает только отличия), с направлением «больше/меньше/равно» и честными
 * «—»/null там, где в сохранённом плане нет данных.
 */
export function compareCombatVariantMetrics(a: CombatVariant, b: CombatVariant): CombatVariantMetricRow[] {
  const am = variantMetricSummary(a);
  const bm = variantMetricSummary(b);
  return [
    buildMetricRow('weeks', 'summary', 'Длительность, нед', am.weeks, bm.weeks, true),
    buildMetricRow('sessions', 'summary', 'Сессий', am.sessions, bm.sessions, true),
    buildMetricRow('sets', 'summary', 'Сетов всего', am.sets, bm.sets, true),
    buildMetricRow('tonnage', 'summary', 'Тоннаж всего, кг', am.tonnage, bm.tonnage, true),
    buildMetricRow('phases', 'phases', 'Фазы, % недель', am.phases, bm.phases, false),
    buildMetricRow('deloadWeeks', 'phases', 'Недель разгрузки', am.deloadWeeks, bm.deloadWeeks, true),
    buildMetricRow('taperWeeks', 'phases', 'Недель тапера', am.taperWeeks, bm.taperWeeks, true),
    buildMetricRow('impactJumpSets', 'impact', 'Ударные сеты (jump)', am.impactJumpSets, bm.impactJumpSets, true),
    buildMetricRow('impactPlyoSets', 'impact', 'Прыжковые сеты (plyo)', am.impactPlyoSets, bm.impactPlyoSets, true),
    buildMetricRow('impactHardSpar', 'impact', 'Жёсткие спарринги/нед', am.impactHardSpar, bm.impactHardSpar, true),
    buildMetricRow('startDate', 'context', 'Старт', am.startDate, bm.startDate, false),
    buildMetricRow('fightDate', 'context', 'Бой', am.fightDate, bm.fightDate, false),
    buildMetricRow('fightStyle', 'context', 'Стиль боя', am.fightStyle, bm.fightStyle, false),
    buildMetricRow('styleVariant', 'context', 'Вариант стиля', am.styleVariant, bm.styleVariant, false),
    buildMetricRow('discipline', 'context', 'Дисциплина', am.discipline, bm.discipline, false),
    buildMetricRow('goal', 'context', 'Цель', am.goal, bm.goal, false),
    buildMetricRow('level', 'context', 'Уровень', am.level, bm.level, false),
  ];
}
