/**
 * exercise-lab-picker-a11y.test.tsx — модалка пикера лаборатории упражнений:
 * role=dialog/aria-modal, фокус внутрь/возврат, Escape/backdrop/back закрывают.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { ExerciseLabPicker } from '../ExerciseLabPicker';

vi.mock('../ExerciseLabMerged', () => ({
  default: ({ onClose, onSelectExercise }: { onClose: () => void; onSelectExercise: (e: any) => void }) => (
    <div>
      <button type="button" onClick={onClose}>
        lab-close
      </button>
      <button type="button" onClick={() => onSelectExercise({ id: 'ex1', name: 'Жим', group: 'chest' })}>
        lab-pick
      </button>
    </div>
  ),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ExerciseLabPicker: доступная модалка', () => {
  it('открывается как role=dialog aria-modal, фокус внутри; Escape закрывает и возвращает фокус', async () => {
    const onSelect = vi.fn();
    render(<ExerciseLabPicker value="" muscle="chest" onSelect={onSelect} />);
    const trigger = screen.getByRole('button', { name: /Выбрать из лаборатории/ });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: 'Лаборатория упражнений' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('клик по фону закрывает', async () => {
    render(<ExerciseLabPicker value="" muscle="chest" onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Выбрать из лаборатории/ }));
    await screen.findByRole('dialog');
    const backdrop = document.querySelector('.train-exlabpicker-modal') as HTMLElement;
    fireEvent.click(backdrop);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('выбор упражнения вызывает onSelect и закрывает', async () => {
    const onSelect = vi.fn();
    render(<ExerciseLabPicker value="" muscle="chest" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /Выбрать из лаборатории/ }));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('button', { name: 'lab-pick' }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ name: 'Жим' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Tab не выходит из диалога', async () => {
    render(<ExerciseLabPicker value="" muscle="chest" onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Выбрать из лаборатории/ }));
    const dialog = await screen.findByRole('dialog');
    const buttons = Array.from(dialog.querySelectorAll('button'));
    buttons[buttons.length - 1].focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(buttons[0]);
  });
});
