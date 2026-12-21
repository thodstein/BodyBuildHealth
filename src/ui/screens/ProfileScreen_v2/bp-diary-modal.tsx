/**
 * bp-diary-modal.tsx — модалка добавления записи давления.
 * Умные дефолты из последней записи, живая классификация АД,
 * dual-спарклайн (систола/диастола), PP/MAP, симптомы, рука/позиция,
 * валидация кризов, 3/7-дневные средние, тренд.
 */
import React, { useEffect, useMemo } from 'react';
import { colors, withAlpha } from './ui';
import { NativeIcon } from '../../native/NativeIcons';
import { todayIso } from './diary-helpers';
import { pick, useLocale, formatProfileDate, type Locale } from './profile-i18n';
import { BP_SYMPTOMS, classifyBP } from '../../../core/bp-hr-data';
import {
  DiaryModalShell,
  SectionCard,
  TextField,
  FormBanner,
  LiveBadge,
  ChipGroup,
  fieldInput,
  readDiaryEntries,
  lastEntryOf,
  useDiaryDraft,
  TodayChip,
  RepeatLastChip,
  daysSince,
  commitModalSave,
  type DiarySaveResult,
} from './diary-modals';

/* ── Модалка АД ── */

const BP_TONE: Record<string, { label: string; color: string }> = {
  normal: { label: 'Норма', color: colors.primary },
  elevated: { label: 'Норма (высокая)', color: '#60a5fa' },
  high: { label: 'Повышенное', color: '#a78bfa' },
  h1: { label: 'Гипертония 1 ст.', color: '#f59e0b' },
  h2: { label: 'Гипертония 2 ст.', color: '#f97316' },
  h3: { label: 'Гипертония 3 ст.', color: '#ef4444' },
};

const BP_TONE_EN: Record<string, { label: string; color: string }> = {
  normal: { label: 'Normal', color: colors.primary },
  elevated: { label: 'High-normal', color: '#60a5fa' },
  high: { label: 'Elevated', color: '#a78bfa' },
  h1: { label: 'Hypertension stage 1', color: '#f59e0b' },
  h2: { label: 'Hypertension stage 2', color: '#f97316' },
  h3: { label: 'Hypertension stage 3', color: '#ef4444' },
};

export const bpCategory = (s: number, d: number, locale: Locale = 'ru'): { label: string; color: string } => {
  const tone = pick(locale, BP_TONE, BP_TONE_EN);
  if (!Number.isFinite(s) || !Number.isFinite(d) || s <= 0 || d <= 0)
    return { label: pick(locale, 'Введите показатели', 'Enter readings'), color: colors.textMuted };
  // Пороги берём из единого ядра classifyBP (bp-hr-data.ts), детализация лейблов — своя.
  const cls = classifyBP(s, d);
  if (cls === 'crisis') return tone.h3;
  if (cls === 'stage2') return s >= 160 || d >= 100 ? tone.h2 : tone.h1;
  if (cls === 'stage1') return tone.high;
  if (cls === 'elevated') return tone.elevated;
  return tone.normal;
};

type BpRec = {
  date?: string;
  systolic?: number;
  diastolic?: number;
  pulse?: number;
  hr?: number;
  timeOfDay?: string;
  arm?: 'left' | 'right';
  position?: 'sitting' | 'lying' | 'standing';
  symptoms?: string[];
  medicationTaken?: boolean;
  notes?: string;
};

interface BPDraft {
  date: string;
  systolic: string;
  diastolic: string;
  pulse: string;
  timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
  arm: 'left' | 'right';
  position: 'sitting' | 'lying' | 'standing';
  symptoms: string[];
  medicationTaken: boolean;
  notes: string;
}

const SYMPTOM_ICONS: Record<string, string> = {
  'Головная боль': '🤕',
  Головокружение: '💫',
  'Шум в ушах': '👂',
  'Боль в груди': '🫀',
  Одышка: '🫁',
  Тошнота: '🤢',
  'Мелькание мушек': '✨',
  Слабость: '😴',
  Отёки: '🦵',
  Потливость: '💦',
  'Учащённое сердцебиение': '💓',
  'Нарушение зрения': '👁',
  'Боль в спине': '🔙',
  'Чувство тревоги': '😰',
};

const SYMPTOM_LABELS_EN: Record<string, string> = {
  'Головная боль': 'Headache',
  Головокружение: 'Dizziness',
  'Шум в ушах': 'Ringing in ears',
  'Боль в груди': 'Chest pain',
  Одышка: 'Shortness of breath',
  Тошнота: 'Nausea',
  'Мелькание мушек': 'Floaters',
  Слабость: 'Weakness',
  Отёки: 'Swelling',
  Потливость: 'Sweating',
  'Учащённое сердцебиение': 'Rapid heartbeat',
  'Нарушение зрения': 'Vision changes',
  'Боль в спине': 'Back pain',
  'Чувство тревоги': 'Anxiety',
};

const buildSymptomOptions = (locale: Locale): { id: string; label: string }[] =>
  BP_SYMPTOMS.map((s) => ({
    id: s,
    label: `${SYMPTOM_ICONS[s] ?? '•'} ${locale === 'en' ? (SYMPTOM_LABELS_EN[s] ?? s) : s}`,
  }));

const ARM_OPTIONS: { id: 'left' | 'right'; label: string }[] = [
  { id: 'left', label: '👈 Левая' },
  { id: 'right', label: '👉 Правая' },
];
const ARM_OPTIONS_EN: { id: 'left' | 'right'; label: string }[] = [
  { id: 'left', label: '👈 Left' },
  { id: 'right', label: '👉 Right' },
];

const POSITION_OPTIONS: { id: 'sitting' | 'lying' | 'standing'; label: string }[] = [
  { id: 'sitting', label: '🪑 Сидя' },
  { id: 'lying', label: '🛌 Лежа' },
  { id: 'standing', label: '🧍 Стоя' },
];
const POSITION_OPTIONS_EN: { id: 'sitting' | 'lying' | 'standing'; label: string }[] = [
  { id: 'sitting', label: '🪑 Sitting' },
  { id: 'lying', label: '🛌 Lying' },
  { id: 'standing', label: '🧍 Standing' },
];

export const AddBPModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onSave: (e: any) => DiarySaveResult;
  presetTimeOfDay?: 'morning' | 'afternoon' | 'evening' | 'night';
}> = ({ open, onClose, onSave, presetTimeOfDay }) => {
  const locale = useLocale();
  const initial = (): BPDraft => {
    const last = lastEntryOf(readDiaryEntries<BpRec>('he_bp_diary'));
    const lastPulse = last?.pulse ?? last?.hr;
    return {
      date: todayIso(),
      systolic: last?.systolic ? String(last.systolic) : '120',
      diastolic: last?.diastolic ? String(last.diastolic) : '80',
      pulse: lastPulse && lastPulse > 0 ? String(lastPulse) : '70',
      timeOfDay:
        last?.timeOfDay === 'afternoon' || last?.timeOfDay === 'evening' || last?.timeOfDay === 'night'
          ? (last.timeOfDay as BPDraft['timeOfDay'])
          : 'morning',
      arm: last?.arm ?? 'left',
      position: last?.position ?? 'sitting',
      symptoms: [],
      medicationTaken: false,
      notes: '',
    };
  };
  const [draft, setDraft, resetDraft] = useDiaryDraft<BPDraft>('he_draft_bp', initial);
  // Пресет рутинга (утро/вечер) имеет приоритет над сохранённым черновиком.
  useEffect(() => {
    if (presetTimeOfDay) setDraft((p) => ({ ...p, timeOfDay: presetTimeOfDay as BPDraft['timeOfDay'] }));
  }, [presetTimeOfDay, setDraft]);
  const lastRec = useMemo(() => lastEntryOf(readDiaryEntries<BpRec>('he_bp_diary')), [open]);
  const set = (key: keyof BPDraft, val: string | string[] | boolean) => setDraft((p) => ({ ...p, [key]: val }));

  const s = Number(draft.systolic);
  const d = Number(draft.diastolic);
  const p = Number(draft.pulse);
  const sInvalid = !Number.isFinite(s) || s < 50 || s > 250;
  const dInvalid = !Number.isFinite(d) || d < 30 || d > 180 || (Number.isFinite(d) && Number.isFinite(s) && d >= s);
  const pInvalid = !Number.isFinite(p) || p < 20 || p > 250;
  const valid = !sInvalid && !dInvalid && !pInvalid;
  const dge = Number.isFinite(s) && Number.isFinite(d) && d >= s;
  const cat = bpCategory(s, d, locale);
  const symptomOptions = buildSymptomOptions(locale);
  const armOptions = pick(locale, ARM_OPTIONS, ARM_OPTIONS_EN);
  const positionOptions = pick(locale, POSITION_OPTIONS, POSITION_OPTIONS_EN);
  const timeOptions = [
    ['morning', pick(locale, '🌅 Утро', '🌅 Morning')],
    ['afternoon', pick(locale, '☀️ День', '☀️ Afternoon')],
    ['evening', pick(locale, '🌆 Вечер', '🌆 Evening')],
    ['night', pick(locale, '🌙 Ночь', '🌙 Night')],
  ] as const;

  /* ── Расчётные показатели ── */
  const pp = Number.isFinite(s) && Number.isFinite(d) ? s - d : null; // Pulse Pressure
  const map = Number.isFinite(s) && Number.isFinite(d) ? Math.round((2 * d + s) / 3) : null; // MAP
  const ppWarn = pp !== null && (pp > 60 || pp < 30);
  const mapWarn = map !== null && (map > 110 || map < 60);

  /* ── Тренд и средние ── */
  const history = useMemo(() => readDiaryEntries<BpRec>('he_bp_diary').slice(-7), [open]);
  const systolicHistory = history.map((e) => (typeof e?.systolic === 'number' ? e.systolic : null));
  const diastolicHistory = history.map((e) => (typeof e?.diastolic === 'number' ? e.diastolic : null));
  const avg3 = useMemo(() => {
    const vals = history.slice(-3).filter((e) => typeof e.systolic === 'number' && typeof e.diastolic === 'number');
    if (!vals.length) return null;
    return {
      sys: Math.round(vals.reduce((a, e) => a + (e.systolic || 0), 0) / vals.length),
      dia: Math.round(vals.reduce((a, e) => a + (e.diastolic || 0), 0) / vals.length),
    };
  }, [history]);
  const avg7 = useMemo(() => {
    const vals = history.filter((e) => typeof e.systolic === 'number' && typeof e.diastolic === 'number');
    if (!vals.length) return null;
    return {
      sys: Math.round(vals.reduce((a, e) => a + (e.systolic || 0), 0) / vals.length),
      dia: Math.round(vals.reduce((a, e) => a + (e.diastolic || 0), 0) / vals.length),
    };
  }, [history]);
  const trend = useMemo(() => {
    if (history.length < 2) return '→';
    const last = history[history.length - 1];
    const prev = history[history.length - 2];
    if (!last.systolic || !prev.systolic) return '→';
    const diff = last.systolic - prev.systolic;
    return diff > 2 ? '↑' : diff < -2 ? '↓' : '→';
  }, [history]);

  const save = () => {
    if (!draft.date || !valid || dge) return;
    const entry = {
      date: draft.date,
      systolic: s,
      diastolic: d,
      hr: p,
      pulse: p,
      timeOfDay: draft.timeOfDay,
      arm: draft.arm,
      position: draft.position,
      symptoms: draft.symptoms,
      medicationTaken: draft.medicationTaken,
      notes: draft.notes.trim() || undefined,
    };
    commitModalSave(onSave, entry, () => {
      resetDraft();
      onClose();
    });
  };

  const spark = useMemo(
    () => ({
      sys: systolicHistory,
      dia: diastolicHistory,
    }),
    [systolicHistory, diastolicHistory],
  );

  return (
    <DiaryModalShell
      open={open}
      onClose={onClose}
      title={pick(locale, 'Запись давления', 'Blood pressure entry')}
      icon={<NativeIcon name="heart" size={28} />}
      color="#ef4444"
      subtitle={pick(locale, 'Систола, диастола и пульс в покое', 'Systolic, diastolic and resting pulse')}
      onSubmit={save}
      spark={spark.sys.length > 1 ? { data: spark.sys, color: '#f87171' } : undefined}
      stale={lastRec ? { days: daysSince(lastRec.date) ?? 0 } : null}
      fill={{ current: (sInvalid ? 0 : 1) + (dInvalid ? 0 : 1) + (pInvalid ? 0 : 1), total: 3 }}
    >
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, alignItems: 'stretch' }}>
        <div style={{ flex: 1 }}>
          <TextField
            label={pick(locale, 'Дата', 'Date')}
            value={draft.date}
            onChange={(v) => set('date', v)}
            type="date"
          />
        </div>
        <TodayChip date={draft.date} onToday={() => set('date', todayIso())} />
      </div>

      <SectionCard
        icon={<NativeIcon name="clock" size={16} />}
        title={pick(locale, 'Время и условия', 'Time and conditions')}
        color="#ef4444"
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 10 }}>
          {timeOptions.map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => set('timeOfDay', k)}
              style={{
                flex: 1,
                minHeight: 48,
                padding: '10px 10px',
                borderRadius: 12,
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: 800,
                border: `1px solid ${draft.timeOfDay === k ? '#ef4444' : colors.border}`,
                background: draft.timeOfDay === k ? 'rgba(239,68,68,0.16)' : 'rgba(255,255,255,0.03)',
                color: draft.timeOfDay === k ? '#f87171' : colors.textMuted,
                boxShadow:
                  draft.timeOfDay === k
                    ? '0 3px 12px rgba(239,68,68,0.25), inset 0 1px 0 rgba(255,255,255,0.08)'
                    : undefined,
                transition: 'all 0.15s',
              }}
            >
              {l}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          {armOptions.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => set('arm', o.id)}
              aria-pressed={draft.arm === o.id}
              style={{
                flex: 1,
                minHeight: 44,
                padding: '9px 12px',
                borderRadius: 13,
                cursor: 'pointer',
                fontSize: 12.5,
                fontWeight: 800,
                border: `1px solid ${draft.arm === o.id ? '#ef4444' : 'rgba(255,255,255,0.11)'}`,
                background:
                  draft.arm === o.id
                    ? 'linear-gradient(135deg, rgba(239,68,68,0.26), rgba(239,68,68,0.1))'
                    : 'rgba(255,255,255,0.03)',
                boxShadow: draft.arm === o.id ? '0 4px 14px rgba(239,68,68,0.25)' : 'none',
                color: draft.arm === o.id ? '#fff' : 'rgba(255,255,255,0.65)',
                transition: 'all 0.15s',
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {positionOptions.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => set('position', o.id)}
              aria-pressed={draft.position === o.id}
              style={{
                flex: 1,
                minHeight: 44,
                padding: '9px 12px',
                borderRadius: 13,
                cursor: 'pointer',
                fontSize: 12.5,
                fontWeight: 800,
                border: `1px solid ${draft.position === o.id ? '#ef4444' : 'rgba(255,255,255,0.11)'}`,
                background:
                  draft.position === o.id
                    ? 'linear-gradient(135deg, rgba(239,68,68,0.26), rgba(239,68,68,0.1))'
                    : 'rgba(255,255,255,0.03)',
                boxShadow: draft.position === o.id ? '0 4px 14px rgba(239,68,68,0.25)' : 'none',
                color: draft.position === o.id ? '#fff' : 'rgba(255,255,255,0.65)',
                transition: 'all 0.15s',
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
      </SectionCard>

      {dge && (
        <FormBanner tone="error">
          {pick(
            locale,
            `Диастола не может быть ≥ систолы (${d} ≥ ${s}) — проверьте значения`,
            `Diastolic cannot be ≥ systolic (${d} ≥ ${s}) — check the values`,
          )}
        </FormBanner>
      )}
      {!dge && !valid && (Number.isFinite(s) || Number.isFinite(d)) && (
        <FormBanner tone="error">
          {pick(
            locale,
            'Значения вне диапазона: систола 50–250, диастола 30–180, пульс 20–250',
            'Values out of range: systolic 50–250, diastolic 30–180, pulse 20–250',
          )}
        </FormBanner>
      )}
      {valid && !dge && s >= 180 && (
        <FormBanner tone="error">
          {pick(
            locale,
            'Систола ≥ 180 — гипертонический криз, обратитесь к врачу',
            'Systolic ≥ 180 — hypertensive crisis, consult a doctor',
          )}
        </FormBanner>
      )}
      {ppWarn && (
        <FormBanner tone="warning">
          {pp! > 60
            ? pick(
                locale,
                `Пульсовое давление ${pp} мм — расширено (>60), риск ССЗ`,
                `Pulse pressure ${pp} mm — widened (>60), CVD risk`,
              )
            : pick(
                locale,
                `Пульсовое давление ${pp} мм — сужено (<30), проверьте измерение`,
                `Pulse pressure ${pp} mm — narrowed (<30), check the measurement`,
              )}
        </FormBanner>
      )}
      {mapWarn && (
        <FormBanner tone="warning">
          {map! > 110
            ? pick(
                locale,
                `СРД ${map} мм — высокое (>110), нагрузка на сердце`,
                `MAP ${map} mm — high (>110), cardiac strain`,
              )
            : pick(
                locale,
                `СРД ${map} мм — низкое (<60), риск гипоперфузии`,
                `MAP ${map} mm — low (<60), hypoperfusion risk`,
              )}
        </FormBanner>
      )}

      <SectionCard
        icon={<NativeIcon name="heart" size={16} />}
        title={pick(locale, 'Показатели', 'Readings')}
        color="#ef4444"
        badge={`${cat.label} ${trend}`}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <TextField
            label={pick(locale, 'Систола', 'Systolic')}
            value={draft.systolic}
            onChange={(v) => set('systolic', v)}
            type="number"
            min={50}
            max={250}
            unit={pick(locale, 'мм', 'mm')}
            accent="#ef4444"
            invalid={sInvalid}
          />
          <TextField
            label={pick(locale, 'Диастола', 'Diastolic')}
            value={draft.diastolic}
            onChange={(v) => set('diastolic', v)}
            type="number"
            min={30}
            max={180}
            unit={pick(locale, 'мм', 'mm')}
            accent="#ef4444"
            invalid={dInvalid}
          />
          <TextField
            label={pick(locale, 'Пульс', 'Pulse')}
            value={draft.pulse}
            onChange={(v) => set('pulse', v)}
            type="number"
            min={20}
            max={250}
            unit={pick(locale, 'уд/мин', 'bpm')}
            invalid={pInvalid}
          />
        </div>

        {/* PP / MAP row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, marginTop: 10 }}>
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 15,
              background: `linear-gradient(180deg, rgba(239,68,68,${ppWarn ? '0.2' : '0.09'}), rgba(239,68,68,0.03))`,
              border: `1px solid ${ppWarn ? '#ef444466' : '#ef444433'}`,
              textAlign: 'center',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
            }}
          >
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                color: 'rgba(255,255,255,0.6)',
                textTransform: 'uppercase',
                letterSpacing: 0.7,
              }}
            >
              {pick(locale, 'Пульсовое давление (PP)', 'Pulse pressure (PP)')}
            </div>
            <div
              style={{ fontSize: 22, fontWeight: 800, color: '#fff', marginTop: 3, fontVariantNumeric: 'tabular-nums' }}
            >
              {pp !== null ? pick(locale, `${pp} мм`, `${pp} mm`) : '—'}
            </div>
            <div style={{ fontSize: 10.5, color: ppWarn ? '#fca5a5' : 'rgba(255,255,255,0.5)', marginTop: 3 }}>
              {ppWarn
                ? pp! > 60
                  ? pick(locale, '⚠ Расширено', '⚠ Widened')
                  : pick(locale, '⚠ Сужено', '⚠ Narrowed')
                : pick(locale, 'Норма 30–60', 'Normal 30–60')}
            </div>
          </div>
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 15,
              background: `linear-gradient(180deg, rgba(167,139,250,${mapWarn ? '0.2' : '0.09'}), rgba(167,139,250,0.03))`,
              border: `1px solid ${mapWarn ? '#a78bfa66' : '#a78bfa33'}`,
              textAlign: 'center',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
            }}
          >
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                color: 'rgba(255,255,255,0.6)',
                textTransform: 'uppercase',
                letterSpacing: 0.7,
              }}
            >
              {pick(locale, 'СРД (MAP)', 'MAP')}
            </div>
            <div
              style={{ fontSize: 22, fontWeight: 800, color: '#fff', marginTop: 3, fontVariantNumeric: 'tabular-nums' }}
            >
              {map !== null ? pick(locale, `${map} мм`, `${map} mm`) : '—'}
            </div>
            <div style={{ fontSize: 10.5, color: mapWarn ? '#c4b5fd' : 'rgba(255,255,255,0.5)', marginTop: 3 }}>
              {mapWarn
                ? map! > 110
                  ? pick(locale, '⚠ Высокое', '⚠ High')
                  : pick(locale, '⚠ Низкое', '⚠ Low')
                : pick(locale, 'Норма 70–110', 'Normal 70–110')}
            </div>
          </div>
        </div>

        {/* Dual mini sparkline */}
        {(spark.sys.length > 1 || spark.dia.length > 1) && (
          <div
            style={{
              marginTop: 10,
              padding: '12px 14px',
              borderRadius: 14,
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.09)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 7 }}>
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 800,
                  color: 'rgba(255,255,255,0.6)',
                  textTransform: 'uppercase',
                  letterSpacing: 0.6,
                }}
              >
                {pick(locale, 'Динамика 7 дн', '7-day trend')}
              </span>
              <span
                style={{ display: 'inline-flex', width: 14, height: 4, borderRadius: 2, background: '#f87171' }}
              ></span>
              <span style={{ fontSize: 11, color: '#f87171', fontWeight: 700 }}>
                {pick(locale, 'Систола', 'Systolic')}
              </span>
              <span
                style={{ display: 'inline-flex', width: 14, height: 4, borderRadius: 2, background: '#60a5fa' }}
              ></span>
              <span style={{ fontSize: 11, color: '#60a5fa', fontWeight: 700 }}>
                {pick(locale, 'Диастола', 'Diastolic')}
              </span>
            </div>
            <div style={{ height: 36 }}>
              <svg width="100%" height="36" viewBox="0 0 200 36" style={{ overflow: 'visible' }} aria-hidden="true">
                {spark.sys.length > 1 &&
                  (() => {
                    const pts = spark.sys
                      .filter((d): d is number => typeof d === 'number' && Number.isFinite(d))
                      .slice(-7);
                    const allVals = [
                      ...pts,
                      ...spark.dia.filter((d): d is number => typeof d === 'number' && Number.isFinite(d)).slice(-7),
                    ];
                    const min = Math.min(...allVals);
                    const max = Math.max(...allVals);
                    const range = max - min || 1;
                    const x = (i: number) => ((i * 190) / (pts.length - 1) + 5).toFixed(1);
                    const y = (v: number) => (32 - ((v - min) / range) * 28).toFixed(1);
                    const path = pts.map((v: number, i: number) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(v)}`).join(' ');
                    return (
                      <path
                        d={path}
                        fill="none"
                        stroke="#f87171"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity="0.9"
                      />
                    );
                  })()}
                {spark.dia.length > 1 &&
                  (() => {
                    const pts = spark.dia
                      .filter((d): d is number => typeof d === 'number' && Number.isFinite(d))
                      .slice(-7);
                    const allVals = [
                      ...pts,
                      ...spark.sys.filter((d): d is number => typeof d === 'number' && Number.isFinite(d)).slice(-7),
                    ];
                    const min = Math.min(...allVals);
                    const max = Math.max(...allVals);
                    const range = max - min || 1;
                    const x = (i: number) => ((i * 190) / (pts.length - 1) + 5).toFixed(1);
                    const y = (v: number) => (32 - ((v - min) / range) * 28).toFixed(1);
                    const path = pts.map((v: number, i: number) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(v)}`).join(' ');
                    return (
                      <path
                        d={path}
                        fill="none"
                        stroke="#60a5fa"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity="0.9"
                        strokeDasharray="4,3"
                      />
                    );
                  })()}
              </svg>
            </div>
          </div>
        )}

        {/* Averages */}
        {(avg3 || avg7) && (
          <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {avg3 && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 13,
                  background: `linear-gradient(135deg, ${withAlpha(colors.primary, '29')}, ${withAlpha(colors.primary, '0d')})`,
                  border: `1px solid ${withAlpha(colors.primary, '52')}`,
                  fontSize: 12,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span style={{ color: colors.primary, fontWeight: 800 }}>
                  {pick(locale, 'Ср. за 3 дня: ', '3-day avg: ')}
                </span>
                <span style={{ color: '#fff', fontWeight: 800 }}>
                  {avg3.sys}/{avg3.dia}
                </span>
              </div>
            )}
            {avg7 && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 13,
                  background: 'linear-gradient(135deg, rgba(96,165,250,0.16), rgba(96,165,250,0.05))',
                  border: '1px solid rgba(96,165,250,0.32)',
                  fontSize: 12,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span style={{ color: '#93c5fd', fontWeight: 800 }}>
                  {pick(locale, 'Ср. за 7 дней: ', '7-day avg: ')}
                </span>
                <span style={{ color: '#fff', fontWeight: 800 }}>
                  {avg7.sys}/{avg7.dia}
                </span>
              </div>
            )}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
          <LiveBadge color={cat.color} icon={<NativeIcon name="eye" size={12} />}>
            {cat.label} {trend}
          </LiveBadge>
        </div>
      </SectionCard>

      <SectionCard
        icon={<NativeIcon name="activity" size={16} />}
        title={pick(locale, 'Симптомы', 'Symptoms')}
        color="#ef4444"
        hint={pick(
          locale,
          'Отметьте, что беспокоило во время измерения',
          'Check what bothered you during the measurement',
        )}
      >
        <ChipGroup
          options={symptomOptions}
          selected={draft.symptoms}
          onChange={(ids) => set('symptoms', ids)}
          color="#ef4444"
          columns={2}
        />
      </SectionCard>

      <SectionCard
        icon={<NativeIcon name="pill" size={16} />}
        title={pick(locale, 'Лекарства', 'Medications')}
        color="#ef4444"
      >
        <button
          type="button"
          role="switch"
          aria-checked={draft.medicationTaken}
          aria-label={pick(
            locale,
            'Приём гипотензивных препаратов перед замером',
            'Antihypertensive medication taken before measurement',
          )}
          onClick={() => set('medicationTaken', !draft.medicationTaken)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            width: '100%',
            minHeight: 44,
            cursor: 'pointer',
            padding: '10px 12px',
            borderRadius: 12,
            textAlign: 'left',
            background: draft.medicationTaken ? 'rgba(239,68,68,0.12)' : 'rgba(255,255,255,0.03)',
            border: `1px solid ${draft.medicationTaken ? '#ef444444' : colors.border}`,
            color: '#fff',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 38,
              height: 22,
              borderRadius: 99,
              flexShrink: 0,
              position: 'relative',
              background: draft.medicationTaken ? '#ef4444' : 'rgba(255,255,255,0.16)',
              transition: 'background 0.15s',
            }}
          >
            <span
              style={{
                position: 'absolute',
                top: 2,
                left: draft.medicationTaken ? 18 : 2,
                width: 18,
                height: 18,
                borderRadius: '50%',
                background: '#fff',
                transition: 'left 0.15s',
              }}
            />
          </span>
          <span style={{ fontSize: 13, fontWeight: 600, color: draft.medicationTaken ? '#f87171' : colors.text }}>
            {pick(
              locale,
              'Приём гипотензивных препаратов перед замером',
              'Antihypertensive medication taken before measurement',
            )}
          </span>
        </button>
      </SectionCard>

      <SectionCard icon={<NativeIcon name="file" size={16} />} title={pick(locale, 'Заметка', 'Note')} color="#ef4444">
        <textarea
          value={draft.notes}
          onChange={(e) => set('notes', e.target.value)}
          style={{ ...fieldInput, minHeight: 52, resize: 'vertical' }}
          placeholder={pick(
            locale,
            'Заметка (самочувствие, лекарства, обстоятельства…)',
            'Note (how you felt, medications, circumstances…)',
          )}
        />
      </SectionCard>

      {lastRec && (
        <div style={{ marginTop: 6 }}>
          <RepeatLastChip
            label={pick(
              locale,
              `Повторить последнее (${lastRec.date}: ${lastRec.systolic}/${lastRec.diastolic})`,
              `Repeat last (${formatProfileDate(String(lastRec.date ?? ''), locale) || String(lastRec.date ?? '')}: ${lastRec.systolic}/${lastRec.diastolic})`,
            )}
            onClick={() => setDraft(initial())}
          />
        </div>
      )}
    </DiaryModalShell>
  );
};
