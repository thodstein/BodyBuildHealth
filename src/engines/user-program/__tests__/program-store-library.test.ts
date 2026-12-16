/**
 * cloneFromLibrary и createBlank: честные недели (meta.weeks === длине тела),
 * диапазоны повторов строкой и мышца из каталога/фокуса дня.
 */
import { describe, expect, it } from 'vitest';
import { cloneFromLibrary, createBlank } from '../program-store';
import { syncProgramMetaWithBody } from '../../../ui/screens/TrainingScreen_parts/program-editor-logic';
import { getProgramById, type FullProgram } from '../../complete-program-library.engine';
import type { UserProgram } from '../user-program.types';

function bodyWeekCount(program: UserProgram): number {
  if (program.meta.direction === 'pl') return program.pl?.customWeeks?.length ?? 0;
  if (program.meta.direction === 'arm') return program.arm?.weeks.length ?? 0;
  if (program.meta.direction === 'combat') return program.combat?.weeks.length ?? 0;
  if (program.meta.direction === 'hybrid') return program.hybrid?.bbWeeks.length ?? 0;
  return program.bb?.weeks.length ?? 0;
}

const synthetic = {
  id: 'synth_clone',
  name: 'Synthetic Clone',
  author: 'Test',
  type: 'Upper/Lower',
  goal: 'hypertrophy',
  level: 'intermediate',
  durationWeeks: 3,
  daysPerWeek: 1,
  equipmentNeeded: ['barbell'],
  weeks: [
    {
      week: 1,
      phase: 'accumulation',
      volumeMultiplier: 1,
      intensityMultiplier: 1,
      deload: false,
      days: [
        {
          day: 1,
          name: 'Upper',
          focus: 'Chest + Back',
          warmup: '',
          cooldown: '',
          exercises: [
            {
              name: 'Bench Press',
              sets: 2,
              reps: '5-8',
              rpe: 8,
              rir: 2,
              restSec: 120,
              notes: '',
              progression: '+2.5',
            },
            {
              name: 'Mystery Back Drill',
              sets: 1,
              reps: '12/leg',
              rpe: 8,
              rir: 2,
              restSec: 90,
              notes: '',
              progression: '',
            },
            {
              name: 'Squat',
              sets: 1,
              reps: '5/3/1',
              rpe: 8,
              rir: 2,
              restSec: 180,
              notes: '',
              progression: '',
            },
          ],
        },
      ],
    },
  ],
} as unknown as FullProgram;

describe('cloneFromLibrary — reps и мышца', () => {
  it("диапазоны/схемы повторов ('5-8','12/leg','5/3/1') остаются строками", () => {
    const program = cloneFromLibrary(synthetic);
    const blocks = program.bb!.weeks[0].sessions[0].blocks;

    expect(blocks.map((b) => b.sets[0].reps)).toEqual(['5-8', '12/leg', '5/3/1']);
    expect(blocks.every((b) => typeof b.sets[0].reps === 'string')).toBe(true);
  });

  it('muscle определяется из каталога, а при неизвестном имени — из фокуса дня', () => {
    const program = cloneFromLibrary(synthetic);
    const blocks = program.bb!.weeks[0].sessions[0].blocks;

    expect(blocks[0].muscle).toBe('chest');
    expect(blocks[2].muscle).toBe('quads');
    expect(blocks[1].muscle).toBe('chest'); // фокус дня "Chest + Back"
    expect(blocks.every((b) => b.muscle.length > 0)).toBe(true);
  });

  it('реальная библиотечная программа клонируется с непустой мышцей у всех блоков', () => {
    const source = getProgramById('ppl_hypertrophy')!;
    const program = cloneFromLibrary(source);
    const blocks = program.bb!.weeks.flatMap((w) => w.sessions.flatMap((s) => s.blocks));

    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks.every((b) => !!b.muscle)).toBe(true);
    expect(blocks.some((b) => b.sets.some((s) => typeof s.reps === 'string' && s.reps.includes('-')))).toBe(true);
  });
});

describe('cloneFromLibrary — недели совпадают с meta.weeks', () => {
  it('starting_strength: durationWeeks=12 → 12 реальных недель 1..12, meta.weeks=12', () => {
    const program = cloneFromLibrary(getProgramById('starting_strength')!);

    expect(program.bb!.weeks).toHaveLength(12);
    expect(program.bb!.weeks.map((w) => w.week)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(program.meta.weeks).toBe(12);
    // Фокус/упражнения шаблонной недели сохранены в каждой неделе.
    expect(program.bb!.weeks[11].sessions[0].blocks[0].exerciseName).toBe(
      program.bb!.weeks[0].sessions[0].blocks[0].exerciseName,
    );
    expect(syncProgramMetaWithBody(program).meta.weeks).toBe(12);
  });

  it('ppl_hypertrophy: durationWeeks=8 → 8 недель, meta.weeks=8', () => {
    const program = cloneFromLibrary(getProgramById('ppl_hypertrophy')!);

    expect(program.bb!.weeks).toHaveLength(8);
    expect(program.meta.weeks).toBe(8);
    expect(program.bb!.weeks.map((w) => w.week)).toEqual(Array.from({ length: 8 }, (_, i) => i + 1));
    expect(syncProgramMetaWithBody(program).meta.weeks).toBe(8);
  });

  it('synthetic: durationWeeks=3 при одной описанной неделе размножает до 3', () => {
    const program = cloneFromLibrary({
      ...synthetic,
      weeks: synthetic.weeks.slice(0, 1),
    } as FullProgram);

    expect(program.bb!.weeks).toHaveLength(3);
    expect(program.meta.weeks).toBe(3);
    expect(syncProgramMetaWithBody(program).meta.weeks).toBe(3);
  });
});

describe('createBlank — meta.weeks равен фактическому телу', () => {
  it.each(['bb', 'pl', 'arm', 'combat'] as const)(
    '%s: meta.weeks === body.weeks.length и sync не меняет',
    (direction) => {
      const program = createBlank(direction);

      expect(program.meta.weeks).toBe(bodyWeekCount(program));
      const synced = syncProgramMetaWithBody(program);
      expect(synced.meta.weeks).toBe(bodyWeekCount(program));
      expect(synced.meta.weeks).toBe(program.meta.weeks);
    },
  );
});
