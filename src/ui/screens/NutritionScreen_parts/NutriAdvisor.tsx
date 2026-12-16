import React, { useMemo, useState } from 'react';
import { ModernHero, modernCardBg } from './nutrition-modern-kit';
import { useDataLink } from '../../../core/data-link';
import { getProfile } from '../../../core/profile-manager';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import { readDiaryV2 } from './diary-storage-v2';
import { readPlanTargets } from './IndividualPlan/plan-targets-bridge';
import { FOOD_DRUG_INTERACTIONS } from '../../../engines/nutrition-pharma-interactions';
import { analyzeNutrientGaps } from '../../../engines/nutrient-gap-filler.engine';
import { findFoodById } from '../../../core/nutrition-database';

/** Экспорт для Справочника: FAQ переиспользуются read-only, таб «Нутрициолог» живёт отдельно. */
export const NUTRI_ADVISOR_FAQ: { q: string; a: string; icon: string; tag: string }[] = [
  { icon: '📉', tag: 'рейтинг', q: 'Почему у продукта низкий рейтинг?',
    a: 'Рейтинг (Overall Dietary Score 1–10) зависит от: фазы (сушка/набор/ПКТ), ваших анализов крови, фармакологии и тайминга. Продукт с ок score 5.0 на массе может упасть до 2.0 на сушке из-за высокого ГИ или сахара. Нажмите на продукт — увидите ключевые факторы.' },
  { icon: '🩸', tag: 'homa-ir', q: 'Что такое HOMA-IR?',
    a: 'HOMA-IR = (глюкоза × инсулин) / 22.5. Показывает инсулинорезистентность. > 2.5 — сигнал. Если HOMA-IR повышен, алгоритм штрафует продукты с высоким ГИ/ИИ (−4.0) и даёт бонус за хром, ALA, берберин (+2.0).' },
  { icon: '🫁', tag: 'печень', q: 'Какие продукты защищают печень?',
    a: 'Брокколи (сульфорафан), яйца (холин, гепатопротекция), оливковое масло (мононенасыщенные), куркума (NF-kB), авокадо (глутатион). В v2 скоринге они получают бонус +1.5 при фазе ПКТ/мост.' },
  { icon: '💪', tag: 'тестостерон', q: 'Как повысить тестостерон едой?',
    a: 'Холестерин (яйца, говядина, сыр) — сырьё для синтеза. Цинк (устрицы, говядина), магний (шпинат, орехи), витамин D (лосось, яйца), насыщенные жиры (кокос, сливочное масло). На фазе ПКТ продукты с холестерином 50-150мг получают +2.0.' },
  { icon: '🔥', tag: 'воспаление', q: 'Как снизить CRP едой?',
    a: 'Омега-3 EPA/DHA (лосось, скумбрия, льняное масло) — +2.0 к рейтингу при CRP > 3.0. Полифенолы (ягоды, тёмный шоколад), флавоноиды (цитрусовые, лук). Избегайте AGEs (жарка, гриль) — штраф −4.0.' },
  { icon: '⚡', tag: 'энергия', q: 'Что есть до и после тренировки?',
    a: 'До: банан + овсянка (средний ГИ) для энергии. После: сывороточный протеин + быстрые углеводы (рис, декстроза) для mTOR и восполнения гликогена. Лейциновый триггер > 3000мг +1.5 к meal score.' },
  { icon: '🧬', tag: 'mTOR', q: 'Что такое лейциновый триггер?',
    a: 'Для активации mTOR и запуска синтеза белка нужно ≥3000 мг лейцина за приём. Это ~130г куриной грудки или 1.5 скупа изолята. Если меньше — бейдж «Низкий анаболизм» и подсказка сколько добавить.' },
  { icon: '💧', tag: 'электролиты', q: 'Почему важно K/Na соотношение?',
    a: 'Оптимальное K/Na > 2.0. При диуретиках и низком K <3500мг или Mg <400мг — риск судорог и аритмии. Шпинат, курага, авокадо — лучшие источники калия. При K/Na < 2.0 + E2 > 180 → штраф −2.5 к meal score.' },
];

const tags = [...new Set(NUTRI_ADVISOR_FAQ.map(f => f.tag))];

const navigateNutritionTab = (tab: string) => {
  try {
    window.dispatchEvent(new CustomEvent('he-nut-nav', { detail: { tab } }));
  } catch {}
};

export const NutriAdvisor: React.FC = () => {
  const linked = useDataLink();
  const [filterTag, setFilterTag] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const items = filterTag ? NUTRI_ADVISOR_FAQ.filter(f => f.tag === filterTag) : NUTRI_ADVISOR_FAQ;

  const insights = useMemo(() => {
    const profile = getProfile();
    const s = (profile?.settings || {}) as any;
    const weight = Number(s?.personal?.weight ?? s?.weight ?? 80) || 80;
    const sex: 'male' | 'female' = s?.personal?.sex === 'female' ? 'female' : 'male';
    const goal = String(s?.goals?.primaryGoal || s?.primaryGoal || 'maintenance');
    const labs = s?.labs?.summary || {};
    const pharmaCfg = s?.pharma || {};
    const course = Array.isArray(linked?.course) ? linked.course : [];

    const today = localIsoDate();
    const diary = readDiaryV2();
    const targets = readPlanTargets();
    const targetKcal = Number(targets?.kcal) || Math.round(weight * 32);
    const targetProt = Number(targets?.protein) || Math.round(weight * 1.8);

    const last7Dates = Array.from({ length: 7 }, (_, i) => shiftIsoDate(today, -i));
    let daysLogged = 0;
    let sumKcal = 0;
    let sumP = 0;
    let sumFiber = 0;
    const gapProducts: { foodId: string; weightGrams: number }[] = [];

    for (const d of last7Dates) {
      const meals = diary?.[d]?.meals || {};
      const dayItems: any[] = Object.values(meals).flatMap((m: any) => (Array.isArray(m) ? m : []));
      if (dayItems.length === 0) continue;
      daysLogged++;
      for (const it of dayItems) {
        sumKcal += Number(it?.kcal) || 0;
        sumP += Number(it?.p) || 0;
        const g = Number(it?.qty ?? it?.amount) || 100;
        const db = (it?.foodId || it?.id) ? findFoodById(it.foodId || it.id) : undefined;
        const fib = Number(it?.fiber) || Number(it?.micros?.fiber_g) || (db?.fiber ? (db.fiber * g) / 100 : 0);
        sumFiber += fib;
        if (d === today && db) {
          gapProducts.push({ foodId: db.id, weightGrams: g });
        }
      }
    }

    const avgKcal = daysLogged > 0 ? Math.round(sumKcal / daysLogged) : 0;
    const avgP = daysLogged > 0 ? Math.round(sumP / daysLogged) : 0;
    const avgFiber = daysLogged > 0 ? Math.round(sumFiber / daysLogged) : 0;

    // Pharma stack classes for food-drug interactions
    const activeDrugClasses: string[] = [];
    const courseText = course.map((c: any) => `${c?.class || ''} ${c?.name || ''} ${c?.type || ''}`.toLowerCase()).join(' ');
    if (pharmaCfg?.hasOralAAS || /орал|stanozolol|oxandrolone|methandienone|turinabol/.test(courseText)) activeDrugClasses.push('oral_17aa');
    if (pharmaCfg?.hasAAS || course.some((c: any) => c?.class === 'aas' || c?.type === 'ААС')) activeDrugClasses.push('testosterone');
    if (pharmaCfg?.hasGH || /hgh|соматроп|гр/.test(courseText)) activeDrugClasses.push('hgh');
    if (pharmaCfg?.hasInsulin || /инсулин/.test(courseText)) activeDrugClasses.push('insulin');
    if (/сарма|sarm|rad-140|ostarine|lgd/.test(courseText)) activeDrugClasses.push('sarm');
    if (/кломид|тамоксиф|пкт|анастроз|кабергол/.test(courseText)) activeDrugClasses.push('pct_serm', 'pct_aromatase', 'pct_dopamine');
    const interactions = activeDrugClasses.length > 0
      ? FOOD_DRUG_INTERACTIONS.filter(i => activeDrugClasses.includes(i.drugClass)).slice(0, 3)
      : [];

    const topGaps = gapProducts.length > 0
      ? analyzeNutrientGaps(gapProducts, { sex }).gaps.filter(g => g.percentCovered < 50).slice(0, 3)
      : [];

    const recs: { icon: string; title: string; body: string; ctaLabel?: string; ctaTab?: string; tone: string }[] = [];
    if (daysLogged === 0) {
      recs.push({
        icon: '📓',
        title: 'Нет записей в дневнике за последние 7 дней',
        body: 'Добавьте приёмы за сегодня — нутрициолог рассчитает фактический белок/кг, дефицит клетчатки и микронутриентов.',
        ctaLabel: 'Открыть дневник',
        ctaTab: 'diary',
        tone: '#60a5fa',
      });
    } else {
      const pPerKg = Math.round((avgP / weight) * 10) / 10;
      if (avgP < targetProt * 0.85) {
        recs.push({
          icon: '🥩',
          title: `Недобор белка: ${avgP}/${targetProt} г/сут (${pPerKg} г/кг)`,
          body: `За ${daysLogged} дн. средний белок ниже цели. Порог для удержания мышц и гипертрофии — 1.6–2.2 г/кг.`,
          ctaLabel: 'Подобрать белковые продукты',
          ctaTab: 'usefulness',
          tone: '#ef4444',
        });
      } else {
        recs.push({
          icon: '✅',
          title: `Белок в норме: ${avgP} г/сут (${pPerKg} г/кг)`,
          body: `Средняя калорийность ${avgKcal} / ${targetKcal} ккал за ${daysLogged} дн. (цель: ${goal}).`,
          tone: '#22c55e',
        });
      }
      if (avgFiber < 22) {
        recs.push({
          icon: '🌾',
          title: `Клетчатка низкая: ${avgFiber} г/сут (цель ≥25–30 г)`,
          body: 'Добавьте 200 г овощей, 40 г овсянки или 15 г чиа/льна для микробиома и контроля гликемии.',
          ctaLabel: 'План питания',
          ctaTab: 'individual',
          tone: '#f59e0b',
        });
      }
    }

    const hct = Number(labs?.HCT ?? labs?.hematocrit);
    if (Number.isFinite(hct) && hct > 50) {
      recs.push({
        icon: '🩸',
        title: `Гематокрит повышен (${hct}%)`,
        body: 'Ограничьте гемовое железо (печень, красное мясо), держите воду ≥35–40 мл/кг и добавьте омега-3.',
        ctaLabel: 'Проверить почки и белок',
        ctaTab: 'kidney',
        tone: '#ef4444',
      });
    }

    const urea = Number(labs?.UREA ?? labs?.urea);
    if (Number.isFinite(urea) && urea > 8.5) {
      recs.push({
        icon: '🫘',
        title: `Мочевина ${urea} ммоль/л (>8.3)`,
        body: 'Проверьте гидратацию и потолок переносимости белка в калькуляторе почек.',
        ctaLabel: 'Белок и почки',
        ctaTab: 'kidney',
        tone: '#f59e0b',
      });
    }

    return { recs, interactions, topGaps, daysLogged, avgKcal, avgP, weight };
  }, [linked]);

  return (
    <div className="nut-advisor" style={{ paddingBottom: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <ModernHero
        icon="🧑‍⚕️"
        title="Нутрициолог"
        subtitle="Персональные рекомендации по вашему дневнику за 7 дней, целям, анализам и фармакологии."
        stats={[
          { k: 'Дней', v: insights.daysLogged, sub: 'из 7 дн', col: '#00e68a', bg: 'rgba(0,230,138,0.08)' },
          { k: 'Ср. ккал', v: insights.avgKcal || '—', sub: 'факт', col: '#60a5fa', bg: 'rgba(96,165,250,0.08)' },
          { k: 'Белок', v: insights.avgP ? `${insights.avgP}г` : '—', sub: `${insights.weight}кг`, col: '#a78bfa', bg: 'rgba(167,139,250,0.08)' },
        ]}
      />

      {/* Персональный разбор */}
      <div style={{ ...modernCardBg, padding: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#00e68a', marginBottom: 8 }}>🎯 Персональные выводы сейчас</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {insights.recs.map((r, i) => (
            <div key={i} style={{ padding: 10, borderRadius: 12, background: `${r.tone}0d`, border: `1px solid ${r.tone}30` }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: r.tone }}>{r.icon} {r.title}</div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.82)', marginTop: 4, lineHeight: 1.45 }}>{r.body}</div>
              {r.ctaLabel && r.ctaTab && (
                <button
                  type="button"
                  onClick={() => navigateNutritionTab(r.ctaTab!)}
                  style={{
                    marginTop: 8, padding: '8px 12px', minHeight: 44, borderRadius: 10,
                    background: `${r.tone}18`, border: `1px solid ${r.tone}40`,
                    color: r.tone, fontSize: 11, fontWeight: 700, cursor: 'pointer',
                  }}
                >
                  {r.ctaLabel} →
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Дефициты микронутриентов сегодня */}
      {insights.topGaps.length > 0 && (
        <div style={{ ...modernCardBg, padding: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#06b6d4', marginBottom: 6 }}>🔬 Главные пробелы сегодня</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {insights.topGaps.map((g) => (
              <div key={g.nutrient} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 10px', borderRadius: 10, background: '#202023', fontSize: 11 }}>
                <span style={{ color: '#fff', fontWeight: 600 }}>{g.label}</span>
                <span style={{ color: '#f59e0b', fontWeight: 700 }}>{g.current}/{g.target} {g.unit} ({g.percentCovered}%)</span>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => navigateNutritionTab('usefulness')}
            style={{
              marginTop: 8, width: '100%', minHeight: 44, borderRadius: 10,
              background: 'rgba(6,182,212,0.12)', border: '1px solid rgba(6,182,212,0.3)',
              color: '#06b6d4', fontSize: 11, fontWeight: 700, cursor: 'pointer',
            }}
          >
            🎯 Подобрать продукты для закрытия пробелов →
          </button>
        </div>
      )}

      {/* Взаимодействия еды и препаратов */}
      {insights.interactions.length > 0 && (
        <div style={{ ...modernCardBg, padding: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#ef4444', marginBottom: 6 }}>💊 Еда × курс препаратов</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {insights.interactions.map((w, i) => (
              <div key={i} style={{ padding: 8, borderRadius: 10, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', fontSize: 11, color: '#fca5a5', lineHeight: 1.4 }}>
                <b>{w.foodGroup}</b>: {w.effect}. <span style={{ color: 'rgba(255,255,255,0.8)' }}>{w.recommendation}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FAQ с фильтром по тегам */}
      <div style={{ fontSize: 12, fontWeight: 700, color: '#8b5cf6' }}>🧑‍⚕️ База вопросов нутрициолога</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" key="all" onClick={() => setFilterTag(null)} style={{
          padding: '8px 12px', minHeight: 44, borderRadius: 10, fontSize: 11, fontWeight: 600, cursor: 'pointer',
          background: !filterTag ? 'rgba(139,92,246,0.16)' : '#202023',
          border: !filterTag ? '1px solid rgba(139,92,246,0.4)' : '1px solid rgba(255,255,255,0.06)',
          color: !filterTag ? '#c4b5fd' : 'rgba(255,255,255,0.75)',
        }}>🏠 Все</button>
        {tags.map(t => (
          <button type="button" key={t} onClick={() => setFilterTag(t)} style={{
            padding: '8px 12px', minHeight: 44, borderRadius: 10, fontSize: 11, fontWeight: 600, cursor: 'pointer',
            background: filterTag === t ? 'rgba(139,92,246,0.16)' : '#202023',
            border: filterTag === t ? '1px solid rgba(139,92,246,0.4)' : '1px solid rgba(255,255,255,0.06)',
            color: filterTag === t ? '#c4b5fd' : 'rgba(255,255,255,0.75)',
          }}>{t}</button>
        ))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {items.map((f, i) => {
          const isExp = expanded === f.q;
          return (
            <div key={i} style={{
              borderRadius: 12, padding: 0, overflow: 'hidden',
              background: 'rgba(24,24,27,0.6)', border: '1px solid rgba(255,255,255,0.06)',
            }}>
              <button
                type="button"
                aria-expanded={isExp}
                onClick={() => setExpanded(isExp ? null : f.q)}
                style={{
                  width: '100%', minHeight: 44, padding: '10px 12px', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 8, background: 'transparent',
                  border: 'none', textAlign: 'left',
                }}
              >
                <span style={{ fontSize: 16 }}>{f.icon}</span>
                <div style={{ flex: 1, fontSize: 12, fontWeight: 600, color: '#fff', lineHeight: 1.3 }}>{f.q}</div>
                <span style={{ fontSize: 10, color: '#8b5cf6' }}>{isExp ? '▲' : '▼'}</span>
              </button>
              {isExp && (
                <div style={{ padding: '0 12px 12px 38px', fontSize: 11, color: 'rgba(255,255,255,0.8)', lineHeight: 1.55 }}>
                  {f.a}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
