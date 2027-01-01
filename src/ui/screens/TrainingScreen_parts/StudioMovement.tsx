/**
 * StudioMovement.tsx — раздел «Движение · 3D-анализ по видео» студии «Суставы» (JT W10).
 *
 * OpenCap-подход on-device: видео → MediaPipe Pose (read-only импорт `src/engines/cv/*`) →
 * углы/повторы/симметрия (`movement-analysis.engine.ts`) → 3D-скелет, графики, сводка.
 * Одна камера — эвристика, не диагноз; кинетика/силы не считаются; при плохом качестве —
 * честное «не удалось оценить».
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MOVEMENT_DISCLAIMER_RU,
  MOVEMENT_MODES,
  MOVEMENT_VIDEO_LIMITS,
  movementModeById,
  type MovementModeId,
  type MovementModeProfile,
} from '../../../data/studios/movement-profiles';
import { localIsoDate } from '../../../core/local-date';
import { saveTextFileApk } from '../../../core/apk-share';
import { saveJointSymptomEntry } from '../../../engines/studios/joint-symptom-log.engine';
import {
  buildMovementResultJson,
  movementQualityReasonEn,
  movementQualityReasonRu,
  movementSummaryText,
  summarizeMovement,
  type MovementAnalysis,
  type MovementFrameInput,
} from '../../../engines/studios/movement-analysis.engine';
import { buildMovementSession, saveMovementSession } from '../../../engines/studios/movement-store';
import { BarChart, EmptyState, Field, Note, StageTitle, StatusTag, Stepper, Worksheet } from './StudioKit';
import { useTpI18n } from './trigger-points-i18n';
import { MovementCompareBlock, MovementIoBlock, MovementLiveCamera } from './StudioMovementExtras';
import './StudioMovement.css';

const Movement3DLazy = React.lazy(() => import('./StudioMovement3D'));

export interface StudioMovementProps {
  onOpenStudio?: (tab: string) => void;
  onOpenTriggerPoints?: () => void;
}

type JointKey = 'knee' | 'hip' | 'ankle' | 'spine' | 'neck';

const JOINTS: Array<{ id: JointKey; ru: string; en: string }> = [
  { id: 'knee', ru: 'Колено', en: 'Knee' },
  { id: 'hip', ru: 'ТБС', en: 'Hip' },
  { id: 'ankle', ru: 'Голеностоп', en: 'Ankle' },
  { id: 'spine', ru: 'Поясница', en: 'Lower back' },
  { id: 'neck', ru: 'Шея', en: 'Neck' },
];

function downsampled(analysis: MovementAnalysis, maxBars = 36) {
  const frames = analysis.frames;
  if (frames.length === 0) return [];
  const step = Math.max(1, Math.ceil(frames.length / maxBars));
  const out: Array<{ label: string; value: number }> = [];
  for (let i = 0; i < frames.length; i += step) {
    const slice = frames.slice(i, i + step);
    const vals = slice.flatMap((f) => [f.kneeL, f.kneeR]).filter((v): v is number => v != null);
    if (!vals.length) continue;
    const avg = vals.reduce((s, v) => s + v, 0) / vals.length;
    out.push({ label: `${slice[0].t.toFixed(1)}с`, value: Math.round(avg) });
  }
  return out;
}

export interface MovementResultViewProps {
  analysis: MovementAnalysis;
  profile: MovementModeProfile;
  frames?: MovementFrameInput[];
  onOpenStudio?: (tab: string) => void;
  onOpenTriggerPoints?: () => void;
}

/** Представление результата анализа (экспортируется для тестов). */
export const MovementResultView: React.FC<MovementResultViewProps> = ({
  analysis,
  profile,
  frames,
  onOpenStudio,
  onOpenTriggerPoints,
}) => {
  const { t, locale } = useTpI18n();
  const [joint, setJoint] = useState<JointKey>(profile.defaultJoint);
  const [pain, setPain] = useState(0);
  const [status, setStatus] = useState('');

  useEffect(() => {
    setJoint(profile.defaultJoint);
  }, [profile.defaultJoint]);

  const bars = useMemo(() => downsampled(analysis), [analysis]);
  const symBars = useMemo(() => {
    if (analysis.symmetry.meanL == null || analysis.symmetry.meanR == null) return [];
    return [
      { label: t('Левая', 'Left'), value: analysis.symmetry.meanL },
      { label: t('Правая', 'Right'), value: analysis.symmetry.meanR },
    ];
  }, [analysis.symmetry, t]);

  if (!analysis.ok) {
    return (
      <Worksheet label={t('Результат', 'Result')} desc={movementSummaryText(analysis, profile.label)}>
        <EmptyState
          title={t('Не удалось оценить движение', 'Could not evaluate the movement')}
          hint={locale === 'en' ? movementQualityReasonEn(analysis.reason) : movementQualityReasonRu(analysis.reason)}
        />
        <p className="mv-tip">
          {t(
            'Попробуйте: человек в кадре целиком, 30 FPS, свет спереди, камера сбоку или спереди, дистанция 2–3 м.',
            'Try: the person fully in frame, 30 FPS, front light, side or front camera view, 2–3 m distance.',
          )}
        </p>
      </Worksheet>
    );
  }

  const saveJson = async () => {
    const out = await saveTextFileApk(
      'movement-result.json',
      buildMovementResultJson(analysis, profile),
      'application/json;charset=utf-8',
    );
    setStatus(
      out === 'failed'
        ? t('Не удалось сохранить JSON.', 'Could not save JSON.')
        : t('Результат сохранён (JSON).', 'Result saved (JSON).'),
    );
  };

  const saveToDiary = () => {
    const note =
      `${movementSummaryText(analysis, profile.label)}. ${t('Эвристика по видео, не диагноз.', 'Video heuristic, not a diagnosis.')}`.slice(
        0,
        500,
      );
    saveJointSymptomEntry({ date: localIsoDate(), joint, pain, note });
    setStatus(
      t(
        `Записано в дневник симптомов: ${joint}, боль ${pain}/10.`,
        `Saved to joint symptom diary: ${joint}, pain ${pain}/10.`,
      ),
    );
  };

  return (
    <>
      <div className="mv-metrics" role="group" aria-label={t('Сводка движения', 'Movement summary')}>
        {profile.repBased ? (
          <div className="mv-metric">
            <span className="mv-metric-k">{t('Повторы', 'Reps')}</span>
            <span className="mv-metric-v">{analysis.repCount}</span>
          </div>
        ) : null}
        {analysis.stepCount != null ? (
          <div className="mv-metric">
            <span className="mv-metric-k">{t('Шаги', 'Steps')}</span>
            <span className="mv-metric-v">{analysis.stepCount}</span>
          </div>
        ) : null}
        {analysis.cadenceStepsPerMin != null ? (
          <div className="mv-metric">
            <span className="mv-metric-k">{t('Каденс', 'Cadence')}</span>
            <span className="mv-metric-v">
              {analysis.cadenceStepsPerMin}
              <small>{t('/мин', '/min')}</small>
            </span>
          </div>
        ) : null}
        <div className="mv-metric">
          <span className="mv-metric-k">{t('Мин. угол колена', 'Min knee angle')}</span>
          <span className="mv-metric-v">{analysis.kneeMinDeg != null ? `${analysis.kneeMinDeg}°` : '—'}</span>
        </div>
        <div className="mv-metric">
          <span className="mv-metric-k">{t('ROM колена', 'Knee ROM')}</span>
          <span className="mv-metric-v">{analysis.kneeRomDeg != null ? `${analysis.kneeRomDeg}°` : '—'}</span>
        </div>
        <div className="mv-metric">
          <span className="mv-metric-k">{t('Наклон туловища макс.', 'Max trunk lean')}</span>
          <span className="mv-metric-v">{analysis.trunkLeanMaxDeg != null ? `${analysis.trunkLeanMaxDeg}°` : '—'}</span>
        </div>
        <div className="mv-metric">
          <span className="mv-metric-k">{t('Асимметрия колен L/R', 'Knee L/R asymmetry')}</span>
          <span className="mv-metric-v">
            {analysis.symmetry.kneeDeltaDeg != null ? `${analysis.symmetry.kneeDeltaDeg}°` : '—'}
          </span>
        </div>
        {analysis.meanTempo != null ? (
          <div className="mv-metric">
            <span className="mv-metric-k">{t('Темп (конц./эксц.)', 'Tempo (con/ecc)')}</span>
            <span className="mv-metric-v">{analysis.meanTempo}</span>
          </div>
        ) : null}
      </div>

      {analysis.flags.length > 0 ? (
        <ul className="mv-flags">
          {analysis.flags.map((f) => (
            <li key={f.id} className="mv-flag" data-mv-flag={f.id}>
              <StatusTag tone={f.level === 'attention' ? 'warn' : 'signal'}>{t('эвристика', 'heuristic')}</StatusTag>{' '}
              {locale === 'en' ? f.textEn : f.textRu}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mv-charts">
        <div>
          <p className="mv-chart-title">{t('Угол колена по времени, °', 'Knee angle over time, °')}</p>
          {bars.length > 0 ? (
            <BarChart data={bars} unit="°" ariaLabel={t('Угол колена по времени', 'Knee angle over time')} />
          ) : (
            <p className="mv-tip">{t('Нет данных угла колена.', 'No knee angle data.')}</p>
          )}
        </div>
        {symBars.length > 0 ? (
          <div>
            <p className="mv-chart-title">{t('Средний угол колена L/R, °', 'Mean knee angle L/R, °')}</p>
            <BarChart data={symBars} unit="°" ariaLabel={t('Симметрия колен L/R', 'Knee symmetry L/R')} />
          </div>
        ) : null}
      </div>

      {frames && frames.length > 0 ? (
        <React.Suspense fallback={<p className="mv-tip">{t('Загрузка 3D-скелета…', 'Loading 3D skeleton…')}</p>}>
          <Movement3DLazy frames={frames} />
        </React.Suspense>
      ) : null}

      {analysis.reps.length > 0 && profile.repBased ? (
        <div className="mv-table-wrap">
          <table className="mv-table" aria-label={t('Повторы', 'Reps')}>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">{t('Мин. угол', 'Min angle')}</th>
                <th scope="col">ROM</th>
                <th scope="col">{t('Эксц., мс', 'Ecc, ms')}</th>
                <th scope="col">{t('Конц., мс', 'Con, ms')}</th>
                <th scope="col">{t('Темп', 'Tempo')}</th>
              </tr>
            </thead>
            <tbody>
              {analysis.reps.map((r) => (
                <tr key={r.index}>
                  <td>{r.index + 1}</td>
                  <td>{r.minAngle}°</td>
                  <td>{r.romDeg}°</td>
                  <td>{r.eccentricMs ?? '—'}</td>
                  <td>{r.concentricMs ?? '—'}</td>
                  <td>{r.tempo ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="mv-actions">
        <button type="button" className="tp-btn" onClick={saveJson}>
          {t('Сохранить результат (JSON)', 'Save result (JSON)')}
        </button>
      </div>

      <div className="mv-diary-save">
        <Field label={t('Сустав для дневника симптомов', 'Joint for the symptom diary')}>
          <div className="tp-chiprow" role="group" aria-label={t('Сустав', 'Joint')}>
            {JOINTS.map((j) => (
              <button
                key={j.id}
                type="button"
                className="tp-chip"
                data-mv-joint={j.id}
                aria-pressed={joint === j.id}
                onClick={() => setJoint(j.id)}
              >
                {locale === 'en' ? j.en : j.ru}
              </button>
            ))}
          </div>
        </Field>
        <Field label={t(`Боль сейчас: ${pain} / 10`, `Current pain: ${pain} / 10`)}>
          <Stepper
            label={t('Боль', 'Pain')}
            value={pain}
            onChange={(v) => setPain(Math.max(0, Math.min(10, Math.round(v))))}
            min={0}
            max={10}
            step={1}
            unit="/10"
          />
        </Field>
        <div className="mv-actions">
          <button type="button" className="tp-linkbtn" onClick={saveToDiary}>
            {t('Записать в дневник симптомов сустава', 'Save to joint symptom diary')}
          </button>
        </div>
        {status ? (
          <p className="mv-status" role="status">
            {status}
          </p>
        ) : null}
      </div>

      <div className="mv-actions mv-actions-wrap">
        {onOpenStudio ? (
          <>
            <button type="button" className="tp-linkbtn" onClick={() => onOpenStudio('biomechanics_lab')}>
              {t('Открыть в Биомеханике → видео/CV', 'Open in Biomechanics → video/CV')}
            </button>
            <button type="button" className="tp-linkbtn" onClick={() => onOpenStudio('diagnostic_studio')}>
              {t('Открыть в Студии диагностики', 'Open in Diagnostics studio')}
            </button>
            <button type="button" className="tp-linkbtn" onClick={() => onOpenStudio('exercise_studio')}>
              {t('В прехаб / студию «Упражнение»', 'Open prehab / Exercise studio')}
            </button>
          </>
        ) : null}
        {onOpenTriggerPoints ? (
          <button type="button" className="tp-linkbtn" onClick={onOpenTriggerPoints}>
            {t('Связать с триггерными точками / мышцей', 'Link to trigger points / muscle')}
          </button>
        ) : null}
      </div>
    </>
  );
};

export const StudioMovement: React.FC<StudioMovementProps> = ({ onOpenStudio, onOpenTriggerPoints }) => {
  const { t, locale } = useTpI18n();
  const [modeId, setModeId] = useState<MovementModeId>('squat');
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [frames, setFrames] = useState<MovementFrameInput[]>([]);
  const [analysis, setAnalysis] = useState<MovementAnalysis | null>(null);
  const [sessionStatus, setSessionStatus] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const saveSession = () => {
    if (!analysis) return;
    saveMovementSession(buildMovementSession(analysis));
    setSessionStatus(
      t(
        'Сессия сохранена — доступна в сравнении «до/после».',
        'Session saved — available in the before/after comparison.',
      ),
    );
  };

  const profile = useMemo(() => movementModeById(modeId) || MOVEMENT_MODES[0], [modeId]);

  useEffect(
    () => () => {
      if (fileUrl) {
        try {
          URL.revokeObjectURL(fileUrl);
        } catch {
          /* ignore */
        }
      }
    },
    [fileUrl],
  );

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0];
    setError(null);
    setAnalysis(null);
    setFrames([]);
    if (!file) {
      setFileUrl(null);
      setFileName('');
      return;
    }
    setFileName(file.name);
    const url = URL.createObjectURL(file);
    setFileUrl(url);
  };

  const runAnalysis = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    setBusy(0);
    setError(null);
    setAnalysis(null);
    try {
      const [{ getPoseLandmarker, nextPoseTimestampMs }, { sampleVideoFrames, waitForVideoMetadata }] =
        await Promise.all([
          import('../../../engines/cv/pose-engine'),
          import('../../../engines/cv/video-frame-sampler'),
        ]);
      const landmarker = await getPoseLandmarker();
      if (!landmarker) {
        setError(
          t(
            'Не удалось загрузить MediaPipe Pose (офлайн-ассеты недоступны в этой среде).',
            'Could not load MediaPipe Pose (offline assets unavailable in this environment).',
          ),
        );
        return;
      }
      const ready = await waitForVideoMetadata(video);
      if (!ready) {
        setError(t('Не удалось прочитать видеофайл.', 'Could not read the video file.'));
        return;
      }
      const collected: MovementFrameInput[] = [];
      await sampleVideoFrames(
        video,
        ({ t: time, canvas }) => {
          const ts = nextPoseTimestampMs();
          const result = landmarker.detectForVideo(canvas, ts);
          const lms = result?.landmarks?.[0];
          if (!lms || lms.length < 33) return;
          collected.push({
            t: time,
            landmarks: lms.map((p: { x: number; y: number; z?: number; visibility?: number }) => ({
              x: p.x,
              y: p.y,
              z: p.z,
              visibility: p.visibility,
            })),
          });
        },
        {
          maxDim: 640,
          targetFps: MOVEMENT_VIDEO_LIMITS.targetFps,
          maxFrames: MOVEMENT_VIDEO_LIMITS.maxFrames,
          minFrames: 4,
          onProgress: (p: number) => setBusy(p),
        },
      );
      setFrames(collected);
      setAnalysis(summarizeMovement(collected, profile));
    } catch (e) {
      setError(
        t('Не удалось проанализировать видео: ', 'Could not analyse the video: ') +
          (e instanceof Error ? e.message : String(e)),
      );
    } finally {
      setBusy(null);
    }
  }, [profile, t]);

  return (
    <div className="mv-studio" data-mv-studio="1">
      <StageTitle
        title={t('Движение · 3D-анализ по видео', 'Movement · 3D video analysis')}
        hint={t(
          'Присед, ходьба, прыжок: MediaPipe Pose on-device → углы, повторы, симметрия, 3D-скелет. Одна камера — эвристика, не OpenCap.',
          'Squat, gait, jump: on-device MediaPipe Pose → angles, reps, symmetry, 3D skeleton. Single camera — a heuristic, not OpenCap.',
        )}
      />
      <Note tone="warn">{MOVEMENT_DISCLAIMER_RU}</Note>

      <Worksheet
        label={t('Режим и видео', 'Mode and video')}
        desc={t(
          'Выберите режим, загрузите ролик (MP4/MOV) и запустите анализ.',
          'Pick a mode, load a clip (MP4/MOV) and run the analysis.',
        )}
      >
        <div className="tp-chiprow" role="group" aria-label={t('Режим движения', 'Movement mode')}>
          {MOVEMENT_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className="tp-chip"
              data-mv-mode={m.id}
              aria-pressed={modeId === m.id}
              onClick={() => {
                setModeId(m.id);
                setAnalysis(null);
              }}
            >
              {locale === 'en' ? m.labelEn : m.label}
            </button>
          ))}
        </div>
        <p className="mv-mode-desc">{locale === 'en' ? profile.descEn : profile.desc}</p>
        <ul className="mv-tips">
          {profile.tipsRu.map((tip, i) => (
            <li key={i}>{tip}</li>
          ))}
        </ul>

        <Field
          label={t('Файл видео', 'Video file')}
          hint={
            fileName
              ? t(`Выбрано: ${fileName}`, `Selected: ${fileName}`)
              : t(
                  'MP4/MOV, человек в кадре целиком; файл не загружается в сеть — анализ на устройстве.',
                  'MP4/MOV, person fully in frame; the file is not uploaded — analysis stays on device.',
                )
          }
          htmlFor="mv-file"
        >
          <input
            id="mv-file"
            className="mv-file"
            type="file"
            accept="video/mp4,video/quicktime,video/*"
            onChange={onFile}
          />
        </Field>

        {fileUrl ? (
          <video
            ref={videoRef}
            className="mv-video"
            src={fileUrl}
            controls
            preload="metadata"
            playsInline
            aria-label={t('Выбранное видео', 'Selected video')}
          />
        ) : null}

        <div className="mv-actions">
          <button type="button" className="tp-btn" disabled={!fileUrl || busy != null} onClick={runAnalysis}>
            {busy != null
              ? t(`Анализ… ${busy}%`, `Analysing… ${busy}%`)
              : t('Анализировать движение', 'Analyse movement')}
          </button>
        </div>
        {busy != null ? (
          <p className="mv-status" role="status" aria-live="polite">
            {t('Идёт разбор кадров…', 'Processing frames…')} {busy}%
          </p>
        ) : null}
        {error ? (
          <p className="mv-error" role="alert">
            {error}
          </p>
        ) : null}
      </Worksheet>

      {analysis ? (
        <Worksheet
          label={t('Результат анализа', 'Analysis result')}
          desc={`${locale === 'en' ? profile.labelEn : profile.label} · ${t('кадров с позой', 'frames with pose')}: ${analysis.frames.length}`}
        >
          <MovementResultView
            analysis={analysis}
            profile={profile}
            frames={frames}
            onOpenStudio={onOpenStudio}
            onOpenTriggerPoints={onOpenTriggerPoints}
          />
          <div className="tp-actions tp-actions-wrap">
            <button type="button" className="tp-btn" data-mv-save-session="1" onClick={saveSession}>
              {t('Сохранить сессию (для сравнения)', 'Save session (for comparison)')}
            </button>
          </div>
          {sessionStatus ? (
            <p className="mv-status" role="status">
              {sessionStatus}
            </p>
          ) : null}
        </Worksheet>
      ) : (
        <p className="mv-tip">
          {t(
            'Результат появится здесь: повторы/шаги, углы, ROM, асимметрия L/R, график и 3D-скелет.',
            'The result appears here: reps/steps, angles, ROM, L/R asymmetry, chart and 3D skeleton.',
          )}
        </p>
      )}

      <MovementCompareBlock />
      <MovementIoBlock profile={profile} analysis={analysis} frames={frames} />
      <MovementLiveCamera profile={profile} />
    </div>
  );
};

export default StudioMovement;
