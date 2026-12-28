/**
 * arm-i18n-ui07-club-library.test.tsx — ARM-язык (RU/EN/ES) для партиции ui-07:
 * клубный состав, библиотека готовых программ и карточка-ссылка Видео-лаборатории.
 * Проверяем ES/EN-рендер без кириллицы и реактивность setArmLang.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { clearArmLang, setArmLang } from '../../../../data/arm-i18n';
import { setLocale } from '../../../../data/interactions-labels';
import { ArmProgramLibraryV2 } from '../arm-program-library-v2';
import { ArmClubRosterCard } from '../arm-club-roster-card';
import { VideoHubLinkCard } from '../VideoHubLinkCard';

const CYR = /[\u0400-\u04FF]/;

function expectNoCyrillic(root: Element): void {
  expect(root.textContent || '').not.toMatch(CYR);
  for (const el of Array.from(root.querySelectorAll('[aria-label],[placeholder],[title],[alt]'))) {
    for (const attr of ['aria-label', 'placeholder', 'title', 'alt']) {
      const val = el.getAttribute(attr);
      if (val) expect(val, `${el.tagName} ${attr}`).not.toMatch(CYR);
    }
  }
}

const LIBRARY_PROFILE = {
  discipline: 'armwrestling',
  goal: 'strength',
  level: 'intermediate',
  technique: 'balanced',
  gymProfileId: 'full_gym' as const,
  daysPerWeek: 4,
};

beforeEach(() => {
  cleanup();
  localStorage.clear();
  clearArmLang();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  clearArmLang();
  setLocale('ru');
  localStorage.clear();
});

describe('ui-07 ARM i18n: ArmProgramLibraryV2', () => {
  it('RU → ES → EN → RU: испанские/английские подписи без кириллицы и реактивность', () => {
    const { container } = render(<ArmProgramLibraryV2 profile={LIBRARY_PROFILE} />);
    expect(container.textContent).toContain('Готовые программы');

    act(() => setArmLang('es'));
    expect(container.textContent).toContain('Programas listas');
    expect(container.textContent).toContain('Filtros');
    expect(screen.getByPlaceholderText('Buscar: hook, axle, 8 semanas…')).toBeTruthy();
    expect(screen.getByLabelText('Buscar programas listos')).toBeTruthy();
    expectNoCyrillic(container);
    expect(container.textContent).not.toContain('Готовые программы');

    act(() => setArmLang('en'));
    expect(container.textContent).toContain('Ready-made programs');
    expect(screen.getByPlaceholderText('Search: hook, axle, 8 weeks…')).toBeTruthy();
    expectNoCyrillic(container);

    act(() => setArmLang('ru'));
    expect(container.textContent).toContain('Готовые программы');
    expect(screen.getByLabelText('Поиск готовых программ')).toBeTruthy();
    expect(container.textContent).not.toContain('Programas listas');
  });
});

describe('ui-07 ARM i18n: ArmClubRosterCard', () => {
  it('RU → ES → EN → RU: локальный состав и серверная секция без кириллицы в ES/EN', () => {
    const { container } = render(<ArmClubRosterCard />);
    expect(container.textContent).toContain('Клуб и состав (локально)');

    act(() => setArmLang('es'));
    expect(container.textContent).toContain('Club en servidor (Supabase)');
    expect(container.textContent).toContain('Club y plantel (local)');
    expect(container.textContent).toContain('Añadir miembro');
    // ES-роли и ES-дисклеймер (а не английские/русские подстановки).
    expect(container.querySelector('[data-arm="v3-club-add-role"][data-role="owner"]')?.textContent).toBe(
      'propietario',
    );
    expect(container.querySelector('[data-arm="v3-club-add-role"][data-role="coach"]')?.textContent).toBe('entrenador');
    expect(container.querySelector('[data-arm="v3-club-add-role"][data-role="athlete"]')?.textContent).toBe('atleta');
    expect(container.querySelector('[data-arm="v3-club-add-role"][data-role="viewer"]')?.textContent).toBe(
      'observador',
    );
    expect(container.querySelector('[data-arm="v3-club-counts"]')?.textContent).toContain('propietario: 0');
    const esDisclaimer = container.querySelector('[data-arm="v3-club-roster-disclaimer"]')?.textContent || '';
    expect(esDisclaimer).toMatch(/etiquetas locales/i);
    expect(esDisclaimer).toMatch(/control de acceso/i);
    expect(esDisclaimer).toMatch(/bloqueador externo/i);
    expect(esDisclaimer).not.toMatch(/access control/i);
    expectNoCyrillic(container);
    expect(container.textContent).not.toContain('Клуб и состав');

    act(() => setArmLang('en'));
    expect(container.textContent).toContain('Server club (Supabase)');
    expect(container.textContent).toContain('Club and roster (local)');
    expect(container.textContent).toContain('Add member');
    expect(container.querySelector('[data-arm="v3-club-add-role"][data-role="viewer"]')?.textContent).toBe('viewer');
    expect(container.querySelector('[data-arm="v3-club-roster-disclaimer"]')?.textContent).toMatch(
      /not access control/i,
    );
    expectNoCyrillic(container);

    act(() => setArmLang('ru'));
    expect(container.textContent).toContain('Клуб и состав (локально)');
    expect(container.textContent).not.toContain('Club and roster');
  });
});

describe('ui-07 ARM i18n: VideoHubLinkCard', () => {
  it('RU → ES → EN → RU: дефолты карточки локализованы', () => {
    const { container } = render(<VideoHubLinkCard sport="arm" />);
    expect(container.textContent).toContain('Видео-лаборатория PRO');

    act(() => setArmLang('es'));
    expect(container.textContent).toContain('Laboratorio de vídeo PRO');
    expect(container.textContent).toContain('Abrir en el Centro de vídeo PRO');
    expectNoCyrillic(container);

    act(() => setArmLang('en'));
    expect(container.textContent).toContain('Video Lab PRO');
    expect(container.textContent).toContain('Open in Video Hub PRO');
    expectNoCyrillic(container);

    act(() => setArmLang('ru'));
    expect(container.textContent).toContain('Видео-лаборатория PRO');
    expect(container.textContent).toContain('Открыть в Видео-хабе PRO');
  });
});
