/**
 * arm-wave21-engine-fixes-2026-12.test.ts — волна 21 (P3-техдолг ARM).
 *
 * Покрывает:
 *  - weeksUntilStart: прошедшая/сегодняшняя дата → 0 (без клампа к 1, P3 #19);
 *  - arm-mobility: структурированный статус applyArmMobilityToProfileSafe и
 *    legacy-обёртка applyArmMobilityToProfile == Safe;
 *  - armlift-ics: детерминированный DTSTAMP от startDate (как ARM-ICS), fallback
 *    на явный opts.now (P3 #20);
 *  - armlift-history: маркер очистки отличает «очищено» от «никогда не было».
 */
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { planWeightCut, weeksUntilStart } from '../arm-competition-prep.engine';
import {
  applyArmMobilityToProfile,
  applyArmMobilityToProfileSafe,
  type ArmMobilityApplyResult,
} from '../arm-mobility.engine';
import { buildArmliftIcs } from '../armlift-ics.engine';
import { buildArmliftSpecBlock } from '../armlift-correction.engine';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import { buildArmBlock } from '../arm-annual';
import {
  DIAG_HISTORY_CLEARED_KEY,
  clearDiagHistory,
  isDiagHistoryCleared,
  loadDiagHistory,
  saveDiagSnapshot,
} from '../armlift-history.engine';

const CONSENT_KEY = 'he_arm_consent_v1';

describe('wave 21 · weeksUntilStart (P3 #19): без молчаливого клампа к 1', () => {
  it('прошлое и сегодня → 0; будущее → ceil(недель); нет/битая дата → null', () => {
    expect(weeksUntilStart('2026-01-15', '2026-01-01')).toBe(0);
    expect(weeksUntilStart('2026-01-15', '2026-01-15')).toBe(0);
    expect(weeksUntilStart('2026-01-01', '2026-01-15')).toBe(2);
    expect(weeksUntilStart('2026-01-01', '2026-01-08')).toBe(1);
    expect(weeksUntilStart('2026-01-01', '2026-01-02')).toBe(1);
    expect(weeksUntilStart(undefined, '')).toBeNull();
    expect(weeksUntilStart(undefined, 'not-a-date')).toBeNull();
    expect(weeksUntilStart('2026-02-31', '2026-03-01')).toBeNull();
    expect(weeksUntilStart('2026-01-01', '2026-02-31')).toBeNull();
  });

  it('review: date-only вокруг перехода на летнее время считается календарными днями (UTC)', () => {
    expect(weeksUntilStart('2027-03-27', '2027-04-03')).toBe(1);
    expect(weeksUntilStart('2027-03-27', '2027-04-04')).toBe(2);
  });

  it('review: пустой fromIso + date-only старт идёт по календарной ветке (без ms/DST off-by-one)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-30T12:00:00'));
    try {
      expect(weeksUntilStart(undefined, '2026-11-06')).toBe(1);
      expect(weeksUntilStart('', '2026-11-06')).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('потребители сохраняют контракт: planWeightCut(weeksOut: 0) → no_data, не фейковая сгонка', () => {
    const plan = planWeightCut({ startKg: 90, targetKg: 85, weeksOut: weeksUntilStart('2026-01-15', '2026-01-01') });
    expect(plan.weeksOut).toBe(0);
    expect(plan.status).toBe('no_data');
    expect(plan.note).toMatch(/дата старта не задана/);
    const future = planWeightCut({ startKg: 90, targetKg: 85, weeksOut: weeksUntilStart('2026-01-01', '2026-01-15') });
    expect(future.weeksOut).toBe(2);
    expect(future.status).toBe('too_fast');
  });
});

describe('wave 21 · arm-mobility (P3 #19): структурированный статус + legacy-обёртка', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Safe возвращает структурированный результат с причиной; legacy string == отображение Safe', () => {
    const noConsent: ArmMobilityApplyResult = applyArmMobilityToProfileSafe(['wrist', 'wrist', 'forearm']);
    expect(noConsent).toEqual({ ok: false, status: 'no_consent', restrictions: ['wrist', 'forearm'] });
    expect(applyArmMobilityToProfile(['wrist'])).toBe('NO_CONSENT');
    expect(localStorage.getItem('he_profile_v2')).toBeNull();

    localStorage.setItem(CONSENT_KEY, '1');
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { health: { mobilityRestrictions: [] } } }));
    const ok = applyArmMobilityToProfileSafe(['wrist', 'wrist']);
    expect(ok).toEqual({ ok: true, status: 'ok', restrictions: ['wrist'] });
    expect(applyArmMobilityToProfile(['forearm'])).toBe('OK');
    const stored = JSON.parse(localStorage.getItem('he_profile_v2')!);
    expect(stored.settings.health.mobilityRestrictions).toEqual(['wrist', 'forearm']);

    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const fail = applyArmMobilityToProfileSafe(['elbow']);
    expect(fail.status).toBe('fail');
    expect(fail.ok).toBe(false);
    expect(applyArmMobilityToProfile(['elbow'])).toBe('FAIL');
  });
});

describe('wave 21 · armlift-ics (P3 #20): детерминированный DTSTAMP от startDate', () => {
  const spec = buildArmliftSpecBlock('thumb', 'saxon_bar', undefined, 4);

  it('startDate → DTSTAMP/UID от даты старта; смена часов/now не меняет байты', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
      const a = buildArmliftIcs(spec, { startDate: '2026-09-21', implement: 'saxon_bar' }) as string;
      vi.setSystemTime(new Date('2030-06-15T23:59:00Z'));
      const b = buildArmliftIcs(spec, { startDate: '2026-09-21', implement: 'saxon_bar' }) as string;
      expect(a).toBe(b);
      expect(a).toContain('DTSTAMP:20260921T000000Z');
      expect(a).toMatch(/UID:armlift-spec-w1-20260921@bodybuildhealth/);
      expect(a).toContain('DTSTART;VALUE=DATE:20260921');
      expect(a).not.toContain('DTSTAMP:20260101');
    } finally {
      vi.useRealTimers();
    }
    // Явный opts.now при переданной startDate не перебивает детерминированную дату старта.
    const c = buildArmliftIcs(spec, { startDate: '2026-09-21', now: new Date('2026-12-18T01:02:03Z') }) as string;
    expect(c).toContain('DTSTAMP:20260921T000000Z');
    expect(c).not.toContain('DTSTAMP:20261218T010203Z');
  });

  it('без startDate: явный opts.now → UTC-таймстемп; битая startDate → fallback на opts.now', () => {
    const withNow = buildArmliftIcs(spec, { now: new Date('2026-12-18T01:02:03Z') }) as string;
    expect(withNow).toContain('DTSTAMP:20261218T010203Z');
    expect(withNow).toMatch(/UID:armlift-spec-w1-\d{8}@bodybuildhealth/);
    const badStart = buildArmliftIcs(spec, {
      startDate: 'not-a-date',
      now: new Date('2026-12-18T01:02:03Z'),
    }) as string;
    expect(badStart).toContain('DTSTAMP:20261218T010203Z');
    expect(() => buildArmliftIcs(spec, {})).not.toThrow();
  });
});

describe('wave 21 · armlift-history: маркер очистки истории', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('«никогда не было» (маркера нет) ≠ «очищено» (маркер 1); новый save снимает маркер', () => {
    localStorage.setItem(CONSENT_KEY, '1');
    expect(isDiagHistoryCleared()).toBe(false);
    expect(loadDiagHistory()).toEqual([]);
    saveDiagSnapshot({ date: '2026-12-10', implement: 'hub', weakLink: 'thumb', cause: 'volume' });
    clearDiagHistory();
    expect(localStorage.getItem(DIAG_HISTORY_CLEARED_KEY)).toBe('1');
    expect(isDiagHistoryCleared()).toBe(true);
    expect(loadDiagHistory()).toEqual([]);
    saveDiagSnapshot({ date: '2026-12-12', implement: 'hub', weakLink: 'thumb', cause: 'volume' });
    expect(isDiagHistoryCleared()).toBe(false);
    expect(loadDiagHistory()).toHaveLength(1);
  });
});

describe('wave 21 · review: non-exact цикл без согласия не применяет пресет/floor цикла', () => {
  const input = {
    discipline: 'armwrestling',
    patternId: 'arm_4_upper_lower',
    level: 'intermediate',
    goal: 'peaking',
    technique: 'balanced',
    weeks: 8,
    cycleId: 'tableready_12',
  } as any;

  it('finalizeArmPlan без consent не добавляет [arm-taper] и rationale пресета; с consent — добавляет', () => {
    const noConsent = finalizeArmPlan(buildArmPlan(input), { level: 'intermediate' } as any);
    expect(JSON.stringify(noConsent.weeks)).not.toContain('[arm-taper:');
    expect((noConsent.rationale || []).join('\n')).not.toContain('Тейпер-пресет');

    const consent = finalizeArmPlan(buildArmPlan({ ...input, cycleConsent: true }), {
      level: 'intermediate',
    } as any);
    expect(JSON.stringify(consent.weeks)).toContain('[arm-taper:');
    expect((consent.rationale || []).join('\n')).toContain('Тейпер-пресет');
  });

  it('buildArmBlock с taperEnabled: non-exact цикл без consent — классический тейпер не пропускается', () => {
    const res = buildArmBlock(
      { blockKey: 'b', weeks: 8, phase: 'peaking' } as any,
      {
        discipline: 'armwrestling',
        level: 'intermediate',
        technique: 'balanced',
        planStartWeek: '2026-01-05',
        taperEnabled: true,
        taperWeeks: 2,
        cycleId: 'tableready_12',
      } as any,
      { level: 'intermediate' } as any,
    );
    expect(res.taperApplied).toBe(true);
    const rationale = ((res.armPlan as any).rationale || []).join('\n');
    expect(rationale).not.toContain('Тейпер-пресет');
    // Классическая кривая применена — недели хвоста размечены [arm-taper:.
    expect(JSON.stringify(((res.armPlan as any).weeks || []).slice(-2))).toContain('[arm-taper:');
  });
});
