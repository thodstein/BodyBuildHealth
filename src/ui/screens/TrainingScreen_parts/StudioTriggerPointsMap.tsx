/**
 * StudioTriggerPointsMap.tsx — вкладка «Где болит» раздела «Триггерные точки» (JT W3).
 *
 *  - поиск по фразе («между лопатками», «висок», «жёсткая шея»), Ctrl/⌘+K — фокус;
 *  - силуэт (13 областей с координатами референса) + полный список 16 областей ≥44px;
 *  - область → карточки мышц-кандидатов (порядок референса, «не вероятность»), чипы ТТ,
 *    переход в досье; пустое состояние «Для этой области нет данных»;
 *  - «Паттерны по ситуациям» из /en/diagnose/situations/ (SX-09) + ссылки на гайды
 *    «Red flags» и «When to see a doctor»;
 *  - переход в «Проверку».
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BodyPainRegionId,
  LocatorData,
  TpBlock,
  TpContentFile,
  TriggerMuscleDef,
} from '../../../data/myofascial/types';
import { painRegionLabel } from '../../../data/myofascial/mapping';
import {
  candidateMusclesForAreas,
  locatorAreaById,
  locatorAreas,
  searchLocator,
  tokenizeLocatorQuery,
} from '../../../engines/studios/trigger-point-locator.engine';
import { EmptyState, Field, Note, StageTitle, Worksheet } from './StudioKit';
import { TpBlocks } from './StudioTriggerPointsBlocks';
import { useTpI18n } from './trigger-points-i18n';

export interface TpMapPanelProps {
  locator: LocatorData;
  muscles: TriggerMuscleDef[];
  musclesById: Map<string, TriggerMuscleDef>;
  diagnose: TpContentFile;
  onOpenMuscle: (id: string) => void;
  onOpenCheck: () => void;
  onOpenGuide: (slug: string) => void;
}

function splitByH2(blocks: TpBlock[]): Array<{ title: string; blocks: TpBlock[] }> {
  const out: Array<{ title: string; blocks: TpBlock[] }> = [];
  let cur: { title: string; blocks: TpBlock[] } | null = null;
  for (const b of blocks) {
    if (b.kind === 'h' && b.level === 2) {
      cur = { title: b.text, blocks: [] };
      out.push(cur);
      continue;
    }
    if (cur) cur.blocks.push(b);
  }
  return out.filter((s) => s.blocks.length > 0);
}

export const TpMapPanel: React.FC<TpMapPanelProps> = ({
  locator,
  muscles,
  musclesById,
  diagnose,
  onOpenMuscle,
  onOpenCheck,
  onOpenGuide,
}) => {
  const { t, locale } = useTpI18n();
  const [areaId, setAreaId] = useState<BodyPainRegionId | null>(null);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const areas = useMemo(() => locatorAreas(locator), [locator]);
  const tokens = useMemo(() => tokenizeLocatorQuery(query), [query]);
  const search = useMemo(
    () => (tokens.length > 0 ? searchLocator(query, locator, muscles, { limit: 18 }) : { areas: [], muscles: [] }),
    [query, tokens, locator, muscles],
  );

  const selectedArea = areaId ? locatorAreaById(locator, areaId) : undefined;
  const candidates = useMemo(
    () => (areaId ? candidateMusclesForAreas(locator, [areaId], musclesById, 24) : []),
    [areaId, locator, musclesById],
  );

  const situations = useMemo(() => {
    const page = diagnose.pages.find((p) => p.slug === 'situations');
    if (!page) return [];
    return splitByH2(page.blocks).filter((s) => s.title !== 'What happened?');
  }, [diagnose]);

  const areaLabel = (id: string) => painRegionLabel(id, locale);
  const hotAreas = areas.filter((a) => !!a.body);

  return (
    <div className="tp-map">
      <Worksheet
        label={t('Где болит', 'Where it hurts')}
        desc={t(
          'Выберите область или найдите фразу — покажем мышцы, которые часто отдают туда боль.',
          'Pick an area or search a phrase — we show muscles that often refer pain there.',
        )}
      >
        <Field
          label={t('Поиск по фразе', 'Search by phrase')}
          hint={t(
            'Например: между лопатками, висок, жёсткая шея. Ctrl/⌘+K — фокус в поле.',
            'For example: between shoulder blades, temple, stiff neck. Ctrl/⌘+K focuses the field.',
          )}
          htmlFor="tp-map-search"
        >
          <input
            id="tp-map-search"
            ref={inputRef}
            className="tp-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('между лопатками, висок, жёсткая шея…', 'between shoulder blades, temple, stiff neck…')}
            autoComplete="off"
          />
        </Field>

        {tokens.length > 0 ? (
          <div className="tp-search-results" role="region" aria-label={t('Результаты поиска', 'Search results')}>
            {search.areas.length === 0 && search.muscles.length === 0 ? (
              <EmptyState
                title={t('Ничего не найдено', 'Nothing found')}
                hint={t(
                  'Попробуйте другую фразу: область тела, ощущение или название мышцы.',
                  'Try another phrase: a body area, a feeling or a muscle name.',
                )}
              />
            ) : (
              <>
                {search.areas.length > 0 ? (
                  <div className="tp-search-group">
                    <p className="tp-search-title">{t('Области', 'Areas')}</p>
                    <div className="tp-chiprow">
                      {search.areas.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          className="tp-chip"
                          aria-pressed={areaId === a.id}
                          onClick={() => {
                            setAreaId(a.id);
                            setQuery('');
                          }}
                        >
                          {areaLabel(a.id)}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
                {search.muscles.length > 0 ? (
                  <div className="tp-search-group">
                    <p className="tp-search-title">{t('Мышцы', 'Muscles')}</p>
                    <div className="tp-chiprow">
                      {search.muscles.map((m) => (
                        <button key={m.id} type="button" className="tp-chip" onClick={() => onOpenMuscle(m.id)}>
                          {locale === 'en' ? m.name : m.nameRu || m.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        <div className="tp-map-layout">
          <div
            className="tp-body"
            role="group"
            aria-label={t('Силуэт тела: области боли', 'Body silhouette: pain areas')}
          >
            <svg className="tp-body-svg" viewBox="0 0 200 420" aria-hidden="true" focusable="false">
              <circle cx="100" cy="42" r="26" />
              <path d="M74 70 Q100 60 126 70 L154 96 L168 190 L150 196 L140 132 L136 220 L146 410 L118 410 L104 250 L96 250 L82 410 L54 410 L64 220 L60 132 L50 196 L32 190 L46 96 Z" />
            </svg>
            {hotAreas.map((a) => (
              <button
                key={a.id}
                type="button"
                className="tp-hotspot"
                data-tp-hotspot={a.id}
                aria-label={areaLabel(a.id)}
                aria-pressed={areaId === a.id}
                title={areaLabel(a.id)}
                onClick={() => setAreaId(a.id)}
                style={
                  {
                    '--tp-x': `${a.body?.left ?? 50}%`,
                    '--tp-y': `${a.body?.top ?? 50}%`,
                    '--tp-w': `${a.body?.width ?? 16}%`,
                    '--tp-h': `${a.body?.height ?? 8}%`,
                  } as React.CSSProperties
                }
              >
                <span aria-hidden="true" />
              </button>
            ))}
          </div>

          <div className="tp-areas" role="group" aria-label={t('16 областей боли', '16 pain areas')}>
            {areas.map((a) => (
              <button
                key={a.id}
                type="button"
                className="tp-area-btn"
                data-tp-area={a.id}
                aria-pressed={areaId === a.id}
                onClick={() => setAreaId(a.id)}
              >
                {areaLabel(a.id)}
              </button>
            ))}
          </div>
        </div>
      </Worksheet>

      {selectedArea ? (
        <Worksheet
          label={t(`Область: ${areaLabel(selectedArea.id)}`, `Area: ${areaLabel(selectedArea.id)}`)}
          desc={t('Порядок — не вероятность. Паттерны индивидуальны.', 'Order is not probability. Patterns vary.')}
        >
          {candidates.length === 0 ? (
            <EmptyState
              title={t('Для этой области нет данных', 'No data for this area')}
              hint={t(
                'В импортированном справочнике нет мышц для этой области.',
                'The imported reference has no muscles for this area.',
              )}
            />
          ) : (
            <ul className="tp-cand-list">
              {candidates.map(({ muscle }) => {
                const ref = selectedArea.muscles.find((r) => r.muscleId === muscle.id);
                const pins = (ref?.pinIds || [])
                  .map((pid) => muscle.triggerPoints.find((tp) => tp.id === pid))
                  .filter((tp): tp is NonNullable<typeof tp> => !!tp);
                return (
                  <li key={muscle.id} className="tp-cand">
                    <div className="tp-cand-head">
                      <strong className="tp-cand-name">
                        {locale === 'en' ? muscle.name : muscle.nameRu || muscle.name}
                      </strong>
                      <span className="tp-dim">{locale === 'en' ? muscle.nameRu : muscle.name}</span>
                    </div>
                    <p className="tp-cand-pattern">{ref?.pattern || muscle.triggerPoints[0]?.referralText || ''}</p>
                    <div className="tp-cand-foot">
                      <span className="tp-cand-tps" aria-label={t('Триггерные точки', 'Trigger points')}>
                        {pins.length > 0
                          ? pins.map((tp) => (
                              <span key={tp.id} className="tp-tag">
                                {tp.shortLabel}
                              </span>
                            ))
                          : muscle.triggerPoints.slice(0, 4).map((tp) => (
                              <span key={tp.id} className="tp-tag">
                                {tp.shortLabel}
                              </span>
                            ))}
                      </span>
                      <button type="button" className="tp-linkbtn" onClick={() => onOpenMuscle(muscle.id)}>
                        {t('Открыть досье', 'Open dossier')} →
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="tp-actions">
            <button type="button" className="tp-btn" onClick={onOpenCheck}>
              {t('Пройти проверку (4 шага)', 'Run the check (4 steps)')}
            </button>
          </div>
        </Worksheet>
      ) : (
        <Note>
          {t(
            'Нажмите область на силуэте или в списке — появится список мышц-кандидатов. Это не диагноз.',
            'Pick an area on the silhouette or in the list — candidate muscles will appear. Not a diagnosis.',
          )}
        </Note>
      )}

      {situations.length > 0 ? (
        <Worksheet
          label={t('Паттерны по ситуациям', 'Patterns by situation')}
          desc={t(
            'Из справочника MyofascialPain.com: «заклинило шею», «провёл день за компьютером» и другие ситуации.',
            'From MyofascialPain.com: “woke up with a stiff neck”, “spent the day at the computer” and more.',
          )}
        >
          <div className="tp-situations">
            {situations.map((s) => (
              <details key={s.title} className="tp-details">
                <summary>{s.title}</summary>
                <div className="tp-details-body">
                  <TpBlocks blocks={s.blocks} onMuscle={onOpenMuscle} />
                </div>
              </details>
            ))}
          </div>
          <div className="tp-links">
            <button type="button" className="tp-linkbtn" onClick={() => onOpenGuide('red-flags-urgent')}>
              {t('Красные флаги (гайд)', 'Red flags (guide)')}
            </button>
            <button type="button" className="tp-linkbtn" onClick={() => onOpenGuide('when-to-see-doctor')}>
              {t('Когда идти к врачу (гайд)', 'When to see a doctor (guide)')}
            </button>
          </div>
        </Worksheet>
      ) : null}
    </div>
  );
};
