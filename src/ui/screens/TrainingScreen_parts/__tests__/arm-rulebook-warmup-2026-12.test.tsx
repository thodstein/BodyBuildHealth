/**
 * arm-rulebook-warmup-2026-12.test.tsx — wave 10: карточка
 * «🔥 Разминка · заминка · мобилити» в панели правил (arm-rulebook-panel.tsx).
 *
 * Source guard: импорт из arm-warmup.engine + hook="warmup-flow" + без raw hex.
 * Поведение: карточка свёрнута по умолчанию и раскрывается; чипы типа сессии
 * меняют рампу (heavy/table/grip), чипы фокуса меняют мобилити-дриллы;
 * pre-table, cooldown и заметки отрисованы; armlifting тоже получает секцию.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmRulebookPanel } from '../arm-rulebook-panel';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'arm-rulebook-panel.tsx'), 'utf8');

afterEach(() => {
  cleanup();
});

function openWarmup(container: HTMLElement): HTMLElement {
  const sec = container.querySelector("[data-arm='warmup-flow']") as HTMLElement;
  expect(sec).not.toBeNull();
  const head = sec.querySelector('button.ad-sec-head') as HTMLButtonElement;
  expect(head).not.toBeNull();
  fireEvent.click(head);
  return sec;
}

describe('ArmRulebookPanel — source guard разминки/заминки', () => {
  it('импортирует arm-warmup.engine и рендерит AdSec hook="warmup-flow" с заголовком', () => {
    expect(SRC).toMatch(
      /import\s*\{[\s\S]*?buildArmWarmupRamp[\s\S]*?\}\s*from\s*['"][^'"]*engines\/arm\/arm-warmup\.engine['"]/,
    );
    expect(SRC).toContain('buildArmCooldown');
    expect(SRC).toContain('buildArmMobilityFlow');
    expect(SRC).toContain('ARM_PRETABLE_ROUTINE');
    expect(SRC).toContain('hook="warmup-flow"');
    expect(SRC).toContain('🔥 Разминка · заминка · мобилити');
    expect(SRC).toContain('defaultOpen={false}');
    expect(SRC).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('ArmRulebookPanel — разминка/заминка/мобилити (армрестлинг)', () => {
  it('карточка присутствует, свёрнута по умолчанию и раскрывается', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    const sec = container.querySelector("[data-arm='warmup-flow']") as HTMLElement;
    expect(sec).not.toBeNull();
    expect(sec.textContent).toContain('🔥 Разминка · заминка · мобилити');
    const head = sec.querySelector('button.ad-sec-head') as HTMLButtonElement;
    expect(head).not.toBeNull();
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
  });

  it('раскрытая карточка: чипы, рампа heavy, pre-table, cooldown, mobility и заметки', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    const sec = openWarmup(container);

    for (const [id, label] of [
      ['heavy', 'Тяжёлая'],
      ['pump', 'Памп'],
      ['tech', 'Техника'],
      ['table', 'Стол'],
      ['grip', 'Хват'],
    ] as const) {
      const chip = sec.querySelector(`[data-arm='warmup-kind-${id}']`) as HTMLElement;
      expect(chip, id).not.toBeNull();
      expect(chip.textContent).toContain(label);
    }

    const ramp = sec.querySelector("[data-arm='warmup-ramp']") as HTMLElement;
    expect(ramp).not.toBeNull();
    expect(ramp.textContent).toContain('Разминка-рампа: 10 мин');
    expect(ramp.textContent).toContain('Пульс и суставы');
    expect(ramp.textContent).toContain('Разминочные подходы первого упражнения');
    expect(ramp.querySelectorAll("[data-arm^='warmup-phase-']").length).toBeGreaterThanOrEqual(3);
    expect(ramp.querySelector("[data-arm='warmup-ramp-note']")!.textContent).toMatch(/практика|эвристика/);

    const pre = sec.querySelector("[data-arm='warmup-pretable']") as HTMLElement;
    expect(pre).not.toBeNull();
    expect(pre.textContent).toContain('Ready-go репетиция 30%');
    expect(pre.textContent).toContain('band traction');
    expect(pre.textContent).toMatch(/Готовность к столу: \d+ мин/);
    expect(pre.querySelector("[data-arm='warmup-pretable-note']")!.textContent).toMatch(/не медицинская рекомендация/);

    const cool = sec.querySelector("[data-arm='warmup-cooldown']") as HTMLElement;
    expect(cool).not.toBeNull();
    expect(cool.textContent).toContain('Заминка');
    expect(cool.textContent).toContain('Статика: сгибатели предплечья');
    expect(cool.querySelector("[data-arm='warmup-cooldown-note']")!.textContent).toMatch(/не медицинская рекомендация/);

    const mob = sec.querySelector("[data-arm='warmup-mobility']") as HTMLElement;
    expect(mob).not.toBeNull();
    expect(mob.textContent).toContain('Плечи: махи + вращения + band traction');
    expect(mob.textContent).toContain('Мобилити-дриллы: без акцента');
    expect(mob.querySelector("[data-arm='warmup-mobility-note']")!.textContent).toMatch(/не медицинская рекомендация/);
  });

  it('переключение типа сессии на «Стол»/«Хват» меняет рампу', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    const sec = openWarmup(container);

    const before = (sec.querySelector("[data-arm='warmup-ramp']") as HTMLElement).textContent || '';
    expect(before).toContain('Разминочные подходы первого упражнения');
    expect(before).not.toContain('Ready-go репетиция 30%');

    fireEvent.click(sec.querySelector("[data-arm='warmup-kind-table']") as HTMLElement);
    const tableRamp = sec.querySelector("[data-arm='warmup-ramp']") as HTMLElement;
    expect(tableRamp.textContent).toContain('12 мин');
    expect(tableRamp.textContent).toContain('Изометрия у стола 50%');
    expect(tableRamp.textContent).toContain('Ready-go репетиция 30%');
    expect(tableRamp.textContent).not.toContain('Разминочные подходы первого упражнения');

    fireEvent.click(sec.querySelector("[data-arm='warmup-kind-grip']") as HTMLElement);
    const gripRamp = sec.querySelector("[data-arm='warmup-ramp']") as HTMLElement;
    expect(gripRamp.textContent).toContain('Rice-bucket');
    expect(gripRamp.textContent).toContain('10 мин');

    fireEvent.click(sec.querySelector("[data-arm='warmup-kind-tech']") as HTMLElement);
    const techRamp = sec.querySelector("[data-arm='warmup-ramp']") as HTMLElement;
    expect(techRamp.textContent).toContain('8 мин');
    expect(techRamp.textContent).toContain('Готовность: пронация/супинация');
  });

  it('переключение фокуса мобилити меняет дриллы', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    const sec = openWarmup(container);

    for (const [id, label] of [
      ['none', 'Общая'],
      ['wrist', 'Кисть'],
      ['forearm', 'Предплечье'],
      ['elbow', 'Локоть'],
    ] as const) {
      const chip = sec.querySelector(`[data-arm='warmup-mob-${id}']`) as HTMLElement;
      expect(chip, id).not.toBeNull();
      expect(chip.textContent).toContain(label);
    }

    const mob = () => sec.querySelector("[data-arm='warmup-mobility']") as HTMLElement;
    expect(mob().textContent).toContain('band traction');

    fireEvent.click(sec.querySelector("[data-arm='warmup-mob-wrist']") as HTMLElement);
    expect(mob().textContent).toContain('Кисть: сгибание/разгибание ROM (≥80°/≥70°)');
    expect(mob().textContent).not.toContain('band traction');

    fireEvent.click(sec.querySelector("[data-arm='warmup-mob-forearm']") as HTMLElement);
    expect(mob().textContent).toContain('Пронация/супинация ROM (≥80°/≥80°)');

    fireEvent.click(sec.querySelector("[data-arm='warmup-mob-elbow']") as HTMLElement);
    expect(mob().textContent).toContain('Локоть: полное разгибание ROM (без боли)');
  });
});

describe('ArmRulebookPanel — разминка в армлифтинге', () => {
  it('секция видна и в ветке armlifting рядом с автокоучем', () => {
    const { container } = render(<ArmRulebookPanel discipline="armlifting" />);
    expect(container.querySelector("[data-arm='rulebook-lift']")).not.toBeNull();
    const sec = openWarmup(container);
    expect(sec.querySelector("[data-arm='warmup-ramp']")).not.toBeNull();
    expect(sec.querySelector("[data-arm='warmup-pretable']")).not.toBeNull();
    expect(sec.querySelector("[data-arm='warmup-cooldown']")).not.toBeNull();
    expect(sec.querySelector("[data-arm='warmup-mobility']")).not.toBeNull();
  });
});
