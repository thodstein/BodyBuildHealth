/**
 * StudioHealthLabsSection.tsx — раздел «Анализы» студии «Здоровье» (HS-волна 1).
 *
 * L1: панели анализов со статусом (12 групп: «N из M в норме», отклонения, критические
 * маркеры) — компактная сводка над полным экраном.
 * Встраивает существующий `LabsScreen` (5 подвкладок: обзор/текущие/каталог/журнал/
 * тренды) в оболочку студии без дублирования кода: старт сразу с рабочих вкладок
 * (`initialSubTab="current"`), hero-обложка и кнопка «Назад в Лабораторию» в студии
 * скрыты (CSS `.health-labs-embed` + перехват клика), чтобы экран не «уезжал» в
 * полноэкранный оверлей лаборатории.
 */
import React, { useMemo } from 'react';
import { useDataLink } from '../../../core/data-link';
import { buildLabPanels, type LabPanelRow } from '../../../engines/studios/labs-panels.engine';
import { EmptyState, MetricFigure, SkeletonLines, StatusTag, Worksheet } from './StudioKit';

const LabsScreenLazy = React.lazy(() => import('../LabsScreen').then((m) => ({ default: m.LabsScreen })));

type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';

function panelTone(status: LabPanelRow['status']): Tone {
  if (status === 'alert') return 'danger';
  if (status === 'watch') return 'warn';
  return 'ok';
}

function fmtValue(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 100) return String(Math.round(v));
  if (abs >= 10) return String(Math.round(v * 10) / 10);
  return String(Math.round(v * 100) / 100);
}

export const StudioHealthLabsSection: React.FC = () => {
  const linked = useDataLink();
  const summary = useMemo(() => buildLabPanels(linked.labAnalysis?.interpretations || []), [linked.labAnalysis]);
  const normalPanels = summary.panels.filter((p) => p.status === 'normal').length;
  const measured = summary.measuredPanels;
  const panelsTone: Tone =
    summary.critical > 0 ? 'danger' : summary.outOfRange > 0 ? 'warn' : measured > 0 ? 'ok' : 'neutral';

  return (
    <div className="health-labs">
      <Worksheet
        label="Панели анализов"
        desc="12 клинических групп: сколько маркеров в норме, где отклонения и критические значения"
      >
        {measured === 0 ? (
          <EmptyState
            title="Анализов пока нет"
            hint="Загрузите бланк в разделе ниже — панели, статусы и критические маркеры появятся автоматически."
          />
        ) : (
          <>
            <div className="health-panels-metrics">
              <MetricFigure
                value={`${normalPanels} из ${measured}`}
                label="панелей в норме"
                tone={panelsTone === 'neutral' ? 'neutral' : panelsTone}
              />
              <MetricFigure
                value={`${summary.inRange} из ${summary.totalMarkers}`}
                label="маркеров в норме"
                tone={summary.outOfRange > 0 ? 'warn' : 'ok'}
              />
              <MetricFigure
                value={summary.critical}
                label="критических"
                tone={summary.critical > 0 ? 'danger' : 'ok'}
              />
            </div>
            <ul className="health-panels" aria-label="Панели анализов со статусом">
              {summary.panels.map((p) => (
                <li key={p.id} className="health-panel" data-status={p.status}>
                  <div className="health-panel-head">
                    <span className="health-panel-label">{p.label}</span>
                    <StatusTag tone={panelTone(p.status)}>
                      {p.inRange} из {p.total} в норме
                    </StatusTag>
                  </div>
                  <div className="health-panel-markers">
                    {p.markers.map((m) => (
                      <span
                        key={`${m.code}-${m.status}`}
                        className="health-panel-marker"
                        data-status={m.status}
                        title={`${m.code}: ${fmtValue(m.value)} (${m.status})`}
                      >
                        {m.code} {fmtValue(m.value)}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <p className="health-panels-note">
              Панелей не сдано: {summary.totalPanels - measured} из {summary.totalPanels} — план добора в разделе
              «Профилактика».
            </p>
          </>
        )}
      </Worksheet>

      <div
        className="health-labs-embed"
        onClickCapture={(e) => {
          const target = e.target as HTMLElement | null;
          if (
            target &&
            typeof target.closest === 'function' &&
            target.closest('button[aria-label="Назад в Лабораторию"]')
          ) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        <React.Suspense fallback={<SkeletonLines lines={4} label="Загрузка анализов" />}>
          <LabsScreenLazy initialSubTab="current" />
        </React.Suspense>
      </div>
    </div>
  );
};

export default StudioHealthLabsSection;
