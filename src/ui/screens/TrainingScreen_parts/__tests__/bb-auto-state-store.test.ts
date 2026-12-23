import { describe, expect, it, beforeEach } from 'vitest';
import { BB_AUTO_STATE_KEY, readBbAutoState, writeBbAutoState } from '../bb-auto-state-store';

describe('bb-auto-state-store', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('round-trips state including exerciseEdits and weightEntries', () => {
    const ok = writeBbAutoState({
      selectedSplitId: 'upper_lower_4',
      step: 'weights',
      bbWeekSel: 2,
      exerciseEdits: { '1-0-0': { sets: 4, rir: 1 } },
      weightEntries: [{ name: 'Жим штанги лёжа', actualWeight: 95 }],
    });
    expect(ok).toBe(true);
    const loaded = readBbAutoState();
    expect(loaded?.selectedSplitId).toBe('upper_lower_4');
    expect(loaded?.step).toBe('weights');
    expect(loaded?.exerciseEdits).toEqual({ '1-0-0': { sets: 4, rir: 1 } });
    expect(loaded?.weightEntries).toHaveLength(1);
  });

  it('returns null on missing or corrupted JSON without throwing', () => {
    expect(readBbAutoState()).toBeNull();
    localStorage.setItem(BB_AUTO_STATE_KEY, '{broken-json');
    expect(readBbAutoState()).toBeNull();
    localStorage.setItem(BB_AUTO_STATE_KEY, '[1,2,3]');
    expect(readBbAutoState()).toBeNull();
  });

  it('normalizes missing or malformed exerciseEdits / weightEntries', () => {
    localStorage.setItem(
      BB_AUTO_STATE_KEY,
      JSON.stringify({ bbDays: 4, exerciseEdits: 'bad', weightEntries: null }),
    );
    const loaded = readBbAutoState();
    expect(loaded?.bbDays).toBe(4);
    expect(loaded?.exerciseEdits).toEqual({});
    expect(loaded?.weightEntries).toEqual([]);
  });
});
