/**
 * Тесты движка голосовых счётов таймеров (D-16):
 * русские числительные 1…60, фразы фаз, дефолт «всё выключено»,
 * безопасный парсинг/хранение `he_timer_voice_v1`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TIMER_VOICE_SETTINGS,
  TIMER_VOICE_KEY,
  buildCountPhrase,
  buildPhaseAnnouncement,
  loadTimerVoiceSettings,
  parseTimerVoiceSettings,
  saveTimerVoiceSettings,
  timerVoiceEnabled,
} from '../timer-voice.engine';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('timer-voice: buildCountPhrase', () => {
  it('1…60 — русские слова, 1 → «раз»', () => {
    expect(buildCountPhrase(1)).toBe('раз');
    expect(buildCountPhrase(2)).toBe('два');
    expect(buildCountPhrase(3)).toBe('три');
    expect(buildCountPhrase(4)).toBe('четыре');
    expect(buildCountPhrase(5)).toBe('пять');
    expect(buildCountPhrase(9)).toBe('девять');
    expect(buildCountPhrase(10)).toBe('десять');
    expect(buildCountPhrase(60)).toBe('шестьдесят');
  });

  it('подростки и десятки с единицами — корректные формы', () => {
    expect(buildCountPhrase(11)).toBe('одиннадцать');
    expect(buildCountPhrase(12)).toBe('двенадцать');
    expect(buildCountPhrase(15)).toBe('пятнадцать');
    expect(buildCountPhrase(19)).toBe('девятнадцать');
    expect(buildCountPhrase(20)).toBe('двадцать');
    expect(buildCountPhrase(21)).toBe('двадцать один');
    expect(buildCountPhrase(22)).toBe('двадцать два');
    expect(buildCountPhrase(30)).toBe('тридцать');
    expect(buildCountPhrase(40)).toBe('сорок');
    expect(buildCountPhrase(41)).toBe('сорок один');
    expect(buildCountPhrase(50)).toBe('пятьдесят');
    expect(buildCountPhrase(59)).toBe('пятьдесят девять');
  });

  it('все 1…60 непустые, без цифр и без женского рода', () => {
    for (let n = 1; n <= 60; n += 1) {
      const phrase = buildCountPhrase(n);
      expect(phrase.length).toBeGreaterThan(0);
      expect(phrase).not.toMatch(/\d/);
      expect(phrase).not.toMatch(/одна\b|две\b/);
    }
    expect(new Set(Array.from({ length: 60 }, (_, i) => buildCountPhrase(i + 1))).size).toBe(60);
  });

  it('> 60 — числом; 0/отрицательные/нечисло — предсказуемо', () => {
    expect(buildCountPhrase(61)).toBe('61');
    expect(buildCountPhrase(120)).toBe('120');
    expect(buildCountPhrase(0)).toBe('0');
    expect(buildCountPhrase(-3)).toBe('-3');
    expect(buildCountPhrase(Number.NaN)).toBe('');
    expect(buildCountPhrase(Number.POSITIVE_INFINITY)).toBe('');
    expect(buildCountPhrase(2.9)).toBe('два');
  });
});

describe('timer-voice: buildPhaseAnnouncement', () => {
  it('базовые фразы фаз', () => {
    expect(buildPhaseAnnouncement('work')).toBe('Работа');
    expect(buildPhaseAnnouncement('rest')).toBe('Отдых');
    expect(buildPhaseAnnouncement('prepare')).toBe('Приготовься');
    expect(buildPhaseAnnouncement('cooldown')).toBe('Заминка');
    expect(buildPhaseAnnouncement('done')).toBe('Готово');
  });

  it('«Следующий этап: …» с подписью и без неё', () => {
    expect(buildPhaseAnnouncement('next', 'Отдых 30 с')).toBe('Следующий этап: Отдых 30 с');
    expect(buildPhaseAnnouncement('next', '  Жим лёжа  ')).toBe('Следующий этап: Жим лёжа');
    expect(buildPhaseAnnouncement('next')).toBe('Следующий этап');
    expect(buildPhaseAnnouncement('next', '   ')).toBe('Следующий этап');
  });

  it('подпись этапа и раунд подключаются опциями', () => {
    expect(buildPhaseAnnouncement('work')).toBe('Работа');
    expect(buildPhaseAnnouncement('work', 'Спринт')).toBe('Работа: Спринт');
    expect(buildPhaseAnnouncement('work', 'Спринт', { includeLabel: false })).toBe('Работа');
    expect(buildPhaseAnnouncement('work', 'Спринт', { includeLabel: true })).toBe('Работа: Спринт');
    expect(buildPhaseAnnouncement('rest', 'Работа')).toBe('Отдых: Работа');
    expect(buildPhaseAnnouncement('work', 'Работа')).toBe('Работа');
    expect(buildPhaseAnnouncement('work', '  Готово  ', { includeLabel: false })).toBe('Работа');
    expect(buildPhaseAnnouncement('work', undefined, { round: 2, totalRounds: 5 })).toBe('Работа. Раунд 2 из 5');
    expect(buildPhaseAnnouncement('rest', 'Пауза', { includeLabel: true, round: 1, totalRounds: 3 })).toBe(
      'Отдых: Пауза. Раунд 1 из 3',
    );
    expect(buildPhaseAnnouncement('done', undefined, { round: 5, totalRounds: 5 })).toBe('Готово');
    expect(buildPhaseAnnouncement('work', undefined, { round: 6, totalRounds: 5 })).toBe('Работа');
    expect(buildPhaseAnnouncement('work', undefined, { round: 1.5, totalRounds: 5 })).toBe('Работа');
  });
});

describe('timer-voice: настройки и хранение', () => {
  it('дефолт — всё выключено', () => {
    expect(DEFAULT_TIMER_VOICE_SETTINGS).toEqual({ enabled: false, announcePhases: false, countReps: false });
    expect(loadTimerVoiceSettings()).toEqual({ enabled: false, announcePhases: false, countReps: false });
    expect(timerVoiceEnabled(loadTimerVoiceSettings())).toBe(false);
    expect(timerVoiceEnabled(null)).toBe(false);
    expect(timerVoiceEnabled(undefined)).toBe(false);
  });

  it('save → load round-trip в he_timer_voice_v1', () => {
    const ok = saveTimerVoiceSettings({ enabled: true, announcePhases: true, countReps: false });
    expect(ok).toBe(true);
    const raw = JSON.parse(localStorage.getItem(TIMER_VOICE_KEY) || '{}');
    expect(raw).toEqual({ enabled: true, announcePhases: true, countReps: false });
    const loaded = loadTimerVoiceSettings();
    expect(loaded).toEqual({ enabled: true, announcePhases: true, countReps: false });
    expect(timerVoiceEnabled(loaded)).toBe(true);
  });

  it('битое хранилище и мусорные типы → безопасный дефолт/false', () => {
    localStorage.setItem(TIMER_VOICE_KEY, '{"broken":');
    expect(loadTimerVoiceSettings()).toEqual({ enabled: false, announcePhases: false, countReps: false });

    localStorage.setItem(TIMER_VOICE_KEY, '[]');
    expect(loadTimerVoiceSettings()).toEqual({ enabled: false, announcePhases: false, countReps: false });

    localStorage.setItem(TIMER_VOICE_KEY, JSON.stringify({ enabled: 'yes', announcePhases: 1, countReps: true }));
    expect(loadTimerVoiceSettings()).toEqual({ enabled: false, announcePhases: false, countReps: true });

    localStorage.setItem(TIMER_VOICE_KEY, JSON.stringify({ enabled: true, announcePhases: 'true' }));
    expect(loadTimerVoiceSettings()).toEqual({ enabled: true, announcePhases: false, countReps: false });
  });

  it('parseTimerVoiceSettings нормализует произвольное значение', () => {
    expect(parseTimerVoiceSettings(null)).toEqual({ enabled: false, announcePhases: false, countReps: false });
    expect(parseTimerVoiceSettings('строка')).toEqual({ enabled: false, announcePhases: false, countReps: false });
    expect(parseTimerVoiceSettings({ enabled: true, announcePhases: true, countReps: true })).toEqual({
      enabled: true,
      announcePhases: true,
      countReps: true,
    });
  });

  it('сбой записи/чтения localStorage не бросает исключение', () => {
    const setSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(saveTimerVoiceSettings({ enabled: true, announcePhases: true, countReps: true })).toBe(false);
    setSpy.mockRestore();

    const getSpy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(loadTimerVoiceSettings()).toEqual({ enabled: false, announcePhases: false, countReps: false });
    getSpy.mockRestore();
  });
});
