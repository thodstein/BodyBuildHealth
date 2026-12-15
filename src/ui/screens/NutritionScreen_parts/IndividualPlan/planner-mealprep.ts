/**
 * planner-mealprep.ts — P1-7: generateMealPrep вынесен из IndividualPlanContext.
 *
 * Чистая функция: берёт план дня/3 дня/7 дней и возвращает структуру шагов meal-prep,
 * агрегированные партии (batches) по всем дням и реалистичное время с учётом параллельной готовки.
 * Возвращает null, если исходного плана нет — parent в этом случае сначала генерирует план.
 */
import type { MealPrepStep } from "./types";
import { FOOD_DB } from "../../../../core/nutrition-database";

export interface MealPrepBatchGroup {
  key: string;
  name: string;
  totalGrams: number;
  daysCount: number;
  portions: number;
  category: string;
}

export interface MealPrepInput {
  mealPrepDays: 1 | 3 | 7;
  dayPlan: any;
  threeDayPlan: any;
  weekPlan: any;
  batchCooking?: boolean;
}

export interface MealPrepResult {
  steps: MealPrepStep[];
  totalTime: number;
  containers: number;
  parallelTimeMin?: number;
  batches?: MealPrepBatchGroup[];
}

function inferBatchCategory(item: any): string {
  if (item?.category && typeof item.category === 'string') return item.category;
  if (item?.id) {
    const dbItem = FOOD_DB.find((f) => f.id === item.id);
    if (dbItem?.category) return dbItem.category;
  }
  const x = String(item?.name || '').toLowerCase();
  if (/куриц|индейк|говядин|лосос|форел|треск|минта|тунец|кревет|стейк|фарш|печен|рыб/.test(x)) return 'protein';
  if (/яйц|творог|молок|кефир|йогурт|сыр|рикотт/.test(x)) return 'dairy';
  if (/рис|гречк|булгур|киноа|кус-кус|перловк|пшен|чечевиц|нут|овсян|паст|макар|хлеб/.test(x)) return 'grain';
  if (/огурец|помидор|брокколи|капуст|шпинат|руккол|морков|кабач|спарж|перец|зелен|салат|картоф|батат/.test(x)) return 'veg_fruit';
  if (/масл|орех|миндал|авокадо|арахис/.test(x)) return 'fat';
  if (/протеин|whey|casein|изолят|креатин/.test(x)) return 'supplement';
  return 'other';
}

function estimateGrainBoilMinutes(grains: any[], n: (s: string) => string): number {
  let maxMin = 0;
  for (const g of grains) {
    const gn = n(g.name);
    if (gn.includes('перловк') || gn.includes('нут')) maxMin = Math.max(maxMin, 40);
    else if (gn.includes('рис') || gn.includes('чечевиц') || gn.includes('пшен')) maxMin = Math.max(maxMin, 22);
    else if (gn.includes('гречк') || gn.includes('киноа')) maxMin = Math.max(maxMin, 20);
    else if (gn.includes('булгур') || gn.includes('паст') || gn.includes('макар')) maxMin = Math.max(maxMin, 12);
    else if (gn.includes('кус-кус') || gn.includes('овсян')) maxMin = Math.max(maxMin, 7);
    else maxMin = Math.max(maxMin, 20);
  }
  return maxMin || 20;
}

export function buildMealPrep(input: MealPrepInput): MealPrepResult | null {
  const src = input.mealPrepDays === 1 ? input.dayPlan : input.mealPrepDays === 3 ? input.threeDayPlan : input.weekPlan;
  if (!src) return null;
  const rawDays = input.mealPrepDays === 1 ? [src] : Array.isArray(src?.days) ? src.days : [src];
  const days = rawDays.slice(0, input.mealPrepDays);
  if (!days || days.length === 0) return null;
  const steps: MealPrepStep[] = [];
  let stepNum = 1;
  const n = (name: string) => String(name || '').toLowerCase();

  // P2-fix: null guard на m.items + полная агрегация весов/дней/порций в batches
  const batchAcc = new Map<string, {
    key: string;
    name: string;
    totalGrams: number;
    daySet: Set<number>;
    portions: number;
    category: string;
    sampleItem: any;
  }>();

  const allItems: any[] = [];
  days.forEach((d: any, dayIdx: number) => {
    const meals = Array.isArray(d?.meals) ? d.meals : [];
    meals.forEach((m: any) => {
      const items = Array.isArray(m?.items) ? m.items : [];
      items.forEach((it: any) => {
        if (!it) return;
        const itemName = String(it.name || it.id || '').trim();
        if (!itemName) return;
        allItems.push({ ...it, name: itemName, mealLabel: m.label, mealTime: m.time });

        const key = String(it.id || n(itemName)).trim();
        const rawG = Number(it.amount ?? it.grams ?? 0);
        const grams = Number.isFinite(rawG) && rawG > 0 ? rawG : 0;
        const existing = batchAcc.get(key);
        if (existing) {
          existing.totalGrams += grams;
          existing.portions += 1;
          existing.daySet.add(dayIdx);
        } else {
          batchAcc.set(key, {
            key,
            name: itemName,
            totalGrams: grams,
            daySet: new Set([dayIdx]),
            portions: 1,
            category: inferBatchCategory(it),
            sampleItem: { ...it, name: itemName },
          });
        }
      });
    });
  });

  const batches: MealPrepBatchGroup[] = Array.from(batchAcc.values())
    .map((b) => ({
      key: b.key,
      name: b.name,
      totalGrams: Math.round(b.totalGrams),
      daysCount: b.daySet.size,
      portions: b.portions,
      category: b.category,
    }))
    .sort((a, b) => b.totalGrams - a.totalGrams || b.portions - a.portions || a.name.localeCompare(b.name));

  const batchByName = new Map(batches.map((b) => [n(b.name), b]));
  const batchTag = (itemName: string): string => {
    if (input.batchCooking === false) return '';
    const b = batchByName.get(n(itemName));
    if (!b || b.totalGrams <= 0 || b.daysCount <= 1) return '';
    return ` [партия ${b.totalGrams} г / ${b.daysCount} дн.]`;
  };

  const uniqueItems = [...new Map(allItems.map((it: any) => [n(it.name), it])).values()];

  // ─── Фаза 1: Mise en place ───
  const allNames = uniqueItems.map((it: any) => n(it.name));
  const hasOven = allNames.some(x => x.includes('лосос') || x.includes('форел') || x.includes('запеч') || x.includes('стейк') || x.includes('голяш') || x.includes('минт') || x.includes('батат') || x.includes('картоф'));
  const hasPan = allNames.some(x => x.includes('куриц') || x.includes('индейк') || x.includes('говядин') || x.includes('котл') || x.includes('фарш') || x.includes('печен') || x.includes('гриб') || x.includes('шампиньон'));
  const hasBoilGrain = allNames.some(x => x.includes('рис') || x.includes('гречк') || x.includes('булгур') || x.includes('киноа') || x.includes('кус-кус') || x.includes('перловк') || x.includes('пшен') || x.includes('чечевиц') || x.includes('маш') || x.includes('нут') || x.includes('паст') || x.includes('макар') || x.includes('лапш'));
  const hasFreshVeg = allNames.some(x => x.includes('огурец') || x.includes('помидор') || x.includes('салат') || x.includes('руккол') || x.includes('шпинат') || x.includes('зелен'));
  const hasRawPrep = allNames.some(x => x.includes('брокколи') || x.includes('цветная капуст') || x.includes('морков') || x.includes('кабач') || x.includes('спарж') || x.includes('перец болгар') || x.includes('капуст') || x.includes('цукин') || x.includes('баклаж'));
  const hasCottageCheese = allNames.some(x => x.includes('творог') || x.includes('рикотт'));
  const hasBoiledEgg = allNames.some(x => x.includes('яйц') || x.includes('яич') || x.includes('омлет'));

  // 1. Mise en place — подготовка
  const miseItems: string[] = [];
  if (hasFreshVeg) miseItems.push('Овощи: вымыть, обсушить, нарезать');
  if (hasRawPrep) miseItems.push('Термообрабатываемые овощи: вымыть, нарезать кубиками/соломкой');
  if (hasPan || hasOven) miseItems.push('Мясо/рыбу: обсушить бумажными полотенцами');
  if (hasBoilGrain) miseItems.push('Крупы/бобовые: отмерить, промыть до прозрачной воды');
  if (hasCottageCheese) miseItems.push('Творог: откинуть на сито, если влажный');
  if (hasBoiledEgg) miseItems.push('Яйца: достать заранее — комнатной температуры равномернее готовятся');
  const miseDuration = miseItems.length > 0 ? 15 : 0;
  if (miseItems.length > 0) steps.push({ step: stepNum++, action: '🔪 Mise en place — подготовка ингредиентов', duration: miseDuration, items: miseItems });

  // 2. Поставить замачиваться бобовые / крупы
  const pulseItems = uniqueItems.filter((it: any) => { const x = n(it.name); return x.includes('маш') || x.includes('нут сух') || x.includes('чечевиц'); });
  const soakDuration = pulseItems.length > 0 ? 5 : 0;
  if (pulseItems.length > 0) steps.push({ step: stepNum++, action: 'Замочить бобовые в холодной воде (1:3) на 2+ ч', duration: soakDuration, items: pulseItems.map((p: any) => `${p.name}${batchTag(p.name)} — залить водой 1:3, щепотка соды`), items_standby: true });

  // 3. Поставить разогреваться духовку (параллельно с подготовкой)
  const preheatDuration = hasOven ? 3 : 0;
  if (hasOven) steps.push({ step: stepNum++, action: '🔥 Разогреть духовку до 190°C', duration: preheatDuration, items: ['Верх-низ без конвекции', 'Противень внутри для равномерного прогрева'], items_parallel: true });

  // ─── Фаза 2: Термообработка (параллельные треки) ───
  // Трек A — крупы/гарниры
  const grains = uniqueItems.filter((it: any) => { const x = n(it.name); return x.includes('рис') || x.includes('гречк') || x.includes('булгур') || x.includes('киноа') || x.includes('кус-кус') || x.includes('перловк') || x.includes('пшен') || x.includes('чечевиц') || x.includes('нут'); });
  const grainDuration = grains.length > 0 ? estimateGrainBoilMinutes(grains, n) : 0;
  if (grains.length > 0) {
    const grainSteps = grains.map((g: any) => {
      const gn = n(g.name);
      const tag = batchTag(g.name);
      if (gn.includes('гречк')) return `${g.name}${tag}: промыть, залить водой 1:2, варить 12 мин, укутать полотенцем на 10 мин`;
      if (gn.includes('киноа')) return `${g.name}${tag}: промыть, залить водой 1:2, варить 15 мин, дать постоять 5 мин под крышкой`;
      if (gn.includes('кус-кус')) return `${g.name}${tag}: залить кипятком 1:1.5, накрыть, настоять 5 мин, разрыхлить вилкой`;
      if (gn.includes('перловк')) return `${g.name}${tag}: промыть, залить водой 1:3, варить 40 мин, слить лишнее`;
      if (gn.includes('булгур')) return `${g.name}${tag}: залить кипятком 1:1.5, накрыть, настоять 12 мин`;
      if (gn.includes('нут')) return `${g.name}${tag}: отварить 40-50 мин (если сухой) или прогреть 5 мин (консервированный)`;
      if (gn.includes('чечевиц')) return `${g.name}${tag}: промыть, залить водой 1:2.5, варить 15-20 мин до мягкости, не переваривать`;
      if (gn.includes('овсянк') || gn.includes('овсян')) return `${g.name}${tag}: залить молоком/водой 1:3, варить 5 мин помешивая, снять с огня, накрыть на 2 мин`;
      return `${g.name}${tag}: варить согласно инструкции на упаковке, промыть, заправить маслом`;
    });
    steps.push({ step: stepNum++, action: '🍚 Гарниры: крупы и бобовые', duration: grainDuration, items: grainSteps, items_can_boil_simultaneously: true });
  }

  // Трек B — мясо/рыба (параллельно)
  const meats = uniqueItems.filter((it: any) => { const x = n(it.name); return x.includes('куриц') || x.includes('индейк') || x.includes('говядин') || x.includes('лосос') || x.includes('форел') || x.includes('треск') || x.includes('минт') || x.includes('хека') || x.includes('телят') || x.includes('язык') || x.includes('печен') || x.includes('сердц'); });
  const meatDuration = meats.length > 0 ? 25 : 0;
  if (meats.length > 0) {
    const meatSteps = meats.map((m: any) => {
      const mn = n(m.name);
      const tag = batchTag(m.name);
      if (mn.includes('лосос') || mn.includes('форел')) return `${m.name}${tag}: обсушить, сбрызнуть лимоном+маслом, 4 мин на стороне на сильном огне (кожа хрустящая) или запечь 15 мин при 190°C`;
      if (mn.includes('стейк') || mn.includes('говядин') && !mn.includes('фарш') && !mn.includes('печен')) return `${m.name}${tag}: достать за 30 мин до готовки (комнатная темп.), промокнуть, соль+перец — на раскалённую сковороду, 4 мин сторона medium rare, 6 мин — medium, отдохнуть 5 мин под фольгой`;
      if (mn.includes('куриц') || mn.includes('индейк')) return `${m.name}${tag}: нарезать кубиками 2-3 см, обжарить партиями по 4 мин до золотистой корочки, не перегружать сковороду`;
      if (mn.includes('печен')) return `${m.name}${tag}: промыть, удалить протоки, обжарить с луком 5 мин на сильном огне, затем 3 мин под крышкой на среднем`;
      if (mn.includes('фарш')) return `${m.name}${tag}: обжарить на сильном огне, разбивая лопаткой, 6 мин до выпаривания жидкости, затем добавить лук/специи`;
      return `${m.name}${tag}: нарезать поперёк волокон, обжарить партиями по 3-4 мин`;
    });
    steps.push({ step: stepNum++, action: '🥩 Белковая часть: мясо/рыба', duration: meatDuration, items: meatSteps, items_parallel: grains.length > 0 });
  }

  // Трек C — овощи, требующие термообработки
  const hotVeg = uniqueItems.filter((it: any) => { const x = n(it.name); return x.includes('брокколи') || x.includes('цветная капуст') || x.includes('брюссель') || x.includes('спарж') || x.includes('фасол стручк'); });
  const hotVegDuration = hotVeg.length > 0 ? 8 : 0;
  if (hotVeg.length > 0) steps.push({ step: stepNum++, action: '🥦 Овощи: бланшировать', duration: hotVegDuration, items: hotVeg.map((v: any) => `${v.name}${batchTag(v.name)}: бланшировать в подсоленном кипятке 2-3 мин, затем в ледяную воду (сохранить цвет и текстуру)`), items_parallel: grains.length > 0 || meats.length > 0 });

  // Запечённые овощи/корнеплоды (активная нарезка 8 мин, запекание 25-30 мин в духовке параллельно)
  const rootVeg = uniqueItems.filter((it: any) => { const x = n(it.name); return (x.includes('батат') || x.includes('картоф') || x.includes('морков') || x.includes('тыкв') || x.includes('свёкл') || x.includes('кабач') || x.includes('баклаж')) && !x.includes('пюре'); });
  const rootVegDuration = rootVeg.length > 0 ? 8 : 0;
  if (rootVeg.length > 0) steps.push({ step: stepNum++, action: '🌿 Корнеплоды: нарезать и запечь', duration: rootVegDuration, items: rootVeg.map((v: any) => `${v.name}${batchTag(v.name)}: нарезать кубиками/дольками 2см, сбрызнуть маслом, соль+розмарин, запечь 25-30 мин при 200°C`), items_parallel: true });

  // Трек D — соусы/заправки
  const hasSauce = allNames.some(x => x.includes('соус') || x.includes('песто') || x.includes('сметан') || x.includes('сливк') || x.includes('йогурт греч') || x.includes('заправк') || x.includes('томат паст'));
  const sauceDuration = hasSauce ? 6 : 0;
  if (hasSauce) steps.push({ step: stepNum++, action: '🧂 Соусы и заправки', duration: sauceDuration, items: ['Готовить с вечера — вкус раскрывается за 8-12 ч в холодильнике', 'Сметанные/йогуртовые — хранить отдельно, смешивать перед подачей', 'Томатные — тушить 10 мин минимум для раскрытия ликопина'], items_parallel: grains.length > 0 || meats.length > 0 || rootVeg.length > 0 });

  // ─── Фаза 3: Сборка ───
  const freshVegItems = uniqueItems.filter((it: any) => { const x = n(it.name); return x.includes('огурец') || x.includes('помидор') || x.includes('салат') || x.includes('руккол') || x.includes('зелен'); });
  const freshVegDuration = freshVegItems.length > 0 ? 8 : 0;
  if (freshVegItems.length > 0) steps.push({ step: stepNum++, action: '🥗 Свежие овощи и зелень', duration: freshVegDuration, items: freshVegItems.map((v: any) => `${v.name}${batchTag(v.name)}: нарезать непосредственно перед сборкой, не хранить в нарезке дольше 24ч`) });

  // ─── Фаза 4: Охлаждение и фасовка ───
  const mealCount = days[0]?.meals?.length || 4;
  steps.push({ step: stepNum++, action: '🧊 Охладить до комнатной температуры (20 мин, не убирать горячее в холодильник!)', duration: 1, items: ['Разложить на решётке/разделочной доске', 'Накрыть чистым полотенцем'] });
  steps.push({ step: stepNum++, action: '📦 Разложить по контейнерам', duration: 15, items: [
    `${mealCount} приёмов × ${input.mealPrepDays} дн = ${mealCount * input.mealPrepDays} контейнеров`,
    'Плотно утрамбовать — меньше воздуха = дольше свежесть',
    'Соус/заправку — в отдельный мини-контейнер',
    'Зелень и авокадо — добавлять утром перед едой',
  ] });
  steps.push({ step: stepNum++, action: '🏷️ Маркировка и хранение', duration: 5, items: [
    `Каждый контейнер: день+приём (например: «ПН обед»)`,
    'Холодильник +2...+4°C — срок хранения 72ч (3 суток)',
    'Морозилка -18°C — срок хранения до 3 мес',
    'Разморозка: в холодильнике 12ч, не в микроволновке',
  ] });

  // ─── Фаза 5: Инструкции по разогреву ───
  steps.push({ step: stepNum++, action: '♨️ Разогрев перед едой', duration: 2, items: [
    '🍚 Крупы: в микроволновке 2 мин с крышкой + 1 ст.л. воды',
    '🥩 Мясо/рыба: на сковороде 3 мин с каплей воды под крышкой (не микроволновка — сушит)',
    '🥦 Овощи: на пару 2 мин или микроволновка 1.5 мин',
    '❌ Не разогревать повторно — только разовая порция',
  ] });

  // Реалистичное wall-clock время с учётом перекрытия параллельных шагов
  const phase1WallMin = miseDuration + soakDuration + (miseDuration > 0 ? 0 : preheatDuration);
  const rootVegBakeMin = rootVeg.length > 0 ? 25 : 0;
  const thermalDurations = [grainDuration, meatDuration, hotVegDuration, rootVegDuration, sauceDuration];
  const phase2Linear = thermalDurations.reduce((s, d) => s + d, 0);
  const maxThermalWall = Math.max(grainDuration, meatDuration, rootVegBakeMin, hotVegDuration, sauceDuration, 0);
  let phase2WallMin = phase2Linear;
  const activeTracksCount = thermalDurations.filter((d) => d > 0).length;
  if (activeTracksCount >= 2) {
    // Одновременная варка/жарка/духовка: базовый длинный трек + ~25% времени переключений на остальные треки
    const overlapOverhead = Math.round(Math.max(0, phase2Linear - Math.max(grainDuration, meatDuration, hotVegDuration, rootVegDuration, sauceDuration)) * 0.25);
    phase2WallMin = Math.min(phase2Linear, Math.max(maxThermalWall, Math.max(grainDuration, meatDuration) + overlapOverhead));
  }
  const phase3And4WallMin = freshVegDuration + 1 + 15 + 5 + 2;
  const parallelTimeMin = Math.max(1, Math.round(phase1WallMin + phase2WallMin + phase3And4WallMin));

  return {
    steps,
    totalTime: parallelTimeMin,
    parallelTimeMin,
    containers: mealCount * input.mealPrepDays,
    batches,
  };
}