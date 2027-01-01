/**
 * ai-coach-providers.ts — D-31: провайдеры AI-коуча (BYOK / Ollama / OpenAI-совместимый).
 *
 * Принципы:
 *  - off by default: провайдер по умолчанию — офлайн-эвристика, сеть не используется;
 *  - сеть — только по явному вызову пользователя (`probeOllama`, «Проверить соединение»,
 *    «Спросить AI-коуча»); при монтировании/фокусе запросов нет;
 *  - ключ хранится только локально (`he_ai_coach_byok_v1`), обрезается, маскируется в UI
 *    через `maskApiKey` и никогда не попадает в сообщения об ошибках/логи;
 *  - невалидный базовый URL не подменяется на OpenAI (ключ не утекает на чужой хост);
 *  - ошибки/таймауты не бросают наружу: `askAiCoach` возвращает `{ ok: false, fallback: true }`,
 *    и UI честно откатывается на детерминированный офлайн-ответ `ai-coach.engine`.
 *
 * Часть логики (системный промпт, сборка сообщений, валидатор http(s)-адресов,
 * дефолтная модель и таймаут) переиспользуется из `ai-coach.engine.ts`.
 */
import {
  AI_COACH_DEFAULT_MODEL,
  AI_COACH_TIMEOUT_MS,
  isValidAiCoachEndpoint,
  type AiCoachMessage,
} from './ai-coach.engine';

export { AI_COACH_SYSTEM_PROMPT, buildAiCoachMessages } from './ai-coach.engine';
export type { AiCoachMessage };

export const AI_COACH_BYOK_KEY = 'he_ai_coach_byok_v1';
export const AI_COACH_OLLAMA_DEFAULT_BASE_URL = 'http://localhost:11434';
export const AI_COACH_OPENAI_DEFAULT_BASE_URL = 'https://api.openai.com/v1';
export const AI_COACH_OLLAMA_PROBE_TIMEOUT_MS = 1500;
export const AI_COACH_OPENAI_PROBE_TIMEOUT_MS = 5000;
export const AI_COACH_PROVIDER_TIMEOUT_MS = AI_COACH_TIMEOUT_MS;
export const AI_COACH_OLLAMA_MAX_MODELS = 50;
export const AI_COACH_BASE_URL_MAX_CHARS = 500;
export const AI_COACH_MODEL_MAX_CHARS = 200;
export const AI_COACH_API_KEY_MAX_CHARS = 1000;

export type AiCoachProviderKind = 'heuristic' | 'ollama' | 'openai';

export interface AiCoachProviderConfig {
  kind: AiCoachProviderKind;
  baseUrl: string;
  model: string;
  apiKey?: string;
}

export interface AiCoachRequestOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export type AiCoachProbeResult = { ok: true; models: string[] } | { ok: false; error: string };
export type AiCoachTextResult = { ok: true; text: string } | { ok: false; error: string };
export type AiCoachProviderResult = { ok: true; text: string } | { ok: false; fallback: true; error: string };

export type AiCoachProviderValidation = { ok: true; config: AiCoachProviderConfig } | { ok: false; error: string };

const INVALID_BASE_URL_ERROR =
  'Некорректный базовый URL: нужен https:// (или http:// только для localhost и локальной сети).';

/** Дефолтная конфигурация провайдера: офлайн-эвристика, без сети и ключа. */
export function defaultAiCoachProviderConfig(kind: AiCoachProviderKind = 'heuristic'): AiCoachProviderConfig {
  if (kind === 'ollama') {
    return { kind: 'ollama', baseUrl: AI_COACH_OLLAMA_DEFAULT_BASE_URL, model: '', apiKey: '' };
  }
  if (kind === 'openai') {
    return { kind: 'openai', baseUrl: AI_COACH_OPENAI_DEFAULT_BASE_URL, model: AI_COACH_DEFAULT_MODEL, apiKey: '' };
  }
  return { kind: 'heuristic', baseUrl: '', model: '', apiKey: '' };
}

function validateBaseUrl(raw: unknown): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return { ok: false, error: `Укажите базовый URL. ${INVALID_BASE_URL_ERROR}` };
  if (trimmed.length > AI_COACH_BASE_URL_MAX_CHARS) {
    return { ok: false, error: `Слишком длинный базовый URL (максимум ${AI_COACH_BASE_URL_MAX_CHARS} символов)` };
  }
  if (!isValidAiCoachEndpoint(trimmed)) return { ok: false, error: INVALID_BASE_URL_ERROR };
  const normalized = trimmed.replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return { ok: false, error: INVALID_BASE_URL_ERROR };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Базовый URL не должен содержать логин или пароль' };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, error: 'Базовый URL не должен содержать параметры запроса или якорь' };
  }
  return { ok: true, url: normalized };
}

/** Валидация и нормализация конфигурации провайдера (тримминг, лимиты длин, http(s)-URL). */
export function validateAiCoachProviderConfig(input: unknown): AiCoachProviderValidation {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Некорректные настройки AI-модели' };
  }
  const r = input as Record<string, unknown>;
  if (r.kind !== 'heuristic' && r.kind !== 'ollama' && r.kind !== 'openai') {
    return { ok: false, error: 'Неизвестный провайдер AI-модели' };
  }
  if (r.kind === 'heuristic') {
    // Офлайн-эвристика не хранит ни URL, ни модель, ни ключ.
    return { ok: true, config: defaultAiCoachProviderConfig('heuristic') };
  }
  const baseCheck = validateBaseUrl(r.baseUrl);
  if (!baseCheck.ok) return baseCheck;
  const model = typeof r.model === 'string' ? r.model.trim() : '';
  if (!model) return { ok: false, error: 'Укажите модель' };
  if (model.length > AI_COACH_MODEL_MAX_CHARS) {
    return { ok: false, error: `Слишком длинное название модели (максимум ${AI_COACH_MODEL_MAX_CHARS} символов)` };
  }
  let apiKey = '';
  if (r.kind === 'openai') {
    apiKey = typeof r.apiKey === 'string' ? r.apiKey.trim() : '';
    if (apiKey.length > AI_COACH_API_KEY_MAX_CHARS) {
      return { ok: false, error: `Слишком длинный API-ключ (максимум ${AI_COACH_API_KEY_MAX_CHARS} символов)` };
    }
    let host = '';
    try {
      host = new URL(baseCheck.url).hostname.toLowerCase();
    } catch {
      host = '';
    }
    if (host === 'api.openai.com' && !apiKey) {
      return { ok: false, error: 'Для api.openai.com укажите API-ключ' };
    }
  }
  return { ok: true, config: { kind: r.kind, baseUrl: baseCheck.url, model, apiKey } };
}

function sanitizeStoredProvider(raw: unknown): AiCoachProviderConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultAiCoachProviderConfig();
  const r = raw as Record<string, unknown>;
  const kind: AiCoachProviderKind =
    r.kind === 'ollama' || r.kind === 'openai' || r.kind === 'heuristic' ? r.kind : 'heuristic';
  if (kind === 'heuristic') return defaultAiCoachProviderConfig('heuristic');
  // Невалидный сохранённый URL → '' (не подменяется на OpenAI: ключ не уйдёт чужому хосту).
  const baseRaw = typeof r.baseUrl === 'string' ? r.baseUrl.trim() : '';
  const baseCheck = baseRaw.length <= AI_COACH_BASE_URL_MAX_CHARS ? validateBaseUrl(baseRaw) : { ok: false as const };
  const baseUrl = baseCheck.ok ? baseCheck.url : '';
  const modelRaw = typeof r.model === 'string' ? r.model.trim() : '';
  const model = modelRaw.slice(0, AI_COACH_MODEL_MAX_CHARS);
  const keyRaw = kind === 'openai' && typeof r.apiKey === 'string' ? r.apiKey.trim() : '';
  const apiKey = keyRaw.slice(0, AI_COACH_API_KEY_MAX_CHARS);
  return { kind, baseUrl, model, apiKey };
}

/** Чтение настроек провайдера из guarded localStorage. Никогда не бросает; мусор → дефолт. */
export function loadAiCoachProviderConfig(): AiCoachProviderConfig {
  try {
    if (typeof localStorage === 'undefined') return defaultAiCoachProviderConfig();
    const raw = localStorage.getItem(AI_COACH_BYOK_KEY);
    if (!raw) return defaultAiCoachProviderConfig();
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return defaultAiCoachProviderConfig();
    }
    return sanitizeStoredProvider(parsed);
  } catch {
    return defaultAiCoachProviderConfig();
  }
}

/** Есть ли сохранённая (валидная по форме) запись провайдера в localStorage. */
export function hasSavedAiCoachProviderConfig(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(AI_COACH_BYOK_KEY);
    if (!raw) return false;
    const parsed: unknown = JSON.parse(raw);
    return Boolean(parsed && typeof parsed === 'object' && !Array.isArray(parsed));
  } catch {
    return false;
  }
}

/** Валидация + запись настроек провайдера. При ошибке ничего не пишет и возвращает `{ ok: false, error }`. */
export function saveAiCoachProviderConfig(input: unknown): AiCoachProviderValidation {
  const checked = validateAiCoachProviderConfig(input);
  if (!checked.ok) return checked;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AI_COACH_BYOK_KEY, JSON.stringify(checked.config));
    }
  } catch {
    /* приватный режим/квота — настройки остаются в памяти вызывающего */
  }
  return checked;
}

/** Очистка настроек провайдера (удаляет ключ из localStorage) и возврат дефолта. */
export function clearAiCoachProviderConfig(): AiCoachProviderConfig {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(AI_COACH_BYOK_KEY);
  } catch {
    /* noop */
  }
  return defaultAiCoachProviderConfig();
}

/** Маска ключа для UI: `sk-…abcd` / `…abcd`; короткие и пустые ключи не раскрываются. */
export function maskApiKey(key: string): string {
  const k = typeof key === 'string' ? key.trim() : '';
  if (!k) return '';
  if (k.length <= 4) return '…';
  const tail = k.slice(-4);
  return /^sk-/i.test(k) ? `sk-…${tail}` : `…${tail}`;
}

/** Готов ли провайдер к реальному запросу (LLM выбран, URL/модель валидны, ключ для api.openai.com). */
export function isAiCoachProviderReady(config: AiCoachProviderConfig | null | undefined): boolean {
  if (!config || typeof config !== 'object') return false;
  if (config.kind !== 'ollama' && config.kind !== 'openai') return false;
  const check = validateAiCoachProviderConfig(config);
  return check.ok && check.config.kind !== 'heuristic';
}

function resolveTimeoutMs(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return 'сетевая ошибка';
}

type FetchOutcome = { ok: true; response: Response } | { ok: false; error: string };

async function fetchWithTimeout(
  doFetch: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal: AbortSignal | undefined,
  service: string,
): Promise<FetchOutcome> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let onExternalAbort: (() => void) | null = null;
  if (controller) {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        onExternalAbort = () => controller.abort();
        externalSignal.addEventListener('abort', onExternalAbort);
      }
    }
  }
  try {
    const response = await doFetch(url, { ...init, signal: controller ? controller.signal : undefined });
    if (!response || typeof response.ok !== 'boolean') {
      return { ok: false, error: `${service}: некорректный ответ сервера` };
    }
    return { ok: true, response };
  } catch (err) {
    const aborted = Boolean(controller && controller.signal.aborted);
    if (timedOut) {
      return { ok: false, error: `${service} не отвечает: таймаут ${timeoutMs} мс` };
    }
    if (aborted || externalSignal?.aborted) {
      return { ok: false, error: `Запрос к ${service} отменён` };
    }
    return { ok: false, error: `${service} недоступен: ${errorMessage(err)}` };
  } finally {
    if (timer !== null) clearTimeout(timer);
    if (externalSignal && onExternalAbort) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

async function readJson(response: Response): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  try {
    return { ok: true, data: await response.json() };
  } catch {
    return { ok: false, error: 'сервер вернул некорректный JSON' };
  }
}

function openAiHttpError(status: number): string {
  if (status === 401 || status === 403) return `Ошибка авторизации: HTTP ${status} — проверьте API-ключ`;
  if (status === 404) return 'Endpoint или модель не найдены (HTTP 404)';
  if (status === 429) return 'Слишком много запросов (HTTP 429): повторите позже';
  if (status >= 500) return `AI-сервер временно недоступен (HTTP ${status})`;
  return `HTTP ${status}`;
}

function resolveFetch(opts?: AiCoachRequestOptions): typeof fetch | null {
  return opts?.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
}

/**
 * Поиск локального Ollama: GET `<baseUrl>/api/tags` с таймаутом (деф. 1500 мс).
 * Никогда не бросает; ошибки сети/HTTP/таймаут → `{ ok: false, error }` (RU).
 */
export async function probeOllama(baseUrl?: string, opts?: AiCoachRequestOptions): Promise<AiCoachProbeResult> {
  const rawBase = typeof baseUrl === 'string' && baseUrl.trim() ? baseUrl : AI_COACH_OLLAMA_DEFAULT_BASE_URL;
  const baseCheck = validateBaseUrl(rawBase);
  if (!baseCheck.ok) return { ok: false, error: baseCheck.error };
  const doFetch = resolveFetch(opts);
  if (!doFetch) return { ok: false, error: 'Сеть недоступна (fetch не найден)' };
  const timeoutMs = resolveTimeoutMs(opts?.timeoutMs, AI_COACH_OLLAMA_PROBE_TIMEOUT_MS);
  const outcome = await fetchWithTimeout(
    doFetch,
    `${baseCheck.url}/api/tags`,
    { method: 'GET', headers: { Accept: 'application/json' } },
    timeoutMs,
    opts?.signal,
    'Ollama',
  );
  if (!outcome.ok) return { ok: false, error: outcome.error };
  if (!outcome.response.ok) return { ok: false, error: `Ollama вернул ошибку: HTTP ${outcome.response.status}` };
  const json = await readJson(outcome.response);
  if (!json.ok) return { ok: false, error: `Ollama: ${json.error}` };
  const data = json.data;
  const modelsRaw =
    data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>).models : undefined;
  if (!Array.isArray(modelsRaw)) {
    return { ok: false, error: 'Ollama вернул неожиданный ответ (нет списка models)' };
  }
  const names = new Set<string>();
  for (const item of modelsRaw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const name = (item as Record<string, unknown>).name;
    if (typeof name === 'string' && name.trim()) names.add(name.trim());
  }
  return { ok: true, models: Array.from(names).sort().slice(0, AI_COACH_OLLAMA_MAX_MODELS) };
}

/**
 * Запрос к Ollama: POST `<baseUrl>/api/chat` `{ model, messages, stream: false }`.
 * Таймаут по умолчанию 30 000 мс; пустой/битый ответ → `{ ok: false }`.
 */
export async function askOllama(
  config: AiCoachProviderConfig,
  messages: AiCoachMessage[],
  opts?: AiCoachRequestOptions,
): Promise<AiCoachTextResult> {
  const baseCheck = validateBaseUrl(config?.baseUrl);
  if (!baseCheck.ok) return { ok: false, error: baseCheck.error };
  const model = typeof config?.model === 'string' ? config.model.trim() : '';
  if (!model) return { ok: false, error: 'Укажите модель Ollama' };
  if (!Array.isArray(messages) || messages.length === 0) return { ok: false, error: 'Нет сообщений для запроса' };
  const doFetch = resolveFetch(opts);
  if (!doFetch) return { ok: false, error: 'Сеть недоступна (fetch не найден)' };
  const timeoutMs = resolveTimeoutMs(opts?.timeoutMs, AI_COACH_PROVIDER_TIMEOUT_MS);
  const outcome = await fetchWithTimeout(
    doFetch,
    `${baseCheck.url}/api/chat`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: false }),
    },
    timeoutMs,
    opts?.signal,
    'Ollama',
  );
  if (!outcome.ok) return { ok: false, error: outcome.error };
  if (!outcome.response.ok) return { ok: false, error: `Ollama вернул ошибку: HTTP ${outcome.response.status}` };
  const json = await readJson(outcome.response);
  if (!json.ok) return { ok: false, error: `Ollama: ${json.error}` };
  const data = json.data;
  const message =
    data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>).message : undefined;
  const content =
    message && typeof message === 'object' && !Array.isArray(message)
      ? (message as Record<string, unknown>).content
      : undefined;
  if (typeof content !== 'string' || !content.trim()) return { ok: false, error: 'Пустой ответ Ollama' };
  return { ok: true, text: content.trim() };
}

/**
 * Запрос к OpenAI-совместимому API: POST `<baseUrl>/chat/completions` `{ model, messages }`
 * + `Authorization: Bearer <apiKey>` (если ключ задан). Ошибки HTTP/сети → `{ ok: false }`.
 */
export async function askOpenAiCompatible(
  config: AiCoachProviderConfig,
  messages: AiCoachMessage[],
  opts?: AiCoachRequestOptions,
): Promise<AiCoachTextResult> {
  const baseCheck = validateBaseUrl(config?.baseUrl);
  if (!baseCheck.ok) return { ok: false, error: baseCheck.error };
  const model = typeof config?.model === 'string' ? config.model.trim() : '';
  if (!model) return { ok: false, error: 'Укажите модель' };
  if (!Array.isArray(messages) || messages.length === 0) return { ok: false, error: 'Нет сообщений для запроса' };
  const doFetch = resolveFetch(opts);
  if (!doFetch) return { ok: false, error: 'Сеть недоступна (fetch не найден)' };
  const apiKey = typeof config?.apiKey === 'string' ? config.apiKey.trim() : '';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const timeoutMs = resolveTimeoutMs(opts?.timeoutMs, AI_COACH_PROVIDER_TIMEOUT_MS);
  const outcome = await fetchWithTimeout(
    doFetch,
    `${baseCheck.url}/chat/completions`,
    { method: 'POST', headers, body: JSON.stringify({ model, messages }) },
    timeoutMs,
    opts?.signal,
    'AI-сервер',
  );
  if (!outcome.ok) return { ok: false, error: outcome.error };
  if (!outcome.response.ok) return { ok: false, error: openAiHttpError(outcome.response.status) };
  const json = await readJson(outcome.response);
  if (!json.ok) return { ok: false, error: `AI-сервер: ${json.error}` };
  const data = json.data;
  const choices =
    data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>).choices : undefined;
  const first = Array.isArray(choices) && choices.length > 0 ? choices[0] : undefined;
  const message =
    first && typeof first === 'object' && !Array.isArray(first)
      ? (first as Record<string, unknown>).message
      : undefined;
  const content =
    message && typeof message === 'object' && !Array.isArray(message)
      ? (message as Record<string, unknown>).content
      : undefined;
  if (typeof content !== 'string' || !content.trim()) return { ok: false, error: 'Пустой ответ AI-коуча' };
  return { ok: true, text: content.trim() };
}

/** Проверка соединения с OpenAI-совместимым API: GET `<baseUrl>/models` (по кнопке). */
export async function probeOpenAiCompatible(
  config: AiCoachProviderConfig,
  opts?: AiCoachRequestOptions,
): Promise<AiCoachProbeResult> {
  const baseCheck = validateBaseUrl(config?.baseUrl);
  if (!baseCheck.ok) return { ok: false, error: baseCheck.error };
  const doFetch = resolveFetch(opts);
  if (!doFetch) return { ok: false, error: 'Сеть недоступна (fetch не найден)' };
  const apiKey = typeof config?.apiKey === 'string' ? config.apiKey.trim() : '';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const timeoutMs = resolveTimeoutMs(opts?.timeoutMs, AI_COACH_OPENAI_PROBE_TIMEOUT_MS);
  const outcome = await fetchWithTimeout(
    doFetch,
    `${baseCheck.url}/models`,
    { method: 'GET', headers },
    timeoutMs,
    opts?.signal,
    'AI-сервер',
  );
  if (!outcome.ok) return { ok: false, error: outcome.error };
  if (!outcome.response.ok) return { ok: false, error: openAiHttpError(outcome.response.status) };
  const json = await readJson(outcome.response);
  if (!json.ok) return { ok: false, error: `AI-сервер: ${json.error}` };
  const data = json.data;
  const list =
    data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>).data : undefined;
  const names = new Set<string>();
  if (Array.isArray(list)) {
    for (const item of list) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const id = (item as Record<string, unknown>).id;
      if (typeof id === 'string' && id.trim()) names.add(id.trim());
    }
  }
  return { ok: true, models: Array.from(names).sort().slice(0, AI_COACH_OLLAMA_MAX_MODELS) };
}

/**
 * Единая точка запроса к выбранному провайдеру.
 * `heuristic` или любая ошибка/таймаут → `{ ok: false, fallback: true, error }`,
 * чтобы UI честно показал детерминированный офлайн-ответ.
 */
export async function askAiCoach(
  config: AiCoachProviderConfig,
  messages: AiCoachMessage[],
  opts?: AiCoachRequestOptions,
): Promise<AiCoachProviderResult> {
  const kind = config && typeof config === 'object' ? config.kind : 'heuristic';
  if (kind === 'heuristic') {
    return { ok: false, fallback: true, error: 'провайдер «Офлайн-эвристика»: внешняя модель не используется' };
  }
  if (kind === 'ollama') {
    const res = await askOllama(config, messages, opts);
    return res.ok ? res : { ok: false, fallback: true, error: res.error };
  }
  if (kind === 'openai') {
    const res = await askOpenAiCompatible(config, messages, opts);
    return res.ok ? res : { ok: false, fallback: true, error: res.error };
  }
  return { ok: false, fallback: true, error: 'неизвестный провайдер AI-модели' };
}
