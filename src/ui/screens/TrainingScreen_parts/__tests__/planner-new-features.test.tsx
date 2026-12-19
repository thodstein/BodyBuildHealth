/**
 * Новые операции ручного планировщика:
 *  - копирование дня в другую неделю (кнопка ⇥ + выбор недели);
 *  - массовая RIR-волна по неделям (предпросмотр и применение).
 *
 * Чистая логика покрыта в program-block-ops / program-editor-logic; здесь —
 * связка UI → колбэк, чтобы кнопка не оказалась «декоративной».
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { readFileSync } from 'node:fs';
import { fireEvent, render, screen } from '@testing-library/react';
import { RirWaveControl, SessionList } from '../ProgramEditorComponents';
import { useProgramUndo } from '../hooks/useProgramUndo';
import { copySessionToWeek } from '../program-block-ops';
import { applyRirWave } from '../program-editor-logic';
import type { UserProgram, UserSession, UserWeek } from '../../../../engines/user-program/user-program.types';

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
    // Шаг −1 по умолчанию; смена через попап (нативный <select> в APK запрещён).
    fireEvent.click(getByLabelText('Шаг RIR за неделю'));
    fireEvent.click(screen.getByRole('option', { name: '0' }));
    expect(getByTestId('rir-wave-panel').textContent).toContain('Н1: RIR 4');
    expect(getByTestId('rir-wave-panel').textContent).toContain('Н2: RIR 4');

    fireEvent.click(getByLabelText('Шаг RIR за неделю'));
    fireEvent.click(screen.getByRole('option', { name: '−1' }));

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

  it('снятый переключатель «не трогать делод» включает делод в волну', () => {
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

  it('очистка стартового RIR не превращается в 0 (backspace на телефоне)', () => {
    const { getByLabelText, getByTestId } = render(<RirWaveControl weeks={[week(1, 2)]} onApply={() => undefined} />);

    fireEvent.click(getByLabelText('RIR-волна по неделям'));
    fireEvent.change(getByLabelText('Стартовый RIR'), { target: { value: '' } });

    expect(getByTestId('rir-wave-panel').textContent).toContain('Н1: RIR 3');
  });

  it('beginner: волна не опускает RIR ниже 1', () => {
    const onApply = vi.fn();
    const weeks = [week(1, 2), week(2, 2), week(3, 2)];

    const { getByLabelText } = render(<RirWaveControl weeks={weeks} level="beginner" onApply={onApply} />);

    fireEvent.click(getByLabelText('RIR-волна по неделям'));
    fireEvent.change(getByLabelText('Стартовый RIR'), { target: { value: '1' } });
    fireEvent.click(getByLabelText('Применить RIR-волну'));

    const out: UserWeek[] = onApply.mock.calls[0][0];
    expect(out.map((w) => w.sessions[0].blocks[0].sets[0].rir)).toEqual([1, 1, 1]);
  });

  it('advanced: RIR 0 только в последнюю неделю', () => {
    const onApply = vi.fn();
    const weeks = [week(1, 2), week(2, 2), week(3, 2)];

    const { getByLabelText } = render(<RirWaveControl weeks={weeks} level="advanced" onApply={onApply} />);

    fireEvent.click(getByLabelText('RIR-волна по неделям'));
    fireEvent.change(getByLabelText('Стартовый RIR'), { target: { value: '1' } });
    fireEvent.click(getByLabelText('Применить RIR-волну'));

    const out: UserWeek[] = onApply.mock.calls[0][0];
    expect(out.map((w) => w.sessions[0].blocks[0].sets[0].rir)).toEqual([1, 1, 0]);
  });
});

function programFixture(): UserProgram {
  const mkWeek = (n: number): UserWeek => ({
    week: n,
    phase: 'accumulation',
    deload: false,
    sessions: [
      {
        id: 's' + n,
        name: 'День ' + n,
        focus: '',
        blocks: [
          {
            id: 'b' + n,
            type: 'compound',
            exerciseName: 'Жим лёжа',
            muscle: 'chest',
            role: 'primary',
            sets: [{ reps: 8, rir: 2, weight: 100 }],
          },
        ],
      },
    ],
  });
  return {
    meta: {
      id: 'undo_prog',
      title: 'Undo',
      author: '',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: 1,
      weeks: 2,
      direction: 'bb',
      createdAt: '',
      updatedAt: '',
      source: 'custom',
    },
    bb: {
      direction: 'bb',
      microcycleTemplate: { daySlots: [] },
      weeks: [mkWeek(1), mkWeek(2)],
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: [] },
    },
  };
}

/** Мини-интеграция: onChangeWithUndo-подобный путь (pushSnapshot + set) и ↩. */
function UndoHarness({ transform }: { transform: (p: UserProgram) => UserProgram }) {
  const [program, setProgram] = useState<UserProgram>(programFixture);
  const { pushSnapshot, undo } = useProgramUndo(program, (next) => {
    if (next) setProgram(next);
  });
  return (
    <div>
      <span data-testid="w2">{program.bb?.weeks[1]?.sessions.length ?? 0}</span>
      <span data-testid="rir0">{String(program.bb?.weeks[0]?.sessions[0]?.blocks[0]?.sets[0]?.rir ?? '')}</span>
      <button
        onClick={() => {
          const next = transform(program);
          pushSnapshot(next);
          setProgram(next);
        }}
      >
        edit
      </button>
      <button onClick={() => undo()}>undo</button>
    </div>
  );
}

describe('undo после новых операций', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('копия дня → undo возвращает исходное число дней', () => {
    const transform = (p: UserProgram): UserProgram => ({
      ...p,
      bb: { ...p.bb!, weeks: copySessionToWeek(p.bb!.weeks, 0, 0, 1) },
    });
    const { getByText, getByTestId } = render(<UndoHarness transform={transform} />);

    fireEvent.click(getByText('edit'));
    expect(getByTestId('w2').textContent).toBe('2');

    fireEvent.click(getByText('undo'));
    expect(getByTestId('w2').textContent).toBe('1');
  });

  it('RIR-волна → undo возвращает прежние RIR', () => {
    const transform = (p: UserProgram): UserProgram => ({
      ...p,
      bb: { ...p.bb!, weeks: applyRirWave(p.bb!.weeks, { startRir: 4, step: -1 }) },
    });
    const { getByText, getByTestId } = render(<UndoHarness transform={transform} />);

    fireEvent.click(getByText('edit'));
    expect(getByTestId('rir0').textContent).toBe('4');

    fireEvent.click(getByText('undo'));
    expect(getByTestId('rir0').textContent).toBe('2');
  });
});

describe('APK-safe контролы (без нативных select/checkbox)', () => {
  const src = readFileSync('src/ui/screens/TrainingScreen_parts/ProgramEditorComponents.tsx', 'utf8');
  const code = src
    .split(/\r?\n/)
    .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
    .join('\n');

  it('во всём ручном редакторе нет нативных select/checkbox', () => {
    expect(code).not.toMatch(/<select[\s>]/);
    expect(code).not.toMatch(/<input[^>]*type="checkbox"/);
  });

  it('во всех planner-файлах ручного конструктора нет нативных select/checkbox', () => {
    // Список = все поверхности ручного планировщика (редактор, библиотека,
    // генераторы, делод, метрики, arm/bb-шаги, импорт/история/хранилище).
    // Нативный контрол в тёмном APK открывает светлый системный попап.
    const files = [
      'ManualLibraryGallery.tsx',
      'SessionEditorModal.tsx',
      'ExerciseGenerator.tsx',
      'SplitGenCard.tsx',
      'DeloadSchedulerTab.tsx',
      'QualityActions.tsx',
      'MobilityTab.tsx',
      'MindsetTab.tsx',
      'TempoTab.tsx',
      'VolumeOptimizerTab.tsx',
      'WeekCompareCard.tsx',
      'MicrocyclePlannerCard.tsx',
      'MMCTrackingCard.tsx',
      'arm-annotations-panel.tsx',
      'ArmAutoConstructor.tsx',
      'bb-step-plan.tsx',
      'bb-step-split.tsx',
      'ManualImportCard.tsx',
      'ProgramHistoryCard.tsx',
      'ProgramStorageCard.tsx',
      'EditorPopup.tsx',
      'ProgramEditorView.tsx',
      'ProgramEditorPanels.tsx',
      'MesoHeatmap.tsx',
      'ProgramManagerPanel.tsx',
      'ManualProgramWizard.tsx',
      'ManualUI.tsx',
      'ManualLibraryDrawer.tsx',
      'editor-panels/summary.tsx',
    ];
    const offenders = files.filter((file) => {
      const text = readFileSync(`src/ui/screens/TrainingScreen_parts/${file}`, 'utf8');
      const fileCode = text
        .split(/\r?\n/)
        .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
        .join('\n');
      return /<select[\s>]/.test(fileCode) || /<input[^>]*type="checkbox"/.test(fileCode);
    });
    expect(offenders).toEqual([]);
  });

  it('публикация включает авто-переход недель (sidecar + sync на экране)', () => {
    // he_pl_runtime хранит одну неделю: без sidecar вторая неделя не наступала.
    const editor = readFileSync('src/ui/screens/TrainingScreen_parts/ProgramEditorView.tsx', 'utf8');
    expect(editor).toContain('writePlanRuntimeSource(');
    const screen = readFileSync('src/ui/screens/TrainingScreen.tsx', 'utf8');
    expect(screen).toContain('syncPlanWeek');
  });

  it('тач-цели planner-файлов не меньше 24px (WCAG 2.5.8 AA)', () => {
    // 44px — для ключевых действий (кнопки шагов/публикации), они проверяются
    // выше. Плотные тулбары (стрелки, чипы, табы инструментов) держим ≥24px:
    // ниже этого — уже нарушение AA, а не «плотная вёрстка».
    const dir = 'src/ui/screens/TrainingScreen_parts';
    const files = [
      'ManualLibraryGallery.tsx',
      'SessionEditorModal.tsx',
      'ExerciseGenerator.tsx',
      'SplitGenCard.tsx',
      'DeloadSchedulerTab.tsx',
      'QualityActions.tsx',
      'MobilityTab.tsx',
      'MindsetTab.tsx',
      'TempoTab.tsx',
      'VolumeOptimizerTab.tsx',
      'WeekCompareCard.tsx',
      'MicrocyclePlannerCard.tsx',
      'MMCTrackingCard.tsx',
      'arm-annotations-panel.tsx',
      'ArmAutoConstructor.tsx',
      'bb-step-plan.tsx',
      'bb-step-split.tsx',
      'ManualImportCard.tsx',
      'ProgramHistoryCard.tsx',
      'ProgramStorageCard.tsx',
      'EditorPopup.tsx',
      'ProgramEditorComponents.tsx',
      'ProgramEditorView.tsx',
      'ProgramEditorPanels.tsx',
      'BulkApplyCard.tsx',
      'editor-panels/summary.tsx',
    ];
    const offenders = files.flatMap((file) => {
      const text = readFileSync(`${dir}/${file}`, 'utf8');
      return text
        .split(/\r?\n/)
        .map((line, index) => ({ line, index: index + 1 }))
        .filter(({ line }) => !/^\s*(\*|\/\/|\/\*)/.test(line) && /minHeight:\s*(?:[1-9]|1[0-9]|2[0-3])\b/.test(line))
        .map(({ index }) => `${file}:${index}`);
    });
    expect(offenders).toEqual([]);
  });

  it('RIR-волна: EditorPopupSelect + кнопка-переключатель', () => {
    const start = src.indexOf('export const RirWaveControl');
    expect(start).toBeGreaterThan(-1);
    const block = src.slice(start, src.indexOf('const BBEditor', start));

    expect(block).toContain('<EditorPopupSelect');
    expect(block).toContain('aria-pressed={skipDeload}');
  });

  it('копия дня custom ПЛ: EditorPopupSelect, без нативного select', () => {
    const at = src.indexOf('ariaLabel={`Копировать день');
    expect(at).toBeGreaterThan(-1);
    const tagAt = src.lastIndexOf('<EditorPopupSelect', at);
    expect(tagAt).toBeGreaterThan(-1);
    const block = src.slice(tagAt, tagAt + 1200);

    expect(block).toContain('<EditorPopupSelect');
    expect(block).not.toMatch(/<select[\s>]/);
  });

  it('BulkApplyCard (прогрессия/DUP) без нативных select', () => {
    const bulk = readFileSync('src/ui/screens/TrainingScreen_parts/BulkApplyCard.tsx', 'utf8')
      .split(/\r?\n/)
      .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
      .join('\n');

    expect(bulk).toContain('EditorPopupSelect');
    expect(bulk).not.toMatch(/<select[\s>]/);
    expect(bulk).not.toMatch(/<input[^>]*type="checkbox"/);
  });
});
