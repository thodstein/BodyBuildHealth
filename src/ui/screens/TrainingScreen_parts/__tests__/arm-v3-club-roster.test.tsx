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
  setLocale('ru');
  saveTextFileApkMock.mockClear();
  saveCsvApkMock.mockClear();
  copyOrShareTextMock.mockClear();
});

afterEach(() => {
  setLocale('ru');
  cleanup();
});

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
