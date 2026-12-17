/**
 * profile-pve-clear-44.test.tsx — тач-норма 44px у кнопки очистки поиска
 * в селект-попапе PVE (раньше была 28×28 и промахивалась пальцем в APK).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { PopupValueEditor } from '../ui';

afterEach(() => cleanup());

describe('PopupValueEditor — очистка поиска в селекте ≥44px', () => {
  it('кнопка очистки 44×44, не перекрывает текст, клик очищает запрос', () => {
    const options = Array.from({ length: 6 }, (_, i) => ({ id: `o${i}`, label: `Опция ${i}` }));
    const { container } = render(
      <PopupValueEditor label="Выбор" value="o0" type="select" options={options} onChange={() => {}} />,
    );
    fireEvent.click(container.querySelector('.profile-pve-btn') as HTMLElement);

    const search = document.body.querySelector('.pf-pve-search') as HTMLInputElement | null;
    expect(search).not.toBeNull();
    fireEvent.change(search!, { target: { value: 'Опция' } });

    const clear = document.body.querySelector('.pf-pve-clear') as HTMLElement | null;
    expect(clear).not.toBeNull();
    expect(parseInt(clear!.style.width, 10)).toBeGreaterThanOrEqual(44);
    expect(parseInt(clear!.style.height, 10)).toBeGreaterThanOrEqual(44);
    expect(parseInt(clear!.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    expect(parseInt(clear!.style.minHeight, 10)).toBeGreaterThanOrEqual(44);

    // Правый отступ инпута оставляет место под 44px-кнопку.
    const paddingRight = search!.style.paddingRight || search!.style.padding;
    expect(paddingRight).toContain('48px');

    fireEvent.click(clear!);
    expect(search!.value).toBe('');
    expect(document.body.querySelector('.pf-pve-clear')).toBeNull();
  });
});
