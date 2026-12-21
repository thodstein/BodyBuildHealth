import React, { useMemo, useState } from 'react';
import { buildArmAnnualTimeline, type ArmAnnualPeakInput } from '../../../engines/arm/arm-annual-model';
import { ArmBadge, ArmNotice } from './arm-ui-states';

export function ArmAnnualTimelineV2(props: {
  initialWeeks?: number;
  initialStartDate?: string;
  onApplyPeaks?: (peaks: ArmAnnualPeakInput[], weeks: number, startDate?: string) => void;
}) {
  const [weeks, setWeeks] = useState<number>(props.initialWeeks || 16);
  const [startDate, setStartDate] = useState<string>(props.initialStartDate || '');
  const [peakText, setPeakText] = useState<string>('8:A:Главный старт\n16:B:Второй старт');
  const peaks = useMemo<ArmAnnualPeakInput[]>(() => {
    const out: ArmAnnualPeakInput[] = [];
    for (const line of peakText.split(/\r?\n/)) {
      const [w, pr, ...name] = line.split(':');
      const week = Number(w);
      if (!Number.isFinite(week) || week <= 0) continue;
      const priority = pr === 'A' || pr === 'B' || pr === 'C' ? pr : 'B';
      out.push({ week, priority, name: name.join(':').trim() || `Старт (нед ${week})` });
    }
    return out;
  }, [peakText]);
  const model = useMemo(
    () => buildArmAnnualTimeline({ weeks, startDate: startDate || undefined, peaks }),
    [weeks, startDate, peaks],
  );
  return (
    <div data-arm="v2-annual">
      <div className="av2-card">
        <h3 className="av2-card-title">Годовой план и мультипик</h3>
        <div className="av2-grid2">
          <label className="av2-field">
            <span className="av2-label">Недель в году (4–52)</span>
            <input
              className="av2-input"
              inputMode="numeric"
              value={String(weeks)}
              onChange={(e) => {
                const n = Math.max(4, Math.min(52, Math.round(Number(e.target.value) || 16)));
                setWeeks(n);
              }}
              aria-label="Недель в году"
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">Дата старта (YYYY-MM-DD, необязательно)</span>
            <input
              className="av2-input"
              inputMode="numeric"
              placeholder="2027-01-04"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value.trim())}
              aria-label="Дата старта года"
            />
          </label>
        </div>
        <label className="av2-field" style={{ marginTop: 12 }}>
          <span className="av2-label">Пики: неделя:приоритет(A/B/C):название (по строке)</span>
          <textarea
            className="av2-textarea"
            value={peakText}
            onChange={(e) => setPeakText(e.target.value)}
            aria-label="Пики года"
          />
        </label>
      </div>
      {model.warnings.length ? <ArmNotice tone="warn">{model.warnings.join(' · ')}</ArmNotice> : null}
      <div className="av2-card">
        <h3 className="av2-card-title">Таймлайн</h3>
        <div className="av2-weeks" role="list" aria-label="Недели годового плана">
          {model.weeks.map((w) => (
            <div
              key={w.week}
              role="listitem"
              className="av2-week-btn"
              title={`Н${w.week}: ${w.phase}${w.dateIso ? ` · ${w.dateIso}` : ''}${w.peak ? ` · пик ${w.peak.name}` : ''}`}
              style={{ cursor: 'default' }}
            >
              <span>Н{w.week}</span>
              <span>
                {w.phase === 'accumulation'
                  ? 'база'
                  : w.phase === 'intensification'
                    ? 'интенс'
                    : w.phase === 'deload'
                      ? 'делод'
                      : w.phase === 'peaking'
                        ? 'пик'
                        : 'восст'}
              </span>
              {w.peak ? <span>🏁{w.peak.priority}</span> : null}
            </div>
          ))}
        </div>
        <div className="av2-row" style={{ marginTop: 8 }}>
          <ArmBadge tone="ok">база</ArmBadge>
          <ArmBadge tone="info">интенсификация</ArmBadge>
          <ArmBadge tone="warn">делод/тейпер</ArmBadge>
          <ArmBadge tone="danger">пик</ArmBadge>
        </div>
      </div>
      <div className="av2-card">
        <h3 className="av2-card-title">Блоки</h3>
        <ul>
          {model.blocks.map((b) => (
            <li key={b.id}>
              <strong>{b.title}</strong> · {b.weeks} нед · {b.phase} · {b.focus}
            </li>
          ))}
        </ul>
        {model.peaks.length ? (
          <ul>
            {model.peaks.map((p) => (
              <li key={`${p.week}-${p.priority}`}>
                Пик «{p.name}» — неделя {p.week}, приоритет {p.priority}
                {p.dateIso ? `, дата ${p.dateIso}` : ''}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="av2-sub">{model.rationale.join(' ')}</p>
        {props.onApplyPeaks ? (
          <button
            type="button"
            className="av2-btn av2-btn-primary"
            onClick={() => props.onApplyPeaks?.(peaks, weeks, startDate || undefined)}
          >
            Применить пики к плану
          </button>
        ) : null}
      </div>
    </div>
  );
}
