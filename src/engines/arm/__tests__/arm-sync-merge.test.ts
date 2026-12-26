import { describe, expect, it } from 'vitest';
import {
  ARM_SYNC_ENTITY_KINDS,
  ARM_SYNC_HEALTH_KINDS,
  ARM_SYNC_KIND_LABELS,
  ARM_SYNC_MAX_ENTITIES_PER_KIND,
  mergeArmSync,
  mergeArmSyncByKind,
  mergeArmSyncState,
  summarizeArmSyncMerge,
  type ArmSyncEnvelope,
  type ArmSyncMergeResult,
  type ArmSyncStateLike,
} from '../arm-sync-merge.engine';

function env(
  id: string,
  updatedAtIso: string,
  payload: unknown = { v: id },
  extra: Partial<ArmSyncEnvelope> = {},
): ArmSyncEnvelope {
  return { id, updatedAtIso, payload, ...extra };
}

describe('ARM P2-1 arm-sync-merge: базовый entity-level merge', () => {
  it('local-only / remote-only / identical считаются и не дают конфликтов', () => {
    const shared = env('shared', '2026-01-02T00:00:00Z', { n: 1 });
    const res = mergeArmSync({
      local: [env('local-1', '2026-01-01T00:00:00Z'), shared],
      remote: [env('remote-1', '2026-01-03T00:00:00Z'), shared],
      kind: 'plan',
    });
    expect(res.merged.map((e) => e.id)).toEqual(['local-1', 'remote-1', 'shared']);
    expect(res.stats).toEqual({
      localOnly: 1,
      remoteOnly: 1,
      identical: 1,
      localWins: 0,
      remoteWins: 0,
      tombstones: 0,
      tiesBroken: 0,
    });
    expect(res.conflicts).toEqual([]);
    expect(res.warnings).toEqual([]);
  });

  it('LWW: локальная запись новее — побеждает с конфликтом local', () => {
    const res = mergeArmSync({
      local: [env('ann_1', '2026-01-02T12:00:00Z', { text: 'новая' })],
      remote: [env('ann_1', '2026-01-01T12:00:00Z', { text: 'старая' })],
      kind: 'annotation',
    });
    expect(res.merged).toHaveLength(1);
    expect(res.merged[0].payload).toEqual({ text: 'новая' });
    expect(res.stats.localWins).toBe(1);
    expect(res.stats.remoteWins).toBe(0);
    expect(res.stats.tiesBroken).toBe(0);
    expect(res.conflicts).toEqual([
      {
        id: 'ann_1',
        kind: 'annotation',
        localUpdatedAtIso: '2026-01-02T12:00:00Z',
        remoteUpdatedAtIso: '2026-01-01T12:00:00Z',
        resolution: 'local',
        reason: expect.stringContaining('updatedAtIso'),
      },
    ]);
  });

  it('LWW: удалённая запись новее — побеждает с конфликтом remote', () => {
    const res = mergeArmSync({
      local: [env('p1', '2026-01-01T00:00:00Z', { v: 1 })],
      remote: [env('p1', '2026-01-03T00:00:00Z', { v: 3 })],
      kind: 'plan',
    });
    expect(res.merged[0].payload).toEqual({ v: 3 });
    expect(res.stats.remoteWins).toBe(1);
    expect(res.stats.localWins).toBe(0);
    expect(res.conflicts[0].resolution).toBe('remote');
  });

  it('сравнение времени учитывает смещение часового пояса, а не строку', () => {
    // 12:30+03:00 = 09:30Z, это раньше 10:00Z, хотя строка локально «больше».
    const res = mergeArmSync({
      local: [env('t', '2026-01-01T12:30:00+03:00', { from: 'local' })],
      remote: [env('t', '2026-01-01T10:00:00Z', { from: 'remote' })],
      kind: 'plan',
    });
    expect(res.merged[0].payload).toEqual({ from: 'remote' });
    expect(res.stats.remoteWins).toBe(1);
    expect(res.stats.tiesBroken).toBe(0);
  });

  it('равное время: tie-break по deviceId лексикографически и симметрично', () => {
    const a = env('x', '2026-03-01T12:00:00Z', { from: 'a' }, { deviceId: 'dev-a' });
    const b = env('x', '2026-03-01T12:00:00Z', { from: 'b' }, { deviceId: 'dev-b' });
    const ab = mergeArmSync({ local: [a], remote: [b], kind: 'variant' });
    const ba = mergeArmSync({ local: [b], remote: [a], kind: 'variant' });
    expect(ab.merged).toEqual(ba.merged);
    expect(ab.merged[0].deviceId).toBe('dev-b');
    expect(ab.merged[0].payload).toEqual({ from: 'b' });
    expect(ab.stats.tiesBroken).toBe(1);
    expect(ab.stats.remoteWins).toBe(1);
    expect(ab.conflicts[0].resolution).toBe('remote');
    expect(ba.stats.localWins).toBe(1);
    expect(ba.conflicts[0].resolution).toBe('local');
  });

  it('равное время без deviceId: tie-break по стабильному serialized payload', () => {
    const a = env('x', '2026-03-01T12:00:00Z', { v: 'aaa' });
    const b = env('x', '2026-03-01T12:00:00Z', { v: 'zzz' });
    const ab = mergeArmSync({ local: [a], remote: [b], kind: 'plan' });
    const ba = mergeArmSync({ local: [b], remote: [a], kind: 'plan' });
    expect(ab.merged).toEqual(ba.merged);
    expect(ab.merged[0].payload).toEqual({ v: 'zzz' });
    expect(ab.stats.tiesBroken).toBe(1);
    expect(ab.conflicts[0].reason).toContain('payload');
  });

  it('порядок ключей payload не считается различием (стабильная сериализация)', () => {
    const res = mergeArmSync({
      local: [env('x', '2026-03-01T12:00:00Z', { b: 1, a: 2 })],
      remote: [env('x', '2026-03-01T12:00:00Z', { a: 2, b: 1 })],
      kind: 'plan',
    });
    expect(res.stats.identical).toBe(1);
    expect(res.conflicts).toEqual([]);
    expect(res.warnings).toEqual([]);
  });

  it('localDeviceId используется как deviceId-фолбэк для локальной стороны в tie-break', () => {
    const local = env('x', '2026-03-01T12:00:00Z', { from: 'local' });
    const remote = env('x', '2026-03-01T12:00:00Z', { from: 'remote' }, { deviceId: 'dev-a' });
    const without = mergeArmSync({ local: [local], remote: [remote], kind: 'plan' });
    expect(without.merged[0].payload).toEqual({ from: 'remote' });
    const withLocalId = mergeArmSyncByKind('plan', [local], [remote], { localDeviceId: 'dev-z' });
    expect(withLocalId.merged[0].payload).toEqual({ from: 'local' });
    expect(withLocalId.conflicts[0].resolution).toBe('local');
    expect(withLocalId.stats.tiesBroken).toBe(1);
  });
});

describe('ARM P2-1 arm-sync-merge: tombstone-семантика', () => {
  it('tombstone новее удаляет живую сущность (payload очищается, могила остаётся)', () => {
    const res = mergeArmSync({
      local: [env('c1', '2026-01-01T00:00:00Z', { week: 1, secret: 'health' })],
      remote: [
        env(
          'c1',
          '2026-01-02T00:00:00Z',
          { week: 1, secret: 'health' },
          { deletedAtIso: '2026-01-02T00:00:00Z', deleted: true },
        ),
      ],
      kind: 'checkin',
      healthConsent: true,
    });
    expect(res.merged).toHaveLength(1);
    expect(res.merged[0].deleted).toBe(true);
    expect(res.merged[0].deletedAtIso).toBe('2026-01-02T00:00:00Z');
    expect(res.merged[0].payload).toBeNull();
    expect(res.stats.tombstones).toBe(1);
    expect(res.stats.remoteWins).toBe(1);
    expect(res.conflicts[0].resolution).toBe('removed');
    expect(JSON.stringify(res.merged)).not.toContain('health');
  });

  it('tombstone с deleted: true и более новым updatedAtIso тоже удаляет', () => {
    const res = mergeArmSync({
      local: [env('a1', '2026-01-01T00:00:00Z', { text: 'заметка' })],
      remote: [env('a1', '2026-01-05T00:00:00Z', null, { deleted: true })],
      kind: 'annotation',
    });
    expect(res.merged[0].deleted).toBe(true);
    expect(res.merged[0].payload).toBeNull();
    expect(res.stats.remoteWins).toBe(1);
    expect(res.conflicts[0].resolution).toBe('removed');
  });

  it('старый tombstone не удаляет более новую живую запись', () => {
    const res = mergeArmSync({
      local: [env('p1', '2026-01-01T00:00:00Z', { v: 1 }, { deletedAtIso: '2026-01-01T00:00:00Z' })],
      remote: [env('p1', '2026-01-03T00:00:00Z', { v: 3 })],
      kind: 'plan',
    });
    expect(res.merged[0].deleted).toBeUndefined();
    expect(res.merged[0].payload).toEqual({ v: 3 });
    expect(res.stats.tombstones).toBe(0);
    expect(res.stats.remoteWins).toBe(1);
    expect(res.conflicts[0].resolution).toBe('remote');
    expect(res.conflicts[0].reason).toContain('надгробие');
  });

  it('при полном равенстве времени/device/payload могила приоритетнее живой записи', () => {
    const live = env('x', '2026-02-01T00:00:00Z', null, { deviceId: 'd1' });
    const tomb = env('x', '2026-02-01T00:00:00Z', null, {
      deviceId: 'd1',
      deleted: true,
      deletedAtIso: '2026-02-01T00:00:00Z',
    });
    const res = mergeArmSync({ local: [live], remote: [tomb], kind: 'plan' });
    expect(res.merged[0].deleted).toBe(true);
    expect(res.conflicts[0].resolution).toBe('removed');
    expect(res.stats.tiesBroken).toBe(1);
  });
});

describe('ARM P2-1 arm-sync-merge: некорректные timestamps', () => {
  it('невалидный локальный timestamp проигрывает валидному удалённому + warning', () => {
    const res = mergeArmSync({
      local: [env('x', 'не-дата', { from: 'local' })],
      remote: [env('x', '2026-01-01T00:00:00Z', { from: 'remote' })],
      kind: 'plan',
    });
    expect(res.merged[0].payload).toEqual({ from: 'remote' });
    expect(res.stats.remoteWins).toBe(1);
    expect(res.stats.tiesBroken).toBe(0);
    expect(res.warnings.join(' ')).toContain('некорректный updatedAtIso');
  });

  it('невалидный удалённый timestamp проигрывает валидному локальному + warning', () => {
    const res = mergeArmSync({
      local: [env('x', '2026-01-01T00:00:00Z', { from: 'local' })],
      remote: [env('x', '2026-02-30T10:00:00Z', { from: 'remote' })],
      kind: 'plan',
    });
    expect(res.merged[0].payload).toEqual({ from: 'local' });
    expect(res.stats.localWins).toBe(1);
    expect(res.stats.tiesBroken).toBe(0);
    expect(res.warnings.join(' ')).toContain('некорректный updatedAtIso');
  });

  it('оба timestamp невалидны: безопасный детерминированный выбор + warning + симметрия', () => {
    const a = env('x', 'bad-a', { from: 'a' });
    const b = env('x', 'bad-b', { from: 'b' });
    const ab = mergeArmSync({ local: [a], remote: [b], kind: 'plan' });
    const ba = mergeArmSync({ local: [b], remote: [a], kind: 'plan' });
    expect(ab.merged).toEqual(ba.merged);
    expect(ab.merged).toHaveLength(1);
    expect(ab.stats.tiesBroken).toBe(1);
    expect(ab.warnings.filter((w) => w.includes('некорректный updatedAtIso')).length).toBe(2);
  });

  it('local-only запись с невалидным timestamp не теряется, но даёт warning', () => {
    const res = mergeArmSync({
      local: [env('only', 'not-iso', { keep: true })],
      remote: [],
      kind: 'variant',
    });
    expect(res.merged).toHaveLength(1);
    expect(res.merged[0].payload).toEqual({ keep: true });
    expect(res.stats.localOnly).toBe(1);
    expect(res.warnings.join(' ')).toContain('некорректный updatedAtIso');
  });
});

describe('ARM P2-1 arm-sync-merge: дубли, proto-scrub, caps', () => {
  it('дубли id внутри одной стороны схлопываются детерминированно с warning', () => {
    const res = mergeArmSync({
      local: [
        env('dup', '2026-01-01T00:00:00Z', { v: 1 }),
        env('dup', '2026-01-03T00:00:00Z', { v: 3 }),
        env('dup', '2026-01-02T00:00:00Z', { v: 2 }),
      ],
      remote: [],
      kind: 'plan',
    });
    expect(res.merged).toHaveLength(1);
    expect(res.merged[0].payload).toEqual({ v: 3 });
    expect(res.stats.localOnly).toBe(1);
    expect(res.warnings.some((w) => w.includes('Дубль id «dup»'))).toBe(true);
  });

  it('записи без id и не-объекты отбрасываются с warning', () => {
    const res = mergeArmSync({
      local: [
        env('ok', '2026-01-01T00:00:00Z', { v: 1 }),
        env('   ', '2026-01-01T00:00:00Z', { v: 2 }),
        { updatedAtIso: '2026-01-01T00:00:00Z', payload: { v: 3 } } as unknown as ArmSyncEnvelope,
        null as unknown as ArmSyncEnvelope,
        'строка' as unknown as ArmSyncEnvelope,
      ],
      remote: [],
      kind: 'variant',
    });
    expect(res.merged.map((e) => e.id)).toEqual(['ok']);
    expect(res.warnings.some((w) => w.includes('отсутствует id'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('ожидался объект'))).toBe(true);
  });

  it('proto-scrub: __proto__/constructor/prototype удаляются из payload и id', () => {
    const rawPayload = JSON.parse(
      '{"safe":1,"__proto__":{"polluted":true},"constructor":{"x":1},"prototype":"p","nested":{"ok":true,"prototype":"drop"}}',
    );
    const res = mergeArmSync({
      local: [
        env('clean', '2026-01-01T00:00:00Z', rawPayload),
        env('__proto__', '2026-01-01T00:00:00Z', { bad: true }),
        env('prototype', '2026-01-01T00:00:00Z', { bad: true }),
      ],
      remote: [],
      kind: 'plan',
    });
    expect(res.merged.map((e) => e.id)).toEqual(['clean']);
    const payload = res.merged[0].payload as Record<string, unknown>;
    expect(payload).toEqual({ safe: 1, nested: { ok: true } });
    expect(Object.prototype.hasOwnProperty.call(payload, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(payload, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(payload, 'prototype')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(payload.nested, 'prototype')).toBe(false);
    expect((Object.prototype as unknown as Record<string, unknown>).polluted).toBeUndefined();
    expect(res.warnings.some((w) => w.includes('небезопасный ключ'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('небезопасный id'))).toBe(true);
  });

  it('cap: остаются самые свежие записи, лишние отбрасываются с warning', () => {
    const local = [
      env('e1', '2026-01-01T00:00:00Z', { v: 1 }),
      env('e2', '2026-01-02T00:00:00Z', { v: 2 }),
      env('e3', '2026-01-03T00:00:00Z', { v: 3 }),
      env('e4', '2026-01-04T00:00:00Z', { v: 4 }),
      env('e5', '2026-01-05T00:00:00Z', { v: 5 }),
    ];
    const res = mergeArmSync({ local, remote: [], kind: 'plan', maxPerKind: 3 });
    expect(res.merged.map((e) => e.id)).toEqual(['e3', 'e4', 'e5']);
    expect(res.warnings.some((w) => w.includes('лимит 3'))).toBe(true);
  });

  it('дефолтный cap вида — 1000 сущностей', () => {
    expect(ARM_SYNC_MAX_ENTITIES_PER_KIND).toBe(1000);
    const many: ArmSyncEnvelope[] = [];
    for (let i = 0; i < ARM_SYNC_MAX_ENTITIES_PER_KIND + 7; i++) {
      const id = `k${String(i).padStart(4, '0')}`;
      many.push(env(id, '2026-01-01T00:00:00Z', { i }));
    }
    const res = mergeArmSync({ local: many, remote: [], kind: 'variant' });
    expect(res.merged).toHaveLength(ARM_SYNC_MAX_ENTITIES_PER_KIND);
    expect(res.merged.some((e) => e.id === 'k1006')).toBe(false);
    expect(res.warnings.some((w) => w.includes('лимит 1000'))).toBe(true);
  });
});

describe('ARM P2-1 arm-sync-merge: consent-гейт health-видов', () => {
  it('все health-виды без согласия возвращают локальные записи и warning, с согласием — сливаются', () => {
    for (const kind of ARM_SYNC_HEALTH_KINDS) {
      const local = [env('l', '2026-01-01T00:00:00Z', { side: 'local' })];
      const remote = [env('r', '2026-01-02T00:00:00Z', { side: 'remote' })];
      const blocked = mergeArmSyncByKind(kind, local, remote);
      expect(blocked.merged.map((e) => e.id)).toEqual(['l']);
      expect(blocked.conflicts).toEqual([]);
      expect(blocked.stats.localOnly).toBe(1);
      expect(blocked.warnings.join(' ')).toMatch(/соглас/i);
      expect(blocked.warnings.join(' ')).toContain(ARM_SYNC_KIND_LABELS[kind]);

      const allowed = mergeArmSyncByKind(kind, local, remote, { healthConsent: true });
      expect(allowed.merged.map((e) => e.id)).toEqual(['l', 'r']);
      expect(allowed.stats.localOnly).toBe(1);
      expect(allowed.stats.remoteOnly).toBe(1);
      expect(allowed.warnings).toEqual([]);
    }
  });

  it('без согласия health-запись не перезаписывается даже более новой удалённой версией', () => {
    const local = [env('c', '2026-01-01T00:00:00Z', { v: 'local' })];
    const remote = [env('c', '2026-01-05T00:00:00Z', { v: 'remote' })];
    const blocked = mergeArmSync({ local, remote, kind: 'checkin' });
    expect(blocked.merged[0].payload).toEqual({ v: 'local' });
    expect(blocked.stats.remoteWins).toBe(0);
    const allowed = mergeArmSync({ local, remote, kind: 'checkin', healthConsent: true });
    expect(allowed.merged[0].payload).toEqual({ v: 'remote' });
    expect(allowed.stats.remoteWins).toBe(1);
  });

  it('не-health виды (annotation/plan/variant) сливаются без healthConsent', () => {
    for (const kind of ['annotation', 'plan', 'variant'] as const) {
      const res = mergeArmSyncByKind(
        kind,
        [env('l', '2026-01-01T00:00:00Z', { v: 1 })],
        [env('r', '2026-01-02T00:00:00Z', { v: 2 })],
      );
      expect(res.merged.map((e) => e.id)).toEqual(['l', 'r']);
      expect(res.warnings).toEqual([]);
    }
  });

  it('mergeArmSyncState: health-виды гейтятся по отдельности, остальные сливаются', () => {
    const stateA: ArmSyncStateLike = {
      plan: [env('p', '2026-01-01T00:00:00Z', { p: 1 })],
      annotation: [env('a', '2026-01-01T00:00:00Z', { a: 1 })],
      checkin: [env('c', '2026-01-01T00:00:00Z', { c: 1 })],
      pain_decision: [env('pd', '2026-01-01T00:00:00Z', { d: 1 })],
    };
    const stateB: ArmSyncStateLike = {
      plan: [env('p', '2026-01-02T00:00:00Z', { p: 2 })],
      annotation: [env('a', '2026-01-02T00:00:00Z', { a: 2 })],
      checkin: [env('c', '2026-01-02T00:00:00Z', { c: 2 })],
      pain_decision: [env('pd', '2026-01-02T00:00:00Z', { d: 2 })],
      force_profile: [env('f', '2026-01-02T00:00:00Z', { f: 1 })],
    };
    const snapshotA = JSON.stringify(stateA);
    const snapshotB = JSON.stringify(stateB);

    const blocked = mergeArmSyncState(stateA, stateB);
    for (const kind of ARM_SYNC_ENTITY_KINDS) {
      expect(Array.isArray(blocked.state[kind])).toBe(true);
      expect(blocked.byKind[kind]).toBeDefined();
    }
    expect(blocked.state.plan[0].payload).toEqual({ p: 2 });
    expect(blocked.state.annotation[0].payload).toEqual({ a: 2 });
    expect(blocked.state.checkin[0].payload).toEqual({ c: 1 });
    expect(blocked.state.pain_decision[0].payload).toEqual({ d: 1 });
    expect(blocked.state.force_profile).toEqual([]);
    expect(blocked.warnings.some((w) => w.includes('чек-ин') && /соглас/i.test(w))).toBe(true);
    expect(blocked.stats.remoteWins).toBe(2);

    const allowed = mergeArmSyncState(stateA, stateB, { healthConsent: true });
    expect(allowed.state.plan[0].payload).toEqual({ p: 2 });
    expect(allowed.state.annotation[0].payload).toEqual({ a: 2 });
    expect(allowed.state.checkin[0].payload).toEqual({ c: 2 });
    expect(allowed.state.pain_decision[0].payload).toEqual({ d: 2 });
    expect(allowed.state.force_profile.map((e) => e.id)).toEqual(['f']);
    expect(allowed.stats.remoteWins).toBe(4);
    expect(allowed.stats.remoteOnly).toBe(1);
    expect(allowed.conflicts.map((c) => c.kind).sort()).toEqual(
      ['annotation', 'checkin', 'pain_decision', 'plan'].sort(),
    );
    // Входы не мутируются.
    expect(JSON.stringify(stateA)).toBe(snapshotA);
    expect(JSON.stringify(stateB)).toBe(snapshotB);
  });
});

describe('ARM P2-1 arm-sync-merge: JSON, summary, детерминизм', () => {
  it('результат JSON-сериализуем: NaN/Infinity/undefined/функции и циклы безопасны', () => {
    const cyclic: Record<string, unknown> = { ok: 1 };
    cyclic.self = cyclic;
    const res = mergeArmSync({
      local: [
        env('j1', '2026-01-01T00:00:00Z', {
          keep: 'x',
          badNum: Number.NaN,
          inf: Number.POSITIVE_INFINITY,
          skip: undefined,
          arr: [1, undefined, Number.NaN],
          fn: () => 1,
          cyclic,
        }),
      ],
      remote: [],
      kind: 'plan',
    });
    const payload = res.merged[0].payload as Record<string, unknown>;
    expect(payload).toEqual({
      keep: 'x',
      badNum: null,
      inf: null,
      arr: [1, null, null],
      cyclic: { ok: 1, self: null },
    });
    expect(JSON.parse(JSON.stringify(res))).toEqual(res);
    expect(res.warnings.some((w) => w.includes('циклическая'))).toBe(true);
  });

  it('summarizeArmSyncMerge компактен, детерминирован и не содержит сырых enum-значений', () => {
    const res: ArmSyncMergeResult = mergeArmSync({
      local: [env('a', '2026-01-01T00:00:00Z', { v: 1 })],
      remote: [
        env('a', '2026-01-02T00:00:00Z', { v: 2 }),
        env('b', '2026-01-01T00:00:00Z', { v: 1 }, { deviceId: 'd1' }),
        env('b', '2026-01-01T00:00:00Z', { v: 2 }, { deviceId: 'd2' }),
      ],
      kind: 'pain_decision',
      healthConsent: true,
    });
    const summary = summarizeArmSyncMerge(res);
    expect(summary).toContain('Слияние ARM');
    expect(summary).toContain(`конфликтов ${res.conflicts.length}`);
    expect(summary).toContain(`записей ${res.merged.length}`);
    expect(summarizeArmSyncMerge(res)).toBe(summary);

    const rawTokens = [
      ...ARM_SYNC_ENTITY_KINDS,
      'local',
      'remote',
      'removed',
      'both_kept',
      'localWins',
      'remoteWins',
      'localOnly',
      'remoteOnly',
      'identical',
      'tiesBroken',
      'tombstones',
    ];
    for (const token of rawTokens) {
      expect(summary).not.toContain(token);
    }
  });

  it('повторный merge детерминирован и идемпотентен, входы не мутируются', () => {
    const local: ArmSyncEnvelope[] = [
      env('a', '2026-01-01T00:00:00Z', { v: 1 }),
      env('b', '2026-01-05T00:00:00Z', { v: 2 }),
      env('c', '2026-01-01T00:00:00Z', { v: 'local' }, { deviceId: 'd1' }),
    ];
    const remote: ArmSyncEnvelope[] = [
      env('a', '2026-01-02T00:00:00Z', { v: 3 }),
      env('b', '2026-01-01T00:00:00Z', null, { deleted: true }),
      env('c', '2026-01-01T00:00:00Z', { v: 'remote' }, { deviceId: 'd2' }),
      env('d', '2026-01-03T00:00:00Z', { v: 4 }),
    ];
    const beforeLocal = JSON.stringify(local);
    const beforeRemote = JSON.stringify(remote);

    const first = mergeArmSync({ local, remote, kind: 'plan' });
    const second = mergeArmSync({ local, remote, kind: 'plan' });
    expect(second).toEqual(first);
    expect(JSON.stringify(local)).toBe(beforeLocal);
    expect(JSON.stringify(remote)).toBe(beforeRemote);

    const again = mergeArmSync({ local: first.merged, remote: first.merged, kind: 'plan' });
    expect(again.merged).toEqual(first.merged);
    expect(again.conflicts).toEqual([]);
    expect(again.stats.identical).toBe(first.merged.length);
    expect(again.stats.localWins).toBe(0);
    expect(again.stats.remoteWins).toBe(0);

    const oneSide = mergeArmSync({ local: first.merged, remote: [], kind: 'plan' });
    expect(oneSide.merged).toEqual(first.merged);
    expect(oneSide.conflicts).toEqual([]);
    expect(oneSide.warnings).toEqual([]);
  });

  it('симметрия merge(A,B) == merge(B,A) по содержимому merged при конфликтах/могилах/ничьих', () => {
    const a: ArmSyncEnvelope[] = [
      env('tie', '2026-04-01T00:00:00Z', { from: 'a' }, { deviceId: 'dev-a' }),
      env('tomb', '2026-04-02T00:00:00Z', { from: 'a' }),
      env('old', '2026-04-01T00:00:00Z', { from: 'a' }, { deletedAtIso: '2026-04-01T00:00:00Z' }),
      env('only-a', '2026-04-01T00:00:00Z', { from: 'a' }),
    ];
    const b: ArmSyncEnvelope[] = [
      env('tie', '2026-04-01T00:00:00Z', { from: 'b' }, { deviceId: 'dev-b' }),
      env('tomb', '2026-04-05T00:00:00Z', { from: 'b' }, { deletedAtIso: '2026-04-05T00:00:00Z' }),
      env('old', '2026-04-03T00:00:00Z', { from: 'b' }),
      env('only-b', '2026-04-01T00:00:00Z', { from: 'b' }),
    ];
    const ab = mergeArmSync({ local: a, remote: b, kind: 'plan' });
    const ba = mergeArmSync({ local: b, remote: a, kind: 'plan' });
    expect(ab.merged).toEqual(ba.merged);
    const byId = new Map(ab.merged.map((e) => [e.id, e]));
    expect(byId.get('tie')?.payload).toEqual({ from: 'b' });
    expect(byId.get('tomb')?.deleted).toBe(true);
    expect(byId.get('old')?.payload).toEqual({ from: 'b' });
    expect(byId.get('only-a')).toBeDefined();
    expect(byId.get('only-b')).toBeDefined();
  });

  it('конфликт без kind получает kind unknown, byKind передаёт свой kind', () => {
    const direct = mergeArmSync({
      local: [env('x', '2026-01-01T00:00:00Z', { v: 1 })],
      remote: [env('x', '2026-01-02T00:00:00Z', { v: 2 })],
    });
    expect(direct.conflicts[0].kind).toBe('unknown');
    const byKind = mergeArmSyncByKind(
      'variant',
      [env('x', '2026-01-01T00:00:00Z', { v: 1 })],
      [env('x', '2026-01-02T00:00:00Z', { v: 2 })],
    );
    expect(byKind.conflicts[0].kind).toBe('variant');
  });
});
