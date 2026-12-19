/**
 * sync-link-section-extra.test.tsx — W22-D: SyncLinkSection без статического
 * supabase-js (REST link_codes через fetch), честная отвязка (ошибка stopKvSync
 * сохраняет подтверждение и показывает alert), без дублирующей строки статуса,
 * локаль через getLocale().
 */
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const cloud = vi.hoisted(() => {
  let token: string | null = null;
  let state: { status: 'off' | 'idle' | 'syncing' | 'error'; lastSyncAt?: number; error?: string } = { status: 'off' };
  let stopThrows = false;
  let clearFails = false;
  let saveFails = false;
  const initKvSync = vi.fn(async () => state);
  const stopKvSync = vi.fn(() => {
    if (stopThrows) throw new Error('meta write failed');
    if (!clearFails) token = null;
    state = { status: 'off' };
  });
  return {
    initKvSync,
    stopKvSync,
    getToken: () => token,
    setToken: (t: string | null) => {
      token = t;
    },
    getState: () => state,
    setState: (s: typeof state) => {
      state = s;
    },
    setStopThrows: (v: boolean) => {
      stopThrows = v;
    },
    setClearFails: (v: boolean) => {
      clearFails = v;
    },
    setSaveFails: (v: boolean) => {
      saveFails = v;
    },
    saveToken: (t: string) => {
      // Имитируем saveLinkedTgToken: при quota/ошибке хранилища молча ничего не пишет.
      if (saveFails) return;
      if (typeof t === 'string' && t.startsWith('tk_')) token = t;
    },
    reset: () => {
      token = null;
      state = { status: 'off' };
      stopThrows = false;
      clearFails = false;
      saveFails = false;
      initKvSync.mockClear();
      stopKvSync.mockClear();
    },
  };
});

vi.mock('../../../../core/cloud-kv', () => ({
  initKvSync: cloud.initKvSync,
  onKvSyncStatus: (cb: (s: unknown) => void) => {
    cb(cloud.getState());
    return () => {};
  },
  getKvSyncState: () => cloud.getState(),
  getLinkedTgToken: () => cloud.getToken(),
  saveLinkedTgToken: cloud.saveToken,
  stopKvSync: cloud.stopKvSync,
  deriveSyncToken: vi.fn(async (id: string) => `tk_${id}`),
  syncKvNow: vi.fn(async () => 0),
  forcePushAllKv: vi.fn(async () => 0),
  isKvCloudConfigured: () => true,
  isKvSyncEnabled: () => cloud.getState().status !== 'off',
}));

async function renderSection() {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key');
  vi.resetModules();
  const { SyncLinkSection } = await import('../SyncLinkSection');
  render(<SyncLinkSection />);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function validCodeRow(overrides: Record<string, unknown> = {}) {
  return {
    tg_token: 'tk_new',
    expires_at: new Date(Date.now() + 600_000).toISOString(),
    ...overrides,
  };
}

function isClaim(url: string): boolean {
  return url.endsWith('/rest/v1/rpc/claim_link_code');
}

function isRevoke(url: string): boolean {
  return url.endsWith('/rest/v1/rpc/revoke_link_code');
}

async function submitCode(code = '482913') {
  const input = screen.getByLabelText('Код привязки из Telegram') as HTMLInputElement;
  fireEvent.change(input, { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: /Привязать к Telegram/ }));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  cloud.reset();
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  cloud.reset();
  localStorage.clear();
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
});

describe('SyncLinkSection — REST и честная отвязка', () => {
  it('исходник: без статического supabase-js, один statusRow, RPC link_codes, getLocale', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'ProfileScreen_v2', 'SyncLinkSection.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/from\s+['"]@supabase\/supabase-js['"]/);
    expect(src).not.toContain('@supabase/supabase-js');
    expect(src).not.toContain('createClient');
    expect(src).toContain('/rest/v1/link_codes');
    expect(src).toContain('claim_link_code');
    expect(src).toContain('revoke_link_code');
    expect(src).toContain('linkRestError');
    expect((src.match(/style=\{statusRow\}/g) ?? []).length).toBe(1);
    expect(src).not.toContain("toLocaleTimeString('ru-RU'");
    expect(src).toContain('toLocaleTimeString(getLocale()');
    expect(src).toContain('msgBoxError');
  });

  it('миграция 20261220: SELECT-политика снята, погашение/отзыв только через SECURITY DEFINER RPC', () => {
    const mig = fs.readFileSync(
      path.join(process.cwd(), 'supabase', 'migrations', '20261220_link_codes_rls_hardening.sql'),
      'utf8',
    );
    const boot = fs.readFileSync(path.join(process.cwd(), 'supabase', 'bootstrap.sql'), 'utf8');
    for (const sql of [mig, boot]) {
      expect(sql).toContain('drop policy if exists "link_select_by_code"');
      expect(sql).not.toMatch(/create policy "link_select_by_code"/);
      expect(sql).toContain('revoke select, update, delete on table link_codes from anon, authenticated');
      expect(sql).toContain('grant insert on table link_codes to anon, authenticated');
      expect(sql).toContain('function public.claim_link_code(p_code text)');
      expect(sql).toContain('function public.revoke_link_code(p_code text)');
      expect(sql).toContain('security definer');
      expect(sql).toContain('grant execute on function public.claim_link_code(text) to anon, authenticated');
      expect(sql).toContain('grant execute on function public.revoke_link_code(text) to anon, authenticated');
    }
    expect(mig).toContain('for update');
    expect(mig).toContain("current_setting('request.headers', true)::jsonb->>'x-user-token'");
  });

  it('облако активно и не привязано: строка состояния облака не дублируется', async () => {
    cloud.setToken(null);
    cloud.setState({ status: 'idle', lastSyncAt: 0 });
    await renderSection();
    expect(screen.getAllByRole('status')).toHaveLength(1);
    const row = screen.getByRole('status', { name: 'Состояние облака' });
    expect(row.textContent).toContain('ждёт первой синхронизации');
  });

  it('отвязка: ошибка stopKvSync оставляет подтверждение и alert, токен цел; повтор успешен', async () => {
    cloud.setToken('tk_linked');
    cloud.setState({ status: 'idle', lastSyncAt: 0 });
    cloud.setStopThrows(true);
    await renderSection();
    expect(screen.getAllByText(/Привязано/).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Отвязать/ }));
    expect(screen.getByRole('group', { name: 'Подтверждение отвязки' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Отвязать навсегда' }));

    expect(screen.getByRole('group', { name: 'Подтверждение отвязки' })).toBeTruthy();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Не удалось отвязать: meta write failed');
    expect(screen.queryByText(/Отвязано — дальше/)).toBeNull();
    expect(cloud.getToken()).toBe('tk_linked');
    expect(cloud.stopKvSync).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText(/Привязано/).length).toBeGreaterThanOrEqual(1);

    cloud.setStopThrows(false);
    fireEvent.click(screen.getByRole('button', { name: 'Отвязать навсегда' }));
    expect(screen.queryByRole('group', { name: 'Подтверждение отвязки' })).toBeNull();
    expect(cloud.getToken()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(/Отвязано — дальше АПК работает локально/)).toBeTruthy();
  });

  it('привязка кода: один POST rpc/claim_link_code (без прямого SELECT), затем initKvSync', async () => {
    cloud.setToken(null);
    cloud.setState({ status: 'off' });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (!isClaim(url)) throw new Error('unexpected fetch ' + url);
      return jsonResponse([validCodeRow()]);
    });
    vi.stubGlobal('fetch', fetchMock);
    await renderSection();

    const input = screen.getByLabelText('Код привязки из Telegram') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '482913' } });
    fireEvent.click(screen.getByRole('button', { name: /Привязать к Telegram/ }));
    await waitFor(() => expect(screen.getByText(/Привязано — данные ТГ подтягиваются в АПК/)).toBeTruthy());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://test.supabase.co/rest/v1/rpc/claim_link_code');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers.apikey).toBe('test-anon-key');
    expect(headers.Authorization).toBe('Bearer test-anon-key');
    expect(headers['x-user-token']).toBeUndefined();
    expect(JSON.parse(String(init.body))).toEqual({ p_code: '482-913' });

    expect(cloud.getToken()).toBe('tk_new');
    expect(cloud.initKvSync).toHaveBeenCalledWith(expect.any(String), { token: 'tk_new' });
  });

  it('привязка кода: RPC вернул объект (не массив) — тоже принимается', async () => {
    cloud.setToken(null);
    cloud.setState({ status: 'off' });
    const fetchMock = vi.fn(async () => jsonResponse(validCodeRow({ tg_token: 'tk_obj' })));
    vi.stubGlobal('fetch', fetchMock);
    await renderSection();
    await submitCode();
    await waitFor(() => expect(screen.getByText(/Привязано — данные ТГ подтягиваются в АПК/)).toBeTruthy());
    expect(cloud.getToken()).toBe('tk_obj');
  });

  it('telegram: создание кода — POST link_codes с x-user-token владельца', async () => {
    (window as unknown as { Telegram?: unknown }).Telegram = {
      WebApp: { initData: 'query_id=test', initDataUnsafe: { user: { id: 777 } } },
    };
    const fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    await renderSection();

    fireEvent.click(screen.getByRole('button', { name: /Создать код для АПК/ }));
    await waitFor(() => expect(screen.getByText(/Код создан — введите его в АПК/)).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://test.supabase.co/rest/v1/link_codes');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers['x-user-token']).toBe('tk_777');
    expect(headers.apikey).toBe('test-anon-key');
    const body = JSON.parse(String(init.body));
    expect(body.tg_token).toBe('tk_777');
    expect(body.code).toMatch(/^\d{3}-\d{3}$/);
    expect(body.expires_at).toBeTruthy();
  });
});

describe('SyncLinkSection — проверка сохранения токена (storage.errors)', () => {
  it('отвязка: stopKvSync не бросил, но токен остался в хранилище → alert, подтверждение открыто, без «Отвязано»', async () => {
    cloud.setToken('tk_linked');
    cloud.setState({ status: 'idle', lastSyncAt: 0 });
    cloud.setClearFails(true);
    await renderSection();

    fireEvent.click(screen.getByRole('button', { name: /Отвязать/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Отвязать навсегда' }));

    expect(screen.getByRole('group', { name: 'Подтверждение отвязки' })).toBeTruthy();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Не удалось отвязать');
    expect(alert.textContent).toContain('токен привязки остался в хранилище');
    expect(screen.queryByText(/Отвязано — дальше/)).toBeNull();
    expect(cloud.getToken()).toBe('tk_linked');
    expect(cloud.stopKvSync).toHaveBeenCalledTimes(1);

    cloud.setClearFails(false);
    fireEvent.click(screen.getByRole('button', { name: 'Отвязать навсегда' }));
    expect(screen.queryByRole('group', { name: 'Подтверждение отвязки' })).toBeNull();
    expect(cloud.getToken()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(/Отвязано — дальше АПК работает локально/)).toBeTruthy();
  });

  it('привязка: saveLinkedTgToken молча не сохранил токен (quota) → alert, без initKvSync и без успеха', async () => {
    cloud.setToken(null);
    cloud.setState({ status: 'off' });
    cloud.setSaveFails(true);
    const fetchMock = vi.fn(async () => jsonResponse([validCodeRow()]));
    vi.stubGlobal('fetch', fetchMock);
    await renderSection();

    await submitCode();

    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toMatch(/не сохранился/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Привязано — данные ТГ подтягиваются в АПК/)).toBeNull();
    expect(cloud.getToken()).toBeNull();
    expect(cloud.initKvSync).not.toHaveBeenCalled();
  });
});

describe('SyncLinkSection — ошибки RPC без ложного успеха', () => {
  it('claim non-ok с JSON-сообщением PostgREST → alert, токен не сохранён', async () => {
    cloud.setToken(null);
    cloud.setState({ status: 'off' });
    const fetchMock = vi.fn(async () =>
      jsonResponse({ message: 'permission denied for function claim_link_code' }, 403),
    );
    vi.stubGlobal('fetch', fetchMock);
    await renderSection();

    await submitCode();

    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toContain('permission denied for function claim_link_code');
    expect(screen.queryByText(/Привязано — данные ТГ подтягиваются в АПК/)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cloud.getToken()).toBeNull();
    expect(cloud.initKvSync).not.toHaveBeenCalled();
  });

  it('claim non-ok с не-JSON телом (HTML 502) → alert с HTTP-статусом, без падения', async () => {
    cloud.setToken(null);
    cloud.setState({ status: 'off' });
    const fetchMock = vi.fn(
      async () =>
        new Response('<html>Bad Gateway</html>', {
          status: 502,
          headers: { 'Content-Type': 'text/html' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await renderSection();

    await submitCode();

    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toContain('Не получилось: HTTP 502');
    expect(screen.queryByText(/Привязано — данные ТГ подтягиваются в АПК/)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cloud.getToken()).toBeNull();
  });

  it('claim 200 с битым не-JSON телом → понятный alert, без успеха', async () => {
    cloud.setToken(null);
    cloud.setState({ status: 'off' });
    const fetchMock = vi.fn(
      async () =>
        new Response('not-json', {
          status: 200,
          headers: { 'Content-Type': 'text/plain' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await renderSection();

    await submitCode();

    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toContain('сервер вернул некорректный ответ');
    expect(screen.queryByText(/Привязано — данные ТГ подтягиваются в АПК/)).toBeNull();
    expect(cloud.getToken()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('claim пустой ответ (код не найден/использован/истёк) → alert, без успеха', async () => {
    cloud.setToken(null);
    cloud.setState({ status: 'off' });
    const fetchMock = vi.fn(async () => jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);
    await renderSection();

    await submitCode();

    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toContain('Код не найден, уже использован или истёк');
    expect(screen.queryByText(/Привязано — данные ТГ подтягиваются в АПК/)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cloud.getToken()).toBeNull();
  });

  it('claim вернул битый tg_token → alert «Битый код», токен не сохранён', async () => {
    cloud.setToken(null);
    cloud.setState({ status: 'off' });
    const fetchMock = vi.fn(async () => jsonResponse([validCodeRow({ tg_token: 'bad' })]));
    vi.stubGlobal('fetch', fetchMock);
    await renderSection();

    await submitCode();

    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toContain('Битый код');
    expect(screen.queryByText(/Привязано — данные ТГ подтягиваются в АПК/)).toBeNull();
    expect(cloud.getToken()).toBeNull();
    expect(cloud.initKvSync).not.toHaveBeenCalled();
  });

  it('claim 503 HTML → alert, токен не сохранён, initKvSync не вызывается', async () => {
    cloud.setToken(null);
    cloud.setState({ status: 'off' });
    const fetchMock = vi.fn(async () => {
      return new Response('<html>Service Unavailable</html>', {
        status: 503,
        headers: { 'Content-Type': 'text/html' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    await renderSection();

    await submitCode();

    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    const alertText = screen.getByRole('alert').textContent || '';
    expect(alertText).toContain('HTTP 503');
    expect(screen.queryByText(/Привязано — данные ТГ подтягиваются в АПК/)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cloud.getToken()).toBeNull();
    expect(cloud.initKvSync).not.toHaveBeenCalled();
  });

  it('telegram: отзыв кода — POST rpc/revoke_link_code с x-user-token владельца, ошибка 500 не врёт об успехе', async () => {
    (window as unknown as { Telegram?: unknown }).Telegram = {
      WebApp: { initData: 'query_id=test', initDataUnsafe: { user: { id: 777 } } },
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (isRevoke(String(input))) {
        return new Response('<html>Internal Server Error</html>', {
          status: 500,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      if (init?.method === 'POST' && String(input).endsWith('/rest/v1/link_codes')) {
        return new Response(null, { status: 201 });
      }
      throw new Error('unexpected fetch ' + String(input));
    });
    vi.stubGlobal('fetch', fetchMock);
    await renderSection();

    fireEvent.click(screen.getByRole('button', { name: /Создать код для АПК/ }));
    await waitFor(() => expect(screen.getByText(/Код создан — введите его в АПК/)).toBeTruthy());
    const codeEl = screen.getByRole('status', { name: /Код привязки \d{3}-\d{3}/ });
    const createdCode = (codeEl.textContent || '').match(/\d{3}-\d{3}/)?.[0];
    expect(createdCode).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Отозвать/ }));

    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toContain('Не удалось отозвать код: HTTP 500');
    expect(screen.queryByText('Код отозван.')).toBeNull();
    expect(screen.getByRole('status', { name: /Код привязки \d{3}-\d{3}/ })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const revokeCall = (fetchMock.mock.calls as Array<[string, RequestInit]>).find(([u]) => isRevoke(String(u)))!;
    expect(revokeCall[0]).toBe('https://test.supabase.co/rest/v1/rpc/revoke_link_code');
    expect(revokeCall[1].method).toBe('POST');
    expect((revokeCall[1].headers as Record<string, string>)['x-user-token']).toBe('tk_777');
    expect(JSON.parse(String(revokeCall[1].body))).toEqual({ p_code: createdCode });
  });

  it('telegram: успешный отзыв кода — RPC возвращает 1, экран очищает код', async () => {
    (window as unknown as { Telegram?: unknown }).Telegram = {
      WebApp: { initData: 'query_id=test', initDataUnsafe: { user: { id: 777 } } },
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (isRevoke(String(input))) return jsonResponse(1);
      if (init?.method === 'POST' && String(input).endsWith('/rest/v1/link_codes')) {
        return new Response(null, { status: 201 });
      }
      throw new Error('unexpected fetch ' + String(input));
    });
    vi.stubGlobal('fetch', fetchMock);
    await renderSection();

    fireEvent.click(screen.getByRole('button', { name: /Создать код для АПК/ }));
    await waitFor(() => expect(screen.getByText(/Код создан — введите его в АПК/)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Отозвать/ }));
    await waitFor(() => expect(screen.getByText('Код отозван.')).toBeTruthy());
    expect(screen.getByRole('button', { name: /Создать код для АПК/ })).toBeTruthy();
  });
});
