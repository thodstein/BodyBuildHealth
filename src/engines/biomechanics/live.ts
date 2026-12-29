/**
 * live.ts — Live VBT & Audio Biofeedback / Thermal & Live Power Guard (ТЗ 5.6, DoD-10),
 * а также двухпроекционная сессия Side + Front (360° отчёт).
 */
import type { CvAnalysisResult } from './cv-pipeline';
import { planeValidityMatrix } from './cv-pipeline';
import { OneEuroFilter } from './filters';
import { nativeSpeak } from '../../core/speech-native';

export type ThermalStatusLevel = 'NONE' | 'LIGHT' | 'MODERATE' | 'SEVERE' | 'CRITICAL' | 'SHUTDOWN';

export interface LiveGuardInput {
  thermalStatus?: ThermalStatusLevel;
  /** Активна живая съёмка с камеры. */
  cameraActive: boolean;
  batteryPct?: number;
  charging?: boolean;
}

export interface LiveGuardState {
  /** Частота инференса Pose Landmarker в live-режиме (30 → 20 FPS при нагреве). */
  inferenceFps: number;
  /** 3D-рендеринг Filament/Three активен (в live-съёмке приостанавливается). */
  render3dActive: boolean;
  /** Лёгкий 2D HUD поверх видеопотока CameraX. */
  lightweightHud: boolean;
  audioFeedbackEnabled: boolean;
  throttled: boolean;
  reason: string;
}

/** Thermal & Live Power Guard: пауза тяжёлой 3D-сцены в live-режиме и троттлинг 30→20 FPS. */
export function liveGuardState(input: LiveGuardInput): LiveGuardState {
  const status = input.thermalStatus ?? 'NONE';
  const hot = status === 'MODERATE' || status === 'SEVERE' || status === 'CRITICAL' || status === 'SHUTDOWN';
  const critical = status === 'SEVERE' || status === 'CRITICAL' || status === 'SHUTDOWN';
  const lowBattery = (input.batteryPct ?? 100) < 15 && !input.charging;
  let fps = 30;
  let reason = 'Норма: инференс 30 FPS, полный live-конвейер.';
  if (hot) {
    fps = 20;
    reason = `Тепловой троттлинг (${status}): инференс снижен 30 → 20 FPS, интерполяция по PTS сохранена.`;
  }
  if (critical) {
    fps = 15;
    reason = `Критический нагрев (${status}): инференс ограничен 15 FPS, 3D-сцена отключена.`;
  }
  if (lowBattery) {
    fps = Math.min(fps, 20);
    reason += ' Низкий заряд (<15%): частота ограничена 20 FPS.';
  }
  return {
    inferenceFps: fps,
    render3dActive: input.cameraActive ? false : !critical,
    lightweightHud: input.cameraActive,
    audioFeedbackEnabled: input.cameraActive && status !== 'SHUTDOWN',
    throttled: fps < 30,
    reason,
  };
}

export interface LiveRepCue {
  repIndex: number;
  mcvMps: number;
  velocityLossPct: number;
  /** Текст для синтеза речи: «0.64…» / «0.49 — стоп!». */
  spoken: string;
  stopSignal: boolean;
  beep: boolean;
}

export interface LiveCuePlan {
  cues: LiveRepCue[];
  stopAtRep: number | null;
  summary: string;
}

/** Планирование голосовой озвучки концентрической скорости и отсечки по Velocity Loss. */
export function buildLiveVbtCues(
  reps: Array<{ mcvMps: number }>,
  opts?: { targetVelocityLossPct?: number },
): LiveCuePlan {
  const targetVl = opts?.targetVelocityLossPct ?? 20;
  if (!reps.length) return { cues: [], stopAtRep: null, summary: 'Нет повторений для озвучки.' };
  const first = Math.max(0.01, reps[0].mcvMps);
  const cues: LiveRepCue[] = [];
  let stopAtRep: number | null = null;
  reps.forEach((r, i) => {
    const vl = Math.max(0, ((first - r.mcvMps) / first) * 100);
    const stop = vl >= targetVl && i > 0;
    if (stop && stopAtRep == null) stopAtRep = i;
    const rounded = r.mcvMps.toFixed(2);
    cues.push({
      repIndex: i,
      mcvMps: Math.round(r.mcvMps * 100) / 100,
      velocityLossPct: Math.round(vl * 10) / 10,
      spoken: stop ? `${rounded} — стоп!` : `${rounded}…`,
      stopSignal: stop,
      beep: i === 0 || stop,
    });
  });
  return {
    cues,
    stopAtRep,
    summary:
      stopAtRep != null
        ? `Отсечка по Velocity Loss ${targetVl}% на повторе ${stopAtRep + 1}`
        : 'Целевой порог Velocity Loss не достигнут — продолжай подход',
  };
}

/** Метроном темпа эксцентрической фазы (профиль ББ): моменты звуковых тиков, мс. */
export function planMetronomeCues(
  eccentricTargetSec: number,
  totalSec: number,
  opts?: { pauseSec?: number },
): number[] {
  const ecc = Math.max(0.5, eccentricTargetSec);
  const pause = opts?.pauseSec ?? 0.5;
  const out: number[] = [];
  const stepMs = 1000;
  const cycle = ecc + pause;
  for (let t = 0; t <= totalSec * 1000; t += stepMs) {
    const inCycle = (t / 1000) % cycle;
    if (inCycle < ecc) out.push(Math.round(t));
  }
  return out;
}

/** Звуковой сигнал подтверждения нормативной глубины приседа (ПЛ). */
export function depthFeedbackCue(
  depthReached: boolean,
  timestampMs: number,
): { beep: boolean; frequencyHz: number; timestampMs: number; label: string } {
  return {
    beep: depthReached,
    frequencyHz: depthReached ? 880 : 220,
    timestampMs,
    label: depthReached ? 'Глубина норматива достигнута' : 'Глубже',
  };
}

/**
 * Озвучка очереди реплик: в APK — через нативный мост HeSpeech (speechSynthesis в WebView
 * часто отсутствует/молчит), в браузере — Web Speech API как fallback.
 * `opts.lang` — язык озвучки (по умолчанию `ru-RU` — прежнее поведение).
 */
export function speakCueQueue(texts: string[], opts?: { lang?: string }): boolean {
  const list = texts.map((t) => String(t ?? '').trim()).filter(Boolean);
  if (!list.length) return false;
  const lang = opts?.lang ?? 'ru-RU';
  const speakWeb = (): boolean => {
    try {
      if (
        typeof window === 'undefined' ||
        !('speechSynthesis' in window) ||
        typeof SpeechSynthesisUtterance === 'undefined'
      )
        return false;
      for (const text of list) {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang;
        u.rate = 1.05;
        window.speechSynthesis.speak(u);
      }
      return true;
    } catch {
      return false;
    }
  };
  try {
    // Намеренно не блокируем live-цикл: NPU/аудио-очередь асинхронна; при отказе натива — web-fallback.
    void nativeSpeak(list.join('. '), { lang, rate: 1.05 })
      .then((ok) => {
        if (!ok) speakWeb();
      })
      .catch(() => {
        speakWeb();
      });
    return true;
  } catch {
    return speakWeb();
  }
}

export interface LiveTrackerSample {
  tMs: number;
  xCm: number;
  yCm: number;
}

export interface LiveRepRecord {
  repIndex: number;
  startMs: number;
  bottomMs: number;
  endMs: number;
  mcvMps: number;
  romCm: number;
  pauseMs: number;
  velocityLossPct: number;
}

export interface LiveTrackerUpdate {
  /** Отфильтрованная вертикальная скорость, м/с (вверх +). */
  vyMps: number;
  phase: 'IDLE' | 'DESCENDING' | 'ASCENDING';
  /** Заполняется в момент завершения повтора. */
  rep?: LiveRepRecord;
  cue?: LiveRepCue;
  velocityLossPct: number;
  stop: boolean;
  repCount: number;
}

const THERMAL_ORDER: Record<ThermalStatusLevel, number> = {
  NONE: 0,
  LIGHT: 1,
  MODERATE: 2,
  SEVERE: 3,
  CRITICAL: 4,
  SHUTDOWN: 5,
};

/** Берёт более горячий статус из нативного PowerManager и латентностной эвристики. */
export function mergeThermalStatus(a: ThermalStatusLevel, b: ThermalStatusLevel): ThermalStatusLevel {
  return THERMAL_ORDER[a] >= THERMAL_ORDER[b] ? a : b;
}

/**
 * Heuristic thermal status из времени инференса (в WebView нет PowerManager.thermalStatus):
 * рост EMA латентности относительно базовой → MODERATE/SEVERE → живой guard снижает FPS.
 */
export function thermalStatusFromLatency(baselineMs: number, emaMs: number): ThermalStatusLevel {
  if (!(baselineMs > 0) || !(emaMs > 0)) return 'NONE';
  if (emaMs > Math.max(70, baselineMs * 2.0)) return 'SEVERE';
  if (emaMs > Math.max(45, baselineMs * 1.45)) return 'MODERATE';
  return 'NONE';
}

/**
 * Инкрементальный трекер живого подхода (Live VBT): получает координаты грифа/запястий
 * в см с аппаратными метками времени кадров, сегментирует повторения по развороту
 * вертикальной скорости, считает MCV/ROM/паузу и выдаёт озвучку/стоп-сигнал.
 */
export class LiveVbtTracker {
  private fx: OneEuroFilter;
  private fy: OneEuroFilter;
  private hist: Array<{ tSec: number; yCm: number; xCm: number }> = [];
  private phase: 'IDLE' | 'DESCENDING' | 'ASCENDING' = 'IDLE';
  private startTimeMs = 0;
  private bottomTimeMs = 0;
  private bottomY = 0;
  private startY = 0;
  private ascendStartMs = 0;
  private ascendStartY = 0;
  private ascendPeakVy = 0;
  private peakY = 0;
  private pauseAccum = 0;
  private lastTMs = 0;
  private reps: LiveRepRecord[] = [];
  private stopFlag = false;

  constructor(
    private readonly opts: { targetVelocityLossPct?: number; minVelocityMps?: number; minRepDurationMs?: number } = {},
  ) {
    this.fx = new OneEuroFilter({ minCutoff: 1.2, beta: 0.02, dCutoff: 1.0 });
    this.fy = new OneEuroFilter({ minCutoff: 1.2, beta: 0.02, dCutoff: 1.0 });
  }

  push(sample: LiveTrackerSample): LiveTrackerUpdate {
    const tSec = sample.tMs / 1000;
    const x = this.fx.filter(sample.xCm, tSec);
    const y = this.fy.filter(sample.yCm, tSec);
    this.hist.push({ tSec, xCm: x, yCm: y });
    while (this.hist.length > 16) this.hist.shift();
    let vy = 0;
    if (this.hist.length >= 2) {
      const cur = this.hist[this.hist.length - 1];
      let back = this.hist[0];
      for (let i = this.hist.length - 2; i >= 0; i--) {
        back = this.hist[i];
        if (cur.tSec - back.tSec >= 0.12) break;
      }
      const dt = cur.tSec - back.tSec;
      if (dt > 1e-3) vy = (cur.yCm - back.yCm) / 100 / dt;
    }
    const minV = this.opts.minVelocityMps ?? 0.06;
    const dtMs = this.lastTMs > 0 ? Math.max(0, sample.tMs - this.lastTMs) : 33;
    let rep: LiveRepRecord | undefined;
    let cue: LiveRepCue | undefined;

    if (this.phase === 'IDLE') {
      if (vy < -minV) {
        this.phase = 'DESCENDING';
        this.startTimeMs = sample.tMs;
        this.startY = y;
        this.bottomY = y;
        this.bottomTimeMs = sample.tMs;
        this.pauseAccum = 0;
      } else if (vy > minV) {
        // Движение вверх сразу из нижней точки (становая/жим с пола).
        this.phase = 'ASCENDING';
        this.startTimeMs = sample.tMs;
        this.startY = y;
        this.bottomY = y;
        this.bottomTimeMs = sample.tMs;
        this.ascendStartMs = sample.tMs;
        this.ascendStartY = y;
        this.peakY = y;
        this.ascendPeakVy = Math.max(0, vy);
        this.pauseAccum = 0;
      }
    } else if (this.phase === 'DESCENDING') {
      if (y < this.bottomY) {
        this.bottomY = y;
        this.bottomTimeMs = sample.tMs;
      }
      if (Math.abs(vy) <= minV) this.pauseAccum += dtMs;
      if (vy > minV) {
        this.phase = 'ASCENDING';
        this.ascendStartMs = this.bottomTimeMs;
        this.ascendStartY = this.bottomY;
        this.peakY = y;
        this.ascendPeakVy = Math.max(0, vy);
      }
    } else if (this.phase === 'ASCENDING') {
      if (y > this.peakY) this.peakY = y;
      if (vy > this.ascendPeakVy) this.ascendPeakVy = vy;
      // Конец концентрической фазы: скорость затухает у верхней точки (<= 0.025 м/с)
      // или резко падает ниже 20% пиковой после минимальной длительности подъёма.
      const elapsedAsc = sample.tMs - this.ascendStartMs;
      const fadedAtTop = this.ascendPeakVy > 0.15 && vy <= this.ascendPeakVy * 0.2;
      if ((vy <= 0.025 || fadedAtTop) && elapsedAsc >= (this.opts.minRepDurationMs ?? 120)) {
        const concMs = Math.max(1, sample.tMs - this.ascendStartMs);
        const dispM = Math.max(0, (this.peakY - this.ascendStartY) / 100);
        if (concMs >= (this.opts.minRepDurationMs ?? 120) && dispM > 0.02) {
          const mcv = dispM / (concMs / 1000);
          const rec: LiveRepRecord = {
            repIndex: this.reps.length,
            startMs: Math.round(this.startTimeMs),
            bottomMs: Math.round(this.bottomTimeMs),
            endMs: Math.round(sample.tMs),
            mcvMps: Math.round(mcv * 100) / 100,
            romCm: Math.round((this.peakY - this.bottomY) * 10) / 10,
            pauseMs: Math.round(this.pauseAccum),
            velocityLossPct: 0,
          };
          this.reps.push(rec);
          const first = Math.max(0.01, this.reps[0].mcvMps);
          rec.velocityLossPct = Math.round(Math.max(0, ((first - mcv) / first) * 1000) / 10);
          const plan = buildLiveVbtCues(
            this.reps.map((r) => ({ mcvMps: r.mcvMps })),
            { targetVelocityLossPct: this.opts.targetVelocityLossPct ?? 20 },
          );
          cue = plan.cues[plan.cues.length - 1];
          this.stopFlag = plan.stopAtRep != null;
          rep = rec;
        }
        this.phase = 'IDLE';
        this.ascendPeakVy = 0;
        if (vy < -minV) {
          this.phase = 'DESCENDING';
          this.startTimeMs = sample.tMs;
          this.startY = y;
          this.bottomY = y;
          this.bottomTimeMs = sample.tMs;
          this.pauseAccum = 0;
        }
      }
    }
    this.lastTMs = sample.tMs;
    const first = this.reps[0]?.mcvMps ?? 0;
    const last = this.reps[this.reps.length - 1]?.mcvMps ?? 0;
    const vl = this.reps.length > 1 && first > 0 ? Math.max(0, ((first - last) / first) * 100) : 0;
    return {
      vyMps: Math.round(vy * 100) / 100,
      phase: this.phase,
      rep,
      cue,
      velocityLossPct: Math.round(vl * 10) / 10,
      stop: this.stopFlag,
      repCount: this.reps.length,
    };
  }

  getReps(): LiveRepRecord[] {
    return [...this.reps];
  }

  getCuePlan(): LiveCuePlan {
    return buildLiveVbtCues(
      this.reps.map((r) => ({ mcvMps: r.mcvMps })),
      { targetVelocityLossPct: this.opts.targetVelocityLossPct ?? 20 },
    );
  }

  reset(): void {
    this.fx = new OneEuroFilter({ minCutoff: 1.2, beta: 0.02, dCutoff: 1.0 });
    this.fy = new OneEuroFilter({ minCutoff: 1.2, beta: 0.02, dCutoff: 1.0 });
    this.hist = [];
    this.phase = 'IDLE';
    this.lastTMs = 0;
    this.reps = [];
    this.stopFlag = false;
  }
}

export interface DualProjectionResult {
  validity: Record<string, 'VALID' | 'N/A' | 'LOW_PRECISION'>;
  defects: CvAnalysisResult['defects'];
  combinedScore: number;
  summary: string;
  side: CvAnalysisResult;
  front: CvAnalysisResult;
}

// ── Соревновательные аудио-команды ПЛ (ТЗ §10) ─────────────────────────────

export type PlCompetitionCommand = 'Start' | 'Squat' | 'Press' | 'Rack' | 'Down';

export type PlCompetitionPhase =
  'SETUP' | 'UNRACK' | 'HOLD_START' | 'DESCENDING' | 'BOTTOM' | 'PAUSE' | 'ASCENDING' | 'LOCKOUT' | 'RACK' | 'DONE';

export interface PlCompetitionRepState {
  /** Текущий PTS кадра (мс). */
  tMs?: number;
  /** Зафиксирована ли неподвижность снаряда/атлета. */
  barStill?: boolean;
  /** Накопленная пауза на груди (жим лёжа), мс. */
  pauseMs?: number;
  /** Требуемая пауза на груди (IPF = 500 мс). */
  minBenchPauseMs?: number;
  /** Достигнут ли полный локаут в верхней точке. */
  lockoutReached?: boolean;
  /** Вертикальная скорость грифа, м/с (для определения стабильности). */
  barVyMps?: number;
  /** Язык озвучиваемого текста ('en' — Start/Squat/Press/Rack/Down; 'ru' — перевод). */
  locale?: 'ru' | 'en';
  /** Уже выданные команды текущего повтора (не дублируются). */
  emitted?: ReadonlyArray<PlCompetitionCommand>;
}

export interface PlTimedAudioCommand {
  command: PlCompetitionCommand;
  spoken: string;
  atMs: number;
  delayMs: number;
  beepHz: number;
  reasonRu: string;
  reasonEn: string;
}

export type PlCompetitionLift = 'squat' | 'bench' | 'deadlift' | 'other';

export interface PlCompetitionCommandPlan {
  lift: PlCompetitionLift;
  phase: PlCompetitionPhase;
  commands: PlTimedAudioCommand[];
  /** Готовая очередь строк для `speakCueQueue(plan.speakQueue)`. */
  speakQueue: string[];
  nextExpected: PlCompetitionCommand | null;
}

function classifyPlLiftFromSlug(exerciseSlug: string): PlCompetitionLift {
  const s = String(exerciseSlug ?? '').toLowerCase();
  if (!s) return 'other';
  if (
    /(overhead|ohp|push.?press|shoulder.?press|military.?press|leg.?press|snatch|clean|jerk|curl|row|dip|pull.?up|pulldown|lateral.?raise|leg.?ext|leg.?curl)/.test(
      s,
    )
  ) {
    return 'other';
  }
  if (/(bench|chest.?press|board.?press|floor.?press)/.test(s)) return 'bench';
  if (/(deadlift|rdl|block.?pull|deficit.?pull|sumo)/.test(s)) return 'deadlift';
  if (/squat/.test(s)) return 'squat';
  return 'other';
}

const PL_SPOKEN_RU: Record<PlCompetitionCommand, string> = {
  Start: 'Старт!',
  Squat: 'Присед!',
  Press: 'Жим!',
  Rack: 'Стойки!',
  Down: 'Вниз!',
};

/**
 * Детерминированный планировщик соревновательных аудио-команд ПЛ (IPF/WRPF, ТЗ §10):
 * выдаёт таймированные команды (`Start` / `Squat` / `Press` / `Rack` / `Down`),
 * готовые для передачи в `speakCueQueue(plan.speakQueue, { lang })`.
 */
export function planPlCompetitionCommands(
  exerciseSlug: string,
  phase: PlCompetitionPhase,
  repState: PlCompetitionRepState = {},
): PlCompetitionCommandPlan {
  const lift = classifyPlLiftFromSlug(exerciseSlug);
  const tMs = typeof repState.tMs === 'number' && Number.isFinite(repState.tMs) ? Math.max(0, repState.tMs) : 0;
  const vyAbs =
    typeof repState.barVyMps === 'number' && Number.isFinite(repState.barVyMps) ? Math.abs(repState.barVyMps) : 0;
  const isStill = repState.barStill !== undefined ? repState.barStill : vyAbs <= 0.03;
  const pauseMs =
    typeof repState.pauseMs === 'number' && Number.isFinite(repState.pauseMs) ? Math.max(0, repState.pauseMs) : 0;
  const minPause =
    typeof repState.minBenchPauseMs === 'number' && Number.isFinite(repState.minBenchPauseMs)
      ? Math.max(100, repState.minBenchPauseMs)
      : 500;
  const lockout = repState.lockoutReached !== false;
  const locale = repState.locale === 'ru' ? 'ru' : 'en';
  const emitted = new Set<PlCompetitionCommand>(Array.isArray(repState.emitted) ? repState.emitted : []);

  const commands: PlTimedAudioCommand[] = [];
  const push = (command: PlCompetitionCommand, delayMs: number, beepHz: number, reasonRu: string, reasonEn: string) => {
    if (emitted.has(command)) return;
    const d = Math.max(0, Math.round(delayMs));
    commands.push({
      command,
      spoken: locale === 'ru' ? PL_SPOKEN_RU[command] : command,
      atMs: Math.round(tMs + d),
      delayMs: d,
      beepHz,
      reasonRu,
      reasonEn,
    });
  };

  let nextExpected: PlCompetitionCommand | null = null;
  if (lift === 'squat') {
    if (phase === 'SETUP' || phase === 'UNRACK' || phase === 'HOLD_START') {
      push(
        'Squat',
        isStill ? 0 : 300,
        660,
        isStill ? 'Стойка зафиксирована — команда «Присед»' : 'Ожидание стабилизации стойки перед командой «Присед»',
        isStill ? 'Set stance confirmed — Squat command' : 'Waiting for stillness before Squat command',
      );
      nextExpected = emitted.has('Squat') ? 'Rack' : 'Squat';
    } else if (phase === 'DESCENDING' || phase === 'BOTTOM' || phase === 'PAUSE' || phase === 'ASCENDING') {
      nextExpected = 'Rack';
    } else if (phase === 'LOCKOUT' || phase === 'RACK') {
      if (lockout) {
        push(
          'Rack',
          isStill ? 0 : 250,
          880,
          'Локаут зафиксирован — команда «Стойки»',
          'Lockout confirmed — Rack command',
        );
      }
      nextExpected = emitted.has('Rack') ? null : 'Rack';
    }
  } else if (lift === 'bench') {
    if (phase === 'SETUP' || phase === 'UNRACK' || phase === 'HOLD_START') {
      push(
        'Start',
        isStill ? 0 : 300,
        660,
        isStill ? 'Локти выпрямлены, гриф стабилен — команда «Старт»' : 'Ожидание стабилизации над грудью — «Старт»',
        isStill ? 'Elbows locked and bar still — Start command' : 'Waiting for stable lockout — Start command',
      );
      nextExpected = emitted.has('Start') ? 'Press' : 'Start';
    } else if (phase === 'DESCENDING') {
      nextExpected = 'Press';
    } else if (phase === 'BOTTOM' || phase === 'PAUSE') {
      const remaining = Math.max(0, minPause - pauseMs);
      push(
        'Press',
        isStill ? remaining : remaining + 200,
        740,
        remaining <= 0
          ? 'Пауза на груди выдержана — команда «Жим»'
          : `Ожидание паузы ещё ${Math.round(remaining)} мс — «Жим»`,
        remaining <= 0 ? 'Chest pause completed — Press command' : `Hold ${Math.round(remaining)} ms more before Press`,
      );
      nextExpected = emitted.has('Press') ? 'Rack' : 'Press';
    } else if (phase === 'ASCENDING') {
      nextExpected = 'Rack';
    } else if (phase === 'LOCKOUT' || phase === 'RACK') {
      if (lockout) {
        push(
          'Rack',
          isStill ? 0 : 250,
          880,
          'Локаут локтей зафиксирован — команда «Стойки»',
          'Elbow lockout confirmed — Rack command',
        );
      }
      nextExpected = emitted.has('Rack') ? null : 'Rack';
    }
  } else if (lift === 'deadlift') {
    if (phase === 'SETUP' || phase === 'HOLD_START') {
      push(
        'Start',
        isStill ? 0 : 200,
        660,
        'Готовность к старту тяги — команда «Старт»',
        'Setup ready — Start command',
      );
      nextExpected = emitted.has('Start') ? 'Down' : 'Start';
    } else if (phase === 'ASCENDING' || phase === 'BOTTOM' || phase === 'PAUSE' || phase === 'DESCENDING') {
      nextExpected = 'Down';
    } else if (phase === 'LOCKOUT' || phase === 'RACK') {
      if (lockout) {
        push(
          'Down',
          isStill ? 0 : 200,
          880,
          'Фиксация вверху завершена — команда «Вниз»',
          'Top lockout confirmed — Down command',
        );
      }
      nextExpected = emitted.has('Down') ? null : 'Down';
    }
  }

  return {
    lift,
    phase,
    commands,
    speakQueue: commands.map((c) => c.spoken),
    nextExpected,
  };
}

/**
 * Двухпроекционная сессия Side + Front: объединяет валидность метрик (360°),
 * дефекты обеих проекций и итоговый балл (среднее с учётом обеих плоскостей).
 */
export function analyzeDualProjection(side: CvAnalysisResult, front: CvAnalysisResult): DualProjectionResult {
  const validity = planeValidityMatrix('SIDE_FRONT');
  const defects = [...side.defects, ...front.defects];
  const combinedScore = Math.round(((side.score.total + front.score.total) / 2) * 10) / 10;
  return {
    validity,
    defects,
    combinedScore,
    summary: `360° отчёт Side+Front: оценка ${combinedScore}/100 (бок ${side.score.total} · фронт ${front.score.total}), дефектов: ${defects.length}.`,
    side,
    front,
  };
}
