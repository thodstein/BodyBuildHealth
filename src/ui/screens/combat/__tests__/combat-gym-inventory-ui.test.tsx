/**
 * combat-gym-inventory-ui.test.tsx — G8: карточка инвентаря в конструкторе.
 *
 * 1) DOM: поля грифа/блинов/гантелей/гирь/резинок сохраняются в localStorage
 *    (парсер «25:1, 20:1»), «Сбросить» снимает ключ; заметка «не медицинская
 *    норма» видна, нативных select нет, tap-target ≥ 44px.
 * 2) Сборка получает `equipmentInventory` (buildCombatPlan замокан обёрткой,
 *    чтобы поймать вход) и снимок плана содержит инвентарь.
 * 3) Source-guard: инвентарь проброшен минимум в 3 места снапа билдера
 *    (финальный проход по плану — отдельный helper), а в конструкторе пишется
 *    в input только при заданном инвентаре.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { CombatConstructor } from '../CombatConstructor';
import { loadCombatPlans, saveCombatPlan } from '../../../../engines/combat/combat-storage';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { buildAnnualATR, saveAnnualCB } from '../../../../engines/combat/combat-annual';
import {
  COMBAT_INVENTORY_KEY,
  loadCombatInventory,
  saveCombatInventory,
} from '../../../../engines/combat/combat-inventory';

const ROOT = resolve(__dirname, '../../../../..');

// Обёртка над реальным билдером: запоминает вход, план остаётся настоящим.
const hoisted = vi.hoisted(() => ({ inputs: [] as any[] }));
vi.mock('../../../../engines/combat/combat-builder.engine', async (importOriginal) => {
  const actual = await importOriginal<Record<string, any>>();
  return {
    ...actual,
    buildCombatPlan: (input: any) => {
      hoisted.inputs.push(input);
      return actual.buildCombatPlan(input);
    },
  };
});

const SAVED = {
  barWeight: 20,
  platePairs: { '25': 1, '20': 1, '15': 1 },
  dbSteps: [10, 12, 14, 16],
  kbWeights: [10, 14, 18, 22],
  bands: [1, 2],
};

beforeEach(() => {
  localStorage.clear();
  hoisted.inputs.length = 0;
});

function go(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

function openSec(re: RegExp) {
  const head = screen.getAllByRole('button', { name: re }).find((b) => b.getAttribute('aria-expanded') != null);
  expect(head).toBeTruthy();
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
}

function openInventory() {
  go('2 Атлет');
  openSec(/Оборудование и ограничения/);
}

function fillInventory() {
  fireEvent.change(screen.getByLabelText('Вес грифа'), { target: { value: '20' } });
  fireEvent.change(screen.getByLabelText('Пары блинов'), { target: { value: '25:1, 20:1, 15:1' } });
  fireEvent.change(screen.getByLabelText('Доступные гантели'), { target: { value: '10, 12, 14, 16' } });
  fireEvent.change(screen.getByLabelText('Гири'), { target: { value: '10, 14, 18, 22' } });
  fireEvent.change(screen.getByLabelText('Резинки'), { target: { value: '1, 2' } });
}

describe('G8: карточка инвентаря зала', () => {
  it('сохранение парсит текст в инвентарь, сброс снимает ключ', () => {
    const { container } = render(<CombatConstructor />);
    openInventory();
    expect(container.querySelector('#cb-gym-inventory')).toBeTruthy();
    expect(screen.getByText(/влияет на шаг веса, не медицинская норма/)).toBeTruthy();
    // нативных селектов в карточке нет; поля/кнопки — native-safe tap target
    expect(container.querySelectorAll('select').length).toBe(0);
    expect((screen.getByLabelText('Вес грифа') as HTMLInputElement).style.minHeight).toBe('44px');
    expect((screen.getByRole('button', { name: 'Сохранить инвентарь' }) as HTMLButtonElement).style.minHeight).toBe(
      '44px',
    );

    fillInventory();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить инвентарь' }));

    expect(JSON.parse(localStorage.getItem(COMBAT_INVENTORY_KEY) || 'null')).toEqual(SAVED);
    expect(loadCombatInventory()).toEqual(SAVED);
    expect(screen.getByText(/Сохранено:/).textContent).toContain('гриф 20 кг');

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить' }));
    expect(localStorage.getItem(COMBAT_INVENTORY_KEY)).toBeNull();
    expect(loadCombatInventory()).toBeNull();
    expect(screen.getByText(/Инвентарь не задан/)).toBeTruthy();
  });

  it('пустые поля не пишут дефолтов: пустой инвентарь = очистка', () => {
    render(<CombatConstructor />);
    openInventory();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить инвентарь' }));
    expect(localStorage.getItem(COMBAT_INVENTORY_KEY)).toBeNull();
    expect(screen.getByText(/Инвентарь не задан/)).toBeTruthy();
  });

  it('сохранённый инвентарь поднимается при открытии конструктора', () => {
    saveCombatInventory(SAVED);
    render(<CombatConstructor />);
    openInventory();
    expect((screen.getByLabelText('Вес грифа') as HTMLInputElement).value).toBe('20');
    expect((screen.getByLabelText('Пары блинов') as HTMLInputElement).value).toBe('25:1, 20:1, 15:1');
    expect((screen.getByLabelText('Доступные гантели') as HTMLInputElement).value).toBe('10, 12, 14, 16');
    expect(screen.getByText(/Сохранено:/).textContent).toContain('гриф 20 кг');
  });

  it('загрузка плана восстанавливает инвентарь из снимка (даже если в localStorage другой)', () => {
    const plan = buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      bodyweight: 80,
      equipmentInventory: SAVED,
    } as any);
    saveCombatPlan(plan);
    saveCombatInventory({ barWeight: 10 });
    saveAnnualCB(buildAnnualATR('mma', 12, null));

    render(<CombatConstructor />);
    go('📤 Экспорт');
    fireEvent.click(screen.getByRole('button', { name: '📂 Загрузить' }));
    openInventory();

    expect((screen.getByLabelText('Вес грифа') as HTMLInputElement).value).toBe('20');
    expect((screen.getByLabelText('Пары блинов') as HTMLInputElement).value).toBe('25:1, 20:1, 15:1');
    expect((screen.getByLabelText('Доступные гантели') as HTMLInputElement).value).toBe('10, 12, 14, 16');
  });

  it('сборка получает equipmentInventory, снимок плана его сохраняет', async () => {
    render(<CombatConstructor />);
    openInventory();
    fillInventory();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить инвентарь' }));

    go('4 Сплит');
    fireEvent.click(screen.getByRole('button', { name: /Собрать PRO-план/ }));
    await screen.findByText('Сводка плана', {}, { timeout: 25000 });

    const input = hoisted.inputs.at(-1);
    expect(input?.equipmentInventory).toEqual(SAVED);
    const plans = loadCombatPlans();
    expect(plans.length).toBeGreaterThan(0);
    expect((plans[0].inputSnapshot as any)?.equipmentInventory).toEqual(SAVED);
  }, 40000);

  it('source-guard: ввод сборки пишется только при заданном инвентаре', () => {
    const SRC = readFileSync(resolve(ROOT, 'src/ui/screens/combat/CombatConstructor.tsx'), 'utf8');
    // только при заданном инвентаре; undefined/пусто — прежний снимок и id
    expect(SRC).toMatch(/\.\.\.\(gymInventory \? \{ equipmentInventory: gymInventory \} : \{\}\)/);
    expect(SRC).toContain('<CbGymInventory value={gymInventory} onChange={setGymInventory} />');
  });
});

describe('G8: source-guard проброса инвентаря в билдер', () => {
  it('3 места снапа билдера получают input.equipmentInventory (финальный проход — отдельно)', () => {
    const SRC = readFileSync(resolve(ROOT, 'src/engines/combat/combat-builder.engine.ts'), 'utf8');
    const hits = SRC.match(/snapCombatWeightToEquipment\([^)]*input\.equipmentInventory\)/g) || [];
    // Финальный проход по плану (бэкоффы/DUP/готовность) — `snapCombatPlanWeights`
    // в финализаторе, поэтому здесь допускаем и больше трёх вызовов.
    expect(hits.length).toBeGreaterThanOrEqual(3);
  });
});
