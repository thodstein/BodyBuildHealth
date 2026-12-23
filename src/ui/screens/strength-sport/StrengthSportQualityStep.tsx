/**
 * StrengthSportQualityStep.tsx — шаг «Качество» конструктора ТА/стронг
 * (вынесено из StrengthSportConstructor.tsx без изменения разметки).
 */
import React from 'react';
import { SM_SIMULATOR_NOTE } from '../../../engines/strength-sport/strength-sport-contest-simulator.engine';
import { WL_WEAKPOINT_LABELS } from '../../../engines/strength-sport/strength-sport-weakpoint';
import { SM_WEAKPOINT_LABELS } from '../../../engines/strength-sport/strength-sport-sm-biomechanics.engine';
import type { StrengthSportInput, StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import type { StrengthSportWorkMode } from './strength-sport-params-schema';
import { StrengthPedContextCard } from './StrengthPedContextCard';
import { StrengthSportCheckinCard } from './StrengthSportCheckinCard';
import { StrengthSportEquipmentHealthCard } from './StrengthSportEquipmentHealthCard';
import { StrengthPainAdvisoryCard } from './StrengthPainAdvisoryCard';
import { StrengthGlossaryCard } from './StrengthGlossaryCard';
import { StrengthGlossaryProCard } from './StrengthGlossaryProCard';
import { StrengthMethodologyGuideCard } from './StrengthMethodologyGuideCard';
import { StrengthCyclesGuideCard } from './StrengthCyclesGuideCard';
import { BTN_SMALL, ChipToggle, Highlight, InfoBanner, SectionCard, ZONE_RU, ruLabel } from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

export type StrengthSportQualityStepProps = {
  plan: StrengthSportPlan | null;
  mode: StrengthSportInput['mode'];
  workMode: StrengthSportWorkMode;
  weakPoints: string[];
  setWeakPoints: React.Dispatch<React.SetStateAction<string[]>>;
  diagnosticLevel: any;
  acwr: any;
  contestSim: any;
  pedSubstances: string[];
  pedPhase: any;
  setPedPhase: React.Dispatch<React.SetStateAction<any>>;
  pedContested: boolean;
  setPedContested: React.Dispatch<React.SetStateAction<boolean>>;
  handleOpenPharma: () => void;
  checkin: any;
  setCheckin: React.Dispatch<React.SetStateAction<any>>;
  setAutoDeload: React.Dispatch<React.SetStateAction<boolean>>;
  setMsg: (s: string) => void;
  clearMsgLater: (ms: number) => void;
  equipment: string[];
  setEquipment: React.Dispatch<React.SetStateAction<string[]>>;
  gymProfileList: any[];
  gymDeleteConfirmId: string | null;
  setGymDeleteConfirmId: React.Dispatch<React.SetStateAction<string | null>>;
  gymProfileName: string;
  setGymProfileName: React.Dispatch<React.SetStateAction<string>>;
  applyGymProfile: (profile: any) => void;
  saveCurrentGymProfile: () => void;
  confirmDeleteGymProfile: (id: string) => void;
  injuries: any[];
  setInjuries: React.Dispatch<React.SetStateAction<any[]>>;
  mobility: string[];
  setMobility: React.Dispatch<React.SetStateAction<string[]>>;
  injInput: string;
  setInjInput: React.Dispatch<React.SetStateAction<string>>;
  allowExotic: boolean;
  setAllowExotic: React.Dispatch<React.SetStateAction<boolean>>;
  avoidAxialLoad: boolean;
  setAvoidAxialLoad: React.Dispatch<React.SetStateAction<boolean>>;
  tireFixedMass: boolean;
  setTireFixedMass: React.Dispatch<React.SetStateAction<boolean>>;
  bodyweightCapability: { pullUpsStrict?: number; dipsStrict?: number };
  setBodyweightCapability: React.Dispatch<React.SetStateAction<{ pullUpsStrict?: number; dipsStrict?: number }>>;
  painNeedsAttention: boolean;
  openTrainingTab: (detail: string) => void;
  navRow: React.ReactNode;
};

export const StrengthSportQualityStep: React.FC<StrengthSportQualityStepProps> = ({
  plan,
  mode,
  workMode,
  weakPoints,
  setWeakPoints,
  diagnosticLevel,
  acwr,
  contestSim,
  pedSubstances,
  pedPhase,
  setPedPhase,
  pedContested,
  setPedContested,
  handleOpenPharma,
  checkin,
  setCheckin,
  setAutoDeload,
  setMsg,
  clearMsgLater,
  equipment,
  setEquipment,
  gymProfileList,
  gymDeleteConfirmId,
  setGymDeleteConfirmId,
  gymProfileName,
  setGymProfileName,
  applyGymProfile,
  saveCurrentGymProfile,
  confirmDeleteGymProfile,
  injuries,
  setInjuries,
  mobility,
  setMobility,
  injInput,
  setInjInput,
  allowExotic,
  setAllowExotic,
  avoidAxialLoad,
  setAvoidAxialLoad,
  tireFixedMass,
  setTireFixedMass,
  bodyweightCapability,
  setBodyweightCapability,
  painNeedsAttention,
  openTrainingTab,
  navRow,
}) => {
  const { L } = useSsT();
  return (
    <div className="ss-pane" data-pane="quality" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <SectionCard
        icon="🎯"
        title={L('Слабые точки')}
        subtitle={L('Объём ×1.15 на выбранные зоны')}
        summary={
          weakPoints.length
            ? L(`Выбрано: ${weakPoints.length}/2`, `Selected: ${weakPoints.length}/2`)
            : L('не выбраны — план сбалансирован')
        }
        status={weakPoints.length ? 'ok' : undefined}
      >
        <div data-ss="wl-weakpoints" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {Object.entries(WL_WEAKPOINT_LABELS).map(([k, label]) => (
            <ChipToggle
              key={k}
              active={weakPoints.includes(k)}
              onClick={() =>
                setWeakPoints((s) => (s.includes(k) ? s.filter((x) => x !== k) : s.length >= 2 ? s : [...s, k]))
              }
            >
              {L(label)}
            </ChipToggle>
          ))}
        </div>
        {(plan?.mode ?? mode) === 'strongman' && (
          <div data-ss="sm-weakpoints" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {Object.entries(SM_WEAKPOINT_LABELS).map(([k, label]) => (
              <ChipToggle
                key={k}
                active={weakPoints.includes(k)}
                onClick={() =>
                  setWeakPoints((s) => (s.includes(k) ? s.filter((x) => x !== k) : s.length >= 2 ? s : [...s, k]))
                }
              >
                {L(label)}
              </ChipToggle>
            ))}
          </div>
        )}
        {diagnosticLevel ? (
          <InfoBanner tone={diagnosticLevel === 'critical' ? 'warn' : 'info'}>
            {L('Уровень диагностики из хаба:')} <Highlight>{diagnosticLevel}</Highlight>
            {diagnosticLevel === 'critical' ? L(' — объём ×0.85, RIR+1 на сборке') : ''}
          </InfoBanner>
        ) : (
          <InfoBanner tone="info">
            {L('Диагностика не подключена — инъекции коррекций выключены, план параметрический.')}
          </InfoBanner>
        )}
        {acwr && (
          <InfoBanner tone={acwr.zone === 'dangerous' ? 'warn' : acwr.zone === 'caution' ? 'warn' : 'info'}>
            <Highlight color={acwr.zone === 'dangerous' ? '#ff3b30' : acwr.zone === 'caution' ? '#ff9f0a' : '#30d158'}>
              ACWR {acwr.ratio}
            </Highlight>{' '}
            · {L(ruLabel(ZONE_RU, acwr.zone))}
          </InfoBanner>
        )}
        {contestSim && mode === 'strongman' && (
          <div
            style={{
              background: 'rgba(245,158,11,0.10)',
              border: '1px solid rgba(245,158,11,0.22)',
              borderRadius: 10,
              padding: '8px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            {contestSim.hasEstimate ? (
              <div style={{ fontSize: 11, fontWeight: 700, color: '#f59e0b' }}>
                {L(
                  `🏆 Симулятор: ${contestSim.totalPoints} pts → прогноз ${contestSim.predictedPlace} место из 10`,
                  `🏆 Simulator: ${contestSim.totalPoints} pts → predicted ${contestSim.predictedPlace} of 10`,
                )}
              </div>
            ) : (
              <div style={{ fontSize: 11, fontWeight: 700, color: '#f59e0b' }}>
                {L('🏆 Симулятор: прогноза нет — не хватает данных по ивентам')}
              </div>
            )}
            {contestSim.weakEvents.length > 0 && (
              <div style={{ fontSize: 10, color: '#f59e0b' }}>
                {L(
                  `Слабые: ${contestSim.weakEvents.join(', ')} — объём ×1.15 на них`,
                  `Weak: ${contestSim.weakEvents.join(', ')} — volume ×1.15 on them`,
                )}
              </div>
            )}
            {!contestSim.hasEstimate && contestSim.noDataNote && (
              <div style={{ fontSize: 10, color: '#f59e0b' }}>{contestSim.noDataNote}</div>
            )}
            {contestSim.noData.length > 0 && (
              <div style={{ fontSize: 10, color: '#f59e0b' }}>
                {L(
                  `⚠ Без честной базы (очки не начислены): ${contestSim.noData.join(', ')} — задайте свой ПМ по этим ивентам`,
                  `⚠ No honest baseline (points not awarded): ${contestSim.noData.join(', ')} — set your own 1RM for these events`,
                )}
              </div>
            )}
            <div style={{ fontSize: 10, color: '#f59e0b' }}>
              {L(
                `Оценено ивентов: ${contestSim.events.filter((e: any) => e.hasData).length} из ${contestSim.events.length}`,
                `Events assessed: ${contestSim.events.filter((e: any) => e.hasData).length} of ${contestSim.events.length}`,
              )}
            </div>
            <div data-ss="sim-heuristic" style={{ fontSize: 10, color: '#f59e0b', lineHeight: 1.45 }}>
              {SM_SIMULATOR_NOTE}
            </div>
          </div>
        )}
        <div data-ss="ped-honesty-note" style={{ fontSize: 12, color: 'var(--text, #f8fafc)', opacity: 0.86, lineHeight: 1.45 }}>
          {L(
            'ПЭД-контекст не меняет объём: специфических исследований по нагрузке у пользователей ААС нет (mrvMult = 1.00). Дозы не назначаются и не запрашиваются; профиль — только для предупреждений и дисклеймера.',
          )}
        </div>
      </SectionCard>

      <StrengthPedContextCard
        substances={pedSubstances}
        phase={pedPhase}
        contested={pedContested}
        workMode={workMode}
        onPhaseChange={setPedPhase}
        onContestedChange={setPedContested}
        onOpenPharma={handleOpenPharma}
        defaultOpen={false}
      />

      <StrengthSportCheckinCard
        checkin={checkin}
        setCheckin={setCheckin}
        setAutoDeload={setAutoDeload}
        setMsg={setMsg}
        clearMsgLater={clearMsgLater}
      />

      <StrengthSportEquipmentHealthCard
        mode={mode}
        equipment={equipment}
        setEquipment={setEquipment}
        gymProfileList={gymProfileList}
        gymDeleteConfirmId={gymDeleteConfirmId}
        setGymDeleteConfirmId={setGymDeleteConfirmId}
        gymProfileName={gymProfileName}
        setGymProfileName={setGymProfileName}
        applyGymProfile={applyGymProfile}
        saveCurrentGymProfile={saveCurrentGymProfile}
        confirmDeleteGymProfile={confirmDeleteGymProfile}
        injuries={injuries}
        setInjuries={setInjuries}
        mobility={mobility}
        setMobility={setMobility}
        injInput={injInput}
        setInjInput={setInjInput}
        allowExotic={allowExotic}
        setAllowExotic={setAllowExotic}
        avoidAxialLoad={avoidAxialLoad}
        setAvoidAxialLoad={setAvoidAxialLoad}
        tireFixedMass={tireFixedMass}
        setTireFixedMass={setTireFixedMass}
        bodyweightCapability={bodyweightCapability}
        setBodyweightCapability={setBodyweightCapability}
        setMsg={setMsg}
        clearMsgLater={clearMsgLater}
      />

      <div data-ss="pain-advisory-host">
        <StrengthPainAdvisoryCard defaultOpen={false} forceOpen={painNeedsAttention} />
      </div>

      <div data-ss="tools-card">
        <SectionCard
          icon="🧰"
          title={L('Диагностика и инструменты')}
          subtitle={L('Переходы в профильные хабы тренировки (training-open-tab)')}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {mode !== 'strongman' && (
              <button
                type="button"
                data-ss="tool-wl-diagnostics"
                aria-label={L('Диагностика ТА')}
                onClick={() => openTrainingTab('wl_diagnostics_hub')}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                {L('🩻 Диагностика ТА')}
              </button>
            )}
            {(mode === 'strongman' || mode === 'hybrid') && (
              <button
                type="button"
                data-ss="tool-sm-diagnostics"
                aria-label={L('Диагностика стронга')}
                onClick={() => openTrainingTab('strongman_diagnostics_hub')}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                {L('🪨 Диагностика стронга')}
              </button>
            )}
            <button
              type="button"
              data-ss="tool-strength-analysis"
              aria-label={L('Анализ силы')}
              onClick={() => openTrainingTab('strength_analysis')}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              {L('📊 Анализ силы')}
            </button>
            <button
              type="button"
              data-ss="tool-exercise-lab"
              aria-label="Exercise Lab"
              onClick={() => openTrainingTab('exercise_lab')}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              🏋 Exercise Lab
            </button>
          </div>
        </SectionCard>
      </div>

      {/* Волна 6: словарь терминов и FAQ (свёрнут по умолчанию, поиск внутри карточки). */}
      <div data-ss="glossary-host">
        <StrengthGlossaryCard defaultOpen={false} />
      </div>
      <div data-ss="glossary-pro-host">
        <StrengthGlossaryProCard defaultOpen={false} />
      </div>
      <div data-ss="methodology-guide-host">
        <StrengthMethodologyGuideCard defaultOpen={false} />
      </div>
      <div data-ss="cycles-guide-host">
        <StrengthCyclesGuideCard defaultOpen={false} />
      </div>

      {navRow}
    </div>
  );
};
