import { describe, expect, it } from 'vitest';
import { createDiagCase, type DiagnosticCase } from '../diagnostic-studio-case';
import { applySnapshotToCase, defaultRetestDue, retestDueMs } from '../diagnostic-studio-case-sync';
import { emptySnapshot, type DiagDirectionSnapshot } from '../diagnostic-studio-stages';

const snapshot = (): DiagDirectionSnapshot => ({
  ...emptySnapshot('wl', new Date('2026-12-28T11:00:00.000Z')),
  facts: [
    {
      id: 'weak:snatch_off_floor',
      kind: 'test',
      label: 'Слабая фаза: Срыв',
      value: 'отмечена в хабе',
      sourceRef: 'he_wl_diagnostics_hub_v1',
    },
    { id: 'ohs', kind: 'test', label: 'OHS', value: '4/6', numeric: 4, unit: 'из 6', sourceRef: 'engine' },
  ],
  hypotheses: [
    {
      id: 'cause:snatch_off_floor',
      label: 'Срыв: Не хватает силы — ...',
      confidence: 'medium',
      supporting: ['ISPP 78% <85%', 'ohs'],
      contradicting: ['мало сигналов'],
      causeRef: 'ta:strength',
    },
  ],
  corrections: [
    {
      id: 'corr:snatch_off_floor:pause_pull',
      priority: 1,
      title: 'Срыв · Пауза-тяга',
      goal: 'Закрыть слабую фазу',
      dose: '4×3 @ 90%',
      cue: 'Держи спину',
      why: 'Движок: сила',
      regression: '90% → 85%',
      progression: '90% → 95%',
      targetTab: 'correction',
      exerciseId: 'pause_pull',
      sourceRef: 'strength-sport-ta-correction-rank.engine.ts',
    },
  ],
  exercises: [
    {
      id: 'ex:snatch_off_floor:pause_pull',
      title: 'Пауза-тяга',
      target: 'Срыв · Сила',
      dosage: '4×3 @ 90%',
      cue: 'Держи спину',
    },
  ],
  technique: {
    error: 'Траектория: Уход вперёд',
    cue: 'Коррекции: ...',
    drill: 'pause_pull → snatch_balance',
    recheck: 'Видео',
  },
  evidenceIds: ['acsm-preparticipation-2015', 'nasm-ces'],
  redFlags: ['острая боль в спине'],
});

describe('diagnostic-studio-case-sync: снимок этапов → кейс', () => {
  it('переносит факты/гипотезы/коррекции/упражнения/технику и красные флаги', () => {
    const base = createDiagCase('wl', new Date('2026-12-28T10:00:00.000Z'));
    const now = new Date('2026-12-28T11:30:00.000Z');
    const next = applySnapshotToCase(base, snapshot(), now);

    expect(next.updatedAt).toBe('2026-12-28T11:30:00.000Z');
    expect(next.facts.map((f) => f.id)).toEqual(['weak:snatch_off_floor', 'ohs']);
    expect(next.facts[1]).toMatchObject({ value: 4, unit: 'из 6', kind: 'test' });
    expect(next.facts[0].at).toBe('2026-12-28T11:30:00.000Z');

    expect(next.hypotheses).toHaveLength(1);
    expect(next.hypotheses[0].supportingFactIds).toEqual(['ohs']);
    expect(next.hypotheses[0].supportingNotes).toEqual(['ISPP 78% <85%']);
    expect(next.hypotheses[0].contradictingNotes).toEqual(['мало сигналов']);
    expect(next.hypotheses[0].confidence).toBe('medium');

    expect(next.corrections[0]).toMatchObject({
      id: 'corr:snatch_off_floor:pause_pull',
      priority: 1,
      dose: '4×3 @ 90%',
      why: 'Движок: сила',
      exerciseId: 'pause_pull',
      targetTab: 'correction',
    });
    expect(next.exercises[0]).toMatchObject({ id: 'ex:snatch_off_floor:pause_pull', dosage: '4×3 @ 90%' });
    expect(next.technique).toMatchObject({ error: 'Траектория: Уход вперёд', drill: 'pause_pull → snatch_balance' });
    expect(next.redFlags).toHaveLength(1);
    expect(next.redFlags[0]).toMatchObject({ action: 'stop', label: 'острая боль в спине' });
    expect(next.evidenceIds?.sort()).toEqual(['acsm-preparticipation-2015', 'nasm-ces']);
  });

  it('сохраняет отметку «перенесено в план» и запланированные ретесты, не дублирует флаги', () => {
    const first = applySnapshotToCase(createDiagCase('wl'), snapshot(), new Date('2026-12-28T11:30:00.000Z'));
    const withPlan: DiagnosticCase = {
      ...first,
      corrections: [{ ...first.corrections[0], appliedAt: '2026-12-29T10:00:00.000Z', appliedVia: 'hub' }],
      retests: [{ id: 'r1', factId: 'OHS', dueAt: '2027-01-10' }],
    };
    const again = applySnapshotToCase(withPlan, snapshot(), new Date('2026-12-30T11:30:00.000Z'));
    expect(again.corrections[0].appliedAt).toBe('2026-12-29T10:00:00.000Z');
    expect(again.corrections[0].appliedVia).toBe('hub');
    expect(again.retests).toEqual(withPlan.retests);
    expect(again.redFlags).toHaveLength(1);
  });

  it('пустой снимок очищает выводы, но не трогает ретесты и прошлые отметки плана; technique сбрасывается', () => {
    const base = applySnapshotToCase(createDiagCase('wl'), snapshot());
    const cleared = applySnapshotToCase(base, emptySnapshot('wl'), new Date('2026-12-31T00:00:00.000Z'));
    expect(cleared.facts).toEqual([]);
    expect(cleared.hypotheses).toEqual([]);
    expect(cleared.corrections).toEqual([]);
    expect(cleared.exercises).toEqual([]);
    expect(cleared.technique).toBeUndefined();
    expect(cleared.redFlags).toHaveLength(1);
  });

  it('даты ретеста: defaultRetestDue(+28) и retestDueMs (date-only → 09:00, мусор → null)', () => {
    expect(defaultRetestDue(28, new Date(2026, 11, 28))).toBe('2027-01-25');
    expect(defaultRetestDue(1, new Date(2026, 11, 31))).toBe('2027-01-01');
    const ms = retestDueMs('2027-01-10');
    expect(ms).not.toBeNull();
    const d = new Date(ms as number);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2027, 0, 10, 9]);
    expect(retestDueMs('')).toBeNull();
    expect(retestDueMs('junk')).toBeNull();
    expect(retestDueMs('2027-01-10T09:00:00.000Z')).toBe(Date.parse('2027-01-10T09:00:00.000Z'));
  });
});
