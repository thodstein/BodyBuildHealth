import { beforeEach, describe, expect, it } from 'vitest';
import {
  JOINT_PAIN_LEGACY_KEY,
  JOINT_SYMPTOM_LOG_KEY,
  buildPainLogMapFromSymptoms,
  detectJointRedFlags,
  jointSymptomTrend,
  loadJointSymptomLog,
  migrateLegacyJointPainLog,
  saveJointSymptomEntry,
  validateSymptomEntry,
  type JointSymptomEntry,
} from '../joint-symptom-log.engine';

beforeEach(() => {
  localStorage.clear();
});

function seed(entries: Array<[string, string, number]>): void {
  localStorage.setItem(
    JOINT_SYMPTOM_LOG_KEY,
    JSON.stringify(entries.map(([date, joint, pain]) => ({ date, joint, pain }))),
  );
}

describe('joint-symptom-log.engine', () => {
  describe('валидация', () => {
    it('pain обязателен и должен быть целым числом 0–10', () => {
      expect(validateSymptomEntry({ date: '2026-12-01', joint: 'knee', pain: 0 }).ok).toBe(true);
      expect(validateSymptomEntry({ date: '2026-12-01', joint: 'knee', pain: 10 }).ok).toBe(true);
      for (const bad of [11, -1, 4.5, NaN, Infinity]) {
        const res = validateSymptomEntry({ date: '2026-12-01', joint: 'knee', pain: bad });
        expect(res.ok).toBe(false);
        expect(res.entry).toBeUndefined();
        expect(res.errors.some((e) => e.includes('Боль'))).toBe(true);
      }
      expect(validateSymptomEntry({ date: '2026-12-01', joint: 'knee' }).ok).toBe(false);
      expect(validateSymptomEntry({ date: '2026-12-01', joint: 'knee', pain: '5' as unknown as number }).ok).toBe(
        false,
      );
    });

    it('дата — настоящая ISO YYYY-MM-DD, сустав непустой (произвольная строка допустима)', () => {
      expect(validateSymptomEntry({ date: '2026-02-31', joint: 'knee', pain: 2 }).ok).toBe(false);
      expect(validateSymptomEntry({ date: '2026-13-01', joint: 'knee', pain: 2 }).ok).toBe(false);
      expect(validateSymptomEntry({ date: '01.12.2026', joint: 'knee', pain: 2 }).ok).toBe(false);
      expect(validateSymptomEntry({ joint: 'knee', pain: 2 }).ok).toBe(false);
      expect(validateSymptomEntry({ date: '2026-12-01', joint: '   ', pain: 2 }).ok).toBe(false);
      expect(validateSymptomEntry({ date: '2026-12-01', joint: '', pain: 2 }).ok).toBe(false);
      const custom = validateSymptomEntry({ date: '2026-12-01', joint: 'toe', pain: 2 });
      expect(custom.ok).toBe(true);
      expect(custom.entry?.joint).toBe('toe');
    });

    it('опциональные шкалы 0–10, ROM 0–180, заметка обрезается и ≤500', () => {
      const ok = validateSymptomEntry({
        date: '2026-12-01',
        joint: 'knee',
        pain: 4,
        swelling: 0,
        stiffness: 10,
        morningPain: 3.5,
        romLeft: 0,
        romRight: 180,
        note: '  утром легче  ',
      });
      expect(ok.ok).toBe(true);
      expect(ok.entry).toMatchObject({
        swelling: 0,
        stiffness: 10,
        morningPain: 3.5,
        romLeft: 0,
        romRight: 180,
        note: 'утром легче',
      });
      expect(validateSymptomEntry({ date: '2026-12-01', joint: 'knee', pain: 4, swelling: 11 }).ok).toBe(false);
      expect(validateSymptomEntry({ date: '2026-12-01', joint: 'knee', pain: 4, stiffness: -1 }).ok).toBe(false);
      expect(validateSymptomEntry({ date: '2026-12-01', joint: 'knee', pain: 4, morningPain: 10.1 }).ok).toBe(false);
      expect(validateSymptomEntry({ date: '2026-12-01', joint: 'knee', pain: 4, romLeft: 181 }).ok).toBe(false);
      expect(validateSymptomEntry({ date: '2026-12-01', joint: 'knee', pain: 4, romRight: -1 }).ok).toBe(false);
      expect(validateSymptomEntry({ date: '2026-12-01', joint: 'knee', pain: 4, note: 'a'.repeat(500) }).ok).toBe(true);
      expect(validateSymptomEntry({ date: '2026-12-01', joint: 'knee', pain: 4, note: 'a'.repeat(501) }).ok).toBe(
        false,
      );
      expect(
        validateSymptomEntry({ date: '2026-12-01', joint: 'knee', pain: 4, note: 123 as unknown as string }).ok,
      ).toBe(false);
      expect(validateSymptomEntry(null as unknown as Partial<JointSymptomEntry>).ok).toBe(false);
    });
  });

  describe('хранилище', () => {
    it('битое хранилище → пустой лог; валидные записи сохраняются и сортируются', () => {
      localStorage.setItem(JOINT_SYMPTOM_LOG_KEY, '{не json');
      expect(loadJointSymptomLog()).toEqual([]);
      localStorage.setItem(JOINT_SYMPTOM_LOG_KEY, JSON.stringify({ knee: [] }));
      expect(loadJointSymptomLog()).toEqual([]);
      localStorage.setItem(
        JOINT_SYMPTOM_LOG_KEY,
        JSON.stringify([
          { date: '2026-12-02', joint: 'knee', pain: 4 },
          { date: 'bad', joint: 'knee', pain: 4 },
          { date: '2026-12-01', joint: 'knee', pain: 20 },
          { date: '2026-12-01', joint: 'shoulder', pain: 2 },
          null,
        ]),
      );
      const loaded = loadJointSymptomLog();
      expect(loaded.map((e) => `${e.date}|${e.joint}|${e.pain}`)).toEqual([
        '2026-12-01|shoulder|2',
        '2026-12-02|knee|4',
      ]);
    });

    it('save: upsert по date+joint, сортировка по дате, персист в ключ', () => {
      saveJointSymptomEntry({ date: '2026-12-02', joint: 'knee', pain: 3 });
      saveJointSymptomEntry({ date: '2026-12-01', joint: 'knee', pain: 5 });
      saveJointSymptomEntry({ date: '2026-12-01', joint: 'shoulder', pain: 1 });
      const afterReplace = saveJointSymptomEntry({
        date: '2026-12-02',
        joint: 'knee',
        pain: 7,
        note: 'после тренировки',
      });
      expect(afterReplace).toHaveLength(3);
      expect(afterReplace.map((e) => `${e.date}|${e.joint}|${e.pain}`)).toEqual([
        '2026-12-01|knee|5',
        '2026-12-01|shoulder|1',
        '2026-12-02|knee|7',
      ]);
      expect(afterReplace[2].note).toBe('после тренировки');
      expect(typeof afterReplace[2].createdAt).toBe('string');
      const stored = JSON.parse(localStorage.getItem(JOINT_SYMPTOM_LOG_KEY) || '[]') as JointSymptomEntry[];
      expect(stored).toHaveLength(3);
      expect(stored[2].pain).toBe(7);

      // невалидная запись не меняет лог
      const unchanged = saveJointSymptomEntry({ date: '2026-12-03', joint: 'knee', pain: 11 });
      expect(unchanged).toHaveLength(3);
      expect(loadJointSymptomLog()).toHaveLength(3);
    });
  });

  describe('миграция legacy he_joint_pain_log_v1', () => {
    it('конвертирует date/pain, пишет новый ключ, legacy-ключ остаётся нетронутым', () => {
      const legacy = {
        knee: [
          { date: '2026-11-01', pain: 3 },
          { date: '2026-11-03', pain: 5 },
        ],
        shoulder: [{ date: '2026-11-02', pain: 2 }],
        broken: [
          { date: '2026-13-40', pain: 3 },
          { date: '2026-11-04', pain: -2 },
        ],
      };
      localStorage.setItem(JOINT_PAIN_LEGACY_KEY, JSON.stringify(legacy));

      const first = migrateLegacyJointPainLog();
      expect(first.migrated).toBe(3);
      expect(first.entries.map((e) => `${e.date}|${e.joint}|${e.pain}`)).toEqual([
        '2026-11-01|knee|3',
        '2026-11-02|shoulder|2',
        '2026-11-03|knee|5',
      ]);
      expect(loadJointSymptomLog()).toHaveLength(3);
      // read-only миграция: старый ключ не изменился
      expect(JSON.parse(localStorage.getItem(JOINT_PAIN_LEGACY_KEY) || 'null')).toEqual(legacy);

      const second = migrateLegacyJointPainLog();
      expect(second.migrated).toBe(0);
      expect(second.entries).toHaveLength(3);
    });

    it('не перезаписывает непустой новый лог и терпит битый legacy', () => {
      localStorage.setItem(JOINT_PAIN_LEGACY_KEY, JSON.stringify({ knee: [{ date: '2026-11-01', pain: 3 }] }));
      saveJointSymptomEntry({ date: '2026-12-05', joint: 'knee', pain: 2 });
      const res = migrateLegacyJointPainLog();
      expect(res.migrated).toBe(0);
      expect(res.entries.map((e) => e.date)).toEqual(['2026-12-05']);
      expect(loadJointSymptomLog().map((e) => e.date)).toEqual(['2026-12-05']);

      localStorage.clear();
      localStorage.setItem(JOINT_PAIN_LEGACY_KEY, '{oops');
      expect(migrateLegacyJointPainLog()).toEqual({ migrated: 0, entries: [] });

      localStorage.clear();
      localStorage.setItem(JOINT_PAIN_LEGACY_KEY, JSON.stringify([1, 2, 3]));
      expect(migrateLegacyJointPainLog()).toEqual({ migrated: 0, entries: [] });
    });
  });

  describe('тренд', () => {
    it('нет записей / все невалидны → no_data и null', () => {
      expect(jointSymptomTrend('knee', 14, '2026-12-30')).toEqual({
        entries: [],
        latestPain: null,
        delta7: null,
        avg7: null,
        trend: 'no_data',
      });
      localStorage.setItem(JOINT_SYMPTOM_LOG_KEY, JSON.stringify([{ date: 'bad', joint: 'knee', pain: 5 }]));
      expect(jointSymptomTrend('knee', 14, '2026-12-30').trend).toBe('no_data');
    });

    it('improving: delta7 к записи ~7 дней назад, avg7 за последние 7 дней', () => {
      seed([
        ['2026-12-20', 'knee', 6],
        ['2026-12-23', 'knee', 5],
        ['2026-12-27', 'knee', 4],
        ['2026-12-30', 'knee', 3],
        ['2026-12-30', 'shoulder', 9],
      ]);
      const res = jointSymptomTrend('knee', 14, '2026-12-30');
      expect(res.entries.map((e) => e.date)).toEqual(['2026-12-20', '2026-12-23', '2026-12-27', '2026-12-30']);
      expect(res.latestPain).toBe(3);
      expect(res.delta7).toBe(-2); // 3 − 5 (12-23 ровно за 7 дней до 12-30)
      expect(res.avg7).toBe(3.5); // окно 12-24…12-30: 12-27 (4) и 12-30 (3)
      expect(res.trend).toBe('improving');
    });

    it('worsening / stable и порог ±1', () => {
      seed([
        ['2026-12-23', 'knee', 2],
        ['2026-12-30', 'knee', 4],
      ]);
      const worse = jointSymptomTrend('knee', 14, '2026-12-30');
      expect(worse.delta7).toBe(2);
      expect(worse.avg7).toBe(4); // в окне 7 дней только 12-30
      expect(worse.trend).toBe('worsening');

      seed([
        ['2026-12-23', 'knee', 5],
        ['2026-12-30', 'knee', 5],
      ]);
      const same = jointSymptomTrend('knee', 14, '2026-12-30');
      expect(same.delta7).toBe(0);
      expect(same.trend).toBe('stable');

      seed([
        ['2026-12-23', 'knee', 5],
        ['2026-12-29', 'knee', 4],
      ]);
      const minusOne = jointSymptomTrend('knee', 14, '2026-12-29');
      expect(minusOne.delta7).toBe(-1);
      expect(minusOne.trend).toBe('improving');

      seed([
        ['2026-12-23', 'knee', 4],
        ['2026-12-29', 'knee', 5],
      ]);
      const plusOne = jointSymptomTrend('knee', 14, '2026-12-29');
      expect(plusOne.delta7).toBe(1);
      expect(plusOne.trend).toBe('worsening');
    });

    it('интервал <7 дней → база — самая ранняя запись; одиночная запись → stable', () => {
      seed([
        ['2026-12-28', 'knee', 6],
        ['2026-12-30', 'knee', 4],
      ]);
      const res = jointSymptomTrend('knee', 14, '2026-12-30');
      expect(res.delta7).toBe(-2);
      expect(res.trend).toBe('improving');
      expect(res.avg7).toBe(5);

      seed([['2026-12-30', 'knee', 4]]);
      const single = jointSymptomTrend('knee', 14, '2026-12-30');
      expect(single.latestPain).toBe(4);
      expect(single.delta7).toBeNull();
      expect(single.avg7).toBe(4);
      expect(single.trend).toBe('stable');
    });

    it('окно days, отсечение будущего и других суставов', () => {
      seed([
        ['2026-12-16', 'knee', 9], // вне 14-дневного окна (start 12-17)
        ['2026-12-17', 'knee', 2],
        ['2026-12-29', 'knee', 3],
        ['2027-01-02', 'knee', 8], // будущее
        ['2026-12-29', 'hip', 9],
      ]);
      const res = jointSymptomTrend('knee', 14, '2026-12-30');
      expect(res.entries.map((e) => `${e.date}:${e.pain}`)).toEqual(['2026-12-17:2', '2026-12-29:3']);
      expect(res.latestPain).toBe(3);
      expect(res.delta7).toBe(1); // 3 − 2 (12-17 ближайшая к 12-22)
      expect(res.trend).toBe('worsening');

      const narrow = jointSymptomTrend('knee', 7, '2026-12-30');
      expect(narrow.entries.map((e) => e.date)).toEqual(['2026-12-29']);
      expect(narrow.delta7).toBeNull();
      expect(narrow.trend).toBe('stable');
    });
  });

  describe('красные флаги', () => {
    it('боль ≥8 и отёк ≥7 — срочные', () => {
      expect(detectJointRedFlags({ pain: 7 })).toEqual([]);
      const pain = detectJointRedFlags({ pain: 8 });
      expect(pain).toHaveLength(1);
      expect(pain[0]).toMatchObject({ id: 'pain_high', urgent: true });
      expect(pain[0].text).toBe('Боль 8–10/10 — прекратите нагрузку и обратитесь к врачу');
      expect(detectJointRedFlags({ pain: 10, swelling: 7 })).toEqual([
        { id: 'pain_high', text: 'Боль 8–10/10 — прекратите нагрузку и обратитесь к врачу', urgent: true },
        {
          id: 'swelling_high',
          text: 'Выраженный отёк 7–10/10 — прекратите нагрузку и обратитесь к врачу',
          urgent: true,
        },
      ]);
      expect(detectJointRedFlags({ pain: 4, swelling: 6 })).toEqual([]);
    });

    it('заметки: онемение/слабость/температура/отёк — срочные, щелчок с болью — несрочный', () => {
      for (const note of ['онемение в пальцах', 'покалывание', 'слабость в ноге']) {
        const flags = detectJointRedFlags({ pain: 3, note });
        expect(flags.some((f) => f.id === 'note_neuro' && f.urgent)).toBe(true);
      }
      for (const note of ['температура 37.8', 'покраснение', 'отёк', 'отек']) {
        const flags = detectJointRedFlags({ pain: 3, note });
        expect(flags.some((f) => f.id === 'note_inflammation' && f.urgent)).toBe(true);
      }
      const click = detectJointRedFlags({ pain: 3, note: 'щелчок и боль при сгибании' });
      expect(click.some((f) => f.id === 'note_click_pain' && !f.urgent)).toBe(true);
      expect(detectJointRedFlags({ pain: 3, note: 'щелчок без дискомфорта' })).toEqual([]);
      expect(detectJointRedFlags({ pain: 3, note: 'хруст в колене' })).toEqual([]);
      expect(detectJointRedFlags({ pain: 3, note: 'всё хорошо' })).toEqual([]);
      for (const f of [...click, ...detectJointRedFlags({ pain: 9, swelling: 8, note: 'онемение и отёк' })]) {
        expect(f.id.length).toBeGreaterThan(0);
        expect(f.text.length).toBeGreaterThan(0);
        expect(typeof f.urgent).toBe('boolean');
      }
    });
  });

  describe('buildPainLogMapFromSymptoms', () => {
    it('сортирует по датам, дедуплицирует и делает roundtrip с legacy-миграцией', () => {
      const entries: JointSymptomEntry[] = [
        { date: '2026-12-02', joint: 'knee', pain: 4, note: 'x' },
        { date: '2026-12-01', joint: 'knee', pain: 6 },
        { date: '2026-12-01', joint: 'shoulder', pain: 1 },
        { date: '2026-12-02', joint: 'knee', pain: 3 }, // дубль date+joint — побеждает последняя
      ];
      const map = buildPainLogMapFromSymptoms(entries);
      expect(map).toEqual({
        knee: [
          { date: '2026-12-01', pain: 6 },
          { date: '2026-12-02', pain: 3 },
        ],
        shoulder: [{ date: '2026-12-01', pain: 1 }],
      });
      expect(buildPainLogMapFromSymptoms([])).toEqual({});
      expect(
        buildPainLogMapFromSymptoms([
          { date: 'bad', joint: 'knee', pain: 3 },
          { date: '2026-12-01', joint: 'knee', pain: 99 },
        ]),
      ).toEqual({});

      localStorage.setItem(JOINT_PAIN_LEGACY_KEY, JSON.stringify(map));
      const migrated = migrateLegacyJointPainLog();
      expect(migrated.migrated).toBe(3);
      expect(buildPainLogMapFromSymptoms(migrated.entries)).toEqual(map);
    });
  });
});
