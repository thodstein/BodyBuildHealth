/**
 * manual-library-gallery-ux.test.tsx — раскладка табов и сброс сравнения при
 * переключении раздела в «Библиотеке» ручного планировщика.
 *
 * Раньше 6 табов с flex:1 и длинными подписями распирали модалку на 360–411dp,
 * а выбранные для сравнения ББ-шаблоны оставались «2/2» на вкладке ПЛ и
 * карточка сравнения не рисовалась (comparePL.length = 1).
 */
import { describe, it, expect, beforeEach } from 'vitest';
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
});
