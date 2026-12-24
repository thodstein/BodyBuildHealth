/**
 * diary-backup-v2.test.ts — тесты бэкапа v2 дневника:
 *  • sha256/canonicalJson/checksum;
 *  • сборка v2 из слоёв (все разделы, без секретов/токенов);
 *  • валидация (tamper/структура), совместимость с v1 (неполный);
 *  • dry-run план (added/updated/skipped/conflicts), apply через слои и откат;
 *  • честный провал при ошибке записи/квоты → авто-откат;
 *  • ZIP содержит manifest/backup/CSV/README.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import type { WorkoutLog } from '../../core/types';
import { updateSection, _resetProfileModuleStateForTests } from '../../core/profile-manager';
import { getProfileUnits } from '../../core/profile-units';
import { getWeightLog } from '../profile-store';
import { loadWarmupLog, upsertWarmupLog } from '../warmup.engine';
import { loadCooldownLog } from '../cooldown.engine';
import { loadStretchLog } from '../stretch-session.engine';
import { loadCheckins } from '../mindset-protocol.engine';
import { loadMobilityCheckins } from '../mobility-protocol.engine';
import { loadMMCLog } from '../mmc-tracking.engine';
import { readCoachNotes } from '../coach/coach-notes.engine';
import type { BodyMeasurement } from '../log-analytics-progression.engine';
import { ROUTINE_TEMPLATES_KEY, type RoutineTemplate } from '../routine-templates.engine';
import {
  applyDiaryImport,
  buildDiaryBackupV2,
  buildDiaryZipV2,
  canonicalJson,
  clearRollbackSnapshot,
  collectDiaryData,
  countDiaryData,
  createDiaryBackupV2FromData,
  hasRollbackSnapshot,
  planDiaryImport,
  rollbackDiaryImport,
  sha256Hex,
  validateDiaryBackupV2,
  type DiaryHubLike,
} from '../diary-backup-v2';

const TODAY = '2026-12-20';

function mkWorkout(id: string, date: string, weight = 80, reps = 8, extra?: Partial<WorkoutLog>): WorkoutLog {
  return {
    id,
    date,
    duration: 55,
    split: 'Верх',
    overallRPE: 8,
    recoveryBefore: 4,
    notes: '',
    exercises: [
      {
        id: `${id}_ex1`,
        date,
        exerciseId: 'bench_press',
        exerciseName: 'Жим штанги лёжа',
        sets: [{ weight, reps, rir: 2, rpe: 8 }],
        totalVolume: weight * reps,
        estimated1RM: weight * (1 + reps / 30),
        isCompound: true,
      },
    ],
    ...extra,
  };
}

function mkMeasurement(date: string, weightKg: number, waistCm: number): BodyMeasurement {
  return {
    date,
    weightKg,
    bodyFatPercent: 15,
    neckCm: 38,
    chestCm: 100,
    shoulderCm: 120,
    armLeftCm: 38,
    armRightCm: 38,
    forearmLeftCm: 30,
    forearmRightCm: 30,
    waistCm,
    hipCm: 95,
    thighLeftCm: 60,
    thighRightCm: 60,
    calfLeftCm: 38,
    calfRightCm: 38,
    notes: '',
  };
}

function makeFakeDiary(initial: WorkoutLog[] = []) {
  let logs: WorkoutLog[] = JSON.parse(JSON.stringify(initial));
  const failAt: { call: number } = { call: -1 };
  let saveCalls = 0;
  const diary: DiaryHubLike & { logs: () => WorkoutLog[]; failSaveOnCall: (n: number) => void } = {
    logs: () => logs,
    failSaveOnCall: (n: number) => {
      failAt.call = n;
    },
    getWorkoutLogs: async () => JSON.parse(JSON.stringify(logs)),
    saveWorkoutLog: async (w: WorkoutLog) => {
      saveCalls++;
      if (failAt.call === saveCalls) throw new Error('QuotaExceededError: workout_log');
      const copy = JSON.parse(JSON.stringify(w));
      const idx = logs.findIndex((l) => l.id === w.id);
      if (idx >= 0) logs[idx] = copy;
      else logs.push(copy);
    },
    deleteWorkoutLog: async (id: string) => {
      const before = logs.length;
      logs = logs.filter((l) => l.id !== id);
      return logs.length !== before;
    },
  };
  return diary;
}

function asHub(d: ReturnType<typeof makeFakeDiary>): DiaryHubLike {
  return d as DiaryHubLike;
}

function mkRoutine(id: string, name: string, extra?: Partial<RoutineTemplate>): RoutineTemplate {
  return {
    id,
    name,
    exercises: [
      {
        name: 'Жим штанги лёжа',
        sets: [{ weight: 80, reps: 8, rir: 2 }],
      },
    ],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    weekdays: [0],
    ...extra,
  };
}

const KEY = {
  weight: 'he_weight_log',
  weightArchive: 'he_weight_log_archive',
  reports: 'he_training_reports',
  rir: 'he_rir_calibration',
  mmc: 'he_mmc_log',
  warmup: 'he_warmup_diary',
  cooldown: 'he_cooldown_diary',
  stretch: 'he_stretch_sessions',
  mindset: 'he_mindset_checks',
  mobility: 'he_mobility_checks',
  sleep: 'he_sleep_diary',
  notes: 'he_coach_notes',
  readiness: 'he_readiness_history',
  pl: 'he_pl_checkin',
  latest: 'he_checkin_latest',
};

beforeEach(() => {
  localStorage.clear();
  clearRollbackSnapshot();
  _resetProfileModuleStateForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  clearRollbackSnapshot();
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

describe('diary-backup-v2: sha256 и канонический JSON', () => {
  it('sha256("abc") совпадает с эталоном FIPS 180-4', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('canonicalJson не зависит от порядка ключей', () => {
    expect(canonicalJson({ b: 1, a: { y: 2, x: [1, { d: 4, c: 3 }] } })).toBe(
      '{"a":{"x":[1,{"c":3,"d":4}],"y":2},"b":1}',
    );
  });
});

describe('diary-backup-v2: сборка и валидация', () => {
  it('buildDiaryBackupV2: схема/версия/счётчики/checksum и все разделы без секретов', async () => {
    localStorage.setItem(
      KEY.weight,
      JSON.stringify([
        { date: '2026-12-01', weight: 80.5, waistCm: 82, bodyFat: 15, notes: 'утро' },
        { date: '2026-12-02', weight: 80.1 },
      ]),
    );
    localStorage.setItem(KEY.weightArchive, JSON.stringify([{ date: '2024-01-01', weight: 90 }]));
    localStorage.setItem(KEY.reports, JSON.stringify([{ id: 'r1', date: '2026-12-01', goal: 'bulk' }]));
    localStorage.setItem(
      KEY.rir,
      JSON.stringify([{ date: '2026-12-01', exerciseId: 'bench', plannedRIR: 2, actualRIR: 2 }]),
    );
    localStorage.setItem(
      KEY.mmc,
      JSON.stringify([
        { date: '2026-12-01', exerciseName: 'Жим', setNumber: 1, mmc: 4, pump: 3, jointDiscomfort: 0, energy: 4 },
      ]),
    );
    localStorage.setItem(KEY.warmup, JSON.stringify([{ id: 'w1', date: '2026-12-01', done: true, quality: 4 }]));
    localStorage.setItem(KEY.cooldown, JSON.stringify([{ id: 'c1', date: '2026-12-01', done: true, quality: 5 }]));
    localStorage.setItem(
      KEY.stretch,
      JSON.stringify([{ id: 's1', date: '2026-12-01', focus: 'fullbody', durationMin: 12, done: true, quality: 4 }]),
    );
    localStorage.setItem(
      KEY.mindset,
      JSON.stringify([{ id: 'm1', date: '2026-12-01', confidence: 4, arousal: 3, focus: 5, protocolFollowed: true }]),
    );
    localStorage.setItem(KEY.mobility, JSON.stringify([{ id: 'mb1', date: '2026-12-01', done: true, romScore: 4 }]));
    localStorage.setItem(KEY.sleep, JSON.stringify([{ date: '2026-12-01', hours: 7.5, quality: 4 }]));
    localStorage.setItem(
      KEY.notes,
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'n1',
            title: 'Колено',
            body: 'не грузить',
            createdAt: '2026-12-01T10:00:00.000Z',
            updatedAt: '2026-12-01T10:00:00.000Z',
          },
        ],
      }),
    );
    localStorage.setItem(KEY.readiness, JSON.stringify([{ date: '2026-12-01', recovery: 80, fatigue: 30 }]));
    localStorage.setItem(
      KEY.pl,
      JSON.stringify({ date: '2026-12-01', checkin: { sleepHours: 7 }, verdict: { score: 80 } }),
    );
    localStorage.setItem(KEY.latest, JSON.stringify({ date: '2026-12-01', sleepHours: 7 }));
    // Секреты/токены — не должны попасть в бэкап.
    localStorage.setItem('he_auth_token', 'SECRET_TOKEN_VALUE');
    localStorage.setItem(
      'he_coach_notes_lock',
      JSON.stringify({ version: 1, enabled: true, salt: 'SECRET_SALT', hash: 'SECRET_HASH' }),
    );
    localStorage.setItem('he_openai_key', 'sk-SECRET');

    updateSection('system', { preferredUnits: 'imperial' });

    const workouts = [mkWorkout('w1', '2026-12-01'), mkWorkout('w2', '2026-12-02', 85, 5)];
    const measurements = [mkMeasurement('2026-12-01', 80.5, 82)];

    const backup = await buildDiaryBackupV2({
      workouts,
      measurements,
      appVersion: '9.9.9',
      exportedAt: '2026-12-20T10:00:00.000Z',
      diary: asHub(makeFakeDiary(workouts)),
    });

    expect(backup.schema).toBe('he.diary.backup');
    expect(backup.version).toBe(2);
    expect(backup.appVersion).toBe('9.9.9');
    expect(backup.exportedAt).toBe('2026-12-20T10:00:00.000Z');
    expect(backup.checksum).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(backup.checksum).toBe(`sha256:${sha256Hex(canonicalJson(backup.data))}`);
    expect(backup.counts.workouts).toBe(2);
    expect(backup.counts.sets).toBe(2);
    expect(backup.counts.measurements).toBe(1);
    // 2 активных + 1 архивная запись веса — «все данные».
    expect(backup.counts.weightLog).toBe(3);
    expect(backup.data.reports).toHaveLength(1);
    expect(backup.data.rirCalibration).toHaveLength(1);
    expect(backup.data.mmc).toHaveLength(1);
    expect(backup.data.warmupDiary).toHaveLength(1);
    expect(backup.data.cooldownDiary).toHaveLength(1);
    expect(backup.data.stretchSessions).toHaveLength(1);
    expect(backup.data.mindsetChecks).toHaveLength(1);
    expect(backup.data.mobilityChecks).toHaveLength(1);
    expect(backup.data.sleepDiary).toHaveLength(1);
    expect(backup.data.notes).toHaveLength(1);
    expect(backup.data.checkins.readinessHistory).toHaveLength(1);
    expect(backup.data.checkins.plCheckin).toBeTruthy();
    expect(backup.data.checkins.latest).toBeTruthy();
    expect(backup.data.settings.preferredUnits).toBe('imperial');

    const json = JSON.stringify(backup);
    expect(json).not.toContain('SECRET_TOKEN_VALUE');
    expect(json).not.toContain('SECRET_SALT');
    expect(json).not.toContain('SECRET_HASH');
    expect(json).not.toContain('sk-SECRET');

    // Вид из JSON (как после сериализации) валидируется и даёт тот же checksum.
    const parsed = JSON.parse(json);
    const v = validateDiaryBackupV2(parsed);
    expect(v.ok).toBe(true);
    expect(v.kind).toBe('v2');
    expect(v.incomplete).toBe(false);
    expect(v.backup?.checksum).toBe(backup.checksum);
    expect(v.backup?.data.workouts).toHaveLength(2);
  });

  it('validateDiaryBackupV2: подмена данных ломает checksum, битые типы отклоняются', () => {
    const backup = createDiaryBackupV2FromData(
      { workouts: [mkWorkout('w1', '2026-12-01')] },
      { appVersion: '1.0.0', exportedAt: '2026-12-20T10:00:00.000Z' },
    );
    const parsed = JSON.parse(JSON.stringify(backup));
    parsed.data.workouts[0].notes = 'подменено';
    const tampered = validateDiaryBackupV2(parsed);
    expect(tampered.ok).toBe(false);
    expect(tampered.errors.join(' ')).toContain('Контрольная сумма');

    const badShape = validateDiaryBackupV2({
      schema: 'he.diary.backup',
      version: 2,
      checksum: backup.checksum,
      data: { workouts: 'not-array' },
    });
    expect(badShape.ok).toBe(false);
    expect(badShape.errors.join(' ')).toMatch(/workouts/);

    expect(validateDiaryBackupV2({ hello: 'world' }).ok).toBe(false);
    expect(validateDiaryBackupV2('{битый').ok).toBe(false);
  });

  it('v1 читается как неполный: сообщает отсутствующие разделы и импортируется', async () => {
    const v1 = {
      version: 1,
      date: '2026-06-01T10:00:00.000Z',
      workouts: [mkWorkout('old1', '2026-06-01')],
      measurements: [mkMeasurement('2026-06-01', 80, 82)],
      reports: [],
      rirCalibration: null,
      mmc: [],
      warmupDiary: [{ date: '2026-06-01', done: true, quality: 4 }],
      cooldownDiary: [],
      stretchSessions: [],
      mindsetChecks: [],
      mobilityChecks: [],
    };
    const v = validateDiaryBackupV2(v1);
    expect(v.ok).toBe(true);
    expect(v.kind).toBe('v1');
    expect(v.incomplete).toBe(true);
    expect(v.missing).toEqual(expect.arrayContaining(['weightLog', 'sleepDiary', 'notes', 'checkins', 'settings']));
    expect(v.warnings.join(' ')).toContain('неполный');
    expect(v.backup?.data.workouts).toHaveLength(1);
    expect(v.backup?.data.warmupDiary).toHaveLength(1);

    const diary = makeFakeDiary([]);
    const plan = await planDiaryImport(v, { strategy: 'missing', currentWorkouts: [], diary: asHub(diary) });
    expect(plan.valid).toBe(true);
    expect(plan.kind).toBe('v1');
    expect(plan.incomplete).toBe(true);
    expect(plan.sections.workouts.added).toBe(1);
    expect(plan.sections.warmupDiary.added).toBe(1);

    const res = await applyDiaryImport(plan, { diary: asHub(diary) });
    expect(res.ok).toBe(true);
    expect(diary.logs()).toHaveLength(1);
    expect(loadWarmupLog()).toHaveLength(1);
    expect(hasRollbackSnapshot()).toBe(true);

    const rb = await rollbackDiaryImport({ diary: asHub(diary) });
    expect(rb.ok).toBe(true);
    expect(diary.logs()).toHaveLength(0);
    expect(loadWarmupLog()).toHaveLength(0);
    expect(hasRollbackSnapshot()).toBe(false);
  });
});

describe('diary-backup-v2: dry-run, применение и откат', () => {
  const seedExisting = () => {
    localStorage.setItem(KEY.weight, JSON.stringify([{ date: '2026-12-01', weight: 75, waistCm: 80, bodyFat: 18 }]));
    localStorage.setItem(KEY.warmup, JSON.stringify([{ id: 'wu_old', date: '2026-12-01', done: false, quality: 2 }]));
    upsertWarmupLog({ date: '2026-12-01', done: false, quality: 2 });
  };

  const seedIncoming = () => {
    const w1 = mkWorkout('w1', '2026-12-01', 82, 8, { split: 'Верх (новый)', notes: 'обновлено' });
    const w2 = mkWorkout('w2', '2026-12-03', 90, 5, { split: 'Низ' });
    const mExisting = mkMeasurement('2026-12-01', 80, 90);
    const mNew = mkMeasurement('2026-12-04', 80, 88);
    const backup = createDiaryBackupV2FromData(
      {
        workouts: [w1, w2],
        measurements: [mExisting, mNew],
        weightLog: [
          { date: '2026-12-04', weight: 80, bodyFat: 15, waistCm: 88 },
          { date: '2026-12-01', weight: 80, bodyFat: 15, waistCm: 90 },
        ],
        warmupDiary: [
          { id: 'wu1', date: '2026-12-01', done: true, quality: 5 },
          { id: 'wu2', date: '2026-12-02', done: true, quality: 4 },
        ],
        sleepDiary: [{ date: '2026-12-02', hours: 7.5, quality: 4 }],
        reports: [{ id: 'rep1', date: '2026-12-02', goal: 'bulk' }],
        rirCalibration: [{ date: '2026-12-02', exerciseId: 'bench', plannedRIR: 2, actualRIR: 2 }],
        mmc: [
          { date: '2026-12-02', exerciseId: 'bench_press', exerciseName: 'Жим', setNumber: 1, mmc: 4, pump: 3, jointDiscomfort: 0, energy: 4 },
        ],
        notes: [
          {
            id: 'note1',
            title: 'Заметка',
            body: 'текст',
            athleteId: null,
            week: null,
            pinned: false,
            dueAt: null,
            priority: 'normal',
            createdAt: '2026-12-02T10:00:00.000Z',
            updatedAt: '2026-12-02T10:00:00.000Z',
          },
        ],
        checkins: {
          readinessHistory: [{ date: '2026-12-02', recovery: 75, fatigue: 35 }],
          plCheckin: null,
          latest: null,
        },
        settings: { preferredUnits: 'imperial' },
      },
      { appVersion: '3.0.5', exportedAt: '2026-12-20T10:00:00.000Z' },
    );
    return { backup, w1, w2 };
  };

  it('planDiaryImport: dry-run считает added/updated/skipped/conflicts и ничего не меняет', async () => {
    seedExisting();
    const diary = makeFakeDiary([mkWorkout('w1', '2026-12-01', 78, 8, { split: 'Верх' })]);
    const { backup } = seedIncoming();
    const beforeWeight = localStorage.getItem(KEY.weight);
    const beforeWarmup = localStorage.getItem(KEY.warmup);
    const beforeLogs = JSON.stringify(diary.logs());

    const plan = await planDiaryImport(backup, {
      strategy: 'missing',
      currentWorkouts: diary.logs(),
      diary: asHub(diary),
    });
    expect(plan.valid).toBe(true);
    expect(plan.sections.workouts).toMatchObject({ added: 1, updated: 0, conflicts: 1, skipped: 1 });
    expect(plan.sections.weightLog).toMatchObject({ added: 1, updated: 0, conflicts: 1, skipped: 1 });
    expect(plan.sections.measurements).toMatchObject({ added: 1, conflicts: 1, updated: 0 });
    expect(plan.sections.warmupDiary).toMatchObject({ added: 1, conflicts: 1, updated: 0, skipped: 1 });
    expect(plan.sections.sleepDiary.added).toBe(1);
    expect(plan.sections.notes.added).toBe(1);
    expect(plan.sections.settings).toMatchObject({ added: 0, updated: 0, conflicts: 1, skipped: 1 });
    expect(plan.counts.added).toBeGreaterThan(0);
    expect(plan.counts.conflicts).toBeGreaterThan(0);
    expect(plan.counts.updated).toBe(0);

    // dry-run ничего не записал
    expect(localStorage.getItem(KEY.weight)).toBe(beforeWeight);
    expect(localStorage.getItem(KEY.warmup)).toBe(beforeWarmup);
    expect(JSON.stringify(diary.logs())).toBe(beforeLogs);
    expect(getProfileUnits()).toBe('metric');
    expect(localStorage.getItem(KEY.sleep)).toBeNull();
    expect(loadWarmupLog()).toHaveLength(1);
  });

  it('overwrite: apply через слои, затем rollback возвращает всё как было', async () => {
    seedExisting();
    upsertWarmupLog({ date: '2026-12-01', done: false, quality: 2 });
    localStorage.setItem(KEY.sleep, JSON.stringify([{ date: '2026-11-01', hours: 6, quality: 2 }]));
    localStorage.setItem(KEY.reports, JSON.stringify([{ id: 'old_rep', date: '2026-11-01', goal: 'cut' }]));
    localStorage.setItem(KEY.readiness, JSON.stringify([{ date: '2026-11-01', recovery: 50, fatigue: 60 }]));
    localStorage.setItem(
      KEY.notes,
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'old_note',
            title: 'Старая',
            body: 'old',
            createdAt: '2026-11-01T10:00:00.000Z',
            updatedAt: '2026-11-01T10:00:00.000Z',
          },
        ],
      }),
    );

    const diary = makeFakeDiary([mkWorkout('w1', '2026-12-01', 78, 8, { split: 'Верх' })]);
    const { backup, w1, w2 } = seedIncoming();

    const before = {
      weight: localStorage.getItem(KEY.weight),
      warmup: localStorage.getItem(KEY.warmup),
      sleep: localStorage.getItem(KEY.sleep),
      reports: localStorage.getItem(KEY.reports),
      readiness: localStorage.getItem(KEY.readiness),
      notes: localStorage.getItem(KEY.notes),
      workouts: JSON.stringify(diary.logs()),
      units: getProfileUnits(),
    };

    const plan = await planDiaryImport(backup, {
      strategy: 'overwrite',
      currentWorkouts: diary.logs(),
      diary: asHub(diary),
    });
    expect(plan.sections.workouts).toMatchObject({ added: 1, updated: 1, conflicts: 1 });
    expect(plan.sections.settings).toMatchObject({ updated: 1, conflicts: 1 });
    expect(plan.counts.updated).toBeGreaterThan(0);

    const res = await applyDiaryImport(plan, { diary: asHub(diary) });
    expect(res.ok).toBe(true);
    expect(res.applied.added).toBe(plan.counts.added);
    expect(res.applied.updated).toBe(plan.counts.updated);
    expect(hasRollbackSnapshot()).toBe(true);

    // тренировки: w1 обновлена, w2 добавлена
    const logs = diary.logs();
    expect(logs).toHaveLength(2);
    expect(logs.find((w) => w.id === 'w1')?.split).toBe('Верх (новый)');
    expect(logs.find((w) => w.id === 'w1')?.notes).toBe('обновлено');
    expect(logs.find((w) => w.id === w2.id)?.date).toBe('2026-12-03');

    // вес/замеры: 01-е обновлено, 04-е добавлено
    const wl = getWeightLog();
    expect(wl.find((e) => e.date === '2026-12-01')?.waistCm).toBe(90);
    expect(wl.find((e) => e.date === '2026-12-04')?.weight).toBe(80);
    // практики
    expect(loadWarmupLog().find((e) => e.date === '2026-12-01')?.quality).toBe(5);
    expect(loadWarmupLog().find((e) => e.date === '2026-12-02')?.done).toBe(true);
    expect(loadCooldownLog()).toHaveLength(0);
    expect(loadStretchLog()).toHaveLength(0);
    expect(loadCheckins()).toHaveLength(0);
    expect(loadMobilityCheckins()).toHaveLength(0);
    expect(loadMMCLog()).toHaveLength(1);
    // сон/отчёты/rir/заметки/чек-ины
    const sleep = JSON.parse(localStorage.getItem(KEY.sleep) || '[]');
    expect(sleep.some((e: any) => e.date === '2026-12-02')).toBe(true);
    expect(sleep.some((e: any) => e.date === '2026-11-01')).toBe(true);
    const reports = JSON.parse(localStorage.getItem(KEY.reports) || '[]');
    expect(reports.map((r: any) => r.id).sort()).toEqual(['old_rep', 'rep1']);
    expect(JSON.parse(localStorage.getItem(KEY.rir) || '[]')).toHaveLength(1);
    const notes = readCoachNotes(localStorage as any).items;
    expect(notes.map((n) => n.id).sort()).toEqual(['note1', 'old_note']);
    const ready = JSON.parse(localStorage.getItem(KEY.readiness) || '[]');
    expect(ready.some((e: any) => e.date === '2026-12-02')).toBe(true);
    expect(getProfileUnits()).toBe('imperial');

    // Откат
    const rb = await rollbackDiaryImport({ diary: asHub(diary) });
    expect(rb.ok).toBe(true);
    expect(JSON.stringify(diary.logs())).toBe(before.workouts);
    expect(localStorage.getItem(KEY.weight)).toBe(before.weight);
    expect(localStorage.getItem(KEY.warmup)).toBe(before.warmup);
    expect(localStorage.getItem(KEY.sleep)).toBe(before.sleep);
    expect(localStorage.getItem(KEY.reports)).toBe(before.reports);
    expect(localStorage.getItem(KEY.readiness)).toBe(before.readiness);
    expect(localStorage.getItem(KEY.notes)).toBe(before.notes);
    expect(getProfileUnits()).toBe(before.units);
    expect(hasRollbackSnapshot()).toBe(false);
  });

  it('ошибка записи тренировки → авто-откат уже записанного, ok=false', async () => {
    const diary = makeFakeDiary([]);
    diary.failSaveOnCall(2);
    const backup = createDiaryBackupV2FromData({
      workouts: [mkWorkout('n1', '2026-12-01'), mkWorkout('n2', '2026-12-02')],
    });
    const plan = await planDiaryImport(backup, { strategy: 'missing', currentWorkouts: [], diary: asHub(diary) });
    const res = await applyDiaryImport(plan, { diary: asHub(diary) });
    expect(res.ok).toBe(false);
    expect(res.rolledBack).toBe(true);
    expect(res.error).toMatch(/QuotaExceeded/);
    expect(diary.logs()).toHaveLength(0);
    expect(res.applied).toEqual({ added: 0, updated: 0 });
  });

  it('тихая quota-ошибка слоя практик ловится проверкой чтения → откат тренировки, ok=false', async () => {
    const diary = makeFakeDiary([]);
    const backup = createDiaryBackupV2FromData({
      workouts: [mkWorkout('n1', '2026-12-01')],
      warmupDiary: [{ id: 'wu1', date: '2026-12-02', done: true, quality: 4 }],
    });
    const plan = await planDiaryImport(backup, { strategy: 'missing', currentWorkouts: [], diary: asHub(diary) });
    const origSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage as any, 'setItem').mockImplementation((...args: unknown[]) => {
      const [k, v] = args as [string, string];
      if (k === KEY.warmup) throw new Error('QuotaExceededError');
      return origSet(k, v);
    });
    try {
      const res = await applyDiaryImport(plan, { diary: asHub(diary) });
      expect(res.ok).toBe(false);
      expect(res.rolledBack).toBe(true);
      expect(res.error).toMatch(/Разминка не сохранилась/);
      expect(diary.logs()).toHaveLength(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('apply без изменений (всё уже есть) не создаёт снимок и возвращает ok', async () => {
    const diary = makeFakeDiary([mkWorkout('w1', '2026-12-01')]);
    const backup = createDiaryBackupV2FromData({ workouts: [mkWorkout('w1', '2026-12-01')] });
    const plan = await planDiaryImport(backup, {
      strategy: 'missing',
      currentWorkouts: diary.logs(),
      diary: asHub(diary),
    });
    expect(plan.counts.added + plan.counts.updated).toBe(0);
    const res = await applyDiaryImport(plan, { diary: asHub(diary) });
    expect(res.ok).toBe(true);
    expect(res.message).toContain('уже есть');
    expect(hasRollbackSnapshot()).toBe(false);
  });
});

describe('diary-backup-v2: ZIP', () => {
  it('содержит manifest.json, backup.json, CSV-таблицы и README.txt', async () => {
    localStorage.setItem(KEY.weight, JSON.stringify([{ date: '2026-12-01', weight: 80.5, waistCm: 82 }]));
    localStorage.setItem(KEY.warmup, JSON.stringify([{ id: 'w1', date: '2026-12-01', done: true, quality: 4 }]));
    localStorage.setItem(KEY.sleep, JSON.stringify([{ date: '2026-12-01', hours: 7.5, quality: 4 }]));
    const workouts = [mkWorkout('w1', '2026-12-01', 80, 8, { notes: 'заметка, "кавычки"' })];
    const backup = createDiaryBackupV2FromData(
      {
        workouts,
        measurements: [mkMeasurement('2026-12-01', 80.5, 82)],
        weightLog: [{ date: '2026-12-01', weight: 80.5, waistCm: 82 }],
        warmupDiary: [{ id: 'w1', date: '2026-12-01', done: true, quality: 4 }],
        sleepDiary: [{ date: '2026-12-01', hours: 7.5, quality: 4 }],
      },
      { appVersion: '3.0.5', exportedAt: '2026-12-20T10:00:00.000Z' },
    );
    const zip = await buildDiaryZipV2({ backup });
    expect(zip.filename).toMatch(/^diary_full_\d{4}-\d{2}-\d{2}\.zip$/);
    expect(zip.bytes).toBeInstanceOf(Uint8Array);
    expect(zip.bytes.length).toBeGreaterThan(100);

    const files = unzipSync(zip.bytes);
    const names = Object.keys(files).sort();
    expect(names).toEqual(
      expect.arrayContaining([
        'README.txt',
        'backup.json',
        'manifest.json',
        'measurements.csv',
        'practices.csv',
        'sets.csv',
        'weight.csv',
        'workouts.csv',
      ]),
    );

    const manifest = JSON.parse(strFromU8(files['manifest.json']));
    expect(manifest.schema).toBe('he.diary.zip');
    expect(manifest.version).toBe(2);
    expect(manifest.backup.checksum).toBe(backup.checksum);
    expect(manifest.units.weight).toBe('kg');
    expect(manifest.files.map((f: any) => f.path)).toEqual(expect.arrayContaining(['sets.csv', 'README.txt']));

    const backupJson = JSON.parse(strFromU8(files['backup.json']));
    expect(backupJson.schema).toBe('he.diary.backup');
    expect(backupJson.version).toBe(2);
    expect(backupJson.data.workouts).toHaveLength(1);
    expect(validateDiaryBackupV2(backupJson).ok).toBe(true);

    const setsCsv = strFromU8(files['sets.csv']).replace(/^\uFEFF/, '');
    expect(setsCsv.split('\n')[0]).toBe(
      'date,workoutId,workoutName,durationMin,workoutNotes,exercise,setOrder,weightKg,reps,rpe,rir,setType,isWarmup,setNotes,isPR',
    );
    expect(setsCsv).toContain('2026-12-01');
    expect(setsCsv).toContain('Жим штанги лёжа');

    const workoutsCsv = strFromU8(files['workouts.csv']).replace(/^\uFEFF/, '');
    expect(workoutsCsv.split('\n')[0]).toBe(
      'date,workoutId,workoutName,durationMin,notes,exercises,sets,volumeKg,overallRPE,recoveryBefore',
    );

    const weightCsv = strFromU8(files['weight.csv']);
    expect(weightCsv).toContain('date,weight_kg,body_fat_pct');
    expect(weightCsv).toContain('2026-12-01,80.5');

    const measurementsCsv = strFromU8(files['measurements.csv']);
    expect(measurementsCsv).toContain('date,weightKg,bodyFatPercent');
    expect(measurementsCsv).toContain('2026-12-01,80.5,15');

    const practicesCsv = strFromU8(files['practices.csv']);
    expect(practicesCsv).toContain('kind,date,done,quality,score,minutes,note');
    expect(practicesCsv).toContain('warmup,2026-12-01,1,4');
    expect(practicesCsv).toContain('sleep,2026-12-01');

    const readme = strFromU8(files['README.txt']);
    expect(readme).toContain('he.diary.backup');
    expect(readme).toContain('kg');
    expect(readme).toContain('RIR');
    expect(readme).toContain('sha256:');
  });
});

describe('diary-backup-v2: шаблоны рутин (he_routine_templates_v1)', () => {
  it('collectDiaryData: нормализует рутины из he_routine_templates_v1, считает их и держит лимит 50', async () => {
    localStorage.setItem(
      ROUTINE_TEMPLATES_KEY,
      JSON.stringify([
        {
          id: 'rt_1',
          name: '  Верх   A  ',
          exercises: [
            {
              name: '  Жим   лёжа ',
              sets: [{ weight: '80,5', reps: '8', rir: 2 }, { reps: '' }],
            },
          ],
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-02T10:00:00.000Z',
          weekdays: [2, 0, 2, 9, 'x'],
        },
        { id: '', name: 'без id' },
        { id: 'rt_1', name: 'дубль id' },
        mkRoutine('rt_2', 'Низ', { weekdays: [4], exercises: [] }),
      ]),
    );

    const data = await collectDiaryData({ workouts: [], measurements: [], weightLog: [], reports: [] });
    expect(data.routineTemplates).toHaveLength(2);
    expect(data.routineTemplates[0].id).toBe('rt_1');
    expect(data.routineTemplates[0].name).toBe('Верх A');
    expect(data.routineTemplates[0].weekdays).toEqual([0, 2]);
    expect(data.routineTemplates[0].exercises).toHaveLength(1);
    expect(data.routineTemplates[0].exercises[0].name).toBe('Жим лёжа');
    expect(data.routineTemplates[0].exercises[0].sets).toEqual([{ weight: 80.5, reps: 8, rir: 2 }]);
    expect(data.routineTemplates[1]).toMatchObject({ id: 'rt_2', name: 'Низ', weekdays: [4] });
    expect(countDiaryData(data).routineTemplates).toBe(2);

    const backup = createDiaryBackupV2FromData(data);
    expect(backup.counts.routineTemplates).toBe(2);
    expect(backup.data.routineTemplates).toHaveLength(2);

    const many = Array.from({ length: 60 }, (_, i) => mkRoutine(`rt_many_${i}`, `Рутина ${i}`));
    localStorage.setItem(ROUTINE_TEMPLATES_KEY, JSON.stringify(many));
    const capped = await collectDiaryData({ workouts: [], measurements: [], weightLog: [], reports: [] });
    expect(capped.routineTemplates).toHaveLength(50);
  });

  it('backup v2: сборка → parse/validate → импорт в пустое хранилище → повторный импорт пропускает дубли', async () => {
    localStorage.setItem(ROUTINE_TEMPLATES_KEY, JSON.stringify([mkRoutine('rt_1', 'Верх A', { weekdays: [0, 3] })]));

    const built = await buildDiaryBackupV2({
      workouts: [],
      measurements: [],
      weightLog: [],
      reports: [],
      diary: asHub(makeFakeDiary([])),
    });
    expect(built.data.routineTemplates).toHaveLength(1);
    expect(built.counts.routineTemplates).toBe(1);

    const raw = JSON.parse(JSON.stringify(built));
    const v = validateDiaryBackupV2(raw);
    expect(v.ok).toBe(true);
    expect(v.backup?.data.routineTemplates).toHaveLength(1);
    expect(v.backup?.data.routineTemplates[0].id).toBe('rt_1');

    localStorage.removeItem(ROUTINE_TEMPLATES_KEY);
    const diary = makeFakeDiary([]);
    const plan = await planDiaryImport(raw, { strategy: 'missing', currentWorkouts: [], diary: asHub(diary) });
    expect(plan.valid).toBe(true);
    expect(plan.sections.routineTemplates).toMatchObject({ added: 1, updated: 0, skipped: 0, conflicts: 0 });
    expect(localStorage.getItem(ROUTINE_TEMPLATES_KEY)).toBeNull();

    const res = await applyDiaryImport(plan, { diary: asHub(diary) });
    expect(res.ok).toBe(true);
    expect(res.appliedSections?.routineTemplates).toEqual({ added: 1, updated: 0 });
    const stored = JSON.parse(localStorage.getItem(ROUTINE_TEMPLATES_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ id: 'rt_1', name: 'Верх A', weekdays: [0, 3] });
    expect(stored[0].exercises[0].sets).toEqual([{ weight: 80, reps: 8, rir: 2 }]);

    const plan2 = await planDiaryImport(raw, { strategy: 'missing', currentWorkouts: [], diary: asHub(diary) });
    expect(plan2.sections.routineTemplates).toMatchObject({ added: 0, updated: 0, skipped: 1, conflicts: 0 });
    expect(plan2.counts.added + plan2.counts.updated).toBe(0);
    const res2 = await applyDiaryImport(plan2, { diary: asHub(diary) });
    expect(res2.ok).toBe(true);
    expect(res2.message).toContain('уже есть');
    expect(JSON.parse(localStorage.getItem(ROUTINE_TEMPLATES_KEY) || '[]')).toHaveLength(1);
  });

  it('rollback: отсутствие he_routine_templates_v1 до импорта → ключ удаляется', async () => {
    const backup = createDiaryBackupV2FromData({ routineTemplates: [mkRoutine('rt_new', 'Новая')] });
    const diary = makeFakeDiary([]);
    expect(localStorage.getItem(ROUTINE_TEMPLATES_KEY)).toBeNull();

    const plan = await planDiaryImport(backup, { strategy: 'missing', currentWorkouts: [], diary: asHub(diary) });
    expect(plan.valid).toBe(true);
    expect(plan.sections.routineTemplates).toMatchObject({ added: 1, updated: 0 });
    const res = await applyDiaryImport(plan, { diary: asHub(diary) });
    expect(res.ok).toBe(true);
    expect(hasRollbackSnapshot()).toBe(true);
    expect(JSON.parse(localStorage.getItem(ROUTINE_TEMPLATES_KEY) || '[]').map((t: any) => t.id)).toEqual(['rt_new']);

    const rb = await rollbackDiaryImport({ diary: asHub(diary) });
    expect(rb.ok).toBe(true);
    expect(localStorage.getItem(ROUTINE_TEMPLATES_KEY)).toBeNull();
    expect(hasRollbackSnapshot()).toBe(false);
  });

  it('rollback: восстанавливает прежнее значение he_routine_templates_v1 после overwrite-импорта', async () => {
    const previousRaw = JSON.stringify([mkRoutine('rt_old', 'Старая', { weekdays: [1] })]);
    localStorage.setItem(ROUTINE_TEMPLATES_KEY, previousRaw);
    const diary = makeFakeDiary([]);
    const backup = createDiaryBackupV2FromData({
      routineTemplates: [mkRoutine('rt_old', 'Старая (обновлено)', { weekdays: [1, 2] }), mkRoutine('rt_new', 'Новая')],
    });

    const plan = await planDiaryImport(backup, { strategy: 'overwrite', currentWorkouts: [], diary: asHub(diary) });
    expect(plan.sections.routineTemplates).toMatchObject({ added: 1, updated: 1, conflicts: 1, skipped: 0 });

    const res = await applyDiaryImport(plan, { diary: asHub(diary) });
    expect(res.ok).toBe(true);
    const after = JSON.parse(localStorage.getItem(ROUTINE_TEMPLATES_KEY) || '[]');
    expect(after.map((t: any) => t.id).sort()).toEqual(['rt_new', 'rt_old']);
    expect(after.find((t: any) => t.id === 'rt_old')?.name).toBe('Старая (обновлено)');

    const rb = await rollbackDiaryImport({ diary: asHub(diary) });
    expect(rb.ok).toBe(true);
    expect(localStorage.getItem(ROUTINE_TEMPLATES_KEY)).toBe(previousRaw);
  });

  it('битый he_routine_templates_v1 и мусорные записи не роняют collect/import', async () => {
    const brokenValues = [
      '{oops',
      JSON.stringify({ not: 'array' }),
      JSON.stringify([null, 42, 'x', { name: 'без id' }, { id: 123 }]),
    ];
    for (const broken of brokenValues) {
      localStorage.setItem(ROUTINE_TEMPLATES_KEY, broken);
      const data = await collectDiaryData({ workouts: [], measurements: [], weightLog: [], reports: [] });
      expect(data.routineTemplates).toEqual([]);
      expect(countDiaryData(data).routineTemplates).toBe(0);
    }

    localStorage.setItem(ROUTINE_TEMPLATES_KEY, '{oops');
    const backup = createDiaryBackupV2FromData({ routineTemplates: [mkRoutine('rt_ok', 'Ок')] });
    const diary = makeFakeDiary([]);
    const plan = await planDiaryImport(backup, { strategy: 'missing', currentWorkouts: [], diary: asHub(diary) });
    expect(plan.valid).toBe(true);
    expect(plan.sections.routineTemplates).toMatchObject({ added: 1, updated: 0, skipped: 0, conflicts: 0 });
    const res = await applyDiaryImport(plan, { diary: asHub(diary) });
    expect(res.ok).toBe(true);
    expect(JSON.parse(localStorage.getItem(ROUTINE_TEMPLATES_KEY) || '[]').map((t: any) => t.id)).toEqual(['rt_ok']);

    const data = {
      workouts: [],
      routineTemplates: [
        { id: '' },
        null,
        'x',
        { id: 'rt_bad', name: '  Битый   шаблон ', weekdays: [9, 1], exercises: 'nope' },
      ],
    };
    const withGarbage = {
      schema: 'he.diary.backup',
      version: 2,
      appVersion: '1.0.0',
      exportedAt: '2026-12-20T10:00:00.000Z',
      checksum: `sha256:${sha256Hex(canonicalJson(data))}`,
      counts: {
        workouts: 0,
        sets: 0,
        measurements: 0,
        weightLog: 0,
        reports: 0,
        rirCalibration: 0,
        mmc: 0,
        warmupDiary: 0,
        cooldownDiary: 0,
        stretchSessions: 0,
        mindsetChecks: 0,
        mobilityChecks: 0,
        sleepDiary: 0,
        notes: 0,
        checkins: 0,
        routineTemplates: 4,
      },
      data,
    };
    const v = validateDiaryBackupV2(withGarbage);
    expect(v.ok).toBe(true);
    expect(v.backup?.data.routineTemplates).toHaveLength(1);
    expect(v.backup?.data.routineTemplates[0]).toMatchObject({
      id: 'rt_bad',
      name: 'Битый шаблон',
      weekdays: [1],
      exercises: [],
    });
  });

  it('старый v2-бэкап без routineTemplates импортируется без ошибок и не трогает рутины', async () => {
    const existingRaw = JSON.stringify([mkRoutine('rt_existing', 'Существующая')]);
    localStorage.setItem(ROUTINE_TEMPLATES_KEY, existingRaw);

    const current = createDiaryBackupV2FromData({ workouts: [mkWorkout('w_legacy', '2026-12-01')] });
    const legacy: any = JSON.parse(JSON.stringify(current));
    delete legacy.data.routineTemplates;
    legacy.checksum = `sha256:${sha256Hex(canonicalJson(legacy.data))}`;

    const v = validateDiaryBackupV2(legacy);
    expect(v.ok).toBe(true);
    expect(v.kind).toBe('v2');
    expect(v.backup?.data.routineTemplates).toEqual([]);
    expect(v.warnings.join(' ')).toContain('routineTemplates');

    const diary = makeFakeDiary([]);
    const plan = await planDiaryImport(legacy, { strategy: 'missing', currentWorkouts: [], diary: asHub(diary) });
    expect(plan.valid).toBe(true);
    expect(plan.sections.workouts.added).toBe(1);
    expect(plan.sections.routineTemplates).toMatchObject({ added: 0, updated: 0, skipped: 0, conflicts: 0 });

    const res = await applyDiaryImport(plan, { diary: asHub(diary) });
    expect(res.ok).toBe(true);
    expect(diary.logs()).toHaveLength(1);
    expect(localStorage.getItem(ROUTINE_TEMPLATES_KEY)).toBe(existingRaw);
  });

  it('ZIP: README и manifest упоминают рутины, counts включают routineTemplates', async () => {
    const backup = createDiaryBackupV2FromData(
      { routineTemplates: [mkRoutine('rt_zip', 'Зип')] },
      { appVersion: '3.0.5', exportedAt: '2026-12-20T10:00:00.000Z' },
    );
    const zip = await buildDiaryZipV2({ backup });
    const files = unzipSync(zip.bytes);
    const manifest = JSON.parse(strFromU8(files['manifest.json']));
    expect(manifest.backup.counts.routineTemplates).toBe(1);
    expect(manifest.files.find((f: any) => f.path === 'backup.json').description).toContain('рутины');
    const readme = strFromU8(files['README.txt']);
    expect(readme).toContain('data.routineTemplates');
    const backupJson = JSON.parse(strFromU8(files['backup.json']));
    expect(backupJson.data.routineTemplates).toHaveLength(1);
    expect(backupJson.data.routineTemplates[0].id).toBe('rt_zip');
  });

  it('лимит 50 рутин: свободные слоты занимаются, лишние новые уходят в конфликты с предупреждением (без ложного отката)', async () => {
    const existing = Array.from({ length: 49 }, (_, i) => mkRoutine(`loc_${i}`, `Локальная ${i}`));
    localStorage.setItem(ROUTINE_TEMPLATES_KEY, JSON.stringify(existing));
    const backup = createDiaryBackupV2FromData({
      routineTemplates: [mkRoutine('inc_1', 'Новая 1'), mkRoutine('inc_2', 'Новая 2')],
    });
    const diary = makeFakeDiary([]);
    const plan = await planDiaryImport(backup, { strategy: 'missing', currentWorkouts: [], diary: asHub(diary) });
    expect(plan.valid).toBe(true);
    expect(plan.sections.routineTemplates).toMatchObject({ added: 1, updated: 0, conflicts: 1 });
    expect(plan.warnings.join(' ')).toContain('Лимит 50 рутин');
    const res = await applyDiaryImport(plan, { diary: asHub(diary) });
    expect(res.ok, String(res.error || '')).toBe(true);
    const stored = JSON.parse(localStorage.getItem(ROUTINE_TEMPLATES_KEY) || '[]');
    expect(stored).toHaveLength(50);
    const ids = stored.map((t: any) => t.id);
    expect(ids).toContain('inc_1');
    expect(ids).not.toContain('inc_2');
  });

  it('лимит 50 рутин: при 50 локальных новых не применяем, импорт не падает с ложной ошибкой', async () => {
    const existing = Array.from({ length: 50 }, (_, i) => mkRoutine(`loc_${i}`, `Локальная ${i}`));
    localStorage.setItem(ROUTINE_TEMPLATES_KEY, JSON.stringify(existing));
    const backup = createDiaryBackupV2FromData({ routineTemplates: [mkRoutine('inc_x', 'Новая X')] });
    const diary = makeFakeDiary([]);
    const plan = await planDiaryImport(backup, { strategy: 'missing', currentWorkouts: [], diary: asHub(diary) });
    expect(plan.valid).toBe(true);
    expect(plan.sections.routineTemplates).toMatchObject({ added: 0, updated: 0, conflicts: 1 });
    expect(plan.warnings.join(' ')).toContain('Лимит 50 рутин');
    const res = await applyDiaryImport(plan, { diary: asHub(diary) });
    expect(res.ok).toBe(true);
    const stored = JSON.parse(localStorage.getItem(ROUTINE_TEMPLATES_KEY) || '[]');
    expect(stored).toHaveLength(50);
    expect(stored.map((t: any) => t.id)).not.toContain('inc_x');
  });
});

// Ссылка на TODAY, чтобы дата-константа не выглядела мёртвой (в сценариях даты фиксированные).
void TODAY;
