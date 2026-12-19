/**
 * arm-remaining-ui.test.tsx — остаточные UI-долги арм-планировщика:
 * Humerus по реальному плану (не макет), ICS-якорь, аннотации в сводке,
 * late-profile в ArmRulebookPanel, workMax-алиасы и техника в план-вью.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import fs from 'fs';
import path from 'path';
import { ArmDiagnosticsHub } from '../ArmDiagnosticsHub';
import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { ArmRulebookPanel } from '../arm-rulebook-panel';

const HUB_SRC = (): string =>
  fs.readFileSync(
    path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'ArmDiagnosticsHub.tsx'),
    'utf-8',
  );

const ARCH_SRC = (): string =>
  fs.readFileSync(
    path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'ArmAutoConstructor.tsx'),
    'utf-8',
  );

beforeEach(() => {
  localStorage.clear();
});

describe('Humerus (side): реальный план вместо макета', () => {
  it('без плана — явная пометка «макет»', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Давление/ }));
    const box = screen.getByText('Humerus (side)').parentElement!;
    expect(box.textContent).toContain('макет');
  });

  it('с сохранённым планом — гвард по нему, без «макет»', () => {
    localStorage.setItem(
      'he_arm_plan_saved',
      JSON.stringify({
        weeks: [
          // side 8 > 6 в первую неделю → реальный humerus-гвард даёт предупреждение
          { week: 1, sessions: [{ exercises: [{ muscle: 'side_pressure', sets: 8 }] }] },
          { week: 2, sessions: [{ exercises: [{ muscle: 'side_pressure', sets: 4 }] }] },
        ],
      }),
    );
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Давление/ }));
    const box = screen.getByText('Humerus (side)').parentElement!;
    expect(box.textContent).toContain('humerus risk');
    expect(box.textContent).not.toContain('макет');
  });
});

describe('ICS-календарь хаба', () => {
  it('якорится на дату старта плана, а не на «сегодня»', () => {
    const src = HUB_SRC();
    expect(src).toMatch(/inputSnapshot\?\.planStartWeek/);
    expect(src).toMatch(/buildArmIcs\(armPlan as any, planStartIso\)/);
  });
});

describe('Арм-конструктор: остаточные долги', () => {
  it('«Копировать сводку» включает строки аннотаций (🎥)', async () => {
    const writes: string[] = [];
    const nav: any = window.navigator as any;
    const prev = nav.clipboard;
    try {
      Object.defineProperty(window.navigator, 'clipboard', {
        value: {
          writeText: (s: string) => {
            writes.push(s);
            return Promise.resolve();
          },
        },
        configurable: true,
      });
      // health-store: аннотации читаются только при явном согласии (marker '1').
      localStorage.setItem('he_arm_consent_v1', '1');
      localStorage.setItem(
        'he_arm_annotations_v1',
        JSON.stringify([
          {
            id: 'ann_1_0_note_test',
            week: 1,
            sessionIndex: 0,
            exerciseName: 'Жим',
            kind: 'note',
            text: 'тест-аннотация',
            createdAt: '2026-11-28T00:00:00.000Z',
          },
        ]),
      );
      render(<ArmAutoConstructor />);
      fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
      fireEvent.click(screen.getByText('⚡ Собрать план'));
      fireEvent.click(screen.getByText('📤 Экспорт'));
      fireEvent.click(screen.getByText('📋 Копировать сводку'));
      await screen.findByText('✅ Сводка скопирована');
      expect(writes.length).toBe(1);
      expect(writes[0]).toContain('🎥');
      expect(writes[0]).toContain('тест-аннотация');
    } finally {
      if (prev === undefined) {
        try {
          delete (window.navigator as any).clipboard;
        } catch {
          /* noop */
        }
      } else {
        Object.defineProperty(window.navigator, 'clipboard', { value: prev, configurable: true });
      }
    }
  });

  it('«Веса — детали»: workMax-алиасы локализованы, exercise-id — как есть', () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: {
          training: {
            workMaxByExercise: { wrist: 50, grip: 90, pron: 40, sup: 30, rolling_thunder: 80 },
            // BB-максимумы в том же профиле не должны появляться в ARM-карточке.
            workMax: { chest: 100, back: 110, legs: 140 },
          },
        },
      }),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    const card = document.querySelector('[data-arm="weights-card"]')!;
    expect(card, 'карточка весов').not.toBeNull();
    expect(card.textContent).toContain('Кисть (wrist)');
    expect(card.textContent).toContain('Хват (grip)');
    expect(card.textContent).toContain('Пронация (pron)');
    expect(card.textContent).toContain('Супинация (sup)');
    // exercise-id не маскируется под мышцу — выводится сырым ключом
    expect(card.textContent).toContain('rolling_thunder');
    // BB-ключи профиля не выдаются за максимумы ARM.
    expect(card.textContent).not.toContain('chest');
    expect(card.textContent).not.toContain('back 110');
    expect(card.textContent).not.toContain('legs');
  });

  it('план-вью показывает строку дрилла «🧭 Техника»', () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    const tips = Array.from(document.querySelectorAll('.ad-tip')).map((el) => el.textContent || '');
    expect(tips.some((t) => t.includes('🧭 Техника'))).toBe(true);
  });

  it('опция частоты честно предупреждает про 8–9 упражнений в сессии', () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    expect(document.querySelector('[data-arm="coverage-hint"]')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: /Приоритет покрытия/ }));
    const hint = document.querySelector('[data-arm="coverage-hint"]');
    expect(hint, 'подсказка о длине сессии').not.toBeNull();
    expect(hint!.textContent).toContain('8–9 упражнений');
    expect(hint!.textContent).toContain('10–15 мин');
  });

  it('собранный ARM-план не сериализует BB-ключи в inputSnapshot.workMax', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        settings: {
          training: { workMax: { chest: 100, back: 110, legs: 140, wrist_flexors: 80 } },
        },
      }),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 60000 });
    const stored = JSON.parse(localStorage.getItem('he_arm_last_plan') || '{}');
    const plan = stored.plan || stored;
    const wm = (plan.inputSnapshot?.workMax || {}) as Record<string, number>;
    expect(wm.wrist_flexors).toBe(80);
    expect(wm.chest).toBeUndefined();
    expect(wm.back).toBeUndefined();
    expect(wm.legs).toBeUndefined();
  }, 90000);
});

describe('ArmRulebookPanel: профиль, пришедший после первого рендера', () => {
  it('weightKg/ageYears включают WAF без перезапуска', () => {
    const { container, rerender } = render(<ArmRulebookPanel discipline="armwrestling" />);
    expect(container.querySelector("[data-arm='rulebook-waf']")!.textContent).toContain('Введи вес и возраст');
    rerender(<ArmRulebookPanel discipline="armwrestling" weightKg={78} ageYears={28} />);
    const sec = container.querySelector("[data-arm='rulebook-waf']")!;
    expect(sec.textContent).toMatch(/Senior Men/);
    expect(sec.textContent).toMatch(/проверка/);
  });

  it('не затирает ручной ввод, если профиль пришёл позже', () => {
    const { rerender } = render(<ArmRulebookPanel discipline="armwrestling" />);
    fireEvent.change(screen.getByLabelText('Вес тела кг'), { target: { value: '81' } });
    rerender(<ArmRulebookPanel discipline="armwrestling" weightKg={78} ageYears={28} />);
    expect((screen.getByLabelText('Вес тела кг') as HTMLInputElement).value).toBe('81');
    expect((screen.getByLabelText('Возраст лет') as HTMLInputElement).value).toBe('28');
  });
});

describe('исходники: контракты правок', () => {
  it('сводка собирает аннотации тем же маппингом, что печать', () => {
    expect(ARCH_SRC()).toMatch(/\.\.\.annotationLines\.map\(\(l\) => `🎥 \$\{l\}`\)/);
  });
});

describe('thumb/ulnar в хабе: self-report без числовых норм', () => {
  it('чипы есть, переключаются и уходят в диагностику', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Кисть\/Ротация/ }));
    const thumb = screen.getByText('Большой палец (pinch)');
    fireEvent.click(thumb);
    expect(thumb.getAttribute('aria-pressed')).toBe('true');
    // Не только aria: диагноз пересчитывается и большой палец попадает в слабые мышцы.
    expect(document.body.textContent).toContain('Большой палец');
    const ulnar = screen.getByText('Ульнарная девиация');
    fireEvent.click(ulnar);
    expect(ulnar.getAttribute('aria-pressed')).toBe('true');
    expect(document.body.textContent).toContain('Локтевые девиаторы');
  });
});

describe('Баланс кисти: реальный план вместо макета', () => {
  const wristLine = () => {
    const el = document.querySelector('[data-arm="wrist-balance"]');
    expect(el, 'строка баланса кисти').not.toBeNull();
    return el as HTMLElement;
  };

  it('без плана — строка явно помечена «макет»', () => {
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Давление/ }));
    const line = wristLine();
    expect(line.textContent).toContain('Баланс кисти:');
    expect(line.textContent).toContain('макет');
  });

  it('с планом flex 10 / ext 0 — без «макет», ok (нулевой антагонист движок не флагает)', () => {
    localStorage.setItem(
      'he_arm_plan_saved',
      JSON.stringify({
        weeks: [
          {
            week: 1,
            sessions: [
              {
                exercises: [
                  { muscle: 'wrist_flexors', sets: 10 },
                  { muscle: 'wrist_extensors', sets: 0 },
                ],
              },
            ],
          },
        ],
      }),
    );
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Давление/ }));
    const line = wristLine();
    expect(line.textContent).not.toContain('макет');
    expect(line.textContent).toContain('ok');
  });

  it('с планом flex 10 / ext 2 — показывает реальное предупреждение баланса', () => {
    localStorage.setItem(
      'he_arm_plan_saved',
      JSON.stringify({
        weeks: [
          {
            week: 1,
            sessions: [
              {
                exercises: [
                  { muscle: 'wrist_flexors', sets: 10 },
                  { muscle: 'wrist_extensors', sets: 2 },
                ],
              },
            ],
          },
        ],
      }),
    );
    render(<ArmDiagnosticsHub />);
    fireEvent.click(screen.getByRole('button', { name: /Давление/ }));
    const line = wristLine();
    expect(line.textContent).not.toContain('макет');
    expect(line.textContent).toContain('flex/ext 10/2');
  });
});

describe('Покрытие MEV: реальный план вместо макета', () => {
  const mevLine = () => {
    const el = document.querySelector('[data-arm="below-mev"]');
    expect(el, 'строка покрытия MEV').not.toBeNull();
    return el as HTMLElement;
  };

  it('без плана — строка явно помечена «макет»', () => {
    render(<ArmDiagnosticsHub />);
    const line = mevLine();
    expect(line.textContent).toContain('Покрытие MEV');
    expect(line.textContent).toContain('макет');
  });

  it('с планом wrist_extensors 2 сета при MEV 6 — мышца в списке дефицита', () => {
    localStorage.setItem(
      'he_arm_plan_saved',
      JSON.stringify({
        weeks: [
          {
            week: 1,
            sessions: [{ exercises: [{ muscle: 'wrist_extensors', sets: 2 }] }],
          },
        ],
      }),
    );
    render(<ArmDiagnosticsHub />);
    const line = mevLine();
    expect(line.textContent).not.toContain('макет');
    expect(line.textContent).toContain('Разгибатели кисти');
    expect(line.textContent).toContain('2/6');
  });

  it('план без дефицита (flex 10 при MEV 8) — ok', () => {
    localStorage.setItem(
      'he_arm_plan_saved',
      JSON.stringify({
        weeks: [
          {
            week: 1,
            sessions: [{ exercises: [{ muscle: 'wrist_flexors', sets: 10 }] }],
          },
        ],
      }),
    );
    render(<ArmDiagnosticsHub />);
    const line = mevLine();
    expect(line.textContent).not.toContain('макет');
    expect(line.textContent).toContain('в норме');
  });
});
