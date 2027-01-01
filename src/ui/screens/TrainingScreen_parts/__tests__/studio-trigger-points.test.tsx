import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StudioTriggerPoints } from '../StudioTriggerPoints';
import { TP_LOG_KEY } from '../../../../engines/studios/trigger-point-log.engine';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function renderStudio() {
  const onOpenStudio = vi.fn();
  const utils = render(<StudioTriggerPoints onOpenStudio={onOpenStudio} />);
  await screen.findByRole('tab', { name: 'Где болит' }, { timeout: 15000 });
  return { ...utils, onOpenStudio };
}

describe('StudioTriggerPoints — оболочка и вкладки (реальные данные)', () => {
  it('шапка, дисклеймер, счётчики и 7 вкладок', async () => {
    await renderStudio();
    expect(screen.getByText('Триггерные точки')).toBeTruthy();
    expect(screen.getByText(/Справочно, не диагноз/)).toBeTruthy();
    const counters = document.querySelectorAll('[data-tp-counter]');
    expect(counters.length).toBe(6);
    expect(document.querySelector('[data-tp-counter="muscles"]')?.textContent).toContain('119');
    expect(document.querySelector('[data-tp-counter="trps"]')?.textContent).toContain('250');
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Где болит',
      'Мышцы',
      'Проверка',
      'Лечение и упражнения',
      'Гайды',
      'Наука',
      'Дневник',
    ]);
    expect(document.querySelector('.tp-studio')?.textContent).toContain('MyofascialPain.com');
  });

  it('«Где болит»: 16 областей, выбор области → мышцы-кандидаты → досье', async () => {
    await renderStudio();
    const areaButtons = document.querySelectorAll('[data-tp-area]');
    expect(areaButtons.length).toBe(16);
    expect(document.querySelectorAll('[data-tp-hotspot]').length).toBeGreaterThanOrEqual(12);

    fireEvent.click(document.querySelector('[data-tp-area="neck"]') as HTMLButtonElement);
    expect(screen.getByText(/Порядок — не вероятность/)).toBeTruthy();
    const cands = document.querySelectorAll('.tp-cand');
    expect(cands.length).toBeGreaterThan(3);
    expect(document.querySelector('.tp-map')?.textContent).toContain('Трапециевидная мышца');

    const firstDossier = within(cands[0] as HTMLElement).getByRole('button', { name: /Открыть досье/ });
    fireEvent.click(firstDossier);
    await waitFor(() => expect(document.querySelector('[data-tp-dossier]')).not.toBeNull());
    expect(document.querySelector('[data-tp-panel="muscles"]')?.hasAttribute('hidden')).toBe(false);
  });

  it('«Где болит»: поиск по фразе (Ctrl/⌘+K, «между лопатками»)', async () => {
    await renderStudio();
    const input = document.getElementById('tp-map-search') as HTMLInputElement;
    expect(input).not.toBeNull();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'между лопатками' } });
    const results = document.querySelector('.tp-search-results');
    expect(results?.textContent).toContain('Верх спины / лопатки');
    fireEvent.click(within(results as HTMLElement).getByRole('button', { name: 'Верх спины / лопатки' }));
    expect(document.querySelector('.tp-map')?.textContent).toContain('Область: Верх спины / лопатки');
  });

  it('«Где болит»: нет результатов поиска → пустое состояние; ситуации из diagnose', async () => {
    await renderStudio();
    fireEvent.change(document.getElementById('tp-map-search') as HTMLInputElement, {
      target: { value: 'абракадабра-нет' },
    });
    expect(screen.getByText('Ничего не найдено')).toBeTruthy();
    expect(document.querySelectorAll('.tp-details').length).toBeGreaterThan(3);
  });

  it('«Мышцы»: список 119, фильтр по области, «12 самых частых», поиск', async () => {
    await renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: 'Мышцы' }));
    await waitFor(() => expect(document.querySelectorAll('[data-tp-muscle]').length).toBe(119));
    expect(document.querySelector('.tp-frequent')?.textContent).toContain('12 самых частых');

    fireEvent.click(screen.getByRole('button', { name: 'Колено' }));
    const filteredCount = document.querySelectorAll('[data-tp-muscle]').length;
    expect(filteredCount).toBeGreaterThan(0);
    expect(filteredCount).toBeLessThan(119);

    fireEvent.click(screen.getByRole('button', { name: 'Все области' }));
    fireEvent.change(document.getElementById('tp-muscle-search') as HTMLInputElement, {
      target: { value: 'trapezius' },
    });
    const rows = document.querySelectorAll('[data-tp-muscle]');
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(document.querySelector('[data-tp-muscle="trapezius"]')?.textContent).toContain('Трапециевидная мышца');
  });

  it('досье trapezius: 6 ТТ, карты боли, секции, само-помощь, источники, ссылки в студии', async () => {
    const { onOpenStudio } = await renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: 'Мышцы' }));
    await waitFor(() => expect(document.querySelector('[data-tp-muscle="trapezius"]')).not.toBeNull());
    fireEvent.click(document.querySelector('[data-tp-muscle="trapezius"]') as HTMLButtonElement);
    const dossier = await waitFor(() => {
      const el = document.querySelector('[data-tp-dossier="trapezius"]');
      if (!el) throw new Error('dossier not ready');
      return el as HTMLElement;
    });
    expect(dossier.querySelectorAll('[data-tp-trp]').length).toBe(6);
    expect(dossier.querySelector('[data-tp-trp="upper-trapezius-1"]')?.textContent).toContain('TrP1');
    expect(dossier.querySelectorAll('.tp-painmap img').length).toBe(2);
    expect(dossier.querySelectorAll('[data-tp-section]').length).toBeGreaterThan(8);
    expect(dossier.textContent).toContain('Практические первые шаги');
    expect(dossier.textContent).toContain('Когда обратиться к врачу');
    expect(dossier.textContent).toContain('MyofascialPain.com — Trapezius');

    const biomech = within(dossier).getByRole('button', { name: /Открыть в Биомеханике/ });
    fireEvent.click(biomech);
    expect(onOpenStudio).toHaveBeenCalledWith('biomechanics_lab');
    const diag = within(dossier).getByRole('button', { name: /Открыть в Студии диагностики/ });
    fireEvent.click(diag);
    expect(onOpenStudio).toHaveBeenCalledWith('diagnostic_studio');

    // назад к списку
    fireEvent.click(within(dossier).getByRole('button', { name: /К списку мышц/ }));
    expect(document.querySelector('[data-tp-dossier]')).toBeNull();
  });

  it('«Проверка»: 4 шага без red flags → кандидаты и переход в дневник', async () => {
    const { onOpenStudio } = await renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: 'Проверка' }));
    expect(document.querySelector('.tp-check')?.getAttribute('data-tp-check-step')).toBe('1');
    const next1 = screen.getByRole('button', { name: /Далее/ }) as HTMLButtonElement;
    expect(next1.disabled).toBe(true);
    fireEvent.click(document.querySelector('[data-tp-check-area="neck"]') as HTMLButtonElement);
    fireEvent.click(next1);
    expect(document.querySelector('.tp-check')?.getAttribute('data-tp-check-step')).toBe('2');
    fireEvent.click(screen.getByRole('button', { name: 'Тупая, ноющая боль' }));
    fireEvent.click(screen.getByRole('button', { name: /Далее/ }));
    expect(document.querySelector('.tp-check')?.getAttribute('data-tp-check-step')).toBe('3');
    expect(document.querySelectorAll('[data-tp-flag]').length).toBeGreaterThanOrEqual(6);
    fireEvent.click(screen.getByRole('button', { name: /Показать результат/ }));
    expect(document.querySelector('.tp-check')?.getAttribute('data-tp-check-step')).toBe('4');
    expect(document.querySelector('[data-tp-stop]')).toBeNull();
    expect(document.querySelectorAll('.tp-cand').length).toBeGreaterThan(3);
    expect(document.querySelector('.tp-check')?.textContent).toContain('не диагноз');

    fireEvent.click(screen.getByRole('button', { name: /Открыть в Студии диагностики/ }));
    expect(onOpenStudio).toHaveBeenCalledWith('diagnostic_studio');

    // «Записать в дневник» → вкладка «Дневник» с предзаполненной областью
    fireEvent.click(screen.getByRole('button', { name: /Записать в дневник/ }));
    expect(document.querySelector('[data-tp-panel="diary"]')?.hasAttribute('hidden')).toBe(false);
    expect(
      (document.querySelector('[data-tp-diary-area="neck"]') as HTMLButtonElement).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('«Проверка»: red flag → стоп-экран, мышцы не показываются', async () => {
    await renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: 'Проверка' }));
    fireEvent.click(document.querySelector('[data-tp-check-area="head"]') as HTMLButtonElement);
    fireEvent.click(screen.getByRole('button', { name: /Далее/ }));
    fireEvent.click(screen.getByRole('button', { name: /Далее/ }));
    fireEvent.click(document.querySelector('[data-tp-flag="progressive_weakness"]') as HTMLButtonElement);
    fireEvent.click(screen.getByRole('button', { name: /Показать результат/ }));
    const stop = document.querySelector('[data-tp-stop]');
    expect(stop?.getAttribute('data-tp-stop')).toBe('urgent');
    expect(stop?.textContent).toContain('Обратитесь за медицинской помощью сегодня');
    expect(document.querySelectorAll('.tp-cand').length).toBe(0);
    // «Пройти заново» возвращает на шаг 1
    fireEvent.click(screen.getByRole('button', { name: /Пройти заново/ }));
    expect(document.querySelector('.tp-check')?.getAttribute('data-tp-check-step')).toBe('1');
  });

  it('«Наука»: 547 исследований, поиск, фильтр типа, открытие карточки', async () => {
    await renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: 'Наука' }));
    await waitFor(() => expect(document.querySelectorAll('[data-tp-study-card]').length).toBe(30));
    expect(document.querySelector('.tp-studies')?.textContent).toContain('Найдено: 547');

    fireEvent.change(document.getElementById('tp-study-search') as HTMLInputElement, {
      target: { value: 'dry needling trapezius' },
    });
    const found = document.querySelectorAll('[data-tp-study-card]').length;
    expect(found).toBeGreaterThan(0);
    expect(found).toBeLessThan(547);

    const firstTitle = document.querySelector('.tp-study-title') as HTMLButtonElement;
    fireEvent.click(firstTitle);
    await waitFor(() => expect(document.querySelector('[data-tp-study]')).not.toBeNull());
    expect(document.querySelector('[data-tp-study]')?.textContent).toContain('DOI');
    fireEvent.click(screen.getByRole('button', { name: /К списку исследований/ }));
    expect(document.querySelector('[data-tp-study]')).toBeNull();

    fireEvent.change(document.getElementById('tp-study-search') as HTMLInputElement, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /РКИ ·/ }));
    expect(document.querySelector('.tp-studies')?.textContent).toContain('Найдено: 163');
  });

  it('«Гайды»: список 225, поиск, ленивая загрузка гайда', async () => {
    await renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: 'Гайды' }));
    await waitFor(() => expect(document.querySelectorAll('[data-tp-guide-row]').length).toBe(30));
    expect(document.querySelector('.tp-guides')?.textContent).toContain('Найдено: 225');

    fireEvent.change(document.getElementById('tp-guide-search') as HTMLInputElement, {
      target: { value: 'red flags' },
    });
    expect(document.querySelectorAll('[data-tp-guide-row]').length).toBeGreaterThan(0);
    const row = document.querySelector('[data-tp-guide-row="red-flags-urgent"]') as HTMLButtonElement;
    expect(row).not.toBeNull();
    fireEvent.click(row);
    await waitFor(
      () =>
        expect(document.querySelector('[data-tp-guide="red-flags-urgent"]')?.textContent).toContain(
          'MyofascialPain.com',
        ),
      {
        timeout: 10000,
      },
    );
    expect(document.querySelector('.tp-guide .tp-blocks')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /К списку гайдов/ }));
    expect(document.querySelector('[data-tp-guide]')).toBeNull();
  });

  it('«Лечение и упражнения»: 258 упражнений, карточка с шагами и видео, Treatment с дисклеймером', async () => {
    const { onOpenStudio } = await renderStudio();
    fireEvent.click(screen.getByRole('tab', { name: 'Лечение и упражнения' }));
    await waitFor(() => expect(document.querySelectorAll('[data-tp-exercise]').length).toBe(20));
    expect(document.querySelector('.tp-exercises')?.textContent).toContain('Найдено: 258');

    fireEvent.change(document.getElementById('tp-ex-search') as HTMLInputElement, {
      target: { value: 'active cervical rotation' },
    });
    const card = document.querySelector('[data-tp-exercise="active-cervical-rotation"]') as HTMLElement;
    expect(card).not.toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Active cervical rotation' }));
    await waitFor(() => expect(card.querySelector('.tp-ex-body')).not.toBeNull());
    expect(card.querySelectorAll('.tp-block-steps li').length).toBeGreaterThan(2);
    const video = card.querySelector('video');
    expect(video).not.toBeNull();
    expect(video?.getAttribute('preload')).toBe('none');
    expect(card.querySelector('source')?.getAttribute('src')).toContain('/myofascial/videos/');
    expect(card.textContent).toContain('Доза (источник)');
    expect(card.textContent).toContain('Осторожности');
    // целевая мышца → досье
    const muscleChip = within(card).getByRole('button', { name: 'Трапециевидная мышца' });
    fireEvent.click(muscleChip);
    await waitFor(() => expect(document.querySelector('[data-tp-dossier="trapezius"]')).not.toBeNull());

    // назад в упражнения и подраздел «Лечение»
    fireEvent.click(screen.getByRole('tab', { name: 'Лечение и упражнения' }));
    fireEvent.click(screen.getByRole('tab', { name: /Лечение \(справочно\)/ }));
    const treat = document.querySelector('[data-tp-treat]');
    expect(treat?.getAttribute('data-tp-treat')).toBe('index');
    expect(document.querySelector('.tp-exercises')?.textContent).toContain('не назначение');
    fireEvent.click(screen.getByRole('tab', { name: 'Лекарства' }));
    expect(document.querySelector('[data-tp-treat="medications"]')).not.toBeNull();

    expect(onOpenStudio).not.toHaveBeenCalled();
  });
});
