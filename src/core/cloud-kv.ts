/**
 * cloud-kv.ts — облачная синхронизация localStorage (ключи he_*) через Supabase
 * (таблица user_kv), привязанная к аккаунту Telegram.
 *
 * Принцип:
 * - идентификация: внутри Telegram Mini App Telegram сам сообщает id пользователя
 *   (одинаковый на телефоне и ПК) — никаких логинов/паролей;
 * - sync-токен: tk_<sha256(VITE_CRYPTO_KEY + ':' + tgId)> — отправляется заголовком
 *   x-user-token, RLS на стороне Supabase отдаёт пользователю только его строки;
 * - pull: при входе скачивается полный снимок, дальше — дельта: серверный RPC
 *   `user_kv_sync` отдаёт версию манифеста (отпечатки ключей), строки качаются
 *   только для изменившихся ключей; конфликт решается last-write-wins (по
 *   времени изменения каждого ключа). Пока RPC не применён — полный pull;
 * - push: перехватываются setItem/removeItem localStorage → изменённые ключи
 *   уезжают в облако с задержкой ~2.5с, при уходе со страницы — keepalive-запрос;
 * - крупные значения (фото) режутся на чанки ~100k символов; реальный chunk_count
 *   пишется только в чанк 0, неполная запись на pull пропускается и «залечивается»
 *   устройством с более свежими данными.
 *
 * Ограничение безопасности (важно): VITE_CRYPTO_KEY лежит в клиентском бандле,
 * поэтому токен защищает от случайного доступа, но не от целенаправленного
 * извлечения ключа. Для много-пользовательской безопасности следующий шаг —
 * edge function, верифицирующая Telegram initData серверным TELEGRAM_BOT_TOKEN.
 */

import { db, putSpaceRecords } from './db';
import { ARM_CONSENT_KEY, ARM_HEALTH_STORAGE_KEYS } from '../engines/arm/arm-consent';
import {
  DATA_SPACE_KEY,
  HOME_SPACE_ID,
  clearSessionSpaceData,
  clearSpaceData,
  currentSpaceId,
  deviceRawOrFallback,
  isDeviceLevelKey,
  readRegistryFromStorage,
  removeSpace,
  spaceIdOfKey,
  spaceKeyPrefix,
  toLogicalKey,
  toPhysicalKey,
  writeRegistryToStorage,
} from './data-space';
import { setSpacePurgeHandler } from './space-purge';
import {
  SPACE_TOKENS_KEY,
  listLiveSpaceTokens,
  markSpaceTokenMigrated,
  mergeSpaceTokens,
  randomSyncToken,
  removeSpaceToken,
  spaceTokenFor,
  spaceTokenRecord,
  writeSpaceTokenRecord,
} from './space-tokens';
import { COACH_AUDIT_KEY, mergeCoachAudit, serializeCoachAudit } from '../engines/coach/coach-audit.engine';

export const CHUNK_SIZE = 100_000;
const PULL_PAGE = 1000;
export const PULL_TIMEOUT_MS = 3000;
/** Максимальный бюджет авто-повтора стартового pull (растёт ×4: 3→12→48→180 с). */
const BOOT_PULL_RETRY_MAX_MS = 180_000;
export const FLUSH_DELAY_MS = 2500;
export const PULL_INTERVAL_MS = 30_000;
export const FLUSH_BACKOFF_MAX_MS = 10 * 60_000;
/** Максимальная пауза фонового pull, пока версия на сервере не меняется (не жжём egress). */
export const PULL_IDLE_MAX_MS = 5 * 60_000;
/** Как часто фоном опрашивать токены чужих пространств (ростер тренера), не чаще. */
export const SPACE_TOKEN_POLL_INTERVAL_MS = 3 * 60_000;
/** Минимальный зазор между фоновыми pull от focus/visibility/online (склейка событий). */
const BACKGROUND_PULL_MIN_GAP_MS = 5_000;
const KEEPALIVE_MAX_BYTES = 48_000;
export const META_KEY = 'he_sync_meta_v1';
/** Дельта-состояние Supabase-транспорта (версия + отпечатки ключей по токенам). Не синкается. */
export const DELTA_STATE_KEY = 'he_sync_delta_v1';
/** До какого времени не дёргать RPC user_kv_sync (функции ещё нет в проекте). Не синкается. */
export const DELTA_RPC_BACKOFF_KEY = 'he_sync_delta_rpc_until_v1';
const CONFLICT_WINDOW_MS = 500;

/** IndexedDB-хранилища с реальными пользовательскими данными (анализы, курс, дневник силы). */
export const IDB_STORES = ['labs_log', 'course_log', 'workout_log', 'training_log', 'cardio_sessions'] as const;
export const IDB_META_KEY = 'he_sync_meta_idb_v1';
const IDB_KV_PREFIX = 'idb:';

/** Ключ локально хранимого tg-токена после привязки АПК кодом (не синкается). */
export const LINKED_TG_TOKEN_KEY = 'he_sync_tg_token_v1';

/**
 * Отложенная уборка облака: «удалил данные атлета» без сети в этот момент.
 *
 * Молча «не смогли — пропустили» здесь нельзя: тренер уверен, что удалил, а
 * телефон атлета продолжает жить своей копией (и доступ у него остаётся). Поэтому
 * просьба пишется сюда вместе с токеном пространства — после удаления записи
 * токена взять его будет негде — и повторяется, пока не выйдет.
 */
export const PURGE_PENDING_KEY = 'he_sync_purge_pending_v1';
/** Ключи, ожидающие выгрузки в облако (переживают перезапуск/таймаут стартового pull). */
export const PENDING_DIRTY_KEY = 'he_sync_pending_dirty_v1';

/** Ключи, которые НЕ синхронизируются (сессия/ключи шифрования/синк-внутренности). */
export const EXCLUDED_KEYS = new Set([
  'he_session_v2',
  'he_crypto_key',
  'he_last_active',
  // PIN режима тренера — свойство УСТРОЙСТВА, а не аккаунта. Синкать хэш PIN
  // значит: включил на телефоне — заблокировал себя на планшете, а слабый
  // хэш (на старых WebView) уехал бы в облако. Граница защиты — устройство.
  'he_coach_lock',
  // Реестр пространств — свойство УСТРОЙСТВА. Если его синкать, переключение на
  // атлета уедет в облако и на другом устройстве приложение откроется «в
  // пространстве атлета», которого там нет: пустой профиль вместо своих данных.
  DATA_SPACE_KEY,
  META_KEY,
  DELTA_STATE_KEY,
  DELTA_RPC_BACKOFF_KEY,
  IDB_META_KEY,
  LINKED_TG_TOKEN_KEY,
  PURGE_PENDING_KEY,
  PENDING_DIRTY_KEY,
  // Кэши/производные и устройство-локальные данные: их перезапись — это не
  // изменение данных пользователя. Если их синкать, каждый новый товар/поиск/
  // снимок профиля (50–150 КБ) уезжает в user_kv целиком (DELETE+POST), а затем
  // любое устройство скачивает это эхом через общий манифест — лишний egress.
  'he_retail_search_cache_v2',
  'he_off_cache',
  'he_workout_progress_cache',
  'he_workout_stats_cache',
  'he_profile_snapshots_v1',
  'he_crash_reports',
  'he_search_history',
  'he_training_planning_track',
  'he_widget_fallback_queue',
  // Web push подписка (endpoint/ключи браузера) и подпись последней загрузки
  // заданий — свойство конкретного устройства/браузера, не аккаунта.
  'he_web_push_v1',
  'he_web_push_sync_sig_v1',
]);
export const EXCLUDED_PREFIXES = [
  'he_sync_ts_',
  'he_draft_',
  'he_nav_',
  'he_admin_',
  'he_data_space_',
  // Очередь/снимки виджет-моста — свойство конкретного устройства, не аккаунта.
  'he_widget_fallback_',
];

/**
 * Служебная строка «доступ отозван» — лежит в облаке под токеном ПРОСТРАНСТВА.
 *
 * Зачем: тренер удалил атлета (или сменил код), а на телефоне атлета осталась
 * локальная копия. Просто удалить строки из облака нельзя — телефон этого не
 * увидит и продолжит показывать данные. Маркер переживает очистку (его ключ не
 * попадает под префиксы пространства) и говорит телефону: сотри это пространство
 * и вернись к своим данным.
 */
export const REVOKED_KEY_PREFIX = 'he_sys_revoked__';

export function spaceRevokedKey(spaceId: string): string {
  return REVOKED_KEY_PREFIX + spaceId;
}

export interface KvRow {
  id: string;
  key: string;
  chunk_index: number;
  chunk_count: number;
  value: string;
  updated_at: string;
}

export type KvSyncStatus = 'off' | 'idle' | 'syncing' | 'error';

export interface KvSyncState {
  status: KvSyncStatus;
  lastSyncAt?: number;
  lastPullAt?: number;
  error?: string;
  /** Появились данные с другого устройства — ждут перезагрузки/применения пользователем. */
  pendingUpdate?: { applied: number; at: number };
}

/** Необязательные подсказки транспорту от ядра синхронизации. */
export interface KvPullOptions {
  /** Полный снимок без дельта-оптимизации (миграция/копирование/очистка пространств). */
  full?: boolean;
  /**
   * Полный набор ключей токена на сервере. Дельта-транспорт вызывает его и когда
   * изменившихся строк нет; фейковые транспорты в тестах могут не вызывать —
   * тогда ядро берёт ключи из доставленных строк (прежнее поведение).
   */
  onRemoteKeys?: (keys: string[]) => void;
  /**
   * Транспорт может отложить фиксацию дельта-версии до подтверждения, что ядро
   * применило доставленные строки. Ядро вызывает commit() после успешного apply;
   * при сбое цикла commit не вызывается и следующий pull повторит доставку.
   * `skippedKeys` — ключи, которые ядро сознательно не применило (чужое
   * пространство/неизвестный атлет/необработанный маркер): транспорт запоминает
   * их отпечатки как stale и доставляет строки повторно, когда это безопасно.
   */
  onDeferredCommit?: (commit: (info?: KvCommitInfo) => void) => void;
  /**
   * Ключи, которые ядро сейчас не применит (например, домашние ключи, пока
   * открыто пространство атлета). Транспорт не качает их значения, запоминает
   * отпечатки как stale и докачивает, когда предикат перестанет их скрывать.
   */
  skipKey?: (key: string) => boolean;
  /** Отмена сетевых шагов (таймаут стартового pull): зависший fetch не должен докачивать в фоне. */
  signal?: AbortSignal;
}

/** Что ядро не применило в этом цикле (ключи остаются «грязными» в дельте). */
export interface KvCommitInfo {
  skippedKeys?: Iterable<string>;
}

/** Транспорт вынесен в интерфейс — тесты подставляют фейковый. */
export interface KvTransport {
  pull(
    token: string,
    onRows: (rows: KvRow[]) => void,
    onServerNow?: (ms: number) => void,
    opts?: KvPullOptions,
  ): Promise<void>;
  replaceKey(rows: KvRow[]): Promise<void>;
  removeKey(token: string, key: string): Promise<void>;
  /** Пачкой: все ключи с префиксом (нужно для «удалил данные атлета»). */
  removePrefix?(token: string, prefix: string): Promise<void>;
  keepAlivePush(rows: KvRow[]): void;
}

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

let state: KvSyncState = { status: 'off' };
const listeners = new Set<(s: KvSyncState) => void>();

let token = '';
let transport: KvTransport | null = null;
let started = false;
let flushing = false;
let lifecycleAttached = false;
/** Поколение синка: stopKvSync/initKvSync увеличивают его, чтобы старые pull/flush/IDB/purge не трогали новое состояние. */
let syncGeneration = 0;

let idbBusy = false;
let idbEnabled = false;

/**
 * Владелец текущего in-flight прогона (symbol-токен): старый прогон после
 * stop/перелинковки не должен сбрасывать флаги/мету нового поколения.
 */
let activeFlushRun: object | null = null;
let activePullRun: object | null = null;
let activeIdbPushRun: object | null = null;

/** Адаптер IndexedDB — тесты подставляют фейковый. */
export interface IdbAdapter {
  getAll(store: string): Promise<any[]>;
  get(store: string, id: string): Promise<any | undefined>;
  put(store: string, rec: any): Promise<void>;
  delete(store: string, id: string): Promise<void>;
}

const defaultIdbAdapter: IdbAdapter = {
  async getAll(store) {
    try {
      return (await db.getAll(store)) || [];
    } catch {
      return [];
    }
  },
  async get(store, id) {
    try {
      return await db.get(store, id);
    } catch {
      return undefined;
    }
  },
  async put(store, rec) {
    try {
      await db.put(store, rec);
    } catch {
      /* DB not init */
    }
  },
  async delete(store, id) {
    try {
      await db.delete(store, id);
    } catch {
      /* DB not init */
    }
  },
};

let idbAdapter: IdbAdapter = defaultIdbAdapter;

/** Серверные часы (калибруются из HTTP Date-заголовка при pull). */
let skewMs = 0;

/** key → локальный mtime (мс). Персистится в he_sync_meta_v1. */
let mtimes = new Map<string, number>();
const dirty = new Set<string>();
/** Зеркало dirty для персиста в localStorage (PENDING_DIRTY_KEY): новые ключи не теряются после перезапуска. */
const pendingDirty = new Set<string>();
/** Стартовый pull ещё идёт: flush до его завершения запрещён (иначе dirty уйдёт в обход LWW). */
let bootPullInProgress = false;

/** IndexedDB: kvKey (idb:<store>:<id>) → { sig, ts, deleted? } — последняя известная сигнатура и время. */
let idbMeta = new Map<string, { sig: string; ts: number; deleted?: boolean }>();
/** В idbMeta есть изменения, ещё не записанные в localStorage (нужно при stop/re-init). */
let idbMetaDirty = false;

let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushRetryTimer: ReturnType<typeof setTimeout> | null = null;
let flushFailStreak = 0;
let flushBackoffUntil = 0;
let metaTimer: ReturnType<typeof setTimeout> | null = null;
let pullInterval: ReturnType<typeof setInterval> | null = null;
let pullTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
/** Фоновый цикл pull: один прогон за раз, склейка событий, адаптивная пауза. */
let backgroundSyncRun: object | null = null;
let lastBackgroundSyncAt = 0;
let idlePullStreak = 0;
let nextBackgroundPullAt = 0;
let backgroundIntervalBaseMs = PULL_INTERVAL_MS;
/** Последний keepalive-сброс (pagehide/beforeunload приходят парой — шлём один раз). */
let keepAliveLastAt = 0;
/** Когда фоном последний раз опрашивали токен чужого пространства. */
const spaceTokenLastPullAt = new Map<string, number>();

let reloadFn: () => void = () => {
  try {
    if (typeof location !== 'undefined') location.reload();
  } catch {
    /* no-op */
  }
};

let installed = false;
/** Локальные правки трекаются хуком и при временно выключенном синке (timeout стартового pull):
 *  mtimes/dirty сохраняются, flush/pull не запускаются до успешного retry/перезапуска. */
let tracking = false;
let retryInit: { userId: string; opts?: KvInitOptions } | null = null;
let retryTimer: ReturnType<typeof setInterval> | null = null;
const origSetItem = typeof localStorage !== 'undefined' ? localStorage.setItem.bind(localStorage) : null;
const origRemoveItem = typeof localStorage !== 'undefined' ? localStorage.removeItem.bind(localStorage) : null;
const origGetItem = typeof localStorage !== 'undefined' ? localStorage.getItem.bind(localStorage) : null;

/**
 * Методы, которые оборачивает хук. Снимаем их В МОМЕНТ установки хука, а не при
 * импорте модуля: к этому времени шов пространств данных уже стоит (он ставится
 * первым импортом приложения), поэтому цепочка получается
 * «хук синка → шов пространств → сырое хранилище». Если снять методы при импорте,
 * хук мог бы писать в домашнее пространство даже под атлетом.
 */
let hookOrig: {
  set: ((k: string, v: string) => void) | null;
  remove: ((k: string) => void) | null;
  get: ((k: string) => string | null) | null;
} = { set: origSetItem, remove: origRemoveItem, get: origGetItem };

/** Признак «пишем сами из pull()» — такие записи не считаются локальной правкой. */
let applyingRemote = false;

/** Признак «идёт сетевой pull» — правки, сделанные в это время, не должны затираться. */
let pulling = false;
const dirtyDuringPull = new Set<string>();

/* ------------------------------------------------------------------ */
/* Публичное API                                                       */
/* ------------------------------------------------------------------ */

export function onKvSyncStatus(cb: (s: KvSyncState) => void): () => void {
  listeners.add(cb);
  cb(state);
  return () => {
    listeners.delete(cb);
  };
}

export function getKvSyncState(): KvSyncState {
  return { ...state };
}

export function isKvSyncEnabled(): boolean {
  return state.status !== 'off';
}

/** Настроено ли облако в этой сборке (есть URL и anon-ключ Supabase). */
export function isKvCloudConfigured(): boolean {
  return !!(SUPABASE_URL && SUPABASE_ANON);
}

/** Прочитать сохранённый tg-токен привязки АПК (null — не привязано). */
/** Активный sync-токен облака (привязанный или текущей сессии) либо null. */
export function getActiveSyncToken(): string | null {
  const linked = getLinkedTgToken();
  if (linked) return linked;
  if (typeof token === 'string' && token.startsWith('tk_')) return token;
  return null;
}

export function getLinkedTgToken(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const v = localStorage.getItem(LINKED_TG_TOKEN_KEY);
    return v && v.startsWith('tk_') ? v : null;
  } catch {
    return null;
  }
}

/** Сохранить tg-токен после ввода кода (не синкается — в EXCLUDED_KEYS). */
export function saveLinkedTgToken(tgToken: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!tgToken || !tgToken.startsWith('tk_')) return;
    localStorage.setItem(LINKED_TG_TOKEN_KEY, tgToken);
  } catch {
    /* quota — честно никак */
  }
}

/** Отвязать АПК от ТГ-аккаунта (локальные данные остаются, облако больше не тянется). */
export function clearLinkedTgToken(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(LINKED_TG_TOKEN_KEY);
  } catch {
    /* no-op */
  }
}

/**
 * Полностью остановить облачный синк (кнопка «Отвязать»): снимаем токен привязки,
 * транспорт, started, dirty и все таймеры, статус честно переводим в off.
 * Локальные данные не трогаем — они остаются на телефоне.
 */
export function stopKvSync(): void {
  syncGeneration++;
  tracking = false;
  retryInit = null;
  bootPullInProgress = false;
  clearRetryTimer();
  backgroundSyncRun = null;
  lastBackgroundSyncAt = 0;
  idlePullStreak = 0;
  nextBackgroundPullAt = 0;
  keepAliveLastAt = 0;
  spaceTokenLastPullAt.clear();
  // Сначала сохраняем отложенную мету (mtime в localStorage/IDB). Иначе правка,
  // отмеченная dirty незадолго до stop (<300мс debounce), потеряет mtime:
  // re-link loadMeta прочитает старую мету и pull затрёт локальные данные.
  flushPendingMetaWrites();
  started = false;
  flushing = false;
  activeFlushRun = null;
  token = '';
  transport = null;
  clearLinkedTgToken();
  dirty.clear();
  pendingDirty.clear();
  persistPendingDirty();
  pulling = false;
  activePullRun = null;
  applyingRemote = false;
  dirtyDuringPull.clear();
  idbEnabled = false;
  idbBusy = false;
  activeIdbPushRun = null;
  if (flushTimer != null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  clearFlushRetryTimer();
  flushFailStreak = 0;
  flushBackoffUntil = 0;
  if (metaTimer != null) {
    clearTimeout(metaTimer);
    metaTimer = null;
  }
  if (pullInterval != null) {
    clearInterval(pullInterval);
    pullInterval = null;
  }
  if (pullTimeoutTimer != null) {
    clearTimeout(pullTimeoutTimer);
    pullTimeoutTimer = null;
  }
  state = { status: 'off' };
  listeners.forEach((l) => {
    try {
      l(state);
    } catch {
      /* no-op */
    }
  });
}

/**
 * Инициализация синка. Вызывается после успешного входа (auth-module).
 * userId — локальный id пользователя вида 'tg_<telegramId>'.
 */
interface KvInitOptions {
  transport?: KvTransport;
  token?: string;
  flushDelayMs?: number;
  pullIntervalMs?: number;
  reloadFn?: () => void;
  idbAdapter?: IdbAdapter;
  /** Бюджет стартового pull (по умолчанию PULL_TIMEOUT_MS); тесты могут уменьшить. */
  pullTimeoutMs?: number;
}

function clearRetryTimer(): void {
  if (retryTimer != null) {
    clearInterval(retryTimer);
    retryTimer = null;
  }
}

/** Гонка промиса с таймаутом (без отмены самого промиса) — для стартовых сетевых шагов. */
async function waitAtMost(promise: Promise<unknown>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      promise.then(
        () => undefined,
        () => undefined,
      ),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, Math.max(1, ms));
      }),
    ]);
  } finally {
    if (timer != null) clearTimeout(timer);
  }
}

export async function initKvSync(userId: string, opts?: KvInitOptions): Promise<KvSyncState> {
  // Прямой повторный init (без stop) — это новый прогон: увеличиваем поколение
  // и снимаем старые in-flight флаги/таймеры, иначе старый pull/flush/IDB/purge
  // успеет дописать строки, мету или сбросить флаги уже нового прогона.
  syncGeneration++;
  clearRetryTimer();
  retryInit = null;
  bootPullInProgress = false;
  backgroundSyncRun = null;
  lastBackgroundSyncAt = 0;
  idlePullStreak = 0;
  nextBackgroundPullAt = 0;
  keepAliveLastAt = 0;
  spaceTokenLastPullAt.clear();
  const gen = syncGeneration;
  flushPendingMetaWrites();
  started = false;
  flushing = false;
  activeFlushRun = null;
  token = '';
  transport = null;
  pulling = false;
  activePullRun = null;
  applyingRemote = false;
  dirtyDuringPull.clear();
  idbEnabled = false;
  idbBusy = false;
  activeIdbPushRun = null;
  if (flushTimer != null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  clearFlushRetryTimer();
  flushFailStreak = 0;
  flushBackoffUntil = 0;
  if (metaTimer != null) {
    clearTimeout(metaTimer);
    metaTimer = null;
  }
  if (pullInterval != null) {
    clearInterval(pullInterval);
    pullInterval = null;
  }
  if (pullTimeoutTimer != null) {
    clearTimeout(pullTimeoutTimer);
    pullTimeoutTimer = null;
  }
  const hasEnv = !!(SUPABASE_URL && SUPABASE_ANON);
  if (!opts?.transport && !hasEnv) {
    setState({ status: 'off', error: undefined });
    return state;
  }
  const tgId = userId.startsWith('tg_') ? userId.slice(3) : '';
  // Один аккаунт = один токен: `tg_<id>` у Telegram, `dev_<uuid>` у АПК/веба.
  // Явный токен (привязка кодом) главнее — устройство становится вторым экраном
  // того же Telegram-аккаунта.
  const identity = tgId || userId.trim();
  if (!identity && !opts?.token && !opts?.transport) {
    setState({ status: 'off', error: undefined });
    return state;
  }
  const bailOff = (): KvSyncState => {
    // stopKvSync уже перевёл состояние в off (и, возможно, запустил новый синк) —
    // старый init не имеет права трогать ни состояние, ни таймеры.
    if (gen === syncGeneration) setState({ status: 'off', error: undefined });
    return { status: 'off' };
  };
  installHook();
  // «Удалил данные атлета» должно унести и облачную копию: локальная очистка
  // просит об этом через крошечный канал (space-purge), чтобы экран профиля не
  // тянул supabase-js.
  setSpacePurgeHandler(async (ids) => {
    await purgeSpacesFromCloud(ids);
  });
  try {
    const nextToken = opts?.token || (identity ? await deriveSyncToken(identity) : '');
    if (gen !== syncGeneration) return bailOff();
    if (!nextToken) {
      setState({ status: 'off', error: undefined });
      return state;
    }
    token = nextToken;
    if (opts?.transport) {
      transport = opts.transport;
    } else {
      transport = new SupabaseKvTransport();
    }
  } catch (e) {
    if (gen !== syncGeneration) return bailOff();
    setState({ status: 'error', error: (e as Error)?.message || 'kv init failed' });
    return state;
  }
  loadMeta();
  loadIdbMeta();
  loadPendingDirty();
  if (gen !== syncGeneration) return bailOff();
  started = true;
  tracking = true;
  // Отложенные удаления из облака (сеть была недоступна в момент удаления) —
  // доводим до конца до pull, чтобы уборка не «воскресла» обратно. Сетевой шаг
  // ограничен тем же бюджетом, что и стартовый pull (зависший fetch не должен
  // задерживать первый рендер/watchdog).
  await waitAtMost(flushPendingPurges(), opts?.pullTimeoutMs ?? PULL_TIMEOUT_MS);
  if (gen !== syncGeneration) return bailOff();
  const flushDelay = opts?.flushDelayMs ?? FLUSH_DELAY_MS;
  setFlushDelay(flushDelay);
  if (opts?.reloadFn) reloadFn = opts.reloadFn;
  if (opts?.idbAdapter) idbAdapter = opts.idbAdapter;
  idbEnabled = true;
  bootPullInProgress = true;
  const pulled = await pullWithTimeout(opts?.pullTimeoutMs ?? PULL_TIMEOUT_MS);
  if (gen === syncGeneration) bootPullInProgress = false;
  if (gen !== syncGeneration) return bailOff();
  if (!pulled) {
    // Синк выключен до retry/перезапуска, но локальные правки продолжают
    // трекаться (tracking): mtimes/dirty сохранятся, следующий pull учтёт их.
    // Бюджет повтора растёт ×4 (3→12→48→180 с): иначе на медленном канале/
    // большом аккаунте первичный снимок никогда не доедет — каждые 30 с
    // таймаут 3 с, строки выбрасываются и те же страницы качаются заново.
    const failedBudget = opts?.pullTimeoutMs ?? PULL_TIMEOUT_MS;
    retryInit = {
      userId,
      opts: { ...opts, pullTimeoutMs: Math.min(failedBudget * 4, BOOT_PULL_RETRY_MAX_MS) },
    };
    retryTimer = setInterval(() => {
      if (!retryInit) return;
      void syncKvNow().catch(() => {});
    }, opts?.pullIntervalMs ?? PULL_INTERVAL_MS);
    // В Node не держим event loop тестов живым из-за авто-retry (в браузере нет unref).
    (retryTimer as unknown as { unref?: () => void })?.unref?.();
    return state;
  }
  // Стартовый pull мог разрешить конфликт в пользу облака — снимаем такие ключи с очереди.
  // Оставшиеся dirty (включая новые локальные ключи из timeout-сессии/прошлого запуска) уйдут в flush.
  let pendingChanged = false;
  for (const k of Array.from(pendingDirty)) {
    if (!dirty.has(k)) {
      pendingDirty.delete(k);
      pendingChanged = true;
    }
  }
  if (pendingChanged) persistPendingDirty();
  lastBackgroundSyncAt = Date.now();
  idlePullStreak = 0;
  nextBackgroundPullAt = 0;
  void flush();
  attachLifecycle(opts?.pullIntervalMs ?? PULL_INTERVAL_MS);
  setState({ status: 'idle', lastPullAt: state.lastPullAt, error: undefined });
  return state;
}

/** Принудительная загрузка из облака (фоновый pull; при новых данных — флаг pendingUpdate). */
export async function pullKvNow(): Promise<number> {
  return pull({ reload: true });
}

/** Принудительная выгрузка изменённых ключей. */
export async function flushKvNow(): Promise<void> {
  // Явный жест пользователя обходит паузу ошибок flush (сеть могла починиться).
  await flush(true);
}

/**
 * Явный touch ключей для кнопок «синхронизировать сейчас».
 * Обходит value-diff (перезапись теми же данными иначе не считается правкой —
 * анти-отскок), поэтому вызывать ТОЛЬКО по жесту пользователя, не в эффектах.
 * Исключённые ключи молча пропускаются.
 */
export function touchKvKeys(keys: string[]): void {
  try {
    let touched = false;
    for (const k of keys || []) {
      if (typeof k !== 'string' || !k) continue;
      const sk = syncKey(k);
      if (isKvExcludedKey(toLogicalKey(sk))) continue;
      dirty.add(sk);
      pendingDirty.add(sk);
      touched = true;
    }
    if (touched) {
      persistPendingDirty();
      scheduleFlush();
    }
  } catch {
    /* no-op */
  }
}

/** Принудительная синхронизация (кнопка в шапке): выгрузка локального + загрузка из облака. */
export async function syncKvNow(): Promise<number> {
  // После таймаута стартового pull синк выключен, но параметры init сохранены:
  // повторная попытка переинициализирует синк (с тем же бюджетом) и при успехе
  // подключает lifecycle/pull-интервал; при неудаче бросаем — UI покажет ошибку.
  if (retryInit) {
    const { userId, opts } = retryInit;
    await initKvSync(userId, opts);
    const st = getKvSyncState();
    if (st.status === 'error') throw new Error(st.error || 'sync unavailable');
    return 1;
  }
  const gen = syncGeneration;
  await flush(true);
  if (gen !== syncGeneration) return 0;
  return pullKvNow();
}

/** Локальные ключи текущего пространства, которые имеют право уехать в облако. */
function collectPushableKeys(): string[] {
  const out: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('he_')) continue;
      if (isKvExcludedKey(toLogicalKey(k))) continue;
      // Чужие пространства не трогаем: их ключи уедут, когда в них зайдут.
      if (!_ownsKvKey(k)) continue;
      out.push(k);
    }
  } catch {
    /* нет localStorage — нечего выгружать */
  }
  return out;
}

/** Сколько локальных ключей готовы к выгрузке (для подписи кнопки в UI). */
export function countPushableKvKeys(): number {
  return collectPushableKeys().length;
}

/**
 * Полная повторная выгрузка текущего пространства.
 *
 * Зачем отдельно от `syncKvNow`: обычный flush отправляет только «грязные»
 * ключи, а их правка отслеживается по значению. Если облако получило версию,
 * которую локально уже не считают изменённой (ручные правки через экспорт,
 * сбой ровно между записью и выгрузкой), синхронизация навсегда расходится —
 * обе стороны молчат. Здесь мы честно помечаем ВСЁ изменённым и перезаписываем
 * облако локальной версией (локальные данные — источник правды по кнопке).
 */
export async function forcePushAllKv(): Promise<number> {
  if (!started || !token) return 0;
  const keys = collectPushableKeys();
  if (!keys.length) return 0;
  const now = serverNowMs();
  for (const k of keys) {
    dirty.add(k);
    pendingDirty.add(k);
    mtimes.set(k, now);
  }
  persistMeta();
  persistPendingDirty();
  // Явная перевыгрузка обходит паузу ошибок flush; результат честный: если
  // сервер отказал/офлайн и dirty остались, не сообщаем «облако перезаписано».
  await flush(true);
  if (dirty.size > 0 || state.status === 'error') return 0;
  return keys.length;
}

/** Best-effort выгрузка маленьких изменений (pagehide/beforeunload). */
export function flushKvKeepAlive(): void {
  keepAliveFlush();
}

/** Перезагрузка приложения по кнопке «Обновить» (данные уже записаны локально). */
export function reloadKvView(): void {
  try {
    reloadFn();
  } catch {
    /* no-op */
  }
}

/** Снять флаг «есть обновления» (например, после нажатия ✕ в баннере). */
export function clearKvPendingUpdate(): void {
  if (state.pendingUpdate) setState({ ...state, pendingUpdate: undefined });
}

/** Сброс состояния (используется только в тестах). */
export function _resetKvForTests(): void {
  syncGeneration++;
  tracking = false;
  retryInit = null;
  bootPullInProgress = false;
  clearRetryTimer();
  started = false;
  flushing = false;
  activeFlushRun = null;
  token = '';
  transport = null;
  dirty.clear();
  pendingDirty.clear();
  mtimes = new Map();
  lifecycleAttached = false;
  skewMs = 0;
  backgroundSyncRun = null;
  lastBackgroundSyncAt = 0;
  idlePullStreak = 0;
  nextBackgroundPullAt = 0;
  backgroundIntervalBaseMs = PULL_INTERVAL_MS;
  keepAliveLastAt = 0;
  spaceTokenLastPullAt.clear();
  deltaRpcUnavailableUntil = 0;
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(DELTA_RPC_BACKOFF_KEY);
  } catch {
    /* no-op */
  }
  idbAdapter = defaultIdbAdapter;
  idbBusy = false;
  activeIdbPushRun = null;
  idbEnabled = false;
  idbMeta = new Map();
  idbMetaDirty = false;
  state = { status: 'off' };
  setSpacePurgeHandler(null);
  applyingRemote = false;
  pulling = false;
  activePullRun = null;
  spacePullCursor = 0;
  dirtyDuringPull.clear();
  reloadFn = () => {
    try {
      if (typeof location !== 'undefined') location.reload();
    } catch {
      /* no-op */
    }
  };
  if (flushTimer != null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  clearFlushRetryTimer();
  flushFailStreak = 0;
  flushBackoffUntil = 0;
  if (metaTimer != null) {
    clearTimeout(metaTimer);
    metaTimer = null;
  }
  if (pullInterval != null) {
    clearInterval(pullInterval);
    pullInterval = null;
  }
  if (pullTimeoutTimer != null) {
    clearTimeout(pullTimeoutTimer);
    pullTimeoutTimer = null;
  }
  if (installed && typeof localStorage !== 'undefined') {
    try {
      // Возвращаем ровно те методы, которые обернули (под швом — методы шва).
      localStorage.setItem = hookOrig.set ?? origSetItem ?? localStorage.setItem;
      localStorage.removeItem = hookOrig.remove ?? origRemoveItem ?? localStorage.removeItem;
    } catch {
      /* no-op */
    }
    installed = false;
  }
  hookOrig = { set: origSetItem, remove: origRemoveItem, get: origGetItem };
  state = { status: 'off' };
  listeners.clear();
}

/* ------------------------------------------------------------------ */
/* Чистые хелперы (покрыты тестами)                                    */
/* ------------------------------------------------------------------ */

const ARM_HEALTH_KEY_SET = new Set<string>(ARM_HEALTH_STORAGE_KEYS as readonly string[]);

export function isKvExcludedKey(k: string): boolean {
  // Ключ может прийти физическим (из облака): исключения заданы логическими именами.
  const key = toLogicalKey(k);
  if (EXCLUDED_KEYS.has(key)) return true;
  for (const p of EXCLUDED_PREFIXES) {
    if (key.startsWith(p)) return true;
  }
  // ARM health-ключи не уезжают в облако и не подтягиваются из него без явного
  // согласия ARM на этом устройстве (локальный маркер he_arm_consent_v1 === '1').
  if (ARM_HEALTH_KEY_SET.has(key)) {
    try {
      if (typeof localStorage === 'undefined' || localStorage.getItem(ARM_CONSENT_KEY) !== '1') return true;
    } catch {
      return true;
    }
  }
  return false;
}

/** Разбивка строки на чанки без разрыва суррогатных пар (эмодзи). */
export function chunkValue(value: string): string[] {
  if (value.length <= CHUNK_SIZE) return [value];
  const chunks: string[] = [];
  let i = 0;
  while (i < value.length) {
    let end = Math.min(i + CHUNK_SIZE, value.length);
    if (end < value.length) {
      const c = value.charCodeAt(end - 1);
      if (c >= 0xd800 && c <= 0xdbff) end -= 1;
    }
    chunks.push(value.slice(i, end));
    i = end;
  }
  return chunks;
}

export function joinChunks(rows: KvRow[]): string {
  return rows
    .slice()
    .sort((a, b) => a.chunk_index - b.chunk_index)
    .map((r) => r.value)
    .join('');
}

export function pickConflict(localMtimeMs: number, remoteTsMs: number): 'local' | 'remote' | 'none' {
  if (localMtimeMs === 0) return remoteTsMs > 0 ? 'remote' : 'none';
  if (remoteTsMs === 0) return 'local';
  const diff = remoteTsMs - localMtimeMs;
  if (diff > CONFLICT_WINDOW_MS) return 'remote';
  if (diff < -CONFLICT_WINDOW_MS) return 'local';
  return 'none';
}

const DIARY_V2_KEY = 'nutrition_diary_v2';

function diaryEntrySignature(entry: any): string {
  if (!entry || typeof entry !== 'object') return '';
  if (typeof entry.planTag === 'string' && entry.planTag) return `tag:${entry.planTag}`;
  const id = String(entry.id || entry.foodId || entry.name || '')
    .trim()
    .toLowerCase();
  const qty = Number(entry.qty ?? entry.amount ?? 0);
  const kcal = Math.round(Number(entry.kcal) || 0);
  return `sig:${id}|${qty}|${kcal}`;
}

/**
 * Per-date / per-meal union merge for `nutrition_diary_v2`.
 * Preserves entries logged offline on different devices instead of destructive whole-key LWW.
 */
export function mergeNutritionDiaryV2(
  localRaw: string | null,
  remoteRaw: string | null,
): { text: string; changedFromRemote: boolean } {
  const safeParse = (raw: string | null): Record<string, any> => {
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  };
  const localObj = safeParse(localRaw);
  const remoteObj = safeParse(remoteRaw);
  const allDates = new Set<string>([...Object.keys(remoteObj), ...Object.keys(localObj)]);
  const merged: Record<string, any> = {};
  let changedFromRemote = false;

  for (const date of Array.from(allDates).sort()) {
    const rDay = remoteObj[date];
    const lDay = localObj[date];
    if (!rDay) {
      merged[date] = lDay;
      changedFromRemote = true;
      continue;
    }
    if (!lDay) {
      merged[date] = rDay;
      continue;
    }
    const rMeals = rDay.meals && typeof rDay.meals === 'object' ? rDay.meals : {};
    const lMeals = lDay.meals && typeof lDay.meals === 'object' ? lDay.meals : {};
    const mealKeys = new Set<string>([...Object.keys(rMeals), ...Object.keys(lMeals)]);
    const mergedMeals: Record<string, any[]> = {};

    for (const mKey of mealKeys) {
      const rArr = Array.isArray(rMeals[mKey]) ? rMeals[mKey] : [];
      const lArr = Array.isArray(lMeals[mKey]) ? lMeals[mKey] : [];
      const seen = new Set<string>();
      const combined: any[] = [];
      for (const item of rArr) {
        const sig = diaryEntrySignature(item);
        if (sig && !seen.has(sig)) seen.add(sig);
        combined.push(item);
      }
      for (const item of lArr) {
        const sig = diaryEntrySignature(item);
        if (sig && seen.has(sig)) continue;
        if (sig) seen.add(sig);
        combined.push(item);
        changedFromRemote = true;
      }
      mergedMeals[mKey] = combined;
    }

    merged[date] = { ...lDay, ...rDay, meals: mergedMeals };
  }

  return { text: JSON.stringify(merged), changedFromRemote };
}

/** Sync-токен: tk_<sha256(VITE_CRYPTO_KEY + ':' + tgId)>. Детерминированный. */
export async function deriveSyncToken(tgId: string): Promise<string> {
  const secret = import.meta.env.VITE_CRYPTO_KEY || 'he-cloud-kv-fallback-key';
  return 'tk_' + (await sha256Hex(secret + ':' + tgId));
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/* ------------------------------------------------------------------ */
/* Внутренняя логика                                                   */
/* ------------------------------------------------------------------ */

function setState(patch: Partial<KvSyncState>): void {
  state = { ...state, ...patch };
  listeners.forEach((l) => {
    try {
      l(state);
    } catch {
      /* no-op */
    }
  });
}

let flushDelayMs = FLUSH_DELAY_MS;
function setFlushDelay(ms: number): void {
  flushDelayMs = ms;
}

function serverNowMs(): number {
  return Date.now() + skewMs;
}

/**
 * Ключ синхронизации: логический ключ → физический (с пространством).
 * Без этого профиль атлета уезжал бы в облако под именем `he_profile_v2` и
 * затирал профиль тренера. Ключи устройства (`he_coach_*`, `he_sync_*`) не
 * меняются — они общие.
 */
function syncKey(k: string): string {
  return toPhysicalKey(currentSpaceId(), k);
}

/** Принадлежит ли ключ текущему пространству (а не другому атлету). */
export function _ownsKvKey(k: string): boolean {
  const space = currentSpaceId();
  if (k.startsWith(IDB_KV_PREFIX)) {
    const parsed = parseIdbKvKey(k);
    return !!parsed && parsed.space === space;
  }
  const physical = spaceIdOfKey(k);
  if (physical) return physical.spaceId === space;
  return space === HOME_SPACE_ID;
}

/**
 * Пространство, которому принадлежит физический ключ синхронизации (null — home
 * или ключ устройства).
 */
function spaceOfSyncKey(k: string): string | null {
  if (k.startsWith(IDB_KV_PREFIX)) {
    const parsed = parseIdbKvKey(k);
    return parsed && parsed.space !== HOME_SPACE_ID ? parsed.space : null;
  }
  return spaceIdOfKey(k)?.spaceId ?? null;
}

/**
 * Под каким токеном ключ живёт в облаке.
 *
 * По умолчанию — токен владельца устройства. Пространство, у которого есть
 * ПЕРЕНОС под собственный токен (`migratedAt`), уезжает под него: так телефон
 * атлета получает только свои строки. Ключи устройства (тема, журнал, реестр
 * токенов) всегда остаются под токеном владельца.
 */
function tokenOfSyncKey(k: string): string {
  const space = spaceOfSyncKey(k);
  if (!space) return token;
  return spaceTokenFor(space) || token;
}

function markDirty(k: string): void {
  const sk = syncKey(k);
  if (!tracking || isKvExcludedKey(toLogicalKey(sk))) return;
  mtimes.set(sk, serverNowMs());
  dirty.add(sk);
  pendingDirty.add(sk);
  persistMeta();
  persistPendingDirty();
  scheduleFlush();
}

function markRemoved(k: string): void {
  const sk = syncKey(k);
  if (!tracking || isKvExcludedKey(toLogicalKey(sk))) return;
  mtimes.delete(sk);
  dirty.add(sk);
  pendingDirty.add(sk);
  persistMeta();
  persistPendingDirty();
  scheduleFlush();
}

function installHook(): void {
  if (installed || typeof localStorage === 'undefined') return;
  // Снимаем методы сейчас: под швом это методы шва (иначе писали бы в home).
  try {
    hookOrig = {
      set: localStorage.setItem.bind(localStorage),
      remove: localStorage.removeItem.bind(localStorage),
      get: localStorage.getItem.bind(localStorage),
    };
  } catch {
    return;
  }
  const origSet = hookOrig.set;
  const origRemove = hookOrig.remove;
  const origGet = hookOrig.get;
  if (!origSet || !origRemove || !origGet) return;
  installed = true;
  localStorage.setItem = (k, v) => {
    if (applyingRemote) {
      // запись из pull() — не локальная правка
      origSet(k, v);
      return;
    }
    let prev: string | null = null;
    try {
      prev = origGet(k);
    } catch {
      /* no-op */
    }
    origSet(k, v);
    // значение не изменилось (перезапись теми же данными) — не считаем правкой,
    // иначе пустой flush с «свежим» временем затирал бы правки другого устройства
    if (prev === v) return;
    markDirty(k);
    // правка сделана, пока шёл сетевой pull — её нет в снимке облака, нельзя затирать
    if (pulling) dirtyDuringPull.add(syncKey(k));
  };
  localStorage.removeItem = (k) => {
    // Удаление несуществующего ключа — не правка: иначе пустой removeItem
    // помечал ключ dirty и гонял DELETE/POST в облако без изменения данных.
    let existed = false;
    try {
      existed = origGet(k) !== null;
    } catch {
      existed = false;
    }
    origRemove(k);
    if (!existed) return;
    markRemoved(k);
    if (pulling) dirtyDuringPull.add(syncKey(k));
  };
}

function scheduleFlush(): void {
  if (flushTimer != null || !started || bootPullInProgress) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flush();
  }, flushDelayMs);
}

function persistMeta(): void {
  if (metaTimer != null) return;
  metaTimer = setTimeout(() => {
    metaTimer = null;
    writeMetaNow();
  }, 300);
}

function writeMetaNow(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const data = JSON.stringify(Object.fromEntries(mtimes));
    origSetItem ? origSetItem(META_KEY, data) : localStorage.setItem(META_KEY, data);
  } catch {
    /* quota — не критично */
  }
}

function persistPendingDirty(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (pendingDirty.size === 0) {
      origRemoveItem ? origRemoveItem(PENDING_DIRTY_KEY) : localStorage.removeItem(PENDING_DIRTY_KEY);
    } else {
      const data = JSON.stringify(Array.from(pendingDirty));
      origSetItem ? origSetItem(PENDING_DIRTY_KEY, data) : localStorage.setItem(PENDING_DIRTY_KEY, data);
    }
  } catch {
    /* quota — не критично */
  }
}

function loadPendingDirty(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(PENDING_DIRTY_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    for (const k of parsed) {
      if (typeof k !== 'string' || !k) continue;
      if (isKvExcludedKey(toLogicalKey(k))) continue;
      pendingDirty.add(k);
      dirty.add(k);
    }
  } catch {
    /* повреждённый список — игнорируем */
  }
}

/** Держать персист-очередь dirty в согласии с in-memory набором. */
function markPendingDirty(k: string): void {
  if (!pendingDirty.has(k)) {
    pendingDirty.add(k);
    persistPendingDirty();
  }
}

function clearPendingDirty(k: string): void {
  if (pendingDirty.delete(k)) persistPendingDirty();
}

/**
 * Убрать из очереди dirty ключи пространств с указанными префиксами (отзыв/удаление).
 * Кроме in-memory набора фильтруем и персист-список: ключ мог попасть туда до записи меты
 * (упавший процесс), тогда его нет в mtimes и обход по mtimes его не увидит.
 */
function purgePendingDirtyByPrefixes(prefixes: readonly string[]): void {
  const hit = (k: string) => prefixes.some((p) => k.startsWith(p));
  let changed = false;
  for (const k of Array.from(pendingDirty)) {
    if (hit(k) && pendingDirty.delete(k)) changed = true;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PENDING_DIRTY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          const filtered = parsed.filter((k) => typeof k === 'string' && !hit(k));
          if (filtered.length !== parsed.length) changed = true;
        }
      }
    }
  } catch {
    /* повреждённый список — игнорируем */
  }
  if (changed) persistPendingDirty();
}

/** Дописать отложенную мету (mtime LS/IDB) до stop или прямого re-init. */
function flushPendingMetaWrites(): void {
  if (metaTimer != null) {
    writeMetaNow();
    clearTimeout(metaTimer);
    metaTimer = null;
  }
  if (idbMetaDirty) persistIdbMeta();
}

function loadMeta(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) {
      const obj = JSON.parse(raw) as Record<string, unknown>;
      mtimes = new Map(Object.entries(obj).map(([k, v]) => [k, Number(v) || 0]));
    }
  } catch {
    mtimes = new Map();
  }
}

/* ------------------------------------------------------------------ */
/* IndexedDB-синхронизация (анализы, курс, дневник силы)               */
/* ------------------------------------------------------------------ */

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return (
      '{' +
      Object.keys(o)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + stableStringify(o[k]))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(value);
}

function idbKvKey(store: string, id: string): string {
  const space = currentSpaceId();
  // home — исторический формат (`idb:store:id`): старые записи в облаке остаются валидными.
  return space === HOME_SPACE_ID ? IDB_KV_PREFIX + store + ':' + id : IDB_KV_PREFIX + space + ':' + store + ':' + id;
}

function parseIdbKvKey(k: string): { store: string; id: string; space: string } | null {
  if (!k.startsWith(IDB_KV_PREFIX)) return null;
  const rest = k.slice(IDB_KV_PREFIX.length);
  const parts = rest.split(':');
  if (parts.length < 2) return null;
  // Домашний формат узнаём по имени стора: id записи может содержать двоеточия.
  const isStore = (name: string) => (IDB_STORES as readonly string[]).includes(name);
  if (isStore(parts[0])) {
    return { store: parts[0], id: parts.slice(1).join(':'), space: HOME_SPACE_ID };
  }
  if (parts.length >= 3 && isStore(parts[1])) {
    return { store: parts[1], id: parts.slice(2).join(':'), space: parts[0] };
  }
  return null;
}

function loadIdbMeta(): void {
  if (typeof localStorage === 'undefined') {
    idbMetaDirty = false;
    return;
  }
  try {
    const raw = localStorage.getItem(IDB_META_KEY);
    if (raw) {
      const obj = JSON.parse(raw) as Record<string, { sig: string; ts: number }>;
      idbMeta = new Map(Object.entries(obj));
    }
  } catch {
    idbMeta = new Map();
  }
  idbMetaDirty = false;
}

function persistIdbMeta(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const data = JSON.stringify(Object.fromEntries(idbMeta));
    origSetItem ? origSetItem(IDB_META_KEY, data) : localStorage.setItem(IDB_META_KEY, data);
    idbMetaDirty = false;
  } catch {
    /* quota — не критично */
  }
}

/** Выгрузка изменённых/новых записей IndexedDB и удалений. */
async function pushIdb(): Promise<void> {
  if (!started || !transport || !token || !idbEnabled || idbBusy) return;
  const gen = syncGeneration;
  const run = {};
  const activeTransport = transport;
  const adapter = idbAdapter;
  activeIdbPushRun = run;
  idbBusy = true;
  const isCurrent = () => gen === syncGeneration && activeIdbPushRun === run;
  let changed = false;
  try {
    const localKeys = new Set<string>();
    for (const store of IDB_STORES) {
      if (!isCurrent()) return;
      let recs: any[] = [];
      try {
        recs = await adapter.getAll(store);
      } catch {
        continue;
      }
      if (!isCurrent()) return;
      for (const rec of recs) {
        const id = rec?.id;
        if (id == null) continue;
        const kvKey = idbKvKey(store, String(id));
        localKeys.add(kvKey);
        const sig = stableStringify(rec);
        const prev = idbMeta.get(kvKey);
        if (prev && prev.sig === sig) continue;
        const ts = new Date(serverNowMs()).toISOString();
        const chunks = chunkValue(JSON.stringify(rec));
        const t = tokenOfSyncKey(kvKey);
        const rows: KvRow[] = chunks.map((c, i) => ({
          id: t,
          key: kvKey,
          chunk_index: i,
          chunk_count: i === 0 ? chunks.length : 0,
          value: c,
          updated_at: ts,
        }));
        if (!isCurrent()) return;
        await activeTransport.replaceKey(rows);
        if (!isCurrent()) return;
        idbMeta.set(kvKey, { sig, ts: Date.parse(ts) });
        idbMetaDirty = true;
        changed = true;
      }
    }
    // локальные удаления → удалить в облаке
    for (const [kvKey] of idbMeta) {
      if (!isCurrent()) return;
      if (localKeys.has(kvKey)) continue;
      const parsed = parseIdbKvKey(kvKey);
      if (!parsed) {
        idbMeta.delete(kvKey);
        idbMetaDirty = true;
        continue;
      }
      // Чужие пространства не трогаем: их записи не наши — удалять их из облака нельзя.
      if (parsed.space !== currentSpaceId()) continue;
      let localRec: any;
      try {
        localRec = await adapter.get(parsed.store, parsed.id);
      } catch {
        localRec = undefined;
      }
      if (!isCurrent()) return;
      if (localRec) continue; // запись есть, просто цикл начался до неё — не трогаем
      await activeTransport.removeKey(tokenOfSyncKey(kvKey), kvKey);
      if (!isCurrent()) return;
      idbMeta.delete(kvKey);
      idbMetaDirty = true;
      changed = true;
    }
  } catch (e) {
    if (isCurrent()) setState({ status: 'error', error: (e as Error)?.message || 'idb push failed' });
  } finally {
    if (gen === syncGeneration && activeIdbPushRun === run) {
      activeIdbPushRun = null;
      idbBusy = false;
      if (changed) persistIdbMeta();
    }
  }
}

/** Применение удалённых записей IndexedDB (LWW по сигнатуре). */
async function pullIdb(
  byKey: Map<string, KvRow[]>,
  isCurrent: () => boolean,
  knownRemoteKeys?: ReadonlySet<string>,
  unappliedKeys?: Set<string>,
): Promise<number> {
  if (!started || !idbEnabled || !isCurrent()) return 0;
  const adapter = idbAdapter;
  let applied = 0;
  let metaChanged = false;
  const markMetaChanged = () => {
    metaChanged = true;
    idbMetaDirty = true;
  };
  // Полный набор ключей на сервере (включая неизменившиеся): иначе дельта-pull
  // принял бы отсутствие строки в byKey за удаление записи в облаке.
  const remoteKeys = new Set<string>(knownRemoteKeys ?? []);
  const activeSpace = currentSpaceId();
  // Записи ЧУЖИХ пространств (дома): кладём в базу именно того пространства, чтобы
  // сводки в списке атлетов обновлялись без перехода в его данные.
  const knownSpaces = new Set(readRegistryFromStorage().spaces.map((s) => s.id));
  const foreign = new Map<
    string,
    { records: Record<string, any[]>; meta: { key: string; sig: string; ts: number }[] }
  >();
  for (const [k, keyRows] of byKey) {
    if (!k.startsWith(IDB_KV_PREFIX)) continue;
    const parsed0 = parseIdbKvKey(k);
    if (!parsed0) continue;
    const parsed = parsed0;
    if (!IDB_STORES.includes(parsed.store as any)) continue;
    const count = keyRows.find((r) => r.chunk_index === 0)?.chunk_count;
    if (!count || keyRows.filter((r) => r.chunk_index < count).length !== count) continue;
    let rec: any;
    try {
      rec = JSON.parse(joinChunks(keyRows.filter((r) => r.chunk_index < count)));
    } catch {
      continue;
    }
    if (!rec?.id) continue;
    const remoteTs = Math.max(...keyRows.map((r) => Date.parse(r.updated_at) || 0));
    const remoteSig = stableStringify(rec);
    const prev = idbMeta.get(k);
    if (parsed.space !== activeSpace) {
      // Сводки в списке атлетов должны обновляться, не заходя в пространство:
      // тренировки атлета с его телефона лежат в облаке как `idb:<space>:...`.
      if (!knownSpaces.has(parsed.space)) {
        // Чужое пространство, которого нет в реестре устройства: осознанно
        // пропускаем и считаем «потреблённым» в дельте — иначе осиротевшая
        // запись докачивалась бы каждые 30 с бесконечно.
        continue;
      }
      if (prev?.deleted) continue; // локально удалено — не воскрешаем
      if (prev && prev.sig === remoteSig) {
        if (prev.ts < remoteTs) {
          idbMeta.set(k, { sig: prev.sig, ts: remoteTs });
          markMetaChanged();
        }
        continue;
      }
      if (prev && prev.ts > remoteTs) continue; // локальная копия новее
      // Отметку «синхронизировано» ставим ТОЛЬКО после успешной записи: если базу
      // не удалось открыть, локального состояния не меняем, иначе при первом входе
      // запись сочли бы удалённой локально и удалили в облаке.
      const bucket = foreign.get(parsed.space) ?? { records: {}, meta: [] };
      (bucket.records[parsed.store] ||= []).push(rec);
      bucket.meta.push({ key: k, sig: remoteSig, ts: remoteTs });
      foreign.set(parsed.space, bucket);
      continue;
    }
    remoteKeys.add(k);
    const localRec = await adapter.get(parsed.store, String(rec.id));
    if (!isCurrent()) return applied;
    if (!localRec) {
      if (prev && prev.deleted) continue; // локально удалена — не воскрешаем
      if (prev) {
        // новая локальная правка-удаление: помечаем, выгрузку удаления сделает pushIdb
        idbMeta.set(k, { sig: prev.sig, ts: prev.ts, deleted: true });
        markMetaChanged();
        continue;
      }
      await adapter.put(parsed.store, rec);
      if (!isCurrent()) return applied;
      idbMeta.set(k, { sig: remoteSig, ts: remoteTs });
      applied++;
      markMetaChanged();
    } else {
      const localSig = stableStringify(localRec);
      if (prev && prev.sig === localSig) {
        // локально не менялось с последней синхронизации — принимаем удалённую версию
        if (localSig !== remoteSig) {
          await adapter.put(parsed.store, rec);
          if (!isCurrent()) return applied;
          idbMeta.set(k, { sig: remoteSig, ts: remoteTs });
          applied++;
          markMetaChanged();
        } else {
          idbMeta.set(k, { sig: localSig, ts: Math.max(prev.ts, remoteTs) });
          markMetaChanged();
        }
      }
      // prev отсутствует или localSig !== prev.sig → локальная версия побеждает (pushIdb)
    }
  }
  // Дозапись в базы других пространств — одним заходом на пространство.
  for (const [spaceId, bucket] of foreign) {
    if (!isCurrent()) return applied;
    try {
      const written = await putSpaceRecords(spaceId, bucket.records);
      if (!isCurrent()) return applied;
      if (written == null) {
        // базу не открыли — локальное состояние не трогаем; в дельте не фиксируем
        for (const m of bucket.meta) unappliedKeys?.add(m.key);
        continue;
      }
      for (const m of bucket.meta) idbMeta.set(m.key, { sig: m.sig, ts: m.ts });
      applied += written;
      markMetaChanged();
    } catch {
      /* кэш для сводок — не критично: данные придут при открытии пространства */
      for (const m of bucket.meta) unappliedKeys?.add(m.key);
    }
  }
  // удаления в облаке: локально не менялось → применяем
  for (const [kvKey, meta] of idbMeta) {
    if (!isCurrent()) return applied;
    if (remoteKeys.has(kvKey)) continue;
    const parsed = parseIdbKvKey(kvKey);
    if (!parsed) continue;
    // Удаления чужого пространства к нашей базе не применяем: полный снимок
    // токена приходит не каждый цикл (ротация по кругу), и «нет строки» там
    // означало бы «удалено» только для активного пространства.
    if (parsed.space !== currentSpaceId()) continue;
    const localRec = await adapter.get(parsed.store, parsed.id);
    if (!isCurrent()) return applied;
    if (!localRec) {
      idbMeta.delete(kvKey);
      markMetaChanged();
      continue;
    }
    if (stableStringify(localRec) === meta.sig) {
      await adapter.delete(parsed.store, parsed.id);
      if (!isCurrent()) return applied;
      idbMeta.delete(kvKey);
      applied++;
      markMetaChanged();
    }
  }
  if (!isCurrent()) return applied;
  if (metaChanged) persistIdbMeta();
  return applied;
}

async function flush(force = false): Promise<void> {
  if (!started || !transport || !token || flushing || bootPullInProgress) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const keys = Array.from(dirty);
  if (!keys.length) return;
  if (!force && flushBackoffUntil) {
    const left = flushBackoffUntil - Date.now();
    if (left > 0 && left <= FLUSH_BACKOFF_MAX_MS) {
      scheduleFlushRetry(left);
      return;
    }
    // Пауза истекла или часы сдвинули назад (остаток больше максимума).
    flushBackoffUntil = 0;
  }
  const gen = syncGeneration;
  const run = {};
  const activeTransport = transport;
  activeFlushRun = run;
  const isCurrent = () => gen === syncGeneration && activeFlushRun === run;
  flushing = true;
  setState({ status: 'syncing' });
  try {
    for (const k of keys) {
      if (!isCurrent()) return;
      const t = tokenOfSyncKey(k);
      const v = localStorage.getItem(k);
      if (v === null) {
        await activeTransport.removeKey(t, k);
        if (!isCurrent()) return;
        mtimes.delete(k);
      } else {
        const ts = new Date(mtimes.get(k) || serverNowMs()).toISOString();
        const chunks = chunkValue(v);
        const rows: KvRow[] = chunks.map((c, i) => ({
          id: t,
          key: k,
          chunk_index: i,
          chunk_count: i === 0 ? chunks.length : 0,
          value: c,
          updated_at: ts,
        }));
        if (!isCurrent()) return;
        await activeTransport.replaceKey(rows);
        if (!isCurrent()) return;
      }
      dirty.delete(k);
      if (pendingDirty.delete(k)) persistPendingDirty();
    }
    if (!isCurrent()) return;
    writeMetaNow();
    flushFailStreak = 0;
    flushBackoffUntil = 0;
    clearFlushRetryTimer();
    setState({ status: 'idle', lastSyncAt: Date.now(), error: undefined });
    await pushIdb();
  } catch (e) {
    if (!isCurrent()) return;
    // Сервер/сеть отвечает ошибкой (402/429/5xx) — не долбим его одними и теми
    // же dirty-ключами каждые 30 с: экспоненциальная пауза 30 с → … → 10 мин.
    flushFailStreak = Math.min(flushFailStreak + 1, 5);
    const delay = Math.min(30_000 * 2 ** (flushFailStreak - 1), FLUSH_BACKOFF_MAX_MS);
    flushBackoffUntil = Date.now() + delay;
    scheduleFlushRetry(delay);
    setState({ status: 'error', error: (e as Error)?.message || 'sync error' });
  } finally {
    if (gen === syncGeneration && activeFlushRun === run) {
      activeFlushRun = null;
      flushing = false;
    }
  }
}

function clearFlushRetryTimer(): void {
  if (flushRetryTimer != null) {
    clearTimeout(flushRetryTimer);
    flushRetryTimer = null;
  }
}

function scheduleFlushRetry(delayMs: number): void {
  if (flushRetryTimer != null || !started) return;
  flushRetryTimer = setTimeout(
    () => {
      flushRetryTimer = null;
      if (!started) return;
      void flush();
    },
    Math.max(1, delayMs),
  );
  // В Node (тесты) не держим event loop таймером ретрая.
  (flushRetryTimer as unknown as { unref?: () => void })?.unref?.();
}

/** Сколько токенов пространств обновлять за один цикл дома (курсор по кругу). */
const SPACE_PULL_BATCH = 4;
let spacePullCursor = 0;

/**
 * Под какими токенами тянуть облако в этом цикле.
 *
 * Дома тянем свой токен и несколько токенов пространств по кругу: иначе первая
 * же сводка по атлетам показывала бы данные, которых нет на устройстве (тренер
 * видит «последнюю тренировку» из кэша), а 1000 атлетов дали бы 1000 запросов
 * за цикл. В пространстве атлета тянуть чужие незачем — он смотрит не ростер.
 *
 * Фоновый цикл (background=true) дополнительно троттлит чужие токены: каждый
 * не чаще SPACE_TOKEN_POLL_INTERVAL_MS, иначе тренер с 20 атлетами шлёт 8 RPC
 * каждые 30 с и скачивает их манифесты/строки постоянно. Явный pull
 * (pullKvNow/старт) по-прежнему обновляет все доступные токены.
 */
function tokensToPull(background = false): string[] {
  const out = new Set<string>([token]);
  const active = currentSpaceId();
  const activeRec = active !== HOME_SPACE_ID ? spaceTokenRecord(active) : null;
  if (activeRec?.migratedAt && !activeRec.revokedAt) {
    out.add(activeRec.token);
    return [...out];
  }
  // Тянем только те пространства, которые реально есть на этом устройстве:
  // запись токена могла приехать из объединённого реестра, а карточку атлета
  // удалили — качать его данные в никуда не нужно.
  const here = new Set(readRegistryFromStorage().spaces.map((s) => s.id));
  let migrated = listLiveSpaceTokens().filter((r) => r.migratedAt && r.token !== token && here.has(r.spaceId));
  if (background && migrated.length) {
    const now = Date.now();
    migrated = migrated.filter((r) => {
      const last = spaceTokenLastPullAt.get(r.token);
      if (!last) return true;
      const age = now - last;
      // Часы сдвинули назад — не считаем токен «недавно опрошенным».
      return age < 0 || age >= SPACE_TOKEN_POLL_INTERVAL_MS;
    });
  }
  const n = Math.min(SPACE_PULL_BATCH, migrated.length);
  for (let i = 0; i < n; i++) {
    const tok = migrated[(spacePullCursor + i) % migrated.length].token;
    out.add(tok);
    spaceTokenLastPullAt.set(tok, Date.now());
  }
  if (migrated.length) spacePullCursor = (spacePullCursor + n) % migrated.length;
  return [...out];
}

async function pull(opts?: { reload?: boolean; background?: boolean; signal?: AbortSignal }): Promise<number> {
  if (!transport || !token) return 0;
  // Один pull за раз: focus + visibilitychange + online + interval не должны
  // запускать параллельные циклы и качать одни и те же манифесты/строки дважды.
  if (activePullRun) return 0;
  const gen = syncGeneration;
  const run = {};
  const activeTransport = transport;
  activePullRun = run;
  const isCurrent = () => gen === syncGeneration && activePullRun === run;
  // Всё тело под try/catch/finally: исключение при применении строк (квота
  // localStorage, сбой IndexedDB) не должно навсегда оставить activePullRun/
  // pulling занятыми — иначе все следующие pull() молча возвращают 0.
  try {
    const rows: KvRow[] = [];
    let remoteKeysHook: Set<string> | null = null;
    const deferredCommits: Array<(info?: KvCommitInfo) => void> = [];
    const unappliedKeys = new Set<string>();
    // Ожидаемый токен ключа: старые копии пространства (под токеном тренера) не
    // должны затирать данные, которые уже живут под токеном пространства.
    const expectedTokenForKey = (key: string): string => {
      const space = spaceOfSyncKey(key);
      if (!space) return token;
      return spaceTokenFor(space) || token;
    };
    // В пространстве атлета домашние ключи не применяем (шов подменил бы профиль
    // тренера профилем атлета) — транспорт не должен их даже качать, пока мы здесь.
    const activeSpaceAtPullStart = currentSpaceId();
    const skipKeyForPull =
      activeSpaceAtPullStart !== HOME_SPACE_ID
        ? (key: string) =>
            // IndexedDB-записи (включая записи активного пространства) и маркеры отзыва
            // применяются и в чужом пространстве — скрывать их нельзя.
            !key.startsWith(IDB_KV_PREFIX) &&
            !key.startsWith(REVOKED_KEY_PREFIX) &&
            !isDeviceLevelKey(key) &&
            !spaceIdOfKey(key)
        : undefined;
    pulling = true;
    let pullError: string | null = null;
    try {
      for (const t of tokensToPull(!!opts?.background)) {
        if (!isCurrent()) return 0;
        // onServerNow калибрует skewMs ДО обработки строк (часы сервера — источник правды)
        await activeTransport.pull(
          t,
          (r) => {
            if (isCurrent()) rows.push(...r);
          },
          (serverNow) => {
            if (isCurrent()) skewMs = serverNow - Date.now();
          },
          {
            // Полный список ключей токена на сервере (даже если строк нет): дельта-транспорт
            // доставляет только изменившиеся строки, и по одному byKey «нет ключа»
            // означало бы «удалён в облаке». Ключи фильтруем по ожидаемому токену и
            // отбрасываем маркеры отзыва — старые копии под чужим токеном не должны
            // маскировать удаление записи.
            onRemoteKeys: (keys) => {
              if (!isCurrent()) return;
              remoteKeysHook ??= new Set<string>();
              for (const k of keys) {
                if (k.startsWith(REVOKED_KEY_PREFIX)) continue;
                if (expectedTokenForKey(k) !== t) continue;
                remoteKeysHook.add(k);
              }
            },
            // Дельта-версию сдвигаем только после успешного применения строк (ниже).
            onDeferredCommit: (commit) => {
              if (isCurrent()) deferredCommits.push(commit);
            },
            skipKey: skipKeyForPull,
            signal: opts?.signal,
          },
        );
        if (!isCurrent()) return 0;
      }
    } catch (e) {
      pullError = (e as Error)?.message || 'pull failed';
    }
    if (!isCurrent()) return 0;
    pulling = false;
    if (pullError) {
      activePullRun = null;
      dirtyDuringPull.clear();
      setState({ status: 'error', error: pullError });
      return 0;
    }

    const reloadNeeded = handleRevokedSpaces(rows, unappliedKeys);

    const usable = rows.filter((r) => !r.key.startsWith(REVOKED_KEY_PREFIX) && r.id === expectedTokenForKey(r.key));

    const byKey = new Map<string, KvRow[]>();
    for (const r of usable) {
      const list = byKey.get(r.key) || [];
      list.push(r);
      byKey.set(r.key, list);
    }
    // Полный набор удалённых ключей: дельта-транспорт сообщает его отдельно, фейковый
    // транспорт без подсказки — считаем по доставленным строкам (прежнее поведение).
    const remoteKeys: ReadonlySet<string> = remoteKeysHook ?? new Set(byKey.keys());
    // Реестр токенов применяем ПЕРВЫМ: от него зависит, какие ключи этого же
    // снимка считать «своими» при первом запуске на новом устройстве.
    const ordered = [...byKey.entries()].sort(([a], [b]) => {
      if (a === SPACE_TOKENS_KEY) return -1;
      if (b === SPACE_TOKENS_KEY) return 1;
      return 0;
    });
    const activeSpaceId = currentSpaceId();
    let applied = 0;
    applyingRemote = true;
    try {
      for (const [k, keyRows] of ordered) {
        if (!isCurrent()) return 0;
        if (k.startsWith(IDB_KV_PREFIX)) continue; // IndexedDB-записи обрабатывает pullIdb
        // Домашние ключи (без префикса пространства) нельзя писать, находясь в
        // пространстве атлета: шов превратил бы `he_profile_v2` тренера в профиль
        // атлета. Ключи устройства (тема/журнал/реестр) применяем всегда.
        if (!isDeviceLevelKey(k) && !spaceIdOfKey(k) && activeSpaceId !== HOME_SPACE_ID) {
          // Не применили (мы в пространстве атлета): в дельте ключ остаётся
          // неотфиксированным, чтобы после возврата домой данные не потерялись.
          unappliedKeys.add(k);
          continue;
        }
        const count = keyRows.find((r) => r.chunk_index === 0)?.chunk_count;
        if (!count || keyRows.filter((r) => r.chunk_index < count).length !== count) {
          // неполная/битая запись в облаке: если локально данные есть — локальные новее,
          // выгружаем их (залечиваем облако)
          let hasLocal = false;
          try {
            hasLocal = localStorage.getItem(k) != null;
          } catch {
            hasLocal = false;
          }
          if (hasLocal) {
            if (!mtimes.has(k)) mtimes.set(k, serverNowMs());
            dirty.add(k);
            markPendingDirty(k);
          }
          continue;
        }
        const chunks = keyRows.filter((r) => r.chunk_index < count);
        const value = joinChunks(chunks);
        const remoteTs = Math.max(...keyRows.map((r) => Date.parse(r.updated_at) || 0));
        // Ключ из персист-очереди без mtime (приложение закрыли до debounce записи меты):
        // считаем локальную правку новее облака, иначе она молча потеряется при pull.
        const storedMtime = mtimes.get(k) || 0;
        const localMtime = storedMtime || (pendingDirty.has(k) ? remoteTs + CONFLICT_WINDOW_MS + 1 : 0);
        const logicalKey = toLogicalKey(k);
        const isRegistry = logicalKey === SPACE_TOKENS_KEY;
        const isDiary = logicalKey === DIARY_V2_KEY;
        // Реестр токенов и дневник питания объединяем ВСЕГДА per-date/per-entry:
        // правки на втором устройстве офлайн не должны затираться грубым LWW.
        const winner =
          isRegistry || isDiary ? 'merge' : dirtyDuringPull.has(k) ? 'local' : pickConflict(localMtime, remoteTs);
        if (winner === 'merge') {
          let localRaw: string | null = null;
          try {
            localRaw = localStorage.getItem(k);
          } catch {
            localRaw = null;
          }
          if (isDiary) {
            const mergedDiary = mergeNutritionDiaryV2(localRaw, value);
            if (mergedDiary.text !== localRaw) localStorage.setItem(k, mergedDiary.text);
            mtimes.set(k, remoteTs);
            dirty.delete(k);
            clearPendingDirty(k);
            if (mergedDiary.changedFromRemote) {
              mtimes.set(k, serverNowMs());
              dirty.add(k);
              markPendingDirty(k);
              scheduleFlush();
            }
            applied++;
          } else {
            const merged = mergeSpaceTokens(localRaw, value);
            if (merged.text !== localRaw) localStorage.setItem(k, merged.text);
            mtimes.set(k, remoteTs);
            dirty.delete(k);
            clearPendingDirty(k);
            if (merged.changed) {
              // Объединённое отличается от облачного — поднимаем наверх.
              mtimes.set(k, serverNowMs());
              dirty.add(k);
              markPendingDirty(k);
              scheduleFlush();
            }
            applied++;
          }
        } else if (winner === 'remote') {
          // Журнал тренера — объединяем, а не затираем: два устройства пишут
          // события независимо, и «последний записавший» не должен съедать чужие.
          let nextValue = value;
          let mergedGrew = false;
          if (toLogicalKey(k) === COACH_AUDIT_KEY) {
            let localRaw: string | null = null;
            try {
              localRaw = localStorage.getItem(k);
            } catch {
              localRaw = null;
            }
            const mergedText = serializeCoachAudit(mergeCoachAudit(localRaw, value));
            if (mergedText !== value) {
              nextValue = mergedText;
              mergedGrew = true;
            }
          }
          localStorage.setItem(k, nextValue);
          mtimes.set(k, remoteTs);
          dirty.delete(k);
          clearPendingDirty(k);
          if (mergedGrew) {
            // Слияние — локальная правка: поднимаем объединённое наверх, чтобы
            // второе устройство получило события, а не только первое.
            mtimes.set(k, serverNowMs());
            dirty.add(k);
            markPendingDirty(k);
            scheduleFlush();
          }
          applied++;
        } else if (winner === 'local') {
          if (!mtimes.has(k)) mtimes.set(k, serverNowMs());
          dirty.add(k);
          markPendingDirty(k);
        }
      }
    } finally {
      if (isCurrent()) {
        applyingRemote = false;
        dirtyDuringPull.clear();
      }
    }
    if (!isCurrent()) return 0;
    reconcileLocalKeys(remoteKeys);
    if (!isCurrent()) return 0;
    writeMetaNow();
    if (!isCurrent()) return 0;
    applied += await pullIdb(byKey, isCurrent, remoteKeys, unappliedKeys);
    if (!isCurrent()) return 0;
    // Строки применены и мета сохранена — теперь можно подтвердить транспорту
    // новую дельта-версию (при сбое выше commit не вызывался, pull повторит доставку).
    for (const commit of deferredCommits) {
      try {
        commit({ skippedKeys: unappliedKeys });
      } catch {
        /* no-op: состояние пересоберётся следующим pull */
      }
    }
    setState({ status: 'idle', lastPullAt: Date.now(), error: undefined });
    // выгрузка локальных правок IndexedDB (изменения анализов/курса/дневника без LS-триггера)
    await pushIdb();
    if (!isCurrent()) return applied;
    if (reloadNeeded) {
      // Данные, которые были открыты на экране, только что удалены (доступ отозван):
      // ждать пользователя нельзя — в памяти остались бы чужие дневники.
      setTimeout(() => {
        if (gen !== syncGeneration) return;
        try {
          reloadFn();
        } catch {
          /* среда без location */
        }
      }, 0);
    }
    if (opts?.reload && applied > 0) {
      console.debug('[kv] background pull applied', applied, 'keys — show update hint');
      // без авто-перезагрузки: данные уже записаны локально, ждём пользователя
      setState({ ...state, pendingUpdate: { applied, at: Date.now() } });
    }
    if (isCurrent()) activePullRun = null;
    return applied;
  } catch (e) {
    if (isCurrent()) {
      pulling = false;
      applyingRemote = false;
      dirtyDuringPull.clear();
      setState({ status: 'error', error: (e as Error)?.message || 'pull error' });
    }
    return 0;
  } finally {
    if (isCurrent()) {
      pulling = false;
      applyingRemote = false;
      dirtyDuringPull.clear();
      activePullRun = null;
    }
  }
}

/**
 * Обработать маркеры «доступ отозван».
 *
 * Маркер приходит только под токеном самого пространства — значит, увидеть его
 * может лишь телефон, которому этот токен выдавали. Чужой маркер (другого
 * пространства или под нашим токеном) игнорируется.
 */
function handleRevokedSpaces(rows: KvRow[], unapplied?: Set<string>): boolean {
  let activeRevoked = false;
  for (const r of rows) {
    if (!r.key.startsWith(REVOKED_KEY_PREFIX)) continue;
    const spaceId = r.key.slice(REVOKED_KEY_PREFIX.length);
    const rec = spaceTokenRecord(spaceId);
    // Могила — уже отозвано на этом устройстве: маркер больше ничего не меняет.
    if (!rec || rec.revokedAt || r.id !== rec.token) {
      // Маркер не обработан (реестр/токен ещё не доехали) и пространство не в
      // могиле: в дельте оставляем его неотфиксированным — следующий pull повторит.
      if (!rec?.revokedAt) unapplied?.add(r.key);
      continue;
    }
    const wasActive = currentSpaceId() === spaceId;
    wipeRevokedSpace(spaceId);
    if (wasActive) activeRevoked = true;
  }
  return activeRevoked;
}

/**
 * Стереть пространство на этом устройстве после отзыва доступа.
 *
 * Это не «удалить данные атлета у тренера»: облако тренер уже почистил, здесь —
 * локальная копия, которая иначе осталась бы читаемой на телефоне атлета.
 */
function wipeRevokedSpace(spaceId: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      clearSpaceData(deviceRawOrFallback(localStorage), spaceId);
    }
    clearSessionSpaceData(spaceId);
    writeRegistryToStorage(removeSpace(readRegistryFromStorage(), spaceId));
  } catch {
    /* реестр недоступен — хотя бы ключи и токен убираем */
  }
  removeSpaceToken(spaceId);
  const prefixes = spacePrefixes(spaceId);
  for (const k of Array.from(mtimes.keys())) {
    if (prefixes.some((p) => k.startsWith(p))) {
      mtimes.delete(k);
      dirty.delete(k);
    }
  }
  purgePendingDirtyByPrefixes(prefixes);
  for (const k of Array.from(idbMeta.keys())) {
    if (prefixes.some((p) => k.startsWith(p))) {
      idbMeta.delete(k);
      idbMetaDirty = true;
    }
  }
  writeMetaNow();
  persistIdbMeta();
  // База грузится лениво: удаление чужих дневников не должно тянуть её в граф.
  void import('./db').then((m) => m.deleteSpaceDatabases([spaceId])).catch(() => undefined);
}

/** Префиксы, под которыми в облаке лежат данные пространства (LS-ключи и записи IndexedDB). */
function spacePrefixes(spaceId: string): string[] {
  return [spaceKeyPrefix(spaceId), IDB_KV_PREFIX + spaceId + ':'];
}

/** Резервный путь, если транспорт не умеет удалять по префиксу: тянем строки и удаляем по одной. */
async function removeByPrefixFallback(
  targetToken: string,
  prefix: string,
  isCurrent: () => boolean = () => true,
): Promise<void> {
  if (!transport || !token) return;
  const activeTransport = transport;
  const keys = new Set<string>();
  // Нужны ВСЕ ключи префикса → полный снимок, без дельта-оптимизации.
  await activeTransport.pull(
    targetToken,
    (rows) => {
      if (!isCurrent()) return;
      for (const r of rows) if (r.key.startsWith(prefix)) keys.add(r.key);
    },
    undefined,
    { full: true },
  );
  if (!isCurrent()) return;
  let n = 0;
  for (const k of keys) {
    if (!isCurrent()) return;
    // Ограничение: удаление не должно превращаться в тысячи запросов на телефоне.
    if (n++ >= 500) break;
    await activeTransport.removeKey(targetToken, k);
  }
}

/**
 * Убрать из облака всё, что принадлежит пространству атлета.
 *
 * Нужно после локального «удалил данные атлета»: без этого удаление было бы
 * правдой только на этом телефоне, а копия осталась бы на сервере (и вернулась
 * бы на новом устройстве). Домашнее пространство не трогаем — это данные
 * тренера.
 *
 * Если у пространства был свой токен (телефон атлета), убираем и его строки, и
 * оставляем маркер отзыва: иначе на телефоне атлета осталась бы локальная копия,
 * которую он продолжал бы видеть.
 */
export async function purgeSpacesFromCloud(spaceIds: readonly string[]): Promise<number> {
  const ids = (spaceIds || []).filter((id) => !!id && id !== HOME_SPACE_ID);
  if (!ids.length) return 0;
  // Просьба записывается ДО попытки: без сети она не потеряется и повторится при
  // следующем старте синхронизации, а не исчезнет молча.
  rememberPendingPurges(ids);
  return flushPendingPurges();
}

/**
 * Довести до конца отложенные удаления из облака.
 *
 * Зовётся при старте синхронизации (и из `purgeSpacesFromCloud`): «удалил данные
 * атлета» должно означать удаление и в тот раз, когда сети не было. Без этого
 * телефон атлета продолжал бы читать облачную копию и заливать её обратно.
 */
export async function flushPendingPurges(): Promise<number> {
  if (!started || !transport || !token) return 0;
  const gen = syncGeneration;
  const pending = readPendingPurges();
  if (!pending.length) return 0;
  const left: PendingPurge[] = [];
  let purged = 0;
  for (const item of pending) {
    if (gen !== syncGeneration) return purged;
    if (await purgeOneSpace(item.spaceId, item.token, gen)) purged++;
    else left.push(item);
    if (gen !== syncGeneration) return purged;
  }
  if (gen !== syncGeneration) return purged;
  writePendingPurges(left);
  return purged;
}

/** Убрать одно пространство из облака. `false` — получилось не всё, повторим. */
async function purgeOneSpace(spaceId: string, knownToken?: string, gen: number = syncGeneration): Promise<boolean> {
  if (!transport || !token) return false;
  const activeTransport = transport;
  const isCurrent = () => gen === syncGeneration;
  const rec = spaceTokenRecord(spaceId);
  const prefixes = spacePrefixes(spaceId);
  // Свой токен — всегда, токен пространства — если он есть. Старые копии под
  // токеном тренера тоже уходят: иначе они вернулись бы на другом устройстве.
  const tokens = new Set<string>([token]);
  // Токен пространства берём из реестра, а если запись уже убрана — из отложенной
  // просьбы: без него не поставить маркер «доступ отозван».
  const spaceToken = knownToken ?? rec?.token;
  if (spaceToken) tokens.add(spaceToken);
  let ok = true;
  for (const t of tokens) {
    for (const prefix of prefixes) {
      if (!isCurrent()) return false;
      try {
        if (activeTransport.removePrefix) await activeTransport.removePrefix(t, prefix);
        else await removeByPrefixFallback(t, prefix, isCurrent);
      } catch {
        if (!isCurrent()) return false;
        // Транспорт не справился — пробуем по одной строке (и молчим: локальные
        // данные уже удалены, это «догоняющая» уборка).
        try {
          await removeByPrefixFallback(t, prefix, isCurrent);
        } catch {
          ok = false;
        }
      }
      if (!isCurrent()) return false;
    }
  }
  if (spaceToken) {
    if (!isCurrent()) return false;
    // Маркер пишем ПОСЛЕ очистки: он не попадает под префиксы пространства,
    // поэтому переживает её и доходит до телефона атлета.
    if (!(await writeRevokedMarker(spaceToken, spaceId))) ok = false;
    if (!isCurrent()) return false;
  }
  // Метаданные (mtime/dirty/сигнатуры IndexedDB) этого пространства больше не нужны:
  // иначе при следующем pull мы считали бы удалённые ключи «локально изменёнными».
  const hit = (k: string) => prefixes.some((p) => k.startsWith(p));
  let metaChanged = false;
  for (const k of Array.from(mtimes.keys())) {
    if (!hit(k)) continue;
    mtimes.delete(k);
    dirty.delete(k);
    metaChanged = true;
  }
  purgePendingDirtyByPrefixes(prefixes);
  let idbChanged = false;
  for (const k of Array.from(idbMeta.keys())) {
    if (!hit(k)) continue;
    idbMeta.delete(k);
    idbMetaDirty = true;
    idbChanged = true;
  }
  if (metaChanged) persistMeta();
  if (idbChanged) persistIdbMeta();
  // Токен пространства больше не обслуживаем — но только когда уборка прошла и
  // запись всё ещё про этот токен: если тренер успел создать новый код, отзывать
  // (и убирать) его нельзя. Новый код создаст новый токен.
  if (ok && rec && rec.token === spaceToken) removeSpaceToken(spaceId);
  return ok;
}

interface PendingPurge {
  spaceId: string;
  /** Токен пространства на момент просьбы: после удаления записи взять его негде. */
  token?: string;
}

function readPendingPurges(): PendingPurge[] {
  try {
    const raw = origGetItem ? origGetItem(PURGE_PENDING_KEY) : localStorage.getItem(PURGE_PENDING_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
      .map((x) => ({
        spaceId: typeof x.spaceId === 'string' ? x.spaceId : '',
        ...(typeof x.token === 'string' && x.token ? { token: x.token } : {}),
      }))
      .filter((x) => !!x.spaceId && x.spaceId !== HOME_SPACE_ID);
  } catch {
    return [];
  }
}

function writePendingPurges(items: readonly PendingPurge[]): void {
  try {
    const raw = JSON.stringify(items);
    if (origSetItem) origSetItem(PURGE_PENDING_KEY, raw);
    else localStorage.setItem(PURGE_PENDING_KEY, raw);
  } catch {
    /* quota — уборка повторится при следующем удалении */
  }
}

function rememberPendingPurges(ids: readonly string[]): void {
  const items = readPendingPurges();
  let changed = false;
  for (const spaceId of ids) {
    if (pushPendingPurge(items, spaceId, spaceTokenRecord(spaceId)?.token)) changed = true;
  }
  if (changed) writePendingPurges(items);
}

/**
 * Запомнить просьбу об одном пространстве. `token` — какой именно доступ надо
 * отозвать: после смены кода в реестре уже НОВЫЙ токен, а маркер старого нужно
 * доставить именно на старый телефон.
 */
function pushPendingPurge(items: PendingPurge[], spaceId: string, token?: string): boolean {
  if (!spaceId || spaceId === HOME_SPACE_ID) return false;
  if (items.some((i) => i.spaceId === spaceId)) return false;
  items.push({ spaceId, ...(token ? { token } : {}) });
  return true;
}

/** Очередь на повтор: маркер отзыва не записался, но доступ уже сменили. */
function rememberPendingMarker(spaceId: string, token: string): void {
  const items = readPendingPurges();
  if (pushPendingPurge(items, spaceId, token)) writePendingPurges(items);
}

/** Служебная строка под токеном пространства: «этот доступ больше не действует». */
async function writeRevokedMarker(targetToken: string, spaceId: string): Promise<boolean> {
  if (!transport) return false;
  try {
    await transport.replaceKey([
      {
        id: targetToken,
        key: spaceRevokedKey(spaceId),
        chunk_index: 0,
        chunk_count: 1,
        value: '1',
        updated_at: new Date(serverNowMs()).toISOString(),
      },
    ]);
    return true;
  } catch {
    // Маркер best-effort, но не «навсегда забытый»: просьба останется в очереди и
    // повторится при следующем старте синхронизации.
    return false;
  }
}

/** Строки одного пространства из облака под указанным токеном. */
async function pullSpaceRows(spaceId: string, fromTokens: readonly string[]): Promise<Map<string, KvRow[]>> {
  const out = new Map<string, KvRow[]>();
  if (!transport) return out;
  const prefixes = spacePrefixes(spaceId);
  for (const t of fromTokens) {
    // Копируем/переносим пространство целиком → полный снимок, без дельты.
    await transport.pull(
      t,
      (rows) => {
        for (const r of rows) {
          if (!prefixes.some((p) => r.key.startsWith(p))) continue;
          const list = out.get(r.key) || [];
          list.push(r);
          out.set(r.key, list);
        }
      },
      undefined,
      { full: true },
    );
  }
  return out;
}

/** Записать группы строк под другой токен (чанки проверяем: битую запись не копируем). */
async function writeRowsAs(rows: Map<string, KvRow[]>, targetToken: string): Promise<number> {
  if (!transport) return 0;
  let written = 0;
  for (const [key, keyRows] of rows) {
    const count = keyRows.find((r) => r.chunk_index === 0)?.chunk_count;
    if (!count || keyRows.filter((r) => r.chunk_index < count).length !== count) continue;
    const chunks = keyRows.filter((r) => r.chunk_index < count).sort((a, b) => a.chunk_index - b.chunk_index);
    const tsMs = Math.max(0, ...keyRows.map((r) => Date.parse(r.updated_at) || 0)) || serverNowMs();
    await transport.replaceKey(
      chunks.map((r, i) => ({
        id: targetToken,
        key,
        chunk_index: i,
        chunk_count: i === 0 ? chunks.length : 0,
        value: r.value,
        updated_at: new Date(tsMs).toISOString(),
      })),
    );
    written++;
  }
  return written;
}

/**
 * Перенести данные пространства под его собственный токен.
 *
 * Вызывается один раз — когда тренер создаёт код для телефона атлета. Что делает:
 *  1) выгружает накопленные локальные правки;
 *  2) читает из облака строки ЭТОГО пространства (под токеном тренера);
 *  3) дополняет их локальными ключами пространства, которых в облаке ещё нет
 *     (данные, созданные до включения синхронизации);
 *  4) пишет всё под токен пространства и ставит `migratedAt`.
 *
 * Старые строки под токеном тренера НЕ удаляем: они страховка на случай, если
 * телефон тренера в этот момент ещё писал под старым токеном. После `migratedAt`
 * они игнорируются при pull (см. `expectedToken`), а «удалить атлета» убирает и их.
 *
 * @returns true, если перенос завершён (в т.ч. если уже был выполнен).
 */
export async function migrateSpaceToToken(spaceId: string): Promise<boolean> {
  if (!started || !transport || !token) return false;
  const rec = spaceTokenRecord(spaceId);
  if (!rec || rec.revokedAt) return false;
  // Перенос делает только владелец-тренер: на телефоне атлета данные уже лежат
  // под его токеном, а «перенос» чужого пространства — не его действие.
  if (rec.role !== 'coach') return false;
  if (rec.migratedAt) return true;
  try {
    await flush();
    const rows = await pullSpaceRows(spaceId, [token]);
    // Локальные ключи пространства, которых нет в облаке (или они новее).
    const local = new Map<string, { value: string; ts: number }>();
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = deviceRawOrFallback(localStorage);
        const prefix = spaceKeyPrefix(spaceId);
        for (let i = 0; i < raw.length; i++) {
          const k = raw.key(i);
          if (!k || !k.startsWith(prefix)) continue;
          const v = raw.getItem(k);
          if (v == null) continue;
          local.set(k, { value: v, ts: mtimes.get(k) || serverNowMs() });
        }
      }
    } catch {
      /* хранилище недоступно — переносим то, что есть в облаке */
    }
    for (const [k, v] of local) {
      const remoteTs = (rows.get(k) ?? []).reduce((max, r) => Math.max(max, Date.parse(r.updated_at) || 0), 0);
      if (remoteTs > v.ts) continue;
      const chunks = chunkValue(v.value);
      rows.set(
        k,
        chunks.map((c, i) => ({
          id: token,
          key: k,
          chunk_index: i,
          chunk_count: i === 0 ? chunks.length : 0,
          value: c,
          updated_at: new Date(v.ts).toISOString(),
        })),
      );
    }
    // Записи IndexedDB пространства, которых в облаке ещё нет. Обычно их туда
    // уже выгрузил pushIdb, но тренер мог выйти из пространства раньше, чем
    // сработал цикл. Дописываем ТОЛЬКО отсутствующие: перезаписывать облачные
    // записи локальными нельзя — телефон атлета мог быть новее.
    try {
      const { readSpaceStores } = await import('./db');
      const stores = await readSpaceStores(spaceId);
      for (const [store, recs] of Object.entries(stores)) {
        for (const rec of recs as any[]) {
          const id = rec?.id;
          if (id == null) continue;
          const kvKey = `${IDB_KV_PREFIX}${spaceId}:${store}:${String(id)}`;
          if (rows.has(kvKey)) continue;
          const chunks = chunkValue(JSON.stringify(rec));
          rows.set(
            kvKey,
            chunks.map((c, i) => ({
              id: token,
              key: kvKey,
              chunk_index: i,
              chunk_count: i === 0 ? chunks.length : 0,
              value: c,
              updated_at: new Date(serverNowMs()).toISOString(),
            })),
          );
        }
      }
    } catch {
      /* база недоступна/пуста — переносим LS-часть и облачные записи */
    }
    await writeRowsAs(rows, rec.token);
    markSpaceTokenMigrated(spaceId, new Date().toISOString());
    return true;
  } catch {
    return false;
  }
}

/**
 * Сменить код доступа: данные переезжают на новый токен, старый отзывается.
 *
 * Зачем: старый телефон (потерян/передан другому) не должен продолжать получать
 * данные. Он увидит маркер отзыва и сотрёт у себя это пространство.
 */
export async function rotateSpaceToken(spaceId: string): Promise<string | null> {
  if (!started || !transport || !token) return null;
  const old = spaceTokenRecord(spaceId);
  if (!old || old.revokedAt) return null;
  // Менять ключ доступа может только тренер. Телефон атлета, подключённый по
  // коду, не должен «ротировать» чужой токен: данные разъехались бы между
  // старым и новым токенами, а тренер потерял бы доступ к своей же копии.
  if (old.role !== 'coach') return null;
  const source = old.migratedAt ? old.token : token;
  try {
    const rows = await pullSpaceRows(spaceId, [source]);
    const nextToken = randomSyncToken();
    await writeRowsAs(rows, nextToken);
    // Сначала отзываем старый доступ, потом публикуем новый: если запись нового
    // рекорда не удастся, старый код уже недействителен — это безопаснее.
    // Маркер имеет смысл только для токена пространства (не для токена тренера).
    // Если маркер не записался, старый телефон его всё равно получит: просьба
    // уходит в очередь повтора с ТЕМ токеном, который надо отозвать (`old.token`),
    // а не с новым — иначе телефон с новым кодом стёр бы себя.
    const marked = old.migratedAt ? await writeRevokedMarker(old.token, spaceId) : true;
    if (!marked) rememberPendingMarker(spaceId, old.token);
    const saved = writeSpaceTokenRecord({
      ...old,
      token: nextToken,
      createdAt: new Date().toISOString(),
      migratedAt: new Date().toISOString(),
      revokedAt: undefined,
    });
    if (!saved) return null;
    // Строки старого токена (если это был токен пространства) убираем.
    if (old.migratedAt) {
      for (const prefix of spacePrefixes(spaceId)) {
        try {
          if (transport.removePrefix) await transport.removePrefix(old.token, prefix);
          else await removeByPrefixFallback(old.token, prefix);
        } catch {
          /* данные уже под новым токеном — уборка догоняющая */
        }
      }
    }
    return nextToken;
  } catch {
    return null;
  }
}

/** Локальные ключи, которых нет ни в облаке, ни в mtimes (никогда не синкались) → выгрузить. */
function reconcileLocalKeys(remoteKeys: ReadonlySet<string>): void {
  if (typeof localStorage === 'undefined') return;
  for (let i = 0; i < localStorage.length; i++) {
    const logical = localStorage.key(i);
    if (!logical || !logical.startsWith('he_')) continue;
    // В облаке ключи лежат физическими (с пространством) — сравниваем как физические.
    const k = syncKey(logical);
    if (isKvExcludedKey(logical)) continue;
    if (!mtimes.has(k) && !remoteKeys.has(k)) {
      mtimes.set(k, serverNowMs());
      dirty.add(k);
      markPendingDirty(k);
    }
  }
}

async function pullWithTimeout(timeoutMs: number = PULL_TIMEOUT_MS): Promise<boolean> {
  if (!transport || !token) return true;
  const gen = syncGeneration;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let timedOut = false;
  let failed = false;
  let controller: AbortController | null = null;
  try {
    controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  } catch {
    controller = null;
  }
  try {
    await Promise.race([
      pull({ signal: controller?.signal }).then(
        () => {
          // pull() ловит быструю ошибку (HTTP 5xx/401, сеть) внутри и резолвится 0 со
          // статусом error: это не успешный pull — иначе flush выгрузит dirty в обход LWW.
          if (getKvSyncState().status === 'error') failed = true;
          return false;
        },
        () => {
          failed = true;
          return false;
        },
      ),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(
          () => {
            timedOut = true;
            resolve(true);
          },
          Math.max(1, timeoutMs),
        );
        pullTimeoutTimer = timer;
      }),
    ]);
  } catch {
    failed = true;
  } finally {
    if (timer != null) clearTimeout(timer);
    if (pullTimeoutTimer != null) {
      clearTimeout(pullTimeoutTimer);
      pullTimeoutTimer = null;
    }
  }
  if (!timedOut && !failed) return true;
  if (gen !== syncGeneration) return false;
  // Таймаут: обрываем зависшие fetch, иначе старый pull продолжит докачивать
  // манифест/строки в фоне, пока retry уже запустил новый (двойной трафик).
  if (timedOut) {
    try {
      controller?.abort();
    } catch {
      /* no-op */
    }
  }
  // Стартовый pull не уложился в бюджет (сеть зависла) или упал быстро (HTTP/сеть):
  // отменяем его до первого рендера. activePullRun=null делает isCurrent() ложным —
  // поздний ответ транспорта не применит строки и не перезапишет localStorage/облако.
  // Синк в этой сессии выключаем (error): flush и pull-интервал не стартуют; следующий
  // запуск/ручной retry повторит pull. Отложенную мету (mtimes) дописываем ДО сброса,
  // иначе правка, сделанная <300 мс до таймаута, потеряет mtime и проиграет облаку.
  const errorText = timedOut ? `pull timeout ${timeoutMs}ms` : state.error || 'pull error';
  flushPendingMetaWrites();
  pulling = false;
  activePullRun = null;
  applyingRemote = false;
  dirtyDuringPull.clear();
  started = false;
  token = '';
  transport = null;
  idbEnabled = false;
  if (flushTimer != null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (pullInterval != null) {
    clearInterval(pullInterval);
    pullInterval = null;
  }
  setState({ status: 'error', error: errorText });
  return false;
}

function keepAliveFlush(): void {
  if (!transport || !token || !dirty.size) return;
  // pagehide и beforeunload приходят почти одновременно — не шлём одни и те же
  // строки дважды (keepalive-запросы не должны дублировать выгрузку).
  const now = Date.now();
  if (keepAliveLastAt) {
    const elapsed = now - keepAliveLastAt;
    // Отрицательный elapsed (часы сдвинули назад) не должен глушить keepalive.
    if (elapsed >= 0 && elapsed < 1500) return;
  }
  const rows: KvRow[] = [];
  let bytes = 0;
  const encoder = new TextEncoder();
  for (const k of dirty) {
    let v: string | null = null;
    try {
      v = localStorage.getItem(k);
    } catch {
      continue;
    }
    if (v == null) continue;
    const ts = new Date(mtimes.get(k) || serverNowMs()).toISOString();
    const total = encoder.encode(v).length + 48;
    // слишком большие ключи отправляет обычный flush (visibilitychange/pagehide);
    // keepalive-запрос лимитирован браузером (~64КБ)
    if (bytes + total > KEEPALIVE_MAX_BYTES) continue;
    const chunks = chunkValue(v);
    const t = tokenOfSyncKey(k);
    for (let i = 0; i < chunks.length; i++) {
      rows.push({
        id: t,
        key: k,
        chunk_index: i,
        chunk_count: i === 0 ? chunks.length : 0,
        value: chunks[i],
        updated_at: ts,
      });
    }
    bytes += total;
  }
  if (rows.length) {
    keepAliveLastAt = now;
    try {
      transport.keepAlivePush(rows);
    } catch {
      /* no-op */
    }
  }
}

function backgroundDelayMs(): number {
  const base = Math.max(1, backgroundIntervalBaseMs);
  const raw = base * 2 ** Math.min(idlePullStreak, 4);
  return Math.min(raw, Math.max(base, PULL_IDLE_MAX_MS));
}

/**
 * Один фоновый цикл: pull (с троттлингом чужих токенов) → flush.
 * Раньше interval/focus/visibility/online запускали pull и flush параллельно
 * и без единого полёта — одни и те же манифесты/строки качались и слались
 * повторно. Здесь ровно один цикл за раз и адаптивная пауза при неизменной
 * версии на сервере (30 с → 60 → 120 → 240 → 300 с).
 */
async function runBackgroundSync(): Promise<void> {
  if (!started || !transport || !token || bootPullInProgress) return;
  if (backgroundSyncRun || activePullRun) return;
  const run = {};
  backgroundSyncRun = run;
  lastBackgroundSyncAt = Date.now();
  try {
    const applied = await pull({ reload: true, background: true });
    if (backgroundSyncRun !== run) return;
    if (applied > 0) idlePullStreak = 0;
    else idlePullStreak = Math.min(idlePullStreak + 1, 4);
    nextBackgroundPullAt = Date.now() + backgroundDelayMs();
    await flush();
  } finally {
    if (backgroundSyncRun === run) backgroundSyncRun = null;
  }
}

/** Событие возврата/сети: тянем сразу, но не чаще cooldown и без параллельных pull. */
function requestBackgroundSync(): void {
  if (!started || !transport || !token || bootPullInProgress) return;
  if (activePullRun || backgroundSyncRun) return;
  const now = Date.now();
  const base = Math.max(1, backgroundIntervalBaseMs);
  const cooldown = Math.min(BACKGROUND_PULL_MIN_GAP_MS, Math.floor(base / 2));
  if (lastBackgroundSyncAt) {
    const since = now - lastBackgroundSyncAt;
    // Отрицательный since — часы сдвинули назад: не блокируем возврат в приложение.
    if (since >= 0 && since < cooldown) return;
  }
  idlePullStreak = 0;
  nextBackgroundPullAt = 0;
  void runBackgroundSync();
}

function flushOnHide(): void {
  writeMetaNow();
  // Идёт сетевой pull — не шлём те же dirty-ключи параллельно ему: они уйдут
  // следующим flush после завершения pull (persist-очередь уже сохранена).
  if (!activePullRun) void flush();
}

function startPullInterval(pullIntervalMs: number): void {
  backgroundIntervalBaseMs = Math.max(1, pullIntervalMs);
  if (pullInterval != null) clearInterval(pullInterval);
  // фоновый цикл: pull + повторная попытка flush (застрявшие dirty-ключи)
  pullInterval = setInterval(() => {
    if (!started) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const now = Date.now();
    const untilNext = nextBackgroundPullAt - now;
    // Нормальное ожидание — не больше максимальной паузы; отрицательное или
    // аномально большое значение означает сдвиг часов назад — тянем сейчас.
    if (nextBackgroundPullAt && untilNext > 0 && untilNext <= PULL_IDLE_MAX_MS + backgroundIntervalBaseMs) {
      void flush();
      return;
    }
    if (nextBackgroundPullAt && (untilNext <= 0 || untilNext > PULL_IDLE_MAX_MS + backgroundIntervalBaseMs)) {
      nextBackgroundPullAt = 0;
    }
    if (activePullRun || backgroundSyncRun) return;
    void runBackgroundSync();
  }, pullIntervalMs);
}

function attachLifecycle(pullIntervalMs: number): void {
  if (typeof window === 'undefined') return;
  startPullInterval(pullIntervalMs);
  if (lifecycleAttached) return;
  lifecycleAttached = true;
  window.addEventListener('online', () => {
    if (!started) return;
    idlePullStreak = 0;
    nextBackgroundPullAt = 0;
    requestBackgroundSync();
    if (!activePullRun) void flush();
  });
  document.addEventListener('visibilitychange', () => {
    if (!started) return;
    if (document.visibilityState === 'hidden') {
      flushOnHide();
    } else {
      // вернулись в приложение → подтянуть изменения с другого устройства
      idlePullStreak = 0;
      nextBackgroundPullAt = 0;
      requestBackgroundSync();
      if (!activePullRun) void flush();
    }
  });
  window.addEventListener('focus', () => {
    if (!started) return;
    requestBackgroundSync();
  });
  // APK: WebView не всегда шлёт pagehide при сворачивании, а Capacitor знает
  // точно. Свернули/закрыли приложение — выгружаем накопленное; вернулись —
  // подтягиваем изменения с другого устройства.
  void (async () => {
    try {
      const { isCapacitorNative } = await import('./app-platform');
      if (!isCapacitorNative()) return;
      const { App } = await import('@capacitor/app');
      await App.addListener('appStateChange', ({ isActive }) => {
        if (!started) return;
        if (isActive) {
          idlePullStreak = 0;
          nextBackgroundPullAt = 0;
          requestBackgroundSync();
          if (!activePullRun) void flush();
          return;
        }
        flushOnHide();
      });
    } catch {
      /* веб или плагин недоступен — хватает pagehide/visibilitychange */
    }
  })();
  window.addEventListener('pagehide', () => {
    if (!started) return;
    writeMetaNow();
    keepAliveFlush();
  });
  window.addEventListener('beforeunload', () => {
    if (!started) return;
    writeMetaNow();
    keepAliveFlush();
  });
}

/* ------------------------------------------------------------------ */
/* Транспорт на Supabase REST                                          */
/* ------------------------------------------------------------------ */

/**
 * REST-запросы с явным `x-user-token` на каждый вызов.
 *
 * Раньше здесь был supabase-js с токеном в заголовках клиента. Для пространств
 * атлетов это не годится: у каждой строки может быть СВОЙ токен, а клиент один.
 * Заодно из графа ушёл supabase-js (меньше вес APK), запросы не изменились.
 */
/**
 * Дельта-состояние по токену: версия серверного манифеста и отпечатки ключей.
 * `version = null` — версию ещё не подтверждали RPC (после полного снимка).
 */
interface DeltaTokenState {
  version: string | null;
  keys: Record<string, string>;
  /**
   * Ключи, отпечатки которых уже учтены в version, но строки ядру не доставлены
   * (ядро их сейчас не применит). Докачиваются, когда `skipKey` перестанет их
   * скрывать; число — сколько раз ядро уже отказалось применить ключ (защита от
   * бесконечной докачки безнадёжного ключа).
   */
  stale?: Record<string, number>;
}
type DeltaStateStore = Record<string, DeltaTokenState>;

/** Пауза перед повторной проверкой RPC, если функции ещё нет в проекте. */
const DELTA_RPC_RETRY_MS = 15 * 60_000;
/** Если изменилось больше ключей — дешевле забрать полный снимок, чем N запросов. */
const DELTA_FULL_PULL_THRESHOLD = 40;
/** Сколько раз ключ, который ядро не применяет, докачивается прежде чем перестать его тянуть. */
const DELTA_STALE_MAX_ATTEMPTS = 10;
let deltaRpcUnavailableUntil = 0;

function readRpcBackoffUntil(): number {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(DELTA_RPC_BACKOFF_KEY) : null;
    const ms = raw ? Number(raw) : 0;
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  } catch {
    return 0;
  }
}

function writeRpcBackoffUntil(untilMs: number): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (untilMs > 0) localStorage.setItem(DELTA_RPC_BACKOFF_KEY, String(untilMs));
    else localStorage.removeItem(DELTA_RPC_BACKOFF_KEY);
  } catch {
    /* quota — пауза останется только в памяти */
  }
}

function markRpcUnavailable(nowMs: number): void {
  deltaRpcUnavailableUntil = nowMs + DELTA_RPC_RETRY_MS;
  writeRpcBackoffUntil(deltaRpcUnavailableUntil);
}

function clearRpcUnavailable(): void {
  if (!deltaRpcUnavailableUntil && !readRpcBackoffUntil()) return;
  deltaRpcUnavailableUntil = 0;
  writeRpcBackoffUntil(0);
}

function readDeltaStore(): DeltaStateStore {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = origGetItem ? origGetItem(DELTA_STATE_KEY) : localStorage.getItem(DELTA_STATE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: DeltaStateStore = {};
    for (const [tok, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const rec = val as { version?: unknown; keys?: unknown; stale?: unknown };
      const keys: Record<string, string> = {};
      if (rec.keys && typeof rec.keys === 'object' && !Array.isArray(rec.keys)) {
        for (const [k, fp] of Object.entries(rec.keys as Record<string, unknown>)) {
          if (typeof fp === 'string') keys[k] = fp;
        }
      }
      const stale: Record<string, number> = {};
      if (rec.stale && typeof rec.stale === 'object' && !Array.isArray(rec.stale)) {
        for (const [k, flag] of Object.entries(rec.stale as Record<string, unknown>)) {
          if (!(k in keys)) continue;
          if (typeof flag === 'number' && flag > 0) stale[k] = flag;
          else if (flag === true) stale[k] = 1;
        }
      }
      const entry: DeltaTokenState = { version: typeof rec.version === 'string' ? rec.version : null, keys };
      if (Object.keys(stale).length) entry.stale = stale;
      out[tok] = entry;
    }
    return out;
  } catch {
    return {};
  }
}

function writeDeltaStore(store: DeltaStateStore): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = JSON.stringify(store);
    if (origSetItem) origSetItem(DELTA_STATE_KEY, raw);
    else localStorage.setItem(DELTA_STATE_KEY, raw);
  } catch {
    /* quota — не критично: без состояния будет полный pull */
  }
}

/** Отпечаток ключа в формате серверного манифеста: `<updated_ms>:<chunk_count>:<chunks>`. */
type FingerprintRow = Pick<KvRow, 'key' | 'chunk_index' | 'chunk_count' | 'updated_at'>;
function keyFingerprint(rows: FingerprintRow[]): string {
  let ms = 0;
  for (const r of rows) {
    const t = Date.parse(r.updated_at) || 0;
    if (t > ms) ms = t;
  }
  const count = rows.find((r) => r.chunk_index === 0)?.chunk_count ?? rows.length;
  return `${ms}:${count}:${rows.length}`;
}

type DeltaRpcResult =
  { version: string; same: true } | { version: string; same: false; manifest: Record<string, string> };

function parseDeltaResponse(value: unknown): DeltaRpcResult | null {
  // PostgREST для скалярной jsonb-функции отдаёт объект; массив из одного элемента
  // допускаем как защиту от другой обёртки — иначе безопасный откат на полный pull.
  let payload: unknown = value;
  if (Array.isArray(payload)) {
    if (payload.length !== 1) return null;
    payload = payload[0];
  }
  if (!payload || typeof payload !== 'object') return null;
  const o = payload as Record<string, unknown>;
  if (typeof o.version !== 'string' || typeof o.same !== 'boolean') return null;
  if (o.same) return { version: o.version, same: true };
  const m = o.manifest;
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  const manifest: Record<string, string> = {};
  for (const [k, fp] of Object.entries(m as Record<string, unknown>)) {
    if (typeof fp !== 'string') return null;
    manifest[k] = fp;
  }
  return { version: o.version, same: false, manifest };
}

export class SupabaseKvTransport implements KvTransport {
  private headers(targetToken: string, extra: Record<string, string> = {}): Record<string, string> {
    return {
      apikey: SUPABASE_ANON,
      Authorization: `Bearer ${SUPABASE_ANON}`,
      'x-user-token': targetToken,
      ...extra,
    };
  }

  private readServerNow(resp: Response, onServerNow?: (ms: number) => void): void {
    if (!onServerNow) return;
    const dateHeader = resp.headers.get('date');
    const serverNow = dateHeader ? Date.parse(dateHeader) : 0;
    if (serverNow) onServerNow(serverNow);
  }

  /** Полный снимок токена: все строки user_kv + манифест отпечатков ключей. */
  private async pullFull(
    target: string,
    onRows: (rows: KvRow[]) => void,
    onServerNow?: (ms: number) => void,
    signal?: AbortSignal,
  ): Promise<Map<string, string>> {
    const byKey = new Map<string, KvRow[]>();
    let offset = 0;
    for (;;) {
      const qs = new URLSearchParams({
        select: '*',
        id: `eq.${target}`,
        order: 'key.asc,chunk_index.asc',
        limit: String(PULL_PAGE),
        offset: String(offset),
      });
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/user_kv?${qs.toString()}`, {
        headers: this.headers(target, { Accept: 'application/json' }),
        ...(signal ? { signal } : {}),
      });
      if (!resp.ok) throw new Error(`pull failed: HTTP ${resp.status}`);
      // серверные часы из Date-заголовка — единый источник правды для LWW
      this.readServerNow(resp, onServerNow);
      const data = (await resp.json()) as KvRow[];
      const page = Array.isArray(data) ? data : [];
      if (page.length) {
        onRows(page);
        for (const r of page) {
          const list = byKey.get(r.key);
          if (list) list.push(r);
          else byKey.set(r.key, [r]);
        }
      }
      if (page.length < PULL_PAGE) break;
      offset += PULL_PAGE;
    }
    const manifest = new Map<string, string>();
    for (const [k, rows] of byKey) manifest.set(k, keyFingerprint(rows));
    return manifest;
  }

  /**
   * Только метаданные токена (без колонки value) → манифест отпечатков.
   * Резервный путь, когда дельта-RPC недоступен: вместо повторного SELECT *
   * со всеми значениями (именно он выжигал egress) скачиваем дешёвые
   * key/chunk_index/chunk_count/updated_at и потом тянем значения только
   * изменившихся ключей через fetchKeyRows.
   */
  private async pullManifestOnly(
    target: string,
    onServerNow?: (ms: number) => void,
    signal?: AbortSignal,
  ): Promise<Map<string, string>> {
    const byKey = new Map<string, FingerprintRow[]>();
    let offset = 0;
    for (;;) {
      const qs = new URLSearchParams({
        select: 'key,chunk_index,chunk_count,updated_at',
        id: `eq.${target}`,
        order: 'key.asc,chunk_index.asc',
        limit: String(PULL_PAGE),
        offset: String(offset),
      });
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/user_kv?${qs.toString()}`, {
        headers: this.headers(target, { Accept: 'application/json' }),
        ...(signal ? { signal } : {}),
      });
      if (!resp.ok) throw new Error(`pull failed: HTTP ${resp.status}`);
      this.readServerNow(resp, onServerNow);
      const data = (await resp.json()) as FingerprintRow[];
      const page = Array.isArray(data) ? data : [];
      for (const r of page) {
        if (!r || typeof r.key !== 'string') continue;
        const list = byKey.get(r.key);
        if (list) list.push(r);
        else byKey.set(r.key, [r]);
      }
      if (page.length < PULL_PAGE) break;
      offset += PULL_PAGE;
    }
    const manifest = new Map<string, string>();
    for (const [k, rows] of byKey) manifest.set(k, keyFingerprint(rows));
    return manifest;
  }

  /** Фиксация дельта-состояния: сразу либо после подтверждения apply от ядра. */
  private deferStateSave(
    target: string,
    prev: DeltaTokenState | null,
    next: DeltaTokenState,
    opts?: KvPullOptions,
  ): void {
    const commit = (info?: KvCommitInfo) => this.commitDeltaState(target, prev, next, info?.skippedKeys);
    if (opts?.onDeferredCommit) opts.onDeferredCommit(commit);
    else commit();
  }

  /**
   * Записать новое дельта-состояние токена.
   * - `skippedKeys` ядро не применило: отпечатки фиксируются, ключи помечаются
   *   stale и будут доставлены повторно, когда ядро сможет их принять;
   * - ключи, записанные локально во время pull (`noteKeyFingerprint`), не затираются;
   * - удалённые в облаке ключи выпадают из манифеста вместе со stale-метками.
   */
  private commitDeltaState(
    target: string,
    prev: DeltaTokenState | null,
    next: DeltaTokenState,
    skippedKeys?: Iterable<string>,
  ): void {
    const store = readDeltaStore();
    const cur = store[target];
    const prevKeys = prev?.keys ?? {};
    const curKeys = cur?.keys ?? {};
    const merged: Record<string, string> = {};
    for (const [k, fp] of Object.entries(next.keys)) {
      if (cur && k in curKeys && curKeys[k] !== prevKeys[k]) {
        // Ключ записан локально, пока шёл pull, — не затираем его отпечаток.
        merged[k] = curKeys[k];
        continue;
      }
      merged[k] = fp;
    }
    // Ключи, появившиеся локальными записями во время pull и отсутствующие в манифесте.
    for (const [k, fp] of Object.entries(curKeys)) {
      if (k in merged || k in next.keys) continue;
      if (prevKeys[k] !== fp) merged[k] = fp;
    }
    const stale: Record<string, number> = {};
    for (const [k, n] of Object.entries(next.stale ?? {})) {
      if (k in merged) stale[k] = n;
    }
    for (const k of skippedKeys ?? []) {
      if (!(k in merged) || k in stale) continue;
      const attempts = (prev?.stale?.[k] ?? cur?.stale?.[k] ?? 0) + 1;
      if (attempts <= DELTA_STALE_MAX_ATTEMPTS) stale[k] = attempts;
    }
    const entry: DeltaTokenState = { version: next.version, keys: merged };
    if (Object.keys(stale).length) entry.stale = stale;
    store[target] = entry;
    writeDeltaStore(store);
  }

  /** Полный снимок + запись его манифеста в локальное дельта-состояние. */
  private async fullPullAndStore(
    target: string,
    onRows: (rows: KvRow[]) => void,
    onServerNow?: (ms: number) => void,
    prev: DeltaTokenState | null = null,
    versionOverride?: string | null,
    opts?: KvPullOptions,
  ): Promise<Map<string, string>> {
    const skipKey = opts?.skipKey;
    // Полный снимок тоже уважает skipKey ядра: скрытые ключи не отдаём, а помечаем stale.
    const deliverRows = skipKey ? (rows: KvRow[]) => onRows(rows.filter((r) => !skipKey(r.key))) : onRows;
    const manifest = await this.pullFull(target, deliverRows, onServerNow, opts?.signal);
    const version = versionOverride !== undefined ? versionOverride : prev ? prev.version : null;
    const stale: Record<string, number> = {};
    if (skipKey) {
      for (const k of manifest.keys()) if (skipKey(k)) stale[k] = prev?.stale?.[k] ?? 1;
    }
    const next: DeltaTokenState = { version, keys: Object.fromEntries(manifest) };
    if (Object.keys(stale).length) next.stale = stale;
    this.deferStateSave(target, prev, next, opts);
    return manifest;
  }

  /** Строки одного ключа (все чанки) — дельта-докачка после смены отпечатка. */
  private async fetchKeyRows(
    target: string,
    key: string,
    onRows: (rows: KvRow[]) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    let offset = 0;
    for (;;) {
      const qs = new URLSearchParams({
        select: '*',
        id: `eq.${target}`,
        key: `eq.${key}`,
        order: 'chunk_index.asc',
        limit: String(PULL_PAGE),
        offset: String(offset),
      });
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/user_kv?${qs.toString()}`, {
        headers: this.headers(target, { Accept: 'application/json' }),
        ...(signal ? { signal } : {}),
      });
      if (!resp.ok) throw new Error(`pull failed: HTTP ${resp.status}`);
      const data = (await resp.json()) as KvRow[];
      const rows = Array.isArray(data) ? data : [];
      if (rows.length) onRows(rows);
      if (rows.length < PULL_PAGE) break;
      offset += PULL_PAGE;
    }
  }

  /**
   * Резервный pull без значения колонки value: манифест по метаданным, затем
   * докачка значений только изменившихся ключей (или один полный снимок, если
   * изменилось больше DELTA_FULL_PULL_THRESHOLD ключей).
   */
  private async fallbackManifest(
    target: string,
    state: DeltaTokenState,
    onRows: (rows: KvRow[]) => void,
    onServerNow?: (ms: number) => void,
    opts?: KvPullOptions,
  ): Promise<void> {
    const skipKey = opts?.skipKey;
    const manifest = await this.pullManifestOnly(target, onServerNow, opts?.signal);
    const prevStale = state.stale ?? {};
    const nextStale: Record<string, number> = {};
    if (skipKey) {
      for (const [k, fp] of manifest) {
        if (!skipKey(k)) continue;
        if (state.keys[k] !== fp || prevStale[k]) nextStale[k] = prevStale[k] ?? 1;
      }
    }
    const changed: string[] = [];
    for (const [k, fp] of manifest) {
      if (skipKey && skipKey(k)) continue;
      if (state.keys[k] !== fp || prevStale[k]) changed.push(k);
    }
    if (changed.length > DELTA_FULL_PULL_THRESHOLD && !skipKey) {
      const fullManifest = await this.pullFull(target, onRows, onServerNow, opts?.signal);
      const next: DeltaTokenState = { version: state.version, keys: Object.fromEntries(fullManifest) };
      this.deferStateSave(target, state, next, opts);
      opts?.onRemoteKeys?.([...fullManifest.keys()]);
      return;
    }
    for (const key of changed) await this.fetchKeyRows(target, key, onRows, opts?.signal);
    const next: DeltaTokenState = { version: state.version, keys: Object.fromEntries(manifest) };
    if (Object.keys(nextStale).length) next.stale = nextStale;
    this.deferStateSave(target, state, next, opts);
    opts?.onRemoteKeys?.([...manifest.keys()]);
  }

  /** Сверка версии с сервером и докачка только изменившихся ключей. */
  private async pullDelta(
    target: string,
    state: DeltaTokenState,
    onRows: (rows: KvRow[]) => void,
    onServerNow?: (ms: number) => void,
    opts?: KvPullOptions,
  ): Promise<void> {
    const skipKey = opts?.skipKey;
    const fallbackFull = async (): Promise<void> => {
      await this.fallbackManifest(target, state, onRows, onServerNow, opts);
    };

    const rpcLeft = Math.max(deltaRpcUnavailableUntil, readRpcBackoffUntil()) - Date.now();
    // Отрицательный/аномально большой остаток (часы сдвинули назад) не держит RPC в паузе.
    if (rpcLeft > 0 && rpcLeft <= DELTA_RPC_RETRY_MS) {
      await fallbackFull();
      return;
    }
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/rpc/user_kv_sync`, {
      method: 'POST',
      headers: this.headers(target, {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }),
      body: JSON.stringify({ p_token: target, p_known_version: state.version }),
      ...(opts?.signal ? { signal: opts.signal } : {}),
    });
    if (!resp.ok) {
      let code = '';
      try {
        const text = await resp.text();
        try {
          code = String((JSON.parse(text) as { code?: unknown })?.code || '');
        } catch {
          code = '';
        }
      } catch {
        /* тело не прочиталось — ориентируемся на статус */
      }
      if (resp.status === 404 || code === 'PGRST202') {
        // RPC ещё не применён в проекте: дешёвый pull по метаданным +
        // докачка изменившихся ключей; пауза перед повторной проверкой RPC
        // сохраняется в localStorage, чтобы перезапуск не долбил его сразу.
        markRpcUnavailable(Date.now());
        await fallbackFull();
        return;
      }
      throw new Error(`pull failed: HTTP ${resp.status}`);
    }
    this.readServerNow(resp, onServerNow);
    const parsed = parseDeltaResponse(await resp.json().catch(() => null));
    if (!parsed) {
      // Неожиданный ответ (старая схема функции/PostgREST) — безопасный откат.
      markRpcUnavailable(Date.now());
      await fallbackFull();
      return;
    }
    clearRpcUnavailable();
    if (parsed.same) {
      // Версия не менялась, но могли остаться stale-ключи (ядро раньше их не
      // применяло — например, пока было открыто чужое пространство). Доставляем
      // те, что сейчас не скрыты skipKey, и снимаем с них stale после apply.
      const staleAll = Object.keys(state.stale ?? {});
      const retry = staleAll.filter((k) => !skipKey || !skipKey(k));
      if (retry.length) {
        for (const key of retry) await this.fetchKeyRows(target, key, onRows, opts?.signal);
        const remaining: Record<string, number> = {};
        for (const k of staleAll) {
          if (skipKey && skipKey(k)) remaining[k] = state.stale?.[k] ?? 1;
        }
        const next: DeltaTokenState = { version: parsed.version, keys: state.keys };
        if (Object.keys(remaining).length) next.stale = remaining;
        this.deferStateSave(target, state, next, opts);
      } else if (state.version !== parsed.version) {
        const next: DeltaTokenState = { version: parsed.version, keys: state.keys };
        if (state.stale) next.stale = state.stale;
        this.deferStateSave(target, state, next, opts);
      }
      opts?.onRemoteKeys?.(Object.keys(state.keys));
      return;
    }
    const nextKeys = parsed.manifest;
    const prevStale = state.stale ?? {};
    const changed: string[] = [];
    for (const [k, fp] of Object.entries(nextKeys)) {
      if (skipKey && skipKey(k)) continue;
      if (state.keys[k] !== fp || prevStale[k]) changed.push(k);
    }
    // Скрытые skipKey ключи не качаем; если их отпечаток изменился или они уже
    // были stale — запоминаем, чтобы докачать после выхода из чужого пространства.
    const nextStale: Record<string, number> = {};
    if (skipKey) {
      for (const [k, fp] of Object.entries(nextKeys)) {
        if (!skipKey(k)) continue;
        if (state.keys[k] !== fp || prevStale[k]) nextStale[k] = prevStale[k] ?? 1;
      }
    }
    if (changed.length > DELTA_FULL_PULL_THRESHOLD && !skipKey) {
      const manifest = await this.pullFull(target, onRows, onServerNow, opts?.signal);
      const next: DeltaTokenState = { version: parsed.version, keys: Object.fromEntries(manifest) };
      this.deferStateSave(target, state, next, opts);
      opts?.onRemoteKeys?.([...manifest.keys()]);
      return;
    }
    for (const key of changed) {
      await this.fetchKeyRows(target, key, onRows, opts?.signal);
    }
    // Версию фиксируем только после успешной докачки и apply в ядре.
    const next: DeltaTokenState = { version: parsed.version, keys: nextKeys };
    if (Object.keys(nextStale).length) next.stale = nextStale;
    this.deferStateSave(target, state, next, opts);
    opts?.onRemoteKeys?.(Object.keys(nextKeys));
  }

  async pull(
    target: string,
    onRows: (rows: KvRow[]) => void,
    onServerNow?: (ms: number) => void,
    opts?: KvPullOptions,
  ): Promise<void> {
    if (!SUPABASE_URL || !SUPABASE_ANON) throw new Error('Supabase not configured');
    if (opts?.full) {
      // Служебный полный снимок (миграция/очистка пространства): дельта-состояние
      // не трогаем — его обновят обычные pull'ы (иначе зафиксировали бы отпечатки
      // строк, которые ядро не применяло).
      const skipKey = opts.skipKey;
      const deliverRows = skipKey ? (rows: KvRow[]) => onRows(rows.filter((r) => !skipKey(r.key))) : onRows;
      const manifest = await this.pullFull(target, deliverRows, onServerNow, opts.signal);
      opts.onRemoteKeys?.([...manifest.keys()]);
      return;
    }
    const existing = readDeltaStore()[target];
    if (!existing) {
      // Первый pull на устройстве: полный снимок (как раньше) наполняет манифест.
      const manifest = await this.fullPullAndStore(target, onRows, onServerNow, null, null, opts);
      opts?.onRemoteKeys?.([...manifest.keys()]);
      return;
    }
    await this.pullDelta(target, existing, onRows, onServerNow, opts);
  }

  /** Локально отмечает запись ключа, чтобы следующий pull не качал свои же данные обратно. */
  private noteKeyFingerprint(target: string, key: string, fp: string | null): void {
    const store = readDeltaStore();
    const state = store[target];
    if (!state) return;
    if (fp === null) delete state.keys[key];
    else state.keys[key] = fp;
    if (state.stale?.[key]) {
      // Ключ записан локально — старый stale-снимок докачивать больше не нужно.
      delete state.stale[key];
      if (!Object.keys(state.stale).length) delete state.stale;
    }
    writeDeltaStore(store);
  }

  /** Число чанков ключа по известному дельта-состоянию (null — ещё не знали). */
  private knownChunkCount(token: string, key: string): number | null {
    try {
      const fp = readDeltaStore()[token]?.keys?.[key];
      if (!fp) return null;
      const n = Number(fp.split(':')[2]);
      return Number.isFinite(n) && n > 0 ? n : null;
    } catch {
      return null;
    }
  }

  async replaceKey(rows: KvRow[]): Promise<void> {
    const key = rows[0]?.key;
    const rowToken = rows[0]?.id;
    if (!key || !rowToken) return;
    // Upsert заменяет чанки 0..N-1; удалять нужно только «хвост» старых чанков
    // с индексом >= N. Раньше делали безусловный DELETE всего ключа + POST —
    // два запроса и окно, где ключ отсутствует. Если прежних чанков было не
    // больше N (обычный случай) или ключ новый для дельта-состояния, DELETE не
    // нужен: чанк 0 несёт новый chunk_count, читатели игнорируют лишние чанки.
    // Если у сервера всё же остался хвост от чужой записи, его отпечаток разойдётся
    // с манифестом (лишний pull), а следующая запись этого ключа с меньшим числом
    // чанков удалит хвост (prevChunks > rows.length).
    const prevChunks = this.knownChunkCount(rowToken, key);
    if (prevChunks !== null && prevChunks > rows.length) {
      const delQs = new URLSearchParams({
        id: `eq.${rowToken}`,
        key: `eq.${key}`,
        chunk_index: `gte.${rows.length}`,
      });
      const del = await fetch(`${SUPABASE_URL}/rest/v1/user_kv?${delQs.toString()}`, {
        method: 'DELETE',
        headers: this.headers(rowToken),
      });
      if (!del.ok) throw new Error(`delete failed: HTTP ${del.status}`);
    }
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/user_kv?on_conflict=id,key,chunk_index`, {
      method: 'POST',
      headers: this.headers(rowToken, {
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      }),
      body: JSON.stringify(rows),
    });
    if (!resp.ok) throw new Error(`push failed: HTTP ${resp.status}`);
    this.noteKeyFingerprint(rowToken, key, keyFingerprint(rows));
  }

  async removeKey(token: string, key: string): Promise<void> {
    const qs = new URLSearchParams({ id: `eq.${token}`, key: `eq.${key}` });
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/user_kv?${qs.toString()}`, {
      method: 'DELETE',
      headers: this.headers(token),
    });
    if (!resp.ok) throw new Error(`delete failed: HTTP ${resp.status}`);
    this.noteKeyFingerprint(token, key, null);
  }

  /**
   * Удаление всех ключей пространства одной операцией.
   * `_` и `%` в LIKE — шаблоны, а в ключах приложения их полно (`he_ath_...`):
   * без экранирования префикс мог бы зацепить соседние ключи.
   */
  async removePrefix(token: string, prefix: string): Promise<void> {
    const pattern = prefix.replace(/[\\%_]/g, (m) => '\\' + m) + '%';
    const qs = new URLSearchParams({ id: `eq.${token}`, key: `like.${pattern}` });
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/user_kv?${qs.toString()}`, {
      method: 'DELETE',
      headers: this.headers(token),
    });
    if (!resp.ok) throw new Error(`delete failed: HTTP ${resp.status}`);
    const store = readDeltaStore();
    const state = store[token];
    if (state) {
      for (const k of Object.keys(state.keys)) {
        if (k.startsWith(prefix)) delete state.keys[k];
      }
      if (state.stale) {
        for (const k of Object.keys(state.stale)) {
          if (k.startsWith(prefix)) delete state.stale[k];
        }
        if (!Object.keys(state.stale).length) delete state.stale;
      }
      writeDeltaStore(store);
    }
  }

  keepAlivePush(rows: KvRow[]): void {
    if (!SUPABASE_URL || !SUPABASE_ANON || !rows.length) return;
    void fetch(`${SUPABASE_URL}/rest/v1/user_kv?on_conflict=id,key,chunk_index`, {
      method: 'POST',
      keepalive: true,
      headers: this.headers(rows[0].id, {
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      }),
      body: JSON.stringify(rows),
    }).catch(() => {
      /* best-effort */
    });
  }
}
