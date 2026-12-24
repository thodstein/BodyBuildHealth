import React from 'react';
import { estimateAnglesFromLandmarks, type Landmark } from '../../../engines/strength-sport/strength-sport-pose.engine';
import { getPoseLandmarker, nextPoseTimestampMs } from '../../../engines/cv/pose-engine';
import { releaseVideoElement, sampleVideoFrames } from '../../../engines/cv/video-frame-sampler';

const SF = '-apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';

/** Порядок тапов: покрывает и йок (таз/колено/голеностоп), и лог (плечо). */
const TAP_ORDER = [
  { id: 'hip', label: 'Таз' },
  { id: 'knee', label: 'Колено' },
  { id: 'ankle', label: 'Голеностоп' },
  { id: 'foot', label: 'Стопа (носок)' },
  { id: 'shoulder', label: 'Плечо' },
  { id: 'elbow', label: 'Локоть' },
] as const;

type TapId = (typeof TAP_ORDER)[number]['id'];

/** Анатомические сегменты (без бессмысленной линии foot→shoulder!). */
const LIMB_SEGMENTS: ReadonlyArray<[TapId, TapId]> = [
  ['elbow', 'shoulder'],
  ['shoulder', 'hip'],
  ['hip', 'knee'],
  ['knee', 'ankle'],
  ['ankle', 'foot'],
];

function drawAngleArc(
  ctx: CanvasRenderingContext2D,
  a: Landmark | undefined,
  b: Landmark | undefined,
  c: Landmark | undefined,
  label: string,
  color: string,
): void {
  if (!a || !b || !c) return;
  const ang1 = Math.atan2(a.y - b.y, a.x - b.x);
  const ang2 = Math.atan2(c.y - b.y, c.x - b.x);
  let delta = ang2 - ang1;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const r = 20;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(b.x, b.y, r, ang1, ang1 + delta, delta < 0);
  ctx.stroke();
  const mid = ang1 + delta / 2;
  const lx = b.x + Math.cos(mid) * (r + 16);
  const ly = b.y + Math.sin(mid) * (r + 16);
  ctx.fillStyle = 'rgba(10,14,20,0.85)';
  ctx.fillRect(lx - 18, ly - 9, 36, 18);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx, ly);
  ctx.restore();
}

function drawMarkers(
  canvas: HTMLCanvasElement | null,
  taps: Partial<Record<TapId, Landmark>>,
  next: TapId | null,
  bgImage?: HTMLImageElement | HTMLCanvasElement | null,
  angles?: { hip: number; knee: number; ankle: number; shoulder: number } | null,
): void {
  try {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width || 300;
    const h = canvas.height || 200;
    ctx.clearRect(0, 0, w, h);
    if (bgImage) {
      ctx.drawImage(bgImage, 0, 0, w, h);
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.strokeStyle = 'rgba(140,190,255,0.22)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo((w / 4) * i, 0);
      ctx.lineTo((w / 4) * i, h);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Анатомические линии
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (const [idA, idB] of LIMB_SEGMENTS) {
      const a = taps[idA];
      const b = taps[idB];
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Дуги и подписи углов
    if (angles) {
      drawAngleArc(ctx, taps.shoulder, taps.hip, taps.knee, `${angles.hip}°`, '#f59e0b');
      drawAngleArc(ctx, taps.hip, taps.knee, taps.ankle, `${angles.knee}°`, '#22c55e');
      drawAngleArc(ctx, taps.knee, taps.ankle, taps.foot, `${angles.ankle}°`, '#38bdf8');
      drawAngleArc(ctx, taps.elbow, taps.shoulder, taps.hip, `${angles.shoulder}°`, '#a855f7');
    }

    TAP_ORDER.forEach((t, i) => {
      const p = taps[t.id];
      if (!p) return;
      ctx.fillStyle = t.id === next ? '#22c55e' : '#f59e0b';
      ctx.strokeStyle = '#0a0f1e';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0a0f1e';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), p.x, p.y);
    });
  } catch { /* jsdom/без canvas — тапы всё равно считаются */ }
}

export const StrongmanVideoGoniometer: React.FC<{
  lift: string;
  onAppend: (row: string) => void;
}> = ({ lift, onAppend }) => {
  const [videoUrl, setVideoUrl] = React.useState('');
  const [videoName, setVideoName] = React.useState('');
  const [duration, setDuration] = React.useState(0);
  const [curTime, setCurTime] = React.useState(0);
  const [taps, setTaps] = React.useState<Partial<Record<TapId, Landmark>>>({});
  const [frameKey, setFrameKey] = React.useState(0);
  const [autoBusy, setAutoBusy] = React.useState(false);
  const [note, setNote] = React.useState('');
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const bgCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const urlRef = React.useRef<string>('');
  const camRef = React.useRef<HTMLInputElement | null>(null);
  const galRef = React.useRef<HTMLInputElement | null>(null);

  const nextId: TapId | null = TAP_ORDER.map(t => t.id).find(id => !taps[id]) ?? null;
  const nextLabel = TAP_ORDER.find(t => t.id === nextId)?.label ?? '';

  const angles = React.useMemo(() => {
    const ids: TapId[] = ['hip', 'knee', 'ankle', 'shoulder', 'elbow', 'foot'];
    if (!ids.every(id => taps[id])) return null;
    try {
      return estimateAnglesFromLandmarks({ landmarks: taps as Record<string, Landmark>, t: curTime });
    } catch { return null; }
  }, [taps, curTime]);

  React.useEffect(() => {
    drawMarkers(canvasRef.current, taps, nextId, bgCanvasRef.current, angles);
  }, [taps, nextId, frameKey, angles]);

  // Освобождаем objectURL и видео-декодер при размонтировании (фикс утечки памяти).
  React.useEffect(() => {
    return () => {
      releaseVideoElement(videoRef.current);
      if (urlRef.current) {
        try { URL.revokeObjectURL(urlRef.current); } catch {}
        urlRef.current = '';
      }
    };
  }, []);

  const pickFile = (f: File | undefined | null) => {
    if (!f) return;
    try {
      if (urlRef.current) {
        try { URL.revokeObjectURL(urlRef.current); } catch {}
      }
      const url = URL.createObjectURL(f);
      urlRef.current = url;
      setVideoUrl(url);
      setVideoName(f.name || 'видео');
      setTaps({});
      setCurTime(0);
      setNote('');
    } catch {
      setNote('Не удалось открыть файл — выбери видео из галереи');
    }
  };

  const seekBy = (d: number) => {
    try {
      const v = videoRef.current;
      if (!v || !Number.isFinite(v.duration)) return;
      v.currentTime = Math.max(0, Math.min(v.duration, (v.currentTime || 0) + d));
    } catch { /* noop */ }
  };

  const grabFrame = () => {
    try {
      const v = videoRef.current;
      const c = canvasRef.current;
      if (!v || !c) return;
      const vw = v.videoWidth || 0;
      const vh = v.videoHeight || 0;
      if (vw > 0 && vh > 0) {
        // Ограничиваем и ширину, и высоту (9:16 больше не раздувается на весь экран).
        const maxSide = 480;
        const scale = Math.min(1, maxSide / Math.max(vw, vh));
        const nw = Math.max(2, Math.round(vw * scale));
        const nh = Math.max(2, Math.round(vh * scale));
        if (c.width !== nw || c.height !== nh) {
          c.width = nw;
          c.height = nh;
          setTaps({});
        }
        if (!bgCanvasRef.current) bgCanvasRef.current = document.createElement('canvas');
        bgCanvasRef.current.width = nw;
        bgCanvasRef.current.height = nh;
        const bctx = bgCanvasRef.current.getContext('2d');
        if (bctx) bctx.drawImage(v, 0, 0, nw, nh);
      }
      setFrameKey(k => k + 1);
      try { setCurTime(v.currentTime || 0); } catch {}
    } catch { /* noop */ }
  };

  const autoDetectFrame = async () => {
    if (!bgCanvasRef.current && videoRef.current) grabFrame();
    const bg = bgCanvasRef.current;
    const c = canvasRef.current;
    if (!bg || !c) {
      setNote('Сначала загрузите видео и выберите кадр.');
      return;
    }
    setAutoBusy(true);
    setNote('Определяю ключевые точки BlazePose…');
    try {
      const lm = await getPoseLandmarker();
      if (!lm) {
        setNote('Модель позы недоступна (офлайн) — отметьте 6 точек вручную.');
        return;
      }
      const res = lm.detectForVideo(bg, nextPoseTimestampMs());
      const pts = res?.landmarks?.[0];
      if (!pts || pts.length < 33) {
        setNote('Поза на этом кадре не найдена — пролистайте кадр или отметьте вручную.');
        return;
      }
      // Выбираем более видимую сторону тела.
      const leftVis = (pts[11]?.visibility ?? 0) + (pts[23]?.visibility ?? 0) + (pts[25]?.visibility ?? 0) + (pts[27]?.visibility ?? 0);
      const rightVis = (pts[12]?.visibility ?? 0) + (pts[24]?.visibility ?? 0) + (pts[26]?.visibility ?? 0) + (pts[28]?.visibility ?? 0);
      const R = rightVis > leftVis;
      const map = (idx: number): Landmark => ({
        x: Math.round(pts[idx].x * c.width * 10) / 10,
        y: Math.round(pts[idx].y * c.height * 10) / 10,
      });
      setTaps({
        shoulder: map(R ? 12 : 11),
        elbow: map(R ? 14 : 13),
        hip: map(R ? 24 : 23),
        knee: map(R ? 26 : 25),
        ankle: map(R ? 28 : 27),
        foot: map(R ? 32 : 31),
      });
      setNote('✓ 6 точек поставлены автоматически — при желании сбросьте и поправьте.');
    } catch {
      setNote('Не удалось автоопределить точки — отметьте вручную.');
    } finally {
      setAutoBusy(false);
    }
  };

  const autoTrackSeries = async () => {
    const v = videoRef.current;
    if (!v) {
      setNote('Сначала загрузите видео.');
      return;
    }
    setAutoBusy(true);
    setNote('Авто-разбор серии кадров BlazePose…');
    try {
      const lm = await getPoseLandmarker();
      if (!lm) {
        setNote('Модель позы недоступна (офлайн) — отметьте 6 точек вручную.');
        return;
      }
      let added = 0;
      await sampleVideoFrames(
        v,
        ({ t, width, height, canvas }) => {
          const res = lm.detectForVideo(canvas, nextPoseTimestampMs());
          const pts = res?.landmarks?.[0];
          if (!pts || pts.length < 33) return;
          const leftVis = (pts[11]?.visibility ?? 0) + (pts[23]?.visibility ?? 0) + (pts[25]?.visibility ?? 0) + (pts[27]?.visibility ?? 0);
          const rightVis = (pts[12]?.visibility ?? 0) + (pts[24]?.visibility ?? 0) + (pts[26]?.visibility ?? 0) + (pts[28]?.visibility ?? 0);
          const R = rightVis > leftVis;
          const map = (idx: number): Landmark => ({
            x: Math.round(pts[idx].x * width * 10) / 10,
            y: Math.round(pts[idx].y * height * 10) / 10,
          });
          const a = estimateAnglesFromLandmarks({
            landmarks: {
              shoulder: map(R ? 12 : 11),
              elbow: map(R ? 14 : 13),
              hip: map(R ? 24 : 23),
              knee: map(R ? 26 : 25),
              ankle: map(R ? 28 : 27),
              foot: map(R ? 32 : 31),
            },
            t,
          });
          const ts = Math.round(t * 100) / 100;
          onAppend(`${ts},${a.hip},${a.knee},${a.ankle},${a.shoulder}`);
          added++;
        },
        { maxDim: 480, targetFps: 2, maxFrames: 8 },
      );
      setNote(added > 0 ? `✓ Авто-серия: добавлено ${added} кадров в таблицу углов.` : 'Поза не найдена в кадрах видео — попробуйте ручные точки.');
    } catch {
      setNote('Ошибка авто-серии — отметьте точки вручную.');
    } finally {
      setAutoBusy(false);
    }
  };

  const onCanvasTap = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!nextId) return;
    try {
      const c = canvasRef.current;
      if (!c) return;
      const rect = c.getBoundingClientRect();
      const sx = (c.width || 300) / Math.max(1, rect.width || 1);
      const sy = (c.height || 200) / Math.max(1, rect.height || 1);
      const x = Math.round(((e.clientX - rect.left) * sx + Number.EPSILON) * 10) / 10;
      const y = Math.round(((e.clientY - rect.top) * sy + Number.EPSILON) * 10) / 10;
      setTaps(s => ({ ...s, [nextId]: { x, y } }));
    } catch { /* noop */ }
  };

  const appendRow = () => {
    if (!angles) return;
    const t = Math.round(curTime * 100) / 100;
    onAppend(`${t},${angles.hip},${angles.knee},${angles.ankle},${angles.shoulder}`);
    setTaps({});
    setNote(`✓ Замер t=${t}с добавлен в таблицу (${lift === 'log_press' ? 'смотри плечо' : 'смотри таз/колено'})`);
  };

  const btn: React.CSSProperties = {
    padding: '13px 16px', minHeight: 48, borderRadius: 14, cursor: 'pointer',
    background: 'rgba(255,255,255,0.045)', border: '1px solid rgba(255,255,255,0.09)',
    color: '#fff', fontSize: 13.5, fontWeight: 800, fontFamily: SF,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontFamily: SF }}>
      <div style={{ fontSize: 12, color: '#fff', lineHeight: 1.45 }}>
        Сними подход сбоку (телефон на штативе, весь рост в кадре) → нажми «Авто-скелет» или отметь 6 точек вручную → углы сразу попадут в таблицу.
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => camRef.current?.click()} style={{ ...btn, flex: '1 1 150px', background: 'linear-gradient(135deg,#a855f7,#6366f1)', border: 'none' }}>📷 Снять камерой</button>
        <button type="button" onClick={() => galRef.current?.click()} style={{ ...btn, flex: '1 1 150px' }}>📁 Видео из галереи</button>
      </div>
      <input ref={camRef} type="file" accept="video/*" capture="environment" aria-label="Снять видео камерой" style={{ display: 'none' }} onChange={e => pickFile(e.target.files?.[0])} />
      <input ref={galRef} type="file" accept="video/*" aria-label="Выбрать видео из галереи" style={{ display: 'none' }} onChange={e => pickFile(e.target.files?.[0])} />
      {videoUrl ? (
        <>
          <video
            ref={videoRef} src={videoUrl} playsInline preload="metadata" muted
            aria-label={videoName || 'Видео подхода'}
            style={{ width: '100%', borderRadius: 14, background: '#000', maxHeight: 240, objectFit: 'contain' }}
            onLoadedMetadata={e => { try { setDuration(e.currentTarget.duration || 0); grabFrame(); } catch {} }}
            onSeeked={() => { try { setCurTime(videoRef.current?.currentTime || 0); grabFrame(); } catch {} }}
          />
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button type="button" onClick={() => seekBy(-1 / 30)} aria-label="Кадр назад" style={{ ...btn, flexShrink: 0, padding: '10px 14px' }}>‹</button>
            <input
              type="range" min={0} max={Number.isFinite(duration) && duration > 0 ? duration : 0} step={0.033} value={Math.min(curTime, duration || 0)}
              aria-label="Позиция видео"
              style={{ flex: 1, minWidth: 0, height: 26 }}
              onChange={e => { const t = parseFloat(e.target.value); try { if (videoRef.current) videoRef.current.currentTime = t; } catch {} setCurTime(t); }}
            />
            <button type="button" onClick={() => seekBy(1 / 30)} aria-label="Кадр вперёд" style={{ ...btn, flexShrink: 0, padding: '10px 14px' }}>›</button>
            <span style={{ fontSize: 12, color: '#fff', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{curTime.toFixed(2)}с</span>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" onClick={grabFrame} style={{ ...btn, flex: '1 1 130px' }}>🖼 Кадр ({curTime.toFixed(2)}с)</button>
            <button type="button" onClick={() => void autoDetectFrame()} disabled={autoBusy} style={{ ...btn, flex: '1 1 150px', background: 'rgba(56,189,248,0.16)', borderColor: 'rgba(56,189,248,0.45)', color: '#38bdf8' }}>
              {autoBusy ? '⏳ Ищу позу…' : '✨ Авто-скелет'}
            </button>
            <button type="button" onClick={() => void autoTrackSeries()} disabled={autoBusy} style={{ ...btn, flex: '1 1 150px', background: 'rgba(168,85,247,0.16)', borderColor: 'rgba(168,85,247,0.45)', color: '#e9d5ff' }}>
              {autoBusy ? '⏳ Считаю…' : '🎬 Авто-серия'}
            </button>
          </div>
        </>
      ) : (
        <div style={{ padding: '12px', borderRadius: 14, background: 'rgba(255,255,255,0.03)', border: '1px dashed rgba(140,190,255,0.25)', fontSize: 12, color: '#fff', textAlign: 'center' }}>
          Видео нет — можно тапать точки прямо на сетке ниже (углы считаются так же)
        </div>
      )}
      <canvas
        ref={canvasRef} width={300} height={200} onClick={onCanvasTap}
        role="button" aria-label={nextId ? `Отметить точку: ${nextLabel}` : 'Все точки отмечены'}
        style={{ width: '100%', maxHeight: '55vh', objectFit: 'contain', borderRadius: 14, border: '1px solid rgba(168,85,247,0.35)', touchAction: 'manipulation', cursor: 'crosshair', background: '#070b12' }}
      />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 13, color: '#fff', flex: '1 1 140px' }}>
          {nextId ? <>Тапни: <b>{nextLabel}</b> ({Object.keys(taps).length + 1}/6)</> : 'Все 6 точек отмечены ✓'}
        </span>
        <button type="button" onClick={() => setTaps(s => { const ids = TAP_ORDER.map(t => t.id); const last = ids.filter(id => s[id] != null).pop(); if (!last) return s; const n = { ...s }; delete n[last]; return n; })} aria-label="Убрать последнюю точку" style={{ ...btn, padding: '10px 14px', minHeight: 44 }}>↩</button>
        <button type="button" onClick={() => setTaps({})} aria-label="Сбросить точки" style={{ ...btn, padding: '10px 14px', minHeight: 44 }}>Сброс</button>
      </div>
      {angles ? (
        <div style={{ padding: '10px 12px', borderRadius: 14, background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.20)', fontSize: 13, color: '#fff' }}>
          Углы: таз {angles.hip}° · колено {angles.knee}° · голеностоп {angles.ankle}° · плечо {angles.shoulder}°
          <button type="button" onClick={appendRow} style={{ ...btn, width: '100%', marginTop: 8, background: 'linear-gradient(135deg,#16a34a,#30d158)', border: 'none' }}>＋ В таблицу углов</button>
        </div>
      ) : (
        <div style={{ fontSize: 12, color: '#fff' }}>Отметь все 6 точек или нажми «Авто-скелет» — углы уйдут в таблицу.</div>
      )}
      {note ? <div style={{ fontSize: 12, color: '#22c55e' }}>{note}</div> : null}
    </div>
  );
};

export default StrongmanVideoGoniometer;
