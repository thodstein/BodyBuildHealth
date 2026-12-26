import React from 'react';
import type { RiskResult, MechanismCell } from '../../../core/types';
import { RISK_SYSTEMS } from '../../../core/constants';
import { MECHANISM_INFO, SYSTEM_INFO } from '../../../core/risk-info';
import { getRiskColor } from '../../../core/utils/risk-colors';
import { SYSTEM_MECHANISMS } from '../../../core/system-mechanisms';

interface MatrixRow {
  mechanismKey: string;
  systemKey: string;
  mechanismNum: number;
  mechanismLabel: string;
  mechanismDescription: string;
  systemLabel: string;
  raw: number;
  net: number;
  coverage: number;
  contributors: string[];
  mitigations: { substance: string; reduction: number }[];
}

export const RiskMatrix: React.FC<{
  riskResult: RiskResult;
}> = ({ riskResult }) => {
  const rows: MatrixRow[] = React.useMemo(() => {
    const result: MatrixRow[] = [];
    const mechDetail = (riskResult.mechanismDetail || {}) as any;
    const knownSysKeys = [...new Set([...Object.keys(SYSTEM_INFO), ...RISK_SYSTEMS])]
      .sort((a, b) => b.length - a.length);

    // Поддерживаем обе формы mechanismDetail: плоскую (sys_m1 / sys_1 / mech.id)
    // и вложенную toCompatibleResult ({ sys: { 1: cell } }).
    const entries: Array<[string, any]> = [];
    for (const [key, val] of Object.entries(mechDetail)) {
      if (val && typeof val === 'object' && !('raw' in (val as any)) && !('net' in (val as any))) {
        for (const [subKey, cell] of Object.entries(val as any)) entries.push([`${key}_${subKey}`, cell]);
      } else {
        entries.push([key, val]);
      }
    }

    for (const [key, cell] of entries) {
      if (!cell || typeof cell !== 'object') continue;
      let sysKey = '';
      let mechNum = 0;
      const flatM = key.match(/^(.+)_m(\d+)$/);
      if (flatM) {
        sysKey = flatM[1];
        mechNum = parseInt(flatM[2], 10);
      } else {
        sysKey = knownSysKeys.find((sk) => key === sk || key.startsWith(`${sk}_`)) || key.split('_')[0];
        mechNum = parseInt(key.slice(sysKey.length + 1), 10) || 0;
      }
      const mechInfo = MECHANISM_INFO[mechNum];
      const sysInfo = SYSTEM_INFO[sysKey];
      const rawVal = Number(cell.raw);
      const netVal = Number(cell.net);
      if (!Number.isFinite(rawVal) || !Number.isFinite(netVal)) continue;

      result.push({
        mechanismKey: key,
        systemKey: sysKey,
        mechanismNum: mechNum,
        mechanismLabel: mechInfo ? mechInfo.label : `Механизм ${mechNum || key}`,
        mechanismDescription: mechInfo ? mechInfo.description : '',
        systemLabel: sysInfo ? sysInfo.label : sysKey,
        raw: rawVal,
        net: netVal,
        coverage: Number(cell.coverage) || 0,
        contributors: Array.isArray(cell.contributors) ? cell.contributors : [],
        mitigations: Array.isArray(cell.mitigations) ? cell.mitigations : [],
      });
    }

    return result.sort((a, b) => b.net - a.net);
  }, [riskResult.mechanismDetail]);

  const systemGroups = React.useMemo(() => {
    const groups: Record<string, MatrixRow[]> = {};
    for (const row of rows) {
      if (!groups[row.systemKey]) groups[row.systemKey] = [];
      groups[row.systemKey].push(row);
    }
    return groups;
  }, [rows]);

  const [view, setView] = React.useState<'matrix' | 'systems'>('matrix');

  return (
    <div className="risk-matrix">
      <div className="card" style={{ padding:16, borderRadius: 'var(--ath-radius, 14px)', background:'var(--surface-1, #12161d)', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap:8, marginBottom: 12, flexWrap:'wrap' }}>
          <h3 style={{ margin: 0, fontSize:15, fontWeight:800, color: 'var(--text, #f8fafc)' }}>🔬 Матрица механизмов</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => setView('matrix')}
              style={{ minHeight:48, padding: '10px 18px', borderRadius: 'var(--ath-radius-sm, 10px)', border: view === 'matrix' ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: view === 'matrix' ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)', color: view === 'matrix' ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))', fontSize: 13, fontWeight:800, cursor: 'pointer' }}
            >
              Механизмы
            </button>
            <button
              onClick={() => setView('systems')}
              style={{ minHeight:48, padding: '10px 18px', borderRadius: 'var(--ath-radius-sm, 10px)', border: view === 'systems' ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: view === 'systems' ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)', color: view === 'systems' ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))', fontSize: 13, fontWeight:800, cursor: 'pointer' }}
            >
              По системам
            </button>
          </div>
        </div>

        {view === 'matrix' ? (
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap:'wrap', marginBottom: 10, fontSize: 12, fontWeight:700, color: 'var(--text, #f8fafc)' }}>
              <span>🟢 &lt;25%</span>
              <span>🟡 25–50%</span>
              <span>🟠 50–75%</span>
              <span>🔴 ≥75%</span>
            </div>

            {rows.map((row) => (
              <div key={row.mechanismKey} style={{ background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius: 14, padding: '12px', marginBottom: 8, borderLeft: `4px solid ${getRiskColor(row.net)}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap:'wrap', gap:8, marginBottom: 6 }}>
                  <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--text, #f8fafc)', minWidth:0 }}>{row.mechanismLabel}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink:0 }}>
                    <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>{row.systemLabel}</span>
                    <span style={{ padding: '4px 10px', borderRadius: 999, fontSize: 11, fontWeight: 800, background: row.net >= 75 ? 'rgba(239,68,68,0.16)' : row.net >= 50 ? 'rgba(249,115,22,0.16)' : row.net >= 25 ? 'rgba(234,179,8,0.16)' : 'rgba(34,197,94,0.14)', border:`1px solid ${row.net >= 75 ? 'rgba(239,68,68,0.30)' : row.net >= 50 ? 'rgba(249,115,22,0.30)' : row.net >= 25 ? 'rgba(234,179,8,0.30)' : 'rgba(34,197,94,0.26)'}`, color: 'var(--text, #f8fafc)' }}>
                      {row.net >= 75 ? '❗ Очень высокий' : row.net >= 50 ? '🔶 Высокий' : row.net >= 25 ? '⚡ Умеренный' : '✓ Низкий'}
                    </span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <div style={{ flex: 1, background: 'var(--surface-2, #181d26)', borderRadius: 999, height: 8, overflow: 'hidden' }}>
                    <div style={{ width: `${Math.min(100, row.net)}%`, height: '100%', background: getRiskColor(row.net), borderRadius: 999, transition: 'width 0.3s' }} />
                  </div>
                  <span style={{ fontWeight: 800, fontSize: 14, color: getRiskColor(row.net), minWidth: 44, textAlign:'right' }}>{Math.round(row.net)}%</span>
                </div>
                {row.mechanismDescription && row.mechanismDescription.length > 0 && (
                  <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 6, lineHeight: 1.5 }}>{row.mechanismDescription.substring(0, 120)}{row.mechanismDescription.length > 120 ? '...' : ''}</div>
                )}
                {row.coverage > 0 && (
                  <div style={{ fontSize: 12, fontWeight:700, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                    🛡️ Защита: {Math.round(row.coverage * 100)}%
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div>
            {Object.entries(systemGroups).sort(([a], [b]) => a.localeCompare(b)).map(([sysKey, sysRows]) => {
              const sysInfo = SYSTEM_INFO[sysKey];
              const avgNet = sysRows.length > 0 ? sysRows.reduce((s, r) => s + r.net, 0) / sysRows.length : 0;

              return (
                <div key={sysKey} style={{ marginBottom: 12, background: 'var(--surface-subtle, rgba(255,255,255,0.045))', border:'1px solid var(--border-subtle, rgba(255,255,255,0.08))', padding: '12px 14px', borderRadius: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div style={{ color: 'var(--text, #f8fafc)' }}>
                      <span style={{ fontSize: 18 }}>{sysInfo?.icon || '⚠️'}</span>
                      <span style={{ fontWeight: 800, fontSize:14, marginLeft: 8 }}>{sysInfo?.label || sysKey}</span>
                    </div>
                    <span style={{ fontWeight: 800, color: getRiskColor(avgNet), fontSize: 18 }}>{Math.round(avgNet)}%</span>
                  </div>

                  {sysRows.map((row) => {
                    const sysKey = row.systemKey;
                    const specificMechs = SYSTEM_MECHANISMS[sysKey] || [];
                    const specMech = specificMechs.find(m => m.num === row.mechanismNum);
                    return (
                      <div key={row.mechanismKey} style={{ marginBottom: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems:'center', gap:8, fontSize: 12 }}>
                          <div style={{ color: 'var(--text, #f8fafc)' }}>
                            <span style={{ fontWeight: 700 }}>{row.mechanismLabel}</span>
                            {specMech && <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', marginTop: 2 }}>{specMech.description.substring(0, 60)}…</div>}
                          </div>
                          <span style={{ color: getRiskColor(row.net), fontWeight: 800, fontSize:13 }}>{Math.round(row.net)}%</span>
                        </div>
                        <div style={{ background: 'var(--surface-2, #181d26)', borderRadius: 999, height: 8, overflow: 'hidden', marginTop:4 }}>
                          <div style={{ width: `${Math.min(100, row.net)}%`, height: '100%', background: getRiskColor(row.net), borderRadius: 999 }} />
                        </div>
                      </div>
                    );
                  })}

                  {sysInfo?.keyMarkers && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                      {sysInfo.keyMarkers.map((m, i) => (
                        <span key={i} style={{ background: 'rgba(0,230,138,0.10)', border:'1px solid rgba(0,230,138,0.20)', padding: '5px 10px', borderRadius: 999, fontSize: 11, fontWeight:700, color: 'var(--text, #f8fafc)' }}>{m}</span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
