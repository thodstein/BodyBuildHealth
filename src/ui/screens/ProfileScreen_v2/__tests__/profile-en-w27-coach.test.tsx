/**
 * profile-en-w27-coach.test.tsx — EN-локализация вкладки «Режим тренера» (волна 27).
 *
 * Проверяем:
 *  • RU-дефолт остаётся русским (регрессия не ломает существующие подписи);
 *  • setLocale('en') без перезагрузки переводит заголовки/разделы/фильтры/форму/
 *    карточки/программы/подтверждения/экран PIN, а setLocale('ru') возвращает RU;
 *  • даты в карточке под EN — в en-US (formatProfileDate), под RU — 03.11.26;
 *  • тосты/ошибки, созданные в этой вкладке, выходят на языке интерфейса.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';

const dbCounts = vi.hoisted(() => ({
  counts: {} as Record<string, number | null>,
  disks: null as string[] | null,
}));
vi.mock('../../../../core/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/db')>();
  return {
    ...actual,
    spaceDbRecordCount: vi.fn(async (sid: string) => dbCounts.counts[sid] ?? 0),
    listSpaceDatabaseIds: vi.fn(async () => dbCounts.disks),
    deleteSpaceDatabases: vi.fn(async (ids: readonly string[]) => actual.deleteSpaceDatabases(ids)),
  };
});

import { ProfileCoachTab } from '../ProfileCoachTab';
import { getLocale, setLocale } from '../../../../data/interactions-labels';
import {
  addCoachAthlete,
  emptyCoachState,
  setCoachEnabled,
  writeCoachState,
} from '../../../../engines/coach/coach-mode.engine';
import { createCoachLock, writeCoachLock } from '../../../../engines/coach/coach-lock.engine';
import {
  COACH_PROGRAMS_KEY,
  COACH_PROGRAMS_MAX,
  emptyCoachPrograms,
  writeCoachPrograms,
} from '../../../../engines/coach/coach-program-library.engine';
import { normalizeProgramBundle } from '../../../../engines/coach/coach-program-bundle.engine';
import {
  ATHLETE_SPACE_PREFIX,
  _resetDataSpaceCache,
  athleteSpaceId,
  emptyRegistry,
  touchSpaceOpened,
  upsertSpace,
  writeRegistryToStorage,
} from '../../../../core/data-space';
import { _resetSpaceTokensCache } from '../../../../core/space-tokens';

beforeEach(() => {
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  dbCounts.counts = {};
  dbCounts.disks = null;
  _resetDataSpaceCache();
  _resetSpaceTokensCache();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  try {
    setLocale('ru');
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  _resetDataSpaceCache();
  _resetSpaceTokensCache();
});

const seed = (athletes: number) => {
  let s = setCoachEnabled(emptyCoachState(), true);
  for (let i = 1; i <= athletes; i++) {
    s = addCoachAthlete(s, { name: `Атлет ${i}` }, { id: `a${i}`, now: '2026-11-04T10:00:00.000Z' }).state;
  }
  writeCoachState(localStorage, s);
  return s;
};

describe('ProfileCoachTab — RU по умолчанию', () => {
  it('без переключения локали заголовок, форма и разделы остаются русскими', () => {
    seed(0);
    const { container } = render(<ProfileCoachTab />);
    expect(getLocale()).toBe('ru');
    expect(container.querySelector('[data-coach="toggle"]')?.getAttribute('aria-label')).toBe('Режим тренера');
    expect(container.querySelector('[data-coach="sections"]')?.textContent).toContain('Разделы');
    expect(container.querySelector('[data-coach="section"][data-section="training"]')?.textContent).toContain(
      'Тренировки',
    );
    expect(container.querySelector('[data-coach="status-live"]')?.textContent).toContain('В работе (0)');
    expect(container.querySelector('[data-coach="form"]')?.textContent).toContain('Новый атлет');
    expect(container.querySelector('[data-coach="save"]')?.textContent).toBe('Добавить атлета');
    expect(container.querySelector('[data-coach="athletes-empty"]')?.textContent).toContain('Пока ни одного атлета');
  });
});

describe('ProfileCoachTab — живой EN/RU', () => {
  it('заголовки, разделы, фильтры, форма и карточки переключаются EN→RU без перезагрузки', () => {
    seed(2);
    const { container } = render(<ProfileCoachTab />);

    act(() => {
      setLocale('en');
    });

    expect(getLocale()).toBe('en');
    expect(container.querySelector('[data-coach="toggle"]')?.getAttribute('aria-label')).toBe('Coach mode');
    expect(container.querySelector('[data-coach="active"]')?.textContent).toContain('Viewing your data');
    expect(container.querySelector('[data-coach="corner-hint"]')?.textContent).toContain('open on separate screens');
    expect(container.querySelector('[data-coach="sections"]')?.textContent).toContain('Sections');
    expect(container.querySelector('[data-coach="section"][data-section="training"]')?.textContent).toContain(
      'Training',
    );
    expect(container.querySelector('[data-coach="section"][data-section="nutrition"]')?.textContent).toContain(
      'Nutrition',
    );
    expect(container.querySelector('[data-coach="select-all"]')?.textContent).toBe('Select all');
    expect(container.querySelector('[data-coach="select-none"]')?.textContent).toBe('Deselect all');
    expect(container.querySelector('[data-coach="athletes"]')?.textContent).toContain('Athletes');
    expect(container.querySelector('[data-coach="search"]')?.getAttribute('placeholder')).toBe('Search athlete');
    expect(container.querySelector('[data-coach="status-live"]')?.textContent).toBe('In progress (2)');
    expect(container.querySelector('[data-coach="status-active"]')?.textContent).toBe('Active (2)');
    expect(container.querySelector('[data-coach="status-paused"]')?.textContent).toBe('Paused (0)');
    expect(container.querySelector('[data-coach="status-archived"]')?.textContent).toBe('Archived (0)');
    expect(container.querySelector('[data-coach="status-all"]')?.textContent).toBe('All (2)');
    expect(container.querySelector('[data-coach="attention-filter"]')?.textContent).toContain('Needs attention');
    expect(container.querySelector('[data-coach="snapshots-refresh"]')?.textContent).toMatch(
      /Checking…|Refresh summaries/,
    );

    const form = container.querySelector('[data-coach="form"]') as HTMLElement;
    expect(form.textContent).toContain('New athlete');
    expect(form.querySelector('label[for="coach-name"]')?.textContent).toBe('Name *');
    expect(form.querySelector('label[for="coach-sex"]')?.textContent).toBe('Sex');
    expect(form.querySelector('label[for="coach-age"]')?.textContent).toBe('Age, years');
    expect(form.querySelector('label[for="coach-weight"]')?.textContent).toBe('Weight, kg');
    expect(form.querySelector('label[for="coach-height"]')?.textContent).toBe('Height, cm');
    expect(form.querySelector('label[for="coach-note"]')?.textContent).toBe('Coach note');
    expect(container.querySelector('[data-coach="name"]')?.getAttribute('placeholder')).toBe('Athlete name');
    expect(container.querySelector('[data-coach="save"]')?.textContent).toBe('Add athlete');
    expect(form.querySelector('[data-coach="athlete-sections"]')?.textContent).toContain('Athlete sections');

    const card = container.querySelector('[data-coach="athlete"]') as HTMLElement;
    expect(card.textContent).toContain('active');
    expect(card.querySelector('[data-coach="pause"]')?.textContent).toBe('Pause');
    expect(card.querySelector('[data-coach="archive"]')?.textContent).toBe('Archive');
    expect(card.querySelector('[data-coach="report-open"]')?.textContent).toBe('Report');
    expect(card.querySelector('[data-coach="athlete-copy-export"]')?.textContent).toBe('Copy');
    expect(card.querySelector('[data-coach="save-program"]')?.textContent).toBe('Take program');
    expect(card.querySelector('[data-coach="enter-space"]')?.textContent).toBe('Open their data');
    expect(card.querySelector('[data-coach="edit"]')?.textContent).toBe('Edit');
    expect(card.querySelector('[data-coach="delete"]')?.textContent).toBe('Delete');

    expect(container.querySelector('[data-coach="programs"]')?.textContent).toContain('My programs');
    expect(container.querySelector('[data-coach="program-import-label"]')?.textContent).toBe('From file');
    expect(container.querySelector('[data-coach="forget-all-card"]')?.textContent).toContain('Forget all athletes');

    const boundary = container.querySelector('[data-coach="boundary"]')?.textContent ?? '';
    expect(boundary).toContain('Enter their data');
    expect(boundary).toContain('Separate accounts still do not exist');
    expect(boundary).not.toContain('Войти в его данные');

    act(() => {
      setLocale('ru');
    });

    expect(getLocale()).toBe('ru');
    expect(container.querySelector('[data-coach="toggle"]')?.getAttribute('aria-label')).toBe('Режим тренера');
    expect(container.querySelector('[data-coach="active"]')?.textContent).toContain('Открыты ваши данные');
    expect(container.querySelector('[data-coach="section"][data-section="training"]')?.textContent).toContain(
      'Тренировки',
    );
    expect(container.querySelector('[data-coach="status-live"]')?.textContent).toBe('В работе (2)');
    expect(container.querySelector('[data-coach="save"]')?.textContent).toBe('Добавить атлета');
    expect(container.querySelector('[data-coach="athlete"] [data-coach="pause"]')?.textContent).toBe('В паузу');
    expect(container.querySelector('[data-coach="athlete"] [data-coach="edit"]')?.textContent).toBe('Изменить');
    expect(container.querySelector('[data-coach="programs"]')?.textContent).toContain('Мои программы');
    const boundaryRu = container.querySelector('[data-coach="boundary"]')?.textContent ?? '';
    expect(boundaryRu).toContain('Войти в его данные');
    expect(boundaryRu).not.toContain('Enter their data');
  });

  it('EN: лимит библиотеки программ при импорте файла показывает английскую ошибку', async () => {
    seed(1);
    const bundle = normalizeProgramBundle({
      app: 'bodybuildhealth',
      kind: 'coach-program',
      version: 1,
      keys: { he_pl_macro: '{"a":1}' },
    }).bundle!;
    const items = Array.from({ length: COACH_PROGRAMS_MAX }, (_, i) => ({
      id: `p${i}`,
      name: `Program ${i}`,
      note: '',
      createdAt: '2026-11-05T10:00:00.000Z',
      updatedAt: '2026-11-05T10:00:00.000Z',
      issuedCount: 0,
      lastIssuedAt: null,
      sourceLabel: '',
      bundle,
    }));
    const store = { ...emptyCoachPrograms(), items };
    writeCoachPrograms(localStorage, store);
    expect(JSON.parse(localStorage.getItem(COACH_PROGRAMS_KEY) || '{}').items).toHaveLength(COACH_PROGRAMS_MAX);

    const { container } = render(<ProfileCoachTab />);
    act(() => {
      setLocale('en');
    });
    const file = new File([JSON.stringify(bundle)], 'new.coach-program.json', { type: 'application/json' });
    fireEvent.change(container.querySelector('[data-coach="program-import"]') as HTMLElement, {
      target: { files: [file] },
    });
    await waitFor(() => expect(container.querySelector('[data-coach="program-error"]')).not.toBeNull());
    expect(container.querySelector('[data-coach="program-error"]')?.textContent).toBe(
      `Library already has ${COACH_PROGRAMS_MAX} programs — delete one you do not need.`,
    );
  });

  it('EN: ошибка пустого имени, подтверждения удаления и «Забыть всех»', async () => {
    seed(1);
    const { container } = render(<ProfileCoachTab />);

    act(() => {
      setLocale('en');
    });

    // Ошибка формы — на языке интерфейса.
    fireEvent.click(container.querySelector('[data-coach="save"]') as HTMLElement);
    expect(container.querySelector('[data-coach="error"]')?.textContent).toContain('Name is required');

    // Удаление карточки: первый клик только спрашивает, подсказка и кнопки — EN.
    fireEvent.click(container.querySelector('[data-coach="delete"]') as HTMLElement);
    expect(container.querySelector('[data-coach="delete"]')?.textContent).toBe('Yes, delete');
    expect(container.querySelector('[data-coach="delete-cancel"]')?.textContent).toBe('Keep');
    expect(container.querySelector('[data-coach="delete-hint"]')?.textContent).toContain('removes only the card');
    expect(container.querySelector('[data-coach="delete-cloud-hint"]')?.textContent).toContain('from the cloud');
    // Дожидаемся ленивого подсчёта базы: у пустого пространства кнопка
    // «Удалить и его данные» исчезает — иначе async-обновление утечёт за тест.
    await waitFor(() => expect(container.querySelector('[data-coach="delete-with-data"]')).toBeNull(), {
      timeout: 5000,
    });
    fireEvent.click(container.querySelector('[data-coach="delete-cancel"]') as HTMLElement);

    // «Забыть всех»: первый клик — подтверждение.
    fireEvent.click(container.querySelector('[data-coach="forget-all"]') as HTMLElement);
    expect(container.querySelector('[data-coach="forget-all"]')?.textContent).toBe('Yes, forget everyone');
    expect(container.querySelector('[data-coach="forget-all-cancel"]')?.textContent).toBe('Keep');
    expect(container.querySelector('[data-coach="forget-all-hint"]')?.textContent).toContain('Deletes athlete data');
    fireEvent.click(container.querySelector('[data-coach="forget-all-cancel"]') as HTMLElement);

    // Возврат к RU обновляет и ошибку формы остаётся как была создана, а запросы — снова русские.
    act(() => {
      setLocale('ru');
    });
    expect(container.querySelector('[data-coach="delete"]')?.textContent).toBe('Удалить');
    expect(container.querySelector('[data-coach="forget-all"]')?.textContent).toBe('Забыть всех атлетов');
    expect(container.querySelector('[data-coach="program-import-label"]')?.textContent).toBe('Из файла');
  });

  it('EN: пустое состояние списка переводится и возвращается', () => {
    seed(0);
    const { container } = render(<ProfileCoachTab />);
    act(() => {
      setLocale('en');
    });
    expect(container.querySelector('[data-coach="athletes-empty"]')?.textContent).toContain('No athletes yet');
    act(() => {
      setLocale('ru');
    });
    expect(container.querySelector('[data-coach="athletes-empty"]')?.textContent).toContain('Пока ни одного атлета');
  });

  it('EN: комментарий к неделе и даты карточки в en-US (formatProfileDate)', () => {
    seed(1);
    const sid = athleteSpaceId('a1');
    let reg = upsertSpace(emptyRegistry(), { id: sid, athleteId: 'a1', label: 'Атлет 1' }).registry;
    reg = touchSpaceOpened(reg, sid, '2026-11-03T09:00:00.000Z');
    writeRegistryToStorage(reg);
    localStorage.setItem(`${ATHLETE_SPACE_PREFIX}${sid}__he_profile_v2`, '{"name":"Атлет 1"}');
    _resetDataSpaceCache();

    const { container } = render(<ProfileCoachTab />);

    act(() => {
      setLocale('en');
    });

    const facts = container.querySelector('[data-coach="space-facts"]')?.textContent ?? '';
    expect(facts).toContain('own data: yes');
    expect(facts).toContain('last opened 11/03/26');

    expect(container.querySelector('[data-coach="week-comment-open"]')?.textContent).toBe('Week comment');
    fireEvent.click(container.querySelector('[data-coach="week-comment-open"]') as HTMLElement);
    const editor = container.querySelector('[data-coach="week-comment-editor"]') as HTMLElement;
    expect(editor.textContent).toContain('Week comment');
    expect(editor.querySelector('textarea')?.getAttribute('placeholder')).toBe(
      'What matters this week: sleep, pain, requests',
    );
    expect(container.querySelector('[data-coach="week-comment-save"]')?.textContent).toBe('Save');
    expect(container.querySelector('[data-coach="week-comment-cancel"]')?.textContent).toBe('Cancel');
    fireEvent.click(container.querySelector('[data-coach="week-comment-save"]') as HTMLElement);
    expect(editor.textContent).toContain('Empty comments are not saved.');

    act(() => {
      setLocale('ru');
    });
    expect(container.querySelector('[data-coach="week-comment-save"]')?.textContent).toBe('Сохранить');
    expect(container.querySelector('[data-coach="space-facts"]')?.textContent).toBe(
      'свои данные: есть · открывался 03.11.26',
    );
  });

  it('EN: экран блокировки PIN переводится и возвращается в RU', async () => {
    seed(1);
    const { settings } = await createCoachLock('2468', { salt: 'fixed' });
    writeCoachLock(localStorage, settings!);
    const { container } = render(<ProfileCoachTab />);

    expect(container.querySelector('[data-coach="locked"]')?.textContent).toContain('Профиль тренера заблокирован');
    act(() => {
      setLocale('en');
    });
    const locked = container.querySelector('[data-coach="locked"]') as HTMLElement;
    expect(locked.textContent).toContain('Coach profile is locked');
    expect(container.querySelector('[data-coach="lock-unlock"]')?.textContent).toBe('Open');
    expect(container.querySelector('[data-coach="lock-reset-ask"]')?.textContent).toBe(
      'Forgot PIN? Reset coach access',
    );

    fireEvent.click(container.querySelector('[data-coach="lock-reset-ask"]') as HTMLElement);
    expect(container.querySelector('[data-coach="lock-reset-confirm"]')?.textContent).toContain('Reset coach access?');
    expect(container.querySelector('[data-coach="lock-reset-confirm-btn"]')?.textContent).toBe('Reset access');
    expect(container.querySelector('[data-coach="lock-reset-cancel"]')?.textContent).toBe('Keep PIN');

    act(() => {
      setLocale('ru');
    });
    expect(container.querySelector('[data-coach="lock-unlock"]')?.textContent).toBe('Открыть');
    expect(container.querySelector('[data-coach="lock-reset-confirm-btn"]')?.textContent).toBe('Сбросить доступ');
    expect(container.querySelector('[data-coach="lock-reset-cancel"]')?.textContent).toBe('Оставить PIN');
  });
});
