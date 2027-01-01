/**
 * Тесты временных ограничений (D-27, волна 31): CRUD/валидация/лимит/мусор,
 * приоритеты и включительные границы дат, остаток дней, пересчёт рекомендаций
 * для всех 4 видов и обёртка недельного разбора.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import { buildWeeklyReview } from '../weekly-review.engine';
import {
  TEMP_CONSTRAINTS_CHANGED_EVENT,
  TEMP_CONSTRAINTS_KEY,
  TEMP_CONSTRAINTS_MAX,
  TEMP_CONSTRAINTS_MAX_NOTE_LEN,
  TEMP_CONSTRAINTS_WINDOW_DAYS,
  activeConstraintOn,
  addTemporaryConstraint,
  adjustRecommendationForConstraint,
  applyConstraintToWeeklyReview,
  constraintKindLabel,
  daysRemaining,
  decorateWeeklyReviewWithConstraint,
  listTemporaryConstraints,
  removeTemporaryConstraint,
  subscribeTemporaryConstraints,
  temporaryConstraintForToday,
  updateTemporaryConstraint,
  type TemporaryConstraint,
  type TemporaryConstraintKind,
} from '../temporary-constraints.engine';

const TODAY = '2026-06-15';

function makeConstraint(over: Partial<TemporaryConstraint> = {}): TemporaryConstraint {
  return {
    id: 'tc_1',
    kind: 'vacation',
    startDate: '2026-06-10',
    endDate: '2026-06-20',
    createdAt: '2026-06-01T10:00:00.000Z',
    ...over,
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('listTemporaryConstraints — безопасное чтение', () => {
  it('пустое хранилище, битый JSON и не-массив → []', () => {
    expect(listTemporaryConstraints()).toEqual([]);
    localStorage.setItem(TEMP_CONSTRAINTS_KEY, '{broken');
    expect(listTemporaryConstraints()).toEqual([]);
    localStorage.setItem(TEMP_CONSTRAINTS_KEY, '"строка"');
    expect(listTemporaryConstraints()).toEqual([]);
    localStorage.setItem(TEMP_CONSTRAINTS_KEY, '{"a":1}');
    expect(listTemporaryConstraints()).toEqual([]);
  });

  it('мусорные записи отбрасываются: без id/kind, неверные даты, end<start, без createdAt, дубли id', () => {
    localStorage.setItem(
      TEMP_CONSTRAINTS_KEY,
      JSON.stringify([
        null,
        42,
        'строка',
        { id: 'no-kind', startDate: '2026-06-01', endDate: '2026-06-02', createdAt: 'x' },
        { id: 'bad-kind', kind: 'party', startDate: '2026-06-01', endDate: '2026-06-02', createdAt: 'x' },
        { id: 'bad-date', kind: 'vacation', startDate: '2026-02-31', endDate: '2026-03-01', createdAt: 'x' },
        { id: 'reversed', kind: 'travel', startDate: '2026-06-05', endDate: '2026-06-04', createdAt: 'x' },
        { id: 'no-created', kind: 'deload', startDate: '2026-06-01', endDate: '2026-06-02' },
        {
          id: 'ok-1',
          kind: 'illness',
          startDate: '2026-06-01',
          endDate: '2026-06-02',
          createdAt: 'c1',
          note: '  температура  ',
        },
        { id: 'ok-1', kind: 'vacation', startDate: '2026-06-03', endDate: '2026-06-04', createdAt: 'c2' },
        { id: 'ok-2', kind: 'deload', startDate: '2026-06-05', endDate: '2026-06-05', createdAt: 'c3', note: '   ' },
      ]),
    );
    const list = listTemporaryConstraints();
    expect(list.map((c) => c.id)).toEqual(['ok-1', 'ok-2']);
    expect(list[0]).toEqual({
      id: 'ok-1',
      kind: 'illness',
      startDate: '2026-06-01',
      endDate: '2026-06-02',
      createdAt: 'c1',
      note: 'температура',
    });
    expect(list[1].note).toBeUndefined();
  });

  it('лимит 10 соблюдается и при чтении подложенного списка', () => {
    const many = Array.from({ length: 14 }, (_, i) =>
      makeConstraint({ id: `tc_${i}`, startDate: '2026-06-01', endDate: '2026-06-02', createdAt: `c${i}` }),
    );
    localStorage.setItem(TEMP_CONSTRAINTS_KEY, JSON.stringify(many));
    expect(listTemporaryConstraints()).toHaveLength(TEMP_CONSTRAINTS_MAX);
  });
});

describe('addTemporaryConstraint — валидация, лимит, сохранение', () => {
  it('добавляет валидное ограничение, тримит заметку и пишет в he_temp_constraints_v1', () => {
    const now = new Date('2026-06-15T08:30:00.000Z');
    const res = addTemporaryConstraint(
      { kind: 'vacation', startDate: TODAY, endDate: shiftIsoDate(TODAY, 4), note: '  отель без штанги  ' },
      { today: TODAY, now },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.constraint.id).toMatch(/^tc_/);
    expect(res.constraint.kind).toBe('vacation');
    expect(res.constraint.startDate).toBe(TODAY);
    expect(res.constraint.endDate).toBe('2026-06-19');
    expect(res.constraint.note).toBe('отель без штанги');
    expect(res.constraint.createdAt).toBe('2026-06-15T08:30:00.000Z');
    expect(res.constraints).toHaveLength(1);
    expect(listTemporaryConstraints()).toEqual([res.constraint]);
    const raw = JSON.parse(localStorage.getItem(TEMP_CONSTRAINTS_KEY) || '[]');
    expect(raw).toHaveLength(1);
    expect(raw[0].id).toBe(res.constraint.id);
  });

  it('обрезка заметки до 200 символов; пустая заметка не сохраняется', () => {
    const long = 'я'.repeat(TEMP_CONSTRAINTS_MAX_NOTE_LEN + 40);
    const res = addTemporaryConstraint(
      { kind: 'travel', startDate: TODAY, endDate: TODAY, note: long },
      { today: TODAY },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.constraint.note).toHaveLength(TEMP_CONSTRAINTS_MAX_NOTE_LEN);

    const res2 = addTemporaryConstraint(
      { kind: 'deload', startDate: TODAY, endDate: TODAY, note: '   ' },
      { today: TODAY },
    );
    expect(res2.ok).toBe(true);
    if (!res2.ok) return;
    expect(res2.constraint.note).toBeUndefined();
  });

  it('отклоняет неизвестный вид, пустые/неверные даты и end < start', () => {
    const badKind = addTemporaryConstraint(
      { kind: 'party' as unknown as TemporaryConstraintKind, startDate: TODAY, endDate: TODAY },
      { today: TODAY },
    );
    expect(badKind).toEqual({ ok: false, error: expect.stringContaining('вид ограничения') });

    const emptyStart = addTemporaryConstraint({ kind: 'vacation', startDate: '', endDate: TODAY }, { today: TODAY });
    expect(emptyStart).toEqual({ ok: false, error: expect.stringContaining('дату начала') });

    const badCalendar = addTemporaryConstraint(
      { kind: 'vacation', startDate: '2026-02-31', endDate: '2026-03-01' },
      { today: TODAY },
    );
    expect(badCalendar).toEqual({ ok: false, error: expect.stringContaining('дату начала') });

    const badEnd = addTemporaryConstraint(
      { kind: 'vacation', startDate: TODAY, endDate: '15.06.2026' },
      { today: TODAY },
    );
    expect(badEnd).toEqual({ ok: false, error: expect.stringContaining('дату окончания') });

    const reversed = addTemporaryConstraint(
      { kind: 'vacation', startDate: '2026-06-16', endDate: '2026-06-15' },
      { today: TODAY },
    );
    expect(reversed).toEqual({ ok: false, error: 'Дата окончания не может быть раньше даты начала.' });
    expect(listTemporaryConstraints()).toEqual([]);
  });

  it('граница ±365 дней от сегодняшней: 365 — можно, 366 — отказ', () => {
    const edgeStart = shiftIsoDate(TODAY, -TEMP_CONSTRAINTS_WINDOW_DAYS);
    const edgeEnd = shiftIsoDate(TODAY, TEMP_CONSTRAINTS_WINDOW_DAYS);
    const ok = addTemporaryConstraint({ kind: 'vacation', startDate: edgeStart, endDate: edgeEnd }, { today: TODAY });
    expect(ok.ok).toBe(true);

    const tooEarly = addTemporaryConstraint(
      { kind: 'travel', startDate: shiftIsoDate(TODAY, -(TEMP_CONSTRAINTS_WINDOW_DAYS + 1)), endDate: TODAY },
      { today: TODAY },
    );
    expect(tooEarly).toEqual({ ok: false, error: expect.stringContaining('±365') });

    const tooLate = addTemporaryConstraint(
      { kind: 'travel', startDate: TODAY, endDate: shiftIsoDate(TODAY, TEMP_CONSTRAINTS_WINDOW_DAYS + 1) },
      { today: TODAY },
    );
    expect(tooLate).toEqual({ ok: false, error: expect.stringContaining('±365') });
  });

  it('лимит 10: одиннадцатое отклоняется с понятной ошибкой', () => {
    for (let i = 0; i < TEMP_CONSTRAINTS_MAX; i++) {
      const res = addTemporaryConstraint(
        { kind: 'deload', startDate: TODAY, endDate: TODAY, note: `#${i}` },
        { today: TODAY },
      );
      expect(res.ok).toBe(true);
    }
    expect(listTemporaryConstraints()).toHaveLength(TEMP_CONSTRAINTS_MAX);
    const eleventh = addTemporaryConstraint({ kind: 'vacation', startDate: TODAY, endDate: TODAY }, { today: TODAY });
    expect(eleventh).toEqual({ ok: false, error: expect.stringContaining('10') });
    expect(listTemporaryConstraints()).toHaveLength(TEMP_CONSTRAINTS_MAX);
  });

  it('id уникальны даже при добавлении в одну миллисекунду', () => {
    const now = new Date('2026-06-15T08:30:00.000Z');
    const first = addTemporaryConstraint({ kind: 'travel', startDate: TODAY, endDate: TODAY }, { today: TODAY, now });
    const second = addTemporaryConstraint({ kind: 'deload', startDate: TODAY, endDate: TODAY }, { today: TODAY, now });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.constraint.id).not.toBe(second.constraint.id);
  });
});

describe('updateTemporaryConstraint / removeTemporaryConstraint', () => {
  it('частичное обновление сохраняет createdAt и умеет очищать заметку', () => {
    const added = addTemporaryConstraint(
      { kind: 'vacation', startDate: TODAY, endDate: shiftIsoDate(TODAY, 2), note: 'заметка' },
      { today: TODAY },
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const id = added.constraint.id;

    const updated = updateTemporaryConstraint(
      id,
      { kind: 'illness', endDate: shiftIsoDate(TODAY, 4), note: '' },
      { today: TODAY },
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.constraint).toEqual({
      id,
      kind: 'illness',
      startDate: TODAY,
      endDate: shiftIsoDate(TODAY, 4),
      createdAt: added.constraint.createdAt,
    });
    expect(updated.constraint.note).toBeUndefined();
    expect(listTemporaryConstraints()[0]).toEqual(updated.constraint);
  });

  it('ошибки обновления: неизвестный id, неверный вид, end < start; хранилище не меняется', () => {
    const added = addTemporaryConstraint(
      { kind: 'travel', startDate: TODAY, endDate: TODAY, note: 'keep' },
      { today: TODAY },
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const before = localStorage.getItem(TEMP_CONSTRAINTS_KEY);

    expect(updateTemporaryConstraint('nope', { kind: 'deload' }, { today: TODAY })).toEqual({
      ok: false,
      error: 'Ограничение не найдено.',
    });
    expect(
      updateTemporaryConstraint(
        added.constraint.id,
        { kind: 'party' as unknown as TemporaryConstraintKind },
        { today: TODAY },
      ),
    ).toEqual({ ok: false, error: expect.stringContaining('вид ограничения') });
    expect(updateTemporaryConstraint(added.constraint.id, { endDate: '2026-06-14' }, { today: TODAY })).toEqual({
      ok: false,
      error: 'Дата окончания не может быть раньше даты начала.',
    });
    expect(localStorage.getItem(TEMP_CONSTRAINTS_KEY)).toBe(before);
  });

  it('удаление по id: ok с removed и новым списком; повторное/неизвестное — ошибка', () => {
    addTemporaryConstraint({ kind: 'deload', startDate: TODAY, endDate: TODAY }, { today: TODAY });
    const added = addTemporaryConstraint(
      { kind: 'vacation', startDate: TODAY, endDate: shiftIsoDate(TODAY, 1) },
      { today: TODAY },
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const removed = removeTemporaryConstraint(added.constraint.id);
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(removed.removed.id).toBe(added.constraint.id);
    expect(removed.constraints).toHaveLength(1);
    expect(listTemporaryConstraints()).toHaveLength(1);
    expect(removeTemporaryConstraint(added.constraint.id)).toEqual({ ok: false, error: 'Ограничение не найдено.' });
    expect(removeTemporaryConstraint('')).toEqual({ ok: false, error: 'Ограничение не найдено.' });
  });
});

describe('activeConstraintOn — приоритеты и включительные границы', () => {
  const VACATION = makeConstraint({
    id: 'vac',
    kind: 'vacation',
    startDate: '2026-01-01',
    endDate: '2026-01-10',
    createdAt: '2026-01-01T00:00:00.000Z',
  });
  const ILLNESS = makeConstraint({
    id: 'ill',
    kind: 'illness',
    startDate: '2026-01-05',
    endDate: '2026-01-07',
    createdAt: '2026-01-02T00:00:00.000Z',
  });
  const TRAVEL = makeConstraint({
    id: 'trv',
    kind: 'travel',
    startDate: '2026-01-03',
    endDate: '2026-01-12',
    createdAt: '2026-01-03T00:00:00.000Z',
  });
  const DELOAD = makeConstraint({
    id: 'del',
    kind: 'deload',
    startDate: '2026-01-01',
    endDate: '2026-01-31',
    createdAt: '2026-01-04T00:00:00.000Z',
  });
  const ALL = [DELOAD, TRAVEL, VACATION, ILLNESS];

  it('границы start/end включительно и приоритет illness > vacation > travel > deload', () => {
    expect(activeConstraintOn('2025-12-31', ALL)).toBeNull();
    expect(activeConstraintOn('2026-01-01', ALL)?.id).toBe('vac'); // vacation > deload
    expect(activeConstraintOn('2026-01-02', ALL)?.id).toBe('vac');
    expect(activeConstraintOn('2026-01-03', ALL)?.id).toBe('vac'); // vacation > travel
    expect(activeConstraintOn('2026-01-05', ALL)?.id).toBe('ill');
    expect(activeConstraintOn('2026-01-07', ALL)?.id).toBe('ill'); // конец болезни включительно
    expect(activeConstraintOn('2026-01-08', ALL)?.id).toBe('vac'); // болезнь кончилась, отпуск ещё идёт
    expect(activeConstraintOn('2026-01-10', ALL)?.id).toBe('vac'); // конец отпуска включительно
    expect(activeConstraintOn('2026-01-11', ALL)?.id).toBe('trv'); // отпуск кончился, поездка ещё идёт
    expect(activeConstraintOn('2026-01-12', ALL)?.id).toBe('trv'); // конец поездки включительно
    expect(activeConstraintOn('2026-01-13', ALL)?.id).toBe('del');
    expect(activeConstraintOn('2026-01-31', ALL)?.id).toBe('del'); // конец разгрузки включительно
    expect(activeConstraintOn('2026-02-01', ALL)).toBeNull();
  });

  it('невалидная дата → null; мусор в переданном списке игнорируется', () => {
    expect(activeConstraintOn('', ALL)).toBeNull();
    expect(activeConstraintOn('2026-02-31', ALL)).toBeNull();
    const garbage = [
      null as unknown as TemporaryConstraint,
      {
        id: 'x',
        kind: 'bad',
        startDate: '2026-01-01',
        endDate: '2026-01-02',
        createdAt: 'c',
      } as unknown as TemporaryConstraint,
    ];
    expect(activeConstraintOn('2026-01-02', garbage)).toBeNull();
    expect(activeConstraintOn('2026-01-02', [...garbage, VACATION])?.id).toBe('vac');
  });

  it('внутри одного вида побеждает более позднее createdAt, затем startDate, затем id', () => {
    const older = makeConstraint({
      id: 'a-old',
      kind: 'vacation',
      startDate: '2026-01-01',
      endDate: '2026-01-10',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const newer = makeConstraint({
      id: 'b-new',
      kind: 'vacation',
      startDate: '2026-01-01',
      endDate: '2026-01-10',
      createdAt: '2026-01-05T00:00:00.000Z',
    });
    expect(activeConstraintOn('2026-01-02', [older, newer])?.id).toBe('b-new');
    expect(activeConstraintOn('2026-01-02', [newer, older])?.id).toBe('b-new');

    const sameTsLateStart = makeConstraint({
      id: 'c-late-start',
      kind: 'vacation',
      startDate: '2026-01-02',
      endDate: '2026-01-10',
      createdAt: '2026-01-05T00:00:00.000Z',
    });
    expect(activeConstraintOn('2026-01-03', [newer, sameTsLateStart])?.id).toBe('c-late-start');

    const sameAllA = makeConstraint({
      id: 'aaa',
      kind: 'deload',
      startDate: '2026-01-01',
      endDate: '2026-01-10',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const sameAllB = makeConstraint({ ...sameAllA, id: 'bbb' });
    expect(activeConstraintOn('2026-01-03', [sameAllA, sameAllB])?.id).toBe('bbb');
    expect(activeConstraintOn('2026-01-03', [sameAllB, sameAllA])?.id).toBe('bbb');
  });

  it('без аргумента list читает localStorage', () => {
    expect(activeConstraintOn(TODAY)).toBeNull();
    const added = addTemporaryConstraint({ kind: 'illness', startDate: TODAY, endDate: TODAY }, { today: TODAY });
    expect(added.ok).toBe(true);
    expect(activeConstraintOn(TODAY)?.kind).toBe('illness');
  });
});

describe('temporaryConstraintForToday / daysRemaining / constraintKindLabel', () => {
  it('temporaryConstraintForToday: явный today и список, затем чтение из хранилища', () => {
    const vac = makeConstraint({ id: 'vac', kind: 'vacation', startDate: '2026-01-01', endDate: '2026-01-10' });
    expect(temporaryConstraintForToday([vac], '2026-01-05')?.id).toBe('vac');
    expect(temporaryConstraintForToday([vac], '2026-01-11')).toBeNull();
    expect(temporaryConstraintForToday([], '2026-01-05')).toBeNull();
    expect(temporaryConstraintForToday([vac], 'bad-date')).toBeNull();

    const realToday = localIsoDate();
    const added = addTemporaryConstraint(
      { kind: 'deload', startDate: realToday, endDate: realToday },
      { today: realToday },
    );
    expect(added.ok).toBe(true);
    expect(temporaryConstraintForToday()?.kind).toBe('deload');
    expect(temporaryConstraintForToday(undefined, realToday)?.kind).toBe('deload');
  });

  it('daysRemaining включает сегодняшний день; прошедшее/невалидное → 0', () => {
    const c = makeConstraint({ endDate: '2026-06-20' });
    expect(daysRemaining(c, '2026-06-15')).toBe(6);
    expect(daysRemaining(c, '2026-06-20')).toBe(1);
    expect(daysRemaining(c, '2026-06-21')).toBe(0);
    expect(daysRemaining(c, '2027-01-01')).toBe(0);
    expect(daysRemaining({ endDate: '2026-02-31' }, '2026-06-15')).toBe(0);
    expect(daysRemaining(null, '2026-06-15')).toBe(0);
    expect(daysRemaining({ endDate: localIsoDate() })).toBe(1);
  });

  it('constraintKindLabel: RU-подписи для всех 4 видов; неизвестный → пусто', () => {
    expect(constraintKindLabel('vacation')).toBe('Отпуск');
    expect(constraintKindLabel('illness')).toBe('Болезнь');
    expect(constraintKindLabel('travel')).toBe('Поездка');
    expect(constraintKindLabel('deload')).toBe('Разгрузка');
    expect(constraintKindLabel('party' as unknown as TemporaryConstraintKind)).toBe('');
  });
});

describe('adjustRecommendationForConstraint — пересчёт рекомендаций', () => {
  const base = { volumePct: 90, intensityPct: 80, sessionsPerWeek: 5, note: 'исходная рекомендация' };

  it('null → нормализованная копия входа без мутации; дефолты 100/100', () => {
    const input = { ...base };
    const out = adjustRecommendationForConstraint(input, null);
    expect(out).toEqual({ volumePct: 90, intensityPct: 80, sessionsPerWeek: 5, note: 'исходная рекомендация' });
    expect(out).not.toBe(input);
    expect(input).toEqual(base);

    const defaults = adjustRecommendationForConstraint({}, null);
    expect(defaults).toEqual({ volumePct: 100, intensityPct: 100, note: '' });
    expect('sessionsPerWeek' in defaults).toBe(false);
  });

  it('клампит проценты в 0…100, сессии в 0…14, NaN → дефолт', () => {
    const high = adjustRecommendationForConstraint({ volumePct: 250, intensityPct: -5, sessionsPerWeek: 99 }, null);
    expect(high).toEqual({ volumePct: 100, intensityPct: 0, sessionsPerWeek: 14, note: '' });
    const nan = adjustRecommendationForConstraint(
      { volumePct: Number.NaN, intensityPct: Number.NaN, sessionsPerWeek: Number.NaN },
      null,
    );
    expect(nan).toEqual({ volumePct: 100, intensityPct: 100, note: '' });
  });

  it('illness → объём 0, сессии 0 (0–1 по самочувствию), точная оговорка «не медицинская рекомендация»', () => {
    const input = { ...base };
    const out = adjustRecommendationForConstraint(input, makeConstraint({ kind: 'illness' }));
    expect(out.volumePct).toBe(0);
    expect(out.intensityPct).toBe(0);
    expect(out.sessionsPerWeek).toBe(0);
    expect(out.note).toContain('Временное ограничение: болезнь — снижение нагрузки; это не медицинская рекомендация');
    expect(out.note).toContain('0–1');
    expect(input).toEqual(base);
  });

  it('vacation → 60/100, сохраняет sessionsPerWeek, доступное оборудование', () => {
    const out = adjustRecommendationForConstraint(base, makeConstraint({ kind: 'vacation' }));
    expect(out.volumePct).toBe(60);
    expect(out.intensityPct).toBe(100);
    expect(out.sessionsPerWeek).toBe(5);
    expect(out.note).toContain('отпуск');
    expect(out.note).toContain('доступное оборудование');
    expect(out.note).toContain('не медицинская рекомендация');
  });

  it('travel → 60/100, доступное оборудование', () => {
    const out = adjustRecommendationForConstraint(base, makeConstraint({ kind: 'travel' }));
    expect(out.volumePct).toBe(60);
    expect(out.intensityPct).toBe(100);
    expect(out.sessionsPerWeek).toBe(5);
    expect(out.note).toContain('поездка');
    expect(out.note).toContain('доступное оборудование');
  });

  it('deload → 60/85', () => {
    const out = adjustRecommendationForConstraint(base, makeConstraint({ kind: 'deload' }));
    expect(out.volumePct).toBe(60);
    expect(out.intensityPct).toBe(85);
    expect(out.sessionsPerWeek).toBe(5);
    expect(out.note).toContain('разгрузка');
    expect(out.note).toContain('не медицинская рекомендация');
  });

  it('неизвестный вид в runtime → как без ограничения', () => {
    const bad = makeConstraint({ kind: 'party' as unknown as TemporaryConstraintKind });
    expect(adjustRecommendationForConstraint(base, bad)).toEqual({
      volumePct: 90,
      intensityPct: 80,
      sessionsPerWeek: 5,
      note: 'исходная рекомендация',
    });
  });
});

describe('applyConstraintToWeeklyReview / decorateWeeklyReviewWithConstraint', () => {
  const review = buildWeeklyReview({
    acwrRatio: 1.1,
    readiness: 80,
    strengthDeltas: [{ exercise: 'Присед', deltaPct: 3 }],
  });

  it('null → поля разбора не меняются, временные поля null', () => {
    const before = JSON.stringify(review);
    const out = applyConstraintToWeeklyReview(review, null, TODAY);
    expect(out.hasData).toBe(review.hasData);
    expect(out.flags).toEqual(review.flags);
    expect(out.suggestions).toEqual(review.suggestions);
    expect(out.summary).toEqual(review.summary);
    expect(out.temporaryConstraint).toBeNull();
    expect(out.adjustment).toBeNull();
    expect(JSON.stringify(review)).toBe(before);
    expect('temporaryConstraint' in review).toBe(false);
  });

  it('активный отпуск → summary ограничения (label, untilDate, остаток дней включительно) + adjustment 60/100', () => {
    const constraint = makeConstraint({ kind: 'vacation', startDate: TODAY, endDate: '2026-06-19' });
    const out = applyConstraintToWeeklyReview(review, constraint, TODAY);
    expect(out.flags).toEqual(review.flags);
    expect(out.suggestions).toEqual(review.suggestions);
    expect(out.summary).toEqual(review.summary);
    expect(out.temporaryConstraint).toEqual({
      kind: 'vacation',
      label: 'Отпуск',
      untilDate: '2026-06-19',
      daysRemaining: 5,
    });
    expect(out.adjustment?.volumePct).toBe(60);
    expect(out.adjustment?.intensityPct).toBe(100);
    expect(out.adjustment?.note).toContain('доступное оборудование');
    expect('temporaryConstraint' in review).toBe(false);
  });

  it('болезнь → label «Болезнь», adjustment 0/0, остаток 1 день в последний день', () => {
    const constraint = makeConstraint({ kind: 'illness', startDate: '2026-06-10', endDate: TODAY });
    const out = applyConstraintToWeeklyReview(review, constraint, TODAY);
    expect(out.temporaryConstraint).toEqual({
      kind: 'illness',
      label: 'Болезнь',
      untilDate: TODAY,
      daysRemaining: 1,
    });
    expect(out.adjustment).toEqual({
      volumePct: 0,
      intensityPct: 0,
      sessionsPerWeek: 0,
      note: expect.stringContaining('это не медицинская рекомендация'),
    });
  });

  it('decorateWeeklyReviewWithConstraint — эквивалентная обёртка; неизвестный вид → null-обёртка', () => {
    const constraint = makeConstraint({ kind: 'deload', startDate: '2026-06-01', endDate: '2026-06-30' });
    expect(decorateWeeklyReviewWithConstraint(review, constraint, TODAY)).toEqual(
      applyConstraintToWeeklyReview(review, constraint, TODAY),
    );
    const bad = applyConstraintToWeeklyReview(
      review,
      makeConstraint({ kind: 'party' as unknown as TemporaryConstraintKind }),
      TODAY,
    );
    expect(bad.temporaryConstraint).toBeNull();
    expect(bad.adjustment).toBeNull();
  });
});

describe('подписка на изменения ограничений', () => {
  it('add/update/remove уведомляют подписчика; отписка прекращает уведомления', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeTemporaryConstraints(listener);
    const added = addTemporaryConstraint({ kind: 'vacation', startDate: TODAY, endDate: TODAY }, { today: TODAY });
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(listener).toHaveBeenCalledTimes(1);
    updateTemporaryConstraint(added.constraint.id, { kind: 'travel' }, { today: TODAY });
    expect(listener).toHaveBeenCalledTimes(2);
    removeTemporaryConstraint(added.constraint.id);
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    addTemporaryConstraint({ kind: 'deload', startDate: TODAY, endDate: TODAY }, { today: TODAY });
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('событие window с именем TEMP_CONSTRAINTS_CHANGED_EVENT и storage по ключу вызывают подписчика', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeTemporaryConstraints(listener);
    window.dispatchEvent(new Event(TEMP_CONSTRAINTS_CHANGED_EVENT));
    expect(listener).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new StorageEvent('storage', { key: TEMP_CONSTRAINTS_KEY }));
    expect(listener).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new StorageEvent('storage', { key: 'other_key' }));
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });
});
