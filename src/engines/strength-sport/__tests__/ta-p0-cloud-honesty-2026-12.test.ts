import { describe, it, expect, vi, beforeEach } from 'vitest';

const state = vi.hoisted(() => ({
  enabled: false,
  configured: true,
  status: 'off' as string | undefined,
  touched: [] as string[][],
}));

vi.mock('../../../core/cloud-kv', () => ({
  isKvSyncEnabled: () => state.enabled,
  getKvSyncState: () => (state.status === undefined ? null : { status: state.status }),
  isKvCloudConfigured: () => state.configured,
  touchKvKeys: (keys: string[]) => {
    state.touched.push(keys);
  },
}));

import { syncStrengthSportToCloud } from '../strength-sport-storage';

describe('P0-2: честный статус облачного синка', () => {
  beforeEach(() => {
    state.enabled = false;
    state.configured = true;
    state.status = 'off';
    state.touched.length = 0;
  });

  it('status off без аккаунта → unavailable/no-account, touch не вызывается', async () => {
    const r = await syncStrengthSportToCloud();
    expect(r).toEqual({ status: 'unavailable', reason: 'no-account' });
    expect(state.touched.length).toBe(0);
  });

  it('облако не настроено в сборке → unavailable/not-configured', async () => {
    state.configured = false;
    const r = await syncStrengthSportToCloud();
    expect(r).toEqual({ status: 'unavailable', reason: 'not-configured' });
    expect(state.touched.length).toBe(0);
  });

  it('status error → unavailable/error, touch не вызывается', async () => {
    state.status = 'error';
    const r = await syncStrengthSportToCloud();
    expect(r).toEqual({ status: 'unavailable', reason: 'error' });
    expect(state.touched.length).toBe(0);
  });

  it('status idle → queued, ключи планов и новых журналов поставлены в очередь', async () => {
    state.status = 'idle';
    state.enabled = true;
    const r = await syncStrengthSportToCloud();
    expect(r).toEqual({ status: 'queued' });
    expect(state.touched.length).toBe(1);
    expect(state.touched[0]).toContain('he_strength_sport_plan_v1');
    expect(state.touched[0]).toContain('he_strength_sport_plans_v1');
    expect(state.touched[0]).toContain('he_strength_annual_v1');
    expect(state.touched[0]).toContain('he_ss_session_log_v1');
    expect(state.touched[0]).toContain('he_ss_meet_day_session_v1');
    expect(state.touched[0]).toContain('he_ss_pelvic_log_v1');
  });

  it('status syncing → queued', async () => {
    state.status = 'syncing';
    state.enabled = true;
    const r = await syncStrengthSportToCloud();
    expect(r).toEqual({ status: 'queued' });
    expect(state.touched.length).toBe(1);
  });

  it('getKvSyncState недоступен → фолбэк на isKvSyncEnabled', async () => {
    state.status = undefined;
    state.enabled = true;
    const r = await syncStrengthSportToCloud();
    expect(r).toEqual({ status: 'queued' });
    expect(state.touched.length).toBe(1);
  });
});
