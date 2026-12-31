/**
 * desktop-tab-preview.test.tsx — карточка-превью вкладки: заголовок, маршрут,
 * бейджи pinned/preview/dirty, локализация section и EN-подписи.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { setLocale } from '../../data/interactions-labels';
import { DesktopTabPreview } from '../desktop/DesktopTabPreview';

beforeEach(() => {
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('DesktopTabPreview', () => {
  it('1. базовая карточка: role=tooltip, класс, заголовок и маршрут, без бейджей', () => {
    const { container } = render(
      <DesktopTabPreview tab={{ id: 't1', title: 'Дневник', subtitle: 'За сегодня', section: 'training' }} />,
    );
    const preview = container.querySelector('.d-tab-preview') as HTMLElement;
    expect(preview).not.toBeNull();
    expect(preview.getAttribute('role')).toBe('tooltip');
    expect(preview.getAttribute('data-tab-id')).toBe('t1');
    expect(preview.querySelector('.d-tab-preview-title')?.textContent).toBe('Дневник');
    expect(preview.querySelector('.d-tab-preview-sub')?.textContent).toBe('Тренинг · За сегодня');
    expect(preview.querySelector('.d-tab-preview-meta')).not.toBeNull();
    expect(preview.querySelectorAll('.d-tab-preview-badge')).toHaveLength(0);
  });

  it('2. бейджи «закреплена»/«предпросмотр»/«не сохранено»', () => {
    const { container } = render(
      <DesktopTabPreview tab={{ id: 't2', title: 'Заметки', pinned: true, preview: true, dirty: true }} />,
    );
    const badges = Array.from(container.querySelectorAll('.d-tab-preview-badge')).map((el) => ({
      text: el.textContent,
      badge: el.getAttribute('data-badge'),
    }));
    expect(badges).toEqual([
      { text: 'Закреплена', badge: 'pinned' },
      { text: 'Предпросмотр', badge: 'preview' },
      { text: 'Не сохранено', badge: 'dirty' },
    ]);
  });

  it('3. className/style применяются, section без subtitle даёт подзаголовок', () => {
    const { container } = render(
      <DesktopTabPreview
        tab={{ id: 't3', title: 'Анализы', section: 'labs' }}
        className="is-hover"
        style={{ left: 12, top: 40 }}
      />,
    );
    const preview = container.querySelector('.d-tab-preview') as HTMLElement;
    expect(preview.classList.contains('is-hover')).toBe(true);
    expect(preview.style.left).toBe('12px');
    expect(preview.style.top).toBe('40px');
    expect(preview.querySelector('.d-tab-preview-sub')?.textContent).toBe('Анализы');
  });

  it('4. неизвестный section выводится как есть; пустой title → section', () => {
    const { container } = render(<DesktopTabPreview tab={{ id: 't4', title: '', section: 'custom-sub' }} />);
    expect(container.querySelector('.d-tab-preview-title')?.textContent).toBe('custom-sub');
    expect(container.querySelector('.d-tab-preview-sub')?.textContent).toBe('custom-sub');
  });

  it('5. EN-локаль: section и бейджи на английском', () => {
    setLocale('en');
    const { container } = render(
      <DesktopTabPreview
        tab={{ id: 't5', title: 'Diary', section: 'training', pinned: true, preview: true, dirty: true }}
      />,
    );
    expect(container.querySelector('.d-tab-preview-sub')?.textContent).toBe('Training');
    const badges = Array.from(container.querySelectorAll('.d-tab-preview-badge')).map((el) => el.textContent);
    expect(badges).toEqual(['Pinned', 'Preview', 'Unsaved']);
  });
});
