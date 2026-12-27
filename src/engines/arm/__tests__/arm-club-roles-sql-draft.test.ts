import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const DRAFT_REL = 'supabase/drafts/20261228_arm_club_roles.draft.sql';
const draftPath = resolve(process.cwd(), DRAFT_REL);
const migrationsDir = resolve(process.cwd(), 'supabase/migrations');
const sql = existsSync(draftPath) ? readFileSync(draftPath, 'utf8') : '';

/** SQL без строчных комментариев: проверки не должны цепляться за пояснения в шапке. */
function stripComments(src: string): string {
  return src.replace(/--[^\n]*/g, '');
}
const code = stripComments(sql);

describe('ARM club roles SQL-черновик (статические гарантии)', () => {
  it('черновик существует в supabase/drafts и НЕ лежит в supabase/migrations', () => {
    expect(existsSync(draftPath)).toBe(true);
    expect(sql.length).toBeGreaterThan(0);
    const migrations = readdirSync(migrationsDir);
    expect(migrations.filter((f) => /arm_club/i.test(f))).toEqual([]);
    expect(existsSync(resolve(migrationsDir, '20261228_arm_club_roles.draft.sql'))).toBe(false);
  });

  it('шапка честная: DRAFT, не применять без ревью и тестового проекта, нет доступа к Supabase', () => {
    expect(sql).toMatch(/DRAFT/);
    expect(sql).toMatch(/не применять/i);
    expect(sql).toContain('supabase/migrations/');
    expect(sql).toMatch(/ревью/i);
    expect(sql).toMatch(/тестовом проекте/i);
    expect(sql).toMatch(/Supabase/);
  });

  it('RLS включён для обеих таблиц; self-select политика только на arm_club_members', () => {
    expect(code).toContain('alter table public.arm_club_members enable row level security;');
    expect(code).toContain('alter table public.arm_club_invites enable row level security;');
    expect(code).toContain('create policy "arm_club_members_self_read" on public.arm_club_members');
    expect(code).toContain("current_setting('request.headers', true)::jsonb->>'x-user-token'");
    expect(code).toContain(
      "member_token = coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '')",
    );
    // На инвайтах политик нет (только одна create policy во всём файле — на members).
    const policies = code.match(/create policy\b/g) || [];
    expect(policies).toHaveLength(1);
    expect(code).not.toMatch(/create policy[^;]*on\s+public\.arm_club_invites/i);
  });

  it('таблицы: PK членства, CHECK ролей, формат токена/кода, срок инвайта', () => {
    expect(code).toContain('primary key (club_id, member_token)');
    expect(code).toContain("role text not null check (role in ('owner', 'coach', 'athlete', 'viewer'))");
    expect(code).toContain("role text not null check (role in ('coach', 'athlete', 'viewer'))");
    expect(code).toContain("member_token text not null check (member_token ~ '^tk_[0-9a-f]{32,64}$')");
    expect(code).toMatch(/code\s+text\s+primary key\s+check\s*\(\s*code\s*~\s*'\^\[A-Za-z0-9_-\]\{8,64\}\$'\s*\)/);
    expect(code).toContain('check (expires_at > created_at)');
    expect(code).toContain('created_by_token text not null');
    expect(code).toContain('used_by_token text');
    expect(code).toContain('expires_at timestamptz not null');
  });

  it('RPC: security definer + search_path, токен только из x-user-token, срок/одноразовость, upsert, список по членству', () => {
    expect(code).toContain('create or replace function public.arm_club_accept_invite(p_code text)');
    expect(code).toContain('create or replace function public.arm_club_members_list()');
    expect(code.match(/security definer/g) || []).toHaveLength(2);
    expect(code.match(/set search_path = public/g) || []).toHaveLength(2);
    expect(code).toContain(
      "v_token text := coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', '')",
    );
    expect(code).toContain("v_token !~ '^tk_[0-9a-f]{32,64}$'");
    expect(code).toContain('for update');
    expect(code).toContain('used_by_token is not null');
    expect(code).toContain('expires_at <= now()');
    expect(code).toContain('on conflict (club_id, member_token) do update set role = excluded.role');
    expect(code).toContain('update public.arm_club_invites');
    expect(code).toContain('returns table');
    expect(code).toContain('where mine.member_token = v_token');
    expect(code).toContain('m.club_id in');
    // members_list ничего не возвращает для невалидного токена.
    expect(code).toMatch(/if v_token !~ '\^tk_\[0-9a-f\]\{32,64\}\$' then\s+return;/);
  });

  it('RPC не принимают токен параметром и не возвращают member_token других участников', () => {
    // Личность вызывающего — только из заголовка x-user-token (как revoke_link_code),
    // иначе любой мог бы подставить чужой bearer-токен в RPC.
    expect(code).not.toContain('p_token');
    expect(code).not.toMatch(/arm_club_accept_invite\s*\(\s*p_token/);
    expect(code).not.toMatch(/arm_club_members_list\s*\(\s*p_token/);
    expect((code.match(/x-user-token/g) || []).length).toBeGreaterThanOrEqual(3);
    const listMatch = /create or replace function public\.arm_club_members_list\(\)[\s\S]*?\$\$;/.exec(code);
    expect(listMatch).toBeTruthy();
    const listBody = listMatch![0];
    // returns table без member_token и выборка без m.member_token (member_token остаётся
    // только во внутреннем фильтре mine.member_token = v_token).
    const returnsBlock = /returns table\s*\(([\s\S]*?)\)\s*language/i.exec(listBody);
    expect(returnsBlock).toBeTruthy();
    expect(returnsBlock![1]).not.toContain('member_token');
    expect(listBody).not.toMatch(/\bm\.member_token\b/);
    expect(listBody).toContain('mine.member_token = v_token');
    // accept_invite тоже не печатает токены в ответе/ошибках.
    const acceptMatch = /create or replace function public\.arm_club_accept_invite\(p_code text\)[\s\S]*?\$\$;/.exec(
      code,
    );
    expect(acceptMatch).toBeTruthy();
    expect(acceptMatch![0]).not.toMatch(/return\s+[^;]*member_token/i);
  });

  it('гранты на RPC: revoke all on function from public + grant execute to anon, authenticated', () => {
    expect(code).toContain('revoke all on function public.arm_club_accept_invite(text) from public;');
    expect(code).toContain('grant execute on function public.arm_club_accept_invite(text) to anon, authenticated;');
    expect(code).toContain('revoke all on function public.arm_club_members_list() from public;');
    expect(code).toContain('grant execute on function public.arm_club_members_list() to anon, authenticated;');
  });

  it('таблицы защищены: revoke all on table, только select на members, нет grant all и grant ... to public', () => {
    expect(code).toContain('revoke all on table public.arm_club_members from anon, authenticated, public;');
    expect(code).toContain('revoke all on table public.arm_club_invites from anon, authenticated, public;');
    expect(code).toContain('grant select on table public.arm_club_members to anon, authenticated;');
    expect(code).not.toMatch(/grant\s+select[^;]*on\s+(?:table\s+)?public\.arm_club_invites/i);
    expect(code).not.toMatch(/\bgrant\s+all\b/i);
    expect(code).not.toMatch(/\bgrant\b[^;]*\bto\s+public\b/i);
    expect(code).not.toMatch(/\bto\s+public\b/i);
    expect(code).not.toMatch(/\bgrant\s+(?!select\b)[^;]*\bon\s+(?:table\s+)?public\.arm_club_/i);
  });
});
