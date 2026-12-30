import { describe, expect, it, afterEach, beforeEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { localIsoDate } from '../../../../core/local-date';

const share = vi.hoisted(() => ({
  saveBlobApk: vi.fn(async (_name: string, _blob: Blob): Promise<'saved' | 'failed'> => 'saved'),
  saveTextFileApk: vi.fn(async (_name: string, _text: string, _mime?: string): Promise<'saved' | 'failed'> => 'saved'),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return { ...actual, ...share };
});

import { StrengthAnalysisHub } from '../StrengthAnalysisHub';
import { RelStrengthTab } from '../RelStrengthTab';
import { PlNormsCalcTab } from '../PlNormsCalcTab';
import { StrengthAnalyticsCard } from '../StrengthAnalyticsCard';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  share.saveBlobApk.mockClear();
  share.saveTextFileApk.mockClear();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function clickPill(container: HTMLElement, label: string) {
  const btn = Array.from(container.querySelectorAll('button')).find((b) => (b.textContent || '').includes(label));
  expect(btn, `пилюля «${label}»`).toBeTruthy();
  fireEvent.click(btn!);
}

describe('StrengthAnalysisHub: 5 входов → 5 мод', () => {
  it('пилюли переключают все 5 корней без сброса хаба', () => {
    const { container } = render(<StrengthAnalysisHub />);
    expect(container.querySelector('.train-onerm'), 'дефолт 1RM').not.toBeNull();
    clickPill(container, 'VBT');
    expect(container.querySelector('.train-vbt'), 'VBT').not.toBeNull();
    clickPill(container, 'Отн. сила');
    expect(container.querySelector('.train-relstr'), 'relstrength').not.toBeNull();
    clickPill(container, 'Нормативы');
    expect(container.querySelector('.train-plnorms'), 'norms').not.toBeNull();
    clickPill(container, 'Аналитика');
    expect(container.querySelector('.train-strengthanalytics'), 'analytics').not.toBeNull();
    // снапшот пережил переключения (тотал виден в шапке)
    expect(container.textContent).toContain('кг');
  });
  it('ряд выдачи: CSV/JSON/ICS/блины на месте', () => {
    const { container } = render(<StrengthAnalysisHub />);
    const t = container.textContent || '';
    expect(t).toContain('e1RM-история (CSV)');
    expect(t).toContain('JSON тренеру');
    expect(t).toContain('Прикидка (.ics)');
    expect(t).toContain('Раскладка блинов');
  });
});

describe('StrengthAnalysisHub — L-S2 прогноз нормативов и L-S1 доп. лифты', () => {
  it('в «Аналитике» смонтирован прогноз: без данных — «Нет данных для прогноза»', () => {
    render(<StrengthAnalysisHub initialMode="analytics" />);
    expect(screen.getByRole('heading', { level: 2, name: 'Прогноз достижения нормативов' })).not.toBeNull();
    expect(screen.getByText('Нет данных для прогноза')).not.toBeNull();
    expect(document.querySelector('.train-stdforecast')).toBeNull();
  });

  it('с сессиями дневника показывает прогноз StandardForecastCard и доп. лифты из истории', () => {
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        {
          sessionId: 's1',
          date: '2026-01-01',
          startTime: '10:00',
          endTime: '11:00',
          durationMin: 60,
          focus: 'A',
          totalVolume: 0,
          totalSets: 0,
          totalReps: 0,
          avgIntensity: 8,
          prCount: 0,
          notes: '',
          mesocycleWeek: 1,
          exercises: [
            {
              exerciseId: 'squat',
              exerciseName: 'Приседания со штангой',
              pattern: 'squat',
              muscleGroup: 'legs',
              order: 0,
              totalVolume: 0,
              best1RM: 0,
              avgRPE: 8,
              sets: [{ weightKg: 100, reps: 5, rir: 2, rpe: 8 }],
            },
            {
              exerciseId: 'rdl',
              exerciseName: 'Румынская тяга',
              pattern: 'hinge',
              muscleGroup: 'legs',
              order: 1,
              totalVolume: 0,
              best1RM: 0,
              avgRPE: 8,
              sets: [{ weightKg: 120, reps: 8, rir: 2, rpe: 8 }],
            },
          ],
        },
      ]),
    );

    const { container } = render(<StrengthAnalysisHub initialMode="analytics" />);
    expect(container.querySelector('.train-stdforecast')).not.toBeNull();
    expect(screen.queryByText('Нет данных для прогноза')).toBeNull();
    expect(container.textContent).toContain('Прогноз достижения нормативов (IPF');

    const extrasTable = screen.getByRole('table', { name: 'Дополнительные лифты' });
    expect(extrasTable.textContent).toContain('Румынская тяга');
    expect(extrasTable.textContent).toContain('нет норматива — не входит в счёт');

    const patternTable = screen.getByRole('table', { name: 'Паттерны силы — таблица значений' });
    expect(patternTable.textContent).toContain('Присед');
    expect(patternTable.textContent).toContain('Задняя цепь');
  });

  it('сессия только с «Жим ногами (45°)» не даёт IPF-прогноз (P2-7)', () => {
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        {
          sessionId: 's2',
          date: '2026-01-02',
          startTime: '10:00',
          endTime: '11:00',
          durationMin: 60,
          focus: 'A',
          totalVolume: 0,
          totalSets: 0,
          totalReps: 0,
          avgIntensity: 8,
          prCount: 0,
          notes: '',
          mesocycleWeek: 1,
          exercises: [
            {
              exerciseId: 'leg_press',
              exerciseName: 'Жим ногами (45°)',
              pattern: 'squat',
              muscleGroup: 'legs',
              order: 0,
              totalVolume: 0,
              best1RM: 0,
              avgRPE: 8,
              sets: [{ weightKg: 250, reps: 10, rir: 2, rpe: 8 }],
            },
          ],
        },
      ]),
    );

    render(<StrengthAnalysisHub initialMode="analytics" />);
    expect(document.querySelector('.train-stdforecast')).toBeNull();
    expect(screen.getByText('Нет данных для прогноза')).not.toBeNull();
  });

  it('в «Аналитике» смонтирована сводка активного зала «Зал и инвентарь» (X-09)', () => {
    const { container } = render(<StrengthAnalysisHub initialMode="analytics" />);
    expect(container.querySelector('[data-gym="summary"]')?.textContent).toContain('Зал');
    expect(screen.getByRole('button', { name: 'Зал и инвентарь' })).not.toBeNull();
  });
});

describe('RelStrengthTab', () => {
  it('показывает 4 очка вне категорий', () => {
    const { container } = render(
      <RelStrengthTab snapshot={{ sex: 'male', bw: 83, squat: 180, bench: 120, dead: 220, ohp: 60 }} />,
    );
    expect(container.querySelector('.train-relstr')).not.toBeNull();
    const t = container.textContent || '';
    expect(t).toContain('DOTS');
    expect(t).toContain('IPF GL classic');
    expect(t).toContain('IPF GL equipped');
    expect(t).toContain('Wilks');
  });
});

describe('PlNormsCalcTab: попытки и лесенка', () => {
  it('блок попыток с прогнозом тотала', () => {
    const { container } = render(<PlNormsCalcTab />);
    expect(container.textContent || '').toContain('Раскладка попыток');
    expect(container.textContent || '').toContain('Прогноз тотала');
  });
});

describe('StrengthAnalyticsCard: MEV и Sinclair', () => {
  it('6 MEV-статусов и Sinclair-бейдж', () => {
    const { container } = render(
      <StrengthAnalyticsCard snapshot={{ sex: 'male', bw: 83, squat: 180, bench: 120, dead: 220, ohp: 60 }} />,
    );
    expect(container.querySelector('.train-strengthanalytics')).not.toBeNull();
    expect(container.textContent || '').toContain('Sinclair');
    expect(container.textContent || '').toContain('/нед');
  });
});

function mockCanvas2d(): { texts: string[]; restore: () => void } {
  const texts: string[] = [];
  const ctx = {
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillStyle: '#000',
    font: '10px sans-serif',
    save: () => {},
    restore: () => {},
    fillRect: () => {},
    fillText: (t: string) => {
      texts.push(String(t));
    },
  } as unknown as CanvasRenderingContext2D;
  const getCtx = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
  const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: BlobCallback) => {
    cb(new Blob(['png'], { type: 'image/png' }));
  });
  return {
    texts,
    restore: () => {
      getCtx.mockRestore();
      toBlob.mockRestore();
    },
  };
}

describe('StrengthAnalysisHub — X-07: PNG/JSON карточка силы (L-S5)', () => {
  it('PNG-карточка рисует canvas и сохраняет blob с честным статусом', async () => {
    const canvas = mockCanvas2d();
    try {
      render(<StrengthAnalysisHub />);
      const pngBtn = screen.getByRole('button', { name: 'PNG-карточка' }) as HTMLButtonElement;
      expect(pngBtn.disabled).toBe(false);
      fireEvent.click(pngBtn);
      await waitFor(() => expect(share.saveBlobApk).toHaveBeenCalledTimes(1));
      const [name, blob] = share.saveBlobApk.mock.calls[0];
      expect(name).toBe(`strength_scorecard_${localIsoDate()}.png`);
      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe('image/png');
      expect(canvas.texts).toContain('Профиль силы');
      const status = screen.getByRole('status');
      expect(status.getAttribute('data-scorecard-status')).toBe('png');
      expect(status.textContent).toContain('PNG-карточка');
      expect(status.textContent).toContain('💾 Сохранено');
      expect(share.saveTextFileApk).not.toHaveBeenCalled();
    } finally {
      canvas.restore();
    }
  });

  it('JSON-карточка сохраняет схему he.strength.scorecard и обновляет статус', async () => {
    render(<StrengthAnalysisHub />);
    fireEvent.click(screen.getByRole('button', { name: 'JSON-карточка' }));
    await waitFor(() => expect(share.saveTextFileApk).toHaveBeenCalledTimes(1));
    const [name, text, mime] = share.saveTextFileApk.mock.calls[0];
    expect(name).toBe(`strength_scorecard_${localIsoDate()}.json`);
    expect(mime).toBe('application/json;charset=utf-8');
    const parsed = JSON.parse(text);
    expect(parsed.schema).toBe('he.strength.scorecard');
    expect(parsed.version).toBe(1);
    expect(parsed.profile.hasData).toBe(true);
    const status = screen.getByRole('status');
    expect(status.getAttribute('data-scorecard-status')).toBe('json');
    expect(status.textContent).toContain('JSON-карточка');
    expect(status.textContent).toContain('💾 Сохранено');
    expect(share.saveBlobApk).not.toHaveBeenCalled();
  });

  it('PNG без 2D-контекста → честный «⚠ Не удалось» без вызова saveBlobApk', async () => {
    const getCtx = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    try {
      render(<StrengthAnalysisHub />);
      fireEvent.click(screen.getByRole('button', { name: 'PNG-карточка' }));
      await waitFor(() => expect(screen.getByRole('status').textContent).toContain('⚠ Не удалось'));
      expect(screen.getByRole('status').getAttribute('data-scorecard-status')).toBe('png');
      expect(share.saveBlobApk).not.toHaveBeenCalled();
    } finally {
      getCtx.mockRestore();
    }
  });

  it('без данных профиля кнопки PNG/JSON отключены и не вызывают экспорт', () => {
    localStorage.setItem(
      'he_strength_hub_snapshot_v1',
      JSON.stringify({ sex: 'male', bw: 83, squat: 0, bench: 0, dead: 0, ohp: 0 }),
    );
    render(<StrengthAnalysisHub />);
    const pngBtn = screen.getByRole('button', { name: 'PNG-карточка' }) as HTMLButtonElement;
    const jsonBtn = screen.getByRole('button', { name: 'JSON-карточка' }) as HTMLButtonElement;
    expect(pngBtn.disabled).toBe(true);
    expect(jsonBtn.disabled).toBe(true);
    fireEvent.click(pngBtn);
    fireEvent.click(jsonBtn);
    expect(share.saveBlobApk).not.toHaveBeenCalled();
    expect(share.saveTextFileApk).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
