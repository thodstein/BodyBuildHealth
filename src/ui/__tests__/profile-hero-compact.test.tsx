/**
 * profile-hero-compact.test.tsx — главная профиля собрана в компактную
 * раскладку: 2×2 разделов и 3×2 быстрых переходов, без длинных описаний и
 * переполнения по вертикали на телефоне (контент прижат к низу, есть fallback
 * прокрутки только для очень маленьких экранов/ландшафта).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ProfileHero } from '../screens/ProfileScreen_v2/ProfileHero';
import { cancelPendingProfileSectionOpen } from '../screens/ProfileScreen_v2/profile-completeness';
import { _resetProfileModuleStateForTests } from '../../core/profile-manager';
import { localIsoDate, shiftIsoDate } from '../../core/local-date';
import {
  addCoachTask,
  completeCoachTask,
  emptyCoachPlanner,
  writeCoachPlanner,
} from '../../engines/coach/coach-planner.engine';
import { addCoachNote, emptyCoachNotes, trashCoachNote, writeCoachNotes } from '../../engines/coach/coach-notes.engine';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});
afterEach(() => {
  cancelPendingProfileSectionOpen();
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('ProfileHero — компактная главная', () => {
  it('помечана compact-раскладка, разделы 2×2 и быстрые переходы 3×2', () => {
    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
    const hero = container.querySelector('[data-hero-layout="compact"]');
    expect(hero).not.toBeNull();

    const nav = container.querySelector('.pf-hero-grid') as HTMLElement;
    expect(nav).not.toBeNull();
    expect(nav.style.display).toBe('grid');
    expect(nav.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');
    expect(nav.querySelectorAll('.profile-hero-card').length).toBe(4);

    const quick = container.querySelector('.pf-quick-grid') as HTMLElement;
    expect(quick).not.toBeNull();
    expect(quick.style.display).toBe('grid');
    expect(quick.style.gridTemplateColumns).toBe('repeat(3, minmax(0, 1fr))');
    expect(quick.querySelectorAll('.pf-quick-link').length).toBe(6);
  });

  it('все плитки — тач-цели ≥44px и без длинных описаний в теле карточки', () => {
    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
    for (const el of Array.from(container.querySelectorAll<HTMLElement>('.pf-quick-link'))) {
      expect(parseInt(el.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    }
    // Короткие описания разделов не раздувают плитку до нескольких строк.
    for (const card of Array.from(container.querySelectorAll<HTMLElement>('.profile-hero-card'))) {
      expect(parseInt(card.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
      const desc = card.querySelectorAll('div')[2]?.textContent || '';
      expect(desc.length).toBeLessThanOrEqual(40);
    }
    // Контент прижат к низу через marginTop:auto (шапка не обрезается, если
    // на маленьком экране появляется прокрутка).
    const body = container.querySelector('.pf-hero-body') as HTMLElement;
    expect(body.style.justifyContent).toBe('flex-start');
    const stack = container.querySelector('.pf-hero-stack') as HTMLElement;
    expect(stack).not.toBeNull();
    expect(stack.style.marginTop).toBe('auto');
  });

  it('CTA «Дозаполнить» показывается на web и просит открыть первый незаполненный раздел', async () => {
    // Настоящий аккордеон открывается на событие; здесь его замещаем, чтобы
    // проверить немедленное открытие и остановку наблюдателя без ожидания таймаутов.
    const section = document.createElement('div');
    section.id = 'profile-section-1-1';
    section.setAttribute('data-open', 'false');
    let scrollCalls = 0;
    section.scrollIntoView = () => {
      scrollCalls += 1;
    };
    document.body.appendChild(section);
    try {
      localStorage.setItem(
        'he_profile_v2',
        JSON.stringify({
          name: '',
          id: '',
          role: 'user',
          settings: { personal: {}, training: {}, lifestyle: {}, health: {}, nutrition: {}, goals: {}, pharma: {} },
        }),
      );
      const opened: string[] = [];
      const onOpen = (e: Event) => {
        opened.push(String((e as CustomEvent).detail));
        section.setAttribute('data-open', 'true');
      };
      window.addEventListener('profile-accordion-open', onOpen);
      _resetProfileModuleStateForTests();
      const onSelectTab = vi.fn();
      const { container, unmount } = render(<ProfileHero onSelectTab={onSelectTab} />);
      const cta = container.querySelector('.profile-hero-cta') as HTMLElement | null;
      expect(cta).not.toBeNull();
      fireEvent.click(cta as HTMLElement);
      expect(onSelectTab).toHaveBeenCalledWith('user');
      await waitFor(() => expect(opened).toContain('profile-section-1-1'), { timeout: 1500 });
      await waitFor(() => expect(scrollCalls).toBe(1), { timeout: 1500 });
      // После раскрытия секции наблюдатель остановлен: повторов события/скролла нет.
      await new Promise((r) => setTimeout(r, 250));
      expect(opened).toHaveLength(1);
      expect(scrollCalls).toBe(1);
      window.removeEventListener('profile-accordion-open', onOpen);
      unmount();
    } finally {
      section.remove();
    }
  });

  it('CTA: ленивая вкладка монтируется после размонтирования hero — секция всё равно открывается', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        name: '',
        id: '',
        role: 'user',
        settings: { personal: {}, training: {}, lifestyle: {}, health: {}, nutrition: {}, goals: {}, pharma: {} },
      }),
    );
    _resetProfileModuleStateForTests();
    const { container, unmount } = render(<ProfileHero onSelectTab={() => {}} />);
    const cta = container.querySelector('.profile-hero-cta') as HTMLElement | null;
    expect(cta).not.toBeNull();
    fireEvent.click(cta as HTMLElement);
    // ProfileScreen_v2 заменяет hero вкладкой: наблюдатель обязан пережить unmount.
    unmount();

    const section = document.createElement('div');
    section.id = 'profile-section-1-1';
    section.setAttribute('data-open', 'false');
    let scrollCalls = 0;
    section.scrollIntoView = () => {
      scrollCalls += 1;
    };
    const opened: string[] = [];
    const onOpen = (e: Event) => {
      opened.push(String((e as CustomEvent).detail));
      section.setAttribute('data-open', 'true');
    };
    try {
      // Секция появилась в DOM, но эффект аккордеона подписался на событие позже.
      document.body.appendChild(section);
      await new Promise((r) => setTimeout(r, 650));
      window.addEventListener('profile-accordion-open', onOpen);
      await waitFor(() => expect(opened).toContain('profile-section-1-1'), { timeout: 3000 });
      await waitFor(() => expect(scrollCalls).toBe(1), { timeout: 3000 });
      const count = opened.length;
      await new Promise((r) => setTimeout(r, 250));
      expect(opened).toHaveLength(count);
      expect(scrollCalls).toBe(1);
    } finally {
      window.removeEventListener('profile-accordion-open', onOpen);
      section.remove();
    }
  });

  it('заполненный профиль скрывает CTA «Дозаполнить»', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        name: '',
        id: '',
        role: 'user',
        settings: {
          personal: { age: 30, sex: 'male', height: 180, weight: 80 },
          training: { primaryGoal: 'bulk', level: 'intermediate', daysPerWeek: 4 },
          lifestyle: { sleepHours: 8, stressLevel: 3 },
          health: { bpStage: 'normal' },
          nutrition: { dietType: 'omni', proteinPerKg: 2 },
          goals: { primaryGoal: 'bulk' },
        },
      }),
    );
    _resetProfileModuleStateForTests();
    const { container } = render(<ProfileHero onSelectTab={() => {}} />);
    await waitFor(() => expect(container.querySelector('.profile-hero-cta')).toBeNull());
  });

  it('вес из дневника важнее personal.weight: hero показывает свежий вес/ИМТ и засчитывает вес в заполнение', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        name: 'Тест',
        id: '',
        role: 'user',
        settings: { personal: { age: 30, sex: 'male', height: 180, weight: 85, bodyFat: 15 } },
      }),
    );
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: '2026-12-01', weight: 83 },
        { date: '2026-12-10', weight: 79.5 },
        { date: '2026-11-20', weight: 86 },
      ]),
    );
    _resetProfileModuleStateForTests();
    const { container, unmount } = render(<ProfileHero onSelectTab={() => {}} />);
    await waitFor(() => expect(container.textContent).toContain('79.5 кг'));
    expect(container.textContent).not.toContain('85 кг');
    // ИМТ = 79.5 / 1.8² = 24.5
    expect(container.textContent).toContain('24.5');
    expect(container.textContent).toContain('4/13');
    unmount();

    // Без personal.weight вес дневника всё равно закрывает проверку веса (age+sex+height+weight = 4).
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        name: 'Тест',
        id: '',
        role: 'user',
        settings: { personal: { age: 30, sex: 'male', height: 180 } },
      }),
    );
    _resetProfileModuleStateForTests();
    const second = render(<ProfileHero onSelectTab={() => {}} />);
    await waitFor(() => expect(second.container.textContent).toContain('4/13'));
    expect(second.container.querySelector('.profile-hero')?.getAttribute('data-complete')).toBe('4');
    expect(second.container.textContent).toContain('79.5 кг');
  });

  it('фолбэк на personal.weight без дневника и aria-live у подписи синхронизации', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        name: 'Тест',
        id: '',
        role: 'user',
        settings: { personal: { age: 30, sex: 'male', height: 180, weight: 85 } },
      }),
    );
    _resetProfileModuleStateForTests();
    const { container } = render(<ProfileHero onSelectTab={() => {}} />);
    await waitFor(() => expect(container.textContent).toContain('85 кг'));
    // ИМТ = 85 / 1.8² = 26.2
    expect(container.textContent).toContain('26.2');
    const sync = container.querySelector('[role="status"][aria-live="polite"]') as HTMLElement | null;
    expect(sync).not.toBeNull();
    expect(sync?.textContent).toContain('Авто-сохранение');
  });

  it('без задач и заметок бейджи на плитках не показываются и ничего не ломают', async () => {
    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
    await waitFor(() => {
      expect(container.querySelectorAll('[data-quick-badge]')).toHaveLength(0);
      expect(container.querySelectorAll('.pf-quick-link')).toHaveLength(6);
      // CTA «Дозаполнить» доступна на всех платформах (включая web).
      expect(container.querySelector('.profile-hero-cta')).not.toBeNull();
    });
    const calendarTile = container.querySelector('.pf-quick-link[data-quick="calendar"]') as HTMLElement;
    const notesTile = container.querySelector('.pf-quick-link[data-quick="notes"]') as HTMLElement;
    expect(calendarTile.getAttribute('aria-label')).not.toContain('Задач на сегодня');
    expect(notesTile.getAttribute('aria-label')).not.toContain('Заметок к сроку');
  });

  it('плитка календаря считает незакрытые задачи на сегодня, плитка заметок — просроченные/сегодняшние', async () => {
    const today = localIsoDate();
    let planner = emptyCoachPlanner();
    planner = addCoachTask(planner, { title: 'Сегодня 1', date: today }, { id: 't1' }).store;
    planner = addCoachTask(planner, { title: 'Сегодня 2', date: today }, { id: 't2' }).store;
    planner = addCoachTask(planner, { title: 'Сделано', date: today }, { id: 't3' }).store;
    planner = completeCoachTask(planner, 't3');
    planner = addCoachTask(planner, { title: 'Завтра', date: shiftIsoDate(today, 1) }, { id: 't4' }).store;
    writeCoachPlanner(localStorage, planner);

    let notes = emptyCoachNotes();
    notes = addCoachNote(notes, { title: 'Срок сегодня', dueAt: today }, { id: 'n1' }).store;
    notes = addCoachNote(notes, { title: 'Просрочена', dueAt: shiftIsoDate(today, -1) }, { id: 'n2' }).store;
    notes = addCoachNote(notes, { title: 'Будущая', dueAt: shiftIsoDate(today, 1) }, { id: 'n3' }).store;
    notes = addCoachNote(notes, { title: 'В корзине', dueAt: today }, { id: 'n4' }).store;
    notes = trashCoachNote(notes, 'n4');
    writeCoachNotes(localStorage, notes);

    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-quick-badge="calendar"]')?.textContent).toBe('2'));
    const notesBadge = container.querySelector('[data-quick-badge="notes"]');
    expect(notesBadge?.textContent).toBe('2');
    expect(notesBadge?.getAttribute('aria-hidden')).toBe('true');

    const calendarTile = container.querySelector('.pf-quick-link[data-quick="calendar"]') as HTMLElement;
    expect(calendarTile.getAttribute('aria-label')).toContain('Календарь');
    expect(calendarTile.getAttribute('aria-label')).toContain('Задач на сегодня: 2');
    expect(parseInt(calendarTile.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    const notesTile = container.querySelector('.pf-quick-link[data-quick="notes"]') as HTMLElement;
    expect(notesTile.getAttribute('aria-label')).toContain('Заметок к сроку: 2');
    expect(container.querySelector('[data-quick-badge="journal"]')).toBeNull();
  });

  it('возврат к экрану обновляет счётчики на плитках (visibilitychange/focus)', async () => {
    const today = localIsoDate();
    let planner = emptyCoachPlanner();
    planner = addCoachTask(planner, { title: 'Сегодня 1', date: today }, { id: 't1' }).store;
    writeCoachPlanner(localStorage, planner);

    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-quick-badge="calendar"]')?.textContent).toBe('1'));

    // Пока экран в фоне, данные изменились (например, день перевалил за полночь).
    let next = addCoachTask(planner, { title: 'Сегодня 2', date: today }, { id: 't2' }).store;
    next = addCoachTask(next, { title: 'Сегодня 3', date: today }, { id: 't3' }).store;
    writeCoachPlanner(localStorage, next);
    let notes = emptyCoachNotes();
    notes = addCoachNote(notes, { title: 'Срок сегодня', dueAt: today }, { id: 'n1' }).store;
    writeCoachNotes(localStorage, notes);

    const desc = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    let state: DocumentVisibilityState = 'hidden';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      // Скрытая вкладка не пересчитывает.
      expect(container.querySelector('[data-quick-badge="calendar"]')?.textContent).toBe('1');

      state = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
      await waitFor(() => expect(container.querySelector('[data-quick-badge="calendar"]')?.textContent).toBe('3'));
      await waitFor(() => expect(container.querySelector('[data-quick-badge="notes"]')?.textContent).toBe('1'));
      const calendarTile = container.querySelector('.pf-quick-link[data-quick="calendar"]') as HTMLElement;
      expect(calendarTile.getAttribute('aria-label')).toContain('Задач на сегодня: 3');
      expect(container.querySelector('.pf-quick-link[data-quick="notes"]')?.getAttribute('aria-label')).toContain(
        'Заметок к сроку: 1',
      );
    } finally {
      if (desc) Object.defineProperty(document, 'visibilityState', desc);
      else delete (document as unknown as { visibilityState?: DocumentVisibilityState }).visibilityState;
    }
  });
});
