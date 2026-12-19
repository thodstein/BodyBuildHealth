/**
 * arm-rulebook-platform-rules-2026-12.test.tsx — волна 21: PLATFORM_RULES_2026 / platformRuleFor в UI.
 * Секция «🏋️ Правила снарядов 2026: IronMind / Armlifting USA» в панели правил (армлифтинг):
 * чипы из PLATFORM_RULES_2026, карточка выбранного снаряда без сырых id, IronMind Block отдельно,
 * внутренние ориентиры помечены как ориентир (не WR).
 */
import { describe, it, expect } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmRulebookPanel } from '../arm-rulebook-panel';
import { PLATFORM_RULES_2026, platformRuleFor } from '../../../../engines/arm/arm-pro5-platform-rules.engine';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'arm-rulebook-panel.tsx'), 'utf8');

describe('ArmRulebookPanel — source guard правил снарядов 2026', () => {
  it('импортирует PLATFORM_RULES_2026/platformRuleFor, hook="platform-rules", без raw hex', () => {
    expect(SRC).toMatch(/PLATFORM_RULES_2026[\s\S]*?from ['"][^'"]*arm-pro5-platform-rules\.engine['"]/);
    expect(SRC).toContain('platformRuleFor');
    expect(SRC).toContain('hook="platform-rules"');
    expect(SRC).toContain('🏋️ Правила снарядов 2026: IronMind / Armlifting USA');
    expect(SRC).toContain('data-arm="platform-rule-card"');
    expect(SRC).toContain('data-arm="platform-rule-status"');
    expect(SRC).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('ArmRulebookPanel — правила снарядов 2026 (армлифтинг)', () => {
  it('секция свёрнута, чипы из константы, выбор показывает карточку; без сырых id', () => {
    const { container } = render(<ArmRulebookPanel discipline="armlifting" />);
    const sec = container.querySelector("[data-arm='platform-rules']") as HTMLElement;
    expect(sec).not.toBeNull();
    expect(sec.textContent).toContain('🏋️ Правила снарядов 2026: IronMind / Armlifting USA');
    const head = sec.querySelector('button.ad-sec-head') as HTMLButtonElement;
    expect(head).not.toBeNull();
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');

    const chips = sec.querySelectorAll("[data-arm^='platform-rule-chip-']");
    expect(chips.length).toBe(PLATFORM_RULES_2026.length);

    let card = sec.querySelector("[data-arm='platform-rule-card']") as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.getAttribute('data-rule-implement')).toBe('rolling_thunder');
    expect(card.textContent).toContain(platformRuleFor('rolling_thunder')!.name);
    expect(card.textContent).toContain('IronMind WR');
    expect(card.textContent).toContain('1с до down-сигнала');

    // IronMind Block — отдельный снаряд, а не Pinch (обобщённый блок)
    const blockChip = sec.querySelector("[data-arm='platform-rule-chip-ironmind_block']") as HTMLElement;
    expect(blockChip).not.toBeNull();
    fireEvent.click(blockChip);
    card = sec.querySelector("[data-arm='platform-rule-card']") as HTMLElement;
    expect(card.getAttribute('data-rule-implement')).toBe('ironmind_block');
    const blockRule = platformRuleFor('ironmind_block')!;
    expect(card.textContent).toContain(blockRule.name);
    expect(card.textContent).toContain('1 минута после вызова');
    expect(card.textContent).toContain('контроль 1с до down-сигнала');
    expect(card.textContent).toContain('thumbless запрещён');
    expect(card.textContent).toContain('AUSA-hosted Blockbuster Pinch Block PDF');
    expect(card.textContent).toContain('51.40');
    expect(card.textContent).toContain('31.55');
    expect(card.textContent).toContain('IronMind live');
    expect(card.textContent).not.toContain('ironmind_block');
    expect(card.textContent).not.toContain('rolling_thunder');

    // Внутренний ориентир (Saxon) назван ориентиром, не WR
    fireEvent.click(sec.querySelector("[data-arm='platform-rule-chip-saxon_bar']") as HTMLElement);
    card = sec.querySelector("[data-arm='platform-rule-card']") as HTMLElement;
    expect(card.textContent).toContain('внутренний ориентир приложения (не WR)');
    expect(card.textContent).toContain(platformRuleFor('saxon_bar')!.name);
    expect(card.textContent).toContain('Фолы / запреты');

    // Видимый текст секции не показывает сырые id снарядов
    for (const raw of ['rolling_thunder', 'apollon_axle', 'saxon_bar', 'ironmind_block', 'fat_gripz_doh']) {
      expect(sec.textContent, raw).not.toContain(raw);
    }
  });

  it('в ветке армрестлинга секции правил снарядов нет (панель остаётся WAF-правилами)', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    expect(container.querySelector("[data-arm='platform-rules']")).toBeNull();
  });
});
