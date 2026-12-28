/**
 * arm-rulebook-panel.tsx — PRO-7 P2: правила соревнований одной карточкой.
 *
 * Армрестлинг: WAF 2026 (снапшот) — категория/весовая по полу, возрасту, весу и
 * рабочей руке + честный статус проверок (без взвешивания = needs_review).
 * Армлифтинг: Armlifting USA 2026 протоколы снаряда (Worlds / World Super Series) —
 * попытки (unlimited / one minute max / medley 60s) и симуляция с последствием промаха.
 *
 * Ничего не додумывается: снапшот WAF 2026 неполон (женские 60+/70+ в правилах
 * не выделены, Junior 23 Para — fallback взрослой сетки; см. limitations),
 * вывод помечен event-specific, решение по допуску/протоколу — за организатором.
 */
import React from 'react';
import { AdBanner, AdBtn, AdCard, AdChip, AdField, AdGrid, AdSec, AdStat } from './arm-design-system';
import { loadArmMeasurements } from '../../../engines/arm/arm-measurements.store';
import type { ArmMeasurementKey } from '../../../engines/arm/arm-measurements.engine';
import {
  ARMLIFTING_USA_2026_SNAPSHOT,
  WAF_2026_FOULS,
  WAF_2026_GENERAL_RULES,
  WAF_2026_PARA_RULES,
  WAF_2026_SNAPSHOT,
  WAF_2026_UNIVERSAL_WORDS,
  WAF_2026_UNIVERSAL_WORD_SHOULDER_NOTE,
  WAF_2026_WARNINGS,
  getImplementProtocolFor,
  type ArmliftingAttemptMode,
  type ArmliftingMissConsequence,
  type ArmliftingUsaImplement,
  type ArmSide,
  type ArmSex,
} from '../../../engines/arm/arm-rulebook';
import { evaluateWafEligibility } from '../../../engines/arm/arm-rulebook-eligibility.engine';
import { buildAttemptStrategy, simulateImplementProtocol } from '../../../engines/arm/arm-rulebook-simulation.engine';
import { ARM_EVIDENCE_LEVEL_RU, ARM_METHODOLOGY_PRINCIPLES } from '../../../engines/arm/arm-methodology';
import { buildArmAutocoach } from '../../../engines/arm/arm-autocoach.engine';
import { PLATFORM_RULES_2026, platformRuleFor } from '../../../engines/arm/arm-pro5-platform-rules.engine';
import { platformIsInternal, platformWrKnown } from '../../../engines/arm/arm-platform.engine';
import { ARM_CONTEST_PREP_EVIDENCE_NOTES } from '../../../engines/arm/arm-competition-prep.engine';
import { buildArmMeetDayPlan } from '../../../engines/arm/arm-competition-prep.engine';
import {
  ARM_PRETABLE_ROUTINE,
  buildArmCooldown,
  buildArmMobilityFlow,
  buildArmWarmupRamp,
  type ArmMobilityFocus,
  type WarmupSessionKind,
} from '../../../engines/arm/arm-warmup.engine';
import { ruCount, RU_SECTIONS } from '../../../engines/ru-plural';
import { armL, armLDeep, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';

/** Число + существительное: RU — через ruCount, EN/ES — явные формы (короткие шаблоны не компилируются). */
function countOf(
  locale: ArmLang,
  n: number,
  forms: readonly [string, string, string],
  one: string,
  many: string,
  esOne: string,
  esMany: string,
): string {
  if (locale === 'ru') return ruCount(n, forms);
  if (locale === 'es') return `${n} ${n === 1 ? esOne : esMany}`;
  return `${n} ${n === 1 ? one : many}`;
}

const IMPLEMENTS: Array<{ id: ArmliftingUsaImplement; label: string }> = [
  { id: 'axle_60mm', label: 'Axle 60 мм (Worlds)' },
  { id: 'sse_anvil', label: 'SSE Anvil (Worlds)' },
  { id: 'saxon_bar_2x5', label: 'Saxon 2×5" медли (Worlds)' },
  { id: 'saxon_bar_3x4', label: 'Saxon 3×4" (Super Series)' },
  { id: 'grandfather_clock', label: 'Grandfather Clock (Super Series)' },
  { id: 'raptor_175', label: 'Raptor 1.75" (Super Series)' },
  { id: 'country_crush_2', label: 'Country Crush 2" (Super Series)' },
  { id: 'blue_fat_gripz', label: 'Blue Fat Gripz DOH (Super Series)' },
  { id: 'hub_freestyle', label: 'Freestyle Hub (Super Series)' },
];

/** Снаряд протокола → ключ единого профиля замеров ARM (для подстановки опенера). */
const IMPL_MEASUREMENT_KEY: Partial<Record<ArmliftingUsaImplement, ArmMeasurementKey>> = {
  axle_60mm: 'axleKg',
  saxon_bar_2x5: 'saxonKg',
  saxon_bar_3x4: 'saxonKg',
  country_crush_2: 'countryCrushKg',
  blue_fat_gripz: 'fatGripzKg',
  hub_freestyle: 'hubKg',
};

const ATTEMPT_MODE_LABELS: Record<ArmliftingAttemptMode, string> = {
  unlimited: 'без лимита попыток в минуту',
  three_increasing_weights: 'фиксированные 3 попытки',
  one_minute_max: '1 попытка за 60 с',
  medley_60s: 'медли 60 с',
};

const MISS_CONSEQUENCE_LABELS: Record<ArmliftingMissConsequence, string> = {
  eliminate_from_event: 'выбывание',
  no_elimination: 'без выбывания',
  not_specified: 'не указан',
};

const WARMUP_KIND_OPTIONS: Array<{ id: WarmupSessionKind; label: string }> = [
  { id: 'heavy', label: 'Тяжёлая' },
  { id: 'pump', label: 'Памп' },
  { id: 'tech', label: 'Техника' },
  { id: 'table', label: 'Стол' },
  { id: 'grip', label: 'Хват' },
];

const MOBILITY_FOCUS_OPTIONS: Array<{ id: ArmMobilityFocus; label: string }> = [
  { id: 'none', label: 'Общая' },
  { id: 'wrist', label: 'Кисть' },
  { id: 'forearm', label: 'Предплечье' },
  { id: 'elbow', label: 'Локоть' },
];

/** Русские подписи уровней доказательности (общая карта с экспортом/печатью ARM). */
function evidenceLevelLabel(level: string): string {
  return armL(ARM_EVIDENCE_LEVEL_RU[level] ?? level);
}

/** Русские названия протоколов Armlifting USA 2026; исходное имя остаётся в title и data-атрибуте. */
const PROTOCOL_LABELS_RU: Record<string, string> = {
  'worlds-axle-60mm-2026': 'Worlds 2026: Axle 60 мм, максимум',
  'worlds-sse-anvil-2026': 'Worlds 2026: SSE Anvil (Staniewicz), максимум',
  'worlds-saxon-medley-2x5-2026': 'Worlds 2026: Saxon 2×5", медли',
  'super-series-raptor-175-2026': 'Super Series 2026, этап 1: Raptor 1,75", одна рука',
  'super-series-saxon-3x4-2026': 'Super Series 2026, этап 1: Saxon 3×4"',
  'super-series-grandfather-clock-2026': 'Super Series 2026, этап 1: Rogue Grandfather Clock',
  'super-series-country-crush-2026': 'Super Series 2026, этап 2: Country Crush 2"',
  'super-series-blue-fat-gripz-2026': 'Super Series 2026, этап 2: Blue Fat Gripz DOH, две руки',
  'super-series-freestyle-hub-2026': 'Super Series 2026, этап 2: Freestyle Hub (Grip Genie / IronMind)',
};

/** Короткие подписи снарядов для чипов правил помоста 2026 (без сырых id). */
const PLATFORM_RULE_CHIP_LABEL: Record<string, string> = {
  rolling_thunder: 'Rolling Thunder',
  apollon_axle: 'Apollon Axle',
  saxon_bar: 'Saxon Bar',
  hub: 'IronMind Hub',
  ironmind_block: 'IronMind Block',
  raptor_1h: 'Raptor 1.75"',
  grandfather_clock: 'Grandfather Clock',
  anvil: 'SSE Anvil',
  country_crush: 'Country Crush 2"',
  fat_gripz_doh: 'Fat Gripz DOH',
};

/** Статус шкалы правила: внутренний ориентир приложения, WR или классовый лидерборд. */
function platformRuleStatus(implement: string, wrNote: string): string {
  if (platformIsInternal(implement)) return armL('внутренний ориентир приложения (не WR)');
  if (platformWrKnown(implement)) return armL('WR IronMind / официальный ориентир (см. примечание)');
  if (/^Ориентира нет/i.test(wrNote)) return armL('ориентира нет — только кг');
  if (/классов|лидерборд/i.test(wrNote)) return armL('классовый лидерборд (не абсолютный WR)');
  return armL('правила без числового ориентира');
}

/** Подписи фокуса и цели мобилити: движок отдаёт ключи none/general/wrist/forearm/elbow. */
const MOBILITY_TARGET_LABELS_RU: Record<string, string> = {
  none: 'без акцента',
  general: 'общая',
  wrist: 'кисть',
  forearm: 'предплечье',
  elbow: 'локоть',
};

/** Короткие подписи проверок допуска WAF; id остаётся ключом и data-check-id. */
const WAF_CHECK_LABELS_RU: Record<string, string> = {
  rulebook: 'снапшот правил',
  entry_id: 'ID заявки',
  entry_body_weight: 'вес тела',
  entry_arm: 'рабочая рука',
  entry_age: 'возраст',
  requested_category: 'запрошенная категория',
  category: 'категория',
  multi_entry: 'мульти-зачёт',
  competition_time: 'время старта',
  weigh_in: 'взвешивание',
  approved_scale: 'одобренные весы',
  clothing_allowance: 'поправка на одежду',
  artificial_limbs: 'искусственные конечности',
  weigh_in_time: 'время взвешивания',
  weigh_in_window: 'окно взвешивания',
  weigh_in_body_weight: 'вес на взвешивании',
  weight_class: 'весовая категория',
};

/** Para-классы WAF 2026 (как в arm-competition-prep/arm-waf); none — able-bodied. */
const MEET_PARA_OPTIONS: string[] = ['none', 'PID', 'PIU', 'PIDH', 'PIUH', 'VI', 'HI', 'CPD', 'CPU'];

function num(value: string): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export const ArmRulebookPanel: React.FC<{ discipline: string; weightKg?: number; ageYears?: number; sex?: string }> = ({
  discipline,
  weightKg,
  ageYears,
  sex,
}) => {
  const locale = useArmLang();
  const isLift = discipline === 'armlifting';

  const [wafWeight, setWafWeight] = React.useState(String(weightKg && weightKg > 0 ? weightKg : ''));
  const [wafAge, setWafAge] = React.useState(String(ageYears && ageYears > 0 ? ageYears : ''));
  const [wafSex, setWafSex] = React.useState<ArmSex>(sex === 'female' ? 'female' : 'male');
  const [wafArm, setWafArm] = React.useState<ArmSide>('right');
  const sexTouchedRef = React.useRef(false);
  const pickWafSex = (value: ArmSex) => {
    sexTouchedRef.current = true;
    setWafSex(value);
  };

  // Профиль может прийти позже первого рендера (useDataLink грузится асинхронно):
  // заполняем пустые поля, но не затираем уже введённое вручную.
  React.useEffect(() => {
    if (weightKg && weightKg > 0) setWafWeight((prev) => (prev.trim() === '' ? String(weightKg) : prev));
  }, [weightKg]);
  React.useEffect(() => {
    if (ageYears && ageYears > 0) setWafAge((prev) => (prev.trim() === '' ? String(ageYears) : prev));
  }, [ageYears]);
  React.useEffect(() => {
    if (sexTouchedRef.current) return;
    if (sex === 'female' || sex === 'male') setWafSex(sex);
  }, [sex]);

  const [meetStartIso, setMeetStartIso] = React.useState('');
  const [meetWeighInIso, setMeetWeighInIso] = React.useState('');
  const [meetClassKg, setMeetClassKg] = React.useState('');
  const [meetPara, setMeetPara] = React.useState('none');

  const [warmKind, setWarmKind] = React.useState<WarmupSessionKind>('heavy');
  const [warmMobFocus, setWarmMobFocus] = React.useState<ArmMobilityFocus>('none');

  const [impl, setImpl] = React.useState<ArmliftingUsaImplement>('axle_60mm');
  const [platformRuleImpl, setPlatformRuleImpl] = React.useState<string>(
    PLATFORM_RULES_2026[0]?.implement || 'rolling_thunder',
  );
  const [startKg, setStartKg] = React.useState('');
  const [targetKg, setTargetKg] = React.useState('');
  const [stepKg, setStepKg] = React.useState('2.5');
  const [attemptHits, setAttemptHits] = React.useState('1,0,1');

  const waf = React.useMemo(() => {
    const weight = num(wafWeight);
    const age = num(wafAge);
    if (!weight || !age) return null;
    return evaluateWafEligibility(
      { id: 'local', sex: wafSex, ageYears: age, bodyWeightKg: weight, arm: wafArm },
      { competitionAtIso: new Date().toISOString() },
      WAF_2026_SNAPSHOT,
    );
  }, [wafWeight, wafAge, wafSex, wafArm]);

  const protocol = React.useMemo(() => getImplementProtocolFor(ARMLIFTING_USA_2026_SNAPSHOT, impl), [impl]);
  const platformRule = React.useMemo(() => platformRuleFor(platformRuleImpl), [platformRuleImpl]);
  const measurementKg = React.useMemo(() => {
    const key = IMPL_MEASUREMENT_KEY[impl];
    if (!key) return undefined;
    try {
      const v = loadArmMeasurements()?.values?.[key];
      return typeof v === 'number' && v > 0 ? v : undefined;
    } catch {
      return undefined;
    }
  }, [impl]);

  const platformRulesSection = (
    <AdSec
      title={armL('🏋️ Правила снарядов 2026: IronMind / Armlifting USA')}
      hook="platform-rules"
      collapsible
      defaultOpen={false}
      summary={
        platformRule
          ? armL(PLATFORM_RULE_CHIP_LABEL[platformRule.implement] || platformRule.name)
          : armL(`${PLATFORM_RULES_2026.length} снарядов`)
      }
    >
      <AdField label={armL('Снаряд')}>
        <div className="ad-chips">
          {PLATFORM_RULES_2026.map((r) => (
            <AdChip
              key={r.implement}
              active={platformRuleImpl === r.implement}
              data-arm={`platform-rule-chip-${r.implement}`}
              onClick={() => setPlatformRuleImpl(r.implement)}
            >
              {armL(PLATFORM_RULE_CHIP_LABEL[r.implement] || r.name)}
            </AdChip>
          ))}
        </div>
      </AdField>
      {platformRule ? (
        <AdCard data-arm="platform-rule-card" data-rule-implement={platformRule.implement}>
          <div className="ad-finding" data-level="info">
            <b>{armL(platformRule.name)}</b>
          </div>
          <div className="ad-muted" data-arm="platform-rule-status">
            {armL('Статус шкалы:')} {platformRuleStatus(platformRule.implement, platformRule.wrNote)}
          </div>
          <div className="ad-muted" data-arm="platform-rule-grip">
            <b>{armL('Хват:')}</b> {armL(platformRule.grip)}
          </div>
          <div className="ad-muted" data-arm="platform-rule-timing">
            <b>{armL('Тайминг:')}</b> {armL(platformRule.timing)}
          </div>
          <div className="ad-muted" data-arm="platform-rule-attempts">
            <b>{armL('Попытки:')}</b> {armL(platformRule.attempts)}
          </div>
          <div className="ad-muted" data-arm="platform-rule-wr">
            <b>{armL('Рекорд/шкала:')}</b> {armL(platformRule.wrNote)}
          </div>
          <div className="ad-list" data-arm="platform-rule-fouls">
            <div className="ad-finding" data-level="warn">
              <b>{armL('Фолы / запреты')}</b>
            </div>
            {armLDeep(platformRule.fouls).map((f, i) => (
              <div key={`${platformRule.implement}-foul-${i}`} className="ad-muted">
                • {f}
              </div>
            ))}
          </div>
        </AdCard>
      ) : (
        <div className="ad-muted" data-arm="platform-rule-empty">
          {armL('Правила для выбранного снаряда не найдены.')}
        </div>
      )}
      <AdBanner>
        {armL(
          'Источник: IronMind live (2026-12-19) и официальные Google Docs/PDF Armlifting USA (Wayback 2026-09-05 + live 2026-12-19). Организатор может ограничить число попыток или шаг веса; финальный регламент — у организатора. Внутренние ориентиры приложения — не WR.',
        )}
      </AdBanner>
    </AdSec>
  );

  const strategy = React.useMemo(() => {
    if (!protocol) return null;
    return buildAttemptStrategy(protocol, {
      startWeightKg: num(startKg),
      targetWeightKg: num(targetKg),
      stepKg: num(stepKg),
    });
  }, [protocol, startKg, targetKg, stepKg]);

  const simulation = React.useMemo(() => {
    if (!protocol || !strategy?.valid || !strategy.strategy) return null;
    const hits = attemptHits
      .split(',')
      .map((v) => v.trim())
      .filter((v) => v.length > 0);
    const weights = strategy.strategy.weightsKg;
    const attempts = weights
      .slice(0, hits.length)
      .map((weight, index) => ({ weightKg: weight, success: hits[index] === '1' }));
    if (attempts.length === 0) return null;
    return simulateImplementProtocol(protocol, attempts);
  }, [protocol, strategy, attemptHits]);

  const autocoach = React.useMemo(() => {
    try {
      return buildArmAutocoach({ discipline });
    } catch {
      return buildArmAutocoach();
    }
  }, [discipline]);

  const meetDay = React.useMemo(() => {
    try {
      // Берём отредактированные поля WAF-карточки (вес/возраст/пол), с
      // фолбэком на пропсы профиля — иначе правки в карточке не влияли на meet-day.
      const localAge = num(wafAge);
      const localWeight = num(wafWeight);
      const age = localAge && localAge > 0 ? localAge : ageYears && ageYears > 0 ? ageYears : undefined;
      const bodyWeightKg =
        localWeight && localWeight > 0 ? localWeight : weightKg && weightKg > 0 ? weightKg : undefined;
      const classKg = num(meetClassKg);
      const startIso = meetStartIso.trim();
      const weighInIso = meetWeighInIso.trim();
      return buildArmMeetDayPlan({
        ageYears: age,
        sex: wafSex,
        bodyWeightKg,
        ...(classKg && classKg > 0 ? { weightClassKg: classKg } : {}),
        ...(startIso ? { startIso } : {}),
        ...(weighInIso ? { weighInIso } : {}),
        para: meetPara,
      });
    } catch {
      return buildArmMeetDayPlan(null);
    }
  }, [wafAge, wafWeight, wafSex, ageYears, weightKg, meetStartIso, meetWeighInIso, meetClassKg, meetPara]);

  const warmupRamp = React.useMemo(() => {
    try {
      return buildArmWarmupRamp(warmKind);
    } catch {
      return buildArmWarmupRamp('heavy');
    }
  }, [warmKind]);

  const warmupCooldown = React.useMemo(() => {
    try {
      return buildArmCooldown(warmKind);
    } catch {
      return buildArmCooldown('heavy');
    }
  }, [warmKind]);

  const warmupMobility = React.useMemo(() => {
    try {
      return buildArmMobilityFlow(warmMobFocus);
    } catch {
      return buildArmMobilityFlow('none');
    }
  }, [warmMobFocus]);

  const preTableRoutine = React.useMemo(() => {
    try {
      return ARM_PRETABLE_ROUTINE;
    } catch {
      return { minutes: 0, steps: [], note: 'Практика недоступна.' };
    }
  }, []);

  // Тексты движков переводим на отображении (сами движки не меняем).
  const principlesTr = armLDeep(ARM_METHODOLOGY_PRINCIPLES);
  const autocoachTr = armLDeep(autocoach);
  const meetDayTr = armLDeep(meetDay);
  const warmupRampTr = armLDeep(warmupRamp);
  const preTableRoutineTr = armLDeep(preTableRoutine);
  const warmupCooldownTr = armLDeep(warmupCooldown);
  const warmupMobilityTr = armLDeep(warmupMobility);
  const wafGeneralTr = armLDeep(WAF_2026_GENERAL_RULES);
  const wafFoulsTr = armLDeep(WAF_2026_FOULS);
  const wafParaTr = armLDeep(WAF_2026_PARA_RULES);
  const wafWarningsTr = armLDeep(WAF_2026_WARNINGS);
  const wafUniversalWordsTr = armLDeep(WAF_2026_UNIVERSAL_WORDS);

  const methodologySection = (
    <AdSec
      title={armL('📚 Методика')}
      hook="methodology"
      collapsible
      defaultOpen={false}
      summary={countOf(
        locale,
        ARM_METHODOLOGY_PRINCIPLES.length,
        ['принцип', 'принципа', 'принципов'] as const,
        'principle',
        'principles',
        'principio',
        'principios',
      )}
    >
      <div className="ad-list" data-arm="methodology-principles">
        {principlesTr.map((p) => (
          <AdCard key={p.id} data-arm={`methodology-${p.id}`}>
            <div className="ad-finding" data-level="info">
              <b>{p.title}</b>
            </div>
            <div className="ad-muted">{p.text}</div>
            <div className="ad-muted">
              {armL('Источник:')} {p.source} {armL('· уровень:')} {evidenceLevelLabel(p.level)}
            </div>
          </AdCard>
        ))}
      </div>
    </AdSec>
  );

  const autocoachSection = (
    <AdSec
      title={armL('🎓 Автокоуч ARM')}
      hook="autocoach"
      collapsible
      defaultOpen={false}
      summary={`${countOf(
        locale,
        autocoach.sections.length,
        RU_SECTIONS,
        'section',
        'sections',
        'sección',
        'secciones',
      )} · ${countOf(
        locale,
        autocoach.tips.length,
        ['подсказка', 'подсказки', 'подсказок'] as const,
        'tip',
        'tips',
        'consejo',
        'consejos',
      )}`}
    >
      <div className="ad-list" data-arm="autocoach-sections">
        {autocoachTr.sections.map((section) => (
          <div key={section.id} data-arm={`autocoach-section-${section.id}`}>
            <div className="ad-finding" data-level="info">
              <b>{section.title}</b>
            </div>
            {section.tips.map((tip) => (
              <AdCard key={tip.id} data-arm={`autocoach-tip-${tip.id}`}>
                <div className="ad-finding" data-level="info">
                  <b>{tip.title}</b>
                </div>
                {tip.advice.map((line, i) => (
                  <div key={i} className="ad-muted">
                    {line}
                  </div>
                ))}
                <div className="ad-muted" data-arm="autocoach-source">
                  {armL('Источник:')} {tip.source} {armL('· уровень:')} {evidenceLevelLabel(tip.level ?? 'practice')}
                </div>
              </AdCard>
            ))}
          </div>
        ))}
      </div>
      <AdBanner>
        {autocoachTr.rationale[0] ?? armL('Честная пометка: контент — практика/обзор; не медицинская рекомендация.')}
      </AdBanner>
      {autocoachTr.rationale.slice(1).map((line, i) => (
        <div key={`autocoach-rationale-${i}`} className="ad-muted" data-arm="autocoach-rationale">
          {line}
        </div>
      ))}
    </AdSec>
  );

  const meetDaySection = (
    <AdSec
      title={armL('🏆 День старта (meet-day)')}
      hook="meet-day"
      collapsible
      defaultOpen={false}
      summary={`${countOf(
        locale,
        meetDay.steps.length,
        ['этап', 'этапа', 'этапов'] as const,
        'stage',
        'stages',
        'etapa',
        'etapas',
      )} · ${countOf(
        locale,
        meetDay.checklist.length,
        ['пункт', 'пункта', 'пунктов'] as const,
        'item',
        'items',
        'punto',
        'puntos',
      )}`}
    >
      <AdGrid cols="2">
        <AdField label={armL('Дата старта (YYYY-MM-DD)')}>
          <input
            aria-label={armL('Дата старта')}
            data-arm="meet-start-input"
            value={meetStartIso}
            onChange={(e) => setMeetStartIso(e.target.value)}
            placeholder="YYYY-MM-DD"
          />
        </AdField>
        <AdField label={armL('Дата взвешивания (YYYY-MM-DD)')}>
          <input
            aria-label={armL('Дата взвешивания')}
            data-arm="meet-weighin-input"
            value={meetWeighInIso}
            onChange={(e) => setMeetWeighInIso(e.target.value)}
            placeholder="YYYY-MM-DD"
          />
        </AdField>
      </AdGrid>
      <AdGrid cols="2">
        <AdField label={armL('Потолок категории, кг')}>
          <input
            aria-label={armL('Потолок категории кг')}
            data-arm="meet-class-input"
            value={meetClassKg}
            onChange={(e) => setMeetClassKg(e.target.value)}
            inputMode="decimal"
            placeholder="80"
          />
        </AdField>
        <AdField label={armL('Para-класс')}>
          <div className="ad-chips">
            {MEET_PARA_OPTIONS.map((p) => (
              <AdChip key={p} active={meetPara === p} data-arm={`meet-para-${p}`} onClick={() => setMeetPara(p)}>
                {p === 'none' ? armL('Нет') : p}
              </AdChip>
            ))}
          </div>
        </AdField>
      </AdGrid>
      <div className="ad-list" data-arm="meet-day-steps">
        {meetDayTr.steps.map((step) => (
          <div key={step.id} className="ad-list" data-arm={`meet-day-step-${step.id}`}>
            <div className="ad-finding" data-level="info">
              <b>{step.title}</b>
            </div>
            {step.lines.map((line, i) => (
              <div key={`${step.id}-${i}`} className="ad-muted">
                {line}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="ad-muted" data-arm="meet-day-weigh-in-window">
        {armL('Окно взвешивания:')} {meetDayTr.weighInWindow.minHours}–{meetDayTr.weighInWindow.maxHours}{' '}
        {armL('ч до первого дня старта.')} {meetDayTr.weighInWindow.note}
      </div>
      {meetDayTr.multiEntryNote ? (
        <div className="ad-muted" data-arm="meet-day-multi-entry">
          {armL('Мульти-зачёт (WAF 2026, 1.4.7):')} {meetDayTr.multiEntryNote}
        </div>
      ) : null}
      {meetDayTr.warnings.length > 0 ? (
        <div className="ad-list" data-arm="meet-day-warnings">
          {meetDayTr.warnings.map((warning, i) => (
            <AdBanner key={`meet-day-warning-${i}`} tone="warn">
              {warning}
            </AdBanner>
          ))}
        </div>
      ) : null}
      <div className="ad-muted" data-arm="meet-day-disclaimer">
        {meetDayTr.disclaimer}
      </div>
      {/* P2 #14 (волна 21): проверенные источники и границы contest-prep — только
          предупреждения/практика, без протоколов воды/натрия/сауны/диуретиков. */}
      <details data-arm="meet-evidence-notes" style={{ marginTop: 8 }}>
        <summary
          style={{
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            cursor: 'pointer',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          {armL('Источники и границы contest-prep (')}
          {ARM_CONTEST_PREP_EVIDENCE_NOTES.length})
        </summary>
        <div className="ad-list">
          {ARM_CONTEST_PREP_EVIDENCE_NOTES.map((note) => (
            <div
              key={note.id}
              className="ad-muted"
              data-arm={`meet-evidence-${note.id}`}
              style={{ fontSize: 11, lineHeight: 1.45 }}
            >
              <b>{armL(note.citation)}</b>
              {note.pmid ? ` · PMID ${note.pmid}` : ''}
              {note.doi ? ` · doi:${note.doi}` : ''}. {armL(note.thesis)} {armL(note.appRule)}
            </div>
          ))}
        </div>
      </details>
    </AdSec>
  );

  const warmupSection = (
    <AdSec
      title={armL('🔥 Разминка · заминка · мобилити')}
      hook="warmup-flow"
      collapsible
      defaultOpen={false}
      summary={`${warmupRamp.minutes} ${armL('мин')} · ${countOf(
        locale,
        warmupRamp.phases.length,
        ['фаза', 'фазы', 'фаз'] as const,
        'phase',
        'phases',
        'fase',
        'fases',
      )}`}
    >
      <AdField label={armL('Тип сессии')}>
        <div className="ad-chips">
          {WARMUP_KIND_OPTIONS.map((o) => (
            <AdChip
              key={o.id}
              active={warmKind === o.id}
              data-arm={`warmup-kind-${o.id}`}
              onClick={() => setWarmKind(o.id)}
            >
              {armL(o.label)}
            </AdChip>
          ))}
        </div>
      </AdField>
      <div className="ad-list" data-arm="warmup-ramp">
        <div className="ad-finding" data-level="info">
          <b>
            {armL('Разминка-рампа:')} {warmupRampTr.minutes} {armL('мин ·')}{' '}
            {countOf(
              locale,
              warmupRamp.phases.length,
              ['фаза', 'фазы', 'фаз'] as const,
              'phase',
              'phases',
              'fase',
              'fases',
            )}
          </b>
        </div>
        {warmupRampTr.phases.map((phase, pi) => (
          <div key={`warmup-phase-${pi}-${phase.name}`} data-arm={`warmup-phase-${pi}`}>
            <div className="ad-muted">
              {phase.name} · {phase.minutes} {armL('мин')}
            </div>
            {phase.steps.map((step) => (
              <AdCard key={step.title}>
                <div className="ad-muted">
                  {step.title} — {step.dose}
                </div>
              </AdCard>
            ))}
          </div>
        ))}
        <div className="ad-muted" data-arm="warmup-ramp-note">
          {warmupRampTr.note}
        </div>
      </div>
      <div className="ad-list" data-arm="warmup-pretable">
        <div className="ad-finding" data-level="info">
          <b>
            {armL('Готовность к столу:')} {preTableRoutineTr.minutes} {armL('мин')}
          </b>
        </div>
        {preTableRoutineTr.steps.map((step) => (
          <div key={`pretable-${step.title}`} className="ad-muted">
            {step.title} — {step.dose}
          </div>
        ))}
        <div className="ad-muted" data-arm="warmup-pretable-note">
          {preTableRoutineTr.note}
        </div>
      </div>
      <div className="ad-list" data-arm="warmup-cooldown">
        <div className="ad-finding" data-level="info">
          <b>
            {armL('Заминка:')} {warmupCooldownTr.minutes} {armL('мин')}
          </b>
        </div>
        {warmupCooldownTr.steps.map((step) => (
          <div key={`cooldown-${step.title}`} className="ad-muted">
            {step.title} — {step.dose}
          </div>
        ))}
        <div className="ad-muted" data-arm="warmup-cooldown-note">
          {warmupCooldownTr.note}
        </div>
      </div>
      <AdField label={armL('Мобильность: фокус')}>
        <div className="ad-chips">
          {MOBILITY_FOCUS_OPTIONS.map((o) => (
            <AdChip
              key={o.id}
              active={warmMobFocus === o.id}
              data-arm={`warmup-mob-${o.id}`}
              onClick={() => setWarmMobFocus(o.id)}
            >
              {armL(o.label)}
            </AdChip>
          ))}
        </div>
      </AdField>
      <div className="ad-list" data-arm="warmup-mobility">
        <div className="ad-finding" data-level="info">
          <b>
            {armL('Мобилити-дриллы:')}{' '}
            {warmupMobilityTr.focus.map((f) => armL(MOBILITY_TARGET_LABELS_RU[f] ?? f)).join(', ')}
          </b>
        </div>
        {warmupMobilityTr.drills.map((drill) => (
          <div key={drill.title} className="ad-muted">
            {drill.title} — {drill.dose} {armL('· цель:')}{' '}
            {armL(MOBILITY_TARGET_LABELS_RU[drill.target] ?? drill.target)}
          </div>
        ))}
        <div className="ad-muted" data-arm="warmup-mobility-note">
          {warmupMobilityTr.note}
        </div>
      </div>
    </AdSec>
  );

  const foulsSection = (
    <AdSec
      title={armL('⚖️ Правила WAF 2026: фолы, ремень, Para')}
      hook="fouls-rules"
      collapsible
      defaultOpen={false}
      summary={armL(
        `${WAF_2026_WARNINGS.length} предупреждений · ${WAF_2026_FOULS.length} разделов · ${WAF_2026_GENERAL_RULES.length} правил`,
      )}
    >
      <div className="ad-list" data-arm="waf-general-rules">
        <div className="ad-finding" data-level="info">
          <b>{armL('Общие правила WAF 2026 (§1.2, 2.13, 4.1.4, 4.1.4.1, 5.3.2, 5.3.4, 5.3.6)')}</b>
        </div>
        {wafGeneralTr.map((item) => (
          <AdCard key={item.id} data-arm="waf-general-item" data-waf-rule-id={item.id} data-waf-rule-group={item.group}>
            <div className="ad-finding" data-level="info">
              <b>{item.title}</b>
            </div>
            {item.lines.map((line, i) => (
              <div key={`${item.id}-${i}`} className="ad-muted">
                {line}
              </div>
            ))}
            {item.safetyNote ? (
              <AdBanner tone="warn" hook="waf-injury-safety-note">
                {item.safetyNote}
              </AdBanner>
            ) : null}
            <div className="ad-muted" data-arm="waf-general-source">
              {armL('Источник:')} {item.source}
            </div>
          </AdCard>
        ))}
      </div>
      <div className="ad-list" data-arm="foul-words">
        <div className="ad-finding" data-level="info">
          <b>{armL('Универсальные слова (Universal Words, §6)')}</b>
        </div>
        <div className="ad-muted">{wafUniversalWordsTr.join(' · ')}</div>
        <div className="ad-muted" data-arm="foul-words-note">
          {armL(WAF_2026_UNIVERSAL_WORD_SHOULDER_NOTE)}
        </div>
      </div>
      <div className="ad-list" data-arm="foul-warnings">
        <div className="ad-finding" data-level="info">
          <b>{armL('Предупреждения (Warnings, §7–8)')}</b>
        </div>
        {wafWarningsTr.map((line, i) => (
          <div key={`foul-warning-${i}`} className="ad-muted" data-arm="foul-warning">
            {line}
          </div>
        ))}
      </div>
      <div className="ad-list" data-arm="foul-fouls">
        <div className="ad-finding" data-level="info">
          <b>{armL('Фолы (Fouls, §8.1–8.5)')}</b>
        </div>
        {wafFoulsTr.map((item) => (
          <AdCard key={item.id} data-arm="foul-item" data-foul-id={item.id}>
            <div className="ad-finding" data-level="info">
              <b>{item.title}</b>
            </div>
            {item.lines.map((line, i) => (
              <div key={`${item.id}-${i}`} className="ad-muted">
                {line}
              </div>
            ))}
            <div className="ad-muted" data-arm="foul-source">
              {armL('Источник:')} {item.source}
            </div>
          </AdCard>
        ))}
      </div>
      <div className="ad-list" data-arm="foul-para">
        <div className="ad-finding" data-level="info">
          <b>Para-Armwrestling (§5.4)</b>
        </div>
        {wafParaTr.map((item) => (
          <AdCard key={item.id} data-arm="foul-para-item" data-para-group={item.group}>
            <div className="ad-finding" data-level="info">
              <b>{item.title}</b>
            </div>
            {item.lines.map((line, i) => (
              <div key={`${item.id}-${i}`} className="ad-muted">
                {line}
              </div>
            ))}
            <div className="ad-muted" data-arm="foul-para-source">
              {armL('Источник:')} {item.source}
            </div>
          </AdCard>
        ))}
      </div>
      <div className="ad-muted" data-arm="foul-source-note">
        {armL(
          'Источник: WAF Rules & Regulations (version 2026) §1.2, 2.13, 4.1.4, 4.1.4.1, 5.3.2, 5.3.4, 5.3.6, 5.4, 6–8',
        )}
      </div>
    </AdSec>
  );

  if (isLift) {
    return (
      <>
        <AdSec
          title={armL('📜 Правила: протокол снаряда (Armlifting USA 2026)')}
          hook="rulebook-lift"
          collapsible
          defaultOpen={false}
          summary={protocol ? armL(ATTEMPT_MODE_LABELS[protocol.attemptPolicy.mode]) : '—'}
        >
          <AdGrid cols="2">
            <AdField label={armL('Снаряд')}>
              <div className="ad-chips">
                {IMPLEMENTS.map((o) => (
                  <AdChip key={o.id} active={impl === o.id} onClick={() => setImpl(o.id)}>
                    {armL(o.label)}
                  </AdChip>
                ))}
              </div>
            </AdField>
            <AdField label={armL('Шаг, кг')}>
              <input
                aria-label={armL('Шаг попыток')}
                value={stepKg}
                onChange={(e) => setStepKg(e.target.value)}
                inputMode="decimal"
                placeholder="2.5"
              />
            </AdField>
            <AdField label={armL('Опенер, кг')}>
              <input
                aria-label={armL('Опенер кг')}
                value={startKg}
                onChange={(e) => setStartKg(e.target.value)}
                inputMode="decimal"
                placeholder="100"
              />
            </AdField>
            <AdField label={armL('Цель, кг')}>
              <input
                aria-label={armL('Цель попыток кг')}
                value={targetKg}
                onChange={(e) => setTargetKg(e.target.value)}
                inputMode="decimal"
                placeholder="112.5"
              />
            </AdField>
          </AdGrid>
          {measurementKg != null ? (
            <div className="ad-row" style={{ marginTop: 8 }}>
              <AdBtn
                variant="ghost"
                data-arm="rulebook-use-measurement"
                onClick={() => setStartKg(String(measurementKg))}
              >
                {armL('Опенер из замеров:')} {measurementKg} {armL('кг')}
              </AdBtn>
            </div>
          ) : null}
          {protocol ? (
            <>
              <div
                className="ad-muted"
                data-arm="rulebook-protocol-name"
                data-protocol-id={protocol.id}
                data-protocol-name={protocol.name}
                title={protocol.name}
              >
                {armL('Протокол:')} {armL(PROTOCOL_LABELS_RU[protocol.id] ?? protocol.name)}
              </div>
              <div className="ad-stats">
                <AdStat
                  value={
                    protocol.attemptPolicy.mode === 'unlimited'
                      ? '∞'
                      : protocol.attemptPolicy.mode === 'medley_60s'
                        ? armL('∞ (60 с)')
                        : protocol.attemptPolicy.maxAttempts
                  }
                  label={armL('Попыток')}
                />
                <AdStat
                  value={`${protocol.attemptPolicy.timeLimitSeconds} ${armPick(locale, 'с', 's')}`}
                  label={armL('Лимит подъёма')}
                />
                <AdStat
                  value={armL(MISS_CONSEQUENCE_LABELS[protocol.attemptPolicy.missConsequence])}
                  label={armL('Промах')}
                />
              </div>
              <div className="ad-list" data-arm="rulebook-strategy">
                {strategy?.valid && strategy.strategy ? (
                  <>
                    <div className="ad-finding" data-level="info">
                      {armL('Попытки:')} {strategy.strategy.weightsKg.join(' / ')} {armL('кг')}
                    </div>
                    {strategy.strategy.maxAttempts === 'unlimited' &&
                      protocol.attemptPolicy.weightOrder === 'not_specified' && (
                        <div className="ad-muted">
                          {armL('Порядок весов в источнике не задан — приложение не упорядочивает их за тебя.')}
                        </div>
                      )}
                  </>
                ) : (
                  (strategy?.errors ?? ['Введи опенер — покажем попытки по протоколу.']).map((line, i) => (
                    <div key={i} className="ad-finding" data-level="warn">
                      {armL(line)}
                    </div>
                  ))
                )}
                {(strategy?.warnings ?? []).map((line, i) => (
                  <div key={`w${i}`} className="ad-muted">
                    {armL(line)}
                  </div>
                ))}
              </div>
              <AdField label={armL('Результат попыток (1 = взят, 0 = промах)')}>
                <input
                  aria-label={armL('Результат попыток')}
                  value={attemptHits}
                  onChange={(e) => setAttemptHits(e.target.value)}
                  placeholder="1,0,1"
                />
              </AdField>
              {simulation && (
                <div className="ad-list" data-arm="rulebook-sim">
                  <div
                    className="ad-finding"
                    data-level={
                      simulation.status === 'eliminated'
                        ? 'critical'
                        : simulation.status === 'completed'
                          ? 'ok'
                          : 'warn'
                    }
                  >
                    {armL('Статус:')}{' '}
                    {simulation.status === 'eliminated'
                      ? armL('выбывание')
                      : simulation.status === 'completed'
                        ? armL('завершено')
                        : armL('не завершено')}{' '}
                    {armL('· принято')} {simulation.completedAttempts}/{simulation.totalAttempts} {armL('· лучший')}{' '}
                    {simulation.bestWeightKg ?? '—'} {armL('кг')}
                  </div>
                  {simulation.attempts.map((a) => (
                    <div key={a.index} className="ad-muted">
                      {armL('Попытка')} {a.index + 1}: {a.weightKg} {armL('кг —')}{' '}
                      {a.success ? armL('взят') : armL('промах')}
                      {a.reason ? ` (${armL(a.reason)})` : ''}
                    </div>
                  ))}
                  {(simulation.warnings ?? []).map((line, i) => (
                    <div key={i} className="ad-muted">
                      {armL(line)}
                    </div>
                  ))}
                  {(simulation.errors ?? []).map((line, i) => (
                    <div key={`e${i}`} className="ad-finding" data-level="critical">
                      {armL(line)}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
          <AdBanner>
            {armL(
              'Снапшот Armlifting USA 2026: только проверенные правила из General Rules (ред. 12/7/25), 2026 Worlds и 2026 World Super Series (Wayback 2026-09-05; официальные Google Docs/PDF получены 2026-12-19; живой сайт не ответил). Организатор может объединять весовые категории и ограничивать число попыток или шаг веса; финальный протокол — у организатора.',
            )}
          </AdBanner>
        </AdSec>
        {platformRulesSection}
        {methodologySection}
        {warmupSection}
        {autocoachSection}
      </>
    );
  }

  return (
    <>
      <AdSec
        title={armL('📜 Правила: категория и допуск (WAF 2026)')}
        hook="rulebook-waf"
        collapsible
        defaultOpen={false}
        summary={
          waf
            ? waf.status === 'eligible'
              ? armL('допуск')
              : waf.status === 'needs_review'
                ? armL('нужна проверка')
                : armL('не допущен')
            : armL('нужны вес и возраст')
        }
      >
        <AdGrid cols="2">
          <AdField label={armL('Вес тела, кг')}>
            <input
              aria-label={armL('Вес тела кг')}
              value={wafWeight}
              onChange={(e) => setWafWeight(e.target.value)}
              inputMode="decimal"
              placeholder="75"
            />
          </AdField>
          <AdField label={armL('Возраст, лет')}>
            <input
              aria-label={armL('Возраст лет')}
              value={wafAge}
              onChange={(e) => setWafAge(e.target.value)}
              inputMode="numeric"
              placeholder="28"
            />
          </AdField>
        </AdGrid>
        <AdGrid cols="2">
          <AdField label={armL('Пол')}>
            <div className="ad-chips">
              <AdChip active={wafSex === 'male'} onClick={() => pickWafSex('male')}>
                {armPick(locale, 'М', 'M')}
              </AdChip>
              <AdChip active={wafSex === 'female'} onClick={() => pickWafSex('female')}>
                {armPick(locale, 'Ж', 'F')}
              </AdChip>
            </div>
          </AdField>
          <AdField label={armL('Рабочая рука')}>
            <div className="ad-chips">
              <AdChip active={wafArm === 'left'} onClick={() => setWafArm('left')}>
                {armL('Левая')}
              </AdChip>
              <AdChip active={wafArm === 'right'} onClick={() => setWafArm('right')}>
                {armL('Правая')}
              </AdChip>
            </div>
          </AdField>
        </AdGrid>
        {waf ? (
          <>
            <div className="ad-stats">
              <AdStat
                value={
                  waf.status === 'eligible'
                    ? armL('допуск')
                    : waf.status === 'needs_review'
                      ? armL('проверка')
                      : armL('нет')
                }
                label={armL('Статус')}
              />
              <AdStat
                value={waf.selectedCategory?.label ? armL(waf.selectedCategory.label) : '—'}
                label={armL('Категория')}
              />
              <AdStat value={waf.weightClass?.label ? armL(waf.weightClass.label) : '—'} label={armL('Весовая')} />
            </div>
            <div className="ad-list" data-arm="rulebook-checks">
              {waf.checks.map((check) => (
                <div
                  key={check.id}
                  className="ad-finding"
                  data-level={check.status === 'pass' ? 'ok' : check.status === 'fail' ? 'critical' : 'warn'}
                  data-check-id={check.id}
                >
                  {armL(WAF_CHECK_LABELS_RU[check.id] ?? check.id)}: {armL(check.detail)}
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="ad-muted">
            {armL('Введи вес и возраст — покажем категорию и весовую по снапшоту WAF 2026.')}
          </div>
        )}
        <AdBanner>
          {armL(
            'Взвешивание в окне 24–30 ч, одобренные весы и нулевая поправка на одежду проверяются по факту взвешивания — без записи это «нужна проверка», а не «допущен». Финальный допуск — у организатора.',
          )}
        </AdBanner>
      </AdSec>
      {foulsSection}
      {meetDaySection}
      {methodologySection}
      {warmupSection}
      {autocoachSection}
    </>
  );
};
