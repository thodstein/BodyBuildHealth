/**
 * use-label-scan-desktop.test.tsx — Windows desktop:
 *  - кнопка сканирования штрихкода не упирается в «нативный сканер недоступен»,
 *    а выбирает фото и декодирует Html5Qrcode.scanFile;
 *  - таймаут OCR на desktop — 170 с (как веб-ветка с офлайн-фолбэком).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const PHOTO_DATA_URL = 'data:image/png;base64,AAAA';

const bridgeMock = vi.hoisted(() => ({
  pickCameraPhoto: vi.fn(),
  pickPhoto: vi.fn(),
  pickBarcodePhoto: vi.fn(),
  scanNativeBarcode: vi.fn(),
}));

vi.mock('../../../../../../core/native-bridge', () => bridgeMock);

const ocrMock = vi.hoisted(() => ({
  processUploadedFile: vi.fn(),
}));

vi.mock('../../../../../../core/ocr-engine', () => ocrMock);

const visionMock = vi.hoisted(() => ({
  recognizeFoodPhoto: vi.fn(),
  isFoodVisionAvailable: vi.fn(() => false),
  mapLabelPayloadToNutritionLabel: vi.fn(),
}));

vi.mock('../../../../../../engines/food-vision.engine', () => visionMock);

const h5 = vi.hoisted(() => ({
  scanFile: vi.fn(),
  clear: vi.fn(),
}));

vi.mock('html5-qrcode', () => ({
  Html5Qrcode: class {
    scanFile = h5.scanFile;
    clear = h5.clear;
  },
}));

import { resetAppPlatformCache } from '../../../../../../core/app-platform';
import { useLabelScan } from '../useLabelScan';

function setup() {
  const toast = vi.fn();
  const queued: unknown[] = [];
  const hook = renderHook(() => useLabelScan({ showToast: toast, onAddToQueue: (entry) => queued.push(entry) }));
  return { ...hook, toast, queued };
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  (window as unknown as { heDesktop?: { isDesktop: boolean } }).heDesktop = { isDesktop: true };
  resetAppPlatformCache();
  bridgeMock.pickCameraPhoto.mockReset().mockResolvedValue({ uri: PHOTO_DATA_URL, format: 'jpeg' });
  bridgeMock.pickPhoto.mockReset().mockResolvedValue({ uri: PHOTO_DATA_URL, format: 'jpeg' });
  bridgeMock.pickBarcodePhoto.mockReset().mockResolvedValue(null);
  bridgeMock.scanNativeBarcode.mockReset().mockResolvedValue({ status: 'unavailable' });
  ocrMock.processUploadedFile.mockReset();
  visionMock.recognizeFoodPhoto.mockReset();
  visionMock.isFoodVisionAvailable.mockReset().mockReturnValue(false);
  h5.scanFile.mockReset();
  h5.clear.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  delete (window as unknown as { heDesktop?: unknown }).heDesktop;
  resetAppPlatformCache();
});

describe('useLabelScan на Windows desktop', () => {
  it('1. скан штрихкода: фото из файла → Html5Qrcode.scanFile → код в черновике', async () => {
    bridgeMock.pickBarcodePhoto.mockResolvedValueOnce({ uri: PHOTO_DATA_URL, format: 'png' });
    h5.scanFile.mockResolvedValueOnce('4601234567890');
    const { result, toast } = setup();

    act(() => result.current.openManualDraft());
    await act(async () => {
      result.current.handleLabelBarcodeScan();
    });

    await waitFor(() => expect(result.current.labelDraft?.barcode).toBe('4601234567890'));
    expect(result.current.labelError).toBe('');
    expect(result.current.labelBarcodeLoading).toBe(false);
    expect(bridgeMock.pickBarcodePhoto).toHaveBeenCalledTimes(1);
    expect(bridgeMock.scanNativeBarcode).not.toHaveBeenCalled();
    expect(h5.scanFile).toHaveBeenCalledTimes(1);
    expect(h5.scanFile.mock.calls[0][0]).toBeInstanceOf(File);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Штрихкод считан'));
  });

  it('2. отмена выбора фото — тихо, без ошибки и зависшего спиннера', async () => {
    bridgeMock.pickBarcodePhoto.mockResolvedValueOnce(null);
    const { result, toast } = setup();

    act(() => result.current.openManualDraft());
    await act(async () => {
      result.current.handleLabelBarcodeScan();
    });

    await waitFor(() => expect(bridgeMock.pickBarcodePhoto).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.labelBarcodeLoading).toBe(false));
    expect(result.current.labelError).toBe('');
    expect(toast).not.toHaveBeenCalledWith(expect.stringContaining('Штрихкод считан'));
  });

  it('3. нераспознанное фото — понятная ошибка, а не «нативный сканер недоступен»', async () => {
    bridgeMock.pickBarcodePhoto.mockResolvedValueOnce({ uri: PHOTO_DATA_URL, format: 'png' });
    h5.scanFile.mockRejectedValueOnce(new Error('no barcode'));
    const { result } = setup();

    act(() => result.current.openManualDraft());
    await act(async () => {
      result.current.handleLabelBarcodeScan();
    });

    await waitFor(() => expect(result.current.labelError).toMatch(/Штрихкод на фото не распознан/));
    expect(result.current.labelError).not.toMatch(/Нативный сканер недоступен/);
    expect(result.current.labelBarcodeLoading).toBe(false);
    expect(result.current.labelDraft?.barcode).toBe('');
  });

  it('4. таймаут OCR на desktop — 170 с, не 140 с', async () => {
    vi.useFakeTimers();
    ocrMock.processUploadedFile.mockImplementationOnce(() => new Promise(() => {}));
    const { result } = setup();

    act(() => {
      result.current.handleLabelCamera();
    });
    for (let i = 0; i < 20 && ocrMock.processUploadedFile.mock.calls.length === 0; i++) {
      await act(async () => {
        await Promise.resolve();
      });
    }
    expect(ocrMock.processUploadedFile).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(140_000);
    });
    expect(result.current.labelError).toBe('');
    expect(result.current.labelLoading).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(result.current.labelError).toContain('за 170 секунд');
    expect(result.current.labelError).not.toContain('снимок меньшего размера');
    expect(result.current.labelLoading).toBe(false);
  });
});
