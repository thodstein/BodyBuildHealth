/**
 * StudioTriggerPointsMuscle.tsx — вкладка «Мышцы» (JT W3): список 119 мышц,
 * фильтр по 16 областям, «12 самых частых», поиск, досье мышцы (ТТ, паттерны,
 * анатомия, пальпация, тесты, лечение, источники, связанные мышцы и гайды).
 *
 * Только представление; данные — `muscles.json` (импорт W1), поиск/фильтр —
 * `trigger-point-locator.engine.ts`.
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { BodyPainRegionId, StudyDef, TriggerMuscleDef } from '../../../data/myofascial/types';
import { painRegionLabel } from '../../../data/myofascial/mapping';
import { filterTriggerMuscles, frequentTriggerMuscles } from '../../../engines/studios/trigger-point-locator.engine';
import { EmptyState, Field, Note, StageTitle, StatusTag, Worksheet } from './StudioKit';
import { TpBlocks } from './StudioTriggerPointsBlocks';
import { useTpI18n } from './trigger-points-i18n';
import {
  loadMyTriggerPoints,
  removeMyTriggerPoint,
  saveMyTriggerPoint,
  type MyTriggerPoint,
} from '../../../engines/studios/trigger-point-my-points';

export interface TpMusclesPanelProps {
  muscles: TriggerMuscleDef[];
  musclesById: Map<string, TriggerMuscleDef>;
  studies: StudyDef[];
  initialMuscleId?: string | null;
  onSelectMuscle: (id: string | null) => void;
  onOpenStudy: (slug: string) => void;
  onOpenGuide: (slug: string) => void;
  onOpenExercisesForMuscle: (id: string) => void;
  onOpenStudio?: (tab: string) => void;
  /** Открыть 3D-атлас myPhysione (с подсветкой по slug мышцы). */
  onOpen3D?: (slug?: string) => void;
}

const REGION_IDS: BodyPainRegionId[] = [
  'head',
  'neck',
  'shoulder',
  'upper_arm',
  'forearm',
  'hand',
  'chest',
  'upper_back',
  'mid_back',
  'lower_back',
  'abdomen',
  'hip',
  'thigh',
  'knee',
  'lower_leg',
  'foot',
];

export const TpMusclesPanel: React.FC<TpMusclesPanelProps> = ({
  muscles,
  musclesById,
  studies,
  initialMuscleId,
  onSelectMuscle,
  onOpenStudy,
  onOpenGuide,
  onOpenExercisesForMuscle,
  onOpenStudio,
  onOpen3D,
}) => {
  const { t, locale } = useTpI18n();
  const [muscleId, setMuscleId] = useState<string | null>(initialMuscleId || null);
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState<BodyPainRegionId | null>(null);
  const [myPoints, setMyPoints] = useState<MyTriggerPoint[]>(() => loadMyTriggerPoints());
  const myPointById = useMemo(() => new Map(myPoints.map((p) => [p.trpId, p])), [myPoints]);
  const toggleMyPoint = (trpId: string) => {
    const cur = myPointById.get(trpId);
    if (cur) setMyPoints(removeMyTriggerPoint(trpId));
    else setMyPoints(saveMyTriggerPoint(trpId, { tender: true }));
  };

  useEffect(() => {
    if (initialMuscleId) setMuscleId(initialMuscleId);
  }, [initialMuscleId]);

  const select = (id: string | null) => {
    setMuscleId(id);
    onSelectMuscle(id);
  };

  const filtered = useMemo(() => filterTriggerMuscles(muscles, { regionId: region, query }), [muscles, region, query]);
  const frequent = useMemo(() => frequentTriggerMuscles(muscles, 12), [muscles]);

  const nameOf = (m: TriggerMuscleDef) => (locale === 'en' ? m.name : m.nameRu || m.name);
  const regionLabel = (id: string) => painRegionLabel(id, locale);

  const muscle = muscleId ? musclesById.get(muscleId) : undefined;

  if (muscle) {
    const studyMap = new Map(studies.map((s) => [s.slug, s]));
    const relatedStudies = muscle.studyIds
      .map((id) => studyMap.get(id))
      .filter((s): s is StudyDef => !!s)
      .slice(0, 10);
    const exerciseCount = muscle.exerciseRefs.length;

    return (
      <div className="tp-dossier" data-tp-dossier={muscle.id}>
        <button type="button" className="tp-linkbtn tp-back" onClick={() => select(null)}>
          ← {t('К списку мышц', 'Back to muscles')}
        </button>
        <StageTitle
          title={nameOf(muscle)}
          hint={`${locale === 'en' ? muscle.nameRu || muscle.name : muscle.name} · ${muscle.trpCount} ${t('ТТ', 'TrPs')} · ${muscle.regionIds
            .map(regionLabel)
            .join(', ')}`}
        />

        <div className="tp-actions tp-actions-wrap">
          <button type="button" className="tp-btn" onClick={() => onOpenExercisesForMuscle(muscle.id)}>
            {t('Упражнения для мышцы', 'Exercises for this muscle')} ({exerciseCount})
          </button>
          {onOpen3D ? (
            <button type="button" className="tp-linkbtn" onClick={() => onOpen3D(muscle.id)}>
              {t('Открыть в 3D-атласе (myPhysione)', 'Open in 3D atlas (myPhysione)')}
            </button>
          ) : null}
          {onOpenStudio ? (
            <>
              <button type="button" className="tp-linkbtn" onClick={() => onOpenStudio('biomechanics_lab')}>
                {t('Открыть в Биомеханике → Анатомия', 'Open in Biomechanics → Anatomy')}
              </button>
              <button type="button" className="tp-linkbtn" onClick={() => onOpenStudio('diagnostic_studio')}>
                {t('Открыть в Студии диагностики', 'Open in Diagnostics studio')}
              </button>
            </>
          ) : null}
        </div>

        {muscle.painMapImages?.front || muscle.painMapImages?.side ? (
          <div className="tp-painmaps">
            {muscle.painMapImages.front ? (
              <figure className="tp-painmap">
                <img
                  src={muscle.painMapImages.front}
                  alt={t(`Карта отражённой боли: ${nameOf(muscle)}`, `Referred pain map: ${muscle.name}`)}
                  loading="lazy"
                  decoding="async"
                />
                <figcaption>{t('Карта отражённой боли', 'Referred pain map')}</figcaption>
              </figure>
            ) : null}
            {muscle.painMapImages.side ? (
              <figure className="tp-painmap">
                <img
                  src={muscle.painMapImages.side}
                  alt={t(
                    `Карта отражённой боли сбоку: ${nameOf(muscle)}`,
                    `Referred pain map, side view: ${muscle.name}`,
                  )}
                  loading="lazy"
                  decoding="async"
                />
                <figcaption>{t('Вид сбоку', 'Side view')}</figcaption>
              </figure>
            ) : null}
          </div>
        ) : null}

        <Note>
          {t(
            'Справочно, не диагноз. Тексты и карты — MyofascialPain.com; дозы и частота — из источника, не назначение.',
            'Reference only, not a diagnosis. Texts and maps from MyofascialPain.com; doses and frequency are from the source, not a prescription.',
          )}
        </Note>

        <Worksheet
          label={t(
            `Триггерные точки (${muscle.triggerPoints.length})`,
            `Trigger points (${muscle.triggerPoints.length})`,
          )}
          desc={t(
            'Где находится, куда отдаёт и что усиливает боль',
            'Where it sits, where it refers pain and what makes it worse',
          )}
        >
          <div className="tp-trps">
            {muscle.triggerPoints.map((tp) => (
              <article key={tp.id} className="tp-trp" data-tp-trp={tp.id}>
                <div className="tp-trp-head">
                  <strong className="tp-trp-label">{locale === 'en' ? tp.label : tp.labelRu || tp.label}</strong>
                  <StatusTag tone="signal">{tp.shortLabel}</StatusTag>
                  <button
                    type="button"
                    className="tp-chip"
                    data-tp-my-point={tp.id}
                    aria-pressed={myPointById.has(tp.id)}
                    onClick={() => toggleMyPoint(tp.id)}
                  >
                    {myPointById.has(tp.id) ? t('Моя ТТ — отмечена', 'My TrP — marked') : t('Моя ТТ', 'My TrP')}
                  </button>
                </div>
                <p className="tp-trp-row">
                  <b>{t('Где:', 'Where:')}</b> {tp.location}
                </p>
                <p className="tp-trp-row">
                  <b>{t('Куда отдаёт:', 'Refers to:')}</b> {tp.referralText}
                </p>
                {tp.pattern.length > 0 ? (
                  <ul className="tp-trp-pattern">
                    {tp.pattern.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                ) : null}
                {tp.feelsLike ? <p className="tp-trp-feels">{tp.feelsLike}</p> : null}
                {tp.patientsReport.length > 0 ? (
                  <div className="tp-trp-cols">
                    <div>
                      <p className="tp-trp-sub">{t('Что отмечают пациенты', 'What patients report')}</p>
                      <ul className="tp-block-list">
                        {tp.patientsReport.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                    {tp.worse.length > 0 ? (
                      <div>
                        <p className="tp-trp-sub">{t('Что усиливает', 'What makes it worse')}</p>
                        <ul className="tp-block-list">
                          {tp.worse.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {tp.patternRegionIds.length > 0 ? (
                  <p className="tp-trp-regions">
                    {tp.patternRegionIds.map((rid) => (
                      <span key={rid} className="tp-tag">
                        {regionLabel(rid)}
                      </span>
                    ))}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        </Worksheet>

        {muscle.selfCare.length > 0 ? (
          <Worksheet
            label={t('Практические первые шаги', 'Practical first steps')}
            desc={t(
              'Длительность и частота — как в источнике; не назначение',
              'Duration and frequency as in the source; not a prescription',
            )}
          >
            <div className="tp-cards">
              {muscle.selfCare.map((s, i) => (
                <article key={`${s.title}-${i}`} className="tp-card">
                  <div className="tp-card-head">
                    <strong className="tp-card-title">{s.title}</strong>
                    {s.tag ? <span className="tp-tag">{s.tag}</span> : null}
                  </div>
                  <p className="tp-card-text">{s.text}</p>
                  {s.duration || s.frequency ? (
                    <dl className="tp-card-meta">
                      {s.duration ? (
                        <div className="tp-card-meta-row">
                          <dt>{t('Длительность', 'Duration')}</dt>
                          <dd>{s.duration}</dd>
                        </div>
                      ) : null}
                      {s.frequency ? (
                        <div className="tp-card-meta-row">
                          <dt>{t('Частота', 'Frequency')}</dt>
                          <dd>{s.frequency}</dd>
                        </div>
                      ) : null}
                    </dl>
                  ) : null}
                  {s.caution ? (
                    <p className="tp-card-caution">
                      <b>{t('Осторожно:', 'Caution:')}</b> {s.caution}
                    </p>
                  ) : null}
                </article>
              ))}
            </div>
          </Worksheet>
        ) : null}

        {muscle.sections.map((sec) => (
          <section key={sec.id} className="tp-sec" data-tp-section={sec.id}>
            <p className="tp-sec-title">{locale === 'en' ? sec.title : sec.titleRu || sec.title}</p>
            <TpBlocks
              blocks={sec.blocks}
              onMuscle={(id) => select(id)}
              onStudy={(slug) => onOpenStudy(slug)}
              onGuide={(slug) => onOpenGuide(slug)}
            />
          </section>
        ))}

        {relatedStudies.length > 0 ? (
          <Worksheet label={t('Исследования по мышце', 'Studies on this muscle')} desc={`${muscle.studyIds.length}`}>
            <div className="tp-links">
              {relatedStudies.map((s) => (
                <button key={s.slug} type="button" className="tp-linkbtn" onClick={() => onOpenStudy(s.slug)}>
                  {s.title} {s.year ? `(${s.year})` : ''}
                </button>
              ))}
            </div>
          </Worksheet>
        ) : null}

        <p className="tp-source">
          <a href={muscle.sourceUrl} target="_blank" rel="noopener noreferrer">
            MyofascialPain.com — {muscle.name}
          </a>
        </p>
      </div>
    );
  }

  return (
    <div className="tp-muscles">
      <Worksheet
        label={t(`Мышцы (${muscles.length})`, `Muscles (${muscles.length})`)}
        desc={t(
          'Фильтр по областям и поиск; «12 самых частых» — по числу областей отражённой боли (метод приложения, не вероятность).',
          'Filter by area and search; “12 most frequent” is by the number of referral areas (app heuristic, not probability).',
        )}
      >
        {onOpen3D ? (
          <div className="tp-actions">
            <button type="button" className="tp-btn" data-tp-open-3d="1" onClick={() => onOpen3D()}>
              {t('3D-атлас myPhysione (8 регионов × 7 слоёв)', 'myPhysione 3D atlas (8 regions × 7 layers)')}
            </button>
          </div>
        ) : null}
        <Field label={t('Поиск мышцы', 'Search muscle')} htmlFor="tp-muscle-search">
          <input
            id="tp-muscle-search"
            className="tp-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('трапециевидная, грушевидная, quadratus…', 'trapezius, piriformis, quadratus…')}
            autoComplete="off"
          />
        </Field>

        <div className="tp-chiprow" role="group" aria-label={t('Фильтр по области', 'Filter by area')}>
          <button type="button" className="tp-chip" aria-pressed={region === null} onClick={() => setRegion(null)}>
            {t('Все области', 'All areas')}
          </button>
          {REGION_IDS.map((rid) => (
            <button
              key={rid}
              type="button"
              className="tp-chip"
              aria-pressed={region === rid}
              onClick={() => setRegion(region === rid ? null : rid)}
            >
              {regionLabel(rid)}
            </button>
          ))}
        </div>

        {!query && !region ? (
          <div className="tp-frequent">
            <p className="tp-frequent-title">{t('12 самых частых', '12 most frequent')}</p>
            <div className="tp-chiprow">
              {frequent.map((m) => (
                <button key={m.id} type="button" className="tp-chip" onClick={() => select(m.id)}>
                  {nameOf(m)}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <p className="tp-count" role="status">
          {t(`Показано: ${filtered.length} из ${muscles.length}`, `Showing ${filtered.length} of ${muscles.length}`)}
        </p>

        {filtered.length === 0 ? (
          <EmptyState
            title={t('Мышцы не найдены', 'No muscles found')}
            hint={t('Измените запрос или сбросьте фильтр области.', 'Change the query or reset the area filter.')}
          />
        ) : (
          <ul className="tp-muscle-list">
            {filtered.map((m) => (
              <li key={m.id}>
                <button type="button" className="tp-muscle-row" data-tp-muscle={m.id} onClick={() => select(m.id)}>
                  <span className="tp-muscle-row-main">
                    <strong>{nameOf(m)}</strong>
                    <span className="tp-dim">{locale === 'en' ? m.nameRu || m.name : m.name}</span>
                  </span>
                  <span className="tp-muscle-row-meta">
                    <span className="tp-tag">
                      {m.trpCount} {t('ТТ', 'TrPs')}
                    </span>
                    <span className="tp-dim">{m.regionIds.map(regionLabel).join(', ')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Worksheet>
    </div>
  );
};
