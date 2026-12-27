/**
 * BiomechanicsClipEditor.tsx — «3D-ролик»: параметрический редактор 3D-клипов биомеханики.
 *
 * Сцена — `BiomechanicsFullBody3D` (риг `anatomy_athlete.glb`, 35 костей / 107 пучков) + тумба-оборудование
 * (проп `equipmentBox`) + перенос таза по траектории (`rootOffset`). Пользователь меняет:
 *  - высоту/глубину тумбы (зашагивание) и ориентир сгибания ТБС/колена (модельная геометрия);
 *  - угол выбранного сустава: смещение пика и амплитуду (локоть, плечо, туловище, ТБС, колено, голеностоп);
 *  - динамику: длительность, паузу на пике, скорость воспроизведения;
 *  - траекторию таза: перенос вперёд и подъём (доля высоты тумбы);
 *  - пресеты, фазы, ракурсы камеры и зум.
 *
 * Экспорт — только локально, без сети: видео 1280×720 / 30 FPS (canvas.captureStream + MediaRecorder через
 * `recordBurnInVideo`), PNG-кадр (тот же композит с HUD), JSON-проект клипа (`saveTextFileApk`/Blob).
 * В jsdom/без WebGL — честный fallback-блок и честные сообщения экспорта (без подмены файла).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './BiomechanicsClipEditor.css';
import {
  BiomechanicsFullBody3D,
  type FullBody3DEquipmentBox,
  type FullBody3DLabel,
  type FullBody3DSceneApi,
} from './BiomechanicsFullBody3D';
import {
  CLIP_LIMITS,
  CLIP_PRESETS,
  CLIP_TEMPLATES,
  applyClipPreset,
  buildClipProjectJson,
  clampClipEdit,
  clipHudValues,
  clipMaxHoldSec,
  clipProjectFileName,
  defaultClipEdit,
  getClipTemplate,
  resolveClip,
  simulateClipCurve,
  simulateClipFrame,
  stepUpGeometryForHeight,
  summarizeClip,
  type ClipEditState,
  type ClipJointEdit,
  type ClipSample,
  type ClipTemplateId,
  type ResolvedClip,
} from '../../../engines/biomechanics/clip-edit';
import { recordBurnInVideo, shareBiomechFile } from '../../../engines/biomechanics/export';
import type { Anthropometry } from '../../../engines/biomechanics/types';

const EXPORT_W = 1280;
const EXPORT_H = 720;
const EXPORT_FPS = 30;
const EXPORT_SIZE = { width: EXPORT_W, height: EXPORT_H } as const;
const NO_LABELS: FullBody3DLabel[] = [];

const FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Строка HUD для отрисовки на экспортном кадре. */
export interface ClipOverlayRow {
  labelRu: string;
  valueRu: string;
}

export interface ClipOverlayState {
  titleRu: string;
  phaseLabel: string;
  phasePct: number;
  timeSec: number;
  durationSec: number;
  rows: ClipOverlayRow[];
}

function clampNum(value: number, lo: number, hi: number): number {
  return value < lo ? lo : value > hi ? hi : value;
}

/**
 * Вписывание 3D-кадра в 16:9-композит без обрезки (contain): фигура целиком видна даже
 * если исходный canvas не 16:9 (в экспорте сцена рендерится сразу 1280×720, тогда поля нулевые).
 */
function drawImageContain(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
): void {
  const img = source as unknown as { width?: number; height?: number };
  const sw = Number(img.width) || width;
  const sh = Number(img.height) || height;
  const scale = Math.min(width / sw, height / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  const dx = (width - dw) / 2;
  const dy = (height - dh) / 2;
  ctx.drawImage(source, dx, dy, dw, dh);
}

/**
 * Отрисовка HUD поверх кадра экспорта (2D canvas): заголовок, фаза/время, строки углов и параметров,
 * прогресс-бар, дисклеймер «модельная оценка». Чистая функция 2D-контекста (тестируется подменой ctx).
 */
export function drawClipOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: ClipOverlayState,
): void {
  const pct = clampNum(state.phasePct, 0, 100);
  ctx.save();
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = 'rgba(5, 11, 22, 0.72)';
  ctx.fillRect(0, 0, width, 88);
  ctx.fillStyle = 'rgba(5, 11, 22, 0.78)';
  ctx.fillRect(0, height - 116, width, 116);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 30px ${FONT_STACK}`;
  ctx.fillText(state.titleRu, 28, 44);
  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 15px ${FONT_STACK}`;
  ctx.fillText('BodyBuildHealth · 3D-биомеханика · модельная оценка, не диагноз', 28, 70);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#e2e8f0';
  ctx.font = `700 22px ${FONT_STACK}`;
  ctx.fillText(`${Math.round(pct)}% · ${state.phaseLabel}`, width - 28, 42);
  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 15px ${FONT_STACK}`;
  ctx.fillText(`${state.timeSec.toFixed(1)} / ${state.durationSec.toFixed(1)} с`, width - 28, 68);

  ctx.textAlign = 'left';
  ctx.font = `600 16px ${FONT_STACK}`;
  ctx.fillStyle = '#cbd5e1';
  const perCol = 4;
  const colWidth = width / 2;
  state.rows.forEach((row, i) => {
    const col = Math.floor(i / perCol);
    const line = i % perCol;
    if (col > 1) return;
    const x = 28 + col * colWidth;
    const y = height - 86 + line * 23;
    ctx.fillText(`${row.labelRu}: ${row.valueRu}`, x, y);
  });

  ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.fillRect(0, height - 8, width, 8);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, height - 8, (width * pct) / 100, 8);
  ctx.restore();
}

/** Композит экспортного кадра: фон + 3D-canvas (cover) + HUD. */
export function drawClipExportFrame(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource | null,
  width: number,
  height: number,
  state: ClipOverlayState,
): void {
  ctx.save();
  ctx.fillStyle = '#050b16';
  ctx.fillRect(0, 0, width, height);
  if (source) drawImageContain(ctx, source, width, height);
  ctx.restore();
  drawClipOverlay(ctx, width, height, state);
}

function jointKeyOf(joint: string, dof?: string): string {
  return `${joint}|${dof ?? ''}`;
}

function upsertJointEdit(list: readonly ClipJointEdit[], item: ClipJointEdit): ClipJointEdit[] {
  const key = jointKeyOf(item.joint, item.dof);
  const out = list.filter((j) => jointKeyOf(j.joint, j.dof) !== key);
  out.push(item);
  return out;
}

function overlayStateFor(
  resolved: ResolvedClip,
  sample: ClipSample,
  phasePct: number,
  elapsedSec: number,
  durationSec: number,
): ClipOverlayState {
  return {
    titleRu: resolved.template.titleRu,
    phaseLabel: sample.frame.phaseLabel,
    phasePct: clampNum(phasePct, 0, 100),
    timeSec: clampNum(elapsedSec, 0, durationSec),
    durationSec,
    rows: clipHudValues(resolved, sample.frame).map((r) => ({ labelRu: r.labelRu, valueRu: r.valueRu })),
  };
}

export interface BiomechanicsClipEditorProps {
  /** Секция активна (иначе анимация/таймеры не тикают). */
  active?: boolean;
  /** Антропометрия профиля (для модели полного тела и геометрии тумбы). */
  anthropometry?: Partial<Anthropometry> | null;
}

export const BiomechanicsClipEditor: React.FC<BiomechanicsClipEditorProps> = ({ active = true, anthropometry }) => {
  const [templateId, setTemplateId] = useState<ClipTemplateId>('step_up');
  const [edit, setEdit] = useState<ClipEditState>(() => defaultClipEdit('step_up'));
  const [phase, setPhase] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<0.5 | 1>(0.5);
  const [view, setView] = useState<'oblique' | 'side' | 'front'>('oblique');
  const [zoom, setZoom] = useState(1);
  const [fitNonce, setFitNonce] = useState(0);
  const [selectedJointKey, setSelectedJointKey] = useState('ELBOW|flexion_extension');
  const [unavailable3d, setUnavailable3d] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [msg, setMsg] = useState('');

  const stageApiRef = useRef<FullBody3DSceneApi | null>(null);
  const exportAbortRef = useRef(false);
  const exportRunRef = useRef(0);
  const mountedRef = useRef(true);

  const template = getClipTemplate(templateId);

  // prefers-reduced-motion: автоплей не стартует, ручной шаг остаётся.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReduceMotion(Boolean(mq.matches));
    apply();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
    return undefined;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      exportAbortRef.current = true;
    };
  }, []);

  // Автопрокрутка фазы (как в Motion Studio): только активная секция, без reduced-motion и во время экспорта.
  useEffect(() => {
    if (!playing || !active || reduceMotion || exporting) return undefined;
    const timer = setInterval(() => {
      setPhase((p) => {
        const next = p + 0.9 * speed;
        return next >= 100 ? 0 : next;
      });
    }, 50);
    return () => clearInterval(timer);
  }, [playing, active, reduceMotion, exporting, speed]);

  // Превью — ровно один кадр текущей фазы (дешёво при перетаскивании слайдеров); сводка — по кривой с шагом 5%.
  const resolved = useMemo(() => resolveClip(edit, anthropometry), [edit, anthropometry]);
  const summaryCurve = useMemo(() => simulateClipCurve(edit, { stepPct: 5, anthropometry }), [edit, anthropometry]);
  const summary = useMemo(() => summarizeClip(summaryCurve), [summaryCurve]);
  const sample = useMemo<ClipSample>(
    () => simulateClipFrame(resolved, phase, anthropometry),
    [resolved, phase, anthropometry],
  );
  const holdMaxSec = useMemo(
    () => clipMaxHoldSec(edit.dynamics.durationSec, template.id),
    [edit.dynamics.durationSec, template.id],
  );

  const hudRows = useMemo(() => clipHudValues(resolved, sample.frame), [resolved, sample]);
  const geometry = useMemo(
    () => (template.hasBox ? stepUpGeometryForHeight(edit.equipment.heightCm, anthropometry) : null),
    [template.hasBox, edit.equipment.heightCm, anthropometry],
  );

  const jointDef =
    template.editableJoints.find((d) => jointKeyOf(d.joint, d.dof) === selectedJointKey) ?? template.editableJoints[0];
  const jointEdit: ClipJointEdit = edit.joints.find(
    (j) => j.joint === jointDef.joint && (j.dof ?? '') === jointDef.dof,
  ) ?? { joint: jointDef.joint, dof: jointDef.dof, peakDeltaDeg: 0, amplitudeScale: 1 };

  const boxForStage = useMemo<FullBody3DEquipmentBox | null>(
    () =>
      resolved.box
        ? {
            heightCm: resolved.box.heightCm,
            widthCm: resolved.box.widthCm,
            depthCm: resolved.box.depthCm,
            forwardCm: resolved.box.forwardCm,
          }
        : null,
    [resolved.box],
  );
  const rootOffsetModel = useMemo<[number, number, number]>(
    () => [0, sample.rootOffsetCm.yCm / 100, sample.rootOffsetCm.xCm / 100],
    [sample.rootOffsetCm.xCm, sample.rootOffsetCm.yCm],
  );
  const presets = CLIP_PRESETS.filter((p) => p.templateId === templateId);
  const phases = Array.isArray(resolved.spec.phases) ? resolved.spec.phases : [];

  const updateEdit = useCallback((updater: (prev: ClipEditState) => ClipEditState) => {
    setEdit((prev) => clampClipEdit(updater(prev)));
  }, []);

  const changeTemplate = useCallback((nextId: ClipTemplateId) => {
    // Инвалидируем возможный незавершённый экспорт (кнопки на время экспорта disabled, страховка).
    exportRunRef.current += 1;
    exportAbortRef.current = true;
    setPlaying(false);
    setExporting(false);
    setPhase(0);
    setMsg('');
    setTemplateId(nextId);
    setEdit(defaultClipEdit(nextId));
    setSelectedJointKey('ELBOW|flexion_extension');
    setFitNonce((n) => n + 1);
  }, []);

  const updateJoint = useCallback(
    (patch: Partial<ClipJointEdit>) => {
      updateEdit((prev) => {
        const cur = prev.joints.find((j) => j.joint === jointDef.joint && (j.dof ?? '') === jointDef.dof) ?? {
          joint: jointDef.joint,
          dof: jointDef.dof,
          peakDeltaDeg: 0,
          amplitudeScale: 1,
        };
        return { ...prev, joints: upsertJointEdit(prev.joints, { ...cur, ...patch }) };
      });
    },
    [updateEdit, jointDef.joint, jointDef.dof],
  );

  const resetJoint = useCallback(() => {
    updateEdit((prev) => ({
      ...prev,
      joints: prev.joints.filter((j) => !(j.joint === jointDef.joint && (j.dof ?? '') === jointDef.dof)),
    }));
    setMsg('');
  }, [updateEdit, jointDef.joint, jointDef.dof]);

  const resetAll = useCallback(() => {
    setPlaying(false);
    setEdit(defaultClipEdit(templateId));
    setPhase(0);
    setMsg('Клип сброшен к стандартным параметрам.');
  }, [templateId]);

  const applyPreset = useCallback(
    (presetId: string) => {
      setPlaying(false);
      setEdit(applyClipPreset(templateId, presetId, edit));
      setPhase(0);
      setMsg('Пресет применён.');
    },
    [templateId, edit],
  );

  const stepPhase = useCallback((delta: number) => {
    setPlaying(false);
    setPhase((p) => clampNum(p + delta, 0, 100));
  }, []);

  const exportJson = useCallback(async () => {
    const text = buildClipProjectJson(edit, anthropometry);
    const fileName = clipProjectFileName(edit);
    setMsg(`Сохранение проекта ${fileName}…`);
    try {
      const ok = await shareBiomechFile(fileName, text, 'application/json;charset=utf-8');
      if (!mountedRef.current) return;
      setMsg(
        ok
          ? `Проект JSON (${fileName}) сохранён/скачан локально (схема biomechanics.clip.v1).`
          : `Не удалось сохранить ${fileName} — повторите попытку.`,
      );
    } catch {
      if (mountedRef.current) setMsg(`Не удалось сохранить ${fileName} — повторите попытку.`);
    }
  }, [edit, anthropometry]);

  const exportPng = useCallback(async () => {
    if (exporting) return;
    const api = stageApiRef.current;
    if (!api || !api.isReady()) {
      setMsg('3D-сцена недоступна (WebGL) или ещё не готова — PNG-кадр не создан (честный отказ).');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = EXPORT_W;
    canvas.height = EXPORT_H;
    let blob: Blob | null = null;
    try {
      // Рендер сразу 1280×720 (16:9) — без обрезки фигуры на мобильном портретном контейнере.
      api.renderFrame(sample.frame, rootOffsetModel, EXPORT_SIZE);
      const src = api.getCanvas();
      const ctx = canvas.getContext('2d');
      if (!ctx || !src) {
        setMsg('2D-контекст/3D-canvas недоступны — PNG-кадр не создан (честный отказ).');
        return;
      }
      const durationSec = resolved.edit.dynamics.durationSec;
      drawClipExportFrame(
        ctx,
        src,
        EXPORT_W,
        EXPORT_H,
        overlayStateFor(resolved, sample, phase, (phase / 100) * durationSec, durationSec),
      );
      blob = await new Promise<Blob | null>((resolve) => {
        try {
          canvas.toBlob((b) => resolve(b), 'image/png');
        } catch {
          resolve(null);
        }
      });
    } catch {
      blob = null;
    } finally {
      api.resetViewport();
      if (api.isReady()) api.renderFrame(sample.frame, rootOffsetModel);
    }
    if (!blob || blob.size === 0) {
      setMsg('PNG недоступен в этом окружении (canvas.toBlob) — кадр не сохранён.');
      return;
    }
    const fileName = `biomech-clip-${template.slug}-frame.png`;
    try {
      const ok = await shareBiomechFile(fileName, blob, 'image/png');
      if (!mountedRef.current) return;
      setMsg(ok ? `PNG-кадр (${fileName}, 1280×720) сохранён/скачан локально.` : `Не удалось сохранить ${fileName}.`);
    } catch {
      if (mountedRef.current) setMsg(`Не удалось сохранить ${fileName}.`);
    }
  }, [exporting, sample, rootOffsetModel, resolved, phase, template.slug]);

  const exportVideo = useCallback(async () => {
    if (exporting) return;
    const api = stageApiRef.current;
    if (!api || !api.isReady()) {
      setMsg(
        '3D-сцена недоступна (WebGL) или ещё не готова — видео не записано. Нужны WebGL + MediaRecorder + canvas.captureStream; доступен экспорт проекта JSON.',
      );
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setMsg(
        'Видео недоступно в этом WebView (нужен MediaRecorder + canvas.captureStream). Доступен экспорт проекта JSON.',
      );
      return;
    }
    const runId = ++exportRunRef.current;
    const resolvedForExport = resolved;
    const anthropometryForExport = anthropometry;
    const durationSec = resolvedForExport.edit.dynamics.durationSec;
    const durationMs = Math.max(100, Math.round(durationSec * 1000));
    const slug = resolvedForExport.template.slug;
    const zeroSample = simulateClipFrame(resolvedForExport, 0, anthropometryForExport);
    const canvas = document.createElement('canvas');
    canvas.width = EXPORT_W;
    canvas.height = EXPORT_H;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.position = 'fixed';
    canvas.style.left = '-10000px';
    canvas.style.top = '0';
    canvas.style.width = `${EXPORT_W}px`;
    canvas.style.height = `${EXPORT_H}px`;
    canvas.style.pointerEvents = 'none';
    canvas.style.opacity = '0';
    document.body.appendChild(canvas);
    exportAbortRef.current = false;
    setPlaying(false);
    setPhase(0);
    setExporting(true);
    setMsg('Запись видео 1280×720 · 30 FPS локально (MediaRecorder)…');

    const drawFrame = (ctx: CanvasRenderingContext2D, timeMs: number) => {
      if (exportAbortRef.current || exportRunRef.current !== runId) return;
      const live = stageApiRef.current;
      if (!live) return;
      const p = durationMs > 0 ? clampNum((timeMs / durationMs) * 100, 0, 100) : 100;
      const s = simulateClipFrame(resolvedForExport, p, anthropometryForExport);
      // Экспортный рендер 16:9 (1280×720): фигура не обрезается; после записи — resetViewport().
      live.renderFrame(s.frame, [0, s.rootOffsetCm.yCm / 100, s.rootOffsetCm.xCm / 100], EXPORT_SIZE);
      const src = live.getCanvas();
      drawClipExportFrame(
        ctx,
        src,
        EXPORT_W,
        EXPORT_H,
        overlayStateFor(resolvedForExport, s, p, Math.min(timeMs, durationMs) / 1000, durationSec),
      );
    };

    try {
      const res = await recordBurnInVideo(canvas, drawFrame, { durationMs, fps: EXPORT_FPS });
      if (canvas.parentElement) canvas.parentElement.removeChild(canvas);
      if (!mountedRef.current || exportRunRef.current !== runId) return;
      if (!res || !res.blob || res.blob.size === 0) {
        setMsg(
          'Запись видео недоступна или файл пуст (MediaRecorder/captureStream) — честный отказ, файл не подменяется; доступен экспорт проекта JSON.',
        );
        return;
      }
      const ext = res.mime.includes('mp4') ? 'mp4' : 'webm';
      const fileName = `biomech-clip-${slug}.${ext}`;
      const ok = await shareBiomechFile(fileName, res.blob, res.mime || 'video/webm');
      if (!mountedRef.current || exportRunRef.current !== runId) return;
      const mb = (res.blob.size / 1048576).toFixed(2);
      setMsg(
        ok
          ? `Видео ${fileName} сохранено/скачано локально (1280×720 · ${EXPORT_FPS} FPS · ${durationSec.toFixed(1)} с · ${mb} МиБ · ${res.mime}).`
          : `Не удалось сохранить ${fileName} (${mb} МиБ) — повторите попытку.`,
      );
    } catch {
      if (canvas.parentElement) canvas.parentElement.removeChild(canvas);
      if (mountedRef.current && exportRunRef.current === runId) {
        setMsg('Ошибка записи видео — файл не создан (честный отказ).');
      }
    } finally {
      if (canvas.parentElement) canvas.parentElement.removeChild(canvas);
      // Размер сцены возвращаем всегда (даже если запуск устарел/шаблон успели сменить) — resetViewport сам
      // проверяет disposed; состояние UI обновляем только для актуального запуска.
      api.resetViewport();
      if (exportRunRef.current === runId) {
        // Кадр фазы 0 (иначе canvas остаётся на последнем экспортном кадре).
        if (api.isReady()) {
          api.renderFrame(zeroSample.frame, [0, zeroSample.rootOffsetCm.yCm / 100, zeroSample.rootOffsetCm.xCm / 100]);
        }
        if (mountedRef.current) setExporting(false);
      }
    }
  }, [exporting, resolved, anthropometry]);

  const geomNote = geometry
    ? `Модельный ориентир: сгибание ТБС ≈ ${geometry.hipFlexionDeg}°, колено ≈ ${geometry.kneeFlexionDeg}°${
        geometry.reachable ? '' : ' (предельный ориентир 2-звенной модели)'
      }. ${geometry.noteRu}`
    : '';

  return (
    <section className="bce-root" data-testid="biomech-clip-editor" aria-label="Редактор 3D-ролика биомеханики">
      <header className="bce-head">
        <div className="bce-head-main">
          <div className="bce-eyebrow">3D-ролик · редактор клипа</div>
          <h3 className="bce-title">🎬 {template.titleRu}</h3>
          <p className="bce-desc">{template.descriptionRu}</p>
        </div>
        <div className="bce-chips" aria-label="Параметры клипа">
          <span className="bce-chip" data-testid="clip-kpi-duration">
            Длительность: {resolved.edit.dynamics.durationSec.toFixed(1)} с
          </span>
          {resolved.box ? (
            <span className="bce-chip" data-testid="clip-kpi-box">
              Тумба: {resolved.box.heightCm} см
            </span>
          ) : null}
          <span className="bce-chip">35 суставов · 107 пучков</span>
          <span className="bce-chip">PULL-only</span>
        </div>
      </header>

      <div className="bce-templates" role="group" aria-label="Шаблон 3D-клипа">
        {CLIP_TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            data-testid={`clip-template-${t.id}`}
            aria-pressed={t.id === templateId}
            className={`bce-btn ${t.id === templateId ? 'bce-btn--on' : ''}`}
            disabled={exporting}
            onClick={() => changeTemplate(t.id)}
          >
            {t.titleRu}
          </button>
        ))}
      </div>

      <div className="bce-grid">
        <div className="bce-stage-col">
          <div className="bce-stage" data-testid="biomech-clip-3d">
            {!unavailable3d ? (
              <BiomechanicsFullBody3D
                frame={sample.frame}
                view={view}
                zoom={zoom}
                fitNonce={fitNonce}
                selectedBundleId={null}
                selectedJoint={null}
                labels={NO_LABELS}
                showLabels={false}
                showPull={false}
                showCom
                showGrid
                threshold={0}
                active={active && !exporting}
                equipmentBox={boxForStage}
                rootOffset={rootOffsetModel}
                capture
                onSceneReady={(api) => {
                  stageApiRef.current = api;
                }}
                onUnavailable={() => setUnavailable3d(true)}
                badgeText="3D-клип · риг 35 костей / 107 пучков · оборудование: тумба"
                hintText="Перетаскивание — орбита · колесо — масштаб · параметры — в панели"
              />
            ) : (
              <div className="bce-fallback" data-testid="biomech-clip-3d-fallback" role="status">
                <strong>3D-сцена недоступна (нет WebGL)</strong>
                <span>
                  Параметры, метрики, превью фаз и экспорт проекта JSON работают; экспорт видео/PNG требует WebGL и
                  MediaRecorder (canvas.captureStream).
                </span>
              </div>
            )}
            <div className="bce-stage-tag" aria-hidden="true">
              {Math.round(phase)}% · {sample.frame.phaseLabel}
            </div>
          </div>

          <div className="bce-transport" role="group" aria-label="Таймлайн клипа">
            <button
              type="button"
              className="bce-btn bce-btn--on"
              data-testid="clip-play"
              aria-pressed={playing}
              disabled={reduceMotion || exporting}
              onClick={() => setPlaying((p) => !p)}
            >
              {playing ? '⏸ Пауза' : '▶ Play'}
            </button>
            <button
              type="button"
              className="bce-btn"
              data-testid="clip-step-back"
              disabled={exporting}
              onClick={() => stepPhase(-2)}
            >
              −2%
            </button>
            <button
              type="button"
              className="bce-btn"
              data-testid="clip-step-forward"
              disabled={exporting}
              onClick={() => stepPhase(2)}
            >
              +2%
            </button>
            <button
              type="button"
              className="bce-btn"
              data-testid="clip-speed"
              disabled={exporting}
              onClick={() => setSpeed((s) => (s === 0.5 ? 1 : 0.5))}
            >
              Скорость {speed}×
            </button>
            <span className="bce-live" data-testid="clip-phase-status" role="status" aria-live="polite">
              {Math.round(phase)}% · {sample.frame.phaseLabel}
            </span>
          </div>
          <label className="bce-label" htmlFor="clip-phase">
            Фаза клипа, %: <b>{Math.round(phase)}</b>
            {reduceMotion ? <span className="bce-note-inline"> · reduced-motion: автоплей отключён</span> : null}
          </label>
          <input
            id="clip-phase"
            data-testid="clip-phase"
            className="bce-range"
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(phase)}
            disabled={exporting}
            aria-label="Фаза клипа, процент"
            onChange={(e) => {
              setPlaying(false);
              setPhase(Number(e.target.value));
            }}
          />
          <div className="bce-phase-chips" role="group" aria-label="Фазы клипа">
            {phases.map((p, i) => (
              <button
                key={`${p.id ?? 'phase'}-${p.phasePct}`}
                type="button"
                className={`bce-btn bce-btn--sm ${Math.round(phase) === p.phasePct ? 'bce-btn--on' : ''}`}
                data-testid={`clip-phase-btn-${i}`}
                aria-pressed={Math.round(phase) === p.phasePct}
                disabled={exporting}
                onClick={() => {
                  setPlaying(false);
                  setPhase(p.phasePct);
                }}
              >
                {p.labelRu}
              </button>
            ))}
          </div>

          <div className="bce-view-row" role="group" aria-label="Камера и сцена">
            {(
              [
                ['oblique', '3/4'],
                ['side', 'Сбоку'],
                ['front', 'Спереди'],
              ] as Array<['oblique' | 'side' | 'front', string]>
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                className={`bce-btn bce-btn--sm ${view === v ? 'bce-btn--on' : ''}`}
                data-testid={`clip-view-${v}`}
                aria-pressed={view === v}
                disabled={exporting}
                onClick={() => setView(v)}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className="bce-btn bce-btn--sm"
              data-testid="clip-zoom-out"
              aria-label="Уменьшить масштаб"
              disabled={exporting}
              onClick={() => setZoom((z) => clampNum(z - 0.15, 0.6, 2.4))}
            >
              −
            </button>
            <button
              type="button"
              className="bce-btn bce-btn--sm"
              data-testid="clip-zoom-in"
              aria-label="Увеличить масштаб"
              disabled={exporting}
              onClick={() => setZoom((z) => clampNum(z + 0.15, 0.6, 2.4))}
            >
              +
            </button>
            <button
              type="button"
              className="bce-btn bce-btn--sm"
              data-testid="clip-zoom-fit"
              disabled={exporting}
              onClick={() => {
                setZoom(1);
                setFitNonce((n) => n + 1);
              }}
            >
              Fit
            </button>
          </div>

          <ul className="bce-hud-list" data-testid="clip-hud" aria-label="Текущие углы и параметры">
            {hudRows.map((r) => (
              <li key={r.key} data-testid={`clip-hud-${r.key}`}>
                <span>{r.labelRu}</span>
                <b>{r.valueRu}</b>
              </li>
            ))}
          </ul>
        </div>

        <div className="bce-controls">
          {template.hasBox ? (
            <div className="bce-card" data-testid="clip-card-equipment">
              <div className="bce-card-title">Тумба (оборудование)</div>
              <label className="bce-label" htmlFor="clip-box-height">
                Высота тумбы, см: <b data-testid="clip-box-height-value">{edit.equipment.heightCm}</b>
              </label>
              <input
                id="clip-box-height"
                data-testid="clip-box-height"
                className="bce-range"
                type="range"
                min={CLIP_LIMITS.boxHeightCm.min}
                max={CLIP_LIMITS.boxHeightCm.max}
                step={1}
                value={edit.equipment.heightCm}
                disabled={exporting}
                aria-label="Высота тумбы, см"
                onChange={(e) =>
                  updateEdit((prev) => ({
                    ...prev,
                    equipment: { ...prev.equipment, heightCm: Number(e.target.value) },
                  }))
                }
              />
              <label className="bce-label" htmlFor="clip-box-depth">
                Глубина тумбы, см: <b>{edit.equipment.depthCm}</b>
              </label>
              <input
                id="clip-box-depth"
                data-testid="clip-box-depth"
                className="bce-range"
                type="range"
                min={CLIP_LIMITS.boxDepthCm.min}
                max={CLIP_LIMITS.boxDepthCm.max}
                step={1}
                value={edit.equipment.depthCm}
                disabled={exporting}
                aria-label="Глубина тумбы, см"
                onChange={(e) =>
                  updateEdit((prev) => ({
                    ...prev,
                    equipment: { ...prev.equipment, depthCm: Number(e.target.value) },
                  }))
                }
              />
              <div className="bce-note" data-testid="clip-geometry-note">
                {geomNote}
              </div>
            </div>
          ) : null}

          <div className="bce-card" data-testid="clip-card-joints">
            <div className="bce-card-title">Сустав и угол</div>
            <div className="bce-joint-btns" role="group" aria-label="Выбор сустава">
              {template.editableJoints.map((d, i) => (
                <button
                  key={jointKeyOf(d.joint, d.dof)}
                  type="button"
                  className={`bce-btn bce-btn--sm ${
                    jointKeyOf(d.joint, d.dof) === jointKeyOf(jointDef.joint, jointDef.dof) ? 'bce-btn--on' : ''
                  }`}
                  data-testid={`clip-joint-btn-${i}`}
                  aria-pressed={jointKeyOf(d.joint, d.dof) === jointKeyOf(jointDef.joint, jointDef.dof)}
                  disabled={exporting}
                  onClick={() => setSelectedJointKey(jointKeyOf(d.joint, d.dof))}
                >
                  {d.labelRu}
                </button>
              ))}
            </div>
            <label className="bce-label" htmlFor="clip-joint-peak">
              Смещение пика угла, ° (+ увеличивает угол):{' '}
              <b data-testid="clip-joint-peak-value">{jointEdit.peakDeltaDeg}</b>
            </label>
            <input
              id="clip-joint-peak"
              data-testid="clip-joint-peak"
              className="bce-range"
              type="range"
              min={CLIP_LIMITS.peakDeltaDeg.min}
              max={CLIP_LIMITS.peakDeltaDeg.max}
              step={1}
              value={jointEdit.peakDeltaDeg}
              disabled={exporting}
              aria-label="Смещение пика угла, градусы"
              onChange={(e) => updateJoint({ peakDeltaDeg: Number(e.target.value) })}
            />
            <label className="bce-label" htmlFor="clip-joint-amplitude">
              Амплитуда кривой, %:{' '}
              <b data-testid="clip-joint-amplitude-value">{Math.round(jointEdit.amplitudeScale * 100)}%</b>
            </label>
            <input
              id="clip-joint-amplitude"
              data-testid="clip-joint-amplitude"
              className="bce-range"
              type="range"
              min={Math.round(CLIP_LIMITS.amplitudeScale.min * 100)}
              max={Math.round(CLIP_LIMITS.amplitudeScale.max * 100)}
              step={1}
              value={Math.round(jointEdit.amplitudeScale * 100)}
              disabled={exporting}
              aria-label="Амплитуда кривой сустава, процент"
              onChange={(e) => updateJoint({ amplitudeScale: Number(e.target.value) / 100 })}
            />
            <div className="bce-row">
              <button
                type="button"
                className="bce-btn bce-btn--sm"
                data-testid="clip-joint-reset"
                disabled={exporting}
                onClick={resetJoint}
              >
                Сбросить сустав
              </button>
              <button
                type="button"
                className="bce-btn bce-btn--sm"
                data-testid="clip-reset-all"
                disabled={exporting}
                onClick={resetAll}
              >
                Сбросить всё
              </button>
            </div>
          </div>

          <div className="bce-card" data-testid="clip-card-dynamics">
            <div className="bce-card-title">Динамика и траектория</div>
            <label className="bce-label" htmlFor="clip-duration">
              Длительность, с: <b data-testid="clip-duration-value">{edit.dynamics.durationSec.toFixed(1)}</b>
            </label>
            <input
              id="clip-duration"
              data-testid="clip-duration"
              className="bce-range"
              type="range"
              min={CLIP_LIMITS.durationSec.min}
              max={CLIP_LIMITS.durationSec.max}
              step={0.1}
              value={edit.dynamics.durationSec}
              disabled={exporting}
              aria-label="Длительность клипа, секунды"
              onChange={(e) =>
                updateEdit((prev) => ({
                  ...prev,
                  dynamics: { ...prev.dynamics, durationSec: Number(e.target.value) },
                }))
              }
            />
            <label className="bce-label" htmlFor="clip-hold">
              Пауза на пике, с: <b data-testid="clip-hold-value">{edit.dynamics.holdPeakSec.toFixed(2)}</b>
            </label>
            <input
              id="clip-hold"
              data-testid="clip-hold"
              className="bce-range"
              type="range"
              min={CLIP_LIMITS.holdPeakSec.min}
              max={holdMaxSec}
              step={0.05}
              value={Math.min(edit.dynamics.holdPeakSec, holdMaxSec)}
              disabled={exporting}
              aria-label="Пауза на пиковой фазе, секунды"
              onChange={(e) =>
                updateEdit((prev) => ({
                  ...prev,
                  dynamics: { ...prev.dynamics, holdPeakSec: Number(e.target.value) },
                }))
              }
            />
            <label className="bce-label" htmlFor="clip-trajectory-forward">
              Траектория таза вперёд, см: <b data-testid="clip-trajectory-value">{edit.trajectory.forwardCm}</b>
            </label>
            <input
              id="clip-trajectory-forward"
              data-testid="clip-trajectory-forward"
              className="bce-range"
              type="range"
              min={CLIP_LIMITS.trajectoryForwardCm.min}
              max={CLIP_LIMITS.trajectoryForwardCm.max}
              step={1}
              value={edit.trajectory.forwardCm}
              disabled={exporting}
              aria-label="Перенос таза вперёд, см"
              onChange={(e) =>
                updateEdit((prev) => ({
                  ...prev,
                  trajectory: { ...prev.trajectory, forwardCm: Number(e.target.value) },
                }))
              }
            />
            {template.hasBox ? (
              <>
                <label className="bce-label" htmlFor="clip-trajectory-rise">
                  Подъём таза, % от высоты тумбы:{' '}
                  <b data-testid="clip-rise-value">{Math.round(edit.trajectory.riseFactor * 100)}%</b>
                </label>
                <input
                  id="clip-trajectory-rise"
                  data-testid="clip-trajectory-rise"
                  className="bce-range"
                  type="range"
                  min={0}
                  max={120}
                  step={5}
                  value={Math.round(edit.trajectory.riseFactor * 100)}
                  disabled={exporting}
                  aria-label="Подъём таза, процент от высоты тумбы"
                  onChange={(e) =>
                    updateEdit((prev) => ({
                      ...prev,
                      trajectory: { ...prev.trajectory, riseFactor: Number(e.target.value) / 100 },
                    }))
                  }
                />
              </>
            ) : null}
          </div>

          <div className="bce-card" data-testid="clip-card-presets">
            <div className="bce-card-title">Пресеты</div>
            <div className="bce-presets" role="group" aria-label="Пресеты клипа">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="bce-btn bce-btn--sm"
                  data-testid={`clip-preset-${p.id}`}
                  disabled={exporting}
                  onClick={() => applyPreset(p.id)}
                >
                  {p.labelRu}
                </button>
              ))}
            </div>
          </div>

          <div className="bce-card" data-testid="clip-card-export">
            <div className="bce-card-title">Экспорт (локально, без сети)</div>
            <div className="bce-row">
              <button
                type="button"
                className="bce-btn bce-btn--primary"
                data-testid="clip-export-video"
                disabled={exporting}
                onClick={() => void exportVideo()}
              >
                {exporting ? '⏳ Запись видео…' : '🎬 Видео 1280×720 · 30 FPS'}
              </button>
              <button
                type="button"
                className="bce-btn bce-btn--sm"
                data-testid="clip-export-png"
                disabled={exporting}
                onClick={() => void exportPng()}
              >
                🖼 PNG-кадр
              </button>
              <button
                type="button"
                className="bce-btn bce-btn--sm"
                data-testid="clip-export-json"
                disabled={exporting}
                onClick={() => void exportJson()}
              >
                📦 Проект JSON
              </button>
            </div>
            <div className="bce-note" data-testid="clip-export-msg" role="status" aria-live="polite">
              {msg ||
                'Видео: canvas.captureStream + MediaRecorder (mp4/webm — что поддержит WebView); файлы сохраняются на устройстве.'}
            </div>
          </div>

          <div className="bce-card" data-testid="clip-card-summary">
            <div className="bce-card-title">Сводка модели</div>
            <div className="bce-kpis">
              <span data-testid="clip-summary-duration">Длительность: {summary.durationSec.toFixed(1)} с</span>
              {summary.boxHeightCm !== null ? (
                <span data-testid="clip-summary-box">Тумба: {summary.boxHeightCm} см</span>
              ) : null}
              <span data-testid="clip-summary-forward">Таз вперёд: {summary.trajectoryForwardCm} см</span>
              <span data-testid="clip-summary-rise">Таз вверх: {summary.trajectoryRiseCm} см</span>
              <span data-testid="clip-summary-path">Путь таза: {summary.trajectoryPathLengthCm} см</span>
            </div>
            <ul className="bce-ranges" data-testid="clip-summary-ranges">
              {summary.jointRanges.map((r) => (
                <li key={`${r.joint}|${r.dof}`}>
                  {r.labelRu}: {r.minDeg}°…{r.maxDeg}° (ROM {r.romDeg}°)
                  {r.sideSpreadMaxDeg !== null && r.sideSpreadMaxDeg > 0 ? ` · L/R до ${r.sideSpreadMaxDeg}°` : ''}
                </li>
              ))}
            </ul>
            {resolved.warnings.length > 0 ? (
              <ul className="bce-warnings" data-testid="clip-warnings">
                {resolved.warnings.map((w, i) => (
                  <li key={`${i}-${w}`}>{w}</li>
                ))}
              </ul>
            ) : null}
            <div className="bce-note" data-testid="clip-model-note">
              {summary.modelNoteRu}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
