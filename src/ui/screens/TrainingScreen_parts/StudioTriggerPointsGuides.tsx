/**
 * StudioTriggerPointsGuides.tsx — вкладка «Гайды» (JT W6): 225 гайдов.
 *
 * Список/поиск; страница гайда грузится лениво (per-guide JSON через loader),
 * контент — блоки из HTML источника (заголовки, абзацы, списки, картинки, таблицы).
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { GuideIndexEntry, GuidePage } from '../../../data/myofascial/types';
import { loadTpGuide } from '../../../data/myofascial/loader';
import { EmptyState, Field, Note, SkeletonLines, StageTitle, StatusTag, Worksheet } from './StudioKit';
import { TpBlocks } from './StudioTriggerPointsBlocks';
import { useTpI18n } from './trigger-points-i18n';

export interface TpGuidesPanelProps {
  guides: GuideIndexEntry[];
  initialSlug?: string | null;
  onSlugChange?: (slug: string | null) => void;
  onOpenMuscle?: (id: string) => void;
  onOpenStudy?: (slug: string) => void;
}

const PAGE = 30;

function normalize(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export const TpGuidesPanel: React.FC<TpGuidesPanelProps> = ({
  guides,
  initialSlug,
  onSlugChange,
  onOpenMuscle,
  onOpenStudy,
}) => {
  const { t, locale } = useTpI18n();
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(PAGE);
  const [slug, setSlug] = useState<string | null>(initialSlug || null);
  const [page, setPage] = useState<GuidePage | null>(null);
  const [loading, setLoading] = useState(false);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (initialSlug) setSlug(initialSlug);
  }, [initialSlug]);

  useEffect(() => {
    let alive = true;
    if (!slug) {
      setPage(null);
      setMissing(false);
      return;
    }
    setLoading(true);
    setMissing(false);
    loadTpGuide(slug)
      .then((g) => {
        if (!alive) return;
        if (g) setPage(g);
        else setMissing(true);
      })
      .catch(() => {
        if (alive) setMissing(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [slug]);

  const open = (next: string | null) => {
    setSlug(next);
    onSlugChange?.(next);
  };

  const tokens = useMemo(() => {
    const n = normalize(query);
    return n ? n.split(/\s+/).filter((x) => x.length >= 2) : [];
  }, [query]);

  const filtered = useMemo(() => {
    if (tokens.length === 0) return guides;
    return guides.filter((g) => {
      const blob = normalize(`${g.title} ${g.summary || ''} ${g.category || ''}`);
      return tokens.every((tk) => blob.includes(tk));
    });
  }, [guides, tokens]);

  if (slug) {
    return (
      <div className="tp-guide" data-tp-guide={slug}>
        <button type="button" className="tp-linkbtn tp-back" onClick={() => open(null)}>
          ← {t('К списку гайдов', 'Back to guides')}
        </button>
        {loading ? (
          <SkeletonLines lines={4} label={t('Загрузка гайда', 'Loading guide')} />
        ) : missing || !page ? (
          <EmptyState title={t('Гайд не найден', 'Guide not found')} hint={slug} />
        ) : (
          <>
            <StageTitle title={page.title} hint={page.summary} />
            <div className="tp-chiprow">
              {page.category ? <StatusTag tone="signal">{page.category}</StatusTag> : null}
              <StatusTag>{t('источник: EN', 'source: EN')}</StatusTag>
            </div>
            <Note>
              {t(
                'Текст гайда — из MyofascialPain.com (EN) с атрибуцией; справочно, не диагноз.',
                'Guide text from MyofascialPain.com (EN) with attribution; reference only, not a diagnosis.',
              )}
            </Note>
            <TpBlocks blocks={page.blocks} onMuscle={onOpenMuscle} onStudy={onOpenStudy} onGuide={(g) => open(g)} />
            <p className="tp-source">
              <a href={page.sourceUrl} target="_blank" rel="noopener noreferrer">
                MyofascialPain.com — {page.title} ↗
              </a>
            </p>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="tp-guides">
      <Worksheet
        label={t(`Гайды (${guides.length})`, `Guides (${guides.length})`)}
        desc={t(
          'Статьи и справочники MyofascialPain.com; поиск по названию и описанию, страница грузится по требованию.',
          'MyofascialPain.com articles and references; search by title and summary, pages load on demand.',
        )}
      >
        {guides.some((g) => g.slug === 'glossary') || guides.some((g) => g.slug === 'myths-truths') ? (
          <div className="tp-actions tp-actions-wrap">
            {guides.some((g) => g.slug === 'glossary') ? (
              <button type="button" className="tp-chip" data-tp-guide-quick="glossary" onClick={() => open('glossary')}>
                {t('Глоссарий (123 термина)', 'Glossary (123 terms)')}
              </button>
            ) : null}
            {guides.some((g) => g.slug === 'myths-truths') ? (
              <button
                type="button"
                className="tp-chip"
                data-tp-guide-quick="myths-truths"
                onClick={() => open('myths-truths')}
              >
                {t('Мифы и правда', 'Myths & truths')}
              </button>
            ) : null}
          </div>
        ) : null}
        <Field label={t('Поиск по гайдам', 'Search guides')} htmlFor="tp-guide-search">
          <input
            id="tp-guide-search"
            className="tp-input"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisible(PAGE);
            }}
            placeholder={t('красные флаги, шея, триггерная точка…', 'red flags, neck, trigger point…')}
            autoComplete="off"
          />
        </Field>
        <p className="tp-count" role="status">
          {t(`Найдено: ${filtered.length}`, `Found: ${filtered.length}`)}
        </p>
        {filtered.length === 0 ? (
          <EmptyState
            title={t('Гайды не найдены', 'No guides found')}
            hint={t('Измените запрос.', 'Change the query.')}
          />
        ) : (
          <>
            <ul className="tp-guide-list">
              {filtered.slice(0, visible).map((g) => (
                <li key={g.slug}>
                  <button
                    type="button"
                    className="tp-guide-row"
                    data-tp-guide-row={g.slug}
                    onClick={() => open(g.slug)}
                  >
                    <strong>{g.title}</strong>
                    {g.summary ? (
                      <span className="tp-dim">
                        {g.summary.slice(0, 160)}
                        {g.summary.length > 160 ? '…' : ''}
                      </span>
                    ) : null}
                    {g.category && locale === 'en' ? <StatusTag>{g.category}</StatusTag> : null}
                  </button>
                </li>
              ))}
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
