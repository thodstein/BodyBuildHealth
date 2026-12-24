/**
 * arm-constructor-top-2026-12.test.tsx — верхнеуровневые UI-долги ARM-конструктора:
 *  - APK-безопасные экспорт/печать/копирование через core/apk-share;
 *  - очистка workMax перекрывает значение из профиля;
 *  - restore TOP/матчапа, strictDays, попыток медли, калибровки и боли локтя;
 *  - лабораторный множитель MRV и питание из data-link доходят до сборки;
 *  - отказ удаления чек-ина (сбой хранилища) — честное сообщение, строка остаётся.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';

const share = vi.hoisted(() => ({
  printHtmlApk: vi.fn(async () => 'saved' as const),
  saveTextFileApk: vi.fn(async () => 'saved' as const),
  saveCsvApk: vi.fn(async () => 'saved' as const),
  copyOrShareText: vi.fn(async (..._args: unknown[]) => 'copied' as const),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, ...share };
});

const linkState = vi.hoisted(() => ({
  linked: {
    profile: {} as any,
    labAnalysis: null as any,
  },
}));

vi.mock('../../../../core/data-link', async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, useDataLink: () => linkState.linked };
});

import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { applyArmReturnToLoadCapsToPlan, buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');

beforeEach(() => {
  localStorage.clear();
  linkState.linked = { profile: {}, labAnalysis: null } as any;
  share.printHtmlApk.mockClear();
  share.saveTextFileApk.mockClear();
  share.saveCsvApk.mockClear();
  share.copyOrShareText.mockClear();
});

function openSec(re: RegExp) {
  const head = screen.getAllByRole('button', { name: re }).find((b) => b.getAttribute('aria-expanded') != null);
  expect(head, `секция ${re}`).toBeTruthy();
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
}

async function buildPlan(weeks = 4) {
  fireEvent.click(screen.getByRole('button', { name: '1 Параметры' }));
  fireEvent.change(screen.getByLabelText('Недель'), { target: { value: String(weeks) } });
  fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
  fireEvent.click(screen.getByText('⚡ Собрать план'));
  await screen.findByText(/План собран/, {}, { timeout: 60000 });
}

function savedPlanFromStorage(): any {
  const raw = localStorage.getItem('he_arm_last_plan') || '{}';
  const stored = JSON.parse(raw);
  return stored.plan || stored;
}

describe('ARM constructor: APK-safe экспорт', () => {
  it('источник использует core/apk-share, без window.open / Blob-download / clipboard.writeText', () => {
    expect(SRC).toMatch(/import \{[^}]*printHtmlApk[^}]*\} from '\.\.\/\.\.\/\.\.\/core\/apk-share'/);
    expect(SRC).toContain('saveTextFileApk');
    expect(SRC).toContain('saveCsvApk');
    expect(SRC).toContain('copyOrShareText');
    expect(SRC).not.toMatch(/window\.open\(/);
    expect(SRC).not.toMatch(/URL\.createObjectURL/);
    expect(SRC).not.toMatch(/\.download\s*=/);
    expect(SRC).not.toMatch(/clipboard\.writeText/);
  });

  it('XLSX-экспорт грузится лениво: нет статического импорта, есть dynamic import', () => {
    expect(SRC).not.toContain("from '../../../engines/arm/arm-xlsx-export'");
    expect(SRC).toContain("await import('../../../engines/arm/arm-xlsx-export')");
  });

  it('печать/.ics/.csv/сводка/JSON варианта идут через apk-share и ждут результат', async () => {
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));

    fireEvent.click(screen.getByText('🖨 Печать'));
    await waitFor(() => expect(share.printHtmlApk).toHaveBeenCalledTimes(1));
    const printArgs = share.printHtmlApk.mock.calls[0] as any[];
    expect(String(printArgs[0]).length).toBeGreaterThan(100);
    expect(String(printArgs[1])).toMatch(/^arm-plan-.*\.html$/);
    expect(screen.getByText('💾 Сохранено')).toBeTruthy();

    fireEvent.click(screen.getByText('📅 .ics'));
    await waitFor(() => expect(share.saveTextFileApk).toHaveBeenCalledTimes(1));
    const icsArgs = share.saveTextFileApk.mock.calls[0] as any[];
    expect(icsArgs[0]).toBe('arm-plan.ics');
    expect(String(icsArgs[1])).toContain('BEGIN:VCALENDAR');
    expect(icsArgs[2]).toBe('text/calendar;charset=utf-8');

    fireEvent.click(document.querySelector('[data-arm="export-csv"]') as HTMLElement);
    await waitFor(() => expect(share.saveCsvApk).toHaveBeenCalledTimes(1));
    const csvArgs = share.saveCsvApk.mock.calls[0] as any[];
    expect(csvArgs[0]).toBe('arm-plan.csv');
    expect(typeof csvArgs[1]).toBe('string');

    fireEvent.click(screen.getByText('📋 Копировать сводку'));
    await waitFor(() => expect(share.copyOrShareText).toHaveBeenCalledTimes(1));
    expect(String(share.copyOrShareText.mock.calls[0][0])).toContain('Арм-план');
    await screen.findByText('✅ Сводка скопирована');

    openSec(/Варианты плана/);
    fireEvent.change(screen.getByLabelText('Название варианта'), { target: { value: 'Тест-вариант' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить вариант/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Скачать Тест-вариант JSON' }));
    await waitFor(() => expect(share.saveTextFileApk).toHaveBeenCalledTimes(2));
    const jsonArgs = share.saveTextFileApk.mock.calls[1] as any[];
    expect(String(jsonArgs[0])).toMatch(/^arm-plan-armv-.*\.json$/);
    expect(jsonArgs[2]).toBe('application/json;charset=utf-8');
    expect(JSON.parse(String(jsonArgs[1])).plan.weeks.length).toBeGreaterThan(0);
  }, 60000);
});

describe('ARM constructor: workMax очистка перекрывает профиль', () => {
  it('пустой ввод после правки удаляет ключ из workMax даже если он есть в профиле', async () => {
    linkState.linked = {
      profile: { settings: { training: { workMax: { wrist_flexors: 80 } } } },
      labAnalysis: null,
    } as any;
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/Рабочие максимумы/);
    const input = screen.getByLabelText(/Кисть \(кг\)/) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '90' } });
    expect(input.value).toBe('90');
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');

    await buildPlan(4);
    const plan = savedPlanFromStorage();
    expect(plan.inputSnapshot.workMax.wrist_flexors).toBeUndefined();
  }, 60000);
});

describe('ARM constructor: restore полей формы из inputSnapshot', () => {
  it('TOP/матчап, strictDays, медли, калибровка и боль локтя восстанавливаются', () => {
    const base: any = finalizeArmPlan(
      buildArmPlan({
        discipline: 'armwrestling',
        patternId: 'arm_4_upper_lower',
        level: 'intermediate',
        goal: 'strength',
        technique: 'balanced',
        weeks: 4,
      } as any),
      { level: 'intermediate' },
    );
    const saved = {
      ...base,
      inputSnapshot: {
        ...base.inputSnapshot,
        oppStyle: 'toproll',
        oppHand: 'high',
        weightDeltaKg: 7,
        rfd: true,
        explosivePct: 42,
        gripAuto: true,
        gripPhase: 'peak',
        ladderFrom: 'rolling_thunder',
        ladderValue: 65,
        contestSim: true,
        calPriority: 'A',
        calSeries: 'waf_worlds',
        heavyGripThisWeek: 3,
        hoursSinceHeavyPull: 48,
        previousPlan: { weeks: [{ week: 1, sessions: [] }] },
        strictDays: true,
        medleyId: 'worlds_2026',
        medleyAttempts: [
          { eventIdx: 0, weightKg: 100, success: true },
          { eventIdx: 1, weightKg: 80, success: false },
        ],
        calibration: [{ exercise: 'wrist_curl', weightKg: 42, reps: 7, rir: 1 }],
        elbowPain: 4,
      },
    };
    localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));

    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));

    expect((screen.getByLabelText('Вес калибровки') as HTMLInputElement).value).toBe('42');
    expect((screen.getByLabelText('Повторы калибровки') as HTMLInputElement).value).toBe('7');
    expect((screen.getByLabelText('RIR калибровки') as HTMLInputElement).value).toBe('1');
    expect((screen.getByLabelText(/Боль локтя 0-10/) as HTMLInputElement).value).toBe('4');

    fireEvent.click(screen.getByRole('button', { name: '3 Стол и хват' }));
    const topHead = screen
      .getAllByRole('button', { name: /TOP: матчап/ })
      .find((b) => b.getAttribute('aria-expanded') != null)!;
    const topSec = topHead.closest('.ad-sec') as HTMLElement;
    expect(topSec, 'секция TOP').not.toBeNull();
    expect(within(topSec).getByRole('button', { name: 'Топролл' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(topSec).getByRole('button', { name: 'Верхний' }).getAttribute('aria-pressed')).toBe('true');
    expect((within(topSec).getByLabelText(/Оппонент Δ/) as HTMLInputElement).value).toBe('7');
    expect((within(topSec).getByLabelText(/Тяж\. хвата/) as HTMLInputElement).value).toBe('3');
    expect((within(topSec).getByLabelText(/Часов с тяж/) as HTMLInputElement).value).toBe('48');
    expect(
      within(topSec)
        .getByRole('switch', { name: /RFD-скорость/ })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(
      within(topSec)
        .getByRole('switch', { name: /Симуляция старта/ })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(
      within(topSec)
        .getByRole('switch', { name: /Grip-RPE авто-волна/ })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(
      within(topSec)
        .getByRole('switch', { name: /С прошлого плана/ })
        .getAttribute('aria-checked'),
    ).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    expect(screen.getByRole('switch', { name: /Только точная частота/ }).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByLabelText('Попытка 1 кг') as HTMLInputElement).value).toBe('100');
    expect((screen.getByLabelText('Попытка 2 кг') as HTMLInputElement).value).toBe('80');
    expect(screen.getByLabelText('Попытка 1 удачна').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByLabelText('Попытка 2 удачна').getAttribute('aria-pressed')).toBe('false');
  });
});

describe('ARM constructor: лабораторный множитель и питание из data-link', () => {
  it('labTrainingAdjust и nutrition доходят до inputSnapshot, подсказка честная', async () => {
    linkState.linked = {
      profile: {
        settings: {
          labs: { hematocrit: 55 },
          nutrition: { proteinPerKg: 1.8, calorieSurplus: 350 },
        },
      },
      labAnalysis: {
        liverStress: 70,
        kidneyStress: null,
        inflammation: null,
        hormoneScore: null,
        cardioRisk: null,
      },
    } as any;
    const { container } = render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/На курсе \(PED\)/);
    const adjust = container.querySelector('[data-arm="lab-adjust"]');
    expect(adjust, 'блок лабораторной поправки').not.toBeNull();
    expect(adjust!.textContent).toContain('×0.85');
    expect(adjust!.textContent).toMatch(/Печёночный стресс/);
    expect(adjust!.textContent).toMatch(/Гематокрит/);
    expect(document.body.textContent).toMatch(/Лаб-множитель MRV: ×0\.85/);
    expect(document.body.textContent).not.toContain('пока не передаёт');

    await buildPlan(4);
    const plan = savedPlanFromStorage();
    const snap = plan.inputSnapshot;
    expect(snap.labMrvMultiplier).toBe(0.85);
    expect(Array.isArray(snap.labWarnings)).toBe(true);
    expect(snap.labWarnings).toHaveLength(2);
    expect(snap.labWarnings.join(' ')).toMatch(/Печёночный стресс/);
    expect(snap.labWarnings.join(' ')).toMatch(/Гематокрит/);
    expect(snap.proteinPerKg).toBe(1.8);
    expect(snap.calorieSurplus).toBe(350);
  }, 60000);
});

describe('ARM constructor: удаление чек-ина при отказе хранилища', () => {
  it('показывает честный отказ и не убирает строку', async () => {
    localStorage.setItem('he_arm_consent_v1', '1');
    localStorage.setItem(
      'he_arm_checkins_v1',
      JSON.stringify([{ id: 'armci-1', week: 1, dateIso: '2026-12-01', weightKg: 80, elbowPain010: 5 }]),
    );
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    const removeBtn = screen.getByLabelText('Убрать чек-ин недели 1');
    const origSetItem = localStorage.setItem;
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_arm_checkins_v1') throw new Error('quota');
      return origSetItem.call(localStorage, key, value);
    });
    try {
      fireEvent.click(removeBtn);
      expect(document.body.textContent).toContain('чек-ин не удалён');
      expect(screen.getByLabelText('Убрать чек-ин недели 1')).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  }, 60000);
});

describe('ARM constructor: persisted годовой блок сохраняет даты', () => {
  it('persisted-блок года получает даты старта/соревнований как в превью', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'TrainingScreen_parts', 'ArmAutoConstructor.tsx'),
      'utf8',
    );
    const at = src.lastIndexOf('plan = setAnnualBlockConfig(plan, targetKey, {');
    expect(at).toBeGreaterThan(0);
    const persisted = src.slice(at, at + 4500);
    expect(persisted).toMatch(
      /planStartWeek:\s*isIsoDate\(planStartDate\)\s*\?\s*planStartDate\s*:\s*localIsoDate\(\)/,
    );
    expect(persisted).toContain('competitionDate: proDate || undefined');
  });

  it('source-guard: mixed-перенос сохраняет workMaxExplicit, а auto — для prev/mixed', () => {
    const previewIdx = SRC.indexOf('const configs = (yearBlocks');
    const persistedIdx = SRC.indexOf('plan = setAnnualBlockConfig(plan, targetKey, {');
    expect(previewIdx).toBeGreaterThan(0);
    expect(persistedIdx).toBeGreaterThan(previewIdx);
    const persistEnd = SRC.indexOf('const outcome = buildAnnualPlan', persistedIdx);
    const persisted = SRC.slice(persistedIdx, persistEnd > persistedIdx ? persistEnd : persistedIdx + 8000);
    expect(persisted).toContain("builtRow?.workMaxSource === 'mixed'");
    expect(persisted).toContain('workMaxExplicit:');
    expect(persisted).toContain('workMaxAuto:');
  });
});

describe('ARM constructor: переключатель жёлтой готовности (PRO-7)', () => {
  it('старый снапшот без readinessAutoApply — переключатель включён по умолчанию', () => {
    const base = makeBasePlan();
    localStorage.setItem('he_arm_last_plan', JSON.stringify(base));
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    const sw = screen.getByRole('switch', { name: /Авто-применять жёлтую готовность/ });
    expect(sw.getAttribute('aria-checked')).toBe('true');
  });

  it('on/off влияет на неделю 1, снапшот восстанавливает выключенное состояние', async () => {
    const workMax = { wrist_flexors: 80, pronators: 60, grip_support: 80 };
    linkState.linked = {
      profile: {
        settings: {
          training: { workMax },
          lifestyle: { sleepHours: 5.5 },
        },
      },
      labAnalysis: null,
    } as any;
    const base = makeBasePlan({ workMax });
    localStorage.setItem(
      'he_arm_last_plan',
      JSON.stringify({
        ...base,
        inputSnapshot: { ...base.inputSnapshot, readinessAutoApply: false, workMax },
      }),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    const sw = () => screen.getByRole('switch', { name: /Авто-применять жёлтую готовность/ });
    expect(sw().getAttribute('aria-checked')).toBe('false');

    // Включаем: жёлтая готовность (сон 5.5 ч) режет объём недели 1.
    fireEvent.click(sw());
    expect(sw().getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await waitFor(
      () => {
        const p = savedPlanFromStorage();
        expect(p.inputSnapshot.readinessAutoApply).toBe(true);
        expect(p.readinessAdjustment?.status).toBe('yellow');
        expect(p.readinessAdjustment?.applied).toBe(true);
      },
      { timeout: 60000 },
    );
    const onPlan = savedPlanFromStorage();
    expect(onPlan.inputSnapshot.readinessStatus).toBe('yellow');
    expect(onPlan.readinessAdjustment.volumeMult).toBeLessThan(1);
    expect((onPlan.rationale || []).some((l: string) => l.includes('Готовность жёлтая'))).toBe(true);

    // Выключаем: метадаты/среза недели 1 нет.
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    fireEvent.click(sw());
    expect(sw().getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await waitFor(
      () => {
        const p = savedPlanFromStorage();
        expect(p.inputSnapshot.readinessAutoApply).toBe(false);
        expect(p.readinessAdjustment).toBeUndefined();
      },
      { timeout: 60000 },
    );
    const offPlan = savedPlanFromStorage();
    expect((offPlan.rationale || []).some((l: string) => l.includes('Готовность жёлтая'))).toBe(false);
    const setsWeek = (plan: any, week: number) =>
      (plan.weeks?.[week - 1]?.sessions || []).reduce(
        (a: number, s: any) => a + (s.exercises || []).reduce((x: number, e: any) => x + (e.sets || 0), 0),
        0,
      );
    expect(setsWeek(offPlan, 1)).toBeGreaterThan(setsWeek(onPlan, 1));
    expect(setsWeek(offPlan, 2)).toBe(setsWeek(onPlan, 2));
  }, 90000);
});

function makeBasePlan(inputOverrides: Record<string, any> = {}) {
  return finalizeArmPlan(
    buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      ...inputOverrides,
    } as any),
    { level: 'intermediate' },
  ) as any;
}

function seedSavedPlan(inputOverrides: Record<string, any> = {}) {
  const base = makeBasePlan();
  const saved = {
    ...base,
    inputSnapshot: {
      ...base.inputSnapshot,
      discipline: 'armwrestling',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      gripFocus: 'support',
      daysPerWeek: 5,
      weeks: 4,
      patternId: undefined,
      ...inputOverrides,
    },
  };
  localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
  return saved;
}

describe('ARM constructor: strictDays согласован с показанным списком', () => {
  const firstSplitName = () =>
    (document.querySelector('[data-arm="split-list"] .ad-split-name')?.textContent || '').trim();

  it('strictDays переключает лучший/собираемый сплит на отфильтрованный', async () => {
    seedSavedPlan({ strictDays: false });
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    expect(firstSplitName()).toContain('Rolling 3/1');

    fireEvent.click(screen.getByRole('switch', { name: /Только точная частота/ }));
    expect(firstSplitName()).toContain('Арм 5×/нед — PRO специализация');
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 60000 });
    const plan = savedPlanFromStorage();
    expect(plan.pattern.id).toBe('arm_5_specialized');
    expect(plan.inputSnapshot.strictDays).toBe(true);
    expect(plan.inputSnapshot.patternId).toBe('arm_5_specialized');
  }, 60000);

  it('явный выбор карточки важнее strictDays-лучшего', async () => {
    seedSavedPlan({ strictDays: false });
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText(/Гибрид 4× —/));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 60000 });
    expect(savedPlanFromStorage().pattern.id).toBe('hybrid_4_arm_pl');
  }, 60000);
});

describe('ARM constructor: restore спарринга и ФОР-домена', () => {
  it('спарринг, партнёр Δ и forSpecialization восстанавливаются и пересобираются', async () => {
    seedSavedPlan({
      sparring: { intensityPct: 90, partnerDeltaKg: 5 },
      forMode: true,
      forSpecialization: 'pinch',
    });
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/PRO: старт WAF/);
    expect(screen.getByRole('button', { name: '90% контроль' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText(/Партнёр Δ/) as HTMLInputElement).value).toBe('5');

    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    openSec(/Именной цикл/);
    expect(screen.getByRole('switch', { name: /ФОР-7/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('button', { name: /ФОР-домен: Щипок/ })).toBeTruthy();
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 60000 });
    const snap = savedPlanFromStorage().inputSnapshot;
    expect(snap.sparring).toEqual({ intensityPct: 90, partnerDeltaKg: 5 });
    expect(snap.forMode).toBe(true);
    expect(snap.forSpecialization).toBe('pinch');
  }, 60000);
});

describe('ARM constructor: очищенный workMax переживает reload', () => {
  it('clearedWorkMax в снапшоте и restore не дают профилю воскресить максимум', async () => {
    linkState.linked = {
      profile: { settings: { training: { workMax: { wrist_flexors: 80, pronators: 60 } } } },
      labAnalysis: null,
    } as any;
    const first = render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/Рабочие максимумы/);
    const wrist = screen.getByLabelText(/Кисть \(кг\)/) as HTMLInputElement;
    fireEvent.change(wrist, { target: { value: '80' } });
    fireEvent.change(wrist, { target: { value: '' } });
    await buildPlan(4);
    const plan1 = savedPlanFromStorage();
    expect(plan1.inputSnapshot.workMax.wrist_flexors).toBeUndefined();
    expect(plan1.inputSnapshot.workMax.pronators).toBe(60);
    expect(plan1.inputSnapshot.clearedWorkMax).toContain('wrist_flexors');

    first.unmount();
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/Рабочие максимумы/);
    expect((screen.getByLabelText(/Кисть \(кг\)/) as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText(/Пронация \(кг\)/) as HTMLInputElement).value).toBe('60');
    await buildPlan(4);
    const plan2 = savedPlanFromStorage();
    expect(plan2.inputSnapshot.workMax.wrist_flexors).toBeUndefined();
    expect(plan2.inputSnapshot.workMax.pronators).toBe(60);
    expect(plan2.inputSnapshot.clearedWorkMax).toContain('wrist_flexors');
  }, 60000);

  it('старый снапшот без clearedWorkMax: ключ профиля вне workMax снапшота считается очищенным', () => {
    linkState.linked = {
      profile: { settings: { training: { workMax: { wrist_flexors: 80, pronators: 60 } } } },
      labAnalysis: null,
    } as any;
    const base = makeBasePlan({ workMax: { pronators: 60 } });
    localStorage.setItem(
      'he_arm_last_plan',
      JSON.stringify({ ...base, inputSnapshot: { ...base.inputSnapshot, workMax: { pronators: 60 } } }),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/Рабочие максимумы/);
    expect((screen.getByLabelText(/Кисть \(кг\)/) as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText(/Пронация \(кг\)/) as HTMLInputElement).value).toBe('60');
  });
});

function positiveWeights(plan: any): number[] {
  const out: number[] = [];
  for (const wk of plan?.weeks || []) {
    for (const sess of wk.sessions || []) {
      for (const ex of sess.exercises || []) {
        for (const ws of ex.workSets || []) {
          const w = Number(ws.weight);
          if (Number.isFinite(w) && w > 0) out.push(w);
        }
        for (const wu of ex.warmupSets || []) {
          const load = Number((wu as any).load);
          if (Number.isFinite(load) && load > 0) out.push(load);
        }
      }
    }
  }
  return out;
}

describe('ARM constructor: возврат к нагрузке только по явному вводу дней', () => {
  it('по умолчанию: returnToLoad не уходит в план, веса положительные, нет caps/rationale', async () => {
    linkState.linked = {
      profile: {
        settings: {
          training: { workMax: { wrist_flexors: 80, pronators: 60, grip_support: 80 } },
        },
      },
      labAnalysis: null,
    } as any;
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    const plan = savedPlanFromStorage();
    expect(plan.inputSnapshot.returnToLoad).toBeUndefined();
    expect(plan.returnToLoadApplied).toBeUndefined();
    expect((plan.rationale || []).join(' ')).not.toContain('Возврат к нагрузке');
    expect(positiveWeights(plan).length).toBeGreaterThan(0);
  }, 60000);

  it('«Безболевых дней» включает caps: веса ≤ workMax×maxLoadPct, есть rationale и returnToLoadApplied', async () => {
    linkState.linked = {
      profile: {
        settings: {
          training: { workMax: { wrist_flexors: 80, pronators: 60, grip_support: 80 } },
        },
      },
      labAnalysis: null,
    } as any;
    render(<ArmAutoConstructor />);
    await buildPlan(4);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    const daysInput = document.querySelector("[aria-label='Безболевых дней']") as HTMLInputElement;
    expect(daysInput, 'поле Безболевых дней').not.toBeNull();
    fireEvent.change(daysInput, { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await waitFor(() => expect(savedPlanFromStorage().returnToLoadApplied).toBeTruthy(), { timeout: 60000 });

    const plan = savedPlanFromStorage();
    const rt = plan.inputSnapshot.returnToLoad;
    expect(rt).toBeTruthy();
    expect(Number(rt.maxLoadPct)).toBeGreaterThan(0);
    expect(plan.returnToLoadApplied.applied).toBe(true);
    expect(plan.returnToLoadApplied.maxLoadPct).toBe(rt.maxLoadPct);
    expect((plan.rationale || []).join(' ')).toContain('Возврат к нагрузке');

    const wm = plan.inputSnapshot.workMax || {};
    const capFor = (muscle: string): number | null => {
      const base = Number(wm[muscle]) || 0;
      if (!(base > 0)) return null;
      return Math.floor(((base * Number(rt.maxLoadPct)) / 100) * 2 + 1e-9) / 2;
    };
    let checked = 0;
    for (const wk of plan.weeks || []) {
      for (const sess of wk.sessions || []) {
        for (const ex of sess.exercises || []) {
          if (ex.loadMode === 'bodyweight' || ex.loadMode === 'band') continue;
          const cap = capFor(ex.muscle);
          if (cap == null) continue;
          for (const ws of ex.workSets || []) {
            expect(Number(ws.weight)).toBeLessThanOrEqual(cap + 1e-6);
            checked++;
          }
          for (const wu of ex.warmupSets || []) {
            expect(Number((wu as any).load)).toBeLessThanOrEqual(cap + 1e-6);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect(positiveWeights(plan).length).toBeGreaterThan(0);
  }, 60000);
});

describe('ARM constructor: post-injection caps и годовые поля', () => {
  it('source-guard: caps возврата применяются после инъекций и до refresh', () => {
    const handleIdx = SRC.indexOf('const handleBuild = () => {');
    expect(handleIdx).toBeGreaterThan(0);
    const injectIdx = SRC.indexOf('injectArmliftCorrections(plan', handleIdx);
    const capsIdx = SRC.indexOf('applyArmReturnToLoadCapsToPlan(plan, returnToLoadInput)', handleIdx);
    const clearIdx = SRC.indexOf('const clearedWorkMax = Object.keys(workMaxEdit)', handleIdx);
    expect(injectIdx).toBeGreaterThan(handleIdx);
    expect(capsIdx).toBeGreaterThan(injectIdx);
    expect(clearIdx).toBeGreaterThan(capsIdx);
    expect(SRC).toContain(
      "import {\n  applyArmReturnToLoadCapsToPlan,\n  buildArmPlan,\n  effectiveArmWorkMax,\n} from '../../../engines/arm/arm-builder.engine';",
    );
  });

  it('applyArmReturnToLoadCapsToPlan ограничивает инъецированный тяжёлый вес и длинный холд', () => {
    const plan: any = {
      weeks: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              exercises: [
                {
                  id: 'inj',
                  name: 'Injected heavy',
                  muscle: 'wrist_flexors',
                  loadMode: 'tool',
                  sets: 1,
                  rir: 1,
                  workSets: [{ reps: 6, weight: 200, rir: 1, holdSeconds: 90 }],
                  warmupSets: [{ reps: 10, load: 120 }],
                },
              ],
            },
          ],
        },
      ],
      inputSnapshot: { workMax: { wrist_flexors: 80 } },
    };
    const apply = { phase: 'isometric' as const, allowed: true, maxLoadPct: 25, minRir: 3, maxHoldSeconds: 20 };
    applyArmReturnToLoadCapsToPlan(plan, apply);
    const ex = plan.weeks[0].sessions[0].exercises[0];
    expect(ex.workSets[0].weight).toBe(20);
    expect(ex.workSets[0].rir).toBe(3);
    expect(ex.workSets[0].holdSeconds).toBe(20);
    expect(ex.warmupSets[0].load).toBe(20);
    expect(plan.returnToLoadApplied).toEqual({ ...apply, applied: true });
    // идемпотентность
    applyArmReturnToLoadCapsToPlan(plan, apply);
    expect(ex.workSets[0]).toEqual({ reps: 6, weight: 20, rir: 3, holdSeconds: 20 });
  });

  it('годовые превью и persisted-конфиг несут sparring/forMode/forSpecialization', () => {
    const previewIdx = SRC.indexOf('const configs = (yearBlocks');
    const persistedIdx = SRC.indexOf('plan = setAnnualBlockConfig(plan, targetKey, {');
    expect(previewIdx).toBeGreaterThan(0);
    expect(persistedIdx).toBeGreaterThan(previewIdx);
    const persistEnd = SRC.indexOf('const outcome = buildAnnualPlan', persistedIdx);
    const preview = SRC.slice(previewIdx, persistedIdx);
    const persisted = SRC.slice(persistedIdx, persistEnd > persistedIdx ? persistEnd : persistedIdx + 6000);
    for (const chunk of [preview, persisted]) {
      expect(chunk).toContain("proSpar === 'off'");
      expect(chunk).toContain('intensityPct: Number(proSpar)');
      expect(chunk).toContain('forMode: cycFor || undefined');
      expect(chunk).toContain('forSpecialization: cycFor ? (cycForSpec as any) : undefined');
      expect(chunk).toContain('readinessAutoApply');
      expect(chunk).toContain('mevFloorZeroMuscles:');
      expect(chunk).toContain('returnToLoadDays: hasReturnToLoadInput ? proClearDaysNum : undefined');
      expect(chunk).toContain('returnToLoadPain:');
    }
  });
});

describe('ARM constructor: возврат к нагрузке — restore из варианта', () => {
  it('returnToLoadDays/returnToLoadPain из снапшота варианта восстанавливаются и caps применяются', async () => {
    const workMax = { wrist_flexors: 80, pronators: 60, grip_support: 80 };
    linkState.linked = {
      profile: { settings: { training: { workMax } } },
      labAnalysis: null,
    } as any;
    const base = makeBasePlan({ workMax });
    const saved: any = {
      ...base,
      inputSnapshot: { ...base.inputSnapshot, returnToLoadDays: 10, returnToLoadPain: 4 },
    };
    localStorage.setItem(
      'he_arm_plan_variants',
      JSON.stringify([{ id: 'armv-rtl', name: 'С болью', dateIso: new Date().toISOString(), plan: saved }]),
    );
    localStorage.setItem('he_arm_last_plan', JSON.stringify(makeBasePlan({ workMax })));
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    openSec(/Варианты плана/);
    fireEvent.click(screen.getByLabelText('Загрузить С болью'));
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    expect((screen.getByLabelText('Безболевых дней') as HTMLInputElement).value).toBe('10');
    expect((screen.getByLabelText('Боль локоть') as HTMLInputElement).value).toBe('4');
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await waitFor(() => expect(savedPlanFromStorage().returnToLoadApplied).toBeTruthy(), { timeout: 60000 });
    const plan = savedPlanFromStorage();
    expect(plan.inputSnapshot.returnToLoadDays).toBe(10);
    expect(plan.inputSnapshot.returnToLoadPain).toBe(4);
    expect(plan.inputSnapshot.returnToLoad).toBeTruthy();
    expect(plan.returnToLoadApplied.applied).toBe(true);
  }, 90000);
});

describe('ARM constructor: MEV-floor для 0-сетовых мышц', () => {
  it('опт-ин чипы выбираются и доезжают до inputSnapshot', async () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    const sec = document.querySelector('[data-arm="mev-zero-muscles"]') as HTMLElement;
    expect(sec).not.toBeNull();
    expect(sec.textContent).toContain('MEV-floor для мышц с 0 сетов (экспериментально, практика)');
    fireEvent.click(sec.querySelector('button.ad-sec-head') as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'MEV-floor: Локтевые девиаторы' }));
    expect(screen.getByRole('button', { name: 'MEV-floor: Локтевые девиаторы' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    await buildPlan(4);
    const plan = savedPlanFromStorage();
    expect(plan.inputSnapshot.mevFloorZeroMuscles).toEqual(['ulnar_deviators']);
  }, 60000);
});
