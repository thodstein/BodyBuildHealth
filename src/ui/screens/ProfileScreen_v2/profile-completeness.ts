/**
 * profile-completeness.ts — единый источник правды для заполнения профиля.
 *
 * Используется в ProfileHero (полоса заполнения, CTA «Дозаполнить», переход к
 * первой незаполненной секции) и в nav-badges (дот профиля в нижнем навбаре).
 * 13 проверок и их порядок сохранены 1-в-1 ради совместимости с прежними
 * расчётами; новые проверки добавлять только в конец.
 *
 * Здесь же лёгкие хелперы последнего веса из дневника и открытия секции
 * вкладки «Пользователь» (без тяжёлых импортов: модуль тянет nav-badges).
 */

/** Порог дот-бейджа профиля в навбаре (совпадает с логикой hero). */
export const PROFILE_BADGE_THRESHOLD = 50;

export interface CompletenessCheck {
  pick: (s: any) => unknown;
  /** id аккордеона на вкладке «Пользователь». */
  section: string;
}

/** Проверки заполнения профиля в порядке важности + раздел-аккордеон вкладки «Пользователь». */
export const COMPLETENESS_CHECKS: CompletenessCheck[] = [
  { pick: (s) => s.personal?.age, section: 'profile-section-1-1' },
  { pick: (s) => s.personal?.sex, section: 'profile-section-1-1' },
  { pick: (s) => s.personal?.height, section: 'profile-section-1-1' },
  { pick: (s) => s.personal?.weight, section: 'profile-section-1-1' },
  { pick: (s) => s.training?.primaryGoal, section: 'profile-section-1-7' },
  { pick: (s) => s.training?.level, section: 'profile-section-1-7' },
  { pick: (s) => s.training?.daysPerWeek, section: 'profile-section-1-7' },
  { pick: (s) => s.lifestyle?.sleepHours, section: 'profile-section-1-4' },
  { pick: (s) => s.lifestyle?.stressLevel, section: 'profile-section-1-4' },
  { pick: (s) => s.health?.bpStage, section: 'profile-section-1-2' },
  { pick: (s) => s.nutrition?.dietType, section: 'profile-section-1-3' },
  { pick: (s) => s.nutrition?.proteinPerKg, section: 'profile-section-1-3' },
  { pick: (s) => s.goals?.primaryGoal, section: 'profile-section-1-6' },
];

/** Количество проверок заполнения (для «filled/13» в hero). */
export const COMPLETENESS_FIELDS = COMPLETENESS_CHECKS.length;

export interface ProfileCompletenessGap {
  percent: number;
  filled: number;
  /** Первая незаполненная секция; undefined, если профиль заполнен. */
  firstSection?: string;
}

/** Заполнение профиля 0–100% + первая незаполненная секция. */
export function calcProfileGap(settings: unknown): ProfileCompletenessGap {
  if (!settings) {
    return { percent: 0, filled: 0, firstSection: COMPLETENESS_CHECKS[0].section };
  }
  const s = (settings || {}) as any;
  let filled = 0;
  let firstSection: string | undefined;
  for (const check of COMPLETENESS_CHECKS) {
    const v = check.pick(s);
    if (v !== undefined && v !== null && v !== '') filled += 1;
    else if (!firstSection) firstSection = check.section;
  }
  return {
    percent: Math.round((filled / COMPLETENESS_FIELDS) * 100),
    filled,
    firstSection,
  };
}

/* ── Последний вес из дневника ── */

const WEIGHT_LOG_KEY = 'he_weight_log';

/**
 * Последний (по дате) вес из канонического дневника `he_weight_log`
 * (`[{ date: 'YYYY-MM-DD', weight: kg }]`). Нет/битые данные → null.
 * Лёгкое чтение без загрузки движков: hero и цели не должны тянуть дневники.
 */
export function readLatestDiaryWeight(): number | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(WEIGHT_LOG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    let latestDate = '';
    let latestWeight: number | null = null;
    for (const entry of parsed as any[]) {
      if (!entry || typeof entry !== 'object') continue;
      const date = typeof entry.date === 'string' ? entry.date : '';
      const weight = typeof entry.weight === 'number' ? entry.weight : Number(entry.weight);
      if (!date || !Number.isFinite(weight) || weight <= 0) continue;
      if (latestWeight === null || date > latestDate) {
        latestDate = date;
        latestWeight = weight;
      }
    }
    return latestWeight;
  } catch {
    return null;
  }
}

/* ── Переход к секции вкладки «Пользователь» ── */

const PROFILE_ACCORDION_OPEN_EVENT = 'profile-accordion-open';
const SECTION_OPEN_TIMEOUT_MS = 6000;
const SECTION_OPEN_RETRY_MS = 120;

let cancelActiveSectionOpen: (() => void) | null = null;

/** Отменить ожидающее открытие секции (тесты / крайние случаи). */
export function cancelPendingProfileSectionOpen(): void {
  const cancel = cancelActiveSectionOpen;
  cancelActiveSectionOpen = null;
  if (!cancel) return;
  try {
    cancel();
  } catch {
    /* ignore */
  }
}

/**
 * Открывает аккордеон на вкладке «Пользователь» после переключения вкладки.
 *
 * Hero размонтируется сразу при выборе вкладки, а ленивый чанк
 * ProfileUserTab монтируется асинхронно, поэтому наблюдатель живёт на уровне
 * модуля до успеха или короткого таймаута (6 с) и сам себя убирает:
 *  • MutationObserver ловит появление секции/смену data-open;
 *  • короткий интервал повторяет событие `profile-accordion-open`, пока
 *    AccordionSection не подпишется (эффект после первого рендера);
 *  • после data-open="true" один раз скроллит к секции и всё чистит.
 */
export function openProfileSection(section: string | undefined, opts?: { timeoutMs?: number }): void {
  if (!section) return;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  cancelPendingProfileSectionOpen();

  const timeoutMs = opts?.timeoutMs ?? SECTION_OPEN_TIMEOUT_MS;
  let finished = false;
  let scrolled = false;
  let observer: MutationObserver | null = null;
  let retryTimer: ReturnType<typeof setInterval> | null = null;
  let deadlineTimer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (finished) return;
    finished = true;
    if (observer) {
      try {
        observer.disconnect();
      } catch {
        /* ignore */
      }
      observer = null;
    }
    if (retryTimer !== null) {
      clearInterval(retryTimer);
      retryTimer = null;
    }
    if (deadlineTimer !== null) {
      clearTimeout(deadlineTimer);
      deadlineTimer = null;
    }
    try {
      window.removeEventListener('pagehide', cleanup);
    } catch {
      /* ignore */
    }
    if (cancelActiveSectionOpen === cleanup) cancelActiveSectionOpen = null;
  };

  const scrollToSection = (el: HTMLElement) => {
    if (scrolled) return;
    scrolled = true;
    try {
      el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch {
      /* старый WebView */
    }
  };

  const attempt = () => {
    if (finished) return;
    try {
      const el = document.getElementById(section);
      if (!el) return;
      if (el.getAttribute('data-open') === 'true') {
        scrollToSection(el);
        cleanup();
        return;
      }
      window.dispatchEvent(new CustomEvent(PROFILE_ACCORDION_OPEN_EVENT, { detail: section }));
      // Синхронный обработчик (уже смонтированный аккордеон или тест) мог
      // раскрыть секцию прямо во время dispatchEvent.
      if (el.getAttribute('data-open') === 'true') {
        scrollToSection(el);
        cleanup();
      }
    } catch {
      /* ignore */
    }
  };

  cancelActiveSectionOpen = cleanup;
  try {
    window.addEventListener('pagehide', cleanup);
  } catch {
    /* ignore */
  }

  try {
    if (typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(attempt);
      const target = document.body || document.documentElement;
      if (target) {
        observer.observe(target, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-open'],
        });
      }
    }
  } catch {
    observer = null;
  }

  retryTimer = setInterval(attempt, SECTION_OPEN_RETRY_MS);
  deadlineTimer = setTimeout(cleanup, timeoutMs);
  attempt();
}
