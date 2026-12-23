/** LibraryZone.tsx — зона «Библиотека» тренировочного блока.
 * Единый каталог тренировочных процессов: циклы (LMS + арм + ТА/стронг + кардио + единоборства),
 * программы, «мои тренировки», методики и каталог упражнений.
 * Содержимое зоны — ровно эти 5 вкладок; нигде больше они не рендерятся. */
import React from 'react';
import './library-zone.css';
import { InfoErrorBoundary } from '../../components/InfoErrorBoundary';
import { useDataLink } from '../../../core/data-link';
import { CycleCatalog } from './CycleCatalog';
import type { TrainingOutput, WorkoutLog } from '../../../core/types';
import type { StrengthStats } from '../../../engines/strength-diary.engine';
import { MethodsTab } from './MethodsTab';
import { ProgramsTab } from './ProgramsTab';
import ExerciseLabCatalog from './ExerciseLabCatalog';
import { MyTrainingTab } from './MyTrainingTab';
import type { TrainingTab } from './shared';
import { LMS_CYCLES } from '../../../data/lms-cycles/lms-cycle-index';
import { ARM_CYCLE_LIBRARY } from '../../../engines/arm/arm-cycle-library.engine';
import { SS_CYCLES } from '../../../data/ss-cycles/ss-cycle-index';
import { CARDIO_CYCLES } from '../../../data/cardio-cycles/cardio-cycle-index';
import { COMBAT_CYCLE_LIBRARY } from '../../../engines/combat/combat-cycle-library';
import { FULL_PROGRAM_LIBRARY } from '../../../engines/complete-program-library.engine';
import { WOMENS_PROGRAMS, CUSTOM_PROGRAMS, ORIGINAL_PROGRAMS } from './programs-data';
import { getBbCycleLibraryPrograms } from './manual-library-sources';
import { getTrainingMethods } from '../../../engines/training-methodology.engine';
import { EXERCISE_CATALOG_FULL } from '../../../core/exercise-catalog';

type CustomEx = { name: string; sets: number; reps: number; rir: number };

interface Props {
  tab: TrainingTab;
  linked: ReturnType<typeof useDataLink>;
  trainingOutput: TrainingOutput | null;
  diaryStats: StrengthStats[];
  historyWorkouts: WorkoutLog[];
  goal: string;
  level: string;
  daysPerWeek: number;
  recovery: number;
  fatigue: number;
  appliedMethods: Record<string, string>;
  setAppliedMethods: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  applyMethodComposition: () => void;
  goPlannerManual: () => void;
  selectedProgram: string | null;
  setSelectedProgram: (id: string | null) => void;
  customExercises: CustomEx[];
  setCustomExercises: React.Dispatch<React.SetStateAction<CustomEx[]>>;
  mesoLength: number;
  onLoadToConstructor?: () => void;
}

interface TabMeta {
  icon: string;
  title: string;
  desc: string;
}

const TAB_META: Record<string, TabMeta> = {
  library: {
    icon: '📖',
    title: 'Каталог циклов',
    desc: 'Готовые циклы ПЛ, ББ, армрестлинга, ТА/стронга, кардио и единоборств — фильтры, избранное и раскладка по неделям.',
  },
  programs: {
    icon: '📚',
    title: 'Программы',
    desc: 'Полные программы по неделям и дням: поиск, избранное, превью дней и загрузка в конструктор.',
  },
  mytraining: {
    icon: '⭐',
    title: 'Мои тренировки',
    desc: 'Свои упражнения, сохранённые планы и циклы, прогресс из дневника.',
  },
  methods: {
    icon: '🧠',
    title: 'Методики',
    desc: 'Техники интенсификации и периодизации, анализ своих данных и ориентиры объёма MEV / MAV / MRV.',
  },
  exercises: {
    icon: '🏋️',
    title: 'Упражнения',
    desc: 'Каталог упражнений с биомеханикой, техникой, рисками и заменами.',
  },
};

/** Сводка объёма библиотеки — считается один раз из тех же источников, что и разделы. */
function libraryTotals(): { cycles: number; programs: number; methods: number; exercises: number } {
  const programIds = new Set<string>();
  for (const p of [
    ...FULL_PROGRAM_LIBRARY,
    ...WOMENS_PROGRAMS,
    ...CUSTOM_PROGRAMS,
    ...ORIGINAL_PROGRAMS,
    ...getBbCycleLibraryPrograms(),
  ]) {
    if (p && p.id) programIds.add(p.id);
  }
  return {
    cycles:
      LMS_CYCLES.length +
      ARM_CYCLE_LIBRARY.length +
      SS_CYCLES.length +
      CARDIO_CYCLES.length +
      COMBAT_CYCLE_LIBRARY.length,
    programs: programIds.size,
    methods: getTrainingMethods().length,
    exercises: EXERCISE_CATALOG_FULL.length,
  };
}

export const LibraryZone: React.FC<Props> = (p) => {
  const cur = TAB_META[p.tab] || TAB_META.library;
  const totals = React.useMemo(libraryTotals, []);

  return (
    <div className="train-library ath-scope" data-lib-tab={p.tab}>
      <section className="lib-hero" data-lib-hero={p.tab} aria-label={`Раздел библиотеки: ${cur.title}`}>
        <div className="lib-hero-main">
          <span className="lib-hero-icon" aria-hidden="true">
            {cur.icon}
          </span>
          <div className="lib-hero-copy">
            <div className="lib-hero-title" role="heading" aria-level={3}>
              {cur.title}
            </div>
            <div className="lib-hero-desc">{cur.desc}</div>
          </div>
        </div>
        <span className="lib-hero-chip">Раздел: {cur.title}</span>
        <div className="lib-hero-stats" aria-label="Объём библиотеки">
          <span className="lib-hero-stat">
            <b>{totals.cycles}</b> циклов
          </span>
          <span className="lib-hero-stat">
            <b>{totals.programs}</b> программ
          </span>
          <span className="lib-hero-stat">
            <b>{totals.methods}</b> методик
          </span>
          <span className="lib-hero-stat">
            <b>{totals.exercises}</b> упражнений
          </span>
        </div>
      </section>

      {p.tab === 'library' && (
        <InfoErrorBoundary label="Каталог циклов">
          <CycleCatalog goal={p.goal} level={p.level} daysPerWeek={p.daysPerWeek} linked={p.linked} />
        </InfoErrorBoundary>
      )}
      {p.tab === 'programs' && (
        <InfoErrorBoundary label="Программы">
          <ProgramsTab
            selectedProgram={p.selectedProgram}
            setSelectedProgram={p.setSelectedProgram}
            onAddToMyTraining={(exs) => p.setCustomExercises((prev) => [...prev, ...exs])}
            onLoadToConstructor={(prog) => {
              p.setCustomExercises((prev) => [...prev, ...(prog.exercises || [])]);
            }}
            goPlannerManual={p.goPlannerManual}
          />
        </InfoErrorBoundary>
      )}
      {p.tab === 'mytraining' && (
        <InfoErrorBoundary label="Мои тренировки">
          <MyTrainingTab
            customExercises={p.customExercises}
            setCustomExercises={p.setCustomExercises}
            goal={p.goal}
            level={p.level}
            daysPerWeek={p.daysPerWeek}
            mesoLength={p.mesoLength}
            onLoadToConstructor={(plan) => {
              p.setCustomExercises((prev) => [...prev, ...(plan.exercises || [])]);
              p.onLoadToConstructor?.();
            }}
          />
        </InfoErrorBoundary>
      )}
      {p.tab === 'methods' && (
        <InfoErrorBoundary label="Методы">
          <MethodsTab
            linked={p.linked}
            trainingOutput={p.trainingOutput}
            diaryStats={p.diaryStats}
            historyWorkouts={p.historyWorkouts}
            goal={p.goal}
            level={p.level}
            daysPerWeek={p.daysPerWeek}
            recovery={p.recovery}
            fatigue={p.fatigue}
            appliedMethods={p.appliedMethods}
            onToggleMethod={(name, category) =>
              p.setAppliedMethods((prev) => {
                const next = { ...prev };
                if (next[category] === name) delete next[category];
                else next[category] = name;
                return next;
              })
            }
            onApplyComposition={() => {
              p.applyMethodComposition();
              p.goPlannerManual();
            }}
          />
        </InfoErrorBoundary>
      )}
      {p.tab === 'exercises' && (
        <InfoErrorBoundary label="Упражнения">
          <ExerciseLabCatalog />
        </InfoErrorBoundary>
      )}
    </div>
  );
};
