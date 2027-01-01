/**
 * sup-medtimer-ui.test.tsx — волна 28 / D-01: бейджи «Заканчивается» /
 * «Истёк срок годности» и поля medTimer-настроек в дневнике БАД.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { SupMedTimerBadges, SupplementComplianceCard } from '../SupplementComplianceCard';
import { SupportDiaryView } from '../SupportDiaryView';
import type { SupReminderSettings } from '../../../../core/support-reminders';

const base: SupReminderSettings = { enabled: true, time: '08:00', smartEnabled: false, smartTime: '08:00' };

describe('SupMedTimerBadges', () => {
  afterEach(() => cleanup());

  it('бейджи «Заканчивается» и «Истёк срок годности»', () => {
    const { container } = render(
      <SupMedTimerBadges
        settings={{ ...base, refill: { amount: 3, threshold: 5, unit: 'таб.' }, expiresAt: '2026-12-20' }}
        now={new Date(2026, 11, 21, 12, 0, 0)}
      />,
    );
    expect(container.textContent).toContain('Заканчивается');
    expect(container.textContent).toContain('3 таб.');
    expect(container.textContent).toContain('Истёк срок годности');
    expect(container.querySelector('[data-sup="medtimer-badge-refill"]')?.getAttribute('data-status')).toBe('refill');
    expect(container.querySelector('[data-sup="medtimer-badge-expiry"]')?.getAttribute('data-status')).toBe('expired');
  });

  it('«Истекает срок годности» за 7 дней; остаток выше порога — без бейджа', () => {
    const { container } = render(
      <SupMedTimerBadges
        settings={{ ...base, refill: { amount: 10, threshold: 5 }, expiresAt: '2026-12-25' }}
        now={new Date(2026, 11, 21, 12, 0, 0)}
      />,
    );
    expect(container.textContent).toContain('Истекает срок годности через 4 дн.');
    expect(container.textContent).not.toContain('Заканчивается');
    expect(container.querySelector('[data-sup="medtimer-badge-expiry"]')?.getAttribute('data-status')).toBe('expiring');
  });

  it('пустые/далёкие настройки → бейджей нет', () => {
    const { container } = render(
      <SupMedTimerBadges
        settings={{ ...base, refill: { amount: 10, threshold: 5 }, expiresAt: '2027-01-30' }}
        now={new Date(2026, 11, 21, 12, 0, 0)}
      />,
    );
    expect(container.querySelector('[data-sup="medtimer-badges"]')).toBeNull();
    expect(container.textContent).toBe('');
  });
});

describe('SupplementComplianceCard: бейджи medTimer', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('показывает бейдж «Заканчивается» из переданных настроек', () => {
    const { container } = render(
      <SupplementComplianceCard
        planSubs={['test_mag']}
        reminderSettings={{ ...base, refill: { amount: 2, threshold: 5, unit: 'капс.' } }}
      />,
    );
    expect(container.querySelector('[data-sup="medtimer-badge-refill"]')).not.toBeNull();
    expect(container.textContent).toContain('Заканчивается');
  });

  it('читает настройки из he_sup_reminder_v1, если проп не передан', () => {
    localStorage.setItem('he_sup_reminder_v1', JSON.stringify({ ...base, expiresAt: '2020-01-01' }));
    const { container } = render(<SupplementComplianceCard planSubs={['test_mag']} />);
    expect(container.querySelector('[data-sup="medtimer-badge-expiry"]')?.getAttribute('data-status')).toBe('expired');
    expect(container.textContent).toContain('Истёк срок годности');
  });
});

describe('SupportDiaryView: поля medTimer-настроек и бейджи', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('he_support_plan_result', JSON.stringify(['test_mag']));
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('блок появляется при включённых напоминаниях и сохраняет все поля в he_sup_reminder_v1', () => {
    const { container } = render(<SupportDiaryView s={{}} />);
    expect(container.querySelector('[data-sup="medtimer-settings"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-sup-reminder-toggle]') as HTMLButtonElement);
    expect(container.querySelector('[data-sup="medtimer-settings"]')).not.toBeNull();

    fireEvent.change(container.querySelector('[data-sup="refill-amount"]') as HTMLInputElement, {
      target: { value: '3' },
    });
    fireEvent.change(container.querySelector('[data-sup="refill-threshold"]') as HTMLInputElement, {
      target: { value: '5' },
    });
    fireEvent.change(container.querySelector('[data-sup="refill-unit"]') as HTMLInputElement, {
      target: { value: 'таб.' },
    });
    fireEvent.change(container.querySelector('[data-sup="expiry-date"]') as HTMLInputElement, {
      target: { value: '2020-01-01' },
    });
    fireEvent.change(container.querySelector('[data-sup="snooze-minutes"]') as HTMLInputElement, {
      target: { value: '15' },
    });
    fireEvent.click(container.querySelector('[data-sup-weekend-day="6"]') as HTMLButtonElement);
    fireEvent.change(container.querySelector('[data-sup="weekend-start"]') as HTMLInputElement, {
      target: { value: '08:00' },
    });
    fireEvent.change(container.querySelector('[data-sup="weekend-end"]') as HTMLInputElement, {
      target: { value: '10:00' },
    });
    fireEvent.change(container.querySelector('[data-sup="window-start"]') as HTMLInputElement, {
      target: { value: '08:00' },
    });
    fireEvent.change(container.querySelector('[data-sup="window-end"]') as HTMLInputElement, {
      target: { value: '20:00' },
    });
    fireEvent.change(container.querySelector('[data-sup="window-every-hours"]') as HTMLInputElement, {
      target: { value: '6' },
    });

    const stored = JSON.parse(localStorage.getItem('he_sup_reminder_v1') || '{}');
    expect(stored.enabled).toBe(true);
    expect(stored.refill).toEqual({ amount: 3, threshold: 5, unit: 'таб.' });
    expect(stored.expiresAt).toBe('2020-01-01');
    expect(stored.snoozeMinutes).toBe(15);
    expect(stored.weekendDays).toEqual([6]);
    expect(stored.weekendStart).toBe('08:00');
    expect(stored.weekendEnd).toBe('10:00');
    expect(stored.windowStart).toBe('08:00');
    expect(stored.windowEnd).toBe('20:00');
    expect(stored.windowEveryHours).toBe(6);

    // превью слотов окна и бейджи в карточке напоминаний
    expect(container.querySelector('[data-sup="window-slots-preview"]')?.textContent).toContain('08:00, 14:00, 20:00');
    expect(container.textContent).toContain('Заканчивается');
    expect(container.textContent).toContain('Истёк срок годности');
  });
});
