/**
 * ExerciseMedia.tsx — демонстрация техники для основного каталога тренировок
 * (Exercise Lab, карточки упражнений BB-плана).
 *
 * Приоритет источников (один на упражнение):
 *   1) видео — локальное MP4-демо: namnq (CC0-1.0), talktofit/brick (3D, 720×720),
 *      musclewiki (реальная съёмка, watermark MUSCLEWIKI), wger (CC BY-SA 4.0), clip (реальный фрагмент);
 *   2) анимации — JEFIT GIF 960×540 или OED 2D-анимация 512×384 (WebP/GIF) через <img loading="lazy">;
 *   3) photos — 2 кадра WebP «старт → финиш» из LibreFit (AI-generated, «as is»);
 *   4) fallback — статичная SVG-схема BbExerciseIllustration (зона мышц).
 * Видео монтируется лениво (IntersectionObserver; без IO — сразу), muted/loop/playsInline,
 * preload="none"; при ошибке загрузки — fallback на SVG. Для упражнений из 3D-каталога
 * биомеханики — чип «3D-разбор» (deep-link на вкладку biomechanics_lab).
 * Внешних URL нет: только локальные /exercise-catalog-media/... из сгенерированного public.
 */
import React from 'react';
import { BbExerciseIllustration } from './BbExerciseIllustration';
import { dispatchTrainingOpenTab } from './training-open-tab';
import {
  EXERCISE_CATALOG_MEDIA_BASE,
  EXERCISE_CATALOG_MEDIA_MAP,
  EXERCISE_CATALOG_MEDIA_ASSET_METADATA,
} from '../../../data/exercise-catalog-media';
import { EXERCISE_CATALOG_FULL } from '../../../core/exercise-catalog';
import { EXERCISE_BIOMECH_3D_MAP } from '../../../data/exercise-biomech-3d-map';

export interface ExerciseMediaProps {
  exerciseId?: string;
  exerciseName?: string;
  muscle?: string;
  /** Размер fallback-иллюстрации (SVG), по умолчанию 64. */
  size?: number;
  /** Компактный режим (без подписи-дисклеймера). */
  hideCaption?: boolean;
}

let nameIndex: Map<string, string> | null = null;
function resolveCatalogId(exerciseId?: string, exerciseName?: string): string | null {
  if (exerciseId && EXERCISE_CATALOG_MEDIA_MAP[exerciseId]) return exerciseId;
  if (!exerciseName) return null;
  if (!nameIndex) {
    nameIndex = new Map();
    for (const e of EXERCISE_CATALOG_FULL) if (e.name) nameIndex.set(e.name, e.id);
  }
  const id = nameIndex.get(exerciseName);
  return id && EXERCISE_CATALOG_MEDIA_MAP[id] ? id : null;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

const boxStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  maxWidth: 420,
  height: 'auto',
  borderRadius: 10,
  background: 'var(--surface-subtle, rgba(255,255,255,0.03))',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
};

export const ExerciseMedia: React.FC<ExerciseMediaProps> = ({
  exerciseId,
  exerciseName,
  muscle,
  size = 64,
  hideCaption = false,
}) => {
  const id = resolveCatalogId(exerciseId, exerciseName);
  const ref = id ? EXERCISE_CATALOG_MEDIA_MAP[id] : null;
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = React.useState<boolean>(() => typeof IntersectionObserver === 'undefined');
  const [failed, setFailed] = React.useState<boolean>(false);
  const [photoIdx, setPhotoIdx] = React.useState<number>(0);
  const [reducedMotion, setReducedMotion] = React.useState<boolean>(() => prefersReducedMotion());

  React.useEffect(() => {
    setFailed(false);
    setPhotoIdx(0);
  }, [id]);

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
  }, [id, visible]);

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

  const biomechSlug = id ? EXERCISE_BIOMECH_3D_MAP[id] : undefined;
  const altName = exerciseName || id || '';
  const fallback = <BbExerciseIllustration muscle={muscle} size={size} />;

  if (!id || !ref) {
    return (
      <div data-bb="exercise-media" data-kind="svg" data-ex-id={id || undefined}>
        {fallback}
      </div>
    );
  }

  const threeDChip = biomechSlug ? (
    <button
      type="button"
      data-bb="exercise-media-3d"
      onClick={() => dispatchTrainingOpenTab('biomechanics_lab')}
      aria-label={`Открыть 3D-разбор упражнения «${altName}» в биомеханике`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        minHeight: 44,
        padding: '0 12px',
        borderRadius: 10,
        border: '1px solid var(--accent-soft, rgba(0,230,138,0.25))',
        background: 'var(--surface-subtle, rgba(0,230,138,0.06))',
        color: 'var(--accent, #00e68a)',
        fontSize: 12,
        fontWeight: 700,
        cursor: 'pointer',
      }}
    >
      🧬 3D-разбор
    </button>
  ) : null;

  const variantNote = ref.note ? (ref.variant ? ` · базовая демонстрация: ${ref.note}` : ` · ${ref.note}`) : '';

  const isVideoKind =
    ref.kind === 'namnq' ||
    ref.kind === 'talktofit' ||
    ref.kind === 'brick' ||
    ref.kind === 'clip' ||
    ref.kind === 'musclewiki' ||
    ref.kind === 'wger';

  if (isVideoKind && ref.video) {
    const is3d = ref.kind === 'talktofit' || ref.kind === 'brick';
    const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[ref.video];
    const videoSrc = `${EXERCISE_CATALOG_MEDIA_BASE}/${ref.video}`;
    const width = meta?.width || 720;
    const height = meta?.height || 720;
    const caption =
      ref.kind === 'talktofit'
        ? `3D-анимация · TalkToFit 3D Exercises (MIT) · 720×720${variantNote} · не эталон техники`
        : ref.kind === 'brick'
          ? `3D-анимация · Brick (brickgym.app) · 720×720${variantNote} · не эталон техники`
          : ref.kind === 'musclewiki'
            ? `Видео-демонстрация · MuscleWiki (musclewiki.com, © MuscleWiki; watermark «MUSCLEWIKI» сохранён; ${width}×${height})${variantNote} · не эталон техники`
            : ref.kind === 'wger'
              ? `Видео-демонстрация · wger.de (CC BY-SA 4.0, автор Goulart; без watermark)${variantNote} · не эталон техники`
              : ref.kind === 'clip'
                ? `${meta?.attribution || 'Реальный видеофрагмент'}${variantNote} · не эталон техники`
                : `Видео-демонстрация · namnq/workout-free-videos v2.2.0 (CC0-1.0, AI-generated)${variantNote} · не эталон техники`;
    return (
      <div data-bb="exercise-media" data-kind={ref.kind} data-ex-id={id}>
        <div ref={wrapRef} style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
          {!failed &&
            (visible ? (
              <video
                key={id}
                data-bb="exercise-media-video"
                src={videoSrc}
                width={width}
                height={height}
                muted
                loop
                playsInline
                autoPlay={!reducedMotion}
                controls
                preload="none"
                aria-label={`${is3d ? '3D-анимация' : 'Видео-демонстрация'}: ${altName}`}
                style={{
                  ...boxStyle,
                  aspectRatio: `${width} / ${height}`,
                  objectFit: 'contain',
                  background: '#0b1120',
                }}
                onError={(e) => {
                  const cur = e.currentTarget.currentSrc || e.currentTarget.getAttribute('src') || '';
                  if (cur.endsWith(`/${ref.video}`) || cur.endsWith(ref.video!)) setFailed(true);
                }}
              />
            ) : (
              <div
                data-bb="exercise-media-placeholder"
                style={{
                  ...boxStyle,
                  aspectRatio: `${width} / ${height}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  color: 'var(--text-muted, rgba(255,255,255,0.6))',
                }}
              >
                Видео загрузится при прокрутке
              </div>
            ))}
          {failed && <div data-bb="exercise-media-fallback">{fallback}</div>}
          {!hideCaption && !failed && (
            <div
              data-bb="exercise-media-caption"
              style={{ fontSize: 11, lineHeight: 1.45, color: 'var(--text-muted, rgba(255,255,255,0.6))' }}
            >
              {caption}
            </div>
          )}
          {threeDChip}
        </div>
      </div>
    );
  }

  if ((ref.kind === 'jefit' || ref.kind === 'oed') && ref.image) {
    const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[ref.image];
    const imageSrc = `${EXERCISE_CATALOG_MEDIA_BASE}/${ref.image}`;
    const width = meta?.width || (ref.kind === 'oed' ? 512 : 960);
    const height = meta?.height || (ref.kind === 'oed' ? 384 : 540);
    const isGif = ref.kind === 'jefit' || /\.gif$/i.test(ref.image);
    const kindLabel = isGif ? 'GIF-анимация' : '2D-анимация';
    const caption =
      ref.kind === 'jefit'
        ? `GIF-анимация · JEFIT (jefit.com, © JEFIT; personal use; без watermark; ${width}×${height})${variantNote} · не эталон техники`
        : `2D-анимация · Open Exercises Dataset (laurentwu/open-exercises-dataset, CC BY 4.0; ${width}×${height})${variantNote} · не эталон техники`;
    return (
      <div data-bb="exercise-media" data-kind={ref.kind} data-ex-id={id}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
          {failed ? (
            <div data-bb="exercise-media-fallback">{fallback}</div>
          ) : (
            <img
              key={id}
              data-bb="exercise-media-image"
              src={imageSrc}
              width={width}
              height={height}
              loading="lazy"
              decoding="async"
              alt={`${kindLabel}: ${altName}`}
              style={{
                ...boxStyle,
                aspectRatio: `${width} / ${height}`,
                objectFit: 'contain',
                background: '#0b1120',
              }}
              onError={() => setFailed(true)}
            />
          )}
          {!hideCaption && !failed && (
            <div
              data-bb="exercise-media-caption"
              style={{ fontSize: 11, lineHeight: 1.45, color: 'var(--text-muted, rgba(255,255,255,0.6))' }}
            >
              {caption}
            </div>
          )}
          {threeDChip}
        </div>
      </div>
    );
  }

  if (ref.kind === 'photos' && ref.photos && ref.photos.length > 0) {
    const list = ref.photos;
    const current = list[Math.min(photoIdx, list.length - 1)];
    const meta = EXERCISE_CATALOG_MEDIA_ASSET_METADATA[current];
    const width = meta?.width || 16;
    const height = meta?.height || 9;
    const caption = '2 кадра (старт → финиш) · LibreFit (AI-generated, as is) · не эталон техники';
    return (
      <div data-bb="exercise-media" data-kind="photos" data-ex-id={id} data-frames={String(list.length)}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
          {failed ? (
            <div data-bb="exercise-media-fallback">{fallback}</div>
          ) : (
            <button
              type="button"
              data-bb="exercise-media-photos"
              onClick={() => setPhotoIdx((i) => (i + 1) % list.length)}
              aria-label={
                list.length > 1
                  ? `Кадр ${photoIdx + 1} из ${list.length}: ${altName}. Нажмите, чтобы переключить кадр`
                  : `Иллюстрация: ${altName}`
              }
              style={{
                padding: 0,
                border: 'none',
                background: 'transparent',
                cursor: list.length > 1 ? 'pointer' : 'default',
                minHeight: 44,
              }}
            >
              <img
                key={current}
                data-bb="exercise-media-photo"
                src={`${EXERCISE_CATALOG_MEDIA_BASE}/${current}`}
                width={width}
                height={height}
                loading="lazy"
                decoding="async"
                alt={`${altName} — кадр ${photoIdx + 1} из ${list.length}`}
                style={{
                  ...boxStyle,
                  aspectRatio: `${width} / ${height}`,
                  objectFit: 'contain',
                  background: '#0b1120',
                }}
                onError={() => setFailed(true)}
              />
            </button>
          )}
          {!hideCaption && !failed && (
            <div
              data-bb="exercise-media-caption"
              style={{ fontSize: 11, lineHeight: 1.45, color: 'var(--text-muted, rgba(255,255,255,0.6))' }}
            >
              {caption}
            </div>
          )}
          {threeDChip}
        </div>
      </div>
    );
  }

  return (
    <div data-bb="exercise-media" data-kind="svg" data-ex-id={id}>
      {fallback}
    </div>
  );
};

export default ExerciseMedia;
