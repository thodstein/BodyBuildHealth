import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import {
  CustomExerciseSheet,
  MAX_CUSTOM_MEDIA_BYTES,
  isAllowedMediaDataUrl,
  type CustomExerciseSaveDraft,
} from '../CustomExerciseSheet';

// Оборачиваем только stripImageMetadata, чтобы в тесте с ожиданием подменить
// её управляемым (deferred) Promise; в остальных тестах работает реальная функция.
const stripImageMetadataMock = vi.hoisted(() => vi.fn());
const actualStripRef = vi.hoisted(() => ({
  fn: null as null | ((dataUrl: string) => Promise<{ dataUrl: string; stripped: boolean }>),
}));
vi.mock('../../../../engines/studios/custom-exercise-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/studios/custom-exercise-store')>();
  actualStripRef.fn = actual.stripImageMetadata;
  stripImageMetadataMock.mockImplementation(actual.stripImageMetadata);
  return { ...actual, stripImageMetadata: stripImageMetadataMock };
});

beforeEach(() => {
  if (actualStripRef.fn) stripImageMetadataMock.mockImplementation(actualStripRef.fn);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('CustomExerciseSheet — чистый валидатор медиа', () => {
  it('принимает только base64 data URL изображения или видео', () => {
    expect(isAllowedMediaDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isAllowedMediaDataUrl('data:image/gif;base64,R0lGODlh')).toBe(true);
    expect(isAllowedMediaDataUrl('data:video/mp4;base64,AAAA')).toBe(true);

    expect(isAllowedMediaDataUrl('')).toBe(false);
    expect(isAllowedMediaDataUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedMediaDataUrl('data:text/html;base64,AAAA')).toBe(false);
    expect(isAllowedMediaDataUrl('data:image/png;base64,')).toBe(false);
    expect(isAllowedMediaDataUrl('https://example.com/a.png')).toBe(false);
  });
});

describe('CustomExerciseSheet — форма своего упражнения', () => {
  it('при open={false} ничего не рендерит', () => {
    const { container } = render(<CustomExerciseSheet open={false} onClose={() => {}} onSave={() => {}} />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('рендерит поля, механику кнопками с aria-pressed и заметку приватности без нативных контролов', () => {
    const { container } = render(<CustomExerciseSheet open onClose={() => {}} onSave={() => {}} />);

    expect(screen.getByRole('dialog', { name: 'Своё упражнение' })).toBeInTheDocument();
    expect(screen.getByLabelText('Название')).toBeInTheDocument();
    expect(screen.getByLabelText('Оборудование')).toBeInTheDocument();
    expect(screen.getByLabelText('Основные мышцы')).toBeInTheDocument();
    expect(screen.getByLabelText('Дополнительные мышцы')).toBeInTheDocument();
    expect(screen.getByLabelText('Паттерн движения')).toBeInTheDocument();
    expect(screen.getByLabelText('Заметки')).toBeInTheDocument();

    const compound = screen.getByRole('button', { name: 'Многосуставное' });
    const isolation = screen.getByRole('button', { name: 'Односуставное' });
    expect(compound).toHaveAttribute('aria-pressed', 'true');
    expect(isolation).toHaveAttribute('aria-pressed', 'false');

    expect(screen.getByText('Файл остаётся на устройстве, в сеть не отправляется')).toBeInTheDocument();

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();
    expect(fileInput.accept).toBe('image/*,video/mp4');

    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.querySelector('input[type="radio"]')).toBeNull();
  });

  it('валидирует обязательное название: кнопка «Сохранить» заблокирована до ввода', () => {
    const onSave = vi.fn();
    render(<CustomExerciseSheet open onClose={() => {}} onSave={onSave} />);

    const save = screen.getByRole('button', { name: 'Сохранить' });
    expect(save).toBeDisabled();
    expect(screen.getByText('Укажите название упражнения')).toBeInTheDocument();
    fireEvent.click(save);
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Тяга гантели' } });
    expect(save).not.toBeDisabled();
    expect(screen.queryByText('Укажите название упражнения')).toBeNull();
  });

  it('типизация и «Сохранить» передают точный черновик строками, «Отмена» вызывает onClose', () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(<CustomExerciseSheet open onClose={onClose} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText('Название'), { target: { value: '  Тяга гантели  ' } });
    fireEvent.change(screen.getByLabelText('Основные мышцы'), {
      target: { value: ' lats, biceps ' },
    });
    fireEvent.change(screen.getByLabelText('Дополнительные мышцы'), {
      target: { value: 'forearms' },
    });
    fireEvent.change(screen.getByLabelText('Оборудование'), { target: { value: ' dumbbell ' } });
    fireEvent.change(screen.getByLabelText('Паттерн движения'), { target: { value: 'pull' } });
    fireEvent.change(screen.getByLabelText('Заметки'), {
      target: { value: 'Локоть вдоль корпуса' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Односуставное' }));
    expect(screen.getByRole('button', { name: 'Односуставное' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Многосуставное' })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({
      name: 'Тяга гантели',
      primaryMuscles: 'lats, biceps',
      secondaryMuscles: 'forearms',
      equipment: 'dumbbell',
      pattern: 'pull',
      mechanic: 'isolation',
      notes: 'Локоть вдоль корпуса',
      media: null,
    } satisfies CustomExerciseSaveDraft);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('подставляет initial и переключает механику в обе стороны', () => {
    render(
      <CustomExerciseSheet
        open
        onClose={() => {}}
        onSave={() => {}}
        initial={{
          name: 'Разводка',
          primaryMuscles: 'chest',
          equipment: 'dumbbell',
          mechanic: 'isolation',
          notes: 'Плавно',
        }}
      />,
    );
    expect(screen.getByLabelText('Название')).toHaveValue('Разводка');
    expect(screen.getByLabelText('Основные мышцы')).toHaveValue('chest');
    expect(screen.getByLabelText('Оборудование')).toHaveValue('dumbbell');
    expect(screen.getByLabelText('Заметки')).toHaveValue('Плавно');
    expect(screen.getByRole('button', { name: 'Односуставное' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Многосуставное' }));
    expect(screen.getByRole('button', { name: 'Многосуставное' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Односуставное' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('читает файл через FileReader, показывает имя и кладёт data URL в media', async () => {
    const onSave = vi.fn();
    const { container } = render(<CustomExerciseSheet open onClose={() => {}} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Отжимания' } });

    const file = new File(['fake-image-bytes'], 'pushup.png', { type: 'image/png' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(screen.getByText('pushup.png')).toBeInTheDocument());
    expect(screen.getByAltText('Предпросмотр: pushup.png')).toBeInTheDocument();
    expect(screen.getByText('Изображение')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    const draft = onSave.mock.calls[0][0] as CustomExerciseSaveDraft;
    expect(draft.media).not.toBeNull();
    expect(draft.media!.kind).toBe('image');
    expect(draft.media!.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(draft.media!.addedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('фото без доступного canvas (jsdom): честная пометка, исходник сохраняется как есть', async () => {
    const onSave = vi.fn();
    const { container } = render(<CustomExerciseSheet open onClose={() => {}} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Фото' } });

    const file = new File(['fake-image-bytes'], 'exif.png', { type: 'image/png' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText('Метаданные не удалось очистить — фото сохранено как есть')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    const draft = onSave.mock.calls[0][0] as CustomExerciseSaveDraft;
    expect(draft.media!.kind).toBe('image');
    expect(draft.media!.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('фото с рабочей canvas-перекодировкой: в черновик уходит очищенный data URL, не исходный', async () => {
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 8;
      naturalHeight = 8;
      width = 8;
      height = 8;
      private currentSrc = '';
      get src(): string {
        return this.currentSrc;
      }
      set src(value: string) {
        this.currentSrc = value;
        if (!value) return;
        Promise.resolve().then(() => this.onload?.());
      }
    }
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 TestWebView');
    vi.stubGlobal('Image', FakeImage);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const clean = 'data:image/png;base64,Q0xFQU5FRF9QTkc=';
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(clean);

    const onSave = vi.fn();
    const { container } = render(<CustomExerciseSheet open onClose={() => {}} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Чистое фото' } });

    const file = new File(['fake-image-bytes'], 'clean.png', { type: 'image/png' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText('Метаданные фото (EXIF/GPS) очищены перекодированием')).toBeInTheDocument();
    expect(screen.queryByText('Метаданные не удалось очистить — фото сохранено как есть')).toBeNull();
    expect(toDataURL).toHaveBeenCalledWith('image/png');

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    const draft = onSave.mock.calls[0][0] as CustomExerciseSaveDraft;
    expect(draft.media!.dataUrl).toBe(clean);
    expect(draft.media!.dataUrl.startsWith('data:image/png;base64,ZmFrZS')).toBe(false);
  });

  it('пока идёт очистка метаданных фото, «Сохранить» заблокирована; после ответа сохраняется новый data URL', async () => {
    let resolveStrip!: (value: { dataUrl: string; stripped: boolean }) => void;
    const deferred = new Promise<{ dataUrl: string; stripped: boolean }>((resolve) => {
      resolveStrip = resolve;
    });
    stripImageMetadataMock.mockImplementationOnce(() => deferred);

    const onSave = vi.fn();
    const { container } = render(<CustomExerciseSheet open onClose={() => {}} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Ожидание фото' } });
    const save = screen.getByRole('button', { name: 'Сохранить' });
    expect(save).not.toBeDisabled();

    const file = new File(['fake-image-bytes'], 'slow.png', { type: 'image/png' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(stripImageMetadataMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(save).toBeDisabled());
    expect(screen.getByRole('status')).toHaveTextContent(/Обрабатываем фото/);
    expect(screen.queryByText('slow.png')).toBeNull();
    fireEvent.click(save);
    expect(onSave).not.toHaveBeenCalled();

    const clean = 'data:image/png;base64,Q0xFQU5FRF9TTE9X';
    resolveStrip({ dataUrl: clean, stripped: true });
    await waitFor(() => expect(save).not.toBeDisabled());
    expect(screen.getByText('slow.png')).toBeInTheDocument();
    expect(screen.getByText('Метаданные фото (EXIF/GPS) очищены перекодированием')).toBeInTheDocument();

    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledTimes(1);
    const draft = onSave.mock.calls[0][0] as CustomExerciseSaveDraft;
    expect(draft.media!.dataUrl).toBe(clean);
    expect(draft.media!.kind).toBe('image');
  });

  it('отклоняет файл больше 2 МБ и не даёт сохранить его как media', async () => {
    const onSave = vi.fn();
    const { container } = render(<CustomExerciseSheet open onClose={() => {}} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Большое фото' } });

    const big = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: MAX_CUSTOM_MEDIA_BYTES + 1 });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [big] } });

    expect(await screen.findByRole('alert')).toHaveTextContent(/2 МБ/);
    expect(screen.queryByText('big.png')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect((onSave.mock.calls[0][0] as CustomExerciseSaveDraft).media).toBeNull();
  });
});
