/**
 * ss-wave19-technique-card.test.tsx — волна 19 (UI ТА/стронг, карточка техники):
 *  - B-1: дубли exerciseId в плане ключуются полным вхождением (week/day/exIdx/
 *    occurrence/id), а не первым id: у каждого вхождения свой planTempo/отдых,
 *    чипы различаются ключом/подписью «(2)», поиск не смешивает дубли с планом;
 *  - B-22: содержимое копирования техники — ожидаемые секции (техника, профиль,
 *    отдых, темп плана, биомеханика/целевая мышца), без дублей значения темпа,
 *    для пустых данных секций нет.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { StrengthTechniqueCard } from '../StrengthTechniqueCard';
import { getExerciseInstructions } from '../../../../engines/strength-sport/strength-sport-exercise-instructions.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

interface PlanExInput {
  id: string;
  name?: string;
  tempo?: string;
  workTempo?: string;
  restSeconds?: number;
}

function planWithExercises(sessions: PlanExInput[][], opts: { weeks?: number } = {}): StrengthSportPlan {
  const weeks = opts.weeks ?? 1;
  const weeksData = Array.from({ length: weeks }, (_, wi) => ({
    week: wi + 1,
    phase: 'accumulation',
    deload: false,
    sessions: sessions.map((exercises, si) => ({
      day: si + 1,
      week: wi + 1,
      sessionTag: 'strength_day',
      character: 'тяж',
      exercises: exercises.map((e) => ({
        id: e.id,
        name: e.name ?? getExerciseInstructions(e.id)?.name ?? e.id,
        group: 'legs',
        pattern: 'squat',
        role: 'primary',
        character: 'тяж',
        sets: 1,
        reps: '3',
        rir: 2,
        weight: 100,
        workSets: [{ reps: 3, rir: 2, weight: 100, ...(e.workTempo ? { tempo: e.workTempo } : {}) }],
        ...(e.tempo ? { tempo: e.tempo } : {}),
        ...(e.restSeconds ? { restSeconds: e.restSeconds } : {}),
      })),
    })),
  }));
  return {
    id: 'p-wave19-tech',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks,
    patternId: 'test',
    weeksData,
    workMax: {},
  } as unknown as StrengthSportPlan;
}

function openCard(): void {
  fireEvent.click(screen.getByRole('button', { name: /Техника/ }));
}

function setClipboard(writeText: ReturnType<typeof vi.fn>): void {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}

async function copyCurrent(container: HTMLElement, writeText: ReturnType<typeof vi.fn>): Promise<string> {
  const btn = screen.getByRole('button', { name: 'Копировать технику' });
  fireEvent.click(btn);
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  const calls = writeText.mock.calls;
  const written = String(calls[calls.length - 1][0]);
  await waitFor(() => expect(container.querySelector('[data-copy-status]')?.textContent).toBe('Скопировано'));
  return written;
}

function planChips(container: HTMLElement): HTMLButtonElement[] {
  return Array.from(
    container.querySelectorAll('[data-ss="technique-picker"] button[data-ss-ex-id]'),
  ) as HTMLButtonElement[];
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  try {
    delete (navigator as any).clipboard;
  } catch {
    /* no-op */
  }
  vi.restoreAllMocks();
});

describe('Волна 19 (B-1): дубли exerciseId в плане не смешивают planTempo/отдых', () => {
  it('две одинаковые back_squat с разным tempo/rest → два чипа с разными ключами/подписями, у каждого свой planTempo и отдых', () => {
    const plan = planWithExercises([
      [
        { id: 'back_squat', name: 'Присед со штангой', tempo: '2-1-1', restSeconds: 120 },
        { id: 'back_squat', name: 'Присед со штангой', workTempo: '3-0-1', restSeconds: 180 },
        { id: 'deadlift', restSeconds: 90 },
      ],
    ]);
    const { container } = render(<StrengthTechniqueCard plan={plan} />);
    openCard();

    const squatChips = planChips(container).filter((c) => c.getAttribute('data-ss-ex-id') === 'back_squat');
    expect(squatChips).toHaveLength(2);
    const keys = squatChips.map((c) => c.getAttribute('data-ss-ex-key') || '');
    expect(keys.every((k) => k.length > 0)).toBe(true);
    expect(new Set(keys).size).toBe(2);
    // Ключ включает полное вхождение (week/day/exIdx/occurrence/id), а не только id.
    expect(keys[0]).toContain('|back_squat');
    expect(keys[0]).not.toBe(keys[1]);
    expect(squatChips.map((c) => c.textContent)).toEqual(['Присед со штангой', 'Присед со штангой (2)']);

    const deadChip = planChips(container).find((c) => c.getAttribute('data-ss-ex-id') === 'deadlift')!;
    expect(deadChip).toBeTruthy();
    expect(deadChip.textContent).toBe(getExerciseInstructions('deadlift')!.name);
    expect(deadChip.textContent).not.toContain('(2)');

    // Первое вхождение — дефолтный выбор: profile guidance отдельно, planTempo 2-1-1, отдых 120.
    expect(squatChips[0].getAttribute('aria-pressed')).toBe('true');
    expect(squatChips[1].getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-ss="technique-plan-tempo"]')?.textContent).toBe('Темп плана: 2-1-1');
    expect(container.querySelector('[data-ss="technique-rest"]')?.textContent).toBe('Отдых: 120 с');
    const profileTempo = getExerciseInstructions('back_squat')!.tempo;
    expect(container.querySelector('[data-ss="technique-tempo"]')?.textContent).toContain(profileTempo);

    // Второе вхождение: свой tempo (из workSets[].tempo) и свой отдых, чужой не протекает.
    fireEvent.click(squatChips[1]);
    expect(squatChips[0].getAttribute('aria-pressed')).toBe('false');
    expect(squatChips[1].getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-ss="technique-plan-tempo"]')?.textContent).toBe('Темп плана: 3-0-1');
    expect(container.querySelector('[data-ss="technique-rest"]')?.textContent).toBe('Отдых: 180 с');
    expect(container.querySelector('[data-ss="technique-tempo"]')?.textContent).toContain(profileTempo);
    const text = container.textContent || '';
    expect(text).not.toContain('2-1-1');
    expect(text.split('3-0-1').length - 1 >= 1).toBe(true);

    // Уникальный deadlift без tempo: без строки планового темпа, свой отдых.
    fireEvent.click(deadChip);
    expect(container.querySelector('[data-ss="technique-name"]')?.textContent).toBe(
      getExerciseInstructions('deadlift')!.name,
    );
    expect(container.querySelector('[data-ss="technique-plan-tempo"]')).toBeNull();
    expect(container.querySelector('[data-ss="technique-rest"]')?.textContent).toBe('Отдых: 90 с');
  });

  it('уникальные id — как раньше: один чип на id, имя без «(2)»; одинаковый вариант по неделям не плодит чипы', () => {
    const plan = planWithExercises(
      [
        [
          { id: 'back_squat', tempo: '2-1-1', restSeconds: 120 },
          { id: 'deadlift', restSeconds: 90 },
        ],
      ],
      { weeks: 3 },
    );
    const { container } = render(<StrengthTechniqueCard plan={plan} />);
    openCard();

    const chips = planChips(container);
    expect(chips.map((c) => c.getAttribute('data-ss-ex-id'))).toEqual(['back_squat', 'deadlift']);
    expect(chips.map((c) => c.textContent)).toEqual([
      getExerciseInstructions('back_squat')!.name,
      getExerciseInstructions('deadlift')!.name,
    ]);
    expect(chips[0].getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-ss="technique-plan-tempo"]')?.textContent).toBe('Темп плана: 2-1-1');
    expect(container.querySelector('[data-ss="technique-rest"]')?.textContent).toBe('Отдых: 120 с');

    fireEvent.click(chips[1]);
    expect(chips[1].getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-ss="technique-name"]')?.textContent).toBe(
      getExerciseInstructions('deadlift')!.name,
    );
    expect(container.querySelector('[data-ss="technique-plan-tempo"]')).toBeNull();
    expect(container.querySelector('[data-ss="technique-rest"]')?.textContent).toBe('Отдых: 90 с');
  });

  it('поиск не смешивает дубли с планом: результат поиска без plan-полей, возврат на чип — снова свой темп/отдых; копирование по выбранному вхождению', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);
    const plan = planWithExercises([
      [
        { id: 'back_squat', name: 'Присед со штангой', tempo: '2-1-1', restSeconds: 120 },
        { id: 'back_squat', name: 'Присед со штангой', tempo: '3-0-1', restSeconds: 180 },
      ],
    ]);
    const { container } = render(<StrengthTechniqueCard plan={plan} />);
    openCard();

    const chips = planChips(container);
    expect(chips).toHaveLength(2);

    // Выбор из поиска — обычная справочная карточка без плановых tempo/rest.
    const input = container.querySelector('[data-ss="technique-search"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'присед' } });
    const resultBtn = container.querySelector(
      '[data-ss="technique-result"][data-ss-ex-id="back_squat"]',
    ) as HTMLButtonElement;
    expect(resultBtn).toBeTruthy();
    fireEvent.click(resultBtn);
    expect(resultBtn.getAttribute('aria-pressed')).toBe('true');
    for (const chip of chips) expect(chip.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-ss="technique-plan-tempo"]')).toBeNull();
    expect(container.querySelector('[data-ss="technique-rest"]')).toBeNull();

    const searchCopy = await copyCurrent(container, writeText);
    const profileTempo = getExerciseInstructions('back_squat')!.tempo;
    expect(searchCopy).toContain(`Темп: ${profileTempo}`);
    expect(searchCopy).not.toContain('Темп плана:');
    expect(searchCopy).not.toContain('2-1-1');
    expect(searchCopy).not.toContain('3-0-1');

    // Возврат на второе вхождение плана — снова его planTempo/отдых, копия тоже.
    fireEvent.click(chips[1]);
    expect(chips[1].getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-ss="technique-plan-tempo"]')?.textContent).toBe('Темп плана: 3-0-1');
    expect(container.querySelector('[data-ss="technique-rest"]')?.textContent).toBe('Отдых: 180 с');
    await waitFor(() => expect(container.querySelector('[data-copy-status]')).toBeNull());

    const planCopy = await copyCurrent(container, writeText);
    expect(planCopy).toContain('Темп плана: 3-0-1');
    expect(planCopy).toContain('Отдых: 180 с');
    expect(planCopy).not.toContain('2-1-1');
    expect(planCopy.split('3-0-1').length - 1).toBe(1);
  });
});

describe('Волна 19 (B-22): содержимое копирования техники', () => {
  it('deadlift из плана: секции техники/профиля/биомеханики/целевой мышцы, отдых и темп плана без дублей', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);
    const plan = planWithExercises([[{ id: 'deadlift', name: 'Становая тяга', tempo: '4-0-2', restSeconds: 150 }]]);
    const { container } = render(<StrengthTechniqueCard plan={plan} />);
    openCard();

    const instr = getExerciseInstructions('deadlift')!;
    expect(instr.biomech).toBeTruthy();
    expect(instr.targetMuscle).toBeTruthy();
    const target = instr.targetMuscle!;

    const written = await copyCurrent(container, writeText);
    const lines = written.split('\n');

    expect(written).toContain(instr.name);
    expect(written).toContain('Техника:');
    expect(written).toContain(instr.steps[0]);
    expect(written).toContain('Cue:');
    expect(written).toContain(instr.cues[0]);
    expect(written).toContain('Ошибки:');
    expect(written).toContain(instr.mistakes[0]);
    expect(written).toContain('Биомеханика (справочник):');
    expect(written).toContain('Нагрузка на суставы:');
    expect(written).toContain('Первичные мышцы:');
    expect(written).toContain('Целевая мышца (справочник):');
    expect(written).toContain(`MMC: ${target.mmc}`);
    expect(written).toContain('Cue справочника:');
    expect(written).toContain('Источник:');
    expect(written).toContain(`Темп: ${instr.tempo}`);
    expect(written).toContain('Темп плана: 4-0-2');
    expect(written).toContain('Отдых: 150 с');
    // Заголовок каждой секции встречается один раз, значение планового темпа — один раз.
    expect(lines.filter((l) => l === 'Биомеханика (справочник):')).toHaveLength(1);
    expect(lines.filter((l) => l === 'Целевая мышца (справочник):')).toHaveLength(1);
    expect(written.split('4-0-2').length - 1).toBe(1);
    expect(lines.filter((l) => l.startsWith('Темп'))).toEqual([`Темп: ${instr.tempo}`, `Темп плана: 4-0-2`]);
  });

  it('план tempo == профильный guidance: в карточке и копии значение темпа не дублируется', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);
    const profileTempo = getExerciseInstructions('back_squat')!.tempo;
    expect(profileTempo.length).toBeGreaterThan(0);
    const plan = planWithExercises([
      [{ id: 'back_squat', name: 'Присед со штангой', tempo: profileTempo, restSeconds: 120 }],
    ]);
    const { container } = render(<StrengthTechniqueCard plan={plan} />);
    openCard();

    expect(container.querySelector('[data-ss="technique-plan-tempo"]')).toBeNull();
    expect(container.querySelector('[data-ss="technique-tempo"]')?.textContent).toContain(profileTempo);

    const written = await copyCurrent(container, writeText);
    const tempoLines = written.split('\n').filter((l) => l.startsWith('Темп'));
    expect(tempoLines).toEqual([`Темп: ${profileTempo}`]);
    expect(written).not.toContain('Темп плана:');
    expect(written).toContain('Отдых: 120 с');
  });

  it('пустые данные: snatch без биомеханики/целевой мышцы — секций нет; generic — без пустых профильных строк', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard(writeText);

    const snatchSide = render(<StrengthTechniqueCard exerciseId="snatch" />);
    openCard();
    const snatchText = await copyCurrent(snatchSide.container, writeText);
    expect(snatchText).toContain('Техника:');
    expect(snatchText).toContain(`Темп: ${getExerciseInstructions('snatch')!.tempo}`);
    expect(snatchText).not.toContain('Биомеханика (справочник):');
    expect(snatchText).not.toContain('Целевая мышца (справочник):');
    expect(snatchText).not.toContain('Отдых:');
    expect(snatchText).not.toContain('Темп плана:');
    snatchSide.unmount();

    const genericSide = render(<StrengthTechniqueCard exerciseId="custom_unknown_wave19_xyz" />);
    openCard();
    const genericText = await copyCurrent(genericSide.container, writeText);
    expect(genericText).toContain('custom_unknown_wave19_xyz');
    expect(genericText).toContain('нет данных каталога — общий ориентир');
    expect(genericText).toContain('Альтернативы: нет данных');
    expect(genericText).not.toContain('Биомеханика (справочник):');
    expect(genericText).not.toContain('Целевая мышца (справочник):');
    expect(genericText).not.toContain('Растяжка/подготовка:');
    expect(genericText).not.toContain('Пик движения:');
    expect(genericText).not.toContain('Темп:');
    expect(genericText).not.toContain('Отдых:');
  });
});
