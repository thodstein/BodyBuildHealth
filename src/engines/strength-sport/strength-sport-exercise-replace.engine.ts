/**
 * strength-sport-exercise-replace.engine.ts — замена упражнения в плане ТА/стронга
 * (движковая часть P1-8; UI подключается отдельно).
 *
 * Правила:
 *  - план не мутируется: копируется только ветка неделя → сессия → упражнение;
 *  - сохраняются role/character/tempo/restSeconds/group/pattern (если не заданы новые);
 *    sets/reps/rir/weight синхронизируются с workSets через syncExerciseFromSets
 *    (weight = max вес workSets, не первый сет лестницы); старые comment/dupLabel
 *    не наследуются; isCompetitionLift считается по новому id;
 *  - если у старого подхода pct>0 и для нового лифта есть реальный ПМ
 *    (basePmFallbackKey == null), вес считается общим резолвером builder
 *    (resolveStrengthSportWeight: вариант/прогрессия/фолбэк снарядов/female/травмы,
 *    округление 2.5 кг; в faithful-цикле — tmFactor без прогрессии);
 *    placeholder-фолбэк (60/80/100/120) или неизвестный/non-PM id — вес остаётся прежним
 *    с предупреждением, pmBasis='kept';
 *  - замена на bodyweight-упражнение (каталог loadModel='bodyweight' или bodyweight:true
 *    в шаблоне цикла) — вес 0, чужой pct очищен, без предупреждения про ПМ/placeholder;
 *  - warmupSets старого упражнения не переносятся; pct при весе 0 очищается;
 *  - замена на другой паттерн/роль разрешена с предупреждением (не блокирует);
 *  - волна 18: ExerciseLocation.occurrence — 0-based вхождение exerciseId в сессии
 *    (для импортированных планов с дублями id). Без occurrence дубль id в сессии —
 *    error «встречается несколько раз — правка неоднозначна» (неоднозначную правку
 *    не применяем); с occurrence заменяется ровно выбранное вхождение, остальные
 *    дубли не трогаются; occurrence вне диапазона → not found. Без дублей поведение
 *    прежнее (байт-в-байт). findExerciseInPlan тоже учитывает occurrence, а при
 *    дублях без occurrence возвращает null.
 *
 * Только чтение каталога (SS_EX_META) для подсказок альтернатив.
 * replacementEquipment/normalizeEquipmentToken экспортируются для переиспользования
 * в plan-edit (доступность упражнений каталога по оборудованию).
 */

import type { StrengthSportExercise, StrengthSportPlan, StrengthSportSet } from './strength-sport.types';
import {
  basePmFallbackKey,
  SS_EX_META,
  getExerciseMeta,
  gentleFactor,
  resolveStrengthSportWeight,
  isOly,
  isStrong,
} from './strength-sport-pool.engine';
import { recomputeWeekTotals, syncExerciseFromSets } from './strength-sport-aggregates';
import { isBodyweightExerciseSS } from './strength-sport-load-model';
import { isHardInjurySS, injuryTextSS } from './strength-sport-selection';
import { getSSCycleById } from '../../data/ss-cycles/ss-cycle-index';
import type { SSCycleTemplate, SSExerciseSpec } from '../../data/ss-cycles/ss-types';

export interface ExerciseLocation {
  week: number;
  day: number;
  exerciseId: string;
  /**
   * Волна 18: 0-based вхождение exerciseId в сессии (для дублей id).
   * Не задан → при дублях ошибка «правка неоднозначна»; вне диапазона/нецелое —
   * упражнение не найдено.
   */
  occurrence?: number;
}

export interface ExerciseReplacement {
  id: string;
  name: string;
  group?: string;
  pattern?: string;
  role?: 'primary' | 'accessory';
}

export interface ExerciseAlternativeInjury {
  location?: string;
  type?: string;
  exclude?: boolean;
  severity?: string;
  mode?: string;
}

export interface ExerciseAlternativeOptions {
  /** Доступный инвентарь (barbell/dumbbell/machine/cable/other|specialty); пусто/не задано — без фильтра. */
  equipment?: string[] | null;
  /** Травмы из плана; exclude:true или строка — жёсткий safety-фильтр по совпадению. */
  injuries?: Array<ExerciseAlternativeInjury | string> | null;
  /** Исключённые пользователем id упражнений. */
  excludedExercises?: string[] | null;
  /** Подтверждённая возможность bodyweight-упражнений (подтягивания/брусья). */
  bodyweightCapability?: { pullUpsStrict?: number; dipsStrict?: number } | null;
  allowBodyweight?: boolean;
  /** Лимит вариантов (дефолт 12, кламп 1..24). */
  max?: number;
}

export interface ExerciseAlternative {
  id: string;
  name: string;
  note?: string;
  /** Каталог SS_EX_META: чтобы замена знала реальный паттерн/группу и предупреждала о смене. */
  group?: string;
  pattern?: string;
  /** Человеческая причина выбора («то же семейство: squat» и т.п.). */
  reason?: string;
  /** 1 = лучший вариант; растёт по мере снижения совпадения/доступности. */
  priority?: number;
}

export interface ReplaceExerciseResult {
  ok: boolean;
  /** Новый план (вход не мутируется). */
  plan?: StrengthSportPlan;
  warnings: string[];
  error?: string;
  /** Как изменились веса: какой ПМ использован (или 'kept'). */
  pmBasis?: 'replaced_pm' | 'kept';
}

const ERROR_NOT_FOUND = 'Упражнение/сессия не найдены в плане';
const ERROR_AMBIGUOUS = 'Упражнение встречается в сессии несколько раз — правка неоднозначна';

interface LocatedExercise {
  weekIndex: number;
  sessionIndex: number;
  exerciseIndex: number;
  week: StrengthSportPlan['weeksData'][number];
  session: StrengthSportPlan['weeksData'][number]['sessions'][number];
  exercise: StrengthSportExercise;
}

type LocateOutcome = { found: LocatedExercise; ambiguous: false } | { found: null; ambiguous: boolean };

function locateExercise(
  plan: StrengthSportPlan | null | undefined,
  loc: ExerciseLocation | null | undefined,
): LocateOutcome {
  if (!plan || !Array.isArray(plan.weeksData) || !loc) return { found: null, ambiguous: false };
  const weekNum = Number(loc.week);
  const dayNum = Number(loc.day);
  const exId = typeof loc.exerciseId === 'string' ? loc.exerciseId : '';
  if (!Number.isFinite(weekNum) || !Number.isFinite(dayNum) || !exId) return { found: null, ambiguous: false };
  const weekIndex = plan.weeksData.findIndex((w) => w && Number(w.week) === weekNum);
  if (weekIndex < 0) return { found: null, ambiguous: false };
  const week = plan.weeksData[weekIndex];
  if (!Array.isArray(week.sessions)) return { found: null, ambiguous: false };
  const sessionIndex = week.sessions.findIndex((s) => s && Number(s.day) === dayNum);
  if (sessionIndex < 0) return { found: null, ambiguous: false };
  const session = week.sessions[sessionIndex];
  if (!Array.isArray(session.exercises)) return { found: null, ambiguous: false };
  const matches: number[] = [];
  for (let i = 0; i < session.exercises.length; i++) {
    const e = session.exercises[i];
    if (e && typeof e === 'object' && e.id === exId) matches.push(i);
  }
  if (matches.length === 0) return { found: null, ambiguous: false };
  let exerciseIndex: number;
  if (loc.occurrence !== undefined && loc.occurrence !== null) {
    const occ = Number(loc.occurrence);
    if (!Number.isFinite(occ) || !Number.isInteger(occ) || occ < 0 || occ >= matches.length) {
      return { found: null, ambiguous: false };
    }
    exerciseIndex = matches[occ];
  } else {
    if (matches.length > 1) return { found: null, ambiguous: true };
    exerciseIndex = matches[0];
  }
  return {
    found: {
      weekIndex,
      sessionIndex,
      exerciseIndex,
      week,
      session,
      exercise: session.exercises[exerciseIndex],
    },
    ambiguous: false,
  };
}

/**
 * Найти упражнение в плане по неделе/дню/id (с учётом occurrence); null если
 * не найдено или id встречается несколько раз без occurrence.
 */
export function findExerciseInPlan(
  plan: StrengthSportPlan | null | undefined,
  loc: ExerciseLocation,
): StrengthSportExercise | null {
  return locateExercise(plan, loc).found?.exercise ?? null;
}

function movementTags(text: string): Set<string> {
  const t = String(text ?? '').toLowerCase();
  const tags = new Set<string>();
  if (t.includes('snatch')) tags.add('snatch');
  if (t.includes('clean')) tags.add('clean');
  if (t.includes('jerk')) tags.add('jerk');
  if (t.includes('squat')) tags.add('squat');
  if ((t.includes('press') && !t.startsWith('leg_press')) || t.includes('ohp') || t.includes('push')) {
    tags.add('press');
  }
  if (t.includes('pull') || t.includes('deadlift') || t.includes('rdl') || t.includes('hinge') || t.includes('row')) {
    tags.add('pull');
  }
  if (
    /yoke|farmer|frame|husafell|conan|shield|duck|zercher|sandbag|keg|stone|atlas|tire|sled|truck|arm_over|car_deadlift|carry|viking|circus|log_/.test(
      t,
    )
  ) {
    tags.add('strongman');
  }
  if (t.includes('lunge') || t.includes('split')) tags.add('lunge');
  return tags;
}

const FALLBACK_ALTERNATIVE_IDS = ['back_squat', 'snatch', 'clean_and_jerk', 'deadlift', 'ohp', 'front_squat'];
const MAX_ALTERNATIVES = 12;
const MAX_ALTERNATIVES_CAP = 24;

/**
 * Явные подсказки инвентаря там, где общий каталог/getExerciseMeta даёт
 * generic-фолбэк ('barbell'): гантели/машины/трос/спец-снаряды стронга.
 * Нужны, чтобы фильтр opts.equipment не пропускал чужой инвентарь.
 */
const SS_REPLACE_EQUIPMENT_HINT: Record<string, string> = {
  db_press: 'dumbbell',
  row_db: 'dumbbell',
  lateral_raise: 'dumbbell',
  bulgarian_split: 'dumbbell',
  circus_db_press: 'dumbbell',
  circus_db_medley: 'dumbbell',
  db_shrug: 'dumbbell',
  hammer_curl: 'dumbbell',
  hack_squat: 'machine',
  leg_press: 'machine',
  calf_raise: 'machine',
  viking_press: 'machine',
  face_pull: 'cable',
  tricep_pushdown: 'cable',
  pullup: 'bodyweight',
  log_press: 'specialty',
  axle_press: 'specialty',
  axle_deadlift: 'specialty',
  yoke_walk: 'specialty',
  farmers_walk_heavy: 'specialty',
  frame_carry: 'specialty',
  husafell_carry: 'specialty',
  conan_wheel: 'specialty',
  shield_carry: 'specialty',
  duck_walk: 'specialty',
  truck_pull: 'specialty',
  arm_over_arm: 'specialty',
  atlas_stone_load: 'specialty',
  atlas_stone_over_bar: 'specialty',
  natural_stone_shoulder: 'specialty',
  stone_lift: 'specialty',
  sandbag_shoulder: 'specialty',
  sandbag_load: 'specialty',
  sandbag_over_bar: 'specialty',
  sandbag_toss: 'specialty',
  sandbag_carry: 'specialty',
  keg_toss: 'specialty',
  keg_over_bar: 'specialty',
  keg_load: 'specialty',
  tire_flip: 'specialty',
  sled_push_sprint: 'specialty',
  sled_drag: 'specialty',
  sled_push: 'specialty',
  car_deadlift_18: 'specialty',
  car_deadlift_side: 'specialty',
  kettlebell_swing: 'specialty',
};

/**
 * Заведомо чужие семейства (как forbidden в BB SUBSTITUTION_MAP):
 * изоляция не заменяет компаунд; разные плоскости тяги/жима не подменяют друг друга.
 */
const SS_REPLACE_FORBIDDEN_PATTERNS: Record<string, string[]> = {
  hinge: ['horizontal_pull', 'vertical_pull'],
  horizontal_pull: ['hinge'],
  vertical_push: ['horizontal_push'],
  horizontal_push: ['vertical_push'],
  squat: ['carry'],
  lunge: ['carry'],
};
const SS_REPLACE_FORBIDDEN_IDS: Record<string, string[]> = {
  ohp: ['lateral_raise', 'face_pull'],
  deadlift: ['row_bar', 'row_db', 'pullup', 'face_pull'],
  rdl: ['row_bar', 'row_db', 'pullup', 'face_pull'],
  sumo_dl: ['row_bar', 'row_db', 'pullup', 'face_pull'],
  pullup: ['row_bar', 'row_db', 'face_pull'],
  squat: ['calf_raise', 'leg_ext'],
  back_squat: ['calf_raise', 'leg_ext'],
  front_squat: ['calf_raise', 'leg_ext'],
};

export function normalizeEquipmentToken(raw: string): string {
  const t = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!t) return '';
  if (t === 'db' || t === 'dumbbells') return 'dumbbell';
  if (t === 'barbell' || t === 'dumbbell' || t === 'machine' || t === 'cable' || t === 'bodyweight') return t;
  if (t === 'other' || t === 'specialty' || t === 'plate' || t === 'strongman') return 'specialty';
  return t;
}

export function replacementEquipment(id: string): string | null {
  // Модель нагрузки из каталога (bodyweight) приоритетнее hint-карты и generic-фолбэка.
  try {
    if (isBodyweightExerciseSS(id)) return 'bodyweight';
  } catch {
    /* каталог недоступен — проверим hint/getExerciseMeta ниже */
  }
  const hint = SS_REPLACE_EQUIPMENT_HINT[id];
  if (hint) return hint;
  try {
    const meta = getExerciseMeta(id) as { equipment?: string } | null;
    const raw = meta && typeof meta.equipment === 'string' ? normalizeEquipmentToken(meta.equipment) : '';
    return raw || null;
  } catch {
    return null;
  }
}

function isBodyweightAlternative(id: string, equipment: string | null): boolean {
  if (equipment === 'bodyweight') return true;
  if (equipment != null) return false;
  try {
    return isBodyweightExerciseSS(id);
  } catch {
    return false;
  }
}

function bodyweightFamily(id: string, pattern: string | undefined): 'pull' | 'dip' | 'other' {
  const key = `${id} ${pattern ?? ''}`.toLowerCase();
  if (/pullup|chinup|muscle_up|vertical_pull/.test(key)) return 'pull';
  if (/dips|dip_push|bench_dips|_dip/.test(key)) return 'dip';
  return 'other';
}

interface ParsedInjury {
  hard: boolean;
  label: string;
  text: string;
  raw: ExerciseAlternativeInjury | string;
}

function parseInjuryList(injuries: ExerciseAlternativeOptions['injuries'] | undefined): ParsedInjury[] {
  if (!Array.isArray(injuries)) return [];
  const out: ParsedInjury[] = [];
  for (const raw of injuries) {
    if (raw == null) continue;
    if (typeof raw === 'string') {
      const label = raw.trim();
      if (!label) continue;
      // Строка-локация ('knee') — мягкая травма (warning); жёсткая только с «исключ/exclude/⛔».
      out.push({ hard: isHardInjurySS(raw), label, text: injuryTextSS(raw).toLowerCase(), raw });
      continue;
    }
    if (typeof raw === 'object') {
      const loc = typeof raw.location === 'string' ? raw.location.trim() : '';
      const type = typeof raw.type === 'string' ? raw.type.trim() : '';
      const mode = typeof raw.mode === 'string' ? raw.mode.trim() : '';
      const text = injuryTextSS(raw).toLowerCase();
      if (!text) continue;
      out.push({
        hard: isHardInjurySS(raw),
        label: loc || type || mode || text,
        text,
        raw,
      });
    }
  }
  return out;
}

function injuryAffectsExercise(cid: string, raw: ExerciseAlternativeInjury | string): boolean {
  try {
    return gentleFactor(cid, [raw as any]) < 1;
  } catch {
    return false;
  }
}

/** Консервативное сопоставление травмы с кандидатом: strong = не предлагать при exclude, soft = предупреждение. */
function classifyInjuryMatch(
  cid: string,
  meta: { group?: string; pattern?: string } | undefined,
  injury: ParsedInjury,
): 'strong' | 'soft' | 'none' {
  const id = cid.toLowerCase();
  const group = String(meta?.group ?? '').toLowerCase();
  const pattern = String(meta?.pattern ?? '').toLowerCase();
  const tags = movementTags(`${id} ${pattern}`);
  const t = injury.text;
  const viaGentle = injuryAffectsExercise(cid, injury.raw);

  if (t.includes('knee') || t.includes('колен')) {
    if (viaGentle || pattern === 'squat' || pattern === 'lunge' || tags.has('squat') || tags.has('lunge'))
      return 'strong';
    if (group === 'legs') return 'soft';
    return 'none';
  }
  if (t.includes('back') || t.includes('спин') || t.includes('поясн')) {
    if (
      viaGentle ||
      pattern === 'hinge' ||
      pattern === 'carry' ||
      pattern === 'squat' ||
      tags.has('strongman') ||
      id.includes('deadlift')
    ) {
      return 'strong';
    }
    if (group === 'back' || tags.has('pull') || group === 'legs') return 'soft';
    return 'none';
  }
  if (t.includes('shoulder') || t.includes('плеч')) {
    if (viaGentle || pattern === 'vertical_push' || group === 'shoulders' || tags.has('press')) return 'strong';
    if (pattern === 'horizontal_push' || pattern === 'horizontal_pull' || pattern === 'vertical_pull') return 'soft';
    return 'none';
  }
  if (t.includes('wrist') || t.includes('запяст')) {
    if (viaGentle || tags.has('press')) return 'strong';
    if (pattern === 'horizontal_pull' || pattern === 'vertical_pull' || group === 'shoulders') return 'soft';
    return 'none';
  }
  if (t.includes('elbow') || t.includes('локт')) {
    if (tags.has('press') || viaGentle) return 'strong';
    if (pattern === 'horizontal_pull' || pattern === 'vertical_pull' || pattern === 'hinge') return 'soft';
    return 'none';
  }
  return viaGentle ? 'strong' : 'none';
}

/**
 * Альтернативы по семейству движения / паттерну / группе (из каталога SS_EX_META),
 * с опциональными ограничениями оборудования/травм/исключений/bodyweight.
 * Исключает сам id и дубли; порядок детерминирован (score, доступность, затем каталог).
 */
export function suggestExerciseAlternatives(
  exercise: Pick<StrengthSportExercise, 'id' | 'name' | 'group' | 'pattern'>,
  opts?: ExerciseAlternativeOptions,
): ExerciseAlternative[] {
  const selfId = String(exercise?.id ?? '').trim();
  const selfKey = selfId.toLowerCase();
  const group = String(exercise?.group ?? '').trim();
  const pattern = String(exercise?.pattern ?? '').trim();
  const tags = movementTags(`${selfId} ${pattern}`);

  const options = opts && typeof opts === 'object' ? opts : undefined;
  const maxRaw = Number(options?.max);
  const max = Number.isFinite(maxRaw)
    ? Math.min(MAX_ALTERNATIVES_CAP, Math.max(1, Math.floor(maxRaw)))
    : MAX_ALTERNATIVES;

  const allowedEquipment = Array.isArray(options?.equipment)
    ? options!.equipment!.map((x) => normalizeEquipmentToken(String(x ?? ''))).filter(Boolean)
    : [];
  const equipmentRestricted = allowedEquipment.length > 0;
  const hasSpecialtyEquip = allowedEquipment.includes('specialty');

  const excluded = new Set(
    (Array.isArray(options?.excludedExercises) ? options!.excludedExercises! : [])
      .map((x) =>
        String(x ?? '')
          .trim()
          .toLowerCase(),
      )
      .filter(Boolean),
  );
  const injuries = parseInjuryList(options?.injuries);

  const forbiddenPatterns = new Set(SS_REPLACE_FORBIDDEN_PATTERNS[pattern] ?? []);
  const forbiddenIds = new Set(
    [
      ...(SS_REPLACE_FORBIDDEN_IDS[selfId] ?? []),
      ...(SS_REPLACE_FORBIDDEN_IDS[selfKey] ?? []),
      ...(SS_REPLACE_FORBIDDEN_IDS[pattern] ?? []),
    ].map((x) => x.toLowerCase()),
  );

  interface CandidateAssessment {
    penalties: number;
    warnings: string[];
  }

  const assessCandidate = (cid: string, meta: { group?: string; pattern?: string }): CandidateAssessment | null => {
    const cidKey = cid.toLowerCase();
    const candPattern = String(meta?.pattern ?? '');
    const candGroup = String(meta?.group ?? '');

    // Изоляция не заменяет компаунд (и наоборот — можно).
    if (candPattern === 'isolation' && pattern !== 'isolation') return null;
    if (forbiddenPatterns.has(candPattern) || forbiddenIds.has(cidKey)) return null;

    const eq = replacementEquipment(cid);
    const isBw = isBodyweightAlternative(cid, eq);
    let penalties = 0;
    const warnings: string[] = [];

    if (equipmentRestricted) {
      if (eq == null) {
        // Оборудование неизвестно — не отбрасываем, но понижаем приоритет.
        penalties += 10;
        warnings.push('оборудование не указано — проверьте');
      } else if (!isBw) {
        let available = false;
        if (eq === 'specialty') available = hasSpecialtyEquip;
        else if (eq === 'barbell' || eq === 'dumbbell' || eq === 'machine' || eq === 'cable') {
          available = allowedEquipment.includes(eq);
        } else {
          available = allowedEquipment.includes(eq);
        }
        if (!available) return null;
      }
    }

    if (isBw && options) {
      if (options.allowBodyweight === false) return null;
      const fam = bodyweightFamily(cid, candPattern);
      if (fam === 'pull' || fam === 'dip') {
        const cap = options.bodyweightCapability;
        if (cap !== undefined) {
          const rawCap = fam === 'pull' ? cap?.pullUpsStrict : cap?.dipsStrict;
          const n = Number(rawCap);
          if (!(Number.isFinite(n) && n > 0)) return null;
        } else {
          // Нет подтверждённой возможности — не исключаем, но помечаем низким приоритетом.
          penalties += 25;
          warnings.push('проверьте: bodyweight');
        }
      }
    }

    for (const inj of injuries) {
      const match = classifyInjuryMatch(cid, { group: candGroup, pattern: candPattern }, inj);
      if (match === 'none') continue;
      if (match === 'strong' && inj.hard) return null;
      if (match === 'strong' || inj.hard) {
        penalties += match === 'strong' ? 15 : 8;
        const warn = `проверьте травму: ${inj.label}`;
        if (!warnings.includes(warn)) warnings.push(warn);
      }
    }

    return { penalties, warnings };
  };

  interface ScoredAlternative {
    id: string;
    name: string;
    note: string;
    reason: string;
    group?: string;
    pattern?: string;
    score: number;
    rankScore: number;
    order: number;
  }

  const scored: ScoredAlternative[] = [];
  let order = 0;
  let hadRawMatch = false;
  for (const [cid, meta] of Object.entries(SS_EX_META)) {
    const idx = order++;
    if (!cid || cid === selfId || cid.toLowerCase() === selfKey) continue;
    if (excluded.has(cid.toLowerCase())) continue;
    const candTags = movementTags(`${cid} ${meta.pattern}`);
    const shared = [...tags].filter((t) => candTags.has(t));
    let score = shared.length * 50;
    if (pattern && meta.pattern === pattern) score += 8;
    if (group && meta.group === group) score += 4;
    if (score <= 0) continue;
    hadRawMatch = true;

    const assessment = assessCandidate(cid, meta);
    if (!assessment) continue;

    let note: string;
    let reason: string;
    if (shared.length > 0) {
      const family = shared.join(', ');
      note = `семейство: ${family}`;
      reason = `то же семейство: ${family}`;
    } else if (pattern && meta.pattern === pattern) {
      note = `паттерн: ${pattern}`;
      reason = `тот же паттерн: ${pattern}`;
    } else {
      note = `группа: ${group}`;
      reason = `та же группа: ${group}`;
    }
    if (assessment.warnings.length > 0) {
      const warningText = `; ${assessment.warnings.join('; ')}`;
      note += warningText;
      reason += warningText;
    }

    scored.push({
      id: cid,
      name: meta.name || cid,
      note,
      reason,
      group: meta.group,
      pattern: meta.pattern,
      score,
      rankScore: score - assessment.penalties,
      order: idx,
    });
  }

  if (hadRawMatch) {
    scored.sort((a, b) => b.rankScore - a.rankScore || b.score - a.score || a.order - b.order);
    return scored.slice(0, max).map((s, i) => ({
      id: s.id,
      name: s.name,
      note: s.note,
      reason: s.reason,
      group: s.group,
      pattern: s.pattern,
      priority: i + 1,
    }));
  }

  // Нет совпадений по паттерну/группе (неизвестный id) — базовые варианты каталога.
  // Фильтры (оборудование/исключения/травмы/bodyweight) применяем и здесь.
  const fallback: ExerciseAlternative[] = [];
  for (const cid of FALLBACK_ALTERNATIVE_IDS) {
    if (!cid || cid === selfId || cid.toLowerCase() === selfKey) continue;
    if (excluded.has(cid.toLowerCase())) continue;
    const meta = SS_EX_META[cid];
    if (!meta) continue;
    const assessment = assessCandidate(cid, meta);
    if (!assessment) continue;
    const warningText = assessment.warnings.length > 0 ? `; ${assessment.warnings.join('; ')}` : '';
    fallback.push({
      id: cid,
      name: meta.name || cid,
      note: `базовый вариант${warningText}`,
      reason: `базовый вариант${warningText}`,
      group: meta.group,
      pattern: meta.pattern,
      priority: fallback.length + 1,
    });
  }
  return fallback.slice(0, max);
}

/**
 * Альтернативы с ограничениями из plan.inputSnapshot (equipment/injuries/excludedExercises/
 * bodyweightCapability); явные opts перекрывают snapshot. План и opts не мутируются.
 */
export function suggestExerciseAlternativesForPlan(
  plan: Pick<StrengthSportPlan, 'inputSnapshot'> | null | undefined,
  exercise: Pick<StrengthSportExercise, 'id' | 'name' | 'group' | 'pattern'>,
  opts?: ExerciseAlternativeOptions,
): ExerciseAlternative[] {
  const snapRaw = plan && typeof plan === 'object' ? (plan as any).inputSnapshot : undefined;
  const snap = snapRaw && typeof snapRaw === 'object' ? snapRaw : {};
  const merged: ExerciseAlternativeOptions = {};

  if (opts?.equipment !== undefined) merged.equipment = opts.equipment;
  else if (Array.isArray(snap.equipment)) merged.equipment = [...snap.equipment];

  if (opts?.injuries !== undefined) merged.injuries = opts.injuries;
  else if (Array.isArray(snap.injuries)) {
    merged.injuries = snap.injuries.map((x: any) => (x && typeof x === 'object' ? { ...x } : x));
  }

  if (opts?.excludedExercises !== undefined) merged.excludedExercises = opts.excludedExercises;
  else if (Array.isArray(snap.excludedExercises)) merged.excludedExercises = [...snap.excludedExercises];

  if (opts?.bodyweightCapability !== undefined) merged.bodyweightCapability = opts.bodyweightCapability;
  else if (snap.bodyweightCapability !== undefined && snap.bodyweightCapability !== null) {
    merged.bodyweightCapability = { ...snap.bodyweightCapability };
  }

  if (opts?.allowBodyweight !== undefined) merged.allowBodyweight = opts.allowBodyweight;
  if (opts?.max !== undefined) merged.max = opts.max;

  if (Object.values(merged).every((v) => v === undefined)) return suggestExerciseAlternatives(exercise);
  return suggestExerciseAlternatives(exercise, merged);
}

function parseFirstInt(raw: unknown, fallback: number): number {
  const m = String(raw ?? '').match(/\d+/);
  if (!m) return fallback;
  const n = parseInt(m[0], 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function findCycleExerciseSpec(
  template: SSCycleTemplate | undefined,
  id: string,
  week: number,
  day: number,
): SSExerciseSpec | undefined {
  if (!template) return undefined;
  const weeks = template.weeks || [];
  const sameWeek = weeks[week - 1];
  if (sameWeek) {
    const sameDay = sameWeek[day - 1];
    const dayHit = sameDay?.exercises?.find((e) => e.id === id);
    if (dayHit) return dayHit;
    for (const d of sameWeek) {
      const hit = d.exercises?.find((e) => e.id === id);
      if (hit) return hit;
    }
  }
  for (const wk of weeks) {
    for (const d of wk) {
      const hit = d.exercises?.find((e) => e.id === id);
      if (hit) return hit;
    }
  }
  return undefined;
}

/**
 * Заменить упражнение в плане по локации.
 * Возвращает новый план (вход не мутируется) либо ошибку.
 */
export function replaceExerciseInPlan(
  plan: StrengthSportPlan,
  loc: ExerciseLocation,
  replacement: ExerciseReplacement,
): ReplaceExerciseResult {
  const located = locateExercise(plan, loc);
  if (located.ambiguous) return { ok: false, warnings: [], error: ERROR_AMBIGUOUS };
  const found = located.found;
  if (!found) return { ok: false, warnings: [], error: ERROR_NOT_FOUND };

  const rep = replacement ?? ({} as ExerciseReplacement);
  const rid = String(rep.id ?? '').trim();
  const rname = String(rep.name ?? '').trim();
  if (!rid) return { ok: false, warnings: [], error: 'Не указан id нового упражнения' };
  if (!rname) return { ok: false, warnings: [], error: 'Не указано название нового упражнения' };
  const old = found.exercise;
  if (rid === old.id) {
    return { ok: false, warnings: [], error: 'Упражнение не изменилось: выбран тот же id' };
  }

  const nextGroup = typeof rep.group === 'string' && rep.group.trim() ? rep.group : old.group;
  const nextPattern = typeof rep.pattern === 'string' && rep.pattern.trim() ? rep.pattern : old.pattern;
  const nextRole: 'primary' | 'accessory' = rep.role === 'primary' || rep.role === 'accessory' ? rep.role : old.role;

  const warnings: string[] = [];
  let usedReplacedPm = false;
  let warnedMissingPm = false;
  let warnedNoPct = false;

  const wm = plan.workMax || {};
  const snapAny: any = (plan as any).inputSnapshot || {};
  const weekNumRaw = Number(found.week?.week ?? loc.week);
  const weekNum = Number.isFinite(weekNumRaw) ? weekNumRaw : 1;
  const dayNumRaw = Number(found.session?.day ?? loc.day);
  const dayNum = Number.isFinite(dayNumRaw) && dayNumRaw > 0 ? dayNumRaw : 1;
  const cycleId = typeof snapAny.cycleId === 'string' ? snapAny.cycleId : undefined;
  const faithfulCycle = !!cycleId && (snapAny.cycleMode == null || snapAny.cycleMode === 'faithful');
  const cycleTemplate = cycleId ? getSSCycleById(cycleId) : undefined;
  const cycleSpec = cycleId ? findCycleExerciseSpec(cycleTemplate, rid, weekNum, dayNum) : undefined;
  // Неизвестный id (нет в SS_EX_META) или bodyweight-упражнение не получают ПМ из
  // basePmFor: иначе неизвестный id унаследовал бы фолбэк backSquat.
  const templateBodyweight = !!cycleSpec?.bodyweight;
  const isBodyweightTarget = isBodyweightExerciseSS(rid) || templateBodyweight;
  const knownLift = Object.prototype.hasOwnProperty.call(SS_EX_META, rid) && !isBodyweightTarget;
  // В цикле явный ex.base из шаблона (при реальном ПМ ключа) — не placeholder.
  const templateBaseKey = cycleSpec?.base;
  const explicitTemplateBase = !!(templateBaseKey && Number((wm as any)[templateBaseKey]) > 0);
  const fb = knownLift ? (explicitTemplateBase ? null : basePmFallbackKey(rid, wm)) : null;
  const useRealPm = knownLift && fb == null;
  const snapWeeks = Number(snapAny.weeks);
  const planWeeks = Number(plan.weeks);
  const totalWeeks =
    Number.isFinite(snapWeeks) && snapWeeks > 0
      ? snapWeeks
      : Number.isFinite(planWeeks) && planWeeks > 0
        ? planWeeks
        : weekNum;
  // Вес нового упражнения — через единый резолвер builder:
  // builder: basePmFor × variantPmFactor × pmForWeek по inputSnapshot;
  // цикл: basePmFor (или ex.base × baseMult) × tmFactor, faithful — без прогрессии,
  // adapt — с pmForWeek. Плюс STRONG_FALLBACK_COEFF без спец-снарядов,
  // female-коэффициенты, gentleFactor травм и округление 2.5 кг — как у builder.
  const weightInput: any = {
    ...snapAny,
    weeks: totalWeeks,
    level: snapAny.level ?? plan.level,
    goal: snapAny.goal ?? plan.goal,
    workMax: wm,
  };
  const weightOpts = cycleId
    ? {
        cycle: true,
        faithful: faithfulCycle,
        tmFactor: cycleTemplate?.meta.tmFactor ?? 1,
        base: cycleSpec?.base,
        baseMult: cycleSpec?.baseMult,
      }
    : undefined;

  const oldWorkSets = Array.isArray(old.workSets) ? old.workSets : [];
  let sourceSets: StrengthSportSet[];
  if (oldWorkSets.length > 0) {
    sourceSets = oldWorkSets;
  } else {
    const oldSetsN = Number(old.sets);
    const count = Number.isFinite(oldSetsN) && oldSetsN > 0 ? Math.floor(oldSetsN) : 0;
    if (count > 0) {
      const reps = parseFirstInt(old.reps, 5);
      const oldPctRaw = (old as any).pct;
      const oldPct = typeof oldPctRaw === 'number' && Number.isFinite(oldPctRaw) ? oldPctRaw : 0;
      sourceSets = Array.from({ length: count }, () => ({
        reps,
        rir: old.rir,
        weight: old.weight,
        pct: oldPct,
      }));
    } else {
      sourceSets = [];
    }
  }

  const newWorkSets: StrengthSportSet[] = sourceSets.map((set) => {
    const s = set ?? ({} as StrengthSportSet);
    // dupLabel относится к DUP-волне старого упражнения — не наследуем.
    const { dupLabel: _oldDupLabel, ...sBase } = s as any;
    if (isBodyweightTarget) {
      // Bodyweight: снаряд не назначается — вес 0, чужой pct старого упражнения
      // очищен; ПМ/placeholder тут не при чём (предупреждения нет).
      const { pct: _oldPct, ...rest } = sBase;
      return { ...rest, weight: 0 } as StrengthSportSet;
    }
    const pct = typeof sBase.pct === 'number' && Number.isFinite(sBase.pct) ? sBase.pct : 0;
    if (pct > 0 && useRealPm) {
      const resolvedWeight = resolveStrengthSportWeight(rid, weightInput, pct / 100, weekNum, weightOpts);
      if (resolvedWeight > 0) {
        usedReplacedPm = true;
        return { ...sBase, weight: resolvedWeight } as StrengthSportSet;
      }
    }
    if (useRealPm && pct <= 0 && !warnedNoPct) {
      // P3 (волна 15): у исходного сета не было % ПМ (bodyweight/аксессуар без pct) —
      // вес не пересчитан (остаётся 0/прежним); честно предупреждаем, а не молчим.
      warnedNoPct = true;
      warnings.push('вес не пересчитан: у исходного сета не было % ПМ — задайте вес вручную');
    }
    if (pct > 0) {
      if (!warnedMissingPm) {
        warnedMissingPm = true;
        warnings.push(`ПМ для «${rname}» не найден (placeholder) — вес оставлен как был, проверьте вручную`);
      }
      // Вес оставлен (bodyweight/неизвестный id/placeholder) — чужой pct не сохраняем:
      // он относился к старому упражнению и врал бы в аудите/печати.
      const { pct: _oldPct, ...rest } = sBase;
      return rest as StrengthSportSet;
    }
    if (!(Number(sBase.weight) > 0)) {
      // pct при нулевом весе не сохраняем (он не имеет смысла без нагрузки).
      const { pct: _zeroPct, ...rest } = sBase;
      return rest as StrengthSportSet;
    }
    return { ...sBase } as StrengthSportSet;
  });

  if (nextPattern !== old.pattern) {
    warnings.push(`Замена на другой паттерн (${old.pattern} → ${nextPattern}) — проверьте распределение`);
  }
  if (nextRole !== old.role) {
    warnings.push(`Замена меняет роль (${old.role} → ${nextRole}) — проверьте баланс основная/аксессуар`);
  }

  // Вес упражнения = максимум по workSets (лестница 70/80/90 → 90, не первый сет).
  const oldWeight = typeof old.weight === 'number' && Number.isFinite(old.weight) ? old.weight : 0;
  const positiveWeights = newWorkSets.map((s) => Number(s?.weight)).filter((v) => Number.isFinite(v) && v > 0);
  const maxWeight = positiveWeights.length ? Math.max(...positiveWeights) : undefined;
  const firstWeightRaw = newWorkSets.length > 0 ? Number(newWorkSets[0]?.weight) : oldWeight;
  const fallbackWeight = Number.isFinite(firstWeightRaw) ? firstWeightRaw : oldWeight;
  const { warmupSets: _oldWarmupSets, comment: _oldComment, ...oldBase } = old;
  const newExercise: StrengthSportExercise = {
    ...oldBase,
    id: rid,
    name: rname,
    group: nextGroup,
    pattern: nextPattern,
    role: nextRole,
    sets: newWorkSets.length,
    workSets: newWorkSets,
    weight: isBodyweightTarget ? 0 : (maxWeight ?? fallbackWeight),
    // Классика/стронг-ивенты — как в builder (isOly || isStrong), а не наследуем старый флаг.
    isCompetitionLift: isOly(rid) || isStrong(rid),
  };
  // sets/reps/rir/weight обязаны совпадать с фактическими workSets (та же логика, что агрегаты).
  syncExerciseFromSets(newExercise);

  const newSession = {
    ...found.session,
    exercises: found.session.exercises.map((e, i) => (i === found.exerciseIndex ? newExercise : e)),
  };
  const newWeek = {
    ...found.week,
    sessions: found.week.sessions.map((s, i) => (i === found.sessionIndex ? newSession : s)),
  };
  // Недельные суммы обязаны следовать за новыми workSets (вес/тоннаж замены).
  recomputeWeekTotals(newWeek);
  const newWeeksData = plan.weeksData.map((w, i) => (i === found.weekIndex ? newWeek : w));
  const newPlan: StrengthSportPlan = { ...plan, weeksData: newWeeksData };
  // Волна 21 (B-8): успешная ручная замена делает снимок buildWarnings устаревшим
  // (ошибки/no-op выше возвращаются раньше и вход не помечают).
  newPlan.buildWarningsStale = true;

  return {
    ok: true,
    plan: newPlan,
    warnings,
    pmBasis: usedReplacedPm ? 'replaced_pm' : 'kept',
  };
}
