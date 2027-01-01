/**
 * native-bridge-desktop.test.ts — Windows desktop-ветки native-bridge:
 * уведомления/планировщик идут через desktop-мост, haptics/share — безопасный
 * no-op/фолбэк, файлы — через диалог сохранения, device info — версия exe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const desktopMocks = vi.hoisted(() => ({
  desktopNotify: vi.fn(async () => true),
  desktopScheduleNotification: vi.fn(async () => true),
  desktopScheduleRecurringNotification: vi.fn(async () => true),
  desktopCancelNotifications: vi.fn(async () => true),
  desktopSaveTextFile: vi.fn(async () => ({ saved: true, path: 'C:/out/file.txt' })),
  desktopWriteAppDataFile: vi.fn(async () => true),
  desktopReadAppDataFile: vi.fn(async () => '{"ok":true}'),
  desktopGetInfo: vi.fn(async () => ({
    version: '3.0.54',
    name: 'Health Engine',
    platform: 'win32',
    arch: 'x64',
    osVersion: '10.0.19045',
    electron: '45.8.2',
    chrome: '142.0.0.0',
    isPackaged: true,
    userData: 'C:/data',
  })),
}));

const storeControl = vi.hoisted(() => ({ failNextSave: false }));

vi.mock('../app-platform', () => ({
  isCapacitorNative: () => false,
  isDesktopApp: () => true,
  isNativeApp: () => false,
}));

vi.mock('../desktop-bridge', () => desktopMocks);

vi.mock('../pl-set-video-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../pl-set-video-store')>();
  return {
    ...actual,
    saveSetVideoBlob: async (blob: Blob, meta?: Parameters<typeof actual.saveSetVideoBlob>[1]) => {
      if (storeControl.failNextSave) {
        storeControl.failNextSave = false;
        throw new Error('Хранилище недоступно');
      }
      return actual.saveSetVideoBlob(blob, meta);
    },
  };
});

import {
  __resetPlSetVideoStoreForTests,
  getSetVideoBlob,
  isSetVideoUri,
  saveSetVideoBlob,
} from '../pl-set-video-store';
import {
  cancelLocalNotification,
  cancelScheduledReminders,
  cancelScheduledRemindersStrict,
  deleteSetVideoFile,
  getDeviceInfo,
  haptics,
  isVideoCaptureSupported,
  loadNativeJsonBackup,
  notifyLocal,
  playSetVideo,
  recordSetVideo,
  resolvePlayableVideoUrl,
  restAlarmStatus,
  saveNativeJsonBackup,
  saveTextFile,
  scheduleDailyReminders,
  scheduleLocalNotificationAt,
  scheduleWeeklyReminders,
  shareText,
} from '../native-bridge';

function resetDesktopMedia(): void {
  try {
    delete (window as unknown as { MediaRecorder?: unknown }).MediaRecorder;
  } catch {
    /* ignore */
  }
  try {
    delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
  } catch {
    /* ignore */
  }
  document.querySelectorAll('[data-he-desktop-recorder],[data-he-desktop-player]').forEach((el) => el.remove());
}

function installFakeCamera() {
  const stopTrack = vi.fn();
  const fakeStream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
  const getUserMedia = vi.fn(async () => fakeStream);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });
  const instances: Array<{ state: string; options?: MediaRecorderOptions }> = [];
  class FakeMediaRecorder {
    static isTypeSupported = vi.fn(() => true);
    state = 'inactive';
    mimeType = 'video/webm';
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(
      public stream: MediaStream,
      public options?: MediaRecorderOptions,
    ) {
      instances.push(this);
    }
    start() {
      this.state = 'recording';
    }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['video-bytes'], { type: 'video/webm' }) });
      this.onstop?.();
    }
  }
  (window as unknown as { MediaRecorder?: unknown }).MediaRecorder = FakeMediaRecorder;
  return { stopTrack, getUserMedia, instances };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetDesktopMedia();
  __resetPlSetVideoStoreForTests();
  storeControl.failNextSave = false;
});

afterEach(() => {
  vi.clearAllMocks();
  resetDesktopMedia();
  __resetPlSetVideoStoreForTests();
  storeControl.failNextSave = false;
});

describe('native-bridge на Windows desktop', () => {
  it('1. уведомления и разовые напоминания уходят в desktop-мост', async () => {
    expect(await notifyLocal('Заголовок', 'Текст')).toBe(true);
    expect(desktopMocks.desktopNotify).toHaveBeenCalledWith('Заголовок', 'Текст');

    const at = Date.now() + 60_000;
    expect(await scheduleLocalNotificationAt(101, 'T', 'B', at)).toBe(true);
    expect(desktopMocks.desktopScheduleNotification).toHaveBeenCalledWith(101, 'T', 'B', at);

    // прошлое время не планируется
    expect(await scheduleLocalNotificationAt(102, 'T', 'B', Date.now() - 1)).toBe(false);
    expect(desktopMocks.desktopScheduleNotification).toHaveBeenCalledTimes(1);
  });

  it('2. weekly/daily/отмена маршрутизируются в desktop-планировщик', async () => {
    const weekly = await scheduleWeeklyReminders([
      { id: 1, weekday: 2, hour: 9, minute: 30, title: 'A', body: 'B' },
      { id: 2, weekday: 5, hour: 10, minute: 0, title: 'C', body: 'D' },
    ]);
    expect(weekly).toBe(2);
    expect(desktopMocks.desktopScheduleRecurringNotification).toHaveBeenNthCalledWith(1, {
      id: 1,
      title: 'A',
      body: 'B',
      repeat: 'weekly',
      hour: 9,
      minute: 30,
      weekday: 2,
    });

    const daily = await scheduleDailyReminders([{ id: 3, hour: 8, minute: 15, title: 'E', body: 'F' }]);
    expect(daily).toBe(1);
    expect(desktopMocks.desktopScheduleRecurringNotification).toHaveBeenLastCalledWith({
      id: 3,
      title: 'E',
      body: 'F',
      repeat: 'daily',
      hour: 8,
      minute: 15,
    });

    expect(await cancelLocalNotification(3.9)).toBe(true);
    expect(desktopMocks.desktopCancelNotifications).toHaveBeenLastCalledWith([3]);
    await cancelScheduledReminders([1, 2]);
    expect(desktopMocks.desktopCancelNotifications).toHaveBeenLastCalledWith([1, 2]);
    await expect(cancelScheduledRemindersStrict([4, 5])).resolves.toBe(true);
    expect(desktopMocks.desktopCancelNotifications).toHaveBeenLastCalledWith([4, 5]);

    await expect(restAlarmStatus()).resolves.toEqual({ permission: 'granted', exact: 'granted' });
  });

  it('3. файлы/бэкапы/device info: системный диалог и версия exe', async () => {
    await expect(saveTextFile('report.csv', 'a;b')).resolves.toBe(true);
    expect(desktopMocks.desktopSaveTextFile).toHaveBeenCalledWith('report.csv', 'a;b');
    await expect(saveNativeJsonBackup('backup.json', { a: 1 })).resolves.toBe(true);
    expect(desktopMocks.desktopWriteAppDataFile).toHaveBeenCalledWith('backup.json', '{"a":1}');
    await expect(loadNativeJsonBackup('backup.json')).resolves.toEqual({ ok: true });
    await expect(getDeviceInfo()).resolves.toEqual({
      platform: 'win32',
      model: 'Desktop',
      osVersion: '10.0.19045',
      appVersion: '3.0.54',
    });
  });

  it('4. haptics — no-op; D-28: shareText на desktop копирует текст в буфер обмена', async () => {
    await expect(haptics('heavy')).resolves.toBeUndefined();

    const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      // Clipboard API доступен — пишем title/text/url через перевод строки.
      await expect(shareText({ title: 'T', text: 'B', url: 'https://x' })).resolves.toBe(true);
      expect(writeText).toHaveBeenCalledWith('T\nB\nhttps://x');
      writeText.mockClear();

      // Clipboard API недоступен → fallback textarea + execCommand('copy').
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
      const execCommand = vi.fn(() => true);
      (document as unknown as { execCommand?: unknown }).execCommand = execCommand;
      try {
        await expect(shareText({ title: 'T', text: 'B' })).resolves.toBe(true);
        expect(execCommand).toHaveBeenCalledWith('copy');
      } finally {
        delete (document as unknown as { execCommand?: unknown }).execCommand;
      }

      // Нет ни Clipboard API, ни execCommand → честный false (без «успеха»).
      await expect(shareText({ title: 'T', text: 'B' })).resolves.toBe(false);
      // Пустой payload без текста → false.
      await expect(shareText({})).resolves.toBe(false);
    } finally {
      if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
      else delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    }
  });

  it('5. запись видео на desktop доступна только при getUserMedia + MediaRecorder', () => {
    expect(isVideoCaptureSupported()).toBe(false);

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn() },
    });
    expect(isVideoCaptureSupported()).toBe(false);

    (window as unknown as { MediaRecorder?: unknown }).MediaRecorder = class {};
    expect(isVideoCaptureSupported()).toBe(true);
  });

  it('6. recordSetVideo пишет через getUserMedia + MediaRecorder и сохраняет Blob в IndexedDB (idb-URI)', async () => {
    const { stopTrack, getUserMedia, instances } = installFakeCamera();

    const pending = recordSetVideo();
    await vi.waitFor(() => expect(document.querySelector('[data-he-desktop-recorder]')).not.toBeNull());
    expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: false }));
    expect(instances).toHaveLength(1);
    expect(instances[0].state).toBe('recording');

    (document.querySelector('[data-he-desktop-recorder-stop]') as HTMLElement).click();
    const result = await pending;
    expect(result?.uri).toMatch(/^idb:set-video\//);
    expect(result?.persistent).toBe(true);
    expect(isSetVideoUri(result?.uri)).toBe(true);
    const savedBlob = await getSetVideoBlob(result?.uri ?? '');
    expect(savedBlob).toBeInstanceOf(Blob);
    expect(savedBlob?.type).toBe('video/webm');
    expect(savedBlob?.size).toBeGreaterThan(0);
    expect(stopTrack).toHaveBeenCalled();
    expect(document.querySelector('[data-he-desktop-recorder]')).toBeNull();
  });

  it('6b. recordSetVideo: сбой IndexedDB откатывает на blob-URL с persistent:false', async () => {
    storeControl.failNextSave = true;
    const { stopTrack } = installFakeCamera();

    const pending = recordSetVideo();
    await vi.waitFor(() => expect(document.querySelector('[data-he-desktop-recorder]')).not.toBeNull());
    (document.querySelector('[data-he-desktop-recorder-stop]') as HTMLElement).click();
    const result = await pending;
    expect(result?.uri).toMatch(/^blob:/);
    expect(result?.persistent).toBe(false);
    expect(isSetVideoUri(result?.uri)).toBe(false);
    expect(stopTrack).toHaveBeenCalled();
    expect(document.querySelector('[data-he-desktop-recorder]')).toBeNull();
  });

  it('7. recordSetVideo: отмена и отказ камеры дают null без зависшего оверлея', async () => {
    const { stopTrack, getUserMedia } = installFakeCamera();

    const cancelled = recordSetVideo();
    await vi.waitFor(() => expect(document.querySelector('[data-he-desktop-recorder]')).not.toBeNull());
    (document.querySelector('[data-he-desktop-recorder-cancel]') as HTMLElement).click();
    await expect(cancelled).resolves.toBeNull();
    expect(stopTrack).toHaveBeenCalled();
    expect(document.querySelector('[data-he-desktop-recorder]')).toBeNull();

    getUserMedia.mockRejectedValueOnce(new Error('Permission denied'));
    await expect(recordSetVideo()).resolves.toBeNull();
    expect(document.querySelector('[data-he-desktop-recorder]')).toBeNull();
  });

  it('8. playSetVideo/resolvePlayableVideoUrl принимают blob:/data: на desktop', async () => {
    const blobUrl = 'blob:app://healthengine.local/video-1';
    const dataUrl = 'data:video/webm;base64,AAAA';
    await expect(resolvePlayableVideoUrl(blobUrl)).resolves.toBe(blobUrl);
    await expect(resolvePlayableVideoUrl(dataUrl)).resolves.toBe(dataUrl);
    await expect(resolvePlayableVideoUrl('file:///C:/secret.mp4')).resolves.toBeNull();

    const pending = playSetVideo(blobUrl);
    await vi.waitFor(() => expect(document.querySelector('[data-he-desktop-player]')).not.toBeNull());
    const video = document.querySelector('[data-he-desktop-player-video]') as HTMLVideoElement;
    expect(video.getAttribute('src')).toBe(blobUrl);
    video.dispatchEvent(new Event('loadedmetadata'));
    await expect(pending).resolves.toBe(true);
    (document.querySelector('[data-he-desktop-player-close]') as HTMLElement).click();
    expect(document.querySelector('[data-he-desktop-player]')).toBeNull();

    // Битый blob-URL: ошибка загрузки → false и плеер закрыт.
    const broken = playSetVideo('blob:app://healthengine.local/dead');
    await vi.waitFor(() => expect(document.querySelector('[data-he-desktop-player]')).not.toBeNull());
    const brokenVideo = document.querySelector('[data-he-desktop-player-video]') as HTMLVideoElement;
    brokenVideo.dispatchEvent(new Event('error'));
    await expect(broken).resolves.toBe(false);
    expect(document.querySelector('[data-he-desktop-player]')).toBeNull();
  });

  it('8b. idb-ссылка на desktop: resolve → blob-URL, play открывает плеер и освобождает URL после закрытия', async () => {
    const saved = await saveSetVideoBlob(new Blob(['persisted-video'], { type: 'video/webm' }));
    expect(isSetVideoUri(saved.uri)).toBe(true);
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:jsdom-resolved-idb');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      await expect(resolvePlayableVideoUrl(saved.uri)).resolves.toBe('blob:jsdom-resolved-idb');
      expect(create).toHaveBeenCalledTimes(1);
      await expect(resolvePlayableVideoUrl('idb:set-video/missing')).resolves.toBeNull();
      await expect(playSetVideo('idb:set-video/missing')).resolves.toBe(false);
      expect(document.querySelector('[data-he-desktop-player]')).toBeNull();

      const pending = playSetVideo(saved.uri);
      await vi.waitFor(() => expect(document.querySelector('[data-he-desktop-player]')).not.toBeNull());
      const video = document.querySelector('[data-he-desktop-player-video]') as HTMLVideoElement;
      expect(video.getAttribute('src')).toBe('blob:jsdom-resolved-idb');
      video.dispatchEvent(new Event('loadedmetadata'));
      await expect(pending).resolves.toBe(true);
      expect(revoke).not.toHaveBeenCalled();
      (document.querySelector('[data-he-desktop-player-close]') as HTMLElement).click();
      expect(revoke).toHaveBeenCalledWith('blob:jsdom-resolved-idb');
      expect(document.querySelector('[data-he-desktop-player]')).toBeNull();
    } finally {
      create.mockRestore();
      revoke.mockRestore();
    }
  });

  it('9. deleteSetVideoFile на desktop освобождает blob-URL и удаляет idb-запись', async () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      await expect(deleteSetVideoFile('blob:app://healthengine.local/video-1')).resolves.toBe(true);
      expect(revoke).toHaveBeenCalledWith('blob:app://healthengine.local/video-1');
      await expect(deleteSetVideoFile('file:///a.mp4')).resolves.toBe(false);
      const saved = await saveSetVideoBlob(new Blob(['to-delete'], { type: 'video/webm' }));
      await expect(deleteSetVideoFile(saved.uri)).resolves.toBe(true);
      await expect(getSetVideoBlob(saved.uri)).resolves.toBeNull();
      await expect(deleteSetVideoFile(saved.uri)).resolves.toBe(false);
      expect(revoke).not.toHaveBeenCalledWith(saved.uri);
    } finally {
      revoke.mockRestore();
    }
  });
});
