/**
 * biomechanics-labhub-en.ts — UI-side EN-слой для движковых сообщений и статических
 * строк секций `sim` / `optimize` / `match` / `diary` в `BiomechanicsLabHub`.
 *
 * Движок не меняется: его RU-поля (`verdict`, `defects[].message/cue`, `recommendations`,
 * `SafeZoneEvaluation.message/flags/advice`, `WhatIfResult.recommendation`,
 * `ArchetypeCard.summary/recommendations`, `MatchmakerResult.note/preset/...`,
 * `closed-loop` notes) остаются байт-в-байт для RU и для JSON/CSV-экспорта.
 * Здесь — только отображение: для `locale === 'en'` строки переводятся по шаблонам
 * с теми же числами/единицами; неизвестный шаблон → честный RU-fallback (EN не
 * выдумывается). Для `locale !== 'en'` возвращается исходное значение без изменений.
 *
 * Данные-контент (названия упражнений `name_ru`, коды, `groupId`) не переводится;
 * для отображения в EN используется существующее поле `name_en` (fallback `name_ru`).
 * Названия 34 пучков `MUSCLE_CATALOG` и их описания переведены словарём по `bundleId`.
 */
import type { Locale } from '../../../data/interactions-labels';
import type { CoachVerdict, DetectedDefect } from '../../../engines/biomechanics/scoring';
import type { SafeZoneEvaluation } from '../../../engines/biomechanics/safe-zone';
import type { ArchetypeCard } from '../../../engines/biomechanics/archetype';
import type { MatchmakerResult, MatchmakerResultItem } from '../../../engines/biomechanics/matchmaker';

/** Безопасное чтение только собственного ключа словаря (prototype-ключи не возвращают функцию). */
function ownDict(dict: Record<string, string>, key: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : undefined;
}

/** Единицы: RU-символ → EN-символ (для отображения в EN-ветке). */
export function labhubUnit(locale: Locale, ruUnit: string): string {
  if (locale !== 'en') return ruUnit;
  switch (ruUnit) {
    case 'кг':
      return 'kg';
    case 'см':
      return 'cm';
    case 'Н·м':
      return 'N·m';
    case 'Н':
      return 'N';
    case 'м/с':
      return 'm/s';
    case 'м/с²':
      return 'm/s²';
    default:
      return ruUnit;
  }
}

// ══════════════════════════════════════════════════════════════════════════
// Статические строки UI (секции sim / optimize / match / diary)
// ══════════════════════════════════════════════════════════════════════════

export const LABHUB_EN_DICT: Record<string, string> = {
  // ── sim: 3D-сцена, контролы ──
  '3D-сцена Dark Blueprint': '3D scene Dark Blueprint',
  из: 'of',
  Бодибилдинг: 'Bodybuilding',
  Пауэрлифтинг: 'Powerlifting',
  'Тяжёлая атлетика': 'Weightlifting',
  'Источник 3D-визуализации упражнения': 'Exercise 3D visualization source',
  'Наш 3D-симулятор': 'Our 3D simulator',
  '🧊 3D-анимация': '🧊 3D animation',
  'один WebGL-контекст: переключение размонтирует другой вид': 'one WebGL context: switching unmounts the other view',
  'Загрузка 3D-анимации…': 'Loading 3D animation…',
  '⛶ На всё окно': '⛶ Fullscreen',
  Силы: 'Forces',
  Призрак: 'Ghost',
  'Мышцы и пучки (PBR)': 'Muscles and bundles (PBR)',
  'Комбинированный + силы': 'Combined + forces',
  '3D-скелет и суставы': '3D skeleton and joints',
  'CAD-схема': 'CAD schematic',
  Сагиттальная: 'Sagittal',
  Фронтальная: 'Frontal',
  Сзади: 'Posterior',
  'Слои:': 'Layers:',
  Кожа: 'Skin',
  Поверхностные: 'Superficial',
  Глубокие: 'Deep',
  Скелет: 'Skeleton',

  // ── sim: фаза/воспроизведение ──
  'Фаза выполнения': 'Movement phase',
  колено: 'knee',
  ТБС: 'hip',
  'Фаза выполнения упражнения': 'Exercise movement phase',
  'Яма 50%': 'Bottom 50%',
  '👻 Зафиксировать Позу А': '👻 Capture Pose A',
  'Ghost: Δ плеча ТБС': 'Ghost: Δ hip lever',
  'Δ плеча колена': 'Δ knee lever',
  'Δ момента': 'Δ moment',
  'Очистить призрак': 'Clear ghost',

  // ── sim: селектор упражнений ──
  'Селектор упражнений (офлайн-каталог)': 'Exercise selector (offline catalog)',
  'конфигураций · 15 базовых + ББ-блоки + ПЛ-вариации + ТА':
    'configurations · 15 base + BB blocks + PL variations + WL',

  // ── sim: точки настройки ──
  'Точки настройки и антропометрия': 'Setup points and anthropometry',
  'Вес снаряда': 'Implement load',
  'Высота каблука/подпятника': 'Heel/riser height',
  'Высота каблука': 'Heel height',
  'Угол ротации носков': 'Foot turnout angle',
  'Угол носков': 'Toe angle',
  'Наклон скамьи': 'Bench incline',
  'Ширина хвата': 'Grip width',
  'Дорсифлексия голеностопа (лимит)': 'Ankle dorsiflexion (limit)',
  Дорсифлексия: 'Dorsiflexion',
  'Сгибание ТБС (лимит)': 'Hip flexion (limit)',
  'Сгибание ТБС': 'Hip flexion',
  'Грудной отдел / плечевой пояс': 'Thoracic spine / shoulder girdle',
  'Мобильность грудного отдела': 'Thoracic spine mobility',
  'Постановка стоп:': 'Foot stance:',
  Узкая: 'Narrow',
  Широкая: 'Wide',
  'На ширине плеч': 'Shoulder width',
  'Положение грифа:': 'Bar position:',
  'Трапеция (High-Bar)': 'Trapezius (High-Bar)',
  'Задние дельты (Low-Bar)': 'Rear delts (Low-Bar)',
  'Ключицы (Front)': 'Clavicles (Front)',
  'Ротация предплечья:': 'Forearm rotation:',
  Супинация: 'Supination',
  Пронация: 'Pronation',
  Нейтраль: 'Neutral',
  'Источник нагрузки:': 'Load source:',
  'Свободный вес': 'Free weight',
  'Трос / блок': 'Cable / pulley',
  'Рычажный тренажёр': 'Lever machine',
  'Точка ролика/оси (см):': 'Pulley/axis point (cm):',
  'Ролик X': 'Pulley X',
  'Ролик Y': 'Pulley Y',
  'Вектор силы направлен строго по линии троса к точке ролика; плечи и Heatmap пересчитаны.':
    'The force vector points strictly along the cable line to the pulley point; lever arms and the heatmap are recalculated.',
  'Экипировка:': 'Equipment:',
  'Тяжелоатлетический пояс': 'Weightlifting belt',
  'Наколенники/бинты': 'Knee sleeves/wraps',
  'Кистевые лямки': 'Wrist straps',
  'Бар:': 'Bar:',
  'Жёсткий пауэрлифтерский': 'Stiff powerlifting',
  'Тяговый гриф (whip)': 'Deadlift whip bar',
  Тяжелоатлетический: 'Olympic weightlifting',
  'IK-солвер мобильности:': 'Mobility IK solver:',
  'требуемая дорсифлексия': 'required dorsiflexion',
  доступно: 'available',
  'мин. каблук': 'min heel',
  'наклон таза/бедра': 'pelvis/thigh angle',
  'Применить каблук': 'Apply heel',

  // ── sim: метрики и оценка ──
  'Биомеханика момента · оценка техники': 'Moment biomechanics · technique score',
  'L4–L5 момент': 'L4–L5 moment',
  'L4–L5 сдвиг': 'L4–L5 shear',
  'L4–L5 компрессия': 'L4–L5 compression',
  'Колено момент': 'Knee moment',
  'ТБС момент': 'Hip moment',
  'Голеностоп момент': 'Ankle moment',
  'PFJ (надколенник)': 'PFJ (patellofemoral)',
  'ЦМ от середины стопы': 'CoM from mid-foot',
  'CoP пятка/носок': 'CoP heel/toe',
  'Гриф (высота/дрейф)': 'Bar (height/drift)',
  'Пик скорости грифа': 'Peak bar velocity',
  'Bar Whip поправка': 'Bar whip correction',
  'В коридоре': 'In range',
  'фаз-риск': 'risk phases',
  Выкл: 'Off',
  'PDF профиль': 'PDF profile',
  'SVG профиль': 'SVG profile',

  // ── sim: Heatmap / карточка пучка / конструктор ──
  'Мышцы и пучки · Heatmap активации (пик за амплитуду)': 'Muscles and bundles · activation heatmap (peak over range)',
  глубокий: 'deep',
  'поверхн.': 'superficial',
  поверхностный: 'superficial',
  пик: 'peak',
  сейчас: 'now',
  'Палитра: 0–20% графит #334155 · 21–45% бирюза #0EA5E9 · 46–70% янтарь #F59E0B · 71–85% оранжевый #F97316 · 86–100% красный #EF4444. Тап по пучку в 3D или списке открывает карточку.':
    'Palette: 0–20% graphite #334155 · 21–45% teal #0EA5E9 · 46–70% amber #F59E0B · 71–85% orange #F97316 · 86–100% red #EF4444. Tap a bundle in 3D or in the list to open its card.',
  Закрыть: 'Close',
  группа: 'group',
  слой: 'layer',
  Сейчас: 'Now',
  Пик: 'Peak',
  при: 'at',
  Режим: 'Mode',
  Эксцентрический: 'Eccentric',
  Концентрический: 'Concentric',
  Изометрический: 'Isometric',
  'Вклад в момент': 'Moment contribution',
  'Длина волокна': 'Fiber length',
  'Конструктор пользовательских упражнений и тренажёров': 'Custom exercise and machine builder',
  'Название пресета (например, Гакк-машина 45°)': 'Preset name (e.g. Hack machine 45°)',
  'Название пресета': 'Preset name',
  'Угол направляющих/рычага:': 'Guide/lever angle:',
  'Угол направляющих': 'Guide angle',
  'Ось X': 'Axis X',
  'Ось рычага X': 'Lever axis X',
  'Ось рычага Y': 'Lever axis Y',
  '💾 Сохранить пресет': '💾 Save preset',
  '📤 Экспорт JSON каталога': '📤 Export catalog JSON',
  Удалить: 'Delete',
  'Пресеты сохраняются в локальный JSON (таблица exercise_biomechanics_config + localStorage) и доступны офлайн.':
    'Presets are saved to local JSON (exercise_biomechanics_config table + localStorage) and available offline.',

  // ── diary: Closed-Loop ──
  'Замкнутый контур с «Интеллектуальными тренировками»': 'Closed loop with “Intelligent Training”',
  'Сессий в дневнике': 'Diary sessions',
  'Средняя оценка': 'Average score',
  'Золотой эталон': 'Golden reference',
  'не закреплён': 'not set',
  'VBT-авторегуляция': 'VBT autoregulation',
  'Оценка техники по сессиям': 'Technique score by session',
  'MCV по сессиям, м/с': 'MCV by session, m/s',
  'Фактический недельный тоннаж по пучкам (взвешенно по активации):':
    'Actual weekly tonnage by bundle (weighted by activation):',
  'Нет сохранённых сессий за 7 дней.': 'No saved sessions in the last 7 days.',
  'кг·повт': 'kg·reps',
  '🔗 Применить VBT-авторегуляцию (RIR/объём) в планировщик': '🔗 Apply VBT autoregulation (RIR/volume) to planner',
  '📊 Передать объём по пучкам (ББ-план)': '📊 Send bundle volume (BB plan)',
  'Снять золотой эталон': 'Clear golden reference',
  'Дневник пуст.': 'Diary is empty.',
  'Сессии биомеханики': 'Biomechanics sessions',
  'Проанализируйте видео подхода во вкладке «Моё видео» и нажмите «В дневник биомеханики».':
    'Analyze a set video in the “My video” tab and press “Save to biomechanics diary”.',
  эталон: 'reference',
  дрейф: 'drift',
  '⭐ Золотой эталон': '⭐ Golden reference',
  'Сравнение «До / После» (DTW-совместимость)': 'Before / After comparison (DTW compatibility)',
  'До:': 'Before:',
  'После:': 'After:',
  'Δ оценки': 'Δ score',
  'Δ скорости': 'Δ velocity',
  'Δ дрейфа': 'Δ drift',
  'Δ веса': 'Δ load',

  // ── diary: синхронизация ──
  'Онлайн-слой (опционально) · BiomechanicsSyncManager': 'Online layer (optional) · BiomechanicsSyncManager',
  'Статус:': 'Status:',
  вкл: 'on',
  выкл: 'off',
  'сеть есть': 'online',
  офлайн: 'offline',
  ожидают: 'pending',
  'Видео по умолчанию не выгружается; синхронизируются только JSON-метаданные (≤30 КБ/подход). OTA-конфиги проверяются по SHA-256.':
    'Video is not uploaded by default; only JSON metadata is synced (≤30 KB/set). OTA configs are verified by SHA-256.',
  'Онлайн-слой: ВКЛ': 'Online layer: ON',
  'Онлайн-слой: ВЫКЛ': 'Online layer: OFF',
  'Видео-бэкап:': 'Video backup:',
  разрешён: 'allowed',
  запрещён: 'blocked',
  '⟳ Синхронизировать (если есть сеть)': '⟳ Sync (if network available)',
  'Резервная копия JSON': 'JSON backup',

  // ── optimize: What-If / Safe Zone ──
  '«What-If» оптимизатор техники': '“What-If” technique optimizer',
  'Текущее:': 'Current:',
  вес: 'load',
  каблук: 'heel',
  постановка: 'stance',
  гриф: 'bar',
  'Максимум квадрицепса': 'Max quadriceps',
  'Максимум ягодичных': 'Max glutes',
  'Минимум сдвига L4–L5': 'Min L4–L5 shear',
  'Разгрузить колено': 'Offload knee',
  'Максимум мощности': 'Max power',
  'Поиск по сетке…': 'Searching the grid…',
  '🎯 Подобрать под мою цель': '🎯 Match my goal',
  'Применить и показать Ghost': 'Apply and show Ghost',
  'Δ плечо L4–L5': 'Δ L4–L5 lever',
  'Δ момент L4–L5': 'Δ L4–L5 moment',
  'Δ плечо колена': 'Δ knee lever',
  'Δ активация квадрицепса': 'Δ quadriceps activation',
  'Δ активация ягодичных': 'Δ glute activation',
  'Кандидатов/безопасных': 'Candidates/safe',
  'Safe Zone / Rehab · Травмы и суставные ограничения': 'Safe Zone / Rehab · Injuries and joint restrictions',
  'Режим Safe Zone:': 'Safe Zone mode:',
  ВКЛ: 'ON',
  ВЫКЛ: 'OFF',
  'Поясница L4–L5 / L5–S1': 'Lumbar L4–L5 / L5–S1',
  'Пателлофеморальный синдром': 'Patellofemoral syndrome',
  Колени: 'Knees',
  'Плечевой импинджмент': 'Shoulder impingement',
  'Связки локтя': 'Elbow ligaments',
  'Предел сдвига L4–L5 (Safe Zone)': 'L4–L5 shear limit (Safe Zone)',
  'Предел сдвига Safe Zone': 'Safe Zone shear limit',
  'Предел сгибания колена': 'Knee flexion limit',
  'Активные лимиты: сдвиг ≤': 'Active limits: shear ≤',
  'компрессия ≤': 'compression ≤',
  'сгибание колена ≤': 'knee flexion ≤',

  // ── match: Matchmaker + Archetype ──
  'Biomechanical Matchmaker · подбор упражнений под анатомию и пучок':
    'Biomechanical Matchmaker · exercise selection for anatomy and bundle',
  'Целевой пучок:': 'Target bundle:',
  'Пик активации': 'Peak activation',
  'сдвиг L4–L5': 'L4–L5 shear',
  'момент колена': 'knee moment',
  'Пресет:': 'Preset:',
  скамья: 'bench',
  хват: 'grip',
  'Ограничения:': 'Restrictions:',
  'Открыть в симуляторе': 'Open in simulator',
  '2-фото антропометрический скан · «Архетип атлета»': '2-photo anthropometric scan · “Athlete archetype”',
  'Загрузите фронтальное и сагиттальное фото в полный рост. MediaPipe Pose измеряет звенья локально (офлайн), рассчитываются Femur/Torso, Tibia/Femur и Ape Index.':
    'Upload front and side full-body photos. MediaPipe Pose measures limb segments locally (offline); Femur/Torso, Tibia/Femur and Ape Index are calculated.',
  '📷 Фронтальное фото': '📷 Front photo',
  '📷 Фото сбоку': '📷 Side photo',
  '✓ фронт': '✓ front',
  '— фронт': '— front',
  '✓ сбоку': '✓ side',
  '— сбоку': '— side',
  'Постановка:': 'Stance:',
  'Хват:': 'Grip:',
  'Обувь:': 'Shoes:',
  'Скамья:': 'Bench:',
  'ТА-упражнения:': 'WL exercises:',

  // ── lazy fallbacks ──
  'Загрузка раздела «Армрестлинг»…': 'Loading “Armwrestling” section…',
  'Загрузка раздела «Армлифтинг»…': 'Loading “Armlifting” section…',
};

/** Статическая строка UI LabHub: RU — как есть, EN — из словаря (fallback — RU). */
export function labhubT(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return ownDict(LABHUB_EN_DICT, ru) ?? ru;
}

/** Имя упражнения для UI: в EN — существующее `name_en` (fallback `name_ru`), в RU — `name_ru`. */
export function exerciseDisplayName(locale: Locale, exercise: { name_ru: string; name_en?: string }): string {
  if (locale !== 'en') return exercise.name_ru;
  const en = (exercise.name_en ?? '').trim();
  return en.length ? en : exercise.name_ru;
}

// ══════════════════════════════════════════════════════════════════════════
// Пучки MUSCLE_CATALOG (34): EN-имена и EN-описания по bundleId
// ══════════════════════════════════════════════════════════════════════════

export const BUNDLE_NAME_EN: Record<string, string> = {
  rectus_femoris: 'Rectus femoris',
  vastus_lateralis: 'Vastus lateralis',
  vastus_medialis: 'Vastus medialis',
  vastus_intermedius: 'Vastus intermedius',
  gluteus_maximus_superior: 'Gluteus maximus: upper fibers',
  gluteus_maximus_inferior: 'Gluteus maximus: lower fibers',
  gluteus_medius: 'Gluteus medius',
  adductor_magnus: 'Adductor magnus',
  biceps_femoris_longum: 'Biceps femoris: long head',
  biceps_femoris_breve: 'Biceps femoris: short head',
  semitendinosus_semimembranosus: 'Semitendinosus and semimembranosus',
  erector_spinae_lumbar: 'Erector spinae: lumbar part',
  erector_spinae_thoracicus: 'Erector spinae: thoracic part',
  latissimus_dorsi_superior: 'Latissimus dorsi: upper fibers',
  latissimus_dorsi_inferior: 'Latissimus dorsi: lower fibers',
  trapezius_upper: 'Trapezius: upper part',
  trapezius_middle: 'Trapezius: middle part',
  trapezius_lower: 'Trapezius: lower part',
  pectoralis_major_clavicularis: 'Pectoralis major: clavicular part',
  pectoralis_major_sternocostalis: 'Pectoralis major: sternocostal part',
  pectoralis_major_abdominalis: 'Pectoralis major: abdominal part',
  deltoideus_anterior: 'Deltoid: anterior fibers',
  deltoideus_lateralis: 'Deltoid: lateral fibers',
  deltoideus_posterior: 'Deltoid: posterior fibers',
  biceps_brachii_longum: 'Biceps brachii: long head',
  biceps_brachii_breve: 'Biceps brachii: short head',
  brachialis: 'Brachialis',
  triceps_brachii_lateralis: 'Triceps brachii: lateral head',
  triceps_brachii_medialis: 'Triceps brachii: medial head',
  triceps_brachii_longum: 'Triceps brachii: long head',
  gastrocnemius_medialis: 'Gastrocnemius: medial head',
  gastrocnemius_lateralis: 'Gastrocnemius: lateral head',
  soleus: 'Soleus',
  tibialis_anterior: 'Tibialis anterior',
};

export const BUNDLE_INFO_EN: Record<string, string> = {
  rectus_femoris:
    'Biarticular knee extensor and hip flexor; stretches at both joints in a deep squat (Lombard paradox).',
  vastus_lateralis:
    'Powerful knee extensor; leading contribution at 90–60°, maximum lever arm in the middle of the range.',
  vastus_medialis: 'Provides medial patellar stabilization; more active in deep flexion and during extension.',
  vastus_intermedius: 'Deep knee extensor, patellar stabilizer through the whole range.',
  gluteus_maximus_superior:
    'Upper gluteus maximus fibers: hip extension and external rotation, stronger in deep flexion.',
  gluteus_maximus_inferior:
    'Lower fibers: hip extension; stretch at the bottom of the squat, sensitive to toe turnout.',
  gluteus_medius: 'Frontal pelvis stabilizer; limits knee valgus collapse and lateral shift.',
  adductor_magnus: 'Hip extensor in a deep squat; contribution grows with a wider stance.',
  biceps_femoris_longum: 'Biarticular knee flexor and hip extensor; stretches with hip flexion and knee extension.',
  biceps_femoris_breve: 'Monoarticular knee flexor; stabilizes the flexion angle.',
  semitendinosus_semimembranosus: 'Medial hamstrings: hip extension and knee flexion, stabilization in a deep squat.',
  erector_spinae_lumbar: 'Isometrically holds the lumbar spine; internal lever ~5 cm, key L4–L5 stabilizer.',
  erector_spinae_thoracicus: 'Thoracic erector spinae: spinal extension and stabilization.',
  latissimus_dorsi_superior: 'Adducts and extends the shoulder; upper fibers are more active in horizontal pulling.',
  latissimus_dorsi_inferior: 'Lower fibers: shoulder extension and adduction in vertical pulling.',
  trapezius_upper: 'Elevates and stabilizes the scapula/shoulder girdle.',
  trapezius_middle: 'Scapular retraction; stabilizes the shoulder girdle in pulls.',
  trapezius_lower: 'Scapular depression and stabilization in pulls and overhead presses.',
  pectoralis_major_clavicularis: 'Shoulder flexion; dominant at a 30–45° bench incline.',
  pectoralis_major_sternocostalis: 'Horizontal adduction and shoulder flexion; leading part in the bench press.',
  pectoralis_major_abdominalis: 'Lower pectoral part: shoulder depression/adduction; more active in decline presses.',
  deltoideus_anterior: 'Shoulder flexion and internal rotation; anterior fibers in presses.',
  deltoideus_lateralis: 'Shoulder abduction; peak moment at 60–100°.',
  deltoideus_posterior: 'Shoulder extension and external rotation; posterior fibers in pulls.',
  biceps_brachii_longum: 'Biarticular elbow and shoulder flexor; stronger with supination.',
  biceps_brachii_breve: 'Elbow flexor and shoulder stabilizer.',
  brachialis: 'Pure elbow flexor regardless of forearm rotation.',
  triceps_brachii_lateralis: 'Extends the elbow; more active with a pronated cable grip.',
  triceps_brachii_medialis: 'Deep elbow extensor, stabilizer through the whole range.',
  triceps_brachii_longum: 'Biarticular elbow and shoulder extensor; stretches with the arm raised.',
  gastrocnemius_medialis: 'Biarticular plantar flexor; stretches in dorsiflexion with the knee extended.',
  gastrocnemius_lateralis: 'Lateral head: ankle plantar flexion.',
  soleus: 'Primary postural plantar flexor, stabilizes the shank.',
  tibialis_anterior: 'Dorsiflexion and foot placement control; mobility deficit -> heel lift.',
};

/** EN-имя пучка по bundleId (fallback — nameRu движка). RU-ветка — nameRu байт-в-байт. */
export function bundleDisplayName(locale: Locale, bundleId: string, nameRu: string): string {
  if (locale !== 'en') return nameRu;
  return ownDict(BUNDLE_NAME_EN, bundleId) ?? nameRu;
}

/** EN-описание пучка по bundleId (fallback — infoRu движка). */
export function bundleDisplayInfo(locale: Locale, bundleId: string, infoRu: string): string {
  if (locale !== 'en') return infoRu;
  return ownDict(BUNDLE_INFO_EN, bundleId) ?? infoRu;
}

// ══════════════════════════════════════════════════════════════════════════
// scoring.ts: дефекты, вердикт тренера, рекомендации
// ══════════════════════════════════════════════════════════════════════════

const DEFECT_CUE_EN: Record<string, string> = {
  'Останови глубину до нейтрального таза или добавь мобильности ТБС/голеностопа':
    'Stop depth at a neutral pelvis or add hip/ankle mobility',
  'Держи грудь поднятой и разгибай колени и таз синхронно из ямы':
    'Keep the chest up and extend knees and hips synchronously out of the hole',
  'Раскрывай колени по линии носков на выходе из ямы': 'Track your knees over your toes on the way out of the hole',
  'Подними пятки на 1–2 см или работай над дорсифлексией голеностопа':
    'Raise the heels 1–2 cm or work on ankle dorsiflexion',
  'Держи гриф ближе к телу после контакта — убирай вылет вперёд':
    'Keep the bar closer to the body after contact — remove the forward loop',
  'Веди гриф строго над серединой стопы': 'Keep the bar directly over the mid-foot',
  'Уменьши наклон корпуса/вес или добавь пояс и наклон таза': 'Reduce torso lean/load or add a belt and hip shift',
  'Гаси инерцию и держи паузу 0.5–1 с в растянутой точке':
    'Absorb the momentum and pause 0.5–1 s at the stretched position',
  'Опускайся до прохождения тазобедренной складки ниже верха колена':
    'Descend until the hip crease passes below the top of the knee',
  'Держи руки расслабленными прямыми до завершения подрыва':
    'Keep the arms relaxed and straight until the drive is complete',
  'Выровняй таз/плечи и добавь одностороннюю коррекцию слабой стороны':
    'Level the hips/shoulders and add unilateral correction for the weak side',
};

const COMPONENT_CUE_EN: Record<string, string> = {
  'Убери горизонтальный вылет после контакта — веди гриф вдоль бёдер':
    'Remove the horizontal loop after contact — keep the bar along the thighs',
  'Держи гриф над серединой стопы на всей амплитуде': 'Keep the bar over the mid-foot through the whole range',
  'Разгрузи опасный сустав: проверь постановку, глубину и темп':
    'Unload the at-risk joint: check stance, depth and tempo',
  'Добавь контролируемую глубину до целевого угла без потери нейтрального таза':
    'Add controlled depth to the target angle without losing a neutral pelvis',
  'Перераспредели нагрузку: начни движение целевым суставом, не «сбрасывай» на поясницу':
    'Redistribute the load: initiate with the target joint, do not dump it onto the lower back',
  'Гаси инерцию и держи паузу 0.5–1 с в нижней точке': 'Absorb the momentum and pause 0.5–1 s at the bottom',
  'Сохрани темп: 2–4 с эксцентрика и пауза в растяжении': 'Keep the tempo: 2–4 s eccentric and a pause in the stretch',
};

/**
 * Кью в `buildCoachVerdict` попадает в `loss` целиком в нижнем регистре (`cue.toLowerCase()`),
 * поэтому аббревиатуры вроде «ТБС/голеностопа» превращаются в «тбс/голеностопа» — для них
 * отдельный lookup по нижнему регистру.
 */
const SCRIPTED_CUE_LOWER_EN: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const [ru, en] of [...Object.entries(DEFECT_CUE_EN), ...Object.entries(COMPONENT_CUE_EN)]) {
    map[ru.toLowerCase()] = en;
  }
  return map;
})();

const DEFECT_MESSAGE_EXACT_EN: Record<string, string> = {
  'Сквот-утро (Good Morning): таз уходит вверх быстрее разгибания коленей':
    'Good Morning: the hips rise faster than the knees extend',
  'Глубина ниже параллели не достигнута (ТБС выше колена)': 'Depth below parallel not reached (hip above knee)',
};

const COMPONENT_LABEL_EN: Record<string, string> = {
  траектория: 'trajectory',
  безопасность: 'safety',
  амплитуда: 'range of motion',
  'распределение нагрузки': 'load distribution',
  темп: 'tempo',
};

interface PatternRule {
  re: RegExp;
  en: (m: RegExpMatchArray) => string;
}

function translateByRules(text: string, rules: PatternRule[]): string | null {
  for (const r of rules) {
    const m = text.match(r.re);
    if (m) return r.en(m);
  }
  return null;
}

const DEFECT_MESSAGE_RULES: PatternRule[] = [
  {
    re: /^Клевок таза \(Butt Wink\): ротация поясницы ([\d.-]+)° при сгибании колена >100°$/,
    en: (m) => `Butt Wink: lumbar rotation ${m[1]}° with knee flexion >100°`,
  },
  {
    re: /^Вальгусный завал колена ([\d.-]+)° \(>(.+)°\)$/,
    en: (m) => `Knee valgus collapse ${m[1]}° (>${m[2]}°)`,
  },
  {
    re: /^Отрыв пятки ([\d.-]+) см \(>(.+) см\)$/,
    en: (m) => `Heel lift ${m[1]} cm (>${m[2]} cm)`,
  },
  {
    re: /^Петля грифа ([\d.-]+) см вперёд$/,
    en: (m) => `Bar loop ${m[1]} cm forward`,
  },
  {
    re: /^Дрейф грифа: RMS ([\d.-]+) см, макс ([\d.-]+) см$/,
    en: (m) => `Bar drift: RMS ${m[1]} cm, max ${m[2]} cm`,
  },
  {
    re: /^Сдвиговая нагрузка L4–L5 (\d+) Н > (\d+) Н$/,
    en: (m) => `L4–L5 shear load ${m[1]} N > ${m[2]} N`,
  },
  {
    re: /^Упругий отбив ([\d.-]+) м\/с² — теряется натяжение в растяжении$/,
    en: (m) => `Elastic bounce ${m[1]} m/s² — tension is lost in the stretch`,
  },
  {
    re: /^Быстрая эксцентрика ([\d.-]+) с \(<(.+) с\)$/,
    en: (m) => `Fast eccentric ${m[1]} s (<${m[2]} s)`,
  },
  {
    re: /^Затяжная эксцентрика ([\d.-]+) с \(>(.+) с\)$/,
    en: (m) => `Prolonged eccentric ${m[1]} s (>${m[2]} s)`,
  },
  {
    re: /^Раннее сгибание рук на тяге: локоть ([\d.-]+)°$/,
    en: (m) => `Early arm bend during the pull: elbow ${m[1]}°`,
  },
  {
    re: /^Межсторонняя асимметрия ([\d.-]+)%$/,
    en: (m) => `Left/right asymmetry ${m[1]}%`,
  },
];

/** EN-перевод текста сообщения дефекта (fallback — исходная строка). */
export function translateDefectMessage(text: string, locale: Locale): string {
  if (locale !== 'en') return text;
  const exact = ownDict(DEFECT_MESSAGE_EXACT_EN, text);
  if (exact) return exact;
  return translateByRules(text, DEFECT_MESSAGE_RULES) ?? text;
}

function translateCueRaw(text: string): string | null {
  const component = ownDict(COMPONENT_CUE_EN, text);
  if (component) return component;
  const defect = ownDict(DEFECT_CUE_EN, text);
  if (defect) return defect;
  const dyn = text.match(/^Контролируй опускание в коридоре (.+–.+) с$/);
  if (dyn) return `Control the lowering within ${dyn[1]} s`;
  // parenthetical из buildCoachVerdict передаёт cue в нижнем регистре
  const lower = text.charAt(0).toUpperCase() + text.slice(1);
  const componentLower = ownDict(COMPONENT_CUE_EN, lower);
  if (componentLower) return componentLower;
  const defectLower = ownDict(DEFECT_CUE_EN, lower);
  if (defectLower) return defectLower;
  const dynLower = text.match(/^контролируй опускание в коридоре (.+–.+) с$/);
  if (dynLower) return `Control the lowering within ${dynLower[1]} s`;
  const lowerAll = ownDict(SCRIPTED_CUE_LOWER_EN, text.toLowerCase());
  if (lowerAll) return lowerAll;
  return null;
}

/** EN-перевод кью дефекта/компонента (fallback — исходная строка). */
export function translateDefectCue(cue: string, locale: Locale): string {
  if (locale !== 'en') return cue;
  return translateCueRaw(cue) ?? cue;
}

/** EN-обёртка `DetectedDefect`: message/cue переводятся, code/severity/числа — без изменений. */
export function translateDefect(d: DetectedDefect, locale: Locale): DetectedDefect {
  if (locale !== 'en') return d;
  return { ...d, message: translateDefectMessage(d.message, locale), cue: translateDefectCue(d.cue, locale) };
}

export function translateDefects(defects: DetectedDefect[], locale: Locale): DetectedDefect[] {
  if (locale !== 'en') return defects;
  return defects.map((d) => translateDefect(d, locale));
}

const PLUS_EN: Record<string, string> = {
  'Стабильная S-траектория грифа без лишней петли': 'Stable S-shaped bar path without an extra loop',
  'Стабильная вертикальная траектория грифа': 'Stable vertical bar path',
  'Безопасная геометрия суставов и контролируемая осевая нагрузка': 'Safe joint geometry and controlled axial load',
  'Полная целевая амплитуда в нижней точке': 'Full target range at the bottom',
  'Правильный баланс моментов ТБС/колено под профиль упражнения':
    'Correct hip/knee moment balance for the exercise profile',
  'Контролируемый темп без паразитных вибраций': 'Controlled tempo without parasitic vibration',
  'Базовая техника выполнена без критических нарушений': 'Basic technique performed without critical violations',
};

function translatePlus(plus: string): string {
  const m = plus.match(/^(.*) \((\d+)\/100\)$/);
  if (m) {
    const base = ownDict(PLUS_EN, m[1]);
    return base ? `${base} (${m[2]}/100)` : plus;
  }
  return ownDict(PLUS_EN, plus) ?? plus;
}

function translateLoss(loss: string): string {
  // 1) danger: "<message> (<cue в нижнем регистре>)"
  if (loss.endsWith(')')) {
    const idx = loss.lastIndexOf(' (');
    if (idx > 0) {
      const head = loss.slice(0, idx);
      const cueRaw = loss.slice(idx + 2, -1);
      const cueEn = translateCueRaw(cueRaw);
      const headEn = translateDefectMessage(head, 'en');
      if (cueEn && headEn !== head) return `${headEn} (${cueEn.toLowerCase()})`;
    }
  }
  // 2) component loss
  const comp = loss.match(/^Потери в компоненте «(.+)»: (\d+)\/100$/);
  if (comp) {
    const label = ownDict(COMPONENT_LABEL_EN, comp[1]);
    if (label) return `Loss in the “${label}” component: ${comp[2]}/100`;
  }
  if (loss === 'Явных потерь нет — резерв в тонкой настройке техники и темпа')
    return 'No obvious losses — reserve is in fine-tuning technique and tempo';
  return loss;
}

/**
 * EN-версия `CoachVerdict` из `buildCoachVerdict` (`scoring.ts`).
 * RU-локаль → исходный объект байт-в-байт; неизвестный шаблон → честный RU-fallback.
 */
export function translateCoachVerdict(v: CoachVerdict, locale: Locale): CoachVerdict {
  if (locale !== 'en') return v;
  return {
    plus: translatePlus(v.plus),
    loss: translateLoss(v.loss),
    cue: translateCueRaw(v.cue) ?? v.cue,
  };
}

/** Алиас под имя из брифа. */
export const translateScoringVerdict = translateCoachVerdict;

const RECOMMENDATION_EXACT_EN: Record<string, string> = {
  'Увеличь целевую глубину (или проверь мобильность голеностопа/ТБС в Safe Zone)':
    'Increase target depth (or check ankle/hip mobility in Safe Zone)',
  'Сделай 2–3 подхода с паузой у середины стопы и темпом 3-1-1':
    'Do 2–3 sets with a pause over the mid-foot and a 3-1-1 tempo',
};

/** EN-перевод одной строки `TechniqueScore.recommendations` (шаблон фазы/кью). */
export function translateRecommendationLine(line: string, locale: Locale): string {
  if (locale !== 'en' || !line) return line;
  const exact = ownDict(RECOMMENDATION_EXACT_EN, line);
  if (exact) return exact;
  const withPhase = line.match(/^([\d.]+)%: (.*?)(?: \((\d+) мс\))?$/);
  if (withPhase) {
    const cue = withPhase[2];
    const cueEn = translateCueRaw(cue);
    if (cueEn) {
      return `${withPhase[1]}%: ${cueEn}${withPhase[3] != null ? ` (${withPhase[3]} ms)` : ''}`;
    }
  }
  return translateCueRaw(line) ?? line;
}

/** EN-версия массива `TechniqueScore.recommendations`. */
export function translateRecommendations(list: string[], locale: Locale): string[] {
  if (locale !== 'en') return list;
  return list.map((l) => translateRecommendationLine(l, 'en'));
}

// ══════════════════════════════════════════════════════════════════════════
// safe-zone.ts: сообщения, флаги, советы
// ══════════════════════════════════════════════════════════════════════════

const SAFE_ZONE_ADVICE_EN: Record<string, string> = {
  'Ограничь глубину до безопасного угла сгибания колена (Safe Zone) и добавь ягодично-задний наклон':
    'Limit depth to the safe knee flexion angle (Safe Zone) and add a posterior glute/hip shift',
  'Контролируй вальгус колена: разведи колени по линии стоп, снизь вес и включи ягодичную активацию':
    'Control knee valgus: track the knees over the feet, reduce load and engage glute activation',
  'Пятка отрывается: добавь мобильность голеностопа/каблук или сузь глубину до стабильной опоры':
    'The heel lifts: improve ankle mobility/add a heel or reduce depth to a stable base',
  'Снизь наклон корпуса и сдвиговую нагрузку: проверь What-If (High-Bar/каблук/ширина) или уменьши вес':
    'Reduce torso lean and shear load: check What-If (High-Bar/heel/stance) or lower the load',
  'Разгрузи надколенник: уменьши глубину/темп, используй ягодичный доминирующий подход':
    'Offload the patellofemoral joint: reduce depth/tempo, use a glute-dominant approach',
  'Текущая техника в пределах реабилитационной зоны': 'Current technique is within the rehabilitation zone',
  'Safe Zone не активен — включите зоны патологий в профиле для ужесточения порогов':
    'Safe Zone is not active — enable pathology zones in the profile to tighten the limits',
};

const SAFE_ZONE_FLAG_ITEM_RULES: PatternRule[] = [
  {
    re: /^сдвиг L4–L5 (\d+) Н > (\d+) Н$/,
    en: (m) => `L4–L5 shear ${m[1]} N > ${m[2]} N`,
  },
  {
    re: /^компрессия L4–L5 (\d+) Н > (\d+) Н$/,
    en: (m) => `L4–L5 compression ${m[1]} N > ${m[2]} N`,
  },
  {
    re: /^сгибание колена (\d+)° > (\d+)°$/,
    en: (m) => `knee flexion ${m[1]}° > ${m[2]}°`,
  },
  {
    re: /^вальгус колена (\d+)° > (\d+)°$/,
    en: (m) => `knee valgus ${m[1]}° > ${m[2]}°`,
  },
  {
    re: /^подъём пятки ([\d.]+) см > ([\d.]+) см$/,
    en: (m) => `heel lift ${m[1]} cm > ${m[2]} cm`,
  },
  {
    re: /^PFJ (\d+) Н > (\d+) Н$/,
    en: (m) => `PFJ ${m[1]} N > ${m[2]} N`,
  },
];

/** EN-перевод `SafeZonePhaseFlag.message` («Фаза N%: сдвиг …; …»). */
export function translateSafeZoneFlagMessage(msg: string, locale: Locale): string {
  if (locale !== 'en') return msg;
  const m = msg.match(/^Фаза (\d+)%: (.*)$/);
  if (!m) return msg;
  const parts = m[2].split('; ');
  const enParts: string[] = [];
  for (const p of parts) {
    const t = translateByRules(p, SAFE_ZONE_FLAG_ITEM_RULES);
    if (t == null) return msg;
    enParts.push(t);
  }
  return `Phase ${m[1]}%: ${enParts.join('; ')}`;
}

/** EN-перевод `SafeZoneEvaluation.message`. */
export function translateSafeZoneMessage(msg: string, locale: Locale): string {
  if (locale !== 'en') return msg;
  if (msg === 'Safe Zone выключен') return 'Safe Zone is off';
  if (msg === 'Safe Zone: техника в безопасном коридоре') return 'Safe Zone: technique within the safe corridor';
  const m = msg.match(/^Safe Zone: (\d+) опасных фаз — (.*)$/);
  if (m) return `Safe Zone: ${m[1]} risk phases — ${translateSafeZoneFlagMessage(m[2], 'en')}`;
  return msg;
}

/** EN-перевод `SafeZoneEvaluation.advice[]`. */
export function translateSafeZoneAdvice(advice: string, locale: Locale): string {
  if (locale !== 'en') return advice;
  return ownDict(SAFE_ZONE_ADVICE_EN, advice) ?? advice;
}

const FULL_BODY_SAFE_ZONE_NOTE_RU =
  'Safe Zone полного тела: оценены только суставы с заданными лимитами (колено — сгибание/вальгус, голеностоп — отрыв пятки, L4–L5/PFJ — при наличии сил); остальные суставы каталога помечены unassessed (порогов нет, это не PASS). Скрининг, не диагноз.';
const FULL_BODY_SAFE_ZONE_NOTE_EN =
  'Full-body Safe Zone: only joints with defined limits were assessed (knee — flexion/valgus, ankle — heel lift, L4–L5/PFJ — when forces are available); the remaining catalog joints are marked unassessed (no thresholds, this is not a PASS). Screening, not a diagnosis.';

/**
 * EN-обёртка `SafeZoneEvaluation`: message/flags[].message/advice переводятся,
 * worstPhase ссылается на переведённый флаг (если он был в flags), числа/лимиты не меняются.
 * Для `evaluateFullBodySafeZone` переводится и `noteRu` (границы оценки, не диагноз).
 */
export function translateSafeZone(ev: SafeZoneEvaluation, locale: Locale): SafeZoneEvaluation {
  if (locale !== 'en') return ev;
  const flags = ev.flags.map((f) => ({ ...f, message: translateSafeZoneFlagMessage(f.message, 'en') }));
  let worstPhase = ev.worstPhase
    ? { ...ev.worstPhase, message: translateSafeZoneFlagMessage(ev.worstPhase.message, 'en') }
    : null;
  if (ev.worstPhase) {
    const idx = ev.flags.indexOf(ev.worstPhase);
    if (idx >= 0) worstPhase = flags[idx];
  }
  const translated: SafeZoneEvaluation & { noteRu?: string } = {
    ...ev,
    flags,
    worstPhase,
    message: translateSafeZoneMessage(ev.message, 'en'),
    advice: ev.advice.map((a) => translateSafeZoneAdvice(a, 'en')),
  };
  const noteRu = (ev as { noteRu?: unknown }).noteRu;
  if (typeof noteRu === 'string') {
    translated.noteRu = noteRu === FULL_BODY_SAFE_ZONE_NOTE_RU ? FULL_BODY_SAFE_ZONE_NOTE_EN : noteRu;
  }
  return translated;
}

// ══════════════════════════════════════════════════════════════════════════
// whatif.ts: recommendation + UI-состояния оптимизатора
// ══════════════════════════════════════════════════════════════════════════

const WHATIF_GOAL_EN: Record<string, string> = {
  'Цель — максимум нагрузки на квадрицепс.': 'Goal — maximum quadriceps load.',
  'Цель — максимум гипертрофии ягодичных.': 'Goal — maximum glute hypertrophy.',
  'Цель — минимизировать сдвиговую нагрузку L4–L5.': 'Goal — minimize L4–L5 shear load.',
  'Цель — разгрузить надколенник и коленный сустав.': 'Goal — offload the patellofemoral joint and knee.',
  'Цель — максимум мощности подрыва.': 'Goal — maximum drive power.',
};

const STANCE_EN: Record<string, string> = {
  узкая: 'narrow',
  широкая: 'wide',
  'на ширине плеч': 'shoulder-width',
};

const WHATIF_PART_RULES: PatternRule[] = [
  {
    re: /^Каблук ([\d.]+) см, постановка (.+), гриф (.+)$/,
    en: (m) => `Heel ${m[1]} cm, stance ${ownDict(STANCE_EN, m[2]) ?? m[2]}, bar ${m[3]}`,
  },
  {
    re: /^момент L4–L5 (снизится|вырастет) на ([\d.]+) Н·м \(([+-]?[\d.]+)%\)$/,
    en: (m) => `L4–L5 moment ${m[1] === 'снизится' ? 'will decrease' : 'will increase'} by ${m[2]} N·m (${m[3]}%)`,
  },
  {
    re: /^плечо поясницы (уменьшится|увеличится) на (\d+)%$/,
    en: (m) => `lumbar lever arm ${m[1] === 'уменьшится' ? 'will decrease' : 'will increase'} by ${m[2]}%`,
  },
  {
    re: /^плечо коленного сустава (увеличится|уменьшится) на (\d+)%$/,
    en: (m) => `knee joint lever arm ${m[1] === 'увеличится' ? 'will increase' : 'will decrease'} by ${m[2]}%`,
  },
  {
    re: /^активация квадрицепса ([+-]?\d+)%$/,
    en: (m) => `quadriceps activation ${m[1]}%`,
  },
  {
    re: /^ягодичных ([+-]?\d+)%$/,
    en: (m) => `glute activation ${m[1]}%`,
  },
  {
    re: /^режим Safe Zone: пиковая сдвиговая нагрузка (\d+) Н ≤ (\d+) Н$/,
    en: (m) => `Safe Zone mode: peak shear load ${m[1]} N ≤ ${m[2]} N`,
  },
  {
    re: /^режим Safe Zone: полностью безопасных вариантов в сетке нет \(минимум (\d+) Н > (\d+) Н\) — снизьте вес или глубину$/,
    en: (m) =>
      `Safe Zone mode: no fully safe candidates in the grid (minimum ${m[1]} N > ${m[2]} N) — reduce load or depth`,
  },
];

/**
 * EN-перевод `WhatIfResult.recommendation` (`whatif.ts`): разбирает цели и части
 * по `; ` и собирает ту же структуру с теми же числами/единицами. Неизвестная
 * часть → возвращается исходная строка целиком (честный RU-fallback).
 */
export function translateWhatIfRecommendation(text: string, locale: Locale): string {
  if (locale !== 'en' || !text) return text;
  for (const [ruGoal, enGoal] of Object.entries(WHATIF_GOAL_EN)) {
    if (!text.startsWith(`${ruGoal} `)) continue;
    const restRaw = text.slice(ruGoal.length + 1);
    if (!restRaw.endsWith('.')) return text;
    const rest = restRaw.slice(0, -1);
    const parts = rest.split('; ');
    const out: string[] = [];
    for (const part of parts) {
      const t = translateByRules(part, WHATIF_PART_RULES);
      if (t == null) return text;
      out.push(t);
    }
    return `${enGoal} ${out.join('; ')}.`;
  }
  return text;
}

const WHATIF_UI_EXACT_EN: Record<string, string> = {
  'Лучшая конфигурация применена; в 3D включён Ghost Overlay (базовая поза → новая).':
    'Best configuration applied; Ghost Overlay is enabled in 3D (base pose → new pose).',
};

/** EN-перевод `whatIfMsg` (рекомендация движка, применение, ошибка оптимизатора). */
export function translateWhatIfMessage(text: string, locale: Locale): string {
  if (locale !== 'en' || !text) return text;
  const rec = translateWhatIfRecommendation(text, 'en');
  if (rec !== text) return rec;
  const exact = ownDict(WHATIF_UI_EXACT_EN, text);
  if (exact) return exact;
  const err = text.match(/^Не удалось выполнить оптимизацию: (.*)$/);
  if (err) return `Optimization failed: ${err[1]}`;
  return text;
}

// ══════════════════════════════════════════════════════════════════════════
// archetype.ts: карточка «Архетип атлета» + статусы 2-фото скана
// ══════════════════════════════════════════════════════════════════════════

const ARCHETYPE_SUMMARY_EN: Record<ArchetypeCard['archetypeId'], string> = {
  LONG_LEVER_BACK:
    'Long femur relative to the torso and/or a positive Ape Index: strong pull and deadlift, but a larger lumbar moment in a deep squat. A wider stance/heel and trunk lean control are needed.',
  LONG_LEVER_QUAD:
    'Long shins/thighs with a relatively short torso: a deep squat gives a larger range and quad stretch; watch PFJ and valgus, use a heel and Front/High-Bar.',
  SHORT_LEVER_BACK:
    'Short levers and a strong posterior chain: fast out of the sticking point in pulls and good Low-Bar mechanics; watch depth and glute stretch.',
  SHORT_LEVER_QUAD:
    'Short torso/short levers: powerful drive in the squat and bench, easier to keep the torso upright; for hypertrophy add Lengthened Partials and pauses in the stretch.',
  BALANCED:
    'Proportions close to the “golden middle”: classic High-Bar squat, bench press and snatch suit without pronounced anthropometric compensation.',
};

const ARCHETYPE_TITLE_RU_EN: Record<string, string> = {
  'Длиннорычажный, доминанта спины': 'Long-lever, posterior-chain dominant',
  'Длиннорычажный, квадрицепс-доминант': 'Long-lever, quad-dominant',
  'Короткорычажный, доминанта спины': 'Short-lever, posterior-chain dominant',
  'Короткорычажный, квадрицепс-доминант': 'Short-lever, quad-dominant',
  'Сбалансированный атлет': 'Balanced athlete',
};

const ARCHETYPE_REC_EN: Record<string, string> = {
  'ширина плеч + 5–10 см, носки 25–30°': 'shoulder width + 5–10 cm, toes 25–30°',
  'широкая постановка, носки 30–35°': 'wide stance, toes 30–35°',
  'на ширине плеч или чуть шире, носки 15–25°': 'shoulder width or slightly wider, toes 15–25°',
  'широкий хват (в жиме до 81 см по IPF), олимпийские тяги с запасом по ширине':
    'wide grip (up to 81 cm on bench per IPF), Olympic pulls with a width margin',
  'узкий/средний хват, акцент на трицепс и грудные': 'narrow/medium grip, focus on triceps and chest',
  'штангетка с каблуком 2.0–3.0 см (или подпятник 1.5–2.5 см)':
    'weightlifting shoe with a 2.0–3.0 cm heel (or a 1.5–2.5 cm heel wedge)',
  'плоская подошва 0–1.5 см': 'flat sole 0–1.5 cm',
  'наклон 15–30° для акцента на ключичную порцию': '15–30° incline to emphasise the clavicular head',
  'горизонтальная скамья + пауза на груди 0.5–1 с': 'flat bench + 0.5–1 s pause on the chest',
  'snatch (широкий хват)': 'snatch (wide grip)',
};

const ARCHETYPE_STATUS_EN: Record<string, string> = {
  'Распознавание пропорций (MediaPipe Pose, on-device)…': 'Measuring proportions (MediaPipe Pose, on-device)…',
  'Поза не распознана на фото: нужен рост в полный рост, фронтально/сбоку, ровный свет.':
    'Pose not detected in the photo: a full-body view, front/side, even lighting is required.',
  'Недостаточно точек для расчёта пропорций — переснимите в полный рост.':
    'Not enough points to calculate proportions — retake a full-body photo.',
  'Фронтальное фото принято. Добавьте сагиттальное (сбоку) для уточнения бедра/торса.':
    'Front photo accepted. Add a sagittal (side) photo to refine thigh/torso.',
};

/**
 * EN-обёртка `ArchetypeCard`: `titleRu` в возвращаемом view содержит EN-название
 * (`titleEn`), `summary` и `recommendations` переводятся по словарям архетипов.
 */
export function translateArchetype(card: ArchetypeCard, locale: Locale): ArchetypeCard {
  if (locale !== 'en') return card;
  const rec = card.recommendations;
  return {
    ...card,
    titleRu: (card.titleEn || card.titleRu || '').trim() ? card.titleEn || card.titleRu : card.titleRu,
    summary: ownDict(ARCHETYPE_SUMMARY_EN, card.archetypeId) ?? card.summary,
    recommendations: {
      stanceWidth: ownDict(ARCHETYPE_REC_EN, rec.stanceWidth) ?? rec.stanceWidth,
      gripWidth: ownDict(ARCHETYPE_REC_EN, rec.gripWidth) ?? rec.gripWidth,
      shoes: ownDict(ARCHETYPE_REC_EN, rec.shoes) ?? rec.shoes,
      benchIncline: ownDict(ARCHETYPE_REC_EN, rec.benchIncline) ?? rec.benchIncline,
      olympicVariations: rec.olympicVariations.map((v) => ownDict(ARCHETYPE_REC_EN, v) ?? v),
    },
  };
}

/** EN-перевод статуса 2-фото скана (`archetypeMsg` в LabHub). */
export function translateArchetypeMessage(text: string, locale: Locale): string {
  if (locale !== 'en' || !text) return text;
  const exact = ownDict(ARCHETYPE_STATUS_EN, text);
  if (exact) return exact;
  const m = text.match(/^Архетип: (.+?) · Ape Index (.+) \(([+-]?[\d.]+|[\d.]+) см\) · Femur\/Torso (.+)$/);
  if (m) {
    const titleEn = ownDict(ARCHETYPE_TITLE_RU_EN, m[1]) ?? m[1];
    return `Archetype: ${titleEn} · Ape Index ${m[2]} (${m[3]} cm) · Femur/Torso ${m[4]}`;
  }
  return text;
}

// ══════════════════════════════════════════════════════════════════════════
// matchmaker.ts: note, preset.note/machineSeatHint, safetyFlags
// ══════════════════════════════════════════════════════════════════════════

const MATCH_STRING_EN: Record<string, string> = {
  'Тяговый паттерн: сохраняй нейтральную спину, акцент на растяжение целевого пучка':
    'Hinge pattern: keep a neutral spine, focus on stretching the target bundle',
  'Присед: контролируй глубину и каблук; при Safe Zone ограничь флексию колена':
    'Squat: control depth and heel; with Safe Zone limit knee flexion',
  'Контролируй темп и амплитуду в целевой зоне растяжения': 'Control tempo and range in the target stretch zone',
  'Ось вращения рычага совместить с суставом; ролик на уровне целевого пучка':
    'Align the lever rotation axis with the joint; place the roller at the target bundle level',
  'Осевая/сдвиговая нагрузка на поясницу': 'Axial/shear load on the lower back',
  'Компрессия L4–L5 в приседе': 'L4–L5 compression in the squat',
  'Высокая нагрузка на надколенник/колено': 'High load on the patellofemoral joint/knee',
  'Глубокая флексия колена ограничена Safe Zone': 'Deep knee flexion is limited by Safe Zone',
  'Плечевой импинджмент: ограничить вынос/отведение': 'Shoulder impingement: limit elevation/abduction',
  'Нагрузка на связки локтя': 'Load on the elbow ligaments',
};

/** EN-перевод строки matchmaker (note/preset/flag). */
export function translateMatchmakerString(text: string, locale: Locale): string {
  if (locale !== 'en' || !text) return text;
  const matchExact = ownDict(MATCH_STRING_EN, text);
  if (matchExact) return matchExact;
  if (text.startsWith('Фаза ')) return translateSafeZoneFlagMessage(text, 'en');
  if (text === 'В каталоге нет упражнений с этим пучком') return 'No exercises for this bundle in the catalog';
  const sz = text.match(
    /^Safe Zone активен: (\d+) из (\d+) упражнений полностью безопасны; небезопасные опущены в рейтинге\.$/,
  );
  if (sz) return `Safe Zone is active: ${sz[1]} of ${sz[2]} exercises are fully safe; unsafe ones are ranked lower.`;
  if (text === 'Безопасность оценена по общим порогам; при патологиях включите Safe Zone.')
    return 'Safety is estimated with general thresholds; enable Safe Zone for pathologies.';
  return text;
}

/** EN-версия `MatchmakerResultItem`: переводятся preset.note/machineSeatHint и safetyFlags. */
export function translateMatchmakerItem(item: MatchmakerResultItem, locale: Locale): MatchmakerResultItem {
  if (locale !== 'en') return item;
  return {
    ...item,
    safetyFlags: item.safetyFlags.map((f) => translateMatchmakerString(f, 'en')),
    preset: {
      ...item.preset,
      machineSeatHint: item.preset.machineSeatHint
        ? translateMatchmakerString(item.preset.machineSeatHint, 'en')
        : item.preset.machineSeatHint,
      note: translateMatchmakerString(item.preset.note, 'en'),
    },
  };
}

/**
 * EN-версия `MatchmakerResult`: `note` и элементы `results` переводятся;
 * `targetBundleId`/`targetNameRu`/`exercise`/числа остаются как есть.
 */
export function translateMatchmaker(m: MatchmakerResult, locale: Locale): MatchmakerResult {
  if (locale !== 'en') return m;
  return {
    ...m,
    note: translateMatchmakerString(m.note, 'en'),
    targetNameRu: ownDict(BUNDLE_NAME_EN, m.targetBundleId) ?? m.targetNameRu,
    results: m.results.map((r) => translateMatchmakerItem(r, 'en')),
  };
}

// ══════════════════════════════════════════════════════════════════════════
// closed-loop.ts / sync / UI-сообщения секции diary (+ pdf/custom/what-if)
// ══════════════════════════════════════════════════════════════════════════

const UI_EXACT_EN: Record<string, string> = {
  'Нет сессий биомеханики: контракт пуст, планировщик не изменён.':
    'No biomechanics sessions: the contract is empty, the planner is unchanged.',
  'VBT-падение скорости не зафиксировано — применена только корректировка распределения тоннажа.':
    'No VBT velocity drop recorded — only the tonnage distribution adjustment was applied.',
  'Сравнение сессий: разные веса/ракурсы учитывайте при интерпретации динамики.':
    'Session comparison: different loads/views should be considered when interpreting the trend.',
  'Нет сессий/тоннажа по пучкам: объём передавать нечего.': 'No sessions/bundle tonnage: nothing to send for volume.',
  'Подход закреплён как личный «Золотой эталон» — будущие подходы сравниваются с ним через DTW.':
    'The set is saved as your personal “Golden Reference” — future sets are compared to it via DTW.',
  'Сессия удалена из локального дневника биомеханики.': 'Session deleted from the local biomechanics diary.',
  'Золотой эталон снят.': 'Golden reference cleared.',
  'Проверка сети…': 'Checking network…',
  'Синхронизация выключена — приложение полностью работает офлайн.': 'Sync is off — the app works fully offline.',
  'Нет сети — синхронизация пропущена (Graceful Offline Handling), данные остались локально.':
    'No network — sync skipped (Graceful Offline Handling), data stays local.',
  'Онлайн-слой включён (опционально).': 'Online layer enabled (optional).',
  'Онлайн-слой выключен — 100% офлайн.': 'Online layer disabled — 100% offline.',
  'Резервное копирование видеоархива разрешено явно (по Wi-Fi).':
    'Video archive backup explicitly allowed (over Wi-Fi).',
  'Видео не выгружается в сеть (только JSON-метаданные).': 'Video is not uploaded to the network (JSON metadata only).',
  'Лучшая конфигурация применена; в 3D включён Ghost Overlay (базовая поза → новая).':
    'Best configuration applied; Ghost Overlay is enabled in 3D (base pose → new pose).',
};

const PLANNER_LABEL_RULES: PatternRule[] = [
  {
    re: /^Биомеханика: объём ×([\d.]+), RIR ([+-]?\d+)(?: \(VL ([\d.]+)%\))?$/,
    en: (m) => `Biomechanics: volume ×${m[1]}, RIR ${m[2]}${m[3] ? ` (VL ${m[3]}%)` : ''}`,
  },
  {
    re: /^Биомеханика · фактический тоннаж по пучкам \((\d+) групп\)$/,
    en: (m) => `Biomechanics · actual tonnage by bundles (${m[1]} groups)`,
  },
  {
    re: /^факт\. тоннаж по пучкам, сессий: (\d+)$/,
    en: (m) => `actual tonnage by bundles, sessions: ${m[1]}`,
  },
];

/** EN для `label` payload closed-loop (`buildAutoregApplyPayload`/`buildVolumeApplyPayload`). */
export function translatePlannerLabel(label: string, locale: Locale): string {
  if (locale !== 'en') return label;
  return translateByRules(label, PLANNER_LABEL_RULES) ?? label;
}

const LOOP_LINE_RULES: PatternRule[] = [
  {
    re: /^Эквивалентные сеты: (.*)$/,
    en: (m) => `Equivalent sets: ${m[1]}`,
  },
  {
    re: /^1ПМ дня \(LVP\/VBT\): (.+) кг · рек\. вес (.+) кг · RIR (.+)$/,
    en: (m) => `Daily 1RM (LVP/VBT): ${m[1]} kg · rec. load ${m[2]} kg · RIR ${m[3]}`,
  },
  {
    re: /^Velocity Loss (\d+)% — объём ×([\d.]+), RIR \+(\d+); распределение по фактическим пучкам\.$/,
    en: (m) => `Velocity Loss ${m[1]}% — volume ×${m[2]}, RIR +${m[3]}; distribution by actual bundles.`,
  },
  {
    re: /^Velocity Loss (\d+)% в целевом коридоре — объём ×([\d.]+), RIR ([+-]?\d+)\.$/,
    en: (m) => `Velocity Loss ${m[1]}% within the target corridor — volume ×${m[2]}, RIR ${m[3]}.`,
  },
  {
    re: /^Потеря скорости (.+)% — снизить вес на (.+)% и\/или убрать повтор$/,
    en: (m) => `Velocity loss ${m[1]}% — reduce load by ${m[2]}% and/or remove a rep`,
  },
  {
    re: /^Потеря скорости (.+)% — запас велик, можно добавить (.+)% веса$/,
    en: (m) => `Velocity loss ${m[1]}% — reserve is high, you can add ${m[2]}% load`,
  },
  {
    re: /^Потеря скорости (.+)% в целевом коридоре — вес оставить$/,
    en: (m) => `Velocity loss ${m[1]}% is within the target corridor — keep the load`,
  },
];

const MESSAGE_RULES: PatternRule[] = [
  {
    re: /^Не удалось выполнить оптимизацию: (.*)$/,
    en: (m) => `Optimization failed: ${m[1]}`,
  },
  {
    re: /^Пользовательский пресет сохранён локально: (.*)$/,
    en: (m) => `Custom preset saved locally: ${m[1]}`,
  },
  {
    re: /^Ошибка конструктора: (.*)$/,
    en: (m) => `Builder error: ${m[1]}`,
  },
  {
    re: /^Отчёт (PDF|SVG) сформирован локально \(офлайн\)\.$/,
    en: (m) => `Report ${m[1]} generated locally (offline).`,
  },
  {
    re: /^Ошибка экспорта: (.*)$/,
    en: (m) => `Export failed: ${m[1]}`,
  },
  {
    re: /^Передано в планировщик: (.+)\. План пересчитан при следующем применении в редакторе \(событие planner-apply\)\.$/,
    en: (m) =>
      `Sent to planner: ${translatePlannerLabel(m[1], 'en')}. The plan is recalculated on the next apply in the editor (planner-apply event).`,
  },
  {
    re: /^Не удалось передать корректировку: (.*)$/,
    en: (m) => `Failed to send the adjustment: ${m[1]}`,
  },
  {
    re: /^Передано распределение объёма по фактическим пучкам: (.+)\.$/,
    en: (m) => `Volume distribution by actual bundles sent: ${translatePlannerLabel(m[1], 'en')}.`,
  },
  {
    re: /^Не удалось передать объём: (.*)$/,
    en: (m) => `Failed to send volume: ${m[1]}`,
  },
  {
    re: /^Синхронизация завершена: сессий отправлено (\d+), OTA обновлено (\d+)\.$/,
    en: (m) => `Sync complete: sessions sent ${m[1]}, OTA updated ${m[2]}.`,
  },
  {
    re: /^Синхронизация недоступна: (.*)$/,
    en: (m) => `Sync unavailable: ${m[1]}`,
  },
];

/**
 * EN-перевод сообщений Closed-Loop / Sync / Diary (и строк `closedLoopSummaryLines`):
 * `loopMsg`, `syncMsg`, `diaryMsg`, `contract.note`, `autoregulation.note`, `comparison.note`.
 * RU-ветка и неизвестные шаблоны → исходная строка байт-в-байт.
 */
export function translateLoopMessage(text: string, locale: Locale): string {
  if (locale !== 'en' || !text) return text;
  const exact = ownDict(UI_EXACT_EN, text);
  if (exact) return exact;
  const line = translateByRules(text, LOOP_LINE_RULES);
  if (line != null) return line;
  const msg = translateByRules(text, MESSAGE_RULES);
  if (msg != null) return msg;
  const whatIf = translateWhatIfMessage(text, 'en');
  if (whatIf !== text) return whatIf;
  const archetype = translateArchetypeMessage(text, 'en');
  if (archetype !== text) return archetype;
  return text;
}

/**
 * Универсальный EN-перевод строкового состояния LabHub (`whatIfMsg`, `loopMsg`,
 * `syncMsg`, `diaryMsg`, `pdfMsg`, `archetypeMsg`). RU → исходная строка.
 */
export function translateLabhubMessage(text: string, locale: Locale): string {
  if (locale !== 'en' || !text) return text;
  const whatIf = translateWhatIfMessage(text, 'en');
  if (whatIf !== text) return whatIf;
  const loop = translateLoopMessage(text, 'en');
  if (loop !== text) return loop;
  const archetype = translateArchetypeMessage(text, 'en');
  if (archetype !== text) return archetype;
  const msg = translateByRules(text, MESSAGE_RULES);
  if (msg != null) return msg;
  return ownDict(UI_EXACT_EN, text) ?? ownDict(LABHUB_EN_DICT, text) ?? text;
}
