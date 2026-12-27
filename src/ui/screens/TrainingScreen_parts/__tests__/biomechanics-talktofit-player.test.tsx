import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import rawMap from '../../../../data/biomechanics/talktofit-map.json';
import { BiomechanicsTalkToFit3D } from '../BiomechanicsTalkToFit3D';

interface TfEntry {
  clip: string;
  frames: number;
  muscles: Array<{ name: string; share: number }>;
  mistakes: Array<{ id: string; label: string; region: string }>;
}

const MAP = rawMap as unknown as { exercises: Record<string, TfEntry> };

// Тип инстанса фейкового плеера — чтобы тесты не теряли типы в `.every((frame) => …)`/`.some(([m, wrong]) => …)`.
interface FakePlayerInstance {
  canvas: HTMLCanvasElement;
  options: { data: string; onFrame?: (next: number) => void };
  frames: number;
  fps: number;
  speed: number;
  running: boolean;
  disposed: number;
  pauseCalls: number;
  loadCalls: Array<[string, string, number[]]>;
  seekCalls: number[];
  compareCalls: Array<[unknown, boolean | undefined]>;
  selectCalls: number[];
}

// Фейковый плеер TalkToFit: проверяем жизненный цикл, синхрон фазы, compare/select и обработку ошибок
// без WebGL (jsdom). Реальный плеер и его WebGL-fallback проверяются в biomechanics-talktofit.test.tsx.
const fake = vi.hoisted(() => ({
  instances: [] as FakePlayerInstance[],
  failLoad: '' as '' | 'throw' | 'false',
  framesByClip: {} as Record<string, number>,
}));

vi.mock('../../../../engines/biomechanics/talktofit-player', () => {
  class FakeExercisePlayer {
    frames = 0;
    fps = 30;
    speed = 1;
    running = true;
    disposed = 0;
    pauseCalls = 0;
    loadCalls: Array<[string, string, number[]]> = [];
    seekCalls: number[] = [];
    compareCalls: Array<[unknown, boolean | undefined]> = [];
    selectCalls: number[] = [];

    constructor(
      public canvas: HTMLCanvasElement,
      public options: { data: string; onFrame?: (next: number) => void },
    ) {
      fake.instances.push(this);
    }

    get playing() {
      return this.running;
    }

    pause() {
      this.running = false;
      this.pauseCalls += 1;
    }

    play() {
      this.running = true;
    }

    async load(clip: string, sex: string, shares: number[]) {
      this.loadCalls.push([clip, sex, shares]);
      if (fake.failLoad === 'throw') {
        fake.failLoad = '';
        throw new Error('сеть недоступна');
      }
      if (fake.failLoad === 'false') {
        fake.failLoad = '';
        return false;
      }
      this.frames = fake.framesByClip[clip] ?? 0;
      this.options.onFrame?.(0);
      return true;
    }

    seek(frame: number) {
      this.seekCalls.push(frame);
      this.options.onFrame?.(frame);
    }

    select(muscle: number) {
      this.selectCalls.push(muscle);
    }

    compare(mistake: unknown, wrong?: boolean) {
      this.compareCalls.push([mistake, wrong]);
    }

    setColors() {
      /* no-op */
    }

    dispose() {
      this.disposed += 1;
    }
  }
  return { ExercisePlayer: FakeExercisePlayer };
});

const SLUG = 'barbell_back_squat_high_bar';
const SLUG_LOW = 'barbell_back_squat_low_bar';
const FRAMES = MAP.exercises[SLUG].frames;
const MID = Math.round(0.5 * (FRAMES - 1));
const LAST = FRAMES - 1;

beforeEach(() => {
  fake.instances.length = 0;
  fake.failLoad = '';
  fake.framesByClip = Object.fromEntries(Object.entries(MAP.exercises).map(([, e]) => [e.clip, e.frames]));
});

describe('BiomechanicsTalkToFit3D — плеер, фаза, форма, мышцы и ошибки загрузки', () => {
  it('загружает клип, ставит плеер на паузу и синхронизирует кадр с фазой (rerender меняет кадр)', async () => {
    const { rerender } = render(<BiomechanicsTalkToFit3D slug={SLUG} phasePct={50} />);
    await waitFor(() => expect(fake.instances.length).toBe(1));
    const player = fake.instances[0];
    await waitFor(() => expect(screen.queryByTestId('talktofit-loading')).toBeNull());

    expect(player.loadCalls).toEqual([['barbell-squat', 'male', MAP.exercises[SLUG].muscles.map((m) => m.share)]]);
    expect(player.options.data.endsWith('/biomechanics/talktofit')).toBe(true);
    // seek после загрузки + sync-эффект фазы дают один и тот же кадр (реальный плеер игнорирует повтор).
    expect(player.seekCalls.length).toBeGreaterThan(0);
    expect(player.seekCalls.every((frame) => frame === MID)).toBe(true);
    expect(player.pauseCalls).toBeGreaterThan(0);
    expect(player.running).toBe(false);
    expect(screen.getByTestId('talktofit-frame-label').textContent).toContain(`кадр ${MID + 1} / ${FRAMES} · фаза 50%`);
    expect(screen.queryByTestId('talktofit-fallback')).toBeNull();
    expect(screen.getByTestId('talktofit-canvas')).toBeTruthy();

    rerender(<BiomechanicsTalkToFit3D slug={SLUG} phasePct={100} />);
    await waitFor(() => expect(player.seekCalls).toContain(LAST));
    expect(screen.getByTestId('talktofit-frame-label').textContent).toContain(`кадр ${FRAMES} / ${FRAMES} · фаза 100%`);
    // Плеер не пересоздавался при смене только фазы.
    expect(fake.instances.length).toBe(1);
  });

  it('кнопки формы и мышц вызывают compare/select плеера', async () => {
    render(<BiomechanicsTalkToFit3D slug={SLUG} phasePct={0} />);
    await waitFor(() => expect(fake.instances.length).toBe(1));
    const player = fake.instances[0];
    await waitFor(() => expect(screen.queryByTestId('talktofit-loading')).toBeNull());
    await waitFor(() => expect(player.compareCalls.length).toBeGreaterThan(0));
    expect(player.compareCalls[0]).toEqual([null, undefined]);
    expect(player.selectCalls[0]).toBe(0);

    const mistake = MAP.exercises[SLUG].mistakes[0];
    const mistakeButton = screen.getByTestId(`talktofit-mistake-${mistake.id}`);
    fireEvent.click(mistakeButton);
    await waitFor(() =>
      expect(
        player.compareCalls.some(
          ([m, wrong]) =>
            JSON.stringify(m) === JSON.stringify({ id: mistake.id, region: mistake.region }) && wrong === true,
        ),
      ).toBe(true),
    );
    fireEvent.click(screen.getByTestId('talktofit-mistake-' + mistake.id));
    await waitFor(() => expect(player.compareCalls[player.compareCalls.length - 1]).toEqual([null, undefined]));

    const muscle = MAP.exercises[SLUG].muscles[0];
    const muscleButton = screen.getByTestId(
      `talktofit-muscle-${muscle.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    );
    fireEvent.click(muscleButton);
    await waitFor(() => expect(player.selectCalls[player.selectCalls.length - 1]).toBe(1));
    fireEvent.click(screen.getByTestId('talktofit-muscle-all'));
    await waitFor(() => expect(player.selectCalls[player.selectCalls.length - 1]).toBe(0));
  });

  it('slug’и с общим клипом (high bar → low bar): старый плеер освобождён, новый синхронизирован с фазой', async () => {
    const { rerender } = render(<BiomechanicsTalkToFit3D slug={SLUG} phasePct={100} />);
    await waitFor(() => expect(fake.instances.length).toBe(1));
    const first = fake.instances[0];
    await waitFor(() => expect(first.seekCalls).toContain(LAST));

    rerender(<BiomechanicsTalkToFit3D slug={SLUG_LOW} phasePct={100} />);
    await waitFor(() => expect(fake.instances.length).toBe(2));
    const second = fake.instances[1];
    await waitFor(() => expect(second.seekCalls).toContain(LAST));
    expect(first.disposed).toBe(1);
    expect(second.disposed).toBe(0);
    expect(second.loadCalls.map(([clip]) => clip)).toEqual(['barbell-squat']);
    expect(screen.getByTestId('talktofit-frame-label').textContent).toContain(`кадр ${FRAMES} / ${FRAMES} · фаза 100%`);
    expect(screen.getByTestId('talktofit-match-note').textContent).toMatch(/Близкий паттерн/);
  });

  it('unmount освобождает плеер ровно один раз', async () => {
    const { unmount } = render(<BiomechanicsTalkToFit3D slug={SLUG} phasePct={0} />);
    await waitFor(() => expect(fake.instances.length).toBe(1));
    const player = fake.instances[0];
    await waitFor(() => expect(screen.queryByTestId('talktofit-loading')).toBeNull());
    unmount();
    expect(player.disposed).toBe(1);
  });

  it('ошибка загрузки клипа → error-fallback (не «WebGL недоступен»), canvas остаётся, «Повторить» перезагружает', async () => {
    fake.failLoad = 'throw';
    render(<BiomechanicsTalkToFit3D slug={SLUG} phasePct={50} />);
    await waitFor(() => expect(screen.getByTestId('talktofit-fallback')).toBeTruthy());
    const fallback = screen.getByTestId('talktofit-fallback');
    expect(fallback.textContent).toMatch(/не загрузилась/);
    expect(fallback.textContent).toMatch(/локальный клип недоступен/);
    // Сырой текст ошибки (URL/имя клипа/имя чанка) в UI не выводится.
    expect(fallback.textContent).not.toMatch(/сеть недоступна|talktofit|clips\/|https?:\/\//i);
    expect(fallback.textContent).not.toMatch(/WebGL недоступен/);
    expect(fallback.textContent).toMatch(/честный fallback/);
    expect(screen.getByTestId('talktofit-canvas')).toBeTruthy();
    expect(fake.instances.length).toBe(1);
    expect(fake.instances[0].disposed).toBe(1);

    fireEvent.click(screen.getByTestId('talktofit-retry'));
    await waitFor(() => expect(fake.instances.length).toBe(2));
    const retryPlayer = fake.instances[1];
    await waitFor(() => expect(screen.queryByTestId('talktofit-fallback')).toBeNull());
    expect(retryPlayer.seekCalls.length).toBeGreaterThan(0);
    expect(retryPlayer.seekCalls.every((frame) => frame === MID)).toBe(true);
    expect(screen.getByTestId('talktofit-frame-label').textContent).toContain(`кадр ${MID + 1} / ${FRAMES} · фаза 50%`);
  });

  it('load() вернул false → error-fallback «локальный клип недоступен» и освобождение плеера', async () => {
    fake.failLoad = 'false';
    render(<BiomechanicsTalkToFit3D slug={SLUG} phasePct={0} />);
    await waitFor(() => expect(screen.getByTestId('talktofit-fallback')).toBeTruthy());
    expect(screen.getByTestId('talktofit-fallback').textContent).toMatch(/локальный клип недоступен/);
    expect(screen.getByTestId('talktofit-fallback').textContent).not.toMatch(/WebGL недоступен/);
    expect(fake.instances[0].disposed).toBe(1);
    expect(screen.getByTestId('talktofit-retry')).toBeTruthy();
  });

  it('active=false не создаёт плеер и не грузит ассеты; active=true загружает клип', async () => {
    const { rerender } = render(<BiomechanicsTalkToFit3D slug={SLUG} phasePct={25} active={false} />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    expect(fake.instances.length).toBe(0);
    expect(screen.queryByTestId('talktofit-loading')).toBeNull();
    expect(screen.getByTestId('talktofit-canvas')).toBeTruthy();

    rerender(<BiomechanicsTalkToFit3D slug={SLUG} phasePct={25} active />);
    await waitFor(() => expect(fake.instances.length).toBe(1));
    const player = fake.instances[0];
    await waitFor(() => expect(screen.queryByTestId('talktofit-loading')).toBeNull());
    expect(player.loadCalls.length).toBe(1);
    expect(player.seekCalls.length).toBeGreaterThan(0);
    expect(player.seekCalls.every((frame) => frame === Math.round(0.25 * LAST))).toBe(true);
  });
});
