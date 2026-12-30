/**
 * tempo-tab.test.tsx — TEMPO-REP PRO, эпик E (6 тестов).
 * Хаб: TUT-панель, пресет по упражнению, фикс превью, персист, мост, откат.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { TempoTab } from '../TempoTab';
import { TEMPO_PREV_KEY } from '../planner-bridge-handlers';

const HUB_KEY = 'he_tempo_hub_v1';
const DEFAULTS_KEY = 'he_studio_tempo_defaults_v1';

beforeEach(() => {
  try {
    localStorage.removeItem(HUB_KEY);
    localStorage.removeItem(TEMPO_PREV_KEY);
    localStorage.removeItem(DEFAULTS_KEY);
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    localStorage.removeItem(HUB_KEY);
    localStorage.removeItem(TEMPO_PREV_KEY);
    localStorage.removeItem(DEFAULTS_KEY);
  } catch {
    /* ignore */
  }
});

describe('TempoTab (эпик E)', () => {
  it('TUT-панель считает: дефолт 3-1-1-0 ×10×3 = 50с/150с', () => {
    const { getByTestId, getByText, container } = render(<TempoTab />);
    expect(getByTestId('tut-reps')).not.toBeNull();
    expect(getByTestId('tut-sets')).not.toBeNull();
    // 5с × 10 = 50с сета, × 3 = 150с
    expect(container.textContent).toContain('50с');
    expect(getByText(/150с/i)).not.toBeNull();
    expect(getByText(/Рабочая доза/)).not.toBeNull();
  });

  it('пресет по упражнению: «румынская» → 3-1-1-0, «Взять» меняет схему', () => {
    const { getByTestId, container } = render(<TempoTab />);
    fireEvent.change(getByTestId('tempo-exercise-input'), { target: { value: 'Жим лёжа' } });
    expect(getByTestId('tempo-exercise-pick').textContent).toBe('2-0-X-0');
    fireEvent.click(getByTestId('tempo-exercise-take'));
    // Схема обновилась — кастомный темп ушёл в персист (2-0-1-0 числами, X — намерение)
    const saved = JSON.parse(localStorage.getItem(HUB_KEY) || 'null');
    expect(saved?.customTempo).toMatchObject({ eccentric: 2, bottomPause: 0, concentric: 1, topPause: 0 });
    expect(container.textContent).toContain('2-0-1-0');
  });

  it('превью Авто-темп — из канона (гипертрофия 3-1-1-0 / 3-2-1-0)', async () => {
    const { getByTestId } = render(<TempoTab />);
    const { within } = await import('@testing-library/react');
    const btn = getByTestId('goal-hypertrophy');
    const scope = within(btn as HTMLElement);
    expect(scope.getByText((_, el) => el?.textContent === 'сост: 3-1-1-0')).not.toBeNull();
    expect(scope.getByText((_, el) => el?.textContent === 'изол: 3-2-1-0')).not.toBeNull();
  });

  it('карточки паттернов больше не одинаковые', () => {
    const { getAllByTestId } = render(<TempoTab />);
    const badges = getAllByTestId('pattern-tempo').map((el) => el.textContent);
    expect(badges).toHaveLength(8);
    expect(new Set(badges).size).toBeGreaterThan(1);
  });

  it('персист: сохранённый темп восстанавливается после remount', () => {
    try {
      localStorage.setItem(
        HUB_KEY,
        JSON.stringify({
          customTempo: { eccentric: 5, bottomPause: 2, concentric: 2, topPause: 1 },
          filterGoal: 'all',
          tutReps: 8,
          tutSets: 4,
          mode: 'compound',
        }),
      );
    } catch {
      /* ignore */
    }
    const { getAllByText, getByRole } = render(<TempoTab />);
    expect(getAllByText(/5-2-2-1/).length).toBeGreaterThan(0);
    // Режим — кастомный попап (EditorPopupSelect): значение читается с кнопки-триггера.
    const modeTrigger = getByRole('button', { name: 'Режим применения темпа' });
    expect(modeTrigger).toHaveTextContent('Только база');
    expect(modeTrigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('мост: попап режима с 4 опциями; применение пишет kind tempo', () => {
    const { getByRole, getByText } = render(<TempoTab />);
    const modeTrigger = getByRole('button', { name: 'Режим применения темпа' });
    fireEvent.click(modeTrigger);
    expect(modeTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(getByRole('option', { name: /Все упражнения/ })).toHaveAttribute('aria-selected', 'true');
    expect(getByRole('listbox')).toBeInTheDocument();
    expect(getByRole('listbox').querySelectorAll('[role="option"]')).toHaveLength(4);
    fireEvent.click(getByRole('option', { name: 'Только изоляция' }));
    // Выбор применился к триггеру и попап закрылся.
    expect(modeTrigger).toHaveTextContent('Только изоляция');
    expect(modeTrigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(getByText(/Применить темп к планировщику/));
    const stored = JSON.parse(localStorage.getItem('he_planner_apply') || 'null');
    expect(stored?.kind).toBe('tempo');
    expect(stored?.data?.mode).toBe('isolation');
  });

  it('откат: без снимка disabled; со снимком — kind tempo_rollback', () => {
    const first = render(<TempoTab />);
    expect((first.getByTestId('tempo-rollback') as HTMLButtonElement).disabled).toBe(true);
    first.unmount();
    try {
      localStorage.setItem(TEMPO_PREV_KEY, JSON.stringify({ ts: Date.now(), weeks: [], count: 12 }));
    } catch {
      /* ignore */
    }
    const { getByTestId, getByText } = render(<TempoTab />);
    expect(getByText(/12 сетов/)).not.toBeNull();
    fireEvent.click(getByTestId('tempo-rollback'));
    const stored = JSON.parse(localStorage.getItem('he_planner_apply') || 'null');
    expect(stored?.kind).toBe('tempo_rollback');
  });
});

describe('TempoTab — E-07: дефолтный темп упражнения и история', () => {
  it('«Сделать темпом по умолчанию» сохраняет в he_studio_tempo_defaults_v1 и подставляет при вводе упражнения', () => {
    const { getByTestId, container } = render(<TempoTab />);
    const input = getByTestId('tempo-exercise-input');

    fireEvent.change(input, { target: { value: 'Жим лёжа' } });
    // Канон для жима лёжа — 2-0-X-0; «Взять темп» применяет и пишет в историю.
    expect(getByTestId('tempo-exercise-pick').textContent).toBe('2-0-X-0');
    fireEvent.click(getByTestId('tempo-exercise-take'));
    fireEvent.click(getByTestId('tempo-default-save'));

    const stored = JSON.parse(localStorage.getItem(DEFAULTS_KEY) || 'null');
    expect(stored?.version).toBe(1);
    expect(stored?.byExercise['жим лёжа']).toBe('2-0-X-0');
    expect(stored?.recentTempos[0]).toBe('2-0-X-0');
    expect(getByTestId('tempo-default-current').textContent).toContain('2-0-X-0');

    // Уводим текущий темп на другой цели ...
    fireEvent.click(getByTestId('goal-technique'));
    expect(JSON.parse(localStorage.getItem(HUB_KEY) || 'null')?.customTempo).toMatchObject({
      eccentric: 4,
      bottomPause: 2,
      concentric: 2,
      topPause: 1,
    });
    // ... и снова вводим упражнение: сохранённый дефолт подставляется (регистр/пробелы не важны).
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.change(input, { target: { value: '  ЖИМ   Лёжа ' } });
    const hub = JSON.parse(localStorage.getItem(HUB_KEY) || 'null');
    expect(hub?.customTempo).toMatchObject({ eccentric: 2, bottomPause: 0, concentric: 1, topPause: 0 });
    expect(hub?.explosive).toBe(true);
    expect(getByTestId('tempo-exercise-pick').textContent).toBe('2-0-X-0');
    expect(container.textContent).toContain('По умолчанию для «ЖИМ   Лёжа»');
  });

  it('«Недавние»: чипы newest first (максимум 5), клик применяет темп и двигает его в начало', () => {
    localStorage.setItem(
      DEFAULTS_KEY,
      JSON.stringify({
        version: 1,
        byExercise: {},
        recentTempos: ['4-2-2-1', '2-0-X-0', '3-2-1-0', '1-0-1-0', '2-0-1-0', '3-1-1-0'],
      }),
    );
    const { getAllByTestId, getByTestId } = render(<TempoTab />);
    const chips = getAllByTestId('tempo-recent-chip');
    // Шестой (старейший) отброшен уже при чтении.
    expect(chips.map((c) => c.textContent)).toEqual(['4-2-2-1', '2-0-X-0', '3-2-1-0', '1-0-1-0', '2-0-1-0']);
    expect(getByTestId('tempo-recent').textContent).toContain('Недавние:');

    fireEvent.click(chips[1]);
    const hub = JSON.parse(localStorage.getItem(HUB_KEY) || 'null');
    expect(hub?.customTempo).toMatchObject({ eccentric: 2, bottomPause: 0, concentric: 1, topPause: 0 });
    expect(hub?.explosive).toBe(true);
    const after = JSON.parse(localStorage.getItem(DEFAULTS_KEY) || 'null');
    expect(after?.recentTempos).toEqual(['2-0-X-0', '4-2-2-1', '3-2-1-0', '1-0-1-0', '2-0-1-0']);
  });
});
