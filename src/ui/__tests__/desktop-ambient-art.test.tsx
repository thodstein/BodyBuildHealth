/**
 * desktop-ambient-art.test.tsx — декоративный SVG-фон Windows-оболочки
 * («Bioforge Glass»): доступность (aria-hidden, без интерактива), состав
 * слоёв (волокна, контуры, биометрическое кольцо, линейка, ЭКГ).
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { DesktopAmbientArt } from '../desktop/DesktopAmbientArt';

afterEach(() => cleanup());

describe('DesktopAmbientArt', () => {
  it('1. рендерит декоративный svg: aria-hidden, focusable=false, viewBox 1600×1000', () => {
    const { container } = render(<DesktopAmbientArt />);
    const svg = container.querySelector('svg.d-ambient-art');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('focusable')).toBe('false');
    expect(svg?.getAttribute('viewBox')).toBe('0 0 1600 1000');
    expect(svg?.getAttribute('preserveAspectRatio')).toBe('xMidYMid slice');
  });

  it('2. содержит все слои: волокна, топографические контуры, кольцо с рисками, линейку, крестики, ЭКГ', () => {
    const { container } = render(<DesktopAmbientArt />);
    expect(container.querySelectorAll('.d-ambient-fibers path').length).toBeGreaterThanOrEqual(5);
    expect(container.querySelectorAll('.d-ambient-contours ellipse').length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector('.d-ambient-ring-track')).not.toBeNull();
    expect(container.querySelector('.d-ambient-ring-arc')?.getAttribute('pathLength')).toBe('1');
    expect(container.querySelectorAll('.d-ambient-ring line').length).toBeGreaterThanOrEqual(24);
    expect(container.querySelectorAll('.d-ambient-ruler line').length).toBeGreaterThanOrEqual(20);
    expect(container.querySelectorAll('.d-ambient-cross line').length).toBeGreaterThanOrEqual(6);
    const ecg = container.querySelector('path.d-ambient-ecg');
    expect(ecg).not.toBeNull();
    expect(ecg?.getAttribute('pathLength')).toBe('1');
    expect((ecg?.getAttribute('d') || '').length).toBeGreaterThan(40);
  });

  it('3. в фоне нет интерактивных элементов (кнопки/ссылки/таб-фокус)', () => {
    const { container } = render(<DesktopAmbientArt />);
    expect(container.querySelectorAll('button, a, input, [tabindex]').length).toBe(0);
  });

  it('4. Bioforge Atlas: зерно (feTurbulence) и доменные группы — векторы, решётка, капсулы', () => {
    const { container } = render(<DesktopAmbientArt />);
    expect(container.querySelector('filter#d-ambient-grain feTurbulence')).not.toBeNull();
    const grain = container.querySelector('rect.d-ambient-grain');
    expect(grain?.getAttribute('filter')).toBe('url(#d-ambient-grain)');
    expect(container.querySelectorAll('.d-ambient-vectors line').length).toBeGreaterThanOrEqual(4);
    expect(container.querySelectorAll('.d-ambient-lattice circle').length).toBeGreaterThanOrEqual(12);
    expect(container.querySelectorAll('.d-ambient-lattice line').length).toBeGreaterThanOrEqual(12);
    expect(container.querySelectorAll('.d-ambient-capsules rect').length).toBeGreaterThanOrEqual(3);
  });

  it('5. параллакс: pointermove пишет --art-px/--art-py; при data-motion=reduced координаты не ставятся', async () => {
    const { container } = render(<DesktopAmbientArt />);
    const svg = container.querySelector('svg.d-ambient-art') as SVGSVGElement;
    document.documentElement.removeAttribute('data-motion');
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: Math.round(window.innerWidth * 0.9), clientY: 10 }));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(svg.style.getPropertyValue('--art-px')).not.toBe('');
    document.documentElement.setAttribute('data-motion', 'reduced');
    svg.style.removeProperty('--art-px');
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 5, clientY: 5 }));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(svg.style.getPropertyValue('--art-px')).toBe('');
    document.documentElement.removeAttribute('data-motion');
  });
});
