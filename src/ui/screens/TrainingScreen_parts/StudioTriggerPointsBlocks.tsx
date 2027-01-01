/**
 * StudioTriggerPointsBlocks.tsx — рендер контент-блоков раздела «Триггерные точки»
 * (секции досье мышцы, гайды, лечение, диагностика).
 *
 * Только представление: никаких движков и сети. Заголовки — не сырые h2–h4,
 * а стилизованные `.tp-block-h` (как в студии «Здоровье»); ссылки-действия
 * (`muscle:`, `study:`, `guide:`) ведут в разделы через колбэки.
 */
import React from 'react';
import type { TpBlock, TpBlockItem } from '../../../data/myofascial/types';
import { useTpI18n } from './trigger-points-i18n';

export interface TpBlocksProps {
  blocks: TpBlock[];
  onMuscle?: (id: string) => void;
  onStudy?: (slug: string) => void;
  onGuide?: (slug: string) => void;
  className?: string;
}

const CardItem: React.FC<{
  item: TpBlockItem;
  onMuscle?: (id: string) => void;
  onStudy?: (slug: string) => void;
  onGuide?: (slug: string) => void;
}> = ({ item, onMuscle, onStudy, onGuide }) => {
  const { t } = useTpI18n();
  let href = item.href || '';
  let internal: 'muscle' | 'study' | 'guide' | null = null;
  let refId = '';
  if (href.startsWith('muscle:')) {
    internal = 'muscle';
    refId = href.slice('muscle:'.length);
  } else if (href.startsWith('study:')) {
    internal = 'study';
    refId = href.slice('study:'.length);
  } else if (href.startsWith('guide:')) {
    internal = 'guide';
    refId = href.slice('guide:'.length);
  }
  const handler =
    internal === 'muscle' && onMuscle
      ? () => onMuscle(refId)
      : internal === 'study' && onStudy
        ? () => onStudy(refId)
        : internal === 'guide' && onGuide
          ? () => onGuide(refId)
          : null;
  return (
    <article className="tp-card">
      <div className="tp-card-head">
        {handler ? (
          <button type="button" className="tp-card-title tp-linkbtn" onClick={handler}>
            {item.title || refId}
          </button>
        ) : item.href && /^https?:\/\//.test(item.href) ? (
          <a className="tp-card-title tp-extlink" href={item.href} target="_blank" rel="noopener noreferrer">
            {item.title || item.href}
          </a>
        ) : (
          <strong className="tp-card-title">{item.title}</strong>
        )}
        {item.tag ? <span className="tp-tag">{item.tag}</span> : null}
      </div>
      {item.text ? <p className="tp-card-text">{item.text}</p> : null}
      {item.sub ? <p className="tp-card-sub">{item.sub}</p> : null}
      {item.caution ? (
        <p className="tp-card-caution">
          <b>{t('Осторожно:', 'Caution:')}</b> {item.caution}
        </p>
      ) : null}
      {item.meta && item.meta.length > 0 ? (
        <dl className="tp-card-meta">
          {item.meta.map((m, i) => (
            <div key={`${m.k}-${i}`} className="tp-card-meta-row">
              <dt>{m.k}</dt>
              <dd>{m.v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </article>
  );
};

export const TpBlocks: React.FC<TpBlocksProps> = ({ blocks, onMuscle, onStudy, onGuide, className }) => {
  const { t } = useTpI18n();
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return <p className="tp-dim">{t('Нет данных.', 'No data.')}</p>;
  }
  return (
    <div className={`tp-blocks ${className || ''}`.trim()}>
      {blocks.map((b, idx) => {
        const key = `${b.kind}-${idx}`;
        switch (b.kind) {
          case 'h':
            return (
              <p key={key} className="tp-block-h" data-level={b.level}>
                {b.text}
              </p>
            );
          case 'p':
            return (
              <p key={key} className="tp-block-p">
                {b.text}
              </p>
            );
          case 'list':
            return (
              <ul key={key} className="tp-block-list">
                {b.items.map((it, i) => (
                  <li key={`${key}-${i}`}>{it}</li>
                ))}
              </ul>
            );
          case 'steps':
            return (
              <ol key={key} className="tp-block-steps">
                {b.items.map((it, i) => (
                  <li key={`${key}-${i}`}>{it}</li>
                ))}
              </ol>
            );
          case 'cards':
            return (
              <div key={key} className="tp-cards">
                {b.items.map((it, i) => (
                  <CardItem key={`${key}-${i}`} item={it} onMuscle={onMuscle} onStudy={onStudy} onGuide={onGuide} />
                ))}
              </div>
            );
          case 'links':
            return (
              <div key={key} className="tp-links">
                {b.items.map((it, i) => {
                  const href = it.href || '';
                  const refOf = (prefix: string) => (href.startsWith(prefix) ? href.slice(prefix.length) : null);
                  const muscle = refOf('muscle:');
                  const study = refOf('study:');
                  const guide = refOf('guide:');
                  if (muscle && onMuscle) {
                    return (
                      <button key={`${key}-${i}`} type="button" className="tp-linkbtn" onClick={() => onMuscle(muscle)}>
                        {it.label}
                      </button>
                    );
                  }
                  if (study && onStudy) {
                    return (
                      <button key={`${key}-${i}`} type="button" className="tp-linkbtn" onClick={() => onStudy(study)}>
                        {it.label}
                      </button>
                    );
                  }
                  if (guide && onGuide) {
                    return (
                      <button key={`${key}-${i}`} type="button" className="tp-linkbtn" onClick={() => onGuide(guide)}>
                        {it.label}
                      </button>
                    );
                  }
                  if (/^https?:\/\//.test(href)) {
                    return (
                      <a
                        key={`${key}-${i}`}
                        className="tp-extlink"
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {it.label}
                      </a>
                    );
                  }
                  return (
                    <span key={`${key}-${i}`} className="tp-dim">
                      {it.label}
                    </span>
                  );
                })}
              </div>
            );
          case 'img':
            return (
              <figure key={key} className="tp-figure">
                <img className="tp-block-img" src={b.src} alt={b.alt || ''} loading="lazy" decoding="async" />
                {b.alt ? <figcaption>{b.alt}</figcaption> : null}
              </figure>
            );
          case 'table':
            return (
              <div key={key} className="tp-table-wrap">
                <table className="tp-table">
                  <thead>
                    <tr>
                      {b.head.map((h, i) => (
                        <th key={`${key}-h-${i}`} scope="col">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, ri) => (
                      <tr key={`${key}-r-${ri}`}>
                        {r.map((c, ci) => (
                          <td key={`${key}-c-${ri}-${ci}`}>{c}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          default:
            return null;
        }
      })}
    </div>
  );
};
