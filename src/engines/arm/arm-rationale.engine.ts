/**
 * arm-rationale.engine.ts — ARM-R05: сборка структурированных объяснений плана.
 *
 * Чистый детерминированный модуль (без системного времени, RNG, storage и UI):
 *  - `buildArmExplanations(plan, input?, opts?)` — массив `ArmExplanation[]`:
 *    план (цель/уровень/недели/дни/стиль/фаза/объём/безопасность/следующие шаги/источники),
 *    мезоциклы/блоки, каждая неделя, каждая сессия, каждое упражнение;
 *  - `attachArmExplanations(plan, input?, opts?)` — возвращает клон плана с `explanations`,
 *    `rationaleRefs`/`rationale` у упражнений (существующий rationale не затирается),
 *    `explanationRefs` у недель/сессий;
 *  - `armExplanationForField(fieldPath, input?)` / `armExplanationForTerm(termId)` — помощники.
 *
 * Источники/доказательность (честно):
 *  - `arm-methodology.ts` — 13 принципов с PMID/DOI; парсим только их строки (не выдумываем);
 *  - `arm-exercise-why.ts` — what/why/mistakes/cues/tempo/progression/source упражнений;
 *  - `arm-exercise-quality.ts` — эвристика SFR/tier (не медицинская норма);
 *  - числа движка (MEV/MAV/MRV, проценты, hook-cap, лимиты) — практика/эвристика проекта;
 *  - `arm-rulebook` напрямую не цитируется: официальные правила упоминаются только в глоссарии.
 */
import type { ArmBuilderInput, ArmExercise, ArmPlan, ArmSession, ArmWeek } from './arm-types';
import {
  ARM_DISCIPLINE_LABEL,
  ARM_GOAL_LABEL,
  ARM_IMPLEMENT_LABEL,
  ARM_MUSCLE_RU,
  ARM_TECHNIQUE_LABEL,
} from './arm-types';
import type {
  ArmEvidenceLevel,
  ArmExplanation,
  ArmExplanationConfidence,
  ArmExplanationGeneratedBy,
  ArmExplanationHow,
  ArmExplanationOptions,
  ArmExplanationSubstitution,
  ArmExplanationVisibility,
  ArmSourceRef,
} from './arm-explanations.types';
import { ARM_EXPLANATION_VERSION } from './arm-explanations.types';
import { armGlossaryTerm } from './arm-glossary';
import { armExerciseWhy } from './arm-exercise-why';
import { armExerciseQuality, armExerciseQualityLine } from './arm-exercise-quality';
import { ARM_EVIDENCE_LEVEL_RU, ARM_METHODOLOGY_PRINCIPLES, type ArmMethodologyPrinciple } from './arm-methodology';
import { ARM_SESSION_TAG_LABEL, TAG_MUSCLES_ARM } from './arm-day-types';
import { ARM_EXERCISES } from '../../core/exercise-catalog-arm';
import { tableWeekKind, tableWeekParams, type TableWeekKind } from './arm-table.engine';
import { ruCount, RU_ENTRIES, RU_GROUPS, RU_ITEMS, RU_WARNINGS } from '../ru-plural';

/* ── Внутренние типы ─────────────────────────────────────────────────────────── */

type InputLike = Partial<ArmBuilderInput> & Record<string, any>;
type MetaLike = Record<string, any>;

interface BlockInfo {
  id: string;
  name: string;
  objective: string;
  weekStart: number;
  weekEnd: number;
}

interface LoadInfo {
  text: string;
  short: string;
  estimate: boolean;
  noKg: boolean;
  workMaxKg: number | null;
  maxSource: string | null;
  weights: number[];
}

interface SetStats {
  exerciseCount: number;
  totalSets: number;
  minExerciseSets: number | null;
  maxExerciseSets: number | null;
  minWeight: number | null;
  maxWeight: number | null;
  minReps: number | null;
  maxReps: number | null;
  minRir: number | null;
  maxRir: number | null;
  minRest: number | null;
  maxRest: number | null;
  minHold: number | null;
  maxHold: number | null;
  tempos: string[];
  staticCount: number;
  tableCount: number;
}

/* ── Русские подписи (зеркало билдера; сам билдер не трогаем) ────────────────── */

const LEVEL_RU: Record<string, string> = {
  beginner: 'новичок',
  intermediate: 'средний',
  advanced: 'продвинутый',
  enhanced: 'на курсе',
};

const PHASE_RU: Record<string, string> = {
  accumulation: 'накопление',
  intensification: 'интенсификация',
  deload: 'делод',
  peaking: 'пик',
};

const TABLE_KIND_RU: Record<string, string> = {
  moderate: 'умеренная',
  heavy: 'тяжёлая',
  stress: 'стрессовая',
};

const CHARACTER_RU: Record<string, string> = {
  тяж: 'тяжёлый',
  памп: 'памп/объёмный',
  техника: 'технический',
  лёг: 'лёгкий/восстановительный',
};

const ROLE_RU: Record<string, string> = {
  primary: 'основное',
  accessory: 'аксессуар',
};

const WRIST_RU: Record<string, string> = {
  flexed: 'согнута',
  neutral: 'нейтральна',
  extended: 'разогнута',
};

const FOREARM_RU: Record<string, string> = {
  pronated: 'пронация',
  supinated: 'супинация',
  neutral: 'нейтрально',
};

const DIRECTION_RU: Record<string, string> = {
  to_little: 'к мизинцу',
  to_middle: 'к середине',
  to_thumb: 'к большому пальцу',
};

const LOAD_MODE_RU: Record<string, string> = {
  bodyweight: 'свой вес',
  tool: 'снаряд/инструмент',
  band: 'резина/эспандер',
  isometric: 'изометрия',
  external: 'внешнее отягощение',
};

const STYLE_RU: Record<string, string> = {
  auto: 'авто (по ставке/блокам)',
  linear: 'линейная (%/нед)',
  double: 'double progression (повторы в блоке, вес между блоками)',
  wave: 'wave (тяжёлая/средняя/лёгкая недели)',
  double_progression: 'double progression',
  rpe_based: 'по RPE/RIR',
  top_set_backoff: 'top set + backoff',
  mixed_weekly: 'смешанная по неделям',
};

const PHASE_OBJECTIVE: Record<string, string> = {
  accumulation: 'объём, техника и адаптация сухожилий',
  intensification: 'интенсивность и дожим слабых точек',
  deload: 'восстановление и суперкомпенсация',
  peaking: 'свежесть и специфика перед стартом',
};

const SESSION_TAG_GOAL: Record<string, string> = {
  TableHeavy: 'тяжёлая работа за столом: старт, удержание, специфичные векторы',
  TableTech: 'техника за столом: постановка хвата, углы, старты без отказа',
  TableCup: 'стол с акцентом на cup: закрутка и удержание кисти',
  TablePronation: 'стол с акцентом на пронацию: топролл-вектор и линия кисти',
  TableSupination: 'стол с акцентом на супинацию: hook-зацеп и тяга',
  GripHeavy: 'тяжёлый хват: поддержка, щипок, дробление',
  SupportGrip: 'хват-поддержка и выносливость удержания',
  PinchGrip: 'щипковый хват (pinch) и большой палец',
  CrushGrip: 'хват-дробление (crush) и эспандеры',
  HubPinch: 'хаб (Hub) и щипковая сила',
  Hammer: 'сгибатели локтя и брахиалис (молот)',
  Support: 'поддержка: база и вспомогательный объём',
  SidePress: 'боковое давление (side pressure)',
  BackPress: 'тяга на себя (back pressure)',
  FullArm: 'полная рука: стол + хват + поддержка',
  ArmWrestlingBase: 'база армрестлинга',
  ArmLiftingBase: 'база армлифтинга',
  HybridArm: 'гибридная сессия (армрестлинг + армлифтинг)',
  Recovery: 'восстановительная сессия',
  LegsCore: 'ноги/кор — якорь для плечевого пояса и ЦНС',
};

const DEFAULT_PROGRESSION =
  'Практика ArmProgress (Level 5): повышать вес, когда все подходы у верхней границы повторов с RIR 1–2 выполнены две сессии подряд.';

/** Правило по умолчанию для прогрессии (та же практика, что в arm-exercise-why). */

/* ── Мелкие утилиты ─────────────────────────────────────────────────────────── */

function asStr(v: unknown): string {
  return typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
}

function asNum(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function safeKey(raw: unknown): string {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'x';
}

function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.round(n));
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function weeksWord(n: number): string {
  return `${n} ${plural(n, 'неделя', 'недели', 'недель')}`;
}

function setsWord(n: number): string {
  return `${n} ${plural(n, 'подход', 'подхода', 'подходов')}`;
}

function trimNum(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : String(r);
}

function fmtRange(min: number | null, max: number | null): string {
  if (min == null && max == null) return '';
  if (min == null) return String(max);
  if (max == null) return String(min);
  return min === max ? String(min) : `${min}–${max}`;
}

function dedupeStr(items: Array<string | null | undefined>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of items) {
    const s = asStr(raw);
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

function hasValue(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v as object).length > 0;
  return true;
}

function collectRefs(src: InputLike, keys: string[]): string[] {
  return keys.filter((k) => hasValue(src[k]));
}

function mergeRefs(...groups: Array<string[] | undefined>): string[] {
  return dedupeStr(groups.flatMap((g) => g || []));
}

function validGlossaryRefs(ids: string[]): string[] {
  const out = dedupeStr(ids).filter((id) => armGlossaryTerm(id) !== null);
  return out.length ? out : ['disclaimer'];
}

function muscleLabel(muscle: unknown): string {
  const key = asStr(muscle);
  if (!key) return 'мышца не указана';
  return ARM_MUSCLE_RU[key] || key;
}

function phaseRu(phase: unknown): string {
  const key = asStr(phase);
  return PHASE_RU[key] || key || 'не указана';
}

function levelRu(level: unknown): string {
  const key = asStr(level);
  return LEVEL_RU[key] || key || 'не указан';
}

function disciplineLabel(v: unknown): string {
  const key = asStr(v);
  if (!key) return 'не указана';
  return (ARM_DISCIPLINE_LABEL as Record<string, string>)[key] || key;
}

function goalLabel(v: unknown): string {
  const key = asStr(v);
  if (!key) return 'не указана';
  return (ARM_GOAL_LABEL as Record<string, string>)[key] || key;
}

function techniqueLabel(v: unknown): string {
  const key = asStr(v);
  if (!key) return 'не указана';
  return (ARM_TECHNIQUE_LABEL as Record<string, string>)[key] || key;
}

function sessionTagLabel(tag: unknown): string {
  const key = asStr(tag);
  if (!key) return 'сессия';
  return ARM_SESSION_TAG_LABEL[key] || key;
}

/* ── Источники и доказательность ────────────────────────────────────────────── */

const PRINCIPLE_BY_ID: Record<string, ArmMethodologyPrinciple> = (() => {
  const out: Record<string, ArmMethodologyPrinciple> = {};
  for (const p of ARM_METHODOLOGY_PRINCIPLES) {
    if (p && p.id) out[p.id] = p;
  }
  return out;
})();

/** Разбор строки источника из существующих модулей (PMID/DOI/URL — только оттуда). */
function parseSourceRefs(raw: unknown, fallbackLabel: string): ArmSourceRef[] {
  const text = asStr(raw);
  if (!text) return [{ label: fallbackLabel }];
  const out: ArmSourceRef[] = [];
  for (const part of text.split(/;\s*/)) {
    const seg = part.trim();
    if (!seg) continue;
    const pmidM = seg.match(/PMID\s*:?\s*(\d{6,9})/i);
    const doiM = seg.match(/doi:\s*(10\.[^\s),;]+)/i);
    const urlM = seg.match(/https?:\/\/[^\s),;]+/i);
    const pmid = pmidM ? pmidM[1] : undefined;
    const doi = doiM ? doiM[1].replace(/[.,;]+$/, '') : undefined;
    const url = urlM ? urlM[0].replace(/[.,;]+$/, '') : undefined;
    let label = seg;
    let note: string | undefined;
    const paren = seg.indexOf('(');
    if (paren > 0) {
      label = seg.slice(0, paren).trim();
      const close = seg.lastIndexOf(')');
      if (close > paren) note = seg.slice(paren + 1, close).trim();
    }
    if (!label) label = fallbackLabel;
    if (label.length > 110) label = `${label.slice(0, 107).trim()}…`;
    const ref: ArmSourceRef = { label };
    if (pmid) ref.pmid = pmid;
    if (doi) ref.doi = doi;
    if (url) ref.url = url;
    if (note) {
      const onlyPmid = pmid ? new RegExp(`^PMID\\s*:?\\s*${pmid}$`, 'i').test(note) : false;
      const onlyDoi = doi
        ? new RegExp(`^doi:\\s*${doi.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i').test(note)
        : false;
      if (!onlyPmid && !onlyDoi) ref.note = note;
    }
    out.push(ref);
  }
  return out.length ? out : [{ label: fallbackLabel }];
}

function dedupeSources(refs: ArmSourceRef[]): ArmSourceRef[] {
  const out: ArmSourceRef[] = [];
  const seen = new Set<string>();
  for (const r of refs) {
    if (!r) continue;
    const label = asStr(r.label);
    if (!label) continue;
    const key = `${label}|${r.pmid || ''}|${r.doi || ''}|${r.url || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...r, label });
  }
  return out.length ? out : [{ label: 'методика ARM (arm-methodology.ts)' }];
}

function principleSourceRefs(ids: string[]): ArmSourceRef[] {
  const out: ArmSourceRef[] = [];
  for (const id of ids) {
    const p = PRINCIPLE_BY_ID[id];
    if (!p) continue;
    out.push(...parseSourceRefs(p.source, p.title));
  }
  return out;
}

function methodSources(ids: string[], extra?: ArmSourceRef[]): ArmSourceRef[] {
  return dedupeSources([
    ...(extra || []),
    ...principleSourceRefs(ids),
    {
      label: 'методика ARM (arm-methodology.ts)',
      note: 'практика/эвристика проекта; уровни доказательности — в принципах',
    },
  ]);
}

function phasePrincipleIds(phase: string): string[] {
  if (phase === 'deload') return ['deload'];
  if (phase === 'peaking') return ['taper', 'rir-proximity'];
  if (phase === 'intensification') return ['rir-proximity', 'monitoring-progression'];
  return ['volume-frequency', 'dose-response-pelland'];
}

function exerciseEvidenceFromSource(source: unknown): ArmEvidenceLevel {
  const s = asStr(source).toLowerCase();
  if (!s) return 'practice';
  if (/sr\/ma|систематическ|мета-?анализ|meta-?analysis/.test(s)) return 'evidence_sr_ma';
  if (/(^|[^а-яa-z])рки([^а-яa-z]|$)|(^|[^a-z])rct([^a-z]|$)|рандомизир/.test(s)) return 'evidence_rct';
  if (/наблюдател|поперечн|ретроспектив|видеоанализ|серии случаев|case-control|когорт|observational/.test(s)) {
    return 'evidence_observational';
  }
  return 'practice';
}

/* ── Каталог: альтернативы упражнений ───────────────────────────────────────── */

const CATALOG_BY_ID = new Map(ARM_EXERCISES.map((e) => [e.id, e] as const));

function catalogAlternatives(ex: ArmExercise, exId: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (name: unknown) => {
    const n = asStr(name);
    if (!n || seen.has(n)) return;
    seen.add(n);
    out.push(n);
  };
  const self = exId ? CATALOG_BY_ID.get(exId) : undefined;
  const canReplace = (self as any)?.canReplace;
  if (Array.isArray(canReplace)) {
    for (const id of canReplace) {
      const c = CATALOG_BY_ID.get(String(id));
      if (c && c.id !== exId) push(c.name);
      if (out.length >= 3) break;
    }
  }
  if (out.length < 3) {
    const group = asStr(ex.substitutionGroup);
    if (group) {
      for (const c of ARM_EXERCISES) {
        if (!c || c.id === exId) continue;
        if (asStr((c as any).substitutionGroup) === group) push(c.name);
        if (out.length >= 3) break;
      }
    }
  }
  if (out.length < 3) {
    const muscle = asStr(ex.muscle);
    if (muscle) {
      for (const c of ARM_EXERCISES) {
        if (!c || c.id === exId) continue;
        if (asStr((c as any).targetMuscle) && (c as any).substitutionGroup === ex.substitutionGroup) continue;
        const cMuscle = asStr((c as any).targetMuscle).toLowerCase();
        const sameMuscle =
          cMuscle.includes(muscle) ||
          ((ARM_MUSCLE_RU[muscle] || '').length > 0 && cMuscle.includes((ARM_MUSCLE_RU[muscle] || '').toLowerCase()));
        if (sameMuscle) push(c.name);
        if (out.length >= 3) break;
      }
    }
  }
  return out.slice(0, 3);
}

/* ── Вспомогательные расчёты по плану ───────────────────────────────────────── */

function resolveInput(plan: ArmPlan, input?: Partial<ArmBuilderInput> | Record<string, unknown> | null): InputLike {
  const snap = (
    plan && (plan as any).inputSnapshot && typeof (plan as any).inputSnapshot === 'object'
      ? (plan as any).inputSnapshot
      : {}
  ) as Record<string, any>;
  const extra = input && typeof input === 'object' ? (input as Record<string, any>) : {};
  return { ...snap, ...extra } as InputLike;
}

function planMeta(plan: ArmPlan): MetaLike {
  const m = (plan as any)?.generationMeta;
  return m && typeof m === 'object' ? (m as MetaLike) : {};
}

function weekNumberOf(wk: ArmWeek | null | undefined, idx: number): number {
  const n = asNum(wk?.week);
  return n != null && n > 0 ? Math.round(n) : idx + 1;
}

function weeksOf(plan: ArmPlan): ArmWeek[] {
  return Array.isArray(plan?.weeks) ? plan.weeks.filter((w) => w && typeof w === 'object') : [];
}

function sessionsOf(wk: ArmWeek | null | undefined): ArmSession[] {
  return Array.isArray(wk?.sessions) ? wk!.sessions.filter((s) => s && typeof s === 'object') : [];
}

function exercisesOf(wk: ArmWeek | null | undefined): ArmExercise[] {
  const out: ArmExercise[] = [];
  for (const s of sessionsOf(wk)) {
    if (!Array.isArray(s.exercises)) continue;
    for (const ex of s.exercises) {
      if (ex && typeof ex === 'object') out.push(ex);
    }
  }
  return out;
}

function allPlanExercises(plan: ArmPlan): ArmExercise[] {
  const out: ArmExercise[] = [];
  for (const wk of weeksOf(plan)) out.push(...exercisesOf(wk));
  return out;
}

function progressionStyleOf(plan: ArmPlan, src: InputLike): string {
  return asStr(plan.progressionStyle) || asStr(src.loadStrategy) || asStr(src.progressionStyle) || 'auto';
}

function progressionStyleRu(style: string): string {
  return STYLE_RU[style] || style || 'авто';
}

function baseProgressionText(plan: ArmPlan, src: InputLike): string {
  const style = progressionStyleOf(plan, src);
  const rate = asNum(src.cyclePctPerWeek) ?? asNum(src.correctionPct) ?? asNum(src.mesoRatePct);
  if (style === 'double' || style === 'double_progression') {
    return 'Double progression: повторы +1/нед в блоке (до +3), вес +2.5% между блоками; RIR держит цель.';
  }
  if (style === 'wave') {
    return 'Wave: тяжёлая/средняя/лёгкая недели внутри блока (+1.5% базы за блок); RIR держит цель.';
  }
  if (style === 'rpe_based') {
    return 'Прогрессия по RPE/RIR: вес подбирается под целевой RIR, а не по фиксированной ставке.';
  }
  if (style === 'top_set_backoff') {
    return 'Top set + backoff: тяжёлый верхний подход и облегчённые подходы после него.';
  }
  if (style === 'mixed_weekly') {
    return 'Смешанная прогрессия по неделям: волна объёма/интенсивности задаётся планом.';
  }
  if (style === 'linear' || style === 'auto') {
    if (rate != null && rate > 0) {
      return `Линейная прогрессия: +${trimNum(rate)}%/нед к весу (ставка из входа; кросс-мезо — по правилам плана).`;
    }
    return 'Прогрессия авто: явная ставка %/нед не задана — вес не растёт автоматически, ориентир — RIR/блоки.';
  }
  return `Прогрессия: стиль «${progressionStyleRu(style)}»; вес и повторы меняются по правилам плана.`;
}

function blocksForPlan(plan: ArmPlan): BlockInfo[] {
  const raw = Array.isArray((plan as any).blocks) ? ((plan as any).blocks as any[]) : [];
  const valid = raw
    .filter((b) => b && typeof b === 'object')
    .map((b, i) => ({
      id: asStr(b.id) || `block-${i + 1}`,
      name: asStr(b.name) || `Блок ${i + 1}`,
      objective: asStr(b.objective),
      weekStart: Math.round(asNum(b.weekStart) ?? 1),
      weekEnd: Math.round(asNum(b.weekEnd) ?? Math.max(1, weeksOf(plan).length)),
    }))
    .filter((b) => b.weekEnd >= b.weekStart);
  if (valid.length) return valid;
  // Fallback: группируем подряд идущие недели одной фазы.
  const weeks = weeksOf(plan);
  const out: BlockInfo[] = [];
  let curPhase: string | null = null;
  weeks.forEach((wk, idx) => {
    const no = weekNumberOf(wk, idx);
    const phase = asStr(wk.phase) || 'accumulation';
    if (phase !== curPhase) {
      out.push({
        id: `${phase}-${out.length + 1}`,
        name: phaseRu(phase),
        objective: PHASE_OBJECTIVE[phase] || '',
        weekStart: no,
        weekEnd: no,
      });
      curPhase = phase;
    } else if (out.length) {
      out[out.length - 1].weekEnd = no;
    }
  });
  return out;
}

function tableKindForWeek(wk: ArmWeek, weekNo: number, totalWeeks: number): TableWeekKind {
  const raw = asStr(wk.tableKind);
  if (raw === 'moderate' || raw === 'heavy' || raw === 'stress') return raw;
  try {
    return tableWeekKind(weekNo, Math.max(1, totalWeeks));
  } catch {
    return 'moderate';
  }
}

/* ── Статистика и «how» ─────────────────────────────────────────────────────── */

function pushMM(min: number | null, max: number | null, v: number): [number | null, number | null] {
  return [min === null || v < min ? v : min, max === null || v > max ? v : max];
}

function statsForExercises(exercises: ArmExercise[]): SetStats {
  let totalSets = 0;
  let minExerciseSets: number | null = null;
  let maxExerciseSets: number | null = null;
  let minWeight: number | null = null;
  let maxWeight: number | null = null;
  let minReps: number | null = null;
  let maxReps: number | null = null;
  let minRir: number | null = null;
  let maxRir: number | null = null;
  let minRest: number | null = null;
  let maxRest: number | null = null;
  let minHold: number | null = null;
  let maxHold: number | null = null;
  let staticCount = 0;
  let tableCount = 0;
  const tempos: string[] = [];

  for (const ex of exercises || []) {
    if (!ex || typeof ex !== 'object') continue;
    const workSets = Array.isArray(ex.workSets) ? ex.workSets : [];
    const setsN = asNum(ex.sets) ?? workSets.length;
    totalSets += Math.max(0, setsN);
    [minExerciseSets, maxExerciseSets] = pushMM(minExerciseSets, maxExerciseSets, Math.max(0, setsN));
    if (ex.isStatic) staticCount += 1;
    if (ex.isTable) tableCount += 1;

    const exRir = asNum(ex.rir);
    if (exRir != null) [minRir, maxRir] = pushMM(minRir, maxRir, exRir);
    const exRest = asNum(ex.restSeconds);
    if (exRest != null && exRest > 0) [minRest, maxRest] = pushMM(minRest, maxRest, exRest);
    const exHold = asNum(ex.holdSeconds);
    if (exHold != null && exHold > 0) [minHold, maxHold] = pushMM(minHold, maxHold, exHold);
    const exTempo = asStr(ex.tempoSpec);
    if (exTempo && !tempos.includes(exTempo)) tempos.push(exTempo);

    const range = Array.isArray(ex.repsRange) ? ex.repsRange : null;
    if (range && range.length >= 2) {
      const lo = asNum(range[0]);
      const hi = asNum(range[1]);
      if (lo != null && hi != null) {
        [minReps, maxReps] = pushMM(minReps, maxReps, lo);
        [minReps, maxReps] = pushMM(minReps, maxReps, hi);
      }
    }

    for (const ws of workSets) {
      if (!ws || typeof ws !== 'object') continue;
      const w = asNum(ws.weight);
      if (w != null && w > 0) [minWeight, maxWeight] = pushMM(minWeight, maxWeight, w);
      if (typeof ws.reps === 'number' && Number.isFinite(ws.reps) && ws.reps > 0) {
        [minReps, maxReps] = pushMM(minReps, maxReps, ws.reps);
      }
      const r = asNum(ws.rir);
      if (r != null) [minRir, maxRir] = pushMM(minRir, maxRir, r);
      const rest = asNum(ws.restSeconds);
      if (rest != null && rest > 0) [minRest, maxRest] = pushMM(minRest, maxRest, rest);
      const hold = asNum(ws.holdSeconds);
      if (hold != null && hold > 0) [minHold, maxHold] = pushMM(minHold, maxHold, hold);
      const t = asStr(ws.tempo);
      if (t && !tempos.includes(t)) tempos.push(t);
    }
  }

  return {
    exerciseCount: (exercises || []).length,
    totalSets,
    minExerciseSets,
    maxExerciseSets,
    minWeight,
    maxWeight,
    minReps,
    maxReps,
    minRir,
    maxRir,
    minRest,
    maxRest,
    minHold,
    maxHold,
    tempos: tempos.slice(0, 4),
    staticCount,
    tableCount,
  };
}

function howFromStats(stats: SetStats, loadNote?: string): ArmExplanationHow {
  const load =
    asStr(loadNote) ||
    (stats.minWeight != null && stats.maxWeight != null
      ? `рабочий вес ${fmtRange(stats.minWeight, stats.maxWeight)} кг (от workMax/расчёта; ориентир — см. объяснения упражнений)`
      : 'положительные веса не заданы — нагрузка по RIR/времени либо вес-ориентир');
  const sets =
    stats.exerciseCount > 0
      ? `${setsWord(stats.totalSets)}; на упражнение ${fmtRange(stats.minExerciseSets, stats.maxExerciseSets)}`
      : 'упражнения/подходы не заданы';
  const reps =
    stats.minReps != null && stats.maxReps != null
      ? `${fmtRange(stats.minReps, stats.maxReps)} ${plural(stats.maxReps ?? 0, 'повтор', 'повтора', 'повторов')}`
      : stats.staticCount > 0
        ? 'изометрия/холд по времени'
        : 'повторы не заданы';
  const rir =
    stats.minRir != null && stats.maxRir != null ? `RIR ${fmtRange(stats.minRir, stats.maxRir)}` : 'RIR не задан';
  const rest =
    stats.minRest != null && stats.maxRest != null
      ? `${fmtRange(stats.minRest, stats.maxRest)} с`
      : 'отдых не задан (по самочувствию)';
  const tempo = stats.tempos.length ? `темп ${stats.tempos.join(', ')}` : 'без акцента на темп';
  const hold =
    stats.minHold != null && stats.maxHold != null
      ? `холд ${fmtRange(stats.minHold, stats.maxHold)} с`
      : stats.staticCount > 0
        ? 'изометрия (холд по времени)'
        : 'без холдов';
  return { load, sets, reps, rir, rest, tempo, hold };
}

/* ── Нагрузка упражнения (workMax / ориентир / без кг) ──────────────────────── */

function workMaxRawForMuscle(muscle: string, workMax: Record<string, any> | undefined): number {
  if (!workMax || typeof workMax !== 'object') return 0;
  const low = String(muscle || '').toLowerCase();
  let max = Number(workMax[low]);
  if (!Number.isFinite(max) || max <= 0) {
    if (low === 'biceps_long' && workMax['biceps_short'] != null) max = Number(workMax['biceps_short']);
    else if (workMax['wrist'] != null && low.includes('wrist')) max = Number(workMax['wrist']);
    else if (workMax['grip'] != null && low.includes('grip')) max = Number(workMax['grip']);
    else if (workMax['pron'] != null && low.includes('pron')) max = Number(workMax['pron']);
    else if (workMax['sup'] != null && low.includes('sup')) max = Number(workMax['sup']);
    else max = 0;
  }
  return Number.isFinite(max) && max > 0 ? max : 0;
}

function exerciseLoadInfo(ex: ArmExercise, exId: string, src: InputLike): LoadInfo {
  const comment = asStr(ex.comment);
  const mode = asStr(ex.loadMode);
  const workSets = Array.isArray(ex.workSets) ? ex.workSets : [];
  const weights = workSets.map((s) => asNum(s?.weight)).filter((w): w is number => w != null && w > 0);
  const hasWeight = weights.length > 0;
  const minW = hasWeight ? Math.min(...weights) : null;
  const maxW = hasWeight ? Math.max(...weights) : null;
  const wRange = hasWeight ? (minW === maxW ? `${trimNum(minW!)} кг` : `${trimNum(minW!)}–${trimNum(maxW!)} кг`) : '';
  const commentEstimate = /вес ориентир|ориентир по весу/i.test(comment);
  const noKgMode = mode === 'bodyweight' || mode === 'band' || (!hasWeight && /нагрузка по RIR|без кг/i.test(comment));

  if (noKgMode) {
    const label = LOAD_MODE_RU[mode] || 'снаряд/свой вес';
    return {
      text: `без кг: ${label} — нагрузка по RIR/времени (килограммы для этого снаряда не задаются)`,
      short: `без кг (${label}, по RIR/времени)`,
      estimate: false,
      noKg: true,
      workMaxKg: null,
      maxSource: null,
      weights,
    };
  }

  const byExMap =
    src.workMaxByExercise && typeof src.workMaxByExercise === 'object'
      ? (src.workMaxByExercise as Record<string, any>)
      : undefined;
  const byExRaw = byExMap ? Number(byExMap[exId]) : NaN;
  const workMaxMap = src.workMax && typeof src.workMax === 'object' ? (src.workMax as Record<string, any>) : undefined;
  const muscleMax = workMaxRawForMuscle(asStr(ex.muscle), workMaxMap);

  let maxKg = 0;
  let maxSource: string | null = null;
  let maxLabel = 'workMax';
  if (exId && Number.isFinite(byExRaw) && byExRaw > 0) {
    maxKg = byExRaw;
    maxSource = 'workMaxByExercise';
    maxLabel = 'workMax упражнения';
  } else if (muscleMax > 0) {
    maxKg = muscleMax;
    maxSource = 'workMax';
    maxLabel = 'workMax мышцы';
  }

  const hasCalibration = Array.isArray((src as any).calibration) && (src as any).calibration.length > 0;
  const hasBench =
    !!(src as any).bench && typeof (src as any).bench === 'object' && Object.keys((src as any).bench).length > 0;
  const hasPrev =
    !!(src as any).previousPlan || (Array.isArray((src as any).previousPlans) && (src as any).previousPlans.length > 0);

  let estimate = commentEstimate;

  if (!hasWeight) {
    estimate = true;
    let reason = 'workMax/бенчмарк не передан';
    if (hasCalibration) reason = 'workMax не указан в снимке, но калибровка есть — пересоберите после ввода';
    else if (hasBench) reason = 'workMax не указан в снимке, есть бенчмарк — проверьте расчёт';
    else if (hasPrev) reason = 'workMax не указан в снимке, есть прошлый план — проверьте кросс-мезо';
    return {
      text: `вес не задан (0 кг): ${reason} — ориентир по RIR (оценка/estimate)`,
      short: 'вес-ориентир (оценка/estimate)',
      estimate: true,
      noKg: false,
      workMaxKg: maxKg > 0 ? maxKg : null,
      maxSource,
      weights,
    };
  }

  if (maxKg > 0) {
    const pct = maxW != null ? Math.max(1, Math.round((maxW / maxKg) * 100)) : null;
    const base = `вес ${wRange} ≈ ${maxLabel} ${trimNum(maxKg)} кг${pct != null ? ` × ${pct} %` : ''}`;
    if (estimate) {
      return {
        text: `${base} — пометка «вес ориентир»: сверьте workMax (оценка/estimate)`,
        short: `${wRange} (≈${pct != null ? `${pct}%` : ''} workMax, ориентир)`,
        estimate: true,
        noKg: false,
        workMaxKg: maxKg,
        maxSource,
        weights,
      };
    }
    return {
      text: `${base} (расчёт от workMax, не замер 1RM)`,
      short: `${wRange} (≈${pct != null ? `${pct}%` : ''} workMax)`,
      estimate: false,
      noKg: false,
      workMaxKg: maxKg,
      maxSource,
      weights,
    };
  }

  estimate = true;
  let note = 'workMax не задан — ориентир по RIR';
  if (hasCalibration) note = 'workMax в снимке не указан, калибровка есть — пересоберите план после ввода';
  else if (hasBench) note = 'workMax в снимке не указан, есть бенчмарк — проверьте расчёт';
  else if (hasPrev) note = 'workMax в снимке не указан, есть прошлый план — проверьте кросс-мезо';
  return {
    text: `вес ${wRange} — ${note} (оценка/estimate, не калибровано)`,
    short: `${wRange} (оценка/estimate)`,
    estimate: true,
    noKg: false,
    workMaxKg: null,
    maxSource,
    weights,
  };
}

function loadSummaryFor(exercises: ArmExercise[], src: InputLike): string {
  if (!exercises.length) return 'упражнения не заданы — вес не рассчитывается';
  let fromWorkMax = 0;
  let estimated = 0;
  let noKg = 0;
  let minW: number | null = null;
  let maxW: number | null = null;
  for (const ex of exercises) {
    const info = exerciseLoadInfo(ex, asStr(ex.exerciseId), src);
    if (info.noKg) noKg += 1;
    else if (info.estimate) estimated += 1;
    else fromWorkMax += 1;
    for (const w of info.weights) [minW, maxW] = pushMM(minW, maxW, w);
  }
  const range = minW != null && maxW != null ? `${fmtRange(minW, maxW)} кг` : 'нет положительных весов';
  const parts: string[] = [];
  if (fromWorkMax) parts.push(`${fromWorkMax} — расчёт от workMax/бенчмарка`);
  if (estimated) parts.push(`${estimated} — ориентир (оценка/estimate)`);
  if (noKg) parts.push(`${noKg} — без кг (по RIR/времени)`);
  return `диапазон весов: ${range}; ${parts.join(', ') || 'источник не задан'}`;
}

/* ── Общие куски контента ───────────────────────────────────────────────────── */

function defaultSubstitutions(): ArmExplanationSubstitution[] {
  return [
    {
      when: 'Нет оборудования или упражнение недоступно',
      to: [
        'вариант той же мышцы/семьи из каталога ARM под доступный инвентарь',
        'снизить рабочий вес и работать по RIR без отказа',
      ],
      note: 'подбор по доступному инвентарю; подробности — в объяснении упражнения',
    },
    {
      when: 'Острая боль, красный флаг или травма',
      to: ['остановить упражнение', 'обратиться к врачу; план не является медицинским назначением'],
      note: 'правило практики, не диагноз',
    },
  ];
}

function defaultMistakes(): string[] {
  return [
    'Начинать тяжёлую работу без разминки 10–15 минут.',
    'Гнать вес раньше, чем закрыты верхние повторы с целевым RIR.',
    'Игнорировать боль и красные флаги готовности.',
  ];
}

function defaultCues(): string[] {
  return [
    'Начинать с разминки/подготовки кисти и локтя.',
    'Держать целевой RIR и не превращать рабочие подходы в отказные.',
    'Сверять боль и готовность с чек-инами; при красных флагах — врач.',
  ];
}

function splitMistakes(raw: unknown): string[] {
  const text = asStr(raw);
  if (!text) return [];
  return dedupeStr(
    text
      .split(/;\s*|,\s*/)
      .map((s) => s.replace(/[.;]+$/g, '').trim())
      .filter((s) => s.length >= 3),
  ).slice(0, 4);
}

function angleText(ex: ArmExercise): string {
  const a = ex.workingAngle;
  if (!a || typeof a !== 'object') return '';
  const elbow = asNum(a.elbowDeg);
  const wrist = WRIST_RU[asStr(a.wrist)] || asStr(a.wrist);
  const forearm = FOREARM_RU[asStr(a.forearm)] || asStr(a.forearm);
  const dir = DIRECTION_RU[asStr(a.direction)] || asStr(a.direction);
  const bits: string[] = [];
  if (elbow != null) bits.push(`локоть ${elbow}°`);
  if (wrist) bits.push(`кисть ${wrist}`);
  if (forearm) bits.push(`предплечье: ${forearm}`);
  if (dir) bits.push(`направление ${dir}`);
  return bits.length ? `Рабочий угол: ${bits.join(', ')}.` : '';
}

function provenanceNote(provenanceSource: unknown): string {
  const raw = asStr(provenanceSource);
  if (!raw) return '';
  const low = raw.toLowerCase();
  if (low.startsWith('exercise-catalog-arm:')) return 'выбрано из каталога ARM под цель/паттерн';
  if (low === 'arm-finalize:mev-floor') return 'добавлено финализатором для MEV-floor';
  if (low === 'arm-finalize:frequency-split') return 'добавлено финализатором для частоты 2×/нед';
  if (low === 'arm-finalize:pron-sup-balance') return 'добавлено для баланса пронация/супинация';
  if (low === 'arm-finalize:flex-ext-balance') return 'добавлено для баланса сгибатели/разгибатели';
  if (low === 'arm-finalize:table-time') return 'добавлено для добора времени за столом';
  if (low === 'arm-finalize:grip-coverage') return 'добавлено для покрытия хвата';
  if (low === 'arm-finalize:coc-coverage') return 'добавлено для CoC-покрытия';
  if (low === 'arm-test-week') return 'вставлено тест-неделей (калибровка/тест)';
  if (low.startsWith('arm-finalize:')) return `добавлено финализатором (${raw})`;
  return `источник в плане: ${raw}`;
}

function exerciseRoleRu(ex: ArmExercise): string {
  const base = ROLE_RU[asStr(ex.role)] || asStr(ex.role) || 'упражнение';
  const extras: string[] = [];
  if (ex.isTable) extras.push('стол');
  if (ex.isStatic) extras.push('изометрия');
  if (asStr(ex.provenance) === 'diagnostic') extras.push('диагностика');
  return extras.length ? `${base} (${extras.join(', ')})` : base;
}

function progressionTextForExercise(ex: ArmExercise, whyProg: string | undefined, plan: ArmPlan, wk: ArmWeek): string {
  const parts: string[] = [];
  parts.push(asStr(whyProg) || DEFAULT_PROGRESSION);
  const style = progressionStyleOf(plan, {});
  parts.push(`Стиль плана: ${progressionStyleRu(style)}.`);
  const phase = asStr(wk.phase);
  if (wk.deload || phase === 'deload') parts.push('В делод-неделе вес не повышаем — держим технику и RIR.');
  if (wk.taper || phase === 'peaking') parts.push('В пик/тейпер вес не повышаем — свежесть и техника.');
  if (asStr(ex.character) === 'техника') parts.push('День техники: вес ~60% (практика плана), фокус на координации.');
  else if (asStr(ex.character) === 'памп') parts.push('Памп-день: умеренный вес и контроль повторов.');
  if (ex.isStatic) parts.push('Для изометрии прогрессия — по времени холда/весу, а не по повторам (практика).');
  return parts.join(' ');
}

/* ── План: 5 объяснений уровня plan ─────────────────────────────────────────── */

function planOverviewExplanation(plan: ArmPlan, src: InputLike, version: string): ArmExplanation {
  const weeks = weeksOf(plan);
  const weeksCount = weeks.length || (asNum(src.weeks) ?? 0);
  const meta = planMeta(plan);
  const patternName = asStr((plan as any).pattern?.name) || asStr((plan as any).pattern?.id) || 'сплит не указан';
  const rotDays = asNum((plan as any).pattern?.rotationDays);
  const sessPerRot = asNum((plan as any).pattern?.sessionsPerRotation);
  const daysFromSplit = rotDays && sessPerRot ? Math.round(((sessPerRot * 7) / rotDays) * 10) / 10 : null;
  const daysPerWeek = asNum(src.daysPerWeek) ?? daysFromSplit;

  const discipline = plan.discipline || asStr(src.discipline);
  const goal = plan.goal || asStr(src.goal);
  const level = asStr(plan.level) || asStr(src.level);
  const technique = plan.technique || asStr(src.technique);
  const dLabel = disciplineLabel(discipline);
  const gLabel = goalLabel(goal);
  const lLabel = levelRu(level);
  const tLabel = techniqueLabel(technique);

  const allEx = allPlanExercises(plan);
  const stats = statsForExercises(allEx);
  const loadSummary = loadSummaryFor(allEx, src);
  const style = progressionStyleOf(plan, src);
  const styleDesc = baseProgressionText(plan, src);

  const phasesSeq = weeks
    .map((wk, i) => {
      const no = weekNumberOf(wk, i);
      const bits = [phaseRu(wk.phase)];
      if (wk.deload) bits.push('делод');
      if (wk.taper) bits.push('тейпер');
      return `Н${no}: ${bits.join('/')}`;
    })
    .join(', ');
  const blocks = blocksForPlan(plan);
  const blocksText = blocks.length
    ? blocks
        .map((b) => `${b.name} (нед. ${b.weekStart}–${b.weekEnd}${b.objective ? `: ${b.objective}` : ''})`)
        .join(' → ')
    : 'блоки не заданы';

  const mode = asStr(src.mode) || asStr(meta.mode);
  const path = asStr(src.path) || asStr(meta.path);
  const readyProgramId = asStr(src.readyProgramId);
  const adaptationMode = asStr(src.adaptationMode);
  let pathSentence: string;
  if (path === 'ready' || readyProgramId) {
    const adapt =
      adaptationMode === 'faithful'
        ? 'режим faithful (точно по программе)'
        : adaptationMode === 'adapt'
          ? 'режим adapt (адаптация под вход)'
          : 'режим адаптации не указан';
    pathSentence = `Путь готовой программы${readyProgramId ? ` «${readyProgramId}»` : ''}: ${adapt}.`;
  } else {
    pathSentence =
      'Путь генерации по данным (Path B): структура собрана под цель, уровень, ограничения и доступное время.';
  }
  if (mode) pathSentence += ` Режим объяснений/планировщика: ${mode}.`;

  const weakPoints = Array.isArray(src.weakPoints) ? dedupeStr(src.weakPoints.map((x: any) => asStr(x))) : [];
  const focusGroup = asStr(src.focusGroup);
  const equipment = Array.isArray(src.equipment) ? dedupeStr(src.equipment.map((x: any) => asStr(x))) : [];
  const gripFocus = asStr(src.gripFocus);
  const gripImplement = asStr(src.gripImplement);
  const implementLabel = gripImplement ? ARM_IMPLEMENT_LABEL[gripImplement] || gripImplement : '';
  const goalLabelShort = gLabel;
  const targetEntries = Object.entries((plan.volumeTargets || {}) as Record<string, any>).filter(
    ([, v]) => v && typeof v === 'object' && asNum(v.targetSets) != null,
  );
  const targetLine = targetEntries.length
    ? `Целевые недельные сеты (ориентир/эвристика): ${targetEntries
        .slice(0, 6)
        .map(
          ([m, v]) =>
            `${muscleLabel(m)} — ${trimNum(asNum(v.targetSets) ?? 0)} (MEV ${trimNum(asNum(v.mev) ?? 0)} / MAV ${trimNum(asNum(v.mav) ?? 0)} / MRV ${trimNum(asNum(v.mrv) ?? 0)})`,
        )
        .join(
          '; ',
        )}${targetEntries.length > 6 ? `; и ещё ${ruCount(targetEntries.length - 6, RU_GROUPS)} — в plan.volumeTargets` : ''}.`
    : 'Целевые недельные сеты в plan.volumeTargets не заданы.';

  const safetyBits: string[] = [];
  if (Array.isArray(plan.safetyWarnings) && plan.safetyWarnings.length) {
    safetyBits.push(`${ruCount(plan.safetyWarnings.length, RU_WARNINGS)} плана`);
  }
  if (Array.isArray(src.injuries) && src.injuries.length) safetyBits.push(`травмы/ограничения: ${src.injuries.length}`);
  if (src.painMonitor) safetyBits.push('боль-монитор передан');
  if (src.readinessStatus) safetyBits.push(`готовность: ${asStr(src.readinessStatus)}`);
  if (plan.returnToLoadApplied || src.returnToLoad) safetyBits.push('возврат к нагрузке');
  if (src.pedDoses || src.pedContext || src.pharmaPhase) safetyBits.push('PED-контекст (без назначений)');
  const safetySentence = safetyBits.length
    ? `Безопасность: ${safetyBits.join('; ')}.`
    : 'Активных ограничений безопасности во входе нет — действуют общие правила контроля (боль, RIR, сухожилия).';

  const rationaleExcerpt = dedupeStr((Array.isArray(plan.rationale) ? plan.rationale : []).map((x) => asStr(x))).slice(
    0,
    5,
  );

  const summary =
    `План на ${weeksCount > 0 ? weeksWord(weeksCount) : '0 недель'}: цель «${goalLabelShort}», уровень «${lLabel}», техника «${tLabel}». ` +
    `Сплит: ${patternName}${daysPerWeek != null ? ` (≈${trimNum(daysPerWeek)} дн/нед)` : ''}; стиль прогрессии: ${progressionStyleRu(style)}.`;

  const bodyParts: string[] = [
    `Контекст: дисциплина «${dLabel}», цель «${goalLabelShort}», уровень «${lLabel}», техника «${tLabel}», недель: ${weeksCount}, дней/нед: ${
      daysPerWeek != null ? trimNum(daysPerWeek) : 'не указано'
    }, сплит «${patternName}».`,
    pathSentence,
    `Структура: фазы ${phasesSeq || 'не заданы'}; блоки: ${blocksText}. Мезоциклы и недели объясняются отдельными карточками.`,
    targetLine,
    `Объём/нагрузка: ${stats.exerciseCount} упражнений, ${setsWord(stats.totalSets)} в плане; ${loadSummary}.`,
    `Стиль/техника: ${tLabel}${gripFocus ? `, фокус хвата «${gripFocus}»` : ''}${
      implementLabel ? `, снаряд «${implementLabel}»` : ''
    }${weakPoints.length ? `; слабые точки: ${weakPoints.join(', ')}` : '; слабые точки не заданы'}${
      focusGroup ? `; фокус-группа: ${focusGroup}` : ''
    }${equipment.length ? `; оборудование: ${equipment.join(', ')}` : ''}.`,
    safetySentence,
    'Честность: числа объёмов/процентов и лимиты — практика и эвристика проекта, а не медицинская норма; источники и уровни — в объяснении «Источники».',
  ];

  const bullets = dedupeStr([
    `Дисциплина: ${dLabel}; цель: ${goalLabelShort}; уровень: ${lLabel}; техника: ${tLabel}.`,
    `Формат: ${weeksCount > 0 ? weeksWord(weeksCount) : 'недели не заданы'}; дней/нед: ${
      daysPerWeek != null ? trimNum(daysPerWeek) : 'не указано'
    }; сплит: ${patternName}.`,
    `Фазы: ${phasesSeq || 'не заданы'}.`,
    `Прогрессия: ${progressionStyleRu(style)} — ${styleDesc}`,
    pathSentence,
    targetLine,
    `Слабые точки: ${weakPoints.length ? weakPoints.join(', ') : 'не заданы'}${focusGroup ? `; фокус-группа: ${focusGroup}` : ''}.`,
    safetySentence,
    ...rationaleExcerpt,
  ]);

  const whyHere = dedupeStr([
    `Цель «${goalLabelShort}» задаёт фазы и объёмы: ${phasesSeq || 'фазы не заданы'}.`,
    `Уровень «${lLabel}» определяет лимиты объёма/сухожилий и допустимую сложность.`,
    `Техника «${tLabel}» влияет на подбор упражнений и углов.`,
    `Сплит «${patternName}» выбран под ${daysPerWeek != null ? `${trimNum(daysPerWeek)} дн/нед` : 'доступную частоту'}.`,
    weakPoints.length
      ? `Слабые точки (${weakPoints.join(', ')}) учитываются в приоритетах объёма.`
      : 'Слабые точки не заданы — распределение по цели и уровню.',
    pathSentence,
  ]);

  const glossaryRefs = validGlossaryRefs([
    'mev',
    'mav',
    'mrv',
    'volume-sets',
    'rir',
    'workmax',
    'mesocycle',
    'microcycle',
    'deload',
    'taper',
    'acwr',
    'readiness',
    'progression',
  ]);

  const inputRefs = mergeRefs(
    ['discipline', 'goal', 'level', 'weeks', 'technique'],
    collectRefs(src, [
      'daysPerWeek',
      'patternId',
      'path',
      'mode',
      'weakPoints',
      'focusGroup',
      'equipment',
      'cycleId',
      'readyProgramId',
      'adaptationMode',
      'targetWeeks',
      'explanationLevel',
      'specialization',
      'legsAnchor',
      'contestSim',
      'gripFocus',
      'gripImplement',
      'maxSessionMinutes',
    ]),
    meta.factors && Array.isArray(meta.factors) ? (meta.factors as string[]) : [],
  );

  const appliedRules = Array.isArray(meta.appliedRules)
    ? dedupeStr((meta.appliedRules as any[]).map((x) => asStr(x))).slice(0, 16)
    : [];

  return {
    id: 'plan:main:overview',
    scope: 'plan',
    refId: 'main',
    title: 'Почему такой план',
    summary,
    body: bodyParts.join('\n'),
    bullets,
    whyHere,
    how: howFromStats(stats, `вес: ${loadSummary}`),
    progression: styleDesc,
    substitutions: defaultSubstitutions(),
    risks: dedupeStr([
      ...(Array.isArray(plan.safetyWarnings) ? plan.safetyWarnings.slice(0, 3).map((x) => asStr(x)) : []),
      'Перегруз сухожилий/локтя при раннем добавлении веса — держите RIR-коридор и следите за болью.',
      'При острой боли план не заменяет врача — остановитесь и обратитесь к специалисту.',
    ]),
    mistakes: defaultMistakes(),
    cues: defaultCues(),
    glossaryRefs,
    inputRefs,
    ruleId: 'plan-overview',
    ...(appliedRules.length ? { appliedRuleIds: appliedRules } : {}),
    evidence: 'project_method',
    sources: methodSources(['specificity-technique', 'volume-frequency', 'monitoring-progression', 'deload', 'taper']),
    confidence: 'medium',
    visibility: 'all',
    generatedBy: 'engine',
    version,
  };
}

function planVolumeExplanation(plan: ArmPlan, src: InputLike, version: string): ArmExplanation {
  const weeks = weeksOf(plan);
  const allEx = allPlanExercises(plan);
  const stats = statsForExercises(allEx);
  const loadSummary = loadSummaryFor(allEx, src);
  const targets = Object.entries((plan.volumeTargets || {}) as Record<string, any>).filter(
    ([, v]) => v && typeof v === 'object',
  );
  const targetLines = targets.map(([m, v]) => {
    const t = asNum(v.targetSets) ?? 0;
    const mev = asNum(v.mev) ?? 0;
    const mav = asNum(v.mav) ?? 0;
    const mrv = asNum(v.mrv) ?? 0;
    const freq = asNum(v.frequency);
    return `${muscleLabel(m)}: цель ${trimNum(t)} ${plural(t, 'сет', 'сета', 'сетов')}/нед · MEV ${trimNum(mev)} · MAV ${trimNum(mav)} · MRV ${trimNum(mrv)}${
      freq != null ? ` · частота ≈${trimNum(freq)}×/нед` : ''
    } — ориентир/эвристика`;
  });

  const weeksTotals = weeks.map((wk, i) => ({
    no: weekNumberOf(wk, i),
    total: exercisesOf(wk).reduce((s, ex) => s + (asNum(ex.sets) ?? 0), 0),
  }));
  const weekTotalsText = weeksTotals.length
    ? weeksTotals.map((w) => `Н${w.no}: ${trimNum(w.total)}`).join(', ')
    : 'недели не заданы';

  const limits: string[] = [];
  if (asNum((plan as any).recoveryMult) != null)
    limits.push(`множитель восстановления ×${trimNum(asNum((plan as any).recoveryMult) ?? 0)}`);
  if (asNum(src.recoveryMultOverride) != null)
    limits.push(`recoveryMultOverride ×${trimNum(asNum(src.recoveryMultOverride) ?? 0)}`);
  if (asNum(src.labMrvMultiplier) != null)
    limits.push(`лаб-множитель MRV ×${trimNum(asNum(src.labMrvMultiplier) ?? 0)}`);
  if (Array.isArray(src.labWarnings) && src.labWarnings.length)
    limits.push(`лаб-предупреждения: ${src.labWarnings.length}`);
  if (src.pedDoses || src.pedContext || src.pharmaPhase) limits.push('PED-контекст (множитель объёма, без назначений)');
  if (asNum(src.sleepHours) != null) limits.push(`сон ${trimNum(asNum(src.sleepHours) ?? 0)} ч`);
  if (asNum(src.hrvMs) != null) limits.push(`HRV ${trimNum(asNum(src.hrvMs) ?? 0)} мс`);
  if (asNum(src.stressLevel) != null) limits.push(`стресс ${trimNum(asNum(src.stressLevel) ?? 0)}`);
  if (Array.isArray(src.injuries) && src.injuries.length) limits.push(`травмы/ограничения: ${src.injuries.length}`);
  if ((plan as any).mrvByMuscle && typeof (plan as any).mrvByMuscle === 'object') {
    limits.push(`MRV по мышцам пересчитан (${Object.keys((plan as any).mrvByMuscle).length} групп)`);
  }
  if (asNum(src.maxSessionMinutes) != null)
    limits.push(`лимит сессии ${trimNum(asNum(src.maxSessionMinutes) ?? 0)} мин`);
  if ((plan as any).tendonBudget && typeof (plan as any).tendonBudget === 'object')
    limits.push('недельный сухожильный бюджет учтён');
  const limitsText = limits.length
    ? limits.join('; ')
    : 'явных ограничителей во входе нет — действуют базовые лимиты уровня, времени и сухожилий';

  const summary = `Объём и интенсивность: ${targets.length ? `${targets.length} целей по мышцам` : 'цели не заданы'}, всего ${setsWord(stats.totalSets)} в плане; цифры — практика/эвристика, не медицинская норма.`;

  const body = [
    `Недельные целевые сеты (из plan.volumeTargets): ${targetLines.length ? '\n' + targetLines.join('\n') : 'не заданы'}.`,
    `Фактический объём плана: ${setsWord(stats.totalSets)}; по неделям: ${weekTotalsText}.`,
    `Что ограничило объём: ${limitsText}.`,
    `Нагрузка: ${loadSummary}; RIR-коридор: ${stats.minRir != null ? `RIR ${fmtRange(stats.minRir, stats.maxRir)}` : 'не задан'}.`,
    'MEV/MAV/MRV в движке — ориентиры (практика/эвристика). В методологии объём опирается на обзор/мета-регрессии, но конкретные числа для армрестлинга не являются РКИ-нормой.',
  ].join('\n');

  return {
    id: 'plan:volume:volume-targets',
    scope: 'plan',
    refId: 'volume',
    title: 'Объём и интенсивность: откуда цифры',
    summary,
    body,
    bullets: dedupeStr([
      ...targetLines.slice(0, 8),
      `Факт по неделям: ${weekTotalsText}.`,
      `Ограничители: ${limitsText}.`,
      `RIR/RPE: ${stats.minRir != null ? `RIR ${fmtRange(stats.minRir, stats.maxRir)}` : 'не задан'} (ориентир, не норма).`,
    ]),
    whyHere: dedupeStr([
      `Цель «${goalLabel(plan.goal || src.goal)}» задаёт стартовую цель объёма (MEV/MAV/MRV).`,
      `Уровень «${levelRu(plan.level || src.level)}» определяет базовые MEV/MAV/MRV и сухожильный лимит.`,
      ...limits.slice(0, 4).map((l) => `Учтено: ${l}.`),
    ]),
    how: howFromStats(stats, `вес: ${loadSummary}`),
    progression: `Объём по неделям: ${weekTotalsText}. Стиль: ${baseProgressionText(plan, src)}`,
    substitutions: defaultSubstitutions(),
    risks: dedupeStr([
      'Превышение MRV не даёт бонуса: рост объёма без восстановления повышает риск перегруза (практика).',
      'Сухожилия адаптируются медленнее мышц — резкий рост объёма/веса рискован (практика/эвристика).',
      ...(Array.isArray(plan.safetyWarnings) ? plan.safetyWarnings.slice(0, 2).map((x) => asStr(x)) : []),
    ]),
    mistakes: [
      'Добавлять сеты «на всякий случай» сверх MRV.',
      'Считать MEV/MAV/MRV медицинской нормой, а не ориентиром.',
      'Игнорировать сон/готовность при росте объёма.',
    ],
    cues: [
      'Сверяйте недельный объём по мышцам с целями MEV/MAV/MRV.',
      'Держите RIR-коридор и следите за болью в локте/плече.',
      'Меняйте объём по чек-инам и факту, а не по ощущению «мало».',
    ],
    glossaryRefs: validGlossaryRefs([
      'mev',
      'mav',
      'mrv',
      'volume-sets',
      'effective-sets',
      'rir',
      'rpe',
      'acwr',
      'tendon-limit',
    ]),
    inputRefs: mergeRefs(
      ['goal', 'level', 'weeks'],
      collectRefs(src, [
        'volumeGoal',
        'volumeRamp',
        'volumeWave',
        'recoveryMultOverride',
        'labMrvMultiplier',
        'labWarnings',
        'sleepHours',
        'hrvMs',
        'stressLevel',
        'pedDoses',
        'pedContext',
        'pharmaPhase',
        'injuries',
        'maxSessionMinutes',
        'mevCalibration',
      ]),
    ),
    ruleId: 'volume-targets',
    evidence: 'heuristic',
    sources: methodSources(['volume-frequency', 'dose-response-pelland', 'tendon-heuristic', 'rir-proximity']),
    confidence: 'low',
    visibility: 'standard_pro',
    generatedBy: 'engine',
    version,
  };
}

function planSafetyExplanation(plan: ArmPlan, src: InputLike, version: string): ArmExplanation {
  const allEx = allPlanExercises(plan);
  const stats = statsForExercises(allEx);
  const loadSummary = loadSummaryFor(allEx, src);
  const gates: string[] = [];

  if (Array.isArray(src.injuries) && src.injuries.length) {
    for (const inj of src.injuries) {
      if (!inj || typeof inj !== 'object') continue;
      const bits: string[] = [`${muscleLabel((inj as any).muscle)}`];
      if ((inj as any).exclude) bits.push('исключено');
      if (asNum((inj as any).volumePct) != null) bits.push(`объём ${trimNum(asNum((inj as any).volumePct) ?? 0)}%`);
      if (asNum((inj as any).weightPct) != null) bits.push(`вес ${trimNum(asNum((inj as any).weightPct) ?? 0)}%`);
      if (asNum((inj as any).repsCap) != null) bits.push(`повторы ≤ ${trimNum(asNum((inj as any).repsCap) ?? 0)}`);
      if (asStr((inj as any).from) || asStr((inj as any).to))
        bits.push(`${asStr((inj as any).from) || '…'}–${asStr((inj as any).to) || '…'}`);
      gates.push(`Травма/ограничение: ${bits.join(' · ')}.`);
    }
  } else {
    gates.push('Травмы/ограничения во входе не заданы.');
  }
  if (src.painMonitor)
    gates.push(
      'Боль-монитор 24/48 ч передан — вердикт учтён в плане и строках rationale (правило прогрессии, не диагноз).',
    );
  if (src.readinessStatus) {
    const autoApply = src.readinessAutoApply === true || asStr(src.readinessAutoApply) === 'true';
    gates.push(`Готовность: ${asStr(src.readinessStatus)}${autoApply ? ' (авторегуляция opt-in)' : ''}.`);
  }
  if ((plan as any).readinessAdjustment) {
    const ra = (plan as any).readinessAdjustment;
    gates.push(
      `Авторегуляция готовности: статус ${asStr(ra.status) || '—'}, объём ×${trimNum(asNum(ra.volumeMult) ?? 1)}, RIR +${trimNum(asNum(ra.rirShift) ?? 0)}, применено: ${ra.applied ? 'да' : 'нет'}.`,
    );
  }
  const rt = (plan as any).returnToLoadApplied || src.returnToLoad;
  if (rt && typeof rt === 'object') {
    gates.push(
      `Возврат к нагрузке (${asStr(rt.phase) || '—'}): вес ≤ ${trimNum(asNum(rt.maxLoadPct) ?? 100)}% workMax, RIR ≥ ${trimNum(asNum(rt.minRir) ?? 0)}, холд ≤ ${trimNum(asNum(rt.maxHoldSeconds) ?? 0)} с (практика/эвристика, не назначение).`,
    );
  }
  if (asNum(src.ageYears) != null) {
    const age = asNum(src.ageYears) ?? 0;
    if (age > 0 && age < 18)
      gates.push(`Возраст ${trimNum(age)}: подростковый режим — осторожность, без отказов/максимумов (практика).`);
    else if (age >= 50)
      gates.push(`Возраст ${trimNum(age)}: masters-контур — более частый делод/контроль сухожилий (практика).`);
  }
  if (src.pedDoses || src.pedContext || src.pharmaPhase) {
    gates.push(
      `PED-контекст: фаза «${asStr(src.pharmaPhase) || 'не указана'}» — учитывается только как фактор восстановления/объёма, без доз и схем; см. дисклеймер.`,
    );
  }
  if (Array.isArray(src.checkins) && src.checkins.length)
    gates.push(`Чек-ины: ${src.checkins.length} шт. (боль/вес/сон/энергия учитываются).`);
  if (Array.isArray(src.acwrDangerMuscles) && src.acwrDangerMuscles.length) {
    gates.push(
      `ACWR danger: ${src.acwrDangerMuscles.map((m: any) => muscleLabel(m)).join(', ')} — объём снижен в первые недели (практика).`,
    );
  }
  if (Array.isArray(plan.safetyWarnings) && plan.safetyWarnings.length) {
    gates.push(...plan.safetyWarnings.slice(0, 5).map((x) => asStr(x)));
  }
  const hasExplicitGate =
    (Array.isArray(src.injuries) && src.injuries.length > 0) ||
    !!src.painMonitor ||
    !!src.readinessStatus ||
    !!rt ||
    !!src.pedDoses ||
    !!src.pedContext ||
    !!src.pharmaPhase ||
    (Array.isArray(plan.safetyWarnings) && plan.safetyWarnings.length > 0);
  if (!hasExplicitGate) {
    gates.push('Активных safety-overrides нет — план собран по базовой методике и общим гейтам.');
  }

  const summary = hasExplicitGate
    ? `Безопасность: применены гейты (${ruCount(gates.length, RU_ITEMS)}) — травмы, боль, готовность, возврат, сухожилия и PED-контекст учитываются как практика.`
    : 'Безопасность: активных ограничений во входе нет; действуют общие правила контроля боли, RIR и сухожилий.';

  const body = [
    'Гейты безопасности (все — правила практики/эвристики проекта, не медицинское назначение и не диагноз):',
    ...gates.map((g) => `• ${g}`),
    'Что запрещено/заменено: при травме/боли упражнения и объём ограничиваются или заменяются; при острой боли и красных флагах тренировочный план не применяется — сначала врач.',
  ].join('\n');

  return {
    id: 'plan:safety:safety-gates',
    scope: 'plan',
    refId: 'safety',
    title: 'Безопасность: какие гейты применены',
    summary,
    body,
    bullets: dedupeStr(gates.slice(0, 10)),
    whyHere: dedupeStr([
      'Гейты применяются до/во время сборки плана и отражаются в упражнениях и неделях.',
      hasExplicitGate
        ? 'Во входе есть активные факторы безопасности — они перечислены в пунктах выше.'
        : 'Во входе нет активных факторов — действуют общие правила.',
      'При острой боли/травме план не является медицинским назначением: остановиться и обратиться к врачу.',
    ]),
    how: howFromStats(stats, `вес: ${loadSummary}`),
    progression: `При красной готовности/боли первая неделя может стать разгрузочной (практика авторегуляции). ${baseProgressionText(plan, src)}`,
    substitutions: [
      {
        when: 'Острая боль или красный флаг',
        to: ['остановить тренировку', 'обратиться к врачу; план не медицинское назначение'],
        note: 'red flag → сначала врач',
      },
      {
        when: 'Возврат после перерыва/травмы',
        to: ['начать с фазы возврата к нагрузке (границы веса/RIR/холда)', 'не возвращать прежние веса сразу'],
        note: 'верхние границы — практика/эвристика, допуск — врач',
      },
    ],
    risks: dedupeStr([
      ...(Array.isArray(plan.safetyWarnings) ? plan.safetyWarnings.slice(0, 4).map((x) => asStr(x)) : []),
      'Игнорирование боли и красной готовности ведёт к перегрузу сухожилий/локтя (практика).',
      'Острая боль, травма или перелом — стоп и врач; план не заменяет диагностику и лечение.',
    ]),
    mistakes: [
      'Тренироваться «через боль» и игнорировать чек-ины.',
      'Возвращаться к прежним весам сразу после перерыва.',
      'Считать PED-контекст поводом повышать объём без восстановления.',
    ],
    cues: [
      'Отслеживать боль локтя/плеча/кисти в чек-инах и боль-мониторе.',
      'При красной готовности — разгрузочная неделя по плану (практика).',
      'При острой боли или красных флагах — стоп и врач.',
    ],
    glossaryRefs: validGlossaryRefs([
      'doms',
      'return-to-load',
      'readiness',
      'acwr',
      'hook-cap',
      'tendon-limit',
      'ped-context',
      'harm-reduction',
      'disclaimer',
    ]),
    inputRefs: mergeRefs(
      ['level'],
      collectRefs(src, [
        'injuries',
        'painMonitor',
        'readinessStatus',
        'readinessAutoApply',
        'returnToLoad',
        'ageYears',
        'pedDoses',
        'pedContext',
        'pharmaPhase',
        'sex',
        'checkins',
        'acwrDangerMuscles',
        'acwrRatio',
        'labWarnings',
      ]),
    ),
    ruleId: 'safety-gates',
    evidence: 'practice',
    sources: methodSources([
      'humeral-fracture-return',
      'hook-elbow',
      'tendon-heuristic',
      'youth-medial-epicondyle',
      'rir-proximity',
      'deload',
    ]),
    confidence: 'medium',
    visibility: 'all',
    generatedBy: 'engine',
    version,
  };
}

function planNextStepsExplanation(plan: ArmPlan, src: InputLike, version: string): ArmExplanation {
  const allEx = allPlanExercises(plan);
  const stats = statsForExercises(allEx);
  const loadSummary = loadSummaryFor(allEx, src);
  const steps: string[] = [];

  if (src.calibrationPending || (Array.isArray(src.calibration) && src.calibration.length > 0)) {
    steps.push(
      Array.isArray(src.calibration) && src.calibration.length > 0
        ? `Калибровка: во входе ${ruCount(src.calibration.length, RU_ENTRIES)} — проверьте пересчитанные веса workMax после ввода факта.`
        : 'Калибровка: неделя 1 калибровочная — выполните тестовые подходы, введите факт и пересоберите план.',
    );
  } else {
    steps.push('Калибровка: если веса — ориентиры, пройдите калибровку (тестовые подходы/холды) и пересоберите план.');
  }
  const testEvery = asNum(src.testWeekEvery);
  if (testEvery != null && testEvery > 0) {
    steps.push(
      `Тест-неделя: запланирована каждые ${trimNum(testEvery)} ${plural(testEvery, 'неделю', 'недели', 'недель')} — вводите факт для сверки workMax.`,
    );
  } else {
    steps.push('Тест-неделя: выключена (testWeekEvery не задан) — можно включить для планового замера раз в мезоцикл.');
  }
  if (Array.isArray(src.checkins) && src.checkins.length) {
    steps.push(
      `Чек-ины: ${src.checkins.length} шт. — следите за трендом веса/сна/боли; боль локтя две недели подряд → разгрузка (правило практики).`,
    );
  } else {
    steps.push('Чек-ины: заполняйте недельный чек-ин (сон, энергия, боль) — это вход авторегуляции.');
  }
  if (src.painMonitor) {
    steps.push('Боль-монитор: продолжайте отмечать боль 24/48 ч; вердикт stop/deload → разгрузка, red flag → врач.');
  } else {
    steps.push('Боль-монитор: при появлении боли локтя/плеча/кисти — включите отметки 24/48 ч.');
  }
  if (src.readinessStatus) {
    steps.push(
      `Готовность сейчас: ${asStr(src.readinessStatus)}; при красной — первая неделя разгрузочная (практика авторегуляции).`,
    );
  } else {
    steps.push('Готовность: оценивайте сон/HRV/стресс перед тяжёлыми неделями.');
  }
  steps.push('Следующий пересбор: по факту дневника/чек-инов или через мезоцикл; план не статичен.');

  const summary = `Что делать дальше: ${steps[0].replace(/\.$/, '')}; ${steps[steps.length - 1].replace(/\.$/, '')}.`;

  return {
    id: 'plan:next-steps:next-steps',
    scope: 'plan',
    refId: 'next-steps',
    title: 'Что делать дальше',
    summary,
    body: steps.map((s) => `• ${s}`).join('\n'),
    bullets: steps,
    whyHere: dedupeStr([
      'План — живая инструкция: без обратной связи (факт, чек-ины, боль, готовность) он не адаптируется.',
      'Калибровка/тест-неделя убирают неопределённость весов-ориентиров.',
      'Боль и готовность — входы правил практики; при красных флагах — врач.',
    ]),
    how: howFromStats(stats, `вес: ${loadSummary}`),
    progression: `Следующий шаг прогрессии: ${baseProgressionText(plan, src)} Плюс контроль RIR, боли и чек-инов.`,
    substitutions: [
      {
        when: 'Плато дольше мезоцикла или нет прогресса веса',
        to: ['пересобрать план по факту дневника', 'снизить объём/добавить делод', 'проверить сон и питание'],
        note: 'честная диагностика вместо автоматического добавления объёма',
      },
      {
        when: 'Боль/красная готовность',
        to: ['снизить объём и добавить RIR', 'сделать разгрузочную неделю', 'при острой боли — врач'],
        note: 'правило практики',
      },
    ],
    risks: [
      'Без обратной связи план не адаптируется под факт и восстановление.',
      'Пропуск калибровки оставляет веса-ориентиры неточными (оценка/estimate).',
      'Игнорирование боли/красной готовности ведёт к перегрузу (практика).',
    ],
    mistakes: [
      'Не вводить факт и ждать, что план «как-нибудь» сработает.',
      'Пересобирать план каждую неделю без причины.',
      'Пропускать чек-ины и боль-монитор.',
    ],
    cues: [
      'Заполняйте чек-ин и вводите факт по сессиям.',
      'Сверяйте прогресс с тест-неделей/калибровкой.',
      'При красной готовности или боли — разгрузка, при red flag — врач.',
    ],
    glossaryRefs: validGlossaryRefs([
      'calibration',
      'test-week',
      'readiness',
      'doms',
      'acwr',
      'deload',
      'workmax',
      'progression',
      'disclaimer',
    ]),
    inputRefs: mergeRefs(
      ['goal', 'level'],
      collectRefs(src, [
        'calibrationPending',
        'calibration',
        'testWeekEvery',
        'checkins',
        'painMonitor',
        'readinessStatus',
        'readinessAutoApply',
        'previousPlan',
        'diary',
        'testWeekEvery',
      ]),
    ),
    ruleId: 'next-steps',
    evidence: 'practice',
    sources: methodSources(['monitoring-progression', 'volume-frequency', 'deload']),
    confidence: 'medium',
    visibility: 'all',
    generatedBy: 'engine',
    version,
  };
}

function planSourcesExplanation(plan: ArmPlan, src: InputLike, version: string): ArmExplanation {
  const allEx = allPlanExercises(plan);
  const stats = statsForExercises(allEx);
  const loadSummary = loadSummaryFor(allEx, src);
  const bullets = ARM_METHODOLOGY_PRINCIPLES.map(
    (p) => `${p.title} — ${ARM_EVIDENCE_LEVEL_RU[p.level] || p.level}: ${p.source}`,
  );
  const meta = planMeta(plan);
  const appliedRules = Array.isArray(meta.appliedRules)
    ? dedupeStr((meta.appliedRules as any[]).map((x) => asStr(x)))
    : [];
  const summary =
    'Источники и уровни: обзоры/метаанализы, РКИ, наблюдательные данные и практика; числа объёмов/лимитов движка — практика/эвристика проекта.';
  const body = [
    'Каждое правило и каждое объяснение ссылается на источник либо честно помечено «практика»/«эвристика»; PMID/DOI взяты только из существующих модулей (arm-methodology.ts, arm-exercise-why.ts).',
    'Уровни различаются по дизайну и применимости: SR/MA и РКИ чаще из общей силовой подготовки, а не конкретно по армрестлингу; наблюдательные данные — про травмы и биомеханику ARM; практика/эвристика — про объёмы, лимиты и структуру плана.',
    appliedRules.length
      ? `Правила, отмеченные движком: ${appliedRules.join(', ')}.`
      : 'Список применённых правил в generationMeta не передан.',
  ].join('\n');
  return {
    id: 'plan:sources:sources',
    scope: 'plan',
    refId: 'sources',
    title: 'Источники, уровни и честность',
    summary,
    body,
    bullets,
    whyHere: [
      'Каждое объяснение плана/недели/сессии/упражнения содержит поле sources и evidence.',
      'Эвристики проекта (MEV/MAV/MRV, проценты, hook-cap, лимиты) не маскируются под исследования.',
      'При отсутствии прямого источника ставится practice/heuristic, а не выдуманный PMID/DOI.',
    ],
    how: howFromStats(stats, `вес: ${loadSummary}`),
    progression: baseProgressionText(plan, src),
    substitutions: defaultSubstitutions(),
    risks: [
      'Источники различаются по дизайну и переносимости на армрестлинг: SR/MA и РКИ — не обязательно по ARM-популяции.',
      'Эвристики проекта — ориентиры, а не медицинская норма; решение по травме/здоровью — за врачом.',
    ],
    mistakes: [
      'Принимать числа эвристик за доказанную «норму».',
      'Ссылаться на исследование без учёта его дизайна/популяции.',
    ],
    cues: [
      'Смотрите на evidence и sources рядом с утверждением.',
      'Для практических чисел ищите пометку «практика/эвристика».',
    ],
    glossaryRefs: validGlossaryRefs(['sfr', 'rir', 'volume-sets', 'deload', 'taper', 'disclaimer']),
    inputRefs: mergeRefs(['level', 'goal', 'technique'], collectRefs(src, ['labWarnings', 'explanationLevel'])),
    ruleId: 'sources',
    evidence: 'project_method',
    sources: dedupeSources([
      ...principleSourceRefs(ARM_METHODOLOGY_PRINCIPLES.map((p) => p.id)),
      {
        label: 'каталог ARM / практика (arm-exercise-why.ts)',
        note: 'техника и методика упражнений; источники — в записях упражнений',
      },
    ]),
    confidence: 'medium',
    visibility: 'standard_pro',
    generatedBy: 'engine',
    version,
  };
}

function buildPlanScope(plan: ArmPlan, src: InputLike, version: string): ArmExplanation[] {
  return [
    planOverviewExplanation(plan, src, version),
    planVolumeExplanation(plan, src, version),
    planSafetyExplanation(plan, src, version),
    planNextStepsExplanation(plan, src, version),
    planSourcesExplanation(plan, src, version),
  ];
}

/* ── Мезоциклы ──────────────────────────────────────────────────────────────── */

function buildMesocycleScope(plan: ArmPlan, src: InputLike, version: string): ArmExplanation[] {
  const weeks = weeksOf(plan);
  if (!weeks.length) return [];
  const blocks = blocksForPlan(plan);
  const out: ArmExplanation[] = [];
  for (const block of blocks) {
    const indexed = weeks
      .map((wk, i) => ({ wk, no: weekNumberOf(wk, i) }))
      .filter((x) => x.no >= block.weekStart && x.no <= block.weekEnd);
    if (!indexed.length) continue;
    const blockWeeks = indexed.map((x) => x.wk);
    const blockNos = indexed.map((x) => x.no);
    const exercises = blockWeeks.flatMap((wk) => exercisesOf(wk));
    const stats = statsForExercises(exercises);
    const loadSummary = loadSummaryFor(exercises, src);
    const phases = dedupeStr(blockWeeks.map((wk) => asStr(wk.phase) || 'accumulation'));
    const mainPhase = phases[0] || 'accumulation';
    const phaseNames = phases.map(phaseRu).join(' → ');
    const phaseObjective = block.objective || PHASE_OBJECTIVE[mainPhase] || 'цель блока не указана';
    const style = progressionStyleOf(plan, src);

    const deloadWeeks = indexed.filter((x) => x.wk.deload || asStr(x.wk.phase) === 'deload').map((x) => x.no);
    const taperWeeks = indexed.filter((x) => x.wk.taper || asStr(x.wk.phase) === 'peaking').map((x) => x.no);
    const mults = dedupeStr(
      blockWeeks.map((wk) => (asNum(wk.weekMult) != null ? `×${trimNum(asNum(wk.weekMult) ?? 1)}` : '')),
    );
    const tableKinds = dedupeStr(
      indexed.map((x) => {
        const k = tableKindForWeek(x.wk, x.no, weeks.length);
        return TABLE_KIND_RU[k] || k;
      }),
    );
    const peaksOverlap = (Array.isArray(plan.peakWindows) ? plan.peakWindows : []).filter(
      (pw: any) =>
        pw &&
        typeof pw === 'object' &&
        (blockNos.includes(Math.round(asNum(pw.week) ?? -1)) ||
          (Array.isArray(pw.leadWeeks) &&
            pw.leadWeeks.some((w: any) => blockNos.includes(Math.round(asNum(w) ?? -1))))),
    );
    const specActive = !!plan.specializationSchedule?.active;
    const specTargets =
      specActive && Array.isArray(plan.specializationSchedule?.blocks)
        ? dedupeStr(
            plan
              .specializationSchedule!.blocks.filter(
                (b) => b && b.weekStart <= block.weekEnd && b.weekEnd >= block.weekStart,
              )
              .flatMap((b) => (Array.isArray(b.targets) ? b.targets : []))
              .map((t) => muscleLabel(t)),
          )
        : [];

    const refId = `${block.weekStart}-${block.weekEnd}`;
    const ruleId = `block-${safeKey(block.id || block.name || 'meso')}`;
    const summary = `${block.name}: ${phaseNames}, ${weeksWord(blockWeeks.length)} (${block.weekStart}–${block.weekEnd}); цель — ${phaseObjective}.`;

    const whyHere = dedupeStr([
      `Цель плана «${goalLabel(plan.goal || src.goal)}» → фаза ${phaseNames}.`,
      `Уровень «${levelRu(plan.level || src.level)}» и ${weeksWord(blockWeeks.length)} определяют длину блока.`,
      ...(peaksOverlap.length
        ? peaksOverlap.map(
            (pw: any) =>
              `Старт «${asStr(pw.name) || 'пик'}» (${asStr(pw.priority) || '—'}) попадает в блок: неделя ${trimNum(asNum(pw.week) ?? 0)}.`,
          )
        : []),
      ...(specTargets.length ? [`Специализация: ${specTargets.join(', ')}.`] : []),
      ...(deloadWeeks.length ? [`Разгрузочные недели: ${deloadWeeks.join(', ')}.`] : []),
      ...(taperWeeks.length ? [`Тейпер/пик: ${taperWeeks.join(', ')}.`] : []),
    ]);

    const body = [
      `Блок «${block.name}» (недели ${block.weekStart}–${block.weekEnd}, ${weeksWord(blockWeeks.length)}): фазы ${phaseNames}. Цель: ${phaseObjective}.`,
      `Почему этот блок: следует из цели «${goalLabel(plan.goal || src.goal)}», уровня «${levelRu(plan.level || src.level)}» и календаря/готовности; ${
        peaksOverlap.length ? `внутри есть окно старта, ` : ''
      }${specActive ? 'учтена специализация, ' : ''}стиль прогрессии — ${progressionStyleRu(style)}.`,
      `Что меняется к концу блока: ${deloadWeeks.length ? `разгрузка (нед. ${deloadWeeks.join(', ')}), ` : ''}${taperWeeks.length ? `тейпер/пик (нед. ${taperWeeks.join(', ')}), ` : ''}прогрессия идёт по стилю «${progressionStyleRu(style)}»; недельные множители: ${mults.length ? mults.join(', ') : 'не заданы'}.`,
      `Объём/нагрузка блока: ${setsWord(stats.totalSets)} в ${stats.exerciseCount} упражнениях; ${loadSummary}.`,
      `Стол/риски: режим стола по неделям — ${tableKinds.join(', ') || 'не задан'}; при боли/красной готовности блок корректируется (практика авторегуляции).`,
    ].join('\n');

    const principleIds = phasePrincipleIds(mainPhase);
    const applied: string[] = [];
    if (deloadWeeks.length) applied.push('deload-schedule');
    if (taperWeeks.length) applied.push('taper-window');
    if (peaksOverlap.length) applied.push('peak-window');
    if (specActive) applied.push('specialization-block');

    out.push({
      id: `mesocycle:${refId}:${ruleId}`,
      scope: 'mesocycle',
      refId,
      title: `${block.name} (нед. ${block.weekStart}–${block.weekEnd}) — ${phaseNames}`,
      summary,
      body,
      bullets: dedupeStr([
        `Блок: ${block.name}; недели ${block.weekStart}–${block.weekEnd} (${weeksWord(blockWeeks.length)}).`,
        `Фазы: ${phaseNames}; цель: ${phaseObjective}.`,
        `Прогрессия: ${progressionStyleRu(style)}${mults.length ? `; множители недель ${mults.join(', ')}` : ''}.`,
        `Делод: ${deloadWeeks.length ? deloadWeeks.join(', ') : 'нет'}; тейпер/пик: ${taperWeeks.length ? taperWeeks.join(', ') : 'нет'}.`,
        `Стол по неделям: ${tableKinds.join(', ') || 'не задан'}.`,
        `Объём: ${setsWord(stats.totalSets)}; ${loadSummary}.`,
        ...(specTargets.length ? [`Специализация: ${specTargets.join(', ')}.`] : []),
      ]),
      whyHere,
      how: howFromStats(stats, `вес: ${loadSummary}`),
      progression:
        taperWeeks.length || deloadWeeks.length
          ? `К концу блока: ${deloadWeeks.length ? 'разгрузка' : ''}${deloadWeeks.length && taperWeeks.length ? ' + ' : ''}${taperWeeks.length ? 'тейпер/пик' : ''}; вес в этих неделях не повышается (практика).`
          : `Внутри блока: ${baseProgressionText(plan, src)}`,
      substitutions: [
        {
          when: 'Меняются даты старта или длина цикла',
          to: ['сдвинуть/сократить блок по календарю', 'выбрать короткий/адаптивный тейпер (taper-model)'],
          note: 'целостность фаз важнее точного числа недель',
        },
        {
          when: 'Боль/красная готовность посреди блока',
          to: ['добавить разгрузочную неделю', 'снизить объём блока и вернуться к фазе'],
          note: 'практика авторегуляции, не диагноз',
        },
      ],
      risks: dedupeStr([
        ...(deloadWeeks.length ? ['Делод — не повод добавлять отказные подходы и лишний объём.'] : []),
        ...(taperWeeks.length
          ? ['Тейпер/пик: не добавлять новые упражнения и PR — риск перегруза перед стартом.']
          : []),
        ...(tableKinds.includes(TABLE_KIND_RU.stress)
          ? ['В блоке есть стрессовая неделя стола — высокий риск для локтя/сухожилий, следить за болью.']
          : []),
        ...(Array.isArray(plan.safetyWarnings) ? plan.safetyWarnings.slice(0, 2).map((x) => asStr(x)) : []),
        'Острая боль — остановиться и обратиться к врачу; план не медицинское назначение.',
      ]),
      mistakes: dedupeStr([
        'Превращать разгрузочный блок в дополнительный объём.',
        'Прыгать через фазу накопления сразу в пик без базы.',
        'Игнорировать чек-ины и боль на границе блоков.',
      ]),
      cues: [
        'Держите цель блока, а не только цифры весов.',
        'Сверяйте недельный объём и RIR на чек-ине.',
        'На границе блоков проверьте готовность и боль.',
      ],
      glossaryRefs: validGlossaryRefs([
        'mesocycle',
        'block',
        'microcycle',
        'accumulation',
        'intensification',
        'peaking',
        'deload',
        'taper',
        'peak',
        'progression',
        ...(deloadWeeks.length ? ['deload'] : []),
        ...(taperWeeks.length ? ['taper'] : []),
      ]),
      inputRefs: mergeRefs(
        ['goal', 'level', 'weeks'],
        collectRefs(src, [
          'peaks',
          'competitionDateIso',
          'specialization',
          'specializationSchedule',
          'previousPlan',
          'diary',
          'readinessStatus',
          'checkins',
          'adaptiveTaper',
        ]),
      ),
      ruleId,
      ...(applied.length ? { appliedRuleIds: applied } : {}),
      evidence: deloadWeeks.length || taperWeeks.length ? 'practice' : 'project_method',
      sources: methodSources(principleIds),
      confidence: 'medium',
      visibility: 'standard_pro',
      generatedBy: 'engine',
      version,
    });
  }
  return out;
}

/* ── Неделя ─────────────────────────────────────────────────────────────────── */

function buildWeekExplanation(
  plan: ArmPlan,
  wk: ArmWeek,
  idx: number,
  src: InputLike,
  version: string,
): ArmExplanation {
  const weeks = weeksOf(plan);
  const weekNo = weekNumberOf(wk, idx);
  const phase = asStr(wk.phase) || 'accumulation';
  const sessions = sessionsOf(wk);
  const exercises = exercisesOf(wk);
  const stats = statsForExercises(exercises);
  const loadSummary = loadSummaryFor(exercises, src);
  const totalWeeks = weeks.length;
  const kind = tableKindForWeek(wk, weekNo, totalWeeks);
  const kindParams = tableWeekParams(kind);
  const tableSessions = sessions.filter((s) => s.tableTime).length;
  const style = progressionStyleOf(plan, src);

  const prev = idx > 0 ? weeks[idx - 1] : null;
  const prevNo = prev ? weekNumberOf(prev, idx - 1) : null;
  const prevSets = prev ? exercisesOf(prev).reduce((s, ex) => s + (asNum(ex.sets) ?? 0), 0) : 0;
  let changeText: string;
  if (!prev) {
    changeText = 'первая неделя плана';
  } else {
    const delta = prevSets > 0 ? Math.round(((stats.totalSets - prevSets) / prevSets) * 100) : null;
    const bits: string[] = [
      `к Н${prevNo}: ${delta != null ? `${delta > 0 ? '+' : ''}${delta}% подходов` : 'нет данных по подходам'}`,
    ];
    if (asStr(prev.phase) !== phase) bits.push(`фаза ${phaseRu(prev.phase)} → ${phaseRu(phase)}`);
    if (wk.deload && !prev.deload) bits.push('делод');
    if (wk.taper && !prev.taper) bits.push('тейпер');
    if (asNum(wk.weekMult) != null && asNum(prev.weekMult) != null && asNum(wk.weekMult) !== asNum(prev.weekMult)) {
      bits.push(`множитель ×${trimNum(asNum(wk.weekMult) ?? 1)}`);
    }
    changeText = bits.join('; ');
  }

  const peakText = wk.peak
    ? `Старт в неделе ${weekNo}: приоритет ${asStr((wk.peak as any).priority) || '—'}${asStr((wk.peak as any).name) ? ` («${asStr((wk.peak as any).name)}»)` : ''}.`
    : '';
  const tb = ((plan as any).tendonBudget && (plan as any).tendonBudget[weekNo]) || null;
  const tendonText =
    tb && typeof tb === 'object'
      ? `сухожильный бюджет: кондиционирование ${trimNum(asNum(tb.conditioningSets) ?? 0)}/${trimNum(asNum(tb.limit) ?? 0)}, спорт ${trimNum(asNum(tb.sportSets) ?? 0)}, всего ${trimNum(asNum(tb.totalSets) ?? 0)}${
          tb.overConditioning ? ' (превышение по кондиционированию — эвристика)' : ''
        }${asStr(tb.note) ? ` · ${asStr(tb.note)}` : ''}`
      : 'сухожильный бюджет недели не рассчитан (действует эвристика лимита по уровню)';

  const sessionSummary = sessions.length
    ? sessions
        .map((s, si) => {
          const tag = sessionTagLabel(s.sessionTag);
          return `д${asNum(s.day) ?? si + 1} ${tag}${s.tableTime ? ' (стол)' : ''}`;
        })
        .join(', ')
    : 'сессий нет';

  const summary = `Неделя ${weekNo}: ${phaseRu(phase)}${wk.deload ? ' (делод)' : ''}${wk.taper ? ' (тейпер)' : ''}, ${sessions.length} ${plural(sessions.length, 'сессия', 'сессии', 'сессий')}, ${setsWord(stats.totalSets)}; ${changeText}.`;

  const whyHere = dedupeStr([
    `Фаза недели — ${phaseRu(phase)}: ${PHASE_OBJECTIVE[phase] || 'цель фазы не задана'}.`,
    `Объём: ${setsWord(stats.totalSets)} (${changeText}).`,
    `Стол: режим ${TABLE_KIND_RU[kind] || kind} (${kindParams.intensityPct}, холд ${kindParams.holdSeconds}); сессий за столом: ${tableSessions} из ${sessions.length || 0}.`,
    ...(wk.deload ? ['Делод-неделя: объём снижен, без отказных подходов (практика).'] : []),
    ...(wk.taper ? ['Тейпер-неделя: объём снижен, интенсивность/специфика сохраняются.'] : []),
    ...(peakText ? [peakText] : []),
    ...(asStr(wk.note) ? [`Заметка плана: ${asStr(wk.note)}`] : []),
    ...(tb && tb.overConditioning
      ? ['Сухожильный бюджет недели превышен по кондиционированию — снизить кондиционирующие сеты.']
      : []),
  ]);

  const body = [
    `Неделя ${weekNo} из ${totalWeeks}: фаза ${phaseRu(phase)}, блок ${asStr(wk.block) || 'не указан'}.`,
    `Сессии (${sessions.length}): ${sessionSummary}.`,
    `Объём и интенсивность: ${setsWord(stats.totalSets)}; RIR ${stats.minRir != null ? fmtRange(stats.minRir, stats.maxRir) : 'не задан'}; ${loadSummary}. ${tendonText}.`,
    `Стол 3/2/1: режим ${TABLE_KIND_RU[kind] || kind} — интенсивность ${kindParams.intensityPct}, удержание ${kindParams.holdSeconds} (практика проекта).`,
    `Что изменилось против предыдущей недели: ${changeText}.${peakText ? ` ${peakText}` : ''}`,
    `Прогрессия: ${baseProgressionText(plan, src)}`,
    'Красные предупреждения: боль в локте/плече, превышение сухожильного лимита, красная готовность или скачок ACWR → снизить объём/сделать разгрузку; при острой боли — врач.',
  ].join('\n');

  const gl = validGlossaryRefs([
    'microcycle',
    'mesocycle',
    phase,
    'rir',
    'acwr',
    'readiness',
    'progression',
    'table-time',
    'tendon-limit',
    ...(wk.deload ? ['deload'] : []),
    ...(wk.taper ? ['taper', 'peak'] : []),
  ]);

  return {
    id: `week:${weekNo}:week-${safeKey(phase)}`,
    scope: 'week',
    refId: String(weekNo),
    title: `Неделя ${weekNo}: ${phaseRu(phase)}${wk.deload ? ' (делод)' : ''}${wk.taper ? ' (тейпер)' : ''}`,
    summary,
    body,
    bullets: dedupeStr([
      `Фаза: ${phaseRu(phase)}${wk.deload ? ' (делод)' : ''}${wk.taper ? ' (тейпер)' : ''}; блок: ${asStr(wk.block) || 'не указан'}.`,
      `Сессии (${sessions.length}): ${sessionSummary}.`,
      `Объём: ${setsWord(stats.totalSets)}${stats.minExerciseSets != null ? ` (на упражнение ${fmtRange(stats.minExerciseSets, stats.maxExerciseSets)})` : ''}.`,
      `RIR: ${stats.minRir != null ? fmtRange(stats.minRir, stats.maxRir) : 'не задан'}; отдых: ${stats.minRest != null ? `${fmtRange(stats.minRest, stats.maxRest)} с` : 'не задан'}.`,
      `Стол: ${TABLE_KIND_RU[kind] || kind} (${kindParams.intensityPct}, холд ${kindParams.holdSeconds}); сессий за столом ${tableSessions}/${sessions.length || 0}.`,
      `Сухожилия: ${tendonText}.`,
      `Изменение: ${changeText}.`,
      ...(peakText ? [peakText] : []),
      ...(asStr(wk.note) ? [`Заметка: ${asStr(wk.note)}`] : []),
      ...(asNum(wk.weekMult) != null ? [`Множитель недели: ×${trimNum(asNum(wk.weekMult) ?? 1)}.`] : []),
    ]),
    whyHere,
    how: howFromStats(stats, `вес: ${loadSummary}`),
    progression:
      wk.deload || phase === 'deload'
        ? `Делод: множитель ${asNum(wk.weekMult) != null ? `×${trimNum(asNum(wk.weekMult) ?? 1)}` : 'сниженный'} — объём урезан, вес не растёт, без отказных подходов.`
        : wk.taper || phase === 'peaking'
          ? 'Пик/тейпер: объём снижен, интенсивность и специфика сохраняются; не добавлять новые упражнения и PR.'
          : `Фаза ${phaseRu(phase)}: ${baseProgressionText(plan, src)}`,
    substitutions: [
      {
        when: 'Не хватает времени на неделю/сессию',
        to: ['сократить аксессуары в конце сессии', 'оставить основные упражнения и стол'],
        note: 'подробнее — в объяснении сессии',
      },
      {
        when: 'Боль, красная готовность, ACWR danger',
        to: ['снизить объём недели и добавить RIR', 'сделать разгрузочную неделю', 'при острой боли — врач'],
        note: 'практика авторегуляции, не диагноз',
      },
    ],
    risks: dedupeStr([
      ...(wk.deload || phase === 'deload' ? ['Делод не повод добавлять отказные подходы и лишний объём.'] : []),
      ...(wk.taper || phase === 'peaking'
        ? ['Тейпер/пик: риск перегруза перед стартом при добавлении новых упражнений/PR.']
        : []),
      ...(kind === 'stress'
        ? ['Стрессовая неделя стола: высокий риск для локтя/сухожилий — следить за болью и техникой.']
        : []),
      ...(tb && tb.overConditioning
        ? ['Превышен сухожильный бюджет по кондиционированию — снизить кондиционирующие сеты.']
        : []),
      ...(Array.isArray(plan.safetyWarnings) ? plan.safetyWarnings.slice(0, 2).map((x) => asStr(x)) : []),
      'Острая боль/красный флаг — остановиться и обратиться к врачу; план не медицинское назначение.',
    ]),
    mistakes: dedupeStr([
      'Добавлять вес/сеты в делод или тейпер.',
      'Игнорировать RIR и болевой сигнал в тяжёлую неделю.',
      'Менять состав упражнений без причины посреди недели.',
    ]),
    cues: [
      'Сверяйте фактический RIR и объём с планом недели.',
      'Записывайте боль/сон/энергию в чек-ин.',
      'При красной готовности или скачке ACWR — разгрузка (практика).',
    ],
    glossaryRefs: gl,
    inputRefs: mergeRefs(
      ['goal', 'level', 'weeks'],
      collectRefs(src, [
        'readinessStatus',
        'checkins',
        'painMonitor',
        'previousPlan',
        'diary',
        'competitionDateIso',
        'peaks',
        'adaptiveTaper',
        'acwrRatio',
        'acwrDangerMuscles',
        'readinessAutoApply',
        'returnToLoad',
        'testWeekEvery',
        'contestSim',
        'legsAnchor',
      ]),
    ),
    ruleId: `week-${safeKey(phase)}`,
    ...(wk.deload || phase === 'deload' ? { appliedRuleIds: ['deload-week'] } : {}),
    evidence: 'practice',
    sources: methodSources([
      ...phasePrincipleIds(phase),
      ...(tableSessions > 0 ? ['specificity-technique'] : []),
      ...(wk.deload || wk.taper ? ['deload'] : []),
    ]),
    confidence: 'medium',
    visibility: 'all',
    generatedBy: 'engine',
    version,
  };
}

/* ── Сессия ─────────────────────────────────────────────────────────────────── */

function buildSessionExplanation(
  plan: ArmPlan,
  wk: ArmWeek,
  weekNo: number,
  sess: ArmSession,
  sIdx: number,
  src: InputLike,
  version: string,
): ArmExplanation {
  const weeks = weeksOf(plan);
  const phase = asStr(wk.phase) || 'accumulation';
  const tag = asStr(sess.sessionTag) || 'session';
  const tagLabel = sessionTagLabel(tag);
  const day = asNum(sess.day) ?? sIdx + 1;
  const character = asStr(sess.character) || '—';
  const characterRu = CHARACTER_RU[character] || character;
  const exercises = Array.isArray(sess.exercises) ? sess.exercises.filter((e) => e && typeof e === 'object') : [];
  const stats = statsForExercises(exercises);
  const loadSummary = loadSummaryFor(exercises, src);
  const totalSets = stats.totalSets;

  const focusMuscles = dedupeStr([
    ...(Array.isArray(TAG_MUSCLES_ARM[tag]) ? TAG_MUSCLES_ARM[tag] : []),
    ...exercises.map((ex) => asStr(ex.muscle)),
  ]).map((m) => muscleLabel(m));
  const focusText = focusMuscles.length ? focusMuscles.join(', ') : 'мышцы не указаны';

  const goalText =
    SESSION_TAG_GOAL[tag] || `работа по тегу «${tag}»: ${focusText}${character ? ` (${characterRu})` : ''}`;

  const ordered = exercises.map(
    (ex, i) =>
      `${i + 1}) ${asStr(ex.name) || asStr(ex.exerciseId) || 'упражнение'} — ${ROLE_RU[asStr(ex.role)] || 'упражнение'}`,
  );
  const orderSentence = ordered.length
    ? `Порядок в плане: ${ordered.join(' → ')}. Принцип: основные движения раньше аксессуаров, конфликтующие паттерны разведены, при нехватке времени режутся хвостовые аксессуары.`
    : 'В сессии нет упражнений.';

  const duration = asNum(sess.durationMin);
  const maxMinutes = asNum(src.maxSessionMinutes);
  let timeText: string;
  if (duration != null && duration > 0) {
    timeText = `~${trimNum(duration)} мин`;
    if (maxMinutes != null && maxMinutes > 0 && duration > maxMinutes) {
      timeText += ` (больше лимита ${trimNum(maxMinutes)} мин — сократите аксессуары)`;
    } else if (maxMinutes != null && maxMinutes > 0) {
      timeText += ` (лимит ${trimNum(maxMinutes)} мин)`;
    }
  } else if (maxMinutes != null && maxMinutes > 0) {
    timeText = `длительность не указана (лимит ${trimNum(maxMinutes)} мин)`;
  } else {
    timeText = 'длительность не указана';
  }

  const totalWeeks = weeks.length;
  const kind = tableKindForWeek(wk, weekNo, totalWeeks);
  const kindParams = tableWeekParams(kind);
  const tableText = sess.tableTime
    ? `сессия за столом; режим недели ${TABLE_KIND_RU[kind] || kind} (${kindParams.intensityPct}, холд ${kindParams.holdSeconds})`
    : `без стола (в неделе режим стола ${TABLE_KIND_RU[kind] || kind})`;

  const tb = ((plan as any).tendonBudget && (plan as any).tendonBudget[weekNo]) || null;
  const tendonText =
    tb && typeof tb === 'object'
      ? `сухожильный бюджет недели: кондиционирование ${trimNum(asNum(tb.conditioningSets) ?? 0)}/${trimNum(asNum(tb.limit) ?? 0)}, спорт ${trimNum(asNum(tb.sportSets) ?? 0)}${tb.overConditioning ? ' (превышение)' : ''}`
      : 'сухожильный бюджет недели не рассчитан (эвристика лимита по уровню)';

  const refId = `w${weekNo}-d${day}-${safeKey(tag)}-s${sIdx}`;
  const ruleId = `session-${safeKey(tag)}`;
  const summary = `День ${day}: ${tagLabel} (${characterRu}), ${exercises.length} ${plural(exercises.length, 'упражнение', 'упражнения', 'упражнений')}, ${setsWord(totalSets)}, ${timeText}${sess.tableTime ? ', стол' : ''}.`;

  const whyHere = dedupeStr([
    `Цель дня: ${goalText}.`,
    `Фокус-мышцы: ${focusText}.`,
    `Вклад в неделю ${weekNo} (${phaseRu(phase)}): ${setsWord(totalSets)} из ${setsWord(statsForExercises(exercisesOf(wk)).totalSets)} недельных.`,
    sess.tableTime
      ? `Стол: ${TABLE_KIND_RU[kind] || kind} (${kindParams.intensityPct}, холд ${kindParams.holdSeconds}).`
      : 'День без стола: хват/поддержка/техника вне соревновательного стола.',
    `Бюджет времени: ${timeText}.`,
    `Сухожилия: ${tendonText}.`,
    ...(asStr(sess.note) ? [`Заметка сессии: ${asStr(sess.note)}`] : []),
  ]);

  const body = [
    `Цель дня: ${goalText}. Фокус: ${focusText}. Характер: ${characterRu}; неделя ${weekNo} (${phaseRu(phase)}).`,
    orderSentence,
    `Бюджет времени/сетов: ${timeText}; ${setsWord(totalSets)}. При нехватке времени сокращайте аксессуары с конца, основные не убирайте.`,
    `Стол и сухожилия: ${tableText}; ${tendonText}.`,
    `Нагрузка: ${loadSummary}. RIR: ${stats.minRir != null ? fmtRange(stats.minRir, stats.maxRir) : 'не задан'}.`,
    'Если болит или не готов: снизить RIR/сеты, заменить упражнение на безболезненный вариант или перенести тяжёлую сессию; при острой боли — врач (правила практики).',
  ].join('\n');

  const firstWhyEx = exercises.find((ex) => asStr(ex.exerciseId) && armExerciseWhy(asStr(ex.exerciseId)));
  const firstWhy = firstWhyEx ? armExerciseWhy(asStr(firstWhyEx.exerciseId)) : null;
  const firstWhyCues = firstWhy && Array.isArray(firstWhy.cues) ? firstWhy.cues.slice(0, 2) : [];
  const cues = dedupeStr([
    ...firstWhyCues,
    'Начать с разминки 10–15 минут и подготовить кисть/локоть.',
    'Держать RIR по плану и остановиться при боли.',
  ]).slice(0, 5);
  const mistakes = dedupeStr([
    ...(firstWhy && asStr(firstWhy.mistakes)
      ? [`Типовая ошибка «${asStr(firstWhyEx?.name)}»: ${asStr(firstWhy.mistakes)}.`]
      : []),
    'Делать аксессуары до основных и нарушать порядок сессии.',
    'Игнорировать целевой RIR и добивать отказ.',
  ]).slice(0, 4);

  const hasSide = exercises.some(
    (ex) => asStr(ex.muscle) === 'side_pressure' || /side/i.test(asStr(ex.substitutionGroup)),
  );
  const hasHook =
    asStr(plan.technique) === 'hook' ||
    exercises.some((ex) => ['wrist_flexors', 'pronators', 'biceps_long'].includes(asStr(ex.muscle)));
  const hasStatic = stats.staticCount > 0;
  const risks = dedupeStr([
    ...(sess.tableTime
      ? [
          'Стол: следить за осью кисть–локоть–плечо и не дожимать через боль (наблюдательные данные о травмах плеча/локтя).',
        ]
      : []),
    ...(hasSide
      ? ['Боковое давление: не максимизировать в опасной позиции (риск плеча/плечевой кости) — гейт humerus.']
      : []),
    ...(hasHook ? ['Hook-зона (сгибатели/пронаторы): следить за медиальным локтем и лимитом hook-cap.'] : []),
    ...(hasStatic ? ['Изометрия: не задерживать дыхание и следить за временем холда.'] : []),
    ...(wk.deload || phase === 'deload'
      ? ['Делод: не превращать сессию в дополнительный объём и не делать отказные подходы.']
      : []),
    ...(wk.taper || phase === 'peaking'
      ? ['Тейпер/пик: не добавлять новые упражнения и PR — риск перегруза перед стартом.']
      : []),
    ...(tb && tb.overConditioning
      ? ['Сухожильный бюджет недели превышен по кондиционированию — снизить кондиционирующие сеты.']
      : []),
    'Острая боль — остановить упражнение и обратиться к врачу; план не медицинское назначение.',
  ]).slice(0, 6);

  const principles = [
    'specificity-technique',
    'monitoring-progression',
    ...(hasHook ? ['hook-elbow'] : []),
    ...(hasSide ? ['specificity-technique'] : []),
    ...(wk.deload || wk.taper ? ['deload'] : []),
    ...(stats.minRir != null && stats.minRir <= 1 ? ['rir-proximity'] : []),
  ];

  const applied: string[] = [];
  if (sess.tableTime) applied.push('table-session');
  if (wk.deload || phase === 'deload') applied.push('deload-week');
  if (tb && tb.overConditioning) applied.push('tendon-budget-over');

  return {
    id: `session:${refId}:${ruleId}`,
    scope: 'session',
    refId,
    title: `День ${day} · ${tagLabel} — ${characterRu}`,
    summary,
    body,
    bullets: dedupeStr([
      `Цель дня: ${goalText}.`,
      `Фокус-мышцы: ${focusText}.`,
      ...(ordered.length ? [`Состав: ${ordered.join(' → ')}.`] : []),
      `Бюджет: ${timeText}; ${setsWord(totalSets)}.`,
      `Стол: ${tableText}.`,
      `Сухожилия: ${tendonText}.`,
      `RIR: ${stats.minRir != null ? fmtRange(stats.minRir, stats.maxRir) : 'не задан'}; отдых: ${stats.minRest != null ? `${fmtRange(stats.minRest, stats.maxRest)} с` : 'не задан'}.`,
      ...(asStr(sess.note) ? [`Заметка: ${asStr(sess.note)}`] : []),
    ]),
    whyHere,
    how: howFromStats(stats, `вес: ${loadSummary}`),
    progression:
      wk.deload || phase === 'deload'
        ? 'Делод-сессия: объём снижен, вес не растёт, без отказных подходов.'
        : wk.taper || phase === 'peaking'
          ? 'Пик/тейпер: держим свежесть и специфику, не добавляем новые упражнения/PR.'
          : `Характер «${characterRu}»: ${baseProgressionText(plan, src)}`,
    substitutions: [
      {
        when: 'Не хватает времени',
        to: ['сократить аксессуары в конце сессии', 'оставить основные упражнения и работу за столом'],
        note: 'цель сессии важнее полного списка',
      },
      {
        when: 'Боль или плохая готовность',
        to: ['снизить вес и добавить 1–2 RIR', 'перенести тяжёлую сессию на 24–48 ч', 'при острой боли — врач'],
        note: 'правило практики, не диагноз',
      },
    ],
    risks,
    mistakes,
    cues,
    glossaryRefs: validGlossaryRefs([
      'microcycle',
      'rir',
      'tendon-limit',
      'table-time',
      'doms',
      ...(hasHook ? ['hook-cap'] : []),
      ...(hasStatic ? ['tut'] : []),
      ...(sess.tableTime ? ['ready-go'] : []),
      ...(hasSide ? ['biomechanics'] : []),
    ]),
    inputRefs: mergeRefs(
      ['level', 'goal', 'technique', 'weeks'],
      collectRefs(src, [
        'daysPerWeek',
        'maxSessionMinutes',
        'equipment',
        'gymProfileId',
        'tableSession',
        'tableTimeRatio',
        'injuries',
        'painMonitor',
        'readinessStatus',
        'sparring',
        'contestSim',
        'legsAnchor',
        'tendonFuel',
        'foulIds',
        'bouts',
        'strapExpected',
      ]),
    ),
    ruleId,
    ...(applied.length ? { appliedRuleIds: applied } : {}),
    evidence: 'practice',
    sources: methodSources(principles, [
      {
        label: 'методика сессий ARM (arm-builder / TAG_MUSCLES_ARM)',
        note: 'состав и порядок сессии — практика проекта',
      },
    ]),
    confidence: 'medium',
    visibility: 'all',
    generatedBy: 'engine',
    version,
  };
}

/* ── Упражнение ─────────────────────────────────────────────────────────────── */

function exerciseRefKey(ex: ArmExercise, eIdx: number): string {
  const id = asStr(ex.exerciseId);
  if (id) return safeKey(id);
  const name = asStr(ex.name);
  const k = name ? safeKey(name) : '';
  return k || `ex-${eIdx}`;
}

function exerciseRefId(weekNo: number, day: number, eIdx: number, ex: ArmExercise): string {
  return `${exerciseRefKey(ex, eIdx)}-w${weekNo}-d${day}-e${eIdx}`;
}

function buildExerciseExplanation(
  plan: ArmPlan,
  wk: ArmWeek,
  weekNo: number,
  sess: ArmSession,
  ex: ArmExercise,
  eIdx: number,
  src: InputLike,
  version: string,
): ArmExplanation {
  const exId = asStr(ex.exerciseId);
  const why = exId ? armExerciseWhy(exId) : null;
  const quality = exId ? armExerciseQuality(exId) : null;
  const day = asNum(sess.day) ?? 1;
  const refId = exerciseRefId(weekNo, day, eIdx, ex);
  const ruleId = 'exercise-rationale';
  const name = asStr(ex.name) || (why ? asStr(why.what) : '') || exId || 'Упражнение';
  const roleRu = exerciseRoleRu(ex);
  const muscleRu = muscleLabel(ex.muscle);
  const phase = asStr(wk.phase) || 'accumulation';
  const tagLabel = sessionTagLabel(sess.sessionTag);
  const characterRu = CHARACTER_RU[asStr(ex.character)] || asStr(ex.character) || '—';
  const qualityLine = quality
    ? armExerciseQualityLine(quality)
    : 'эвристика качества недоступна (нет записи каталога — оценка по мышце и роли)';

  const workSets = Array.isArray(ex.workSets) ? ex.workSets : [];
  const setsN = asNum(ex.sets) ?? workSets.length;
  const rirVal = asNum(ex.rir);
  const isHoldOnly =
    !!ex.isStatic ||
    (workSets.length > 0 &&
      workSets.every((ws) => ws && (asNum(ws.reps) === 1 || asNum(ws.reps) == null) && asNum(ws.holdSeconds) != null));

  const repNums = workSets
    .map((ws) => (ws && typeof ws.reps === 'number' && Number.isFinite(ws.reps) ? ws.reps : null))
    .filter((n): n is number => n != null && n > 0);
  let repsLabel: string;
  if (isHoldOnly) {
    const holds = workSets.map((ws) => asNum(ws?.holdSeconds)).filter((n): n is number => n != null && n > 0);
    const exHold = asNum(ex.holdSeconds);
    const minH = holds.length ? Math.min(...holds) : exHold;
    const maxH = holds.length ? Math.max(...holds) : exHold;
    repsLabel = minH != null && maxH != null ? `холд ${fmtRange(minH, maxH)} с` : 'изометрия/холд по времени';
  } else {
    const rng = Array.isArray(ex.repsRange) ? ex.repsRange : null;
    const lo = rng && rng.length >= 2 ? asNum(rng[0]) : null;
    const hi = rng && rng.length >= 2 ? asNum(rng[1]) : null;
    const minR = repNums.length ? Math.min(...repNums) : lo;
    const maxR = repNums.length ? Math.max(...repNums) : hi;
    repsLabel =
      minR != null && maxR != null
        ? `${fmtRange(minR, maxR)} ${plural(maxR, 'повтор', 'повтора', 'повторов')}`
        : 'повторы не заданы';
  }

  const rirList = dedupeStr([
    rirVal != null ? String(rirVal) : '',
    ...workSets.map((ws) => (ws && asNum(ws.rir) != null ? String(asNum(ws.rir)) : '')),
  ]);
  const rirText = rirList.length
    ? `RIR ${rirList.length === 1 ? rirList[0] : `${Math.min(...rirList.map(Number))}–${Math.max(...rirList.map(Number))}`}`
    : 'RIR не задан (подбирайте по самочувствию)';

  const restVals = dedupeStr([
    ...(asNum(ex.restSeconds) != null && (asNum(ex.restSeconds) ?? 0) > 0 ? [String(asNum(ex.restSeconds))] : []),
    ...workSets.map((ws) => (ws && (asNum(ws.restSeconds) ?? 0) > 0 ? String(asNum(ws.restSeconds)) : '')),
  ]).map(Number);
  const restText = restVals.length
    ? `${restVals.length === 1 ? restVals[0] : `${Math.min(...restVals)}–${Math.max(...restVals)}`} с`
    : 'по самочувствию';

  const tempoVals = dedupeStr([asStr(ex.tempoSpec), ...workSets.map((ws) => asStr(ws?.tempo))]);
  const tempoText = tempoVals.length ? tempoVals.join(', ') : why ? asStr(why.tempo) || 'без акцента' : 'без акцента';

  const holdVals = dedupeStr([
    ...(asNum(ex.holdSeconds) != null && (asNum(ex.holdSeconds) ?? 0) > 0 ? [String(asNum(ex.holdSeconds))] : []),
    ...workSets.map((ws) => (ws && (asNum(ws.holdSeconds) ?? 0) > 0 ? String(asNum(ws.holdSeconds)) : '')),
  ]).map(Number);
  const holdText = holdVals.length
    ? `${holdVals.length === 1 ? holdVals[0] : `${Math.min(...holdVals)}–${Math.max(...holdVals)}`} с`
    : isHoldOnly
      ? 'изометрия (время по подходу)'
      : 'без холдов';

  const loadInfo = exerciseLoadInfo(ex, exId, src);
  const warmups = Array.isArray(ex.warmupSets) ? ex.warmupSets.length : 0;
  const dosageLine = `${setsN} × ${repsLabel}, ${rirText}, отдых ${restText}`;

  const what = why ? asStr(why.what) : `работа на ${muscleRu}`;
  const whyWhy = why
    ? asStr(why.why)
    : `включено в сессию «${tagLabel}» (${characterRu}) под цель плана «${goalLabel(plan.goal || src.goal)}»`;
  const whySource = why ? asStr(why.source) || 'каталог ARM / практика' : 'каталог ARM / практика';
  const provenance = provenanceNote(ex.provenanceSource);
  const angle = angleText(ex);
  const weakPoints = Array.isArray(src.weakPoints) ? src.weakPoints.map((x: any) => asStr(x)).filter(Boolean) : [];
  const weakMatch = weakPoints.find(
    (wp: string) =>
      wp.toLowerCase() === asStr(ex.muscle).toLowerCase() || wp.toLowerCase().includes(asStr(ex.muscle).toLowerCase()),
  );

  const summary = `Роль: ${roleRu} — ${muscleRu}. ${whyWhy} ` + `${setsN}×${repsLabel}, ${rirText}, ${loadInfo.short}.`;

  const progressionParts = progressionTextForExercise(ex, why?.progression, plan, wk);
  const alternatives = catalogAlternatives(ex, exId);
  const equip = asStr(ex.equipment) || 'снаряд';
  const substitutions: ArmExplanationSubstitution[] = [
    alternatives.length
      ? {
          when: `Нет оборудования (${equip}) или упражнение недоступно`,
          to: alternatives,
          note: 'варианты из каталога ARM (canReplace / та же семья или мышца)',
        }
      : {
          when: `Нет оборудования (${equip}) или упражнение недоступно`,
          to: [
            'вариант той же мышцы из каталога ARM под доступный инвентарь',
            'снизить рабочий вес и работать по RIR без отказа',
          ],
          note: 'подбор по доступному инвентарю',
        },
    {
      when: 'Боль, красный флаг или травма',
      to: [
        'остановить упражнение',
        'снизить диапазон/вес или заменить на безболезненную изометрию',
        'при острой боли — обратиться к врачу',
      ],
      note: 'правило практики, не диагноз',
    },
  ];

  const hasHookMuscle = ['wrist_flexors', 'pronators', 'biceps_long'].includes(asStr(ex.muscle));
  const hasSideMuscle = asStr(ex.muscle) === 'side_pressure';
  const risks: string[] = [];
  if (quality) {
    if (quality.jointStress === 'high')
      risks.push('Высокая нагрузка на суставы по эвристике каталога — следите за болью и техникой.');
    else if (quality.jointStress === 'medium')
      risks.push('Средняя нагрузка на суставы по эвристике каталога — контроль техники и боли.');
    if (quality.technicalDemand === 'high')
      risks.push('Технически требовательное упражнение — не гнать вес в ущерб технике.');
  }
  if (hasHookMuscle || (asStr(plan.technique) === 'hook' && !!ex.isTable)) {
    risks.push('Hook-зона (сгибатели/пронаторы): следить за медиальным локтем и лимитом hook-cap.');
  }
  if (hasSideMuscle || /side/i.test(asStr(ex.substitutionGroup))) {
    risks.push('Боковое давление: не максимизировать в опасной позиции (риск плеча/плечевой кости) — гейт humerus.');
  }
  if (ex.isStatic) risks.push('Изометрия: не задерживать дыхание, следить за временем холда и болью.');
  if (wk.deload || phase === 'deload') risks.push('Делод-неделя: не добавлять отказные подходы и лишний вес.');
  if (wk.taper || phase === 'peaking') risks.push('Пик/тейпер: не делать PR и не добавлять новые упражнения.');
  risks.push('Острая боль — остановиться и обратиться к врачу; план не медицинское назначение.');

  const mistakeList = dedupeStr([
    ...(why ? splitMistakes(why.mistakes) : []),
    ...(quality && quality.technicalDemand === 'high' ? ['Торопиться с весом в технически сложном упражнении'] : []),
    'Нарушать дыхание/темп и добивать отказ вопреки RIR',
  ])
    .map((m) => m.replace(/[.;]+$/g, '').trim())
    .filter((m) => m.length > 0)
    .slice(0, 4);

  const cueList = dedupeStr([
    ...(why && Array.isArray(why.cues) ? why.cues : []),
    'Контроль амплитуды без рывка',
    'Держать технику под контролем',
  ]).slice(0, 5);

  const riskPrinciples = [
    ...(hasHookMuscle ? ['hook-elbow'] : []),
    ...(hasSideMuscle ? ['specificity-technique'] : []),
  ];
  const sources = dedupeSources([
    ...parseSourceRefs(whySource, 'каталог ARM / практика'),
    ...(quality
      ? [{ label: 'эвристика качества ARM (SFR/tier)', note: quality.source || 'эвристика, не медицинская норма' }]
      : []),
    ...principleSourceRefs(riskPrinciples),
  ]);
  const evidence: ArmEvidenceLevel = why ? exerciseEvidenceFromSource(whySource) : 'heuristic';

  const body = [
    `Почему здесь: ${whyWhy} Роль — ${roleRu}; сессия «${tagLabel}» (${characterRu}); неделя ${weekNo} (${phaseRu(phase)}); цель плана «${goalLabel(plan.goal || src.goal)}», техника «${techniqueLabel(plan.technique || src.technique)}».`,
    `Выбор: ${what}. ${qualityLine}. Оборудование: ${asStr(ex.equipment) || 'не указано'}.${provenance ? ` ${provenance}.` : ''}`,
    `Дозировка: ${dosageLine}; темп ${tempoText}; холд: ${holdText}${warmups ? `; разминочных подходов: ${warmups}` : ''}.`,
    `Нагрузка: ${loadInfo.text}.`,
    `Прогрессия: ${progressionParts}`,
    `Техника: ${cueList.join('; ')}.${angle ? ` ${angle}` : ''}`,
    `Ошибки: ${mistakeList.join('; ')}.`,
  ].join('\n');

  const whyHere = dedupeStr([
    `Роль: ${roleRu}; сессия «${tagLabel}» (${characterRu}), неделя ${weekNo} (${phaseRu(phase)}).`,
    `Закрывает ${muscleRu}: ${whyWhy}`,
    weakMatch ? `Слабая точка «${weakMatch}» — упражнение усиливает это направление.` : '',
    `Стиль «${techniqueLabel(plan.technique || src.technique)}»: упражнение соответствует характеру дня (${characterRu}) и цели плана.`,
    provenance,
    angle,
    `Дозировка: ${dosageLine}; ${loadInfo.short}.`,
  ]);

  const bullets = dedupeStr([
    `Роль: ${roleRu}; мышца: ${muscleRu}; характер дня: ${characterRu}.`,
    `Что развивает: ${what}`,
    `Зачем: ${whyWhy}`,
    `Эвристика качества: ${qualityLine}`,
    `Дозировка: ${dosageLine}.`,
    `Нагрузка: ${loadInfo.text}.`,
    `Прогрессия: ${progressionParts}`,
    provenance ? `Источник в плане: ${provenance}.` : '',
    angle,
    ...(typeof why?.stretch === 'string' && why.stretch ? [`Растянутая фаза: ${why.stretch}.`] : []),
    ...(typeof why?.peak === 'string' && why.peak ? [`Пиковое сокращение: ${why.peak}.`] : []),
  ]);

  const inputRefs = mergeRefs(
    ['level', 'goal', 'technique', 'workMax'],
    collectRefs(src, [
      'weakPoints',
      'focusGroup',
      'equipment',
      'gymProfileId',
      'injuries',
      'painMonitor',
      'workMaxByExercise',
      'calibration',
      'calibrationPending',
      'favoriteExercises',
      'previousPlan',
      'returnToLoad',
      'readinessStatus',
      'excludedExercises',
    ]),
  );

  const generatedBy: ArmExplanationGeneratedBy = why ? 'handbook' : 'engine';
  const confidence: ArmExplanationConfidence = why ? (quality ? 'medium' : 'low') : 'low';

  return {
    id: `exercise:${refId}:${ruleId}`,
    scope: 'exercise',
    refId,
    title: `${name} — ${roleRu} на ${muscleRu}`,
    summary,
    body,
    bullets,
    whyHere,
    how: {
      load: loadInfo.text,
      sets: `${setsN} ${plural(setsN, 'подход', 'подхода', 'подходов')}${warmups ? ` + ${warmups} разминочных` : ''}${ex.isStatic ? ' (изометрия)' : ''}`,
      reps: repsLabel,
      rir: rirText,
      rest: restText,
      tempo: tempoText,
      hold: holdText,
    },
    progression: progressionParts,
    substitutions,
    risks: dedupeStr(risks),
    mistakes: mistakeList,
    cues: cueList,
    glossaryRefs: validGlossaryRefs([
      'rir',
      'rpe',
      'workmax',
      'sfr',
      'progression',
      'doms',
      'calibration',
      'disclaimer',
      ...(loadInfo.estimate ? ['calibration'] : []),
      ...(isHoldOnly || tempoVals.length ? ['tut'] : []),
      ...(ex.isTable ? ['table-time'] : []),
      ...(hasHookMuscle ? ['hook-cap'] : []),
      ...(hasSideMuscle ? ['biomechanics'] : []),
    ]),
    inputRefs,
    ruleId,
    ...(wk.deload || phase === 'deload' ? { appliedRuleIds: ['deload-week'] } : {}),
    evidence,
    sources,
    confidence,
    visibility: 'all',
    generatedBy,
    version,
  };
}

/* ── Публичный API: сборка и привязка ───────────────────────────────────────── */

/**
 * Детерминированный массив объяснений плана:
 * plan (5 шт.) → mesocycle (по блокам) → для каждой недели: week → сессии → упражнения.
 * Опции: `includeExercises: false` отключает упражнения; `version` задаёт версию.
 */
export function buildArmExplanations(
  plan: ArmPlan,
  input?: Partial<ArmBuilderInput> | Record<string, unknown> | null,
  opts?: ArmExplanationOptions,
): ArmExplanation[] {
  if (!plan || typeof plan !== 'object') return [];
  const src = resolveInput(plan, input);
  const version = asStr(opts?.version) || ARM_EXPLANATION_VERSION;
  const out: ArmExplanation[] = [];

  out.push(...buildPlanScope(plan, src, version));
  out.push(...buildMesocycleScope(plan, src, version));

  const weeks = weeksOf(plan);
  weeks.forEach((wk, wi) => {
    const weekNo = weekNumberOf(wk, wi);
    out.push(buildWeekExplanation(plan, wk, wi, src, version));
    const sessions = sessionsOf(wk);
    sessions.forEach((sess, si) => {
      out.push(buildSessionExplanation(plan, wk, weekNo, sess, si, src, version));
      if (opts?.includeExercises === false) return;
      const exercises = Array.isArray(sess.exercises) ? sess.exercises : [];
      exercises.forEach((ex, ei) => {
        if (!ex || typeof ex !== 'object') return;
        out.push(buildExerciseExplanation(plan, wk, weekNo, sess, ex, ei, src, version));
      });
    });
  });

  return out;
}

function rationaleFromExplanation(exp: ArmExplanation): string {
  const prog = asStr(exp.progression);
  const srcLabel = exp.sources && exp.sources[0] ? asStr(exp.sources[0].label) : '';
  const tail = `${prog ? ` Прогрессия: ${prog}` : ''}${srcLabel ? ` Источник: ${srcLabel}.` : ''}`;
  return `${asStr(exp.summary)}${tail}`.trim();
}

/**
 * Возвращает клон плана с `explanations`, `rationaleRefs`/`rationale` у каждого упражнения
 * и `explanationRefs` у недель/сессий. Существующие rationale/refs сохраняются
 * (rationale заполняется только если пуст; refs дополняются).
 */
export function attachArmExplanations(
  plan: ArmPlan,
  input?: Partial<ArmBuilderInput> | Record<string, unknown> | null,
  opts?: ArmExplanationOptions,
): ArmPlan {
  if (!plan || typeof plan !== 'object') return plan;
  // attach всегда строит объяснения упражнений, чтобы заполнить rationaleRefs/rationale у каждого ArmExercise.
  const explanations = buildArmExplanations(plan, input, { ...(opts || {}), includeExercises: true });

  const weekExpIds = new Map<string, string[]>();
  const sessionExpIds = new Map<string, string[]>();
  const exerciseExp = new Map<string, ArmExplanation>();
  for (const exp of explanations) {
    const ref = exp.refId;
    if (!ref) continue;
    if (exp.scope === 'week') {
      const arr = weekExpIds.get(ref) || [];
      arr.push(exp.id);
      weekExpIds.set(ref, arr);
    } else if (exp.scope === 'session') {
      const arr = sessionExpIds.get(ref) || [];
      arr.push(exp.id);
      sessionExpIds.set(ref, arr);
    } else if (exp.scope === 'exercise') {
      if (!exerciseExp.has(ref)) exerciseExp.set(ref, exp);
    }
  }

  const weeks = weeksOf(plan).map((wk, wi) => {
    const weekNo = weekNumberOf(wk, wi);
    const sessions = sessionsOf(wk).map((sess, si) => {
      const day = asNum(sess.day) ?? si + 1;
      const tagKey = safeKey(sess.sessionTag || 'session');
      const sRef = `w${weekNo}-d${day}-${tagKey}-s${si}`;
      const exercises = (Array.isArray(sess.exercises) ? sess.exercises : []).map((ex, ei) => {
        if (!ex || typeof ex !== 'object') return ex;
        const exRef = exerciseRefId(weekNo, day, ei, ex);
        const exp = exerciseExp.get(exRef);
        if (!exp) return ex;
        const prevRefs = Array.isArray(ex.rationaleRefs)
          ? ex.rationaleRefs.filter((r) => typeof r === 'string' && r.length > 0)
          : [];
        const rationaleRefs = prevRefs.includes(exp.id) ? prevRefs.slice() : [...prevRefs, exp.id];
        const existing = typeof ex.rationale === 'string' ? ex.rationale.trim() : '';
        const rationale = existing.length > 0 ? ex.rationale : rationaleFromExplanation(exp);
        return { ...ex, rationaleRefs, rationale };
      });
      const outSession: ArmSession & { explanationRefs?: string[] } = { ...sess, exercises };
      const refs = sessionExpIds.get(sRef);
      if (refs && refs.length) outSession.explanationRefs = refs.slice();
      return outSession;
    });
    const outWeek: ArmWeek & { explanationRefs?: string[] } = { ...wk, sessions };
    const refs = weekExpIds.get(String(weekNo));
    if (refs && refs.length) outWeek.explanationRefs = refs.slice();
    return outWeek;
  });

  return {
    ...plan,
    weeks,
    explanations: explanations as any,
  };
}

/* ── Поля ввода: подсказки (scope: 'field') ─────────────────────────────────── */

interface FieldSpec {
  title: string;
  summary: string;
  body: string;
  bullets?: string[];
  whyHere?: string[];
  progression?: string;
  risks?: string[];
  mistakes?: string[];
  cues?: string[];
  glossaryRefs: string[];
  inputRefs: string[];
  evidence?: ArmEvidenceLevel;
  confidence?: ArmExplanationConfidence;
  visibility?: ArmExplanationVisibility;
}

const FIELD_SPECS: Record<string, FieldSpec> = {
  volumeGoal: {
    title: 'Цель объёма (MEV / MAV / MRV)',
    summary:
      'Выбирает, к какой границе объёма стремится план: минимум эффективного, середина или потолок восстановления.',
    body:
      'volumeGoal задаёт целевой объём недельных подходов: MEV — минимальный эффективный, MAV — середина/адаптивный оптимум, MRV — максимальный восстановимый. ' +
      'Числа MEV/MAV/MRV в движке — практика/эвристика проекта, не медицинская норма; при плохом восстановлении или боли выбирайте ниже.',
    bullets: [
      'MEV — нижняя граница, MAV — середина, MRV — верхний потолок.',
      'Объёмы — ориентиры/эвристика, не РКИ-норма по армрестлингу.',
    ],
    whyHere: ['Поле входит в inputRefs объяснений плана по объёму и недель.'],
    risks: ['MRV без восстановления повышает риск перегруза.', 'При боли/красной готовности объём снижают (практика).'],
    glossaryRefs: ['mev', 'mav', 'mrv', 'volume-sets'],
    inputRefs: ['volumeGoal', 'level', 'goal'],
    evidence: 'heuristic',
    confidence: 'low',
    visibility: 'standard_pro',
  },
  level: {
    title: 'Уровень подготовки',
    summary: 'Определяет базовые MEV/MAV/MRV, лимиты сухожилий, сложность упражнений и длительность делода.',
    body:
      'Уровень (beginner/intermediate/advanced/enhanced) меняет стартовые лендмарки объёма, сухожильный лимит и допустимую сложность упражнений. ' +
      'Это классификация движка (практика/эвристика), а не медицинская оценка; при сомнениях выбирайте более консервативный уровень.',
    glossaryRefs: ['mev', 'mrv', 'tendon-limit', 'sfr'],
    inputRefs: ['level'],
    evidence: 'heuristic',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  goal: {
    title: 'Цель плана',
    summary: 'Задаёт распределение фаз (накопление/интенсификация/пик/делод) и акценты объёма.',
    body:
      'Цель (strength, peaking, hypertrophy, endurance, maintenance) определяет фазовую карту, долю объёма и близость к отказу. ' +
      'Например, peaking ведёт к фазе пика и тейперу, hypertrophy — к большему объёму; конкретные числа — практика проекта.',
    glossaryRefs: ['accumulation', 'intensification', 'peaking', 'deload', 'progression'],
    inputRefs: ['goal', 'weeks'],
    evidence: 'project_method',
    confidence: 'medium',
    visibility: 'all',
  },
  technique: {
    title: 'Техника / стиль (hook, toproll, press, balanced)',
    summary: 'Влияет на подбор упражнений, углов и приоритет мышц под соревновательный вектор.',
    body:
      'Техника задаёт соревновательный вектор: hook (супинация + cup, медиальный локоть), toproll (пронация/risers), press (боковое давление/корпус) или balanced. ' +
      'Движок использует стиль как фильтр/приоритет упражнений и углов; при hook растёт внимание к локтю (hook-cap), при press — к плечу/оси.',
    glossaryRefs: ['hook-cap', 'biomechanics', 'table-time', 'er-ir'],
    inputRefs: ['technique'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'all',
  },
  gripFocus: {
    title: 'Фокус хвата',
    summary: 'Приоритет хвата: поддержка, щипок, дробление или хаб.',
    body:
      'gripFocus выбирает приоритетную семью хвата (support/pinch/crush/hub) для упражнений и объёма. Это практическая настройка движка; ' +
      'конкретные снаряды и лестница имплементов — в соответствующих терминах глоссария.',
    glossaryRefs: ['pinch', 'hub', 'coc', 'implement-ladder'],
    inputRefs: ['gripFocus', 'gripImplement'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  gripImplement: {
    title: 'Снаряд хвата',
    summary: 'Конкретный имплемент (RT, Axle, Saxon, Hub, CoC и др.) для приоритета в пулах хвата.',
    body:
      'gripImplement задаёт снаряд, вокруг которого строится приоритет в упражнениях хвата (RT, Axle, Saxon, Hub, Pinch Block, CoC и др.). ' +
      'В плане это отражается в rationale и подборе вариантов; веса и нормативы — ориентиры платформы, не универсальные WR.',
    glossaryRefs: ['rt', 'axle', 'saxon', 'hub', 'implement-ladder', 'platform'],
    inputRefs: ['gripImplement', 'gripFocus'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  workMax: {
    title: 'workMax — рабочие максимумы',
    summary: 'Опорные веса (кг) по мышцам/упражнениям для расчёта процентов нагрузки.',
    body:
      'workMax — рабочий максимум, от которого считаются проценты в подходах. Если он не задан, веса в плане становятся ориентирами (оценка/estimate) ' +
      'и помечаются в комментариях; после калибровки/ввода факта план пересобирают.',
    glossaryRefs: ['workmax', 'calibration', 'e1rm', 'progression'],
    inputRefs: ['workMax', 'workMaxByExercise', 'calibration', 'previousPlan'],
    risks: ['Без workMax веса — только ориентир, а не точный расчёт.'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'all',
  },
  workMaxByExercise: {
    title: 'workMax по упражнению',
    summary: 'Индивидуальный рабочий максимум для конкретного exerciseId (перекрывает workMax мышцы).',
    body:
      'workMaxByExercise задаёт максимум для конкретного упражнения по его id. Он приоритетнее мышцевого workMax и влияет на расчёт веса именно этого упражнения; ' +
      'если значение не задано, используется workMax мышцы или вес-ориентир.',
    glossaryRefs: ['workmax', 'calibration', 'e1rm'],
    inputRefs: ['workMaxByExercise', 'workMax'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  calibration: {
    title: 'Калибровка workMax',
    summary: 'Замеры (подходы/холды) для оценки рабочих максимумов.',
    body:
      'Калибровка — список замеров (упражнение, вес, повторы, RIR или холд), по которым движок оценивает workMax. ' +
      'Оценка приблизительна (e1RM-подходы), поэтому после ввода факта план пересобирают; неделя 1 может быть калибровочной.',
    glossaryRefs: ['calibration', 'test-week', 'workmax', 'e1rm'],
    inputRefs: ['calibration', 'calibrationPending'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'all',
  },
  calibrationPending: {
    title: 'Неделя 1 — калибровочная',
    summary: 'Включает тестовый блок в первую неделю: workMax ещё не задан, веса — ориентиры.',
    body:
      'calibrationPending делает неделю 1 калибровочной: в план вставляется тестовый блок, а веса до ввода факта остаются ориентирами. ' +
      'После выполнения тестов введите результат в калибровку и пересоберите план.',
    glossaryRefs: ['calibration', 'test-week', 'workmax'],
    inputRefs: ['calibrationPending', 'calibration'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'all',
  },
  loadRamp: {
    title: 'Разгон объёма (load ramp / volumeRamp)',
    summary: 'Как быстро объём выходит на цель: стандартно, с предзагрузкой или ровно.',
    body:
      'loadRamp/volumeRamp задаёт форму выхода на целевой объём: standard — постепенный разгон, preloaded — старт с предзагрузкой, flat — ровно. ' +
      'Правило практики: резкий скачок объёма повышает риск перегруза, поэтому разгон консервативнее.',
    glossaryRefs: ['volume-sets', 'acwr', 'accumulation'],
    inputRefs: ['loadRamp', 'volumeRamp', 'volumeGoal'],
    evidence: 'heuristic',
    confidence: 'low',
    visibility: 'standard_pro',
  },
  volumeRamp: {
    title: 'Разгон объёма (volumeRamp)',
    summary: 'Форма выхода на целевой объём по неделям (standard / preloaded / flat).',
    body:
      'volumeRamp управляет тем, как недельный объём выходит на цель: постепенно, с предзагрузкой или ровно. Это настройка практики; ' +
      'при боли/плохой готовности разгон стоит делать консервативнее.',
    glossaryRefs: ['volume-sets', 'acwr', 'accumulation'],
    inputRefs: ['volumeRamp', 'volumeGoal'],
    evidence: 'heuristic',
    confidence: 'low',
    visibility: 'standard_pro',
  },
  acwr: {
    title: 'ACWR — острое/хроническое отношение нагрузки',
    summary: 'Сигнал резкого скачка нагрузки; danger снижает объём первых недель.',
    body:
      'ACWR сравнивает последнюю нагрузку с хронической базой. В ARM-движке высокий ACWR (danger) снижает объём первых двух недель — это практика/эвристика, ' +
      'а не диагноз; пороги служат ориентиром для осторожности.',
    glossaryRefs: ['acwr', 'readiness', 'deload', 'doms'],
    inputRefs: ['acwrRatio', 'acwrDangerMuscles', 'diary'],
    risks: ['ACWR — эвристика, не прогноз травмы и не диагноз.'],
    evidence: 'heuristic',
    confidence: 'low',
    visibility: 'standard_pro',
  },
  acwrRatio: {
    title: 'ACWR (число)',
    summary: 'Явное значение отношения нагрузки для адаптивного тейпера/готовности.',
    body:
      'acwrRatio — явное значение ACWR из UI/хаба; оно не пересчитывается из дневника и используется как вход адаптивного тейпера. ' +
      'Высокое значение — повод снизить объём/удлинить разгрузку (практика).',
    glossaryRefs: ['acwr', 'readiness', 'taper-model'],
    inputRefs: ['acwrRatio', 'adaptiveTaper'],
    evidence: 'heuristic',
    confidence: 'low',
    visibility: 'standard_pro',
  },
  acwrDangerMuscles: {
    title: 'ACWR danger по мышцам',
    summary: 'Список мышц с опасным ACWR: объём снижается в первые недели.',
    body:
      'acwrDangerMuscles перечисляет канонические ARM-мышцы, по которым из хаба пришёл опасный ACWR. Движок снижает их объём в первые две недели (практика), ' +
      'а в rationale появляется честная строка.',
    glossaryRefs: ['acwr', 'volume-sets', 'readiness'],
    inputRefs: ['acwrDangerMuscles'],
    evidence: 'heuristic',
    confidence: 'low',
    visibility: 'standard_pro',
  },
  rir: {
    title: 'RIR — повторы в запасе',
    summary: 'Целевой запас до отказа: RIR 2 — два повтора в запасе.',
    body:
      'RIR задаёт, насколько близко к отказу выполняются рабочие подходы. В ARM-плане RIR — ориентир для подбора веса и авторегуляции; ' +
      'в опасных позициях (стол, боковое давление, hook) подходы с запасом — практика безопасности.',
    glossaryRefs: ['rir', 'rpe', 'workmax', 'hook-cap'],
    inputRefs: ['rir', 'hookCapSets', 'rpeParity'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'all',
  },
  rpeParity: {
    title: 'RIR по карте RPE',
    summary: 'Пересчёт RPE → RIR по шкале StrengthLog для недель блока.',
    body:
      'rpeParity включает соответствие RPE/RIR по карте StrengthLog (практика проекта). Это упрощает перенос тренировок, но не делает RIR точным измерением: ' +
      'субъективная оценка смещена.',
    glossaryRefs: ['rir', 'rpe'],
    inputRefs: ['rpeParity', 'rir'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  readinessStatus: {
    title: 'Готовность (green / yellow / red)',
    summary: 'Светофор восстановления: red делает первую неделю разгрузочной.',
    body:
      'readinessStatus — сводная оценка готовности. Red в движке включает разгрузочную первую неделю (практика авторегуляции); yellow применяется только по opt-in ' +
      'и честно помечается. Это правило практики, не медицинская оценка.',
    glossaryRefs: ['readiness', 'deload', 'hrv', 'doms'],
    inputRefs: ['readinessStatus', 'readinessAutoApply'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'all',
  },
  hrvMs: {
    title: 'HRV (мс)',
    summary: 'Вариабельность сердечного ритма как вход множителя восстановления.',
    body:
      'hrvMs — замер вариабельности сердечного ритма (мс), который вместе со сном и стрессом влияет на множитель восстановления. ' +
      'Один замер — не диагноз; смотрите на тренд и контекст.',
    glossaryRefs: ['hrv', 'readiness', 'deload'],
    inputRefs: ['hrvMs', 'hrvBaselineMs', 'hrvBaselineZ'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  sleepHours: {
    title: 'Сон (часы)',
    summary: 'Длительность сна как фактор восстановления и объёма.',
    body:
      'sleepHours влияет на множитель восстановления: недосып снижает переносимый объём. Правило практики — консервативно снижать нагрузку при плохом сне, ' +
      'а не «догонять» объём; конкретные пороги — эвристика движка.',
    glossaryRefs: ['readiness', 'volume-sets', 'deload'],
    inputRefs: ['sleepHours'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  stressLevel: {
    title: 'Уровень стресса',
    summary: 'Субъективный стресс как фактор восстановления.',
    body:
      'stressLevel учитывается в множителе восстановления вместе со сном и HRV. Это практический вход, а не медицинская шкала; ' +
      'при высоком стрессе объём/интенсивность разумно снизить.',
    glossaryRefs: ['readiness', 'deload', 'acwr'],
    inputRefs: ['stressLevel'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  injuries: {
    title: 'Травмы и ограничения',
    summary: 'Список травм: исключение, % объёма/веса, лимит повторов.',
    body:
      'injuries задаёт ограничения по мышце/зоне: упражнение можно исключить, урезать объём/вес или ограничить повторы. ' +
      'Гейты — практика безопасности; при острой травме или переломе план не применяется до допуска врача.',
    glossaryRefs: ['return-to-load', 'doms', 'disclaimer'],
    inputRefs: ['injuries'],
    risks: ['Травма — не повод тренироваться через боль: сначала врач/допуск.'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'all',
  },
  painMonitor: {
    title: 'Боль-монитор 24/48 ч',
    summary: 'Отметки боли после нагрузки; вердикт stop/deload → разгрузка.',
    body:
      'painMonitor оценивает динамику боли через 24 и 48 часов после нагрузки (правило прогрессии, не диагноз). ' +
      'Вердикт stop/deload делает первую неделю разгрузочной; caution добавляет честную строку без изменения плана; острая боль — врач.',
    glossaryRefs: ['doms', 'readiness', 'return-to-load', 'disclaimer'],
    inputRefs: ['painMonitor'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'all',
  },
  returnToLoad: {
    title: 'Возврат к нагрузке',
    summary: 'Фазы и верхние границы веса/RIR/холда после перерыва/травмы.',
    body:
      'returnToLoad применяет верхние границы (вес % workMax, минимальный RIR, максимальный холд) на все недели. ' +
      'Это практика/эвристика проекта, а не медицинское назначение; допуск после травмы — решение врача.',
    glossaryRefs: ['return-to-load', 'doms', 'disclaimer'],
    inputRefs: ['returnToLoad'],
    risks: ['Границы возврата — не лечение и не допуск: при травме решает врач.'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'all',
  },
  weeks: {
    title: 'Длительность плана (недели)',
    summary: 'Число недель задаёт фазы, блоки, делоды и окна пиков.',
    body:
      'weeks — длина мезоцикла в неделях. От неё зависят распределение фаз, число делодов и возможность мульти-пиков; ' +
      'конкретная раскладка — правила периодизации проекта (практика).',
    glossaryRefs: ['mesocycle', 'microcycle', 'block', 'deload'],
    inputRefs: ['weeks', 'goal'],
    evidence: 'project_method',
    confidence: 'medium',
    visibility: 'all',
  },
  daysPerWeek: {
    title: 'Дней в неделю',
    summary: 'Желаемая частота тренировок; сверяется со сплитом.',
    body:
      'daysPerWeek задаёт желаемое число тренировочных дней; если оно сильно расходится со сплитом, движок добавляет честную строку в rationale. ' +
      'Частота — практический выбор под время/восстановление, а не «обязательная норма 2×».',
    glossaryRefs: ['microcycle', 'volume-sets', 'mesocycle'],
    inputRefs: ['daysPerWeek', 'patternId'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'all',
  },
  patternId: {
    title: 'Сплит (паттерн недели)',
    summary: 'Расписание сессий по дням: стол, хват, техника, поддержка.',
    body:
      'patternId выбирает паттерн сплита ARM: сколько сессий в неделю и какие теги (TableHeavy, GripHeavy, Support и т.д.). ' +
      'Сессии и их порядок объясняются на уровне недели/сессии; сплит — практическая структура, а не доказанная норма.',
    glossaryRefs: ['microcycle', 'table-time', 'mesocycle'],
    inputRefs: ['patternId'],
    evidence: 'project_method',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  progressionStyle: {
    title: 'Стиль прогрессии',
    summary: 'Как растёт нагрузка: auto/linear/double/wave и др.',
    body:
      'progressionStyle задаёт правило прогресса: линейная ставка %/нед, double progression (повторы в блоке, вес между блоками), wave (волна недель) или авто. ' +
      'В делод и пик веса не повышаются; конкретные шаги — практика проекта.',
    glossaryRefs: ['progression', 'workmax', 'deload', 'accumulation'],
    inputRefs: ['progressionStyle', 'loadStrategy', 'cyclePctPerWeek'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'all',
  },
  loadStrategy: {
    title: 'Стратегия нагрузки',
    summary: 'Способ дозирования: линейно, double, wave, по RPE и др.',
    body:
      'loadStrategy — вход v2, который сводится к стилю прогрессии/дозирования (linear, double_progression, wave, rpe_based, top_set_backoff, mixed_weekly). ' +
      'Правила остаются практикой проекта; при сомнениях выбирайте более консервативный вариант.',
    glossaryRefs: ['progression', 'rir', 'workmax'],
    inputRefs: ['loadStrategy', 'progressionStyle'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  testWeekEvery: {
    title: 'Тест-неделя каждые N недель',
    summary: 'Периодичность тестовой недели; 0/пусто — выключено.',
    body:
      'testWeekEvery вставляет тестовую неделю каждые N недель (тестовые упражнения для сверки workMax/прогресса). ' +
      'Тест-неделя — не соревновательный пик; её состав и интервал — практика проекта.',
    glossaryRefs: ['test-week', 'calibration', 'deload', 'peak'],
    inputRefs: ['testWeekEvery', 'calibration'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'all',
  },
  pedDoses: {
    title: 'PED-дозы (контекст)',
    summary: 'Заявленные препараты/дозы учитываются только как контекст восстановления, без назначений.',
    body:
      'pedDoses — декларативные данные о препаратах и дозах. Приложение не назначает и не корректирует их: они могут влиять лишь на множитель восстановления/объёма ' +
      'и честные предупреждения. Решения по препаратам — только с врачом; см. вред-редукцию и дисклеймер.',
    glossaryRefs: ['ped-context', 'pct', 'off-label', 'harm-reduction', 'disclaimer'],
    inputRefs: ['pedDoses', 'pharmaPhase'],
    risks: ['Приложение не выдаёт протоколы и дозы; самолечение опасно.'],
    evidence: 'practice',
    confidence: 'low',
    visibility: 'standard_pro',
  },
  pedContext: {
    title: 'PED-контекст',
    summary: 'Фарма-статус как фактор восстановления/планирования без пропаганды и схем.',
    body:
      'pedContext агрегирует статус/препараты для честного учёта восстановления и рисков. Это не рекомендация и не пропаганда: ' +
      'приложение не назначает запрещённые вещества и не заменяет врача; см. дисклеймер и вред-редукцию.',
    glossaryRefs: ['ped-context', 'pct', 'cruise', 'harm-reduction', 'disclaimer'],
    inputRefs: ['pedContext', 'pharmaPhase', 'pedStatus'],
    evidence: 'practice',
    confidence: 'low',
    visibility: 'standard_pro',
  },
  pharmaPhase: {
    title: 'Фаза фарма-статуса',
    summary: 'off / on_course / cruise / trt / pct / unknown — контекст восстановления.',
    body:
      'pharmaPhase описывает фазу (вне курса, на курсе, cruise, TRT, PCT) для учёта восстановления и предупреждений. ' +
      'Приложение не назначает и не ведёт терапию; любые решения — с врачом. При острой боли/тревожных симптомах — медицинская помощь.',
    glossaryRefs: ['ped-context', 'pct', 'cruise', 'cruise-status', 'disclaimer'],
    inputRefs: ['pharmaPhase', 'pedContext'],
    evidence: 'practice',
    confidence: 'low',
    visibility: 'standard_pro',
  },
  pedStatus: {
    title: 'Статус PED-декларации',
    summary: 'none / declared / declined — спрашивали ли и что ответил атлет.',
    body:
      'pedStatus фиксирует, декларировал ли пользователь фарма-контекст (declared), отказался (declined) или статус none. ' +
      'Отказ не блокирует план; при декларации показываются дисклеймер и осторожные поправки восстановления без назначений.',
    glossaryRefs: ['ped-context', 'harm-reduction', 'disclaimer'],
    inputRefs: ['pedStatus', 'pharmaPhase'],
    evidence: 'practice',
    confidence: 'low',
    visibility: 'standard_pro',
  },
  sparring: {
    title: 'Спарринг',
    summary: 'Тренировочные схватки: интенсивность, разница в весе, число в неделю.',
    body:
      'sparring задаёт параметры практических схваток (интенсивность 70/90/100%, разница с партнёром, число сессий). ' +
      '100% спарринг не ставится каждую неделю и особенно в делод/пик — это практика безопасности.',
    glossaryRefs: ['sparring', 'table-time', 'readiness', 'deload'],
    inputRefs: ['sparring'],
    risks: ['100% спарринг в делод/пике и при плохой готовности — лишний риск.'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  contestSim: {
    title: 'Contest-sim (симуляция старта)',
    summary: 'Перестраивает последнюю неделю в генеральную репетицию.',
    body:
      'contestSim включает симуляцию соревновательной недели: специфика старта, режим попыток, без лишнего объёма. ' +
      'Это практика проекта; полные правила события (WAF/AUSA) — в глоссарии и arm-rulebook.',
    glossaryRefs: ['attempt', 'opener', 'ready-go', 'foul'],
    inputRefs: ['contestSim', 'foulIds', 'strapExpected'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  supermatch: {
    title: 'Supermatch (best-of-5/6)',
    summary: 'Формат серии схваток: больше выносливости и смен тактики.',
    body:
      'supermatch включает подготовку к серии из нескольких схваток (best-of-5/6): акцент на выносливость, восстановление между подходами и повторные старты. ' +
      'Правила формата уточняются у организаторов; движок учитывает режим как практику.',
    glossaryRefs: ['match-phase', 'ready-go', 'foul'],
    inputRefs: ['supermatch'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  strapExpected: {
    title: 'Ожидается судейский ремень',
    summary: 'Заранее готовит ремень-сессии и технику в ремне.',
    body:
      'strapExpected планирует работу в судейском ремне: изометрия, containment, вектор как в борьбе. ' +
      'Ремень — штатный сценарий после срыва хвата (WAF §8.5), а отказ вязаться — фол; поэтому техника ремня тренируется заранее.',
    glossaryRefs: ['strap', 'foul', 'ready-go'],
    inputRefs: ['strapExpected', 'foulIds'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  mode: {
    title: 'Режим планировщика',
    summary: 'fast / standard / pro — глубина объяснений и детализация.',
    body:
      'mode задаёт глубину подачи: Fast — короткие объяснения (цель, путь, ключевое ограничение), Standard — основные пункты, PRO — полные объяснения, inputRefs и источники. ' +
      'На состав плана режим не должен влиять скрытно: различия только в представлении.',
    glossaryRefs: ['disclaimer'],
    inputRefs: ['mode', 'explanationLevel'],
    evidence: 'project_method',
    confidence: 'medium',
    visibility: 'all',
  },
  path: {
    title: 'Путь сборки плана',
    summary: 'ready (готовая программа) или data (генерация по данным).',
    body:
      'path выбирает путь: готовая программа (ready, с provenance/faithful/adapt) или генерация по данным (data). ' +
      'Оба пути дают объяснения; для ready указываются программа и режим адаптации.',
    glossaryRefs: ['progression', 'microcycle'],
    inputRefs: ['path', 'readyProgramId', 'adaptationMode'],
    evidence: 'project_method',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
  explanationLevel: {
    title: 'Уровень детализации объяснений',
    summary: 'brief / standard / full — сколько текста показывать.',
    body:
      'explanationLevel управляет глубиной показа: brief — короткие тезисы, standard — основные блоки, full — полные объяснения с источниками. ' +
      'Содержание и id объяснений не меняются от уровня.',
    glossaryRefs: ['disclaimer'],
    inputRefs: ['explanationLevel'],
    evidence: 'project_method',
    confidence: 'medium',
    visibility: 'all',
  },
  maxSessionMinutes: {
    title: 'Лимит длительности сессии',
    summary: 'Верхняя граница времени сессии (мин) для бюджета упражнений.',
    body:
      'maxSessionMinutes ограничивает время сессии: движок учитывает его при составе/подборе упражнений. ' +
      'Если оценка длительности превышает лимит, в объяснении сессии появляется подсказка сократить аксессуары.',
    glossaryRefs: ['microcycle', 'progression'],
    inputRefs: ['maxSessionMinutes', 'daysPerWeek'],
    evidence: 'practice',
    confidence: 'medium',
    visibility: 'standard_pro',
  },
};

const FIELD_ALIASES: Record<string, string> = {
  'volume-goal': 'volumeGoal',
  volume_goal: 'volumeGoal',
  loadramp: 'loadRamp',
  volumeramp: 'volumeRamp',
  'load-ramp': 'loadRamp',
  'volume-ramp': 'volumeRamp',
  volumeWave: 'volumeRamp',
  readiness: 'readinessStatus',
  hrv: 'hrvMs',
  sleep: 'sleepHours',
  stress: 'stressLevel',
  acwrRatio: 'acwrRatio',
  'acwr-ratio': 'acwrRatio',
  injuries: 'injuries',
  pain: 'painMonitor',
  painmonitor: 'painMonitor',
  returntoload: 'returnToLoad',
  return_to_load: 'returnToLoad',
  workmax: 'workMax',
  workmaxbyexercise: 'workMaxByExercise',
  calibrationpending: 'calibrationPending',
  testweekevery: 'testWeekEvery',
  rpe: 'rir',
  peds: 'pedContext',
  pedcontext: 'pedContext',
  pct: 'pharmaPhase',
  gripfocus: 'gripFocus',
  gripimplement: 'gripImplement',
  progressionstyle: 'progressionStyle',
  loadstrategy: 'loadStrategy',
  patternid: 'patternId',
  daysperweek: 'daysPerWeek',
  explanationlevel: 'explanationLevel',
  maxsessionminutes: 'maxSessionMinutes',
  strap: 'strapExpected',
  contestsim: 'contestSim',
  supermatch: 'supermatch',
  sparring: 'sparring',
  path: 'path',
  mode: 'mode',
  volumeGoal: 'volumeGoal',
};

/** Подсказка по полю ввода (scope: 'field'); для неизвестного поля — честный общий ответ. */
export function armExplanationForField(
  fieldPath: string,
  input?: Partial<ArmBuilderInput> | Record<string, unknown> | null,
): ArmExplanation | null {
  const path = asStr(fieldPath);
  if (!path) return null;
  const alias = FIELD_ALIASES[path] || FIELD_ALIASES[path.toLowerCase()];
  const spec = FIELD_SPECS[path] || (alias ? FIELD_SPECS[alias] : undefined);
  const inputObj: InputLike =
    input && typeof input === 'object' ? ({ ...(input as Record<string, any>) } as InputLike) : {};
  const version = ARM_EXPLANATION_VERSION;

  if (spec) {
    const ruleId = `field-${safeKey(path)}`;
    const bullets =
      spec.bullets && spec.bullets.length
        ? spec.bullets.slice()
        : [spec.summary, `Вход влияет на объяснения через inputRefs (${spec.inputRefs.join(', ')}).`];
    const whyHere =
      spec.whyHere && spec.whyHere.length
        ? spec.whyHere.slice()
        : ['Поле входит в inputRefs объяснений и влияет на сборку плана.'];
    const risks =
      spec.risks && spec.risks.length
        ? spec.risks.slice()
        : ['Значение по умолчанию — практика движка; при сомнениях выбирайте консервативно.'];
    const mistakes =
      spec.mistakes && spec.mistakes.length
        ? spec.mistakes.slice()
        : ['Менять поле, не пересобрав план и не проверив объяснения.'];
    const cues = spec.cues && spec.cues.length ? spec.cues.slice() : ['После изменения поля пересоберите план.'];
    const glossaryRefs = validGlossaryRefs(spec.glossaryRefs);
    const inputRefs = dedupeStr([path, ...spec.inputRefs, ...collectRefs(inputObj, spec.inputRefs)]);
    return {
      id: `field:${safeKey(path)}:${ruleId}`,
      scope: 'field',
      refId: path,
      title: spec.title,
      summary: spec.summary,
      body: spec.body,
      bullets,
      whyHere,
      how: {
        load: 'влияет на подбор веса/процентов и границ нагрузки',
        sets: 'влияет на целевые сеты/лимиты, если поле про объём',
        reps: 'см. правило влияния в тексте поля',
        rir: 'влияет на RIR-коридор, если поле про усилие/готовность',
        rest: 'см. правило влияния в тексте поля',
        tempo: 'см. правило влияния в тексте поля',
        hold: 'влияет на холд/изометрию, если поле про время/возврат',
      },
      progression:
        spec.progression || 'При изменении поля план пересобирается; объяснения и inputRefs пересчитываются.',
      substitutions: [
        {
          when: 'Нужно другое значение',
          to: ['изменить поле и пересобрать план', 'проверить объяснения с этим inputRef'],
          note: 'объяснения обновятся детерминированно',
        },
      ],
      risks,
      mistakes,
      cues,
      glossaryRefs,
      inputRefs,
      ruleId,
      evidence: spec.evidence || 'practice',
      sources: [
        {
          label: 'методика ARM (arm-methodology.ts) / подсказка поля',
          note: 'практика/эвристика проекта; источники — в объяснениях плана',
        },
      ],
      confidence: spec.confidence || 'medium',
      visibility: spec.visibility || 'standard_pro',
      generatedBy: 'engine',
      version,
    };
  }

  // Неизвестное поле: возможно, это термин глоссария.
  const term = armGlossaryTerm(path);
  if (term) {
    return {
      id: `field:${safeKey(path)}:field-glossary`,
      scope: 'field',
      refId: path,
      title: `Поле «${path}»: ${term.title}`,
      summary: term.shortDef,
      body: `${term.body} Поле «${path}» влияет на решения движка; значение по умолчанию — практика проекта.`,
      bullets: [term.shortDef, `Термин: ${term.title}`],
      whyHere: ['Поле входит во входы плана и объясняется через глоссарий.'],
      how: {
        load: 'см. определение термина',
        sets: 'см. определение термина',
        reps: 'см. определение термина',
        rir: 'см. определение термина',
        rest: 'см. определение термина',
        tempo: 'см. определение термина',
        hold: 'см. определение термина',
      },
      progression: 'При изменении поля план пересобирается; объяснения пересчитываются.',
      substitutions: [
        { when: 'Нужно другое значение', to: ['изменить поле и пересобрать план'], note: 'объяснения обновятся' },
      ],
      risks: ['Значение по умолчанию — практика проекта, не медицинская норма.'],
      mistakes: ['Менять поле без пересбора и проверки объяснений.'],
      cues: ['Сверяйтесь с определением термина в глоссарии.'],
      glossaryRefs: validGlossaryRefs([term.termId, ...term.relatedTerms]),
      inputRefs: [path, ...collectRefs(inputObj, [path])],
      ruleId: `field-${safeKey(path)}`,
      evidence: 'practice',
      sources: parseSourceRefs(term.source, 'глоссарий ARM'),
      confidence: 'low',
      visibility: 'standard_pro',
      generatedBy: 'handbook',
      version,
    };
  }

  const ruleId = `field-${safeKey(path)}`;
  return {
    id: `field:${safeKey(path)}:${ruleId}`,
    scope: 'field',
    refId: path,
    title: `Поле «${path}» — как оно влияет на план`,
    summary: `Подсказка по полю «${path}»: значение входит во входы плана и меняет связанные объяснения.`,
    body:
      `Поле «${path}» участвует в сборке плана ARM. Изменение значения пересчитывает объяснения, где оно указано в inputRefs; ` +
      'конкретные числа и правила — в разделе «Объяснения и источники» (arm-methodology.ts).',
    bullets: [`Поле: ${path}.`, 'Если значение не задано, действует дефолт движка/практика проекта.'],
    whyHere: ['Поле влияет на решения движка и отображается в inputRefs.'],
    how: {
      load: 'см. объяснения плана/упражнений',
      sets: 'см. объяснения плана/недель',
      reps: 'см. объяснения плана/недель',
      rir: 'см. объяснения плана/недель',
      rest: 'см. объяснения упражнений',
      tempo: 'см. объяснения упражнений',
      hold: 'см. объяснения упражнений',
    },
    progression: 'При изменении поля план пересобирается; объяснения пересчитываются.',
    substitutions: [
      { when: 'Нужно другое значение', to: ['изменить поле и пересобрать план'], note: 'объяснения обновятся' },
    ],
    risks: ['Значение по умолчанию — практика проекта, не медицинская норма.'],
    mistakes: ['Менять поле без пересбора и проверки объяснений.'],
    cues: ['После изменения поля пересоберите план.'],
    glossaryRefs: validGlossaryRefs(['disclaimer']),
    inputRefs: dedupeStr([path, ...collectRefs(inputObj, [path])]),
    ruleId,
    evidence: 'practice',
    sources: [{ label: 'методика ARM (arm-methodology.ts) / подсказка поля', note: 'arm-rationale.engine' }],
    confidence: 'low',
    visibility: 'standard_pro',
    generatedBy: 'engine',
    version,
  };
}

/** Объяснение термина глоссария (scope: 'term'); null — если термина нет. */
export function armExplanationForTerm(termId: string): ArmExplanation | null {
  const term = armGlossaryTerm(termId);
  if (!term) return null;
  const related = term.relatedTerms
    .map((id) => armGlossaryTerm(id))
    .filter((t): t is NonNullable<ReturnType<typeof armGlossaryTerm>> => !!t);
  const version = ARM_EXPLANATION_VERSION;
  return {
    id: `term:${term.termId}:glossary`,
    scope: 'term',
    refId: term.termId,
    title: term.title,
    summary: term.shortDef,
    body: `${term.body}${related.length ? ` Связанные термины: ${related.map((t) => t.title).join('; ')}.` : ''}`,
    bullets: dedupeStr([
      term.shortDef,
      ...(related.length ? [`Связанные: ${related.map((t) => t.termId).join(', ')}`] : []),
      ...(term.source ? [`Источник: ${term.source}`] : []),
    ]),
    whyHere: ['Термин встречается в объяснениях ARM и доступен из глоссария.'],
    glossaryRefs: validGlossaryRefs([term.termId, ...term.relatedTerms]),
    inputRefs: [],
    ruleId: 'glossary',
    evidence: 'practice',
    sources: parseSourceRefs(term.source, 'глоссарий ARM'),
    confidence: 'medium',
    visibility: 'all',
    generatedBy: 'handbook',
    version,
  };
}

/* Re-export типов для удобства потребителей (обратная совместимость импортов). */
export type {
  ArmEvidenceLevel,
  ArmExplanation,
  ArmExplanationConfidence,
  ArmExplanationGeneratedBy,
  ArmExplanationHow,
  ArmExplanationOptions,
  ArmExplanationScope,
  ArmExplanationSubstitution,
  ArmExplanationVisibility,
  ArmSourceRef,
} from './arm-explanations.types';
export { ARM_EXPLANATION_VERSION } from './arm-explanations.types';
