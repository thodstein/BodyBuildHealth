import { describe, expect, it } from 'vitest';
import { shiftIsoDate } from '../../../core/local-date';
import {
  JOINT_IDS,
  JOINT_LABELS_RU,
  buildJointLoadInsights,
  isAxialLoadExercise,
  jointsForExercise,
  type JointLoadInsightsInput,
  type JointLoadInsightsResult,
  type JointLoadWorkout,
  type JointSymptomEntryLike,
} from '../joint-load-insights.engine';

const TODAY = '2026-12-30';

function makeInput(partial: Partial<JointLoadInsightsInput> = {}): JointLoadInsightsInput {
  return { today: TODAY, symptoms: [], workouts: [], sleep: [], ...partial };
}

function heatRow(result: JointLoadInsightsResult, joint: string) {
  const row = result.heatmap.find((r) => r.joint === joint);
  if (!row) throw new Error(`Нет строки теплокарты для ${joint}`);
  return row;
}

function pain(date: string, joint: string, value: number): JointSymptomEntryLike {
  return { date, joint, pain: value };
}

function workout(date: string, exercises: JointLoadWorkout['exercises']): JointLoadWorkout {
  return { date, exercises };
}

function assertFiniteDeep(value: unknown, path = 'root'): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `${path} должен быть конечным числом`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertFiniteDeep(item, `${path}[${index}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) assertFiniteDeep(nested, `${path}.${key}`);
  }
}

const SLEEP_6 = [8, 7, 6, 5, 4, 3];

function lastDays(count: number): string[] {
  return Array.from({ length: count }, (_, i) => shiftIsoDate(TODAY, -(count - 1 - i)));
}

describe('joint-load-insights.engine', () => {
  describe('эвристика упражнение → суставы (ориентир)', () => {
    it('присед → hip/knee/spine, жим лёжа → shoulder/elbow, сгибания → elbow/wrist, икры → ankle, неизвестное → []', () => {
      expect(jointsForExercise({ exerciseName: 'Присед со штангой' })).toEqual(['hip', 'knee', 'spine']);
      expect(jointsForExercise({ exerciseName: 'Жим штанги лёжа' })).toEqual(['shoulder', 'elbow']);
      expect(jointsForExercise({ exerciseName: 'Сгибания на бицепс' })).toEqual(['elbow', 'wrist']);
      expect(jointsForExercise({ exerciseName: 'Подъём на носки (икры)' })).toEqual(['ankle']);
      expect(jointsForExercise({ exerciseName: 'Неизвестное упражнение XYZ' })).toEqual([]);
      expect(jointsForExercise({})).toEqual([]);
      expect(jointsForExercise(null)).toEqual([]);
    });

    it('осевые приседания/становая дают spine, жим ног/выпад/разгибания ног — нет', () => {
      expect(jointsForExercise({ exerciseName: 'Присед со штангой' })).toContain('spine');
      expect(jointsForExercise({ exerciseName: 'Жим ног в тренажёре' })).toEqual(['hip', 'knee']);
      expect(jointsForExercise({ exerciseName: 'Разгибания ног сидя' })).toEqual(['hip', 'knee']);
      expect(jointsForExercise({ exerciseName: 'Выпад с гантелями' })).toEqual(['hip', 'knee']);
      expect(jointsForExercise({ exerciseName: 'Гакк-присед' })).toEqual(['hip', 'knee', 'spine']);

      expect(isAxialLoadExercise({ exerciseName: 'Присед со штангой' })).toBe(true);
      expect(isAxialLoadExercise({ exerciseName: 'Становая тяга' })).toBe(true);
      expect(isAxialLoadExercise({ exerciseName: 'Жим ног' })).toBe(false);
      expect(isAxialLoadExercise({ exerciseName: 'Выпад' })).toBe(false);
      expect(isAxialLoadExercise({ exerciseName: 'Планка' })).toBe(false);
    });

    it('тяги/подтягивания/шраги/руки/кор/шея/кардио и английские названия', () => {
      expect(jointsForExercise({ exerciseName: 'Подтягивания' })).toEqual(['elbow', 'shoulder']);
      expect(jointsForExercise({ exerciseName: 'Тяга штанги в наклоне' })).toEqual(['spine', 'elbow', 'shoulder']);
      expect(jointsForExercise({ exerciseName: 'Шраги с гантелями' })).toEqual(['elbow', 'shoulder', 'neck']);
      expect(jointsForExercise({ exerciseName: 'Становая тяга' })).toEqual(
        expect.arrayContaining(['hip', 'spine', 'elbow', 'shoulder']),
      );
      expect(jointsForExercise({ exerciseName: 'Французский жим' })).toEqual(['elbow', 'wrist']);
      expect(jointsForExercise({ exerciseName: 'Планка' })).toEqual(['spine']);
      expect(jointsForExercise({ exerciseName: 'Шея: сгибания' })).toEqual(['neck']);
      expect(jointsForExercise({ exerciseName: 'Бег на дорожке' })).toEqual(['knee', 'ankle', 'hip']);
      expect(jointsForExercise({ exerciseName: 'Ягодичный мост' })).toEqual(['hip', 'spine']);
      expect(jointsForExercise({ exerciseName: 'Гакк-присед на бицепс бедра' })).toEqual(['hip', 'spine']);
      expect(jointsForExercise({ name: 'Barbell Bench Press' })).toEqual(['shoulder', 'elbow']);
      expect(jointsForExercise({ name: 'Biceps Curl' })).toEqual(['elbow', 'wrist']);
      expect(jointsForExercise({ name: 'Calf Raise' })).toEqual(['ankle']);
    });

    it('fallback по muscleGroup, если название не распознано', () => {
      expect(jointsForExercise({ exerciseName: 'Нечто', muscleGroup: 'chest' })).toEqual(['shoulder', 'elbow']);
      expect(jointsForExercise({ exerciseName: 'Нечто', muscleGroup: 'calves' })).toEqual(['ankle']);
      expect(jointsForExercise({ exerciseName: 'Нечто', muscleGroup: 'core' })).toEqual(['spine']);
      expect(jointsForExercise({ exerciseName: 'Нечто', muscleGroup: 'arms' })).toEqual(['elbow', 'wrist']);
    });
  });

  describe('теплокарта 8 суставов за 7 дней', () => {
    it('load7d/sets7d по эвристике, level 0–4 от максимума, painLatest/painAvg7d/daysSincePain', () => {
      const result = buildJointLoadInsights(
        makeInput({
          workouts: [
            workout('2026-12-30', [
              {
                exerciseName: 'Присед со штангой',
                sets: [
                  { weightKg: 100, reps: 5 },
                  { weightKg: 100, reps: 5 },
                  { weightKg: 100, reps: 5 },
                ],
              },
            ]),
            workout('2026-12-29', [{ exerciseName: 'Жим штанги лёжа', sets: [{ weightKg: 80, reps: 8 }] }]),
            // 8 дней назад — вне окна 7 дней.
            workout('2026-12-22', [
              {
                exerciseName: 'Присед со штангой',
                sets: [
                  { weightKg: 100, reps: 5 },
                  { weightKg: 100, reps: 5 },
                ],
              },
            ]),
          ],
          symptoms: [
            pain('2026-12-28', 'shoulder', 5),
            pain('2026-12-30', 'shoulder', 7),
            pain('2026-11-01', 'knee', 3),
          ],
        }),
      );

      expect(result.heatmap).toHaveLength(8);
      expect(result.heatmap.map((r) => r.joint)).toEqual([...JOINT_IDS]);
      for (const row of result.heatmap) expect(row.label).toBe(JOINT_LABELS_RU[row.joint]);

      const hip = heatRow(result, 'hip');
      expect(hip.load7d).toBe(1500);
      expect(hip.sets7d).toBe(3);
      expect(hip.level).toBe(4);
      expect(hip.painLatest).toBeNull();
      expect(hip.painAvg7d).toBeNull();
      expect(hip.daysSincePain).toBeNull();

      const spine = heatRow(result, 'spine');
      expect(spine.load7d).toBe(1500);
      expect(spine.sets7d).toBe(3);
      expect(spine.level).toBe(4);

      const shoulder = heatRow(result, 'shoulder');
      expect(shoulder.load7d).toBe(640);
      expect(shoulder.sets7d).toBe(1);
      expect(shoulder.level).toBe(2);
      expect(shoulder.painLatest).toEqual({ date: '2026-12-30', pain: 7 });
      expect(shoulder.painAvg7d).toBe(6);
      expect(shoulder.daysSincePain).toBe(0);

      const elbow = heatRow(result, 'elbow');
      expect(elbow.load7d).toBe(640);
      expect(elbow.level).toBe(2);
      expect(heatRow(result, 'wrist').load7d).toBe(0);
      expect(heatRow(result, 'wrist').level).toBe(0);

      const knee = heatRow(result, 'knee');
      expect(knee.painLatest).toEqual({ date: '2026-11-01', pain: 3 });
      expect(knee.painAvg7d).toBeNull();
      expect(knee.daysSincePain).toBe(59);
    });

    it('формула нагрузки: вес×повторы, для веса тела (0/без веса) — повторы; битые сеты игнорируются', () => {
      const result = buildJointLoadInsights(
        makeInput({
          workouts: [
            workout('2026-12-30', [
              {
                exerciseName: 'Присед со штангой',
                sets: [
                  { weightKg: 100, reps: 5 },
                  { weightKg: 0, reps: 12 },
                  { weightKg: 50, reps: NaN },
                ],
              },
              { exerciseName: 'Планка', sets: [{ reps: 30 }] },
              { exerciseName: 'Жим штанги лёжа', sets: [{ weightKg: -10, reps: 5 }, {}] },
            ]),
          ],
        }),
      );
      // 100*5 + 12 (вес тела) = 512; сет с NaN reps не считается (раньше давал 50*1 = 50).
      expect(heatRow(result, 'hip').load7d).toBe(512);
      expect(heatRow(result, 'hip').sets7d).toBe(2);
      expect(heatRow(result, 'spine').load7d).toBe(512 + 30);
      expect(heatRow(result, 'spine').sets7d).toBe(3);
      expect(heatRow(result, 'shoulder').load7d).toBe(0);
      expect(heatRow(result, 'shoulder').sets7d).toBe(0);
    });

    it('сеты с reps <= 0 или без reps/NaN не считаются: нагрузка 0, подходы не растут', () => {
      const result = buildJointLoadInsights(
        makeInput({
          workouts: [
            workout('2026-12-30', [
              {
                exerciseName: 'Присед со штангой',
                sets: [
                  { weightKg: 0, reps: 0 },
                  { weightKg: 80, reps: 0 },
                  { weightKg: 80, reps: -5 },
                  { weightKg: 80 },
                  { weightKg: 80, reps: Number.NaN },
                  { weightKg: 80, reps: '5' as unknown as number },
                  { weightKg: 80, reps: 5 },
                ],
              },
              { exerciseName: 'Жим штанги лёжа', sets: [{ weightKg: 60, reps: 0 }, { weightKg: 60 }] },
            ]),
          ],
        }),
      );
      const hip = heatRow(result, 'hip');
      expect(hip.load7d).toBe(400);
      expect(hip.sets7d).toBe(1);
      const spine = heatRow(result, 'spine');
      expect(spine.load7d).toBe(400);
      expect(spine.sets7d).toBe(1);
      expect(heatRow(result, 'shoulder').load7d).toBe(0);
      expect(heatRow(result, 'shoulder').sets7d).toBe(0);
      expect(result.summary.sets7d).toBe(1);
      expect(result.summary.load7d).toBe(400);
      expect(result.summary.sessions7d).toBe(1);
    });

    it('тренировка только с нулевыми/битыми сетами не учитывается в sessions и недельных totals', () => {
      const result = buildJointLoadInsights(
        makeInput({
          workouts: [
            workout('2026-12-30', [
              {
                exerciseName: 'Присед',
                sets: [
                  { weightKg: 0, reps: 0 },
                  { weightKg: 80, reps: 0 },
                ],
              },
              { exerciseName: 'Жим лёжа', sets: [{ weightKg: 60 }] },
            ]),
            workout('2026-12-29', [{ exerciseName: 'Присед', sets: [{ weightKg: 100, reps: 5 }] }]),
          ],
        }),
      );
      expect(result.summary.workouts).toBe(1);
      expect(result.summary.sessions7d).toBe(1);
      expect(result.summary.sets7d).toBe(1);
      expect(result.summary.load7d).toBe(500);
      const currentWeek = result.weeklyJointLoad[result.weeklyJointLoad.length - 1];
      expect(currentWeek.weekStart).toBe('2026-12-28');
      expect(currentWeek.sessions).toBe(1);
      expect(currentWeek.sets).toBe(1);
      expect(currentWeek.totalLoad).toBe(500);
      expect(currentWeek.byJoint.hip).toBe(500);
      expect(currentWeek.byJoint.shoulder).toBe(0);

      const onlyEmpty = buildJointLoadInsights(
        makeInput({
          workouts: [
            workout('2026-12-30', [
              {
                exerciseName: 'Присед',
                sets: [{ weightKg: 0, reps: 0 }, { weightKg: 80, reps: 0 }, { reps: Number.NaN }],
              },
            ]),
          ],
        }),
      );
      expect(onlyEmpty.hasData).toBe(false);
      expect(onlyEmpty.summary.workouts).toBe(0);
      expect(onlyEmpty.summary.sessions7d).toBe(0);
      expect(onlyEmpty.summary.sets7d).toBe(0);
      expect(onlyEmpty.summary.load7d).toBe(0);
      for (const week of onlyEmpty.weeklyJointLoad) {
        expect(week.sessions).toBe(0);
        expect(week.sets).toBe(0);
        expect(week.totalLoad).toBe(0);
        for (const joint of JOINT_IDS) expect(week.byJoint[joint]).toBe(0);
      }
      for (const row of onlyEmpty.heatmap) {
        expect(row.load7d).toBe(0);
        expect(row.sets7d).toBe(0);
        expect(row.level).toBe(0);
      }
    });

    it('level: 0 — нет, 1 <25%, 2 <50%, 3 <75%, 4 ≥75%; нулевой максимум → все 0', () => {
      const result = buildJointLoadInsights(
        makeInput({
          workouts: [
            workout('2026-12-30', [
              // 1000 → knee/hip/spine (максимум)
              { exerciseName: 'Присед', sets: [{ weightKg: 200, reps: 5 }] },
              // 150 → 15% → level 1 (ankle)
              { exerciseName: 'Икры', sets: [{ weightKg: 50, reps: 3 }] },
              // 350 → 35% → level 2 (shoulder/elbow)
              { exerciseName: 'Жим лёжа', sets: [{ weightKg: 70, reps: 5 }] },
              // 650 → 65% → level 3 (wrist? через сгибания на бицепс даст elbow+wrist 650)
              { exerciseName: 'Сгибания на бицепс', sets: [{ weightKg: 130, reps: 5 }] },
            ]),
          ],
        }),
      );
      expect(heatRow(result, 'knee').level).toBe(4);
      expect(heatRow(result, 'ankle').level).toBe(1);
      expect(heatRow(result, 'shoulder').level).toBe(2);
      // elbow получает 350 + 650 = 1000 → тоже 4, проверяем wrist отдельно.
      expect(heatRow(result, 'wrist').level).toBe(3);
      expect(heatRow(result, 'neck').level).toBe(0);

      const empty = buildJointLoadInsights(makeInput());
      for (const row of empty.heatmap) expect(row.level).toBe(0);
    });
  });

  describe('недельная нагрузка за 4 недели (Пн–Вс)', () => {
    it('границы недель: воскресенье в понедельничную неделю, пустые недели нулевые', () => {
      const result = buildJointLoadInsights(
        makeInput({
          workouts: [
            // Вс 2026-12-06 → неделя 2026-11-30, вне окна 4 недель.
            workout('2026-12-06', [{ exerciseName: 'Присед', sets: [{ weightKg: 50, reps: 2 }] }]),
            // Пн 2026-12-07 → неделя 0 (12-07..12-13).
            workout('2026-12-07', [{ exerciseName: 'Присед', sets: [{ weightKg: 100, reps: 5 }] }]),
            // Вс 2026-12-13 → та же неделя 0.
            workout('2026-12-13', [{ exerciseName: 'Жим лёжа', sets: [{ weightKg: 50, reps: 10 }] }]),
            // Неделя 1 (12-14..12-20) пустая.
            // Неделя 2 (12-21..12-27).
            workout('2026-12-22', [
              {
                exerciseName: 'Присед',
                sets: [
                  { weightKg: 100, reps: 5 },
                  { weightKg: 100, reps: 5 },
                ],
              },
            ]),
            // Неделя 3 (12-28..01-03) — текущая, только до today.
            workout('2026-12-28', [{ exerciseName: 'Присед', sets: [{ weightKg: 100, reps: 5 }] }]),
            // Будущее (после today) игнорируется.
            workout('2027-01-02', [{ exerciseName: 'Присед', sets: [{ weightKg: 999, reps: 10 }] }]),
          ],
        }),
      );

      expect(result.weeklyJointLoad.map((w) => w.weekStart)).toEqual([
        '2026-12-07',
        '2026-12-14',
        '2026-12-21',
        '2026-12-28',
      ]);

      const [w0, w1, w2, w3] = result.weeklyJointLoad;
      expect(w0.totalLoad).toBe(1000);
      expect(w0.sessions).toBe(2);
      expect(w0.sets).toBe(2);
      expect(w0.byJoint.hip).toBe(500);
      expect(w0.byJoint.knee).toBe(500);
      expect(w0.byJoint.spine).toBe(500);
      expect(w0.byJoint.shoulder).toBe(500);
      expect(w0.byJoint.elbow).toBe(500);
      expect(w0.byJoint.wrist).toBe(0);
      expect(Object.keys(w0.byJoint).sort()).toEqual([...JOINT_IDS].sort());

      expect(w1.totalLoad).toBe(0);
      expect(w1.sessions).toBe(0);
      expect(w1.sets).toBe(0);
      for (const joint of JOINT_IDS) expect(w1.byJoint[joint]).toBe(0);

      expect(w2.totalLoad).toBe(1000);
      expect(w2.sets).toBe(2);
      expect(w2.sessions).toBe(1);
      expect(w2.byJoint.knee).toBe(1000);

      expect(w3.totalLoad).toBe(500);
      expect(w3.sets).toBe(1);
      expect(w3.sessions).toBe(1);

      expect(result.weeklyTotals).toEqual([
        { weekStart: '2026-12-07', load: 1000, sets: 2, sessions: 2 },
        { weekStart: '2026-12-14', load: 0, sets: 0, sessions: 0 },
        { weekStart: '2026-12-21', load: 1000, sets: 2, sessions: 1 },
        { weekStart: '2026-12-28', load: 500, sets: 1, sessions: 1 },
      ]);
    });
  });

  describe('корреляции по дням (28 дней)', () => {
    it('отрицательная сильная связь боль ↔ сон (синтетика, r = −1) и честные null для нулевой дисперсии', () => {
      const dates = lastDays(6);
      const symptoms = dates.map((date, i) => pain(date, 'shoulder', i + 1));
      const sleep = dates.map((date, i) => ({ date, hours: SLEEP_6[i] }));
      const result = buildJointLoadInsights(makeInput({ symptoms, sleep }));

      expect(result.correlations.map((c) => c.id)).toEqual(['pain_sleep', 'pain_load', 'pain_sessions']);
      expect(result.correlations.map((c) => c.label)).toEqual(['Боль ↔ сон', 'Боль ↔ нагрузка', 'Боль ↔ сессии']);

      const sleepCorr = result.correlations[0];
      expect(sleepCorr.n).toBe(6);
      expect(sleepCorr.r).toBeCloseTo(-1, 2);
      expect(sleepCorr.strength).toBe('strong');
      expect(sleepCorr.text).toContain('r = -1.00');
      expect(sleepCorr.text).toContain('n = 6');
      expect(sleepCorr.text).toContain('заметная');
      expect(sleepCorr.text).toContain('корреляция ≠ причина');

      // Нет тренировок → нагрузка и сессии константны (0) → нет разброса.
      const loadCorr = result.correlations[1];
      expect(loadCorr.n).toBe(6);
      expect(loadCorr.r).toBeNull();
      expect(loadCorr.strength).toBe('unknown');
      expect(loadCorr.text).toBe('нет разброса данных (n=6)');
      expect(result.correlations[2].r).toBeNull();
    });

    it('положительная связь боль ↔ нагрузка (синтетика, r = +1)', () => {
      const dates = lastDays(6);
      const symptoms = dates.map((date, i) => pain(date, 'shoulder', i + 1));
      const workouts = dates.map((date, i) =>
        workout(date, [{ exerciseName: 'Жим лёжа', sets: [{ weightKg: (i + 1) * 10, reps: 1 }] }]),
      );
      const result = buildJointLoadInsights(makeInput({ symptoms, workouts }));
      const loadCorr = result.correlations[1];
      expect(loadCorr.n).toBe(6);
      expect(loadCorr.r).toBeCloseTo(1, 2);
      expect(loadCorr.strength).toBe('strong');
      expect(loadCorr.text).toContain('r = 1.00');

      const sessionsCorr = result.correlations[2];
      expect(sessionsCorr.n).toBe(6);
      expect(sessionsCorr.r).toBeNull();
      expect(sessionsCorr.text).toBe('нет разброса данных (n=6)');
    });

    it('n < 5 → r=null и «мало данных»; нулевая дисперсия → «нет разброса данных»', () => {
      const dates = lastDays(4);
      const low = buildJointLoadInsights(
        makeInput({
          symptoms: dates.map((date) => pain(date, 'knee', 4)),
          sleep: dates.map((date) => ({ date, hours: 7 })),
        }),
      );
      for (const corr of low.correlations) {
        expect(corr.n).toBe(4);
        expect(corr.r).toBeNull();
        expect(corr.strength).toBe('unknown');
        expect(corr.text).toBe('мало данных (n=4, нужно ≥5)');
      }

      const zero = buildJointLoadInsights(
        makeInput({
          symptoms: lastDays(6).map((date) => pain(date, 'knee', 5)),
          sleep: lastDays(6).map((date, i) => ({ date, hours: 8 - i * 0.5 })),
        }),
      );
      expect(zero.correlations[0].n).toBe(6);
      expect(zero.correlations[0].r).toBeNull();
      expect(zero.correlations[0].text).toBe('нет разброса данных (n=6)');
    });

    it('окно 28 дней: старые записи не попадают в пары; влияние selectedJoint и fallback', () => {
      const dates = lastDays(6);
      const oldDate = shiftIsoDate(TODAY, -40);
      const symptoms: JointSymptomEntryLike[] = [
        pain(oldDate, 'knee', 10),
        ...dates.flatMap((date, i) => [pain(date, 'shoulder', 6 - i), pain(date, 'knee', i + 1)]),
      ];
      const sleep = dates.map((date, i) => ({ date, hours: SLEEP_6[i] }));

      // Без selectedJoint — средняя боль по суставам за дату постоянна (3.5) → нулевая дисперсия.
      const all = buildJointLoadInsights(makeInput({ symptoms, sleep }));
      expect(all.correlations[0].n).toBe(6);
      expect(all.correlations[0].r).toBeNull();
      expect(all.correlations[0].text).toBe('нет разброса данных (n=6)');

      // selectedJoint=knee: боль растёт 1..6, сон падает 8..3 → r = −1.
      const knee = buildJointLoadInsights(makeInput({ symptoms, sleep }), { selectedJoint: 'knee' });
      expect(knee.correlations[0].n).toBe(6);
      expect(knee.correlations[0].r).toBeCloseTo(-1, 2);
      expect(knee.correlations[0].strength).toBe('strong');

      // selectedJoint=neck без данных в окне → fallback на все суставы.
      const fallback = buildJointLoadInsights(makeInput({ symptoms, sleep }), { selectedJoint: 'neck' });
      expect(fallback.correlations[0].r).toBeNull();
      expect(fallback.correlations[0].text).toBe('нет разброса данных (n=6)');
    });
  });

  describe('предупреждения (не диагноз)', () => {
    it('боль ≥7 за 7 дней → danger с текстом «остановить…к врачу»; ≤6 → нет', () => {
      const high = buildJointLoadInsights(makeInput({ symptoms: [pain(TODAY, 'shoulder', 7)] }));
      expect(high.alerts).toHaveLength(1);
      expect(high.alerts[0].id).toBe('pain_high_shoulder');
      expect(high.alerts[0].tone).toBe('danger');
      expect(high.alerts[0].text).toBe('Боль Плечо ≥7/10: тренировку сустава остановить, при сохранении — к врачу');

      const watch = buildJointLoadInsights(makeInput({ symptoms: [pain(TODAY, 'shoulder', 6)] }));
      expect(watch.alerts).toEqual([]);
    });

    it('рост ≥ +2 за 7 дней при последней ≥4 → warn; малый рост/низкая боль/старая запись — без warn', () => {
      const growth = buildJointLoadInsights(
        makeInput({
          symptoms: [pain(shiftIsoDate(TODAY, -7), 'knee', 3), pain(TODAY, 'knee', 5)],
        }),
      );
      expect(growth.alerts).toHaveLength(1);
      expect(growth.alerts[0].id).toBe('pain_growth_knee');
      expect(growth.alerts[0].tone).toBe('warn');
      expect(growth.alerts[0].text).toBe('Боль Колено растёт (+2 за 7 дн.) — снизить нагрузку/проверить чек-ин');

      const slow = buildJointLoadInsights(
        makeInput({ symptoms: [pain(shiftIsoDate(TODAY, -7), 'knee', 3), pain(TODAY, 'knee', 4)] }),
      );
      expect(slow.alerts).toEqual([]);

      const low = buildJointLoadInsights(
        makeInput({ symptoms: [pain(shiftIsoDate(TODAY, -7), 'knee', 1), pain(TODAY, 'knee', 3)] }),
      );
      expect(low.alerts).toEqual([]);

      const old = buildJointLoadInsights(makeInput({ symptoms: [pain(shiftIsoDate(TODAY, -10), 'knee', 8)] }));
      expect(old.alerts).toEqual([]);
    });

    it('перегруз: нагрузка недели > 1.5× среднего за 3 недели + боль ≥4/10 → warn', () => {
      const prevLoad = { exerciseName: 'Присед', sets: [{ weightKg: 100, reps: 5 }] }; // 500
      const result = buildJointLoadInsights(
        makeInput({
          workouts: [
            workout('2026-12-09', [prevLoad]),
            workout('2026-12-16', [prevLoad]),
            workout('2026-12-23', [prevLoad]),
            // Текущая неделя: 2 подхода = 1000 > 1.5×500 (750) → +100%.
            workout('2026-12-28', [
              {
                exerciseName: 'Присед',
                sets: [
                  { weightKg: 100, reps: 5 },
                  { weightKg: 100, reps: 5 },
                ],
              },
            ]),
          ],
          symptoms: [pain(TODAY, 'knee', 5)],
        }),
      );
      const overload = result.alerts.find((a) => a.id === 'overload_knee');
      expect(overload).toBeDefined();
      expect(overload?.tone).toBe('warn');
      expect(overload?.text).toBe('Возможный перегруз Колено: нагрузка +100% к среднему при боли 5/10');

      // Без боли (или боль в другом суставе) перегруза нет.
      const noPain = buildJointLoadInsights(
        makeInput({
          workouts: [
            workout('2026-12-09', [prevLoad]),
            workout('2026-12-16', [prevLoad]),
            workout('2026-12-23', [prevLoad]),
            workout('2026-12-28', [
              {
                exerciseName: 'Присед',
                sets: [
                  { weightKg: 100, reps: 5 },
                  { weightKg: 100, reps: 5 },
                ],
              },
            ]),
          ],
          symptoms: [pain(TODAY, 'shoulder', 5)],
        }),
      );
      expect(noPain.alerts).toEqual([]);

      // Нагрузка ниже порога 1.5× (700 ≤ 750) — без перегруза.
      const below = buildJointLoadInsights(
        makeInput({
          workouts: [
            workout('2026-12-09', [prevLoad]),
            workout('2026-12-16', [prevLoad]),
            workout('2026-12-23', [prevLoad]),
            workout('2026-12-28', [{ exerciseName: 'Присед', sets: [{ weightKg: 100, reps: 7 }] }]),
          ],
          symptoms: [pain(TODAY, 'knee', 5)],
        }),
      );
      expect(below.alerts).toEqual([]);
    });

    it('суставов с болью нет → alerts пустые, даже при большой нагрузке', () => {
      const result = buildJointLoadInsights(
        makeInput({
          workouts: [workout(TODAY, [{ exerciseName: 'Присед', sets: [{ weightKg: 300, reps: 10 }] }])],
        }),
      );
      expect(result.alerts).toEqual([]);
      expect(result.hasData).toBe(true);
    });
  });

  describe('пустой и битый вход, детерминизм', () => {
    it('пустой вход не бросает: 8 суставов, 4 недели, null-корреляции, конечные числа', () => {
      const result = buildJointLoadInsights(makeInput());
      expect(result.hasData).toBe(false);
      expect(result.heatmap).toHaveLength(8);
      for (const row of result.heatmap) {
        expect(row.load7d).toBe(0);
        expect(row.sets7d).toBe(0);
        expect(row.painLatest).toBeNull();
        expect(row.painAvg7d).toBeNull();
        expect(row.level).toBe(0);
        expect(row.daysSincePain).toBeNull();
        expect(row.label).toBe(JOINT_LABELS_RU[row.joint]);
      }
      expect(result.weeklyJointLoad).toHaveLength(4);
      expect(result.weeklyTotals).toHaveLength(4);
      for (const week of result.weeklyJointLoad) {
        expect(week.totalLoad).toBe(0);
        expect(week.sets).toBe(0);
        expect(week.sessions).toBe(0);
        for (const joint of JOINT_IDS) expect(week.byJoint[joint]).toBe(0);
      }
      expect(result.weeklyTotals.map((w) => w.weekStart)).toEqual([
        '2026-12-07',
        '2026-12-14',
        '2026-12-21',
        '2026-12-28',
      ]);
      for (const corr of result.correlations) {
        expect(corr.r).toBeNull();
        expect(corr.n).toBe(0);
        expect(corr.strength).toBe('unknown');
        expect(corr.text).toBe('мало данных (n=0, нужно ≥5)');
      }
      expect(result.alerts).toEqual([]);
      expect(result.summary).toEqual({
        symptoms: 0,
        workouts: 0,
        sleepDays: 0,
        jointsWithPain: 0,
        jointsWithLoad: 0,
        sessions7d: 0,
        sets7d: 0,
        load7d: 0,
        alerts: 0,
      });
      assertFiniteDeep(result);
      expect(JSON.stringify(result)).not.toContain('NaN');
      expect(JSON.stringify(result)).not.toContain('undefined');

      // Отсутствующие массивы / null-подобный вход тоже не бросают.
      const loose = buildJointLoadInsights({ today: TODAY } as unknown as JointLoadInsightsInput);
      expect(loose.hasData).toBe(false);
      expect(loose.heatmap).toHaveLength(8);
    });

    it('битые записи (даты, NaN, неизвестный сустав, отрицательный вес, будущее) отбрасываются', () => {
      const broken = {
        today: TODAY,
        symptoms: [
          null,
          { date: 'bad', joint: 'knee', pain: 5 },
          { date: '2026-12-30', joint: 'unknown_joint', pain: 5 },
          { date: '2026-12-30', joint: 'knee', pain: Number.NaN },
          { date: '2026-12-30', joint: 'knee', pain: 11 },
          { date: '2027-01-05', joint: 'knee', pain: 8 },
          { date: '2026-12-30', joint: 'knee', pain: 3 },
        ],
        workouts: [
          null,
          { date: 'bad', exercises: [] },
          {
            date: '2026-12-30',
            exercises: [
              null,
              {
                exerciseName: 'Присед',
                sets: [
                  null,
                  { weightKg: Number.NaN, reps: 5 },
                  { weightKg: -10, reps: 5 },
                  { weightKg: '100', reps: 5 },
                  { weightKg: 100, reps: 5 },
                ],
              },
            ],
          },
          {
            date: '2027-01-01',
            exercises: [{ exerciseName: 'Присед', sets: [{ weightKg: 100, reps: 5 }] }],
          },
        ],
        sleep: [
          null,
          { date: 'bad', hours: 8 },
          { date: '2026-12-30', hours: Number.NaN },
          { date: '2026-12-30', hours: 7 },
          { date: '2026-12-30', hours: 40 },
        ],
      } as unknown as JointLoadInsightsInput;

      const result = buildJointLoadInsights(broken);
      expect(result.hasData).toBe(true);
      expect(result.summary.sleepDays).toBe(1);
      expect(result.summary.workouts).toBe(1);
      expect(result.summary.symptoms).toBe(1);
      expect(heatRow(result, 'knee').painLatest).toEqual({ date: '2026-12-30', pain: 3 });
      expect(heatRow(result, 'knee').load7d).toBeGreaterThan(0);
      expect(result.alerts).toEqual([]);
      assertFiniteDeep(result);
      expect(JSON.stringify(result)).not.toContain('NaN');
      expect(JSON.stringify(result)).not.toContain('undefined');
    });

    it('детерминированный порядок: повторный вызов и перемешанный вход дают одинаковые суммы', () => {
      const dates = lastDays(6);
      const symptoms = dates.flatMap((date, i) => [pain(date, 'knee', i + 1), pain(date, 'shoulder', 6 - i)]);
      const workouts = dates.map((date, i) =>
        workout(date, [{ exerciseName: 'Присед', sets: [{ weightKg: 50 + i * 10, reps: 5 }] }]),
      );
      const sleep = dates.map((date, i) => ({ date, hours: 8 - i * 0.5 }));
      const a = buildJointLoadInsights(makeInput({ symptoms, workouts, sleep }));
      const b = buildJointLoadInsights(
        makeInput({
          symptoms: [...symptoms].reverse(),
          workouts: [...workouts].reverse(),
          sleep: [...sleep].reverse(),
        }),
      );
      expect(b).toEqual(a);
    });
  });
});
