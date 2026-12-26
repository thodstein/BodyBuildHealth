import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ARM_PAIN_CLOSED_LOOP_DISCLAIMER,
  ARM_PAIN_CLOSED_LOOP_SOURCES,
  ARM_PAIN_DECISION_CAP,
  ARM_PAIN_DECISION_KEY,
  ARM_PAIN_RED_FLAGS,
  armPainDecisionLabel,
  clearArmPainDecisions,
  evaluateArmPainClosedLoop,
  latestArmPainDecision,
  loadArmPainDecisions,
  saveArmPainDecision,
  shouldPromptArmPainDecision,
  type ArmPainCheckin,
  type ArmPainDecision,
  type ArmPainRedFlagId,
} from '../arm-pain-feedback.engine';
import { ARM_CHECKIN_KEY, armCheckinTrend, loadArmCheckins, saveArmCheckin } from '../arm-weekly-checkin.engine';

const RAW_ENUM_RE =
  /\b(reduce_volume|swap_exercise|stop_and_doctor|night_pain|sharp_pain|numbness|weakness|swelling|locking|fever|before|during|morning|elbow|wrist|shoulder|painWarn|deload|caution|no_data|none)\b/;

function mk(over: Partial<ArmPainCheckin> = {}): ArmPainCheckin {
  const week = over.week ?? 1;
  const dateIso = over.dateIso ?? '2026-01-06';
  return {
    id: over.id ?? `ci-${week}-${dateIso}`,
    week,
    dateIso,
    ...over,
  };
}

function mkDecision(over: Partial<ArmPainDecision> & Pick<ArmPainDecision, 'week'>): ArmPainDecision {
  return {
    id: over.id ?? `pd-${over.week}`,
    week: over.week,
    dateIso: over.dateIso ?? '2026-01-06',
    action: over.action ?? 'decline',
    painAvgLast2: over.painAvgLast2 ?? null,
    redFlags: over.redFlags ?? [],
    ...over,
  };
}

function ruStrings(e: ReturnType<typeof evaluateArmPainClosedLoop>): string[] {
  return [e.titleRu, e.bodyRu, ...e.whyLinesRu, ...e.options.map((o) => o.labelRu)];
}

describe('arm-pain-feedback: оценка замкнутого контура боли', () => {
  it('одна неделя ≥4/10 — наблюдение без обязательного решения', () => {
    const res = evaluateArmPainClosedLoop([mk({ week: 1, dateIso: '2026-01-06', elbowPain010: 6 })]);
    expect(res.required).toBe(false);
    expect(res.action).toBe('none');
    expect(res.severity).toBe('caution');
    expect(res.weeksHighPain).toBe(1);
    expect(res.painAvgLast2).toBe(6);
    expect(res.options).toEqual([]);
    expect(res.whyLinesRu.join(' ')).toMatch(/нужна вторая неделя/);
  });

  it('две разные недели ≥4/10 — сигнал разгрузки reduce_volume и три опции', () => {
    const res = evaluateArmPainClosedLoop([
      mk({ week: 1, dateIso: '2026-01-06', elbowPain010: 6 }),
      mk({ week: 2, dateIso: '2026-01-13', elbowPain010: 7 }),
    ]);
    expect(res.required).toBe(true);
    expect(res.action).toBe('reduce_volume');
    expect(res.severity).toBe('warn');
    expect(res.weeksHighPain).toBe(2);
    expect(res.painAvgLast2).toBe(6.5);
    expect(res.options.map((o) => o.id)).toEqual(['reduce_volume', 'swap_exercise', 'decline']);
    expect(res.options.find((o) => o.id === 'reduce_volume')?.deltaSets).toBe(-1);
    expect(res.options.find((o) => o.id === 'reduce_volume')?.labelRu).toBe('Снизить объём (−1 сет)');
    expect(res.options.find((o) => o.id === 'swap_exercise')?.labelEn).toBe('Swap exercise');

    const whyRu = res.whyLinesRu.join(' ');
    const whyEn = res.whyLinesEn.join(' ');
    expect(whyRu).toContain('42741895');
    expect(whyRu.toLowerCase()).toContain('наблюдение');
    expect(whyRu).toContain('не диагноз');
    expect(whyEn).toContain('42741895');
    expect(whyEn.toLowerCase()).toContain('not a diagnosis');
    expect(res.sources.join(' ')).toContain('42741895');
    expect(res.sources.join(' ')).toContain('42204597');
    expect(res.sources.join(' ')).toContain('PMC9528703');
    expect(res.titleEn).not.toBe(res.titleRu);
    expect(res.bodyEn).not.toBe(res.bodyRu);
  });

  it('одинаковая неделя дважды ≥4/10 не считается двумя неделями', () => {
    const res = evaluateArmPainClosedLoop([
      mk({ week: 1, dateIso: '2026-01-06', elbowPain010: 8 }),
      mk({ week: 1, dateIso: '2026-01-07', elbowPain010: 7 }),
    ]);
    expect(res.weeksHighPain).toBe(1);
    expect(res.required).toBe(false);
    expect(res.action).toBe('none');
    expect(res.severity).toBe('caution');
    expect(res.options).toEqual([]);
  });

  it('красный флаг night_pain → стоп-нагрузка и к врачу, только подтверждение', () => {
    const res = evaluateArmPainClosedLoop([
      mk({ week: 1, dateIso: '2026-01-06', elbowPain010: 2, redFlags: ['night_pain'] }),
    ]);
    expect(res.required).toBe(true);
    expect(res.action).toBe('stop_and_doctor');
    expect(res.severity).toBe('stop');
    expect(res.redFlags).toEqual(['night_pain']);
    expect(res.options.map((o) => o.id)).toEqual(['decline']);
    expect(res.options[0].labelRu).toBe('Понятно, к врачу');
    expect(res.options.some((o) => o.id === 'reduce_volume' || o.id === 'swap_exercise')).toBe(false);
    expect(res.titleRu).toContain('Стоп, к врачу');
    expect(res.bodyRu).toContain('не диагноз');
    expect(res.whyLinesRu.join(' ')).toContain('к врачу');
    expect(res.whyLinesRu.join(' ')).toContain('не диагноз');
  });

  it('красный флаг старше последних двух чек-инов не держит стоп', () => {
    const res = evaluateArmPainClosedLoop([
      mk({ week: 1, dateIso: '2026-01-06', elbowPain010: 2, redFlags: ['night_pain'] }),
      mk({ week: 2, dateIso: '2026-01-13', elbowPain010: 2 }),
      mk({ week: 3, dateIso: '2026-01-20', elbowPain010: 2 }),
    ]);
    expect(res.action).toBe('none');
    expect(res.severity).toBe('none');
    expect(res.redFlags).toEqual([]);
  });

  it('24/48ч монитор: stop → к врачу; deload → reduce_volume; caution → наблюдение', () => {
    const stop = evaluateArmPainClosedLoop([], { daily: { nightPain: true } });
    expect(stop.required).toBe(true);
    expect(stop.action).toBe('stop_and_doctor');
    expect(stop.severity).toBe('stop');
    expect(stop.redFlags).toEqual(['night_pain']);
    expect(stop.options.map((o) => o.id)).toEqual(['decline']);

    const sharp = evaluateArmPainClosedLoop([], { daily: { sharp: true } });
    expect(sharp.action).toBe('stop_and_doctor');
    expect(sharp.redFlags).toEqual(['sharp_pain']);

    const deload = evaluateArmPainClosedLoop([], { daily: { painDuring: 7, painNextMorning: 2 } });
    expect(deload.required).toBe(true);
    expect(deload.action).toBe('reduce_volume');
    expect(deload.severity).toBe('warn');
    expect(deload.options.map((o) => o.id)).toEqual(['reduce_volume', 'swap_exercise', 'decline']);
    expect(deload.whyLinesRu.join(' ')).toMatch(/разгрузка/);

    const caution = evaluateArmPainClosedLoop([], { daily: { painNextMorning: 2 } });
    expect(caution.required).toBe(false);
    expect(caution.action).toBe('none');
    expect(caution.severity).toBe('caution');
    expect(caution.options).toEqual([]);
  });

  it('live-боль сессии: ≥7 → стоп к врачу; 4–6 → наблюдение без решения', () => {
    const liveStop = evaluateArmPainClosedLoop([], { livePain: { maxElbow: 8 } });
    expect(liveStop.required).toBe(true);
    expect(liveStop.action).toBe('stop_and_doctor');
    expect(liveStop.severity).toBe('stop');
    expect(liveStop.redFlags).toEqual(['sharp_pain']);
    expect(liveStop.options.map((o) => o.id)).toEqual(['decline']);
    expect(liveStop.whyLinesRu.join(' ')).toContain('8/10');

    const wristStop = evaluateArmPainClosedLoop([], { livePain: { maxWrist: 7 } });
    expect(wristStop.action).toBe('stop_and_doctor');

    const liveWatch = evaluateArmPainClosedLoop([], { livePain: { maxElbow: 5 } });
    expect(liveWatch.required).toBe(false);
    expect(liveWatch.action).toBe('none');
    expect(liveWatch.severity).toBe('caution');
    expect(liveWatch.redFlags).toEqual([]);
    expect(liveWatch.whyLinesRu.join(' ')).toContain('5/10');
  });

  it('нет данных → none/no_data-честность, без выдуманного сигнала', () => {
    const res = evaluateArmPainClosedLoop();
    expect(res.required).toBe(false);
    expect(res.action).toBe('none');
    expect(res.severity).toBe('none');
    expect(res.weeksHighPain).toBe(0);
    expect(res.painAvgLast2).toBeNull();
    expect(res.redFlags).toEqual([]);
    expect(res.options).toEqual([]);
    expect(res.sources.length).toBeGreaterThanOrEqual(4);
    expect(res.whyLinesRu.join(' ')).toContain('не диагноз');
  });

  it('нет raw enum в русских строках и детерминизм', () => {
    const cases = [
      evaluateArmPainClosedLoop([
        mk({ week: 1, dateIso: '2026-01-06', elbowPain010: 6 }),
        mk({ week: 2, dateIso: '2026-01-13', elbowPain010: 7 }),
      ]),
      evaluateArmPainClosedLoop([mk({ week: 1, dateIso: '2026-01-06', redFlags: ['night_pain', 'swelling'] })]),
      evaluateArmPainClosedLoop([mk({ week: 1, dateIso: '2026-01-06', elbowPain010: 5 })]),
      evaluateArmPainClosedLoop(),
      evaluateArmPainClosedLoop([], { daily: { nightPain: true } }),
      evaluateArmPainClosedLoop([], { livePain: { maxElbow: 8 } }),
    ];
    for (const c of cases) {
      for (const s of ruStrings(c)) expect(s, s).not.toMatch(RAW_ENUM_RE);
    }
    const input: ArmPainCheckin[] = [
      mk({ week: 1, dateIso: '2026-01-06', elbowPain010: 6 }),
      mk({ week: 2, dateIso: '2026-01-13', elbowPain010: 7 }),
    ];
    expect(evaluateArmPainClosedLoop(input)).toEqual(evaluateArmPainClosedLoop(input));
  });

  it('константы источников и красных флагов честные (PMID/доли/уровень)', () => {
    expect(ARM_PAIN_RED_FLAGS.map((f) => f.id)).toEqual([
      'night_pain',
      'sharp_pain',
      'numbness',
      'weakness',
      'swelling',
      'locking',
      'fever',
    ]);
    for (const f of ARM_PAIN_RED_FLAGS) {
      expect(f.labelRu.length).toBeGreaterThan(0);
      expect(f.labelEn.length).toBeGreaterThan(0);
      expect(f.actionRu).toContain('к врачу');
      expect(f.actionEn.toLowerCase()).toContain('doctor');
    }
    const citations = ARM_PAIN_CLOSED_LOOP_SOURCES.map((s) => `${s.citation} ${s.note}`).join(' ');
    expect(citations).toContain('42741895');
    expect(citations).toContain('42204597');
    expect(citations).toContain('PMC9528703');
    expect(citations).toContain('46');
    expect(citations).toContain('54.3');
    expect(citations).toContain('74');
    expect(citations).toMatch(/не РКИ|эвристика/);
    expect(ARM_PAIN_CLOSED_LOOP_DISCLAIMER).toContain('не диагноз');
    expect(ARM_PAIN_CLOSED_LOOP_DISCLAIMER).toContain('к врачу');
  });
});

describe('arm-pain-feedback: решения (consent-gated storage)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('без согласия не читает и не пишет решения', () => {
    const d = mkDecision({ week: 1, dateIso: '2026-01-06' });
    expect(loadArmPainDecisions()).toEqual([]);
    expect(saveArmPainDecision(d)).toEqual([]);
    expect(localStorage.getItem(ARM_PAIN_DECISION_KEY)).toBeNull();

    localStorage.setItem(ARM_PAIN_DECISION_KEY, JSON.stringify([d]));
    localStorage.setItem('he_arm_consent_v1', '0');
    expect(loadArmPainDecisions()).toEqual([]);
    expect(saveArmPainDecision(d)).toEqual([]);
    expect(JSON.parse(localStorage.getItem(ARM_PAIN_DECISION_KEY) || '[]').length).toBe(1);
  });

  it('save/load roundtrip, upsert по id/неделе, кап 20', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    const d1 = mkDecision({
      id: 'pd-1',
      week: 1,
      dateIso: '2026-01-06',
      action: 'decline',
      painAvgLast2: 6.5,
      redFlags: ['night_pain'],
    });
    const saved = saveArmPainDecision(d1);
    expect(saved).toEqual([d1]);
    expect(loadArmPainDecisions()).toEqual([d1]);

    const d2 = mkDecision({
      id: 'pd-2',
      week: 1,
      dateIso: '2026-01-07',
      action: 'reduce_volume',
      painAvgLast2: 6.5,
    });
    expect(saveArmPainDecision(d2).length).toBe(1);
    expect(loadArmPainDecisions()[0].action).toBe('reduce_volume');

    const d3 = mkDecision({
      id: 'pd-2',
      week: 2,
      dateIso: '2026-01-14',
      action: 'swap_exercise',
      painAvgLast2: 5,
    });
    const afterD3 = saveArmPainDecision(d3);
    expect(afterD3.length).toBe(1);
    expect(afterD3[0].week).toBe(2);
    expect(afterD3[0].action).toBe('swap_exercise');

    for (let w = 3; w <= 30; w++) {
      saveArmPainDecision(
        mkDecision({
          id: `pd-${w}`,
          week: w,
          dateIso: `2026-01-${String(((w - 1) % 28) + 1).padStart(2, '0')}`,
          action: w % 2 ? 'decline' : 'reduce_volume',
        }),
      );
    }
    expect(loadArmPainDecisions().length).toBe(ARM_PAIN_DECISION_CAP);
    expect(JSON.parse(localStorage.getItem(ARM_PAIN_DECISION_KEY) as string).length).toBe(ARM_PAIN_DECISION_CAP);
  });

  it('битые записи/стор и ошибка записи → честный пустой результат', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    localStorage.setItem(ARM_PAIN_DECISION_KEY, '{broken');
    expect(loadArmPainDecisions()).toEqual([]);

    localStorage.setItem(
      ARM_PAIN_DECISION_KEY,
      JSON.stringify([
        { id: '', week: 1, dateIso: '2026-01-06', action: 'decline', painAvgLast2: null, redFlags: [] },
        { id: 'bad-week', week: 0, dateIso: '2026-01-06', action: 'decline', painAvgLast2: null, redFlags: [] },
        {
          id: 'bad-action',
          week: 1,
          dateIso: '2026-01-06',
          action: 'stop_and_doctor',
          painAvgLast2: null,
          redFlags: [],
        },
        {
          id: 'ok',
          week: 2,
          dateIso: '2026-01-13',
          action: 'decline',
          painAvgLast2: 'x',
          redFlags: ['night_pain', 'night_pain', 'hacked'],
        },
      ]),
    );
    const loaded = loadArmPainDecisions();
    expect(loaded.length).toBe(1);
    expect(loaded[0]).toMatchObject({
      id: 'ok',
      week: 2,
      action: 'decline',
      painAvgLast2: null,
      redFlags: ['night_pain'],
    });

    const before = localStorage.getItem(ARM_PAIN_DECISION_KEY);
    expect(
      saveArmPainDecision({
        id: '',
        week: 1,
        dateIso: '2026-01-06',
        action: 'decline',
        painAvgLast2: null,
        redFlags: [],
      }),
    ).toEqual([]);
    expect(localStorage.getItem(ARM_PAIN_DECISION_KEY)).toBe(before);

    const realSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === ARM_PAIN_DECISION_KEY) throw new Error('QuotaExceededError');
      return realSetItem(key, value);
    });
    try {
      expect(saveArmPainDecision(mkDecision({ id: 'pd-fail', week: 5 }))).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it('latestArmPainDecision / shouldPromptArmPainDecision / подписи / clear', () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    const warn = evaluateArmPainClosedLoop([
      mk({ week: 1, dateIso: '2026-01-06', elbowPain010: 6 }),
      mk({ week: 2, dateIso: '2026-01-13', elbowPain010: 7 }),
    ]);
    const stop = evaluateArmPainClosedLoop([mk({ week: 3, dateIso: '2026-01-20', redFlags: ['night_pain'] })]);

    expect(latestArmPainDecision([])).toBeNull();
    expect(latestArmPainDecision(null)).toBeNull();
    expect(shouldPromptArmPainDecision(warn, null, 3)).toBe(true);
    expect(shouldPromptArmPainDecision(warn, null)).toBe(true);
    expect(shouldPromptArmPainDecision({ ...warn, required: false }, null, 3)).toBe(false);

    const d2 = saveArmPainDecision(mkDecision({ id: 'd2', week: 2, dateIso: '2026-01-13', action: 'decline' }))[0];
    expect(shouldPromptArmPainDecision(warn, d2, 2)).toBe(false);
    expect(shouldPromptArmPainDecision(warn, d2, 3)).toBe(true);
    expect(latestArmPainDecision([d2], 2)?.id).toBe('d2');
    expect(latestArmPainDecision([d2], 3)).toBeNull();

    const ack = saveArmPainDecision(
      mkDecision({ id: 'd3', week: 3, dateIso: '2026-01-20', action: 'decline', redFlags: ['night_pain'] }),
    )[0];
    expect(latestArmPainDecision(loadArmPainDecisions())?.id).toBe('d3');
    expect(shouldPromptArmPainDecision(stop, ack, 3)).toBe(false);
    expect(shouldPromptArmPainDecision(stop, ack, 4)).toBe(true);

    expect(armPainDecisionLabel('reduce_volume')).toBe('Снизить объём (−1 сет)');
    expect(armPainDecisionLabel('reduce_volume', 'en')).toBe('Reduce volume (−1 set)');
    expect(armPainDecisionLabel('swap_exercise')).toBe('Заменить упражнение');
    expect(armPainDecisionLabel('swap_exercise', 'en')).toBe('Swap exercise');
    expect(armPainDecisionLabel('decline')).toBe('Отклонено');
    expect(armPainDecisionLabel('decline', 'en')).toBe('Declined');

    clearArmPainDecisions();
    expect(localStorage.getItem(ARM_PAIN_DECISION_KEY)).toBeNull();
    expect(loadArmPainDecisions()).toEqual([]);
  });
});

describe('arm-weekly-checkin: поля боли сохраняются и чистятся', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('he_arm_consent_v1', '1');
  });

  it('painTiming/painRegion/redFlags сохраняются; мусор и дубли отбрасываются', () => {
    const saved = saveArmCheckin({
      id: 'ci-pain',
      week: 2,
      dateIso: '2026-01-13',
      elbowPain010: 6,
      painTiming: 'during',
      painRegion: 'elbow',
      redFlags: ['night_pain', 'swelling', 'night_pain', 'hacked' as any, null as any, 42 as any],
    });
    expect(saved.length).toBe(1);
    const loaded = loadArmCheckins();
    expect(loaded.length).toBe(1);
    expect(loaded[0].painTiming).toBe('during');
    expect(loaded[0].painRegion).toBe('elbow');
    expect(loaded[0].redFlags).toEqual(['night_pain', 'swelling']);
    const raw = JSON.parse(localStorage.getItem(ARM_CHECKIN_KEY) as string);
    expect(raw[0].redFlags).toEqual(['night_pain', 'swelling']);
    expect(JSON.stringify(raw)).not.toContain('hacked');
  });

  it('невалидные painTiming/painRegion/redFlags не попадают в запись', () => {
    const saved = saveArmCheckin({
      id: 'ci-bad-pain',
      week: 1,
      dateIso: '2026-01-06',
      painTiming: 'whenever' as any,
      painRegion: 'knee' as any,
      redFlags: ['hacked' as any, 123 as any],
    });
    expect(saved.length).toBe(1);
    expect(Object.keys(saved[0]).sort()).toEqual(['dateIso', 'id', 'week']);
    const loaded = loadArmCheckins()[0];
    expect(loaded).not.toHaveProperty('painTiming');
    expect(loaded).not.toHaveProperty('painRegion');
    expect(loaded).not.toHaveProperty('redFlags');
  });

  it('старый формат без полей боли не получает лишних ключей', () => {
    localStorage.setItem(
      ARM_CHECKIN_KEY,
      JSON.stringify([{ id: 'legacy', week: 1, dateIso: '2026-01-06', elbowPain010: 3 }]),
    );
    const loaded = loadArmCheckins();
    expect(loaded.length).toBe(1);
    expect(Object.keys(loaded[0]).sort()).toEqual(['dateIso', 'elbowPain010', 'id', 'week']);
    const s = saveArmCheckin({ id: 'legacy2', week: 2, dateIso: '2026-01-13' });
    expect(Object.keys(s[0]).sort()).toEqual(['dateIso', 'id', 'week']);
    expect(armCheckinTrend(loaded).painWarn).toBe(false);
  });

  it('redFlags: whitelist 7, дедуп и кап', () => {
    const all: ArmPainRedFlagId[] = [
      'night_pain',
      'sharp_pain',
      'numbness',
      'weakness',
      'swelling',
      'locking',
      'fever',
    ];
    const saved = saveArmCheckin({
      id: 'ci-all',
      week: 1,
      dateIso: '2026-01-06',
      redFlags: [...all, ...all, 'extra' as any],
    });
    expect(saved[0].redFlags).toEqual(all);
    expect(saved[0].redFlags?.length).toBe(7);
  });
});
