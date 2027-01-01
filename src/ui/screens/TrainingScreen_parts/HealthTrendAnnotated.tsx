/**
 * HealthTrendAnnotated.tsx — L3 «Тренд с разметкой событий» студии «Здоровье» (HS-1).
 *
 * График маркера: полоса нормы (из бланка или нормы приложения), точки значений и
 * вертикальные метки событий (курс, инъекции, ПКТ, старт БАД, симптомы). Метки
 * строятся `health-annotations.ts` из реальных дат; выдуманных событий нет.
 */
import React, { useMemo, useState } from 'react';
import type { LabPoint } from '../../../core/types';
import { getLabNorm } from '../../../engines/lab-norms.engine';
import {
  ANNOTATION_KIND_LABELS,
  annotationsInRange,
  markerSeries,
  markersWithSeries,
  type HealthAnnotation,
} from '../../../engines/studios/health-annotations';
import { EmptyState, SegTextTabs } from './StudioKit';

export interface HealthTrendAnnotatedProps {
  labs: LabPoint[];
  annotations: HealthAnnotation[];
  sex?: 'male' | 'female';
}

const W = 340;
const H = 176;
const PAD = { l: 40, r: 12, t: 16, b: 26 };

function dayMs(iso: string): number {
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(t) ? t : 0;
}

function fmtNum(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 100) return String(Math.round(v));
  if (abs >= 10) return String(Math.round(v * 10) / 10);
  return String(Math.round(v * 100) / 100);
}

function fmtRange(low?: number, high?: number): string {
  if (low != null && high != null) return `${fmtNum(low)}–${fmtNum(high)}`;
  if (high != null) return `<${fmtNum(high)}`;
  if (low != null) return `>${fmtNum(low)}`;
  return '—';
}

export const HealthTrendAnnotated: React.FC<HealthTrendAnnotatedProps> = ({ labs, annotations, sex }) => {
  const markers = useMemo(() => markersWithSeries(labs), [labs]);
  const [picked, setPicked] = useState<string>('');
  const active = useMemo(() => {
    if (picked && markers.some((m) => m.code === picked)) return picked;
    return markers[0]?.code || '';
  }, [picked, markers]);

  const series = useMemo(() => (active ? markerSeries(labs, active) : []), [labs, active]);

  if (markers.length === 0) {
    return (
      <EmptyState
        title="Тренд пока не построить"
        hint="Нужны минимум два измерения одного маркера в разные даты — тогда появится график с полосой нормы и метками событий."
      />
    );
  }

  const last = series[series.length - 1];
  const norm = getLabNorm(active, sex);
  const bandLow = last?.refLow ?? norm?.lln;
  const bandHigh = last?.refHigh ?? norm?.uln;
  const bandSource = last?.refLow != null || last?.refHigh != null ? 'бланк' : 'приложение';

  const values = series.map((p) => p.value);
  const domainVals = [...values];
  if (bandLow != null && Number.isFinite(bandLow)) domainVals.push(bandLow);
  if (bandHigh != null && Number.isFinite(bandHigh)) domainVals.push(bandHigh);
  let yMin = Math.min(...domainVals);
  let yMax = Math.max(...domainVals);
  if (yMin === yMax) {
    yMin -= 1;
    yMax += 1;
  }
  const yPad = (yMax - yMin) * 0.12;
  yMin -= yPad;
  yMax += yPad;

  const times = series.map((p) => dayMs(p.date));
  const tMin = Math.min(...times);
  const tMax = Math.max(...times);
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const xOf = (t: number) => (tMax === tMin ? PAD.l + plotW / 2 : PAD.l + ((t - tMin) / (tMax - tMin)) * plotW);
  const yOf = (v: number) => PAD.t + (1 - (v - yMin) / (yMax - yMin)) * plotH;

  const points = series.map((p, i) => ({
    date: p.date,
    value: p.value,
    x: xOf(times[i]),
    y: yOf(p.value),
  }));
  const line = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  const firstDate = series[0].date;
  const lastDate = series[series.length - 1].date;
  const inRange = annotationsInRange(annotations, firstDate, lastDate);

  const bandTop = bandHigh != null && Number.isFinite(bandHigh) ? yOf(bandHigh) : null;
  const bandBottom = bandLow != null && Number.isFinite(bandLow) ? yOf(bandLow) : null;

  return (
    <div className="health-trend" data-trend-marker={active}>
      <SegTextTabs<string>
        items={markers.map((m) => ({ id: m.code, label: `${m.code} · ${m.points}` }))}
        value={active}
        onChange={setPicked}
        ariaLabel="Маркер для графика тренда"
        idPrefix="health-trend-marker"
      />
      <svg
        className="hta-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Тренд ${active}: ${series.length} измерений, последнее ${fmtNum(last.value)} ${last.unit || ''}`}
        data-annotated-chart="1"
      >
        <line className="hta-axis" x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={H - PAD.b} />
        <line className="hta-axis" x1={PAD.l} y1={H - PAD.b} x2={W - PAD.r} y2={H - PAD.b} />
        {bandTop != null && bandBottom != null ? (
          <rect
            className="hta-band"
            x={PAD.l}
            y={Math.min(bandTop, bandBottom)}
            width={plotW}
            height={Math.max(2, Math.abs(bandBottom - bandTop))}
            data-band="1"
          />
        ) : null}
        {inRange.map((a) => {
          const x = xOf(dayMs(a.date));
          return (
            <g key={a.id} className="hta-ann" data-kind={a.kind}>
              <line x1={x} y1={PAD.t} x2={x} y2={H - PAD.b} />
              <circle cx={x} cy={PAD.t - 6} r={3.2} />
              <title>
                {a.date} · {ANNOTATION_KIND_LABELS[a.kind]}: {a.label}
              </title>
            </g>
          );
        })}
        <polyline className="hta-line" points={line} fill="none" />
        {points.map((p) => (
          <g key={p.date} className="hta-point">
            <circle cx={p.x} cy={p.y} r={3.6} />
            <title>
              {p.date}: {fmtNum(p.value)} {last.unit || ''}
            </title>
          </g>
        ))}
        <text className="hta-tick" x={PAD.l - 4} y={PAD.t + 4} textAnchor="end">
          {fmtNum(yMax)}
        </text>
        <text className="hta-tick" x={PAD.l - 4} y={H - PAD.b} textAnchor="end">
          {fmtNum(yMin)}
        </text>
        <text className="hta-tick" x={PAD.l} y={H - 8} textAnchor="start">
          {firstDate.slice(8, 10)}.{firstDate.slice(5, 7)}
        </text>
        <text className="hta-tick" x={W - PAD.r} y={H - 8} textAnchor="end">
          {lastDate.slice(8, 10)}.{lastDate.slice(5, 7)}
        </text>
      </svg>
      <p className="health-trend-meta">
        Норма ({bandSource}): <b>{fmtRange(bandLow, bandHigh)}</b>
        {last.unit ? ` ${last.unit}` : ''} · последнее:{' '}
        <b>
          {fmtNum(last.value)} {last.unit || ''}
        </b>{' '}
        ({last.date})
      </p>
      {inRange.length > 0 ? (
        <ul className="health-trend-anns" aria-label="События на графике">
          {inRange.map((a) => (
            <li key={a.id} className="health-trend-ann" data-kind={a.kind}>
              <span className="health-trend-ann-date">{a.date}</span>
              <span className="health-trend-ann-kind">{ANNOTATION_KIND_LABELS[a.kind]}</span>
              <span className="health-trend-ann-label">{a.label}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="health-trend-noann">
          Событий (курс, инъекции, БАД, симптомы) в этом интервале дат нет — график без меток.
        </p>
      )}
    </div>
  );
};

export default HealthTrendAnnotated;
