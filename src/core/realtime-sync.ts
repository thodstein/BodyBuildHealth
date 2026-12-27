import { createClient } from '@supabase/supabase-js';
import { db } from './db';
import { securePut } from './db-encryption';

// Realtime-подписки на labs_log/nutrition_log/diagnostics_log по умолчанию ВЫКЛЮЧЕНЫ:
// у приложения нет Supabase-auth-сессии, RLS-политика auth.uid() = user_id отклоняет
// postgres_changes, и подписки лишь бесконечно переподключаются/переjoin'ятся — это
// чистый сетевой шум. Реальная синхронизация идёт через cloud-kv (user_kv).
// Включать только явным флагом сборки VITE_SUPABASE_REALTIME_SYNC=1.
function isRealtimeEnabled(): boolean {
  return import.meta.env.VITE_SUPABASE_REALTIME_SYNC === '1';
}

const STORES = ['labs_log', 'nutrition_log', 'diagnostics_log'];

let client: ReturnType<typeof createClient> | null = null;
let subscriptions: Record<string, any> = {};

export function initRealtime(userId: string = 'user_default') {
  if (!isRealtimeEnabled()) return null;
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
  if (!supabaseUrl || !supabaseAnonKey) {
    console.warn('⚠️ Не заданы ключи Supabase для Realtime');
    return null;
  }
  // Повторный вызов не должен плодить дубли каналов: сначала гасим предыдущие подписки.
  stopRealtime();
  client = createClient(supabaseUrl, supabaseAnonKey);

  STORES.forEach((store) => {
    const channel = `public:${store}`;
    subscriptions[store] = client!
      .channel(channel)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: store, filter: `user_id=eq.${userId}` },
        async (payload) => {
          const record = (payload.new || payload.old) as any;
          if (!record) return;
          // Latest-write-wins: if local newer, skip
          const local = await db.get<any>(store, record.id);
          if (local && new Date(local.updatedAt || local.date) > new Date(record.updated_at || record.date)) return;
          try {
            await securePut(db, store, { id: record.id, ...record });
          } catch {
            await db.put(store, { id: record.id, ...record });
          }
        },
      )
      .subscribe();
  });
}

export function stopRealtime() {
  Object.values(subscriptions).forEach((sub) => sub?.unsubscribe?.());
  subscriptions = {};
  try {
    // unsubscribe() снимает канал, но сам Realtime-сокет может остаться живым —
    // при opt-in переинициализации закрываем его явно, чтобы не копить соединения.
    (client as unknown as { removeAllChannels?: () => unknown })?.removeAllChannels?.();
  } catch {
    /* no-op */
  }
  try {
    const rt = (client as unknown as { realtime?: { disconnect?: () => unknown } })?.realtime;
    rt?.disconnect?.();
  } catch {
    /* no-op */
  }
  client = null;
}
