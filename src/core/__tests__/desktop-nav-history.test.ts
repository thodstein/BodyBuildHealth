/**
 * desktop-nav-history.test.ts — стек навигационной истории Windows-оболочки:
 * push/back/forward, лимит, сброс, равенство и дедупликация.
 */
import { describe, expect, it } from 'vitest';
import { createNavHistory } from '../desktop-nav-history';

describe('desktop-nav-history — стек навигации', () => {
  it('1. пустая история и начальное значение', () => {
    const empty = createNavHistory<string>();
    expect(empty.current).toBeNull();
    expect(empty.size).toBe(0);
    expect(empty.canBack).toBe(false);
    expect(empty.canForward).toBe(false);
    expect(empty.back()).toBeNull();
    expect(empty.forward()).toBeNull();

    const initial = createNavHistory({ initial: '/home' });
    expect(initial.current).toBe('/home');
    expect(initial.size).toBe(1);
    expect(initial.canBack).toBe(false);
    expect(initial.canForward).toBe(false);
  });

  it('2. push/back/forward проходят по стеку и возвращают null на краях', () => {
    const history = createNavHistory({ initial: '/a' });
    history.push('/b');
    history.push('/c');
    expect(history.current).toBe('/c');
    expect(history.size).toBe(3);
    expect(history.canBack).toBe(true);
    expect(history.canForward).toBe(false);

    expect(history.back()).toBe('/b');
    expect(history.current).toBe('/b');
    expect(history.canBack).toBe(true);
    expect(history.canForward).toBe(true);

    expect(history.back()).toBe('/a');
    expect(history.current).toBe('/a');
    expect(history.canBack).toBe(false);
    expect(history.canForward).toBe(true);
    expect(history.back()).toBeNull();
    expect(history.current).toBe('/a');

    expect(history.forward()).toBe('/b');
    expect(history.current).toBe('/b');
    expect(history.forward()).toBe('/c');
    expect(history.current).toBe('/c');
    expect(history.canForward).toBe(false);
    expect(history.forward()).toBeNull();
    expect(history.current).toBe('/c');
  });

  it('3. push после back отбрасывает forward-ветку', () => {
    const history = createNavHistory({ initial: 'a' });
    history.push('b');
    history.push('c');
    expect(history.back()).toBe('b');
    expect(history.canForward).toBe(true);

    history.push('d');
    expect(history.current).toBe('d');
    expect(history.canForward).toBe(false);
    expect(history.forward()).toBeNull();
    expect(history.size).toBe(3);
    expect(history.back()).toBe('b');
    expect(history.back()).toBe('a');
    expect(history.back()).toBeNull();
  });

  it('4. игнорирует push того же значения (примитивы и структурное равенство)', () => {
    const firstValue = { page: 'home', filters: ['a'] };
    const history = createNavHistory({ initial: firstValue });
    const first = history.current;
    history.push({ page: 'home', filters: ['a'] });
    expect(history.size).toBe(1);
    expect(history.current).toBe(first);

    history.push({ page: 'labs', filters: [] });
    history.push({ page: 'labs', filters: [] });
    expect(history.size).toBe(2);

    const numbers = createNavHistory<number>({ initial: 0 });
    numbers.push(0);
    expect(numbers.size).toBe(1);
    numbers.push(1);
    numbers.push(1);
    expect(numbers.size).toBe(2);
  });

  it('5. поддерживает пользовательский equals', () => {
    const equals = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
    const history = createNavHistory({ initial: 'Home', equals });
    history.push('home');
    expect(history.size).toBe(1);
    history.push('Labs');
    expect(history.size).toBe(2);
    expect(history.back()).toBe('Home');
  });

  it('6. ограничивает длину, отбрасывая самые старые записи', () => {
    const history = createNavHistory<number>({ initial: 1, limit: 3 });
    history.push(2);
    history.push(3);
    history.push(4);
    expect(history.size).toBe(3);
    expect(history.current).toBe(4);
    expect(history.back()).toBe(3);
    expect(history.back()).toBe(2);
    expect(history.back()).toBeNull();
  });

  it('7. лимит по умолчанию — 50 записей', () => {
    const history = createNavHistory<number>({ initial: 0 });
    for (let value = 1; value <= 55; value += 1) history.push(value);
    expect(history.size).toBe(50);
    expect(history.current).toBe(55);
    let steps = 0;
    while (history.canBack) {
      history.back();
      steps += 1;
    }
    expect(steps).toBe(49);
    expect(history.current).toBe(6);
  });

  it('8. reset заменяет стек одним значением или очищает его', () => {
    const history = createNavHistory({ initial: 'a' });
    history.push('b');
    history.back();
    history.reset('x');
    expect(history.current).toBe('x');
    expect(history.size).toBe(1);
    expect(history.canBack).toBe(false);
    expect(history.canForward).toBe(false);

    history.push('y');
    history.reset();
    expect(history.current).toBeNull();
    expect(history.size).toBe(0);
    expect(history.canBack).toBe(false);
    expect(history.canForward).toBe(false);
    expect(history.back()).toBeNull();
    expect(history.forward()).toBeNull();

    history.push('z');
    expect(history.current).toBe('z');
    expect(history.size).toBe(1);
  });
});
