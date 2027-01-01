/**
 * visit-questions.test.ts — V2 «Вопросы и „открытое“» (HS-волна 2):
 * детерминированные вопросы по анализам/профилактике/рискам/жалобам/препаратам,
 * отсутствие дозировок, персистентность своих вопросов и статусов в
 * `he_health_visit_questions_v1` (валидация, битый JSON, удаление только своих).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  VISIT_QUESTIONS_KEY,
  VISIT_QUESTION_SOURCE_LABELS,
  VISIT_QUESTION_STATUS_LABELS,
  addUserVisitQuestion,
  buildVisitQuestions,
  loadVisitQuestionState,
  mergeVisitQuestions,
  removeUserVisitQuestion,
  saveVisitQuestionState,
  setVisitQuestionStatus,
  type VisitQuestion,
} from '../visit-questions';
import type { ClinicalRiskResult } from '../../clinical-risk-scores';
import type { LabPoint } from '../../../core/types';
import type { UnifiedHealthEntry } from '../../health-diary.engine';

const NOW = new Date(2026, 0, 20, 12, 0, 0);

function pt(date: string, code: string, value: number): LabPoint {
  return { id: `${code}-${date}`, code, name: code, value, unit: 'u', date, phase: 'baseline' };
}

function interp(
  code: string,
  status: 'low' | 'normal' | 'high' | 'critical_high',
  value: number,
): { code: string; value: number; status: 'low' | 'normal' | 'high' | 'critical_high' } {
  return { code, value, status };
}

function entry(date: string, over: Partial<Pick<UnifiedHealthEntry, 'pain' | 'symptoms'>> = {}): UnifiedHealthEntry {
  return {
    id: `e-${date}`,
    date,
    pain: null,
    symptoms: [],
    neuro: null,
    acne: null,
    hemato: null,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
    ...over,
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('buildVisitQuestions — детерминированные вопросы', () => {
  it('анализы вне нормы: панели из labs-panels, критические → P1, критическое вне панелей не теряется', () => {
    const questions = buildVisitQuestions({
      now: NOW,
      phase: 'pct',
      labs: [
        pt('2026-01-10', 'ALT', 55),
        pt('2026-01-10', 'HGB', 120),
        pt('2026-01-05', 'PLT', 90),
        pt('2026-01-10', 'LDL', 2),
      ],
      labInterpretations: [
        interp('ALT', 'high', 55),
        interp('AST', 'normal', 25),
        interp('HGB', 'low', 120),
        interp('PLT', 'critical_high', 90),
        interp('LDL', 'normal', 2),
        interp('PROGESTERONE', 'critical_high', 99),
      ],
    });

    // Свежий бланк (10 дней) — просроченной профилактики нет.
    expect(questions.filter((q) => q.source === 'prevention')).toEqual([]);

    const cbc = questions.find((q) => q.id === 'labs:cbc');
    expect(cbc).toBeTruthy();
    expect(cbc).toMatchObject({ source: 'labs', priority: 1, status: 'open' });
    expect(cbc!.text).toContain('критическ');
    expect(cbc!.reason).toContain('Общий анализ крови');
    expect(cbc!.reason).toContain('последний бланк 2026-01-10');

    const liver = questions.find((q) => q.id === 'labs:liver');
    expect(liver).toBeTruthy();
    expect(liver).toMatchObject({ source: 'labs', priority: 2 });
    expect(liver!.text).toContain('ALT 55');
    expect(liver!.reason).toContain('1 из 2');

    const standaloneCritical = questions.find((q) => q.id === 'labs:critical:PROGESTERONE');
    expect(standaloneCritical).toBeTruthy();
    expect(standaloneCritical).toMatchObject({ priority: 1, source: 'labs' });

    // Нормальный LDL не рождает вопрос по панели липидов.
    expect(questions.some((q) => q.id === 'labs:lipids')).toBe(false);
    // Порядок: P1 раньше P2.
    expect(questions[0].priority).toBe(1);
    expect(questions[questions.length - 1].priority).toBe(2);
  });

  it('просроченная профилактика → вопросы P1; свежие анализы → без них', () => {
    const old = buildVisitQuestions({
      now: NOW,
      phase: 'baseline',
      labs: [pt('2025-11-01', 'ALT', 30)],
      labInterpretations: [interp('ALT', 'normal', 30)],
    });
    const prevention = old.filter((q) => q.source === 'prevention');
    expect(prevention.length).toBeGreaterThanOrEqual(2);
    expect(prevention.every((q) => q.priority === 1 && q.status === 'open')).toBe(true);
    expect(prevention.some((q) => q.id === 'prevention:retest:panel')).toBe(true);
    expect(prevention.some((q) => q.id.startsWith('prevention:labs:baseline:'))).toBe(true);
    expect(prevention[0].text).toContain('просрочено');

    const fresh = buildVisitQuestions({
      now: NOW,
      phase: 'baseline',
      labs: [pt('2026-01-15', 'ALT', 30)],
      labInterpretations: [interp('ALT', 'normal', 30)],
    });
    expect(fresh.filter((q) => q.source === 'prevention')).toEqual([]);
  });

  it('высокие риск-скоры → вопросы P1; attention/ok/unknown не превращаются в вопросы', () => {
    const risk: ClinicalRiskResult = {
      blocks: [
        {
          id: 'cvd',
          title: 'Сердце и сосуды',
          status: 'high',
          value: 'SCORE2 12.5% · высокий риск',
          summary: 'Высокий 10-летний риск ССЗ',
          details: [],
          evidence: [],
        },
        {
          id: 'hepatic',
          title: 'Печень',
          status: 'attention',
          value: 'FIB-4 1.8',
          summary: 'Серая зона',
          details: [],
          evidence: [],
        },
        { id: 'renal', title: 'Почки', status: 'high', summary: 'G3 · A2', details: [], evidence: [] },
        { id: 'hematocrit', title: 'Гематокрит', status: 'ok', summary: 'Норма', details: [], evidence: [] },
        { id: 'hpg', title: 'Гормоны', status: 'unknown', summary: 'Нет данных', details: [], evidence: [] },
      ],
      disclaimer: 'd',
      sources: [],
    };
    const questions = buildVisitQuestions({ now: NOW, phase: 'baseline', risk });
    const riskQ = questions.filter((q) => q.source === 'risk');
    expect(riskQ.map((q) => q.id)).toEqual(['risk:cvd', 'risk:renal']);
    expect(riskQ.every((q) => q.priority === 1 && q.status === 'open')).toBe(true);
    expect(riskQ[0].text).toContain('SCORE2 12.5%');
    expect(riskQ[0].reason).toBe('Высокий 10-летний риск ССЗ');
    expect(riskQ[1].text).not.toContain('undefined');
  });

  it('жалобы: топ зон боли за 30 дней (P1 при пике ≥7, P2 при ≥4) и симптомы; старые записи игнорируются', () => {
    const diary = [
      entry('2026-01-18', {
        pain: { zones: { knee_l: 7, lower_back: 4 }, totalScore: 11 },
        symptoms: [{ id: 's1', name: 'Головная боль', severity: 4 }],
      }),
      entry('2026-01-15', {
        pain: { zones: { knee_l: 5, lower_back: 4 }, totalScore: 9 },
        symptoms: [
          { id: 's2', name: 'Головная боль', severity: 2 },
          { id: 's3', name: 'Тошнота', severity: 3 },
        ],
      }),
      entry('2025-11-01', {
        pain: { zones: { ankle_l: 9 }, totalScore: 9 },
        symptoms: [{ id: 's4', name: 'Старый симптом', severity: 5 }],
      }),
    ];
    const questions = buildVisitQuestions({ now: NOW, phase: 'baseline', diaryEntries: diary });
    const complaintQ = questions.filter((q) => q.source === 'complaints');

    const knee = complaintQ.find((q) => q.id === 'complaints:zone:knee_l');
    expect(knee).toBeTruthy();
    expect(knee).toMatchObject({ priority: 1, status: 'open' });
    expect(knee!.text).toContain('Колено слева');
    expect(knee!.text).toContain('пик 7/10');
    expect(knee!.reason).toContain('2 дн.');

    const back = complaintQ.find((q) => q.id === 'complaints:zone:lower_back');
    expect(back).toBeTruthy();
    expect(back).toMatchObject({ priority: 2 });

    const headache = complaintQ.find((q) => q.id === 'complaints:symptom:головная_боль');
    expect(headache).toBeTruthy();
    expect(headache).toMatchObject({ priority: 2 });
    expect(headache!.text).toContain('2 дн.');
    expect(headache!.text).toContain('макс. 4/5');

    expect(complaintQ.some((q) => q.id.includes('ankle'))).toBe(false);
    expect(complaintQ.some((q) => q.text.includes('Старый симптом'))).toBe(false);
    expect(complaintQ.some((q) => q.id === 'complaints:symptom:тошнота')).toBe(true);
  });

  it('препараты/лекарства/БАД: вопросы про контроль и взаимодействия без дозирования; дедуп и кап 5', () => {
    const questions = buildVisitQuestions({
      now: NOW,
      phase: 'baseline',
      currentPreparations: ['Тестостерон энантат', '  тестостерон энантат '],
      currentMedications: ['Аспирин'],
      currentSupplements: ['Витамин D3', 'Аспирин'],
    });
    const medsQ = questions.filter((q) => q.source === 'meds');
    // Сортировка внутри P1 — по id: meds:med:… раньше meds:prep:…
    expect(medsQ.map((q) => q.id)).toEqual([
      'meds:med:аспирин',
      'meds:prep:тестостерон_энантат',
      'meds:supp:витамин_d3',
    ]);
    expect(medsQ[0]).toMatchObject({ priority: 1 });
    expect(medsQ[1]).toMatchObject({ priority: 1 });
    expect(medsQ[2]).toMatchObject({ priority: 2 });
    for (const q of medsQ) {
      expect(q.reason).toContain('Без дозировок');
      expect(q.text).not.toMatch(/\d+\s*(мг|mg|мкг|mcg|мл|ml|IU|МЕ)/i);
    }
    expect(medsQ.every((q) => q.status === 'open')).toBe(true);

    const capped = buildVisitQuestions({
      now: NOW,
      currentPreparations: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
    });
    expect(capped.filter((q) => q.source === 'meds')).toHaveLength(5);
  });

  it('детерминизм: одинаковый вход → одинаковый список, id уникальны', () => {
    const input = {
      now: NOW,
      phase: 'baseline',
      labs: [pt('2026-01-10', 'ALT', 55)],
      labInterpretations: [interp('ALT', 'high', 55)],
      diaryEntries: [
        entry('2026-01-18', {
          pain: { zones: { knee_l: 7 }, totalScore: 7 },
          symptoms: [{ id: 's1', name: 'Головная боль', severity: 4 }],
        }),
      ],
      currentPreparations: ['Тестостерон энантат'],
      currentSupplements: ['Витамин D3'],
    };
    const a = buildVisitQuestions(input);
    const b = buildVisitQuestions(input);
    expect(a).toEqual(b);
    expect(new Set(a.map((q) => q.id)).size).toBe(a.length);
    expect(a.length).toBeGreaterThan(0);
    expect(VISIT_QUESTION_SOURCE_LABELS.labs).toBe('Анализы');
    expect(VISIT_QUESTION_STATUS_LABELS).toEqual({ open: 'Открыт', asked: 'Спросил', answered: 'Ответил' });
  });
});

describe('visit-questions — персистентность своих вопросов и статусов', () => {
  it('пустое хранилище → пустое состояние', () => {
    expect(loadVisitQuestionState()).toEqual({ userQuestions: [], statuses: {} });
  });

  it('добавление своего вопроса: trim, валидация пустого, id user:, запись в he_health_visit_questions_v1', () => {
    expect(addUserVisitQuestion('   ')).toBeNull();
    const q = addUserVisitQuestion('  Нужно ли пересдать ферритин?  ');
    expect(q).toBeTruthy();
    expect(q!.id.startsWith('user:')).toBe(true);
    expect(q).toMatchObject({
      text: 'Нужно ли пересдать ферритин?',
      source: 'user',
      priority: 2,
      status: 'open',
      reason: 'Добавлен пользователем',
    });
    const raw = JSON.parse(localStorage.getItem(VISIT_QUESTIONS_KEY) || '{}') as {
      userQuestions?: Array<{ id: string; text: string }>;
    };
    expect(raw.userQuestions).toHaveLength(1);
    expect(raw.userQuestions![0]).toMatchObject({ id: q!.id, text: 'Нужно ли пересдать ферритин?' });

    const q2 = addUserVisitQuestion('Второй вопрос');
    expect(q2).toBeTruthy();
    expect(q2!.id).not.toBe(q!.id);
    expect(loadVisitQuestionState().userQuestions).toHaveLength(2);
  });

  it('статусы: сгенерированный вопрос → override, свой → в записи; возврат в «открыт» чистит override', () => {
    const userQ = addUserVisitQuestion('Свой вопрос')!;
    expect(setVisitQuestionStatus(userQ.id, 'asked')).toBe(true);
    expect(loadVisitQuestionState().userQuestions[0].status).toBe('asked');
    expect(setVisitQuestionStatus(userQ.id, 'answered')).toBe(true);
    expect(loadVisitQuestionState().userQuestions[0].status).toBe('answered');

    expect(setVisitQuestionStatus('labs:liver', 'answered')).toBe(true);
    expect(loadVisitQuestionState().statuses).toEqual({ 'labs:liver': 'answered' });
    expect(setVisitQuestionStatus('labs:liver', 'open')).toBe(true);
    expect(loadVisitQuestionState().statuses).toEqual({});

    expect(setVisitQuestionStatus('labs:liver', 'bad' as never)).toBe(false);
    expect(setVisitQuestionStatus('', 'asked')).toBe(false);
  });

  it('удалить можно только свой вопрос; сгенерированный id не удаляется', () => {
    const userQ = addUserVisitQuestion('Удаляемый вопрос')!;
    expect(removeUserVisitQuestion('labs:liver')).toBe(false);
    expect(removeUserVisitQuestion('prevention:retest:panel')).toBe(false);
    expect(removeUserVisitQuestion(userQ.id)).toBe(true);
    expect(loadVisitQuestionState().userQuestions).toEqual([]);
    expect(removeUserVisitQuestion(userQ.id)).toBe(false);
  });

  it('mergeVisitQuestions: override применяется к сгенерированным, свои вопросы в конце, вход не мутируется', () => {
    const generated: VisitQuestion[] = [
      {
        id: 'labs:liver',
        text: 'Вопрос по печени',
        reason: 'r',
        source: 'labs',
        priority: 2,
        status: 'open',
      },
      {
        id: 'labs:cbc',
        text: 'Вопрос по крови',
        reason: 'r',
        source: 'labs',
        priority: 1,
        status: 'open',
      },
    ];
    const state = {
      userQuestions: [
        {
          id: 'user:1',
          text: 'Мой вопрос',
          reason: 'Добавлен пользователем',
          source: 'user' as const,
          priority: 2 as const,
          status: 'asked' as const,
        },
      ],
      statuses: { 'labs:liver': 'answered' as const, 'labs:unknown': 'asked' as const },
    };
    const merged = mergeVisitQuestions(generated, state);
    expect(merged.map((q) => q.id)).toEqual(['labs:liver', 'labs:cbc', 'user:1']);
    expect(merged[0].status).toBe('answered');
    expect(merged[1].status).toBe('open');
    expect(merged[2].status).toBe('asked');
    // Исходный массив не изменён.
    expect(generated[0].status).toBe('open');
  });

  it('битый JSON и чужие типы в хранилище → пустое/валидное состояние без падений', () => {
    localStorage.setItem(VISIT_QUESTIONS_KEY, '{не json');
    expect(loadVisitQuestionState()).toEqual({ userQuestions: [], statuses: {} });

    localStorage.setItem(VISIT_QUESTIONS_KEY, JSON.stringify({ userQuestions: 'oops', statuses: [] }));
    expect(loadVisitQuestionState()).toEqual({ userQuestions: [], statuses: {} });

    // Массив (старый формат) + мусорные записи: сгенерированный id в userQuestions отбрасывается.
    localStorage.setItem(
      VISIT_QUESTIONS_KEY,
      JSON.stringify([
        { id: 'labs:liver', text: 'Подмена сгенерированного', status: 'asked' },
        { id: 'user:ok', text: '  Мой вопрос  ', status: 'странный', priority: 9 },
        null,
        'строка',
      ]),
    );
    const state = loadVisitQuestionState();
    expect(state.userQuestions).toEqual([
      {
        id: 'user:ok',
        text: 'Мой вопрос',
        reason: 'Добавлен пользователем',
        source: 'user',
        priority: 2,
        status: 'open',
      },
    ]);
    expect(state.statuses).toEqual({});

    // Объектный формат: невалидные статусы и пустые id отфильтрованы.
    localStorage.setItem(
      VISIT_QUESTIONS_KEY,
      JSON.stringify({
        userQuestions: [],
        statuses: { 'labs:liver': 'asked', 'labs:cbc': 'нет', '': 'answered' },
      }),
    );
    expect(loadVisitQuestionState().statuses).toEqual({ 'labs:liver': 'asked' });
  });

  it('saveVisitQuestionState возвращает true при успешной записи', () => {
    const ok = saveVisitQuestionState({ userQuestions: [], statuses: { 'labs:liver': 'asked' } });
    expect(ok).toBe(true);
    expect(loadVisitQuestionState().statuses).toEqual({ 'labs:liver': 'asked' });
  });
});
