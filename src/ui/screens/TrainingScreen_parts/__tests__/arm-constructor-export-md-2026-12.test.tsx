/**
 * arm-constructor-export-md-2026-12.test.tsx — wave 11 (раунд 2): кнопка
 * `export-md` «📝 Markdown-отчёт» в экспорте конструктора ARM — отчёт тренера
 * (`buildArmCoachReportMd`) через core/apk-share с гейтом `exportBlocked` и
 * `assertArmPlanExportable(viewPlan)`.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';

const share = vi.hoisted(() => ({
  printHtmlApk: vi.fn(async () => 'saved' as const),
  saveTextFileApk: vi.fn(async (): Promise<'saved' | 'failed'> => 'saved'),
  saveCsvApk: vi.fn(async () => 'saved' as const),
  copyOrShareText: vi.fn(async () => 'copied' as const),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, ...share };
});

import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { ARM_MUSCLES } from '../../../../engines/arm/arm-types';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

function makePlan(): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  return finalizeArmPlan(
    buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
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
      weeks: 4,
      workMax,
      ...snapshotExtra,
    },
  };
  localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
  return saved;
}

describe('ARM wave 11: Markdown-отчёт тренера в экспорте', () => {
  it('source-guard: кнопка export-md, отчёт, имя файла, гейт экспорта подключены', () => {
    expect(SRC).toContain('buildArmCoachReportMd');
    expect(SRC).toContain('armCoachReportFileName');
    expect(SRC).toContain('data-arm="export-md"');
    expect(SRC).toContain('buildArmCoachReportMd(viewPlan, { todayIso: localIsoDate() })');
    expect(SRC).toContain('armCoachReportFileName(viewPlan, localIsoDate())');
    expect(SRC).toContain("'text/markdown;charset=utf-8'");
    // Кнопка в общем блоке экспорта с тем же гейтом, что и остальные.
    const i = SRC.indexOf('data-arm="export-md"');
    expect(i).toBeGreaterThan(0);
    expect(SRC.slice(Math.max(0, i - 400), i)).toContain('disabled={exportBlocked}');
    expect(SRC.slice(i, i + 700)).toContain('assertArmPlanExportable(viewPlan)');
  });

  it('клик export-md сохраняет .md-файл с Markdown-отчётом (сводка/недели/дисклеймер)', async () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 60000 });
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));

    const btn = document.querySelector('[data-arm="export-md"]') as HTMLButtonElement | null;
    expect(btn, 'кнопка Markdown-отчёта').not.toBeNull();
    expect(btn!.disabled).toBe(false);

    fireEvent.click(btn!);
    await waitFor(() => expect(share.saveTextFileApk).toHaveBeenCalledTimes(1));
    const args = share.saveTextFileApk.mock.calls[0] as any[];
    expect(String(args[0])).toMatch(/\.md$/);
    expect(String(args[0])).not.toMatch(/\s/);
    expect(args[2]).toBe('text/markdown;charset=utf-8');
    const md = String(args[1]);
    expect(md.startsWith('# ARM-план:')).toBe(true);
    expect(md).toContain('## Сводка');
    expect(md).toContain('## Качество и безопасность');
    expect(md).toContain('## Недели');
    expect(md).toContain('### Неделя 1');
    expect(md).toContain('не медицинская норма');
    await screen.findByText('💾 Сохранено');
  }, 60000);

  it('blocked-план: export-md disabled, клик не вызывает сохранение', async () => {
    const plan = makePlan();
    const muscle = plan.weeks[0]?.sessions?.flatMap((s: any) => s.exercises || [])?.[0]?.muscle || 'wrist_flexors';
    seedSavedPlan(plan, { injuries: [{ muscle, exclude: true }] });
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));

    const btn = document.querySelector('[data-arm="export-md"]') as HTMLButtonElement | null;
    expect(btn, 'кнопка Markdown-отчёта').not.toBeNull();
    expect(btn!.disabled).toBe(true);
    expect(document.body.textContent || '').toContain('Экспорт заблокирован');

    fireEvent.click(btn!);
    await Promise.resolve();
    expect(share.saveTextFileApk).not.toHaveBeenCalled();
  });

  it('сбой сохранения: честный тост «Не удалось», без «Сохранено»', async () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 60000 });
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));

    const btn = document.querySelector('[data-arm="export-md"]') as HTMLButtonElement | null;
    expect(btn, 'кнопка Markdown-отчёта').not.toBeNull();
    expect(btn!.disabled).toBe(false);

    share.saveTextFileApk.mockResolvedValueOnce('failed' as const);
    fireEvent.click(btn!);
    await waitFor(() => expect(share.saveTextFileApk).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      const msg = document.querySelector('[data-arm="msg"]')?.textContent || '';
      expect(msg).toMatch(/Не удалось/);
      expect(msg).not.toMatch(/Сохранено/);
    });
    expect(share.saveTextFileApk).toHaveBeenCalledTimes(1);
  }, 60000);
});
