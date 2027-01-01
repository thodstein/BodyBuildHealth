/**
 * StudioTriggerPointsStudies.tsx — вкладка «Наука» (JT W6): 547 исследований.
 *
 * Поиск и фильтры (тип дизайна, тема, мышца, сортировка), карточка исследования
 * (название, авторы, журнал, год, тип, темы, DOI, резюме, мышцы, ссылка на оригинал).
 * Числовой «evidence score» референса не копируется — показываем тип дизайна и год.
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { StudyDef, TriggerMuscleDef } from '../../../data/myofascial/types';
import {
  filterStudies,
  studyCitationLine,
  studyDoiUrl,
  studyTopicFacets,
  studyTypeFacets,
  studyTypeLabel,
  type StudySort,
} from '../../../engines/studios/trigger-point-evidence.engine';
import { EmptyState, Field, Note, StageTitle, StatusTag, Worksheet } from './StudioKit';
import { useTpI18n } from './trigger-points-i18n';

export interface TpStudiesPanelProps {
  studies: StudyDef[];
  musclesById: Map<string, TriggerMuscleDef>;
  initialSlug?: string | null;
  initialMuscleId?: string | null;
  onSlugChange?: (slug: string | null) => void;
  onOpenMuscle: (id: string) => void;
}

const PAGE = 30;

export const TpStudiesPanel: React.FC<TpStudiesPanelProps> = ({
  studies,
  musclesById,
  initialSlug,
  initialMuscleId,
  onSlugChange,
  onOpenMuscle,
}) => {
  const { t, locale } = useTpI18n();
  const [query, setQuery] = useState('');
  const [type, setType] = useState<string | null>(null);
  const [topic, setTopic] = useState<string | null>(null);
  const [muscleId, setMuscleId] = useState<string | null>(initialMuscleId || null);
  const [sort, setSort] = useState<StudySort>('year_desc');
  const [visible, setVisible] = useState(PAGE);
  const [focusSlug, setFocusSlug] = useState<string | null>(initialSlug || null);

  useEffect(() => {
    if (initialSlug) setFocusSlug(initialSlug);
  }, [initialSlug]);

  useEffect(() => {
    if (initialMuscleId !== undefined) {
      setMuscleId(initialMuscleId);
      setFocusSlug(null);
    }
  }, [initialMuscleId]);

  const types = useMemo(() => studyTypeFacets(studies), [studies]);
  const topics = useMemo(() => studyTopicFacets(studies).slice(0, 15), [studies]);

  const filtered = useMemo(
    () =>
      filterStudies(studies, {
        query,
        studyType: type,
        topic,
        muscleId,
        sort,
      }),
    [studies, query, type, topic, muscleId, sort],
  );

  const focus = focusSlug ? studies.find((s) => s.slug === focusSlug) : undefined;

  const openStudy = (slug: string | null) => {
    setFocusSlug(slug);
    onSlugChange?.(slug);
  };

  const muscleName = (id: string) => {
    const m = musclesById.get(id);
    return m ? (locale === 'en' ? m.name : m.nameRu || m.name) : id;
  };

  if (focus) {
    const doiUrl = studyDoiUrl(focus);
    return (
      <div className="tp-study" data-tp-study={focus.slug}>
        <button type="button" className="tp-linkbtn tp-back" onClick={() => openStudy(null)}>
          ← {t('К списку исследований', 'Back to studies')}
        </button>
        <StageTitle
          title={focus.title}
          hint={[focus.authors.join(', '), focus.journal, focus.year ? String(focus.year) : '']
            .filter(Boolean)
            .join(' · ')}
        />
        <div className="tp-chiprow">
          {focus.studyType ? <StatusTag tone="signal">{studyTypeLabel(focus.studyType, locale)}</StatusTag> : null}
          {focus.year ? <StatusTag>{focus.year}</StatusTag> : null}
          {focus.topics.map((tp) => (
            <StatusTag key={tp}>{tp}</StatusTag>
          ))}
        </div>
        {focus.summary ? <p className="tp-study-summary">{focus.summary}</p> : null}
        <Note>
          {t(
            'Резюме — из карточки источника; полный текст и дизайн — по ссылке на оригинал. Не диагноз и не назначение.',
            'Summary from the source card; see the original for the full text and design. Not a diagnosis or prescription.',
          )}
        </Note>
        <div className="tp-actions tp-actions-wrap">
          {doiUrl ? (
            <a className="tp-btn" href={doiUrl} target="_blank" rel="noopener noreferrer">
              DOI ↗
            </a>
          ) : null}
          <a className="tp-linkbtn" href={focus.sourceUrl} target="_blank" rel="noopener noreferrer">
            MyofascialPain.com ↗
          </a>
        </div>
        {focus.muscleIds.length > 0 ? (
          <div className="tp-chiprow" role="group" aria-label={t('Мышцы исследования', 'Study muscles')}>
            {focus.muscleIds.map((id) => (
              <button key={id} type="button" className="tp-chip" onClick={() => onOpenMuscle(id)}>
                {muscleName(id)}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="tp-studies">
      <Worksheet
        label={t(`Наука (${studies.length})`, `Research (${studies.length})`)}
        desc={t(
          '547 карточек: тип дизайна и год вместо «рейтинга доказательности»; поиск, фильтры и сортировка.',
          '547 cards: study design and year instead of an “evidence score”; search, filters and sort.',
        )}
      >
        <Field label={t('Поиск по исследованиям', 'Search studies')} htmlFor="tp-study-search">
          <input
            id="tp-study-search"
            className="tp-input"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisible(PAGE);
            }}
            placeholder={t('dry needling, trapezius, DOI, автор…', 'dry needling, trapezius, DOI, author…')}
            autoComplete="off"
          />
        </Field>

        <div className="tp-chiprow" role="group" aria-label={t('Тип дизайна', 'Study design')}>
          <button
            type="button"
            className="tp-chip"
            aria-pressed={type === null}
            onClick={() => {
              setType(null);
              setVisible(PAGE);
            }}
          >
            {t('Все типы', 'All designs')}
          </button>
          {types.slice(0, 12).map((f) => (
            <button
              key={f.value}
              type="button"
              className="tp-chip"
              aria-pressed={type === f.value}
              onClick={() => {
                setType(type === f.value ? null : f.value);
                setVisible(PAGE);
              }}
            >
              {studyTypeLabel(f.value, locale)} · {f.count}
            </button>
          ))}
        </div>

        <div className="tp-chiprow" role="group" aria-label={t('Тема', 'Topic')}>
          <button
            type="button"
            className="tp-chip"
            aria-pressed={topic === null}
            onClick={() => {
              setTopic(null);
              setVisible(PAGE);
            }}
          >
            {t('Все темы', 'All topics')}
          </button>
          {topics.map((f) => (
            <button
              key={f.value}
              type="button"
              className="tp-chip"
              aria-pressed={topic === f.value}
              onClick={() => {
                setTopic(topic === f.value ? null : f.value);
                setVisible(PAGE);
              }}
            >
              {f.value} · {f.count}
            </button>
          ))}
        </div>

        <div className="tp-chiprow" role="group" aria-label={t('Сортировка', 'Sort')}>
          {(
            [
              ['year_desc', t('Новые сверху', 'Newest first')],
              ['year_asc', t('Старые сверху', 'Oldest first')],
              ['title', t('По названию', 'By title')],
              ['type', t('По типу', 'By design')],
            ] as Array<[StudySort, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="tp-chip"
              aria-pressed={sort === key}
              onClick={() => setSort(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {muscleId ? (
          <p className="tp-count">
            {t('Фильтр по мышце:', 'Muscle filter:')} <b>{muscleName(muscleId)}</b>{' '}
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
            title={t('Исследований не найдено', 'No studies found')}
            hint={t('Измените запрос или сбросьте фильтры.', 'Change the query or clear the filters.')}
          />
        ) : (
          <>
            <ul className="tp-study-list">
              {filtered.slice(0, visible).map((s) => {
                const doiUrl = studyDoiUrl(s);
                return (
                  <li key={s.slug} className="tp-study-card" data-tp-study-card={s.slug}>
                    <button type="button" className="tp-study-title" onClick={() => openStudy(s.slug)}>
                      {s.title}
                    </button>
                    <p className="tp-study-cite">{studyCitationLine(s)}</p>
                    <div className="tp-chiprow">
                      {s.studyType ? <StatusTag tone="signal">{studyTypeLabel(s.studyType, locale)}</StatusTag> : null}
                      {s.year ? <StatusTag>{s.year}</StatusTag> : null}
                      {s.topics.slice(0, 2).map((tp) => (
                        <StatusTag key={tp}>{tp}</StatusTag>
                      ))}
                    </div>
                    {s.summary ? (
                      <p className="tp-study-summary">
                        {s.summary.slice(0, 220)}
                        {s.summary.length > 220 ? '…' : ''}
                      </p>
                    ) : null}
                    <div className="tp-study-foot">
                      {doiUrl ? (
                        <a className="tp-linkbtn" href={doiUrl} target="_blank" rel="noopener noreferrer">
                          DOI ↗
                        </a>
                      ) : null}
                      {s.muscleIds.slice(0, 3).map((id) => (
                        <button key={id} type="button" className="tp-linkbtn" onClick={() => onOpenMuscle(id)}>
                          {muscleName(id)}
                        </button>
                      ))}
                    </div>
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
    </div>
  );
};
