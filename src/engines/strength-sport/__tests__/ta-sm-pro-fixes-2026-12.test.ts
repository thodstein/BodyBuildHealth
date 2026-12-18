/**
 * ta-sm-pro-fixes-2026-12.test.ts — регрессия декабрьского PRO-прохода по
 * планировщикам ТА и стронга (см. docs/TA-SM-PLANNER-PRO-2026-12.md).
 *
 * Каждый тест привязан к конкретному дефекту, найденному дампом реальных
 * планов, а не к «удобному» поведению: вес варианта классики, двойной делод,
 * честность rationale/предупреждений, 2-дневный гибрид, единицы Болгарского
 * сплита и паттерн рывка/толчка.
 */
import { describe, it, expect } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { buildSMEventPlan } from '../strength-sport-strongman-attempts.engine';
import { pmForWeek } from '../strength-sport-progression';
import { basePmFor, variantPmFactor } from '../strength-sport-pool.engine';
import { injectTAWeakPoints } from '../strength-sport-ta-injection.engine';
import { WL_ATTEMPT_SUCCESS_BANDS, wlAttemptSuccessNote } from '../strength-sport-attempts.engine';
import { getExerciseMeta, VARIANT_PM_FACTOR } from '../strength-sport-pool.engine';
import { recommendStrengthSportPattern, STRENGTH_SPORT_PATTERNS } from '../strength-sport-split-patterns';
import { buildTaperRationale } from '../strength-sport-taper.engine';
import { validatePassport } from '../strength-sport-passport.engine';
import { estimateCorrectiveKg } from '../strength-sport-ta-corrective.engine';
import { estimateCorrBasePm } from '../strength-sport-ta-simulator.engine';
import type { StrengthSportInput, StrengthSportPlan } from '../strength-sport.types';

const WM = {
  snatch: 100,
  cleanJerk: 125,
  backSquat: 200,
  frontSquat: 160,
  deadlift: 200,
  overheadPress: 60,
  logPress: 90,
  yokeWalk: 300,
  farmersWalk: 120,
  atlasStone: 120,
};

function build(over: Partial<StrengthSportInput> = {}): StrengthSportPlan {
  return finalizeStrengthSportPlan(
    buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 3,
      workMax: WM,
      startDate: '2026-12-14',
      bodyweight: 81,
      sex: 'male',
      age: 27,
      ...over,
    } as StrengthSportInput),
  );
}

function exercises(plan: StrengthSportPlan) {
  return plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises));
}

describe('ТА/стронг PRO — декабрь 2026', () => {
  describe('классификация и вес вариантов классики', () => {
    it('рывок и толчок — hinge, а не squat (каталог заполнял pattern по группе)', () => {
      expect(getExerciseMeta('snatch')?.pattern).toBe('hinge');
      expect(getExerciseMeta('clean_and_jerk')?.pattern).toBe('hinge');
      // масл-рывок — жимовое движение (доменная карта сильнее каталога)
      expect(getExerciseMeta('muscle_snatch')?.pattern).toBe('vertical_push');
    });

    it('рывковая тяга тяжелее рывка, масл-рывок легче — в одном мезоцикле', () => {
      const plan = build();
      const all = exercises(plan);
      const snatch = all.find((e) => e.id === 'snatch');
      const pull = all.find((e) => e.id === 'snatch_pull');
      const muscle = all.find((e) => e.id === 'muscle_snatch');
      expect(snatch && pull && muscle).toBeTruthy();
      expect(pull!.weight).toBeGreaterThan(snatch!.weight);
      expect(muscle!.weight).toBeLessThan(snatch!.weight);
      // тяга классики программируется в 90-110% ПМ рывка (Everett/Catalyst)
      const ratioToSnatchMax = pull!.weight / WM.snatch;
      expect(ratioToSnatchMax).toBeGreaterThanOrEqual(0.9);
      expect(ratioToSnatchMax).toBeLessThanOrEqual(1.11);
    });

    it('коэффициенты вариантов ограничены и не применяются к классике', () => {
      expect(VARIANT_PM_FACTOR.snatch).toBeUndefined();
      expect(VARIANT_PM_FACTOR.clean_and_jerk).toBeUndefined();
      for (const v of Object.values(VARIANT_PM_FACTOR)) {
        expect(v).toBeGreaterThan(0.5);
        expect(v).toBeLessThan(1.3);
      }
    });

    it('фронт-присед без своего ПМ считается от 85% приседа, а не 100%', () => {
      const plan = build({ workMax: { ...WM, frontSquat: undefined } });
      const fs = exercises(plan).find((e) => e.id === 'front_squat');
      expect(fs).toBeTruthy();
      // 75% сессии × (0.85 × 200) = 127.5
      expect(fs!.weight).toBeLessThanOrEqual(130);
      expect(fs!.weight).toBeGreaterThan(100);
    });

    it('Болгарский сплит — гантельный, а не 75% двустороннего приседа', () => {
      const plan = build({ mode: 'strongman', daysPerWeek: 4, goal: 'strength' });
      const bss = exercises(plan).filter((e) => e.id === 'bulgarian_split');
      expect(bss.length).toBeGreaterThan(0);
      for (const e of bss) {
        expect(e.weight).toBeGreaterThan(0);
        expect(e.weight).toBeLessThanOrEqual(0.5 * WM.backSquat);
      }
    });

    it('оверхед-присед без ПМ рывка считается от приседа, а не от «рывка 60»', () => {
      const plan = build({ mode: 'strongman', daysPerWeek: 4, goal: 'strength' });
      const ohs = exercises(plan).filter((e) => e.id === 'overhead_squat_v2');
      expect(ohs.length).toBeGreaterThan(0);
      // Рабочие недели: 0.7 × 200 × 0.9 (вариант) × 0.75-0.92 (сессия) ≈ 95-116 кг;
      // делод-недели дают меньший вес и в проверку не входят.
      const workingMax = Math.max(...ohs.filter((e) => e.weight > 0).map((e) => e.weight));
      expect(workingMax).toBeGreaterThan(60);
      expect(workingMax).toBeLessThan(140);
    });
  });

  describe('периодизация и честность rationale', () => {
    it('гибрид на 2 дня даёт 2 сессии, а не 3', () => {
      const rec = recommendStrengthSportPattern('hybrid', 2, 'intermediate');
      expect(rec.id).toBe('hyb_2');
      expect(rec.sessionsPerRotation).toBe(2);
      const plan = build({ mode: 'hybrid', daysPerWeek: 2, weeks: 6 });
      expect(plan.weeksData[0].sessions.length).toBe(2);
      expect(STRENGTH_SPORT_PATTERNS.filter((p) => p.mode === 'hybrid').every((p) => p.rotationDays === 7)).toBe(true);
    });

    it('8-недельный план новичка не заканчивается двумя делод-неделями подряд', () => {
      const plan = build({
        level: 'beginner',
        goal: 'technique',
        daysPerWeek: 2,
        weeks: 8,
        workMax: { snatch: 40, cleanJerk: 50, backSquat: 70 },
      });
      const weeks = plan.weeksData;
      const lastDeloads = weeks.slice(-2).filter((w) => w.deload).length;
      expect(lastDeloads).toBeLessThan(2);
      // и вообще никакие две подряд
      for (let i = 1; i < weeks.length; i++) {
        expect(weeks[i].deload && weeks[i - 1].deload).toBe(false);
      }
    });

    it('Авто-разгрузка в rationale перечисляет только фактические делод-недели', () => {
      const plan = build({ weeks: 12, goal: 'peaking' });
      const line = plan.rationale.find((r) => r.startsWith('Авто-разгрузка'));
      expect(line).toBeTruthy();
      const weekPart = (line!.match(/нед\s+([\d,\s]+)/) || [])[1] || '';
      const listed = (weekPart.match(/\d+/g) || []).map(Number);
      const actual = plan.weeksData.filter((w) => w.deload).map((w) => w.week);
      expect(listed).toEqual(actual);
      // ни одна перечисленная неделя не должна быть пиком
      for (const w of listed) {
        expect(plan.weeksData[w - 1].phase).not.toBe('peaking');
      }
    });

    it('тейпер в rationale только когда тейпер реально запланирован', () => {
      const strengthNoDate = build({ weeks: 8, goal: 'strength' });
      expect(strengthNoDate.rationale.join(' | ')).not.toMatch(/Тейпер ТА/);
      const peakingNoDate = build({ weeks: 8, goal: 'peaking' });
      expect(peakingNoDate.rationale.join(' | ')).toMatch(/Тейпер ТА/);
      // прямой вызов: без taperWeeks строки нет, с ним — есть
      expect(buildTaperRationale(8, undefined, 'weightlifting').length).toBe(0);
      expect(buildTaperRationale(8, undefined, 'weightlifting', 2).join(' ')).toMatch(/W-2/);
    });
  });

  describe('опенер vs cessation', () => {
    const buildWithMeetOffset = (offsetDays: number) => {
      // Первый проход — получить дату последней сессии (даты не зависят от старта).
      const base = build({
        mode: 'strongman',
        daysPerWeek: 2,
        weeks: 4,
        goal: 'peaking',
        openerSingles: true,
        startDate: '2027-01-04',
      } as Partial<StrengthSportInput>);
      const lastWeek = base.weeksData[base.weeksData.length - 1];
      const lastDate = lastWeek.sessions[lastWeek.sessions.length - 1].date!;
      const meet = new Date(lastDate + 'T00:00:00Z');
      meet.setUTCDate(meet.getUTCDate() + offsetDays);
      const competitionDate = meet.toISOString().slice(0, 10);
      return build({
        mode: 'strongman',
        daysPerWeek: 2,
        weeks: 4,
        goal: 'peaking',
        openerSingles: true,
        startDate: '2027-01-04',
        competitionDate,
      } as Partial<StrengthSportInput>);
    };

    it('старт через 1 день после последней сессии — опенер 90% не вставляется', () => {
      const plan = buildWithMeetOffset(1);
      const openers = plan.weeksData
        .flatMap((w) => w.sessions.flatMap((s) => s.exercises.flatMap((e) => e.workSets)))
        .filter((ws) => (ws as any).opener);
      expect(openers.length).toBe(0);
    });

    it('старт через 10 дней — ровно один опенер-сингл (не потеряли механику)', () => {
      const plan = buildWithMeetOffset(10);
      const openers = plan.weeksData
        .flatMap((w) => w.sessions.flatMap((s) => s.exercises.flatMap((e) => e.workSets)))
        .filter((ws) => (ws as any).opener);
      expect(openers.length).toBe(1);
      expect(openers[0].reps).toBe(1);
    });
  });

  describe('pct, бюджет и инъекция', () => {
    const inputFor = (over: Partial<StrengthSportInput> = {}): StrengthSportInput =>
      ({
        mode: 'weightlifting',
        goal: 'peaking',
        level: 'advanced',
        weeks: 8,
        daysPerWeek: 4,
        workMax: WM,
        startDate: '2026-12-14',
        competitionDate: '2027-02-05',
        bodyweight: 81,
        sex: 'male',
        ...over,
      }) as StrengthSportInput;

    it('pct в сете = фактический вес / ПМ недели (после тейпера и делода)', () => {
      const input = inputFor();
      const plan = finalizeStrengthSportPlan(buildStrengthSportPlan(input));
      let checked = 0;
      for (const wk of plan.weeksData) {
        for (const s of wk.sessions) {
          for (const ex of s.exercises) {
            const base = basePmFor(ex.id, WM) * variantPmFactor(ex.id);
            const pm = pmForWeek(base, wk.week, input, ex.id);
            if (!(pm > 0)) continue;
            for (const ws of ex.workSets) {
              if (!(ws.weight > 0)) continue;
              const expected = Math.round((ws.weight / pm) * 1000) / 10;
              expect(
                Math.abs((ws.pct ?? 0) - expected),
                `${ex.id} нед${wk.week} pct=${ws.pct} ожидалось ${expected}`,
              ).toBeLessThanOrEqual(0.2);
              checked++;
            }
          }
        }
      }
      expect(checked).toBeGreaterThan(50);
    });

    it('план несёт недельный бюджет, и инъекция уважает его, а не только уровень', () => {
      const plan = build(inputFor({ peds: ['testosterone'] } as Partial<StrengthSportInput>));
      expect(plan.weeklyBudget).toBeGreaterThan(0);
      const r = injectTAWeakPoints(plan, ['snatch_mid'], { budget: 1 } as any);
      expect(r.skippedBudget).toBeGreaterThan(0);
      expect(r.injected).toBe(0);
    });

    it('инъекция пересчитывает тоннаж и аудиты', () => {
      const plan = build(inputFor());
      const week0 = plan.weeksData[0];
      const beforeTon = week0.totalTonnage || 0;
      // Коррекция snatch_mid по умолчанию — pause_snatch, который уже есть в
      // technique_day (dedup); snatch_pull_under реально добавляет объём.
      const r = injectTAWeakPoints(plan, ['snatch_pull_under'], {});
      expect(r.injected).toBeGreaterThan(0);
      const after = r.plan.weeksData[0];
      expect(after.totalTonnage).toBeGreaterThan(beforeTon);
      const sum = after.sessions.reduce(
        (a, s) => a + s.exercises.reduce((x, e) => x + e.workSets.reduce((y, ws) => y + ws.weight * ws.reps, 0), 0),
        0,
      );
      expect(after.totalTonnage).toBe(sum);
      expect(r.plan.volumeAudit?.weeks.length).toBe(plan.weeksData.length);
      expect(r.plan.inolAudit?.weeks.length).toBe(plan.weeksData.length);
    });

    it('медли-слайдеры до сборки доходят до плана', () => {
      const plan = build({
        mode: 'strongman',
        daysPerWeek: 4,
        weeks: 4,
        goal: 'strength',
        equipment: ['barbell', 'other'],
        medleyPreview: { distanceM: 25, timeCapS: 75 },
      } as Partial<StrengthSportInput>);
      const eventDay = plan.weeksData[0].sessions.find((s) => s.sessionTag === 'event_day');
      expect(eventDay).toBeTruthy();
      const carries = eventDay!.exercises.filter((e) => e.group !== 'legs' && e.pattern === 'carry');
      expect(carries.length).toBeGreaterThanOrEqual(2);
      for (const c of carries.slice(0, 2)) {
        expect(c.workSets[0].distanceM).toBe(25);
        expect(c.workSets[0].timeCapS).toBe(75);
        expect(c.reps).toContain('25м');
      }
    });

    it('Волна 13: medleyEvents — per-event дистанция/cap (приоритетнее medleyPreview)', () => {
      const medleyEvents = [
        { id: 'yoke_walk', distanceM: 20, timeCapS: 60 },
        { id: 'farmers_walk_heavy', distanceM: 50, timeCapS: 90 },
        { id: 'atlas_stone_load', timeCapS: 120 },
      ];
      const input = {
        mode: 'strongman',
        daysPerWeek: 4,
        weeks: 4,
        goal: 'peaking',
        equipment: ['barbell', 'other'],
        medleyPreview: { distanceM: 25, timeCapS: 75 },
        medleyEvents,
        contest: {
          events: [
            { id: 'yoke_walk', format: 'max' },
            { id: 'farmers_walk_heavy', format: 'max' },
            { id: 'atlas_stone_load', format: 'max' },
          ],
        },
      } as Partial<StrengthSportInput>;
      const snapshot = JSON.stringify(medleyEvents);
      // Сырой builder (без финализатора, который режет метры carries по MRV).
      const plan = buildStrengthSportPlan(input as any);
      expect(JSON.stringify(medleyEvents)).toBe(snapshot); // вход не мутирован
      const eventDay = plan.weeksData[0].sessions.find((s) => s.sessionTag === 'event_day')!;
      expect(eventDay).toBeTruthy();
      const yoke = eventDay.exercises.find((e) => e.id === 'yoke_walk');
      const farmers = eventDay.exercises.find((e) => e.id === 'farmers_walk_heavy');
      const stone = eventDay.exercises.find((e) => e.id === 'atlas_stone_load');
      expect(yoke && farmers && stone).toBeTruthy();
      for (const ws of yoke!.workSets) {
        expect(ws.distanceM).toBe(20);
        expect(ws.timeCapS).toBe(60);
      }
      expect(yoke!.reps).toContain('20м');
      for (const ws of farmers!.workSets) {
        expect(ws.distanceM).toBe(50);
        expect(ws.timeCapS).toBe(90);
      }
      expect(farmers!.reps).toContain('50м');
      for (const ws of stone!.workSets) expect(ws.timeCapS).toBe(120);
    });

    it('Волна 13: contest + medleyEvents — builder и цикл дают одинаковые дистанции/капы, reps и комментарий', () => {
      const contest = {
        events: [
          { id: 'yoke_walk', format: 'medley_distance', distanceM: 30, timeCapS: 90 },
          { id: 'farmers_walk_heavy', format: 'medley_distance', distanceM: 40, timeCapS: 75 },
          { id: 'atlas_stone_load', format: 'loading_race', timeCapS: 60 },
          { id: 'medley_1', format: 'medley_distance', implements: ['yoke_walk', 'farmers_walk_heavy'], timeCapS: 120 },
        ],
      } as any;
      const medleyPreview = { distanceM: 25, timeCapS: 75 };
      const medleyEvents = [
        { id: 'yoke_walk', distanceM: 22, timeCapS: 70 },
        { id: 'farmers_walk_heavy', distanceM: 48, timeCapS: 85 },
        { id: 'atlas_stone_load', timeCapS: 120 },
      ];
      const baseInput = {
        mode: 'strongman',
        goal: 'strength',
        level: 'intermediate',
        weeks: 4,
        daysPerWeek: 4,
        workMax: WM,
        equipment: ['barbell', 'other'],
        conditioningDay: false,
        contest,
        medleyPreview,
        medleyEvents,
      } as any;
      const builderPlan = buildStrengthSportPlan(baseInput);
      const cyclePlan = buildSSCyclePlan('ss-sm-531-4', baseInput, { cycleMode: 'faithful' });
      const eventDayOf = (plan: StrengthSportPlan) => {
        const week = plan.weeksData.find((w) => w.week === 1)!;
        return week.sessions.find((s) => s.sessionTag === 'event_day') || week.sessions[0];
      };
      for (const [label, plan] of [
        ['builder', builderPlan],
        ['cycle', cyclePlan],
      ] as const) {
        const day = eventDayOf(plan);
        const yoke = day.exercises.find((e) => e.id === 'yoke_walk');
        const farmers = day.exercises.find((e) => e.id === 'farmers_walk_heavy');
        const stone = day.exercises.find((e) => e.id === 'atlas_stone_load');
        expect(yoke && farmers && stone, `${label} event_day`).toBeTruthy();
        for (const ws of yoke!.workSets) {
          expect((ws as any).distanceM, `${label} yoke dist`).toBe(22);
          expect((ws as any).timeCapS, `${label} yoke cap`).toBe(70);
        }
        for (const ws of farmers!.workSets) {
          expect((ws as any).distanceM, `${label} farmers dist`).toBe(48);
          expect((ws as any).timeCapS, `${label} farmers cap`).toBe(85);
        }
        expect(yoke!.reps, `${label} yoke reps`).toBe(`${yoke!.sets}×22м`);
        expect(farmers!.reps, `${label} farmers reps`).toBe(`${farmers!.sets}×48м`);
        for (const ws of stone!.workSets) expect((ws as any).timeCapS, `${label} stone cap`).toBe(120);
        const comment = yoke!.comment || '';
        expect(comment, label).toContain('Contest Medley:');
        expect(comment, label).toMatch(/70м \(90с переход, cap 85с\)/);
      }
    });

    it('Волна 13: без medleyEvents медли-слайдеры и комментарий прежние (builder + цикл)', () => {
      const baseInput = {
        mode: 'strongman',
        goal: 'strength',
        level: 'intermediate',
        weeks: 4,
        daysPerWeek: 4,
        workMax: WM,
        equipment: ['barbell', 'other'],
        conditioningDay: false,
        medleyPreview: { distanceM: 25, timeCapS: 75 },
      } as any;
      for (const [label, plan] of [
        ['builder', buildStrengthSportPlan(baseInput)],
        ['cycle', buildSSCyclePlan('ss-sm-531-4', baseInput, { cycleMode: 'faithful' })],
      ] as const) {
        const week = plan.weeksData.find((w) => w.week === 1)!;
        const day = week.sessions.find((s) => s.sessionTag === 'event_day')!;
        const carries = day.exercises.filter((e) => {
          const meta: any = e;
          return meta.pattern === 'carry' || e.id === 'yoke_walk' || e.id === 'farmers_walk_heavy';
        });
        expect(carries.length, label).toBeGreaterThanOrEqual(2);
        for (const c of carries.slice(0, 2)) {
          expect((c.workSets[0] as any).distanceM, `${label} ${c.id} dist`).toBe(25);
          expect((c.workSets[0] as any).timeCapS, `${label} ${c.id} cap`).toBe(75);
          expect(c.reps, `${label} ${c.id} reps`).toBe(`${c.sets}×25м`);
        }
        expect(carries[0].comment || '', label).toMatch(/Medley:.*50м \(90с переход, cap 75с\)/);
      }
    });

    it('тейпер-строка не обещает тейпер к далёкому старту', () => {
      const far = build(inputFor({ competitionDate: '2027-06-01' }));
      expect(far.rationale.join(' | ')).toMatch(/вне окна дат-тейпера/);
      expect(far.rationale.join(' | ')).not.toMatch(/Тейпер ТА: 10-14/);
      const near = build(inputFor());
      expect(near.rationale.join(' | ')).toMatch(/Тейпер ТА: 10-14/);
    });

    it('OHS и рывковый баланс не считаются повторами рывка в MEV/MRV', () => {
      // Синтетическая неделя: рывок 5×2 = 10 повторов (< MEV beginner 15), рядом
      // OHS 5×3 и рывковый баланс 5×3. При старом счёте они добавляли 30
      // «повторов рывка» и недобор исчезал.
      const mk = (id: string, pattern: string, sets: number, reps: number) => ({
        id,
        name: id,
        group: 'legs',
        pattern,
        role: 'secondary',
        character: 'тяж',
        sets,
        reps: String(reps),
        rir: 3,
        weight: 30,
        workSets: Array.from({ length: sets }, () => ({ reps, rir: 3, weight: 30, pct: 75 })),
      });
      const synthetic: any = {
        id: 'synthetic-mev',
        mode: 'weightlifting',
        goal: 'strength',
        level: 'beginner',
        weeks: 1,
        patternId: 'test',
        workMax: { snatch: 40, backSquat: 70 },
        rationale: [],
        weeksData: [
          {
            week: 1,
            phase: 'accumulation',
            deload: false,
            sessions: [
              {
                day: 1,
                week: 1,
                sessionTag: 'snatch_day',
                character: 'тяж',
                exercises: [
                  mk('snatch', 'hinge', 5, 2),
                  mk('overhead_squat_v2', 'squat', 5, 3),
                  mk('snatch_balance', 'squat', 5, 3),
                ],
              },
            ],
            totalSets: 15,
            totalTonnage: 0,
          },
        ],
        inputSnapshot: {
          mode: 'weightlifting',
          goal: 'strength',
          level: 'beginner',
          weeks: 1,
          daysPerWeek: 3,
          workMax: { snatch: 40, backSquat: 70 },
        },
      };
      const out = finalizeStrengthSportPlan(synthetic);
      const warns = (out.validation?.warnings || []).join(' ');
      expect(warns).toMatch(/рывок 10 < MEV 15/);
    });
  });

  describe('новые проверки (декабрь-2)', () => {
    it('тейпер не ругается «< MEV»: объём ниже MEV в пике — норма', () => {
      const plan = build({
        weeks: 12,
        daysPerWeek: 5,
        goal: 'peaking',
        competitionDate: '2027-03-28',
        startDate: '2027-01-04',
        taperWeeks: 2,
        entryTotalKg: 250,
      } as Partial<StrengthSportInput>);
      const taperWeeks = plan.weeksData.filter((w) => w.taper || w.phase === 'peaking').map((w) => w.week);
      expect(taperWeeks.length).toBeGreaterThan(0);
      const mevLines = (plan.validation?.warnings || []).filter((w) => /MEV/.test(w));
      for (const line of mevLines) {
        const m = line.match(/Нед (\d+)/);
        if (m) expect(taperWeeks).not.toContain(Number(m[1]));
      }
    });

    it('ТА-план не получает «дисбаланс push/pull» (это ориентир гибрида)', () => {
      const plan = build({ weeks: 8, daysPerWeek: 4 });
      expect((plan.validation?.warnings || []).join(' ')).not.toMatch(/дисбаланс push/);
    });

    it('ориентир зачёта попыток: диапазоны и источник (Erdağı 2024)', () => {
      expect(WL_ATTEMPT_SUCCESS_BANDS.map((b) => b.attempt)).toEqual([1, 2, 3]);
      for (const b of WL_ATTEMPT_SUCCESS_BANDS) {
        expect(b.snatch[0]).toBeLessThanOrEqual(b.snatch[1]);
        expect(b.cleanJerk[0]).toBeLessThanOrEqual(b.cleanJerk[1]);
      }
      // 1-я > 3-я по нижней границе: зачёт падает к третьей попытке
      expect(WL_ATTEMPT_SUCCESS_BANDS[0].snatch[0]).toBeGreaterThan(WL_ATTEMPT_SUCCESS_BANDS[2].snatch[0]);
      const note = wlAttemptSuccessNote();
      expect(note).toMatch(/39543189/);
      expect(note).toMatch(/80-92%/);
      expect(note).toMatch(/не прогноз/);
    });
  });

  describe('предупреждения финализатора не врут', () => {
    it('делод 60% рабочей недели не объявляется перебором', () => {
      const plan = build({ mode: 'strongman', daysPerWeek: 4, weeks: 8, goal: 'strength' });
      const deloadWeeks = plan.weeksData.filter((w) => w.deload);
      expect(deloadWeeks.length).toBeGreaterThan(0);
      const falsePositive = (plan.validation?.warnings || []).filter((w) => /Делод нед/.test(w));
      expect(falsePositive).toEqual([]);
    });

    it('«mixed grip» упоминается только при выбранном разнохвате', () => {
      const noGrip = build({ mode: 'strongman', daysPerWeek: 4, weeks: 6 });
      expect((noGrip.validation?.warnings || []).join(' ')).not.toMatch(/mixed grip тяга/);
      expect((noGrip.validation?.warnings || []).join(' ')).toMatch(/если тянете разнохватом/);
      const mixed = build({
        mode: 'strongman',
        daysPerWeek: 4,
        weeks: 6,
        deadliftGrip: 'mixed',
      } as Partial<StrengthSportInput>);
      expect((mixed.validation?.warnings || []).join(' ')).toMatch(/mixed grip тяга/);
      const straps = build({
        mode: 'strongman',
        daysPerWeek: 4,
        weeks: 6,
        deadliftGrip: 'straps',
      } as Partial<StrengthSportInput>);
      expect((straps.validation?.warnings || []).join(' ')).not.toMatch(/mixed grip/);
    });

    it('в ТА-плане осевое предупреждение не упоминает йок и камни', () => {
      const plan = build({
        mode: 'weightlifting',
        daysPerWeek: 4,
        weeks: 12,
        goal: 'peaking',
        competitionDate: '2027-03-07',
        startDate: '2026-12-14',
        taperWeeks: 2,
      });
      const text = (plan.validation?.warnings || []).join(' ');
      const axial = (plan.validation?.warnings || []).filter((w) => /осевая нагрузка|осевая \d+ сетов/.test(w));
      expect(text).not.toMatch(/йок|камней/);
      if (axial.length) {
        expect(axial.join(' ')).not.toMatch(/йок|камней/);
        expect(axial.join(' ')).toMatch(/присед\/тяга/);
      }
    });
  });

  describe('стронг-ивенты', () => {
    it('вес машины из контеста не становится рабочим весом (тяга грузовика 5000 кг)', () => {
      const contest = {
        name: 'Truck pull',
        events: [
          { id: 'truck_pull', weight: 5000, distanceM: 20, format: 'medley_distance' },
          { id: 'yoke_walk', weight: 320, distanceM: 20, format: 'medley_distance' },
        ],
      } as any;
      const plan = build({
        mode: 'strongman',
        daysPerWeek: 4,
        weeks: 8,
        goal: 'peaking',
        contest,
        startDate: '2027-01-04',
        competitionDate: '2027-03-07',
        equipment: ['barbell', 'other'],
      } as Partial<StrengthSportInput>);
      const bw = 81;
      // Потолок снаряда — 4×BW (йок 3-4×BW у Winwood); 5000 кг машины не проходит.
      const heavy = exercises(plan).filter((e) => e.weight > bw * 4.1);
      expect(heavy, heavy.map((e) => `${e.id}:${e.weight}`).join(',')).toEqual([]);
      const truck = exercises(plan).find((e) => e.id === 'truck_pull');
      // Тяга идёт от ПМ становой (200), а не от «веса машины» 5000 кг.
      if (truck) expect(truck.weight).toBeLessThanOrEqual(WM.deadlift * 1.15);
    });

    it('2-дневный стронг содержит ивенты (раньше инъекция жила только в event_day)', () => {
      const contest = {
        name: 'Local',
        events: [
          { id: 'yoke_walk', weight: 300, distanceM: 20, format: 'max' },
          { id: 'atlas_stone_load', ladderWeights: [100, 120], format: 'ladder' },
        ],
      } as any;
      const plan = build({
        mode: 'strongman',
        daysPerWeek: 2,
        weeks: 6,
        contest,
        equipment: ['barbell', 'other'],
      } as Partial<StrengthSportInput>);
      const ids = new Set(exercises(plan).map((e) => e.id));
      // farmers_walk_heavy живёт в generic deadlift_day и раньше «доказывал» покрытие
      // без инъекции; камень в intermediate-плане появляется ТОЛЬКО через контест.
      expect(ids.has('atlas_stone_load')).toBe(true);
    });

    it('паспорт не ругается «не кратен шагу 0» на покрышку и знает шаг 2.5', () => {
      const r = validatePassport('tire_flip', { weight: 300 });
      expect(r.warnings.join(' ')).not.toMatch(/кратен шагу 0/);
      expect(r.ok).toBe(true);
      // Покрышка больше не с нулевым шагом: 303 кг не кратно 2.5 — это должен быть warning,
      // на старом stepKg:0 проверка молча пропускалась (тест ловит ветку stepKg > 0).
      const r2 = validatePassport('tire_flip', { weight: 303 });
      expect(r2.warnings.join(' ')).toMatch(/не кратен шагу 2\.5/);
    });

    it('контест-рампа не перебивает дат-тейпер в неделе старта', () => {
      const plan = build({
        mode: 'strongman',
        daysPerWeek: 4,
        weeks: 6,
        goal: 'peaking',
        startDate: '2027-01-04',
        competitionDate: '2027-02-14',
        contest: { name: 'DL', events: [{ id: 'deadlift_max', weight: 250, format: 'max' }] },
      } as Partial<StrengthSportInput>);
      const last = plan.weeksData[plan.weeksData.length - 1];
      const dl = last.sessions
        .flatMap((s) => s.exercises)
        .filter((e) => e.id === 'deadlift_max' || e.id === 'deadlift');
      expect(dl.length).toBeGreaterThan(0);
      for (const e of dl) {
        // 250 заявки × 0.85 = 212.5 — именно этот вес возвращался после cessation.
        expect(e.weight).toBeLessThan(0.8 * WM.deadlift);
      }
    });

    it('коррекции считают жим от жима, а не от приседа (единый basePmFor)', () => {
      // Старое: 'ohp' → 0.6 × backSquat = 108 кг строгого жима при приседе 180.
      const ohp = estimateCorrectiveKg('ohp', 70, { backSquat: 180, overheadPress: 60 } as any);
      expect(ohp).toBe(42.5);
      expect(estimateCorrBasePm('ohp', { backSquat: 180, overheadPress: 60 })).toBe(60);
      // RDL — становая, не присед.
      expect(estimateCorrBasePm('rdl', { backSquat: 180, deadlift: 200 })).toBe(200);
    });

    it('цикл стронга тоже не берёт вес машины из контеста', () => {
      const plan = finalizeStrengthSportPlan(
        buildSSCyclePlan('ss-sm-base-12', {
          mode: 'strongman',
          goal: 'peaking',
          level: 'advanced',
          weeks: 12,
          daysPerWeek: 4,
          workMax: WM,
          startDate: '2027-01-04',
          bodyweight: 95,
          contest: {
            name: 'Truck',
            events: [{ id: 'truck_pull', weight: 5000, distanceM: 20, format: 'medley_distance' }],
          },
        } as StrengthSportInput),
      );
      const heavy = exercises(plan).filter((e) => e.weight > 95 * 4.1);
      expect(heavy, heavy.map((e) => `${e.id}:${e.weight}`).join(',')).toEqual([]);
    });

    it('план попыток собирается для всех ивентов контеста', () => {
      const events = ['log_press', 'yoke_walk', 'farmers_walk_heavy', 'atlas_stone_load', 'tire_flip'];
      const plans = events.map((id) => buildSMEventPlan(id, 150, 'balanced'));
      expect(plans.every((p) => p !== null)).toBe(true);
      for (const p of plans) {
        expect(p!.attempts.opener).toBeGreaterThan(0);
        expect(p!.attempts.opener).toBeLessThan(p!.attempts.third + 1);
      }
      // камни — лестница, не «3 попытки максимума»
      expect(plans[3]!.ladder?.weights.length).toBe(5);
    });

    it('формат ивента решает, есть ли килограммовые попытки', () => {
      // max: три попытки применимы
      const log = buildSMEventPlan('log_press', 120, 'balanced');
      expect(log!.format).toBe('max');
      expect(log!.attemptsApplicable).toBe(true);
      expect((log as any).second).toBeUndefined();
      // повторы: рабочий вес 85% и никаких «попыток»
      const viking = buildSMEventPlan('viking_press', 160, 'balanced');
      expect(viking!.format).toBe('reps');
      expect(viking!.attemptsApplicable).toBe(false);
      expect(viking!.formatLines?.join(' ')).toMatch(/85%/);
      // медли: попыток нет по правилам
      const yoke = buildSMEventPlan('yoke_walk', 320, 'balanced');
      expect(yoke!.format).toBe('medley');
      expect(yoke!.attemptsApplicable).toBe(false);
      expect(yoke!.formatLines?.join(' ')).toMatch(/попыток нет/i);
      // явный формат сильнее класса события
      const forced = buildSMEventPlan('log_press', 120, 'balanced', 'max');
      expect(forced!.attemptsApplicable).toBe(true);
    });

    it('mock-разминка из цикла показывает реальные % от opener, а не 0%', () => {
      const plan = finalizeStrengthSportPlan(
        buildSSCyclePlan('ss-ta-complete-12', {
          mode: 'weightlifting',
          goal: 'peaking',
          level: 'advanced',
          weeks: 12,
          daysPerWeek: 4,
          workMax: { snatch: 110, cleanJerk: 140, backSquat: 190, frontSquat: 160, deadlift: 200 },
          startDate: '2026-12-14',
          competitionDate: '2027-03-07',
          bodyweight: 89,
          sex: 'male',
          age: 25,
          taperWeeks: 2,
        } as StrengthSportInput),
      );
      const warm = plan.mockMeet?.snatchWarmup || [];
      expect(warm.length).toBeGreaterThan(0);
      for (const w of warm) {
        expect(w.pct).toBeGreaterThan(0);
        expect(w.pct).toBeLessThan(1.2);
      }
    });

    it('циклы стронга не ломаются финализатором', () => {
      const plan = finalizeStrengthSportPlan(
        buildSSCyclePlan('ss-sm-base-12', {
          mode: 'strongman',
          goal: 'strength',
          level: 'intermediate',
          weeks: 12,
          daysPerWeek: 4,
          workMax: WM,
          startDate: '2026-12-14',
          bodyweight: 95,
        } as StrengthSportInput),
      );
      for (const w of plan.weeksData) {
        for (const s of w.sessions) {
          expect(s.exercises.length).toBeGreaterThan(0);
          for (const e of s.exercises) {
            expect(Number.isFinite(e.weight)).toBe(true);
            expect(e.workSets.length).toBe(e.sets);
          }
        }
      }
    });
  });
});
