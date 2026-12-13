/**
 * sm-export-events-2026-12.test.ts — печать плана стронга: секция
 * «Стронг: попытки по ивентам» по карточке контеста.
 *
 * Ревизия 2026-12: печать показывала попытки только для йока/лога (или вовсе
 * не показывала), остальные ивенты контеста выпадали. Секция обязана
 * перечислить КАЖДЫЙ ивент с проекцией попыток от ПМ, а при пустых ПМ — не
 * выдумывать кг, а честно писать «нет данных ПМ».
 */
import { describe, it, expect } from 'vitest';
import { buildStrengthPrintHtml } from '../strength-sport-export';
import type { StrengthSportInput, StrengthSportPlan, StrengthSportWeek } from '../strength-sport.types';
import { CONTEST_PRESETS, type StrongmanContest } from '../strength-sport-contest.types';

const WEEK: StrengthSportWeek = { week: 1, phase: 'accumulation', sessions: [], totalSets: 0 };

/** Реальный 5-и вентовый пресет (USS <105): лог, йок, фермер, автодедлифт, камни. */
const FIVE_EVENT_CONTEST: StrongmanContest = CONTEST_PRESETS.uss_105;
const FIVE_EVENT_LABELS = ['Лог-пресс', 'Йок', 'Фермер', 'Автодедлифт', 'Атлас-камень'];

function makePlan(
  opts: {
    mode?: StrengthSportPlan['mode'];
    workMax?: StrengthSportPlan['workMax'];
    contest?: StrongmanContest | null;
    contestStrategy?: StrengthSportInput['contestStrategy'];
  } = {},
): StrengthSportPlan {
  const workMax = opts.workMax ?? {
    logPress: 110,
    yokeWalk: 300,
    farmersWalk: 140,
    atlasStone: 120,
    carDeadlift: 260,
  };
  const input: StrengthSportInput = {
    mode: opts.mode ?? 'strongman',
    goal: 'peaking',
    level: 'intermediate',
    weeks: 1,
    daysPerWeek: 3,
    workMax,
    competitionDate: '2026-12-20',
    contest: opts.contest === undefined ? FIVE_EVENT_CONTEST : opts.contest,
    contestStrategy: opts.contestStrategy,
  };
  return {
    id: 'sm-events-2026-12',
    mode: input.mode,
    goal: input.goal,
    level: input.level,
    weeks: 1,
    patternId: 'contest-2026-12',
    weeksData: [WEEK],
    workMax,
    rationale: ['test'],
    inputSnapshot: input,
  };
}

describe('печать стронга: попытки по всем ивентам контеста', () => {
  it('5-и вентовый контест → все 5 подписей ивентов в секции', () => {
    const html = buildStrengthPrintHtml(makePlan());
    expect(html.match(/Стронг: попытки по ивентам/g)?.length).toBe(1);
    for (const label of FIVE_EVENT_LABELS) {
      expect(html, `нет ивента ${label}`).toContain(label);
    }
    // регламент из карточки контеста, а не выдуманный
    expect(html).toContain('снаряд 300кг');
    expect(html).toContain('20м');
    expect(html).toContain('cap 60с');
    expect(html).toContain('ступени 100/110/120/130/140кг');
    expect(html).toContain('платформа 140см');
    // проекция от ПМ помечена как ПМ, а не как результат
    // лог в пресете USS <105 объявлен reps_60s: три «попытки к максимуму» — враньё,
    // печатаем рабочий вес на повторы
    expect(html).toContain('Повторы: рабочий');
    expect(html).not.toContain('97.5 → 105 → 110 кг');
    expect(html).toContain('ПМ 110кг');
    expect(html).toContain('лестница (проекция)');
  });

  it('стратегия контеста уходит в проекцию попыток (max-ивент)', () => {
    const html = buildStrengthPrintHtml(
      makePlan({
        contestStrategy: 'aggressive',
        contest: { name: 'Max only', events: [{ id: 'log_press', format: 'max', weight: 110 }] },
      }),
    );
    expect(html).toContain('aggressive');
    // лог-пресс 110кг @90/97/102% → 100/107.5/112.5 (шаг 2.5кг)
    expect(html).toContain('100 → 107.5 → 112.5 кг');
  });

  it('без контеста секции нет', () => {
    const html = buildStrengthPrintHtml(makePlan({ contest: null }));
    expect(html).not.toContain('Стронг: попытки по ивентам');
  });

  it('ТА-режим: секция не появляется даже при карточке контеста', () => {
    const html = buildStrengthPrintHtml(makePlan({ mode: 'weightlifting' }));
    expect(html).not.toContain('Стронг: попытки по ивентам');
  });

  it('event с `<` в id экранируется', () => {
    const html = buildStrengthPrintHtml(
      makePlan({
        contest: { name: 'Evil', events: [{ id: 'evil<b>press', format: 'max', weight: 100 }] },
      }),
    );
    expect(html).toContain('evil&lt;b&gt;press');
    expect(html).not.toContain('evil<b>press');
  });

  it('medley: состав цепи из implements', () => {
    const html = buildStrengthPrintHtml(
      makePlan({
        contest: {
          name: 'Medley',
          events: [
            {
              id: 'yoke_walk',
              format: 'medley_distance',
              weight: 300,
              distanceM: 20,
              timeCapS: 60,
              implements: ['yoke_walk', 'farmers_walk_heavy', 'atlas_stone_load'],
            },
          ],
        },
      }),
    );
    expect(html).toContain('состав: Йок → Фермер → Атлас-камень');
  });

  it('без введённых ПМ не выдумывает попытки', () => {
    const html = buildStrengthPrintHtml(makePlan({ workMax: {} }));
    expect(html.match(/нет данных ПМ/g)?.length).toBe(FIVE_EVENT_CONTEST.events.length);
    expect(html).not.toContain('ПМ 110кг');
  });
});
