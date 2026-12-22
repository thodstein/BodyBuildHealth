/**
 * combat-p1-p2-constructor.test.tsx — UI-слой P1/P2 конструктора единоборств:
 * вариант стиля, объём/прогрессия/разгрузка (pro), MEV-калибровка, пресеты,
 * ПЕД-пикер, недели поездки, JSON экспорт/импорт, пересборка остатка и
 * недельный предпросмотр готовых программ.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import React from 'react';
import { CombatConstructor } from '../CombatConstructor';
import { CbPedPicker } from '../cb-ped-picker';
import { CbTravelWeeks, CbVolumeAdvancedCard } from '../cb-advanced-controls';
import { CbPresetsCard } from '../cb-presets';
import { COMBAT_PRESET_NOTE } from '../../../../engines/combat/combat-presets';
import { buildCombatPlan } from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import { saveCombatPlan } from '../../../../engines/combat/combat-storage';
import { COMBAT_MEV_CALIBRATION_KEY } from '../../../../engines/combat/combat-mev-calibration';

const ROOT = resolve(__dirname, '../../../../..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  cleanup();
});

function go(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

function pickDiscipline(labelRe: RegExp) {
  fireEvent.click(screen.getByRole('button', { name: 'Дисциплина' }));
  const dlg = screen.getByRole('dialog', { name: 'Дисциплина' });
  fireEvent.click(within(dlg).getByRole('button', { name: labelRe }));
}

describe('P1/P2: конструктор — вариант стиля и pro-контролы', () => {
  it('кикбоксинг показывает чипы варианта стиля, смена дисциплины сбрасывает несовместимый вариант', () => {
    render(<CombatConstructor />);
    expect(screen.queryByRole('group', { name: 'Вариант стиля' })).toBeNull();
    pickDiscipline(/Кикбоксинг/);
    const group = screen.getByRole('group', { name: 'Вариант стиля' });
    expect(within(group).getByRole('button', { name: 'Фулл-контакт' })).toBeTruthy();
    expect(within(group).getByRole('button', { name: 'Лайт-контакт' })).toBeTruthy();
    expect(within(group).getByRole('button', { name: 'Пойнт-файтинг' })).toBeTruthy();
    expect(within(group).getByRole('button', { name: 'Муай-тай' })).toBeTruthy();
    fireEvent.click(within(group).getByRole('button', { name: 'Муай-тай' }));
    expect(within(group).getByRole('button', { name: 'Муай-тай' }).getAttribute('aria-pressed')).toBe('true');

    pickDiscipline(/Бокс/);
    expect(screen.queryByRole('group', { name: 'Вариант стиля' })).toBeNull();
    pickDiscipline(/Кикбоксинг/);
    const group2 = screen.getByRole('group', { name: 'Вариант стиля' });
    expect(within(group2).getByRole('button', { name: 'Муай-тай' }).getAttribute('aria-pressed')).toBe('false');
  }, 30000);

  it('режим Про показывает объём, прогрессию и разгрузку; в обычном их нет', () => {
    const { container } = render(<CombatConstructor />);
    expect(container.querySelector('[data-cb="volume-advanced"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Про' }));
    expect(container.querySelector('[data-cb="volume-advanced"]')).toBeTruthy();

    const vol = screen.getByRole('group', { name: 'Объём' });
    for (const label of ['Авто', 'MEV', 'MAV', 'MRV']) {
      expect(within(vol).getByRole('button', { name: label })).toBeTruthy();
    }
    const ramp = screen.getByRole('group', { name: 'Рампа' });
    expect(within(ramp).getByRole('button', { name: 'Линейная' })).toBeTruthy();
    expect(within(ramp).getByRole('button', { name: 'Ступенчатая' })).toBeTruthy();
    const wave = screen.getByRole('group', { name: 'Волна' });
    expect(within(wave).getByRole('button', { name: 'Недельная' })).toBeTruthy();
    expect(within(wave).getByRole('button', { name: '2-нед' })).toBeTruthy();
    const prog = screen.getByRole('group', { name: 'Прогрессия' });
    for (const label of ['Стандарт', 'Двойная', 'Волновая', 'Блочная']) {
      expect(within(prog).getByRole('button', { name: label })).toBeTruthy();
    }
    const deload = screen.getByRole('group', { name: 'Разгрузка' });
    for (const label of ['Стандарт', 'Пампинг', 'Нервная', 'Полный отдых', 'Мини']) {
      expect(within(deload).getByRole('button', { name: label })).toBeTruthy();
    }

    fireEvent.click(within(vol).getByRole('button', { name: 'MRV' }));
    expect(within(vol).getByRole('button', { name: 'MRV' }).getAttribute('aria-pressed')).toBe('true');
    const details = container.querySelector('[data-cb="pro-details"]')!;
    expect(details.textContent).toContain('MRV');
    expect(details.textContent).toContain('Объём');
  }, 30000);

  it('пресеты есть; методический пресет меняет активные чипы объёма/кондиции', () => {
    const { container } = render(<CombatConstructor />);
    expect(container.querySelector('[data-cb="presets"]')).toBeTruthy();
    const methods = screen.getByRole('group', { name: 'Пресеты методик' });
    fireEvent.click(within(methods).getByRole('button', { name: /Минимум времени/ }));

    expect(screen.getByRole('button', { name: 'Кондиция' }).textContent).toContain('Выкл');
    fireEvent.click(screen.getByRole('button', { name: 'Про' }));
    expect(
      within(screen.getByRole('group', { name: 'Объём' }))
        .getByRole('button', { name: 'MEV' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      within(screen.getByRole('group', { name: 'Прогрессия' }))
        .getByRole('button', { name: 'Двойная' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
  }, 30000);

  it('готовые программы: в детали виден недельный предпросмотр', () => {
    const { container } = render(<CombatConstructor />);
    fireEvent.click(container.querySelector('[data-cb="path-ready"]')!);
    const card = container.querySelector('.cb-ready-card') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Подробнее' }));
    const preview = card.querySelector('[data-cb="ready-weeks-preview"]');
    expect(preview).toBeTruthy();
    expect(preview!.textContent).toContain('Н1');
    expect(preview!.textContent).toContain('Недели');
  }, 30000);
});

describe('P1/P2: ПЕД-пикер и недели поездки', () => {
  it('шаг 2: ПЕД-пикер показывает фазу/классы, дозу и блокирует интенсивность при ПКТ', () => {
    render(<CombatConstructor />);
    go('2 Атлет');
    const picker = document.querySelector('[data-cb="ped-picker"]') as HTMLElement;
    expect(picker).toBeTruthy();
    for (const cls of ['ААС', 'ГР', 'Инсулин', 'MGF', 'IGF-1']) {
      expect(within(picker).getByRole('button', { name: cls })).toBeTruthy();
    }
    for (const phase of ['На курсе', 'Круиз', 'ПКТ', 'Вне курса']) {
      expect(within(picker).getByRole('button', { name: phase })).toBeTruthy();
    }
    expect(within(picker).getByRole('button', { name: 'На курсе' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(within(picker).getByRole('button', { name: 'ААС' }));
    const dose = within(picker).getByLabelText('Доза ААС (мг)') as HTMLInputElement;
    expect(dose.style.minHeight).toBe('44px');
    fireEvent.change(dose, { target: { value: '250' } });
    expect((within(picker).getByLabelText('Доза ААС (мг)') as HTMLInputElement).value).toBe('250');

    fireEvent.click(within(picker).getByRole('button', { name: 'ПКТ' }));
    expect(document.body.textContent).toContain('фаза ПКТ/вне курса — интенсивность курса не применяется');
    expect((screen.getByRole('button', { name: 'Лёгкая' }) as HTMLButtonElement).disabled).toBe(true);
  }, 30000);

  it('шаг 2: недели поездки/отеля видны всегда и не зависят от тумблера отеля', () => {
    const { container } = render(<CombatConstructor />);
    go('2 Атлет');
    const before = container.querySelector('[data-cb="travel-weeks"]') as HTMLElement;
    expect(before).toBeTruthy();
    expect(before.textContent).toContain('Недели поездки/отеля');
    expect(before.textContent).toContain('выбранные недели ограничивают отель только ими');
    expect(before.textContent).toContain('пусто + отель = весь план');
    expect(within(before).getByRole('group', { name: 'Недели поездки/отеля' })).toBeTruthy();

    // Выбор недели + включённый тумблер отеля: список остаётся эффективным.
    fireEvent.click(within(before).getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByRole('switch', { name: /Отель/ }));
    const tw = container.querySelector('[data-cb="travel-weeks"]') as HTMLElement;
    expect(tw).toBeTruthy();
    expect(within(tw).getByRole('button', { name: '2' }).getAttribute('aria-pressed')).toBe('true');
  }, 30000);

  it('CbTravelWeeks: мультивыбор недель и подсказка движка', () => {
    const onChange = vi.fn();
    render(<CbTravelWeeks weeks={4} value={[]} onChange={onChange} />);
    const g = screen.getByRole('group', { name: 'Недели поездки/отеля' });
    fireEvent.click(within(g).getByRole('button', { name: '2' }));
    expect(onChange).toHaveBeenCalledWith([2]);
    expect(screen.getByText(/пусто \+ отель = весь план/)).toBeTruthy();
    expect(screen.getByText(/выбранные недели ограничивают отель только ими/)).toBeTruthy();
    expect(screen.getByText(/без списка и без отеля — отель не применяется/)).toBeTruthy();
    cleanup();
    const onChange2 = vi.fn();
    render(<CbTravelWeeks weeks={4} value={[2]} onChange={onChange2} />);
    const g2 = screen.getByRole('group', { name: 'Недели поездки/отеля' });
    fireEvent.click(within(g2).getByRole('button', { name: '2' }));
    expect(onChange2).toHaveBeenCalledWith([]);
  });

  it('CbPedPicker: возраст <18 — предупреждение, disabled-чипы и нет полей доз', () => {
    const { container } = render(
      <CbPedPicker
        classes={['aas']}
        doses={{ aas: 250 }}
        phase="on"
        age={16}
        sex="male"
        onChangeClasses={vi.fn()}
        onChangeDose={vi.fn()}
        onChangePhase={vi.fn()}
      />,
    );
    expect(container.textContent).toContain('PED-контекст недоступен до 18 лет — гейт движка; вопросы — к врачу');
    expect(container.querySelectorAll('input[type="number"]').length).toBe(0);
    expect((screen.getByRole('button', { name: 'ААС' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'На курсе' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('CbPedPicker: <18 с существующим контекстом — кнопка очистки активна и зовёт onClear', () => {
    const onClear = vi.fn();
    render(
      <CbPedPicker
        classes={['aas']}
        doses={{ aas: 250 }}
        phase="on"
        age={16}
        sex="male"
        onChangeClasses={vi.fn()}
        onChangeDose={vi.fn()}
        onChangePhase={vi.fn()}
        onClear={onClear}
      />,
    );
    const btn = screen.getByRole('button', { name: 'Очистить ПЕД-контекст' }) as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.disabled).toBe(false);
    expect(btn.style.minHeight).toBe('44px');
    fireEvent.click(btn);
    expect(onClear).toHaveBeenCalledTimes(1);
    cleanup();

    // Пустой дефолтный контекст — кнопки очистки нет.
    render(
      <CbPedPicker
        classes={[]}
        doses={{}}
        phase="on"
        age={25}
        sex="male"
        onChangeClasses={vi.fn()}
        onChangeDose={vi.fn()}
        onChangePhase={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Очистить ПЕД-контекст' })).toBeNull();
  });

  it('CbPedPicker: женский контекст — предупреждение, дисклеймер, выбор класса', () => {
    const onChangeClasses = vi.fn();
    const { container } = render(
      <CbPedPicker
        classes={[]}
        doses={{}}
        phase="on"
        age={25}
        sex="female"
        onChangeClasses={onChangeClasses}
        onChangeDose={vi.fn()}
        onChangePhase={vi.fn()}
      />,
    );
    expect(container.textContent).toContain(
      'Женский ПЕД-контекст: риски и наблюдение врача; планировщик не назначает схемы',
    );
    expect(container.textContent).toContain('Планировщик не назначает дозы и ПКТ');
    fireEvent.click(screen.getByRole('button', { name: 'ГР' }));
    expect(onChangeClasses).toHaveBeenCalledWith(['gh']);
  });

  it('CbPedPicker: снятие класса сбрасывает дозу, пустая доза показывает честную подсказку', () => {
    const onChangeClasses = vi.fn();
    const onChangeDose = vi.fn();
    render(
      <CbPedPicker
        classes={['aas']}
        doses={{}}
        phase="on"
        age={25}
        sex="male"
        onChangeClasses={onChangeClasses}
        onChangeDose={onChangeDose}
        onChangePhase={vi.fn()}
      />,
    );
    const picker = document.querySelector('[data-cb="ped-picker"]') as HTMLElement;
    expect(picker.textContent).toContain('без дозы класс не влияет на объём — планировщик не подставляет дозу');
    fireEvent.click(within(picker).getByRole('button', { name: 'ААС' }));
    expect(onChangeClasses).toHaveBeenCalledWith([]);
    expect(onChangeDose).toHaveBeenCalledWith('aas', 0);
  });
});

describe('P1/P2: MEV-калибровка и пресеты (прямой рендер)', () => {
  const Harness: React.FC = () => {
    const [cal, setCal] = React.useState<any>(null);
    const [vg, setVg] = React.useState<any>(undefined);
    const [ramp, setRamp] = React.useState<any>('off');
    const [wave, setWave] = React.useState<any>('off');
    const [maxMin, setMaxMin] = React.useState<number | null>(null);
    const [prog, setProg] = React.useState<any>('standard');
    const [deload, setDeload] = React.useState<any>('standard');
    return (
      <CbVolumeAdvancedCard
        volumeGoal={vg}
        setVolumeGoal={setVg}
        volumeRamp={ramp}
        setVolumeRamp={setRamp}
        volumeWave={wave}
        setVolumeWave={setWave}
        maxSessionMinutes={maxMin}
        setMaxSessionMinutes={setMaxMin}
        progressionStrategy={prog}
        setProgressionStrategy={setProg}
        deloadType={deload}
        setDeloadType={setDeload}
        level="intermediate"
        calibration={cal}
        onChangeCalibration={setCal}
      />
    );
  };

  it('пустая история планов → сообщение «нет данных прошлых планов»', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: /Калибровать MEV\/MAV\/MRV по прошлым планам/ }));
    expect(screen.getByText('нет данных прошлых планов')).toBeTruthy();
    expect(localStorage.getItem(COMBAT_MEV_CALIBRATION_KEY)).toBeNull();
  });

  it('с прошлым планом калибровка сохраняется и показывается, «Сбросить» очищает', () => {
    const plan = finalizeCombatPlan(
      buildCombatPlan({
        discipline: 'mma',
        goal: 'power',
        level: 'intermediate',
        weeks: 3,
        daysPerWeek: 3,
        bodyweight: 80,
      } as any),
    );
    saveCombatPlan(plan);
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: /Калибровать MEV\/MAV\/MRV по прошлым планам/ }));
    expect(localStorage.getItem(COMBAT_MEV_CALIBRATION_KEY)).toBeTruthy();
    const summary = document.querySelector('[data-cb="mev-cal-summary"]');
    expect(summary).toBeTruthy();
    expect(summary!.textContent).toContain('MEV/MAV/MRV:');
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить' }));
    expect(localStorage.getItem(COMBAT_MEV_CALIBRATION_KEY)).toBeNull();
    expect(document.querySelector('[data-cb="mev-cal-summary"]')).toBeNull();
  });

  it('CbPresetsCard зовёт onApplyEquipment/onApplyPlate/onApplyMethod и печатает оговорку', () => {
    const onApplyEquipment = vi.fn();
    const onApplyPlate = vi.fn();
    const onApplyMethod = vi.fn();
    const { container } = render(
      <CbPresetsCard onApplyEquipment={onApplyEquipment} onApplyPlate={onApplyPlate} onApplyMethod={onApplyMethod} />,
    );
    expect(container.textContent).toContain(COMBAT_PRESET_NOTE);
    const eqGroup = screen.getByRole('group', { name: 'Пресеты оборудования' });
    const eqBtn = within(eqGroup).getByRole('button', { name: /Дом: гантели/ });
    expect(eqBtn.style.minHeight).toBe('44px');
    fireEvent.click(eqBtn);
    expect(onApplyEquipment).toHaveBeenCalledWith(['dumbbell', 'band']);

    fireEvent.click(
      within(screen.getByRole('group', { name: 'Пресеты плит и инвентаря' })).getByRole('button', {
        name: /Небольшой домашний набор/,
      }),
    );
    expect(onApplyPlate).toHaveBeenCalledTimes(1);
    expect(onApplyPlate.mock.calls[0][0]).toMatchObject({ barWeight: 20 });

    fireEvent.click(
      within(screen.getByRole('group', { name: 'Пресеты методик' })).getByRole('button', {
        name: /Минимум времени/,
      }),
    );
    expect(onApplyMethod).toHaveBeenCalledWith(
      expect.objectContaining({
        conditioningMode: 'off',
        volumeGoal: 'mev',
        maxSessionMinutes: 45,
        progressionStrategy: 'double',
      }),
    );
  });
});

describe('P1/P2: source-guard', () => {
  it('input-литерал: новые поля после ...extra и до overrides, без workMode/planPath', () => {
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    const m = ctor.match(/let input: CombatInput = \{[\s\S]*?\n    \} as any;/);
    expect(m).toBeTruthy();
    const block = m![0];
    const extraPos = block.indexOf('...extra');
    const overridePos = block.indexOf('overrides?.inputs');
    expect(extraPos).toBeGreaterThan(0);
    expect(overridePos).toBeGreaterThan(extraPos);
    for (const key of [
      'styleVariant',
      'volumeGoal',
      'volumeRamp',
      'volumeWave',
      'maxSessionMinutes',
      'progressionStrategy',
      'deloadType',
      'pedPhase',
      'sourceTemplate',
      'peds: activePedClasses',
      'mevCalibration',
      'travelWeeks',
    ]) {
      const pos = block.indexOf(key);
      expect(pos, key).toBeGreaterThan(extraPos);
      expect(pos, key).toBeLessThan(overridePos);
    }
    expect(block).not.toContain('workMode');
    expect(block).not.toContain('planPath');
    expect(ctor).not.toContain('workMode:');
    expect(ctor).not.toContain('planPath:');
  });

  it('экспорт JSON, импорт JSON и пересборка остатка подключены', () => {
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    expect(ctor).toContain('data-cb="plan-json"');
    expect(ctor).toContain('data-cb="plan-json-input"');
    expect(ctor).toContain('data-cb="plan-json-import"');
    expect(ctor).toContain('buildCombatPlanJson(plan)');
    expect(ctor).toContain("saveTextFileApk('combat-plan.json', json");
    expect(ctor).toContain("copyOrShareText(json, 'JSON плана')");
    expect(ctor).toContain('importCombatPlanJson(');
    expect(ctor).toContain("loadCombatPlanIntoEditor(res.plan, '📥 План из JSON загружен')");
    expect(ctor).toContain('onReplanRemainder={handleReplanRemainder}');
    expect(ctor).toContain('onAnnualRefresh={() => {');
    expect(ctor).toContain('setAnnual(loadAnnualCB())');
    expect(ctor).toContain('replanCombatRemainder(plan, {');
    expect(ctor).toContain('startDate: plan.inputSnapshot?.startDate || undefined');
  });

  it('hydrate P1/P2: load/undo восстанавливают новые поля и чистят stale; sourceTemplate в input', () => {
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    const m = ctor.match(/const hydrateP1P2FromPlan = \([\s\S]*?\n  \};/);
    expect(m).toBeTruthy();
    const body = m![0];
    for (const key of [
      'setStyleVariant',
      'setVolumeGoal',
      'setVolumeRamp',
      'setVolumeWave',
      'setMaxSessionMinutes',
      'setProgressionStrategy',
      'setDeloadType',
      'setPedPhase',
      'setPedClasses',
      'setPedDoses',
      'setMevCalibration',
      'setTravelWeeks',
      'setSourceTemplate',
    ]) {
      expect(body, key).toContain(key);
    }
    expect(body).toContain('sanitizeCombatMevCalibration');
    expect(body).toMatch(/getCombatStyleVariant\(snapStyle\)\?\.parent === snapDisc/);
    const loadStart = ctor.indexOf('const loadCombatPlanIntoEditor =');
    const loadEnd = ctor.indexOf('const applyCombatPlan =', loadStart);
    expect(loadStart).toBeGreaterThan(0);
    expect(ctor.slice(loadStart, loadEnd)).toContain('hydrateP1P2FromPlan(p)');
    const undoStart = ctor.indexOf('const undo = () =>');
    const undoEnd = ctor.indexOf('const updateEx =', undoStart);
    expect(undoStart).toBeGreaterThan(0);
    expect(ctor.slice(undoStart, undoEnd)).toContain('hydrateP1P2FromPlan(prev)');
    const bm = ctor.match(/let input: CombatInput = \{[\s\S]*?\n    \} as any;/);
    expect(bm).toBeTruthy();
    const block = bm![0];
    const extraPos = block.indexOf('...extra');
    const tplPos = block.indexOf('...(sourceTemplate ? { sourceTemplate } : {})');
    expect(tplPos).toBeGreaterThan(extraPos);
    expect(tplPos).toBeLessThan(block.indexOf('overrides?.inputs'));
    expect(block).toContain('peds: activePedClasses, pedDoses: activePedDoses');
    expect(block.indexOf('peds: activePedClasses')).toBeGreaterThan(extraPos);
  });

  it('ready one-click чистит stale-поля визарда; syncReadyPatch ставит sourceTemplate', () => {
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    const m = ctor.match(/const buildReadyProgram = async[\s\S]*?\n  \};/);
    expect(m).toBeTruthy();
    const body = m![0];
    for (const key of [
      'styleVariant: undefined',
      'travelWeeks: undefined',
      'volumeGoal: undefined',
      'volumeRamp: undefined',
      'volumeWave: undefined',
      'maxSessionMinutes: undefined',
      'progressionStrategy: undefined',
      'deloadType: undefined',
      'mevCalibration: undefined',
      'pedPhase: undefined',
      'peds: undefined',
      'pedDoses: undefined',
      'courseIntensity: undefined',
      'methodology: undefined',
      'dupMode: undefined',
      'intensityTech: undefined',
      'conditioningMode: undefined',
      'fightStyle: undefined',
      'testWeekEvery: undefined',
      'testWeekResults: undefined',
      'weightCutKg: 0, weightCutProtocol: null',
    ]) {
      expect(body, key).toContain(key);
    }
    const sync = ctor.match(/const syncReadyPatch = \([\s\S]*?\n  \};/);
    expect(sync).toBeTruthy();
    expect(sync![0]).toContain('setSourceTemplate(patch.sourceTemplate ?? null)');
    for (const key of [
      'setWeightCut(0)',
      "setWaterMode('stable')",
      "setSodiumMode('stable')",
      "setCarbMode('stable')",
      'setHeatSessions(false)',
      'setConfirmedManipulation(false)',
    ]) {
      expect(sync![0], key).toContain(key);
    }
    expect(sync![0].lastIndexOf('setSourceTemplate(patch.sourceTemplate ?? null)')).toBeGreaterThan(
      sync![0].indexOf('setWeightCut(0)'),
    );
  });

  it('applyCombatCycle снимает sourceTemplate и несовместимый styleVariant', () => {
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    const at = ctor.indexOf('const applyCombatCycle');
    expect(at).toBeGreaterThan(-1);
    const body = ctor.slice(at, at + 1600);
    expect(body).toContain('setSourceTemplate(null)');
    expect(body).toMatch(/styleVariantsForDiscipline\(tpl\.discipline\)/);
    expect(body).toContain('setStyleVariant(undefined)');
  });

  it('ручная правка программирования снимает sourceTemplate; hydrate ставит его после сеттеров', () => {
    const wizard = read('src/ui/screens/combat/useCombatWizard.ts');
    for (const name of [
      'setDiscipline',
      'setGoal',
      'setLevel',
      'setWeeks',
      'setDays',
      'setPatternId',
      'setPeriodizationModel',
      'setMethodology',
      'setDupMode',
      'setIntensityTech',
      'setConditioningMode',
      'setStyleVariant',
      'setVolumeGoal',
      'setVolumeRamp',
      'setVolumeWave',
      'setMaxSessionMinutes',
      'setProgressionStrategy',
      'setDeloadType',
    ]) {
      const re = new RegExp(
        `const ${name}: typeof ${name}Raw = \\(v\\) => \\{[\\s\\S]*?setSourceTemplate\\(null\\);\\s*\\};`,
      );
      expect(wizard, name).toMatch(re);
    }
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    const hydrate = ctor.match(/const hydrateP1P2FromPlan = \([\s\S]*?\n  \};/);
    expect(hydrate).toBeTruthy();
    expect(hydrate![0].lastIndexOf('setSourceTemplate(')).toBeGreaterThan(hydrate![0].indexOf('setStyleVariant'));
  });

  it('пересборка остатка передаёт текущий патч визарда и честную ошибку завершённого плана', () => {
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    const helperStart = ctor.indexOf('const buildCurrentWizardPatch =');
    const helperEnd = ctor.indexOf('const build = async', helperStart);
    expect(helperStart).toBeGreaterThan(0);
    const helper = ctor.slice(helperStart, helperEnd);
    for (const key of [
      'goal',
      'injuries',
      'mevCalibration',
      'volumeGoal',
      'volumeRamp',
      'volumeWave',
      'styleVariant',
      'maxSessionMinutes',
      'progressionStrategy',
      'deloadType',
      'pedPhase',
      'peds: effectivePeds',
      'pedDoses: effectivePedDoses',
      'equipment',
      'travelWeeks',
      'courseIntensity',
      'sourceTemplate: sourceTemplate ?? undefined',
      'readProfileExtra()',
      'activePedClasses',
    ]) {
      expect(helper, key).toContain(key);
    }
    const replanStart = ctor.indexOf('const handleReplanRemainder =');
    const replanEnd = ctor.indexOf('const syncReadyPatch =', replanStart);
    const replan = ctor.slice(replanStart, replanEnd);
    expect(replan).toContain('patch: buildCurrentWizardPatch()');
    expect(replan).toContain("doMsg('⚠ План уже завершён — пересобирать остаток нечего')");
    expect(replan).toContain('today: todayIso');
  });

  it('блоки года получают новые P1/P2-опции и эффективный PED из пикера', () => {
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    const start = ctor.indexOf('const handleBuildAnnualPlans =');
    const end = ctor.indexOf('const handlePrintAnnualBlock', start);
    expect(start).toBeGreaterThan(0);
    const body = ctor.slice(start, end);
    for (const key of [
      'styleVariant:',
      'volumeGoal:',
      'volumeRamp:',
      'volumeWave:',
      'maxSessionMinutes:',
      'progressionStrategy:',
      'deloadType:',
      'pedPhase:',
      'courseIntensity:',
      'mevCalibration:',
      'travelWeeks:',
    ]) {
      expect(body, key).toContain(key);
    }
    expect(body).toContain('pedClasses.filter((c) => Number(pedDoses[c]) > 0)');
    expect(body).toContain('pedClasses.length ? activePedClasses : extra.peds');
    expect(body).toContain('pedClasses.length ? activePedDoses : extra.pedDoses');
    expect(body).toContain('peds: effectivePeds');
    expect(body).toContain('pedDoses: effectivePedDoses');
  });

  it('конструктор: смена классов чистит висящие дозы, onClear сбрасывает ПЕД-контекст', () => {
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    expect(ctor).toContain('onChangeClasses={handlePedClasses}');
    expect(ctor).toContain('onClear={handlePedClear}');
    const start = ctor.indexOf('const handlePedClasses =');
    const end = ctor.indexOf('const applyMethodPresetPatch', start);
    const body = ctor.slice(start, end);
    expect(body).toContain('setPedClasses(classes)');
    expect(body).toContain('for (const c of classes) if (prev[c] != null) next[c] = prev[c]');
    expect(body).toContain('setPedClasses([])');
    expect(body).toContain('setPedDoses({})');
    expect(body).toContain("setPedPhase('on')");
  });

  it('пересборка остатка: UTC-дни и тост с сохранённой текущей неделей', () => {
    const ctor = read('src/ui/screens/combat/CombatConstructor.tsx');
    const start = ctor.indexOf('const handleReplanRemainder =');
    const end = ctor.indexOf('const syncReadyPatch =', start);
    const body = ctor.slice(start, end);
    expect(body).toContain('Date.UTC(');
    expect(body).not.toContain('Date.parse(');
    expect(body).toContain('(текущая неделя сохранена)');
  });

  it('хук визарда: новые состояния и сеттеры; bodyweight-контракт сохранён', () => {
    const wizard = read('src/ui/screens/combat/useCombatWizard.ts');
    expect(wizard).toContain('const [bodyweight, setBodyweight] = useState(0);');
    for (const key of [
      'styleVariant',
      'volumeGoal',
      'volumeRamp',
      'volumeWave',
      'maxSessionMinutes',
      'progressionStrategy',
      'deloadType',
      'pedClasses',
      'pedDoses',
      'pedPhase',
      'mevCalibration',
      'travelWeeks',
      'sourceTemplate',
    ]) {
      expect(wizard).toContain(key);
    }
    expect(wizard).toContain('setStyleVariant');
    expect(wizard).toContain('setTravelWeeks');
    expect(wizard).toContain('setSourceTemplate');
    expect(wizard).not.toContain('workMode:');
    expect(wizard).not.toContain('planPath:');
  });

  it('новые UI-файлы: без нативных select/checkbox и APK-враждебных API', () => {
    for (const f of ['cb-ped-picker.tsx', 'cb-advanced-controls.tsx', 'cb-presets.tsx']) {
      const s = read(`src/ui/screens/combat/${f}`);
      expect(s, f).not.toMatch(/<select[\s>]/);
      expect(s, f).not.toContain('type="checkbox"');
      expect(s, f).not.toContain("type='checkbox'");
      expect(s, f).not.toContain('window.confirm');
      expect(s, f).not.toContain('a.download');
      expect(s, f).not.toContain('window.open');
      expect(s, f).not.toContain('navigator.clipboard.writeText');
    }
  });
});
