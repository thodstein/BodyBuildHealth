import { beforeEach, describe, expect, it } from 'vitest';
import {
  JOINT_TESTS_KEY,
  TEST_BATTERY,
  compareRetest,
  loadTestResults,
  lrSymmetry,
  saveTestResult,
} from '../test-battery.engine';

beforeEach(() => {
  localStorage.clear();
});

describe('test-battery.engine', () => {
  describe('батарея тестов', () => {
    it('≥6 тестов, уникальные id, покрыты 8 суставов, поля заполнены', () => {
      expect(TEST_BATTERY.length).toBeGreaterThanOrEqual(6);
      const ids = TEST_BATTERY.map((t) => t.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const t of TEST_BATTERY) {
        expect(t.id.length).toBeGreaterThan(0);
        expect(t.name.length).toBeGreaterThan(0);
        expect(t.unit.length).toBeGreaterThan(0);
        expect(t.description.length).toBeGreaterThan(0);
      }
      for (const joint of ['knee', 'shoulder', 'hip', 'spine', 'ankle', 'wrist', 'elbow', 'neck']) {
        expect(TEST_BATTERY.some((t) => t.joint === joint)).toBe(true);
      }
    });
  });

  describe('хранилище', () => {
    it('битое хранилище → [], валидные записи загружаются и сортируются; мусор отсеивается', () => {
      localStorage.setItem(JOINT_TESTS_KEY, 'not-json');
      expect(loadTestResults()).toEqual([]);
      localStorage.setItem(JOINT_TESTS_KEY, JSON.stringify({ a: 1 }));
      expect(loadTestResults()).toEqual([]);
      localStorage.setItem(
        JOINT_TESTS_KEY,
        JSON.stringify([
          { date: '2026-12-02', joint: 'knee', testId: 'knee_rom_flexion', value: 130, side: 'L' },
          { date: '2026-12-01', joint: 'knee', testId: 'knee_rom_flexion', value: 120 },
          { date: 'bad', joint: 'knee', testId: 'knee_rom_flexion', value: 100 },
          { date: '2026-12-01', joint: 'knee', testId: 'knee_rom_flexion', value: -5 },
          { date: '2026-12-01', joint: 'knee', testId: '', value: 5 },
          { date: '2026-12-01', joint: 'knee', testId: 'x', value: 5, side: 'X' },
        ]),
      );
      const loaded = loadTestResults();
      expect(loaded.map((r) => `${r.date}|${r.testId}|${r.side}|${r.value}`)).toEqual([
        '2026-12-01|knee_rom_flexion|bilateral|120',
        '2026-12-02|knee_rom_flexion|L|130',
      ]);
    });

    it('save: value 0 допустим, upsert по date+joint+testId+side, стороны независимы', () => {
      expect(saveTestResult({ date: 'bad', joint: 'knee', testId: 'knee_rom_flexion', value: 120 })).toEqual([]);
      expect(saveTestResult({ date: '2026-12-01', joint: 'knee', testId: 'knee_rom_flexion', value: NaN })).toEqual([]);
      expect(saveTestResult({ date: '2026-12-01', joint: 'knee', testId: 'knee_rom_flexion', value: -1 })).toEqual([]);
      expect(saveTestResult({ date: '2026-12-01', joint: ' ', testId: 'knee_rom_flexion', value: 10 })).toEqual([]);

      saveTestResult({ date: '2026-12-01', joint: 'knee', testId: 'knee_rom_flexion', value: 0 });
      saveTestResult({ date: '2026-12-01', joint: 'knee', testId: 'knee_rom_flexion', value: 125, side: 'L' });
      saveTestResult({ date: '2026-12-01', joint: 'knee', testId: 'knee_rom_flexion', value: 130, side: 'L' }); // заменяет
      const list = saveTestResult({
        date: '2026-12-01',
        joint: 'knee',
        testId: 'knee_rom_flexion',
        value: 118,
        side: 'R',
      });
      expect(list).toHaveLength(3);
      expect(list.map((r) => `${r.side}|${r.value}`)).toEqual(['bilateral|0', 'L|130', 'R|118']);
      expect(JSON.parse(localStorage.getItem(JOINT_TESTS_KEY) || '[]')).toHaveLength(3);
    });
  });

  describe('compareRetest', () => {
    it('нет данных и один замер → no_data', () => {
      expect(compareRetest('knee_rom_flexion', 'knee')).toEqual({
        first: null,
        latest: null,
        delta: null,
        pctDelta: null,
        direction: 'no_data',
        history: [],
      });
      saveTestResult({ date: '2026-12-01', joint: 'knee', testId: 'knee_rom_flexion', value: 120 });
      const one = compareRetest('knee_rom_flexion', 'knee', 'bilateral');
      expect(one.first?.value).toBe(120);
      expect(one.latest?.value).toBe(120);
      expect(one.delta).toBeNull();
      expect(one.pctDelta).toBeNull();
      expect(one.direction).toBe('no_data');
      expect(one.history).toHaveLength(1);
    });

    it('история по возрастанию, delta/pctDelta/direction, разделение сторон', () => {
      saveTestResult({ date: '2026-12-20', joint: 'knee', testId: 'knee_rom_flexion', value: 135, side: 'L' });
      saveTestResult({ date: '2026-12-01', joint: 'knee', testId: 'knee_rom_flexion', value: 120, side: 'L' });
      saveTestResult({ date: '2026-12-10', joint: 'knee', testId: 'knee_rom_flexion', value: 130, side: 'R' });
      saveTestResult({ date: '2026-12-20', joint: 'knee', testId: 'knee_rom_flexion', value: 110, side: 'R' });

      const left = compareRetest('knee_rom_flexion', 'knee', 'L');
      expect(left.history.map((r) => r.date)).toEqual(['2026-12-01', '2026-12-20']);
      expect(left.first?.value).toBe(120);
      expect(left.latest?.value).toBe(135);
      expect(left.delta).toBe(15);
      expect(left.pctDelta).toBe(12.5);
      expect(left.direction).toBe('up');

      const right = compareRetest('knee_rom_flexion', 'knee', 'R');
      expect(right.delta).toBe(-20);
      expect(right.pctDelta).toBe(-15.4);
      expect(right.direction).toBe('down');

      saveTestResult({ date: '2026-12-26', joint: 'knee', testId: 'knee_rom_flexion', value: 130, side: 'R' });
      const flat = compareRetest('knee_rom_flexion', 'knee', 'R');
      expect(flat.delta).toBe(0);
      expect(flat.pctDelta).toBe(0);
      expect(flat.direction).toBe('flat');
    });

    it('первый замер 0 → pctDelta null, direction по дельте', () => {
      saveTestResult({ date: '2026-12-01', joint: 'knee', testId: 'knee_rom_flexion', value: 0 });
      saveTestResult({ date: '2026-12-10', joint: 'knee', testId: 'knee_rom_flexion', value: 25 });
      const cmp = compareRetest('knee_rom_flexion', 'knee');
      expect(cmp.delta).toBe(25);
      expect(cmp.pctDelta).toBeNull();
      expect(cmp.direction).toBe('up');
    });
  });

  describe('lrSymmetry', () => {
    it('последняя общая дата приоритетна; diffPct = |L−R|/max×100; note содержит «не диагноз»', () => {
      const empty = lrSymmetry('knee_rom_flexion', 'knee');
      expect(empty.left).toBeNull();
      expect(empty.right).toBeNull();
      expect(empty.diffPct).toBeNull();
      expect(empty.note).toContain('не диагноз');

      saveTestResult({ date: '2026-12-10', joint: 'knee', testId: 'knee_rom_flexion', value: 100, side: 'L' });
      saveTestResult({ date: '2026-12-10', joint: 'knee', testId: 'knee_rom_flexion', value: 90, side: 'R' });
      saveTestResult({ date: '2026-12-20', joint: 'knee', testId: 'knee_rom_flexion', value: 80, side: 'L' });
      saveTestResult({ date: '2026-12-20', joint: 'knee', testId: 'knee_rom_flexion', value: 70, side: 'R' });
      saveTestResult({ date: '2026-12-25', joint: 'knee', testId: 'knee_rom_flexion', value: 85, side: 'L' });

      const latestCommon = lrSymmetry('knee_rom_flexion', 'knee');
      expect(latestCommon.left).toBe(80);
      expect(latestCommon.right).toBe(70);
      expect(latestCommon.diffPct).toBe(12.5);
      expect(latestCommon.note).toContain('12.5%');
      expect(latestCommon.note).toContain('не диагноз');

      const onDate = lrSymmetry('knee_rom_flexion', 'knee', '2026-12-10');
      expect(onDate.left).toBe(100);
      expect(onDate.right).toBe(90);
      expect(onDate.diffPct).toBe(10);
    });

    it('без общей даты — последние записи по каждой стороне', () => {
      saveTestResult({ date: '2026-12-10', joint: 'knee', testId: 'knee_rom_flexion', value: 100, side: 'L' });
      saveTestResult({ date: '2026-12-15', joint: 'knee', testId: 'knee_rom_flexion', value: 90, side: 'R' });
      const res = lrSymmetry('knee_rom_flexion', 'knee');
      expect(res.left).toBe(100);
      expect(res.right).toBe(90);
      expect(res.diffPct).toBe(10);
      expect(res.note).toContain('не диагноз');
    });

    it('равные значения → 0%, нули → null, одна сторона → null', () => {
      saveTestResult({ date: '2026-12-10', joint: 'shoulder', testId: 'shoulder_flexion_rom', value: 160, side: 'L' });
      saveTestResult({ date: '2026-12-10', joint: 'shoulder', testId: 'shoulder_flexion_rom', value: 160, side: 'R' });
      const equal = lrSymmetry('shoulder_flexion_rom', 'shoulder');
      expect(equal.diffPct).toBe(0);
      expect(equal.note).toContain('не диагноз');

      saveTestResult({ date: '2026-12-11', joint: 'shoulder', testId: 'shoulder_flexion_rom', value: 0, side: 'L' });
      saveTestResult({ date: '2026-12-11', joint: 'shoulder', testId: 'shoulder_flexion_rom', value: 0, side: 'R' });
      const zeros = lrSymmetry('shoulder_flexion_rom', 'shoulder');
      expect(zeros.left).toBe(0);
      expect(zeros.right).toBe(0);
      expect(zeros.diffPct).toBeNull();
      expect(zeros.note).toContain('не диагноз');

      saveTestResult({ date: '2026-12-12', joint: 'hip', testId: 'hip_flexion_rom', value: 110, side: 'L' });
      const oneSide = lrSymmetry('hip_flexion_rom', 'hip');
      expect(oneSide.left).toBe(110);
      expect(oneSide.right).toBeNull();
      expect(oneSide.diffPct).toBeNull();
      expect(oneSide.note).toContain('не диагноз');
      expect(oneSide.note).toContain('слева');
    });

    it('округление diffPct до 0.1', () => {
      saveTestResult({ date: '2026-12-10', joint: 'ankle', testId: 'ankle_knee_to_wall', value: 12, side: 'L' });
      saveTestResult({ date: '2026-12-10', joint: 'ankle', testId: 'ankle_knee_to_wall', value: 8, side: 'R' });
      const res = lrSymmetry('ankle_knee_to_wall', 'ankle');
      expect(res.diffPct).toBe(33.3); // 4/12*100 = 33.333…
    });
  });
});
