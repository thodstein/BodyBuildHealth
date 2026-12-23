/**
 * useStrengthSportPlanActions.ts — обработчики правок плана: замена/удаление/добавление
 * упражнений, дубли/перемещение недель и дней, названия блоков, суперсеты, копирование,
 * пересборка остатка и калибровка ПМ (вынесено из StrengthSportPlanView.tsx).
 */
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  addExerciseToSession,
  applyExerciseToWeeks,
  copyExerciseToSession,
  duplicateDayInPlan,
  duplicateWeekInPlan,
  moveDayInWeek,
  moveWeekInPlan,
  removeExerciseFromPlan,
  setWeekPhaseTitleInPlan,
} from '../../../engines/strength-sport/strength-sport-plan-edit.engine';
import {
  replaceExerciseInPlan,
  type ExerciseAlternative,
} from '../../../engines/strength-sport/strength-sport-exercise-replace.engine';
import { canonicalPlanLogs } from '../../../engines/strength-sport/strength-sport-plan-history.engine';
import { remapLogsAfterWeekShift } from '../../../engines/strength-sport/strength-sport-log-remap.engine';
import {
  loadSessionLog,
  saveSessionLog,
  type SSessionSetLog,
} from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import {
  linkSupersetWithNext,
  normalizeSupersetGroup,
  unlinkSuperset,
} from '../../../engines/strength-sport/strength-sport-supersets.engine';
import { replanRemainder } from '../../../engines/strength-sport/strength-sport-replan.engine';
import {
  applyWorkMaxSuggestions,
  type CalibrationSuggestionSS,
} from '../../../engines/strength-sport/strength-sport-pm-calibration.engine';
import { ruCount, RU_ENTRIES } from '../../../engines/ru-plural';
import { PM_CALIBRATION_APPLIED_TEXT, planWeeksSignature } from './strength-sport-planview-helpers';
import { useSsT } from './strength-sport-i18n';
import type { SsReplanInfo } from './useStrengthSportPlanHistory';
import type { SsAddStatus, SsCopyStatus, SsDupWeekConfirm } from './useStrengthSportPlanUi';

type UseStrengthSportPlanActionsArgs = {
  plan: StrengthSportPlan;
  weeksCount: number;
  sessionLogs: SSessionSetLog[];
  planFactSig: string;
  selectedPmSuggestions: CalibrationSuggestionSS[];
  onToggleWeek: (w: number | null) => void;
  doMsg: (m: string, ms?: number) => void;
  rememberBeforeEdit: () => void;
  clearReplanInfo: () => void;
  commitWholePlan: (next: StrengthSportPlan) => boolean;
  pendingBeforeRef: MutableRefObject<StrengthSportPlan | null>;
  replanAppliedSigRef: MutableRefObject<string | null>;
  calibrationPendingWmRef: MutableRefObject<string | null>;
  setPmAppliedNote: Dispatch<SetStateAction<string | null>>;
  setReplanInfo: Dispatch<SetStateAction<SsReplanInfo | null>>;
  setSafetyOverride: Dispatch<SetStateAction<{ planId: string; key: string } | null>>;
  setSafetyOverrideConfirm: Dispatch<SetStateAction<boolean>>;
  setReplaceFor: Dispatch<SetStateAction<string | null>>;
  setRemoveFor: Dispatch<SetStateAction<string | null>>;
  dupWeekConfirm: SsDupWeekConfirm | null;
  setDupWeekConfirm: Dispatch<SetStateAction<SsDupWeekConfirm | null>>;
  phaseTitleFor: number | null;
  phaseTitleDraft: string;
  setPhaseTitleFor: Dispatch<SetStateAction<number | null>>;
  setPhaseTitleDraft: Dispatch<SetStateAction<string>>;
  closePhaseTitleEditor: () => void;
  setAddFor: Dispatch<SetStateAction<string | null>>;
  setAddQuery: Dispatch<SetStateAction<string>>;
  setAddStatus: Dispatch<SetStateAction<SsAddStatus | null>>;
  addReturnFocusRef: MutableRefObject<boolean>;
  setCopyFor: Dispatch<SetStateAction<string | null>>;
  setCopyStatus: Dispatch<SetStateAction<SsCopyStatus | null>>;
  closeCopyPanel: () => void;
};

export function useStrengthSportPlanActions({
  plan,
  weeksCount,
  sessionLogs,
  planFactSig,
  selectedPmSuggestions,
  onToggleWeek,
  doMsg,
  rememberBeforeEdit,
  clearReplanInfo,
  commitWholePlan,
  pendingBeforeRef,
  replanAppliedSigRef,
  calibrationPendingWmRef,
  setPmAppliedNote,
  setReplanInfo,
  setSafetyOverride,
  setSafetyOverrideConfirm,
  setReplaceFor,
  setRemoveFor,
  dupWeekConfirm,
  setDupWeekConfirm,
  phaseTitleFor,
  phaseTitleDraft,
  setPhaseTitleFor,
  setPhaseTitleDraft,
  closePhaseTitleEditor,
  setAddFor,
  setAddQuery,
  setAddStatus,
  addReturnFocusRef,
  setCopyFor,
  setCopyStatus,
  closeCopyPanel,
}: UseStrengthSportPlanActionsArgs) {
  const { L } = useSsT();
  const applyExerciseReplace = (
    week: number,
    day: number,
    exId: string,
    alt: ExerciseAlternative,
    occurrence?: number,
  ) => {
    const res = replaceExerciseInPlan(plan, { week, day, exerciseId: exId, occurrence }, alt);
    if (res.ok && res.plan) {
      rememberBeforeEdit();
      clearReplanInfo();
      const saved = commitWholePlan(res.plan);
      if (!saved) {
        pendingBeforeRef.current = null;
        doMsg(L('⚠ Замена не сохранена (квота)', '⚠ Replacement not saved (quota)'), 2400);
      } else {
        doMsg(
          L(
            `Заменено на «${alt.name}»${res.warnings.length ? ' · ' + res.warnings.join('; ') : ''}`,
            `Replaced with “${alt.name}”${res.warnings.length ? ' · ' + res.warnings.join('; ') : ''}`,
          ),
          2400,
        );
      }
      setReplaceFor(null);
    } else {
      doMsg(res.error || L('Замена не удалась', 'Replacement failed'), 2400);
    }
  };
  /** Есть ли канонические записи журнала этого плана для недель > source.week. */
  const hasPlanLogsAfterWeek = (roundNo: number): boolean =>
    canonicalPlanLogs(plan, sessionLogs).some((l) => {
      const w = Number(l?.week);
      return Number.isFinite(w) && w > roundNo;
    });
  /**
   * Волна 18/21 (B-5): продублировать неделю (undo/отказ — как у остальных правок плана).
   * remapLogs=false — прежний путь (логи не трогаем); remapLogs=true — после успешного
   * сохранения плана сдвинуть записи журнала недель > source на +1 (remapLogsAfterWeekShift)
   * и честно сообщить, если журнал не сохранён (квота).
   */
  const performDuplicateWeek = (week: number, sourceIdx: number, remapLogs: boolean) => {
    setDupWeekConfirm(null);
    closePhaseTitleEditor();
    const res = duplicateWeekInPlan(plan, { week });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || L('Не удалось продублировать неделю', 'Failed to duplicate week')), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg(L('⚠ Дублирование не сохранено (квота)', '⚠ Duplication not saved (quota)'), 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    const overLimitNote =
      Number(res.plan.weeks) > 16
        ? L(
            ' · План длиннее 16 недель — мастер ограничен 16',
            ' · Plan is longer than 16 weeks — the wizard is limited to 16',
          )
        : '';
    if (remapLogs) {
      const allLogs = loadSessionLog();
      const remap = remapLogsAfterWeekShift(allLogs, { planId: plan.id, sourceWeek: week, delta: 1 });
      const remapWarnings = remap.warnings.length ? ` · ⚠ ${remap.warnings.join('; ')}` : '';
      if (remap.moved > 0) {
        const logsSaved = saveSessionLog(remap.logs);
        if (!logsSaved) {
          doMsg(
            L(
              '⚠ План продублирован, но журнал не сохранён (квота) — логи не перенумерованы',
              '⚠ Plan duplicated, but the log was not saved (quota) — logs were not renumbered',
            ) + overLimitNote,
            4000,
          );
        } else {
          doMsg(
            `✅ ${L('Неделя продублирована · журнал сдвинут:', 'Week duplicated · log shifted:')} ${L(
              ruCount(remap.moved, RU_ENTRIES),
              `${remap.moved} ${remap.moved === 1 ? 'entry' : 'entries'}`,
            )}${warnings}${overLimitNote}${remapWarnings}`,
            4000,
          );
          try {
            window.dispatchEvent(new Event('he-ss-session-log-updated'));
          } catch {
            /* noop */
          }
        }
      } else {
        // moved === 0: журнал не меняли — событие не шлём, сообщение обычное.
        doMsg(
          `${L('✅ Неделя продублирована', '✅ Week duplicated')}${warnings}${overLimitNote}${remapWarnings}`,
          2400,
        );
      }
    } else {
      // Журнал/прогресс привязаны к номерам недель: при сдвиге недель > source их записи
      // остаются на старых номерах — честно предупреждаем, если такие записи уже есть.
      const logsShiftWarning = hasPlanLogsAfterWeek(week)
        ? L(
            ` · ⚠ В журнале есть записи для недель > ${week} — их номера не сдвинуты: проверьте прогресс или не дублируйте прожитые недели.`,
            ` · ⚠ There are log entries for weeks > ${week} — their numbers were not shifted: check progress or avoid duplicating completed weeks.`,
          )
        : '';
      doMsg(
        `${L('✅ Неделя продублирована', '✅ Week duplicated')}${warnings}${overLimitNote}${logsShiftWarning}`,
        logsShiftWarning ? 4000 : 2400,
      );
    }
    // Копия вставлена сразу после исходной недели (индекс sourceIdx + 1 в новом массиве).
    onToggleWeek(sourceIdx + 1);
  };
  /** Клик «⧉ Дублировать неделю»: при логах недель > N — inline-confirm (B-5), иначе дубль сразу. */
  const duplicateWeek = (week: number, sourceIdx: number) => {
    // Волна 19 (B-20): лимит плана 16 недель — дубль сверх лимита запрещён на уровне UI.
    if (weeksCount >= 16) {
      doMsg(L('⚠ Лимит плана — 16 недель', '⚠ Plan limit — 16 weeks'), 2400);
      return;
    }
    if (dupWeekConfirm && dupWeekConfirm.week === week) {
      setDupWeekConfirm(null);
      return;
    }
    if (hasPlanLogsAfterWeek(week)) {
      closePhaseTitleEditor();
      setDupWeekConfirm({ week, sourceIdx });
      return;
    }
    setDupWeekConfirm(null);
    performDuplicateWeek(week, sourceIdx, false);
  };
  /** Волна 21 (F-1): перестановка недели (undo/квота как у остальных правок; safety не гейтит). */
  const moveWeek = (week: number, dir: -1 | 1) => {
    const res = moveWeekInPlan(plan, { week, dir });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || L('Не удалось переместить неделю', 'Failed to move week')), 2400);
      return;
    }
    if (res.changedWeeks.length === 0) {
      doMsg('ℹ ' + (res.warnings[0] || L('Перемещение не требуется', 'Move not required')), 2400);
      return;
    }
    const oldIdx = plan.weeksData.findIndex((w) => w && Number(w.week) === week);
    const targetIdx = oldIdx + dir;
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg(L('⚠ Перемещение не сохранено (квота)', '⚠ Move not saved (quota)'), 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(`${L('✅ Неделя перемещена', '✅ Week moved')}${warnings}`, 2400);
    // Перемещённый контент теперь на позиции targetIdx; раскрываем его новый индекс в plan.weeksData.
    const movedWeekNo = res.plan.weeksData[targetIdx]?.week;
    if (movedWeekNo !== undefined) {
      const newIdx = res.plan.weeksData.findIndex((w) => w && Number(w.week) === Number(movedWeekNo));
      if (newIdx >= 0) onToggleWeek(newIdx);
    }
    setDupWeekConfirm(null);
    closePhaseTitleEditor();
  };
  /** Волна 21 (F-1): перестановка дня в неделе; expandedWeek не меняется (как и выбор дня). */
  const moveDay = (week: number, day: number, dir: -1 | 1) => {
    const res = moveDayInWeek(plan, { week, day, dir });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || L('Не удалось переместить день', 'Failed to move day')), 2400);
      return;
    }
    if (res.changedWeeks.length === 0) {
      doMsg('ℹ ' + (res.warnings[0] || L('Перемещение не требуется', 'Move not required')), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg(L('⚠ Перемещение не сохранено (квота)', '⚠ Move not saved (quota)'), 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(`${L('✅ День перемещён', '✅ Day moved')}${warnings}`, 2400);
    setDupWeekConfirm(null);
    closePhaseTitleEditor();
  };
  /** Волна 21 (F-8): открыть/закрыть inline-редактор названия блока недели. */
  const openPhaseTitleEditor = (weekNo: number, currentTitle: string) => {
    if (phaseTitleFor === weekNo) {
      closePhaseTitleEditor();
      return;
    }
    setDupWeekConfirm(null);
    setAddFor(null);
    setAddQuery('');
    setAddStatus(null);
    setRemoveFor(null);
    setReplaceFor(null);
    setCopyFor(null);
    setCopyStatus(null);
    setPhaseTitleFor(weekNo);
    setPhaseTitleDraft(currentTitle);
  };
  /** Волна 21 (F-8): сохранить/очистить название блока (пустая строка → снять поле). */
  const savePhaseTitle = (weekNo: number, override?: string) => {
    const raw = override !== undefined ? override : phaseTitleDraft;
    const trimmed = raw.trim();
    const res = setWeekPhaseTitleInPlan(plan, { week: weekNo, title: trimmed === '' ? null : trimmed });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || L('Не удалось сохранить название блока', 'Failed to save block title')), 2400);
      return;
    }
    if (res.changedWeeks.length === 0) {
      closePhaseTitleEditor();
      doMsg('ℹ ' + (res.warnings[0] || L('Название блока не изменилось', 'Block title did not change')), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg(L('⚠ Название блока не сохранено (квота)', '⚠ Block title not saved (quota)'), 2400);
      return;
    }
    closePhaseTitleEditor();
    doMsg(
      trimmed === ''
        ? L('✅ Название блока очищено', '✅ Block title cleared')
        : L('✅ Название блока сохранено', '✅ Block title saved'),
      2400,
    );
  };
  /** Волна 18: продублировать день (сессию) недели — inline-кнопка в шапке дня. */
  const duplicateDay = (week: number, day: number) => {
    const res = duplicateDayInPlan(plan, { week, day });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || L('Не удалось продублировать день', 'Failed to duplicate day')), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg(L('⚠ Дублирование не сохранено (квота)', '⚠ Duplication not saved (quota)'), 2400);
      return;
    }
    const targetWeek = res.plan.weeksData.find((w) => w && w.week === week);
    const days = targetWeek ? targetWeek.sessions.map((s) => Number(s.day)).filter((n) => Number.isFinite(n)) : [];
    const newDay = days.length ? Math.max(...days) : day + 1;
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(
      L(
        `✅ День продублирован (нед ${week} · день ${day}→${newDay})${warnings}`,
        `✅ Day duplicated (wk ${week} · day ${day}→${newDay})${warnings}`,
      ),
      2400,
    );
  };
  /**
   * Волна 18/20: скопировать упражнение (любой источник, с учётом occurrence) в целевую
   * сессию плана — общий путь для копирования текущей карточки и источника из другой сессии.
   */
  const runCopyExercise = (
    src: { week: number; day: number; exerciseId: string; occurrence: number },
    srcKey: string,
    dstWeek: number,
    dstDay: number,
  ) => {
    const res = copyExerciseToSession(plan, src, { week: dstWeek, day: dstDay });
    if (!res.ok || !res.plan) {
      const text = '⚠ ' + (res.error || L('Не удалось скопировать упражнение', 'Failed to copy exercise'));
      setCopyStatus({ key: srcKey, tone: 'err', text });
      doMsg(text, 2400);
      return;
    }
    if (res.changedWeeks.length === 0) {
      const text =
        'ℹ ' + (res.warnings[0] || L('Упражнение уже есть в этой сессии', 'Exercise is already in this session'));
      setCopyStatus({ key: srcKey, tone: 'warn', text });
      doMsg(text, 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      const text = L('⚠ Копирование не сохранено (квота)', '⚠ Copy not saved (quota)');
      setCopyStatus({ key: srcKey, tone: 'err', text });
      doMsg(text, 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    const text = L(
      `✅ Скопировано в нед ${dstWeek} · дн ${dstDay}${warnings}`,
      `✅ Copied to wk ${dstWeek} · day ${dstDay}${warnings}`,
    );
    setCopyStatus({ key: srcKey, tone: res.warnings.length ? 'warn' : 'ok', text });
    doMsg(text, 2400);
    closeCopyPanel();
  };
  /** Волна 18: копирование текущего упражнения карточки (источник = wk.week/sess.day/ex/occurrence). */
  const handleCopyExercise = (
    srcWeek: number,
    srcDay: number,
    ex: { id: string; name: string },
    occurrence: number,
    srcKey: string,
    dstWeek: number,
    dstDay: number,
  ) => runCopyExercise({ week: srcWeek, day: srcDay, exerciseId: ex.id, occurrence }, srcKey, dstWeek, dstDay);
  /**
   * Волна 16: применить упражнение из этой недели/дня ко всем другим неделям плана.
   * Волна 17: occurrence — 0-based вхождение среди дублей id в сессии (импортированные
   * планы), чтобы источник выбирался однозначно; в целевых неделях обновляются все вхождения.
   */
  const applyExerciseToAllWeeks = (week: number, day: number, ex: { id: string; name: string }, occurrence: number) => {
    const res = applyExerciseToWeeks(plan, { week, day, exerciseId: ex.id, occurrence }, 'all');
    if (!res.ok || !res.plan) {
      doMsg(
        '⚠ ' + (res.error || L('Не удалось применить упражнение к неделям', 'Failed to apply exercise to weeks')),
        2400,
      );
      return;
    }
    if (res.changedWeeks.length === 0) {
      doMsg(
        'ℹ ' +
          (res.warnings[0] ||
            L(
              'Изменений нет: упражнение уже применено или не найдено в других неделях',
              'No changes: the exercise is already applied or not found in other weeks',
            )),
        2400,
      );
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg(L('⚠ Применение не сохранено (квота)', '⚠ Apply not saved (quota)'), 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(
      L(
        `✅ Схема применена в ${res.changedWeeks.length} нед.${warnings}`,
        `✅ Scheme applied to ${res.changedWeeks.length} wks.${warnings}`,
      ),
      2400,
    );
  };
  /**
   * Волна 21 (F-7): переключить суперсет упражнения — в группе → разъединить
   * (unlinkSuperset), вне группы → связать со следующим упражнением сессии
   * (linkSupersetWithNext). Обработка результата/undo/квота — как у остальных правок;
   * safety не гейтит; панели не открывает.
   */
  const handleToggleSuperset = (
    week: number,
    day: number,
    ex: { id: string; name: string; supersetGroup?: string },
    occurrence: number,
  ) => {
    const inGroup = normalizeSupersetGroup(ex.supersetGroup) !== null;
    const res = inGroup
      ? unlinkSuperset(plan, { week, day, exerciseId: ex.id, occurrence })
      : linkSupersetWithNext(plan, { week, day, exerciseId: ex.id, occurrence });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || L('Не удалось изменить суперсет', 'Failed to change superset')), 2400);
      return;
    }
    if (res.changedWeeks.length === 0) {
      doMsg('ℹ ' + (res.warnings[0] || L('Изменений нет', 'No changes')), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg(L('⚠ Суперсет не сохранён (квота)', '⚠ Superset not saved (quota)'), 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(
      `⛓ ${L('Суперсет:', 'Superset:')} ${inGroup ? L('разъединено', 'unlinked') : L('связано', 'linked')}${warnings}`,
      2400,
    );
  };
  /**
   * Волна 22 (F-7): расширить существующий суперсет — добавить следующее упражнение
   * сессии в группу текущего (linkSupersetWithNext). Обработка результата/undo/квота —
   * как у handleToggleSuperset; движок сам проверяет лимит 4 и чужую группу.
   */
  const handleAddNextToSuperset = (
    week: number,
    day: number,
    ex: { id: string; name: string; supersetGroup?: string },
    occurrence: number,
  ) => {
    const res = linkSupersetWithNext(plan, { week, day, exerciseId: ex.id, occurrence });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || L('Не удалось добавить в суперсет', 'Failed to add to superset')), 2400);
      return;
    }
    if (res.changedWeeks.length === 0) {
      doMsg('ℹ ' + (res.warnings[0] || L('Изменений нет', 'No changes')), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg(L('⚠ Суперсет не сохранён (квота)', '⚠ Superset not saved (quota)'), 2400);
      return;
    }
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(`⛓ ${L('Суперсет: добавлено в группу', 'Superset: added to group')}${warnings}`, 2400);
  };
  /**
   * Волна 16: удалить упражнение из сессии после inline-подтверждения.
   * Волна 17: occurrence — 0-based вхождение среди дублей id в сессии; удаляется
   * ровно выбранная карточка, остальные дубли остаются.
   */
  const confirmRemoveExercise = (week: number, day: number, ex: { id: string; name: string }, occurrence: number) => {
    const res = removeExerciseFromPlan(plan, { week, day, exerciseId: ex.id, occurrence });
    if (!res.ok || !res.plan) {
      doMsg('⚠ ' + (res.error || L('Не удалось удалить упражнение', 'Failed to delete exercise')), 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      doMsg(L('⚠ Удаление не сохранено (квота)', '⚠ Delete not saved (quota)'), 2400);
      return;
    }
    setRemoveFor(null);
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    doMsg(L(`🗑 Удалено: ${ex.name}${warnings}`, `🗑 Deleted: ${ex.name}${warnings}`), 2400);
  };
  /** Волна 17: добавить упражнение из каталога ТА/стронга в сессию (undo как у остальных правок). */
  const handleAddExerciseInSession = (week: number, day: number, opt: { id: string; name: string }) => {
    const sessionKey = `${week}:${day}`;
    const res = addExerciseToSession(plan, { week, day, exerciseId: opt.id }, opt.id);
    if (!res.ok || !res.plan) {
      const text = '⚠ ' + (res.error || L('Не удалось добавить упражнение', 'Failed to add exercise'));
      setAddStatus({ sessionKey, tone: 'err', text });
      doMsg(text, 2400);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      const text = L('⚠ Добавление не сохранено (квота)', '⚠ Add not saved (quota)');
      setAddStatus({ sessionKey, tone: 'err', text });
      doMsg(text, 2400);
      return;
    }
    const name = res.exerciseName || opt.name;
    const warnings = res.warnings.length ? ` · ${res.warnings.join('; ')}` : '';
    const text = L(`✅ Добавлено: ${name}${warnings}`, `✅ Added: ${name}${warnings}`);
    setAddStatus({ sessionKey, tone: res.warnings.length ? 'warn' : 'ok', text });
    doMsg(text, 2400);
    addReturnFocusRef.current = true;
    setAddFor(null);
    setAddQuery('');
  };
  /** Волна 14: пересборка остатка плана по журналу — прожитые недели не меняются. */
  const hasPlanLogs = sessionLogs.some((l) => l && l.planId === plan.id);
  const canReplanRemainder = weeksCount >= 2 && hasPlanLogs;
  const handleReplanRemainder = () => {
    replanAppliedSigRef.current = null;
    const res = replanRemainder(plan, sessionLogs, {});
    if (!res.ok || !res.plan) {
      const text = res.error || L('Пересборка недоступна', 'Replan unavailable');
      setReplanInfo({ tone: 'warn', text, warnings: [] });
      doMsg('⚠ ' + text, 2600);
      return;
    }
    if (res.changedWeeks.length === 0) {
      const text = res.note || L('Изменений нет: факт совпадает с планом', 'No changes: actuals match the plan');
      setReplanInfo({ tone: 'info', text, warnings: res.warnings || [], factSig: planFactSig });
      doMsg(text, 2400);
      return;
    }
    rememberBeforeEdit();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      setReplanInfo({
        tone: 'warn',
        text: L('Пересборка не сохранена (квота)', 'Replan not saved (quota)'),
        warnings: [],
      });
      doMsg(L('⚠ Пересборка не сохранена (квота)', '⚠ Replan not saved (quota)'), 2400);
      return;
    }
    // Ревью волны 14: эффект [plan] не должен принять этот же результат за внешнюю правку.
    replanAppliedSigRef.current = planWeeksSignature(res.plan);
    // Волна 18: успешное gated-действие сбрасывает ручной override — сигнал нужно подтверждать заново.
    setSafetyOverride(null);
    setSafetyOverrideConfirm(false);
    const text = L(
      `♻ Остаток пересобран: нед ${res.changedWeeks.join(', ')} (упр ${res.changedExercises.length})`,
      `♻ Remainder replanned: wks ${res.changedWeeks.join(', ')} (ex ${res.changedExercises.length})`,
    );
    setReplanInfo({ tone: 'ok', text, warnings: res.warnings || [], factSig: planFactSig });
    doMsg(text, 2800);
  };
  /** Волна 15: явное применение выбранных предложений калибровки ПМ (веса недель не пересчитываются). */
  const applyCalibration = () => {
    if (selectedPmSuggestions.length === 0) return;
    rememberBeforeEdit();
    clearReplanInfo();
    const next = applyWorkMaxSuggestions(plan, selectedPmSuggestions);
    calibrationPendingWmRef.current = JSON.stringify(next.workMax || {});
    const saved = commitWholePlan(next);
    if (!saved) {
      calibrationPendingWmRef.current = null;
      pendingBeforeRef.current = null;
      doMsg(L('⚠ Калибровка ПМ не сохранена (квота)', '⚠ 1RM calibration not saved (quota)'), 2600);
      return;
    }
    setPmAppliedNote(PM_CALIBRATION_APPLIED_TEXT);
    // Волна 18: после успешной калибровки ручной override сбрасывается.
    setSafetyOverride(null);
    setSafetyOverrideConfirm(false);
    doMsg(
      L(
        'ПМ обновлены (веса недель не пересчитаны — пересоберите остаток)',
        '1RM updated (week weights were not recalculated — replan the remainder)',
      ),
      2800,
    );
  };

  return {
    applyExerciseReplace,
    hasPlanLogsAfterWeek,
    performDuplicateWeek,
    duplicateWeek,
    moveWeek,
    moveDay,
    openPhaseTitleEditor,
    savePhaseTitle,
    duplicateDay,
    runCopyExercise,
    handleCopyExercise,
    applyExerciseToAllWeeks,
    handleToggleSuperset,
    handleAddNextToSuperset,
    confirmRemoveExercise,
    handleAddExerciseInSession,
    hasPlanLogs,
    canReplanRemainder,
    handleReplanRemainder,
    applyCalibration,
  };
}
