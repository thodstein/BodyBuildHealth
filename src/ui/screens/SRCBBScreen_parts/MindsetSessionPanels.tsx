/**
 * MindsetSessionPanels.tsx — психо-панели экрана выполнения сессии (SessionPlayer).
 *
 * 1. MindsetPreSessionCard — фаза 'ready': протокол дня (по типу дня) с чекбоксами.
 *    Прогресс дня хранится в he_mindset_day_progress (движок).
 * 2. MindsetApproachHint — фаза 'main': подсказка ритуала «перед подходом»
 *    для упражнения, к которому ещё не приступали.
 * 3. MindsetCheckinCard — фаза 'done': чек-ин уверенность/активация/фокус +
 *    выполнение протокола → he_mindset_checks.
 *
 * Отображение-онли: панели не влияют на план/авторегуляцию.
 */
import React, { useMemo, useState } from 'react';
import {
  loadActiveProtocol, detectDayType, itemsForDay,
  loadDayProgress, saveDayProgress,
  upsertCheckin, latestCheckin,
  KIND_LABELS, DAYTYPE_LABELS,
  type MindsetDayType,
} from '../../../engines/mindset-protocol.engine';
import { localIsoDate } from '../../../core/local-date';

const CARD: React.CSSProperties = { background: 'var(--surface-1, #12161d)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius: 'var(--ath-radius, 14px)', padding: 12, margin: '6px 0', boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))' };
const ACCENT = 'var(--accent, #00e68a)';
const DIM = 'var(--text, #f8fafc)';
const KIND_ICON: Record<string, string> = { pre: '🌅', approach: '🎯', post: '🌙' };

function runtimeTrack(): string | undefined {
  try {
    const raw = JSON.parse(localStorage.getItem('he_pl_runtime') || 'null');
    return raw && typeof raw.track === 'string' ? raw.track : undefined;
  } catch { return undefined; }
}

function todayKey(): string {
  // Проход 173: ключ дня протокола — календарный день пользователя.
  return localIsoDate();
}

/* ═══════════ 1. Pre-session протокол дня ═══════════ */

export const MindsetPreSessionCard: React.FC<{ focus: string; dayLabel: string }> = ({ focus, dayLabel }) => {
  const [tick, setTick] = useState(0);
  const dayType: MindsetDayType = useMemo(() => detectDayType(focus, runtimeTrack()), [focus, tick]);
  const protocol = useMemo(() => loadActiveProtocol(), [tick]);
  const items = useMemo(() => itemsForDay(protocol, dayType), [protocol, dayType, tick]);
  const progress = useMemo(() => loadDayProgress(todayKey()), [tick]);

  if (!protocol || items.length === 0) {
    // Подсказка вместо пустоты: протокол не собран или для этого типа дня шагов нет.
    return (
      <div style={{ ...CARD, border: '1px dashed var(--accent-purple, #a78bfa)', background: 'var(--surface-2, #181d26)' }}>
        <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--accent-purple, #a78bfa)' }}>
          🧠 Психо-протокол {protocol ? 'не покрывает этот тип дня' : 'ещё не собран'}
        </div>
        <div style={{ fontSize: 9, color: DIM, marginTop: 2 }}>
          {protocol
            ? `Для «${DAYTYPE_LABELS[dayType]}» шагов нет — добавьте их в протоколе (вкладка «Психология» дневника) или привяжите к типу дня.`
            : 'Соберите его во вкладке «Психология» дневника — пресеты ПЛ (активация/ритуалы 1RM) или ББ (MMC/фокус).'}
        </div>
      </div>
    );
  }

  const toggle = (itemId: string) => {
    const done = progress.doneItems.includes(itemId)
      ? progress.doneItems.filter(x => x !== itemId)
      : [...progress.doneItems, itemId];
    saveDayProgress({ date: todayKey(), doneItems: done });
    setTick(t => t + 1);
  };

  const doneCount = items.filter(it => progress.doneItems.includes(it.id)).length;
  const pct = items.length > 0 ? Math.round(doneCount / items.length * 100) : 0;

  return (
    <div className="pl-mindset" style={{ ...CARD, border: '1px solid var(--accent-purple, #a78bfa)', background: 'var(--surface-2, #181d26)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent-purple, #a78bfa)' }}>🧠 Психология: {protocol.name}</div>
        <span style={{ fontSize: 9, color: pct === 100 ? 'var(--accent, #00e68a)' : DIM }}>{doneCount}/{items.length} шагов · {pct}%</span>
      </div>
      <div style={{ fontSize: 9, color: DIM, margin: '4px 0 8px' }}>
        {dayLabel} · тип дня: {DAYTYPE_LABELS[dayType]}
      </div>
      <div style={{ height: 4, borderRadius: 2, background: 'var(--surface-3, #202733)', overflow: 'hidden', marginBottom: 8 }}>
        <div style={{ height: '100%', width: `${pct}%`, borderRadius: 2, background: pct === 100 ? 'var(--accent, #00e68a)' : 'var(--accent-purple, #a78bfa)', transition: 'width 0.3s ease' }} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
        {items.map(it => {
          const done = progress.doneItems.includes(it.id);
          return (
            <button key={it.id} type="button" role="checkbox" aria-checked={done} aria-label={`Шаг: ${it.title}`}
              onClick={() => toggle(it.id)}
              style={{

                minHeight: 44,                display: 'flex', alignItems: 'flex-start', gap: 10, width: '100%', textAlign: 'left', padding: '9px 10px', borderRadius: 'var(--ath-radius, 14px)', cursor: 'pointer',
                background: done ? 'var(--surface-2, #181d26)' : 'var(--surface-2, #181d26)',
                border: `1px solid ${done ? 'var(--accent-purple, #a78bfa)' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                borderLeft: `3px solid ${done ? 'var(--accent-purple, #a78bfa)' : 'var(--accent-purple, #a78bfa)'}`,
                opacity: done ? 0.90 : 1, transition: 'all 0.2s',
              }}>
              <span style={{
                width: 26, height: 26, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1,
                background: done ? 'var(--accent-purple, #a78bfa)' : 'var(--surface-2, #181d26)',
                color: done ? 'var(--text, #f8fafc)' : 'var(--text-muted, rgba(248,250,252,0.58))', fontSize: 12, fontWeight: 800,
              }}>{done ? '✓' : KIND_ICON[it.kind]}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 10.5, fontWeight: done ? 600 : 700, color: done ? 'var(--text-secondary, rgba(248,250,252,0.82))' : 'var(--text, #f8fafc)', textDecoration: done ? 'line-through' : 'none', lineHeight: 1.3, display: 'block' }}>
                  {it.title} <span style={{ fontSize: 9, color: done ? 'var(--text-muted, rgba(248,250,252,0.58))' : 'var(--text-dim, rgba(248,250,252,0.68))', fontWeight: 400 }}>({KIND_LABELS[it.kind]} · {it.durationMin} мин)</span>
                </span>
                <span style={{ fontSize: 9, color: done ? 'var(--text-muted, rgba(248,250,252,0.58))' : 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.45, marginTop: 2, display: done ? 'none' : 'block' }}>{it.script}</span>
              </span>
              <span style={{
                width: 26, height: 26, borderRadius: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1,
                background: done ? 'var(--accent-purple, #a78bfa)' : 'var(--surface-2, #181d26)', color: done ? 'var(--text, #f8fafc)' : 'var(--text-faint, rgba(248,250,252,0.48))',
                border: `1px solid ${done ? 'var(--accent-purple, #a78bfa)' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`, fontSize: 10, fontWeight: 800,
              }}>{done ? '✓' : '○'}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* ═══════════ 2. Подсказка ритуала перед подходом ═══════════ */

export const MindsetApproachHint: React.FC<{ focus: string; exerciseStarted: boolean }> = ({ focus, exerciseStarted }) => {
  const dayType: MindsetDayType = useMemo(() => detectDayType(focus, runtimeTrack()), [focus]);
  const protocol = useMemo(() => loadActiveProtocol(), []);
  const items = useMemo(() => itemsForDay(protocol, dayType).filter(it => it.kind === 'approach'), [protocol, dayType]);

  if (exerciseStarted || items.length === 0) return null;
  const hint = items[0];
  return (
    <div style={{ margin: '6px 0', padding: '6px 10px', borderRadius: 8, background: 'var(--warn-soft, rgba(255,165,2,0.14))', border: '1px solid var(--warning, #ffa502)' }}>
      <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--warning, #ffa502)' }}>🎯 Перед первым подходом: {hint.title} (~{hint.durationMin} мин)</span>
      <span style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginLeft: 6 }}>{hint.script.length > 140 ? hint.script.slice(0, 140) + '…' : hint.script}</span>
    </div>
  );
};

/* ═══════════ 3. Пост-сессия: психо-чек-ин ═══════════ */

export const MindsetCheckinCard: React.FC<{ sessionId?: string }> = ({ sessionId }) => {
  const [confidence, setConfidence] = useState(4);
  const [arousal, setArousal] = useState(3);
  const [focus, setFocus] = useState(4);
  const [followed, setFollowed] = useState<boolean | null>(true);
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState(false);

  const save = () => {
    upsertCheckin({
      date: todayKey(),
      sessionId,
      confidence, arousal, focus,
      protocolFollowed: followed,
      note: note.trim() || undefined,
    });
    setSaved(true);
  };

  const Scale = ({ label, hint, value, onChange }: { label: string; hint: string; value: number; onChange: (v: number) => void }) => (
    <div style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>{label}</span>
        <span style={{ fontSize: 8, color: DIM }}>{hint}</span>
      </div>
      <div style={{ display: 'flex', gap: 4, marginTop: 3 }} role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map(v => (
          <button key={v} type="button" role="radio" aria-checked={value === v} aria-label={`${label} ${v}`} onClick={() => onChange(v)}
            style={{
              flex: 1, minHeight: 44, borderRadius: 8, cursor: 'pointer', fontSize: 11, fontWeight: 700,
              border: value === v ? '1px solid var(--accent-line, rgba(0,230,138,0.45))' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: value === v ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
              color: value === v ? ACCENT : 'var(--text, #f8fafc)',
            }}>
            {v}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div style={{ ...CARD, border: '1px solid var(--accent-purple, #a78bfa)', background: 'var(--surface-2, #181d26)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-purple, #a78bfa)' }}>🧠 Психо-чек-ин сессии</div>
        {saved && <span style={{ fontSize: 9, color: ACCENT }}>✓ сохранено</span>}
      </div>
      <div style={{ fontSize: 9, color: DIM, margin: '4px 0 8px' }}>Три шкалы после сессии — тренды и связь с e1RM появятся во вкладке «Психология» дневника.</div>
      <Scale label="Уверенность" hint="вера в план и веса" value={confidence} onChange={setConfidence} />
      <Scale label="Активация" hint="1 = вялость, 5 = перевозбуждение" value={arousal} onChange={setArousal} />
      <Scale label="Фокус" hint="концентрация на подходах" value={focus} onChange={setFocus} />
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
        {([true, false, null] as const).map(v => (
          <button key={String(v)} type="button" onClick={() => setFollowed(v)}
            style={{
              padding: '3px 10px', borderRadius: 999, cursor: 'pointer', fontSize: 9, fontWeight: 600, minHeight: 44,
              border: followed === v ? (v === false ? '1px solid var(--danger, #ff4757)' : '1px solid var(--accent-purple, #a78bfa)') : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: followed === v ? (v === false ? 'var(--danger-soft, rgba(255,71,87,0.14))' : 'var(--surface-2, #181d26)') : 'var(--surface-2, #181d26)',
              color: followed === v ? (v === false ? 'var(--danger, #ff4757)' : 'var(--accent-purple, #a78bfa)') : 'var(--text, #f8fafc)',
            }}>
            {v === true ? '✓ Протокол выполнен' : v === false ? '✕ Не выполнен' : '— Не отмечать'}
          </button>
        ))}
      </div>
      <input type="text" aria-label="Заметка чек-ина" placeholder="заметка: что сработало…" value={note}
        onChange={e => setNote(e.target.value)}
        style={{  minHeight: 48,width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', background: 'var(--surface-2, #181d26)', color: 'var(--text, #f8fafc)', fontSize: 11 }} />
      <button type="button" onClick={save} disabled={saved}
        style={{ width: '100%', marginTop: 8, padding: '9px 12px', borderRadius: 'var(--ath-radius-sm, 10px)', border: 'none', cursor: 'pointer', minHeight: 44,
          background: saved ? 'var(--surface-3, #202733)' : 'var(--accent-purple, #a78bfa)', color: saved ? DIM : 'var(--accent-contrast, #06281c)', fontWeight: 700, fontSize: 11 }}>
        {saved ? '✓ Чек-ин сохранён' : '💾 Сохранить чек-ин'}
      </button>
    </div>
  );
};

/* ═══════════ 4. Компактный психо-чек-ин (формы записи/редактирования) ═══════════ */

/**
 * Компактная строка чек-ина для DiaryRecordingForm / SessionEditorModal.
 * Три выпадающих шкалы 1-5 + выполнение протокола + сохранение.
 * Записывается через upsertCheckin (замена по дате+sessionId).
 */
export const MindsetCheckinInline: React.FC<{ date: string; sessionId?: string; onSaved?: () => void }> = ({ date, sessionId, onSaved }) => {
  const last = latestCheckin();
  const [confidence, setConfidence] = useState(last?.confidence || 4);
  const [arousal, setArousal] = useState(last?.arousal || 3);
  const [focus, setFocus] = useState(last?.focus || 4);
  const [followed, setFollowed] = useState<boolean | null>(last?.protocolFollowed ?? true);
  const [saved, setSaved] = useState(false);

  const save = () => {
    upsertCheckin({
      date: (date || todayKey()).slice(0, 10),
      sessionId,
      confidence, arousal, focus,
      protocolFollowed: followed,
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
    <div style={{ marginBottom: 8, padding: '8px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', background: 'var(--surface-2, #181d26)', border: '1px solid var(--accent-purple, #a78bfa)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
        <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-purple, #a78bfa)' }}>🧠 Психо-чек-ин</span>
        {saved && <span style={{ fontSize: 9, color: ACCENT }}>✓ сохранено</span>}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ flex: 1, minWidth: 90 }}>
          <div style={labelStyle}>Уверенность</div>
          <select aria-label="Уверенность" value={confidence} onChange={e => { setConfidence(+e.target.value); setSaved(false); }} style={selectStyle}>
            {[1, 2, 3, 4, 5].map(v => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        <div style={{ flex: 1, minWidth: 90 }}>
          <div style={labelStyle}>Активация</div>
          <select aria-label="Активация" value={arousal} onChange={e => { setArousal(+e.target.value); setSaved(false); }} style={selectStyle}>
            {[1, 2, 3, 4, 5].map(v => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        <div style={{ flex: 1, minWidth: 90 }}>
          <div style={labelStyle}>Фокус</div>
          <select aria-label="Фокус" value={focus} onChange={e => { setFocus(+e.target.value); setSaved(false); }} style={selectStyle}>
            {[1, 2, 3, 4, 5].map(v => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        <div style={{ flex: 1.4, minWidth: 150 }}>
          <div style={labelStyle}>Протокол</div>
          <div style={{ display: 'flex', gap: 3 }}>
            {([true, false, null] as const).map(v => (
              <button key={String(v)} type="button" onClick={() => { setFollowed(v); setSaved(false); }}
                style={{
                  flex: 1, padding: '5px 6px', borderRadius: 6, cursor: 'pointer', fontSize: 9, fontWeight: 600, minHeight: 44,
                  border: followed === v ? (v === false ? '1px solid var(--danger, #ff4757)' : '1px solid var(--accent-purple, #a78bfa)') : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: followed === v ? (v === false ? 'var(--danger-soft, rgba(255,71,87,0.14))' : 'var(--surface-2, #181d26)') : 'var(--surface-2, #181d26)',
                  color: followed === v ? (v === false ? 'var(--danger, #ff4757)' : 'var(--accent-purple, #a78bfa)') : 'var(--text, #f8fafc)',
                }}>
                {v === true ? '✓ да' : v === false ? '✕ нет' : '—'}
              </button>
            ))}
          </div>
        </div>
        <button type="button" onClick={save} disabled={saved} aria-label="Сохранить психо-чек-ин"
          style={{ padding: '6px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', minHeight: 44, fontSize: 10, fontWeight: 700,
            background: saved ? 'var(--surface-3, #202733)' : 'var(--accent-purple, #a78bfa)', color: saved ? DIM : 'var(--accent-contrast, #06281c)' }}>
          {saved ? '✓' : '💾'}
        </button>
      </div>
    </div>
  );
};
