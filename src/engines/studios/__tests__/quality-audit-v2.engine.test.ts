import { describe, expect, it } from 'vitest';
import type { UserProgram } from '../../user-program/user-program.types';
import { localIsoDateOffset } from '../../../core/local-date';
import {
  buildQualityAuditV2,
  type QualityAuditV2Input,
  type QualityAuditV2Result,
  type QualityAuditV2Severity,
} from '../quality-audit-v2.engine';

interface ExFixture {
  name: string;
  muscle?: string;
  sets?: number;
  reps?: number;
  restSec?: number;
  isLengthened?: boolean;
  unilateral?: boolean;
}

interface PlExFixture {
  name: string;
  lift: 'squat' | 'bench' | 'dead' | 'accessory';
  muscle?: string;
  sets: Array<{ pct?: number; reps: number; sets: number }>;
}

function makeBbProgram(
  input: ExFixture[] | ExFixture[][],
  opts: { estimatedMin?: number; deloadFirst?: boolean } = {},
): UserProgram {
  const sessionGroups: ExFixture[][] = Array.isArray(input[0]) ? (input as ExFixture[][]) : [input as ExFixture[]];
  const sessions = sessionGroups.map((exs, si) => ({
    id: `s-${si}`,
    name: `День ${si + 1}`,
    focus: 'full',
    ...(opts.estimatedMin != null ? { estimatedMin: opts.estimatedMin } : {}),
    blocks: exs.map((ex, ei) => ({
      id: `b-${si}-${ei}`,
      type: 'compound',
      exerciseName: ex.name,
      muscle: ex.muscle ?? '',
      role: 'primary',
      sets: Array.from({ length: ex.sets ?? 3 }, () => ({
        reps: ex.reps ?? 8,
        rir: 2,
        ...(ex.restSec != null ? { restSec: ex.restSec } : {}),
      })),
      ...(ex.isLengthened ? { isLengthened: true } : {}),
      ...(ex.unilateral ? { unilateral: true } : {}),
    })),
  }));
  const mainWeek = { week: 2, phase: 'accumulation', deload: false, sessions };
  const deloadWeek = {
    week: 1,
    phase: 'deload',
    deload: true,
    sessions: [
      {
        id: 'deload-s',
        name: 'Делод',
        focus: 'full',
        blocks: [
          {
            id: 'deload-b',
            type: 'compound',
            exerciseName: 'Приседания со штангой',
            muscle: 'quads',
            role: 'primary',
            sets: [{ reps: 5, rir: 4 }],
          },
        ],
      },
    ],
  };
  const weeks = opts.deloadFirst ? [deloadWeek, mainWeek] : [mainWeek];
  return {
    meta: {
      id: 'bb-test',
      title: 'BB тест',
      author: 'test',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: sessions.length,
      weeks: weeks.length,
      direction: 'bb',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    bb: { direction: 'bb', weeks },
  } as unknown as UserProgram;
}

function makePlProgram(days: Array<{ name: string; exercises: PlExFixture[] }>, prependDeload = false): UserProgram {
  const weeks: unknown[] = [];
  if (prependDeload) {
    weeks.push({
      week: 1,
      phase: 'deload',
      deload: true,
      days: [
        {
          name: 'Делод',
          exercises: [
            {
              name: 'Приседания со штангой',
              lift: 'squat',
              muscle: 'quads',
              sets: [{ pct: 0.5, reps: 5, sets: 1 }],
            },
          ],
        },
      ],
    });
  }
  weeks.push({
    week: prependDeload ? 2 : 1,
    phase: 'accumulation',
    deload: false,
    days: days.map((day) => ({
      name: day.name,
      exercises: day.exercises.map((ex) => ({
        name: ex.name,
        lift: ex.lift,
        muscle: ex.muscle,
        sets: ex.sets.map((s) => ({ pct: s.pct ?? 0.75, reps: s.reps, sets: s.sets })),
      })),
    })),
  });
  return {
    meta: {
      id: 'pl-test',
      title: 'PL тест',
      author: 'test',
      goal: 'strength',
      level: 'intermediate',
      daysPerWeek: days.length,
      weeks: weeks.length,
      direction: 'pl',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
    },
    pl: {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [],
      weakPoints: [],
      notes: '',
      workMax: {},
      customWeeks: weeks,
    },
  } as unknown as UserProgram;
}

const DEFAULT_GYM = ['barbell', 'dumbbells', 'machines'];

/** Эталонная ББ-программа: все 7 бинов (squat/hinge/push/pull/carry/core/unilateral), default-зал. */
const IDEAL_BB: ExFixture[][] = [
  [
    { name: 'Приседания со штангой', muscle: 'quads', sets: 4, reps: 6, restSec: 150 },
    { name: 'Жим штанги лёжа', muscle: 'chest', sets: 4, reps: 8, restSec: 120 },
  ],
  [
    { name: 'Румынская тяга', muscle: 'hamstrings', sets: 4, reps: 8, restSec: 120 },
    { name: 'Тяга верхнего блока (прямой)', muscle: 'back', sets: 4, reps: 10, restSec: 90 },
  ],
  [
    { name: 'Фермерская прогулка', muscle: 'forearms', sets: 3, reps: 10, restSec: 90 },
    { name: 'Планка', muscle: 'core', sets: 3, reps: 8, restSec: 60 },
    { name: 'Болгарский сплит-присед', muscle: 'quads', sets: 3, reps: 8, restSec: 90 },
  ],
];

function checkById(result: QualityAuditV2Result, id: string) {
  return result.checks.find((c) => c.id === id);
}

function issueIds(result: QualityAuditV2Result): string[] {
  return result.issues.map((i) => i.id);
}

const TODAY = '2026-06-01';

describe('buildQualityAuditV2 — паттерны и баланс', () => {
  it('эталонная BB PPL/UL: все бины покрыты, баланс/SFR/зал/время ok, травм нет → 0 issues', () => {
    const result = buildQualityAuditV2({
      program: makeBbProgram(IDEAL_BB, { estimatedMin: 45 }),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
      sessionLimitMin: 60,
    });

    expect(result.issues).toEqual([]);
    expect(result.summary.totalExercises).toBe(7);
    expect(result.summary.totalSets).toBe(25);
    expect(result.summary.presentPatterns).toEqual(['squat', 'hinge', 'push', 'pull', 'carry', 'core', 'unilateral']);
    expect(result.summary.missingPatterns).toEqual([]);
    expect(checkById(result, 'patterns_coverage')?.status).toBe('ok');
    expect(checkById(result, 'balance_push_pull')?.status).toBe('ok');
    expect(checkById(result, 'sfr_avg')?.status).toBe('ok');
    expect(checkById(result, 'sfr_lengthened')?.status).toBe('ok');
    expect(checkById(result, 'sfr_unilateral')?.status).toBe('ok');
    expect(checkById(result, 'equipment_gym')?.status).toBe('ok');
    expect(checkById(result, 'session_time')?.status).toBe('ok');
    expect(checkById(result, 'injuries_profile')?.status).toBe('skipped');
  });

  it('отсутствует hinge → issue medium pattern_missing_hinge + patterns check issue', () => {
    const noHinge = IDEAL_BB.map((group) => group.filter((ex) => ex.name !== 'Румынская тяга'));
    const result = buildQualityAuditV2({
      program: makeBbProgram(noHinge, { estimatedMin: 45 }),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
    });

    const issue = result.issues.find((i) => i.id === 'pattern_missing_hinge');
    expect(issue).toBeTruthy();
    expect(issue?.severity).toBe('medium');
    expect(issue?.message).toContain('hinge');
    expect(issue?.why).toContain('hinge');
    expect(result.summary.missingPatterns).toEqual(['hinge']);
    expect(checkById(result, 'patterns_coverage')?.status).toBe('issue');
    expect(checkById(result, 'patterns_coverage')?.value).toContain('hinge');
  });

  it('представительная неделя: первая делод-неделя пропускается в пользу рабочей', () => {
    const result = buildQualityAuditV2({
      program: makeBbProgram(IDEAL_BB, { estimatedMin: 45, deloadFirst: true }),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
    });

    // В делоде только присед; если бы взяли его, hinge/pull/carry/core/unilateral пропали бы.
    expect(result.summary.totalExercises).toBe(7);
    expect(result.summary.missingPatterns).toEqual([]);
    expect(issueIds(result)).toEqual([]);
  });

  it('дисбаланс push/pull: push 10 / pull 2 → issue low с числами и эвристикой в why; 5/5 → ok', () => {
    const imbalance = buildQualityAuditV2({
      program: makeBbProgram([
        { name: 'Жим штанги лёжа', muscle: 'chest', sets: 10 },
        { name: 'Тяга верхнего блока (прямой)', muscle: 'back', sets: 2 },
      ]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
    });
    const issue = imbalance.issues.find((i) => i.id === 'push_pull_imbalance');
    expect(issue).toBeTruthy();
    expect(issue?.severity).toBe('low');
    expect(issue?.message).toContain('push 10');
    expect(issue?.message).toContain('pull 2');
    expect(issue?.message).toContain('5');
    expect(issue?.why).toContain('Эвристика приложения');
    expect(imbalance.summary.pushPullRatio).toBe(5);
    expect(checkById(imbalance, 'balance_push_pull')?.status).toBe('issue');

    const balanced = buildQualityAuditV2({
      program: makeBbProgram([
        { name: 'Жим штанги лёжа', muscle: 'chest', sets: 5 },
        { name: 'Тяга верхнего блока (прямой)', muscle: 'back', sets: 5 },
      ]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
    });
    expect(balanced.issues.some((i) => i.id === 'push_pull_imbalance')).toBe(false);
    expect(balanced.summary.pushPullRatio).toBe(1);
    expect(checkById(balanced, 'balance_push_pull')?.status).toBe('ok');
  });

  it('если pull отсутствует — balance skipped, push_pull_imbalance не дублируется (только pattern_missing_pull)', () => {
    const result = buildQualityAuditV2({
      program: makeBbProgram([{ name: 'Жим штанги лёжа', muscle: 'chest', sets: 5 }]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
    });

    expect(checkById(result, 'balance_push_pull')?.status).toBe('skipped');
    expect(result.issues.some((i) => i.id === 'push_pull_imbalance')).toBe(false);
    expect(result.issues.some((i) => i.id === 'pattern_missing_pull')).toBe(true);
  });
});

describe('buildQualityAuditV2 — оборудование зала', () => {
  it('домашний зал [barbell, dumbbells] и упражнения с cable/machine → issues medium по оборудованию', () => {
    const result = buildQualityAuditV2({
      program: makeBbProgram([
        { name: 'Жим штанги лёжа', muscle: 'chest', sets: 4 },
        { name: 'Тяга верхнего блока (прямой)', muscle: 'back', sets: 4 },
        { name: 'Разгибания ног в тренажёре', muscle: 'quads', sets: 3 },
        { name: 'Фермерская прогулка', muscle: 'forearms', sets: 3 },
      ]),
      division: 'bb',
      gymEquipment: ['barbell', 'dumbbells'],
    });

    const equipmentIssues = result.issues.filter((i) => i.group === 'equipment');
    expect(equipmentIssues.map((i) => i.id).sort()).toEqual(['equipment_missing_cable', 'equipment_missing_machine']);
    expect(equipmentIssues.every((i) => i.severity === 'medium')).toBe(true);
    expect(equipmentIssues.find((i) => i.id === 'equipment_missing_cable')?.message).toContain(
      'Тяга верхнего блока (прямой)',
    );
    expect(equipmentIssues.find((i) => i.id === 'equipment_missing_machine')?.message).toContain(
      'Разгибания ног в тренажёре',
    );
    expect(result.summary.equipmentMissing).toEqual(['cable', 'machine']);
    expect(result.summary.equipmentChecked).toBe(true);
    expect(checkById(result, 'equipment_gym')?.status).toBe('issue');
  });

  it('пустой/undefined/null профиль оборудования → equipment skipped и НЕТ equipment issues', () => {
    const program = makeBbProgram([
      { name: 'Жим штанги лёжа', muscle: 'chest', sets: 4 },
      { name: 'Тяга верхнего блока (прямой)', muscle: 'back', sets: 4 },
      { name: 'Разгибания ног в тренажёре', muscle: 'quads', sets: 3 },
    ]);

    for (const gymEquipment of [[], undefined, null]) {
      const result = buildQualityAuditV2({ program, division: 'bb', gymEquipment });
      expect(checkById(result, 'equipment_gym')?.status).toBe('skipped');
      expect(result.issues.filter((i) => i.group === 'equipment')).toEqual([]);
      expect(result.summary.equipmentChecked).toBe(false);
    }
  });

  it('bodyweight-упражнения не требуют инвентаря; неизвестное упражнение не обвиняется в отсутствии оборудования', () => {
    const result = buildQualityAuditV2({
      program: makeBbProgram([
        { name: 'Жим штанги лёжа', muscle: 'chest', sets: 4 },
        { name: 'Планка', muscle: 'core', sets: 3 },
        { name: 'Авторское чудо-движение', muscle: 'core', sets: 3 },
      ]),
      division: 'bb',
      gymEquipment: ['barbell', 'dumbbells'],
    });

    expect(result.issues.filter((i) => i.group === 'equipment')).toEqual([]);
    expect(checkById(result, 'equipment_gym')?.status).toBe('ok');
    expect(result.summary.equipmentMissing).toEqual([]);
  });

  it('неизвестные значения профиля зала → skipped без ложных ошибок', () => {
    const result = buildQualityAuditV2({
      program: makeBbProgram([{ name: 'Тяга верхнего блока (прямой)', muscle: 'back', sets: 4 }]),
      division: 'bb',
      gymEquipment: ['космический тренажёр'],
    });

    expect(checkById(result, 'equipment_gym')?.status).toBe('skipped');
    expect(result.issues.filter((i) => i.group === 'equipment')).toEqual([]);
  });
});

describe('buildQualityAuditV2 — время сессии', () => {
  it('estimatedMin 120 при лимите 60 → issue medium; 45 → ok; дефолтный лимит 60', () => {
    const over = buildQualityAuditV2({
      program: makeBbProgram([{ name: 'Жим штанги лёжа', muscle: 'chest', sets: 3 }], { estimatedMin: 120 }),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
      sessionLimitMin: 60,
    });
    const issue = over.issues.find((i) => i.id === 'session_time_over_0');
    expect(issue).toBeTruthy();
    expect(issue?.severity).toBe('medium');
    expect(issue?.message).toContain('120');
    expect(issue?.message).toContain('60');
    expect(checkById(over, 'session_time')?.status).toBe('issue');
    expect(over.summary.maxSessionMinutes).toBe(120);
    expect(over.summary.overLimitSessions).toBe(1);

    const under = buildQualityAuditV2({
      program: makeBbProgram([{ name: 'Жим штанги лёжа', muscle: 'chest', sets: 3 }], { estimatedMin: 45 }),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
      sessionLimitMin: 60,
    });
    expect(under.issues.some((i) => i.group === 'time')).toBe(false);
    expect(checkById(under, 'session_time')?.status).toBe('ok');
    expect(under.summary.sessionLimitMin).toBe(60);

    // Без sessionLimitMin действует дефолт 60: 45 ≤ 60, 120 > 60.
    const defaultUnder = buildQualityAuditV2({
      program: makeBbProgram([{ name: 'Жим штанги лёжа', muscle: 'chest', sets: 3 }], { estimatedMin: 45 }),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
    });
    expect(checkById(defaultUnder, 'session_time')?.status).toBe('ok');
    const defaultOver = buildQualityAuditV2({
      program: makeBbProgram([{ name: 'Жим штанги лёжа', muscle: 'chest', sets: 3 }], { estimatedMin: 120 }),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
    });
    expect(defaultOver.issues.some((i) => i.id === 'session_time_over_0')).toBe(true);
  });

  it('без estimatedMin: эвристика сеты × (повторы×3с + restSec/90с) с пометкой «оценка по подходам»', () => {
    // 30 сетов × (10×3с + 120с) = 4500с = 75 мин > 60.
    const over = buildQualityAuditV2({
      program: makeBbProgram([{ name: 'Жим штанги лёжа', muscle: 'chest', sets: 30, reps: 10, restSec: 120 }]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
    });
    const issue = over.issues.find((i) => i.id === 'session_time_over_0');
    expect(issue).toBeTruthy();
    expect(issue?.message).toContain('оценка по подходам');
    expect(issue?.message).toContain('75');
    expect(checkById(over, 'session_time')?.value).toContain('оценка по подходам');
    expect(over.summary.sessionMinutes[0]).toMatchObject({ minutes: 75, estimated: true, overLimit: true });

    // 5 сетов × (8×3с + 90с) = 570с = 9.5 мин ≤ 60.
    const ok = buildQualityAuditV2({
      program: makeBbProgram([{ name: 'Жим штанги лёжа', muscle: 'chest', sets: 5, reps: 8, restSec: 90 }]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
    });
    expect(ok.issues.some((i) => i.group === 'time')).toBe(false);
    expect(checkById(ok, 'session_time')?.status).toBe('ok');
    expect(checkById(ok, 'session_time')?.value).toContain('оценка по подходам');
    expect(ok.summary.sessionMinutes[0]).toMatchObject({ minutes: 9.5, estimated: true, overLimit: false });
  });
});

describe('buildQualityAuditV2 — травмы и ограничения', () => {
  it('exclude chest → issue high injury_excluded_chest; зонный ключ legs раскрывается на quads', () => {
    const chest = buildQualityAuditV2({
      program: makeBbProgram([
        { name: 'Жим штанги лёжа', muscle: 'chest', sets: 4 },
        { name: 'Приседания со штангой', muscle: 'quads', sets: 4 },
      ]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
      today: TODAY,
      injuries: [{ muscle: 'chest', from: '2000-01-01', exclude: true }],
    });
    const chestIssue = chest.issues.find((i) => i.id === 'injury_excluded_chest');
    expect(chestIssue).toBeTruthy();
    expect(chestIssue?.severity).toBe('high');
    expect(chestIssue?.message).toContain('Жим штанги лёжа');
    expect(checkById(chest, 'injuries_excluded')?.status).toBe('issue');

    const legs = buildQualityAuditV2({
      program: makeBbProgram([{ name: 'Приседания со штангой', muscle: 'quads', sets: 4 }]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
      today: TODAY,
      injuries: [{ muscle: 'legs', from: '2000-01-01', exclude: true }],
    });
    const legsIssue = legs.issues.find((i) => i.id === 'injury_excluded_legs');
    expect(legsIssue).toBeTruthy();
    expect(legsIssue?.severity).toBe('high');
    expect(legsIssue?.message).toContain('Приседания со штангой');
  });

  it('avoidAxialLoad + присед → issue high injury_axial_load; без осевых упражнений → ok', () => {
    const withSquat = buildQualityAuditV2({
      program: makeBbProgram([
        { name: 'Приседания со штангой', muscle: 'quads', sets: 4 },
        { name: 'Жим штанги лёжа', muscle: 'chest', sets: 4 },
      ]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
      avoidAxialLoad: true,
      today: TODAY,
    });
    const issue = withSquat.issues.find((i) => i.id === 'injury_axial_load');
    expect(issue).toBeTruthy();
    expect(issue?.severity).toBe('high');
    expect(issue?.message).toContain('Приседания со штангой');
    expect(issue?.message).not.toContain('Жим штанги лёжа');
    expect(checkById(withSquat, 'injuries_axial')?.status).toBe('issue');
    expect(withSquat.summary.avoidAxialLoad).toBe(true);

    const benchOnly = buildQualityAuditV2({
      program: makeBbProgram([{ name: 'Жим штанги лёжа', muscle: 'chest', sets: 4 }]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
      avoidAxialLoad: true,
      today: TODAY,
    });
    expect(benchOnly.issues.some((i) => i.id === 'injury_axial_load')).toBe(false);
    expect(checkById(benchOnly, 'injuries_axial')?.status).toBe('ok');
  });

  it('repsCap превышен в сетах мышцы → issue medium; в пределах лимита → ok', () => {
    const over = buildQualityAuditV2({
      program: makeBbProgram([{ name: 'Жим штанги лёжа', muscle: 'chest', sets: 4, reps: 12 }]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
      today: TODAY,
      injuries: [{ muscle: 'chest', from: '2000-01-01', exclude: false, repsCap: 8, volumePct: 0.6 }],
    });
    const issue = over.issues.find((i) => i.id === 'injury_repscap_chest');
    expect(issue).toBeTruthy();
    expect(issue?.severity).toBe('medium');
    expect(issue?.message).toContain('12');
    expect(issue?.message).toContain('8');
    expect(checkById(over, 'injuries_reps_cap')?.status).toBe('issue');
    // volumePct < 100% честно skipped: базы объёма до травмы нет, ложной ошибки объёма нет.
    expect(over.issues.filter((i) => i.id.includes('volume'))).toEqual([]);
    expect(checkById(over, 'injuries_volume')?.status).toBe('skipped');
    expect(over.issues.some((i) => i.id.startsWith('injury_excluded'))).toBe(false);

    const within = buildQualityAuditV2({
      program: makeBbProgram([{ name: 'Жим штанги лёжа', muscle: 'chest', sets: 4, reps: 8 }]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
      today: TODAY,
      injuries: [{ muscle: 'chest', from: '2000-01-01', exclude: false, repsCap: 8 }],
    });
    expect(within.issues.some((i) => i.id.startsWith('injury_repscap'))).toBe(false);
    expect(checkById(within, 'injuries_reps_cap')?.status).toBe('ok');
  });

  it('травм нет/пустой массив/истёкшая травма → injuries skipped, без ошибок', () => {
    const program = makeBbProgram([{ name: 'Жим штанги лёжа', muscle: 'chest', sets: 4 }]);
    for (const injuries of [
      [],
      undefined,
      [{ muscle: 'chest', from: '2020-01-01', to: '2020-02-01', exclude: true }],
    ]) {
      const result = buildQualityAuditV2({
        program,
        division: 'bb',
        gymEquipment: DEFAULT_GYM,
        today: TODAY,
        injuries,
      });
      const injuryChecks = result.checks.filter((c) => c.group === 'injuries');
      expect(injuryChecks).toHaveLength(1);
      expect(injuryChecks[0].id).toBe('injuries_profile');
      expect(injuryChecks[0].status).toBe('skipped');
      expect(result.issues.filter((i) => i.group === 'injuries')).toEqual([]);
    }
  });

  it('невалидный today (2026-02-31/пусто/мусор) не ломает активность травм — как локальная дата', () => {
    const today = localIsoDateOffset(0);
    const base = {
      program: makeBbProgram([{ name: 'Жим штанги лёжа', muscle: 'chest', sets: 4 }]),
      division: 'bb' as const,
      gymEquipment: DEFAULT_GYM,
      injuries: [{ muscle: 'chest', from: localIsoDateOffset(-1), exclude: true }],
    };
    const withLocalToday = buildQualityAuditV2({ ...base, today });
    expect(withLocalToday.issues.some((i) => i.id === 'injury_excluded_chest')).toBe(true);

    for (const bad of ['2026-02-31', '2026-13-01', '', '   ', 'not-a-date']) {
      expect(buildQualityAuditV2({ ...base, today: bad })).toEqual(withLocalToday);
    }
  });

  it('суставной синдром knee_patellar ограничивает присед → issue medium injury_syndrome_restricted', () => {
    const result = buildQualityAuditV2({
      program: makeBbProgram([{ name: 'Приседания со штангой', muscle: 'quads', sets: 4, reps: 8 }]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
      today: TODAY,
      injuries: [{ muscle: 'quads', from: '2000-01-01', exclude: false, jointSyndrome: 'knee_patellar', repsCap: 15 }],
    });

    const issue = result.issues.find((i) => i.id === 'injury_syndrome_restricted');
    expect(issue).toBeTruthy();
    expect(issue?.severity).toBe('medium');
    expect(issue?.message).toContain('knee_patellar');
    expect(issue?.message).toContain('Приседания со штангой');
    expect(checkById(result, 'injuries_joint_syndrome')?.status).toBe('issue');
  });
});

describe('buildQualityAuditV2 — SFR / lengthened / unilateral', () => {
  it('все упражнения SFR-распознаны и lengthened = 0 → issue low sfr_no_lengthened; с lengthened → ok', () => {
    const noLengthened = buildQualityAuditV2({
      program: makeBbProgram([
        { name: 'Жим штанги лёжа', muscle: 'chest', sets: 4 },
        { name: 'Сведение в тренажёре Butterfly', muscle: 'chest', sets: 3 },
        { name: 'Разгибания ног в тренажёре', muscle: 'quads', sets: 3 },
        { name: 'Подъём штанги на бицепс стоя', muscle: 'biceps', sets: 3 },
      ]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
    });
    const issue = noLengthened.issues.find((i) => i.id === 'sfr_no_lengthened');
    expect(issue).toBeTruthy();
    expect(issue?.severity).toBe('low');
    expect(issue?.message).toContain('lengthened');
    expect(issue?.why).toContain('SFR');
    expect(noLengthened.summary.lengthenedShare).toBe(0);
    expect(noLengthened.summary.sfrUnknown).toBe(0);
    expect(noLengthened.summary.avgSfr).not.toBeNull();
    expect((noLengthened.summary.avgSfr as number) > 0).toBe(true);
    expect(checkById(noLengthened, 'sfr_lengthened')?.status).toBe('issue');

    const withLengthened = buildQualityAuditV2({
      program: makeBbProgram([
        { name: 'Жим штанги лёжа', muscle: 'chest', sets: 4 },
        { name: 'Сведение в тренажёре Butterfly', muscle: 'chest', sets: 3 },
        { name: 'Разгибания ног в тренажёре', muscle: 'quads', sets: 3 },
        { name: 'Подъём штанги на бицепс стоя', muscle: 'biceps', sets: 3 },
        { name: 'Румынская тяга', muscle: 'hamstrings', sets: 4 },
      ]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
    });
    expect(withLengthened.issues.some((i) => i.id === 'sfr_no_lengthened')).toBe(false);
    expect((withLengthened.summary.lengthenedShare as number) > 0).toBe(true);
    expect(withLengthened.summary.sfrUnknown).toBe(0);
    expect(checkById(withLengthened, 'sfr_lengthened')?.status).toBe('ok');
  });

  it('часть упражнений не распознана в SFR → доля 0% даёт warn, а не ложный issue', () => {
    const result = buildQualityAuditV2({
      program: makeBbProgram([
        { name: 'Жим штанги лёжа', muscle: 'chest', sets: 4 },
        { name: 'Планка', muscle: 'core', sets: 3 },
      ]),
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
    });

    expect(result.summary.sfrUnknown).toBe(1);
    expect(result.issues.some((i) => i.id === 'sfr_no_lengthened')).toBe(false);
    expect(checkById(result, 'sfr_lengthened')?.status).toBe('warn');
    expect(checkById(result, 'sfr_unilateral')?.status).toBe('warn');
    expect(checkById(result, 'sfr_avg')?.status).toBe('ok');
  });
});

describe('buildQualityAuditV2 — ПЛ, неизвестные, пустые/битые программы, детерминизм', () => {
  it('PL customWeeks: лифты классифицируются по lift, сеты суммируются, делод-неделя пропускается', () => {
    const program = makePlProgram(
      [
        {
          name: 'День 1',
          exercises: [
            {
              name: 'Приседания со штангой',
              lift: 'squat',
              muscle: 'quads',
              sets: [
                { pct: 0.75, reps: 5, sets: 3 },
                { pct: 0.85, reps: 3, sets: 2 },
              ],
            },
            { name: 'Жим штанги лёжа', lift: 'bench', muscle: 'chest', sets: [{ pct: 0.75, reps: 5, sets: 4 }] },
            { name: 'Румынская тяга', lift: 'dead', muscle: 'hamstrings', sets: [{ pct: 0.7, reps: 5, sets: 4 }] },
            {
              name: 'Тяга верхнего блока (прямой)',
              lift: 'accessory',
              muscle: 'back',
              sets: [{ pct: 0.7, reps: 8, sets: 4 }],
            },
            {
              name: 'Фермерская прогулка',
              lift: 'accessory',
              muscle: 'forearms',
              sets: [{ pct: 0.5, reps: 10, sets: 3 }],
            },
            { name: 'Планка', lift: 'accessory', muscle: 'core', sets: [{ pct: 0.5, reps: 8, sets: 3 }] },
            {
              name: 'Болгарский сплит-присед',
              lift: 'accessory',
              muscle: 'quads',
              sets: [{ pct: 0.6, reps: 8, sets: 3 }],
            },
          ],
        },
      ],
      true,
    );
    const result = buildQualityAuditV2({
      program,
      division: 'pl',
      gymEquipment: DEFAULT_GYM,
      sessionLimitMin: 60,
    });

    expect(result.summary.totalExercises).toBe(7);
    expect(result.summary.totalSets).toBe(26); // 5 + 4 + 4 + 4 + 3 + 3 + 3; делод (1 сет) не учитывается
    expect(result.summary.missingPatterns).toEqual([]);
    expect(result.issues.some((i) => i.id.startsWith('pattern_missing_'))).toBe(false);
    expect(result.summary.patternSets.squat).toBe(8); // 5 + болгарский 3
    expect(result.summary.patternSets.push).toBe(4);
    expect(result.summary.patternSets.pull).toBe(4);
    expect(result.summary.patternSets.unilateral).toBe(3);
    expect(checkById(result, 'session_time')?.status).toBe('ok');
    expect(result.summary.sessionMinutes[0].estimated).toBe(true);
  });

  it('все упражнения неизвестны → patterns skipped, ложных pattern/equipment issues нет', () => {
    const result = buildQualityAuditV2({
      program: makeBbProgram([
        { name: 'Мифическое движение Альфа', muscle: 'other', sets: 3 },
        { name: 'Мифическое движение Бета', muscle: 'other', sets: 3 },
      ]),
      division: 'bb',
      gymEquipment: ['barbell', 'dumbbells'],
    });

    expect(result.summary.unknown).toBe(2);
    expect(result.summary.classified).toBe(0);
    expect(checkById(result, 'patterns_coverage')?.status).toBe('skipped');
    expect(result.issues.filter((i) => i.group === 'patterns')).toEqual([]);
    expect(result.issues.filter((i) => i.group === 'equipment')).toEqual([]);
    expect(checkById(result, 'equipment_gym')?.status).toBe('skipped');
    expect(result.issues).toEqual([]);
  });

  it('порядок issues стабилен: high → medium → low, внутри уровня по id; повторный вызов идентичен', () => {
    const program = makeBbProgram([
      { name: 'Жим штанги лёжа', muscle: 'chest', sets: 10 },
      { name: 'Тяга верхнего блока (прямой)', muscle: 'back', sets: 2 },
    ]);
    const input: QualityAuditV2Input = {
      program,
      division: 'bb',
      gymEquipment: DEFAULT_GYM,
      today: TODAY,
      injuries: [{ muscle: 'chest', from: '2000-01-01', exclude: true }],
    };

    const first = buildQualityAuditV2(input);
    const second = buildQualityAuditV2(input);
    expect(first).toEqual(second);

    const rank: Record<QualityAuditV2Severity, number> = { high: 0, medium: 1, low: 2 };
    const severities = first.issues.map((i) => rank[i.severity]);
    expect(severities).toEqual([...severities].sort((a, b) => a - b));
    expect(new Set(first.issues.map((i) => i.severity))).toEqual(new Set(['high', 'medium', 'low']));
    for (let idx = 1; idx < first.issues.length; idx += 1) {
      const prev = first.issues[idx - 1];
      const cur = first.issues[idx];
      if (prev.severity === cur.severity) expect(prev.id <= cur.id).toBe(true);
    }
    expect(first.issues[0].id).toBe('injury_excluded_chest');
    expect(first.issues.some((i) => i.id === 'push_pull_imbalance')).toBe(true);
    expect(first.summary.issuesBySeverity).toEqual({
      high: 1,
      medium: first.issues.filter((i) => i.severity === 'medium').length,
      low: first.issues.filter((i) => i.severity === 'low').length,
    });
  });

  it('пустая/битая программа не бросает исключений и не содержит NaN/undefined в результате', () => {
    const inputs: QualityAuditV2Input[] = [
      { program: null, division: 'bb' },
      { program: undefined, division: 'pl' },
      { program: {} as UserProgram, division: 'bb', gymEquipment: ['barbell'] },
      {
        program: { meta: {} } as UserProgram,
        division: 'pl',
        injuries: [null as unknown as Record<string, unknown>, {}, { muscle: 123 }],
      },
      {
        program: {
          bb: { weeks: [{ sessions: [{ blocks: [{ exerciseName: null, sets: 'x' }] }] }] },
        } as unknown as UserProgram,
        division: 'bb',
        gymEquipment: ['barbell'],
        sessionLimitMin: -5,
      },
    ];

    for (const input of inputs) {
      let result: QualityAuditV2Result | null = null;
      expect(() => {
        result = buildQualityAuditV2(input);
      }).not.toThrow();
      const res = result as unknown as QualityAuditV2Result;
      expect(Array.isArray(res.checks)).toBe(true);
      expect(Array.isArray(res.issues)).toBe(true);
      expect(res.checks.length).toBeGreaterThan(0);
      expect(res.issues).toEqual([]);
      expect(res.summary.totalExercises).toBe(0);
      const serialized = JSON.stringify(res);
      expect(serialized).not.toContain('NaN');
      expect(serialized).not.toContain('undefined');
    }
  });
});
