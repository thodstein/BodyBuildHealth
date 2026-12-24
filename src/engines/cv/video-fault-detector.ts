/**
 * video-fault-detector.ts — автоматический детектор технических ошибок и оценка 0–100.
 *
 * Возвращает список конкретных ошибок с точным временем `atT`, измеренным значением,
 * нормой, корректирующим упражнением и индексами суставов BlazePose (`highlightJoints`),
 * которые плеер подсвечивает красным прямо на скелете.
 */
import type { Lift } from '../lms/weakpoint-pl';
import type { AnalyzedVideoFrame, PoseMetrics } from './pose-engine';

export type FaultSeverity = 'crit' | 'warn' | 'info' | 'ok';

export interface TechnicalFault {
  id: string;
  title: string;
  detail: string;
  drill: string;
  severity: FaultSeverity;
  atT: number | null;
  measured: string;
  norm: string;
  highlightJoints: number[];
}

export interface TechnicalScorecard {
  score: number;
  grade: 'PRO' | 'GOOD' | 'WARN' | 'FIX';
  summary: string;
  faults: TechnicalFault[];
  positives: string[];
}

function activePair(
  frame: AnalyzedVideoFrame,
  leftIdx: number,
  rightIdx: number,
): { x: number; y: number; visibility?: number } | null {
  const l = frame.landmarks[leftIdx];
  const r = frame.landmarks[rightIdx];
  if (frame.activeSide === 'right' && r) return r;
  if (frame.activeSide === 'left' && l) return l;
  if (l && r) {
    return { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, visibility: Math.min(l.visibility ?? 1, r.visibility ?? 1) };
  }
  return l || r || null;
}

function deepestFrameOf(frames: AnalyzedVideoFrame[]): AnalyzedVideoFrame | null {
  const withKnee = frames.filter((f) => f.kneeDeg != null);
  if (!withKnee.length) return null;
  return withKnee.reduce((best, cur) => (cur.kneeDeg! < best.kneeDeg! ? cur : best), withKnee[0]);
}

export function analyzeTechnicalFaults(metrics: PoseMetrics, lift: Lift): TechnicalScorecard {
  const frames = metrics.frames ?? [];
  const reps = metrics.reps ?? [];
  const faults: TechnicalFault[] = [];
  const positives: string[] = [];
  const liftKey = lift as string;

  const isSquat = liftKey === 'squat' || liftKey === 'front_squat';
  const isBench = liftKey === 'bench' || liftKey === 'incline_press';
  const isDeadlift = liftKey === 'deadlift' || liftKey === 'sumo';
  const isWl = liftKey === 'snatch' || liftKey === 'clean' || liftKey === 'jerk';

  // ── ПРИСЕД ──
  if (isSquat) {
    const deepFrame = deepestFrameOf(frames);
    let belowParallel: boolean | null = null;
    if (deepFrame && deepFrame.landmarks?.length >= 27) {
      const hip = activePair(deepFrame, 23, 24);
      const knee = activePair(deepFrame, 25, 26);
      if (hip && knee) {
        // В экранных координатах Y растёт вниз: hip.y >= knee.y значит таз на уровне или ниже колена.
        belowParallel = hip.y >= knee.y - 0.015;
      }
    }
    const kneeMin = metrics.kneeMinDeg;
    if (belowParallel === false || (kneeMin != null && kneeMin > 108)) {
      faults.push({
        id: 'squat_shallow_depth',
        title: 'Недосед (выше параллели)',
        detail: 'Таз не опускается на уровень коленного сустава — не добирается глубина и падает зачёт.',
        drill: 'Паузовые приседания на 2 сек внизу + мобильность голеностопа (колено-стена).',
        severity: 'crit',
        atT: deepFrame?.t ?? reps[0]?.bottomT ?? null,
        measured: kneeMin != null ? `колено ${kneeMin}°` : 'выше параллели',
        norm: '≤ 95–100° / таз ≤ колена',
        highlightJoints: [23, 24, 25, 26],
      });
    } else if (belowParallel === true || (kneeMin != null && kneeMin <= 95)) {
      positives.push(kneeMin != null ? `Глубина ниже параллели (${kneeMin}°)` : 'Глубина ниже параллели');
    }

    // Good-morning / ранний подъём таза на выходе из нижней точки.
    if (reps.length > 0 && frames.length >= 6) {
      const r0 = reps[0];
      const concFrames = frames.filter((f) => f.t >= r0.bottomT && f.t <= r0.endT && f.landmarks?.length >= 25);
      if (concFrames.length >= 4) {
        const startF = concFrames[0];
        const earlyF = concFrames[Math.min(concFrames.length - 1, Math.max(1, Math.floor(concFrames.length * 0.35)))];
        const hip0 = activePair(startF, 23, 24);
        const hip1 = activePair(earlyF, 23, 24);
        const sh0 = activePair(startF, 11, 12);
        const sh1 = activePair(earlyF, 11, 12);
        if (hip0 && hip1 && sh0 && sh1) {
          const hipRise = hip0.y - hip1.y;
          const shRise = sh0.y - sh1.y;
          if (hipRise > 0.03 && shRise > 0.005 && hipRise / shRise > 1.45) {
            faults.push({
              id: 'squat_good_morning',
              title: 'Ранний подъём таза (good-morning)',
              detail: 'Таз выстреливает быстрее плеч на старте вставания — нагрузка уходит на поясницу.',
              drill: 'Фронтальные приседания / присед с паузой, фокус «грудь вверх со старта».',
              severity: hipRise / shRise > 1.8 ? 'crit' : 'warn',
              atT: earlyF.t,
              measured: `×${(hipRise / shRise).toFixed(2)}`,
              norm: '≤ ×1.35',
              highlightJoints: [11, 12, 23, 24],
            });
          } else if (hipRise > 0.02 && shRise > 0.02 && hipRise / shRise <= 1.35) {
            positives.push('Синхронный подъём таза и плеч');
          }
        }
      }
    }

    if (metrics.trunkMaxDeg != null && metrics.trunkMaxDeg > 48) {
      const worstTrunk = frames.reduce<AnalyzedVideoFrame | null>(
        (best, f) => (f.trunkDeg != null && (!best || f.trunkDeg > (best.trunkDeg ?? 0)) ? f : best),
        null,
      );
      faults.push({
        id: 'squat_trunk_lean',
        title: 'Избыточный наклон корпуса',
        detail: 'Сильный завал корпуса вперёд увеличивает рычаг на поясничный отдел.',
        drill: 'Укрепление грудного отдела и квадрицепса (темповые 3-1-1, кубковый присед).',
        severity: metrics.trunkMaxDeg > 58 ? 'crit' : 'warn',
        atT: worstTrunk?.t ?? reps[0]?.bottomT ?? null,
        measured: `${metrics.trunkMaxDeg}°`,
        norm: '≤ 45°',
        highlightJoints: [11, 12, 23, 24],
      });
    }

    // Фронтальный вальгус коленей.
    if (metrics.minKneeValgusRatio != null && metrics.minKneeValgusRatio < 0.82) {
      const worstV = frames.reduce<AnalyzedVideoFrame | null>(
        (best, f) =>
          f.kneeValgusRatio != null && (!best || f.kneeValgusRatio < (best.kneeValgusRatio ?? 9)) ? f : best,
        null,
      );
      faults.push({
        id: 'squat_knee_valgus',
        title: 'Сведение коленей внутрь (вальгус)',
        detail: 'Колени смещаются ближе стоп — возрастает нагрузка на связки и снижается мощность.',
        drill: 'Присед с мини-бэндом над коленями + укрепление средней ягодичной.',
        severity: metrics.minKneeValgusRatio < 0.72 ? 'crit' : 'warn',
        atT: worstV?.t ?? reps[0]?.bottomT ?? null,
        measured: `×${metrics.minKneeValgusRatio.toFixed(2)}`,
        norm: '≥ ×0.85',
        highlightJoints: [25, 26, 27, 28],
      });
    }

    // Отрыв пятки в нижней точке.
    if (reps.length > 0 && frames.length >= 4 && deepFrame) {
      const startF = frames[0];
      const h0 = activePair(startF, 29, 30);
      const h1 = activePair(deepFrame, 29, 30);
      if (h0 && h1 && (h0.visibility ?? 1) >= 0.4 && (h1.visibility ?? 1) >= 0.4 && h0.y - h1.y > 0.025) {
        faults.push({
          id: 'squat_heel_lift',
          title: 'Отрыв пятки внизу',
          detail: 'Опора смещается на носок в нижней точке — теряется стабильность стопы.',
          drill: 'Мобильность голеностопа (колено-стена), штангетки или небольшая подкладка под пятку.',
          severity: 'warn',
          atT: deepFrame.t,
          measured: `+${Math.round((h0.y - h1.y) * 100)}%`,
          norm: 'пятка прижата',
          highlightJoints: [27, 28, 29, 30],
        });
      }
    }
  }

  // ── ЖИМ ЛЁЖА ──
  if (isBench) {
    if (metrics.elbowAvgDeg != null) {
      if (metrics.elbowAvgDeg > 68) {
        faults.push({
          id: 'bench_elbow_flare',
          title: 'Разведение локтей (flare)',
          detail: 'Локти уходят слишком высоко к плечам — возрастает риск импинджмента.',
          drill: 'Жим с паузой и контролем траектории J-curve, локти 45–60° к корпусу.',
          severity: metrics.elbowAvgDeg > 78 ? 'crit' : 'warn',
          atT: reps[0]?.bottomT ?? null,
          measured: `${metrics.elbowAvgDeg}°`,
          norm: '45–65°',
          highlightJoints: [11, 12, 13, 14],
        });
      } else if (metrics.elbowAvgDeg < 35) {
        faults.push({
          id: 'bench_elbow_tuck',
          title: 'Излишнее прижатие локтей (tuck)',
          detail: 'Слишком узкий угол перегружает трицепс и переднюю дельту на срыве с груди.',
          drill: 'Умеренно разведите локти до 45–60° для вертикального предплечья.',
          severity: 'warn',
          atT: reps[0]?.bottomT ?? null,
          measured: `${metrics.elbowAvgDeg}°`,
          norm: '45–65°',
          highlightJoints: [11, 12, 13, 14],
        });
      } else {
        positives.push(`Оптимальный угол локтей (${metrics.elbowAvgDeg}°)`);
      }
    }

    if (metrics.gripRatio != null) {
      if (metrics.gripRatio < 1.25) {
        faults.push({
          id: 'bench_narrow_grip',
          title: 'Слишком узкий хват',
          detail: 'Увеличивает амплитуду и смещает акцент с грудных на трицепс.',
          drill: 'Проверьте ширину хвата 1.4–1.5× ширины плеч.',
          severity: 'warn',
          atT: null,
          measured: `${metrics.gripRatio}×`,
          norm: '1.3–1.7×',
          highlightJoints: [15, 16],
        });
      } else if (metrics.gripRatio > 1.75) {
        faults.push({
          id: 'bench_wide_grip',
          title: 'Слишком широкий хват',
          detail: 'Повышает нагрузку на переднюю капсулу плеча и грудную связку.',
          drill: 'Сдвиньте кисти на 1–2 пальца ближе к 1.4–1.65×.',
          severity: 'warn',
          atT: null,
          measured: `${metrics.gripRatio}×`,
          norm: '1.3–1.7×',
          highlightJoints: [15, 16],
        });
      }
    }

    // Соревновательная пауза на груди.
    if (reps[0]?.pauseSec != null) {
      if (reps[0].pauseSec >= 0.45) {
        positives.push(`Уверенная пауза на груди (${reps[0].pauseSec.toFixed(2)} с)`);
      } else if (reps[0].pauseSec < 0.25 && reps[0].eccentricSec != null && reps[0].eccentricSec > 0.2) {
        faults.push({
          id: 'bench_short_pause',
          title: 'Короткая пауза на груди',
          detail: 'Для соревновательного жима нужна чёткая остановка грифа на груди без отбива.',
          drill: 'Для соревновательного жима удерживайте паузу ≥ 0.5 с (Spoto / пауза 1–2 с).',
          severity: 'info',
          atT: reps[0].bottomT,
          measured: `${reps[0].pauseSec.toFixed(2)} с`,
          norm: '≥ 0.45 с',
          highlightJoints: [13, 14, 15, 16],
        });
      }
    }
  }

  // ── СТАНОВАЯ / СУМО ──
  if (isDeadlift) {
    if (reps.length > 0 && frames.length >= 6) {
      const r0 = reps[0];
      const pullFrames = frames.filter((f) => f.t >= r0.startT && f.t <= r0.endT && f.landmarks?.length >= 25);
      if (pullFrames.length >= 4) {
        const f0 = pullFrames[0];
        const f1 = pullFrames[Math.min(pullFrames.length - 1, Math.max(1, Math.floor(pullFrames.length * 0.25)))];
        const hip0 = activePair(f0, 23, 24);
        const hip1 = activePair(f1, 23, 24);
        const b0 = f0.barSmooth ?? f0.barNorm;
        const b1 = f1.barSmooth ?? f1.barNorm;
        if (hip0 && hip1 && b0 && b1) {
          const hipUp = hip0.y - hip1.y;
          const barUp = b0.y - b1.y;
          if (hipUp > 0.04 && barUp < 0.015) {
            faults.push({
              id: 'deadlift_hip_shoot',
              title: 'Выстрел таза на старте',
              detail: 'Таз поднимается раньше грифа — теряется съём ногами и растёт момент на спину.',
              drill: 'Тяга с паузой у пола (2–3 см) + «жать ногами пол, выбирая люфт».',
              severity: 'crit',
              atT: f1.t,
              measured: `таз +${Math.round(hipUp * 100)}% до отрыва`,
              norm: 'синхронно со стартом',
              highlightJoints: [23, 24, 25, 26],
            });
          } else if (barUp >= 0.02) {
            positives.push('Плавный съём без выстрела таза');
          }
        }
      }
    }

    if (metrics.trunkMaxDeg != null && metrics.trunkMaxDeg > 68) {
      faults.push({
        id: 'deadlift_trunk_flat',
        title: 'Слишком горизонтальный корпус',
        detail: 'Низкое плечо / высокий таз на старте тянет спину в избыточный наклон.',
        drill: 'Сделайте упор в голень, подведите бёдра ближе к грифу до отрыва.',
        severity: 'warn',
        atT: reps[0]?.startT ?? null,
        measured: `${metrics.trunkMaxDeg}°`,
        norm: '≤ 65°',
        highlightJoints: [11, 12, 23, 24],
      });
    }
  }

  // ── ТА (рывок/взятие/толчок) / жим стоя ──
  if (isWl || liftKey === 'ohp') {
    if (isWl && frames.length >= 4) {
      const earlyBend = frames.find((f) => f.phase === 'concentric' && f.elbowDeg != null && f.elbowDeg < 152);
      if (earlyBend) {
        faults.push({
          id: 'wl_early_arm_bend',
          title: 'Раннее сгибание рук в тяге',
          detail: 'Локти сгибаются до полного разгибания ног и таза — «съедается» подрыв.',
          drill: 'Тяги рывковые/взятия с прямыми руками и расслабленными кистями.',
          severity: 'warn',
          atT: earlyBend.t,
          measured: `локоть ${Math.round(earlyBend.elbowDeg!)}°`,
          norm: '≥ 160° до контакта',
          highlightJoints: [13, 14, 15, 16],
        });
      }
      const concHips = frames.filter((f) => f.phase === 'concentric' && f.hipDeg != null);
      if (frames.length >= 6 && concHips.length >= 2) {
        const maxHip = Math.max(...concHips.map((f) => f.hipDeg!));
        if (maxHip < 162) {
          const bestF = concHips.reduce((b, c) => (c.hipDeg! > b.hipDeg! ? c : b), concHips[0]);
          faults.push({
            id: 'wl_incomplete_extension',
            title: 'Неполное разгибание таза в подрыве',
            detail: 'Таз не раскрывается до конца перед уходом — теряется высота подрыва.',
            drill: 'Вытягивания с паузой в силовой позиции и высокие тяги до полного раскрытия таза.',
            severity: 'warn',
            atT: bestF.t,
            measured: `таз ${Math.round(maxHip)}°`,
            norm: '≥ 165°',
            highlightJoints: [11, 12, 23, 24, 25, 26],
          });
        }
      }
    }
  }

  // ── ОБЩИЕ ПРОВЕРКИ: ПЕРЕКОС ГРИФА, ТРАЕКТОРИЯ И ПОТЕРЯ СКОРОСТИ ──
  if (metrics.maxBarTiltDeg != null && metrics.maxBarTiltDeg >= 5) {
    const worstTilt = frames.reduce<AnalyzedVideoFrame | null>(
      (best, f) =>
        f.barTiltDeg != null && (!best || Math.abs(f.barTiltDeg) > Math.abs(best.barTiltDeg ?? 0)) ? f : best,
      null,
    );
    faults.push({
      id: 'bar_tilt_asymmetry',
      title: 'Асимметричный перекос грифа',
      detail: 'Одна сторона штанги идёт выше другой — дисбаланс тяги/жима и риск перегрузки.',
      drill: 'Односторонняя работа (гантели/унилатеральные тяги) и контроль ровного локаута.',
      severity: metrics.maxBarTiltDeg >= 8 ? 'crit' : 'warn',
      atT: worstTilt?.t ?? null,
      measured: `${metrics.maxBarTiltDeg.toFixed(1)}°`,
      norm: '≤ 4°',
      highlightJoints: [15, 16, 11, 12],
    });
  }
  if (metrics.barXLoopCm != null) {
    const critThr = isBench ? 10 : 6;
    const warnThr = isBench ? 7 : 4;
    if (metrics.barXLoopCm > critThr) {
      faults.push({
        id: 'bar_path_loop_crit',
        title: 'Большая петля грифа (xLoop)',
        detail: 'Сильное горизонтальное отклонение штанги — потеря рычага и устойчивости.',
        drill: 'Снизьте рабочий вес на 10% и ведите гриф строго над серединой стопы.',
        severity: 'crit',
        atT: reps[0]?.stickingT ?? reps[0]?.bottomT ?? null,
        measured: `${metrics.barXLoopCm} см`,
        norm: `≤ ${warnThr} см`,
        highlightJoints: [15, 16],
      });
    } else if (metrics.barXLoopCm > warnThr) {
      faults.push({
        id: 'bar_path_loop_warn',
        title: 'Умеренный разброс траектории',
        detail: 'Заметное смещение грифа вперёд/назад в подходе.',
        drill: 'Контроль точки старта и жёсткий корпус при прохождении мёртвой точки.',
        severity: 'warn',
        atT: reps[0]?.stickingT ?? reps[0]?.bottomT ?? null,
        measured: `${metrics.barXLoopCm} см`,
        norm: `≤ ${warnThr} см`,
        highlightJoints: [15, 16],
      });
    } else {
      positives.push(`Стабильная вертикаль грифа (${metrics.barXLoopCm} см)`);
    }
  }

  if (metrics.velocityLossPct != null) {
    if (metrics.velocityLossPct > 25) {
      faults.push({
        id: 'vbt_high_loss',
        title: 'Критическая потеря скорости в подходе',
        detail: 'Сильное утомление к концу подхода — техника обычно ломается на последних повторах.',
        drill: 'Останавливайте подход при Δv ≥ 20% для силы или ≥ 10% для мощности.',
        severity: 'warn',
        atT: reps[reps.length - 1]?.stickingT ?? reps[reps.length - 1]?.bottomT ?? null,
        measured: `−${metrics.velocityLossPct}%`,
        norm: '≤ 20%',
        highlightJoints: [],
      });
    } else if (reps.length >= 2) {
      positives.push(`Ровная скорость повторов (−${metrics.velocityLossPct}%)`);
    }
  }

  const penalty = faults.reduce((s, f) => s + (f.severity === 'crit' ? 25 : f.severity === 'warn' ? 10 : 0), 0);
  const score = Math.max(20, Math.min(100, 100 - penalty));
  const grade: TechnicalScorecard['grade'] =
    score >= 90 ? 'PRO' : score >= 75 ? 'GOOD' : score >= 55 ? 'WARN' : 'FIX';

  const summary =
    faults.length === 0
      ? 'Чистое выполнение без заметных технических ошибок.'
      : faults.length === 1
        ? `Главный фокус: ${faults[0].title.toLowerCase()}.`
        : `Выявлено замечаний: ${faults.length}. Начните с «${faults[0].title}».`;

  return { score, grade, summary, faults, positives };
}
