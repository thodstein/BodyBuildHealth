/**
 * arm-rulebook-meet-day-2026-12.test.tsx — wave 9: карточка «🏆 День старта (meet-day)»
 * в панели правил (arm-rulebook-panel.tsx).
 *
 * Source guard: импорт buildArmMeetDayPlan + hook="meet-day" + без raw hex.
 * Поведение: карточка свёрнута по умолчанию и раскрывается, шаги по фазам,
 * окно взвешивания 24–30 ч, мульти-зачёт по возрасту, дисклеймер; пустые пропсы
 * не роняют панель.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmRulebookPanel } from '../arm-rulebook-panel';
import {
  ARM_CONTEST_PREP_EVIDENCE_NOTES,
  ARM_MEET_DAY_CHECKLIST,
  ARM_MEET_DAY_DISCLAIMER,
} from '../../../../engines/arm/arm-competition-prep.engine';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'arm-rulebook-panel.tsx'), 'utf8');
const PHASES = ['week', 'day_before', 'weigh_in', 'warmup', 'table'];

afterEach(() => {
  cleanup();
});

describe('ArmRulebookPanel — source guard meet-day', () => {
  it('импортирует buildArmMeetDayPlan и рендерит AdSec hook="meet-day" с заголовком', () => {
    expect(SRC).toMatch(
      /import\s*\{\s*buildArmMeetDayPlan\s*\}\s*from\s*['"][^'"]*engines\/arm\/arm-competition-prep\.engine['"]/,
    );
    expect(SRC).toContain('hook="meet-day"');
    expect(SRC).toContain('🏆 День старта (meet-day)');
    expect(SRC).toContain('defaultOpen={false}');
    expect(SRC).toContain('data-arm="meet-evidence-notes"');
    expect(SRC).toContain('ARM_CONTEST_PREP_EVIDENCE_NOTES');
    expect(SRC).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe('ArmRulebookPanel — день старта (meet-day)', () => {
  it('карточка присутствует, свернута по умолчанию и раскрывается', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    const sec = container.querySelector("[data-arm='meet-day']") as HTMLElement;
    expect(sec).not.toBeNull();
    expect(sec.textContent).toContain('🏆 День старта (meet-day)');
    const head = sec.querySelector('button.ad-sec-head') as HTMLButtonElement;
    expect(head).not.toBeNull();
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
  });

  it('раскрытая карточка: фазы, чек-лист, окно 24–30 ч, дисклеймер', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" ageYears={45} weightKg={82} sex="male" />);
    const sec = container.querySelector("[data-arm='meet-day']") as HTMLElement;
    expect(sec).not.toBeNull();
    const head = sec.querySelector('button.ad-sec-head') as HTMLButtonElement;
    fireEvent.click(head);

    for (const phase of PHASES) {
      const step = sec.querySelector(`[data-arm='meet-day-step-${phase}']`) as HTMLElement;
      expect(step, phase).not.toBeNull();
      expect((step.textContent || '').trim().length, phase).toBeGreaterThan(0);
    }

    const win = sec.querySelector("[data-arm='meet-day-weigh-in-window']") as HTMLElement;
    expect(win).not.toBeNull();
    expect(win.textContent).toContain('24–30 ч');
    expect(win.textContent).toContain('WAF 2026');
    expect(win.textContent).toContain('1.4.2');

    const multi = sec.querySelector("[data-arm='meet-day-multi-entry']") as HTMLElement;
    expect(multi).not.toBeNull();
    expect(multi.textContent).toContain('1.4.7');
    expect(multi.textContent).toMatch(/Masters/);

    for (const item of ARM_MEET_DAY_CHECKLIST) {
      expect(sec.textContent, item.id).toContain(item.text);
    }

    const disclaimer = sec.querySelector("[data-arm='meet-day-disclaimer']") as HTMLElement;
    expect(disclaimer).not.toBeNull();
    expect(disclaimer.textContent).toContain(ARM_MEET_DAY_DISCLAIMER);
    expect(disclaimer.textContent).toMatch(/водой\/натрием/);
    expect(disclaimer.textContent).toMatch(/врачу/);

    // Волна 21 (P2 #14): источники и границы contest-prep в раскрывающемся блоке
    const evidence = sec.querySelector("[data-arm='meet-evidence-notes']") as HTMLElement;
    expect(evidence).not.toBeNull();
    expect(evidence.textContent).toContain(`(${ARM_CONTEST_PREP_EVIDENCE_NOTES.length})`);
    expect(evidence.textContent).toContain('PMID 21669104');
    expect(evidence.textContent).toContain('doi:10.1097/JSM.0000000000000221');
    expect(evidence.textContent).toContain('PMID 42827936');
    expect(evidence.textContent).toContain('BB-позирование');
    expect(evidence.textContent).toContain('не применимо');
    // протоколов/дозировок воды и натрия в UI нет (только отрицание)
    expect(evidence.textContent).not.toMatch(/мл\/кг|г натрия/);

    // вес из профиля попадает в шаг взвешивания
    const weighIn = sec.querySelector("[data-arm='meet-day-step-weigh_in']") as HTMLElement;
    expect(weighIn.textContent).toContain('82 кг');
  });

  it('правка возраста в WAF-карточке (45) доезжает до meet-day: мульти-зачёт Masters', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    const sec = container.querySelector("[data-arm='meet-day']") as HTMLElement;
    const head = sec.querySelector('button.ad-sec-head') as HTMLButtonElement;
    fireEvent.click(head);
    expect(sec.querySelector("[data-arm='meet-day-multi-entry']")).toBeNull();

    fireEvent.change(container.querySelector("input[aria-label='Возраст лет']")!, { target: { value: '45' } });
    const multi = sec.querySelector("[data-arm='meet-day-multi-entry']") as HTMLElement;
    expect(multi).not.toBeNull();
    expect(multi.textContent).toMatch(/Masters/);
    expect(multi.textContent).toContain('1.4.7');
  });

  it('даты старта/взвешивания вне окна 24–30 ч → предупреждение в карточке', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" ageYears={30} weightKg={82} sex="male" />);
    const sec = container.querySelector("[data-arm='meet-day']") as HTMLElement;
    fireEvent.click(sec.querySelector('button.ad-sec-head') as HTMLButtonElement);

    const start = sec.querySelector("[data-arm='meet-start-input']") as HTMLInputElement;
    const weigh = sec.querySelector("[data-arm='meet-weighin-input']") as HTMLInputElement;
    expect(start).not.toBeNull();
    expect(weigh).not.toBeNull();
    fireEvent.change(start, { target: { value: '2026-12-20' } });
    fireEvent.change(weigh, { target: { value: '2026-12-18' } });

    const warnings = sec.querySelector("[data-arm='meet-day-warnings']") as HTMLElement;
    expect(warnings).not.toBeNull();
    expect(warnings.textContent).toMatch(/вне окна|раньше|позже/i);
  });

  it('некорректная дата старта → предупреждение, без падения', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    const sec = container.querySelector("[data-arm='meet-day']") as HTMLElement;
    fireEvent.click(sec.querySelector('button.ad-sec-head') as HTMLButtonElement);

    const start = sec.querySelector("[data-arm='meet-start-input']") as HTMLInputElement;
    fireEvent.change(start, { target: { value: '2026-13-99' } });

    const warnings = sec.querySelector("[data-arm='meet-day-warnings']") as HTMLElement;
    expect(warnings).not.toBeNull();
    expect(warnings.textContent).toMatch(/некоррект|неверн|ошиб/i);
    expect(sec.querySelector("[data-arm='meet-day-disclaimer']")).not.toBeNull();
  });

  it('без профиля не падает; честная общая подсказка вместо выдуманной категории', () => {
    const { container } = render(<ArmRulebookPanel discipline="armwrestling" />);
    const sec = container.querySelector("[data-arm='meet-day']") as HTMLElement;
    expect(sec).not.toBeNull();
    const head = sec.querySelector('button.ad-sec-head') as HTMLButtonElement;
    fireEvent.click(head);
    for (const phase of PHASES) {
      expect(sec.querySelector(`[data-arm='meet-day-step-${phase}']`), phase).not.toBeNull();
    }
    expect(sec.querySelector("[data-arm='meet-day-multi-entry']")).toBeNull();
    expect(sec.querySelector("[data-arm='meet-day-warnings']")).toBeNull();
    expect(sec.textContent).toMatch(/24–30 ч/);
    expect(sec.querySelector("[data-arm='meet-day-disclaimer']")).not.toBeNull();
    expect(container.querySelector("[data-arm='rulebook-waf']")).not.toBeNull();
  });
});
