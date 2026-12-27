/**
 * planner-weight-adaptation-save-reject.test.tsx — поведенческий замок B17:
 * отказ saveWeightLog (квота/архив веса) не становится unhandled rejection
 * и не роняет планировщик — UI продолжает работать честно.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, waitFor, cleanup } from '@testing-library/react';
import React from 'react';

const saveWeightLogMock = vi.hoisted(() => {
  const state = { rejections: 0 };
  const fn = vi.fn((_log: unknown[]) => {
    return new Promise<void>((_resolve, reject) => {
      queueMicrotask(() => {
        state.rejections += 1;
        reject(new Error('QuotaExceededError'));
      });
    });
  });
  return Object.assign(fn, { state });
});

vi.mock('../../../../../engines/profile-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../engines/profile-store')>();
  return { ...actual, saveWeightLog: saveWeightLogMock };
});

import { IndividualPlanProvider, usePlanCtx } from '../IndividualPlanContext';

const Probe = () => {
  const ctx = usePlanCtx();
  return (
    <div>
      <span data-testid="planner-alive">alive</span>
      <button
        data-testid="planner-add-weight"
        onClick={() => ctx.setWeightLogEntries([{ date: '2026-10-08', weight: 82 }])}
      >
        add
      </button>
    </div>
  );
};

describe('B17: отказ saveWeightLog не роняет планировщик', () => {
  const rejections: unknown[] = [];
  const onUnhandled = (reason: unknown) => {
    rejections.push(reason);
  };

  beforeEach(() => {
    rejections.length = 0;
    saveWeightLogMock.mockClear();
    saveWeightLogMock.state.rejections = 0;
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
    process.on('unhandledRejection', onUnhandled);
  });

  afterEach(() => {
    process.off('unhandledRejection', onUnhandled);
    cleanup();
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('saveWeightLog отклонён при смене weightLogEntries → unhandledRejection нет, UI жив', async () => {
    const { getByTestId } = render(
      <IndividualPlanProvider profile={null} course={[]} labs={[]} labAnalysis={null}>
        <Probe />
      </IndividualPlanProvider>,
    );
    fireEvent.click(getByTestId('planner-add-weight'));
    await waitFor(() => expect(saveWeightLogMock).toHaveBeenCalledWith([{ date: '2026-10-08', weight: 82 }]));
    // Даём отклонённым промисам шанс всплыть, если .catch в контексте пропадёт.
    await new Promise((r) => setTimeout(r, 0));
    expect(saveWeightLogMock.state.rejections).toBeGreaterThanOrEqual(1);
    expect(rejections).toEqual([]);
    expect(getByTestId('planner-alive').textContent).toBe('alive');
  });
});
