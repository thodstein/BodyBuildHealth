/**
 * StudioMovementExtras.tsx — JT W12: блоки раздела «Движение».
 *
 *  - сравнение сессий «до/после» (SX-05): две сессии из `he_movement_results_v1` → дельты;
 *  - импорт TRC/MOT/CSV/JSON (SX-03) и экспорт OpenSim TRC/MOT + CSV (SX-04);
 *  - live-камера «режим тренера» (SX-06): getUserMedia → MediaPipe Pose → 2D-скелет,
 *    текущий угол колена и счётчик повторов; без камеры/разрешения — честная деградация.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveTextFileApk } from '../../../core/apk-share';
import type { MovementModeProfile } from '../../../data/studios/movement-profiles';
import type { MovementAnalysis, MovementFrameInput } from '../../../engines/studios/movement-analysis.engine';
import { angleDeg, POSE_IDX, type MovementLandmark } from '../../../engines/studios/movement-analysis.engine';
import {
  MovementIoError,
  buildCurvesCsv,
  buildMot,
  buildTrc,
  importMovementFile,
  summarizeCurves,
  type ImportedCurves,
} from '../../../engines/studios/movement-io';
import { compareMovementSessions } from '../../../engines/studios/movement-compare';
import { loadMovementSessions, type MovementSession } from '../../../engines/studios/movement-store';
import { POSE_CONNECTIONS } from '../../../engines/cv/video-overlay-renderer';
import { EmptyState, Field, Note, Worksheet } from './StudioKit';
import { useTpI18n } from './trigger-points-i18n';

// ── SX-05: сравнение сессий ────────────────────────────────────────────────

export interface MovementCompareBlockProps {
  sessions?: MovementSession[];
}

export const MovementCompareBlock: React.FC<MovementCompareBlockProps> = ({ sessions }) => {
  const { t } = useTpI18n();
  const list = useMemo(() => sessions ?? loadMovementSessions(), [sessions]);
  const [aId, setAId] = useState<string | null>(null);
  const [bId, setBId] = useState<string | null>(null);

  useEffect(() => {
    if (list.length >= 2) {
      setAId((cur) => cur ?? list[list.length - 1].id);
      setBId((cur) => cur ?? list[0].id);
    } else if (list.length === 1) {
      setAId(list[0].id);
      setBId(null);
    }
  }, [list]);

  const a = list.find((s) => s.id === aId) || null;
  const b = list.find((s) => s.id === bId) || null;
  const metrics = a && b ? compareMovementSessions(a, b) : [];

  return (
    <Worksheet
      label={t('Сравнение сессий «до/после»', 'Compare sessions “before/after”')}
      desc={t(
        'Выберите две сохранённые сессии — покажем дельты метрик (без вердикта «лучше/хуже»).',
        'Pick two saved sessions — we show metric deltas (no better/worse verdict).',
      )}
    >
      {list.length < 2 ? (
        <EmptyState
          title={t('Нужно минимум 2 сохранённые сессии', 'At least 2 saved sessions needed')}
          hint={t(
            'Сохраните результат анализа — сессия появится здесь.',
            'Save an analysis result and the session appears here.',
          )}
        />
      ) : (
        <>
          <Field label={t('Сессия A (раньше)', 'Session A (earlier)')}>
            <div className="tp-chiprow" role="group" aria-label={t('Сессия A', 'Session A')}>
              {list.map((s) => (
                <button
                  key={`a-${s.id}`}
                  type="button"
                  className="tp-chip"
                  data-mv-cmp-a={s.id}
                  aria-pressed={aId === s.id}
                  onClick={() => setAId(s.id)}
                >
                  {s.date} · {s.mode}
                </button>
              ))}
            </div>
          </Field>
          <Field label={t('Сессия B (позже)', 'Session B (later)')}>
            <div className="tp-chiprow" role="group" aria-label={t('Сессия B', 'Session B')}>
              {list.map((s) => (
                <button
                  key={`b-${s.id}`}
                  type="button"
                  className="tp-chip"
                  data-mv-cmp-b={s.id}
                  aria-pressed={bId === s.id}
                  onClick={() => setBId(s.id)}
                >
                  {s.date} · {s.mode}
                </button>
              ))}
            </div>
          </Field>
          {metrics.length > 0 ? (
            <div className="mv-table-wrap">
              <table className="mv-table" aria-label={t('Дельты метрик', 'Metric deltas')}>
                <thead>
                  <tr>
                    <th scope="col">{t('Метрика', 'Metric')}</th>
                    <th scope="col">A</th>
                    <th scope="col">B</th>
                    <th scope="col">Δ</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.map((m) => (
                    <tr key={m.key}>
                      <td>{m.labelRu}</td>
                      <td>{m.a != null ? `${m.a}${m.unit}` : '—'}</td>
                      <td>{m.b != null ? `${m.b}${m.unit}` : '—'}</td>
                      <td>
                        {m.delta == null ? '—' : `${m.delta > 0 ? '+' : ''}${m.delta}${m.unit}`}
                        {m.dir === 'up' ? ' ↑' : m.dir === 'down' ? ' ↓' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}
    </Worksheet>
  );
};

// ── SX-03 / SX-04: импорт и экспорт ────────────────────────────────────────

export interface MovementIoBlockProps {
  profile: MovementModeProfile;
  analysis: MovementAnalysis | null;
  frames: MovementFrameInput[];
}

export const MovementIoBlock: React.FC<MovementIoBlockProps> = ({ profile, analysis, frames }) => {
  const { t } = useTpI18n();
  const [imported, setImported] = useState<{
    name: string;
    kind: ImportedCurves['kind'];
    note?: string;
    summary?: ReturnType<typeof summarizeCurves>;
  } | null>(null);
  const [status, setStatus] = useState('');

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setStatus('');
    try {
      const text = await file.text();
      const curves = importMovementFile(file.name, text);
      const hasAngles =
        curves.kneeL.some((v) => v != null) ||
        curves.kneeR.some((v) => v != null) ||
        curves.trunkLean.some((v) => v != null);
      const summary = hasAngles ? summarizeCurves(curves, profile) : undefined;
      setImported({ name: file.name, kind: curves.kind, note: curves.pointsNote, summary });
      setStatus(t('Файл импортирован.', 'File imported.'));
    } catch (err) {
      const msg = err instanceof MovementIoError ? err.message : err instanceof Error ? err.message : String(err);
      setStatus(t('Ошибка импорта: ', 'Import error: ') + msg);
    }
  };

  const save = async (name: string, text: string) => {
    try {
      const out = await saveTextFileApk(
        name,
        text,
        name.endsWith('.csv') ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8',
      );
      setStatus(
        out === 'failed'
          ? t('Не удалось сохранить файл.', 'Could not save the file.')
          : t(`Сохранено: ${name}`, `Saved: ${name}`),
      );
    } catch (e) {
      setStatus(
        t('Не удалось сохранить файл: ', 'Could not save the file: ') + (e instanceof Error ? e.message : String(e)),
      );
    }
  };

  return (
    <Worksheet
      label={t('Импорт и экспорт (OpenCap / OpenSim)', 'Import & export (OpenCap / OpenSim)')}
      desc={t(
        'Загрузка TRC/MOT/CSV/JSON и экспорт TRC (маркеры), MOT (углы), CSV.',
        'Load TRC/MOT/CSV/JSON and export TRC (markers), MOT (angles), CSV.',
      )}
    >
      <Field
        label={t('Импорт файла', 'Import file')}
        hint={t(
          'TRC (маркеры), MOT (углы), CSV (time + knee_l/knee_r/trunk_lean), JSON (экспорт раздела).',
          'TRC (markers), MOT (angles), CSV (time + knee_l/knee_r/trunk_lean), JSON (this section export).',
        )}
        htmlFor="mv-io-file"
      >
        <input id="mv-io-file" className="mv-file" type="file" accept=".trc,.mot,.csv,.json" onChange={onFile} />
      </Field>

      {imported ? (
        <div className="mv-imported" data-mv-imported={imported.kind}>
          <p className="jts-card-v">
            <strong>{imported.name}</strong> · {imported.kind.toUpperCase()}
          </p>
          {imported.note ? <p className="tp-dim">{imported.note}</p> : null}
          {imported.summary ? (
            <>
              <p className="jts-card-v">
                {t('Кадров', 'Frames')}: {imported.summary.frames} · {t('длительность', 'duration')}:{' '}
                {imported.summary.durationSec} {t('с', 's')}
              </p>
              <p className="mv-metrics-line">
                {t('Мин. угол колена', 'Min knee angle')}:{' '}
                {imported.summary.kneeMinDeg != null ? `${imported.summary.kneeMinDeg}°` : '—'} · {t('ROM', 'ROM')}:{' '}
                {imported.summary.kneeRomDeg != null ? `${imported.summary.kneeRomDeg}°` : '—'} ·{' '}
                {t('асимметрия', 'asymmetry')}:{' '}
                {imported.summary.symmetryDeltaDeg != null ? `${imported.summary.symmetryDeltaDeg}°` : '—'}
                {imported.summary.repCount != null ? ` · ${t('повторов', 'reps')}: ${imported.summary.repCount}` : ''}
                {imported.summary.stepCount != null ? ` · ${t('шагов', 'steps')}: ${imported.summary.stepCount}` : ''}
              </p>
            </>
          ) : null}
        </div>
      ) : null}

      {analysis ? (
        <div className="mv-actions mv-actions-wrap">
          <button
            type="button"
            className="tp-btn"
            onClick={() => save('movement-curves.csv', buildCurvesCsv(analysis))}
          >
            {t('Экспорт CSV (углы)', 'Export CSV (angles)')}
          </button>
          <button type="button" className="tp-btn" onClick={() => save('movement-angles.mot', buildMot(analysis))}>
            {t('Экспорт MOT (OpenSim)', 'Export MOT (OpenSim)')}
          </button>
          {frames.length > 0 ? (
            <button type="button" className="tp-btn" onClick={() => save('movement-markers.trc', buildTrc(frames, 10))}>
              {t('Экспорт TRC (маркеры позы)', 'Export TRC (pose markers)')}
            </button>
          ) : null}
        </div>
      ) : (
        <p className="mv-tip">{t('Экспорт появится после анализа видео.', 'Export appears after video analysis.')}</p>
      )}
      {status ? (
        <p className="mv-status" role="status">
          {status}
        </p>
      ) : null}
    </Worksheet>
  );
};

// ── SX-06: live-камера (режим тренера) ─────────────────────────────────────

export interface MovementLiveCameraProps {
  profile: MovementModeProfile;
}

export const MovementLiveCamera: React.FC<MovementLiveCameraProps> = ({ profile }) => {
  const { t } = useTpI18n();
  const [live, setLive] = useState(false);
  const [status, setStatus] = useState('');
  const [knee, setKnee] = useState<number | null>(null);
  const [reps, setReps] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const disposedRef = useRef(false);
  const repStateRef = useRef<'up' | 'down'>('up');

  const stop = useCallback(() => {
    disposedRef.current = true;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    const stream = streamRef.current;
    if (stream) stream.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setLive(false);
    setStatus(t('Камера остановлена.', 'Camera stopped.'));
  }, [t]);

  useEffect(() => () => stop(), [stop]);

  const start = async () => {
    setStatus('');
    try {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStatus(
          t('Камера недоступна в этой среде (нет getUserMedia).', 'Camera is unavailable here (no getUserMedia).'),
        );
        return;
      }
      setStatus(t('Запрос доступа к камере…', 'Requesting camera access…'));
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      video.srcObject = stream;
      await video.play().catch(() => {});
      const { getPoseLandmarker, nextPoseTimestampMs } = await import('../../../engines/cv/pose-engine');
      const landmarker = await getPoseLandmarker();
      if (!landmarker) {
        setStatus(
          t('Не удалось загрузить MediaPipe Pose (офлайн-ассеты).', 'Could not load MediaPipe Pose (offline assets).'),
        );
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      disposedRef.current = false;
      setLive(true);
      setReps(0);
      repStateRef.current = 'up';
      setStatus(t('Live: анализ идёт на устройстве.', 'Live: analysis runs on-device.'));

      let lastDetect = 0;
      const loop = (ts: number) => {
        if (disposedRef.current) return;
        rafRef.current = requestAnimationFrame(loop);
        if (ts - lastDetect < 110) return;
        lastDetect = ts;
        const v = videoRef.current;
        const canvas = canvasRef.current;
        if (!v || !canvas || v.videoWidth === 0) return;
        try {
          const w = 320;
          const h = Math.round((v.videoHeight / v.videoWidth) * w) || 240;
          if (canvas.width !== w) canvas.width = w;
          if (canvas.height !== h) canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.clearRect(0, 0, w, h);
          const result = landmarker.detectForVideo(v, nextPoseTimestampMs());
          const lms = (result?.landmarks?.[0] || []) as MovementLandmark[];
          if (!lms || lms.length < 33) {
            setKnee(null);
            return;
          }
          // скелет
          ctx.lineWidth = 2;
          ctx.strokeStyle = 'rgba(120, 220, 170, 0.9)';
          for (const [a, b] of POSE_CONNECTIONS) {
            const pa = lms[a];
            const pb = lms[b];
            if (!pa || !pb) continue;
            ctx.beginPath();
            ctx.moveTo(pa.x * w, pa.y * h);
            ctx.lineTo(pb.x * w, pb.y * h);
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(230, 245, 255, 0.95)';
          for (const p of lms) {
            ctx.beginPath();
            ctx.arc(p.x * w, p.y * h, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
          const lH = lms[POSE_IDX.lHip];
          const lK = lms[POSE_IDX.lKnee];
          const lA = lms[POSE_IDX.lAnkle];
          if (lH && lK && lA) {
            const ang = angleDeg(lH, lK, lA);
            if (ang != null) {
              setKnee(Math.round(ang));
              if (ang < 115 && repStateRef.current === 'up') {
                repStateRef.current = 'down';
              } else if (ang > 155 && repStateRef.current === 'down') {
                repStateRef.current = 'up';
                setReps((r) => r + 1);
              }
            }
          }
        } catch {
          /* кадр не готов — пропускаем */
        }
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      setStatus(
        name === 'NotAllowedError'
          ? t(
              'Доступ к камере отклонён. Разрешите камеру в настройках браузера.',
              'Camera permission denied. Allow the camera in browser settings.',
            )
          : t('Не удалось открыть камеру: ', 'Could not open the camera: ') +
              (e instanceof Error ? e.message : String(e)),
      );
    }
  };

  return (
    <Worksheet
      label={t('Live-камера (режим тренера)', 'Live camera (coach mode)')}
      desc={t(
        'Камера в реальном времени: скелет, угол колена и счётчик повторов. Разрешение запрашивается явно по кнопке.',
        'Real-time camera: skeleton, knee angle and rep counter. Permission is requested explicitly via the button.',
      )}
    >
      <Note tone="warn">
        {t(
          'Эвристика по позе, не диагноз; подсказки без медицинских обещаний. Изображение не покидает устройство.',
          'Pose heuristic, not a diagnosis; cues carry no medical promises. Video never leaves the device.',
        )}
      </Note>
      <div className="mv-live">
        <video
          ref={videoRef}
          className="mv-live-video"
          muted
          playsInline
          aria-label={t('Видео с камеры', 'Camera video')}
        />
        <canvas ref={canvasRef} className="mv-live-canvas" aria-label={t('Скелет поверх видео', 'Skeleton overlay')} />
      </div>
      <div className="mv-metrics">
        <div className="mv-metric">
          <span className="mv-metric-k">{t('Угол колена (L)', 'Knee angle (L)')}</span>
          <span className="mv-metric-v">{knee != null ? `${knee}°` : '—'}</span>
        </div>
        <div className="mv-metric">
          <span className="mv-metric-k">{t('Повторы', 'Reps')}</span>
          <span className="mv-metric-v" data-mv-live-reps="1">
            {reps}
          </span>
        </div>
        <div className="mv-metric">
          <span className="mv-metric-k">{t('Режим', 'Mode')}</span>
          <span className="mv-metric-v">{profile.label}</span>
        </div>
      </div>
      <div className="mv-actions">
        {!live ? (
          <button type="button" className="tp-btn" data-mv-live-start="1" onClick={start}>
            {t('Включить камеру', 'Start camera')}
          </button>
        ) : (
          <button type="button" className="tp-btn" data-mv-live-stop="1" onClick={stop}>
            {t('Остановить камеру', 'Stop camera')}
          </button>
        )}
      </div>
      {status ? (
        <p className="mv-status" role="status">
          {status}
        </p>
      ) : null}
    </Worksheet>
  );
};
