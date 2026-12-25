/**
 * BiomechanicsVideoStage.tsx — сцена видеоразбора «Моё видео» (dark blueprint, пара к Motion Studio):
 *  - реальный ролик MP4/MOV (<video controls>) + SVG-оверлей скелета 33 точек и грифа по текущему кадру;
 *  - синтетическое демо: SVG-сцена по rawFrames[frameIdx] (скелет, линия/маркер грифа, траектория грифа);
 *  - HUD: кадр/PTS, плоскость, валидность, оценка, дефекты текущего кадра;
 *  - пустое состояние без выдуманных цифр; честная подпись, если для кадра нет landmark-данных.
 *
 * Только данные результата CV-пайплайна (result/rawFrames), без внешних URL/шрифтов/картинок.
 */
import React, { useMemo } from 'react';
import type { CvAnalysisResult, CvFrameInput, CvTelemetryFrame } from '../../../engines/biomechanics/cv-pipeline';
import type { DetectedDefect } from '../../../engines/biomechanics/scoring';
import { computeOverlayAngles } from './BiomechanicsVideoOverlay';

export type VideoDemoVariant = 'ideal' | 'butt_wink' | 'frontal' | 'bench_pause';

export interface BiomechanicsVideoStageProps {
  videoUrl: string | null;
  fileName: string;
  videoRef: React.RefObject<HTMLVideoElement>;
  result: CvAnalysisResult | null;
  rawFrames: CvFrameInput[];
  frameIdx: number;
  frame: CvTelemetryFrame | null;
  activeDefects: DetectedDefect[];
  validity: { valid: number; low: number; na: number; total: number };
  synthetic: boolean;
  busy: boolean;
  progress: number;
  nudgeX: number;
  nudgeY: number;
  onRunDemo: (variant: VideoDemoVariant) => void;
}

const SCENE_W = 640;
const SCENE_H = 360;

/** Пары MediaPipe Pose (33 точки) для скелета; лицо/кисти — минимальный контур. */
const POSE_LINKS: Array<[number, number]> = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [27, 29],
  [29, 31],
  [28, 30],
  [30, 32],
  [27, 31],
  [28, 32],
  [15, 17],
  [15, 19],
  [15, 21],
  [16, 18],
  [16, 20],
  [16, 22],
];

/** Ключевые суставы (плечи/локти/запястья/ТБС/колени/голеностопы) — акцентные маркеры. */
const KEY_JOINTS = new Set([11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]);

const EMPTY_DEMOS: Array<{ variant: VideoDemoVariant; suffix: string; label: string }> = [
  { variant: 'ideal', suffix: 'ideal', label: 'Эталонный присед' },
  { variant: 'butt_wink', suffix: 'wink', label: 'Butt Wink' },
  { variant: 'frontal', suffix: 'frontal', label: 'Фронтальный вальгус' },
  { variant: 'bench_pause', suffix: 'bench', label: 'Жим с паузой' },
];

function scoreClass(total: number): string {
  if (total >= 80) return 'bv-score-pill--good';
  if (total >= 65) return 'bv-score-pill--mid';
  return 'bv-score-pill--low';
}

function degText(v: unknown): string {
  return typeof v === 'number' && Number.isFinite(v) ? `${Math.round(v)}°` : '—';
}

function numText(v: unknown, digits = 2): string {
  return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : '—';
}

interface SceneGeometry {
  links: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  dots: Array<{ i: number; x: number; y: number; key: boolean }>;
  /** Подписи углов в тёмных капсулах (значения °, та же формула, что в CV-пайплайне). */
  angleLabels: Array<{ key: string; text: string; bx: number; by: number; bw: number }>;
  bar: { x: number; y: number } | null;
  barShift: { x: number; y: number } | null;
  trail: string;
  trailPoints: number;
  floorY: number | null;
}

const clampScene = (v: number, lo: number, hi: number): number => (hi < lo ? lo : Math.min(hi, Math.max(lo, v)));

export const BiomechanicsVideoStage: React.FC<BiomechanicsVideoStageProps> = ({
  videoUrl,
  fileName,
  videoRef,
  result,
  rawFrames,
  frameIdx,
  frame,
  activeDefects,
  validity,
  synthetic,
  busy,
  progress,
  nudgeX,
  nudgeY,
  onRunDemo,
}) => {
  const raw = rawFrames[frameIdx];
  const landmarks = raw?.landmarks;
  const hasLandmarks = !!landmarks && landmarks.length >= 33 && landmarks.some((l) => (l.visibility ?? 0) >= 0.5);
  const showVideo = !!videoUrl && !synthetic;
  const showEmpty = !result && !videoUrl;
  const frameCount = result ? result.frames.length : 0;

  const scene: SceneGeometry | null = useMemo(() => {
    if (!raw) return null;
    const fw = raw.width > 0 ? raw.width : SCENE_W;
    const fh = raw.height > 0 ? raw.height : SCENE_H;
    // Contain-fit кадра в viewBox 640×360: координаты кадра сохраняют пропорции (letterbox по краям).
    const scale = Math.min(SCENE_W / fw, SCENE_H / fh);
    const offX = (SCENE_W - fw * scale) / 2;
    const offY = (SCENE_H - fh * scale) / 2;
    const xOf = (x: number) => offX + x * fw * scale;
    const yOf = (y: number) => offY + y * fh * scale;

    const lms = raw.landmarks ?? [];
    const pts = lms.length >= 33 ? lms.map((p) => ({ x: xOf(p.x), y: yOf(p.y), vis: (p.visibility ?? 1) >= 0.5 })) : [];
    const links: SceneGeometry['links'] = [];
    if (pts.length >= 33) {
      for (const [a, b] of POSE_LINKS) {
        const p1 = pts[a];
        const p2 = pts[b];
        if (p1 && p2 && p1.vis && p2.vis) links.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
      }
    }
    const dots: SceneGeometry['dots'] = [];
    pts.forEach((p, i) => {
      if (p.vis) dots.push({ i, x: p.x, y: p.y, key: KEY_JOINTS.has(i) });
    });

    // Подписи углов (колено/ТБС/голеностоп/локоть) с тёмной подложкой и защитой от наложения.
    const angleLabels: SceneGeometry['angleLabels'] = [];
    if (pts.length >= 33 && raw.landmarks) {
      const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
      for (const a of computeOverlayAngles(raw.landmarks, fw, fh)) {
        const p = pts[a.jointIndex];
        if (!p || !p.vis) continue;
        const bw = Math.round(a.label.length * 6.8 + 14);
        const bh = 20;
        const preferLeft = p.x > SCENE_W * 0.55;
        const bx = clampScene(Math.round(p.x + (preferLeft ? -bw - 10 : 10)), 4, SCENE_W - bw - 4);
        let by = clampScene(Math.round(p.y - bh - 8), 4, SCENE_H - bh - 4);
        for (let attempt = 0; attempt < 4; attempt += 1) {
          const hit = placed.some(
            (q) => !(bx + bw + 3 <= q.x || q.x + q.w + 3 <= bx || by + bh + 3 <= q.y || q.y + q.h + 3 <= by),
          );
          if (!hit) break;
          by = clampScene(by - bh - 4, 4, SCENE_H - bh - 4);
        }
        placed.push({ x: bx, y: by, w: bw, h: bh });
        angleLabels.push({ key: `${a.key}-${a.side}`, text: a.label, bx, by, bw });
      }
    }

    let bar: SceneGeometry['bar'] = null;
    let barShift: SceneGeometry['barShift'] = null;
    const barPx = raw.barPx;
    if (barPx && Number.isFinite(barPx.x) && Number.isFinite(barPx.y)) {
      bar = { x: xOf(barPx.x), y: yOf(barPx.y) };
      const sx = (nudgeX || 0) * scale;
      const sy = (nudgeY || 0) * scale;
      if (sx !== 0 || sy !== 0) barShift = { x: bar.x + sx, y: bar.y + sy };
    }

    // Траектория грифа по кадрам (только для кадров с barPx — без выдумок).
    let trail = '';
    let trailPoints = 0;
    for (let i = 0; i < rawFrames.length; i += 1) {
      const b = rawFrames[i]?.barPx;
      if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
      trail += `${trail ? ' L' : 'M'}${xOf(b.x).toFixed(1)} ${yOf(b.y).toFixed(1)}`;
      trailPoints += 1;
    }

    // Линия пола — по самым низким видимым точкам стоп/голеностопов кадра.
    let floorY: number | null = null;
    for (const idx of [27, 28, 29, 30, 31, 32]) {
      const p = pts[idx];
      if (p && p.vis) floorY = floorY == null ? p.y : Math.max(floorY, p.y);
    }
    if (floorY != null) floorY = Math.min(SCENE_H - 4, floorY + 5);

    return { links, dots, angleLabels, bar, barShift, trail, trailPoints, floorY };
  }, [raw, rawFrames, nudgeX, nudgeY]);

  const hasScene = !!scene && (hasLandmarks || !!scene.bar);

  return (
    <div
      className="bv-stage"
      data-testid="biomech-video-stage"
      data-state={result ? 'ready' : 'idle'}
      data-synthetic={synthetic ? 'true' : 'false'}
      data-frame-index={frameIdx}
      data-pose={hasLandmarks ? 'true' : 'false'}
    >
      <div className="bv-stage-head">
        <div className="bv-stage-id">
          <div className="bv-kicker">
            Сцена разбора ·{' '}
            {synthetic
              ? 'синтетический трек'
              : showVideo
                ? 'видео MP4/MOV'
                : videoUrl
                  ? 'видео загружено'
                  : 'ожидание видео'}
          </div>
          <div className="bv-stage-sub">
            {result && frame
              ? `${result.planeView} · ${frameCount} кадров · ${result.meanFps} fps (PTS/VFR)`
              : videoUrl
                ? `${fileName || 'ролик'} · нажмите «Анализировать видео» (on-device)`
                : 'On-device CV · MediaPipe Pose 33 точки · без выгрузки видео'}
          </div>
        </div>
        <div className="bv-stage-badges">
          {result && (
            <span className={`bv-score-pill ${scoreClass(result.score.total)}`} data-testid="biomech-video-hud-score">
              Оценка {Math.round(result.score.total)} · {result.score.grade}
            </span>
          )}
          {result && frame && (
            <span className="bv-chip bv-chip--cyan">
              Валидность {validity.valid}/{validity.total}
            </span>
          )}
        </div>
      </div>

      <div
        className={showEmpty ? 'bv-viewport bv-viewport--empty' : 'bv-viewport'}
        data-testid="biomech-video-viewport"
      >
        <span className="bv-corner bv-corner--tl" aria-hidden="true" />
        <span className="bv-corner bv-corner--tr" aria-hidden="true" />
        <span className="bv-corner bv-corner--bl" aria-hidden="true" />
        <span className="bv-corner bv-corner--br" aria-hidden="true" />

        {videoUrl && (
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            playsInline
            muted
            preload="metadata"
            className="bv-video"
            data-testid="biomech-video-element"
            hidden={!showVideo}
            aria-label={`Видео ${fileName || 'ролик'}`}
          />
        )}

        {result && frame && scene && hasScene && (
          <svg
            className="bv-overlay"
            viewBox={`0 0 ${SCENE_W} ${SCENE_H}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label={`Сцена видеоразбора: кадр ${frameIdx + 1} из ${frameCount}, плоскость ${result.planeView}`}
            data-testid="biomech-scene-svg"
          >
            {scene.floorY != null && (
              <line className="bv-scene-ground" x1={24} y1={scene.floorY} x2={SCENE_W - 24} y2={scene.floorY} />
            )}
            {scene.trailPoints >= 2 && <path className="bv-scene-trail" d={scene.trail} />}
            {hasLandmarks && (
              <g data-testid="biomech-scene-skeleton" className="bv-scene-skeleton">
                {scene.links.map((l, i) => (
                  <line
                    key={`lu${i}`}
                    className="bv-scene-bone-under"
                    x1={l.x1.toFixed(1)}
                    y1={l.y1.toFixed(1)}
                    x2={l.x2.toFixed(1)}
                    y2={l.y2.toFixed(1)}
                  />
                ))}
                {scene.links.map((l, i) => (
                  <line
                    key={`l${i}`}
                    className="bv-scene-bone"
                    x1={l.x1.toFixed(1)}
                    y1={l.y1.toFixed(1)}
                    x2={l.x2.toFixed(1)}
                    y2={l.y2.toFixed(1)}
                  />
                ))}
                {scene.dots.map((p) => (
                  <circle
                    key={`ph${p.i}`}
                    className="bv-scene-joint-halo"
                    cx={p.x.toFixed(1)}
                    cy={p.y.toFixed(1)}
                    r={p.key ? 6.4 : 4.2}
                  />
                ))}
                {scene.dots.map((p) => (
                  <circle
                    key={`p${p.i}`}
                    className={p.key ? 'bv-scene-joint bv-scene-joint--key' : 'bv-scene-joint'}
                    cx={p.x.toFixed(1)}
                    cy={p.y.toFixed(1)}
                    r={p.key ? 4.1 : 2.7}
                  />
                ))}
              </g>
            )}
            {hasLandmarks && scene.angleLabels.length > 0 && (
              <g data-testid="biomech-scene-angles" className="bv-scene-angles">
                {scene.angleLabels.map((a) => (
                  <g
                    key={a.key}
                    className="bv-scene-angle"
                    transform={`translate(${a.bx.toFixed(1)} ${a.by.toFixed(1)})`}
                  >
                    <rect className="bv-scene-angle-box" width={a.bw.toFixed(1)} height={20} rx={5} />
                    <text
                      className="bv-scene-angle-text"
                      x={(a.bw / 2).toFixed(1)}
                      y={13.6}
                      textAnchor="middle"
                      fontSize={11}
                    >
                      {a.text}
                    </text>
                  </g>
                ))}
              </g>
            )}
            {scene.bar && (
              <g data-testid="biomech-scene-bar" className="bv-scene-bar">
                <line
                  className="bv-scene-bar-line"
                  x1={(scene.bar.x - 52).toFixed(1)}
                  y1={scene.bar.y.toFixed(1)}
                  x2={(scene.bar.x + 52).toFixed(1)}
                  y2={scene.bar.y.toFixed(1)}
                />
                <circle className="bv-scene-bar-dot" cx={scene.bar.x.toFixed(1)} cy={scene.bar.y.toFixed(1)} r={7} />
                <circle className="bv-scene-bar-core" cx={scene.bar.x.toFixed(1)} cy={scene.bar.y.toFixed(1)} r={2.6} />
                {scene.barShift && (
                  <>
                    <line
                      className="bv-scene-bar-shift-line"
                      x1={scene.bar.x.toFixed(1)}
                      y1={scene.bar.y.toFixed(1)}
                      x2={scene.barShift.x.toFixed(1)}
                      y2={scene.barShift.y.toFixed(1)}
                    />
                    <circle
                      className="bv-scene-bar-shift"
                      cx={scene.barShift.x.toFixed(1)}
                      cy={scene.barShift.y.toFixed(1)}
                      r={6}
                    />
                  </>
                )}
              </g>
            )}
          </svg>
        )}

        {result && frame && !hasScene && (
          <div className="bv-scene-honest" data-testid="biomech-scene-no-landmarks">
            <div className="bv-scene-honest-title">Для кадра нет landmark-данных</div>
            <div className="bv-scene-honest-text">
              Скелет и гриф не рисуются, чтобы не подменять позу выдумкой. Числовые метрики кадра остаются в HUD и
              таймлайне.
            </div>
          </div>
        )}

        {result && frame && (
          <div className="bv-hud" data-testid="biomech-video-hud">
            <div className="bv-hud-row">
              <span className="bv-hud-k">Кадр</span>
              <span>
                {frameIdx + 1}/{frameCount} · PTS {frame.tMs} мс
              </span>
            </div>
            <div className="bv-hud-row">
              <span className="bv-hud-k">Плоскость</span>
              <span>
                {result.planeView} · валидность {validity.valid}/{validity.total}
                {validity.low > 0 ? ` · low-precision ${validity.low}` : ''}
                {validity.na > 0 ? ` · N/A ${validity.na}` : ''}
              </span>
            </div>
            <div className="bv-hud-row">
              <span className="bv-hud-k">Оценка</span>
              <span>
                {Math.round(result.score.total)}/100 · {result.score.grade}
                {frame.occluded ? ' · окклюзия' : ''}
                {frame.manualEdited ? ' · ручная правка' : ''}
              </span>
            </div>
            <div className="bv-hud-defects">
              {activeDefects.length > 0 ? (
                activeDefects.map((d, i) => (
                  <span
                    key={`${d.code}-${i}`}
                    className={`bv-tag ${d.severity === 'danger' ? 'bv-tag--danger' : 'bv-tag--amber'}`}
                  >
                    {d.code}
                  </span>
                ))
              ) : (
                <span className="bv-tag bv-tag--ok">дефектов на кадре нет</span>
              )}
            </div>
          </div>
        )}

        {synthetic && result && (
          <div className="bv-synth-badge" data-testid="biomech-video-synthetic-note">
            Синтетическое демо (не реальное видео)
          </div>
        )}

        {videoUrl && !result && (
          <div className="bv-video-hint" data-testid="biomech-video-ready-hint">
            Видео загружено: {fileName || 'ролик'} · нажмите «Анализировать видео» (on-device, офлайн)
          </div>
        )}

        {showEmpty && (
          <div className="bv-stage-empty" data-testid="biomech-video-stage-empty">
            <div className="bv-empty-icon" aria-hidden="true">
              ▶
            </div>
            <div className="bv-kicker">Сцена ожидает видео</div>
            <div className="bv-empty-title">Загрузите MP4/MOV или запустите демо</div>
            <div className="bv-empty-text">
              Анализ идёт on-device: MediaPipe Pose 33 точки, PTS/VFR, скелет, углы, моменты, дефекты и VBT. Видео не
              выгружается в сеть.
            </div>
            <div className="bv-empty-demos" role="group" aria-label="Демо-треки разбора">
              {EMPTY_DEMOS.map((d) => (
                <button
                  key={d.variant}
                  type="button"
                  className="bv-btn bv-btn--ghost"
                  data-testid={`biomech-video-empty-demo-${d.suffix}`}
                  disabled={busy}
                  onClick={() => onRunDemo(d.variant)}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <div className="bv-empty-note">
              Демо — синтетические треки (без внешних видео), честно помечаются в сцене.
            </div>
          </div>
        )}

        {busy && (
          <div className="bv-stage-progress" role="status" aria-live="polite">
            <div className="bv-stage-progress-head">Анализ on-device… {Math.round(progress)}%</div>
            <div className="bv-progress">
              <div className="bv-progress-fill" style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
            </div>
            <div className="bv-stage-progress-sub">Pose Landmarker GPU → CPU/XNNPACK fallback · PTS/VFR</div>
          </div>
        )}
      </div>

      <div className="bv-stage-foot">
        {result && frame ? (
          <>
            <div className="bv-foot-metrics">
              <span className="bv-foot-chip">
                Колено <b>{degText(frame.angles.KNEE)}</b>
              </span>
              <span className="bv-foot-chip">
                ТБС <b>{degText(frame.angles.HIP)}</b>
              </span>
              <span className="bv-foot-chip">
                Голеностоп <b>{degText(frame.angles.ANKLE)}</b>
              </span>
              <span className="bv-foot-chip">
                Гриф <b>{numText(frame.barVyMps)} м/с</b>
              </span>
            </div>
            <div className="bv-stage-note">
              {synthetic
                ? 'Демо-трек: скелет и гриф построены по кадрам синтетики; перематывайте таймлайн или нажмите «Воспроизвести».'
                : hasScene
                  ? 'Оверлей: скелет 33 точки и гриф по данным текущего кадра; перемотка синхронизирует видео.'
                  : 'Оверлей недоступен для кадра — показаны только числовые метрики.'}
            </div>
          </>
        ) : (
          <div className="bv-stage-note">
            {busy
              ? 'Идёт анализ видео на устройстве…'
              : videoUrl
                ? 'Видео загружено — нажмите «Анализировать видео» (on-device, офлайн).'
                : 'Выберите файл или демо-трек — сцена покажет скелет, углы и дефекты текущего кадра.'}
          </div>
        )}
      </div>
    </div>
  );
};

export default BiomechanicsVideoStage;
