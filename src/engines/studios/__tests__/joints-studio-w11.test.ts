import { beforeEach, describe, expect, it } from 'vitest';
import {
  JOINTS_FAVORITES_KEY,
  JOINTS_RECENT_KEY,
  clearFavorites,
  clearRecent,
  favoriteKey,
  isFavorite,
  loadFavorites,
  loadRecent,
  toggleFavorite,
  touchRecent,
} from '../joints-favorites';
import {
  JOINTS_BACKUP_KEYS,
  buildJointsBackup,
  exportJointsBackupJson,
  importJointsBackupJson,
  validateJointsBackup,
} from '../joints-backup';
import {
  JOINTS_REMINDERS_KEY,
  loadJointsReminders,
  markJointsReminderDone,
  nextJointsReminderAt,
  updateJointsReminder,
  upcomingJointsReminders,
} from '../joints-reminders';
import {
  ORTHO_TESTS,
  ORTHO_TESTS_KEY,
  deleteOrthoResult,
  latestOrthoResults,
  loadOrthoResults,
  orthoTestById,
  saveOrthoResult,
  validateOrthoResult,
} from '../joint-ortho-tests';
import {
  TP_MY_POINTS_KEY,
  loadMyTriggerPoints,
  removeMyTriggerPoint,
  saveMyTriggerPoint,
  summarizeMyTriggerPoints,
} from '../trigger-point-my-points';
import { TRIGGER_QUIZ, checkQuizAnswer, quizScore } from '../../../data/studios/trigger-quiz';
import { JOINTS_SEARCH_SUGGESTIONS, searchJointsStudio, tokenizeJointsSearch } from '../joints-studio-search';
import { buildJointsDashboard } from '../joints-studio-dashboard';
import { correlateMovementWithPain } from '../movement-correlations';
import { TP_LOG_KEY } from '../trigger-point-log.engine';
import { JOINT_SYMPTOM_LOG_KEY } from '../joint-symptom-log.engine';
import type {
  GuideIndexEntry,
  LocatorData,
  StudyDef,
  TpExerciseDef,
  TriggerMuscleDef,
} from '../../../data/myofascial/types';

beforeEach(() => {
  localStorage.clear();
});

function fav(kind: 'muscle' | 'guide', id: string, label: string) {
  return { kind, id, label };
}

describe('joints-favorites — избранное и недавние (SX-16)', () => {
  it('toggle добавляет и убирает; ключ kind:id', () => {
    expect(loadFavorites()).toEqual([]);
    const added = toggleFavorite(fav('muscle', 'trapezius', 'Трапециевидная мышца'), '2027-01-02T10:00:00.000Z');
    expect(added).toHaveLength(1);
    expect(added[0].addedAt).toBe('2027-01-02T10:00:00.000Z');
    expect(favoriteKey(added[0])).toBe('muscle:trapezius');
    expect(isFavorite('muscle', 'trapezius')).toBe(true);
    expect(isFavorite('guide', 'trapezius')).toBe(false);
    const removed = toggleFavorite(fav('muscle', 'trapezius', 'Трапециевидная мышца'));
    expect(removed).toEqual([]);
    expect(JSON.parse(localStorage.getItem(JOINTS_FAVORITES_KEY) || '[]')).toEqual([]);
  });

  it('валидация: пустые id/label игнорируются, дубли схлопываются, лимит 100', () => {
    toggleFavorite({ kind: 'muscle', id: '', label: 'x' });
    toggleFavorite({ kind: 'muscle', id: 'a', label: '' });
    expect(loadFavorites()).toEqual([]);
    for (let i = 0; i < 105; i += 1) toggleFavorite(fav('muscle', `m${i}`, `М${i}`));
    expect(loadFavorites().length).toBe(100);
    // повреждённый JSON → пусто
    localStorage.setItem(JOINTS_FAVORITES_KEY, '{bad');
    expect(loadFavorites()).toEqual([]);
    clearFavorites();
  });

  it('touchRecent: новые сверху, дубли вытесняются, лимит 30', () => {
    touchRecent(fav('guide', 'a', 'A'));
    touchRecent(fav('guide', 'b', 'B'));
    const list = touchRecent(fav('guide', 'a', 'A'));
    expect(list.map((f) => f.id)).toEqual(['a', 'b']);
    for (let i = 0; i < 40; i += 1) touchRecent(fav('muscle', `m${i}`, `M${i}`));
    expect(loadRecent().length).toBe(30);
    expect(loadRecent()[0].id).toBe('m39');
    expect(JSON.parse(localStorage.getItem(JOINTS_RECENT_KEY) || '[]')).toHaveLength(30);
    clearRecent();
    expect(loadRecent()).toEqual([]);
  });
});

describe('joints-backup — экспорт/импорт (SX-15)', () => {
  it('экспорт содержит только известные непустые ключи и версию', () => {
    localStorage.setItem('he_trigger_point_log_v1', JSON.stringify([{ date: '2027-01-01', areas: ['neck'], pain: 4 }]));
    localStorage.setItem('he_joints_favorites_v1', JSON.stringify([fav('muscle', 'trapezius', 'Т')]));
    const b = buildJointsBackup('2027-01-02T00:00:00.000Z');
    expect(b.app).toBe('bodybuildhealth');
    expect(b.studio).toBe('joints');
    expect(b.version).toBe(1);
    expect(b.exportedAt).toBe('2027-01-02T00:00:00.000Z');
    expect(Object.keys(b.keys).sort()).toEqual(['he_joints_favorites_v1', 'he_trigger_point_log_v1']);
    expect(Object.keys(b.keys).every((k) => (JOINTS_BACKUP_KEYS as readonly string[]).includes(k))).toBe(true);
  });

  it('round-trip: экспорт → очистка → импорт восстанавливает ключи', () => {
    localStorage.setItem(
      'he_trigger_point_log_v1',
      JSON.stringify([{ id: 'x', date: '2027-01-01', areas: ['neck'], pain: 7 }]),
    );
    localStorage.setItem(
      'he_tp_my_points_v1',
      JSON.stringify({ 'x-1': { trpId: 'x-1', foundAt: '2027-01-01', tender: true } }),
    );
    const json = exportJointsBackupJson('2027-01-02T00:00:00.000Z');
    localStorage.clear();
    const res = importJointsBackupJson(json);
    expect(res.ok).toBe(true);
    expect(res.importedKeys).toBe(2);
    expect(JSON.parse(localStorage.getItem('he_trigger_point_log_v1') || '[]')[0].pain).toBe(7);
    expect(localStorage.getItem('he_tp_my_points_v1')).toContain('x-1');
  });

  it('ошибки: битый JSON, чужой app/studio, неизвестная версия, неизвестный ключ, невалидное значение', () => {
    expect(importJointsBackupJson('{oops')).toMatchObject({ ok: false, importedKeys: 0 });
    const good = buildJointsBackup('2027-01-02T00:00:00.000Z');
    expect(validateJointsBackup({ ...good, app: 'other' }).errors.join()).toContain('app');
    expect(validateJointsBackup({ ...good, studio: 'health' }).errors.join()).toContain('studio');
    expect(validateJointsBackup({ ...good, version: 99 }).errors.join()).toContain('версия');
    expect(validateJointsBackup({ ...good, keys: { he_hack: '1' } }).errors.join()).toContain('Неизвестный ключ');
    expect(validateJointsBackup({ ...good, keys: { he_trigger_point_log_v1: '{bad' } }).errors.join()).toContain(
      'повреждённый JSON',
    );
    expect(validateJointsBackup({ ...good, keys: { he_trigger_point_log_v1: 42 } }).errors.join()).toContain('строкой');
    expect(validateJointsBackup(null)).toMatchObject({ ok: false });
    expect(validateJointsBackup(good)).toMatchObject({ ok: true });
  });
});

describe('joints-reminders — расписание (SX-14)', () => {
  it('по умолчанию 3 напоминания выключены', () => {
    const list = loadJointsReminders();
    expect(list.map((r) => r.kind)).toEqual(['pain_checkin', 'recheck', 'movement']);
    expect(list.every((r) => !r.enabled)).toBe(true);
    expect(upcomingJointsReminders('2027-01-02', '09:00')).toEqual([]);
  });

  it('nextJointsReminderAt: выключено → null; без lastDone — сегодня/завтра по времени', () => {
    const base = loadJointsReminders().find((r) => r.kind === 'pain_checkin')!;
    expect(nextJointsReminderAt({ ...base, enabled: false }, '2027-01-02', '09:00')).toBeNull();
    expect(nextJointsReminderAt({ ...base, enabled: true, time: '19:00' }, '2027-01-02', '09:00')).toBe(
      '2027-01-02T19:00',
    );
    expect(nextJointsReminderAt({ ...base, enabled: true, time: '08:00' }, '2027-01-02', '09:00')).toBe(
      '2027-01-03T08:00',
    );
  });

  it('после отметки «сделано» следующее — lastDone + everyDays', () => {
    updateJointsReminder('pain_checkin', { enabled: true, time: '19:00', everyDays: 3 });
    markJointsReminderDone('pain_checkin', '2027-01-01');
    const s = loadJointsReminders().find((r) => r.kind === 'pain_checkin')!;
    expect(nextJointsReminderAt(s, '2027-01-02', '09:00')).toBe('2027-01-04T19:00');
    // если дата в прошлом → сегодня
    expect(nextJointsReminderAt(s, '2027-02-01', '09:00')).toBe('2027-02-01T19:00');
    const upcoming = upcomingJointsReminders('2027-01-02', '09:00');
    expect(upcoming).toHaveLength(1);
    expect(upcoming[0].at).toBe('2027-01-04T19:00');
    expect(JSON.parse(localStorage.getItem(JOINTS_REMINDERS_KEY) || '[]')).toHaveLength(3);
  });

  it('валидация времени и everyDays', () => {
    updateJointsReminder('movement', { enabled: true, time: '25:99', everyDays: 99 });
    const s = loadJointsReminders().find((r) => r.kind === 'movement')!;
    expect(s.time).toBe('18:00');
    expect(s.everyDays).toBe(30);
  });
});

describe('joint-ortho-tests — библиотека и история (SX-07)', () => {
  it('10+ тестов, уникальные id, заполненные поля, дисклеймер', () => {
    expect(ORTHO_TESTS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(ORTHO_TESTS.map((t) => t.id)).size).toBe(ORTHO_TESTS.length);
    for (const t of ORTHO_TESTS) {
      expect(t.name.length).toBeGreaterThan(3);
      expect(t.purpose.length).toBeGreaterThan(10);
      expect(t.howTo.length).toBeGreaterThanOrEqual(2);
      expect(t.positive.length).toBeGreaterThan(10);
      expect(t.caution.length).toBeGreaterThan(10);
      expect(orthoTestById(t.id)?.id).toBe(t.id);
    }
    expect(orthoTestById('slr')?.name).toContain('SLR');
    expect(orthoTestById('nope')).toBeUndefined();
  });

  it('валидация записи результата', () => {
    expect(validateOrthoResult({ testId: 'slr', date: '2027-01-02', side: 'left', result: 'positive' }).ok).toBe(true);
    expect(
      validateOrthoResult({ testId: 'nope', date: '2027-01-02', side: 'left', result: 'positive' }).errors.join(),
    ).toContain('Неизвестный тест');
    expect(validateOrthoResult({ testId: 'slr', date: '02.01.2027', side: 'left', result: 'positive' }).ok).toBe(false);
    expect(
      validateOrthoResult({ testId: 'slr', date: '2027-01-02', side: 'middle' as never, result: 'positive' }).ok,
    ).toBe(false);
    expect(validateOrthoResult({ testId: 'slr', date: '2027-01-02', side: 'left', result: 'maybe' as never }).ok).toBe(
      false,
    );
  });

  it('сохранение, сортировка по дате, последние результаты, удаление', () => {
    saveOrthoResult({ testId: 'slr', date: '2027-01-01', side: 'left', result: 'negative' });
    saveOrthoResult({ testId: 'slr', date: '2027-01-05', side: 'left', result: 'positive', note: 'боль в стопу' });
    saveOrthoResult({ testId: 'faber', date: '2027-01-03', side: 'both', result: 'unclear' });
    const list = loadOrthoResults();
    expect(list).toHaveLength(3);
    expect(list[0].date).toBe('2027-01-05');
    const latest = latestOrthoResults();
    expect(latest.slr?.result).toBe('positive');
    expect(latest.faber?.result).toBe('unclear');
    const afterDel = deleteOrthoResult(list[0].id);
    expect(afterDel).toHaveLength(2);
    // невалидная не пишется
    const bad = saveOrthoResult({ testId: 'slr', date: 'bad', side: 'left', result: 'positive' });
    expect(bad.ok).toBe(false);
    expect(loadOrthoResults()).toHaveLength(2);
    expect(JSON.parse(localStorage.getItem(ORTHO_TESTS_KEY) || '[]')).toHaveLength(2);
  });
});

describe('trigger-point-my-points — «Мои ТТ» (SX-08)', () => {
  it('отметка/обновление/удаление и сводка', () => {
    saveMyTriggerPoint('upper-trapezius-1', { tender: true, helped: 'массаж мячом' }, '2027-01-02T10:00:00.000Z');
    saveMyTriggerPoint('upper-trapezius-2', { tender: false }, '2027-01-02T10:05:00.000Z');
    saveMyTriggerPoint(
      'middle-trapezius-2',
      { tender: true, helped: 'массаж мячом', note: 'после тренировки' },
      '2027-01-03T10:00:00.000Z',
    );
    const list = loadMyTriggerPoints();
    expect(list).toHaveLength(3);
    const sum = summarizeMyTriggerPoints(list);
    expect(sum.total).toBe(3);
    expect(sum.tenderCount).toBe(2);
    expect(sum.byMuscle[0]).toMatchObject({ muscleId: 'upper-trapezius', count: 2, tender: 1 });
    expect(sum.byMuscle.some((m) => m.muscleId === 'middle-trapezius')).toBe(true);
    expect(sum.topHelped[0]).toEqual({ text: 'массаж мячом', count: 2 });
    // обновление не дублирует
    saveMyTriggerPoint('upper-trapezius-1', { tender: false });
    expect(loadMyTriggerPoints()).toHaveLength(3);
    expect(loadMyTriggerPoints().find((p) => p.trpId === 'upper-trapezius-1')?.tender).toBe(false);
    removeMyTriggerPoint('upper-trapezius-1');
    expect(loadMyTriggerPoints()).toHaveLength(2);
    expect(JSON.parse(localStorage.getItem(TP_MY_POINTS_KEY) || '{}')).toHaveProperty('middle-trapezius-2');
    // валидация: пустой id
    saveMyTriggerPoint('   ', { tender: true });
    expect(loadMyTriggerPoints()).toHaveLength(2);
  });
});

describe('trigger-quiz — мини-квиз (SX-10)', () => {
  it('10 вопросов, 4 варианта, корректный индекс, пояснения', () => {
    expect(TRIGGER_QUIZ).toHaveLength(10);
    const ids = new Set(TRIGGER_QUIZ.map((q) => q.id));
    expect(ids.size).toBe(10);
    for (const q of TRIGGER_QUIZ) {
      expect(q.options).toHaveLength(4);
      expect(q.correctIndex).toBeGreaterThanOrEqual(0);
      expect(q.correctIndex).toBeLessThan(4);
      expect(q.explanation.length).toBeGreaterThan(10);
      expect(checkQuizAnswer(q, q.correctIndex)).toBe(true);
      const wrong = (q.correctIndex + 1) % 4;
      expect(checkQuizAnswer(q, wrong)).toBe(false);
    }
  });

  it('quizScore считает только отвеченные', () => {
    expect(quizScore([])).toEqual({ correct: 0, total: 0 });
    const answers: Array<number | null> = TRIGGER_QUIZ.map((q, i) => (i % 2 === 0 ? q.correctIndex : null));
    expect(quizScore(answers)).toEqual({ correct: 5, total: 5 });
    const allRight = TRIGGER_QUIZ.map((q) => q.correctIndex);
    expect(quizScore(allRight)).toEqual({ correct: 10, total: 10 });
  });
});

function muscle(id: string, name: string, nameRu: string, extra: Partial<TriggerMuscleDef> = {}): TriggerMuscleDef {
  return {
    id,
    slug: id,
    name,
    nameRu,
    regionIds: ['neck'],
    referralRegionIds: ['neck'],
    bundleIds: [],
    hmrGroupIds: [],
    triggerPoints: [
      {
        id: `${id}-1`,
        muscleId: id,
        label: 'TrP1',
        labelRu: 'ТТ1',
        shortLabel: 'TrP1',
        location: 'upper neck',
        referralText: 'side of neck to temple',
        patternRegionIds: ['neck'],
        pattern: ['temple'],
        feelsLike: 'ache',
        patientsReport: [],
        worse: [],
      },
    ],
    trpCount: 1,
    sections: [],
    complaints: [],
    aggravators: [],
    selfCare: [],
    cautions: [],
    redFlags: [],
    relatedMuscleIds: [],
    partnerMuscleIds: [],
    studyIds: [],
    exerciseRefs: [],
    searchTerms: ['trapezius', 'трапеция'],
    sourceUrl: 'https://example.test',
  };
}

const SEARCH_DATA = {
  muscles: [
    muscle('trapezius', 'Trapezius', 'Трапециевидная мышца'),
    muscle('piriformis', 'Piriformis', 'Грушевидная мышца'),
  ],
  locator: { areas: [] } as LocatorData,
  studies: [
    {
      id: 's1',
      slug: 'dry-needling-trapezius',
      title: 'Dry needling for trapezius trigger points',
      authors: ['Smith J'],
      year: 2024,
      journal: 'Pain',
      topics: ['Dry Needling'],
      muscleIds: ['trapezius'],
      studyType: 'RCT',
      sourceUrl: 'https://example.test/s1',
    },
  ] as StudyDef[],
  exercises: [
    {
      id: 'e1',
      slug: 'neck-stretch',
      name: 'Neck stretch',
      description: 'Gentle neck stretch',
      steps: [],
      cautions: [],
      muscleIds: ['trapezius'],
      regions: ['neck'],
      sourceUrl: 'x',
    },
  ] as unknown as TpExerciseDef[],
  guides: [
    { id: 'g1', slug: 'red-flags-urgent', title: 'Red Flags & Urgent Evaluation', summary: 'Urgent red flags guide' },
  ] as GuideIndexEntry[],
};

describe('joints-studio-search — единый поиск (SX-02)', () => {
  it('пустой запрос → []; токены отбрасывают односимвольные', () => {
    expect(searchJointsStudio('', SEARCH_DATA)).toEqual([]);
    expect(tokenizeJointsSearch('я и шея')).toEqual(['шея']);
    expect(JOINTS_SEARCH_SUGGESTIONS.length).toBeGreaterThanOrEqual(5);
  });

  it('находит мышцу, ТТ, область, гайд, исследование, упражнение и режим движения', () => {
    const kinds = (q: string) => searchJointsStudio(q, SEARCH_DATA).map((h) => `${h.kind}:${h.id}`);
    expect(kinds('трапециевидная')).toContain('muscle:trapezius');
    expect(kinds('trp1')).toContain('trigger_point:trapezius-1');
    expect(kinds('шея')).toContain('area:neck');
    expect(kinds('red flags')).toContain('guide:red-flags-urgent');
    expect(kinds('dry needling trapezius')).toContain('study:dry-needling-trapezius');
    expect(kinds('neck stretch')).toContain('exercise:neck-stretch');
    expect(kinds('приседание')).toContain('movement_mode:squat');
  });

  it('хит указывает раздел-назначение и цель; лимит и фильтр kinds', () => {
    const hit = searchJointsStudio('трапециевидная', SEARCH_DATA).find((h) => h.kind === 'muscle');
    expect(hit).toMatchObject({ section: 'muscles', target: 'trapezius' });
    const area = searchJointsStudio('шея', SEARCH_DATA).find((h) => h.kind === 'area');
    expect(area).toMatchObject({ section: 'map', target: 'neck' });
    expect(searchJointsStudio('трапециевидная', SEARCH_DATA, { kinds: ['guide'] })).toEqual([]);
    expect(searchJointsStudio('трапециевидная', SEARCH_DATA, { limit: 1 })).toHaveLength(1);
  });
});

describe('movement-correlations — связь боли с сессиями (SX-13)', () => {
  const session = (date: string) => ({
    id: `s-${date}`,
    date,
    mode: 'squat',
    createdAt: `${date}T10:00:00.000Z`,
    summary: { frames: 10 } as never,
    curves: [],
  });
  const pain = (date: string, p: number) => ({
    id: `${date}|neck`,
    date,
    areas: ['neck' as const],
    pain: p,
  });

  it('мало данных → sufficient false и без чисел', () => {
    const res = correlateMovementWithPain([session('2027-01-01')], [pain('2027-01-01', 5)]);
    expect(res.sufficient).toBe(false);
    expect(res.delta).toBeNull();
    expect(res.avgPainInWindows).toBeNull();
    expect(res.noteRu).toContain('мало');
  });

  it('достаточно данных → средние в окнах и вне, дельта', () => {
    const sessions = [session('2027-01-01'), session('2027-01-10'), session('2027-01-20')];
    const entries = [
      pain('2027-01-02', 6),
      pain('2027-01-03', 4),
      pain('2027-01-11', 5),
      pain('2027-01-06', 2),
      pain('2027-01-07', 2),
      pain('2027-01-15', 3),
      pain('2027-01-16', 3),
    ];
    const res = correlateMovementWithPain(sessions, entries, 2);
    expect(res.sufficient).toBe(true);
    expect(res.sessionsWithPainAfter).toBe(2);
    expect(res.entriesInWindows).toBe(3);
    expect(res.avgPainInWindows).toBe(5);
    expect(res.avgPainBaseline).toBe(2.5);
    expect(res.delta).toBe(2.5);
    expect(res.noteRu).toContain('не означает причину');
  });
});

describe('joints-studio-dashboard — верхний экран (SX-01)', () => {
  it('пустые данные: честные null/0, счётчики по умолчанию', () => {
    const m = buildJointsDashboard({ now: '2027-01-12' });
    expect(m.painNow.triggerLatest).toBeNull();
    expect(m.painNow.jointLatest).toBeNull();
    expect(m.triggerTrend.direction).toBe('no_data');
    expect(m.lastMovement).toBeNull();
    expect(m.weakLinks).toEqual([]);
    expect(m.ortho.total).toBe(0);
    expect(m.myPoints.total).toBe(0);
    expect(m.favorites).toBe(0);
    expect(m.reminders).toEqual([]);
    expect(m.correlation.sufficient).toBe(false);
    expect(m.counts).toEqual({ areas: 16, muscles: 119, trps: 250, exercises: 258, guides: 225, studies: 547 });
    expect(m.today).toBe('2027-01-12');
  });

  it('с данными: последние записи, тренд, слабые звенья, счётчики, корреляции', () => {
    localStorage.setItem(
      TP_LOG_KEY,
      JSON.stringify([
        { id: '2027-01-02|neck', date: '2027-01-02', areas: ['neck'], pain: 7 },
        { id: '2027-01-11|neck', date: '2027-01-11', areas: ['neck'], pain: 4 },
        { id: '2027-01-12|head', date: '2027-01-12', areas: ['head'], pain: 3 },
      ]),
    );
    localStorage.setItem(
      JOINT_SYMPTOM_LOG_KEY,
      JSON.stringify([
        { date: '2027-01-05', joint: 'knee', pain: 7 },
        { date: '2027-01-09', joint: 'shoulder', pain: 3 },
      ]),
    );
    saveOrthoResult({ testId: 'slr', date: '2027-01-06', side: 'left', result: 'positive' });
    saveMyTriggerPoint('upper-trapezius-1', { tender: true }, '2027-01-07T00:00:00.000Z');
    toggleFavorite(fav('muscle', 'trapezius', 'Т'));
    touchRecent(fav('guide', 'glossary', 'Glossary'));
    updateJointsReminder('pain_checkin', { enabled: true, time: '19:00' });

    const m = buildJointsDashboard({
      now: '2027-01-12',
      nowIso: '2027-01-12T10:00:00.000Z',
      counts: { studies: 547, muscles: 119 },
    });
    expect(m.painNow.triggerLatest?.date).toBe('2027-01-12');
    expect(m.painNow.jointLatest?.date).toBe('2027-01-09');
    expect(m.painNow.trigger7d).toBe(2);
    expect(m.painNow.joint7d).toBe(1);
    expect(m.triggerTrend.latestPain).toBe(3);
    expect(m.weakLinks).toEqual([{ joint: 'knee', pain: 7, date: '2027-01-05' }]);
    expect(m.ortho).toMatchObject({ total: 1, positives: 1 });
    expect(m.ortho.last?.testId).toBe('slr');
    expect(m.myPoints).toEqual({ total: 1, tender: 1 });
    expect(m.favorites).toBe(1);
    expect(m.recent[0].id).toBe('glossary');
    expect(m.reminders).toHaveLength(1);
    expect(m.reminders[0].at).toBe('2027-01-12T19:00');
    expect(m.counts.studies).toBe(547);
    expect(m.counts.guides).toBe(225);
    expect(m.generatedAt).toBe('2027-01-12T10:00:00.000Z');
  });
});
