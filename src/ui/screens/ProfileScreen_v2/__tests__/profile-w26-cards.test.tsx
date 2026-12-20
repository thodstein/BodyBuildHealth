/**
 * profile-w26-cards.test.tsx — карточки web push и приватности в настройках:
 * честные состояния недоступности, 44px-контролы, действия по клику.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

const wp = vi.hoisted(() => ({
  capability: {
    supported: false,
    reason: 'no-config' as 'ok' | 'no-config' | 'native' | 'unsupported' | 'no-token',
    hasVapidKey: false,
    cloudConfigured: true,
    hasToken: true,
  },
  enabled: false,
  enableCalls: 0,
  disableCalls: 0,
  syncResult: true,
}));

vi.mock('../../../../core/web-push', () => ({
  WEB_PUSH_EVENT: 'he-web-push',
  getWebPushCapability: () => wp.capability,
  isWebPushEnabled: () => wp.enabled,
  getWebPushPrefs: () => ({
    enabled: wp.enabled,
    endpoint: null,
    subscribedAt: null,
    lastSyncAt: wp.enabled ? 1766000000000 : null,
    lastError: null,
  }),
  enableWebPush: async () => {
    wp.enableCalls += 1;
    if (wp.syncResult) {
      wp.enabled = true;
      return { ok: true };
    }
    return { ok: false, error: 'server', detail: 'HTTP 402' };
  },
  disableWebPush: async () => {
    wp.disableCalls += 1;
    wp.enabled = false;
    return { ok: true };
  },
  describeWebPushReason: (reason: string, cap: { cloudConfigured: boolean }, locale: string) =>
    reason === 'no-config' && !cap.cloudConfigured
      ? locale === 'en'
        ? 'supabase not configured'
        : 'Облако Supabase не настроено в сборке.'
      : locale === 'en'
        ? 'missing VAPID public key'
        : 'Не задан VAPID public key (VITE_WEB_PUSH_PUBLIC_KEY) — push-сервер не сконфигурирован.',
}));

const priv = vi.hoisted(() => ({
  current: 'private' as 'private' | 'friends' | 'public',
  serverBacked: false,
  enforceable: ['private'] as Array<'private' | 'friends' | 'public'>,
  reason: 'server_disabled' as string,
  calls: [] as string[],
}));

vi.mock('../../../../core/profile-privacy', () => ({
  PROFILE_PRIVACY_LEVELS: [
    { id: 'private', labelRu: 'Только я', labelEn: 'Only me', descRu: 'private', descEn: 'private' },
    { id: 'friends', labelRu: 'Друзья', labelEn: 'Friends', descRu: 'friends', descEn: 'friends' },
    { id: 'public', labelRu: 'Публично', labelEn: 'Public', descRu: 'public', descEn: 'public' },
  ],
  getLocalPrivacyPreference: () => priv.current,
  getProfilePrivacyCapability: () => ({
    serverBacked: priv.serverBacked,
    enforceable: priv.enforceable,
    reason: priv.reason,
  }),
  setPrivacyLevel: async (level: 'private' | 'friends' | 'public') => {
    priv.calls.push(level);
    if (!priv.enforceable.includes(level)) {
      return { ok: false, level: priv.current, changed: false, error: priv.reason };
    }
    priv.current = level;
    return { ok: true, level, changed: true };
  },
  describePrivacyReason: (reason: string, locale: string) =>
    locale === 'en' ? `reason:${reason}` : `Причина: ${reason}`,
}));

vi.mock('../../../../core/profile-manager', () => ({
  useProfileRefresh: () => ({}),
}));

vi.mock('../../../../core/notifications', () => ({
  queueDueNotificationSync: vi.fn(async () => null),
}));

import { WebPushCard } from '../WebPushCard';
import { ProfilePrivacyCard } from '../ProfilePrivacyCard';

beforeEach(() => {
  localStorage.clear();
  wp.enabled = false;
  wp.enableCalls = 0;
  wp.disableCalls = 0;
  wp.syncResult = true;
  wp.capability = {
    supported: false,
    reason: 'no-config',
    hasVapidKey: false,
    cloudConfigured: true,
    hasToken: true,
  };
  priv.current = 'private';
  priv.serverBacked = false;
  priv.enforceable = ['private'];
  priv.reason = 'server_disabled';
  priv.calls = [];
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('WebPushCard', () => {
  it('без VAPID — показывает причину и не рисует кнопку включения', () => {
    const { container } = render(<WebPushCard />);
    expect(container.querySelector('[data-settings="web-push-card"]')).not.toBeNull();
    const status = container.querySelector('[data-settings="web-push-status"]') as HTMLElement;
    expect(status.getAttribute('data-supported')).toBe('false');
    expect(container.textContent).toContain('VAPID');
    expect(container.querySelector('[data-settings="web-push-toggle"]')).toBeNull();
  });

  it('доступен: кнопка 44px включает web push и показывает статус', async () => {
    wp.capability = {
      supported: true,
      reason: 'ok',
      hasVapidKey: true,
      cloudConfigured: true,
      hasToken: true,
    };
    const { container } = render(<WebPushCard />);
    const btn = container.querySelector('[data-settings="web-push-toggle"]') as HTMLButtonElement;
    expect(btn).not.toBeNull();
    expect(btn.style.minHeight).toBe('44px');
    fireEvent.click(btn);
    await waitFor(() => expect(wp.enableCalls).toBe(1));
    await waitFor(() => expect(container.textContent).toContain('Web push включён'));
    expect(
      (container.querySelector('[data-settings="web-push-status"]') as HTMLElement).getAttribute('data-enabled'),
    ).toBe('true');
  });

  it('ошибка сервера показывается честно (role=alert, без ложного включения)', async () => {
    wp.capability = {
      supported: true,
      reason: 'ok',
      hasVapidKey: true,
      cloudConfigured: true,
      hasToken: true,
    };
    wp.syncResult = false;
    const { container } = render(<WebPushCard />);
    fireEvent.click(container.querySelector('[data-settings="web-push-toggle"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-settings="web-push-error"]')).not.toBeNull());
    expect(wp.enabled).toBe(false);
  });
});

describe('ProfilePrivacyCard', () => {
  it('без сервера: активен только private, friends/public disabled с причиной', () => {
    const { container } = render(<ProfilePrivacyCard />);
    expect(container.querySelector('[data-settings="privacy-card"]')).not.toBeNull();
    expect(container.textContent).toContain('Приватность профиля');
    const options = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-settings="privacy-option"]'));
    expect(options.map((b) => b.getAttribute('data-level'))).toEqual(['private', 'friends', 'public']);
    expect(options[0].getAttribute('aria-checked')).toBe('true');
    expect(options[0].disabled).toBe(false);
    expect(options[1].disabled).toBe(true);
    expect(options[2].disabled).toBe(true);
    expect(options[1].style.minHeight).toBe('44px');
    expect(container.textContent).toContain('server_disabled');
  });

  it('серверный путь: выбор friends вызывает setPrivacyLevel и показывает статус', async () => {
    priv.serverBacked = true;
    priv.enforceable = ['private', 'friends', 'public'];
    priv.reason = 'ok';
    const { container } = render(<ProfilePrivacyCard />);
    const friends = container.querySelector(
      '[data-settings="privacy-option"][data-level="friends"]',
    ) as HTMLButtonElement;
    expect(friends.disabled).toBe(false);
    fireEvent.click(friends);
    await waitFor(() => expect(priv.calls).toEqual(['friends']));
    await waitFor(() => expect(container.textContent).toContain('Уровень видимости: Друзья'));
    expect((container.querySelector('[data-settings="privacy-current"]') as HTMLElement).textContent).toBe('Друзья');
  });
});
