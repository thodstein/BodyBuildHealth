/**
 * profile-diaries-deeplinks.test.tsx — deep-link `initialView` сразу открывает
 * нужный дневник (ProfileScreen_v2 → ProfileDiariesTab), а не список.
 * 'diary'/undefined/неизвестное значение → список встроенных дневников.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { ProfileDiariesTab } from '../ProfileDiariesTab';

const DIARY_ROOT: Record<string, string> = {
  sleep: '.sleep-window',
  bp: '.bp-window',
  weight: '.wd-diary',
  measurements: '.wd-diary',
  injection: '.injection-window',
  health: '.health-window',
  cardio: '.cardio-window',
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => cleanup());

describe('ProfileDiariesTab — deep-link initialView', () => {
  for (const [view, selector] of Object.entries(DIARY_ROOT)) {
    it(`initialView="${view}" открывает дневник ${selector}`, () => {
      const { container } = render(<ProfileDiariesTab initialView={view} />);
      expect(container.querySelector(selector)).not.toBeNull();
      // Список встроенных дневников при этом не рендерится.
      expect(screen.queryByText('Встроенные дневники')).toBeNull();
    });
  }

  it('initialView="diary" показывает список дневников', () => {
    const { container } = render(<ProfileDiariesTab initialView="diary" />);
    expect(screen.getByText('Встроенные дневники')).toBeTruthy();
    expect(container.querySelector(Object.values(DIARY_ROOT).join(','))).toBeNull();
  });

  it('без initialView показывает список дневников', () => {
    const { container } = render(<ProfileDiariesTab />);
    expect(screen.getByText('Встроенные дневники')).toBeTruthy();
    expect(container.querySelector(Object.values(DIARY_ROOT).join(','))).toBeNull();
  });

  it('неизвестный initialView безопасно падает на список', () => {
    const { container } = render(<ProfileDiariesTab initialView="unknown-diery" />);
    expect(screen.getByText('Встроенные дневники')).toBeTruthy();
    expect(container.querySelector(Object.values(DIARY_ROOT).join(','))).toBeNull();
  });
});
