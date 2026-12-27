import { describe, expect, it, vi } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { evaluateArmClosedLoop, applyArmClosedLoopDecision } from '../arm-closed-loop.engine';
import {
  addArmCoachAthlete,
  attachArmPlanToCoach,
  buildArmCoachWorkspaceSummary,
  emptyArmCoachWorkspace,
  exportArmCoachWorkspaceJson,
  importArmCoachWorkspaceJson,
  removeArmCoachAthlete,
  saveArmCoachWorkspace,
  loadArmCoachWorkspace,
  setActiveArmCoachAthlete,
  updateArmCoachAthlete,
} from '../arm-coach-workspace.engine';
import {
  createArmBackup,
  parseArmBackup,
  restoreArmBackup,
  listArmBackupKeys,
  ARM_BACKUP_FORMAT,
} from '../arm-backup.engine';
import {
  parseArmProtocolText,
  protocolTextToCsv,
  parseArmProtocolOcrText,
  importArmProtocolToPlatform,
  armProtocolPreviewLines,
} from '../arm-protocol-import.engine';
import {
  loadArmLivePain,
  saveArmLiveLogToDiary,
  armLivePainSummary,
  absorbArmLiveLogIntoSession,
  dropAbsorbedArmLiveSessions,
  finishArmSessionWithLiveLog,
  ARM_LIVE_PAIN_KEY,
} from '../arm-live-log.engine';
import {
  seedArmFieldsFromMeasurements,
  syncHubFieldsToArmMeasurements,
  clearArmMeasurementKeys,
} from '../arm-measurements-bridge';
import { loadArmMeasurements, clearArmMeasurements } from '../arm-measurements.store';
import { buildArmRuntimePayload } from '../arm-plan-runtime-bridge';
import { loadHubDiarySessions } from '../../hub-diary.engine';
import {
  startSession,
  addExerciseToSession,
  logSet,
  finishSessionWithSave,
  loadSessions,
} from '../../workout-logger.engine';
import { localIsoDate } from '../../../core/local-date';

function mockStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => void map.set(k, String(v)),
  } as Storage;
}

const BASE: any = {
  discipline: 'armwrestling',
  patternId: 'arm_3_full',
  level: 'intermediate',
  goal: 'strength',
  technique: 'balanced',
  weeks: 4,
  daysPerWeek: 3,
  planStartWeek: '2027-01-04',
  workMax: { wrist_flexors: 30, pronators: 22, brachialis: 28, back_pressure: 40, grip_support: 45, core_anchor: 30 },
};

describe('ARM closed-loop engine', () => {
  it('no data → no actions and safe empty decision', () => {
    const plan = finalizeArmPlan(buildArmPlan(BASE), { level: 'intermediate' });
    const d = evaluateArmClosedLoop({ plan, facts: [], checkins: [], week1Iso: '2027-01-04', todayIso: '2027-01-20' });
    expect(d.hasData).toBe(false);
    expect(d.actions).toEqual([]);
    const applied = applyArmClosedLoopDecision(plan, d);
    expect(JSON.stringify(applied.weeks)).toBe(JSON.stringify(plan.weeks));
  });

  it('underperformance week 1 → reduce_volume action next week and apply keeps invariants', () => {
    const plan = finalizeArmPlan(buildArmPlan(BASE), { level: 'intermediate' });
    const wk1 = plan.weeks[0];
    const byMuscle = new Map<string, number>();
    for (const s of wk1.sessions) {
      for (const ex of s.exercises) {
        byMuscle.set(ex.muscle, (byMuscle.get(ex.muscle) || 0) + Number(ex.sets || 0));
      }
    }
    const [targetMuscle, planned] = Array.from(byMuscle.entries()).sort((a, b) => b[1] - a[1])[0];
    expect(planned).toBeGreaterThanOrEqual(3);
    let targetEx: any = null;
    for (const s of wk1.sessions)
      for (const ex of s.exercises) if (ex.muscle === targetMuscle) targetEx = targetEx || ex;
    expect(targetEx).toBeTruthy();
    const facts: any[] = [
      {
        date: '2027-01-05',
        exercises: [{ name: targetEx.name, muscle: targetEx.muscle, sets: [{ weightKg: 10, reps: 5, rir: 3 }] }],
      },
    ];
    const d = evaluateArmClosedLoop({ plan, facts, checkins: [], week1Iso: '2027-01-04', todayIso: '2027-01-12' });
    expect(d.hasData).toBe(true);
    expect(d.latestWeek).toBe(1);
    expect(d.targetWeek).toBe(2);
    expect(d.actions.some((a) => a.kind === 'reduce_volume' && a.muscle === targetMuscle)).toBe(true);
    expect(d.actions.length).toBeLessThanOrEqual(3);
    const next = applyArmClosedLoopDecision(plan, d);
    for (const w of next.weeks)
      for (const s of w.sessions)
        for (const ex of s.exercises) {
          expect(ex.sets).toBe(ex.workSets.length);
          expect(ex.sets).toBeGreaterThanOrEqual(1);
        }
    expect(next.rationale.join(' ')).toContain('Замкнутый цикл');
    expect(next.generationMeta?.appliedRules).toContain('closedLoop');
    // Повторное применение того же решения — no-op (идемпотентность).
    const again = applyArmClosedLoopDecision(next, d);
    expect(JSON.stringify(again.weeks)).toBe(JSON.stringify(next.weeks));
  });

  it('pain check-in adds recovery recommendation without auto-changing sets', () => {
    const plan = finalizeArmPlan(buildArmPlan(BASE), { level: 'intermediate' });
    const d = evaluateArmClosedLoop({
      plan,
      facts: [],
      checkins: [
        { id: 'c1', week: 1, dateIso: '2027-01-05', elbowPain010: 7, energy010: 3 },
        { id: 'c2', week: 2, dateIso: '2027-01-12', elbowPain010: 8, energy010: 2 },
      ],
      week1Iso: '2027-01-04',
      todayIso: '2027-01-20',
    });
    expect(d.painWarn).toBe(true);
    expect(d.actions.some((a) => a.kind === 'recovery' && a.applyable === false)).toBe(true);
    const applied = applyArmClosedLoopDecision(plan, d);
    expect(JSON.stringify(applied.weeks)).toBe(JSON.stringify(plan.weeks));
  });
});

describe('ARM coach workspace', () => {
  it('CRUD athletes/plans, summary, export/import and persistence', () => {
    const plan = finalizeArmPlan(buildArmPlan(BASE), { level: 'intermediate' });
    let ws = emptyArmCoachWorkspace();
    const a1 = addArmCoachAthlete(
      ws,
      { name: 'Иван', note: 'hook', ageYears: 25, level: 'intermediate' },
      '2027-01-01',
    );
    expect(a1.error).toBeUndefined();
    ws = a1.workspace;
    const a2 = addArmCoachAthlete(ws, { name: 'Иван' }, '2027-01-01');
    expect(a2.athlete!.id).not.toBe(a1.athlete!.id);
    ws = updateArmCoachAthlete(a2.workspace, a1.athlete!.id, { note: 'hook/топролл' }, '2027-01-02');
    ws = setActiveArmCoachAthlete(ws, a1.athlete!.id);
    const att = attachArmPlanToCoach(ws, { athleteId: a1.athlete!.id, plan, title: 'План Ивана' }, '2027-01-03');
    expect(att.error).toBeUndefined();
    ws = att.workspace;
    const sum = buildArmCoachWorkspaceSummary(ws);
    expect(sum.athletesCount).toBe(2);
    expect(sum.plansCount).toBe(1);
    expect(sum.athletes.find((x) => x.athlete.id === a1.athlete!.id)!.totalSetsLatest).toBeGreaterThan(0);
    const json = exportArmCoachWorkspaceJson(ws);
    const imp = importArmCoachWorkspaceJson(json);
    expect(imp.ok).toBe(true);
    expect(buildArmCoachWorkspaceSummary(imp.workspace).plansCount).toBe(1);
    const bad = importArmCoachWorkspaceJson('{"format":"nope"}');
    expect(bad.ok).toBe(false);
    const store = mockStorage();
    expect(saveArmCoachWorkspace(ws, store).ok).toBe(true);
    expect(loadArmCoachWorkspace(store).athletes.length).toBe(2);
    const removed = removeArmCoachAthlete(imp.workspace, a1.athlete!.id);
    expect(removed.athletes.length).toBe(1);
    expect(removed.plans.length).toBe(0);
  });
});

describe('ARM backup/restore', () => {
  it('backs up only ARM keys; parse/restore merge and replace are safe', () => {
    const store = mockStorage({
      he_arm_last_plan: '{"weeks":[]}',
      he_arm_checkins_v1: '[]',
      he_arm_consent_v1: '1',
      he_arm_feature_flags_v1: '{}',
      other_track_plan: '{"secret":true}',
      he_pl_runtime: '{"track":"arm","week":1,"days":[]}',
    });
    const { backup, warnings } = createArmBackup(store, { exportedAt: '2027-01-01T00:00:00.000Z' });
    expect(warnings).toEqual([]);
    expect(backup.format).toBe(ARM_BACKUP_FORMAT);
    expect(Object.keys(backup.entries)).toContain('he_arm_last_plan');
    expect(Object.keys(backup.entries)).toContain('he_pl_runtime');
    expect(Object.keys(backup.entries)).not.toContain('other_track_plan');
    expect(listArmBackupKeys(store).length).toBeGreaterThan(0);
    const parsed = parseArmBackup(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    expect(parsed.summary.entriesCount).toBe(Object.keys(backup.entries).length);

    const target = mockStorage({ he_arm_last_plan: '{"old":true}', he_arm_consent_v1: '1', other_track_plan: 'keep' });
    const dry = restoreArmBackup(JSON.stringify(backup), { store: target, dryRun: true });
    expect(dry.ok).toBe(true);
    expect(target.getItem('he_arm_last_plan')).toBe('{"old":true}');
    const merge = restoreArmBackup(JSON.stringify(backup), { store: target, mode: 'merge' });
    expect(merge.ok).toBe(true);
    expect(target.getItem('he_arm_last_plan')).toBe('{"weeks":[]}');
    expect(target.getItem('other_track_plan')).toBe('keep');

    const target2 = mockStorage({ he_arm_old_key: 'x', he_arm_consent_v1: '1', other_track_plan: 'keep' });
    const rep = restoreArmBackup(JSON.stringify(backup), { store: target2, mode: 'replace' });
    expect(rep.ok).toBe(true);
    expect(target2.getItem('he_arm_old_key')).toBeNull();
    expect(target2.getItem('he_arm_consent_v1')).toBe('1');
    expect(target2.getItem('other_track_plan')).toBe('keep');

    expect(parseArmBackup('not json').ok).toBe(false);
    expect(parseArmBackup('{"format":"other","version":1,"entries":{}}').ok).toBe(false);
    const spoof = parseArmBackup(
      JSON.stringify({ format: 'arm-backup', version: 1, entries: { other_key: 'x', he_arm_ok: '1' } }),
    );
    expect(spoof.ok).toBe(true);
    expect(Object.keys(spoof.backup!.entries)).toEqual(['he_arm_ok']);

    // Согласие не экспортируется/не восстанавливается; пустой replace отменяется.
    const withConsent = mockStorage({ he_arm_consent_v1: '1', he_arm_last_plan: '{}' });
    const c = createArmBackup(withConsent);
    expect(Object.keys(c.backup.entries)).not.toContain('he_arm_consent_v1');
    const restoredConsent = restoreArmBackup(JSON.stringify(c.backup), {
      store: mockStorage({ he_arm_consent_v1: '0' }),
      mode: 'merge',
    });
    expect(restoredConsent.ok).toBe(true);
    const refusedStore = mockStorage({ he_arm_consent_v1: '0' });
    restoreArmBackup(JSON.stringify(c.backup), { store: refusedStore, mode: 'merge' });
    expect(refusedStore.getItem('he_arm_consent_v1')).toBe('0');
    const emptyBackup = JSON.stringify({ format: 'arm-backup', version: 1, entries: {} });
    const emptyReplace = restoreArmBackup(emptyBackup, {
      store: mockStorage({ he_arm_last_plan: '{}' }),
      mode: 'replace',
    });
    expect(emptyReplace.ok).toBe(false);
    expect(emptyReplace.errors.join(' ')).toContain('Пустой бэкап');

    // Без согласия health-ключи из бэкапа не восстанавливаются (обычные ARM-ключи — да).
    const healthy = createArmBackup(
      mockStorage({ he_arm_consent_v1: '1', he_arm_last_plan: '{}', he_arm_live_pain_v1: '[]' }),
    );
    expect(Object.keys(healthy.backup.entries)).toContain('he_arm_live_pain_v1');
    const refusedTarget = mockStorage({ he_arm_consent_v1: '0' });
    const noConsentRestore = restoreArmBackup(JSON.stringify(healthy.backup), {
      store: refusedTarget,
      mode: 'merge',
    });
    expect(noConsentRestore.ok).toBe(true);
    expect(refusedTarget.getItem('he_arm_last_plan')).toBe('{}');
    expect(refusedTarget.getItem('he_arm_live_pain_v1')).toBeNull();
    expect(noConsentRestore.warnings.join(' ')).toContain('Health-ключи');
  });
});

describe('ARM protocol import', () => {
  it('parses free-text/table protocol to attempts and preview lines', () => {
    const raw = 'Снаряд: Rolling Thunder\nДата: 2027-02-01\nПопытка; Вес; Результат\n1; 60; взял\n2; 65; не взял';
    const csv = protocolTextToCsv(raw, {});
    expect(csv.errors).toEqual([]);
    expect(csv.csv).toContain('1;60;1');
    expect(csv.csv).toContain('2;65;0');
    const p = parseArmProtocolText(raw, { sex: 'male' });
    expect(p.result.errors).toEqual([]);
    expect(p.result.implement).toBe('rolling_thunder');
    expect(p.result.dateIso).toBe('2027-02-01');
    expect(p.result.entries.length).toBe(2);
    expect(p.result.bestKg).toBe(60);
    const lines = armProtocolPreviewLines(p);
    expect(lines.join(' ')).toContain('rolling_thunder');
    // источник показывается человеческим ярлыком, а не сырым enum движка
    expect(lines[0]).toContain('Источник: текст;');
    expect(lines[0]).not.toContain('Источник: text');
  });

  it('parses JSON and OCR text with review flag; saves to platform only on confirmed valid result', () => {
    const json = JSON.stringify({
      date: '2027-03-01',
      implement: 'axle',
      attempts: [
        { weightKg: 100, success: true },
        { weightKg: 110, success: false },
      ],
    });
    const p = parseArmProtocolText(json, {});
    expect(p.source).toBe('json');
    expect(p.result.implement).toBe('apollon_axle');
    expect(p.result.bestKg).toBe(100);
    expect(p.needsReview).toBe(true);
    const ocr = parseArmProtocolOcrText('1) 60 кг — зачёт\n2) 70 кг — мимо', {
      implement: 'rt',
      dateIso: '2027-03-02',
    });
    expect(ocr.source).toBe('ocr');
    expect(ocr.notes.join(' ')).toContain('OCR');
    expect(ocr.result.entries.length).toBe(2);
    expect(ocr.result.bestKg).toBe(60);
    // без согласия импорт в журнал возвращает текущий журнал (пустой), без мусора
    expect(Array.isArray(importArmProtocolToPlatform(p, 'male'))).toBe(true);

    // Запятая-CSV и lb не превращаются в битые кг; «не удалось» — не успех.
    const comma = protocolTextToCsv('1,60,взял\n2,65,не взял', { implement: 'rt', dateIso: '2027-03-03' });
    expect(comma.csv).toContain('1;60;1');
    expect(comma.csv).toContain('2;65;0');
    const lb = protocolTextToCsv('1;150 lb;взял', { implement: 'rt', dateIso: '2027-03-03' });
    expect(lb.csv).toContain('1;68.04;1');
    const failLine = protocolTextToCsv('1) 60 кг — не удалось', { implement: 'rt', dateIso: '2027-03-03' });
    expect(failLine.csv).toContain('1;60;0');
  });
});

describe('ARM selector v2 integration in builder', () => {
  it('mode/path enables selectorV2 scoring; legacy input keeps previous rule set', () => {
    const legacy = finalizeArmPlan(buildArmPlan(BASE), { level: 'intermediate' });
    expect(legacy.generationMeta?.appliedRules || []).not.toContain('selectorV2');
    const v2Plan = finalizeArmPlan(buildArmPlan({ ...BASE, mode: 'pro', avoidAxialLoad: true } as any), {
      level: 'intermediate',
    });
    expect(v2Plan.generationMeta?.appliedRules).toContain('selectorV2');
    expect((v2Plan.rationale || []).join(' ')).toContain('скоринг v2');
    // avoidAxialLoad не пропускает осевые упражнения в подбор
    const names = (v2Plan.weeks || []).flatMap((w) =>
      (w.sessions || []).flatMap((s) =>
        (s.exercises || []).map((e) => `${e.name} ${e.exerciseId || ''}`.toLowerCase()),
      ),
    );
    expect(names.some((n) => /squat|deadlift|good_morning|rdl|leg_press|yoke|farmer|hip_thrust|back_ext/.test(n))).toBe(
      false,
    );
  });
});

describe('ARM live-log (SessionPlayer companion)', () => {
  it('saves sets to diary via workout-logger and pain under consent', () => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
    const res = saveArmLiveLogToDiary({
      weekNumber: 2,
      focus: 'ARM · accumulation',
      dateIso: '2027-02-09',
      dayLabel: 'Тяга · ARM',
      exercises: [
        {
          exerciseName: 'Сгибание кисти через ремень',
          muscleGroup: 'wrist_flexors',
          sets: [
            { weightKg: 30, reps: 8, rir: 2 },
            { weightKg: 32.5, reps: 6, rir: 1, holdSec: 12 },
            { weightKg: 0, reps: 0 },
          ],
        },
      ],
      elbowPain010: 3,
      wristPain010: 5,
    });
    expect(res.saved).toBe(true);
    expect(res.setsLogged).toBe(2);
    expect(res.skippedSets).toBe(1);
    expect(res.painSaved).toBe(true);
    const sessions = loadHubDiarySessions();
    expect(
      sessions.some(
        (s) => s.date === '2027-02-09' && s.exercises.some((e) => e.exerciseName === 'Сгибание кисти через ремень'),
      ),
    ).toBe(true);
    const pain = loadArmLivePain();
    expect(pain.length).toBe(1);
    expect(pain[0].elbowPain010).toBe(3);
    expect(pain[0].wristPain010).toBe(5);
    expect(armLivePainSummary(pain).highPain).toBe(false);
    localStorage.removeItem(ARM_LIVE_PAIN_KEY);
    localStorage.clear();
  });

  it('merges live-log into an existing same-day SessionPlayer session instead of creating a duplicate', () => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
    const today = localIsoDate();
    let s = startSession('ARM · strength', 1);
    s = { ...s, date: today, startTime: '10:00' };
    s = addExerciseToSession(s, { id: 'ex1', name: 'Тяга', pattern: 'arm', muscleGroup: 'back_pressure' });
    const logged = logSet(s, 0, { setNumber: 1, weightKg: 40, reps: 8, rpe: 8, rir: 2, notes: '' });
    expect(logged.success).toBe(true);
    const fin = finishSessionWithSave(logged.session, 'ARM · strength — День', 45);
    expect(fin.saved).toBe(true);
    const res = saveArmLiveLogToDiary({
      weekNumber: 1,
      focus: 'ARM · strength',
      dateIso: today,
      dayLabel: 'День',
      exercises: [{ exerciseName: 'Тяга', sets: [{ weightKg: 45, reps: 6, rir: 1 }] }],
    });
    expect(res.saved).toBe(true);
    expect(res.sessionId).toBe(fin.session.sessionId);
    const same = loadHubDiarySessions().filter((x) => x.date === today);
    expect(same.length).toBe(1);
    const stored = loadSessions().find((x) => x.sessionId === fin.session.sessionId)!;
    expect(stored.durationMin).toBe(45);
    expect(stored.notes).toBe('ARM · strength — День');
    expect(stored.exercises.flatMap((e) => e.sets).length).toBe(2);
    localStorage.clear();
  });

  it('absorbs earlier live-log session into SessionPlayer session before finish (no duplicate)', () => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
    const today = localIsoDate();
    const live = saveArmLiveLogToDiary({
      weekNumber: 1,
      focus: 'ARM · strength',
      dateIso: today,
      dayLabel: 'День',
      exercises: [{ exerciseName: 'Тяга', sets: [{ weightKg: 50, reps: 5, rir: 2 }] }],
    });
    expect(live.saved).toBe(true);
    let s = startSession('ARM · strength', 1);
    s = { ...s, date: today, startTime: '11:00' };
    s = addExerciseToSession(s, { id: 'ex1', name: 'Тяга', pattern: 'arm', muscleGroup: 'back_pressure' });
    const logged = logSet(s, 0, { setNumber: 1, weightKg: 40, reps: 8, rpe: 8, rir: 2, notes: '' });
    expect(logged.success).toBe(true);
    const merged = absorbArmLiveLogIntoSession(logged.session, { dayLabel: 'День' });
    expect(merged.absorbedIds).toEqual([live.sessionId]);
    const mergedEx = merged.session.exercises.find((e: any) => e.exerciseName === 'Тяга');
    expect(mergedEx.sets.length).toBe(2);
    const fin = finishSessionWithSave(merged.session, 'note', 30);
    expect(fin.saved).toBe(true);
    dropAbsorbedArmLiveSessions(merged.absorbedIds);
    const sessions = loadHubDiarySessions().filter((x) => x.date === today);
    expect(sessions.length).toBe(1);
    expect(sessions[0].exercises.find((e) => e.exerciseName === 'Тяга')?.sets.length).toBe(2);
    localStorage.clear();
  });

  it('recomputes PR flags sequentially when absorbing cross-session sets', () => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
    const live = saveArmLiveLogToDiary({
      weekNumber: 1,
      focus: 'ARM · strength',
      dateIso: '2027-02-14',
      dayLabel: 'День',
      exercises: [
        {
          exerciseName: 'Тяга',
          sets: [
            { weightKg: 50, reps: 5, rir: 2 },
            { weightKg: 55, reps: 5, rir: 1 },
          ],
        },
      ],
    });
    expect(live.saved).toBe(true);
    let s = startSession('ARM · strength', 1);
    s = { ...s, date: '2027-02-14', startTime: '10:00' };
    s = addExerciseToSession(s, { id: 'ex1', name: 'Тяга', pattern: 'arm', muscleGroup: 'back_pressure' });
    let logged = logSet(s, 0, { setNumber: 1, weightKg: 60, reps: 5, rpe: 8, rir: 2, notes: '' });
    logged = logSet(logged.session, 0, { setNumber: 2, weightKg: 65, reps: 5, rpe: 9, rir: 1, notes: '' });
    expect(logged.success).toBe(true);
    const merged = absorbArmLiveLogIntoSession(logged.session, { dayLabel: 'День' });
    expect(merged.absorbedIds).toEqual([live.sessionId]);
    const ex = merged.session.exercises.find((e: any) => e.exerciseName === 'Тяга');
    const flags = ex.sets.map((st: any) => st.isPR === true);
    // 60×5 первый — не PR; 65×5 — PR; 50×5 и 55×5 из live-лога ниже 65×5 — не PR.
    expect(flags).toEqual([false, true, false, false]);
    expect(merged.session.prCount).toBe(1);
    localStorage.clear();
  });

  it('keeps same-day ARM plans with different day labels separate and absorbs only matching day', () => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
    const a = saveArmLiveLogToDiary({
      weekNumber: 1,
      focus: 'ARM · strength',
      dateIso: '2027-02-15',
      dayLabel: 'День A',
      exercises: [{ exerciseName: 'Тяга', sets: [{ weightKg: 50, reps: 5, rir: 2 }] }],
    });
    const b = saveArmLiveLogToDiary({
      weekNumber: 1,
      focus: 'ARM · strength',
      dateIso: '2027-02-15',
      dayLabel: 'День B',
      exercises: [{ exerciseName: 'Пронация', sets: [{ weightKg: 20, reps: 8, rir: 2 }] }],
    });
    expect(a.sessionId).not.toBe(b.sessionId);
    expect(loadSessions().filter((s) => s.sessionId.startsWith('armlive_')).length).toBe(2);
    let p = startSession('ARM · strength', 1);
    p = { ...p, date: '2027-02-15', startTime: '09:00' };
    p = addExerciseToSession(p, { id: 'ex1', name: 'Пронация', pattern: 'arm', muscleGroup: 'pronators' });
    const logged = logSet(p, 0, { setNumber: 1, weightKg: 22, reps: 8, rpe: 8, rir: 2, notes: '' });
    const merged = absorbArmLiveLogIntoSession(logged.session, { dayLabel: 'День B' });
    expect(merged.absorbedIds).toEqual([b.sessionId]);
    dropAbsorbedArmLiveSessions(merged.absorbedIds);
    expect(loadSessions().some((s) => s.sessionId === a.sessionId)).toBe(true);
    expect(loadSessions().some((s) => s.sessionId === b.sessionId)).toBe(false);
    localStorage.clear();
  });

  it('absorbs live-log across midnight by week/day key (±1 day)', () => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
    const live = saveArmLiveLogToDiary({
      weekNumber: 1,
      focus: 'ARM · strength',
      dateIso: '2027-02-21',
      dayLabel: 'День A',
      exercises: [{ exerciseName: 'Тяга', sets: [{ weightKg: 50, reps: 5, rir: 2 }] }],
    });
    expect(live.saved).toBe(true);
    let p = startSession('ARM · strength', 1);
    p = { ...p, date: '2027-02-20', startTime: '23:30' };
    p = addExerciseToSession(p, { id: 'ex1', name: 'Тяга', pattern: 'arm', muscleGroup: 'back_pressure' });
    const logged = logSet(p, 0, { setNumber: 1, weightKg: 40, reps: 8, rpe: 8, rir: 2, notes: '' });
    const merged = absorbArmLiveLogIntoSession(logged.session, { dayLabel: 'День A' });
    expect(merged.absorbedIds).toEqual([live.sessionId]);
    localStorage.clear();
  });

  it('finishArmSessionWithLiveLog merges, saves and removes absorbed; empty session stays empty', () => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
    const live = saveArmLiveLogToDiary({
      weekNumber: 1,
      focus: 'ARM · strength',
      dateIso: '2027-02-23',
      dayLabel: 'День',
      exercises: [{ exerciseName: 'Тяга', sets: [{ weightKg: 50, reps: 5, rir: 2 }] }],
    });
    expect(live.saved).toBe(true);
    let p = startSession('ARM · strength', 1);
    p = { ...p, date: '2027-02-23', startTime: '10:00' };
    p = addExerciseToSession(p, { id: 'ex1', name: 'Тяга', pattern: 'arm', muscleGroup: 'back_pressure' });
    const logged = logSet(p, 0, { setNumber: 1, weightKg: 60, reps: 5, rpe: 8, rir: 2, notes: '' });
    const res = finishArmSessionWithLiveLog(logged.session, 'ARM · strength — День', 40, 'День');
    expect(res.saved).toBe(true);
    expect(res.absorbedIds).toEqual([live.sessionId]);
    expect(res.removedIds).toEqual([live.sessionId]);
    expect(res.cleanupFailed).toEqual([]);
    const sessions = loadSessions();
    expect(sessions.length).toBe(1);
    expect(sessions[0].durationMin).toBe(40);
    expect(sessions[0].exercises.find((e) => e.exerciseName === 'Тяга')?.sets.length).toBe(2);
    // Пустая сессия без live-лога — empty=true, ничего не удаляется.
    const empty = finishArmSessionWithLiveLog(startSession('ARM · strength', 1), 'note', 0, 'День');
    expect(empty.saved).toBe(false);
    expect(empty.empty).toBe(true);
    expect(empty.absorbedIds).toEqual([]);
    expect(empty.removedIds).toEqual([]);
    localStorage.clear();
  });

  it('finishArmSessionWithLiveLog reports cleanup failure but keeps merged session saved', () => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
    const live = saveArmLiveLogToDiary({
      weekNumber: 1,
      focus: 'ARM · strength',
      dateIso: '2027-02-24',
      dayLabel: 'День',
      exercises: [{ exerciseName: 'Тяга', sets: [{ weightKg: 50, reps: 5, rir: 2 }] }],
    });
    let p = startSession('ARM · strength', 1);
    p = { ...p, date: '2027-02-24', startTime: '10:00' };
    p = addExerciseToSession(p, { id: 'ex1', name: 'Тяга', pattern: 'arm', muscleGroup: 'back_pressure' });
    const logged = logSet(p, 0, { setNumber: 1, weightKg: 60, reps: 5, rpe: 8, rir: 2, notes: '' });
    const store = window.localStorage;
    const original = store.setItem.bind(store);
    let writes = 0;
    const spy = vi.spyOn(store, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_workout_log_v2') {
        writes += 1;
        if (writes >= 2) throw new Error('quota');
      }
      original(key, value);
    });
    let res: ReturnType<typeof finishArmSessionWithLiveLog>;
    try {
      res = finishArmSessionWithLiveLog(logged.session, 'ARM · strength — День', 40, 'День');
    } finally {
      spy.mockRestore();
    }
    expect(res.saved).toBe(true);
    expect(res.absorbedIds).toEqual([live.sessionId]);
    expect(res.removedIds).toEqual([]);
    expect(res.cleanupFailed).toEqual([live.sessionId]);
    localStorage.clear();
  });

  it('reports failed absorbed-session cleanup when storage write fails', () => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
    const live = saveArmLiveLogToDiary({
      weekNumber: 1,
      focus: 'ARM · strength',
      dateIso: '2027-02-22',
      dayLabel: 'День A',
      exercises: [{ exerciseName: 'Тяга', sets: [{ weightKg: 50, reps: 5, rir: 2 }] }],
    });
    expect(live.saved).toBe(true);
    const store = window.localStorage;
    const original = store.setItem.bind(store);
    const spy = vi.spyOn(store, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_workout_log_v2') throw new Error('quota');
      original(key, value);
    });
    let res: { removed: string[]; failed: string[] };
    try {
      res = dropAbsorbedArmLiveSessions([live.sessionId!]);
    } finally {
      spy.mockRestore();
    }
    expect(res.failed).toEqual([live.sessionId]);
    expect(res.removed).toEqual([]);
    expect(loadSessions().some((s) => s.sessionId === live.sessionId)).toBe(true);
    localStorage.clear();
  });

  it('bodyweight/hold-only sets log, repeated save merges into the same session, pain merges fields', () => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
    const first = saveArmLiveLogToDiary({
      weekNumber: 1,
      focus: 'ARM · hypertrophy',
      dateIso: '2027-02-11',
      dayLabel: 'День A',
      exercises: [{ exerciseName: 'Изометрия кисти', sets: [{ weightKg: 0, reps: 0, holdSec: 20 }] }],
      elbowPain010: 5,
    });
    expect(first.saved).toBe(true);
    expect(first.setsLogged).toBe(1);
    // Повторное сохранение (запястье) — та же сессия, боль мержится, а не перетирается.
    const second = saveArmLiveLogToDiary({
      weekNumber: 1,
      focus: 'ARM · hypertrophy',
      dateIso: '2027-02-11',
      dayLabel: 'День A',
      exercises: [{ exerciseName: 'Изометрия кисти', sets: [{ weightKg: 0, reps: 5 }] }],
      wristPain010: 4,
    });
    expect(second.saved).toBe(true);
    expect(second.sessionId).toBe(first.sessionId);
    const sessions = loadHubDiarySessions().filter((s) => s.date === '2027-02-11');
    expect(sessions.length).toBe(1);
    const pain = loadArmLivePain();
    expect(pain.length).toBe(1);
    expect(pain[0].elbowPain010).toBe(5);
    expect(pain[0].wristPain010).toBe(4);
    localStorage.clear();
  });

  it('without consent saves sets but not pain and reports it honestly', () => {
    localStorage.clear();
    const res = saveArmLiveLogToDiary({
      weekNumber: 1,
      focus: 'ARM',
      dateIso: '2027-02-10',
      exercises: [{ exerciseName: 'Пронация ремнём', sets: [{ weightKg: 15, reps: 10, rir: 3 }] }],
      elbowPain010: 6,
    });
    expect(res.saved).toBe(true);
    expect(res.setsLogged).toBe(1);
    expect(res.painSaved).toBe(false);
    expect(res.errors.join(' ')).toContain('согласие');
    expect(loadArmLivePain()).toEqual([]);
    localStorage.clear();
  });
});

describe('ARM measurements bridge (legacy hubs ↔ unified profile)', () => {
  it('seeds empty hub fields from unified profile and syncs non-empty hub values back', () => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
    localStorage.setItem('he_arm_measurements_v1', JSON.stringify({ version: 1, values: { rtKg: 62.5, hubKg: 25 } }));
    const seeded = seedArmFieldsFromMeasurements({ rtKg: '', axleKg: '', hubKg: '', pinchSec: '' });
    expect(seeded.rtKg).toBe('62.5');
    expect(seeded.hubKg).toBe('25');
    expect(seeded.axleKg).toBe('');
    const kept = seedArmFieldsFromMeasurements({ rtKg: '70', hubKg: '' });
    expect(kept.rtKg).toBe('70');
    expect(kept.hubKg).toBe('25');
    const changed = syncHubFieldsToArmMeasurements({ rtKg: '75', axleKg: '120', cocLevel: '3', hubKg: '' });
    expect(changed).toBe(true);
    const unified = loadArmMeasurements();
    expect(unified.values.rtKg).toBe(75);
    expect(unified.values.axleKg).toBe(120);
    expect(unified.values.cocLevel).toBe(3);
    expect(unified.values.hubKg).toBe(25);
    syncHubFieldsToArmMeasurements({ rtKg: '9999', cocLevel: '-2' });
    expect(loadArmMeasurements().values.rtKg).toBe(75);
    expect(clearArmMeasurementKeys(['rtKg'])).toBe(true);
    expect(loadArmMeasurements().values.rtKg).toBeUndefined();
    expect(loadArmMeasurements().values.axleKg).toBe(120);
    clearArmMeasurements();
    localStorage.clear();
  });

  it('runtime bridge exposes SessionPlayer aliases and synthesizes target sets when workSets missing', () => {
    const plan = finalizeArmPlan(buildArmPlan(BASE), { level: 'intermediate' });
    const ex = plan.weeks[0].sessions[0].exercises[0];
    const noWs = JSON.parse(JSON.stringify(plan));
    delete noWs.weeks[0].sessions[0].exercises[0].workSets;
    const payload = buildArmRuntimePayload(plan, { week: 1, startDate: '2027-01-04' })!;
    const rtEx = payload.days[0].exercises[0] as any;
    expect(rtEx.restSec).toBe(ex.restSeconds);
    expect(rtEx.notes).toBe(ex.comment || ex.rationale);
    expect(Array.isArray(rtEx.targetSets)).toBe(true);
    expect(rtEx.targetSets.length).toBeGreaterThan(0);
    // Неделя 2 сдвигает старт на 7 дней от старта плана (календарь не ставит её на неделю 1).
    const payload2 = buildArmRuntimePayload(noWs, { week: 2, startDate: '2027-01-04' })!;
    expect(payload2.startDate).toBe('2027-01-11');
    expect(payload2.days[0].exercises[0].targetSets.length).toBeGreaterThan(0);
  });
});
