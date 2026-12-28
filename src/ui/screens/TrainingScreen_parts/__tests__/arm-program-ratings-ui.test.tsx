/**
 * arm-program-ratings-ui.test.tsx — P2-5: community-оценки программ в библиотеке.
 * Проверяет: блок оценки (сводка, 5 звёзд, aria, RU/EN), интеграцию в ArmProgramLibraryV2
 * (кэш → sync → rate → обновление), честную ошибку отправки и размонтирование в полёте.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { setLocale } from '../../../../data/interactions-labels';
import { clearArmLang, setArmLang } from '../../../../data/arm-i18n';
import { ARM_READY_PROGRAMS } from '../../../../engines/arm/arm-ready-programs';

const mocks = vi.hoisted(() => ({
  configured: vi.fn(() => false),
  loadCache: vi.fn(),
  sync: vi.fn(),
  rate: vi.fn(),
}));

vi.mock('../../../../engines/arm/arm-program-ratings.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/arm/arm-program-ratings.engine')>();
  return {
    ...actual,
    armProgramRatingsConfigured: (...args: unknown[]) => mocks.configured(...(args as [])),
    loadArmProgramRatingCache: (...args: unknown[]) => mocks.loadCache(...(args as [])),
    syncArmProgramRatings: (...args: unknown[]) => mocks.sync(...(args as [])),
    rateArmProgram: (...args: unknown[]) => mocks.rate(...(args as [])),
  };
});

import { ArmProgramLibraryV2, ArmProgramRatingBlock } from '../arm-program-library-v2';
import {
  emptyArmProgramRatingCache,
  type ArmProgramRatingCache,
} from '../../../../engines/arm/arm-program-ratings.engine';

const CYRILLIC = /[А-Яа-яЁё]/;
const FIRST = ARM_READY_PROGRAMS[0];
const NOW = '2026-12-28T10:00:00.000Z';

beforeEach(() => {
  cleanup();
  localStorage.clear();
  setLocale('ru');
  mocks.configured.mockReset();
  mocks.configured.mockReturnValue(false);
  mocks.loadCache.mockReset();
  mocks.loadCache.mockReturnValue(emptyArmProgramRatingCache());
  mocks.sync.mockReset();
  mocks.sync.mockResolvedValue({ ok: false, cache: emptyArmProgramRatingCache() });
  mocks.rate.mockReset();
  mocks.rate.mockResolvedValue({ ok: false, code: 'no_token', cache: emptyArmProgramRatingCache() });
});

afterEach(() => {
  cleanup();
  clearArmLang();
  setLocale('ru');
});

describe('ArmProgramRatingBlock: представление', () => {
  it('RU: сводка ★ avg · votes, 5 звёзд, aria-pressed, aria-label и клик', () => {
    const onRate = vi.fn();
    const { container, rerender } = render(
      <ArmProgramRatingBlock programId="al_rt_base_4w" avg={4.5} votes={12} myStars={4} onRate={onRate} />,
    );
    const block = container.querySelector('[data-arm="prog-rating"]')!;
    expect(block.getAttribute('data-program-id')).toBe('al_rt_base_4w');
    expect(container.querySelector('[data-arm="prog-rating-summary"]')?.textContent).toBe('★ 4.5 · 12 оценок');
    const stars = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-arm="prog-rate-star"]'));
    expect(stars).toHaveLength(5);
    expect(stars.map((b) => b.getAttribute('data-star'))).toEqual(['1', '2', '3', '4', '5']);
    expect(stars[3].getAttribute('aria-pressed')).toBe('true');
    expect(stars[4].getAttribute('aria-pressed')).toBe('false');
    expect(stars[0].getAttribute('aria-label')).toBe('Оценить на 1');
    expect(stars[4].getAttribute('aria-label')).toBe('Оценить на 5');
    fireEvent.click(stars[4]);
    expect(onRate).toHaveBeenCalledWith('al_rt_base_4w', 5);

    rerender(<ArmProgramRatingBlock programId="al_rt_base_4w" avg={0} votes={0} myStars={null} />);
    expect(container.querySelector('[data-arm="prog-rating-summary"]')?.textContent).toBe('Пока нет оценок');
    const starsAfter = Array.from(container.querySelectorAll('[data-arm="prog-rate-star"]'));
    expect(starsAfter.every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true);
  });

  it('RU плюрализация (1 оценка / 2 оценки / 5 оценок) и EN-режим без кириллицы', () => {
    const { container, rerender } = render(<ArmProgramRatingBlock programId="p_1" avg={4} votes={1} myStars={null} />);
    expect(container.textContent).toContain('★ 4.0 · 1 оценка');
    rerender(<ArmProgramRatingBlock programId="p_1" avg={4} votes={2} myStars={null} />);
    expect(container.textContent).toContain('★ 4.0 · 2 оценки');
    rerender(<ArmProgramRatingBlock programId="p_1" avg={4} votes={5} myStars={null} />);
    expect(container.textContent).toContain('★ 4.0 · 5 оценок');

    act(() => setLocale('en'));
    rerender(<ArmProgramRatingBlock programId="p_1" avg={4.5} votes={1} myStars={3} />);
    expect(container.textContent).toContain('★ 4.5 · 1 rating');
    expect(container.textContent).not.toMatch(CYRILLIC);
    expect(container.querySelector('[data-arm="prog-rate-star"][data-star="1"]')?.getAttribute('aria-label')).toBe(
      'Rate 1',
    );
    expect(container.querySelector('[data-arm="prog-rating"]')?.textContent || '').not.toMatch(CYRILLIC);

    rerender(
      <ArmProgramRatingBlock
        programId="p_1"
        avg={0}
        votes={0}
        myStars={null}
        error="No connection to server — rating not submitted."
      />,
    );
    expect(container.textContent).toContain('No ratings yet');
    expect(container.querySelector('[data-arm="prog-rating-error"]')?.textContent).toContain('No connection');
    expect(container.textContent).not.toMatch(CYRILLIC);
  });

  it('ES: сводка на испанском (valoración/valoraciones), без кириллицы и без английского ratings', () => {
    setArmLang('es');
    const { container, rerender } = render(
      <ArmProgramRatingBlock programId="p_1" avg={4.5} votes={1} myStars={null} />,
    );
    expect(container.querySelector('[data-arm="prog-rating-summary"]')?.textContent).toBe('★ 4.5 · 1 valoración');
    rerender(<ArmProgramRatingBlock programId="p_1" avg={4.5} votes={12} myStars={null} />);
    expect(container.querySelector('[data-arm="prog-rating-summary"]')?.textContent).toBe('★ 4.5 · 12 valoraciones');
    expect(container.textContent).not.toMatch(CYRILLIC);
    expect(container.textContent).not.toMatch(/\bratings?\b/);
  });
});

describe('ArmProgramLibraryV2: community-оценки', () => {
  it('RU: локальный кэш → sync → rate, обновление сводки и моей оценки', async () => {
    const baseCache: ArmProgramRatingCache = {
      version: 1,
      updatedAt: '2026-12-28T08:00:00Z',
      summaries: { [FIRST.id]: { votes: 3, avg: 4.666 } },
      mine: { [FIRST.id]: { stars: 2, updatedAt: '2026-12-28T08:00:00Z' } },
    };
    const syncedCache: ArmProgramRatingCache = {
      version: 1,
      updatedAt: '2026-12-28T09:00:00Z',
      summaries: { [FIRST.id]: { votes: 4, avg: 4.75 } },
      mine: { [FIRST.id]: { stars: 2, updatedAt: '2026-12-28T08:00:00Z' } },
    };
    const ratedCache: ArmProgramRatingCache = {
      version: 1,
      updatedAt: '2026-12-28T09:00:00Z',
      summaries: { [FIRST.id]: { votes: 5, avg: 4.8 } },
      mine: { [FIRST.id]: { stars: 5, updatedAt: NOW } },
    };
    mocks.loadCache.mockReturnValue(baseCache);
    mocks.configured.mockReturnValue(true);
    mocks.sync.mockResolvedValue({ ok: true, cache: syncedCache });
    mocks.rate.mockResolvedValue({ ok: true, cache: ratedCache });

    const { container } = render(<ArmProgramLibraryV2 />);
    const blocks = container.querySelectorAll('[data-arm="prog-rating"]');
    expect(blocks).toHaveLength(ARM_READY_PROGRAMS.length);
    await waitFor(() => expect(mocks.sync).toHaveBeenCalledTimes(1));

    const firstBlock = () =>
      container.querySelector(`[data-arm="prog-rating"][data-program-id="${FIRST.id}"]`) as HTMLElement;
    await waitFor(() => expect(firstBlock().textContent).toContain('★ 4.8 · 4 оценки'));
    expect(firstBlock().querySelector('[data-arm="prog-rate-star"][data-star="2"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );

    fireEvent.click(firstBlock().querySelector('[data-arm="prog-rate-star"][data-star="5"]')!);
    await waitFor(() => expect(mocks.rate).toHaveBeenCalledTimes(1));
    expect(mocks.rate.mock.calls[0][0]).toBe(FIRST.id);
    expect(mocks.rate.mock.calls[0][1]).toBe(5);
    expect(typeof mocks.rate.mock.calls[0][2]).toBe('string');
    await waitFor(() => expect(firstBlock().textContent).toContain('★ 4.8 · 5 оценок'));
    expect(firstBlock().querySelector('[data-arm="prog-rate-star"][data-star="5"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(firstBlock().querySelector('[data-arm="prog-rating-error"]')).toBeNull();
  }, 30000);

  it('RU: ошибка отправки (no_token) — честный текст, сводка и звёзды не подменяются', async () => {
    mocks.loadCache.mockReturnValue(emptyArmProgramRatingCache());
    mocks.configured.mockReturnValue(false);
    mocks.rate.mockResolvedValue({ ok: false, code: 'no_token', cache: emptyArmProgramRatingCache() });

    const { container } = render(<ArmProgramLibraryV2 />);
    expect(mocks.sync).not.toHaveBeenCalled();
    const firstBlock = () =>
      container.querySelector(`[data-arm="prog-rating"][data-program-id="${FIRST.id}"]`) as HTMLElement;
    expect(firstBlock().textContent).toContain('Пока нет оценок');

    fireEvent.click(firstBlock().querySelector('[data-arm="prog-rate-star"][data-star="4"]')!);
    await waitFor(() =>
      expect(firstBlock().querySelector('[data-arm="prog-rating-error"]')?.textContent).toContain('Войдите в облако'),
    );
    expect(firstBlock().textContent).toContain('Пока нет оценок');
    expect(firstBlock().querySelector('[data-arm="prog-rate-star"][data-star="4"]')?.getAttribute('aria-pressed')).toBe(
      'false',
    );
  }, 30000);

  it('RU: rate_limited и invalid_program_id показываются честными сообщениями (без подмены оценки)', async () => {
    mocks.loadCache.mockReturnValue(emptyArmProgramRatingCache());
    mocks.configured.mockReturnValue(false);

    mocks.rate.mockResolvedValue({ ok: false, code: 'rate_limited', cache: emptyArmProgramRatingCache() });
    const first = render(<ArmProgramLibraryV2 />);
    const firstBlock = () =>
      first.container.querySelector(`[data-arm="prog-rating"][data-program-id="${FIRST.id}"]`) as HTMLElement;
    fireEvent.click(firstBlock().querySelector('[data-arm="prog-rate-star"][data-star="5"]')!);
    await waitFor(() =>
      expect(firstBlock().querySelector('[data-arm="prog-rating-error"]')?.textContent).toContain(
        'Слишком много новых оценок',
      ),
    );
    expect(firstBlock().textContent).toContain('Пока нет оценок');
    expect(firstBlock().querySelector('[data-arm="prog-rate-star"][data-star="5"]')?.getAttribute('aria-pressed')).toBe(
      'false',
    );
    first.unmount();

    mocks.rate.mockResolvedValue({ ok: false, code: 'invalid_program_id', cache: emptyArmProgramRatingCache() });
    const second = render(<ArmProgramLibraryV2 />);
    const secondBlock = second.container.querySelector(
      `[data-arm="prog-rating"][data-program-id="${FIRST.id}"]`,
    ) as HTMLElement;
    fireEvent.click(secondBlock.querySelector('[data-arm="prog-rate-star"][data-star="4"]')!);
    await waitFor(() =>
      expect(secondBlock.querySelector('[data-arm="prog-rating-error"]')?.textContent).toContain(
        'Некорректный ID программы.',
      ),
    );
  }, 30000);

  it('EN: rate_limited и invalid_program_id без кириллицы', async () => {
    act(() => setLocale('en'));
    mocks.loadCache.mockReturnValue(emptyArmProgramRatingCache());
    mocks.configured.mockReturnValue(false);
    mocks.rate.mockResolvedValue({ ok: false, code: 'rate_limited', cache: emptyArmProgramRatingCache() });
    const { container, unmount } = render(<ArmProgramLibraryV2 />);
    const firstBlock = container.querySelector(
      `[data-arm="prog-rating"][data-program-id="${FIRST.id}"]`,
    ) as HTMLElement;
    fireEvent.click(firstBlock.querySelector('[data-arm="prog-rate-star"][data-star="5"]')!);
    await waitFor(() =>
      expect(firstBlock.querySelector('[data-arm="prog-rating-error"]')?.textContent).toContain('Too many new ratings'),
    );
    expect(firstBlock.querySelector('[data-arm="prog-rating-error"]')?.textContent || '').not.toMatch(CYRILLIC);
    unmount();

    mocks.rate.mockResolvedValue({
      ok: false,
      code: 'invalid_program_id',
      cache: emptyArmProgramRatingCache(),
    });
    const second = render(<ArmProgramLibraryV2 />);
    const secondBlock = second.container.querySelector(
      `[data-arm="prog-rating"][data-program-id="${FIRST.id}"]`,
    ) as HTMLElement;
    fireEvent.click(secondBlock.querySelector('[data-arm="prog-rate-star"][data-star="3"]')!);
    await waitFor(() =>
      expect(secondBlock.querySelector('[data-arm="prog-rating-error"]')?.textContent).toContain('Invalid program ID.'),
    );
    expect(secondBlock.querySelector('[data-arm="prog-rating-error"]')?.textContent || '').not.toMatch(CYRILLIC);
  }, 30000);

  it('EN: все блоки оценок без кириллицы, aria-label Rate N, ошибка сети EN', async () => {
    act(() => setLocale('en'));
    const cache: ArmProgramRatingCache = {
      version: 1,
      updatedAt: '',
      summaries: { [FIRST.id]: { votes: 1, avg: 4 } },
      mine: {},
    };
    mocks.loadCache.mockReturnValue(cache);
    mocks.configured.mockReturnValue(false);
    mocks.rate.mockResolvedValue({ ok: false, code: 'network', cache });

    const { container } = render(<ArmProgramLibraryV2 />);
    const blocks = Array.from(container.querySelectorAll<HTMLElement>('[data-arm="prog-rating"]'));
    expect(blocks).toHaveLength(ARM_READY_PROGRAMS.length);
    for (const block of blocks) {
      expect(block.textContent || '').not.toMatch(CYRILLIC);
      for (const btn of Array.from(block.querySelectorAll('[data-arm="prog-rate-star"]'))) {
        const label = btn.getAttribute('aria-label') || '';
        expect(label).toMatch(/^Rate [1-5]$/);
        expect(label).not.toMatch(CYRILLIC);
      }
    }
    const firstBlock = container.querySelector(
      `[data-arm="prog-rating"][data-program-id="${FIRST.id}"]`,
    ) as HTMLElement;
    expect(firstBlock.textContent).toContain('★ 4.0 · 1 rating');
    fireEvent.click(firstBlock.querySelector('[data-arm="prog-rate-star"][data-star="5"]')!);
    await waitFor(() =>
      expect(firstBlock.querySelector('[data-arm="prog-rating-error"]')?.textContent).toContain(
        'No connection to server',
      ),
    );
    expect(firstBlock.querySelector('[data-arm="prog-rating-error"]')?.textContent || '').not.toMatch(CYRILLIC);
  }, 30000);

  it('размонтирование во время запроса не падает', async () => {
    mocks.loadCache.mockReturnValue(emptyArmProgramRatingCache());
    mocks.configured.mockReturnValue(false);
    let resolveRate: (value: unknown) => void = () => {};
    mocks.rate.mockReturnValue(
      new Promise((resolve) => {
        resolveRate = resolve;
      }),
    );
    const { container, unmount } = render(<ArmProgramLibraryV2 />);
    const btn = container.querySelector(
      `[data-arm="prog-rating"][data-program-id="${FIRST.id}"] [data-arm="prog-rate-star"][data-star="3"]`,
    )!;
    fireEvent.click(btn);
    expect(mocks.rate).toHaveBeenCalledTimes(1);
    unmount();
    resolveRate({ ok: true, cache: emptyArmProgramRatingCache() });
    await Promise.resolve();
    expect(mocks.rate).toHaveBeenCalledTimes(1);
  }, 30000);
});
