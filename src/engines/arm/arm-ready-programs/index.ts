/**
 * arm-ready-programs/index.ts — каталог готовых ARM-программ (≥64):
 * 28 армрестлинг + 22 армлифтинг + 8 гибрид + 6 special.
 * Стабильный порядок: сегменты в фиксированном порядке, внутри — порядок объявления.
 */
import type { ArmReadyProgram } from '../arm-ready-program.types';
import { validateArmReadyProgramStructure } from '../arm-ready-program.types';
import { ARM_READY_PROGRAMS_ARMWRESTLING } from './armwrestling';
import { ARM_READY_PROGRAMS_ARMLIFTING } from './armlifting';
import { ARM_READY_PROGRAMS_HYBRID } from './hybrid';
import { ARM_READY_PROGRAMS_SPECIAL } from './special';

export { ARM_READY_PROGRAMS_ARMWRESTLING } from './armwrestling';
export { ARM_READY_PROGRAMS_ARMLIFTING } from './armlifting';
export { ARM_READY_PROGRAMS_HYBRID } from './hybrid';
export { ARM_READY_PROGRAMS_SPECIAL } from './special';

export const ARM_READY_PROGRAM_SEGMENT_COUNTS = {
  armwrestling: 28,
  armlifting: 22,
  hybrid: 8,
  special: 6,
  total: 64,
} as const;

export const ARM_READY_PROGRAMS: ArmReadyProgram[] = [
  ...ARM_READY_PROGRAMS_ARMWRESTLING,
  ...ARM_READY_PROGRAMS_ARMLIFTING,
  ...ARM_READY_PROGRAMS_HYBRID,
  ...ARM_READY_PROGRAMS_SPECIAL,
];

const READY_BY_ID = new Map<string, ArmReadyProgram>();
for (const p of ARM_READY_PROGRAMS) {
  if (p && typeof p.id === 'string' && !READY_BY_ID.has(p.id)) READY_BY_ID.set(p.id, p);
}

export function getReadyProgramById(id: string): ArmReadyProgram | undefined {
  return READY_BY_ID.get(String(id ?? ''));
}

/** Полный линтер каталога: уникальные id + структурные правила каждой программы. */
export function validateArmReadyProgramCatalog(programs: ArmReadyProgram[] = ARM_READY_PROGRAMS): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const program of programs) {
    if (!program || typeof program !== 'object') {
      errors.push('элемент каталога не объект');
      continue;
    }
    if (seen.has(program.id)) errors.push(`дублирующийся id: ${program.id}`);
    seen.add(program.id);
    errors.push(...validateArmReadyProgramStructure(program));
  }
  return errors;
}
