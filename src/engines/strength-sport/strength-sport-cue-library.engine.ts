/**
 * strength-sport-cue-library.engine.ts — библиотека «ошибка → причина → cue → дрилл»
 * для тяжёлой атлетики и стронга (Technique Doctor без CV).
 *
 * Каждая запись — стабильный тег ошибки (для make/miss-лога), причина, короткий
 * cue на выполнение и 1–3 конкретных дрилла. Формулировки и источники взяты из
 * уже существующего контента репозитория:
 *  - strength-sport-ta-corrective.engine.ts (Everett/Catalyst, QWA, PoinT GO,
 *    Torokhtiy 2025, Big Bend 2024, Burgener);
 *  - strength-sport-sm-corrective.engine.ts (Winwood 2018/2026, Heezza/JMStrength,
 *    Harris/Cerberus/Forge stone, McGill, IUSCA 2026);
 *  - strength-sport-exercise-why.ts (SS_TECHNIQUE, семейства и источники).
 *
 * Новых медицинских/исследовательских ссылок здесь нет: уровень — экспертное/
 * методическое правило (РКИ по cue/дриллам в соревновательной ТА нет).
 * Чистый движок, без UI/storage.
 */

import type { StrengthSportEvidenceTag } from './strength-sport.types';

export type CueLift = 'snatch' | 'clean' | 'jerk' | 'squat' | 'pull' | 'strongman';

export interface CueEntry {
  /** Стабильный тег (snake_case), напр. 'snatch_early_pull'. */
  id: string;
  /** Короткое название ошибки по-русски. */
  label: string;
  lifts: CueLift[];
  /** Причина (1 предложение). */
  cause: string;
  /** Короткая фраза-cue для выполнения. */
  cue: string;
  /** 1–3 конкретных дрилла. */
  drills: string[];
  source: string;
  evidence: StrengthSportEvidenceTag;
}

const EXPERT_DESIGN = 'методика/экспертное правило (РКИ по cue/дриллам в соревновательной ТА нет)';

function expert(source: string, note = 'ориентир для техники, не диагноз'): StrengthSportEvidenceTag {
  return { source, design: EXPERT_DESIGN, level: 'expert', note };
}

/**
 * Общая пометка об уровне доказательности библиотеки.
 * Уровни: expert/методика; это не медицинская рекомендация и не диагноз.
 */
export const CUE_LIBRARY_SOURCE_NOTE =
  'Уровень доказательности: экспертное/методическое правило (Everett/Catalyst, IWF/QWA, Burgener, PoinT GO, Torokhtiy, Big Bend, Winwood, Heezza/Harris/Cerberus/McGill). РКИ по cue/дриллам в соревновательной ТА нет — это ориентир для техники, не диагноз.';

export const CUE_LIBRARY: CueEntry[] = [
  // ── РЫВОК ──
  {
    id: 'snatch_early_pull',
    label: 'Ранний отрыв в рывке',
    lifts: ['snatch', 'pull'],
    cause: 'Старт без натяга: таз обгоняет плечи и гриф отрывается от пола раньше, чем включаются ноги.',
    cue: 'Толкай пол, а не тяни гриф — плечи над грифом, спина одним углом.',
    drills: [
      'Рывок с паузой 2 с у пола: 3×3 @65%',
      'Lift-off до колена + возврат: 4×4 @80%',
      'Slow-pull 3 с до колена: 3×3 @60%',
    ],
    source: 'Everett (Catalyst Athletics, 2013); TA_CORRECTIVES: pause_snatch, snatch_liftoff, slow_pull_snatch',
    evidence: expert(
      'Everett (Catalyst Athletics, 2013); TA_CORRECTIVES: pause_snatch, snatch_liftoff, slow_pull_snatch',
    ),
  },
  {
    id: 'snatch_bar_forward',
    label: 'Штанга вперёд на приёме',
    lifts: ['snatch'],
    cause: 'Гриф уходит дугой вперёд от тела после подрыва — теряется вертикаль и приём смещается на носки.',
    cue: 'Гриф скользит по бёдрам и уходит под себя, а не перед собой.',
    drills: [
      'Hang-рывок с высокого виса: 5×3 @60%',
      'Рывок без движения стоп (no-feet): 3×3 @65%',
      'Рывок с паузой у колена: 3×3 @65%',
    ],
    source: 'QWA (матрица ошибок); Torokhtiy 2025; TA_CORRECTIVES: high_hang_snatch, nofeet_snatch, pause_snatch',
    evidence: expert(
      'QWA (матрица ошибок); Torokhtiy 2025; TA_CORRECTIVES: high_hang_snatch, nofeet_snatch, pause_snatch',
    ),
  },
  {
    id: 'snatch_shallow_catch',
    label: 'Мягкий приём и недобор глубины в рывке',
    lifts: ['snatch'],
    cause:
      'Страх ухода в глубокий сед и слабая оверхед-позиция: атлет встречает штангу высоко и ловит её мягкими руками.',
    cue: 'Уходи под гриф резко — приём напряжением, руки пробивают вверх.',
    drills: [
      'Рывковый баланс (snatch balance): 4×3 @60%',
      'Оверхед-присед с паузой 3 с: 4×5 @55%',
      'Drop-рывок: 5×3 @50%',
    ],
    source:
      'Everett (Catalyst Athletics, 2013); PoinT GO 2026; TA_CORRECTIVES: snatch_balance, overhead_squat_v2, drop_snatch',
    evidence: expert(
      'Everett (Catalyst Athletics, 2013); PoinT GO 2026; TA_CORRECTIVES: snatch_balance, overhead_squat_v2, drop_snatch',
    ),
  },
  {
    id: 'snatch_late_turnover',
    label: 'Поздний подрыв и медленный уход в рывке',
    lifts: ['snatch'],
    cause: 'После контакта атлет ждёт, пока штанга поднимется выше, вместо мгновенного ухода вниз.',
    cue: 'После контакта — резко вниз, локти вверх и вокруг.',
    drills: ['Высокий рывок (tall snatch): 5×3 @40%', 'Hang-рывок с высокого виса: 5×3 @60%', 'Масл-рывок: 3×4 @55%'],
    source:
      'Torokhtiy 2025 (медленный turnover); Everett; TA_CORRECTIVES: tall_snatch, high_hang_snatch, muscle_snatch',
    evidence: expert(
      'Torokhtiy 2025 (медленный turnover); Everett; TA_CORRECTIVES: tall_snatch, high_hang_snatch, muscle_snatch',
    ),
  },
  {
    id: 'snatch_overhead_unstable',
    label: 'Нестабильный оверхед и дожим в рывке',
    lifts: ['snatch'],
    cause:
      'Недостаточная подвижность грудного отдела и плеч или мягкий локтевой замок: гриф гуляет над головой и доводится руками.',
    cue: 'Лопатки вместе, рёбра вниз — гриф над серединой стопы, локти прямые.',
    drills: [
      'Удержание оверхеда 5–8 с: 3×1 @80%',
      'Оверхед-присед с паузой 3 с: 4×5 @55%',
      'Жим Сотса из седа: 3×5 @30%',
    ],
    source: 'PoinT GO overhead; Torokhtiy mobility; TA_CORRECTIVES: overhead_hold, overhead_squat_v2, sots_press',
    evidence: expert(
      'PoinT GO overhead; Torokhtiy mobility; TA_CORRECTIVES: overhead_hold, overhead_squat_v2, sots_press',
    ),
  },

  // ── ВЗЯТИЕ ──
  {
    id: 'clean_early_pull',
    label: 'Ранняя тяга в взятии',
    lifts: ['clean', 'pull'],
    cause: 'Таз и спина начинают движение раньше ног, гриф отрывается от голеней и уходит вперёд.',
    cue: 'Грудь выше, руки-канаты — толкай ногами до колена.',
    drills: ['Взятие с дефицита: 4×3 @70%', 'Взятие с паузой на колене: 3×3 @65%', 'Lift-off взятия: 4×4 @80%'],
    source: 'QWA отрыв; Everett segment; TA_CORRECTIVES: deficit_clean, pause_clean, snatch_liftoff',
    evidence: expert('QWA отрыв; Everett segment; TA_CORRECTIVES: deficit_clean, pause_clean, snatch_liftoff'),
  },
  {
    id: 'clean_slow_turnover',
    label: 'Медленный подворот в взятии',
    lifts: ['clean'],
    cause: 'Локти разворачиваются поздно: атлет ждёт, пока штанга поднимется выше, и не успевает уйти под неё.',
    cue: 'Локти — выстрел вверх и вокруг, встречай гриф на плечах.',
    drills: ['Взятие с высокого виса: 5×3 @60%', 'Высокий подъём (tall clean): 5×3 @40%', 'Масл-взятие: 3×4 @55%'],
    source: 'Torokhtiy 2025 (turnover); Everett; TA_CORRECTIVES: high_hang_clean, tall_clean, muscle_clean',
    evidence: expert('Torokhtiy 2025 (turnover); Everett; TA_CORRECTIVES: high_hang_clean, tall_clean, muscle_clean'),
  },
  {
    id: 'clean_low_elbows',
    label: 'Низкие локти и гриф на запястьях во взятии',
    lifts: ['clean'],
    cause: 'Слабая фронт-стойка: локти опускаются, гриф съезжает на кисти и тянет корпус вперёд.',
    cue: 'Локти выше, грудь вверх — гриф лежит на плечах, а не на кистях.',
    drills: [
      'Фронтальный присед: 4×4 @80%',
      'Фронт-присед толчковым хватом: 3×5 @70%',
      'Удержание фронта 8 с: 3×1 @90%',
    ],
    source: 'Torokhtiy rack; TA_CORRECTIVES: front_squat, front_squat_clean_grip, front_rack_hold',
    evidence: expert('Torokhtiy rack; TA_CORRECTIVES: front_squat, front_squat_clean_grip, front_rack_hold'),
  },
  {
    id: 'clean_bar_crash',
    label: 'Штанга падает на атлета на приёме',
    lifts: ['clean'],
    cause: 'Встреча на согнутых руках и без активного приёма: штанга обрушивается на грудь вместо жёсткой фиксации.',
    cue: 'Встречай гриф напряжением и сразу уходи в сед — без удара в грудь.',
    drills: [
      'Взятие в стойку + пауза в седе: 4×3 @70%',
      'Взятие с высокого виса: 5×3 @60%',
      'Взятие с паузой на колене: 3×3 @65%',
    ],
    source: 'QWA приём; TA_CORRECTIVES: power_clean, high_hang_clean, pause_clean',
    evidence: expert('QWA приём; TA_CORRECTIVES: power_clean, high_hang_clean, pause_clean'),
  },
  {
    id: 'clean_knee_touch',
    label: 'Гриф обходит колени в взятии',
    lifts: ['clean', 'pull'],
    cause: 'Старт с грифом далеко от голеней: штанга идёт дугой вокруг колена и теряет вертикаль.',
    cue: 'Гриф скользит по голеням и бёдрам — таз назад, плечи над грифом.',
    drills: ['Взятие с паузой на колене: 3×3 @65%', 'Толчковая тяга: 4×4 @100%', 'RDL: 3×6 @60%'],
    source: 'QWA scoop ±5 см; TA_CORRECTIVES: pause_clean, clean_pull, rdl',
    evidence: expert('QWA scoop ±5 см; TA_CORRECTIVES: pause_clean, clean_pull, rdl'),
  },

  // ── ТОЛЧОК ──
  {
    id: 'jerk_dip_forward',
    label: 'Диагональный дип в толчке (подсед вперёд)',
    lifts: ['jerk'],
    cause: 'Вес на носках и потеря жёсткости корпуса: дип уходит диагональю вперёд, а не строго вниз.',
    cue: 'Dip на всей стопе, корпус вертикально, колени наружу.',
    drills: ['Толчковый подсед (dip): 4×4 @70%', 'Толчок с двойной паузой: 3×2 @65%', 'Dip с палкой у стены: 3×5'],
    source: 'QWA dip; Big Bend 2024; TA_CORRECTIVES: jerk_dip, double_pause_jerk',
    evidence: expert('QWA dip; Big Bend 2024; TA_CORRECTIVES: jerk_dip, double_pause_jerk'),
  },
  {
    id: 'jerk_no_drive',
    label: 'Короткий подсед и недожим в толчке',
    lifts: ['jerk'],
    cause: 'Ноги не доводят драйв, и атлет пытается выжать штангу руками вместо импульса ног.',
    cue: 'Ноги первыми — потом панч руками; локти выстрелом вверх.',
    drills: ['Швунг жимовой: 4×5 @70%', 'Высокий толчок (tall jerk): 5×3 @45%', 'Толчок с паузой в полуседе: 3×3 @65%'],
    source: 'Big Bend 2024 («ноги, потом панч»); QWA drive; TA_CORRECTIVES: push_press, tall_jerk, push_jerk_pause',
    evidence: expert(
      'Big Bend 2024 («ноги, потом панч»); QWA drive; TA_CORRECTIVES: push_press, tall_jerk, push_jerk_pause',
    ),
  },
  {
    id: 'jerk_split_short',
    label: 'Короткие ножницы и промах ногой',
    lifts: ['jerk'],
    cause: 'Подсед в ножницы слишком мелкий или разножка узкая — таз не успевает уйти под гриф.',
    cue: 'Ножницы поровну вперёд и назад, таз строго под грифом.',
    drills: [
      'Толчок в ножницы с паузой 2 с: 3×3 @60%',
      'Толчковый баланс: 4×3 @60%',
      'Выпады со штангой над головой: 3×5 @40%',
    ],
    source: 'QWA split; Big Bend 2024; TA_CORRECTIVES: split_pause, jerk_balance, oh_lunge',
    evidence: expert('QWA split; Big Bend 2024; TA_CORRECTIVES: split_pause, jerk_balance, oh_lunge'),
  },
  {
    id: 'jerk_pressout',
    label: 'Пресс в седе (дожим толчка руками)',
    lifts: ['jerk'],
    cause: 'Недожим ногами и мягкая фиксация: в ножницах штангу доводят руками вместо жёсткого локаута.',
    cue: 'Вставание в ножницах без дожима — зафиксируй вес над головой сразу.',
    drills: [
      'Удержание толчка в ножницах 5 с: 3×1 @85%',
      'Толчок в ножницы с паузой: 3×3 @60%',
      'Жим с упоров: 4×3 @75%',
    ],
    source: 'QWA; Big Bend 2024; TA_CORRECTIVES: jerk_support, split_pause, pin_press',
    evidence: expert('QWA; Big Bend 2024; TA_CORRECTIVES: jerk_support, split_pause, pin_press'),
  },
  {
    id: 'jerk_back_balance',
    label: 'Потеря равновесия назад в толчке',
    lifts: ['jerk'],
    cause: 'Таз уходит вперёд, драйв направлен назад от стопы — атлет теряет баланс за спиной.',
    cue: 'Таз под грифом, вес на середине стопы — толкай вверх, не назад.',
    drills: ['Толчковый баланс: 4×3 @60%', 'Толчок с паузой в ножницах 2 с: 3×3 @60%', 'Толчок из-за головы: 4×3 @75%'],
    source: 'QWA split; Big Bend 2024; TA_CORRECTIVES: jerk_balance, split_pause, behind_neck_jerk',
    evidence: expert('QWA split; Big Bend 2024; TA_CORRECTIVES: jerk_balance, split_pause, behind_neck_jerk'),
  },

  // ── ПРИСЕД ──
  {
    id: 'squat_chest_collapse',
    label: 'Провал груди в приседе',
    lifts: ['squat'],
    cause: 'Потеря жёсткости корпуса или таз уходит вперёд: грудь складывается, штанга тянет вперёд.',
    cue: 'Грудь вверх, таз между пяток, спина одним углом.',
    drills: ['Присед с паузой 3 с: 4×4 @70%', 'Фронтальный присед: 4×4 @75%', 'Темповый присед 3-0-1: 3×5 @65%'],
    source: 'Everett (Catalyst Athletics, 2013); TA_CORRECTIVES: pause_squat, front_squat_v2, tempo_squat',
    evidence: expert('Everett (Catalyst Athletics, 2013); TA_CORRECTIVES: pause_squat, front_squat_v2, tempo_squat'),
  },
  {
    id: 'squat_knee_valgus',
    label: 'Колени внутрь (вальгус) в приседе',
    lifts: ['squat'],
    cause: 'Слабый контроль отводящих мышц и стоп: колени заваливаются внутрь под нагрузкой.',
    cue: 'Колени — по носкам, стопы в пол.',
    drills: [
      'Присед с паузой 3 с и кью «колени наружу»: 4×4 @70%',
      'Темповый присед 3-0-1: 3×5 @65%',
      'Присед со штангой: 4×5 @80%',
    ],
    source: 'Общая силовая практика (СФП ТА); TA_CORRECTIVES: pause_squat, tempo_squat, back_squat',
    evidence: expert('Общая силовая практика (СФП ТА); TA_CORRECTIVES: pause_squat, tempo_squat, back_squat'),
  },
  {
    id: 'squat_heel_lift',
    label: 'Отрыв пяток в приседе',
    lifts: ['squat'],
    cause: 'Вес смещён на носки или ограничена подвижность голеностопа — пятки отрываются от пола.',
    cue: 'Вес на всей стопе, пятки в пол.',
    drills: ['Присед с паузой 3 с: 4×4 @70%', 'Оверхед-присед с палкой: 3×5', 'Присед к ящику: 3×5 @60%'],
    source: 'Общая силовая практика (СФП ТА); TA_CORRECTIVES: pause_squat, overhead_squat_v2',
    evidence: expert('Общая силовая практика (СФП ТА); TA_CORRECTIVES: pause_squat, overhead_squat_v2'),
  },
  {
    id: 'squat_depth_short',
    label: 'Недобор глубины в приседе',
    lifts: ['squat'],
    cause: 'Атлет останавливается выше параллели: не хватает контроля глубины или силы в нижней точке.',
    cue: 'Таз ниже параллели — зафиксируй глубину, не отбивай.',
    drills: ['Присед с паузой 3 с: 4×4 @70%', 'Темповый присед 3-0-1: 3×5 @65%', 'Гакк-присед: 3×8 @60%'],
    source: 'Everett (Catalyst Athletics, 2013); TA_CORRECTIVES: pause_squat, tempo_squat, hack_squat',
    evidence: expert('Everett (Catalyst Athletics, 2013); TA_CORRECTIVES: pause_squat, tempo_squat, hack_squat'),
  },

  // ── ТЯГА ──
  {
    id: 'pull_hips_rise',
    label: 'Таз рано вверх в тяге',
    lifts: ['pull'],
    cause: 'Старт без натяга и слабые ноги: таз поднимается раньше плеч, спина теряет угол.',
    cue: 'Спина одним углом, ногами в пол — таз не поднимать.',
    drills: ['Тяга с дефицита: 4×4 @80%', 'Тяга с паузой на колене: 3×4 @75%', 'Рывковая становая до колен: 4×4 @100%'],
    source: 'QWA start; Everett; TA_CORRECTIVES: deficit_pull, pause_pull, snatch_deadlift',
    evidence: expert('QWA start; Everett; TA_CORRECTIVES: deficit_pull, pause_pull, snatch_deadlift'),
  },
  {
    id: 'pull_round_back',
    label: 'Потеря нейтрали спины в тяге',
    lifts: ['pull'],
    cause: 'Гриф далеко от ног и нет контроля корпуса на старте — спина округляется под нагрузкой.',
    cue: 'Гриф близко к ногам, грудь выше — держи спину одним углом.',
    drills: ['Становая тяга: 4×4 @80%', 'Становая рывковым хватом: 3×4 @55%', 'RDL: 3×6 @60%'],
    source: 'QWA start; NSCA; TA_CORRECTIVES: deadlift, deadlift_snatch_grip, rdl',
    evidence: expert('QWA start; NSCA; TA_CORRECTIVES: deadlift, deadlift_snatch_grip, rdl'),
  },
  {
    id: 'pull_no_lockout',
    label: 'Нет полного выпрямления в тяге',
    lifts: ['pull'],
    cause: 'Преждевременный сгиб рук и неполное разгибание ног и трапеций на финише тяги.',
    cue: 'Полное выпрямление — потом шраги; руки прямые.',
    drills: ['Рывковая тяга: 4×4 @100%', 'Толчковая тяга: 4×4 @100%', 'Шраги (clean shrug) 110%: 4×4'],
    source: 'PoinT GO; Torokhtiy 2025; TA_CORRECTIVES: snatch_pull, clean_pull, clean_shrug',
    evidence: expert('PoinT GO; Torokhtiy 2025; TA_CORRECTIVES: snatch_pull, clean_pull, clean_shrug'),
  },

  // ── СТРОНГМЕН ──
  {
    id: 'strongman_yoke_step',
    label: 'Йок: длинный шаг и раскачка',
    lifts: ['strongman'],
    cause: 'Потеря темпа и жёсткости кора: длинный шаг раскачивает раму и сбивает ритм.',
    cue: 'Короткие быстрые шаги, грудь вверх, взгляд вперёд.',
    drills: ['Йок 50–60% на 15 м: 3 отрезка', 'Ходьба с чемоданом 3×20 м', 'Удержание йока 30 с: 3×1'],
    source:
      'Winwood 2018 (JSCR 32(5):1181-1196); SM_CORRECTIVES: sm_yoke_walk_tech, sm_yoke_walk_stab, sm_yoke_pickup_stab',
    evidence: expert(
      'Winwood 2018 (JSCR 32(5):1181-1196); SM_CORRECTIVES: sm_yoke_walk_tech, sm_yoke_walk_stab, sm_yoke_pickup_stab',
    ),
  },
  {
    id: 'strongman_yoke_pickup_brace',
    label: 'Йок/пикап без brace (съём рывком)',
    lifts: ['strongman'],
    cause: 'Нет вдоха-браса и натяга до съёма: атлет дёргает раму спиной вместо давления ногами.',
    cue: 'Вдох в живот, brace 2 с — потом дави ногами в пол.',
    drills: ['Пикап рамы + 5 м: 4×2', 'Пауза-присед 2 с внизу: 4×4 @80%', 'Удержание рамы 30 с: 3×1'],
    source: 'McGill brace; SM_CORRECTIVES: sm_yoke_pickup_tech, sm_yoke_pickup_strength, sm_yoke_pickup_stab',
    evidence: expert('McGill brace; SM_CORRECTIVES: sm_yoke_pickup_tech, sm_yoke_pickup_strength, sm_yoke_pickup_stab'),
  },
  {
    id: 'strongman_farmers_vertical',
    label: 'Фермер: наклон вперёд и потеря вертикали',
    lifts: ['strongman'],
    cause: 'Таз и корпус не удерживают вертикаль под боковой нагрузкой: атлет наклоняется вперёд или вбок.',
    cue: 'Грудь вверх, смотри вперёд, таз ровно.',
    drills: ['Фермер 40 м @70%: 3 отрезка', 'Ходьба с чемоданом 3×20 м', 'Шраги с паузой 2 с: 4×8 @70%'],
    source: 'IUSCA 2026; McGill; SM_CORRECTIVES: sm_farmers_carry_tech, sm_farmers_carry_stab, sm_farmers_pickup_tech',
    evidence: expert(
      'IUSCA 2026; McGill; SM_CORRECTIVES: sm_farmers_carry_tech, sm_farmers_carry_stab, sm_farmers_pickup_tech',
    ),
  },
  {
    id: 'strongman_stone_lap',
    label: 'Камень на грудь без подстраховки (пропуск lap)',
    lifts: ['strongman'],
    cause: 'Атлет тянет камень с пола сразу на грудь, пропуская lap на коленях, и теряет контроль обхвата.',
    cue: 'Lap 2 секунды на коленях — потом вставание, не рывок с пола на грудь.',
    drills: ['Сэндбэг-lap: 3×3', 'Lap-пауза → вставание: 4×2 @65%', 'Камень с паузой ниже колена: 4×3 @65%'],
    source:
      'Harris lap; Cerberus/Forge stone; SM_CORRECTIVES: sm_stone_lap_tech, sm_stone_load_tech, sm_stone_off_floor_tech',
    evidence: expert(
      'Harris lap; Cerberus/Forge stone; SM_CORRECTIVES: sm_stone_lap_tech, sm_stone_load_tech, sm_stone_off_floor_tech',
    ),
  },
  {
    id: 'strongman_stone_high_hips',
    label: 'Камень: низкий таз и сгибание рук на отрыве',
    lifts: ['strongman'],
    cause: 'Старт как в приседе: таз низко, руки сгибаются и берут нагрузку вместо ног и ягодиц.',
    cue: 'High-hips: таз высоко, руки-крюки прямые, камень близко к телу.',
    drills: ['Дефицит-камень: 4×3 @65%', 'Становая с гирей + обхват медбола: 4×3', 'Подъём камня с паузой: 4×2 @70%'],
    source: 'JTS high-hips; Harris 2018; SM_CORRECTIVES: sm_stone_off_floor_tech, sm_stone_off_floor_strength',
    evidence: expert(
      'JTS high-hips; Harris 2018; SM_CORRECTIVES: sm_stone_off_floor_tech, sm_stone_off_floor_strength',
    ),
  },
  {
    id: 'strongman_log_clean_arms',
    label: 'Лог: тяга руками и низкий таз на забросе',
    lifts: ['strongman'],
    cause: 'На забросе бревна руки сгибаются и тянут бицепсом, таз низко — снаряд идёт рывком, а не перекатом.',
    cue: 'Руки-канаты, трицепс напряжён, таз высоко — перекат по животу и подрыв.',
    drills: ['Заброс лога отдельно EMOM: 4×3 @60%', 'Тяга с плинтов + перекат пустого лога: 4×3', 'RDL: 4×5 @75%'],
    source:
      'JTS log clean; Heezza 2024–2025; SM_CORRECTIVES: sm_log_clean_tech, sm_log_clean_strength, sm_log_clean_stab',
    evidence: expert(
      'JTS log clean; Heezza 2024–2025; SM_CORRECTIVES: sm_log_clean_tech, sm_log_clean_strength, sm_log_clean_stab',
    ),
  },
];

/** Все id ошибок библиотеки (для make/miss-лога; стабильный порядок). */
export const TECHNIQUE_ERROR_IDS: string[] = CUE_LIBRARY.map((e) => e.id);

const BY_ID: Map<string, CueEntry> = new Map(CUE_LIBRARY.map((e) => [e.id.toLowerCase(), e]));

/** Запись по id ошибки; null для пустого/неизвестного id. */
export function cueForError(id: string | null | undefined): CueEntry | null {
  if (id == null) return null;
  const key = String(id).trim().toLowerCase();
  if (!key) return null;
  return BY_ID.get(key) ?? null;
}

/** Записи для лифта ('snatch' | 'clean' | 'jerk' | 'squat' | 'pull' | 'strongman'). */
export function listCuesForLift(lift: string): CueEntry[] {
  const l = String(lift ?? '')
    .trim()
    .toLowerCase();
  if (!l) return [];
  return CUE_LIBRARY.filter((e) => e.lifts.includes(l as CueLift));
}

/** Поиск по label/cue/cause/drills (case-insensitive); запрос < 2 символов → []. */
export function searchCues(query: string): CueEntry[] {
  const q = String(query ?? '')
    .trim()
    .toLowerCase();
  if (q.length < 2) return [];
  return CUE_LIBRARY.filter((e) => {
    const hay = [e.label, e.cue, e.cause, ...e.drills].join(' \n ').toLowerCase();
    return hay.includes(q);
  });
}

/** Текстовая строка записи для карточки/печати. */
export function cuesAsText(entry: CueEntry): string {
  return `Ошибка: ${entry.label} · Причина: ${entry.cause} · Cue: ${entry.cue} · Дриллы: ${entry.drills.join('; ')} · Источник: ${entry.source}`;
}
