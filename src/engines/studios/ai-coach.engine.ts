/**
 * ai-coach.engine.ts — X-03 «AI-коуч (опционально, BYOK)».
 *
 * Принципы:
 *  - off by default: включение и ключ задаёт только пользователь;
 *  - BYOK: ключ хранится только в локальном `he_ai_coach_v1` и не логируется;
 *  - без явного вызова `askAiCoach` сеть не используется, без ключа — ошибка без fetch;
 *  - AI ничего не меняет в плане/данных: ответ — только текст для пользователя;
 *  - ключ уходит только на указанный пользователем endpoint (OpenAI, OpenRouter,
 *    локальные LM Studio/Ollama по http://localhost:… / локальной сети);
 *  - невалидный endpoint никогда не подменяется на OpenAI (иначе ключ утёк бы
 *    на api.openai.com): при чтении он становится '', при записи остаётся прежний;
 *  - `buildOfflineAiCoachAnswer` — детерминированный ответ без сети (откат при
 *    недоступной модели; UI помечает его «Офлайн-ответ»).
 *
 * Чистый слой: guarded localStorage + запрос к выбранному endpoint с таймаутом 30 с.
 */

export const AI_COACH_KEY = 'he_ai_coach_v1';
export const AI_COACH_DEFAULT_ENDPOINT = 'https://api.openai.com/v1/chat/completions';
export const AI_COACH_DEFAULT_MODEL = 'gpt-4o-mini';
export const AI_COACH_TIMEOUT_MS = 30_000;
export const AI_COACH_MAX_INPUT_CHARS = 6000;

export interface AiCoachConfig {
  enabled: boolean;
  endpoint: string;
  model: string;
  apiKey: string;
}

export interface AiCoachContext {
  reportText?: string;
  summary?: string;
  question?: string;
  /** Готовый офлайн-контекст локального RAG (`buildRagContext`): добавляется блоком в user-промпт. */
  localRag?: string;
}

export interface AiCoachMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type AiCoachResult = { ok: true; text: string } | { ok: false; error: string };

export const AI_COACH_SYSTEM_PROMPT = [
  'Ты помощник по силовым тренировкам (бодибилдинг, пауэрлифтинг, силовые виды спорта).',
  'НЕ назначай лекарства, дозировки и курсы препаратов — при вопросах здоровья и травм направляй к врачу.',
  'Не меняй план самостоятельно: любые предложения изменений (объём, RIR, deload) описывай словами, применять их вручную решает пользователь.',
  'Указывай, что это не медицинская рекомендация.',
  'Опирайся только на переданные данные: если данных нет или их недостаточно — так и скажи, не выдумывай цифры.',
].join(' ');

/** Дефолтная конфигурация: AI-коуч выключен, ключа нет. */
export function defaultAiCoachConfig(): AiCoachConfig {
  return {
    enabled: false,
    endpoint: AI_COACH_DEFAULT_ENDPOINT,
    model: AI_COACH_DEFAULT_MODEL,
    apiKey: '',
  };
}

function isLocalOrPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  if (host === 'host.docker.internal') return true;
  if (host.endsWith('.local') && host.length > '.local'.length) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const parts = host.split('.').map(Number);
    if (parts.some((n) => n < 0 || n > 255)) return false;
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    return false;
  }
  return false;
}

/**
 * Допустимый endpoint AI-коуча: https:// — любой хост; http:// — только
 * loopback/локальная сеть (localhost, 127.0.0.1, [::1], 192.168.*, 10.*,
 * 172.16–172.31.*, *.local, host.docker.internal). Остальное — false.
 */
export function isValidAiCoachEndpoint(endpoint: string): boolean {
  if (typeof endpoint !== 'string') return false;
  const raw = endpoint.trim();
  if (!raw) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol === 'https:') return Boolean(u.hostname);
  if (u.protocol === 'http:') return Boolean(u.hostname) && isLocalOrPrivateHost(u.hostname);
  return false;
}

function sanitizeConfig(raw: unknown): AiCoachConfig {
  const base = defaultAiCoachConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r = raw as Record<string, unknown>;
  const rawEndpoint = typeof r.endpoint === 'string' ? r.endpoint.trim() : '';
  // Невалидный/отсутствующий endpoint → '' (не готов), а не дефолт OpenAI.
  const endpoint = isValidAiCoachEndpoint(rawEndpoint) ? rawEndpoint : '';
  const model = typeof r.model === 'string' ? r.model.trim() : '';
  const apiKey = typeof r.apiKey === 'string' ? r.apiKey.trim() : '';
  return {
    enabled: r.enabled === true,
    endpoint,
    model: model || base.model,
    apiKey,
  };
}

/** Ранее сохранённый валидный endpoint ('' если в хранилище его нет/он битый). */
function readPersistedEndpoint(): string {
  try {
    if (typeof localStorage === 'undefined') return '';
    const raw = localStorage.getItem(AI_COACH_KEY);
    if (!raw) return '';
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return '';
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '';
    const ep = (parsed as Record<string, unknown>).endpoint;
    const trimmed = typeof ep === 'string' ? ep.trim() : '';
    return isValidAiCoachEndpoint(trimmed) ? trimmed : '';
  } catch {
    return '';
  }
}

/** Чтение настроек из guarded localStorage: битый JSON → дефолты, невалидный endpoint → ''. Никогда не бросает. */
export function readAiCoachConfig(): AiCoachConfig {
  try {
    if (typeof localStorage === 'undefined') return defaultAiCoachConfig();
    const raw = localStorage.getItem(AI_COACH_KEY);
    if (!raw) return defaultAiCoachConfig();
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return defaultAiCoachConfig();
    }
    return sanitizeConfig(parsed);
  } catch {
    return defaultAiCoachConfig();
  }
}

/** Слияние с текущими настройками + санитизация + guarded setItem. Ключ не логируется. */
export function writeAiCoachConfig(patch: Partial<AiCoachConfig>): AiCoachConfig {
  const prev = readAiCoachConfig();
  const merged: Record<string, unknown> = { ...prev };
  if (patch && typeof patch === 'object') {
    for (const key of ['enabled', 'model', 'apiKey'] as const) {
      if (patch[key] !== undefined) merged[key] = patch[key];
    }
    if (typeof patch.endpoint === 'string') {
      const candidate = patch.endpoint.trim();
      if (!candidate) {
        // Пустое поле — осознанное «endpoint не задан» (не дефолт OpenAI).
        merged.endpoint = '';
      } else if (isValidAiCoachEndpoint(candidate)) {
        merged.endpoint = candidate;
      } else {
        // Невалидный ввод не меняет endpoint и НЕ подменяется на OpenAI:
        // остаётся прежний сохранённый валидный адрес (или '' если его не было).
        merged.endpoint = readPersistedEndpoint();
      }
    }
  }
  const next = sanitizeConfig(merged);
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(AI_COACH_KEY, JSON.stringify(next));
  } catch {
    /* приватный режим/квота — настройки остаются в памяти вызывающего */
  }
  return next;
}

/** Готов ли AI-коуч к запросу: включён, есть ключ и валидный endpoint. */
export function isAiCoachConfigured(cfg: AiCoachConfig = readAiCoachConfig()): boolean {
  if (!cfg || typeof cfg !== 'object') return false;
  const apiKey = typeof cfg.apiKey === 'string' ? cfg.apiKey.trim() : '';
  const endpoint = typeof cfg.endpoint === 'string' ? cfg.endpoint.trim() : '';
  return cfg.enabled === true && apiKey.length > 0 && isValidAiCoachEndpoint(endpoint);
}

function truncateInput(text: string): string {
  return text.length > AI_COACH_MAX_INPUT_CHARS ? text.slice(0, AI_COACH_MAX_INPUT_CHARS) : text;
}

function buildUserContent(ctx: AiCoachContext): string {
  const c = ctx && typeof ctx === 'object' ? ctx : {};
  const question = typeof c.question === 'string' ? c.question.trim() : '';
  const summary = typeof c.summary === 'string' ? c.summary.trim() : '';
  const report = typeof c.reportText === 'string' ? c.reportText.trim() : '';
  const localRag = typeof c.localRag === 'string' ? c.localRag.trim() : '';
  const parts: string[] = [];
  if (question) parts.push(`Вопрос:\n${question}`);
  if (summary) parts.push(`Сводка:\n${summary}`);
  if (report) parts.push(`Данные отчёта:\n${report}`);
  if (localRag) parts.push(`Локальные данные пользователя (офлайн):\n${localRag}`);
  return truncateInput(parts.length ? parts.join('\n\n') : 'Данных для анализа нет.');
}

/** Пометка детерминированного ответа без сети (откат при недоступной модели). */
export const AI_COACH_OFFLINE_LABEL = 'Офлайн-ответ (детерминированный, без сети)';

export interface AiCoachOfflineOptions {
  reason?: string;
}

/**
 * Детерминированный офлайн-ответ по уже подготовленным данным (без сети и ключа):
 * тот же вход всегда даёт тот же текст. Используется при провайдере «Офлайн-эвристика»
 * и как честный откат, когда внешняя модель недоступна.
 */
export function buildOfflineAiCoachAnswer(ctx: AiCoachContext, opts?: AiCoachOfflineOptions): string {
  const c = ctx && typeof ctx === 'object' ? ctx : {};
  const question = typeof c.question === 'string' ? c.question.trim() : '';
  const summary = typeof c.summary === 'string' ? c.summary.trim() : '';
  const report = typeof c.reportText === 'string' ? c.reportText.trim() : '';
  const reason = opts && typeof opts.reason === 'string' ? opts.reason.trim() : '';
  const lines: string[] = [AI_COACH_OFFLINE_LABEL];
  if (reason) lines.push(`Причина: внешняя модель недоступна (${reason}).`);
  if (question) lines.push('', `Вопрос: ${truncateInput(question)}`);
  if (summary) lines.push('', `Сводка: ${summary}`);
  if (report) lines.push('', 'Данные отчёта:', truncateInput(report));
  if (!summary && !report) lines.push('', 'Данных для анализа нет.');
  lines.push('', 'Это не медицинская рекомендация. AI ничего не меняет в плане: решения принимаете вы.');
  return lines.join('\n');
}

/** Системный промпт с границами (не врач, не меняет план) + user-сообщение с данными (≤ 6000 символов). */
export function buildAiCoachMessages(ctx: AiCoachContext): AiCoachMessage[] {
  return [
    { role: 'system', content: AI_COACH_SYSTEM_PROMPT },
    { role: 'user', content: buildUserContent(ctx) },
  ];
}

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return 'Не удалось выполнить запрос к AI-коучу';
}

/**
 * Запрос к выбранному endpoint (OpenAI-совместимый chat/completions).
 * Без валидной конфигурации возвращает ошибку и НЕ вызывает fetch.
 * Никогда не бросает; ключ не логируется.
 */
export async function askAiCoach(
  cfg: AiCoachConfig,
  ctx: AiCoachContext,
  fetchImpl?: typeof fetch,
): Promise<AiCoachResult> {
  const endpoint = typeof cfg?.endpoint === 'string' ? cfg.endpoint : '';
  if (!isAiCoachConfigured(cfg) || !isValidAiCoachEndpoint(endpoint)) {
    return { ok: false, error: 'AI-коуч выключен или не указан ключ' };
  }
  const doFetch = fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!doFetch) {
    return { ok: false, error: 'Сеть недоступна (fetch не найден)' };
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  if (controller) {
    timer = setTimeout(() => controller.abort(), AI_COACH_TIMEOUT_MS);
  }
  try {
    const res = await doFetch(cfg.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.3,
        messages: buildAiCoachMessages(ctx),
      }),
      signal: controller ? controller.signal : undefined,
    });
    if (!res || typeof res.ok !== 'boolean') {
      return { ok: false, error: 'Некорректный ответ сервера' };
    }
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    let data: unknown;
    try {
      data = await res.json();
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
    const content = (data as { choices?: Array<{ message?: { content?: unknown } }> } | null)?.choices?.[0]?.message
      ?.content;
    if (typeof content !== 'string' || !content.trim()) {
      return { ok: false, error: 'Пустой ответ AI-коуча' };
    }
    return { ok: true, text: content };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/** Сброс: удаляет ключ/настройки из localStorage и возвращает выключенную конфигурацию. */
export function resetAiCoachConfig(): AiCoachConfig {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(AI_COACH_KEY);
  } catch {
    /* noop */
  }
  return defaultAiCoachConfig();
}
