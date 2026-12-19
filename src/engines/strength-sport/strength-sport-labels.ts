/**
 * strength-sport-labels.ts — чистые русские подписи доменных тегов сессий ТА/стронга.
 * Без React/DOM: пригодны для движков, экспорта CSV/HTML и UI (StrengthUI реэкспортирует карту).
 */

/** Каноническая карта русских подписей тегов сессий (единый источник для UI и экспорта). */
export const SESSION_TAG_RU: Record<string, string> = {
  snatch_day: 'Рывок',
  clean_day: 'Толчок',
  strength_day: 'Сила',
  technique_day: 'Техника',
  pull_day: 'Тяги',
  accessory_day: 'Подсобка',
  overhead_day: 'Жим',
  deadlift_day: 'Тяга',
  event_day: 'Ивенты',
  squat_day: 'Присед',
  oly_day: 'Олимпийка',
  cond_day: 'Кондиция',
  mock_meet: 'Mock-старт',
  jerk_day: 'Толчок',
};

/** Русская подпись тега сессии; неизвестный тег печатается как есть (пустой → ''). */
export function sessionTagRu(tag: string | null | undefined): string {
  if (!tag) return '';
  return Object.prototype.hasOwnProperty.call(SESSION_TAG_RU, tag) ? SESSION_TAG_RU[tag] : tag;
}
