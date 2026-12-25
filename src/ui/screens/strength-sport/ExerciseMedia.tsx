/**
 * ExerciseMedia.tsx — офлайн-видео упражнения (все 121 упражнение ТА/стронга).
 *
 * Один основной MP4 на упражнение:
 *   - namnq — CC0-1.0 AI-синтетическое видео-демо (отревьюено автором, без watermark);
 *   - movekit — 3D-анимация MoveKit (preview с водяным знаком MoveKit.com);
 *   - gymvisual — 3D-анимация © Gym visual (180×180);
 *   - motion — локальная видео-анимация по 1–2 кадрам LibreFit (НЕ съёмка выполнения).
 * Видео монтируется лениво (IntersectionObserver, в средах без IO — сразу), muted/loop/playsInline,
 * poster — постер-кадр; при prefers-reduced-motion автозапуск отключается.
 * Подпись всегда указывает источник/лицензию, тип материала и «не эталон техники»;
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

export const ExerciseMedia: React.FC<ExerciseMediaProps> = ({ exerciseId, exerciseName }) => {
  const { L } = useSsT();
  const ref = STRENGTH_EXERCISE_MEDIA_MAP[exerciseId] || null;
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

  if (!ref || !meta || !posterMeta) return null;

  const altName = exerciseName || exerciseId;
  const videoSrc = `${EXERCISE_MEDIA_PUBLIC_BASE}/${ref.video}`;
  const posterSrc = `${EXERCISE_MEDIA_PUBLIC_BASE}/${ref.poster}`;
  const width = meta.width || posterMeta.width || 16;
  const height = meta.height || posterMeta.height || 9;
  const aspectRatio = `${width} / ${height}`;

  const kindLabel =
    ref.kind === 'motion'
      ? ref.frames === 1
        ? L(
            'Видео-анимация по 1 кадру (зум), не съёмка выполнения',
            'Video animatic from 1 frame (zoom), not live footage',
          )
        : L(
            'Видео-анимация по 2 кадрам (старт → финиш), не съёмка выполнения',
            'Video animatic from 2 frames (start → finish), not live footage',
          )
      : ref.kind === 'namnq'
        ? L('Видео-демонстрация', 'Video demonstration')
        : L('3D-анимация упражнения', '3D exercise animation');
  const variantNote =
    ref.variant && ref.note
      ? ` · ${L('базовая демонстрация', 'base demonstration')}: ${L(ref.note, ref.noteEn || ref.note)}`
      : '';
  const caption = `${kindLabel} · ${meta.attribution}${variantNote} · ${L('не эталон техники', 'not a technique standard')}`;
  const videoAriaLabel =
    ref.kind === 'motion'
      ? L(`Видео-анимация (не съёмка выполнения): ${altName}`, `Video animatic (not live footage): ${altName}`)
      : ref.kind === 'namnq'
        ? L(`Видео-демонстрация: ${altName}`, `Video demonstration: ${altName}`)
        : L(`3D-анимация упражнения: ${altName}`, `3D exercise animation: ${altName}`);

  return (
    <div
      data-ss="exercise-media"
      data-kind={ref.kind}
      data-ex-id={exerciseId}
      data-variant={ref.variant ? 'true' : 'false'}
      data-frames={ref.kind === 'motion' ? String(ref.frames || 2) : undefined}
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
