/**
 * StudioTriggerPoints.tsx — раздел «Триггерные точки» студии «Суставы» (JT W0–W9).
 *
 * 7 вкладок: «Где болит», «Мышцы», «Проверка», «Лечение и упражнения», «Гайды»,
 * «Наука», «Дневник». Данные — локальные (MyofascialPain.com, импорт W1), сеть не
 * используется. Шапка: заголовок, дисклеймер «справочно, не диагноз», счётчики.
 *
 * Только представление и навигация между вкладками; расчёты — в движках
 * `src/engines/studios/trigger-point-*.engine.ts`, данные — в `src/data/myofascial/`.
 */
import React, { useCallback, useMemo, useState } from 'react';
import type { BodyPainRegionId } from '../../../data/myofascial/types';
import { SegTextTabs, Note, EmptyState, SkeletonLines, StageTitle, type SegTabItem } from './StudioKit';
import { useTpI18n } from './trigger-points-i18n';
import { useTpData } from './trigger-points-data';
import { TpMapPanel } from './StudioTriggerPointsMap';
import { TpMusclesPanel } from './StudioTriggerPointsMuscle';
import { TpCheckPanel } from './StudioTriggerPointsCheck';
import { TpExercisesPanel } from './StudioTriggerPointsExercises';
import { TpGuidesPanel } from './StudioTriggerPointsGuides';
import { TpStudiesPanel } from './StudioTriggerPointsStudies';
import { TpDiaryPanel } from './StudioTriggerPointsDiary';
import { StudioJointsDashboard, type JointsExtraSection } from './StudioJointsDashboard';
import './StudioTriggerPoints.css';

const StudioTriggerPoints3D = React.lazy(() => import('./StudioTriggerPoints3D'));
const TP_ONBOARDING_KEY = 'he_tp_onboarding_v1';

export type TpTabId = 'map' | 'muscles' | 'check' | 'exercises' | 'guides' | 'studies' | 'diary';

export interface StudioTriggerPointsProps {
  /** Переход во внешнюю студию/инструмент (Диагностика, Биомеханика, Упражнение). */
  onOpenStudio?: (tab: string) => void;
  /** Переход в другой раздел студии «Суставы» (например, «Движение» из дашборда). */
  onOpenJointsSection?: (section: 'joints' | 'trigger_points' | 'movement') => void;
}

function readOnboardingSeen(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(TP_ONBOARDING_KEY) === '1';
  } catch {
    return false;
  }
}

export const StudioTriggerPoints: React.FC<StudioTriggerPointsProps> = ({ onOpenStudio, onOpenJointsSection }) => {
  const { t } = useTpI18n();
  const data = useTpData();
  const [tab, setTab] = useState<TpTabId>('map');
  const [showDash, setShowDash] = useState(false);
  const [onboardingSeen, setOnboardingSeen] = useState<boolean>(() => readOnboardingSeen());
  const [muscleId, setMuscleId] = useState<string | null>(null);
  const [studySlug, setStudySlug] = useState<string | null>(null);
  const [studyMuscleFilter, setStudyMuscleFilter] = useState<string | null>(null);
  const [guideSlug, setGuideSlug] = useState<string | null>(null);
  const [exerciseFilter, setExerciseFilter] = useState<{ muscleId?: string; query?: string; openSlug?: string }>({});
  const [diaryPrefill, setDiaryPrefill] = useState<BodyPainRegionId[] | undefined>(undefined);
  const [show3d, setShow3d] = useState(false);
  const [highlight3d, setHighlight3d] = useState<string | null>(null);

  const tabs: Array<SegTabItem<TpTabId> & { label: string }> = useMemo(
    () => [
      { id: 'map', label: t('Где болит', 'Where it hurts') },
      { id: 'muscles', label: t('Мышцы', 'Muscles') },
      { id: 'check', label: t('Проверка', 'Check') },
      { id: 'exercises', label: t('Лечение и упражнения', 'Care & exercises') },
      { id: 'guides', label: t('Гайды', 'Guides') },
      { id: 'studies', label: t('Наука', 'Research') },
      { id: 'diary', label: t('Дневник', 'Diary') },
    ],
    [t],
  );

  const openMuscle = useCallback((id: string) => {
    setMuscleId(id);
    setTab('muscles');
  }, []);

  const openStudy = useCallback((slug: string) => {
    setStudySlug(slug);
    setStudyMuscleFilter(null);
    setTab('studies');
  }, []);

  const openGuide = useCallback((slug: string) => {
    setGuideSlug(slug);
    setTab('guides');
  }, []);

  const openExercisesForMuscle = useCallback((id: string) => {
    setExerciseFilter({ muscleId: id });
    setTab('exercises');
  }, []);

  const goDiary = useCallback((areas?: BodyPainRegionId[]) => {
    setDiaryPrefill(areas && areas.length ? areas : undefined);
    setTab('diary');
  }, []);

  const openFromSection = useCallback(
    (section: JointsExtraSection, target?: string) => {
      if (section === 'movement') {
        if (onOpenJointsSection) onOpenJointsSection('movement');
        else onOpenStudio?.('joints_studio');
        return;
      }
      if (section === 'muscles') {
        if (target) setMuscleId(target);
        setTab('muscles');
        return;
      }
      if (section === 'guides') {
        if (target) setGuideSlug(target);
        setTab('guides');
        return;
      }
      if (section === 'studies') {
        if (target) setStudySlug(target);
        setTab('studies');
        return;
      }
      if (section === 'exercises') {
        if (target) setExerciseFilter({ openSlug: target });
        setTab('exercises');
        return;
      }
      setTab(section);
    },
    [onOpenJointsSection, onOpenStudio],
  );

  const dismissOnboarding = useCallback(() => {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(TP_ONBOARDING_KEY, '1');
    } catch {
      /* приватный режим */
    }
    setOnboardingSeen(true);
  }, []);

  const counts = useMemo(() => {
    const c = data.meta?.counts || {};
    return {
      areas: data.locator.areas.length || c.locatorAreas || 16,
      muscles: data.muscles.length || c.muscles || 0,
      trps: data.muscles.reduce((n, m) => n + (m.trpCount || 0), 0) || c.triggerPoints || 0,
      exercises: data.exercises.length || c.exercises || 0,
      guides: data.guides.length || c.guides || 0,
      studies: data.studies.length || c.studies || 0,
    };
  }, [data]);

  const panelId = (id: TpTabId) => `tpt-panel-${id}`;

  return (
    <div className="tp-studio" data-tp-studio="1">
      <StageTitle
        title={t('Триггерные точки', 'Trigger points')}
        hint={t(
          'Миофасциальная боль: где болит → мышцы-кандидаты → проверка → что делать. Данные MyofascialPain.com, всё офлайн.',
          'Myofascial pain: where it hurts → candidate muscles → check → what to do. MyofascialPain.com data, fully offline.',
        )}
      />

      <Note tone="warn">
        {t(
          'Справочно, не диагноз: материалы — копия источника MyofascialPain.com с атрибуцией; при тревожных признаках (слабость, онемение, нарушение функций таза, боль после травмы) обратитесь к врачу.',
          'Reference only, not a diagnosis: content is sourced from MyofascialPain.com with attribution; with red flags (weakness, numbness, bowel/bladder changes, pain after trauma) see a doctor.',
        )}
      </Note>

      <div className="tp-actions tp-actions-wrap">
        <button type="button" className="tp-btn" data-tp-open-dashboard="1" onClick={() => setShowDash((v) => !v)}>
          {showDash
            ? t('Свернуть дашборд студии', 'Collapse studio dashboard')
            : t('Дашборд студии и поиск (⌘K)', 'Studio dashboard & search (⌘K)')}
        </button>
      </div>

      {!onboardingSeen ? (
        <div className="tp-onboarding" data-tp-onboarding="1">
          <p className="tp-sec-title">{t('Как пользоваться разделом (3 шага)', 'How to use this section (3 steps)')}</p>
          <ol className="tp-block-steps">
            <li>
              {t(
                '«Где болит» — выберите область или найдите фразу, чтобы увидеть мышцы-кандидатов.',
                '“Where it hurts” — pick an area or search a phrase to see candidate muscles.',
              )}
            </li>
            <li>
              {t(
                '«Проверка» — 4 шага: области → ощущения → вопросы безопасности → результат; при красном флаге — стоп-экран.',
                '“Check” — 4 steps: areas → feelings → safety questions → result; a red flag stops the check.',
              )}
            </li>
            <li>
              {t(
                'Дневник помогает отслеживать динамику; всё справочно, не диагноз — обсудите с врачом или тренером.',
                'The diary tracks progress; everything is reference only, not a diagnosis — discuss with a doctor or trainer.',
              )}
            </li>
          </ol>
          <div className="tp-actions">
            <button type="button" className="tp-btn" onClick={dismissOnboarding}>
              {t('Понятно, больше не показывать', 'Got it, do not show again')}
            </button>
          </div>
        </div>
      ) : null}

      {showDash && !data.loading ? (
        <StudioJointsDashboard
          counts={data.meta?.counts}
          searchData={{
            muscles: data.muscles,
            locator: data.locator,
            studies: data.studies,
            exercises: data.exercises,
            guides: data.guides,
          }}
          onOpenSection={openFromSection}
          onClose={() => setShowDash(false)}
        />
      ) : null}

      <div className="tp-counters" role="group" aria-label={t('Счётчики раздела', 'Section counters')}>
        <span className="tp-counter" data-tp-counter="areas">
          <b>{counts.areas}</b> {t('областей', 'areas')}
        </span>
        <span className="tp-counter" data-tp-counter="muscles">
          <b>{counts.muscles}</b> {t('мышц', 'muscles')}
        </span>
        <span className="tp-counter" data-tp-counter="trps">
          <b>{counts.trps}</b> {t('триггерных точек', 'trigger points')}
        </span>
        <span className="tp-counter" data-tp-counter="exercises">
          <b>{counts.exercises}</b> {t('упражнений', 'exercises')}
        </span>
        <span className="tp-counter" data-tp-counter="guides">
          <b>{counts.guides}</b> {t('гайдов', 'guides')}
        </span>
        <span className="tp-counter" data-tp-counter="studies">
          <b>{counts.studies}</b> {t('исследований', 'studies')}
        </span>
      </div>

      {data.loading ? (
        <SkeletonLines lines={4} label={t('Загрузка данных раздела', 'Loading section data')} />
      ) : data.error ? (
        <EmptyState title={t('Не удалось загрузить данные раздела', 'Could not load section data')} hint={data.error} />
      ) : (
        <>
          <SegTextTabs<TpTabId>
            items={tabs}
            value={tab}
            onChange={setTab}
            ariaLabel={t('Вкладки раздела «Триггерные точки»', 'Trigger points tabs')}
            idPrefix="tpt"
          />

          <div
            id={panelId('map')}
            role="tabpanel"
            aria-labelledby="tpt-tab-map"
            hidden={tab !== 'map'}
            className="tp-panel"
            data-tp-panel="map"
          >
            {tab === 'map' ? (
              <TpMapPanel
                locator={data.locator}
                muscles={data.muscles}
                musclesById={data.musclesById}
                diagnose={data.diagnose}
                onOpenMuscle={openMuscle}
                onOpenCheck={() => setTab('check')}
                onOpenGuide={openGuide}
              />
            ) : null}
          </div>

          <div
            id={panelId('muscles')}
            role="tabpanel"
            aria-labelledby="tpt-tab-muscles"
            hidden={tab !== 'muscles'}
            className="tp-panel"
            data-tp-panel="muscles"
          >
            {tab === 'muscles' ? (
              <>
                {show3d ? (
                  <React.Suspense
                    fallback={<SkeletonLines lines={4} label={t('Загрузка 3D-атласа', 'Loading 3D atlas')} />}
                  >
                    <StudioTriggerPoints3D highlightSlug={highlight3d} onClose={() => setShow3d(false)} />
                  </React.Suspense>
                ) : null}
                <TpMusclesPanel
                  muscles={data.muscles}
                  musclesById={data.musclesById}
                  studies={data.studies}
                  initialMuscleId={muscleId}
                  onSelectMuscle={setMuscleId}
                  onOpenStudy={openStudy}
                  onOpenGuide={openGuide}
                  onOpenExercisesForMuscle={openExercisesForMuscle}
                  onOpenStudio={onOpenStudio}
                  onOpen3D={(slug) => {
                    setHighlight3d(slug || null);
                    setShow3d(true);
                  }}
                />
              </>
            ) : null}
          </div>

          <div
            id={panelId('check')}
            role="tabpanel"
            aria-labelledby="tpt-tab-check"
            hidden={tab !== 'check'}
            className="tp-panel"
            data-tp-panel="check"
          >
            {tab === 'check' ? (
              <TpCheckPanel
                locator={data.locator}
                musclesById={data.musclesById}
                onOpenMuscle={openMuscle}
                onOpenStudio={onOpenStudio}
                onGoDiary={goDiary}
              />
            ) : null}
          </div>

          <div
            id={panelId('exercises')}
            role="tabpanel"
            aria-labelledby="tpt-tab-exercises"
            hidden={tab !== 'exercises'}
            className="tp-panel"
            data-tp-panel="exercises"
          >
            {tab === 'exercises' ? (
              <TpExercisesPanel
                exercises={data.exercises}
                musclesById={data.musclesById}
                treat={data.treat}
                initialFilter={exerciseFilter}
                onOpenMuscle={openMuscle}
                onOpenStudio={onOpenStudio}
              />
            ) : null}
          </div>

          <div
            id={panelId('guides')}
            role="tabpanel"
            aria-labelledby="tpt-tab-guides"
            hidden={tab !== 'guides'}
            className="tp-panel"
            data-tp-panel="guides"
          >
            {tab === 'guides' ? (
              <TpGuidesPanel
                guides={data.guides}
                initialSlug={guideSlug}
                onSlugChange={setGuideSlug}
                onOpenMuscle={openMuscle}
                onOpenStudy={openStudy}
              />
            ) : null}
          </div>

          <div
            id={panelId('studies')}
            role="tabpanel"
            aria-labelledby="tpt-tab-studies"
            hidden={tab !== 'studies'}
            className="tp-panel"
            data-tp-panel="studies"
          >
            {tab === 'studies' ? (
              <TpStudiesPanel
                studies={data.studies}
                musclesById={data.musclesById}
                initialSlug={studySlug}
                initialMuscleId={studyMuscleFilter}
                onSlugChange={setStudySlug}
                onOpenMuscle={openMuscle}
              />
            ) : null}
          </div>

          <div
            id={panelId('diary')}
            role="tabpanel"
            aria-labelledby="tpt-tab-diary"
            hidden={tab !== 'diary'}
            className="tp-panel"
            data-tp-panel="diary"
          >
            {tab === 'diary' ? (
              <TpDiaryPanel musclesById={data.musclesById} initialAreas={diaryPrefill} onOpenMuscle={openMuscle} />
            ) : null}
          </div>
        </>
      )}

      <p className="tp-source">
        {t(
          'Источник данных: MyofascialPain.com (Marcus Yu Bin Pai) — тексты и медиа с атрибуцией; ссылки на оригинал — в досье.',
          'Data source: MyofascialPain.com (Marcus Yu Bin Pai) — texts and media with attribution; original links are in each dossier.',
        )}
      </p>
    </div>
  );
};

export default StudioTriggerPoints;
