import React, { useEffect, useMemo, useState } from 'react';
import type { WeightEntry } from '../../../../../engines/profile-store';
import { ruCount, RU_ENTRIES } from '../../../../../engines/ru-plural';
import { useAndroidBackHandler } from '../../../../../core/use-android-back';
import { NativeIcon } from '../../../../native/NativeIcons';
import { c, glassCard, glassTile, metricLabel, metricValue, flexBetween, glowRing, FONT } from './design';
import {
  heightInputUnitLabel,
  lengthToDisplay,
  weightToDisplay,
  weightUnitLabel,
  type ProfileUnits,
} from '../../diary-units';
import { pick, type Locale } from '../../profile-i18n';
import { lengthDisplayUnit, weightDiaryDate, weightDisplayUnit } from './weight-i18n';

interface PhotoTimelineProps {
  rows: WeightEntry[];
  units?: ProfileUnits;
  locale?: Locale;
}

interface PhotoEntry {
  date: string;
  photos: string[];
  weight?: number;
  bodyFat?: number;
  waistCm?: number;
}

export const PhotoTimeline: React.FC<PhotoTimelineProps> = ({ rows, units = 'metric', locale = 'ru' }) => {
  const wUnit = weightDisplayUnit(units, locale);
  const lUnit = lengthDisplayUnit(units, locale);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; date: string } | null>(null);

  // Лайтбокс: Escape и аппаратная «назад» закрывают просмотр, фон не скроллится.
  useAndroidBackHandler(!!lightbox, () => setLightbox(null));
  useEffect(() => {
    if (!lightbox) return;
    const prevOverflow = typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Capture + stopImmediatePropagation: лайтбокс — верхний слой, WeightDiary-окно
      // (bubble-обработчик) не должно закрыться тем же Escape.
      e.preventDefault();
      e.stopImmediatePropagation();
      setLightbox(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (typeof document !== 'undefined') document.body.style.overflow = prevOverflow;
    };
  }, [lightbox]);

  const photoEntries = useMemo<PhotoEntry[]>(() => {
    return rows
      .filter((r) => r.photos && r.photos.length > 0)
      .map((r) => ({
        date: r.date,
        photos: r.photos!,
        weight: r.weight,
        bodyFat: r.bodyFat,
        waistCm: r.waistCm,
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [rows]);

  if (!photoEntries.length) {
    return (
      <div style={glassCard}>
        <div style={{ ...metricLabel, fontSize: 13, marginBottom: 8 }}>
          {pick(locale, 'Лента прогресса (фото)', 'Progress timeline (photos)')}
        </div>
        <p style={{ color: c.text3, fontSize: 12 }}>
          {pick(
            locale,
            'Добавьте фото к записям веса для визуализации прогресса',
            'Add photos to weight entries to visualize progress',
          )}
        </p>
      </div>
    );
  }

  return (
    <>
      <section style={glassCard}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ ...metricLabel, fontSize: 13 }}>
            {pick(locale, 'Лента прогресса', 'Progress timeline')}{' '}
            <span style={{ color: c.text3, fontWeight: 400 }}>
              (
              {pick(locale, `${ruCount(photoEntries.length, RU_ENTRIES)} с фото`, `${photoEntries.length} with photos`)}
              )
            </span>
          </div>
          <small style={{ color: c.text3, fontSize: 11 }}>
            {pick(locale, 'Клик на фото — увеличить', 'Tap a photo to enlarge')}
          </small>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {photoEntries.map((entry, idx) => {
            const dateText = weightDiaryDate(entry.date, locale);
            return (
              <div key={entry.date} style={glassTile}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 0',
                    cursor: 'pointer',
                    borderBottom: `1px solid ${c.cardBorder}`,
                    marginBottom: entry.photos.length > 0 && expandedIndex === idx ? '12px' : '0',
                  }}
                  onClick={() => setExpandedIndex(expandedIndex === idx ? null : idx)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={glowRing(c.blue, 32)}>
                        <span style={{ ...metricValue, display: 'inline-flex', color: c.blue, marginTop: 2 }}>
                          <NativeIcon name="camera" size={14} />
                        </span>
                      </div>
                      <span
                        style={{
                          fontSize: 15,
                          fontWeight: 700,
                          fontVariantNumeric: 'tabular-nums',
                          fontFamily: FONT,
                          color: c.text,
                        }}
                      >
                        {dateText}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {entry.weight !== undefined && (
                        <span
                          style={{
                            ...metricValue,
                            fontSize: 13,
                            fontWeight: 700,
                            color: c.green,
                            background: c.gradGreen,
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                            backgroundClip: 'text',
                          }}
                        >
                          {weightToDisplay(entry.weight, units).toFixed(1)} {wUnit}
                        </span>
                      )}
                      {entry.bodyFat !== undefined && (
                        <span
                          style={{
                            ...metricValue,
                            fontSize: 13,
                            fontWeight: 700,
                            background: c.gradOrange,
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                            backgroundClip: 'text',
                          }}
                        >
                          {entry.bodyFat.toFixed(1)}% {pick(locale, 'жир', 'fat')}
                        </span>
                      )}
                      {entry.waistCm !== undefined && (
                        <span
                          style={{
                            ...metricValue,
                            fontSize: 13,
                            fontWeight: 700,
                            color: c.blue,
                            background: c.gradBlue,
                            WebkitBackgroundClip: 'text',
                            WebkitTextFillColor: 'transparent',
                            backgroundClip: 'text',
                          }}
                        >
                          {pick(locale, 'Талия', 'Waist')} {lengthToDisplay(entry.waistCm, units).toFixed(1)} {lUnit}
                        </span>
                      )}
                    </div>
                  </div>
                  <span
                    style={{
                      color: c.text3,
                      fontSize: 14,
                      transition: 'transform 0.2s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
                      transform: expandedIndex === idx ? 'rotate(180deg)' : 'rotate(0deg)',
                    }}
                  >
                    ▼
                  </span>
                </div>

                {expandedIndex === idx && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    {entry.photos.map((src, i) => (
                      <img
                        key={i}
                        src={src}
                        decoding="async"
                        alt={`Progress ${dateText} #${i + 1}`}
                        role="button"
                        tabIndex={0}
                        aria-label={pick(
                          locale,
                          `Увеличить фото ${entry.date} #${i + 1}`,
                          `Enlarge photo ${dateText} #${i + 1}`,
                        )}
                        onClick={() => setLightbox({ src, date: entry.date })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setLightbox({ src, date: entry.date });
                          }
                        }}
                        style={{
                          maxWidth: 'calc(33.333% - 6px)',
                          minWidth: 140,
                          minHeight: 44,
                          maxHeight: 280,
                          borderRadius: 12,
                          objectFit: 'cover',
                          cursor: 'zoom-in',
                          background: '#0c0c0e',
                          boxShadow: '0 8px 24px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.06)',
                          transition: 'transform 0.2s cubic-bezier(0.25, 0.46, 0.45, 0.94), box-shadow 0.2s',
                        }}
                        loading="lazy"
                        onMouseEnter={(e) => {
                          e.currentTarget.style.transform = 'scale(1.02)';
                          e.currentTarget.style.boxShadow =
                            '0 16px 40px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.1)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.transform = 'scale(1)';
                          e.currentTarget.style.boxShadow =
                            '0 8px 24px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.06)';
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={pick(locale, `Фото ${lightbox.date}`, `Photo ${weightDiaryDate(lightbox.date, locale)}`)}
          onClick={() => setLightbox(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 3000,
            background: 'rgba(0,0,0,0.9)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <img
            src={lightbox.src}
            alt={pick(
              locale,
              `Фото прогресса ${lightbox.date}`,
              `Progress photo ${weightDiaryDate(lightbox.date, locale)}`,
            )}
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 12 }}
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightbox(null);
            }}
            aria-label={pick(locale, 'Закрыть фото', 'Close photo')}
            style={{
              position: 'fixed',
              top: 16,
              right: 16,
              width: 44,
              height: 44,
              minWidth: 44,
              minHeight: 44,
              borderRadius: 22,
              border: '1px solid rgba(255,255,255,0.25)',
              background: 'rgba(0,0,0,0.65)',
              color: '#fff',
              fontSize: 18,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>
      )}
    </>
  );
};
