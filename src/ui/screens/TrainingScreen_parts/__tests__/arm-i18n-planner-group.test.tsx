/**
 * arm-i18n-planner-group.test.tsx — RU/EN/ES-локализация ARM-группы планировщика:
 * ArmPlannerV2 (главная), ArmPlanViewerV2, ArmCoachWorkspaceCard, ArmProtocolImportCard,
 * ArmBackupRestoreCard, ArmCompetitionCalendarPanel, ArmAnnualTimelineV2, ArmAnnotationsPanel.
 *
 * RU остаётся базой; setArmLang('en'|'es') и setLocale('en') реактивно меняют текст,
 * а в EN/ES не остаётся кириллицы в пользовательских подписях (данные-фикстуры — латиницей).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { ArmPlannerV2 } from '../arm-planner-v2';
import { ArmPlanViewerV2 } from '../arm-plan-viewer-v2';
import { ArmBackupRestoreCard, ArmCoachWorkspaceCard, ArmProtocolImportCard } from '../arm-v3-tools';
import { ArmCompetitionCalendarPanel } from '../arm-competition-calendar-panel';
import { ArmAnnualTimelineV2 } from '../arm-annual-timeline-v2';
import { ArmAnnotationsPanel } from '../arm-annotations-panel';
import { clearArmLang, setArmLang } from '../../../../data/arm-i18n';
import { setLocale } from '../../../../data/interactions-labels';

const CYR = /[\u0400-\u04FF]/;

const ANNOT_PLAN: any = {
  weeks: [
    {
      week: 1,
      sessions: [{ exercises: [{ name: 'Bench Press' }, { name: 'Row' }] }, { exercises: [{ name: 'Curl' }] }],
    },
  ],
};

const VIEW_PLAN: any = {
  version: 2,
  goal: 'strength',
  level: 'intermediate',
  discipline: 'armwrestling',
  technique: 'balanced',
  weeks: [
    {
      week: 1,
      phase: 'accumulation',
      sessions: [
        {
          day: 1,
          sessionTag: 'TableHeavy',
          character: 'heavy',
          durationMin: 50,
          exercises: [
            {
              name: 'Bench Press',
              exerciseId: 'ex_bench',
              muscle: 'side_pressure',
              equipment: 'dumbbell',
              role: 'primary',
              sets: 3,
              repsRange: [8, 12],
              rir: 2,
              restSeconds: 90,
              workSets: [{ reps: 10, rir: 2, weight: 0 }],
            },
          ],
        },
      ],
    },
  ],
  rationale: ['Built from goal and level.'],
  inputSnapshot: { planStartWeek: '2027-01-04', bodyWeightKg: 80, ageYears: 25, sex: 'male' },
};

function expectNoCyrillic(container: HTMLElement, label: string) {
  const hits = (container.textContent || '').match(/[\u0400-\u04FF]+/g);
  expect(hits ? `${label}: ${Array.from(new Set(hits)).join(', ')}` : null).toBeNull();
}

interface Fixture {
  name: string;
  render: () => ReturnType<typeof render>;
  ru: string;
  en: string;
  es: string;
}

const FIXTURES: Fixture[] = [
  {
    name: 'ArmPlannerV2 (home)',
    render: () => render(<ArmPlannerV2 />),
    ru: 'План под твой стиль на столе',
    en: 'A plan for your table style',
    es: 'Un plan para tu estilo en la mesa',
  },
  {
    name: 'ArmPlanViewerV2',
    render: () => render(<ArmPlanViewerV2 plan={VIEW_PLAN} />),
    ru: 'Начать неделю',
    en: 'Start week',
    es: 'Iniciar semana',
  },
  {
    name: 'ArmCoachWorkspaceCard',
    render: () => render(<ArmCoachWorkspaceCard />),
    ru: 'Коуч-воркспейс (локально)',
    en: 'Coach workspace (local)',
    es: 'Espacio de trabajo del entrenador (local)',
  },
  {
    name: 'ArmProtocolImportCard',
    render: () => render(<ArmProtocolImportCard />),
    ru: 'Импорт протокола соревнований (OCR/PDF/текст)',
    en: 'Competition protocol import (OCR/PDF/text)',
    es: 'Importar protocolo de competición (OCR/PDF/texto)',
  },
  {
    name: 'ArmBackupRestoreCard',
    render: () => render(<ArmBackupRestoreCard />),
    ru: 'Бэкап и восстановление ARM-данных',
    en: 'ARM data backup and restore',
    es: 'Copia de seguridad y restauración de datos ARM',
  },
  {
    name: 'ArmCompetitionCalendarPanel',
    render: () => render(<ArmCompetitionCalendarPanel initialFromIso="2026-10-01" />),
    ru: 'Календарь соревнований',
    en: 'Competition calendar',
    es: 'Calendario de competiciones',
  },
  {
    name: 'ArmAnnualTimelineV2',
    render: () => render(<ArmAnnualTimelineV2 initialWeeks={16} initialStartDate="2027-01-04" />),
    ru: 'Годовой план и мультипик',
    en: 'Annual plan and multi-peak',
    es: 'Plan anual y multipico',
  },
  {
    name: 'ArmAnnotationsPanel',
    render: () => render(<ArmAnnotationsPanel plan={ANNOT_PLAN} lines={[]} defaultOpen />),
    ru: '🎥 Заметки и видео к упражнениям',
    en: '🎥 Exercise notes and videos',
    es: '🎥 Notas y vídeos de ejercicios',
  },
];

beforeEach(() => {
  cleanup();
  localStorage.clear();
  clearArmLang();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  clearArmLang();
  setLocale('ru');
  localStorage.clear();
});

describe('ARM i18n: группа планировщика (RU/EN/ES)', () => {
  it('RU по умолчанию: исходные русские подписи для всех компонентов группы', () => {
    for (const fx of FIXTURES) {
      const { container, unmount } = fx.render();
      expect(container.textContent, fx.name).toContain(fx.ru);
      unmount();
    }
  });

  it('setArmLang("en") и setArmLang("es"): все компоненты без кириллицы и с переведёнными подписями', () => {
    for (const fx of FIXTURES) {
      cleanup();
      act(() => setArmLang('en'));
      let view = fx.render();
      expect(view.container.textContent, `${fx.name} EN`).toContain(fx.en);
      expectNoCyrillic(view.container, `${fx.name} EN`);
      view.unmount();

      cleanup();
      act(() => setArmLang('es'));
      view = fx.render();
      expect(view.container.textContent, `${fx.name} ES`).toContain(fx.es);
      expectNoCyrillic(view.container, `${fx.name} ES`);
      view.unmount();
    }
  });

  it('смена языка ARM реактивно переключает текст (RU → EN → ES → RU)', () => {
    const { container } = render(<ArmAnnotationsPanel plan={ANNOT_PLAN} lines={[]} defaultOpen />);
    expect(container.textContent).toContain('🎥 Заметки и видео к упражнениям');
    expect(container.textContent).toContain('Н1 · с1 · Bench Press');

    act(() => setArmLang('en'));
    expect(container.textContent).toContain('🎥 Exercise notes and videos');
    expect(container.textContent).toContain('W1 · s1 · Bench Press');
    expect(container.textContent).not.toContain('Заметки и видео');
    expectNoCyrillic(container, 'ArmAnnotationsPanel EN');

    act(() => setArmLang('es'));
    expect(container.textContent).toContain('🎥 Notas y vídeos de ejercicios');
    expect(container.textContent).toContain('1 · sesión 1 · Bench Press');
    expect(container.textContent).toContain('Bench Press');
    expect(container.textContent).not.toContain('Exercise notes');
    expectNoCyrillic(container, 'ArmAnnotationsPanel ES');

    act(() => setArmLang('ru'));
    expect(container.textContent).toContain('🎥 Заметки и видео к упражнениям');
  });

  it('ArmPlannerV2 и ArmPlanViewerV2: реактивная смена ARM-языка', () => {
    const planner = render(<ArmPlannerV2 />);
    expect(planner.container.textContent).toContain('План под твой стиль на столе');
    act(() => setArmLang('en'));
    expect(planner.container.textContent).toContain('A plan for your table style');
    expect(planner.container.textContent).not.toContain('План под твой стиль');
    act(() => setArmLang('es'));
    expect(planner.container.textContent).toContain('Un plan para tu estilo en la mesa');
    expectNoCyrillic(planner.container, 'ArmPlannerV2 ES');
    act(() => setArmLang('ru'));
    expect(planner.container.textContent).toContain('План под твой стиль на столе');
    planner.unmount();

    const viewer = render(<ArmPlanViewerV2 plan={VIEW_PLAN} />);
    expect(viewer.container.textContent).toContain('Начать неделю');
    act(() => setArmLang('en'));
    expect(viewer.container.textContent).toContain('Start week');
    expect(viewer.container.textContent).not.toContain('Начать неделю');
    act(() => setArmLang('es'));
    expect(viewer.container.textContent).toContain('Iniciar semana');
    expectNoCyrillic(viewer.container, 'ArmPlanViewerV2 ES');
    act(() => setArmLang('ru'));
    expect(viewer.container.textContent).toContain('Начать неделю');
  });

  it('setLocale("en") без ARM-переопределения даёт EN; setLocale("ru") возвращает исходный RU', () => {
    act(() => setLocale('en'));
    for (const fx of FIXTURES) {
      cleanup();
      const view = fx.render();
      expect(view.container.textContent, `${fx.name} via locale`).toContain(fx.en);
      expectNoCyrillic(view.container, `${fx.name} via locale`);
      view.unmount();
    }
    act(() => setLocale('ru'));
    const { container } = render(<ArmAnnotationsPanel plan={ANNOT_PLAN} lines={[]} defaultOpen />);
    expect(container.textContent).toContain('🎥 Заметки и видео к упражнениям');
    expect(container.textContent).toContain('Н1 · с1 · Bench Press');
  });

  it('смена глобального языка сбрасывает ARM-переопределение (ES → setLocale("en") → EN)', () => {
    act(() => setArmLang('es'));
    const { container } = render(<ArmPlanViewerV2 plan={VIEW_PLAN} />);
    expect(container.textContent).toContain('Iniciar semana');
    act(() => setLocale('en'));
    expect(container.textContent).toContain('Start week');
    expectNoCyrillic(container, 'ArmPlanViewerV2 EN after locale switch');
    act(() => setLocale('ru'));
    expect(container.textContent).toContain('Начать неделю');
  });
});
