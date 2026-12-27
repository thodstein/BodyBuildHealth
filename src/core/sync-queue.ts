import { createClient } from '@supabase/supabase-js';
import { db } from './db';

const QUEUE_STORE = 'sync_queue';
const MAX_RETRIES = 5;
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

interface QueueItem {
  id: string;
  table: string;
  data: any;
  createdAt: number;
  retries: number;
  sync_status?: string;
}

let client: ReturnType<typeof createClient> | null = null;
if (SUPABASE_URL && SUPABASE_ANON) {
  client = createClient(SUPABASE_URL, SUPABASE_ANON);
}

let inFlight: Promise<void> | null = null;

/**
 * Терминальные элементы очереди больше не отправляются: либо помечены failed,
 * либо исчерпали лимит ретраев. Храним их для диагностики.
 */
export function isQueueItemTerminal(item: any): boolean {
  if (!item || typeof item !== 'object') return false;
  if (item.sync_status === 'failed' || item.data?.sync_status === 'failed') return true;
  return typeof item.retries === 'number' && item.retries >= MAX_RETRIES;
}

export async function enqueueSync(table: string, data: any): Promise<void> {
  const item: QueueItem = {
    id: crypto.randomUUID(),
    table,
    data,
    createdAt: Date.now(),
    retries: 0,
  };
  await db.put(QUEUE_STORE, item);
  void processQueue().catch(() => undefined);
}

export function processQueue(): Promise<void> {
  if (inFlight) return inFlight;
  inFlight = processQueueInternal()
    .catch((err) => {
      console.warn('⚠️ Sync queue processing failed:', err);
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

async function processQueueInternal(): Promise<void> {
  if (!client || !navigator.onLine) return;

  let raw: unknown;
  try {
    raw = await db.getAll(QUEUE_STORE);
  } catch (err) {
    console.warn('⚠️ Sync queue read failed:', err);
    return;
  }
  const items = Array.isArray(raw) ? (raw as unknown[]) : [];
  // Битая/пустая запись в IndexedDB (null, без table/id/data) не должна валить
  // весь цикл до обработки валидных элементов. Записи с id — убираем из
  // очереди, чтобы не перечитывать их каждый цикл; null-мусор просто пропускаем.
  const pending: QueueItem[] = [];
  for (const i of items) {
    if (!i || typeof i !== 'object') continue;
    const it = i as Partial<QueueItem>;
    const invalid =
      typeof it.table !== 'string' ||
      !it.table ||
      typeof it.id !== 'string' ||
      !it.id ||
      !it.data ||
      typeof it.data !== 'object';
    if (invalid) {
      if (typeof it.id === 'string' && it.id) {
        try {
          await db.delete(QUEUE_STORE, it.id);
        } catch {
          /* не смогли — просто пропустим в этом цикле */
        }
      }
      continue;
    }
    if (!isQueueItemTerminal(it)) pending.push(it as QueueItem);
  }
  if (!pending.length) return;

  const byTable: Record<string, QueueItem[]> = {};
  pending.forEach((i) => {
    if (!byTable[i.table]) byTable[i.table] = [];
    byTable[i.table].push(i);
  });

  for (const [table, batch] of Object.entries(byTable)) {
    try {
      const { error } = await (client!.from(table) as any).upsert(
        batch.map((b) => {
          const data = b.data && typeof b.data === 'object' ? b.data : {};
          return { ...data, id: data.id || b.id };
        }),
        { onConflict: 'id' },
      );
      if (error) throw new Error(error.message);

      for (const b of batch) {
        try {
          await db.delete(QUEUE_STORE, b.id);
        } catch (err) {
          console.warn('⚠️ Sync queue cleanup failed:', err);
        }
      }
    } catch (err) {
      console.warn('⚠️ Sync batch failed:', err);
      for (const b of batch) {
        b.retries = (typeof b.retries === 'number' ? b.retries : 0) + 1;
        if (b.retries >= MAX_RETRIES) {
          b.sync_status = 'failed';
          b.data =
            b.data && typeof b.data === 'object' ? { ...b.data, sync_status: 'failed' } : { sync_status: 'failed' };
        }
        try {
          await db.put(QUEUE_STORE, b);
        } catch (writeErr) {
          console.warn('⚠️ Sync queue write failed:', writeErr);
        }
      }
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void processQueue();
  });
  setInterval(
    () => {
      void processQueue();
    },
    1000 * 60 * 5,
  );
}
