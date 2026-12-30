import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  TEMPO_DEFAULTS_KEY,
  TEMPO_DEFAULTS_VERSION,
  RECENT_TEMPO_LIMIT,
  normalizeExerciseKey,
  sanitizeTempoNotation,
  sanitizeTempoDefaults,
  createEmptyTempoDefaults,
  pushRecentTempo,
  withExerciseDefaultTempo,
  withRecentTempo,
  getExerciseDefaultTempo,
  readTempoDefaults,
  writeTempoDefaults,
  saveExerciseDefaultTempo,
  recordRecentTempo,
} from '../tempo-defaults.engine';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('tempo-defaults: sanitizeTempoNotation (переиспользует parseTempoCanon)', () => {
  it('канонизирует валидные нотации и отвергает мусор', () => {
    expect(sanitizeTempoNotation('3-1-1-0')).toBe('3-1-1-0');
    expect(sanitizeTempoNotation(' 2-0-x-0 ')).toBe('2-0-X-0');
    expect(sanitizeTempoNotation(' 3 - 1 - 1 - 0 ')).toBe('3-1-1-0');
    expect(sanitizeTempoNotation('0-0-0-0')).toBe('0-0-0-0');

    expect(sanitizeTempoNotation('abc')).toBeNull();
    expect(sanitizeTempoNotation('3-1-1')).toBeNull();
    expect(sanitizeTempoNotation('3-1-1-0-1')).toBeNull();
    expect(sanitizeTempoNotation('99-0-1-0')).toBeNull();
    expect(sanitizeTempoNotation('-1-0-1-0')).toBeNull();
    expect(sanitizeTempoNotation('')).toBeNull();
    expect(sanitizeTempoNotation(null)).toBeNull();
    expect(sanitizeTempoNotation(3110)).toBeNull();
  });
});

describe('tempo-defaults: нормализация и чистое состояние', () => {
  it('normalizeExerciseKey: trim, пробелы, нижний регистр', () => {
    expect(normalizeExerciseKey('  Жим   Лёжа ')).toBe('жим лёжа');
    expect(normalizeExerciseKey('Присед')).toBe('присед');
    expect(normalizeExerciseKey('   ')).toBe('');
    expect(normalizeExerciseKey(42)).toBe('');
  });

  it('sanitizeTempoDefaults чистит byExercise/recentTempos и отбрасывает битое', () => {
    const cleaned = sanitizeTempoDefaults({
      version: 99,
      byExercise: {
        ' Жим Лёжа ': '2-0-x-0',
        присед: '3-1-1-0',
        битый: 'abc',
        '': '3-1-1-0',
      },
      recentTempos: ['3-1-1-0', 'мусор', '3-1-1-0', '2-0-X-0', '2-0-1-0', '4-2-2-1', '1-0-1-0', '3-2-1-0'],
    });
    expect(cleaned.version).toBe(TEMPO_DEFAULTS_VERSION);
    expect(cleaned.byExercise).toEqual({ 'жим лёжа': '2-0-X-0', присед: '3-1-1-0' });
    expect(cleaned.recentTempos).toEqual(['3-1-1-0', '2-0-X-0', '2-0-1-0', '4-2-2-1', '1-0-1-0']);

    expect(sanitizeTempoDefaults(null)).toEqual(createEmptyTempoDefaults());
    expect(sanitizeTempoDefaults('oops')).toEqual(createEmptyTempoDefaults());
    expect(sanitizeTempoDefaults([])).toEqual(createEmptyTempoDefaults());
    expect(sanitizeTempoDefaults({ byExercise: [], recentTempos: 'x' })).toEqual(createEmptyTempoDefaults());
  });

  it('pushRecentTempo: newest first, без дублей, лимит 5', () => {
    const list = pushRecentTempo(['3-1-1-0', '2-0-1-0'], '2-0-1-0');
    expect(list).toEqual(['2-0-1-0', '3-1-1-0']);

    let recent: string[] = [];
    for (const n of ['3-1-1-0', '2-0-1-0', '4-2-2-1', '2-0-X-0', '1-0-1-0', '3-2-1-0']) {
      recent = pushRecentTempo(recent, n);
    }
    expect(RECENT_TEMPO_LIMIT).toBe(5);
    expect(recent).toEqual(['3-2-1-0', '1-0-1-0', '2-0-X-0', '4-2-2-1', '2-0-1-0']);
    // Старейший выпал, мусор игнорируется.
    expect(pushRecentTempo(recent, 'не темп')).toEqual(recent);
  });

  it('withExerciseDefaultTempo/withRecentTempo не мутируют исходное состояние', () => {
    const base = createEmptyTempoDefaults();
    const withDefault = withExerciseDefaultTempo(base, 'Жим лёжа', '2-0-X-0');
    expect(withDefault).not.toBeNull();
    expect(base.byExercise).toEqual({});
    expect(base.recentTempos).toEqual([]);
    expect(withDefault!.byExercise).toEqual({ 'жим лёжа': '2-0-X-0' });
    expect(withDefault!.recentTempos).toEqual(['2-0-X-0']);

    const next = withRecentTempo(withDefault!, '3-1-1-0');
    expect(next.recentTempos).toEqual(['3-1-1-0', '2-0-X-0']);
    expect(withDefault!.recentTempos).toEqual(['2-0-X-0']);

    expect(withExerciseDefaultTempo(base, '', '3-1-1-0')).toBeNull();
    expect(withExerciseDefaultTempo(base, 'Присед', 'nope')).toBeNull();
  });
});

describe('tempo-defaults: localStorage roundtrip', () => {
  it('сохраняет дефолт упражнения в he_studio_tempo_defaults_v1 и читает обратно', () => {
    const saved = saveExerciseDefaultTempo('  Жим  Лёжа ', '2-0-x-0');
    expect(saved).not.toBeNull();
    const raw = JSON.parse(localStorage.getItem(TEMPO_DEFAULTS_KEY) || 'null');
    expect(raw).toEqual({
      version: 1,
      byExercise: { 'жим лёжа': '2-0-X-0' },
      recentTempos: ['2-0-X-0'],
    });

    const read = readTempoDefaults();
    expect(read).toEqual(saved);
    expect(getExerciseDefaultTempo(read, 'жим лёжа')).toBe('2-0-X-0');
    expect(getExerciseDefaultTempo(read, '  ЖИМ   ЛЁЖА ')).toBe('2-0-X-0');
    expect(getExerciseDefaultTempo(read, 'Присед')).toBeNull();
  });

  it('recordRecentTempo обновляет историю newest first и лимит 5', () => {
    recordRecentTempo('3-1-1-0');
    recordRecentTempo('2-0-1-0');
    recordRecentTempo('4-2-2-1');
    recordRecentTempo('2-0-X-0');
    recordRecentTempo('1-0-1-0');
    recordRecentTempo('3-1-1-0');
    const state = readTempoDefaults();
    expect(state.recentTempos).toEqual(['3-1-1-0', '1-0-1-0', '2-0-X-0', '4-2-2-1', '2-0-1-0']);
    expect(state.recentTempos).toHaveLength(5);
  });

  it('невалидная нотация не пишет ключ', () => {
    expect(saveExerciseDefaultTempo('Присед', 'abc')).toBeNull();
    expect(localStorage.getItem(TEMPO_DEFAULTS_KEY)).toBeNull();
    expect(recordRecentTempo('abc')).toEqual(createEmptyTempoDefaults());
    expect(localStorage.getItem(TEMPO_DEFAULTS_KEY)).toBeNull();
  });

  it('битый JSON и сбой storage не роняют чтение/запись', () => {
    localStorage.setItem(TEMPO_DEFAULTS_KEY, '{не json');
    expect(readTempoDefaults()).toEqual(createEmptyTempoDefaults());

    localStorage.setItem(TEMPO_DEFAULTS_KEY, JSON.stringify({ version: 1, byExercise: 'oops', recentTempos: 5 }));
    expect(readTempoDefaults()).toEqual(createEmptyTempoDefaults());

    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(readTempoDefaults()).toEqual(createEmptyTempoDefaults());
    vi.restoreAllMocks();

    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    expect(writeTempoDefaults(createEmptyTempoDefaults())).toBe(false);
    expect(saveExerciseDefaultTempo('Присед', '3-1-1-0')).toBeNull();
    expect(recordRecentTempo('3-1-1-0')).toEqual(createEmptyTempoDefaults());
  });
});
