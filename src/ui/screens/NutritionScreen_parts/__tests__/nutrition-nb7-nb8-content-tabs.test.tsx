import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { NutriAdvisor } from '../NutriAdvisor';
import { ProductUsefulnessPlanner } from '../ProductUsefulnessPlanner';
import { NutritionScreen } from '../../NutritionScreen';
import { addToCart, getCarts } from '../../../../core/nutrition-utils';

describe('Waves NB7-NB8 Nutrition UI & Integration Contracts', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('1. NutriAdvisor renders live personalized advisor status and FAQ accordion', () => {
    render(<NutriAdvisor />);
    expect(screen.getByText(/Персональные выводы сейчас/i)).toBeTruthy();
    const faqBtn = screen.getByRole('button', { name: /Почему у продукта низкий рейтинг/i });
    fireEvent.click(faqBtn);
    expect(screen.getByText(/Overall Dietary Score/i)).toBeTruthy();
  });

  it('2. ProductUsefulnessPlanner hydrates profile, switches to Compare and exposes diary/swap actions', () => {
    render(<ProductUsefulnessPlanner />);
    expect(screen.getByText(/Полезность продуктов/i)).toBeTruthy();
    const compareTab = screen.getByRole('button', { name: /Сравнение/i });
    fireEvent.click(compareTab);
    expect(screen.getByText(/Добавить продукт в сравнение \(до 3\)/i)).toBeTruthy();
  });

  it('3. addToCart fixes new-store ID mismatch and dispatches he-cart-updated event', () => {
    localStorage.setItem('he_nutrition_carts', JSON.stringify([{ id: 's1', name: 'Old', notes: '', sortOrder: 0, items: [] }]));
    localStorage.setItem('he_active_store_id', 'missing_id');

    let fired = 0;
    const onCart = () => {
      fired++;
    };
    window.addEventListener('he-cart-updated', onCart);
    const ok = addToCart({ name: 'Творог 5%', kcal: 121, amount: 200, category: 'dairy', protein: 34 });
    window.removeEventListener('he-cart-updated', onCart);

    expect(ok).toBe(true);
    expect(fired).toBe(1);
    const carts = getCarts();
    expect(carts.length).toBe(2);
    expect(carts[1].items[0].name).toBe('Творог 5%');
    expect(carts[0].items.length).toBe(0);
  });

  it('4. NutritionScreen handles he-nut-nav event aliases and CartTab supports APK checkbox toggle', () => {
    addToCart({ name: 'Овсянка', kcal: 342, amount: 100, category: 'grain' });
    render(<NutritionScreen />);

    act(() => {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab: 'cart' } }));
    });
    const checkbox = screen.getByRole('checkbox', { name: /Отметить куплено: Овсянка/i });
    expect(checkbox.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(checkbox);
    expect(checkbox.getAttribute('aria-checked')).toBe('true');

    act(() => {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab: 'info' } }));
    });
    expect(screen.getByText(/Инфо и калькуляторы/i)).toBeTruthy();

    act(() => {
      window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab: 'kidney' } }));
    });
    expect(screen.getByText(/Белок и почки/i)).toBeTruthy();
  });
});
