import { describe, expect, it } from 'vitest';
import {
  LIVE_HR_BPM_MAX,
  LIVE_HR_BPM_MIN,
  LIVE_HR_STALE_MS,
  emptyLiveHrState,
  evaluateLiveHr,
  liveHrLabel,
  normalizeHeartRateSample,
  pickLatestHeartRate,
  type LiveHrState,
} from '../live-hr.engine';

const NOW = Date.parse('2026-12-20T12:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();

const sample = (over: Record<string, unknown> = {}) => ({
  dataType: 'heartRate',
  value: 132,
  unit: 'bpm',
  startDate: iso(NOW - 5000),
  endDate: iso(NOW - 3000),
  sourceName: 'Health Connect',
  ...over,
});

describe('live-hr.engine', () => {
  it('экспортирует границы bpm и порог устаревания, emptyLiveHrState честно пустой', () => {
    expect(LIVE_HR_BPM_MIN).toBe(30);
    expect(LIVE_HR_BPM_MAX).toBe(250);
    expect(LIVE_HR_STALE_MS).toBe(30_000);

    expect(emptyLiveHrState()).toEqual({
      status: 'idle',
      bpm: null,
      sampleAt: null,
      source: null,
      ageSec: null,
      updatedAt: null,
    });
    expect(emptyLiveHrState('permission_denied')).toMatchObject({
      status: 'permission_denied',
      bpm: null,
      sampleAt: null,
      source: null,
      ageSec: null,
      updatedAt: null,
    });
    expect(emptyLiveHrState('unsupported', 'нет плагина').reason).toBe('нет плагина');
  });

  describe('normalizeHeartRateSample', () => {
    it('нормализует валидный sample: округляет bpm, берёт endDate и trim sourceName', () => {
      expect(normalizeHeartRateSample(sample({ value: 132.4, sourceName: '  Health Connect  ' }), NOW)).toEqual({
        bpm: 132,
        sampleAt: NOW - 3000,
        source: 'Health Connect',
      });
    });

    it('принимает unit в любом регистре и отсутствующий unit', () => {
      expect(normalizeHeartRateSample(sample({ unit: 'BPM' }), NOW)?.bpm).toBe(132);
      expect(normalizeHeartRateSample(sample({ unit: undefined }), NOW)?.bpm).toBe(132);
      expect(normalizeHeartRateSample(sample({ unit: null }), NOW)?.bpm).toBe(132);
    });

    it('отбрасывает неизвестные единицы без конвертации', () => {
      expect(normalizeHeartRateSample(sample({ unit: 'hertz' }), NOW)).toBeNull();
      expect(normalizeHeartRateSample(sample({ unit: 'count' }), NOW)).toBeNull();
      expect(normalizeHeartRateSample(sample({ unit: '' }), NOW)).toBeNull();
    });

    it('отбрасывает нечисловые значения и bpm вне 30..250', () => {
      expect(normalizeHeartRateSample(sample({ value: Number.NaN }), NOW)).toBeNull();
      expect(normalizeHeartRateSample(sample({ value: Number.POSITIVE_INFINITY }), NOW)).toBeNull();
      expect(normalizeHeartRateSample(sample({ value: '132' }), NOW)).toBeNull();
      expect(normalizeHeartRateSample(sample({ value: 29 }), NOW)).toBeNull();
      expect(normalizeHeartRateSample(sample({ value: 251 }), NOW)).toBeNull();
      expect(normalizeHeartRateSample(sample({ value: 30 }), NOW)?.bpm).toBe(30);
      expect(normalizeHeartRateSample(sample({ value: 250 }), NOW)?.bpm).toBe(250);
    });

    it('берёт endDate, при битом endDate — startDate, без дат отбрасывает', () => {
      const endAt = NOW - 1000;
      const startAt = NOW - 9000;
      expect(normalizeHeartRateSample(sample({ endDate: iso(endAt), startDate: iso(startAt) }), NOW)?.sampleAt).toBe(
        endAt,
      );
      expect(normalizeHeartRateSample(sample({ endDate: 'not-a-date', startDate: iso(startAt) }), NOW)?.sampleAt).toBe(
        startAt,
      );
      expect(normalizeHeartRateSample(sample({ endDate: undefined, startDate: undefined }), NOW)).toBeNull();
      expect(normalizeHeartRateSample(sample({ endDate: '', startDate: 'nope' }), NOW)).toBeNull();
    });

    it('отбрасывает метку времени из будущего больше чем на 2 минуты', () => {
      expect(
        normalizeHeartRateSample(sample({ startDate: iso(NOW + 120_001), endDate: iso(NOW + 120_001) }), NOW),
      ).toBeNull();
      expect(
        normalizeHeartRateSample(sample({ startDate: iso(NOW + 120_000), endDate: iso(NOW + 120_000) }), NOW),
      ).not.toBeNull();
    });

    it('sourceName: trim до 40 символов или null', () => {
      expect(normalizeHeartRateSample(sample({ sourceName: '   ' }), NOW)?.source).toBeNull();
      expect(normalizeHeartRateSample(sample({ sourceName: 'a'.repeat(41) }), NOW)?.source).toBeNull();
      expect(normalizeHeartRateSample(sample({ sourceName: 'a'.repeat(40) }), NOW)?.source).toBe('a'.repeat(40));
      expect(normalizeHeartRateSample(sample({ sourceName: 123 }), NOW)?.source).toBeNull();
    });

    it('отбрасывает не-объекты', () => {
      expect(normalizeHeartRateSample(null, NOW)).toBeNull();
      expect(normalizeHeartRateSample('x', NOW)).toBeNull();
    });
  });

  describe('pickLatestHeartRate', () => {
    it('выбирает валидный sample с максимальным sampleAt независимо от порядка', () => {
      const samples = [
        sample({ value: 100, endDate: iso(NOW - 10_000), startDate: iso(NOW - 12_000) }),
        sample({ value: 132, endDate: iso(NOW - 2000), startDate: iso(NOW - 4000) }),
        sample({ value: 145, endDate: iso(NOW - 6000), startDate: iso(NOW - 8000) }),
      ];
      expect(pickLatestHeartRate(samples, NOW)).toEqual({
        bpm: 132,
        sampleAt: NOW - 2000,
        source: 'Health Connect',
      });
    });

    it('при равном sampleAt берёт последний валидный', () => {
      const at = iso(NOW - 2000);
      const samples = [
        sample({ value: 120, endDate: at, startDate: at }),
        sample({ value: 131, endDate: at, startDate: at, sourceName: 'Watch' }),
        sample({ value: 999, endDate: at, startDate: at }),
      ];
      expect(pickLatestHeartRate(samples, NOW)).toEqual({ bpm: 131, sampleAt: NOW - 2000, source: 'Watch' });
    });

    it('игнорирует мусор и не-массив', () => {
      expect(pickLatestHeartRate([null, { value: 'x' }, sample({ unit: 'hz' })], NOW)).toBeNull();
      expect(pickLatestHeartRate(null, NOW)).toBeNull();
      expect(pickLatestHeartRate({}, NOW)).toBeNull();
    });
  });

  describe('evaluateLiveHr', () => {
    it('свежий sample — live с возрастом в секундах', () => {
      const state = evaluateLiveHr([sample({ endDate: iso(NOW - 5000), startDate: iso(NOW - 7000) })], { now: NOW });
      expect(state).toEqual({
        status: 'live',
        bpm: 132,
        sampleAt: NOW - 5000,
        source: 'Health Connect',
        ageSec: 5,
        updatedAt: NOW,
      });
    });

    it('sample старше staleMs — stale', () => {
      const state = evaluateLiveHr([sample({ endDate: iso(NOW - 31_000), startDate: iso(NOW - 33_000) })], {
        now: NOW,
      });
      expect(state.status).toBe('stale');
      expect(state.ageSec).toBe(31);
      expect(state.bpm).toBe(132);
    });

    it('граница staleMs включительно — ещё live', () => {
      const state = evaluateLiveHr([sample({ endDate: iso(NOW - LIVE_HR_STALE_MS), startDate: iso(NOW - 32_000) })], {
        now: NOW,
      });
      expect(state.status).toBe('live');
      expect(state.ageSec).toBe(30);
    });

    it('пустые samples без previous — no_data, без выдуманных значений', () => {
      expect(evaluateLiveHr([], { now: NOW })).toEqual({
        status: 'no_data',
        bpm: null,
        sampleAt: null,
        source: null,
        ageSec: null,
        updatedAt: NOW,
      });
    });

    it('только битые samples без previous — тоже no_data', () => {
      const state = evaluateLiveHr([sample({ value: 10 }), sample({ unit: 'hz' })], { now: NOW });
      expect(state.status).toBe('no_data');
      expect(state.bpm).toBeNull();
    });

    it('пустые samples, но есть previous — сохраняет bpm/source и состаривает', () => {
      const previous: LiveHrState = {
        status: 'live',
        bpm: 132,
        sampleAt: NOW - 20_000,
        source: 'Health Connect',
        ageSec: 20,
        updatedAt: NOW - 10_000,
      };
      const stillLive = evaluateLiveHr([], { now: NOW, previous });
      expect(stillLive).toEqual({
        status: 'live',
        bpm: 132,
        sampleAt: NOW - 20_000,
        source: 'Health Connect',
        ageSec: 20,
        updatedAt: NOW,
      });

      const aged = evaluateLiveHr([], { now: NOW + 25_000, previous });
      expect(aged).toEqual({
        status: 'stale',
        bpm: 132,
        sampleAt: NOW - 20_000,
        source: 'Health Connect',
        ageSec: 45,
        updatedAt: NOW + 25_000,
      });
    });

    it('previous без bpm/sampleAt не превращается в live', () => {
      const state = evaluateLiveHr([], { now: NOW, previous: emptyLiveHrState('no_data') });
      expect(state.status).toBe('no_data');
      expect(state.bpm).toBeNull();
    });

    it('новый sample важнее previous', () => {
      const previous: LiveHrState = {
        status: 'live',
        bpm: 100,
        sampleAt: NOW - 1000,
        source: 'Old',
        ageSec: 1,
        updatedAt: NOW - 1000,
      };
      const state = evaluateLiveHr([sample({ value: 150, endDate: iso(NOW - 4000), startDate: iso(NOW - 6000) })], {
        now: NOW,
        previous,
      });
      expect(state.bpm).toBe(150);
      expect(state.source).toBe('Health Connect');
      expect(state.ageSec).toBe(4);
    });
  });

  describe('liveHrLabel', () => {
    const base: LiveHrState = {
      status: 'idle',
      bpm: null,
      sampleAt: null,
      source: null,
      ageSec: null,
      updatedAt: null,
    };

    it('подписи для всех статусов', () => {
      expect(liveHrLabel({ ...base, status: 'live', bpm: 132, ageSec: 2 })).toBe('Пульс 132');
      expect(liveHrLabel({ ...base, status: 'stale', bpm: 132, ageSec: 45 })).toBe('Пульс 132 · 45 с назад');
      expect(liveHrLabel({ ...base, status: 'no_data' })).toBe('Пульс — нет данных');
      expect(liveHrLabel({ ...base, status: 'permission_denied' })).toBe('Пульс — нет доступа');
      expect(liveHrLabel({ ...base, status: 'unsupported' })).toBe('Пульс — Health-приложение недоступно');
      expect(liveHrLabel({ ...base, status: 'idle' })).toBe('Пульс — ожидание');
    });

    it('null/undefined — ожидание, live без bpm не показывает null', () => {
      expect(liveHrLabel(null)).toBe('Пульс — ожидание');
      expect(liveHrLabel(undefined)).toBe('Пульс — ожидание');
      expect(liveHrLabel({ ...base, status: 'live', bpm: null })).toBe('Пульс — нет данных');
    });
  });
});
