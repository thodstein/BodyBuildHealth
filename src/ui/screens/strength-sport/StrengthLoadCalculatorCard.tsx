/**
 * StrengthLoadCalculatorCard.tsx — офлайн-калькуляторы нагрузки планировщика ТА/стронгмена:
 * разминка до рабочего веса, раскладка блинов (гриф/замки/диски IWF) и оценка 1ПМ с таблицей %.
 *
 * Только чистые функции движка (strength-sport-load-calc.engine + plates/warmup): без сети,
 * без записи в хранилище и без «медицинских» рекомендаций. Значения — ориентир, не результат.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  CALC_BARS_KG,
  estimateOneRepMax,
  plateBreakdown,
  trainingPercentTable,
  warmupCalcSteps,
  type OneRmFormula,
} from '../../../engines/strength-sport/strength-sport-load-calc.engine';
import { platesLabel } from '../../../engines/strength-sport/strength-sport-plates.engine';
import { ChipToggle, Highlight, InfoBanner, SectionCard, TEXT_2, TEXT_3 } from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

type CalcTab = 'warmup' | 'plates' | 'onerm';

const LIFTS = [
  { id: 'snatch', key: 'snatch', ru: 'Рывок', en: 'Snatch' },
  { id: 'clean_jerk', key: 'cleanJerk', ru: 'Толчок', en: 'Clean & Jerk' },
  { id: 'back_squat', key: 'backSquat', ru: 'Присед', en: 'Squat' },
  { id: 'deadlift', key: 'deadlift', ru: 'Тяга', en: 'Deadlift' },
  { id: 'overhead_press', key: 'overheadPress', ru: 'Жим стоя', en: 'Press' },
  { id: 'log_press', key: 'logPress', ru: 'Лог-пресс', en: 'Log press' },
  { id: 'yoke_walk', key: 'yokeWalk', ru: 'Йок', en: 'Yoke' },
] as const;

type LiftDef = (typeof LIFTS)[number];

export interface StrengthLoadCalculatorCardProps {
  plan?: StrengthSportPlan | null;
  defaultOpen?: boolean;
  defaultTab?: CalcTab;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 44,
  padding: '10px 12px',
  borderRadius: 10,
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  background: 'var(--surface-2, #181d26)',
  color: 'var(--text, #f8fafc)',
  fontSize: 14,
  fontWeight: 700,
  fontVariantNumeric: 'tabular-nums',
  boxSizing: 'border-box',
};

const fmtKg = (n: number): string => {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};

function maxForLift(plan: StrengthSportPlan | null | undefined, key: string): number {
  const wm = (plan as any)?.workMax;
  if (!wm || typeof wm !== 'object') return 0;
  const v = Number(wm[key]);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

function initialLift(plan: StrengthSportPlan | null | undefined): LiftDef {
  const order =
    plan?.mode === 'strongman'
      ? ['logPress', 'deadlift', 'backSquat', 'overheadPress', 'yokeWalk']
      : ['snatch', 'cleanJerk', 'backSquat', 'deadlift', 'overheadPress'];
  for (const key of order) {
    if (maxForLift(plan, key) > 0) {
      const found = LIFTS.find((l) => l.key === key);
      if (found) return found;
    }
  }
  return LIFTS[0];
}

export const StrengthLoadCalculatorCard: React.FC<StrengthLoadCalculatorCardProps> = ({
  plan,
  defaultOpen = false,
  defaultTab = 'warmup',
}) => {
  const { L } = useSsT();
  const startLift = React.useMemo(() => initialLift(plan), [plan]);
  const [tab, setTab] = React.useState<CalcTab>(defaultTab);
  const [liftId, setLiftId] = React.useState<string>(startLift.id);
  const [weightStr, setWeightStr] = React.useState<string>(() => {
    const v = maxForLift(plan, startLift.key);
    return v > 0 ? String(v) : '60';
  });
  const [repsStr, setRepsStr] = React.useState('3');
  const [formula, setFormula] = React.useState<OneRmFormula>('epley');
  const defaultBar = (plan as any)?.inputSnapshot?.sex === 'female' ? 15 : 20;
  const [barKg, setBarKg] = React.useState<number>(
    (CALC_BARS_KG as readonly number[]).includes(defaultBar) ? defaultBar : 20,
  );
  const [collars, setCollars] = React.useState(true);

  const weight = Number(String(weightStr).replace(',', '.'));
  const validWeight = Number.isFinite(weight) && weight > 0 ? weight : 0;
  const reps = Math.floor(Number(String(repsStr).replace(',', '.')));
  const validReps = Number.isFinite(reps) && reps >= 1 && reps <= 15 ? reps : 0;

  const pickLift = (l: LiftDef) => {
    setLiftId(l.id);
    const v = maxForLift(plan, l.key);
    if (v > 0) setWeightStr(String(v));
  };

  const plateOpts = { barKg, collars };
  const plates = validWeight > 0 ? plateBreakdown(validWeight, plateOpts) : null;
  const steps = validWeight > 0 ? warmupCalcSteps(validWeight, liftId, plan?.level, plateOpts) : [];
  const estimate = validWeight > 0 && validReps > 0 ? estimateOneRepMax(validWeight, validReps, formula) : null;
  const percentRows = estimate ? trainingPercentTable(estimate) : [];

  return (
    <SectionCard
      icon="🧮"
      title={L('Калькуляторы нагрузки', 'Load calculators')}
      subtitle={L(
        'Разминка · блины · оценка 1ПМ — офлайн, по формулам и правилам IWF',
        'Warm-up · plates · 1RM estimate — offline, with formulas and IWF equipment',
      )}
      collapsible
      defaultOpen={defaultOpen}
      summary={L('Разминка · блины · 1ПМ', 'Warm-up · plates · 1RM')}
    >
      <div data-ss="load-calc" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div
          role="group"
          aria-label={L('Калькуляторы нагрузки', 'Load calculators')}
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
        >
          <ChipToggle
            active={tab === 'warmup'}
            onClick={() => setTab('warmup')}
            ariaLabel={L('Калькулятор разминки', 'Warm-up calculator')}
          >
            {L('Разминка', 'Warm-up')}
          </ChipToggle>
          <ChipToggle
            active={tab === 'plates'}
            onClick={() => setTab('plates')}
            ariaLabel={L('Калькулятор блинов', 'Plate loader')}
          >
            {L('Блины', 'Plates')}
          </ChipToggle>
          <ChipToggle
            active={tab === 'onerm'}
            onClick={() => setTab('onerm')}
            ariaLabel={L('Оценка 1ПМ и проценты', '1RM estimate and percentages')}
          >
            {L('1ПМ и %', '1RM & %')}
          </ChipToggle>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 150px', minWidth: 0 }}>
            <span style={{ fontSize: 12, color: TEXT_2, fontWeight: 700 }}>
              {tab === 'onerm' ? L('Вес в подходе, кг', 'Set weight, kg') : L('Рабочий вес, кг', 'Working weight, kg')}
            </span>
            <input
              data-ss="load-calc-weight"
              type="number"
              inputMode="decimal"
              min={0}
              max={1000}
              step={0.5}
              value={weightStr}
              onChange={(e) => setWeightStr(e.target.value)}
              aria-label={
                tab === 'onerm' ? L('Вес в подходе, кг', 'Set weight, kg') : L('Рабочий вес, кг', 'Working weight, kg')
              }
              style={inputStyle}
            />
          </label>
          {tab === 'onerm' && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '0 1 120px', minWidth: 0 }}>
              <span style={{ fontSize: 12, color: TEXT_2, fontWeight: 700 }}>{L('Повторы, 1–15', 'Reps, 1–15')}</span>
              <input
                data-ss="load-calc-reps"
                type="number"
                inputMode="numeric"
                min={1}
                max={15}
                step={1}
                value={repsStr}
                onChange={(e) => setRepsStr(e.target.value)}
                aria-label={L('Повторы в подходе, 1–15', 'Reps in the set, 1–15')}
                style={inputStyle}
              />
            </label>
          )}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {LIFTS.map((l) => (
            <ChipToggle
              key={l.id}
              active={liftId === l.id}
              onClick={() => pickLift(l)}
              ariaLabel={L(`Лифт: ${l.ru}`, `Lift: ${l.en}`)}
            >
              {L(l.ru, l.en)}
            </ChipToggle>
          ))}
        </div>

        {tab === 'warmup' && (
          <div data-ss="load-calc-warmup" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {steps.length === 0 ? (
              <InfoBanner tone="info" live={false}>
                {L(
                  'Укажите рабочий вес ≥ 15 кг — появятся ступени разминки.',
                  'Enter a working weight ≥ 15 kg — warm-up steps will appear.',
                )}
              </InfoBanner>
            ) : (
              <>
                {steps.map((s, i) => (
                  <div
                    key={`${s.weight}-${i}`}
                    data-ss="load-calc-warmup-step"
                    style={{
                      display: 'flex',
                      gap: 8,
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      fontSize: 13,
                      padding: '8px 10px',
                      minHeight: 44,
                      borderRadius: 10,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      boxSizing: 'border-box',
                    }}
                  >
                    <span style={{ fontWeight: 800 }}>
                      <Highlight color="#30d158">{fmtKg(s.weight)}</Highlight> {L('кг', 'kg')} × {s.reps} ·{' '}
                      <span style={{ color: TEXT_2 }}>
                        ~{s.pctOfWorking}% · RIR {s.rir}
                      </span>
                    </span>
                    <span style={{ fontSize: 12, color: TEXT_3 }}>
                      {s.plates && s.plates.perSide.length > 0
                        ? L('на сторону: ', 'per side: ') + platesLabel(s.plates)
                        : L('пустой гриф', 'empty bar')}
                    </span>
                  </div>
                ))}
                <div style={{ fontSize: 12, color: TEXT_2, lineHeight: 1.45 }}>
                  {L(
                    `Рабочий: ${fmtKg(validWeight)} кг. Ступени — ориентир приложения (warmupRampFor), не медицинская рекомендация.`,
                    `Working: ${fmtKg(validWeight)} kg. Steps are an app guide (warmupRampFor), not medical advice.`,
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'plates' && (
          <div data-ss="load-calc-plates" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: TEXT_2, fontWeight: 700 }}>{L('Гриф:', 'Bar:')}</span>
              {CALC_BARS_KG.map((b) => (
                <ChipToggle
                  key={b}
                  active={barKg === b}
                  onClick={() => setBarKg(b)}
                  ariaLabel={L(`Гриф ${b} кг`, `Bar ${b} kg`)}
                >
                  {b} {L('кг', 'kg')}
                </ChipToggle>
              ))}
              <ChipToggle
                active={collars}
                onClick={() => setCollars((v) => !v)}
                ariaLabel={L('Замки 2×2.5 кг', 'Collars 2×2.5 kg')}
              >
                {L('Замки 2×2.5 кг', 'Collars 2×2.5 kg')}
              </ChipToggle>
            </div>
            {!plates || validWeight <= 0 ? (
              <InfoBanner tone="info" live={false}>
                {L('Введите целевой вес больше 0 кг.', 'Enter a target weight above 0 kg.')}
              </InfoBanner>
            ) : (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  fontSize: 13,
                  lineHeight: 1.5,
                }}
              >
                <div style={{ fontWeight: 800, marginBottom: 4 }}>
                  {L('Цель', 'Target')} {fmtKg(plates.targetKg)} {L('кг', 'kg')} ·{' '}
                  {L('диски на сторону:', 'plates per side:')}{' '}
                  <Highlight color="#30d158">{platesLabel(plates)}</Highlight>
                </div>
                <div style={{ fontSize: 12, color: TEXT_2 }}>
                  {L('Гриф', 'Bar')} {plates.barKg} {L('кг', 'kg')}
                  {plates.collarsKg > 0
                    ? ` · ${L('замки', 'collars')} ${fmtKg(plates.collarsKg)} ${L('кг', 'kg')}`
                    : ''}{' '}
                  · <Highlight color="#30d158">{fmtKg(plates.loadedKg)}</Highlight> {L('кг на штанге', 'kg loaded')}
                </div>
                {plates.targetKg < plates.barKg ? (
                  <div data-ss="load-calc-plates-remainder" style={{ marginTop: 6 }}>
                    <InfoBanner tone="info" live={false}>
                      {L(
                        `Вес ${fmtKg(plates.targetKg)} кг меньше грифа (${plates.barKg} кг): штанга пустая, блины не нужны.`,
                        `Target ${fmtKg(plates.targetKg)} kg is below the bar (${plates.barKg} kg): empty bar, no plates needed.`,
                      )}
                    </InfoBanner>
                  </div>
                ) : plates.remainderKg !== 0 ? (
                  <div data-ss="load-calc-plates-remainder" style={{ marginTop: 6 }}>
                    <InfoBanner tone="warn" live={false}>
                      {L(
                        `Невозможно точно собрать ${fmtKg(plates.targetKg)} кг: ближайшая загрузка ${fmtKg(plates.loadedKg)} кг (остаток ${fmtKg(plates.remainderKg)} кг).`,
                        `Cannot load ${fmtKg(plates.targetKg)} kg exactly: closest load is ${fmtKg(plates.loadedKg)} kg (remainder ${fmtKg(plates.remainderKg)} kg).`,
                      )}
                    </InfoBanner>
                    {plates.note ? <div style={{ fontSize: 12, color: TEXT_2 }}>{plates.note}</div> : null}
                  </div>
                ) : null}
                <div style={{ fontSize: 11.5, color: TEXT_3, marginTop: 4 }}>
                  {L(
                    'Диски IWF: 25 / 20 / 15 / 10 / 5 / 2.5 / 1.5 / 1 / 0.5 кг; гриф 20 (муж.) / 15 (жен.) / 7 (тех.); замки 2×2.5 кг (TCRR 2025).',
                    'IWF plates: 25 / 20 / 15 / 10 / 5 / 2.5 / 1.5 / 1 / 0.5 kg; bar 20 (men) / 15 (women) / 7 (tech); collars 2×2.5 kg (TCRR 2025).',
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'onerm' && (
          <div data-ss="load-calc-onerm" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: TEXT_2, fontWeight: 700 }}>{L('Формула:', 'Formula:')}</span>
              <ChipToggle
                active={formula === 'epley'}
                onClick={() => setFormula('epley')}
                ariaLabel={L('Формула Эпли', 'Epley formula')}
              >
                Epley
              </ChipToggle>
              <ChipToggle
                active={formula === 'brzycki'}
                onClick={() => setFormula('brzycki')}
                ariaLabel={L('Формула Бжицки', 'Brzycki formula')}
              >
                Brzycki
              </ChipToggle>
            </div>
            {!estimate ? (
              <InfoBanner tone="warn" live={false}>
                {L(
                  'Введите вес > 0 кг и повторы 1–15 — оценка 1ПМ появится здесь.',
                  'Enter weight > 0 kg and reps 1–15 — the 1RM estimate will appear here.',
                )}
              </InfoBanner>
            ) : (
              <>
                <div
                  data-ss="load-calc-onerm-result"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    fontSize: 14,
                    fontWeight: 800,
                  }}
                >
                  {L('Оценка 1ПМ:', 'Estimated 1RM:')} <Highlight color="#30d158">{fmtKg(estimate)}</Highlight>{' '}
                  {L('кг', 'kg')}
                  <span style={{ fontSize: 12, color: TEXT_2, fontWeight: 600 }}>
                    {' '}
                    · {fmtKg(validWeight)} {L('кг', 'kg')} × {validReps} ({formula === 'epley' ? 'Epley' : 'Brzycki'})
                  </span>
                </div>
                {validReps > 5 && (
                  <InfoBanner tone="warn" live={false}>
                    {L(
                      'Больше 5 повторов — оценка 1ПМ менее точна; используйте как ориентир, а не как результат.',
                      'More than 5 reps — the 1RM estimate is less accurate; use it as a guide, not a result.',
                    )}
                  </InfoBanner>
                )}
                <div
                  data-ss="load-calc-percent-table"
                  style={{
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    overflow: 'hidden',
                  }}
                >
                  {percentRows.map((r) => {
                    const pl = r.kg != null ? plateBreakdown(r.kg, plateOpts) : null;
                    return (
                      <div
                        key={r.pct}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '8px 10px',
                          minHeight: 44,
                          boxSizing: 'border-box',
                          borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.06))',
                          fontSize: 13,
                        }}
                      >
                        <span style={{ fontWeight: 800, minWidth: 48 }}>{r.pct}%</span>
                        <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                          {r.kg != null ? `${fmtKg(r.kg)} ${L('кг', 'kg')}` : '—'}
                        </span>
                        <span style={{ fontSize: 11.5, color: TEXT_2, textAlign: 'right' }}>
                          {pl && pl.perSide.length > 0
                            ? `${platesLabel(pl)}${pl.remainderKg !== 0 ? ' ⚠' : ''}`
                            : pl
                              ? L('пустой гриф', 'empty bar')
                              : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.4 }}>
                  {L(
                    '⚠ — вес нельзя собрать этими дисками точно (округление до 0.5 кг / шаг дисков).',
                    '⚠ — this weight cannot be loaded exactly with these plates (0.5 kg rounding / plate step).',
                  )}
                </div>
              </>
            )}
            <div style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.45 }}>
              {L(
                'Оценка по формулам Epley (1985) / Brzycki (1993) — приближение, не результат; точнее при ≤5 повторах. Блины — по текущему грифу и замкам.',
                'Estimate by Epley (1985) / Brzycki (1993) formulas — an approximation, not a result; better at ≤5 reps. Plates use the current bar and collars.',
              )}
            </div>
          </div>
        )}

        <div style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.4 }}>
          {L(
            'Калькуляторы работают офлайн и ничего не сохраняют; для плана используются введённые ПМ.',
            'Calculators run offline and store nothing; the plan uses your entered 1RMs.',
          )}
        </div>
      </div>
    </SectionCard>
  );
};

export default StrengthLoadCalculatorCard;
