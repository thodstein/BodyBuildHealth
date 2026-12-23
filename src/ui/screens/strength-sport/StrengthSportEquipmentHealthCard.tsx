/**
 * StrengthSportEquipmentHealthCard.tsx — карточка «Оборудование и здоровье» шага «Качество»
 * (вынесено из StrengthSportConstructor.tsx без изменения разметки).
 */
import React from 'react';
import type { SSGymProfile } from '../../../engines/strength-sport/strength-sport-gym-profiles.engine';
import type { StrengthSportInput } from '../../../engines/strength-sport/strength-sport.types';
import { StrengthSportGymProfilesBlock } from './StrengthSportGymProfilesBlock';
import {
  BTN_SMALL,
  CHIP,
  CHIP_ACTIVE,
  ChipToggle,
  Divider,
  EQUIP_RU,
  Field,
  GroupHeading,
  Highlight,
  InfoBanner,
  INPUT,
  MOBILITY_RU,
  SectionCard,
  TEXT_2,
} from './StrengthUI';
import { useSsT } from './strength-sport-i18n';

export type StrengthSportEquipmentHealthCardProps = {
  mode: StrengthSportInput['mode'];
  equipment: string[];
  setEquipment: React.Dispatch<React.SetStateAction<string[]>>;
  gymProfileList: SSGymProfile[];
  gymDeleteConfirmId: string | null;
  setGymDeleteConfirmId: React.Dispatch<React.SetStateAction<string | null>>;
  gymProfileName: string;
  setGymProfileName: React.Dispatch<React.SetStateAction<string>>;
  applyGymProfile: (profile: SSGymProfile) => void;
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
  setMsg: (s: string) => void;
  clearMsgLater: (ms: number) => void;
};

export const StrengthSportEquipmentHealthCard: React.FC<StrengthSportEquipmentHealthCardProps> = ({
  mode,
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
  setMsg,
  clearMsgLater,
}) => {
  const { L } = useSsT();
  return (
    <SectionCard
      icon="🛡️"
      title={L('Оборудование и здоровье')}
      subtitle={L('Ограничения фильтруют пул и темп')}
      collapsible
      defaultOpen={false}
      summary={
        injuries.length
          ? L(`Травмы: ${injuries.length}`, `Injuries: ${injuries.length}`)
          : equipment.length
            ? L(`Инвентарь: ${equipment.length}`, `Equipment: ${equipment.length}`)
            : L('всё доступно')
      }
      status={injuries.length ? 'warn' : equipment.length || mobility.length ? 'ok' : undefined}
    >
      <GroupHeading
        icon="🏋️"
        text={L('Доступное оборудование')}
        desc={L('Пусто — доступно всё; выбор фильтрует пул')}
      />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {(['barbell', 'dumbbell', 'machine', 'cable', 'other'] as const).map((eq) => (
          <ChipToggle
            key={eq}
            active={equipment.includes(eq)}
            onClick={() => setEquipment((s) => (s.includes(eq) ? s.filter((x) => x !== eq) : [...s, eq]))}
          >
            {L((EQUIP_RU as any)[eq] || eq)}
          </ChipToggle>
        ))}
      </div>
      <StrengthSportGymProfilesBlock
        gymProfileList={gymProfileList}
        equipment={equipment}
        gymDeleteConfirmId={gymDeleteConfirmId}
        setGymDeleteConfirmId={setGymDeleteConfirmId}
        gymProfileName={gymProfileName}
        setGymProfileName={setGymProfileName}
        applyGymProfile={applyGymProfile}
        saveCurrentGymProfile={saveCurrentGymProfile}
        confirmDeleteGymProfile={confirmDeleteGymProfile}
      />
      <Divider />
      <GroupHeading icon="🩹" text={L('Травмы — щадящий режим')} desc={L('Снижает вес ×0.6 и RIR+1, прячет осевые')} />
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <input
          aria-label={L('Травмы: локации через запятую')}
          value={injInput}
          onChange={(e) => setInjInput(e.target.value)}
          placeholder={L('напр.: колено, плечо')}
          style={{ ...INPUT, flex: 1, minWidth: 160 }}
        />
        <button
          type="button"
          onClick={() => {
            const parts = injInput
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
            setInjuries(parts.map((p) => ({ location: p, type: 'joint' })));
            setMsg(parts.length ? L('✦ Травмы применены') : L('Список очищен'));
            clearMsgLater(1800);
          }}
          style={BTN_SMALL}
        >
          {L('Применить')}
        </button>
      </div>
      {injuries.length > 0 && (
        <InfoBanner tone="warn">
          <Highlight color="#ff9f0a">{L('Щадящий')}</Highlight>: {injuries.map((j: any) => j.location).join(', ')}{' '}
          {L('— вес ×0.6–0.7, RIR+1')}
        </InfoBanner>
      )}
      <Divider />
      <GroupHeading icon="🤸" text={L('Мобильность')} desc={L('Фильтрует глубокие амплитуды')} />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {(['shoulder', 'hip', 'knee', 'ankle', 'wrist', 'lower_back'] as const).map((m) => (
          <ChipToggle
            key={m}
            active={mobility.includes(m)}
            onClick={() => setMobility((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]))}
          >
            {L((MOBILITY_RU as any)[m])}
          </ChipToggle>
        ))}
      </div>
      <Divider />
      <GroupHeading
        icon="🎛️"
        text={L('Выбор упражнений и ограничения')}
        desc={L('TP-B-02: экзотика · осевая нагрузка · покрышка · своё тело')}
      />
      <div data-ss="exercise-selection-toggles" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-ss="allow-exotic"
          aria-pressed={allowExotic}
          aria-label={L('Разрешить экзотические упражнения')}
          onClick={() => setAllowExotic((v) => !v)}
          style={{ ...(allowExotic ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
        >
          {L('Разрешить экзотические упражнения')}
        </button>
        <button
          type="button"
          data-ss="avoid-axial"
          aria-pressed={avoidAxialLoad}
          aria-label={L('Избегать осевой нагрузки')}
          onClick={() => setAvoidAxialLoad((v) => !v)}
          style={{ ...(avoidAxialLoad ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
        >
          {L('Избегать осевой нагрузки')}
        </button>
        {(mode === 'strongman' || mode === 'hybrid' || tireFixedMass) && (
          <button
            type="button"
            data-ss="tire-fixed-mass"
            aria-pressed={tireFixedMass}
            aria-label={L('Покрышка: фиксированная масса снаряда')}
            onClick={() => setTireFixedMass((v) => !v)}
            style={{ ...(tireFixedMass ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
          >
            {L('Покрышка: фиксированная масса')}
          </button>
        )}
      </div>
      <div
        data-ss="bw-capability"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}
      >
        <Field label={L('Подтягивания (строгие), раз')} hint={L('0/пусто = не указано; 0–50')}>
          <input
            type="number"
            data-ss="bw-pullups"
            aria-label={L('Подтягивания строгие, максимум повторов')}
            min={0}
            max={50}
            step={1}
            value={bodyweightCapability.pullUpsStrict ?? ''}
            placeholder="0..50"
            onChange={(e) => {
              const raw = String(e.target.value ?? '').trim();
              setBodyweightCapability((prev) => {
                const next = { ...(prev || {}) };
                if (raw === '') {
                  delete next.pullUpsStrict;
                  return next;
                }
                const n = Number(raw);
                const v = Number.isFinite(n) ? Math.max(0, Math.min(50, Math.trunc(n))) : 0;
                if (v > 0) next.pullUpsStrict = v;
                else delete next.pullUpsStrict;
                return next;
              });
            }}
            style={{ ...INPUT, minHeight: 44, fontVariantNumeric: 'tabular-nums' }}
          />
        </Field>
        <Field label={L('Брусья (строгие), раз')} hint={L('0/пусто = не указано; 0–50')}>
          <input
            type="number"
            data-ss="bw-dips"
            aria-label={L('Брусья строгие, максимум повторов')}
            min={0}
            max={50}
            step={1}
            value={bodyweightCapability.dipsStrict ?? ''}
            placeholder="0..50"
            onChange={(e) => {
              const raw = String(e.target.value ?? '').trim();
              setBodyweightCapability((prev) => {
                const next = { ...(prev || {}) };
                if (raw === '') {
                  delete next.dipsStrict;
                  return next;
                }
                const n = Number(raw);
                const v = Number.isFinite(n) ? Math.max(0, Math.min(50, Math.trunc(n))) : 0;
                if (v > 0) next.dipsStrict = v;
                else delete next.dipsStrict;
                return next;
              });
            }}
            style={{ ...INPUT, minHeight: 44, fontVariantNumeric: 'tabular-nums' }}
          />
        </Field>
      </div>
      <div data-ss-hint="1" style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}>
        {L('Эти параметры попадают в следующую сборку (TP-B-02); «Качество» доступно после первого плана.')}
      </div>
    </SectionCard>
  );
};
