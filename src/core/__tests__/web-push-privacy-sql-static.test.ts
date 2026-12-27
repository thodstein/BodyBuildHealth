import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');
const webPushSql = read('supabase/migrations/20261221_web_push.sql');
const privacySql = read('supabase/migrations/20261221_profile_privacy.sql');
const dispatchFn = read('supabase/functions/push-dispatch/index.ts');

describe('SQL-каркас web push и приватности (статические гарантии)', () => {
  it('web_push: таблицы закрыты, служебные RPC только service_role, клиентские — anon/authenticated', () => {
    expect(webPushSql).toContain('alter table public.web_push_subscriptions enable row level security');
    expect(webPushSql).toContain('alter table public.web_push_jobs enable row level security');
    expect(webPushSql).toContain('revoke all on table public.web_push_subscriptions from anon, authenticated, public');
    expect(webPushSql).toContain('revoke all on table public.web_push_jobs from anon, authenticated, public');
    expect(webPushSql).toContain('grant execute on function public.web_push_due(integer) to service_role');
    expect(webPushSql).toContain(
      'grant execute on function public.web_push_complete(text, text, text, boolean) to service_role',
    );
    expect(webPushSql).not.toContain('grant execute on function public.web_push_due(integer) to anon');
    expect(webPushSql).toContain('security definer');
    expect(webPushSql).toContain("left(p_token, 3) <> 'tk_'");
    expect(webPushSql).toContain('web_push_sync_jobs(p_token text, p_jobs jsonb)');
    expect(webPushSql).toContain('web_push_register(');
    // Регресс: в web_push_due выходной параметр at_ms конфликтует с колонкой без алиаса.
    expect(webPushSql).not.toMatch(/where sent_at is null and at_ms\s*</);
    expect(webPushSql).toContain('where j.sent_at is null and j.at_ms < v_now_ms - 600000');
  });

  it('profile_privacy: RLS deny-all, friends/public через ACL, публичная карточка только по can_view', () => {
    expect(privacySql).toContain('alter table public.profile_privacy enable row level security');
    expect(privacySql).toContain('alter table public.profile_friends enable row level security');
    expect(privacySql).toContain('revoke all on table public.profile_privacy from anon, authenticated, public');
    expect(privacySql).toContain('revoke all on table public.profile_friends from anon, authenticated, public');
    expect(privacySql).toContain("check (level in ('private', 'friends', 'public'))");
    expect(privacySql).toContain('create or replace function public.profile_can_view(p_owner text, p_viewer text)');
    expect(privacySql).toContain('profile_public_card(p_viewer text, p_owner text)');
    expect(privacySql).toContain("kv.key = 'he_public_profile_v1'");
    expect(privacySql).toContain('security definer');
    expect(privacySql).not.toContain('grant all on table public.profile_friends');
  });

  it('cron push-dispatch: pg_cron/pg_net и Vault-секреты без литералов секретов', () => {
    const cronSql = read('supabase/migrations/20261227_web_push_cron.sql');
    expect(cronSql).toContain('create extension if not exists pg_cron');
    expect(cronSql).toContain('create extension if not exists pg_net');
    expect(cronSql).toContain("'push-dispatch-every-minute'");
    expect(cronSql).toContain("'* * * * *'");
    expect(cronSql).toContain('vault.decrypted_secrets');
    expect(cronSql).toContain("name = 'push_dispatch_secret'");
    expect(cronSql).toContain("name = 'push_dispatch_anon_key'");
  });

  it('push-dispatch: честный 503 без VAPID, VAPID через env, отправка и ack', () => {
    expect(dispatchFn).toContain('VAPID_PUBLIC_KEY');
    expect(dispatchFn).toContain('VAPID_PRIVATE_KEY');
    expect(dispatchFn).toContain("'push_not_configured'");
    expect(dispatchFn).toContain('web-push@3.6.7');
    expect(dispatchFn).toContain('/rpc/web_push_due');
    expect(dispatchFn).toContain('/rpc/web_push_complete');
    expect(dispatchFn).toContain('PUSH_DISPATCH_SECRET');
  });
});
