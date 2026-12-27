/**
 * arm-exercise-media.tsx — демо ARM-упражнения:
 *  - licensed: видео-демонстрация (видео + фото-пара постеров);
 *  - tech_animation: локальная техническая анимация-схема (видео + 2 кадра).
 * «Вариантных» чужих роликов нет: каждое демо соответствует упражнению.
 * Внешних URL нет; видео/постеры — локальные файлы приложения.
 * Видимая подпись обобщённая: без названий источников и лицензий.
 */
import React, { useEffect, useRef, useState } from 'react';
import { useLocale } from '../../../data/interactions-labels';
import { armExerciseMediaFor, type ArmExerciseMediaRef } from '../../../data/exercise-arm-media';
import { armExerciseName } from '../../../engines/arm/arm-exercises-en';
import { ArmBadge } from './arm-ui-states';

function is3dDemoKind(kind: string): boolean {
  return kind === 'talktofit' || kind === 'brick';
}

function demoTitle(media: ArmExerciseMediaRef, locale: 'ru' | 'en'): string {
  if (media.sourceType === 'tech_animation') {
    return locale === 'en' ? 'Technical animation (movement schematic)' : 'Техническая анимация (схема движения)';
  }
  if (is3dDemoKind(media.kind)) return locale === 'en' ? '3D exercise animation' : '3D-анимация упражнения';
  return locale === 'en' ? 'Video demonstration' : 'Видео-демонстрация';
}

function sourceBadge(media: ArmExerciseMediaRef, locale: 'ru' | 'en'): string {
  if (media.sourceType === 'tech_animation') {
    return locale === 'en' ? 'technical animation' : 'техническая анимация';
  }
  if (is3dDemoKind(media.kind)) return locale === 'en' ? '3D animation' : '3D-анимация';
  return locale === 'en' ? 'video demonstration' : 'видео-демонстрация';
}

function sourceNote(media: ArmExerciseMediaRef, locale: 'ru' | 'en'): string | null {
  if (locale === 'en') return media.noteEn || null;
  return media.note || null;
}

export function ArmExerciseMedia(props: { exerciseId: string; compact?: boolean }) {
  const locale = useLocale();
  const t = (ru: string, en: string) => (locale === 'en' ? en : ru);
  const media = armExerciseMediaFor(props.exerciseId);
  const [failedPhotos, setFailedPhotos] = useState<boolean[]>([false, false]);
  const [showVideo, setShowVideo] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [inView, setInView] = useState<boolean>(() => typeof IntersectionObserver === 'undefined');
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    setFailedPhotos([false, false]);
    setShowVideo(false);
    setVideoFailed(false);
    setInView(typeof IntersectionObserver === 'undefined');
  }, [props.exerciseId]);

  useEffect(() => {
    if (inView || props.compact !== true) return;
    if (typeof IntersectionObserver === 'undefined' || !wrapRef.current) {
      setInView(true);
      return;
    }
    let obs: IntersectionObserver | null = null;
    try {
      obs = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setInView(true);
            obs?.disconnect();
          }
        },
        { rootMargin: '120px' },
      );
      obs.observe(wrapRef.current);
    } catch {
      setInView(true);
    }
    return () => obs?.disconnect();
  }, [inView, props.compact, props.exerciseId]);

  if (!media) return null;
  const exerciseName = armExerciseName(props.exerciseId, locale) || props.exerciseId;

  if (props.compact) {
    const photo = media.photos[0];
    return (
      <span
        ref={wrapRef}
        className="av2-exercise-card-media"
        data-arm="arm-exercise-media"
        data-source-type={media.sourceType}
        aria-hidden="true"
      >
        {inView && photo && !failedPhotos[0] ? (
          <img
            className="av2-exercise-thumb"
            src={photo}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setFailedPhotos((prev) => [true, prev[1]])}
          />
        ) : (
          <span className="av2-exercise-thumb av2-exercise-thumb-fallback">{t('Демо-медиа', 'Media demo')}</span>
        )}
        {media.sourceType === 'tech_animation' ? (
          <span className="av2-media-tech-tag">{t('схема', 'schematic')}</span>
        ) : null}
      </span>
    );
  }

  const note = sourceNote(media, locale);
  const photoLabels = [t('Старт движения', 'Start of movement'), t('Финиш / удержание', 'Finish / hold')];
  return (
    <div className="av2-card av2-card-tight" data-arm="arm-exercise-media" data-source-type={media.sourceType}>
      <div className="av2-row av2-row-between" style={{ marginBottom: 8 }}>
        <span className="av2-label">{demoTitle(media, locale)}</span>
        <ArmBadge tone={media.sourceType === 'tech_animation' ? 'info' : 'ok'}>{sourceBadge(media, locale)}</ArmBadge>
      </div>
      <div className="av2-media-grid">
        {[0, 1].map((idx) => {
          const src = media.photos[idx];
          const failed = failedPhotos[idx];
          return (
            <figure key={idx} className="av2-media-figure">
              {src && !failed ? (
                <img
                  className="av2-media-photo"
                  src={src}
                  alt={t(
                    `${exerciseName}: демо, кадр ${idx + 1} — ${photoLabels[idx]}`,
                    `${exerciseName}: demo, frame ${idx + 1} — ${photoLabels[idx]}`,
                  )}
                  loading="lazy"
                  decoding="async"
                  onError={() => setFailedPhotos((prev) => prev.map((v, i) => (i === idx ? true : v)))}
                />
              ) : (
                <span className="av2-media-photo av2-exercise-thumb-fallback">
                  {t('Фото недоступно', 'Photo unavailable')}
                </span>
              )}
              <figcaption className="av2-media-caption">{photoLabels[idx]}</figcaption>
            </figure>
          );
        })}
      </div>
      {note ? (
        <p className="av2-hint" data-arm="arm-media-source-note">
          {note}
        </p>
      ) : null}
      <div className="av2-row" style={{ marginTop: 8, flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="av2-btn" aria-expanded={showVideo} onClick={() => setShowVideo((v) => !v)}>
          {showVideo ? t('Скрыть видео', 'Hide video') : t('Показать видео-демо', 'Play video demo')}
        </button>
      </div>
      {showVideo ? (
        videoFailed ? (
          <p className="av2-hint" role="status">
            {t(
              'Видео-демо не загрузилось — остались фото-кадры; откройте файл позже.',
              'Video demo failed to load — the photo frames remain available.',
            )}
          </p>
        ) : (
          <video
            className="av2-media-video"
            data-arm="arm-media-video"
            src={media.video}
            poster={media.photos[0]}
            controls
            playsInline
            loop
            muted
            preload="metadata"
            aria-label={t(
              `${exerciseName}: демо (${sourceBadge(media, 'ru')})`,
              `${exerciseName}: demo (${sourceBadge(media, 'en')})`,
            )}
            onError={() => setVideoFailed(true)}
          />
        )
      ) : null}
      <p className="av2-media-caption" style={{ marginTop: 8 }}>
        {t(
          'Видео и постеры — локальные файлы приложения, без внешних запросов. Это демонстрация техники, не индивидуальная тренировка и не медицинская рекомендация.',
          'Video and posters are local app files with no external requests. This is a technique demonstration, not individual coaching or medical advice.',
        )}
      </p>
    </div>
  );
}
