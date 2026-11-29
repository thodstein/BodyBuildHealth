/**
 * Новые операции ручного планировщика:
 *  - копирование дня в другую неделю (кнопка ⇥ + выбор недели);
 *  - массовая RIR-волна по неделям (предпросмотр и применение).
 *
 * Чистая логика покрыта в program-block-ops / program-editor-logic; здесь —
 * связка UI → колбэк, чтобы кнопка не оказалась «декоративной».
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { RirWaveControl, SessionList } from '../ProgramEditorComponents';
import type { UserSession, UserWeek } from '../../../../engines/user-program/user-program.types';

function session(id: string, name: string): UserSession {
  return {
    id,
    name,
    focus: '',
    blocks: [
      {
        id: 'blk_' + id,
        type: 'compound',
        exerciseName: 'Жим лёжа',
        muscle: 'chest',
        role: 'primary',
        sets: [{ reps: 8, rir: 2, weight: 100 }],
      },
    ],
  };
}

function week(weekNumber: number, rir: number, deload = false): UserWeek {
  const s = session('ses_' + weekNumber, 'День ' + weekNumber);
  s.blocks[0].sets = [{ reps: 8, rir, weight: 100 }];
  return { week: weekNumber, phase: deload ? 'deload' : 'accumulation', deload, sessions: [s] };
}

describe('SessionList — копирование дня в другую неделю', () => {
  it('выбор недели вызывает onCopyToWeek и закрывает выбор', () => {
    const onCopyToWeek = vi.fn();
    const { getByLabelText, queryByText, getByText } = render(
      <SessionList
        sessions={[session('a', 'День A'), session('b', 'День B')]}
        weekTargets={[
          { index: 1, label: 'Н2' },
          { index: 2, label: 'Н3', disabled: true },
        ]}
        onCopyToWeek={onCopyToWeek}
        onChange={() => undefined}
      />,
    );

    fireEvent.click(getByLabelText('Копировать тренировку 1 в другую неделю'));
    expect(getByText('Копировать в:')).toBeTruthy();

    fireEvent.click(getByLabelText('Копировать тренировку 1 в неделю Н2'));
    expect(onCopyToWeek).toHaveBeenCalledWith(0, 1);
    expect(queryByText('Копировать в:')).toBeNull();
  });

  it('заполненная неделя (7 дней) недоступна и не вызывает колбэк', () => {
    const onCopyToWeek = vi.fn();
    const { getByLabelText } = render(
      <SessionList
        sessions={[session('a', 'День A')]}
        weekTargets={[{ index: 1, label: 'Н2', disabled: true }]}
        onCopyToWeek={onCopyToWeek}
        onChange={() => undefined}
      />,
    );

    fireEvent.click(getByLabelText('Копировать тренировку 1 в другую неделю'));
    const target = getByLabelText('Копировать тренировку 1 в неделю Н2') as HTMLButtonElement;
    expect(target.disabled).toBe(true);
    fireEvent.click(target);
    expect(onCopyToWeek).not.toHaveBeenCalled();
  });

  it('без других недель кнопка неактивна', () => {
    const { getByLabelText } = render(
      <SessionList sessions={[session('a', 'День A')]} weekTargets={[]} onChange={() => undefined} />,
    );

    const trigger = getByLabelText('Копировать тренировку 1 в другую неделю') as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
  });
});

describe('RirWaveControl — массовая волна RIR', () => {
  it('показывает предпросмотр и применяет шаг по неделям', () => {
    const onApply = vi.fn();
    const weeks = [week(1, 2), week(2, 2), week(3, 3, true)];

    const { getByLabelText, getByTestId } = render(<RirWaveControl weeks={weeks} onApply={onApply} />);

    fireEvent.click(getByLabelText('RIR-волна по неделям'));
    expect(getByTestId('rir-wave-panel')).toBeTruthy();

    fireEvent.change(getByLabelText('Стартовый RIR'), { target: { value: '4' } });
    fireEvent.change(getByLabelText('Шаг RIR за неделю'), { target: { value: '-1' } });

    expect(getByTestId('rir-wave-panel').textContent).toContain('Н1: RIR 4');
    expect(getByTestId('rir-wave-panel').textContent).toContain('Н2: RIR 3');
    expect(getByTestId('rir-wave-panel').textContent).toContain('делод — пропуск');

    fireEvent.click(getByLabelText('Применить RIR-волну'));

    expect(onApply).toHaveBeenCalledTimes(1);
    const out: UserWeek[] = onApply.mock.calls[0][0];
    expect(out[0].sessions[0].blocks[0].sets[0].rir).toBe(4);
    expect(out[1].sessions[0].blocks[0].sets[0].rir).toBe(3);
    expect(out[2].sessions[0].blocks[0].sets[0].rir).toBe(3); // делод пропущен
  });

  it('снятый чекбокс «не трогать делод» включает делод в волну', () => {
    const onApply = vi.fn();
    const weeks = [week(1, 2), week(2, 2, true)];

    const { getByLabelText } = render(<RirWaveControl weeks={weeks} onApply={onApply} />);

    fireEvent.click(getByLabelText('RIR-волна по неделям'));
    fireEvent.click(getByLabelText('Не менять RIR в делод-неделях'));
    fireEvent.click(getByLabelText('Применить RIR-волну'));

    const out: UserWeek[] = onApply.mock.calls[0][0];
    expect(out[1].sessions[0].blocks[0].sets[0].rir).toBe(2);
  });

  it('без недель кнопка «Применить» неактивна', () => {
    const { getByLabelText } = render(<RirWaveControl weeks={[]} onApply={() => undefined} />);

    fireEvent.click(getByLabelText('RIR-волна по неделям'));
    const apply = getByLabelText('Применить RIR-волну') as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
  });
});
