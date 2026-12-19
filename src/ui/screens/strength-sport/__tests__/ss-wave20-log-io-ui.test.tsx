/**
 * ss-wave20-log-io-ui.test.tsx — UI экспорта/импорта полной истории журнала (волна 20, F-4):
 * кнопки истории (disabled на пустом журнале с title), экспорт CSV/JSON из localStorage[SESSION_LOG_KEY]
 * всего журнала (не только controlled logs), inline-панель импорта JSON, статусы role=status,
 * событие he-ss-session-log-updated, ошибки с сохранением текста, APK/a11y-контракт.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { StrengthLogProgressCard } from '../StrengthLogProgressCard';
import {
  SESSION_LOG_KEY,
  type SSessionSetLog,
} from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

const share = vi.hoisted(() => ({
  printHtmlApk: vi.fn(),
  saveTextFileApk: vi.fn(),
  saveCsvApk: vi.fn(),
  saveBlobApk: vi.fn(),
  copyOrShareText: vi.fn(),
  shareOutcomeLabel: vi.fn((o: string) => (o === 'failed' ? '⚠ Не удалось' : '💾 Сохранено')),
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
    id: 'p-w20-ui',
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
                sets: 1,
                reps: '3',
                workSets: [{ weight: 80, reps: 3, pct: 80 }],
              },
            ],
          },
        ],
      },
    ],
    workMax: { snatch: 100 },
    rationale: [],
    inputSnapshot: { mode: 'weightlifting', goal: 'strength', level: 'intermediate', weeks: 1, daysPerWeek: 1 },
    ...over,
  } as any;
}

function logRow(over: Record<string, any> = {}): SSessionSetLog {
  return {
    id: 'l1',
    planId: 'p-w20-ui',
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
    ts: 1_800_000_000_000,
    ...over,
  } as any;
}

function seedJournal(logs: SSessionSetLog[]) {
  localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
}

function storedJournal(): any[] {
  return JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]');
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

describe('StrengthLogProgressCard: кнопки истории и пустой журнал', () => {
  it('пустой журнал: CSV/JSON истории disabled с title, type=button, ≥44px, aria-label; импорт открывает панель', () => {
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[]} defaultOpen />);
    const csvBtn = container.querySelector('[data-ss="log-progress-history-csv"]') as HTMLButtonElement | null;
    const jsonBtn = container.querySelector('[data-ss="log-progress-history-json"]') as HTMLButtonElement | null;
    const importBtn = container.querySelector('[data-ss="log-progress-import-open"]') as HTMLButtonElement | null;
    expect(csvBtn).toBeTruthy();
    expect(jsonBtn).toBeTruthy();
    expect(importBtn).toBeTruthy();
    for (const btn of [csvBtn!, jsonBtn!]) {
      expect(btn.getAttribute('type')).toBe('button');
      expect(btn.disabled).toBe(true);
      expect(btn.getAttribute('title')).toBe('Журнал пуст — нечего экспортировать');
      expect(btn.getAttribute('aria-label')).toBeTruthy();
      expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    expect(csvBtn!.textContent).toContain('Вся история CSV');
    expect(jsonBtn!.textContent).toContain('Бэкап журнала JSON');
    expect(csvBtn!.getAttribute('aria-label')).toContain('CSV');
    expect(jsonBtn!.getAttribute('aria-label')).toContain('JSON');

    expect(importBtn!.getAttribute('type')).toBe('button');
    expect(importBtn!.disabled).toBe(false);
    expect(importBtn!.getAttribute('aria-expanded')).toBe('false');
    expect(importBtn!.getAttribute('aria-label')).toBeTruthy();
    expect(parseFloat(importBtn!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(importBtn!.textContent).toContain('Импорт журнала JSON');

    expect(container.querySelector('[data-ss="log-progress-import-panel"]')).toBeNull();
    expect(container.querySelector('[data-ss="log-progress-history-status"]')).toBeNull();

    fireEvent.click(csvBtn!);
    fireEvent.click(jsonBtn!);
    expect(share.saveCsvApk).not.toHaveBeenCalled();
    expect(share.saveTextFileApk).not.toHaveBeenCalled();

    fireEvent.click(importBtn!);
    expect(importBtn!.getAttribute('aria-expanded')).toBe('true');
    const panel = container.querySelector('[data-ss="log-progress-import-panel"]') as HTMLElement | null;
    expect(panel).toBeTruthy();
    const textarea = container.querySelector('[data-ss="log-progress-import-text"]') as HTMLTextAreaElement | null;
    expect(textarea).toBeTruthy();
    expect(textarea!.getAttribute('aria-label')).toBe('JSON журнала для импорта');
    expect(parseFloat(textarea!.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    const applyBtn = container.querySelector('[data-ss="log-progress-import-apply"]') as HTMLButtonElement;
    const cancelBtn = container.querySelector('[data-ss="log-progress-import-cancel"]') as HTMLButtonElement;
    expect(applyBtn.getAttribute('type')).toBe('button');
    expect(applyBtn.disabled).toBe(true);
    expect(applyBtn.getAttribute('aria-label')).toBeTruthy();
    expect(parseFloat(applyBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(cancelBtn.getAttribute('type')).toBe('button');
    expect(cancelBtn.getAttribute('aria-label')).toBeTruthy();
    expect(parseFloat(cancelBtn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);

    fireEvent.click(cancelBtn);
    expect(container.querySelector('[data-ss="log-progress-import-panel"]')).toBeNull();
    expect(importBtn!.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('StrengthLogProgressCard: экспорт истории из полного журнала на устройстве', () => {
  it('CSV истории: данные из localStorage[SESSION_LOG_KEY] всех планов (не только logs prop), статус role=status', async () => {
    const first = logRow({ id: 'j1', planId: 'plan-a', date: '2026-12-01' });
    const second = logRow({
      id: 'j2',
      planId: 'plan-b',
      date: '2026-12-02',
      week: 2,
      day: 2,
      sessionTag: 'clean_day',
      exerciseId: 'cleanJerk',
      exerciseName: 'Толчок',
      setIndex: 1,
      ts: 1_800_000_100_000,
    });
    seedJournal([second, first]);
    // controlled logs пуст — экспорт всё равно берёт полный журнал из localStorage
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[]} defaultOpen />);
    const csvBtn = container.querySelector('[data-ss="log-progress-history-csv"]') as HTMLButtonElement;
    const jsonBtn = container.querySelector('[data-ss="log-progress-history-json"]') as HTMLButtonElement;
    expect(csvBtn.disabled).toBe(false);
    expect(jsonBtn.disabled).toBe(false);
    expect(csvBtn.getAttribute('title')).toBeNull();
    expect(jsonBtn.getAttribute('title')).toBeNull();

    share.saveCsvApk.mockResolvedValueOnce('saved');
    fireEvent.click(csvBtn);
    await waitFor(() => {
      expect(container.querySelector('[data-ss="log-progress-history-status"]')?.getAttribute('data-history-ok')).toBe(
        'ok',
      );
    });
    expect(share.saveCsvApk).toHaveBeenCalledTimes(1);
    const [name, csv] = share.saveCsvApk.mock.calls[0];
    expect(name).toBe('strength_session_log_history.csv');
    const csvText = String(csv);
    expect(csvText.split('\n')[0]).toBe(
      'id;planId;date;week;day;sessionTag;exerciseId;exerciseName;setIndex;targetWeightKg;targetReps;actualWeightKg;actualReps;missedReps;made;rpe;note;ts;skipped;occurrence;actualDistanceM;actualTimeSec',
    );
    expect(csvText).toContain('plan-a');
    expect(csvText).toContain('plan-b');
    expect(csvText).toContain('Рывок');
    expect(csvText).toContain('Толчок');
    expect(csvText.indexOf('j1')).toBeLessThan(csvText.indexOf('j2'));
    const status = container.querySelector('[data-ss="log-progress-history-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('CSV истории сохранён');
  });

  it('JSON-бэкап: saveTextFileApk(.json, application/json), статус «Бэкап сохранён»; failed/reject → честный fail', async () => {
    seedJournal([logRow({ id: 'j1' })]);
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[]} defaultOpen />);
    const jsonBtn = container.querySelector('[data-ss="log-progress-history-json"]') as HTMLButtonElement;
    share.saveTextFileApk.mockResolvedValueOnce('saved');
    fireEvent.click(jsonBtn);
    await waitFor(() => {
      expect(container.querySelector('[data-ss="log-progress-history-status"]')?.getAttribute('data-history-ok')).toBe(
        'ok',
      );
    });
    expect(share.saveTextFileApk).toHaveBeenCalledTimes(1);
    const [name, jsonText, mime] = share.saveTextFileApk.mock.calls[0];
    expect(name).toBe('strength_session_log_backup.json');
    expect(mime).toBe('application/json;charset=utf-8');
    const env = JSON.parse(String(jsonText));
    expect(env.version).toBe(1);
    expect(env.kind).toBe('he_ss_session_log_backup');
    expect(env.exportedCount).toBe(1);
    expect(env.logs).toHaveLength(1);
    expect(env.logs[0].id).toBe('j1');
    let status = container.querySelector('[data-ss="log-progress-history-status"]') as HTMLElement;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('Бэкап сохранён');

    share.saveTextFileApk.mockResolvedValueOnce('failed');
    fireEvent.click(jsonBtn);
    await waitFor(() => {
      expect(container.querySelector('[data-ss="log-progress-history-status"]')?.getAttribute('data-history-ok')).toBe(
        'fail',
      );
    });
    status = container.querySelector('[data-ss="log-progress-history-status"]') as HTMLElement;
    expect(status.textContent).toContain('Не удалось сохранить бэкап журнала');

    share.saveTextFileApk.mockRejectedValueOnce(new Error('boom'));
    fireEvent.click(jsonBtn);
    await waitFor(() => expect(share.saveTextFileApk).toHaveBeenCalledTimes(3));
    await new Promise((r) => setTimeout(r, 0));
    status = container.querySelector('[data-ss="log-progress-history-status"]') as HTMLElement;
    expect(status.getAttribute('data-history-ok')).toBe('fail');
    expect(status.textContent).toContain('Не удалось сохранить бэкап журнала');
  });

  it('CSV истории: failed / reject → честный статус «Не удалось сохранить CSV истории»', async () => {
    seedJournal([logRow({ id: 'j1' })]);
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[]} defaultOpen />);
    const csvBtn = container.querySelector('[data-ss="log-progress-history-csv"]') as HTMLButtonElement;
    share.saveCsvApk.mockResolvedValueOnce('failed');
    fireEvent.click(csvBtn);
    await waitFor(() => {
      expect(container.querySelector('[data-ss="log-progress-history-status"]')?.getAttribute('data-history-ok')).toBe(
        'fail',
      );
    });
    let status = container.querySelector('[data-ss="log-progress-history-status"]') as HTMLElement;
    expect(status.textContent).toContain('Не удалось сохранить CSV истории');

    share.saveCsvApk.mockRejectedValueOnce(new Error('boom'));
    fireEvent.click(csvBtn);
    await waitFor(() => expect(share.saveCsvApk).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 0));
    status = container.querySelector('[data-ss="log-progress-history-status"]') as HTMLElement;
    expect(status.getAttribute('data-history-ok')).toBe('fail');
    expect(status.textContent).toContain('Не удалось сохранить CSV истории');
  });
});

describe('StrengthLogProgressCard: импорт журнала JSON', () => {
  it('открыть панель, вставить JSON, применить → запись в localStorage, статус с counts, событие, поле очищено', async () => {
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[]} defaultOpen />);
    const importBtn = container.querySelector('[data-ss="log-progress-import-open"]') as HTMLButtonElement;
    fireEvent.click(importBtn);
    const textarea = container.querySelector('[data-ss="log-progress-import-text"]') as HTMLTextAreaElement;
    const applyBtn = container.querySelector('[data-ss="log-progress-import-apply"]') as HTMLButtonElement;
    expect(applyBtn.disabled).toBe(true);

    const incoming = [
      logRow({ id: 'imp-1' }),
      logRow({
        id: 'imp-2',
        planId: 'p-other',
        date: '2026-12-03',
        week: 2,
        day: 1,
        exerciseId: 'cleanJerk',
        exerciseName: 'Толчок',
        sessionTag: 'clean_day',
        setIndex: 0,
        ts: 1_800_000_200_000,
      }),
    ];
    fireEvent.change(textarea, { target: { value: JSON.stringify(incoming) } });
    expect(applyBtn.disabled).toBe(false);

    const events: string[] = [];
    const onUpdated = () => events.push('updated');
    window.addEventListener('he-ss-session-log-updated', onUpdated);
    try {
      fireEvent.click(applyBtn);
      await waitFor(() => {
        expect(
          container.querySelector('[data-ss="log-progress-history-status"]')?.getAttribute('data-history-ok'),
        ).toBe('ok');
      });
      const status = container.querySelector('[data-ss="log-progress-history-status"]') as HTMLElement;
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.textContent).toContain('Импортировано 2 записи (обновлено 0, пропущено 0)');
      expect(container.querySelector('[data-ss="log-progress-history-warnings"]')).toBeNull();
      expect(events).toEqual(['updated']);
      expect(
        storedJournal()
          .map((x) => x.id)
          .sort(),
      ).toEqual(['imp-1', 'imp-2']);
      expect(container.querySelector('[data-ss="log-progress-import-panel"]')).toBeNull();
      // после успеха тик обновил состояние: кнопка CSV истории стала доступной
      const csvBtn = container.querySelector('[data-ss="log-progress-history-csv"]') as HTMLButtonElement;
      expect(csvBtn.disabled).toBe(false);
    } finally {
      window.removeEventListener('he-ss-session-log-updated', onUpdated);
    }
  });

  it('импорт обновляет существующий слот и честно считает пропущенную невалидную запись с warning', async () => {
    const existing = logRow({ id: 'old-id', planId: 'p1', exerciseId: 'snatch', setIndex: 0 });
    seedJournal([existing]);
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[]} defaultOpen />);
    fireEvent.click(container.querySelector('[data-ss="log-progress-import-open"]') as HTMLButtonElement);
    const textarea = container.querySelector('[data-ss="log-progress-import-text"]') as HTMLTextAreaElement;
    const updated = {
      ...existing,
      id: 'new-id',
      actualWeightKg: 85,
      actualReps: 2,
      missedReps: 1,
      made: false,
    };
    fireEvent.change(textarea, { target: { value: JSON.stringify([updated, { bad: true }]) } });
    const events: string[] = [];
    const onUpdated = () => events.push('updated');
    window.addEventListener('he-ss-session-log-updated', onUpdated);
    try {
      fireEvent.click(container.querySelector('[data-ss="log-progress-import-apply"]') as HTMLButtonElement);
      await waitFor(() => {
        expect(
          container.querySelector('[data-ss="log-progress-history-status"]')?.getAttribute('data-history-ok'),
        ).toBe('ok');
      });
      const status = container.querySelector('[data-ss="log-progress-history-status"]') as HTMLElement;
      expect(status.textContent).toContain('Импортировано 1 запись (обновлено 1, пропущено 1)');
      const warnings = container.querySelector('[data-ss="log-progress-history-warnings"]') as HTMLElement | null;
      expect(warnings).toBeTruthy();
      expect(warnings!.textContent).toContain('запись 2');
      expect(events).toEqual(['updated']);
      const stored = storedJournal();
      expect(stored).toHaveLength(1);
      expect(stored[0].id).toBe('new-id');
      expect(stored[0].actualWeightKg).toBe(85);
      expect(stored[0].made).toBe(false);
    } finally {
      window.removeEventListener('he-ss-session-log-updated', onUpdated);
    }
  });

  it('ошибка парсинга → честный fail-статус с причиной, поле не очищено, журнал не тронут, событие не шлётся', async () => {
    seedJournal([logRow({ id: 'keep-me' })]);
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[]} defaultOpen />);
    fireEvent.click(container.querySelector('[data-ss="log-progress-import-open"]') as HTMLButtonElement);
    const textarea = container.querySelector('[data-ss="log-progress-import-text"]') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '{oops' } });
    const events: string[] = [];
    const onUpdated = () => events.push('updated');
    window.addEventListener('he-ss-session-log-updated', onUpdated);
    try {
      fireEvent.click(container.querySelector('[data-ss="log-progress-import-apply"]') as HTMLButtonElement);
      await waitFor(() => {
        expect(
          container.querySelector('[data-ss="log-progress-history-status"]')?.getAttribute('data-history-ok'),
        ).toBe('fail');
      });
      const status = container.querySelector('[data-ss="log-progress-history-status"]') as HTMLElement;
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.textContent).toContain('Некорректный JSON');
      expect(events).toEqual([]);
      expect(storedJournal().map((x) => x.id)).toEqual(['keep-me']);
      expect(container.querySelector('[data-ss="log-progress-import-panel"]')).toBeTruthy();
      const ta = container.querySelector('[data-ss="log-progress-import-text"]') as HTMLTextAreaElement;
      expect(ta.value).toBe('{oops');
    } finally {
      window.removeEventListener('he-ss-session-log-updated', onUpdated);
    }
  });

  it('отмена/повторное закрытие очищает поле; повторное открытие — пустое поле', () => {
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[]} defaultOpen />);
    const importBtn = container.querySelector('[data-ss="log-progress-import-open"]') as HTMLButtonElement;
    fireEvent.click(importBtn);
    let textarea = container.querySelector('[data-ss="log-progress-import-text"]') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '[{"x":1}]' } });
    expect(textarea.value).toBe('[{"x":1}]');
    fireEvent.click(container.querySelector('[data-ss="log-progress-import-cancel"]') as HTMLButtonElement);
    expect(container.querySelector('[data-ss="log-progress-import-panel"]')).toBeNull();

    fireEvent.click(importBtn);
    textarea = container.querySelector('[data-ss="log-progress-import-text"]') as HTMLTextAreaElement;
    expect(textarea.value).toBe('');

    // повторный клик по кнопке открытия при открытой панели — закрывает и очищает
    fireEvent.change(textarea, { target: { value: 'abc' } });
    fireEvent.click(importBtn);
    expect(container.querySelector('[data-ss="log-progress-import-panel"]')).toBeNull();
    fireEvent.click(importBtn);
    textarea = container.querySelector('[data-ss="log-progress-import-text"]') as HTMLTextAreaElement;
    expect(textarea.value).toBe('');
  });
});

describe('StrengthLogProgressCard: APK / a11y контракт истории', () => {
  it('все кнопки карточки type=button и ≥44px; textarea с aria-label; без select/checkbox', () => {
    seedJournal([logRow({ id: 'j1' })]);
    const { container } = render(<StrengthLogProgressCard plan={planFixture()} logs={[logRow()]} defaultOpen />);
    fireEvent.click(container.querySelector('[data-ss="log-progress-import-open"]') as HTMLButtonElement);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    const controls = Array.from(container.querySelectorAll<HTMLElement>('button, input'));
    expect(controls.length).toBeGreaterThan(0);
    for (const el of controls) {
      expect(parseFloat(el.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      if (el.tagName === 'BUTTON') expect(el.getAttribute('type')).toBe('button');
    }
    for (const sel of [
      'log-progress-history-csv',
      'log-progress-history-json',
      'log-progress-import-open',
      'log-progress-import-apply',
      'log-progress-import-cancel',
    ]) {
      const btn = container.querySelector(`[data-ss="${sel}"]`) as HTMLButtonElement | null;
      expect(btn, sel).toBeTruthy();
      expect(btn!.getAttribute('aria-label'), sel).toBeTruthy();
    }
    const textarea = container.querySelector('[data-ss="log-progress-import-text"]') as HTMLTextAreaElement;
    expect(parseFloat(textarea.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    expect(textarea.getAttribute('aria-label')).toBe('JSON журнала для импорта');
  });

  it('исходники карточки и движка log-io без hostile-API; экспорт/импорт через apk-share-обёртки и событие обновления', () => {
    const cardSrc = readFileSync(resolve(__dirname, '..', 'StrengthLogProgressCard.tsx'), 'utf8');
    const engineSrc = readFileSync(
      resolve(__dirname, '..', '..', '..', '..', 'engines', 'strength-sport', 'strength-sport-log-io.engine.ts'),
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
      expect(src, `${label}: window.confirm`).not.toMatch(/window\.confirm\s*\(/);
      expect(src, `${label}: <select>`).not.toMatch(/<select[\s>]/);
      expect(src, `${label}: checkbox`).not.toMatch(/type=["']checkbox["']/);
    }
    expect(cardSrc).toContain('exportSessionLogCsv');
    expect(cardSrc).toContain('exportSessionLogJson');
    expect(cardSrc).toContain('importSessionLogJson');
    expect(cardSrc).toContain('he-ss-session-log-updated');
    expect(engineSrc).toContain('saveCsvApk');
    expect(engineSrc).toContain('saveTextFileApk');
    expect(engineSrc).toContain('escCsv');
    expect(engineSrc).toContain('sessionTagRu');
  });
});
