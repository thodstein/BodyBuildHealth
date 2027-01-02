/**
 * biomechanics-motion-en.ts — UI-side EN-словарь и хелперы Motion Studio
 * (`BiomechanicsMotionSim.tsx`, итерация 17).
 *
 * Покрывает статические строки сцены/легенды/«Методики»/«Заявленных пучков»/графика кривой,
 * которых нет в общем словаре `BiomechanicsI18n.ts` (общий словарь не меняется),
 * локализацию EN-полей спецификаций (`sourceTextEn`/`assumptionsEn`/`limitationsEn`),
 * данные `muscles[].note` 5 JSON-спек (`MOTION_MUSCLE_NOTE_EN`) и ошибку сборки симуляции.
 * Ключ — точная русская строка; EN — перевод; неизвестная строка/непереведённый элемент →
 * честный RU-fallback (EN не выдумывается). RU-ветка возвращает RU байт-в-байт.
 */
import type { Locale } from './BiomechanicsI18n';

export const MOTION_EN_DICT: Record<string, string> = {
  // ── Сцена: ракурсы, кикер, заметка ──
  '3D-АНАТОМИЯ · HD': '3D ANATOMY · HD',
  'ЖИВОЙ 3D-РИГ · 118 КОСТЕЙ': 'LIVE 3D RIG · 118 BONES',
  'Живой 3D-риг (118 костей)': 'Live 3D rig (118 bones)',
  'Живой 3D-риг (118 костей): LBS-ретаргет позы и живая Heatmap 102/107 пучков по фазе':
    'Live 3D rig (118 bones): LBS pose retargeting and real-time 102/107 bundle Heatmap by phase',
  'Живой 3D-риг (118 костей · LBS-скиннинг · 102/107 пучков): ретаргет позы FullBodyFrame и живая Heatmap палитры по фазе; анатомическая справка, не диагноз.':
    'Live 3D rig (118 bones · LBS skinning · 102/107 bundles): FullBodyFrame pose retargeting and live palette Heatmap by phase; anatomical reference, not a diagnosis.',
  'КИНЕМАТИКА 3D': 'KINEMATICS 3D',
  'ПОЛНОЕ ТЕЛО · MOTION STUDIO': 'FULL BODY · MOTION STUDIO',
  'Ракурс 3/4: камера спереди-справа (в 2D-фолбэке проекция u = 0.86·z + 0.5·x, v = y)':
    '3/4 view: camera front-right (in the 2D fallback the projection is u = 0.86·z + 0.5·x, v = y)',
  'Вид сбоку: камера слева (в 2D-фолбэке u = x, v = y)':
    'Side view: camera on the left (in the 2D fallback u = x, v = y)',
  'Вид спереди: камера перед моделью (в 2D-фолбэке u = z, v = y)':
    'Front view: camera in front of the model (in the 2D fallback u = z, v = y)',
  'Проекция модели, не медицинская диагностика · схематическая 2D-проекция; это не 3D-рендер; 3D-риг 35 костей/107 пучков — в Biomechanics3DView.':
    'Model projection, not a medical diagnosis · schematic 2D projection; this is not a 3D render; the 3D rig of 35 bones / 107 bundles is in Biomechanics3DView.',
  '3D-анатомия · HD (147 структур / 41 группа мышц): Heatmap по группам из кадров FullBodyFrame; анатомическая поза статична · анатомическая справка, не диагноз; модельная оценка, не медицинская диагностика.':
    '3D anatomy · HD (147 structures / 41 muscle groups): Heatmap by groups from FullBodyFrame frames; the anatomical pose is static · anatomical reference, not a diagnosis; model estimate, not a medical diagnosis.',
  'Кинематическая схема: риггированный anatomy_athlete.glb (35 костей / 107 пучков), поза из FullBodyFrame, линии тяги PULL; модельная оценка, не медицинская диагностика.':
    'Kinematic scheme: rigged anatomy_athlete.glb (35 bones / 107 bundles), pose from FullBodyFrame, PULL pull lines; model estimate, not a medical diagnosis.',
  'Проекция модели полного тела: сегменты-схема, связи кинематической цепи, линии тяги мышц (insertion → origin), центр масс':
    'Full-body model projection: schematic segments, kinetic-chain links, muscle pull lines (insertion → origin), center of mass',
  'Нет координат суставов для проекции в этом кадре.': 'No joint coordinates for the projection in this frame.',
  'Легенда сцены': 'Scene legend',
  'мышцы: flesh → Heatmap по группам (Тяга)': 'muscles: flesh → Heatmap by groups (Pull)',
  'выбранная мышца': 'selected muscle',
  'скелет · кожа (полупрозрачная)': 'skeleton · skin (translucent)',
  'ЦМ модели': 'model CoM',
  'заявленный сустав': 'declared joint',
  'остальные суставы': 'other joints',
  'тяга PULL · insertion → origin': 'PULL line · insertion → origin',

  // ── Заявленные пучки ──
  'Заявленные пучки': 'Declared bundles',
  'Заявленные мышечные пучки': 'Declared muscle bundles',
  'В кадре нет заявленных пучков.': 'No declared bundles in the frame.',
  'PULL · тянет origin ← insertion': 'PULL · pulls origin ← insertion',

  // ── Кривая угла ──
  'Кривая угла': 'Angle curve',
  'фаза, %': 'phase, %',
  'Нет данных кривой для выбранного сустава/DOF.': 'No curve data for the selected joint/DOF.',
  'текущий угол': 'current angle',
  мин: 'min',
  макс: 'max',
  фаза: 'phase',
  'Только реальные углы из кадров спецификации (0..100%); не Н·м, не мм, не проценты силы.':
    'Only real angles from the specification frames (0..100%); not N·m, not mm, not force percentages.',

  // ── Методика: границы модели ──
  'Модельная оценка 0..1: tensionNorm/activationNorm — безразмерная нормированная оценка, не Ньютоны, не физиологическая сила, не диагноз и не медицинская рекомендация.':
    'Model estimate 0..1: tensionNorm/activationNorm are a dimensionless normalized estimate, not Newtons, not physiological force, not a diagnosis and not a medical recommendation.',
  'Только тяга (PULL): мышца тянет вдоль линии прикрепления origin ← insertion (T ≥ 0); толкающих мышц нет; обратное движение — вращение суставов, антагонист, инерция или внешняя сила.':
    'Pull only (PULL): a muscle pulls along the attachment line origin ← insertion (T ≥ 0); there are no pushing muscles; the reverse motion comes from joint rotation, an antagonist, inertia or an external force.',
  'Основная сцена — 3D-анатомия · HD: 147 структур каталога, 41 группа мышц, скелет/кожа/органы/сосуды/нервы; анатомическая поза статична (не анимируется). Heatmap — по группам мышц из activationNorm/tensionNorm кадров FullBodyFrame: 107 пучков агрегируются в 41 группу (L/R-группы получают одну активацию; группы без отдельного меша не подсвечиваются).':
    'Main scene — 3D anatomy · HD: 147 catalog structures, 41 muscle groups, skeleton/skin/organs/vessels/nerves; the anatomical pose is static (not animated). Heatmap — by muscle groups from activationNorm/tensionNorm of FullBodyFrame frames: 107 bundles aggregate into 41 groups (L/R groups receive one activation; groups without a separate mesh are not highlighted).',
  'Режим «Кинематика» — упрощённая риггированная схема anatomy_athlete.glb (35 костей / 107 пучков), поза из FullBodyFrame, линии тяги PULL и ЦМ. При недоступности WebGL/GLB — честный 2D-фолбэк: схематическая проекция (ракурсы 3/4, сбоку, спереди: u = z·0.86 + x·0.5 / x / z, v = y), не 3D-рендер.':
    '“Kinematics” mode — a simplified rigged anatomy_athlete.glb scheme (35 bones / 107 bundles), pose from FullBodyFrame, PULL pull lines and CoM. When WebGL/GLB is unavailable — an honest 2D fallback: schematic projection (3/4, side, front views: u = z·0.86 + x·0.5 / x / z, v = y), not a 3D render.',

  // ── Методика: покрытие/движок/спецификация ──
  'Допущения спецификации': 'Specification assumptions',
  'Ограничения спецификации': 'Specification limitations',
  'Кинематическая цепь и контакты': 'Kinetic chain and contacts',
};

/**
 * EN-переводы данных `muscles[].note` из 5 JSON-спек Motion Studio
 * (`src/data/biomechanics/motion-sim/*.spec.json`): 115 уникальных RU-строк.
 * Ключ — точная RU-строка; значение — смысловой перевод без новых фактов.
 * Неизвестная строка → честный RU-fallback (см. `motionMuscleNoteEn`).
 */
export const MOTION_MUSCLE_NOTE_EN: Record<string, string> = {
  'внутрибрюшное давление и стабилизация корпуса': 'intra-abdominal pressure and trunk stabilization',
  'глубокая ротация и стабилизация тазобедренного сустава': 'deep hip rotation and hip joint stabilization',
  'глубокая ротация/стабилизация тазобедренного сустава': 'deep hip rotation/stabilization of the hip joint',
  'горизонтальная аддукция/внутренняя ротация плеча — тянет руку вперёд':
    'horizontal adduction/internal rotation of the shoulder — pulls the arm forward',
  'горизонтальная аддукция/сгибание плеча — жим вверх': 'horizontal adduction/shoulder flexion — pressing upward',
  'горизонтальная аддукция/сгибание плеча — основной жим': 'horizontal adduction/shoulder flexion — primary press',
  'двухсуставной разгибатель колена и сгибатель бедра (модельная роль)':
    'biarticular knee extensor and hip flexor (model role)',
  'двухсуставной разгибатель локтя и плеча': 'biarticular elbow and shoulder extensor',
  'двухсуставной разгибатель локтя/плеча': 'biarticular elbow/shoulder extensor',
  'депрессия/стабилизация лопатки': 'scapular depression/stabilization',
  'изометрический хват грифа': 'isometric grip on the bar',
  'изометрический хват/сгибание пальцев': 'isometric grip/finger flexion',
  'изометрическое удержание локтя/плеча': 'isometric holding of the elbow/shoulder',
  'изометрическое удержание прямого локтя': 'isometric holding of the straight elbow',
  'изометрическое удержание согнутого локтя/плеча при хвате':
    'isometric holding of the bent elbow/shoulder during the grip',
  'контроль лопатки (депрессия/стабилизация)': 'scapular control (depression/stabilization)',
  'контроль положения голеностопа/стопы': 'control of ankle/foot position',
  'контроль положения лопатки под грифом': 'control of scapular position under the bar',
  'контроль положения стопы на полу': 'control of foot position on the floor',
  'контроль разгибания локтя (эксцентрика/стабилизация)': 'control of elbow extension (eccentric/stabilization)',
  'контроль сгибания колена и наклона таза': 'control of knee flexion and pelvic tilt',
  'контроль сгибания колена и наклона таза (эксцентрическая/стабилизирующая роль)':
    'control of knee flexion and pelvic tilt (eccentric/stabilizing role)',
  'контроль сгибания локтя': 'control of elbow flexion',
  'контроль сгибания локтя/плеча (эксцентрика/стабилизация)':
    'control of elbow/shoulder flexion (eccentric/stabilization)',
  'контроль/стабилизация шеи и взгляда': 'neck and gaze control/stabilization',
  'наружная ротация/стабилизация плеча': 'external rotation/shoulder stabilization',
  'нижняя порция большой грудной, синергист жима': 'lower portion of the pectoralis major, press synergist',
  'поддержка свода и инверсия стопы': 'arch support and foot inversion',
  'поддержка свода и стабилизация стопы': 'arch support and foot stabilization',
  'подошвенное сгибание голеностопа': 'ankle plantarflexion',
  'подошвенное сгибание голеностопа, контроль сгибания колена': 'ankle plantarflexion, control of knee flexion',
  'подошвенное сгибание и сгибание колена': 'plantarflexion and knee flexion',
  'подошвенное сгибание, толчок задней ноги': 'plantarflexion, push of the rear leg',
  'пронация предплечья для ориентации кулака': 'forearm pronation for fist orientation',
  'протракция/стабилизация лопатки при выжимании': 'scapular protraction/stabilization during the press',
  'разгибает локоть, сокращаясь; тянет предплечье к плечу':
    'extends the elbow as it contracts; pulls the forearm toward the shoulder',
  'разгибает/стабилизирует бедро, тянет таз вперёд': 'extends/stabilizes the hip, pulls the pelvis forward',
  'разгибание бедра в локауте': 'hip extension at lockout',
  'разгибание бедра, контроль сгибания колена': 'hip extension, control of knee flexion',
  'разгибание бедра, подъём из нижней точки': 'hip extension, rising from the bottom position',
  'разгибание и стабилизация ТБС опорной ноги (модельная роль)':
    'hip extension and stabilization of the supporting leg (model role)',
  'разгибание колена': 'knee extension',
  'разгибание колена и контроль сгибания бедра (модельная роль)':
    'knee extension and control of hip flexion (model role)',
  'разгибание колена на отрыве/проводке': 'knee extension at the break off the floor / through the pull',
  'разгибание колена, стабилизация надколенника': 'knee extension, patella stabilization',
  'разгибание колена, стабилизация надколенника (модельная роль)': 'knee extension, patella stabilization (model role)',
  'разгибание локтя': 'elbow extension',
  'разгибание/стабилизация поясницы': 'lumbar extension/stabilization',
  'разгибание/стабилизация поясницы под нагрузкой': 'lumbar extension/stabilization under load',
  'ретракция лопатки': 'scapular retraction',
  'ретракция лопатки на скамье': 'scapular retraction on the bench',
  'ретракция лопатки, контроль протракции': 'scapular retraction, protraction control',
  'ретракция/стабилизация лопатки': 'scapular retraction/stabilization',
  'ретракция/стабилизация лопатки на тяге': 'scapular retraction/stabilization during the pull',
  'ротаторная манжета, внутренняя ротация и стабилизация': 'rotator cuff, internal rotation and stabilization',
  'ротаторная манжета, наружная ротация/стабилизация': 'rotator cuff, external rotation/stabilization',
  'ротаторная манжета, стабилизация плеча': 'rotator cuff, shoulder stabilization',
  'ротация/сгибание корпуса, тяга в сторону поворота': 'trunk rotation/flexion, pulling toward the turn',
  'сгибание бедра и контроль наклона таза (антагонист разгибания)':
    'hip flexion and pelvic tilt control (antagonist of hip extension)',
  'сгибание бедра и контроль положения таза': 'hip flexion and pelvic position control',
  'сгибание плеча вперёд/вверх': 'shoulder flexion forward/upward',
  'сгибание/аддукция плеча (модельная роль)': 'shoulder flexion/adduction (model role)',
  'сгибание/передний вынос плеча': 'shoulder flexion/forward raise',
  'сегментарная стабилизация поясницы': 'segmental lumbar stabilization',
  'синергист разгибания бедра (модельная роль)': 'synergist of hip extension (model role)',
  'синергист разгибания бедра и стабилизации таза': 'synergist of hip extension and pelvis stabilization',
  'синергист ротации корпуса и таза': 'synergist of trunk and pelvis rotation',
  'синергист удержания локтя (модельная роль)': 'synergist of elbow holding (model role)',
  'стабилизация бедра и таза': 'hip and pelvis stabilization',
  'стабилизация голеностопа': 'ankle stabilization',
  'стабилизация голеностопа (модельная роль)': 'ankle stabilization (model role)',
  'стабилизация голеностопа и колена': 'ankle and knee stabilization',
  'стабилизация голеностопа и контроль глубины (модельная роль)': 'ankle stabilization and depth control (model role)',
  'стабилизация голеностопа, упор стопы': 'ankle stabilization, foot support',
  'стабилизация грудного/поясничного отдела (модельная привязка к L4–L5)':
    'thoracic/lumbar spine stabilization (model attachment to L4–L5)',
  'стабилизация запястья при контакте': 'wrist stabilization at contact',
  'стабилизация запястья при хвате': 'wrist stabilization during the grip',
  'стабилизация и тяга плеча вниз/назад в фазе возврата':
    'stabilization and pull of the shoulder down/back in the return phase',
  'стабилизация колена опорной ноги (модельная роль)': 'stabilization of the knee of the supporting leg (model role)',
  'стабилизация корпуса': 'trunk stabilization',
  'стабилизация корпуса (модельная привязка к L4–L5)': 'trunk stabilization (model attachment to L4–L5)',
  'стабилизация корпуса (модельная роль)': 'trunk stabilization (model role)',
  'стабилизация корпуса на скамье (модельная привязка к L4–L5)':
    'trunk stabilization on the bench (model attachment to L4–L5)',
  'стабилизация корпуса под нагрузкой': 'trunk stabilization under load',
  'стабилизация локтя и плеча при хвате': 'elbow and shoulder stabilization during the grip',
  'стабилизация лопатки и шеи': 'scapula and neck stabilization',
  'стабилизация лопатки и шеи под грифом': 'scapula and neck stabilization under the bar',
  'стабилизация лопатки на скамье': 'scapular stabilization on the bench',
  'стабилизация лопатки/плеча на скамье': 'scapula/shoulder stabilization on the bench',
  'стабилизация лопаток под грифом': 'scapular stabilization under the bar',
  'стабилизация плеча (модельная роль)': 'shoulder stabilization (model role)',
  'стабилизация плеча и грифа (модельная роль)': 'shoulder and bar stabilization (model role)',
  'стабилизация плечевого пояса': 'shoulder girdle stabilization',
  'стабилизация плечевого сустава': 'glenohumeral joint stabilization',
  'стабилизация плечевого сустава при удержании грифа': 'glenohumeral joint stabilization while holding the bar',
  'стабилизация поясницы и таза (модельная роль)': 'lumbar spine and pelvis stabilization (model role)',
  'стабилизация поясницы на скамье': 'lumbar stabilization on the bench',
  'стабилизация стопы (эверсия, модельная роль)': 'foot stabilization (eversion, model role)',
  'стабилизация стопы и эверсия': 'foot stabilization and eversion',
  'стабилизация таза во фронтальной плоскости (модельная роль)':
    'pelvis stabilization in the frontal plane (model role)',
  'стабилизация таза и колена (модельная роль)': 'pelvis and knee stabilization (model role)',
  'стабилизация таза, опора ног (модельная роль)': 'pelvis stabilization, leg support (model role)',
  'стабилизация таза/бедра (модельная роль)': 'pelvis/hip stabilization (model role)',
  'стабилизация таза/колена и сгибание бедра': 'pelvis/knee stabilization and hip flexion',
  'стабилизация тазобедренного сустава': 'hip joint stabilization',
  'стабилизация шейного отдела': 'cervical spine stabilization',
  'стабилизация/ретракция лопатки': 'scapular stabilization/retraction',
  'стабилизирует таз и бедро': 'stabilizes the pelvis and hip',
  'тыльное сгибание и контроль положения голеностопа': 'dorsiflexion and ankle position control',
  'тыльное сгибание, баланс голеностопа': 'dorsiflexion, ankle balance',
  'тяга лопатки вперёд (протракция)': 'pulling the scapula forward (protraction)',
  'удержание грифа на верхних трапециях': 'holding the bar on the upper trapezius',
  'удержание нейтральной поясницы под нагрузкой': 'maintaining a neutral lumbar spine under load',
  'удержание штанги близко к телу, стабилизация плеча': 'keeping the barbell close to the body, shoulder stabilization',
  'удержание/стабилизация плеча и грифа над грудью': 'holding/stabilizing the shoulder and bar over the chest',
  'антагонист отведения, контроль спуска': 'abduction antagonist, lowering control',
  'антагонист сгибания, контроль опускания': 'flexion antagonist, lowering control',
  'анти-переразгибание корпуса': 'trunk anti-hyperextension',
  'ведение грифа близко к телу': 'keeping the bar close to the body',
  'ведение грифа близко к телу в тяге': 'keeping the bar close to the body during the pull',
  'ведущее отведение плеча во фронтальной плоскости': 'primary shoulder abduction in the frontal plane',
  'ведущий вклад в разгибание и стабилизацию бедра в широкой стойке':
    'primary contribution to hip extension and stabilization in the wide stance',
  'верхняя порция грудных на старте жима': 'upper portion of the pectorals at the start of the press',
  'взрывное разгибание таза': 'explosive hip extension',
  'взрывное разгибание таза в подрыве': 'explosive hip extension in the second pull',
  'вращение лопатки вверх при жиме над головой': 'upward scapular rotation during the overhead press',
  'вращение лопатки вверх при подъёме': 'upward scapular rotation during elevation',
  'вращение лопатки вверх в фиксации': 'upward scapular rotation at lockout',
  'вращение лопатки вверх в локауте': 'upward scapular rotation at lockout',
  'депрессия и ретракция лопатки': 'scapular depression and retraction',
  'депрессия/стабилизация лопатки в упоре': 'scapular depression/stabilization in support',
  'жёсткая стабилизация таза стоя': 'rigid pelvic stabilization in standing',
  'жёсткость корпуса в полуприседе и приёме': 'trunk stiffness in the quarter squat and catch',
  'замок пальцев при хвате': 'hook grip finger lock',
  'изометрическая опора коленей': 'isometric knee support',
  'изометрический хват брусьев': 'isometric dip bar grip',
  'изометрический хват гантелей': 'isometric dumbbell grip',
  'изометрический хват гантели': 'isometric dumbbell grip',
  'изометрический хват перекладины': 'isometric pull-up bar grip',
  'изометрическое удержание наклона корпуса': 'isometric hold of the torso lean',
  'изометрическое удержание слегка согнутого локтя': 'isometric hold of the slightly bent elbow',
  'инициация отведения и центрирование головки плеча': 'initiation of abduction and humeral head centering',
  'контроль лопатки в приёме штанги': 'scapular control during the barbell catch',
  'контроль положения лопатки': 'scapular position control',
  'двухсуставной разгибатель колена': 'biarticular knee extensor',
  'подошвенное сгибание': 'plantarflexion',
  'горизонтальная аддукция/сгибание плеча': 'horizontal adduction/shoulder flexion',
  'контроль опускания и стабилизация плеча': 'lowering control and shoulder stabilization',
  'контроль переднего наклона лопатки': 'control of anterior scapular tilt',
  'контроль положения локтя/плеча': 'elbow/shoulder position control',
  'контроль положения таза без раскачки': 'pelvic position control without swinging',
  'контроль таза': 'pelvic control',
  'контроль траектории отведения': 'abduction path control',
  'мгновенное выпрямление локтя в толчке': 'rapid elbow lockout in the jerk',
  'мгновенный локаут и фиксация локтя': 'rapid lockout and elbow fixation',
  'мощная тяга от пола': 'powerful pull off the floor',
  'мощная тяга от пола и контроль подседа': 'powerful pull off the floor and receiving depth control',
  'мощный сгибатель локтя при прямом хвате': 'strong elbow flexor with pronated grip',
  'нижняя порция грудных — мощный вклад в отжимания на брусьях':
    'lower portion of the pectorals — major contributor to parallel bar dips',
  'основной акцент: сгибание и приведение плеча на наклоне':
    'primary emphasis: shoulder flexion and adduction on the incline',
  'основной сгибатель локтя': 'primary elbow flexor',
  'основной супинатор и сгибатель локтя': 'primary forearm supinator and elbow flexor',
  'отведение и стабилизация плеча при жиме': 'shoulder abduction and stabilization during the press',
  'первая тяга, подрыв и вставание': 'first pull, second pull and recovery stand-up',
  'подошвенное сгибание в подрыве': 'plantarflexion during the second pull',
  'подошвенное сгибание в подрыве и толчке': 'plantarflexion during the second pull and jerk',
  'подошвенное сгибание в тройном разгибании': 'plantarflexion during triple extension',
  'поддержка грифа пальцами': 'supporting the bar with the fingers',
  'подрыв, вставание из подседа, полуприсед толчка': 'second pull, recovery from catch, jerk dip',
  'помощь в разгибании плеча': 'assists shoulder extension',
  'помощь в ротации лопатки вверх': 'assists upward scapular rotation',
  'приведение и разгибание плеча — основная тяга корпуса': 'shoulder adduction and extension — primary body pull',
  'приведение плеча и подъём корпуса': 'shoulder adduction and raising the body',
  'протракция/поддержка лопатки под грифом': 'scapular protraction/support under the bar',
  'разгибание бедра в тяге': 'hip extension during the pull',
  'разгибание и приведение плеча — основная тяга': 'shoulder extension and adduction — primary pull',
  'разгибание колена и стабильность в подседе': 'knee extension and stability in the catch',
  'разгибание колена и стабильность в разножке': 'knee extension and stability in the split stance',
  'разгибание плеча': 'shoulder extension',
  'разгибание плеча в фазе тяги': 'shoulder extension in the pulling phase',
  'разгибание таза и вставание из подседа': 'hip extension and standing up from the catch',
  'растяжение на задней ноге и контроль таза': 'rear-leg stretch and pelvic control',
  'ретракция лопатки в пиковой точке': 'scapular retraction at peak contraction',
  'сгибание локтя': 'elbow flexion',
  'сгибание локтя при подтягивании': 'elbow flexion during the pull-up',
  'сгибание локтя при пронированном хвате': 'elbow flexion with pronated grip',
  'сгибание локтя при тяге': 'elbow flexion during the pull',
  'сгибание локтя при тяге грифа': 'elbow flexion while pulling the bar',
  'сгибание локтя при хвате сверху': 'elbow flexion with overhand grip',
  'сгибание/приведение плеча из нижней точки': 'shoulder flexion/adduction out of the bottom',
  'синергист сгибания локтя': 'elbow flexion synergist',
  'синергист широчайшей в приведении плеча': 'latissimus synergist in shoulder adduction',
  'стабилизация и контроль спуска': 'stabilization and lowering control',
  'стабилизация и контроль темпа': 'stabilization and tempo control',
  'стабилизация и подъём в плоскости лопатки': 'stabilization and elevation in the scapular plane',
  'стабилизация корпуса без раскачки': 'trunk stabilization without swinging',
  'стабилизация лопатки в упоре': 'scapular stabilization in support',
  'стабилизация лопаток над головой': 'scapular stabilization overhead',
  'стабилизация плечевой кости у корпуса': 'stabilization of the humerus close to the torso',
  'стабилизация поясницы без раскачки': 'lumbar stabilization without swinging',
  'стабилизация поясницы в висе': 'lumbar stabilization while hanging',
  'стабилизация поясницы в упоре': 'lumbar stabilization in support',
  'стабилизация таза в асимметричной разножке': 'pelvic stabilization in the asymmetric split stance',
  'стабилизация таза в наклоне': 'pelvic stabilization while bent over',
  'стабилизация таза в приёме и разножке': 'pelvic stabilization in the catch and split stance',
  'стабилизация таза стоя': 'pelvic stabilization in standing',
  'тяга и удержание широкого хвата': 'pull and wide-grip hold',
  'тяга плеча вниз и назад': 'pulling the shoulder down and back',
  'удержание вертикального грудного отдела': 'maintaining an upright thoracic spine',
  'удержание гантелей на вытянутых руках': 'holding dumbbells at straight arms',
  'удержание грифа над головой': 'holding the barbell overhead',
  'удержание корпуса без маятника': 'holding the body without pendulum swing',
  'удержание локтей высоко в передней стойке': 'keeping elbows high in the front rack',
  'удержание локтей и выталкивание вверх': 'keeping elbows up and driving upward',
  'удержание пронированного предплечья': 'maintaining a pronated forearm',
  'удержание супинированного предплечья': 'maintaining a supinated forearm',
  'удержание таза от завала в одноопорном приседе': 'preventing pelvic drop in the single-leg squat',
  'фиксация грифа над головой': 'barbell lockout overhead',
  'чистый сгибатель локтя': 'pure elbow flexor',
  'шраг в подрыве и толчке': 'shrug in the second pull and jerk',
  'шраг в подрыве и удержание над головой': 'shrug in the second pull and overhead hold',
  'шраг в подрыве и фиксация над головой': 'shrug in the second pull and overhead lockout',
  'антагонист сведения, контроль растяжения': 'adduction antagonist, stretch control',
  'анти-разгибание корпуса под тягой': 'trunk anti-extension under cable pull',
  'анти-разгибание при жиме вниз': 'anti-extension during the pushdown',
  'боковое давление (side pressure) в фазе дожима': 'side pressure during the finishing press phase',
  'боковое давление (side pressure) при приведённом плече': 'side pressure with adducted shoulder',
  'ведущая внутренняя ротация плеча (side pressure)': 'primary internal shoulder rotation (side pressure)',
  'ведущая горизонтальная аддукция плеча': 'primary horizontal shoulder adduction',
  'верхняя порция грудных при сведении': 'upper pectorals during the fly adduction',
  'внутренняя ротация плеча на дожиме': 'internal shoulder rotation during the finishing press',
  'глубокая пронация предплечья': 'deep forearm pronation',
  'глубокий захват пальцами': 'deep finger containment grip',
  'жёсткая передача усилия от ног к руке': 'rigid force transfer from legs to arm',
  'жёсткое сгибание локтя': 'rigid elbow flexion',
  'изометрический хват рукоятей': 'isometric handle grip',
  'изометрический хват рукояти': 'isometric handle grip',
  'изометрическое удержание дуги локтя': 'isometric hold of the elbow arc',
  'изометрическое удержание рукоятей': 'isometric hold of the handles',
  'ключевая закрутка запястья (cupping)': 'key wrist flexion (cupping)',
  'ключевая пронация предплечья в верховой борьбе': 'key forearm pronation in toproll',
  'контроль возврата вверх (антагонист)': 'upward return control (antagonist)',
  'контроль пальцев соперника на верхушке': 'controlling opponent fingers at the top',
  'контроль положения лопатки в растяжении': 'scapular position control in the stretched position',
  'лучевое отклонение (rising) и защита кисти': 'radial deviation (rising) and wrist protection',
  'максимальное сокращение ягодичных в верхней точке': 'peak gluteal contraction at lockout',
  'мощная супинация и удержание угла в крюке': 'powerful supination and holding the hook angle',
  'мощный натяг на себя (back pressure) корпусом': 'powerful body back pressure pull',
  'нижняя порция грудных при сведении вниз': 'lower pectorals during downward cable adduction',
  'опора лопаток на край скамьи': 'scapular support on the bench edge',
  'основное разгибание локтя': 'primary elbow extension',
  'передача усилия корпуса за столом': 'trunk force transfer at the table',
  'перенос веса тела назад': 'shifting body weight backward',
  'подъём костяшки (rising) и мощный back pressure': 'knuckle rising and powerful back pressure',
  'протракция лопатки в пиковой точке сведения': 'scapular protraction at peak fly adduction',
  'разгибание бедра в пиковой горизонтали': 'hip extension at peak horizontal lockout',
  'разгибание локтя в финальной амплитуде': 'elbow extension in the final range of motion',
  'растяжение сгибателей бедра в локауте': 'hip flexor stretch at lockout',
  'ретракция лопатки при натяге': 'scapular retraction during back pressure',
  'сгибание и приведение плеча': 'shoulder flexion and adduction',
  'сгибание локтя и удержание угла': 'elbow flexion and holding the angle',
  'силовое сгибание кисти в крюк': 'forceful wrist flexion into the hook',
  'синергист разгибания таза': 'hip extension synergist',
  'синхронный поворот корпуса за кистью': 'synchronous trunk rotation behind the wrist',
  'скручивание корпуса в сторону дожима': 'trunk rotation toward the finishing pin',
  'стабилизация корпуса против тяги тросов': 'trunk stabilization against cable pull',
  'стабилизация плеча за кистью': 'shoulder stabilization behind the wrist',
  'стабилизация поясницы без переразгибания': 'lumbar stabilization without hyperextension',
  'стабилизация поясницы стоя': 'standing lumbar stabilization',
  'стабилизация таза': 'pelvic stabilization',
  'стабилизация таза в стойке': 'pelvic stabilization in stance',
  'стабилизация таза и отведение коленей': 'pelvic stabilization and knee abduction',
  'стабилизация таза и противовес': 'pelvic stabilization and counterbalance',
  'стабилизация угла колена при вертикальной голени': 'knee angle stabilization with vertical shin',
  'супинация предплечья на входе в крюк': 'forearm supination entering the hook',
  'тяга плеча назад при отрыве кисти соперника': 'pulling the shoulder back while opening opponent wrist',
  'удержание взгляда на кисти': 'keeping gaze locked on the wrist',
  'удержание грифа на тазовой складке': 'holding the barbell on the hip crease',
  'удержание нейтрального запястья': 'maintaining a neutral wrist',
  'удержание острого угла локтя в крюке': 'holding a tight elbow angle in the hook',
  'удержание острого угла локтя и натяг на себя': 'holding a tight elbow angle with back pressure',
  'удержание плеча прижатым к корпусу': 'keeping the upper arm pinned to the torso',
  'удержание плеча у корпуса и натяг на себя': 'keeping shoulder close to torso with back pressure',
  'удержание подбородка без запрокидывания головы': 'chin tuck without cervical hyperextension',
  'удержание рёбер и задний наклон таза': 'ribcage tuck and posterior pelvic tilt',
  'упор ногами в пол': 'foot drive into the floor',
  'фиксация грифа руками': 'securing the barbell with the hands',
  'фиксация лопатки в боковом давлении': 'scapular fixation during side pressure',
  'фиксация лопаток на спинке': 'scapular fixation against the backrest',
  'фиксация плечевого пояса при натяге': 'shoulder girdle fixation during back pressure',
  'фиксация таза через тягу за боковые рукояти': 'pelvic fixation by pulling on the side handles',
  'вертикальный подъём плечевого пояса': 'vertical shoulder girdle elevation',
  'стабилизация лопатки': 'scapular stabilization',
  'контроль лопатки': 'scapular control',
  'контроль опускания': 'lowering control',
  'стабилизация шеи': 'neck stabilization',
  'внутрибрюшное давление': 'intra-abdominal pressure bracing',
  'контроль поясницы': 'lumbar spine control',
  'изометрический хват': 'isometric grip hold',
  'горизонтальное отведение плеча': 'horizontal shoulder abduction',
  'депрессия лопатки': 'scapular depression',
  'сведение лопаток': 'scapular retraction',
  'удержание локтей высоко': 'keeping elbows elevated',
  'контроль возврата': 'return control',
  квадрицепс: 'quadriceps',
  'разгибание ТБС': 'hip extension',
  'помощь из глубокой нижней точки': 'assistance out of the deep bottom position',
  'вертикальный корпус': 'upright torso',
  'основной разгибатель колена': 'primary knee extensor',
  'медиальная головка квадрицепса': 'medial quadriceps head',
  'глубокий разгибатель колена': 'deep knee extensor',
  'динамическая стабилизация': 'dynamic stabilization',
  'стабильность голеностопа': 'ankle stability',
  'главный сгибатель при нейтральном хвате': 'primary neutral-grip elbow flexor',
  'акцент на предплечье': 'forearm emphasis',
  'помощь в сгибании': 'elbow flexion assistance',
  'стабилизация сгибания': 'flexion stabilization',
  'главный разгибатель ТБС': 'primary hip extensor',
  'разгибание таза': 'pelvic/hip extension',
  'контроль растяжения и подъёма': 'stretch and lift control',
  'стабилизация бедра': 'thigh stabilization',
  'основная тяга плеча вниз': 'primary downward humeral pull',
  'разгибание и приведение плеча': 'shoulder extension and adduction',
  'сведение лопатки': 'scapular retraction',
  'терминальное разгибание колена': 'terminal knee extension',
  'контроль скорости разгибания': 'extension speed control',
  'антагонист коленного сустава': 'knee joint antagonist',
  'тыльное сгибание стопы': 'ankle dorsiflexion',
  'главный тяговый пучок': 'primary pulling bundle',
  'тяга плеча назад': 'pulling the humerus backward',
  'ретракция лопаток': 'scapular retraction',
  'главный сгибатель колена': 'primary knee flexor',
  'изолированное сгибание колена': 'isolated knee flexion',
  'медиальная группа ЗПБ': 'medial hamstring group',
  'двусуставный синергист': 'biarticular synergist',
  'антагонист сгибания': 'flexion antagonist',
  'растяжение и разгибание': 'stretch and extension',
  'глубокая стабилизация разгибания': 'deep extension stabilization',
  'антагонист локтя': 'elbow antagonist',
  'главная головка икроножной': 'primary gastrocnemius head',
  'латеральная головка': 'lateral head',
  'глубокое подошвенное сгибание': 'deep plantarflexion',
  'антагонист тыльного сгибания': 'dorsiflexion antagonist',
};

/** Суффикс, который `full-body.ts` дописывает proposed-пучкам к `muscles[].note`. */
const PROPOSED_NOTE_SUFFIX_RU =
  ' · нормированная модельная оценка (proposed-пучок вне MUSCLE_CATALOG; не физиологическая сила)';
const PROPOSED_NOTE_SUFFIX_EN =
  ' · normalized model estimate (proposed bundle outside MUSCLE_CATALOG; not a physiological force)';
const PROPOSED_NOTE_BASE_RU =
  'нормированная модельная оценка (proposed-пучок вне MUSCLE_CATALOG; не физиологическая сила)';
const PROPOSED_NOTE_BASE_EN =
  'normalized model estimate (proposed bundle outside MUSCLE_CATALOG; not a physiological force)';

/**
 * EN-перевод `muscles[].note` из спецификации Motion Studio.
 * RU → исходная строка байт-в-байт; EN → перевод по словарю (только own-key), для proposed-суффикса
 * (`full-body.ts`) — перевод базы + EN-суффикс; неизвестная строка/прототип-ключ → честный RU-fallback.
 */
export function motionMuscleNoteEn(locale: Locale, note: string): string {
  if (locale !== 'en') return note;
  if (typeof note !== 'string' || note.length === 0) return note;
  if (note === PROPOSED_NOTE_BASE_RU) return PROPOSED_NOTE_BASE_EN;
  if (note.endsWith(PROPOSED_NOTE_SUFFIX_RU)) {
    const base = note.slice(0, note.length - PROPOSED_NOTE_SUFFIX_RU.length);
    return Object.prototype.hasOwnProperty.call(MOTION_MUSCLE_NOTE_EN, base)
      ? `${MOTION_MUSCLE_NOTE_EN[base]}${PROPOSED_NOTE_SUFFIX_EN}`
      : note;
  }
  return Object.prototype.hasOwnProperty.call(MOTION_MUSCLE_NOTE_EN, note) ? MOTION_MUSCLE_NOTE_EN[note] : note;
}

/**
 * EN из словаря Motion Studio (fallback — исходный RU); RU — как есть.
 * Только собственные ключи словаря: `constructor`/`__proto__`/`toString` → RU-fallback, не функция.
 */
export function motionEn(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return Object.prototype.hasOwnProperty.call(MOTION_EN_DICT, ru) ? MOTION_EN_DICT[ru] : ru;
}

/** EN-текст поля спецификации с честным RU-fallback при отсутствии/пустом переводе. */
export function motionText(locale: Locale, ru: string, en?: string | null): string {
  if (locale !== 'en') return ru;
  return typeof en === 'string' && en.trim().length > 0 ? en : ru;
}

/** EN-список (assumptions/limitations) по элементу; отсутствует/короче/пустой → RU-fallback элемента. */
export function motionListEn(locale: Locale, ru: readonly string[], en?: readonly string[] | null): string[] {
  if (locale !== 'en') return [...ru];
  return ru.map((item, i) => {
    const tr = Array.isArray(en) ? en[i] : undefined;
    return typeof tr === 'string' && tr.trim().length > 0 ? tr : item;
  });
}

const CYRILLIC_RE = /[А-Яа-яЁё]/;

/**
 * EN-текст `simulation.error` Motion Studio. RU → исходная строка байт-в-байт;
 * EN → сообщение без кириллицы как есть; русская ошибка (в т.ч. `FullBodyMotionSpec невалидна`)
 * → короткое честное `invalid movement specification` без выдуманных подробностей.
 */
export function motionSimulationErrorEn(locale: Locale, message: string): string {
  if (locale !== 'en') return message;
  if (CYRILLIC_RE.test(message) || message.includes('FullBodyMotionSpec невалидна')) {
    return 'invalid movement specification';
  }
  return message;
}
