/**
 * combat-pro7-wizard.test.tsx — PRO-7: честный визард единоборств.
 *
 * 1) Вес тела больше не стартует с 80 кг: без массы движок не считает КБЖУ/LEA,
 *    а UI просит вес, а не рисует макросы фиктивного атлета.
 * 2) lowImpactMode восстанавливается из снимка загруженного плана/блока года.
 * 3) «В библиотеку» экспортирует показанный вариант, а не скрытый live-план.
 * 4) Объём шеи — сеты каноном weekGroupSets, а не число упражнений.
 * 5) Кондиция называет фактический union модальностей, а не всегда три системы.
 * 6) Раскладка КБЖУ на экране умеет 5 приёмов.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { CombatConstructor } from '../CombatConstructor';

const ROOT = resolve(__dirname, '../../../../..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');

const WIZARD = () => read('src/ui/screens/combat/useCombatWizard.ts');
const CONSTRUCTOR = () => read('src/ui/screens/combat/CombatConstructor.tsx');
const PLANVIEW = () => read('src/ui/screens/combat/CombatPlanView.tsx');
const INTEL = () => read('src/ui/screens/combat/cb-camp-intel.tsx');

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
  cleanup();
});

describe('PRO-7 P0: вес не выдумывается', () => {
  it('хук стартует с 0, а не с 80 кг', () => {
    expect(WIZARD()).toContain('const [bodyweight, setBodyweight] = useState(0);');
  });

  it('конструктор отправляет undefined без массы — и в план, и в протокол весогонки', () => {
    const src = CONSTRUCTOR();
    expect(src).toContain('startWeightKg: bodyweight > 30 ? bodyweight : undefined');
    const guards = src.match(/bodyweight: bodyweight > 30 \? bodyweight : undefined/g) || [];
    expect(guards.length).toBeGreaterThanOrEqual(2);
  });

  it('DOM: пустой вес → предупреждение в антропометрии и весогонке, без «ккал»', () => {
    render(<CombatConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    expect(document.querySelector('[data-cb="bodyweight-hint"]')?.textContent).toContain(
      'Укажите вес — без него КБЖУ/LEA не считаются',
    );
    fireEvent.click(screen.getByRole('button', { name: '3 Вне зала' }));
    const hint = document.querySelector('[data-cb="wc-weight-hint"]');
    expect(hint).toBeTruthy();
    expect(hint!.textContent).toContain('Укажите вес — без него КБЖУ/LEA не считаются');
    expect(hint!.textContent).not.toContain('ккал');
    expect(document.body.textContent).not.toContain('ккал');
  }, 30000);
});

describe('PRO-7 P0: lowImpactMode переживает загрузку', () => {
  it('source-guard: оба пути (сохранённый план и блок года) восстанавливают режим', () => {
    const src = CONSTRUCTOR();
    const restores = src.match(/setLowImpactMode\(\(p as any\)\?\.inputSnapshot\?\.lowImpactMode === true\)/g) || [];
    // PRO-10: оба пути сведены в один loadCombatPlanIntoEditor (сохранённый план,
    // блок года, возврат из плеера) — достаточно одного восстановления в нём.
    expect(restores.length).toBeGreaterThanOrEqual(1);
    expect(src).toContain('const loadCombatPlanIntoEditor');
    expect((src.match(/loadCombatPlanIntoEditor\(/g) || []).length).toBeGreaterThanOrEqual(3);
  });
});

describe('PRO-7 P1: экспортируется показанный план', () => {
  it('PlanView передаёт `shown`, конструктор принимает план аргументом', () => {
    const view = PLANVIEW();
    const ctor = CONSTRUCTOR();
    expect(view).toContain('onExportProgram?: (p?: CombatPlan, variant?: CombatVariant) => void;');
    expect(view).toContain('onExportProgram?.(shown, restored ?? undefined)');
    expect(ctor).toContain('const exportToUserProgram = (p?: CombatPlan, variant?: CombatVariant) => {');
    expect(ctor).toContain('const src = p || plan;');
    // onClick без обёртки передал бы event как план
    expect(ctor).toContain('onClick={() => exportToUserProgram()}');
  });
});

describe('PRO-7 P1: объём шеи — сеты, а не упражнения', () => {
  it('source-guard: плоскости + weekGroupSets, без «MEV закрыт»', () => {
    const intel = INTEL();
    expect(intel).toContain('Плоскости шеи по неделям');
    expect(intel).toContain("weekGroupSets(w.sessions, 'neck')");
    expect(intel).toContain('все 4 плоскости покрыты');
    expect(intel).not.toContain('MEV закрыт');
  });
});

describe('PRO-7 P2: кондиция — фактический union модальностей', () => {
  it('source-guard: union из conditioning.sessions, без хардкода трёх систем', () => {
    const view = PLANVIEW();
    expect(view).toContain('new Set<string>()');
    expect(view).toContain('condModalities');
    expect(view).toContain('condTitle');
    expect(view).not.toContain('Кондиция — 3 системы');
    expect(view).not.toContain('text="Alactic / Lactic / Aerobic"');
  });
});

describe('PRO-7 P2: 5 приёмов на экране', () => {
  it('source-guard: селект meal-count передаёт meals в buildMealSchedule', () => {
    const view = PLANVIEW();
    expect(view).toContain('data-cb="meal-count"');
    expect(view).toContain('const [mealCount, setMealCount] = React.useState<4 | 5>(4);');
    expect(view).toContain('meals: mealCount');
  });
});
