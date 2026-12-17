/**
 * arm-rulebook-autocoach-2026-12.test.tsx — wave 8: карточка «🎓 Автокоуч ARM»
 * в панели правил (arm-rulebook-panel.tsx).
 *
 * Source guard: импорт buildArmAutocoach + hook="autocoach".
 * Поведение: карточка сворачивается/раскрывается, секции и подсказки видны,
 * PMID/источники/уровни отрисованы, честная пометка на месте, armlifting
 * получает имплемент-подсказку.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmRulebookPanel } from '../arm-rulebook-panel';
import { ARM_AUTOCOACH_SECTIONS, ARM_AUTOCOACH_TIPS } from '../../../../engines/arm/arm-autocoach.engine';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'arm-rulebook-panel.tsx'), 'utf8');

afterEach(() => {
  cleanup();
});

describe('ArmRulebookPanel — source guard автокоуча', () => {
  it('импортирует buildArmAutocoach и рендерит AdSec hook="autocoach" с заголовком', () => {
    expect(SRC).toMatch(
      /import\s*\{\s*buildArmAutocoach\s*\}\s*from\s*['"][^'"]*engines\/arm\/arm-autocoach\.engine['"]/,
    );
    expect(SRC).toContain('hook="autocoach"');
    expect(SRC).toContain('🎓 Автокоуч ARM');
    expect(SRC).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('ArmRulebookPanel — автокоуч ARM (армрестлинг)', () => {
  it('карточка присутствует, сворачивается и раскрывается', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    const sec = container.querySelector("[data-arm='autocoach']") as HTMLElement;
    expect(sec).not.toBeNull();
    expect(sec.textContent).toContain('🎓 Автокоуч ARM');
    const head = sec.querySelector('button.ad-sec-head') as HTMLButtonElement;
    expect(head).not.toBeNull();
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(sec.querySelector("[data-arm='autocoach-sections']")).not.toBeNull();
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
  });

  it('видны все секции и подсказки, у каждой подсказки источник с уровнем', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    const sections = container.querySelectorAll("[data-arm^='autocoach-section-']");
    expect(sections.length).toBe(ARM_AUTOCOACH_SECTIONS.length);
    for (const section of ARM_AUTOCOACH_SECTIONS) {
      const el = container.querySelector(`[data-arm='autocoach-section-${section.id}']`) as HTMLElement;
      expect(el, section.id).not.toBeNull();
      expect(el.textContent, section.id).toContain(section.title);
    }
    const expectedTips = ARM_AUTOCOACH_TIPS.filter((t) => t.id !== 'table-armlifting-implements');
    const badges = container.querySelectorAll("[data-arm='autocoach-source']");
    expect(badges.length).toBe(expectedTips.length);
    for (const badge of Array.from(badges)) {
      expect(badge.textContent).toContain('Источник:');
      expect(badge.textContent).toMatch(/уровень: (practice|review|cohort|systematic_review|cross_sectional)/);
    }
    expect(container.querySelector("[data-arm='autocoach-tip-table-armlifting-implements']")).toBeNull();
  });

  it('PMID/уровни risk-секции и честная пометка отрисованы', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    const risk = container.querySelector("[data-arm='autocoach-section-risk']") as HTMLElement;
    expect(risk).not.toBeNull();
    for (const token of ['PMID 33996446', 'PMID 35528993', 'PMID 29309719', 'PMID 41696553']) {
      expect(risk.textContent, token).toContain(token);
    }
    for (const level of ['review', 'systematic_review', 'cohort', 'cross_sectional']) {
      expect(risk.textContent, level).toContain(level);
    }
    const sec = container.querySelector("[data-arm='autocoach']") as HTMLElement;
    expect(sec.textContent).toMatch(/контент — практика\/обзор; не медицинская рекомендация/i);
    expect(container.querySelector("[data-arm='rulebook-waf']")).not.toBeNull();
  });
});

describe('ArmRulebookPanel — автокоуч ARM (армлифтинг)', () => {
  it('добавляет имплемент-подсказку и rationale по дисциплине', () => {
    const { container } = render(<ArmRulebookPanel discipline="armlifting" />);
    const tip = container.querySelector("[data-arm='autocoach-tip-table-armlifting-implements']") as HTMLElement;
    expect(tip).not.toBeNull();
    expect(tip.textContent).toMatch(/Axle|аполлон/i);
    const sec = container.querySelector("[data-arm='autocoach']") as HTMLElement;
    expect(sec).not.toBeNull();
    expect(sec.textContent.toLowerCase()).toContain('armlifting');
    expect(container.querySelector("[data-arm='rulebook-lift']")).not.toBeNull();
  });
});
