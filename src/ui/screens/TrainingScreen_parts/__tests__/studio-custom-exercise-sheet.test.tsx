import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import {
  CustomExerciseSheet,
  MAX_CUSTOM_MEDIA_BYTES,
  isAllowedMediaDataUrl,
  type CustomExerciseSaveDraft,
} from '../CustomExerciseSheet';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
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
