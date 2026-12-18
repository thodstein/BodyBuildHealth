/**
 * ss-kit-top.test.tsx — TOP-норма кита: тач-таргеты, тоглы, EventCard.
 *
 * BTN_SMALL ≥44px; ChipToggle — aria-pressed + data-active + класс слоя;
 * EventCard считает дистанцию/cap медли.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { BTN_SMALL, ChipToggle, EventCard, SectionNav } from '../StrengthUI';

describe('SS kit TOP norms', () => {
  it('BTN_SMALL держит тач-норму 44px', () => {
    expect(BTN_SMALL.minHeight).toBeGreaterThanOrEqual(44);
  });

  it('ChipToggle: пресс, активность и хук слоя', () => {
    const fn = () => {};
    const { container, rerender } = render(
      <ChipToggle active={false} onClick={fn}>
        Штанга
      </ChipToggle>,
    );
    const btn = screen.getByRole('button', { name: 'Штанга' });
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(btn.classList.contains('kit-chiptoggle')).toBe(true);
    fireEvent.click(btn);
    rerender(
      <ChipToggle active onClick={fn}>
        Штанга
      </ChipToggle>,
    );
    expect(container.querySelector(".kit-chiptoggle[data-active='true']")).not.toBeNull();
  });

  it('SectionNav: кнопки type=button, aria-pressed и выбор секции', () => {
    const onSelect = vi.fn();
    const { container } = render(
      <SectionNav
        items={[
          { id: 'a', label: 'Первый' },
          { id: 'b', label: 'Второй' },
        ]}
        activeId="a"
        onSelect={onSelect}
      />,
    );
    const btns = Array.from(container.querySelectorAll('button'));
    expect(btns).toHaveLength(2);
    for (const b of btns) expect(b.getAttribute('type')).toBe('button');
    expect(btns[0].getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(btns[1]);
    expect(onSelect).toHaveBeenCalledWith('b');
  });

  it('EventCard: range-инпуты имеют доступные имена (aria-label)', () => {
    const onChange = vi.fn();
    render(<EventCard events={[{ id: 'yoke_walk', label: 'Йок', distanceM: 20, timeCapS: 60 }]} onChange={onChange} />);
    const distance = screen.getByLabelText('Дистанция: Йок') as HTMLInputElement;
    const cap = screen.getByLabelText('Cap: Йок') as HTMLInputElement;
    expect(distance.type).toBe('range');
    expect(cap.type).toBe('range');
    fireEvent.change(distance, { target: { value: '30' } });
    expect(onChange).toHaveBeenCalledWith('yoke_walk', { distanceM: 30 });
  });

  it('EventCard: итоги медли в подзаголовке', () => {
    const { container } = render(
      <EventCard
        events={[
          { id: 'yoke_walk', label: 'Йок', distanceM: 20, timeCapS: 60 },
          { id: 'farmers_walk_heavy', label: 'Фермер', distanceM: 40, timeCapS: 60 },
        ]}
      />,
    );
    expect(container.textContent).toContain('60м');
    expect(container.textContent).toContain('cap');
  });
});
