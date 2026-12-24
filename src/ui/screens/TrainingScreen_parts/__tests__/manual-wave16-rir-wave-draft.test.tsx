/**
 * RirWaveControl: «Стартовый RIR» на NumericDraftInput — черновик строки
 * позволяет стереть поле без превращения в RIR 0, живой ввод сразу обновляет
 * предпросмотр, пустое поле на blur возвращает прежнее значение.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RirWaveControl } from '../ProgramEditorComponents';
import type { UserWeek } from '../../../../engines/user-program/user-program.types';

function week(n: number): UserWeek {
  return {
    week: n,
    phase: 'accumulation',
    deload: false,
    sessions: [
      {
        id: `s-${n}`,
        name: `День ${n}`,
        focus: '',
        dayOfWeek: 0,
        blocks: [
          {
            id: `b-${n}`,
            type: 'compound',
            exerciseName: 'Приседания со штангой',
            muscle: 'quads',
            role: 'primary',
            sets: [{ reps: 5, rir: 2, weight: 100 }],
          },
        ],
      },
    ],
  };
}

describe('RirWaveControl: стартовый RIR с черновиком', () => {
  it('пустое поле не даёт RIR 0; ввод 4 сразу обновляет предпросмотр; 9 клампится в 5', () => {
    const onApply = vi.fn();
    render(<RirWaveControl weeks={[week(1), week(2)]} level="intermediate" onApply={onApply} />);
    fireEvent.click(screen.getByLabelText('RIR-волна по неделям'));
    const input = screen.getByLabelText('Стартовый RIR') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    expect(screen.getByTestId('rir-wave-panel').textContent).toContain('Н1: RIR 3');

    fireEvent.change(input, { target: { value: '4' } });
    expect(screen.getByTestId('rir-wave-panel').textContent).toContain('Н1: RIR 4');

    fireEvent.change(input, { target: { value: '9' } });
    expect(screen.getByTestId('rir-wave-panel').textContent).toContain('Н1: RIR 5');

    fireEvent.blur(input);
    expect(input.value).toBe('5');
    expect(screen.getByTestId('rir-wave-panel').textContent).toContain('Н1: RIR 5');
  });

  it('очистка + blur возвращает прежний старт, применение передаёт его в onApply', () => {
    const onApply = vi.fn();
    render(<RirWaveControl weeks={[week(1), week(2)]} level="advanced" onApply={onApply} />);
    fireEvent.click(screen.getByLabelText('RIR-волна по неделям'));
    const input = screen.getByLabelText('Стартовый RIR') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '4' } });
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(input.value).toBe('4');

    fireEvent.click(screen.getByLabelText('Применить RIR-волну'));
    expect(onApply).toHaveBeenCalledTimes(1);
    const applied = onApply.mock.calls[0][0] as UserWeek[];
    expect(applied[0].sessions[0].blocks[0].sets[0].rir).toBe(4);
    expect(applied[1].sessions[0].blocks[0].sets[0].rir).toBe(3);
  });
});
