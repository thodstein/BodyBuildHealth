/**
 * BbWhySourcesCard.tsx — D-05/D-08 (2026-12-21): «Почему и источники» + глоссарий для ББ-авто.
 * Показывает объяснения L0–L3, провенанс, реестр доказательности и глоссарий; RU/EN по locale.
 */
import React, { useMemo, useState } from 'react';
import { useLocale, pick } from '../../../data/interactions-labels';
import { buildBBPlanExplanation } from '../../../engines/bb/bb-explanations.engine';
import { buildBBPlanExplanationEn, formatBBPlanExplanationTextEn } from '../../../engines/bb/bb-explanations-en.engine';
import { formatBBPlanExplanationText } from '../../../engines/bb/bb-explanations.engine';
import {
  BB_EVIDENCE_REGISTRY,
  bbEvidenceCitation,
  bbEvidenceLevelLabelEn,
  bbEvidenceLevelLabelRu,
} from '../../../engines/bb/bb-evidence-registry';
import { buildBBPlanProvenanceLines } from '../../../engines/bb/bb-provenance';
import { BB_GLOSSARY, bbGlossarySearch } from '../../../engines/bb/bb-glossary';
import { copyOrShareText, dataUrlToFile, saveBlobApk } from '../../../core/apk-share';
import { dispatchTrainingOpenTab } from './training-open-tab';
import { renderBBShareImageToDataUrl } from '../../../engines/bb/bb-share-image.engine';

interface BbWhySourcesCardProps {
  plan: any;
}

const LEVEL_LABEL_RU: Record<string, string> = {
  L0: 'План',
  L1: 'Неделя',
  L2: 'День / упражнение',
  L3: 'Подходы и вес',
};
const LEVEL_LABEL_EN: Record<string, string> = {
  L0: 'Plan',
  L1: 'Week',
  L2: 'Day / exercise',
  L3: 'Sets & load',
};

export const BbWhySourcesCard: React.FC<BbWhySourcesCardProps> = ({ plan }) => {
  const locale = useLocale();
  const L = (ru: string, en: string) => pick(locale, ru, en);
  const [glossaryQuery, setGlossaryQuery] = useState('');
  const [showGlossary, setShowGlossary] = useState(false);
  const [shareMsg, setShareMsg] = useState('');

  const blocks = useMemo(() => {
    try {
      if (!plan) return [];
      return locale === 'en' ? buildBBPlanExplanationEn(plan) : buildBBPlanExplanation(plan);
    } catch {
      return [];
    }
  }, [plan, locale]);
  const provLines = useMemo(() => {
    try {
      return buildBBPlanProvenanceLines(plan);
    } catch {
      return [L('Происхождение не записано (legacy-план).', 'Provenance not recorded (legacy plan).')];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, locale]);
  const usedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const b of blocks) for (const id of b.evidenceIds) ids.add(id);
    return [...ids].sort();
  }, [blocks]);
  const glossary = useMemo(() => bbGlossarySearch(glossaryQuery), [glossaryQuery]);

  if (!plan) return null;
  const levelLabel = locale === 'en' ? LEVEL_LABEL_EN : LEVEL_LABEL_RU;
  const evLevel = locale === 'en' ? bbEvidenceLevelLabelEn : bbEvidenceLevelLabelRu;

  return (
    <div
      data-bb="why-sources-card"
      style={{
        marginTop: 10,
        padding: 12,
        borderRadius: 14,
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        background: 'var(--surface-subtle, rgba(255,255,255,0.03))',
        color: 'var(--text, #fff)',
      }}
    >
      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--accent, #00e68a)', marginBottom: 6 }}>
        📚 {L('Почему и источники', 'Why & sources')}
      </div>
      <div
        style={{ fontSize: 11, color: 'var(--text-dim, rgba(255,255,255,0.78))', lineHeight: 1.45, marginBottom: 8 }}
      >
        {L(
          'Каждое ключевое решение сопровождается уровнем доказательности (мета-анализ / РКИ / обзор / практика / эвристика / «нет данных»). Эвристики движка не выдаются за доказанные факты.',
          'Every key decision carries an evidence level (meta-analysis / RCT / review / practice / heuristic / “no data”). Engine heuristics are never presented as proven facts.',
        )}
      </div>

      <details open style={{ marginBottom: 8 }}>
        <summary
          style={{
            cursor: 'pointer',
            fontSize: 12,
            fontWeight: 700,
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
          }}
        >
          {L('Объяснения L0–L3', 'Explanations L0–L3')} ({blocks.length})
        </summary>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
          {blocks.map((b) => (
            <div
              key={b.id}
              data-bb-explanation-level={b.level}
              style={{
                padding: 8,
                borderRadius: 10,
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'var(--surface, rgba(0,0,0,0.16))',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text, #fff)', marginBottom: 3 }}>
                [{levelLabel[b.level] || b.level}] {b.titleRu}
              </div>
              {b.linesRu.map((line, i) => (
                <div
                  key={i}
                  style={{ fontSize: 11, lineHeight: 1.45, color: 'var(--text-dim, rgba(255,255,255,0.84))' }}
                >
                  {line}
                </div>
              ))}
              {b.evidenceIds.length > 0 && (
                <div style={{ fontSize: 10.5, marginTop: 4, color: 'var(--text-dim, rgba(255,255,255,0.66))' }}>
                  {L('Источники', 'Sources')}:{' '}
                  {b.evidenceIds
                    .map((id) => {
                      const e = BB_EVIDENCE_REGISTRY[id] || BB_EVIDENCE_REGISTRY[id.replace(/^meth_/, '')];
                      return e ? `${id} (${evLevel(e.level)})` : `${id} (${L('нет данных', 'no data')})`;
                    })
                    .join(' · ')}
                </div>
              )}
            </div>
          ))}
        </div>
      </details>

      <details style={{ marginBottom: 8 }}>
        <summary
          style={{
            cursor: 'pointer',
            fontSize: 12,
            fontWeight: 700,
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
          }}
        >
          {L('Провенанс плана', 'Plan provenance')}
        </summary>
        <div style={{ marginTop: 6 }} data-bb="provenance-lines">
          {provLines.map((l, i) => (
            <div
              key={i}
              style={{
                fontSize: 11,
                lineHeight: 1.45,
                color: 'var(--text-dim, rgba(255,255,255,0.8))',
                wordBreak: 'break-word',
              }}
            >
              {l}
            </div>
          ))}
        </div>
      </details>

      <details style={{ marginBottom: 8 }}>
        <summary
          style={{
            cursor: 'pointer',
            fontSize: 12,
            fontWeight: 700,
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
          }}
        >
          {L('Использованные записи реестра', 'Registry entries used')} ({usedIds.length})
        </summary>
        <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {usedIds.length === 0 && (
            <div style={{ fontSize: 11, color: 'var(--text-dim, rgba(255,255,255,0.7))' }}>
              {L('нет данных: записи реестра не привязаны.', 'no data: no registry entries linked.')}
            </div>
          )}
          {usedIds.map((id) => {
            const e = BB_EVIDENCE_REGISTRY[id] || BB_EVIDENCE_REGISTRY[id.replace(/^meth_/, '')];
            return (
              <div
                key={id}
                style={{ fontSize: 11, lineHeight: 1.45, color: 'var(--text-dim, rgba(255,255,255,0.82))' }}
              >
                <b>[{id}]</b>{' '}
                {e ? `${evLevel(e.level)} — ${e.claimRu} (${bbEvidenceCitation(e)})` : L('нет данных', 'no data')}
              </div>
            );
          })}
        </div>
      </details>

      <div>
        <button
          type="button"
          data-bb="glossary-toggle"
          onClick={() => setShowGlossary((v) => !v)}
          aria-expanded={showGlossary}
          style={{
            minHeight: 44,
            padding: '8px 12px',
            borderRadius: 10,
            border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
            background: 'var(--surface-subtle, rgba(255,255,255,0.04))',
            color: 'var(--text, #fff)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {showGlossary ? '▾' : '▸'} {L('Глоссарий', 'Glossary')} ({BB_GLOSSARY.length} {L('терминов', 'terms')})
        </button>
        {showGlossary && (
          <div data-bb="glossary-panel" style={{ marginTop: 8 }}>
            <input
              type="text"
              value={glossaryQuery}
              onChange={(e) => setGlossaryQuery(e.target.value)}
              placeholder={L('Поиск термина…', 'Search term…')}
              aria-label={L('Поиск по глоссарию', 'Search glossary')}
              style={{
                width: '100%',
                minHeight: 48,
                padding: '8px 10px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'var(--surface-2, #181d26)',
                color: 'var(--text, #f8fafc)',
                fontSize: 16,
                boxSizing: 'border-box',
                marginBottom: 8,
              }}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {glossary.length === 0 && (
                <div style={{ fontSize: 11, color: 'var(--text-dim, rgba(255,255,255,0.7))' }}>
                  {L('Ничего не найдено — измените запрос.', 'Nothing found — adjust your query.')}
                </div>
              )}
              {glossary.map((t) => (
                <div
                  key={t.id}
                  style={{ fontSize: 11, lineHeight: 1.45, color: 'var(--text-dim, rgba(255,255,255,0.84))' }}
                >
                  <b>{t.term}</b> — {t.shortRu}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* D-10: поделиться «Почему и источники» и перейти в «Мои программы»/редактор. */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <button
          type="button"
          data-bb="why-share"
          onClick={() => {
            let text = '';
            try {
              text = locale === 'en' ? formatBBPlanExplanationTextEn(plan) : formatBBPlanExplanationText(plan);
            } catch {
              text = L('Почему и источники: нет данных', 'Why & sources: no data');
            }
            void copyOrShareText(text, L('ББ-план: почему и источники', 'BB plan: why & sources')).then((outcome) => {
              setShareMsg(
                outcome === 'failed' ? L('⚠ Не удалось поделиться', '⚠ Failed to share') : L('📤 Готово', '📤 Ready'),
              );
            });
          }}
          style={{
            minHeight: 44,
            padding: '8px 12px',
            borderRadius: 10,
            border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
            background: 'var(--surface-subtle, rgba(255,255,255,0.04))',
            color: 'var(--text, #fff)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          📤 {L('Поделиться «Почему и источники»', 'Share “Why & sources”')}
        </button>
        <button
          type="button"
          data-bb="why-share-image"
          onClick={() => {
            const dataUrl = renderBBShareImageToDataUrl(plan);
            const file = dataUrl ? dataUrlToFile(dataUrl, 'bb-plan.png') : null;
            if (!file) {
              setShareMsg(L('⚠ Не удалось собрать картинку плана', '⚠ Failed to build plan image'));
              return;
            }
            void saveBlobApk('bb-plan.png', file).then((outcome) => {
              setShareMsg(
                outcome === 'failed'
                  ? L('⚠ Не удалось сохранить/отправить картинку', '⚠ Failed to save/share image')
                  : L('🖼 Картинка плана готова', '🖼 Plan image ready'),
              );
            });
          }}
          style={{
            minHeight: 44,
            padding: '8px 12px',
            borderRadius: 10,
            border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
            background: 'var(--surface-subtle, rgba(255,255,255,0.04))',
            color: 'var(--text, #fff)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          🖼 {L('Картинка плана', 'Plan image')}
        </button>
        <button
          type="button"
          data-bb="why-open-programs"
          onClick={() => dispatchTrainingOpenTab({ tab: 'programs' })}
          style={{
            minHeight: 44,
            padding: '8px 12px',
            borderRadius: 10,
            border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
            background: 'var(--surface-subtle, rgba(255,255,255,0.04))',
            color: 'var(--text, #fff)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          📚 {L('Мои программы / редактор', 'My programs / editor')}
        </button>
        <button
          type="button"
          data-bb="why-open-editor"
          onClick={() => {
            try {
              window.dispatchEvent(new CustomEvent('planning-track-open', { detail: 'manual' }));
            } catch {
              /* нет window — тест/SSR */
            }
          }}
          style={{
            minHeight: 44,
            padding: '8px 12px',
            borderRadius: 10,
            border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
            background: 'var(--surface-subtle, rgba(255,255,255,0.04))',
            color: 'var(--text, #fff)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          📝 {L('Открыть в редакторе', 'Open in editor')}
        </button>
      </div>
      {shareMsg && (
        <div role="status" style={{ fontSize: 11, marginTop: 6, color: 'var(--accent, #00e68a)' }}>
          {shareMsg}
        </div>
      )}
    </div>
  );
};

export default BbWhySourcesCard;
