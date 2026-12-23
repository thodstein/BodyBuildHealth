/**
 * TrainingRecapOverlay.tsx — модальный оверлей «Месяц в цифрах» / «Год в цифрах» (S3).
 *
 * • Слайды из `training-recap.engine` (обзор, топ-упражнение, рекорды, мышцы,
 *   регулярность/сравнение), листание ‹ › / точками, счётчик `1 / N` (aria-live).
 * • Пустой период — честное состояние без нулей; год ниже порога — карточка с
 *   причиной (`reason`) и только реальными фактами.
 * • «Поделиться PNG» — Canvas 2D офлайн 1080×1350 → `saveBlobApk` + `shareOutcomeLabel`;
 *   при отсутствии canvas/ошибке — `failed` без исключений.
 * • S3-архив: прошедшие месяцы с данными автосохраняются в архив один раз и
 *   молча; «📦 Сохранить снимок» (month) сохраняет/обновляет текущий месяц и
 *   показывает честный статус (`role="status"`). Просмотр сохранённого снимка
 *   (`archiveEntry`) строит слайды/PNG из `entry.data`, не пересчитывает по
 *   живой истории, не автосохраняется и не перезаписывает архив (кнопка
 *   сохранения disabled + честная подсказка «Открыт сохранённый снимок»).
 * • Единицы профиля (кг/lb) применяются только к отображаемым строкам слайдов
 *   и PNG; данные/архив остаются каноническими кг.
 * • Escape и клик по backdrop закрывают; кнопки ≥44px; токены приложения;
 *   SSR-safe (эффекты только в useEffect, рендер не трогает window/document).
 */
import React from 'react';
import { isIsoDate, localIsoDate } from '../../../core/local-date';
import type { WorkoutLog } from '../../../core/types';
import { saveBlobApk, shareOutcomeLabel, type ApkShareOutcome } from '../../../core/apk-share';
import { formatTonnage, getProfileUnits, type ProfileUnits } from '../../../core/profile-units';
import {
  buildMonthlyRecap,
  buildRecapSlides,
  buildYearInReview,
  loadRecapArchive,
  saveMonthlyRecapSnapshot,
  type MonthlyRecap,
  type RecapArchiveEntry,
  type RecapSlide,
  type YearInReview,
} from '../../../engines/training-recap.engine';
import { ACCENT } from './diary-tokens';

export interface TrainingRecapOverlayProps {
  mode: 'month' | 'year';
  /** Любая локальная ISO-дата периода; по умолчанию — сегодня. */
  anchorIso?: string;
  workouts: WorkoutLog[];
  /** Цель тренировок в неделю из профиля (как в «Итогах»); не задана → серия фактом. */
  goalWeeks?: number | null;
  /** Сохранённый снимок месяца: слайды/PNG из `entry.data` без пересчёта по workouts. */
  archiveEntry?: RecapArchiveEntry | null;
  onClose: () => void;
}

/* ─── Canvas-карточка текущего слайда (офлайн, 1080×1350) ─── */

const CANVAS_FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

function fitCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const raw = String(text ?? '');
  if (!raw) return '';
  try {
    if (ctx.measureText(raw).width <= maxWidth) return raw;
    let s = raw;
    while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
    return `${s}…`;
  } catch {
    return raw;
  }
}

function wrapCanvasLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const raw = String(text ?? '').trim();
  if (!raw) return [];
  try {
    const words = raw.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let i = 0;
    while (i < words.length && lines.length < maxLines) {
      let line = words[i++];
      while (i < words.length && ctx.measureText(`${line} ${words[i]}`).width <= maxWidth) {
        line += ` ${words[i++]}`;
      }
      lines.push(line);
    }
    const truncated = i < words.length;
    if (lines.length > 0) {
      const li = lines.length - 1;
      if (truncated || ctx.measureText(lines[li]).width > maxWidth) {
        lines[li] = fitCanvasText(ctx, `${lines[li]}…`, maxWidth).replace(/……+$/, '…');
      }
    }
    return lines;
  } catch {
    return [raw];
  }
}

/** Рисует слайд отчёта на 2D-контексте (экспорт для тестов/превью). */
export function drawRecapCard(ctx: CanvasRenderingContext2D, slide: RecapSlide, width = 1080, height = 1350): void {
  const W = Number.isFinite(width) && width > 0 ? width : 1080;
  const H = Number.isFinite(height) && height > 0 ? height : 1350;
  const PAD = Math.round(W * 0.0667);
  const contentW = W - PAD * 2;
  const footerY = H - 92;
  ctx.save();
  try {
    ctx.fillStyle = '#0b1016';
    ctx.fillRect(0, 0, W, H);

    // Мягкий акцентный свет в шапке (офлайн, без ассетов).
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = ACCENT;
    ctx.fillRect(0, 0, W, Math.round(H * 0.2));
    ctx.restore();

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    ctx.fillStyle = ACCENT;
    ctx.font = `800 28px ${CANVAS_FONT}`;
    ctx.fillText(fitCanvasText(ctx, slide.kicker || 'ИТОГИ', contentW), PAD, 72);

    let y = 132;
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 64px ${CANVAS_FONT}`;
    for (const line of wrapCanvasLines(ctx, slide.title || '—', contentW, 2)) {
      ctx.fillText(line, PAD, y);
      y += 76;
    }

    if (slide.value) {
      y += 28;
      ctx.fillStyle = slide.accent ? ACCENT : '#ffffff';
      ctx.font = `800 92px ${CANVAS_FONT}`;
      ctx.fillText(fitCanvasText(ctx, slide.value, contentW), PAD, y);
      y += 116;
    }

    if (slide.sub) {
      y += slide.value ? 6 : 22;
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = `500 32px ${CANVAS_FONT}`;
      for (const line of wrapCanvasLines(ctx, slide.sub, contentW, 2)) {
        ctx.fillText(line, PAD, y);
        y += 44;
      }
    }

    const rows = (Array.isArray(slide.rows) ? slide.rows : []).filter((r) => r && r.label);
    if (rows.length > 0) {
      y = Math.max(y + 52, Math.round(H * 0.44));
      const rowH = 66;
      const maxRows = Math.max(1, Math.floor((footerY - 40 - y) / rowH));
      const shown = rows.slice(0, maxRows);
      for (let i = 0; i < shown.length; i += 1) {
        const row = shown[i];
        const rowY = y + i * rowH;
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(PAD, rowY, contentW, 2);
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.font = `600 28px ${CANVAS_FONT}`;
        ctx.fillText(fitCanvasText(ctx, row.label, contentW * 0.48), PAD, rowY + 22);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 28px ${CANVAS_FONT}`;
        ctx.fillText(fitCanvasText(ctx, row.value || '—', contentW * 0.48), W - PAD, rowY + 22);
        ctx.textAlign = 'left';
      }
      if (rows.length > shown.length) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.font = `600 24px ${CANVAS_FONT}`;
        ctx.fillText(`и ещё ${rows.length - shown.length}`, PAD, footerY - 36);
      }
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = `600 26px ${CANVAS_FONT}`;
    ctx.fillText('BodyBuildHealth · итоги', PAD, H - 78);
  } catch {
    /* рисование карточки не должно ронять оверлей */
  } finally {
    try {
      ctx.restore();
    } catch {
      /* ignore */
    }
  }
}

/** Создать PNG-карточку слайда и отдать через apk-share; ошибки → 'failed'. */
export async function exportRecapSlidePng(slide: RecapSlide, filename = 'he-recap.png'): Promise<ApkShareOutcome> {
  try {
    if (typeof document === 'undefined') return 'failed';
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!ctx) return 'failed';
    drawRecapCard(ctx, slide, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => {
      try {
        if (typeof canvas.toBlob !== 'function') {
          resolve(null);
          return;
        }
        canvas.toBlob((b) => resolve(b || null), 'image/png');
      } catch {
        resolve(null);
      }
    });
    if (!blob) return 'failed';
    const name = /\.png$/i.test(filename) ? filename : `${filename}.png`;
    return await saveBlobApk(name, blob);
  } catch {
    return 'failed';
  }
}

/* ─── Стили (токены приложения, без сырых акцентных hex) ─── */

const FOCUS_BTN: React.CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  borderRadius: 12,
  cursor: 'pointer',
  font: 'inherit',
  boxSizing: 'border-box',
  WebkitTapHighlightColor: 'transparent',
  touchAction: 'manipulation',
};

const CARD: React.CSSProperties = {
  padding: 14,
  borderRadius: 'var(--ath-radius, 14px)',
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
  color: 'var(--text, #f8fafc)',
  boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0, 0, 0, 0.28))',
  boxSizing: 'border-box',
  maxWidth: '100%',
  minWidth: 0,
};

const MUTED: React.CSSProperties = {
  color: 'var(--text-dim, rgba(248, 250, 252, 0.68))',
};

const NAV_BTN: React.CSSProperties = {
  ...FOCUS_BTN,
  flex: '0 0 44px',
  width: 44,
  height: 44,
  padding: 0,
  border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
  fontSize: 20,
  lineHeight: 1,
};

const SHEET: React.CSSProperties = {
  width: '100%',
  maxWidth: 480,
  maxHeight: '92vh',
  overflowY: 'auto',
  overflowX: 'hidden',
  boxSizing: 'border-box',
  padding: '16px 16px calc(20px + env(safe-area-inset-bottom, 0px))',
  borderRadius: 'var(--ath-radius, 14px) var(--ath-radius, 14px) 0 0',
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
  borderBottom: 'none',
  color: 'var(--text, #f8fafc)',
  boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0, 0, 0, 0.28))',
};

const PRIMARY_BTN: React.CSSProperties = {
  ...FOCUS_BTN,
  width: '100%',
  padding: '10px 16px',
  border: 'none',
  background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
  color: 'var(--accent-contrast, #06281c)',
  fontSize: 13,
  fontWeight: 800,
};

const SECONDARY_BTN: React.CSSProperties = {
  ...FOCUS_BTN,
  width: '100%',
  padding: '10px 16px',
  border: '1px solid var(--border-strong, rgba(255, 255, 255, 0.16))',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
  fontSize: 13,
  fontWeight: 800,
};

const FACTS: React.CSSProperties = {
  margin: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 0,
  minWidth: 0,
};

function FactRow({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        gap: 12,
        padding: '7px 0',
        borderTop: '1px solid var(--border-subtle, rgba(255, 255, 255, 0.08))',
        minWidth: 0,
      }}
    >
      <dt style={{ margin: 0, fontSize: 12, lineHeight: 1.35, ...MUTED, minWidth: 0 }}>{label}</dt>
      <dd
        style={{
          margin: 0,
          fontSize: 12,
          fontWeight: 700,
          lineHeight: 1.35,
          fontVariantNumeric: 'tabular-nums',
          textAlign: 'right',
          minWidth: 0,
          overflowWrap: 'anywhere',
        }}
      >
        {value}
      </dd>
    </div>
  );
}

/* ─── Оверлей ─── */

export const TrainingRecapOverlay: React.FC<TrainingRecapOverlayProps> = ({
  mode,
  anchorIso,
  workouts,
  goalWeeks,
  archiveEntry,
  onClose,
}) => {
  const rawAnchor = String(anchorIso ?? '').slice(0, 10);
  const todayIso = localIsoDate();
  const baseIso = isIsoDate(rawAnchor) ? rawAnchor : todayIso;
  const titleId = React.useId();
  const archivedMonth = mode === 'month' && archiveEntry ? archiveEntry : null;

  const [slideIndex, setSlideIndex] = React.useState(0);
  const [shareBusy, setShareBusy] = React.useState(false);
  const [shareOutcome, setShareOutcome] = React.useState<ApkShareOutcome | null>(null);
  const [saveStatus, setSaveStatus] = React.useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const closeRef = React.useRef<HTMLButtonElement | null>(null);
  const autoSavedRef = React.useRef<string | null>(null);
  const units = React.useMemo<ProfileUnits>(() => getProfileUnits(), []);

  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  React.useEffect(() => {
    try {
      closeRef.current?.focus?.();
    } catch {
      /* focus опционален */
    }
  }, []);

  React.useEffect(() => {
    setSlideIndex(0);
    setShareOutcome(null);
    setSaveStatus(null);
  }, [mode, baseIso, archivedMonth]);

  const data = React.useMemo<MonthlyRecap | YearInReview>(() => {
    // Просмотр архива: берём канонический снимок (кг) и не пересчитываем по живой истории.
    if (archivedMonth && archivedMonth.data) {
      return archivedMonth.data;
    }
    const list = Array.isArray(workouts) ? workouts : [];
    // Период задаёт anchorIso, а «сегодня» (серия/среднее) — реальная локальная дата:
    // для прошедшего месяца движок сам ограничивает серию концом месяца.
    if (mode === 'year') {
      return buildYearInReview(list, Number(baseIso.slice(0, 4)), todayIso, goalWeeks ?? null);
    }
    return buildMonthlyRecap(list, baseIso.slice(0, 7), todayIso, goalWeeks ?? null);
  }, [mode, workouts, baseIso, todayIso, goalWeeks, archivedMonth]);

  const yearData = mode === 'year' ? (data as YearInReview) : null;
  const monthData = mode === 'month' ? (data as MonthlyRecap) : null;
  const ineligibleYear = !!yearData && !yearData.eligible;
  const hasData = !!data.hasData;

  // S3: прошедший месяц с данными один раз молча уходит в архив (без статуса).
  // Архивный просмотр не автосохраняется и не перезаписывает снимок.
  React.useEffect(() => {
    if (mode !== 'month' || archivedMonth) return;
    const month = data as MonthlyRecap;
    if (!month || !month.hasData) return;
    const ym = month.ym;
    if (!ym || ym >= localIsoDate().slice(0, 7)) return;
    if (autoSavedRef.current === ym) return;
    autoSavedRef.current = ym;
    try {
      if (loadRecapArchive().some((e) => e.ym === ym)) return;
      saveMonthlyRecapSnapshot(month);
    } catch {
      /* тихое автосохранение не должно ронять оверлей */
    }
  }, [mode, data, archivedMonth]);

  const slides = React.useMemo<RecapSlide[]>(() => {
    if (!hasData || ineligibleYear) return [];
    return buildRecapSlides(data, mode, units);
  }, [data, mode, units, hasData, ineligibleYear]);

  React.useEffect(() => {
    setSlideIndex((i) => {
      const max = Math.max(0, slides.length - 1);
      return i > max ? max : i;
    });
  }, [slides.length]);

  const clampedIndex = slides.length > 0 ? Math.min(Math.max(0, slideIndex), slides.length - 1) : 0;
  const currentSlide = slides.length > 0 ? slides[clampedIndex] : null;

  const headerTitle =
    mode === 'year'
      ? `Год в цифрах · ${(data as YearInReview).year}`
      : `Месяц в цифрах · ${(data as MonthlyRecap).label}`;

  const handleSaveSnapshot = () => {
    if (archivedMonth) return;
    if (!monthData || !monthData.hasData) return;
    try {
      const res = saveMonthlyRecapSnapshot(monthData);
      if (res.ok) {
        setSaveStatus({ tone: 'ok', text: res.updated ? 'Обновлено в архиве' : 'Сохранено в архив' });
      } else {
        setSaveStatus({ tone: 'err', text: res.error || 'Не удалось сохранить снимок' });
      }
    } catch {
      setSaveStatus({ tone: 'err', text: 'Не удалось сохранить снимок' });
    }
  };

  const handleShare = async () => {
    if (shareBusy || !currentSlide) return;
    setShareBusy(true);
    setShareOutcome(null);
    try {
      const key = mode === 'year' ? String((data as YearInReview).year) : (data as MonthlyRecap).ym;
      const filename = `he-recap-${mode}-${key}-${currentSlide.id}.png`;
      const outcome = await exportRecapSlidePng(currentSlide, filename);
      setShareOutcome(outcome);
    } catch {
      setShareOutcome('failed');
    } finally {
      setShareBusy(false);
    }
  };

  const shareStatusText =
    shareOutcome == null
      ? ''
      : shareOutcome === 'failed'
        ? `${shareOutcomeLabel('failed')}: не удалось создать PNG — попробуйте ещё раз`
        : shareOutcomeLabel(shareOutcome);

  const goPrev = () => setSlideIndex((i) => Math.max(0, Math.min(slides.length - 1, i) - 1));
  const goNext = () => setSlideIndex((i) => Math.min(Math.max(0, slides.length - 1), i + 1));

  return (
    <div
      data-recap-backdrop="1"
      className="ath-scope"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        background: 'rgba(6, 8, 12, 0.86)',
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-recap-overlay={mode}
        data-recap-archived={archivedMonth ? '1' : undefined}
        onClick={(e) => e.stopPropagation()}
        style={SHEET}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}>
          <div style={{ flex: '1 1 auto', minWidth: 0 }}>
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: 0.4,
                textTransform: 'uppercase',
                color: 'var(--accent, #00e68a)',
              }}
            >
              Итоги тренировок
            </div>
            <h2
              id={titleId}
              style={{
                margin: '2px 0 0',
                fontSize: 18,
                fontWeight: 800,
                lineHeight: 1.25,
                overflowWrap: 'anywhere',
              }}
            >
              {headerTitle}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            data-recap-close="1"
            aria-label="Закрыть"
            onClick={onClose}
            style={{
              ...NAV_BTN,
              fontSize: 18,
              flex: '0 0 44px',
            }}
          >
            ✕
          </button>
        </div>

        {!hasData ? (
          <div
            role="status"
            data-recap-empty="1"
            style={{ ...CARD, marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.3 }}>
              Пока нет тренировок за период — запишите первую
            </div>
            <p style={{ margin: 0, fontSize: 12, lineHeight: 1.45, ...MUTED }}>
              Итоги считаются только по записанным тренировкам — без выдуманных нулей и средних.
            </p>
            {mode === 'month' ? (
              <>
                <button
                  type="button"
                  data-recap-save="1"
                  disabled
                  aria-disabled="true"
                  style={{ ...SECONDARY_BTN, opacity: 0.5, cursor: 'default' }}
                >
                  📦 Сохранить снимок
                </button>
                <p data-recap-save-hint="1" style={{ margin: 0, fontSize: 11, lineHeight: 1.4, ...MUTED }}>
                  {archivedMonth
                    ? 'Открыт сохранённый снимок — архив не перезаписывается'
                    : 'Нет тренировок за месяц — сохранять в архив нечего'}
                </p>
              </>
            ) : null}
            <button type="button" data-recap-empty-ok="1" onClick={onClose} style={PRIMARY_BTN}>
              Понятно
            </button>
          </div>
        ) : ineligibleYear && yearData ? (
          <div
            role="status"
            data-recap-ineligible="1"
            style={{ ...CARD, marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.3 }}>Пока мало данных для года</div>
            <p
              data-recap-reason="1"
              style={{ margin: 0, fontSize: 12, lineHeight: 1.45, ...MUTED, overflowWrap: 'anywhere' }}
            >
              {yearData.reason || 'Пока мало данных для года — запишите больше тренировок'}
            </p>
            <dl style={FACTS}>
              <FactRow label="Тренировки" value={String(yearData.workouts)} />
              <FactRow label="Подходы" value={yearData.sets > 0 ? String(yearData.sets) : 'не записаны'} />
              <FactRow
                label="Тоннаж"
                value={yearData.tonnageKg > 0 ? formatTonnage(yearData.tonnageKg, units) : 'без внешнего веса'}
              />
              {yearData.durationMin != null ? (
                <FactRow label="Время" value={`${yearData.durationMin.toLocaleString('ru-RU')} мин`} />
              ) : null}
              {yearData.firstWorkoutDate ? (
                <FactRow
                  label="Первая тренировка года"
                  value={yearData.firstWorkoutDate.split('-').reverse().join('.')}
                />
              ) : null}
            </dl>
            <p style={{ margin: 0, fontSize: 11, lineHeight: 1.4, ...MUTED }}>
              Полные итоги года появятся, когда наберётся достаточно данных: ≥12 тренировок и первая запись до ноября.
            </p>
            <button type="button" data-recap-ineligible-ok="1" onClick={onClose} style={PRIMARY_BTN}>
              Понятно
            </button>
          </div>
        ) : currentSlide ? (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginTop: 12,
                minWidth: 0,
              }}
            >
              <button
                type="button"
                data-recap-prev="1"
                aria-label="Предыдущий слайд"
                disabled={clampedIndex <= 0}
                onClick={goPrev}
                style={{
                  ...NAV_BTN,
                  opacity: clampedIndex <= 0 ? 0.35 : 1,
                  cursor: clampedIndex <= 0 ? 'default' : 'pointer',
                }}
              >
                ‹
              </button>
              <span
                aria-live="polite"
                data-recap-counter="1"
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  lineHeight: 1.25,
                  opacity: 0.85,
                  textAlign: 'center',
                }}
              >
                {`${clampedIndex + 1} / ${slides.length}`}
              </span>
              <button
                type="button"
                data-recap-next="1"
                aria-label="Следующий слайд"
                disabled={clampedIndex >= slides.length - 1}
                onClick={goNext}
                style={{
                  ...NAV_BTN,
                  opacity: clampedIndex >= slides.length - 1 ? 0.35 : 1,
                  cursor: clampedIndex >= slides.length - 1 ? 'default' : 'pointer',
                }}
              >
                ›
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                flexWrap: 'wrap',
                gap: 0,
                marginTop: 2,
                minWidth: 0,
              }}
            >
              {slides.map((s, i) => {
                const active = i === clampedIndex;
                return (
                  <button
                    key={s.id}
                    type="button"
                    data-recap-dot={i}
                    aria-label={`Слайд ${i + 1}: ${s.title}`}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => setSlideIndex(i)}
                    style={{
                      ...FOCUS_BTN,
                      width: 44,
                      height: 44,
                      minWidth: 44,
                      minHeight: 44,
                      padding: 0,
                      border: 'none',
                      background: 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: active ? 18 : 8,
                        height: 8,
                        borderRadius: 999,
                        display: 'block',
                        background: active ? 'var(--accent, #00e68a)' : 'var(--border-strong, rgba(255, 255, 255, 0.16))',
                      }}
                    />
                  </button>
                );
              })}
            </div>

            <section
              data-recap-slide={currentSlide.id}
              aria-label={`Слайд ${clampedIndex + 1} из ${slides.length}: ${currentSlide.title}`}
              style={{
                ...CARD,
                marginTop: 6,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: 0.6,
                  lineHeight: 1.3,
                  color: 'var(--accent, #00e68a)',
                  overflowWrap: 'anywhere',
                }}
              >
                {currentSlide.kicker}
              </div>
              <h3
                style={{
                  margin: 0,
                  fontSize: 17,
                  fontWeight: 800,
                  lineHeight: 1.25,
                  overflowWrap: 'anywhere',
                }}
              >
                {currentSlide.title}
              </h3>
              {currentSlide.value ? (
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    lineHeight: 1.15,
                    fontVariantNumeric: 'tabular-nums',
                    color: currentSlide.accent ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {currentSlide.value}
                </div>
              ) : null}
              {currentSlide.sub ? (
                <div style={{ fontSize: 12, lineHeight: 1.4, ...MUTED, overflowWrap: 'anywhere' }}>
                  {currentSlide.sub}
                </div>
              ) : null}
              {currentSlide.rows && currentSlide.rows.length > 0 ? (
                <dl style={{ margin: '2px 0 0', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  {currentSlide.rows.map((row, i) => (
                    <FactRow key={`${row.label}-${i}`} label={row.label} value={row.value} />
                  ))}
                </dl>
              ) : null}
            </section>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
              {mode === 'month' ? (
                <>
                  <button
                    type="button"
                    data-recap-save="1"
                    disabled={!hasData || !!archivedMonth}
                    onClick={handleSaveSnapshot}
                    style={{
                      ...SECONDARY_BTN,
                      opacity: hasData && !archivedMonth ? 1 : 0.5,
                      cursor: hasData && !archivedMonth ? 'pointer' : 'default',
                    }}
                  >
                    📦 Сохранить снимок
                  </button>
                  {archivedMonth ? (
                    <p
                      data-recap-save-hint="1"
                      style={{ margin: 0, fontSize: 11, lineHeight: 1.4, textAlign: 'center', ...MUTED }}
                    >
                      Открыт сохранённый снимок — архив не перезаписывается
                    </p>
                  ) : null}
                </>
              ) : null}
              {mode === 'month' && saveStatus ? (
                <div
                  role="status"
                  aria-live="polite"
                  data-recap-save-status={saveStatus.tone}
                  style={{
                    fontSize: 11,
                    lineHeight: 1.35,
                    textAlign: 'center',
                    color: saveStatus.tone === 'err' ? 'var(--danger, #ff4757)' : 'var(--text-dim, rgba(248, 250, 252, 0.68))',
                    opacity: 0.9,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {saveStatus.text}
                </div>
              ) : null}
              <button
                type="button"
                data-recap-share="1"
                disabled={shareBusy}
                onClick={handleShare}
                style={{
                  ...PRIMARY_BTN,
                  opacity: shareBusy ? 0.6 : 1,
                  cursor: shareBusy ? 'default' : 'pointer',
                }}
              >
                {shareBusy ? 'Готовим PNG…' : 'Поделиться PNG'}
              </button>
              {shareOutcome ? (
                <div
                  role="status"
                  aria-live="polite"
                  data-recap-share-status={shareOutcome}
                  style={{
                    fontSize: 11,
                    lineHeight: 1.35,
                    textAlign: 'center',
                    color: shareOutcome === 'failed' ? 'var(--danger, #ff4757)' : 'var(--text-dim, rgba(248, 250, 252, 0.68))',
                    opacity: 0.9,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {shareStatusText}
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};

export default TrainingRecapOverlay;
