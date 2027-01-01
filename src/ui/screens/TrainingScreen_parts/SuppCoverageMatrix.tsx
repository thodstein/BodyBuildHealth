/**
 * SuppCoverageMatrix.tsx — S4 «Покрытие дефицитов» студии «Здоровье» (R-SUPPS, HS-2).
 *
 * Матрица «дефицит × что закрывает в стеке». Источники дефицитов — только реальные
 * движки: `computeTierAdjustments` по последним значениям анализов (низкая сторона
 * шкалы, единицы приводятся `readFlatLabs`) и `buildMicronutrientReport` по дневнику
 * питания. Цели закрытия — id, которые движок сам предлагает (addSubs/titrations
 * tier-рекомендаций; для микронутриентов — сопоставление id нутриента с каталогом),
 * с фильтром «только БАД» (`spaceOf`). Статус: закрыт / частично / не закрыт / нет данных.
 */
import React, { useMemo } from 'react';
import type { HealthStackItem } from '../../../engines/studios/supp-stack-view';
import {
  canonicalStackId,
  stackCatalogEntry,
  stackSubstanceName,
} from '../../../engines/studios/supp-interactions.engine';
import { computeTierAdjustments } from '../../../data/lab-tier-recommendations';
import { LAB_TIERS, getTierLabel, tierMarkerKey, type Tier } from '../../../data/lab-tier-ranges';
import { readFlatLabs } from '../../../engines/lab-flat';
import {
  buildMicronutrientReport,
  type MicronutrientReportResult,
} from '../../../engines/studios/micronutrient-report.engine';
import { spaceOf } from '../../../engines/support-hub/spaces';
import { readDiaryV2 } from '../NutritionScreen_parts/diary-storage-v2';
import { EmptyState, LedgerTable, MetricFigure, Note, StatusTag } from './StudioKit';
import { useHealthT } from './health-studio-i18n';

type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';

export type DeficitCoverageStatus = 'covered' | 'partial' | 'uncovered' | 'no_data';

export const DEFICIT_COVERAGE_STATUS_LABELS: Record<DeficitCoverageStatus, string> = {
  covered: 'закрыт',
  partial: 'частично',
  uncovered: 'не закрыт',
  no_data: 'нет данных',
};

const DEFICIT_COVERAGE_STATUS_LABELS_EN: Record<DeficitCoverageStatus, string> = {
  covered: 'covered',
  partial: 'partial',
  uncovered: 'uncovered',
  no_data: 'no data',
};

export interface DeficitCoverageRow {
  id: string;
  source: 'labs' | 'nutrition';
  marker: string;
  title: string;
  detail: string;
  targets: string[];
  targetNames: string[];
  coveredBy: string[];
  status: DeficitCoverageStatus;
}

export interface LabLike {
  code?: string;
  name?: string;
  value?: number;
  unit?: string;
  date?: string;
}

export interface BuildDeficitCoverageInput {
  items: HealthStackItem[];
  labs?: LabLike[] | null;
  sex?: 'male' | 'female';
  microReport?: MicronutrientReportResult | null;
}

export interface SuppCoverageMatrixProps {
  items: HealthStackItem[];
  labs?: LabLike[] | null;
  sex?: 'male' | 'female';
  age?: number;
}

/** id нутриента отчёта → id вещества каталога (сопоставление данных, не новые факты). */
const MICRO_NUTRIENT_TARGET: Record<string, string[]> = {
  vitamin_c: ['vitamin_c'],
  vitamin_d: ['vitamin_d3'],
  vitamin_b12: ['vitamin_b12'],
  folate: ['folate'],
  iron: ['iron'],
  calcium: ['calcium'],
  magnesium: ['magnesium'],
  zinc: ['zinc'],
  potassium: ['potassium'],
  sodium: [],
};

function isSupplementTarget(id: string): boolean {
  const cat = stackCatalogEntry(id);
  return (
    spaceOf({
      id,
      nameRu: cat?.nameRu,
      nameEn: cat?.name,
      categories: cat?.category || [],
    }) === 'supplement'
  );
}

function latestLabPoints(labs: LabLike[]): Array<{ code: string; value: number; unit?: string; date?: string }> {
  const valid: Array<{ code: string; value: number; unit?: string; date?: string }> = [];
  for (const lab of Array.isArray(labs) ? labs : []) {
    if (!lab || typeof lab !== 'object') continue;
    const code = String(lab.code || '')
      .trim()
      .toUpperCase();
    const value = lab.value;
    if (!code || typeof value !== 'number' || !Number.isFinite(value)) continue;
    const point: { code: string; value: number; unit?: string; date?: string } = { code, value };
    if (typeof lab.unit === 'string' && lab.unit.trim()) point.unit = lab.unit.trim();
    if (typeof lab.date === 'string' && lab.date.trim()) point.date = lab.date.trim();
    valid.push(point);
  }
  valid.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const byCode = new Map<string, { code: string; value: number; unit?: string; date?: string }>();
  for (const point of valid) byCode.set(point.code, point);
  return Array.from(byCode.values());
}

function matchedStack(items: HealthStackItem[], targets: string[]) {
  const stackTokens: Array<{ name: string; token: string; alt: string }> = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || typeof item !== 'object') continue;
    const token = canonicalStackId(item.substanceId || item.id || '');
    const alt = canonicalStackId(item.id || '');
    if (token || alt) stackTokens.push({ name: item.name || item.substanceId || item.id, token, alt });
  }
  const coveredBy: string[] = [];
  const matchedTargets: string[] = [];
  const unmatchedTargets: string[] = [];
  for (const target of targets) {
    const token = canonicalStackId(target);
    const hit = stackTokens.some((s) => token && (s.token === token || s.alt === token));
    if (hit) {
      matchedTargets.push(target);
      for (const s of stackTokens) {
        if (token && (s.token === token || s.alt === token) && !coveredBy.includes(s.name)) coveredBy.push(s.name);
      }
    } else {
      unmatchedTargets.push(target);
    }
  }
  let status: DeficitCoverageStatus;
  if (targets.length === 0) status = 'no_data';
  else if (matchedTargets.length === 0) status = 'uncovered';
  else if (unmatchedTargets.length === 0) status = 'covered';
  else status = 'partial';
  return { coveredBy, status };
}

function uniq(list: string[]): string[] {
  const out: string[] = [];
  for (const v of list) {
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

function toRow(input: {
  id: string;
  source: 'labs' | 'nutrition';
  marker: string;
  title: string;
  detail: string;
  targetsRaw: string[];
  items: HealthStackItem[];
}): DeficitCoverageRow {
  const targets = uniq(input.targetsRaw.filter(isSupplementTarget));
  const targetNames = targets.map((id) => stackSubstanceName(id));
  const { coveredBy, status } = matchedStack(input.items, targets);
  return {
    id: input.id,
    source: input.source,
    marker: input.marker,
    title: input.title,
    detail: input.detail,
    targets,
    targetNames,
    coveredBy,
    status,
  };
}

export function buildDeficitCoverageRows(input: BuildDeficitCoverageInput): DeficitCoverageRow[] {
  const items = Array.isArray(input.items) ? input.items : [];
  const rows: DeficitCoverageRow[] = [];

  const points = latestLabPoints(input.labs || []);
  if (points.length > 0) {
    const flat = readFlatLabs(points);
    if (Object.keys(flat.values).length > 0) {
      const adj = computeTierAdjustments(flat.values, input.sex);
      const targetsByMarker = new Map<string, string[]>();
      for (const sub of adj.addSubs) {
        const list = targetsByMarker.get(sub.marker) ?? [];
        list.push(sub.id);
        targetsByMarker.set(sub.marker, list);
      }
      for (const t of adj.titrations) {
        const list = targetsByMarker.get(t.marker) ?? [];
        list.push(t.id);
        targetsByMarker.set(t.marker, list);
      }
      const seenMarkers = new Set<string>();
      for (const summary of adj.tierSummary) {
        if (summary.tier <= 0) continue;
        if (seenMarkers.has(summary.marker)) continue;
        const def = LAB_TIERS[tierMarkerKey(summary.marker)];
        if (!def) continue;
        const mid = (def.normal[0] + def.normal[1]) / 2;
        const isHighSide = def.direction === 'both' && summary.value > mid;
        const lowSide = def.direction === 'low' || (def.direction === 'both' && !isHighSide);
        if (!lowSide) continue;
        seenMarkers.add(summary.marker);
        const unit = def.unit ? ` ${def.unit}` : '';
        const valueText = `${Math.round(summary.value * 100) / 100}${unit}`;
        const tierLabel = getTierLabel(summary.tier as Tier);
        rows.push(
          toRow({
            id: `lab:${summary.marker}`,
            source: 'labs',
            marker: summary.marker,
            title: def.label || summary.marker,
            detail: `${valueText} · ${tierLabel} (T${summary.tier})`,
            targetsRaw: targetsByMarker.get(summary.marker) || [],
            items,
          }),
        );
      }
    }
  }

  if (input.microReport?.hasData) {
    for (const micro of input.microReport.items) {
      if (micro.status !== 'low') continue;
      rows.push(
        toRow({
          id: `nutrition:${micro.id}`,
          source: 'nutrition',
          marker: micro.id,
          title: micro.label,
          detail: `среднее ${micro.avg} ${micro.unit} из ${micro.norm} ${micro.unit} (${micro.pct}%) · дневник питания`,
          targetsRaw: MICRO_NUTRIENT_TARGET[micro.id] || [],
          items,
        }),
      );
    }
  }

  const rank: Record<DeficitCoverageStatus, number> = {
    uncovered: 0,
    partial: 1,
    no_data: 2,
    covered: 3,
  };
  rows.sort((a, b) => rank[a.status] - rank[b.status] || a.title.localeCompare(b.title, 'ru'));
  return rows;
}

function statusTone(status: DeficitCoverageStatus): Tone {
  if (status === 'covered') return 'ok';
  if (status === 'partial') return 'warn';
  if (status === 'uncovered') return 'danger';
  return 'neutral';
}

function readMicroReportFromDiary(sex: 'male' | 'female', age?: number): MicronutrientReportResult | null {
  try {
    const diary = readDiaryV2();
    const days: Array<{ date: string; items: Array<{ name: string; micros?: Record<string, number> }> }> = [];
    for (const [date, day] of Object.entries(diary || {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const meals = (day as { meals?: Record<string, Array<{ name?: string; micros?: Record<string, number> }>> })
        ?.meals;
      if (!meals || typeof meals !== 'object') continue;
      const items: Array<{ name: string; micros?: Record<string, number> }> = [];
      for (const mealItems of Object.values(meals)) {
        if (!Array.isArray(mealItems)) continue;
        for (const it of mealItems) {
          const micros = it?.micros && typeof it.micros === 'object' ? it.micros : undefined;
          items.push({ name: String(it?.name || ''), micros });
        }
      }
      if (items.length > 0) days.push({ date, items });
    }
    if (days.length === 0) return null;
    return buildMicronutrientReport({ days, sex, age });
  } catch {
    return null;
  }
}

export const SuppCoverageMatrix: React.FC<SuppCoverageMatrixProps> = ({ items, labs, sex = 'male', age }) => {
  const { t } = useHealthT();
  const safeSex: 'male' | 'female' = sex === 'female' ? 'female' : 'male';
  const microReport = useMemo(() => readMicroReportFromDiary(safeSex, age), [safeSex, age]);
  const rows = useMemo(
    () =>
      buildDeficitCoverageRows({
        items,
        labs: labs || [],
        sex: safeSex,
        microReport,
      }),
    [items, labs, safeSex, microReport],
  );

  const counts = useMemo(() => {
    const out: Record<DeficitCoverageStatus, number> = {
      covered: 0,
      partial: 0,
      uncovered: 0,
      no_data: 0,
    };
    for (const row of rows) out[row.status] += 1;
    return out;
  }, [rows]);

  const columns = [
    {
      key: 'deficit',
      label: t('Дефицит', 'Deficit'),
      render: (row: DeficitCoverageRow) => (
        <div className="supp-cov-deficit">
          <span className="supp-cov-title">{row.title}</span>
          <span className="supp-cov-detail">{row.detail}</span>
          <span className="supp-cov-src">
            {row.source === 'labs'
              ? t('анализы · tier-рекомендации', 'labs · tier recommendations')
              : t('дневник питания · микронутриенты', 'nutrition diary · micronutrients')}
          </span>
        </div>
      ),
    },
    {
      key: 'targets',
      label: t('Что предлагает движок', 'What the engine suggests'),
      render: (row: DeficitCoverageRow) => (
        <span className="supp-cov-targets">
          {row.targetNames.length > 0 ? row.targetNames.join(', ') : t('нет данных', 'no data')}
        </span>
      ),
    },
    {
      key: 'stack',
      label: t('В моём стеке', 'In my stack'),
      render: (row: DeficitCoverageRow) => (
        <span className="supp-cov-stack">{row.coveredBy.length > 0 ? row.coveredBy.join(', ') : '—'}</span>
      ),
    },
    {
      key: 'status',
      label: t('Статус', 'Status'),
      render: (row: DeficitCoverageRow) => (
        <StatusTag tone={statusTone(row.status)}>
          {t(DEFICIT_COVERAGE_STATUS_LABELS[row.status], DEFICIT_COVERAGE_STATUS_LABELS_EN[row.status])}
        </StatusTag>
      ),
    },
  ];

  const hasStack = Array.isArray(items) && items.length > 0;

  return (
    <div className="supp-cov" role="region" aria-label={t('Покрытие дефицитов стеком', 'Deficit coverage by stack')}>
      {rows.length === 0 ? (
        <EmptyState
          title={t('Дефицитов пока нет', 'No deficits yet')}
          hint={t(
            'Матрица строится по низким маркерам анализов и дневнику питания с микронутриентами. Добавьте анализы или записи еды — дефициты появятся здесь.',
            'The matrix is built from low lab markers and the micronutrient food diary. Add labs or food entries — deficits will appear here.',
          )}
        />
      ) : (
        <>
          <div className="supp-cov-metrics">
            <MetricFigure
              value={counts.uncovered}
              label={t('не закрыто', 'uncovered')}
              tone={counts.uncovered > 0 ? 'danger' : 'neutral'}
            />
            <MetricFigure
              value={counts.partial}
              label={t('частично', 'partial')}
              tone={counts.partial > 0 ? 'warn' : 'neutral'}
            />
            <MetricFigure
              value={counts.covered}
              label={t('закрыто', 'covered')}
              tone={counts.covered > 0 ? 'ok' : 'neutral'}
            />
            <MetricFigure value={counts.no_data} label={t('нет данных движка', 'no engine data')} />
          </div>
          {!hasStack ? (
            <Note tone="warn">
              {t(
                'Стек пуст — закрывать дефициты пока нечем. Добавьте позиции в «Мой стек» или из «Подбора БАД».',
                'The stack is empty — nothing to cover deficits with yet. Add items to “My stack” or from “Supplement finder”.',
              )}
            </Note>
          ) : null}
          <LedgerTable<DeficitCoverageRow>
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            ariaLabel={t(
              'Покрытие дефицитов: дефицит × что закрывает в стеке',
              'Deficit coverage: deficit × what covers it in the stack',
            )}
          />
        </>
      )}
      <Note tone="neutral" source="lab-tier-recommendations.ts · micronutrient-report.engine.ts">
        {t(
          'Только ориентиры движков; не диагноз и не назначение. «Нет данных» у дефицита значит, что движок не предлагает БАД для этого маркера, — это не значит, что дефицита нет.',
          'Engine guidance only; not a diagnosis or prescription. “No data” for a deficit means the engine does not suggest a supplement for this marker — it does not mean there is no deficit.',
        )}
      </Note>
    </div>
  );
};

export default SuppCoverageMatrix;
