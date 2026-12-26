/**
 * cb-variants.tsx — E6 «A/B варианты сборки».
 *
 * Раньше выбор билд-настроек был необратим: пересобрал — прошлый вариант
 * исчез, сравнить было не с чем. Теперь вариант можно сохранить, сравнить
 * по ключевым входам и вернуть план как было.
 *
 * P1-7: добавлена сводная таблица метрик (недели/сессии/сеты/тоннаж, фазы,
 * разгрузки/таперы, impact load, старт/бой, стиль/дисциплина/цель) с
 * направлением изменений и честными «нет данных» для отсутствующих полей.
 */
import React, { useState } from 'react';
import { SectionCard, InfoBanner, Highlight, Badge, BTN_SMALL, TEXT_2, TEXT_3 } from './CombatUI';
import {
  loadCombatVariants,
  addCombatVariant,
  removeCombatVariant,
  diffCombatVariants,
  compareCombatVariantMetrics,
  type CombatVariant,
  type CombatVariantMetricRow,
  COMBAT_VARIANTS_CAP,
} from '../../../engines/combat/combat-variants';
import type { CombatPlan } from '../../../engines/combat/combat.types';
import { ruCount, RU_SETS } from '../../../engines/ru-plural';
import { useCombatI18n } from './combat-i18n';

type CombatL = (ru: string, en: string) => string;

const metricGroupTitle = (group: CombatVariantMetricRow['group'], L: CombatL): string => {
  if (group === 'summary') return L('Сводка', 'Summary');
  if (group === 'phases') return L('Фазы и разгрузки', 'Phases & deloads');
  if (group === 'impact') return L('Ударная нагрузка', 'Impact load');
  return L('Контекст плана', 'Plan context');
};

const AB_GRID = 'minmax(92px, 1.3fr) minmax(60px, 1fr) minmax(60px, 1fr) minmax(76px, 0.95fr)';
const CHANGED_BG = 'rgba(167,139,250,0.12)';
const CHANGED_BORDER = '1px solid rgba(167,139,250,0.30)';

const HEADER_CELL: React.CSSProperties = {
  fontSize: 9.5,
  fontWeight: 700,
  color: TEXT_3,
  textTransform: 'uppercase',
  letterSpacing: 0.4,
  lineHeight: 1.3,
  overflowWrap: 'anywhere',
};

const CELL_TEXT: React.CSSProperties = {
  fontSize: 11.5,
  color: 'var(--text, #f8fafc)',
  fontWeight: 600,
  fontVariantNumeric: 'tabular-nums',
  lineHeight: 1.35,
  overflowWrap: 'anywhere',
};

function directionText(r: CombatVariantMetricRow, L: CombatL): string {
  if (r.missing) return L('нет данных', 'no data');
  if (r.direction === 'more')
    return r.delta != null ? L(`↑ больше (+${r.delta})`, `↑ more (+${r.delta})`) : L('↑ больше', '↑ more');
  if (r.direction === 'less')
    return r.delta != null ? L(`↓ меньше (${r.delta})`, `↓ less (${r.delta})`) : L('↓ меньше', '↓ less');
  if (r.direction === 'equal') return L('= равно', '= equal');
  return r.changed ? L('≠ изменено', '≠ changed') : L('= равно', '= equal');
}

function directionColor(r: CombatVariantMetricRow): string {
  if (r.missing) return TEXT_3;
  if (r.direction === 'more') return 'var(--accent-purple, #a78bfa)';
  if (r.direction === 'less') return 'var(--accent-pink, #f472b6)';
  if (r.direction === 'equal') return TEXT_3;
  return 'var(--warning, #ffa502)';
}

const MetricsTableAB: React.FC<{ a: CombatVariant; b: CombatVariant; rows: CombatVariantMetricRow[] }> = ({
  a,
  b,
  rows,
}) => {
  const { L } = useCombatI18n();
  let prevGroup: CombatVariantMetricRow['group'] | null = null;
  return (
    <div
      data-cb="variant-metrics"
      role="region"
      aria-label={L('Сводка метрик A/B', 'A/B metrics summary')}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
        padding: 10,
        borderRadius: 'var(--ath-radius-sm, 10px)',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
        {L('📊 Сводка метрик A/B', '📊 A/B metrics summary')}
      </div>
      <div
        role="table"
        aria-label={L('Сравнение метрик вариантов A и B', 'Comparison of variant A and B metrics')}
        style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
      >
        <div role="row" style={{ display: 'grid', gridTemplateColumns: AB_GRID, gap: 6, padding: '0 6px' }}>
          <span role="columnheader" style={HEADER_CELL}>
            {L('Метрика', 'Metric')}
          </span>
          <span role="columnheader" style={HEADER_CELL}>
            {`A · ${a.name}`}
          </span>
          <span role="columnheader" style={HEADER_CELL}>
            {`B · ${b.name}`}
          </span>
          <span role="columnheader" style={HEADER_CELL}>
            Δ
          </span>
        </div>
        {rows.map((r) => {
          const showGroup = r.group !== prevGroup;
          prevGroup = r.group;
          return (
            <React.Fragment key={r.key}>
              {showGroup && (
                <div
                  data-cb="variant-metric-group"
                  style={{
                    fontSize: 9.5,
                    fontWeight: 700,
                    color: TEXT_3,
                    textTransform: 'uppercase',
                    letterSpacing: 0.5,
                    padding: '4px 6px 0',
                  }}
                >
                  {metricGroupTitle(r.group, L)}
                </div>
              )}
              <div
                role="row"
                data-cb="variant-metric-row"
                data-metric={r.key}
                data-group={r.group}
                data-changed={r.changed ? 'true' : 'false'}
                data-direction={r.direction}
                data-missing={r.missing ? 'true' : 'false'}
                style={{
                  display: 'grid',
                  gridTemplateColumns: AB_GRID,
                  gap: 6,
                  alignItems: 'start',
                  padding: '5px 6px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: r.changed ? CHANGED_BG : 'transparent',
                  border: r.changed ? CHANGED_BORDER : '1px solid transparent',
                }}
              >
                <span role="cell" style={{ fontSize: 11, color: TEXT_2, lineHeight: 1.35 }}>
                  {r.label}
                </span>
                <span role="cell" style={{ ...CELL_TEXT, color: r.a === '—' ? TEXT_3 : CELL_TEXT.color }}>
                  {r.a}
                </span>
                <span role="cell" style={{ ...CELL_TEXT, color: r.b === '—' ? TEXT_3 : CELL_TEXT.color }}>
                  {r.b}
                </span>
                <span
                  role="cell"
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: directionColor(r),
                    lineHeight: 1.35,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {directionText(r, L)}
                </span>
              </div>
            </React.Fragment>
          );
        })}
      </div>
      <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
        {L(
          '«—» / «нет данных» — поле отсутствует в сохранённом варианте и не додумывается.',
          '“—” / “no data” — the field is absent in the saved variant and is not guessed.',
        )}
      </div>
    </div>
  );
};

const MetricsTableAll: React.FC<{
  base: CombatVariant;
  columns: CombatVariant[];
  comparisons: CombatVariantMetricRow[][];
  canPickAb: boolean;
  onPickAb: () => void;
}> = ({ base, columns, comparisons, canPickAb, onPickAb }) => {
  const { L } = useCombatI18n();
  const rows = comparisons[0] || [];
  const grid = `minmax(92px, 1.2fr) repeat(${columns.length}, minmax(104px, 1fr))`;
  let prevGroup: CombatVariantMetricRow['group'] | null = null;
  return (
    <div
      data-cb="variant-metrics-all"
      role="region"
      aria-label={L('Сводка метрик всех вариантов', 'Metrics summary of all variants')}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
        padding: 10,
        borderRadius: 'var(--ath-radius-sm, 10px)',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text, #f8fafc)', flex: '1 1 140px' }}>
          {L('📊 Сводка метрик всех вариантов', '📊 Metrics summary of all variants')}
        </div>
        {canPickAb && (
          <button
            type="button"
            data-cb="variant-compare-metrics"
            onClick={onPickAb}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              padding: '8px 12px',
              fontSize: 12,
              background: 'rgba(167,139,250,0.16)',
              color: 'var(--accent-purple, #a78bfa)',
              border: '0.5px solid rgba(167,139,250,0.26)',
            }}
          >
            {L('⚖ Сравнить метрики A/B', '⚖ Compare A/B metrics')}
          </button>
        )}
      </div>
      <div style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
        {L(
          `База сравнения: «${base.name}». Изменения относительно базы подсвечены; «нет данных» — поле отсутствует.`,
          `Comparison base: “${base.name}”. Changes relative to the base are highlighted; “no data” means the field is absent.`,
        )}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <div
          role="table"
          aria-label={L('Сводная таблица метрик вариантов', 'Summary table of variant metrics')}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            minWidth: 92 + columns.length * 110,
          }}
        >
          <div role="row" style={{ display: 'grid', gridTemplateColumns: grid, gap: 6, padding: '0 6px' }}>
            <span role="columnheader" style={HEADER_CELL}>
              {L('Метрика', 'Metric')}
            </span>
            {columns.map((v) => (
              <span key={v.id} role="columnheader" data-variant-id={v.id} style={HEADER_CELL}>
                {v.id === base.id ? `★ ${v.name}` : v.name}
              </span>
            ))}
          </div>
          {rows.map((r, ri) => {
            const showGroup = r.group !== prevGroup;
            prevGroup = r.group;
            return (
              <React.Fragment key={r.key}>
                {showGroup && (
                  <div
                    data-cb="variant-metric-group"
                    style={{
                      fontSize: 9.5,
                      fontWeight: 700,
                      color: TEXT_3,
                      textTransform: 'uppercase',
                      letterSpacing: 0.5,
                      padding: '4px 6px 0',
                    }}
                  >
                    {metricGroupTitle(r.group, L)}
                  </div>
                )}
                <div
                  role="row"
                  data-cb="variant-metric-all-row"
                  data-metric={r.key}
                  data-group={r.group}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: grid,
                    gap: 6,
                    alignItems: 'start',
                    padding: '5px 6px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: '1px solid transparent',
                  }}
                >
                  <span role="cell" style={{ fontSize: 11, color: TEXT_2, lineHeight: 1.35 }}>
                    {r.label}
                  </span>
                  {columns.map((v, ci) => {
                    const cr = comparisons[ci]?.[ri] || r;
                    const isBase = v.id === base.id;
                    const value = isBase ? cr.a : cr.b;
                    const cellMissing = value === '—';
                    const changed = !isBase && cr.changed;
                    const arrow = changed ? (cr.direction === 'more' ? '↑' : cr.direction === 'less' ? '↓' : '≠') : '';
                    return (
                      <span
                        key={v.id}
                        role="cell"
                        data-cb="variant-metric-all-cell"
                        data-variant-id={v.id}
                        data-metric={r.key}
                        data-changed={changed ? 'true' : 'false'}
                        data-direction={isBase ? 'none' : cr.direction}
                        data-missing={cellMissing ? 'true' : 'false'}
                        title={changed ? directionText(cr, L) : undefined}
                        style={{
                          ...CELL_TEXT,
                          color: cellMissing ? TEXT_3 : CELL_TEXT.color,
                          fontWeight: cellMissing ? 500 : 600,
                          padding: changed ? '2px 4px' : 0,
                          borderRadius: changed ? 6 : 0,
                          background: changed ? CHANGED_BG : 'transparent',
                          border: changed ? '1px solid rgba(167,139,250,0.26)' : '1px solid transparent',
                        }}
                      >
                        {cellMissing ? L('нет данных', 'no data') : value}
                        {arrow && (
                          <span aria-hidden style={{ marginLeft: 4, fontWeight: 800, color: directionColor(cr) }}>
                            {arrow}
                          </span>
                        )}
                      </span>
                    );
                  })}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const CbVariants: React.FC<{
  plan: CombatPlan;
  /** G1: вариант целиком — id/имя нужны запуску и экспорту программы. */
  onRestore: (variant: CombatVariant) => void;
  onMsg?: (m: string) => void;
}> = ({ plan, onRestore, onMsg }) => {
  const { L } = useCombatI18n();
  const [list, setList] = React.useState<CombatVariant[]>(() => {
    try {
      return loadCombatVariants();
    } catch {
      return [];
    }
  });
  const [name, setName] = useState('');
  const [cmp, setCmp] = useState<[string | null, string | null]>([null, null]);
  const [nonce, setNonce] = useState(0);
  const refresh = () => {
    try {
      setList(loadCombatVariants());
    } catch {
      /* пусто */
    }
    setNonce((n) => n + 1);
  };

  const a = list.find((v) => v.id === cmp[0]) || null;
  const b = list.find((v) => v.id === cmp[1]) || null;
  const rows = a && b ? diffCombatVariants(a, b) : [];
  const metricRows = a && b ? compareCombatVariantMetrics(a, b) : [];
  const allBase = a || b || list[0] || null;
  const allColumns = allBase ? [allBase, ...list.filter((v) => v.id !== allBase.id)] : [];
  const allComparisons = allBase ? allColumns.map((v) => compareCombatVariantMetrics(allBase, v)) : [];

  const pickAb = () => {
    if (list.length < 2) return;
    let nextA = cmp[0] && list.some((v) => v.id === cmp[0]) ? cmp[0] : null;
    let nextB = cmp[1] && list.some((v) => v.id === cmp[1]) ? cmp[1] : null;
    if (!nextA && !nextB) {
      nextA = list[0].id;
      nextB = list.find((v) => v.id !== nextA)?.id || null;
    } else if (!nextA) {
      nextA = list.find((v) => v.id !== nextB)?.id || null;
    } else if (!nextB) {
      nextB = list.find((v) => v.id !== nextA)?.id || null;
    }
    if (nextA && nextB) setCmp([nextA, nextB]);
  };

  return (
    <SectionCard
      icon="🔀"
      title={L('A/B варианты сборки', 'A/B build variants')}
      subtitle={L(
        `${list.length} из ${COMBAT_VARIANTS_CAP} сохранено`,
        `${list.length} of ${COMBAT_VARIANTS_CAP} saved`,
      )}
    >
      <div data-cb="variants" key={nonce} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            aria-label={L('Название варианта', 'Variant name')}
            placeholder={L('Название варианта', 'Variant name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{
              flex: '1 1 140px',
              minWidth: 120,
              minHeight: 44,
              padding: '10px 12px',
              fontSize: 16,
              borderRadius: 'var(--ath-radius-sm, 10px)',
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              color: 'var(--text, #f8fafc)',
            }}
          />
          <button
            data-cb="variant-save"
            onClick={() => {
              try {
                setList(addCombatVariant(plan, name));
                setName('');
                refresh();
                onMsg?.(L('💾 Вариант сохранён', '💾 Variant saved'));
              } catch {
                onMsg?.(L('⚠ Не удалось сохранить вариант', '⚠ Failed to save variant'));
              }
            }}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              background: 'rgba(167,139,250,0.16)',
              color: 'var(--accent-purple, #a78bfa)',
              border: '0.5px solid rgba(167,139,250,0.26)',
            }}
          >
            {L('💾 Сохранить вариант', '💾 Save variant')}
          </button>
        </div>

        {!list.length && (
          <InfoBanner tone="info">
            {L(
              'Вариантов пока нет. Сохраните текущую сборку, чтобы вернуться к ней позже и сравнить с другой.',
              'No variants yet. Save the current build to come back to it later and compare it with another.',
            )}
          </InfoBanner>
        )}

        {list.map((v) => (
          <div
            key={v.id}
            style={{
              display: 'flex',
              gap: 6,
              alignItems: 'center',
              flexWrap: 'wrap',
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              padding: '8px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <span style={{ fontSize: 11.5, color: 'var(--text, #f8fafc)', fontWeight: 700, flex: '1 1 120px' }}>
              {v.name}
            </span>
            <Badge>
              {v.inputs.weeks}
              {L('нд', 'wk')}
            </Badge>
            <Badge>{L(ruCount(v.totalSets, RU_SETS), `${v.totalSets} ${v.totalSets === 1 ? 'set' : 'sets'}`)}</Badge>
            {v.hasFight && <Badge color="var(--danger, #ff4757)">{L('бой', 'fight')}</Badge>}
            {v.hasWeightCut && <Badge color="var(--warning, #ffa502)">{L('сгон', 'weight cut')}</Badge>}
            <button
              data-cb="variant-compare"
              aria-label={L(`Сравнить ${v.name} как A`, `Compare ${v.name} as A`)}
              aria-pressed={cmp[0] === v.id}
              onClick={() => setCmp([cmp[0] === v.id ? null : v.id, cmp[1]])}
              style={{
                ...BTN_SMALL,
                minHeight: 44,
                padding: '8px 12px',
                fontSize: 12,
                background: cmp[0] === v.id ? 'rgba(52,199,89,0.18)' : 'var(--surface-2, #181d26)',
                color: 'var(--text, #f8fafc)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              A
            </button>
            <button
              data-cb="variant-compare"
              aria-label={L(`Сравнить ${v.name} как B`, `Compare ${v.name} as B`)}
              aria-pressed={cmp[1] === v.id}
              onClick={() => setCmp([cmp[0], cmp[1] === v.id ? null : v.id])}
              style={{
                ...BTN_SMALL,
                minHeight: 44,
                padding: '8px 12px',
                fontSize: 12,
                background: cmp[1] === v.id ? 'rgba(96,165,250,0.18)' : 'var(--surface-2, #181d26)',
                color: 'var(--text, #f8fafc)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              B
            </button>
            <button
              data-cb="variant-restore"
              aria-label={L(`Вернуть ${v.name}`, `Restore ${v.name}`)}
              onClick={() => {
                onRestore(v);
                onMsg?.(L(`↩ Вариант «${v.name}» восстановлен`, `↩ Variant “${v.name}” restored`));
              }}
              style={{
                ...BTN_SMALL,
                minHeight: 44,
                padding: '8px 12px',
                fontSize: 12,
                background: 'rgba(167,139,250,0.16)',
                color: 'var(--accent-purple, #a78bfa)',
                border: '0.5px solid rgba(167,139,250,0.24)',
              }}
            >
              {L('↩ Вернуть', '↩ Restore')}
            </button>
            <button
              data-cb="variant-remove"
              aria-label={L(`Удалить вариант ${v.name}`, `Delete variant ${v.name}`)}
              onClick={() => {
                setList(removeCombatVariant(v.id));
                setCmp([null, null]);
                onMsg?.(L('✕ Вариант удалён', '✕ Variant deleted'));
              }}
              style={{
                ...BTN_SMALL,
                minHeight: 44,
                padding: '8px 12px',
                fontSize: 12,
                background: 'rgba(239,68,68,0.12)',
                color: 'var(--danger, #ff4757)',
                border: '0.5px solid rgba(239,68,68,0.22)',
              }}
            >
              ✕
            </button>
          </div>
        ))}

        {list.length >= COMBAT_VARIANTS_CAP && (
          <InfoBanner tone="warn">
            {L(
              `Хранится максимум ${COMBAT_VARIANTS_CAP} вариантов — самые старые вытесняются. Удалите лишние.`,
              `At most ${COMBAT_VARIANTS_CAP} variants are kept — the oldest are evicted. Delete the extra ones.`,
            )}
          </InfoBanner>
        )}

        {a && b && (
          <div
            data-cb="variant-diff"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
              padding: '10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', fontWeight: 700 }}>
              <Highlight color="var(--success, #2ed573)">A: {a.name}</Highlight> ·{' '}
              <Highlight color="var(--info, #1e90ff)">B: {b.name}</Highlight>
            </div>
            {rows.every((r) => !r.changed) && (
              <InfoBanner tone="info">
                {L(
                  'Варианты идентичны — различаются только именем.',
                  'The variants are identical — they differ only by name.',
                )}
              </InfoBanner>
            )}
            {rows
              .filter((r) => r.changed)
              .map((r) => (
                <div
                  key={String(r.key)}
                  style={{
                    display: 'flex',
                    gap: 8,
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    fontSize: 11,
                    color: 'var(--text, #f8fafc)',
                  }}
                >
                  <span style={{ minWidth: 110 }}>{r.label}</span>
                  <Highlight color="var(--success, #2ed573)">{r.a}</Highlight>
                  <span>→</span>
                  <Highlight color="var(--info, #1e90ff)">{r.b}</Highlight>
                </div>
              ))}
          </div>
        )}

        {a && b ? (
          <MetricsTableAB a={a} b={b} rows={metricRows} />
        ) : allBase ? (
          <MetricsTableAll
            base={allBase}
            columns={allColumns}
            comparisons={allComparisons}
            canPickAb={list.length >= 2}
            onPickAb={pickAb}
          />
        ) : null}

        {a && !b && (
          <InfoBanner tone="info">
            {L(
              'Выберите второй вариант (B), чтобы увидеть разницу.',
              'Select the second variant (B) to see the difference.',
            )}
          </InfoBanner>
        )}
        {!a && b && (
          <InfoBanner tone="info">
            {L(
              'Выберите первый вариант (A), чтобы увидеть разницу.',
              'Select the first variant (A) to see the difference.',
            )}
          </InfoBanner>
        )}
      </div>
    </SectionCard>
  );
};
