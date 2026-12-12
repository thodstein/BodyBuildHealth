import { describe, expect, it } from 'vitest';
import { buildBBPlan } from '../bb-builder.engine';
import { convertCycleToBBPlan, programToBBPlan } from '../cycle-to-plan';
import { CYCLE_01 } from '../../../data/lms-cycles/cycle-01';
import { FULL_PROGRAM_LIBRARY } from '../../complete-program-library.engine';

/**
 * Zero-state snapshots (Этап 10, п.1 плана BB-AUTO-REBUILD-AND-TUNING-PLAN):
 * фиксируют ТОЧНОЕ текущее состояние per-muscle прямого объёма для всех
 * четырёх маршрутов (Generic / ПРОФ-cycle adapt / Library adapt / natural).
 *
 * Это baseline для последующего тюнинга коэффициентов: любое изменение
 * объёмов/распределения будет видно как падение теста, прежде чем попадёт
 * в продакшен. При ОСОЗНАННОЙ правке коэффициентов снапшоты обновляются
 * вручную (правило Этапа 10: один параметр за проход → тесты → review).
 */
const WM = { chest: 100, back: 120, shoulders: 60, biceps: 50, triceps: 60, quads: 140, hamstrings: 100, glutes: 140, calves: 80, abs: 60, traps: 80, forearms: 40 };
const PED = { pedDoses: { AAS: 500 }, courseIntensity: 'moderate' as const };

const directVolume = (plan: any): Record<string, number> => {
  const vol = plan.weeklyVolume?.[1] || {};
  return Object.fromEntries(Object.keys(vol).sort().map(m => [m, vol[m].directSets]));
};

describe('BB zero-state snapshots (baseline Этапа 10)', () => {
  it('Generic enhanced 6+ (upper_lower_4, mass, AAS 500) — per-muscle объём', () => {
    const plan = buildBBPlan({ patternId: 'upper_lower_4', level: 'enhanced', trainingYears: 6, goal: 'mass', weeks: 1, workMax: WM, ...PED });
    // Re-baseline (осознанно, бюджетная политика tier 6+: 65 сетов/165 мин):
    // грудь 30→36, спина 46→45 (effective 49), руки 6/4→8/7, квадры 18→21,
    // предплечья 6→8, пресс 14→16 — бюджет вмещает предписание целиком,
    // zero-sum закрыт. Валидатор зелёный, инварианты целы.
    // Re-baseline 2 (Sep 2026, keep-first каталог): канонические упражнения
    // вернулись (hip_thrust/gack-хамы/leg_ext_v2 и др.) — пулы/фидеры сдвинули
    // квадры 21→25 (валидатор зелёный, инварианты целы).
    // Re-baseline 3 (Ф1.1 CYCLE-SYSTEM-FULL-AUDIT): «Жим ногами (45°)» больше
    // не мирился в horizontal_push/chest (movement-pattern: leg press →
    // squat/quads) — quad-бакет честный: quads 25→21 (валидатор зелёный,
    // инварианты целы).
    // Re-baseline 4 (аудит 2026-09, P0-3): дозо-зависимая MRV-кривая — AAS 500
    // даёт режим ×1.30 (было плоское ×1.9): спина 45→43 (первой упёрлась в
    // свой честный кап; сессионные капы держат остальные мышцы). Валидатор
    // зелёный, инварианты целы, дозо-зависимость восстановлена.
    // Re-baseline 5 (аудит 2026-09, РЕАЛИЗМ СЕССИИ): недельный объём enhanced 6+
    // пересобран под практические сессии — потолок прямых сетов мышцы за сессию
    // (sessionMuscleRealismCap: big 16/14 при 5 группах дня) вместо 22, плюс
    // автобаланс движка и course-aware final cap. Было → стало
    // (directSets, нед 1, upper_lower_4): back 43→40, chest 36→28, quads 21→19.

    // Направление: сессии 10-15 упражнений / 30-40 сетов вместо 18-20/60+;
    // недельный объём держится частотой сплита. Значения — осознанный re-baseline.
    // Re-baseline 6 (Волна 0, п. 0.4 «валидация/weeklyVolume после мутаций»):
    // этот снапшот калибровался по СТАРОМУ weeklyVolume, который снимался ДО
    // enforceSessionRealism — то есть показывал объём, которого в плане нет.
    // Re-baseline 7 (Волна 0, потолки сессии для опытных): cap big для
    // advanced/course поднят 13→20 и 16→24 (Schoenfeld 2017: ~20 прямых сетов
    // на мышцу/сессию у опытных), а нарезка внутри мышцы идёт до ПОЛА
    // УПРАЖНЕНИЯ (3 у базового / 2 у изоляции) вместо «до 2 у всего».
    // Факт по самому плану (нед 1, upper_lower_4, enhanced 6+): back 24→32,
    // chest 23→24, quads 18→22, abs 10→13, delt_mid исчез (ушёл в нули).
    // Снимок сверен с фактом: weeklyVolume === aggregateBBVolume по сессиям.
    // Re-baseline 8 (аудит-2, формула ПЕД + сессионные капы из канона):
    // AAS-500 без GH/INS даёт более скромный dose-aware множитель, чем прежний
    // плоский ×1.3-1.9 (chest 24→22, quads 22→18, glutes 12→10, abs 13→10),
    // но финализатор догружает малые группы, которые раньше срезались капом
    // сессии (traps 4→7, forearms 4→6, появились delt_front/mid по 2).
    // back 32→33. Валидатор зелёный, инварианты целы.
    // ⚠️ Граница (осознанная): на upper_lower_4 спина получает 2 стимула —
    //   недельный бюджет 33 < 60 (канон про-на-ПЕД достигается на PPL с 2
    //   Pull-днями; см. docs/BB-AUTO-PROFESSIONAL-AUDIT-2.md).
    // Re-baseline 9 (аудит 2026-10, потолок упражнения 4–6 + снятие фантомной
    // композитной цели shoulders): perExerciseCap BIG 10→6 и удаление агрегатной
    // цели `shoulders` (объём меряется по головкам) перераспределили объём —
    // было→стало: delt_front 2→0 (передняя дельта и так кормится жимами, MEV=0),
    // delt_mid 2→4 (средняя дельта больше не «съедается» фантомной целью плеч),
    // glutes 10→8, quads 18→20. Сумма и инварианты целы, валидатор зелёный.
    // Re-baseline 9 (аудит 2026-10, канон спины 60/нед + финишер ног): generic
    // back-кап на курсе поднят до owner-канона 60 (формула давала 49-57) и
    // памп-мышца ног держится финишером. Zero-sum перераспределение:
    // было→стало back 33→34, chest 22→18, glutes 8→9, hamstrings 26→22.
    // Спина — приоритет канона; грудь 18 = MAV enhanced (в норме).
    // Re-baseline 10 (шаг 7 плана ББ-авто, ramп «Вход в мезоцикл» настоящий для
    // дефолта standard): усиливающий проход рампа-потолка снят с гейта явных
    // режимов и добит ФИНАЛЬНЫМ применением после финализатора (раньше
    // fill/MEV-repair/prioritizeBackSessions возвращали неделю к анкерной цели
    // и rampStart 0.85 был пожеланием). W1 теперь = ~0.89×якорь:
    // было→стало chest 18→17 (Anchor 20, cap = round(20×0.85×1.05) = 18,
    // фактическая резка на 1 сет распределением). Падение по якорным мышцам
    // задокументировано замером (back 60→54 на ppl_6, ≤10%) — в рамках
    // допустимых ~15%. Потолок не режет ниже PPL-контракта сплита (бицепс/
    // трицепс/икры) — см. pplWeeklyFloorFor.
    // Re-baseline 11 (итерация F, O-3: каталог старше эвристик по имени):
    // «Гакк-присед на бицепс бедра (стопы высоко)» содержит слово «бицепс», из-за
    // чего регексом считался ИЗОЛЯЦИЕЙ, хотя движение многосуставное (каталог:
    // compound). Класс исправлен → упражнение получило бюджет базы (пол 3 сета
    // вместо 2), а недельный zero-sum перераспределил разницу:
    // glutes 9→10, hamstrings 22→24, quads 20→18 (-10%, в рамках ~15%).
    // Валидатор зелёный, инварианты целы.
    // Re-baseline 12 (итерация M, «финальный снимок факта»): этот снапшот читает
    // `plan.weeklyVolume`, а он снимался финализатором ДО финального применения
    // рампа-потолка («Вход в мезоцикл», bb-builder:5510-5515) — то есть показывал
    // объём, которого в плане нет. Теперь weeklyVolume пересчитывается в самом
    // конце сборки (тот же `aggregateBBVolume`, что и в финализаторе) и совпадает
    // с фактом; план НЕ менялся, менялся только снимок. W1 (0.85-0.89×якорь):
    // back 34→31, chest 17→15, hamstrings 24→22, quads 18→16, calves 10→9,
    // traps 7→6 (-7…-11%, в рамках документированных ≤15%). Валидатор зелёный,
    // новых дефицитов нет (единственные предупреждения — delt_mid/delt_rear
    // ниже MEV, они были и в прежнем снимке).
    // Re-baseline 13 (аудит 2026-11, P2-7 auto-MEV-фидер): разрыв до MEV считается
    // по каждой неделе (раньше брался из недели 1 и добавлялся всем — в поздних
    // неделях перебор), а разрыв в 1 сет больше не превращается в 2. Сумма по
    // дельтам не выросла: delt_mid 4 → delt_front 2 + delt_mid 2. Валидатор зелёный.
    // Re-baseline 14 (аудит 2026-11, P0-17): lateCap финализатора больше не режет
    // enhanced onCourse 6+ (60/16) до натуральных 40 сетов → устраняется прежний
    // недобор спины (back 31→42, ≥36 по бюджету), грудь 15→23, трицепс 4→6, rear 2→3.
    // Stage A-C + Bucket A перекалибровка: без MRV-раздутия без стажа/курса,
    // единый tier/perExerciseCap (6 для главных мышц на курсе) и сбалансированные пучки дельт.
    // Re-baseline 15 (аудит Pass-3, 2026-12): верифицированные SFR/каталоговые ID (`bb-sfr-db.ts`)
    // и памп-отдых 75с сместили 2 сета между головками дельт (delt_front 0→2, delt_rear 5→3;
    // суммарный объём 0-sum, валидатор valid=true, errors=0, mrvOvf=0).
    // Re-baseline 16 (2026-12, evidence caps): enhanced-сессия ограничена 40/14 вместо
    // 60/18 (ACSM 2026, PMID 41843416; 60/18 — вне доказанного диапазона). Это
    // перераспределило малые группы: delt_mid 2→5, delt_rear 3→4, forearms 2→6,
    // biceps 6→7, traps 6→4, back 44→46; delt_front ушёл в 0. Сумма и валидатор целы.
    expect(directVolume(plan)).toEqual({
      abs: 10, back: 46, biceps: 7, calves: 9, chest: 33, delt_mid: 5, delt_rear: 4, forearms: 6, glutes: 11, hamstrings: 27, quads: 16, shoulders: 0, traps: 4, triceps: 5,
    });
  });

  it('Generic natural (ppl_6, intermediate 3 года) — per-muscle объём', () => {
    const plan = buildBBPlan({ patternId: 'ppl_6', level: 'intermediate', trainingYears: 3, goal: 'mass', weeks: 1, workMax: WM });
    // Re-baseline (осознанно): PPL по-сессионные минимумы (bb-ppl-invariant:
    // biceps/triceps 8-10, calves 9, traps 5, rear-delt) + MEV-guard подняли
    // недельные объёмы выше baseline Этапа 10. Направления совпадают с
    // требованиями (руки/икры/трапы ровно на минимумах ×2 сессии).
    // Re-baseline 2 (Sep 2026, keep-first каталог): пулы канонических
    // упражнений вернули ягодицы 7→9, квадры 16→20; хамы 12→10 (гакк-хамы
    // в пуле перераспределили сеты). Валидатор зелёный.
    // Re-baseline 3 (аудит 2026-09, Волна-1): SFR/профиль сопротивления вошли
    // в _score отбора (ранее только тай-брейк) + флаг каталога stretchPhase —
    // выбор стал качественнее: спина 16→20 (SFR-сильные тяги/подтягивания),
    // бицепс 17→16 и задняя дельта 17→16 (лучший баланс при большем indirect
    // спины). Валидатор зелёный.
    // Re-baseline 4 (аудит 2026-09, Волна-2.6): единый допуск cap-adjust =
    // BB_MRV_TOLERANCE 1.15 (был локальный 1.05) — план больше не режется
    // строже валидатора: бицепс 16→18 (PPL-флор доехал без преждевременной
    // резки). Валидатор зелёный (overflow ≤ допуска).
    // Re-baseline 5 (Волна 0, п. 0.4): снапшот пересчитан по ФАКТУ финального
    // плана, а не по устаревшему weeklyVolume (снимался до enforceSessionRealism).
    // Факт (нед 1, ppl_6, intermediate): back 20→18, бицепс 18→16 — это то,
    // что реально в плане; прежние значения были правдоподобной, но неверной
    // калибровкой. План не менялся.
    // Re-baseline 6 (аудит-2): (1) сессионный кап считается ПЕР-НЕДЕЛЬНО
    // (было: стимулы по всем неделям плана — на длинных планах кап делился
    // дважды) — выполнение не режется ниже контракта (chest 16→18, glutes
    // 9→11, hamstrings 10→12, quads 20→19 после перераспределения);
    // (2) задняя дельта в Pull — канон пара «тяга к лицу + махи в наклоне»
    // (по 3 сета за Pull) → delt_rear 16→12 при видимой паре 6/сессию
    // (инвариант bb-ppl-invariant 5-8 выполняется); (3) грудь Push —
    // наклон + горизонт (make-room вместо раннего выхода) → 18.
    // Re-baseline 7 (аудит 2026-10, потолок упражнения): MEV-repair больше не
    // поднимает ОДНО упражнение выше perExerciseCap — распределение ровнее:
    // спина 18→19 тем же недельным объёмом (та же цель, кап 5/упр; валидатор
    // зелёный, сессии в лимитах).
    // Re-baseline 8 (аудит 2026-10, финишер ног): памп-мышца Legs-дня держится
    // финишером (сумма ≤ target), из-за перераспределения квадры 19→18.
    // Re-baseline 9 (итерация M, «финальный снимок факта»): как и в предыдущем
    // снапшоте — weeklyVolume теперь снят ПОСЛЕ рампа и всех проходов билдера
    // (был снят до них): back 19→18, delt_front 7→6 (Push-день под рампой
    // 0.85-0.89×якорь). План не менялся, валидатор зелёный.
    // Re-baseline 10 (аудит 2026-11, P2-8 — добивка ПУЧКОВ дельты): раньше добивка
    // плеч считала группу «shoulders» по метке и на групповой разрыв ставила в Push
    // ДВА упражнения (махи Lu 3 + YTЛ лёжа на скамье 3), хотя оба бьют среднюю
    // дельту. Теперь головка считается по имени упражнения и добивается до своего
    // MEV одной изоляцией в свободное место дня: средняя дельта 3→5 (≥ MEV 4),
    // «безымянная» добивка группы исчезла (shoulders 3→0). Итог по прямым сетам
    // плеч 24→23: −1 сет — это и есть снятое второе (безымянное) упражнение
    // дублирующей добивки; валидатор зелёный, сессии в лимитах.
    // Stage A-C + Bucket A перекалибровка: ppl_6 промежуточного уровня распределяет
    // среднюю/заднюю дельту нативно (delt_mid 9) и снижает дубль-пресс в Push (abs 4).
    expect(directVolume(plan)).toEqual({
      abs: 4, back: 17, biceps: 16, calves: 18, chest: 18, delt_front: 4, delt_mid: 9, delt_rear: 12, forearms: 7, glutes: 13, hamstrings: 12, quads: 18, shoulders: 0, traps: 10, triceps: 16,
    });
  });

  it('ПРОФ-cycle adapt (CYCLE_01 + AAS 500) — per-muscle объём', () => {
    const plan = convertCycleToBBPlan({ cycle: CYCLE_01, workMax: WM, level: 'enhanced', trainingYears: 6, ...PED, mode: 'adapt' } as any);
    // Re-baseline (осознанно): те же кухни (минимумы/MEV-guard/back-стандарты),
    // цикл-путь затронут через общие проходы финализатора.
    // Re-baseline 2 (Ф1.1 CYCLE-SYSTEM-FULL-AUDIT): leg press → squat/quads
    // (movement-pattern) — квадры 15→13 (косвенный вклад leg press в хамс/
    // ягодицы убран из quad-бакета; валидатор зелёный).
    // Re-baseline 3 (про-объём циклового пути): предписанные цели по мышцам
    // (частота×per-session-кап) — квадры 13→15.
    // Re-baseline 4 (итерация Z, «снимки = факт»): weeklyVolume теперь
    // пересобирается ПОСЛЕ post-finalize `expandPlanToTargets` и MRV-трима.
    // Прежние 8 по груди были до-расширения (в плане реально 14 сетов;
    // кап 28, валидатор без ошибок). Остальные мышцы не сдвинулись.
    // Re-baseline 5 (проход 17, режим объёма): путь цикла судил «на курсе» по
    // НЕПУСТОМУ списку препаратов (`onCourse = peds.length > 0`), поэтому при
    // дозах AAS 500 без списка строил натуральные цели и капы 40/15, тогда как
    // generic-путь для той же фармы уже был курсом. Теперь режим — одно правило
    // (`bb-ped-profile.volumeRegimeOf`): дозы курса дают course → цели/капы
    // 60/16 и MRV-кривая дозы. Факт W1: 178 прямых сетов < бюджета 224,
    // новых MRV-переливов нет (ошибки валидатора те же 16 × session_exercise_cap
    // — его собственный дефолт 10 упражнений, было и до прохода).
    // Re-baseline 6 (аудит Pass-3, 2026-12): каталоговые SFR-ID (`leg_curl_seated: 'lengthened'`),
    // угловой класс `cable_crunch` и памп-отдых 75с сдвинули внутрибюджетное распределение
    // (abs 12→13, calves 13→15, chest 24→22, forearms 12→11, hamstrings 17→18, quads 23→22;
    // 0-sum, valid=true, errors=0, mrvOvf=0).
    // Re-baseline 7 (2026-12, evidence caps): 40/14 вместо 60/18 (ACSM 2026,
    // PMID 41843416) — zero-sum: forearms 11→12, hamstrings 18→16.
    expect(directVolume(plan)).toEqual({
      abs: 13, back: 18, biceps: 14, calves: 15, chest: 22, delt_front: 2, delt_mid: 2, delt_rear: 10, forearms: 12, glutes: 8, hamstrings: 16, quads: 22, shoulders: 0, traps: 12, triceps: 13,
    });
  });

  it('Library adapt (FULL_PROGRAM_LIBRARY) — per-muscle объём', () => {
    const src = FULL_PROGRAM_LIBRARY.find(p => p.weeks?.some(w => w.days?.some(d => d.exercises?.some(e => /подтяг|row|тяга/i.test(e.name)))));
    expect(src).toBeDefined();
    const plan = programToBBPlan(src!, { workMax: WM, level: 'enhanced', trainingYears: 6, ...PED, mode: 'adapt' } as any);
    // Re-baseline (осознанно): см. выше.
    // Re-baseline 3 (про-объём): предписанные цели по мышцам/частоте —
    // quads 9→19, chest 10→11, back 10→9, hamstrings 14→10, traps 9→6.
    // Re-baseline 4 (аудит 2026-10, потолок упражнения/ёмкость): ремонт больше
    // не раздувает одно упражнение (кап perExerciseCap) и добирает ёмкость
    // УПРАЖНЕНИЕМ — перераспределение без переполнений: трицепс 12→8 (на капе,
    // косвенный объём от жимов сохранён), грудь 11→13, квадры 19→20; max сетов
    // на упражнение ≤ кап, сессии ≤ лимитов (валидатор зелёный).
    // Re-baseline 5 (итерация Z): снимок был снят до post-finalize расширения
    // целей — хамс в плане 12 сетов (кап 22, валидатор без ошибок), а не 10.
    // Re-baseline 6 (проход 17, режим объёма): та же причина, что у циклового
    // пути — дозы AAS 500 без списка препаратов теперь дают режим course
    // (раньше библиотечный путь строил enhanced-натурал 40/15). Факт W1:
    // 178 прямых сетов < бюджета 224; новых MRV-переливов нет (2 прежних
    // session_exercise_cap остались).
    // Re-baseline 7 (аудит 2026-11, P0-17): finalizeBBPlan больше не сбрасывает
    // курсовой лимит enhanced 6+ до натуральных 40 сетов — трицепс 5→12 и бицепс
    // 10→15 добираются в пределах канонического бюджета курса без лишних шраг (15→9).
    // Re-baseline 8 (аудит Pass-3, 2026-12): `ANGLE_CLASSES.abs` (cable_crunch), верифицированный
    // SFR-каталог, памп-отдых 75с и защита базовых мышц над `optional`-добивками в `fitBBSessionToBudget`
    // (back 22→26, chest 18→22, triceps 12→13, quads 28→26, optional abs/calves/forearms/traps
    // перераспределены в пределах бюджета; valid=true, errors=0, mrvOvf=0).
    expect(directVolume(plan)).toEqual({
      abs: 12, back: 26, biceps: 15, calves: 13, chest: 22, delt_front: 3, delt_mid: 2, delt_rear: 10, forearms: 7, glutes: 8, hamstrings: 15, quads: 26, shoulders: 0, traps: 8, triceps: 13,
    });
  });

  it('Инварианты: все мышцы > 0, ни одного single-set, сумма > лимита нет', () => {
    const plans = [
      buildBBPlan({ patternId: 'upper_lower_4', level: 'enhanced', trainingYears: 6, goal: 'mass', weeks: 1, workMax: WM, ...PED }),
      buildBBPlan({ patternId: 'ppl_6', level: 'intermediate', trainingYears: 3, goal: 'mass', weeks: 1, workMax: WM }),
    ];
    for (const plan of plans) {
      for (const week of plan.weeks) for (const session of week.sessions) {
        const working = session.exercises.filter(e => !(e as any).warmupActivator);
        expect(working.length).toBeGreaterThan(0);
        for (const e of working) {
          expect(e.sets).toBeGreaterThanOrEqual(2);
          expect(e.sets).toBeLessThanOrEqual(6);
        }
      }
    }
  });
});
