/**
 * ss-wave18-log-export-ui.test.tsx — кнопки «CSV план vs факт» и «Печать/PDF план vs факт»
 * в карточке «Прогресс по журналу» (волна 18): disabled при пустом журнале, честный статус,
 * выдача через обёртки движка → core/apk-share, гонки (exportSeqRef), APK-контракт.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthLogProgressCard } from '../StrengthLogProgressCard';
import type { SSessionSetLog } from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const share = vi.hoisted(() => ({
  printHtmlApk: vi.fn(),
  saveTextFileApk: vi.fn(),
  saveCsvApk: vi.fn(),
  saveBlobApk: vi.fn(),
  copyOrShareText: vi.fn(),
  shareOutcomeLabel: vi.fn((o: string) =>
    o === 'shared'
      ? '📤 Отправлено'
      : o === 'saved'
        ? '💾 Сохранено'
        : o === 'copied'
          ? '📋 Скопировано'
          : '⚠ Не удалось',
  ),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    printHtmlApk: share.printHtmlApk,
    saveTextFileApk: share.saveTextFileApk,
    saveCsvApk: share.saveCsvApk,
    saveBlobApk: share.saveBlobApk,
    copyOrShareText: share.copyOrShareText,
    shareOutcomeLabel: share.shareOutcomeLabel,
  };
});

function planFixture(over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'p-lp-export-ui',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'pattern-3',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [
          {
            day: 1,
            sessionTag: 'snatch_day',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                sets: 2,
                reps: '3',
                workSets: [
                  { weight: 80, reps: 3, pct: 80 },
                  { weight: 80, reps: 3, pct: 80 },
                ],
              },
            ],
          },
        ],
      },
    ],
    workMax: { snatch: 100 },
    rationale: [],
    inputSnapshot: { mode: 'weightlifting', goal: 'strength', level: 'intermediate', weeks: 1, daysPerWeek: 2 },
    ...over,
  } as any;
}

function logRow(over: Record<string, any> = {}): SSessionSetLog {
  return {
    id: 'l1',
    planId: 'p-lp-export-ui',
    date: '2026-12-01',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    missedReps: 0,
    made: true,
    ts: Date.now() - 2 * 86400000,
    ...over,
  } as any;
}

beforeEach(() => {
  localStorage.clear();
  share.printHtmlApk.mockReset().mockResolvedValue('saved');
  share.saveTextFileApk.mockReset().mockResolvedValue('saved');
  share.saveCsvApk.mockReset().mockResolvedValue('saved');
  share.saveBlobApk.mockReset().mockResolvedValue('saved');
  share.copyOrShareText.mockReset().mockResolvedValue('copied');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('StrengthLogProgressCard: кнопки экспорта «план vs факт»', () => {
  it('пустой журнал: обе кнопки disabled с title-подсказкой, type=button, ≥44px, aria-label; клик не вызывает apk-share', () => {
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[]} defaultOpen />);
    const csvBtn = container.querySelector('[data-ss="log-progress-csv"]') as HTMLButtonElement | null;
    const printBtn = container.querySelector('[data-ss="log-progress-print"]') as HTMLButtonElement | null;
    expect(csvBtn).toBeTruthy();
    expect(printBtn).toBeTruthy();
    for (const btn of [csvBtn!, printBtn!]) {
      expect(btn.getAttribute('type')).toBe('button');
      expect(btn.disabled).toBe(true);
      expect(btn.getAttribute('title')).toBe('Журнал пуст — нет факта для отчёта');
      expect(btn.getAttribute('aria-label')).toBeTruthy();
      expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    expect(csvBtn!.textContent).toContain('CSV план vs факт');
    expect(printBtn!.textContent).toContain('Печать/PDF план vs факт');
    expect(csvBtn!.getAttribute('aria-label')).toContain('CSV');
    expect(printBtn!.getAttribute('aria-label')).toContain('Печать');
    expect(container.querySelector('[data-ss="log-progress-export-status"]')).toBeNull();

    fireEvent.click(csvBtn!);
    fireEvent.click(printBtn!);
    expect(share.saveCsvApk).not.toHaveBeenCalled();
    expect(share.printHtmlApk).not.toHaveBeenCalled();
  });

  it('непустой журнал: кнопки enabled; CSV → saveCsvApk(.csv) и статус «CSV сохранён» (role=status, aria-live=polite)', async () => {
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[logRow()]} defaultOpen />);
    const csvBtn = container.querySelector('[data-ss="log-progress-csv"]') as HTMLButtonElement;
    const printBtn = container.querySelector('[data-ss="log-progress-print"]') as HTMLButtonElement;
    expect(csvBtn.disabled).toBe(false);
    expect(printBtn.disabled).toBe(false);
    expect(csvBtn.getAttribute('title')).toBeNull();
    expect(printBtn.getAttribute('title')).toBeNull();
    expect(csvBtn.getAttribute('type')).toBe('button');
    expect(printBtn.getAttribute('type')).toBe('button');
    expect(csvBtn.getAttribute('aria-label')).toBeTruthy();
    expect(printBtn.getAttribute('aria-label')).toBeTruthy();
    expect(parseFloat(csvBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(parseFloat(printBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);

    share.saveCsvApk.mockResolvedValueOnce('saved');
    fireEvent.click(csvBtn);
    await waitFor(() => {
      const st = container.querySelector('[data-ss="log-progress-export-status"]');
      expect(st?.getAttribute('data-export-ok')).toBe('ok');
    });
    expect(share.saveCsvApk).toHaveBeenCalledTimes(1);
    const [name, csv] = share.saveCsvApk.mock.calls[0];
    expect(name).toBe('strength_weightlifting_1w_plan_vs_fact.csv');
    expect(String(csv)).toContain('Недели');
    expect(String(csv)).toContain('Рывок');
    const status = container.querySelector('[data-ss="log-progress-export-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('CSV сохранён');
  });

  it('CSV: failed / reject → честный статус «Не удалось сохранить CSV»', async () => {
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[logRow()]} defaultOpen />);
    const csvBtn = container.querySelector('[data-ss="log-progress-csv"]') as HTMLButtonElement;
    share.saveCsvApk.mockResolvedValueOnce('failed');
    fireEvent.click(csvBtn);
    await waitFor(() => {
      expect(container.querySelector('[data-ss="log-progress-export-status"]')?.getAttribute('data-export-ok')).toBe(
        'fail',
      );
    });
    expect(container.querySelector('[data-ss="log-progress-export-status"]')?.textContent).toBe(
      'Не удалось сохранить CSV',
    );

    share.saveCsvApk.mockRejectedValueOnce(new Error('boom'));
    fireEvent.click(csvBtn);
    await waitFor(() => expect(share.saveCsvApk).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 0));
    const status = container.querySelector('[data-ss="log-progress-export-status"]') as HTMLElement;
    expect(status.getAttribute('data-export-ok')).toBe('fail');
    expect(status.textContent).toBe('Не удалось сохранить CSV');
  });

  it('Печать: printHtmlApk(html data-print="log-progress", .html, formatLogProgressText) → «Печать открыта»', async () => {
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[logRow()]} defaultOpen />);
    const printBtn = container.querySelector('[data-ss="log-progress-print"]') as HTMLButtonElement;
    share.printHtmlApk.mockResolvedValueOnce('saved');
    fireEvent.click(printBtn);
    await waitFor(() => {
      expect(container.querySelector('[data-ss="log-progress-export-status"]')?.getAttribute('data-export-ok')).toBe(
        'ok',
      );
    });
    expect(share.printHtmlApk).toHaveBeenCalledTimes(1);
    const [html, filename, fallback] = share.printHtmlApk.mock.calls[0];
    expect(String(html)).toContain('data-print="log-progress"');
    expect(filename).toBe('strength_weightlifting_1w_plan_vs_fact.html');
    expect(String(fallback)).toContain('Прогресс по журналу');
    expect(String(fallback)).toContain('Эпли');
    expect(String(fallback)).toContain('не медицинская рекомендация');
    const status = container.querySelector('[data-ss="log-progress-export-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('Печать открыта');
  });

  it('Печать: попап заблокирован → printHtmlApk вернул copied → «Печать не открыта — отчёт скопирован в буфер» (не ошибка)', async () => {
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[logRow()]} defaultOpen />);
    const printBtn = container.querySelector('[data-ss="log-progress-print"]') as HTMLButtonElement;
    share.printHtmlApk.mockResolvedValueOnce('copied');
    fireEvent.click(printBtn);
    await waitFor(() => {
      // copied — не сбой выдачи: data-export-ok=ok, но текст честно не утверждает «Печать открыта».
      expect(container.querySelector('[data-ss="log-progress-export-status"]')?.getAttribute('data-export-ok')).toBe(
        'ok',
      );
    });
    const status = container.querySelector('[data-ss="log-progress-export-status"]') as HTMLElement;
    expect(status.textContent).toBe('Печать не открыта — отчёт скопирован в буфер');
    expect(status.textContent).not.toContain('Печать открыта');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  it('Печать: fallback передан через «Поделиться» (shared) → честный статус, не ошибка и не copied', async () => {
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[logRow()]} defaultOpen />);
    const printBtn = container.querySelector('[data-ss="log-progress-print"]') as HTMLButtonElement;
    share.printHtmlApk.mockResolvedValueOnce('shared');
    fireEvent.click(printBtn);
    await waitFor(() => {
      expect(container.querySelector('[data-ss="log-progress-export-status"]')?.getAttribute('data-export-ok')).toBe(
        'ok',
      );
    });
    const status = container.querySelector('[data-ss="log-progress-export-status"]') as HTMLElement;
    expect(status.textContent).toBe('Печать не открыта — отчёт передан через «Поделиться»');
    expect(status.textContent).not.toContain('Печать открыта');
    expect(status.textContent).not.toContain('скопирован');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  it('Печать: failed / reject → честный статус «Не удалось открыть печать»', async () => {
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[logRow()]} defaultOpen />);
    const printBtn = container.querySelector('[data-ss="log-progress-print"]') as HTMLButtonElement;
    share.printHtmlApk.mockResolvedValueOnce('failed');
    fireEvent.click(printBtn);
    await waitFor(() => {
      expect(container.querySelector('[data-ss="log-progress-export-status"]')?.getAttribute('data-export-ok')).toBe(
        'fail',
      );
    });
    expect(container.querySelector('[data-ss="log-progress-export-status"]')?.textContent).toBe(
      'Не удалось открыть печать',
    );

    share.printHtmlApk.mockRejectedValueOnce(new Error('boom'));
    fireEvent.click(printBtn);
    await waitFor(() => expect(share.printHtmlApk).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 0));
    const status = container.querySelector('[data-ss="log-progress-export-status"]') as HTMLElement;
    expect(status.getAttribute('data-export-ok')).toBe('fail');
    expect(status.textContent).toBe('Не удалось открыть печать');
  });

  it('гонка двух кликов CSV: статус от последнего клика (exportSeqRef)', async () => {
    let resolveFirst: ((v: string) => void) | null = null;
    const first = new Promise<string>((res) => {
      resolveFirst = res;
    });
    share.saveCsvApk.mockImplementationOnce(() => first).mockResolvedValueOnce('saved');
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[logRow()]} defaultOpen />);
    const btn = container.querySelector('[data-ss="log-progress-csv"]') as HTMLButtonElement;
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => {
      expect(container.querySelector('[data-ss="log-progress-export-status"]')?.getAttribute('data-export-ok')).toBe(
        'ok',
      );
    });
    // Устаревший первый клик завершается отказом позже — статус не должен смениться на fail.
    resolveFirst!('failed');
    await new Promise((r) => setTimeout(r, 0));
    const status = container.querySelector('[data-ss="log-progress-export-status"]') as HTMLElement;
    expect(status.getAttribute('data-export-ok')).toBe('ok');
    expect(status.textContent).toBe('CSV сохранён');
    expect(share.saveCsvApk).toHaveBeenCalledTimes(2);
  });
});

describe('StrengthLogProgressCard: APK-контракт новых кнопок и исходников (волна 18)', () => {
  it('исходники карточки и движка без hostile-API; экспорт идёт через apk-share-обёртки', () => {
    const cardSrc = readFileSync(resolve(__dirname, '..', 'StrengthLogProgressCard.tsx'), 'utf8');
    const engineSrc = readFileSync(
      resolve(__dirname, '..', '..', '..', '..', 'engines', 'strength-sport', 'strength-sport-log-export.engine.ts'),
      'utf8',
    );
    for (const [label, src] of [
      ['card', cardSrc],
      ['engine', engineSrc],
    ] as const) {
      expect(src, `${label}: navigator.clipboard`).not.toMatch(/navigator\s*\.\s*clipboard/);
      expect(src, `${label}: a.download`).not.toMatch(/a\.download\s*=/);
      expect(src, `${label}: createObjectURL`).not.toMatch(/URL\.createObjectURL/);
      expect(src, `${label}: window.open`).not.toMatch(/window\.open\s*\(/);
      expect(src, `${label}: window.print`).not.toMatch(/window\.print\s*\(/);
      expect(src, `${label}: <select>`).not.toMatch(/<select[\s>]/);
      expect(src, `${label}: checkbox`).not.toMatch(/type=["']checkbox["']/);
    }
    expect(cardSrc).toContain('exportLogProgressCsv');
    expect(cardSrc).toContain('printLogProgressHtml');
    expect(engineSrc).toContain('printHtmlApk');
    expect(engineSrc).toContain('saveCsvApk');
  });
});
