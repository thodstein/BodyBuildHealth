/**
 * arm-rulebook-fouls-2026-12.test.tsx — wave 14: карточка
 * «⚖️ Правила WAF 2026: фолы, ремень, Para» в панели правил (arm-rulebook-panel.tsx).
 *
 * Source guard: импорт WAF_2026_FOULS/WARNINGS/PARA_RULES/UNIVERSAL_WORDS из
 * arm-rulebook + hook="fouls-rules" + без raw hex.
 * Поведение: карточка свёрнута по умолчанию и раскрывается в ветке
 * армрестлинга, показывает универсальные слова, предупреждения, фолы 8.1–8.5
 * (referee grip, elbow, slip outs, straps) и Para §5.4; в армлифтинге её нет;
 * без пропсов панель не падает.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmRulebookPanel } from '../arm-rulebook-panel';
import { WAF_2026_FOULS, WAF_2026_PARA_RULES, WAF_2026_WARNINGS } from '../../../../engines/arm/arm-rulebook';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'arm-rulebook-panel.tsx'), 'utf8');

afterEach(() => {
  cleanup();
});

function openFouls(container: HTMLElement): HTMLElement {
  const sec = container.querySelector("[data-arm='fouls-rules']") as HTMLElement;
  expect(sec).not.toBeNull();
  const head = sec.querySelector('button.ad-sec-head') as HTMLButtonElement;
  expect(head).not.toBeNull();
  fireEvent.click(head);
  return sec;
}

describe('ArmRulebookPanel — source guard фолов/ремня/Para', () => {
  it('импортирует разделы WAF 2026 и рендерит AdSec hook="fouls-rules" с заголовком', () => {
    expect(SRC).toMatch(
      /import\s*\{[\s\S]*?WAF_2026_FOULS[\s\S]*?\}\s*from\s*['"][^'"]*engines\/arm\/arm-rulebook['"]/,
    );
    for (const name of [
      'WAF_2026_WARNINGS',
      'WAF_2026_PARA_RULES',
      'WAF_2026_UNIVERSAL_WORDS',
      'WAF_2026_UNIVERSAL_WORD_SHOULDER_NOTE',
    ]) {
      expect(SRC, name).toContain(name);
    }
    expect(SRC).toContain('hook="fouls-rules"');
    expect(SRC).toContain('⚖️ Правила WAF 2026: фолы, ремень, Para');
    expect(SRC).toContain('defaultOpen={false}');
    expect(SRC).toContain('data-arm="foul-item"');
    expect(SRC).toContain('data-arm="foul-words"');
    expect(SRC).toMatch(/WAF Rules (&amp;|&) Regulations \(version 2026\) §5\.4, 6–8/);
    expect(SRC).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('ArmRulebookPanel — правила WAF 2026: фолы, ремень, Para', () => {
  it('карточка есть в ветке армрестлинга, свёрнута по умолчанию и раскрывается', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    const sec = container.querySelector("[data-arm='fouls-rules']") as HTMLElement;
    expect(sec).not.toBeNull();
    expect(sec.textContent).toContain('⚖️ Правила WAF 2026: фолы, ремень, Para');
    const head = sec.querySelector('button.ad-sec-head') as HTMLButtonElement;
    expect(head).not.toBeNull();
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector("[data-arm='rulebook-waf']")).not.toBeNull();
  });

  it('раскрытая карточка: слова §6, предупреждения §7, фолы §8.1–8.5, Para §5.4 и источник', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    const sec = openFouls(container);

    const words = sec.querySelector("[data-arm='foul-words']") as HTMLElement;
    expect(words).not.toBeNull();
    for (const word of ['Ready', 'Go', 'Referee Grip', 'Strap', 'Dangerous Position']) {
      expect(words.textContent, word).toContain(word);
    }
    const wordsNote = sec.querySelector("[data-arm='foul-words-note']") as HTMLElement;
    expect(wordsNote).not.toBeNull();
    expect(wordsNote.textContent).toContain('SHOULDER');
    expect(wordsNote.textContent).toMatch(/опасной позиции/);

    const warningNodes = sec.querySelectorAll("[data-arm='foul-warning']");
    expect(warningNodes.length).toBe(WAF_2026_WARNINGS.length);
    const warningsBox = sec.querySelector("[data-arm='foul-warnings']") as HTMLElement;
    expect(warningsBox).not.toBeNull();
    for (const line of WAF_2026_WARNINGS) {
      expect(warningsBox.textContent, line.slice(0, 24)).toContain(line);
    }
    expect(warningsBox.textContent).toMatch(/two warnings.*one foul/i);
    expect(warningsBox.textContent).toMatch(/letting go of the peg/i);

    const foulNodes = sec.querySelectorAll("[data-arm='foul-item']");
    expect(foulNodes.length).toBe(WAF_2026_FOULS.length);
    for (const item of WAF_2026_FOULS) {
      const card = sec.querySelector(`[data-foul-id='${item.id}']`) as HTMLElement;
      expect(card, item.id).not.toBeNull();
      expect(card.textContent, item.id).toContain(item.title);
      for (const line of item.lines) {
        expect(card.textContent, `${item.id}: ${line.slice(0, 24)}`).toContain(line);
      }
      expect(card.textContent, item.id).toContain(item.source);
    }

    const grip = sec.querySelector("[data-foul-id='fouls-8-2']") as HTMLElement;
    expect(grip.textContent).toContain('Referee Grip');
    expect(grip.textContent).toContain('30 секунд');
    expect(grip.textContent).toContain('one finger');
    expect(grip.textContent).toContain('open hands table centre');

    const elbows = sec.querySelector("[data-foul-id='fouls-8-3']") as HTMLElement;
    expect(elbows.textContent).toContain('Elbow Fouls');
    expect(elbows.textContent).toMatch(/coincidental/i);
    expect(elbows.textContent).toMatch(/clearance/);

    const slips = sec.querySelector("[data-foul-id='fouls-8-4']") as HTMLElement;
    expect(slips.textContent).toContain('Slip Outs');
    expect(slips.textContent).toContain('causing a slip out');

    const straps = sec.querySelector("[data-foul-id='fouls-8-5']") as HTMLElement;
    expect(straps.textContent).toContain('Straps');
    expect(straps.textContent).toContain('2,5 см');
    expect(straps.textContent).toContain('straps');
    expect(straps.textContent).toMatch(/buckle side wrist first/);

    const paraBox = sec.querySelector("[data-arm='foul-para']") as HTMLElement;
    expect(paraBox).not.toBeNull();
    expect(sec.querySelectorAll("[data-arm='foul-para-item']").length).toBe(WAF_2026_PARA_RULES.length);
    for (const rule of WAF_2026_PARA_RULES) {
      expect(paraBox.textContent, rule.id).toContain(rule.title);
      for (const line of rule.lines) {
        expect(paraBox.textContent, `${rule.id}: ${line.slice(0, 24)}`).toContain(line);
      }
    }
    expect(paraBox.textContent).toContain('4 рефери');
    expect(paraBox.textContent).toMatch(/thumbs up/i);
    expect(paraBox.textContent).toContain('eye mask or blindfold');

    const sourceNote = sec.querySelector("[data-arm='foul-source-note']") as HTMLElement;
    expect(sourceNote).not.toBeNull();
    expect(sourceNote.textContent).toContain('Источник: WAF Rules & Regulations (version 2026) §5.4, 6–8');
  });

  it('без пропсов не падает и не теряет карточку допуска', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    expect(container.querySelector("[data-arm='rulebook-waf']")).not.toBeNull();
    const sec = openFouls(container);
    expect(sec.querySelectorAll("[data-arm='foul-item']").length).toBe(WAF_2026_FOULS.length);
    expect(sec.querySelectorAll("[data-arm='foul-warning']").length).toBe(WAF_2026_WARNINGS.length);
    expect(sec.querySelector("[data-arm='foul-para-item']")).not.toBeNull();
  });

  it('в ветке армлифтинга WAF-карточка фолов не рендерится', () => {
    const { container } = render(<ArmRulebookPanel discipline="armlifting" />);
    expect(container.querySelector("[data-arm='rulebook-lift']")).not.toBeNull();
    expect(container.querySelector("[data-arm='fouls-rules']")).toBeNull();
  });
});
