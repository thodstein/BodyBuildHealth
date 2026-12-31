/**
 * dashboard-today-model-degraded.test.ts — сбой одного источника «Сегодня»
 * не роняет экран: источник помечается в `degraded`, остальные карточки живут.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../engines/symptom-diary.engine', () => ({
  getSymptomDiaryStats: () => {
    throw new Error('symptom storage broken');
  },
}));

import { localIsoDate } from '../../core/local-date';
import { readDashboardToday } from '../dashboard-today-model';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('readDashboardToday — degraded sources', () => {
  it('сбой симптомов помечает health, но хаб и взаимодействия остаются', () => {
    localStorage.setItem(
      'he_drug_warnings',
      JSON.stringify({ date: localIsoDate(), count: 1, highCount: 1, warnings: ['X + Y'] }),
    );
    localStorage.setItem(
      'he_lab_diary',
      JSON.stringify([{ date: localIsoDate(), markers: [{}], totalMarkers: 1, abnormalCount: 0 }]),
    );
    const r = readDashboardToday('ru');
    expect(r.degraded).toContain('health');
    expect(r.health.activeSymptoms).toBe(0);
    expect(r.health.drugHigh).toBe(1);
    expect(r.health.hub.labs.empty).toBe(false);
  });
});
