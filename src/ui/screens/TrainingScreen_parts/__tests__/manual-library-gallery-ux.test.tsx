/**
 * manual-library-gallery-ux.test.tsx — раскладка табов и сброс сравнения при
 * переключении раздела в «Библиотеке» ручного планировщика.
 *
 * Раньше 6 табов с flex:1 и длинными подписями распирали модалку на 360–411dp,
 * а выбранные для сравнения ББ-шаблоны оставались «2/2» на вкладке ПЛ и
 * карточка сравнения не рисовалась (comparePL.length = 1).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ManualLibraryGallery } from '../ManualLibraryGallery';
import { getAllPrograms } from '../../../../engines/complete-program-library.engine';
import { LMS_CYCLES } from '../../../../data/lms-cycles/lms-cycle-index';

function renderGallery() {
  return render(
    <ManualLibraryGallery
      bbPrograms={getAllPrograms().slice(0, 2)}
      plCycles={LMS_CYCLES.slice(0, 2) as any}
      onSelectBB={() => {}}
      onSelectPL={() => {}}
    />,
  );
}

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('ManualLibraryGallery: табы и сравнение', () => {
  it('табы — переносимая сетка, а не один flex-ряд с обрезкой', () => {
    renderGallery();
    const tablist = screen.getByRole('tablist', { name: 'Разделы библиотеки' });
    expect(tablist.style.display).toBe('grid');
    expect(tablist.style.gridTemplateColumns).toContain('auto-fit');
    expect(screen.getAllByRole('tab').length).toBe(6);
    expect(tablist.style.overflowX === '' || tablist.style.overflowX === 'visible').toBe(true);
  });

  it('сравнение ББ сбрасывается при переходе на ПЛ (не остаётся застрявшее 2/2)', () => {
    renderGallery();
    const compareButtons = () => screen.getAllByTitle('Сравнить');
    fireEvent.click(compareButtons()[0]);
    fireEvent.click(compareButtons()[1]);
    expect(screen.getByText(/Сравнение: 2\/2/)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /ПЛ \(/ }));
    expect(screen.queryByText(/Сравнение:/)).toBeNull();

    // На ПЛ сравнение начинается заново с 0 и не путается с ББ-id.
    fireEvent.click(screen.getAllByTitle('Сравнить')[0]);
    expect(screen.getByText(/Сравнение: 1\/2/)).toBeTruthy();
  });

  it('активный поиск переносится на другую вкладку — панель фильтров раскрывается сама', () => {
    renderGallery();
    const toggle = screen.getByRole('button', { name: /Показать фильтры|Скрыть фильтры/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.change(screen.getByPlaceholderText(/Поиск по названию/), { target: { value: 'Масса' } });
    fireEvent.click(screen.getByRole('tab', { name: /ПЛ \(/ }));
    // Иначе вкладка выглядит пустой, хотя виной скрытый поиск.
    expect(screen.getByRole('button', { name: /Показать фильтры|Скрыть фильтры/ }).getAttribute('aria-expanded')).toBe(
      'true',
    );
  });

  it('фильтр цели скрыт и не считается активным на вкладках без цели (арм/ТА/кардио/единоборства)', () => {
    renderGallery();
    fireEvent.click(screen.getByRole('button', { name: 'Показать фильтры' }));
    expect(screen.getByLabelText('Цель программы')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Цель программы'));
    fireEvent.click(screen.getByRole('option', { name: /Сила/ }));
    expect(screen.getByRole('button', { name: /Скрыть фильтры/ }).textContent).toContain('· 1 акт.');
    fireEvent.click(screen.getByRole('tab', { name: /Арм \(/ }));
    expect(screen.queryByLabelText('Цель программы')).toBeNull();
    expect(screen.getByRole('button', { name: /Скрыть фильтры/ }).textContent).not.toContain('акт.');
    // Возврат на ББ — цель всё ещё выбрана и снова видна.
    fireEvent.click(screen.getByRole('tab', { name: /ББ \(/ }));
    expect(screen.getByLabelText('Цель программы')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Скрыть фильтры/ }).textContent).toContain('· 1 акт.');
  });

  it('при отказе localStorage звезда избранного не загорается — честное сообщение', () => {
    renderGallery();
    const original = window.localStorage.setItem.bind(window.localStorage);
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key.includes('fav')) throw new Error('QuotaExceededError');
      original(key, value);
    });
    const fav = screen.getAllByTitle('В избранное')[0];
    fireEvent.click(fav);
    expect(fav.getAttribute('title')).toBe('В избранное');
    expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить избранное');
    spy.mockRestore();
  });
});
