/**
 * coach-en-w27-fixes.test.ts — волна 27: EN-тексты движков режима тренера,
 * которые не были покрыты UI-тестами, и неизменность RU-дефолта.
 */
import { describe, expect, it } from 'vitest';
import { snapshotLine, type AthleteSnapshot } from '../coach-athlete-snapshot.engine';
import { adherenceLine, type AdherenceResult, type WeekAdherence } from '../coach-adherence.engine';
import { buildCoachInbox, type CoachInboxRow } from '../coach-inbox.engine';
import { emptyCoachLabOrders } from '../coach-lab-order.engine';
import { describeProgramBundle, type CoachProgramBundle } from '../coach-program-bundle.engine';
import { COACH_PROGRAMS_MAX, coachProgramErrorText } from '../coach-program-library.engine';

const snapshot: AthleteSnapshot = {
  spaceId: 'asp_a1',
  lastTrainingDate: '2026-11-03',
  daysSinceTraining: 2,
  sessions7: 2,
  sessions28: 5,
  sessionDates: ['2026-11-03', '2026-11-01'],
  tonnage7: 12_400,
  tonnage28: 20_000,
  lastWeight: { date: '2026-11-04', kg: 82.5 },
  weightTrendKg: -0.5,
  lastCheckin: null,
  planKeys: ['he_pl_macro'],
  hasPlan: true,
  hasAnyData: true,
  attention: [],
  needsAttention: false,
};

const week = (over: Partial<WeekAdherence> = {}): WeekAdherence => ({
  weekStart: '2026-10-26',
  weekEnd: '2026-11-01',
  planned: 3,
  done: 1,
  percent: 33,
  state: 'behind',
  finished: true,
  ...over,
});

const adherence = (over: Partial<AdherenceResult> = {}): AdherenceResult => ({
  ...week(),
  plan: { sessionsPerWeek: 3, focus: 'Сила', track: 'pl' },
  previous: week(),
  line: 'выполнение: 1 из 3 за неделю, 33%',
  attention: 'план недели не выполнен: 1 из 3',
  ...over,
});

const bundle: CoachProgramBundle = {
  app: 'bodybuildhealth',
  kind: 'coach-program',
  version: 1,
  createdAt: '2026-11-05T10:00:00.000Z',
  keys: {
    he_pl_macro: '{"a":1}',
    he_macrocycle_designs: '[{"b":2}]',
  },
};

describe('coach engines: EN и неизменный RU-дефолт (волна 27)', () => {
  it('snapshotLine: EN-строка карточки, RU-дефолт прежний', () => {
    expect(snapshotLine(snapshot, 'en')).toBe(
      'last 2 d ago · 2 in 7 d / 5 in 28 d · volume 7 d: 12.4 t · weight 82.5 kg (-0.5) · plan present',
    );
    expect(snapshotLine(snapshot)).toBe(
      'последняя 2 дн. назад · 2 за 7 дн. / 5 за 28 дн. · объём 7 дн.: 12,4 т · вес 82,5 кг (-0.5) · план есть',
    );
    expect(snapshotLine(snapshot, 'ru')).toBe(snapshotLine(snapshot));

    const empty = { ...snapshot, hasAnyData: false, hasPlan: false };
    expect(snapshotLine(empty, 'en')).toBe('no app data');
    expect(snapshotLine(empty)).toBe('нет данных в приложении');
  });

  it('adherenceLine: EN-строка выполнения, RU-дефолт прежний', () => {
    expect(adherenceLine(week(), 'en')).toBe('adherence: 1 of 3 this week, 33%');
    expect(adherenceLine(week())).toBe('выполнение: 1 из 3 за неделю, 33%');
    expect(adherenceLine(week(), 'ru')).toBe(adherenceLine(week()));

    const running = week({ state: 'in-progress', finished: false });
    expect(adherenceLine(running, 'en')).toBe('adherence: 1 of 3 this week, 33% (week not finished)');
    expect(adherenceLine(running)).toBe('выполнение: 1 из 3 за неделю, 33% (неделя не закончена)');

    const noPlan = week({ state: 'no-plan', planned: 0, done: 0, percent: null });
    expect(adherenceLine(noPlan, 'en')).toBe('adherence: no plan — not counted');
    expect(adherenceLine(noPlan)).toBe('выполнение: плана нет — не считаем');
  });

  it('buildCoachInbox: EN-поводы, RU-дефолт прежний', () => {
    const rows: CoachInboxRow[] = [
      {
        athlete: { id: 'a1', name: 'Ivan', status: 'active' },
        snapshot: { ...snapshot, hasPlan: false, hasAnyData: false, planKeys: [] },
        adherence: adherence(),
      },
    ];
    const baseOpts = { today: '2026-11-03', labOrders: emptyCoachLabOrders() };
    expect(buildCoachInbox(rows, { ...baseOpts, locale: 'en' }).map((i) => i.text)).toEqual([
      'last week: 1 of 3',
      'no saved program',
      'no app data',
    ]);
    expect(buildCoachInbox(rows, baseOpts).map((i) => i.text)).toEqual([
      'прошлая неделя: 1 из 3',
      'нет сохранённой программы',
      'нет данных в приложении',
    ]);
    expect(buildCoachInbox(rows, { ...baseOpts, locale: 'ru' }).map((i) => i.text)).toEqual(
      buildCoachInbox(rows, baseOpts).map((i) => i.text),
    );
  });

  it('describeProgramBundle: EN-разделы и RU-дефолт', () => {
    expect(describeProgramBundle(bundle, 'en').parts).toEqual(['Powerlifting macrocycle', 'Saved macrocycles']);
    expect(describeProgramBundle(bundle).parts).toEqual(['Макроцикл пауэрлифтинга', 'Сохранённые макроциклы']);
    expect(describeProgramBundle(bundle, 'ru').parts).toEqual(describeProgramBundle(bundle).parts);
  });

  it('coachProgramErrorText(limit): EN-текст и RU-дефолт', () => {
    expect(coachProgramErrorText('limit', 'en')).toBe(
      `Library already has ${COACH_PROGRAMS_MAX} programs — delete one you do not need.`,
    );
    expect(coachProgramErrorText('limit')).toBe(`В библиотеке уже ${COACH_PROGRAMS_MAX} программ — удалите ненужную.`);
    expect(coachProgramErrorText('limit', 'ru')).toBe(coachProgramErrorText('limit'));
  });
});
