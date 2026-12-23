/**
 * StrengthSportSeasonCard.tsx — год/сезон/мультистарт и PRO-сезон шага «Экспорт»
 * (вынесено из StrengthSportConstructor.tsx без изменения разметки).
 */
import React from 'react';
import { ruCount, RU_BLOCKS } from '../../../engines/ru-plural';
import type { StrengthSportInput, StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  clearSeasonPlan,
  getSeasonPreset,
  seasonPresetsFor,
  seasonPlanWeekCells,
  seasonSummaryLines,
  SEASON_PHASE_META,
  validateSeasonPeriodization,
} from '../../../engines/strength-sport/strength-sport-season-planner.engine';
import { BbRowSwitch } from '../TrainingScreen_parts/training-ui';
import {
  BTN,
  BTN_PRIMARY,
  BTN_SMALL,
  BTN_STRONG,
  Field,
  InfoBanner,
  INPUT,
  SectionCard,
  StrengthPopupSelect,
} from './StrengthUI';
import type { StrengthSportSeasonController } from './strength-sport-season-controller';
import { useSsT } from './strength-sport-i18n';

export type StrengthSportSeasonCardProps = {
  season: StrengthSportSeasonController;
  plan: StrengthSportPlan | null;
  mode: StrengthSportInput['mode'];
  annual: any;
  annualCycleSel: string[] | null;
  meet2Date: string;
  setMeet2Date: React.Dispatch<React.SetStateAction<string>>;
  meet3Date: string;
  setMeet3Date: React.Dispatch<React.SetStateAction<string>>;
  weeks: number;
  setMsg: (s: string) => void;
  clearMsgLater: (ms: number) => void;
};

export const StrengthSportSeasonCard: React.FC<StrengthSportSeasonCardProps> = ({
  season,
  plan,
  mode,
  annual,
  annualCycleSel,
  meet2Date,
  setMeet2Date,
  meet3Date,
  setMeet3Date,
  weeks,
  setMsg,
  clearMsgLater,
}) => {
  const { locale, L } = useSsT();
  const {
    seasonPresetId,
    setSeasonPresetId,
    seasonPlan,
    setSeasonPlan,
    seasonHorizon,
    setSeasonHorizon,
    seasonBlockWeeks,
    setSeasonBlockWeeks,
    seasonStale,
    seasonExtendTo,
    seasonAnnual,
    handleBuildSeason,
    handleBuildMultiMeet,
    handleBuildAnnualFromCycles,
    handleRecommendSeason,
    handleExtendSeason,
    handleBuildSeasonPro,
    handleCopySeason,
    handlePrintSeason,
    handleSeasonIcs,
    handleOpenSeasonBlock,
  } = season;
  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={handleBuildAnnualFromCycles}
          style={{
            ...BTN_SMALL,
            background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
            color: 'var(--accent-contrast, #06281c)',
            border: '1px solid transparent',
          }}
        >
          {L(
            `📚 Год из циклов (${annualCycleSel?.length || 3})`,
            `📚 Year from cycles (${annualCycleSel?.length || 3})`,
          )}
        </button>
        {(plan?.mode ?? mode) === 'strongman' ? (
          <button
            type="button"
            onClick={handleBuildSeason}
            style={{
              ...BTN_SMALL,
              background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
              color: 'var(--accent-contrast, #06281c)',
              border: '1px solid transparent',
            }}
          >
            {L('✦ Сезон 2 пика')}
          </button>
        ) : (
          <span
            data-ss="season-hint"
            style={{ fontSize: 11, color: 'var(--text, #f8fafc)', opacity: 0.75, alignSelf: 'center', lineHeight: 1.4 }}
          >
            {L('Два пика: «Год из циклов» или «Профессиональный сезон»')}
          </span>
        )}
      </div>
      <div data-ss="season-hint-flow" style={{ fontSize: 11, color: 'var(--text, #f8fafc)', opacity: 0.75, lineHeight: 1.4 }}>
        {L(
          'Сезон — один поток: «Год из циклов» / «Профессиональный сезон» / «Сезон из 2–3 стартов»; «Сезон 2 пика» — быстрый стронг-вариант.',
        )}
      </div>
      {annual && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
            {L(
              `Год: ${annual.totalWeeks}нед · ${annual.blocks.length} блоков`,
              `Year: ${annual.totalWeeks} wks · ${annual.blocks.length} blocks`,
            )}
          </span>
        </div>
      )}
      <div data-ss="multi-meet" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>{L('Мультистарт: 2–3 старта')}</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Field label={L('Дата 2-го старта')}>
            <input
              type="date"
              aria-label={L('Дата 2-го старта')}
              value={meet2Date}
              onChange={(e) => setMeet2Date(e.target.value)}
              style={{ ...INPUT, minHeight: 44 }}
            />
          </Field>
          <Field label={L('Дата 3-го старта')}>
            <input
              type="date"
              aria-label={L('Дата 3-го старта')}
              value={meet3Date}
              onChange={(e) => setMeet3Date(e.target.value)}
              style={{ ...INPUT, minHeight: 44 }}
            />
          </Field>
        </div>
        <button
          type="button"
          data-ss="multi-meet-build"
          onClick={handleBuildMultiMeet}
          disabled={!plan}
          style={{
            ...BTN_SMALL,
            background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
            color: 'var(--accent-contrast, #06281c)',
            border: '1px solid transparent',
            opacity: plan ? 1 : 0.5,
          }}
        >
          {L('🗓 Собрать сезон из 2–3 стартов')}
        </button>
      </div>
      <SectionCard
        id="ss-season-pro"
        icon="🧭"
        title={L('Профессиональный сезон ТА/стронг')}
        subtitle={L('Фазы → циклы: GPP → база → наращивание → пик → тейпер → переход')}
        accent={!!seasonPlan}
        collapsible
        defaultOpen={false}
        status={seasonPlan ? (validateSeasonPeriodization(seasonPlan).warnings.length ? 'warn' : 'ok') : undefined}
        summary={
          seasonPlan
            ? `${locale === 'en' ? `${seasonPlan.blocks.length} blocks` : ruCount(seasonPlan.blocks.length, RU_BLOCKS)} · ${L(`${seasonPlan.totalWeeks} нед`, `${seasonPlan.totalWeeks} wks`)} · ${seasonPlan.presetLabel}`
            : L('подбор блоков под цель, уровень и дату старта')
        }
      >
        <div data-ss="season-pro">
          <StrengthPopupSelect
            label={L('Пресет сезона')}
            value={seasonPresetId}
            onChange={(v) => {
              setSeasonPresetId(v);
              setSeasonPlan(null);
              try {
                clearSeasonPlan();
              } catch {
                /* noop */
              }
            }}
            strong={mode === 'strongman'}
            options={[
              { id: '', label: L('Авто (по цели и старту)'), desc: L('планировщик выберет сам') },
              ...seasonPresetsFor(mode).map((p) => ({ id: p.id, label: p.label, desc: p.desc })),
            ]}
          />
          <Field label={L('Горизонт сезона, нед')}>
            <input
              type="number"
              min={4}
              max={52}
              step={1}
              aria-label={L('Горизонт сезона, недель')}
              value={seasonHorizon ?? weeks}
              onChange={(e) => {
                const v = Number(e.target.value);
                setSeasonHorizon(Number.isFinite(v) && v > 0 ? Math.max(4, Math.min(52, Math.round(v))) : null);
              }}
              style={INPUT}
            />
            <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', opacity: 0.6, marginTop: 4 }}>
              {L(
                `Авто = слайдер мезоцикла (${weeks} нед); 4-52 - вручную`,
                `Auto = mesocycle slider (${weeks} wks); 4-52 manual`,
              )}
            </div>
          </Field>
          {(() => {
            const preset = seasonPlan?.presetId ? getSeasonPreset(seasonPlan.presetId) : undefined;
            const phases = preset?.phases || [];
            if (!phases.length) return null;
            return (
              <div style={{ marginTop: 8 }}>
                <BbRowSwitch
                  checked={!!seasonBlockWeeks}
                  onChange={(v) =>
                    setSeasonBlockWeeks(v ? phases.map((p) => Math.max(1, Math.min(12, p.weight))) : null)
                  }
                  icon="📐"
                  accent="#30d158"
                  ariaLabel={L('Цели по блокам')}
                  title={L('Цели по блокам')}
                  desc={L('свои недели на каждую фазу')}
                />
                {seasonBlockWeeks && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
                    {phases.map((ph, i) => (
                      <Field key={`${ph.phase}-${i}`} label={ph.label}>
                        <input
                          type="number"
                          min={1}
                          max={12}
                          step={1}
                          aria-label={L(`Блок ${ph.label}, нед`, `Block ${ph.label}, wks`)}
                          value={seasonBlockWeeks[i] ?? ph.weight}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setSeasonBlockWeeks((prev) => {
                              const base = prev ? [...prev] : phases.map((p) => p.weight);
                              base[i] = Number.isFinite(v)
                                ? Math.max(1, Math.min(12, Math.round(v)))
                                : phases[i]?.weight || 1;
                              return base;
                            });
                          }}
                          style={INPUT}
                        />
                      </Field>
                    ))}
                    <div style={{ gridColumn: '1 / -1', fontSize: 10, color: 'var(--text, #f8fafc)', opacity: 0.6 }}>
                      {L('Сумма задаёт горизонт; тейпер ограничен 2 нед; при датах старта цели игнорируются.')}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <button
              type="button"
              data-ss="season-recommend"
              onClick={handleRecommendSeason}
              style={{ ...BTN, flex: 1, minWidth: 150 }}
            >
              {L('🧭 Рассчитать сезон')}
            </button>
            <button
              type="button"
              data-ss="season-build"
              onClick={handleBuildSeasonPro}
              disabled={seasonStale}
              title={seasonStale ? L('Параметры изменились — нажмите «Рассчитать»') : undefined}
              aria-label={
                seasonStale ? L('Собрать сезон недоступно: параметры изменились — нажмите «Рассчитать»') : undefined
              }
              style={{
                ...(mode === 'strongman' ? BTN_STRONG : BTN_PRIMARY),
                flex: 1.2,
                minWidth: 150,
                opacity: seasonStale ? 0.5 : 1,
                cursor: seasonStale ? 'not-allowed' : 'pointer',
              }}
            >
              {L('✦ Собрать сезон')}
            </button>
            {seasonExtendTo != null && (
              <button
                type="button"
                data-ss="season-extend"
                onClick={handleExtendSeason}
                style={{ ...BTN_SMALL, flex: 1, minWidth: 150 }}
              >
                {L(`Расширить горизонт до ${seasonExtendTo} нед`, `Extend horizon to ${seasonExtendTo} wks`)}
              </button>
            )}
          </div>
          {seasonStale && (
            <div
              data-ss="season-stale"
              role="status"
              style={{
                marginTop: 8,
                fontSize: 11.5,
                fontWeight: 700,
                color: 'var(--text, #f8fafc)',
                background: 'rgba(245,158,11,0.10)',
                border: '1px solid rgba(245,158,11,0.28)',
                borderRadius: 10,
                padding: '8px 10px',
                lineHeight: 1.45,
              }}
            >
              {L(
                '🔁 Параметры изменились — нажмите «Рассчитать», чтобы обновить сезон (сборка устаревшего сезона недоступна).',
              )}
            </div>
          )}
          {seasonPlan && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {seasonPlan.blocks.map((b, i) => {
                  const ph = SEASON_PHASE_META[b.phase];
                  return (
                    <span
                      key={`${b.cycleId}_${i}`}
                      data-ss="season-block"
                      title={`${b.title} · ${b.note}`}
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: '4px 8px',
                        borderRadius: 9,
                        background: `${ph.color}1f`,
                        border: `1px solid ${ph.color}55`,
                        color: 'var(--text, #f8fafc)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {L(`${ph.short}·${b.weeks}н`, `${ph.short}·${b.weeks}w`)}
                    </span>
                  );
                })}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {seasonSummaryLines(seasonPlan).map((line, i) => {
                  const b = seasonPlan.blocks[i];
                  const ph = b ? SEASON_PHASE_META[b.phase] : null;
                  return (
                    <div
                      key={i}
                      style={{
                        fontSize: 11,
                        color: 'var(--text, #f8fafc)',
                        lineHeight: 1.45,
                        borderLeft: `3px solid ${ph?.color || 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                        paddingLeft: 8,
                        display: 'flex',
                        gap: 6,
                        alignItems: 'center',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span style={{ flex: 1, minWidth: 160 }}>
                        {line}
                        {b?.note && <span style={{ opacity: 0.85 }}> · {b.note}</span>}
                      </span>
                      {seasonAnnual?.blocks?.[i]?.plan && (
                        <button
                          type="button"
                          data-ss="season-open"
                          onClick={() => handleOpenSeasonBlock(i)}
                          style={{
                            ...BTN_SMALL,
                            minHeight: 44,
                            padding: '6px 10px',
                            fontSize: 11,
                            flex: 'none',
                          }}
                        >
                          {L('📥 Открыть')}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              {/* Таймлайн: неделя = ячейка, цвет = фаза (Gantt) */}
              <div data-ss="season-timeline" style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                {seasonPlanWeekCells(seasonPlan).map((c) => (
                  <span
                    key={c.week}
                    data-ss="season-week"
                    data-phase={c.phase}
                    title={L(
                      `Нед ${c.week} · ${c.phaseLabel} — ${c.title}`,
                      `Wk ${c.week} · ${c.phaseLabel} — ${c.title}`,
                    )}
                    style={{
                      fontSize: 9,
                      width: 24,
                      height: 24,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: 7,
                      background: `${c.color}26`,
                      border: `1px solid ${c.color}66`,
                      color: 'var(--text, #f8fafc)',
                      fontWeight: c.blockStart ? 800 : 600,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {c.week}
                  </span>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  data-ss="season-copy"
                  onClick={handleCopySeason}
                  style={{ ...BTN_SMALL, flex: 1, minWidth: 120 }}
                >
                  {L('⎙ Копировать')}
                </button>
                <button
                  type="button"
                  data-ss="season-print"
                  onClick={handlePrintSeason}
                  style={{ ...BTN_SMALL, flex: 1, minWidth: 120 }}
                >
                  {L('🖨 Печать')}
                </button>
                <button
                  type="button"
                  data-ss="season-ics"
                  onClick={handleSeasonIcs}
                  style={{ ...BTN_SMALL, flex: 1, minWidth: 120 }}
                >
                  📅 .ics
                </button>
                <button
                  type="button"
                  data-ss="season-clear"
                  onClick={() => {
                    setSeasonPlan(null);
                    setSeasonPresetId('');
                    try {
                      clearSeasonPlan();
                    } catch {
                      /* noop */
                    }
                    setMsg(L('Сезон сброшен'));
                    clearMsgLater(1600);
                  }}
                  style={{ ...BTN_SMALL, flex: 0.7, minWidth: 90 }}
                >
                  {L('✕ Сброс')}
                </button>
              </div>
              {seasonPlan.rationale.length > 0 && (
                <div
                  style={{
                    fontSize: 10.5,
                    color: 'var(--text, #f8fafc)',
                    background: 'var(--surface-2, #181d26)',
                    padding: '7px 9px',
                    borderRadius: 9,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    lineHeight: 1.5,
                  }}
                >
                  {seasonPlan.rationale.join(' · ')}
                </div>
              )}
              {seasonPlan.warnings.length > 0 && <InfoBanner tone="warn">{seasonPlan.warnings.join(' · ')}</InfoBanner>}
              {validateSeasonPeriodization(seasonPlan).warnings.length > 0 && (
                <InfoBanner tone="info">
                  {L('🧪 Методика:')} {validateSeasonPeriodization(seasonPlan).warnings.join(' · ')}
                </InfoBanner>
              )}
            </div>
          )}
        </div>
      </SectionCard>
    </>
  );
};
