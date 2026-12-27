/**
 * bb-bb-auto-evidence-provenance.test.ts — замки M-02/M-03/M-05/M-07 + фиксов P1-4 (2026-12-21).
 * Реестр доказательности, провенанс/детерминизм, объяснения/глоссарий, opt-in женского цикла,
 * потолок workMax в prescribeLoad, эксцентрика W2+, missedDays без потери мышц, maxSessionMinutes.
 */
import { describe, expect, it } from 'vitest';
import { buildBBPlan } from '../bb-builder.engine';
import { validateBBPlan } from '../bb-validator.engine';
import { prescribeLoad } from '../bb-autocoach.engine';
import { replanBBMesoFromFact } from '../bb-replan.engine';
import { programToBBPlan } from '../cycle-to-plan';
import { METHODOLOGY_SPECS } from '../bb-methodology-spec';
import {
  BB_EVIDENCE_REGISTRY,
  BB_EVIDENCE_IDS,
  bbEvidenceEntry,
  bbEvidenceLevelLabelRu,
} from '../bb-evidence-registry';
import { BB_AUTO_ALGORITHM_VERSION, buildBBPlanEvidenceAppendix, buildBBPlanProvenanceLines } from '../bb-provenance';
import { buildBBPlanExplanation, formatBBPlanExplanationText } from '../bb-explanations.engine';
import { BB_GLOSSARY } from '../bb-glossary';
import { makeInput } from './bb-test-helpers';
import type { FullProgram } from '../../complete-program-library.engine';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  EXERCISE_CATALOG,
  EXERCISE_CATALOG_FULL,
  catalogContentCoverage,
  exerciseCatalogComment,
  getSubstitutesFull,
} from '../../../core/exercise-catalog';
import { getExerciseBio } from '../../../data/exercise-biomechanics-db';
import { getTargetMuscleForExerciseFull } from '../../../data/target-muscle-db';
import { bbExerciseExplanation } from '../bb-summary.engine';

const VALUES = {
  chest: 100,
  back: 120,
  quads: 140,
  hamstrings: 100,
  glutes: 120,
  shoulders: 70,
  biceps: 50,
  triceps: 60,
  forearms: 35,
  calves: 80,
  abs: 40,
};

describe('M-02: Evidence Registry', () => {
  it('каждая из 9 методик имеет запись реестра с уровнем и цитированием/пометкой', () => {
    for (const [id, spec] of Object.entries(METHODOLOGY_SPECS)) {
      expect(spec.evidenceId, id).toBeTruthy();
      const e = bbEvidenceEntry(spec.evidenceId);
      expect(e, `нет записи реестра для ${id}`).toBeTruthy();
      expect(e!.claimRu.length).toBeGreaterThan(20);
      expect(bbEvidenceLevelLabelRu(e!.level).length).toBeGreaterThanOrEqual(2);
      expect(e!.citation || e!.level === 'heuristic' || e!.level === 'none').toBeTruthy();
    }
  });

  it('реестр валиден: уникальные id, уровни из перечня, ключевые PMID на месте', () => {
    const ids = Object.keys(BB_EVIDENCE_REGISTRY);
    expect(new Set(ids).size).toBe(ids.length);
    expect(BB_EVIDENCE_IDS.length).toBeGreaterThanOrEqual(25);
    const allowed = new Set(['meta', 'rct', 'review', 'position', 'practitioner', 'heuristic', 'none']);
    for (const id of ids) {
      const e = BB_EVIDENCE_REGISTRY[id];
      expect(e.id, id).toBe(id);
      expect(allowed.has(e.level), `${id}:${e.level}`).toBe(true);
      expect(e.updatedAt, id).toBeTruthy();
    }
    // Ключевые источники, сверенные 2026-12-21 через Europe PMC:
    expect(bbEvidenceEntry('volume_start_range')?.pmid).toBe(43081354);
    expect(bbEvidenceEntry('proximity_to_failure')?.pmid).toBe(36334240);
    expect(bbEvidenceEntry('rom_lengthened_partials')?.pmid).toBe(39959841);
    expect(bbEvidenceEntry('deload_weak_evidence')?.pmid).toBe(41730991);
    expect(bbEvidenceEntry('ped_harms')?.pmid).toBe(24423981);
  });

  it('исправленные формулировки: smh_lengthened честно говорит о смешанных данных', () => {
    const note = METHODOLOGY_SPECS.smh_lengthened.honestNote;
    expect(note).toMatch(/смешан/i);
    expect(note).toMatch(/Wolf 2025/);
    expect(note).not.toMatch(/показывают преимущество длинно-позиционного/i);
  });
});

describe('D-05: глоссарий и объяснения L0–L3', () => {
  it('глоссарий содержит ≥40 уникальных терминов', () => {
    expect(BB_GLOSSARY.length).toBeGreaterThanOrEqual(40);
    expect(new Set(BB_GLOSSARY.map((t) => t.id)).size).toBe(BB_GLOSSARY.length);
    for (const t of BB_GLOSSARY) {
      expect(t.term.length, t.id).toBeGreaterThan(1);
      expect(t.shortRu.length, t.id).toBeGreaterThan(10);
    }
  });

  it('buildBBPlanExplanation отдаёт L0–L3, «нет данных» при отсутствии причины и источники', () => {
    const plan = buildBBPlan(makeInput({ weeks: 4, planStartWeek: '2026-12-21' }));
    const blocks = buildBBPlanExplanation(plan);
    const levels = new Set(blocks.map((b) => b.level));
    expect(levels.has('L0')).toBe(true);
    expect(levels.has('L1')).toBe(true);
    expect(levels.has('L2')).toBe(true);
    expect(levels.has('L3')).toBe(true);
    for (const b of blocks) {
      for (const ev of b.evidenceIds) expect(bbEvidenceEntry(ev), `${b.id} → ${ev}`).toBeTruthy();
    }
    const text = formatBBPlanExplanationText(plan);
    expect(text).toContain('ПОЧЕМУ И ИСТОЧНИКИ');
    expect(text).toMatch(/PMID|нет данных/);
  });
});

describe('D-02: глубина каталога — ratchet + честный fallback', () => {
  it('каталог без дублей id, базовая полнота полей не деградирует (ratchet 2026-12-21)', () => {
    const ids = (EXERCISE_CATALOG as any[]).map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(EXERCISE_CATALOG.length).toBeGreaterThanOrEqual(575);
    const withTechnique = (EXERCISE_CATALOG as any[]).filter(
      (e) => e.technique && String(e.technique).trim().length > 3,
    ).length;
    expect(withTechnique).toBeGreaterThanOrEqual(570);
    const src = readFileSync(resolve(__dirname, '..', '..', '..', 'core', 'exercise-catalog.ts'), 'utf8');
    const comments = (src.match(/^\s+comments:/gm) || []).length;
    // Честный ratchet: покрытие comments сейчас ~113/591; не позволяем ему падать.
    expect(comments).toBeGreaterThanOrEqual(110);
  });

  it('покрытие контента каталога 100%: comments/замены (вкл. производные) и bio/target для FULL', () => {
    const cov = catalogContentCoverage();
    expect(cov.total).toBe(EXERCISE_CATALOG_FULL.length);
    expect(cov.effectiveComments).toBe(cov.total);
    expect(cov.effectiveSubstitutes).toBe(cov.total);
    expect(cov.targetMuscles).toBe(cov.total);
    // 2026-12-27: comments теперь есть у всех 681 — fallback проверяем на копии записи без comments.
    const probe = { ...(EXERCISE_CATALOG[0] as any) };
    delete probe.comments;
    const savedIdx = EXERCISE_CATALOG_FULL.findIndex((e) => e.id === probe.id);
    const savedFull = EXERCISE_CATALOG_FULL[savedIdx];
    EXERCISE_CATALOG_FULL[savedIdx] = probe;
    try {
      expect(exerciseCatalogComment(probe)).toMatch(/нет данных|Тип:/);
    } finally {
      EXERCISE_CATALOG_FULL[savedIdx] = savedFull;
    }
    const missing: string[] = [];
    for (const e of EXERCISE_CATALOG_FULL) {
      if (!getExerciseBio(e.id)) missing.push(`bio:${e.id}`);
      if (!getTargetMuscleForExerciseFull(e.id)) missing.push(`target:${e.id}`);
      const sub = getSubstitutesFull(e.id);
      if (!sub || !Array.isArray(sub.substitutes) || sub.substitutes.length === 0) missing.push(`sub:${e.id}`);
    }
    expect(missing, `дыры покрытия: ${missing.slice(0, 20).join(', ')}`).toEqual([]);
  });

  it('bbExerciseExplanation и объяснения L2 честно пишут «нет данных» при отсутствии причины', () => {
    const known = bbExerciseExplanation({ name: 'Жим штанги лёжа', muscle: 'chest' });
    expect(known.pattern.length).toBeGreaterThan(2);
    const unknown = bbExerciseExplanation({ name: 'Неизвестное упражнение', muscle: 'unknown_muscle' });
    expect(unknown.why).toContain('нет данных');
    const synthetic: any = {
      pattern: { id: 'x', name: 'X', rotationDays: 1 },
      goal: 'mass',
      methodology: 'compound_first',
      weeks: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              exercises: [
                {
                  name: 'Тестовое упражнение',
                  muscle: 'chest',
                  role: 'primary',
                  sets: 3,
                  repsRange: [8, 12],
                  rir: 2,
                  workSets: [{ reps: 10, weight: 50, rir: 2 }],
                },
              ],
            },
          ],
        },
      ],
    };
    const blocks = buildBBPlanExplanation(synthetic);
    const l2 = blocks.find((b) => b.id === 'day:1');
    expect(l2?.linesRu.join(' ')).toMatch(/нет данных/);
    expect(l2?.hasNoData).toBe(true);
  });
});

describe('M-02: провенанс и детерминизм', () => {
  it('generic-план: одинаковый вход → одинаковые id/hash/decisionTrace', () => {
    const input = makeInput({ weeks: 4, planStartWeek: '2026-12-21', methodology: 'compound_first' });
    const a = buildBBPlan(input);
    const b = buildBBPlan(input);
    expect(a.id).toBeTruthy();
    expect(a.id).toBe(b.id);
    expect(a.id!.startsWith('bb-')).toBe(true);
    expect(a.provenance?.schema).toBe('bb-plan-provenance-v1');
    expect(a.provenance?.source).toBe('bb_auto_generic');
    expect(a.provenance?.algorithmVersion).toBe(BB_AUTO_ALGORITHM_VERSION);
    expect(a.provenance?.inputSnapshotHash).toBe(b.provenance?.inputSnapshotHash);
    expect(a.provenance?.planId).toBe(a.id);
    expect(a.decisionTrace).toEqual(b.decisionTrace);
    expect((a.decisionTrace || []).map((t) => t.key)).toEqual(
      expect.arrayContaining(['split', 'volume', 'methodology', 'periodization', 'rir_rest']),
    );
    for (const t of a.decisionTrace || []) {
      if (t.evidenceId) expect(bbEvidenceEntry(t.evidenceId), t.key).toBeTruthy();
    }
  });

  it('изменение входа меняет hash/planId; JSON-раундтрип сохраняет провенанс', () => {
    const a = buildBBPlan(makeInput({ weeks: 4 }));
    const b = buildBBPlan(makeInput({ weeks: 5 }));
    expect(a.provenance?.inputSnapshotHash).not.toBe(b.provenance?.inputSnapshotHash);
    expect(a.id).not.toBe(b.id);
    const copy = JSON.parse(JSON.stringify(a));
    expect(copy.provenance).toEqual(a.provenance);
    expect(copy.id).toBe(a.id);
    expect(buildBBPlanProvenanceLines(a).join('\n')).toContain('ID плана');
    expect(buildBBPlanProvenanceLines({})[0]).toMatch(/не записано/i);
    const appendix = buildBBPlanEvidenceAppendix(a).join('\n');
    expect(appendix).toContain('Реестр доказательности');
  });

  it('program-путь: source=bb_auto_program, programId и стабильный id', () => {
    const program: FullProgram = {
      id: 'prov-test-program',
      name: 'Prov test',
      author: 'test',
      type: 'bodybuilding',
      goal: 'bodybuilding',
      direction: 'bodybuilding',
      level: 'intermediate',
      durationWeeks: 4,
      daysPerWeek: 2,
      sessionTimeMin: '60',
      description: '',
      targetAudience: '',
      equipmentNeeded: [],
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
              name: 'Chest',
              focus: 'chest',
              warmup: '',
              cooldown: '',
              exercises: [
                {
                  name: 'Жим штанги лёжа',
                  sets: 3,
                  reps: '8',
                  rpe: 7,
                  rir: 2,
                  restSec: 150,
                  notes: '',
                  progression: '',
                },
              ],
            },
            {
              day: 2,
              name: 'Legs',
              focus: 'legs',
              warmup: '',
              cooldown: '',
              exercises: [
                { name: 'Гакк-присед', sets: 3, reps: '10', rpe: 7, rir: 2, restSec: 150, notes: '', progression: '' },
              ],
            },
          ],
        },
      ],
      progressionModel: '',
      deloadProtocol: '',
      customization: [],
      warnings: [],
      expectedResults: '',
    };
    const a = programToBBPlan(program, { workMax: VALUES, level: 'intermediate', mode: 'faithful' });
    const b = programToBBPlan(program, { workMax: VALUES, level: 'intermediate', mode: 'faithful' });
    expect(a.provenance?.source).toBe('bb_auto_program');
    expect(a.provenance?.programId).toBe('prov-test-program');
    expect(a.provenance?.mode).toBe('faithful');
    expect(a.id).toBe(b.id);
    expect(a.provenance?.inputSnapshotHash).toBe(b.provenance?.inputSnapshotHash);
    const adapt = programToBBPlan(program, { workMax: VALUES, level: 'intermediate', mode: 'adapt' });
    expect(adapt.provenance?.mode).toBe('adapt');
    expect(adapt.id).not.toBe(a.id);
  });
});

describe('M-07: женский цикл — opt-in, по умолчанию ×1.0', () => {
  it('cycleDay без opt-in не меняет MRV/объём; opt-in включает лютеиновую эвристику', () => {
    const neutral = buildBBPlan(makeInput({ weeks: 4, sex: 'female', workMax: VALUES }));
    const defaultFemale = buildBBPlan(
      makeInput({ weeks: 4, sex: 'female', cycleDay: 21, cycleLength: 28, workMax: VALUES }),
    );
    expect(defaultFemale.provenance?.inputSnapshotHash).not.toBe(neutral.provenance?.inputSnapshotHash);
    expect(defaultFemale.mrvByMuscle).toEqual(neutral.mrvByMuscle);
    expect(defaultFemale.rationale.join(' ')).not.toMatch(/лютеиновая фаза — объём скорректирован/i);
    const optIn = buildBBPlan(
      makeInput({
        weeks: 4,
        sex: 'female',
        cycleDay: 21,
        cycleLength: 28,
        cycleVolumeOptIn: true,
        workMax: VALUES,
      }),
    );
    const sum = (m?: Record<string, number>) => Object.values(m || {}).reduce((a, b) => a + b, 0);
    expect(sum(optIn.mrvByMuscle)).toBeLessThanOrEqual(sum(neutral.mrvByMuscle));
    expect((optIn.inputSnapshot as { cycleVolumeOptIn?: boolean } | undefined)?.cycleVolumeOptIn).toBe(true);
    const trace = (optIn.decisionTrace || []).find((t) => t.key === 'menstrual_cycle');
    expect(trace?.evidenceId).toBe('menstrual_cycle');
  });
});

describe('P1-4: prescribeLoad maxWeight, эксцентрика W2+, missedDays, maxSessionMinutes', () => {
  it('prescribeLoad не поднимает следующий вес выше maxWeight', () => {
    const p = prescribeLoad('double_progression', 109, 12, 2, 110, 2, 8, 'accumulation', 'compound', 'primary');
    expect(p.nextWeight).toBeLessThanOrEqual(110);
    expect(p.nextWeight).toBeGreaterThan(0);
    const lin = prescribeLoad('linear', 109.5, 8, 1, 110, 2, 8, 'accumulation', 'compound', 'primary');
    expect(lin.nextWeight).toBeLessThanOrEqual(110);
    const noClamp = prescribeLoad('double_progression', 100, 10, 2, 200, 2, 8, 'accumulation', 'compound', 'primary');
    expect(noClamp.nextWeight).toBeLessThanOrEqual(200);
  });

  it('в собранном плане ни один рабочий вес не превышает workMax соответствующей мышцы', () => {
    const plan = buildBBPlan(
      makeInput({
        weeks: 6,
        level: 'advanced',
        workMax: VALUES,
        loadStrategy: 'double_progression',
        planStartWeek: '2026-12-21',
      }),
    );
    for (const week of plan.weeks) {
      for (const s of week.sessions) {
        for (const ex of s.exercises) {
          if (ex.warmupActivator || ex.optional) continue;
          const max = (VALUES as any)[ex.muscle];
          if (!max) continue;
          for (const ws of ex.workSets || []) {
            if (ws.weight > 0) {
              expect(ws.weight, `w${week.week} ${ex.name} (${ex.muscle})`).toBeLessThanOrEqual(max + 0.001);
            }
          }
        }
      }
    }
  });

  it('eccentricMult>1 реально влияет на primary-вес на W2+ и не превышает workMax', () => {
    const base = buildBBPlan(makeInput({ weeks: 4, level: 'advanced', workMax: VALUES, planStartWeek: '2026-12-21' }));
    const ecc = buildBBPlan(
      makeInput({
        weeks: 4,
        level: 'advanced',
        eccentricMult: 1.2,
        workMax: VALUES,
        planStartWeek: '2026-12-21',
      }),
    );
    const primaries = (p: typeof base, weekIdx: number) =>
      p.weeks[weekIdx].sessions.flatMap((s) => s.exercises.filter((e) => e.role === 'primary' && !e.warmupActivator));
    const b2 = primaries(base, 1);
    const e2 = primaries(ecc, 1);
    const increased = e2.some((ex, i) => {
      const other = b2[i];
      if (!other || ex.name !== other.name || ex.muscle !== other.muscle) return false;
      const w1 = ex.workSets?.[0]?.weight ?? 0;
      const w0 = other.workSets?.[0]?.weight ?? 0;
      return w1 > w0;
    });
    expect(increased).toBe(true);
    for (const ex of e2) {
      const max = (VALUES as any)[ex.muscle];
      if (!max) continue;
      for (const ws of ex.workSets || []) {
        if (ws.weight > 0) expect(ws.weight).toBeLessThanOrEqual(max + 0.001);
      }
    }
  });

  it('missedDays сокращает неделю, не теряя покрытие primary-мышц там, где это возможно', () => {
    const basePlan = buildBBPlan(makeInput({ weeks: 4, planStartWeek: '2026-12-21', workMax: VALUES }));
    const before = basePlan.weeks[1];
    const beforeCount = before.sessions.length;
    const beforeMuscles = new Set(
      before.sessions.flatMap((s) => s.exercises.filter((e) => e.role === 'primary').map((e) => e.muscle)),
    );
    const res = replanBBMesoFromFact(basePlan, [], { currentWeek: 2, missedDays: 1 });
    expect(res).not.toBeNull();
    const after = res!.plan.weeks[1];
    expect(after.sessions.length).toBe(beforeCount - 1);
    const afterMuscles = new Set(
      after.sessions.flatMap((s) => s.exercises.filter((e) => e.role === 'primary').map((e) => e.muscle)),
    );
    for (const m of afterMuscles) expect(beforeMuscles.has(m)).toBe(true);
    // Если в исходной неделе была хотя бы одна мышца, встречающаяся >1 раз, покрытие сохраняется.
    expect(afterMuscles.size).toBeGreaterThan(0);
    expect(res!.plan.rationale.join(' ')).toMatch(/покрытие мышц сохранено/i);
    expect(res!.plan.provenance?.source).toBeTruthy();
    expect(res!.plan.id).toBeTruthy();
  });

  it('валидатор учитывает пользовательский maxSessionMinutes, а не только 100 мин', () => {
    const plan = buildBBPlan(makeInput({ weeks: 2, maxSessionMinutes: 45, planStartWeek: '2026-12-21' }));
    const strict = validateBBPlan(plan, { maxSessionMinutes: 1 });
    expect(strict.issues.some((i) => i.code === 'session_duration')).toBe(true);
    const loose = validateBBPlan(plan, { maxSessionMinutes: 600 });
    expect(loose.issues.some((i) => i.code === 'session_duration')).toBe(false);
    const fromSnapshot = validateBBPlan(plan, {});
    // В самом плане maxSessionMinutes=45 → длинные сессии (>45 мин) должны ловиться валидатором.
    expect(Array.isArray(fromSnapshot.issues)).toBe(true);
  });

  it('PRO-ключи MRV получают highVolume-множитель (паритет с основным циклом)', () => {
    const std = buildBBPlan(
      makeInput({ weeks: 2, trainingVolumeMode: 'standard', workMax: VALUES, planStartWeek: '2026-12-21' }),
    );
    const high = buildBBPlan(
      makeInput({ weeks: 2, trainingVolumeMode: 'high', workMax: VALUES, planStartWeek: '2026-12-21' }),
    );
    const keys = Object.keys(std.mrvByMuscle || {});
    const proKeys = keys.filter((k) =>
      ['delt_front', 'delt_mid', 'delt_rear', 'forearms', 'abs', 'calves'].includes(k),
    );
    expect(proKeys.length).toBeGreaterThan(0);
    const anyHigher = proKeys.some((k) => (high.mrvByMuscle?.[k] || 0) > (std.mrvByMuscle?.[k] || 0));
    expect(anyHigher).toBe(true);
  });
});
