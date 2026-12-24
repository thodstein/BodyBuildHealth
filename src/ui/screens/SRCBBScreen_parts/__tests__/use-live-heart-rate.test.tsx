/**
 * use-live-heart-rate.test.tsx — React-обвязка живого пульса:
 *  - автостарт без системного запроса разрешения;
 *  - requestAccess() перезапускает опрос с requestPermission:true;
 *  - размонтирование/выключение останавливает опрос.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { useLiveHeartRate } from '../session-player/useLiveHeartRate';
import type { LiveHrWatchOptions } from '../../../../core/live-heart-rate';

const watchMock = vi.hoisted(() => ({
  start: vi.fn(),
}));

vi.mock('../../../../core/live-heart-rate', () => ({
  startLiveHeartRateWatch: watchMock.start,
}));

function Harness({ enabled }: { enabled: boolean }) {
  const { state, requestAccess } = useLiveHeartRate(enabled);
  return (
    <div>
      <span data-testid="status">{state.status}</span>
      <span data-testid="bpm">{state.bpm ?? ''}</span>
      <button type="button" data-testid="enable" onClick={requestAccess}>
        enable
      </button>
    </div>
  );
}

const flush = async () => {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
};

beforeEach(() => {
  watchMock.start.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useLiveHeartRate', () => {
  it('автостарт: requestPermission=false, live-состояние приходит в UI, unmount останавливает опрос', async () => {
    const stop = vi.fn();
    const captured: LiveHrWatchOptions[] = [];
    watchMock.start.mockImplementation((opts: LiveHrWatchOptions) => {
      captured.push(opts);
      opts.onUpdate({
        status: 'live',
        bpm: 132,
        sampleAt: 1,
        source: 'Health Connect',
        ageSec: 0,
        updatedAt: 1,
      });
      return { stop };
    });

    const { getByTestId, unmount } = render(<Harness enabled />);
    await act(async () => {
      await flush();
    });
    expect(watchMock.start).toHaveBeenCalledTimes(1);
    expect(captured[0]?.requestPermission).toBe(false);
    expect(getByTestId('status').textContent).toBe('live');
    expect(getByTestId('bpm').textContent).toBe('132');

    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('requestAccess() перезапускает опрос с requestPermission=true один раз', async () => {
    const stops: Array<ReturnType<typeof vi.fn>> = [];
    const calls: LiveHrWatchOptions[] = [];
    watchMock.start.mockImplementation((opts: LiveHrWatchOptions) => {
      calls.push(opts);
      const stop = vi.fn();
      stops.push(stop);
      opts.onUpdate({
        status: opts.requestPermission ? 'live' : 'permission_denied',
        bpm: opts.requestPermission ? 141 : null,
        sampleAt: 1,
        source: 'Health Connect',
        ageSec: 0,
        updatedAt: 1,
      });
      return { stop };
    });

    const { getByTestId, unmount } = render(<Harness enabled />);
    await act(async () => {
      await flush();
    });
    expect(getByTestId('status').textContent).toBe('permission_denied');
    expect(calls[0].requestPermission).toBe(false);

    await act(async () => {
      getByTestId('enable').click();
      await flush();
    });
    expect(watchMock.start).toHaveBeenCalledTimes(2);
    expect(calls[1].requestPermission).toBe(true);
    expect(stops[0]).toHaveBeenCalledTimes(1);
    expect(getByTestId('status').textContent).toBe('live');
    unmount();
    expect(stops[1]).toHaveBeenCalledTimes(1);
  });

  it('enabled=false не запускает опрос и сбрасывает состояние в idle', async () => {
    const { getByTestId, unmount } = render(<Harness enabled={false} />);
    await act(async () => {
      await flush();
    });
    expect(watchMock.start).not.toHaveBeenCalled();
    expect(getByTestId('status').textContent).toBe('idle');
    unmount();
  });
});
