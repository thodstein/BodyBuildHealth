/**
 * ExerciseMedia.tsx — офлайн-видео упражнения (121 упражнение ТА/стронга + fallback на 38 из
 * основного каталога, итого 159).
 *
 * Основной источник — STRENGTH_EXERCISE_MEDIA_MAP (121 упражнение, /exercise-media/...):
 *   - namnq — CC0-1.0 AI-синтетическое видео-демо (отревьюено автором, без watermark);
 *   - brick — 3D-анимация Brick (brickgym.app, 720×720, без watermark);
 *   - talktofit — 3D-анимация TalkToFit (MIT, 720×720, без watermark);
 *   - clip - реальный видеофрагмент соревнований/демонстрации (Rutube/VK Video/Internet Archive, без звука,
 *     логотипы источника и атрибуция сохранены).
 * Если упражнения нет в STRENGTH_EXERCISE_MEDIA_MAP, используется EXERCISE_CATALOG_MEDIA_MAP
 * (/exercise-catalog-media/...): видео (talktofit/brick/clip/musclewiki/wger/namnq), 2 кадра photos
 * (LibreFit) или GIF/2D-анимация (jefit/oed); корневой узел получает data-fallback="catalog".
 * Видео монтируется лениво (IntersectionObserver, в средах без IO — сразу), muted/loop/playsInline,
 * poster — постер-кадр; при prefers-reduced-motion автозапуск отключается.
 * Подпись всегда указывает источник/лицензию, тип материала и «не эталон техники»;
 * variant=true — базовая/вариантная демонстрация, а не точная копия упражнения.
 * Внешних URL нет: только локальные /exercise-media/... и /exercise-catalog-media/... из сгенерированного public.
 */
import React from 'react';
import { EXERCISE_MEDIA_ASSET_METADATA, EXERCISE_MEDIA_PUBLIC_BASE } from '../../../data/exercise-media-manifest';
import { STRENGTH_EXERCISE_MEDIA_MAP } from '../../../data/exercise-media-map';
import {
  EXERCISE_CATALOG_MEDIA_ASSET_METADATA,
  EXERCISE_CATALOG_MEDIA_BASE,
  EXERCISE_CATALOG_MEDIA_MAP,
} from '../../../data/exercise-catalog-media';
import type { CatalogExerciseMediaKind, CatalogExerciseMediaRef } from '../../../data/exercise-catalog-media';
import { TEXT_2, TEXT_3 } from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

export interface ExerciseMediaProps {
  exerciseId: string;
  exerciseName?: string;
}

const videoBaseStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  height: 'auto',
  maxHeight: 360,
  objectFit: 'contain',
  background: '#0b1120',
  borderRadius: 10,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
};

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

const CATALOG_VIDEO_KINDS = new Set<string>(['namnq', 'talktofit', 'brick', 'clip', 'musclewiki', 'wger']);

const fallbackBoxStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 10,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  background: 'var(--surface-3, #1e2633)',
  fontSize: 12.5,
  color: TEXT_2,
};

const captionStyle: React.CSSProperties = {
  fontSize: 11.5,
  color: TEXT_3,
  lineHeight: 1.45,
  marginTop: 4,
};

function catalogKindLabel(kind: CatalogExerciseMediaKind, L: (ru: string, en?: string) => string): string {
  if (kind === 'clip') return L('Видеофрагмент (реальная съёмка)', 'Video clip (real footage)');
  if (kind === 'talktofit' || kind === 'brick') return L('3D-анимация упражнения', '3D exercise animation');
  if (kind === 'musclewiki' || kind === 'wger')
    return L('Видео-демонстрация (реальная съёмка)', 'Video demonstration (real footage)');
  if (kind === 'jefit') return L('GIF-анимация', 'GIF animation');
  if (kind === 'oed') return L('2D-анимация', '2D animation');
  if (kind === 'photos') return L('2 кадра (старт → финиш)', '2 frames (start → finish)');
  return L('Видео-демонстрация', 'Video demonstration');
}

interface CatalogFallbackProps {
  catalogRef: CatalogExerciseMediaRef;
  exerciseId: string;
  altName: string;
  failed: boolean;
  setFailedId: React.Dispatch<React.SetStateAction<string | null>>;
  visible: boolean;
  reducedMotion: boolean;
  L: (ru: string, en?: string) => string;
  wrapRef: React.RefObject<HTMLDivElement>;
}

function renderCatalogFallback({
  catalogRef,
  exerciseId,
  altName,
  failed,
  setFailedId,
  visible,
  reducedMotion,
  L,
  wrapRef,
}: CatalogFallbackProps): React.ReactNode {
  const variant = catalogRef.variant ? 'true' : 'false';
  const variantNote = catalogRef.note
    ? catalogRef.variant
      ? ` · ${L('базовая демонстрация', 'base demonstration')}: ${L(catalogRef.note, catalogRef.noteEn || catalogRef.note)}`
      : ` · ${L(catalogRef.note, catalogRef.noteEn || catalogRef.note)}`
    : '';
  const captionSuffix = `${variantNote} · ${L('не эталон техники', 'not a technique standard')}`;
  const rootProps = {
    'data-ss': 'exercise-media',
    'data-kind': catalogRef.kind,
    'data-fallback': 'catalog',
    'data-ex-id': exerciseId,
    'data-variant': variant,
  } as const;

  if (CATALOG_VIDEO_KINDS.has(catalogRef.kind) && catalogRef.video) {
    const videoRel = catalogRef.video;
    const catalogMeta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[videoRel];
    if (!catalogMeta) return null;
    const width = catalogMeta.width || 720;
    const height = catalogMeta.height || 720;
    const aspectRatio = `${width} / ${height}`;
    const videoSrc = `${EXERCISE_CATALOG_MEDIA_BASE}/${videoRel}`;
    const kindLabel = catalogKindLabel(catalogRef.kind, L);
    const caption = `${kindLabel} · ${catalogMeta.attribution}${captionSuffix}`;

    return (
      <div {...rootProps}>
        <div ref={wrapRef} style={{ width: '100%' }}>
          {!failed &&
            (visible ? (
              <video
                key={exerciseId}
                data-ss="exercise-media-video"
                src={videoSrc}
                width={width}
                height={height}
                muted
                loop
                playsInline
                autoPlay={!reducedMotion}
                controls
                preload="metadata"
                aria-label={`${kindLabel}: ${altName}`}
                style={{ ...videoBaseStyle, aspectRatio }}
                onError={(e) => {
                  const cur = e.currentTarget.currentSrc || e.currentTarget.getAttribute('src') || '';
                  if (cur.endsWith(`/${videoRel}`) || cur.endsWith(videoRel)) setFailedId(exerciseId);
                }}
              />
            ) : (
              <div
                data-ss="exercise-media-placeholder"
                style={{
                  ...videoBaseStyle,
                  aspectRatio,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12.5,
                  color: TEXT_3,
                }}
              >
                {L('Видео загрузится при прокрутке', 'Video loads when scrolled into view')}
              </div>
            ))}
          {failed && (
            <div data-ss="exercise-media-fallback" style={fallbackBoxStyle}>
              {L('Видео недоступно — проверьте локальный ассет.', 'Video unavailable — check the local asset.')}
            </div>
          )}
        </div>
        <div data-ss="exercise-media-caption" style={captionStyle}>
          {caption}
        </div>
      </div>
    );
  }

  if (catalogRef.kind === 'photos' && catalogRef.photos && catalogRef.photos.length > 0) {
    const photos = catalogRef.photos;
    const metas = photos.map((photoRel) => EXERCISE_CATALOG_MEDIA_ASSET_METADATA[photoRel] || null);
    if (metas.some((m) => !m)) return null;
    const attribution = metas[0]!.attribution;
    const caption = `${catalogKindLabel('photos', L)} · ${attribution}${captionSuffix}`;

    return (
      <div {...rootProps}>
        <div ref={wrapRef} style={{ width: '100%' }}>
          {failed ? (
            <div data-ss="exercise-media-fallback" style={fallbackBoxStyle}>
              {L('Медиа недоступно — проверьте локальный ассет.', 'Media unavailable — check the local asset.')}
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: '100%' }}>
              {photos.map((photoRel, idx) => {
                const photoMeta = metas[idx]!;
                const width = photoMeta.width || 560;
                const height = photoMeta.height || 370;
                return (
                  <img
                    key={photoRel}
                    data-ss="exercise-media-photo"
                    src={`${EXERCISE_CATALOG_MEDIA_BASE}/${photoRel}`}
                    width={width}
                    height={height}
                    loading="lazy"
                    decoding="async"
                    alt={`${altName} — ${L('кадр', 'frame')} ${idx + 1}/${photos.length}`}
                    style={{
                      ...videoBaseStyle,
                      flex: '1 1 200px',
                      width: 'auto',
                      maxWidth: '100%',
                      aspectRatio: `${width} / ${height}`,
                    }}
                    onError={(e) => {
                      const cur = e.currentTarget.currentSrc || e.currentTarget.getAttribute('src') || '';
                      if (cur.endsWith(`/${photoRel}`) || cur.endsWith(photoRel)) setFailedId(exerciseId);
                    }}
                  />
                );
              })}
            </div>
          )}
        </div>
        <div data-ss="exercise-media-caption" style={captionStyle}>
          {caption}
        </div>
      </div>
    );
  }

  if ((catalogRef.kind === 'jefit' || catalogRef.kind === 'oed') && catalogRef.image) {
    const imageRel = catalogRef.image;
    const catalogMeta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[imageRel];
    if (!catalogMeta) return null;
    const width = catalogMeta.width || (catalogRef.kind === 'oed' ? 512 : 960);
    const height = catalogMeta.height || (catalogRef.kind === 'oed' ? 384 : 540);
    const kindLabel = catalogKindLabel(catalogRef.kind, L);
    const caption = `${kindLabel} · ${catalogMeta.attribution}${captionSuffix}`;

    return (
      <div {...rootProps}>
        <div ref={wrapRef} style={{ width: '100%' }}>
          {failed ? (
            <div data-ss="exercise-media-fallback" style={fallbackBoxStyle}>
              {L('Медиа недоступно — проверьте локальный ассет.', 'Media unavailable — check the local asset.')}
            </div>
          ) : (
            <img
              key={exerciseId}
              data-ss="exercise-media-image"
              src={`${EXERCISE_CATALOG_MEDIA_BASE}/${imageRel}`}
              width={width}
              height={height}
              loading="lazy"
              decoding="async"
              alt={`${kindLabel}: ${altName}`}
              style={{ ...videoBaseStyle, aspectRatio: `${width} / ${height}` }}
              onError={(e) => {
                const cur = e.currentTarget.currentSrc || e.currentTarget.getAttribute('src') || '';
                if (cur.endsWith(`/${imageRel}`) || cur.endsWith(imageRel)) setFailedId(exerciseId);
              }}
            />
          )}
        </div>
        <div data-ss="exercise-media-caption" style={captionStyle}>
          {caption}
        </div>
      </div>
    );
  }

  return null;
}

export const ExerciseMedia: React.FC<ExerciseMediaProps> = ({ exerciseId, exerciseName }) => {
  const { L } = useSsT();
  const ref = STRENGTH_EXERCISE_MEDIA_MAP[exerciseId] || null;
  const catalogRef = ref ? null : EXERCISE_CATALOG_MEDIA_MAP[exerciseId] || null;
  const meta = ref ? EXERCISE_MEDIA_ASSET_METADATA[ref.video] || null : null;
  const posterMeta = ref ? EXERCISE_MEDIA_ASSET_METADATA[ref.poster] || null : null;

  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = React.useState<boolean>(() => typeof IntersectionObserver === 'undefined');
  const [failedId, setFailedId] = React.useState<string | null>(null);
  const [reducedMotion, setReducedMotion] = React.useState<boolean>(() => prefersReducedMotion());
  const failed = failedId === exerciseId;

  React.useEffect(() => {
    if (visible || typeof IntersectionObserver === 'undefined' || !wrapRef.current) return;
    let obs: IntersectionObserver | null = null;
    try {
      obs = new IntersectionObserver(
        (entries) => {
          if (entries.some((en) => en.isIntersecting)) {
            setVisible(true);
            obs?.disconnect();
          }
        },
        { rootMargin: '120px' },
      );
      obs.observe(wrapRef.current);
    } catch {
      setVisible(true);
    }
    return () => obs?.disconnect();
  }, [exerciseId, visible]);

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    let mq: MediaQueryList;
    try {
      mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    } catch {
      return;
    }
    setReducedMotion(mq.matches === true);
    const onChange = () => setReducedMotion(mq.matches === true);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  if (!ref) {
    if (!catalogRef) return null;
    return renderCatalogFallback({
      catalogRef,
      exerciseId,
      altName: exerciseName || exerciseId,
      failed,
      setFailedId,
      visible,
      reducedMotion,
      L,
      wrapRef,
    });
  }

  if (!meta || !posterMeta) return null;

  const altName = exerciseName || exerciseId;
  const videoSrc = `${EXERCISE_MEDIA_PUBLIC_BASE}/${ref.video}`;
  const posterSrc = `${EXERCISE_MEDIA_PUBLIC_BASE}/${ref.poster}`;
  const width = meta.width || posterMeta.width || 16;
  const height = meta.height || posterMeta.height || 9;
  const aspectRatio = `${width} / ${height}`;

  const kindLabel =
    ref.kind === 'namnq'
      ? L('Видео-демонстрация', 'Video demonstration')
      : ref.kind === 'clip'
        ? L('Видеофрагмент (реальная съёмка)', 'Video clip (real footage)')
        : L('3D-анимация упражнения', '3D exercise animation');
  const variantNote =
    ref.variant && ref.note
      ? ` · ${L('базовая демонстрация', 'base demonstration')}: ${L(ref.note, ref.noteEn || ref.note)}`
      : '';
  const caption = `${kindLabel} · ${meta.attribution}${variantNote} · ${L('не эталон техники', 'not a technique standard')}`;
  const videoAriaLabel =
    ref.kind === 'namnq'
      ? L(`Видео-демонстрация: ${altName}`, `Video demonstration: ${altName}`)
      : ref.kind === 'clip'
        ? L(`Видеофрагмент (реальная съёмка): ${altName}`, `Video clip (real footage): ${altName}`)
        : L(`3D-анимация упражнения: ${altName}`, `3D exercise animation: ${altName}`);

  return (
    <div
      data-ss="exercise-media"
      data-kind={ref.kind}
      data-ex-id={exerciseId}
      data-variant={ref.variant ? 'true' : 'false'}
    >
      <div ref={wrapRef} style={{ width: '100%' }}>
        {!failed &&
          (visible ? (
            <video
              key={exerciseId}
              data-ss="exercise-media-video"
              src={videoSrc}
              poster={posterSrc}
              width={width}
              height={height}
              muted
              loop
              playsInline
              autoPlay={!reducedMotion}
              controls
              preload="metadata"
              aria-label={videoAriaLabel}
              style={{ ...videoBaseStyle, aspectRatio }}
              onError={(e) => {
                const cur = e.currentTarget.currentSrc || e.currentTarget.getAttribute('src') || '';
                if (cur.endsWith(`/${ref.video}`) || cur.endsWith(ref.video)) setFailedId(exerciseId);
              }}
            />
          ) : (
            <div
              data-ss="exercise-media-placeholder"
              style={{
                ...videoBaseStyle,
                aspectRatio,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 12.5,
                color: TEXT_3,
              }}
            >
              {L('Видео загрузится при прокрутке', 'Video loads when scrolled into view')}
            </div>
          ))}
        {failed && (
          <div
            data-ss="exercise-media-fallback"
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-3, #1e2633)',
              fontSize: 12.5,
              color: TEXT_2,
            }}
          >
            {L('Видео недоступно — проверьте локальный ассет.', 'Video unavailable — check the local asset.')}
          </div>
        )}
      </div>
      <div data-ss="exercise-media-caption" style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.45, marginTop: 4 }}>
        {caption}
      </div>
    </div>
  );
};

export default ExerciseMedia;
