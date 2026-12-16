/**
 * ta-evidence-registry-2026-12.test.ts — P0-5: реестр доказательности,
 * теги в авторегуляции/тейпере, Type4 в барпасе, честные формулировки позы.
 */
import { describe, expect, it } from 'vitest';
import type { StrengthSportEvidenceTag } from '../strength-sport.types';
import {
  EVIDENCE_ACWR,
  EVIDENCE_BAR_PATH,
  EVIDENCE_E1RM,
  EVIDENCE_HRV,
  EVIDENCE_LEVEL_RU,
  EVIDENCE_OPENER,
  EVIDENCE_POSE,
  EVIDENCE_TAPER,
  EVIDENCE_VBT20,
  EVIDENCE_WEIGHT_CUT,
  evidenceTagText,
} from '../strength-sport-evidence';
import { buildAutoregulation } from '../strength-sport-ta-autoregulation.engine';
import { WL_TAPER_EVIDENCE, WINWOOD_TAPER_EVIDENCE } from '../strength-sport-taper.engine';
import { TRAJECTORY_LABELS, classifyTrajectoryType } from '../strength-sport-barpath.engine';
import { POSE_EVIDENCE } from '../strength-sport-pose.engine';

const LEVELS: StrengthSportEvidenceTag['level'][] = ['high', 'moderate', 'low', 'very_low', 'expert', 'heuristic'];

const ALL_TAGS: Array<[string, StrengthSportEvidenceTag]> = [
  ['VBT20', EVIDENCE_VBT20],
  ['ACWR', EVIDENCE_ACWR],
  ['HRV', EVIDENCE_HRV],
  ['E1RM', EVIDENCE_E1RM],
  ['TAPER', EVIDENCE_TAPER],
  ['WEIGHT_CUT', EVIDENCE_WEIGHT_CUT],
  ['POSE', EVIDENCE_POSE],
  ['BAR_PATH', EVIDENCE_BAR_PATH],
  ['OPENER', EVIDENCE_OPENER],
];

describe('реестр доказательности strength-sport', () => {
  it('EVIDENCE_LEVEL_RU покрывает все уровни', () => {
    for (const lv of LEVELS) expect(EVIDENCE_LEVEL_RU[lv]).toBeTruthy();
  });

  it('все 9 тегов имеют непустые source/design/note и допустимый level', () => {
    expect(ALL_TAGS).toHaveLength(9);
    for (const [name, tag] of ALL_TAGS) {
      expect(tag.source.trim().length, name).toBeGreaterThan(0);
      expect(tag.design.trim().length, name).toBeGreaterThan(0);
      expect(tag.note?.trim().length ?? 0, name).toBeGreaterThan(0);
      expect(LEVELS, name).toContain(tag.level);
    }
  });

  it('evidenceTagText содержит источник, дизайн, уровень RU и note', () => {
    for (const [name, tag] of ALL_TAGS) {
      const text = evidenceTagText(tag);
      expect(text, name).toContain(tag.source);
      expect(text, name).toContain(tag.design);
      expect(text, name).toContain(EVIDENCE_LEVEL_RU[tag.level]);
      expect(text, name).toContain(tag.note!);
    }
    expect(evidenceTagText({ source: 's', design: 'd', level: 'high' })).toBe('s · d · уровень: высокий');
  });
});

describe('авторегуляция: evidence-теги и неизменное поведение советов', () => {
  it('возвращает evidence acwr/vbt/hrv/e1rm с их уровнями', () => {
    const r = buildAutoregulation({
      acwr: { ratio: 1.7, zone: 'dangerous' },
      velocityLossPct: 25,
      hrv: { zone: 'caution' },
      diaryTrend: [{ lift: 'snatch', changePct: -7 }],
    })!;
    expect(r).not.toBeNull();
    expect(r.level).toBe('high');
    expect(r.evidence).toBeTruthy();
    expect(r.evidence!.acwr).toEqual(EVIDENCE_ACWR);
    expect(r.evidence!.vbt).toEqual(EVIDENCE_VBT20);
    expect(r.evidence!.hrv).toEqual(EVIDENCE_HRV);
    expect(r.evidence!.e1rm).toEqual(EVIDENCE_E1RM);
    expect(r.evidence!.acwr.level).toBe('heuristic');
    expect(r.evidence!.vbt.level).toBe('low');
    expect(r.evidence!.hrv.level).toBe('low');
    expect(r.evidence!.e1rm.level).toBe('heuristic');
  });

  it('источники HRV разведены: SR/MA 34639599 + наблюдения 33383719/21273908', () => {
    const r = buildAutoregulation({ hrv: { zone: 'dangerous' } })!;
    expect(r.source).toContain('34639599');
    expect(r.source).toContain('33383719');
    expect(r.source).toContain('21273908');
  });

  it('поведение флагов/советов/уровня не изменилось', () => {
    expect(buildAutoregulation({})).toBeNull();
    expect(buildAutoregulation({ acwr: { ratio: 1.1, zone: 'optimal' } })).toBeNull();

    const acwr = buildAutoregulation({ acwr: { ratio: 1.7, zone: 'dangerous' } })!;
    expect(acwr.level).toBe('high');
    expect(acwr.flags.join(' ')).toContain('ACWR dangerous');
    expect(acwr.advice.join(' ')).toContain('×0.60');

    const vbt = buildAutoregulation({ velocityLossPct: 25 })!;
    expect(vbt.level).toBe('caution');
    expect(vbt.advice.join(' ')).toContain('Pareja-Blanco');

    const vbtHigh = buildAutoregulation({ velocityLossPct: 35 })!;
    expect(vbtHigh.level).toBe('high');

    const hrv = buildAutoregulation({ hrv: { zone: 'dangerous' } })!;
    expect(hrv.level).toBe('high');
    expect(hrv.advice.join(' ')).toContain('advisory');

    const trend = buildAutoregulation({ diaryTrend: [{ lift: 'snatch', changePct: -7 }] })!;
    expect(trend.level).toBe('caution');
    expect(trend.advice.join(' ')).toContain('−5%');
  });
});

describe('тейпер: evidence-теги', () => {
  it('WL_TAPER_EVIDENCE / WINWOOD_TAPER_EVIDENCE экспортируются и валидны', () => {
    for (const tag of [WL_TAPER_EVIDENCE, WINWOOD_TAPER_EVIDENCE]) {
      expect(tag.source.trim().length).toBeGreaterThan(0);
      expect(tag.design.trim().length).toBeGreaterThan(0);
      expect(tag.note?.trim().length ?? 0).toBeGreaterThan(0);
      expect(LEVELS).toContain(tag.level);
    }
    expect(WL_TAPER_EVIDENCE).toEqual(EVIDENCE_TAPER);
    expect(WINWOOD_TAPER_EVIDENCE).toEqual(EVIDENCE_TAPER);
  });
});

describe('барпас: Type4 и evidence', () => {
  it('4+ пересечений → type4, метка «Тип 4», evidence', () => {
    const c = classifyTrajectoryType([-1, 1, -1, 1, -1]);
    expect(c.type).toBe('type4');
    expect(c.label).toContain('Тип 4');
    expect(c.label).toBe(TRAJECTORY_LABELS.type4);
    expect(c.isOptimal).toBe(false);
    expect(c.evidence).toEqual(EVIDENCE_BAR_PATH);
  });

  it('типы 1–3 и unknown + evidence во всех ветвях', () => {
    const t2 = classifyTrajectoryType([0.2, 0.5, 0.8, 0.6, 0.3]);
    expect(t2.type).toBe('type2');
    expect(t2.evidence).toEqual(EVIDENCE_BAR_PATH);

    const t1 = classifyTrajectoryType([-1, 1, -1]);
    expect(t1.type).toBe('type1');
    expect(t1.evidence).toEqual(EVIDENCE_BAR_PATH);

    const t3 = classifyTrajectoryType([-1, 1, -1, 1]);
    expect(t3.type).toBe('type3');
    expect(t3.evidence).toEqual(EVIDENCE_BAR_PATH);

    const less = classifyTrajectoryType([1, 2]);
    expect(less.type).toBe('unknown');
    expect(less.evidence).toEqual(EVIDENCE_BAR_PATH);

    const empty = classifyTrajectoryType([]);
    expect(empty.type).toBe('unknown');
    expect(empty.evidence).toEqual(EVIDENCE_BAR_PATH);
  });
});

describe('поза: evidence-константа', () => {
  it('POSE_EVIDENCE привязан к EVIDENCE_POSE', () => {
    expect(POSE_EVIDENCE).toEqual(EVIDENCE_POSE);
  });
});
