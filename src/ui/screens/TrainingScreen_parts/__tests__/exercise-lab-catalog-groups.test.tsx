/**
 * exercise-lab-catalog-groups.test.tsx — выбор группы в каталоге «Лаборатории упражнений»:
 *  - счётчики в селекте группы и показ ВСЕХ упражнений выбранной группы (не 40);
 *  - поповер фильтров выше модалки выбора упражнения ExerciseLabPicker (z > 10000),
 *    иначе «Группа» из модалки ручного редактора открывалась под модалкой и не работала.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ExerciseLabCatalog from '../ExerciseLabCatalog';
import { ExerciseLabPicker } from '../ExerciseLabPicker';
import { EXERCISE_CATALOG } from '../../../../core/exercise-catalog';

describe('ExerciseLabCatalog: группа и счётчики', () => {
  it('выбор «Грудь» показывает все упражнения группы и счётчик в опции', () => {
    const chestCount = EXERCISE_CATALOG.filter((e) => e.group === 'chest').length;
    const { container } = render(<ExerciseLabCatalog />);
    fireEvent.click(screen.getByRole('button', { name: /Показать фильтры/ }));
    fireEvent.click(container.querySelector('.lib-filters .pl-popupselect') as HTMLElement);
    const opt = screen.getByRole('button', { name: new RegExp(`Грудь \\(${chestCount}\\)`) });
    fireEvent.click(opt);
    expect(container.querySelectorAll('.lib-excard')).toHaveLength(chestCount);
    // Группа показана целиком — кнопка «Показать ещё» не нужна и не вводит в заблуждение.
    expect(screen.queryByText(/Показать ещё/)).toBeNull();
  });

  it('попап фильтров внутри модалки пикера выше модалки (z-index > 10000)', async () => {
    const { container } = render(<ExerciseLabPicker value="" muscle="chest" onSelect={vi.fn()} />);
    fireEvent.click(container.querySelector('.train-exlabpicker') as HTMLElement);
    await waitFor(() => expect(document.body.querySelector('.train-exlabcatalog')).toBeTruthy());
    const catalog = document.body.querySelector('.train-exlabcatalog') as HTMLElement;
    fireEvent.click(catalog.querySelector('.lib-filter-toggle') as HTMLElement);
    fireEvent.click(catalog.querySelector('.lib-filters .pl-popupselect') as HTMLElement);
    const overlay = document.body.querySelector('.pl-popupoverlay') as HTMLElement;
    expect(overlay).toBeTruthy();
    expect(Number(overlay.style.zIndex)).toBeGreaterThan(10000);
  });
});
