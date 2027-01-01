/**
 * StudioHealthPreventionSection.tsx — раздел «Профилактика» студии «Здоровье» (HS-волна 1).
 *
 * Pr1 Календарь «сдать/пройти» (4 состояния: просрочено/сейчас/скоро/план) — по
 * требованиям фазы и фактически сданным маркерам (`prevention-due.engine`).
 * Pr4 Ретейст-часы: шаг пересдачи панели 4 недели от последнего бланка.
 * Pr2 Клинические риск-скоры — готовый блок `ClinicalRiskScores` (RiskScreen).
 * X2 Экспорт health-среза: JSON в буфер/системный share (web: clipboard).
 */
import React, { useMemo, useState } from 'react';
import { useDataLink } from '../../../core/data-link';
import {
  buildPreventionPlan,
  summarizePrevention,
  PREVENTION_STATE_LABELS,
  type PreventionItem,
  type PreventionState,
} from '../../../engines/studios/prevention-due.engine';
import { resolveHealthAasLens } from '../../../engines/studios/health-lens';
import { computeProfileHealthScore } from '../../../engines/studios/health-pulse.engine';
import { getUnifiedHealthEntries } from '../../../engines/health-diary.engine';
import { ClinicalRiskScores } from '../RiskScreen_parts/ClinicalRiskScores';
import { shareOrCopyText } from '../NutritionScreen_parts/IndividualPlan/planner-day-print';
import { EmptyState, LedgerTable, MetricFigure, Note, StageTitle, StatusTag, Worksheet } from './StudioKit';
import {
  HealthRemindersWorksheet,
  NaturalScreeningWorksheet,
  RiskWhatIfWorksheet,
} from './StudioHealthPreventionExtras';

type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';

function stateTone(state: PreventionState): Tone {
  if (state === 'overdue') return 'danger';
  if (state === 'now') return 'warn';
  if (state === 'soon') return 'signal';
  return 'neutral';
}

export const StudioHealthPreventionSection: React.FC = () => {
  const linked = useDataLink();
  const [exportState, setExportState] = useState<'idle' | 'ok' | 'fail'>('idle');

  const pharma = (linked.profile?.settings as { pharma?: Record<string, unknown> } | undefined)?.pharma;
  const phase = String(pharma?.phase || '');
  const lens = useMemo(
    () => resolveHealthAasLens((pharma || null) as Parameters<typeof resolveHealthAasLens>[0]),
    [pharma],
  );

  const items = useMemo(() => buildPreventionPlan({ labs: linked.labs, phase }), [linked.labs, phase]);
  const sum = summarizePrevention(items);

  const columns = [
    {
      key: 'title',
      label: 'Что сдать / пройти',
      render: (row: PreventionItem) => (
        <div className="health-prev-title-cell">
          <span className="health-prev-title">{row.title}</span>
          <span className="health-prev-detail">{row.detail}</span>
        </div>
      ),
    },
    {
      key: 'state',
      label: 'Статус',
      render: (row: PreventionItem) => (
        <StatusTag tone={stateTone(row.state)}>{PREVENTION_STATE_LABELS[row.state]}</StatusTag>
      ),
    },
    {
      key: 'due',
      label: 'Срок',
      render: (row: PreventionItem) => <span className="health-prev-due">{row.dueDate || '—'}</span>,
    },
  ];

  const onExport = async () => {
    try {
      let diaryEntries = 0;
      try {
        diaryEntries = getUnifiedHealthEntries().length;
      } catch {
        diaryEntries = 0;
      }
      const score = computeProfileHealthScore();
      const slice = {
        schema: 'he.health.slice.v1',
        exportedAt: new Date().toISOString(),
        phase: phase || 'baseline',
        lens: lens.id,
        healthScore: { overall: score.overallScore, label: score.label, breakdown: score.breakdown },
        prevention: items.map((it) => ({
          id: it.id,
          title: it.title,
          state: it.state,
          dueDate: it.dueDate || null,
        })),
        diaryEntries,
      };
      const ok = await shareOrCopyText('Health-срез JSON', JSON.stringify(slice, null, 2));
      setExportState(ok ? 'ok' : 'fail');
    } catch {
      setExportState('fail');
    }
  };

  return (
    <div className="health-prevention">
      <StageTitle
        title="Профилактика"
        hint="Календарь «сдать/пройти» по вашей фазе, клинические риск-скоры и экспорт health-среза."
      />

      <Worksheet
        label="Календарь профилактики"
        desc="4 состояния: просрочено → сейчас → скоро → план. Источник: требования анализов по фазе и фактические бланки."
      >
        <div className="health-prev-metrics">
          <MetricFigure value={sum.overdue} label="просрочено" tone={sum.overdue > 0 ? 'danger' : 'ok'} />
          <MetricFigure value={sum.now} label="сейчас" tone={sum.now > 0 ? 'warn' : 'neutral'} />
          <MetricFigure value={sum.soon} label="скоро" tone={sum.soon > 0 ? 'signal' : 'neutral'} />
          <MetricFigure value={sum.planned} label="план" />
        </div>
        <LedgerTable<PreventionItem>
          columns={columns}
          rows={items}
          rowKey={(row) => row.id}
          ariaLabel="Календарь профилактики: что сдать и когда"
          empty={
            <EmptyState
              title="Список пуст"
              hint="Для текущей фазы требования анализов выполнены — пересдача появится по шагу 4 недели от последнего бланка."
            />
          }
        />
        {linked.labs.length === 0 ? (
          <Note tone="warn">
            Анализов ещё нет. Базовый чек-ап (кровь + моча по требованиям фазы) — первая точка, с которой всё начнётся.
          </Note>
        ) : null}
      </Worksheet>

      <NaturalScreeningWorksheet profile={linked.profile} />

      <Worksheet
        label="Клинические риск-скоры"
        desc="PREVENT / SCORE2 / FIB-4 / eGFR+UACR / HCT / HPG — модель, не прогноз; блок из «Рисков»"
      >
        <ClinicalRiskScores />
      </Worksheet>

      <RiskWhatIfWorksheet profile={linked.profile} labs={linked.labs} />

      <HealthRemindersWorksheet labs={linked.labs} phase={phase} />

      <Worksheet
        label="Экспорт health-среза"
        desc="JSON: индекс, линза, календарь профилактики и число записей дневника"
      >
        <button
          type="button"
          className="tstudio-btn"
          data-kind="default"
          onClick={() => {
            void onExport();
          }}
        >
          Скопировать JSON health-среза
        </button>
        {exportState === 'ok' ? (
          <p className="health-export-status" role="status">
            JSON скопирован (или отправлен через «Поделиться»).
          </p>
        ) : exportState === 'fail' ? (
          <p className="health-export-status" role="status">
            Не удалось скопировать — проверьте разрешение буфера обмена.
          </p>
        ) : null}
      </Worksheet>
    </div>
  );
};

export default StudioHealthPreventionSection;
