import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const MIGRATION_REL = 'supabase/migrations/20261228_arm_club_server.sql';
const MIGRATION_V2_REL = 'supabase/migrations/20261228_arm_club_server_v2.sql';
const MIGRATION_V3_REL = 'supabase/migrations/20261229_arm_club_rating_retention.sql';
const BOOTSTRAP_REL = 'supabase/bootstrap.sql';
const DRAFT_REL = 'supabase/drafts/20261228_arm_club_roles.draft.sql';

const migrationPath = resolve(process.cwd(), MIGRATION_REL);
const migrationV2Path = resolve(process.cwd(), MIGRATION_V2_REL);
const migrationV3Path = resolve(process.cwd(), MIGRATION_V3_REL);
const bootstrapPath = resolve(process.cwd(), BOOTSTRAP_REL);
const draftPath = resolve(process.cwd(), DRAFT_REL);
const migrationsDir = resolve(process.cwd(), 'supabase/migrations');
const draftsDir = resolve(process.cwd(), 'supabase/drafts');

/** SQL без строчных комментариев: проверки кода не должны цепляться за пояснения в шапке. */
function stripComments(src: string): string {
  return src.replace(/--[^\n]*/g, '');
}

const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : '';
const v2Sql = existsSync(migrationV2Path) ? readFileSync(migrationV2Path, 'utf8') : '';
const v3Sql = existsSync(migrationV3Path) ? readFileSync(migrationV3Path, 'utf8') : '';
const bootstrapSql = existsSync(bootstrapPath) ? readFileSync(bootstrapPath, 'utf8') : '';
const code = stripComments(sql);
const v2Code = stripComments(v2Sql);
const v3Code = stripComments(v3Sql);

const FUNCTION_DEFS = [
  {
    name: 'arm_club_create',
    params: "p_club_id text, p_display_name text default ''",
    args: 'text, text',
  },
  { name: 'arm_club_accept_invite', params: 'p_code text', args: 'text' },
  { name: 'arm_club_members_list', params: '', args: '' },
  {
    name: 'arm_club_invite_create',
    params: 'p_club_id text, p_role text, p_ttl_hours integer default 24',
    args: 'text, text, integer',
  },
  { name: 'arm_club_invite_revoke', params: 'p_code text', args: 'text' },
  { name: 'arm_club_member_set_role', params: 'p_member_id uuid, p_role text', args: 'uuid, text' },
  { name: 'arm_club_member_remove', params: 'p_member_id uuid', args: 'uuid' },
  { name: 'arm_club_leave', params: '', args: '' },
  { name: 'arm_program_rate', params: 'p_program_id text, p_stars integer', args: 'text, integer' },
  { name: 'arm_program_rating_summary', params: '', args: '' },
] as const;

const FUNCTION_DEFS_V2 = [
  { name: 'arm_club_members_list', params: '', args: '' },
  { name: 'arm_club_invites_list', params: '', args: '' },
  {
    name: 'arm_club_accept_invite',
    params: "p_code text, p_display_name text default ''",
    args: 'text, text',
  },
  { name: 'arm_club_set_display_name', params: 'p_display_name text', args: 'text' },
  { name: 'arm_club_invite_revoke', params: 'p_code text', args: 'text' },
  { name: 'arm_program_rate', params: 'p_program_id text, p_stars integer', args: 'text, integer' },
] as const;

/** Тело функции от `create or replace function public.<sig>` до закрывающего `$$;`. */
function functionBlockIn(src: string, sig: string): string {
  const prefix = `create or replace function public.${sig}`;
  const start = src.indexOf(prefix);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = src.indexOf('$$;', start);
  expect(end).toBeGreaterThan(start);
  return src.slice(start, end + 3);
}

function functionBlock(sig: string): string {
  return functionBlockIn(code, sig);
}

function functionBlockV2(sig: string): string {
  return functionBlockIn(v2Code, sig);
}

/** Внутренность `returns table (...)` без последующего `language ...`. */
function returnsTableBlock(block: string): string {
  const m = /returns table\s*\(([\s\S]*?)\)\s*language/i.exec(block);
  expect(m).toBeTruthy();
  return m![1];
}

/** Тело таблицы между `create table if not exists public.<name> (` и `);`. */
function tableBlockIn(src: string, name: string): string {
  const m = new RegExp(`create table if not exists public\\.${name} \\(([\\s\\S]*?)\\);`).exec(src);
  expect(m).toBeTruthy();
  return m![1];
}

function tableBlock(name: string): string {
  return tableBlockIn(code, name);
}

describe('ARM club server SQL-миграция (статические гарантии)', () => {
  it('миграции лежат в supabase/migrations (v1 + v2 + ретенция v2.1), черновик и supabase/drafts удалены', () => {
    expect(existsSync(migrationPath)).toBe(true);
    expect(existsSync(migrationV2Path)).toBe(true);
    expect(existsSync(migrationV3Path)).toBe(true);
    expect(sql.length).toBeGreaterThan(0);
    expect(v2Sql.length).toBeGreaterThan(0);
    expect(v3Sql.length).toBeGreaterThan(0);
    const migrations = readdirSync(migrationsDir);
    expect(migrations).toContain('20261228_arm_club_server.sql');
    expect(migrations).toContain('20261228_arm_club_server_v2.sql');
    expect(migrations).toContain('20261229_arm_club_rating_retention.sql');
    const armMigrations = migrations.filter((f) => /arm_club/i.test(f)).sort();
    expect(armMigrations).toEqual([
      '20261228_arm_club_server.sql',
      '20261228_arm_club_server_v2.sql',
      '20261229_arm_club_rating_retention.sql',
    ]);
    expect(armMigrations.some((f) => /\.draft\.sql$/i.test(f))).toBe(false);
    expect(existsSync(draftPath)).toBe(false);
    if (existsSync(draftsDir)) {
      const leftovers = readdirSync(draftsDir).filter((f) => /arm_club|\.draft\.sql$/i.test(f));
      expect(leftovers).toEqual([]);
    }
  });

  it('bootstrap.sql — эталонный снапшот: v1-блок и v2-блок в конце, тот же SQL', () => {
    expect(bootstrapSql.length).toBeGreaterThan(0);
    for (const f of FUNCTION_DEFS) {
      expect(bootstrapSql).toContain(`create or replace function public.${f.name}(`);
    }
    for (const f of FUNCTION_DEFS_V2) {
      expect(bootstrapSql).toContain(`create or replace function public.${f.name}(`);
    }
    expect(stripComments(bootstrapSql)).toContain('create table if not exists public.arm_program_ratings');
    expect(stripComments(bootstrapSql)).toContain('create table if not exists public.arm_rating_events');
    const marker = 'create table if not exists public.arm_club_members';
    const migIdx = sql.indexOf(marker);
    const bootIdx = bootstrapSql.indexOf(marker);
    expect(migIdx).toBeGreaterThanOrEqual(0);
    expect(bootIdx).toBeGreaterThanOrEqual(0);
    // v2-блок дописан после v1, затем v2.1 (ретенция); каждый совпадает со своим файлом миграции.
    const v2Header =
      '-- ============================================================================\n-- ARM club server v2';
    const v3Header =
      '-- ============================================================================\n-- ARM club server v2.1';
    const v2BootIdx = bootstrapSql.indexOf(v2Header);
    const v3BootIdx = bootstrapSql.indexOf(v3Header);
    expect(v2BootIdx).toBeGreaterThan(bootIdx);
    expect(v3BootIdx).toBeGreaterThan(v2BootIdx);
    expect(bootstrapSql.slice(bootIdx, v2BootIdx).trimEnd()).toBe(sql.slice(migIdx).trimEnd());
    expect(bootstrapSql.slice(v2BootIdx, v3BootIdx).trimEnd()).toBe(v2Sql.trimEnd());
    // Хвост bootstrap.sql байт-в-байт равен файлу миграции v2.1 (ретенция).
    expect(bootstrapSql.slice(v3BootIdx)).toBe(v3Sql);
    // В конце файла нет лишней пустой строки (git diff --check blank line at EOF).
    expect(bootstrapSql.endsWith('\n')).toBe(true);
    expect(bootstrapSql.endsWith('\n\n')).toBe(false);
    expect(v2Sql.endsWith('\n')).toBe(true);
    expect(v2Sql.endsWith('\n\n')).toBe(false);
    expect(v3Sql.endsWith('\n')).toBe(true);
    expect(v3Sql.endsWith('\n\n')).toBe(false);
  });

  it('шапка честная: ARM club server P2-2/P2-5, additive, личность только x-user-token, без «не применять»', () => {
    expect(sql.trimStart().startsWith('--')).toBe(true);
    expect(sql).toMatch(/ARM club server/i);
    expect(sql).toMatch(/P2-2/);
    expect(sql).toMatch(/P2-5/);
    expect(sql).toMatch(/additive/i);
    expect(sql).toMatch(/x-user-token/);
    expect(sql).toMatch(/никогда не возвращают member_token/i);
    expect(sql).not.toMatch(/не применять/i);
  });

  it('файл — чистый идемпотентный SQL: без TODO/FIXME/DROP TABLE', () => {
    expect(sql).not.toMatch(/\bTODO\b/);
    expect(sql).not.toMatch(/\bFIXME\b/);
    expect(sql).not.toMatch(/\bdrop\s+table\b/i);
    expect(code).not.toMatch(/\bcreate table\b(?!\s+if not exists)/i);
    expect(code).toContain('create table if not exists public.arm_club_members');
    expect(code).toContain('create table if not exists public.arm_club_invites');
    expect(code).toContain('create table if not exists public.arm_program_ratings');
    expect(code).toContain('create index if not exists');
    expect(code).toContain('create or replace function');
  });

  it('таблицы: члены клуба, инвайты и оценки программ — PK/UNIQUE и CHECK', () => {
    const members = tableBlock('arm_club_members');
    expect(members).toMatch(/member_id\s+uuid\s+primary key\s+default gen_random_uuid\(\)/);
    expect(members).toContain(
      "club_id text not null check (length(club_id) between 4 and 40 and club_id ~ '^[A-Za-z0-9_-]+$')",
    );
    expect(members).toContain("member_token text not null check (member_token ~ '^tk_[0-9a-f]{32,64}$')");
    expect(members).toContain("role text not null check (role in ('owner', 'coach', 'athlete', 'viewer'))");
    expect(members).toContain("display_name text not null default ''");
    expect(members).toContain('joined_at timestamptz not null default now()');
    expect(members).toContain('updated_at timestamptz not null default now()');
    expect(members).toContain('unique (club_id, member_token)');
    expect(code).toContain(
      'create index if not exists idx_arm_club_members_token on public.arm_club_members (member_token)',
    );

    const invites = tableBlock('arm_club_invites');
    expect(invites).toContain("code text primary key check (code ~ '^[A-Za-z0-9_-]{8,64}$')");
    expect(invites).toContain(
      "club_id text not null check (length(club_id) between 4 and 40 and club_id ~ '^[A-Za-z0-9_-]+$')",
    );
    expect(invites).toContain("role text not null check (role in ('coach', 'athlete', 'viewer'))");
    expect(invites).toContain("created_by_token text not null check (created_by_token ~ '^tk_[0-9a-f]{32,64}$')");
    expect(invites).toContain('created_at timestamptz not null default now()');
    expect(invites).toContain('expires_at timestamptz not null');
    expect(invites).toContain(
      "used_by_token text check (used_by_token is null or used_by_token ~ '^tk_[0-9a-f]{32,64}$')",
    );
    expect(invites).toContain('check (expires_at > created_at)');
    expect(code).toContain('create index if not exists idx_arm_club_invites_club on public.arm_club_invites (club_id)');

    const ratings = tableBlock('arm_program_ratings');
    expect(ratings).toContain(
      "program_id text not null check (length(program_id) between 1 and 80 and program_id ~ '^[a-z0-9_]+$')",
    );
    expect(ratings).toContain("rater_token text not null check (rater_token ~ '^tk_[0-9a-f]{32,64}$')");
    expect(ratings).toContain('stars smallint not null check (stars between 1 and 5)');
    expect(ratings).toContain('created_at timestamptz not null default now()');
    expect(ratings).toContain('updated_at timestamptz not null default now()');
    expect(ratings).toContain('primary key (program_id, rater_token)');
    expect(code).toContain(
      'create index if not exists idx_arm_program_ratings_program on public.arm_program_ratings (program_id)',
    );
    // Ровно один owner на клуб — частичный unique-индекс (гонка create).
    expect(code).toContain('create unique index if not exists idx_arm_club_members_one_owner');
    expect(code).toMatch(/on public\.arm_club_members \(club_id\)\s+where role = 'owner'/);
    // Prototype-опасные program_id запрещены и на уровне CHECK (идемпотентный alter).
    expect(code).toContain('alter table public.arm_program_ratings drop constraint if exists');
    expect(code).toContain('arm_program_ratings_program_id_check');
    expect(code).toContain("program_id not in ('__proto__', 'constructor', 'prototype')");
  });

  it('RLS включён для всех трёх таблиц; ровно одна self-select политика на arm_club_members', () => {
    expect(code).toContain('alter table public.arm_club_members enable row level security;');
    expect(code).toContain('alter table public.arm_club_invites enable row level security;');
    expect(code).toContain('alter table public.arm_program_ratings enable row level security;');
    expect(code.match(/enable row level security/g) || []).toHaveLength(3);

    expect(code.match(/create policy\b/g) || []).toHaveLength(1);
    const policyMatch = /create policy\b[\s\S]*?;/.exec(code);
    expect(policyMatch).toBeTruthy();
    const policy = policyMatch![0];
    expect(policy).toContain('on public.arm_club_members');
    expect(policy).not.toContain('arm_club_invites');
    expect(policy).not.toContain('arm_program_ratings');
    expect(policy).toMatch(/for select/i);
    expect(policy).toMatch(/to anon, authenticated/i);
    expect(code).toContain('drop policy if exists "arm_club_members_self_read" on public.arm_club_members;');
    expect(code).toContain('create policy "arm_club_members_self_read" on public.arm_club_members');
    expect(code).toContain("current_setting('request.headers', true)::jsonb->>'x-user-token'");
    expect(code).toContain(
      "member_token = coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '')",
    );
    expect(code).not.toMatch(/create policy[^;]*on\s+public\.arm_club_invites/i);
    expect(code).not.toMatch(/create policy[^;]*on\s+public\.arm_program_ratings/i);
  });

  it('гранты таблиц: revoke all для всех трёх, только select на members; без grant all и to public', () => {
    for (const table of ['arm_club_members', 'arm_club_invites', 'arm_program_ratings']) {
      expect(code).toContain(`revoke all on table public.${table} from anon, authenticated, public;`);
    }
    expect(code).toContain('grant select on table public.arm_club_members to anon, authenticated;');
    expect(code).not.toMatch(/\bgrant\b[^;]*\bon\s+(?:table\s+)?public\.arm_club_invites\b/i);
    expect(code).not.toMatch(/\bgrant\b[^;]*\bon\s+(?:table\s+)?public\.arm_program_ratings\b/i);
    expect(code).not.toMatch(/\bgrant\s+(?!select\b)[^;]*\bon\s+table\s+public\.arm_club_members\b/i);
    expect(code).not.toMatch(/\bgrant\s+insert\b/i);
    expect(code).not.toMatch(/\bgrant\s+update\b/i);
    expect(code).not.toMatch(/\bgrant\s+delete\b/i);
    expect(code).not.toMatch(/\bgrant\s+all\b/i);
    expect(code).not.toMatch(/\bgrant\b[^;]*\bto\s+public\b/i);
    expect(code).not.toMatch(/\bto\s+public\b/i);
    const tableGrants = code.match(/\bgrant\b[^;]*\bon\s+table\b/gi) || [];
    expect(tableGrants).toHaveLength(1);
    const selectGrants = code.match(/\bgrant\s+select\b/gi) || [];
    expect(selectGrants).toHaveLength(1);
  });

  it('RPC: все 10 функций с точными сигнатурами, security definer + search_path = public', () => {
    for (const f of FUNCTION_DEFS) {
      expect(code).toContain(`create or replace function public.${f.name}(${f.params})`);
      const block = functionBlock(`${f.name}(${f.params})`);
      expect(block).toContain('security definer');
      expect(block).toContain('set search_path = public');
    }
    expect(code.match(/create or replace function\b/g) || []).toHaveLength(10);
    expect(code.match(/security definer/g) || []).toHaveLength(10);
    expect(code.match(/set search_path = public/g) || []).toHaveLength(10);
  });

  it('личность только из x-user-token; RPC не принимают p_token и не возвращают member_token', () => {
    expect(sql).not.toContain('p_token');
    expect(code).not.toContain('p_token');
    expect(code).not.toMatch(/arm_club_accept_invite\s*\(\s*p_token/);
    expect(code).not.toMatch(/arm_club_members_list\s*\(\s*p_token/);
    expect((sql.match(/x-user-token/g) || []).length).toBeGreaterThanOrEqual(12);
    expect((code.match(/x-user-token/g) || []).length).toBeGreaterThanOrEqual(10);
    expect(code).toContain(
      "v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '');",
    );
    expect(code).toContain("v_token !~ '^tk_[0-9a-f]{32,64}$'");
    // Возвращаемая выборка каждого RPC не содержит member_token (WHERE-фильтр
    // mine.member_token = v_token находится после FROM и не считается выдачей).
    const returnStatements = code.match(/\breturn(?:\s+query)?\b[^;]*;/gi) || [];
    expect(returnStatements.length).toBeGreaterThanOrEqual(7);
    for (const stmt of returnStatements) {
      const selectPart = stmt.split(/\bfrom\b/i)[0];
      expect(selectPart).not.toMatch(/\bmember_token\b/i);
    }

    const listBlock = functionBlock('arm_club_members_list()');
    const listReturns = returnsTableBlock(listBlock);
    expect(listReturns).not.toContain('member_token');
    for (const col of ['club_id', 'member_id', 'role', 'display_name', 'joined_at']) {
      expect(listReturns).toContain(col);
    }
    expect(listBlock).not.toMatch(/\bm\.member_token\b/);
    expect(listBlock).toContain('mine.member_token = v_token');
    expect(listBlock).toMatch(/if v_token !~ '\^tk_\[0-9a-f\]\{32,64\}\$' then\s+return;/);
  });

  it('arm_club_accept_invite: for update, срок/одноразовость, защита owner, upsert с updated_at', () => {
    const block = functionBlock('arm_club_accept_invite(p_code text)');
    const out = returnsTableBlock(block);
    expect(out).toContain('club_id text');
    expect(out).toContain('member_id uuid');
    expect(out).toContain('role text');
    expect(out).toContain('display_name text');
    expect(out).not.toContain('member_token');
    expect(block).toContain('for update');
    expect(block).toContain('used_by_token is not null');
    expect(block).toContain('expires_at <= now()');
    expect(block).toContain("raise exception 'invite is invalid or expired'");
    expect(block).toContain("raise exception 'owner role cannot be changed by invite'");
    expect(block).toContain('on conflict (club_id, member_token) do update');
    expect(block).toContain('set role = excluded.role, updated_at = now()');
    expect(block).toContain('set used_by_token = v_token');
    expect(block).not.toMatch(/\breturn\s+[^;]*member_token/i);
    // ON CONFLICT (club_id, ...) внутри returns table (выходной параметр club_id): без директивы
    // Postgres ругается «column reference "club_id" is ambiguous» (поймано на живом проекте).
    expect(block).toContain('#variable_conflict use_column');
    // Код инвайта регистронезависим: верхний регистр + trim, сравнение по v_code.
    expect(block).toContain("v_code text := upper(trim(coalesce(p_code, '')))");
    expect(block).toMatch(/where i\.code = v_code/);
    expect(block).toContain('where i.code = v_code and i.used_by_token is null');
    expect(block).not.toMatch(/where i\.code = p_code/);
  });

  it('arm_club_create: owner, валидация club_id, запрет дубля клуба, возврат строки', () => {
    const block = functionBlock("arm_club_create(p_club_id text, p_display_name text default '')");
    const out = returnsTableBlock(block);
    expect(out).toContain('club_id text');
    expect(out).toContain('member_id uuid');
    expect(out).toContain('role text');
    expect(block).toContain("raise exception 'invalid caller token'");
    expect(block).toContain("raise exception 'invalid club id'");
    expect(block).toContain("raise exception 'club already exists'");
    expect(block).toMatch(/p_club_id !~ '\^\[A-Za-z0-9_-\]\+\$'/);
    expect(block).toMatch(/length\(p_club_id\) not between 4 and 40/);
    expect(block).toContain("v_role text := 'owner'");
    expect(block).toContain("left(coalesce(p_display_name, ''), 80)");
    expect(block).toContain('return query select p_club_id, v_member_id, v_role;');
    // Гонка create: unique_violation (в т.ч. частичный unique owner) → 'club already exists'.
    expect(block).toContain('exception when unique_violation then');
    expect(block).toMatch(/raise exception 'club already exists';\s+end;/);
  });

  it('arm_club_invite_create: роли/TTL, owner/coach, coach не создаёт coach, код и срок', () => {
    const block = functionBlock('arm_club_invite_create(p_club_id text, p_role text, p_ttl_hours integer default 24)');
    const out = returnsTableBlock(block);
    expect(out).toContain('code text');
    expect(out).toContain('expires_at timestamptz');
    expect(block).toContain("raise exception 'invalid role'");
    expect(block).toContain("raise exception 'invalid ttl'");
    expect(block).toMatch(/p_ttl_hours < 1 or p_ttl_hours > 168/);
    expect(block).toContain("p_role not in ('coach', 'athlete', 'viewer')");
    expect(block).toContain("v_caller_role not in ('owner', 'coach')");
    expect(block).toMatch(/v_caller_role = 'coach' and p_role = 'coach'/);
    expect(block).toContain('upper(substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 12))');
    expect(block).toContain('make_interval(hours => p_ttl_hours)');
    expect(block).toContain('created_by_token');
    expect(block).toContain('v_token');
  });

  it('arm_club_invite_revoke: создатель или owner клуба, возвращает found', () => {
    const block = functionBlock('arm_club_invite_revoke(p_code text)');
    expect(block).toContain("raise exception 'invalid caller token'");
    expect(block).toContain('delete from public.arm_club_invites i');
    expect(block).toMatch(/i\.code = p_code/);
    expect(block).toContain('i.created_by_token = v_token');
    expect(block).toMatch(/m\.club_id = i\.club_id/);
    expect(block).toMatch(/m\.member_token = v_token/);
    expect(block).toContain("m.role = 'owner'");
    expect(block).toContain('return found;');
  });

  it('arm_club_member_set_role: только owner клуба, роль owner не меняется, updated_at', () => {
    const block = functionBlock('arm_club_member_set_role(p_member_id uuid, p_role text)');
    expect(block).toContain("raise exception 'invalid caller token'");
    expect(block).toContain("raise exception 'invalid role'");
    expect(block).toContain("p_role not in ('coach', 'athlete', 'viewer')");
    expect(block).toContain("raise exception 'forbidden'");
    expect(block).toContain("v_caller_role is distinct from 'owner'");
    expect(block).toContain("raise exception 'owner role cannot be changed'");
    expect(block).toMatch(/v_target_role = 'owner'/);
    expect(block).toContain('set role = p_role');
    expect(block).toContain('updated_at = now()');
    expect(block).toContain('return found;');
  });

  it('arm_club_member_remove: owner/coach удаляют, owner и coach-от-coach защищены', () => {
    const block = functionBlock('arm_club_member_remove(p_member_id uuid)');
    expect(block).toContain("raise exception 'invalid caller token'");
    expect(block).toContain("v_caller_role not in ('owner', 'coach')");
    expect(block).toMatch(/v_target_role = 'owner'/);
    expect(block).toMatch(/v_caller_role = 'coach' and v_target_role = 'coach'/);
    expect(block).toContain('delete from public.arm_club_members m');
    // found фиксируется сразу после удаления участника (последующий delete инвайтов не влияет на ответ).
    expect(block).toContain('v_removed := found;');
    expect(block).toContain('return v_removed;');
    expect(block.match(/raise exception 'forbidden'/g) || []).toHaveLength(4);
    // Удалённый участник не оставляет активных инвайтов своего токена в клубе.
    expect(block).toMatch(/v_club_id text[\s\S]*v_target_token text/);
    expect(block).toContain('delete from public.arm_club_invites i');
    expect(block).toMatch(
      /i\.club_id = v_club_id\s+and i\.created_by_token = v_target_token\s+and i\.used_by_token is null/,
    );
  });

  it('arm_club_leave: удаляет не-owner участия и возвращает row_count', () => {
    const block = functionBlock('arm_club_leave()');
    expect(block).toContain("raise exception 'invalid caller token'");
    expect(block).toContain('delete from public.arm_club_members m');
    expect(block).toMatch(/m\.member_token = v_token/);
    expect(block).toMatch(/m\.role <> 'owner'/);
    expect(block).toContain('get diagnostics v_count = row_count;');
    expect(block).toContain('return v_count;');
    // Перед выходом гасятся активные инвайты токена в клубах, где он не owner.
    expect(block).toContain('delete from public.arm_club_invites i');
    expect(block).toMatch(/i\.created_by_token = v_token\s+and i\.used_by_token is null/);
    expect(block.indexOf('delete from public.arm_club_invites i')).toBeLessThan(
      block.indexOf('delete from public.arm_club_members m'),
    );
  });

  it('arm_program_rate: звёзды 1..5, program_id, upsert по (program_id, rater_token)', () => {
    const block = functionBlock('arm_program_rate(p_program_id text, p_stars integer)');
    expect(block).toContain("raise exception 'invalid caller token'");
    expect(block).toContain("raise exception 'invalid program id'");
    expect(block).toContain("raise exception 'invalid stars'");
    expect(block).toMatch(/p_program_id !~ '\^\[a-z0-9_\]\{1,80\}\$'/);
    expect(block).toContain("p_program_id in ('__proto__', 'constructor', 'prototype')");
    expect(block).toMatch(/p_stars < 1 or p_stars > 5/);
    expect(block).toContain('on conflict (program_id, rater_token) do update');
    expect(block).toContain('stars = excluded.stars');
    expect(block).toContain('return true;');
    // Потолок 500 оценок на программу (новые голоса сверх лимита отклоняются; своя переоценка — можно).
    expect(block).toContain("raise exception 'program rating limit reached'");
    expect(block).toMatch(/>= 500 then/);
    expect(block).toContain('r.rater_token = v_token');
  });

  it('arm_program_rating_summary: публичный агрегат count/avg без токенов и x-user-token', () => {
    const block = functionBlock('arm_program_rating_summary()');
    expect(block).toContain('language sql');
    const out = returnsTableBlock(block);
    expect(out).toContain('program_id text');
    expect(out).toContain('votes integer');
    expect(out).toContain('avg numeric');
    expect(out).not.toContain('rater_token');
    expect(block).not.toContain('rater_token');
    expect(block).not.toContain('x-user-token');
    expect(block).not.toContain('current_setting');
    expect(block).toContain('avg(');
    expect(block).toContain('count(');
    expect(block).toContain('group by r.program_id');
    expect(block).toContain('round(avg(r.stars)::numeric, 2) as avg');
    // Ограничение размера ответа: топ-200 программ по числу голосов.
    expect(block).toContain('order by count(*) desc, r.program_id');
    expect(block).toContain('limit 200');
  });

  it('гранты функций: revoke all from public + grant execute to anon, authenticated для всех 10', () => {
    for (const f of FUNCTION_DEFS) {
      expect(code).toContain(`revoke all on function public.${f.name}(${f.args}) from public;`);
      expect(code).toContain(`grant execute on function public.${f.name}(${f.args}) to anon, authenticated;`);
    }
    expect(code.match(/revoke all on function\b/g) || []).toHaveLength(10);
    expect(code.match(/grant execute on function\b/g) || []).toHaveLength(10);
  });
});

describe('ARM club server v2 SQL-миграция (caller role, инвайты, имя, анти-сибил)', () => {
  it('v2-файл: шапка, additive/идемпотентность, без TODO/FIXME/DROP TABLE, без p_token и member_token в ответах', () => {
    expect(v2Sql.trimStart().startsWith('--')).toBe(true);
    expect(v2Sql).toMatch(/ARM club server v2/i);
    expect(v2Sql).toMatch(/additive/i);
    expect(v2Sql).toMatch(/x-user-token/);
    expect(v2Sql).not.toMatch(/не применять/i);
    expect(v2Sql).not.toMatch(/\bTODO\b/);
    expect(v2Sql).not.toMatch(/\bFIXME\b/);
    expect(v2Sql).not.toMatch(/\bdrop\s+table\b/i);
    expect(v2Code).not.toMatch(/\bcreate table\b(?!\s+if not exists)/i);
    expect(v2Sql).not.toContain('p_token');
    expect(v2Code).not.toContain('p_token');
    // Смена сигнатуры/returns в PostgreSQL требует drop function старой формы.
    expect(v2Code).toContain('drop function if exists public.arm_club_members_list();');
    expect(v2Code).toContain('drop function if exists public.arm_club_accept_invite(text);');
  });

  it('arm_rating_events: таблица rate-limit, индекс (member_token, created_at), RLS и revoke all без грантов/политик', () => {
    const events = tableBlockIn(v2Code, 'arm_rating_events');
    expect(events).toContain("member_token text not null check (member_token ~ '^tk_[0-9a-f]{32,64}$')");
    expect(events).toContain('program_id text not null check');
    expect(events).toContain("program_id ~ '^[a-z0-9][a-z0-9_-]{2,47}$'");
    expect(events).toContain('created_at timestamptz not null default now()');
    expect(v2Code).toContain(
      'create index if not exists idx_arm_rating_events_token_created\n  on public.arm_rating_events (member_token, created_at desc)',
    );
    expect(v2Code).toContain('alter table public.arm_rating_events enable row level security;');
    expect(v2Code).toContain('revoke all on table public.arm_rating_events from anon, authenticated, public;');
    // Ни одного прямого гранта и ни одной политики на новую таблицу.
    expect(v2Code).not.toMatch(/\bgrant\b[^;]*\bon\s+(?:table\s+)?public\.arm_rating_events\b/i);
    expect(v2Code).not.toMatch(/create policy[^;]*arm_rating_events/i);
    expect(v2Code.match(/create policy\b/g) || []).toHaveLength(0);
    expect(v2Code).not.toMatch(/\bgrant\s+(insert|update|delete|all|select)\b/i);
    expect(v2Code).not.toMatch(/\bto\s+public\b/i);
  });

  it('allowlist program_id в arm_program_ratings (CHECK) и в arm_program_rate', () => {
    expect(v2Code).toContain('alter table public.arm_program_ratings drop constraint if exists');
    expect(v2Code).toContain('arm_program_ratings_program_id_check');
    expect(v2Code).toContain("program_id ~ '^[a-z0-9][a-z0-9_-]{2,47}$'");
    expect(v2Code).toContain("program_id not in ('__proto__', 'constructor', 'prototype')");
    // Новый строгий CHECK добавляется NOT VALID: legacy-строки v1 (1..80, [a-z0-9_])
    // не валят миграцию, но все новые записи/обновления проверяются по allowlist v2.
    // Constraint пересоздаётся (drop constraint if exists → add constraint) при повторном применении.
    const dropIdx = v2Code.indexOf(
      'alter table public.arm_program_ratings drop constraint if exists arm_program_ratings_program_id_check;',
    );
    const addIdx = v2Code.indexOf('add constraint arm_program_ratings_program_id_check');
    expect(dropIdx).toBeGreaterThanOrEqual(0);
    expect(addIdx).toBeGreaterThan(dropIdx);
    expect(v2Code).toMatch(/add constraint arm_program_ratings_program_id_check\s+check \([\s\S]*?\)\s+not valid;/);
    const block = functionBlockV2('arm_program_rate(p_program_id text, p_stars integer)');
    expect(block).toContain("raise exception 'invalid_program_id'");
    expect(block).toMatch(/length\(p_program_id\) not between 3 and 48/);
    expect(block).toContain("p_program_id !~ '^[a-z0-9][a-z0-9_-]{2,47}$'");
    expect(block).toContain("p_program_id in ('__proto__', 'constructor', 'prototype')");
    expect(block).toContain("raise exception 'invalid stars'");
    expect(block).toMatch(/p_stars < 1 or p_stars > 5/);
  });

  it('arm_program_rate: rate_limited 20/час и 100/сутки для НОВЫХ оценок, переоценка лимит не тратит, потолок 500', () => {
    const block = functionBlockV2('arm_program_rate(p_program_id text, p_stars integer)');
    expect(block).toContain('security definer');
    expect(block).toContain('set search_path = public');
    expect(block).toContain("v_token !~ '^tk_[0-9a-f]{32,64}$'");
    expect(block).toContain('v_existing boolean := false;');
    expect(block).toContain('select exists (');
    expect(block).toContain('r.rater_token = v_token');
    expect(block).toContain('if not v_existing then');
    expect(block).toContain('delete from public.arm_rating_events e');
    expect(block).toContain("interval '2 days'");
    expect(block).toContain("now() - interval '1 hour'");
    expect(block).toContain("now() - interval '1 day'");
    expect(block).toContain('>= 20');
    expect(block).toContain('>= 100');
    expect(block).toContain("raise exception 'rate_limited'");
    expect(block).toContain("raise exception 'program rating limit reached'");
    expect(block).toMatch(/>= 500 then/);
    expect(block).toContain('on conflict (program_id, rater_token) do update');
    expect(block).toContain('stars = excluded.stars');
    expect(block).toContain('insert into public.arm_rating_events as e (member_token, program_id)');
    expect(block).toContain('return true;');
    // Событие лимита пишется только для новой оценки (после upsert, под тем же условием).
    expect(block.indexOf('if not v_existing then')).toBeLessThan(block.indexOf('insert into public.arm_rating_events'));
    // Гонка лимитов закрыта транзакционными advisory-lock'ами: сначала member, затем program,
    // ДО любого select/delete/insert внутри функции (иначе параллельные RPC обходят лимиты).
    const memberLock = "perform pg_advisory_xact_lock(hashtext('arm_rate_member:' || v_token));";
    const programLock = "perform pg_advisory_xact_lock(hashtext('arm_rate_program:' || p_program_id));";
    expect(block).toContain(memberLock);
    expect(block).toContain(programLock);
    const memberLockIdx = block.indexOf(memberLock);
    const programLockIdx = block.indexOf(programLock);
    expect(memberLockIdx).toBeGreaterThanOrEqual(0);
    expect(programLockIdx).toBeGreaterThan(memberLockIdx);
    // Блокировки берутся после валидации токена/program_id/stars…
    expect(block.indexOf("v_token !~ '^tk_[0-9a-f]{32,64}$'")).toBeLessThan(memberLockIdx);
    expect(block.indexOf("raise exception 'invalid_program_id'")).toBeLessThan(memberLockIdx);
    expect(block.indexOf("raise exception 'invalid stars'")).toBeLessThan(memberLockIdx);
    // …и до первого обращения к таблицам.
    for (const op of [
      'select exists (',
      'delete from public.arm_rating_events e',
      'insert into public.arm_program_ratings as r',
      'insert into public.arm_rating_events as e',
    ]) {
      const opIdx = block.indexOf(op);
      expect(opIdx, op).toBeGreaterThan(programLockIdx);
    }
  });

  it('arm_club_members_list v2: колонки is_self/caller_role в конце, старые на месте, без member_token', () => {
    const block = functionBlockV2('arm_club_members_list()');
    const out = returnsTableBlock(block);
    const idx = (col: string) => out.indexOf(col);
    for (const col of ['club_id', 'member_id', 'role', 'display_name', 'joined_at', 'is_self', 'caller_role']) {
      expect(idx(col), col).toBeGreaterThanOrEqual(0);
    }
    expect(idx('club_id')).toBeLessThan(idx('member_id'));
    expect(idx('member_id')).toBeLessThan(idx('role'));
    expect(idx('role')).toBeLessThan(idx('display_name'));
    expect(idx('display_name')).toBeLessThan(idx('joined_at'));
    expect(idx('joined_at')).toBeLessThan(idx('is_self'));
    expect(idx('is_self')).toBeLessThan(idx('caller_role'));
    expect(out).toContain('is_self boolean');
    expect(out).toContain('caller_role text');
    expect(out).not.toContain('member_token');
    expect(block).toContain('security definer');
    expect(block).toContain('set search_path = public');
    expect(block).toContain("v_token !~ '^tk_[0-9a-f]{32,64}$'");
    expect(block).toContain('(m.member_id = mine.member_id) as is_self');
    expect(block).toContain('mine.role as caller_role');
    expect(block).toContain('mine.member_token = v_token');
    expect(block).not.toMatch(/\bm\.member_token\b/);
    // В списке SELECT до FROM токена нет (member_token только в JOIN-условии).
    const selectList = block.slice(block.indexOf('select m.club_id'), block.indexOf('from public.arm_club_members m'));
    expect(selectList).not.toContain('member_token');
  });

  it('arm_club_invites_list: только active owner/coach своего клуба, без токенов', () => {
    const block = functionBlockV2('arm_club_invites_list()');
    const out = returnsTableBlock(block);
    for (const col of ['club_id text', 'code text', 'role text', 'created_at timestamptz', 'expires_at timestamptz']) {
      expect(out).toContain(col);
    }
    expect(out).not.toContain('member_token');
    expect(out).not.toContain('created_by_token');
    expect(out).not.toContain('used_by_token');
    expect(block).toContain('security definer');
    expect(block).toContain('set search_path = public');
    expect(block).toContain("v_token !~ '^tk_[0-9a-f]{32,64}$'");
    expect(block).toContain('i.used_by_token is null');
    expect(block).toContain('i.expires_at > now()');
    expect(block).toContain('m.club_id = i.club_id');
    expect(block).toContain('m.member_token = v_token');
    expect(block).toContain("m.role in ('owner', 'coach')");
    const selectList = block.slice(block.indexOf('select i.club_id'), block.indexOf('from public.arm_club_invites i'));
    expect(selectList).not.toContain('created_by_token');
    expect(selectList).not.toContain('used_by_token');
    expect(selectList).not.toContain('member_token');
  });

  it("arm_club_accept_invite v2: p_display_name default '', валидация invalid_display_name, старые проверки сохранены", () => {
    const block = functionBlockV2("arm_club_accept_invite(p_code text, p_display_name text default '')");
    const out = returnsTableBlock(block);
    for (const col of ['club_id text', 'member_id uuid', 'role text', 'display_name text']) {
      expect(out).toContain(col);
    }
    expect(out).not.toContain('member_token');
    expect(block).toContain('security definer');
    expect(block).toContain('set search_path = public');
    expect(block).toContain('#variable_conflict use_column');
    expect(block).toContain("v_name text := trim(coalesce(p_display_name, ''))");
    expect(block).toContain("if v_name <> '' and (length(v_name) > 40 or v_name ~ '[[:cntrl:]]') then");
    expect(block).toContain("raise exception 'invalid_display_name'");
    expect(block).toContain('for update');
    expect(block).toContain('used_by_token is not null');
    expect(block).toContain('expires_at <= now()');
    expect(block).toContain("raise exception 'invite is invalid or expired'");
    expect(block).toContain("raise exception 'owner role cannot be changed by invite'");
    expect(block).toContain('on conflict (club_id, member_token) do update');
    expect(block).toContain('set role = excluded.role');
    expect(block).toContain('display_name = excluded.display_name');
    expect(block).toContain('set used_by_token = v_token');
    expect(block).toContain('where i.code = v_code and i.used_by_token is null');
    expect(block).not.toMatch(/\breturn\s+[^;]*member_token/i);
  });

  it('arm_club_set_display_name: trim, 1..40, запрет управляющих символов, обновляет только свои строки', () => {
    const block = functionBlockV2('arm_club_set_display_name(p_display_name text)');
    expect(block).toContain('returns boolean');
    expect(block).toContain('security definer');
    expect(block).toContain('set search_path = public');
    expect(block).toContain("v_token !~ '^tk_[0-9a-f]{32,64}$'");
    expect(block).toContain("v_name text := trim(coalesce(p_display_name, ''))");
    expect(block).toContain("if v_name = '' or length(v_name) > 40 or v_name ~ '[[:cntrl:]]' then");
    expect(block).toContain("raise exception 'invalid_display_name'");
    expect(block).toContain('update public.arm_club_members m');
    expect(block).toContain('set display_name = v_name');
    expect(block).toContain('m.member_token = v_token');
    expect(block).toContain('return found;');
    expect(block).not.toContain('p_member_id');
  });

  it('arm_club_invite_revoke v2: создатель, owner или coach клуба', () => {
    const block = functionBlockV2('arm_club_invite_revoke(p_code text)');
    expect(block).toContain('security definer');
    expect(block).toContain('set search_path = public');
    expect(block).toContain('i.created_by_token = v_token');
    expect(block).toContain("m.role in ('owner', 'coach')");
    expect(block).toContain('m.club_id = i.club_id');
    expect(block).toContain('m.member_token = v_token');
    expect(block).toContain('return found;');
  });

  it('v2 RPC: 6 функций security definer + search_path, гранты revoke/grant execute только на них', () => {
    for (const f of FUNCTION_DEFS_V2) {
      expect(v2Code).toContain(`create or replace function public.${f.name}(${f.params})`);
      const block = functionBlockV2(`${f.name}(${f.params})`);
      expect(block).toContain('security definer');
      expect(block).toContain('set search_path = public');
      expect(v2Code).toContain(`revoke all on function public.${f.name}(${f.args}) from public;`);
      expect(v2Code).toContain(`grant execute on function public.${f.name}(${f.args}) to anon, authenticated;`);
    }
    expect(v2Code.match(/create or replace function\b/g) || []).toHaveLength(6);
    expect(v2Code.match(/security definer/g) || []).toHaveLength(6);
    expect(v2Code.match(/set search_path = public/g) || []).toHaveLength(6);
    expect(v2Code.match(/revoke all on function\b/g) || []).toHaveLength(6);
    expect(v2Code.match(/grant execute on function\b/g) || []).toHaveLength(6);
    expect(v2Code).not.toMatch(/\bgrant\s+all\b/i);
    // Возвраты не содержат токенов (проверяем return-выборки).
    const returns = v2Code.match(/\breturn(?:\s+query)?\b[^;]*;/gi) || [];
    expect(returns.length).toBeGreaterThanOrEqual(7);
    for (const stmt of returns) {
      const selectPart = stmt.split(/\bfrom\b/i)[0];
      expect(selectPart).not.toMatch(/\bmember_token\b/i);
      expect(selectPart).not.toMatch(/\brater_token\b/i);
      expect(selectPart).not.toMatch(/\bcreated_by_token\b/i);
      expect(selectPart).not.toMatch(/\bused_by_token\b/i);
    }
    expect((v2Sql.match(/x-user-token/g) || []).length).toBeGreaterThanOrEqual(8);
  });
});

describe('ARM club server v2.1 (ретенция): события лимита и истёкшие инвайты не копятся', () => {
  it('v3-файл: шапка, additive/идемпотентность, без TODO/FIXME/DROP TABLE/таблиц/политик', () => {
    expect(v3Sql.trimStart().startsWith('--')).toBe(true);
    expect(v3Sql).toMatch(/ARM club server v2\.1/i);
    expect(v3Sql).toMatch(/additive/i);
    expect(v3Sql).not.toMatch(/не применять/i);
    expect(v3Sql).not.toMatch(/\bTODO\b/);
    expect(v3Sql).not.toMatch(/\bFIXME\b/);
    expect(v3Sql).not.toMatch(/\bdrop\s+table\b/i);
    expect(v3Sql).not.toContain('p_token');
    expect(v3Code).not.toMatch(/\bcreate table\b/i);
    expect(v3Code).not.toMatch(/\balter table\b/i);
    expect(v3Code).not.toMatch(/\bcreate policy\b/i);
  });

  it('индекс по created_at: глобальная чистка старых событий идёт по индексу', () => {
    expect(v3Code).toContain('create index if not exists idx_arm_rating_events_created');
    expect(v3Code).toContain('on public.arm_rating_events (created_at)');
  });

  it('arm_program_rate v3: advisory-locks до чистки, глобальная ретенция 2 суток, лимиты и upsert сохранены', () => {
    const block = functionBlockIn(v3Sql, 'arm_program_rate(p_program_id text, p_stars integer)');
    expect(block).toContain('security definer');
    expect(block).toContain('set search_path = public');
    const memberLock = "perform pg_advisory_xact_lock(hashtext('arm_rate_member:' || v_token));";
    const programLock = "perform pg_advisory_xact_lock(hashtext('arm_rate_program:' || p_program_id));";
    const memberLockIdx = block.indexOf(memberLock);
    const programLockIdx = block.indexOf(programLock);
    expect(memberLockIdx).toBeGreaterThan(0);
    expect(programLockIdx).toBeGreaterThan(memberLockIdx);
    // Глобальная ретенция: события старше 2 суток удаляются для ВСЕХ токенов.
    const globalPrune = "delete from public.arm_rating_events e\n  where e.created_at <= now() - interval '2 days';";
    const pruneIdx = block.indexOf(globalPrune);
    expect(pruneIdx).toBeGreaterThan(programLockIdx);
    // …и до первого чтения таблиц (select exists) и вставок.
    expect(pruneIdx).toBeLessThan(block.indexOf('select exists ('));
    expect(pruneIdx).toBeLessThan(block.indexOf('insert into public.arm_program_ratings as r'));
    // Лимиты/потолок/переоценка/свойства v2 сохранены.
    expect(block).toContain("raise exception 'invalid_program_id'");
    expect(block).toContain("raise exception 'invalid stars'");
    expect(block).toContain("raise exception 'rate_limited'");
    expect(block).toContain('>= 20');
    expect(block).toContain('>= 100');
    expect(block).toContain("raise exception 'program rating limit reached'");
    expect(block).toMatch(/>= 500 then/);
    expect(block).toContain('on conflict (program_id, rater_token) do update');
    expect(block).toContain('insert into public.arm_rating_events as e (member_token, program_id)');
    expect(block).toContain('if not v_existing then');
    expect(block).toContain('return true;');
    // Собственная чистка токена тоже осталась (страховка).
    expect(block).toContain('e.member_token = v_token');
    expect(block).toContain("and e.created_at <= now() - interval '2 days'");
    // Гранты как у v2.
    expect(v3Code).toContain('revoke all on function public.arm_program_rate(text, integer) from public;');
    expect(v3Code).toContain(
      'grant execute on function public.arm_program_rate(text, integer) to anon, authenticated;',
    );
  });

  it('arm_club_invite_create v3: чистка истёкших неиспользованных инвайтов, роли/TTL сохранены', () => {
    const block = functionBlockIn(
      v3Sql,
      'arm_club_invite_create(p_club_id text, p_role text, p_ttl_hours integer default 24)',
    );
    expect(block).toContain('security definer');
    expect(block).toContain('set search_path = public');
    const prune =
      'delete from public.arm_club_invites i\n  where i.expires_at <= now()\n    and i.used_by_token is null;';
    const pruneIdx = block.indexOf(prune);
    expect(pruneIdx).toBeGreaterThan(0);
    expect(pruneIdx).toBeLessThan(block.indexOf('insert into public.arm_club_invites as i'));
    // Поведение v1 сохранено (роли, TTL, код, возврат).
    expect(block).toContain("p_role not in ('coach', 'athlete', 'viewer')");
    expect(block).toContain("v_caller_role not in ('owner', 'coach')");
    expect(block).toContain("v_caller_role = 'coach' and p_role = 'coach'");
    expect(block).toContain('p_ttl_hours < 1 or p_ttl_hours > 168');
    expect(block).toContain('return query select v_code, v_expires_at;');
    expect(v3Code).toContain('revoke all on function public.arm_club_invite_create(text, text, integer) from public;');
    expect(v3Code).toContain(
      'grant execute on function public.arm_club_invite_create(text, text, integer) to anon, authenticated;',
    );
  });

  it('v3: ровно 2 функции (security definer + search_path), гранты только на них, без grant all/to public', () => {
    expect(v3Code.match(/create or replace function\b/g) || []).toHaveLength(2);
    expect(v3Code.match(/security definer/g) || []).toHaveLength(2);
    expect(v3Code.match(/set search_path = public/g) || []).toHaveLength(2);
    expect(v3Code.match(/revoke all on function\b/g) || []).toHaveLength(2);
    expect(v3Code.match(/grant execute on function\b/g) || []).toHaveLength(2);
    expect(v3Code).not.toMatch(/\bgrant\s+all\b/i);
    expect(v3Code).not.toMatch(/\bto\s+public\b/i);
  });
});
