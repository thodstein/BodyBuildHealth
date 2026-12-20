import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { StrengthLogEntry, WorkoutLog } from '../../../../core/types';

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    saveBlobApk: vi.fn(),
  };
});

import { saveBlobApk } from '../../../../core/apk-share';
import TrainingRecapOverlay, { TrainingRecapOverlay as NamedOverlay } from '../TrainingRecapOverlay';

const saveBlobApkMock = vi.mocked(saveBlobApk);

afterEach(() => {
  cleanup();
  saveBlobApkMock.mockReset();
  vi.restoreAllMocks();
});

interface ExSpec {
  name: string;
  sets: Array<{ weight: number; reps: number }>;
}

function mkWorkout(date: string, duration: number, exercises: ExSpec[]): WorkoutLog {
  const list: StrengthLogEntry[] = exercises.map((ex, i) => {
    const sets = ex.sets.map((s) => ({ weight: s.weight, reps: s.reps, rir: 2 }));
    return {
      id: `${date}_${i}`,
      date,
      exerciseId: ex.name,
      exerciseName: ex.name,
      sets,
      totalVolume: sets.reduce((acc, s) => acc + s.weight * s.reps, 0),
      estimated1RM: Math.max(0, ...sets.map((s) => s.weight * (1 + s.reps / 30))),
      isCompound: true,
    };
  });
  return {
    id: date,
    date,
    duration,
    exercises: list,
    overallRPE: 8,
    recoveryBefore: 8,
    split: 'Верх',
  };
}

const DEC_WORKOUTS: WorkoutLog[] = [
  mkWorkout('2026-11-10', 50, [{ name: 'Жим штанги лёжа', sets: [{ weight: 80, reps: 5 }] }]),
  mkWorkout('2026-12-01', 60, [{ name: 'Жим штанги лёжа', sets: [{ weight: 80, reps: 8 }] }]),
  mkWorkout('2026-12-03', 0, [{ name: 'Приседания со штангой', sets: [{ weight: 100, reps: 5 }] }]),
];

function eligibleYearWorkouts(): WorkoutLog[] {
  const list: WorkoutLog[] = [];
  for (let i = 1; i <= 12; i += 1) {
    const month = String(i).padStart(2, '0');
    list.push(mkWorkout(`2026-${month}-10`, 60, [{ name: 'Жим штанги лёжа', sets: [{ weight: 70 + i, reps: 5 }] }]));
  }
  return list;
}

describe('TrainingRecapOverlay — SSR/static markup', () => {
  it('пустой месяц рендерится без window и без нулей', () => {
    let html = '';
    expect(() => {
      html = renderToStaticMarkup(
        React.createElement(TrainingRecapOverlay, {
          mode: 'month',
          anchorIso: '2026-12-20',
          workouts: [],
          onClose: () => {},
        }),
      );
    }).not.toThrow();
    expect(html).toContain('Месяц в цифрах · Декабрь 2026');
    expect(html).toContain('Пока нет тренировок за период — запишите первую');
    expect(html).toContain('role="dialog"');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('undefined');
  });

  it('месяц с данными рендерит слайд, счётчик и без NaN/undefined', () => {
    let html = '';
    expect(() => {
      html = renderToStaticMarkup(
        React.createElement(TrainingRecapOverlay, {
          mode: 'month',
          anchorIso: '2026-12-20',
          workouts: DEC_WORKOUTS,
          onClose: () => {},
        }),
      );
    }).not.toThrow();
    expect(html).toContain('Месяц в цифрах · Декабрь 2026');
    expect(html).toContain('1 / 5');
    expect(html).toContain('Декабрь 2026');
    expect(html).toContain('2 тренировки');
    expect(html).toContain('data-recap-share="1"');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('undefined');
  });

  it('год ниже порога показывает reason и реальные факты, а год выше порога — слайды', () => {
    const ineligibleHtml = renderToStaticMarkup(
      React.createElement(TrainingRecapOverlay, {
        mode: 'year',
        anchorIso: '2026-12-20',
        workouts: DEC_WORKOUTS,
        onClose: () => {},
      }),
    );
    expect(ineligibleHtml).toContain('Год в цифрах · 2026');
    expect(ineligibleHtml).toContain('data-recap-ineligible="1"');
    expect(ineligibleHtml).toContain('нужно ≥12 тренировок до ноября (сейчас 3)');
    expect(ineligibleHtml).toContain('Понятно');
    expect(ineligibleHtml).not.toContain('NaN');
    expect(ineligibleHtml).not.toContain('undefined');

    const eligibleHtml = renderToStaticMarkup(
      React.createElement(NamedOverlay, {
        mode: 'year',
        anchorIso: '2026-12-31',
        workouts: eligibleYearWorkouts(),
        onClose: () => {},
      }),
    );
    expect(eligibleHtml).toContain('Год в цифрах · 2026');
    expect(eligibleHtml).toContain('12 тренировок');
    expect(eligibleHtml).toContain('data-recap-share="1"');
    expect(eligibleHtml).not.toContain('data-recap-ineligible="1"');
    expect(eligibleHtml).not.toContain('NaN');
    expect(eligibleHtml).not.toContain('undefined');
  });
});

describe('TrainingRecapOverlay — поведение в jsdom', () => {
  it('листает слайды кнопками ‹ › и точками, обновляет счётчик и aria-live', () => {
    const onClose = vi.fn();
    const { container, getByLabelText, getByRole } = render(
      <TrainingRecapOverlay mode="month" anchorIso="2026-12-20" workouts={DEC_WORKOUTS} onClose={onClose} />,
    );

    const dialog = getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(container.querySelector('[data-recap-counter="1"]')?.textContent).toBe('1 / 5');
    expect(container.querySelector('[data-recap-slide="overview"]')).toBeTruthy();
    expect(container.querySelector('[aria-live="polite"][data-recap-counter="1"]')).toBeTruthy();

    const prev = getByLabelText('Предыдущий слайд') as HTMLButtonElement;
    const next = getByLabelText('Следующий слайд') as HTMLButtonElement;
    expect(prev.disabled).toBe(true);
    expect(next.disabled).toBe(false);

    fireEvent.click(next);
    expect(container.querySelector('[data-recap-counter="1"]')?.textContent).toBe('2 / 5');
    expect(container.querySelector('[data-recap-slide="top-exercise"]')).toBeTruthy();
    expect(container.textContent).toContain('Жим штанги лёжа');

    fireEvent.click(getByLabelText(/Слайд 4:/));
    expect(container.querySelector('[data-recap-counter="1"]')?.textContent).toBe('4 / 5');
    expect(container.querySelector('[data-recap-slide="muscles"]')).toBeTruthy();
    expect(container.textContent).toContain('Грудь');

    fireEvent.click(prev);
    expect(container.querySelector('[data-recap-counter="1"]')?.textContent).toBe('3 / 5');

    // На последнем слайде «вперёд» недоступен.
    fireEvent.click(getByLabelText(/Слайд 5:/));
    expect(container.querySelector('[data-recap-counter="1"]')?.textContent).toBe('5 / 5');
    expect((getByLabelText('Следующий слайд') as HTMLButtonElement).disabled).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('закрывается по Escape, кнопкой и кликом по backdrop; клик внутри не закрывает', () => {
    const onClose = vi.fn();
    const { container, getByRole, getByLabelText, unmount } = render(
      <TrainingRecapOverlay mode="month" anchorIso="2026-12-20" workouts={DEC_WORKOUTS} onClose={onClose} />,
    );

    fireEvent.click(getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(getByLabelText('Закрыть'));
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.click(container.querySelector('[data-recap-backdrop="1"]') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(3);
    unmount();
  });

  it('«Поделиться PNG»: ошибка canvas → честный failed без исключения', async () => {
    const proto = HTMLCanvasElement.prototype as any;
    const origGetContext = proto.getContext;
    proto.getContext = vi.fn(() => {
      throw new Error('canvas unavailable');
    });

    try {
      const { container } = render(
        <TrainingRecapOverlay mode="month" anchorIso="2026-12-20" workouts={DEC_WORKOUTS} onClose={() => {}} />,
      );
      fireEvent.click(container.querySelector('[data-recap-share="1"]') as HTMLElement);
      await waitFor(() => {
        expect(container.querySelector('[data-recap-share-status="failed"]')).toBeTruthy();
      });
      expect(container.textContent).toContain('не удалось создать PNG');
      expect(container.textContent).not.toContain('NaN');
      expect(saveBlobApkMock).not.toHaveBeenCalled();
    } finally {
      proto.getContext = origGetContext;
    }
  });

  it('«Поделиться PNG»: рисует Canvas и сохраняет через saveBlobApk', async () => {
    const proto = HTMLCanvasElement.prototype as any;
    const origGetContext = proto.getContext;
    const origToBlob = proto.toBlob;
    const fakeCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      measureText: vi.fn((text: string) => ({ width: String(text).length * 10 })),
    };
    proto.getContext = vi.fn(() => fakeCtx);
    proto.toBlob = vi.fn((cb: BlobCallback) => cb(new Blob(['png'], { type: 'image/png' })));
    saveBlobApkMock.mockResolvedValue('saved');

    try {
      const { container, getByLabelText } = render(
        <TrainingRecapOverlay mode="month" anchorIso="2026-12-20" workouts={DEC_WORKOUTS} onClose={() => {}} />,
      );
      // Переключаем слайд, чтобы PNG соответствовал текущему слайду.
      fireEvent.click(getByLabelText(/Слайд 3:/));
      fireEvent.click(container.querySelector('[data-recap-share="1"]') as HTMLElement);

      await waitFor(() => {
        expect(container.querySelector('[data-recap-share-status="saved"]')).toBeTruthy();
      });
      expect(saveBlobApkMock).toHaveBeenCalledTimes(1);
      const [filename, blob] = saveBlobApkMock.mock.calls[0];
      expect(filename).toBe('he-recap-month-2026-12-prs.png');
      expect(blob).toBeInstanceOf(Blob);
      expect(container.textContent).toContain('Сохранено');
      expect(fakeCtx.fillText).toHaveBeenCalled();
    } finally {
      proto.getContext = origGetContext;
      proto.toBlob = origToBlob;
    }
  });

  it('год ниже порога: показывает reason, факты и закрывается кнопкой «Понятно»', () => {
    const onClose = vi.fn();
    const { container, getByText } = render(
      <TrainingRecapOverlay mode="year" anchorIso="2026-12-20" workouts={DEC_WORKOUTS} onClose={onClose} />,
    );

    expect(container.querySelector('[data-recap-ineligible="1"]')).toBeTruthy();
    expect(container.querySelector('[data-recap-reason="1"]')?.textContent).toContain(
      'нужно ≥12 тренировок до ноября (сейчас 3)',
    );
    expect(container.textContent).not.toMatch(/NaN|undefined|Infinity/);
    // Нет слайдов/шаринга для незрелого года — только реальные факты.
    expect(container.querySelector('[data-recap-share="1"]')).toBeNull();
    expect(container.querySelector('[data-recap-counter="1"]')).toBeNull();

    fireEvent.click(getByText('Понятно'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
