/**
 * combat-content-counts.ts — лёгкие счётчики контента для главной/шапки,
 * чтобы тяжёлые словари (упражнения/методика) не попадали в основной чанк
 * конструктора. Синхронность с реальными массивами проверяется тестом.
 */
export const COMBAT_CONTENT_COUNTS = {
  programs: 60,
  exercises: 120,
  principles: 19,
  glossary: 50,
} as const;
