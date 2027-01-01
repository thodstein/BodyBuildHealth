/**
 * trigger-points-data.ts — хук загрузки данных раздела «Триггерные точки».
 *
 * Грузит локальные JSON (ленивые динамические импорты из data/myofascial/loader)
 * один раз на монтирование; сети нет. Возвращает стабильный снимок данных и
 * индекс мышц по id.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  loadTpDiagnose,
  loadTpExercises,
  loadTpGuidesIndex,
  loadTpLocator,
  loadTpMeta,
  loadTpMuscles,
  loadTpStudies,
  loadTpTreate,
} from '../../../data/myofascial/loader';
import type {
  GuideIndexEntry,
  LocatorData,
  StudyDef,
  TpContentFile,
  TpExerciseDef,
  TpMeta,
  TriggerMuscleDef,
} from '../../../data/myofascial/types';

export interface TpDataState {
  loading: boolean;
  error: string | null;
  muscles: TriggerMuscleDef[];
  musclesById: Map<string, TriggerMuscleDef>;
  locator: LocatorData;
  studies: StudyDef[];
  exercises: TpExerciseDef[];
  guides: GuideIndexEntry[];
  diagnose: TpContentFile;
  treat: TpContentFile;
  meta: TpMeta | null;
}

const EMPTY: Omit<TpDataState, 'loading' | 'error'> = {
  muscles: [],
  musclesById: new Map(),
  locator: { areas: [] },
  studies: [],
  exercises: [],
  guides: [],
  diagnose: { pages: [] },
  treat: { pages: [] },
  meta: null,
};

export function useTpData(): TpDataState {
  const [state, setState] = useState<{ loading: boolean; error: string | null }>({ loading: true, error: null });
  const [data, setData] = useState<Omit<TpDataState, 'loading' | 'error'>>(EMPTY);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [muscles, locator, studies, exercises, guides, diagnose, treat, meta] = await Promise.all([
          loadTpMuscles(),
          loadTpLocator(),
          loadTpStudies(),
          loadTpExercises(),
          loadTpGuidesIndex(),
          loadTpDiagnose(),
          loadTpTreate(),
          loadTpMeta().catch(() => null),
        ]);
        if (!alive) return;
        setData({
          muscles,
          musclesById: new Map(muscles.map((m) => [m.id, m])),
          locator,
          studies,
          exercises,
          guides,
          diagnose,
          treat,
          meta,
        });
        setState({ loading: false, error: null });
      } catch (e) {
        if (!alive) return;
        setState({ loading: false, error: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return useMemo(() => ({ ...data, loading: state.loading, error: state.error }), [data, state]);
}
