import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { localIsoDate } from '../../../../core/local-date';
import type { WorkoutLog } from '../../../../core/types';
import { buildTrainerReportHtml, SummaryReportActions } from '../SummaryReportActions';

const share = vi.hoisted(() => ({
  copyOrShareText: vi.fn(async (_text: string, _title?: string): Promise<'copied' | 'failed'> => 'copied'),
  saveTextFileApk: vi.fn(async (_name: string, _text: string, _mime?: string): Promise<'saved' | 'failed'> => 'saved'),
  printHtmlApk: vi.fn(async (_html: string, _name: string, _fallback?: string): Promise<'saved' | 'failed'> => 'saved'),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return { ...actual, ...share };
});

function makeWorkout(): WorkoutLog {
  return {
    id: 'w-2026-12-15',
    date: '2026-12-15',
    duration: 60,
    split: 'Верх',
    overallRPE: 8,
    recoveryBefore: 8,
    exercises: [
      {
        id: 'e-2026-12-15-bench',
        date: '2026-12-15',
        exerciseId: 'bench',
        exerciseName: 'Жим <b>&"тест"</b>',
        sets: [{ weight: 80, reps: 8, rir: 2 }],
        totalVolume: 640,
        estimated1RM: 100,
        isCompound: true,
      },
    ],
  };
}

beforeEach(() => {
  share.copyOrShareText.mockClear();
  share.saveTextFileApk.mockClear();
  share.printHtmlApk.mockClear();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('SummaryReportActions — X-07: отчёт тренеру, AI JSON и печать/PDF', () => {
  it('рендерит три кнопки; «Отчёт тренеру» копирует markdown и показывает «Скопировано»', async () => {
    render(<SummaryReportActions workouts={[makeWorkout()]} periodLabel="15.12–21.12" level="Средний" goal="Сила" />);
    expect(screen.getAllByRole('button').length).toBe(3);
    expect(screen.getByRole('button', { name: /Отчёт тренеру/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /AI JSON/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Печать \/ PDF/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Отчёт тренеру/ }));
    await waitFor(() => expect(share.copyOrShareText).toHaveBeenCalledTimes(1));
    const [md, title] = share.copyOrShareText.mock.calls[0];
    expect(title).toBe('Отчёт для тренера');
    expect(md).toContain('# Отчёт по тренировкам для тренера');
    expect(md).toContain('Период: 15.12–21.12');
    expect(md).toContain('Уровень: Средний');
    expect(md).toContain('Цель: Сила');
    expect(md).toContain('Жим <b>&"тест"</b>');
    expect(md).toContain(`Сформировано: ${localIsoDate()}`);
    await waitFor(() => expect(screen.getByRole('button', { name: /Скопировано/ })).toBeInTheDocument());
    expect(share.printHtmlApk).not.toHaveBeenCalled();
  });

  it('«AI JSON» сохраняет training_ai_summary_<дата>.json и показывает статус', async () => {
    render(<SummaryReportActions workouts={[makeWorkout()]} periodLabel="15.12–21.12" />);
    fireEvent.click(screen.getByRole('button', { name: /AI JSON/ }));
    await waitFor(() => expect(share.saveTextFileApk).toHaveBeenCalledTimes(1));
    const [name, text, mime] = share.saveTextFileApk.mock.calls[0];
    expect(name).toBe(`training_ai_summary_${localIsoDate()}.json`);
    expect(mime).toBe('application/json;charset=utf-8');
    const parsed = JSON.parse(text);
    expect(parsed.schema).toBe('he.training.ai-summary');
    expect(parsed.version).toBe(1);
    expect(parsed.period.label).toBe('15.12–21.12');
    expect(parsed.totals.workouts).toBe(1);
    await waitFor(() => expect(screen.getByRole('button', { name: /Сохранено/ })).toBeInTheDocument());
  });

  it('«Печать / PDF» шлёт экранированный HTML в printHtmlApk с именем trainer-report-<дата>.html и md-фолбэком', async () => {
    const { container } = render(
      <SummaryReportActions workouts={[makeWorkout()]} periodLabel="15.12–21.12" level="Средний" goal="Сила" />,
    );
    const printBtn = container.querySelector('[data-action="print"]') as HTMLButtonElement | null;
    expect(printBtn).not.toBeNull();
    fireEvent.click(printBtn!);
    await waitFor(() => expect(share.printHtmlApk).toHaveBeenCalledTimes(1));
    const [html, filename, fallback] = share.printHtmlApk.mock.calls[0];
    const dateISO = localIsoDate();
    expect(filename).toBe(`trainer-report-${dateISO}.html`);
    expect(fallback).toContain('# Отчёт по тренировкам для тренера');
    expect(fallback).toContain('Период: 15.12–21.12');
    expect(fallback).toContain(`Сформировано: ${dateISO}`);

    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<title>Отчёт для тренера — ' + dateISO + '</title>');
    expect(html).toContain('<pre style="white-space:pre-wrap;font:14px/1.5 monospace">');
    expect(html).toContain('Жим &lt;b&gt;&amp;&quot;тест&quot;&lt;/b&gt;');
    expect(html).not.toContain('<b>&"тест"</b>');
    expect(html).not.toContain('<script');
    await waitFor(() => expect(printBtn!.textContent).toContain('💾 Сохранено'));
    expect(share.copyOrShareText).not.toHaveBeenCalled();
    expect(share.saveTextFileApk).not.toHaveBeenCalled();
  });

  it('failed от printHtmlApk и copyOrShareText → честное «⚠ Не удалось» на кнопке', async () => {
    share.printHtmlApk.mockResolvedValueOnce('failed');
    share.copyOrShareText.mockResolvedValueOnce('failed');
    render(<SummaryReportActions workouts={[makeWorkout()]} periodLabel="15.12–21.12" />);
    fireEvent.click(screen.getByRole('button', { name: /Печать \/ PDF/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Не удалось/ })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Отчёт тренеру/ }));
    await waitFor(() => expect(share.copyOrShareText).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getAllByRole('button', { name: /Не удалось/ }).length).toBe(2));
    expect(screen.queryByText(/Сохранено/)).toBeNull();
    expect(screen.queryByText(/Скопировано/)).toBeNull();
  });

  it('без тренировок все кнопки отключены и экспорт не вызывается', () => {
    render(<SummaryReportActions workouts={[]} periodLabel="пусто" />);
    const buttons = screen.getAllByRole('button') as HTMLButtonElement[];
    expect(buttons.length).toBe(3);
    for (const b of buttons) {
      expect(b.disabled).toBe(true);
      fireEvent.click(b);
    }
    expect(share.copyOrShareText).not.toHaveBeenCalled();
    expect(share.saveTextFileApk).not.toHaveBeenCalled();
    expect(share.printHtmlApk).not.toHaveBeenCalled();
  });
});

describe('buildTrainerReportHtml — экранирование', () => {
  it('экранирует HTML-спецсимволы и сохраняет переносы в pre', () => {
    const md = '# Отчёт <script>alert("x")</script>\n- A & B \'цитата\'';
    const html = buildTrainerReportHtml(md, '2026-12-30');
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<pre style="white-space:pre-wrap;font:14px/1.5 monospace">');
    expect(html).toContain('# Отчёт &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    expect(html).toContain('- A &amp; B &#39;цитата&#39;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('<title>Отчёт для тренера — 2026-12-30</title>');
  });
});
