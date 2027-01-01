/**
 * health-assistant.test.ts — X4 «AI-ассистент (опционально)» студии «Здоровье»:
 * локальные детерминированные ответы по данным (labs/actions/prevention/pain/
 * devices/supps/score/dynamics/visit + unknown), честные «данных пока нет» на
 * пустом хранилище, отчёт для AiCoachSheet ≤ 5500 символов и дисклеймер.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  HEALTH_ASSISTANT_DISCLAIMER,
  HEALTH_ASSISTANT_QUESTIONS,
  HEALTH_ASSISTANT_REPORT_MAX_CHARS,
  answerHealthQuestion,
  buildHealthAssistantReport,
  buildHealthAssistantReportFromData,
  buildHealthAssistantSummary,
  collectHealthAssistantData,
  type HealthAssistantData,
} from '../health-assistant.engine';
import { _resetProfileModuleStateForTests } from '../../../core/profile-manager';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import type { LabPoint } from '../../../core/types';
import type { UnifiedHealthEntry } from '../../health-diary.engine';

function seedProfile(pharma: Record<string, unknown> = { phase: 'baseline' }): void {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      id: 'test-user',
      name: 'Тест',
      role: 'user',
      settings: {
        personal: { age: 34, sex: 'male', height: 180, weight: 82 },
        pharma,
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

function entry(date: string, pain = 0, zones?: Record<string, number>): UnifiedHealthEntry {
  const zoneMap = zones && Object.keys(zones).length > 0 ? zones : { knee_l: pain };
  return {
    id: `e-${date}`,
    date,
    pain: pain > 0 ? { zones: zoneMap, totalScore: pain } : null,
    symptoms: [],
    neuro: null,
    acne: null,
    hemato: null,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
  };
}

function seedDiary(entries: UnifiedHealthEntry[]): void {
  localStorage.setItem('he_health_diary', JSON.stringify(entries));
  localStorage.setItem('he_health_diary_migrated_v1', '1');
}

function lab(over: Partial<LabPoint> & { date: string; code: string; value: number }): LabPoint {
  return { id: `${over.code}-${over.date}`, name: over.code, unit: '', phase: 'baseline', ...over };
}

const NOW = new Date(2027, 0, 15, 12, 0, 0);

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  seedProfile();
});

afterEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

describe('health-assistant — константы и чипы-вопросы', () => {
  it('дисклеймер дословный, 8 вопросов с id и ключевыми словами', () => {
    expect(HEALTH_ASSISTANT_DISCLAIMER).toBe(
      'Ассистент отвечает только по вашим локальным данным; это не диагноз и не назначение.',
    );
    expect(HEALTH_ASSISTANT_QUESTIONS.map((q) => q.question)).toEqual([
      'Что с анализами?',
      'Что делать?',
      'Что по профилактике?',
      'Что с болью?',
      'Что с соном и HRV?',
      'Что в моём стеке БАД?',
      'Какой у меня индекс здоровья?',
      'Что в динамике?',
    ]);
    for (const q of HEALTH_ASSISTANT_QUESTIONS) {
      expect(q.id, q.question).toBeTruthy();
      expect(q.keywords.length, q.question).toBeGreaterThan(0);
    }
  });
});

describe('health-assistant — пустые данные (без выдуманных чисел)', () => {
  it('collect на пустом хранилище не бросает, не подставляет индекс/нули/панели', () => {
    const data = collectHealthAssistantData();
    expect(data.score).toBeUndefined();
    expect(data.panels).toBeUndefined();
    expect(data.pain).toBeUndefined();
    expect(data.stack).toBeUndefined();
    expect(data.prevention).toBeUndefined();
    expect(data.diaryDays).toBeUndefined();
    expect(data.watch).toBeUndefined();
    expect(data.systems).toMatchObject({ ok: 0, attention: 0, unknown: 8, total: 8 });
    expect(data.systems?.problem).toEqual([]);
    expect(data.lens?.label).toBe('Натурал');
    expect(data.sleepHrv?.hrvStatus).toBe('nodata');
    expect(data.sleepHrv?.sleepStatus).toBe('nodata');
    expect(data.correlations?.top).toEqual([]);
    expect(data.correlations?.note).toContain('мало данных');
    // единственное действие на пустых данных — реальный шаг движка, без чисел
    expect(data.actions?.some((a) => a.title.includes('базовую панель'))).toBe(true);
  });

  it('все интенты на пустых данных отвечают «данных пока нет» и не содержат цифр-догадок', () => {
    const cases: Array<[string, string]> = [
      ['Что с анализами?', 'labs'],
      ['Что делать?', 'actions'],
      ['Что по профилактике?', 'prevention'],
      ['Что с болью?', 'pain'],
      ['Что с соном и HRV?', 'devices'],
      ['Что в моём стеке БАД?', 'supps'],
      ['Какой у меня индекс здоровья?', 'score'],
      ['Что в динамике?', 'dynamics'],
      ['Что спросить у врача?', 'visit'],
    ];
    for (const [question, intent] of cases) {
      const res = answerHealthQuestion(question);
      expect(res.intent, question).toBe(intent);
      expect(res.matched, question).toBe(true);
      expect(res.answer, question).toContain('данных пока нет');
      expect(res.answer.endsWith('(не диагноз)'), question).toBe(true);
      expect(res.sources.length, question).toBeGreaterThan(0);
      expect(res.answer, question).not.toMatch(/\b0\b/);
    }
  });

  it('битые данные localStorage не роняют сбор, ответы и отчёт', () => {
    localStorage.setItem('he_health_diary', '{broken');
    localStorage.setItem('he_health_stack_v1', 'not-json');
    localStorage.setItem('he_wearable_history_v1', '{oops');
    localStorage.setItem('he_sleep_diary', 'nope');
    expect(() => collectHealthAssistantData()).not.toThrow();
    const res = answerHealthQuestion('Что с болью?');
    expect(res.matched).toBe(true);
    expect(res.intent).toBe('pain');
    expect(res.answer).toContain('данных пока нет');
    expect(() => buildHealthAssistantReport()).not.toThrow();
  });
});

describe('health-assistant — дневник: боль, индекс, системы, профилактика, действия', () => {
  function seedPainDiary(): void {
    seedDiary([entry('2027-01-15', 6, { knee_l: 6 }), entry('2027-01-14', 2, { knee_l: 2 })]);
  }

  it('collect: средняя боль 7д, топ-зоны, индекс с 6 подшкалами, статусы и профилактика из движков', () => {
    seedPainDiary();
    const data = collectHealthAssistantData({ now: NOW });
    expect(data.diaryDays).toBe(2);
    expect(data.pain?.avg7).toBe(4);
    expect(data.pain?.topZones7[0]).toMatchObject({ id: 'knee_l', avg: 4, max: 6, days: 2 });
    expect(data.pain?.topZones30[0]?.id).toBe('knee_l');
    expect(data.score?.overall).toBeGreaterThan(0);
    expect(data.score?.overall).toBeLessThanOrEqual(100);
    expect(data.score?.breakdown.map((b) => b.key)).toEqual([
      'pharma',
      'labs',
      'nutrition',
      'training',
      'recovery',
      'bodyComp',
    ]);
    expect(data.systems).toMatchObject({ ok: 0, attention: 1, unknown: 7, total: 8 });
    expect(data.systems?.problem[0]).toMatchObject({
      id: 'musculoskeletal',
      status: 'elevated',
      statusLabel: 'Повышено',
    });
    expect(data.prevention?.overdue).toBeGreaterThan(0);
    expect(data.prevention?.overdueTitles.some((t) => t.includes('Досдать'))).toBe(true);
    expect(data.watch?.count).toBeGreaterThan(0);
  });

  it('ответы: боль, индекс, профилактика, действия — с числами, источниками и «(не диагноз)»', () => {
    seedPainDiary();
    const pain = answerHealthQuestion('Что с болью?', undefined, NOW);
    expect(pain.intent).toBe('pain');
    expect(pain.answer).toContain('Средняя боль за 7 дней: 4/10');
    expect(pain.answer).toContain('Колено');
    expect(pain.answer.endsWith('(не диагноз)')).toBe(true);
    expect(pain.sources).toEqual(expect.arrayContaining(['health-body-map.engine', 'health-pulse.engine']));

    const score = answerHealthQuestion('Какой у меня индекс здоровья?', undefined, NOW);
    expect(score.intent).toBe('score');
    expect(score.answer).toMatch(/Индекс здоровья \d+\/100/);
    expect(score.answer).toContain('Натурал');
    expect(score.answer.endsWith('(не диагноз)')).toBe(true);
    expect(score.sources).toEqual(expect.arrayContaining(['health-pulse.engine', 'health-lens']));

    const prevention = answerHealthQuestion('Что по профилактике?', undefined, NOW);
    expect(prevention.intent).toBe('prevention');
    expect(prevention.answer).toContain('Профилактика: просрочено');
    expect(prevention.answer).toContain('Досдать');
    expect(prevention.answer.endsWith('(не диагноз)')).toBe(true);
    expect(prevention.sources).toContain('prevention-due.engine');

    const actions = answerHealthQuestion('Что делать?', undefined, NOW);
    expect(actions.intent).toBe('actions');
    expect(actions.answer).toContain('План действий по приоритету');
    expect(actions.answer).toContain('базовую панель анализов');
    expect(actions.answer.endsWith('(не диагноз)')).toBe(true);
    expect(actions.sources).toContain('health-actions.engine');
  });
});

describe('health-assistant — анализы (labs-panels + interpretLabs)', () => {
  const LABS: LabPoint[] = [lab({ code: 'ALT', name: 'АЛТ', value: 80, unit: 'U/L', date: '2027-01-10' })];

  it('collect: панель 1 из 12, отклонение ALT, маркер вне нормы с подписью/единицей/флагом', () => {
    const data = collectHealthAssistantData({ labs: LABS, now: NOW });
    expect(data.panels).toBeTruthy();
    expect(data.panels?.measured).toBe(1);
    expect(data.panels?.total).toBe(12);
    expect(data.panels?.inRange).toBe(0);
    expect(data.panels?.outOfRange).toBe(1);
    expect(data.panels?.outMarkers).toHaveLength(1);
    expect(data.panels?.outMarkers[0]).toMatchObject({
      code: 'ALT',
      label: 'АЛТ',
      value: 80,
      unit: 'U/L',
      flag: 'high',
    });
  });

  it('collect: готовая labAnalysis-интерпретация с нормой и отклонением считается в панелях', () => {
    const data = collectHealthAssistantData({
      labs: LABS,
      labAnalysis: {
        homaIR: null,
        liverStress: null,
        cardioRisk: null,
        inflammation: null,
        kidneyStress: null,
        hormoneScore: null,
        interpretations: [
          {
            code: 'ALT',
            value: 80,
            status: 'high',
            mechanism: 'HEPATOCYTE_DAMAGE',
            organ: 'liver',
            system: 'hepatic',
            risk: 'LIVER_ENZYMES_HIGH',
            riskPercent: 25,
          },
          {
            code: 'CRP',
            value: 1,
            status: 'normal',
            mechanism: 'SYSTEMIC_INFLAMMATION',
            organ: 'vascular',
            system: 'cardio',
            risk: 'IMMUNE_CHRONIC_INFLAMMATION',
            riskPercent: 15,
          },
        ],
      },
      now: NOW,
    });
    expect(data.panels).toMatchObject({ measured: 2, totalMarkers: 2, inRange: 1, outOfRange: 1 });
    expect(data.panels?.outMarkers).toHaveLength(1);
    expect(data.panels?.outMarkers[0].code).toBe('ALT');
  });

  it('ответ «Что с анализами?»: числа из панелей, источники, «(не диагноз)»', () => {
    const res = answerHealthQuestion('Что с анализами?', { labs: LABS }, NOW);
    expect(res.intent).toBe('labs');
    expect(res.matched).toBe(true);
    expect(res.answer).toContain('панелей 1 из 12');
    expect(res.answer).toContain('маркеров 1: в норме 0, вне нормы 1');
    expect(res.answer).toContain('АЛТ');
    expect(res.answer).toContain('выше нормы');
    expect(res.answer.endsWith('(не диагноз)')).toBe(true);
    expect(res.sources).toEqual(expect.arrayContaining(['labs-panels.engine', 'lab-analysis.engine']));
  });
});

describe('health-assistant — сон и HRV', () => {
  it('HRV-база и сон из дневника/носимого; ответ содержит реальные значения', () => {
    const today = localIsoDate();
    const yest = shiftIsoDate(today, -1);
    const two = shiftIsoDate(today, -2);
    localStorage.setItem(
      'he_wearable_history_v1',
      JSON.stringify([
        { date: two, morningHRV: 60 },
        { date: yest, morningHRV: 64 },
        { date: today, morningHRV: 68 },
      ]),
    );
    localStorage.setItem(
      'he_sleep_diary',
      JSON.stringify([
        { date: yest, hours: 6 },
        { date: today, hours: 6 },
      ]),
    );
    const data = collectHealthAssistantData();
    expect(data.sleepHrv).toMatchObject({
      hrvStatus: 'ok',
      hrvBaseline: 64,
      hrvLast: 68,
      hrvN: 3,
      sleepStatus: 'watch',
      sleepAvgHours: 6,
      sleepDebt: 4,
      sleepTargetHours: 8,
      sleepTargetIsReference: true,
      sleepN: 2,
    });
    const res = answerHealthQuestion('Что с соном и HRV?');
    expect(res.intent).toBe('devices');
    expect(res.answer).toContain('HRV: последний 68 мс');
    expect(res.answer).toContain('личная база 64 мс');
    expect(res.answer).toContain('Сон: средний за 7 дней 6 ч');
    expect(res.answer).toContain('недобор за 7 дней 4 ч');
    expect(res.answer.endsWith('(не диагноз)')).toBe(true);
    expect(res.sources).toContain('health-baselines.engine');
  });
});

describe('health-assistant — стек БАД', () => {
  it('collect и ответ: позиции, заканчивается/просрочено по именам', () => {
    localStorage.setItem(
      'he_health_stack_v1',
      JSON.stringify({
        items: [
          { id: 'a', name: 'Магний', timing: ['evening'], daysLeft: 3 },
          { id: 'b', name: 'Цинк', timing: ['morning'], daysLeft: 0 },
          { id: 'c', name: 'Омега-3', timing: ['day'], daysLeft: 30 },
          { id: 'd', name: 'Витамин D', timing: ['morning'] },
        ],
      }),
    );
    const data = collectHealthAssistantData();
    expect(data.stack).toEqual({ count: 4, ending: ['Магний'], overdue: ['Цинк'] });
    const res = answerHealthQuestion('Что в моём стеке БАД?');
    expect(res.intent).toBe('supps');
    expect(res.answer).toContain('В стеке БАД: 4 позиции');
    expect(res.answer).toContain('Магний');
    expect(res.answer).toContain('Цинк');
    expect(res.answer.endsWith('(не диагноз)')).toBe(true);
    expect(res.sources).toContain('supp-stack-view');
  });
});

describe('health-assistant — динамика и визит', () => {
  it('динамика за 30 дней: записи дневника, точки веса, источники', () => {
    const now = new Date();
    const today = localIsoDate(now);
    const dates = [0, -1, -2, -5, -10, -15].map((off) => shiftIsoDate(today, off));
    seedDiary(dates.map((date, i) => entry(date, 5 - (i % 3), { knee_l: 5 - (i % 3) })));
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: dates[0], weight: 82 },
        { date: dates[3], weight: 81 },
      ]),
    );
    const res = answerHealthQuestion('Что в динамике?', undefined, now);
    expect(res.intent).toBe('dynamics');
    expect(res.matched).toBe(true);
    expect(res.answer).toContain('За 30 дней');
    expect(res.answer).toContain('записей дневника 6');
    expect(res.answer).toContain('точек веса 2');
    expect(res.answer.endsWith('(не диагноз)')).toBe(true);
    expect(res.sources).toContain('health-timeline.engine');
  });

  it('визит: сводка по buildVisitReport (отклонения, профилактика, жалобы)', () => {
    seedDiary([entry('2027-01-14', 5, { knee_l: 5 }), entry('2027-01-15', 3, { knee_l: 3 })]);
    const labs = [
      lab({ code: 'ALT', name: 'АЛТ', value: 80, unit: 'U/L', date: '2027-01-10' }),
      lab({ code: 'CREATININE', name: 'Креатинин', value: 90, unit: 'мкмоль/л', date: '2027-01-10' }),
    ];
    const res = answerHealthQuestion('Что обсудить с врачом?', { labs }, NOW);
    expect(res.intent).toBe('visit');
    expect(res.matched).toBe(true);
    expect(res.answer).toContain('К визиту');
    expect(res.answer).toContain('маркеров вне нормы');
    expect(res.answer).toContain('Топ-зоны боли');
    expect(res.answer).toContain('(не диагноз)');
    expect(res.sources).toContain('health-visit-report');
  });
});

describe('health-assistant — интенты, неизвестный вопрос, корреляции', () => {
  it('каждый чип-вопрос распознаётся в свой интент и даёт ответ', () => {
    for (const q of HEALTH_ASSISTANT_QUESTIONS) {
      const res = answerHealthQuestion(q.question);
      expect(res.intent, q.question).toBe(q.id);
      expect(res.matched, q.question).toBe(true);
      expect(res.answer.length, q.question).toBeGreaterThan(10);
      expect(res.sources.length, q.question).toBeGreaterThan(0);
      expect(res.answer.endsWith('(не диагноз)'), q.question).toBe(true);
    }
  });

  it('неизвестный вопрос → matched:false, intent unknown, фолбэк и пустые sources', () => {
    const res = answerHealthQuestion('Какая завтра погода?');
    expect(res.matched).toBe(false);
    expect(res.intent).toBe('unknown');
    expect(res.sources).toEqual([]);
    expect(res.answer).toBe(
      'В ваших данных нет ответа на этот вопрос. Попробуйте: «Что с анализами?», «Что делать?», «Профилактика», «Сон и HRV».',
    );
    const empty = answerHealthQuestion('   ');
    expect(empty.intent).toBe('unknown');
    expect(empty.matched).toBe(false);
  });

  it('на достаточных парах показывает значимую связь (r, n, сила)', () => {
    const now = new Date();
    const today = localIsoDate(now);
    const dates = Array.from({ length: 8 }, (_, i) => shiftIsoDate(today, -(7 - i)));
    seedDiary(dates.map((date, i) => entry(date, i + 1, { knee_l: i + 1 })));
    localStorage.setItem(
      'he_wearable_history_v1',
      JSON.stringify(dates.map((date, i) => ({ date, morningHRV: 40 + i * 5 }))),
    );
    const data = collectHealthAssistantData({ now });
    expect(data.correlations?.top.length).toBeGreaterThan(0);
    const top = data.correlations?.top[0];
    expect(top?.label).toContain('↔');
    expect(Math.abs(top?.r ?? 0)).toBeGreaterThanOrEqual(0.3);
    expect(top?.n).toBeGreaterThanOrEqual(6);
    expect(top?.strength).toBe('strong');
    const report = buildHealthAssistantReportFromData(data);
    expect(report).toContain('r=');
    expect(report).toContain('корреляция ≠ причина');
  });
});

describe('health-assistant — отчёт и сводка', () => {
  it('отчёт со всеми секциями, данными движков и дисклеймером, ≤ 5500 символов', () => {
    seedProfile();
    seedDiary([entry('2027-01-15', 6, { knee_l: 6 }), entry('2027-01-14', 2, { knee_l: 2 })]);
    const report = buildHealthAssistantReport({ now: NOW });
    expect(report).toContain(HEALTH_ASSISTANT_DISCLAIMER);
    expect(report).toContain('ИНДЕКС ЗДОРОВЬЯ');
    expect(report).toContain('СТАТУСЫ СИСТЕМ');
    expect(report).toContain('Требуют внимания: Опора и боль');
    expect(report).toContain('ЧТО ИЗМЕНИЛОСЬ И ЧТО ДЕЛАТЬ');
    expect(report).toContain('АНАЛИЗЫ');
    expect(report).toContain('ПРОФИЛАКТИКА');
    expect(report).toContain('БОЛЬ');
    expect(report).toContain('Средняя за 7 дней: 4/10');
    expect(report).toContain('Топ-зоны за 7 дней: Колено слева');
    expect(report).toContain('БАД-СТЕК');
    expect(report).toContain('СОН И HRV');
    expect(report).toContain('КОРРЕЛЯЦИИ (30 дней)');
    expect(report).toContain('корреляция ≠ причина');
    expect(report).toContain('ЛИНЗА ААС: Натурал');
    expect(report).toContain('ДНЕВНИК ЗДОРОВЬЯ: записей 2');
    expect(report.length).toBeLessThanOrEqual(HEALTH_ASSISTANT_REPORT_MAX_CHARS);
    expect(report.length).toBeLessThanOrEqual(5500);
    expect(report.length).toBeLessThan(6000);

    const summary = buildHealthAssistantSummary(collectHealthAssistantData({ now: NOW }));
    expect(summary).toContain('Индекс здоровья');
    expect(summary).toContain('/100');
    expect(summary).toContain('Линза: Натурал');
    expect(summary).toContain('Просрочено профилактики:');
    expect(summary.split(' · ')).toHaveLength(3);
  });

  it('пустой отчёт: честные «нет данных» по секциям и дисклеймер', () => {
    const report = buildHealthAssistantReport();
    expect(report).toContain(HEALTH_ASSISTANT_DISCLAIMER);
    expect(report).toContain('ИНДЕКС ЗДОРОВЬЯ\n- нет данных');
    expect(report).toContain('АНАЛИЗЫ\n- нет данных');
    expect(report).toContain('БОЛЬ\n- нет данных');
    expect(report).toContain('БАД-СТЕК\n- нет данных');
    expect(report).toContain('СОН И HRV\n- HRV: нет данных\n- Сон: нет данных');
    expect(report).toContain('КОРРЕЛЯЦИИ (30 дней)\n- мало данных; корреляция ≠ причина');
    expect(report.length).toBeLessThanOrEqual(HEALTH_ASSISTANT_REPORT_MAX_CHARS);
    const summary = buildHealthAssistantSummary();
    expect(summary).toContain('Индекс здоровья: нет данных');
    expect(summary).toContain('Линза: Натурал');
    expect(summary).toContain('Просрочено профилактики: нет данных');
  });

  it('слишком длинный отчёт обрезается до 5500 символов', () => {
    const hugeTitle = 'Очень длинное действие '.repeat(200);
    const data: HealthAssistantData = {
      score: { overall: 50, label: 'Удовлетворительно', breakdown: [] },
      systems: { ok: 1, attention: 1, unknown: 6, total: 8, problem: [] },
      watch: { count: 0, high: 0 },
      actions: Array.from({ length: 5 }, () => ({ title: hugeTitle, priority: 10 })),
      panels: {
        measured: 1,
        total: 12,
        totalMarkers: 1,
        inRange: 0,
        outOfRange: 1,
        critical: 0,
        items: [],
        outMarkers: [{ code: 'ALT', label: 'АЛТ', value: 80, unit: 'U/L', flag: 'high' }],
      },
      prevention: { overdue: 0, now: 0, soon: 0, planned: 0, overdueTitles: [] },
      lens: { id: 'natural', label: 'Натурал' },
      correlations: { top: [], note: 'мало данных' },
    };
    const report = buildHealthAssistantReportFromData(data);
    expect(report.length).toBeLessThanOrEqual(HEALTH_ASSISTANT_REPORT_MAX_CHARS);
    expect(report.endsWith('…')).toBe(true);
  });
});
