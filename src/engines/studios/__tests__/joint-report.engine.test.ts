import { describe, expect, it } from 'vitest';
import { buildJointReportJson, buildJointReportText, type JointReportInput } from '../joint-report.engine';
import type { JointSymptomEntry } from '../joint-symptom-log.engine';
import type { JointTestResult } from '../test-battery.engine';
import { getProtocolsForJoint } from '../protocol-scheduler.engine';

const kneeProtocol = getProtocolsForJoint('knee')[0];

const SYMPTOMS: JointSymptomEntry[] = [
  { date: '2026-12-23', joint: 'knee', pain: 5 },
  { date: '2026-12-30', joint: 'knee', pain: 3 },
  { date: '2026-12-29', joint: 'shoulder', pain: 2 },
];

const TESTS: JointTestResult[] = [
  { date: '2026-12-01', joint: 'knee', testId: 'knee_rom_flexion', value: 120, side: 'bilateral' },
  { date: '2026-12-29', joint: 'knee', testId: 'knee_rom_flexion', value: 135, side: 'bilateral' },
];

const FULL_INPUT: JointReportInput = {
  generatedAt: '2026-12-30',
  symptoms: SYMPTOMS,
  tests: TESTS,
  protocols: {
    journal: [
      { date: '2026-12-28', protocolId: kneeProtocol.id, done: true },
      { date: '2026-12-21', protocolId: kneeProtocol.id, done: true },
      { date: '2026-12-25', protocolId: kneeProtocol.id, done: false },
    ],
    protocols: [kneeProtocol],
  },
  redFlags: [{ id: 'pain_high', text: 'Боль 8–10/10 — прекратите нагрузку и обратитесь к врачу', urgent: true }],
};

describe('joint-report.engine', () => {
  it('текстовый отчёт: заголовок, дата, сводка по суставам, флаги, тесты, протоколы, дисклеймер', () => {
    const text = buildJointReportText(FULL_INPUT);
    expect(text.startsWith('Отчёт по суставам (не диагноз)')).toBe(true);
    expect(text).toContain('Дата: 2026-12-30');
    expect(text).toContain('Колено (knee): последняя боль 3/10');
    expect(text).toContain('improving');
    expect(text).toContain('Δ7: -2');
    expect(text).toContain('среднее за 7 дн.: 3');
    expect(text).toContain('Плечо (shoulder): последняя боль 2/10');
    expect(text).toContain('stable');
    expect(text).toContain('[СРОЧНО] Боль 8–10/10 — прекратите нагрузку и обратитесь к врачу');
    expect(text).toContain('Сгибание колена (ROM) (knee, bilateral): 135 °');
    expect(text).toContain('Δ +15');
    expect(text).toContain('+12.5%');
    expect(text).toContain('направление: up');
    expect(text).toContain(
      `${kneeProtocol.title} (${kneeProtocol.id}): выполнено 2 из 12 (17%), последнее: 2026-12-28`,
    );
    expect(text).toContain('не диагноз');
    expect(text).toContain('не медицинская рекомендация');
    expect(text).toContain('врач');
  });

  it('детерминизм: одинаковый ввод с generatedAt → одинаковый текст и JSON', () => {
    expect(buildJointReportText(FULL_INPUT)).toBe(buildJointReportText(FULL_INPUT));
    expect(buildJointReportJson(FULL_INPUT)).toBe(buildJointReportJson(FULL_INPUT));
  });

  it('пустой ввод → честное «Нет данных», дисклеймер, без исключений', () => {
    const input: JointReportInput = { generatedAt: '2026-12-30', symptoms: [] };
    const text = buildJointReportText(input);
    expect(text.startsWith('Отчёт по суставам (не диагноз)')).toBe(true);
    expect(text).toContain('Дата: 2026-12-30');
    expect(text.match(/Нет данных/g)?.length ?? 0).toBeGreaterThanOrEqual(3); // суставы, тесты, протоколы
    expect(text).toContain('Красных флагов нет.');
    expect(text).toContain('не диагноз');

    const json = JSON.parse(buildJointReportJson(input)) as {
      version: string;
      generatedAt: string;
      disclaimer: string;
      joints: unknown[];
      redFlags: unknown[];
      tests: unknown[];
      protocols: unknown[];
    };
    expect(json.version).toBe('joint-report.v1');
    expect(json.generatedAt).toBe('2026-12-30');
    expect(json.disclaimer).toContain('не диагноз');
    expect(json.joints).toEqual([]);
    expect(json.redFlags).toEqual([]);
    expect(json.tests).toEqual([]);
    expect(json.protocols).toEqual([]);
  });

  it('JSON-отчёт: version, disclaimer, сводка, тесты, протоколы, redFlags', () => {
    const json = JSON.parse(buildJointReportJson(FULL_INPUT)) as {
      version: string;
      generatedAt: string;
      disclaimer: string;
      joints: Array<Record<string, unknown>>;
      redFlags: Array<{ id: string; urgent: boolean }>;
      tests: Array<Record<string, unknown>>;
      protocols: Array<Record<string, unknown>>;
    };
    expect(json.version).toBe('joint-report.v1');
    expect(json.generatedAt).toBe('2026-12-30');
    expect(json.disclaimer).toContain('не диагноз');

    expect(json.joints).toHaveLength(2);
    expect(json.joints.find((j) => j.joint === 'knee')).toMatchObject({
      joint: 'knee',
      label: 'Колено',
      entries: 2,
      lastDate: '2026-12-30',
      latestPain: 3,
      delta7: -2,
      avg7: 3,
      trend: 'improving',
    });
    expect(json.joints.find((j) => j.joint === 'shoulder')).toMatchObject({
      latestPain: 2,
      delta7: null,
      trend: 'stable',
    });

    expect(json.tests).toHaveLength(1);
    expect(json.tests[0]).toMatchObject({
      testId: 'knee_rom_flexion',
      joint: 'knee',
      side: 'bilateral',
      name: 'Сгибание колена (ROM)',
      unit: '°',
      measurements: 2,
      latestValue: 135,
      firstValue: 120,
      delta: 15,
      pctDelta: 12.5,
      direction: 'up',
    });

    expect(json.protocols).toHaveLength(1);
    expect(json.protocols[0]).toMatchObject({
      id: kneeProtocol.id,
      title: kneeProtocol.title,
      joint: 'knee',
      planned: 12,
      done: 2,
      pct: 17,
      lastDone: '2026-12-28',
    });

    expect(json.redFlags).toEqual([
      { id: 'pain_high', text: 'Боль 8–10/10 — прекратите нагрузку и обратитесь к врачу', urgent: true },
    ]);
  });

  it('красные флаги выводятся из симптомов, если redFlags не передан; [] — доверяем вводу', () => {
    const derivedInput: JointReportInput = {
      generatedAt: '2026-12-30',
      symptoms: [{ date: '2026-12-30', joint: 'knee', pain: 9, note: 'онемение в стопе' }],
    };
    const derived = JSON.parse(buildJointReportJson(derivedInput)) as {
      redFlags: Array<{ id: string; urgent: boolean }>;
    };
    expect(derived.redFlags.map((f) => f.id)).toEqual(['pain_high', 'note_neuro']);
    expect(derived.redFlags.every((f) => f.urgent)).toBe(true);
    const text = buildJointReportText(derivedInput);
    expect(text).toContain('[СРОЧНО] Боль 8–10/10 — прекратите нагрузку и обратитесь к врачу');
    expect(text).toContain('Онемение, покалывание или слабость');

    const suppressed = buildJointReportText({
      generatedAt: '2026-12-30',
      symptoms: [{ date: '2026-12-30', joint: 'knee', pain: 9 }],
      redFlags: [],
    });
    expect(suppressed).toContain('Красных флагов нет.');
  });

  it('один замер теста → no_data и «ретестов нет»', () => {
    const input: JointReportInput = {
      generatedAt: '2026-12-30',
      symptoms: [],
      tests: [{ date: '2026-12-10', joint: 'ankle', testId: 'ankle_knee_to_wall', value: 10, side: 'L' }],
    };
    const text = buildJointReportText(input);
    expect(text).toContain('Колено к стене (дорсифлексия голеностопа) (ankle, L)');
    expect(text).toContain('ретестов нет (no_data)');
    const json = JSON.parse(buildJointReportJson(input)) as { tests: Array<Record<string, unknown>> };
    expect(json.tests).toHaveLength(1);
    expect(json.tests[0]).toMatchObject({
      measurements: 1,
      delta: null,
      pctDelta: null,
      direction: 'no_data',
      unit: 'см',
    });
  });

  it('generatedAt ISO-таймстемп: окно тренда берётся из первых 10 символов даты', () => {
    const input: JointReportInput = {
      generatedAt: '2026-12-30T09:15:00.000Z',
      symptoms: [
        { date: '2026-12-23', joint: 'knee', pain: 5 },
        { date: '2026-12-30', joint: 'knee', pain: 3 },
      ],
    };
    const json = JSON.parse(buildJointReportJson(input)) as {
      generatedAt: string;
      joints: Array<Record<string, unknown>>;
    };
    expect(json.generatedAt).toBe('2026-12-30T09:15:00.000Z');
    expect(json.joints[0].trend).toBe('improving');
    expect(buildJointReportText(input)).toContain('Дата: 2026-12-30T09:15:00.000Z');
  });
});
