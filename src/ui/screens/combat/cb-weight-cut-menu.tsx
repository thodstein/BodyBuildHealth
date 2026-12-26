/**
 * cb-weight-cut-menu.tsx — P1-8: генерация меню продуктами из КБЖУ весогонки.
 * Использует существующий продукт-ориентированный генератор питания
 * (`IndividualPlan/meal-plan-engine` → buildDayPlan) через ленивый import,
 * чтобы не тянуть FOOD_DB в основной чанк планировщика. Без массы/КБЖУ — честное
 * «нет данных», без выдуманных продуктов и граммов.
 */
import React from 'react';
import type { CombatPlan } from '../../../engines/combat/combat.types';
import { combatToNutritionPayload } from '../../../engines/combat/combat-integration.engine';
import { useProfileSection } from '../../../core/profile-manager';
import { useCombatI18n } from './combat-i18n';
import { BTN_SMALL, CARD, HINT_SM, TEXT_1, TEXT_3 } from './CombatUI';

interface MealRow {
  title: string;
  items: Array<{ name?: string; foodName?: string; grams?: number; kcal?: number }>;
  kcal?: number;
  protein?: number;
  fat?: number;
  carbs?: number;
}

export const CbWeightCutMenu: React.FC<{ plan: CombatPlan }> = ({ plan }) => {
  const { L } = useCombatI18n();
  const [personal] = useProfileSection('personal');
  const payload = React.useMemo(() => {
    try {
      return combatToNutritionPayload(plan);
    } catch {
      return null;
    }
  }, [plan]);
  const snap: any = plan.inputSnapshot || {};
  const rawBw = Number(snap.bodyweightKg ?? snap.bodyweight);
  const bw = Number.isFinite(rawBw) && rawBw > 30 ? rawBw : null;
  const lbm = React.useMemo(() => {
    const fatPct = Number((personal as any)?.bodyFat);
    if (bw != null && Number.isFinite(fatPct) && fatPct > 0 && fatPct < 70) {
      return { kg: Math.round(bw * (1 - fatPct / 100) * 10) / 10, note: null as string | null };
    }
    return bw != null
      ? {
          kg: bw,
          note: L(
            'тощая масса не указана — используется масса тела (верхняя оценка)',
            'lean mass not set — body weight used as upper-bound estimate',
          ),
        }
      : { kg: 0, note: null };
  }, [bw, personal, L]);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [meals, setMeals] = React.useState<MealRow[] | null>(null);

  if (!snap.weightCutProtocol || !payload || payload.kcal == null || bw == null || lbm.kg <= 0) return null;

  const build = async () => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    setMeals(null);
    try {
      const mod = await import('../NutritionScreen_parts/IndividualPlan/meal-plan-engine');
      const day = mod.buildDayPlan({
        weightKg: bw,
        lbmKg: lbm.kg,
        sex: snap.sex === 'female' ? 'female' : 'male',
        goalKcal: Math.round(payload.kcal!),
        goalProteinG: Math.round(payload.proteinG ?? 0),
        goalFatG: Math.round(payload.fatG ?? 0),
        goalCarbsG: Math.round(payload.carbsG ?? 0),
        mealsCount: 4,
        isTrainingDay: false,
        budget: 'medium',
        dayOffset: 0,
        isCutting: true,
        variety: 'medium',
      } as any);
      const rows: MealRow[] = (Array.isArray((day as any)?.meals) ? (day as any).meals : []).map((m: any) => ({
        title: String(m?.title ?? m?.name ?? ''),
        items: Array.isArray(m?.items) ? m.items : [],
        kcal: Number(m?.kcal ?? m?.totals?.kcal) || undefined,
        protein: Number(m?.protein ?? m?.totals?.p) || undefined,
        fat: Number(m?.fat ?? m?.totals?.f) || undefined,
        carbs: Number(m?.carbs ?? m?.totals?.c) || undefined,
      }));
      if (!rows.length) {
        setMsg(
          L(
            'Генератор не вернул блюд — проверьте КБЖУ/ограничения.',
            'Generator returned no meals — check macros/limits.',
          ),
        );
      } else {
        setMeals(rows);
      }
    } catch (e: any) {
      setMsg(
        `${L('Не удалось построить меню:', 'Could not build menu:')} ${String(e?.message || e || 'error').slice(0, 120)}`,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-cb="wc-menu" style={{ ...CARD, padding: 12, gap: 8 }}>
      <div style={{ fontSize: 12.5, fontWeight: 800, color: TEXT_1 }}>
        🍽 {L('Меню продуктами из КБЖУ весогонки', 'Product-based menu from weight-cut macros')}
      </div>
      <div style={HINT_SM}>
        {L(
          `Цель дня: ${Math.round(payload.kcal)} ккал · Б${Math.round(payload.proteinG ?? 0)} Ж${Math.round(payload.fatG ?? 0)} У${Math.round(payload.carbsG ?? 0)}. Меню — стартовая раскладка продуктов, не медицинское назначение.`,
          `Daily target: ${Math.round(payload.kcal)} kcal · P${Math.round(payload.proteinG ?? 0)} F${Math.round(payload.fatG ?? 0)} C${Math.round(payload.carbsG ?? 0)}. Menu is a starter product layout, not a medical prescription.`,
        )}
      </div>
      {lbm.note && <div style={{ fontSize: 10.5, color: 'var(--warning, #ffa502)' }}>{lbm.note}</div>}
      <button
        type="button"
        data-cb="wc-menu-build"
        onClick={() => void build()}
        disabled={busy}
        aria-busy={busy}
        style={{ ...BTN_SMALL, minHeight: 44, alignSelf: 'flex-start', opacity: busy ? 0.6 : 1 }}
      >
        {busy ? L('⏳ Подбираю меню…', '⏳ Building menu…') : L('🍽 Подобрать меню на день', '🍽 Build a day menu')}
      </button>
      {msg && (
        <div role="status" style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.45 }}>
          {msg}
        </div>
      )}
      {meals && (
        <div data-cb="wc-menu-result" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {meals.map((m, i) => (
            <div
              key={i}
              style={{
                padding: '8px 10px',
                borderRadius: 10,
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                fontSize: 11.5,
                color: TEXT_1,
                lineHeight: 1.45,
              }}
            >
              <div style={{ fontWeight: 800 }}>
                {m.title}
                {m.kcal ? ` · ${Math.round(m.kcal)} ${L('ккал', 'kcal')}` : ''}
              </div>
              <div style={{ color: TEXT_3 }}>
                {m.items
                  .map((it) => {
                    const name = String(it.name ?? it.foodName ?? '');
                    const grams = Number(it.grams);
                    return Number.isFinite(grams) && grams > 0 ? `${name} ${Math.round(grams)} г` : name;
                  })
                  .filter(Boolean)
                  .join(' · ') || '—'}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
