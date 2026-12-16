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
  copyOrShareText: vi.fn(async () => 'copied' as const),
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
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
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
        .getByRole('switch', { name: /RFD speed-блок/ })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(
      within(topSec)
        .getByRole('switch', { name: /Contest-sim/ })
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
    expect(persisted).toContain('planStartWeek: planStartDate || undefined');
    expect(persisted).toContain('competitionDate: proDate || undefined');
  });
});
