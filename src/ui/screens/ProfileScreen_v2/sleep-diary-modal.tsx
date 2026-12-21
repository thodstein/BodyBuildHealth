/**
 * sleep-diary-modal.tsx — модалка добавления записи сна.
 * Умные дефолты из последней записи, черновик в sessionStorage,
 * спарклайн последних 7 дней, живая валидация.
 */
import React, { useMemo, useState } from 'react';
import { colors, BoolChip } from './ui';
import { NativeIcon } from '../../native/NativeIcons';
import { todayIso } from './diary-helpers';
import { pick, useLocale, formatProfileDate } from './profile-i18n';
import {
  DiaryModalShell,
  SectionCard,
  ScalePicker,
  TextField,
  StepperInput,
  FormBanner,
  fieldInput,
  readDiaryEntries,
  lastEntryOf,
  findByDate,
  useDiaryDraft,
  TodayChip,
  RepeatLastChip,
  daysSince,
  commitModalSave,
  type DiarySaveResult,
} from './diary-modals';

const SLEEP_QUALITY_EMOJI = ['😖', '😞', '😐', '🙂', '😴'];
const SLEEP_QUALITY_LABEL = ['Плохо', 'Тяжело', 'Средне', 'Хорошо', 'Отлично'];
const SLEEP_QUALITY_LABEL_EN = ['Poor', 'Restless', 'Average', 'Good', 'Great'];

type SleepRec = {
  date?: string;
  bedtime?: string;
  wakeTime?: string;
  hours?: number;
  awakenings?: number;
  quality?: number;
  latency?: number;
  caffeineCutoff?: string;
  alcohol?: boolean;
  screenTime?: number;
  stressLevel?: number;
};
interface SleepDraft {
  date: string;
  hours: string;
  quality: string;
  awakenings: string;
  bedtime: string;
  wakeTime: string;
  notes: string;
  latency: string;
  caffeineCutoff: string;
  alcohol: boolean;
  screenTime: string;
  stressLevel: string;
}

export const AddSleepModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onSave: (e: any) => DiarySaveResult;
}> = ({ open, onClose, onSave }) => {
  const locale = useLocale();
  const qualityLabels = pick(locale, SLEEP_QUALITY_LABEL, SLEEP_QUALITY_LABEL_EN);
  const initial = (): SleepDraft => {
    const last = lastEntryOf(readDiaryEntries<SleepRec>('he_sleep_diary'));
    return {
      date: todayIso(),
      hours: last && typeof last.hours === 'number' ? String(last.hours) : '7.5',
      quality: last && typeof last.quality === 'number' ? String(last.quality) : '4',
      awakenings: last && typeof last.awakenings === 'number' ? String(last.awakenings) : '1',
      bedtime: last?.bedtime || '23:00',
      wakeTime: last?.wakeTime || '07:00',
      notes: '',
      latency: last && typeof last.latency === 'number' ? String(last.latency) : '',
      caffeineCutoff: last?.caffeineCutoff || '',
      alcohol: last?.alcohol ?? false,
      screenTime: last && typeof last.screenTime === 'number' ? String(last.screenTime) : '',
      stressLevel: last && typeof last.stressLevel === 'number' ? String(last.stressLevel) : '',
    };
  };
  const [draft, setDraft, resetDraft] = useDiaryDraft<SleepDraft>('he_draft_sleep', initial);
  const [factorsOpen, setFactorsOpen] = useState(false);
  const lastRec = useMemo(() => lastEntryOf(readDiaryEntries<SleepRec>('he_sleep_diary')), [open]);
  const existing = useMemo(
    () => findByDate(readDiaryEntries<SleepRec>('he_sleep_diary'), draft.date),
    [open, draft.date],
  );
  const set = (key: keyof SleepDraft, val: string) => setDraft((p) => ({ ...p, [key]: val }));

  const h = Number(draft.hours);
  const q = Number(draft.quality);
  const hoursInvalid = !Number.isFinite(h) || h < 0 || h > 24;
  const qualityInvalid = !Number.isFinite(q) || q < 1 || q > 5;
  const aw = Number(draft.awakenings);
  const awakeningsInvalid = draft.awakenings.trim() !== '' && (!Number.isFinite(aw) || aw < 0 || aw > 20);
  const coherenceWarn = !hoursInvalid && !qualityInvalid && h >= 8 && q <= 2;
  const lat = Number(draft.latency);
  const latencyInvalid = draft.latency.trim() !== '' && (!Number.isFinite(lat) || lat < 0 || lat > 300);
  const screen = Number(draft.screenTime);
  const screenInvalid = draft.screenTime.trim() !== '' && (!Number.isFinite(screen) || screen < 0 || screen > 1440);
  const stress = Number(draft.stressLevel);
  const stressInvalid = draft.stressLevel.trim() !== '' && (!Number.isFinite(stress) || stress < 1 || stress > 10);
  const factorCount =
    (draft.latency.trim() !== '' ? 1 : 0) +
    (draft.caffeineCutoff.trim() !== '' ? 1 : 0) +
    (draft.screenTime.trim() !== '' ? 1 : 0) +
    (draft.alcohol ? 1 : 0) +
    (draft.stressLevel.trim() !== '' ? 1 : 0);

  const save = () => {
    if (
      !draft.date ||
      hoursInvalid ||
      qualityInvalid ||
      awakeningsInvalid ||
      latencyInvalid ||
      screenInvalid ||
      stressInvalid
    )
      return;
    const entry = {
      date: draft.date,
      hours: h,
      quality: q,
      awakenings: Number.isFinite(Number(draft.awakenings)) ? Number(draft.awakenings) : 0,
      bedtime: draft.bedtime,
      wakeTime: draft.wakeTime,
      notes: draft.notes.trim() || undefined,
      latency: draft.latency.trim() !== '' && Number.isFinite(lat) ? lat : undefined,
      caffeineCutoff: draft.caffeineCutoff.trim() || undefined,
      alcohol: draft.alcohol,
      screenTime: draft.screenTime.trim() !== '' && Number.isFinite(screen) ? screen : undefined,
      stressLevel: draft.stressLevel.trim() !== '' && Number.isFinite(stress) ? stress : undefined,
    };
    // При quota-ошибке (false) черновик и модалка остаются — данные не теряются.
    commitModalSave(onSave, entry, () => {
      resetDraft();
      onClose();
    });
  };

  const spark = useMemo(
    () =>
      readDiaryEntries<{ hours?: number }>('he_sleep_diary')
        .slice(-7)
        .map((e) => (typeof e?.hours === 'number' ? e.hours : null)),
    [open],
  );

  return (
    <DiaryModalShell
      open={open}
      onClose={onClose}
      title={pick(locale, 'Запись сна', 'Sleep entry')}
      icon={<NativeIcon name="moon" size={28} />}
      color="#a78bfa"
      subtitle={pick(
        locale,
        'Продолжительность, качество и режим за ночь',
        'Duration, quality and schedule for the night',
      )}
      onSubmit={save}
      spark={{ data: spark, color: '#a78bfa' }}
      stale={lastRec ? { days: daysSince(lastRec.date) ?? 0 } : null}
      fill={{
        current:
          (!hoursInvalid ? 1 : 0) +
          (!qualityInvalid ? 1 : 0) +
          (!awakeningsInvalid ? 1 : 0) +
          (draft.bedtime ? 1 : 0) +
          (draft.wakeTime ? 1 : 0),
        total: 5,
      }}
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

      {hoursInvalid && (
        <FormBanner tone="error">
          {pick(locale, 'Часы сна: число от 0 до 24', 'Sleep hours: a number from 0 to 24')}
        </FormBanner>
      )}
      {!hoursInvalid && qualityInvalid && (
        <FormBanner tone="error">
          {pick(locale, 'Качество: оценка от 1 до 5', 'Quality: rating from 1 to 5')}
        </FormBanner>
      )}
      {coherenceWarn && (
        <FormBanner tone="warning">
          {pick(
            locale,
            `8+ часов сна с качеством «${qualityLabels[q - 1]}» — проверьте ввод (или зафиксируйте как есть)`,
            `8+ hours of sleep with quality “${qualityLabels[q - 1]}” — check your input (or keep it as is)`,
          )}
        </FormBanner>
      )}
      {existing && (
        <FormBanner tone="warning">
          {pick(locale, 'Запись за', 'Entry for')}{' '}
          {pick(
            locale,
            existing.date ?? '',
            formatProfileDate(String(existing.date ?? ''), locale) || (existing.date ?? ''),
          )}{' '}
          {pick(locale, 'уже есть:', 'already exists:')}{' '}
          {typeof existing.hours === 'number'
            ? pick(locale, `${existing.hours} ч`, `${existing.hours} h`)
            : pick(locale, 'данные', 'data')}
          {typeof existing.quality === 'number'
            ? pick(
                locale,
                ` · качество ${qualityLabels[existing.quality - 1] || '—'}`,
                ` · quality ${qualityLabels[existing.quality - 1] || '—'}`,
              )
            : ''}{' '}
          {pick(locale, '— при сохранении будет заменена', '— it will be replaced on save')}
        </FormBanner>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <button
          type="button"
          aria-expanded={factorsOpen}
          aria-controls="sleep-factors-card"
          onClick={() => setFactorsOpen((o) => !o)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            padding: '9px 15px',
            borderRadius: 14,
            fontSize: 12.5,
            fontWeight: 800,
            cursor: 'pointer',
            fontFamily: 'inherit',
            color: factorsOpen ? '#fff' : 'rgba(255,255,255,0.7)',
            border: `1px solid ${factorsOpen ? 'rgba(167,139,250,0.55)' : 'rgba(255,255,255,0.11)'}`,
            background: factorsOpen
              ? 'linear-gradient(135deg, rgba(167,139,250,0.24), rgba(167,139,250,0.08))'
              : 'rgba(255,255,255,0.04)',
            boxShadow: factorsOpen ? '0 4px 16px rgba(167,139,250,0.22)' : 'none',
            minHeight: 44,
            transition: 'all 0.15s',
          }}
        >
          <span style={{ display: 'inline-flex', verticalAlign: '-2px', marginRight: 4 }}>
            <NativeIcon name="flask" size={13} />
          </span>
          {pick(locale, 'Факторы', 'Factors')} {factorsOpen ? '▾' : '▸'}
        </button>
        {factorCount > 0 && !factorsOpen && (
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: '#a78bfa',
              background: 'rgba(167,139,250,0.1)',
              border: '1px solid rgba(167,139,250,0.3)',
              borderRadius: 999,
              padding: '4px 10px',
            }}
          >
            {pick(locale, 'заполнено:', 'filled:')} {factorCount}
          </span>
        )}
      </div>

      {factorsOpen && (
        <SectionCard
          icon={<NativeIcon name="flask" size={16} />}
          title={pick(locale, 'Факторы', 'Factors')}
          color="#a78bfa"
          hint={pick(
            locale,
            'Данные для аналитики: гигиена сна, корреляции с тренировками и добавками',
            'Data for analytics: sleep hygiene, correlations with workouts and supplements',
          )}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <TextField
              label={pick(locale, 'Засыпание, мин', 'Sleep latency, min')}
              value={draft.latency}
              onChange={(v) => set('latency', v)}
              type="number"
              min={0}
              max={300}
              invalid={latencyInvalid}
              unit={pick(locale, 'мин', 'min')}
            />
            <TextField
              label={pick(locale, 'Кофеин до', 'Caffeine until')}
              value={draft.caffeineCutoff}
              onChange={(v) => set('caffeineCutoff', v)}
              type="time"
            />
            <TextField
              label={pick(locale, 'Экран перед сном, мин', 'Screen before bed, min')}
              value={draft.screenTime}
              onChange={(v) => set('screenTime', v)}
              type="number"
              min={0}
              max={1440}
              invalid={screenInvalid}
              unit={pick(locale, 'мин', 'min')}
            />
            <div style={{ display: 'flex', alignItems: 'flex-end', minHeight: 40 }}>
              <BoolChip
                checked={draft.alcohol}
                onChange={(v) => setDraft((p) => ({ ...p, alcohol: v }))}
                label={pick(locale, 'Алкоголь', 'Alcohol')}
                color="#f87171"
              />
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11,
                color: colors.textMuted,
                fontWeight: 700,
                marginBottom: 6,
              }}
            >
              <span>{pick(locale, 'Стресс за день', 'Stress for the day')}</span>
              <span>{stress >= 1 && stress <= 10 ? `${stress}/10` : '—'}</span>
            </div>
            <ScalePicker
              value={stress >= 1 && stress <= 10 ? stress : 5}
              onChange={(v) => set('stressLevel', String(v))}
              min={1}
              max={10}
              dense
              labels={(v) => String(v)}
              toneFn={(v) => (v <= 3 ? colors.primary : v <= 6 ? '#f59e0b' : v <= 8 ? '#f97316' : '#ef4444')}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 5 }}>
              <span style={{ fontSize: 10.5, color: colors.textSubtle }}>
                {pick(locale, '1 — спокойный день', '1 — calm day')}
              </span>
              <span style={{ fontSize: 10.5, color: colors.textSubtle }}>
                {pick(locale, '10 — сильный стресс', '10 — high stress')}
              </span>
            </div>
          </div>
          {latencyInvalid && (
            <FormBanner tone="error">
              {pick(locale, 'Засыпание: число минут от 0 до 300', 'Sleep latency: minutes from 0 to 300')}
            </FormBanner>
          )}
          {!latencyInvalid && screenInvalid && (
            <FormBanner tone="error">
              {pick(locale, 'Экран: минуты от 0 до 1440', 'Screen: minutes from 0 to 1440')}
            </FormBanner>
          )}
          {!latencyInvalid && !screenInvalid && stressInvalid && (
            <FormBanner tone="error">
              {pick(locale, 'Стресс: оценка от 1 до 10', 'Stress: rating from 1 to 10')}
            </FormBanner>
          )}
        </SectionCard>
      )}

      <SectionCard
        icon={<NativeIcon name="clock" size={16} />}
        title={pick(locale, 'Продолжительность', 'Duration')}
        color="#a78bfa"
      >
        <StepperInput
          value={draft.hours}
          onChange={(v) => set('hours', v)}
          step={0.5}
          min={0}
          max={24}
          unit={pick(locale, 'ч', 'h')}
          large
          invalid={hoursInvalid}
        />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 8 }}>
          <TextField
            label={pick(locale, 'Лёг спать', 'Bedtime')}
            value={draft.bedtime}
            onChange={(v) => set('bedtime', v)}
            type="time"
          />
          <TextField
            label={pick(locale, 'Встал', 'Wake time')}
            value={draft.wakeTime}
            onChange={(v) => set('wakeTime', v)}
            type="time"
          />
        </div>
      </SectionCard>

      <SectionCard
        icon={<NativeIcon name="moon" size={16} />}
        title={pick(locale, 'Качество', 'Quality')}
        color="#a78bfa"
        badge={q >= 1 && q <= 5 ? qualityLabels[q - 1] : undefined}
      >
        <ScalePicker
          value={q >= 1 && q <= 5 ? q : 4}
          onChange={(v) => set('quality', String(v))}
          min={1}
          max={5}
          labels={(v) => `${SLEEP_QUALITY_EMOJI[v - 1]}`}
          toneFn={(v) => (v >= 4 ? colors.primary : v === 3 ? '#f59e0b' : v === 2 ? '#f97316' : '#ef4444')}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 5 }}>
          <span style={{ fontSize: 10.5, color: colors.textSubtle }}>
            {pick(locale, '1 — не выспался', '1 — not rested')}
          </span>
          <span style={{ fontSize: 10.5, color: colors.textSubtle }}>
            {pick(locale, '5 — полный отдых', '5 — fully rested')}
          </span>
        </div>
      </SectionCard>

      <SectionCard
        icon={<NativeIcon name="file" size={16} />}
        title={pick(locale, 'Пробуждения и заметки', 'Awakenings and notes')}
        color="#a78bfa"
      >
        <TextField
          label={pick(locale, 'Пробуждений за ночь', 'Awakenings per night')}
          value={draft.awakenings}
          onChange={(v) => set('awakenings', v)}
          type="number"
          min={0}
          max={20}
          step={1}
          invalid={awakeningsInvalid}
        />
        {awakeningsInvalid && (
          <FormBanner tone="error">
            {pick(locale, 'Пробуждения: число от 0 до 20', 'Awakenings: a number from 0 to 20')}
          </FormBanner>
        )}
        <textarea
          value={draft.notes}
          onChange={(e) => set('notes', e.target.value)}
          style={{ ...fieldInput, minHeight: 52, resize: 'vertical', marginTop: 10 }}
          placeholder={pick(locale, 'Заметка (храп, сновидения, факторы…)', 'Note (snoring, dreams, factors…)')}
        />
      </SectionCard>

      {lastRec && (
        <div style={{ marginTop: 6 }}>
          <RepeatLastChip
            label={pick(
              locale,
              `Повторить режим прошлой записи (${lastRec.date})`,
              `Repeat last entry's schedule (${formatProfileDate(String(lastRec.date ?? ''), locale) || String(lastRec.date ?? '')})`,
            )}
            onClick={() =>
              setDraft((p) => ({
                ...p,
                bedtime: lastRec.bedtime || p.bedtime,
                wakeTime: lastRec.wakeTime || p.wakeTime,
              }))
            }
          />
        </div>
      )}
    </DiaryModalShell>
  );
};
