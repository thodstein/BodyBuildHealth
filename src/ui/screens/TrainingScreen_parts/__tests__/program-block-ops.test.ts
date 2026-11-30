/**
 * program-block-ops.test.ts — чистые операции копирования блоков/сессий/недель.
 *
 * Ключевой контракт: при копировании id пересоздаются, а `supersetWith` переназначается
 * на нового партнёра — иначе копия ссылается на блок оригинала (SUPERSET_ORPHAN).
 * Тесты без RTL: только чистые функции.
 */
import { describe, it, expect } from 'vitest';
import {
  applySupersetPartners,
  cloneBlocksWithNewIds,
  cloneSessionDeep,
  cloneWeekDeep,
  copySessionToWeek,
  instantiatePastedBlock,
  MAX_SESSIONS_PER_WEEK,
  supersetPartnersFor,
} from '../program-block-ops';
import type { UserBlock, UserSession, UserSet, UserWeek } from '../../../../engines/user-program/user-program.types';

function makeSets(overrides: Partial<UserSet> = {}): UserSet[] {
  return [
    { reps: 8, rir: 2, weight: 100, restSec: 120, ...overrides },
    { reps: 6, rir: 1, weight: 110, restSec: 150 },
  ];
}

function makeBlock(id: string, overrides: Partial<UserBlock> = {}): UserBlock {
  return {
    id,
    type: 'compound',
    exerciseName: 'Жим штанги лёжа',
    muscle: 'chest',
    role: 'primary',
    sets: makeSets(),
    ...overrides,
  };
}

function makeSession(overrides: Partial<UserSession> = {}): UserSession {
  return {
    id: 'ses_1',
    name: 'День 1',
    focus: 'грудь',
    blocks: [makeBlock('blk_a')],
    ...overrides,
  };
}

describe('cloneBlocksWithNewIds', () => {
  it('даёт новые id и переназначает суперсет внутри массива на новые id', () => {
    const a = makeBlock('blk_a', { supersetWith: 'blk_b', supersetKind: 'superset' });
    const b = makeBlock('blk_b', {
      exerciseName: 'Тяга в наклоне',
      muscle: 'back',
      supersetWith: 'blk_a',
      supersetKind: 'superset',
    });

    const [copyA, copyB] = cloneBlocksWithNewIds([a, b]);

    expect(copyA.id).not.toBe('blk_a');
    expect(copyB.id).not.toBe('blk_b');
    expect(copyA.id).not.toBe(copyB.id);
    // Ссылки — на новые id копий, не на id оригинала
    expect(copyA.supersetWith).toBe(copyB.id);
    expect(copyB.supersetWith).toBe(copyA.id);
    expect(copyA.supersetKind).toBe('superset');
    // sets — глубокая копия
    expect(copyA.sets).not.toBe(a.sets);
    expect(copyA.sets[0]).not.toBe(a.sets[0]);
    expect(copyA.sets[0].weight).toBe(100);
  });

  it('снимает supersetWith/supersetKind, если партнёра нет в массиве', () => {
    const orphan = makeBlock('blk_a', { supersetWith: 'blk_from_other_day', supersetKind: 'giant' });

    const [copy] = cloneBlocksWithNewIds([orphan]);

    expect(copy.id).not.toBe('blk_a');
    expect(copy.supersetWith).toBeUndefined();
    expect(copy.supersetKind).toBeUndefined();
    expect('supersetWith' in copy).toBe(false);
  });
});

describe('cloneSessionDeep', () => {
  it('сохраняет все поля сессии, новый id и блоки с новыми id', () => {
    const session = makeSession({
      dayOfWeek: 2,
      phaseOverride: 'intensification',
      character: 'тяж',
      warmup: '5 мин велотренажёр',
      cooldown: 'растяжка 5 мин',
      estimatedMin: 65,
      note: 'колено — без боли',
      armMetadata: { grip: 'close' },
    });

    const copy = cloneSessionDeep(session);

    expect(copy.id).not.toBe(session.id);
    expect(copy.name).toBe('День 1');
    expect(copy.focus).toBe('грудь');
    expect(copy.dayOfWeek).toBe(2);
    expect(copy.phaseOverride).toBe('intensification');
    expect(copy.character).toBe('тяж');
    expect(copy.warmup).toBe('5 мин велотренажёр');
    expect(copy.cooldown).toBe('растяжка 5 мин');
    expect(copy.estimatedMin).toBe(65);
    expect(copy.note).toBe('колено — без боли');
    expect(copy.armMetadata).toEqual({ grip: 'close' });
    expect(copy.blocks).not.toBe(session.blocks);
    expect(copy.blocks[0].id).not.toBe(session.blocks[0].id);
    expect(copy.blocks[0].sets[0]).not.toBe(session.blocks[0].sets[0]);
  });

  it('применяет patch последним', () => {
    const session = makeSession({ dayOfWeek: 0 });
    const copy = cloneSessionDeep(session, { name: 'День 1 (копия)', dayOfWeek: 4 });

    expect(copy.name).toBe('День 1 (копия)');
    expect(copy.dayOfWeek).toBe(4);
    expect(copy.id).not.toBe(session.id);
  });
});

describe('cloneWeekDeep', () => {
  it('масштабирует вес на 2.5%, не трогает 0/undefined и сохраняет note/суперсет', () => {
    const week: UserWeek = {
      week: 2,
      phase: 'accumulation',
      deload: false,
      note: 'объёмная неделя',
      armMetadata: { block: 'A' },
      sessions: [
        makeSession({
          blocks: [
            makeBlock('blk_a', {
              supersetWith: 'blk_b',
              supersetKind: 'superset',
              sets: [
                { reps: 8, rir: 2, weight: 100 },
                { reps: 8, rir: 2, weight: 0 },
                { reps: 10, rir: 2 },
              ],
            }),
            makeBlock('blk_b', {
              exerciseName: 'Тяга в наклоне',
              muscle: 'back',
              supersetWith: 'blk_a',
              supersetKind: 'superset',
              sets: [{ reps: 10, rir: 2, weight: 60 }],
            }),
          ],
        }),
      ],
    };

    const copy = cloneWeekDeep(week, { weekNumber: 5, weightFactor: 1.025 });

    expect(copy.week).toBe(5);
    expect(copy.phase).toBe('accumulation');
    expect(copy.deload).toBe(false);
    expect(copy.note).toBe('объёмная неделя');
    expect(copy.armMetadata).toEqual({ block: 'A' });
    expect(copy.sessions[0].id).not.toBe(week.sessions[0].id);

    const [set1, set2, set3] = copy.sessions[0].blocks[0].sets;
    expect(set1.weight).toBe(102.5); // 100 × 1.025 = 102.5
    expect(set2.weight).toBe(0);
    expect(set3.weight).toBeUndefined();
    expect(copy.sessions[0].blocks[1].sets[0].weight).toBe(62.5); // 60 × 1.025 = 61.5 → округление до блина 2.5 = 62.5

    // Суперсет внутри сессии остаётся связным, но на новых id
    const [copyA, copyB] = copy.sessions[0].blocks;
    expect(copyA.supersetWith).toBe(copyB.id);
    expect(copyB.supersetWith).toBe(copyA.id);
    expect(copyA.supersetWith).not.toBe('blk_b');
  });

  it('без weightFactor веса не меняются', () => {
    const week: UserWeek = {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [makeSession({ blocks: [makeBlock('blk_a', { sets: [{ reps: 5, rir: 2, weight: 82.5 }] })] })],
    };
    const copy = cloneWeekDeep(week, { weekNumber: 1 });
    expect(copy.sessions[0].blocks[0].sets[0].weight).toBe(82.5);
  });
});

describe('instantiatePastedBlock', () => {
  it('даёт новые id блока и сетов и снимает суперсет', () => {
    const src = makeBlock('blk_src', {
      supersetWith: 'blk_partner',
      supersetKind: 'pre_exhaust',
      note: 'из другого дня',
    });

    const pasted = instantiatePastedBlock(src);

    expect(pasted.id).not.toBe('blk_src');
    expect(pasted.supersetWith).toBeUndefined();
    expect(pasted.supersetKind).toBeUndefined();
    expect(pasted.note).toBe('из другого дня');
    expect(pasted.sets).not.toBe(src.sets);
    expect(pasted.sets[0]).not.toBe(src.sets[0]);
    expect(pasted.sets[0].reps).toBe(8);
  });
});

describe('supersetPartnersFor', () => {
  it('два блока — взаимная пара', () => {
    const partners = supersetPartnersFor(['a', 'b']);
    expect(partners.get('a')).toBe('b');
    expect(partners.get('b')).toBe('a');
  });

  it('три блока — цепочка с взаимным хвостом, без кольца', () => {
    const partners = supersetPartnersFor(['a', 'b', 'c']);
    expect(partners.get('a')).toBe('b');
    expect(partners.get('b')).toBe('c');
    expect(partners.get('c')).toBe('b'); // хвост взаимный
    // Кольца нет: из a обход a→b→c→b упирается в уже виденный b, а не возвращается в a.
    expect(partners.get('c')).not.toBe('a');
  });

  it('меньше двух блоков — пустая карта', () => {
    expect(supersetPartnersFor([]).size).toBe(0);
    expect(supersetPartnersFor(['a']).size).toBe(0);
  });
});

describe('applySupersetPartners', () => {
  it('связывает участников и снимает устаревшую ссылку у блока вне связки', () => {
    // Была пара x↔a; теперь пользователь связывает a с b.
    const x = makeBlock('x', { supersetWith: 'a', supersetKind: 'superset' });
    const a = makeBlock('a', { supersetWith: 'x', supersetKind: 'superset' });
    const b = makeBlock('b', { exerciseName: 'Тяга', muscle: 'back' });

    const out = applySupersetPartners([x, a, b], supersetPartnersFor(['a', 'b']), 'superset');
    const [ox, oa, ob] = out;

    // Новая пара a↔b
    expect(oa.supersetWith).toBe('b');
    expect(ob.supersetWith).toBe('a');
    expect(oa.supersetKind).toBe('superset');
    // Старая односторонняя ссылка x→a снята: висячих связей не остаётся
    expect(ox.supersetWith).toBeUndefined();
    expect('supersetWith' in ox).toBe(false);
  });

  it('не трогает блоки, не связанные с участниками', () => {
    const p = makeBlock('p', { supersetWith: 'q', supersetKind: 'giant' });
    const q = makeBlock('q', { supersetWith: 'p', supersetKind: 'giant' });
    const a = makeBlock('a');
    const b = makeBlock('b');

    const out = applySupersetPartners([p, q, a, b], supersetPartnersFor(['a', 'b']), 'superset');

    expect(out[0]).toBe(p);
    expect(out[1]).toBe(q);
    expect(out[2].supersetWith).toBe('b');
  });
});

describe('copySessionToWeek', () => {
  function week(weekNumber: number, sessions: UserSession[], deload = false): UserWeek {
    return { week: weekNumber, phase: 'accumulation', deload, sessions };
  }

  it('добавляет копию в конец целевой недели с новыми id и свободным днём', () => {
    const src = makeSession({ id: 'ses_a', dayOfWeek: 0 });
    const target = makeSession({ id: 'ses_b', name: 'День 2', dayOfWeek: 0 });
    const weeks = [week(1, [src]), week(2, [target])];

    const out = copySessionToWeek(weeks, 0, 0, 1);

    expect(out).not.toBe(weeks);
    expect(out[0].sessions).toHaveLength(1); // источник не тронут
    expect(out[1].sessions).toHaveLength(2);
    const copy = out[1].sessions[1];
    expect(copy.id).not.toBe('ses_a');
    expect(copy.name).toBe('День 1 (копия)');
    expect(copy.blocks[0].id).not.toBe('blk_a');
    // Первый свободный день целевой недели: 0 занят → 2 (канон Пн→Ср→Пт…).
    expect(copy.dayOfWeek).toBe(2);
  });

  it('переназначает supersetWith на новые id внутри копии', () => {
    const a = makeBlock('a', { supersetWith: 'b', supersetKind: 'superset' });
    const b = makeBlock('b', { supersetWith: 'a', supersetKind: 'superset' });
    const weeks = [week(1, [makeSession({ blocks: [a, b] })]), week(2, [])];

    const copy = copySessionToWeek(weeks, 0, 0, 1)[1].sessions[0];
    const [ca, cb] = copy.blocks;

    expect(ca.supersetWith).toBe(cb.id);
    expect(cb.supersetWith).toBe(ca.id);
    expect(ca.supersetWith).not.toBe('b');
  });

  it('не мутирует исходные недели', () => {
    const weeks = [week(1, [makeSession()]), week(2, [])];
    const snapshot = JSON.stringify(weeks);

    copySessionToWeek(weeks, 0, 0, 1);

    expect(JSON.stringify(weeks)).toBe(snapshot);
  });

  it('та же неделя или невалидный индекс — без изменений (тот же массив)', () => {
    const weeks = [week(1, [makeSession()]), week(2, [])];

    expect(copySessionToWeek(weeks, 0, 0, 0)).toBe(weeks);
    expect(copySessionToWeek(weeks, 0, 5, 1)).toBe(weeks);
    expect(copySessionToWeek(weeks, 9, 0, 1)).toBe(weeks);
    expect(copySessionToWeek(weeks, 0, 0, 9)).toBe(weeks);
  });

  it(`в целевой неделе ${MAX_SESSIONS_PER_WEEK} дней — no-op (лимит дней)`, () => {
    const full = Array.from({ length: MAX_SESSIONS_PER_WEEK }, (_, i) =>
      makeSession({ id: 'full_' + i, dayOfWeek: i }),
    );
    const weeks = [week(1, [makeSession()]), week(2, full)];

    expect(copySessionToWeek(weeks, 0, 0, 1)).toBe(weeks);
  });
});

describe('cloneBlocksWithNewIds — независимые метаданные', () => {
  it('warmupSets/repsRange/armMetadata копируются, а не разделяются с оригиналом', () => {
    const block = makeBlock('a', {
      warmupSets: [{ load: 60, reps: 10 }],
      repsRange: [6, 8],
      armMetadata: { angleClass: 'incline' },
    });

    const [copy] = cloneBlocksWithNewIds([block]);

    expect(copy.warmupSets).not.toBe(block.warmupSets);
    expect(copy.warmupSets?.[0]).not.toBe(block.warmupSets?.[0]);
    expect(copy.repsRange).not.toBe(block.repsRange);
    expect(copy.repsRange).toEqual([6, 8]);
    expect(copy.armMetadata).not.toBe(block.armMetadata);
    expect(copy.armMetadata).toEqual({ angleClass: 'incline' });
  });
});
