/**
 * biomechanics-video-whatif-en.ts — UI-side EN-словарь и трансляторы для панели
 * «Правка техники (What-If)» (`BiomechanicsVideoWhatIfPanel.tsx`) и строк движка
 * `video-whatif.ts` (`summaryRu`, `noteRu`, `parameters.noteRu`, `muscles[].nameRu/groupRu`,
 * `errors.*.labelRu/thresholdRu`, `WHATIF_PRESETS[].labelRu/descriptionRu`).
 *
 * Сам движок `video-whatif.ts` не меняется: RU-поля/JSON-экспорт остаются байт-в-байт RU.
 * RU-локаль → исходная строка байт-в-байт; EN → перевод из словаря или по шаблону с
 * сохранением чисел/единиц; неизвестная строка → честный RU-fallback (EN не выдумывается).
 */
import type { Locale } from './BiomechanicsI18n';
import { biomechT } from './BiomechanicsI18n';

/** Статические строки панели + пресеты + единицы, которых нет в общем словаре. */
export const WHATIF_UI_EN: Record<string, string> = {
  // ── Охват правки (SCOPES) ──
  'Только этот кадр': 'This frame only',
  'Эта фаза': 'This phase',
  'Весь подход': 'Whole set',

  // ── Подписи параметров (PARAMS[].label) ──
  'Сгибание локтя (+ = сгибание)': 'Elbow flexion (+ = flex)',
  'Сгибание плеча': 'Shoulder flexion',
  'Отведение локтей (+ развести)': 'Elbow flare (+ spread)',
  'Предплечье (stack)': 'Forearm (stack)',
  'Залом кисти': 'Wrist extension (bend)',
  'Наклон корпуса': 'Torso lean',
  'Наклон таза (APT+/PPT−)': 'Pelvic tilt (APT+/PPT−)',
  'Сдвиг таза': 'Hip shift',
  'L4–L5 (поясница)': 'L4–L5 (lumbar)',
  'T1–T12 (грудной отдел)': 'T1–T12 (thoracic)',
  'C1–C7 (шея)': 'C1–C7 (neck)',
  'Сгибание ТБС': 'Hip flexion',
  'Сгибание колена': 'Knee flexion',
  'Сгибание голеностопа': 'Ankle flexion',
  'Вальгус колена (+ внутрь)': 'Knee valgus (+ inward)',
  'Подъём пятки (каблук)': 'Heel lift (heel wedge)',
  'Ширина постановки': 'Stance width',
  'Разворот носков': 'Toe-out angle',
  'Вес грифа (Δ)': 'Bar weight (Δ)',
  'Ширина хвата (× к видео)': 'Grip width (× video)',
  'Наклон скамьи': 'Bench angle',
  'Темп повтора': 'Rep tempo',
  'Пауза в нижней точке': 'Pause at the bottom',
  'Амплитуда (ROM)': 'Amplitude (ROM)',
  'Смещение грифа X': 'Bar offset X',
  'Смещение грифа Y': 'Bar offset Y',

  // ── Группы параметров и быстрые суставы ──
  'Суставы и корпус': 'Joints and torso',
  'Стопы и колени': 'Feet and knees',
  'Инвентарь и параметры': 'Equipment and parameters',
  Локоть: 'Elbow',
  Колено: 'Knee',
  ТБС: 'Hip',
  Плечо: 'Shoulder',
  Голеностоп: 'Ankle',
  Кисть: 'Wrist',
  'лев.': 'left',
  'прав.': 'right',
  см: 'cm',
  кг: 'kg',
  с: 's',

  // ── Подсказки и заголовки панели ──
  'Гриф X': 'Bar X',
  'Гриф Y': 'Bar Y',
  Корпус: 'Torso',
  '3D Ghost синхр.': '3D Ghost synced',
  '3D Split-Screen готов': '3D Split-Screen ready',
  'Зоны ROM · распределение нагрузки': 'ROM zones · load breakdown',
  'Низ (0–33%)': 'Bottom (0–33%)',
  'Середина (34–66%)': 'Mid (34–66%)',
  'Верх (67–100%)': 'Top (67–100%)',
  'Диагностика кинетической цепи': 'Kinetic chain leak diagnosis',
  'Доступно во вкладке «3D Split-Screen» — правки углов мгновенно вращают 3D Ghost и обновляют Heatmap.':
    'Available in “3D Split-Screen” — angle edits rotate the 3D Ghost and update the Heatmap live.',
  'Нет утечек цепи': 'No chain leaks detected',
  'Ключевые регионы · быстрый сдвиг': 'Key regions · quick nudge',
  'Нажмите на сустав, корпус или гриф на видео — перетаскивание обновляет углы, дугу и 3D Ghost.':
    'Drag any joint, torso, or bar on the video — angles, live arc, and 3D Ghost update immediately.',
  'Хэндлы всех суставов (плечо/локоть/кисть/ТБС/колено/голеностоп), корпуса, грифа и узлов сплайна на сцене перетаскиваются мышью или касанием; дуга и лупа 2× показывают точный угол в реальном времени.':
    'Handles for all joints (shoulder/elbow/wrist/hip/knee/ankle), torso, bar, and spline nodes drag directly with mouse or touch; the live arc and 2× loupe show the exact angle in real time.',
  'Хэндлы локтей/коленей/ТБС на сцене перетаскиваются мышью или касанием (+ = сгибание); те же углы доступны слайдерами ниже и с клавиатуры.':
    'The elbow/knee/hip handles on the stage can be dragged with mouse or touch (+ = flexion); the same angles are available via the sliders below and from the keyboard.',
  'Траектория грифа · сплайн 3 узла': 'Bar path · 3-node spline',
  'Смещение грифа от факта в см: +dx вправо по кадру, +dy вверх; узлы привязаны к фазе повтора (Catmull-Rom).':
    'Bar offset from fact in cm: +dx to the right of the frame, +dy up; nodes are tied to the rep phase (Catmull-Rom).',
  'Сплайн: сброс (3 узла)': 'Spline: reset (3 nodes)',
  'Убрать сплайн': 'Remove spline',
  'Доли — относительный вклад пучков (Σ = 100.0%); Н·м — модельный вклад статического момента силы тяжести, не измерение на человеке.':
    'Shares are relative bundle contributions (Σ = 100.0%); N·m is the model static gravity-moment contribution, not a measurement on a person.',

  // ── Пресеты правки техники (WHATIF_PRESETS[].labelRu / descriptionRu) ──
  'Локти к корпусу (−25°)': 'Elbows tucked (−25°)',
  'Уменьшить отведение локтей на 25°: снижается импинджмент и нагрузка на передние дельты.':
    'Reduce elbow flare by 25°: lowers impingement and anterior delt load.',
  'Нейтральная кисть': 'Neutral wrist',
  'Убрать залом кисти (отклонение от оси предплечья −20°).':
    'Remove wrist extension (deviation from the forearm axis −20°).',
  'Пятки на полу': 'Heels on the floor',
  'Опустить пятки (виртуальный каблук −2.5 см).': 'Lower the heels (virtual heel wedge −2.5 cm).',
  'Нейтральная поясница': 'Neutral lower back',
  'Убрать Butt Wink: разгибание L4–L5 −7.5°, таз без запрокидывания.':
    'Remove Butt Wink: L4–L5 extension −7.5°, no pelvic tuck.',
  'Гриф по вертикали': 'Bar vertical',
  'Сбросить смещение грифа и выровнять сплайн траектории (dx = 0).':
    'Reset bar offset and align the path spline (dx = 0).',
  'Глубже сед (+8°)': 'Deeper squat (+8°)',
  'Увеличить сгибание ТБС/колена и дорсифлексию голеностопа.': 'Increase hip/knee flexion and ankle dorsiflexion.',
  'Темп 3-1': 'Tempo 3-1',
  'Контролируемый темп 3 с и пауза 1 с.': 'Controlled 3 s tempo and a 1 s pause.',
  'Скамья 30°': 'Bench 30°',
  'Наклон скамьи 30° — акцент на ключичную часть грудной мышцы.':
    '30° bench angle — emphasizes the clavicular part of the pectoralis.',
  'Узкий хват': 'Narrow grip',
  'Хват ×0.85 — больше нагрузки на трицепс.': 'Grip ×0.85 — more load on the triceps.',
  'Широкий хват': 'Wide grip',
  'Хват ×1.15 — больше нагрузки на грудные.': 'Grip ×1.15 — more load on the chest.',
  '+20 кг на грифе': '+20 kg on the bar',
  'Добавить 20 кг к весу снаряда — моменты и вклады пучков пересчитываются.':
    'Add 20 kg to the bar weight — moments and bundle shares are recalculated.',

  // ── Параметры повтора (WhatIfParameters.noteRu) ──
  'Темп/пауза/ROM и вес грифа — параметры плана повтора; моменты на кадре пересчитаны с итоговым весом грифа (точка снаряда — трек грифа или fallback по запястьям). Вальгус колена отображается и оценивается только во фронтальной/диагональной проекции; ширина постановки и разворот носков влияют на доли пучков через geometry_modifiers в любой проекции (визуально — во фронтальной).':
    'Tempo/pause/ROM and bar weight are rep-plan parameters; moments on the frame are recalculated with the final bar weight (bar point — bar track or wrist fallback). Knee valgus is displayed and scored only in the frontal/diagonal projection; stance width and toe-out affect bundle shares via geometry_modifiers in any projection (visually — in the frontal one).',
};

/** Имена 32 пучков `WHATIF_MUSCLES[].nameRu` → EN. */
export const WHATIF_MUSCLE_NAME_EN: Record<string, string> = {
  'Прямая мышца бедра': 'Rectus femoris',
  'Латеральная широкая': 'Vastus lateralis',
  'Медиальная широкая': 'Vastus medialis',
  'Ягодичная большая (верх)': 'Gluteus maximus (upper)',
  'Ягодичная большая (низ)': 'Gluteus maximus (lower)',
  'Ягодичная средняя': 'Gluteus medius',
  'Приводящая большая': 'Adductor magnus',
  'Двуглавая бедра (длинная)': 'Biceps femoris (long head)',
  'Полусухожильная/полуперепончатая': 'Semitendinosus/semimembranosus',
  'Разгибатели поясницы': 'Lumbar erectors',
  'Разгибатели грудного отдела': 'Thoracic erectors',
  'Широчайшая (верх)': 'Latissimus dorsi (upper)',
  'Широчайшая (низ)': 'Latissimus dorsi (lower)',
  'Трапециевидная (верх)': 'Trapezius (upper)',
  'Трапециевидная (середина)': 'Trapezius (middle)',
  'Грудная (ключичная)': 'Pectoralis major (clavicular)',
  'Грудная (грудинно-рёберная)': 'Pectoralis major (sternocostal)',
  'Дельтовидная передняя': 'Anterior deltoid',
  'Дельтовидная средняя': 'Lateral deltoid',
  'Дельтовидная задняя': 'Posterior deltoid',
  'Двуглавая плеча (длинная)': 'Biceps brachii (long head)',
  Плечелучевая: 'Brachioradialis',
  'Трёхглавая (длинная)': 'Triceps (long head)',
  'Трёхглавая (латеральная)': 'Triceps (lateral head)',
  'Икроножная (медиальная)': 'Gastrocnemius (medial head)',
  'Икроножная (латеральная)': 'Gastrocnemius (lateral head)',
  Камбаловидная: 'Soleus',
  'Передняя большеберцовая': 'Tibialis anterior',
  'Прямая живота': 'Rectus abdominis',
  'Наружная косая': 'External oblique',
  'Сгибатель кисти': 'Wrist flexor',
  'Разгибатель кисти': 'Wrist extensor',
};

/** Группы пучков `WHATIF_MUSCLES[].groupRu` → EN. */
export const WHATIF_GROUP_EN: Record<string, string> = {
  Квадрицепс: 'Quadriceps',
  Ягодичные: 'Glutes',
  Аддукторы: 'Adductors',
  Хамстринги: 'Hamstrings',
  'Разгибатели спины': 'Spinal erectors',
  Широчайшие: 'Lats',
  Трапеция: 'Traps',
  Грудные: 'Chest',
  Дельты: 'Delts',
  Бицепсы: 'Biceps',
  Предплечья: 'Forearms',
  Трицепсы: 'Triceps',
  Голени: 'Calves',
  'Передняя голень': 'Anterior lower leg',
  Кор: 'Core',
};

/** Подписи ErrorDiff `ERROR_META[].labelRu` → EN. */
export const WHATIF_ERROR_LABEL_EN: Record<string, string> = {
  'Избыточное отведение локтей (импинджмент плеча)': 'Excessive elbow flare (shoulder impingement)',
  'Предплечье не под нагрузкой (forearm stack)': 'Forearm not stacked (forearm stack)',
  'Залом кисти (wrist extension)': 'Wrist extension (wrist bend)',
  'Отрыв пятки': 'Heel lift',
  'Butt Wink (сгибание L4–L5 в глубоком седе)': 'Butt Wink (L4–L5 flexion in deep squat)',
  'Вальгус колена': 'Knee valgus',
  'Грудной кифоз (T1–T12)': 'Thoracic kyphosis (T1–T12)',
  'Избыточный наклон таза (APT/PPT)': 'Excessive pelvic tilt (APT/PPT)',
  'Переразгибание шеи (C1–C7)': 'Cervical hyperextension (C1–C7)',
};

/** Пороги ErrorDiff `ERROR_META[].thresholdRu` → EN (числа/единицы сохраняются). */
export const WHATIF_ERROR_THRESHOLD_EN: Record<string, string> = {
  'flare ≤ 75°': 'flare ≤ 75°',
  'отклонение от вертикали ≤ 12°': 'deviation from vertical ≤ 12°',
  'отклонение кисти ≤ 25°': 'wrist deviation ≤ 25°',
  '≤ 1.5 см': '≤ 1.5 cm',
  '≤ 7.5° при сгибании колена > 100°': '≤ 7.5° with knee flexion > 100°',
  '≤ 5°': '≤ 5°',
  '≤ 10°': '≤ 10°',
  '≤ 20°': '≤ 20°',
};

/** Текстовые блоки `noteRu` (WHATIF_NOTE_RU + приписки движка) → EN. */
const NOTE_BLOCKS: ReadonlyArray<readonly [string, string]> = [
  [
    'Модельная оценка по 2D-точкам MediaPipe и антропометрии de Leva (Winter): статические моменты силы тяжести на кадре; не измерение на человеке, не диагноз и не эталон техники. Вклад пучков — относительная доля (Σ = 100%) и модельный вклад момента, Н·м; для proposed-групп — приближение.',
    'Model estimate from 2D MediaPipe points and de Leva (Winter) anthropometry: static gravity moments on the frame; not a measurement on a person, not a diagnosis and not a technique standard. Bundle contribution is a relative share (Σ = 100%) and a model moment contribution, N·m; for proposed groups it is an approximation.',
  ],
  [
    'Недостаточно видимых точек позы для пересчёта нагрузки.',
    'Not enough visible pose points to recalculate the load.',
  ],
  [
    'Точка грифа не трекалась на кадре — положение снаряда оценено по середине запястий (fallback, как в cv-pipeline); смещение/сплайн грифа и вес применяются к этой точке.',
    'The bar point was not tracked on the frame — the implement position is estimated from the midpoint of the wrists (fallback, as in cv-pipeline); bar offset/spline and weight are applied to this point.',
  ],
  [
    'Вальгус колена отображается и оценивается только во фронтальной/диагональной проекции; ширина постановки и разворот носков влияют на доли пучков через geometry_modifiers в любой проекции (визуально — во фронтальной).',
    'Knee valgus is displayed and scored only in the frontal/diagonal projection; stance width and toe-out affect bundle shares via geometry_modifiers in any projection (visually — in the frontal one).',
  ],
  [
    'Замкнутая цепь (Two-Bone IK, 2D): аналитическое двухзвенное IK сохраняет длины звеньев и выбирает положение локтя/колена, ближайшее к текущему; кисти удерживаются на грифе (каждая — со своим смещением от точки грифа), стопы — на опоре. В 2D фиксированные таз и стопа задают сгибание колена: правки hipFlex/kneeFlex/ankleFlex/heelLift пересчитываются IK к опорной стопе и могут быть нейтрализованы (используйте stanceWidth/hipShift или выключите цепь). Не моделирует 3D-кинематику и реакции в суставах замкнутой кинетической цепи. Невязка — расстояние до недостижимой цели (упор в предел досягаемости), а не медицинский показатель.',
    'Closed chain (Two-Bone IK, 2D): analytical two-bone IK preserves limb lengths and picks the elbow/knee position nearest to the current one; hands stay on the bar (each with its own offset from the bar point), feet on the support. In 2D the fixed pelvis and foot define knee flexion: hipFlex/kneeFlex/ankleFlex/heelLift edits are recomputed by IK to the support foot and may be neutralized (use stanceWidth/hipShift or turn the chain off). It does not model 3D kinematics or joint reactions of a closed kinetic chain. The residual is the distance to an unreachable target (reach limit hit), not a medical metric.',
  ],
];

/** Точные строки `summaryRu` (без динамических частей) → EN. */
const SUMMARY_EXACT_EN: Record<string, string> = {
  'Недостаточно данных позы на кадре — правка не рассчитана (нужно ≥20 видимых точек MediaPipe).':
    'Not enough pose data on the frame — the edit is not computed (≥20 visible MediaPipe points required).',
  'На этом кадре правка не применяется (охват «только выбранный кадр»); значения совпадают с фактом.':
    'On this frame the edit is not applied (scope “selected frame only”); values match the fact.',
  'Правка вне области действия (Gaussian-вес < 1e-4); значения на кадре совпадают с фактом.':
    'Edit is outside the scope (Gaussian weight < 1e-4); values on the frame match the fact.',
  'Правка применена (изменения меньше порога отображения).': 'Edit applied (changes are below the display threshold).',
};

const SUMMARY_ANGLE_LABELS: Record<string, string> = {
  локоть: 'elbow',
  плечо: 'shoulder',
  ТБС: 'hip',
  колено: 'knee',
  голеностоп: 'ankle',
};

const SUMMARY_JOINT_LABELS: Record<string, string> = {
  ELBOW: 'Elbow',
  SHOULDER: 'Shoulder',
  HIP: 'Hip',
  KNEE: 'Knee',
  ANKLE: 'Ankle',
  WRIST: 'Wrist',
  LUMBAR: 'L4–L5',
  CERVICAL: 'C1–C7',
};

function fromDict(dict: Record<string, string>, ru: string): string {
  return dict[ru] ?? ru;
}

function translateAngleList(part: string): string | null {
  const items = part.split('; ');
  const out: string[] = [];
  for (const item of items) {
    const m =
      /^(локоть|плечо|ТБС|колено|голеностоп) (-?\d+(?:\.\d+)?)° → (-?\d+(?:\.\d+)?)° \(([+−]?\d+(?:\.\d+)?)°\)$/.exec(
        item,
      );
    if (!m) return null;
    const label = SUMMARY_ANGLE_LABELS[m[1]];
    if (!label) return null;
    out.push(`${label} ${m[2]}° → ${m[3]}° (${m[4]}°)`);
  }
  return out.join('; ');
}

function translateLoadPart(part: string): string | null {
  const m = /^нагрузка — ([\s\S]+)$/.exec(part);
  if (!m) return null;
  const entries = m[1].split('; ');
  const out: string[] = [];
  for (const entry of entries) {
    const em = /^(.+?): ([\d.]+)% → ([\d.]+)% \(([+−]?[\d.]+) п\.п\., ([+−]?[\d.]+) Н·м\)$/.exec(entry);
    if (!em) return null;
    out.push(`${fromDict(WHATIF_GROUP_EN, em[1])}: ${em[2]}% → ${em[3]}% (${em[4]} pp, ${em[5]} N·m)`);
  }
  return `load — ${out.join('; ')}`;
}

function translateJointMomentsPart(part: string): string | null {
  const items = part.split('; ');
  const out: string[] = [];
  for (const item of items) {
    const m = /^([A-Z_]+)(?: (LEFT|RIGHT))?: ([^;]+?) → ([^;]+?) Н·м \(([+−]?[\d.]+) Н·м\)$/.exec(item);
    if (!m) return null;
    const joint = SUMMARY_JOINT_LABELS[m[1]];
    if (!joint) return null;
    const side = m[2] ? ` ${m[2].toLowerCase()}` : '';
    out.push(`${joint}${side}: ${m[3]} → ${m[4]} N·m (${m[5]} N·m)`);
  }
  return out.join('; ');
}

function translateErrorListPart(part: string, prefixRe: RegExp, enPrefix: string): string | null {
  const m = prefixRe.exec(part);
  if (!m) return null;
  const labels = m[1].split(', ').map((s) => fromDict(WHATIF_ERROR_LABEL_EN, s));
  return `${enPrefix}: ${labels.join(', ')}`;
}

function translateSummaryPart(part: string): string {
  const weight = /^вес правки на кадре ([\d.]+)$/.exec(part);
  if (weight) return `edit weight on frame ${weight[1]}`;
  const angles = translateAngleList(part);
  if (angles !== null) return angles;
  const load = translateLoadPart(part);
  if (load !== null) return load;
  const joints = translateJointMomentsPart(part);
  if (joints !== null) return joints;
  const resolved = translateErrorListPart(part, /^снято ошибок: ([\s\S]+)$/, 'resolved errors');
  if (resolved !== null) return resolved;
  const introduced = translateErrorListPart(part, /^новые ошибки: ([\s\S]+)$/, 'new errors');
  if (introduced !== null) return introduced;
  const barWeight = /^вес грифа ([+−]?\d+) кг$/.exec(part);
  if (barWeight) return `bar weight ${barWeight[1]} kg`;
  const grip = /^хват ×([\d.]+)$/.exec(part);
  if (grip) return `grip ×${grip[1]}`;
  const bench = /^скамья (\d+)°$/.exec(part);
  if (bench) return `bench ${bench[1]}°`;
  const rom = /^амплитуда (\d+)%$/.exec(part);
  if (rom) return `amplitude ${rom[1]}%`;
  const chain =
    /^Замкнутая цепь \(Two-Bone IK\): руки (\d+), ноги (\d+), невязка ([\d.]+) см( \(упор в предел досягаемости\))?$/.exec(
      part,
    );
  if (chain) {
    return `Closed chain (Two-Bone IK): arms ${chain[1]}, legs ${chain[2]}, residual ${chain[3]} cm${
      chain[4] ? ' (reach limit hit)' : ''
    }`;
  }
  // Неизвестная часть → честный RU-fallback (не выдумываем перевод).
  return part;
}

function summaryEnText(ru: string): string {
  const exact = SUMMARY_EXACT_EN[ru];
  if (exact !== undefined) return exact;
  const noEdits =
    /^Правок нет: показаны фактические значения кадра\. Углы: локоть ([\s\S]+?)°, колено ([\s\S]+?)°, тазобедренный ([\s\S]+?)°\.$/.exec(
      ru,
    );
  if (noEdits) {
    return `No edits: actual frame values shown. Angles: elbow ${noEdits[1]}°, knee ${noEdits[2]}°, hip ${noEdits[3]}°.`;
  }
  const prefix = 'Факт → Правка: ';
  if (ru.startsWith(prefix) && ru.endsWith('.')) {
    const inner = ru.slice(prefix.length, -1);
    const parts = inner.split(' · ');
    return `Fact → Edit: ${parts.map(translateSummaryPart).join(' · ')}.`;
  }
  return ru;
}

function noteEnText(ru: string): string {
  let out = ru;
  for (const [ruBlock, enBlock] of NOTE_BLOCKS) {
    if (out.includes(ruBlock)) out = out.split(ruBlock).join(enBlock);
  }
  return out;
}

/** EN для `result.summaryRu` (RU-локаль → исходник байт-в-байт; неизвестное → RU-fallback). */
export function whatifSummaryEn(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return summaryEnText(ru);
}

/** EN для `result.noteRu` (WHATIF_NOTE_RU + приписки движка; неизвестное → RU-fallback). */
export function whatifNoteEn(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return noteEnText(ru);
}

/** EN для `result.parameters.noteRu`. */
export function whatifParamsNoteEn(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return fromDict(WHATIF_UI_EN, ru);
}

/** EN для `WhatIfMuscleRow.nameRu`. */
export function whatifMuscleNameEn(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return fromDict(WHATIF_MUSCLE_NAME_EN, ru);
}

/** EN для `WhatIfMuscleRow.groupRu`. */
export function whatifGroupEn(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return fromDict(WHATIF_GROUP_EN, ru);
}

/** EN для `WhatIfErrorItem.labelRu`. */
export function whatifErrorLabelEn(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return fromDict(WHATIF_ERROR_LABEL_EN, ru);
}

/** EN для `WhatIfErrorItem.thresholdRu`. */
export function whatifErrorThresholdEn(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  const exact = WHATIF_ERROR_THRESHOLD_EN[ru];
  if (exact !== undefined) return exact;
  const cm = /^≤ ([\d.]+) см$/.exec(ru);
  if (cm) return `≤ ${cm[1]} cm`;
  return ru;
}

/** EN для статических строк панели / пресетов (словарь панели → общий словарь → RU-fallback). */
export function whatifUiEn(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  const direct = WHATIF_UI_EN[ru];
  if (direct !== undefined) return direct;
  return biomechT(locale, ru);
}
