/**
 * huawei-wearable-sync-bar.test.tsx — Huawei Health как явный источник импорта
 * в BbWearableSyncBar: подпись источника, инструкция Huawei, выбор источника
 * и сохранение записей с source='huawei_health'.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { BbWearableSyncBar } from '../BbWearableSyncBar';
import { WEARABLE_DAILY_KEY } from '../../../../core/health-telemetry-bridge';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('BbWearableSyncBar — Huawei Health', () => {
  it('показывает источник Huawei Health и импортирует CSV с source=huawei_health', () => {
    const { container } = render(
      <BbWearableSyncBar
        wearableData={{ morningHRV: 60, restingHR: 55, sleepHours: 7.5, date: '2026-12-20', source: 'huawei_health' }}
      />,
    );

    expect(container.textContent).toContain('Huawei Health');
    const sourceEl = container.querySelector('[data-bb="wearable-source"]');
    expect(sourceEl).not.toBeNull();
    expect(sourceEl?.textContent).toContain('Источник: Huawei Health');
    expect(sourceEl?.textContent).toContain('2026-12-20');

    const toggle = container.querySelector('[data-bb="wearable-import-toggle"]') as HTMLButtonElement;
    expect(toggle).not.toBeNull();
    fireEvent.click(toggle);

    const drawer = container.querySelector('[data-bb="wearable-import-drawer"]');
    expect(drawer).not.toBeNull();
    expect(drawer?.textContent).toContain('Huawei Health');
    expect(drawer?.textContent).toContain('date,hrv,rhr,sleep,steps');
    expect(drawer?.textContent).toContain('Запросить данные');
    expect(drawer?.textContent).toContain('Health Connect');
    expect(container.querySelector('select')).toBeNull();

    const huaweiChip = container.querySelector('[data-bb="wearable-import-source-huawei_health"]') as HTMLButtonElement;
    expect(huaweiChip).not.toBeNull();
    expect(huaweiChip.style.minHeight).toBe('44px');
    fireEvent.click(huaweiChip);
    expect(huaweiChip.getAttribute('aria-pressed')).toBe('true');

    const textarea = container.querySelector('[data-bb="wearable-import-textarea"]') as HTMLTextAreaElement;
    expect(textarea).not.toBeNull();
    fireEvent.change(textarea, {
      target: { value: 'date,hrv,rhr,sleep,steps\n2026-12-20,66,54,7.8,8200' },
    });

    const applyBtn = container.querySelector('[data-bb="wearable-import-apply"]') as HTMLButtonElement;
    expect(applyBtn).not.toBeNull();
    fireEvent.click(applyBtn);

    const saved = JSON.parse(localStorage.getItem(WEARABLE_DAILY_KEY) || '{}');
    expect(saved.source).toBe('huawei_health');
    expect(saved.morningHRV).toBe(66);
    expect(saved.restingHR).toBe(54);
    expect(saved.sleepHours).toBe(7.8);
    expect(saved.steps).toBe(8200);
    expect(container.querySelector('[data-bb="wearable-sync-status"]')?.textContent).toContain('Huawei Health');
  });

  it('при отказе хранилища не врёт «Импортировано», а показывает ошибку и не закрывает импорт', () => {
    const { container } = render(<BbWearableSyncBar wearableData={null} />);
    fireEvent.click(container.querySelector('[data-bb="wearable-import-toggle"]') as HTMLElement);
    const textarea = container.querySelector('[data-bb="wearable-import-textarea"]') as HTMLTextAreaElement;
    fireEvent.change(textarea, {
      target: { value: 'date,hrv,rhr,sleep,steps\n2026-12-20,66,54,7.8,8200' },
    });
    const realSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === WEARABLE_DAILY_KEY) {
        const err = new Error('quota');
        err.name = 'QuotaExceededError';
        throw err;
      }
      realSet(key, value);
    });
    try {
      fireEvent.click(container.querySelector('[data-bb="wearable-import-apply"]') as HTMLElement);
      expect(container.querySelector('[data-bb="wearable-sync-status"]')?.textContent).toContain(
        'Не удалось сохранить',
      );
      expect(container.querySelector('[data-bb="wearable-import-drawer"]')).not.toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});
