/**
 * ss-content-why-ui-2026-12.test.tsx — UI-проводка «что/зачем/почему» в плане ТА/стронга:
 * краткая строка «Что» у упражнения (видна и в свёрнутом виде), полный блок
 * «Что развивает / Зачем в плане / Техника / Ошибка / Порядок / Прогрессия / Источник»
 * и свёрнутая по умолчанию карточка «Методика тренинга тяжёлой атлетики».
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';

beforeEach(() => {
  localStorage.clear();
});

async function buildFirstPlan() {
  const { container } = render(<StrengthSportConstructor />);
  fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
  fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
  fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
  expect(container.textContent).toContain('Интернет-цикл');
  fireEvent.click(screen.getByLabelText('Цикл'));
  fireEvent.click(within(await screen.findByRole('dialog', { name: 'Цикл' })).getByText(/общая база/));
  await waitFor(() => expect(container.textContent).toContain('Дословно'));
  fireEvent.click(screen.getByText(/Собрать план/));
  await waitFor(() => expect(container.textContent).toContain('cycle:ss-ta-general-8'), { timeout: 10000 });
  return container;
}

describe('план ТА: «что/зачем/почему» упражнений и карточка методики', () => {
  it('у упражнений есть краткая строка «Что» и полный блок «что/зачем/почему»', async () => {
    const container = await buildFirstPlan();
    const shorts = container.querySelectorAll('[data-ss="ex-why-short"]');
    const fulls = container.querySelectorAll('[data-ss="ex-why"]');
    expect(shorts.length).toBeGreaterThan(0);
    expect(fulls.length).toBeGreaterThan(0);

    const fullText = fulls[0].textContent || '';
    expect(fullText).toContain('Зачем в плане');
    expect(fullText).toContain('Техника');
    expect(fullText).toContain('Ошибка');
    expect(fullText).toContain('Порядок в сессии');
    expect(fullText).toContain('Источник:');

    // Первое упражнение недели 1 — рывок: текст совпадает с exerciseWhy('snatch').
    expect(container.textContent).toContain('Рывок');
    expect(fullText).toContain('Соревновательное упражнение №1');
    expect(shorts[0].textContent).toContain('Что:');
    expect(shorts[0].textContent).toContain('Скоростно-силовая база');
  }, 20000);

  it('в свёрнутой карточке упражнения краткая строка «Что» остаётся, полный блок скрыт', async () => {
    const container = await buildFirstPlan();
    const card = container.querySelector('[data-ss="exercise"]');
    expect(card).toBeTruthy();
    expect(card!.querySelector('[data-ss="ex-why"]')).toBeTruthy();
    expect(card!.querySelector('[data-ss="ex-why-short"]')).toBeTruthy();
    const head = card!.querySelector('button[aria-expanded]') as HTMLButtonElement;
    expect(head).toBeTruthy();
    expect(head.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(card!.querySelector('[data-ss="ex-why-short"]')).toBeTruthy();
    expect(card!.querySelector('[data-ss="ex-why"]')).toBeNull();
  }, 20000);

  it('карточка методики есть, свёрнута по умолчанию и содержит принципы', async () => {
    const container = await buildFirstPlan();
    const method = container.querySelector('[data-ss="methodology"]');
    expect(method).toBeTruthy();
    expect(method!.textContent).toContain('Фазы и блоки');
    expect(method!.textContent).toContain('Источник:');
    const phases = container.querySelector('[data-ss="methodology-phases"]');
    expect(phases).toBeTruthy();
    expect(phases!.textContent).toContain('Фазы и блоки');
    expect(container.textContent).toContain('Методика тренинга тяжёлой атлетики');

    const head = screen.getByRole('button', { name: /Методика тренинга/ });
    expect(head.getAttribute('aria-expanded')).toBe('false');
  }, 20000);
});
