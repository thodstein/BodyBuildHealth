import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { BBDiagnosticsHub } from '../BBDiagnosticsHub';
import { WLDiagnosticsHub } from '../WLDiagnosticsHub';
import { StrongmanDiagnosticsHub } from '../StrongmanDiagnosticsHub';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';
import { ArmliftingDiagnosticsHub } from '../ArmliftingDiagnosticsHub';

beforeEach(() => {
  localStorage.clear();
  (HTMLCanvasElement.prototype as any).getContext = vi.fn(() => null);
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* noop */
  }
});

describe('Студия диагностики: initialTab у встроенных хабов', () => {
  it('BBDiagnosticsHub открывается на «Разборе»', () => {
    const { container } = render(<BBDiagnosticsHub initialTab="exercise" />);
    const active = container.querySelector('[data-bb="tab"][data-active="1"]');
    expect(active?.textContent).toContain('Разбор');
  });

  it('WLDiagnosticsHub открывается на «Коррекции»', () => {
    const { container } = render(<WLDiagnosticsHub initialTab="correction" />);
    const active = container.querySelector('[data-wl="tab"][aria-pressed="true"]');
    expect(active?.textContent).toContain('Коррекция');
  });

  it('StrongmanDiagnosticsHub открывается на «Видео»', () => {
    const { container } = render(<StrongmanDiagnosticsHub initialTab="video" />);
    expect(container.querySelector('[data-sm="top-tab-video"]')?.getAttribute('aria-selected')).toBe('true');
  });

  it('ArmDiagnosticsHub открывается на «Коррекции»', () => {
    const { container } = render(<ArmDiagnosticsHub initialTab="correction" />);
    const active = container.querySelector('[data-arm="hub-tabs"] button[aria-pressed="true"]');
    expect(active?.textContent).toContain('Коррекция');
  });

  it('ArmliftingDiagnosticsHub открывается на «Коррекции»', () => {
    const { container } = render(<ArmliftingDiagnosticsHub initialTab="corr" />);
    const active = container.querySelector('[data-arm="lift-tabs"] button[aria-pressed="true"]');
    expect(active?.textContent).toContain('Коррекция');
  });

  it('невалидный initialTab безопасно откатывается на дефолтную вкладку', () => {
    let r = render(<BBDiagnosticsHub initialTab={'nope' as never} />);
    expect(r.container.querySelector('[data-bb="tab"][data-active="1"]')?.textContent).toContain('Слабые');
    cleanup();

    r = render(<WLDiagnosticsHub initialTab={'nope' as never} />);
    expect(r.container.querySelector('[data-wl="tab"][aria-pressed="true"]')?.textContent).toContain('Рывок');
    cleanup();

    r = render(<StrongmanDiagnosticsHub initialTab={'nope' as never} />);
    expect(r.container.querySelector('[data-sm="top-tab-press"]')?.getAttribute('aria-selected')).toBe('true');
    cleanup();

    r = render(<ArmDiagnosticsHub initialTab={'nope' as never} />);
    expect(r.container.querySelector('[data-arm="hub-tabs"] button[aria-pressed="true"]')?.textContent).toContain(
      'Хват',
    );
    cleanup();

    r = render(<ArmliftingDiagnosticsHub initialTab={'nope' as never} />);
    expect(r.container.querySelector('[data-arm="lift-tabs"] button[aria-pressed="true"]')?.textContent).toContain(
      'Замеры',
    );
  });
});
