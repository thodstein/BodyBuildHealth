-- Cron для push-dispatch: pg_cron + pg_net, вызов edge-функции раз в минуту.
--
-- Секреты в файле не хранятся: ожидаются записи Supabase Vault
-- `push_dispatch_secret` (x-push-secret) и `push_dispatch_anon_key` (Bearer для
-- JWT-гейта edge-функции). Если их нет — миграция безопасно пропускает
-- планирование и пишет notice.
--
-- Применить один раз после деплоя функции и записи секретов в Vault:
--   supabase db query --linked --project-ref <ref> --file supabase/migrations/20261227_web_push_cron.sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare
  v_job bigint;
begin
  if not exists (select 1 from vault.secrets where name = 'push_dispatch_secret')
     or not exists (select 1 from vault.secrets where name = 'push_dispatch_anon_key') then
    raise notice 'web_push_cron: vault secrets push_dispatch_secret/push_dispatch_anon_key missing — cron not scheduled';
    return;
  end if;

  perform cron.unschedule(jobid) from cron.job where jobname = 'push-dispatch-every-minute';

  v_job := cron.schedule(
    'push-dispatch-every-minute',
    '* * * * *',
    $cron$
      select net.http_post(
        url := 'https://dbdavxlgbextipxpdibk.supabase.co/functions/v1/push-dispatch',
        body := '{}'::jsonb,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'push_dispatch_anon_key'), ''),
          'x-push-secret', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'push_dispatch_secret'), '')
        )
      )
    $cron$
  );
  raise notice 'web_push_cron: scheduled push-dispatch-every-minute (jobid=%)', v_job;
end $$;
