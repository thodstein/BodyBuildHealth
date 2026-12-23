/**
 * arm-video-tracker.tsx — ЖИВОЕ видео за столом (offline): файл → кадры → трек кисти.
 *
 * Контракт: никаких CDN/поз-моделей (прецедент 2026-09-27: MediaPipe-hands удалены
 * как нерабочие в офлайн-АПК). Кадры снимаются в canvas, движение считается
 * покадровой разностью (кисть — самый быстрый объект в статичном кадре), калибровка
 * drag'ом по известному размеру (как штативная шкала в Kinovea).
 *
 * Вся математика — в `arm-video-tracking.engine` (чистая, покрыта юнитами).
 */
import React, { useEffect, useRef, useState } from 'react';
import { AdBtn, AdField, AdSec, AdGrid } from './arm-design-system';
import {
  buildTrackFromFrames,
  calibratePixelsPerCm,
  videoTrackLine,
  type FrameObservation,
  type VideoTrackCycle,
} from '../../../engines/arm/arm-video-tracking.engine';
import {
  classifyArmTrajectory,
  suggestWeakPointsForTrack,
  type ArmTrajectoryType,
} from '../../../engines/arm/arm-video-analysis.engine';

const SAMPLE_W = 160;
const SAMPLE_H = 90;
const MAX_FRAMES = 150;
const DIFF_THRESHOLD = 25;
const MIN_AREA = 6;

/** Освободить blob-URL видео, не роняя трекер при отсутствии API. */
function revokeBlobUrl(url: string | null): void {
  if (!url) return;
  try {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
  } catch {
    /* noop */
  }
}

/** Покадровая разность → centroid движения (px) + площадь. */
function frameMotion(
  prev: Uint8ClampedArray | null,
  cur: Uint8ClampedArray,
): { cx: number; cy: number; area: number } | null {
  if (!prev) return null;
  let sx = 0,
    sy = 0,
    area = 0;
  for (let i = 0; i < cur.length; i += 4) {
    const d = Math.abs(cur[i] - prev[i]) + Math.abs(cur[i + 1] - prev[i + 1]) + Math.abs(cur[i + 2] - prev[i + 2]);
    if (d > DIFF_THRESHOLD) {
      const px = (i / 4) % SAMPLE_W;
      const py = Math.floor(i / 4 / SAMPLE_W);
      sx += px;
      sy += py;
      area++;
    }
  }
  if (area < MIN_AREA) return null;
  return { cx: Math.round((sx / area) * 10) / 10, cy: Math.round((sy / area) * 10) / 10, area };
}

/**
 * Аудит 2026-10 раунд-3: трекер отдаёт per-cycle `vMax`, но его никто не потреблял —
 * VBT-потеря в хабе бралась ТОЛЬКО из ручного ввода скоростей. Необязательный
 * `onCycles` позволяет хабу использовать лучший/последний цикл как замер скорости.
 * Без пропа поведение прежнее (другие вызовы не затронуты).
 */
export function ArmVideoTracker({ onCycles }: { onCycles?: (cycles: VideoTrackCycle[]) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [knownCm, setKnownCm] = useState('10');
  const [dragSpanPx, setDragSpanPx] = useState<number | null>(null);
  const dragRef = useRef<{ x0: number; x1: number } | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  // Поколение загрузки: второй выбор файла отменяет продолжение первого (review wave 6).
  const loadSeqRef = useRef(0);
  const unmountedRef = useRef(false);
  const loadedCancelRef = useRef<(() => void) | null>(null);
  const seekCancelRef = useRef<(() => void) | null>(null);
  const [hasVideo, setHasVideo] = useState(false);
  const [summary, setSummary] = useState<string>('');
  const [trackType, setTrackType] = useState<ArmTrajectoryType | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [reason, setReason] = useState<string>('');

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      // Отменяем незавершённый onPick: после размонтирования продолжение не должно
      // трогать состояние/превью (review wave 6).
      unmountedRef.current = true;
      loadSeqRef.current++;
      loadedCancelRef.current?.();
      loadedCancelRef.current = null;
      seekCancelRef.current?.();
      seekCancelRef.current = null;
      const u = objectUrlRef.current;
      objectUrlRef.current = null;
      revokeBlobUrl(u);
    };
  }, []);

  /** Ждёт `loadeddata` с отменой (новый файл/размонтирование) и очисткой таймера. */
  const waitLoadedData = (v: HTMLVideoElement): Promise<boolean> =>
    new Promise((resolve) => {
      let done = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        v.removeEventListener('loadeddata', onLoaded);
        if (timer !== undefined) clearTimeout(timer);
        if (loadedCancelRef.current === cancel) loadedCancelRef.current = null;
        resolve(ok);
      };
      const onLoaded = () => finish(true);
      const cancel = () => finish(false);
      loadedCancelRef.current = cancel;
      v.addEventListener('loadeddata', onLoaded);
      // Таймаут — прежний fallback: пробуем читать кадр, даже если событие не пришло.
      timer = setTimeout(() => finish(true), 2500);
    });

  /** Ждёт `seeked` с отменой (новый файл/размонтирование) и очисткой таймера. */
  const waitSeeked = (v: HTMLVideoElement): Promise<boolean> =>
    new Promise((resolve) => {
      let done = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        v.removeEventListener('seeked', onSeeked);
        if (timer !== undefined) clearTimeout(timer);
        if (seekCancelRef.current === cancel) seekCancelRef.current = null;
        resolve(ok);
      };
      const onSeeked = () => finish(true);
      const cancel = () => finish(false);
      seekCancelRef.current?.();
      seekCancelRef.current = cancel;
      v.addEventListener('seeked', onSeeked);
      timer = setTimeout(() => finish(false), 1200);
    });

  const onPick = async (f: File | null | undefined) => {
    if (!f) return;
    const v = videoRef.current;
    if (!v) return;
    const seq = ++loadSeqRef.current;
    loadedCancelRef.current?.();
    seekCancelRef.current?.();
    try {
      setBusy(true);
      setStatus('Готовим кадры…');
      setSummary('');
      setReason('');
      setSuggestions([]);
      setNotes([]);
      setTrackType(null);
      setDragSpanPx(null);
      // Предыдущий blob-URL освобождаем при смене файла (иначе утечка памяти).
      const prevUrl = objectUrlRef.current;
      objectUrlRef.current = null;
      revokeBlobUrl(prevUrl);
      const url = URL.createObjectURL(f);
      objectUrlRef.current = url;
      v.src = url;
      v.muted = true;
      const loaded = await waitLoadedData(v);
      if (seq !== loadSeqRef.current || !loaded) return;
      const dur = Number.isFinite(v.duration) && v.duration > 0.3 ? v.duration : 1;
      setHasVideo(true);
      setStatus(`Видео ${dur.toFixed(1)}с · отметьте известный размер на кадре (drag), затем «Разобрать»`);
      // кадр-превью на canvas
      const cv = canvasRef.current;
      if (cv) {
        const previewT = Math.min(0.1, dur / 2);
        v.currentTime = previewT;
        const seeked = await waitSeeked(v);
        if (seq !== loadSeqRef.current) return;
        if (!seeked || Math.abs(v.currentTime - previewT) > 0.05) return;
        const ctx = cv.getContext('2d');
        if (ctx) {
          // canvas fillStyle не принимает CSS var(); #000 — в allowlist guard'а arm-apk-controls.
          ctx.fillStyle = '#000';
          ctx.fillRect(0, 0, cv.width, cv.height);
          const scale = Math.min(cv.width / (v.videoWidth || cv.width), cv.height / (v.videoHeight || cv.height));
          const w = (v.videoWidth || cv.width) * scale,
            h = (v.videoHeight || cv.height) * scale;
          ctx.drawImage(v, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
          if (!previewImgRef.current) previewImgRef.current = document.createElement('canvas');
          previewImgRef.current.width = cv.width;
          previewImgRef.current.height = cv.height;
          const pctx = previewImgRef.current.getContext('2d');
          if (pctx) pctx.drawImage(cv, 0, 0);
        }
      }
    } catch (e: any) {
      if (seq === loadSeqRef.current) setStatus(`Не удалось открыть видео: ${e?.message || e}`);
    } finally {
      if (seq === loadSeqRef.current && !unmountedRef.current) setBusy(false);
    }
  };

  const previewImgRef = React.useRef<HTMLCanvasElement | null>(null);
  const redrawPreviewWithRuler = (x0Css?: number, x1Css?: number) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    if (previewImgRef.current) {
      ctx.drawImage(previewImgRef.current, 0, 0, cv.width, cv.height);
    }
    if (x0Css != null && x1Css != null) {
      const rect = cv.getBoundingClientRect();
      const scale = cv.width / Math.max(1, rect.width);
      const ax = x0Css * scale;
      const bx = x1Css * scale;
      const midY = cv.height / 2;
      ctx.save();
      ctx.strokeStyle = getComputedStyle(cv).getPropertyValue('--ad-amber').trim() || 'rgb(245, 158, 11)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ax, midY);
      ctx.lineTo(bx, midY);
      ctx.moveTo(ax, midY - 8);
      ctx.lineTo(ax, midY + 8);
      ctx.moveTo(bx, midY - 8);
      ctx.lineTo(bx, midY + 8);
      ctx.stroke();
      ctx.restore();
    }
  };

  const onDragStart = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    dragRef.current = { x0: x, x1: x };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    redrawPreviewWithRuler(x, x);
  };
  const onDragMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const r = e.currentTarget.getBoundingClientRect();
    d.x1 = e.clientX - r.left;
    redrawPreviewWithRuler(d.x0, d.x1);
  };
  const onDragEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = e.currentTarget.width / Math.max(1, rect.width);
    const span = Math.round(Math.abs(d.x1 - d.x0) * scale * 10) / 10;
    redrawPreviewWithRuler(d.x0, d.x1);
    setDragSpanPx(span > 2 ? span : null);
    if (span <= 2) setStatus('Отрезок слишком короткий — проведите drag по известному размеру');
  };

  const onAnalyze = async () => {
    const v = videoRef.current;
    if (!v || !hasVideo) {
      setStatus('Сначала выберите видеофайл');
      return;
    }
    const pxPerCm = calibratePixelsPerCm(parseFloat(knownCm), dragSpanPx || 0);
    if (!(pxPerCm > 0)) {
      setReason('нет калибровки — отметьте известный размер на кадре (drag) и укажите, сколько это см');
      setSummary('');
      return;
    }
    setBusy(true);
    setStatus('Считаем движение по кадрам…');
    const seq = loadSeqRef.current;
    try {
      const dur = Number.isFinite(v.duration) && v.duration > 0.3 ? v.duration : 1;
      const n = Math.min(MAX_FRAMES, Math.max(12, Math.floor(dur * 15)));
      const cv = document.createElement('canvas');
      cv.width = SAMPLE_W;
      cv.height = SAMPLE_H;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('canvas недоступен');
      const scaleFit = Math.min(cv.width / (v.videoWidth || cv.width), cv.height / (v.videoHeight || cv.height));
      const dw = (v.videoWidth || cv.width) * scaleFit,
        dh = (v.videoHeight || cv.height) * scaleFit;
      const dx = (cv.width - dw) / 2,
        dy = (cv.height - dh) / 2;
      const frames: FrameObservation[] = [];
      let prev: Uint8ClampedArray | null = null;
      for (let i = 0; i < n; i++) {
        if (seq !== loadSeqRef.current || unmountedRef.current) return;
        const t = Math.min((dur * (i + 0.5)) / n, Math.max(0, dur - 0.05));
        v.currentTime = t;
        const seeked = await waitSeeked(v);
        if (seq !== loadSeqRef.current || unmountedRef.current) return;
        // P2-6: seeked потерян/таймаут или видео не доехало до t — кадр устарел,
        // не рисуем его и не пишем bogus-наблюдение с новым tMs. Prev сбрасываем,
        // чтобы следующий принятый кадр считал движение от свежей базы, а не через
        // удвоенный интервал времени.
        if (!seeked || Math.abs(v.currentTime - t) > 0.05) {
          prev = null;
          continue;
        }
        // canvas fillStyle не принимает CSS var(); #000 — в allowlist guard'а arm-apk-controls.
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(v, dx, dy, dw, dh);
        const img = ctx.getImageData(0, 0, cv.width, cv.height);
        const m = frameMotion(prev, img.data);
        prev = img.data;
        if (m) frames.push({ tMs: Math.round(t * 1000), cx: m.cx, cy: m.cy, area: m.area });
        if (i % 10 === 0) setStatus(`Кадр ${i + 1}/${n}…`);
      }
      if (seq !== loadSeqRef.current || unmountedRef.current) return;
      const res = buildTrackFromFrames(frames, { pixelsPerCm: pxPerCm });
      setSummary(videoTrackLine(res));
      setNotes(res.notes);
      if (!res.quality.ok) {
        setReason(res.quality.reason || 'трек не построен');
        return;
      }
      setReason('');
      // Аудит 2026-10 раунд-3: циклы трека уезжают в хаб (vMax → VBT-потеря)
      try {
        onCycles?.(res.cycles);
      } catch {
        /* noop — трекер самодостаточен */
      }
      const type = classifyArmTrajectory(res.points);
      setTrackType(type);
      setSuggestions((suggestWeakPointsForTrack(type) || []).map((s) => s.point));
      setStatus('Готово — метрики ниже (единицы см по калибровке)');
    } catch (e: any) {
      if (seq === loadSeqRef.current && !unmountedRef.current) setStatus(`Ошибка разбора: ${e?.message || e}`);
    } finally {
      if (seq === loadSeqRef.current && !unmountedRef.current) setBusy(false);
    }
  };

  return (
    <AdSec
      title="📹 Разбор видео (трек кисти)"
      hint="оффлайн: файл → кадры → траектория. Без CDN/поз-моделей"
      hook="video-track"
    >
      <div className="ad-row" style={{ flexWrap: 'wrap', gap: 6 }}>
        <label style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '8px 12px', borderRadius: 10, border: '1px solid var(--accent-line)', background: 'var(--accent-soft)', color: 'var(--accent)', fontSize: 13, fontWeight: 700, cursor: busy ? 'not-allowed' : 'pointer' }}>
          📷 Снять видео
          <input
            type="file"
            accept="video/*"
            capture="environment"
            aria-label="Снять видео схватки"
            disabled={busy}
            onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ''; }}
            style={{ display: 'none' }}
          />
        </label>
        <input
          type="file"
          accept="video/*"
          aria-label="Видео файл схватки"
          disabled={busy}
          onChange={(e) => onPick(e.target.files?.[0])}
          style={{ minHeight: 44, fontSize: 13 }}
        />
        <span className="ad-muted">Статичная камера, рука в кадре — 1–2 подхода</span>
      </div>
      <AdGrid cols="2">
        <AdField label="Известный размер в кадре, см">
          <input
            value={knownCm}
            onChange={(e) => setKnownCm(e.target.value)}
            inputMode="decimal"
            aria-label="Известный размер в кадре см"
            placeholder="10"
            style={{ minHeight: 44 }}
          />
        </AdField>
        <div>
          <div className="ad-fl">Отметка размера (drag по кадру)</div>
          <canvas
            ref={canvasRef}
            width={SAMPLE_W}
            height={SAMPLE_H}
            aria-label="Кадр для калибровки"
            onPointerDown={onDragStart}
            onPointerMove={onDragMove}
            onPointerUp={onDragEnd}
            style={{
              width: '100%',
              maxWidth: 260,
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: 10,
              touchAction: 'none',
              background: 'var(--ad-video-bg)',
            }}
          />
          <div className="ad-muted" data-arm="video-cal">
            {dragSpanPx ? `Отрезок ${dragSpanPx}px` : 'Проведите drag по известному объекту'}
          </div>
        </div>
      </AdGrid>
      <div className="ad-row">
        <AdBtn variant="primary" disabled={busy || !hasVideo} onClick={onAnalyze} aria-label="Разобрать видео">
          {busy ? '⏳ …' : '▶ Разобрать'}
        </AdBtn>
        <span className="ad-muted" data-arm="video-status">
          {status}
        </span>
      </div>
      {summary && (
        <div className="ad-muted" data-arm="video-summary">
          {summary}
        </div>
      )}
      {reason && (
        <div className="ad-finding" data-level="warn" data-arm="video-reason">
          ⚠ {reason}
        </div>
      )}
      {trackType && (
        <div className="ad-muted" data-arm="video-type">
          Тип траектории:{' '}
          {trackType === 'inside_hook'
            ? 'hook (внутрь)'
            : trackType === 'outside_toproll'
              ? 'toproll (наружу)'
              : 'press (прямо)'}
          {suggestions.length > 0 && <> · кандидаты в мёртвые точки: {suggestions.join(', ')} (подтвердите вручную)</>}
        </div>
      )}
      {notes.length > 0 && (
        <div className="ad-muted" data-arm="video-notes">
          {notes.join(' · ')}
        </div>
      )}
      <video ref={videoRef} playsInline style={{ display: 'none' }} />
    </AdSec>
  );
}
