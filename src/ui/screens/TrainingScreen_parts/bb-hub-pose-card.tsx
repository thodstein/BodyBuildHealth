/**
 * bb-hub-pose-card.tsx — BB-G-05: видео-разбор позы в «Скрининге» (АПК-первый).
 *
 * Как работает в АПК (по образцу мастера движений — VideoCaptureCard):
 *  1) «Снять видео» = системная камера телефона через `<input capture="environment">`.
 *     В WebView getUserMedia часто недоступен, поэтому съёмка — всегда системная.
 *  2) Видео открывается на весь экран (fixed-оверлей поверх хаба, как в мастере).
 *  3) «Разобрать» — кадры → BlazePose → метрики ракурса (движок bb-pose-metrics).
 * Выбор из галереи и живая камера (там, где getUserMedia есть) — дополнительный путь.
 *
 * Принципы:
 *  - Никаких моков: если модель не загрузилась или позы нет — прямое сообщение,
 *    а не «примерные» цифры. Черновой результат помечается.
 *  - «→ В скрининг» переносит ТОЛЬКО измеренные признаки (bbPoseScreeningPatch).
 *  - Состояние результата живёт в хабе (проп `saved`): переключение табов его не теряет.
 */
import { copyOrShareText } from '../../../core/apk-share';
import { registerBackInterceptor } from '../../../core/native-bridge';
import React, { useEffect, useRef, useState } from 'react';
import { Icon } from '../../kit/Icon';
import { isNativeApp } from '../../../core/app-platform';
import {
  analyzeBbPoseFrames,
  analyzeBbPoseVideo,
  analyzeBbPoseVideoDetailed,
  createBbPoseDetector,
  BB_POSE_STATUS_RU,
  BB_POSE_VIDEO_GUIDE,
  type BbPoseDetector,
} from '../../../engines/bb/bb-pose-capture.engine';
import {
  computeContainRect,
  drawReferenceLines,
  drawSkeletonOverlay,
} from '../../../engines/cv/video-overlay-renderer';
import { releaseVideoElement } from '../../../engines/cv/video-frame-sampler';
import {
  BB_POSE_2D_NOTE,
  BB_POSE_APPLY_NOTE,
  BB_POSE_QUALITY_RU,
  BB_POSE_VIEW_NOTE,
  bbPoseHasPatch,
  bbPoseLines,
  type BbPoseLandmark,
  type BbPoseSummary,
  type BbPoseView,
} from '../../../engines/bb/bb-pose-metrics.engine';

export interface BbPoseCardProps {
  view: BbPoseView;
  onView: (v: BbPoseView) => void;
  /** Сохранённый результат (живёт в состоянии хаба → переживает переключение табов и попадает в отчёт). */
  saved: BbPoseSummary | null;
  /** Результат уже перенесён в скрининг (для текущего ракурса). */
  applied: boolean;
  /**
   * Второй ракурс: его разбор живёт отдельно (фронт и бок меряют разное), поэтому
   * карточка показывает итог второго видео, а не теряет его при переключении.
   */
  other?: { view: BbPoseView; summary: BbPoseSummary | null; applied: boolean };
  onResult: (s: BbPoseSummary) => void;
  onApply: () => void;
  setToast?: (v: string) => void;
  /** DI для тестов: разбор видеоэлемента (в проде — analyzeBbPoseVideo). */
  analyzeVideo?: (video: HTMLVideoElement, view: BbPoseView, opts?: any) => Promise<BbPoseSummary | null>;
  /** DI для тестов/офлайна: создание детектора для живой камеры. */
  makeDetector?: () => Promise<BbPoseDetector | null>;
}

type Stage = 'file' | 'live' | null;

export const BbPoseCard: React.FC<BbPoseCardProps> = (props) => {
  const {
    view, onView, saved, applied, other, onResult, onApply, setToast,
    analyzeVideo = analyzeBbPoseVideo,
    makeDetector = createBbPoseDetector,
  } = props;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileUrlRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const liveFramesRef = useRef<BbPoseLandmark[][]>([]);

  const [stage, setStage] = useState<Stage>(null);
  /** Выбранное видео живёт отдельно от полноэкранного окна: закрыл стейдж — «Разобрать» осталась. */
  const [source, setSource] = useState<{ url: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<string>('');
  const [isNative, setIsNative] = useState(false);
  const [canLive, setCanLive] = useState(false);
  const [live, setLive] = useState(false);
  const [livePosed, setLivePosed] = useState(0);
  const [shareMsg, setShareMsg] = useState<string | null>(null);

  const guide = BB_POSE_VIDEO_GUIDE[view];
  const result = saved;

  useEffect(() => {
    try { setIsNative(isNativeApp()); } catch { setIsNative(false); }
    let mounted = true;
    try {
      setCanLive(!!navigator?.mediaDevices?.getUserMedia);
    } catch { setCanLive(false); }
    return () => {
      mounted = false;
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = null;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      if (fileUrlRef.current) { try { URL.revokeObjectURL(fileUrlRef.current); } catch {} }
      void mounted;
    };
  }, []);

  // Подключение источника к полноэкранному видео
  useEffect(() => {
    const v = stageVideoRef.current;
    if (!v || !stage) return;
    if (stage === 'live') {
      v.srcObject = streamRef.current;
      v.muted = true;
      try { void v.play().catch(() => {}); } catch {}
    } else if (source) {
      v.srcObject = null;
      v.src = source.url;
      v.muted = true;
      // Воспроизведение — атрибутом autoPlay на самом видео: ручной play() в WebView
      // иногда отклоняется политикой автоплея и только шумит в консоль.
    }
  }, [stage, source]);

  // Блокируем прокрутку фона при открытом полноэкранном окне
  useEffect(() => {
    if (!stage || typeof document === 'undefined') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [stage]);

  const flash = (m: string) => {
    setShareMsg(m);
    window.setTimeout(() => setShareMsg(null), 2500);
  };

  const stopLive = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLive(false);
  };

  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const poseFramesRef = useRef<{ frames: BbPoseLandmark[][]; times: number[]; vw: number; vh: number } | null>(null);

  const drawStageOverlay = (lm?: BbPoseLandmark[] | null) => {
    const v = stageVideoRef.current;
    const c = stageCanvasRef.current;
    if (!v || !c) return;
    const box = c.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const tw = Math.round(box.width * dpr);
    const th = Math.round(box.height * dpr);
    if (c.width !== tw || c.height !== th) {
      c.width = tw;
      c.height = th;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, box.width, box.height);
    const vw = v.videoWidth || poseFramesRef.current?.vw || box.width;
    const vh = v.videoHeight || poseFramesRef.current?.vh || box.height;
    const contain = computeContainRect(box.width, box.height, vw, vh);
    let activeLm = lm ?? null;
    if (!activeLm && poseFramesRef.current?.frames.length) {
      const pf = poseFramesRef.current;
      const t = v.currentTime || 0;
      let best = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < pf.times.length; i++) {
        const diff = Math.abs(pf.times[i] - t);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = i;
        }
      }
      activeLm = pf.frames[best] ?? null;
    }
    if (activeLm && activeLm.length >= 29) {
      drawReferenceLines(ctx, contain, activeLm);
      drawSkeletonOverlay(ctx, contain, activeLm);
    }
    ctx.restore();
  };

  useEffect(() => {
    if (!stage) return;
    return registerBackInterceptor(() => {
      closeStage();
      return true;
    });
  }, [stage]);

  useEffect(() => {
    if (stage !== 'file') return;
    const v = stageVideoRef.current;
    if (!v) return;
    let raf = 0;
    const loop = () => {
      drawStageOverlay();
      if (!v.paused) raf = requestAnimationFrame(loop);
    };
    const onPlay = () => loop();
    const onSeek = () => drawStageOverlay();
    v.addEventListener('play', onPlay);
    v.addEventListener('seeked', onSeek);
    v.addEventListener('pause', onSeek);
    drawStageOverlay();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('seeked', onSeek);
      v.removeEventListener('pause', onSeek);
    };
  }, [stage]);

  const closeStage = () => {
    if (stage === 'live') stopLive();
    setStage(null);
  };

  const handleFile = (f: File | null) => {
    if (!f) return;
    setStatus('');
    poseFramesRef.current = null;
    if (fileUrlRef.current) { try { URL.revokeObjectURL(fileUrlRef.current); } catch {} }
    const url = URL.createObjectURL(f);
    fileUrlRef.current = url;
    setSource({ url, name: f.name || 'Видео приседа' });
    setStage('file');
  };

  const runAnalysis = async () => {
    const v = (stage === 'file' ? stageVideoRef.current : videoRef.current) || videoRef.current || stageVideoRef.current;
    if (!v) return;
    setBusy(true);
    setProgress(0);
    setStatus(BB_POSE_STATUS_RU.busy);
    try {
      const onProg = (p: number) => setProgress(Math.max(0, Math.min(100, Math.round(p))));
      let s: BbPoseSummary | null = null;
      if (props.analyzeVideo) {
        s = await analyzeVideo(v, view, { onProgress: onProg });
      } else {
        const det = await analyzeBbPoseVideoDetailed(v, view, { onProgress: onProg });
        if (det.status === 'badVideo') {
          setStatus(BB_POSE_STATUS_RU.badVideo);
          setToast?.(BB_POSE_STATUS_RU.badVideo);
          return;
        }
        s = det.summary;
        if (det.frames.length) {
          poseFramesRef.current = {
            frames: det.frames,
            times: det.frameTimes,
            vw: det.videoSize.w,
            vh: det.videoSize.h,
          };
          drawStageOverlay();
        }
      }
      if (!s) {
        setStatus(BB_POSE_STATUS_RU.noModel);
        setToast?.(BB_POSE_STATUS_RU.noModel);
      } else if (s.framesPosed === 0) {
        setStatus(BB_POSE_STATUS_RU.noPose);
        onResult(s);
      } else {
        onResult(s);
        setStatus(s.quality === 'low' ? BB_POSE_STATUS_RU.lowQuality : '');
        setToast?.(s.quality === 'low' ? BB_POSE_STATUS_RU.lowQuality : 'Видео разобрано — проверь результат');
      }
    } catch {
      setStatus(BB_POSE_STATUS_RU.badVideo);
    } finally {
      setBusy(false);
      setProgress(0);
    }
  };

  const startLive = async () => {
    setStatus('');
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = s;
      setStage('live');
      liveFramesRef.current = [];
      setLivePosed(0);
      setLive(true);
      const det = await makeDetector();
      if (!det) {
        setStatus(BB_POSE_STATUS_RU.noModel);
        return;
      }
      timerRef.current = window.setInterval(() => {
        const v = stageVideoRef.current;
        if (!v || !det) return;
        const lm = det(v, performance.now());
        if (lm) {
          liveFramesRef.current.push(lm);
          setLivePosed(liveFramesRef.current.length);
          drawStageOverlay(lm);
        }
      }, 300);
    } catch {
      setStatus('Камера недоступна — снимите видео системной камерой (кнопка «Снять видео»).');
    }
  };

  const stopLiveAndAnalyze = () => {
    const frames = liveFramesRef.current.slice();
    stopLive();
    setStage(null);
    releaseVideoElement(stageVideoRef.current);
    if (!frames.length) {
      setStatus(BB_POSE_STATUS_RU.noPose);
      return;
    }
    const s = analyzeBbPoseFrames(frames, view);
    onResult(s);
    setStatus(s.quality === 'low' ? BB_POSE_STATUS_RU.lowQuality : '');
  };

  const lines = bbPoseLines(result);
  const canApply = bbPoseHasPatch(result);

  return (
    <div data-bb="pose-capture" className="bb-lab-card bb-lab-pose">
      <div className="bb-lab-row bb-lab-mb6">
        <div className="bb-lab-block-title bb-lab-mb0"><Icon name="camera" size={16} /> Видео-разбор позы (OHS)</div>
        <div className="bb-lab-pose-views">
          {(['front', 'side'] as BbPoseView[]).map((v) => (
            <button
              key={v}
              type="button"
              data-bb={v === 'front' ? 'pose-view-front' : 'pose-view-side'}
              aria-pressed={view === v}
              onClick={() => onView(v)}
              className="bb-lab-pose-view"
            >{v === 'front' ? 'Спереди' : 'Сбоку'}</button>
          ))}
        </div>
      </div>

      <div className="bb-lab-micro bb-lab-mb6" data-bb="pose-view-note">
        {BB_POSE_VIEW_NOTE[view]} {BB_POSE_2D_NOTE}
      </div>

      {/* Второй ракурс не теряется: его итог виден и открывается одной кнопкой. */}
      {other?.summary && (
        <div data-bb="pose-other-view" className="bb-lab-pose-other bb-lab-mb6">
          <span>
            {other.view === 'front' ? 'Спереди' : 'Сбоку'}: разобрано · {other.summary.framesPosed} из {other.summary.framesTotal} кадров · качество: {BB_POSE_QUALITY_RU[other.summary.quality]}
            {other.applied ? ' · перенесено в скрининг' : ''}
          </span>
          <button
            type="button"
            data-bb="pose-other-open"
            onClick={() => onView(other.view)}
            className="bb-lab-btn bb-lab-btn--sm"
          >Открыть</button>
        </div>
      )}

      <div className="bb-lab-line bb-lab-mb6">
        <b>{guide.title}.</b> {guide.cam} · {guide.dist} · {guide.height}
      </div>

      <div className="bb-lab-row bb-lab-mb6">
        {/* АПК: системная камера телефона — надёжный путь в WebView */}
        <label data-bb="pose-camera" aria-label={isNative ? 'Снять видео на камеру телефона' : 'Снять видео на камеру'} className="bb-lab-btn bb-lab-btn--primary bb-lab-pose-camera">
          <Icon name="camera" size={16} /> Снять видео
          <input
            type="file"
            accept="video/*"
            capture="environment"
            aria-label="Видео с камеры телефона"
            className="bb-lab-file-input"
            disabled={busy}
            onChange={(e) => { handleFile(e.target.files?.[0] ?? null); e.target.value = ''; }}
          />
        </label>
        <label data-bb="pose-gallery" aria-label="Выбрать видео из галереи" className="bb-lab-btn bb-lab-btn--sm bb-lab-pose-gallery">
          <Icon name="play" size={16} /> Из галереи
          <input
            type="file"
            accept="video/*"
            aria-label="Видеофайл из галереи"
            className="bb-lab-file-input"
            disabled={busy}
            onChange={(e) => { handleFile(e.target.files?.[0] ?? null); e.target.value = ''; }}
          />
        </label>
        {canLive && !isNative && (
          live
            ? <button type="button" data-bb="pose-stop" onClick={stopLiveAndAnalyze} className="bb-lab-btn bb-lab-btn--danger"><Icon name="pause" size={16} /> Стоп и разобрать ({livePosed})</button>
            : <button type="button" data-bb="pose-live" onClick={startLive} disabled={busy} className="bb-lab-btn bb-lab-btn--info"><Icon name="camera" size={16} /> Живая камера</button>
        )}
      </div>

      {isNative && (
        <div className="bb-lab-micro bb-lab-mt4">
          АПК: откроется системная камера телефона. Снимите 5 повторов в полный рост — видео покажется на весь экран, разбор появится ниже.
        </div>
      )}

      {/* Видео (в карточке — компактно; полный экран — кнопкой) */}
      {source && (
        <div className="bb-lab-mt6" data-bb="pose-video-wrap">
          <video ref={videoRef} src={source.url} data-bb="pose-video" playsInline muted controls className="bb-lab-pose-video" />
          <div className="bb-lab-row bb-lab-mt6">
            <button type="button" data-bb="pose-analyze" onClick={runAnalysis} disabled={busy} className="bb-lab-btn bb-lab-btn--primary">
              {busy
                ? <><Icon name="search" size={16} /> Разбор… {progress}%</>
                : <><Icon name="search" size={16} /> Разобрать видео</>}
            </button>
            <button type="button" data-bb="pose-stage-open" onClick={() => setStage('file')} className="bb-lab-btn bb-lab-btn--sm">
              <Icon name="eye" size={16} /> На весь экран
            </button>
          </div>
        </div>
      )}

      {busy && (
        <div role="status" data-bb="pose-progress" className="bb-lab-pose-progress bb-lab-mt6">
          <Icon name="timer" size={16} /> {BB_POSE_STATUS_RU.busy} {progress}%
        </div>
      )}
      {status && (
        <div role="status" data-bb="pose-status" className="bb-lab-pose-status bb-lab-mt6">
          {status}
        </div>
      )}

      {lines.length > 0 && (
        <div data-bb="pose-result" className="bb-lab-pose-result bb-lab-mt6" data-tone={result?.framesPosed === 0 ? 'danger' : result?.quality === 'low' ? 'warn' : 'accent'}>
          <div className="bb-lab-block-title bb-lab-mb0" data-tone={result?.framesPosed === 0 ? 'danger' : result?.quality === 'low' ? 'warn' : 'accent'}>
            <Icon name="chart" size={16} /> {view === 'front' ? 'Фронтально' : 'Сбоку'} · качество: {BB_POSE_QUALITY_RU[result!.quality]}
          </div>
          <ul className="bb-lab-list bb-lab-mt4">
            {lines.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
          <div className="bb-lab-micro bb-lab-mt4">{BB_POSE_APPLY_NOTE}</div>
          <div className="bb-lab-row bb-lab-mt6">
            <button
              type="button"
              data-bb="pose-apply"
              onClick={onApply}
              disabled={!canApply || applied}
              className="bb-lab-btn bb-lab-btn--soft"
            >{applied ? <><Icon name="check" size={16} /> Перенесено в скрининг</> : '→ В скрининг'}</button>
            <button
              type="button"
              data-bb="pose-copy"
              onClick={async () => {
                try {
                  const text = `Видео-разбор (${view === 'front' ? 'фронтально' : 'сбоку'}): ${lines.join(' · ')}`;
                  const res = await copyOrShareText(text, 'Видео-разбор позы');
                  flash(res === 'failed' ? 'Не удалось скопировать' : 'Скопировано');
                } catch { flash('Не удалось скопировать'); }
              }}
              className="bb-lab-btn"
            ><Icon name="file" size={16} /> Копировать</button>
            {shareMsg && <span role="status" className="bb-lab-pose-share">{shareMsg}</span>}
          </div>
        </div>
      )}

      {/* Полноэкранное видео разбора (fixed-оверлей внутри хаба) */}
      {stage && typeof document !== 'undefined' && (
        <div data-bb="pose-stage" role="dialog" aria-modal="true" aria-label="Видео разбора позы" className="bb-lab-pose-stage">
          <div className="bb-lab-pose-stage__head">
            <div className="bb-lab-pose-stage__title">
              {stage === 'live' ? `Камера — кадров с позой: ${livePosed}` : (source?.name || 'Видео приседа')}
            </div>
            <button type="button" data-bb="pose-stage-close" aria-label="Закрыть видео" onClick={closeStage} className="bb-lab-btn bb-lab-btn--sm"><Icon name="x" size={16} /></button>
          </div>
          <div className="bb-lab-pose-stage__body">
            <video
              ref={stageVideoRef}
              autoPlay
              playsInline
              muted
              controls={stage === 'file'}
              className="bb-lab-pose-stage__video"
            />
            <canvas
              ref={stageCanvasRef}
              className="bb-lab-pose-stage__canvas"
            />
          </div>
          <div className="bb-lab-pose-stage__foot">
            {status && (
              <div role="status" className="bb-lab-pose-stage__status">{status}</div>
            )}
            {stage === 'live' && (
              <button type="button" data-bb="pose-stage-stop" onClick={stopLiveAndAnalyze} className="bb-lab-btn bb-lab-btn--danger"><Icon name="pause" size={16} /> Стоп и разобрать</button>
            )}
            {stage === 'file' && (
              <button type="button" data-bb="pose-stage-analyze" onClick={runAnalysis} disabled={busy} className="bb-lab-btn bb-lab-btn--primary">
                {busy
                  ? <><Icon name="timer" size={16} /> Разбор… {progress}%</>
                  : <><Icon name="search" size={16} /> Разобрать видео</>}
              </button>
            )}
            {lines.length > 0 && (
              <div className="bb-lab-pose-stage__lines">
                {lines.slice(0, 3).join(' · ')}
              </div>
            )}
            <div className="bb-lab-pose-stage__hint">{guide.cam} · {guide.dist}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BbPoseCard;
