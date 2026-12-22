/**
 * combat-test-battery.ts — G7: тест-батарея единоборств в календаре.
 *
 * ЗАЧЕМ. Тестовая неделя (`combat-test-week.ts`) живёт в плане, а журналы
 * хвата/CMJ/поля — отдельно (`combat-measurements.engine.ts`,
 * `intelligence-cmj.engine.ts`). Атлет видел «🧪 тестовая неделя» в
 * конструкторе, но не в календаре: когда именно мерить 1ПМ, хват, CMJ и поле —
 * приходилось помнить самому. Здесь план и журналы сводятся в события календаря.
 *
 * КАК. Якорь — `plan.inputSnapshot.startDate`; дата дня D недели W считается
 * ровно как в `combat-plan-fact.engine.ts`: понедельник якорной недели, день
 * раньше старта переносится на +7 (первая неделя начинается со старта), дальше
 * `+(W−1)·7`. `session.day` — день недели (1=Пн…7=Вс), а не смещение. Всё в
 * локальном календаре (`mondayOfIso`/`shiftIsoDate`), без UTC-сдвига.
 *
 * ЧЕСТНОСТЬ (норм и порогов здесь НЕТ — только плановые даты и факт замеров):
 *  - 1ПМ не имеет журнала дат. Его факт — вписанный вес в тестовой сессии
 *    (`testWeekResults` → `weight` при пересборке; только провенанс
 *    `combat-test-week`, обычная база недели с тем же id не считается). Пока
 *    веса нет или плановая дата ещё впереди, событие pending: «впишите
 *    фактический вес», а не выдуманный результат из раннего ввода.
 *  - хват/CMJ/поле — по датам существующих журналов. Замер в другой день не
 *    засчитывается: дата должна совпасть с плановой (чужой день — не
 *    доказательство выполнения теста). Окно допуска не выдумываем.
 *  - «Выполнено» требует полного замера: хват — обе руки L+R, поле — вся
 *    обязательная батарея: `COMBAT_TEST_BATTERY` (7 базовых тестов) плюс
 *    дисциплина-специфичные тесты по `styleVariant` (например SJFT/TKD).
 *    Одна рука / pushup-only день остаются pending с `doneCount/total`, а не
 *    выдают частичное за целое.
 *  - статус только 'done' | 'pending': будущая и прошедшая без факта дата —
 *    pending, «пропущено» тест не бывает (это не тренировка плана).
 *  - будущие даты фактов не считаются (журнал может содержать опечатку вперёд;
 *    вес 1ПМ, вписанный в будущую тест-сессию, — тоже не факт до дня теста).
 *  - тексты оговорок берутся из модулей-источников (GRIP_SOURCE,
 *    CMJ_SCREENING_NOTE, TEST_BATTERY_CAVEAT, COMBAT_TEST_EXERCISE_COMMENT).
 *
 * Ядро (`combatTestBatterySchedule`) чистое: хранилищ не читает, `today` и даты
 * журналов инжектируются. Чтение ключей для UI — отдельный
 * `loadCombatTestBatteryFacts`.
 */
import type { CombatExercise, CombatPlan, CombatSession, CombatWeek } from './combat.types';
import { isIsoDate, localIsoDate, mondayOfIso, shiftIsoDate } from '../../core/local-date';
import { COMBAT_TEST_EXERCISE_COMMENT, COMBAT_TEST_SESSION_TAG } from './combat-test-week';
import { variantTestIds } from './combat-discipline-variants';
import {
  COMBAT_GRIP_KEY,
  COMBAT_TEST_BATTERY,
  COMBAT_TESTS_KEY,
  COMBAT_VARIANT_TEST_BATTERY,
  GRIP_SOURCE,
  TEST_BATTERY_CAVEAT,
  normalizeGrip,
  normalizeTests,
  variantTestCaveat,
  type CombatTestDef,
  type CombatTestId,
  type GripHand,
} from './combat-measurements.engine';
import { CMJ_SCREENING_NOTE, jumpHeightCmFromFlight } from '../pro/intelligence-cmj.engine';

export { variantTestCaveat } from './combat-measurements.engine';

export type CombatTestBatteryKind = '1rm' | 'grip' | 'cmj' | 'field';

export interface CombatTestBatteryEvent {
  /** Номер недели плана (как в `weeksData`). */
  week: number;
  /** День недели 1..7 (1=Пн) — как `session.day`. */
  day: number;
  /** Плановая локальная дата YYYY-MM-DD. */
  date: string;
  kind: CombatTestBatteryKind;
  title: string;
  /** id тестов: упражнения 1ПМ либо id батареи/журнала. */
  testIds: string[];
  status: 'done' | 'pending';
  /** Сколько замеров на эту дату уже есть / сколько нужно для `done`. */
  doneCount: number;
  total: number;
  /** Оговорка источника: без норм и порогов. */
  note: string;
}

export interface CombatTestBatteryFacts {
  /** Даты, когда был хотя бы один замер хвата (обе руки обязательны для done). */
  gripDates: string[];
  cmjDates: string[];
  /** Даты, когда замерен хотя бы один тест поля (вся батарея обязательна для done). */
  fieldDates: string[];
  /** Дата → замеренные руки: одна рука — partial, не «выполнено». */
  gripHandsByDate: Record<string, GripHand[]>;
  /** Дата → id замеренных тестов поля: pushup-only — partial, не «выполнено». */
  fieldTestIdsByDate: Record<string, CombatTestId[]>;
}

export interface CombatTestBatteryOpts extends Partial<CombatTestBatteryFacts> {
  /** Локальная дата «сегодня»; по умолчанию `localIsoDate()`. */
  today?: string;
}

/** Минимальный интерфейс хранилища — тесты подставляют объект без DOM. */
export interface CombatTestBatteryStorage {
  getItem(key: string): string | null;
}

const KIND_ORDER: Record<CombatTestBatteryKind, number> = { '1rm': 0, grip: 1, cmj: 2, field: 3 };

const KIND_TITLE: Record<CombatTestBatteryKind, string> = {
  '1rm': '1ПМ: тест силы',
  grip: 'Хват: динамометр (L+R)',
  cmj: 'CMJ: прыжок',
  field: `Батарея поля (${COMBAT_TEST_BATTERY.length} тестов)`,
};

/** Ключ CMJ-журнала: `intelligence-cmj.engine.ts` его не экспортирует (только load/save/clear). */
const CMJ_KEY = 'he_intelligence_cmj_v1';

function weekNumberOf(wk: CombatWeek, index: number): number {
  const n = Math.trunc(Number(wk?.week));
  return Number.isFinite(n) && n > 0 ? n : index + 1;
}

function validDay(value: unknown): number {
  const day = Math.trunc(Number(value));
  return day >= 1 && day <= 7 ? day : 0;
}

function hasTestSession(wk: CombatWeek): boolean {
  return (wk?.sessions || []).some((s) => s?.sessionTag === COMBAT_TEST_SESSION_TAG);
}

function isTestWeek(wk: CombatWeek): boolean {
  return wk?.testWeek === true || hasTestSession(wk);
}

/** Тестовая сессия недели; без тега, но с флагом `testWeek` — последний день недели. */
function testSessionOf(wk: CombatWeek): CombatSession | null {
  const sessions = wk?.sessions || [];
  const tagged = sessions.find((s) => s?.sessionTag === COMBAT_TEST_SESSION_TAG);
  if (tagged && validDay(tagged.day)) return tagged;
  if (wk?.testWeek !== true) return null;
  let best: CombatSession | null = null;
  for (const s of sessions) {
    if (!validDay(s?.day)) continue;
    if (!best || s.day > best.day) best = s;
  }
  return best;
}

function addId(out: string[], id: unknown): void {
  if (typeof id !== 'string' || !id || out.includes(id)) return;
  out.push(id);
}

/** Полевая батарея плана: 7 базовых тестов + дисциплина-специфичные по styleVariant. */
function fieldBatteryFor(plan: CombatPlan): CombatTestDef[] {
  const base = COMBAT_TEST_BATTERY;
  const styleVariant = plan?.inputSnapshot?.styleVariant;
  if (!styleVariant) return base;
  const wanted = new Set(variantTestIds(styleVariant));
  if (wanted.size === 0) return base;
  const out = [...base];
  for (const def of COMBAT_VARIANT_TEST_BATTERY) {
    if (wanted.has(def.id) && !out.some((t) => t.id === def.id)) out.push(def);
  }
  return out;
}

/** id тестовых упражнений: из тестовой сессии, иначе — по provenance тестовой недели. */
function testIdsOf(session: CombatSession | null, wk: CombatWeek): string[] {
  const ids: string[] = [];
  for (const ex of session?.exercises || []) addId(ids, ex?.id);
  if (ids.length) return ids;
  for (const s of wk?.sessions || []) {
    for (const ex of s?.exercises || []) {
      if (ex?.provenanceSource === 'combat-test-week') addId(ids, ex?.id);
    }
  }
  return ids;
}

function exerciseHasWeight(ex: CombatExercise | null | undefined): boolean {
  if (!ex) return false;
  if (Number(ex.weight) > 0) return true;
  return (ex.workSets || []).some((set) => Number(set?.weight) > 0);
}

/** Сколько тестовых упражнений уже имеют вписанный вес (done требует все).
 *  P1: только упражнения тестовой сессии (`provenanceSource === 'combat-test-week'`).
 *  Обычная база недели с тем же id (bench_bar/squat) — не замер 1ПМ: раньше её
 *  рабочий вес закрывал тест «выполнено» без единого сингла. */
function oneRmCount(wk: CombatWeek, session: CombatSession | null, ids: string[]): number {
  if (!ids.length) return 0;
  const pool: CombatExercise[] = [];
  const pushTest = (ex: CombatExercise | null | undefined) => {
    if (ex?.provenanceSource === 'combat-test-week') pool.push(ex);
  };
  for (const s of wk?.sessions || []) for (const ex of s?.exercises || []) pushTest(ex);
  if (session) for (const ex of session.exercises || []) pushTest(ex);
  return ids.filter((id) => pool.some((ex) => ex?.id === id && exerciseHasWeight(ex))).length;
}

/** Сколько рук замерено в дату: одна рука — partial, done требует L+R. */
function gripHandsOn(map: Record<string, GripHand[]> | undefined, date: string): number {
  const list = map?.[date];
  if (!Array.isArray(list)) return 0;
  const hands = new Set<string>();
  for (const hand of list) if (hand === 'L' || hand === 'R') hands.add(hand);
  return hands.size;
}

/** Сколько тестов поля замерено в дату: pushup-only — partial, done требует всю батарею. */
function fieldTestsOn(map: Record<string, CombatTestId[]> | undefined, date: string, valid: Set<string>): number {
  const list = map?.[date];
  if (!Array.isArray(list)) return 0;
  const ids = new Set<string>();
  for (const id of list) if (typeof id === 'string' && valid.has(id)) ids.add(id);
  return ids.size;
}

/** Фактовые даты: только валидные ISO и не из будущего. */
function factDatesSet(dates: unknown, today: string): Set<string> {
  const out = new Set<string>();
  if (!Array.isArray(dates)) return out;
  for (const value of dates) {
    const raw = typeof value === 'string' ? value.trim().slice(0, 10) : '';
    if (!isIsoDate(raw) || raw > today) continue;
    out.add(raw);
  }
  return out;
}

/**
 * Расписание тест-батареи по плану. Нет тестовых недель/якоря — `[]`
 * (старые планы без `testWeekEvery` не меняются и ничего не рисуют).
 */
export function combatTestBatterySchedule(plan: CombatPlan, opts?: CombatTestBatteryOpts): CombatTestBatteryEvent[] {
  const weeks = Array.isArray(plan?.weeksData) ? plan.weeksData : [];
  const testWeeks = weeks.filter(isTestWeek);
  if (testWeeks.length === 0) return [];

  const anchor = plan?.inputSnapshot?.startDate;
  if (!isIsoDate(anchor)) return [];
  // isIsoDate не type predicate: после гейта сужаем явно, иначе сравнения дат
  // получают string|null|undefined и падают на type-check.
  const start = String(anchor);
  const monday = mondayOfIso(start);
  if (!monday) return [];

  const today = isIsoDate(opts?.today) ? String(opts!.today) : localIsoDate();
  const gripDone = factDatesSet(opts?.gripDates, today);
  const cmjDone = factDatesSet(opts?.cmjDates, today);
  const fieldDone = factDatesSet(opts?.fieldDates, today);
  const fieldDefs = fieldBatteryFor(plan);
  const fieldIds: CombatTestId[] = fieldDefs.map((t) => t.id);
  const fieldIdSet = new Set<string>(fieldIds);
  const fieldTitle =
    fieldDefs.length === COMBAT_TEST_BATTERY.length ? KIND_TITLE.field : `Батарея поля (${fieldDefs.length} тестов)`;
  const fieldVariantCaveat = variantTestCaveat(plan?.inputSnapshot?.styleVariant);

  const plannedDate = (week: number, day: number): string => {
    const raw = shiftIsoDate(monday, day - 1);
    const first = raw < start ? shiftIsoDate(raw, 7) : raw;
    return shiftIsoDate(first, (week - 1) * 7);
  };

  const events: CombatTestBatteryEvent[] = [];
  weeks.forEach((wk, index) => {
    if (!isTestWeek(wk)) return;
    const session = testSessionOf(wk);
    const day = session ? validDay(session.day) : 0;
    if (!day) return;
    const week = weekNumberOf(wk, index);
    const date = plannedDate(week, day);
    // Будущее — всегда pending: событие ещё не наступило, «пропуска» у теста нет.
    const past = date <= today;
    const oneRmIds = testIdsOf(session, wk);
    // G7: вес, вписанный в будущую тестовую сессию (перенос прошлого результата
    // или ранний ввод), — не факт этой даты: и статус, и счётчик ждут дня теста.
    const oneRmDone = past ? oneRmCount(wk, session, oneRmIds) : 0;
    const gripCount = gripDone.has(date) ? gripHandsOn(opts?.gripHandsByDate, date) : 0;
    const cmjCount = cmjDone.has(date) ? 1 : 0;
    const fieldCount = fieldDone.has(date) ? fieldTestsOn(opts?.fieldTestIdsByDate, date, fieldIdSet) : 0;

    events.push({
      week,
      day,
      date,
      kind: '1rm',
      title: KIND_TITLE['1rm'],
      testIds: oneRmIds,
      status: past && oneRmIds.length > 0 && oneRmDone === oneRmIds.length ? 'done' : 'pending',
      doneCount: oneRmDone,
      total: oneRmIds.length,
      note: COMBAT_TEST_EXERCISE_COMMENT,
    });
    events.push({
      week,
      day,
      date,
      kind: 'grip',
      title: KIND_TITLE.grip,
      testIds: ['grip'],
      status: past && gripCount === 2 ? 'done' : 'pending',
      doneCount: gripCount,
      total: 2,
      note: `${GRIP_SOURCE} Для «выполнено» нужны обе руки (L+R) в плановую дату.`,
    });
    events.push({
      week,
      day,
      date,
      kind: 'cmj',
      title: KIND_TITLE.cmj,
      testIds: ['cmj'],
      status: past && cmjCount === 1 ? 'done' : 'pending',
      doneCount: cmjCount,
      total: 1,
      note: CMJ_SCREENING_NOTE,
    });
    events.push({
      week,
      day,
      date,
      kind: 'field',
      title: fieldTitle,
      testIds: fieldIds,
      status: past && fieldCount === fieldIds.length ? 'done' : 'pending',
      doneCount: fieldCount,
      total: fieldIds.length,
      note: `${TEST_BATTERY_CAVEAT}${fieldVariantCaveat ? ` ${fieldVariantCaveat}` : ''} Для «выполнено» нужны все ${fieldIds.length} тестов батареи в плановую дату.`,
    });
  });

  return events.sort((a, b) =>
    a.date === b.date ? KIND_ORDER[a.kind] - KIND_ORDER[b.kind] : a.date.localeCompare(b.date),
  );
}

function readRows(storage: CombatTestBatteryStorage, key: string): unknown[] {
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Даты CMJ с измеримым значением — те же границы, что sanitizeEntries в intelligence-cmj (не свои пороги). */
function cmjMeasuredDates(rows: unknown[]): string[] {
  const out = new Set<string>();
  for (const row of rows) {
    const r = row as Record<string, unknown> | null;
    const date = typeof r?.date === 'string' ? String(r.date) : '';
    if (!isIsoDate(date)) continue;
    const height = Number(r?.heightCm);
    const power = Number(r?.powerW);
    const heightOk = Number.isFinite(height) && height > 0 && height < 150;
    const flightOk = jumpHeightCmFromFlight(r?.flightTimeMs as number) != null;
    const powerOk = Number.isFinite(power) && power > 0 && power < 5000;
    if (heightOk || flightOk || powerOk) out.add(date);
  }
  return [...out].sort();
}

function defaultStorage(): CombatTestBatteryStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Даты и состав фактов из существующих журналов для UI. Читает ровно три ключа:
 * `he_combat_grip_kg_v1`, `he_intelligence_cmj_v1`, `he_combat_tests_v1`.
 * Для хвата/поля хранится состав даты: одна рука или один тест — partial,
 * а не «выполнено». Битое/чужое хранилище → пустые списки.
 */
export function loadCombatTestBatteryFacts(storage?: CombatTestBatteryStorage): CombatTestBatteryFacts {
  const store = storage ?? defaultStorage();
  const empty: CombatTestBatteryFacts = {
    gripDates: [],
    cmjDates: [],
    fieldDates: [],
    gripHandsByDate: {},
    fieldTestIdsByDate: {},
  };
  if (!store) return empty;

  const grip = normalizeGrip(readRows(store, COMBAT_GRIP_KEY));
  const field = normalizeTests(readRows(store, COMBAT_TESTS_KEY));
  const gripHandsByDate: Record<string, GripHand[]> = {};
  for (const entry of grip) {
    const hands = gripHandsByDate[entry.date] || (gripHandsByDate[entry.date] = []);
    if (!hands.includes(entry.hand)) hands.push(entry.hand);
  }
  const fieldTestIdsByDate: Record<string, CombatTestId[]> = {};
  for (const entry of field) {
    const ids = fieldTestIdsByDate[entry.date] || (fieldTestIdsByDate[entry.date] = []);
    if (!ids.includes(entry.testId)) ids.push(entry.testId);
  }

  return {
    gripDates: [...new Set(grip.map((e) => e.date))],
    cmjDates: cmjMeasuredDates(readRows(store, CMJ_KEY)),
    fieldDates: [...new Set(field.map((e) => e.date))],
    gripHandsByDate,
    fieldTestIdsByDate,
  };
}
