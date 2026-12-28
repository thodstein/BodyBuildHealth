/**
 * biomechanics-clip-en.ts — UI-side EN-словарь статических строк движка `clip-edit.ts`.
 *
 * Движок не меняется: ключ — точная русская строка, которую отдают `CLIP_TEMPLATES`
 * (`titleRu`/`descriptionRu`), `editableJoints[].labelRu`, `hud[].labelRu`,
 * `CLIP_PRESETS[].labelRu`, `stepUpGeometryForHeight().noteRu`, `summarizeClip().modelNoteRu`
 * и `labelRu` фаз motion-спецификаций (`step-up`, `straight-punch`).
 * Неизвестная строка → честный RU-fallback; для locale !== 'en' возвращается исходная
 * строка байт-в-байт. Динамические предупреждения `resolveClip().warnings` переводятся
 * `clipEnWarning` (шаблоны `clip-edit.ts`; payload ошибок валидации движка остаётся RU);
 * значения HUD — `clipEnHudValue` (единицы/направления).
 */
import type { Locale } from './BiomechanicsI18n';

export const CLIP_EN_DICT: Record<string, string> = {
  // ── Шаблоны (CLIP_TEMPLATES) ──
  'Зашагивание на тумбу': 'Step-up onto box',
  'Правая нога ставится на тумбу, подъём разгибанием опорной ноги с наклоном корпуса, верхняя точка и сход. Меняйте высоту тумбы, углы (локоть, туловище, ТБС, колено, голеностоп), темп/паузу и траекторию таза.':
    'The right foot steps onto the box, the body rises by extending the support leg with a trunk lean, then reaches the top and steps down. Adjust box height, joint angles (elbow, torso, hip, knee, ankle), tempo/hold and pelvis trajectory.',
  'Прямой удар правой': 'Straight right punch',
  'Прямой удар правой рукой из стойки: кинематическая цепь «стопа → таз → корпус → плечо → локоть → кисть». Без инвентаря; редактируются углы, темп/пауза и перенос таза.':
    'Straight right-hand punch from the stance: the kinematic chain "foot → pelvis → trunk → shoulder → elbow → hand". No equipment; angles, tempo/hold and pelvis shift are editable.',

  // ── Редактируемые суставы (editableJoints[].labelRu) ──
  Локоть: 'Elbow',
  Плечо: 'Shoulder',
  'Туловище · наклон': 'Torso · lean',
  'ТБС · бедро': 'Hip · thigh',
  Колено: 'Knee',
  Голеностоп: 'Ankle',
  'Плечо · сгибание': 'Shoulder · flexion',
  'Плечо · приведение': 'Shoulder · adduction',
  'Туловище · ротация': 'Torso · rotation',

  // ── HUD (hud[].labelRu + clipHudValues) ──
  Туловище: 'Torso',
  'ТБС (вед. нога)': 'Hip (lead leg)',
  'Колено (вед. нога)': 'Knee (lead leg)',
  'Голеностоп (вед. нога)': 'Ankle (lead leg)',
  'Локоть (удар)': 'Elbow (strike)',
  'Плечо (удар)': 'Shoulder (strike)',
  ТБС: 'Hip',
  Тумба: 'Box',
  Таз: 'Pelvis',

  // ── Пресеты (CLIP_PRESETS[].labelRu) ──
  Стандарт: 'Standard',
  'Высокая тумба 60 см': 'High box 60 cm',
  'Глубже амплитуда': 'Deeper amplitude',
  'Медленно · пауза': 'Slow · pause',
  'Амплитуда +': 'Amplitude +',

  // ── Фазы (labelRu из motion-спецификаций step-up / straight-punch) ──
  'Стойка перед тумбой': 'Stand before box',
  'Перенос правой стопы': 'Lift the right foot',
  'Постановка стопы на тумбу': 'Plant foot on box',
  'Подъём · разгибание опорной ноги': 'Drive · extend support leg',
  'Верхняя точка · стойка на тумбе': 'Top · stand on box',
  'Сход с тумбы': 'Step down from box',
  'Возврат в исходную стойку': 'Return to start stance',
  'Стойка/защита': 'Stance/guard',
  'Загрузка задней ноги и таза': 'Load rear leg and pelvis',
  'Разворот таза и корпуса': 'Rotate pelvis and trunk',
  'Лопатка/плечо/локоть вперёд': 'Scapula/shoulder/elbow forward',
  'Разгибание локтя и контакт': 'Elbow extension and contact',
  'Возврат в стойку': 'Return to stance',

  // ── Модельные примечания (noteRu / modelNoteRu) ──
  'Модельная геометрия 2-звенного рычага (бедро/голень из антропометрии): ориентир сгибания для подъёма стопы на высоту тумбы; не норматив техники и не клиническая норма ROM.':
    'Model geometry of a 2-link lever (thigh/shank from anthropometry): flexion reference for lifting the foot to box height; not a technique standard and not a clinical ROM norm.',
  'Высота тумбы выше предела упрощённой 2-звенной модели без переноса таза — показан предельный монотонный ориентир (иллюстративно).':
    'Box height exceeds the limit of the simplified 2-link model without pelvis shift — the limiting monotonic reference is shown (illustrative).',
  'Модельная иллюстративная анимация для редактора 3D-роликов: углы, высота тумбы и траектория таза — модельные оценки, не норматив техники, не медицинская диагностика и не назначение.':
    'Model illustrative animation for the 3D clip editor: angles, box height and pelvis trajectory are model estimates, not a technique standard, not a medical diagnosis and not a prescription.',

  // ── Canvas-оверлей экспорта (единицы/дисклеймер) ──
  с: 's',
  'BodyBuildHealth · 3D-биомеханика · модельная оценка, не диагноз':
    'BodyBuildHealth · 3D biomechanics · model estimate, not a diagnosis',

  // ── Предупреждения resolveClip().warnings (фиксированные строки) ──
  'Высота тумбы выше предела упрощённой 2-звенной модели: сгибание показано по предельному ориентиру (модельно).':
    'Box height is above the limit of the simplified 2-link model: flexion is shown at the limiting reference (model).',
  'Часть углов тумбы ограничена границами модели (minDeg…maxDeg).':
    'Some box angles are limited by the model bounds (minDeg…maxDeg).',
};

/** EN из словаря (fallback — исходный RU); RU — как есть. */
export function clipEn(locale: Locale, ru: string): string {
  if (locale !== 'en') return ru;
  return CLIP_EN_DICT[ru] ?? ru;
}

/**
 * Значения HUD движка (`valueRu`): для EN заменяем только единицы и направления
 * (`40 см` → `40 cm`, `вперёд 0 см · вверх 0 см` → `forward 0 cm · up 0 cm`).
 * RU-ветка возвращает строку движка байт-в-байт.
 */
export function clipEnHudValue(locale: Locale, key: string, valueRu: string): string {
  if (locale !== 'en') return valueRu;
  if (key === 'box') return valueRu.replace(' см', ' cm');
  if (key === 'root') return valueRu.replace('вперёд', 'forward').replace('вверх', 'up').replace(/см/g, 'cm');
  return valueRu;
}

/**
 * EN для `resolveClip().warnings` (шаблоны `clip-edit.ts`): сустав не найден, кривая ограничена
 * границами модели, перенос таза увеличен до минимума по стопе. `Валидация: <err>` переводит
 * только префикс — payload `validateFullBodyMotionSpec` остаётся на языке движка (RU).
 * Неизвестное → честный RU-fallback; RU-ветка байт-в-байт.
 */
const CLIP_EN_WARNING_TEMPLATES: ReadonlyArray<{ re: RegExp; en: (m: RegExpMatchArray) => string }> = [
  {
    re: /^Сустав (.+) не найден в клипе\.$/,
    en: (m) => `Joint ${m[1]} was not found in the clip.`,
  },
  {
    re: /^(.+): часть кривой ограничена границами модели \(minDeg…maxDeg\)\.$/,
    en: (m) => `${m[1]}: part of the curve is limited by the model bounds (minDeg…maxDeg).`,
  },
  {
    re: /^Перенос таза вперёд увеличен до (.+) см: модельный минимум по длине стопы, чтобы стопа не входила в тумбу\.$/,
    en: (m) =>
      `Pelvis forward shift increased to ${m[1]} cm: model minimum based on foot length so the foot does not enter the box.`,
  },
  {
    re: /^Валидация: ([\s\S]+)$/,
    en: (m) => `Validation: ${m[1]}`,
  },
];

export function clipEnWarning(locale: Locale, warning: string): string {
  if (locale !== 'en') return warning;
  const direct = CLIP_EN_DICT[warning];
  if (direct !== undefined) return direct;
  for (const t of CLIP_EN_WARNING_TEMPLATES) {
    const m = t.re.exec(warning);
    if (m) return t.en(m);
  }
  return warning;
}
