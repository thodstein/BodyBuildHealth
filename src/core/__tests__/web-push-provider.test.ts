/**
 * web-push-provider.test.ts — F-10: провайдеры дополнительных push-задач
 * (дневник поддержки регистрирует ближайшие напоминания; общий sync подмешивает).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { _resetWebPushJobProvidersForTests, collectWebPushProviderJobs, registerWebPushJobProvider } from '../web-push';

describe('web-push job providers', () => {
  beforeEach(() => {
    _resetWebPushJobProvidersForTests();
  });

  it('собирает задачи зарегистрированных провайдеров, дедуплицирует и режет истёкшие', () => {
    const now = 1_800_000_000_000;
    registerWebPushJobProvider(() => [
      { key: 'a', title: 'A', body: 'one', atMs: now + 1000 },
      { key: 'a', title: 'A-dup', body: 'dup', atMs: now + 2000 },
      { key: 'past', title: 'P', body: '', atMs: now - 1 },
    ]);
    registerWebPushJobProvider(() => [
      { key: 'b', title: 'B', body: 'two', atMs: now + 3000 },
      { key: 'a', title: 'A-other', body: 'other', atMs: now + 4000 },
    ]);
    const jobs = collectWebPushProviderJobs(now);
    expect(jobs.map((j) => j.key)).toEqual(['a', 'b']);
    expect(jobs[0]).toEqual({ key: 'a', title: 'A', body: 'one', atMs: now + 1000 });
  });

  it('сбойный провайдер не ломает сбор; отписка и сброс очищают', () => {
    const now = 1000;
    registerWebPushJobProvider(() => {
      throw new Error('boom');
    });
    const unregister = registerWebPushJobProvider(() => [{ key: 'ok', title: 'T', body: 'B', atMs: 5000 }]);
    expect(collectWebPushProviderJobs(now).map((j) => j.key)).toEqual(['ok']);
    unregister();
    expect(collectWebPushProviderJobs(now)).toEqual([]);
    // идемпотентность отписки
    expect(() => unregister()).not.toThrow();
  });
});
