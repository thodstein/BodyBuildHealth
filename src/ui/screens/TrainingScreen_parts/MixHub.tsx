/** MixHub.tsx — тренировочные миксы/пресеты здоровья.
 * Объединяет: TrainingMixTab (пред/интра/пост по цели тренировки) + MixPresetsCard (7 пресетов здоровья).
 * Единый вес/профиль, Capacitor-safe экспорт, валидная ARIA-структура, вкладки остаются смонтированными.
 */
import React, { useState, useEffect } from 'react';
import { TrainingMixTab } from './TrainingMixTab';
import { MixPresetsCard } from './MixPresetsCard';
import { readDiaryMixes, buildMixExportHtml, buildMixExportCsv } from '../../../engines/training-plan-save.engine';
import { isCapacitorNative } from '../../../core/app-platform';
import { saveTextFile } from '../../../core/native-bridge';
import { getProfile } from '../../../core/profile-manager';

const ACCENT = '#00e68a';
const GLASS: React.CSSProperties = { background: 'rgba(24,24,27,0.42)', border: '1px solid rgba(255,255,255,0.07)', backdropFilter: 'blur(12px)', transition: 'all 0.18s ease' } as any;
const CARD: React.CSSProperties = { ...GLASS, borderRadius: 14, padding: 12, marginBottom: 10, transition: 'all 0.18s ease' } as any;
type MixHubMode = 'training' | 'health';

const MODE_DEFS: Array<{ m: MixHubMode; label: string; icon: string; desc: string; accent: string; hint: string }> = [
  { m: 'training', label: 'Тренировочные', icon: '💪', desc: 'Цель: памп/выносливость/сила/фокус — пред/интра/пост', accent: '#00e68a', hint: 'Подбор по цели + тип/время/опыт/фарма · скоринг' },
  { m: 'health', label: 'Пресеты здоровья', icon: '🛡️', desc: 'Жиросжиг/суставы/ЖКТ/сон/гидра/противовоспал/иммунитет', accent: '#60a5fa', hint: '7 готовых стеков pre/intra/post по весу' },
];

function notifyMix(msg: string, kind: 'success' | 'warning' | 'info' = 'info') {
  try {
    (window as any).showToast?.(msg, kind);
  } catch { /* ignore */ }
}

export const MixHub: React.FC<{ initialMode?: MixHubMode }> = ({ initialMode }) => {
  const [mode, setMode] = useState<MixHubMode>(initialMode ?? 'training');
  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  const savedMixes = readDiaryMixes();
  const profileWeight = (() => {
    try {
      const w = Number((getProfile()?.settings as any)?.personal?.weight);
      return Number.isFinite(w) && w > 0 ? w : null;
    } catch {
      return null;
    }
  })();

  const active = MODE_DEFS.find((d) => d.m === mode)!;

  const handleExportHtml = () => {
    const mixes = readDiaryMixes();
    if (!mixes || mixes.length === 0) {
      notifyMix('📭 Нет сохранённых миксов для печати', 'info');
      return;
    }
    try {
      const html = buildMixExportHtml(mixes);
      if (isCapacitorNative()) {
        saveTextFile('mixes-report.html', html)
          .then((ok) => notifyMix(ok ? '📄 Отчёт сохранён / Share' : '⚠️ Не удалось сохранить отчёт', ok ? 'success' : 'warning'))
          .catch(() => notifyMix('⚠️ Не удалось сохранить отчёт', 'warning'));
        return;
      }
      const w = window.open('', '_blank');
      if (!w) { notifyMix('⚠️ Всплывающие окна заблокированы', 'warning'); return; }
      w.document.write(html);
      w.document.close();
      w.print();
    } catch {
      notifyMix('⚠️ Ошибка при формировании печати', 'warning');
    }
  };

  const handleExportCsv = () => {
    const mixes = readDiaryMixes();
    if (!mixes || mixes.length === 0) {
      notifyMix('📭 Нет сохранённых миксов для CSV', 'info');
      return;
    }
    try {
      const csv = buildMixExportCsv(mixes);
      if (isCapacitorNative()) {
        saveTextFile('mixes.csv', csv)
          .then((ok) => notifyMix(ok ? '📥 CSV сохранён / Share' : '⚠️ Не удалось сохранить CSV', ok ? 'success' : 'warning'))
          .catch(() => notifyMix('⚠️ Не удалось сохранить CSV', 'warning'));
        return;
      }
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'mixes.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      notifyMix('📥 CSV миксов скачан', 'success');
    } catch {
      notifyMix('⚠️ Ошибка экспорта CSV', 'warning');
    }
  };

  return (
    <div className="train-mixhub" style={{ padding: '10px 8px 18px', color: '#fff', maxWidth: 760, margin: '0 auto' }}>
      <div style={{ ...CARD, padding: '14px 14px 12px', background: 'linear-gradient(135deg,rgba(236,72,153,0.10),rgba(0,230,138,0.07))', border: '1px solid rgba(236,72,153,0.18)', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: -18, right: -18, width: 110, height: 110, borderRadius: 110, background: 'radial-gradient(circle,rgba(236,72,153,0.14),transparent 70%)', pointerEvents: 'none' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
          <div style={{ width: 34, height: 34, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg,#ec4899,#00e68a)', color: '#fff', fontWeight: 900, fontSize: 16 }}>🧪</div>
          <div style={{ flex: 1, minWidth: 160 }}>
            <div style={{ fontSize: 15, fontWeight: 900, color: '#fff', lineHeight: 1 }}>Миксы — единый хаб</div>
            <div style={{ fontSize: 10, color: '#fff', lineHeight: 1.3 }}>
              Тренировочные + пресеты здоровья · {profileWeight ? `вес профиля ${profileWeight} кг` : 'укажите вес в профиле'}
            </div>
          </div>
          <span style={{ fontSize: 10, padding: '4px 8px', borderRadius: 20, background: 'rgba(236,72,153,0.12)', border: '1px solid rgba(236,72,153,0.22)', color: '#ec4899', fontWeight: 800, whiteSpace: 'nowrap' }}>ISSN · Examine</span>
        </div>
        <div style={{ fontSize: 10, color: '#fff', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 10, padding: '8px 10px', lineHeight: 1.45 }}>
          <b style={{ color: '#fff' }}>Как работает:</b> <span style={{ color: ACCENT }}>тренировочные</span> — цель тренировки → пред/интра/пост (скоринг + фарма), <span style={{ color: '#60a5fa' }}>пресеты</span> — 7 готовых составов pre/intra/post по весу. Следите за суммарным кофеином при совмещении стеков (ориентир ISSN ≤3–6 мг/кг).
        </div>
      </div>

      <div role="tablist" aria-label="Режимы миксов" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 10 }}>
        {MODE_DEFS.map((d) => {
          const isActive = mode === d.m;
          return (
            <button
              key={d.m}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setMode(d.m)}
              style={{ ...CARD, marginBottom: 0, padding: 10, textAlign: 'left', cursor: 'pointer', borderLeft: `3px solid ${d.accent}`, background: isActive ? `${d.accent}12` : 'rgba(24,24,27,0.42)', border: isActive ? `1px solid ${d.accent}55` : '1px solid rgba(255,255,255,0.07)', minHeight: 72 }}
            >
              <div style={{ fontSize: 10, fontWeight: 800, color: d.accent, letterSpacing: 0.4, textTransform: 'uppercase' }}>{d.icon} {d.label}</div>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', lineHeight: 1.2, marginTop: 4 }}>{d.desc}</div>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.8)', marginTop: 4 }}>{d.hint}</div>
            </button>
          );
        })}
      </div>

      <div role="tabpanel" aria-label={active.label} style={{ ...CARD, padding: 0, overflow: 'hidden', background: 'rgba(24,24,27,0.30)' }}>
        <div style={{ padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 26, height: 26, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', background: `${active.accent}18`, border: `1px solid ${active.accent}33`, fontSize: 14 }}>{active.icon}</span>
          <div>
            <div style={{ fontSize: 12, fontWeight: 900, color: active.accent }}>{active.label} · {active.desc}</div>
            <div style={{ fontSize: 10, color: '#fff' }}>{active.hint}</div>
          </div>
        </div>
        <div style={{ padding: 10 }}>
          <div style={{ display: mode === 'training' ? 'block' : 'none' }}><TrainingMixTab /></div>
          <div style={{ display: mode === 'health' ? 'block' : 'none' }}><MixPresetsCard /></div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
        <button
          type="button"
          data-mix="export-html"
          onClick={handleExportHtml}
          style={{ flex: 1, padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)', color: '#fff', fontWeight: 800, fontSize: 12, cursor: 'pointer', minHeight: 44 }}
        >
          🖨 Печать миксов {savedMixes.length > 0 ? `(${savedMixes.length})` : ''}
        </button>
        <button
          type="button"
          data-mix="export-csv"
          onClick={handleExportCsv}
          style={{ flex: 1, padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)', color: '#fff', fontWeight: 800, fontSize: 12, cursor: 'pointer', minHeight: 44 }}
        >
          📥 CSV миксов {savedMixes.length > 0 ? `(${savedMixes.length})` : ''}
        </button>
      </div>
      <div style={{ fontSize: 10, color: '#fff', textAlign: 'center', marginTop: 10, opacity: 0.9, lineHeight: 1.45 }}>
        Единый хаб без дублей — тренировочные миксы (цель → пред/интра/пост) + пресеты здоровья (7 стеков) в одном месте.
      </div>
    </div>
  );
};

export default MixHub;
