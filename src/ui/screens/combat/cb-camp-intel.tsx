/**
 * cb-camp-intel.tsx — E4 «поверхности движка».
 *
 * К движку причислено ~30 функций, у которых НОЛЬ потребителей: движок их
 * честно считал, а интерфейс показывал либо ничего, либо рукописный текст,
 * который мог разойтись с расчётом. Здесь они получают экран.
 *
 * Каждая строка — прямой вызов движковой функции, без пересказа: если движок
 * посчитает иначе, поменяется и карточка.
 */
import React, { useMemo } from 'react';
import { ruCount, RU_HALL_SETS } from '../../../engines/ru-plural';
import { SectionCard, InfoBanner, Highlight, Badge } from './CombatUI';
import type { CombatPlan } from '../../../engines/combat/combat.types';
import { weightCutSafetyBanner } from '../../../engines/combat/combat-weight-cut.engine';
import { combatImpactBudgetStatus } from '../../../engines/combat/combat-impact-budget';
import { coreVolumeCheck } from '../../../engines/combat/combat-core.engine';
import {
  conditioningBudgetCost,
  conditioningNeedsAerobicMaintenance,
} from '../../../engines/combat/combat-conditioning.engine';
import {
  combatLoadStatus,
  combatHrvReportEwma,
  lnRmssdReport,
  vbtVelocityForPct,
} from '../../../engines/combat/combat-monitoring.engine';
import {
  getNeckMeta,
  ufcNeckMatrixCategory,
  neckVolumeCheck,
  collinsNoteForLevel,
} from '../../../engines/combat/combat-neck.engine';
import { weekGroupSets } from '../../../engines/combat/combat-groups';
import {
  cutRisk,
  disciplineProfile,
  fightEnergyProfile,
  sessionRpeNote,
  FIGHT_ENERGY_3X3,
} from '../../../engines/combat/combat-science';

const CORE_LABELS: Record<string, string> = {
  antiExt: 'антиэкс-тензия',
  antiRot: 'антиротация',
  antiLat: 'антилатераль',
  rotPower: 'ротационная мощь',
};

export const CbCampIntelCard: React.FC<{
  plan: CombatPlan;
  acwr?: { ratio: number; zone: string } | null;
  outsideSessions?: number;
  /** Длительность поединка, мин. Нет в модели — берётся из снимка, если есть. */
  fightMinutes?: number | null;
  /** G17: личный потолок плио-сетов/нед (не медицинская норма). */
  impactBudget?: { plyoPerWeek: number | null } | null;
}> = ({ plan, acwr, outsideSessions, fightMinutes, impactBudget }) => {
  const rows = useMemo(() => {
    const out: {
      key: string;
      icon: string;
      title: string;
      tone: 'ok' | 'warn' | 'danger';
      body: string;
      badge?: string;
      dataCb?: string;
    }[] = [];

    // 1. Сгон — баннер безопасности от движка (раньше UI писал текст руками,
    //    и ISSN-проверки «>15 г клетчатки при сгоне >4 кг» не доходили до экрана)
    const snap: any = plan?.inputSnapshot || {};
    const wc = snap?.weightCutProtocol || null;
    const banner = weightCutSafetyBanner(wc ?? null, snap?.bodyweightKg, snap?.sex, plan?.weeks);
    if (wc || banner) {
      const lossKg = (wc?.targetLossKg ?? snap?.weightCutKg ?? 0) as number;
      const risk = cutRisk(lossKg, snap?.bodyweightKg ?? snap?.bodyweight, snap?.sex);
      out.push({
        key: 'wc',
        icon: '⚖️',
        title: 'Сгон веса',
        tone: banner
          ? banner.startsWith('⛔') || banner.includes('Same-day')
            ? 'danger'
            : 'warn'
          : risk.level === 'danger'
            ? 'danger'
            : risk.level === 'caution'
              ? 'warn'
              : 'ok',
        body:
          banner ||
          (wc
            ? `Протокол собран: цель ${(wc?.targetLossKg ?? 0).toFixed(1)} кг · вода ${wc?.waterMode === 'load_cut' ? 'загрузка-срез' : 'стабильно'} · натрий ${wc?.sodiumMode === 'moderate_cut' ? 'плавный срез' : 'стабильно'}`
            : risk.note),
        badge: risk.unsafe ? `${(risk.pct * 100).toFixed(1)}% · ${risk.source}` : undefined,
      });
    }

    // 2. Кор — 4 оси (антиэкс/антирот/антилат/ротационная мощь)
    const weekIds = (plan?.weeksData || []).flatMap((w) => w.sessions.flatMap((s) => s.exercises.map((e) => e.id)));
    if (weekIds.length) {
      const core = coreVolumeCheck(weekIds as string[]);
      const parts = (Object.keys(CORE_LABELS) as (keyof typeof CORE_LABELS)[])
        .map((k) => `${CORE_LABELS[k]} ${core[k as keyof typeof core] as number}`)
        .join(' · ');
      out.push({
        key: 'core',
        icon: '🧱',
        title: 'Кор по осям',
        tone: core.ok ? 'ok' : 'warn',
        body: parts,
        badge: core.ok ? '4/4 оси' : 'пробел',
      });
    }

    // 3. Кондиционирование — стоимость бюджета + аэробная поддержка
    const cond: any = (plan as any)?.conditioning;
    if (cond?.sessions?.length) {
      const perWeek = cond.sessions.map((wk: any[]) => conditioningBudgetCost(wk as any));
      const worst = Math.max(0, ...perWeek);
      const needsAerobic = conditioningNeedsAerobicMaintenance(outsideSessions ?? 0);
      out.push({
        key: 'cond',
        icon: '🫁',
        title: 'Бюджет кондиционирования',
        // PRO-3: conditioningBudgetCost возвращает ЗАЛ-СЕТЫ (мин × 0.08), а не
        // проценты — старая подпись врала об единицах, и warn-ветка (worst>=10)
        // была недостижима: максимум = 2 модальности × 36 мин = 6 сетов. Теперь
        // единицы честные, warn — от 5 сетов (≈10% недельного бюджета зала).
        tone: worst >= 5 ? 'warn' : 'ok',
        body: `съедает ${ruCount(worst, RU_HALL_SETS)} бюджета (худшая неделя${worst >= 5 ? ' — много' : ''}) · сессий ${cond.sessions.length}/нед${needsAerobic ? ' · нужна аэробная поддержка (≥5 внешних сессий)' : ''}`,
        badge: needsAerobic ? 'аэроба' : undefined,
      });
    }

    // 4. Профиль поединка (E7) — энергосистемы по длительности + профиль дисциплины
    //    Длительность поединка в модели пока нет, поэтому берём из снимка и честно
    //    говорим, когда её не задали (вместо того, чтобы выдумать 3×3 по умолчанию).
    {
      const disc = disciplineProfile(`${snap?.discipline || ''} ${snap?.fightStyle || ''}`);
      const mins =
        typeof fightMinutes === 'number' && fightMinutes > 0
          ? fightMinutes
          : typeof snap?.fightMinutes === 'number' && snap.fightMinutes > 0
            ? snap.fightMinutes
            : null;
      const energy = mins ? fightEnergyProfile(mins) : FIGHT_ENERGY_3X3;
      const energyText = mins
        ? `Бой ${mins} мин: аэробная ${Math.round(energy.aerobic * 100)}% · АТФ-ФК ${Math.round(energy.alactic * 100)}% · гликолитическая ${Math.round(energy.glycolytic * 100)}% · ЧСС ${energy.hrPct}%`
        : 'Длительность поединка не задана — профиль энергосистем посчитать нельзя. Внесите её в настройках боя.';
      out.push({
        key: 'fight',
        icon: '🥊',
        title: 'Профиль поединка',
        tone: mins ? 'ok' : 'warn',
        body: `${energyText} · ${disc.label}: ${disc.note}`,
        badge: mins ? `${energy.source}` : 'нужна длительность',
      });
    }

    // 5. Нагрузка — ACWR/HRV одной строкой от движка
    const loadNotes = combatLoadStatus(acwr as any, null, null);
    const hrv = combatHrvReportEwma();
    if (hrv) loadNotes.push(`HRV (EWMA ${hrv.ewma}): ${hrv.note}`);
    // RPE: через 10 минут достаточно — позже измерять не нужно (PMID 24570606)
    loadNotes.push(sessionRpeNote(snap?.discipline));
    if (loadNotes.length) {
      out.push({
        key: 'load',
        icon: '📡',
        title: 'Нагрузка и восстановление',
        tone: /danger|critical/i.test(loadNotes.join(' '))
          ? 'danger'
          : /caution/i.test(loadNotes.join(' '))
            ? 'warn'
            : 'ok',
        body: loadNotes.join(' · '),
      });
    }

    // 5b. lnRMSSD + SWC — канон Plews/Buchheit: лог снимает скошенность RMSSD,
    //     SWC = max(0.5×SD 7-дневных средних, 0.03) — «наименьшее стоящее изменение».
    //     Статус — по среднему последних 3 замеров. Без ≥21 валидного замера
    //     (3 полных окна) порог не выдумываем, а честно просим данные.
    const lnr = lnRmssdReport();
    out.push(
      lnr
        ? {
            key: 'hrvln',
            icon: '❤️',
            title: 'lnRMSSD',
            tone: lnr.status === 'below' ? 'warn' : 'ok',
            body: `lnRMSSD (3-замерное среднее) ${lnr.lnRmssd.toFixed(2)} SWC ±${lnr.swc.toFixed(2)} — ${lnr.note}`,
            dataCb: 'hrv-lnrmssd',
          }
        : {
            key: 'hrvln',
            icon: '❤️',
            title: 'lnRMSSD',
            tone: 'warn',
            body: 'lnRMSSD: нужно ≥21 замера',
            dataCb: 'hrv-lnrmssd',
          },
    );

    // 5c. PRO-6: ударная нагрузка — честная сводка по факту плана. Порога нет:
    // валидированной кумулятивной метрики для единоборств не существует.
    const impact = plan?.impactLoad;
    if (impact) {
      const budget = combatImpactBudgetStatus(plan, impactBudget);
      out.push({
        key: 'impact',
        icon: '🦶',
        title: 'Ударная нагрузка',
        tone: budget && budget.overWeeks.length > 0 ? 'warn' : 'ok',
        body: budget
          ? `Ударных сетов ${impact.jumpSets} · плио ${impact.plyoSets} · hard spar ${impact.hardSparSessions}/нед · ${budget.label}${budget.overWeeks.length ? ` · сверх личного ориентира: нед ${budget.overWeeks.join(', ')}` : ' · в личном ориентире'}`
          : `Ударных сетов ${impact.jumpSets} · плио ${impact.plyoSets} · hard spar ${impact.hardSparSessions}/нед · без порога (нет валидированной метрики)${impact.perWeek?.length ? ` · по неделям ${impact.perWeek.join('/')}` : ''}`,
        dataCb: 'impact-load',
      });
    }

    // 6. Шея — матрица UFC по фактическим упражнениям плана
    const neckIds = [
      ...new Set(
        (plan?.weeksData || [])
          .flatMap((w) => w.sessions.flatMap((s) => s.exercises.map((e) => e.id)))
          .filter((id) => !!getNeckMeta(id)),
      ),
    ];
    if (neckIds.length) {
      const cats = [...new Set(neckIds.map(ufcNeckMatrixCategory))];
      out.push({
        key: 'neck',
        icon: '🦒',
        title: 'Шейная матрица (UFC)',
        tone: cats.length >= 2 ? 'ok' : 'warn',
        body: `${neckIds.length} упражн. · ${cats.join(' / ')}`,
        badge: cats.length >= 2 ? 'разносторонне' : 'одна ось',
      });

      // 6b. Плоскости шеи — neckVolumeCheck по каждой неделе плана (ok = все 4
      //     плоскости закрыты) + сеты каноном weekGroupSets: число упражнений
      //     не равно объёму (1 упражнение × 5 сетов — не закрытый MEV).
      const weeksVolume = (plan?.weeksData || []).map((w) => ({
        week: w.week,
        check: neckVolumeCheck(w.sessions.flatMap((s) => s.exercises.map((e) => e.id))),
        sets: weekGroupSets(w.sessions, 'neck'),
      }));
      const allOk = weeksVolume.length > 0 && weeksVolume.every((w) => w.check.ok);
      const ovr = plan?.inputSnapshot?.neckLevelOverride;
      const neckLevel =
        typeof ovr === 'number' && Number.isFinite(ovr)
          ? Math.max(1, Math.min(4, Math.round(ovr)))
          : plan?.level === 'beginner'
            ? 1
            : plan?.level === 'intermediate'
              ? 2
              : plan?.level === 'advanced'
                ? 3
                : 4;
      out.push({
        key: 'neckvol',
        icon: '📏',
        title: 'Плоскости шеи по неделям',
        tone: allOk ? 'ok' : 'warn',
        body: `${weeksVolume.map((w) => `нед ${w.week}: ${w.check.flexion}/${w.check.extension}/${w.check.lateral}/${w.check.rotation} · сетов ${w.sets}`).join(' · ')} (сгиб/разг/бок/рот) · ${allOk ? 'все 4 плоскости покрыты' : 'есть непокрытые плоскости'} · ${collinsNoteForLevel(neckLevel)}`,
        badge: allOk ? '4/4 плоскости' : 'пробел',
      });
    }

    // 7. Ориентир скорости по %ПМ — движок знает, какой скорости ждать на
    //    каждом диапазоне интенсивности; сверяться было не с чем.
    //    План хранит кг, а не %ПМ, поэтому показываем референс-лестницу.
    const ladder = [95, 90, 85, 80, 75, 70, 60].map((p) => ({ p, z: vbtVelocityForPct(p) })).filter((x) => !!x.z) as {
      p: number;
      z: { velocity: number; quality: string };
    }[];
    if (ladder.length) {
      out.push({
        key: 'vpct',
        icon: '🎚',
        title: 'Ориентир скорости по %ПМ',
        tone: 'ok',
        body: ladder.map((x) => `${x.p}% ≈ ${x.z.velocity.toFixed(2)}`).join(' · '),
        badge: 'VBT-лестница',
      });
    }

    return out;
  }, [plan, acwr, outsideSessions, fightMinutes, impactBudget]);

  if (!rows.length) return null;

  return (
    <SectionCard
      icon="🧠"
      title="Разведка лагеря"
      subtitle="расчёты движка, которые раньше не доходили до экрана"
      accent
    >
      <div className="cb-camp-intel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {rows.map((r) => (
          <InfoBanner key={r.key} tone={r.tone === 'danger' ? 'warn' : r.tone === 'warn' ? 'warn' : 'info'}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Highlight color={r.tone === 'ok' ? 'var(--success, #2ed573)' : r.tone === 'warn' ? 'var(--warning, #ffa502)' : 'var(--danger, #ff4757)'}>
                {r.icon} {r.title}
              </Highlight>
              <span data-cb={r.dataCb} style={{ color: 'var(--text, #f8fafc)' }}>
                {r.body}
              </span>
              {r.badge && <Badge color={r.tone === 'ok' ? 'var(--success, #2ed573)' : 'var(--warning, #ffa502)'}>{r.badge}</Badge>}
            </span>
          </InfoBanner>
        ))}
      </div>
    </SectionCard>
  );
};
