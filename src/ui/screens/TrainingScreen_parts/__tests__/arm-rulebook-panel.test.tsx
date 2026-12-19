/**
 * arm-rulebook-panel.test.tsx — PRO-7 P2: правила соревнований в UI.
 *
 * Армрестлинг: WAF-категория/весовая по весу+возрасту, честный needs_review
 * без взвешивания. Армлифтинг: протоколы Armlifting USA 2026 (60-секундный
 * максимум / unlimited в минуту / медли 60 с) и симуляция последствий промаха.
 */
import { describe, it, expect } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import React from 'react';
import { ArmRulebookPanel } from '../arm-rulebook-panel';
import { ARM_METHODOLOGY_PRINCIPLES } from '../../../../engines/arm/arm-methodology';

function lift() {
  return render(<ArmRulebookPanel discipline="armlifting" />);
}

function wrist() {
  return render(<ArmRulebookPanel discipline="armwrestling" />);
}

describe('ArmRulebookPanel — армлифтинг', () => {
  it('по умолчанию Worlds 60mm Axle: 1 попытка за 60 с, промах не указан, без unlimited', () => {
    const { container } = lift();
    const sec = container.querySelector("[data-arm='rulebook-lift']")!;
    expect(sec).not.toBeNull();
    expect(sec.textContent).toMatch(/Axle 60 мм \(Worlds\)/);
    expect(sec.textContent).toMatch(/60 с/);
    expect(sec.textContent).toMatch(/не указан/);
    expect(sec.textContent).not.toMatch(/∞/);
    expect(container.querySelector("[data-arm='rulebook-protocol-name']")!.textContent).toContain(
      '2026 Worlds 60mm Axle max',
    );
  });

  it('Worlds Axle: 60-секундный максимум из опенера, промах не даёт выбывания', () => {
    const { container } = lift();
    fireEvent.change(screen.getByLabelText('Опенер кг'), { target: { value: '100' } });
    const strategy = container.querySelector("[data-arm='rulebook-strategy']")!;
    expect(strategy.textContent).toContain('100');
    expect(strategy.textContent).not.toContain('102.5');

    fireEvent.change(screen.getByLabelText('Результат попыток'), { target: { value: '0' } });
    const sim = container.querySelector("[data-arm='rulebook-sim']")!;
    expect(sim.textContent).toMatch(/завершено/);
    expect(sim.textContent).not.toMatch(/выбывание/);
    expect(sim.textContent).toMatch(/does not infer elimination/i);
  });

  it('Grandfather Clock (Super Series): unlimited в минуту, веса от опенера к цели и выбывание на промахе', () => {
    const { container } = lift();
    fireEvent.click(screen.getByText('Grandfather Clock (Super Series)'));
    expect(container.querySelector("[data-arm='rulebook-protocol-name']")!.textContent).toContain(
      'Rogue Grandfather Clock',
    );
    fireEvent.change(screen.getByLabelText('Опенер кг'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Цель попыток кг'), { target: { value: '107.5' } });
    const strategy = container.querySelector("[data-arm='rulebook-strategy']")!;
    expect(strategy.textContent).toContain('100 / 102.5 / 105 / 107.5');
    expect(strategy.textContent).not.toMatch(/три возрастающих/i);

    fireEvent.change(screen.getByLabelText('Результат попыток'), { target: { value: '1,0' } });
    const sim = container.querySelector("[data-arm='rulebook-sim']")!;
    expect(sim.textContent).toMatch(/выбывание/);

    fireEvent.change(screen.getByLabelText('Результат попыток'), { target: { value: '1,1,1,1' } });
    const sim2 = container.querySelector("[data-arm='rulebook-sim']")!;
    expect(sim2.textContent).toMatch(/завершено/);
    expect(sim2.textContent).toContain('107.5');
  });

  it('SSE Anvil (Worlds): unlimited, промах = выбывание', () => {
    const { container } = lift();
    fireEvent.click(screen.getByText('SSE Anvil (Worlds)'));
    expect(container.querySelector("[data-arm='rulebook-protocol-name']")!.textContent).toContain(
      'SSE (Staniewicz) Anvil',
    );
    const sec = container.querySelector("[data-arm='rulebook-lift']")!;
    expect(sec.textContent).toMatch(/∞/);
    expect(sec.textContent).toMatch(/выбывание/);
    fireEvent.change(screen.getByLabelText('Опенер кг'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Цель попыток кг'), { target: { value: '105' } });
    fireEvent.change(screen.getByLabelText('Результат попыток'), { target: { value: '1,0,1' } });
    const sim = container.querySelector("[data-arm='rulebook-sim']")!;
    expect(sim.textContent).toMatch(/выбывание/);
  });

  it('Worlds 2×5" Saxon Medley: промах не выбивает (без выбывания)', () => {
    const { container } = lift();
    fireEvent.click(screen.getByText('Saxon 2×5" медли (Worlds)'));
    const sec = container.querySelector("[data-arm='rulebook-lift']")!;
    expect(sec.textContent).toContain('без выбывания');
    fireEvent.change(screen.getByLabelText('Опенер кг'), { target: { value: '80' } });
    fireEvent.change(screen.getByLabelText('Цель попыток кг'), { target: { value: '90' } });
    fireEvent.change(screen.getByLabelText('Результат попыток'), { target: { value: '1,0,1' } });
    const sim = container.querySelector("[data-arm='rulebook-sim']")!;
    expect(sim.textContent).toMatch(/завершено/);
    expect(sim.textContent).not.toMatch(/выбывание/);
  });

  it('каждый снаряд из списка соответствует реальному протоколу снапшота', () => {
    const expected: Array<[string, string]> = [
      ['Axle 60 мм (Worlds)', '2026 Worlds 60mm Axle max'],
      ['SSE Anvil (Worlds)', '2026 Worlds SSE (Staniewicz) Anvil max'],
      ['Saxon 2×5" медли (Worlds)', '2026 Worlds 2"x5" Saxon Bar DL Medley'],
      ['Saxon 3×4" (Super Series)', '2026 World Super Series Stage 1: 3"x4" Saxon Bar DL'],
      ['Grandfather Clock (Super Series)', '2026 World Super Series Stage 1: Rogue Grandfather Clock DL'],
      ['Raptor 1.75" (Super Series)', '2026 World Super Series Stage 1: One Hand 1.75" Raptor DL'],
      ['Country Crush 2" (Super Series)', '2026 World Super Series Stage 2: 2" Country Crush DL'],
      ['Blue Fat Gripz DOH (Super Series)', '2026 World Super Series Stage 2: Two Hand DOH Blue Fat Gripz DL'],
      ['Freestyle Hub (Super Series)', '2026 World Super Series Stage 2: Freestyle Hub DL (Grip Genie / IronMind)'],
    ];
    const { container } = lift();
    for (const [label, protocolName] of expected) {
      fireEvent.click(screen.getByText(label));
      expect(container.querySelector("[data-arm='rulebook-protocol-name']")!.textContent).toContain(protocolName);
      expect(container.querySelector("[data-arm='rulebook-lift']")!.textContent).toContain('60 с');
    }
  });
});

describe('ArmRulebookPanel — армрестлинг', () => {
  it('заголовок и пустое состояние ссылаются на снапшот WAF 2026, без устаревшей метки WAF 2025', () => {
    const { container } = wrist();
    const sec = container.querySelector("[data-arm='rulebook-waf']")!;
    expect(sec.textContent).toContain('WAF 2026');
    expect(sec.textContent).toContain('по снапшоту WAF 2026');
    expect(sec.textContent).not.toContain('WAF 2025');
    expect(container.textContent || '').not.toContain('WAF 2025');
  });

  it('без веса/возраста — честная подсказка вместо выдуманной категории', () => {
    const { container } = wrist();
    const sec = container.querySelector("[data-arm='rulebook-waf']")!;
    expect(sec.textContent).toMatch(/Введи вес и возраст/);
  });

  it('вес+возраст дают категорию и весовую, статус «нужна проверка» без взвешивания', () => {
    const { container } = wrist();
    fireEvent.change(screen.getByLabelText('Вес тела кг'), { target: { value: '78' } });
    fireEvent.change(screen.getByLabelText('Возраст лет'), { target: { value: '28' } });
    const sec = container.querySelector("[data-arm='rulebook-waf']")!;
    expect(sec.textContent).toMatch(/Senior Men/);
    expect(sec.textContent).toMatch(/\b80\b/);
    expect(sec.textContent).toMatch(/проверка/);
    const checks = container.querySelector("[data-arm='rulebook-checks']")!;
    expect(checks.textContent).toMatch(/взвешивани|weigh/i);
  });

  it('женщина 45 кг / 28 лет → Senior Women 45', () => {
    const { container } = wrist();
    fireEvent.change(screen.getByLabelText('Вес тела кг'), { target: { value: '45' } });
    fireEvent.change(screen.getByLabelText('Возраст лет'), { target: { value: '28' } });
    fireEvent.click(screen.getByText('Ж'));
    const sec = container.querySelector("[data-arm='rulebook-waf']")!;
    expect(sec.textContent).toMatch(/Senior Women/);
  });

  it('пол из профиля синхронизируется, если пришёл после первого рендера', () => {
    const { container, rerender } = render(<ArmRulebookPanel discipline="armwrestling" weightKg={45} ageYears={28} />);
    rerender(<ArmRulebookPanel discipline="armwrestling" weightKg={45} ageYears={28} sex="female" />);
    expect(container.querySelector("[data-arm='rulebook-waf']")!.textContent).toMatch(/Senior Women/);
  });

  it('ручной выбор пола не затирается поздно пришедшим профилем', () => {
    const { container, rerender } = render(<ArmRulebookPanel discipline="armwrestling" weightKg={45} ageYears={28} />);
    fireEvent.click(screen.getByText('Ж'));
    rerender(<ArmRulebookPanel discipline="armwrestling" weightKg={45} ageYears={28} sex="male" />);
    expect(container.querySelector("[data-arm='rulebook-waf']")!.textContent).toMatch(/Senior Women/);
  });
});

describe('ArmRulebookPanel — методика (ARM_METHODOLOGY_PRINCIPLES)', () => {
  it('армрестлинг: сворачиваемая секция «📚 Методика» рендерит все принципы (title/text/source/level)', () => {
    const { container } = wrist();
    const sec = container.querySelector("[data-arm='methodology']") as HTMLElement;
    expect(sec).not.toBeNull();
    expect(sec.textContent).toContain('📚 Методика');
    expect(sec.textContent).toContain(`${ARM_METHODOLOGY_PRINCIPLES.length} принципов`);
    for (const p of ARM_METHODOLOGY_PRINCIPLES) {
      expect(sec.textContent, p.id).toContain(p.title);
      expect(sec.textContent, p.id).toContain(p.text);
      expect(sec.textContent, p.id).toContain(p.source);
      expect(sec.textContent, p.id).toContain(p.level);
    }
    const cards = container.querySelectorAll("[data-arm='methodology-principles'] .ad-card");
    expect(cards.length).toBe(ARM_METHODOLOGY_PRINCIPLES.length);
    const head = sec.querySelector('button.ad-sec-head') as HTMLButtonElement;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
  });

  it('армлифтинг: секция методики тоже отрисована вместе с правилами протокола', () => {
    const { container } = lift();
    expect(container.querySelector("[data-arm='rulebook-lift']")).not.toBeNull();
    const sec = container.querySelector("[data-arm='methodology']") as HTMLElement;
    expect(sec).not.toBeNull();
    expect(sec.textContent).toContain(ARM_METHODOLOGY_PRINCIPLES[0].title);
    expect(sec.textContent).toContain(ARM_METHODOLOGY_PRINCIPLES[0].source);
  });
});
