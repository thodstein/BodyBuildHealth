/**
 * BiomechanicsMediaLibrary.tsx — «Медиатека упражнений» лаборатории биомеханики.
 *
 * Офлайн-медиатека демонстраций техники из основного каталога упражнений (681 упражнение):
 *  - источник данных: EXERCISE_CATALOG_FULL + EXERCISE_CATALOG_MEDIA_MAP + метаданные ассетов
 *    (локальные /exercise-catalog-media/..., без внешних URL);
 *  - карточки рендерят ExerciseMedia (ленивое видео/фото/анимация, фолбэк — SVG-схема зоны);
 *  - поиск RU/EN (название, id, ref, целевая мышца; нормализация регистра/ё/_/-);
 *  - фильтры: тип медиа (все / видео / анимации / фото / 3D-разбор) и группа мышц (поле group каталога);
 *  - избранное в localStorage (he_biomech_media_favs_v1, устойчиво к битому JSON) + «только избранное»;
 *  - сравнение до 2 упражнений рядом (2 колонки), третье заменяет самое раннее, сброс;
 *  - «Открыть 3D-разбор» для упражнений из EXERCISE_BIOMECH_3D_MAP → training-open-tab biomechanics_lab;
 *  - пагинация по 24 карточки («Показать ещё»), счётчик «N из M», пустое состояние;
 *  - доступность: кнопки/поля ≥44px, aria-pressed/aria-live/aria-label, focus-visible, reduced-motion.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EXERCISE_CATALOG_MEDIA_ASSET_METADATA,
  EXERCISE_CATALOG_MEDIA_MAP,
  type CatalogExerciseMediaRef,
} from '../../../data/exercise-catalog-media';
import { EXERCISE_CATALOG_FULL } from '../../../core/exercise-catalog';
import { resolveBiomech3DSlugForCatalog } from '../../../data/exercise-biomech-3d-map';
import {
  getSportsReflectorFaults,
  listSportsReflectorMedia,
  SPORTSREFLECTOR_BME_SLUG_ALIASES,
  SPORTSREFLECTOR_PROVENANCE,
} from '../../../engines/studios/sportsreflector-reference.engine';
import { ExerciseMedia } from './ExerciseMedia';
import { dispatchTrainingOpenTab } from './training-open-tab';
import { useBiomechT, type Locale } from './BiomechanicsI18n';
import './BiomechanicsMediaLibrary.css';

export const MEDIA_LIBRARY_FAV_KEY = 'he_biomech_media_favs_v1';
const PAGE_SIZE = 24;

export type MediaLibraryKindFilter = 'all' | 'video' | 'animation' | 'photo' | '3d' | 'reference_mp4';
export type MediaLibraryClass = 'video' | 'animation' | 'photo';

export interface MediaLibraryItem {
  id: string;
  name: string;
  /** Нормализованная широкая группа мышц (chest/back/shoulders/legs/arms/core). */
  group: string;
  groupRu: string;
  rawGroup: string;
  targetMuscle: string;
  media: CatalogExerciseMediaRef;
  mediaClass: MediaLibraryClass;
  kindLabel: string;
  biomechSlug: string | null;
  /** Нормализованная строка поиска (RU + EN id/ref/note). */
  search: string;
  metaLine: string;
}

const GROUP_RU: Record<string, string> = {
  chest: 'Грудь',
  back: 'Спина',
  shoulders: 'Плечи',
  legs: 'Ноги',
  arms: 'Руки',
  core: 'Кор',
};

const MUSCLE_GROUPS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'chest', label: 'Грудь' },
  { id: 'back', label: 'Спина' },
  { id: 'shoulders', label: 'Плечи' },
  { id: 'legs', label: 'Ноги' },
  { id: 'arms', label: 'Руки' },
  { id: 'core', label: 'Кор' },
];

const KIND_FILTERS: ReadonlyArray<{ id: MediaLibraryKindFilter; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'reference_mp4', label: 'Эталонные MP4 (108)' },
  { id: 'video', label: 'Видео' },
  { id: 'animation', label: 'Анимации' },
  { id: 'photo', label: 'Фото' },
  { id: '3d', label: '3D-разбор' },
];

/** Нормализация группы каталога к широкой группе UI (как в Exercise Lab): triceps → arms, calves → legs. */
export function mediaBroadGroupOf(group?: string | null): string {
  const raw = String(group || '').toLowerCase();
  if (raw === 'triceps') return 'arms';
  if (raw === 'calves') return 'legs';
  return raw || 'core';
}

export function groupLabelRu(group: string): string {
  return GROUP_RU[group] || 'Прочее';
}

function classifyMedia(ref: CatalogExerciseMediaRef): { mediaClass: MediaLibraryClass; kindLabel: string } {
  switch (ref.kind) {
    case 'namnq':
    case 'clip':
    case 'musclewiki':
    case 'wger':
      return { mediaClass: 'video', kindLabel: 'Видео' };
    case 'talktofit':
    case 'brick':
      return { mediaClass: 'animation', kindLabel: '3D-анимация' };
    case 'jefit':
      return { mediaClass: 'animation', kindLabel: 'GIF-анимация' };
    case 'oed':
      return { mediaClass: 'animation', kindLabel: '2D-анимация' };
    case 'photos':
      return { mediaClass: 'photo', kindLabel: 'Фото · 2 кадра' };
    default:
      return { mediaClass: 'video', kindLabel: 'Видео' };
  }
}

/** Нормализация поисковой строки: регистр, ё→е, разделители id/ref → пробел. */
export function normalizeMediaQuery(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[_\-/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function assetKeyOf(ref: CatalogExerciseMediaRef): string | null {
  if (ref.video) return ref.video;
  if (ref.image) return ref.image;
  if (ref.photos && ref.photos.length > 0) return ref.photos[0];
  return null;
}

function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} МБ`;
  return `${Math.max(1, Math.round(n / 1024))} КБ`;
}

/** EN-вариант строки метаданных (МБ/КБ/с → MB/KB/s); RU-ветка возвращает строку байт-в-байт. */
function localizeMediaMetaLine(line: string, locale: Locale): string {
  if (locale !== 'en' || !line) return line;
  return line
    .replace(/ МБ(?=$| · )/g, ' MB')
    .replace(/ КБ(?=$| · )/g, ' KB')
    .replace(/(^| · )(\d+(?:\.\d+)?) с(?=$| · )/g, '$1$2 s');
}

/** Строка метаданных ассета из EXERCISE_CATALOG_MEDIA_ASSET_METADATA: разрешение · длительность · вес. */
export function mediaMetaLine(ref: CatalogExerciseMediaRef): string {
  const key = assetKeyOf(ref);
  const meta = key ? EXERCISE_CATALOG_MEDIA_ASSET_METADATA[key] : undefined;
  if (!meta) return '';
  const parts: string[] = [];
  if (meta.width && meta.height) parts.push(`${meta.width}×${meta.height}`);
  if (typeof meta.durationSec === 'number' && meta.durationSec > 0) {
    parts.push(`${Math.round(meta.durationSec * 10) / 10} с`);
  }
  const size = formatBytes(meta.bytes);
  if (size) parts.push(size);
  return parts.join(' · ');
}

function buildMediaLibraryItems(): MediaLibraryItem[] {
  const items: MediaLibraryItem[] = [];
  const seen = new Set<string>();

  const pushItem = (id: string, name: string, group: string, targetMuscle: string, ref: CatalogExerciseMediaRef) => {
    if (seen.has(id)) return;
    seen.add(id);
    const broad = mediaBroadGroupOf(group);
    const { mediaClass, kindLabel } = classifyMedia(ref);
    const biomechSlug = resolveBiomech3DSlugForCatalog(id);
    const search = normalizeMediaQuery(
      [name, id, ref.ref || '', ref.note || '', ref.noteEn || '', targetMuscle || '', groupLabelRu(broad)].join(' '),
    );
    items.push({
      id,
      name,
      group: broad,
      groupRu: groupLabelRu(broad),
      rawGroup: group || '',
      targetMuscle: targetMuscle || '',
      media: ref,
      mediaClass,
      kindLabel,
      biomechSlug,
      search,
      metaLine: mediaMetaLine(ref),
    });
  };

  for (const ex of EXERCISE_CATALOG_FULL) {
    const ref = EXERCISE_CATALOG_MEDIA_MAP[ex.id];
    if (!ref) continue;
    pushItem(ex.id, ex.name || ex.id, ex.group, ex.targetMuscle || '', ref);
  }
  // Медиа-записи без упражнения в каталоге не теряем (на текущих данных их 0, но контракт устойчив).
  for (const [id, ref] of Object.entries(EXERCISE_CATALOG_MEDIA_MAP)) {
    if (!seen.has(id)) pushItem(id, id, '', '', ref);
  }
  return items;
}

export const MEDIA_LIBRARY_ITEMS: readonly MediaLibraryItem[] = buildMediaLibraryItems();
const MEDIA_BY_ID: Map<string, MediaLibraryItem> = new Map(MEDIA_LIBRARY_ITEMS.map((it) => [it.id, it]));

const SR_TO_BME_SLUG: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>();
  for (const [bme, sr] of Object.entries(SPORTSREFLECTOR_BME_SLUG_ALIASES)) {
    if (!m.has(sr)) m.set(sr, bme);
  }
  return m;
})();

function mapSrGroupToBroad(group: string): string {
  const g = String(group || '').toLowerCase();
  if (g.includes('chest') || g.includes('pec')) return 'chest';
  if (g.includes('back') || g.includes('lat') || g.includes('trap') || g.includes('row')) return 'back';
  if (g.includes('shoulder') || g.includes('delt')) return 'shoulders';
  if (g.includes('bicep') || g.includes('tricep') || g.includes('arm') || g.includes('forearm')) return 'arms';
  if (g.includes('quad') || g.includes('ham') || g.includes('glute') || g.includes('calf') || g.includes('leg'))
    return 'legs';
  return 'core';
}

export interface ReferenceMp4Item {
  id: string;
  slug: string;
  title: string;
  group: string;
  groupRu: string;
  equipment: string;
  camera: string;
  primaryHighlight: string;
  videoUrl: string;
  posterUrl: string;
  videoBytes: number;
  faultCount: number;
  biomechSlug: string | null;
  search: string;
}

export const SPORTSREFLECTOR_MEDIA_LIBRARY: readonly ReferenceMp4Item[] = listSportsReflectorMedia().map((it) => {
  const broad = mapSrGroupToBroad(it.group || it.category || it.primaryHighlight);
  const faultCount = getSportsReflectorFaults(it.slug).length;
  const biomechSlug = SR_TO_BME_SLUG.get(it.slug) ?? null;
  return {
    id: `sr:${it.slug}`,
    slug: it.slug,
    title: it.exercise,
    group: broad,
    groupRu: groupLabelRu(broad),
    equipment: it.equipment,
    camera: it.camera,
    primaryHighlight: it.primaryHighlight,
    videoUrl: it.videoUrl,
    posterUrl: it.posterUrl,
    videoBytes: it.videoBytes,
    faultCount,
    biomechSlug,
    search: normalizeMediaQuery(
      [it.exercise, it.slug, it.equipment, it.group, it.primaryHighlight, groupLabelRu(broad), biomechSlug || ''].join(
        ' ',
      ),
    ),
  };
});

/** Чтение избранного из localStorage: битый JSON/не-массив/не-строки не ломают экран. */
export function loadMediaFavorites(): string[] {
  try {
    const raw = localStorage.getItem(MEDIA_LIBRARY_FAV_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === 'string');
  } catch {
    return [];
  }
}

function saveMediaFavorites(ids: string[]): void {
  try {
    localStorage.setItem(MEDIA_LIBRARY_FAV_KEY, JSON.stringify(ids));
  } catch {
    /* приватный режим / квота: избранное остаётся в памяти сессии */
  }
}

export interface BiomechanicsMediaLibraryProps {
  className?: string;
  /** Открыть 3D-разбор упражнения в хабе (если задан — переключает секцию/упражнение без события). */
  onOpen3D?: (biomechSlug: string) => void;
  /** Открыть локальное MP4 прямо в CV-анализаторе Видео-студии. */
  onAnalyzeVideo?: (payload: { url: string; fileName: string; exerciseSlug?: string | null }) => void;
}

export const BiomechanicsMediaLibrary: React.FC<BiomechanicsMediaLibraryProps> = ({
  className,
  onOpen3D,
  onAnalyzeVideo,
}) => {
  const { locale, L } = useBiomechT();
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<MediaLibraryKindFilter>('all');
  const [muscleFilter, setMuscleFilter] = useState<string>('all');
  const [onlyFav, setOnlyFav] = useState(false);
  const [favs, setFavs] = useState<string[]>(() => loadMediaFavorites().filter((id) => MEDIA_BY_ID.has(id)));
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [limitState, setLimitState] = useState<{ key: string; limit: number }>({ key: '', limit: PAGE_SIZE });

  const favSet = useMemo(() => new Set(favs), [favs]);

  // Запись избранного — эффектом (без побочных действий внутри updater'а setState).
  useEffect(() => {
    saveMediaFavorites(favs);
  }, [favs]);

  const openExercise3D = useCallback(
    (slug: string) => {
      if (onOpen3D) onOpen3D(slug);
      else dispatchTrainingOpenTab('biomechanics_lab');
    },
    [onOpen3D],
  );

  const toggleFav = useCallback((id: string) => {
    setFavs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const toggleCompare = useCallback((id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      // До 2 упражнений: третье вытесняет самое раннее (очередь).
      return [...prev, id].slice(-2);
    });
  }, []);

  const isRefMp4 = kindFilter === 'reference_mp4';

  const filteredRefMp4 = useMemo(() => {
    if (!isRefMp4) return [];
    const q = normalizeMediaQuery(query);
    return SPORTSREFLECTOR_MEDIA_LIBRARY.filter((it) => {
      if (muscleFilter !== 'all' && it.group !== muscleFilter) return false;
      if (onlyFav && !favSet.has(it.id)) return false;
      if (q && !it.search.includes(q)) return false;
      return true;
    });
  }, [isRefMp4, query, muscleFilter, onlyFav, favSet]);

  const filtered = useMemo(() => {
    if (isRefMp4) return [];
    const q = normalizeMediaQuery(query);
    return MEDIA_LIBRARY_ITEMS.filter((it) => {
      if (kindFilter === '3d') {
        if (!it.biomechSlug) return false;
      } else if (kindFilter !== 'all' && it.mediaClass !== kindFilter) {
        return false;
      }
      if (muscleFilter !== 'all' && it.group !== muscleFilter) return false;
      if (onlyFav && !favSet.has(it.id)) return false;
      if (q && !it.search.includes(q)) return false;
      return true;
    });
  }, [isRefMp4, query, kindFilter, muscleFilter, onlyFav, favSet]);

  const activeTotal = isRefMp4 ? SPORTSREFLECTOR_MEDIA_LIBRARY.length : MEDIA_LIBRARY_ITEMS.length;
  const activeFilteredLength = isRefMp4 ? filteredRefMp4.length : filtered.length;
  const filterKey = [query, kindFilter, muscleFilter, onlyFav ? 'fav' : 'all'].join('|');
  const limit = limitState.key === filterKey ? limitState.limit : PAGE_SIZE;
  const visible = filtered.slice(0, limit);
  const visibleRefMp4 = filteredRefMp4.slice(0, limit);
  const remaining = activeFilteredLength - (isRefMp4 ? visibleRefMp4.length : visible.length);
  const hasActiveFilters = query.trim() !== '' || kindFilter !== 'all' || muscleFilter !== 'all' || onlyFav;

  const compareItems = useMemo(
    () => compareIds.map((id) => MEDIA_BY_ID.get(id)).filter((it): it is MediaLibraryItem => Boolean(it)),
    [compareIds],
  );

  const showMore = useCallback(() => {
    setLimitState((prev) => ({ key: filterKey, limit: (prev.key === filterKey ? prev.limit : PAGE_SIZE) + PAGE_SIZE }));
  }, [filterKey]);

  const resetFilters = useCallback(() => {
    setQuery('');
    setKindFilter('all');
    setMuscleFilter('all');
    setOnlyFav(false);
    setLimitState({ key: '', limit: PAGE_SIZE });
  }, []);

  const emptyBecauseFavorites = onlyFav && favs.length === 0;

  return (
    <section
      data-testid="biomech-media-library"
      className={`bm-media-root${className ? ` ${className}` : ''}`}
      aria-label={L('Медиатека упражнений биомеханики')}
    >
      <div className="bm-media-head">
        <div className="bm-media-head-text">
          <div className="bm-media-eyebrow">{L('МЕДИАТЕКА · ОФЛАЙН')}</div>
          <h3 className="bm-media-title">{L('Медиатека упражнений')}</h3>
          <p className="bm-media-desc">
            {L(
              `Демонстрации техники из каталога (${MEDIA_LIBRARY_ITEMS.length} упражнений): видео, анимации и фото. Файлы хранятся локально, без внешних ссылок. Материалы — ориентир, не эталон техники.`,
              `Technique demos from the catalog (${MEDIA_LIBRARY_ITEMS.length} exercises): video, animations and photos. Files are stored locally, with no external links. Materials are a guide, not a technique gold standard.`,
            )}
          </p>
        </div>
        <div className="bm-media-count" data-testid="biomech-media-count" aria-live="polite">
          {activeFilteredLength} {L('из')} {activeTotal}
        </div>
      </div>

      <div className="bm-media-search-row">
        <input
          type="text"
          inputMode="search"
          data-testid="biomech-media-search"
          className="bm-media-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={L('Поиск по названию (RU / EN)…')}
          aria-label={L('Поиск упражнения по названию')}
          style={{ minHeight: 44 }}
        />
        <button
          type="button"
          data-testid="biomech-media-only-fav"
          aria-pressed={onlyFav}
          className="bm-media-pill bm-media-only-fav"
          style={{ minHeight: 44 }}
          onClick={() => setOnlyFav((v) => !v)}
        >
          {L(`★ Только избранное (${favSet.size})`, `★ Favorites only (${favSet.size})`)}
        </button>
      </div>

      <div className="bm-media-filter-row">
        <span id="bm-media-kind-label" className="bm-media-filter-label">
          {L('Тип')}
        </span>
        <div
          className="bm-media-pills"
          role="group"
          aria-labelledby="bm-media-kind-label"
          data-testid="biomech-media-filter-kind"
        >
          {KIND_FILTERS.map((k) => (
            <button
              key={k.id}
              type="button"
              data-testid={`biomech-media-kind-${k.id}`}
              aria-pressed={kindFilter === k.id}
              className="bm-media-pill"
              style={{ minHeight: 44 }}
              onClick={() => setKindFilter(k.id)}
            >
              {L(k.label)}
            </button>
          ))}
        </div>
      </div>

      <div className="bm-media-filter-row">
        <span id="bm-media-muscle-label" className="bm-media-filter-label">
          {L('Мышцы')}
        </span>
        <div
          className="bm-media-pills"
          role="group"
          aria-labelledby="bm-media-muscle-label"
          data-testid="biomech-media-filter-muscle"
        >
          <button
            type="button"
            data-testid="biomech-media-muscle-all"
            aria-pressed={muscleFilter === 'all'}
            className="bm-media-pill"
            style={{ minHeight: 44 }}
            onClick={() => setMuscleFilter('all')}
          >
            {L('Все группы')}
          </button>
          {MUSCLE_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              data-testid={`biomech-media-muscle-${g.id}`}
              aria-pressed={muscleFilter === g.id}
              className="bm-media-pill"
              style={{ minHeight: 44 }}
              onClick={() => setMuscleFilter(g.id)}
            >
              {L(g.label)}
            </button>
          ))}
        </div>
      </div>

      {compareItems.length > 0 && (
        <section
          className="bm-media-compare"
          data-testid="biomech-media-compare-panel"
          aria-label={L('Сравнение упражнений')}
        >
          <div className="bm-media-compare-head">
            <div className="bm-media-compare-title">
              {L('Сравнение упражнений')} ({compareItems.length} {L('из')} 2)
            </div>
            <button
              type="button"
              data-testid="biomech-media-compare-reset"
              className="bm-media-pill"
              style={{ minHeight: 44 }}
              onClick={() => setCompareIds([])}
            >
              {L('Сбросить сравнение')}
            </button>
          </div>
          <div className="bm-media-compare-grid">
            {compareItems.map((it) => (
              <div
                key={it.id}
                className="bm-media-compare-col"
                data-testid={`biomech-media-compare-item-${it.id}`}
                data-kind={it.media.kind}
              >
                <div className="bm-media-card-title">{it.name}</div>
                <div className="bm-media-badges">
                  <span className="bm-media-badge">{L(it.kindLabel)}</span>
                  <span className="bm-media-badge">{L(it.groupRu)}</span>
                  {it.biomechSlug ? (
                    <span className="bm-media-badge bm-media-badge--accent">{L('3D-разбор')}</span>
                  ) : null}
                </div>
                <ExerciseMedia exerciseId={it.id} exerciseName={it.name} muscle={it.group} />
                {it.targetMuscle ? (
                  <div className="bm-media-target">
                    {L('Цель:')} {it.targetMuscle}
                  </div>
                ) : null}
                {it.metaLine ? <div className="bm-media-meta">{localizeMediaMetaLine(it.metaLine, locale)}</div> : null}
                <div className="bm-media-actions">
                  <button
                    type="button"
                    data-testid={`biomech-media-compare-remove-${it.id}`}
                    className="bm-media-pill"
                    style={{ minHeight: 44 }}
                    onClick={() => toggleCompare(it.id)}
                  >
                    {L('✕ Убрать')}
                  </button>
                  {it.media.video && onAnalyzeVideo && (
                    <button
                      type="button"
                      data-testid={`biomech-media-analyze-${it.id}`}
                      aria-label={L(`Разобрать видео «${it.name}» в студии`, `Analyze video “${it.name}” in studio`)}
                      className="bm-media-pill"
                      style={{ minHeight: 44 }}
                      onClick={() =>
                        onAnalyzeVideo({
                          url: `/exercise-catalog-media/${it.media.video}`,
                          fileName: `${it.id}.mp4`,
                          exerciseSlug: it.biomechSlug,
                        })
                      }
                    >
                      {L('▶ В видео-студию', '▶ Open in studio')}
                    </button>
                  )}
                  {it.biomechSlug && (
                    <button
                      type="button"
                      data-testid={`biomech-media-compare-open-3d-${it.id}`}
                      className="bm-media-pill bm-media-pill--accent"
                      style={{ minHeight: 44 }}
                      onClick={() => it.biomechSlug && openExercise3D(it.biomechSlug)}
                    >
                      {L('🧬 3D-разбор')}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {compareItems.length < 2 && (
              <div className="bm-media-compare-col bm-media-compare-placeholder">
                {L('Выберите второе упражнение кнопкой «Сравнить» на карточке — оно появится рядом.')}
              </div>
            )}
          </div>
        </section>
      )}

      {isRefMp4 && (
        <div className="bm-media-sr-banner" data-testid="biomech-media-sr-banner">
          {L(
            `Эталонные офлайн 3D-видео MP4 (${SPORTSREFLECTOR_MEDIA_LIBRARY.length} шт., 720×1280) с постерами и базой ошибок. Источник: ${SPORTSREFLECTOR_PROVENANCE.name} (${SPORTSREFLECTOR_PROVENANCE.license}). Ориентир техники, не диагноз.`,
            `Offline reference 3D MP4 videos (${SPORTSREFLECTOR_MEDIA_LIBRARY.length} clips, 720×1280) with posters and fault hints. Source: ${SPORTSREFLECTOR_PROVENANCE.name} (${SPORTSREFLECTOR_PROVENANCE.license}). Technique guide, not a diagnosis.`,
          )}
        </div>
      )}

      {activeFilteredLength === 0 ? (
        <div data-testid="biomech-media-empty" className="bm-media-empty" role="status">
          <div className="bm-media-empty-title">
            {emptyBecauseFavorites ? L('В избранном пока пусто') : L('Ничего не найдено')}
          </div>
          <div className="bm-media-empty-text">
            {emptyBecauseFavorites
              ? L('Нажмите ☆ «В избранное» на карточке упражнения — оно появится здесь.')
              : L(
                  `Измените запрос или сбросьте фильтры — в каталоге ${activeTotal} материалов.`,
                  `Change the query or reset the filters — there are ${activeTotal} items in this view.`,
                )}
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              data-testid="biomech-media-reset-filters"
              className="bm-media-pill"
              style={{ minHeight: 44 }}
              onClick={resetFilters}
            >
              {L('Сбросить фильтры')}
            </button>
          )}
        </div>
      ) : isRefMp4 ? (
        <div className="bm-media-grid" data-testid="biomech-media-sr-grid">
          {visibleRefMp4.map((it) => {
            const isFav = favSet.has(it.id);
            const sizeText = localizeMediaMetaLine(formatBytes(it.videoBytes), locale);
            return (
              <article
                key={it.id}
                data-testid={`biomech-media-sr-card-${it.slug}`}
                className="bm-media-card"
                data-kind="reference_mp4"
                data-muscle-group={it.group}
              >
                <div className="bm-media-card-head">
                  <h4 className="bm-media-card-title">{it.title}</h4>
                  <div className="bm-media-badges">
                    <span className="bm-media-badge bm-media-badge--accent">
                      MP4 · {SPORTSREFLECTOR_PROVENANCE.license}
                    </span>
                    <span className="bm-media-badge">{L(it.groupRu)}</span>
                    {it.faultCount > 0 ? (
                      <span className="bm-media-badge">
                        {it.faultCount} {L('ошиб.', 'faults')}
                      </span>
                    ) : null}
                    {it.biomechSlug ? (
                      <span className="bm-media-badge bm-media-badge--accent">{L('3D-разбор')}</span>
                    ) : null}
                  </div>
                  <div className="bm-media-target">
                    {[it.equipment, it.primaryHighlight, sizeText].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <div className="bm-media-sr-media">
                  <video
                    className="bm-media-sr-video"
                    src={it.videoUrl}
                    poster={it.posterUrl}
                    controls
                    muted
                    loop
                    playsInline
                    preload="none"
                    aria-label={L(`Эталонное видео ${it.title}`, `Reference video ${it.title}`)}
                  />
                </div>
                <div className="bm-media-actions">
                  <button
                    type="button"
                    data-testid={`biomech-media-fav-${it.id}`}
                    aria-pressed={isFav}
                    className="bm-media-pill"
                    style={{ minHeight: 44 }}
                    onClick={() => toggleFav(it.id)}
                  >
                    {isFav ? L('★ В избранном') : L('☆ В избранное')}
                  </button>
                  {onAnalyzeVideo && (
                    <button
                      type="button"
                      data-testid={`biomech-media-sr-analyze-${it.slug}`}
                      className="bm-media-pill bm-media-pill--accent"
                      style={{ minHeight: 44 }}
                      onClick={() =>
                        onAnalyzeVideo({
                          url: it.videoUrl,
                          fileName: `${it.slug}.mp4`,
                          exerciseSlug: it.biomechSlug,
                        })
                      }
                    >
                      {L('▶ В видео-студию', '▶ Open in studio')}
                    </button>
                  )}
                  {it.biomechSlug && (
                    <button
                      type="button"
                      data-testid={`biomech-media-sr-open-3d-${it.slug}`}
                      className="bm-media-pill"
                      style={{ minHeight: 44 }}
                      onClick={() => it.biomechSlug && openExercise3D(it.biomechSlug)}
                    >
                      {L('🧬 3D-разбор', '🧬 3D view')}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="bm-media-grid">
          {visible.map((it) => {
            const isFav = favSet.has(it.id);
            const isCompared = compareIds.includes(it.id);
            return (
              <article
                key={it.id}
                data-testid={`biomech-media-card-${it.id}`}
                className="bm-media-card"
                data-kind={it.media.kind}
                data-muscle-group={it.group}
              >
                <div className="bm-media-card-head">
                  <h4 className="bm-media-card-title">{it.name}</h4>
                  <div className="bm-media-badges">
                    <span className="bm-media-badge">{L(it.kindLabel)}</span>
                    <span className="bm-media-badge">{L(it.groupRu)}</span>
                    {it.biomechSlug ? (
                      <span className="bm-media-badge bm-media-badge--accent">{L('3D-разбор')}</span>
                    ) : null}
                  </div>
                  {it.targetMuscle ? <div className="bm-media-target">{it.targetMuscle}</div> : null}
                </div>
                <div className="bm-media-card-media">
                  <ExerciseMedia exerciseId={it.id} exerciseName={it.name} muscle={it.group} />
                </div>
                {it.metaLine ? <div className="bm-media-meta">{localizeMediaMetaLine(it.metaLine, locale)}</div> : null}
                <div className="bm-media-actions">
                  <button
                    type="button"
                    data-testid={`biomech-media-fav-${it.id}`}
                    aria-pressed={isFav}
                    aria-label={
                      isFav
                        ? L(`Убрать «${it.name}» из избранного`, `Remove “${it.name}” from favorites`)
                        : L(`Добавить «${it.name}» в избранное`, `Add “${it.name}” to favorites`)
                    }
                    className="bm-media-pill"
                    style={{ minHeight: 44 }}
                    onClick={() => toggleFav(it.id)}
                  >
                    {isFav ? L('★ В избранном') : L('☆ В избранное')}
                  </button>
                  <button
                    type="button"
                    data-testid={`biomech-media-compare-${it.id}`}
                    aria-pressed={isCompared}
                    aria-label={
                      isCompared
                        ? L(`Убрать «${it.name}» из сравнения`, `Remove “${it.name}” from comparison`)
                        : L(`Сравнить «${it.name}» с другим упражнением`, `Compare “${it.name}” with another exercise`)
                    }
                    className="bm-media-pill"
                    style={{ minHeight: 44 }}
                    onClick={() => toggleCompare(it.id)}
                  >
                    {isCompared ? L('✓ В сравнении') : L('⇄ Сравнить')}
                  </button>
                  {it.media.video && onAnalyzeVideo && (
                    <button
                      type="button"
                      data-testid={`biomech-media-analyze-${it.id}`}
                      aria-label={L(`Разобрать видео «${it.name}» в студии`, `Analyze video “${it.name}” in studio`)}
                      className="bm-media-pill"
                      style={{ minHeight: 44 }}
                      onClick={() =>
                        onAnalyzeVideo({
                          url: `/exercise-catalog-media/${it.media.video}`,
                          fileName: `${it.id}.mp4`,
                          exerciseSlug: it.biomechSlug,
                        })
                      }
                    >
                      {L('▶ В видео-студию', '▶ Open in studio')}
                    </button>
                  )}
                  {it.biomechSlug && (
                    <button
                      type="button"
                      data-testid={`biomech-media-open-3d-${it.id}`}
                      aria-label={L(
                        `Открыть 3D-разбор упражнения «${it.name}»`,
                        `Open the 3D breakdown of exercise “${it.name}”`,
                      )}
                      className="bm-media-pill bm-media-pill--accent"
                      style={{ minHeight: 44 }}
                      onClick={() => it.biomechSlug && openExercise3D(it.biomechSlug)}
                    >
                      {L('🧬 Открыть 3D-разбор')}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {remaining > 0 && (
        <div className="bm-media-more-row">
          <button
            type="button"
            data-testid="biomech-media-more"
            className="bm-media-pill bm-media-pill--accent"
            style={{ minHeight: 44 }}
            onClick={showMore}
          >
            {L(
              `Показать ещё (${Math.min(PAGE_SIZE, remaining)} из ${remaining})`,
              `Show more (${Math.min(PAGE_SIZE, remaining)} of ${remaining})`,
            )}
          </button>
        </div>
      )}
    </section>
  );
};

export default BiomechanicsMediaLibrary;
