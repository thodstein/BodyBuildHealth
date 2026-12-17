/**
 * strength-sport-sm-cue-pack.engine.ts — Cue/Drill Pack стронга (Волна 7).
 *
 * «Ошибка → причина → cue → дриллы» по всем 18 тегам ошибок стронга (SM_ERROR_TAG_RU)
 * + 16 фазовых гайдов (по одному на каждую SM_BIOMECH-фазу) и отдельный
 * conditioning-блок (allSMCondSessions). Контент выводится из уже существующих источников
 * приложения:
 *  - SM_CORRECTIVES (96 записей: protocol/cues/errors/causes/source) —
 *    strength-sport-sm-corrective.engine.ts;
 *  - SM_BIOMECH (16 фаз: loadCues/biomechanicalReason/corrections/references) —
 *    strength-sport-sm-biomechanics.engine.ts;
 *  - SM_TAG_PHASES, SM_ERROR_TAG_RU, SM_WEAK_CAUSE_LABELS.
 *
 * Новых чисел, процентов и PMID здесь нет: все дозы/проценты/темпы берутся
 * из protocol соответствующих коррекций, формулировки — из cues/loadCues/errors
 * и биомеханики. Это методический/экспертный ориентир, не медицинская рекомендация.
 * Пак отдельный от CUE_LIBRARY (6 strongman-записей не дублируются).
 *
 * Чистый движок, без DOM/storage; источники не мутируются.
 */

import {
  SM_CORRECTIVES,
  SM_ERROR_TAG_RU,
  SM_TAG_PHASES,
  type SMErrorTag,
  type SMCorrective,
} from './strength-sport-sm-corrective.engine';
import { SM_BIOMECH, type SMWeakPoint } from './strength-sport-sm-biomechanics.engine';
import { SM_WEAK_CAUSE_LABELS } from './strength-sport-sm-weak-cause.engine';
import { SM_COND_LABELS, allSMCondSessions } from './strength-sport-sm-conditioning.engine';

export type SmCuePackEvidence = 'expert' | 'heuristic';

export interface SmCuePackEntry {
  id: string;
  /** Ключ SM_ERROR_TAG_RU. */
  tag: string;
  label: string;
  /** Группы/ивенты, к которым относится ошибка (человекочитаемые метки). */
  events: string[];
  /** SMWeakPoint id фаз из SM_TAG_PHASES. */
  phases: string[];
  /** Кратко из causes коррекций + биомеханики. */
  cause: string;
  /** Главный cue из cues коррекций / SM_BIOMECH.loadCues. */
  cue: string;
  /** 2–4 дрилла/протокола из SM_CORRECTIVES (без новых чисел). */
  drills: string[];
  /** Реальные id записей SM_CORRECTIVES. */
  correctiveIds: string[];
  source: string;
  evidence: SmCuePackEvidence;
}

export interface SmEventCueGuide {
  id: string;
  /** Фаза SM_BIOMECH, к которой относится гайд (одна фаза на гайд). */
  phase: SMWeakPoint;
  event: string;
  title: string;
  /** Биомеханическое обоснование фаз (SM_BIOMECH.biomechanicalReason). */
  why: string;
  cues: string[];
  mistakes: string[];
  drills: string[];
  source: string;
}

/** Оговорка для копирования/печати (smCuePackAsText). */
export const SM_CUE_PACK_CAVEAT =
  'методический ориентир; cue/дриллы из коррекций и биомеханики приложения; не медицинская рекомендация';

/** Оговорка для UI-карточки. */
export const SM_CUE_PACK_DISCLAIMER =
  'Образовательный методический ориентир по коррекциям/биомеханике приложения; не медицинская рекомендация; при боли — остановиться и обратиться к специалисту.';

export const SM_CUE_PACK_EVIDENCE_RU: Record<SmCuePackEvidence, string> = {
  expert: 'экспертное/методическое правило',
  heuristic: 'эвристика/фазовое сопоставление',
};

/** Группы ивентов по фазам (из SM_WEAKPOINT_BY_EVENT и текстов коррекций). */
const PHASE_EVENTS: Record<SMWeakPoint, string[]> = {
  log_dip: ['Лог (log)', 'Аксель (axle)'],
  log_drive: ['Лог (log)', 'Аксель (axle)'],
  log_lockout: ['Лог (log)', 'Аксель (axle)', 'Цирк-гантель (circus_db)'],
  log_clean: ['Лог (log)', 'Аксель (axle)'],
  yoke_pickup: ['Йок (yoke)'],
  yoke_walk: ['Йок (yoke)', 'Рама (frame)'],
  yoke_turn: ['Йок (yoke)'],
  farmers_pickup: ['Фермер (farmers)'],
  farmers_carry: ['Фермер (farmers)', 'Рама (frame)'],
  farmers_grip: ['Фермер (farmers)', 'Хват (grip)'],
  stone_off_floor: ['Камень (stone)'],
  stone_lap: ['Камень (stone)', 'Мешок (sandbag)'],
  stone_load: ['Камень (stone)', 'Мешок (sandbag)'],
  grip_support: ['Хват (grip)', 'Аксель (axle)'],
  core_brace: ['Кор (brace)'],
  conditioning: ['Медли (conditioning)', 'Покрышка (tire)', 'Сани (sled)'],
};

interface SmCuePackSeed {
  correctiveIds: string[];
  /** Cue дословно из выбранной коррекции (cues[]) или SM_BIOMECH[phase].loadCues. */
  cue: string;
  extraEvents?: string[];
  evidence?: SmCuePackEvidence;
}

/**
 * Выборки коррекций под каждый тег ошибки (id существуют в SM_CORRECTIVES,
 * фаза каждой записи входит в SM_TAG_PHASES[tag] — проверяется тестом).
 */
const SM_CUE_PACK_SEEDS: Record<SMErrorTag, SmCuePackSeed> = {
  dip_forward: {
    correctiveIds: ['sm_log_dip_tech', 'sm_log_dip_stab', 'sm_log_dip_strength'],
    cue: 'Ребра вниз, локти вперёд',
  },
  dip_deep: {
    correctiveIds: ['sm_log_dip_tech', 'sm_log_dip_volume', 'sm_log_dip_stab'],
    cue: 'Глубина — ладонь (10 см), не бедро',
  },
  slow_dip: {
    correctiveIds: ['sm_log_dip_tech', 'sm_log_dip_strength', 'sm_log_dip_volume'],
    cue: 'Контроль 10 см + взрыв, лог высоко на груди, локти вперёд.',
  },
  rack_collapse: {
    correctiveIds: ['sm_log_drive_stab', 'sm_log_drive_tech', 'sm_log_lockout_tech'],
    cue: 'Грудь вверх, лопатки сведены',
  },
  drive_legs_off: {
    correctiveIds: ['sm_log_drive_tech', 'sm_log_drive_strength', 'sm_log_drive_volume'],
    cue: '«Ноги в пол — лог в потолок»',
  },
  lockout_forward: {
    correctiveIds: ['sm_log_lockout_tech', 'sm_log_lockout_strength', 'sm_log_lockout_stab'],
    cue: 'Голова назад, пока лог не встал',
  },
  clean_curl: {
    correctiveIds: ['sm_log_clean_tech', 'sm_log_clean_stab', 'sm_log_clean_strength'],
    cue: 'Руки-канаты, трицепс напряжён',
  },
  pickup_round: {
    correctiveIds: [
      'sm_yoke_pickup_tech',
      'sm_farmers_pickup_tech',
      'sm_stone_off_floor_tech',
      'sm_yoke_pickup_techvol',
    ],
    cue: 'Спина одной линией',
  },
  sway: {
    correctiveIds: ['sm_yoke_walk_tech', 'sm_yoke_walk_stab', 'sm_farmers_carry_tech', 'sm_farmers_carry_stab'],
    cue: 'Малые быстрые шаги',
  },
  turn_wide: {
    correctiveIds: ['sm_yoke_turn_tech', 'sm_yoke_turn_techmob', 'sm_yoke_turn_strength'],
    cue: 'Топчись мелко, не шагай широко',
  },
  turn_drop: {
    correctiveIds: ['sm_yoke_turn_tech', 'sm_yoke_turn_stab', 'sm_yoke_turn_strfat'],
    cue: 'Держи воздух весь разворот',
    evidence: 'heuristic',
  },
  grip_slip: {
    correctiveIds: ['sm_farmers_grip_tech', 'sm_farmers_grip_strength', 'sm_grip_support_tech', 'sm_grip_support_axle'],
    cue: 'Кисть — продолжение предплечья',
  },
  lap_skip: {
    correctiveIds: ['sm_stone_lap_tech', 'sm_stone_lap_strength', 'sm_stone_lap_stab'],
    cue: '2 секунды на коленях — считай вслух',
  },
  lap_slow: {
    correctiveIds: ['sm_stone_lap_tech', 'sm_stone_lap_mob', 'sm_stone_lap_volstr'],
    cue: 'Обхват снизу, камень высоко на грудь',
  },
  stone_arms: {
    correctiveIds: [
      'sm_stone_off_floor_tech',
      'sm_stone_off_floor_strength',
      'sm_stone_load_tech',
      'sm_stone_load_sandbag',
    ],
    cue: 'Руки прямые весь отрыв',
  },
  pop_fail: {
    correctiveIds: ['sm_stone_load_tech', 'sm_stone_load_strength', 'sm_stone_load_stab', 'sm_stone_load_sandbag'],
    cue: 'Бёдра → носки → руки вверх (волна)',
    extraEvents: ['Покрышка (tire)'],
    evidence: 'heuristic',
  },
  asym_carry: {
    correctiveIds: ['sm_farmers_grip_stab', 'sm_farmers_carry_stab', 'sm_farmers_carry_tech', 'sm_farmers_grip_tech'],
    cue: 'Замеряй каждую сторону отдельно',
  },
  brace_soft: {
    correctiveIds: ['sm_core_brace_tech', 'sm_core_brace_strength', 'sm_core_brace_stab', 'sm_yoke_pickup_tech'],
    cue: 'Воздух в живот + бока + поясницу',
  },
};

function uniq<T>(items: T[]): T[] {
  return Array.from(new Set(items));
}

function lowerFirst(text: string): string {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

function correctiveProtocolShort(c: SMCorrective): string {
  return `${c.protocol.sets}×${c.protocol.reps} @${c.protocol.pct}% (${c.protocol.tempo})`;
}

function drillFromCorrective(c: SMCorrective): string {
  return `${c.target}: ${correctiveProtocolShort(c)} — ${c.cues[0]}`;
}

function correctiveById(id: string): SMCorrective {
  const hit = SM_CORRECTIVES.find((c) => c.id === id);
  if (!hit) throw new Error(`sm-cue-pack: неизвестная коррекция ${id}`);
  return hit;
}

function buildEntry(tag: SMErrorTag, seed: SmCuePackSeed): SmCuePackEntry {
  if (!seed) throw new Error(`sm-cue-pack: нет seed для тега ${tag}`);
  const phases = [...SM_TAG_PHASES[tag]];
  const selected = seed.correctiveIds.map(correctiveById);
  const events = uniq([...phases.flatMap((p) => PHASE_EVENTS[p] ?? []), ...(seed.extraEvents ?? [])]);
  const primary = selected[0];
  const causeLabels = uniq(primary ? primary.causes : [])
    .map((c) => lowerFirst(SM_WEAK_CAUSE_LABELS[c] ?? String(c)))
    .join(', ');
  const primaryPhase = phases[0];
  const reason = primaryPhase ? (SM_BIOMECH[primaryPhase]?.biomechanicalReason ?? '') : '';
  const cause = `${causeLabels}. ${reason}`.trim();
  const drills = selected.map(drillFromCorrective);
  const external = uniq(selected.map((c) => c.source)).join('; ');
  const source = `sm-corrective.engine.ts: ${selected.map((c) => c.id).join(', ')}; sm-biomechanics.engine.ts: ${phases.join(', ')}; методики: ${external}`;
  return {
    id: `sm_cue_${tag}`,
    tag,
    label: SM_ERROR_TAG_RU[tag],
    events,
    phases,
    cause,
    cue: seed.cue,
    drills,
    correctiveIds: [...selected.map((c) => c.id)],
    source,
    evidence: seed.evidence ?? 'expert',
  };
}

/** 18 записей cue-пака (по одной на каждый ключ SM_ERROR_TAG_RU, стабильный порядок). */
export const SM_CUE_PACK: readonly SmCuePackEntry[] = Object.freeze(
  (Object.keys(SM_ERROR_TAG_RU) as SMErrorTag[]).map((tag) => buildEntry(tag, SM_CUE_PACK_SEEDS[tag])),
);

interface SmEventCueGuideSeed {
  id: string;
  phase: SMWeakPoint;
  event: string;
  title: string;
  correctiveIds: string[];
}

/** 16 фазовых гайдов — ровно по одному на каждую фазу SM_BIOMECH (порядок фаз). */
const SM_EVENT_GUIDE_SEEDS: SmEventCueGuideSeed[] = [
  {
    id: 'phase_log_dip',
    phase: 'log_dip',
    event: 'Лог (log), Аксель (axle)',
    title: 'Лог: dip — глубина подседа и жёсткий кор',
    correctiveIds: ['sm_log_dip_tech', 'sm_log_dip_strength', 'sm_log_dip_stab'],
  },
  {
    id: 'phase_log_drive',
    phase: 'log_drive',
    event: 'Лог (log), Аксель (axle)',
    title: 'Лог: drive — толчок ногами от груди',
    correctiveIds: ['sm_log_drive_tech', 'sm_log_drive_strength', 'sm_log_drive_stab'],
  },
  {
    id: 'phase_log_lockout',
    phase: 'log_lockout',
    event: 'Лог (log), Аксель (axle), Цирк-гантель (circus_db)',
    title: 'Лог: lockout — фиксация над головой и цирк-гантель',
    correctiveIds: ['sm_log_lockout_tech', 'sm_log_lockout_strength', 'sm_log_lockout_stab', 'sm_log_lockout_circus'],
  },
  {
    id: 'phase_log_clean',
    phase: 'log_clean',
    event: 'Лог (log), Аксель (axle)',
    title: 'Лог: clean — съём на грудь',
    correctiveIds: ['sm_log_clean_tech', 'sm_log_clean_strength', 'sm_log_clean_stab'],
  },
  {
    id: 'phase_yoke_pickup',
    phase: 'yoke_pickup',
    event: 'Йок (yoke)',
    title: 'Йок: съём (pickup) — brace 2с и вертикальный съём',
    correctiveIds: ['sm_yoke_pickup_tech', 'sm_yoke_pickup_strength', 'sm_yoke_pickup_stab', 'sm_yoke_pickup_techvol'],
  },
  {
    id: 'phase_yoke_walk',
    phase: 'yoke_walk',
    event: 'Йок (yoke), Рама (frame)',
    title: 'Йок: ходьба — короткий шаг и вертикаль',
    correctiveIds: ['sm_yoke_walk_tech', 'sm_yoke_walk_strength', 'sm_yoke_walk_stab', 'sm_yoke_walk_zercher'],
  },
  {
    id: 'phase_yoke_turn',
    phase: 'yoke_turn',
    event: 'Йок (yoke)',
    title: 'Йок: разворот 180° — контроль оси',
    correctiveIds: ['sm_yoke_turn_tech', 'sm_yoke_turn_strength', 'sm_yoke_turn_stab', 'sm_yoke_turn_techmob'],
  },
  {
    id: 'phase_farmers_pickup',
    phase: 'farmers_pickup',
    event: 'Фермер (farmers)',
    title: 'Фермер: съём (pickup) без рывка',
    correctiveIds: ['sm_farmers_pickup_tech', 'sm_farmers_pickup_strength', 'sm_farmers_pickup_stab'],
  },
  {
    id: 'phase_farmers_carry',
    phase: 'farmers_carry',
    event: 'Фермер (farmers), Рама (frame)',
    title: 'Фермер: переноска — темп, осанка, рама',
    correctiveIds: [
      'sm_farmers_carry_tech',
      'sm_farmers_carry_strength',
      'sm_farmers_carry_stab',
      'sm_farmers_carry_frame',
    ],
  },
  {
    id: 'phase_farmers_grip',
    phase: 'farmers_grip',
    event: 'Фермер (farmers), Хват (grip)',
    title: 'Фермер: хват-лимитер',
    correctiveIds: ['sm_farmers_grip_tech', 'sm_farmers_grip_strength', 'sm_farmers_grip_stab'],
  },
  {
    id: 'phase_stone_off_floor',
    phase: 'stone_off_floor',
    event: 'Камень (stone)',
    title: 'Камень: съём с пола — hips + arms',
    correctiveIds: ['sm_stone_off_floor_tech', 'sm_stone_off_floor_strength', 'sm_stone_off_floor_stab'],
  },
  {
    id: 'phase_stone_lap',
    phase: 'stone_lap',
    event: 'Камень (stone), Мешок (sandbag), Хусафелл (husafell)',
    title: 'Камень: lap 2с и хусафелл-переноска',
    correctiveIds: ['sm_stone_lap_tech', 'sm_stone_lap_strength', 'sm_stone_lap_stab', 'sm_stone_lap_husafell'],
  },
  {
    id: 'phase_stone_load',
    phase: 'stone_load',
    event: 'Камень (stone), Мешок (sandbag)',
    title: 'Камень: загрузка на платформу / мешок',
    correctiveIds: ['sm_stone_load_tech', 'sm_stone_load_strength', 'sm_stone_load_stab', 'sm_stone_load_sandbag'],
  },
  {
    id: 'phase_grip_support',
    phase: 'grip_support',
    event: 'Хват (grip), Аксель (axle)',
    title: 'Хват: статическая поддержка и аксель-удержание',
    correctiveIds: ['sm_grip_support_tech', 'sm_grip_support_strength', 'sm_grip_support_stab', 'sm_grip_support_axle'],
  },
  {
    id: 'phase_core_brace',
    phase: 'core_brace',
    event: 'Кор (brace)',
    title: 'Кор: brace под нагрузкой',
    correctiveIds: ['sm_core_brace_tech', 'sm_core_brace_strength', 'sm_core_brace_stab'],
  },
  {
    id: 'phase_conditioning',
    phase: 'conditioning',
    event: 'Медли (conditioning), Покрышка (tire), Сани (sled)',
    title: 'Кондиция: alactic / lactic / aerobic и покрышка',
    correctiveIds: [
      'sm_conditioning_tech',
      'sm_conditioning_strength',
      'sm_conditioning_stab',
      'sm_conditioning_tyre_tech',
      'sm_conditioning_tyre_strength',
    ],
  },
];

function pickMistakes(selected: SMCorrective[]): string[] {
  const firsts = uniq(selected.map((c) => c.errors[0]).filter(Boolean));
  const rest = uniq(selected.flatMap((c) => c.errors.slice(1))).filter((e) => !firsts.includes(e));
  return [...firsts, ...rest].slice(0, 5);
}

function buildGuide(seed: SmEventCueGuideSeed): SmEventCueGuide {
  const selected = seed.correctiveIds.map(correctiveById);
  const phases: SMWeakPoint[] = [seed.phase];
  const cues = uniq([SM_BIOMECH[seed.phase]?.loadCues, ...selected.map((c) => c.cues[0])].filter(Boolean)).slice(0, 5);
  const mistakes = pickMistakes(selected);
  const protocolDrills = selected.map((c) => `${c.target}: ${correctiveProtocolShort(c)}`);
  const biomechDrills = phases.flatMap((p) => SM_BIOMECH[p]?.corrections ?? []);
  const drills = uniq([...protocolDrills.slice(0, 3), ...biomechDrills, ...protocolDrills.slice(3)]).slice(0, 5);
  const refs = uniq(phases.flatMap((p) => SM_BIOMECH[p]?.references ?? [])).join('; ');
  const why = uniq(phases.map((p) => SM_BIOMECH[p]?.biomechanicalReason).filter(Boolean)).join(' ');
  const source = `sm-biomechanics.engine.ts: ${phases.join(', ')} (loadCues, biomechanicalReason, corrections; внешние: ${refs}); sm-corrective.engine.ts: ${selected.map((c) => c.id).join(', ')}`;
  return {
    id: seed.id,
    phase: seed.phase,
    event: seed.event,
    title: seed.title,
    why,
    cues,
    mistakes,
    drills,
    source,
  };
}

/** 16 фазовых гайдов (по одному на каждую SM_BIOMECH-фазу + протоколы SM_CORRECTIVES). */
export const SM_CUE_PACK_EVENT_GUIDES: readonly SmEventCueGuide[] = Object.freeze(SM_EVENT_GUIDE_SEEDS.map(buildGuide));

/** Псевдоним имени из постановки (тот же массив). */
export const SM_EVENT_CUE_GUIDES: readonly SmEventCueGuide[] = SM_CUE_PACK_EVENT_GUIDES;

export interface SmConditioningGoalGuide {
  id: string;
  label: string;
  modality: string;
  protocol: string;
  hrZone: string;
  note: string;
}

export interface SmConditioningPack {
  id: 'conditioning_block';
  title: string;
  goals: SmConditioningGoalGuide[];
  cues: string[];
  mistakes: string[];
  drills: string[];
  source: string;
}

const CONDITIONING_CORRECTIVE_IDS = [
  'sm_conditioning_tech',
  'sm_conditioning_strength',
  'sm_conditioning_stab',
  'sm_conditioning_tyre_tech',
  'sm_conditioning_tyre_strength',
];

function buildConditioningPack(): SmConditioningPack {
  const selected = CONDITIONING_CORRECTIVE_IDS.map(correctiveById);
  const goals = allSMCondSessions().map((s) => ({
    id: s.goal,
    label: SM_COND_LABELS[s.goal],
    modality: s.modality,
    protocol: `${s.sets}×${s.work} / ${s.rest}`,
    hrZone: s.hrZone,
    note: s.note,
  }));
  const cues = uniq([
    ...(SM_BIOMECH.conditioning?.loadCues ?? []),
    ...selected.map((c) => c.cues[0]).filter(Boolean),
  ]).slice(0, 5);
  const mistakes = pickMistakes(selected);
  const protocolDrills = selected.map((c) => `${c.target}: ${correctiveProtocolShort(c)}`);
  const biomechDrills = SM_BIOMECH.conditioning?.corrections ?? [];
  const drills = uniq([...protocolDrills, ...biomechDrills]).slice(0, 8);
  const source = `sm-biomechanics.engine.ts: conditioning (loadCues, corrections); sm-corrective.engine.ts: ${selected.map((c) => c.id).join(', ')}; sm-conditioning.engine.ts (allSMCondSessions)`;
  return {
    id: 'conditioning_block',
    title: 'Кондиция стронга: три энергосистемы (alactic / lactic / aerobic)',
    goals,
    cues,
    mistakes,
    drills,
    source,
  };
}

/** Conditioning-блок (цели/протоколы allSMCondSessions + коррекции/биомеханика фазы conditioning). */
export const SM_CUE_PACK_CONDITIONING: SmConditioningPack = Object.freeze(buildConditioningPack());

const BY_TAG: Map<string, SmCuePackEntry> = new Map(
  SM_CUE_PACK.map((entry) => [String(entry.tag).toLowerCase(), entry]),
);

/** Запись cue-пака по ключу тега (null для пустого/неизвестного). */
export function getSmCuePackEntry(tag: string | null | undefined): SmCuePackEntry | null {
  if (tag == null) return null;
  const key = String(tag).trim().toLowerCase();
  if (!key) return null;
  return BY_TAG.get(key) ?? null;
}

function normalizeSmText(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е');
}

function queryTokens(query: string): string[] {
  return normalizeSmText(query)
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Простая совместимость с англ. мн.ч. (braces → brace), без стемминга русского. */
function tokenMatches(hay: string, token: string): boolean {
  if (hay.includes(token)) return true;
  return token.length >= 4 && token.endsWith('s') && hay.includes(token.slice(0, -1));
}

function matchesTokens(hay: string, tokens: string[]): boolean {
  return tokens.length > 0 && tokens.every((t) => tokenMatches(hay, t));
}

function entryHaystack(entry: SmCuePackEntry): string {
  return normalizeSmText(
    [entry.tag, entry.label, entry.cause, entry.cue, ...entry.drills, ...entry.events, ...entry.phases].join(' \n '),
  );
}

function guideHaystack(guide: SmEventCueGuide): string {
  return normalizeSmText(
    [guide.id, guide.event, guide.title, ...guide.cues, ...guide.mistakes, ...guide.drills, guide.source].join(' \n '),
  );
}

/**
 * Поиск по cue-паку: case-insensitive, ё→е, AND по словам; поля
 * tag/label/cause/cue/drills/events/phases. Пустой запрос → [].
 */
export function searchSmCuePack(query: string, opts: { limit?: number } = {}): SmCuePackEntry[] {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return [];
  const out = SM_CUE_PACK.filter((entry) => matchesTokens(entryHaystack(entry), tokens));
  const lim = opts.limit;
  if (lim != null && Number.isFinite(lim)) return out.slice(0, Math.max(0, Math.floor(lim)));
  return out;
}

function condHaystack(pack: SmConditioningPack): string {
  return normalizeSmText(
    [
      pack.id,
      pack.title,
      ...pack.goals.flatMap((g) => [g.id, g.label, g.modality, g.protocol, g.hrZone, g.note]),
      ...pack.cues,
      ...pack.mistakes,
      ...pack.drills,
      pack.source,
    ].join(' \n '),
  );
}

/** Поиск по conditioning-блоку (те же правила нормализации/AND; пустой запрос → []). */
export function searchSmCuePackConditioning(query: string, opts: { limit?: number } = {}): SmConditioningPack[] {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return [];
  const out = [SM_CUE_PACK_CONDITIONING].filter((p) => matchesTokens(condHaystack(p), tokens));
  const lim = opts.limit;
  if (lim != null && Number.isFinite(lim)) return out.slice(0, Math.max(0, Math.floor(lim)));
  return out;
}

/** Поиск по ивент-фазовым гайдам (те же правила нормализации/AND, что и у записей). */
export function searchSmCuePackEventGuides(query: string, opts: { limit?: number } = {}): SmEventCueGuide[] {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return [];
  const out = SM_CUE_PACK_EVENT_GUIDES.filter((guide) => matchesTokens(guideHaystack(guide), tokens));
  const lim = opts.limit;
  if (lim != null && Number.isFinite(lim)) return out.slice(0, Math.max(0, Math.floor(lim)));
  return out;
}

/** Текст записи для копирования/печати; пустая строка для неизвестного тега. */
export function smCuePackAsText(entryOrTag: SmCuePackEntry | string | null | undefined): string {
  const entry = typeof entryOrTag === 'string' ? getSmCuePackEntry(entryOrTag) : (entryOrTag ?? null);
  if (!entry) return '';
  return [
    `Ошибка: ${entry.label} [${entry.tag}]`,
    `Ивенты: ${entry.events.join(', ')} · Фазы: ${entry.phases.join(', ')}`,
    `Причина: ${entry.cause}`,
    `Cue: ${entry.cue}`,
    `Дриллы: ${entry.drills.join('; ')}`,
    `Коррекции: ${entry.correctiveIds.join(', ')}`,
    `Источник: ${entry.source}`,
    `Уровень: ${SM_CUE_PACK_EVIDENCE_RU[entry.evidence] ?? entry.evidence}`,
    `Оговорка: ${SM_CUE_PACK_CAVEAT}.`,
  ].join('\n');
}

/** Текст фазового гайда для копирования/печати; пустая строка для null/undefined. */
export function smCuePackEventGuideAsText(guide: SmEventCueGuide | null | undefined): string {
  if (!guide || typeof guide !== 'object') return '';
  return [
    `${guide.title} [${guide.id}]`,
    `Ивент: ${guide.event} · Фаза: ${guide.phase}`,
    `Биомеханика: ${guide.why}`,
    'Cue:',
    ...guide.cues.map((cue) => `- ${cue}`),
    'Ошибки:',
    ...guide.mistakes.map((mistake) => `- ${mistake}`),
    'Дриллы:',
    ...guide.drills.map((drill) => `- ${drill}`),
    `Источник: ${guide.source}`,
    `Оговорка: ${SM_CUE_PACK_CAVEAT}.`,
    SM_CUE_PACK_DISCLAIMER,
  ].join('\n');
}

/** Текст всего conditioning-блока для копирования/печати; пустая строка для null/undefined. */
export function smCuePackConditioningAsText(pack: SmConditioningPack | null | undefined): string {
  if (!pack || typeof pack !== 'object') return '';
  const lines: string[] = [pack.title, ''];
  for (const goal of pack.goals) {
    lines.push(`${goal.label} [${goal.id}]`);
    lines.push(`Модальность: ${goal.modality}`);
    lines.push(`Протокол: ${goal.protocol} · Зона: ${goal.hrZone}`);
    lines.push(goal.note);
    lines.push('');
  }
  lines.push('Cue:');
  for (const cue of pack.cues) lines.push(`- ${cue}`);
  lines.push('');
  lines.push('Ошибки:');
  for (const mistake of pack.mistakes) lines.push(`- ${mistake}`);
  lines.push('');
  lines.push('Дриллы:');
  for (const drill of pack.drills) lines.push(`- ${drill}`);
  lines.push('');
  lines.push(`Источник: ${pack.source}`);
  lines.push(`Оговорка: ${SM_CUE_PACK_CAVEAT}.`);
  lines.push(SM_CUE_PACK_DISCLAIMER);
  return lines.join('\n');
}

/**
 * Текст одной цели conditioning-блока (id: alactic / lactic / aerobic)
 * для копирования/печати; пустая строка для null/undefined/неизвестной цели.
 */
export function smCuePackConditioningGoalAsText(
  pack: SmConditioningPack | null | undefined,
  goalId: string | null | undefined,
): string {
  if (!pack || typeof pack !== 'object' || goalId == null) return '';
  const key = String(goalId).trim().toLowerCase();
  if (!key) return '';
  const goal = pack.goals.find((g) => String(g.id).toLowerCase() === key);
  if (!goal) return '';
  return [
    `${pack.title} — ${goal.label} [${goal.id}]`,
    `Модальность: ${goal.modality}`,
    `Протокол: ${goal.protocol} · Зона: ${goal.hrZone}`,
    goal.note,
    `Cue: ${pack.cues.join('; ')}`,
    `Ошибки: ${pack.mistakes.join('; ')}`,
    `Дриллы: ${pack.drills.join('; ')}`,
    `Источник: ${pack.source}`,
    `Оговорка: ${SM_CUE_PACK_CAVEAT}.`,
    SM_CUE_PACK_DISCLAIMER,
  ].join('\n');
}
