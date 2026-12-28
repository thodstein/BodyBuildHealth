/**
 * VideoHubLinkCard.tsx — компактная карточка-ссылка из любого диагностического хаба
 * в единый инструмент «Видео-лаборатория PRO» (`video_lab_hub`).
 *
 * Заменяет разрозненные встроенные видеоплееры/камеры в хабах:
 *  - по нажатию открывает единый `VideoLabHub` с предвыбранным видом спорта и упражнением;
 *  - слушает событие `he-video-hub-result` и автоматически подтягивает свежие замеры.
 */
import React, { useEffect, useState } from 'react';
import {
  VIDEO_HUB_RESULT_EVENT,
  openVideoLabHub,
  readLatestVideoHubResult,
  type VideoHubSport,
  type VideoHubSyncedResult,
} from '../../../engines/cv/video-hub-bridge';
import { armLocalize, useArmLang } from '../../../data/arm-i18n';

export interface VideoHubLinkCardProps {
  sport: VideoHubSport;
  title?: string;
  subtitle?: string;
  lift?: string;
  view?: 'front' | 'side';
  exercise?: string;
  returnTab?: string;
  returnLabel?: string;
  latestSummary?: string | null;
  onSyncResult?: (res: VideoHubSyncedResult) => void;
  ctaLabel?: string;
}

function formatResultBrief(r: VideoHubSyncedResult | null, loc: (ru: string, en: string) => string): string | null {
  if (!r || !r.measured) return null;
  const parts: string[] = [];
  if (r.score != null) parts.push(`${r.score}/100${r.grade ? ` ${r.grade}` : ''}`);
  if (r.barVelocity != null) parts.push(`vmax ${r.barVelocity.toFixed(2)} ${loc('м/с', 'm/s')}`);
  if (r.barXLoopCm != null) parts.push(`xLoop ${r.barXLoopCm} ${loc('см', 'cm')}`);
  if (r.romCm != null) parts.push(`ROM ${r.romCm} ${loc('см', 'cm')}`);
  if (r.kneeMinDeg != null) parts.push(`${loc('колено', 'knee')} ${r.kneeMinDeg}°`);
  if (r.elbowAvgDeg != null && r.elbowAvgDeg > 0) parts.push(`${loc('локти', 'elbows')} ${r.elbowAvgDeg}°`);
  if (r.maxBarTiltDeg != null && r.maxBarTiltDeg >= 3)
    parts.push(`${loc('перекос', 'tilt')} ${r.maxBarTiltDeg.toFixed(1)}°`);
  return parts.length ? parts.join(' · ') : r.note || null;
}

export const VideoHubLinkCard: React.FC<VideoHubLinkCardProps> = ({
  sport,
  title,
  subtitle,
  lift,
  view,
  exercise,
  returnTab,
  returnLabel,
  latestSummary,
  onSyncResult,
  ctaLabel,
}) => {
  const locale = useArmLang();
  const loc = (ru: string, en: string): string => armLocalize(locale, ru, en);
  const resolvedTitle = title ?? loc('📹 Видео-лаборатория PRO', '📹 Video Lab PRO');
  const resolvedSubtitle =
    subtitle ??
    loc(
      'Весь видео-разбор объединён в один инструмент: скелет, углы, траектория, VBT и экспорт',
      'All video analysis is united in one tool: skeleton, angles, trajectory, VBT and export',
    );
  const resolvedCta = ctaLabel ?? loc('📹 Открыть в Видео-хабе PRO →', '📹 Open in Video Hub PRO →');
  const [cached, setCached] = useState<VideoHubSyncedResult | null>(() => readLatestVideoHubResult(sport));

  useEffect(() => {
    setCached(readLatestVideoHubResult(sport));
  }, [sport]);

  useEffect(() => {
    const onResult = (ev: Event) => {
      const detail = (ev as CustomEvent<VideoHubSyncedResult>).detail;
      if (!detail || detail.sport !== sport) return;
      setCached(detail);
      onSyncResult?.(detail);
    };
    window.addEventListener(VIDEO_HUB_RESULT_EVENT, onResult);
    return () => window.removeEventListener(VIDEO_HUB_RESULT_EVENT, onResult);
  }, [onSyncResult, sport]);

  const brief = latestSummary || formatResultBrief(cached, loc);

  return (
    <div
      data-video-hub-link={sport}
      className="ath-scope"
      style={{
        padding: '10px 12px',
        borderRadius: 12,
        borderWidth: 1,
        borderStyle: 'solid',
        borderColor: 'var(--accent-line, rgba(56,189,248,0.35))',
        background: 'var(--accent-soft, rgba(56,189,248,0.08))',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--accent, #38bdf8)' }}>{resolvedTitle}</div>
      <div style={{ fontSize: 11, color: 'var(--text-dim, rgba(248,250,252,0.78))', lineHeight: 1.4 }}>
        {resolvedSubtitle}
      </div>
      {brief && (
        <div
          data-video-hub-brief={sport}
          className="ath-badge ath-num"
          style={{
            alignSelf: 'flex-start',
            fontSize: 11,
            color: 'var(--ok, #22c55e)',
            borderColor: 'var(--ok, rgba(34,197,94,0.35))',
            background: 'var(--ok-soft, rgba(34,197,94,0.12))',
          }}
        >
          {loc('Последний замер', 'Latest measurement')}: {brief}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          data-video-hub-open={sport}
          onClick={() =>
            openVideoLabHub({
              sport,
              lift,
              view,
              exercise,
              returnTab,
              returnLabel,
            })
          }
          style={{
            minHeight: 44,
            padding: '10px 14px',
            borderRadius: 10,
            borderWidth: 1,
            borderStyle: 'solid',
            borderColor: 'var(--accent-line, rgba(56,189,248,0.55))',
            background: 'var(--accent-soft, rgba(56,189,248,0.18))',
            color: 'var(--text, #f8fafc)',
            fontSize: 12.5,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          {resolvedCta}
        </button>
        {onSyncResult && cached && (
          <button
            type="button"
            data-video-hub-sync={sport}
            onClick={() => onSyncResult(cached)}
            style={{
              minHeight: 44,
              padding: '10px 12px',
              borderRadius: 10,
              borderWidth: 1,
              borderStyle: 'solid',
              borderColor: 'var(--border-subtle, rgba(255,255,255,0.14))',
              background: 'var(--surface-2, rgba(255,255,255,0.06))',
              color: 'var(--text, #f8fafc)',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {loc('↻ Подтянуть замер', '↻ Pull latest measurement')}
          </button>
        )}
      </div>
    </div>
  );
};

export default VideoHubLinkCard;
