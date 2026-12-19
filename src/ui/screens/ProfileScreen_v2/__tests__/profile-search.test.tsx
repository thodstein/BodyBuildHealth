/**
 * profile-search.test.tsx — F7: глобальный поиск по профилю.
 * Проверяем: кнопку поиска в hero, портал/фокус/scroll-lock/клавиатуру,
 * поиск по реальным источникам (заметки/задачи/дневники/атлеты/отчёты),
 * переходы и закрытие (Escape, Android Back, кнопка), пустые состояния.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProfileHero } from '../ProfileHero';
import { ProfileScreen_v2 } from '../ProfileScreen_v2';
import { ProfileSearchOverlay } from '../ProfileSearchOverlay';
import {
  PROFILE_SEARCH_EVENT,
  PROFILE_SEARCH_REPORT_SOURCES,
  PROFILE_SEARCH_GROUP_LIMIT,
} from '../profile-search-index';
import { REPORT_SOURCES } from '../ProfileReportsTab';
import {
  addCoachNote,
  emptyCoachNotes,
  readCoachNotes,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';
import {
  addCoachTask,
  completeCoachTask,
  emptyCoachPlanner,
  writeCoachPlanner,
} from '../../../../engines/coach/coach-planner.engine';
import { addCoachAthlete, emptyCoachState, writeCoachState } from '../../../../engines/coach/coach-mode.engine';
import { runBackInterceptors } from '../../../../core/native-bridge';

function seedFixtures() {
  let notes = emptyCoachNotes();
  notes = addCoachNote(
    notes,
    {
      title: 'План сушки',
      body: 'Снизить калории и добавить магний',
      tags: ['питание'],
      dueAt: '2026-12-20',
      priority: 'high',
    },
    { id: 'n1' },
  ).store;
  notes = addCoachNote(
    notes,
    { title: 'План тренировок', body: 'Тренировок на неделю: четыре', tags: ['зал'] },
    { id: 'n2' },
  ).store;
  writeCoachNotes(localStorage, notes);

  let planner = emptyCoachPlanner();
  planner = addCoachTask(
    planner,
    { title: 'Тренировка ног', date: '2026-12-10', time: '18:00', note: 'Приседания со штангой', tags: ['зал'] },
    { id: 't1' },
  ).store;
  planner = addCoachTask(
    planner,
    { title: 'Сдать анализы', date: '2026-12-12', note: 'Кровь на ферритин' },
    { id: 't2' },
  ).store;
  planner = completeCoachTask(planner, 't2');
  writeCoachPlanner(localStorage, planner);

  let coach = emptyCoachState();
  coach = addCoachAthlete(
    coach,
    {
      name: 'Иван Петров',
      direction: 'пауэрлифтинг',
      goal: 'сила',
      group: 'вечерняя',
      tags: ['силовой'],
      note: 'Тянет спину',
    },
    { id: 'a1' },
  ).state;
  writeCoachState(localStorage, coach);

  localStorage.setItem(
    'he_sleep_diary',
    JSON.stringify([{ date: '2026-12-10', hours: 8, quality: 4, notes: 'Хороший сон после магния' }]),
  );
  localStorage.setItem(
    'he_bp_diary',
    JSON.stringify([{ date: '2026-12-09', systolic: 120, diastolic: 80, hr: 62, notes: 'Спокойное утро' }]),
  );
  localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-12-08', weight: 82.5, notes: 'Утренний вес' }]));
  localStorage.setItem(
    'he_injection_diary',
    JSON.stringify([
      { date: '2026-12-07', substance: 'Тестостерон', dose: '100 мг', zone: 'glute_dorsal', notes: 'Без боли' },
    ]),
  );
  localStorage.setItem(
    'he_health_diary',
    JSON.stringify([
      { date: '2026-12-06', notes: 'Колено почти не беспокоит', pain: { totalScore: 12, zones: {} }, symptoms: [] },
    ]),
  );
  localStorage.setItem(
    'he_cardio_sessions',
    JSON.stringify([
      { id: 'c1', date: '2026-12-05', type: 'zone2', durationMin: 40, sport: 'run', notes: 'Бег на дорожке' },
    ]),
  );
  localStorage.setItem(
    'he_profile_reports',
    JSON.stringify([{ id: 'r1', date: '2026-12-01', title: 'Комплексный отчёт за декабрь', period: '7д' }]),
  );
  localStorage.setItem(
    'he_lab_reports',
    JSON.stringify([{ id: 'r2', date: '2026-12-02', title: 'Анализы крови после курса' }]),
  );
}

const overlayEl = () => document.body.querySelector('[data-profile-search-overlay="1"]') as HTMLElement | null;

const inputEl = () => screen.getByRole('combobox') as HTMLInputElement;

function openSearchEvent() {
  fireEvent(window, new CustomEvent(PROFILE_SEARCH_EVENT));
}

async function waitForResult(group: string): Promise<HTMLElement> {
  return await waitFor(() => {
    const el = document.body.querySelector(`[data-search-result="${group}"]`) as HTMLElement | null;
    expect(el, `результат группы ${group}`).not.toBeNull();
    return el as HTMLElement;
  });
}

beforeEach(() => {
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  document.body.style.overflow = '';
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  document.body.style.overflow = '';
});

describe('ProfileHero — кнопка поиска', () => {
  it('44px, aria-label «Поиск по профилю», шлёт he-profile-search-open и сохраняет контракты hero', () => {
    const onEvent = vi.fn();
    window.addEventListener(PROFILE_SEARCH_EVENT, onEvent);
    try {
      const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
      expect(container.querySelectorAll('.profile-hero-card')).toHaveLength(4);
      expect(container.querySelectorAll('.pf-quick-link')).toHaveLength(6);
      const btn = container.querySelector('.pf-hero-search') as HTMLElement | null;
      expect(btn).not.toBeNull();
      expect(btn!.getAttribute('aria-label')).toBe('Поиск по профилю');
      expect(parseInt(btn!.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
      expect(parseInt(btn!.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
      fireEvent.click(btn!);
      expect(onEvent).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(PROFILE_SEARCH_EVENT, onEvent);
    }
  });
});

describe('ProfileSearchOverlay — поиск по данным профиля', () => {
  it('открывается порталом в body: фокус, scroll lock, z-index выше дока, закрытие кнопкой', async () => {
    seedFixtures();
    const { container } = render(<ProfileSearchOverlay onNavigate={() => {}} />);
    expect(overlayEl()).toBeNull();

    openSearchEvent();
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    expect(container.querySelector('[data-profile-search-overlay]')).toBeNull();
    const overlay = overlayEl()!;
    expect(parseInt(overlay.style.zIndex, 10)).toBeGreaterThanOrEqual(2000);
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.activeElement).toBe(inputEl());

    // Закрытие кнопкой 44px возвращает скролл и убирает портал.
    const close = screen.getByLabelText('Закрыть поиск') as HTMLElement;
    expect(parseInt(close.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(parseInt(close.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(close);
    await waitFor(() => expect(overlayEl()).toBeNull());
    expect(document.body.style.overflow).toBe('');
  });

  it('находит заметки (включая срок), задачи (с бейджем done), дневники, атлетов и отчёты', async () => {
    seedFixtures();
    render(<ProfileSearchOverlay onNavigate={() => {}} />);
    openSearchEvent();
    await waitFor(() => expect(overlayEl()).not.toBeNull());

    // Заметки: регистронезависимый поиск + счётчик.
    fireEvent.change(inputEl(), { target: { value: 'ПЛАН' } });
    const noteResult = await waitForResult('notes');
    expect(noteResult.textContent).toContain('План');
    const notesGroup = document.body.querySelector('[data-search-group="notes"]') as HTMLElement;
    expect(notesGroup.querySelectorAll('[data-search-result="notes"]')).toHaveLength(2);
    expect(document.body.querySelector('[data-search-count]')?.textContent).toContain('Найдено: 2');
    expect(document.body.querySelector('[data-search-group-count="notes"]')?.textContent).toBe('2');
    for (const row of Array.from(notesGroup.querySelectorAll<HTMLElement>('[data-search-result="notes"]'))) {
      expect(parseInt(row.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    }

    // Заметка по сроку (dueAt) — дата ищется в формате ДД.ММ.ГГГГ.
    fireEvent.change(inputEl(), { target: { value: '20.12.2026' } });
    await waitFor(() => {
      expect(document.body.querySelector('[data-search-result="notes"]')?.textContent).toContain('План сушки');
    });

    // Задачи: поиск по заметке и бейдж «Выполнено» у закрытой.
    fireEvent.change(inputEl(), { target: { value: 'ферритин' } });
    const doneTask = await waitForResult('tasks');
    expect(doneTask.textContent).toContain('Сдать анализы');
    expect(doneTask.textContent).toContain('Выполнено');

    // Дневники: заметка записи сна.
    fireEvent.change(inputEl(), { target: { value: 'магния' } });
    const sleepResult = await waitForResult('diaries');
    expect(sleepResult.textContent).toContain('Сон');
    expect(sleepResult.textContent).toContain('Хороший сон после магния');

    // Атлеты.
    fireEvent.change(inputEl(), { target: { value: 'иван' } });
    const athleteResult = await waitForResult('athletes');
    expect(athleteResult.textContent).toContain('Иван Петров');

    // Архив отчётов (включая ключ he_lab_reports).
    fireEvent.change(inputEl(), { target: { value: 'анализы крови' } });
    const reportResult = await waitForResult('reports');
    expect(reportResult.textContent).toContain('Анализы крови после курса');
    expect(reportResult.textContent).toContain('Врач-отчёт');
  });

  it('storage/focus/visibility обновляют выдачу, пока оверлей открыт; фокус возвращается при закрытии', async () => {
    seedFixtures();
    render(
      <>
        <button type="button" data-testid="search-opener">
          Открыть
        </button>
        <ProfileSearchOverlay onNavigate={() => {}} />
      </>,
    );
    const opener = screen.getByTestId('search-opener');
    opener.focus();
    expect(document.activeElement).toBe(opener);

    openSearchEvent();
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    expect(document.activeElement).toBe(inputEl());

    fireEvent.change(inputEl(), { target: { value: 'План' } });
    await waitForResult('notes');
    expect(document.body.querySelectorAll('[data-search-result="notes"]')).toHaveLength(2);

    const addPlanNote = (id: string, title: string) => {
      let notes = readCoachNotes(localStorage);
      notes = addCoachNote(notes, { title, body: 'Добавлено во время открытого поиска' }, { id }).store;
      writeCoachNotes(localStorage, notes);
    };

    addPlanNote('n3', 'План воды');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_coach_notes' }));
    });
    await waitFor(() => {
      expect(document.body.querySelectorAll('[data-search-result="notes"]')).toHaveLength(3);
    });

    addPlanNote('n4', 'План фокуса');
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => {
      expect(document.body.querySelectorAll('[data-search-result="notes"]')).toHaveLength(4);
    });

    addPlanNote('n5', 'План видимости');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(document.body.querySelectorAll('[data-search-result="notes"]')).toHaveLength(5);
    });
    expect(document.body.querySelector('[data-search-count]')?.textContent).toContain('Найдено: 5');

    // Закрытие возвращает фокус туда, откуда открыли поиск.
    fireEvent.click(screen.getByLabelText('Закрыть поиск'));
    await waitFor(() => expect(overlayEl()).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it('клик по результату вызывает нужную навигацию и закрывает оверлей', async () => {
    seedFixtures();
    const onNavigate = vi.fn();
    const onOpenDiary = vi.fn();
    const onOpenReportsArchive = vi.fn();
    render(
      <ProfileSearchOverlay
        onNavigate={onNavigate}
        onOpenDiary={onOpenDiary}
        onOpenReportsArchive={onOpenReportsArchive}
      />,
    );

    openSearchEvent();
    await waitFor(() => expect(inputEl()).toBeTruthy());

    // Заметка → notes с динамическим subtab нужной заметки.
    fireEvent.change(inputEl(), { target: { value: 'План сушки' } });
    fireEvent.click(await waitForResult('notes'));
    expect(onNavigate).toHaveBeenLastCalledWith('note:n1');
    expect(overlayEl()).toBeNull();

    // Задача → calendar с динамическим subtab даты и id задачи.
    openSearchEvent();
    await waitFor(() => expect(inputEl()).toBeTruthy());
    fireEvent.change(inputEl(), { target: { value: 'приседания' } });
    fireEvent.click(await waitForResult('tasks'));
    expect(onNavigate).toHaveBeenLastCalledWith('task:2026-12-10:t1');
    expect(overlayEl()).toBeNull();

    // Атлет → athlete-log.
    openSearchEvent();
    await waitFor(() => expect(inputEl()).toBeTruthy());
    fireEvent.change(inputEl(), { target: { value: 'Иван' } });
    fireEvent.click(await waitForResult('athletes'));
    expect(onNavigate).toHaveBeenLastCalledWith('athlete-log');
    expect(overlayEl()).toBeNull();

    // Дневник → onOpenDiary(view).
    openSearchEvent();
    await waitFor(() => expect(inputEl()).toBeTruthy());
    fireEvent.change(inputEl(), { target: { value: 'Утренний вес' } });
    fireEvent.click(await waitForResult('diaries'));
    expect(onOpenDiary).toHaveBeenCalledWith('weight');
    expect(onNavigate).toHaveBeenCalledTimes(3);
    expect(overlayEl()).toBeNull();

    // Отчёт → onOpenReportsArchive().
    openSearchEvent();
    await waitFor(() => expect(inputEl()).toBeTruthy());
    fireEvent.change(inputEl(), { target: { value: 'Анализы крови' } });
    fireEvent.click(await waitForResult('reports'));
    expect(onOpenReportsArchive).toHaveBeenCalledTimes(1);
    expect(onOpenDiary).toHaveBeenCalledTimes(1);
    expect(overlayEl()).toBeNull();

    // Без onNavigate результат всё равно закрывает оверлей.
    cleanup();
    render(<ProfileSearchOverlay />);
    openSearchEvent();
    await waitFor(() => expect(inputEl()).toBeTruthy());
    fireEvent.change(inputEl(), { target: { value: 'План сушки' } });
    fireEvent.click(await waitForResult('notes'));
    expect(overlayEl()).toBeNull();
  });

  it('клавиатура: ArrowUp/Down/Enter, Escape, Android Back, focus trap и возврат скролла', async () => {
    seedFixtures();
    const onNavigate = vi.fn();
    render(<ProfileSearchOverlay onNavigate={onNavigate} />);

    openSearchEvent();
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    const input = inputEl();
    expect(document.activeElement).toBe(input);

    // Focus trap: Shift+Tab с поля → последний элемент (закрыть), Tab с него → поле.
    fireEvent.keyDown(input, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByLabelText('Закрыть поиск'));
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Tab' });
    expect(document.activeElement).toBe(input);

    // Общий тег «зал» даёт 2 группы: заметка (первая) и задача (вторая).
    fireEvent.change(input, { target: { value: 'зал' } });
    await waitFor(() => {
      expect(document.body.querySelector('[data-search-group="notes"]')).not.toBeNull();
      expect(document.body.querySelector('[data-search-group="tasks"]')).not.toBeNull();
    });
    expect(document.body.querySelector('[data-search-index="0"]')?.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    await waitFor(() =>
      expect(document.body.querySelector('[data-search-index="1"]')?.getAttribute('aria-selected')).toBe('true'),
    );
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    await waitFor(() =>
      expect(document.body.querySelector('[data-search-index="0"]')?.getAttribute('aria-selected')).toBe('true'),
    );
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    await waitFor(() =>
      expect(document.body.querySelector('[data-search-index="1"]')?.getAttribute('aria-selected')).toBe('true'),
    );
    // На второй строке (задача) Enter открывает календарь на конкретной задаче.
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onNavigate).toHaveBeenCalledWith('task:2026-12-10:t1');
    await waitFor(() => expect(overlayEl()).toBeNull());
    expect(document.body.style.overflow).toBe('');

    // Escape закрывает.
    openSearchEvent();
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    fireEvent.keyDown(inputEl(), { key: 'Escape' });
    await waitFor(() => expect(overlayEl()).toBeNull());

    // Android Back закрывает (LIFO-перехватчик useAndroidBackHandler).
    openSearchEvent();
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    act(() => {
      expect(runBackInterceptors()).toBe(true);
    });
    await waitFor(() => expect(overlayEl()).toBeNull());
    expect(document.body.style.overflow).toBe('');
  });

  it('пустой запрос, минимум 2 символа и «ничего не найдено»', async () => {
    seedFixtures();
    render(<ProfileSearchOverlay onNavigate={() => {}} />);
    openSearchEvent();
    await waitFor(() => expect(overlayEl()).not.toBeNull());

    expect(document.body.querySelector('[data-search-hint="empty"]')?.textContent).toContain('Поиск по профилю');
    expect(document.body.querySelector('[data-search-result]')).toBeNull();

    fireEvent.change(inputEl(), { target: { value: 'п' } });
    await waitFor(() => expect(document.body.querySelector('[data-search-hint="min"]')).not.toBeNull());
    expect(document.body.querySelector('[data-search-result]')).toBeNull();

    fireEvent.change(inputEl(), { target: { value: 'zzz-несуществует' } });
    await waitFor(() => expect(document.body.querySelector('[data-search-empty="1"]')).not.toBeNull());
    expect(document.body.querySelector('[data-search-empty="1"]')?.textContent).toContain('Ничего не найдено');
    expect(document.body.querySelector('[data-search-empty="1"]')?.textContent).toContain('zzz-несуществует');
  });

  it('список ключей архива отчётов синхронен с REPORT_SOURCES', () => {
    const pick = (src: { label: string; current: string; archiveKeys: string[]; desc: string; target: string }) => ({
      label: src.label,
      current: src.current,
      archiveKeys: src.archiveKeys,
      desc: src.desc,
      target: src.target,
    });
    expect(PROFILE_SEARCH_REPORT_SOURCES.map(pick)).toEqual(REPORT_SOURCES.map(pick));
  });

  it('лимит результатов на группу сохраняется, total считает все совпадения', async () => {
    let notes = emptyCoachNotes();
    for (let i = 0; i < PROFILE_SEARCH_GROUP_LIMIT + 3; i++) {
      notes = addCoachNote(notes, { title: `Однотипная заметка ${i}` }, { id: `many-${i}` }).store;
    }
    writeCoachNotes(localStorage, notes);
    render(<ProfileSearchOverlay onNavigate={() => {}} />);
    openSearchEvent();
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    fireEvent.change(inputEl(), { target: { value: 'однотипная' } });
    await waitFor(() => expect(document.body.querySelector('[data-search-group="notes"]')).not.toBeNull());
    const rows = document.body.querySelectorAll('[data-search-result="notes"]');
    expect(rows).toHaveLength(PROFILE_SEARCH_GROUP_LIMIT);
    expect(document.body.querySelector('[data-search-group-count="notes"]')?.textContent).toBe(
      `${PROFILE_SEARCH_GROUP_LIMIT} из ${PROFILE_SEARCH_GROUP_LIMIT + 3}`,
    );
    expect(document.body.querySelector('[data-search-count]')?.textContent).toContain(
      `Найдено: ${PROFILE_SEARCH_GROUP_LIMIT + 3}`,
    );
  });
});

describe('ProfileScreen_v2 — интеграция глобального поиска', () => {
  it('hero-поиск → заметка/дневник; поиск в шапке вкладки → архив отчётов и повторный прыжок в дневник', async () => {
    seedFixtures();
    const onNavigate = vi.fn();
    const { container } = render(<ProfileScreen_v2 onNavigate={onNavigate} />);

    const heroSearch = container.querySelector('.pf-hero-search') as HTMLElement | null;
    expect(heroSearch).not.toBeNull();
    expect(heroSearch!.getAttribute('aria-label')).toBe('Поиск по профилю');

    // 1) Заметка → onNavigate('note:n1'), оверлей закрыт, hero остаётся.
    fireEvent.click(heroSearch!);
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    expect(document.activeElement).toBe(inputEl());
    fireEvent.change(inputEl(), { target: { value: 'План сушки' } });
    fireEvent.click(await waitForResult('notes'));
    expect(onNavigate).toHaveBeenCalledWith('note:n1');
    expect(onNavigate).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(overlayEl()).toBeNull());

    // 2) Дневник → вкладка «Дневники» сразу открывает нужный дневник (weight).
    fireEvent.click(heroSearch!);
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    fireEvent.change(inputEl(), { target: { value: 'Утренний вес' } });
    fireEvent.click(await waitForResult('diaries'));
    await waitFor(() => expect(screen.getByLabelText('Раздел Дневники').getAttribute('data-active')).toBe('true'), {
      timeout: 10000,
    });
    await waitFor(() => expect(document.querySelector('.wd-diary')).not.toBeNull(), { timeout: 10000 });
    expect(onNavigate).toHaveBeenCalledTimes(1);

    // 3) Вкладка: кнопка поиска в шапке открывает тот же оверлей; отчёт ведёт в архив.
    const headSearch = container.querySelector('.pf-head-search') as HTMLElement | null;
    expect(headSearch).not.toBeNull();
    expect(parseInt(headSearch!.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(headSearch!);
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    fireEvent.change(inputEl(), { target: { value: 'Анализы крови' } });
    fireEvent.click(await waitForResult('reports'));
    await waitFor(() => expect(screen.getByLabelText('Раздел Отчёты').getAttribute('data-active')).toBe('true'));
    await waitFor(() => expect(screen.getByRole('tab', { name: /Архив/ }).getAttribute('aria-selected')).toBe('true'), {
      timeout: 10000,
    });

    // 4) Повторный прыжок из поиска в тот же дневник переоткрывает его (nonce).
    fireEvent.click(container.querySelector('.pf-head-search') as HTMLElement);
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    fireEvent.change(inputEl(), { target: { value: 'Утренний вес' } });
    fireEvent.click(await waitForResult('diaries'));
    await waitFor(() => expect(screen.getByLabelText('Раздел Дневники').getAttribute('data-active')).toBe('true'));
    await waitFor(() => expect(document.querySelector('.wd-diary')).not.toBeNull(), { timeout: 10000 });
    expect(onNavigate).toHaveBeenCalledTimes(1);
  }, 30000);
});
