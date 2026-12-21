/**
 * cardio-diary-modal.tsx — быстрая модалка добавления кардио-сессии.
 * Аналог AddSleepModal / AddBPModal для встроенного добавления в Профиле.
 */
import React, { useMemo, useState } from 'react';
import { colors, withAlpha } from './ui';
import { NativeIcon } from '../../native/NativeIcons';
import { todayIso } from './diary-helpers';
import { pick, useLocale, formatProfileDate } from './profile-i18n';
import { loadCardioLog } from '../../../engines/lms/cardio-diary.engine';
import {
  DiaryModalShell,
  SectionCard,
  TextField,
  FormBanner,
  fieldInput,
  fieldLabel,
  useDiaryDraft,
  TodayChip,
  lastEntryOf,
  findByDate,
  daysSince,
  commitModalSave,
  type DiarySaveResult,
} from './diary-modals';
import {
  validateCardioLogFields,
  sanitizeCardioSport,
  CARDIO_SPORTS,
  CARDIO_SPORT_RU,
} from '../../../engines/lms/cardio-diary.engine';

const CARDIO_TYPES = [
  { id: 'zone2', label: 'Zone 2', color: colors.primary },
  { id: 'miss', label: 'MISS', color: '#60a5fa' },
  { id: 'hiit', label: 'HIIT', color: '#a78bfa' },
  { id: 'recovery', label: 'Recovery', color: '#94a3b8' },
] as const;

const CARDIO_SPORT_EN: Record<string, string> = {
  run: 'running',
  bike: 'cycling',
  row: 'rowing',
  other: 'other',
};

const CARDIO_WARNING_EN: Record<string, string> = {
  'RPE вне диапазона 1–10': 'RPE out of range 1–10',
  'ЧСС слишком низкий (мин 20 уд/мин)': 'HR too low (min 20 bpm)',
  'ЧСС слишком высокий (макс 260 уд/мин)': 'HR too high (max 260 bpm)',
  'Дистанция не может быть отрицательной': 'Distance cannot be negative',
  'Дистанция слишком большая (макс 200 км)': 'Distance too large (max 200 km)',
  'Длительность минимум 1 мин': 'Duration at least 1 min',
  'Длительность слишком большая (макс 600 мин)': 'Duration too large (max 600 min)',
};

const CARDIO_DRAFT_KEY = 'he_draft_cardio';

type CardioDraft = {
  date: string;
  type: string;
  durationMin: string;
  rpe: string;
  hr: string;
  km: string;
  notes: string;
  /** Спринт 5.2: дисциплина — иначе запись из быстрого модала вечно <другое>. */
  sport: string;
};

interface AddCardioModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (entry: any) => DiarySaveResult;
}

const initialDraft = (): CardioDraft => {
  const last = lastEntryOf(
    loadCardioLog() as {
      date?: string;
      type?: string;
      durationMin?: number;
      rpe?: number;
      avgHr?: number;
      distanceKm?: number;
      sport?: string;
    }[],
  );
  return {
    date: todayIso(),
    type: last?.type || 'zone2',
    durationMin: last && typeof last.durationMin === 'number' ? String(last.durationMin) : '30',
    rpe: last && typeof last.rpe === 'number' ? String(last.rpe) : '',
    hr: last && typeof last.avgHr === 'number' ? String(last.avgHr) : '',
    km: last && typeof last.distanceKm === 'number' ? String(last.distanceKm) : '',
    notes: '',
    // Как и остальные поля — «повторяем последнее». Это дисциплина ПОЛЬЗОВАТЕЛЯ,
    // а не догадка движка; чип рядом позволяет сменить в один тап.
    sport: sanitizeCardioSport(last?.sport),
  };
};

export const AddCardioModal: React.FC<AddCardioModalProps> = ({ open, onClose, onSave }) => {
  const locale = useLocale();
  const [draft, setDraft, resetDraft] = useDiaryDraft<CardioDraft>(CARDIO_DRAFT_KEY, initialDraft);
  const [error, setError] = useState<string | null>(null);

  const prev = useMemo(() => {
    try {
      const log = (() => {
        const raw = localStorage.getItem('he_cardio_sessions');
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      })();
      if (!log.length) return null;
      const sorted = [...log].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      return sorted[0] as any;
    } catch {
      return null;
    }
  }, [open]);

  const existing = useMemo(() => {
    try {
      const raw = localStorage.getItem('he_cardio_sessions');
      if (!raw) return null;
      const log = JSON.parse(raw);
      if (!Array.isArray(log)) return null;
      return log.find((e: any) => e.date === draft.date);
    } catch {
      return null;
    }
  }, [draft.date]);

  const warnings = useMemo(
    () => validateCardioLogFields({ rpe: draft.rpe, hr: draft.hr, km: draft.km, minutes: draft.durationMin }),
    [draft.rpe, draft.hr, draft.km, draft.durationMin],
  );
  const hasWarnings = Object.keys(warnings).length > 0;

  const handleSave = () => {
    const dur = Math.max(1, Math.min(600, Math.round(Number(draft.durationMin) || 30)));
    const entry = {
      id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      date: draft.date,
      type: draft.type,
      durationMin: dur,
      rpe: Number(draft.rpe) > 0 ? Number(draft.rpe) : undefined,
      avgHr: Number(draft.hr) > 0 ? Number(draft.hr) : undefined,
      distanceKm: Number(draft.km) > 0 ? Math.round(Number(draft.km) * 10) / 10 : undefined,
      completed: true,
      notes: draft.notes?.trim() || undefined,
      // Спринт 5.2/5.3: дисциплина + provenance (быстрый модал — тоже вход в дневник).
      sport: sanitizeCardioSport(draft.sport),
      source: 'manual',
    };
    commitModalSave(onSave, entry, () => {
      resetDraft();
      onClose();
    });
  };

  const lastDate = prev?.date ? String(prev.date) : undefined;
  const hasAnyData = draft.type && draft.durationMin;

  return (
    <DiaryModalShell
      open={open}
      onClose={onClose}
      title={pick(locale, 'Кардио-сессия', 'Cardio session')}
      icon={<NativeIcon name="activity" size={28} />}
      color={colors.primary}
      subtitle={
        existing
          ? pick(
              locale,
              `Запись за ${existing.date} будет заменена`,
              `Entry for ${formatProfileDate(String(existing.date), locale) || existing.date} will be replaced`,
            )
          : pick(locale, 'Тип, минуты, ЧСС, RPE, км', 'Type, minutes, HR, RPE, km')
      }
      width={420}
      onSubmit={handleSave}
      fill={{
        current:
          (draft.type && draft.durationMin ? 2 : 0) + (draft.rpe ? 1 : 0) + (draft.hr ? 1 : 0) + (draft.km ? 1 : 0),
        total: 5,
      }}
    >
      {hasWarnings && (
        <FormBanner tone="warning">
          {Object.values(warnings)
            .map((w) => pick(locale, w, CARDIO_WARNING_EN[w] ?? w))
            .join(' · ')}
        </FormBanner>
      )}

      <div
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 8, marginBottom: 8 }}
      >
        <label style={{ display: 'grid', gap: 4, fontSize: 11, color: colors.textMuted, fontWeight: 600 }}>
          {pick(locale, 'Дата', 'Date')}
          <input
            style={{ ...fieldInput, width: '100%' }}
            type="date"
            value={draft.date}
            onChange={(e) => setDraft((p) => ({ ...p, date: e.target.value }))}
          />
        </label>
        <div style={{ display: 'grid', gap: 4, fontSize: 11, color: colors.textMuted, fontWeight: 600 }}>
          <span>{pick(locale, 'Тип', 'Type')}</span>
          <div
            role="radiogroup"
            aria-label={pick(locale, 'Тип кардио', 'Cardio type')}
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
            data-cardio="modal-type"
          >
            {CARDIO_TYPES.map((t) => {
              const active = draft.type === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setDraft((p) => ({ ...p, type: t.id }))}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 12,
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    color: active ? '#fff' : colors.textMuted,
                    background: active ? withAlpha(t.color, '26') : 'rgba(255,255,255,0.05)',
                    border: `1px solid ${active ? t.color : 'rgba(255,255,255,0.14)'}`,
                  }}
                >
                  {active ? '✓ ' : ''}
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div
        style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}
        data-cardio="modal-sport"
      >
        <span style={{ fontSize: 11, color: colors.textMuted, fontWeight: 600 }}>
          {pick(locale, 'Дисциплина:', 'Discipline:')}
        </span>
        {CARDIO_SPORTS.map((s) => {
          const sportLabel = pick(locale, CARDIO_SPORT_RU[s], CARDIO_SPORT_EN[s] ?? CARDIO_SPORT_RU[s]);
          return (
            <button
              key={s}
              type="button"
              data-sport={s}
              onClick={() => setDraft((p) => ({ ...p, sport: s }))}
              aria-pressed={sanitizeCardioSport(draft.sport) === s}
              aria-label={`${pick(locale, 'Дисциплина:', 'Discipline:')} ${sportLabel}`}
              style={{
                minHeight: 44,
                padding: '0 12px',
                borderRadius: 12,
                fontSize: 12,
                fontWeight: 600,
                color: '#fff',
                cursor: 'pointer',
                background:
                  sanitizeCardioSport(draft.sport) === s ? withAlpha(colors.primary, '29') : 'rgba(255,255,255,0.05)',
                border: `1px solid ${sanitizeCardioSport(draft.sport) === s ? withAlpha(colors.primary, '73') : 'rgba(255,255,255,0.14)'}`,
              }}
            >
              {sanitizeCardioSport(draft.sport) === s ? '✓ ' : ''}
              {sportLabel}
            </button>
          );
        })}
      </div>

      <div
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(100px,1fr))', gap: 8, marginBottom: 8 }}
      >
        <label style={{ display: 'grid', gap: 4, fontSize: 11, color: colors.textMuted, fontWeight: 600 }}>
          {pick(locale, 'Минуты', 'Minutes')}
          <input
            style={{ ...fieldInput, width: '100%' }}
            type="number"
            min="1"
            max="600"
            value={draft.durationMin}
            onChange={(e) => setDraft((p) => ({ ...p, durationMin: e.target.value }))}
            placeholder="30"
          />
        </label>
        <label style={{ display: 'grid', gap: 4, fontSize: 11, color: colors.textMuted, fontWeight: 600 }}>
          RPE (1–10)
          <input
            style={{ ...fieldInput, width: '100%' }}
            type="number"
            min="1"
            max="10"
            value={draft.rpe}
            onChange={(e) => setDraft((p) => ({ ...p, rpe: e.target.value }))}
            placeholder="7"
          />
        </label>
        <label style={{ display: 'grid', gap: 4, fontSize: 11, color: colors.textMuted, fontWeight: 600 }}>
          {pick(locale, 'ЧСС', 'HR')}
          <input
            style={{ ...fieldInput, width: '100%' }}
            type="number"
            min="50"
            max="220"
            value={draft.hr}
            onChange={(e) => setDraft((p) => ({ ...p, hr: e.target.value }))}
            placeholder="140"
          />
        </label>
        <label style={{ display: 'grid', gap: 4, fontSize: 11, color: colors.textMuted, fontWeight: 600 }}>
          {pick(locale, 'Км', 'Km')}
          <input
            style={{ ...fieldInput, width: '100%' }}
            type="number"
            step="0.1"
            min="0"
            max="100"
            value={draft.km}
            onChange={(e) => setDraft((p) => ({ ...p, km: e.target.value }))}
            placeholder="5"
          />
        </label>
      </div>

      <label style={{ display: 'grid', gap: 4, fontSize: 11, color: colors.textMuted, fontWeight: 600, marginTop: 4 }}>
        {pick(locale, 'Заметка', 'Note')}
        <textarea
          style={{ ...fieldInput, width: '100%', minHeight: 50, resize: 'vertical' }}
          value={draft.notes}
          onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
          placeholder={pick(locale, 'Ощущения, маршрут, темп...', 'How you felt, route, pace...')}
        />
      </label>
    </DiaryModalShell>
  );
};
