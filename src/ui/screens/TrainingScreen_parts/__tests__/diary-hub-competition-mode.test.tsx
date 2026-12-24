/**
 * diary-hub-competition-mode.test.tsx — регрессия: дневник тренировок
 * рендерится без падений после добавления подвкладки «🏁 Соревнования»
 * (mode 'competition') и переключателя в режиме записи.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { render, screen, fireEvent } from '@testing-library/react';
import { TrainingDiaryHub } from '../TrainingDiaryHub';

type HubInitMode = React.ComponentProps<typeof TrainingDiaryHub>['initialMode'];
const hubMode = (m: string) => m as unknown as HubInitMode;

const baseProps = {
  diary: {
    checkProgressionAlerts: async () => [],
    saveWorkoutLog: async () => {},
    saveStrengthLog: async () => {},
    deleteWorkoutLog: async () => {},
    updateWorkoutLog: async () => {},
  } as any,
  diaryStats: [],
  diaryProgress: [],
  historyWorkouts: [],
  macrocycle: null,
  selectedWeek: 1,
  level: 'intermediate',
  onRefresh: () => {},
  trainingOutput: null,
  goal: 'bulk',
  daysPerWeek: 4,
  splitType: 'auto',
  periodizationType: 'auto',
  mesoLength: 12,
  tprofile: {
    weakPoints: [],
    bodyWeight: 80,
    onCourse: false,
    courseIntensity: 1,
    goal: 'bulk',
    level: 'intermediate',
  },
  linked: { profile: { settings: { personal: { height: 175 } } } },
};

describe('Дневник тренировок — режим «Соревнования» (регрессия после подвкладки)', () => {
  it('SSR: mode record рендерится с навигацией топ-уровня (5 разделов)', () => {
    const html = renderToStaticMarkup(<TrainingDiaryHub {...baseProps} initialMode="record" />);
    expect(html).toContain('Сегодня');
    expect(html).toContain('История');
    expect(html).toContain('Итоги');
    expect(html).toContain('Прогресс');
    expect(html).toContain('Ещё');
  });

  it('SSR: mode competition рендерится без ошибок (пустое состояние)', () => {
    const html = renderToStaticMarkup(<TrainingDiaryHub {...baseProps} initialMode={hubMode('competition')} />);
    expect(html).toContain('Пока нет сохранённых соревновательных циклов');
  });

  it('CSR: «Соревнования» открываются из «Ещё» и не роняют дневник', async () => {
    render(<TrainingDiaryHub {...baseProps} initialMode="record" />);
    expect(screen.getAllByText(/Сегодня/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Ещё/ }));
    fireEvent.click(screen.getByRole('button', { name: /Соревнования/ }));
    expect(await screen.findByText(/Пока нет сохранённых соревновательных циклов/)).toBeTruthy();
  });

  it('legacy-запись без exercises НЕ роняет дневник при открытии («Сегодня») и при фильтре истории', () => {
    const legacy = {
      id: 'legacy_1',
      date: '2025-01-01',
      duration: 60,
      overallRPE: 7,
      recoveryBefore: 5,
      split: 'fullbody',
      notes: 'старая запись',
    } as any;
    const props = { ...baseProps, historyWorkouts: [legacy] as any };
    expect(() => {
      render(<TrainingDiaryHub {...props} initialMode="record" />);
    }).not.toThrow();
    // «Последняя:» встречается дважды: карточка «Сегодня» (сплит/объём) и сводка истории (дата).
    expect(screen.getAllByText(/Последняя:/).length).toBeGreaterThan(0);
    // «Сегодня» показывает 0 упр. вместо краша
    expect(screen.getByText(/0 упр\./)).toBeTruthy();
  });

  it('legacy-запись с exercises={} (объект, не массив) НЕ роняет дневник при открытии', () => {
    // exercises={} — самый опасный legacy-кейс: truthy, но не итерируемый (крашит .reduce/.forEach)
    const legacy = {
      id: 'legacy_2',
      date: '2025-06-01',
      duration: 60,
      overallRPE: 7,
      recoveryBefore: 5,
      split: 'fullbody',
      notes: 'старая запись',
      exercises: {},
    } as any;
    const props = { ...baseProps, historyWorkouts: [legacy] as any };
    expect(() => {
      render(<TrainingDiaryHub {...props} initialMode="record" />);
    }).not.toThrow();
    expect(screen.getAllByText(/Последняя:/).length).toBeGreaterThan(0);
    expect(screen.getByText(/0 упр\./)).toBeTruthy();
  });

  it('битая история не-массивом НЕ роняет дневник при открытии', () => {
    const props = { ...baseProps, historyWorkouts: {} as any };
    expect(() => render(<TrainingDiaryHub {...props} initialMode="record" />)).not.toThrow();
    expect(screen.getAllByText(/Сегодня/).length).toBeGreaterThan(0);
  });

  it('подвкладка «Рекомендации»: SSR рендерится (ББ-секции) и не содержит ПЛ-текстов', () => {
    const html = renderToStaticMarkup(<TrainingDiaryHub {...baseProps} initialMode={hubMode('recommendations')} />);
    expect(html).toContain('Рекомендации по тренировкам');
    expect(html).toContain('Программа');
    expect(html).toContain('Фарма и восстановление');
    // ББ-подвкладка не должна показывать ПЛ-контент (жим лёжа/тяга/присед рекомендации ПЛ-стиля)
    expect(html).not.toContain('Пауэрлифтинг');
  });

  it('подвкладки дневника: «История» доступна и имеет кнопку «← В запись»', () => {
    const html = renderToStaticMarkup(<TrainingDiaryHub {...baseProps} initialMode="record" />);
    expect(html).toContain('📜 История');
    const history = renderToStaticMarkup(<TrainingDiaryHub {...baseProps} initialMode="history" />);
    expect(history).toContain('История тренировок');
    expect(history).toContain('← В запись');
    const recs = renderToStaticMarkup(<TrainingDiaryHub {...baseProps} initialMode={hubMode('recommendations')} />);
    expect(recs).toContain('← В запись');
  });
});
