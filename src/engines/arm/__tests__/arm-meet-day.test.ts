/**
 * arm-meet-day.test.ts — wave 9: день старта (meet-day) в arm-competition-prep.engine.
 *
 * Источники чисел: WAF Rules & Regulations 2026 (разд. 1.4 — взвешивание в ноль без
 * скидки на одежду; 1.4.2 — окно 24–30 ч; 1.4.6 — максимум одна весовая выше;
 * 1.4.7 — мульти-зачёт; 1.5 — возраст по календарному году) через arm-waf.engine,
 * плюс существующие ARM-движки (arm-warmup, arm-contest-sim, arm-pain-monitor).
 * Восстановление/питьё — общая спортивная практика без манипуляций водой/натрием.
 */
import { describe, expect, it } from 'vitest';
import {
  ARM_MEET_DAY_CHECKLIST,
  ARM_MEET_DAY_DISCLAIMER,
  buildArmMeetDayPlan,
  legsAnchorBlock,
  planWeightCut,
  prepPhaseForWeeksOut,
  weeksUntilStart,
} from '../arm-competition-prep.engine';
import { WAF_WEIGH_IN_WINDOW_HOURS, wafAgeGroupFor, wafMultiEntryNote } from '../arm-waf.engine';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import { SourceFileReader } from './helpers/source-reader';

const PHASES = ['week', 'day_before', 'weigh_in', 'warmup', 'table'];

describe('arm-competition-prep: meet-day чек-лист', () => {
  it('12–18 пунктов, уникальные id, все фазы, непустые text/source', () => {
    expect(ARM_MEET_DAY_CHECKLIST.length).toBeGreaterThanOrEqual(12);
    expect(ARM_MEET_DAY_CHECKLIST.length).toBeLessThanOrEqual(18);
    const ids = new Set(ARM_MEET_DAY_CHECKLIST.map((i) => i.id));
    expect(ids.size).toBe(ARM_MEET_DAY_CHECKLIST.length);
    for (const item of ARM_MEET_DAY_CHECKLIST) {
      expect(PHASES, item.id).toContain(item.phase);
      expect(item.text.trim().length, item.id).toBeGreaterThan(0);
      expect(item.source.trim().length, item.id).toBeGreaterThan(0);
    }
    for (const phase of PHASES) {
      expect(
        ARM_MEET_DAY_CHECKLIST.some((i) => i.phase === phase),
        phase,
      ).toBe(true);
    }
  });

  it('ключевые правила WAF 2026 и ссылки на ARM-движки; без выдуманных дозировок (мл/мг/л)', () => {
    const all = ARM_MEET_DAY_CHECKLIST.map((i) => `${i.text} ${i.source}`).join('\n');
    for (const token of ['1.4.2', '1.4.6', '1.4.7', '1.5', '24–30', 'в ноль', 'водой/натрием']) {
      expect(all, token).toContain(token);
    }
    expect(all).toMatch(/arm-warmup\.engine\.ts/);
    expect(all).toMatch(/arm-contest-sim\.engine\.ts/);
    expect(all).toMatch(/arm-pain-monitor\.engine\.ts/);
    expect(all).not.toMatch(/\d+(?:[.,]\d+)?\s*(?:мл|мг|л)\b/i);
  });
});

describe('arm-competition-prep: buildArmMeetDayPlan', () => {
  it('полный вход: детерминизм, окно 24–30 ч, шаги по фазам, multiEntryNote из arm-waf', () => {
    const input = {
      ageYears: 45,
      sex: 'male',
      para: 'none',
      weighInIso: '2026-12-19T10:00:00',
      startIso: '2026-12-20T12:00:00',
      weightClassKg: 80,
      bodyWeightKg: 78.5,
    };
    const a = buildArmMeetDayPlan(input);
    const b = buildArmMeetDayPlan(input);
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));

    expect(a.steps.map((s) => s.phase)).toEqual(PHASES);
    for (const step of a.steps) {
      expect(step.id).toBe(step.phase);
      expect(step.title.trim().length, step.phase).toBeGreaterThan(0);
      expect(step.lines.length, step.phase).toBeGreaterThan(0);
    }

    expect(a.weighInWindow.minHours).toBe(WAF_WEIGH_IN_WINDOW_HOURS.min);
    expect(a.weighInWindow.maxHours).toBe(WAF_WEIGH_IN_WINDOW_HOURS.max);
    expect(a.weighInWindow.minHours).toBe(24);
    expect(a.weighInWindow.maxHours).toBe(30);
    expect(a.weighInWindow.note).toContain('24–30 ч');
    expect(a.weighInWindow.note).toContain('26 ч');

    expect(a.multiEntryNote).toBe(wafMultiEntryNote(wafAgeGroupFor(45)));
    expect(a.multiEntryNote).toBeTruthy();
    expect(a.multiEntryNote).toMatch(/Masters/);

    expect(a.warnings).toEqual([]);
    expect(a.disclaimer).toBe(ARM_MEET_DAY_DISCLAIMER);
    expect(a.checklist).toEqual(ARM_MEET_DAY_CHECKLIST);

    const weighIn = a.steps.find((s) => s.phase === 'weigh_in')!;
    expect(weighIn.lines.join('\n')).toMatch(/78\.5 кг.*80 кг/);
    const warmup = a.steps.find((s) => s.phase === 'warmup')!;
    expect(warmup.lines.join('\n')).toMatch(/Протокол разминки:\s*12 мин/);
    expect(warmup.lines.join('\n')).not.toMatch(/buildArmWarmup|arm-warmup\.engine\.ts/);
  });

  it('weighInIso вне окна 24–30 ч → предупреждение (раньше, позже, после старта)', () => {
    const early = buildArmMeetDayPlan({
      weighInIso: '2026-12-18T00:00:00',
      startIso: '2026-12-20T00:00:00',
    });
    expect(early.warnings).toHaveLength(1);
    expect(early.warnings[0]).toMatch(/раньше окна/);
    expect(early.warnings[0]).toMatch(/48 ч/);
    expect(early.warnings[0]).toMatch(/24–30 ч/);
    expect(early.weighInWindow.note).toContain('48 ч');
    expect(early.weighInWindow.note).toMatch(/раньше окна 24–30 ч/);
    expect(early.weighInWindow.note).not.toContain('в окне');

    const late = buildArmMeetDayPlan({
      weighInIso: '2026-12-20T00:00:00',
      startIso: '2026-12-20T12:00:00',
    });
    expect(late.warnings).toHaveLength(1);
    expect(late.warnings[0]).toMatch(/позже окна/);
    expect(late.warnings[0]).toMatch(/12 ч/);
    expect(late.weighInWindow.note).toMatch(/позже окна 24–30 ч/);
    expect(late.weighInWindow.note).toContain('12 ч');
    expect(late.weighInWindow.note).not.toContain('в окне');

    const afterStart = buildArmMeetDayPlan({
      weighInIso: '2026-12-21',
      startIso: '2026-12-20',
    });
    expect(afterStart.warnings[0]).toMatch(/позже старта/);
    expect(afterStart.weighInWindow.note).toMatch(/после старта/);
    expect(afterStart.weighInWindow.note).not.toContain('в окне');
  });

  it('сырые часы vs округление: 23ч57м/30ч03м вне окна, 24/30 ч ровно в окне, +2 мин после старта — после старта без -0', () => {
    const nearMinLate = buildArmMeetDayPlan({
      weighInIso: '2026-12-19T00:03:00',
      startIso: '2026-12-20T00:00:00', // 23 ч 57 мин
    });
    expect(nearMinLate.warnings).toHaveLength(1);
    expect(nearMinLate.warnings[0]).toMatch(/позже окна/);
    expect(nearMinLate.weighInWindow.note).toMatch(/позже окна 24–30 ч/);
    expect(nearMinLate.weighInWindow.note).not.toContain('в окне');

    const nearMaxEarly = buildArmMeetDayPlan({
      weighInIso: '2026-12-19T00:00:00',
      startIso: '2026-12-20T06:03:00', // 30 ч 03 мин
    });
    expect(nearMaxEarly.warnings).toHaveLength(1);
    expect(nearMaxEarly.warnings[0]).toMatch(/раньше окна/);
    expect(nearMaxEarly.weighInWindow.note).toMatch(/раньше окна 24–30 ч/);
    expect(nearMaxEarly.weighInWindow.note).not.toContain('в окне');

    const exactMin = buildArmMeetDayPlan({
      weighInIso: '2026-12-19T00:00:00',
      startIso: '2026-12-20T00:00:00', // ровно 24 ч
    });
    expect(exactMin.warnings).toEqual([]);
    expect(exactMin.weighInWindow.note).toContain('в окне 24–30 ч');
    expect(exactMin.weighInWindow.note).toContain('24 ч');

    const exactMax = buildArmMeetDayPlan({
      weighInIso: '2026-12-19T00:00:00',
      startIso: '2026-12-20T06:00:00', // ровно 30 ч
    });
    expect(exactMax.warnings).toEqual([]);
    expect(exactMax.weighInWindow.note).toContain('в окне 24–30 ч');
    expect(exactMax.weighInWindow.note).toContain('30 ч');

    const twoMinAfter = buildArmMeetDayPlan({
      weighInIso: '2026-12-20T00:02:00',
      startIso: '2026-12-20T00:00:00', // через 2 мин после старта
    });
    expect(twoMinAfter.warnings).toHaveLength(1);
    expect(twoMinAfter.warnings[0]).toMatch(/позже старта/);
    expect(twoMinAfter.warnings[0]).not.toContain('-0');
    expect(twoMinAfter.weighInWindow.note).toMatch(/после старта/);
    expect(twoMinAfter.weighInWindow.note).not.toContain('-0');
    expect(twoMinAfter.weighInWindow.note).not.toContain('в окне');
  });

  it('таймстемп с несуществующей календарной датой отклоняется; валидная дата работает', () => {
    const badWeighIn = buildArmMeetDayPlan({
      weighInIso: '2026-02-31T10:00:00',
      startIso: '2026-03-01T10:00:00',
    });
    expect(badWeighIn.warnings).toHaveLength(1);
    expect(badWeighIn.warnings[0]).toMatch(/Дата взвешивания «2026-02-31T10:00:00» некорректна/);
    expect(badWeighIn.weighInWindow.note).toContain('24–30 ч');
    expect(badWeighIn.weighInWindow.note).not.toMatch(/после старта|раньше окна|позже окна/);

    const badStart = buildArmMeetDayPlan({
      weighInIso: '2026-03-01T10:00:00',
      startIso: '2026-02-31T10:00:00',
    });
    expect(badStart.warnings).toHaveLength(1);
    expect(badStart.warnings[0]).toMatch(/Дата старта «2026-02-31T10:00:00» некорректна/);

    const good = buildArmMeetDayPlan({
      weighInIso: '2026-03-01T10:00:00',
      startIso: '2026-03-02T12:00:00',
    });
    expect(good.warnings).toEqual([]);
    expect(good.weighInWindow.note).toContain('в окне 24–30 ч');
    expect(good.weighInWindow.note).toContain('26 ч');
  });

  it('границы окна 24 и 30 ч включительно — без предупреждения', () => {
    const minEdge = buildArmMeetDayPlan({ weighInIso: '2026-12-19', startIso: '2026-12-20' });
    expect(minEdge.warnings).toEqual([]);
    expect(minEdge.weighInWindow.note).toContain('24 ч');

    const maxEdge = buildArmMeetDayPlan({
      weighInIso: '2026-12-19T12:00:00',
      startIso: '2026-12-20T18:00:00',
    });
    expect(maxEdge.warnings).toEqual([]);
    expect(maxEdge.weighInWindow.note).toContain('30 ч');
  });

  it('некорректные даты → предупреждение, не исключение', () => {
    expect(() => buildArmMeetDayPlan({ startIso: 'not-a-date', weighInIso: '2026-02-31' })).not.toThrow();
    const r = buildArmMeetDayPlan({ startIso: 'not-a-date', weighInIso: '2026-02-31' });
    expect(r.warnings).toHaveLength(2);
    expect(r.warnings.join(' ')).toMatch(/некорректна/);
    expect(r.steps).toHaveLength(5);
    expect(r.weighInWindow.note).toContain('24–30 ч');

    const noStart = buildArmMeetDayPlan({ weighInIso: '2026-12-19' });
    expect(noStart.warnings[0]).toMatch(/Дата старта не указана/);

    const onlyStart = buildArmMeetDayPlan({ startIso: '2026-12-20' });
    expect(onlyStart.warnings).toEqual([]);
    expect(onlyStart.weighInWindow.note).toContain('24–30 ч');
  });

  it('пустой/null/битый вход — безопасно, шаги из чек-листа с общей подсказкой', () => {
    for (const input of [undefined, null, {}, 'bad' as never, 42 as never]) {
      const r = buildArmMeetDayPlan(input as never);
      expect(r.steps.map((s) => s.phase)).toEqual(PHASES);
      expect(r.steps.every((s) => s.lines.length > 0)).toBe(true);
      expect(r.warnings).toEqual([]);
      expect(r.multiEntryNote).toBeNull();
      expect(r.weighInWindow.note).toContain('24–30 ч');
      expect(r.disclaimer).toBe(ARM_MEET_DAY_DISCLAIMER);
      expect(r.checklist).toEqual(ARM_MEET_DAY_CHECKLIST);
    }
  });

  it('возраст/Para: master 45 → текст мульти-зачёта; Para PID → только Para-классы; неизвестный Para → предупреждение', () => {
    const master = buildArmMeetDayPlan({ ageYears: 45 });
    expect(master.multiEntryNote).toBe(wafMultiEntryNote(wafAgeGroupFor(45)));
    expect(master.multiEntryNote).toMatch(/Masters/);

    const senior = buildArmMeetDayPlan({ ageYears: 28 });
    expect(senior.multiEntryNote).toBeNull();

    const para = buildArmMeetDayPlan({ ageYears: 30, para: 'PID' });
    expect(para.multiEntryNote).toBe(wafMultiEntryNote(wafAgeGroupFor(30), 'PID'));
    expect(para.multiEntryNote).toMatch(/Para-атлет/);

    const badPara = buildArmMeetDayPlan({ ageYears: 30, para: 'XYZ' });
    expect(badPara.warnings.join(' ')).toMatch(/Para-класс «XYZ» не распознан/);
    expect(badPara.multiEntryNote).toBeNull();
  });

  it('вес выше потолка категории → предупреждение и строка в шаге взвешивания', () => {
    const r = buildArmMeetDayPlan({ weightClassKg: 80, bodyWeightKg: 83.5 });
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/выше потолка категории 80 кг на 3\.5 кг/);
    expect(r.warnings[0]).toMatch(/1\.4\.6/);
    const weighIn = r.steps.find((s) => s.phase === 'weigh_in')!;
    expect(weighIn.lines.some((l) => /3\.5 кг/.test(l) && /1\.4\.6/.test(l))).toBe(true);
  });

  it('дисклеймер: не медицинская рекомендация, без манипуляций водой/натрием, врач при обезвоживании/боли', () => {
    expect(ARM_MEET_DAY_DISCLAIMER).toMatch(/не медицинская рекомендация/i);
    expect(ARM_MEET_DAY_DISCLAIMER).toMatch(/водой\/натрием/);
    expect(ARM_MEET_DAY_DISCLAIMER).toMatch(/врача\/диетолога/);
    expect(ARM_MEET_DAY_DISCLAIMER).toMatch(/обезвоживания/);
    expect(ARM_MEET_DAY_DISCLAIMER).toMatch(/WAF 2026/);
    const r = buildArmMeetDayPlan({});
    expect(r.disclaimer).toBe(ARM_MEET_DAY_DISCLAIMER);
    expect(r.disclaimer).not.toMatch(/\d+(?:[.,]\d+)?\s*(?:мл|мг)\b/i);
  });

  it('существующие экспорты движка сохранены (additive)', () => {
    expect(typeof planWeightCut).toBe('function');
    expect(typeof weeksUntilStart).toBe('function');
    expect(typeof prepPhaseForWeeksOut).toBe('function');
    expect(typeof legsAnchorBlock).toBe('function');
    expect(typeof buildArmMeetDayPlan).toBe('function');
  });

  it('weeksUntilStart: прошедшая/сегодняшняя дата → 0, будущее ≥ 1 (P3 #19)', () => {
    const today = localIsoDate();
    expect(weeksUntilStart(today, today)).toBe(0);
    expect(weeksUntilStart(shiftIsoDate(today, 10), today)).toBe(0);
    expect(weeksUntilStart(today, shiftIsoDate(today, 1))).toBe(1);
    expect(weeksUntilStart(today, shiftIsoDate(today, 14))).toBe(2);
    expect(weeksUntilStart(undefined, 'not-a-date')).toBeNull();
  });
});

describe('arm-competition-prep: чистота meet-day', () => {
  it('нет Date.now/Math.random; meet-day блок без new Date() без аргументов; экспорт в барреле', () => {
    const reader = new SourceFileReader('src/engines/arm/arm-competition-prep.engine.ts');
    const code = reader.text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\bDate\.now\b|Math\.random\s*\(/);
    const meetBlock = code.slice(code.indexOf('ARM_MEET_DAY_DISCLAIMER'));
    expect(meetBlock.length).toBeGreaterThan(0);
    expect(meetBlock).not.toMatch(/new Date\(\s*\)/);
    expect(meetBlock).not.toMatch(/\bDate\.now\b|Math\.random\s*\(/);
    const barrel = new SourceFileReader('src/engines/arm/index.ts').text;
    expect(barrel).toContain("export * from './arm-competition-prep.engine';");
  });
});
