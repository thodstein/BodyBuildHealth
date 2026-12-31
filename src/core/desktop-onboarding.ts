/**
 * desktop-onboarding.ts — шаги и статус онбординг-тура Windows-версии
 * (план Bioforge Atlas 3.0 §6.9, W5-28).
 *
 * Тур показывается один раз после первого запуска (или повторно из настроек/
 * F1). Статус лежит в `he_desktop_onboarding_v1` = `{ version: 1, doneAt }`:
 * `doneAt === null` — тур ещё не пройден (в т.ч. после сброса).
 */

export const ONBOARDING_STORAGE_KEY = 'he_desktop_onboarding_v1';

export interface OnboardingStep {
  id: string;
  titleRu: string;
  titleEn: string;
  textRu: string;
  textEn: string;
  /** CSS-селектор подсвечиваемого элемента или null (шаг без spotlight). */
  target: string | null;
}

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    id: 'titlebar',
    titleRu: 'Заголовок и крошки',
    titleEn: 'Title bar and crumbs',
    textRu:
      'Вверху — название раздела, кликабельные крошки «Раздел › Подраздел» и статус приложения. Из крошек можно вернуться к корню раздела.',
    textEn:
      'At the top you see the section name, clickable “Section › Subsection” crumbs and app status. Crumbs take you back to the section root.',
    target: '.d-titlebar',
  },
  {
    id: 'tabs',
    titleRu: 'Лента вкладок',
    titleEn: 'Tab rail',
    textRu:
      'Вкладки открываются рядом, закрепляются, перетаскиваются и закрываются. Закрытую вкладку можно вернуть через Ctrl+Shift+T.',
    textEn: 'Tabs open side by side, can be pinned, dragged and closed. Reopen a closed tab with Ctrl+Shift+T.',
    target: '.d-tab-rail',
  },
  {
    id: 'sidebar',
    titleRu: 'Навигация и избранное',
    titleEn: 'Navigation and favorites',
    textRu:
      'Боковая панель ведёт к разделам и избранному. Её можно свернуть, а любимые маршруты добавлять в избранное из вкладки или палитры.',
    textEn:
      'The sidebar leads to sections and favorites. Collapse it anytime and add favorite routes from a tab or the palette.',
    target: '.d-sidebar',
  },
  {
    id: 'palette',
    titleRu: 'Палитра команд',
    titleEn: 'Command palette',
    textRu:
      'Ctrl+K открывает палитру: поиск по разделам, действиям и данным, режимы > @ # / ? и быстрый переход по Enter.',
    textEn: 'Ctrl+K opens the palette: search sections, actions and data, switch modes > @ # / ? and jump with Enter.',
    target: '.d-command-trigger',
  },
  {
    id: 'split',
    titleRu: 'Две панели рядом',
    titleEn: 'Two panes side by side',
    textRu:
      'Ctrl+\\ делит рабочую область на две панели, F6 переключает фокус между ними, Ctrl+Shift+W закрывает вторую панель.',
    textEn: 'Ctrl+\\ splits the workspace into two panes, F6 switches focus, Ctrl+Shift+W closes the second pane.',
    target: null,
  },
  {
    id: 'quick-capture',
    titleRu: 'Быстрый ввод',
    titleEn: 'Quick capture',
    textRu:
      'Ctrl+Shift+N открывает быстрый ввод: «вес 82,5», «давление 120/80 пульс 64», «сон 7.5», «вода 300», «еда 450 ккал 40 б 20 ж 55 у», «заметка: …», «напомнить …».',
    textEn:
      'Ctrl+Shift+N opens quick capture: “weight 82.5”, “bp 120/80 pulse 64”, “sleep 7.5”, “water 300”, “meal 450 kcal 40 protein 20 fat 55 carbs”, “note: …”, “remind …”.',
    target: '.d-titlebar-add',
  },
];

export interface OnboardingState {
  version: 1;
  doneAt: number | null;
}

export type OnboardingStorage = Pick<Storage, 'getItem' | 'setItem'>;

function safeStorage(storage?: OnboardingStorage | null): OnboardingStorage | null {
  if (storage) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function defaultState(): OnboardingState {
  return { version: 1, doneAt: null };
}

function normalizeDoneAt(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.trunc(value) : null;
}

/** Читает статус онбординга; битый JSON/чужие значения → «не пройден». */
export function loadOnboardingState(storage?: OnboardingStorage | null): OnboardingState {
  const store = safeStorage(storage);
  if (!store) return defaultState();
  let raw: string | null = null;
  try {
    raw = store.getItem(ONBOARDING_STORAGE_KEY);
  } catch {
    return defaultState();
  }
  if (!raw || !raw.trim()) return defaultState();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return defaultState();
    const obj = parsed as { version?: unknown; doneAt?: unknown };
    if (obj.version !== 1) return defaultState();
    return { version: 1, doneAt: normalizeDoneAt(obj.doneAt) };
  } catch {
    return defaultState();
  }
}

/** Сохраняет статус онбординга (нормализованный) и возвращает его. */
export function saveOnboardingState(state: OnboardingState, storage?: OnboardingStorage | null): OnboardingState {
  const normalized: OnboardingState = {
    version: 1,
    doneAt: normalizeDoneAt(state?.doneAt),
  };
  const store = safeStorage(storage);
  if (store) {
    try {
      store.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      /* приватный режим/квота: статус живёт до перезапуска */
    }
  }
  return normalized;
}

/** Пройден ли онбординг. */
export function isOnboardingDone(storage?: OnboardingStorage | null): boolean {
  return loadOnboardingState(storage).doneAt !== null;
}

/** Отмечает онбординг пройденным (doneAt = now). */
export function markOnboardingDone(storage?: OnboardingStorage | null, now: number = Date.now()): OnboardingState {
  const stamp = typeof now === 'number' && Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
  return saveOnboardingState({ version: 1, doneAt: stamp }, storage);
}

/** Сбрасывает статус онбординга (кнопка «Повторить обучение»). */
export function resetOnboarding(storage?: OnboardingStorage | null): OnboardingState {
  return saveOnboardingState({ version: 1, doneAt: null }, storage);
}
