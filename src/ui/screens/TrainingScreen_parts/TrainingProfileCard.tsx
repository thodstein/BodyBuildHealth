/**
 * TrainingProfileCard.tsx — единая карточка «Профиль тренированности».
 * Реальные входные данные, общие для ПЛ/ББ/ручного конструктора/калькуляторов.
 */
import React, { useState } from 'react';
import { localIsoDate } from '../../../core/local-date';
import { PopupNumber, PopupSelect, PopupExerciseList } from '../SRCBBScreen_parts/TrainingPopups';
import { EQUIPMENT_OPTIONS, WEAK_GROUP_OPTIONS, type TrainingProfile } from './training-profile';

const ACCENT = 'var(--accent, #00e68a)';
const ACCENT_SOFT = 'var(--accent-soft, rgba(0, 230, 138, 0.14))';
const ACCENT_LINE = 'var(--accent-line, rgba(0, 230, 138, 0.45))';
const TEXT = 'var(--text, #f8fafc)';
const TEXT_DIM = 'var(--text-dim, rgba(248, 250, 252, 0.68))';
const TEXT_MUTED = 'var(--text-muted, rgba(248, 250, 252, 0.58))';
const SURFACE_1 = 'var(--surface-1, #12161d)';
const SURFACE_2 = 'var(--surface-2, #181d26)';
const BORDER_SUBTLE = 'var(--border-subtle, rgba(255, 255, 255, 0.08))';
const BORDER_STRONG = 'var(--border-strong, rgba(255, 255, 255, 0.16))';
const WARN = 'var(--warning, #ffa502)';
const WARN_SOFT = 'var(--warn-soft, rgba(255, 165, 2, 0.14))';
const DANGER = 'var(--danger, #ff4757)';
const DANGER_SOFT = 'var(--danger-soft, rgba(255, 71, 87, 0.14))';
const PURPLE = 'var(--accent-purple, #a78bfa)';
const H: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: ACCENT, margin: '4px 0 8px' };
const LABEL: React.CSSProperties = { color: TEXT_MUTED, fontSize: 10, margin: '8px 0 4px', fontWeight: 700, textTransform: 'uppercase' as const, letterSpacing: 0.4 };
const CHIP = (on: boolean): React.CSSProperties => ({ minHeight: 44, padding: '0 12px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer', border: `1px solid ${on ? ACCENT_LINE : BORDER_SUBTLE}`, background: on ? ACCENT_SOFT : SURFACE_2, color: on ? ACCENT : TEXT_DIM });
const TOGGLE = (on: boolean, color: string, soft: string): React.CSSProperties => ({ minHeight: 44, padding: '0 12px', borderRadius: 'var(--ath-radius-sm, 10px)', fontSize: 12, fontWeight: 700, cursor: 'pointer', border: `1px solid ${on ? color : BORDER_SUBTLE}`, background: on ? soft : 'transparent', color: on ? color : TEXT_DIM });
const DATE_INPUT: React.CSSProperties = { width: '100%', minHeight: 44, background: SURFACE_2, color: TEXT, border: `1px solid ${BORDER_SUBTLE}`, borderRadius: 'var(--ath-radius-sm, 10px)', padding: '8px 10px', fontSize: 12, boxSizing: 'border-box' };

const INJ_GROUPS: [string, string][] = [['chest','Грудь'],['back','Спина'],['legs','Ноги'],['shoulders','Плечи'],['arms','Руки'],['core','Кор']];
const INJ_GROUP_OPTIONS = INJ_GROUPS.map(([id, label]) => ({ id, label }));

export const TrainingProfileCard: React.FC<{ profile: TrainingProfile; update: (patch: Partial<TrainingProfile>) => void; compact?: boolean }> = ({ profile, update, compact }) => {
  const toggleArr = (key: 'weakPoints' | 'equipment', id: string) => {
    const arr = profile[key];
    update({ [key]: arr.includes(id) ? arr.filter(x => x !== id) : [...arr, id] } as Partial<TrainingProfile>);
  };
  const wm = profile.workMax;
  const setWm = (k: string, v: number) => update({ workMax: { [k]: v } });
  // Injury form state (must be at top level — Rules of Hooks)
  const [injMuscle, setInjMuscle] = useState('chest');
  const [injFrom, setInjFrom] = useState('');
  const [injTo, setInjTo] = useState('');
  const [injGraded, setInjGraded] = useState(false);
  const [injExclude, setInjExclude] = useState(false);
  const [injWeightPct, setInjWeightPct] = useState(80);
  const [injVolPct, setInjVolPct] = useState(80);
  const [injRepsCap, setInjRepsCap] = useState(12);
  const avoidAxial = !!profile.avoidAxialLoad;
  return (
    <div className="train-profilecard ath-scope" style={{ background: SURFACE_1, borderRadius: 'var(--ath-radius, 14px)', border: `1px solid ${BORDER_SUBTLE}`, boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0, 0, 0, 0.28))', padding: 14, margin: '0 0 10px', color: TEXT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: ACCENT }}>🧬 Профиль тренированности</div>
        <span style={{ fontSize: 10, color: TEXT_MUTED }}>единый источник данных</span>
      </div>

      <div style={LABEL}>Цель и уровень</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <PopupSelect label="Цель" value={profile.goal} onChange={v => update({ goal: v })} options={[['bulk','Масса'],['cut','Сушка'],['strength','Сила'],['maintenance','Поддержание'],['recomp','Рекомпозиция'],['rehab','Реабилитация']].map(([id,l]) => ({ id, label: l }))} />
        <PopupSelect label="Уровень" value={profile.level} onChange={v => update({ level: v })} options={[['beginner','Новичок'],['intermediate','Средний'],['advanced','Продвинутый'],['enhanced','Enhanced']].map(([id,l]) => ({ id, label: l }))} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 8, marginTop: 6 }}>
        <PopupNumber label="Тренировочный стаж" value={profile.trainingYears} min={0} max={50} suffix=" лет" onChange={v => update({ trainingYears: v })} />
      </div>

      <div style={LABEL}>Антропометрия и восстановление</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 8 }}>
        <PopupNumber label="Вес тела" value={profile.bodyWeight} min={40} max={200} suffix=" кг" onChange={v => update({ bodyWeight: v })} />
        <PopupNumber label="Дней/нед" value={profile.daysPerWeek} min={2} max={7} onChange={v => update({ daysPerWeek: v })} />
        <PopupNumber label="Сон" value={profile.sleepHours} min={3} max={12} suffix=" ч" onChange={v => update({ sleepHours: v })} />
        <PopupNumber label="Стресс" value={profile.stressLevel} min={1} max={10} onChange={v => update({ stressLevel: v })} />
        <PopupNumber label="Восст." value={profile.recovery} min={1} max={10} onChange={v => update({ recovery: v })} />
        <PopupNumber label="Усталость" value={profile.fatigue} min={1} max={10} onChange={v => update({ fatigue: v })} />
      </div>

      <div style={LABEL}>Предельные максимумы (ПМ), кг</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
        <PopupNumber label="Присед" value={profile.pmSquat} min={20} max={500} suffix=" кг" onChange={v => update({ pmSquat: v })} />
        <PopupNumber label="Жим лёжа" value={profile.pmBench} min={20} max={400} suffix=" кг" onChange={v => update({ pmBench: v })} />
        <PopupNumber label="Становая" value={profile.pmDead} min={20} max={500} suffix=" кг" onChange={v => update({ pmDead: v })} />
      </div>

      <div style={LABEL}>Рабочие максимумы по группам (кг)</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
        {Object.keys(wm).filter(k => ['chest','back','legs','shoulders','arms','core'].includes(k)).map(k => {
          const RU: Record<string,string> = { chest:'Грудь', back:'Спина', legs:'Ноги', shoulders:'Плечи', arms:'Руки', core:'Кор' };
          return <PopupNumber key={k} label={RU[k] || k} value={wm[k] || 80} min={10} max={400} suffix=" кг" onChange={v => setWm(k, v)} />;
        })}
      </div>

      <div style={LABEL}>🎯 Слабые группы мышц (ББ-акцент)</div>
      <div style={{ fontSize: 11, color: TEXT_MUTED, marginBottom: 6, lineHeight: 1.45 }}>
        💪 Бодибилдинг: отстающие мышцы → +accessory добивка, pump-finisher,Compound-первым. Используется в ББ-авто и ручном конструкторе.
      </div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {WEAK_GROUP_OPTIONS.map(o => {
          const on = profile.weakPoints.includes(o.id);
          return <button key={o.id} type="button" aria-pressed={on} onClick={() => toggleArr('weakPoints', o.id)} style={CHIP(on)}>{o.label}{on ? ' ✓' : ''}</button>;
        })}
      </div>
      <div style={{ fontSize: 11, color: TEXT_DIM, marginTop: 6, padding: '8px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', background: SURFACE_2, border: `1px solid ${BORDER_SUBTLE}`, borderLeft: `3px solid ${PURPLE}` }}>
        🏋️ Слабые точки СРЦ-движений (ПЛ-диагностика) выбираются в ПЛ-авто: «Силовой цикл» → «Слабые точки СРЦ-движений».
      </div>

      <div style={LABEL}>Доступное оборудование</div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {EQUIPMENT_OPTIONS.map(o => {
          const on = profile.equipment.includes(o.id);
          return <button key={o.id} type="button" aria-pressed={on} onClick={() => toggleArr('equipment', o.id)} style={CHIP(on)}>{o.label}{on ? ' ✓' : ''}</button>;
        })}
      </div>
      <div style={LABEL}>🩹 Травмы / ограничения</div>
      {(() => {
        return (
          <div>
            <div style={{ fontSize: 11, color: TEXT_MUTED, marginBottom: 6, lineHeight: 1.45 }}>Указанные группы исключаются из генерации плана на активный период.</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr auto', gap: 6, marginBottom: 8, alignItems: 'end' }}>
              <div>
                <label style={{ fontSize: 10, color: TEXT_MUTED }}>Группа</label>
                <PopupSelect label="Группа травмы" value={injMuscle} onChange={v => setInjMuscle(v)} options={INJ_GROUP_OPTIONS} />
              </div>
              <div>
                <label style={{ fontSize: 10, color: TEXT_MUTED }}>С</label>
                <input type="date" value={injFrom} onChange={e => setInjFrom(e.target.value)} style={DATE_INPUT} />
              </div>
              <div>
                <label style={{ fontSize: 10, color: TEXT_MUTED }}>До (опц)</label>
                <input type="date" value={injTo} onChange={e => setInjTo(e.target.value)} style={DATE_INPUT} />
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 4, alignItems: 'center', gridColumn: '1 / -1' }}>
                <button type="button" aria-pressed={injGraded} onClick={() => { setInjGraded(!injGraded); setInjExclude(false); }} style={TOGGLE(injGraded, WARN, WARN_SOFT)}>⚡ Щадящая</button>
                <button type="button" aria-pressed={injExclude} onClick={() => { setInjExclude(!injExclude); setInjGraded(false); }} style={TOGGLE(injExclude, DANGER, DANGER_SOFT)}>⛔ Исключить</button>
                {injGraded && <span style={{ fontSize: 10, color: TEXT_DIM }}>Вес {injWeightPct}% · Объём {injVolPct}% · Повт ≤{injRepsCap}</span>}
              </div>
              {injGraded && (
                <div style={{ display: 'flex', gap: 6, gridColumn: '1 / -1', alignItems: 'center' }}>
                  <input type="range" min={30} max={100} value={injWeightPct} aria-label="Щадящий вес, %" onChange={e => setInjWeightPct(+e.target.value)} style={{ flex: 1, minHeight: 44, accentColor: ACCENT }} />
                  <input type="range" min={30} max={100} value={injVolPct} aria-label="Щадящий объём, %" onChange={e => setInjVolPct(+e.target.value)} style={{ flex: 1, minHeight: 44, accentColor: ACCENT }} />
                  <input type="range" min={6} max={25} value={injRepsCap} aria-label="Ограничение повторов" onChange={e => setInjRepsCap(+e.target.value)} style={{ flex: 1, minHeight: 44, accentColor: ACCENT }} />
                </div>
              )}
              <button onClick={() => { if (!injFrom) return; update({ injuries: [...(profile.injuries || []), { muscle: injMuscle, from: injFrom, to: injTo || undefined, exclude: injExclude ? true : undefined, weightPct: injGraded ? injWeightPct : undefined, volumePct: injGraded ? injVolPct : undefined, repsCap: injGraded ? injRepsCap : undefined }] }); setInjFrom(''); setInjTo(''); setInjGraded(false); setInjExclude(false); setInjWeightPct(80); setInjVolPct(80); setInjRepsCap(12); }} style={{ minHeight: 44, padding: '0 12px', borderRadius: 'var(--ath-radius-sm, 10px)', border: `1px solid ${DANGER}`, background: DANGER_SOFT, color: DANGER, fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>+ Добавить</button>
            </div>
            {(profile.injuries || []).length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {profile.injuries.map((inj: any, i: number) => {
                  const today = localIsoDate();
                  const active = (inj.from || '') <= today && (!inj.to || inj.to >= today);
                  const ru = INJ_GROUPS.find(([g]) => g === inj.muscle)?.[1] || inj.muscle;
                  return (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 'var(--ath-radius-sm, 10px)', background: active ? DANGER_SOFT : SURFACE_2, border: `1px solid ${active ? DANGER : BORDER_SUBTLE}` }}>
                      <span style={{ fontSize: 11, color: active ? DANGER : TEXT_DIM }}>{ru} · {inj.from}–{inj.to || '…'}{active ? ' · активна' : ''}</span>
                      <button type="button" aria-label={`Удалить ограничение: ${ru}`} onClick={() => update({ injuries: (profile.injuries || []).filter((_: any, j: number) => j !== i) })} style={{ minWidth: 44, minHeight: 44, padding: 0, borderRadius: 'var(--ath-radius-sm, 10px)', border: `1px solid ${DANGER}`, background: DANGER_SOFT, color: DANGER, fontSize: 12, cursor: 'pointer' }}>✕</button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      <div style={LABEL}>Курс (PED-адаптация объёмов)</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <PopupSelect label='На курсе' value={profile.onCourse ? 'yes' : 'no'} onChange={v => update({ onCourse: v === 'yes' })} options={[['no','Нет (натурал)'],['yes','Да (на курсе)']].map(([id,l]) => ({ id, label: l }))} />
        <PopupSelect label='Интенсивность курса' value={profile.courseIntensity} onChange={v => update({ courseIntensity: v as any })} options={[['mild','Лёгкая'],['moderate','Умеренная'],['heavy','Тяжёлая']].map(([id,l]) => ({ id, label: l }))} />
      </div>
      {profile.onCourse && <div style={{ fontSize: 11, color: TEXT_MUTED, marginTop: 6, lineHeight: 1.45 }}>На курсе MRV повышается (~+20-30%), восстановление учитывается в готовности.</div>}

      {/* ⭐ Любимые и не любимые упражнения — карточки-кнопки с попапом */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
        <PopupExerciseList
          label="⭐ Любимые упражнения"
          ids={profile.favoriteExercises || []}
          onChange={ids => update({ favoriteExercises: ids })}
          accent="var(--mh-accent, #00e68a)"
        />
        <PopupExerciseList
          label="✕ Не любимые"
          ids={profile.excludedExercises || []}
          onChange={ids => update({ excludedExercises: ids })}
          accent="var(--mh-danger, #ef4444)"
        />
      </div>
      <div style={{ fontSize: 11, color: TEXT_MUTED, marginTop: 6, lineHeight: 1.45 }}>
        Любимые получают приоритет при отборе упражнений. Не любимые полностью исключаются из генерации плана.
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={avoidAxial}
        onClick={() => update({ avoidAxialLoad: !avoidAxial })}
        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 44, marginTop: 10, padding: '8px 12px', borderRadius: 'var(--ath-radius-sm, 10px)', border: `1px solid ${avoidAxial ? ACCENT_LINE : BORDER_SUBTLE}`, background: avoidAxial ? ACCENT_SOFT : SURFACE_2, color: avoidAxial ? ACCENT : TEXT_DIM, fontSize: 12, fontWeight: 700, cursor: 'pointer', textAlign: 'left' }}
      >
        <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: 6, border: `1px solid ${avoidAxial ? ACCENT : BORDER_STRONG}`, background: avoidAxial ? ACCENT : 'transparent', color: 'var(--accent-contrast, #06281c)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 900, flexShrink: 0 }}>{avoidAxial ? '✓' : ''}</span>
        🦴 Убрать осевую нагрузку (присед/становая/жим стоя)
      </button>

      <div style={{ ...LABEL, marginTop: 10 }}>📊 Фармакологическая история</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
        <PopupNumber label="Всего курсов" value={profile.pharmaCoursesCount} min={0} max={99} onChange={v => update({ pharmaCoursesCount: v })} />
        <PopupNumber label="С последнего курса" value={profile.monthsSinceLastCourse} min={0} max={999} suffix=" мес" onChange={v => update({ monthsSinceLastCourse: v })} />
        <PopupNumber label="Лет на фарме" value={profile.totalYearsOnPharma} min={0} max={50} suffix=" лет" onChange={v => update({ totalYearsOnPharma: v })} />
      </div>
      {compact !== true && <div style={{ fontSize: 11, color: TEXT_MUTED, marginTop: 8, lineHeight: 1.45 }}>Эти данные используются ПЛ, ББ, ручным конструктором и калькуляторами для расчётов.</div>}
    </div>
  );
};

export default TrainingProfileCard;