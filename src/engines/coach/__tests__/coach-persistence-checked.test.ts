/**
 * coach-persistence-checked.test.ts — честные писатели состояния тренера.
 *
 * Проверяем обещания:
 *  • checked-писатель возвращает true только после успешной записи;
 *  • при QuotaExceededError/исключении возвращает false и НЕ портит прежнее значение;
 *  • даже если хранилище успело записать мусор перед исключением — старое значение
 *    восстанавливается;
 *  • старые обёртки не бросают исключений и продолжают работать.
 */
import { describe, expect, it } from 'vitest';
import {
  COACH_STORE_KEY,
  addCoachAthlete,
  emptyCoachState,
  readCoachState,
  serializeCoachState,
  setCoachEnabled,
  writeCoachState,
  writeCoachStateChecked,
} from '../coach-mode.engine';
import {
  COACH_ASSIGNMENTS_KEY,
  addCoachAssignment,
  emptyCoachAssignments,
  readCoachAssignments,
  serializeCoachAssignments,
  writeCoachAssignments,
  writeCoachAssignmentsChecked,
} from '../coach-assignment-library.engine';
import {
  COACH_PROGRAMS_KEY,
  addCoachProgram,
  emptyCoachPrograms,
  readCoachPrograms,
  serializeCoachPrograms,
  writeCoachPrograms,
  writeCoachProgramsChecked,
} from '../coach-program-library.engine';
import {
  COACH_LAB_ORDERS_KEY,
  addCoachLabOrder,
  emptyCoachLabOrders,
  readCoachLabOrders,
  serializeCoachLabOrders,
  writeCoachLabOrders,
  writeCoachLabOrdersChecked,
} from '../coach-lab-order.engine';

const NOW = '2026-11-05T10:00:00.000Z';

function makeStorage(
  seed: Record<string, string> = {},
  opts: {
    throwOn?: Set<string>;
    corruptOnceOn?: Set<string>;
    /** Номера вызовов getItem (с 1) по ключу, на которых чтение бросает. */
    getThrowOnCalls?: Record<string, number[]>;
    removeThrowOn?: Set<string>;
  } = {},
) {
  const map = new Map<string, string>(Object.entries(seed));
  const onceLeft = new Set(opts.corruptOnceOn ?? []);
  const getCalls: Record<string, number> = {};
  return {
    map,
    getItem: (k: string) => {
      getCalls[k] = (getCalls[k] ?? 0) + 1;
      if (opts.getThrowOnCalls?.[k]?.includes(getCalls[k])) throw new Error('Storage read failed');
      return map.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (opts.throwOn?.has(k)) throw new Error('QuotaExceededError');
      if (onceLeft.has(k)) {
        onceLeft.delete(k);
        // Хранилище «успело» записать, но потом сообщило об ошибке.
        map.set(k, v);
        throw new Error('QuotaExceededError');
      }
      map.set(k, v);
    },
    removeItem: (k: string) => {
      if (opts.removeThrowOn?.has(k)) throw new Error('Storage remove failed');
      map.delete(k);
    },
  };
}

interface PersistCase {
  key: string;
  raw: string;
  empty: unknown;
  write(storage: ReturnType<typeof makeStorage>, store: unknown): boolean;
}

type ReadPersistCase = PersistCase & { read: (raw: string) => unknown };

const state = () => {
  let s = setCoachEnabled(emptyCoachState(), true);
  s = addCoachAthlete(s, { name: 'Иван' }, { id: 'a1', now: NOW }).state;
  return s;
};

describe('writeCoachStateChecked', () => {
  it('обычная запись возвращает true и читается обратно', () => {
    const st = makeStorage();
    expect(writeCoachStateChecked(st, state())).toBe(true);
    expect(readCoachState(st).athletes[0].name).toBe('Иван');
  });

  it('квота: false, прежнее состояние не тронуто, событие не отправлено', () => {
    const old = state();
    const st = makeStorage({ [COACH_STORE_KEY]: serializeCoachState(old) }, { throwOn: new Set([COACH_STORE_KEY]) });
    let events = 0;
    const onMode = () => {
      events += 1;
    };
    window.addEventListener('he-coach-mode', onMode);
    try {
      const changed = { ...old, enabled: false, athletes: [] };
      expect(writeCoachStateChecked(st, changed)).toBe(false);
    } finally {
      window.removeEventListener('he-coach-mode', onMode);
    }
    expect(readCoachState(st)).toMatchObject({ enabled: true });
    expect(readCoachState(st).athletes).toHaveLength(1);
    expect(events).toBe(0);
  });

  it('частичная запись с исключением восстанавливает прежнее значение', () => {
    const old = state();
    const oldRaw = serializeCoachState(old);
    const st = makeStorage({ [COACH_STORE_KEY]: oldRaw }, { corruptOnceOn: new Set([COACH_STORE_KEY]) });
    expect(writeCoachStateChecked(st, { ...old, enabled: false, athletes: [] })).toBe(false);
    expect(st.map.get(COACH_STORE_KEY)).toBe(oldRaw);
    expect(readCoachState(st).athletes).toHaveLength(1);
  });

  it('без хранилища/с пустым — false, обёртка не бросает', () => {
    expect(writeCoachStateChecked(null, state())).toBe(false);
    expect(writeCoachStateChecked({}, state())).toBe(false);
    expect(() => writeCoachState(makeStorage({ throwOn: new Set([COACH_STORE_KEY]) } as never), state())).not.toThrow();
  });

  it('чтение при проверке бросило — false, прежнее состояние восстановлено, событие не отправлено', () => {
    const old = state();
    const oldRaw = serializeCoachState(old);
    const st = makeStorage({ [COACH_STORE_KEY]: oldRaw }, { getThrowOnCalls: { [COACH_STORE_KEY]: [2] } });
    let events = 0;
    const onMode = () => {
      events += 1;
    };
    window.addEventListener('he-coach-mode', onMode);
    try {
      expect(writeCoachStateChecked(st, { ...old, enabled: false, athletes: [] })).toBe(false);
    } finally {
      window.removeEventListener('he-coach-mode', onMode);
    }
    expect(st.map.get(COACH_STORE_KEY)).toBe(oldRaw);
    expect(readCoachState(st).athletes).toHaveLength(1);
    expect(events).toBe(0);
  });

  it('первое чтение бросило, запись упала — ключ снят best-effort, false', () => {
    const st = makeStorage(
      { [COACH_STORE_KEY]: serializeCoachState(state()) },
      { getThrowOnCalls: { [COACH_STORE_KEY]: [1] }, corruptOnceOn: new Set([COACH_STORE_KEY]) },
    );
    expect(writeCoachStateChecked(st, { ...state(), enabled: false, athletes: [] })).toBe(false);
    expect(st.map.has(COACH_STORE_KEY)).toBe(false);
  });

  it('откат не удался — false без исключения, состояние читается согласованно', () => {
    const st = makeStorage(
      { [COACH_STORE_KEY]: serializeCoachState(state()) },
      {
        getThrowOnCalls: { [COACH_STORE_KEY]: [1] },
        corruptOnceOn: new Set([COACH_STORE_KEY]),
        removeThrowOn: new Set([COACH_STORE_KEY]),
      },
    );
    let result = true;
    expect(() => {
      result = writeCoachStateChecked(st, { ...state(), enabled: false, athletes: [] });
    }).not.toThrow();
    expect(result).toBe(false);
    const readable = { getItem: (k: string) => st.map.get(k) ?? null };
    expect(readCoachState(readable)).toMatchObject({ enabled: false, athletes: [] });
  });

  it('без getItem проверить запись нечем — true не возвращается', () => {
    const map = new Map<string, string>();
    const writeOnly = {
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
    expect(writeCoachStateChecked(writeOnly, state())).toBe(false);
  });
});

describe('writeCoachAssignmentsChecked / writeCoachProgramsChecked / writeCoachLabOrdersChecked', () => {
  const assignmentStore = () => {
    const bundle = {
      app: 'bodybuildhealth',
      kind: 'coach-assignment',
      version: 1,
      assignmentKind: 'nutrition',
      createdAt: NOW,
      keys: { he_saved_nutrition_plans: '[{"id":1}]' },
    };
    return addCoachAssignment(emptyCoachAssignments(), { name: 'Рацион', bundle }, { id: 'as1', now: NOW }).store;
  };
  const programStore = () => {
    const bundle = {
      app: 'bodybuildhealth',
      kind: 'coach-program',
      version: 1,
      createdAt: NOW,
      keys: { he_pl_macro: '{"v":7}' },
    };
    return addCoachProgram(emptyCoachPrograms(), { name: 'База', bundle }, { id: 'p1', now: NOW }).store;
  };
  const labStore = () =>
    addCoachLabOrder(
      emptyCoachLabOrders(),
      { athleteId: 'a1', markers: [{ code: 'ALT', name: 'АЛТ' }], dueDate: '', comment: '' },
      { id: 'l1', now: NOW },
    ).store;

  it('назначения: квота → false, старая библиотека цела', () => {
    const old = assignmentStore();
    const raw = serializeCoachAssignments(old);
    const st = makeStorage({ [COACH_ASSIGNMENTS_KEY]: raw }, { throwOn: new Set([COACH_ASSIGNMENTS_KEY]) });
    expect(writeCoachAssignmentsChecked(st, emptyCoachAssignments())).toBe(false);
    expect(st.map.get(COACH_ASSIGNMENTS_KEY)).toBe(raw);
    expect(readCoachAssignments(st).items).toHaveLength(1);
    // старый void-писатель не бросает
    expect(() => writeCoachAssignments(st, emptyCoachAssignments())).not.toThrow();
  });

  it('программы: квота → false, прежняя библиотека цела', () => {
    const old = programStore();
    const raw = serializeCoachPrograms(old);
    const st = makeStorage({ [COACH_PROGRAMS_KEY]: raw }, { throwOn: new Set([COACH_PROGRAMS_KEY]) });
    expect(writeCoachProgramsChecked(st, emptyCoachPrograms())).toBe(false);
    expect(st.map.get(COACH_PROGRAMS_KEY)).toBe(raw);
    expect(readCoachPrograms(st).items).toHaveLength(1);
    expect(() => writeCoachPrograms(st, emptyCoachPrograms())).not.toThrow();
  });

  it('назначения анализов: квота → false, прежние назначения целы', () => {
    const old = labStore();
    const raw = serializeCoachLabOrders(old);
    const st = makeStorage({ [COACH_LAB_ORDERS_KEY]: raw }, { throwOn: new Set([COACH_LAB_ORDERS_KEY]) });
    expect(writeCoachLabOrdersChecked(st, emptyCoachLabOrders())).toBe(false);
    expect(st.map.get(COACH_LAB_ORDERS_KEY)).toBe(raw);
    expect(readCoachLabOrders(st).items).toHaveLength(1);
    expect(() => writeCoachLabOrders(st, emptyCoachLabOrders())).not.toThrow();
  });

  it('частичная запись с исключением откатывает библиотеки', () => {
    const oldAs = assignmentStore();
    const rawAs = serializeCoachAssignments(oldAs);
    const stAs = makeStorage({ [COACH_ASSIGNMENTS_KEY]: rawAs }, { corruptOnceOn: new Set([COACH_ASSIGNMENTS_KEY]) });
    expect(writeCoachAssignmentsChecked(stAs, emptyCoachAssignments())).toBe(false);
    expect(stAs.map.get(COACH_ASSIGNMENTS_KEY)).toBe(rawAs);

    const oldPr = programStore();
    const rawPr = serializeCoachPrograms(oldPr);
    const stPr = makeStorage({ [COACH_PROGRAMS_KEY]: rawPr }, { corruptOnceOn: new Set([COACH_PROGRAMS_KEY]) });
    expect(writeCoachProgramsChecked(stPr, emptyCoachPrograms())).toBe(false);
    expect(stPr.map.get(COACH_PROGRAMS_KEY)).toBe(rawPr);

    const oldLo = labStore();
    const rawLo = serializeCoachLabOrders(oldLo);
    const stLo = makeStorage({ [COACH_LAB_ORDERS_KEY]: rawLo }, { corruptOnceOn: new Set([COACH_LAB_ORDERS_KEY]) });
    expect(writeCoachLabOrdersChecked(stLo, emptyCoachLabOrders())).toBe(false);
    expect(stLo.map.get(COACH_LAB_ORDERS_KEY)).toBe(rawLo);
  });

  it('успешная запись возвращает true', () => {
    expect(writeCoachAssignmentsChecked(makeStorage(), assignmentStore())).toBe(true);
    expect(writeCoachProgramsChecked(makeStorage(), programStore())).toBe(true);
    expect(writeCoachLabOrdersChecked(makeStorage(), labStore())).toBe(true);
  });

  it('брошенное чтение при проверке — false, прежние библиотеки целы', () => {
    const cases: PersistCase[] = [
      {
        key: COACH_ASSIGNMENTS_KEY,
        raw: serializeCoachAssignments(assignmentStore()),
        empty: emptyCoachAssignments(),
        write: (st: ReturnType<typeof makeStorage>, store: ReturnType<typeof emptyCoachAssignments>) =>
          writeCoachAssignmentsChecked(st, store),
      },
      {
        key: COACH_PROGRAMS_KEY,
        raw: serializeCoachPrograms(programStore()),
        empty: emptyCoachPrograms(),
        write: (st: ReturnType<typeof makeStorage>, store: ReturnType<typeof emptyCoachPrograms>) =>
          writeCoachProgramsChecked(st, store as Parameters<typeof writeCoachProgramsChecked>[1]),
      },
      {
        key: COACH_LAB_ORDERS_KEY,
        raw: serializeCoachLabOrders(labStore()),
        empty: emptyCoachLabOrders(),
        write: (st: ReturnType<typeof makeStorage>, store: ReturnType<typeof emptyCoachLabOrders>) =>
          writeCoachLabOrdersChecked(st, store),
      },
    ];
    for (const c of cases) {
      const st = makeStorage({ [c.key]: c.raw }, { getThrowOnCalls: { [c.key]: [2] } });
      expect(c.write(st, c.empty)).toBe(false);
      expect(st.map.get(c.key)).toBe(c.raw);
    }
  });

  it('первое чтение и запись упали у библиотек — ключи сняты best-effort', () => {
    const cases: PersistCase[] = [
      {
        key: COACH_ASSIGNMENTS_KEY,
        raw: serializeCoachAssignments(assignmentStore()),
        empty: emptyCoachAssignments(),
        write: (st: ReturnType<typeof makeStorage>, store: ReturnType<typeof emptyCoachAssignments>) =>
          writeCoachAssignmentsChecked(st, store),
      },
      {
        key: COACH_PROGRAMS_KEY,
        raw: serializeCoachPrograms(programStore()),
        empty: emptyCoachPrograms(),
        write: (st: ReturnType<typeof makeStorage>, store: ReturnType<typeof emptyCoachPrograms>) =>
          writeCoachProgramsChecked(st, store as Parameters<typeof writeCoachProgramsChecked>[1]),
      },
      {
        key: COACH_LAB_ORDERS_KEY,
        raw: serializeCoachLabOrders(labStore()),
        empty: emptyCoachLabOrders(),
        write: (st: ReturnType<typeof makeStorage>, store: ReturnType<typeof emptyCoachLabOrders>) =>
          writeCoachLabOrdersChecked(st, store),
      },
    ];
    for (const c of cases) {
      const st = makeStorage(
        { [c.key]: c.raw },
        { getThrowOnCalls: { [c.key]: [1] }, corruptOnceOn: new Set([c.key]) },
      );
      expect(c.write(st, c.empty)).toBe(false);
      expect(st.map.has(c.key)).toBe(false);
    }
  });

  it('откат библиотек не удался — false без исключения, данные читаются согласованно', () => {
    const cases: ReadPersistCase[] = [
      {
        key: COACH_ASSIGNMENTS_KEY,
        raw: serializeCoachAssignments(assignmentStore()),
        empty: emptyCoachAssignments(),
        write: (st: ReturnType<typeof makeStorage>, store: ReturnType<typeof emptyCoachAssignments>) =>
          writeCoachAssignmentsChecked(st, store),
        read: (raw: string) => readCoachAssignments({ getItem: () => raw }).items,
      },
      {
        key: COACH_PROGRAMS_KEY,
        raw: serializeCoachPrograms(programStore()),
        empty: emptyCoachPrograms(),
        write: (st: ReturnType<typeof makeStorage>, store: ReturnType<typeof emptyCoachPrograms>) =>
          writeCoachProgramsChecked(st, store as Parameters<typeof writeCoachProgramsChecked>[1]),
        read: (raw: string) => readCoachPrograms({ getItem: () => raw }).items,
      },
      {
        key: COACH_LAB_ORDERS_KEY,
        raw: serializeCoachLabOrders(labStore()),
        empty: emptyCoachLabOrders(),
        write: (st: ReturnType<typeof makeStorage>, store: ReturnType<typeof emptyCoachLabOrders>) =>
          writeCoachLabOrdersChecked(st, store),
        read: (raw: string) => readCoachLabOrders({ getItem: () => raw }).items,
      },
    ];
    for (const c of cases) {
      const st = makeStorage(
        { [c.key]: c.raw },
        {
          getThrowOnCalls: { [c.key]: [1] },
          corruptOnceOn: new Set([c.key]),
          removeThrowOn: new Set([c.key]),
        },
      );
      let result = true;
      expect(() => {
        result = c.write(st, c.empty);
      }).not.toThrow();
      expect(result).toBe(false);
      // Частичная запись осталась (откат не удался), но читается как валидное хранилище.
      const kept = st.map.get(c.key);
      expect(kept).toBeTruthy();
      expect(c.read(kept!)).toEqual([]);
    }
  });
});
