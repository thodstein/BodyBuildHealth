/**
 * arm-constructor-wave8-2026-12.test.tsx — wave 8 (ARM-конструктор):
 *  - карточка ARM-PED-методики (off-label; практика/эвристика) в шаге PED:
 *    секции + rationale, warning по неизвестному PED, disclaimer;
 *  - импорт JSON-плана (`data-arm="import-json"`): exported payload и сырой план,
 *    честные ошибки на битый JSON и пустой weeks[].
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { ARM_MUSCLES } from '../../../../engines/arm/arm-types';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');

beforeEach(() => {
  localStorage.clear();
});

function makePlan(weeks = 4, patternId = 'arm_4_upper_lower'): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  return finalizeArmPlan(
    buildArmPlan({
      discipline: 'armwrestling',
      patternId,
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks,
      workMax,
    } as any),
    { level: 'intermediate' },
  ) as any;
}

function seedSavedPlan(plan: any, snapshotExtra: Record<string, any> = {}): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  const saved = {
    ...plan,
    inputSnapshot: {
      ...plan.inputSnapshot,
      discipline: 'armwrestling',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: plan.weeks.length,
      workMax,
      ...snapshotExtra,
    },
  };
  localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
  return saved;
}

function openSec(re: RegExp) {
  const head = screen.getAllByRole('button', { name: re }).find((b) => b.getAttribute('aria-expanded') != null);
  expect(head, `секция ${re}`).toBeTruthy();
  if (head && head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
}

function planImportInput(): HTMLInputElement {
  const el = document.querySelector('input[aria-label="Импорт плана JSON"]') as HTMLInputElement | null;
  expect(el, 'скрытый input импорта JSON').not.toBeNull();
  return el!;
}

function makeJsonFile(content: string, name = 'arm-plan.json'): File {
  return new File([content], name, { type: 'application/json' });
}

describe('ARM wave 8: source-guard', () => {
  it('PED-методика и импорт JSON подключены в конструкторе', () => {
    expect(SRC).toContain("from '../../../engines/arm/arm-ped-methodology'");
    expect(SRC).toContain('recommendArmPedMethodology(');
    expect(SRC).toContain('ARM_PED_HONESTY_DISCLAIMER');
    expect(SRC).toContain('data-arm="ped-methodology"');
    expect(SRC).toContain('data-arm="ped-meth-rationale"');
    expect(SRC).toContain('data-arm="ped-meth-warnings"');
    expect(SRC).toContain('data-arm="ped-meth-disclaimer"');
    expect(SRC).toContain('data-arm="import-json"');
    expect(SRC).toContain('📥 Импорт JSON плана');
    expect(SRC).toContain('accept="application/json,.json"');
    expect(SRC).toContain("aria-label={armL('Импорт плана JSON')}");
    expect(SRC).toContain('persistArmPlan(next)');
    expect(SRC).toContain('Не удалось прочитать JSON');
    expect(SRC).toContain('В файле нет плана');
    expect(SRC).toContain('Не удалось прочитать план: недели/сессии повреждены');
    expect(SRC).toContain('Файл слишком большой');
    // Легаси-тексты PED-секции сохранены.
    expect(SRC).toContain('TendonCap 1.2×');
  });
});

describe('ARM wave 8: PED-методика в конструкторе', () => {
  it('showPed + доза → секции, rationale, disclaimer и числа ARM-билдера (1.5/1.7)', () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/На курсе \(PED\)/);
    fireEvent.click(screen.getByRole('switch', { name: /На курсе \(PED\)/ }));

    const doseInput = screen.getByLabelText('Тест энантат мг/нед') as HTMLInputElement;
    fireEvent.change(doseInput, { target: { value: '500' } });

    const card = document.querySelector('[data-arm="ped-methodology"]') as HTMLElement | null;
    expect(card, 'карточка PED-методики').not.toBeNull();
    expect(card!.querySelectorAll('[data-arm="ped-meth-rationale"]').length).toBe(6);
    expect(card!.textContent || '').toContain('Сухожилия и связки на курсе');
    expect(card!.textContent || '').toContain('Объём и MRV');
    expect(card!.textContent || '').toContain('Безопасность и антидопинг');
    expect(card!.textContent || '').toContain('1.5');
    expect(card!.textContent || '').toContain('1.7');
    expect(card!.textContent || '').toMatch(/MRV ×1\.\d\d/);
    expect(card!.textContent || '').toContain('arm-builder.engine.ts:865-909');

    const disclaimer = card!.querySelector('[data-arm="ped-meth-disclaimer"]') as HTMLElement | null;
    expect(disclaimer, 'disclaimer PED-методики').not.toBeNull();
    expect(disclaimer!.textContent || '').toContain('off-label');
    expect(disclaimer!.textContent || '').toContain('не медицинская рекомендация');
    expect(disclaimer!.textContent || '').toContain('WAF anti-doping');
    expect(disclaimer!.textContent || '').toContain('WADA/WAF');
    expect(disclaimer!.textContent || '').toContain('врача/эндокринолога');

    // Чистый распознанный PED без флагов — без warning-баннера.
    expect(card!.querySelector('[data-arm="ped-meth-warnings"]')).toBeNull();
  });

  it('неизвестный PED из сохранённого снапшота → warning, disclaimer на месте', () => {
    const plan = makePlan(4);
    seedSavedPlan(plan, {
      pedDoses: { mystery_pep_x: 50 },
      courseIntensity: 'moderate',
    });
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '2 Атлет' }));
    openSec(/На курсе \(PED\)/);

    const card = document.querySelector('[data-arm="ped-methodology"]') as HTMLElement | null;
    expect(card, 'карточка PED-методики').not.toBeNull();
    const warnings = card!.querySelector('[data-arm="ped-meth-warnings"]') as HTMLElement | null;
    expect(warnings, 'warning неизвестного PED').not.toBeNull();
    expect(warnings!.textContent || '').toContain('mystery_pep_x');
    expect(warnings!.textContent || '').toContain('не распознан');
    expect(card!.querySelectorAll('[data-arm="ped-meth-rationale"]').length).toBe(0);
    expect(card!.querySelector('[data-arm="ped-meth-disclaimer"]')?.textContent || '').toContain('off-label');
  });
});

describe('ARM wave 8: импорт JSON-плана', () => {
  it('exported payload { version, exportedAt, plan } применяет план, сохраняет и открывает шаг «План»', async () => {
    seedSavedPlan(makePlan(4));
    const imported = makePlan(6, 'arm_5_specialized');
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));

    const btn = document.querySelector('[data-arm="import-json"]') as HTMLButtonElement | null;
    expect(btn, 'кнопка импорта JSON').not.toBeNull();
    expect(btn!.textContent || '').toContain('📥 Импорт JSON плана');
    expect(btn!.disabled).toBe(false);

    const input = planImportInput();
    expect(input.accept).toBe('application/json,.json');
    fireEvent.change(input, {
      target: {
        files: [
          makeJsonFile(
            JSON.stringify({ version: 1, exportedAt: '2026-12-01T00:00:00.000Z', plan: imported }),
            'arm-plan-import.json',
          ),
        ],
      },
    });

    await screen.findByText(/Импортировано: .* · 6 нед/);
    const stored = JSON.parse(localStorage.getItem('he_arm_last_plan') || '{}');
    const storedPlan = stored.plan || stored;
    expect(storedPlan.weeks.length).toBe(6);
    expect(storedPlan.pattern.id).toBe(imported.pattern.id);
    expect(JSON.parse(localStorage.getItem('he_arm_plan_saved') || '{}').weeks.length).toBe(6);
    expect(document.querySelectorAll('[data-arm="week-pills"] button').length).toBe(6);
  }, 30000);

  it('сырой план { weeks, pattern } без сохранённого плана импортируется с пустого шага экспорта', async () => {
    const rawPlan = makePlan(5, 'arm_3_full');
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));

    expect(document.querySelector('[data-arm="import-json"]')).not.toBeNull();
    fireEvent.change(planImportInput(), {
      target: { files: [makeJsonFile(JSON.stringify(rawPlan), 'raw-plan.json')] },
    });

    await screen.findByText(/Импортировано: .* · 5 нед/);
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('he_arm_last_plan') || '{}');
      const storedPlan = stored.plan || stored;
      expect(storedPlan.weeks.length).toBe(5);
      expect(storedPlan.pattern.id).toBe(rawPlan.pattern.id);
    });
    expect(document.querySelectorAll('[data-arm="week-pills"] button').length).toBe(5);
  }, 30000);

  it('битый JSON → честная ошибка, план в хранилище не меняется', async () => {
    const saved = seedSavedPlan(makePlan(4));
    const before = localStorage.getItem('he_arm_last_plan');
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));

    fireEvent.change(planImportInput(), {
      target: { files: [makeJsonFile('{oops', 'bad.json')] },
    });
    await screen.findByText(/Не удалось прочитать JSON/);
    expect(localStorage.getItem('he_arm_last_plan')).toBe(before);
    expect(saved.weeks.length).toBe(4);
    expect(document.querySelector('[data-arm="week-pills"]')).toBeNull();
  }, 30000);

  it('{ weeks: [] } отклоняется как «нет плана», хранилище не тронуто', async () => {
    seedSavedPlan(makePlan(4));
    const before = localStorage.getItem('he_arm_last_plan');
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));

    fireEvent.change(planImportInput(), {
      target: { files: [makeJsonFile(JSON.stringify({ weeks: [] }), 'empty.json')] },
    });
    await screen.findByText(/В файле нет плана/);
    expect(localStorage.getItem('he_arm_last_plan')).toBe(before);
    expect(document.querySelector('[data-arm="week-pills"]')).toBeNull();
  }, 30000);

  async function expectImportRejected(raw: string, re: RegExp, name = 'bad-plan.json') {
    seedSavedPlan(makePlan(4));
    const before = localStorage.getItem('he_arm_last_plan');
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    fireEvent.change(planImportInput(), {
      target: { files: [makeJsonFile(raw, name)] },
    });
    await screen.findByText(re);
    expect(localStorage.getItem('he_arm_last_plan')).toBe(before);
    expect(document.querySelector('[data-arm="week-pills"]')).toBeNull();
  }

  it.each(['[]', 'null', '42'])(
    'не-объект JSON %s отклоняется как «нет плана», хранилище не тронуто',
    async (raw) => {
      await expectImportRejected(raw, /В файле нет плана/);
    },
    30000,
  );

  it('план без pattern отклоняется как «нет плана» (и pattern-массив тоже)', async () => {
    await expectImportRejected(
      JSON.stringify({ weeks: [{ week: 1, sessions: [] }] }),
      /В файле нет плана/,
      'no-pattern.json',
    );
  });

  it('{ pattern: [], weeks: [...] } отклоняется как «нет плана»', async () => {
    await expectImportRejected(
      JSON.stringify({ pattern: [], weeks: [{ week: 1, sessions: [] }] }),
      /В файле нет плана/,
      'array-pattern.json',
    );
  });

  it('{ pattern: {}, weeks: [null] } отклоняется как повреждённые недели, хранилище не тронуто', async () => {
    await expectImportRejected(
      JSON.stringify({ pattern: {}, weeks: [null] }),
      /Не удалось прочитать план: недели\/сессии повреждены/,
      'null-week.json',
    );
  });

  it('неделя с sessions: null отклоняется как повреждённые сессии (битый план не роняет шаг «План»)', async () => {
    await expectImportRejected(
      JSON.stringify({ pattern: { id: 'x' }, weeks: [{ week: 1, sessions: null }] }),
      /Не удалось прочитать план: недели\/сессии повреждены/,
      'null-sessions.json',
    );
  });

  it('сессия без массива exercises отклоняется как повреждённые сессии', async () => {
    await expectImportRejected(
      JSON.stringify({ pattern: { id: 'x' }, weeks: [{ week: 1, sessions: [{ exercises: null }] }] }),
      /Не удалось прочитать план: недели\/сессии повреждены/,
      'null-exercises.json',
    );
  });

  it('файл больше 2 МБ отклоняется до JSON.parse, хранилище не тронуто', async () => {
    seedSavedPlan(makePlan(4));
    const before = localStorage.getItem('he_arm_last_plan');
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    fireEvent.change(planImportInput(), {
      target: { files: [makeJsonFile(' '.repeat(2 * 1024 * 1024 + 32), 'huge.json')] },
    });
    await screen.findByText(/Файл слишком большой/);
    expect(localStorage.getItem('he_arm_last_plan')).toBe(before);
    expect(document.querySelector('[data-arm="week-pills"]')).toBeNull();
    expect(screen.queryByText(/Не удалось прочитать JSON/)).toBeNull();
  }, 30000);
});

describe('ARM wave 8: WAF-карточка старта — мульти-зачёт (1.4.7)', () => {
  it('Senior (30 лет) — без пометки; Masters 45 — показывает ограничение мульти-зачёта', () => {
    const { container } = render(<ArmAutoConstructor />);
    const pill = container.querySelector('.ad-step[aria-label*="Атлет"]') as HTMLElement | null;
    expect(pill, 'нет пилюли шага «Атлет»').toBeTruthy();
    fireEvent.click(pill!);
    fireEvent.change(screen.getByPlaceholderText('84'), { target: { value: '80' } });
    fireEvent.change(screen.getByPlaceholderText('30'), { target: { value: '30' } });
    expect(document.querySelector('[data-arm="waf-multi-entry"]')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('30'), { target: { value: '45' } });
    const note = document.querySelector('[data-arm="waf-multi-entry"]') as HTMLElement | null;
    expect(note, 'waf-multi-entry для Masters 40+').not.toBeNull();
    expect(note!.textContent || '').toMatch(/только свой возрастной зачёт или Seniors/i);
  });
});
