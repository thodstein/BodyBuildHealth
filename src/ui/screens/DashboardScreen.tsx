/**
 * DashboardScreen.tsx — экран «Сегодня» (волна 18 / UI-W2a, дизайн-система v2).
 *
 * Ветвление платформ сохранено:
 *  - Windows-десктоп → ленивый `DesktopHome` («Пульт», отдельный чанк);
 *  - APK → `DashboardNative` (PRO-лендинг на виджетах);
 *  - web/Telegram → лента «Сегодня» на kit v2: hero-обложка с фото и
 *    ScreenHeader, линейка показаний StatRuler, 4 секции (чек-ин, тренировка,
 *    питание, здоровье) и плитки быстрых действий Quick Sheet.
 *
 * Данные — `dashboard-today-model.ts` (строго read-only, честные пустые
 * состояния, сбой источника помечается в `degraded`). Слушаем события дневников
 * (`DASHBOARD_TODAY_EVENTS`), фокус и возврат вкладки — показания обновляются
 * без перезапуска. i18n — RU/EN через useLocale/pick.
 */
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAppPlatform } from '../../core/app-platform';
import { DashboardNative } from './DashboardScreen.native';

/** Windows desktop: «Пульт» — отдельный desktop-only чанк (web/APK его не грузят). */
const DesktopHome = React.lazy(() => import('../desktop/DesktopHome'));
import { HeroImg } from '../HeroImg';
import { pick, useLocale } from '../../data/interactions-labels';
import type { Locale } from '../../data/interactions-labels';
import { Icon, LxBadge, LxButton, ScreenHeader, StatRuler, type StatItem } from '../kit';
import { QUICK_ACTIONS, pickLabel, type QuickActionId } from '../nav-registry';
import { logQuickWater } from '../native/quick-water';
import { DASHBOARD_TODAY_EVENTS, readDashboardToday, type DashboardToday } from '../dashboard-today-model';

type ScreenId =
  | 'dashboard'
  | 'pharma'
  | 'course'
  | 'peptides'
  | 'nutrition'
  | 'plan'
  | 'substances'
  | 'labs'
  | 'risks'
  | 'profile'
  | 'predictive'
  | 'marketplace'
  | 'articles'
  | 'assistant'
  | 'gamification'
  | 'fertility-pct'
  | 'reports'
  | 'integrations'
  | 'role-management'
  | 'support'
  | 'training'
  | 'training:runtime'
  | 'calendar'
  | 'notes'
  | 'health'
  | 'add-meal'
  | 'workout-log'
  | 'nutrition-diary'
  | 'profile-diaries'
  | 'profile-diary-measurements';

interface Props {
  onNavigate?: (screen: ScreenId) => void;
}

type LoadState = { status: 'ready'; data: DashboardToday } | { status: 'error' };

function loadToday(locale: Locale): LoadState {
  try {
    return { status: 'ready', data: readDashboardToday(locale) };
  } catch {
    return { status: 'error' };
  }
}

/** Целое с пробелами разрядов (8 400) — без Intl и локали браузера. */
function formatInt(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function formatOne(n: number): string {
  return String(Math.round(n * 10) / 10);
}

/** ISO `YYYY-MM-DD` → `DD.MM`. */
function formatDayMonth(iso: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[2]}.${m[1]}` : iso;
}

const HUB_ROWS: { id: 'labs' | 'risks' | 'pharma' | 'support'; screen: ScreenId; ru: string; en: string }[] = [
  { id: 'labs', screen: 'labs', ru: 'Анализы', en: 'Labs' },
  { id: 'risks', screen: 'risks', ru: 'Риски', en: 'Risks' },
  { id: 'pharma', screen: 'pharma', ru: 'Курс', en: 'Course' },
  { id: 'support', screen: 'support', ru: 'БАДы', en: 'Supplements' },
];

const LINKS: {
  id: 'profile' | 'marketplace' | 'articles';
  screen: ScreenId;
  icon: 'user' | 'bag' | 'bookOpen';
  ru: string;
  en: string;
}[] = [
  { id: 'profile', screen: 'profile', icon: 'user', ru: 'Профиль', en: 'Profile' },
  { id: 'marketplace', screen: 'marketplace', icon: 'bag', ru: 'Магазин', en: 'Store' },
  { id: 'articles', screen: 'articles', icon: 'bookOpen', ru: 'Статьи', en: 'Articles' },
];

const RU_SYMPTOMS = ['симптом', 'симптома', 'симптомов'] as const;

function ruPlural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(n));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function enPlural(n: number, one: string, many: string): string {
  return Math.abs(n) === 1 ? one : many;
}

/** Секция «Сегодня» на web/Telegram: обложка, показания, 4 секции и быстрые плитки. */
const DashboardTodayWeb: React.FC<Props> = ({ onNavigate }) => {
  const locale = useLocale();
  const [state, setState] = useState<LoadState>(() => loadToday(locale));
  const [waterPending, setWaterPending] = useState(false);
  const aliveRef = useRef(true);

  const refresh = useCallback(() => {
    setState(loadToday(locale));
  }, [locale]);

  // Смена языка перечитывает показания (строки хаба локализуются моделью).
  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    aliveRef.current = true;
    const onEvent = () => refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    for (const ev of DASHBOARD_TODAY_EVENTS) window.addEventListener(ev, onEvent);
    window.addEventListener('focus', onEvent);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      aliveRef.current = false;
      for (const ev of DASHBOARD_TODAY_EVENTS) window.removeEventListener(ev, onEvent);
      window.removeEventListener('focus', onEvent);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const onWater = useCallback(async () => {
    setWaterPending(true);
    try {
      await logQuickWater();
    } finally {
      if (aliveRef.current) {
        setWaterPending(false);
        refresh();
      }
    }
  }, [refresh]);

  const runQuick = useCallback(
    (id: QuickActionId) => {
      if (id === 'meal') return onNavigate?.('add-meal');
      if (id === 'water') return void onWater();
      if (id === 'workout') return onNavigate?.('workout-log');
      if (id === 'measure') return onNavigate?.('profile-diary-measurements');
      if (id === 'note') return onNavigate?.('notes');
      if (id === 'event') return onNavigate?.('calendar');
    },
    [onNavigate, onWater],
  );

  const data = state.status === 'ready' ? state.data : null;

  const stats: StatItem[] = useMemo(() => {
    if (!data) return [];
    const items: StatItem[] = [];
    const t = data.training;
    items.push({
      id: 'training',
      label: pick(locale, 'Тренировки', 'Workouts'),
      value: t.sessionsToday > 0 ? String(t.sessionsToday) : '—',
      hint: t.active
        ? pick(locale, 'идёт тренировка', 'session live')
        : t.sessionsToday > 0
          ? pick(locale, 'сегодня', 'today')
          : pick(locale, 'нет сегодня', 'none today'),
      tone: t.active ? 'accent' : t.sessionsToday > 0 ? 'ok' : 'neutral',
    });
    const n = data.nutrition;
    items.push({
      id: 'kcal',
      label: pick(locale, 'Ккал', 'Kcal'),
      value: n.kcal !== null ? formatInt(n.kcal) : '—',
      hint:
        n.kcalTarget !== null
          ? pick(locale, `из ${formatInt(n.kcalTarget)}`, `of ${formatInt(n.kcalTarget)}`)
          : pick(locale, 'дневник питания', 'food diary'),
      tone: n.kcal !== null && n.kcalTarget !== null && n.kcal > n.kcalTarget * 1.1 ? 'warn' : 'neutral',
    });
    items.push({
      id: 'water',
      label: pick(locale, 'Вода', 'Water'),
      value: n.waterMl > 0 ? formatInt(n.waterMl) : '—',
      hint:
        n.waterTargetMl !== null
          ? pick(locale, `мл из ${formatInt(n.waterTargetMl)}`, `ml of ${formatInt(n.waterTargetMl)}`)
          : pick(locale, 'мл', 'ml'),
      tone: n.waterTargetMl !== null && n.waterMl >= n.waterTargetMl ? 'ok' : 'neutral',
    });
    const h = data.health;
    items.push({
      id: 'symptoms',
      label: pick(locale, 'Симптомы', 'Symptoms'),
      value: h.activeSymptoms > 0 ? String(h.activeSymptoms) : '0',
      hint: h.activeSymptoms > 0 ? pick(locale, 'активных', 'active') : pick(locale, 'нет активных', 'none active'),
      tone: h.activeSymptoms > 0 ? 'warn' : 'neutral',
    });
    if (h.adherence7d !== null) {
      items.push({
        id: 'adherence',
        label: pick(locale, 'Приверженность', 'Adherence'),
        value: `${h.adherence7d}%`,
        hint: pick(locale, '7 дней', '7 days'),
        tone: h.adherence7d >= 80 ? 'ok' : h.adherence7d >= 50 ? 'warn' : 'danger',
      });
    }
    return items;
  }, [data, locale]);

  const coverTitle = pick(locale, 'Точные данные. Сильный результат.', 'Exact data. Strong results.');
  const coverSubtitle = pick(
    locale,
    'Тренировки, питание, анализы и фарма-контроль — в одном месте.',
    'Training, nutrition, labs and pharma control in one place.',
  );

  return (
    <section className="screen lx-home" data-screen="home" aria-label={pick(locale, 'Сегодня', 'Today')}>
      <div className="lx-home__cover">
        <HeroImg
          webp="/hero-main.webp?v=20260910"
          src="/hero-main.png?v=20260910"
          alt=""
          decoding="async"
          fetchPriority={'high' as 'high'}
          draggable={false}
          className="hero-fullscreen-img lx-home__cover-img"
        />
        <div className="lx-home__cover-shade" aria-hidden="true" />
        <div className="lx-home__cover-body">
          <ScreenHeader overline="BodyBuildHealth · Anabolic Insight" title={coverTitle} subtitle={coverSubtitle} />
        </div>
      </div>

      <div className="lx-home__body">
        {state.status === 'error' && (
          <div className="lx-home-error" role="alert">
            <Icon name="alertTriangle" size={18} />
            <div className="lx-home-error__text">
              <b>{pick(locale, 'Не удалось прочитать данные дня', 'Could not read today’s data')}</b>
              <span>
                {pick(
                  locale,
                  'Хранилище устройства недоступно или вернуло ошибку. Попробуйте ещё раз.',
                  'Device storage is unavailable or returned an error. Please try again.',
                )}
              </span>
            </div>
            <LxButton size="sm" icon="refresh" onClick={refresh}>
              {pick(locale, 'Повторить', 'Retry')}
            </LxButton>
          </div>
        )}

        {data && data.health.drugHigh > 0 && (
          <button
            type="button"
            className="lx-home-alert"
            data-home-alert="drugs"
            onClick={() => onNavigate?.('risks')}
            aria-label={pick(
              locale,
              `Критических взаимодействий: ${data.health.drugHigh} — открыть риски`,
              `Critical interactions: ${data.health.drugHigh} — open risks`,
            )}
          >
            <span className="lx-home-alert__icon" aria-hidden="true">
              <Icon name="alertTriangle" size={18} />
            </span>
            <span className="lx-home-alert__text">
              <b>
                {pick(locale, 'Лекарственные взаимодействия', 'Drug interactions')} ·{' '}
                {pick(
                  locale,
                  `${data.health.drugHigh} ${ruPlural(data.health.drugHigh, 'критическое', 'критических', 'критических')}`,
                  `${data.health.drugHigh} critical`,
                )}
              </b>
              {data.health.warnings.length > 0 && <small>{data.health.warnings.slice(0, 2).join(' · ')}</small>}
            </span>
            <Icon name="chevronRight" size={16} />
          </button>
        )}

        {data && data.degraded.length > 0 && (
          <div className="lx-home-notice" role="status">
            <Icon name="info" size={16} />
            <span>
              {pick(locale, 'Часть данных недоступна: ', 'Some sources are unavailable: ')}
              {data.degraded
                .map((d) =>
                  d === 'checkin'
                    ? pick(locale, 'чек-ин', 'check-in')
                    : d === 'training'
                      ? pick(locale, 'тренировка', 'training')
                      : d === 'nutrition'
                        ? pick(locale, 'питание', 'nutrition')
                        : d === 'water'
                          ? pick(locale, 'вода', 'water')
                          : pick(locale, 'здоровье', 'health'),
                )
                .join(', ')}
            </span>
            <button type="button" className="lx-home-notice__retry" onClick={refresh}>
              {pick(locale, 'Обновить', 'Refresh')}
            </button>
          </div>
        )}

        {data && (
          <>
            <StatRuler items={stats} ariaLabel={pick(locale, 'Показатели дня', 'Today at a glance')} />

            <div className="lx-home__sections">
              {/* 1. Чек-ин дня */}
              <section className="lx-home-sec" data-home-section="checkin" aria-labelledby="lx-home-checkin-title">
                <div className="lx-home-sec__head">
                  <span className="lx-home-sec__icon" aria-hidden="true">
                    <Icon name="checkCircle" size={18} />
                  </span>
                  <h2 id="lx-home-checkin-title" className="lx-home-sec__title">
                    {pick(locale, 'Чек-ин дня', 'Daily check-in')}
                  </h2>
                  {data.checkin.hasData && (
                    <LxBadge tone={data.checkin.savedToday ? 'ok' : 'info'} plain>
                      {data.checkin.savedToday
                        ? pick(locale, 'Сохранён', 'Saved')
                        : pick(locale, 'Из дневников', 'From diaries')}
                    </LxBadge>
                  )}
                </div>
                {data.checkin.hasData ? (
                  <dl className="lx-home-sec__readings">
                    {data.checkin.sleepHours !== null && (
                      <div className="lx-home-sec__reading">
                        <dt>{pick(locale, 'Сон', 'Sleep')}</dt>
                        <dd className="lx-num">
                          {formatOne(data.checkin.sleepHours)} {pick(locale, 'ч', 'h')}
                        </dd>
                      </div>
                    )}
                    {data.checkin.weightKg !== null && (
                      <div className="lx-home-sec__reading">
                        <dt>{pick(locale, 'Вес', 'Weight')}</dt>
                        <dd className="lx-num">
                          {formatOne(data.checkin.weightKg)} {pick(locale, 'кг', 'kg')}
                        </dd>
                      </div>
                    )}
                    {data.checkin.steps !== null && (
                      <div className="lx-home-sec__reading">
                        <dt>{pick(locale, 'Шаги', 'Steps')}</dt>
                        <dd className="lx-num">{formatInt(data.checkin.steps)}</dd>
                      </div>
                    )}
                    {data.checkin.energy !== null && (
                      <div className="lx-home-sec__reading">
                        <dt>{pick(locale, 'Энергия', 'Energy')}</dt>
                        <dd className="lx-num">{data.checkin.energy}/5</dd>
                      </div>
                    )}
                    {data.checkin.stress !== null && (
                      <div className="lx-home-sec__reading">
                        <dt>{pick(locale, 'Стресс', 'Stress')}</dt>
                        <dd className="lx-num">{data.checkin.stress}/5</dd>
                      </div>
                    )}
                    {data.checkin.soreness !== null && (
                      <div className="lx-home-sec__reading">
                        <dt>{pick(locale, 'Крепатура', 'Soreness')}</dt>
                        <dd className="lx-num">{data.checkin.soreness}/5</dd>
                      </div>
                    )}
                  </dl>
                ) : (
                  <p className="lx-home-sec__empty">
                    {data.checkin.savedToday
                      ? pick(locale, 'Чек-ин сохранён', 'Check-in saved')
                      : pick(locale, 'Чек-ин не заполнен', 'No check-in yet')}
                    <span>
                      {data.checkin.savedToday
                        ? pick(
                            locale,
                            'Вода, пульс и заметки дня — в профиле',
                            'Water, pulse and daily notes are in the profile',
                          )
                        : pick(locale, 'Отметьте сон, вес и самочувствие', 'Log sleep, weight and how you feel')}
                    </span>
                  </p>
                )}
                <div className="lx-home-sec__actions">
                  <LxButton size="sm" icon="edit" onClick={() => onNavigate?.('profile-diaries')}>
                    {pick(locale, 'Заполнить чек-ин', 'Fill check-in')}
                  </LxButton>
                </div>
              </section>

              {/* 2. Тренировка */}
              <section className="lx-home-sec" data-home-section="training" aria-labelledby="lx-home-training-title">
                <div className="lx-home-sec__head">
                  <span className="lx-home-sec__icon" aria-hidden="true">
                    <Icon name="dumbbell" size={18} />
                  </span>
                  <h2 id="lx-home-training-title" className="lx-home-sec__title">
                    {pick(locale, 'Тренировка', 'Training')}
                  </h2>
                  {data.training.active && <LxBadge tone="accent">{pick(locale, 'Идёт', 'Live')}</LxBadge>}
                </div>
                {data.training.active ? (
                  <dl className="lx-home-sec__readings">
                    <div className="lx-home-sec__reading">
                      <dt>{pick(locale, 'Упражнение', 'Exercise')}</dt>
                      <dd>{data.training.activeFocus || pick(locale, 'Тренировка', 'Workout')}</dd>
                    </div>
                    <div className="lx-home-sec__reading">
                      <dt>{pick(locale, 'Подходы', 'Sets')}</dt>
                      <dd className="lx-num">
                        {data.training.activeSetsPlanned !== null
                          ? `${data.training.activeSetsDone ?? 0}/${data.training.activeSetsPlanned}`
                          : String(data.training.activeSetsDone ?? 0)}
                      </dd>
                    </div>
                  </dl>
                ) : data.training.sessionsToday > 0 ? (
                  <dl className="lx-home-sec__readings">
                    <div className="lx-home-sec__reading">
                      <dt>{pick(locale, 'Сессий сегодня', 'Sessions today')}</dt>
                      <dd className="lx-num">{data.training.sessionsToday}</dd>
                    </div>
                  </dl>
                ) : (
                  <p className="lx-home-sec__empty">
                    {pick(locale, 'Тренировок сегодня нет', 'No workouts today')}
                    <span>
                      {data.training.lastSessionDate
                        ? pick(
                            locale,
                            `Последняя: ${formatDayMonth(data.training.lastSessionDate)}`,
                            `Last: ${formatDayMonth(data.training.lastSessionDate)}`,
                          )
                        : pick(locale, 'Журнал тренировок пока пуст', 'Workout log is empty')}
                    </span>
                  </p>
                )}
                <div className="lx-home-sec__actions">
                  {data.training.active ? (
                    <LxButton variant="primary" size="sm" icon="play" onClick={() => onNavigate?.('training:runtime')}>
                      {pick(locale, 'Продолжить', 'Resume')}
                    </LxButton>
                  ) : (
                    <LxButton variant="primary" size="sm" icon="dumbbell" onClick={() => onNavigate?.('training')}>
                      {pick(locale, 'Открыть тренировку', 'Open training')}
                    </LxButton>
                  )}
                  <LxButton variant="ghost" size="sm" icon="notebook" onClick={() => onNavigate?.('workout-log')}>
                    {pick(locale, 'Дневник', 'Log')}
                  </LxButton>
                </div>
              </section>

              {/* 3. Питание */}
              <section className="lx-home-sec" data-home-section="nutrition" aria-labelledby="lx-home-nutrition-title">
                <div className="lx-home-sec__head">
                  <span className="lx-home-sec__icon" aria-hidden="true">
                    <Icon name="bowl" size={18} />
                  </span>
                  <h2 id="lx-home-nutrition-title" className="lx-home-sec__title">
                    {pick(locale, 'Питание', 'Nutrition')}
                  </h2>
                  {data.nutrition.hasIntake && (
                    <LxBadge tone="accent" plain>
                      {pick(
                        locale,
                        `${data.nutrition.mealsCount} ${ruPlural(data.nutrition.mealsCount, 'позиция', 'позиции', 'позиций')}`,
                        `${data.nutrition.mealsCount} ${enPlural(data.nutrition.mealsCount, 'item', 'items')}`,
                      )}
                    </LxBadge>
                  )}
                </div>
                {data.nutrition.hasIntake ? (
                  <dl className="lx-home-sec__readings">
                    <div className="lx-home-sec__reading">
                      <dt>{pick(locale, 'Калории', 'Calories')}</dt>
                      <dd className="lx-num">
                        {formatInt(data.nutrition.kcal ?? 0)}
                        {data.nutrition.kcalTarget !== null && (
                          <small>
                            {' '}
                            / {formatInt(data.nutrition.kcalTarget)} {pick(locale, 'ккал', 'kcal')}
                          </small>
                        )}
                      </dd>
                    </div>
                    <div className="lx-home-sec__reading">
                      <dt>{pick(locale, 'Белок', 'Protein')}</dt>
                      <dd className="lx-num">
                        {formatInt(data.nutrition.proteinG ?? 0)} {pick(locale, 'г', 'g')}
                        {data.nutrition.proteinTargetG !== null && (
                          <small>
                            {' '}
                            / {formatInt(data.nutrition.proteinTargetG)} {pick(locale, 'г', 'g')}
                          </small>
                        )}
                      </dd>
                    </div>
                    <div className="lx-home-sec__reading">
                      <dt>{pick(locale, 'Вода', 'Water')}</dt>
                      <dd className="lx-num">
                        {formatInt(data.nutrition.waterMl)} {pick(locale, 'мл', 'ml')}
                        {data.nutrition.waterTargetMl !== null && (
                          <small>
                            {' '}
                            / {formatInt(data.nutrition.waterTargetMl)} {pick(locale, 'мл', 'ml')}
                          </small>
                        )}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <>
                    <p className="lx-home-sec__empty">
                      {pick(locale, 'Пока не записано', 'Nothing logged yet')}
                      <span>
                        {pick(
                          locale,
                          'Добавьте приём пищи — КБЖУ посчитается сам',
                          'Add a meal — macros are counted for you',
                        )}
                      </span>
                    </p>
                    <dl className="lx-home-sec__readings">
                      <div className="lx-home-sec__reading">
                        <dt>{pick(locale, 'Вода', 'Water')}</dt>
                        <dd className="lx-num">
                          {formatInt(data.nutrition.waterMl)} {pick(locale, 'мл', 'ml')}
                          {data.nutrition.waterTargetMl !== null && (
                            <small>
                              {' '}
                              / {formatInt(data.nutrition.waterTargetMl)} {pick(locale, 'мл', 'ml')}
                            </small>
                          )}
                        </dd>
                      </div>
                    </dl>
                  </>
                )}
                <div className="lx-home-sec__actions">
                  <LxButton variant="primary" size="sm" icon="plus" onClick={() => onNavigate?.('add-meal')}>
                    {pick(locale, 'Добавить еду', 'Add food')}
                  </LxButton>
                  <LxButton size="sm" icon="droplet" disabled={waterPending} onClick={() => void onWater()}>
                    {pick(locale, 'Вода +250 мл', 'Water +250 ml')}
                  </LxButton>
                  <LxButton variant="ghost" size="sm" icon="notebook" onClick={() => onNavigate?.('nutrition-diary')}>
                    {pick(locale, 'Дневник', 'Diary')}
                  </LxButton>
                </div>
              </section>

              {/* 4. Здоровье */}
              <section className="lx-home-sec" data-home-section="health" aria-labelledby="lx-home-health-title">
                <div className="lx-home-sec__head">
                  <span className="lx-home-sec__icon" aria-hidden="true">
                    <Icon name="shield" size={18} />
                  </span>
                  <h2 id="lx-home-health-title" className="lx-home-sec__title">
                    {pick(locale, 'Здоровье', 'Health')}
                  </h2>
                  {data.health.drugHigh > 0 ? (
                    <LxBadge tone="danger" icon="alertTriangle">
                      {pick(locale, `Критических: ${data.health.drugHigh}`, `Critical: ${data.health.drugHigh}`)}
                    </LxBadge>
                  ) : data.health.activeSymptoms > 0 ? (
                    <LxBadge tone="warn">
                      {pick(
                        locale,
                        `${data.health.activeSymptoms} ${ruPlural(data.health.activeSymptoms, RU_SYMPTOMS[0], RU_SYMPTOMS[1], RU_SYMPTOMS[2])}`,
                        `${data.health.activeSymptoms} ${enPlural(data.health.activeSymptoms, 'symptom', 'symptoms')}`,
                      )}
                    </LxBadge>
                  ) : null}
                </div>
                <dl className="lx-home-sec__readings">
                  <div className="lx-home-sec__reading">
                    <dt>{pick(locale, 'Симптомы', 'Symptoms')}</dt>
                    <dd className="lx-num">
                      {data.health.activeSymptoms > 0
                        ? `${data.health.activeSymptoms}${data.health.todayScore !== null ? ` · ${data.health.todayScore}/10` : ''}`
                        : pick(locale, 'нет', 'none')}
                    </dd>
                  </div>
                  {data.health.adherence7d !== null && (
                    <div className="lx-home-sec__reading">
                      <dt>{pick(locale, 'Приверженность', 'Adherence')}</dt>
                      <dd className="lx-num">
                        {data.health.adherence7d}%
                        <small>
                          {' '}
                          · {data.health.prescriptions}{' '}
                          {pick(
                            locale,
                            `${ruPlural(data.health.prescriptions, 'назначение', 'назначения', 'назначений')}`,
                            enPlural(data.health.prescriptions, 'prescription', 'prescriptions'),
                          )}
                        </small>
                      </dd>
                    </div>
                  )}
                  <div className="lx-home-sec__reading">
                    <dt>{pick(locale, 'Взаимодействия', 'Interactions')}</dt>
                    <dd className="lx-num">
                      {data.health.drugCount > 0
                        ? `${data.health.drugCount}${data.health.drugHigh > 0 ? ` · ${data.health.drugHigh} ${pick(locale, 'крит.', 'crit.')}` : ''}`
                        : pick(locale, 'нет', 'none')}
                    </dd>
                  </div>
                </dl>
                <div
                  className="lx-home-hub"
                  role="group"
                  aria-label={pick(locale, 'Разделы здоровья', 'Health sections')}
                >
                  {HUB_ROWS.map((row) => {
                    const reading = data.health.hub[row.id];
                    return (
                      <button
                        key={row.id}
                        type="button"
                        className="lx-home-hub__row"
                        data-home-hub={row.id}
                        onClick={() => onNavigate?.(row.screen)}
                      >
                        <span className="lx-home-hub__label">{pick(locale, row.ru, row.en)}</span>
                        <span className={`lx-home-hub__value lx-num${reading.empty ? ' is-empty' : ''}`}>
                          {reading.value}
                        </span>
                        <span className="lx-home-hub__chevron" aria-hidden="true">
                          <Icon name="chevronRight" size={14} />
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="lx-home-sec__actions">
                  <LxButton variant="primary" size="sm" icon="shield" onClick={() => onNavigate?.('health')}>
                    {pick(locale, 'Открыть здоровье', 'Open health')}
                  </LxButton>
                  {data.health.drugHigh > 0 && (
                    <LxButton variant="danger" size="sm" icon="alertTriangle" onClick={() => onNavigate?.('risks')}>
                      {pick(locale, 'Риски', 'Risks')}
                    </LxButton>
                  )}
                </div>
              </section>
            </div>

            {/* Быстрые действия — те же плитки, что в Quick Sheet «＋» */}
            <section className="lx-home-quick" aria-labelledby="lx-home-quick-title">
              <h2 id="lx-home-quick-title" className="lx-home__section-title">
                {pick(locale, 'Быстрые действия', 'Quick actions')}
              </h2>
              <div
                className="lx-home-quick__grid"
                role="group"
                aria-label={pick(locale, 'Быстрые действия', 'Quick actions')}
              >
                {QUICK_ACTIONS.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className="lx-qsheet__action lx-home-quick__tile"
                    data-home-quick={q.id}
                    onClick={() => runQuick(q.id)}
                  >
                    <span className="lx-qsheet__action-icon" aria-hidden="true">
                      <Icon name={q.icon} size={22} />
                    </span>
                    <span className="lx-qsheet__action-label">{pickLabel(q.label, locale)}</span>
                    <span className="lx-qsheet__action-hint">{pickLabel(q.hint, locale)}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Вторичные разделы: Профиль · Магазин · Статьи */}
            <nav className="lx-home-links" aria-label={pick(locale, 'Разделы', 'Sections')}>
              {LINKS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className="lx-home-link"
                  data-home-link={l.id}
                  onClick={() => onNavigate?.(l.screen)}
                >
                  <span className="lx-home-link__icon" aria-hidden="true">
                    <Icon name={l.icon} size={20} />
                  </span>
                  <span className="lx-home-link__label">{pick(locale, l.ru, l.en)}</span>
                </button>
              ))}
            </nav>
          </>
        )}
      </div>
    </section>
  );
};

export const DashboardScreen: React.FC<Props> = ({ onNavigate }) => {
  // Telegram Mini App: высота вьюпорта + safe-area, чтобы обложка была ровно на весь экран без обрезки сверху/снизу
  useEffect(() => {
    try {
      const tg = (window as unknown as { Telegram?: { WebApp?: Record<string, unknown> } }).Telegram?.WebApp as
        | {
            viewportHeight?: number;
            viewportStableHeight?: number;
            safeAreaInsetTop?: number;
            safeAreaInsetBottom?: number;
            safeAreaInset?: { top?: number; bottom?: number };
            onEvent?: (name: string, cb: () => void) => void;
            offEvent?: (name: string, cb: () => void) => void;
          }
        | undefined;
      if (!tg) return;
      const setH = () => {
        const h = tg.viewportHeight || tg.viewportStableHeight;
        if (h && h > 0) document.documentElement.style.setProperty('--tg-viewport-height', h + 'px');
        const st = tg.safeAreaInsetTop ?? tg.safeAreaInset?.top ?? 0;
        const sb = tg.safeAreaInsetBottom ?? tg.safeAreaInset?.bottom ?? 0;
        document.documentElement.style.setProperty('--tg-safe-top', st + 'px');
        document.documentElement.style.setProperty('--tg-safe-bottom', sb + 'px');
      };
      setH();
      tg.onEvent?.('viewportChanged', setH);
      return () => {
        try {
          tg.offEvent?.('viewportChanged', setH);
        } catch {
          /* ignore */
        }
      };
    } catch {
      /* вне Telegram — нечего настраивать */
    }
  }, []);

  // APK: PRO-домашний экран. Windows: «Пульт» (DesktopHome). Telegram/web — «Сегодня» v2.
  const platform = getAppPlatform();
  if (platform === 'desktop') {
    return (
      <Suspense fallback={<div className="screen dashboard" data-desktop="home-loading" />}>
        <DesktopHome onNavigate={(target) => onNavigate?.(target as ScreenId)} />
      </Suspense>
    );
  }
  if (platform === 'native') {
    return <DashboardNative onNavigate={onNavigate} />;
  }
  return <DashboardTodayWeb onNavigate={onNavigate} />;
};
