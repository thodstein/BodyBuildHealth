/**
 * body-measurements-modal.tsx — модалка добавления веса и замеров тела.
 * Подсказки «было N», повтор прошлых замеров, фото до/после (сжатие),
 * спарклайн веса за 7 дней.
 * Presets: быстрые наборы замеров (Торс/Руки/Ноги/Состав/Полный).
 */
import React, { useLayoutEffect, useMemo, useState } from 'react';
import { colors, withAlpha } from './ui';
import { todayIso } from './diary-helpers';
import { getWeightLog } from '../../../engines/profile-store';
import { toastStore } from '../../../core/toast';
import { useProfileRefresh } from '../../../core/profile-manager';
import { formatWeightDelta } from '../../../core/profile-units';
import {
  formatWeight,
  getProfileUnits,
  heightInputUnitLabel,
  lengthFromDisplay,
  lengthToDisplay,
  weightFromDisplay,
  weightToDisplay,
  weightUnitLabel,
  type ProfileUnits,
} from './diary-units';
import {
  DiaryModalShell,
  SectionCard,
  TextField,
  StepperInput,
  FormBanner,
  fieldInput,
  fieldLabel,
  lastEntryOf,
  findByDate,
  useDiaryDraft,
  TodayChip,
  RepeatLastChip,
  daysSince,
  commitModalSave,
  type DiarySaveResult,
} from './diary-modals';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';

/* ── Модалка веса и замеров ── */

type MeasureKind = 'length' | 'weight' | 'percent';

const MEASURE_GROUPS: {
  title: string;
  icon: NativeIconName;
  fields: { key: string; label: string; unit: string; kind: MeasureKind }[];
}[] = [
  {
    title: 'Торс',
    icon: 'user',
    fields: [
      { key: 'waistCm', label: 'Талия', unit: 'см', kind: 'length' },
      { key: 'chestCm', label: 'Грудь', unit: 'см', kind: 'length' },
      { key: 'hipCm', label: 'Бёдра', unit: 'см', kind: 'length' },
      { key: 'shoulderCm', label: 'Плечи', unit: 'см', kind: 'length' },
      { key: 'neckCm', label: 'Шея', unit: 'см', kind: 'length' },
    ],
  },
  {
    title: 'Руки',
    icon: 'dumbbell',
    fields: [
      { key: 'bicepLeftCm', label: 'Бицепс L', unit: 'см', kind: 'length' },
      { key: 'bicepRightCm', label: 'Бицепс R', unit: 'см', kind: 'length' },
      { key: 'forearmLeftCm', label: 'Предплечье L', unit: 'см', kind: 'length' },
      { key: 'forearmRightCm', label: 'Предплечье R', unit: 'см', kind: 'length' },
    ],
  },
  {
    title: 'Ноги',
    icon: 'move',
    fields: [
      { key: 'thighLeftCm', label: 'Бедро L', unit: 'см', kind: 'length' },
      { key: 'thighRightCm', label: 'Бедро R', unit: 'см', kind: 'length' },
      { key: 'calfLeftCm', label: 'Икра L', unit: 'см', kind: 'length' },
      { key: 'calfRightCm', label: 'Икра R', unit: 'см', kind: 'length' },
    ],
  },
  {
    title: 'Состав тела',
    icon: 'layers',
    fields: [
      { key: 'bodyFat', label: 'Жир', unit: '%', kind: 'percent' },
      { key: 'muscleMass', label: 'Мышцы', unit: 'кг', kind: 'weight' },
      { key: 'waterMass', label: 'Вода', unit: '%', kind: 'percent' },
    ],
  },
];

/** Вид величины по ключу поля черновика (вес/длина конвертируются, % — нет). */
const FIELD_KINDS: Record<string, MeasureKind> = { weight: 'weight' };
for (const group of MEASURE_GROUPS) {
  for (const f of group.fields) FIELD_KINDS[f.key] = f.kind;
}

const isImperial = (units: ProfileUnits): boolean => units === 'imperial';

/** Канонический кг → строка ввода в единицах профиля (метрика — как раньше, без изменений). */
const weightInputFromCanonical = (kg: number, units: ProfileUnits): string => {
  if (!Number.isFinite(kg)) return '';
  return isImperial(units) ? String(weightToDisplay(kg, units)) : String(kg);
};

/** Канонические см → строка ввода в единицах профиля. */
const lengthInputFromCanonical = (cm: number, units: ProfileUnits): string => {
  if (!Number.isFinite(cm)) return '';
  return isImperial(units) ? String(lengthToDisplay(cm, units)) : String(cm);
};

/** Введённый вес (кг или lb) → канонические кг (в метрике — ровно Number, как раньше). */
const weightFromInput = (raw: string | undefined, units: ProfileUnits): number => {
  const n = Number(raw);
  if (!Number.isFinite(n)) return n;
  return isImperial(units) ? weightFromDisplay(n, units) : n;
};

/** Введённая длина (см или дюймы) → канонические см. */
const lengthFromInput = (raw: string | undefined, units: ProfileUnits): number => {
  const n = Number(raw);
  if (!Number.isFinite(n)) return n;
  return isImperial(units) ? lengthFromDisplay(n, units) : n;
};

const measureUnitLabel = (f: { kind: MeasureKind; unit: string }, units: ProfileUnits): string => {
  if (f.kind === 'length') return heightInputUnitLabel(units);
  if (f.kind === 'weight') return weightUnitLabel(units);
  return f.unit;
};

/** Каноническое значение поля прошлой записи → строка ввода в текущих единицах. */
const measureDisplayInput = (key: string, value: number, units: ProfileUnits): string => {
  const kind = FIELD_KINDS[key];
  if (kind === 'length') return lengthInputFromCanonical(value, units);
  if (kind === 'weight') return weightInputFromCanonical(value, units);
  return String(value);
};

/** Пересчитать строки черновика при смене единиц профиля (метрика ↔ империал). */
const convertDraftValues = (
  values: Record<string, string>,
  from: ProfileUnits,
  to: ProfileUnits,
): Record<string, string> => {
  if (from === to) return values;
  const next: Record<string, string> = { ...values };
  for (const [key, raw] of Object.entries(values)) {
    if (!raw) continue;
    if (!Number.isFinite(Number(raw))) continue;
    const kind = FIELD_KINDS[key];
    if (kind === 'length') {
      next[key] = lengthInputFromCanonical(lengthFromInput(raw, from), to);
    } else if (kind === 'weight') {
      next[key] = weightInputFromCanonical(weightFromInput(raw, from), to);
    }
  }
  return next;
};

/* ── Пресеты замеров: быстрые наборы полей ── */
const MEASURE_PRESETS: { id: string; label: string; icon: NativeIconName; fields: string[] }[] = [
  { id: 'full', label: 'Полный', icon: 'grid', fields: MEASURE_GROUPS.flatMap((g) => g.fields.map((f) => f.key)) },
  { id: 'torso', label: 'Торс', icon: 'user', fields: ['waistCm', 'chestCm', 'hipCm', 'shoulderCm', 'neckCm'] },
  {
    id: 'arms',
    label: 'Руки',
    icon: 'dumbbell',
    fields: ['bicepLeftCm', 'bicepRightCm', 'forearmLeftCm', 'forearmRightCm'],
  },
  { id: 'legs', label: 'Ноги', icon: 'move', fields: ['thighLeftCm', 'thighRightCm', 'calfLeftCm', 'calfRightCm'] },
  { id: 'bodycomp', label: 'Состав', icon: 'layers', fields: ['bodyFat', 'muscleMass', 'waterMass'] },
  { id: 'quick', label: 'Минимум', icon: 'zap', fields: ['waistCm', 'chestCm', 'bodyFat'] },
];

interface WeightDraft {
  date: string;
  values: Record<string, string>;
  notes: string;
  photos: string[];
  timeOfDay?: 'morning' | 'evening';
  /** Единицы, в которых записаны строки values; отсутствие = legacy-черновик в метрике. */
  units?: ProfileUnits;
}

/**
 * Синхронизирует черновик с единицами профиля: initial/legacy-черновик хранит
 * канонические кг/см (units: 'metric'), при империале пересчитывает строки в lb/дюймы
 * один раз (и обратно при смене настройки), не трогая ввод пользователя в тех же единицах.
 */
function useDraftUnitsSync(
  draft: WeightDraft,
  setDraft: React.Dispatch<React.SetStateAction<WeightDraft>>,
  units: ProfileUnits,
): void {
  useLayoutEffect(() => {
    const from = draft.units ?? 'metric';
    if (from === units) return;
    setDraft((p) => {
      const prev = p.units ?? 'metric';
      if (prev === units) return p;
      return { ...p, values: convertDraftValues(p.values, prev, units), units };
    });
  }, [units, draft.units, setDraft]);
}

export const AddBodyMeasurementsModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onSave: (e: any) => DiarySaveResult;
}> = ({ open, onClose, onSave }) => {
  const initial = (): WeightDraft => {
    const last = lastEntryOf(getWeightLog() as { date?: string }[]);
    let fallbackWeight = '80';
    try {
      const raw = localStorage.getItem('he_profile_v2');
      if (raw) {
        const profile = JSON.parse(raw);
        // Канон хранения — { settings: { personal: … } }; плоский personal — legacy.
        const personal = profile?.settings?.personal ?? profile?.personal;
        const pw = Number(personal?.weight);
        if (Number.isFinite(pw) && pw > 0) fallbackWeight = String(pw);
      }
    } catch {
      /* ignore */
    }
    return {
      date: todayIso(),
      values: {
        weight:
          last && typeof (last as Record<string, unknown>).weight === 'number'
            ? String((last as Record<string, unknown>).weight)
            : fallbackWeight,
      },
      notes: '',
      photos: [],
      timeOfDay: 'morning',
      units: 'metric',
    };
  };
  const [draft, setDraft, resetDraft] = useDiaryDraft<WeightDraft>('he_draft_weight', initial);
  useProfileRefresh();
  const units = getProfileUnits();
  useDraftUnitsSync(draft, setDraft, units);
  const [activePreset, setActivePreset] = useState<string>('full');
  const MAX_PHOTOS = 5;
  const MAX_SIZE_MB = 2;

  const notify = (msg: string, type: 'success' | 'warning' | 'error' = 'warning') => {
    toastStore[type](msg);
  };

  const applyPreset = (presetId: string) => {
    if (!MEASURE_PRESETS.some((p) => p.id === presetId)) return;
    // Пресет меняет только видимый набор полей — уже введённые значения не стираем.
    setActivePreset(presetId);
  };

  const prev = useMemo(() => {
    try {
      const log = getWeightLog();
      if (!log.length) return null;
      const sorted = [...log].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      return sorted[0] as unknown as Record<string, unknown> | null;
    } catch {
      return null;
    }
  }, [open]);

  const weightEntered = Number(draft.values.weight);
  const weightCanonical = weightFromInput(draft.values.weight, units);
  const prevWeight = typeof prev?.weight === 'number' ? prev.weight : null;
  const weightDelta = Number.isFinite(weightCanonical) && prevWeight !== null ? weightCanonical - prevWeight : null;
  const weightInvalid = draft.values.weight === '' || !Number.isFinite(weightEntered) || weightEntered <= 0;
  const weightDeltaLabel =
    weightDelta === null
      ? undefined
      : units === 'metric'
        ? `${weightDelta >= 0 ? '+' : ''}${weightDelta.toFixed(1)} кг`
        : formatWeightDelta(weightDelta, units);

  const allMeasureFields = MEASURE_GROUPS.flatMap((g) => g.fields);
  const filledMeasures = allMeasureFields.filter((f) => {
    const v = draft.values[f.key];
    return v !== undefined && v !== '' && Number.isFinite(Number(v));
  }).length;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const remaining = MAX_PHOTOS - draft.photos.length;
    if (remaining <= 0) {
      notify(`Максимум ${MAX_PHOTOS} фото на запись`);
      return;
    }
    const toProcess = files.slice(0, remaining);
    try {
      const compressed = await Promise.all(toProcess.map((file) => compressImage(file, 800, 0.7)));
      setDraft((p) => ({ ...p, photos: [...p.photos, ...compressed].slice(0, MAX_PHOTOS) }));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Не удалось сжать фото');
    }
    e.target.value = '';
  };

  const removePhoto = (index: number) => {
    setDraft((p) => ({ ...p, photos: p.photos.filter((_, i) => i !== index) }));
  };

  const setValue = (key: string, v: string) => setDraft((p) => ({ ...p, values: { ...p.values, [key]: v }, units }));

  const fillFromLast = () => {
    if (!prev) return;
    const values: Record<string, string> = {};
    for (const group of MEASURE_GROUPS) {
      for (const f of group.fields) {
        const v = prev[f.key];
        if (typeof v === 'number') values[f.key] = measureDisplayInput(f.key, v, units);
      }
    }
    if (typeof prev.weight === 'number') values.weight = weightInputFromCanonical(prev.weight, units);
    setDraft((p) => ({ ...p, values: { ...values }, units }));
  };

  const save = () => {
    if (!draft.date || weightInvalid) return;
    const entry: Record<string, unknown> = {
      date: draft.date,
      notes: draft.notes.trim() || undefined,
      photos: draft.photos.length ? draft.photos : undefined,
      timeOfDay: draft.timeOfDay,
    };
    for (const group of MEASURE_GROUPS) {
      for (const f of group.fields) {
        const v = draft.values[f.key];
        if (!v) continue;
        const n = Number(v);
        if (!Number.isFinite(n)) continue;
        if (f.kind === 'length') entry[f.key] = lengthFromInput(v, units);
        else if (f.kind === 'weight') entry[f.key] = weightFromInput(v, units);
        else entry[f.key] = n;
      }
    }
    entry.weight = weightFromInput(draft.values.weight, units);
    commitModalSave(onSave, entry, () => {
      resetDraft();
      onClose();
    });
  };

  const spark = useMemo(
    () =>
      getWeightLog()
        .slice(-7)
        .map((e) => (typeof e.weight === 'number' ? e.weight : null)),
    [open],
  );

  const lastDate = prev?.date ? String(prev.date) : undefined;
  const existing = useMemo(() => findByDate(getWeightLog() as { date?: string }[], draft.date), [open, draft.date]);

  return (
    <DiaryModalShell
      open={open}
      onClose={onClose}
      title="Вес и замеры тела"
      icon={<NativeIcon name="kettlebell" size={28} />}
      color={colors.primary}
      subtitle="Прошлые значения подсказывают, что измерять"
      width={460}
      onSubmit={save}
      spark={{ data: spark, color: colors.primary }}
      stale={lastDate ? { days: daysSince(lastDate) ?? 0 } : null}
      fill={{ current: (weightInvalid ? 0 : 1) + filledMeasures, total: 1 + allMeasureFields.length }}
    >
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, alignItems: 'stretch' }}>
        <div style={{ flex: 1 }}>
          <TextField
            label="Дата"
            value={draft.date}
            onChange={(v) => setDraft((p) => ({ ...p, date: v }))}
            type="date"
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <span style={{ ...fieldLabel, marginBottom: 4 }}>Время</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['morning', 'evening'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setDraft((p) => ({ ...p, timeOfDay: t }))}
                aria-pressed={draft.timeOfDay === t}
                style={{
                  border: `1px solid ${draft.timeOfDay === t ? colors.primary : 'rgba(255,255,255,0.18)'}`,
                  background: draft.timeOfDay === t ? withAlpha(colors.primary, '29') : 'rgba(255,255,255,0.04)',
                  color: draft.timeOfDay === t ? colors.primary : '#ffffff',
                  borderRadius: 10,
                  padding: '7px 9px',
                  cursor: 'pointer',
                  fontSize: 11,
                  lineHeight: 1,
                  fontWeight: 700,
                  minHeight: 44,
                }}
              >
                {t === 'morning' ? '🌅 Утро' : '🌙 Вечер'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Пресеты замеров ── */}
      <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ ...fieldLabel, fontSize: 11 }}>Набор:</span>
        {MEASURE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p.id)}
            aria-pressed={activePreset === p.id}
            style={{
              border: `1px solid ${activePreset === p.id ? colors.primary : 'rgba(255,255,255,0.12)'}`,
              background:
                activePreset === p.id
                  ? `linear-gradient(135deg, ${withAlpha(colors.primary, '42')}, ${withAlpha(colors.primary, '1a')})`
                  : 'rgba(255,255,255,0.04)',
              boxShadow: activePreset === p.id ? `0 4px 14px ${withAlpha(colors.primary, '38')}` : 'none',
              color: activePreset === p.id ? '#fff' : '#ffffff',
              borderRadius: 999,
              padding: '7px 13px',
              cursor: 'pointer',
              fontSize: 11.5,
              lineHeight: 1.2,
              fontWeight: activePreset === p.id ? 800 : 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              minHeight: 44,
            }}
            title={p.label}
          >
            {p.icon && (
              <span style={{ display: 'inline-flex' }}>
                <NativeIcon name={p.icon} size={12} />
              </span>
            )}{' '}
            {p.label}
          </button>
        ))}
      </div>

      {weightInvalid && <FormBanner tone="error">Вес обязателен — введите число больше 0</FormBanner>}
      {existing && (
        <FormBanner tone="warning">
          Запись за {existing.date} уже есть:{' '}
          {typeof (existing as Record<string, unknown>).weight === 'number'
            ? formatWeight((existing as Record<string, unknown>).weight as number, units)
            : 'замеры'}{' '}
          — при сохранении будет заменена
        </FormBanner>
      )}

      {prev && (
        <div style={{ marginBottom: 10 }}>
          <RepeatLastChip label={`Повторить прошлые замеры (${String(prev.date || '')})`} onClick={fillFromLast} />
        </div>
      )}

      <SectionCard
        icon={<NativeIcon name="kettlebell" size={16} />}
        title="Вес"
        color={colors.primary}
        badge={weightDeltaLabel}
      >
        <StepperInput
          value={draft.values.weight || ''}
          onChange={(v) => setValue('weight', v)}
          step={0.1}
          min={weightToDisplay(20, units)}
          max={weightToDisplay(400, units)}
          unit={weightUnitLabel(units)}
          large
          invalid={weightInvalid}
          ariaLabel={`Вес, ${weightUnitLabel(units)}`}
        />
        {prevWeight !== null && (
          <div
            style={{
              fontSize: 11,
              color: 'rgba(255,255,255,0.6)',
              marginTop: 8,
              textAlign: 'center',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            Прошлый вес: {formatWeight(prevWeight, units)} · {prev && prev.date ? String(prev.date) : ''}
          </div>
        )}
      </SectionCard>

      {MEASURE_GROUPS.map((g) => {
        const activeFields = MEASURE_PRESETS.find((p) => p.id === activePreset)?.fields || [];
        const visibleFields = g.fields.filter((f) => activeFields.includes(f.key));
        if (!visibleFields.length) return null;
        return (
          <SectionCard
            key={g.title}
            icon={<NativeIcon name={g.icon} size={16} />}
            title={g.title}
            color={colors.primary}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {visibleFields.map((f) => {
                const prevVal = typeof prev?.[f.key] === 'number' ? (prev[f.key] as number) : null;
                return (
                  <div key={f.key}>
                    <TextField
                      label={f.label}
                      value={draft.values[f.key] || ''}
                      onChange={(v) => setValue(f.key, v)}
                      type="number"
                      min={0}
                      step={0.1}
                      unit={measureUnitLabel(f, units)}
                      hint={prevVal !== null ? `было ${measureDisplayInput(f.key, prevVal, units)}` : undefined}
                    />
                  </div>
                );
              })}
            </div>
          </SectionCard>
        );
      })}

      <SectionCard icon={<NativeIcon name="file" size={16} />} title="Заметка и фото" color={colors.primary}>
        <textarea
          value={draft.notes}
          onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
          style={{ ...fieldInput, minHeight: 52, resize: 'vertical' }}
          placeholder="Заметка"
        />
        <div style={{ marginTop: 10 }}>
          <label style={fieldLabel}>
            📷 Фото ({draft.photos.length}/{MAX_PHOTOS}, до {MAX_SIZE_MB}Мб каждое)
          </label>
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={handlePhotoUpload}
            style={{ ...fieldInput, padding: '9px' }}
          />
          {draft.photos.length > 0 && (
            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              {draft.photos.map((src, i) => (
                <div
                  key={i}
                  style={{
                    position: 'relative',
                    width: 84,
                    height: 84,
                    borderRadius: 14,
                    overflow: 'hidden',
                    border: '1px solid rgba(255,255,255,0.16)',
                    boxShadow: '0 4px 14px rgba(0,0,0,0.35)',
                  }}
                >
                  <img
                    src={src}
                    alt=""
                    decoding="async"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <button
                    type="button"
                    onClick={() => removePhoto(i)}
                    aria-label="Удалить фото"
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      background: 'rgba(239,68,68,0.85)',
                      color: '#fff',
                      border: '1px solid rgba(255,255,255,0.25)',
                      borderRadius: 10,
                      width: 44,
                      height: 44,
                      minWidth: 44,
                      minHeight: 44,
                      cursor: 'pointer',
                      fontSize: 14,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </SectionCard>
    </DiaryModalShell>
  );
};

/* ── Быстрый ввод ТОЛЬКО веса (упрощённая модалка) ── */
export const AddWeightModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onSave: (e: any) => DiarySaveResult;
}> = ({ open, onClose, onSave }) => {
  const initial = (): WeightDraft => {
    const last = lastEntryOf(getWeightLog() as { date?: string }[]);
    let fallbackWeight = '80';
    try {
      const raw = localStorage.getItem('he_profile_v2');
      if (raw) {
        const profile = JSON.parse(raw);
        // Канон хранения — { settings: { personal: … } }; плоский personal — legacy.
        const personal = profile?.settings?.personal ?? profile?.personal;
        const pw = Number(personal?.weight);
        if (Number.isFinite(pw) && pw > 0) fallbackWeight = String(pw);
      }
    } catch {
      /* ignore */
    }
    return {
      date: todayIso(),
      values: {
        weight:
          last && typeof (last as Record<string, unknown>).weight === 'number'
            ? String((last as Record<string, unknown>).weight)
            : fallbackWeight,
      },
      notes: '',
      photos: [],
      timeOfDay: 'morning',
      units: 'metric',
    };
  };
  const [draft, setDraft, resetDraft] = useDiaryDraft<WeightDraft>('he_draft_weight_quick', initial);
  useProfileRefresh();
  const units = getProfileUnits();
  useDraftUnitsSync(draft, setDraft, units);

  const prev = useMemo(() => {
    try {
      const log = getWeightLog();
      if (!log.length) return null;
      const sorted = [...log].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      return sorted[0] as unknown as Record<string, unknown> | null;
    } catch {
      return null;
    }
  }, [open]);

  const weightEntered = Number(draft.values.weight);
  const weightCanonical = weightFromInput(draft.values.weight, units);
  const prevWeight = typeof prev?.weight === 'number' ? prev.weight : null;
  const weightDelta = Number.isFinite(weightCanonical) && prevWeight !== null ? weightCanonical - prevWeight : null;
  const weightInvalid = draft.values.weight === '' || !Number.isFinite(weightEntered) || weightEntered <= 0;
  const weightDeltaText =
    weightDelta === null
      ? ''
      : `${
          units === 'metric'
            ? `${weightDelta > 0 ? '+' : ''}${weightDelta.toFixed(1)} кг`
            : formatWeightDelta(weightDelta, units)
        } от прошлого замера`;

  const handleSave = () => {
    if (weightInvalid) return;
    const entry = {
      date: draft.date,
      weight: weightFromInput(draft.values.weight, units),
      notes: draft.notes,
      timeOfDay: draft.timeOfDay,
    };
    commitModalSave(onSave, entry, () => {
      resetDraft();
      onClose();
    });
  };

  const spark = useMemo(
    () =>
      getWeightLog()
        .slice(-7)
        .map((e) => (typeof e.weight === 'number' ? e.weight : null)),
    [open],
  );

  const lastDate = prev?.date ? String(prev.date) : undefined;
  const existing = useMemo(() => findByDate(getWeightLog() as { date?: string }[], draft.date), [open, draft.date]);

  return (
    <DiaryModalShell
      open={open}
      onClose={onClose}
      title="Быстрый ввод веса"
      icon={<NativeIcon name="kettlebell" size={28} />}
      color={colors.primary}
      subtitle={existing ? `Запись за ${existing.date} будет заменена` : 'Только вес, дата, время, заметка'}
      width={400}
      onSubmit={handleSave}
      spark={{ data: spark, color: colors.primary }}
      stale={lastDate ? { days: daysSince(lastDate) ?? 0 } : null}
      fill={{ current: weightInvalid ? 0 : 1, total: 1 }}
    >
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, alignItems: 'stretch' }}>
        <div style={{ flex: 1 }}>
          <TextField
            label="Дата"
            value={draft.date}
            onChange={(v) => setDraft((p) => ({ ...p, date: v }))}
            type="date"
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <span style={{ ...fieldLabel, marginBottom: 4 }}>Время</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['morning', 'evening'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setDraft((p) => ({ ...p, timeOfDay: t }))}
                aria-pressed={draft.timeOfDay === t}
                style={{
                  border: `1px solid ${draft.timeOfDay === t ? colors.primary : 'rgba(255,255,255,0.18)'}`,
                  background: draft.timeOfDay === t ? withAlpha(colors.primary, '29') : 'rgba(255,255,255,0.04)',
                  color: draft.timeOfDay === t ? colors.primary : '#ffffff',
                  borderRadius: 10,
                  padding: '7px 9px',
                  cursor: 'pointer',
                  fontSize: 11,
                  lineHeight: 1,
                  fontWeight: 700,
                  minHeight: 44,
                }}
              >
                {t === 'morning' ? '🌅 Утро' : '🌙 Вечер'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <TextField
        label={`Вес (${weightUnitLabel(units)})`}
        value={draft.values.weight}
        onChange={(v) => setDraft((p) => ({ ...p, values: { ...p.values, weight: v }, units }))}
        type="number"
        step={0.1}
        min={weightToDisplay(1, units)}
        placeholder={String(weightToDisplay(80, units))}
        invalid={weightInvalid}
      />

      {weightInvalid && <FormBanner tone="error">Вес обязателен — введите число больше 0</FormBanner>}

      {weightDelta !== null && (
        <div
          style={{
            marginTop: 8,
            fontSize: 12,
            color: weightDelta > 0 ? '#ef4444' : weightDelta < 0 ? colors.primary : '#ffffff',
          }}
        >
          {weightDeltaText}
        </div>
      )}

      <TextField
        label="Заметка"
        value={draft.notes}
        onChange={(v) => setDraft((p) => ({ ...p, notes: v }))}
        placeholder="Комментарий..."
      />
    </DiaryModalShell>
  );
};

const compressImage = (file: File, maxDim = 800, quality = 0.7): Promise<string> => {
  return new Promise((resolve, reject) => {
    if (file.size > 2 * 1024 * 1024) {
      reject(new Error(`Файл ${file.name} > 2Мб`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No canvas'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
};
