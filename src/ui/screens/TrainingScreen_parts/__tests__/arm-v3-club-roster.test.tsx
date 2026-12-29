/**
 * arm-v3-club-roster.test.tsx — P2-2 (локальный контур): карточка «Клуб и состав (локально)».
 * Проверяет: добавление/роль/редактирование/удаление, привязку к атлету коуч-воркспейса,
 * экспорт JSON/CSV/текст, импорт со слиянием, ошибки, EN-режим без кириллицы, монтаж в Pro → Тренер.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ArmClubRosterCard } from '../arm-club-roster-card';
import { ArmPlannerV2 } from '../arm-planner-v2';
import { setLocale } from '../../../../data/interactions-labels';
import { clearArmLang, setArmLang } from '../../../../data/arm-i18n';
import {
  ARM_CLUB_ROSTER_KEY,
  addArmClubMember,
  emptyArmClubRoster,
  exportArmClubRosterJson,
  setArmClubName,
} from '../../../../engines/arm/arm-club-roster.engine';
import {
  addArmCoachAthlete,
  emptyArmCoachWorkspace,
  saveArmCoachWorkspace,
} from '../../../../engines/arm/arm-coach-workspace.engine';
import { clearLinkedTgToken, saveLinkedTgToken } from '../../../../core/cloud-kv';

const saveTextFileApkMock = vi.fn(async () => 'saved');
const saveCsvApkMock = vi.fn(async () => 'saved');
const copyOrShareTextMock = vi.fn(async () => 'copied');

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...orig,
    saveTextFileApk: (...args: unknown[]) => saveTextFileApkMock(...(args as [])),
    saveCsvApk: (...args: unknown[]) => saveCsvApkMock(...(args as [])),
    copyOrShareText: (...args: unknown[]) => copyOrShareTextMock(...(args as [])),
    shareOutcomeLabel: (o: string, locale: string = 'ru') =>
      locale === 'en'
        ? o === 'saved'
          ? '💾 Saved'
          : o === 'copied'
            ? '📋 Copied'
            : '⚠ Failed'
        : o === 'saved'
          ? '💾 Сохранено'
          : o === 'copied'
            ? '📋 Скопировано'
            : '⚠ Не удалось',
  };
});

const CYRILLIC = /[А-Яа-яЁё]/;
const NOW = '2026-12-28T08:00:00.000Z';

function input(container: HTMLElement, label: string): HTMLInputElement {
  return container.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
}

function addMember(container: HTMLElement, name: string, role?: string) {
  fireEvent.change(input(container, 'Имя участника'), { target: { value: name } });
  if (role) {
    const chip = container.querySelector(`[data-arm="v3-club-add-role"][data-role="${role}"]`) as HTMLButtonElement;
    fireEvent.click(chip);
  }
  fireEvent.click(container.querySelector('[data-arm="v3-club-add"]')!);
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  clearArmLang();
  setLocale('ru');
  saveTextFileApkMock.mockClear();
  saveCsvApkMock.mockClear();
  copyOrShareTextMock.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  clearLinkedTgToken();
  clearArmLang();
  setLocale('ru');
  cleanup();
});

const RPC_URL_BASE = 'https://x.supabase.co/rest/v1/rpc/';

function rpcResponse(body: unknown, status = 200): Response {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => JSON.parse(text),
  } as unknown as Response;
}

function installClubFetch(routes: Record<string, unknown>) {
  const calls: Array<{ fn: string; url: string; headers: Record<string, string>; body: any }> = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const raw = String(url);
    const rpc = raw.startsWith(RPC_URL_BASE) ? raw.slice(RPC_URL_BASE.length) : raw;
    const headers = (init?.headers || {}) as Record<string, string>;
    let body: any = {};
    try {
      body = JSON.parse(String(init?.body ?? '{}'));
    } catch {
      body = {};
    }
    calls.push({ fn: rpc, url: raw, headers, body });
    const route = routes[rpc];
    if (route === undefined) return rpcResponse({ message: `unexpected rpc ${rpc}` }, 404);
    if (typeof route === 'function') return (route as (b: any) => Response)(body);
    return rpcResponse(route);
  });
  vi.stubGlobal('fetch', fn);
  return { calls, fn };
}

describe('ArmClubRosterCard: RU', () => {
  it('дисклеймер, пустое состояние и добавление участника с ролью', () => {
    const { container } = render(<ArmClubRosterCard />);
    expect(container.querySelector('[data-arm="v3-club-roster"]')).toBeTruthy();
    const disclaimer = container.querySelector('[data-arm="v3-club-roster-disclaimer"]')?.textContent || '';
    expect(disclaimer).toMatch(/локальные метки/i);
    expect(disclaimer).toMatch(/не контроль доступа|НЕ контроль доступа/i);
    expect(disclaimer).toMatch(/внешний блокер/i);
    expect(container.textContent).toContain('Участников пока нет');

    addMember(container, 'Иван', 'coach');
    const rows = container.querySelectorAll('[data-arm="v3-club-member"]');
    expect(rows.length).toBe(1);
    expect(rows[0].textContent).toContain('Иван');
    expect(rows[0].querySelector('[data-arm="v3-club-member-role"]')?.textContent).toBe('тренер');
    expect(rows[0].querySelector('[data-arm="v3-club-role"][data-role="coach"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
    const stored = JSON.parse(localStorage.getItem(ARM_CLUB_ROSTER_KEY)!);
    expect(stored.members).toHaveLength(1);
    expect(stored.members[0]).toMatchObject({ name: 'Иван', role: 'coach' });
    expect(container.querySelector('[data-arm="v3-club-counts"]')?.textContent).toContain('тренер: 1');
    // имя очищено после добавления
    expect(input(container, 'Имя участника').value).toBe('');
  });

  it('пустое имя → ошибка без добавления; смена роли, редактирование и удаление', () => {
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-add"]')!);
    expect(container.textContent).toContain('Укажите имя участника.');
    expect(container.querySelectorAll('[data-arm="v3-club-member"]').length).toBe(0);

    addMember(container, 'Пётр');
    // смена роли кликом по чипу в строке
    fireEvent.click(container.querySelector('[data-arm="v3-club-role"][data-role="viewer"]')!);
    expect(container.querySelector('[data-arm="v3-club-member-role"]')?.textContent).toBe('наблюдатель');
    expect(JSON.parse(localStorage.getItem(ARM_CLUB_ROSTER_KEY)!).members[0].role).toBe('viewer');

    // редактирование имени и заметки
    fireEvent.click(container.querySelector('[data-arm="v3-club-member-edit"]')!);
    const editName = container.querySelector('input[aria-label="Имя участника (редактирование)"]') as HTMLInputElement;
    fireEvent.change(editName, { target: { value: 'Пётр Иванов' } });
    const editNote = container.querySelector(
      'input[aria-label="Заметка участника (редактирование)"]',
    ) as HTMLInputElement;
    fireEvent.change(editNote, { target: { value: 'Hook, правая' } });
    fireEvent.click(container.querySelector('[data-arm="v3-club-member-save"]')!);
    expect(container.querySelector('[data-arm="v3-club-member"]')?.textContent).toContain('Пётр Иванов');
    expect(container.querySelector('[data-arm="v3-club-member"]')?.textContent).toContain('Hook, правая');
    expect(JSON.parse(localStorage.getItem(ARM_CLUB_ROSTER_KEY)!).members[0].note).toBe('Hook, правая');

    // удаление
    fireEvent.click(container.querySelector('[data-arm="v3-club-member-remove"]')!);
    expect(container.querySelectorAll('[data-arm="v3-club-member"]').length).toBe(0);
    expect(JSON.parse(localStorage.getItem(ARM_CLUB_ROSTER_KEY)!).members).toHaveLength(0);
  });

  it('ошибка сохранения при переименовании клуба показывается, а не проглатывается', () => {
    const { container } = render(<ArmClubRosterCard />);
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      fireEvent.change(input(container, 'Название клуба'), { target: { value: 'Зал' } });
    } finally {
      spy.mockRestore();
    }
    expect(container.textContent).toContain('Не удалось сохранить состав клуба');
  });

  it('новый атлет коуч-воркспейса появляется в чипах без перемонтирования карточки', () => {
    const { container } = render(<ArmClubRosterCard />);
    expect(container.querySelectorAll('[data-arm="v3-club-add-athlete"]').length).toBe(0);
    const ws = addArmCoachAthlete(emptyArmCoachWorkspace(), { name: 'Новый атлет' }, NOW).workspace;
    saveArmCoachWorkspace(ws);
    // любой ввод в форму вызывает ререндер (карточка перечитывает воркспейс)
    fireEvent.change(input(container, 'Имя участника'), { target: { value: 'X' } });
    const chip = Array.from(container.querySelectorAll('[data-arm="v3-club-add-athlete"]')).find(
      (b) => b.textContent === 'Новый атлет',
    );
    expect(chip).toBeTruthy();
  });

  it('привязка к атлету локального коуч-воркспейса', () => {
    const ws = addArmCoachAthlete(emptyArmCoachWorkspace(), { name: 'Иван' }, NOW).workspace;
    saveArmCoachWorkspace(ws);
    const { container } = render(<ArmClubRosterCard />);
    const athleteChip = Array.from(container.querySelectorAll('[data-arm="v3-club-add-athlete"]')).find(
      (b) => b.textContent === 'Иван',
    ) as HTMLButtonElement;
    expect(athleteChip).toBeTruthy();
    fireEvent.change(input(container, 'Имя участника'), { target: { value: 'Тренер Иван' } });
    fireEvent.click(athleteChip);
    fireEvent.click(container.querySelector('[data-arm="v3-club-add"]')!);
    expect(container.querySelector('[data-arm="v3-club-member-athlete"]')?.textContent).toContain('Иван');
    const stored = JSON.parse(localStorage.getItem(ARM_CLUB_ROSTER_KEY)!);
    expect(stored.members[0].athleteId).toBe(ws.athletes[0].id);
  });

  it('экспорт JSON/CSV, «поделиться списком» и импорт со слиянием', async () => {
    const { container } = render(<ArmClubRosterCard />);
    addMember(container, 'Иван', 'coach');
    await waitFor(() => expect(saveTextFileApkMock).not.toHaveBeenCalled());

    fireEvent.click(container.querySelector('[data-arm="v3-club-export-json"]')!);
    await waitFor(() => expect(saveTextFileApkMock).toHaveBeenCalledTimes(1));
    const [jsonName, jsonText, jsonMime] = saveTextFileApkMock.mock.calls[0] as unknown as [string, string, string];
    expect(jsonName).toMatch(/^arm-club-roster-\d{4}-\d{2}-\d{2}\.json$/);
    expect(jsonMime).toBe('application/json');
    expect(JSON.parse(jsonText)).toMatchObject({ format: 'arm-club-roster', version: 1 });

    fireEvent.click(container.querySelector('[data-arm="v3-club-export-csv"]')!);
    await waitFor(() => expect(saveCsvApkMock).toHaveBeenCalledTimes(1));
    const [csvName, csvText] = saveCsvApkMock.mock.calls[0] as unknown as [string, string];
    expect(csvName).toMatch(/^arm-club-roster-\d{4}-\d{2}-\d{2}$/);
    expect(csvText).toContain('name,role,athleteId,note,updatedAt');
    expect(csvText).toContain('Иван');

    fireEvent.click(container.querySelector('[data-arm="v3-club-share-text"]')!);
    await waitFor(() => expect(copyOrShareTextMock).toHaveBeenCalledTimes(1));
    const [shareText] = copyOrShareTextMock.mock.calls[0] as unknown as [string];
    expect(shareText).toContain('Иван');
    expect(shareText).toContain('тренер');

    // импорт JSON с другим участником → слияние (локальный Иван остаётся)
    let remote = emptyArmClubRoster();
    remote = setArmClubName(remote, 'Зал «Плечо»');
    // имя латиницей — чтобы id (mem_guest) не совпал с id локального «Иван» (mem_member)
    const added = addArmClubMember(remote, { name: 'Guest', role: 'athlete' }, NOW);
    remote = added.roster;
    const ta = container.querySelector('textarea[aria-label="JSON состава клуба"]') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: exportArmClubRosterJson(remote) } });
    fireEvent.click(container.querySelector('[data-arm="v3-club-import"]')!);
    const names = Array.from(container.querySelectorAll('[data-arm="v3-club-member"]')).map((r) => r.textContent || '');
    expect(names.some((n) => n.includes('Иван'))).toBe(true);
    expect(names.some((n) => n.includes('Guest'))).toBe(true);
    expect(JSON.parse(localStorage.getItem(ARM_CLUB_ROSTER_KEY)!).clubName).toBe('Зал «Плечо»');
    expect((container.querySelector('[data-arm="v3-club-import"]') as HTMLButtonElement).disabled).toBe(true);

    // битый JSON → ошибка, состав не меняется
    fireEvent.change(ta, { target: { value: '{oops' } });
    fireEvent.click(container.querySelector('[data-arm="v3-club-import"]')!);
    expect(container.textContent).toContain('Некорректный JSON состава клуба.');
    expect(JSON.parse(localStorage.getItem(ARM_CLUB_ROSTER_KEY)!).members).toHaveLength(2);
  });
});

describe('ArmClubRosterCard: EN и монтаж в Pro → Тренер', () => {
  it('EN: вся карточка без кириллицы, добавление и роли на английском', () => {
    setLocale('en');
    const { container } = render(<ArmClubRosterCard />);
    expect(container.textContent).not.toMatch(CYRILLIC);
    expect(container.textContent).toContain('Club and roster (local)');
    expect(container.querySelector('[data-arm="v3-club-roster-disclaimer"]')?.textContent).toMatch(
      /not access control/i,
    );
    fireEvent.change(input(container, 'Member name'), { target: { value: 'Alex' } });
    fireEvent.click(container.querySelector('[data-arm="v3-club-add-role"][data-role="owner"]')!);
    fireEvent.click(container.querySelector('[data-arm="v3-club-add"]')!);
    expect(container.querySelector('[data-arm="v3-club-member"]')?.textContent).toContain('Alex');
    expect(container.querySelector('[data-arm="v3-club-member-role"]')?.textContent).toBe('owner');
    expect(container.textContent).not.toMatch(CYRILLIC);
  });

  it('Pro → Тренер: карточки коуч-воркспейса и клуба смонтированы вместе', () => {
    const { container } = render(<ArmPlannerV2 />);
    const modeBtns = container.querySelectorAll('[data-arm="v2-mode-switch"] button');
    fireEvent.click(modeBtns[2]);
    fireEvent.click(container.querySelector('[data-arm="v2-path-data"]')!);
    expect(container.querySelector('[data-arm="v2-pro"]')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Тренер' }));
    expect(container.querySelector('[data-arm="v3-coach-workspace"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="v3-club-roster"]')).toBeTruthy();
  });
});

describe('ArmClubRosterCard: серверный клуб (Supabase RPC)', () => {
  const TOKEN = 'tk_' + 'a'.repeat(48);

  it('без токена синхронизации: честное уведомление v3-club-server-unavailable, локальный состав работает', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const { container } = render(<ArmClubRosterCard />);
    const server = container.querySelector('[data-arm="v3-club-server"]');
    expect(server).toBeTruthy();
    const unavailable = container.querySelector('[data-arm="v3-club-server-unavailable"]');
    expect(unavailable).toBeTruthy();
    expect(unavailable?.textContent).toContain('Облачный клуб недоступен');
    expect(server?.querySelector('[data-arm="v3-club-server-create"]')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    addMember(container, 'Иван');
    expect(container.querySelectorAll('[data-arm="v3-club-member"]').length).toBe(1);
  });

  it('RU: создать клуб → участники → роль → удалить → приглашение → принять → выйти', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
    saveLinkedTgToken(TOKEN);
    const membersRows = [
      {
        club_id: 'forearm-lab',
        member_id: 'm-owner',
        role: 'owner',
        display_name: 'Иван',
        joined_at: '2026-12-28T10:00:00Z',
        is_self: true,
        caller_role: 'owner',
      },
      {
        club_id: 'forearm-lab',
        member_id: 'm-2',
        role: 'athlete',
        display_name: 'Пётр',
        joined_at: '2026-12-28T10:05:00Z',
        is_self: false,
        caller_role: 'owner',
      },
    ];
    const { calls } = installClubFetch({
      arm_club_create: [{ club_id: 'forearm-lab', member_id: 'm-owner', role: 'owner' }],
      arm_club_members_list: membersRows,
      arm_club_invites_list: [],
      arm_club_invite_create: [{ code: 'INV-123', expires_at: '2027-01-01T00:00:00Z' }],
      arm_club_invite_revoke: true,
      arm_club_accept_invite: [{ club_id: 'forearm-lab', member_id: 'm-3', role: 'athlete', display_name: 'Новый' }],
      arm_club_member_set_role: true,
      arm_club_member_remove: true,
      arm_club_leave: 1,
    });
    const { container } = render(<ArmClubRosterCard />);
    expect(container.querySelector('[data-arm="v3-club-server-unavailable"]')).toBeNull();

    const clubInput = container.querySelector('input[aria-label="ID клуба (латиница, цифры, -_)"]') as HTMLInputElement;
    const nameInput = container.querySelector('input[aria-label="Название клуба на сервере"]') as HTMLInputElement;
    expect(clubInput).toBeTruthy();
    expect(nameInput).toBeTruthy();
    fireEvent.change(clubInput, { target: { value: 'forearm-lab' } });
    fireEvent.change(nameInput, { target: { value: 'Forearm Lab' } });
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-create"]')!);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-member"]').length).toBe(2));
    expect(calls[0].fn).toBe('arm_club_create');
    expect(calls[0].url).toBe(`${RPC_URL_BASE}arm_club_create`);
    expect(calls[0].body).toEqual({ p_club_id: 'forearm-lab', p_display_name: 'Forearm Lab' });
    expect(calls[0].headers['x-user-token']).toBe(TOKEN);
    expect(calls[0].headers.apikey).toBe('anon-key');
    expect(calls[1].fn).toBe('arm_club_members_list');

    // owner-строка (своя): нет смены роли/удаления, есть переименование себя
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-arm="v3-club-server-member"]'));
    const ownerRow = rows.find((r) => r.getAttribute('data-member-id') === 'm-owner')!;
    const athleteRow = rows.find((r) => r.getAttribute('data-member-id') === 'm-2')!;
    expect(ownerRow.textContent).toContain('владелец');
    expect(ownerRow.textContent).toContain('Иван');
    expect(ownerRow.getAttribute('data-self')).toBe('true');
    expect(ownerRow.querySelector('[data-arm="v3-club-server-member-remove"]')).toBeNull();
    expect(ownerRow.querySelector('[data-arm="v3-club-server-member-set-role"]')).toBeNull();
    expect(ownerRow.querySelector('[data-arm="v3-club-server-rename-open"]')).toBeTruthy();

    // смена роли
    const coachChip = athleteRow.querySelector(
      '[data-arm="v3-club-server-member-set-role"][data-role="coach"]',
    ) as HTMLButtonElement;
    expect(coachChip.disabled).toBe(false);
    fireEvent.click(coachChip);
    await waitFor(() => expect(calls.some((c) => c.fn === 'arm_club_member_set_role')).toBe(true));
    expect(calls.find((c) => c.fn === 'arm_club_member_set_role')!.body).toEqual({
      p_member_id: 'm-2',
      p_role: 'coach',
    });
    await waitFor(() => {
      const row = container.querySelector('[data-arm="v3-club-server-member"][data-member-id="m-2"]');
      expect(row?.textContent).toContain('тренер');
    });

    // удаление
    const removeBtn = container.querySelector(
      '[data-arm="v3-club-server-member"][data-member-id="m-2"] [data-arm="v3-club-server-member-remove"]',
    ) as HTMLButtonElement;
    fireEvent.click(removeBtn);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-member"]').length).toBe(1));
    expect(calls.find((c) => c.fn === 'arm_club_member_remove')!.body).toEqual({ p_member_id: 'm-2' });

    // приглашение
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-invite-role"][data-role="coach"]')!);
    const ttl = container.querySelector('input[aria-label="Срок приглашения, часы (1–168)"]') as HTMLInputElement;
    fireEvent.change(ttl, { target: { value: '48' } });
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-invite-create"]')!);
    await waitFor(() =>
      expect(container.querySelector('[data-arm="v3-club-server-invite-code"]')?.textContent).toBe('INV-123'),
    );
    expect(calls.find((c) => c.fn === 'arm_club_invite_create')!.body).toEqual({
      p_club_id: 'forearm-lab',
      p_role: 'coach',
      p_ttl_hours: 48,
    });
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-invite-copy"]')!);
    await waitFor(() => expect(copyOrShareTextMock).toHaveBeenCalledWith('INV-123', 'Код приглашения'));
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-invite-revoke"]')!);
    await waitFor(() => expect(container.querySelector('[data-arm="v3-club-server-invite-code"]')).toBeNull());
    expect(calls.find((c) => c.fn === 'arm_club_invite_revoke')!.body).toEqual({ p_code: 'INV-123' });

    // принять приглашение
    const acceptInput = container.querySelector('input[aria-label="Код приглашения"]') as HTMLInputElement;
    fireEvent.change(acceptInput, { target: { value: 'INV-999' } });
    const listsBefore = calls.filter((c) => c.fn === 'arm_club_members_list').length;
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-accept"]')!);
    await waitFor(() => expect(calls.filter((c) => c.fn === 'arm_club_members_list').length).toBe(listsBefore + 1));
    expect(calls.find((c) => c.fn === 'arm_club_accept_invite')!.body).toEqual({ p_code: 'INV-999' });

    // выйти
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-leave"]')!);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-member"]').length).toBe(0));
    expect(calls.some((c) => c.fn === 'arm_club_leave')).toBe(true);
    expect(container.querySelector('[data-arm="v3-club-server"]')?.textContent).toContain('Вы вышли из клуба');
  });

  it('EN: серверная секция без кириллицы, обновление участников', async () => {
    setLocale('en');
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
    saveLinkedTgToken(TOKEN);
    installClubFetch({
      arm_club_members_list: [
        {
          club_id: 'forearm-lab',
          member_id: 'm-owner',
          role: 'owner',
          display_name: 'Alex',
          joined_at: '2026-12-28T10:00:00Z',
          is_self: true,
          caller_role: 'owner',
        },
      ],
      arm_club_invites_list: [],
    });
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-refresh"]')!);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-member"]').length).toBe(1));
    const server = container.querySelector('[data-arm="v3-club-server"]')!;
    expect(server.textContent).toContain('Server club (Supabase)');
    expect(server.textContent).not.toMatch(CYRILLIC);
    expect(container.querySelector('input[aria-label="Club ID (latin letters, digits, -_)"]')).toBeTruthy();
    expect(container.querySelector('input[aria-label="Invite code"]')).toBeTruthy();
    expect(container.textContent).not.toMatch(CYRILLIC);
  });

  it('ошибки сервера показываются человекочитаемо (invalid token, forbidden)', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
    saveLinkedTgToken(TOKEN);
    installClubFetch({
      arm_club_members_list: () => rpcResponse({ message: 'invalid caller token' }, 401),
      arm_club_leave: () => rpcResponse({ message: 'forbidden' }, 403),
    });
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-refresh"]')!);
    await waitFor(() =>
      expect(container.querySelector('[data-arm="v3-club-server"]')?.textContent).toContain(
        'Токен синхронизации недействителен.',
      ),
    );
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-leave"]')!);
    await waitFor(() =>
      expect(container.querySelector('[data-arm="v3-club-server"]')?.textContent).toContain(
        'Недостаточно прав для этого действия.',
      ),
    );
  });

  it('owner: arm_club_leave=0 → честное сообщение «не может выйти», состав не очищается', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
    saveLinkedTgToken(TOKEN);
    installClubFetch({
      arm_club_members_list: [
        {
          club_id: 'forearm-lab',
          member_id: 'm-owner',
          role: 'owner',
          display_name: 'Иван',
          joined_at: '2026-12-28T10:00:00Z',
          is_self: true,
          caller_role: 'owner',
        },
      ],
      arm_club_invites_list: [],
      arm_club_leave: 0,
    });
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-refresh"]')!);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-member"]').length).toBe(1));
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-leave"]')!);
    await waitFor(() =>
      expect(container.querySelector('[data-arm="v3-club-server"]')?.textContent).toContain(
        'Владелец клуба не может выйти (0 изменений)',
      ),
    );
    expect(container.querySelectorAll('[data-arm="v3-club-server-member"]').length).toBe(1);
    expect(container.querySelector('[data-arm="v3-club-server"]')?.textContent).not.toContain('Вы вышли из клуба');
  });

  it('код приглашения нормализуется в верхний регистр перед отправкой (нижний ввод)', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
    saveLinkedTgToken(TOKEN);
    const { calls } = installClubFetch({
      arm_club_members_list: [],
      arm_club_accept_invite: [{ club_id: 'forearm-lab', member_id: 'm-3', role: 'athlete', display_name: '' }],
    });
    const { container } = render(<ArmClubRosterCard />);
    const input = container.querySelector('input[aria-label="Код приглашения"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    fireEvent.change(input, { target: { value: '  inv-abc123  ' } });
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-accept"]')!);
    await waitFor(() => expect(calls.some((c) => c.fn === 'arm_club_accept_invite')).toBe(true));
    const call = calls.find((c) => c.fn === 'arm_club_accept_invite')!;
    expect(call.body).toEqual({ p_code: 'INV-ABC123' });
  });
});

describe('ArmClubRosterCard: серверный клуб v2 (caller_role/is_self, инвайты, имя, даты)', () => {
  const TOKEN = 'tk_' + 'a'.repeat(48);

  function stubCloud() {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
    saveLinkedTgToken(TOKEN);
  }

  it('не-owner (athlete): без owner-кнопок; своя строка — переименование; invites_list не вызывается', async () => {
    stubCloud();
    const { calls } = installClubFetch({
      arm_club_members_list: [
        {
          club_id: 'forearm-lab',
          member_id: 'm-owner',
          role: 'owner',
          display_name: 'Иван',
          joined_at: '2026-12-28T10:00:00',
          is_self: false,
          caller_role: 'athlete',
        },
        {
          club_id: 'forearm-lab',
          member_id: 'm-3',
          role: 'athlete',
          display_name: 'Пётр',
          joined_at: '2026-12-28T10:05:00',
          is_self: true,
          caller_role: 'athlete',
        },
      ],
    });
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-refresh"]')!);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-member"]').length).toBe(2));
    const server = container.querySelector('[data-arm="v3-club-server"]')!;
    expect(server.querySelector('[data-arm="v3-club-server-invite-create"]')).toBeNull();
    expect(server.querySelector('[data-arm="v3-club-server-invite-role"]')).toBeNull();
    expect(server.querySelector('[data-arm="v3-club-server-member-set-role"]')).toBeNull();
    expect(server.querySelector('[data-arm="v3-club-server-member-remove"]')).toBeNull();
    expect(server.textContent).not.toContain('Активные приглашения');
    const selfRow = container.querySelector('[data-arm="v3-club-server-member"][data-member-id="m-3"]') as HTMLElement;
    const ownerRow = container.querySelector(
      '[data-arm="v3-club-server-member"][data-member-id="m-owner"]',
    ) as HTMLElement;
    expect(selfRow.getAttribute('data-self')).toBe('true');
    expect(selfRow.querySelector('[data-arm="v3-club-server-rename-open"]')).toBeTruthy();
    expect(selfRow.querySelector('[data-arm="v3-club-server-member-remove"]')).toBeNull();
    expect(ownerRow.querySelector('[data-arm="v3-club-server-rename-open"]')).toBeNull();
    expect(container.querySelector('[data-arm="v3-club-server-leave"]')).toBeTruthy();
    expect(calls.map((c) => c.fn)).toEqual(['arm_club_members_list']);
  });

  it('coach: видит приглашения, отзывает и создаёт athlete/viewer; удаляет athlete, но не owner/coach; смена роли — owner', async () => {
    stubCloud();
    const { calls } = installClubFetch({
      arm_club_members_list: [
        {
          club_id: 'forearm-lab',
          member_id: 'm-owner',
          role: 'owner',
          display_name: 'Иван',
          joined_at: '2026-12-28T10:00:00',
          is_self: false,
          caller_role: 'coach',
        },
        {
          club_id: 'forearm-lab',
          member_id: 'm-coach',
          role: 'coach',
          display_name: 'Тренер',
          joined_at: '2026-12-28T10:05:00',
          is_self: true,
          caller_role: 'coach',
        },
        {
          club_id: 'forearm-lab',
          member_id: 'm-athlete',
          role: 'athlete',
          display_name: 'Пётр',
          joined_at: '2026-12-28T10:06:00',
          is_self: false,
          caller_role: 'coach',
        },
      ],
      arm_club_invites_list: [
        {
          club_id: 'forearm-lab',
          code: 'ABCDEF123456',
          role: 'viewer',
          created_at: '2026-12-28T10:00:00',
          expires_at: '2027-01-05T12:00:00',
        },
      ],
      arm_club_invite_create: [{ code: 'COACHINV1234', expires_at: '2027-01-06T12:00:00Z' }],
      arm_club_invite_revoke: true,
      arm_club_member_remove: true,
    });
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-refresh"]')!);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-invite-row"]').length).toBe(1));
    const row = container.querySelector('[data-arm="v3-club-server-invite-row"]') as HTMLElement;
    expect(row.getAttribute('data-code')).toBe('ABCDEF123456');
    expect(row.querySelector('[data-arm="v3-club-server-invite-row-code"]')?.textContent).toBe('ABCDEF123456');
    expect(row.querySelector('[data-arm="v3-club-server-invite-row-role"]')?.textContent).toBe('наблюдатель');
    expect(row.textContent).toContain('действует до 05.01.2027');
    // v2 (arm_club_invite_revoke): coach своего клуба может отзывать приглашения.
    expect(row.querySelector('[data-arm="v3-club-server-invite-row-revoke"]')).toBeTruthy();
    // v2 (arm_club_invite_create): coach может создавать инвайты только athlete/viewer.
    expect(container.querySelector('[data-arm="v3-club-server-invite-create"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="v3-club-server-invite-role"][data-role="coach"]')).toBeNull();
    const viewerChip = container.querySelector(
      '[data-arm="v3-club-server-invite-role"][data-role="viewer"]',
    ) as HTMLButtonElement;
    expect(viewerChip).toBeTruthy();
    expect(viewerChip.textContent).toBe('наблюдатель');
    expect(container.querySelector('[data-arm="v3-club-server-invite-role"][data-role="athlete"]')).toBeTruthy();
    fireEvent.click(viewerChip);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-invite-create"]')!);
    await waitFor(() => expect(calls.some((c) => c.fn === 'arm_club_invite_create')).toBe(true));
    expect(calls.find((c) => c.fn === 'arm_club_invite_create')!.body).toEqual({
      p_club_id: 'forearm-lab',
      p_role: 'viewer',
      p_ttl_hours: 24,
    });
    await waitFor(() =>
      expect(container.querySelector('[data-arm="v3-club-server"]')?.getAttribute('aria-busy')).toBeNull(),
    );
    // Смена роли — только owner. Удаление — по правилам arm_club_member_remove:
    // coach удаляет athlete/viewer; owner-строку и coach-строку удалять нельзя.
    expect(container.querySelector('[data-arm="v3-club-server-member-set-role"]')).toBeNull();
    const ownerRow = container.querySelector(
      '[data-arm="v3-club-server-member"][data-member-id="m-owner"]',
    ) as HTMLElement;
    const coachRow = container.querySelector(
      '[data-arm="v3-club-server-member"][data-member-id="m-coach"]',
    ) as HTMLElement;
    const athleteRow = container.querySelector(
      '[data-arm="v3-club-server-member"][data-member-id="m-athlete"]',
    ) as HTMLElement;
    expect(ownerRow.querySelector('[data-arm="v3-club-server-member-remove"]')).toBeNull();
    expect(coachRow.querySelector('[data-arm="v3-club-server-member-remove"]')).toBeNull();
    const removeBtn = athleteRow.querySelector('[data-arm="v3-club-server-member-remove"]') as HTMLButtonElement;
    expect(removeBtn).toBeTruthy();
    fireEvent.click(removeBtn);
    await waitFor(() => expect(calls.some((c) => c.fn === 'arm_club_member_remove')).toBe(true));
    expect(calls.find((c) => c.fn === 'arm_club_member_remove')!.body).toEqual({ p_member_id: 'm-athlete' });
    await waitFor(() =>
      expect(container.querySelector('[data-arm="v3-club-server-member"][data-member-id="m-athlete"]')).toBeNull(),
    );
    // Отзыв активного приглашения по коду доступен coach.
    const revokeBtn = container.querySelector('[data-arm="v3-club-server-invite-row-revoke"]') as HTMLButtonElement;
    expect(revokeBtn).toBeTruthy();
    fireEvent.click(revokeBtn);
    await waitFor(() => expect(calls.some((c) => c.fn === 'arm_club_invite_revoke')).toBe(true));
    expect(calls.find((c) => c.fn === 'arm_club_invite_revoke')!.body).toEqual({ p_code: 'ABCDEF123456' });
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-invite-row"]').length).toBe(0));
  });

  it('owner: активные приглашения с локальной датой, отзыв по коду, невалидная дата — как есть', async () => {
    stubCloud();
    const { calls } = installClubFetch({
      arm_club_members_list: [
        {
          club_id: 'forearm-lab',
          member_id: 'm-owner',
          role: 'owner',
          display_name: 'Иван',
          joined_at: '2026-12-30T12:00:00',
          is_self: true,
          caller_role: 'owner',
        },
      ],
      arm_club_invites_list: [
        {
          club_id: 'forearm-lab',
          code: 'ABCDEF123456',
          role: 'coach',
          created_at: '2026-12-28T10:00:00',
          expires_at: '2027-01-05T12:00:00',
        },
        {
          club_id: 'forearm-lab',
          code: 'ZZZZZZ999999',
          role: 'athlete',
          created_at: '2026-12-28T10:00:00',
          expires_at: 'not-a-date',
        },
      ],
      arm_club_invite_revoke: true,
    });
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-refresh"]')!);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-invite-row"]').length).toBe(2));
    const memberRow = container.querySelector('[data-arm="v3-club-server-member"]') as HTMLElement;
    expect(memberRow.textContent).toContain('с 30.12.2026');
    const row1 = container.querySelector(
      '[data-arm="v3-club-server-invite-row"][data-code="ABCDEF123456"]',
    ) as HTMLElement;
    expect(row1.textContent).toContain('действует до 05.01.2027');
    const row2 = container.querySelector(
      '[data-arm="v3-club-server-invite-row"][data-code="ZZZZZZ999999"]',
    ) as HTMLElement;
    expect(row2.textContent).toContain('действует до not-a-date');

    const revokeBtn = row1.querySelector('[data-arm="v3-club-server-invite-row-revoke"]') as HTMLButtonElement;
    expect(revokeBtn).toBeTruthy();
    fireEvent.click(revokeBtn);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-invite-row"]').length).toBe(1));
    expect(calls.find((c) => c.fn === 'arm_club_invite_revoke')!.body).toEqual({ p_code: 'ABCDEF123456' });
    expect(container.querySelector('[data-arm="v3-club-server-invite-row"][data-code="ABCDEF123456"]')).toBeNull();
  });

  it('EN: активные приглашения и даты без кириллицы (YYYY-MM-DD), имя при вступлении EN', async () => {
    setLocale('en');
    stubCloud();
    installClubFetch({
      arm_club_members_list: [
        {
          club_id: 'forearm-lab',
          member_id: 'm-owner',
          role: 'owner',
          display_name: 'Alex',
          joined_at: '2026-12-30T12:00:00',
          is_self: true,
          caller_role: 'owner',
        },
      ],
      arm_club_invites_list: [
        {
          club_id: 'forearm-lab',
          code: 'ABCDEF123456',
          role: 'coach',
          created_at: '2026-12-28T10:00:00',
          expires_at: '2027-01-05T12:00:00',
        },
      ],
    });
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-refresh"]')!);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-invite-row"]').length).toBe(1));
    const server = container.querySelector('[data-arm="v3-club-server"]')!;
    expect(server.textContent).toContain('Active invites');
    expect(server.textContent).toContain('valid until 2027-01-05');
    expect(server.textContent).not.toMatch(CYRILLIC);
    expect(container.querySelector('input[aria-label="Your name on join (optional)"]')).toBeTruthy();
    expect(container.querySelector('[data-arm="v3-club-server-rename-open"]')?.textContent).toBe('Rename');
  });

  it('принятие приглашения с именем: p_display_name trim/≤40 уходит в RPC', async () => {
    stubCloud();
    const { calls } = installClubFetch({
      arm_club_members_list: [],
      arm_club_accept_invite: [{ club_id: 'forearm-lab', member_id: 'm-new', role: 'athlete', display_name: 'Новый' }],
    });
    const { container } = render(<ArmClubRosterCard />);
    const codeInput = container.querySelector('input[aria-label="Код приглашения"]') as HTMLInputElement;
    const nameInput = container.querySelector(
      'input[aria-label="Имя участника при вступлении (необязательно)"]',
    ) as HTMLInputElement;
    expect(nameInput).toBeTruthy();
    expect(nameInput.maxLength).toBe(40);
    fireEvent.change(codeInput, { target: { value: ' inv-999 ' } });
    fireEvent.change(nameInput, { target: { value: '  Новый участник  ' } });
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-accept"]')!);
    await waitFor(() => expect(calls.some((c) => c.fn === 'arm_club_accept_invite')).toBe(true));
    expect(calls.find((c) => c.fn === 'arm_club_accept_invite')!.body).toEqual({
      p_code: 'INV-999',
      p_display_name: 'Новый участник',
    });
    expect(container.querySelector('[data-arm="v3-club-server"]')?.textContent).toContain('Вы вошли в клуб');
  });

  it('переименование себя: RPC set_display_name, имя в строке обновляется; пустое → локальная ошибка', async () => {
    stubCloud();
    const { calls } = installClubFetch({
      arm_club_members_list: [
        {
          club_id: 'forearm-lab',
          member_id: 'm-owner',
          role: 'owner',
          display_name: 'Иван',
          joined_at: '2026-12-28T10:00:00',
          is_self: true,
          caller_role: 'owner',
        },
      ],
      arm_club_invites_list: [],
      arm_club_set_display_name: true,
    });
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-refresh"]')!);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-member"]').length).toBe(1));
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-rename-open"]')!);
    const nameInput = container.querySelector('input[aria-label="Новое имя участника"]') as HTMLInputElement;
    expect(nameInput).toBeTruthy();
    expect(nameInput.maxLength).toBe(40);
    fireEvent.change(nameInput, { target: { value: '  Новое имя  ' } });
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-rename-save"]')!);
    await waitFor(() => expect(calls.some((c) => c.fn === 'arm_club_set_display_name')).toBe(true));
    expect(calls.find((c) => c.fn === 'arm_club_set_display_name')!.body).toEqual({ p_display_name: 'Новое имя' });
    await waitFor(() =>
      expect(container.querySelector('[data-arm="v3-club-server-member"]')?.textContent).toContain('Новое имя'),
    );
    // Пустое имя: локальная валидация, без лишнего RPC.
    const setCallsBefore = calls.filter((c) => c.fn === 'arm_club_set_display_name').length;
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-rename-open"]')!);
    const nameInput2 = container.querySelector('input[aria-label="Новое имя участника"]') as HTMLInputElement;
    fireEvent.change(nameInput2, { target: { value: '   ' } });
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-rename-save"]')!);
    await waitFor(() =>
      expect(container.querySelector('[data-arm="v3-club-server"]')?.textContent).toContain(
        'Имя должно быть от 1 до 40 символов',
      ),
    );
    expect(calls.filter((c) => c.fn === 'arm_club_set_display_name').length).toBe(setCallsBefore);
  });

  it('старая форма ответа без is_self/caller_role: не падает, owner-кнопок нет, invites_list не вызывается', async () => {
    stubCloud();
    const { calls } = installClubFetch({
      arm_club_members_list: [
        {
          club_id: 'forearm-lab',
          member_id: 'm-owner',
          role: 'owner',
          display_name: 'Иван',
          joined_at: '2026-12-28T10:00:00Z',
        },
      ],
    });
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-refresh"]')!);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-member"]').length).toBe(1));
    const server = container.querySelector('[data-arm="v3-club-server"]')!;
    expect(server.querySelector('[data-arm="v3-club-server-invite-create"]')).toBeNull();
    expect(server.querySelector('[data-arm="v3-club-server-member-set-role"]')).toBeNull();
    expect(server.querySelector('[data-arm="v3-club-server-member-remove"]')).toBeNull();
    expect(server.querySelector('[data-arm="v3-club-server-rename-open"]')).toBeNull();
    expect(server.textContent).not.toContain('Активные приглашения');
    expect(server.textContent).toContain('Список участников обновлён');
    expect(calls.map((c) => c.fn)).toEqual(['arm_club_members_list']);
  });

  it('owner в клубе A и athlete в клубе B: права и инвайты — по роли в клубе строки', async () => {
    stubCloud();
    const { calls } = installClubFetch({
      arm_club_members_list: [
        {
          club_id: 'club-a',
          member_id: 'm-a-owner',
          role: 'owner',
          display_name: 'Иван',
          joined_at: '2026-12-28T10:00:00',
          is_self: true,
          caller_role: 'owner',
        },
        {
          club_id: 'club-a',
          member_id: 'm-a-2',
          role: 'athlete',
          display_name: 'Пётр',
          joined_at: '2026-12-28T10:05:00',
          is_self: false,
          caller_role: 'owner',
        },
        {
          club_id: 'club-b',
          member_id: 'm-b-owner',
          role: 'owner',
          display_name: 'Олег',
          joined_at: '2026-12-28T10:00:00',
          is_self: false,
          caller_role: 'athlete',
        },
        {
          club_id: 'club-b',
          member_id: 'm-b-2',
          role: 'athlete',
          display_name: 'Анна',
          joined_at: '2026-12-28T10:05:00',
          is_self: false,
          caller_role: 'athlete',
        },
        {
          club_id: 'club-b',
          member_id: 'm-b-self',
          role: 'athlete',
          display_name: 'Я',
          joined_at: '2026-12-28T10:10:00',
          is_self: true,
          caller_role: 'athlete',
        },
      ],
      arm_club_invites_list: [
        {
          club_id: 'club-a',
          code: 'AAAAAAA11111',
          role: 'viewer',
          created_at: '2026-12-28T10:00:00',
          expires_at: '2027-01-05T12:00:00',
        },
        {
          // Сервер не вернёт инвайт клуба, где вызывающий athlete; UI обязан отфильтровать.
          club_id: 'club-b',
          code: 'BBBBBBB22222',
          role: 'athlete',
          created_at: '2026-12-28T10:00:00',
          expires_at: '2027-01-05T12:00:00',
        },
      ],
      arm_club_invite_revoke: true,
    });
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-refresh"]')!);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-member"]').length).toBe(5));

    // Инвайты: RPC вызван (owner в A), но показаны только приглашения доступного клуба A.
    expect(calls.filter((c) => c.fn === 'arm_club_invites_list').length).toBe(1);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-invite-row"]').length).toBe(1));
    const inviteRow = container.querySelector('[data-arm="v3-club-server-invite-row"]') as HTMLElement;
    expect(inviteRow.getAttribute('data-club')).toBe('club-a');
    expect(inviteRow.getAttribute('data-code')).toBe('AAAAAAA11111');
    expect(inviteRow.querySelector('[data-arm="v3-club-server-invite-row-revoke"]')).toBeTruthy();

    // У каждого клуба своя роль вызывающего (из caller_role строк этого клуба).
    const groupA = container.querySelector('[data-arm="v3-club-server-club"][data-club="club-a"]') as HTMLElement;
    const groupB = container.querySelector('[data-arm="v3-club-server-club"][data-club="club-b"]') as HTMLElement;
    expect(groupA.getAttribute('data-caller-role')).toBe('owner');
    expect(groupB.getAttribute('data-caller-role')).toBe('athlete');

    // Строки клуба B: owner-действий нет даже у чужой не-self строки (Анна).
    const bRows = Array.from(groupB.querySelectorAll('[data-arm="v3-club-server-member"]'));
    expect(bRows.length).toBe(3);
    for (const r of bRows) {
      expect(r.querySelector('[data-arm="v3-club-server-member-set-role"]')).toBeNull();
      expect(r.querySelector('[data-arm="v3-club-server-member-remove"]')).toBeNull();
    }
    // Чужая не-self строка клуба A: owner-действия есть.
    const aRow = container.querySelector(
      '[data-arm="v3-club-server-member"][data-club="club-a"][data-member-id="m-a-2"]',
    ) as HTMLElement;
    expect(aRow.querySelector('[data-arm="v3-club-server-member-set-role"]')).toBeTruthy();
    expect(aRow.querySelector('[data-arm="v3-club-server-member-remove"]')).toBeTruthy();

    // ID клуба по умолчанию — клуб с правами owner/coach (A), а не просто первый клуб списка.
    const clubInput = container.querySelector('input[aria-label="ID клуба (латиница, цифры, -_)"]') as HTMLInputElement;
    expect(clubInput.value).toBe('club-a');
    expect(container.querySelector('[data-arm="v3-club-server-invite-create"]')).toBeTruthy();
    // Переключение на клуб B (роль athlete) скрывает создание приглашения.
    fireEvent.change(clubInput, { target: { value: 'club-b' } });
    expect(container.querySelector('[data-arm="v3-club-server-invite-create"]')).toBeNull();
    fireEvent.change(clubInput, { target: { value: 'club-a' } });
    expect(container.querySelector('[data-arm="v3-club-server-invite-create"]')).toBeTruthy();

    // Отзыв приглашения клуба A доступен owner.
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-invite-row-revoke"]')!);
    await waitFor(() => expect(calls.some((c) => c.fn === 'arm_club_invite_revoke')).toBe(true));
    expect(calls.find((c) => c.fn === 'arm_club_invite_revoke')!.body).toEqual({ p_code: 'AAAAAAA11111' });
  });

  it('только athlete-клубы: arm_club_invites_list не вызывается, owner-кнопок нет', async () => {
    stubCloud();
    const { calls } = installClubFetch({
      arm_club_members_list: [
        {
          club_id: 'club-x',
          member_id: 'm-x-owner',
          role: 'owner',
          display_name: 'Олег',
          joined_at: '2026-12-28T10:00:00',
          is_self: false,
          caller_role: 'athlete',
        },
        {
          club_id: 'club-x',
          member_id: 'm-x-self',
          role: 'athlete',
          display_name: 'Я',
          joined_at: '2026-12-28T10:05:00',
          is_self: true,
          caller_role: 'athlete',
        },
      ],
    });
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-refresh"]')!);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-member"]').length).toBe(2));
    expect(calls.map((c) => c.fn)).toEqual(['arm_club_members_list']);
    const server = container.querySelector('[data-arm="v3-club-server"]')!;
    expect(server.querySelector('[data-arm="v3-club-server-invite-create"]')).toBeNull();
    expect(server.querySelector('[data-arm="v3-club-server-member-set-role"]')).toBeNull();
    expect(server.querySelector('[data-arm="v3-club-server-member-remove"]')).toBeNull();
    expect(server.textContent).not.toContain('Активные приглашения');
  });

  it('ES: роли участников в серверной секции на испанском (не английские)', async () => {
    stubCloud();
    setArmLang('es');
    installClubFetch({
      arm_club_members_list: [
        {
          club_id: 'forearm-lab',
          member_id: 'm-owner',
          role: 'owner',
          display_name: 'Alex',
          joined_at: '2026-12-28T10:00:00Z',
          is_self: true,
          caller_role: 'owner',
        },
      ],
      arm_club_invites_list: [],
    });
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-refresh"]')!);
    await waitFor(() => expect(container.querySelectorAll('[data-arm="v3-club-server-member"]').length).toBe(1));
    const server = container.querySelector('[data-arm="v3-club-server"]')!;
    expect(server.querySelector('[data-arm="v3-club-server-member-role"]')?.textContent).toBe('propietario');
    expect(server.textContent).not.toMatch(CYRILLIC);
  });

  it('ES: ошибка сервера на испанском получает тон warn (структурно, без regex по RU/EN)', async () => {
    stubCloud();
    setArmLang('es');
    installClubFetch({
      arm_club_members_list: () => rpcResponse({ message: 'forbidden' }, 403),
    });
    const { container } = render(<ArmClubRosterCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-club-server-refresh"]')!);
    await waitFor(() =>
      expect(container.querySelector('[data-arm="v3-club-server"]')?.textContent).toContain(
        'No hay permisos suficientes para esta acción.',
      ),
    );
    const server = container.querySelector('[data-arm="v3-club-server"]')!;
    expect(server.querySelector('.av2-notice-warn')?.textContent).toContain(
      'No hay permisos suficientes para esta acción.',
    );
    expect(server.textContent).not.toMatch(CYRILLIC);
  });
});
