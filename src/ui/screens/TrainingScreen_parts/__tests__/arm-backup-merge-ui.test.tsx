/**
 * arm-backup-merge-ui.test.tsx — P2-1 UI: слияние бэкапа с устройством по сущностям
 * в ArmBackupRestoreCard + EN-локализация карточки бэкапа.
 * Проверяет: предпросмотр не меняет Storage, применение пишет merged-данные и шлёт
 * события, health-consent гейт, EN-режим без кириллицы, RU-дефолт сохранён.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ArmBackupRestoreCard, ArmCoachWorkspaceCard, ArmProtocolImportCard } from '../arm-v3-tools';
import { setLocale } from '../../../../data/interactions-labels';
import { ARM_ANNOTATIONS_KEY } from '../../../../engines/arm/arm-annotations.engine';
import { ARM_CHECKIN_KEY } from '../../../../engines/arm/arm-weekly-checkin.engine';

const ann = (id: string, createdAt: string, text: string) => ({
  id,
  week: 1,
  sessionIndex: 0,
  exerciseName: 'Hook',
  kind: 'note',
  text,
  createdAt,
});

const checkin = (id: string, dateIso: string, energy010: number, week = 1) => ({
  id,
  week,
  dateIso,
  energy010,
});

function makeBackup(entries: Record<string, unknown>, exportedAt = '2026-12-27T10:00:00Z'): string {
  const raw: Record<string, string> = {};
  for (const [k, v] of Object.entries(entries)) raw[k] = typeof v === 'string' ? v : JSON.stringify(v);
  return JSON.stringify({ format: 'arm-backup', version: 1, exportedAt, entries: raw });
}

function loadBackup(container: HTMLElement, json: string) {
  const ta = container.querySelector(
    'textarea[aria-label="JSON бэкапа ARM"], textarea[aria-label="ARM backup JSON"]',
  ) as HTMLTextAreaElement;
  expect(ta).toBeTruthy();
  fireEvent.change(ta, { target: { value: json } });
  return ta;
}

beforeEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
  localStorage.setItem('he_arm_consent_v1', '1');
});

afterEach(() => {
  setLocale('ru');
  cleanup();
});

describe('ArmBackupRestoreCard: entity-level merge (P2-1)', () => {
  it('предпросмотр не меняет Storage, применение сливает и рассылает события', async () => {
    localStorage.setItem(ARM_ANNOTATIONS_KEY, JSON.stringify([ann('a1', '2026-12-18T00:00:00Z', 'old')]));
    const events: string[] = [];
    const onPlan = () => events.push('plan');
    const onRestored = () => events.push('restored');
    window.addEventListener('he-arm-plan-saved', onPlan);
    window.addEventListener('he-arm-storage-restored', onRestored);
    try {
      const { container } = render(<ArmBackupRestoreCard />);
      const json = makeBackup({
        [ARM_ANNOTATIONS_KEY]: [ann('a1', '2026-12-20T00:00:00Z', 'new'), ann('a2', '2026-12-20T00:00:00Z', 'added')],
      });
      loadBackup(container, json);
      // заметки — health-вид (ARM_HEALTH_STORAGE_KEYS): без согласия не сливаются
      fireEvent.click(container.querySelector('[data-arm="v3-backup-merge-consent"]')!);
      fireEvent.click(container.querySelector('[data-arm="v3-backup-merge-preview"]')!);
      const result = container.querySelector('[data-arm="v3-backup-merge-result"]')!;
      expect(result.textContent).toContain('Предпросмотр');
      expect(result.textContent).toContain('заметки');
      expect(result.textContent).toContain('будет обновлено');
      // Storage не изменён предпросмотром
      expect(JSON.parse(localStorage.getItem(ARM_ANNOTATIONS_KEY)!)).toHaveLength(1);
      expect(JSON.parse(localStorage.getItem(ARM_ANNOTATIONS_KEY)!)[0].text).toBe('old');
      expect(events).toEqual([]);

      fireEvent.click(container.querySelector('[data-arm="v3-backup-merge-apply"]')!);
      const applied = JSON.parse(localStorage.getItem(ARM_ANNOTATIONS_KEY)!);
      expect(applied.map((a: { id: string }) => a.id).sort()).toEqual(['a1', 'a2']);
      expect(applied.find((a: { id: string }) => a.id === 'a1').text).toBe('new');
      const resultAfter = container.querySelector('[data-arm="v3-backup-merge-result"]')!;
      expect(resultAfter.textContent).toContain('Слияние применено');
      expect(resultAfter.textContent).toContain('обновлено');
      expect(resultAfter.textContent).not.toContain('будет обновлено');
      await waitFor(() => expect(events).toContain('restored'));
      expect(events).toContain('plan');
    } finally {
      window.removeEventListener('he-arm-plan-saved', onPlan);
      window.removeEventListener('he-arm-storage-restored', onRestored);
    }
  });

  it('health-виды не сливаются без согласия; после переключателя согласия — сливаются', () => {
    localStorage.setItem(ARM_CHECKIN_KEY, JSON.stringify([checkin('c1', '2026-12-18', 4)]));
    const { container } = render(<ArmBackupRestoreCard />);
    const json = makeBackup({
      [ARM_CHECKIN_KEY]: [checkin('c1', '2026-12-20', 9), checkin('c2', '2026-12-21', 7, 2)],
    });
    loadBackup(container, json);

    fireEvent.click(container.querySelector('[data-arm="v3-backup-merge-apply"]')!);
    let panel = container.querySelector('[data-arm="v3-backup-merge-result"]')!;
    expect(panel.textContent).toContain('Health-виды не сливаются без согласия');
    expect(JSON.parse(localStorage.getItem(ARM_CHECKIN_KEY)!)).toEqual([checkin('c1', '2026-12-18', 4)]);

    const consent = container.querySelector('[data-arm="v3-backup-merge-consent"]') as HTMLButtonElement;
    expect(consent.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(consent);
    expect(consent.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(container.querySelector('[data-arm="v3-backup-merge-apply"]')!);
    panel = container.querySelector('[data-arm="v3-backup-merge-result"]')!;
    expect(panel.textContent).not.toContain('Health-виды не сливаются');
    const merged = JSON.parse(localStorage.getItem(ARM_CHECKIN_KEY)!);
    expect(merged.map((c: { id: string }) => c.id)).toEqual(['c2', 'c1']);
    expect(merged.find((c: { id: string }) => c.id === 'c1').energy010).toBe(9);
  });

  it('кнопки слияния выключены при пустом поле бэкапа; RU-дефолт карточки сохранён', () => {
    const { container } = render(<ArmBackupRestoreCard />);
    expect((container.querySelector('[data-arm="v3-backup-merge-preview"]') as HTMLButtonElement).disabled).toBe(true);
    expect((container.querySelector('[data-arm="v3-backup-merge-apply"]') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Создать бэкап' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Проверить JSON' })).toBeTruthy();
    expect(container.textContent).toContain('Слияние с другим устройством по сущностям (LWW)');
    expect(container.textContent).toContain('Согласие на health-данные (заметки, чек-ины, боль, профиль силы)');
  });

  it('без согласия ARM на устройстве (he_arm_consent_v1) health-виды не сливаются даже с тумблером + подсказка', () => {
    localStorage.removeItem('he_arm_consent_v1');
    localStorage.setItem(ARM_ANNOTATIONS_KEY, JSON.stringify([ann('a1', '2026-12-18T00:00:00Z', 'old')]));
    const { container } = render(<ArmBackupRestoreCard />);
    fireEvent.click(container.querySelector('[data-arm="v3-backup-merge-consent"]')!);
    expect(container.querySelector('[data-arm="v3-backup-merge-consent-hint"]')?.textContent).toContain(
      'Согласие ARM на устройстве не выдано',
    );
    loadBackup(container, makeBackup({ [ARM_ANNOTATIONS_KEY]: [ann('a1', '2026-12-20T00:00:00Z', 'new')] }));
    fireEvent.click(container.querySelector('[data-arm="v3-backup-merge-apply"]')!);
    expect(JSON.parse(localStorage.getItem(ARM_ANNOTATIONS_KEY)!)[0].text).toBe('old');
    const panel = container.querySelector('[data-arm="v3-backup-merge-result"]')!;
    expect(panel.textContent).toContain('Health-виды не сливаются без согласия');
  });
});

describe('ArmBackupRestoreCard: EN-режим', () => {
  it('карточка и результат слияния в EN без кириллицы', () => {
    setLocale('en');
    localStorage.setItem(ARM_ANNOTATIONS_KEY, JSON.stringify([ann('a1', '2026-12-18T00:00:00Z', 'old')]));
    const { container } = render(<ArmBackupRestoreCard />);
    expect(screen.getByRole('button', { name: 'Create backup' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Validate JSON' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Preview entity merge' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Apply entity merge' })).toBeTruthy();
    expect(container.textContent).toContain('Entity-level merge with another device (LWW)');
    expect(container.textContent).toContain('Consent for health data (notes, check-ins, pain, force profile)');
    expect(container.textContent).toContain('ARM data backup and restore');

    const json = makeBackup({
      [ARM_ANNOTATIONS_KEY]: [ann('a1', '2026-12-20T00:00:00Z', 'new')],
    });
    loadBackup(container, json);
    expect(container.textContent).not.toMatch(/[А-Яа-яЁё]/);
    fireEvent.click(container.querySelector('[data-arm="v3-backup-merge-preview"]')!);
    const result = container.querySelector('[data-arm="v3-backup-merge-result"]')!;
    expect(result.textContent).toContain('Preview');
    expect(result.textContent).toContain('notes');
    expect(result.textContent).not.toMatch(/[А-Яа-яЁё]/);
    const card = container.querySelector('[data-arm="v3-backup"]')!;
    expect(card.textContent).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('EN: ошибка некорректного бэкапа без кириллицы', () => {
    setLocale('en');
    const { container } = render(<ArmBackupRestoreCard />);
    loadBackup(container, '{oops');
    fireEvent.click(container.querySelector('[data-arm="v3-backup-merge-preview"]')!);
    const result = container.querySelector('[data-arm="v3-backup-merge-result"]')!;
    expect(result.textContent).toContain('Merge failed');
    expect(result.textContent).toContain('Errors:');
    expect(result.textContent).not.toMatch(/[А-Яа-яЁё]/);
    // «Проверить JSON» с битым бэкапом: сообщение и сводка в EN без кириллицы
    fireEvent.click(screen.getByRole('button', { name: 'Validate JSON' }));
    const card2 = container.querySelector('[data-arm="v3-backup"]')!;
    expect(card2.textContent).toContain('Invalid backup');
    expect(card2.textContent).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('EN: ошибки импорта коуч-воркспейса и протокола не текут русским текстом', () => {
    setLocale('en');
    const { container } = render(
      <>
        <ArmCoachWorkspaceCard />
        <ArmProtocolImportCard />
      </>,
    );
    // импорт битого JSON коуч-воркспейса
    const wsTa = container.querySelector('textarea[aria-label="Coach workspace JSON"]') as HTMLTextAreaElement;
    expect(wsTa).toBeTruthy();
    fireEvent.change(wsTa, { target: { value: '{oops' } });
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    // разбор «протокола» с ошибками (неизвестный формат)
    const protoTa = container.querySelector('textarea[aria-label="Protocol text"]') as HTMLTextAreaElement;
    expect(protoTa).toBeTruthy();
    fireEvent.change(protoTa, { target: { value: '??? not a protocol ???' } });
    fireEvent.click(screen.getByRole('button', { name: 'Parse text' }));
    const text = container.textContent || '';
    expect(text).not.toMatch(/[А-Яа-яЁё]/);
  });
});
