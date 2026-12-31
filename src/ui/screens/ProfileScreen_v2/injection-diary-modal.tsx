/**
 * injection-diary-modal.tsx — модалка добавления записи инъекции.
 * Ассистент ротации зон (самая давно использованная), память дозы по препарату,
 * чипы последних препаратов, шкалы боли/PIP/отёка.
 */
import React, { useMemo } from 'react';
import { colors, BoolChip } from './ui';
import { NativeIcon } from '../../native/NativeIcons';
import { todayIso } from './diary-helpers';
import { pick, useLocale, formatProfileDate, type Locale } from './profile-i18n';
import {
  INJECTION_ZONES,
  NEEDLE_GAUGES,
  TECHNIQUES,
  getSuggestedZoneSide,
  getZoneCompatibilityIssues,
} from '../../../engines/injection-diary.engine';
import {
  DiaryModalShell,
  SectionCard,
  ScalePicker,
  TextField,
  FormBanner,
  btnGhost,
  btnPrimary,
  fieldInput,
  readDiaryEntries,
  lastEntryOf,
  findByDateAndSubstance,
  useDiaryDraft,
  TodayChip,
  RepeatLastChip,
  daysSince,
  commitModalSave,
  type DiarySaveResult,
} from './diary-modals';

/* ── Модалка инъекции ── */

const COMMON_INJECTIONS = [
  'Тестостерон энантат',
  'Тестостерон пропионат',
  'Сустанон-250',
  'Нандролон деканоат',
  'Тренболон ацетат',
  'Станазолол',
  'Мастерон',
  'Примоболан',
  'GH (соматропин)',
  'IGF-1',
];

const ZONE_EN: Record<string, string> = {
  glute_dorsal: 'Glute (dorsal)',
  glute_ventral: 'Ventrogluteal',
  quadriceps_l: 'Left quadriceps',
  quadriceps_r: 'Right quadriceps',
  deltoid_l: 'Left deltoid',
  deltoid_r: 'Right deltoid',
  pectoral_l: 'Left pectoral',
  pectoral_r: 'Right pectoral',
  triceps_l: 'Left triceps',
  triceps_r: 'Right triceps',
  biceps_l: 'Left biceps',
  biceps_r: 'Right biceps',
  calves_l: 'Left calves',
  calves_r: 'Right calves',
  abdominal: 'Abdomen (subq)',
};

const ZONE_EN_BY_RU: Record<string, string> = Object.fromEntries(
  INJECTION_ZONES.map((z) => [z.label, ZONE_EN[z.id] ?? z.label]),
);

const TECHNIQUE_EN: Record<string, string> = {
  im: 'IM (oil)',
  subq: 'Subq (water)',
  im_water: 'IM (water)',
  subq_oil: 'Subq (oil, rare)',
};

const COMMON_INJECTIONS_EN: Record<string, string> = {
  'Тестостерон энантат': 'Testosterone enanthate',
  'Тестостерон пропионат': 'Testosterone propionate',
  'Сустанон-250': 'Sustanon-250',
  'Нандролон деканоат': 'Nandrolone decanoate',
  'Тренболон ацетат': 'Trenbolone acetate',
  Станазолол: 'Stanozolol',
  Мастерон: 'Masteron',
  Примоболан: 'Primobolan',
  'GH (соматропин)': 'GH (somatropin)',
  'IGF-1': 'IGF-1',
};

const translateCompatIssue = (issue: string, locale: Locale): string => {
  if (locale !== 'en') return issue;
  const zone = (name: string): string => ZONE_EN_BY_RU[name] ?? name;
  return issue
    .replace(
      /^Зона «(.+)» — только водные растворы, масляный в\/м не рекомендуется$/,
      (_, name: string) => `Zone “${zone(name)}” — water-based solutions only, oil-based IM not recommended`,
    )
    .replace(
      /^Объём (.+) мл превышает максимум (.+) мл для зоны «(.+)»$/,
      (_, vol: string, max: string, name: string) =>
        `Volume ${vol} ml exceeds the maximum ${max} ml for zone “${zone(name)}”`,
    )
    .replace(
      /^Зона «(.+)» — очень высокий риск, только для опытных \(малый объём, водные препараты\)$/,
      (_, name: string) =>
        `Zone “${zone(name)}” — very high risk, experienced users only (small volume, water-based preparations)`,
    );
};

const REACTION_KEYS = ['redness', 'lump', 'bruise', 'fever'] as const;
const REACTION_LABELS: Record<string, string> = {
  redness: 'Покраснение',
  lump: 'Уплотнение',
  bruise: 'Синяк',
  fever: 'Температура',
};
const REACTION_LABELS_EN: Record<string, string> = {
  redness: 'Redness',
  lump: 'Lump',
  bruise: 'Bruise',
  fever: 'Fever',
};

type InjRec = {
  date?: string;
  zone?: string;
  side?: string;
  substance?: string;
  dose?: string | number;
  [k: string]: unknown;
};
interface InjectionDraft {
  date: string;
  substance: string;
  dose: string;
  zone: string;
  side: 'left' | 'right';
  volumeMl: string;
  needleGauge: string;
  technique: string;
  painLevel: string;
  pipLevel: string;
  swelling: string;
  reactions: Record<string, boolean>;
  notes: string;
}

export const AddInjectionModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onSave: (e: any) => DiarySaveResult;
}> = ({ open, onClose, onSave }) => {
  const locale = useLocale();
  const initial = (): InjectionDraft => {
    const last = lastEntryOf(readDiaryEntries<InjRec>('he_injection_diary'));
    const lastSide = last?.side === 'right' ? ('right' as const) : ('left' as const);
    return {
      date: todayIso(),
      substance: '',
      dose: '',
      zone: typeof last?.zone === 'string' ? last.zone : 'glute_dorsal',
      side: lastSide === 'left' ? 'right' : 'left',
      volumeMl: '1',
      needleGauge: '23G',
      technique: 'im',
      painLevel: '0',
      pipLevel: '0',
      swelling: '0',
      reactions: { redness: false, lump: false, bruise: false, fever: false },
      notes: '',
    };
  };
  const [draft, setDraft, resetDraft] = useDiaryDraft<InjectionDraft>('he_draft_injection', initial);

  const allInjections = useMemo(() => readDiaryEntries<InjRec>('he_injection_diary'), [open]);
  const recent = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const e of allInjections) {
      const s = typeof e?.substance === 'string' ? e.substance.trim() : '';
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
    return out.slice(0, 8);
  }, [allInjections]);
  const lastRec = useMemo(() => lastEntryOf(allInjections), [allInjections]);

  const rotation = useMemo(() => getSuggestedZoneSide(allInjections as any[]), [allInjections]);

  const compatIssues = useMemo(
    () => getZoneCompatibilityIssues(draft.zone, draft.technique, Number(draft.volumeMl) || 0),
    [draft.zone, draft.technique, draft.volumeMl],
  );

  const lastDoseFor = (sub: string): string => {
    const e = lastEntryOf(allInjections.filter((x) => String(x?.substance || '').toLowerCase() === sub.toLowerCase()));
    const d = e?.dose;
    return d !== undefined && d !== null && d !== '' ? String(d) : '';
  };

  const setSubstanceSmart = (s: string) => {
    setDraft((p) => ({ ...p, substance: s, dose: p.dose ? p.dose : lastDoseFor(s) }));
  };

  const fillFromLast = () => {
    if (!lastRec) return;
    const side = lastRec.side === 'right' ? ('right' as const) : ('left' as const);
    setDraft((p) => ({
      ...p,
      substance: typeof lastRec.substance === 'string' ? lastRec.substance : p.substance,
      dose: lastRec.dose !== undefined && lastRec.dose !== null && lastRec.dose !== '' ? String(lastRec.dose) : p.dose,
      zone: typeof lastRec.zone === 'string' ? lastRec.zone : p.zone,
      side,
      volumeMl: typeof lastRec.volumeMl === 'number' ? String(lastRec.volumeMl) : p.volumeMl,
      needleGauge: typeof lastRec.needleGauge === 'string' ? lastRec.needleGauge : p.needleGauge,
      technique: typeof lastRec.technique === 'string' ? lastRec.technique : p.technique,
    }));
  };

  const substanceInvalid = !draft.substance.trim();
  const doseInvalid = !draft.dose.trim();

  const buildEntry = () => ({
    id: `inj_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    date: draft.date,
    substance: draft.substance.trim(),
    dose: draft.dose.trim(),
    zone: draft.zone,
    side: draft.side,
    volumeMl: Number(draft.volumeMl) || 0,
    needleGauge: draft.needleGauge,
    technique: draft.technique,
    painLevel: Number(draft.painLevel) || 0,
    pipLevel: Number(draft.pipLevel) || 0,
    swelling: Number(draft.swelling) || 0,
    redness: !!draft.reactions.redness,
    lump: !!draft.reactions.lump,
    bruise: !!draft.reactions.bruise,
    fever: !!draft.reactions.fever,
    notes: draft.notes.trim() || undefined,
  });

  const save = () => {
    if (!draft.date || substanceInvalid || doseInvalid) return;
    commitModalSave(onSave, buildEntry(), () => {
      resetDraft();
      onClose();
    });
  };

  const saveAndContinue = () => {
    if (!draft.date || substanceInvalid || doseInvalid) return;
    commitModalSave(onSave, buildEntry(), () => {
      resetDraft();
    });
  };

  const setScale = (key: 'painLevel' | 'pipLevel' | 'swelling') => (v: number) =>
    setDraft((p) => ({ ...p, [key]: String(v) }));

  const zoneLabel = (id: string) => {
    const z = INJECTION_ZONES.find((zone) => zone.id === id);
    return z ? pick(locale, z.label, ZONE_EN[z.id] ?? z.label) : id;
  };

  const existing = useMemo(
    () => findByDateAndSubstance<InjRec>(readDiaryEntries<InjRec>('he_injection_diary'), draft.date, draft.substance),
    [open, draft.date, draft.substance],
  );

  const spark = useMemo(
    () => allInjections.slice(-7).map((e) => (typeof e?.painLevel === 'number' ? e.painLevel : null)),
    [allInjections],
  );

  return (
    <DiaryModalShell
      open={open}
      onClose={onClose}
      title={pick(locale, 'Запись инъекции', 'Injection entry')}
      icon={<NativeIcon name="syringe" size={28} />}
      color="#f59e0b"
      subtitle={pick(locale, 'Препарат, доза и реакция места укола', 'Substance, dose and injection site reaction')}
      width={460}
      onSubmit={save}
      fill={{ current: 5 + (substanceInvalid ? 0 : 1) + (doseInvalid ? 0 : 1), total: 7 }}
      spark={{ data: spark, color: '#fbbf24' }}
      stale={lastRec ? { days: daysSince(lastRec.date) ?? 0 } : null}
      footer={
        <div
          style={{
            display: 'flex',
            gap: 10,
            padding: '16px 20px 20px',
            borderTop: '1px solid rgba(245,158,11,0.14)',
            flexShrink: 0,
            background: 'rgba(0,0,0,0.2)',
          }}
        >
          <div
            title={pick(
              locale,
              `Заполнено ${5 + (substanceInvalid ? 0 : 1) + (doseInvalid ? 0 : 1)}/7`,
              `Filled ${5 + (substanceInvalid ? 0 : 1) + (doseInvalid ? 0 : 1)}/7`,
            )}
            style={{ display: 'flex', alignItems: 'center', gap: 7, flex: 1, minWidth: 0, marginRight: 4 }}
          >
            <div
              style={{ flex: 1, height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, ((5 + (substanceInvalid ? 0 : 1) + (doseInvalid ? 0 : 1)) / 7) * 100)}%`,
                  borderRadius: 999,
                  background: 'linear-gradient(90deg, rgba(245,158,11,0.53), #f59e0b)',
                  transition: 'width 0.35s cubic-bezier(0.32, 0.72, 0.28, 1)',
                }}
              />
            </div>
            <span style={{ fontSize: 11, fontWeight: 800, color: colors.textMuted, whiteSpace: 'nowrap' }}>
              {5 + (substanceInvalid ? 0 : 1) + (doseInvalid ? 0 : 1)}/7
            </span>
          </div>
          <button type="button" className="dm-ghost-btn" onClick={onClose} style={btnGhost}>
            {pick(locale, 'Отмена', 'Cancel')}
          </button>
          <button
            type="button"
            className="dm-ghost-btn"
            onClick={saveAndContinue}
            disabled={substanceInvalid || doseInvalid || !draft.date}
            style={{ ...btnGhost, flex: 1.2, opacity: substanceInvalid || doseInvalid || !draft.date ? 0.5 : 1 }}
          >
            {pick(locale, 'Сохранить и ещё', 'Save and add another')}
          </button>
          <button type="submit" className="dm-primary-btn" style={btnPrimary('#f59e0b')}>
            {pick(locale, 'Сохранить →', 'Save →')}
          </button>
        </div>
      }
    >
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, alignItems: 'stretch' }}>
        <div style={{ flex: 1 }}>
          <TextField
            label={pick(locale, 'Дата', 'Date')}
            value={draft.date}
            onChange={(v) => setDraft((p) => ({ ...p, date: v }))}
            type="date"
          />
        </div>
        <TodayChip date={draft.date} onToday={() => setDraft((p) => ({ ...p, date: todayIso() }))} />
      </div>

      {substanceInvalid && (
        <FormBanner tone="error">
          {pick(locale, 'Укажите препарат (подсказки ниже)', 'Enter a substance (suggestions below)')}
        </FormBanner>
      )}
      {!substanceInvalid && doseInvalid && (
        <FormBanner tone="error">
          {pick(locale, 'Укажите дозу (например, «250 мг»)', 'Enter a dose (e.g. “250 mg”)')}
        </FormBanner>
      )}
      {existing && (
        <FormBanner tone="warning">
          {pick(
            locale,
            `Запись за ${existing.date} уже есть:`,
            `Entry for ${formatProfileDate(String(existing.date), locale) || existing.date} already exists:`,
          )}{' '}
          {typeof existing.substance === 'string' && existing.substance
            ? existing.substance
            : pick(locale, 'инъекция', 'injection')}
          {typeof existing.dose === 'string' && existing.dose
            ? ` ${existing.dose}`
            : typeof existing.dose === 'number'
              ? ` ${existing.dose}`
              : ''}{' '}
          {pick(locale, '— при сохранении будет заменена', '— it will be replaced on save')}
        </FormBanner>
      )}

      {compatIssues.slice(0, 2).map((issue) => (
        <FormBanner key={issue} tone="warning">
          {translateCompatIssue(issue, locale)}
        </FormBanner>
      ))}

      {rotation && (
        <button
          type="button"
          onClick={() => setDraft((p) => ({ ...p, zone: rotation.zone, side: rotation.side }))}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: '100%',
            padding: '10px 13px',
            borderRadius: 12,
            marginBottom: 10,
            cursor: 'pointer',
            fontSize: 12,
            fontWeight: 700,
            textAlign: 'left',
            background: 'rgba(245,158,11,0.10)',
            border: '1px solid rgba(245,158,11,0.4)',
            color: '#fbbf24',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
            transition: 'all 0.15s',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(245,158,11,0.18)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(245,158,11,0.10)';
          }}
        >
          <NativeIcon name="info" size={14} />
          <span style={{ flex: 1 }}>
            {pick(locale, 'Следующий укол: ', 'Next injection: ')}
            {zoneLabel(rotation.zone)},{' '}
            {rotation.side === 'left' ? pick(locale, 'левая', 'left') : pick(locale, 'правая', 'right')}
            {rotation.days >= 0
              ? pick(locale, ` · не использовалась ${rotation.days} дн.`, ` · unused for ${rotation.days} d`)
              : pick(locale, ' · ещё не использовалась', ' · not used yet')}{' '}
            {pick(locale, '— нажмите, чтобы применить', '— tap to apply')}
          </span>
        </button>
      )}

      <div style={{ marginBottom: 10 }}>
        <TextField
          label={pick(locale, 'Препарат', 'Substance')}
          value={draft.substance}
          onChange={setSubstanceSmart}
          placeholder={pick(locale, 'Тестостерон энантат', 'Testosterone enanthate')}
          accent="#f59e0b"
          invalid={substanceInvalid}
        />
        {(recent.length > 0 || COMMON_INJECTIONS.length > 0) && (
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
            {[
              ...recent.map((s) => ({ value: s, label: s })),
              ...COMMON_INJECTIONS.filter(
                (s) => !recent.includes(s) && !recent.includes(COMMON_INJECTIONS_EN[s] ?? s),
              ).map((s) => ({
                value: pick(locale, s, COMMON_INJECTIONS_EN[s] ?? s),
                label: pick(locale, s, COMMON_INJECTIONS_EN[s] ?? s),
              })),
            ]
              .slice(0, 12)
              .map(({ value: s, label }) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSubstanceSmart(s)}
                  style={{
                    padding: '7px 12px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: `1px solid ${draft.substance === s ? '#f59e0b' : 'rgba(255,255,255,0.1)'}`,
                    background: draft.substance === s ? 'rgba(245,158,11,0.16)' : 'rgba(255,255,255,0.03)',
                    color: draft.substance === s ? '#fbbf24' : colors.textMuted,
                    boxShadow: draft.substance === s ? '0 2px 8px rgba(245,158,11,0.22)' : undefined,
                    transition: 'all 0.15s',
                  }}
                >
                  {label}
                </button>
              ))}
          </div>
        )}
      </div>

      <div style={{ marginBottom: 10 }}>
        <TextField
          label={pick(locale, 'Доза', 'Dose')}
          value={draft.dose}
          onChange={(v) => setDraft((p) => ({ ...p, dose: v }))}
          placeholder={pick(locale, '250 мг / 1 мл / 100 IU', '250 mg / 1 ml / 100 IU')}
          accent="#f59e0b"
          invalid={doseInvalid}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
        <TextField
          label={pick(locale, 'Зона', 'Zone')}
          value={draft.zone}
          onChange={(v) => setDraft((p) => ({ ...p, zone: v }))}
          type="select"
          options={INJECTION_ZONES.map((i) => ({
            id: i.id,
            label: pick(locale, i.label, ZONE_EN[i.id] ?? i.label),
          }))}
        />
        <div>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span
              style={{
                fontSize: 12,
                color: colors.textMuted,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              {pick(locale, 'Сторона', 'Side')}
            </span>
            <div style={{ display: 'flex', gap: 4 }}>
              {(['left', 'right'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, side: s }))}
                  style={{
                    flex: 1,
                    minHeight: 48,
                    borderRadius: 12,
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 800,
                    border: `1px solid ${draft.side === s ? '#f59e0b' : colors.border}`,
                    background: draft.side === s ? 'rgba(245,158,11,0.16)' : 'rgba(255,255,255,0.03)',
                    color: draft.side === s ? '#fbbf24' : colors.textMuted,
                    boxShadow: draft.side === s ? '0 3px 12px rgba(245,158,11,0.25)' : undefined,
                    transition: 'all 0.15s',
                  }}
                >
                  {s === 'left' ? pick(locale, 'Л', 'L') : 'R'}
                </button>
              ))}
            </div>
          </label>
        </div>
        <TextField
          label={pick(locale, 'Объём (мл)', 'Volume (ml)')}
          value={draft.volumeMl}
          onChange={(v) => setDraft((p) => ({ ...p, volumeMl: v }))}
          type="number"
          min={0}
          step={0.1}
          unit={pick(locale, 'мл', 'ml')}
        />
        <TextField
          label={pick(locale, 'Игла', 'Needle')}
          value={draft.needleGauge}
          onChange={(v) => setDraft((p) => ({ ...p, needleGauge: v }))}
          type="select"
          options={NEEDLE_GAUGES.map((g) => ({ id: g, label: g }))}
        />
        <TextField
          label={pick(locale, 'Техника', 'Technique')}
          value={draft.technique}
          onChange={(v) => setDraft((p) => ({ ...p, technique: v }))}
          type="select"
          options={TECHNIQUES.map((t) => ({ id: t.id, label: pick(locale, t.label, TECHNIQUE_EN[t.id] ?? t.label) }))}
        />
      </div>

      <SectionCard
        icon={<NativeIcon name="pin" size={16} />}
        title={pick(locale, 'Боль в месте укола', 'Injection site pain')}
        color="#ef4444"
        badge={draft.painLevel !== '0' ? `${draft.painLevel}/10` : undefined}
      >
        <ScalePicker value={Number(draft.painLevel) || 0} onChange={setScale('painLevel')} max={10} dense />
      </SectionCard>
      <SectionCard
        icon={<NativeIcon name="zap" size={16} />}
        title={pick(locale, 'PIP (постинъекционная боль)', 'PIP (post-injection pain)')}
        color="#f97316"
        badge={draft.pipLevel !== '0' ? `${draft.pipLevel}/10` : undefined}
      >
        <ScalePicker value={Number(draft.pipLevel) || 0} onChange={setScale('pipLevel')} max={10} dense />
      </SectionCard>
      <SectionCard
        icon={<NativeIcon name="droplet" size={16} />}
        title={pick(locale, 'Отёк', 'Swelling')}
        color="#f59e0b"
        badge={draft.swelling !== '0' ? `${draft.swelling}/10` : undefined}
      >
        <ScalePicker value={Number(draft.swelling) || 0} onChange={setScale('swelling')} max={10} dense />
      </SectionCard>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        {REACTION_KEYS.map((key) => (
          <BoolChip
            key={key}
            checked={!!draft.reactions[key]}
            onChange={(v) => setDraft((p) => ({ ...p, reactions: { ...p.reactions, [key]: v } }))}
            label={pick(locale, REACTION_LABELS[key], REACTION_LABELS_EN[key])}
            color="#f59e0b"
          />
        ))}
      </div>

      <SectionCard icon={<NativeIcon name="file" size={16} />} title={pick(locale, 'Заметка', 'Note')} color="#f59e0b">
        <textarea
          value={draft.notes}
          onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
          style={{ ...fieldInput, minHeight: 52, resize: 'vertical' }}
          placeholder={pick(
            locale,
            'Заметка (ощущения, температура, реакция…)',
            'Note (how you feel, temperature, reaction…)',
          )}
        />
      </SectionCard>

      {lastRec && (
        <div style={{ marginTop: 6 }}>
          <RepeatLastChip
            label={pick(
              locale,
              `Повторить последнюю (${String(lastRec.date || '')}: ${String(lastRec.substance || '')} ${String(lastRec.dose ?? '')})`,
              `Repeat last (${formatProfileDate(String(lastRec.date || ''), locale) || String(lastRec.date || '')}: ${String(lastRec.substance || '')} ${String(lastRec.dose ?? '')})`,
            )}
            onClick={fillFromLast}
          />
        </div>
      )}
    </DiaryModalShell>
  );
};
