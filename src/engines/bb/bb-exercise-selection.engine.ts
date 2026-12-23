/**
 * bb-exercise-selection.engine.ts — извлечённая логика выбора упражнений для мышц.
 *
 * ЭТО КАНОНИЧЕСКИЙ REFERENCE-СЛОЙ multi-angle-выбора: источник ANGLE_CLASSES и
 * lengthenedBonus. `buildSession` использует ЭТИ ЖЕ ANGLE_CLASSES в своём inline-
 * multi-angle цикле (оптимизированная специализация с _score/ротацией/фазами),
 * поэтому selectDiverseExercises не вызывается напрямую из builder — он служит
 * эталоном и покрыт тестами (bb-pro-quality-phase-c). Не удалять: это единственный
 * документированный источник классификации углов.
 *
 * FIX-C1: ранее ANGLE_CLASSES и lengthenedBonus были встроены в buildSession
 * (1700+ строк, 40+ параметров). Теперь выделены в отдельный engine для
 * независимого тестирования и переиспользования.
 *
 * Schoenfeld 2022, Maeo 2023: lengthened-position bias — упражнения в
 * растянутой позиции дают больше гипертрофии.
 * Pedrosa 2022: incline curl > preacher curl для длинной головки бицепса.
 */
import type { Exercise } from '../../core/types';
import type { BBTrainingFocus } from './bb-goal-types';
import { derivePattern } from '../movement-pattern';
import { EXERCISE_CATALOG } from '../../core/exercise-catalog';
import { sfrSelectionBonus } from './bb-sfr-db';
import { personalSfrScoringPenalty } from './bb-personal-sfr.engine';

export interface AngleClass {
  name: string;
  match: (e: any) => boolean;
}

/**
 * Классификатор углов/паттернов по мышцам.
 * Проф-порядок: первый класс = самое тяжёлое (макс. механическое натяжение),
 * последние = изоляция/растяжение/пиковое сокращение.
 */
export const ANGLE_CLASSES: Record<string, AngleClass[]> = {
  chest: [
    { name: 'horizontal_press', match: (e) => /жим.*(лёжа|лежа|гориз)|bench.*(press|жим)|жим штанги|жим в смите лёжа|жим в тренажёре|machine.*chest|chest.*press|грудн.*тренаж/i.test(e.name) && !/наклон|incline|decline|сниз|отриц|узк/i.test(e.name) },
    { name: 'incline_press', match: (e) => (/жим.*(наклон|incline|верх)/i.test(e.name) || /incline.*(press|жим)/i.test(e.name)) && !/отриц|decline|сниз|нижн/i.test(e.name) },
    { name: 'fly_cable', match: (e) => /развод|fly|crossover|кроссов|сведен|пек.?дек|бабоч|сведение/i.test(e.name) },
    { name: 'decline_press', match: (e) => /жим.*(отриц|decline|сниз|нижн)/i.test(e.name) || /decline.*(press|жим)/i.test(e.name) },
    { name: 'dips_press', match: (e) => /отжим.*(брус|dip|параллел)|брусь/i.test(e.name) && !/трицепс/i.test(e.name) },
  ],
  back: [
    { name: 'vertical_pull', match: (e) => /подтяг|pull.?up|тяга.*верх|lat.?pull|пуллдаун|верхн.*блок/i.test(e.name) && !/одной рук/i.test(e.name) },
    { name: 'heavy_row', match: (e) => (/тяга.*наклон.*штанг|тяга.*штанг.*наклон|тяга.*т-?гриф|тяга.*гриф|тяга.*пендл|тяга.*йейт|тяга.*мэдоус|тяга.*леж.*скам|seal.?row|pendlay|yates|meadows/i.test(e.name) || (/row/i.test(e.id) && !/one.?arm|single|cable|machine/i.test(e.name))) && !/верх|вертик|подтяг|одной рук|за голов/i.test(e.name) },
    { name: 'single_arm_row', match: (e) => (/тяга.*гантел.*наклон|тяга.*одной рук|тяга.*блок.*одной|тяга.*лэндмайн|тяга.*грудь.*упор|chest.?supported|тяга.*тренаж/i.test(e.name) || (/row/i.test(e.id) && /one.?arm|single|cable|machine/i.test(e.name))) && !/подтяг|за голов/i.test(e.name) },
    { name: 'pullover_lat_iso', match: (e) => /пуловер|pullover|пулов|прям.*рук|прямые руки|straight.?pull|жиз.*широчайш/i.test(e.name) },
    { name: 'rear_delt_facepull', match: (e) => /лиц.*тяга|face.?pull|тяга к лиц|задн.*дельт|rear.?delt|обратн.*бабоч/i.test(e.name) },
    { name: 'shrugs', match: (e) => /шраг/i.test(e.name) },
  ],
  quads: [
    { name: 'compound_squat', match: (e) => /присед|squat|жим.*ног|leg.?press|хак|hack/i.test(e.name) && !/над голов|overhead|пистол|pistol|split|выпад|lunge|болгар|bulgarian|гоблет|goblet|гантел|сисси|sissy|поясн|belt/i.test(e.name) },
    { name: 'lunge_bulgarian', match: (e) => /выпад|lunge|болгар|bulgarian|гоблет|goblet|фронт.*присед|front.*squat|split.*squat|присед.*ножниц/i.test(e.name) && !/сисси|sissy/i.test(e.name) },
    { name: 'sissy_lengthened', match: (e) => /сисси|sissy|наклон.*назад|reverse.*nordic|обратн.*скандинав/i.test(e.name) },
    { name: 'extension', match: (e) => /разгибан.*ног|leg.?extension/i.test(e.name) },
    { name: 'belt_stepup', match: (e) => /поясн.*присед|belt.?squat|step.?up|вставан.*скам|зашагиван/i.test(e.name) },
  ],
  hamstrings: [
    // Волна-1 (аудит 2026-09): seated_curl ПЕРЕД curl — раньше `curl`
    // (/сгибан.*ног/) перехватывал «сгибания ног сидя», класс seated_curl был
    // недостижим, и P9-мультиугол не различал лежа/сидя (мёртвое покрытие).
    { name: 'seated_curl', match: (e) => /сгибан.*сидя|seated.*curl/i.test(e.name) },
    { name: 'curl', match: (e) => /сгибан.*ног|leg.?curl|сгибания ног/i.test(e.name) },
    // Plotkin 2023: hip thrust — гликово-специфичен (хамсы ~0 роста); мост/траст живут в классе
    // glutes.hip_thrust. Здесь только шарнир таза: RDL/гакк-на-бицепс/колодец|колодце.
    { name: 'rdl_bridge', match: (e) => /румын|rdl|гакк.*бицепс|hack.*(hamstring|колодец|колодце)|колодец|колодце/i.test(e.name) },
    { name: 'good_morning', match: (e) => /гудморнинг|good.?morning|гиперэкстенз|back.?extension/i.test(e.name) },
    { name: 'nordic_ghr', match: (e) => /норд|nordic|glute.?ham|ghr/i.test(e.name) },
    { name: 'lunge', match: (e) => /выпад|lunge/i.test(e.name) },
  ],
  glutes: [
    { name: 'hip_thrust', match: (e) => /ягодичн.*мост|hip.?thrust|glute.?bridge/i.test(e.name) },
    { name: 'squat_variant', match: (e) => /присед|squat|выпад|lunge|болгар/i.test(e.name) },
    { name: 'kickback', match: (e) => /отведен.*ног|kick.?back|мах.*ног|glute.?kick/i.test(e.name) },
    { name: 'abduction', match: (e) => /отведен.*бедр|abduction|разведен.*ног/i.test(e.name) },
    { name: 'extension', match: (e) => /гиперэкстенз|back.?extension|45.?degree/i.test(e.name) },
  ],
  calves: [
    { name: 'standing_calf', match: (e) => /подъём.*носки.*стоя|подъем.*носки.*стоя|standing.*calf|calf.*stand/i.test(e.name) },
    { name: 'seated_calf', match: (e) => /подъём.*носки.*сидя|подъем.*носки.*сидя|seated.*calf|calf.*seat/i.test(e.name) },
    { name: 'donkey_calf', match: (e) => /ослин|donkey.*calf|наклон.*носки/i.test(e.name) },
  ],
  biceps: [
    { name: 'barbell_curl', match: (e) => /сгибан.*штанг|barbell.*curl|подъём.*штанг.*бицепс|подъем.*штанг.*бицепс/i.test(e.name) && !/молот|наклон|проповед|концентр/i.test(e.name) },
    { name: 'incline_lengthened', match: (e) => /сгибан.*наклон|incline.*curl|сгибан.*скам.*наклон/i.test(e.name) },
    { name: 'hammer_brachialis', match: (e) => /молот|hammer.*curl/i.test(e.name) },
    { name: 'preacher_shortened', match: (e) => /проповед|preacher|концентр|concentration|спайдер|spider/i.test(e.name) },
    { name: 'cable_constant', match: (e) => /сгибан.*блок|cable.*curl|бицепс.*блок/i.test(e.name) },
    { name: 'dumbbell_curl', match: (e) => /сгибан.*гантел|dumbbell.*curl|бицепс.*гантел/i.test(e.name) && !/молот|наклон|проповед|концентр/i.test(e.name) },
  ],
  triceps: [
    // 26.09.2026 (аудит): «Французский жим» — это extension (длинная головка), а не
    // close-grip press. Убран `француз.*жим` из press_closegrip (он матчился первым
    // и крал весь french-класс у extension_overhead).
    { name: 'press_closegrip', match: (e) => /жим.*узк|close.?grip/i.test(e.name) },
    { name: 'extension_overhead', match: (e) => /разгибан.*из.?за|overhead.*triceps|француз|french/i.test(e.name) },
    { name: 'pushdown', match: (e) => /разгибан.*блок|pushdown|трицепс.*блок|канат.*рукоят/i.test(e.name) },
    { name: 'dips_triceps', match: (e) => /отжим.*брус|dip|брусь/i.test(e.name) },
  ],
  abs: [
    { name: 'crunch', match: (e) => /скручиван|crunch|пресс.*скручив/i.test(e.name) && !/блок|кроссовер|верхн|cable/i.test(e.name) },
    { name: 'leg_raise', match: (e) => /подъём.*ног|подъем.*ног|leg.?raise|подниман.*ног/i.test(e.name) },
    { name: 'cable_crunch', match: (e) => /пресс.*блок|cable.*crunch|скручиван.*(блок|кроссовер|верхн)/i.test(e.name) || /^(cable_crunch|cable_crunch_v2|crunch_cable_kneeling)$/i.test(e.id || '') },
  ],
  // Плечи: три головки — три угла (середина/задняя/передняя + вертикальный жим).
  // Дельты — топ слабых зон, без угловых классов стимул-карта слепая.
  shoulders: [
    { name: 'overhead_press', match: (e) => (/жим.*(стоя|сидя)|overhead.*press|военн.*жим|\b-ohp\b|^ohp|push.?press|арнольд|arnold/i.test(e.name) || /^(ohp|db_press|ohp_seated|push_press)$/i.test(e.id || '')) && !/наклон.*скам|incline.*bench/i.test(e.name) },
    // 26.09.2026 (аудит): добавлен lateral_raise_single («Махи одной рукой в наклоне») —
    // раньше не попадал ни в один класс плеч (махи.*сторон/гантел его не ловили).
    { name: 'lateral_raise', match: (e) => /махи.*сторон|разведен.*сторон|lateral.*raise|махи.*гантел|махи.*рукой/i.test(e.name) || /^(lateral_raise|cable_lateral|lateral_raise_single)$/i.test(e.id || '') || e.substitutionGroup === 'lat_delt_iso' },
    { name: 'rear_delt', match: (e) => /задн.*дельт|rear.?delt|лиц.*тяга|face.?pull|обратн.*(бабоч|дельт)/i.test(e.name) || /^(rear_delt_fly|rear_delt_machine|face_pull|face_pull_sh)$/i.test(e.id || '') },
    { name: 'upright_row', match: (e) => /тяга.*подбород|upright/i.test(e.name) },
  ],
  forearms: [
    { name: 'wrist_flexion', match: (e) => /сгибан.*запяст|сгибан.*кист|wrist.*curl|сгибан.*предплеч/i.test(e.name) },
    { name: 'wrist_extension', match: (e) => /разгибан.*запяст|разгибан.*кист|wrist.*extension|обратн.*сгибан.*кист|reverse.*curl/i.test(e.name) },
    { name: 'hammer_roller', match: (e) => /молот.*предплеч|hammer.*forearm|валик|roller|пронац/i.test(e.name) },
  ],
  traps: [
    { name: 'shrug_vertical', match: (e) => /шраг.*(штанг|гантел|смит)|shrug.*(bar|db|dumbbell)/i.test(e.name) },
    { name: 'shrug_cable', match: (e) => /шраг.*блок|shrug.*cable/i.test(e.name) },
    { name: 'upright_trap', match: (e) => /тяга.*подбород|upright.*row|протяжк/i.test(e.name) },
  ],
  lower_back: [
    { name: 'back_extension', match: (e) => /гиперэкстенз|back.*extension|разгибан.*спины/i.test(e.name) },
    { name: 'good_morning', match: (e) => /гудморнинг|good.?morning|наклон.*штанг/i.test(e.name) },
  ],
};

/**
 * FIX-B4: lengthenedBonus — приоритет упражнениям в растянутой позиции.
 * Schoenfeld 2022, Maeo 2023: длина мышцы при натяжении — ключевой драйвер гипертрофии.
 * RDL > stiff-leg deadlift, incline curl > preacher curl, sissy squat > leg extension.
 * P2-4: trainingFocus модулирует бонус — strength меньше заботит растяжение
 * (механическое натяжение важнее), endurance больше (метаболический стресс + растяжение).
 */
export function lengthenedBonus(name: string, focus?: BBTrainingFocus): number {
  const n = (name || '').toLowerCase();
  if (/наклон.*скам|incline|наклонн|rdl|румынская|good.?morning|гудморнинг|сисси|sissy|overhead.*tricep|француз|french|за голов|behind.?neck|сгибан.*наклон|incline.*curl|пуловер|pullover|дефицит|deficit|атг|atg|глубок.*присед|ass.?to.?grass/i.test(n)) {
    const mult = focus === 'strength' ? 0.5 : focus === 'endurance' ? 1.5 : 1.0;
    return Math.round(10 * mult);
  }
  return 0;
}

/**
 * Волна-1 (аудит 2026-09): флаг-осведомлённый lengthened-бонус.
 * Каталог несёт `stretchPhase` (109 записей) — раньше он НЕ читался, всё решал
 * regex по имени. Здесь флаг уважается: если regex не поймал, но каталог
 * помечает упражнение растянутой фазой — бонус выдаётся (и наоборот).
 */
export function lengthenedBonusForExercise(ex: { name?: string; stretchPhase?: boolean }, focus?: BBTrainingFocus): number {
  const byName = lengthenedBonus(ex.name || '', focus);
  if (byName > 0) return byName;
  if ((ex as any).stretchPhase === true) {
    const mult = focus === 'strength' ? 0.5 : focus === 'endurance' ? 1.5 : 1.0;
    return Math.round(10 * mult);
  }
  return 0;
}

/**
 * Подобрать упражнения для мышцы с учётом multi-angle diversity.
 * Возвращает N упражнений из разных angle classes.
 */
export function selectDiverseExercises(
  pool: Exercise[],
  muscle: string,
  exerciseCount: number,
  usedIds: Set<string>,
  rotationNames: Set<string>,
  week: number,
  dayInRotation: number,
  weakPoints: string[] = [],
): Exercise[] {
  const classes = ANGLE_CLASSES[muscle];
  if (!classes || classes.length === 0 || pool.length === 0) return [];

  const diverse: Exercise[] = [];
  const usedIdsLocal = new Set(usedIds);

  const usedClassIdx = new Set<number>();
  for (let ci = 0; ci < classes.length; ci++) {
    const ac = classes[ci];
    if (diverse.length >= exerciseCount) break;
    let candidates = pool.filter(e => ac.match(e) && !usedIdsLocal.has((e as any).id) && !rotationNames.has((e as any).name));
    if (candidates.length === 0) continue;
    // offset для вариативности между неделями (не для первого класса)
    const offset = ci === 0 ? 0 : (week * 31 + dayInRotation * 17 + ci * 7) % candidates.length;
    const pick = candidates[offset];
    if (pick) {
      diverse.push(pick);
      usedIdsLocal.add((pick as any).id);
      usedClassIdx.add(ci);
    }
  }
  // Добрать до exerciseCount если не хватило — только из неиспользованных классов (не дублируем угол)
  for (const e of pool) {
    if (diverse.length >= exerciseCount) break;
    if (diverse.some(d => (d as any).id === (e as any).id) || usedIdsLocal.has((e as any).id)) continue;
    // проверить, что угол ещё не занят — иначе это дубль паттерна
    const clsIdx = classes.findIndex(c => c.match(e));
    if (clsIdx >= 0 && usedClassIdx.has(clsIdx)) continue;
    diverse.push(e);
    usedIdsLocal.add((e as any).id);
    if (clsIdx >= 0) usedClassIdx.add(clsIdx);
  }
  return diverse.slice(0, exerciseCount);
}

/* ═══════════════════════════════════════════════════════════════════
 * ЖЁСТКИЕ ГРУППЫ ЗАМЕНЫ (требование пользователя):
 * упражнения ВНУТРИ группы меняются ТОЛЬКО между собой (в один день могут
 * стоять все, между программами/неделями — ротация членов группы), и каждая
 * группа ОБЯЗАНА быть представлена в сессии мышцы (если группа доступна в пуле).
 *
 * Грудь: разводки (гантели/пек-дек) + жим под углом 30° (гантели/Смит/штанга).
 * Спина: тяга верхнего блока (широкий прямой/параллельный хват), тяга двух
 * гантелей лёжа на скамье (seal), Т-тяга.
 * Бицепс бедра: сгибания ног (лёжа/сидя), гакк на бицепс/«колодец|колодце» (нет в
 * каталоге — группа сработает, если появится), румынская тяга.
 * Квадрицепс: приседания со штангой/гакк, разгибания ног сидя.
 * ═══════════════════════════════════════════════════════════════════ */
export interface StrictExerciseGroup {
  key: string;
  label: string;
  ids?: string[];
  re?: RegExp;
  /** Имена, НЕ входящие в группу (например, жимы не попадают в разводки). */
  not?: RegExp;
}

export const STRICT_EXERCISE_GROUPS: Record<string, StrictExerciseGroup[]> = {
  chest: [
    {
      key: 'chest_fly', label: 'Разводка гантелей / пек-дек (бабочка)',
      ids: ['fly_db', 'pec_deck'],
      re: /разводк.*гантел|пек.?дек|бабоч|butterfly|pec.?deck/i,
    },
    {
      key: 'chest_incline', label: 'Жим под углом 30° (гантели/Смит/штанга)',
      ids: ['incline_bar', 'incline_db', 'smith_incline'],
      re: /жим.*(наклон|incline)|наклон.*жим/i,
      not: /тренаж|machine/i,
    },
  ],
  back: [
    {
      key: 'back_pulldown', label: 'Тяга верхнего блока широким хватом (прямой/параллельный)',
      ids: ['pulldown_wide', 'pulldown_vbar'],
      re: /тяга верхнего блока.*(широк|v-|параллел|нейтр)/i,
    },
    {
      key: 'back_seal', label: 'Тяга двух гантелей к поясу лёжа на скамье',
      ids: ['row_seal'],
      re: /тяга.*(л[её]жа на скамь|двух гантел)|seal.?row/i,
    },
    {
      key: 'back_tbar', label: 'Т-тяга',
      ids: ['row_tbar', 'tbar_row_v2'],
      re: /т-?гриф|т-тяга|t.?bar/i,
    },
  ],
  hamstrings: [
    {
      key: 'ham_curl', label: 'Сгибание ног лёжа/сидя',
      ids: ['leg_curl', 'leg_curl_lying', 'lying_leg_curl', 'leg_curl_seated', 'leg_curl_seated_v2', 'seated_leg_curl'],
      re: /сгибан.*ног|leg.?curl/i,
      not: /стоя|одной ног|single|nordic|норд/i,
    },
    {
      key: 'ham_hack', label: 'Гакк на бицепс бедра / приседания в колодце',
      ids: ['hack_squat_ham', 'well_squat'],
      re: /гакк.*бицепс|hack.*(ham|бицепс)|колодец|колодце/i,
    },
    {
      key: 'ham_rdl', label: 'Румынская тяга',
      ids: ['rdl', 'rdl_db', 'rdl_v2', 'deadlift_romanian', 'b_stance_rdl'],
      re: /румын|rdl/i,
    },
  ],
  quads: [
    {
      key: 'quad_squat', label: 'Приседание со штангой/гакк',
      ids: ['squat', 'squat_bar', 'front_squat', 'front_squat_v2', 'front_squat_v3', 'front_squat_clean', 'squat_ssb', 'squat_smith', 'squat_lowbar',
        'squat_pause', 'squat_tempo', 'squat_anderson', 'squat_box', 'squat_zercher',
        'hack_squat', 'hack_squat_v2', 'hack_squat_reverse'],
      re: /присед|squat|хак|hack|гакк|фронтальн/i,
      not: /жим.*ног|leg.?press|выпад|lunge|болгар|bulgarian|пистол|pistol|split|над голов|overhead|сисси|sissy|поясн|belt|пендул|pendulum|сумо|sumo|гоблет|goblet|рывков|snatch/i,
    },
    {
      key: 'quad_ext', label: 'Разгибания ног сидя',
      ids: ['leg_ext', 'leg_ext_v2', 'leg_ext_single', 'seated_leg_extension', 'single_leg_extension'],
      re: /разгибан.*ног|leg.?extension/i,
    },
  ],
  // Kassiano 2024 (женщины): leg press + SLDL + hip thrust дают +9.3% толщины glute max
  // против +6.0% без траста. NSCA Hodge 2023: 4 паттерна (thrust/squat+hinge/abduction).
  // Жёсткие группы попы: траст меняется только на траст, отведение — только на отведение.
  glutes: [
    {
      key: 'glute_thrust', label: 'Ягодичный мост / хип-траст',
      ids: ['hip_thrust', 'hip_thrust_barbell', 'hip_thrust_single', 'b_stance_hip_thrust', 'cable_hip_thrust',
        'glute_bridge', 'glute_bridge_v2', 'glute_bridge_barbell', 'single_leg_glute_bridge', 'banded_glute_bridge', 'bridge_walkout'],
      re: /ягодичн.*мост|hip.?thrust|glute.?bridge|вышагиван.*мост|bridge.?walkout/i,
    },
    {
      key: 'glute_abduction', label: 'Отведение бедра / кикбэк (верх попы)',
      ids: ['cable_kickback', 'donkey_kick'],
      re: /отведен.*(бедр|ног)|abduction|разведен.*ног|кикбэк|kick.?back|ослин.*удар|donkey.?kick|мах.*ног/i,
      not: /тяга.*лиц|face.?pull/i,
    },
  ],
  // Плечи: жим (масса) + махи в стороны (середина) + задняя дельта (осанка/толщина).
  // Жим меняется только на жим, махи — только на махи: иначе специализация средней дельты
  // тихо сползает в жимы, а задняя — в тяги спины.
  shoulders: [    {
      key: 'shoulder_press', label: 'Жим стоя/сидя (гантели/штанга)',
      ids: ['ohp', 'db_press', 'ohp_seated', 'push_press'],
      re: /жим.*(стоя|сидя)|overhead.*press|военн.*жим|арнольд|arnold/i,
      not: /наклон.*скам|incline.*bench|махи|lateral|задн.*дельт|rear.?delt|лиц.*тяга|face.?pull/i,
    },
    {
      key: 'shoulder_lateral', label: 'Махи в стороны (середина дельты)',
      ids: ['lateral_raise', 'lateral_raise_v2', 'cable_lateral', 'lateral_raise_cable', 'lateral_raise_machine', 'lateral_raise_single', 'leaning_lateral_raise'],
      re: /махи.*сторон|разведен.*сторон|lateral.*raise|махи.*гантел|махи.*одной рукой|отведен.*кроссовер/i,
      not: /жим|press|задн.*дельт|rear.?delt|лиц.*тяга|face.?pull|подбород|upright/i,
    },
    {
      key: 'shoulder_rear', label: 'Задняя дельта (махи в наклоне/тренажёр/лицевая)',
      ids: ['rear_delt_fly', 'rear_delt_machine', 'face_pull', 'face_pull_sh'],
      re: /задн.*дельт|rear.?delt|лиц.*тяга|face.?pull|обратн.*(бабоч|дельт)|махи.*наклон/i,
      not: /жим|press|махи.*сторон|lateral.*raise/i,
    },
  ],
  // Руки: каталог держит бицепс+трицепс в группе arms — строгие ключи идут по
  // каноническим мышцам (biceps/triceps), как их видит weak-зона и аудит.
  // База + брахиалис/длинная + пиковая: сгибание не меняется на разгибание никогда.
  biceps: [
    {
      key: 'bicep_base', label: 'Сгибания со штангой/гантелями (база)',
      ids: ['curl_bar', 'curl_bar_v2', 'curl_db', 'curl_db_standing', 'curl_ez', 'curl_cable', 'curl_21s'],
      re: /сгибан.*(штанг|гантел)|подъём.*штанг.*бицепс|подъем.*штанг.*бицепс|barbell.*curl|dumbbell.*curl|сгибан.*блок|cable.*curl|21-.*сгибан/i,
      not: /молот|hammer|наклон|incline|проповед|preacher|концентр|concentrat|пауч|spider|трицепс|tricep|француз|разгибан/i,
    },
    {
      key: 'bicep_hammer', label: 'Молотки (брахиалис)',
      ids: ['hammer_curl', 'curl_hammer', 'curl_reverse'],
      re: /молот|hammer.*curl|обратн.*сгибан|reverse.*curl/i,
      not: /трицепс|tricep|разгибан/i,
    },
    {
      key: 'bicep_peak', label: 'Пиковая: проповедник/концентрация/паук + наклонная',
      ids: ['preacher_curl', 'curl_concentration', 'curl_spider', 'curl_spider_db', 'curl_incline', 'incline_db_curl', 'incline_curls', 'curl_db_incline_45', 'curl_cable_high'],
      re: /проповед|preacher|концентр|concentrat|пауч|spider|сгибан.*наклон|incline.*curl|скотт/i,
      not: /молот|hammer|трицепс|tricep|разгибан/i,
    },
  ],
  triceps: [
    {
      key: 'tricep_push', label: 'Разгибания на блоке/кикбэк (латеральная)',
      ids: ['kickback', 'tricep_cable', 'tricep_pushdown_rope', 'tricep_pushdown_bar'],
      re: /разгибан.*блок|pushdown|трицепс.*блок|канат|кикбэк|kickback|разгибан.*гантел/i,
      not: /из.?за|overhead|француз|french|жим|press|брус|dip/i,
    },
    {
      key: 'tricep_overhead', label: 'Разгибания из-за головы (длинная)',
      ids: ['overhead_tricep_ext', 'tricep_overhead_rope', 'overhead_tricep_db_both', 'db_skullcrusher', 'french_press_bar', 'french_press_db', 'tate_press'],
      re: /разгибан.*из.?за|overhead.*triceps|француз|french|череп|skull/i,
      not: /разгибан.*блок.*вниз|pushdown|жим.*узк|close.?grip|брус|dip|груд|chest/i,
    },
    {
      key: 'tricep_press', label: 'Жимовая база: брусья/узкий жим',
      ids: ['dips_tricep', 'bench_dips', 'bench_closegrip', 'jm_press'],
      re: /отжим.*брус|dip|брусь|жим.*узк|close.?grip|обратн.*отжиман/i,
      not: /груд|chest|разгибан.*блок|pushdown|из.?за|overhead|француз/i,
    },
  ],
  forearms: [
    {
      key: 'forearm_flex', label: 'Сгибания запястий (сгибатели)',
      ids: ['wrist_curl', 'wrist_curl_behind'],
      re: /сгибан.*запяст|сгибан.*кист|wrist.*curl/i,
      not: /разгибан|extension|обратн|reverse|молот|hammer/i,
    },
    {
      key: 'forearm_ext', label: 'Разгибания запястий (разгибатели)',
      ids: ['wrist_extension', 'reverse_wrist_curl', 'wrist_roller'],
      re: /разгибан.*запяст|разгибан.*кист|wrist.*extension|обратн.*сгибан|reverse.*curl|валик|roller/i,
      not: /сгибан.*запяст.*сидя|hammer/i,
    },
  ],
  traps: [
    {
      key: 'trap_shrug', label: 'Шраги (гантели/штанга/Смит)',
      ids: ['shrug_db', 'shrug_bar', 'shrug_smith'],
      re: /шраг/i,
      not: /тяга.*подбород|upright/i,
    },
    {
      key: 'trap_upright', label: 'Тяга к подбородку (трапеции/дельты)',
      ids: ['upright_row', 'upright_row_cable'],
      re: /тяга.*подбород|upright.*row|протяжк/i,
      not: /шраг|shrug/i,
    },
  ],
};

/** Проверить, входит ли упражнение в жёсткую группу (по id или имени). */
export function strictGroupMatches(ex: { id?: string; name?: string }, g: StrictExerciseGroup): boolean {
  if (g.ids && ex.id && g.ids.includes(ex.id)) return true;
  if (g.not && ex.name && g.not.test(ex.name)) return false;
  if (g.re && ex.name && g.re.test(ex.name)) return true;
  return false;
}

/** Группа, в которую входит упражнение (для свопа: менять ТОЛЬКО внутри группы). */
export function strictGroupForExercise(ex: { id?: string; name?: string }, muscle?: string): StrictExerciseGroup | undefined {
  const groups = muscle
    ? (STRICT_EXERCISE_GROUPS[muscle] || [])
    : Object.values(STRICT_EXERCISE_GROUPS).flat();
  return groups.find(g => strictGroupMatches(ex, g));
}

/** Члены группы из каталога — кандидаты на замену упражнения (свод-модал). */
export function strictGroupMembersOf(ex: { id?: string; name?: string }, muscle?: string): Exercise[] {
  const g = strictGroupForExercise(ex, muscle);
  if (!g) return [];
  return EXERCISE_CATALOG.filter(c => strictGroupMatches(c, g));
}

/**
 * Pass покрытия жёстких групп для сессии мышцы (buildSession):
 * каждая группа, доступная в пуле, обязана быть представлена в exDatas.
 *
 * Политика (сохраняет объёмную модель и finalize-балансы неизменными):
 *  - ТОЛЬКО замена, без добавления слотов: количество упражнений мышцы и
 *    делитель pl.sets/exDatas.length не меняются (weeklySets инвариантны);
 *  - кандидат выбирается В ПРЕДЕЛАХ ТОГО ЖЕ углового класса (ANGLE_CLASSES),
 *    что и заменяемое упражнение — width/thickness и прочие балансы
 *    финализатора не сдвигаются; если в том же классе кандидатов нет —
 *    группа не форсируется (ротация недель принесёт её позже);
 *  - заменяемый элемент НЕ является единственным представителем другой
 *    обязательной группы (иначе создадим дыру); lead (позиция 0) НЕ трогается;
 *  - выбор детерминирован (лучший _score из пула, без freshness недели) —
 *    primary-упражнения стабильны между неделями (включая deload);
 *  - применяется и для primary-, и для accessory-мышц (upper_lower: хамы бывают
 *    только accessory — ham_hack иначе выпадал из программы целиком).
 */
export function ensureStrictGroupCoverage(
  exDatas: any[],
  pool: any[],
  muscle: string,
  exerciseCount: number,
  sessionSelectedIds: string[],
  sessionSelectedNames: string[],
  // P2-5 (аудит 2026-11): фаза нужна тай-брейку по SFR внутри группы — у
  // `sfrSelectionBonus` lengthened-упражнение получает +3 только в intensification.
  opts?: { isPrimary?: boolean; rotationMode?: string; avoidPatterns?: string[]; phase?: string },
): void {
  // Аудит Sep 2026: покрытие работало только на primary-сессиях — на upper_lower
  // хамы бывают только accessory, и ham_hack (гакк-бицепс/колодец|колодце) выпадал из
  // программы целиком. Same-class замена объём-нейтральна: разрешаем и для
  // accessory при ≥2 упражнениях мышцы в сессии. forbid = запрет ротации без правок.
  if (opts?.rotationMode === 'forbid') return;
  const groups = STRICT_EXERCISE_GROUPS[muscle];
  if (!groups || groups.length === 0 || exDatas.length < 2) return;
  // Паттерн группы — по первому члену пула (члены пула — записи каталога,
  // derivePattern на них детерминирован и совпадает с отбором).
  const groupPattern = (g: any): string => {
    try {
      const m = pool.find(ex => strictGroupMatches(ex, g)) || exDatas.find(ex => strictGroupMatches(ex, g));
      if (!m) return 'unknown';
      return derivePattern(m);
    } catch { return 'unknown'; }
  };
  for (const g of groups) {
    if (exDatas.some(ex => strictGroupMatches(ex, g))) continue;
    // A/B-ротация: паттерн из avoid-списка не форсируем (придёт в sibling-сессии),
    // но мышцу без движений не оставляем (exDatas непуст — проверено выше).
    if (opts?.avoidPatterns && opts.avoidPatterns.length > 0 && opts.avoidPatterns.includes(groupPattern(g))) continue;
    const poolMembers = pool.filter(ex => strictGroupMatches(ex, g));
    if (poolMembers.length === 0) continue; // группа недоступна (нет в каталоге/оборудовании)
    // Ищем заменяемый элемент: последний, НЕ являющийся единственным
    // представителем другой обязательной группы (иначе создадим дыру).
    let idx = -1;
    for (let i = exDatas.length - 1; i >= 1; i--) {
      const d = exDatas[i];
      const onlyRep = groups.some(other => other !== g
        && strictGroupMatches(d, other)
        && !exDatas.some((x, xi) => xi !== i && strictGroupMatches(x, other)));
      if (!onlyRep) { idx = i; break; }
    }
    // Lead-compound (позиция 0) НЕ трогаем никогда — стабильность дня.
    if (idx < 0) continue;
    const replaced = exDatas[idx];
    // Кандидат — ТОЛЬКО члены группы в том же угловом классе, что и заменяемое
    // упражнение: width/thickness и прочие паттерны финализатора не сдвигаются,
    // indirect-перекрытия рук не меняются. Если в том же классе кандидатов нет —
    // группа не форсируется (ротация недель принесёт её позже).
    // Аудит Sep 2026 (плюр relaxed-гейта): кандидат не должен дублировать
    // имя/паттерн, ОСТАЮЩИЕСЯ в сессии после замены (same-class замена сама
    // несёт паттерн заменяемого — он уходит) — иначе 2× leg extension
    // (leg_ext + leg_ext_v2 одно имя) или 2× isolation_legs_ham
    // (leg curl + nordic) — нарушение инварианта «1 изоляция-паттерн/сессия».
    const existingPatterns = new Set<string>();
    for (let pi = 0; pi < exDatas.length; pi++) {
      if (pi === idx) continue;
      try { existingPatterns.add(derivePattern(exDatas[pi])); } catch { /* unknown — игнор */ }
    }
    // Гвард только на ИЗОЛЯЦИОННЫЕ паттерны: инвариант аудита — «1 изоляция-
    // паттерн/сессия на мышцу». Шарниры (RDL + гакк + good morning) легитимно
    // сосуществуют — гвард на hinge ломал покрытие ham_hack.
    const isoPatternDup = (m: any): boolean => {
      try {
        const p = derivePattern(m);
        return /^isolation/.test(p) && existingPatterns.has(p);
      } catch { return false; }
    };
    const remainingNames = new Set(exDatas.filter((_, pi) => pi !== idx).map(d => d.name));
    const isFreshCandidate = (m: any): boolean =>
      !remainingNames.has(m.name) && !exDatas.some(d => d.id === m.id);
    const classes = ANGLE_CLASSES[muscle] || [];
    const sameClass = poolMembers.filter(m =>
      classes.some(ac => ac.match(replaced) && ac.match(m))
       && isFreshCandidate(m)
       && !isoPatternDup(m));
    // Fallback: если в том же классе кандидатов нет — берём любого члена группы (любой угол), чтобы группа всё же появилась
    const candidates = sameClass.length > 0
      ? sameClass
      : poolMembers.filter(m => isFreshCandidate(m) && !isoPatternDup(m));
    if (candidates.length === 0) continue;
    // P1: SFR-тай-брейк среди равных по _score (высокий SFR предпочтителен для
    // изоляций/машин — это группы strict-замены: разводки/сгибания и т.п.).
    // P2-5 (аудит 2026-11): фаза бралась жёстко 'accumulation', поэтому бонус
    // lengthened-профиля (+3 в intensification) в тай-брейке не срабатывал никогда,
    // и в тяжёлой фазе группа добиралась коротким/средним амплитудным вариантом.
    // Без явной фазы поведение остаётся прежним (accumulation) — обратная совместимость.
    const sfrPhase = opts?.phase || 'accumulation';
    const best = candidates.slice().sort((a, b) => {
      const sa = (a._score ?? 0) + personalSfrScoringPenalty(a);
      const sb = (b._score ?? 0) + personalSfrScoringPenalty(b);
      if (sa !== sb) return sb - sa;
      return sfrSelectionBonus(b, sfrPhase) - sfrSelectionBonus(a, sfrPhase);
    })[0];
    if (!best) continue;
    exDatas[idx] = best;
    const iId = sessionSelectedIds.indexOf(replaced.id);
    if (iId >= 0) sessionSelectedIds[iId] = best.id; else sessionSelectedIds.push(best.id);
    const iNm = sessionSelectedNames.indexOf(replaced.name);
    if (iNm >= 0) sessionSelectedNames[iNm] = best.name; else sessionSelectedNames.push(best.name);
  }
}
