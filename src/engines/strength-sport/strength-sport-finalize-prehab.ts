/**
 * strength-sport-finalize-prehab.ts — prehab/кондиция-инъекции финализатора.
 * Мутируют неделю (`wk`) в том же порядке, что и прежний монолит, и возвращают
 * новые предупреждения (без прямой записи в общий массив warnings).
 */

import { recomputeWeekTotals } from './strength-sport-aggregates';
import { getExerciseMeta } from './strength-sport-pool.engine';

export interface FinalizePrehabContext {
  lim: { maxSets: number; maxExercises: number; perExerciseCap: number };
  faithfulCycle: boolean;
  mode?: string;
  hasSpecEquip: boolean;
  hasDumbbellEquip: boolean;
  bodyweight?: number;
  canInjectFinalize: (id: string) => boolean;
  canInjectFinalizeSafeOnly: (id: string) => boolean;
  hasOutsideMetrics: boolean;
  gripSets: number;
  axialSets: number;
  carryMeters: number;
  stoneLifts: number;
  existingWarnings: string[];
}

// Grip prehab auto — резка accessory как combat face_pull, без maxSets блока.
// Волна 17 (ревью): без спецснарядов не инжектим plate_pinch (вес 5) / вис — хват-сеты
// приходят только из спец-ивентов; при отсутствии снарядов авто-инъекция не честна.
export function applyGripPrehab(wk: any, ctx: FinalizePrehabContext): string[] {
  const out: string[] = [];
  if (
    !ctx.faithfulCycle &&
    ctx.hasSpecEquip &&
    ctx.gripSets > 12 &&
    ctx.mode === 'strongman' &&
    ctx.canInjectFinalize('plate_pinch') &&
    ctx.canInjectFinalize('dead_hang')
  ) {
    const hasGripPrehab = wk.sessions.some((s: any) =>
      s.exercises.some(
        (e: any) => e.id.includes('wrist') || e.id.includes('hang') || e.id.includes('pinch') || e.id.includes('plank'),
      ),
    );
    if (!hasGripPrehab) {
      out.push(`Нед ${wk.week}: хват ${ctx.gripSets} сетов — добавлен prehab plate_pinch 2×15 + dead_hang 2×30с.`);
      let target = [...wk.sessions].sort(
        (a: any, b: any) =>
          a.exercises.reduce((x: number, e: any) => x + e.sets, 0) -
          b.exercises.reduce((x: number, e: any) => x + e.sets, 0),
      )[0];
      if (target) {
        // освобождаем место под 4 сета как combat: режем accessory с конца
        let curSets = wk.sessions.reduce(
          (a: number, s: any) => a + s.exercises.reduce((x: number, e: any) => x + e.sets, 0),
          0,
        );
        while (curSets + 4 > ctx.lim.maxSets) {
          let cut = false;
          for (let si = wk.sessions.length - 1; si >= 0 && curSets + 4 > ctx.lim.maxSets; si--) {
            const sess = wk.sessions[si];
            for (let ei = sess.exercises.length - 1; ei >= 0 && curSets + 4 > ctx.lim.maxSets; ei--) {
              const ex = sess.exercises[ei];
              if (ex.role === 'accessory' && ex.sets > 2) {
                ex.sets -= 1;
                ex.workSets = ex.workSets.slice(0, ex.sets);
                curSets -= 1;
                cut = true;
              }
            }
          }
          if (!cut) break;
        }
        while (target.exercises.length + 2 > ctx.lim.maxExercises) {
          let idx = -1;
          for (let i = target.exercises.length - 1; i >= 0; i--)
            if ((target.exercises[i] as any).role === 'accessory') {
              idx = i;
              break;
            }
          if (idx >= 0) target.exercises.splice(idx, 1);
          else target.exercises.pop();
        }
        const injectGrip = (id: string, name: string, reps: string, weight: number) =>
          ({
            id,
            name,
            group: 'arms',
            pattern: 'carry',
            role: 'accessory' as const,
            character: 'памп' as const,
            sets: 2,
            reps,
            rir: 2,
            weight,
            workSets: [
              { reps: 15, rir: 2, weight, pct: 60, tempo: '2-0-1-0', restSeconds: 60 },
              { reps: 15, rir: 2, weight, pct: 60, tempo: '2-0-1-0', restSeconds: 60 },
            ],
            tempo: '2-0-1-0',
            restSeconds: 60,
            isCompetitionLift: false,
            comment: 'Prehab хват (auto)',
          }) as any;
        target.exercises.push(injectGrip('plate_pinch', 'Щипковый хват блинов', '15', 5));
        target.exercises.push({
          id: 'dead_hang',
          name: 'Вис на турнике',
          group: 'back',
          pattern: 'carry',
          role: 'accessory',
          character: 'памп',
          sets: 2,
          reps: '30с',
          rir: 2,
          weight: 0,
          workSets: [
            { reps: 1, rir: 2, weight: 0, pct: 50, tempo: '1-0-1-0', restSeconds: 60 } as any,
            { reps: 1, rir: 2, weight: 0, pct: 50, tempo: '1-0-1-0', restSeconds: 60 } as any,
          ],
          tempo: '1-0-1-0',
          restSeconds: 60,
          isCompetitionLift: false,
          comment: 'Prehab хват вис',
        } as any);
        recomputeWeekTotals(wk);
      }
    }
  }
  return out;
}

// Core prehab 45с plank auto при axial 12
export function applyCorePrehab(wk: any, ctx: FinalizePrehabContext): string[] {
  if (
    !ctx.faithfulCycle &&
    ctx.axialSets >= 12 &&
    (ctx.carryMeters > 300 || ctx.stoneLifts > 18) &&
    ctx.mode === 'strongman' &&
    ctx.canInjectFinalize('plank')
  ) {
    const hasCore = wk.sessions.some((s: any) =>
      s.exercises.some(
        (e: any) =>
          e.id.includes('plank') || e.id.includes('deadbug') || e.id.includes('ab_') || e.id.includes('side_plank'),
      ),
    );
    if (!hasCore) {
      let targetCore = [...wk.sessions].sort(
        (a: any, b: any) =>
          a.exercises.reduce((x: number, e: any) => x + e.sets, 0) -
          b.exercises.reduce((x: number, e: any) => x + e.sets, 0),
      )[0];
      if (targetCore) {
        let curSetsC = wk.sessions.reduce(
          (a: number, s: any) => a + s.exercises.reduce((x: number, e: any) => x + e.sets, 0),
          0,
        );
        while (curSetsC + 2 > ctx.lim.maxSets) {
          let cut = false;
          for (let si = wk.sessions.length - 1; si >= 0 && curSetsC + 2 > ctx.lim.maxSets; si--) {
            const sess = wk.sessions[si];
            for (let ei = sess.exercises.length - 1; ei >= 0 && curSetsC + 2 > ctx.lim.maxSets; ei--) {
              const ex = sess.exercises[ei];
              if ((ex as any).role === 'accessory' && ex.sets > 2) {
                ex.sets -= 1;
                ex.workSets = ex.workSets.slice(0, ex.sets);
                curSetsC -= 1;
                cut = true;
              }
            }
          }
          if (!cut) break;
        }
        while (targetCore.exercises.length + 1 > ctx.lim.maxExercises) {
          let idx = -1;
          for (let i = targetCore.exercises.length - 1; i >= 0; i--)
            if ((targetCore.exercises[i] as any).role === 'accessory') {
              idx = i;
              break;
            }
          if (idx >= 0) targetCore.exercises.splice(idx, 1);
          else targetCore.exercises.pop();
        }
        targetCore.exercises.push({
          id: 'plank',
          name: 'Планка',
          group: 'core',
          pattern: 'carry',
          role: 'accessory',
          character: 'памп',
          sets: 2,
          reps: '45с',
          rir: 2,
          weight: 0,
          workSets: [
            { reps: 1, rir: 2, weight: 0, pct: 50, tempo: '1-0-1-0', restSeconds: 45 } as any,
            { reps: 1, rir: 2, weight: 0, pct: 50, tempo: '1-0-1-0', restSeconds: 45 } as any,
          ],
          tempo: '1-0-1-0',
          restSeconds: 45,
          isCompetitionLift: false,
          comment: 'Prehab кор (axial) 45с',
        } as any);
        recomputeWeekTotals(wk);
      }
    }
  }
  return [];
}

export function applyBicepsPrehab(wk: any, ctx: FinalizePrehabContext): string[] {
  const out: string[] = [];
  if (!(typeof ctx.bodyweight === 'number' && ctx.bodyweight > 0)) return out;
  const hasBicepsRisk = wk.sessions.some((s: any) =>
    s.exercises.some((e: any) =>
      ['atlas_stone_load', 'atlas_stone_over_bar', 'natural_stone_shoulder', 'tire_flip'].includes(e.id),
    ),
  );
  if (!ctx.faithfulCycle && hasBicepsRisk) {
    // P1-честность: строка теперь только если prehab РЕАЛЬНО добавлен
    // (раньше «добавлен hammer curl» печаталась всегда, даже когда hammer
    // уже был в плане и инъекции не происходило).
    const hasHammer = wk.sessions.some((s: any) =>
      s.exercises.some((e: any) => e.id.includes('hammer') || e.id.includes('bicep') || e.id.includes('curl')),
    );
    if (!hasHammer) {
      if (!ctx.hasDumbbellEquip) {
        // В строгом barbell-only наборе гантелей нет: захардкоженный hammer
        // 12 кг не инжектим и accessory под него не режем — только честная строка.
        out.push(
          `Нед ${wk.week}: 🦾 бицепс риск (камень/покрышка) — prehab hammer curl пропущен: нет гантелей; добавьте альтернативу вручную.`,
        );
      } else if (!ctx.canInjectFinalizeSafeOnly('hammer_curl')) {
        out.push(
          `Нед ${wk.week}: 🦾 бицепс риск (камень/покрышка) — prehab hammer curl пропущен: упражнение исключено/ограничено профилем.`,
        );
      } else {
        let targetBi = [...wk.sessions].sort(
          (a: any, b: any) =>
            a.exercises.reduce((x: number, e: any) => x + e.sets, 0) -
            b.exercises.reduce((x: number, e: any) => x + e.sets, 0),
        )[0];
        let injected = false;
        if (targetBi) {
          let curBi = wk.sessions.reduce(
            (a: number, s: any) => a + s.exercises.reduce((x: number, e: any) => x + e.sets, 0),
            0,
          );
          while (curBi + 2 > ctx.lim.maxSets) {
            let cut = false;
            for (let si = wk.sessions.length - 1; si >= 0 && curBi + 2 > ctx.lim.maxSets; si--) {
              const sess = wk.sessions[si];
              for (let ei = sess.exercises.length - 1; ei >= 0 && curBi + 2 > ctx.lim.maxSets; ei--) {
                const ex = sess.exercises[ei];
                if ((ex as any).role === 'accessory' && ex.sets > 2) {
                  ex.sets -= 1;
                  ex.workSets = ex.workSets.slice(0, ex.sets);
                  curBi -= 1;
                  cut = true;
                }
              }
            }
            if (!cut) break;
          }
          while (targetBi.exercises.length + 1 > ctx.lim.maxExercises) {
            let idx = -1;
            for (let i = targetBi.exercises.length - 1; i >= 0; i--)
              if ((targetBi.exercises[i] as any).role === 'accessory') {
                idx = i;
                break;
              }
            if (idx >= 0) targetBi.exercises.splice(idx, 1);
            else targetBi.exercises.pop();
          }
          if (targetBi.exercises.length + 1 <= ctx.lim.maxExercises) {
            targetBi.exercises.push({
              id: 'hammer_curl',
              name: getExerciseMeta('hammer_curl')?.name || 'Молотки (нейтральный хват)',
              group: 'arms',
              pattern: 'carry',
              role: 'accessory',
              character: 'памп',
              sets: 2,
              reps: '12',
              rir: 2,
              weight: 12,
              workSets: [
                { reps: 12, rir: 2, weight: 12, pct: 60, tempo: '2-0-1-0', restSeconds: 60 } as any,
                { reps: 12, rir: 2, weight: 12, pct: 60, tempo: '2-0-1-0', restSeconds: 60 } as any,
              ],
              tempo: '2-0-1-0',
              restSeconds: 60,
              isCompetitionLift: false,
              comment: 'Biceps prehab hammer 2×12',
            } as any);
            recomputeWeekTotals(wk);
            injected = true;
          }
        }
        out.push(
          injected
            ? `Нед ${wk.week}: 🦾 бицепс риск (камень/покрышка) — добавлен hammer curl 2×12, без супинации, lap 2с.`
            : `Нед ${wk.week}: 🦾 бицепс риск (камень/покрышка) — hammer curl не влез в лимиты сессии; добавьте вручную 2×12 без супинации.`,
        );
      }
    }
  }
  return out;
}

// QL mandate pro: если йок/фермер heavy — suitcase carry + side plank auto-inject.
// Без спецснарядов ветку пропускаем: инъекция — это sandbag_carry с весом 32,
// которого в зале без спецоборудования нет.
export function applyQlMandate(wk: any, ctx: FinalizePrehabContext): string[] {
  const out: string[] = [];
  if (
    !ctx.faithfulCycle &&
    ctx.hasSpecEquip &&
    ctx.mode === 'strongman' &&
    (ctx.carryMeters > 200 || ctx.axialSets >= 10) &&
    ctx.canInjectFinalize('sandbag_carry')
  ) {
    const hasQl = wk.sessions.some((s: any) =>
      s.exercises.some(
        (e: any) =>
          e.id.includes('suitcase') ||
          e.id.includes('side_plank') ||
          e.id.includes('plank_side') ||
          e.id.includes('sandbag_carry'),
      ),
    );
    if (!hasQl) {
      // auto-inject suitcase carry как accessory (если бюджет позволяет).
      // P1-честность: раньше подпись обещала «suitcase + side plank», а
      // в план уезжал только suitcase — side plank не добавлялся никогда.
      // Теперь подпись = факту (что реально вставилось), а side plank —
      // рекомендация без фантома.
      let targetQl = [...wk.sessions].sort(
        (a: any, b: any) =>
          a.exercises.reduce((x: number, e: any) => x + e.sets, 0) -
          b.exercises.reduce((x: number, e: any) => x + e.sets, 0),
      )[0];
      let injected = false;
      if (targetQl) {
        let curQl = wk.sessions.reduce(
          (a: number, s: any) => a + s.exercises.reduce((x: number, e: any) => x + e.sets, 0),
          0,
        );
        while (curQl + 2 > ctx.lim.maxSets) {
          let cut = false;
          for (let si = wk.sessions.length - 1; si >= 0 && curQl + 2 > ctx.lim.maxSets; si--) {
            const sess = wk.sessions[si];
            for (let ei = sess.exercises.length - 1; ei >= 0 && curQl + 2 > ctx.lim.maxSets; ei--) {
              const ex = sess.exercises[ei];
              if ((ex as any).role === 'accessory' && ex.sets > 2) {
                ex.sets -= 1;
                ex.workSets = ex.workSets.slice(0, ex.sets);
                curQl -= 1;
                cut = true;
              }
            }
          }
          if (!cut) break;
        }
        while (targetQl.exercises.length + 1 > ctx.lim.maxExercises) {
          let idx = -1;
          for (let i = targetQl.exercises.length - 1; i >= 0; i--)
            if ((targetQl.exercises[i] as any).role === 'accessory') {
              idx = i;
              break;
            }
          if (idx >= 0) targetQl.exercises.splice(idx, 1);
          else targetQl.exercises.pop();
        }
        if (targetQl.exercises.length + 1 <= ctx.lim.maxExercises) {
          targetQl.exercises.push({
            id: 'sandbag_carry',
            name: getExerciseMeta('sandbag_carry')?.name || 'Перенос мешка',
            group: 'back',
            pattern: 'carry',
            role: 'accessory',
            character: 'памп',
            sets: 2,
            reps: '2×20м',
            rir: 2,
            weight: 32,
            workSets: [
              { reps: 1, rir: 2, weight: 32, pct: 60, tempo: '1-0-1-0', restSeconds: 60, distanceM: 20 } as any,
              { reps: 1, rir: 2, weight: 32, pct: 60, tempo: '1-0-1-0', restSeconds: 60, distanceM: 20 } as any,
            ],
            tempo: '1-0-1-0',
            restSeconds: 60,
            isCompetitionLift: false,
            comment: 'QL prehab: перенос мешка одной рукой 2×20м; id sandbag_carry; 32 кг — дефолт инъекции, не % ПМ',
          } as any);
          recomputeWeekTotals(wk);
          injected = true;
        }
      }
      if (wk.week % 2 === 1) {
        out.push(
          injected
            ? `Нед ${wk.week}: QL — вставлен перенос мешка (id sandbag_carry, одной рукой) 2×20м, 32 кг — дефолт инъекции, не % ПМ (McGill yoke QL compensation) + совет: side plank 2×30с.`
            : `Нед ${wk.week}: QL — перенос мешка (id sandbag_carry) не влез в лимиты сессии; совет: side plank 2×30с + перенос мешка 2×20м вручную.`,
        );
      }
    }
  }
  return out;
}

// Conditioning PRO: стронг 1-2/нед вне зала кондиция — рекомендация всегда,
// реальная инъекция — ТОЛЬКО если билдер не сделал отдельный cond_day
// (иначе кондиция дублировалась: и cond_day, и элемент внутри сессии).
export function applyConditioningPro(wk: any, ctx: FinalizePrehabContext): string[] {
  const out: string[] = [];
  if (!ctx.faithfulCycle && ctx.mode === 'strongman' && !ctx.hasOutsideMetrics) {
    const condNote = `Кондиция: ${['alactic 8×10с/50с', 'lactic 5×60с/90с', 'aerobic Zone2 30′'][wk.week % 3]} — по фазе`;
    if (wk.week === 1 && !ctx.existingWarnings.some((w) => w.includes('Кондиция'))) out.push(condNote);
    const hasCondDay = wk.sessions.some((s: any) => s.sessionTag === 'cond_day');
    // Инъекция саней/покрышки — только при спецснарядах. Без них честнее не
    // вставлять спец-упражнение с захардкоженным весом 40 кг: кондиция уже
    // дана рекомендацией condNote выше (и отдельным cond_day, если builder его
    // создал с bodyweight-фолбэком box_jump).
    if (ctx.hasSpecEquip && wk.week % 2 === 0 && !hasCondDay) {
      const hasCond = wk.sessions.some((s: any) =>
        s.exercises.some((e: any) => e.id.includes('sled') || e.id.includes('tire') || e.id.includes('sprint')),
      );
      if (!hasCond && (wk.totalSets || 0) + 2 <= ctx.lim.maxSets) {
        const condId = wk.week % 4 === 0 ? 'sled_push_sprint' : wk.week % 4 === 2 ? 'tire_flip' : 'sled_drag';
        const condName = getExerciseMeta(condId)?.name || condId;
        if (!ctx.canInjectFinalize(condId)) {
          out.push(
            `Нед ${wk.week}: кондиция ${condNote.split(':')[1]?.trim()} — ${condName} пропущен: ограничение профиля`,
          );
        } else {
          const target = [...wk.sessions].sort(
            (a: any, b: any) =>
              a.exercises.reduce((x: number, e: any) => x + e.sets, 0) -
              b.exercises.reduce((x: number, e: any) => x + e.sets, 0),
          )[0];
          if (target && target.exercises.length + 1 <= ctx.lim.maxExercises) {
            target.exercises.push({
              id: condId,
              name: condName,
              group: 'legs',
              pattern: 'carry',
              role: 'accessory' as const,
              character: 'памп' as const,
              sets: 2,
              reps: condId === 'tire_flip' ? '3' : '20м',
              rir: 2,
              weight: condId === 'tire_flip' ? 0 : 40,
              workSets: [
                {
                  reps: condId === 'tire_flip' ? 3 : 1,
                  rir: 2,
                  weight: condId === 'tire_flip' ? 0 : 40,
                  pct: 60,
                  tempo: '1-0-1-0',
                  restSeconds: 60,
                  distanceM: condId === 'tire_flip' ? 0 : 20,
                } as any,
                {
                  reps: condId === 'tire_flip' ? 3 : 1,
                  rir: 2,
                  weight: condId === 'tire_flip' ? 0 : 40,
                  pct: 60,
                  tempo: '1-0-1-0',
                  restSeconds: 60,
                  distanceM: condId === 'tire_flip' ? 0 : 20,
                } as any,
              ],
              tempo: '1-0-1-0',
              restSeconds: 60,
              isCompetitionLift: false,
              comment: `Кондиция ${condNote.split(':')[1]?.trim().slice(0, 20)} (auto)`,
            } as any);
            recomputeWeekTotals(wk);
            out.push(`Нед ${wk.week}: кондиция ${condNote.split(':')[1]?.trim()} — добавлен ${condName} 2× (auto)`);
          } else {
            out.push(`Нед ${wk.week}: кондиция ${condNote.split(':')[1]?.trim()} — не влез в лимиты сессии`);
          }
        }
      }
    }
  }
  return out;
}
