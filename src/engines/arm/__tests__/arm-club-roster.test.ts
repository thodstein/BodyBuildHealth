import { describe, expect, it } from 'vitest';
import {
  ARM_CLUB_MEMBERS_CAP,
  ARM_CLUB_ROLE_EN,
  ARM_CLUB_ROLE_ORDER,
  ARM_CLUB_ROLE_RU,
  ARM_CLUB_ROSTER_DISCLAIMER_EN,
  ARM_CLUB_ROSTER_DISCLAIMER_RU,
  ARM_CLUB_ROSTER_KEY,
  addArmClubMember,
  armClubRoleCounts,
  buildArmClubRosterCsv,
  clearArmClubRoster,
  emptyArmClubRoster,
  exportArmClubRosterJson,
  importArmClubRosterJson,
  loadArmClubRoster,
  mergeArmClubRosters,
  normalizeArmClubRoster,
  removeArmClubMember,
  saveArmClubRoster,
  setArmClubName,
  updateArmClubMember,
  type ArmClubRoster,
} from '../arm-club-roster.engine';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

const NOW = '2026-12-28T10:00:00Z';
const NOW2 = '2026-12-28T11:00:00Z';

function seedRoster(count: number): ArmClubRoster {
  return normalizeArmClubRoster({
    version: 1,
    clubName: 'Зал',
    members: Array.from({ length: count }, (_, i) => ({
      id: `m${i}`,
      name: `Athlete ${i}`,
      role: 'athlete',
    })),
  });
}

describe('arm-club-roster: константы и пустой ростер', () => {
  it('emptyArmClubRoster возвращает version 1 и пустые поля', () => {
    expect(emptyArmClubRoster()).toEqual({ version: 1, clubName: '', members: [] });
    expect(emptyArmClubRoster()).not.toBe(emptyArmClubRoster());
  });

  it('константы: ключ, кап, порядок ролей, подписи RU/EN и честный дисклеймер', () => {
    expect(ARM_CLUB_ROSTER_KEY).toBe('he_arm_club_roster_v1');
    expect(ARM_CLUB_MEMBERS_CAP).toBe(100);
    expect(ARM_CLUB_ROLE_ORDER).toEqual(['owner', 'coach', 'athlete', 'viewer']);
    expect(ARM_CLUB_ROLE_RU).toEqual({
      owner: 'владелец',
      coach: 'тренер',
      athlete: 'атлет',
      viewer: 'наблюдатель',
    });
    expect(ARM_CLUB_ROLE_EN).toEqual({ owner: 'owner', coach: 'coach', athlete: 'athlete', viewer: 'viewer' });
    expect(ARM_CLUB_ROSTER_DISCLAIMER_RU).toContain('НЕ контроль доступа');
    expect(ARM_CLUB_ROSTER_DISCLAIMER_RU).toContain('docs/ARM-SERVER-ROLES-RLS-PLAN');
    expect(ARM_CLUB_ROSTER_DISCLAIMER_EN).toContain('NOT access control');
    expect(ARM_CLUB_ROSTER_DISCLAIMER_EN).toContain('docs/ARM-SERVER-ROLES-RLS-PLAN');
  });
});

describe('arm-club-roster: normalizeArmClubRoster', () => {
  it('normalize: мусор на входе → пустой ростер, без исключений', () => {
    for (const bad of [null, undefined, 0, 'строка', true, [], [1, 2], () => {}]) {
      expect(normalizeArmClubRoster(bad)).toEqual({ version: 1, clubName: '', members: [] });
    }
    const r = normalizeArmClubRoster({ version: 99, clubName: '  Клуб  ', members: 'не массив' });
    expect(r).toEqual({ version: 1, clubName: 'Клуб', members: [] });
  });

  it('normalize: трим/клипы полей, роли только из канона, пустые имена отброшены', () => {
    const longName = 'x'.repeat(120);
    const r = normalizeArmClubRoster({
      version: 2,
      clubName: '  ' + 'к'.repeat(120) + '  ',
      members: [
        {
          id: '  a1  ',
          name: '  Ivan  ',
          role: 'coach',
          athleteId: '  ath_1  ',
          note: '  n  ',
          createdAt: NOW,
          updatedAt: NOW2,
        },
        { id: 'a2', name: '   ', role: 'owner' },
        {
          id: 'a3',
          name: longName,
          role: 'boss',
          athleteId: '  ' + 'i'.repeat(100),
          note: 'n'.repeat(400),
          createdAt: 'c'.repeat(60),
          updatedAt: 123,
        },
        { id: 'a4', name: 'Petr', role: 'viewer' },
        { id: 'a5', name: 'Anna', role: 'owner' },
      ],
    });
    expect(r.version).toBe(1);
    expect(r.clubName).toBe('к'.repeat(80));
    expect(r.members.map((m) => m.id)).toEqual(['a1', 'a3', 'a4', 'a5']);
    expect(r.members[0]).toEqual({
      id: 'a1',
      name: 'Ivan',
      role: 'coach',
      athleteId: 'ath_1',
      note: 'n',
      createdAt: NOW,
      updatedAt: NOW2,
    });
    const m3 = r.members[1];
    expect(m3.name).toBe('x'.repeat(80));
    expect(m3.role).toBe('athlete');
    expect(m3.athleteId).toBe('i'.repeat(80));
    expect(m3.note).toBe('n'.repeat(300));
    expect(m3.createdAt).toBe('c'.repeat(40));
    expect(m3.updatedAt).toBe('');
    expect(r.members[2]).toEqual({ id: 'a4', name: 'Petr', role: 'viewer', createdAt: '', updatedAt: '' });
    expect(r.members[2]).not.toHaveProperty('athleteId');
    expect(r.members[2]).not.toHaveProperty('note');
    expect(r.members[3].role).toBe('owner');
  });

  it('normalize: небезопасные id заменяются slug-ом, дубль id — первая запись, без загрязнения прототипа', () => {
    const polluted = JSON.parse(
      '{"version":2,"clubName":"Клуб","__proto__":{"polluted":true},"members":[' +
        '{"id":"__proto__","name":"Ivan","role":"coach"},' +
        '{"id":"constructor","name":"Petr"},' +
        '{"name":"Anna"},' +
        '{"id":"prototype","name":"Olga"},' +
        'null,"bad",{"id":"dup","name":"First"},{"id":"dup","name":"Second"}' +
        ']}',
    );
    const r = normalizeArmClubRoster(polluted);
    expect(({} as any).polluted).toBeUndefined();
    expect(r.members.map((m) => m.id)).toEqual(['mem_ivan_0', 'mem_petr_1', 'mem_anna_2', 'mem_olga_3', 'dup']);
    expect(r.members[0].role).toBe('coach');
    expect(r.members[1].role).toBe('athlete');
    expect(r.members[4].name).toBe('First');
    for (const m of r.members) {
      expect(m.id).not.toBe('__proto__');
      expect(m.id).not.toBe('constructor');
      expect(m.id).not.toBe('prototype');
    }
    const bare = Object.assign(Object.create(null), {
      clubName: 'Bare',
      members: [{ name: 'NoId' }],
    });
    const rb = normalizeArmClubRoster(bare);
    expect(rb.clubName).toBe('Bare');
    expect(rb.members[0].id).toBe('mem_noid_0');
  });

  it('normalize: кап 100 участников (лишние отбрасываются, порядок сохраняется)', () => {
    const raw = {
      members: Array.from({ length: 130 }, (_, i) => ({ id: `m${i}`, name: `A${i}`, role: 'athlete' })),
    };
    const r = normalizeArmClubRoster(raw);
    expect(r.members).toHaveLength(ARM_CLUB_MEMBERS_CAP);
    expect(r.members[0].id).toBe('m0');
    expect(r.members[99].id).toBe('m99');
  });
});

describe('arm-club-roster: addArmClubMember', () => {
  it('add: успешное добавление, id из латинского имени, createdAt=updatedAt=nowIso, вход не мутируется', () => {
    const base = emptyArmClubRoster();
    const snapshot = JSON.stringify(base);
    const res = addArmClubMember(
      base,
      { name: '  Ivan Petrov  ', role: 'coach', athleteId: '  ath_1  ', note: '  hook  ' },
      NOW,
    );
    expect(res.code).toBeUndefined();
    expect(res.member).toEqual({
      id: 'mem_ivan_petrov',
      name: 'Ivan Petrov',
      role: 'coach',
      athleteId: 'ath_1',
      note: 'hook',
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(res.roster.members).toEqual([res.member]);
    expect(JSON.stringify(base)).toBe(snapshot);
    expect(res.roster).not.toBe(base);
    expect(base.members).toHaveLength(0);
  });

  it('add: роль по умолчанию athlete, кириллица без латиницы → slug member, коллизии _2/_3', () => {
    const a1 = addArmClubMember(emptyArmClubRoster(), { name: 'Иван' }, NOW);
    expect(a1.member?.id).toBe('mem_member');
    expect(a1.member?.role).toBe('athlete');
    const a2 = addArmClubMember(a1.roster, { name: 'Пётр' }, NOW);
    expect(a2.member?.id).toBe('mem_member_2');
    const a3 = addArmClubMember(a2.roster, { name: 'Ivan' }, NOW);
    expect(a3.member?.id).toBe('mem_ivan');
    const a4 = addArmClubMember(a3.roster, { name: 'IVAN!' }, NOW);
    expect(a4.member?.id).toBe('mem_ivan_2');
    const a5 = addArmClubMember(a4.roster, { name: 'ivan' }, NOW);
    expect(a5.member?.id).toBe('mem_ivan_3');
    expect(new Set(a5.roster.members.map((m) => m.id)).size).toBe(5);
  });

  it('add: длины полей ограничены (имя 80, note 300, athleteId 80), id ≤ 80', () => {
    const res = addArmClubMember(
      emptyArmClubRoster(),
      { name: 'A'.repeat(120), athleteId: 'i'.repeat(120), note: 'n'.repeat(500) },
      NOW,
    );
    expect(res.member?.name).toBe('A'.repeat(80));
    expect(res.member?.athleteId).toBe('i'.repeat(80));
    expect(res.member?.note).toBe('n'.repeat(300));
    expect(res.member!.id.length).toBeLessThanOrEqual(80);
    expect(res.member?.id.startsWith('mem_')).toBe(true);
  });

  it('add: пустое имя → name_empty, явная невалидная роль → invalid_role, ростер не меняется', () => {
    const base = addArmClubMember(emptyArmClubRoster(), { name: 'Ivan' }, NOW).roster;
    const empty = addArmClubMember(base, { name: '   ' }, NOW2);
    expect(empty.code).toBe('name_empty');
    expect(empty.member).toBeUndefined();
    expect(empty.roster).toEqual(base);
    const badRole = addArmClubMember(base, { name: 'Petr', role: 'boss' as any }, NOW2);
    expect(badRole.code).toBe('invalid_role');
    expect(badRole.member).toBeUndefined();
    expect(badRole.roster).toEqual(base);
    expect(base.members).toHaveLength(1);
  });

  it('add: при 100 участниках → members_cap', () => {
    const full = seedRoster(ARM_CLUB_MEMBERS_CAP);
    const res = addArmClubMember(full, { name: 'Extra' }, NOW);
    expect(res.code).toBe('members_cap');
    expect(res.member).toBeUndefined();
    expect(res.roster.members).toHaveLength(ARM_CLUB_MEMBERS_CAP);
  });
});

describe('arm-club-roster: updateArmClubMember / remove / setArmClubName / counts', () => {
  it('update: меняет name/role/athleteId/note, сохраняет createdAt, ставит updatedAt=nowIso, вход не мутируется', () => {
    const added = addArmClubMember(emptyArmClubRoster(), { name: 'Ivan', role: 'athlete' }, NOW);
    const before = added.roster;
    const snapshot = JSON.stringify(before);
    const res = updateArmClubMember(
      before,
      'mem_ivan',
      { name: '  Ivan II  ', role: 'coach', athleteId: 'ath_9', note: '  n2  ' },
      NOW2,
    );
    expect(res.code).toBeUndefined();
    expect(res.member).toEqual({
      id: 'mem_ivan',
      name: 'Ivan II',
      role: 'coach',
      athleteId: 'ath_9',
      note: 'n2',
      createdAt: NOW,
      updatedAt: NOW2,
    });
    expect(res.roster.members[0]).toEqual(res.member);
    expect(JSON.stringify(before)).toBe(snapshot);
    expect(before.members[0].name).toBe('Ivan');
  });

  it('update: note: null и athleteId: null очищают необязательные поля', () => {
    const added = addArmClubMember(emptyArmClubRoster(), { name: 'Ivan', athleteId: 'ath_1', note: 'note' }, NOW);
    const cleared = updateArmClubMember(added.roster, 'mem_ivan', { note: null, athleteId: null }, NOW2);
    expect(cleared.member).toEqual({
      id: 'mem_ivan',
      name: 'Ivan',
      role: 'athlete',
      createdAt: NOW,
      updatedAt: NOW2,
    });
    expect(cleared.member).not.toHaveProperty('note');
    expect(cleared.member).not.toHaveProperty('athleteId');
    expect(added.roster.members[0].note).toBe('note');
    expect(added.roster.members[0].athleteId).toBe('ath_1');
  });

  it('update: not_found / name_empty / invalid_role', () => {
    const added = addArmClubMember(emptyArmClubRoster(), { name: 'Ivan' }, NOW);
    const base = added.roster;
    const missing = updateArmClubMember(base, 'нет-такого', { name: 'X' }, NOW2);
    expect(missing.code).toBe('not_found');
    expect(missing.roster).toEqual(base);
    const emptyName = updateArmClubMember(base, 'mem_ivan', { name: '  ' }, NOW2);
    expect(emptyName.code).toBe('name_empty');
    expect(emptyName.roster).toEqual(base);
    const badRole = updateArmClubMember(base, 'mem_ivan', { role: 'boss' as any }, NOW2);
    expect(badRole.code).toBe('invalid_role');
    expect(badRole.roster).toEqual(base);
    expect(base.members[0].name).toBe('Ivan');
  });

  it('remove: удаляет по id; отсутствующий id → нормализованный ростер без изменений; вход не мутируется', () => {
    const r1 = addArmClubMember(emptyArmClubRoster(), { name: 'Ivan' }, NOW).roster;
    const r2 = addArmClubMember(r1, { name: 'Petr' }, NOW).roster;
    const snapshot = JSON.stringify(r2);
    const afterRemove = removeArmClubMember(r2, 'mem_ivan');
    expect(afterRemove.members.map((m) => m.id)).toEqual(['mem_petr']);
    expect(JSON.stringify(r2)).toBe(snapshot);
    const missing = removeArmClubMember(r2, 'nope');
    expect(missing).toEqual(r2);
    expect(missing).not.toBe(r2);
  });

  it('setArmClubName: trim и лимит 80, вход не мутируется', () => {
    const base = addArmClubMember(emptyArmClubRoster(), { name: 'Ivan' }, NOW).roster;
    const named = setArmClubName(base, `  ${'К'.repeat(120)}  `);
    expect(named.clubName).toBe('К'.repeat(80));
    expect(named.members).toEqual(base.members);
    expect(base.clubName).toBe('');
    expect(named).not.toBe(base);
  });

  it('armClubRoleCounts: все 4 роли с нулями и корректным подсчётом', () => {
    expect(armClubRoleCounts(emptyArmClubRoster())).toEqual({ owner: 0, coach: 0, athlete: 0, viewer: 0 });
    let r = emptyArmClubRoster();
    r = addArmClubMember(r, { name: 'Owner', role: 'owner' }, NOW).roster;
    r = addArmClubMember(r, { name: 'Coach', role: 'coach' }, NOW).roster;
    r = addArmClubMember(r, { name: 'A1' }, NOW).roster;
    r = addArmClubMember(r, { name: 'A2', role: 'athlete' }, NOW).roster;
    r = addArmClubMember(r, { name: 'Viewer', role: 'viewer' }, NOW).roster;
    expect(armClubRoleCounts(r)).toEqual({ owner: 1, coach: 1, athlete: 2, viewer: 1 });
  });
});

describe('arm-club-roster: export / import / merge', () => {
  it('export→import: формат arm-club-roster, без exportedAt, детерминизм и roundtrip', () => {
    let r = addArmClubMember(emptyArmClubRoster(), { name: 'Ivan', role: 'coach', note: 'hook' }, NOW).roster;
    r = setArmClubName(r, 'Клуб');
    const json = exportArmClubRosterJson(r);
    expect(json).toBe(exportArmClubRosterJson(r));
    const parsed = JSON.parse(json);
    expect(parsed.format).toBe('arm-club-roster');
    expect(parsed.version).toBe(1);
    expect(parsed.clubName).toBe('Клуб');
    expect(parsed.members).toEqual(r.members);
    expect(parsed).not.toHaveProperty('exportedAt');
    expect(json).not.toContain('exportedAt');
    const imported = importArmClubRosterJson(json);
    expect(imported.ok).toBe(true);
    expect(imported.code).toBeUndefined();
    expect(imported.roster).toEqual(r);
    expect(exportArmClubRosterJson(imported.roster!)).toBe(json);
  });

  it('import: ошибки empty / json / format / version и грязный состав нормализуется', () => {
    expect(importArmClubRosterJson('')).toEqual({ ok: false, code: 'empty' });
    expect(importArmClubRosterJson('   \n\t ')).toEqual({ ok: false, code: 'empty' });
    expect(importArmClubRosterJson('{битый')).toEqual({ ok: false, code: 'json' });
    expect(importArmClubRosterJson('[]')).toEqual({ ok: false, code: 'format' });
    expect(importArmClubRosterJson('null')).toEqual({ ok: false, code: 'format' });
    expect(importArmClubRosterJson('{"format":"arm-coach-workspace","version":1}')).toEqual({
      ok: false,
      code: 'format',
    });
    expect(importArmClubRosterJson('{"format":"arm-club-roster"}')).toEqual({ ok: false, code: 'version' });
    expect(importArmClubRosterJson('{"format":"arm-club-roster","version":2}')).toEqual({
      ok: false,
      code: 'version',
    });
    expect(importArmClubRosterJson(' '.repeat(512 * 1024 + 1))).toEqual({ ok: false, code: 'format' });
    const ok = importArmClubRosterJson(
      JSON.stringify({
        format: 'arm-club-roster',
        version: 1,
        clubName: '  Зал  ',
        members: [{ name: '  Ivan  ', role: 'boss' }],
      }),
    );
    expect(ok.ok).toBe(true);
    expect(ok.roster).toEqual({
      version: 1,
      clubName: 'Зал',
      members: [{ id: 'mem_ivan_0', name: 'Ivan', role: 'athlete', createdAt: '', updatedAt: '' }],
    });
  });

  it('merge: локальные записи не перетираются, новые из incoming добавляются, clubName fallback', () => {
    const local = normalizeArmClubRoster({
      version: 1,
      clubName: 'Локальный клуб',
      members: [{ id: 'mem_a', name: 'Local A', role: 'owner', createdAt: NOW, updatedAt: NOW }],
    });
    const incoming = normalizeArmClubRoster({
      version: 1,
      clubName: 'Удалённый клуб',
      members: [
        { id: 'mem_a', name: 'Remote A', role: 'viewer', createdAt: NOW, updatedAt: NOW2 },
        { id: 'mem_b', name: 'Remote B', role: 'coach', createdAt: NOW, updatedAt: NOW },
      ],
    });
    const localSnapshot = JSON.stringify(local);
    const incomingSnapshot = JSON.stringify(incoming);
    const merged = mergeArmClubRosters(local, incoming);
    expect(merged.clubName).toBe('Локальный клуб');
    expect(merged.members.map((m) => m.id)).toEqual(['mem_a', 'mem_b']);
    expect(merged.members[0].name).toBe('Local A');
    expect(merged.members[0].role).toBe('owner');
    expect(merged.members[1].name).toBe('Remote B');
    expect(JSON.stringify(local)).toBe(localSnapshot);
    expect(JSON.stringify(incoming)).toBe(incomingSnapshot);

    const noLocalName = mergeArmClubRosters(
      normalizeArmClubRoster({ version: 1, clubName: '', members: [] }),
      incoming,
    );
    expect(noLocalName.clubName).toBe('Удалённый клуб');
    expect(noLocalName.members.map((m) => m.id)).toEqual(['mem_a', 'mem_b']);

    expect(mergeArmClubRosters(null, undefined)).toEqual({ version: 1, clubName: '', members: [] });
  });

  it('merge: кап 100 соблюдается, локальные записи приоритетнее', () => {
    const local = seedRoster(99);
    const incoming = normalizeArmClubRoster({
      version: 1,
      clubName: 'X',
      members: [
        { id: 'm0', name: 'Should Not Replace', role: 'owner' },
        { id: 'new-1', name: 'New 1' },
        { id: 'new-2', name: 'New 2' },
        { id: 'new-3', name: 'New 3' },
      ],
    });
    const merged = mergeArmClubRosters(local, incoming);
    expect(merged.members).toHaveLength(ARM_CLUB_MEMBERS_CAP);
    expect(merged.members[0].name).toBe('Athlete 0');
    expect(merged.members.some((m) => m.id === 'new-1')).toBe(true);
    expect(merged.members.some((m) => m.id === 'new-2')).toBe(false);
    expect(merged.members.some((m) => m.id === 'new-3')).toBe(false);
  });
});

describe('arm-club-roster: CSV', () => {
  it('CSV: заголовок, CRLF и завершающий CRLF, кавычки с удвоением', () => {
    const r = normalizeArmClubRoster({
      version: 1,
      clubName: 'Club',
      members: [
        {
          id: 'a',
          name: 'Ivan, Jr',
          role: 'athlete',
          athleteId: 'ath_1',
          note: 'say "hi"',
          createdAt: NOW,
          updatedAt: NOW2,
        },
        { id: 'b', name: 'Plain', role: 'coach', createdAt: '', updatedAt: '' },
      ],
    });
    const csv = buildArmClubRosterCsv(r);
    expect(csv).toBe(buildArmClubRosterCsv(r));
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('name,role,athleteId,note,updatedAt');
    expect(lines[1]).toBe('"Ivan, Jr",athlete,ath_1,"say ""hi""",2026-12-28T11:00:00Z');
    expect(lines[2]).toBe('Plain,coach,,,');
    expect(lines[3]).toBe('');
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(buildArmClubRosterCsv(emptyArmClubRoster())).toBe('name,role,athleteId,note,updatedAt\r\n');
  });

  it('CSV: защита от формул (=, +, -, @) — префикс апострофом', () => {
    let r = emptyArmClubRoster();
    for (const name of ['=1+1', '+cmd', '-2+3', '@SUM(A1)']) {
      r = addArmClubMember(r, { name }, NOW).roster;
    }
    const csv = buildArmClubRosterCsv(r);
    const rows = csv.split('\r\n').slice(1, 5);
    expect(rows[0].startsWith("'=1+1,")).toBe(true);
    expect(rows[1].startsWith("'+cmd,")).toBe(true);
    expect(rows[2].startsWith("'-2+3,")).toBe(true);
    expect(rows[3].startsWith("'@SUM(A1),")).toBe(true);
    for (const row of rows) expect(/^[=+\-@]/.test(row)).toBe(false);
  });

  it('CSV: формула-инъекция в note тоже экранируется апострофом', () => {
    const r = addArmClubMember(emptyArmClubRoster(), { name: 'Safe', note: '=HYPERLINK("http://evil")' }, NOW).roster;
    const row = buildArmClubRosterCsv(r).split('\r\n')[1];
    expect(row).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(row).not.toMatch(/,=HYPERLINK/);
  });
});

describe('arm-club-roster: Storage и детерминизм', () => {
  it('storage: save/load/clear на MemoryStorage; битый JSON → пустой ростер', () => {
    const store = new MemoryStorage();
    expect(loadArmClubRoster(store)).toEqual(emptyArmClubRoster());
    const roster = setArmClubName(
      addArmClubMember(emptyArmClubRoster(), { name: 'Ivan', role: 'coach' }, NOW).roster,
      'Зал',
    );
    const saved = saveArmClubRoster(roster, store);
    expect(saved.ok).toBe(true);
    expect(saved.roster).toEqual(roster);
    expect(store.getItem(ARM_CLUB_ROSTER_KEY)).toBe(JSON.stringify(roster));
    expect(loadArmClubRoster(store)).toEqual(roster);
    store.setItem(ARM_CLUB_ROSTER_KEY, '{битый json');
    expect(loadArmClubRoster(store)).toEqual(emptyArmClubRoster());
    clearArmClubRoster(store);
    expect(loadArmClubRoster(store)).toEqual(emptyArmClubRoster());
    const dirty = saveArmClubRoster(
      { version: 1, clubName: '  X  ', members: [{ id: '__proto__', name: ' A ', role: 'bad' }] } as any,
      store,
    );
    expect(dirty.ok).toBe(true);
    expect(dirty.roster).toEqual({
      version: 1,
      clubName: 'X',
      members: [{ id: 'mem_a_0', name: 'A', role: 'athlete', createdAt: '', updatedAt: '' }],
    });
    expect(loadArmClubRoster(store)).toEqual(dirty.roster);
  });

  it('storage: ошибка записи/чтения не бросает наружу', () => {
    const store = new MemoryStorage();
    store.setItem = () => {
      throw new Error('quota');
    };
    const res = saveArmClubRoster(emptyArmClubRoster(), store);
    expect(res.ok).toBe(false);
    expect(res.error).toContain('quota');
    expect(res.roster).toBeUndefined();
    store.getItem = () => {
      throw new Error('denied');
    };
    expect(loadArmClubRoster(store)).toEqual(emptyArmClubRoster());
    store.removeItem = () => {
      throw new Error('denied');
    };
    expect(() => clearArmClubRoster(store)).not.toThrow();
  });

  it('детерминизм: одинаковые входы → одинаковый результат; без nowIso время пустое (нет часов)', () => {
    const base = addArmClubMember(emptyArmClubRoster(), { name: 'Ivan', role: 'coach' }, NOW).roster;
    const r1 = addArmClubMember(base, { name: 'Petr' }, NOW2);
    const r2 = addArmClubMember(base, { name: 'Petr' }, NOW2);
    expect(r1).toEqual(r2);
    const u1 = updateArmClubMember(base, 'mem_ivan', { role: 'owner' }, NOW2);
    const u2 = updateArmClubMember(base, 'mem_ivan', { role: 'owner' }, NOW2);
    expect(u1).toEqual(u2);
    const noTime = addArmClubMember(emptyArmClubRoster(), { name: 'NoTime' });
    expect(noTime.member?.createdAt).toBe('');
    expect(noTime.member?.updatedAt).toBe('');
  });
});
