/**
 * synergy-honesty.test.tsx — P1-17/19/20: «Синергия» не штрафует за отсутствие
 * данных, не награждает за совпавшие токены и не называет непроверенное «безопасным».
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { UnifiedSynergyCalculator } from '../UnifiedSynergyCalculator';

const setIds = (ids: string[]) => {
  try {
    localStorage.setItem('he_unified_ids', JSON.stringify(ids));
  } catch {
    /* noop */
  }
};

describe('UnifiedSynergyCalculator: честная математика', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
  });
  afterEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* noop */
    }
  });

  it('неизвестные пары не штрафуют: 4 БАДа без данных → «Умеренно», не «Опасно»', () => {
    setIds(['maca', 'inositol', 'creatine', 'alpha_lipoic']);
    const { container } = render(<UnifiedSynergyCalculator s={{}} />);
    const text = container.textContent || '';
    expect(text).toMatch(/неизвестн/i);
    expect(text).toMatch(/Умеренно/);
    expect(text).not.toMatch(/Опасно|Плохо/);
  });

  it('HIGH-конфликт не даёт «Отлично», даже если рядом есть синергии', () => {
    setIds(['zinc', 'copper', 'iron', 'vitamin_c']);
    const { container } = render(<UnifiedSynergyCalculator s={{}} />);
    const text = container.textContent || '';
    expect(text).not.toMatch(/Отлично/);
    expect(text).toMatch(/Опасно|Плохо|Умеренно/);
  });

  it('цинк без меди: каскад истощения по дозе, а не «безопасно»', () => {
    setIds(['zinc', 'magnesium']);
    const { container } = render(<UnifiedSynergyCalculator s={{}} />);
    const text = container.textContent || '';
    expect(text).toMatch(/Медь|медь|copper/i);
    expect(text).not.toMatch(/Комбинация безопасна/);
  });

  it('ААС в стеке по-прежнему тянет HCT-блок', () => {
    setIds(['testosterone', 'magnesium']);
    const { container } = render(<UnifiedSynergyCalculator s={{}} />);
    expect(container.textContent || '').toMatch(/Гематокрит/);
  });
});
