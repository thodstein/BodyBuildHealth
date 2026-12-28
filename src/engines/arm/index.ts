/**
 * arm/index.ts — баррель арм-движка.
 */
export * from './arm-types';
export * from './arm-day-types';
export * from './arm-split-patterns';
export * from './arm-volume-landmarks.engine';
export * from './arm-volume.engine';
export { rankArmSplits, selectBestArmSplit } from './arm-selector.engine';
export * from './arm-builder.engine';
export * from './arm-finalize.engine';
export * from './arm-specialization.engine';
export { normalizeArmTradeoff, applyArmTradeoffToPlan } from './arm-tradeoff.engine';
export * from './arm-weakpoint.engine';
export { GRIP_IMPLEMENTS, getGripSpec, gripVolumeFor, gripProgression, estimateGripMax } from './arm-grip.engine';
export * from './arm-taper.engine';
export * from './arm-injury-guard.engine';
export * from './arm-table.engine';
export * from './arm-macrocycle.engine';
export * from './arm-progression.engine';
export * from './arm-validator.engine';
export * from './arm-metrics.engine';
export * from './arm-report.engine';
export * from './arm-export.engine';
export * from './arm-annual';
export * from './manual-draft-arm.engine';
export * from './arm-waf.engine';
export * from './arm-pro7.engine';
export {
  ARM_RULEBOOK_REGISTRY,
  ARMLIFTING_USA_2026_SNAPSHOT,
  WAF_2025_SNAPSHOT,
  WAF_2026_SNAPSHOT,
  createRulebookRegistry,
  getImplementProtocol,
  getImplementProtocolFor,
  getRulebookSnapshot,
  getRulebookSnapshotFor,
} from './arm-rulebook';
export type {
  ArmliftingAttemptMode,
  ArmliftingAttemptPolicy,
  ArmliftingMissConsequence,
  ArmliftingUsaImplement,
  ArmliftingUsaRuleset,
  ArmliftingWeightOrder,
  ArmSex,
  ArmSide,
  ImplementProtocol,
  RulebookAuthority,
  RulebookRegistry,
  RulebookRules,
  RulebookSchemaVersion,
  RulebookScope,
  RulebookSnapshot,
  RulebookSource,
  WafAgeRule,
  WafBracketRules,
  WafCategoryAgeBand,
  WafCategoryRule,
  WafParaStyle,
  WafRuleset,
  WafWeighInRules,
  WafWeightClass,
} from './arm-rulebook';
export type { WafAgeGroup as RulebookWafAgeGroup, WafParaClass as RulebookWafParaClass } from './arm-rulebook';
export {
  ARMLIFTING_USA_2026_FLIGHTS_AND_ROUNDS,
  armliftingFlightsRoundsCompensatoryMinutes,
  compareArmliftingFlightsRoundsOrder,
  armliftingFlightsRoundsNextAttemptWeight,
} from './arm-rulebook';
export type { ArmliftingCompensatoryTimeRule, ArmliftingFlightsAndRoundsRules } from './arm-rulebook';
export { DIAG_HISTORY_CLEARED_KEY, isDiagHistoryCleared } from './armlift-history.engine';
export * from './arm-rulebook-eligibility.engine';
export * from './arm-rulebook-simulation.engine';
export * from './arm-rulebook-registry.storage';
export * from './arm-bilateral.engine';
export * from './arm-supermatch.engine';
export * from './arm-start-strap.engine';
export * from './arm-sparring.engine';
export * from './arm-load-quant.engine';
export * from './arm-diary-autoreg.engine';
export * from './arm-competition-prep.engine';
export * from './arm-video-analysis.engine';
export * from './arm-platform.engine';
export * from './arm-pro-integration.engine';
export * from './arm-matchup.engine';
export * from './arm-rfd.engine';
export * from './arm-grip-rpe.engine';
export * from './arm-implement-ladder.engine';
export * from './arm-contest-sim.engine';
export * from './arm-longevity.engine';
export * from './arm-rehab.engine';
export * from './arm-tendon-fuel.engine';
export * from './arm-warmup.engine';
export * from './arm-cns-guard.engine';
export * from './arm-lr-split.engine';
export * from './arm-table-iq.engine';
export * from './arm-calendar.engine';
export * from './arm-competition-calendar.engine';
export * from './arm-weight-cut-guard.engine';
export * from './arm-force-profile.engine';
export * from './arm-pain-feedback.engine';
export * from './arm-sync-merge.engine';
// P2-1 (локальный контур): entity-level слияние ARM-бэкапа с текущим Storage
export * from './arm-backup-merge.engine';
// P2-2 (локальный контур): состав клуба/команды и роли-метки (серверный контур — см. arm-club-server.engine)
export * from './arm-club-roster.engine';
// P2-4: доказательный слой восстановления (сон/REDs/состав тела/белок/плечо)
export * from './arm-recovery-evidence.engine';
// Подсказка техники по слабым/сильным зонам, мёртвым точкам, профилю силы и травмам
export * from './arm-technique-advisor.engine';
export * from './arm-sim-apply.engine';
export * from './arm-table-inject.engine';
export * from './arm-grip-protocol.engine';
export * from './arm-cycle-library.engine';
export * from './arm-cycle-selector.engine';
export * from './arm-periodization.engine';
export * from './arm-plan-feedback.engine';
export * from './arm-set-feedback.engine';
export * from './arm-weekly-checkin.engine';
export * from './arm-coc-ladder.engine';
export * from './arm-flat-pyramid.engine';
export * from './arm-regimen.engine';
export * from './arm-humerus-axis.engine';
export * from './arm-antagonist.engine';
export * from './arm-medley.engine';
export * from './arm-for.engine';
// Аудит 2026-11: калибровка workMax и тестовая неделя
export * from './arm-calibration.engine';
export * from './arm-test-week.engine';
export * from './arm-technique-curriculum.engine';
export * from './arm-tendon-budget.engine';
export * from './arm-indirect-rebalance.engine';
// Волна 5 (parity BB-Auto): пересчёт остатка мезоцикла по факту + цепочка действий диагностики
export * from './arm-replan.engine';
export * from './arm-diag-next-actions.engine';
// Волна 6 (parity BB-Auto): корректирующий микро-блок, боль-мониторинг 24/48ч, оценка плана
export * from './arm-corrective-block.engine';
export * from './arm-pain-monitor.engine';
export * from './arm-plan-score.engine';
// Волна 7 (ARM planner): калибровка MEV по факту + адаптивный тейпер
export * from './arm-mev-calibration.engine';
export * from './arm-adaptive-taper.engine';
// Волна 8 (контент-паритет с ББ-авто): автокоуч + PED-методология ARM
export * from './arm-autocoach.engine';
export * from './arm-ped-methodology';
// Волна 9 (наполнение сверх ББ-авто): качество упражнений (SFR-эвристика), рекомендации, библиотека программ
export * from './arm-exercise-quality';
export * from './arm-recommendations.engine';
export * from './arm-program-library';
// Волна 10: профили оборудования (зал/дом/поездка) + носимые данные (готовность)
export * from './arm-gym-profiles';
export * from './arm-wearable.engine';
// P2-5: серверный клуб (Supabase RPC) и community-оценки готовых программ
export * from './arm-club-server.engine';
export * from './arm-program-ratings.engine';
export * from './arm-table-match.engine';
