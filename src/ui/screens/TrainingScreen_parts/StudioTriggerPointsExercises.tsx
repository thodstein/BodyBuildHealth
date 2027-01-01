/**
 * StudioTriggerPointsExercises.tsx — вкладка «Лечение и упражнения» (JT W7).
 *
 *  - «Упражнения» (258): название, шаги, доза, осторожности, прогрессия/регрессия,
 *    постер и локальное видео (`preload="none"`), целевые мышцы, ссылка на оригинал;
 *    поиск/фильтр по мышце и области; связка с нашим каталогом (студия «Упражнение»);
 *  - «Лечение (Treat)»: 6 страниц референса (self-care, non-pharm, medications,
 *    interventional, exercise traffic light, обзор) с дисклеймером «справочно, не назначение».
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { TpContentFile, TpExerciseDef, TriggerMuscleDef } from '../../../data/myofascial/types';
import { EXERCISE_REGION_RU } from '../../../data/myofascial/mapping';
import { EmptyState, Field, Note, Worksheet } from './StudioKit';
import { TpBlocks } from './StudioTriggerPointsBlocks';
import { useTpI18n } from './trigger-points-i18n';

export interface TpExercisesPanelProps {
  exercises: TpExerciseDef[];
  musclesById: Map<string, TriggerMuscleDef>;
  treat: TpContentFile;
  initialFilter?: { muscleId?: string; query?: string; openSlug?: string };
  onOpenMuscle: (id: string) => void;
  onOpenStudio?: (tab: string) => void;
}

const PAGE = 20;

function norm(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const REGION_KEYS = Object.keys(EXERCISE_REGION_RU);

export const TpExercisesPanel: React.FC<TpExercisesPanelProps> = ({
  exercises,
  musclesById,
  treat,
  initialFilter,
  onOpenMuscle,
  onOpenStudio,
}) => {
  const { t, locale } = useTpI18n();
  const [sub, setSub] = useState<'exercises' | 'treat'>('exercises');
  const [query, setQuery] = useState(initialFilter?.query || '');
  const [regionKey, setRegionKey] = useState<string | null>(null);
  const [muscleId, setMuscleId] = useState<string | null>(initialFilter?.muscleId || null);
  const [visible, setVisible] = useState(PAGE);
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const [treatSlug, setTreatSlug] = useState<string>('index');

  useEffect(() => {
    if (initialFilter?.muscleId) {
      setMuscleId(initialFilter.muscleId);
      setQuery('');
      setRegionKey(null);
      setVisible(PAGE);
    }
    if (initialFilter?.query !== undefined && initialFilter.query !== '') setQuery(initialFilter.query);
    if (initialFilter?.openSlug) {
      const target = exercises.find((e) => e.slug === initialFilter.openSlug);
      setMuscleId(null);
      setRegionKey(null);
      setQuery(target ? target.name : initialFilter.openSlug);
      setOpenSlug(initialFilter.openSlug);
      setVisible(PAGE);
    }
  }, [initialFilter, exercises]);

  const tokens = useMemo(() => {
    const n = norm(query);
    return n ? n.split(/\s+/).filter((x) => x.length >= 2) : [];
  }, [query]);

  const filtered = useMemo(() => {
    return exercises.filter((e) => {
      if (muscleId && !e.muscleIds.includes(muscleId)) return false;
      if (regionKey && !(e.regionKeys || []).includes(regionKey)) return false;
      if (tokens.length > 0) {
        const blob = norm([e.name, e.description || '', ...e.steps, ...(e.regionKeys || []), ...e.muscleIds].join(' '));
        if (!tokens.every((tk) => blob.includes(tk))) return false;
      }
      return true;
    });
  }, [exercises, muscleId, regionKey, tokens]);

  const muscleName = (id: string) => {
    const m = musclesById.get(id);
    return m ? (locale === 'en' ? m.name : m.nameRu || m.name) : id;
  };

  const treatPage = treat.pages.find((p) => p.slug === treatSlug) || treat.pages[0];
  const treatLabels: Record<string, string> = {
    index: t('Обзор', 'Overview'),
    'self-care': t('Самопомощь', 'Self-care'),
    'non-pharm': t('Без лекарств', 'Non-pharmacological'),
    medications: t('Лекарства', 'Medications'),
    interventional: t('Инъекции и процедуры', 'Interventional'),
    'exercise-traffic-light': t('Светофор нагрузки', 'Exercise traffic light'),
  };

  return (
    <div className="tp-exercises" data-tp-sub={sub}>
      <div
        className="tp-subtabs"
        role="tablist"
        aria-label={t('Подразделы лечения и упражнений', 'Care & exercises subsections')}
      >
        <button
          type="button"
          role="tab"
          aria-selected={sub === 'exercises'}
          className="tp-subtab"
          onClick={() => setSub('exercises')}
        >
          {t(`Упражнения (${exercises.length})`, `Exercises (${exercises.length})`)}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sub === 'treat'}
          className="tp-subtab"
          onClick={() => setSub('treat')}
        >
          {t('Лечение (справочно)', 'Care (reference)')}
        </button>
      </div>

      {sub === 'exercises' ? (
        <Worksheet
          label={t('Упражнения', 'Exercises')}
          desc={t(
            'Из справочника MyofascialPain.com: шаги, доза и частота — как в источнике. Не назначение.',
            'From MyofascialPain.com: steps, dose and frequency as in the source. Not a prescription.',
          )}
        >
          <Field label={t('Поиск упражнения', 'Search exercises')} htmlFor="tp-ex-search">
            <input
              id="tp-ex-search"
              className="tp-input"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisible(PAGE);
              }}
              placeholder={t('растяжка шеи, мяч, eccentrics…', 'neck stretch, ball, eccentrics…')}
              autoComplete="off"
            />
          </Field>

          <div className="tp-chiprow" role="group" aria-label={t('Область упражнения', 'Exercise region')}>
            <button
              type="button"
              className="tp-chip"
              aria-pressed={regionKey === null}
              onClick={() => {
                setRegionKey(null);
                setVisible(PAGE);
              }}
            >
              {t('Все области', 'All regions')}
            </button>
            {REGION_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                className="tp-chip"
                aria-pressed={regionKey === k}
                onClick={() => {
                  setRegionKey(regionKey === k ? null : k);
                  setVisible(PAGE);
                }}
              >
                {EXERCISE_REGION_RU[k]}
              </button>
            ))}
          </div>

          {muscleId ? (
            <p className="tp-count">
              {t('Мышца:', 'Muscle:')} <b>{muscleName(muscleId)}</b>{' '}
              <button type="button" className="tp-linkbtn" onClick={() => setMuscleId(null)}>
                {t('сбросить', 'clear')}
              </button>
            </p>
          ) : null}

          <p className="tp-count" role="status">
            {t(`Найдено: ${filtered.length}`, `Found: ${filtered.length}`)}
          </p>

          {filtered.length === 0 ? (
            <EmptyState
              title={t('Упражнения не найдены', 'No exercises found')}
              hint={t('Измените запрос или сбросьте фильтры.', 'Change the query or clear the filters.')}
            />
          ) : (
            <>
              <ul className="tp-ex-list">
                {filtered.slice(0, visible).map((e) => {
                  const open = openSlug === e.slug;
                  return (
                    <li key={e.slug} className="tp-ex-card" data-tp-exercise={e.slug}>
                      <div className="tp-ex-head">
                        <button
                          type="button"
                          className="tp-ex-title"
                          aria-expanded={open}
                          onClick={() => setOpenSlug(open ? null : e.slug)}
                        >
                          {e.name}
                        </button>
                        {e.regionLabel ? <span className="tp-tag">{e.regionLabel}</span> : null}
                      </div>
                      {e.description ? <p className="tp-ex-desc">{e.description}</p> : null}
                      {e.dose ? (
                        <p className="tp-ex-dose">
                          <b>{t('Доза (источник):', 'Dose (source):')}</b> {e.dose}
                        </p>
                      ) : null}
                      {open ? (
                        <div className="tp-ex-body">
                          {e.poster && !e.video ? (
                            <img className="tp-ex-poster" src={e.poster} alt={e.name} loading="lazy" decoding="async" />
                          ) : null}
                          {e.video ? (
                            <video
                              className="tp-video"
                              controls
                              preload="none"
                              poster={e.poster || undefined}
                              width={640}
                              height={360}
                              aria-label={t(`Видео: ${e.name}`, `Video: ${e.name}`)}
                            >
                              <source src={e.video} type="video/mp4" />
                            </video>
                          ) : null}
                          {e.steps.length > 0 ? (
                            <>
                              <p className="tp-trp-sub">{t('Как выполнять', 'How to do it')}</p>
                              <ol className="tp-block-steps">
                                {e.steps.map((st, i) => (
                                  <li key={i}>{st}</li>
                                ))}
                              </ol>
                            </>
                          ) : null}
                          {e.cautions.length > 0 ? (
                            <>
                              <p className="tp-trp-sub">{t('Осторожности', 'Cautions')}</p>
                              <ul className="tp-block-list">
                                {e.cautions.map((c, i) => (
                                  <li key={i}>{c}</li>
                                ))}
                              </ul>
                            </>
                          ) : null}
                          {e.regression ? (
                            <p className="tp-ex-row">
                              <b>{t('Проще:', 'Regression:')}</b> {e.regression}
                            </p>
                          ) : null}
                          {e.progression ? (
                            <p className="tp-ex-row">
                              <b>{t('Сложнее:', 'Progression:')}</b> {e.progression}
                            </p>
                          ) : null}
                          {e.evidence ? (
                            <p className="tp-ex-row">
                              <b>{t('Обоснование:', 'Evidence:')}</b> {e.evidence}
                            </p>
                          ) : null}
                          <div className="tp-chiprow" role="group" aria-label={t('Целевые мышцы', 'Target muscles')}>
                            {e.muscleIds.map((id) => (
                              <button key={id} type="button" className="tp-chip" onClick={() => onOpenMuscle(id)}>
                                {muscleName(id)}
                              </button>
                            ))}
                          </div>
                          <div className="tp-actions tp-actions-wrap">
                            <a className="tp-linkbtn" href={e.sourceUrl} target="_blank" rel="noopener noreferrer">
                              {t('Оригинал на MyofascialPain.com', 'Original on MyofascialPain.com')} ↗
                            </a>
                            {onOpenStudio ? (
                              <button
                                type="button"
                                className="tp-linkbtn"
                                onClick={() => onOpenStudio('exercise_studio')}
                              >
                                {t('Взять в студию «Упражнение»', 'Open in Exercise studio')}
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {filtered.length > visible ? (
                <div className="tp-actions">
                  <button type="button" className="tp-btn" onClick={() => setVisible((v) => v + PAGE)}>
                    {t(`Показать ещё (${filtered.length - visible})`, `Show more (${filtered.length - visible})`)}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </Worksheet>
      ) : (
        <Worksheet
          label={t('Лечение (Treat)', 'Care (Treat)')}
          desc={t(
            'Справочные материалы MyofascialPain.com; не назначение и не инструкция по применению. Никаких дозировок в формате назначения.',
            'Reference materials from MyofascialPain.com; not a prescription or instruction for use.',
          )}
        >
          <Note tone="warn">
            {t(
              'Справочно, не назначение: лекарства и процедуры обсуждайте с врачом; дозы в формате инструкции не приводятся.',
              'Reference only, not a prescription: discuss medications and procedures with a doctor.',
            )}
          </Note>
          <div className="tp-chiprow" role="tablist" aria-label={t('Страницы лечения', 'Care pages')}>
            {treat.pages.map((p) => (
              <button
                key={p.slug}
                type="button"
                role="tab"
                aria-selected={treatSlug === p.slug}
                className="tp-chip"
                onClick={() => setTreatSlug(p.slug)}
              >
                {treatLabels[p.slug] || p.title}
              </button>
            ))}
          </div>
          {treatPage ? (
            <div className="tp-treat-page" data-tp-treat={treatPage.slug}>
              <p className="tp-sec-title">{treatPage.title}</p>
              {treatPage.summary ? <p className="tp-block-p">{treatPage.summary}</p> : null}
              <TpBlocks blocks={treatPage.blocks} onMuscle={onOpenMuscle} />
              <p className="tp-source">
                <a href={treatPage.sourceUrl} target="_blank" rel="noopener noreferrer">
                  MyofascialPain.com — {treatPage.title} ↗
                </a>
              </p>
            </div>
          ) : (
            <EmptyState title={t('Страницы лечения не импортированы', 'Care pages were not imported')} />
          )}
        </Worksheet>
      )}
    </div>
  );
};
