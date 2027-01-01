/**
 * focus-session-small-ideas.test.tsx — мелкие идеи D-19 в «Зале-фокусе»:
 *  - one-question адаптация следующего подхода (вопрос → ответ → итог → сброс);
 *  - «Брось кости»: группа мышц, бросок с фиксированным rng, добавление в сессию;
 *  - калистеника: раскрытие шагов, «Освоил → следующий шаг», сброс, прогресс-бар.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';
import { loadActiveSession } from '../../../../engines/workout-logger.engine';
import { EXERCISE_CATALOG } from '../../../../core/exercise-catalog';
import { NEXT_SET_ADAPTATION_KEY } from '../../../../engines/next-set-coach.engine';
import { CALISTHENICS_PROGRESSIONS } from '../../../../data/studios/calisthenics-progressions';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

const btn = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;

const dayPlan = (): PlayerDay => ({
  label: 'День 1 · верх',
  exercises: [
    {
      name: 'Жим штанги лёжа',
      muscleGroup: 'Грудь',
      restSec: 90,
      targetSets: [
        { weight: 80, reps: 8, rir: 2 },
        { weight: 82.5, reps: 8, rir: 2 },
      ],
    },
  ],
});

function startMain(container: HTMLElement) {
  fireEvent.click(btn(container, 'Начать тренировку')!);
  fireEvent.click(btn(container, 'К основной части')!);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('he_focus_mode_v1', '1');
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.spyOn(StrengthDiary.prototype, 'getLastSession').mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('FocusSessionView — one-question адаптация следующего подхода (D-19)', () => {
  it('вопрос после подхода: выбор применяет адаптацию, показывает итог; «Сбросить» убирает', () => {
    const { container, unmount } = render(<SessionPlayer days={[dayPlan()]} weekNumber={1} focus="BB" />);
    startMain(container);

    // До записанного подхода предлагать «следующий» нечему.
    expect(document.querySelector('[data-next-set-question]')).toBeNull();

    fireEvent.click(document.querySelector('[data-act="focus-log-set"]') as HTMLElement);

    const block = document.querySelector('[data-next-set-question]') as HTMLElement | null;
    expect(block).not.toBeNull();
    expect(block?.textContent).toContain('Как прошёл подход?');
    const options = Array.from(block!.querySelectorAll('[data-next-set-answer]')) as HTMLElement[];
    expect(options.map((b) => b.textContent)).toEqual(['Легко', 'Нормально', 'Тяжело']);
    for (const option of options) {
      expect(option.style.minHeight).toBe('44px');
      expect(option.getAttribute('aria-pressed')).toBe('false');
    }

    // «Легко»: база 80×8 → +2.5% веса = 82 кг, повторы те же.
    fireEvent.click(document.querySelector('[data-next-set-answer="easy"]') as HTMLElement);
    expect(document.querySelector('[data-next-set-answer="easy"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('[data-next-set-answer="ok"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelector('[data-next-set-result]')?.textContent || '').toContain(
      'Следующий подход: 82 кг × 8',
    );
    expect(JSON.parse(localStorage.getItem(NEXT_SET_ADAPTATION_KEY) || '{}')['жим штанги лёжа::1']).toEqual({
      answer: 'easy',
      weight: 82,
      reps: 8,
    });

    // «Применить» переносит адаптированное предложение в поля подхода.
    fireEvent.click(document.querySelector('[data-act="focus-adapt-apply"]') as HTMLElement);
    expect((document.querySelector('input[aria-label="вес"]') as HTMLInputElement).value).toBe('82');
    expect((document.querySelector('input[aria-label="повт"]') as HTMLInputElement).value).toBe('8');

    // «Тяжело»: база 80×8 → −1 повтор = 80×7.
    fireEvent.click(document.querySelector('[data-next-set-answer="hard"]') as HTMLElement);
    expect(document.querySelector('[data-next-set-result]')?.textContent || '').toContain(
      'Следующий подход: 80 кг × 7',
    );

    // «Нормально»: без изменений = 80×8.
    fireEvent.click(document.querySelector('[data-next-set-answer="ok"]') as HTMLElement);
    expect(document.querySelector('[data-next-set-result]')?.textContent || '').toContain(
      'Следующий подход: 80 кг × 8',
    );

    // «Сбросить»: выбор и итог исчезают, запись в storage удаляется.
    fireEvent.click(document.querySelector('[data-act="focus-adapt-reset"]') as HTMLElement);
    expect(document.querySelector('[data-next-set-result]')).toBeNull();
    expect(document.querySelector('[data-next-set-answer="ok"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(JSON.parse(localStorage.getItem(NEXT_SET_ADAPTATION_KEY) || '{}')['жим штанги лёжа::1']).toBeUndefined();
    unmount();
  });

  it('сохранённый ответ восстанавливается для того же упражнения и подхода', () => {
    localStorage.setItem(
      NEXT_SET_ADAPTATION_KEY,
      JSON.stringify({ 'жим штанги лёжа::1': { answer: 'easy', weight: 82, reps: 8 } }),
    );
    const { container, unmount } = render(<SessionPlayer days={[dayPlan()]} weekNumber={1} focus="BB" />);
    startMain(container);
    fireEvent.click(document.querySelector('[data-act="focus-log-set"]') as HTMLElement);

    expect(document.querySelector('[data-next-set-answer="easy"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('[data-next-set-result]')?.textContent || '').toContain(
      'Следующий подход: 82 кг × 8',
    );
    unmount();
  });
});

describe('FocusSessionView — «Брось кости» (D-19)', () => {
  it('группа мышц, бросок с фиксированным rng и добавление выбранных упражнений в сессию', () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const { container, unmount } = render(<SessionPlayer days={[dayPlan()]} weekNumber={1} focus="BB" />);
    startMain(container);

    // Панель по умолчанию свёрнута, открывается кнопкой «Брось кости».
    expect(document.querySelector('[data-dice-body]')).toBeNull();
    const openBtn = document.querySelector('[data-dice-roll]') as HTMLElement;
    expect(openBtn.textContent).toContain('Брось кости');
    expect(openBtn.style.minHeight).toBe('44px');
    fireEvent.click(openBtn);
    expect(openBtn.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('[data-dice-body]')).not.toBeNull();

    // Чипы групп: «Все» выбрано, «Грудь» — 44px и переключает выбор.
    const allChip = document.querySelector('[data-dice-group=""]') as HTMLElement;
    const chestChip = document.querySelector('[data-dice-group="chest"]') as HTMLElement;
    expect(allChip.getAttribute('aria-pressed')).toBe('true');
    expect(chestChip.textContent).toBe('Грудь');
    expect(chestChip.style.minHeight).toBe('44px');
    fireEvent.click(chestChip);
    expect(chestChip.getAttribute('aria-pressed')).toBe('true');
    expect(allChip.getAttribute('aria-pressed')).toBe('false');

    // rng = 0.999 → обе грани d6 = 6 → 6 подходов на упражнение.
    fireEvent.click(document.querySelector('[data-act="dice-roll-submit"]') as HTMLElement);
    expect(randomSpy).toHaveBeenCalled();
    const chestPool = EXERCISE_CATALOG.filter((ex) => ex.group === 'chest');
    expect(chestPool.length).toBeGreaterThan(7);
    // Грань 6 → старт (6−1) % N = 5; вторая шестёрка занята → следующая свободная (6).
    const expected = [chestPool[5], chestPool[6]];
    const items = Array.from(document.querySelectorAll('[data-dice-exercise]')) as HTMLElement[];
    expect(items.map((el) => el.getAttribute('data-dice-exercise'))).toEqual(expected.map((ex) => ex.id));
    const result = document.querySelector('[data-dice-result]')?.textContent || '';
    expect(result).toContain('Выпало: 6 + 6 = 12');
    expect(result).toContain('Всего подходов: 12');
    expect(result).toContain('6 подходов');

    // «Добавить в сессию»: упражнения уходят в живую сессию с 6 подходами каждое.
    fireEvent.click(document.querySelector('[data-act="dice-add-session"]') as HTMLElement);
    const live = loadActiveSession();
    for (const ex of expected) {
      expect((live?.exercises || []).some((e) => e.exerciseName === ex.name)).toBe(true);
    }
    expect(document.querySelector('[data-dice-status]')?.textContent || '').toContain('Добавлено упражнений: 2');
    // Фокус переезжает на первое добавленное упражнение.
    expect(document.querySelector('[data-session="focus-ex-name"]')?.textContent).toBe(expected[0].name);
    unmount();
  });

  it('бросок «Все» и фильтр группы «Трицепс»: пул из каталога, «Очистить» убирает результат', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const { container, unmount } = render(<SessionPlayer days={[dayPlan()]} weekNumber={1} focus="BB" />);
    startMain(container);
    fireEvent.click(document.querySelector('[data-dice-roll]') as HTMLElement);

    // Без фильтра rng = 0 → обе грани 1 → первые два упражнения каталога, по 1 подходу.
    fireEvent.click(document.querySelector('[data-act="dice-roll-submit"]') as HTMLElement);
    let items = Array.from(document.querySelectorAll('[data-dice-exercise]')) as HTMLElement[];
    expect(items.map((el) => el.getAttribute('data-dice-exercise'))).toEqual([
      EXERCISE_CATALOG[0].id,
      EXERCISE_CATALOG[1].id,
    ]);
    let result = document.querySelector('[data-dice-result]')?.textContent || '';
    expect(result).toContain('Выпало: 1 + 1 = 2');
    expect(result).toContain('Всего подходов: 2');
    expect(result).toContain('1 подход');

    fireEvent.click(document.querySelector('[data-act="dice-clear"]') as HTMLElement);
    expect(document.querySelector('[data-dice-result]')).toBeNull();

    // Фильтр «Трицепс»: пул — только упражнения этой группы из каталога.
    const tricepsPool = EXERCISE_CATALOG.filter((ex) => ex.group === 'triceps');
    expect(tricepsPool.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(document.querySelector('[data-dice-group="triceps"]') as HTMLElement);
    fireEvent.click(document.querySelector('[data-act="dice-roll-submit"]') as HTMLElement);
    items = Array.from(document.querySelectorAll('[data-dice-exercise]')) as HTMLElement[];
    expect(items).toHaveLength(Math.min(2, tricepsPool.length));
    expect(items[0].getAttribute('data-dice-exercise')).toBe(tricepsPool[0].id);
    result = document.querySelector('[data-dice-result]')?.textContent || '';
    expect(result).toContain(tricepsPool[0].name);
    unmount();
  });
});

describe('FocusSessionView — калистеника: прогрессии (D-19)', () => {
  it('раскрытие шагов, «Освоил → следующий шаг», сброс и прогресс-бар', () => {
    const { container, unmount } = render(<SessionPlayer days={[dayPlan()]} weekNumber={1} focus="BB" />);
    startMain(container);

    const block = document.querySelector('[data-calisthenics]') as HTMLElement | null;
    expect(block).not.toBeNull();
    const total = CALISTHENICS_PROGRESSIONS.length;
    expect(total).toBeGreaterThanOrEqual(6);
    expect(document.querySelector('[data-calisthenics-summary]')?.textContent).toBe(`Освоено 0 из ${total} движений`);
    expect(document.querySelector('[data-calisthenics-progress]')?.getAttribute('aria-valuenow')).toBe('0');

    const rows = Array.from(document.querySelectorAll('[data-calisthenics-movement]')) as HTMLElement[];
    expect(rows).toHaveLength(total);

    const first = CALISTHENICS_PROGRESSIONS[0];
    const row = () => document.querySelector(`[data-calisthenics-movement="${first.id}"]`) as HTMLElement;
    const stepLabel = () => row().querySelector('[data-calisthenics-step]')?.textContent;

    expect(row().textContent).toContain(first.name);
    expect(stepLabel()).toBe(`Шаг 1/${first.steps.length}`);

    // Раскрытие шагов по движению.
    expect(row().querySelector('[data-calisthenics-steps]')).toBeNull();
    const toggle = row().querySelector('[data-act="calisthenics-toggle"]') as HTMLElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(row().querySelector('[data-act="calisthenics-toggle"]')?.getAttribute('aria-expanded')).toBe('true');
    const steps = row().querySelector('[data-calisthenics-steps]') as HTMLElement;
    expect(steps.querySelectorAll('[data-calisthenics-step-row]')).toHaveLength(first.steps.length);
    expect(steps.textContent).toContain(first.steps[0].criterion);

    // «Освоил → следующий шаг»: шаг 2, запись в he_calisthenics_progress_v1.
    const master = row().querySelector('[data-act="calisthenics-master"]') as HTMLElement;
    expect(master.textContent).toContain('Освоил → следующий шаг');
    expect(master.style.minHeight).toBe('44px');
    fireEvent.click(master);
    expect(stepLabel()).toBe(`Шаг 2/${first.steps.length}`);
    expect(JSON.parse(localStorage.getItem('he_calisthenics_progress_v1') || '{}')).toEqual({ [first.id]: 1 });

    // Сброс возвращает на шаг 1 и очищает запись.
    fireEvent.click(row().querySelector('[data-act="calisthenics-reset"]') as HTMLElement);
    expect(stepLabel()).toBe(`Шаг 1/${first.steps.length}`);
    expect(JSON.parse(localStorage.getItem('he_calisthenics_progress_v1') || '{}')).toEqual({});

    // Освоение всех шагов: кнопка исчезает, статус «Освоено», прогресс 1 из N.
    for (let i = 0; i < first.steps.length; i += 1) {
      const next = row().querySelector('[data-act="calisthenics-master"]') as HTMLElement | null;
      if (next) fireEvent.click(next);
    }
    expect(row().querySelector('[data-act="calisthenics-master"]')).toBeNull();
    expect(stepLabel()).toBe('Освоено');
    expect(document.querySelector('[data-calisthenics-summary]')?.textContent).toBe(`Освоено 1 из ${total} движений`);
    expect(document.querySelector('[data-calisthenics-progress]')?.getAttribute('aria-valuenow')).toBe('1');
    unmount();
  });
});
