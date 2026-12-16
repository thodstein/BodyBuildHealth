/**
 * movement-pattern.ts — общие эвристики классификации упражнений.
 *
 * Вынесено из manual-plan-builder.ts, чтобы разорвать циклическую зависимость
 * между manual-plan-builder.ts ↔ exercise-substitution.engine.ts.
 * Обе стороны импортируют derivePattern / isCarryExercise отсюда.
 */

import { cachedClassification } from './ex-classify-cache';

const BODYWEIGHT_TERMS = [
  'подтяг',
  'отжим',
  'скручиван',
  'планк',
  'турник',
  'подъём ног',
  'подъем ног',
  'уголок',
  'кошка',
  'брусь',
  'лодочк',
  'берпи',
  'burpee',
  'sit-up',
  'situp',
  'подъём корпуса',
  'подъем корпуса',
];

/** Дополнительные бытовые BW-движения без инвентаря (по имени). */
const BODYWEIGHT_PATTERNS = [
  /м[её]ртв[а-яё]*\s+жук|dead.?bug/i,
  /лодочк|hollow.?body/i,
  /птиц[а-яё]*[- ]?собак|bird.?dog/i,
  /медвеж[а-яё]*\s+походк|bear.?crawl/i,
  /горн[а-яё]*\s+альпинист|mountain.?climber/i,
  /флаг\s+дракона|dragon.?flag/i,
  /нордик|nordic.?curl/i,
  /зашагиван|step.?up/i,
  /русск[а-яё]*\s+твист|russian.?twist/i,
  /велосипед|bicycle.?crunch|bicycle.?kick/i,
  /вис\s+на\s+полотенц|towel.?hang/i,
];

const BODYWEIGHT_EXTRA_WEIGHT_RE = /(гантел|блином|весом|блок|тренаж|штанг|кросс)/;

/** Упражнение с собственным весом (без внешнего отягощения). */
export function isBodyweightExercise(ex: any): boolean {
  return cachedClassification('bodyweight', ex, (x) => {
    if (x.type === 'bodyweight') return true;
    const eq = x.equipment;
    const eqArr = Array.isArray(eq) ? eq : eq ? [String(eq)] : [];
    if (eqArr.includes('bodyweight')) return true;
    const nm = (x.name || '').toLowerCase();
    if (!nm || BODYWEIGHT_EXTRA_WEIGHT_RE.test(nm)) return false;
    if (BODYWEIGHT_TERMS.some((t) => nm.includes(t))) return true;
    if (BODYWEIGHT_PATTERNS.some((pattern) => pattern.test(nm))) return true;
    // «Ягодичный мост» (BW) vs «Ягодичный мост со штангой/на скамье (hip thrust)» (не BW).
    return /ягодичн[а-яё]*\s+мост|glute.?bridge/i.test(nm) && !/(скамь|hip.?thrust)/i.test(nm);
  });
}

const CARRY_TERMS = ['прогулк', 'carry', 'walk', 'носил'];

/** Упражнение-переноска (фермерская прогулка и т.п.). */
export function isCarryExercise(ex: any): boolean {
  return cachedClassification('carry', ex, (x) => {
    const nm = (x.name || '').toLowerCase();
    // Аудит 5.1 (BB-AUTO-EXHAUSTIVE-PRO): «Ходьба с резиной (monster walks)» — активация
    // ягодиц, НЕ переноска; слово walk в имени не делает упражнение carry.
    if (/резин|band|monster/.test(nm)) return false;
    return CARRY_TERMS.some((t) => nm.includes(t));
  });
}

/** Эвристический вывод movementPattern для записей каталога без тега
 *  (275/529 упражнений лишены movementPattern — иначе patternBalance сыплет «unknown»). */
export function derivePattern(ex: any): string {
  return cachedClassification('pattern', ex, derivePatternUncached);
}

function derivePatternUncached(ex: any): string {
  const g: string = ex.group || '';
  const nm: string = (ex.name || '').toLowerCase();
  const tgt: string = (ex.targetMuscle || '').toLowerCase();
  const hay = nm + ' ' + tgt;
  const type: string = ex.type;

  if (isCarryExercise(ex)) return 'carry';
  if (/паллоф|анти-?рот|антирот/.test(nm)) return 'anti_rotation';

  // HINGE: специфичные движения (deadlift, RDL, good_morning, hyperextension) — до общей "тяга",
  // иначе row_*/pulldown_* ошибочно классифицируются как hinge.
  // Аудит Sep 2026: гакк-присед на бицепс бедра / колодец|колодце — задняя цепь (hinge),
  // а не squat/quads (раньше /присед/ в общей ветке бил 'squat' → мышца quads,
  // и quads-фидеры прикреплялись к хамстринг-упражнению).
  // Аудит 5.1 (BB-AUTO-EXHAUSTIVE-PRO): `станов` без огласовки ловил «постановка» и
  // «остановками» → «Жим ногами (широкая постановка)»/«Присед с остановками» уходили в hinge.
  // Теперь только словоформы тяги: становая/становой/становую/становые.
  if (
    /станов[аоуы]|deadlift|румын|мёртв|гудморнинг|good.?morning|гиперэкстенз|back.?extension|разгибани.*спин|гакк.*бицепс|hack.*ham|hack.*бицепс|колодец|колодце/.test(
      hay,
    )
  )
    return 'hinge';
  // GLUTE_BRIDGE / HIP_THRUST: до isolation-ветки (g=legs → должен быть glute_squat, не isolation_legs_ham)
  if (/ягодич|мост|thrust|hip.?thrust|glute.?bridge|ягодичн/.test(hay)) return 'glute_squat';

  if (type === 'isolation') {
    if (g === 'chest') return 'isolation_chest';
    if (
      g === 'shoulders' ||
      g === 'delts' ||
      g === 'delts_rear' ||
      g === 'delt_front' ||
      g === 'delt_mid' ||
      g === 'delt_rear'
    )
      return 'isolation_shoulders';
    if (g === 'back' || g === 'traps') return 'isolation_back';
    if (g === 'arms' || g === 'forearms' || g === 'biceps' || g === 'triceps') return 'isolation_arms';
    if (g === 'legs') {
      if (/икронож|икры|calf|камбалов/.test(hay)) return 'isolation_calves';
      // Аудит Sep 2026: приведение бедра — аддукторы, НЕ бицепс бедра
      // (раньше 'бедр' в имени ловил ветку /бедр|сгибани/ → 'isolation_legs_ham',
      // и аддуктор-машина атрибутировалась hamstrings).
      if (/приведен|adduct/i.test(hay)) return 'adduction';
      // Аудит 5.1 (BB-AUTO-EXHAUSTIVE-PRO): отведение/ягодичная изоляция («Ходьба с резиной»,
      // разведения ног, кикбэк) — glutes; раньше по фолбэку падало в isolation_legs_ham.
      if (/ягодиц|ягодич|отведен|abduct|kickback|кикбэк|разведен.*ног|махи.*ног/.test(hay)) return 'isolation_glutes';
      if (/квад|quad|разгиб|присед|выпрям.*ног| squat/.test(hay)) return 'isolation_legs_quad';
      if (/бедр|сгибани|ham/.test(hay)) return 'isolation_legs_ham';
      return /квад|quad/.test(tgt) ? 'isolation_legs_quad' : 'isolation_legs_ham';
    }
    if (g === 'quads') return 'isolation_legs_quad';
    if (g === 'hamstrings') return 'isolation_legs_ham';
    if (g === 'glutes') return 'glute_squat';
    if (g === 'calves') return 'isolation_calves';
    if (g === 'core') return 'core';
    return 'core';
  }

  // Ф1.1 (CYCLE-SYSTEM-FULL-AUDIT): «Жим ногами (45°)»/leg press — приседательный
  // паттерн (quads), не horizontal_push (грудь): без исключения trueMuscleOf
  // определял жим ногами грудью → ложные muscle_attribution ×300+ и
  // мирили leg-объём в chest-бакет валидатора.
  if (/присед|квад|разгибани.*(ног|квад|бедр|leg)|выпрям.*ног|жим.*ног|leg.?press| squat/i.test(hay)) return 'squat';
  if (/шраг/.test(nm)) return 'isolation_back';
  // Горизонтальные тяги (штанга в наклоне, т-гриф, гантель в наклоне, горизонтальный блок) — ДО общего regex "тяга"
  if (
    / тяга .*наклон|тяга .*т-?гриф|тяга .*гантел|тяга .*штанги| тяга .*блок .*горизонт| тяга горизонтальн|seated.?row| тяга блока/.test(
      hay,
    ) ||
    /^row[ _]/.test(nm)
  )
    return 'horizontal_pull';
  // Вертикальные тяги (верхний блок, подтягивания, пулдаун)
  if (/тяга .*верхн|пулдаун|pulldown|подтяг|chin.?up|chinup|pullup/.test(hay)) return 'vertical_pull';
  // Пуловер (не тяга, не вертикальная, не горизонтальная)
  if (/пуловер|pullover|пулов/.test(hay)) return 'isolation_back';
  if (/французск|skull.?crush|jm.?жим|разгибан.*(?:рук|триц|блок|канат|v-?рукоят|из-за.*голов)/i.test(nm))
    return 'isolation_arms';
  if (/скручиван|кранч|crunch|планк|подъ[её]м.*ног|вакуум/i.test(nm) && !/жим.*ног/i.test(nm)) return 'core';
  if (/выпад|лунг|болгар/.test(nm)) return 'lunge';
  // FIX: vertical_push ДО horizontal_push — иначе «Жим гантелей сидя/стоя» попадает в horizontal_push (грудь)
  if (/армейск|арнольд|над голов|вертик|выталк|push.?up|жим.*стоя|жим.*сидя|жим.*смите.*сидя/i.test(nm))
    return 'vertical_push';
  if (/отрицат|decline|опускан/.test(nm)) return 'decline_push';
  if (/отрицат|decline|опускан/.test(nm)) return 'decline_push';
  if (/жим|пресс.*груд| bench/i.test(nm)) return 'horizontal_push';
  // BUG-FIX (audit 2026-08 + 2026-08-28): махи/разведения/подъёмы плеч
  // (наклон/rear/лицо ИЛИ мышца shoulders/delt_*) — плечи, НЕ грудь.
  // Расширено: «подъём/подъем», «разведение/разводка» (е/о), чтобы
  // «Подъём гантелей в стороны» и «Разведение в наклоне» не уходили в
  // vertical_push / isolation_chest.
  const m = (ex.muscle || ex.group || '').toLowerCase();
  const raiseRe = /мах|разв(од|ед)|raise|fly|отведен|подъ?ем/i;
  if (
    raiseRe.test(nm) &&
    (/наклон|задн|rear|обратн|лиц.*тяга|face.?pull/i.test(nm) ||
      /^delt_/.test(m) ||
      m === 'shoulders' ||
      m === 'delts') &&
    m !== 'chest' &&
    !/груд|chest/i.test(nm)
  )
    return 'isolation_shoulders';
  if (/мах|разв(од|ед)к|fly|пек-дек|сведен/i.test(nm)) return 'isolation_chest';
  if (/поворот|рубк|rotation/i.test(nm)) return 'rotation';

  const gMap: Record<string, string> = {
    chest: 'horizontal_push',
    back: 'horizontal_pull',
    legs: 'squat',
    shoulders: 'vertical_push',
    arms: 'isolation_arms',
    biceps: 'isolation_arms',
    triceps: 'isolation_arms',
    core: 'core',
    traps: 'isolation_back',
    calves: 'isolation_calves',
    delts: 'vertical_push',
    delts_rear: 'isolation_shoulders',
    delt_front: 'vertical_push',
    delt_mid: 'isolation_shoulders',
    delt_rear: 'isolation_shoulders',
    forearms: 'isolation_arms',
    glutes: 'glute_squat',
    quads: 'isolation_legs_quad',
    hamstrings: 'isolation_legs_ham',
  };
  return gMap[g] || 'unknown';
}

/**
 * Каноническая мышца упражнения (по movementPattern + targetMuscle).
 * Возвращает null для упражнений, которые НЕ принадлежат телу-строительному
 * плану (переноски, становая/рывок/толчок/олимпийские, good morning/hinge).
 * Это устраняет корень бага: bb-builder брал пул из КОМПОЗИТНЫХ групп
 * (arms/legs) и метил упражнение ролью плана → leg curls считались «calves»,
 * farmer's walk — «biceps», good morning — «quads».
 */
const MP_TO_MUSCLE: Record<string, string | null> = {
  horizontal_push: 'chest',
  incline_push: 'chest',
  dip_push: 'chest',
  decline_push: 'chest',
  vertical_push: 'shoulders',
  isolation_chest: 'chest',
  vertical_pull: 'back',
  horizontal_pull: 'back',
  // isolation_back — НЕ здесь; обрабатывается ниже (traps vs back по targetMuscle)
  isolation_shoulders: 'shoulders',
  squat: 'quads',
  lunge: 'quads',
  isolation_legs_quad: 'quads',
  isolation_legs_ham: 'hamstrings',
  glute_squat: 'glutes',
  // Аудит Sep 2026: isolation_glutes не был замаплен → hip_abduction_machine/
  // cable_kickback (mp='isolation_glutes') получали trueMuscleOf=null и выпадали
  // из глут-пулов — abduction-паттерн (NSCA Hodge) не мог быть набран.
  isolation_glutes: 'glutes',
  isolation_calves: 'calves',
  core: 'abs',
  anti_rotation: 'abs',
  rotation: 'abs',
  adduction: null,
  carry: null,
  hinge: null,
};

export function trueMuscleOf(ex: any): string | null {
  return cachedClassification('trueMuscle', ex, trueMuscleOfUncached);
}

function trueMuscleOfUncached(ex: any): string | null {
  const mp = ex?.movementPattern || derivePattern(ex);
  const tgt: string = (ex?.targetMuscle || '').toLowerCase();
  const nm: string = (ex?.name || '').toLowerCase();
  // Переноски (фермерская/официанта) — не мышечная группа ББ
  if (isCarryExercise(ex)) return null;
  // Соревновательные/ПЛ/олимпийские движения — не принадлежат ББ-плану
  // Включая: становая, рывок, толчок, пендл, взятие на грудь, швунг (жимовой/толчковый),
  // armlift, конвой, удержание штанги, олимпийские подъёмы.
  // ИСКЛЮЧЕНИЕ: «румынская становая тяга» (= deadlift_romanian) — RDL-вариант с
  // альтернативным названием. Имена с маркером «румын» уходят в ББ-ветку (хамстринги).
  const isRdlAlias = /румын/i.test(nm);
  // Аудит 5.1: `станов[аоуы]` вместо `станов` — иначе «Присед с остановками»/«Жим с остановками»/
  // «Присед сумо (широкая постановка)» ложно уходили в соревновательный null.
  if (
    !isRdlAlias &&
    /станов[аоуы]|рывок|толчок|пендл|подъём на грудь|взятие на грудь|армлифт|конвой|удержание штанг|олимп|швунг|push.?press|push.?jerk|clean.?pull|muscle.?snatch|power.?clean|power.?snatch|hang.?clean/.test(
      nm,
    )
  )
    return null;
  // Задняя дельта: каталожные записи с group='back' (rear_delt_fly_v2/cable)
  // раньше классифицировались по group, а не по движению. Для ББ-атрибуции
  // это плечо (delt_rear), иначе задняя дельта не попадает в дельты недели.
  if (
    /обратн[а-яё]*\s*(сведен|разведен)|reverse.?(fly|pec)|задн[а-яё]*\s*дельт|rear.?delt|face.?pull|к\s*лицу/i.test(nm)
  )
    return 'shoulders';
  // Hinge-движения — ДВА пути в зависимости от типа лифта:
  // 1) ПЛ/олимпийский путь: классическая/сумо становая, дефицит, ол. тяги, трап-гриф, махи гирей
  //    (силовые/соревновательные лифты). Возвращаем null → выпадают из ББ-пула.
  // 2) ББ-путь: RDL/мёртвая на прямых ногах/гудморнинг/гиперэкстензия/обратная гипер
  //    (гипертрофия задней цепи/бицепса бедра). Возвращаем 'hamstrings' → попадают в ББ-пул.
  // Раньше все hinge → null, поэтому хамстринги-дни собирали только leg_curl (изоляция)
  // и не имели тяжёлого компаунда. Теперь задняя цепь возвращается как 'hamstrings'.
  if (mp === 'hinge') {
    // Dead bug / мёртвый жук — определяется как 'hinge' из-за "мёртв" в имени
    // (anti_rotation-проверка не срабатывает раньше, потому что mp уже 'hinge').
    // Это core-упражнение → 'abs', не 'hamstrings'.
    if (/мёртв.*жук|dead.?bug/i.test(nm)) {
      return 'abs';
    }
    // Аудит 5.1 (BB-AUTO-EXHAUSTIVE-PRO): тяга троса между ног (pull-through) — ББ-упражнение
    // задней цепи с ведущими ягодицами (EMG), не соревновательный лифт → glutes, не null.
    if (/pull.?through|между ног/.test(nm)) {
      return 'glutes';
    }
    // (1) ПЛ/олимпийские лифты — в ББ-плане НЕТ.
    // ИСКЛЮЧЕНИЕ: «румынская становая тяга» (= deadlift_romanian) — это RDL-вариант
    // с альтернативным названием, не ПЛ-лифт, попадает в хамстринги-ветку ниже.
    // Если есть «станов» И нет «румын» — это силовая становая / сумо / дефицит / ол. → null.
    if (
      /станова|классич|сумо.?дл|дефицит|рывков|толчков|швунг|clean|snatch|трап.?гриф|landmine|лэндмайн|pendlay/.test(
        nm,
      ) &&
      !/румын/i.test(nm)
    ) {
      return null;
    }
    // (2) ББ-поза-цепь hinges: Румынская / на прямых ногах / в Смите / одной ноге /
    //     Гудморнинг (compound) / Гиперэкстензия / обратная гипер. Канонический путь
    //     задней цепи для ББ-плана → 'hamstrings' (ведущий гипертрофийный таргет).
    //     Также: гакк-присед на бицепс бедра (стопы высоко, «колодец|колодце») — задняя цепь.
    if (
      /румын|мёртв|stiff.?leg|rdl|гудморнинг|good.?morning|гиперэкстенз|back.?extension|обратн.*гипер|reverse.?hyper|гакк.*бицепс|hack.*hamstring|колодец|колодце/.test(
        nm,
      )
    ) {
      return 'hamstrings';
    }
    // (3) Прочие hinge (махи гирь, jerk pull, snatch pull и т.д.) — null вне ББ-плана.
    return null;
  }
  // Catalog mis-tags overhead presses as movementPattern 'horizontal_push'; force shoulders-group presses to shoulders.
  const _g = (ex?.group || '').toLowerCase();
  if (
    _g === 'shoulders' &&
    /жим|press|армей|overhead|ohp|жимовой швунг/i.test(nm) &&
    !/мах|raise|fly|развод|отведен/i.test(nm)
  )
    return 'shoulders';
  // Close-grip bench is a triceps compound, not chest.
  if (/жим.*узк|close.?grip/i.test(nm) || (/узким хватом/.test(nm) && /жим|press|bench/i.test(nm))) return 'triceps';
  // 26.09.2026 (аудит): жимовые compound рук (JM-жим и т.п.) — группа 'arms', но
  // derivePattern по «жим» давал horizontal_push → chest. Это трицепс-движение.
  if (_g === 'arms' && /жим|press|bench/i.test(nm)) return 'triceps';
  // Аудит 2026-11 (качество упражнений): plan-объекты не хранят group/targetMuscle,
  // поэтому «жим/сведен/разведен» в имени уводило движения в ЧУЖУЮ группу:
  // Французский жим и JM-жим считались грудью, обратные сведения и face pull —
  // грудью/спиной, Арнольд-жим — грудью, шраги — спиной, жим носками — квадрицепсом.
  // Это давало ложные session_muscle_leak и путало атрибуцию дня.
  // Гейт `!g`: у каталожных записей есть group/targetMuscle и их штатная
  // классификация точнее (delt_rear/delt_mid, traps и т.п.) — не переопределяем.
  if (!ex?.group) {
    if (/французск|skull.?crush|jm.?жим|трицепс|разгибан[а-яё]*\s*(рук|триц)/i.test(nm)) return 'triceps';
    if (
      /обратн[а-яё]*\s*(сведен|разведен)|reverse.?(fly|pec)|задн[а-яё]*\s*дельт|rear.?delt|face.?pull|к лицу/i.test(nm)
    )
      return 'shoulders';
    if (/арнольд/i.test(nm)) return 'shoulders';
    if (/разгибан.*из-?за.*голов|overhead.*tricep|pushdown/i.test(nm)) return 'triceps';
    if (/пуловер.*дельт|bent.?arm.?pullover/i.test(nm)) return 'shoulders';
    if (/пуловер.*попер[её]к/i.test(nm)) return 'chest';
    if (/шраг|shrug|келсо|kelso/i.test(nm)) return 'traps';
    if (/к подбородку|upright.?row/i.test(nm)) return 'traps';
    if (/жим.*носками|носками.*жим|calf.?press/i.test(nm)) return 'calves';
  }
  const base = MP_TO_MUSCLE[mp];
  if (base) return base;
  // isolation_back: шраги → traps, остальное → back
  if (mp === 'isolation_back') {
    if (/трапеци/.test(tgt)) return 'traps';
    return 'back';
  }
  if (mp === 'isolation_arms') {
    if (/трицепс/.test(tgt)) return 'triceps';
    if (/предплеч|хват|запяст|wrist/.test(tgt)) return 'forearms';
    return 'biceps'; // сгибания на бицепс по умолчанию
  }
  if (mp === 'isolation_back') {
    if (/трапеци/.test(tgt)) return 'traps';
    return 'back';
  }
  return null;
}

/** Множество канонических мышц для роли плана (композиты раскрываются). */
export function musclesForRole(repKey: string): string[] {
  const m = (repKey || '').toLowerCase();
  const map: Record<string, string[]> = {
    chest: ['chest'],
    back: ['back'],
    traps: ['traps'],
    shoulders: ['shoulders'],
    delt_front: ['shoulders'],
    delt_mid: ['shoulders'],
    delt_rear: ['shoulders'],
    quads: ['quads'],
    hamstrings: ['hamstrings'],
    glutes: ['glutes'],
    calves: ['calves'],
    legs: ['quads', 'hamstrings', 'glutes', 'calves'],
    abs: ['abs'],
    forearms: ['forearms'],
    biceps: ['biceps'],
    triceps: ['triceps'],
    arms: ['biceps', 'triceps'],
  };
  return map[m] || [m];
}
