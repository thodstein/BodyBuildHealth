/**
 * profile-en-w30-modals.test.tsx — wave 30: EN-локализация модалок дневников,
 * поиска по профилю, карточек PIN/устройства тренера и аватара.
 *
 * Проверяем:
 *  • RU — дефолт (строки байт-в-байт прежние);
 *  • setLocale('en') переключает подписи/aria/плейсхолдеры/даты на лету;
 *  • поиск по профилю отдаёт EN-подписи («Folder: …», «Due: …», «Important», «Pinned»,
 *    «Untitled», группы) и сохраняет обратную совместимость searchProfile без locale;
 *  • данные пользователя (имена, папки, заметки) остаются как есть.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../../../../data/interactions-labels';
import { DiaryModalShell, ScalePicker, StepperInput, TodayChip, daysAgoLabel } from '../diary-modals';
import { AddWeightModal } from '../body-measurements-modal';
import { AddBPModal, bpCategory } from '../bp-diary-modal';
import { AddSleepModal } from '../sleep-diary-modal';
import { AddCardioModal } from '../cardio-diary-modal';
import { AddHealthModal } from '../health-diary-modal';
import { AddInjectionModal } from '../injection-diary-modal';
import { ProfileSearchOverlay } from '../ProfileSearchOverlay';
import { PROFILE_SEARCH_EVENT, searchProfile } from '../profile-search-index';
import { CoachLockSettingsCard } from '../CoachLockSettingsCard';
import { CoachDeviceInviteCard } from '../CoachDeviceInviteCard';
import { ProfileAvatarButton } from '../ProfileAvatarButton';
import { todayIso } from '../diary-helpers';
import { COACH_PIN_MAX, COACH_PIN_MIN, emptyCoachLock } from '../../../../engines/coach/coach-lock.engine';
import { emptyCoachAudit } from '../../../../engines/coach/coach-audit.engine';
import {
  addCoachNote,
  addCoachNoteFolder,
  emptyCoachNotes,
  emptyCoachNoteFolders,
  writeCoachNotes,
  writeCoachNoteFoldersChecked,
} from '../../../../engines/coach/coach-notes.engine';
import {
  _resetDataSpaceCache,
  athleteSpaceId,
  emptyRegistry,
  readRegistryFromStorage,
  setActiveSpace,
  upsertSpace,
  writeRegistryToStorage,
} from '../../../../core/data-space';
import { _resetSpaceTokensCache } from '../../../../core/space-tokens';

const noop = () => {};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  setLocale('ru');
  _resetDataSpaceCache();
  _resetSpaceTokensCache();
  document.body.style.overflow = '';
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
  sessionStorage.clear();
  _resetDataSpaceCache();
  _resetSpaceTokensCache();
  document.body.style.overflow = '';
});

function seedNotes() {
  const folder = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'Кардио' }, { id: 'f_w30' });
  expect(folder.folder?.id).toBe('f_w30');
  expect(writeCoachNoteFoldersChecked(localStorage, folder.store)).toBe(true);
  let notes = emptyCoachNotes();
  notes = addCoachNote(
    notes,
    {
      title: 'Утренний чек-лист',
      body: 'Пульс и самочувствие',
      folderId: 'f_w30',
      dueAt: '2026-12-20',
      priority: 'high',
      tags: ['w30tag'],
    },
    { id: 'n1', now: '2026-12-19T10:00:00.000Z' },
  ).store;
  notes = addCoachNote(notes, { title: 'w30only', body: '' }, { id: 'n2', now: '2026-12-19T10:00:00.000Z' }).store;
  notes = addCoachNote(
    notes,
    { title: '', body: '', checklist: [{ id: 'c1', text: 'w30untitled', done: false }], pinned: true },
    { id: 'n3', now: '2026-12-19T10:00:00.000Z' },
  ).store;
  writeCoachNotes(localStorage, notes);
}

describe('diary-modals: RU default → EN live switch', () => {
  it('DiaryModalShell: RU по умолчанию, EN после setLocale без перемонтирования', () => {
    expect(daysAgoLabel(0)).toBe('сегодня');
    expect(daysAgoLabel(1)).toBe('вчера');
    expect(daysAgoLabel(2)).toBe('2 дн. назад');

    render(
      <DiaryModalShell
        open
        onClose={noop}
        title="Тест"
        icon={<span>i</span>}
        color="#a78bfa"
        onSubmit={noop}
        stale={{ days: 2 }}
        fill={{ current: 1, total: 2 }}
      >
        <TodayChip date={todayIso()} onToday={noop} />
        <ScalePicker value={1} onChange={noop} max={2} />
        <StepperInput value="1" onChange={noop} />
      </DiaryModalShell>,
    );

    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Тест');
    expect(screen.getByLabelText('Закрыть')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Отмена' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Сохранить/ }).textContent).toContain('💾 Сохранить');
    expect(screen.getByText('2 дн. назад')).toBeTruthy();
    expect(screen.getByTitle('Заполнено 1/2')).toBeTruthy();
    expect(screen.getByText('✓ Сегодня')).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Шкала оценки' })).toBeTruthy();
    expect(screen.getByLabelText('Уменьшить')).toBeTruthy();
    expect(screen.getByLabelText('Увеличить')).toBeTruthy();

    act(() => {
      setLocale('en');
    });

    expect(daysAgoLabel(0, 'en')).toBe('today');
    expect(daysAgoLabel(1, 'en')).toBe('yesterday');
    expect(daysAgoLabel(2, 'en')).toBe('2 d ago');
    expect(screen.getByLabelText('Close')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Save/ }).textContent).toContain('💾 Save');
    expect(screen.getByText('2 d ago')).toBeTruthy();
    expect(screen.getByTitle('Filled 1/2')).toBeTruthy();
    expect(screen.getByText('✓ Today')).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Rating scale' })).toBeTruthy();
    expect(screen.getByLabelText('Decrease')).toBeTruthy();
    expect(screen.getByLabelText('Increase')).toBeTruthy();
  });

  it('AddWeightModal: RU-дефолт и EN-подписи общей оболочки на лету', () => {
    render(<AddWeightModal open onClose={noop} onSave={noop} />);

    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Быстрый ввод веса');
    expect(screen.getByRole('button', { name: 'Отмена' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Сохранить/ }).textContent).toContain('💾 Сохранить');
    expect(screen.getByLabelText('Закрыть')).toBeTruthy();

    act(() => {
      setLocale('en');
    });

    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Save/ }).textContent).toContain('💾 Save');
    expect(screen.getByLabelText('Close')).toBeTruthy();
  });

  it('AddBPModal: RU-заголовки/поля → EN на лету', () => {
    expect(bpCategory(110, 70).label).toBe('Норма');
    expect(bpCategory(110, 70, 'en').label).toBe('Normal');
    render(<AddBPModal open onClose={noop} onSave={noop} />);
    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Запись давления');
    expect(screen.getByText('Систола')).toBeTruthy();
    expect(screen.getByText('Диастола')).toBeTruthy();
    expect(screen.getByText('Пульс')).toBeTruthy();

    act(() => {
      setLocale('en');
    });

    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Blood pressure entry');
    expect(screen.getByText('Systolic')).toBeTruthy();
    expect(screen.getByText('Diastolic')).toBeTruthy();
    expect(screen.getByText('Pulse')).toBeTruthy();
    expect(screen.getByText('Readings')).toBeTruthy();
    expect(screen.getByText('Date')).toBeTruthy();
  });

  it('AddSleepModal / AddCardioModal / AddHealthModal / AddInjectionModal: EN-заголовки и поля', () => {
    const sleep = render(<AddSleepModal open onClose={noop} onSave={noop} />);
    expect(sleep.getByRole('dialog').getAttribute('aria-label')).toBe('Запись сна');
    act(() => {
      setLocale('en');
    });
    expect(sleep.getByRole('dialog').getAttribute('aria-label')).toBe('Sleep entry');
    expect(sleep.getByText('Duration')).toBeTruthy();
    expect(sleep.getByText('Quality')).toBeTruthy();
    expect(sleep.getByText('Bedtime')).toBeTruthy();
    expect(sleep.getByText('Awakenings per night')).toBeTruthy();
    cleanup();
    act(() => {
      setLocale('ru');
    });

    const cardio = render(<AddCardioModal open onClose={noop} onSave={noop} />);
    expect(cardio.getByRole('dialog').getAttribute('aria-label')).toBe('Кардио-сессия');
    expect(cardio.getByText('Минуты')).toBeTruthy();
    expect(cardio.getByText('Дисциплина:')).toBeTruthy();
    act(() => {
      setLocale('en');
    });
    expect(cardio.getByRole('dialog').getAttribute('aria-label')).toBe('Cardio session');
    expect(cardio.getByText('Minutes')).toBeTruthy();
    expect(cardio.getByText('Discipline:')).toBeTruthy();
    expect(cardio.getByText('HR')).toBeTruthy();
    expect(cardio.getByText('Km')).toBeTruthy();
    cleanup();
    act(() => {
      setLocale('ru');
    });

    const health = render(<AddHealthModal open onClose={noop} onSave={noop} />);
    expect(health.getByRole('dialog').getAttribute('aria-label')).toBe('Запись здоровья');
    act(() => {
      setLocale('en');
    });
    expect(health.getByRole('dialog').getAttribute('aria-label')).toBe('Health entry');
    expect(health.getByRole('tab', { name: /Pain/ })).toBeTruthy();
    expect(health.getByRole('tab', { name: /Symptoms/ })).toBeTruthy();
    expect(health.getByText('Joint pain (VAS 0–10)')).toBeTruthy();
    cleanup();
    act(() => {
      setLocale('ru');
    });

    const inj = render(<AddInjectionModal open onClose={noop} onSave={noop} />);
    expect(inj.getByRole('dialog').getAttribute('aria-label')).toBe('Запись инъекции');
    expect(inj.getByText('Препарат')).toBeTruthy();
    act(() => {
      setLocale('en');
    });
    expect(inj.getByRole('dialog').getAttribute('aria-label')).toBe('Injection entry');
    expect(inj.getByText('Substance')).toBeTruthy();
    expect(inj.getByText('Dose')).toBeTruthy();
    expect(inj.getByText('Zone')).toBeTruthy();
    expect(inj.getByText('Side')).toBeTruthy();
    expect(inj.getByText('Volume (ml)')).toBeTruthy();
    expect(inj.getByText('Needle')).toBeTruthy();
    expect(inj.getByText('Technique')).toBeTruthy();
    expect(inj.getByText('Injection site pain')).toBeTruthy();
    expect(inj.getByRole('button', { name: 'Save →' })).toBeTruthy();
    expect(inj.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });
});

describe('profile-search-index: EN-подписи и обратная совместимость', () => {
  it('RU по умолчанию байт-в-байт; EN переводит «Папка/Срок/Важно/Закреплено/Без названия/Заметка»', async () => {
    seedNotes();

    const ruFolder = await searchProfile('кардио', localStorage);
    const ruGroup = ruFolder.groups.find((g) => g.id === 'notes');
    expect(ruGroup?.label).toBe('Заметки');
    const ruItem = ruGroup?.items[0];
    expect(ruItem?.subtitle).toContain('Папка: Кардио');
    expect(ruItem?.subtitle).toContain('Срок: 20.12.2026');
    expect(ruItem?.badge).toBe('Важно');
    expect(ruItem?.title).toContain('Утренний чек-лист');

    const ruNoteOnly = await searchProfile('w30only', localStorage);
    expect(ruNoteOnly.groups.find((g) => g.id === 'notes')?.items[0].subtitle).toBe('Заметка');
    const ruUntitled = await searchProfile('w30untitled', localStorage);
    expect(ruUntitled.groups.find((g) => g.id === 'notes')?.items[0]).toMatchObject({
      title: 'Без названия',
      badge: 'Закреплено',
    });

    const enFolder = await searchProfile('кардио', localStorage, 'en');
    const enGroup = enFolder.groups.find((g) => g.id === 'notes');
    expect(enGroup?.label).toBe('Notes');
    const enItem = enGroup?.items[0];
    expect(enItem?.subtitle).toContain('Folder: Кардио'); // имя папки — данные пользователя verbatim
    expect(enItem?.subtitle).toContain('Due: 12/20/2026');
    expect(enItem?.badge).toBe('Important');
    expect(enItem?.title).toContain('Утренний чек-лист');

    const enNoteOnly = await searchProfile('w30only', localStorage, 'en');
    expect(enNoteOnly.groups.find((g) => g.id === 'notes')?.items[0].subtitle).toBe('Note');
    const enUntitled = await searchProfile('w30untitled', localStorage, 'en');
    expect(enUntitled.groups.find((g) => g.id === 'notes')?.items[0]).toMatchObject({
      title: 'Untitled',
      badge: 'Pinned',
    });

    // Явный 'ru' === вызов без locale.
    expect(await searchProfile('кардио', localStorage, 'ru')).toEqual(ruFolder);
  });

  it('EN-дневники: Sleep/Blood pressure/… и даты en-US', async () => {
    localStorage.setItem(
      'he_sleep_diary',
      JSON.stringify([{ date: '2026-12-10', hours: 8, quality: 4, notes: 'Хороший сон' }]),
    );
    localStorage.setItem(
      'he_bp_diary',
      JSON.stringify([{ date: '2026-12-09', systolic: 120, diastolic: 80, hr: 62, notes: 'Утро' }]),
    );
    const sleepRu = await searchProfile('сон', localStorage);
    expect(sleepRu.groups.find((g) => g.id === 'diaries')?.label).toBe('Дневники');
    expect(sleepRu.groups.find((g) => g.id === 'diaries')?.items[0]).toMatchObject({
      title: 'Сон · 8 ч',
    });

    const sleepEn = await searchProfile('sleep', localStorage, 'en');
    const sleepGroup = sleepEn.groups.find((g) => g.id === 'diaries');
    expect(sleepGroup?.label).toBe('Diaries');
    expect(sleepGroup?.items[0]?.title).toBe('Sleep · 8 h');
    expect(sleepGroup?.items[0]?.subtitle).toContain('12/10/2026');
    expect(sleepGroup?.items[0]?.subtitle).toContain('quality 4/5');

    const bpEn = await searchProfile('blood pressure', localStorage, 'en');
    const bpItem = bpEn.groups.find((g) => g.id === 'diaries')?.items.find((it) => it.title.startsWith('Blood'));
    expect(bpItem?.title).toBe('Blood pressure · 120/80');
    expect(bpItem?.subtitle).toContain('pulse 62');
  });
});

describe('ProfileSearchOverlay: RU → EN на лету', () => {
  it('переключает aria/подписи/пустое состояние и перезапрашивает EN-выдачу', async () => {
    seedNotes();
    render(<ProfileSearchOverlay onNavigate={noop} />);
    fireEvent(window, new CustomEvent(PROFILE_SEARCH_EVENT));
    await waitFor(() => expect(document.body.querySelector('[data-profile-search-overlay="1"]')).not.toBeNull());

    const dialog = () => document.body.querySelector('[data-profile-search-overlay="1"]') as HTMLElement;
    expect(dialog().querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Поиск по профилю');
    expect(screen.getByRole('combobox').getAttribute('aria-label')).toBe(
      'Поиск по заметкам, задачам, дневникам, атлетам и отчётам',
    );
    expect(screen.getByLabelText('Закрыть поиск')).toBeTruthy();

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'кардио' } });
    await waitFor(() =>
      expect(document.body.querySelector('[data-search-result="notes"]')?.textContent).toContain('Папка: Кардио'),
    );
    expect(document.body.querySelector('[data-search-count]')?.textContent).toContain('Найдено:');

    act(() => {
      setLocale('en');
    });

    expect(dialog().querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Profile search');
    expect(screen.getByRole('combobox').getAttribute('aria-label')).toBe(
      'Search notes, tasks, diaries, athletes and reports',
    );
    expect(screen.getByLabelText('Close search')).toBeTruthy();
    await waitFor(() =>
      expect(document.body.querySelector('[data-search-result="notes"]')?.textContent).toContain('Folder: Кардио'),
    );
    expect(document.body.querySelector('[data-search-group="notes"]')?.textContent).toContain('Notes');
    expect(document.body.querySelector('[data-search-result="notes"]')?.textContent).toContain('Important');
    expect(document.body.querySelector('[data-search-count]')?.textContent).toContain('Found:');

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'zzz-нет' } });
    await waitFor(() =>
      expect(document.body.querySelector('[data-search-empty="1"]')?.textContent).toContain('Nothing found'),
    );
  });
});

describe('CoachLockSettingsCard: RU default → EN live switch', () => {
  it('переключает заголовок, кнопки, группы и форму PIN', async () => {
    render(
      <CoachLockSettingsCard
        settings={emptyCoachLock()}
        audit={emptyCoachAudit()}
        onChange={() => true}
        onEvent={noop}
      />,
    );

    expect(screen.getByText('Доступ к профилю тренера')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Включить PIN' })).toBeTruthy();
    expect(screen.getByText('Возвращать к своим данным из данных атлета')).toBeTruthy();
    expect(screen.getByText('Журнал действий (последние 0)')).toBeTruthy();
    expect(screen.getByText('Пока пусто.')).toBeTruthy();

    act(() => {
      setLocale('en');
    });

    expect(screen.getByText('Coach profile access')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enable PIN' })).toBeTruthy();
    expect(screen.getByText('Return to your own data from athlete data')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'do not switch back' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'after 5 minutes idle' })).toBeTruthy();
    expect(screen.getByText('Activity log (last 0)')).toBeTruthy();
    expect(screen.getByText('Empty for now.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Export log' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Enable PIN' }));
    const form = document.body.querySelector('[data-coach="lock-enable"]') as HTMLElement;
    expect(form).not.toBeNull();
    expect(form.textContent).toContain(`PIN (${COACH_PIN_MIN}–${COACH_PIN_MAX} digits)`);
    expect(form.textContent).toContain('Confirm PIN');
    expect(form.textContent).toContain('Cancel');
    expect(form.textContent).toContain('Enable');

    fireEvent.click(form.querySelector('[data-coach="lock-enable-save"]') as HTMLElement);
    await waitFor(() =>
      expect(document.body.querySelector('[data-coach="lock-error"]')?.textContent).toContain('digits only'),
    );
  });

  it('включённый PIN: RU-подписи автовыхода → EN', async () => {
    const settings = { ...emptyCoachLock(), enabled: true, autoLockMin: 15, autoExitSpaceMin: 30 };
    render(
      <CoachLockSettingsCard settings={settings} audit={emptyCoachAudit()} onChange={() => true} onEvent={noop} />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole('button', { name: 'через 15 минут' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'через 30 минут без действий' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Выключить PIN' })).toBeTruthy();

    act(() => {
      setLocale('en');
    });

    expect(screen.getByRole('button', { name: 'in 15 minutes' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'after 30 minutes idle' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Disable PIN' })).toBeTruthy();
    expect(screen.getByText(/PIN enabled · in 15 minutes/)).toBeTruthy();
  });
});

describe('CoachDeviceInviteCard: RU default → EN live switch', () => {
  it('переключает заголовки/кнопки и переводит уже показанную ошибку join', async () => {
    const SID = athleteSpaceId('w30ivanov');
    const reg = upsertSpace(emptyRegistry(), { id: SID, athleteId: 'w30ivanov', label: 'Иван' }).registry;
    writeRegistryToStorage(setActiveSpace(reg, 'home'));
    _resetDataSpaceCache();
    const spaces = readRegistryFromStorage().spaces;

    const { container } = render(<CoachDeviceInviteCard spaces={spaces} onAudit={noop} />);

    expect(container.textContent).toContain('Телефон атлета');
    expect(container.querySelector('[data-coach="device-invite-create"]')?.textContent).toContain('Создать код');
    expect(container.textContent).toContain('Подключиться к тренеру');
    expect(container.querySelector('[data-coach="device-join-code"]')?.getAttribute('aria-label')).toBe(
      'Код приглашения от тренера',
    );

    const joinInput = container.querySelector('[data-coach="device-join-code"]') as HTMLTextAreaElement;
    fireEvent.change(joinInput, { target: { value: 'bad-code' } });
    fireEvent.click(container.querySelector('[data-coach="device-join"]') as HTMLElement);
    await waitFor(() =>
      expect(container.querySelector('[data-coach="device-join-error"]')?.textContent).toContain(
        'Это не код приглашения',
      ),
    );

    act(() => {
      setLocale('en');
    });

    expect(container.textContent).toContain('Athlete phone');
    expect(container.querySelector('[data-coach="device-invite-create"]')?.textContent).toContain('Create code');
    expect(container.textContent).toContain('Connect to coach');
    expect(container.querySelector('[data-coach="device-join-code"]')?.getAttribute('aria-label')).toBe(
      'Invite code from coach',
    );
    expect(container.querySelector('[data-coach="device-join-code"]')?.getAttribute('placeholder')).toBe(
      'BBA1.asp_… .tk_… .a.Name',
    );
    expect(container.querySelector('[data-coach="device-join-error"]')?.textContent).toContain(
      'This is not an invite code',
    );
    expect(container.textContent).toContain('Иван'); // данные пользователя verbatim
  });
});

describe('ProfileAvatarButton: RU default → EN live switch', () => {
  it('переключает aria/заголовок листа/кнопки и переводит ошибку обработки', async () => {
    const processFile = vi.fn(async () => {
      throw new Error('Фото слишком большое: максимум 2 МБ');
    });
    const { container } = render(<ProfileAvatarButton initials="A" processFile={processFile} />);
    const trigger = () => container.querySelector('[data-hero-avatar="btn"]') as HTMLElement;
    expect(trigger().getAttribute('aria-label')).toBe('Аватар профиля');
    expect(trigger().getAttribute('title')).toBe('Аватар профиля');

    fireEvent.click(trigger());
    await waitFor(() => expect(document.body.querySelector('[data-hero-avatar="sheet"]')).not.toBeNull());
    const sheet = () => document.body.querySelector('[data-hero-avatar="sheet"]') as HTMLElement;
    expect(sheet().getAttribute('aria-label')).toBe('Фото профиля');
    expect(sheet().textContent).toContain('Загрузить фото');
    expect(sheet().textContent).toContain('Закрыть');
    expect(document.body.querySelector('[data-hero-avatar="input"]')?.getAttribute('aria-label')).toBe(
      'Выбрать фото профиля',
    );

    const input = document.body.querySelector('[data-hero-avatar="input"]') as HTMLInputElement;
    const file = new File(['x'], 'photo.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() =>
      expect(document.body.querySelector('[data-hero-avatar="error"]')?.textContent).toContain(
        'Фото слишком большое: максимум 2 МБ',
      ),
    );

    act(() => {
      setLocale('en');
    });

    expect(trigger().getAttribute('aria-label')).toBe('Profile avatar');
    expect(sheet().getAttribute('aria-label')).toBe('Profile photo');
    expect(sheet().textContent).toContain('Profile photo');
    expect(sheet().textContent).toContain('Upload photo');
    expect(sheet().textContent).toContain('Close');
    expect(sheet().textContent).toContain('stored only on this device');
    expect(document.body.querySelector('[data-hero-avatar="input"]')?.getAttribute('aria-label')).toBe(
      'Choose profile photo',
    );
    expect(document.body.querySelector('[data-hero-avatar="error"]')?.textContent).toContain(
      'Photo is too large: maximum 2 MB',
    );
  });
});
