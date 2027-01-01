/**
 * ai-coach.engine.test.ts — X-03: AI-коуч (опционально, BYOK).
 *
 * Замки: off by default; битый localStorage → дефолты; ключ не логируется;
 * без валидной конфигурации fetch не вызывается; успешный ответ/HTTP-ошибки/
 * сеть/битый JSON обрабатываются без исключений; в сообщениях есть границы
 * «не врач / не меняет план» и переданные данные (≤ 6000 символов).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AI_COACH_DEFAULT_ENDPOINT,
  AI_COACH_DEFAULT_MODEL,
  AI_COACH_KEY,
  AI_COACH_MAX_INPUT_CHARS,
  AI_COACH_OFFLINE_LABEL,
  AI_COACH_TIMEOUT_MS,
  askAiCoach,
  buildAiCoachMessages,
  buildOfflineAiCoachAnswer,
  defaultAiCoachConfig,
  isAiCoachConfigured,
  isValidAiCoachEndpoint,
  readAiCoachConfig,
  resetAiCoachConfig,
  writeAiCoachConfig,
  type AiCoachConfig,
} from '../ai-coach.engine';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const ENABLED_CFG: AiCoachConfig = {
  enabled: true,
  endpoint: 'https://api.example.test/v1/chat/completions',
  model: 'test-model',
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
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('ai-coach: конфигурация и guarded localStorage', () => {
  it('по умолчанию выключен, ключа нет, endpoint/model — дефолтные', () => {
    const cfg = readAiCoachConfig();
    expect(cfg).toEqual({
      enabled: false,
      endpoint: AI_COACH_DEFAULT_ENDPOINT,
      model: AI_COACH_DEFAULT_MODEL,
      apiKey: '',
    });
    expect(cfg.apiKey).toBe('');
    expect(isAiCoachConfigured()).toBe(false);
    expect(defaultAiCoachConfig().apiKey).toBe('');
  });

  it('битый JSON/не-объект/мусорные поля → дефолты и санитизация', () => {
    localStorage.setItem(AI_COACH_KEY, '{oops');
    expect(readAiCoachConfig()).toEqual(defaultAiCoachConfig());

    localStorage.setItem(AI_COACH_KEY, 'null');
    expect(readAiCoachConfig()).toEqual(defaultAiCoachConfig());

    localStorage.setItem(AI_COACH_KEY, '[]');
    expect(readAiCoachConfig()).toEqual(defaultAiCoachConfig());

    // Невалидный сохранённый endpoint → '' (не дефолт OpenAI!).
    localStorage.setItem(
      AI_COACH_KEY,
      JSON.stringify({ enabled: 'yes', endpoint: 'ftp://evil.test/v1', model: '   ', apiKey: '  sk-trim  ' }),
    );
    expect(readAiCoachConfig()).toEqual({
      enabled: false,
      endpoint: '',
      model: AI_COACH_DEFAULT_MODEL,
      apiKey: 'sk-trim',
    });

    // http:// (LM Studio/Ollama/localhost) разрешён и сохраняется как есть.
    localStorage.setItem(
      AI_COACH_KEY,
      JSON.stringify({ enabled: true, endpoint: 'http://localhost:11434/v1/chat/completions', model: 'llama3' }),
    );
    expect(readAiCoachConfig()).toMatchObject({
      enabled: true,
      endpoint: 'http://localhost:11434/v1/chat/completions',
      model: 'llama3',
      apiKey: '',
    });
  });

  it('сохранённый невалидный endpoint не подменяется на OpenAI: endpoint === "" и не готов', () => {
    localStorage.setItem(
      AI_COACH_KEY,
      JSON.stringify({
        enabled: true,
        endpoint: 'http//localhost:11434/v1/chat/completions',
        model: 'llama3',
        apiKey: 'sk-secret',
      }),
    );
    const cfg = readAiCoachConfig();
    expect(cfg.endpoint).toBe('');
    expect(cfg.endpoint).not.toBe(AI_COACH_DEFAULT_ENDPOINT);
    expect(cfg.apiKey).toBe('sk-secret'); // ключ не теряем, но запрос блокируется
    expect(isAiCoachConfigured(cfg)).toBe(false);
    expect(isAiCoachConfigured()).toBe(false);
  });

  it('isValidAiCoachEndpoint: https — любой хост; http — только loopback/локальная сеть', () => {
    const allowed = [
      'https://api.openai.com/v1/chat/completions',
      'https://api.example.test/v1',
      '  https://api.example.test/v1  ',
      'http://localhost:11434/v1/chat/completions',
      'http://127.0.0.1:1234/v1',
      'http://[::1]:11434/v1',
      'http://192.168.1.5:11434/v1',
      'http://10.0.0.7:1234/v1',
      'http://172.16.0.2:1234/v1',
      'http://172.31.255.1:1234/v1',
      'http://desktop.local:1234/v1',
      'http://host.docker.internal:11434/v1',
    ];
    for (const url of allowed) {
      expect(isValidAiCoachEndpoint(url), url).toBe(true);
    }
    const denied = [
      '',
      '   ',
      'not-a-url',
      'http//localhost:11434/v1/chat/completions',
      'http://example.com/v1',
      'http://localhost.evil.test/v1',
      'http://172.32.0.1:1234/v1',
      'http://192.169.1.1:1234/v1',
      'http://10.0.0.999:1234/v1',
      'javascript:alert(1)',
      'ftp://localhost/v1',
      'file:///etc/passwd',
    ];
    for (const url of denied) {
      expect(isValidAiCoachEndpoint(url), url).toBe(false);
    }
  });

  it('write/read roundtrip + частичное обновление сохраняет остальные поля', () => {
    const written = writeAiCoachConfig({ enabled: true, apiKey: ' sk-roundtrip ', model: '  my-model ' });
    expect(written).toEqual({
      enabled: true,
      endpoint: AI_COACH_DEFAULT_ENDPOINT,
      model: 'my-model',
      apiKey: 'sk-roundtrip',
    });
    expect(readAiCoachConfig()).toEqual(written);

    const patched = writeAiCoachConfig({ model: 'second-model' });
    expect(patched.enabled).toBe(true);
    expect(patched.apiKey).toBe('sk-roundtrip');
    expect(patched.model).toBe('second-model');
    expect(readAiCoachConfig()).toEqual(patched);

    // Некорректный endpoint при записи не сохраняется — остаётся предыдущий.
    const bad = writeAiCoachConfig({ endpoint: 'javascript:alert(1)' });
    expect(bad.endpoint).toBe(AI_COACH_DEFAULT_ENDPOINT);
  });

  it('writeAiCoachConfig: опечатка в endpoint сохраняет прежний адрес, пустой — очищает', () => {
    writeAiCoachConfig({
      enabled: true,
      endpoint: 'http://localhost:11434/v1/chat/completions',
      model: 'llama3',
      apiKey: 'sk-local',
    });
    // Опечатка «http//…» не должна уводить ключ на api.openai.com.
    const typo = writeAiCoachConfig({ endpoint: 'http//localhost:11434/v1/chat/completions' });
    expect(typo.endpoint).toBe('http://localhost:11434/v1/chat/completions');
    expect(typo.endpoint).not.toBe(AI_COACH_DEFAULT_ENDPOINT);
    expect(typo.apiKey).toBe('sk-local');
    expect(readAiCoachConfig().endpoint).toBe('http://localhost:11434/v1/chat/completions');

    // http:// на внешний хост — тоже невалиден, прежний endpoint сохраняется.
    const external = writeAiCoachConfig({ endpoint: 'http://example.com/v1/chat/completions' });
    expect(external.endpoint).toBe('http://localhost:11434/v1/chat/completions');

    // Пустой/пробельный endpoint — осознанное «не настроено», не дефолт OpenAI.
    const cleared = writeAiCoachConfig({ endpoint: '   ' });
    expect(cleared.endpoint).toBe('');
    expect(cleared.endpoint).not.toBe(AI_COACH_DEFAULT_ENDPOINT);
    expect(isAiCoachConfigured(cleared)).toBe(false);
    expect(readAiCoachConfig().endpoint).toBe('');
  });

  it('writeAiCoachConfig: невалидный endpoint без сохранённой конфигурации не даёт OpenAI URL', () => {
    const res = writeAiCoachConfig({
      enabled: true,
      endpoint: 'http//bad',
      model: 'm',
      apiKey: 'sk-never-to-openai',
    });
    expect(res.endpoint).toBe('');
    expect(res.endpoint).not.toBe(AI_COACH_DEFAULT_ENDPOINT);
    expect(isAiCoachConfigured(res)).toBe(false);
  });

  it('ключ никогда не логируется и переживает ошибку setItem (квота/приватный режим)', () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const secret = 'sk-never-log-me';
    writeAiCoachConfig({ enabled: true, apiKey: secret });
    readAiCoachConfig();
    for (const spy of spies) {
      const calls = spy.mock.calls.flat().map((v) => String(v));
      expect(calls.some((line) => line.includes(secret))).toBe(false);
    }

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const next = writeAiCoachConfig({ model: 'after-quota', apiKey: 'sk-2' });
    expect(next.model).toBe('after-quota');
    expect(next.apiKey).toBe('sk-2');
  });

  it('isAiCoachConfigured: нужны enabled + непустой ключ + валидный endpoint', () => {
    expect(isAiCoachConfigured({ ...ENABLED_CFG })).toBe(true);
    expect(isAiCoachConfigured({ ...ENABLED_CFG, enabled: false })).toBe(false);
    expect(isAiCoachConfigured({ ...ENABLED_CFG, apiKey: '' })).toBe(false);
    expect(isAiCoachConfigured({ ...ENABLED_CFG, apiKey: '   ' })).toBe(false);
    expect(isAiCoachConfigured({ ...ENABLED_CFG, endpoint: 'ftp://example.test' })).toBe(false);
    expect(isAiCoachConfigured({ ...ENABLED_CFG, endpoint: 'not-a-url' })).toBe(false);
    expect(isAiCoachConfigured({ ...ENABLED_CFG, endpoint: 'http://example.com/v1/chat/completions' })).toBe(false);
    expect(isAiCoachConfigured({ ...ENABLED_CFG, endpoint: 'http://localhost:1234/v1/chat/completions' })).toBe(true);
    expect(isAiCoachConfigured({ ...ENABLED_CFG, endpoint: 'http://192.168.1.5:11434/v1' })).toBe(true);
  });

  it('resetAiCoachConfig удаляет ключ/настройки и возвращает выключенный дефолт', () => {
    writeAiCoachConfig({ enabled: true, apiKey: 'sk-reset', model: 'm' });
    expect(localStorage.getItem(AI_COACH_KEY)).toBeTruthy();

    const reset = resetAiCoachConfig();
    expect(reset).toEqual(defaultAiCoachConfig());
    expect(localStorage.getItem(AI_COACH_KEY)).toBeNull();
    expect(readAiCoachConfig()).toEqual(defaultAiCoachConfig());
    expect(isAiCoachConfigured()).toBe(false);
  });
});

describe('ai-coach: buildAiCoachMessages', () => {
  it('system-промпт содержит границы (не врач, не меняет план, только переданные данные)', () => {
    const [system] = buildAiCoachMessages({ reportText: 'ACWR 1.1' });
    expect(system.role).toBe('system');
    expect(system.content).toContain('помощник по силовым тренировкам');
    expect(system.content).toMatch(/НЕ назначай лекарства/i);
    expect(system.content).toMatch(/дозировк/i);
    expect(system.content).toContain('Не меняй план самостоятельно');
    expect(system.content).toContain('не медицинская рекомендация');
    expect(system.content).toMatch(/только на переданные данные/i);
    expect(system.content).toMatch(/если данных нет/i);
  });

  it('user-сообщение содержит сводку и отчёт; пустой контекст — честное «нет данных»', () => {
    const msgs = buildAiCoachMessages({ reportText: 'Отчёт: ACWR 1.25', summary: 'Сводка: готовность 72' });
    expect(msgs).toHaveLength(2);
    expect(msgs[1].role).toBe('user');
    expect(msgs[1].content).toContain('Отчёт: ACWR 1.25');
    expect(msgs[1].content).toContain('Сводка: готовность 72');

    const empty = buildAiCoachMessages({});
    expect(empty[1].content).toContain('Данных для анализа нет');
  });

  it('длинный отчёт обрезается до 6000 символов', () => {
    const huge = 'ж'.repeat(10_000);
    const msgs = buildAiCoachMessages({ reportText: huge, summary: 'кратко' });
    expect(msgs[1].content.length).toBeLessThanOrEqual(AI_COACH_MAX_INPUT_CHARS);
    expect(msgs[1].content.length).toBe(AI_COACH_MAX_INPUT_CHARS);
    expect(msgs[1].content.startsWith('Сводка:')).toBe(true);
  });

  it('вопрос пользователя входит в user-сообщение и не ломает лимит 6000', () => {
    const msgs = buildAiCoachMessages({
      question: 'Что скорректировать на этой неделе?',
      summary: 'Сводка: готовность 72',
      reportText: 'ACWR 1.12',
    });
    expect(msgs[1].content).toContain('Вопрос:\nЧто скорректировать на этой неделе?');
    expect(msgs[1].content).toContain('Сводка: готовность 72');
    expect(msgs[1].content).toContain('ACWR 1.12');
    expect(buildAiCoachMessages({ question: ' ' }).at(1)?.content).toContain('Данных для анализа нет');

    const huge = buildAiCoachMessages({ question: 'в'.repeat(10_000), reportText: 'отчёт' });
    expect(huge[1].content.length).toBeLessThanOrEqual(AI_COACH_MAX_INPUT_CHARS);
  });

  it('без localRag user-сообщение байт-в-байт прежнее; whitespace-поле ничего не меняет', () => {
    const ctx = { question: 'Что с объёмом?', summary: 'Готовность 72', reportText: 'ACWR 1.25' };
    const expected = 'Вопрос:\nЧто с объёмом?\n\nСводка:\nГотовность 72\n\nДанные отчёта:\nACWR 1.25';
    expect(buildAiCoachMessages(ctx)[1].content).toBe(expected);
    expect(buildAiCoachMessages({ ...ctx, localRag: undefined })[1].content).toBe(expected);
    expect(buildAiCoachMessages({ ...ctx, localRag: '   \n  ' })[1].content).toBe(expected);
    expect(buildAiCoachMessages({ summary: 'Готовность 72', reportText: 'ACWR 1.25' })[1].content).toBe(
      'Сводка:\nГотовность 72\n\nДанные отчёта:\nACWR 1.25',
    );
  });

  it('localRag добавляется блоком «Локальные данные пользователя (офлайн):» и уважает общий лимит 6000', () => {
    const rag = '[1] Тренировка: Жим лёжа (2026-01-10): Жим лёжа (80×5, 85×3)';
    const msgs = buildAiCoachMessages({
      question: 'Что с жимом?',
      summary: 'Готовность 72',
      reportText: 'ACWR 1.25',
      localRag: `  ${rag}  `,
    });
    expect(msgs).toHaveLength(2);
    const user = msgs[1].content;
    expect(user).toContain(`Локальные данные пользователя (офлайн):\n${rag}`);
    expect(user).toContain('Вопрос:\nЧто с жимом?');
    expect(user).toContain('Сводка:\nГотовность 72');
    expect(user).toContain('Данные отчёта:\nACWR 1.25');
    expect(user.indexOf('Вопрос:')).toBeLessThan(user.indexOf('Сводка:'));
    expect(user.indexOf('Сводка:')).toBeLessThan(user.indexOf('Данные отчёта:'));
    expect(user.indexOf('Данные отчёта:')).toBeLessThan(user.indexOf('Локальные данные пользователя (офлайн):'));

    // Только localRag (без отчёта/сводки) — не «Данных для анализа нет».
    const onlyRag = buildAiCoachMessages({ localRag: rag })[1].content;
    expect(onlyRag).toBe(`Локальные данные пользователя (офлайн):\n${rag}`);

    // Общий лимит длины соблюдается и при длинном отчёте с localRag.
    const huge = buildAiCoachMessages({ reportText: 'ж'.repeat(10_000), localRag: rag });
    expect(huge[1].content.length).toBeLessThanOrEqual(AI_COACH_MAX_INPUT_CHARS);
    expect(huge[1].content.length).toBe(AI_COACH_MAX_INPUT_CHARS);
  });
});

describe('ai-coach: детерминированный офлайн-ответ', () => {
  it('одинаковый вход → одинаковый текст; есть пометка, причина, вопрос, сводка, отчёт и дисклеймер', () => {
    const ctx = { question: 'Что с объёмом?', summary: 'Готовность 72', reportText: 'ACWR 1.12, PRI 3' };
    const a = buildOfflineAiCoachAnswer(ctx, { reason: 'HTTP 500' });
    const b = buildOfflineAiCoachAnswer(ctx, { reason: 'HTTP 500' });
    expect(a).toBe(b);
    expect(a.startsWith(AI_COACH_OFFLINE_LABEL)).toBe(true);
    expect(a).toMatch(/Офлайн-ответ/);
    expect(a).toContain('HTTP 500');
    expect(a).toContain('Что с объёмом?');
    expect(a).toContain('Готовность 72');
    expect(a).toContain('ACWR 1.12, PRI 3');
    expect(a).toContain('не медицинская рекомендация');
    expect(a).toContain('AI ничего не меняет в плане');
  });

  it('пустой контекст — честное «Данных для анализа нет», без выдуманных чисел', () => {
    const out = buildOfflineAiCoachAnswer({});
    expect(out).toContain('Данных для анализа нет');
    expect(out).not.toContain('Причина:');
    expect(out).not.toMatch(/\d/);
  });
});

describe('ai-coach: askAiCoach', () => {
  it('без валидной конфигурации возвращает ошибку и НЕ вызывает fetch', async () => {
    const fetchMock = vi.fn();
    const cases: AiCoachConfig[] = [
      defaultAiCoachConfig(),
      { ...ENABLED_CFG, enabled: false },
      { ...ENABLED_CFG, apiKey: '' },
      { ...ENABLED_CFG, endpoint: '' },
      { ...ENABLED_CFG, endpoint: 'ftp://example.test' },
      { ...ENABLED_CFG, endpoint: 'http//bad' },
      { ...ENABLED_CFG, endpoint: 'http://example.com/v1/chat/completions' },
    ];
    for (const cfg of cases) {
      const res = await askAiCoach(cfg, { reportText: 'отчёт' }, fetchMock as unknown as typeof fetch);
      expect(res).toEqual({ ok: false, error: 'AI-коуч выключен или не указан ключ' });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('успешный запрос: URL, заголовки, тело (model/temperature/messages) и текст ответа', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: 'Держите RIR 2, объём не меняйте без подтверждения.' } }] }),
    );
    const res = await askAiCoach(
      ENABLED_CFG,
      { reportText: 'Отчёт: ACWR 1.25', summary: 'Готовность 72' },
      fetchMock as unknown as typeof fetch,
    );

    expect(res).toEqual({ ok: true, text: 'Держите RIR 2, объём не меняйте без подтверждения.' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(ENABLED_CFG.endpoint);
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['Authorization']).toBe(`Bearer ${ENABLED_CFG.apiKey}`);
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe(ENABLED_CFG.model);
    expect(body.temperature).toBe(0.3);
    expect(Array.isArray(body.messages)).toBe(true);
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[1].role).toBe('user');
    expect(body.messages[1].content).toContain('ACWR 1.25');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('HTTP 401 и 500 → ошибки «HTTP <status>» без исключений', async () => {
    const fetch401 = vi.fn(async () => new Response('nope', { status: 401 }));
    const r401 = await askAiCoach(ENABLED_CFG, { reportText: 'x' }, fetch401 as unknown as typeof fetch);
    expect(r401).toEqual({ ok: false, error: 'HTTP 401' });

    const fetch500 = vi.fn(async () => new Response('boom', { status: 500 }));
    const r500 = await askAiCoach(ENABLED_CFG, { reportText: 'x' }, fetch500 as unknown as typeof fetch);
    expect(r500).toEqual({ ok: false, error: 'HTTP 500' });
  });

  it('сетевая ошибка (reject) → {ok:false} с сообщением, не бросает', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('Failed to fetch');
    });
    const res = await askAiCoach(ENABLED_CFG, { reportText: 'x' }, fetchMock as unknown as typeof fetch);
    expect(res).toEqual({ ok: false, error: 'Failed to fetch' });
  });

  it('битый JSON ответа и пустой choices → ошибка, не бросает', async () => {
    const badJson = vi.fn(async () => new Response('not-json', { status: 200 }));
    const r1 = await askAiCoach(ENABLED_CFG, { reportText: 'x' }, badJson as unknown as typeof fetch);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error.length).toBeGreaterThan(0);

    const noChoices = vi.fn(async () => jsonResponse({ choices: [] }));
    const r2 = await askAiCoach(ENABLED_CFG, { reportText: 'x' }, noChoices as unknown as typeof fetch);
    expect(r2).toEqual({ ok: false, error: 'Пустой ответ AI-коуча' });

    const emptyContent = vi.fn(async () => jsonResponse({ choices: [{ message: { content: '   ' } }] }));
    const r3 = await askAiCoach(ENABLED_CFG, { reportText: 'x' }, emptyContent as unknown as typeof fetch);
    expect(r3).toEqual({ ok: false, error: 'Пустой ответ AI-коуча' });
  });

  it('таймаут 30 000 мс: абортит fetch-сигнал, резолвит {ok:false} и чистит таймер', async () => {
    vi.useFakeTimers();
    let capturedSignal: AbortSignal | undefined;
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
      });
    });

    let settled = false;
    const pending = askAiCoach(ENABLED_CFG, { reportText: 'x' }, fetchMock as unknown as typeof fetch).finally(() => {
      settled = true;
    });
    try {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(capturedSignal).toBeInstanceOf(AbortSignal);
      expect(capturedSignal?.aborted).toBe(false);
      expect(vi.getTimerCount()).toBe(1);

      await vi.advanceTimersByTimeAsync(AI_COACH_TIMEOUT_MS - 1);
      expect(capturedSignal?.aborted).toBe(false);
      expect(settled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      const res = await pending;
      expect(capturedSignal?.aborted).toBe(true);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.length).toBeGreaterThan(0);
      expect(settled).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ключ не попадает в console при запросе', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const fetchMock = vi.fn(async () => jsonResponse({ choices: [{ message: { content: 'ok' } }] }));
    await askAiCoach(
      { ...ENABLED_CFG, apiKey: 'sk-super-secret' },
      { reportText: 'x' },
      fetchMock as unknown as typeof fetch,
    );
    for (const spy of spies) {
      const calls = spy.mock.calls.flat().map((v) => String(v));
      expect(calls.some((line) => line.includes('sk-super-secret'))).toBe(false);
    }
  });
});
