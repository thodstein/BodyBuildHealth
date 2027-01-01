/**
 * ai-coach-byok.test.tsx — D-31: UI-подключение BYOK/Ollama в AiCoachSheet.
 *
 * Замки: сворачиваемая секция «Настройки AI-модели (BYOK)» не дёргает сеть при
 * открытии; «Найти локальный Ollama» работает только по клику (mock fetch) и
 * даёт список моделей чипами; сохранение пишет `he_ai_coach_byok_v1`; вопрос
 * уходит в выбранный провайдер; при ошибке LLM — честный откат на «офлайн-ответ»;
 * ключ показывается только маской и не попадает в текст; ответ модели — только
 * текст без автоматического применения изменений.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AiCoachSheet } from '../AiCoachSheet';
import { AI_COACH_BYOK_KEY } from '../../../../engines/studios/ai-coach-providers';

const REPORT = 'Детерминированный отчёт: ACWR 1.12, готовность 72, PRI 3, объём ×1.0, RIR +0.';
const SUMMARY = 'Сводка: готовность 72';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const openByokSection = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Настройки AI-модели (BYOK)' }));
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('AiCoachSheet — BYOK: провайдеры и настройки', () => {
  it('секция «Настройки AI-модели (BYOK)» сворачиваемая: по умолчанию свёрнута, сеть не дёргается', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);

    const section = document.querySelector('[data-ai-byok]');
    expect(section).toBeTruthy();
    const toggle = screen.getByRole('button', { name: 'Настройки AI-модели (BYOK)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Ollama' })).toBeNull();
    expect(screen.getByText('Не настроено — по умолчанию офлайн-эвристика')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Офлайн-эвристика' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Ollama' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'OpenAI-совместимый' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getAllByText(/Ключ хранится только на этом устройстве/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('Ollama: «Найти локальный Ollama» → модели чипами → выбор → сохранение в he_ai_coach_byok_v1', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'http://localhost:11434/api/tags') {
        return jsonResponse({ models: [{ name: 'qwen2.5' }, { name: 'llama3.2' }] });
      }
      throw new Error(`unexpected ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} summary={SUMMARY} />);

    openByokSection();
    fireEvent.click(screen.getByRole('button', { name: 'Ollama' }));
    expect(screen.getByLabelText('Базовый URL')).toHaveValue('http://localhost:11434');
    expect(screen.getByLabelText('Модель (BYOK)')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Найти локальный Ollama' }));
    const llamaChip = await screen.findByRole('button', { name: 'llama3.2' });
    expect(screen.getByRole('button', { name: 'qwen2.5' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [probeUrl, probeInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(probeUrl).toBe('http://localhost:11434/api/tags');
    expect(probeInit.method).toBe('GET');

    fireEvent.click(llamaChip);
    expect(llamaChip).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Модель (BYOK)')).toHaveValue('llama3.2');

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(screen.getByText('Настройки AI-модели сохранены: Ollama')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(AI_COACH_BYOK_KEY) || '{}')).toEqual({
      kind: 'ollama',
      baseUrl: 'http://localhost:11434',
      model: 'llama3.2',
      apiKey: '',
    });
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('Ollama недоступен → ошибка probe в role="alert", список моделей не показывается', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('down', { status: 500 })),
    );
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);
    openByokSection();
    fireEvent.click(screen.getByRole('button', { name: 'Ollama' }));
    fireEvent.click(screen.getByRole('button', { name: 'Найти локальный Ollama' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('HTTP 500');
    expect(screen.queryByRole('group', { name: 'Модели Ollama' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeDisabled();
  });

  it('OpenAI-совместимый: маска сохранённого ключа, «Проверить соединение» GET /models, «Очистить»', async () => {
    localStorage.setItem(
      AI_COACH_BYOK_KEY,
      JSON.stringify({
        kind: 'openai',
        baseUrl: 'https://api.example.test/v1',
        model: 'gpt-test',
        apiKey: 'sk-secret-abcd',
      }),
    );
    const fetchMock = vi.fn(async () => jsonResponse({ data: [{ id: 'gpt-test' }] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);

    openByokSection();
    expect(screen.getByRole('button', { name: 'OpenAI-совместимый' })).toHaveAttribute('aria-pressed', 'true');
    const keyInput = screen.getByLabelText('API-ключ (BYOK)') as HTMLInputElement;
    expect(keyInput.type).toBe('password');
    expect(keyInput.autocomplete).toBe('off');
    expect(screen.getByText(/Сохранённый ключ: sk-…abcd/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Проверить соединение' }));
    await screen.findByText('Соединение установлено: моделей 1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.test/v1/models');
    expect(init.method).toBe('GET');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer sk-secret-abcd');
    // Полный ключ не выводится открытым текстом (только маска в подсказке/скрытое поле).
    expect(document.body.textContent || '').not.toContain('sk-secret-abcd');

    fireEvent.click(screen.getByRole('button', { name: 'Очистить' }));
    expect(localStorage.getItem(AI_COACH_BYOK_KEY)).toBeNull();
    expect(screen.getByText('Настройки AI-модели очищены')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Офлайн-эвристика' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('BYOK: невалидный URL и пустая модель → ошибка в role="alert", запись не происходит', () => {
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);
    openByokSection();
    fireEvent.click(screen.getByRole('button', { name: 'Ollama' }));
    fireEvent.change(screen.getByLabelText('Базовый URL'), { target: { value: 'http://example.com:11434' } });
    fireEvent.change(screen.getByLabelText('Модель (BYOK)'), { target: { value: 'llama3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/Некорректный базовый URL/);
    expect(localStorage.getItem(AI_COACH_BYOK_KEY)).toBeNull();

    fireEvent.change(screen.getByLabelText('Базовый URL'), { target: { value: 'http://localhost:11434' } });
    fireEvent.change(screen.getByLabelText('Модель (BYOK)'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(screen.getByRole('alert').textContent).toContain('Укажите модель');
    expect(localStorage.getItem(AI_COACH_BYOK_KEY)).toBeNull();
  });

  it('явное сохранение «Офлайн-эвристики» отключает сеть и блокирует «Спросить»', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);
    openByokSection();
    fireEvent.click(screen.getByRole('button', { name: 'Офлайн-эвристика' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(screen.getByText('Настройки AI-модели сохранены: офлайн-эвристика')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(AI_COACH_BYOK_KEY) || '{}')).toEqual({
      kind: 'heuristic',
      baseUrl: '',
      model: '',
      apiKey: '',
    });
    expect(screen.getByText('Офлайн-эвристика (без сети)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('AiCoachSheet — BYOK: вопрос, откат и подтверждение', () => {
  it('вопрос через Ollama: POST /api/chat с вопросом и отчётом; ответ — только текст без автоприменения', async () => {
    localStorage.setItem(
      AI_COACH_BYOK_KEY,
      JSON.stringify({
        kind: 'ollama',
        baseUrl: 'http://localhost:11434',
        model: 'llama3.2',
        apiKey: '',
      }),
    );
    const fetchMock = vi.fn(async () =>
      jsonResponse({ message: { content: 'Предлагаю снизить объём на 10%: примените вручную.' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} summary={SUMMARY} />);

    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeEnabled();
    fireEvent.change(screen.getByLabelText('Вопрос AI-коучу (необязательно)'), {
      target: { value: 'Что скорректировать на этой неделе?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Спросить AI-коуча' }));

    const answer = await screen.findByText('Предлагаю снизить объём на 10%: примените вручную.');
    expect(answer.tagName).toBe('OUTPUT');
    expect(answer.textContent).not.toMatch(/Офлайн-ответ/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:11434/api/chat');
    expect(init.method).toBe('POST');
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe('llama3.2');
    expect(body.stream).toBe(false);
    expect(body.messages).toHaveLength(2);
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[1].content).toContain('Что скорректировать на этой неделе?');
    expect(body.messages[1].content).toContain('ACWR 1.12');
    expect(body.messages[1].content).toContain(SUMMARY);
    expect(screen.getByText('Ответ модели')).toBeInTheDocument();
    // Модель отвечает свободным текстом: действий/кнопки «Применить» нет, это честно показано.
    expect(screen.queryByRole('button', { name: /Применить/i })).toBeNull();
    expect(screen.getByText(/не применяет изменения плана автоматически/i)).toBeInTheDocument();
    expect(screen.getByText(/вносите вручную/i)).toBeInTheDocument();
  });

  it('ошибка LLM (HTTP 500) → откат на офлайн-ответ с пометкой «офлайн-ответ» и причиной', async () => {
    localStorage.setItem(
      AI_COACH_BYOK_KEY,
      JSON.stringify({
        kind: 'openai',
        baseUrl: 'https://api.example.test/v1',
        model: 'gpt-test',
        apiKey: 'sk-secret-abcd',
      }),
    );
    const fetchMock = vi.fn(async () => new Response('boom', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} summary={SUMMARY} />);

    fireEvent.click(screen.getByRole('button', { name: 'Спросить AI-коуча' }));
    await waitFor(() => expect(document.querySelector('output.tstudio-aicoach-output')).toBeTruthy());
    const out = document.querySelector('output.tstudio-aicoach-output') as HTMLElement;
    expect(out.textContent).toContain('Офлайн-ответ');
    expect(out.textContent).toContain('ACWR 1.12');
    expect(out.textContent).toContain(SUMMARY);
    expect(out.textContent).toContain('HTTP 500');
    expect(screen.getByText('Модель недоступна — показан офлайн-ответ')).toBeInTheDocument();
    expect(screen.getByText('Офлайн-ответ')).toBeInTheDocument();
    expect(screen.getByText(/Внешняя модель недоступна/)).toBeInTheDocument();
    // Ключ не утекает в текст ответа/ошибок.
    expect(document.body.textContent || '').not.toContain('sk-secret-abcd');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.test/v1/chat/completions');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer sk-secret-abcd');
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe('gpt-test');
    expect(body.messages[1].content).toContain('ACWR 1.12');
  });

  it('сетевая ошибка LLM → офлайн-ответ, а не пустой экран/исключение', async () => {
    localStorage.setItem(
      AI_COACH_BYOK_KEY,
      JSON.stringify({
        kind: 'ollama',
        baseUrl: 'http://localhost:11434',
        model: 'llama3',
        apiKey: '',
      }),
    );
    const fetchMock = vi.fn(async () => {
      throw new Error('Failed to fetch');
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);

    fireEvent.click(screen.getByRole('button', { name: 'Спросить AI-коуча' }));
    await waitFor(() => expect(document.querySelector('output.tstudio-aicoach-output')).toBeTruthy());
    const out = document.querySelector('output.tstudio-aicoach-output') as HTMLElement;
    expect(out.textContent).toContain('Офлайн-ответ');
    expect(out.textContent).toContain('Ollama недоступен');
    expect(out.textContent).toContain(REPORT);
    expect(screen.getByText(/Внешняя модель недоступна/)).toBeInTheDocument();
    expect(screen.getByText('Модель недоступна — показан офлайн-ответ')).toBeInTheDocument();
  });

  it('закрытие листа во время поиска Ollama не показывает устаревшие модели после повторного открытия', async () => {
    let resolveFetch!: (value: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    const fetchMock = vi.fn(() => pending);
    vi.stubGlobal('fetch', fetchMock);

    const { rerender } = render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);
    openByokSection();
    fireEvent.click(screen.getByRole('button', { name: 'Ollama' }));
    fireEvent.click(screen.getByRole('button', { name: 'Найти локальный Ollama' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    rerender(<AiCoachSheet open={false} onClose={() => {}} reportText={REPORT} />);
    rerender(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);
    openByokSection();
    fireEvent.click(screen.getByRole('button', { name: 'Ollama' }));

    await act(async () => {
      resolveFetch(jsonResponse({ models: [{ name: 'stale-model' }] }));
      await pending;
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(screen.queryByRole('button', { name: 'stale-model' })).toBeNull();
    expect(screen.queryByText(/Локальный Ollama найден/)).toBeNull();
  });
});
