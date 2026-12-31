/**
 * ProfileHero — главный экран Профиля (компактная версия, помещается на телефон).
 *
 * Композиция сверху вниз (высота ~420–470px на 360×640):
 *  1) строка профиля: аватар + имя + краткая мета + undo;
 *  2) стеклянная полоса: заполнение профиля, ИМТ/жир, CTA «Дозаполнить»;
 *  3) 4 раздела сеткой 2×2 (Пользователь / Дневники / Отчёты / Настройки);
 *  4) «Быстрые переходы» сеткой 3×2 (Календарь, Заметки, Журнал, Режим
 *     тренера, Приём пищи, Уведомления).
 *
 * Hero-картинка остаётся фоном; контент прижат к низу над нижней навигацией,
 * а при очень маленьком экране/ландшафте прокручивается (overflow-y:auto).
 * Режим тренера, Календарь, Заметки и Журнал — самостоятельные экраны.
 */
import React, { useEffect, useState } from 'react';
import { HeroImg } from '../../HeroImg';
import {
  useProfileRefresh,
  getSnapshotsCount,
  undoLastSnapshot,
  hasStoredProfile,
  getFreshInstallSettings,
} from '../../../core/profile-manager';
import { onAnyProfileChange } from '../../../core/profile-events';
import { localIsoDate } from '../../../core/local-date';
import { Icon, type IconName } from '../../kit/Icon';
import { formatWeight, normalizeProfileUnits } from '../../../core/profile-units';
import { colors, withAlpha } from './ui';
import { COMPLETENESS_FIELDS, calcProfileGap, openProfileSection, readLatestDiaryWeight } from './profile-completeness';
import { coachSummary, readCoachState } from '../../../engines/coach/coach-mode.engine';
import { PROFILE_SEARCH_EVENT } from './profile-search-index';
import { ProfileAvatarButton } from './ProfileAvatarButton';
import { useLocale, pick } from '../../../data/interactions-labels';

const COACH_COLOR = '#22d3ee';

const coachDescForHero = (): string => {
  try {
    return coachSummary(readCoachState(typeof localStorage !== 'undefined' ? localStorage : null));
  } catch {
    return 'Атлеты, программы, неделя и напоминания';
  }
};

const safeLocalStorage = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

interface TabDef {
  id: 'user' | 'diaries' | 'reports' | 'settings';
  icon: IconName;
  label: string;
  labelEn: string;
  desc: string;
  descEn: string;
  color: string;
}

/** Основные разделы профиля. Инструменты тренера — отдельные экраны. */
const TABS: TabDef[] = [
  {
    id: 'user',
    icon: 'user',
    label: 'Пользователь',
    labelEn: 'User',
    desc: 'Параметры, здоровье, цели',
    descEn: 'Parameters, health, goals',
    color: colors.primary,
  },
  {
    id: 'diaries',
    icon: 'notebook',
    label: 'Дневники',
    labelEn: 'Diaries',
    desc: 'Сон, давление, вес, замеры',
    descEn: 'Sleep, BP, weight, measurements',
    color: colors.orange,
  },
  {
    id: 'reports',
    icon: 'chart',
    label: 'Отчёты',
    labelEn: 'Reports',
    desc: 'Для врача и тренера',
    descEn: 'For doctor and coach',
    color: colors.blue,
  },
  {
    id: 'settings',
    icon: 'sliders',
    label: 'Настройки',
    labelEn: 'Settings',
    desc: 'Уведомления, данные, APK',
    descEn: 'Notifications, data, APK',
    color: colors.purple,
  },
];

interface QuickLinkDef {
  id: string;
  /** Ключ навигации App (NAV_TARGETS). */
  screen: string;
  icon: IconName;
  label: string;
  labelEn: string;
  /** Короткая подпись на плитке (полная остаётся в aria-label). */
  tileLabel: string;
  tileLabelEn: string;
  desc: string;
  descEn: string;
  color: string;
}

/** Быстрые переходы в функции: ведут сразу в экран/действие, а не на hero. */
const QUICK_LINKS: QuickLinkDef[] = [
  {
    id: 'calendar',
    screen: 'planner',
    icon: 'clock',
    label: 'Календарь',
    labelEn: 'Calendar',
    tileLabel: 'Календарь',
    tileLabelEn: 'Calendar',
    desc: 'Задачи и события: тренировки, инъекции, БАДы, еда, анализы, взвешивание',
    descEn: 'Tasks and events: workouts, injections, supplements, food, labs, weigh-ins',
    color: '#60a5fa',
  },
  {
    id: 'notes',
    screen: 'notes',
    icon: 'file',
    label: 'Заметки',
    labelEn: 'Notes',
    tileLabel: 'Заметки',
    tileLabelEn: 'Notes',
    desc: 'Списки, сроки, теги, фото и голосовые заметки',
    descEn: 'Lists, due dates, tags, photos and voice notes',
    color: '#f59e0b',
  },
  {
    id: 'journal',
    screen: 'athlete-log',
    icon: 'activity',
    label: 'Журнал',
    labelEn: 'Journal',
    tileLabel: 'Журнал',
    tileLabelEn: 'Journal',
    desc: 'Подходы, вес тела и итоги по атлетам',
    descEn: 'Sets, body weight and athlete summaries',
    color: '#a78bfa',
  },
  {
    id: 'coach',
    screen: 'coach',
    icon: 'award',
    label: 'Режим тренера',
    labelEn: 'Coach mode',
    tileLabel: 'Режим тренера',
    tileLabelEn: 'Coach mode',
    desc: '',
    descEn: 'Athletes, programs, week and reminders',
    color: COACH_COLOR,
  },
  {
    id: 'add-meal',
    screen: 'add-meal',
    icon: 'bowl',
    label: 'Записать приём пищи',
    labelEn: 'Log a meal',
    tileLabel: 'Приём пищи',
    tileLabelEn: 'Meal',
    desc: 'Дневник питания — сразу к добавлению еды',
    descEn: 'Food diary — straight to adding food',
    color: colors.primary,
  },
  {
    id: 'notifications',
    screen: 'notifications',
    icon: 'bell',
    label: 'Уведомления',
    labelEn: 'Notifications',
    tileLabel: 'Уведомления',
    tileLabelEn: 'Notifications',
    desc: 'Напоминания и их параметры: время, дни, разрешения',
    descEn: 'Reminders and their settings: time, days, permissions',
    color: colors.blue,
  },
];

interface QuickCountState {
  status: 'loading' | 'ready' | 'error';
  count: number;
}

const INITIAL_QUICK_COUNTS: { calendar: QuickCountState; notes: QuickCountState } = {
  calendar: { status: 'loading', count: 0 },
  notes: { status: 'loading', count: 0 },
};

const GOAL_LABELS: Record<string, string> = {
  bulk: 'Набор',
  cut: 'Сушка',
  maintenance: 'Поддержка',
  strength: 'Сила',
  hypertrophy: 'Гипертрофия',
  rehab: 'Реабилитация',
  recomposition: 'Рекомпозиция',
  recomp: 'Рекомпозиция',
  health: 'Здоровье',
};

const GOAL_LABELS_EN: Record<string, string> = {
  bulk: 'Bulking',
  cut: 'Cutting',
  maintenance: 'Maintenance',
  strength: 'Strength',
  hypertrophy: 'Hypertrophy',
  rehab: 'Rehab',
  recomposition: 'Recomposition',
  recomp: 'Recomposition',
  health: 'Health',
};

type HeroSyncState =
  { kind: 'local' } | { kind: 'syncing' } | { kind: 'error' } | { kind: 'synced'; hhmm: string } | { kind: 'cloud' };

export const ProfileHero: React.FC<{
  onSelectTab: (id: TabDef['id']) => void;
  /** Переход на самостоятельный экран/действие (Календарь, Заметки, Журнал, Тренер, еда, уведомления). */
  onNavigate?: (screen: string) => void;
  /** Необязательный прямой обработчик поиска; без него hero шлёт событие PROFILE_SEARCH_EVENT. */
  onOpenSearch?: () => void;
}> = ({ onSelectTab, onNavigate, onOpenSearch }) => {
  const locale = useLocale();
  const openProfileSearch = () => {
    if (onOpenSearch) {
      onOpenSearch();
      return;
    }
    try {
      window.dispatchEvent(new CustomEvent(PROFILE_SEARCH_EVENT));
    } catch {
      /* среда без CustomEvent — поиск недоступен, но hero не падает */
    }
  };
  const profile = useProfileRefresh();
  // Свежая установка: getProfile() отдаёт демо-дефолты (30 лет / 70 кг / 15% жира).
  // Пока профиль ни разу не сохранён, hero не должен показывать их как введённые
  // данные — только реальные поля карточки тренера из активного пространства атлета.
  const settings = (hasStoredProfile() ? profile.settings || {} : getFreshInstallSettings()) as any;
  const p = settings.personal || {};
  const tr = settings.training || {};
  const ph = settings.pharma || {};
  const goals = settings.goals || {};

  const [completeness, setCompleteness] = useState(0);
  const [filledCount, setFilledCount] = useState(0);
  const [firstMissingSection, setFirstMissingSection] = useState<string | undefined>(undefined);
  const [undoAvailable, setUndoAvailable] = useState(false);
  const [syncState, setSyncState] = useState<HeroSyncState>({ kind: 'local' });
  // Последний вес из дневника важнее устаревшего personal.weight в профиле.
  const [diaryWeight, setDiaryWeight] = useState<number | null>(() => readLatestDiaryWeight());
  useEffect(() => {
    const refresh = () => setDiaryWeight(readLatestDiaryWeight());
    refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const unsubProfile = onAnyProfileChange(refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
      unsubProfile();
    };
  }, []);

  // Честный статус облачной синхронизации: не пишем «данные на устройстве»,
  // когда Kv-синк реально включён и синхронизирует.
  useEffect(() => {
    let off: (() => void) | undefined;
    let alive = true;
    void import('../../../core/cloud-kv')
      .then((m) => {
        if (!alive) return;
        off = m.onKvSyncStatus((s) => {
          try {
            // Облако активно, если синк реально запущен (idle/syncing) и
            // настроено — не только по APK-коду привязки: в Telegram токен
            // выводится из tg-идентичности без getLinkedTgToken().
            const cloudOn = m.isKvCloudConfigured() && m.isKvSyncEnabled();
            if (s.status === 'syncing') {
              setSyncState({ kind: 'syncing' });
            } else if (s.status === 'error') {
              setSyncState({ kind: 'error' });
            } else if (s.status === 'idle' && cloudOn) {
              const at = s.lastSyncAt ? new Date(s.lastSyncAt) : null;
              const hhmm =
                at && !Number.isNaN(at.getTime())
                  ? `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
                  : '';
              setSyncState(hhmm ? { kind: 'synced', hhmm } : { kind: 'cloud' });
            } else {
              setSyncState({ kind: 'local' });
            }
          } catch {
            /* ignore */
          }
        });
      })
      .catch(() => {
        /* облако — необязательный слой */
      });
    return () => {
      alive = false;
      if (off) off();
    };
  }, []);
  // Подпись карточки тренера должна меняться сразу после включения режима:
  // иначе человек включает его на вкладке, возвращается в hero и видит «Выключен».
  const [coachDesc, setCoachDesc] = useState<string>(coachDescForHero);
  useEffect(() => {
    const refresh = () => setCoachDesc(coachDescForHero());
    window.addEventListener('he-coach-mode', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('he-coach-mode', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  useEffect(() => {
    // Вес из дневника засчитывается в заполнение, даже если personal.weight ещё не введён.
    const gap = calcProfileGap({
      ...settings,
      personal: { ...(settings.personal || {}), weight: diaryWeight ?? settings.personal?.weight },
    });
    setCompleteness(gap.percent);
    setFilledCount(gap.filled);
    setFirstMissingSection(gap.firstSection);
  }, [settings, diaryWeight]);

  useEffect(() => {
    const refresh = () => setUndoAvailable(getSnapshotsCount() > 0);
    refresh();
    const unsub = onAnyProfileChange(refresh);
    return unsub;
  }, []);

  // Живые счётчики на плитках: незакрытые задачи на сегодня и заметки со
  // сроком (сегодня/просроченные). Движки грузим динамически, чтобы не
  // утяжелять hero-чанк. Пока модули грузятся — нейтральный скелет (не «0»);
  // ошибка загрузки/чтения — честный маркер, старые цифры после сбоя не виснут.
  const [quickCounts, setQuickCounts] = useState(INITIAL_QUICK_COUNTS);
  useEffect(() => {
    let alive = true;
    // Номер последнего запроса: поздний ответ/ошибка не перетирают свежий.
    let requestId = 0;
    const refresh = async () => {
      const id = (requestId += 1);
      try {
        const [plannerMod, notesMod] = await Promise.all([
          import('../../../engines/coach/coach-planner.engine'),
          import('../../../engines/coach/coach-notes.engine'),
        ]);
        if (!alive || id !== requestId) return;
        const today = localIsoDate();
        const storage = safeLocalStorage();
        let plannerState: QuickCountState;
        try {
          const store = plannerMod.readCoachPlanner(storage);
          plannerState = {
            status: 'ready',
            count: store.items.filter((t) => t.date === today && !t.done).length,
          };
        } catch {
          plannerState = { status: 'error', count: 0 };
        }
        let notesState: QuickCountState;
        try {
          const store = notesMod.readCoachNotes(storage);
          notesState = {
            status: 'ready',
            count: store.items.filter(
              (n) => !notesMod.isCoachNoteDeleted(n) && typeof n.dueAt === 'string' && n.dueAt <= today,
            ).length,
          };
        } catch {
          notesState = { status: 'error', count: 0 };
        }
        if (!alive || id !== requestId) return;
        setQuickCounts({ calendar: plannerState, notes: notesState });
      } catch {
        if (!alive || id !== requestId) return;
        setQuickCounts({
          calendar: { status: 'error', count: 0 },
          notes: { status: 'error', count: 0 },
        });
      }
    };
    void refresh();
    const onRefresh = () => {
      void refresh();
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') onRefresh();
    };
    window.addEventListener('storage', onRefresh);
    window.addEventListener('focus', onRefresh);
    window.addEventListener('he-coach-mode', onRefresh);
    document.addEventListener('visibilitychange', onVisibility);
    const unsubProfile = onAnyProfileChange(onRefresh);
    return () => {
      alive = false;
      window.removeEventListener('storage', onRefresh);
      window.removeEventListener('focus', onRefresh);
      window.removeEventListener('he-coach-mode', onRefresh);
      document.removeEventListener('visibilitychange', onVisibility);
      unsubProfile();
    };
  }, []);

  const sexIcon = p.sex === 'female' ? '♀' : p.sex === 'male' ? '♂' : '';

  const units = normalizeProfileUnits(settings.system?.preferredUnits);
  const effectiveWeight = diaryWeight ?? p.weight;
  const parts: string[] = [];
  if (p.age) parts.push(pick(locale, `${p.age} лет`, `${p.age} years`));
  if (effectiveWeight) parts.push(formatWeight(Number(effectiveWeight), units));
  if (p.bodyFat) parts.push(pick(locale, `${p.bodyFat}% жира`, `${p.bodyFat}% fat`));
  const goalCode = tr.primaryGoal || goals.primaryGoal || '';
  const goalLabel = goalCode ? pick(locale, GOAL_LABELS[goalCode], GOAL_LABELS_EN[goalCode]) || goalCode : '';

  const phaseBadge = ph.phase === 'course' ? { label: pick(locale, 'КУРС', 'CYCLE'), color: colors.warning } : null;
  const filled = filledCount;
  const fallbackInitial = pick(locale, 'П', 'P');
  const initials =
    (profile.name || fallbackInitial)
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || fallbackInitial;
  const syncLabel =
    syncState.kind === 'syncing'
      ? pick(locale, 'Авто-сохранение · синхронизация…', 'Auto-save · syncing…')
      : syncState.kind === 'error'
        ? pick(
            locale,
            'Авто-сохранение · облако недоступно, данные на устройстве',
            'Auto-save · cloud unavailable, data on device',
          )
        : syncState.kind === 'synced'
          ? pick(
              locale,
              `Авто-сохранение · облако синхронизировано ${syncState.hhmm}`,
              `Auto-save · cloud synced ${syncState.hhmm}`,
            )
          : syncState.kind === 'cloud'
            ? pick(locale, 'Авто-сохранение · облако подключено', 'Auto-save · cloud connected')
            : pick(locale, 'Авто-сохранение · данные на устройстве', 'Auto-save · data on device');
  const bmi =
    effectiveWeight && p.height && p.height > 0
      ? (Number(effectiveWeight) / Math.pow(Number(p.height) / 100, 2)).toFixed(1)
      : null;
  const barColor =
    completeness < 50 ? colors.danger : completeness < 80 ? colors.warning : 'var(--profile-accent, #34d399)';

  return (
    <div
      className="profile-hero pf-hero"
      data-complete={filled}
      data-hero-layout="compact"
      style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', flexDirection: 'column' }}
    >
      <HeroImg
        webp="/profile-hero.webp"
        src="/profile-hero.png"
        alt="Profile"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'center top',
        }}
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = 'none';
        }}
      />
      <div
        className="pf-hero-shade"
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(transparent 26%, rgba(0,0,0,0.28) 48%, rgba(0,0,0,0.72) 74%, rgba(0,0,0,0.9) 100%)',
        }}
      />
      <div
        className="pf-hero-body"
        style={{
          position: 'relative',
          zIndex: 2,
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-start',
          // APK-шелл уже резервирует --app-safe-top (max(env, tg, 32px)); на
          // web/TG переменной нет — работает fallback env(safe-area-inset-top).
          padding:
            'calc(max(var(--app-safe-top, 0px), env(safe-area-inset-top, 0px), var(--tg-safe-top, 0px)) + 8px) 12px calc(var(--nav-height, 68px) + max(env(safe-area-inset-bottom, 0px), var(--tg-safe-bottom, 0px), 8px) + 10px)',
          gap: 8,
          overflowY: 'auto',
          scrollbarWidth: 'none',
        }}
      >
        {/* marginTop:auto прижимает контент к низу на высоком экране, а при
            переполнении (ландшафт/большой шрифт) прокрутка начинается с
            самого верха — шапка профиля не обрезается. */}
        <div
          className="pf-hero-stack"
          data-hero-stack="1"
          style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}
        >
          {/* ── 1. Компактная строка профиля ── */}
          <div className="pf-hero-profile" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ProfileAvatarButton initials={initials} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <span
                  className="profile-hero-name"
                  style={{
                    fontSize: 20,
                    fontWeight: 900,
                    color: '#fff',
                    textShadow: '0 2px 12px rgba(0,0,0,0.85)',
                    letterSpacing: '-0.4px',
                    lineHeight: 1.1,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {profile.name || pick(locale, 'Профиль', 'Profile')}
                </span>
                {sexIcon && (
                  <span style={{ fontSize: 14, color: 'var(--profile-accent, #34d399)', flexShrink: 0 }}>
                    {sexIcon}
                  </span>
                )}
                {phaseBadge && (
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      padding: '2px 7px',
                      borderRadius: 999,
                      background: 'linear-gradient(135deg,#f59e0b,#f97316)',
                      color: '#0a0a0a',
                      flexShrink: 0,
                    }}
                  >
                    {phaseBadge.label}
                  </span>
                )}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: 'rgba(255,255,255,0.82)',
                  marginTop: 3,
                  textShadow: '0 1px 6px rgba(0,0,0,0.75)',
                  lineHeight: 1.25,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {parts.length > 0 || goalLabel
                  ? [parts.join(' · '), goalLabel].filter(Boolean).join(' · ')
                  : pick(locale, 'Заполните профиль, чтобы видеть сводку', 'Fill in your profile to see a summary')}
              </div>
            </div>
            <button
              type="button"
              className="pf-hero-search"
              data-hero-search="1"
              onClick={openProfileSearch}
              aria-label={pick(locale, 'Поиск по профилю', 'Search profile')}
              title={pick(locale, 'Поиск по профилю', 'Search profile')}
              style={{
                background: 'var(--surface-1, #12161d)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: 'var(--text, #f8fafc)',
                padding: 0,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 44,
                minWidth: 44,
                flexShrink: 0,
              }}
            >
              <Icon name="search" size={18} />
            </button>
            {undoAvailable && (
              <button
                type="button"
                onClick={() => {
                  undoLastSnapshot();
                  setUndoAvailable(getSnapshotsCount() > 0);
                }}
                title={pick(locale, 'Отменить последнее изменение', 'Undo last change')}
                aria-label={pick(locale, 'Отменить последнее изменение', 'Undo last change')}
                style={{
                  background: 'var(--surface-1, #12161d)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  color: 'var(--text, #f8fafc)',
                  padding: '8px 12px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  minHeight: 44,
                  minWidth: 44,
                  flexShrink: 0,
                }}
              >
                ↩
              </button>
            )}
          </div>

          {/* ── 2. Полоса прогресса + метрики (+ CTA дозаполнения) ── */}
          <div
            className="pf-hero-glass pf-hero-stats"
            style={{
              borderRadius: 'var(--ath-radius, 14px)',
              padding: '8px 10px',
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              boxShadow: 'var(--ath-shadow-card)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    justifyContent: 'space-between',
                    marginBottom: 4,
                  }}
                >
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      letterSpacing: '0.9px',
                      color: 'var(--text-dim, rgba(248,250,252,0.68))',
                    }}
                  >
                    {pick(locale, 'ЗАПОЛНЕНИЕ', 'COMPLETION')}
                  </span>
                  <span
                    style={{
                      fontSize: 12,
                      color: 'var(--text, #f8fafc)',
                      fontWeight: 800,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {completeness}%
                    <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted, rgba(248,250,252,0.58))' }}>
                      {' '}
                      · {filled}/{COMPLETENESS_FIELDS}
                    </span>
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={completeness}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={pick(locale, `Профиль заполнен на ${completeness}%`, `Profile ${completeness}% complete`)}
                  className="profile-hero-progress"
                  style={{
                    height: 6,
                    borderRadius: 99,
                    background: 'rgba(255,255,255,0.08)',
                    overflow: 'hidden',
                    boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.4)',
                  }}
                >
                  <div
                    style={{
                      width: `${completeness}%`,
                      height: '100%',
                      borderRadius: 99,
                      background: `linear-gradient(90deg, ${barColor}, ${barColor}cc)`,
                      transition: 'width 0.4s cubic-bezier(0.2,0.9,0.3,1)',
                    }}
                  />
                </div>
              </div>
              {(bmi || (typeof p.bodyFat === 'number' && p.bodyFat > 0)) && (
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  {bmi && (
                    <div
                      style={{
                        textAlign: 'center',
                        padding: '3px 8px',
                        borderRadius: 10,
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 800,
                          color: 'var(--text, #f8fafc)',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {bmi}
                      </div>
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          letterSpacing: '0.6px',
                          color: 'var(--text-muted, rgba(248,250,252,0.58))',
                        }}
                      >
                        {pick(locale, 'ИМТ', 'BMI')}
                      </div>
                    </div>
                  )}
                  {typeof p.bodyFat === 'number' && p.bodyFat > 0 && (
                    <div
                      style={{
                        textAlign: 'center',
                        padding: '3px 8px',
                        borderRadius: 10,
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 800,
                          color: 'var(--text, #f8fafc)',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {p.bodyFat}%
                      </div>
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          letterSpacing: '0.6px',
                          color: 'var(--text-muted, rgba(248,250,252,0.58))',
                        }}
                      >
                        {pick(locale, 'ЖИР', 'FAT')}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            {filled < COMPLETENESS_FIELDS && (
              <button
                type="button"
                onClick={() => {
                  onSelectTab('user');
                  openProfileSection(firstMissingSection);
                }}
                className="profile-hero-cta pf-hero-cta"
                style={{
                  width: '100%',
                  marginTop: 7,
                  padding: '8px 12px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 900,
                  color: 'var(--accent-contrast, #06231a)',
                  background: 'var(--accent-gradient, linear-gradient(135deg, #c9f73a, #00e68a))',
                  minHeight: 44,
                }}
              >
                {pick(locale, 'Дозаполнить профиль', 'Complete profile')}
                <Icon name="chevronRight" size={14} />
              </button>
            )}
          </div>

          {/* ── 3. 4 раздела профиля — сетка 2×2 ── */}
          <div
            role="navigation"
            aria-label={pick(locale, 'Разделы профиля', 'Profile sections')}
            className="profile-hero-nav pf-hero-nav pf-hero-grid"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}
          >
            {TABS.map((t) => (
              <div
                key={t.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectTab(t.id)}
                className="profile-hero-card pf-hero-card"
                data-id={t.id}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectTab(t.id);
                  }
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius, 14px)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  width: '100%',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  boxShadow: 'var(--ath-shadow-card)',
                  background: 'var(--surface-1, #12161d)',
                  minHeight: 58,
                }}
              >
                <div
                  aria-hidden="true"
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    color: t.color,
                    background: `linear-gradient(135deg, ${withAlpha(t.color, '30')}, ${withAlpha(t.color, '10')})`,
                    border: `1px solid ${withAlpha(t.color, '35')}`,
                  }}
                >
                  <Icon name={t.icon} size={17} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 800,
                      color: 'var(--text, #f8fafc)',
                      lineHeight: 1.15,
                      letterSpacing: '-0.1px',
                    }}
                  >
                    {pick(locale, t.label, t.labelEn)}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--text-dim, rgba(248,250,252,0.68))',
                      lineHeight: 1.25,
                      marginTop: 2,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {pick(locale, t.desc, t.descEn)}
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  style={{
                    color: t.color,
                    fontSize: 12,
                    fontWeight: 800,
                    flexShrink: 0,
                    opacity: 0.9,
                  }}
                >
                  <Icon name="chevronRight" size={14} />
                </span>
              </div>
            ))}
          </div>

          {/* ── 4. Быстрые переходы — компактная сетка 3×2 ── */}
          <div className="pf-quick" data-quick="root" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div
              style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: '1px',
                color: 'rgba(255,255,255,0.72)',
                paddingLeft: 2,
              }}
            >
              {pick(locale, 'БЫСТРЫЕ ПЕРЕХОДЫ', 'QUICK LINKS')}
            </div>
            <div
              role="navigation"
              aria-label={pick(locale, 'Быстрые переходы', 'Quick links')}
              className="pf-quick-grid"
              style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}
            >
              {QUICK_LINKS.map((q) => {
                const label = pick(locale, q.label, q.labelEn);
                const tileLabel = pick(locale, q.tileLabel, q.tileLabelEn);
                const desc = q.id === 'coach' ? pick(locale, coachDesc, q.descEn) : pick(locale, q.desc, q.descEn);
                const counter =
                  q.id === 'calendar' ? quickCounts.calendar : q.id === 'notes' ? quickCounts.notes : null;
                const badgeCount = counter?.status === 'ready' ? counter.count : 0;
                // Счётчик входит в доступное имя: бейдж aria-hidden, поэтому
                // без этого скринридер не узнал бы о задачах/заметках со сроком.
                const badgeAria =
                  counter?.status === 'ready' && badgeCount > 0
                    ? q.id === 'calendar'
                      ? pick(locale, ` · Задач на сегодня: ${badgeCount}`, ` · Tasks today: ${badgeCount}`)
                      : q.id === 'notes'
                        ? pick(locale, ` · Заметок к сроку: ${badgeCount}`, ` · Notes due: ${badgeCount}`)
                        : ''
                    : counter?.status === 'error'
                      ? pick(locale, ' · счётчик недоступен', ' · counter unavailable')
                      : '';
                return (
                  <button
                    key={q.id}
                    type="button"
                    className="pf-quick-link"
                    data-quick={q.id}
                    disabled={!onNavigate}
                    onClick={() => onNavigate?.(q.screen)}
                    aria-label={`${label}: ${desc}${badgeAria}`}
                    title={`${label}: ${desc}`}
                    style={{
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      textAlign: 'left',
                      width: '100%',
                      minHeight: 44,
                      padding: '6px 7px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      cursor: onNavigate ? 'pointer' : 'default',
                      border: `1px solid ${withAlpha(q.color, '30')}`,
                      background: 'var(--surface-1, #12161d)',
                      opacity: onNavigate ? 1 : 0.6,
                      color: 'var(--text, #f8fafc)',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 9,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        color: q.color,
                        background: withAlpha(q.color, '18'),
                        border: `1px solid ${withAlpha(q.color, '33')}`,
                      }}
                    >
                      <Icon name={q.icon} size={13} />
                    </span>
                    <span
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: 10,
                        fontWeight: 800,
                        lineHeight: 1.15,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {tileLabel}
                    </span>
                    {badgeCount > 0 && (
                      <span
                        aria-hidden="true"
                        data-quick-badge={q.id}
                        data-count={badgeCount}
                        style={{
                          position: 'absolute',
                          top: 3,
                          right: 4,
                          minWidth: 16,
                          height: 16,
                          padding: '0 4px',
                          boxSizing: 'border-box',
                          borderRadius: 999,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 10,
                          fontWeight: 900,
                          lineHeight: 1,
                          fontVariantNumeric: 'tabular-nums',
                          color: '#0a0a0a',
                          background: q.color,
                          border: '1px solid rgba(0,0,0,0.35)',
                        }}
                      >
                        {badgeCount > 99 ? '99+' : badgeCount}
                      </span>
                    )}
                    {counter && badgeCount === 0 && counter.status === 'loading' && (
                      <span
                        aria-hidden="true"
                        data-quick-badge-state="loading"
                        data-quick-counter={q.id}
                        style={{
                          position: 'absolute',
                          top: 3,
                          right: 4,
                          width: 16,
                          height: 16,
                          boxSizing: 'border-box',
                          borderRadius: 999,
                          background: 'rgba(255,255,255,0.14)',
                          border: '1px solid rgba(255,255,255,0.10)',
                        }}
                      />
                    )}
                    {counter && counter.status === 'error' && (
                      <span
                        aria-hidden="true"
                        data-quick-badge-state="error"
                        data-quick-counter={q.id}
                        style={{
                          position: 'absolute',
                          top: 3,
                          right: 4,
                          minWidth: 16,
                          height: 16,
                          padding: '0 4px',
                          boxSizing: 'border-box',
                          borderRadius: 999,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 10,
                          fontWeight: 900,
                          lineHeight: 1,
                          color: '#fca5a5',
                          background: 'rgba(239,68,68,0.18)',
                          border: '1px solid rgba(239,68,68,0.4)',
                        }}
                      >
                        !
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            role="status"
            aria-live="polite"
            style={{
              fontSize: 11,
              color: 'rgba(255,255,255,0.72)',
              textAlign: 'center',
              lineHeight: 1.2,
              letterSpacing: '0.2px',
            }}
          >
            {syncLabel}
          </div>
        </div>
      </div>
    </div>
  );
};
