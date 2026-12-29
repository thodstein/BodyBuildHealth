import { beforeEach, describe, expect, it } from 'vitest';
import {
  PROTOCOL_JOURNAL_KEY,
  PROTOCOL_LIBRARY,
  buildWeeklyProtocolPlan,
  getProtocolsForJoint,
  loadProtocolJournal,
  protocolAdherence,
  saveProtocolCompletion,
} from '../protocol-scheduler.engine';

beforeEach(() => {
  localStorage.clear();
});

describe('protocol-scheduler.engine', () => {
  describe('библиотека', () => {
    it('≥8 протоколов, покрыты все 8 суставов, упражнения 2–4 подхода, есть дисклеймер', () => {
      expect(PROTOCOL_LIBRARY.length).toBeGreaterThanOrEqual(8);
      const ids = PROTOCOL_LIBRARY.map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const joint of ['shoulder', 'elbow', 'wrist', 'spine', 'hip', 'knee', 'ankle', 'neck']) {
        expect(getProtocolsForJoint(joint).length).toBeGreaterThan(0);
      }
      for (const p of PROTOCOL_LIBRARY) {
        expect(p.title.length).toBeGreaterThan(0);
        expect(['prehab', 'rehab', 'mobility']).toContain(p.goal);
        expect(['beginner', 'intermediate', 'advanced']).toContain(p.level);
        expect(p.frequencyPerWeek).toBeGreaterThanOrEqual(1);
        expect(p.frequencyPerWeek).toBeLessThanOrEqual(7);
        expect(p.description.toLowerCase()).toContain('не диагноз');
        expect(p.exercises.length).toBeGreaterThanOrEqual(3);
        for (const ex of p.exercises) {
          expect(ex.name.length).toBeGreaterThan(0);
          expect(Number.isInteger(ex.sets)).toBe(true);
          expect(ex.sets).toBeGreaterThanOrEqual(2);
          expect(ex.sets).toBeLessThanOrEqual(4);
          expect(typeof ex.reps).toBe('string');
          expect(ex.reps.length).toBeGreaterThan(0);
        }
      }
      expect(PROTOCOL_LIBRARY.some((p) => p.goal === 'prehab')).toBe(true);
      expect(PROTOCOL_LIBRARY.some((p) => p.goal === 'mobility')).toBe(true);
      expect(PROTOCOL_LIBRARY.some((p) => p.goal === 'rehab')).toBe(true);
    });

    it('getProtocolsForJoint: регистр и пробелы игнорируются, неизвестный → [], general отдельно', () => {
      const knee = getProtocolsForJoint('knee');
      expect(knee.length).toBeGreaterThan(0);
      expect(knee.every((p) => p.joint === 'knee')).toBe(true);
      expect(getProtocolsForJoint(' KNEE ')).toEqual(knee);
      expect(getProtocolsForJoint('unknown')).toEqual([]);
      expect(getProtocolsForJoint('')).toEqual([]);
      expect(getProtocolsForJoint('general').length).toBeGreaterThan(0);
    });
  });

  describe('журнал выполнений', () => {
    it('битое хранилище → [], upsert по date+protocolId, сортировка и персист', () => {
      localStorage.setItem(PROTOCOL_JOURNAL_KEY, '{{{');
      expect(loadProtocolJournal()).toEqual([]);
      localStorage.setItem(PROTOCOL_JOURNAL_KEY, JSON.stringify({ a: 1 }));
      expect(loadProtocolJournal()).toEqual([]);

      saveProtocolCompletion({ date: '2026-12-28', protocolId: 'knee_control_prehab', done: true });
      saveProtocolCompletion({ date: '2026-12-26', protocolId: 'knee_control_prehab', done: true, note: 'легко' });
      saveProtocolCompletion({ date: '2026-12-26', protocolId: 'knee_control_prehab', done: false }); // заменяет
      saveProtocolCompletion({ date: '2026-12-26', protocolId: 'ankle_mobility', done: true });
      saveProtocolCompletion({ date: 'bad', protocolId: 'knee_control_prehab', done: true }); // отклонено
      saveProtocolCompletion({ date: '2026-12-27', protocolId: '   ', done: true }); // отклонено

      const list = loadProtocolJournal();
      expect(list).toEqual([
        { date: '2026-12-26', protocolId: 'ankle_mobility', done: true },
        { date: '2026-12-26', protocolId: 'knee_control_prehab', done: false },
        { date: '2026-12-28', protocolId: 'knee_control_prehab', done: true },
      ]);
      expect(JSON.parse(localStorage.getItem(PROTOCOL_JOURNAL_KEY) || '[]')).toHaveLength(3);
    });
  });

  describe('приверженность', () => {
    it('planned по frequencyPerWeek, окно days, уникальные даты, lastDone', () => {
      const knee = getProtocolsForJoint('knee')[0];
      expect(knee.frequencyPerWeek).toBe(3);
      // 3×/нед за 28 дней = 12 плановых
      saveProtocolCompletion({ date: '2026-12-28', protocolId: knee.id, done: true });
      saveProtocolCompletion({ date: '2026-12-23', protocolId: knee.id, done: true });
      saveProtocolCompletion({ date: '2026-11-10', protocolId: knee.id, done: true }); // вне окна 28 дней
      saveProtocolCompletion({ date: '2026-12-29', protocolId: knee.id, done: false });

      const adh = protocolAdherence(knee.id, 28, '2026-12-30');
      expect(adh).toEqual({ planned: 12, done: 2, pct: 17, lastDone: '2026-12-28' });
    });

    it('pct ограничен 100, done=false не считается, неизвестный протокол → нули', () => {
      const general = PROTOCOL_LIBRARY.find((p) => p.id === 'general_cars_warmup');
      expect(general).toBeDefined();
      // 5×/нед за 14 дней = 10 плановых; 12 выполненных дат в окне → 100%
      for (let d = 17; d <= 28; d++) {
        saveProtocolCompletion({ date: `2026-12-${d}`, protocolId: general!.id, done: true });
      }
      saveProtocolCompletion({ date: '2026-12-28', protocolId: general!.id, done: false }); // upsert заменяет на false
      saveProtocolCompletion({ date: '2026-12-28', protocolId: general!.id, done: true });

      const adh = protocolAdherence(general!.id, 14, '2026-12-30');
      expect(adh.planned).toBe(10);
      expect(adh.done).toBe(12);
      expect(adh.pct).toBe(100);
      expect(adh.lastDone).toBe('2026-12-28');

      expect(protocolAdherence('unknown_protocol', 28, '2026-12-30')).toEqual({
        planned: 0,
        done: 0,
        pct: 0,
        lastDone: null,
      });
    });

    it('только done=false → done 0, pct 0, lastDone null', () => {
      const knee = getProtocolsForJoint('knee')[0];
      saveProtocolCompletion({ date: '2026-12-28', protocolId: knee.id, done: false });
      expect(protocolAdherence(knee.id, 28, '2026-12-30')).toEqual({ planned: 12, done: 0, pct: 0, lastDone: null });
    });
  });

  describe('недельный план', () => {
    it('пустой список и только неизвестные id → []', () => {
      expect(buildWeeklyProtocolPlan([], '2026-12-30')).toEqual([]);
      expect(buildWeeklyProtocolPlan(['nope', 'nope2'], '2026-12-30')).toEqual([]);
    });

    it('7 дней подряд от now, частота протокола = frequencyPerWeek, равномерно', () => {
      const knee = getProtocolsForJoint('knee')[0];
      const plan = buildWeeklyProtocolPlan([knee.id], '2026-12-30');
      expect(plan).toHaveLength(7);
      expect(plan.map((d) => d.date)).toEqual([
        '2026-12-30',
        '2026-12-31',
        '2027-01-01',
        '2027-01-02',
        '2027-01-03',
        '2027-01-04',
        '2027-01-05',
      ]);
      expect(plan.flatMap((d) => d.protocolIds).filter((id) => id === knee.id)).toHaveLength(knee.frequencyPerWeek);
      for (const d of plan) {
        expect(new Set(d.protocolIds).size).toBe(d.protocolIds.length);
      }
      // 3 занятия равномерно: дни 1, 3, 5 (вт, чт, сб)
      expect(plan.map((d) => d.protocolIds.length)).toEqual([0, 1, 0, 1, 0, 1, 0]);
    });

    it('два протокола: дедуп id, счётчики равны частоте, внутри дня id уникальны и отсортированы', () => {
      const knee = getProtocolsForJoint('knee')[0];
      const ankle = getProtocolsForJoint('ankle')[0];
      const plan = buildWeeklyProtocolPlan([knee.id, ankle.id, knee.id, 'unknown'], '2026-12-30');
      expect(plan).toHaveLength(7);
      const count = (id: string) => plan.reduce((sum, d) => sum + (d.protocolIds.includes(id) ? 1 : 0), 0);
      expect(count(knee.id)).toBe(Math.min(7, knee.frequencyPerWeek));
      expect(count(ankle.id)).toBe(Math.min(7, ankle.frequencyPerWeek));
      for (const d of plan) {
        expect(new Set(d.protocolIds).size).toBe(d.protocolIds.length);
        expect([...d.protocolIds].sort((a, b) => a.localeCompare(b))).toEqual(d.protocolIds);
      }
      // раскладка сдвинута по индексу протокола в отсортированном списке
      const kneeDays = plan.map((d, i) => (d.protocolIds.includes(knee.id) ? i : -1)).filter((i) => i >= 0);
      const ankleDays = plan.map((d, i) => (d.protocolIds.includes(ankle.id) ? i : -1)).filter((i) => i >= 0);
      expect(kneeDays).toHaveLength(Math.min(7, knee.frequencyPerWeek));
      expect(ankleDays).toHaveLength(Math.min(7, ankle.frequencyPerWeek));
      expect(kneeDays).not.toEqual(ankleDays);
    });

    it('некорректный now → 7 валидных последовательных дат', () => {
      const knee = getProtocolsForJoint('knee')[0];
      const plan = buildWeeklyProtocolPlan([knee.id], '2026-02-31');
      expect(plan).toHaveLength(7);
      for (const d of plan) expect(/^\d{4}-\d{2}-\d{2}$/.test(d.date)).toBe(true);
      expect(new Set(plan.map((d) => d.date)).size).toBe(7);
    });
  });
});
