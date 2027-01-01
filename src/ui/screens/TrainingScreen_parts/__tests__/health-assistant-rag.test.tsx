/**
 * health-assistant-rag.test.tsx — D-29: локальный RAG-блок в «Ассистенте по вашим данным».
 *
 * Замки: блок `data-local-rag` с полем вопроса и кнопкой «Спросить по моим данным»
 * (44px-классы, без нативных select/checkbox), ответ `data-local-rag-answer` со
 * ссылками [n], список цитат (название/тип/дата, ≤ 5), счётчик найденного, честное
 * пустое состояние, дисклеймер; пустой ввод не запускает поиск; fetch не вызывается
 * (только локальные данные, без LLM/сети).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { HealthAssistantWorksheet } from '../StudioHealthAssistantWorksheet';
import {
  LOCAL_RAG_DISCLAIMER,
  LOCAL_RAG_HEADER,
  LOCAL_RAG_NO_MATCH_PREFIX,
} from '../../../../engines/studios/local-rag.engine';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';

function seedProfile(): void {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      id: 'test-user',
      name: 'Тест',
      role: 'user',
      settings: {
        personal: { age: 34, sex: 'male', height: 180, weight: 82 },
        pharma: { phase: 'baseline' },
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

function seedWorkout(): void {
  localStorage.setItem(
    'he_workout_log_v2',
    JSON.stringify([
      {
        sessionId: 's1',
        date: '2026-01-10',
        focus: 'Верх тела',
        exercises: [
          {
            exerciseName: 'Жим лёжа',
            sets: [
              { weightKg: 80, reps: 5 },
              { weightKg: 85, reps: 3 },
            ],
          },
          { exerciseName: 'Тяга штанги', sets: [{ weightKg: 70, reps: 8 }] },
        ],
        totalVolume: 1850,
        notes: 'Жим лёжа прошёл легко',
      },
    ]),
  );
}

function seedLabsAndNote(): void {
  localStorage.setItem(
    'he_lab_diary',
    JSON.stringify([
      {
        date: '2026-01-08',
        markers: [{ code: 'FERR', name: 'Ферритин', value: 45, unit: 'нг/мл', lln: 30, uln: 300, inRange: true }],
        totalMarkers: 1,
        abnormalCount: 0,
      },
    ]),
  );
  localStorage.setItem(
    'he_coach_notes',
    JSON.stringify({
      version: 1,
      items: [
        {
          id: 'n1',
          title: 'Колено',
          body: 'Не грузить правое колено больше 100 кг. Ферритин пересдать после курса',
          athleteId: null,
          week: null,
          pinned: false,
          dueAt: '2026-01-12',
          priority: 'normal',
          createdAt: '2026-01-01T10:00:00.000Z',
          updatedAt: '2026-01-01T10:00:00.000Z',
        },
      ],
    }),
  );
}

function renderWorksheet(): {
  container: HTMLElement;
  block: HTMLElement;
  fetchMock: ReturnType<typeof vi.fn>;
} {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  const { container } = render(<HealthAssistantWorksheet />);
  const block = container.querySelector('[data-local-rag]') as HTMLElement | null;
  if (!block) throw new Error('Не найден блок data-local-rag');
  return { container, block, fetchMock };
}

function ragInput(): HTMLInputElement {
  return screen.getByLabelText('Вопрос по локальным записям') as HTMLInputElement;
}

function ragButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: 'Спросить по моим данным' }) as HTMLButtonElement;
}

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  seedProfile();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  _resetProfileModuleStateForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('StudioHealthAssistant — локальный RAG-блок (офлайн)', () => {
  it('блок на месте: поле, кнопка «Спросить по моим данным» (disabled на пустом), дисклеймер, без select/checkbox', () => {
    const { block, fetchMock } = renderWorksheet();

    expect(within(block).getByText('Поиск по локальным данным (офлайн)')).toBeTruthy();
    expect(within(block).getByText('Только ваши записи')).toBeTruthy();
    expect(block.contains(ragInput())).toBe(true);
    const button = ragButton();
    expect(block.contains(button)).toBe(true);
    expect(button.disabled).toBe(true);
    expect(button.className).toContain('health-assistant-submit');
    expect(ragInput().className).toContain('health-assistant-input');
    expect(within(block).getByText(LOCAL_RAG_DISCLAIMER)).toBeTruthy();
    expect(block.querySelector('[data-local-rag-answer]')).toBeNull();
    expect(block.querySelector('select, input[type="checkbox"], input[type="radio"]')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ввод вопроса + кнопка: ответ data-local-rag-answer со ссылками [1], цитаты (название/тип/дата), счётчик, дисклеймер', () => {
    seedWorkout();
    seedLabsAndNote();
    const { block, fetchMock } = renderWorksheet();

    fireEvent.change(ragInput(), { target: { value: 'жим лёжа' } });
    const button = ragButton();
    expect(button.disabled).toBe(false);
    fireEvent.click(button);

    const answer = block.querySelector('[data-local-rag-answer]') as HTMLElement | null;
    expect(answer).toBeTruthy();
    expect(answer?.getAttribute('role')).toBe('status');
    const output = within(answer as HTMLElement).getByLabelText('Ответ по локальным данным');
    expect(output.textContent).toContain(LOCAL_RAG_HEADER);
    expect(output.textContent).toContain('[1]');
    expect(output.textContent).toContain('Жим лёжа');
    expect(output.textContent).toContain(LOCAL_RAG_DISCLAIMER);

    expect((answer as HTMLElement).textContent).toContain('Найдено фрагментов: 1');
    const citations = (answer as HTMLElement).querySelector('[data-local-rag-citations]') as HTMLElement | null;
    expect(citations).toBeTruthy();
    expect(citations?.textContent).toContain('[1] Тренировка: Верх тела');
    expect(citations?.textContent).toContain('Тренировки');
    expect(citations?.textContent).toContain('2026-01-10');
    const nodes = (citations as HTMLElement).querySelectorAll('[data-rag-citation]');
    expect(nodes.length).toBe(1);
    expect(nodes.length).toBeLessThanOrEqual(5);
    expect((answer as HTMLElement).querySelector('[data-local-rag-empty]')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('отправка формы (Enter) находит несколько источников: анализы и заметку', () => {
    seedWorkout();
    seedLabsAndNote();
    const { block, fetchMock } = renderWorksheet();

    const input = ragInput();
    fireEvent.change(input, { target: { value: 'ферритин' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);

    const answer = block.querySelector('[data-local-rag-answer]') as HTMLElement | null;
    expect(answer).toBeTruthy();
    const citations = (answer as HTMLElement).querySelector('[data-local-rag-citations]') as HTMLElement | null;
    expect(citations).toBeTruthy();
    expect(citations?.textContent).toContain('Анализ: Ферритин');
    expect(citations?.textContent).toContain('Анализы');
    expect(citations?.textContent).toContain('Заметка: Колено');
    expect(citations?.textContent).toContain('Заметки');
    expect(citations?.textContent).toContain('2026-01-08');
    expect(citations?.textContent).toContain('2026-01-12');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('пустой ввод: кнопка disabled, submit формы не создаёт ответ', () => {
    seedWorkout();
    const { block, fetchMock } = renderWorksheet();
    const input = ragInput();
    const form = input.closest('form') as HTMLFormElement;

    expect(ragButton().disabled).toBe(true);
    fireEvent.submit(form);
    expect(block.querySelector('[data-local-rag-answer]')).toBeNull();

    fireEvent.change(input, { target: { value: '   ' } });
    expect(ragButton().disabled).toBe(true);
    fireEvent.submit(form);
    expect(block.querySelector('[data-local-rag-answer]')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('нет совпадений → честное сообщение, пустое состояние, без цитат, дисклеймер на месте', () => {
    seedWorkout();
    seedLabsAndNote();
    const { block, fetchMock } = renderWorksheet();

    fireEvent.change(ragInput(), { target: { value: 'несуществующееслово' } });
    fireEvent.click(ragButton());

    const answer = block.querySelector('[data-local-rag-answer]') as HTMLElement | null;
    expect(answer).toBeTruthy();
    const output = within(answer as HTMLElement).getByLabelText('Ответ по локальным данным');
    expect(output.textContent).toContain(LOCAL_RAG_NO_MATCH_PREFIX);
    expect(output.textContent).toContain('«несуществующееслово»');
    expect(output.textContent).toContain(LOCAL_RAG_DISCLAIMER);
    expect((answer as HTMLElement).querySelector('[data-local-rag-citations]')).toBeNull();
    const empty = (answer as HTMLElement).querySelector('[data-local-rag-empty]') as HTMLElement | null;
    expect(empty).toBeTruthy();
    expect(empty?.textContent).toContain('ничего не найдено');
    expect((answer as HTMLElement).textContent).toContain('Ничего не найдено');
    expect((answer as HTMLElement).textContent).toContain(LOCAL_RAG_DISCLAIMER);
    expect(within(block).getByText(LOCAL_RAG_DISCLAIMER)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('пустое хранилище → честный отказ без выдуманных источников', () => {
    cleanup();
    localStorage.clear();
    seedProfile();
    const { block } = renderWorksheet();

    fireEvent.change(ragInput(), { target: { value: 'жим лёжа' } });
    fireEvent.click(ragButton());

    const answer = block.querySelector('[data-local-rag-answer]') as HTMLElement | null;
    expect(answer).toBeTruthy();
    const output = within(answer as HTMLElement).getByLabelText('Ответ по локальным данным');
    expect(output.textContent).toContain(LOCAL_RAG_NO_MATCH_PREFIX);
    expect(output.textContent).toContain(LOCAL_RAG_DISCLAIMER);
    expect((answer as HTMLElement).querySelector('[data-local-rag-citations]')).toBeNull();
    expect((answer as HTMLElement).querySelector('[data-local-rag-empty]')).toBeTruthy();
  });

  it('список цитат ограничен ≤ 5 и содержит дату/тип/название для каждого источника', () => {
    seedWorkout();
    localStorage.setItem(
      'he_coach_notes',
      JSON.stringify({
        version: 1,
        items: Array.from({ length: 8 }, (_, i) => ({
          id: `n${i}`,
          title: `Ферритин ${i}`,
          body: `Ферритин контроль номер ${i}`,
          athleteId: null,
          week: null,
          pinned: false,
          dueAt: `2026-01-${String(i + 1).padStart(2, '0')}`,
          priority: 'normal',
          createdAt: '2026-01-01T10:00:00.000Z',
          updatedAt: '2026-01-01T10:00:00.000Z',
        })),
      }),
    );
    const { block } = renderWorksheet();

    fireEvent.change(ragInput(), { target: { value: 'ферритин' } });
    fireEvent.click(ragButton());

    const citations = block.querySelector('[data-local-rag-citations]') as HTMLElement | null;
    expect(citations).toBeTruthy();
    const nodes = Array.from((citations as HTMLElement).querySelectorAll('[data-rag-citation]'));
    expect(nodes.length).toBeGreaterThanOrEqual(1);
    expect(nodes.length).toBeLessThanOrEqual(5);
    for (const node of nodes) {
      expect(node.textContent).toMatch(/^\[\d+\] Заметка: Ферритин \d+ · Заметки · 2026-01-\d{2}$/);
    }
  });
});
