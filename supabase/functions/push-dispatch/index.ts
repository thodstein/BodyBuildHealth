/**
 * push-dispatch — Supabase Edge Function (Deno) для фоновых Web Push (web/TG).
 *
 * Вызывается по cron раз в минуту (Supabase Scheduled Function / pg_cron / Vercel
 * Cron). Забирает созревшие задания через RPC `web_push_due` (service_role),
 * отправляет их через VAPID + web-push и отмечает результат `web_push_complete`.
 *
 * Секреты функции (никогда не на клиенте):
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:you@example.com),
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (доступны в Edge Functions по умолчанию).
 *
 * Дополнительно: если задан `PUSH_DISPATCH_SECRET`, запрос обязан нести заголовок
 * `x-push-secret` с тем же значением (защита при ручном/внешнем cron-вызове).
 *
 * Без VAPID-ключей функция честно отвечает 503 `push_not_configured` и ничего не шлёт.
 */
import webpush from 'npm:web-push@3.6.7';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-push-secret, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

interface DueJob {
  owner_token: string;
  job_key: string;
  title: string;
  body: string;
  at_ms: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);

  const secret = (Deno.env.get('PUSH_DISPATCH_SECRET') || '').trim();
  if (secret && req.headers.get('x-push-secret') !== secret) {
    return json({ ok: false, error: 'forbidden' }, 403);
  }

  const vapidPublic = (Deno.env.get('VAPID_PUBLIC_KEY') || '').trim();
  const vapidPrivate = (Deno.env.get('VAPID_PRIVATE_KEY') || '').trim();
  const vapidSubject = (Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@example.com').trim();
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const serviceKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
  if (!vapidPublic || !vapidPrivate || !supabaseUrl || !serviceKey) {
    const missing: string[] = [];
    if (!vapidPublic) missing.push('VAPID_PUBLIC_KEY');
    if (!vapidPrivate) missing.push('VAPID_PRIVATE_KEY');
    if (!supabaseUrl) missing.push('SUPABASE_URL');
    if (!serviceKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
    return json({ ok: false, error: 'push_not_configured', missing }, 503);
  }

  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const rpcHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };

  let limit = 100;
  try {
    const raw = await req.json().catch(() => null);
    const n = Number(raw?.limit);
    if (Number.isFinite(n)) limit = Math.max(1, Math.min(500, Math.trunc(n)));
  } catch {
    /* тело не обязательно */
  }

  const dueResp = await fetch(`${supabaseUrl}/rest/v1/rpc/web_push_due`, {
    method: 'POST',
    headers: rpcHeaders,
    body: JSON.stringify({ p_limit: limit }),
  });
  if (!dueResp.ok) {
    const text = (await dueResp.text().catch(() => '')).slice(0, 300);
    return json({ ok: false, error: 'due_failed', status: dueResp.status, detail: text }, 502);
  }
  const dueJobs = (await dueResp.json().catch(() => [])) as DueJob[];
  const jobs = Array.isArray(dueJobs) ? dueJobs : [];

  let sent = 0;
  let failed = 0;
  let ackFailed = 0;
  for (const job of jobs) {
    let ok = false;
    try {
      const payload = JSON.stringify({
        title: String(job.title || 'Напоминание').slice(0, 120),
        body: String(job.body || '').slice(0, 200),
        tag: job.job_key,
        url: '/',
      });
      await webpush.sendNotification(
        {
          endpoint: job.endpoint,
          keys: { p256dh: job.p256dh, auth: job.auth },
        },
        payload,
        { TTL: 3600, urgency: 'normal' },
      );
      ok = true;
      sent += 1;
    } catch {
      ok = false;
      failed += 1;
    }
    try {
      const ack = await fetch(`${supabaseUrl}/rest/v1/rpc/web_push_complete`, {
        method: 'POST',
        headers: rpcHeaders,
        body: JSON.stringify({
          p_owner_token: job.owner_token,
          p_job_key: job.job_key,
          p_endpoint: job.endpoint,
          p_ok: ok,
        }),
      });
      if (!ack.ok) ackFailed += 1;
    } catch {
      // Claim истечёт через 2 минуты, и следующий cron повторит попытку.
      ackFailed += 1;
    }
  }

  return json({ ok: true, due: jobs.length, sent, failed, ackFailed });
});
