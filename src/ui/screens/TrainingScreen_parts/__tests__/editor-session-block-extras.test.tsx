/**
 * editor-session-block-extras.test.tsx — PRO-поля редактора BB:
 *  - сессия: phaseOverride (фаза сессии) и character (характер DUP) в панели
 *    «Заметка, разминка и заминка» → пишутся в onChange и сбрасываются;
 *  - блок: отдельная техника (cue) `block.technique` (используется экспортом/CSV,
 *    импортом и DUP-комментариями) редактируется и очищается.
 */
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BBEditor } from '../ProgramEditorComponents';
import { createBlank } from '../../../../engines/user-program/program-store';
import type { BBProgramBody } from '../../../../engines/user-program/user-program.types';

function makeBody(): BBProgramBody {
  const body = createBlank('bb').bb!;
  body.weeks = [body.weeks[0]];
  body.weeks[0].sessions = [body.weeks[0].sessions[0]];
  body.weeks[0].sessions[0].blocks = [
    {
      id: 'blk_1',
      type: 'compound',
      exerciseName: 'Жим штанги лёжа',
      muscle: 'chest',
      role: 'primary',
      sets: [{ reps: 8, rir: 2, weight: 60 }],
      note: '',
    },
  ];
  return body;
}

function Harness({ initial, onBody }: { initial: BBProgramBody; onBody?: (next: BBProgramBody) => void }) {
  const [body, setBody] = useState(initial);
  return (
    <BBEditor
      body={body}
      level="intermediate"
      onChange={(next) => {
        onBody?.(next);
        setBody(next);
      }}
    />
  );
}

beforeEach(() => localStorage.clear());

describe('BBEditor: PRO-поля сессии и блока', () => {
  it('фаза сессии (phaseOverride) и характер DUP (character) редактируются и сбрасываются', async () => {
    const onBody = vi.fn();
    const { container } = render(<Harness initial={makeBody()} onBody={onBody} />);

    // Открыть панель заметки/разминки/заминки сессии 1.
    const noteBtn = container.querySelector('button[title="Заметка, разминка и заминка"]') as HTMLElement;
    expect(noteBtn).toBeTruthy();
    fireEvent.click(noteBtn);

    // Фаза сессии: выбор «Интенсификация» → phaseOverride в сессии.
    const phaseSelect = await screen.findByLabelText('Фаза сессии 1');
    expect(phaseSelect.textContent).toContain('как в неделе');
    fireEvent.click(phaseSelect);
    fireEvent.click(screen.getByRole('option', { name: /Интенсификация/ }));
    await waitFor(() => expect(onBody).toHaveBeenCalled());
    let last = onBody.mock.calls[onBody.mock.calls.length - 1][0] as BBProgramBody;
    expect(last.weeks[0].sessions[0].phaseOverride).toBe('intensification');

    // Характер сессии: «Тяжёлый» → character: 'тяж'.
    fireEvent.click(screen.getByLabelText('Характер сессии 1'));
    fireEvent.click(screen.getByRole('option', { name: /Тяжёлый/ }));
    await waitFor(() => {
      const calls = onBody.mock.calls;
      const latest = calls[calls.length - 1][0] as BBProgramBody;
      expect(latest.weeks[0].sessions[0].character).toBe('тяж');
    });

    // Сброс фазы обратно на «как в неделе» → phaseOverride undefined.
    fireEvent.click(screen.getByLabelText('Фаза сессии 1'));
    fireEvent.click(screen.getByRole('option', { name: /как в неделе/ }));
    await waitFor(() => {
      const calls = onBody.mock.calls;
      const latest = calls[calls.length - 1][0] as BBProgramBody;
      expect(latest.weeks[0].sessions[0].phaseOverride).toBeUndefined();
    });

    // Сброс характера на «авто» → character null/undefined.
    fireEvent.click(screen.getByLabelText('Характер сессии 1'));
    fireEvent.click(screen.getByRole('option', { name: /авто/ }));
    await waitFor(() => {
      const calls = onBody.mock.calls;
      const latest = calls[calls.length - 1][0] as BBProgramBody;
      expect(latest.weeks[0].sessions[0].character == null).toBe(true);
    });
  });

  it('техника блока (cue) редактируется и очищается (block.technique)', async () => {
    const onBody = vi.fn();
    render(<Harness initial={makeBody()} onBody={onBody} />);

    const cue = screen.getByLabelText('Техника блока (cue)') as HTMLInputElement;
    expect(cue.value).toBe('');
    fireEvent.change(cue, { target: { value: 'пауза 2с внизу, хват чуть шире' } });
    await waitFor(() => {
      const calls = onBody.mock.calls;
      const latest = calls[calls.length - 1][0] as BBProgramBody;
      expect(latest.weeks[0].sessions[0].blocks[0].technique).toBe('пауза 2с внизу, хват чуть шире');
    });
    expect((screen.getByLabelText('Техника блока (cue)') as HTMLInputElement).value).toBe(
      'пауза 2с внизу, хват чуть шире',
    );

    fireEvent.change(screen.getByLabelText('Техника блока (cue)'), { target: { value: '' } });
    await waitFor(() => {
      const calls = onBody.mock.calls;
      const latest = calls[calls.length - 1][0] as BBProgramBody;
      expect(latest.weeks[0].sessions[0].blocks[0].technique).toBeUndefined();
    });
  });

  it('существующие phaseOverride/character/technique показываются в полях', async () => {
    const body = makeBody();
    body.weeks[0].sessions[0].phaseOverride = 'deload';
    body.weeks[0].sessions[0].character = 'лёг';
    body.weeks[0].sessions[0].blocks[0].technique = 'пауза в верхней точке';
    const { container } = render(<Harness initial={body} />);
    fireEvent.click(container.querySelector('button[title="Заметка, разминка и заминка"]') as HTMLElement);
    expect((await screen.findByLabelText('Фаза сессии 1')).textContent).toContain('Делод');
    expect(screen.getByLabelText('Характер сессии 1').textContent).toContain('Лёгкий');
    expect((screen.getByLabelText('Техника блока (cue)') as HTMLInputElement).value).toBe('пауза в верхней точке');
  });
});
