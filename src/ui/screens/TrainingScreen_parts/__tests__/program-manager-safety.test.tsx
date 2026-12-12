/**
 * program-manager-safety.test.tsx — регрессы безопасности менеджера программ:
 *  - удаление при ошибке хранилища не чистит чекпоинты/undo-историю и не врёт «Удалено»;
 *  - JSON-импорт (одиночный и пакетный) не пишет программы с блокирующими ошибками;
 *  - авто-черновик учитывает combat и недоступен для АРМ/единоборств;
 *  - execWeek клампится к числу доступных недель.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { ProgramManagerPanelWithProvider, programStillExists, checkImportedProgram } from '../ProgramManagerPanel';
import { autoFillSupportsDirection, programHasContent, clampExecWeek } from '../ProgramEditorView';
import { loadUserPrograms, saveUserProgram } from '../../../../engines/user-program/program-store';
import { loadCheckpoints, saveCheckpoint, CHECKPOINTS_KEY } from '../checkpoints';
import type { UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';

const PROGRAMS_KEY = 'he_user_programs';
const PANEL_SRC = 'src/ui/screens/TrainingScreen_parts/ProgramManagerPanel.tsx';

function makeWeek(id: string, blockName: string, withSets = true): UserWeek {
  return {
    week: 1,
    phase: 'accumulation',
    deload: false,
    sessions: [
      {
        id: id + '-s1',
        name: 'День 1',
        focus: 'chest',
        dayOfWeek: 0,
        blocks: [
          {
            id: id + '-b1',
            type: 'compound',
            exerciseName: blockName,
            muscle: 'chest',
            role: 'primary',
            sets: withSets ? [{ reps: 8, rir: 2, weight: 60, restSec: 120 }] : [],
          },
        ],
      },
    ],
  };
}

/** Минимальная валидная ББ-программа (проходит и форму, и validateProgram). */
function makeProgram(
  id: string,
  overrides: { title?: string; blockName?: string; withSets?: boolean } = {},
): UserProgram {
  return {
    meta: {
      id,
      title: overrides.title ?? 'Тестовая программа',
      author: '',
      goal: 'hypertrophy',
      level: 'intermediate',
      daysPerWeek: 1,
      weeks: 1,
      direction: 'bb',
      cycleLength: 7,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
      engineVersion: '1',
    },
    bb: {
      direction: 'bb',
      microcycleTemplate: { daySlots: [] },
      weeks: [makeWeek(id, overrides.blockName ?? 'Жим лёжа', overrides.withSets ?? true)],
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: [] },
      constraints: { equipment: [] },
    },
  };
}

function makeCombatProgram(id: string, filled: boolean): UserProgram {
  return {
    meta: {
      id,
      title: 'Единоборства',
      author: '',
      goal: 'combat',
      level: 'intermediate',
      daysPerWeek: 1,
      weeks: 1,
      direction: 'combat',
      cycleLength: 7,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'custom',
      engineVersion: '1',
    },
    combat: {
      direction: 'combat',
      microcycleTemplate: { daySlots: [] },
      weeks: [makeWeek(id, filled ? 'Бой с тенью' : '')],
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: [] },
      constraints: { equipment: [] },
    },
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('programStillExists / удаление при ошибке хранилища', () => {
  it('видит программу в списке после неудачной записи и не видит удалённую', () => {
    const program = makeProgram('exists-1');
    expect(programStillExists([program], 'exists-1')).toBe(true);
    expect(programStillExists([program], 'other')).toBe(false);
    expect(programStillExists([], 'exists-1')).toBe(false);
  });

  it('removeProgram проверяет результат удаления ДО чистки чекпоинтов и истории', () => {
    const src = readFileSync(PANEL_SRC, 'utf8');
    const start = src.indexOf('const removeProgram = async');
    const end = src.indexOf('const handleImportJson', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const block = src.slice(start, end);
    const guard = block.indexOf('programStillExists(');
    const checkpoints = block.indexOf('removeCheckpointsForProgram(');
    const history = block.indexOf('clearHistoryFor(');
    expect(guard, 'нет проверки programStillExists в removeProgram').toBeGreaterThan(-1);
    expect(checkpoints).toBeGreaterThan(-1);
    expect(history).toBeGreaterThan(-1);
    expect(guard, 'чекпоинты чистятся до проверки результата').toBeLessThan(checkpoints);
    expect(guard, 'история чистится до проверки результата').toBeLessThan(history);
    expect(block).toContain('Не удалось удалить программу: хранилище недоступно');
  });

  it('при ошибке записи программа, чекпоинты и история остаются, «Удалено» не показывается', async () => {
    const program = makeProgram('del-fail');
    saveUserProgram(program, 'seed');
    const stored = loadUserPrograms().find((p) => p.meta.id === 'del-fail');
    expect(stored).toBeTruthy();
    expect(saveCheckpoint(stored!, 'перед делодом').ok).toBe(true);
    expect(loadCheckpoints('del-fail')).toHaveLength(1);

    const realSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === PROGRAMS_KEY) throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });

    const { container } = render(<ProgramManagerPanelWithProvider />);
    const del = container.querySelector('.manual-prog-row button[title="Удалить"]');
    expect(del, 'нет кнопки удаления у сохранённой программы').toBeTruthy();
    fireEvent.click(del as HTMLElement);
    await waitFor(() => expect(screen.getByText(/Удалить программу безвозвратно/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));

    await waitFor(() =>
      expect(screen.getByText(/Не удалось удалить программу: хранилище недоступно/)).toBeInTheDocument(),
    );
    expect(screen.queryByText(/🗑 Удалено/)).toBeNull();
    // Данные живой программы не тронуты: ни сама программа, ни её чекпоинт.
    expect(loadUserPrograms().some((p) => p.meta.id === 'del-fail')).toBe(true);
    expect(loadCheckpoints('del-fail')).toHaveLength(1);
    expect(localStorage.getItem(CHECKPOINTS_KEY)).toContain('перед делодом');
  });

  it('успешное удаление по-прежнему чистит программу и её чекпоинты', async () => {
    saveUserProgram(makeProgram('del-ok'), 'seed');
    const stored = loadUserPrograms().find((p) => p.meta.id === 'del-ok');
    expect(saveCheckpoint(stored!, 'перед делодом').ok).toBe(true);

    const { container } = render(<ProgramManagerPanelWithProvider />);
    fireEvent.click(container.querySelector('.manual-prog-row button[title="Удалить"]') as HTMLElement);
    await waitFor(() => expect(screen.getByText(/Удалить программу безвозвратно/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(screen.getByText(/🗑 Удалено/)).toBeInTheDocument());
    expect(loadUserPrograms().some((p) => p.meta.id === 'del-ok')).toBe(false);
    expect(loadCheckpoints('del-ok')).toHaveLength(0);
  });
});

describe('checkImportedProgram: JSON-импорт не пишет битые программы', () => {
  it('принимает валидную программу', () => {
    const checked = checkImportedProgram(makeProgram('ok-import'));
    expect(checked.ok).toBe(true);
  });

  it('отклоняет блок без подходов (0 сетов)', () => {
    const checked = checkImportedProgram(makeProgram('bad-sets', { withSets: false }));
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.reason).toMatch(/0 подходов/);
  });

  it('отклоняет блок с пустым названием упражнения', () => {
    const checked = checkImportedProgram(makeProgram('bad-name', { blockName: '' }));
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.reason).toMatch(/без exerciseName/);
  });

  it('отклоняет программу с пустым заголовком', () => {
    const checked = checkImportedProgram(makeProgram('bad-title', { title: '' }));
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.reason).toMatch(/Название программы пустое/);
  });

  it('отклоняет произвольный JSON', () => {
    expect(checkImportedProgram({ hello: 'world' }).ok).toBe(false);
    expect(checkImportedProgram(null).ok).toBe(false);
  });

  it('одиночный и пакетный импорт валидируют через checkImportedProgram до записи', () => {
    const src = readFileSync(PANEL_SRC, 'utf8');
    const singleStart = src.indexOf('const handleImportJson');
    const singleEnd = src.indexOf('const handleManualImport', singleStart);
    const single = src.slice(singleStart, singleEnd);
    expect(single.indexOf('checkImportedProgram(')).toBeGreaterThan(-1);
    expect(single.indexOf('checkImportedProgram(')).toBeLessThan(single.indexOf('trySaveUserProgram('));

    const bulkStart = src.indexOf('const imported = JSON.parse');
    const bulkEnd = src.indexOf('refresh();', bulkStart);
    const bulk = src.slice(bulkStart, bulkEnd);
    expect(bulk.indexOf('checkImportedProgram(')).toBeGreaterThan(-1);
    expect(bulk.indexOf('checkImportedProgram(')).toBeLessThan(bulk.indexOf('trySaveUserProgram('));
  });

  it('пакетный импорт: валидные сохраняются, битые отклоняются с честным счётчиком', async () => {
    saveUserProgram(makeProgram('seed-program'), 'seed');
    const { container } = render(<ProgramManagerPanelWithProvider />);
    const input = container.querySelector(
      'input[aria-label="Импортировать все программы из JSON"]',
    ) as HTMLInputElement;
    expect(input, 'нет input пакетного импорта').toBeTruthy();

    const payload = [makeProgram('imp-broken', { blockName: '' }), makeProgram('imp-valid')];
    const file = new File([JSON.stringify(payload)], 'programs.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(screen.getByText(/Импортировано 1, отклонено 1/)).toBeInTheDocument(), {
      timeout: 15000,
    });
    const stored = loadUserPrograms();
    expect(stored.some((p) => p.meta.id === 'imp-valid')).toBe(true);
    expect(stored.some((p) => p.meta.id === 'imp-broken')).toBe(false);
  });
});

describe('Авто-черновик: combat и неподдерживаемые направления', () => {
  it('programHasContent видит combat-упражнения (авто-сборка не затрёт без подтверждения)', () => {
    expect(programHasContent(makeCombatProgram('combat-filled', true))).toBe(true);
    expect(programHasContent(makeCombatProgram('combat-empty', false))).toBe(false);
    expect(programHasContent(makeProgram('bb-filled'))).toBe(true);
  });

  it('autoFillSupportsDirection: только ББ/ПЛ/Hybrid', () => {
    expect(autoFillSupportsDirection('bb')).toBe(true);
    expect(autoFillSupportsDirection('pl')).toBe(true);
    expect(autoFillSupportsDirection('hybrid')).toBe(true);
    expect(autoFillSupportsDirection('arm')).toBe(false);
    expect(autoFillSupportsDirection('combat')).toBe(false);
  });
});

describe('clampExecWeek: не публикуем невидимую неделю', () => {
  it('клампит к числу доступных недель и не уходит ниже 1', () => {
    expect(clampExecWeek(5, 2)).toBe(2);
    expect(clampExecWeek(0, 4)).toBe(1);
    expect(clampExecWeek(3, 5)).toBe(3);
    expect(clampExecWeek(9, 9)).toBe(9);
    expect(clampExecWeek(5, 0)).toBe(1);
    expect(clampExecWeek(Number.NaN, 4)).toBe(1);
    expect(clampExecWeek(2, Number.NaN)).toBe(1);
  });
});
