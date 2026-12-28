/**
 * BiomechanicsTalkToFit3D.tsx — живая 3D-анимация упражнения из TalkToFit 3D Exercises (MIT) в биомеханике.
 *
 *  - офлайн: клипы/риги/скины/оборудование лежат в public/biomechanics/talktofit/ (собраны
 *    scripts/build-biomechanics-talktofit.mjs из assets-src/biomechanics/talktofit/);
 *  - рендер — оригинальный плеер TalkToFit (src/engines/biomechanics/talktofit-player/, MIT, three.js),
 *    загружается динамическим import() только при выборе 3D-анимации (отдельный чанк, один WebGL-контекст);
 *  - шкала фаз 0..100% приходит из лаборатории (фаза → кадр клипа), собственный таймер не крутится:
 *    детерминированный seek по фазе; в jsdom/без WebGL — честный fallback без canvas;
 *  - «ошибки формы» (compare) и подсветка мышц (select) — из каталога/клипа TalkToFit; подписи честные:
 *    «не эталон техники и не диагноз», для близких соответствий — явная пометка.
 *  - отказ загрузки/импорта клипа — отдельный статус 'error' (canvas остаётся, есть кнопка «Повторить»),
 *    а не «WebGL недоступен»; при slug без маппинга — честное сообщение без canvas.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ExercisePlayer as ExercisePlayerType } from '../../../engines/biomechanics/talktofit-player';
import rawMap from '../../../data/biomechanics/talktofit-map.json';
import './BiomechanicsTalkToFit3D.css';
import { useBiomechT, type Locale } from './BiomechanicsI18n';

interface TalkToFitMuscle {
  name: string;
  share: number;
}

interface TalkToFitMistake {
  id: string;
  label: string;
  region: string;
}

interface TalkToFitEntry {
  clip: string;
  match: 'exact' | 'close';
  name: string;
  frames: number;
  fps: number;
  rig: string;
  muscles: TalkToFitMuscle[];
  mistakes: TalkToFitMistake[];
}

interface TalkToFitMap {
  schemaVersion: number;
  source: string;
  license: string;
  attributionRu: string;
  sex: 'male' | 'female';
  dataDir: string;
  exercises: Record<string, TalkToFitEntry>;
}

const MAP = rawMap as unknown as TalkToFitMap;

export interface BiomechanicsTalkToFit3DProps {
  /** Slug упражнения каталога биомеханики (например, barbell_bench_press_flat). */
  slug: string;
  /** Фаза выполнения 0..100% из таймлайна лаборатории; кадр клипа = round(phase/100·(frames−1)). */
  phasePct?: number;
  /** Секция активна; при false плеер гарантированно на паузе. */
  active?: boolean;
  className?: string;
}

type PlayerStatus = 'idle' | 'loading' | 'ready' | 'error' | 'unsupported';

function stageTestId(...parts: Array<string | number>): string {
  return parts
    .map((p) =>
      String(p)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, ''),
    )
    .join('-');
}

function clampPct(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

/**
 * Находит запись TalkToFit для slug упражнения или честно возвращает null
 * (для упражнения нет 3D-анимации TalkToFit — UI не рисует canvas).
 */
export function talkToFitEntryForSlug(slug: string): TalkToFitEntry | null {
  if (!slug || !Object.prototype.hasOwnProperty.call(MAP.exercises, slug)) return null;
  return MAP.exercises[slug] ?? null;
}

/** Текст подписи соответствия: точное или близкий паттерн (честно, без выдачи за эталон); RU по умолчанию. */
export function talkToFitMatchNote(entry: TalkToFitEntry | null, locale: Locale = 'ru'): string {
  if (!entry) return '';
  if (entry.match === 'exact') {
    return locale === 'en' ? `Match: exact (clip “${entry.name}”).` : `Соответствие: точное (клип «${entry.name}»).`;
  }
  return locale === 'en'
    ? `Close pattern: clip “${entry.name}” — the movement may differ in equipment, pause or range of motion.`
    : `Близкий паттерн: клип «${entry.name}» — движение может отличаться снарядом, паузой или амплитудой.`;
}

export const BiomechanicsTalkToFit3D: React.FC<BiomechanicsTalkToFit3DProps> = ({
  slug,
  phasePct = 0,
  active = true,
  className,
}) => {
  const { locale, L } = useBiomechT();
  const entry = useMemo(() => talkToFitEntryForSlug(slug), [slug]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playerRef = useRef<ExercisePlayerType | null>(null);
  const [status, setStatus] = useState<PlayerStatus>('idle');
  const [frame, setFrame] = useState(0);
  const [selectedMistake, setSelectedMistake] = useState<string | null>(null);
  const [selectedMuscle, setSelectedMuscle] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const matchNote = talkToFitMatchNote(entry, locale);

  // Сброс выбора формы/мышцы при смене упражнения (кадр синхронизирует сам плеер после загрузки).
  useEffect(() => {
    setSelectedMistake(null);
    setSelectedMuscle(0);
  }, [slug]);

  const seekToPhase = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    const total = player.frames || entry?.frames || 1;
    if (!(total > 0)) return;
    const target = Math.round((clampPct(phasePct) / 100) * Math.max(0, total - 1));
    player.seek(target);
    setFrame(target);
  }, [phasePct, entry?.frames]);

  // Создание плеера и загрузка клипа: тяжёлый модуль грузится динамически.
  // Отказ конструктора (WebGL) → 'unsupported'; ошибка импорта/загрузки клипа → 'error' (canvas остаётся для повтора).
  // slug в зависимостях: несколько slug делят один клип (barbell-bench-press, barbell-squat) — плеер пересоздаётся,
  // кадр синхронизируется по текущей фазе. active/attempt: неактивная секция не грузит ассеты; «Повторить» — повтор.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!entry || !canvas || !active) return undefined;
    let disposed = false;
    let player: ExercisePlayerType | null = null;
    setStatus('loading');
    const disposePlayer = () => {
      const current = player;
      player = null;
      playerRef.current = null;
      if (current) {
        try {
          current.dispose();
        } catch (disposeError) {
          // Освобождение GPU-ресурсов — best effort: плеер мог не успеть создать контекст.
          void disposeError;
        }
      }
    };
    (async () => {
      let mod: typeof import('../../../engines/biomechanics/talktofit-player');
      try {
        mod = await import('../../../engines/biomechanics/talktofit-player');
      } catch {
        if (disposed) return;
        setStatus('error');
        return;
      }
      if (disposed) return;
      const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
      const data = `${base}/${MAP.dataDir}`;
      try {
        player = new mod.ExercisePlayer(canvas, {
          data,
          accent: 0x03d173,
          background: null,
          onFrame: (next: number) => setFrame(next),
        });
      } catch {
        setStatus('unsupported');
        return;
      }
      playerRef.current = player;
      player.speed = 1;
      player.pause();
      const shares = entry.muscles.map((m) => Math.max(0, Math.min(1, Number(m.share) || 0)));
      let loaded = false;
      try {
        loaded = await player.load(entry.clip, MAP.sex, shares);
      } catch {
        if (disposed) return;
        disposePlayer();
        setStatus('error');
        return;
      }
      if (disposed) {
        disposePlayer();
        return;
      }
      if (!loaded) {
        disposePlayer();
        setStatus('error');
        return;
      }
      player.pause();
      const total = player.frames || entry.frames || 1;
      const target = Math.round((clampPct(phasePct) / 100) * Math.max(0, total - 1));
      player.seek(target);
      setFrame(target);
      setStatus('ready');
    })();
    return () => {
      disposed = true;
      disposePlayer();
    };
    // phasePct намеренно не в зависимостях: пересоздание плеера только при смене упражнения/клипа/повторе.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, active, attempt, entry?.clip, entry?.rig, entry?.frames]);

  // Синхронный seek по фазе лаборатории (без собственного таймера); неактивная секция не перерисовывается.
  useEffect(() => {
    if (status !== 'ready' || !active) return;
    seekToPhase();
  }, [status, active, seekToPhase]);

  // Пауза, если секция/режим неактивны.
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    if (!active) player.pause();
  }, [active]);

  // Ошибка формы: compare(mistake) показывает ошибку, compare(null) — правильную форму.
  useEffect(() => {
    const player = playerRef.current;
    if (!player || status !== 'ready' || !active) return;
    if (!selectedMistake) {
      player.compare(null);
      return;
    }
    const mistake = entry?.mistakes.find((m) => m.id === selectedMistake);
    if (mistake) player.compare({ id: mistake.id, region: mistake.region }, true);
  }, [selectedMistake, status, active, entry?.mistakes]);

  // Подсветка одной мышцы (0 — все мышцы).
  useEffect(() => {
    const player = playerRef.current;
    if (!player || status !== 'ready' || !active) return;
    player.select(selectedMuscle);
  }, [selectedMuscle, status, active]);

  const rootClass = className ? `bm-tf-panel ${className}` : 'bm-tf-panel';
  const totalFrames = entry?.frames || 0;
  const frameLabel = totalFrames > 0 ? `${Math.min(totalFrames, frame + 1)} / ${totalFrames}` : '—';
  const showCanvas = !!entry && status !== 'unsupported';

  return (
    <section
      className={rootClass}
      data-testid="talktofit-panel"
      aria-label={L(
        '3D-анимация упражнения: живая 3D-анимация (не эталон техники и не диагноз)',
        'Exercise 3D animation: live 3D animation (not a technique standard and not a diagnosis)',
      )}
    >
      <div className="bm-tf-head">
        <div>
          <h4 className="bm-tf-title">
            {L('3D-анимация упражнения', 'Exercise 3D animation')} · {entry ? entry.name : slug}
          </h4>
          <p className="bm-tf-sub">
            {L(
              'Живая 3D-анимация по ключевым позам (не видео, не motion capture) · синхронно с фазой упражнения.',
              'Live 3D animation along key poses (not video, not motion capture) · synced with the exercise phase.',
            )}
          </p>
        </div>
        <div className="bm-tf-chips">
          <span className="bm-tf-chip">
            {entry
              ? L(`${entry.frames} кадров · ${entry.fps} FPS`, `${entry.frames} frames · ${entry.fps} FPS`)
              : L('нет маппинга', 'no mapping')}
          </span>
          <span className="bm-tf-chip">{L('офлайн', 'offline')}</span>
        </div>
      </div>

      {!entry && (
        <div className="bm-tf-fallback" data-testid="talktofit-unavailable">
          {L(
            `Для упражнения «${slug}» нет 3D-анимации: в каталоге ${Object.keys(MAP.exercises).length} упражнений биомеханики (29 клипов). Это честное отсутствие соответствия, а не подмена похожим клипом — переключитесь на «Наш 3D-симулятор» в выборе источника 3D.`,
            `No 3D animation for exercise “${slug}”: the biomechanics catalog has ${Object.keys(MAP.exercises).length} exercises (29 clips). This is an honest absence of a match, not a substitution with a similar clip — switch to “Our 3D simulator” in the 3D source selector.`,
          )}
        </div>
      )}

      {entry && (
        <>
          <div className="bm-tf-stage">
            {showCanvas && (
              <canvas
                ref={canvasRef}
                className="bm-tf-canvas"
                data-testid="talktofit-canvas"
                aria-label={L(`3D-анимация упражнения: ${entry.name}`, `Exercise 3D animation: ${entry.name}`)}
              />
            )}
            <div className="bm-tf-overlay">
              <span className="bm-tf-chip" data-testid="talktofit-frame-label">
                {L(
                  `кадр ${frameLabel} · фаза ${Math.round(clampPct(phasePct))}%`,
                  `frame ${frameLabel} · phase ${Math.round(clampPct(phasePct))}%`,
                )}
              </span>
              {status === 'loading' && (
                <span className="bm-tf-chip" data-testid="talktofit-loading">
                  {L('загрузка 3D-клипа…', 'loading 3D clip…')}
                </span>
              )}
            </div>
          </div>

          {status === 'unsupported' && (
            <div className="bm-tf-fallback" data-testid="talktofit-fallback">
              {L(
                '3D-анимация недоступна: WebGL недоступен в этом окружении. Это честный fallback: без примитивов вместо анимации; наш 3D-симулятор остаётся доступен в переключателе источника 3D.',
                '3D animation is unavailable: WebGL is not available in this environment. This is an honest fallback: no primitives instead of animation; our 3D simulator remains available in the 3D source switcher.',
              )}
            </div>
          )}

          {status === 'error' && (
            <div className="bm-tf-fallback" data-testid="talktofit-fallback">
              {L(
                '3D-анимация не загрузилась: локальный клип недоступен. Это честный fallback: без примитивов вместо анимации; наш 3D-симулятор остаётся доступен в переключателе источника 3D.',
                '3D animation failed to load: the local clip is unavailable. This is an honest fallback: no primitives instead of animation; our 3D simulator remains available in the 3D source switcher.',
              )}
              <button
                type="button"
                className="bm-tf-btn"
                data-testid="talktofit-retry"
                onClick={() => setAttempt((n) => n + 1)}
              >
                {L('Повторить загрузку', 'Retry loading')}
              </button>
            </div>
          )}

          <div className="bm-tf-group">
            <span className="bm-tf-label">
              {L('Форма движения (правильная / ошибки)', 'Movement form (correct / mistakes)')}
            </span>
            <div className="bm-tf-btns" role="group" aria-label={L('Форма движения', 'Movement form')}>
              <button
                type="button"
                className="bm-tf-btn"
                data-testid="talktofit-form-good"
                aria-pressed={selectedMistake === null}
                onClick={() => setSelectedMistake(null)}
              >
                {L('Правильная форма', 'Correct form')}
              </button>
              {entry.mistakes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="bm-tf-btn"
                  data-testid={`talktofit-mistake-${stageTestId(m.id)}`}
                  aria-pressed={selectedMistake === m.id}
                  onClick={() => setSelectedMistake((prev) => (prev === m.id ? null : m.id))}
                >
                  {L(`Ошибка: ${m.label}`, `Mistake: ${m.label}`)}
                </button>
              ))}
              {entry.mistakes.length === 0 && (
                <span className="bm-tf-note">
                  {L('В клипе нет вариантов ошибок формы.', 'The clip has no form mistake variants.')}
                </span>
              )}
            </div>
            <p className="bm-tf-note" data-testid="talktofit-form-note">
              {L(
                'Варианты формы («правильная» и ошибки) — из клипа; это не оценка техники и не диагноз.',
                'Form variants (“correct” and mistakes) come from the clip; this is not a technique score and not a diagnosis.',
              )}
            </p>
          </div>

          {entry.muscles.length > 0 && (
            <div className="bm-tf-group">
              <span className="bm-tf-label">
                {L('Подсветка мышц (доли из клипа)', 'Muscle highlight (clip shares)')}
              </span>
              <div className="bm-tf-btns" role="group" aria-label={L('Подсветка мышц', 'Muscle highlight')}>
                <button
                  type="button"
                  className="bm-tf-btn"
                  data-testid="talktofit-muscle-all"
                  aria-pressed={selectedMuscle === 0}
                  onClick={() => setSelectedMuscle(0)}
                >
                  {L('Все мышцы', 'All muscles')}
                </button>
                {entry.muscles.map((m, i) => (
                  <button
                    key={`${m.name}-${i}`}
                    type="button"
                    className="bm-tf-btn"
                    data-testid={`talktofit-muscle-${stageTestId(m.name)}`}
                    aria-pressed={selectedMuscle === i + 1}
                    onClick={() => setSelectedMuscle((prev) => (prev === i + 1 ? 0 : i + 1))}
                  >
                    {m.name} · {Math.round(Math.max(0, Math.min(1, m.share)) * 100)}%
                  </button>
                ))}
              </div>
            </div>
          )}

          <p
            className={entry.match === 'close' ? 'bm-tf-note bm-tf-note--close' : 'bm-tf-note'}
            data-testid="talktofit-match-note"
          >
            {matchNote}{' '}
            {L(
              'Доли мышц показывают, какие группы работают и примерно насколько — это не измерение.',
              'Muscle shares show which groups work and roughly how much — this is not a measurement.',
            )}
          </p>
        </>
      )}

      <p className="bm-tf-attr" data-testid="talktofit-attribution">
        {L(
          '3D-анимация упражнения: движения рассчитаны по ключевым позам, а не записаны с человека; не эталон техники и не диагноз.',
          'Exercise 3D animation: movements are computed from key poses, not recorded from a person; not a technique standard and not a diagnosis.',
        )}
      </p>
    </section>
  );
};
