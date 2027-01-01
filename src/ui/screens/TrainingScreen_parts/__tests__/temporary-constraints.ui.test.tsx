import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CheckInSheet, CheckInSummaryCard, type CheckInInput } from '../CheckInSheet';
import { WeeklyReviewCard, type WeeklyReviewCardProps } from '../StudioLoadExtras';
import { UnifiedIntelligenceHub } from '../UnifiedIntelligenceHub';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import {
  TEMP_CONSTRAINTS_KEY,
  addTemporaryConstraint,
  listTemporaryConstraints,
  removeTemporaryConstraint,
  type TemporaryConstraintKind,
} from '../../../../engines/studios/temporary-constraints.engine';

const share = vi.hoisted(() => ({
  copyOrShareText: vi.fn(async (_text: string, _title?: string): Promise<'copied' | 'failed'> => 'copied'),
  saveTextFileApk: vi.fn(async (_name: string, _text: string, _mime?: string): Promise<'saved' | 'failed'> => 'saved'),
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return { ...actual, ...share };
});

const GOOD: CheckInInput = {
  sleepHours: 8,
  sleepQuality: 5,
  stress: 1,
  doms: 1,
  pain: 0,
  readiness: 85,
};

const REVIEW: WeeklyReviewCardProps['review'] = {
  hasData: true,
  flags: [{ id: 'f1', text: 'ACWR в привычном диапазоне', tone: 'ok' }],
  suggestions: [{ id: 's1', text: 'Добавьте день отдыха' }],
  summary: {
    acwr: '1.05',
    readiness: '82',
    weightDeltaKg: -0.2,
    avgKcal: 2400,
    avgProtein: 165,
    strengthTop: [{ exercise: 'Присед', deltaPct: 3.1 }],
  },
};

function dayMonth(iso: string): string {
  const parts = iso.split('-');
  return `${parts[2]}.${parts[1]}`;
}

function fullDate(iso: string): string {
  const parts = iso.split('-');
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function seedConstraint(kind: TemporaryConstraintKind, daysFromToday = 0, durationDays = 2): string {
  const today = localIsoDate();
  const res = addTemporaryConstraint(
    { kind, startDate: shiftIsoDate(today, daysFromToday), endDate: shiftIsoDate(today, daysFromToday + durationDays) },
    { today },
  );
  if (!res.ok) throw new Error(res.error);
  return res.constraint.id;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

describe('CheckInSheet — блок «Временное ограничение»', () => {
  it('рендерит блок с 4 видами, датами и заметкой; без нативных select/checkbox', () => {
    const { container } = render(<CheckInSheet open onClose={() => {}} onApply={() => {}} initial={GOOD} />);
    const block = container.querySelector('[data-temp-constraint="1"]');
    expect(block).not.toBeNull();
    expect(block!.textContent).toContain('Временное ограничение');
    for (const label of ['Отпуск', 'Болезнь', 'Поездка', 'Разгрузка']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
    const start = screen.getByLabelText('Дата начала ограничения');
    const end = screen.getByLabelText('Дата окончания ограничения');
    expect(start).toHaveValue(localIsoDate());
    expect(end).toHaveValue(localIsoDate());
    expect(start.className).toContain('tstudio-input');
    expect(end.className).toContain('tstudio-input');
    expect(screen.getByLabelText('Заметка к ограничению')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сохранить ограничение' })).toBeInTheDocument();
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Снять' })).toBeNull();
  });

  it('создание ограничения «Болезнь» → активный бейдж с остатком дней и пересчётом объёма', () => {
    const start = localIsoDate();
    const end = shiftIsoDate(start, 2);
    const { container } = render(<CheckInSheet open onClose={() => {}} onApply={() => {}} initial={GOOD} />);

    fireEvent.click(screen.getByRole('button', { name: 'Болезнь' }));
    fireEvent.change(screen.getByLabelText('Дата начала ограничения'), { target: { value: start } });
    fireEvent.change(screen.getByLabelText('Дата окончания ограничения'), { target: { value: end } });
    fireEvent.change(screen.getByLabelText('Заметка к ограничению'), { target: { value: 'простуда' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить ограничение' }));

    expect(screen.queryByRole('alert')).toBeNull();
    const active = container.querySelector('[data-temp-constraint-active="1"]');
    expect(active).not.toBeNull();
    expect(active!.getAttribute('data-kind')).toBe('illness');
    expect(active!.textContent).toContain('Болезнь');
    expect(active!.textContent).toContain('Осталось 3 дн.');
    expect(active!.textContent).toContain('Объём 0%');
    expect(active!.textContent).toContain('интенсивность 0%');
    expect(active!.textContent).toContain('простуда');
    expect(active!.textContent).toContain('это не медицинская рекомендация');
    expect(screen.getByRole('button', { name: 'Снять' })).toBeInTheDocument();

    const stored = JSON.parse(localStorage.getItem(TEMP_CONSTRAINTS_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ kind: 'illness', startDate: start, endDate: end, note: 'простуда' });
  });

  it('валидация дат: end < start и пустая дата → role="alert", в хранилище ничего не пишется', () => {
    const start = localIsoDate();
    render(<CheckInSheet open onClose={() => {}} onApply={() => {}} initial={GOOD} />);
    const startInput = screen.getByLabelText('Дата начала ограничения');
    const endInput = screen.getByLabelText('Дата окончания ограничения');

    fireEvent.change(startInput, { target: { value: shiftIsoDate(start, 5) } });
    fireEvent.change(endInput, { target: { value: shiftIsoDate(start, 2) } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить ограничение' }));
    expect(screen.getByRole('alert').textContent).toContain('Дата окончания не может быть раньше даты начала');
    expect(listTemporaryConstraints()).toHaveLength(0);

    fireEvent.change(startInput, { target: { value: '' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить ограничение' }));
    expect(screen.getByRole('alert').textContent).toContain('Укажите дату начала');
    expect(listTemporaryConstraints()).toHaveLength(0);
  });

  it('активное ограничение из хранилища: бейдж, остаток дней и снятие кнопкой «Снять»', () => {
    seedConstraint('vacation', 0, 4);
    const { container } = render(<CheckInSheet open onClose={() => {}} onApply={() => {}} initial={GOOD} />);
    const active = container.querySelector('[data-temp-constraint-active="1"]');
    expect(active).not.toBeNull();
    expect(active!.textContent).toContain('Отпуск');
    expect(active!.textContent).toContain('Осталось 5 дн.');
    expect(active!.textContent).toContain('Объём 60%');
    expect(active!.textContent).toContain('интенсивность 100%');

    fireEvent.click(screen.getByRole('button', { name: 'Снять' }));
    expect(container.querySelector('[data-temp-constraint-active="1"]')).toBeNull();
    expect(listTemporaryConstraints()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Снять' })).toBeNull();
  });

  it('лимит 10: одиннадцатое ограничение → alert про лимит; запланированное (не на сегодня) видно списком', () => {
    const today = localIsoDate();
    for (let i = 0; i < 10; i++) {
      const res = addTemporaryConstraint(
        { kind: 'deload', startDate: today, endDate: today, note: `#${i}` },
        { today },
      );
      expect(res.ok).toBe(true);
    }
    render(<CheckInSheet open onClose={() => {}} onApply={() => {}} initial={GOOD} />);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить ограничение' }));
    expect(screen.getByRole('alert').textContent).toContain('не больше 10');
    expect(listTemporaryConstraints()).toHaveLength(10);
  });

  it('будущее ограничение не считается активным сегодня и показывается в списке сохранённых', () => {
    const id = seedConstraint('travel', 3, 2);
    const { container } = render(<CheckInSheet open onClose={() => {}} onApply={() => {}} initial={GOOD} />);
    expect(container.querySelector('[data-temp-constraint-active="1"]')).toBeNull();
    const item = container.querySelector(`[data-temp-constraint-item="${id}"]`);
    expect(item).not.toBeNull();
    expect(item!.textContent).toContain('Поездка');
    fireEvent.click(screen.getByRole('button', { name: /Удалить ограничение Поездка/ }));
    expect(listTemporaryConstraints()).toHaveLength(0);
    expect(container.querySelector(`[data-temp-constraint-item="${id}"]`)).toBeNull();
  });

  it('CheckInSummaryCard показывает временный флаг при активном ограничении', () => {
    seedConstraint('illness', 0, 0);
    const { container, unmount } = render(<CheckInSummaryCard rec={null} onOpen={() => {}} />);
    const summary = container.querySelector('[data-temp-constraint-summary="1"]');
    expect(summary).not.toBeNull();
    expect(summary!.textContent).toContain('Болезнь');
    expect(summary!.textContent).toContain('осталось 1 дн.');
    unmount();
    removeTemporaryConstraint(listTemporaryConstraints()[0].id);
    const { container: empty } = render(<CheckInSummaryCard rec={null} onOpen={() => {}} />);
    expect(empty.querySelector('[data-temp-constraint-summary="1"]')).toBeNull();
  });
});

describe('WeeklyReviewCard — баннер временного ограничения', () => {
  it('без активного ограничения баннера нет; будущее ограничение баннер не показывает', () => {
    const { container, unmount } = render(<WeeklyReviewCard review={REVIEW} />);
    expect(container.querySelector('[data-temp-constraint-banner="1"]')).toBeNull();
    unmount();
    seedConstraint('vacation', 2, 2);
    const { container: withFuture } = render(<WeeklyReviewCard review={REVIEW} />);
    expect(withFuture.querySelector('[data-temp-constraint-banner="1"]')).toBeNull();
  });

  it('активный отпуск → баннер с датой DD.MM, остатком дней, пересчётом объёма и кнопкой «Снять»', () => {
    const today = localIsoDate();
    const end = shiftIsoDate(today, 4);
    const id = seedConstraint('vacation', 0, 4);
    const { container } = render(<WeeklyReviewCard review={REVIEW} />);
    const banner = container.querySelector('[data-temp-constraint-banner="1"]');
    expect(banner).not.toBeNull();
    expect(banner!.getAttribute('data-kind')).toBe('vacation');
    expect(banner!.textContent).toContain(
      `Временное ограничение: Отпуск до ${dayMonth(end)} (осталось 5 дн.) — рекомендации скорректированы (объём −40%, интенсивность 100%)`,
    );
    expect(banner!.textContent).toContain('доступное оборудование');
    expect(banner!.textContent).toContain('не медицинская рекомендация');

    // исходные поля разбора остаются на месте
    expect(screen.getByText('ACWR в привычном диапазоне')).toBeInTheDocument();
    expect(screen.getByText('1.05')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Снять' }));
    expect(container.querySelector('[data-temp-constraint-banner="1"]')).toBeNull();
    expect(listTemporaryConstraints()).toHaveLength(0);
    expect(container.querySelector(`[data-temp-constraint-banner][data-kind="vacation"]`)).toBeNull();
    expect(id).toMatch(/^tc_/);
  });

  it('болезнь → баннер «объём −100%, интенсивность 0%»', () => {
    seedConstraint('illness', 0, 1);
    const { container } = render(<WeeklyReviewCard review={REVIEW} />);
    const banner = container.querySelector('[data-temp-constraint-banner="1"]');
    expect(banner).not.toBeNull();
    expect(banner!.textContent).toContain(
      `Временное ограничение: Болезнь до ${dayMonth(shiftIsoDate(localIsoDate(), 1))} (осталось 2 дн.) — рекомендации скорректированы (объём −100%, интенсивность 0%)`,
    );
    expect(banner!.textContent).toContain('это не медицинская рекомендация');
  });

  it('живое обновление: ограничение добавлено/снято извне → баннер появляется и исчезает', () => {
    const { container } = render(<WeeklyReviewCard review={REVIEW} />);
    expect(container.querySelector('[data-temp-constraint-banner="1"]')).toBeNull();
    const today = localIsoDate();
    let createdId = '';
    act(() => {
      const res = addTemporaryConstraint(
        { kind: 'deload', startDate: today, endDate: shiftIsoDate(today, 2) },
        { today },
      );
      if (res.ok) createdId = res.constraint.id;
    });
    const banner = container.querySelector('[data-temp-constraint-banner="1"]');
    expect(banner).not.toBeNull();
    expect(banner!.textContent).toContain('Разгрузка');
    expect(banner!.textContent).toContain('объём −40%, интенсивность 85%');
    act(() => {
      removeTemporaryConstraint(createdId);
    });
    expect(container.querySelector('[data-temp-constraint-banner="1"]')).toBeNull();
  });

  it('экспорт с активным ограничением включает секцию markdown и поля JSON', async () => {
    const today = localIsoDate();
    seedConstraint('travel', 0, 2);
    render(<WeeklyReviewCard review={REVIEW} />);

    fireEvent.click(screen.getByRole('button', { name: 'Скачать JSON' }));
    await waitFor(() => expect(share.saveTextFileApk).toHaveBeenCalledTimes(1));
    const [, jsonText] = share.saveTextFileApk.mock.calls[0];
    const parsed = JSON.parse(jsonText);
    expect(parsed.review.temporaryConstraint).toMatchObject({
      kind: 'travel',
      label: 'Поездка',
      untilDate: shiftIsoDate(today, 2),
      daysRemaining: 3,
    });
    expect(parsed.review.adjustment).toMatchObject({ volumePct: 60, intensityPct: 100 });

    fireEvent.click(screen.getByRole('button', { name: 'Поделиться' }));
    await waitFor(() => expect(share.copyOrShareText).toHaveBeenCalledTimes(1));
    const [md] = share.copyOrShareText.mock.calls[0];
    expect(md).toContain('## Временное ограничение');
    expect(md).toContain(`Поездка: до ${fullDate(shiftIsoDate(today, 2))} (осталось 3 дн.)`);
    expect(md).toContain('объём 60%, интенсивность 100%');
  });
});

describe('UnifiedIntelligenceHub — интеграция D-27', () => {
  it('активное ограничение → баннер недельного разбора и флаг чек-ина без открытия листа; лист показывает блок', () => {
    seedConstraint('vacation', 0, 3);
    const today = localIsoDate();
    const { container } = render(<UnifiedIntelligenceHub />);
    const banner = container.querySelector('[data-temp-constraint-banner="1"]');
    expect(banner).not.toBeNull();
    expect(banner!.textContent).toContain(`Отпуск до ${dayMonth(shiftIsoDate(today, 3))} (осталось 4 дн.)`);
    expect(container.querySelector('[data-temp-constraint-summary="1"]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Пройти чек-ин' }));
    expect(screen.getByRole('dialog', { name: 'Чек-ин восстановления' })).toBeInTheDocument();
    const block = container.querySelector('[data-temp-constraint="1"]');
    expect(block).not.toBeNull();
    expect(block!.querySelector('[data-temp-constraint-active="1"]')).not.toBeNull();
  });
});
