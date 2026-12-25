/**
 * sync.ts — BiomechanicsSyncManager (ТЗ 8.2): строго опциональный онлайн-слой.
 * Offline-First: при отсутствии сети или выключенном тумблере сетевой клиент не
 * инициализируется; все методы возвращают graceful результат, не бросая исключений.
 * OTA-манифест контента проверяется по SHA-256 (чистая реализация, без зависимостей).
 */
import { validateExerciseConfig } from './exercises';
import {
  STORE_KEYS,
  loadExerciseConfigRecords,
  loadSessions,
  loadRepMetrics,
  saveExerciseConfigRecord,
  updateSessionSyncStatus,
} from './store';
import type { ExerciseBiomechanicsConfig } from './types';

const SETTINGS_KEY = 'he_biomech_sync_settings_v1';

export interface BiomechanicsSyncSettings {
  enabled: boolean;
  /** Явное согласие на резервное копирование видеоархива (по умолчанию ВЫКЛ). */
  videoBackupEnabled: boolean;
  wifiOnlyVideo: boolean;
  manifestUrl: string;
  apiBaseUrl: string;
}

export const DEFAULT_SYNC_SETTINGS: BiomechanicsSyncSettings = {
  enabled: false,
  videoBackupEnabled: false,
  wifiOnlyVideo: true,
  manifestUrl: '/api/v1/biomechanics/manifest.json',
  apiBaseUrl: '/api/v1/biomechanics',
};

export interface SyncTransport {
  isOnline: () => boolean;
  fetchText: (
    url: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ) => Promise<{ ok: boolean; status: number; text: string }>;
}

export interface OtaManifest {
  version: number;
  generatedAt?: string;
  exercises?: Array<{ slug: string; url: string; sha256: string; version?: number }>;
  models?: Array<{ name: string; hash?: string; url?: string; optional?: boolean }>;
}

export interface SyncState {
  online: boolean;
  enabled: boolean;
  active: boolean;
  pendingSessions: number;
  lastSyncAt: number | null;
  lastError: string | null;
}

const LAST_SYNC_KEY = 'he_biomech_sync_last_v1';

function defaultSettings(): BiomechanicsSyncSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_SYNC_SETTINGS };
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SYNC_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SYNC_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SYNC_SETTINGS };
  }
}

function saveSettings(s: BiomechanicsSyncSettings): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

function readLastSync(): { at: number | null; error: string | null } {
  try {
    if (typeof localStorage === 'undefined') return { at: null, error: null };
    const raw = localStorage.getItem(LAST_SYNC_KEY);
    if (!raw) return { at: null, error: null };
    const v = JSON.parse(raw);
    return { at: typeof v.at === 'number' ? v.at : null, error: typeof v.error === 'string' ? v.error : null };
  } catch {
    return { at: null, error: null };
  }
}

function writeLastSync(at: number | null, error: string | null): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LAST_SYNC_KEY, JSON.stringify({ at, error }));
  } catch {
    /* ignore */
  }
}

// ── SHA-256 (чистая реализация, синхронно) ──────────────────────────────

const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98,
  0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8,
  0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
  0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
  0xc67178f2,
]);

export function sha256Hex(input: string | Uint8Array): string {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(data);
  buf[data.length] = 0x80;
  // Длина в битах (64-bit big-endian) в последних 8 байтах.
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  buf[paddedLen - 8] = (hi >>> 24) & 0xff;
  buf[paddedLen - 7] = (hi >>> 16) & 0xff;
  buf[paddedLen - 6] = (hi >>> 8) & 0xff;
  buf[paddedLen - 5] = hi & 0xff;
  buf[paddedLen - 4] = (lo >>> 24) & 0xff;
  buf[paddedLen - 3] = (lo >>> 16) & 0xff;
  buf[paddedLen - 2] = (lo >>> 8) & 0xff;
  buf[paddedLen - 1] = lo & 0xff;

  let h0 = 0x6a09e667,
    h1 = 0xbb67ae85,
    h2 = 0x3c6ef372,
    h3 = 0xa54ff53a,
    h4 = 0x510e527f,
    h5 = 0x9b05688c,
    h6 = 0x1f83d9ab,
    h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4;
      w[i] = ((buf[j] << 24) | (buf[j + 1] << 16) | (buf[j + 2] << 8) | buf[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0,
      b = h1,
      c = h2,
      d = h3,
      e = h4,
      f = h5,
      g = h6,
      h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, '0')).join('');
}

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function verifySha256(content: string | Uint8Array, expectedHex: string): boolean {
  const actual = sha256Hex(content).toLowerCase();
  return (
    actual ===
    String(expectedHex || '')
      .trim()
      .toLowerCase()
  );
}

/** Проверка формы OTA-манифеста. */
export function validateOtaManifest(raw: unknown): { valid: boolean; issues: string[]; manifest?: OtaManifest } {
  const issues: string[] = [];
  if (!raw || typeof raw !== 'object') return { valid: false, issues: ['манифест не объект'] };
  const m = raw as Partial<OtaManifest>;
  if (!(typeof m.version === 'number' && m.version >= 1)) issues.push('version >= 1 обязателен');
  if (m.exercises != null) {
    if (!Array.isArray(m.exercises)) issues.push('exercises должен быть массивом');
    else {
      for (const [i, e] of m.exercises.entries()) {
        if (
          !e ||
          typeof e.slug !== 'string' ||
          typeof e.url !== 'string' ||
          typeof e.sha256 !== 'string' ||
          !/^[0-9a-f]{64}$/i.test(e.sha256)
        ) {
          issues.push(`exercises[${i}]: нужны slug, url и sha256 (64 hex)`);
        }
      }
    }
  }
  return { valid: issues.length === 0, issues, manifest: issues.length ? undefined : (m as OtaManifest) };
}

export class BiomechanicsSyncManager {
  private settings: BiomechanicsSyncSettings;
  private transport: SyncTransport | null = null;
  private readonly transportFactory?: () => SyncTransport;

  constructor(opts?: {
    transport?: SyncTransport;
    transportFactory?: () => SyncTransport;
    settings?: Partial<BiomechanicsSyncSettings>;
  }) {
    this.settings = { ...defaultSettings(), ...(opts?.settings ?? {}) };
    this.transportFactory = opts?.transportFactory;
    // Транспорт создаётся ЛЕНИВО и только если синхронизация включена и есть сеть.
    if (opts?.transport) this.transport = opts.transport;
    saveSettings(this.settings);
  }

  /** Не инициализирует сетевой клиент, если сеть недоступна или синхронизация выключена. */
  private getTransport(): SyncTransport | null {
    if (!this.settings.enabled) return null;
    if (this.transport) return this.transport;
    if (this.transportFactory) {
      try {
        this.transport = this.transportFactory();
        return this.transport;
      } catch {
        return null;
      }
    }
    if (typeof fetch !== 'function' || typeof navigator === 'undefined' || navigator.onLine === false) return null;
    this.transport = {
      isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
      fetchText: async (url, init) => {
        const res = await fetch(url, init);
        return { ok: res.ok, status: res.status, text: await res.text() };
      },
    };
    return this.transport;
  }

  getSettings(): BiomechanicsSyncSettings {
    return { ...this.settings };
  }

  setSettings(patch: Partial<BiomechanicsSyncSettings>): BiomechanicsSyncSettings {
    this.settings = { ...this.settings, ...patch };
    if (patch.enabled === false) this.transport = null;
    saveSettings(this.settings);
    return this.getSettings();
  }

  isOnline(): boolean {
    try {
      const t = this.settings.enabled ? this.getTransport() : null;
      return !!t && t.isOnline();
    } catch {
      return false;
    }
  }

  status(): SyncState {
    const last = readLastSync();
    const pending = loadSessions().filter((s) => s.sync_status !== 'SYNCED').length;
    const online = this.isOnline();
    return {
      online,
      enabled: this.settings.enabled,
      active: online && this.settings.enabled,
      pendingSessions: pending,
      lastSyncAt: last.at,
      lastError: last.error,
    };
  }

  /** Запрос манифеста OTA. При оффлайне/выключенной синхронизации — graceful skip. */
  async fetchManifest(
    urlOverride?: string,
  ): Promise<{ ok: boolean; skipped?: 'offline' | 'disabled'; manifest?: OtaManifest; error?: string }> {
    if (!this.settings.enabled) return { ok: false, skipped: 'disabled' };
    const t = this.getTransport();
    if (!t || !t.isOnline()) return { ok: false, skipped: 'offline' };
    try {
      const res = await t.fetchText(urlOverride ?? this.settings.manifestUrl, { method: 'GET' });
      if (!res.ok) {
        writeLastSync(readLastSync().at, `manifest HTTP ${res.status}`);
        return { ok: false, error: `HTTP ${res.status}` };
      }
      const parsed = JSON.parse(res.text);
      const check = validateOtaManifest(parsed);
      if (!check.valid) {
        writeLastSync(readLastSync().at, `manifest invalid: ${check.issues.join('; ')}`);
        return { ok: false, error: check.issues.join('; ') };
      }
      return { ok: true, manifest: check.manifest };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      writeLastSync(readLastSync().at, `manifest fetch failed: ${msg}`);
      return { ok: false, error: msg };
    }
  }

  /**
   * OTA-обновление JSON-конфигураций упражнений: скачивание, проверка SHA-256 и
   * валидация, затем атомарная запись валидных записей в локальную таблицу.
   */
  async applyOtaExercises(
    manifest: OtaManifest,
  ): Promise<{ applied: string[]; skipped: string[]; failed: Array<{ slug: string; error: string }> }> {
    const out = {
      applied: [] as string[],
      skipped: [] as string[],
      failed: [] as Array<{ slug: string; error: string }>,
    };
    const t = this.getTransport();
    if (!t || !t.isOnline()) return out;
    const staged: ExerciseBiomechanicsConfig[] = [];
    for (const entry of manifest.exercises ?? []) {
      try {
        const res = await t.fetchText(entry.url, { method: 'GET' });
        if (!res.ok) {
          out.failed.push({ slug: entry.slug, error: `HTTP ${res.status}` });
          continue;
        }
        if (!verifySha256(res.text, entry.sha256)) {
          out.failed.push({ slug: entry.slug, error: 'SHA-256 mismatch' });
          continue;
        }
        const parsed = JSON.parse(res.text);
        const cfg = (parsed.exercise ?? parsed) as ExerciseBiomechanicsConfig;
        const v = validateExerciseConfig(cfg);
        if (!v.valid) {
          out.failed.push({ slug: entry.slug, error: v.issues.map((i) => i.message).join('; ') });
          continue;
        }
        const existing = loadExerciseConfigRecords().find((r) => r.slug === cfg.slug);
        if (existing && existing.version >= (entry.version ?? cfg.version)) {
          out.skipped.push(entry.slug);
          continue;
        }
        staged.push(cfg);
      } catch (e) {
        out.failed.push({ slug: entry.slug, error: e instanceof Error ? e.message : String(e) });
      }
    }
    // Атомарно применяем только полностью провалидированные записи; при ошибке записи
    // (квота/недоступное хранилище) откатываем таблицу к прежнему состоянию.
    let prevRaw: string | null = null;
    try {
      prevRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORE_KEYS.exerciseConfigs) : null;
    } catch {
      prevRaw = null;
    }
    try {
      for (const cfg of staged) {
        saveExerciseConfigRecord(cfg, false);
        const persisted = loadExerciseConfigRecords().find((r) => r.id === cfg.id);
        if (!persisted || persisted.version < cfg.version) throw new Error('persist failed');
        out.applied.push(cfg.slug);
      }
    } catch {
      try {
        if (typeof localStorage !== 'undefined') {
          if (prevRaw == null) localStorage.removeItem(STORE_KEYS.exerciseConfigs);
          else localStorage.setItem(STORE_KEYS.exerciseConfigs, prevRaw);
        }
      } catch {
        /* откат невозможен */
      }
      out.applied = [];
      for (const cfg of staged) {
        if (!out.failed.some((f) => f.slug === cfg.slug)) {
          out.failed.push({ slug: cfg.slug, error: 'запись OTA не удалась (квота/хранилище)' });
        }
      }
    }
    writeLastSync(Date.now(), out.failed.length ? `OTA: ${out.failed.length} failed` : null);
    return out;
  }

  /**
   * Синхронизация лёгких JSON-метаданных сессий (≤30 КБ на подход, без видео).
   * Возвращает счётчики; при оффлайне ничего не отправляет.
   */
  async pushPendingReports(): Promise<{
    synced: number;
    failed: number;
    skippedOffline: number;
    skippedTooLarge: number;
  }> {
    const result = { synced: 0, failed: 0, skippedOffline: 0, skippedTooLarge: 0 };
    const t = this.getTransport();
    if (!t || !t.isOnline()) {
      result.skippedOffline = loadSessions().filter((s) => s.sync_status !== 'SYNCED').length;
      return result;
    }
    const MAX_BYTES = 30 * 1024;
    const sessions = loadSessions().filter((s) => s.sync_status !== 'SYNCED');
    for (const s of sessions) {
      const reps = loadRepMetrics(s.id).map((r) => ({ ...r, id: undefined }));
      const payload = {
        id: s.id,
        exercise_id: s.exercise_id,
        created_at: s.created_at,
        discipline_profile: s.discipline_profile,
        load_weight_kg: s.load_weight_kg,
        total_score: s.total_score,
        sub_scores: safeParse(s.sub_scores_json),
        detected_errors: safeParse(s.detected_errors_json),
        vbt_summary: safeParse(s.vbt_summary_json),
        muscle_load_summary: safeParse(s.muscle_load_summary_json),
        coach_verdict: safeParse(s.coach_verdict_json),
        reps,
        // Исходное видео НЕ отправляется по умолчанию: только метаданные.
        video_uploaded: false,
      };
      if (this.settings.videoBackupEnabled && s.video_local_uri) {
        // Явно разрешённый бэкап видео помечается, но фактическая передача файла — отдельным
        // потоком (здесь только метаданные, чтобы не раздувать запрос).
        (payload as Record<string, unknown>).video_backup_requested = true;
      }
      const body = JSON.stringify(payload);
      // Лимит 30 КБ считается в байтах UTF-8 (кириллица в JSON занимает 2 байта, а не 1 символ).
      if (utf8ByteLength(body) > MAX_BYTES) {
        result.skippedTooLarge++;
        continue;
      }
      try {
        const res = await t.fetchText(`${this.settings.apiBaseUrl}/sessions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        });
        if (res.ok) {
          updateSessionSyncStatus(s.id, 'SYNCED');
          result.synced++;
        } else {
          updateSessionSyncStatus(s.id, 'PENDING_SYNC');
          result.failed++;
        }
      } catch {
        updateSessionSyncStatus(s.id, 'PENDING_SYNC');
        result.failed++;
      }
    }
    writeLastSync(Date.now(), result.failed ? `${result.failed} sessions failed` : null);
    return result;
  }

  /** Полный цикл синхронизации (манифест + OTA + отчёты) — безопасен офлайн. */
  async syncAll(): Promise<{
    status: SyncState;
    ota?: { applied: string[]; skipped: string[]; failed: unknown[] };
    reports?: { synced: number; failed: number };
  }> {
    const st = this.status();
    if (!st.active) return { status: st };
    const manifestRes = await this.fetchManifest();
    let ota;
    if (manifestRes.ok && manifestRes.manifest) {
      ota = await this.applyOtaExercises(manifestRes.manifest);
    }
    const reports = await this.pushPendingReports();
    return { status: this.status(), ota, reports };
  }
}

function utf8ByteLength(s: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
  // Fallback для экзотических окружений без TextEncoder.
  let bytes = 0;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

function safeParse(s: string | null): unknown {
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/** Фабрика менеджера синхронизации (в UI/тестах). */
export function createBiomechanicsSyncManager(opts?: {
  transport?: SyncTransport;
  transportFactory?: () => SyncTransport;
  settings?: Partial<BiomechanicsSyncSettings>;
}): BiomechanicsSyncManager {
  return new BiomechanicsSyncManager(opts);
}
