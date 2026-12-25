/**
 * ExerciseMedia.tsx — офлайн-медиа упражнения: видео namnq (CC0) или 2 кадра LibreFit WebP.
 *
 * Приоритет один: видео → 2 кадра → честный fallback (без выдуманных ассетов).
 * Видео монтируется лениво (IntersectionObserver, в средах без IO — сразу), muted/loop/playsInline.
 * Подпись всегда указывает источник/лицензию и что это демонстрация (AI-материал), не эталон техники;
 * variant=true — базовая/вариантная демонстрация, а не точная копия упражнения.
 * Внешних URL нет: только локальные /exercise-media/... из сгенерированного public.
 */
import React from 'react';
import { EXERCISE_MEDIA_ASSET_METADATA, EXERCISE_MEDIA_PUBLIC_BASE } from '../../../data/exercise-media-manifest';
import { STRENGTH_EXERCISE_MEDIA_MAP } from '../../../data/exercise-media-map';
import { TEXT_2, TEXT_3 } from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

export interface ExerciseMediaProps {
  exerciseId: string;
  exerciseName?: string;
}

const videoStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  maxHeight: 360,
  aspectRatio: '16 / 9',
  objectFit: 'contain',
  background: '#0b1120',
  borderRadius: 10,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
};

const imgStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  height: 'auto',
  aspectRatio: '520 / 344',
  objectFit: 'contain',
  background: 'var(--surface-3, #1e2633)',
  borderRadius: 10,
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
};

export const ExerciseMedia: React.FC<ExerciseMediaProps> = ({ exerciseId, exerciseName }) => {
  const { L } = useSsT();
  const ref = STRENGTH_EXERCISE_MEDIA_MAP[exerciseId] || null;
  const videoPath = ref?.kind === 'namnq' ? `${EXERCISE_MEDIA_PUBLIC_BASE}/namnq/${ref.ref}.mp4` : null;
  const videoMeta = videoPath ? EXERCISE_MEDIA_ASSET_METADATA[`namnq/${ref!.ref}.mp4`] || null : null;
  const imagePaths: string[] = [];
  if (ref?.kind === 'librefit') {
    for (let i = 0; i < 4; i++) {
      const rel = `librefit/${ref.ref}/${i}.webp`;
      if (EXERCISE_MEDIA_ASSET_METADATA[rel]) imagePaths.push(`${EXERCISE_MEDIA_PUBLIC_BASE}/${rel}`);
    }
  }

  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = React.useState<boolean>(() => typeof IntersectionObserver === 'undefined');
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    setFailed(false);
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

  if (!ref) return null;
  if (ref.kind === 'namnq' && !videoMeta) return null;
  if (ref.kind === 'librefit' && imagePaths.length === 0) return null;

  const altName = exerciseName || exerciseId;
  const variantNote =
    ref.variant && ref.note ? ` · ${L('базовая демонстрация', 'base demonstration')}: ${ref.note}` : '';

  if (ref.kind === 'namnq') {
    return (
      <div
        data-ss="exercise-media"
        data-kind="namnq"
        data-ex-id={exerciseId}
        data-variant={ref.variant ? 'true' : 'false'}
      >
        <div ref={wrapRef} style={{ width: '100%' }}>
          {!failed &&
            (visible ? (
              <video
                data-ss="exercise-media-video"
                src={videoPath!}
                muted
                loop
                playsInline
                autoPlay
                controls
                preload="metadata"
                aria-label={L(`Видео-демонстрация: ${altName}`, `Video demonstration: ${altName}`)}
                style={videoStyle}
                onError={() => setFailed(true)}
              />
            ) : (
              <div
                data-ss="exercise-media-placeholder"
                style={{
                  ...videoStyle,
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
          {L(
            'Видео-демонстрация · namnq/workout-free-videos v2.2.0 (CC0-1.0, AI-генерация, без водяных знаков)',
            'Video demonstration · namnq/workout-free-videos v2.2.0 (CC0-1.0, AI-generated, no watermark)',
          )}
          {variantNote}
          {L(' · не эталон техники', ' · not a technique standard')}
        </div>
      </div>
    );
  }

  return (
    <div
      data-ss="exercise-media"
      data-kind="librefit"
      data-ex-id={exerciseId}
      data-variant={ref.variant ? 'true' : 'false'}
    >
      <div
        data-ss="exercise-media-frames"
        role="group"
        aria-label={L(`2 кадра демонстрации: ${altName}`, `2 demonstration frames: ${altName}`)}
        style={{
          display: 'grid',
          gridTemplateColumns: imagePaths.length > 1 ? 'repeat(2, minmax(0, 1fr))' : '1fr',
          gap: 6,
        }}
      >
        {imagePaths.map((src, i) => (
          <img
            key={src}
            data-ss="exercise-media-frame"
            src={src}
            alt={L(`${altName} — кадр ${i + 1}`, `${altName} — frame ${i + 1}`)}
            width={520}
            height={344}
            loading="lazy"
            decoding="async"
            style={imgStyle}
          />
        ))}
      </div>
      <div data-ss="exercise-media-caption" style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.45, marginTop: 4 }}>
        {L(
          '2 кадра (старт/финиш), не видео · LibreFitOrg/LibreFit @ d89aecaa (AI-изображения, provided without restriction / as is)',
          '2 frames (start/finish), not a video · LibreFitOrg/LibreFit @ d89aecaa (AI images, provided without restriction / as is)',
        )}
        {variantNote}
        {L(' · не эталон техники', ' · not a technique standard')}
      </div>
    </div>
  );
};

export default ExerciseMedia;
