/** TrainingIntelligenceDashboard.tsx — «Реестр студий» зоны «Интеллект тренировки».
 *
 * Направление «Тренировочный журнал мастера» (§5.3): 6 строк-студий из единого
 * реестра training-studios.ts (2 frozen + 4 новых), живые показания, поиск по
 * 12 разделам и keywords, избранное/недавние v2 (+ миграция v1), спорт-фильтр,
 * «Умные действия» → студия/раздел. Дашборд — единственный реестр студий.
 */
import React, { useMemo, useState, useEffect } from 'react';
import type { ManualResult } from './program-types';
import type { WorkoutLog } from '../../../core/types';
import type { TrainingTab } from './shared';
import { ruCount } from '../../../engines/ru-plural';
import {
  collectIntelSignals,
  readHubBadgeMap,
  buildIntelDailyBrief,
  buildAthleteProReportText,
  buildAthleteProReportHtml,
  type HubBadge,
} from '../../../engines/pro/intel-signals.engine';
import { pick, useLocale } from '../../../data/interactions-labels';
import { isCapacitorNative } from '../../../core/app-platform';
import { saveTextFile } from '../../../core/native-bridge';
import { copyOrShareText } from '../../../core/apk-share';
import { localIsoDate } from '../../../core/local-date';
import {
  filterVisibleStudios,
  getDisabledModules,
  sectionModuleId,
  subscribeModules,
} from '../../../engines/studios/modules';
import {
  STUDIO_SECTION_COUNT,
  STUDIO_TOTAL_COUNT,
  legacyFavoriteToStudioKey,
  parseStudioKey,
  searchStudioIndex,
  sectionsOfStudio,
  studioById,
  studioCardsModel,
  studioKeyFor,
  studioTabFor,
  type SportFilter,
  type StudioDef,
  type StudioId,
  type StudioSectionDef,
  type StudioSectionId,
} from './training-studios';
import { StudioRemindersCard } from './StudioRemindersCard';
// Дашборд — тоже поверхность «Тренировочного журнала»: без этого импорта его
// `.tstudio-*` классы оставались без стилей (CSS-чанк грузился только со студией).
import './TrainingStudio.css';

const FAVORITES_KEY_V2 = 'he_intel_dash_favorites_v2';
const RECENT_KEY_V2 = 'he_intel_dash_recent_v2';
const FAVORITES_KEY_V1 = 'he_intel_dash_favorites_v1';
const RECENT_KEY_V1 = 'he_intel_dash_recent_v1';
const RU_TOOLS: readonly [string, string, string] = ['инструмент', 'инструмента', 'инструментов'];

const SPORT_FILTERS: Array<{ id: SportFilter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'bb', label: 'ББ' },
  { id: 'pl', label: 'ПЛ' },
  { id: 'wl', label: 'ТА' },
  { id: 'arm', label: 'Арм' },
  { id: 'sm', label: 'Стронг' },
];

/** Представительский legacy-алиас раздела (через него goTab открывает нужный раздел/режим). */
const SECTION_ALIAS: Record<StudioSectionId, string> = {
  intelligence: 'intelligence_hub',
  strength: 'strength_analysis',
  volume: 'volume_hub',
  quality: 'quality_hub',
  periodization: 'periodization_taper_hub',
  exercise: 'exercise_lab',
  tempo: 'tempo_hub',
  joints: 'joints_ortho',
  trigger_points: 'trigger_points',
  movement: 'movement',
  metabolic: 'metabolic_hub',
  protein_kidney: 'protein_kidney',
  peri: 'peri',
  mix: 'mix_hub',
  pulse: 'health_hub',
  labs: 'health_labs',
  body: 'health_body',
  supps: 'health_supps',
  prevention: 'health_prevention',
  dynamics: 'health_dynamics',
  visit: 'health_visit',
  devices: 'health_devices',
};

interface Props {
  manualResult: ManualResult | null;
  level: string;
  historyWorkouts: WorkoutLog[];
  tprofile: any;
  readinessRecovery: number;
  readinessFatigue: number;
  mesoLength: number;
  onBuildPlan: () => void;
  onOpenTool: (tab: TrainingTab) => void;
}

const HIDDEN_MODULE_TOAST = 'Модуль скрыт в настройках: Профиль → Настройки → Модули';

/** Скрыт ли ключ избранного/недавнего выключенным модулем (frozen не скрываются). */
function isKeyHidden(key: string, disabled: readonly string[]): boolean {
  const parsed = parseStudioKey(key);
  if (!parsed) return false;
  const studio = studioById(parsed.studio);
  if (!studio || studio.frozen) return false;
  const studioId = String(studio.id);
  if (disabled.includes(studioId)) return true;
  if (parsed.section) return disabled.includes(sectionModuleId(studioId, parsed.section));
  // Ключ студии без раздела: скрыт, когда скрыты все её разделы (как в реестре).
  return !studio.sections.some((s) => !disabled.includes(sectionModuleId(studioId, String(s.id))));
}

function notifyToast(msg: string, kind: 'success' | 'warning' | 'info' = 'info') {
  try {
    (window as any).showToast?.(msg, kind);
  } catch {
    /* ignore */
  }
}

function readList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function migrateList(primaryKey: string, legacyKey: string, limit: number): string[] {
  // Наличие ключа v2 (пусть даже с пустым массивом) означает, что миграция уже
  // была: иначе удалённое пользователем избранное «воскресало» из v1 при
  // следующем монтировании дашборда.
  let hasPrimary = false;
  try {
    hasPrimary = localStorage.getItem(primaryKey) !== null;
  } catch {
    hasPrimary = false;
  }
  const v2 = readList(primaryKey).filter((k) => parseStudioKey(k) !== null);
  if (hasPrimary) return v2.slice(0, limit);
  const v1 = readList(legacyKey);
  if (v1.length === 0) return [];
  const mapped: string[] = [];
  for (const t of v1) {
    const k = legacyFavoriteToStudioKey(t);
    if (k && parseStudioKey(k) !== null && !mapped.includes(k)) mapped.push(k);
  }
  return mapped.slice(0, limit);
}

export default function TrainingIntelligenceDashboard(p: Props) {
  const locale = useLocale();
  const studioTitleOf = (studio: StudioDef) => pick(locale, studio.title, studio.titleEn || studio.title);
  const studioTypeLineOf = (studio: StudioDef) => pick(locale, studio.typeLine, studio.typeLineEn || studio.typeLine);
  const sectionLabelOf = (sec: StudioSectionDef) => pick(locale, sec.label, sec.labelEn || sec.label);
  const [favorites, setFavorites] = useState<string[]>(() => migrateList(FAVORITES_KEY_V2, FAVORITES_KEY_V1, 8));
  const [recentKeys, setRecentKeys] = useState<string[]>(() => migrateList(RECENT_KEY_V2, RECENT_KEY_V1, 5));
  const [sport, setSport] = useState<SportFilter>('all');
  const [search, setSearch] = useState('');
  const [tick, setTick] = useState(0);
  const [reportMsg, setReportMsg] = useState('');
  const [disabled, setDisabled] = useState<string[]>(() => getDisabledModules());

  useEffect(() => subscribeModules(() => setDisabled(getDisabledModules())), []);

  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    const events = [
      'storage',
      'focus',
      'profile-updated',
      'he-intel-updated',
      'he-strength-sport-plan-saved',
      'he-arm-plan-saved',
    ];
    for (const ev of events) window.addEventListener(ev, bump);
    return () => {
      for (const ev of events) window.removeEventListener(ev, bump);
    };
  }, []);

  // Миграция v1→v2 при первом открытии (пишем сразу, чтобы не терять выбор).
  // Пустой массив тоже пишем: он фиксирует, что миграция выполнена.
  useEffect(() => {
    try {
      if (localStorage.getItem(FAVORITES_KEY_V2) === null) {
        localStorage.setItem(FAVORITES_KEY_V2, JSON.stringify(favorites));
      }
      if (localStorage.getItem(RECENT_KEY_V2) === null) {
        localStorage.setItem(RECENT_KEY_V2, JSON.stringify(recentKeys));
      }
    } catch {
      /* приватный режим */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleFavorite = (key: string) => {
    setFavorites((prev) => {
      const exists = prev.includes(key);
      const next = exists ? prev.filter((x) => x !== key) : [key, ...prev].slice(0, 8);
      try {
        localStorage.setItem(FAVORITES_KEY_V2, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const rememberRecent = (key: string) => {
    setRecentKeys((prev) => {
      const next = [key, ...prev.filter((x) => x !== key)].slice(0, 5);
      try {
        localStorage.setItem(RECENT_KEY_V2, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  /** Скрыт ли ключ сейчас: состояние рендера + свежий список из storage (без гонок). */
  const isHiddenNow = (key: string): boolean => isKeyHidden(key, disabled) || isKeyHidden(key, getDisabledModules());

  const openStudio = (studio: StudioDef | StudioId) => {
    const def = typeof studio === 'string' ? studioById(studio) : studio;
    if (!def) return;
    const key = String(def.id);
    if (isHiddenNow(key)) {
      notifyToast(HIDDEN_MODULE_TOAST, 'info');
      return;
    }
    rememberRecent(key);
    p.onOpenTool(def.tab);
  };

  const openSection = (studio: StudioId, section: StudioSectionId) => {
    const key = studioKeyFor(studio, section);
    if (isHiddenNow(key)) {
      notifyToast(HIDDEN_MODULE_TOAST, 'info');
      return;
    }
    rememberRecent(key);
    const alias = SECTION_ALIAS[section];
    p.onOpenTool(alias as unknown as TrainingTab);
  };

  const openKey = (key: string) => {
    const parsed = parseStudioKey(key);
    if (!parsed) return;
    if (isHiddenNow(key)) {
      notifyToast(HIDDEN_MODULE_TOAST, 'info');
      return;
    }
    if (parsed.section && sectionsOfStudio(parsed.studio).some((s) => s.id === parsed.section)) {
      openSection(parsed.studio, parsed.section as StudioSectionId);
    } else {
      openStudio(parsed.studio);
    }
  };

  const signals = useMemo(
    () => collectIntelSignals(p.readinessRecovery),
    [tick, p.readinessRecovery, p.historyWorkouts.length],
  );
  const badges = useMemo(() => readHubBadgeMap(signals), [signals]);
  const dailyBrief = useMemo(() => buildIntelDailyBrief(signals), [signals]);

  const studios = useMemo(() => studioCardsModel(), []);
  const q = search.trim();
  const searchHits = useMemo(
    () =>
      q
        ? searchStudioIndex(q, sport).filter(
            (hit) =>
              !disabled.includes(String(hit.studio)) &&
              !disabled.includes(sectionModuleId(String(hit.studio), String(hit.section))),
          )
        : [],
    [q, sport, disabled],
  );
  const visibleStudios = useMemo(() => {
    if (q) return [];
    const bySport = studios.map((studio) => {
      if (studio.frozen) return { studio, sections: studio.sections };
      const secs = studio.sections.filter((s) => sport === 'all' || s.sports.includes(sport));
      return { studio, sections: secs };
    });
    return filterVisibleStudios(bySport, disabled);
  }, [studios, q, sport, disabled]);
  // Видимые избранные/недавние: скрытые модули не показываем, но ключи в
  // localStorage/state не удаляем — вернутся при включении модуля обратно.
  const shownFavorites = favorites.filter((k) => parseStudioKey(k) !== null && !isKeyHidden(k, disabled));
  const shownRecent = recentKeys.filter((k) => parseStudioKey(k) !== null && !isKeyHidden(k, disabled));

  const readingsFor = (studio: StudioDef, sections: StudioSectionDef[] = studio.sections): HubBadge[] => {
    if (studio.frozen) {
      const b = studio.id === 'biomechanics' ? badges.video_lab_hub : undefined;
      return b ? [b] : [];
    }
    const out: HubBadge[] = [];
    for (const sec of sections) {
      for (const key of sec.badgeKeys) {
        const b = badges[key];
        if (b && !out.some((x) => x.text === b.text)) out.push(b);
      }
      if (out.length >= 2) break;
    }
    return out.slice(0, 2);
  };

  const handleExportAthleteReport = async (format: 'html' | 'text') => {
    try {
      if (format === 'text') {
        const text = buildAthleteProReportText(signals);
        const res = await copyOrShareText(text, 'Отчёт атлета PRO');
        const msg = res === 'failed' ? 'Не удалось скопировать отчёт' : 'Отчёт атлета PRO скопирован';
        setReportMsg(msg);
        notifyToast(msg, res === 'failed' ? 'warning' : 'success');
      } else {
        const html = buildAthleteProReportHtml(signals);
        const fileName = `athlete-pro-report-${localIsoDate()}.html`;
        if (isCapacitorNative()) {
          const ok = await saveTextFile(fileName, html);
          const msg = ok ? `${fileName} сохранён` : 'Не удалось сохранить отчёт';
          setReportMsg(msg);
          notifyToast(msg, ok ? 'success' : 'warning');
        } else {
          const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          setReportMsg(`${fileName} выгружен`);
          notifyToast(`${fileName} выгружен`, 'success');
        }
      }
      window.setTimeout(() => setReportMsg(''), 3500);
    } catch {
      setReportMsg('Ошибка формирования отчёта');
      window.setTimeout(() => setReportMsg(''), 3500);
    }
  };

  return (
    <div
      className="train-inteldash tstudio"
      data-studio="load"
      data-testid="training-intelligence-dashboard"
      style={{ padding: '4px 0 20px', display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <header className="tstudio-masthead" style={{ paddingTop: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ flex: 1, minWidth: 200 }}>
            <h1 className="tstudio-title" style={{ marginTop: 0, fontSize: 'clamp(32px, 5vw, 44px)' }}>
              Интеллект тренировки
            </h1>
            <p className="tstudio-lede" style={{ marginTop: 6 }}>
              {STUDIO_TOTAL_COUNT} студий · {STUDIO_SECTION_COUNT} калькуляторов: диагностика, биомеханика, нагрузка,
              упражнение, суставы, восстановление, здоровье.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="tstudio-btn"
              data-testid="intel-report-copy"
              onClick={() => handleExportAthleteReport('text')}
            >
              Отчёт
            </button>
            <button
              type="button"
              className="tstudio-btn"
              data-kind="primary"
              data-testid="intel-report-html"
              onClick={() => handleExportAthleteReport('html')}
            >
              Отчёт PRO
            </button>
          </div>
        </div>
        {reportMsg && (
          <div role="status" className="tstudio-small tstudio-muted" style={{ marginTop: 6 }}>
            {reportMsg}
          </div>
        )}
      </header>

      {/* Умные действия сегодня */}
      {!q && dailyBrief.length > 0 && (
        <section data-testid="intel-daily-brief" aria-label="Умные действия сегодня">
          <div className="tstudio-worksheet-label-n" style={{ fontSize: 15, marginBottom: 4 }}>
            Умные действия сегодня
          </div>
          <div
            style={{ borderTop: '1px solid var(--ts-rule-strong, var(--border-strong, rgba(255, 255, 255, 0.16)))' }}
          >
            {dailyBrief.slice(0, 3).map((sig) => {
              const tone = sig.severity === 'critical' ? 'danger' : sig.severity === 'warning' ? 'warn' : 'info';
              return (
                <div
                  key={sig.id}
                  className="tstudio-kv"
                  style={{ gridTemplateColumns: 'minmax(0,1fr) auto', alignItems: 'center' }}
                >
                  <span>
                    <span style={{ fontWeight: 650 }}>{sig.title}</span>
                    <span className="tstudio-small tstudio-muted" style={{ display: 'block' }}>
                      {sig.detail}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="tstudio-btn"
                    data-tone={tone}
                    onClick={() => p.onOpenTool(sig.targetTab as TrainingTab)}
                  >
                    {sig.ctaLabel} →
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Поиск и спорт-фильтр */}
      <div>
        <input
          type="search"
          className="tstudio-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Поиск по студиям и калькуляторам: 1RM, DOTS, тоннаж, блины, TUT, JSI, КБЖУ, белок, почки, СКФ, до/после тренировки…"
          aria-label={pick(locale, 'Поиск по студиям и калькуляторам', 'Search studios and calculators')}
        />
        <div
          className="tstudio-seg"
          role="group"
          aria-label={pick(locale, 'Фильтр по виду спорта', 'Sport filter')}
          style={{ marginTop: 10 }}
        >
          {SPORT_FILTERS.map((sf) => (
            <button
              key={sf.id}
              type="button"
              className="tstudio-seg-tab"
              aria-pressed={sport === sf.id}
              onClick={() => setSport(sf.id)}
            >
              {sf.label}
            </button>
          ))}
        </div>
      </div>

      {/* Избранное и недавние (v2) */}
      {(shownFavorites.length > 0 || shownRecent.length > 0) && !q && (
        <div className="tstudio-row" aria-label={pick(locale, 'Избранное и недавние', 'Favorites and recent')}>
          {shownFavorites.length > 0 && (
            <span className="tstudio-row" style={{ gap: 8 }}>
              <span className="tstudio-small tstudio-muted">Избранное:</span>
              {shownFavorites.map((k) => {
                const parsed = parseStudioKey(k);
                const st = parsed ? studioById(parsed.studio) : null;
                if (!st) return null;
                const sec = parsed?.section ? sectionsOfStudio(st.id).find((s) => s.id === parsed.section) : null;
                return (
                  <button key={`fav-${k}`} type="button" className="tstudio-link" onClick={() => openKey(k)}>
                    {studioTitleOf(st)}
                    {sec ? ` › ${sectionLabelOf(sec)}` : ''}
                  </button>
                );
              })}
            </span>
          )}
          {shownRecent.length > 0 && (
            <span className="tstudio-row" style={{ gap: 8 }}>
              <span className="tstudio-small tstudio-muted">Недавние:</span>
              {shownRecent.map((k) => {
                const parsed = parseStudioKey(k);
                const st = parsed ? studioById(parsed.studio) : null;
                if (!st) return null;
                const sec = parsed?.section ? sectionsOfStudio(st.id).find((s) => s.id === parsed.section) : null;
                return (
                  <button key={`rec-${k}`} type="button" className="tstudio-link" onClick={() => openKey(k)}>
                    {studioTitleOf(st)}
                    {sec ? ` › ${sectionLabelOf(sec)}` : ''}
                  </button>
                );
              })}
            </span>
          )}
        </div>
      )}

      {/* Результаты поиска */}
      {q && (
        <section aria-label={pick(locale, 'Результаты поиска', 'Search results')}>
          <div className="tstudio-worksheet-label-n" style={{ fontSize: 16, marginBottom: 6 }}>
            Найдено: {searchHits.length}
          </div>
          {searchHits.length === 0 ? (
            <p className="tstudio-small tstudio-muted">
              Ничего не найдено. Попробуйте «1RM», «тоннаж», «блины», «TUT», «JSI», «белок», «почки», «СКФ», «до
              тренировки».
            </p>
          ) : (
            <div
              style={{ borderTop: '1px solid var(--ts-rule-strong, var(--border-strong, rgba(255, 255, 255, 0.16)))' }}
            >
              {searchHits.slice(0, 30).map((hit) => {
                const key = studioKeyFor(hit.studio, hit.section);
                const isFav = favorites.includes(key);
                const hitStudio = studioById(hit.studio);
                const hitSection = sectionsOfStudio(hit.studio).find((s) => s.id === hit.section);
                const hitStudioTitle = hitStudio ? studioTitleOf(hitStudio) : hit.studioTitle;
                const hitSectionLabel = hitSection ? sectionLabelOf(hitSection) : hit.sectionLabel;
                return (
                  <div
                    key={`${hit.studio}-${hit.section}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 0',
                      borderBottom: '1px solid var(--ts-rule, var(--border-subtle, rgba(255, 255, 255, 0.08)))',
                      flexWrap: 'wrap',
                    }}
                  >
                    <button
                      type="button"
                      className="tstudio-link"
                      style={{ textDecoration: 'none' }}
                      onClick={() => openSection(hit.studio, hit.section)}
                    >
                      <span>
                        <b>
                          {hitStudioTitle} › {hitSectionLabel}
                        </b>
                        <span className="tstudio-small tstudio-muted" style={{ display: 'block' }}>
                          {hit.sectionDesc}
                        </span>
                      </span>
                    </button>
                    <span style={{ flex: 1 }} />
                    <button
                      type="button"
                      className="tstudio-btn"
                      data-kind="ghost"
                      aria-pressed={isFav}
                      aria-label={pick(
                        locale,
                        isFav ? `Убрать ${hitSectionLabel} из избранного` : `Закрепить ${hitSectionLabel}`,
                        isFav ? `Remove ${hitSectionLabel} from favorites` : `Pin ${hitSectionLabel}`,
                      )}
                      onClick={() => toggleFavorite(key)}
                    >
                      {isFav ? '★' : '☆'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Реестр студий */}
      {!q && (
        <section aria-label={pick(locale, 'Студии', 'Studios')}>
          <div className="tstudio-worksheet-label-n" style={{ fontSize: 16, marginBottom: 4 }}>
            Студии
          </div>
          <div
            style={{ borderTop: '1px solid var(--ts-rule-strong, var(--border-strong, rgba(255, 255, 255, 0.16)))' }}
          >
            {visibleStudios.map(({ studio, sections }) => {
              const readings = readingsFor(studio, sections);
              const favKey = String(studio.id);
              const isFav = favorites.includes(favKey);
              const secs = studio.frozen ? [] : sections;
              const studioTitle = studioTitleOf(studio);
              const studioTypeLine = studioTypeLineOf(studio);
              return (
                <div
                  key={studio.id}
                  className="studio-row tstudio-studio-row"
                  data-studio-row={studio.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr) auto',
                    gap: '8px 20px',
                    padding: '18px 0',
                    borderBottom: '1px solid var(--ts-rule, var(--border-subtle, rgba(255, 255, 255, 0.08)))',
                    alignItems: 'start',
                  }}
                >
                  <div>
                    <button
                      type="button"
                      className="tstudio-link"
                      style={{
                        textDecoration: 'none',
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: 10,
                        flexWrap: 'wrap',
                        minHeight: 44,
                        padding: 0,
                      }}
                      onClick={() => openStudio(studio)}
                    >
                      <span className="tstudio-serif" style={{ fontSize: 'clamp(22px, 3vw, 28px)', lineHeight: 1.1 }}>
                        {studioTitle}
                      </span>
                      {studio.frozen ? <span className="tstudio-status-tag">frozen · без изменений</span> : null}
                    </button>
                    <div className="tstudio-small tstudio-muted" style={{ marginTop: 2 }}>
                      {studioTypeLine}
                    </div>
                    {secs.length > 0 && (
                      <div className="tstudio-row" style={{ gap: '4px 12px', marginTop: 6 }}>
                        {secs.map((sec) => (
                          <button
                            key={sec.id}
                            type="button"
                            className="tstudio-link"
                            style={{ fontSize: 13, minHeight: 44 }}
                            onClick={() => openSection(studio.id, sec.id)}
                          >
                            {sectionLabelOf(sec)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      flexWrap: 'wrap',
                      justifyContent: 'flex-end',
                    }}
                  >
                    {readings.map((b, i) => (
                      <div
                        key={`${studio.id}-r-${i}`}
                        className="tstudio-reading"
                        style={{
                          padding: '0 12px',
                          borderLeft: i ? '1px solid var(--ts-rule, rgba(255, 255, 255, 0.08))' : 0,
                        }}
                      >
                        <div className="tstudio-reading-k">Показание</div>
                        <div className="tstudio-reading-v" style={{ fontSize: 16 }}>
                          {b.text}
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="tstudio-btn"
                      data-kind="ghost"
                      aria-pressed={isFav}
                      aria-label={pick(
                        locale,
                        isFav ? `Убрать ${studioTitle} из избранного` : `Закрепить ${studioTitle}`,
                        isFav ? `Remove ${studioTitle} from favorites` : `Pin ${studioTitle}`,
                      )}
                      onClick={() => toggleFavorite(favKey)}
                    >
                      {isFav ? '★' : '☆'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="tstudio-small tstudio-muted" style={{ marginTop: 10 }}>
            {STUDIO_TOTAL_COUNT} студий · {STUDIO_SECTION_COUNT} калькуляторов · «
            {ruCount(STUDIO_TOTAL_COUNT, RU_TOOLS)}» реестра. Спорт-фильтр скрывает разделы, не относящиеся к выбранному
            виду спорта; frozen-студии видны всегда.
          </p>
          {disabled.length > 0 && (
            <p className="tstudio-small tstudio-muted" data-testid="intel-modules-note" style={{ marginTop: 4 }}>
              Скрыто модулей: {disabled.length} · изменить в Профиль → Настройки → Модули
            </p>
          )}
        </section>
      )}

      {/* Напоминания студий: недельный чек-ин, тренировка/отдых, пересдача анализов, тихие часы */}
      <StudioRemindersCard />
    </div>
  );
}
