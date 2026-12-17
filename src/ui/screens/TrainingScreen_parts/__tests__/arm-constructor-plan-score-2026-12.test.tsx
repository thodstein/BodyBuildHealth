/**
 * arm-constructor-plan-score-2026-12.test.tsx — wave 6:
 *  - оценка качества/безопасности ARM-плана (`scoreArmPlan`) реально показана
 *    в конструкторе (`data-arm="plan-score"`) с грейдом, сводкой и оговоркой об эвристике;
 *  - WAF-карточка старта показывает `approxNote` (женщины 60+/70+ — не выделены в WAF 2026)
 *    и `eligibilityNote` (<14), а не только категорию/вес.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';

const linkState = vi.hoisted(() => ({
  linked: { profile: {} as any, labAnalysis: null as any },
}));

vi.mock('../../../../core/data-link', async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, useDataLink: () => linkState.linked };
});

import { ArmAutoConstructor } from '../ArmAutoConstructor';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');

beforeEach(() => {
  localStorage.clear();
  linkState.linked = { profile: {}, labAnalysis: null } as any;
});

describe('ARM wave 6: оценка качества плана (scoreArmPlan)', () => {
  it('source-guard: движок оценки импортирован и карточка подключена', () => {
    expect(SRC).toContain("from '../../../engines/arm/arm-plan-score.engine'");
    expect(SRC).toContain('scoreArmPlan(viewPlan)');
    expect(SRC).toContain('hook="plan-score"');
    expect(SRC).toContain('data-arm="plan-score-line"');
  });

  it('после сборки карточка показывает «Качество плана: N/100 · грейд», сводку и оговорку про эвристику', async () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 60000 });
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    const card = document.querySelector('[data-arm="plan-score"]') as HTMLElement | null;
    expect(card, 'карточка качества плана').not.toBeNull();
    const text = card!.textContent || '';
    expect(text).toMatch(/Качество плана: \d+\/100 · /);
    expect(text).toMatch(/отлично|хорошо|удовлетворительно|слабо/);
    expect(text).toContain('практика/эвристика');
    expect(text).toContain('не медицинское заключение');
    expect(card!.querySelector('[data-arm="plan-score-summary"]')?.textContent).toBeTruthy();
  }, 60000);

  it('P3: null-ветка карточки (нет плана) — заглушки «нет плана» и «Оценка появится после сборки плана.»', () => {
    const start = SRC.indexOf('hook="plan-score"');
    expect(start).toBeGreaterThan(-1);
    const end = SRC.indexOf('data-arm="plan-audit-card"', start);
    const block = SRC.slice(start, end > start ? end : start + 3000);
    expect(block).toContain("'нет плана'");
    expect(block).toContain('Оценка появится после сборки плана.');
  });

  it('P3: без собранного плана шаг «Веса и качество» показывает пустое состояние, карточки оценки нет', () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    expect(document.body.textContent || '').toContain('План не собран');
    expect(document.querySelector('[data-arm="plan-score"]')).toBeNull();
  });
});

describe('ARM wave 6: WAF-карточка старта — approxNote/eligibilityNote', () => {
  function openAthlete() {
    const { container } = render(<ArmAutoConstructor />);
    const pill = container.querySelector('.ad-step[aria-label*="Атлет"]') as HTMLElement | null;
    expect(pill, 'нет пилюли шага «Атлет»').toBeTruthy();
    fireEvent.click(pill!);
    return container;
  }

  it('женщина 60+ показывает approxNote (в правилах WAF 2026 женские 60+/70+ не выделены)', () => {
    linkState.linked = { profile: { personal: { sex: 'female' } }, labAnalysis: null } as any;
    openAthlete();
    fireEvent.change(screen.getByPlaceholderText('84'), { target: { value: '65' } });
    fireEvent.change(screen.getByPlaceholderText('30'), { target: { value: '65' } });
    const note = document.querySelector('[data-arm="waf-approx-note"]') as HTMLElement | null;
    expect(note, 'approxNote WAF').not.toBeNull();
    expect(note!.textContent).toMatch(/не выделены/i);
    expect(note!.textContent).toContain('60+/70+');
    expect(note!.textContent).toMatch(/уточните у организаторов/i);
  });

  it('мужчина 70+ — официальный Open WAF 2026, без approxNote', () => {
    openAthlete();
    fireEvent.change(screen.getByPlaceholderText('84'), { target: { value: '80' } });
    fireEvent.change(screen.getByPlaceholderText('30'), { target: { value: '72' } });
    expect(document.querySelector('[data-arm="waf-approx-note"]')).toBeNull();
    expect(document.body.textContent || '').toContain('кат. Open');
  });

  it('возраст <14 показывает eligibilityNote, а обычная сетка — без approxNote', () => {
    openAthlete();
    fireEvent.change(screen.getByPlaceholderText('84'), { target: { value: '80' } });
    fireEvent.change(screen.getByPlaceholderText('30'), { target: { value: '12' } });
    const elig = document.querySelector('[data-arm="waf-eligibility-note"]') as HTMLElement | null;
    expect(elig, 'eligibilityNote WAF').not.toBeNull();
    expect(elig!.textContent).toMatch(/14/);
    expect(document.querySelector('[data-arm="waf-approx-note"]')).toBeNull();

    fireEvent.change(screen.getByPlaceholderText('30'), { target: { value: '30' } });
    expect(document.querySelector('[data-arm="waf-eligibility-note"]')).toBeNull();
    expect(document.querySelector('[data-arm="waf-approx-note"]')).toBeNull();
  });
});
