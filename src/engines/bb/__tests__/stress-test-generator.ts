/**
 * stress-test-generator.ts
 * Генератор экстремальных входных данных для проверки устойчивости ББ-Авто.
 */

export const EVIL_INPUTS = {
  levels: ['beginner', 'intermediate', 'advanced', 'enhanced'],
  goals: ['mass', 'cut', 'recomp', 'strength_mass'],
  pedPhases: ['auto', 'on', 'cruise', 'pct', 'off'],
  trainingYears: [0, 1, 3, 10],
  // Экстремальные травмы
  injuries: [
    { muscle: 'shoulders', from: '2026-01-01', to: '2027-01-01' },
    { muscle: 'lower_back', from: '2026-01-01', to: '2026-01-02' }, // Истёкшая травма
  ],
  // Нулевое оборудование или экзотика
  equipment: [[], ['bodyweight'], ['bands'], ['machine', 'barbell', 'dumbbell', 'cable', 'bodyweight', 'bands']],
  // Специализации
  focusGroup: ['chest', 'legs', 'back'],
  // Методологии
  methodologies: ['hit_heavy_duty', 'smh_lengthened', 'myo_rep_match', 'none'],
};

export function generateEvilPlanInput() {
  // Реализация генератора для прогона движка
  return {
    patternId: 'ppl_6', // Базовый паттерн
    level: EVIL_INPUTS.levels[Math.floor(Math.random() * EVIL_INPUTS.levels.length)],
    goal: EVIL_INPUTS.goals[Math.floor(Math.random() * EVIL_INPUTS.goals.length)],
    pedPhase: EVIL_INPUTS.pedPhases[Math.floor(Math.random() * EVIL_INPUTS.pedPhases.length)],
    trainingYears: EVIL_INPUTS.trainingYears[Math.floor(Math.random() * EVIL_INPUTS.trainingYears.length)],
    equipment: EVIL_INPUTS.equipment[Math.floor(Math.random() * EVIL_INPUTS.equipment.length)],
    methodology: EVIL_INPUTS.methodologies[Math.floor(Math.random() * EVIL_INPUTS.methodologies.length)],
  };
}
