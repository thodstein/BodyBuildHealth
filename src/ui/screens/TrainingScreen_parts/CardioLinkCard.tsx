/**
 * CardioLinkCard.tsx — интеграционная карточка «Кардио» для силовых
 * конструкторов (ПЛ-авто/ББ-авто/ручной). Читает cardio-bridge (ссылка),
 * показывает подключённый цикл, «Сегодня» по startDate, следующую сессию,
 * факт дня и нагрузку (сила+кардио), позволяет открыть кардио-конструктор,
 * пересчитать цикл под текущий ACWR (adaptCardioToStrength) и отключить.
 * Сам кардио-цикл хранится отдельно — копия не создаётся.
 *
 * Проп `onOpenCardio?: () => void`: если передан, кнопки «▶ Старт» и
 * «🛠 Открыть кардио-конструктор» вызывают его вместо переключения внешнего
 * трека (используется ручным конструктором, где кардио-конструктор открыт
 * в модале внутри редактора). Без пропа — прежнее поведение (внешний трек).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { getCardioLink, clearCardioLink, subscribeCardioLink, SPORT_LABELS } from '../../../engines/lms/cardio-bridge';
import {
  loadCardioCycles, saveCardioCycle, setActiveCardioCycle, adaptCardioToStrength,
  cardioSessionsForDate, cardioNextSession, cardioEquipmentLabel, legDaysFromBBPlan,
  compareCardioCycles, formatCardioComparison, saveCardioCycleVersion,
  type CardioCycle, type CardioType } from '../../../engines/lms/cardio.engine';
import { cardioDayLoad, loadCardioLog } from '../../../engines/lms/cardio-diary.engine';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { acuteChronicRatio, toDailyLoads } from '../../../engines/pro/training-load.engine';
import { loadSavedBBPlans } from './bb-plans-store';
import { CARD, ROW, LABEL, HINT_SM, BTN, BTN_PRIMARY, BTN_DANGER, BTN_SMALL, Badge, TYPE_COLOR } from './CardioUI';

const TYPE_LABEL: Record<CardioType, string> = { zone2: 'Zone 2', hiit: 'HIIT', miss: 'MISS', recovery: 'Recovery' };

function openCardioConstructor(): void {
  try { localStorage.setItem('he_training_planning_track', 'cardio'); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('planning-track-open', { detail: 'cardio' }));
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const CardioLinkCard: React.FC<{ onOpenCardio?: () => void }> = ({ onOpenCardio }) => {
  const openCardio = onOpenCardio ?? openCardioConstructor;
  const [link, setLink] = useState(getCardioLink());
  const [cycleName, setCycleName] = useState<string | null>(null);
  const [todayText, setTodayText] = useState<string | null>(null);
  const [nextText, setNextText] = useState<string | null>(null);
  const [dayLoad, setDayLoad] = useState<ReturnType<typeof cardioDayLoad> | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  // E4: дифф-подтверждение перед пересчётом — расчёт показывается, применяется по кнопке.
  const [pendingDiff, setPendingDiff] = useState<{
    before: CardioCycle; after: CardioCycle; acwr: number | null; legDaysNote: string; diffText: string; unchanged: boolean;
  } | null>(null);

  useEffect(() => {
    const un = subscribeCardioLink(l => setLink(l));
    return un;
  }, []);
  useEffect(() => {
    if (!link) { setCycleName(null); setTodayText(null); setNextText(null); setDayLoad(null); return; }
    const c = loadCardioCycles().find(x => x.id === link.cycleId);
    setCycleName(c?.name ?? link.cycleId);
    if (!c) { setTodayText(null); setNextText(null); setDayLoad(null); return; }
    try {
      const iso = todayIso();
      const t = cardioSessionsForDate(c, iso, c.startDate);
      setTodayText(t && t.sessions.length > 0
        ? t.sessions.map(s => `${s.type.toUpperCase()} ${s.durationMin} мин${s.equipment ? ' · ' + cardioEquipmentLabel(s.equipment) : ''}${s.targetHr?.max ? ' · ЧСС ' + s.targetHr.min + '-' + s.targetHr.max : ''}`).join(' · ')
        : null);
      const n = cardioNextSession(c, iso, c.startDate);
      setNextText(n ? `нед ${n.week} · ${TYPE_LABEL[n.session.type]} ${n.session.durationMin} мин` : null);
      const log = loadCardioLog();
      const srpe = loadSRPESessions();
      setDayLoad(cardioDayLoad(c, log, srpe, iso, c.startDate));
    } catch { setTodayText(null); setNextText(null); setDayLoad(null); }
  }, [link]);

  const flashMsg = (m: string) => { setFlash(m); window.setTimeout(() => setFlash(null), 3000); };

  const recalc = useCallback(() => {
    if (!link) return;
    const c = loadCardioCycles().find(x => x.id === link.cycleId);
    if (!c) { flashMsg('⚠ Кардио-цикл не найден в библиотеке'); return; }
    let acwr: number | null = null;
    try {
      const srpe = loadSRPESessions();
      if (srpe.length >= 2) acwr = acuteChronicRatio(toDailyLoads(srpe)).ratio;
    } catch { /* ignore */ }
    // Авто-учёт дней ног из последнего сохранённого ББ-плана (5B).
    let legDays = 0;
    let legDaysNote = '';
    try {
      const saved = loadSavedBBPlans();
      if (saved.length > 0) {
        legDays = legDaysFromBBPlan(saved[0].plan);
        legDaysNote = legDays > 0 ? ` · дней ног: ${legDays}` : '';
      }
    } catch { /* ignore */ }
    const adapted = adaptCardioToStrength(c, { acwr, legDaysPerWeek: legDays });
    const cmp = compareCardioCycles(c, adapted);
    const unchanged = cmp.diffs.length === 0;
    setPendingDiff({
      before: c, after: adapted, acwr, legDaysNote,
      diffText: formatCardioComparison(cmp),
      unchanged });
    // Идентичные сценарии сохранять не нужно — сразу сообщаем.
    if (unchanged) flashMsg(acwr != null
      ? `✅ Кардио уже соответствует ACWR ${acwr.toFixed(2)} — изменений нет${legDaysNote}`
      : '✅ Кардио уже оптимально (ACWR нет — объём сохранён)');
  }, [link]);

  const applyRecalc = useCallback(() => {
    if (!pendingDiff) return;
    // Снапшот ДО пересчёта — для undo в конструкторе («↩ Вернуть версию»).
    saveCardioCycleVersion(pendingDiff.before, 'До пересчёта под ACWR');
    saveCardioCycle(pendingDiff.after);
    setActiveCardioCycle(pendingDiff.after);
    flashMsg(pendingDiff.acwr != null
      ? `✅ Кардио адаптировано под ACWR ${pendingDiff.acwr.toFixed(2)}${pendingDiff.legDaysNote}`
      : `✅ Кардио пересчитано (ACWR нет — объём сохранён)${pendingDiff.legDaysNote}`);
    setPendingDiff(null);
  }, [pendingDiff]);

  return (
    <div className="train-cardiolink ath-scope" style={{ ...CARD, gap: 10 }}>
      <div style={ROW}>
        <span style={LABEL}>❤️ Кардио</span>
        {link ? (
          <>
            <Badge bg="var(--accent-soft, rgba(0,230,138,0.14))" border="var(--accent-line, rgba(0,230,138,0.45))" color="var(--accent, #00e68a)">Подключено: {cycleName ?? link.cycleId}</Badge>
            <Badge bg="var(--surface-2, #181d26)" border="var(--border-subtle, rgba(255,255,255,0.08))" color="var(--text, #f8fafc)">{SPORT_LABELS[link.sport]}</Badge>
          </>
        ) : (
          <Badge bg="var(--surface-2, #181d26)" border="var(--surface-3, #202733)" color="var(--text, #f8fafc)">Не подключено</Badge>
        )}
      </div>
      {flash && <div style={{ fontSize: 11.5, fontWeight: 750, color: 'var(--accent, #00e68a)', background: 'var(--accent-soft, rgba(0,230,138,0.14))', border: '1px solid var(--accent-line, rgba(0,230,138,0.45))', borderLeft: '3px solid var(--accent, #00e68a)', borderRadius: 'var(--ath-radius-sm, 10px)', padding: '8px 11px', lineHeight: 1.5 }} role="status">{flash}</div>}
      {pendingDiff && !pendingDiff.unchanged && (
        <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', background: 'var(--info-soft, rgba(56,189,248,0.14))', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderLeft: '3px solid var(--info, #1e90ff)', borderRadius: 'var(--ath-radius-sm, 10px)', padding: '9px 11px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontWeight: 800, color: 'var(--info, #1e90ff)', fontSize: 11.5 }}>🔄 Пересчёт под ACWR{pendingDiff.acwr != null ? ` (${pendingDiff.acwr.toFixed(2)})` : ''}{pendingDiff.legDaysNote} — что изменится:</div>
          <div style={{ color: 'var(--text, #f8fafc)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.5 }} role="status">{pendingDiff.diffText}</div>
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            <button style={{ ...BTN_PRIMARY, minHeight: 44 }} onClick={applyRecalc} aria-label="Применить пересчёт кардио">✅ Применить</button>
            <button style={{ ...BTN, minHeight: 44 }} onClick={() => setPendingDiff(null)} aria-label="Отменить пересчёт кардио">✕ Отмена</button>
          </div>
        </div>
      )}
      {todayText && (
        <div style={{ fontSize: 11.5, color: 'var(--accent, #00e68a)', background: 'var(--accent-soft, rgba(0,230,138,0.14))', border: '1px solid var(--accent-line, rgba(0,230,138,0.45))', borderLeft: '3px solid var(--accent, #00e68a)', borderRadius: 'var(--ath-radius-sm, 10px)', padding: '8px 11px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', lineHeight: 1.5, fontVariantNumeric: 'tabular-nums' }}>
          <span style={{ fontWeight: 800 }}>🔔 Сегодня:</span>
          <span style={{ flex: 1 }}>{todayText}</span>
          <button style={{ ...BTN_PRIMARY, minHeight: 44, padding: '8px 14px', fontSize: 12 }} onClick={openCardio} aria-label="Начать сессию в дневнике">▶ Старт</button>
        </div>
      )}
      {nextText && (
        <div style={{ fontSize: 11.5, color: 'var(--text, #f8fafc)', background: 'var(--surface-2, #181d26)', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderRadius: 'var(--ath-radius-sm, 10px)', padding: '8px 11px', fontVariantNumeric: 'tabular-nums', lineHeight: 1.5 }}>
          ⏭ Следующая сессия: {nextText}
        </div>
      )}
      {dayLoad && (dayLoad.cardioMinutes > 0 || dayLoad.strengthSessions > 0) && (
        <div style={{ fontSize: 11.5, color: 'var(--warning, #ffa502)', background: 'var(--warn-soft, rgba(255,165,2,0.14))', border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', borderLeft: '3px solid var(--warning, #ffa502)', borderRadius: 'var(--ath-radius-sm, 10px)', padding: '8px 11px', display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', fontVariantNumeric: 'tabular-nums' }}>
          <span style={{ fontWeight: 800 }}>🔥 Нагрузка дня:</span>
          <Badge bg="var(--accent-soft, rgba(0,230,138,0.14))" border="var(--accent-line, rgba(0,230,138,0.45))" color="var(--accent, #00e68a)">кардио {dayLoad.cardioMinutes} мин</Badge>
          <Badge bg="var(--warn-soft, rgba(255,165,2,0.14))" border="var(--border-subtle, rgba(255,255,255,0.08))" color="var(--warning, #ffa502)">сила {dayLoad.strengthSessions} сесс</Badge>
          <Badge bg="var(--surface-2, #181d26)" border="var(--border-subtle, rgba(255,255,255,0.08))" color="var(--text, #f8fafc)">итого {dayLoad.totalLoad}</Badge>
        </div>
      )}
      <div style={ROW}>
        <button style={BTN_SMALL} onClick={openCardio}>🛠 Открыть кардио-конструктор</button>
        {link && (
          <>
            <button style={BTN_SMALL} onClick={recalc} title="Адаптировать под текущий ACWR">🔄 Пересчитать под ACWR</button>
            <button style={{ ...BTN_DANGER, minHeight: 44, padding: '8px 13px' }} onClick={() => { clearCardioLink(); flashMsg('🔓 Кардио отключено'); }}>Отключить</button>
          </>
        )}
      </div>
    </div>
  );
};
