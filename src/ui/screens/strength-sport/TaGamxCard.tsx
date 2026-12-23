/**
 * TaGamxCard.tsx — карточка вариантов GAMX для ТА-плана: senior / GAMX-A / GAMX-U / GAMX-M.
 * Senior считается синхронно из встроенной таблицы; возрастные таблицы грузятся лениво
 * только по клику (public/gamx). Вариант выбирает организатор соревнований, авто-правил нет.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  GAMX_AGE_GROUP_SOURCE,
  GAMX_SOURCE,
  GAMX_VARIANTS,
  calcGAMX,
  calcGAMXVariant,
  gamxBodyweightRange,
  gamxVariantAges,
  type GAMXVariantId,
} from '../../../engines/strength-sport/strength-sport-gamx.engine';
import { SectionCard, Badge, InfoBanner, Highlight, TEXT_3, CHIP, CHIP_ACTIVE } from './StrengthUI';
import {
  TA_CALC_AVAILABILITY,
  reverseCalcFor,
  type CalcId,
} from '../../../engines/strength-sport/strength-sport-calc.engine';
import { useSsT } from './strength-sport-i18n';

type Props = { plan: StrengthSportPlan | null };

type RevSystem = 'gamx' | 'sinclair' | 'qpoints' | 'qmasters';
const REV_SYSTEMS: Array<{ id: RevSystem; label: string }> = [
  { id: 'gamx', label: 'GAMX' },
  { id: 'sinclair', label: 'Sinclair' },
  { id: 'qpoints', label: 'Q-Points' },
  { id: 'qmasters', label: 'Q-Masters' },
];

const BUTTON_LABEL: Record<GAMXVariantId, string> = {
  senior: 'senior',
  age_adjusted: 'GAMX-A',
  u17: 'GAMX-U',
  masters: 'GAMX-M',
};

const fmtScore = (score: number | null): string => (score == null ? '—' : score.toFixed(2));

export const TaGamxCard: React.FC<Props> = ({ plan }) => {
  const { L } = useSsT();
  const workMax = plan?.workMax;
  const total = (workMax?.snatch || 0) + (workMax?.cleanJerk || workMax?.clean || 0);
  const attemptsTotal = plan?.wlMeetPlan?.total;
  const bw = plan?.inputSnapshot?.bodyweight;
  const rawAge = plan?.inputSnapshot?.age;
  // Таблицы GAMX хранят целые ages; дробный профиль (30.5) иначе даёт null.
  const age = typeof rawAge === 'number' && Number.isFinite(rawAge) ? Math.round(rawAge) : rawAge;
  const sex = plan?.inputSnapshot?.sex;
  const hasAge = typeof age === 'number' && Number.isFinite(age) && age > 0;

  const [variant, setVariant] = React.useState<GAMXVariantId>('senior');
  const [asyncResult, setAsyncResult] = React.useState<{
    key: string;
    variant: GAMXVariantId;
    score: number | null;
  } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState(false);
  const reqRef = React.useRef(0);
  const [revSystem, setRevSystem] = React.useState<RevSystem>('gamx');
  const [revTarget, setRevTarget] = React.useState('');

  const planKey = `${plan?.id ?? ''}|${total}|${bw ?? ''}|${age ?? ''}|${sex ?? ''}`;
  React.useEffect(() => {
    reqRef.current += 1;
    setVariant('senior');
    setAsyncResult(null);
    setLoading(false);
    setError(false);
  }, [planKey]);

  const seniorScore = plan && total > 0 && typeof bw === 'number' && bw > 0 ? calcGAMX(total, bw, sex ?? 'male') : null;

  const pick = (id: GAMXVariantId) => {
    setVariant(id);
    setError(false);
    if (id === 'senior') {
      reqRef.current += 1;
      setAsyncResult(null);
      setLoading(false);
      return;
    }
    if (!hasAge) return;

    const req = ++reqRef.current;
    setAsyncResult(null);
    setLoading(true);
    calcGAMXVariant(total, bw as number, sex ?? 'male', id, age)
      .then((score) => {
        if (reqRef.current !== req) return;
        setAsyncResult({ key: planKey, variant: id, score });
        setLoading(false);
      })
      .catch(() => {
        if (reqRef.current !== req) return;
        setAsyncResult(null);
        setError(true);
        setLoading(false);
      });
  };

  if (!plan || plan.mode !== 'weightlifting') return null;
  if (typeof bw !== 'number' || !(bw > 0) || !(total > 0)) return null;

  const activeInfo = GAMX_VARIANTS.find((v) => v.id === variant) ?? GAMX_VARIANTS[0];
  const activeScore =
    variant === 'senior'
      ? seniorScore
      : asyncResult?.key === planKey && asyncResult.variant === variant
        ? asyncResult.score
        : null;
  const scoreText = activeScore == null ? (loading ? '…' : '—') : fmtScore(activeScore);
  const ages = gamxVariantAges(variant, sex);
  const outOfRange = hasAge && ages != null && ((age as number) < ages[0] || (age as number) > ages[1]);
  const bwRange = gamxBodyweightRange(variant, sex ?? 'male');
  const bwOut = typeof bw === 'number' && (bw < bwRange[0] || bw > bwRange[1]);
  const matchingAgeVariants = hasAge
    ? GAMX_VARIANTS.filter((v) => {
        if (v.id === 'senior') return false;
        const r = gamxVariantAges(v.id, sex);
        return r != null && (age as number) >= r[0] && (age as number) <= r[1];
      })
    : [];

  return (
    <div data-ss="gamx-variants" data-gamx-active={variant}>
      <SectionCard
        icon="🏅"
        title={L('GAMX — варианты', 'GAMX — variants')}
        subtitle={L('senior / A / U17 / M · официальные таблицы IWF', 'senior / A / U17 / M · official IWF tables')}
      >
        <div
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          role="group"
          aria-label={L('Вариант GAMX', 'GAMX variant')}
        >
          {GAMX_VARIANTS.map((v) => {
            const disabled = v.id !== 'senior' && !hasAge;
            const active = variant === v.id;
            return (
              <button
                key={v.id}
                type="button"
                data-gamx-variant={v.id}
                aria-pressed={active}
                disabled={disabled}
                title={disabled ? L('нужен возраст', 'age required') : v.note}
                onClick={() => pick(v.id)}
                style={{ ...(active ? CHIP_ACTIVE : CHIP), opacity: disabled ? 0.38 : 1 }}
              >
                {BUTTON_LABEL[v.id]}
              </button>
            );
          })}
        </div>
        {!hasAge && (
          <div data-gamx-no-age style={{ fontSize: 11, color: TEXT_3, marginTop: 4 }}>
            {L(
              'Возраст не указан — доступен только senior; для GAMX-A/U17/M укажи возраст в профиле.',
              'Age not specified — only senior is available; to use GAMX-A/U17/M, enter your age in the profile.',
            )}
          </div>
        )}
        {hasAge && (
          <div data-gamx-age-hint style={{ fontSize: 11, color: TEXT_3, marginTop: 4 }}>
            {L('Возраст', 'Age')} {age}:{' '}
            {matchingAgeVariants.length
              ? L(
                  `диапазон подходит для ${matchingAgeVariants
                    .map((v) => `${v.label} ${gamxVariantAges(v.id, sex)!.join('–')}`)
                    .join(', ')}`,
                  `range fits ${matchingAgeVariants
                    .map((v) => `${v.label} ${gamxVariantAges(v.id, sex)!.join('–')}`)
                    .join(', ')}`,
                )
              : L(
                  'вне диапазонов A/U17/M — доступен senior или clamp к границе',
                  'outside A/U17/M ranges — senior is available or clamped to the boundary',
                )}{' '}
            · {L('вариант выбирает организатор', 'the organizer chooses the variant')}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <Badge>
            {L('вариант', 'variant')} <Highlight>{activeInfo.label}</Highlight>
          </Badge>
          <Badge>
            score{' '}
            <Highlight color="#f59e0b">
              <span data-gamx-score={scoreText}>{scoreText}</span>
            </Highlight>
          </Badge>
          <Badge>
            {L('возраст', 'age')} <Highlight>{hasAge ? `${age}` : '—'}</Highlight>
          </Badge>
          <Badge>
            {L('масса', 'bodyweight')}{' '}
            <Highlight>
              {bw} {L('кг', 'kg')}
            </Highlight>
          </Badge>
          <Badge>
            {L('тотал', 'total')}{' '}
            <Highlight>
              {total} {L('кг', 'kg')}
            </Highlight>
          </Badge>
          {typeof attemptsTotal === 'number' && attemptsTotal > 0 && (
            <Badge>
              {plan.attemptBasis === 'projected'
                ? L('заявки (прогноз)', 'entries (projected)')
                : L('заявки плана', 'plan entries')}{' '}
              <Highlight>
                {attemptsTotal} {L('кг', 'kg')}
              </Highlight>
            </Badge>
          )}
        </div>

        {loading && <InfoBanner tone="info">{L('загрузка таблицы…', 'loading table…')}</InfoBanner>}
        {error && (
          <InfoBanner tone="warn">
            {L(
              'таблица недоступна — нужна сеть один раз; в APK файл локальный',
              'table unavailable — network needed once; in APK the file is local',
            )}
          </InfoBanner>
        )}
        {outOfRange && (
          <InfoBanner tone="warn">
            {L(
              `возраст ${age} вне диапазона ${ages[0]}–${ages[1]}: таблица clamp-ится к границе`,
              `age ${age} is outside the ${ages[0]}–${ages[1]} range: the table is clamped to the boundary`,
            )}
          </InfoBanner>
        )}
        {bwOut && (
          <InfoBanner tone="warn">
            {L(
              `масса ${bw} вне диапазона таблицы ${bwRange[0]}–${bwRange[1]} кг: clamp к границе`,
              `bodyweight ${bw} is outside the table range ${bwRange[0]}–${bwRange[1]} kg: clamped to the boundary`,
            )}
          </InfoBanner>
        )}

        <InfoBanner tone="info">
          {L(
            'Вариант выбирает организатор соревнований; авто-правила по возрасту нет.',
            'The competition organizer chooses the variant; there is no automatic age rule.',
          )}
        </InfoBanner>
        <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>
          {L(
            'GAMX считается от ПМ (как в отчёте); тотал заявок показан отдельно.',
            'GAMX is calculated from 1RM (as in the report); the declared total is shown separately.',
          )}
        </div>

        <div style={{ fontSize: 10, color: TEXT_3, lineHeight: 1.4 }}>
          {variant === 'senior' ? GAMX_SOURCE : GAMX_AGE_GROUP_SOURCE}
        </div>

        {(() => {
          const targetNum = Number(String(revTarget).replace(',', '.'));
          const valid = Number.isFinite(targetNum) && targetNum > 0;
          const res = valid
            ? reverseCalcFor(
                revSystem as CalcId,
                targetNum,
                bw as number,
                sex ?? 'male',
                hasAge ? (age as number) : null,
              )
            : null;
          const totalText = !valid
            ? '—'
            : res?.totalKg != null
              ? L(`${res.totalKg} кг`, `${res.totalKg} kg`)
              : L('нет данных', 'no data');
          const achievedText = !valid ? '—' : res?.achievedScore != null ? fmtScore(res.achievedScore) : '—';
          const unavailable = TA_CALC_AVAILABILITY.filter((c) => c.status === 'unavailable');
          return (
            <div
              data-ss="reverse-calc"
              style={{
                marginTop: 10,
                paddingTop: 8,
                borderTop: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                {L('Обратный расчёт тотала под целевую оценку', 'Reverse calculation of total for a target score')}
              </div>
              <div
                style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
                role="group"
                aria-label={L('Система оценки', 'Scoring system')}
              >
                {REV_SYSTEMS.map((s) => {
                  const active = revSystem === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={active}
                      data-rev-system={s.id}
                      onClick={() => setRevSystem(s.id)}
                      style={active ? CHIP_ACTIVE : CHIP}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: TEXT_3 }}>
                {L('Целевая оценка', 'Target score')}
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={1}
                  value={revTarget}
                  onChange={(e) => setRevTarget(e.target.value)}
                  aria-label={L('Целевая оценка', 'Target score')}
                  style={{
                    minHeight: 44,
                    width: 120,
                    borderRadius: 10,
                    border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                    background: 'var(--surface-2, #181d26)',
                    color: 'var(--text, #f8fafc)',
                    padding: '8px 10px',
                    fontSize: 14,
                  }}
                />
              </label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Badge>
                  {L('тотал под цель', 'total for target')}{' '}
                  <Highlight color="#f59e0b">
                    <span data-reverse-total>{totalText}</span>
                  </Highlight>
                </Badge>
                <Badge>
                  {L('проверка оценки', 'score check')} <Highlight>{achievedText}</Highlight>
                </Badge>
              </div>
              {valid && res?.note && <div style={{ fontSize: 11, color: TEXT_3 }}>{res.note}</div>}
              <div style={{ fontSize: 10, color: TEXT_3, lineHeight: 1.4 }}>
                {unavailable.map((u) => L(`${u.label}: нет данных`, `${u.label}: no data`)).join(' · ')}.
              </div>
              <div style={{ fontSize: 10, color: TEXT_3, lineHeight: 1.4 }}>
                {L(
                  `Обратный расчёт — математика поверх проверенных прямых формул (Sinclair 2025–2028, Q-Points MSSE 2023, Q-Masters IMWA 2025, GAMX IWF 22.04.2026); масса ${bw} кг, пол ${sex === 'female' ? 'жен' : 'муж'}.`,
                  `Reverse calculation — math on top of verified forward formulas (Sinclair 2025–2028, Q-Points MSSE 2023, Q-Masters IMWA 2025, GAMX IWF 22.04.2026); bodyweight ${bw} kg, sex ${sex === 'female' ? 'female' : 'male'}.`,
                )}
              </div>
            </div>
          );
        })()}
      </SectionCard>
    </div>
  );
};
