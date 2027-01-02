/**
 * BiomechanicsSportsReflectorAdvisory.tsx — VX-03: справочная карточка SportsReflector Open
 * (CC BY 4.0) для упражнения биомеханики. Только ориентир: связь slug задаётся явной картой
 * `SPORTSREFLECTOR_BME_SLUG_ALIASES` в `sportsreflector-reference.engine.ts`; оценка техники,
 * дефекты и расчёт What-If не меняются. Несопоставленный slug → карточка не рендерится.
 *
 * Стили — inline на токенах студии `--bv-*` (fallback — существующие значения токенов),
 * без новых hex-литералов, кнопок и интерактивных элементов (тап-цель 44px не требуется).
 */
import React, { useMemo, useState } from 'react';
import {
  getSportsReflectorForBiomechanicsSlug,
  getSportsReflectorMedia,
  SPORTSREFLECTOR_PROVENANCE,
} from '../../../engines/studios/sportsreflector-reference.engine';
import { useBiomechT, type Locale } from './BiomechanicsI18n';

export interface BiomechanicsSportsReflectorAdvisoryProps {
  /** Slug упражнения биомеханики (snake_case, как в src/data/biomechanics/exercises.json). */
  exerciseSlug?: string | null;
  /** Дополнительный класс контейнера (например, для отступов в конкретной панели). */
  className?: string;
  /** Загрузить локальное эталонное MP4 в CV-анализатор Видео-студии. */
  onAnalyzeReference?: (payload: { url: string; fileName: string; exerciseSlug?: string | null }) => void;
}

const SEVERITY_RU: Record<string, string> = {
  high: 'высокая',
  medium: 'средняя',
  low: 'низкая',
};

const JOINT_RU: Record<string, string> = {
  knee: 'колено',
  hip: 'ТБС',
  elbow: 'локоть',
  shoulder: 'плечо',
  ankle: 'голеностоп',
  wrist: 'кисть',
  torso_lean: 'наклон корпуса',
  spine: 'позвоночник',
  lower_back: 'поясница',
};

function severityLabel(severity: string, locale: Locale): string {
  if (locale === 'en') return severity;
  return SEVERITY_RU[severity] ?? severity;
}

function jointLabel(joint: string, locale: Locale): string {
  if (locale === 'en') return joint;
  return JOINT_RU[joint] ?? joint;
}

const S = {
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    minWidth: 0,
    maxWidth: '100%',
    padding: '10px 12px',
    border: '1px solid var(--bv-line, rgba(96, 165, 250, 0.18))',
    borderRadius: 12,
    background: 'linear-gradient(180deg, rgba(16, 32, 58, 0.72), rgba(11, 22, 40, 0.9))',
    color: 'var(--bv-text, var(--text, #e6f0ff))',
    fontSize: 11.5,
    lineHeight: 1.45,
    overflowWrap: 'anywhere',
  },
  head: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    minWidth: 0,
  },
  title: {
    fontSize: 12,
    fontWeight: 800,
    color: 'var(--bv-text, #e6f0ff)',
  },
  badge: {
    flex: '0 0 auto',
    padding: '2px 7px',
    borderRadius: 999,
    border: '1px solid rgba(245, 185, 66, 0.45)',
    background: 'var(--bv-amber-soft, rgba(245, 185, 66, 0.14))',
    color: 'var(--bv-amber, #f5b942)',
    fontFamily: 'var(--bv-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)',
    fontSize: 10,
    fontWeight: 800,
    whiteSpace: 'nowrap',
  },
  match: {
    fontSize: 12,
    fontWeight: 700,
    color: 'var(--bv-text, #e6f0ff)',
  },
  muted: {
    color: 'var(--bv-muted, #8fa6c5)',
    fontSize: 10.5,
    fontWeight: 500,
  },
  block: {
    display: 'flex',
    flexDirection: 'column',
    gap: 3,
    minWidth: 0,
  },
  sub: {
    fontSize: 10.5,
    fontWeight: 700,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'var(--bv-dim, #6f87a8)',
  },
  list: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    minWidth: 0,
  },
  item: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: '4px 8px',
    minWidth: 0,
    padding: '4px 7px',
    borderRadius: 8,
    border: '1px solid var(--bv-line, rgba(96, 165, 250, 0.18))',
    background: 'rgba(5, 11, 22, 0.45)',
  },
  itemName: {
    fontSize: 11.5,
    fontWeight: 700,
    color: 'var(--bv-text, #e6f0ff)',
  },
  meta: {
    fontSize: 10.5,
    color: 'var(--bv-muted, #8fa6c5)',
  },
  disclaimer: {
    paddingTop: 6,
    borderTop: '1px dashed var(--bv-line, rgba(96, 165, 250, 0.18))',
    fontSize: 10.5,
    lineHeight: 1.5,
    color: 'var(--bv-muted, #8fa6c5)',
  },
} satisfies Record<string, React.CSSProperties>;

export const BiomechanicsSportsReflectorAdvisory: React.FC<BiomechanicsSportsReflectorAdvisoryProps> = ({
  exerciseSlug,
  className,
  onAnalyzeReference,
}) => {
  const { locale, L } = useBiomechT();
  const [showVideo, setShowVideo] = useState(false);
  const reference = useMemo(() => getSportsReflectorForBiomechanicsSlug(exerciseSlug), [exerciseSlug]);
  const media = useMemo(() => (reference ? getSportsReflectorMedia(reference.srSlug) : null), [reference]);
  if (!reference) return null;

  const { srSlug, exercise, faults, substitutes } = reference;
  const topFaults = faults.slice(0, 3);
  const topSubs = substitutes.slice(0, 3);
  const title = L('Справочник SportsReflector (ориентир)', 'SportsReflector reference (advisory)');

  return (
    <section
      className={className ? `bv-sr-advisory ${className}` : 'bv-sr-advisory'}
      data-testid="biomech-sr-advisory"
      data-sr-slug={srSlug}
      aria-label={title}
      style={S.root}
    >
      <div style={S.head}>
        <span style={S.title}>{title}</span>
        <span style={S.badge}>{SPORTSREFLECTOR_PROVENANCE.license}</span>
      </div>
      <div style={S.match} data-testid="biomech-sr-match">
        {exercise.exercise} <span style={S.muted}>· {srSlug}</span>
      </div>
      {media && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button
              type="button"
              data-testid="biomech-sr-toggle-video"
              aria-pressed={showVideo}
              onClick={() => setShowVideo((v) => !v)}
              style={{
                minHeight: 44,
                padding: '6px 10px',
                borderRadius: 10,
                border: '1px solid var(--bv-line, rgba(96, 165, 250, 0.28))',
                background: showVideo ? 'rgba(56, 189, 248, 0.16)' : 'rgba(5, 11, 22, 0.55)',
                color: 'var(--bv-text, #e6f0ff)',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {showVideo
                ? L('Скрыть эталонное MP4', 'Hide reference MP4')
                : L('▶ Смотреть эталон MP4', '▶ Watch reference MP4')}
            </button>
            {onAnalyzeReference && (
              <button
                type="button"
                data-testid="biomech-sr-analyze-video"
                onClick={() =>
                  onAnalyzeReference({
                    url: media.videoUrl,
                    fileName: `${media.slug}.mp4`,
                    exerciseSlug: exerciseSlug ?? null,
                  })
                }
                style={{
                  minHeight: 44,
                  padding: '6px 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(245, 185, 66, 0.45)',
                  background: 'var(--bv-amber-soft, rgba(245, 185, 66, 0.14))',
                  color: 'var(--bv-amber, #f5b942)',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {L('⚡ Разобрать эталон в CV', '⚡ Analyze reference in CV')}
              </button>
            )}
          </div>
          {showVideo && (
            <video
              data-testid="biomech-sr-video"
              src={media.videoUrl}
              poster={media.posterUrl}
              controls
              muted
              loop
              playsInline
              preload="metadata"
              aria-label={L(`Эталонное 3D-видео ${exercise.exercise}`, `Reference 3D video for ${exercise.exercise}`)}
              style={{
                width: '100%',
                maxHeight: 280,
                borderRadius: 10,
                background: '#050b16',
                objectFit: 'contain',
              }}
            />
          )}
        </div>
      )}
      {topFaults.length > 0 && (
        <div style={S.block}>
          <div style={S.sub}>
            {L('Типовые ошибки донора', 'Donor typical faults')} ({topFaults.length})
          </div>
          <ul style={S.list}>
            {topFaults.map((f, i) => (
              <li key={`${f.fault_id}-${i}`} style={S.item} data-testid="biomech-sr-fault">
                <b style={S.itemName}>{f.name}</b>
                <span style={S.meta}>
                  {severityLabel(f.severity, locale)} · {jointLabel(f.primary_joint, locale)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {topSubs.length > 0 && (
        <div style={S.block}>
          <div style={S.sub}>{L('Замены (топ-3)', 'Substitutions (top 3)')}</div>
          <ul style={S.list}>
            {topSubs.map((s) => (
              <li key={s.slug} style={S.item} data-testid="biomech-sr-sub">
                <b style={S.itemName}>{s.exercise}</b>
                <span style={S.muted}>· {s.slug}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div style={S.disclaimer} data-testid="biomech-sr-disclaimer">
        {L(
          `Справочник-ориентир (${SPORTSREFLECTOR_PROVENANCE.license}); не влияет на оценку техники и расчёт What-If; не диагноз.`,
          `Advisory reference (${SPORTSREFLECTOR_PROVENANCE.license}); does not affect technique scoring or What-If calculations; not a diagnosis.`,
        )}
      </div>
    </section>
  );
};

export default BiomechanicsSportsReflectorAdvisory;
