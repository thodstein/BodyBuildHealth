import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { EXPLAIN_LIBRARY, ExplainButton, ExplainSheet, explainFormula } from '../StudioExplainSheet';
import { EVIDENCE_DOSES } from '../../../../engines/mix-evidence-doses.engine';
import { buildSupplementTimeline } from '../../../../engines/studios/supplement-timeline.engine';
import { KDIGO_GRID_META } from '../../../../engines/studios/kidney-view-model.engine';
import { computePeriWorkoutNutrition } from '../../../../engines/nutrition-periworkout.engine';
import { periCaffeineNote } from '../../../../engines/studios/peri-suggestions.engine';

vi.mock('../../NutritionScreen_parts/ProteinKidneyPanel', () => ({
  uacrToMgMmol: (v: number) => v,
  ProteinKidneyPanel: () => null,
}));

import { StudioProteinKidneySection } from '../StudioProteinKidneySection';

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

  it('новые темы (почки, добавки, пери-питание) имеют непустые формулу, источник и ограничения', () => {
    for (const key of ['kidney_stage', 'supplement_dose', 'peri_pre_post']) {
      const entry = EXPLAIN_LIBRARY[key];
      expect(entry, key).toBeTruthy();
      expect(entry.id).toBe(key);
      expect(entry.title.trim().length).toBeGreaterThan(0);
      expect(entry.formula.trim().length).toBeGreaterThan(0);
      expect(entry.source.trim().length).toBeGreaterThan(0);
      expect(entry.limitations.trim().length).toBeGreaterThan(0);
    }

    expect(EXPLAIN_LIBRARY.kidney_stage.title).toBe('Стадия/сетка KDIGO: как читается');
    expect(EXPLAIN_LIBRARY.kidney_stage.source).toContain('kidney-view-model.engine.ts');
    expect(EXPLAIN_LIBRARY.kidney_stage.source).toContain('KDIGO 2024');
    expect(EXPLAIN_LIBRARY.kidney_stage.formula).toContain('G3a');
    expect(EXPLAIN_LIBRARY.kidney_stage.formula).toContain('A1, A2, A3');
    expect(EXPLAIN_LIBRARY.kidney_stage.limitations).toMatch(/не диагноз/i);

    expect(EXPLAIN_LIBRARY.supplement_dose.title).toContain('Откуда дозы');
    expect(EXPLAIN_LIBRARY.supplement_dose.source).toContain('mix-evidence-doses.engine.ts');
    expect(EXPLAIN_LIBRARY.supplement_dose.source).toContain('mix-safety-gates.engine.ts');
    expect(EXPLAIN_LIBRARY.supplement_dose.formula).toContain('EVIDENCE_DOSES');
    expect(EXPLAIN_LIBRARY.supplement_dose.limitations).toMatch(/не назначение/i);

    expect(EXPLAIN_LIBRARY.peri_pre_post.source).toContain('peri-suggestions.engine.ts');
    expect(EXPLAIN_LIBRARY.peri_pre_post.source).toContain('ISSN');
    expect(EXPLAIN_LIBRARY.peri_pre_post.limitations).toMatch(/не назначение/i);

    for (const [key, entry] of Object.entries(EXPLAIN_LIBRARY)) {
      expect(entry.source.trim().length, `${key}: пустой источник`).toBeGreaterThan(0);
      expect(entry.formula.trim().length, `${key}: пустая формула`).toBeGreaterThan(0);
      expect(entry.title.trim().length, `${key}: пустой заголовок`).toBeGreaterThan(0);
    }
  });

  it('темы почек/добавок/пери привязаны к значениям движков (защита от дрейфа формулировок)', () => {
    const gfrCats = [...new Set(KDIGO_GRID_META.map((c) => c.gfrCategory))];
    const albCats = [...new Set(KDIGO_GRID_META.map((c) => c.albuminuria))];
    expect(gfrCats.length).toBeGreaterThan(0);
    expect(albCats.length).toBeGreaterThan(0);
    for (const g of gfrCats) expect(EXPLAIN_LIBRARY.kidney_stage.formula).toContain(g);
    for (const a of albCats) expect(EXPLAIN_LIBRARY.kidney_stage.formula).toContain(a);
    expect(EXPLAIN_LIBRARY.kidney_stage.formula).toContain(`${KDIGO_GRID_META.length} ячеек`);

    const caffeineCap = EVIDENCE_DOSES.caffeine?.capMg;
    expect(caffeineCap).toBeGreaterThan(0);
    expect(EXPLAIN_LIBRARY.supplement_dose.formula).toContain(`${caffeineCap} мг`);
    const caffeineDose = EVIDENCE_DOSES.caffeine.stdMg;
    const defaultTimeline = buildSupplementTimeline({ selectedIds: ['caffeine'] });
    const caffeineItem = defaultTimeline.slots.flatMap((s) => s.items).find((i) => i.id === 'caffeine');
    // Без веса таймлайн считает по дефолтным 80 кг; текст обязан называть этот вес.
    expect(caffeineItem?.dose).toBe(`${Math.round(caffeineDose * 80)} мг`);
    expect(EXPLAIN_LIBRARY.supplement_dose.formula).toContain('80 кг');

    const periPlan = computePeriWorkoutNutrition({
      sessionVolume: 0,
      durationMin: 90,
      bodyWeight: 80,
      sweatRateLPerHr: 1,
    });
    expect(periPlan.intra.sodiumMgPerH).toBeGreaterThan(0);
    expect(EXPLAIN_LIBRARY.peri_pre_post.formula).toContain('sodiumMgPerH');
    expect(EXPLAIN_LIBRARY.peri_pre_post.formula).toMatch(/не медицинская норма/i);
    const caffeineNote = periCaffeineNote({ bodyWeightKg: 80 });
    expect(caffeineNote.text).toContain('3–6 мг/кг');
    expect(EXPLAIN_LIBRARY.peri_pre_post.formula).toContain('3–6 мг/кг');
    expect(EXPLAIN_LIBRARY.peri_pre_post.formula).toContain(`${caffeineCap} мг`);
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

  it('кнопка у карточки KDIGO открывает пояснение kidney_stage', () => {
    const { container } = render(<StudioProteinKidneySection />);
    expect(container.querySelector('.tstudio-kidney-grid')).not.toBeNull();

    const btn = screen.getByRole('button', { name: 'Как читается сетка KDIGO' });
    const worksheet = btn.closest('.tstudio-worksheet');
    expect(worksheet).not.toBeNull();
    expect(worksheet?.textContent).toContain('KDIGO-сетка');
    expect(worksheet?.querySelector('.tstudio-kidney-grid')).not.toBeNull();

    fireEvent.click(btn);
    const dialog = screen.getByRole('dialog', { name: EXPLAIN_LIBRARY.kidney_stage.title });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByText('Формула')).toBeInTheDocument();
    expect(within(dialog).getByText(EXPLAIN_LIBRARY.kidney_stage.source)).toBeInTheDocument();
    expect(within(dialog).getByText(EXPLAIN_LIBRARY.kidney_stage.limitations)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Откуда потолок белка' }));
    expect(screen.getByRole('dialog', { name: EXPLAIN_LIBRARY.protein_cap.title })).toBeInTheDocument();
  });

  it('показывает подстановку values и честный текст для неизвестной темы', () => {
    render(<ExplainSheet open onClose={() => {}} topic="acwr" values={{ acute: 420, chronic: 300, ratio: 1.4 }} />);
    expect(screen.getByText(/420 \/ 300 = 1\.4/)).toBeInTheDocument();
    cleanup();

    render(<ExplainSheet open onClose={() => {}} topic="unknown-topic" />);
    expect(screen.getByText('Описание формулы пока не добавлено.')).toBeInTheDocument();
  });
});
