/**
 * use-diary-queue-desktop-ocr.test.tsx — Windows desktop не убивает локальный
 * OCR на web-таймауте 45–55с: гонка/бэкап/жёсткий стоп сдвинуты на 150–170с,
 * а web и APK сохраняют прежние значения.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const platform = vi.hoisted(() => ({ desktop: true, native: false }));

vi.mock('../../../../../core/app-platform', () => ({
  isCapacitorNative: () => platform.native,
  isDesktopApp: () => platform.desktop,
  isNativeApp: () => false,
}));

const ocr = vi.hoisted(() => ({ processUploadedFile: vi.fn() }));
vi.mock('../../../../../core/ocr-engine', () => ({
  processUploadedFile: ocr.processUploadedFile,
}));

vi.mock('../../../../../engines/food-vision.engine', () => ({
  isFoodVisionAvailable: () => false,
  recognizeFoodOrLabel: vi.fn(),
  recognizeFoodPhoto: vi.fn(),
}));

vi.mock('../hooks/useLabelScan', () => ({
  useLabelScan: () => ({}),
}));

import { diaryOcrTimeouts, useDiaryQueue } from '../hooks/useDiaryQueue';

const DATE = '2026-11-20';
const MEAL = 'Обед';

function setup() {
  const { result } = renderHook(() =>
    useDiaryQueue({
      diaryData: {},
      selectedDate: DATE,
      mealType: MEAL,
      usdaFoods: [],
      saveDiary: vi.fn(),
      showToast: vi.fn(),
      bumpRefresh: vi.fn(),
      setShowBarcode: vi.fn(),
    }),
  );
  return result;
}

describe('desktop OCR таймауты дневника', () => {
  beforeEach(() => {
    platform.desktop = true;
    platform.native = false;
    ocr.processUploadedFile.mockReset();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('web и APK сохраняют прежние таймауты, desktop получает 150/160/170с', () => {
    expect(diaryOcrTimeouts('web')).toEqual({ raceMs: 45_000, backupMs: 50_000, hardMs: 55_000 });
    expect(diaryOcrTimeouts('native')).toEqual({ raceMs: 120_000, backupMs: 130_000, hardMs: 140_000 });
    expect(diaryOcrTimeouts('desktop')).toEqual({ raceMs: 150_000, backupMs: 160_000, hardMs: 170_000 });
  });

  it('desktop: локальный OCR не обрывается на 45с и получает 150с на ответ', async () => {
    let finish: (value: unknown) => void = () => {};
    ocr.processUploadedFile.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const result = setup();
    let upload: Promise<void> = Promise.resolve();
    act(() => {
      upload = result.current.handleOcrFileUpload(new File([new Uint8Array([1])], 'plate.jpg', { type: 'image/jpeg' }));
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(result.current.ocrFileLoading).toBe(true);
    expect(result.current.ocrError).toBe('');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(104_000);
    });
    expect(result.current.ocrFileLoading).toBe(true);
    expect(result.current.ocrError).toBe('');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(result.current.ocrError).toContain('150 секунд');
    expect(result.current.ocrFileLoading).toBe(false);
    await upload;
    finish({ text: '', labs: [], meals: [], warnings: [] });
  });
});
