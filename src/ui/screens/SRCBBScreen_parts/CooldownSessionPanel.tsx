/**
 * CooldownSessionPanel.tsx — панели заминки.
 *
 * CooldownCheckinInline — компактный чек-ин заминки для форм записи
 * (DiaryRecordingForm / QuickEntry / SessionEditorModal): выполнена ли,
 * качество 1-5, причина пропуска. Пишется в he_cooldown_diary (одна запись
 * на дату) — даёт приверженность, тренд качества и бейджи ❄️ в истории.
 */
import React, { useState } from 'react';
import { ACCENT, DIM } from '../TrainingScreen_parts/diary-tokens';
import { upsertCooldownLog, latestCooldownLog, COOLDOWN_SKIP_REASONS } from '../../../engines/cooldown.engine';
import { localIsoDate } from '../../../core/local-date';

const COOLDOWN_COLOR = 'var(--accent-cyan, #38bdf8)';

// Проход 173: дата по умолчанию — календарный день пользователя (UTC-дата
// местным утром записывала заминку во вчерашний день).
const todayKey = () => localIsoDate();

export const CooldownCheckinInline: React.FC<{ date: string; sessionId?: string; onSaved?: () => void }> = ({ date, sessionId, onSaved }) => {
  const last = latestCooldownLog();
  const [done, setDone] = useState<boolean | null>(last?.done ?? null);
  const [quality, setQuality] = useState<number>(last?.quality || 3);
  const [skipped, setSkipped] = useState<string>(last?.skippedReason || COOLDOWN_SKIP_REASONS[0]);
  const [saved, setSaved] = useState(false);

  const save = () => {
    upsertCooldownLog({
      date: (date || todayKey()).slice(0, 10),
      sessionId,
      done: done === true,
      quality: done === true ? quality : null,
      skippedReason: done === false ? skipped : undefined,
      note: done === false ? `Пропущено: ${skipped}` : undefined,
    });
    setSaved(true);
    try { onSaved?.(); } catch { /* ignore */ }
  };

  const selectStyle: React.CSSProperties = {
    width: '100%', padding: '5px 6px', borderRadius: 6, background: 'var(--surface-2, #181d26)',
    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', color: 'var(--text, #f8fafc)', fontSize: 11, minHeight: 44, boxSizing: 'border-box',
  };
  const labelStyle: React.CSSProperties = { fontSize: 9, color: 'var(--text, #f8fafc)', marginBottom: 3 };

  return (
    <div className="pl-cooldowncheckin" style={{ marginBottom: 8, padding: '8px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', background: 'var(--info-soft, rgba(56,189,248,0.14))', border: '1px solid var(--accent-cyan, #38bdf8)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
        <span style={{ fontSize: 10, fontWeight: 700, color: COOLDOWN_COLOR }}>❄️ Заминка</span>
        {saved && <span style={{ fontSize: 9, color: ACCENT }}>✓ сохранено</span>}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ flex: 1, minWidth: 110 }}>
          <div style={labelStyle}>Выполнена?</div>
          <div style={{ display: 'flex', gap: 3 }}>
            {([true, false, null] as const).map(v => (
              <button key={String(v)} type="button" onClick={() => { setDone(v); setSaved(false); }}
                style={{
                  flex: 1, padding: '5px 6px', borderRadius: 6, cursor: 'pointer', fontSize: 9, fontWeight: 600, minHeight: 44,
                  border: done === v ? (v === false ? '1px solid var(--danger, #ff4757)' : '1px solid var(--accent-cyan, #38bdf8)') : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: done === v ? (v === false ? 'var(--danger-soft, rgba(255,71,87,0.14))' : 'var(--info-soft, rgba(56,189,248,0.14))') : 'var(--surface-2, #181d26)',
                  color: done === v ? (v === false ? 'var(--danger, #ff4757)' : 'var(--accent-cyan, #38bdf8)') : 'var(--text, #f8fafc)',
                }}>
                {v === true ? '✓ да' : v === false ? '✕ нет' : '—'}
              </button>
            ))}
          </div>
        </div>
        <div style={{ flex: 1, minWidth: 80 }}>
          <div style={labelStyle}>Качество (1-5)</div>
          <select aria-label="Качество заминки" value={quality} disabled={done !== true} onChange={e => { setQuality(+e.target.value); setSaved(false); }} style={{ ...selectStyle, opacity: done === true ? 1 : 0.4 }}>
            {[1, 2, 3, 4, 5].map(v => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        {done === false && (
          <div style={{ flex: 1.2, minWidth: 130 }}>
            <div style={labelStyle}>Причина</div>
            <select aria-label="Причина пропуска" value={skipped} onChange={e => { setSkipped(e.target.value); setSaved(false); }} style={selectStyle}>
              {COOLDOWN_SKIP_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
        )}
        <button type="button" onClick={save} disabled={saved || done === null} aria-label="Сохранить чек-ин заминки"
          style={{ padding: '6px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', minHeight: 44, fontSize: 10, fontWeight: 700,
            background: saved || done === null ? 'var(--surface-3, #202733)' : 'var(--accent-cyan, #38bdf8)', color: saved || done === null ? DIM : 'var(--accent-contrast, #06281c)' }}>
          {saved ? '✓' : '💾'}
        </button>
      </div>
    </div>
  );
};
