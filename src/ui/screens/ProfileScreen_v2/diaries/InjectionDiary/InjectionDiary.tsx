import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BoolChip, colors, glassCard, inputStyle, labelStyle, withAlpha } from '../../ui';
import { formatProfileDate, pick, tr, useLocale } from '../../profile-i18n';
import { NativeIcon } from '../../../../native/NativeIcons';
import { btnBase, btnPrimary, chip, chipActive, diaryDarkTokens, main as pageMain } from '../diary-page-styles';
import { DiaryHeader } from '../DiaryHeader';
import { ruCount, RU_DAYS, RU_ENTRIES, RU_INJECTIONS } from '../../../../../engines/ru-plural';
import { toastStore } from '../../../../../core/toast';
import { isNativeApp } from '../../../../../core/app-platform';
import { localIsoDateOffset } from '../../../../../core/local-date';
import { buildCsv } from '../../diary-csv';
import { ConfirmDialogProvider, useConfirmDialog } from '../../../TrainingScreen_parts/ConfirmDialog';
import { CardioSelectSheet } from '../../../TrainingScreen_parts/CardioUI';
import { useAndroidBackHandler } from '../../../../../core/use-android-back';
import {
  INJECTION_DIARY_ARCHIVE_KEY,
  INJECTION_DIARY_CAP,
  INJECTION_ZONES,
  NEEDLE_GAUGES,
  TECHNIQUES,
  addInjectionChecked,
  clearInjectionDiaryChecked,
  computeInjectionStats,
  deleteInjectionChecked,
  detectInjectionAnomalies,
  getDaysSinceLastInjection,
  getDoseSummary,
  getInjectionDiary,
  getInjectionDiaryArchived,
  getInjectionTrend,
  getLastInjection,
  getRotationRecommendations,
  getRotationWarnings,
  getSubstanceInjectionAdvice,
  getSuggestedZone,
  getWeeklyFrequency,
  getZoneCompatibilityIssues,
  getZoneTechniqueMatrix,
  getZoneTechniqueAdvice,
  migrateAllLegacyEntries,
  parseDose,
  suggestBetterTechnique,
  techniqueLabel,
  todayLocalStr,
  updateInjectionChecked,
  zoneLabel,
  type InjectionEntry,
  type InjectionTechniqueAdvice,
} from '../../../../../engines/injection-diary.engine';

export { INJECTION_DIARY_ARCHIVE_KEY, INJECTION_DIARY_CAP };
import {
  getInjectionDiaryForPharma,
  getInjectionDiaryForRiskEngine,
  getInjectionDiarySummary,
} from '../../../../../engines/injection-diary-integration';
import {
  SCHEDULE_WEEKDAYS,
  addScheduleItemChecked,
  computeScheduleAdherence,
  getDueToday,
  getInjectionSchedule,
  getMissedInjections,
  removeScheduleItemChecked,
  updateScheduleItemChecked,
  type InjectionScheduleItem,
} from '../../../../../engines/injection-schedule.engine';
import type { DiaryWindowProps } from '../../DiaryWindow';

type Draft = Omit<InjectionEntry, 'id'>;
type ViewMode = 'journal' | 'stats' | 'chart' | 'schedule';
type Range = 'all' | '7' | '30' | '90';
type SortKey = 'date' | 'substance' | 'dose' | 'pain' | 'pip' | 'volume';

const emptyDraft = (zone = 'glute_dorsal'): Draft => ({
  date: todayLocalStr(),
  substance: '',
  dose: '',
  zone,
  side: 'left',
  volumeMl: 1,
  needleGauge: '23G',
  technique: 'im',
  painLevel: 0,
  pipLevel: 0,
  swelling: 0,
  redness: false,
  lump: false,
  bruise: false,
  fever: false,
  notes: '',
});

const ACCENT = '#f59e0b';
const INJECTION_DIARY_KEY = 'he_injection_diary';

interface InjectionUndoSnapshot {
  liveRaw: string | null;
  archiveRaw: string | null;
}

function readRawKey(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function snapshotInjectionStorage(): InjectionUndoSnapshot {
  return {
    liveRaw: readRawKey(INJECTION_DIARY_KEY),
    archiveRaw: readRawKey(INJECTION_DIARY_ARCHIVE_KEY),
  };
}

/** Атомарно возвращает live+архив к raw-снимку с read-back и откатом при сбое. */
function restoreInjectionSnapshot(snapshot: InjectionUndoSnapshot): boolean {
  const pairs: [string, string | null][] = [
    [INJECTION_DIARY_KEY, snapshot.liveRaw],
    [INJECTION_DIARY_ARCHIVE_KEY, snapshot.archiveRaw],
  ];
  const baseline: [string, string | null][] = pairs.map(([key]) => [key, readRawKey(key)]);
  for (const [key, raw] of pairs) {
    try {
      if (raw === null) {
        if (localStorage.getItem(key) !== null) localStorage.removeItem(key);
      } else if (localStorage.getItem(key) !== raw) {
        localStorage.setItem(key, raw);
      }
      if (localStorage.getItem(key) !== raw) throw new Error('read-back');
    } catch {
      for (const [rollbackKey, rollbackRaw] of baseline) {
        try {
          if (rollbackRaw === null) localStorage.removeItem(rollbackKey);
          else localStorage.setItem(rollbackKey, rollbackRaw);
        } catch {
          /* rollback is best-effort */
        }
      }
      return false;
    }
  }
  return true;
}

const button: React.CSSProperties = { ...btnBase(ACCENT) };
const dangerButton: React.CSSProperties = {
  ...button,
  color: '#fecaca',
  borderColor: 'rgba(239,68,68,.35)',
  background: colors.dangerDim,
};
const card: React.CSSProperties = { ...glassCard, padding: 14 };
const clamp10 = (value: number) => Math.max(0, Math.min(10, Number.isFinite(value) ? value : 0));
const escapeHtml = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char] || char,
  );
/** Открыт вложенный слой (ConfirmDialog / CardioSelectSheet / меню), который сам обработает Escape. */
const hasOpenNestedLayer = (): boolean =>
  typeof document !== 'undefined' &&
  !!document.querySelector('.train-confirm, [data-cardio="select-backdrop"], [role="menu"]');

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => {
  const locale = useLocale();
  return (
    <label style={{ display: 'block' }}>
      <span style={labelStyle}>{tr(locale, label)}</span>
      {children}
    </label>
  );
};

const Metric: React.FC<{ label: string; value: React.ReactNode; tone?: string }> = ({
  label,
  value,
  tone = colors.primary,
}) => {
  const locale = useLocale();
  return (
    <div
      className="diary-card"
      style={{
        ...card,
        minWidth: 138,
        flex: '1 1 138px',
        background: `linear-gradient(135deg, ${withAlpha(tone, '14')}, transparent 70%), rgba(28,28,32,0.72)`,
        borderLeft: `2px solid ${withAlpha(tone, '86')}`,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(360px 80px at 14% 0%, ${withAlpha(tone, '12')}, transparent 62%)`,
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          ...labelStyle,
          marginBottom: 6,
          position: 'relative',
          color: 'rgba(255,255,255,0.44)',
          fontWeight: 700,
          letterSpacing: '0.5px',
        }}
      >
        {tr(locale, label)}
      </div>
      <strong style={{ fontSize: 21, color: tone, position: 'relative', letterSpacing: '-0.3px' }}>{value}</strong>
    </div>
  );
};

const scoreTone = (value: number) => (value >= 7 ? colors.danger : value >= 4 ? colors.warning : colors.green);

const ZoneMap: React.FC<{
  entries: InjectionEntry[];
  selectedZone: string;
  onSelectZone: (zoneId: string) => void;
  missedZones?: Set<string>;
}> = ({ entries, selectedZone, onSelectZone, missedZones }) => {
  const zoneDays = useMemo(() => {
    const map = new Map<string, number>();
    for (const zone of INJECTION_ZONES) {
      const days = getDaysSinceLastInjection(zone.id, entries);
      map.set(zone.id, days ?? 999);
    }
    return map;
  }, [entries]);

  const zoneColor = (days: number) => {
    if (days >= 14)
      return {
        bg: 'rgba(239,68,68,.15)',
        bgActive: 'rgba(239,68,68,.25)',
        border: 'rgba(239,68,68,.3)',
        text: '#fca5a5',
      };
    if (days >= 7)
      return {
        bg: 'rgba(245,158,11,.12)',
        bgActive: 'rgba(245,158,11,.2)',
        border: 'rgba(245,158,11,.25)',
        text: '#fcd34d',
      };
    if (days >= 3)
      return {
        bg: 'rgba(59,130,246,.10)',
        bgActive: 'rgba(59,130,246,.18)',
        border: 'rgba(59,130,246,.2)',
        text: '#93c5fd',
      };
    return {
      bg: withAlpha(colors.primary, '1a'),
      bgActive: withAlpha(colors.primary, '2e'),
      border: withAlpha(colors.primary, '33'),
      text: colors.primary,
    };
  };

  return (
    <div style={{ ...card, marginBottom: 12 }}>
      <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 800, letterSpacing: '-0.2px' }}>Карта зон</h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {INJECTION_ZONES.map((zone) => {
          const days = zoneDays.get(zone.id) ?? 999;
          const c = zoneColor(days);
          const isSelected = selectedZone === zone.id;
          const missed = missedZones?.has(zone.id);
          return (
            <button
              key={zone.id}
              onClick={() => onSelectZone(zone.id)}
              aria-pressed={isSelected}
              style={{
                padding: '8px 14px',
                borderRadius: 12,
                cursor: 'pointer',
                fontSize: 12.5,
                fontWeight: isSelected ? 800 : 600,
                background: isSelected ? c.bgActive : c.bg,
                border: missed
                  ? `2px dashed ${isSelected ? '#fff' : '#fca5a5'}`
                  : `1px solid ${isSelected ? c.text : c.border}`,
                boxShadow: isSelected ? `0 4px 14px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.1)` : 'none',
                color: isSelected ? '#fff' : c.text,
                transition: 'all 0.15s',
                minHeight: 44,
                fontVariantNumeric: 'tabular-nums',
              }}
              title={
                missed
                  ? `Пропущена по расписанию (${zone.label}) — запланированная инъекция не внесена`
                  : days >= 999
                    ? 'Не использовалась'
                    : `Последняя: ${days} дн. назад`
              }
            >
              {zone.label}
              {missed && (
                <span style={{ marginLeft: 5, opacity: 0.9, display: 'inline-flex' }}>
                  <NativeIcon name="alertTriangle" size={11} />
                </span>
              )}
              <span style={{ marginLeft: 5, opacity: 0.7 }}>{days >= 999 ? '—' : `${days}д`}</span>
            </button>
          );
        })}
      </div>
      <div
        style={{
          display: 'flex',
          gap: 12,
          marginTop: 10,
          fontSize: 11,
          color: 'rgba(255,255,255,0.6)',
          flexWrap: 'wrap',
          lineHeight: 1.5,
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span
            style={{
              width: 12,
              height: 12,
              borderRadius: 4,
              background: withAlpha(colors.primary, '33'),
              border: `1px solid ${withAlpha(colors.primary, '4d')}`,
            }}
          />{' '}
          Свежая (&lt;3д)
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span
            style={{
              width: 12,
              height: 12,
              borderRadius: 4,
              background: 'rgba(59,130,246,.15)',
              border: '1px solid rgba(59,130,246,.25)',
            }}
          />{' '}
          3-7д
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span
            style={{
              width: 12,
              height: 12,
              borderRadius: 4,
              background: 'rgba(245,158,11,.15)',
              border: '1px solid rgba(245,158,11,.3)',
            }}
          />{' '}
          7-14д
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span
            style={{
              width: 12,
              height: 12,
              borderRadius: 4,
              background: 'rgba(239,68,68,.15)',
              border: '1px solid rgba(239,68,68,.3)',
            }}
          />{' '}
          ≥14д
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 12, height: 12, borderRadius: 4, border: '2px dashed #fca5a5' }} /> пропущена по
          расписанию
        </span>
      </div>
    </div>
  );
};

const InjectionEditor: React.FC<{
  open: boolean;
  initial: Draft;
  suggestedZone: string;
  editing: boolean;
  onClose: () => void;
  onSave: (draft: Draft) => boolean | void;
  onSaveMore?: (draft: Draft) => boolean | void;
}> = ({ open, initial, suggestedZone, editing, onClose, onSave, onSaveMore }) => {
  const locale = useLocale();
  const L = (ru: string) => tr(locale, ru);
  const { confirm } = useConfirmDialog();
  const [draft, setDraft] = useState<Draft>(initial);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (open) setDraft(initial);
  }, [open, initial]);

  // Редактор инъекции — модальный диалог: scroll-lock, Escape, фокус на первом поле и возврат фокуса.
  useEffect(() => {
    if (!open) return;
    const prevFocus = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const prevOverflow = typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Вложенный ConfirmDialog/CardioSelectSheet закрывается своим обработчиком.
      if (hasOpenNestedLayer()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onCloseRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    const firstField = dialogRef.current?.querySelector<HTMLElement>('input:not([disabled]), textarea:not([disabled])');
    try {
      (firstField ?? dialogRef.current)?.focus?.();
    } catch {
      /* focus is best-effort */
    }
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (typeof document !== 'undefined') document.body.style.overflow = prevOverflow;
      try {
        if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch {
        /* focus return is best-effort */
      }
    };
  }, [open]);

  if (!open) return null;
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };
  const setNumber = (key: 'volumeMl' | 'painLevel' | 'pipLevel' | 'swelling', value: string) => {
    set(key, key === 'volumeMl' ? Math.max(0, Number(value) || 0) : clamp10(Number(value)));
  };
  const clean = (value: Draft): Draft => ({
    ...value,
    substance: value.substance.trim(),
    dose: value.dose.trim(),
    notes: value.notes?.trim() || undefined,
  });
  const advice = getZoneTechniqueAdvice(draft.zone);
  const overVolume = advice ? draft.volumeMl > advice.maxVolumeMl : false;
  const waterConflict =
    advice?.solutionType === 'водный' && (draft.technique === 'im' || draft.technique === 'subq_oil');
  const valid = () => !!draft.date && !!draft.substance.trim() && !!draft.dose.trim() && !overVolume;
  const confirmIfWaterConflict = async (): Promise<boolean> => {
    if (!waterConflict) return true;
    return confirm({
      title: 'Зона только для водных растворов',
      message: `Зона «${advice ? zoneLabel(draft.zone) : draft.zone}» — только водные растворы. Масляный в/м не рекомендуется. Всё равно сохранить?`,
      confirmLabel: 'Сохранить',
      danger: true,
    });
  };
  const save = async () => {
    if (!valid()) return;
    if (!(await confirmIfWaterConflict())) return;
    onSave(clean(draft));
  };
  const saveAndMore = async () => {
    if (!valid() || !onSaveMore) return;
    if (!(await confirmIfWaterConflict())) return;
    if (onSaveMore(clean(draft)) === false) return;
    setDraft((current) => ({
      ...current,
      painLevel: 0,
      pipLevel: 0,
      swelling: 0,
      redness: false,
      lump: false,
      bruise: false,
      fever: false,
      notes: '',
    }));
  };
  const compatIssues = getZoneCompatibilityIssues(draft.zone, draft.technique, draft.volumeMl);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2200,
        background: 'rgba(0,0,0,.76)',
        display: 'flex',
        overflowY: 'auto',
        padding: 14,
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={editing ? L('Редактировать инъекцию') : L('Новая инъекция')}
        tabIndex={-1}
        style={{
          ...card,
          width: 'min(760px, 100%)',
          maxHeight: 'calc(100vh - 28px)',
          overflowY: 'auto',
          margin: 'auto',
          background: '#202024',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 19 }}>{editing ? L('Редактировать инъекцию') : L('Новая инъекция')}</h2>
          <button style={button} onClick={onClose} aria-label={L('Закрыть')}>
            ✕
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
          <Field label="Дата">
            <input type="date" value={draft.date} onChange={(e) => set('date', e.target.value)} style={inputStyle} />
          </Field>
          <Field label="Препарат">
            <input
              value={draft.substance}
              onChange={(e) => set('substance', e.target.value)}
              placeholder={pick(locale, 'Тестостерон энантат', 'Testosterone enanthate')}
              style={inputStyle}
            />
          </Field>
          <Field label="Доза">
            <input
              value={draft.dose}
              onChange={(e) => set('dose', e.target.value)}
              placeholder="250 мг / 1 мл / 100 IU"
              style={inputStyle}
            />
          </Field>
          <Field label="Зона">
            <CardioSelectSheet
              ariaLabel="Зона инъекции"
              value={draft.zone}
              onChange={(v) => set('zone', v)}
              options={INJECTION_ZONES.map((zone) => ({ value: zone.id, label: zone.label }))}
              width={220}
            />
            {draft.zone === suggestedZone && (
              <small style={{ color: colors.green }}>
                {pick(locale, '✓ рекомендована ротацией', '✓ recommended by rotation')}
              </small>
            )}
            {(() => {
              const advice = getZoneTechniqueAdvice(draft.zone);
              if (!advice) return null;
              const over = draft.volumeMl > advice.maxVolumeMl;
              return (
                <small style={{ display: 'block', marginTop: 3, color: over ? '#fca5a5' : colors.textMuted }}>
                  <NativeIcon name={over ? 'alertTriangle' : 'info'} size={12} />{' '}
                  {pick(
                    locale,
                    `Макс. объём зоны: ${advice.maxVolumeMl} мл · игла ${advice.needleGauge} × ${advice.needleLength} · ${advice.angle}`,
                    `Zone max volume: ${advice.maxVolumeMl} ml · needle ${advice.needleGauge} × ${advice.needleLength} · ${advice.angle}`,
                  )}
                </small>
              );
            })()}
          </Field>
          <Field label="Сторона">
            <CardioSelectSheet
              ariaLabel="Сторона инъекции"
              value={draft.side}
              onChange={(v) => set('side', v as Draft['side'])}
              options={[
                { value: 'left', label: L('Левая') },
                { value: 'right', label: L('Правая') },
              ]}
              width={160}
            />
          </Field>
          <Field label="Объём, мл">
            <input
              type="number"
              min="0"
              step="0.1"
              value={draft.volumeMl}
              onChange={(e) => setNumber('volumeMl', e.target.value)}
              style={inputStyle}
            />
          </Field>
          <Field label="Игла">
            <CardioSelectSheet
              ariaLabel="Игла"
              value={draft.needleGauge}
              onChange={(v) => set('needleGauge', v)}
              options={NEEDLE_GAUGES.map((gauge) => ({ value: gauge, label: gauge }))}
              width={120}
            />
          </Field>
          <Field label="Техника">
            <CardioSelectSheet
              ariaLabel="Техника инъекции"
              value={draft.technique}
              onChange={(v) => set('technique', v)}
              options={TECHNIQUES.map((technique) => ({ value: technique.id, label: technique.label }))}
              width={220}
            />
          </Field>
          <Field label="Боль при введении, 0–10">
            <input
              type="number"
              min="0"
              max="10"
              value={draft.painLevel}
              onChange={(e) => setNumber('painLevel', e.target.value)}
              style={inputStyle}
            />
          </Field>
          <Field label="PIP после инъекции, 0–10">
            <input
              type="number"
              min="0"
              max="10"
              value={draft.pipLevel}
              onChange={(e) => setNumber('pipLevel', e.target.value)}
              style={inputStyle}
            />
          </Field>
          <Field label="Отёк, 0–10">
            <input
              type="number"
              min="0"
              max="10"
              value={draft.swelling}
              onChange={(e) => setNumber('swelling', e.target.value)}
              style={inputStyle}
            />
          </Field>
        </div>
        <div
          role="group"
          aria-label={L('Реакции после инъекции')}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '14px 0' }}
        >
          {(
            [
              ['redness', 'Покраснение'],
              ['lump', 'Уплотнение'],
              ['bruise', 'Гематома'],
              ['fever', 'Температура'],
            ] as const
          ).map(([key, text]) => (
            <BoolChip key={key} checked={!!draft[key]} onChange={(v) => set(key, v)} label={L(text)} color={ACCENT} />
          ))}
        </div>
        {compatIssues.length > 0 && (
          <div
            role="status"
            style={{
              margin: '0 0 12px',
              padding: '11px 14px',
              borderRadius: 14,
              fontSize: 12.5,
              lineHeight: 1.5,
              color: '#fde68a',
              background: 'linear-gradient(135deg, rgba(245,158,11,0.14), rgba(245,158,11,0.05))',
              border: '1px solid rgba(245,158,11,0.32)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
            }}
          >
            {compatIssues.slice(0, 2).map((issue) => (
              <div key={issue}>{issue}</div>
            ))}
          </div>
        )}
        <Field label="Заметки">
          <textarea
            value={draft.notes || ''}
            onChange={(e) => set('notes', e.target.value)}
            rows={3}
            style={{ ...inputStyle, resize: 'vertical' }}
            placeholder={L('Реакция, техника, самочувствие, ротация...')}
          />
        </Field>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
          <button style={button} onClick={onClose}>
            {L('Отмена')}
          </button>
          {onSaveMore && (
            <button
              style={{
                ...button,
                background: colors.primaryDim,
                color: colors.primary,
                opacity: overVolume ? 0.45 : 1,
              }}
              onClick={() => void saveAndMore()}
              disabled={!draft.date || !draft.substance.trim() || !draft.dose.trim() || overVolume}
              title={
                overVolume
                  ? pick(
                      locale,
                      `Объём превышает максимум ${advice?.maxVolumeMl} мл для зоны`,
                      `Volume exceeds the zone maximum of ${advice?.maxVolumeMl} ml`,
                    )
                  : undefined
              }
            >
              {L('Сохранить и ещё')}
            </button>
          )}
          <button
            style={{
              ...button,
              background: colors.primary,
              color: '#07130e',
              fontWeight: 800,
              opacity: overVolume ? 0.45 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              justifyContent: 'center',
            }}
            onClick={() => void save()}
            disabled={!draft.date || !draft.substance.trim() || !draft.dose.trim() || overVolume}
            title={
              overVolume
                ? pick(
                    locale,
                    `Объём превышает максимум ${advice?.maxVolumeMl} мл для зоны — уменьшите объём`,
                    `Volume exceeds the zone maximum of ${advice?.maxVolumeMl} ml — reduce the volume`,
                  )
                : undefined
            }
          >
            <NativeIcon name="check" size={13} /> {L('Сохранить')}
          </button>
        </div>
      </div>
    </div>
  );
};

const ScheduleItemEditor: React.FC<{
  initial?: InjectionScheduleItem;
  onClose: () => void;
  onSave: (item: InjectionScheduleItem) => void;
}> = ({ initial, onClose, onSave }) => {
  const locale = useLocale();
  const L = (ru: string) => tr(locale, ru);
  const [item, setItem] = useState<InjectionScheduleItem>(() =>
    initial
      ? { ...initial }
      : {
          id: '',
          substance: '',
          dose: '',
          daysOfWeek: [],
          zone: 'glute_dorsal',
          side: 'left',
          technique: 'im',
          needleGauge: '23G',
          volumeMl: 1,
          active: true,
        },
  );
  const toggleDay = (day: number) => {
    setItem((current) => ({
      ...current,
      daysOfWeek: current.daysOfWeek.includes(day)
        ? current.daysOfWeek.filter((d) => d !== day)
        : [...current.daysOfWeek, day].sort((a, b) => a - b),
    }));
  };
  const valid = () => !!item.substance.trim() && !!item.dose.trim() && item.daysOfWeek.length > 0;
  return (
    <div style={{ ...card, marginBottom: 12, borderColor: 'rgba(245,158,11,.4)' }}>
      <div
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 10 }}
      >
        <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800, letterSpacing: '-0.2px' }}>
          {initial ? L('Редактировать пункт расписания') : L('Новый пункт расписания')}
        </h3>
        <button
          style={{ ...button, minHeight: 44, minWidth: 44, padding: '6px 10px' }}
          onClick={onClose}
          aria-label={L('Закрыть редактор расписания')}
        >
          ✕
        </button>
      </div>
      <div
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 8, marginBottom: 8 }}
      >
        <Field label="Препарат">
          <input
            value={item.substance}
            onChange={(e) => setItem((c) => ({ ...c, substance: e.target.value }))}
            placeholder="Тестостерон энантат"
            style={inputStyle}
          />
        </Field>
        <Field label="Доза">
          <input
            value={item.dose}
            onChange={(e) => setItem((c) => ({ ...c, dose: e.target.value }))}
            placeholder="250 мг"
            style={inputStyle}
          />
        </Field>
        <Field label="Зона">
          <CardioSelectSheet
            ariaLabel="Зона в расписании"
            value={item.zone || 'glute_dorsal'}
            onChange={(v) => setItem((c) => ({ ...c, zone: v }))}
            options={INJECTION_ZONES.map((z) => ({ value: z.id, label: z.label }))}
            width={220}
          />
        </Field>
        <Field label="Техника">
          <CardioSelectSheet
            ariaLabel="Техника в расписании"
            value={item.technique || 'im'}
            onChange={(v) => setItem((c) => ({ ...c, technique: v }))}
            options={TECHNIQUES.map((t) => ({ value: t.id, label: t.label }))}
            width={220}
          />
        </Field>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        <span style={{ fontSize: 12, color: colors.textMuted }}>{L('Дни недели:')}</span>
        {SCHEDULE_WEEKDAYS.map((label, day) => {
          const on = item.daysOfWeek.includes(day);
          return (
            <button
              key={label}
              type="button"
              onClick={() => toggleDay(day)}
              style={{
                minHeight: 44,
                minWidth: 44,
                borderRadius: 10,
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 700,
                border: `1px solid ${on ? 'rgba(245,158,11,.55)' : colors.border}`,
                background: on ? 'rgba(245,158,11,.18)' : 'rgba(255,255,255,.03)',
                color: on ? '#fbbf24' : colors.textMuted,
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button style={button} onClick={onClose}>
          {L('Отмена')}
        </button>
        <button
          style={{
            ...button,
            background: colors.primary,
            color: '#07130e',
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            justifyContent: 'center',
          }}
          onClick={() => valid() && onSave(item)}
          disabled={!valid()}
        >
          <NativeIcon name="check" size={13} /> {L('Сохранить')}
        </button>
      </div>
    </div>
  );
};

const InjectionDiaryInner: React.FC<DiaryWindowProps> = ({ open, onClose, onDataChange }) => {
  const locale = useLocale();
  const L = (ru: string) => tr(locale, ru);
  const { confirm } = useConfirmDialog();
  const [entries, setEntries] = useState<InjectionEntry[]>([]);
  const [mode, setMode] = useState<ViewMode>('journal');
  const [editor, setEditor] = useState<{ open: boolean; entry?: InjectionEntry }>({ open: false });
  const [repeatDraft, setRepeatDraft] = useState<Draft | null>(null);
  const [selectedZone, setSelectedZone] = useState<string>('glute_dorsal');
  const [undoSnapshot, setUndoSnapshot] = useState<InjectionUndoSnapshot | null>(null);
  const [showArchive, setShowArchive] = useState(false);
  const [range, setRange] = useState<Range>('all');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDesc, setSortDesc] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [chartMetric, setChartMetric] = useState<'pain' | 'pip'>('pain');
  const [trendDays, setTrendDays] = useState(7);
  const [doseRangeDays, setDoseRangeDays] = useState(7);
  const [schedule, setSchedule] = useState<InjectionScheduleItem[]>([]);
  const [scheduleEditor, setScheduleEditor] = useState<{ open: boolean; item?: InjectionScheduleItem }>({
    open: false,
  });
  const [adviceSubstance, setAdviceSubstance] = useState('');
  const chartRef = useRef<SVGSVGElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const archivePanelRef = useRef<HTMLElement | null>(null);
  const prevArchiveOpenRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const editorOpenRef = useRef(false);
  editorOpenRef.current = editor.open;
  const scheduleEditorOpenRef = useRef(false);
  scheduleEditorOpenRef.current = scheduleEditor.open;
  const archiveOpenRef = useRef(false);
  archiveOpenRef.current = showArchive;

  // Окно дневника — модальный диалог: scroll-lock, Escape, фокус на «Назад» и возврат фокуса.
  useEffect(() => {
    if (!open) return;
    const prevFocus = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const prevOverflow = typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') document.body.style.overflow = 'hidden';
    const focusablesIn = (container: HTMLElement | null): HTMLElement[] => {
      if (!container) return [];
      return Array.from(
        container.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (el) =>
          !el.hasAttribute('disabled') &&
          el.getAttribute('aria-hidden') !== 'true' &&
          el.getAttribute('tabindex') !== '-1' &&
          !(el instanceof HTMLInputElement && el.type === 'hidden') &&
          !el.closest('[aria-hidden="true"]'),
      );
    };
    const trapTab = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const root = rootRef.current;
      if (!root) return;
      const nested = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.train-confirm, [data-cardio="select-backdrop"], [role="menu"], [role="dialog"][aria-modal="true"]',
        ),
      ).filter((el) => el !== root && !el.contains(root));
      const container = nested.length ? nested[nested.length - 1] : root;
      const items = focusablesIn(container);
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = Boolean(active && container.contains(active));
      if (e.shiftKey) {
        if (!inside || active === first || active === container) {
          e.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last || active === container) {
        e.preventDefault();
        first.focus();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        trapTab(e);
        return;
      }
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Верхний вложенный слой (ConfirmDialog/CardioSelectSheet/меню) закрывается своим обработчиком.
      if (hasOpenNestedLayer()) return;
      if (editorOpenRef.current) return; // редактор инъекции ловит Escape в capture
      if (scheduleEditorOpenRef.current) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setScheduleEditor({ open: false });
        return;
      }
      if (archiveOpenRef.current) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setShowArchive(false);
        return;
      }
      e.preventDefault();
      onCloseRef.current?.();
    };
    window.addEventListener('keydown', onKey, true);
    const closeBtn = rootRef.current?.querySelector<HTMLElement>('[data-diary-close]');
    try {
      (closeBtn ?? rootRef.current)?.focus?.();
    } catch {
      /* focus is best-effort */
    }
    return () => {
      window.removeEventListener('keydown', onKey, true);
      const restoreOverflow = () => {
        if (typeof document !== 'undefined' && !document.querySelector('.injection-window')) {
          document.body.style.overflow = prevOverflow;
        }
      };
      restoreOverflow();
      // Вложенная модалка могла синхронно вернуть 'hidden' после нашей очистки.
      Promise.resolve().then(restoreOverflow);
      try {
        if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch {
        /* focus return is best-effort */
      }
    };
  }, [open]);

  // АПК: системная «назад» закрывает верхний слой (редактор/расписание/архив), а не дневник.
  useAndroidBackHandler(open && editor.open, () => {
    setEditor({ open: false });
    setRepeatDraft(null);
  });
  useAndroidBackHandler(open && scheduleEditor.open, () => setScheduleEditor({ open: false }));
  useAndroidBackHandler(open && showArchive && !editor.open && !scheduleEditor.open, () => setShowArchive(false));

  // Панель архива: фокус и подскролл при открытии, возврат фокуса на «••• Ещё» при закрытии.
  useEffect(() => {
    if (!open) {
      prevArchiveOpenRef.current = false;
      return;
    }
    if (showArchive) {
      const panel = archivePanelRef.current;
      if (panel) {
        try {
          panel.focus();
        } catch {
          /* focus is best-effort */
        }
        try {
          panel.scrollIntoView?.({ block: 'nearest' });
        } catch {
          /* scroll is best-effort */
        }
      }
    } else if (prevArchiveOpenRef.current) {
      try {
        rootRef.current?.querySelector<HTMLElement>('button[aria-label="••• Ещё"]')?.focus();
      } catch {
        /* focus return is best-effort */
      }
    }
    prevArchiveOpenRef.current = showArchive;
  }, [showArchive, open]);

  const today = todayLocalStr();

  useEffect(() => {
    if (!open) return;
    const migrated = migrateAllLegacyEntries();
    setEntries(migrated.length ? migrated : getInjectionDiary());
    setPage(1);
    setMode('journal');
    setSchedule(getInjectionSchedule());
    setScheduleEditor({ open: false });
    setShowArchive(false);
  }, [open]);

  const stats = useMemo(() => computeInjectionStats(entries), [entries]);
  const anomalies = useMemo(() => detectInjectionAnomalies(entries), [entries]);
  const rotations = useMemo(() => getRotationWarnings(entries), [entries]);
  const frequency = useMemo(() => getWeeklyFrequency(entries, 6), [entries]);
  const summary = useMemo(() => getInjectionDiarySummary(30), [entries]);
  const risk = useMemo(() => getInjectionDiaryForRiskEngine(), [entries]);
  const pharma = useMemo(() => getInjectionDiaryForPharma(), [entries]);
  const suggestedZone = useMemo(() => getSuggestedZone(entries), [entries]);
  const chartData = useMemo(() => [...entries].sort((a, b) => a.date.localeCompare(b.date)), [entries]);
  // Архив (записи сверх лимита 365) читаем безопасно, показываем панель и включаем в экспорт.
  const archiveEntries = useMemo(() => getInjectionDiaryArchived(), [entries, showArchive, open]);
  const exportEntries = useMemo(
    () => [
      ...entries.map((entry) => ({ entry, archived: false })),
      ...archiveEntries.map((entry) => ({ entry, archived: true })),
    ],
    [entries, archiveEntries],
  );
  const trend = useMemo(() => getInjectionTrend(entries, trendDays), [entries, trendDays]);
  const zoneTechniqueMatrix = useMemo(() => getZoneTechniqueMatrix(entries), [entries]);
  const repeatLast = useMemo(() => getLastInjection(entries), [entries]);
  const zoneAdvice = useMemo(() => getZoneTechniqueAdvice(selectedZone), [selectedZone]);
  const uniqueSubstances = useMemo(
    () => [...new Set(entries.map((e) => e.substance.trim()).filter(Boolean))],
    [entries],
  );
  useEffect(() => {
    if (!adviceSubstance && uniqueSubstances.length) setAdviceSubstance(uniqueSubstances[0]);
  }, [uniqueSubstances, adviceSubstance]);
  const substanceAdvice = useMemo(() => {
    const substance = adviceSubstance || repeatLast?.substance || '';
    if (!substance) return null;
    return getSubstanceInjectionAdvice(substance);
  }, [adviceSubstance, repeatLast]);
  const doseSummary = useMemo(() => getDoseSummary(entries, doseRangeDays), [entries, doseRangeDays]);
  const dueToday = useMemo(() => getDueToday(schedule), [schedule]);
  const missed = useMemo(() => getMissedInjections(entries, schedule), [entries, schedule]);
  const missedZones = useMemo(
    () => new Set(missed.filter((m) => m.item.zone).map((m) => m.item.zone as string)),
    [missed],
  );
  const adherence = useMemo(() => computeScheduleAdherence(entries, schedule), [entries, schedule]);

  const visible = useMemo(() => {
    const cutoff = range === 'all' ? '' : localIsoDateOffset(-Number(range));
    const search = query.trim().toLowerCase();
    return entries
      .filter(
        (entry) =>
          (!cutoff || entry.date >= cutoff) &&
          (!search ||
            [
              entry.date,
              entry.substance,
              entry.dose,
              zoneLabel(entry.zone),
              techniqueLabel(entry.technique),
              entry.notes || '',
            ].some((value) => value.toLowerCase().includes(search))),
      )
      .sort((a, b) => {
        const value = (entry: InjectionEntry): string | number =>
          sortKey === 'date'
            ? entry.date
            : sortKey === 'substance'
              ? entry.substance
              : sortKey === 'dose'
                ? parseDose(entry.dose)?.value || 0
                : sortKey === 'pain'
                  ? entry.painLevel
                  : sortKey === 'pip'
                    ? entry.pipLevel
                    : entry.volumeMl;
        const av = value(a);
        const bv = value(b);
        return (av < bv ? -1 : av > bv ? 1 : 0) * (sortDesc ? -1 : 1);
      });
  }, [entries, range, query, sortKey, sortDesc]);
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const current = visible.slice((page - 1) * pageSize, page * pageSize);

  useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);

  const toastSaveFailed = () =>
    toastStore.error('Не удалось сохранить дневник инъекций: недостаточно места на устройстве');
  /** Применяет только уже подтверждённую запись (state/undo не трогаем до неё).
   *  snapshot — raw-снимок live+архива, снятый ДО любой мутации (add/update/delete/clear). */
  const commit = (next: InjectionEntry[], snapshot: InjectionUndoSnapshot) => {
    setEntries(next);
    setUndoSnapshot(snapshot);
    onDataChange?.();
  };
  const save = (draft: Draft, id?: string): boolean => {
    const snapshot = snapshotInjectionStorage();
    const next = id ? updateInjectionChecked(id, draft) : addInjectionChecked(draft);
    if (!next) {
      toastSaveFailed();
      return false;
    }
    commit(next, snapshot);
    toastStore.success(id ? 'Инъекция обновлена' : 'Инъекция записана');
    return true;
  };
  const remove = (entry: InjectionEntry) => {
    void confirm({
      title: 'Удалить запись инъекции?',
      message: `Удалить запись от ${entry.date}?`,
      confirmLabel: 'Удалить',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      const snapshot = snapshotInjectionStorage();
      const next = deleteInjectionChecked(entry.id);
      if (!next) {
        toastSaveFailed();
        return;
      }
      commit(next, snapshot);
      toastStore.success('Запись удалена');
    });
  };
  const clear = () => {
    if (!entries.length && !getInjectionDiaryArchived().length) {
      toastStore.info('Дневник уже пуст');
      return;
    }
    void confirm({
      title: 'Удалить весь журнал инъекций?',
      message: 'Все записи инъекций и архив будут удалены. Действие можно отменить кнопкой «↩».',
      confirmLabel: 'Удалить',
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      const snapshot = snapshotInjectionStorage();
      const next = clearInjectionDiaryChecked();
      if (!next) {
        toastSaveFailed();
        return;
      }
      commit(next, snapshot);
      toastStore.success('Журнал очищен (можно отменить)');
    });
  };
  const restore = () => {
    if (!undoSnapshot) return;
    if (!restoreInjectionSnapshot(undoSnapshot)) {
      toastStore.error('Не удалось отменить изменение: недостаточно места на устройстве');
      return;
    }
    setEntries(getInjectionDiary());
    setUndoSnapshot(null);
    onDataChange?.();
    toastStore.info('↩ Изменение отменено');
  };

  const exportCsv = () => {
    const head = [
      'Дата',
      'Препарат',
      'Доза',
      'Зона',
      'Сторона',
      'Объём мл',
      'Игла',
      'Техника',
      'Боль',
      'PIP',
      'Отёк',
      'Покраснение',
      'Уплотнение',
      'Гематома',
      'Температура',
      'Заметки',
      'Архив',
    ];
    // Единый CSV-слой: RFC 4180 + защита от формульной инъекции (= + - @).
    const body = exportEntries.map(({ entry, archived }) => [
      entry.date,
      entry.substance,
      entry.dose ?? '',
      zoneLabel(entry.zone),
      entry.side ?? '',
      entry.volumeMl ?? '',
      entry.needleGauge ?? '',
      techniqueLabel(entry.technique ?? ''),
      entry.painLevel ?? '',
      entry.pipLevel ?? '',
      entry.swelling ?? '',
      entry.redness ? 'да' : '',
      entry.lump ? 'да' : '',
      entry.bruise ? 'да' : '',
      entry.fever ? 'да' : '',
      entry.notes || '',
      archived ? 'да' : 'нет',
    ]);
    const csv = buildCsv([head, ...body]);
    // АПК: <a download> в WebView не сохраняет — Documents + Share (BOM добавит хелпер).
    void import('../../../../../core/apk-share')
      .then(({ saveTextFileApk }) =>
        saveTextFileApk(`injection-diary-${todayLocalStr()}.csv`, csv, 'text/csv;charset=utf-8'),
      )
      .then((r) => {
        if (r === 'failed') toastStore.error('CSV не сохранён');
        else toastStore.success('CSV сохранён');
      })
      .catch(() => toastStore.error('CSV не сохранён'));
  };
  const print = () => {
    const liveCount = entries.length;
    const archiveCount = archiveEntries.length;
    const totalCount = liveCount + archiveCount;
    const archiveNote =
      archiveCount > 0
        ? `<p>В таблицу включены записи архива инъекций: ${archiveCount} (старше лимита ${INJECTION_DIARY_CAP}).</p>`
        : '';
    const html = `<html><head><title>Дневник инъекций</title><style>body{font:12px Arial;color:#111}table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:5px}h1{color:#111}</style></head><body><h1>Дневник инъекций</h1><p>Живых (live): ${liveCount}; в архиве: ${archiveCount}; всего: ${totalCount}; средняя боль: ${stats.avgPain ?? '—'}; PIP: ${stats.avgPip ?? '—'}</p>${archiveNote}<table><tr><th>Дата</th><th>Препарат</th><th>Доза</th><th>Зона</th><th>PIP</th><th>Боль</th><th>Осложнения</th><th>Архив</th></tr>${exportEntries.map(({ entry, archived }) => `<tr><td>${escapeHtml(entry.date)}</td><td>${escapeHtml(entry.substance)}</td><td>${escapeHtml(entry.dose ?? '')}</td><td>${escapeHtml(zoneLabel(entry.zone))}</td><td>${entry.pipLevel ?? '—'}/10</td><td>${entry.painLevel ?? '—'}/10</td><td>${escapeHtml([entry.redness && 'краснота', entry.lump && 'уплотнение', entry.bruise && 'гематома', entry.fever && 'температура'].filter(Boolean).join(', ') || '—')}</td><td>${archived ? 'да' : 'нет'}</td></tr>`).join('')}</table></body></html>`;
    // АПК: window.open().print() заблокирован в WebView — html в файл + Share.
    void import('../../../../../core/apk-share')
      .then(({ printHtmlApk }) => printHtmlApk(html, `injection-diary-${todayLocalStr()}.html`))
      .then((r) => {
        if (r === 'failed') toastStore.error('Печать недоступна');
        else if (isNativeApp()) toastStore.success('HTML-отчёт сохранён');
        else toastStore.success('Отчёт открыт для печати');
      })
      .catch(() => toastStore.error('Печать недоступна'));
  };
  const exportChart = (png = false) => {
    const svg = chartRef.current;
    if (!svg) return;
    const data = new XMLSerializer().serializeToString(svg);
    // АПК: <a download> в WebView не сохраняет — через общий слой выдачи.
    if (!png) {
      void import('../../../../../core/apk-share')
        .then(({ saveTextFileApk }) =>
          saveTextFileApk(`injection-pain-${todayLocalStr()}.svg`, data, 'image/svg+xml;charset=utf-8'),
        )
        .then((r) => {
          if (r === 'failed') toastStore.error('График SVG не сохранён');
          else toastStore.success('График SVG сохранён');
        })
        .catch(() => toastStore.error('График SVG не сохранён'));
      return;
    }
    const url = URL.createObjectURL(new Blob([data], { type: 'image/svg+xml' }));
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 230;
      canvas.getContext('2d')?.drawImage(image, 0, 0);
      URL.revokeObjectURL(url);
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) return;
        void import('../../../../../core/apk-share')
          .then(({ saveBlobApk }) => saveBlobApk(`injection-pain-${todayLocalStr()}.png`, pngBlob))
          .then((r) => {
            if (r === 'failed') toastStore.error('График PNG не сохранён');
            else toastStore.success('График PNG сохранён');
          })
          .catch(() => toastStore.error('График PNG не сохранён'));
      }, 'image/png');
    };
    image.onerror = () => URL.revokeObjectURL(url);
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(data)}`;
  };

  if (!open) return null;
  const chartMax = 10;
  return (
    <div
      ref={rootRef}
      className="injection-window diary-scrollbar"
      role="dialog"
      aria-modal="true"
      aria-label={L('Дневник инъекций')}
      tabIndex={-1}
      style={{
        ...diaryDarkTokens,
        position: 'fixed',
        inset: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 2000,
        background: 'var(--surface-canvas, #090b0f)',
        color: colors.text,
        overflowY: 'auto',
        overflowX: 'hidden',
        WebkitOverflowScrolling: 'touch',
        overscrollBehavior: 'contain',
      }}
    >
      <style>{`
        .injection-window button { font-family: inherit; }
        .injection-window::-webkit-scrollbar { width: 10px; height: 10px; }
        .injection-window::-webkit-scrollbar-track { background: transparent; }
        .injection-window::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 999px; border: 2px solid transparent; background-clip: content-box; }
        .injection-window::-webkit-scrollbar-thumb:hover { background: rgba(245,158,11,0.38); background-clip: content-box; }
        .diary-card { transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease; }
        .diary-card:hover { transform: translateY(-1px); box-shadow: 0 12px 32px rgba(0,0,0,0.32), inset 0 1px 0 rgba(255,255,255,0.06); }
        @media (hover: none) and (pointer: coarse) {
          .injection-window button { min-height: 44px; }
          .injection-window input, .injection-window textarea, .injection-window select { font-size: 16px; }
        }
      `}</style>
      <DiaryHeader
        accent={ACCENT}
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <NativeIcon name="syringe" size={18} /> {L('Инъекции')}
          </span>
        }
        count={entries.length}
        onClose={onClose}
        onAdd={() => setEditor({ open: true })}
        addLabel="＋ Добавить"
        onToday={
          repeatLast
            ? () => {
                const last = entries[entries.length - 1];
                setRepeatDraft({
                  date: todayLocalStr(),
                  substance: last.substance,
                  dose: last.dose,
                  zone: last.zone,
                  side: last.side,
                  volumeMl: last.volumeMl,
                  needleGauge: last.needleGauge,
                  technique: last.technique,
                  painLevel: 0,
                  pipLevel: 0,
                  swelling: 0,
                  redness: false,
                  lump: false,
                  bruise: false,
                  notes: '',
                });
                setEditor({ open: true });
              }
            : undefined
        }
        todayLabel="↻ Повторить"
        undoActive={!!undoSnapshot}
        onUndo={restore}
        exportActions={[
          { label: 'CSV-файл', onClick: exportCsv },
          { label: isNativeApp() ? 'Печать / HTML' : 'Печать / PDF', onClick: print },
          { label: 'График SVG', onClick: exportChart },
          { label: 'График PNG', onClick: () => exportChart(true) },
          { label: 'Архив', onClick: () => setShowArchive((v) => !v), expanded: showArchive },
          { label: 'Очистить дневник', onClick: clear, danger: true },
        ]}
      />
      <main style={{ ...pageMain, maxWidth: 1180, paddingBottom: 72 }}>
        {showArchive && (
          <section
            ref={archivePanelRef}
            id="injection-archive-panel"
            aria-label={L('Архив инъекций')}
            data-injection-archive-count={archiveEntries.length}
            tabIndex={-1}
            style={{ ...card, marginBottom: 12, borderColor: 'rgba(245,158,11,.35)' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800, letterSpacing: '-0.2px' }}>
                {pick(locale, 'Архив инъекций', 'Injection archive')}
              </h3>
              <span style={{ fontSize: 12, color: colors.textMuted }}>
                {pick(
                  locale,
                  `В архиве: ${archiveEntries.length} ${ruCount(archiveEntries.length, RU_ENTRIES)} (старше лимита ${INJECTION_DIARY_CAP})`,
                  `In archive: ${archiveEntries.length} (older than limit ${INJECTION_DIARY_CAP})`,
                )}
              </span>
              <div style={{ flex: 1, minWidth: 8 }} />
              <button
                type="button"
                style={{ ...button, minHeight: 44, minWidth: 44, padding: '8px 12px' }}
                onClick={() => setShowArchive(false)}
                aria-label={L('Закрыть архив инъекций')}
              >
                {L('✕ Закрыть')}
              </button>
            </div>
            {archiveEntries.length === 0 ? (
              <div
                role="status"
                data-archive="empty"
                style={{ color: colors.textMuted, fontSize: 12.5, lineHeight: 1.5 }}
              >
                {pick(
                  locale,
                  `Архив пуст — записи старше ${INJECTION_DIARY_CAP} инъекций появятся здесь`,
                  `Archive is empty — entries older than ${INJECTION_DIARY_CAP} injections will appear here`,
                )}
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table
                  aria-label={L('Записи архива инъекций')}
                  style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}
                >
                  <thead>
                    <tr>
                      {['Дата', 'Препарат', 'Доза', 'Зона', 'Заметки'].map((title) => (
                        <th
                          key={title}
                          style={{
                            textAlign: 'left',
                            padding: 8,
                            color: colors.textMuted,
                            borderBottom: `1px solid ${colors.border}`,
                          }}
                        >
                          {L(title)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...archiveEntries].reverse().map((entry, index) => (
                      <tr key={entry.id || `${entry.date}-${entry.substance}-${index}`}>
                        <td data-label="Дата" style={{ padding: 8, whiteSpace: 'nowrap' }}>
                          {locale === 'en' ? formatProfileDate(entry.date, 'en') || entry.date : entry.date}
                        </td>
                        <td data-label="Препарат" style={{ padding: 8 }}>
                          {entry.substance}
                        </td>
                        <td data-label="Доза" style={{ padding: 8 }}>
                          {entry.dose || '—'}
                        </td>
                        <td data-label="Зона" style={{ padding: 8 }}>
                          {zoneLabel(entry.zone)}
                        </td>
                        <td data-label="Заметки" style={{ padding: 8 }}>
                          {entry.notes || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
        <div style={{ display: 'flex', gap: 7, marginBottom: 12, flexWrap: 'wrap' }}>
          {(['journal', 'stats', 'chart', 'schedule'] as ViewMode[]).map((value) => (
            <button
              key={value}
              style={mode === value ? chipActive(ACCENT) : chip(ACCENT)}
              onClick={() => setMode(value)}
            >
              {value === 'journal'
                ? L('Журнал')
                : value === 'stats'
                  ? L('Статистика')
                  : value === 'chart'
                    ? L('График боли / PIP')
                    : L('Расписание')}
            </button>
          ))}
        </div>
        {anomalies.length > 0 && (
          <div
            style={{
              ...card,
              marginBottom: 12,
              background: anomalies.some((a) => a.severity === 'danger')
                ? 'rgba(239,68,68,.08)'
                : 'rgba(245,158,11,.08)',
              border: `1px solid ${anomalies.some((a) => a.severity === 'danger') ? 'rgba(239,68,68,.25)' : 'rgba(245,158,11,.25)'}`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <NativeIcon name="alertTriangle" size={18} />
              <div style={{ flex: 1, minWidth: 180 }}>
                <strong style={{ color: anomalies.some((a) => a.severity === 'danger') ? '#fca5a5' : '#fcd34d' }}>
                  {anomalies.filter((a) => a.severity === 'danger').length > 0
                    ? pick(
                        locale,
                        `Критических аномалий: ${anomalies.filter((a) => a.severity === 'danger').length}`,
                        `Critical anomalies: ${anomalies.filter((a) => a.severity === 'danger').length}`,
                      )
                    : pick(locale, `Предупреждений: ${anomalies.length}`, `Warnings: ${anomalies.length}`)}
                </strong>
                <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.65)', marginTop: 3, lineHeight: 1.5 }}>
                  {anomalies
                    .slice(0, 3)
                    .map((a) => a.message)
                    .join(' · ')}
                  {anomalies.length > 3
                    ? pick(locale, ` · ещё ${anomalies.length - 3}`, ` · ${anomalies.length - 3} more`)
                    : ''}
                </div>
              </div>
              <button
                style={{ ...button, fontSize: 12.5, padding: '10px 14px', minHeight: 44 }}
                onClick={() => setMode('stats')}
              >
                {L('Детали')}
              </button>
            </div>
          </div>
        )}
        <ZoneMap
          entries={entries}
          selectedZone={selectedZone}
          onSelectZone={(zoneId) => {
            setSelectedZone(zoneId);
            setEditor({ open: true });
          }}
          missedZones={missedZones}
        />
        <section style={{ display: 'flex', gap: 9, flexWrap: 'wrap', marginBottom: 12 }}>
          <Metric label="Всего" value={stats.totalInjections} />
          <Metric
            label="Средняя боль"
            value={stats.avgPain ?? '—'}
            tone={stats.avgPain !== null ? scoreTone(stats.avgPain) : colors.primary}
          />
          <Metric
            label="Средний PIP"
            value={stats.avgPip ?? '—'}
            tone={stats.avgPip !== null ? scoreTone(stats.avgPip) : colors.primary}
          />
          <Metric
            label="Осложнения"
            value={`${stats.complicationRate}%`}
            tone={stats.complicationRate >= 20 ? colors.danger : colors.green}
          />
          <Metric label="За 7 дней" value={stats.last7?.count ?? 0} tone={colors.purple} />
          <Metric label="Рекомендована зона" value={zoneLabel(suggestedZone)} tone={colors.teal} />
        </section>

        {mode === 'journal' && (
          <section style={card}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: '1 1 240px', display: 'flex', alignItems: 'center' }}>
                <input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder={L('Поиск: препарат, зона, дата, заметка')}
                  aria-label={L('Поиск по журналу инъекций')}
                  style={{ ...inputStyle, flex: 1, fontSize: 16, minHeight: 44, paddingRight: query ? 48 : undefined }}
                />
                {query && (
                  <button
                    onClick={() => {
                      setQuery('');
                      setPage(1);
                    }}
                    aria-label={L('Очистить поиск')}
                    style={{
                      position: 'absolute',
                      right: 2,
                      background: 'rgba(255,255,255,0.08)',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: 10,
                      color: colors.textMuted,
                      cursor: 'pointer',
                      width: 44,
                      height: 44,
                      minWidth: 44,
                      minHeight: 44,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 12,
                    }}
                  >
                    ✕
                  </button>
                )}
              </div>
              {(['all', '7', '30', '90'] as Range[]).map((value) => (
                <button
                  key={value}
                  style={{
                    ...button,
                    background: range === value ? colors.primaryDim : undefined,
                    color: range === value ? colors.primary : undefined,
                  }}
                  onClick={() => {
                    setRange(value);
                    setPage(1);
                  }}
                >
                  {value === 'all' ? L('Все') : pick(locale, `${value} дней`, `${value} days`)}
                </button>
              ))}
              <CardioSelectSheet
                ariaLabel={L('Сортировка журнала')}
                value={sortKey}
                onChange={(v) => setSortKey(v as SortKey)}
                options={[
                  { value: 'date', label: 'Дата' },
                  { value: 'substance', label: 'Препарат' },
                  { value: 'dose', label: 'Доза' },
                  { value: 'pain', label: 'Боль' },
                  { value: 'pip', label: 'PIP' },
                  { value: 'volume', label: 'Объём' },
                ]}
                width={145}
              />
              <button style={button} onClick={() => setSortDesc((value) => !value)}>
                ↕ {sortDesc ? pick(locale, 'убыв.', 'desc.') : pick(locale, 'возр.', 'asc.')}
              </button>
              <CardioSelectSheet
                ariaLabel={L('Записей на странице')}
                value={String(pageSize)}
                onChange={(v) => {
                  setPageSize(Number(v));
                  setPage(1);
                }}
                options={[
                  { value: '10', label: '10 / стр' },
                  { value: '25', label: '25 / стр' },
                  { value: '50', label: '50 / стр' },
                ]}
                width={120}
              />
            </div>
            <div style={{ overflowX: 'auto', marginTop: 12 }}>
              <table className="inj-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr>
                    {[
                      'Дата',
                      'Препарат / доза',
                      'Зона',
                      'Техника',
                      'Объём',
                      'Боль / PIP / отёк',
                      'Флаги',
                      'Действия',
                    ].map((title) => (
                      <th
                        key={title}
                        style={{
                          textAlign: 'left',
                          padding: 8,
                          color: colors.textMuted,
                          borderBottom: `1px solid ${colors.border}`,
                        }}
                      >
                        {title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {current.map((entry) => (
                    <tr key={entry.id}>
                      <td data-label="Дата" style={{ padding: 8, whiteSpace: 'nowrap' }}>
                        {entry.date}
                      </td>
                      <td data-label="Препарат" style={{ padding: 8 }}>
                        <strong>{entry.substance}</strong>
                        <br />
                        <span style={{ color: colors.textMuted }}>
                          {entry.dose}
                          {parseDose(entry.dose)
                            ? ` · ${parseDose(entry.dose)!.value} ${parseDose(entry.dose)!.unit}`
                            : ''}
                        </span>
                      </td>
                      <td data-label="Зона" style={{ padding: 8 }}>
                        {zoneLabel(entry.zone)}
                        <br />
                        <span style={{ color: colors.textMuted }}>
                          {entry.side === 'left' ? pick(locale, 'левая', 'left') : pick(locale, 'правая', 'right')}
                        </span>
                      </td>
                      <td data-label="Техника" style={{ padding: 8 }}>
                        {techniqueLabel(entry.technique)}
                        <br />
                        {entry.needleGauge}
                      </td>
                      <td data-label="Объём" style={{ padding: 8 }}>
                        {entry.volumeMl} {locale === 'en' ? 'ml' : 'мл'}
                      </td>
                      <td data-label="PIP / Боль / Отёк" style={{ padding: 8 }}>
                        {entry.painLevel} / {entry.pipLevel} / {entry.swelling}
                      </td>
                      <td
                        data-label="Флаги"
                        style={{
                          padding: 8,
                          color: entry.redness || entry.lump || entry.bruise ? colors.warning : colors.textMuted,
                        }}
                      >
                        {[
                          entry.redness && 'краснота',
                          entry.lump && 'уплотнение',
                          entry.bruise && 'гематома',
                          entry.fever && 'температура',
                        ]
                          .filter(Boolean)
                          .join(', ') || '—'}
                      </td>
                      <td data-label="Действия" style={{ padding: 8, whiteSpace: 'nowrap' }}>
                        <button
                          style={{ ...button, minHeight: 44, minWidth: 44, padding: '8px 10px' }}
                          onClick={() => setEditor({ open: true, entry })}
                          aria-label={pick(
                            locale,
                            `Редактировать запись от ${entry.date}`,
                            `Edit entry from ${entry.date}`,
                          )}
                        >
                          <NativeIcon name="edit" size={15} />
                        </button>{' '}
                        <button
                          style={{ ...dangerButton, minHeight: 44, minWidth: 44, padding: '8px 10px' }}
                          onClick={() => remove(entry)}
                          aria-label={pick(
                            locale,
                            `Удалить запись от ${entry.date}`,
                            `Delete entry from ${entry.date}`,
                          )}
                        >
                          <NativeIcon name="trash" size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!current.length && (
              <div style={{ textAlign: 'center', padding: 40, color: colors.textMuted }}>
                {L('Нет записей. Добавьте первую инъекцию, чтобы начать отслеживание.')}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, alignItems: 'center', marginTop: 12 }}>
              <button style={button} disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
                ←
              </button>
              <span style={{ color: colors.textMuted, fontSize: 12 }}>
                {pick(
                  locale,
                  `Страница ${page} из ${pages} · ${ruCount(visible.length, RU_ENTRIES)}`,
                  `Page ${page} of ${pages} · ${visible.length} entries`,
                )}
              </span>
              <button style={button} disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>
                →
              </button>
            </div>
          </section>
        )}

        {mode === 'stats' && (
          <>
            <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 12 }}>
              <div style={card}>
                <h3 style={{ margin: '0 0 8px' }}>{L('По зонам')}</h3>
                {stats.zoneStats.map((item) => (
                  <div
                    key={item.zone}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr auto',
                      gap: 8,
                      padding: '7px 0',
                      borderBottom: `1px solid ${colors.border}`,
                    }}
                  >
                    <span>
                      {zoneLabel(item.zone)}
                      <small style={{ display: 'block', color: colors.textMuted }}>
                        боль {item.avgPain ?? '—'} · PIP {item.avgPip ?? '—'}
                      </small>
                    </span>
                    <strong>
                      {item.count}×
                      <small style={{ display: 'block', color: colors.textMuted }}>
                        {item.daysSinceLast ?? '—'} дн.
                      </small>
                    </strong>
                  </div>
                ))}
                {!stats.zoneStats.length && <span style={{ color: colors.textMuted }}>{L('Нет данных')}</span>}
              </div>
              <div style={card}>
                <h3 style={{ margin: '0 0 8px' }}>{L('По веществам')}</h3>
                {stats.substanceStats.map((item) => (
                  <div
                    key={item.substance}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '7px 0',
                      borderBottom: `1px solid ${colors.border}`,
                    }}
                  >
                    <span>
                      {item.substance}
                      <small style={{ display: 'block', color: colors.textMuted }}>
                        средняя боль {item.avgPain ?? '—'}
                      </small>
                    </span>
                    <strong>{item.count}×</strong>
                  </div>
                ))}
                {!stats.substanceStats.length && <span style={{ color: colors.textMuted }}>{L('Нет данных')}</span>}
              </div>
            </section>
            {stats.last7 && (
              <div style={{ ...card, marginTop: 12, background: 'rgba(59,130,246,.07)' }}>
                <b style={{ color: colors.blue }}>{L('Последние 7 дней')}</b>
                <div style={{ marginTop: 5, color: colors.textMuted }}>
                  {ruCount(stats.last7.count, RU_INJECTIONS)} · средняя боль {stats.last7.avgPain} · средний PIP{' '}
                  {stats.last7.avgPip}
                </div>
              </div>
            )}
            <div style={{ ...card, marginTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0 }}>{L('Суммарные дозы')}</h3>
                <CardioSelectSheet
                  ariaLabel={pick(locale, 'Период суммарных доз', 'Total doses period')}
                  value={String(doseRangeDays)}
                  onChange={(v) => setDoseRangeDays(Number(v))}
                  options={[
                    { value: '7', label: '7 дней' },
                    { value: '30', label: '30 дней' },
                  ]}
                  width={110}
                />
              </div>
              {doseSummary.length > 0 ? (
                <div style={{ marginTop: 8 }}>
                  {doseSummary.map((row) => (
                    <div
                      key={`${row.substance}-${row.unit}`}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '7px 0',
                        borderBottom: `1px solid ${colors.border}`,
                      }}
                    >
                      <span>
                        {row.substance}
                        <small style={{ display: 'block', color: colors.textMuted }}>
                          {row.count}× · средняя {row.avg ?? '—'} {row.unit}
                        </small>
                      </span>
                      <strong>
                        {row.total} {row.unit}
                      </strong>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ color: colors.textMuted, marginTop: 6, fontSize: 12 }}>
                  {L('Нет доз с распознаваемыми единицами (мг/мл/IU) за выбранный период')}
                </div>
              )}
            </div>
            {trend && (
              <div style={{ ...card, marginTop: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0 }}>{L('Тренд PIP')}</h3>
                  <CardioSelectSheet
                    ariaLabel={pick(locale, 'Период тренда PIP', 'PIP trend period')}
                    value={String(trendDays)}
                    onChange={(v) => setTrendDays(Number(v))}
                    options={[
                      { value: '7', label: '7 дней' },
                      { value: '14', label: '14 дней' },
                      { value: '30', label: '30 дней' },
                    ]}
                    width={110}
                  />
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color:
                        trend.direction === 'up'
                          ? colors.danger
                          : trend.direction === 'down'
                            ? colors.green
                            : colors.textMuted,
                    }}
                  >
                    {trend.direction === 'up'
                      ? L('↑ Ухудшение')
                      : trend.direction === 'down'
                        ? L('↓ Улучшение')
                        : L('→ Стабильно')}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 16, marginTop: 8, flexWrap: 'wrap' }}>
                  <span style={{ color: colors.textMuted, fontSize: 12 }}>
                    Средний PIP: <b style={{ color: colors.text }}>{trend.avgPip ?? '—'}/10</b>
                  </span>
                  <span style={{ color: colors.textMuted, fontSize: 12 }}>
                    Средняя боль: <b style={{ color: colors.text }}>{trend.avgPain ?? '—'}/10</b>
                  </span>
                  <span style={{ color: colors.textMuted, fontSize: 12 }}>
                    Инъекций: <b style={{ color: colors.text }}>{trend.count}</b>
                  </span>
                </div>
              </div>
            )}
            {zoneTechniqueMatrix.length > 0 && (
              <div style={{ ...card, marginTop: 12 }}>
                <h3 style={{ margin: '0 0 8px' }}>PIP по зонам и техникам</h3>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th
                          style={{
                            textAlign: 'left',
                            padding: 6,
                            color: colors.textMuted,
                            borderBottom: `1px solid ${colors.border}`,
                          }}
                        >
                          Зона
                        </th>
                        <th
                          style={{
                            textAlign: 'left',
                            padding: 6,
                            color: colors.textMuted,
                            borderBottom: `1px solid ${colors.border}`,
                          }}
                        >
                          Техника
                        </th>
                        <th
                          style={{
                            textAlign: 'right',
                            padding: 6,
                            color: colors.textMuted,
                            borderBottom: `1px solid ${colors.border}`,
                          }}
                        >
                          N
                        </th>
                        <th
                          style={{
                            textAlign: 'right',
                            padding: 6,
                            color: colors.textMuted,
                            borderBottom: `1px solid ${colors.border}`,
                          }}
                        >
                          PIP
                        </th>
                        <th
                          style={{
                            textAlign: 'right',
                            padding: 6,
                            color: colors.textMuted,
                            borderBottom: `1px solid ${colors.border}`,
                          }}
                        >
                          Боль
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {zoneTechniqueMatrix.slice(0, 20).map((item, idx) => (
                        <tr key={`${item.zone}-${item.technique}-${idx}`}>
                          <td style={{ padding: 6 }}>{zoneLabel(item.zone)}</td>
                          <td style={{ padding: 6, color: colors.textMuted }}>{techniqueLabel(item.technique)}</td>
                          <td style={{ textAlign: 'right', padding: 6 }}>{item.count}</td>
                          <td style={{ textAlign: 'right', padding: 6, color: scoreTone(item.avgPip ?? 0) }}>
                            {item.avgPip ?? '—'}/10
                          </td>
                          <td style={{ textAlign: 'right', padding: 6 }}>{item.avgPain ?? '—'}/10</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <section style={{ ...card, marginTop: 12 }}>
              <h3 style={{ margin: '0 0 10px', fontSize: 14.5, fontWeight: 800, letterSpacing: '-0.2px' }}>
                Осложнения и аномалии ({anomalies.length})
              </h3>
              {anomalies.length ? (
                anomalies.slice(0, 20).map((item, index) => (
                  <div
                    key={`${item.date}-${item.category}-${index}`}
                    style={{
                      padding: '9px 12px',
                      borderRadius: 12,
                      background: item.severity === 'danger' ? 'rgba(239,68,68,0.08)' : 'rgba(245,158,11,0.07)',
                      border: `1px solid ${item.severity === 'danger' ? 'rgba(239,68,68,0.25)' : 'rgba(245,158,11,0.22)'}`,
                      marginBottom: 6,
                      fontSize: 12.5,
                      lineHeight: 1.5,
                      color: item.severity === 'danger' ? '#fecaca' : '#fde68a',
                    }}
                  >
                    <b style={{ fontVariantNumeric: 'tabular-nums' }}>{item.date}</b> · {item.message}{' '}
                    <small style={{ color: 'rgba(255,255,255,0.5)' }}>({item.category})</small>
                  </div>
                ))
              ) : (
                <div style={{ color: colors.green }}>✓ Аномалий не обнаружено</div>
              )}
            </section>
            <section style={{ ...card, marginTop: 12 }}>
              <h3 style={{ margin: '0 0 8px' }}>Предупреждения ротации</h3>
              {rotations.length ? (
                rotations.map((item) => (
                  <div
                    key={item.zone}
                    style={{
                      color: item.severity === 'danger' ? colors.danger : colors.warning,
                      fontSize: 12,
                      margin: '6px 0',
                    }}
                  >
                    {zoneLabel(item.zone)} · {ruCount(item.daysSince, RU_DAYS)} · последняя {item.lastDate}
                  </div>
                ))
              ) : (
                <div style={{ color: colors.green }}>✓ Критических предупреждений нет</div>
              )}
            </section>
          </>
        )}

        {mode === 'chart' && (
          <section style={card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0 }}>Динамика боли и PIP</h3>
              <div>
                <button
                  style={{
                    ...button,
                    minHeight: 44,
                    background: chartMetric === 'pain' ? colors.primaryDim : undefined,
                  }}
                  onClick={() => setChartMetric('pain')}
                >
                  Боль
                </button>{' '}
                <button
                  style={{
                    ...button,
                    minHeight: 44,
                    background: chartMetric === 'pip' ? colors.primaryDim : undefined,
                  }}
                  onClick={() => setChartMetric('pip')}
                >
                  PIP
                </button>
              </div>
            </div>
            {chartData.length >= 2 ? (
              <div style={{ marginTop: 12, overflowX: 'auto' }}>
                <svg
                  ref={chartRef}
                  viewBox={`0 0 ${Math.max(720, chartData.length * 44)} 230`}
                  width="100%"
                  height="230"
                  role="img"
                  aria-label="Динамика боли и PIP"
                >
                  <line x1="20" y1="190" x2={Math.max(700, chartData.length * 44)} y2="190" stroke="#555" />
                  {[0, 25, 50, 75, 100].map((y) => (
                    <line
                      key={y}
                      x1="20"
                      y1={190 - y * 1.55}
                      x2={Math.max(700, chartData.length * 44)}
                      y2={190 - y * 1.55}
                      stroke="rgba(255,255,255,.06)"
                    />
                  ))}
                  <polyline
                    points={chartData
                      .map(
                        (entry, index) =>
                          `${30 + index * 44},${190 - ((chartMetric === 'pain' ? entry.painLevel : entry.pipLevel) / chartMax) * 155}`,
                      )
                      .join(' ')}
                    fill="none"
                    stroke={chartMetric === 'pain' ? '#f97316' : '#ef4444'}
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    points={chartData
                      .map(
                        (entry, index) =>
                          `${30 + index * 44},190 ${30 + index * 44},${190 - ((chartMetric === 'pain' ? entry.painLevel : entry.pipLevel) / chartMax) * 155}`,
                      )
                      .join(' ')}
                    fill="none"
                    stroke={chartMetric === 'pain' ? 'rgba(249,115,22,0.08)' : 'rgba(239,68,68,0.08)'}
                    strokeWidth="44"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {chartData.map((entry, index) => {
                    const y = 190 - ((chartMetric === 'pain' ? entry.painLevel : entry.pipLevel) / chartMax) * 155;
                    return (
                      <g key={entry.id}>
                        <circle
                          cx={30 + index * 44}
                          cy={y}
                          r="4"
                          fill={chartMetric === 'pain' ? '#f97316' : '#ef4444'}
                          stroke="#09090b"
                          strokeWidth="1.5"
                        />
                        <text x={30 + index * 44} y="215" fill="#ffffff" fontSize="10" textAnchor="middle">
                          {entry.date.slice(5)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: 50, color: colors.textMuted }}>
                Для построения графика нужно минимум 2 записи
              </div>
            )}
            <div style={{ color: colors.textMuted, fontSize: 11, marginTop: 8 }}>
              Показывается {chartMetric === 'pain' ? 'боль при введении' : 'пост-инъекционный PIP'} по датам. Экспорт
              доступен в шапке.
            </div>
          </section>
        )}

        {/* ========== SCHEDULE TAB ========== */}
        {mode === 'schedule' && (
          <section style={card}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                marginBottom: 10,
              }}
            >
              <h3 style={{ margin: 0 }}>Расписание инъекций</h3>
              <button
                style={{ ...button, background: colors.primaryDim, color: colors.primary }}
                onClick={() => setScheduleEditor({ open: true })}
              >
                Добавить
              </button>
            </div>
            {schedule.length === 0 && (
              <div style={{ textAlign: 'center', padding: 32, color: colors.textMuted }}>
                Расписание пусто. Нажмите «Добавить», чтобы создать план инъекций.
              </div>
            )}
            {dueToday.length > 0 && (
              <div
                style={{
                  marginBottom: 10,
                  padding: '9px 12px',
                  borderRadius: 10,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                  background: 'rgba(245,158,11,0.10)',
                  border: '1px solid rgba(245,158,11,0.3)',
                }}
              >
                <NativeIcon name="pin" size={15} />
                <div style={{ flex: 1, minWidth: 160, fontSize: 12.5 }}>
                  <b style={{ color: '#fbbf24' }}>Сегодня по плану:</b>{' '}
                  {dueToday.map((s) => `${s.substance} ${s.dose}`).join(' · ')}
                </div>
                <button
                  style={{
                    ...button,
                    minHeight: 44,
                    padding: '9px 16px',
                    background: 'linear-gradient(135deg, rgba(245,158,11,.28), rgba(245,158,11,.12))',
                    color: '#fff',
                    borderColor: 'rgba(245,158,11,0.5)',
                    fontWeight: 800,
                  }}
                  onClick={() => {
                    const item = dueToday[0];
                    setRepeatDraft({
                      date: todayLocalStr(),
                      substance: item.substance,
                      dose: item.dose,
                      zone: item.zone || 'glute_dorsal',
                      side: item.side || 'left',
                      volumeMl: item.volumeMl ?? 1,
                      needleGauge: item.needleGauge || '23G',
                      technique: item.technique || 'im',
                      painLevel: 0,
                      pipLevel: 0,
                      swelling: 0,
                      redness: false,
                      lump: false,
                      bruise: false,
                      fever: false,
                      notes: '',
                    });
                    setEditor({ open: true });
                  }}
                >
                  Записать
                </button>
              </div>
            )}
            {missed.length > 0 && (
              <div
                style={{
                  marginBottom: 10,
                  padding: '9px 12px',
                  borderRadius: 10,
                  fontSize: 12,
                  color: '#fca5a5',
                  background: 'rgba(239,68,68,0.08)',
                  border: '1px solid rgba(239,68,68,0.25)',
                }}
              >
                Пропущено за 7 дней: {missed.map((m) => `${m.item.substance} (${m.date})`).join(', ')}
              </div>
            )}
            {adherence.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
                {adherence.map((row) => (
                  <div key={row.item.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 800, letterSpacing: '-0.1px' }}>
                        {row.item.substance}{' '}
                        <span style={{ color: 'rgba(255,255,255,0.6)', fontWeight: 600 }}>{row.item.dose}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 4, marginTop: 5, flexWrap: 'wrap' }}>
                        {SCHEDULE_WEEKDAYS.map((label, day) => (
                          <span
                            key={label}
                            style={{
                              fontSize: 10.5,
                              fontWeight: 800,
                              padding: '3px 8px',
                              borderRadius: 999,
                              color: row.item.daysOfWeek.includes(day) ? '#fff' : 'rgba(255,255,255,0.4)',
                              background: row.item.daysOfWeek.includes(day)
                                ? 'rgba(245,158,11,.22)'
                                : 'rgba(255,255,255,.03)',
                              border: `1px solid ${row.item.daysOfWeek.includes(day) ? 'rgba(245,158,11,0.4)' : 'rgba(255,255,255,0.07)'}`,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {label}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div style={{ flex: '1 1 160px', minWidth: 0 }}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 11.5,
                          color: 'rgba(255,255,255,0.65)',
                          marginBottom: 5,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        <span>Соблюдение · {row.planned} по плану</span>
                        <b style={{ color: '#fff' }}>{row.pct !== null ? `${row.pct}%` : '—'}</b>
                      </div>
                      <div
                        style={{
                          height: 8,
                          borderRadius: 999,
                          background: 'rgba(255,255,255,0.08)',
                          overflow: 'hidden',
                          boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.3)',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${row.pct ?? 0}%`,
                            borderRadius: 999,
                            background:
                              row.pct !== null && row.pct < 60
                                ? 'linear-gradient(90deg,#ef4444,#f87171)'
                                : row.pct !== null && row.pct < 85
                                  ? 'linear-gradient(90deg,#f59e0b,#fbbf24)'
                                  : `linear-gradient(90deg, ${withAlpha(colors.primary, '99')}, ${colors.primary})`,
                          }}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        style={{ ...button, minHeight: 44, minWidth: 44, padding: '6px 10px' }}
                        onClick={() => setScheduleEditor({ open: true, item: row.item })}
                        aria-label={pick(locale, 'Редактировать пункт расписания', 'Edit schedule item')}
                      >
                        <NativeIcon name="edit" size={15} />
                      </button>
                      <button
                        style={{
                          ...button,
                          minHeight: 44,
                          minWidth: 44,
                          padding: '6px 10px',
                          background: 'rgba(239,68,68,0.12)',
                          color: '#fca5a5',
                          borderColor: 'rgba(239,68,68,0.35)',
                        }}
                        onClick={() => {
                          void confirm({
                            title: 'Удалить пункт расписания?',
                            message: `Удалить пункт расписания «${row.item.substance}»?`,
                            confirmLabel: 'Удалить',
                            danger: true,
                          }).then((ok) => {
                            if (!ok) return;
                            const next = removeScheduleItemChecked(row.item.id);
                            if (!next) {
                              toastSaveFailed();
                              return;
                            }
                            setSchedule(next);
                            toastStore.success('Пункт расписания удалён');
                          });
                        }}
                        aria-label={pick(locale, 'Удалить пункт расписания', 'Delete schedule item')}
                      >
                        <NativeIcon name="trash" size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {schedule.length > 0 && adherence.length === 0 && (
              <div style={{ textAlign: 'center', padding: 16, color: colors.textMuted }}>
                Инъекций по расписанию нет за последние 7 дней.
              </div>
            )}
            {scheduleEditor.open && (
              <ScheduleItemEditor
                initial={scheduleEditor.item}
                onClose={() => setScheduleEditor({ open: false })}
                onSave={(item) => {
                  const next = item.id ? updateScheduleItemChecked(item.id, item) : addScheduleItemChecked(item);
                  if (!next) {
                    toastSaveFailed();
                    return;
                  }
                  setSchedule(next);
                  setScheduleEditor({ open: false });
                  toastStore.success('Пункт расписания сохранён');
                }}
              />
            )}
          </section>
        )}

        <section
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 12, marginTop: 12 }}
        >
          <div style={card}>
            <h3 style={{ margin: '0 0 8px' }}>Частота за 6 недель</h3>
            <svg viewBox="0 0 720 190" width="100%" height="170" aria-label="Частота инъекций">
              {frequency.map((item, index) => {
                const max = Math.max(1, ...frequency.map((value) => value.count));
                const height = (item.count / max) * 125;
                return (
                  <g key={item.week}>
                    <rect
                      x={20 + index * 115}
                      y={145 - height}
                      width="70"
                      height={height}
                      rx="6"
                      fill={colors.teal}
                      opacity=".85"
                    />
                    <text x={55 + index * 115} y={137 - height} textAnchor="middle" fill="#fff" fontSize="14">
                      {item.count}
                    </text>
                    <text x={55 + index * 115} y="170" textAnchor="middle" fill="#ffffff" fontSize="10">
                      {item.week.split('–')[0]}
                    </text>
                  </g>
                );
              })}
              <line x1="12" y1="146" x2="705" y2="146" stroke="#555" />
            </svg>
            <div style={{ color: colors.textMuted, fontSize: 11 }}>
              30 дней: {ruCount(summary.recentInjections.length, RU_ENTRIES)} · Pharma: {pharma.totalEntries} за 30 дней
            </div>
          </div>
          <div style={card}>
            <h3 style={{ margin: '0 0 8px' }}>Состояние и риск</h3>
            <p style={{ margin: '6px 0', color: risk.riskFactors.length ? '#fca5a5' : colors.primary }}>
              {risk.recommendation}
            </p>
            {risk.riskFactors.map((factor) => (
              <div key={factor} style={{ color: colors.danger, fontSize: 12, marginTop: 5 }}>
                {factor}
              </div>
            ))}
          </div>
          <div style={card}>
            <h3 style={{ margin: '0 0 8px' }}>Техника инъекций</h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: colors.textMuted }}>Зона:</span>
              <CardioSelectSheet
                ariaLabel="Зона для техники"
                value={selectedZone}
                onChange={(v) => setSelectedZone(v)}
                options={INJECTION_ZONES.map((z) => ({ value: z.id, label: zoneLabel(z.id) }))}
                width={220}
              />
            </div>
            {zoneAdvice && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))',
                  gap: 8,
                  marginBottom: 10,
                }}
              >
                <div
                  style={{
                    padding: '10px 13px',
                    borderRadius: 14,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.09)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
                  }}
                >
                  <div
                    style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '0.6px', color: 'rgba(255,255,255,0.55)' }}
                  >
                    ИГЛА
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                    {zoneAdvice.needleGauge} × {zoneAdvice.needleLength}
                  </div>
                </div>
                <div
                  style={{
                    padding: '10px 13px',
                    borderRadius: 14,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.09)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
                  }}
                >
                  <div
                    style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '0.6px', color: 'rgba(255,255,255,0.55)' }}
                  >
                    УГОЛ / МАКС. ОБЪЁМ
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                    {zoneAdvice.angle} / {zoneAdvice.maxVolumeMl} мл
                  </div>
                </div>
                <div
                  style={{
                    padding: '10px 13px',
                    borderRadius: 14,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.09)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
                  }}
                >
                  <div
                    style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '0.6px', color: 'rgba(255,255,255,0.55)' }}
                  >
                    РАСТВОР / РИСК
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 800, marginTop: 2 }}>
                    {zoneAdvice.solutionType} · {zoneAdvice.risk}
                  </div>
                </div>
              </div>
            )}
            {zoneAdvice && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 10 }}>
                {zoneAdvice.warnings.map((w, i) => (
                  <div key={i} style={{ fontSize: 12.5, color: '#fca5a5', lineHeight: 1.5 }}>
                    {w}
                  </div>
                ))}
                {zoneAdvice.tips.map((t, i) => (
                  <div key={i} style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.7)', lineHeight: 1.5 }}>
                    → {t}
                  </div>
                ))}
              </div>
            )}
            {substanceAdvice && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 15,
                  background: 'linear-gradient(135deg, rgba(59,130,246,0.12), rgba(59,130,246,0.04))',
                  border: '1px solid rgba(59,130,246,0.25)',
                  marginBottom: 10,
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: colors.blue }}>Рекомендации для препарата</div>
                  <CardioSelectSheet
                    ariaLabel="Препарат для рекомендаций"
                    value={adviceSubstance}
                    onChange={(v) => setAdviceSubstance(v)}
                    options={uniqueSubstances.map((s) => ({ value: s, label: s }))}
                    width={240}
                  />
                </div>
                <div style={{ fontSize: 12, color: colors.text }}>
                  <b>Техника:</b> {substanceAdvice.technique}
                </div>
                <div style={{ fontSize: 12, color: colors.text }}>
                  <b>Игла:</b> {substanceAdvice.needle}
                </div>
                <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>{substanceAdvice.notes}</div>
              </div>
            )}
            {!zoneAdvice && (
              <div style={{ color: colors.textMuted, fontSize: 12 }}>
                Выберите зону для просмотра параметров инъекции
              </div>
            )}
          </div>
          <div style={card}>
            <h3 style={{ margin: '0 0 8px' }}>Рекомендации</h3>
            {summary.recommendations.length === 0 ? (
              <div style={{ color: colors.textMuted }}>Нет рекомендаций</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {summary.recommendations.map(
                  (
                    rec: import('../../../../../engines/injection-diary.engine').InjectionRecommendation,
                    idx: number,
                  ) => (
                    <div
                      key={idx}
                      style={{
                        padding: '11px 14px',
                        borderRadius: 14,
                        background:
                          rec.priority === 'high'
                            ? 'linear-gradient(135deg, rgba(239,68,68,0.16), rgba(239,68,68,0.05))'
                            : rec.priority === 'medium'
                              ? 'linear-gradient(135deg, rgba(249,115,22,0.14), rgba(249,115,22,0.05))'
                              : 'rgba(255,255,255,0.04)',
                        border: `1px solid ${rec.priority === 'high' ? 'rgba(239,68,68,0.35)' : rec.priority === 'medium' ? 'rgba(249,115,22,0.35)' : 'rgba(255,255,255,0.09)'}`,
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
                      }}
                    >
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          marginBottom: rec.action ? 4 : 0,
                          color:
                            rec.priority === 'high' ? '#fca5a5' : rec.priority === 'medium' ? '#fdba74' : colors.text,
                        }}
                      >
                        {rec.message}
                      </div>
                      {rec.action && <div style={{ fontSize: 12, color: colors.textMuted }}>→ {rec.action}</div>}
                    </div>
                  ),
                )}
              </div>
            )}
          </div>
        </section>
      </main>
      <InjectionEditor
        open={editor.open}
        editing={Boolean(editor.entry)}
        initial={
          repeatDraft ||
          (editor.entry ? { ...editor.entry, notes: editor.entry.notes || '' } : emptyDraft(selectedZone))
        }
        suggestedZone={suggestedZone}
        onClose={() => {
          setEditor({ open: false });
          setRepeatDraft(null);
        }}
        onSave={(draft) => {
          if (!save(draft, editor.entry?.id)) return false;
          setEditor({ open: false });
          setRepeatDraft(null);
          return true;
        }}
        onSaveMore={(draft) => save(draft, editor.entry?.id)}
      />
      <style>{`
        @media (max-width: 640px) {
          .inj-table thead { display: none; }
          .inj-table tbody tr { display: block; margin-bottom: 10px; border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 10px; background: rgba(255,255,255,0.02); }
          .inj-table tbody td { display: flex; justify-content: space-between; padding: 5px 0; border: none; }
          .inj-table tbody td::before { content: attr(data-label); font-weight: 600; color: #ffffff; margin-right: 10px; }
          .inj-table tbody td:last-child { justify-content: flex-start; }
        }
        @media (hover: none) and (pointer: coarse) {
          .inj-table tbody td, .inj-table thead th { padding: 10px 6px; }
        }
      `}</style>
    </div>
  );
};

/** Дневник инъекций с app-style подтверждениями (АПК: не window.confirm). */
export const InjectionDiary: React.FC<DiaryWindowProps> = (props) => (
  <ConfirmDialogProvider>
    <InjectionDiaryInner {...props} />
  </ConfirmDialogProvider>
);
