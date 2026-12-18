/**
 * editor-meta-params.test.tsx — ББ-параметры (сплит/фокус/прогрессия/объём)
 * на шаге «Параметры» редактора: пишутся в program.meta.*, не затирают
 * остальные поля meta; у ПЛ селектов нет.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React, { useState } from 'react';
import { ProgramEditor } from '../ProgramEditorView';
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import { MANUAL_STORAGE_KEYS } from '../../../../engines/manual-constructor/manual-storage';
import type { UserProgram } from '../../../../engines/user-program/user-program.types';

function makeProgram(dir: 'bb' | 'pl' = 'bb'): UserProgram {
  const p = createBlank(dir);
  p.meta.id = `meta-params-${dir}`;
  p.meta.createdAt = '2026-01-01T00:00:00.000Z';
  p.meta.title = 'Программа параметров';
  p.meta.goal = dir === 'pl' ? 'pl_strength' : 'hypertrophy';
  p.meta.level = 'intermediate';
  p.meta.weeks = 6;
  if (dir === 'bb') {
    p.meta.daysPerWeek = 3;
    p.bb!.weeks = Array.from({ length: 3 }, (_, i) => ({
      week: i + 1,
      phase: 'accumulation' as const,
      deload: false,
      sessions: [{ id: `s${i}`, name: 'День 1', focus: '', blocks: [] }],
    }));
  }
  return p;
}

function setStep(program: UserProgram, step: 'profile' | 'params' | 'weeks') {
  sessionStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_STEP, JSON.stringify({ id: program.meta.id, step }));
}

function renderEditor(initial: UserProgram) {
  let current = initial;
  let setExternal: ((p: UserProgram) => void) | null = null;
  function Harness() {
    const [program, setProgram] = useState(initial);
    setExternal = setProgram;
    return (
      <ConfirmDialogProvider>
        <ProgramEditor
          program={program}
          onChange={(p) => {
            current = p;
            setProgram(p);
          }}
          onReplace={(p) => {
            current = p;
            setProgram(p);
          }}
          onSave={() => true}
          onBack={vi.fn()}
          mode="standard"
          onMode={() => undefined}
        />
      </ConfirmDialogProvider>
    );
  }
  const utils = render(<Harness />);
  return {
    ...utils,
    getProgram: () => current,
    setProgram: (p: UserProgram) => {
      current = p;
      setExternal?.(p);
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('ProgramEditor: ББ-параметры в шаге «Параметры»', () => {
  it('выбор сплита/фокуса/стратегии/объёма пишет в meta и не сбрасывает другие поля', async () => {
    const program = makeProgram('bb');
    program.meta.notes = 'заметка тренера';
    program.meta.title = 'Исходное название';
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);

    // Сплит
    fireEvent.click(screen.getByLabelText('Сплит программы'));
    fireEvent.click(screen.getByRole('option', { name: /Фулбоди 3×\/нед/ }));
    await waitFor(() => expect(getProgram().meta.splitPattern).toBe('fullbody_3'));

    // Фокус
    fireEvent.click(screen.getByLabelText('Фокус тренировки'));
    fireEvent.click(screen.getByRole('option', { name: /Сила/ }));
    await waitFor(() => expect(getProgram().meta.trainingFocus).toBe('strength'));

    // Прогрессия
    fireEvent.click(screen.getByLabelText('Стратегия прогрессии'));
    fireEvent.click(screen.getByRole('option', { name: /Linear/ }));
    await waitFor(() => expect(getProgram().meta.loadStrategy).toBe('linear'));

    // Объём
    fireEvent.click(screen.getByLabelText('Цель объёма'));
    fireEvent.click(screen.getByRole('option', { name: /MRV/ }));
    await waitFor(() => expect(getProgram().meta.volumeGoal).toBe('mrv'));

    const meta = getProgram().meta;
    expect(meta.splitPattern).toBe('fullbody_3');
    expect(meta.trainingFocus).toBe('strength');
    expect(meta.loadStrategy).toBe('linear');
    expect(meta.volumeGoal).toBe('mrv');
    // Прочие поля meta не затёрты
    expect(meta.title).toBe('Исходное название');
    expect(meta.goal).toBe('hypertrophy');
    expect(meta.level).toBe('intermediate');
    expect(meta.notes).toBe('заметка тренера');
    expect(meta.weeks).toBe(6);
    expect(meta.daysPerWeek).toBe(3);
  });

  it('«Авто» сбрасывает поле (undefined), не трогая соседние', async () => {
    const program = makeProgram('bb');
    program.meta.splitPattern = 'ppl_3';
    program.meta.trainingFocus = 'endurance';
    program.meta.loadStrategy = 'wave';
    program.meta.volumeGoal = 'mev';
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);

    fireEvent.click(screen.getByLabelText('Сплит программы'));
    fireEvent.click(screen.getByRole('option', { name: /Авто/ }));
    await waitFor(() => expect(getProgram().meta.splitPattern).toBeUndefined());
    expect(getProgram().meta.trainingFocus).toBe('endurance');
    expect(getProgram().meta.loadStrategy).toBe('wave');
    expect(getProgram().meta.volumeGoal).toBe('mev');

    fireEvent.click(screen.getByLabelText('Фокус тренировки'));
    fireEvent.click(screen.getByRole('option', { name: /Авто/ }));
    await waitFor(() => expect(getProgram().meta.trainingFocus).toBeUndefined());
    expect(getProgram().meta.loadStrategy).toBe('wave');
  });

  it('поле «Дней/нед»: пустой ввод не режет недели до 1 дня, валидное значение применяется', async () => {
    const program = makeProgram('bb');
    program.meta.daysPerWeek = 3;
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);

    fireEvent.change(screen.getByLabelText('Дней тренировок в неделю'), { target: { value: '' } });
    await new Promise((r) => setTimeout(r, 20));
    expect(getProgram().meta.daysPerWeek).toBe(3);
    expect(getProgram().bb!.weeks[0].sessions).toHaveLength(1);

    fireEvent.change(screen.getByLabelText('Дней тренировок в неделю'), { target: { value: '2' } });
    await waitFor(() => expect(getProgram().meta.daysPerWeek).toBe(2));
    expect(getProgram().bb!.weeks[0].sessions).toHaveLength(2);
  });

  it('шапка показывает выбранный сплит и фокус', async () => {
    const program = makeProgram('bb');
    program.meta.splitPattern = 'upper_lower_4';
    program.meta.trainingFocus = 'hypertrophy';
    setStep(program, 'params');
    const { container } = renderEditor(program);
    const badge = container.querySelector('[data-bb-meta-summary]');
    expect(badge).toBeTruthy();
    expect(badge!.textContent).toContain('Верх/Низ 4×/нед');
    expect(badge!.textContent).toContain('Масса');
  });

  it('интенсивность: выбор пишет meta.intensityTechnique, сброс на Авто удаляет поле', async () => {
    const program = makeProgram('bb');
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);

    // Без значения селект показывает «Авто».
    expect(screen.getByLabelText('Интенсивность').textContent).toContain('Авто');

    fireEvent.click(screen.getByLabelText('Интенсивность'));
    const options = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(options.some((t) => t.includes('Rest-pause'))).toBe(true);
    expect(options.some((t) => t.includes('Drop-set'))).toBe(true);
    expect(options.some((t) => t.includes('Myo-reps'))).toBe(true);
    expect(options.some((t) => t.includes('Без техники'))).toBe(true);
    fireEvent.click(screen.getByRole('option', { name: /Drop-set/ }));
    await waitFor(() => expect(getProgram().meta.intensityTechnique).toBe('drop_set'));
    expect(screen.getByLabelText('Интенсивность').textContent).toContain('Drop-set');

    // Сброс на «Авто» → поле undefined, остальные поля meta целы.
    const title = getProgram().meta.title;
    fireEvent.click(screen.getByLabelText('Интенсивность'));
    fireEvent.click(screen.getByRole('option', { name: /Авто/ }));
    await waitFor(() => expect(getProgram().meta.intensityTechnique).toBeUndefined());
    expect(getProgram().meta.title).toBe(title);
    expect(screen.getByLabelText('Интенсивность').textContent).toContain('Авто');
  });

  it('интенсивность: явный none («Без техники») сохраняется в meta', async () => {
    const program = makeProgram('bb');
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);

    fireEvent.click(screen.getByLabelText('Интенсивность'));
    fireEvent.click(screen.getByRole('option', { name: /Без техники/ }));
    await waitFor(() => expect(getProgram().meta.intensityTechnique).toBe('none'));
    expect(screen.getByLabelText('Интенсивность').textContent).toContain('Без техники');
  });

  it('специализация: выбор мышцы пишет meta.focusGroup, режим — meta.specializationMode, сброс очищает', async () => {
    const program = makeProgram('bb');
    program.meta.notes = 'заметка тренера';
    setStep(program, 'params');
    const { container, getProgram } = renderEditor(program);

    expect(screen.getByLabelText('Специализация (мышца)').textContent).toContain('Авто');
    expect(screen.getByLabelText('Режим специализации').textContent).toContain('выкл');

    fireEvent.click(screen.getByLabelText('Специализация (мышца)'));
    fireEvent.click(screen.getByRole('option', { name: /Ягодицы/ }));
    await waitFor(() => expect(getProgram().meta.focusGroup).toBe('glutes'));

    fireEvent.click(screen.getByLabelText('Режим специализации'));
    fireEvent.click(screen.getByRole('option', { name: /вкл/ }));
    await waitFor(() => expect(getProgram().meta.specializationMode).toBe(true));

    const badge = container.querySelector('[data-bb-meta-summary]');
    expect(badge?.textContent).toContain('⭐ Ягодицы');
    expect(badge?.textContent).toContain('♻ Специализация');
    expect(getProgram().meta.notes).toBe('заметка тренера');

    fireEvent.click(screen.getByLabelText('Специализация (мышца)'));
    fireEvent.click(screen.getByRole('option', { name: /Авто/ }));
    await waitFor(() => expect(getProgram().meta.focusGroup).toBeUndefined());
    expect(getProgram().meta.specializationMode).toBe(true);

    fireEvent.click(screen.getByLabelText('Режим специализации'));
    fireEvent.click(screen.getByRole('option', { name: /выкл/ }));
    await waitFor(() => expect(getProgram().meta.specializationMode).toBeUndefined());
    expect(getProgram().meta.notes).toBe('заметка тренера');
  });

  it('шапка показывает выбранную интенсивность (🔥 label)', () => {
    const program = makeProgram('bb');
    program.meta.intensityTechnique = 'rest_pause';
    setStep(program, 'params');
    const { container } = renderEditor(program);
    const badge = container.querySelector('[data-bb-meta-summary]');
    expect(badge).toBeTruthy();
    expect(badge!.textContent).toContain('🔥 Rest-pause');
  });

  it('direction=pl: ББ-селектов нет', () => {
    const program = makeProgram('pl');
    setStep(program, 'params');
    renderEditor(program);
    expect(screen.queryByLabelText('Сплит программы')).toBeNull();
    expect(screen.queryByLabelText('Фокус тренировки')).toBeNull();
    expect(screen.queryByLabelText('Стратегия прогрессии')).toBeNull();
    expect(screen.queryByLabelText('Цель объёма')).toBeNull();
    expect(screen.queryByLabelText('Интенсивность')).toBeNull();
    expect(screen.queryByLabelText('Специализация (мышца)')).toBeNull();
    expect(screen.queryByLabelText('Режим специализации')).toBeNull();
  });

  it('селект сплита показывает только паттерны под текущие дни; смена дней 3→4 добавляет phul_4', async () => {
    const program = makeProgram('bb');
    setStep(program, 'params');
    const { getProgram } = renderEditor(program);

    fireEvent.click(screen.getByLabelText('Сплит программы'));
    expect(screen.getByRole('option', { name: /Фулбоди 3×\/нед/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /PHUL 4×\/нед/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));

    fireEvent.change(screen.getByLabelText('Дней тренировок в неделю'), { target: { value: '4' } });
    await waitFor(() => expect(getProgram().meta.daysPerWeek).toBe(4));

    fireEvent.click(screen.getByLabelText('Сплит программы'));
    expect(screen.getByRole('option', { name: /PHUL 4×\/нед/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Фулбоди 3×\/нед/ })).toBeNull();
  });

  it('несовместимый заранее записанный splitPattern помечен ⚠ и предупреждает, не ломая рендер', () => {
    const program = makeProgram('bb');
    program.meta.daysPerWeek = 3;
    program.meta.level = 'intermediate';
    program.meta.splitPattern = 'phul_4';
    setStep(program, 'params');
    const { container, getProgram } = renderEditor(program);

    const trigger = screen.getByLabelText('Сплит программы');
    expect(trigger.textContent).toContain('⚠');
    expect(trigger.textContent).toContain('не для 3 дн');

    const warn = container.querySelector('[data-split-incompatible]');
    expect(warn).toBeTruthy();
    expect(warn!.textContent).toContain('не для 3 дн');
    expect(warn!.textContent).toContain('PHUL');

    fireEvent.click(trigger);
    const badOpt = screen.getByRole('option', { name: /⚠ PHUL.*не для 3 дн/ });
    expect(badOpt).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('option', { name: /Авто/ })).toBeInTheDocument();
    // meta не удаляется молча
    expect(getProgram().meta.splitPattern).toBe('phul_4');
  });
});
