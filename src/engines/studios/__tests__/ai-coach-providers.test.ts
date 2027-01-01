/**
 * ai-coach-providers.test.ts — D-31: провайдеры AI-коуча (BYOK / Ollama / OpenAI-совместимый).
 *
 * Замки: дефолт — офлайн-эвристика (без сети и ключа); `he_ai_coach_byok_v1`
 * санитизируется (мусор → дефолт, невалидный URL → '', ключ не подменяется на
 * OpenAI); ключ маскируется и не попадает в логи/ошибки; probeOllama/askOllama/
 * askOpenAiCompatible не бросают, соблюдают таймауты и формат запроса; ошибка
 * или heuristic → `{ ok: false, fallback: true }`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AI_COACH_API_KEY_MAX_CHARS,
  AI_COACH_BASE_URL_MAX_CHARS,
  AI_COACH_BYOK_KEY,
  AI_COACH_MODEL_MAX_CHARS,
  AI_COACH_OLLAMA_DEFAULT_BASE_URL,
  AI_COACH_OLLAMA_MAX_MODELS,
  AI_COACH_OPENAI_DEFAULT_BASE_URL,
  AI_COACH_PROVIDER_TIMEOUT_MS,
  askAiCoach,
  askOllama,
  askOpenAiCompatible,
  buildAiCoachMessages,
  clearAiCoachProviderConfig,
  defaultAiCoachProviderConfig,
  hasSavedAiCoachProviderConfig,
  isAiCoachProviderReady,
  loadAiCoachProviderConfig,
  maskApiKey,
  probeOllama,
  probeOpenAiCompatible,
  saveAiCoachProviderConfig,
  validateAiCoachProviderConfig,
  type AiCoachMessage,
  type AiCoachProviderConfig,
} from '../ai-coach-providers';
import { AI_COACH_DEFAULT_MODEL } from '../ai-coach.engine';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const asFetch = (fn: unknown) => fn as unknown as typeof fetch;

const MESSAGES: AiCoachMessage[] = [
  { role: 'system', content: 'system prompt' },
  { role: 'user', content: 'Данные отчёта: ACWR 1.12' },
];

const OLLAMA_CFG: AiCoachProviderConfig = {
  kind: 'ollama',
  baseUrl: 'http://localhost:11434',
  model: 'llama3',
  apiKey: '',
};

const OPENAI_CFG: AiCoachProviderConfig = {
  kind: 'openai',
  baseUrl: 'https://api.example.test/v1',
  model: 'gpt-test',
  apiKey: 'sk-test-secret',
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('ai-coach-providers: конфигурация и he_ai_coach_byok_v1', () => {
  it('по умолчанию — офлайн-эвристика, без сети; дефолты провайдеров заданы', () => {
    expect(defaultAiCoachProviderConfig()).toEqual({ kind: 'heuristic', baseUrl: '', model: '', apiKey: '' });
    expect(loadAiCoachProviderConfig()).toEqual(defaultAiCoachProviderConfig());
    expect(hasSavedAiCoachProviderConfig()).toBe(false);
    expect(isAiCoachProviderReady(defaultAiCoachProviderConfig())).toBe(false);

    expect(defaultAiCoachProviderConfig('ollama')).toEqual({
      kind: 'ollama',
      baseUrl: AI_COACH_OLLAMA_DEFAULT_BASE_URL,
      model: '',
      apiKey: '',
    });
    expect(defaultAiCoachProviderConfig('openai')).toEqual({
      kind: 'openai',
      baseUrl: AI_COACH_OPENAI_DEFAULT_BASE_URL,
      model: AI_COACH_DEFAULT_MODEL,
      apiKey: '',
    });
  });

  it('save/load roundtrip: Ollama и OpenAI-совместимый, тримминг строк и слэша', () => {
    const ollama = saveAiCoachProviderConfig({
      kind: 'ollama',
      baseUrl: '  http://localhost:11434/  ',
      model: '  llama3  ',
      apiKey: 'sk-should-not-stick-to-ollama',
    });
    expect(ollama).toEqual({
      ok: true,
      config: { kind: 'ollama', baseUrl: 'http://localhost:11434', model: 'llama3', apiKey: '' },
    });
    expect(localStorage.getItem(AI_COACH_BYOK_KEY)).toBeTruthy();
    expect(loadAiCoachProviderConfig()).toEqual({
      kind: 'ollama',
      baseUrl: 'http://localhost:11434',
      model: 'llama3',
      apiKey: '',
    });
    expect(hasSavedAiCoachProviderConfig()).toBe(true);
    expect(isAiCoachProviderReady(loadAiCoachProviderConfig())).toBe(true);

    const openai = saveAiCoachProviderConfig({
      kind: 'openai',
      baseUrl: '  https://api.openai.com/v1/  ',
      model: '  gpt-4o-mini ',
      apiKey: '  sk-secret-abcd  ',
    });
    expect(openai).toEqual({
      ok: true,
      config: { kind: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: 'sk-secret-abcd' },
    });
    expect(loadAiCoachProviderConfig()).toEqual({
      kind: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      apiKey: 'sk-secret-abcd',
    });
    expect(isAiCoachProviderReady(loadAiCoachProviderConfig())).toBe(true);

    // heuristic не хранит ключ/URL/модель.
    const heuristic = saveAiCoachProviderConfig({
      kind: 'heuristic',
      baseUrl: 'https://api.example.test/v1',
      model: 'm',
      apiKey: 'sk-drop',
    });
    expect(heuristic).toEqual({ ok: true, config: { kind: 'heuristic', baseUrl: '', model: '', apiKey: '' } });
    expect(loadAiCoachProviderConfig()).toEqual(defaultAiCoachProviderConfig());
  });

  it('валидация: провайдер, URL, модель, ключ, лимиты длин; ошибки — RU, запись не происходит', () => {
    expect(validateAiCoachProviderConfig(null)).toEqual({ ok: false, error: 'Некорректные настройки AI-модели' });
    expect(validateAiCoachProviderConfig('x')).toEqual({ ok: false, error: 'Некорректные настройки AI-модели' });
    expect(validateAiCoachProviderConfig({ kind: 'evil', baseUrl: '', model: '' })).toEqual({
      ok: false,
      error: 'Неизвестный провайдер AI-модели',
    });

    const badUrls = [
      '',
      '   ',
      'not-a-url',
      'ftp://localhost/v1',
      'http://example.com/v1',
      'http://localhost.evil.test/v1',
      'https://user:pass@api.example.test/v1',
      'https://api.example.test/v1?x=1',
      'https://api.example.test/v1#frag',
    ];
    for (const baseUrl of badUrls) {
      const res = saveAiCoachProviderConfig({ kind: 'ollama', baseUrl, model: 'llama3' });
      expect(res.ok, baseUrl).toBe(false);
      if (!res.ok) expect(res.error).toMatch(/базовый URL|Укажите базовый URL/i);
    }
    expect(localStorage.getItem(AI_COACH_BYOK_KEY)).toBeNull();

    const noModel = saveAiCoachProviderConfig({ kind: 'ollama', baseUrl: 'http://localhost:11434', model: '   ' });
    expect(noModel).toEqual({ ok: false, error: 'Укажите модель' });

    const noKey = saveAiCoachProviderConfig({
      kind: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      apiKey: '  ',
    });
    expect(noKey).toEqual({ ok: false, error: 'Для api.openai.com укажите API-ключ' });
    // Локальный OpenAI-совместимый сервер может быть без ключа.
    const localNoKey = saveAiCoachProviderConfig({
      kind: 'openai',
      baseUrl: 'http://localhost:1234/v1',
      model: 'local-model',
    });
    expect(localNoKey).toEqual({
      ok: true,
      config: { kind: 'openai', baseUrl: 'http://localhost:1234/v1', model: 'local-model', apiKey: '' },
    });
    expect(isAiCoachProviderReady(localNoKey.ok ? localNoKey.config : defaultAiCoachProviderConfig())).toBe(true);

    localStorage.clear();
    const longUrl = `https://api.example.test/${'a'.repeat(AI_COACH_BASE_URL_MAX_CHARS)}`;
    const longModel = 'm'.repeat(AI_COACH_MODEL_MAX_CHARS + 1);
    const longKey = 'k'.repeat(AI_COACH_API_KEY_MAX_CHARS + 1);
    expect(saveAiCoachProviderConfig({ kind: 'ollama', baseUrl: longUrl, model: 'm' }).ok).toBe(false);
    expect(saveAiCoachProviderConfig({ kind: 'ollama', baseUrl: 'https://o.example.test', model: longModel })).toEqual({
      ok: false,
      error: `Слишком длинное название модели (максимум ${AI_COACH_MODEL_MAX_CHARS} символов)`,
    });
    expect(
      saveAiCoachProviderConfig({
        kind: 'openai',
        baseUrl: 'https://api.example.test/v1',
        model: 'm',
        apiKey: longKey,
      }),
    ).toEqual({
      ok: false,
      error: `Слишком длинный API-ключ (максимум ${AI_COACH_API_KEY_MAX_CHARS} символов)`,
    });
    expect(localStorage.getItem(AI_COACH_BYOK_KEY)).toBeNull();
  });

  it('битый/чужой localStorage → дефолт; невалидный URL → "" (не подмена на OpenAI)', () => {
    for (const raw of ['{oops', 'null', '[]', '"str"', '123']) {
      localStorage.setItem(AI_COACH_BYOK_KEY, raw);
      expect(loadAiCoachProviderConfig()).toEqual(defaultAiCoachProviderConfig());
      expect(hasSavedAiCoachProviderConfig()).toBe(false);
    }

    localStorage.setItem(
      AI_COACH_BYOK_KEY,
      JSON.stringify({ kind: 'evil', baseUrl: 'https://api.evil.test/v1', model: 'x', apiKey: 'sk-evil' }),
    );
    expect(loadAiCoachProviderConfig()).toEqual(defaultAiCoachProviderConfig());

    localStorage.setItem(
      AI_COACH_BYOK_KEY,
      JSON.stringify({ kind: 'openai', baseUrl: 'javascript:alert(1)', model: '  m  ', apiKey: '  sk-keep  ' }),
    );
    const cfg = loadAiCoachProviderConfig();
    expect(cfg).toEqual({ kind: 'openai', baseUrl: '', model: 'm', apiKey: 'sk-keep' });
    expect(cfg.baseUrl).not.toBe(AI_COACH_OPENAI_DEFAULT_BASE_URL);
    expect(isAiCoachProviderReady(cfg)).toBe(false);

    // Слишком длинные сохранённые строки не раздувают состояние.
    localStorage.setItem(
      AI_COACH_BYOK_KEY,
      JSON.stringify({
        kind: 'openai',
        baseUrl: `https://api.example.test/${'a'.repeat(AI_COACH_BASE_URL_MAX_CHARS)}`,
        model: 'm'.repeat(AI_COACH_MODEL_MAX_CHARS + 50),
        apiKey: 'k'.repeat(AI_COACH_API_KEY_MAX_CHARS + 50),
      }),
    );
    const clamped = loadAiCoachProviderConfig();
    expect(clamped.baseUrl).toBe('');
    expect(clamped.model.length).toBe(AI_COACH_MODEL_MAX_CHARS);
    expect((clamped.apiKey || '').length).toBe(AI_COACH_API_KEY_MAX_CHARS);
    expect(hasSavedAiCoachProviderConfig()).toBe(true);
  });

  it('clear удаляет he_ai_coach_byok_v1 и возвращает дефолт', () => {
    saveAiCoachProviderConfig(OPENAI_CFG);
    expect(localStorage.getItem(AI_COACH_BYOK_KEY)).toBeTruthy();
    const cleared = clearAiCoachProviderConfig();
    expect(cleared).toEqual(defaultAiCoachProviderConfig());
    expect(localStorage.getItem(AI_COACH_BYOK_KEY)).toBeNull();
    expect(hasSavedAiCoachProviderConfig()).toBe(false);
    expect(loadAiCoachProviderConfig()).toEqual(defaultAiCoachProviderConfig());
  });

  it('maskApiKey: sk-…abcd, скрывает короткие и пустые ключи', () => {
    expect(maskApiKey('sk-1234567890abcd')).toBe('sk-…abcd');
    expect(maskApiKey('  sk-abcdef  ')).toBe('sk-…cdef');
    expect(maskApiKey('abcdefgh')).toBe('…efgh');
    expect(maskApiKey('abcd')).toBe('…');
    expect(maskApiKey('abc')).toBe('…');
    expect(maskApiKey('')).toBe('');
    expect(maskApiKey('   ')).toBe('');
    const masked = maskApiKey('sk-1234567890abcd');
    expect(masked).not.toContain('1234567890');
  });

  it('ключ не попадает в console при сохранении/чтении/ошибке', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const secret = 'sk-never-log-me-1234';
    saveAiCoachProviderConfig({ ...OPENAI_CFG, apiKey: secret });
    loadAiCoachProviderConfig();
    const fetchMock = vi.fn(async () => new Response('nope', { status: 401 }));
    await askOpenAiCompatible({ ...OPENAI_CFG, apiKey: secret }, MESSAGES, { fetchImpl: asFetch(fetchMock) });
    for (const spy of spies) {
      const calls = spy.mock.calls.flat().map((v) => String(v));
      expect(calls.some((line) => line.includes(secret))).toBe(false);
    }
  });

  it('реэкспортирует buildAiCoachMessages из ai-coach.engine (без дублирования)', () => {
    expect(typeof buildAiCoachMessages).toBe('function');
    const msgs = buildAiCoachMessages({ reportText: 'ACWR 1.1', summary: 'готовность 72' });
    expect(msgs).toHaveLength(2);
    expect(msgs[0].role).toBe('system');
    expect(msgs[1].content).toContain('ACWR 1.1');
  });
});

describe('ai-coach-providers: probeOllama', () => {
  it('успех: GET /api/tags, сортировка, дедупликация, фильтр мусора и лимит 50', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        models: [
          { name: 'qwen2.5' },
          { name: 'llama3.2' },
          { name: 'llama3.2' },
          { name: '' },
          { name: 123 },
          null,
          'str',
        ],
      }),
    );
    const res = await probeOllama('http://localhost:11434/', { fetchImpl: asFetch(fetchMock) });
    expect(res).toEqual({ ok: true, models: ['llama3.2', 'qwen2.5'] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:11434/api/tags');
    expect(init.method).toBe('GET');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('дефолтный baseUrl = http://localhost:11434 и пустой список моделей — успех', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ models: [] }));
    const res = await probeOllama(undefined, { fetchImpl: asFetch(fetchMock) });
    expect(res).toEqual({ ok: true, models: [] });
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toBe('http://localhost:11434/api/tags');
  });

  it('ограничивает список 50 моделями', async () => {
    const models = Array.from({ length: 60 }, (_, i) => ({ name: `m${String(i).padStart(2, '0')}` }));
    const fetchMock = vi.fn(async () => jsonResponse({ models }));
    const res = await probeOllama(undefined, { fetchImpl: asFetch(fetchMock) });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.models).toHaveLength(AI_COACH_OLLAMA_MAX_MODELS);
      expect(res.models[0]).toBe('m00');
      expect(res.models[49]).toBe('m49');
    }
  });

  it('HTTP 500 и битый JSON/неожиданная форма → ok:false с понятной ошибкой', async () => {
    const r500 = await probeOllama(undefined, {
      fetchImpl: asFetch(vi.fn(async () => new Response('boom', { status: 500 }))),
    });
    expect(r500.ok).toBe(false);
    if (!r500.ok) expect(r500.error).toContain('500');

    const badJson = await probeOllama(undefined, {
      fetchImpl: asFetch(vi.fn(async () => new Response('not-json', { status: 200 }))),
    });
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) expect(badJson.error).toMatch(/JSON/i);

    const weird = await probeOllama(undefined, {
      fetchImpl: asFetch(vi.fn(async () => jsonResponse({ foo: 'bar' }))),
    });
    expect(weird).toEqual({ ok: false, error: 'Ollama вернул неожиданный ответ (нет списка models)' });
  });

  it('сетевая ошибка → ok:false, не бросает', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('Failed to fetch');
    });
    await expect(probeOllama(undefined, { fetchImpl: asFetch(fetchMock) })).resolves.toEqual({
      ok: false,
      error: 'Ollama недоступен: Failed to fetch',
    });
  });

  it('невалидный baseUrl → ok:false без вызова fetch', async () => {
    const fetchMock = vi.fn();
    const res = await probeOllama('http://example.com:11434', { fetchImpl: asFetch(fetchMock) });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/базовый URL/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('таймаут 1500 мс по умолчанию: абортит сигнал, резолвит ok:false и чистит таймер', async () => {
    vi.useFakeTimers();
    let capturedSignal: AbortSignal | undefined;
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
      });
    });
    let settled = false;
    const pending = probeOllama(undefined, { fetchImpl: asFetch(fetchMock) }).finally(() => {
      settled = true;
    });
    try {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(capturedSignal?.aborted).toBe(false);
      expect(vi.getTimerCount()).toBe(1);
      await vi.advanceTimersByTimeAsync(1499);
      expect(capturedSignal?.aborted).toBe(false);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const res = await pending;
      expect(capturedSignal?.aborted).toBe(true);
      expect(res).toEqual({ ok: false, error: 'Ollama не отвечает: таймаут 1500 мс' });
      expect(settled).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('внешний AbortSignal отменяет запрос', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
      });
    });
    const pending = probeOllama(undefined, { signal: controller.signal, fetchImpl: asFetch(fetchMock) });
    controller.abort();
    await expect(pending).resolves.toEqual({ ok: false, error: 'Запрос к Ollama отменён' });
  });
});

describe('ai-coach-providers: askOllama', () => {
  it('POST /api/chat с model/messages/stream:false и парсинг message.content', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ message: { role: 'assistant', content: '  Совет Ollama  ' } }));
    const res = await askOllama(OLLAMA_CFG, MESSAGES, { fetchImpl: asFetch(fetchMock) });
    expect(res).toEqual({ ok: true, text: 'Совет Ollama' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:11434/api/chat');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    const body = JSON.parse(String(init.body));
    expect(body).toEqual({ model: 'llama3', messages: MESSAGES, stream: false });
    expect(body.stream).toBe(false);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('HTTP-ошибка, пустой ответ, битый JSON → ok:false', async () => {
    const r500 = await askOllama(OLLAMA_CFG, MESSAGES, {
      fetchImpl: asFetch(vi.fn(async () => new Response('boom', { status: 500 }))),
    });
    expect(r500.ok).toBe(false);
    if (!r500.ok) expect(r500.error).toContain('500');

    const empty = await askOllama(OLLAMA_CFG, MESSAGES, {
      fetchImpl: asFetch(vi.fn(async () => jsonResponse({ message: { content: '   ' } }))),
    });
    expect(empty).toEqual({ ok: false, error: 'Пустой ответ Ollama' });

    const noMessage = await askOllama(OLLAMA_CFG, MESSAGES, {
      fetchImpl: asFetch(vi.fn(async () => jsonResponse({ done: true }))),
    });
    expect(noMessage).toEqual({ ok: false, error: 'Пустой ответ Ollama' });

    const badJson = await askOllama(OLLAMA_CFG, MESSAGES, {
      fetchImpl: asFetch(vi.fn(async () => new Response('not-json', { status: 200 }))),
    });
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) expect(badJson.error).toMatch(/JSON/i);
  });

  it('невалидная конфигурация/пустые messages → ok:false без fetch', async () => {
    const fetchMock = vi.fn();
    const badBase = await askOllama({ ...OLLAMA_CFG, baseUrl: 'http://example.com' }, MESSAGES, {
      fetchImpl: asFetch(fetchMock),
    });
    expect(badBase.ok).toBe(false);
    const noModel = await askOllama({ ...OLLAMA_CFG, model: '  ' }, MESSAGES, { fetchImpl: asFetch(fetchMock) });
    expect(noModel).toEqual({ ok: false, error: 'Укажите модель Ollama' });
    const noMessages = await askOllama(OLLAMA_CFG, [], { fetchImpl: asFetch(fetchMock) });
    expect(noMessages).toEqual({ ok: false, error: 'Нет сообщений для запроса' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('сетевая ошибка → ok:false с сообщением, не бросает', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    const res = await askOllama(OLLAMA_CFG, MESSAGES, { fetchImpl: asFetch(fetchMock) });
    expect(res).toEqual({ ok: false, error: 'Ollama недоступен: ECONNREFUSED' });
  });

  it('таймаут 30 000 мс по умолчанию: абортит сигнал и возвращает ok:false', async () => {
    vi.useFakeTimers();
    let capturedSignal: AbortSignal | undefined;
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
      });
    });
    const pending = askOllama(OLLAMA_CFG, MESSAGES, { fetchImpl: asFetch(fetchMock) });
    try {
      expect(AI_COACH_PROVIDER_TIMEOUT_MS).toBe(30_000);
      await vi.advanceTimersByTimeAsync(AI_COACH_PROVIDER_TIMEOUT_MS - 1);
      expect(capturedSignal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const res = await pending;
      expect(capturedSignal?.aborted).toBe(true);
      expect(res).toEqual({ ok: false, error: 'Ollama не отвечает: таймаут 30000 мс' });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('ai-coach-providers: askOpenAiCompatible', () => {
  it('POST /chat/completions с Authorization Bearer и парсинг choices[0].message.content', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { role: 'assistant', content: '  Ответ модели  ' } }] }),
    );
    const res = await askOpenAiCompatible(OPENAI_CFG, MESSAGES, { fetchImpl: asFetch(fetchMock) });
    expect(res).toEqual({ ok: true, text: 'Ответ модели' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.test/v1/chat/completions');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['Authorization']).toBe('Bearer sk-test-secret');
    const body = JSON.parse(String(init.body));
    expect(body).toEqual({ model: 'gpt-test', messages: MESSAGES });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('без apiKey заголовок Authorization не отправляется', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ choices: [{ message: { content: 'ok' } }] }));
    const res = await askOpenAiCompatible(
      { ...OPENAI_CFG, baseUrl: 'http://localhost:1234/v1', apiKey: '' },
      MESSAGES,
      { fetchImpl: asFetch(fetchMock) },
    );
    expect(res).toEqual({ ok: true, text: 'ok' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:1234/v1/chat/completions');
    expect('Authorization' in (init.headers as Record<string, string>)).toBe(false);
  });

  it('HTTP 401/404/429/500 → ok:false с кодом и понятным текстом', async () => {
    const cases: Array<[number, RegExp]> = [
      [401, /401/],
      [404, /404/],
      [429, /429/],
      [500, /500/],
    ];
    for (const [status, pattern] of cases) {
      const res = await askOpenAiCompatible(OPENAI_CFG, MESSAGES, {
        fetchImpl: asFetch(vi.fn(async () => new Response('err', { status }))),
      });
      expect(res.ok, String(status)).toBe(false);
      if (!res.ok) expect(res.error).toMatch(pattern);
    }
  });

  it('пустой/битый ответ, сетевая ошибка → ok:false, не бросает', async () => {
    const empty = await askOpenAiCompatible(OPENAI_CFG, MESSAGES, {
      fetchImpl: asFetch(vi.fn(async () => jsonResponse({ choices: [{ message: { content: '  ' } }] }))),
    });
    expect(empty).toEqual({ ok: false, error: 'Пустой ответ AI-коуча' });

    const noChoices = await askOpenAiCompatible(OPENAI_CFG, MESSAGES, {
      fetchImpl: asFetch(vi.fn(async () => jsonResponse({ choices: [] }))),
    });
    expect(noChoices).toEqual({ ok: false, error: 'Пустой ответ AI-коуча' });

    const badJson = await askOpenAiCompatible(OPENAI_CFG, MESSAGES, {
      fetchImpl: asFetch(vi.fn(async () => new Response('<html>', { status: 200 }))),
    });
    expect(badJson.ok).toBe(false);

    const network = await askOpenAiCompatible(OPENAI_CFG, MESSAGES, {
      fetchImpl: asFetch(
        vi.fn(async () => {
          throw new Error('Failed to fetch');
        }),
      ),
    });
    expect(network).toEqual({ ok: false, error: 'AI-сервер недоступен: Failed to fetch' });
  });

  it('невалидный URL/модель → ok:false без fetch', async () => {
    const fetchMock = vi.fn();
    const badUrl = await askOpenAiCompatible({ ...OPENAI_CFG, baseUrl: 'ftp://x' }, MESSAGES, {
      fetchImpl: asFetch(fetchMock),
    });
    expect(badUrl.ok).toBe(false);
    const noModel = await askOpenAiCompatible({ ...OPENAI_CFG, model: '' }, MESSAGES, {
      fetchImpl: asFetch(fetchMock),
    });
    expect(noModel).toEqual({ ok: false, error: 'Укажите модель' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('ai-coach-providers: probeOpenAiCompatible', () => {
  it('GET /models с Authorization, сортировка id; ошибка 401 → ok:false', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ data: [{ id: 'b-model' }, { id: 'a-model' }, { id: '' }] }));
    const res = await probeOpenAiCompatible(OPENAI_CFG, { fetchImpl: asFetch(fetchMock) });
    expect(res).toEqual({ ok: true, models: ['a-model', 'b-model'] });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.test/v1/models');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer sk-test-secret');

    const r401 = await probeOpenAiCompatible(OPENAI_CFG, {
      fetchImpl: asFetch(vi.fn(async () => new Response('nope', { status: 401 }))),
    });
    expect(r401.ok).toBe(false);
    if (!r401.ok) expect(r401.error).toContain('401');
  });
});

describe('ai-coach-providers: askAiCoach — выбор провайдера и fallback', () => {
  it('heuristic → { ok:false, fallback:true } без вызова fetch', async () => {
    const fetchMock = vi.fn();
    const res = await askAiCoach(defaultAiCoachProviderConfig(), MESSAGES, { fetchImpl: asFetch(fetchMock) });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.fallback).toBe(true);
      expect(res.error).toMatch(/офлайн-эвристика/i);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ollama → POST /api/chat и успешный ответ', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ message: { content: 'ok ollama' } }));
    const res = await askAiCoach(OLLAMA_CFG, MESSAGES, { fetchImpl: asFetch(fetchMock) });
    expect(res).toEqual({ ok: true, text: 'ok ollama' });
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toBe('http://localhost:11434/api/chat');
  });

  it('openai → POST /chat/completions и успешный ответ', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ choices: [{ message: { content: 'ok openai' } }] }));
    const res = await askAiCoach(OPENAI_CFG, MESSAGES, { fetchImpl: asFetch(fetchMock) });
    expect(res).toEqual({ ok: true, text: 'ok openai' });
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toBe('https://api.example.test/v1/chat/completions');
  });

  it('ошибка/таймаут/сеть у любого LLM-провайдера → { ok:false, fallback:true, error }', async () => {
    const httpErr = await askAiCoach(OPENAI_CFG, MESSAGES, {
      fetchImpl: asFetch(vi.fn(async () => new Response('err', { status: 429 }))),
    });
    expect(httpErr.ok).toBe(false);
    if (!httpErr.ok) {
      expect(httpErr.fallback).toBe(true);
      expect(httpErr.error).toContain('429');
    }

    const netErr = await askAiCoach(OLLAMA_CFG, MESSAGES, {
      fetchImpl: asFetch(
        vi.fn(async () => {
          throw new Error('Failed to fetch');
        }),
      ),
    });
    expect(netErr.ok).toBe(false);
    if (!netErr.ok) {
      expect(netErr.fallback).toBe(true);
      expect(netErr.error).toMatch(/Ollama недоступен/);
    }
  });

  it('неизвестный провайдер в рантайме → fallback:true', async () => {
    const weird = { kind: 'other', baseUrl: '', model: '' } as unknown as AiCoachProviderConfig;
    const res = await askAiCoach(weird, MESSAGES);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.fallback).toBe(true);
  });
});
