/** StudioPainResponseCard.tsx — J-04: pain-contingent авторегуляция и замены.
 *
 * Карточка-контейнер студии суставов: читает дневник симптомов и профиль зала,
 * строит очередь ответов на боль (`buildPainResponseQueue`), показывает красные
 * флаги (не скрываются), даёт «Применить» (planner-bridge `applyToPlanner` + запись
 * снимка `he_planner_apply`) и «Отменить» (восстановление снимка + снятие записи).
 * Замены (`substitute`) — справочные, без кнопки «Применить»: канал limiter без
 * протокола ничего не добавляет, поэтому в план они не отправляются.
 * Только scoped-классы `.tstudio-painresp-*` и токены темы; не диагноз.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { EmptyState, Note, StatusTag } from './StudioKit';
import { applyToPlanner } from './planner-bridge';
import { isIsoDate, localIsoDate } from '../../../core/local-date';
import { activeGymProfile, type GymProfile } from '../../../engines/gym-profile.engine';
import {
  JOINT_LABELS_RU,
  JOINT_SYMPTOM_DISCLAIMER_RU,
  loadJointSymptomLog,
  type JointSymptomEntry,
} from '../../../engines/studios/joint-symptom-log.engine';
import {
  applyPainResponse,
  buildPainResponseQueue,
  capturePlannerSnapshot,
  listAppliedPainResponses,
  painResponseAppliedLocalDate,
  undoPainResponse,
  type PainResponseApplied,
  type PainResponseItem,
  type PainResponseKind,
  type PainResponsePlannerPayload,
  type PainResponseSeverity,
} from '../../../engines/studios/pain-response.engine';
import './StudioPainResponseCard.css';

const KIND_LABEL: Record<PainResponseKind, string> = {
  regress: 'Регрессия нагрузки',
  substitute: 'Замена',
  deload: 'Делод',
  phase_change: 'Смена фазы',
};

const SEVERITY_LABEL: Record<PainResponseSeverity, string> = {
  danger: 'Срочно',
  warn: 'Внимание',
  info: 'Заметка',
};

const SEVERITY_TONE: Record<PainResponseSeverity, 'danger' | 'warn' | 'neutral'> = {
  danger: 'danger',
  warn: 'warn',
  info: 'neutral',
};

/** Типобезопасная отправка payload'а в planner-bridge (без `any`): очередь шлёт только `pri`. */
function dispatchPlannerPayload(payload: PainResponsePlannerPayload): void {
  applyToPlanner({ kind: 'pri', label: payload.label, data: payload.data });
}

/** Пояснение под справочным пунктом без действия (красный флаг / замена / смена фазы). */
function nonActionNote(item: PainResponseItem): string {
  if (item.id.startsWith('rf:')) {
    return 'Нагрузка не корректируется планом: сначала остановиться и обратиться к врачу.';
  }
  if (item.kind === 'substitute') {
    return 'Ориентир для ручной замены: замените раздражающее движение в плане на щадящий вариант — в план автоматически не отправляется.';
  }
  return 'Справочный шаг: выполняется вместе с регрессией или делодом в этой очереди.';
}

function fmtAppliedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function jointLabel(joint: string): string {
  return JOINT_LABELS_RU[joint] || joint;
}

function notifyToast(message: string, kind: 'success' | 'info' | 'warning'): void {
  try {
    if (typeof window === 'undefined') return;
    (window as unknown as { showToast?: (m: string, k?: string) => void }).showToast?.(message, kind);
  } catch {
    /* тост необязателен */
  }
}

export interface PainResponseCardProps {
  /** Записи дневника симптомов; по умолчанию мемоизированно читаются из `he_joint_symptom_log_v1` (ключ `[entries, tick]`). */
  entries?: JointSymptomEntry[];
  /** Дата расчёта YYYY-MM-DD (и «сегодня» для активных применений); по умолчанию — локальная сегодняшняя. */
  today?: string;
  /** Профиль зала для joint-friendly замен; по умолчанию — `activeGymProfile()` (мемо `[gymProfile, tick]`). */
  gymProfile?: GymProfile | null;
  /** Счётчик-триггер перечитать дневник/профиль/применённые действия (например, после сохранения дневника). */
  tick?: number;
  /** Вызывается после применения/отмены — родитель обновляет зависимые блоки. */
  onChanged?: () => void;
}

export const PainResponseCard: React.FC<PainResponseCardProps> = ({
  entries,
  today,
  gymProfile,
  tick = 0,
  onChanged,
}) => {
  const [appliedList, setAppliedList] = useState<PainResponseApplied[]>(() => listAppliedPainResponses());
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    setAppliedList(listAppliedPainResponses());
  }, [tick]);

  const todayIso = today && isIsoDate(today) ? today : localIsoDate();
  // Дневник и профиль зала читаются из localStorage один раз на (проп/тик), а не каждый рендер;
  // `tick` — намеренный триггер перечитать после сохранения дневника/профиля.
  const resolvedEntries = useMemo(() => entries ?? loadJointSymptomLog(), [entries, tick]);
  const resolvedProfile = useMemo(
    () => (gymProfile === undefined ? activeGymProfile() : gymProfile),
    [gymProfile, tick],
  );
  const queue = useMemo(
    () => buildPainResponseQueue({ entries: resolvedEntries, today: todayIso, gymProfile: resolvedProfile }),
    [resolvedEntries, todayIso, resolvedProfile],
  );

  // «Применено сейчас» — только записи, применённые сегодня (локальная дата `appliedAt`);
  // более ранние записи остаются историей и не блокируют повторное применение.
  const appliedByItem = useMemo(() => {
    const map = new Map<string, PainResponseApplied>();
    for (const rec of appliedList) {
      if (painResponseAppliedLocalDate(rec.appliedAt) !== todayIso) continue;
      map.set(rec.itemId, rec);
    }
    return map;
  }, [appliedList, todayIso]);

  const handleApply = (item: PainResponseItem) => {
    const action = item.actions?.find((a) => a.kind === 'applyToPlanner');
    if (!action) return;
    // Снимок ключа планировщика ДО применения — для отката (только he_planner_apply).
    const snapshot = capturePlannerSnapshot();
    const applied = applyPainResponse(item, { snapshot });
    if (!applied) {
      // Хранилище не подтвердило запись (quota/private mode) — в план ничего не отправляем.
      setStatus(`⚠ Не удалось сохранить применение «${item.title}» — в план ничего не отправлено.`);
      return;
    }
    try {
      dispatchPlannerPayload(action.payload);
    } catch {
      // Мост упал — снимаем запись и возвращаем снимок, чтобы не было ложного «применено».
      undoPainResponse(applied.id);
      setAppliedList(listAppliedPainResponses());
      setStatus(`⚠ Не удалось отправить «${item.title}» в планировщик — попробуйте ещё раз.`);
      return;
    }
    setAppliedList(listAppliedPainResponses());
    const msg = `Применено в план: «${item.title}». Данные плана до применения сохранены для отмены.`;
    setStatus(msg);
    notifyToast(msg, 'success');
    onChanged?.();
  };

  const handleUndo = (rec: PainResponseApplied) => {
    const title = queue.items.find((i) => i.id === rec.itemId)?.title ?? rec.itemId;
    // undoPainResponse сначала восстанавливает снимок he_planner_apply (и шлёт planner-apply),
    // и только при успехе снимает запись; при сбое запись остаётся для повтора.
    const res = undoPainResponse(rec.id);
    setAppliedList(res.remaining);
    const msg = res.ok
      ? res.restore === 'restored'
        ? `Отменено: «${title}» — прежние данные плана восстановлены из снимка.`
        : `Отменено: «${title}» — снимок плана пуст, восстанавливать нечего.`
      : res.restore === 'failed'
        ? `Отмена не удалась: не удалось восстановить снимок плана для «${title}» — запись сохранена, попробуйте ещё раз.`
        : res.restore === 'restored'
          ? `Снимок плана для «${title}» восстановлен, но снять запись применения не удалось — повторите отмену.`
          : `Отмена не удалась: запись применения «${title}» не найдена.`;
    setStatus(msg);
    notifyToast(msg, res.ok ? 'info' : 'warning');
    onChanged?.();
  };

  const hasDanger = queue.items.some((i) => i.severity === 'danger');

  return (
    <section className="tstudio-painresp" aria-label="Авторегуляция по боли и замены">
      <header className="tstudio-painresp-head">
        <div>
          <h3 className="tstudio-painresp-title">Авторегуляция по боли: что изменить в плане</h3>
          <p className="tstudio-painresp-sub">
            Ответ на рост боли: регрессия нагрузки, joint-friendly замена, делод и смена фазы. Не диагноз — при красных
            флагах остановитесь и обратитесь к врачу.
          </p>
        </div>
        {queue.hasEntries ? (
          <StatusTag tone={hasDanger ? 'danger' : queue.items.length > 0 ? 'warn' : 'ok'}>
            {queue.items.length > 0 ? `В очереди: ${queue.items.length}` : 'Очередь пуста'}
          </StatusTag>
        ) : null}
      </header>

      {queue.flags.redFlags.length > 0 ? (
        <div className="tstudio-painresp-redflags" role="alert" aria-label="Красные флаги">
          {queue.flags.redFlags.map((flag, i) => (
            <Note key={`${flag.id}-${i}`} tone={flag.urgent ? 'danger' : 'warn'}>
              {flag.text}
            </Note>
          ))}
        </div>
      ) : null}

      {!queue.hasEntries ? (
        <EmptyState
          title="Нет записей дневника симптомов"
          hint="Добавьте запись в дневник симптомов за последние 14 дней — очередь появится, если боль растёт или есть красные флаги."
        />
      ) : queue.items.length === 0 ? (
        <EmptyState
          title="Роста боли за последние дни нет — очередь пуста"
          hint="Очередь появится при росте боли на +2 балла, боли ≥6–7/10 или красных флагах."
        />
      ) : (
        <ul className="tstudio-painresp-list" aria-label="Очередь ответов на боль">
          {queue.items.map((item) => {
            const applied = appliedByItem.get(item.id) ?? null;
            const canApply = (item.actions?.length ?? 0) > 0;
            return (
              <li
                key={item.id}
                className="tstudio-painresp-item"
                data-kind={item.kind}
                data-severity={item.severity}
                data-applied={applied ? 'true' : undefined}
              >
                <div className="tstudio-painresp-tags">
                  <StatusTag>{KIND_LABEL[item.kind]}</StatusTag>
                  <StatusTag tone={SEVERITY_TONE[item.severity]}>{SEVERITY_LABEL[item.severity]}</StatusTag>
                  <span className="tstudio-painresp-joint">{jointLabel(item.joint)}</span>
                </div>
                <h4 className="tstudio-painresp-item-title">{item.title}</h4>
                <p className="tstudio-painresp-why">{item.why}</p>
                {item.evidence.length > 0 ? (
                  <ul className="tstudio-painresp-evidence" aria-label={`Данные дневника: ${item.title}`}>
                    {item.evidence.map((line, i) => (
                      <li key={`${item.id}-ev-${i}`}>{line}</li>
                    ))}
                  </ul>
                ) : null}
                {canApply ? (
                  <div className="tstudio-painresp-actions">
                    {applied ? (
                      <>
                        <button type="button" className="tstudio-btn" onClick={() => handleUndo(applied)}>
                          Отменить
                        </button>
                        <span className="tstudio-painresp-applied-note">
                          Применено: {fmtAppliedAt(applied.appliedAt)}
                        </span>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="tstudio-btn"
                        data-kind="primary"
                        onClick={() => handleApply(item)}
                      >
                        Применить
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="tstudio-painresp-stop">{nonActionNote(item)}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {status ? (
        <p className="tstudio-painresp-status" role="status" aria-live="polite">
          {status}
        </p>
      ) : null}

      <Note>{JOINT_SYMPTOM_DISCLAIMER_RU}</Note>
    </section>
  );
};
