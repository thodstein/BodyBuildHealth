/**
 * CardioAutoTunePanel.tsx — проф-инструменты кардио:
 * 🔄 Авто-режим (подстройка по дневнику с diff-подтверждением),
 * 🎯 Пульс-зоны (Karvonen) и 🔔 «Сегодня».
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  autoTuneCardioCycle, cardioHeartZones, cardioSessionsForDate, cardioCycleSummary,
  loadCardioCycles, saveCardioCycle, setActiveCardioCycle,
  saveCardioCycleVersion, latestCardioCycleVersion, restoreCardioCycleVersion,
  lthrZones, runningVdot, estimateLTHRFrom30Min, cyclingPowerZones, menstrualPhaseForDate, cardioCyclePeriodAware,
  cardioFactHrAdjustment,
  type CardioCycle, type CardioTuneChange } from '../../../engines/lms/cardio.engine';
import { loadCardioLog, cardioHrCompliance, loadCardioWellness, wellnessReadiness } from '../../../engines/lms/cardio-diary.engine';
import { ruCount, RU_CHANGES, RU_CORRECTIONS } from '../../../engines/ru-plural';
import { CARD, ROW, LABEL, HINT_SM, BTN, BTN_SMALL, BTN_PRIMARY, BTN_DANGER, NumberInput, Badge, Accordion } from './CardioUI';
import { getProfile, updateSection } from '../../../core/profile-manager';
import { connectBleHr, type BleHrState } from '../../../engines/lms/cardio-ble.engine';

export const CARDIO_AUTO_TUNE_KEY = 'he_cardio_auto_tune';
export const CARDIO_AUTO_APPLY_KEY = 'he_cardio_auto_apply';

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const CardioAutoTunePanel: React.FC<{
  cycle: CardioCycle | null;
  acwr?: number | null;
  onChanged?: () => void;
}> = ({ cycle, acwr, onChanged }) => {
  const [autoMode, setAutoMode] = useState<boolean>(() => {
    try { return localStorage.getItem(CARDIO_AUTO_TUNE_KEY) === '1'; } catch { return false; }
  });
  const [autoApply, setAutoApply] = useState<boolean>(() => {
    try { return localStorage.getItem(CARDIO_AUTO_APPLY_KEY) === '1'; } catch { return false; }
  });
  const [pending, setPending] = useState<{ changes: CardioTuneChange[]; reason: string } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  // Возраст/ЧСС покоя предзаполняются из параметров цикла (config) — зоны
  // считаются для реального пользователя, а не для дефолтных 30 лет.
  const [age, setAge] = useState(() => String(cycle?.config?.age ?? 30));
  const [restHr, setRestHr] = useState(() => (cycle?.config?.restingHr != null && cycle.config.restingHr > 0 ? String(cycle.config.restingHr) : ''));
  const [lthr, setLthr] = useState('');
  const [lthrLast20, setLthrLast20] = useState('');
  const [vdotKm, setVdotKm] = useState('');
  const [vdotMin, setVdotMin] = useState('');
  const [cooperKm, setCooperKm] = useState('');
  const [ftpWatts, setFtpWatts] = useState('');
  const [periodStart, setPeriodStart] = useState(() => {
    try { return getProfile()?.settings?.lifestyle?.lastPeriodStart ?? ''; } catch { return ''; }
  });
  const [periodLen, setPeriodLen] = useState(() => {
    try { return String(getProfile()?.settings?.lifestyle?.cycleLengthDays ?? 28); } catch { return '28'; }
  });
  const [ble, setBle] = useState<BleHrState>({ connected: false });
  const [bleHr, setBleHr] = useState<number | null>(null);
  const bleDisconnectRef = useRef<{ disconnect: () => void } | null>(null);

  const flashMsg = (m: string) => { setFlash(m); window.setTimeout(() => setFlash(null), 3000); };

  const zones = useMemo(() => {
    const l = Number(lthr);
    if (l > 0) return lthrZones(l);
    const a = Math.max(12, Math.min(90, Number(age) || 30));
    const r = Number(restHr) > 0 ? Number(restHr) : undefined;
    return cardioHeartZones(a, r);
  }, [age, restHr, lthr]);

  const vdot = useMemo(() => {
    const km = Number(vdotKm);
    const min = Number(vdotMin);
    if (!(km > 0) || !(min > 0)) return null;
    return runningVdot(km, min);
  }, [vdotKm, vdotMin]);

  const cooperVdot = useMemo(() => {
    const km = Number(cooperKm);
    if (!(km > 0)) return null;
    return runningVdot(km, 12);
  }, [cooperKm]);

  const periodInfo = useMemo(() => {
    if (!periodStart) return null;
    const len = Math.max(21, Math.min(35, Number(periodLen) || 28));
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return menstrualPhaseForDate({ lastPeriodStartIso: periodStart, cycleLengthDays: len }, today);
  }, [periodStart, periodLen]);

  const applyPeriodAware = () => {
    if (!cycle || !periodStart) { flashMsg('⚠ Укажите дату начала цикла'); return; }
    const len = Math.max(21, Math.min(35, Number(periodLen) || 28));
    // Проход 77: эта же дата — вход фазовой модели (лаборатории, отчёт). Раньше
    // она жила только в попапе и никуда не сохранялась: приложение считало кардио
    // по фазе, но женские гормоны продолжали читать «по фазе» вообще.
    try { updateSection('lifestyle', { lastPeriodStart: periodStart, cycleLengthDays: len }); } catch { /* профиль недоступен — кардио-коррекция всё равно применится */ }
    const r = cardioCyclePeriodAware(cycle, { lastPeriodStartIso: periodStart, cycleLengthDays: len });
    if (r.changes.length === 0) { flashMsg('✅ Коррекций по циклу не требуется (не лютеиновая фаза или нет HIIT)'); return; }
    saveCardioCycleVersion(cycle, '🌸 период-коррекция');
    saveCardioCycle(r.cycle);
    setActiveCardioCycle(r.cycle);
    onChanged?.();
    flashMsg(`🌸 Применено ${ruCount(r.changes.length, RU_CORRECTIONS)}: ${r.changes.map(c => `нед ${c.week} ${c.label}`).join(', ')}`);
  };

  const handleBleConnect = async () => {
    if (ble.connected && bleDisconnectRef.current) {
      bleDisconnectRef.current.disconnect();
      bleDisconnectRef.current = null;
      setBle({ connected: false });
      setBleHr(null);
      flashMsg('📡 BLE отключён');
      return;
    }
    flashMsg('📡 Поиск HR-датчика…');
    const res = await connectBleHr(hr => setBleHr(hr), s => setBle(s));
    if (res) bleDisconnectRef.current = res;
  };

  // P1-аудит: BLE-подписка жила только до кнопки «отключить» — уход со
  // шага/размонтирование оставляло датчик подключённым (утечка GATT +
  // продолжающийся стрим ЧСС). Cleanup гасит подписку при уходе.
  useEffect(() => () => {
    const d = bleDisconnectRef.current;
    bleDisconnectRef.current = null;
    if (d) { try { d.disconnect(); } catch { /* уже отключён */ } }
  }, []);

  // Факт-ЧСС против целевых зон плана (28 дней).
  const hrCheck = useMemo(() => {
    if (!cycle) return null;
    try { return cardioHrCompliance(cycle, loadCardioLog(), { days: 28 }); } catch { return null; }
  }, [cycle]);

  const today = useMemo(() => {
    if (!cycle) return null;
    return cardioSessionsForDate(cycle, todayIso(), cycle.startDate);
  }, [cycle]);

  const toggleAuto = (v: boolean) => {
    setAutoMode(v);
    try { localStorage.setItem(CARDIO_AUTO_TUNE_KEY, v ? '1' : '0'); } catch { /* ignore */ }
    flashMsg(v ? '🔄 Авто-режим включён: подстройка по дневнику и ACWR' : 'Авто-режим выключен');
    if (v && cycle) previewTune();
  };

  const toggleAutoApply = (v: boolean) => {
    setAutoApply(v);
    try { localStorage.setItem(CARDIO_AUTO_APPLY_KEY, v ? '1' : '0'); } catch { /* ignore */ }
    flashMsg(v ? '⚡ Авто-применение включено: подстройки применяются сразу (с undo)' : 'Авто-применение выключено: только предпросмотр');
  };

  // Готовность (wellness) — сигнал «сегодня»: автотюн обязан её учитывать,
  // иначе подпись в дневнике «готовность влияет на автотюн» врала.
  // Берём отметку за сегодня; нет — null (движок тогда решает по дневнику).
  const wellnessR = useMemo(() => {
    try {
      const w = loadCardioWellness().find(x => x.date === todayIso());
      return w ? wellnessReadiness(w) : null;
    } catch { return null; }
    // todayIso() — локальная дата дня рендера; пересчёт на каждый день достаточен.
  }, []);

  const applyTune = () => {
    if (!cycle) return;
    const r = autoTuneCardioCycle(cycle, loadCardioLog(), { acwr, wellnessReadiness: wellnessR });
    if (r.changes.length === 0) return;
    saveCardioCycleVersion(cycle, 'авто-подстройка');
    saveCardioCycle(r.cycle);
    setActiveCardioCycle(r.cycle);
    setPending(null);
    onChanged?.();
    flashMsg(`✅ Подстройка применена: ${ruCount(r.changes.length, RU_CHANGES)} (${r.advice.action})`);
  };

  const previewTune = () => {
    if (!cycle) { flashMsg('⚠ Сначала соберите кардио-цикл'); return; }
    const r = autoTuneCardioCycle(cycle, loadCardioLog(), { acwr, wellnessReadiness: wellnessR });
    if (r.changes.length === 0) { flashMsg('✅ Дневник соответствует плану — изменений нет'); return; }
    setPending({ changes: r.changes, reason: r.advice.reason });
  };

  /** PRO: факт-ЧСС против целевых зон. Если пульс по дневнику устойчиво выше
   *  потолка Z2, будущим неделям зоны −5 уд/мин (движок cardioFactHrAdjustment).
   *  P2-аудит: функция была без потребителя в UI. */
  const applyFactHrZones = () => {
    if (!cycle) { flashMsg('⚠ Сначала собройте кардио-цикл'); return; }
    try {
      const r = cardioFactHrAdjustment(cycle, loadCardioLog().map(e => ({ date: e.date, avgHr: e.avgHr })));
      if (r.changes.length === 0) { flashMsg(r.notes[0] ?? '✅ Факт-ЧСС в пределах целевых зон'); return; }
      saveCardioCycleVersion(cycle, '🎯 факт-ЧСС → зоны');
      saveCardioCycle(r.cycle);
      setActiveCardioCycle(r.cycle);
      onChanged?.();
      flashMsg(`🎯 Зоны скорректированы по факту: ${r.changes.length} нед (−5 уд/мин к будущим)`);
    } catch { flashMsg('⚠ Не удалось скорректировать зоны по факту'); }
  };

  // Авто-режим: при изменении цикла/дневника — предпросмотр, а при
  // включённом авто-применении — сразу применение (с undo-версией).
  // Guard против зацикливания: применяем только если cycle.id / acwr изменились.
  const lastAutoCycleRef = useRef<string | null>(null);
  const previewTuneRef = useRef(previewTune);
  previewTuneRef.current = previewTune;
  const applyTuneRef = useRef(applyTune);
  applyTuneRef.current = applyTune;
  const autoApplyRef = useRef(autoApply);
  autoApplyRef.current = autoApply;
  useEffect(() => {
    if (autoMode && cycle) {
      const key = `${cycle.id}:${String(acwr ?? 'null')}`;
      if (lastAutoCycleRef.current === key) return;
      lastAutoCycleRef.current = key;
      if (autoApplyRef.current) applyTuneRef.current();
      else previewTuneRef.current();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoMode, autoApply, cycle, acwr]);

  const undoVersion = () => {
    if (!cycle) return;
    const restored = restoreCardioCycleVersion(cycle.id);
    if (!restored) { flashMsg('⚠ Нет сохранённых версий для отмены'); return; }
    saveCardioCycle(restored);
    setActiveCardioCycle(restored);
    onChanged?.();
    flashMsg('↩ Версия восстановлена');
  };

  const hasVersion = cycle ? latestCardioCycleVersion(cycle.id) != null : false;

  return (
    <div className="train-autotune" style={CARD}>
      <div style={ROW}>
        <span style={{ ...LABEL, fontSize: 12.5 }}>🔄 Авто-режим</span>
        <button
          style={autoMode ? { ...BTN_PRIMARY, minHeight: 44, padding: '9px 14px' } : { ...BTN, minHeight: 44, padding: '9px 14px' }}
          onClick={() => toggleAuto(!autoMode)}
          aria-pressed={autoMode}
          title="Подстраивать кардио по дневнику (adherence/RPE/ACWR) с подтверждением diff"
        >
          {autoMode ? '🟢 Включён' : '⚪ Выключен'}
        </button>
        <button style={{ ...BTN, minHeight: 44 }} onClick={previewTune} title="Показать, что изменится по текущему дневнику">🔄 Подстроить сейчас</button>
        <button style={{ ...BTN, minHeight: 44 }} onClick={applyFactHrZones} title="Если факт-пульс выше потолка Z2 — будущим неделям зоны −5 уд/мин" data-autotune="fact-hr-zones">🎯 Факт-ЧСС → зоны</button>
        <button
          style={autoApply ? { ...BTN_PRIMARY, minHeight: 44, padding: '9px 14px' } : { ...BTN, minHeight: 44, padding: '9px 14px' }}
          onClick={() => toggleAutoApply(!autoApply)}
          aria-pressed={autoApply}
          title="Применять подстройки автоматически (с сохранением версии для отмены)"
        >
          {autoApply ? '⚡ Авто-применение: вкл' : '⚡ Авто-применение: выкл'}
        </button>
        {hasVersion && <button style={{ ...BTN, minHeight: 44 }} onClick={undoVersion} title="Отменить последнюю авто-подстройку/правку">↩ Вернуть версию</button>}
      </div>
      {flash && <div style={{ fontSize: 11.5, fontWeight: 750, color: '#4ade80', background: 'var(--accent-soft)', border: '1px solid var(--accent-line, rgba(0,230,138,0.45))', borderLeft: '3px solid #00e68a', borderRadius: 10, padding: '8px 11px', lineHeight: 1.5 }} role="status">{flash}</div>}

      <div style={{ fontSize: 11, color: 'var(--text)', background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderRadius: 10, padding: '7px 10px' }} data-autotune="wellness">
        🧘 Готовность сегодня: {wellnessR != null ? `${wellnessR}/10` : 'нет отметки'} — {wellnessR != null ? (wellnessR < 4 ? 'низкая: автотюн снизит минуты и уберёт HIIT' : 'в норме: автотюн решает по дневнику') : 'отметьте в дневнике кардио (Wellness), учтём при подстройке'}
      </div>

      {pending && (
        <div style={{ background: 'var(--info-soft)', border: '1px solid rgba(59,130,246,0.32)', borderLeft: '3px solid #60a5fa', borderRadius: 11, padding: 11, display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ fontSize: 11.5, color: '#93c5fd', fontWeight: 800 }}>Предпросмотр изменений ({pending.changes.length})</div>
          {pending.changes.map((c, i) => (
            <div key={i} style={{ fontSize: 11.5, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
              Нед {c.week}: <b>{c.label}</b> — {c.from} → {c.to}
            </div>
          ))}
          <div style={{ fontSize: 11, color: 'var(--text)' }}>{pending.reason}</div>
          <div style={ROW}>
            <button style={BTN_PRIMARY} onClick={applyTune}>✓ Применить</button>
            <button style={BTN_DANGER} onClick={() => setPending(null)}>✕ Отменить</button>
          </div>
        </div>
      )}

      {today && (
        <div style={{ fontSize: 11, color: 'var(--text)' }}>
          🔔 Сегодня (нед {today.week.week}, {today.week.phase}):{' '}
          {today.sessions.length === 0 ? 'кардио по плану нет' : today.sessions.map(s => `${s.type.toUpperCase()} ${s.durationMin} мин`).join(' · ')}
        </div>
      )}

      {hrCheck && hrCheck.advice && (
        <div style={{ fontSize: 11, color: hrCheck.inZonePct != null && hrCheck.inZonePct >= 70 ? '#4ade80' : '#fbbf24', background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 8, padding: '6px 8px' }}>
          🎯 Пульс по факту (28д): попадание в зону {hrCheck.inZonePct}% · отклонение {hrCheck.avgDelta != null && hrCheck.avgDelta > 0 ? '+' : ''}{hrCheck.avgDelta} уд — {hrCheck.advice}
        </div>
      )}

      <div style={{ ...CARD, display: 'flex', flexDirection: 'column', gap: 8, background: ble.connected ? 'var(--accent-soft)' : 'var(--surface-subtle)', border: `1px solid ${ble.connected ? 'rgba(0,230,138,0.28)' : 'var(--surface-3)'}`, borderRadius: 10, padding: 10 }}>
        <div style={ROW}>
          <span style={LABEL}>📡 BLE HR</span>
          <button style={ble.connected ? BTN_PRIMARY : BTN} onClick={handleBleConnect} title="Подключить Polar H10 / Garmin HRM через Web Bluetooth">{ble.connected ? `🟢 ${ble.deviceName ?? 'HR'} ${bleHr ? bleHr + ' уд/мин' : ''} — Отключить` : '📡 Подключить HR-датчик'}</button>
          {ble.error && <span style={{ fontSize: 11, color: '#f87171' }}>{ble.error}</span>}
          {bleHr && !ble.connected && <Badge bg="var(--accent-soft)" border="var(--accent-soft)" color="#4ade80">{bleHr} уд/мин live</Badge>}
        </div>
        <div style={HINT_SM}>Polar H10 / Garmin HRM — живой пульс и подсветка зоны в браузере (Web Bluetooth, Chrome/Edge). В APK-Bluetooth недоступен: пульс вводится вручную или импортом из часов.</div>
      </div>

      <Accordion title={`Пульс-зоны ${lthr ? '(LTHR)' : '(Karvonen)'}`} icon="🎯" defaultOpen>
        <div style={ROW}>
          <NumberInput value={age} onChange={setAge} min={12} max={90} step={1} placeholder="30" ariaLabel="Возраст" width={80} suffix="лет" />
          <NumberInput value={restHr} onChange={setRestHr} min={30} max={120} step={1} placeholder="60" ariaLabel="ЧСС покоя" width={90} suffix="уд/мин" />
          <NumberInput value={lthr} onChange={setLthr} min={80} max={220} step={1} placeholder="160" ariaLabel="LTHR (пороговый пульс)" width={100} suffix="уд/мин" />
        </div>
        <div style={ROW}>
          <NumberInput value={lthrLast20} onChange={setLthrLast20} min={80} max={220} step={1} placeholder="168" ariaLabel="Средн ЧСС последн 20′ (30-мин тест)" width={110} suffix="последн 20′" />
          <button style={BTN_SMALL} onClick={() => { const v = estimateLTHRFrom30Min(Number(lthrLast20)); if (v) { setLthr(String(v)); flashMsg(`LTHR ${v} уд/мин из последн 20′ — применён`); } else flashMsg('⚠ Укажите ЧСС 80-220'); }} title="30-мин all-out: средняя ЧСС последних 20 мин → LTHR (Friel)">→ LTHR</button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {zones.map(z => (
            <div key={z.zone} title={z.purpose} style={{ fontSize: 11, padding: '7px 10px', borderRadius: 9, background: z.zone === 2 ? 'rgba(0,230,138,0.15)' : 'var(--surface-2)', border: z.zone === 2 ? '1px solid rgba(0,230,138,0.40)' : '1px solid var(--border-subtle)', color: z.zone === 2 ? '#4ade80' : 'var(--text)', fontWeight: z.zone === 2 ? 800 : 500, fontVariantNumeric: 'tabular-nums', boxShadow: z.zone === 2 ? '0 0 8px rgba(0,230,138,0.14)' : 'none' }}>
              {z.label}: {z.bpmMin}–{z.bpmMax}
            </div>
          ))}
        </div>
        <div style={HINT_SM}>Zone 2 — базовая выносливость. LTHR приоритетнее Karvonen. 30-мин тест Friel: бегите all-out 30 мин, средняя ЧСС последних 20 мин = LTHR.</div>
      </Accordion>

      <Accordion title="VDOT — темпы по тесту" icon="🏃" defaultOpen={false}>
        <div style={ROW}>
          <NumberInput value={vdotKm} onChange={setVdotKm} min={0.1} max={100} step={0.1} placeholder="5" ariaLabel="Дистанция теста км" width={70} suffix="км" />
          <NumberInput value={vdotMin} onChange={setVdotMin} min={1} max={120} step={1} placeholder="20" ariaLabel="Время теста мин" width={70} suffix="мин" />
          {vdot && <Badge bg="rgba(96,165,250,0.13)" border="rgba(96,165,250,0.26)" color="#60a5fa">VDOT {vdot.vdot}</Badge>}
        </div>
        <div style={ROW}>
          {[
            { l: '5K 20′', km: '5', min: '20' },
            { l: '5K 25′', km: '5', min: '25' },
            { l: '10K 45′', km: '10', min: '45' },
            { l: 'HM 1:40', km: '21.1', min: '100' },
          ].map(p => (
            <button key={p.l} style={BTN_SMALL} onClick={() => { setVdotKm(p.km); setVdotMin(p.min); }} title={`Пресет ${p.l}`}>{p.l}</button>
          ))}
        </div>
        {vdot && <div style={{ fontSize: 11, color: 'var(--text)', background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: '6px 8px' }}>Темпы: {vdot.pacesKm.map(p => `${p.label} ${p.minPerKm}`).join(' · ')}</div>}
        <div style={HINT_SM}>Любая дистанция/время → VDOT → темпы Daniels (70/81/88/97.5/105% VDOT).</div>
      </Accordion>

      <Accordion title="Cooper 12′" icon="🏃" defaultOpen={false}>
        <div style={ROW}>
          <NumberInput value={cooperKm} onChange={setCooperKm} min={0.5} max={5} step={0.05} placeholder="2.4" ariaLabel="Дистанция Cooper км" width={80} suffix="км за 12мин" />
          {cooperVdot && <Badge bg="rgba(96,165,250,0.13)" border="rgba(96,165,250,0.26)" color="#60a5fa">VDOT {cooperVdot.vdot}</Badge>}
        </div>
        {cooperVdot && <div style={{ fontSize: 11, color: 'var(--text)', background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: '6px 8px' }}>Темпы Cooper: {cooperVdot.pacesKm.map(p => `${p.label} ${p.minPerKm}`).join(' · ')}</div>}
        <div style={HINT_SM}>Cooper: 12 мин максимально → VDOT.</div>
      </Accordion>

      <Accordion title="Ватт-зоны (FTP)" icon="⚡" defaultOpen={false}>
        <div style={ROW}>
          <NumberInput value={ftpWatts} onChange={setFtpWatts} min={80} max={600} step={5} placeholder="250" ariaLabel="FTP ватт" width={90} suffix="Вт FTP" />
          {ftpWatts && Number(ftpWatts) > 0 && <Badge bg="rgba(250,204,21,0.13)" border="rgba(250,204,21,0.28)" color="#facc15">FTP {ftpWatts} Вт</Badge>}
        </div>
        {ftpWatts && Number(ftpWatts) > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {cyclingPowerZones(Number(ftpWatts)).slice(0, 5).map(z => (
              <div key={z.zone} style={{ fontSize: 10, padding: '5px 9px', borderRadius: 8, background: z.zone === 2 ? 'rgba(250,204,21,0.14)' : 'var(--surface-2)', border: z.zone === 2 ? '1px solid rgba(250,204,21,0.35)' : '1px solid var(--border-subtle)', color: z.zone === 2 ? '#facc15' : 'var(--text)' }}>
                Z{z.zone} {z.wattsMin}-{z.wattsMax}Вт · {z.purpose}
              </div>
            ))}
          </div>
        )}
        <div style={HINT_SM}>Coggan: Z2 56-75% FTP — база, Z4 91-105% — порог. Вело-интервалы держите в зонах.</div>
      </Accordion>

      <Accordion title="Менструальный цикл" icon="🌸" defaultOpen={false}>
        <div style={ROW}>
          <input type="date" value={periodStart} onChange={e => setPeriodStart(e.target.value)} style={{ background: 'var(--surface-2)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: '7px 10px', color: 'var(--text)', fontSize: 12 }} aria-label="Дата начала цикла" />
          <NumberInput value={periodLen} onChange={setPeriodLen} min={21} max={35} step={1} placeholder="28" ariaLabel="Длина цикла" width={70} suffix="дн" />
        </div>
        {periodInfo && (
          <div style={{ fontSize: 11, padding: '7px 10px', borderRadius: 8, background: periodInfo.phase === 'luteal' ? 'var(--danger-soft)' : 'rgba(0,230,138,0.07)', border: `1px solid ${periodInfo.phase === 'luteal' ? 'rgba(239,68,68,0.24)' : 'var(--accent-soft)'}`, color: periodInfo.phase === 'luteal' ? '#f87171' : '#4ade80' }}>
            День {periodInfo.cycleDay} · {periodInfo.phase === 'follicular' ? 'Фолликулярная' : periodInfo.phase === 'ovulatory' ? 'Овуляция' : 'Лютеиновая'} — {periodInfo.note}
            {periodInfo.phase === 'luteal' && <div style={{ marginTop: 4, fontSize: 10, color: 'var(--text)' }}>HIIT/MISS → zone2.</div>}
          </div>
        )}
        <div style={ROW}>
          <button style={BTN_SMALL} onClick={applyPeriodAware} disabled={!periodStart || !cycle} title="Заменить HIIT/MISS на zone2">🌸 Коррекция по циклу</button>
          <span style={HINT_SM}>Одноразово, с undo, только будущие недели.</span>
        </div>
      </Accordion>
    </div>
  );
};
