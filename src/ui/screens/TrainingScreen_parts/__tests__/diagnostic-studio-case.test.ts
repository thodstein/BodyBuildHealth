import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DIAG_CASE_SCHEMA,
  DIAG_CASES_KEY,
  DIAG_CASES_MAX,
  canPersistDiagCases,
  caseStageCoverage,
  createDiagCase,
  diagId,
  effectiveCaseStatus,
  exportDiagCaseJson,
  importDiagCases,
  loadDiagCases,
  nextCaseRetest,
  parseDiagCases,
  removeDiagCase,
  sanitizeDiagCase,
  saveDiagCases,
  upsertDiagCase,
  type DiagnosticCase,
} from '../diagnostic-studio-case';

const fakeStorage = () => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
};

const baseCase = (direction: 'bb' | 'wl' = 'bb'): DiagnosticCase => ({
  ...createDiagCase(direction, new Date('2026-12-28T10:00:00.000Z')),
  facts: [
    {
      id: 'f1',
      kind: 'test',
      label: 'OHS',
      value: 4,
      unit: 'из 6',
      at: '2026-12-28T10:00:00.000Z',
      sourceRef: 'he_bb_diagnostics_hub_v1',
    },
  ],
  hypotheses: [
    {
      id: 'h1',
      label: 'Слабая зона: грудь — Не хватает объёма',
      confidence: 'medium',
      supportingFactIds: ['f1'],
      contradictingFactIds: [],
      supportingNotes: ['объём 6 сетов'],
    },
  ],
  corrections: [{ id: 'c1', priority: 1, title: 'Жим гантелей', dose: '3×10 @ 60%', targetTab: 'weak' }],
  exercises: [{ id: 'e1', title: 'Жим гантелей лёжа', dosage: '3×10' }],
  technique: { error: 'Локти разведены', cue: 'Локти ближе к корпусу', drill: 'Пауза 2 с', recheck: 'Повторить видео' },
  retests: [
    { id: 'r1', factId: 'OHS', dueAt: '2027-01-10', conditions: 'утро, та же обувь' },
    {
      id: 'r2',
      factId: 'e1RM присед',
      dueAt: '2027-01-20',
      doneAt: '2026-12-29T10:00:00.000Z',
      delta: 2.5,
      unit: 'кг',
    },
  ],
});

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* noop */
  }
});
afterEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* noop */
  }
});

describe('diagnostic-studio-case: модель, хранилище, миграции', () => {
  it('createDiagCase создаёт валидный активный кейс направления', () => {
    const c = createDiagCase('armlift', new Date('2026-12-28T10:00:00.000Z'));
    expect(c.direction).toBe('armlift');
    expect(c.status).toBe('active');
    expect(c.createdAt).toBe('2026-12-28T10:00:00.000Z');
    expect(c.facts).toEqual([]);
    expect(c.retests).toEqual([]);
    expect(sanitizeDiagCase(c)).toEqual(c);
    expect(diagId('x')).toMatch(/^x_/);
  });

  it('пустое/битое хранилище читается как пустой список, чужие поля отбрасываются', () => {
    expect(loadDiagCases()).toEqual([]);
    localStorage.setItem(DIAG_CASES_KEY, '{not json');
    expect(loadDiagCases()).toEqual([]);
    localStorage.setItem(DIAG_CASES_KEY, JSON.stringify({ cases: [{ id: 'x', direction: 'nope' }] }));
    expect(loadDiagCases()).toEqual([]);

    const dirty = {
      ...baseCase(),
      phone: '+7 000',
      token: 'secret',
      facts: [...baseCase().facts, { id: '', label: '' }],
    };
    const clean = sanitizeDiagCase(dirty);
    expect(clean).toBeTruthy();
    expect(JSON.stringify(clean)).not.toContain('phone');
    expect(JSON.stringify(clean)).not.toContain('token');
    expect(clean?.facts).toHaveLength(1);
  });

  it('parseDiagCases принимает массив и обёртку {cases}, дедуплицирует id и режет лимит', () => {
    const a = baseCase();
    const b = { ...baseCase('wl'), id: 'case_b' };
    expect(parseDiagCases(JSON.stringify([a, a, b])).map((c) => c.id)).toEqual([a.id, 'case_b']);
    expect(parseDiagCases(JSON.stringify({ cases: [a] }))).toHaveLength(1);
    const many = Array.from({ length: DIAG_CASES_MAX + 10 }, (_, i) => ({ ...baseCase(), id: `c${i}` }));
    expect(parseDiagCases(JSON.stringify(many))).toHaveLength(DIAG_CASES_MAX);
  });

  it('save/load/upsert/remove работают через localStorage и не бросают при квоте', () => {
    const c = baseCase();
    expect(upsertDiagCase(c).map((x) => x.id)).toEqual([c.id]);
    expect(loadDiagCases()[0].facts[0].label).toBe('OHS');
    const updated = { ...c, updatedAt: '2026-12-29T10:00:00.000Z', status: 'closed' as const };
    upsertDiagCase(updated);
    expect(loadDiagCases()).toHaveLength(1);
    expect(loadDiagCases()[0].status).toBe('closed');
    expect(removeDiagCase(c.id)).toEqual([]);
    expect(loadDiagCases()).toEqual([]);

    const throwing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadDiagCases(throwing)).toEqual([]);
    expect(saveDiagCases([c], throwing)).toBe(false);
  });

  it('при переполнении вытесняется самый старый draft, активные кейсы остаются', () => {
    const store = fakeStorage();
    const list: DiagnosticCase[] = Array.from({ length: DIAG_CASES_MAX }, (_, i) => ({
      ...baseCase(),
      id: `c${i}`,
      status: i === DIAG_CASES_MAX - 1 ? 'draft' : 'active',
    }));
    saveDiagCases(list, store);
    const next = { ...baseCase('wl'), id: 'new_case' };
    const after = upsertDiagCase(next, store);
    expect(after).toHaveLength(DIAG_CASES_MAX);
    expect(after.some((c) => c.id === 'new_case')).toBe(true);
    expect(after.some((c) => c.id === `c${DIAG_CASES_MAX - 1}`)).toBe(false);
  });

  it('статус retest-due вычисляется по дате; покрытие этапов и ближайший ретест честные', () => {
    const c = baseCase();
    const now = Date.parse('2026-12-28T12:00:00.000Z');
    expect(effectiveCaseStatus(c, now)).toBe('active');
    expect(effectiveCaseStatus(c, Date.parse('2027-01-11T00:00:00.000Z'))).toBe('retest-due');
    expect(effectiveCaseStatus({ ...c, status: 'closed' }, Date.parse('2027-01-11T00:00:00.000Z'))).toBe('closed');
    expect(effectiveCaseStatus({ ...c, status: 'draft' }, Date.parse('2027-01-11T00:00:00.000Z'))).toBe('draft');
    expect(nextCaseRetest(c)?.id).toBe('r1');
    const r1done = { ...c.retests[0], doneAt: '2026-12-29T10:00:00.000Z' };
    expect(nextCaseRetest({ ...c, retests: [r1done, { id: 'r2', factId: 'e1RM', dueAt: '2027-01-20' }] })?.id).toBe(
      'r2',
    );
    expect(nextCaseRetest({ ...c, retests: [r1done] })).toBeNull();
    expect(nextCaseRetest({ ...c, retests: [] })).toBeNull();

    expect(caseStageCoverage(c)).toEqual({
      diagnose: true,
      cause: true,
      correct: true,
      exercise: true,
      technique: true,
      retest: true,
    });
    const empty = createDiagCase('bb');
    expect(Object.values(caseStageCoverage(empty))).toEqual([false, false, false, false, false, false]);
  });

  it('экспорт/импорт JSON: схема, добавление, обновление новее, пропуск старее и битых', () => {
    const c = baseCase();
    const json = JSON.parse(exportDiagCaseJson(c, new Date('2026-12-28T11:00:00.000Z')));
    expect(json.schema).toBe(DIAG_CASE_SCHEMA);
    expect(json.exportedAt).toBe('2026-12-28T11:00:00.000Z');
    expect(json.case.id).toBe(c.id);

    const store = fakeStorage();
    const res1 = importDiagCases(JSON.stringify(json), store);
    expect(res1).toEqual({ added: 1, updated: 0, skipped: 0 });
    expect(loadDiagCases(store)).toHaveLength(1);

    // та же версия → пропуск
    const resSame = importDiagCases(JSON.stringify(json), store);
    expect(resSame).toEqual({ added: 0, updated: 0, skipped: 1 });

    // более свежая версия → обновление
    const newer = { ...json, case: { ...json.case, updatedAt: '2026-12-30T10:00:00.000Z', status: 'closed' } };
    const resNew = importDiagCases(JSON.stringify(newer), store);
    expect(resNew).toEqual({ added: 0, updated: 1, skipped: 0 });
    expect(loadDiagCases(store)[0].status).toBe('closed');

    // старее → пропуск
    expect(importDiagCases(JSON.stringify(json), store)).toEqual({ added: 0, updated: 0, skipped: 1 });

    expect(importDiagCases('{oops', store)).toEqual({ added: 0, updated: 0, skipped: 0, error: 'invalid-json' });
    expect(importDiagCases(JSON.stringify([{ id: 'bad' }]), store).skipped).toBe(1);
  });

  it('date-only ретест наступает в локальную полночь этого дня, а не в UTC; запись проверяется пробой', () => {
    const c: DiagnosticCase = { ...baseCase(), retests: [{ id: 'r1', factId: 'OHS', dueAt: '2027-01-10' }] };
    const localMidnight = new Date(2027, 0, 10, 0, 0, 0, 0).getTime();
    expect(effectiveCaseStatus(c, localMidnight - 1)).toBe('active');
    expect(effectiveCaseStatus(c, localMidnight)).toBe('retest-due');
    expect(nextCaseRetest(c)?.dueAt).toBe('2027-01-10'); // день не превращается в ISO-UTC
    expect(canPersistDiagCases()).toBe(true);
  });

  it('импорт сверх лимита: новые кейсы пропускаются, хранилище не растёт', () => {
    const store = fakeStorage();
    const full = Array.from({ length: DIAG_CASES_MAX }, (_, i) => ({ ...baseCase(), id: `c${i}` }));
    saveDiagCases(full, store);
    const res = importDiagCases(JSON.stringify({ ...baseCase('wl'), id: 'extra_case' }), store);
    expect(res).toEqual({ added: 0, updated: 0, skipped: 1 });
    expect(loadDiagCases(store)).toHaveLength(DIAG_CASES_MAX);
    expect(loadDiagCases(store).some((c) => c.id === 'extra_case')).toBe(false);
  });

  it('sanitize сохраняет заметки гипотез и why коррекции (новые поля волны 2–3)', () => {
    const c = baseCase();
    const clean = sanitizeDiagCase(
      JSON.parse(
        JSON.stringify({
          ...c,
          corrections: [{ ...c.corrections[0], why: 'движок: причина volume' }],
        }),
      ),
    );
    expect(clean?.hypotheses[0].supportingNotes).toEqual(['объём 6 сетов']);
    expect(clean?.corrections[0].why).toBe('движок: причина volume');
  });
});
