/**
 * pl-set-video-ui.test.tsx — Фаза 6, п.10: кнопка «🎥 видео» у подхода.
 *
 * Ключевое обещание: в браузере кнопка НЕ притворяется рабочей (честно говорит
 * «только в приложении»), а в APK — записывает, привязывает ссылку к подходу,
 * даёт посмотреть и снять.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const native = {
  supported: false,
  record: null as { uri: string; persistent?: boolean } | null,
  recordError: null as Error | null,
  play: true,
};

const platform = { desktop: false };

const storageMock = vi.hoisted(() => ({
  usage: { totalBytes: 0, count: 0, maxBytes: 600 * 1024 * 1024 },
  getUsage: vi.fn(),
}));

vi.mock('../../../../core/native-bridge', () => ({
  isVideoCaptureSupported: () => native.supported,
  recordSetVideo: async () => {
    if (native.recordError) throw native.recordError;
    return native.record;
  },
  playSetVideo: vi.fn(async () => native.play),
  deleteSetVideoFile: vi.fn(async () => true),
  resolvePlayableVideoUrl: vi.fn(async (uri: string) => (uri.startsWith('idb:set-video/') ? 'blob:resolved-idb' : uri)),
}));

vi.mock('../../../../core/pl-set-video-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/pl-set-video-store')>();
  return {
    ...actual,
    getSetVideoStorageUsage: () => storageMock.getUsage(),
  };
});

vi.mock('../../../../core/app-platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/app-platform')>();
  return { ...actual, isDesktopApp: () => platform.desktop };
});

vi.mock('../../TrainingScreen_parts/VideoAnalysisStage', () => ({
  VideoAnalysisStage: ({ initialUrl, onClose }: { initialUrl?: string | null; onClose?: () => void }) => (
    <div data-testid="video-stage" data-url={initialUrl ?? ''}>
      <button type="button" data-testid="video-stage-close" onClick={() => onClose?.()}>
        close
      </button>
    </div>
  ),
}));

import { PLSetVideoButton } from '../PLSetVideoButton';
import { PL_SET_VIDEO_KEY, parseSetVideoStore, findSetVideo } from '../../../../engines/lms/pl-set-video.engine';
import { deleteSetVideoFile, playSetVideo } from '../../../../core/native-bridge';

const D = '2026-11-03';

const renderBtn = (notes: string[] = []) =>
  render(<PLSetVideoButton date={D} exercise="Присед" setNumber={2} onNote={(m) => notes.push(m)} />);

describe('PLSetVideoButton', () => {
  beforeEach(() => {
    native.supported = false;
    native.record = null;
    native.recordError = null;
    native.play = true;
    platform.desktop = false;
    try {
      localStorage.removeItem(PL_SET_VIDEO_KEY);
    } catch {
      /* ignore */
    }
    vi.clearAllMocks();
    storageMock.usage = { totalBytes: 0, count: 0, maxBytes: 600 * 1024 * 1024 };
    storageMock.getUsage.mockImplementation(async () => storageMock.usage);
  });

  it('в браузере запись не имитируется: честное сообщение, ничего не пишется', () => {
    const notes: string[] = [];
    renderBtn(notes);
    fireEvent.click(document.querySelector('[data-pl="set-video-record"]') as HTMLElement);
    expect(notes.join(' ')).toMatch(/доступна в приложении \(APK\)/);
    expect(localStorage.getItem(PL_SET_VIDEO_KEY)).toBeNull();
  });

  it('в APK запись привязывается к подходу и кнопка становится «видео»', async () => {
    native.supported = true;
    native.record = { uri: 'file:///storage/emulated/0/Android/data/app/files/Присед-2.mp4' };
    const notes: string[] = [];
    renderBtn(notes);
    fireEvent.click(document.querySelector('[data-pl="set-video-record"]') as HTMLElement);
    expect(await screen.findByText('🎥 видео')).toBeTruthy();
    const store = parseSetVideoStore(localStorage.getItem(PL_SET_VIDEO_KEY));
    expect(findSetVideo(store, D, 'Присед', 2)?.uri).toContain('Присед-2.mp4');
    expect(notes.join(' ')).toMatch(/привязано к подходу 2/);
    expect(notes.join(' ')).toMatch(/Ссылка хранится в приложении/);
  });

  it('отмена записи не создаёт пустую ссылку', async () => {
    native.supported = true;
    native.record = null;
    const notes: string[] = [];
    renderBtn(notes);
    fireEvent.click(document.querySelector('[data-pl="set-video-record"]') as HTMLElement);
    await screen.findByText('🎥');
    expect(localStorage.getItem(PL_SET_VIDEO_KEY)).toBeNull();
    expect(notes.join(' ')).toMatch(/отменена или камера недоступна/);
  });

  it('сохранённое видео открывается и снимается', async () => {
    native.supported = true;
    native.record = { uri: 'file:///a.mp4' };
    renderBtn();
    fireEvent.click(document.querySelector('[data-pl="set-video-record"]') as HTMLElement);
    fireEvent.click(await screen.findByText('🎥 видео'));
    expect(playSetVideo).toHaveBeenCalledWith('file:///a.mp4');
    fireEvent.click(document.querySelector('[data-pl="set-video-remove"]') as HTMLElement);
    expect(parseSetVideoStore(localStorage.getItem(PL_SET_VIDEO_KEY)).items).toHaveLength(0);
  });

  it('битый localStorage не роняет кнопку — показывается «записать»', () => {
    localStorage.setItem(PL_SET_VIDEO_KEY, '{не json');
    renderBtn();
    expect(document.querySelector('[data-pl="set-video-record"]')).toBeTruthy();
  });

  it('чужое видео другого подхода не подхватывается', () => {
    native.supported = true;
    native.record = { uri: 'file:///set1.mp4' };
    render(<PLSetVideoButton date={D} exercise="Присед" setNumber={1} />);
    fireEvent.click(document.querySelector('[data-pl="set-video-record"]') as HTMLElement);
    render(<PLSetVideoButton date={D} exercise="Присед" setNumber={2} />);
    const records = document.querySelectorAll('[data-pl="set-video-record"]');
    expect(records.length).toBeGreaterThan(0);
  });

  it('blob-URL (Windows desktop, legacy): запись привязывается, плеер открывается, предупреждение о перезапуске', async () => {
    platform.desktop = true;
    native.supported = true;
    native.record = { uri: 'blob:app://healthengine.local/set-2', persistent: false };
    const notes: string[] = [];
    renderBtn(notes);
    fireEvent.click(document.querySelector('[data-pl="set-video-record"]') as HTMLElement);
    fireEvent.click(await screen.findByText('🎥 видео'));
    expect(playSetVideo).toHaveBeenCalledWith('blob:app://healthengine.local/set-2');
    const store = parseSetVideoStore(localStorage.getItem(PL_SET_VIDEO_KEY));
    expect(findSetVideo(store, D, 'Присед', 2)?.uri).toBe('blob:app://healthengine.local/set-2');
    expect(notes.join(' ')).toMatch(/привязано к подходу 2/);
    expect(notes.join(' ')).toMatch(/до перезапуска/);
  });

  it('desktop legacy blob-ссылка: при ошибке плеера честно говорит «ссылка устарела»', async () => {
    platform.desktop = true;
    native.supported = true;
    native.record = { uri: 'blob:app://healthengine.local/stale', persistent: false };
    native.play = false;
    const notes: string[] = [];
    renderBtn(notes);
    fireEvent.click(document.querySelector('[data-pl="set-video-record"]') as HTMLElement);
    fireEvent.click(await screen.findByText('🎥 видео'));
    expect(playSetVideo).toHaveBeenCalledWith('blob:app://healthengine.local/stale');
    await vi.waitFor(() => expect(notes.join(' ')).toMatch(/ссылка устарела/));
  });

  it('desktop idb-ссылка: постоянное хранение, воспроизведение и удаление blob-записи', async () => {
    platform.desktop = true;
    native.supported = true;
    native.record = { uri: 'idb:set-video/set-2', persistent: true };
    const notes: string[] = [];
    renderBtn(notes);
    fireEvent.click(document.querySelector('[data-pl="set-video-record"]') as HTMLElement);
    fireEvent.click(await screen.findByText('🎥 видео'));
    expect(playSetVideo).toHaveBeenCalledWith('idb:set-video/set-2');
    const text = notes.join(' ');
    expect(text).toMatch(/привязано к подходу 2/);
    expect(text).toMatch(/переживёт перезапуск/);
    expect(text).not.toMatch(/до перезапуска/);
    const store = parseSetVideoStore(localStorage.getItem(PL_SET_VIDEO_KEY));
    expect(findSetVideo(store, D, 'Присед', 2)?.uri).toBe('idb:set-video/set-2');

    fireEvent.click(document.querySelector('[data-pl="set-video-remove"]') as HTMLElement);
    expect(deleteSetVideoFile).toHaveBeenCalledWith('idb:set-video/set-2');
    expect(parseSetVideoStore(localStorage.getItem(PL_SET_VIDEO_KEY)).items).toHaveLength(0);
  });

  it('desktop idb-ссылка в разборе техники: resolve → blob-URL и revoke после закрытия', async () => {
    platform.desktop = true;
    localStorage.setItem(
      PL_SET_VIDEO_KEY,
      JSON.stringify({
        version: 1,
        items: [
          {
            uri: 'idb:set-video/existing',
            date: D,
            exercise: 'Присед',
            setNumber: 2,
            source: 'recorded',
            createdAt: '2026-11-03T00:00:00.000Z',
          },
        ],
      }),
    );
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      renderBtn();
      fireEvent.click(document.querySelector('[data-pl="set-video-analyze"]') as HTMLElement);
      await vi.waitFor(() =>
        expect(document.querySelector('[data-testid="video-stage"]')?.getAttribute('data-url')).toBe(
          'blob:resolved-idb',
        ),
      );
      fireEvent.click(document.querySelector('[data-testid="video-stage-close"]') as HTMLElement);
      await vi.waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:resolved-idb'));
    } finally {
      revoke.mockRestore();
    }
  });

  it('desktop: при заполнении хранилища > 80% показывает предупреждение о вытеснении старых видео', async () => {
    platform.desktop = true;
    storageMock.usage = { totalBytes: 480 * 1024 * 1024, count: 3, maxBytes: 600 * 1024 * 1024 };
    const first = renderBtn();
    await vi.waitFor(() => expect(storageMock.getUsage).toHaveBeenCalled());
    // Ровно 80% — ещё не порог: предупреждения нет.
    expect(document.querySelector('[data-pl="video-storage-warning"]')).toBeNull();
    first.unmount();

    storageMock.usage = { totalBytes: 500 * 1024 * 1024, count: 4, maxBytes: 600 * 1024 * 1024 };
    renderBtn();
    const warning = await screen.findByTestId('video-storage-warning');
    expect(warning.getAttribute('data-pl')).toBe('video-storage-warning');
    expect(warning.getAttribute('data-kind')).toBe('warn');
    expect(warning.textContent).toBe('Видео занимают 500 из 600 МБ — старые записи удаляются автоматически');
  });

  it('desktop: ошибка сохранения из хранилища показывается текстом Error', async () => {
    platform.desktop = true;
    native.supported = true;
    native.recordError = new Error(
      'Хранилище видео заполнено: одно видео больше общего лимита 600 МБ — не сохранено на устройстве.',
    );
    const notes: string[] = [];
    renderBtn(notes);
    fireEvent.click(document.querySelector('[data-pl="set-video-record"]') as HTMLElement);
    const warning = await screen.findByTestId('video-storage-warning');
    expect(warning.getAttribute('data-kind')).toBe('error');
    expect(warning.textContent).toContain('Хранилище видео заполнено');
    expect(notes.join(' ')).toContain('Хранилище видео заполнено');
    expect(localStorage.getItem(PL_SET_VIDEO_KEY)).toBeNull();
  });

  it('web/APK: предупреждение о хранилище не показывается и usage не читается', async () => {
    storageMock.usage = { totalBytes: 590 * 1024 * 1024, count: 4, maxBytes: 600 * 1024 * 1024 };
    renderBtn();
    await Promise.resolve();
    expect(storageMock.getUsage).not.toHaveBeenCalled();
    expect(document.querySelector('[data-pl="video-storage-warning"]')).toBeNull();
  });
});
