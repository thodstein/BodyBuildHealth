/**
 * strength-sport-exercise-instructions.engine.ts — пошаговая техника, cue, ошибки,
 * инвентарь и альтернативы для упражнений ТА/стронга (паритет с BB-Auto:
 * у ББ есть bb-exercise-instructions.engine.ts, у нас — карточка техники).
 *
 * Источники — только существующие методические записи репозитория:
 *  - SS_EX_META / SS_TECHNIQUE (strength-sport-pool.engine.ts);
 *  - exercise-why (what/why/technique/mistakes, strength-sport-exercise-why.ts);
 *  - CUE_LIBRARY / listCuesForLift (strength-sport-cue-library.engine.ts).
 *
 * Новых PMID/исследований здесь нет: уровень — экспертное/методическое правило
 * (РКИ по технике в соревновательной ТА нет). Чистый движок, без UI/storage.
 */
import { SS_EX_META, SS_TECHNIQUE, getExerciseMeta, isStrong } from './strength-sport-pool.engine';
import { exerciseWhy, exerciseWhyIds, type ExerciseWhy } from './strength-sport-exercise-why';
import { listCuesForLift, type CueEntry, type CueLift } from './strength-sport-cue-library.engine';
import { evidenceTagText, type StrengthSportEvidenceTag } from './strength-sport-evidence';

export interface SSExerciseInstruction {
  exerciseId: string;
  name: string;
  pattern: string;
  group: string;
  /** Пошаговая техника (≥2 шагов для известных id). */
  steps: string[];
  /** Короткие cue на выполнение (≥1). */
  cues: string[];
  /** Типичные ошибки (≥1). */
  mistakes: string[];
  /** Общий инвентарь по паттерну/группе (без выдуманных характеристик). */
  equipment: string[];
  /** Названия других id того же паттерна/группы из SS_EX_META. */
  alternatives: string[];
  /** Общие «проверьте с тренером»/техника-ориентир. */
  safety?: string[];
  source: 'ss-meta' | 'methodology' | 'generic';
  sourceNote: string;
  evidence: StrengthSportEvidenceTag;
}

type PoolMeta = { name: string; group: string; pattern: string };
const META = SS_EX_META as Record<string, PoolMeta>;
const TECHNIQUE = SS_TECHNIQUE as Record<string, string>;

const KNOWN_IDS: string[] = Array.from(new Set([...Object.keys(SS_EX_META), ...exerciseWhyIds()])).sort();
const KNOWN_SET = new Set(KNOWN_IDS);

const KNOWN_SOURCE_NOTE =
  'Методика приложения: SS_TECHNIQUE / exercise-why / cue-library (репозиторий); экспертный уровень, РКИ в соревновательной ТА нет';
const GENERIC_SOURCE_NOTE = 'нет данных каталога — общий ориентир';
const SAFETY_NOTE = [
  'Техника — ориентир; сложные движения разучивайте с тренером. При боли — остановитесь и обратитесь к врачу.',
];

const KNOWN_EVIDENCE: StrengthSportEvidenceTag = {
  source: 'Методика приложения: SS_TECHNIQUE/exercise-why/cue-library (репозиторий)',
  design: 'методическое правило (экспертное; РКИ в соревновательной ТА нет)',
  level: 'expert',
  note: 'ориентир и подсказка, не диагноз; при боли — к тренеру/врачу',
};

const GENERIC_EVIDENCE: StrengthSportEvidenceTag = {
  source: 'Общий ориентир приложения (методика ТА/стронг, экспертный уровень; РКИ нет)',
  design: 'нет данных каталога — общий ориентир по паттерну',
  level: 'heuristic',
  note: 'ориентир и подсказка, не диагноз; при боли — к тренеру/врачу',
};

const GENERIC_STEPS: Record<string, string[]> = {
  squat: [
    'Поставьте стопы устойчиво, носки слегка наружу',
    'Опуститесь под контролем, сохраняя нейтраль корпуса',
    'Встаньте, толкаясь всей стопой',
  ],
  hinge: [
    'Зафиксируйте нейтральную спину и натяг перед стартом',
    'Ведите снаряд близко к телу, таз — шарнир',
    'Завершите движение полным разгибанием без переразгиба',
  ],
  carry: [
    'Возьмите снаряд с brace и ровной спиной',
    'Идите короткими контролируемыми шагами, кор напряжён',
    'Финишируйте без потери темпа и положения корпуса',
  ],
  vertical_push: [
    'Стойте устойчиво, кор напряжён, рёбра вниз',
    'Вытолкните снаряд вверх ногами и корпусом',
    'Зафиксируйте над головой с прямыми локтями',
  ],
  horizontal_push: [
    'Сведите лопатки и удерживайте корпус жёстким',
    'Опустите снаряд под контролем к груди',
    'Выжмите вверх без отбива и потери позиции',
  ],
  horizontal_pull: [
    'Зафиксируйте корпус и нейтральную спину',
    'Тяните снаряд к корпусу локтями, сводя лопатки',
    'Верните под контролем, сохраняя напряжение',
  ],
  vertical_pull: [
    'Возьмитесь за перекладину, корпус жёсткий',
    'Тянитесь грудью вверх без раскачки',
    'Опуститесь под контролем до полного выпрямления',
  ],
  lunge: [
    'Примите устойчивое положение, корпус вертикально',
    'Опуститесь под контролем в выпаде',
    'Вернитесь вверх, отталкиваясь всей стопой',
  ],
  isolation: [
    'Займите устойчивое положение, целевая мышца под нагрузкой',
    'Выполните движение по амплитуде без рывков',
    'Вернитесь под контролем, не теряя напряжение',
  ],
  custom: [
    'Займите устойчивое положение и проверьте инвентарь',
    'Выполните движение под контролем, без рывков',
    'Работайте в комфортной амплитуде с запасом',
  ],
};

const GENERIC_CUES: Record<string, string> = {
  squat: 'Колени по носкам, вес на всей стопе',
  hinge: 'Спина одним углом, снаряд близко к телу',
  carry: 'Короткие шаги, кор напряжён, грудь вверх',
  vertical_push: 'Кор напряжён, выталкивай ногами',
  horizontal_push: 'Лопатки сведены, без отбива',
  horizontal_pull: 'Тяните локтями, лопатки к позвоночнику',
  vertical_pull: 'Тянитесь грудью к перекладине, без раскачки',
  lunge: 'Корпус вертикально, колено по носку',
  isolation: 'Контролируйте амплитуду, без рывков',
  custom: 'Контролируйте темп и положение корпуса',
};

const GENERIC_MISTAKES: Record<string, string[]> = {
  squat: ['колени внутрь', 'отрыв пяток', 'потеря глубины'],
  hinge: ['круглая спина', 'снаряд далеко от тела', 'потеря контроля/темпа при усталости'],
  carry: ['сутулость и раскачка', 'потеря хвата', 'рваный темп'],
  vertical_push: ['прогиб в пояснице', 'потеря жёсткости корпуса', 'неполная фиксация'],
  horizontal_push: ['отрыв таза или лопаток', 'отбив от груди', 'неполная амплитуда'],
  horizontal_pull: ['рывок корпусом', 'тяга руками вместо спины', 'неполное сведение лопаток'],
  vertical_pull: ['раскачка', 'неполная амплитуда', 'рывки руками'],
  lunge: ['завал колена внутрь', 'наклон корпуса', 'неустойчивая постановка'],
  isolation: ['рывки и махи', 'работа корпусом', 'неполная амплитуда'],
  custom: ['потеря контроля/темпа при усталости', 'рывки вместо контролируемого движения'],
};

const EQUIPMENT_BY_PATTERN: Record<string, string[]> = {
  squat: ['штанга/гриф', 'блины, замки'],
  hinge: ['штанга/гриф', 'блины, замки'],
  carry: ['снаряд ивента (йок/фермер/рама — по плану)'],
  vertical_push: ['штанга/лог/аксель по упражнению'],
  horizontal_push: ['штанга/гриф', 'скамья/стойка', 'блины, замки'],
  horizontal_pull: ['штанга/гантель', 'скамья/опора', 'блины, замки'],
  vertical_pull: ['перекладина', 'дополнительный вес (по плану)'],
  lunge: ['гантели/штанга (по плану)', 'скамья/опора'],
  isolation: ['тренажёр/гантели/трос (по плану)'],
  custom: ['инвентарь по упражнению (по плану)'],
};

const EQUIPMENT_OVERRIDES: Record<string, string[]> = {
  // классика/силовые с не-штангой
  axle_deadlift: ['толстый гриф (аксель)', 'блины, замки'],
  axle_press: ['толстый гриф (аксель)', 'блины, замки'],
  viking_press: ['машина/рама «викинг» (по плану)'],
  circus_db_press: ['толстая гантель (по плану)'],
  circus_db_medley: ['набор гантелей (по плану)'],
  car_deadlift_18: ['рама автодедлифта (по плану)'],
  car_deadlift_side: ['рама автодедлифта (по плану)'],
  pin_press: ['штанга/гриф', 'стойка с пинами', 'блины, замки'],
  // аксессуары/машины
  hack_squat: ['тренажёр (по плану)'],
  leg_press: ['тренажёр (по плану)'],
  calf_raise: ['тренажёр/платформа (по плану)'],
  lateral_raise: ['гантели/трос (по плану)'],
  face_pull: ['трос/блок (по плану)'],
  db_press: ['гантели (по плану)'],
  row_db: ['гантель/скамья (по плану)'],
  bulgarian_split: ['гантели/штанга (по плану)', 'скамья/опора'],
  hip_thrust: ['штанга/гриф', 'скамья/опора', 'блины, замки'],
  // стронг-ивенты
  yoke_walk: ['йок-рама (по плану)', 'блины/замки'],
  farmers_walk_heavy: ['фермерские ручки или тяжёлые чемоданы (по плану)'],
  frame_carry: ['рама для переноски (по плану)'],
  husafell_carry: ['хусафелл (по плану)'],
  conan_wheel: ['колесо Конана (по плану)'],
  shield_carry: ['щит (по плану)'],
  duck_walk: ['собственный вес или отягощение (по плану)'],
  truck_pull: ['упряжь/канат (по плану)', 'грузовик/сани (по плану)'],
  arm_over_arm: ['канат (по плану)'],
  zercher_carry: ['штанга/гриф', 'блины, замки'],
  atlas_stone_load: ['камень (атлас-камень/натуральный — по плану)'],
  atlas_stone_over_bar: ['камень (атлас-камень/натуральный — по плану)', 'планка/барьер (по плану)'],
  natural_stone_shoulder: ['камень (атлас-камень/натуральный — по плану)'],
  stone_lift: ['камень (атлас-камень/натуральный — по плану)'],
  sandbag_shoulder: ['мешок (по плану)'],
  sandbag_load: ['мешок (по плану)', 'платформа (по плану)'],
  sandbag_over_bar: ['мешок (по плану)', 'планка/барьер (по плану)'],
  sandbag_carry: ['мешок (по плану)'],
  sandbag_toss: ['мешок (по плану)'],
  keg_toss: ['бочка (по плану)'],
  keg_over_bar: ['бочка (по плану)', 'планка/барьер (по плану)'],
  keg_load: ['бочка (по плану)', 'платформа (по плану)'],
  tire_flip: ['покрышка (по плану)'],
  sled_push_sprint: ['сани/волокуша (по плану)'],
  sled_drag: ['сани/волокуша (по плану)', 'упряжь/канат (по плану)'],
  sled_push: ['сани/волокуша (по плану)'],
  // why-only (вне SS_EX_META)
  ohp_seated: ['штанга/гантели (по плану)', 'скамья/стойка'],
  db_shrug: ['гантели (по плану)'],
  hammer_curl: ['гантели (по плану)'],
  tricep_pushdown: ['блок/трос (по плану)'],
  rope_climb: ['канат (по плану)'],
  ab_rollout: ['валик для пресса/коврик (по плану)'],
  plank: ['коврик (по плану)'],
  plank_walkout: ['коврик (по плану)'],
  hanging_leg_raise: ['перекладина (по плану)'],
  kettlebell_swing: ['гиря (по плану)'],
  box_jump: ['тумба/бокс (по плану)'],
};

function knownName(id: string): string {
  const metaName = META[id]?.name;
  if (metaName) return metaName;
  const why = exerciseWhy(id);
  return why?.what || why?.name || id;
}

function resolvePatternGroup(id: string, why: ExerciseWhy | null): { pattern: string; group: string } {
  const meta = META[id];
  if (meta) return { pattern: meta.pattern, group: meta.group };
  const gm = getExerciseMeta(id);
  const pattern = gm && gm.pattern && gm.pattern !== 'unknown' ? gm.pattern : 'custom';
  const group = why?.family || (gm && gm.group && gm.group !== 'legs' ? gm.group : 'custom');
  return { pattern, group };
}

function cleanStep(s: string): string {
  return s
    .replace(/\s+/g, ' ')
    .replace(/^[,;·.\s]+|[,;·.\s]+$/g, '')
    .trim();
}

function buildSteps(technique: string, pattern: string): string[] {
  const generic = GENERIC_STEPS[pattern] || GENERIC_STEPS.custom;
  const raw = cleanStep(technique);
  if (!raw) return [...generic];
  let parts = raw
    .split(/[,;·]+/)
    .map(cleanStep)
    .filter(Boolean);
  if (parts.length < 2) {
    const bySentence = raw.split(/\.\s+/).map(cleanStep).filter(Boolean);
    if (bySentence.length >= 2) parts = bySentence;
  }
  if (parts.length < 2 && raw.includes(':')) {
    const idx = raw.indexOf(':');
    const head = cleanStep(raw.slice(0, idx));
    const tail = cleanStep(raw.slice(idx + 1));
    if (head && tail) parts = [head, tail];
  }
  if (parts.length < 2) {
    const extra =
      generic.find((g) => g.toLowerCase() !== raw.toLowerCase()) || 'Контролируйте темп и положение корпуса';
    parts = [raw, extra];
  }
  return parts.slice(0, 3);
}

function liftsForId(id: string, pattern: string): CueLift[] {
  const lifts: CueLift[] = [];
  const add = (lift: CueLift) => {
    if (!lifts.includes(lift)) lifts.push(lift);
  };
  if (id === 'clean_and_jerk') {
    add('clean');
    add('jerk');
  } else if (id.includes('clean')) {
    add('clean');
  }
  if (id.includes('snatch')) add('snatch');
  if (id.includes('jerk') || id === 'push_press') add('jerk');
  if (id.includes('squat')) add('squat');
  if (
    id.includes('pull') ||
    [
      'deadlift',
      'sumo_dl',
      'rdl',
      'good_morning',
      'axle_deadlift',
      'deadlift_max',
      'car_deadlift_18',
      'car_deadlift_side',
    ].includes(id)
  ) {
    add('pull');
  }
  if (isStrong(id) || pattern === 'carry') add('strongman');
  return lifts;
}

function cueEntriesFor(lifts: CueLift[]): CueEntry[] {
  const lists = lifts.map((l) => listCuesForLift(l));
  const out: CueEntry[] = [];
  const seen = new Set<string>();
  const maxLen = lists.reduce((m, l) => Math.max(m, l.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const list of lists) {
      const entry = list[i];
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      out.push(entry);
    }
  }
  return out;
}

function splitMistakes(text: string): string[] {
  return String(text || '')
    .split(/[;,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function equipmentFor(id: string, pattern: string): string[] {
  const override = EQUIPMENT_OVERRIDES[id];
  if (override) return [...override];
  const byPattern = EQUIPMENT_BY_PATTERN[pattern];
  if (byPattern) return [...byPattern];
  return ['инвентарь по упражнению (по плану)'];
}

function alternativesFor(id: string, pattern: string, group: string): string[] {
  const entries = Object.entries(META);
  const samePatternGroup = entries
    .filter(([cid, m]) => cid !== id && m.pattern === pattern && m.group === group)
    .map(([cid, m]) => m.name || knownName(cid));
  const samePattern = entries
    .filter(([cid, m]) => cid !== id && m.pattern === pattern)
    .map(([cid, m]) => m.name || knownName(cid));
  const ordered: string[] = [];
  for (const name of [...samePatternGroup, ...samePattern]) {
    if (name && !ordered.includes(name)) ordered.push(name);
  }
  if (ordered.length > 0) return ordered.slice(0, 5);
  const meta = META[id];
  if (!meta) return [];
  const sameGroup = entries
    .filter(([cid, m]) => cid !== id && m.group === meta.group)
    .map(([cid, m]) => m.name || knownName(cid));
  return sameGroup.slice(0, 5);
}

const CACHE = new Map<string, SSExerciseInstruction>();

function cloneInstruction(instr: SSExerciseInstruction): SSExerciseInstruction {
  return {
    ...instr,
    steps: [...instr.steps],
    cues: [...instr.cues],
    mistakes: [...instr.mistakes],
    equipment: [...instr.equipment],
    alternatives: [...instr.alternatives],
    safety: instr.safety ? [...instr.safety] : undefined,
    evidence: { ...instr.evidence },
  };
}

function buildForKnownId(id: string): SSExerciseInstruction {
  const why = exerciseWhy(id);
  const meta = META[id];
  const { pattern, group } = resolvePatternGroup(id, why);
  const name = knownName(id);
  const technique = String(TECHNIQUE[id] || why?.technique || getExerciseMeta(id)?.technique || '').trim();
  const steps = buildSteps(technique, pattern);

  const lifts = liftsForId(id, pattern);
  const entries = lifts.length > 0 ? cueEntriesFor(lifts) : [];
  const cues =
    entries.length > 0
      ? entries.slice(0, 3).map((e) => e.cue)
      : [technique || GENERIC_CUES[pattern] || GENERIC_CUES.custom];

  const cueMistakes = entries.slice(0, 3).map((e) => e.label);
  const whyMistakes = splitMistakes(why?.mistakes || '');
  const mistakes = (
    cueMistakes.length > 0
      ? cueMistakes
      : whyMistakes.length > 0
        ? whyMistakes
        : GENERIC_MISTAKES[pattern] || GENERIC_MISTAKES.custom
  ).slice(0, 3);

  return {
    exerciseId: id,
    name,
    pattern,
    group,
    steps,
    cues,
    mistakes,
    equipment: equipmentFor(id, pattern),
    alternatives: alternativesFor(id, pattern, group),
    safety: [...SAFETY_NOTE],
    source: meta ? 'ss-meta' : 'methodology',
    sourceNote: KNOWN_SOURCE_NOTE,
    evidence: { ...KNOWN_EVIDENCE },
  };
}

function knownInstruction(id: string): SSExerciseInstruction {
  const hit = CACHE.get(id);
  if (hit) return cloneInstruction(hit);
  const built = buildForKnownId(id);
  CACHE.set(id, built);
  return cloneInstruction(built);
}

function genericInstruction(raw: string): SSExerciseInstruction {
  return {
    exerciseId: raw,
    name: raw,
    pattern: 'custom',
    group: 'custom',
    steps: [...GENERIC_STEPS.custom],
    cues: [GENERIC_CUES.custom],
    mistakes: [...GENERIC_MISTAKES.custom],
    equipment: ['инвентарь по упражнению (по плану)'],
    alternatives: [],
    safety: [...SAFETY_NOTE],
    source: 'generic',
    sourceNote: GENERIC_SOURCE_NOTE,
    evidence: { ...GENERIC_EVIDENCE },
  };
}

const NAME_INDEX = new Map<string, string>();
for (const id of Object.keys(META)) {
  const name = META[id]?.name;
  if (name) {
    const key = name.trim().toLowerCase();
    if (!NAME_INDEX.has(key)) NAME_INDEX.set(key, id);
  }
}
for (const id of KNOWN_IDS) {
  const key = id.trim().toLowerCase();
  if (!NAME_INDEX.has(key)) NAME_INDEX.set(key, id);
  const nameKey = knownName(id).trim().toLowerCase();
  if (nameKey && !NAME_INDEX.has(nameKey)) NAME_INDEX.set(nameKey, id);
}

/** Инструкция по id или названию (точный id → id/name case-insensitive → generic). */
export function getExerciseInstructions(idOrName: string | null | undefined): SSExerciseInstruction | null {
  if (typeof idOrName !== 'string') return null;
  const key = idOrName.trim();
  if (!key) return null;
  if (KNOWN_SET.has(key)) return knownInstruction(key);
  const resolved = NAME_INDEX.get(key.toLowerCase());
  if (resolved) return knownInstruction(resolved);
  return genericInstruction(key);
}

/** Все известные id (union SS_EX_META и exercise-why), отсортированы. */
export function listInstructionIds(): string[] {
  return [...KNOWN_IDS];
}

/** Есть ли id в каталоге известных инструкций (union SS_EX_META и exercise-why). */
export function isKnownInstructionId(id: string): boolean {
  return typeof id === 'string' && KNOWN_SET.has(id);
}

/** Человекочитаемый текст инструкции для копирования/печати. */
export function formatExerciseInstruction(instr: SSExerciseInstruction): string {
  const lines: string[] = [];
  lines.push(instr.pattern && instr.pattern !== 'custom' ? `${instr.name} (${instr.pattern})` : instr.name);
  lines.push('Техника:');
  instr.steps.forEach((step, i) => lines.push(`${i + 1}. ${step}`));
  if (instr.cues.length > 0) {
    lines.push('Cue:');
    instr.cues.forEach((cue) => lines.push(`→ ${cue}`));
  }
  if (instr.mistakes.length > 0) {
    lines.push('Ошибки:');
    instr.mistakes.forEach((mistake) => lines.push(`⚠ ${mistake}`));
  }
  lines.push(`Альтернативы: ${instr.alternatives.length > 0 ? instr.alternatives.join(', ') : 'нет данных'}`);
  if (instr.equipment.length > 0) lines.push(`Инвентарь: ${instr.equipment.join('; ')}`);
  if (instr.safety && instr.safety.length > 0) lines.push(`Безопасность: ${instr.safety.join(' ')}`);
  lines.push(`Источник: ${instr.sourceNote} · ${evidenceTagText(instr.evidence)}`);
  return lines.join('\n');
}
