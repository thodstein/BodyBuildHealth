/**
 * studio-ai-coach.test.tsx — X-03: лист AI-коуча (BYOK) и точка входа в хабе.
 *
 * Замки: без ключа «Спросить» заблокирована и fetch не вызывается;
 * «Показать детерминированный отчёт» работает офлайн; сохранение/сброс пишут
 * `he_ai_coach_v1`; успешный ответ показывается в <output>, ошибка — в Note;
 * ключ вводится только в password-поле; из хаба лист открывается.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AiCoachSheet } from '../AiCoachSheet';
import { UnifiedIntelligenceHub } from '../UnifiedIntelligenceHub';
import {
  AI_COACH_DEFAULT_ENDPOINT,
  AI_COACH_KEY,
  readAiCoachConfig,
} from '../../../../engines/studios/ai-coach.engine';

const REPORT = 'Детерминированный отчёт: ACWR 1.12, готовность 72, PRI 3, объём ×1.0, RIR +0.';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AiCoachSheet — настройки, детерминированный отчёт, запрос', () => {
  it('без ключа: «Спросить» disabled, fetch не вызывается, детерминированный отчёт показывается офлайн', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);

    const toggle = screen.getByRole('button', { name: 'AI-коуч выключен' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeDisabled();
    expect(screen.getByText(/Ключ хранится только на этом устройстве/)).toBeInTheDocument();
    expect(screen.getByText(/AI ничего не меняет в плане и не заменяет врача/)).toBeInTheDocument();
    expect(
      screen.getByText(
        'OpenAI-совместимый адрес: https://…; для локального LM Studio/Ollama в браузере допустим http://localhost:… / адрес локальной сети',
      ),
    ).toBeInTheDocument();
    // Поле ключа скрыто и без автозаполнения.
    const keyInput = screen.getByLabelText('API-ключ') as HTMLInputElement;
    expect(keyInput.type).toBe('password');
    expect(keyInput.autocomplete).toBe('off');
    // Сам отчёт до нажатия не показан.
    expect(document.querySelector('pre.tstudio-aicoach-report')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Показать детерминированный отчёт' }));
    const pre = document.querySelector('pre.tstudio-aicoach-report');
    expect(pre?.textContent).toBe(REPORT);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('тумблер + сохранение пишут he_ai_coach_v1 и включают «Спросить»', () => {
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);

    fireEvent.click(screen.getByRole('button', { name: 'AI-коуч выключен' }));
    const toggle = screen.getByRole('button', { name: 'AI-коуч включён' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');

    fireEvent.change(screen.getByLabelText('Endpoint (URL API)'), {
      target: { value: 'https://api.example.test/v1/chat/completions' },
    });
    fireEvent.change(screen.getByLabelText('Модель'), { target: { value: 'gpt-test' } });
    fireEvent.change(screen.getByLabelText('API-ключ'), { target: { value: '  sk-ui-secret  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить настройки' }));

    expect(screen.getByText('Настройки сохранены')).toBeInTheDocument();
    const saved = JSON.parse(localStorage.getItem(AI_COACH_KEY) || '{}');
    expect(saved).toEqual({
      enabled: true,
      endpoint: 'https://api.example.test/v1/chat/completions',
      model: 'gpt-test',
      apiKey: 'sk-ui-secret',
    });
    expect(readAiCoachConfig()).toEqual(saved);
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeEnabled();
  });

  it('с сохранённой конфигурацией и мок-fetch показывает ответ в <output>', async () => {
    localStorage.setItem(
      AI_COACH_KEY,
      JSON.stringify({
        enabled: true,
        endpoint: 'https://api.example.test/v1/chat/completions',
        model: 'gpt-test',
        apiKey: 'sk-ui',
      }),
    );
    const fetchMock = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: 'Совет коуча: держите RIR 2.' } }] }),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} summary="Сводка: готовность 72" />);

    expect(screen.getByRole('button', { name: 'AI-коуч включён' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Спросить AI-коуча' }));

    const answer = await screen.findByText('Совет коуча: держите RIR 2.');
    expect(answer.tagName).toBe('OUTPUT');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.test/v1/chat/completions');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer sk-ui');
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe('gpt-test');
    expect(body.temperature).toBe(0.3);
    expect(body.messages[1].content).toContain('ACWR 1.12');
    expect(body.messages[1].content).toContain('Сводка: готовность 72');
  });

  it('HTTP-ошибка показывается в Note внутри role="alert" и не роняет лист', async () => {
    localStorage.setItem(
      AI_COACH_KEY,
      JSON.stringify({ enabled: true, endpoint: 'https://api.example.test/v1/chat/completions', apiKey: 'sk-ui' }),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 401 })),
    );
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);

    fireEvent.click(screen.getByRole('button', { name: 'Спросить AI-коуча' }));
    const err = await screen.findByText('HTTP 401');
    expect(err.closest('.tstudio-note')).toBeTruthy();
    const alert = err.closest('[role="alert"]');
    expect(alert).toBeTruthy();
    expect(alert?.textContent).toContain('HTTP 401');
    expect(document.querySelector('output.tstudio-aicoach-output')).toBeNull();
  });

  it('сохранение с невалидным endpoint: ошибка в role="alert", запись не происходит', () => {
    localStorage.setItem(
      AI_COACH_KEY,
      JSON.stringify({
        enabled: true,
        endpoint: 'http://localhost:11434/v1/chat/completions',
        model: 'llama3',
        apiKey: 'sk-local',
      }),
    );
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);

    fireEvent.change(screen.getByLabelText('Endpoint (URL API)'), {
      target: { value: 'http//localhost:11434/v1/chat/completions' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить настройки' }));

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/Некорректный endpoint/);
    expect(screen.queryByText('Настройки сохранены')).toBeNull();
    const persisted = JSON.parse(localStorage.getItem(AI_COACH_KEY) || '{}');
    expect(persisted.endpoint).toBe('http://localhost:11434/v1/chat/completions');
    expect(persisted.endpoint).not.toBe(AI_COACH_DEFAULT_ENDPOINT);
    expect(readAiCoachConfig().endpoint).toBe('http://localhost:11434/v1/chat/completions');
  });

  it('сохранение валидного endpoint с пробелами и пустого: поля показывают реально сохранённое', () => {
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);
    const endpointInput = screen.getByLabelText('Endpoint (URL API)') as HTMLInputElement;

    fireEvent.change(endpointInput, { target: { value: '  https://api.example.test/v1/chat/completions  ' } });
    fireEvent.change(screen.getByLabelText('API-ключ'), { target: { value: 'sk-ui' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить настройки' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Настройки сохранены')).toBeInTheDocument();
    expect(endpointInput.value).toBe('https://api.example.test/v1/chat/completions');
    expect(readAiCoachConfig().endpoint).toBe('https://api.example.test/v1/chat/completions');

    // Пустой endpoint — «не настроено» (''), а не подмена на OpenAI.
    fireEvent.change(endpointInput, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить настройки' }));
    expect(endpointInput.value).toBe('');
    const persisted = JSON.parse(localStorage.getItem(AI_COACH_KEY) || '{}');
    expect(persisted.endpoint).toBe('');
    expect(readAiCoachConfig().endpoint).toBe('');
    expect(readAiCoachConfig().endpoint).not.toBe(AI_COACH_DEFAULT_ENDPOINT);
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeDisabled();
  });

  it('в нативном WebView подсказка честно говорит только про https', () => {
    (window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);
    expect(
      screen.getByText(
        'В приложении доступны только https-адреса (WebView блокирует http). Локальный Ollama/LM Studio — из браузерной версии или через https-прокси.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/для локального LM Studio\/Ollama в браузере допустим/)).toBeNull();
  });

  it('закрытие листа во время запроса и повторное открытие не показывают устаревший ответ', async () => {
    localStorage.setItem(
      AI_COACH_KEY,
      JSON.stringify({
        enabled: true,
        endpoint: 'https://api.example.test/v1/chat/completions',
        model: 'gpt-test',
        apiKey: 'sk-ui',
      }),
    );
    let resolveFetch!: (value: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    const fetchMock = vi.fn(() => pending);
    vi.stubGlobal('fetch', fetchMock);

    const { rerender } = render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);
    fireEvent.click(screen.getByRole('button', { name: 'Спросить AI-коуча' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Спрашиваю…' })).toBeInTheDocument();

    rerender(<AiCoachSheet open={false} onClose={() => {}} reportText={REPORT} />);
    rerender(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeEnabled();

    // Промис старого запроса резолвится уже после повторного открытия.
    await act(async () => {
      resolveFetch(jsonResponse({ choices: [{ message: { content: 'Устаревший ответ' } }] }));
      await pending;
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(screen.queryByText('Устаревший ответ')).toBeNull();
    expect(document.querySelector('output.tstudio-aicoach-output')).toBeNull();
    expect(screen.queryByText('Ответ получен')).toBeNull();
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Спрашиваю…' })).toBeNull();
  });

  it('«Сбросить» очищает ключ/настройки и снова блокирует запрос', () => {
    localStorage.setItem(
      AI_COACH_KEY,
      JSON.stringify({ enabled: true, endpoint: 'https://api.example.test/v1/chat/completions', apiKey: 'sk-ui' }),
    );
    render(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);

    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить' }));

    expect(localStorage.getItem(AI_COACH_KEY)).toBeNull();
    expect(screen.getByText('Настройки сброшены')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'AI-коуч выключен' })).toHaveAttribute('aria-pressed', 'false');
    expect((screen.getByLabelText('API-ключ') as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeDisabled();
  });

  it('повторное открытие листа подхватывает актуальные настройки из localStorage', async () => {
    const { rerender } = render(<AiCoachSheet open={false} onClose={() => {}} reportText={REPORT} />);
    localStorage.setItem(
      AI_COACH_KEY,
      JSON.stringify({
        enabled: true,
        endpoint: 'http://localhost:11434/v1/chat/completions',
        model: 'llama3',
        apiKey: 'sk-local',
      }),
    );
    rerender(<AiCoachSheet open onClose={() => {}} reportText={REPORT} />);
    await waitFor(() => {
      expect((screen.getByLabelText('Endpoint (URL API)') as HTMLInputElement).value).toBe(
        'http://localhost:11434/v1/chat/completions',
      );
    });
    expect(screen.getByRole('button', { name: 'AI-коуч включён' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('UnifiedIntelligenceHub — точка входа AI-коуча', () => {
  it('карточка «AI-коуч (BYOK) · опционально» открывает лист с детерминированным отчётом', () => {
    render(<UnifiedIntelligenceHub />);
    const entry = screen.getByRole('button', { name: /AI-коуч \(BYOK\)/ });
    fireEvent.click(entry);

    expect(screen.getByRole('dialog', { name: 'AI-коуч (BYOK, опционально)' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Показать детерминированный отчёт' }));
    const pre = document.querySelector('pre.tstudio-aicoach-report');
    expect(pre).toBeTruthy();
    expect((pre?.textContent || '').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Спросить AI-коуча' })).toBeDisabled();
  });
});
