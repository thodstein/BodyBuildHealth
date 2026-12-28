/**
 * biomechanics-motion-en.ts — UI-side EN-словарь и хелперы Motion Studio
 * (`BiomechanicsMotionSim.tsx`, итерация 17).
 *
 * Покрывает статические строки сцены/легенды/«Методики»/«Заявленных пучков»/графика кривой,
 * которых нет в общем словаре `BiomechanicsI18n.ts` (общий словарь не меняется), и
 * локализацию EN-полей спецификаций (`sourceTextEn`/`assumptionsEn`/`limitationsEn`).
 * Ключ — точная русская строка; EN — перевод; неизвестная строка/непереведённый элемент →
 * честный RU-fallback (EN не выдумывается). RU-ветка возвращает RU байт-в-байт.
 */
import type { Locale } from './BiomechanicsI18n';

export const MOTION_EN_DICT: Record<string, string> = {
  // ── Сцена: ракурсы, кикер, заметка ──
  '3D-АНАТОМИЯ · HD': '3D ANATOMY · HD',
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
