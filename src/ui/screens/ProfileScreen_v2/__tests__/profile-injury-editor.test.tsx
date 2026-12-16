/**
 * profile-injury-editor.test.tsx — травмы в «Здоровье»: добавление и
 * редактирование деталей (боль/тип/сторона/ограничение/хроническая/заметка).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import { UserHealthSection } from '../sections/UserHealthSection';
import { _resetProfileModuleStateForTests } from '../../../../core/profile-manager';

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({ name: 'Тест', id: 't1', role: 'user', settings: { health: {}, personal: {} } }),
  );
  _resetProfileModuleStateForTests();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const savedHealth = () => JSON.parse(localStorage.getItem('he_profile_v2') || '{}')?.settings?.health || {};

describe('редактор травм в секции Здоровье', () => {
  it('добавление травмы даёт нейтральные значения, а не выдуманный стаб', async () => {
    const { container } = render(<UserHealthSection />);
    fireEvent.click(screen.getByText('1.2 Здоровье'));
    const addBtn = container.querySelector('.pf-inj-add') as HTMLElement;
    expect(addBtn).not.toBeNull();
    fireEvent.click(addBtn);
    await waitFor(() => {
      const inj = savedHealth().injuries?.[0];
      expect(inj).toBeTruthy();
      expect(inj.painLevel).toBe(0);
      expect(inj.movementLimit).toBe('none');
    });
  });

  it('редактор травмы показывает поля и сохраняет хроническую/заметку', async () => {
    const { container } = render(<UserHealthSection />);
    fireEvent.click(screen.getByText('1.2 Здоровье'));
    fireEvent.click(container.querySelector('.pf-inj-add') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-injury-chip]')).not.toBeNull());

    const editBtn = container.querySelector('[data-injury-chip] button') as HTMLElement;
    fireEvent.click(editBtn);
    expect(container.querySelector('[data-injury-editor]')).not.toBeNull();
    // Подпись чипа показывает реальные детали, а не только локацию.
    await waitFor(() => expect(container.querySelector('[data-injury-chip]')?.textContent).toContain('боль 0/10'));

    const chronic = screen.getByText('Хроническая') as HTMLElement;
    fireEvent.click(chronic);
    await waitFor(() => expect(savedHealth().injuries?.[0]?.chronic).toBe(true));

    fireEvent.click(screen.getByText('Готово'));
    expect(container.querySelector('[data-injury-editor]')).toBeNull();
  });

  it('удаление травмы убирает её из профиля', async () => {
    const { container } = render(<UserHealthSection />);
    fireEvent.click(screen.getByText('1.2 Здоровье'));
    fireEvent.click(container.querySelector('.pf-inj-add') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-injury-chip]')).not.toBeNull());
    const remove = container.querySelector('[aria-label^="Убрать травму"]') as HTMLElement;
    fireEvent.click(remove);
    await waitFor(() => expect(savedHealth().injuries).toEqual([]));
  });

  it('боль 0/10 показывается в редакторе, сохраняется 0 и переживает перезагрузку', async () => {
    const { container, unmount } = render(<UserHealthSection />);
    fireEvent.click(screen.getByText('1.2 Здоровье'));
    fireEvent.click(container.querySelector('.pf-inj-add') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-injury-chip]')).not.toBeNull());

    fireEvent.click(container.querySelector('[data-injury-chip] button') as HTMLElement);
    const pain0 = screen.getByRole('button', { name: /^Сила боли: 0 \/10$/ });
    expect(pain0.getAttribute('data-filled')).toBe('true');

    fireEvent.click(pain0);
    let dialog = screen.getByRole('dialog', { name: 'Сила боли' });
    fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '6' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(savedHealth().injuries?.[0]?.painLevel).toBe(6), { timeout: 3000 });

    fireEvent.click(screen.getByRole('button', { name: /^Сила боли: 6 \/10$/ }));
    dialog = screen.getByRole('dialog', { name: 'Сила боли' });
    fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '0' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(savedHealth().injuries?.[0]?.painLevel).toBe(0), { timeout: 3000 });
    expect(screen.getByRole('button', { name: /^Сила боли: 0 \/10$/ })).toBeTruthy();

    unmount();
    _resetProfileModuleStateForTests();
    const reloaded = render(<UserHealthSection />);
    fireEvent.click(screen.getByText('1.2 Здоровье'));
    await waitFor(() =>
      expect(reloaded.container.querySelector('[data-injury-chip]')?.textContent).toContain('боль 0/10'),
    );
    fireEvent.click(reloaded.container.querySelector('[data-injury-chip] button') as HTMLElement);
    const painAgain = screen.getByRole('button', { name: /^Сила боли: 0 \/10$/ });
    expect(painAgain.getAttribute('data-filled')).toBe('true');
  });
});
