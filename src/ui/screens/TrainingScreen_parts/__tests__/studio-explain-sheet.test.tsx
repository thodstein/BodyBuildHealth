import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { EXPLAIN_LIBRARY, ExplainButton, ExplainSheet, explainFormula } from '../StudioExplainSheet';

afterEach(() => {
  cleanup();
});

describe('StudioExplainSheet — библиотека формул', () => {
  it('содержит обязательные темы, формулу, источник и ограничения', () => {
    const keys = [
      'acwr',
      'readiness',
      'e1rm',
      'dots',
      'wilks',
      'ipf_gl',
      'mev',
      'strength_score',
      'symmetry',
      'weekly_review',
      'protein_cap',
    ];
    expect(Object.keys(EXPLAIN_LIBRARY).length).toBeGreaterThanOrEqual(keys.length);
    for (const key of keys) {
      const entry = EXPLAIN_LIBRARY[key];
      expect(entry, key).toBeTruthy();
      expect(entry.id).toBe(key);
      expect(entry.title.length).toBeGreaterThan(0);
      expect(entry.formula.length).toBeGreaterThan(0);
      expect(entry.source.length).toBeGreaterThan(0);
      expect(entry.limitations.length).toBeGreaterThan(0);
    }

    expect(EXPLAIN_LIBRARY.acwr.source).toBe('Williams et al. 2017, EWMA uncoupled; training-load.engine.ts');
    expect(EXPLAIN_LIBRARY.e1rm.source).toBe('estimate1rm.engine.ts, формулы Epley 1985 и др.');
    expect(EXPLAIN_LIBRARY.dots.source).toBe('BVDK 2019; relative-strength.engine.ts');
    expect(EXPLAIN_LIBRARY.wilks.source).toBe('Wilks 1994');
    expect(EXPLAIN_LIBRARY.ipf_gl.source).toBe('IPF GL 2020');
    expect(EXPLAIN_LIBRARY.mev.source).toBe('Israetel et al., MEV/MAV/MRV; volume-canonical.engine.ts');
    expect(EXPLAIN_LIBRARY.strength_score.source).toBe(
      'агрегат перцентилей приложения getStrengthPercentile; orientation, не норма',
    );
    expect(EXPLAIN_LIBRARY.symmetry.source).toBe('calculateRatios/analyzeRatios; performance-analytics.engine.ts');
    expect(EXPLAIN_LIBRARY.weekly_review.source).toBe('эвристика приложения на 7-дневном окне');
    expect(EXPLAIN_LIBRARY.protein_cap.source).toBe('CKD-EPI 2021 / KDIGO 2024; protein-kidney-tolerance.engine.ts');
  });

  it('explainFormula подставляет значения и возвращает null для неизвестной темы', () => {
    const res = explainFormula('acwr', { acute: 420, chronic: 300, ratio: 1.4 });
    expect(res).not.toBeNull();
    expect(res!.formula).toContain('{acute}');
    expect(res!.substitution).toContain('420');
    expect(res!.substitution).toContain('300');
    expect(res!.substitution).toContain('1.4');
    expect(res!.substitution).not.toContain('{acute}');
    expect(res!.substitution).not.toContain('{chronic}');
    expect(res!.substitution).not.toContain('{ratio}');

    expect(explainFormula('unknown-topic')).toBeNull();
    expect(explainFormula('dots')?.substitution).toBe('');
    expect(explainFormula('acwr')?.substitution).toBe('');
  });
});

describe('StudioExplainSheet — рендер и закрытие', () => {
  it('ExplainButton открывает диалог с заголовком/источником и закрывается по Escape и кнопке', () => {
    render(<ExplainButton topic="acwr" />);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Как считается?' }));
    const dialog = screen.getByRole('dialog', { name: EXPLAIN_LIBRARY.acwr.title });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText(EXPLAIN_LIBRARY.acwr.source)).toBeInTheDocument();
    expect(screen.getByText(EXPLAIN_LIBRARY.acwr.limitations)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Как считается?' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('показывает подстановку values и честный текст для неизвестной темы', () => {
    render(<ExplainSheet open onClose={() => {}} topic="acwr" values={{ acute: 420, chronic: 300, ratio: 1.4 }} />);
    expect(screen.getByText(/420 \/ 300 = 1\.4/)).toBeInTheDocument();
    cleanup();

    render(<ExplainSheet open onClose={() => {}} topic="unknown-topic" />);
    expect(screen.getByText('Описание формулы пока не добавлено.')).toBeInTheDocument();
  });
});
