/**
 * cb-camp-measurements.tsx — журналы и скрининги E8.
 *
 * Поверхность для `combat-measurements.engine.ts`. Принцип тот же, что у E4:
 * движок что-то посчитал — значит это видно на экране, с источником.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { SectionCard, Highlight, Badge, CombatPopupSelect } from './CombatUI';
import { localIsoDate } from '../../../core/local-date';
import type { CombatPlan } from '../../../engines/combat/combat.types';
import {
  loadWeighIns,
  addWeighIn,
  removeWeighIn,
  weighTrajectory,
  cutDeviation,
  cutWeightAdvice,
  loadSparring,
  addSparring,
  removeSparring,
  sparringSummary,
  sparringJournalToLoad,
  leaScreen,
  sleepVerdict,
  heatProtocol,
  loadGrip,
  addGrip,
  gripSummary,
  gripP50Ref,
  loadRtp,
  addRtp,
  rtpSummary,
  RTP_STAGES,
  RTP_STAGE_BY_ID,
  RTP_EARLY_AEROBIC_NOTE,
  RTP_SOURCE_IDS,
  HEAT_EVIDENCE,
  loadTests,
  addTest,
  testBattery,
  COMBAT_TEST_BY_ID,
  combatFieldBatteryFor,
  loadRmr,
  addRmr,
  loadPower,
  addPower,
  rmrDeltaFromJournal,
  powerDeltaPctFromJournal,
  readScreenManual,
  writeScreenManual,
  resolveScreenInputs,
  COMBAT_TESTS_KEY,
  estimateTrainingKcalFromDiary,
  REDS_CHECK_CAVEAT,
  REDS_CHECK_SOURCE,
  loadRedsCheck,
  saveRedsCheck,
  redsCheckCount,
  redsCheckItemsFor,
  loadCombatCuts,
  cutHistorySummary,
  cutHistoryNote,
  type RtpStageId,
  type CombatTestId,
  type ScreenField,
  type ScreenSource,
  type SparType,
  type GripHand,
} from '../../../engines/combat/combat-measurements.engine';
import { weightCycleVerdict } from '../../../engines/combat/combat-science';
import { ruCount, RU_ENTRIES, RU_MEASUREMENTS } from '../../../engines/ru-plural';

const IN = 16;
const BTN: React.CSSProperties = { minHeight: 44, fontSize: IN, padding: '8px 12px' };
const BTN_GHOST: React.CSSProperties = { ...BTN, background: 'transparent' };
const inp = (v: string | number, ph: string) => ({
  fontSize: IN,
  minHeight: 44,
  padding: '8px 10px',
  width: '100%',
  background: 'var(--surface-3, #202733)',
  color: 'var(--text, #f8fafc)',
  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  placeholder: ph,
});

const TONE: Record<string, string> = { ok: '#2ed573', warn: '#ffa502', danger: '#ff4757' };

/** Поля ввода скринингов в порядке важности для LEA. */
const SCREEN_INPUT_ROWS: { field: ScreenField; label: string; placeholder: string }[] = [
  { field: 'kcal', label: 'Потребление, ккал', placeholder: 'ккал' },
  { field: 'trainingKcal', label: 'Трен. расход, ккал', placeholder: 'ккал' },
  { field: 'ffmKg', label: 'Безжировая масса, кг', placeholder: 'кг' },
  { field: 'cat2Flags', label: 'Пункты RED-S', placeholder: '0 = нет' },
  { field: 'heatSessions', label: 'Тепловых сессий', placeholder: 'сессий' },
];

const SCREEN_SRC_LABEL: Record<ScreenSource, string> = {
  auto: 'из плана',
  manual: 'вручную',
  checklist: 'чек-лист',
  none: 'нет данных',
};

function Line({ tone = 'ok', children }: { tone?: string; children: React.ReactNode }) {
  return <div style={{ color: TONE[tone] || TONE.ok, fontSize: 13, lineHeight: 1.45 }}>{children}</div>;
}

export const CbCampMeasurementsCard: React.FC<{
  plan: CombatPlan;
  /** Тренировочный расход, ккал/сут — для скрининга LEA. */
  trainingKcal?: number | null;
  /** Сон за ночь, ч. */
  sleepHours?: number | null;
  /** Отмеченные пункты скрининга RED-S (не диагностический балл CAT2). */
  cat2Flags?: number | null;
  /** Потребление, ккал/сут (из КБЖУ). */
  kcal?: number | null;
  /** Безжировая масса, кг. */
  ffmKg?: number | null;
  /** Сессий теплового протокола выполнено. */
  heatSessions?: number | null;
}> = ({ plan, trainingKcal, sleepHours, cat2Flags, kcal, ffmKg, heatSessions }) => {
  const snap: any = plan?.inputSnapshot || {};

  // P1: пол профиля решает, задавать ли пункт про менструальный цикл.
  // Мусор из снапшота трактуем как «пол не указан» — тогда показываем все пункты.
  const profileSex: 'male' | 'female' | null = snap?.sex === 'male' || snap?.sex === 'female' ? snap.sex : null;

  // ── журнал веса ──
  const [weighins, setWeighins] = useState<ReturnType<typeof loadWeighIns>>(() => loadWeighIns());
  const [wDate, setWDate] = useState('');
  const [wKg, setWKg] = useState('');
  const [wMsg, setWMsg] = useState<string | null>(null);
  const traj = useMemo(() => weighTrajectory(weighins), [weighins]);
  const dev = useMemo(
    () =>
      cutDeviation(weighins, {
        startKg: snap?.bodyweightKg ?? snap?.bodyweight ?? null,
        targetKg: snap?.weightClassLimitKg ?? null,
        weeks: snap?.weeks ?? null,
        today: localIsoDate(),
      }),
    [weighins, snap],
  );
  // P1-28: совет по темпу сгона (одна переменная за раз), тапер/файт-вик — без коррекций
  // PRO-4: совет по темпу обязан знать, что идёт тапер/бой-неделя — движок
  // в этих фазах коррекции запрещает, а экран раньше передавал только пол.
  // M9: дни до боя — от локальной полуночи (localIsoDate), а не от Date.now():
  // иначе на границе 7/8 дней в UTC+X тепловой гейт переключался на день раньше.
  // Одно вычисление на cutPhase и fightWeek, чтобы фазы не расходились.
  const daysToFight = useMemo<number | null>(() => {
    const fd = snap?.fightDate;
    if (typeof fd !== 'string' || !fd) return null;
    const today = Date.parse(localIsoDate());
    const fight = Date.parse(fd);
    if (!Number.isFinite(today) || !Number.isFinite(fight)) return null;
    return Math.ceil((fight - today) / 86400000);
  }, [snap?.fightDate]);
  const cutPhase = useMemo<'prep' | 'taper' | 'fight_week' | null>(() => {
    if (daysToFight === null || daysToFight < 0) return null;
    return daysToFight <= 7 ? 'fight_week' : daysToFight <= 21 ? 'taper' : 'prep';
  }, [daysToFight]);
  const cutAdvice = useMemo(
    () =>
      cutWeightAdvice(weighins, {
        today: localIsoDate(),
        sex: snap?.sex,
        phase: cutPhase,
      }),
    [weighins, snap, cutPhase],
  );

  // PRO-5: повторные сгонки — только чтение факта (запись делает конструктор).
  const cutSummary = useMemo(() => cutHistorySummary(loadCombatCuts(), localIsoDate()), [plan?.id]);
  const cutNote = cutHistoryNote(cutSummary);

  const onAddWeigh = useCallback(() => {
    const ok = addWeighIn(wDate, Number(wKg.replace(',', '.')));
    if (!ok) {
      setWMsg('⚠️ Нужны корректные дата и вес (20-400 кг).');
      return;
    }
    setWDate('');
    setWKg('');
    setWMsg('✅ Запись добавлена');
    setWeighins(loadWeighIns());
    window.dispatchEvent(new CustomEvent('he-combat-weighin'));
  }, [wDate, wKg]);

  // ── журнал спарринга ──
  const [spar, setSpar] = useState<ReturnType<typeof loadSparring>>(() => loadSparring());
  const [sType, setSType] = useState<SparType>('hard');
  const [sRounds, setSRounds] = useState('5');
  const [sRoundMin, setSRoundMin] = useState('5');
  const [sRpe, setSRpe] = useState('');
  const [sMsg, setSMsg] = useState<string | null>(null);
  const sparSummary = useMemo(() => sparringSummary(spar), [spar]);
  const sparLoad = useMemo(() => sparringJournalToLoad(spar, localIsoDate()), [spar]);

  const onAddSpar = useCallback(() => {
    const today = localIsoDate();
    const ok = addSparring(today, sType, Number(sRounds), Number(sRoundMin), sRpe ? Number(sRpe) : undefined);
    if (!ok) {
      setSMsg('⚠️ Проверьте раунды (1-15), минуты раунда (1-15) и тип.');
      return;
    }
    setSRpe('');
    setSMsg('✅ Сессия записана');
    setSpar(loadSparring());
  }, [sType, sRounds, sRoundMin, sRpe]);

  // ── 8.3 сила хвата ──
  const [grip, setGrip] = useState<ReturnType<typeof loadGrip>>(() => loadGrip());
  const [gHand, setGHand] = useState<GripHand>('L');
  const [gDate, setGDate] = useState('');
  const [gKg, setGKg] = useState('');
  const [gMsg, setGMsg] = useState<string | null>(null);
  const gSum = useMemo(() => gripSummary(grip), [grip]);
  const gP50 = useMemo(() => gripP50Ref(snap?.sex), [snap?.sex]);

  // ── 8.6 градуированный RTP ──
  const [rtp, setRtp] = useState<ReturnType<typeof loadRtp>>(() => loadRtp());
  const [rDate, setRDate] = useState('');
  const [rStage, setRStage] = useState<RtpStageId>('rest_light');
  const [rMsg, setRMsg] = useState<string | null>(null);
  const today = localIsoDate();
  const rSum = useMemo(() => rtpSummary(rtp, today), [rtp, today]);
  const onAddRtp = useCallback(
    (symptomsFree: boolean) => {
      const wrote = addRtp(rDate, rStage, symptomsFree);
      setRMsg(wrote ? `Записано: ${RTP_STAGE_BY_ID[rStage].label}.` : 'Нужны корректные дата и ступень.');
      setRtp(loadRtp());
    },
    [rDate, rStage],
  );

  // ── 8.5 журнал тестов (своя динамика) ──
  const [tests, setTests] = useState<ReturnType<typeof loadTests>>(() => loadTests());
  const [tId, setTId] = useState<CombatTestId>('pushup');
  const [tDate, setTDate] = useState('');
  const [tVal, setTVal] = useState('');
  const [tMsg, setTMsg] = useState<string | null>(null);
  const fieldBattery = useMemo(() => combatFieldBatteryFor(plan), [plan]);
  const battery = useMemo(() => testBattery(tests, plan), [tests, plan]);
  // G7: календарь тест-батареи слушает это событие в той же вкладке (storage
  // срабатывает только между вкладками). Шлём после успешной записи журнала.
  const notifyTestsUpdated = useCallback(() => {
    window.dispatchEvent(new CustomEvent('he-combat-tests-updated'));
  }, []);
  const onAddTest = useCallback(() => {
    const wrote = addTest(tDate, tId, Number(tVal.replace(',', '.')));
    setTMsg(wrote ? `Записано: ${COMBAT_TEST_BY_ID[tId].label}.` : 'Нужны корректные дата и правдоподобное значение.');
    setTVal('');
    setTests(loadTests());
    if (wrote) notifyTestsUpdated();
  }, [tDate, tId, tVal, notifyTestsUpdated]);
  const onAddGrip = useCallback(() => {
    const wrote = addGrip(gDate, gHand, Number(gKg.replace(',', '.')));
    setGMsg(
      wrote ? `Записано: ${gHand === 'L' ? 'левая' : 'правая'}.` : 'Нужны корректные дата и значение (10–120 кг).',
    );
    setGKg('');
    setGrip(loadGrip());
    if (wrote) notifyTestsUpdated();
  }, [gDate, gHand, gKg, notifyTestsUpdated]);

  // ── скрининги ──
  // Калории и Безжировая масса, если их передали, считаются АВТО-источником;
  // всё, что ввёл сам спортсмен, лежит персистом и здесь перекрывает авто.
  // ВСЕ пять пропсов идут в auto: родитель может передать любой из них, и это
  // валидный источник. Сейчас CombatPlanView передаёт только kcal и ffmKg —
  // расход приходит из дневника или ручного ввода, пункты RED-S — из чек-листа
  // или ручного числа (ручное важнее).
  // Э5.7: авто-тренировочный расход из дневника (кардио — MET-оценки; силовая
  // часть честно не выводится). Ручной ввод в `manual` перекрывает авто.
  const autoTraining = useMemo(() => {
    let srpe: unknown[] = [];
    try {
      const raw = JSON.parse(localStorage.getItem('he_srpe_sessions') || '[]');
      if (Array.isArray(raw)) srpe = raw;
    } catch {
      /* no-op */
    }
    return estimateTrainingKcalFromDiary(srpe, {
      weightKg: (snap as any)?.bodyweight ?? (snap as any)?.bodyweightKg ?? null,
    });
  }, [snap?.bodyweight, (snap as any)?.bodyweightKg]);
  const [manual, setManual] = useState(() => readScreenManual());
  // Чек-лист RED-S: источник числа пунктов RED-S, пока пользователь не ввёл ручное число.
  const [reds, setReds] = useState<Record<string, boolean>>(() => loadRedsCheck());
  const [redsMsg, setRedsMsg] = useState<string | null>(null);
  // Пункты и счётчик — только применимые к полу: у мужчины аменореи нет (7 пунктов).
  const redsItems = useMemo(() => redsCheckItemsFor(profileSex), [profileSex]);
  const redsCount = useMemo(() => redsCheckCount(reds, profileSex), [reds, profileSex]);
  const resolved = useMemo(
    () =>
      resolveScreenInputs(
        { kcal, trainingKcal: trainingKcal ?? autoTraining.kcal, ffmKg, cat2Flags, heatSessions },
        manual,
        { sex: profileSex },
      ),
    [kcal, trainingKcal, autoTraining.kcal, ffmKg, cat2Flags, heatSessions, manual, reds, profileSex],
  );
  // Подпись источника: авто-расход из дневника не должен называться «из плана».
  const srcName = useCallback(
    (f: ScreenField): string =>
      resolved.source[f] === 'auto' && f === 'trainingKcal' && trainingKcal == null && autoTraining.partial
        ? 'из дневника'
        : SCREEN_SRC_LABEL[resolved.source[f]],
    [resolved, trainingKcal, autoTraining.partial],
  );
  const onSetManual = useCallback((f: ScreenField, raw: string) => {
    const next = writeScreenManual({
      ...readScreenManual(),
      [f]: raw === '' ? null : Number(raw.replace(',', '.')),
    } as any);
    setManual(next);
  }, []);
  const onToggleReds = useCallback(
    (id: string) => {
      const next = { ...reds, [id]: !reds[id] };
      // m1: при отказе хранилища состояние не меняем — иначе счётчик на экране
      // расходится с LEA, который читает персист.
      if (!saveRedsCheck(next)) {
        setRedsMsg('⚠️ Не сохранено — проверьте хранилище');
        return;
      }
      setRedsMsg(null);
      setReds(next);
    },
    [reds],
  );

  const lea = useMemo(
    () =>
      leaScreen({
        kcal: resolved.kcal,
        trainingKcal: resolved.trainingKcal,
        ffmKg: resolved.ffmKg,
        cat2Flags: resolved.cat2Flags,
        sex: snap?.sex,
      }),
    [resolved, snap?.sex],
  );
  const sleep = useMemo(() => sleepVerdict(sleepHours), [sleepHours]);
  // P1-26: fight week из даты боя плана (было захардкожено false — ветка не работала)
  const fightWeek = daysToFight !== null && daysToFight >= 0 && daysToFight <= 7;
  const heat = useMemo(
    () =>
      heatProtocol({
        sessionsDone: resolved.heatSessions,
        inWeightCut: !!(snap?.weightCutKg || snap?.weightCutProtocol),
        fightWeek,
      }),
    [resolved.heatSessions, snap, fightWeek],
  );
  // Э5.5: журналы RMR/мощности → сигналы «весовых качелей» (weightCycleVerdict)
  const [rmrRows, setRmrRows] = useState(() => loadRmr());
  const [pwrRows, setPwrRows] = useState(() => loadPower());
  const [rmrDate, setRmrDate] = useState('');
  const [rmrVal, setRmrVal] = useState('');
  const [pDate, setPDate] = useState('');
  const [pwrVal, setPwrVal] = useState('');
  const [wpMsg, setWpMsg] = useState<string | null>(null);
  const cycleVerdict = useMemo(
    () =>
      weightCycleVerdict({
        rmrDelta: rmrDeltaFromJournal(rmrRows),
        powerDeltaPct: powerDeltaPctFromJournal(pwrRows),
        ffmDeltaKg: null,
      }),
    [rmrRows, pwrRows],
  );

  return (
    <SectionCard title="Замеры, журналы и скрининги" accent>
      {/* 8.1 — журнал веса */}
      <div data-cb="measure-weigh" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
        <Highlight>⚖️ Журнал веса ({ruCount(weighins.length, RU_ENTRIES)})</Highlight>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <input
            aria-label="Дата взвешивания"
            data-cb="weigh-date"
            style={{ ...inp(wDate, 'ГГГГ-ММ-ДД'), flex: '1 1 130px' }}
            value={wDate}
            onChange={(e) => setWDate(e.target.value)}
          />
          <input
            aria-label="Вес кг"
            data-cb="weigh-kg"
            inputMode="decimal"
            style={{ ...inp(wKg, 'кг'), flex: '1 1 90px' }}
            value={wKg}
            onChange={(e) => setWKg(e.target.value)}
          />
          <button
            data-cb="weigh-add"
            style={{ ...BTN, background: 'var(--accent-purple, #a78bfa)', color: 'rgba(6,8,12,0.92)', border: 0, borderRadius: 'var(--ath-radius-sm, 10px)' }}
            onClick={onAddWeigh}
          >
            ＋ Взвесить
          </button>
        </div>
        {wMsg ? (
          <div data-cb="weigh-msg" style={{ fontSize: 12 }}>
            {wMsg}
          </div>
        ) : null}
        {traj ? (
          <div data-cb="weigh-traj" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Line tone={traj.level === 'cutting' ? 'ok' : traj.level === 'gaining' ? 'warn' : 'warn'}>
              {traj.first.toFixed(1)} → {traj.last.toFixed(1)} кг · {traj.perWeek >= 0 ? '−' : '+'}
              {Math.abs(traj.perWeek).toFixed(2)} кг/нед
            </Line>
            <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
              {traj.level === 'cutting' ? 'идёт на сгон' : traj.level === 'gaining' ? 'набор массы' : 'вес держится'}
            </span>
          </div>
        ) : (
          <Line tone="warn">Нет двух замеров — траектория не считается.</Line>
        )}
        {dev.level !== 'unknown' ? (
          <div data-cb="weigh-dev" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
            План на сегодня {dev.plannedKg!.toFixed(1)} кг · факт {dev.actualKg!.toFixed(1)} кг · {dev.note}
          </div>
        ) : dev.actualKg !== null ? (
          <Line tone="warn">{dev.note}</Line>
        ) : null}
        {cutAdvice.status !== 'no_data' ? (
          <div data-cb="weigh-advice" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
            {cutAdvice.status === 'too_fast' ? '🔺' : cutAdvice.status === 'too_slow' ? '🔻' : '✅'} {cutAdvice.advice}
          </div>
        ) : weighins.length > 0 ? (
          <Line tone="warn">{cutAdvice.advice}</Line>
        ) : null}
      </div>

      {/* PRO-5: повторные сгонки — факт и ссылка, без выдуманного порога «≥3» */}
      <div data-cb="cut-history" style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginBottom: 8 }}>
        {cutNote ? (
          <Line tone="warn">{cutNote}</Line>
        ) : (
          <span>За 12 мес: {ruCount(cutSummary.total12mo, ['сгонка', 'сгонки', 'сгонок'])} — записей сгонки нет.</span>
        )}
      </div>

      {/* 8.2 — журнал спарринга */}
      <div data-cb="measure-sparring" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
        <Highlight>🥊 Спарринг (неделя: {sparLoad ? 'учтён' : 'нет сессий'})</Highlight>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <CombatPopupSelect
            label="Тип спарринга"
            value={sType}
            onChange={(v) => setSType(v as SparType)}
            options={[
              { id: 'hard', label: 'Интенсивный' },
              { id: 'tech', label: 'Технический' },
              { id: 'wrestling', label: 'Борьба' },
              { id: 'conditioning', label: 'Общеподготовительный' },
            ]}
          />
          <input
            aria-label="Раундов"
            data-cb="spar-rounds"
            inputMode="numeric"
            style={{ ...inp(sRounds, 'раундов'), flex: '1 1 80px' }}
            value={sRounds}
            onChange={(e) => setSRounds(e.target.value)}
          />
          <input
            aria-label="Минут в раунде"
            data-cb="spar-roundmin"
            inputMode="numeric"
            style={{ ...inp(sRoundMin, 'мин/раунд'), flex: '1 1 80px' }}
            value={sRoundMin}
            onChange={(e) => setSRoundMin(e.target.value)}
          />
          <input
            aria-label="RPE"
            data-cb="spar-rpe"
            inputMode="numeric"
            style={{ ...inp(sRpe, 'RPE 1-10'), flex: '1 1 80px' }}
            value={sRpe}
            onChange={(e) => setSRpe(e.target.value)}
          />
          <button
            data-cb="spar-add"
            style={{ ...BTN, background: 'var(--accent-pink, #f472b6)', color: 'rgba(6,8,12,0.92)', border: 0, borderRadius: 'var(--ath-radius-sm, 10px)' }}
            onClick={onAddSpar}
          >
            ＋ Записать
          </button>
        </div>
        {sMsg ? (
          <div data-cb="spar-msg" style={{ fontSize: 12 }}>
            {sMsg}
          </div>
        ) : null}
        <div data-cb="spar-summary" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
          Сессий {sparSummary.sessions} · нагрузка {sparSummary.load}
          {sparSummary.missingRpe ? ` · без RPE ${sparSummary.missingRpe}` : ''}
        </div>
        {sparSummary.notes.map((n, i) => (
          <Line key={i} tone="warn">
            {n}
          </Line>
        ))}
        {spar.length ? (
          <button
            data-cb="spar-clear"
            style={{ ...BTN_GHOST, color: 'var(--text, #f8fafc)', border: '1px solid var(--border-strong, rgba(255,255,255,0.16))' }}
            onClick={() => {
              const last = spar[spar.length - 1];
              removeSparring(last.date, last.type);
              setSpar(loadSparring());
            }}
          >
            ↩ Убрать последнюю
          </button>
        ) : null}
      </div>

      {/* 8.3 — сила хвата (кистевой динамометр) */}
      <div data-cb="measure-grip" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
        <Highlight>✊ Сила хвата ({ruCount(grip.length, RU_MEASUREMENTS)})</Highlight>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <CombatPopupSelect
            label="Рука"
            value={gHand}
            onChange={(v) => setGHand(v as GripHand)}
            options={[
              { id: 'L', label: 'Левая' },
              { id: 'R', label: 'Правая' },
            ]}
          />
          <input
            aria-label="Дата замера хвата"
            data-cb="grip-date"
            style={{ ...inp(gDate, 'ГГГГ-ММ-ДД'), flex: '1 1 130px' }}
            value={gDate}
            onChange={(e) => setGDate(e.target.value)}
          />
          <input
            aria-label="Сила хвата кг"
            data-cb="grip-kg"
            inputMode="decimal"
            style={{ ...inp(gKg, 'кг'), flex: '1 1 90px' }}
            value={gKg}
            onChange={(e) => setGKg(e.target.value)}
          />
          <button
            data-cb="grip-add"
            style={{ ...BTN, background: 'var(--warning, #ffa502)', color: 'rgba(6,8,12,0.92)', border: 0, borderRadius: 'var(--ath-radius-sm, 10px)' }}
            onClick={onAddGrip}
          >
            ＋ Замерить
          </button>
        </div>
        {gMsg ? (
          <div data-cb="grip-msg" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
            {gMsg}
          </div>
        ) : null}
        <div data-cb="grip-summary" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
          {gSum.bestL !== null ? `Л ${gSum.bestL.toFixed(0)}` : 'Л —'}
          {' · '}
          {gSum.bestR !== null ? `П ${gSum.bestR.toFixed(0)}` : 'П —'}
          {gSum.asymmetryPct !== null ? ` · разрыв ${gSum.asymmetryPct}%` : ''}
          {gSum.dropFromPeakPct !== null && gSum.dropFromPeakPct > 0 ? ` · от пика −${gSum.dropFromPeakPct}%` : ''}
          {' кг'}
        </div>
        <Line
          tone={gSum.level === 'ok' ? 'ok' : gSum.level === 'no_data' || gSum.level === 'one_hand' ? 'warn' : 'danger'}
        >
          {gSum.note}
        </Line>
        <span data-cb="grip-source" style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
          Своя база: {gSum.source}
        </span>
        {gP50 ? (
          <div data-cb="grip-p50" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
            Ориентир P50 {gP50.kg.toFixed(1)} кг ({gP50.age}) — сравнение с общей популяцией, не гейт.
            {gSum.bestL !== null ? ` Ваш пик: ${((gSum.bestL / gP50.kg) * 100).toFixed(0)}% от P50.` : ''}
          </div>
        ) : null}
        <span data-cb="grip-p50-source" style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
          {gP50 ? gP50.source : 'Ориентир P50: внесите пол в профиле.'}
        </span>
      </div>

      {/* 8.6 — градуированный RTP после сотрясения */}
      <div data-cb="measure-rtp" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
        <Highlight>🧠 Возврат после сотрясения ({ruCount(rtp.length, RU_ENTRIES)})</Highlight>
        <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>{RTP_EARLY_AEROBIC_NOTE}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <CombatPopupSelect
            label="Ступень"
            value={rStage}
            onChange={(v) => setRStage(v as RtpStageId)}
            options={RTP_STAGES.map((s) => ({ id: s.id, label: s.label }))}
          />
          <input
            aria-label="Дата ступени"
            data-cb="rtp-date"
            style={{ ...inp(rDate, 'ГГГГ-ММ-ДД'), flex: '1 1 130px' }}
            value={rDate}
            onChange={(e) => setRDate(e.target.value)}
          />
          <button
            data-cb="rtp-pass"
            style={{ ...BTN, background: 'var(--success, #2ed573)', color: 'rgba(6,8,12,0.92)', border: 0, borderRadius: 'var(--ath-radius-sm, 10px)' }}
            onClick={() => onAddRtp(true)}
          >
            ✓ Без симптомов
          </button>
          <button
            data-cb="rtp-sym"
            style={{ ...BTN, background: 'var(--danger, #ff4757)', color: 'rgba(6,8,12,0.92)', border: 0, borderRadius: 'var(--ath-radius-sm, 10px)' }}
            onClick={() => onAddRtp(false)}
          >
            ⚠ Есть симптомы
          </button>
        </div>
        {rMsg ? (
          <div data-cb="rtp-msg" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
            {rMsg}
          </div>
        ) : null}
        <div data-cb="rtp-status" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
          {rSum.passedStage ? `Пройдено: ${rSum.passedStage.label}` : 'Ещё не пройдено ни одной ступени'}
          {rSum.currentStage ? ` · сейчас: ${rSum.currentStage.label}` : ' · протокол завершён'}
        </div>
        {rSum.blocked ? (
          <div data-cb="rtp-blocked" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
            {rSum.blocked}
          </div>
        ) : null}
        <div data-cb="rtp-window" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
          {rSum.windowNote}
        </div>
        <span data-cb="rtp-source" style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
          {RTP_SOURCE_IDS}
        </span>
        <span data-cb="rtp-stages-note" style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
          Последовательность ступеней — структура приложения: для единоборств одобренных протоколов нет (пробел в
          источниках выше).
        </span>
      </div>

      {/* 8.5 — журнал тестов (своя динамика, без норм) */}
      <div data-cb="measure-tests" style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 8 }}>
        <Highlight>🧪 Тесты: своя динамика</Highlight>
        <div data-cb="test-caveat" role="note" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
          {battery.caveat}
        </div>
        <Line tone="ok">{battery.note}</Line>
        <div data-cb="test-form" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <CombatPopupSelect
            label="Тест"
            value={tId}
            onChange={(v) => setTId(v as CombatTestId)}
            options={fieldBattery.map((t) => ({ id: t.id as string, label: t.label }))}
          />
          <input
            aria-label="Дата теста"
            data-cb="test-date"
            type="date"
            value={tDate}
            onChange={(e) => setTDate(e.target.value)}
            style={{ ...inp(tDate, ''), flex: '1 1 140px' }}
          />
          <input
            aria-label={`Значение, ${COMBAT_TEST_BY_ID[tId].unit}`}
            data-cb="test-value"
            type="number"
            inputMode="decimal"
            value={tVal}
            onChange={(e) => setTVal(e.target.value)}
            style={{ ...inp(tVal, COMBAT_TEST_BY_ID[tId].unit), flex: '0 1 110px' }}
          />
          <button data-cb="test-add" onClick={onAddTest} style={BTN_GHOST}>
            Записать
          </button>
        </div>
        {tMsg ? (
          <div data-cb="test-msg" role="status" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
            {tMsg}
          </div>
        ) : null}
        {battery.lines
          .filter((l) => l.count > 0)
          .map((l) => (
            <div key={l.testId} data-cb="test-row" data-trend={l.trend} style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
              {l.label}: {l.latest} {l.unit}
              <span>
                {' '}
                · лучший {l.best} {l.unit}
              </span>
              {l.vsBestPct !== null && l.vsBestPct !== 0 ? (
                <span>
                  {' '}
                  · {l.vsBestPct > 0 ? '+' : ''}
                  {l.vsBestPct}% к пику
                </span>
              ) : null}
            </div>
          ))}
      </div>

      {/* 8.4 — LEA / RED-S */}
      <div data-cb="measure-lea" style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 8 }}>
        <Highlight>🔋 Энергетическая доступность</Highlight>
        <Line tone={lea.level === 'no_data' || lea.level === 'ok' || lea.level === 'optimal' ? 'ok' : 'danger'}>
          {lea.reason}
        </Line>
        {lea.level !== 'optimal' ? <span style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>{lea.advice}</span> : null}
        <div data-cb="reds-check" style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 2 }}>
          <Highlight>🩺 Скрининг RED-S</Highlight>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {redsItems.map((item) => {
              const on = reds[item.id] === true;
              return (
                <button
                  key={item.id}
                  data-cb="reds-item"
                  data-id={item.id}
                  data-domain={item.domain}
                  aria-pressed={on}
                  onClick={() => onToggleReds(item.id)}
                  style={{
                    minHeight: 44,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    textAlign: 'left',
                    fontSize: 13,
                    padding: '8px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    color: 'var(--text, #f8fafc)',
                    background: on ? 'rgba(167,139,250,0.22)' : 'var(--surface-3, #202733)',
                    border: on ? '1px solid rgba(167,139,250,0.6)' : '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                  }}
                >
                  <span aria-hidden>{on ? '✓' : '○'}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
          <span data-cb="reds-count" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
            Отмечено {redsCount} из {redsItems.length} — для текущего профиля
          </span>
          {redsMsg ? (
            <div data-cb="reds-msg" role="status" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
              {redsMsg}
            </div>
          ) : null}
          <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>{REDS_CHECK_CAVEAT}</span>
          <Badge>{REDS_CHECK_SOURCE}</Badge>
        </div>
        {resolved.source.cat2Flags === 'manual' ? (
          <span data-cb="reds-manual-hint" style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
            Чек-лист сейчас перекрыт ручным числом — очистите поле «Пункты RED-S», чтобы считать по чек-листу.
          </span>
        ) : null}
        <div data-cb="lea-inputs" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {SCREEN_INPUT_ROWS.map((r) => (
            <label
              key={r.field}
              style={{
                fontSize: 11,
                color: 'var(--text, #f8fafc)',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                flex: '0 1 132px',
              }}
            >
              <span data-cb={`lea-src-${r.field}`} data-src={resolved.source[r.field]}>
                {r.label} · {srcName(r.field)}
                {resolved[r.field] !== null ? ` = ${resolved[r.field]}` : ''}
              </span>
              <input
                aria-label={r.label}
                data-cb={`lea-in-${r.field}`}
                data-src={resolved.source[r.field]}
                type="number"
                inputMode="decimal"
                value={manual[r.field] ?? ''}
                placeholder={r.placeholder}
                onChange={(e) => onSetManual(r.field, e.target.value)}
                style={{ ...inp(String(manual[r.field] ?? ''), r.placeholder), minHeight: 44 }}
              />
            </label>
          ))}
        </div>
        {autoTraining.partial && trainingKcal == null && (
          <span data-cb="lea-diary-note" style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
            🩺 Дневник: ≈{autoTraining.kcal} ккал/сут (кардио-часть за {autoTraining.windowDays} дн).{' '}
            {autoTraining.note}
          </span>
        )}
        <div data-cb="lea-src-note" style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
          «Из плана», «из профиля» и «из дневника» подставляются автоматически, «вручную» — то, что вы ввели сами. Трен.
          расход авто берётся только из кардио-дневника (MET-оценки): перевести sRPE в ккал без выдуманного коэффициента
          нельзя, поэтому силовую часть введите вручную. Чек-лист RED-S подставляет число пунктов автоматически; ручное
          число имеет приоритет.
        </div>
        <Badge>{lea.source}</Badge>
      </div>

      {/* 8.7 — сон */}
      <div data-cb="measure-sleep" style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 8 }}>
        <Highlight>😴 Сон</Highlight>
        <Line tone={sleep.level === 'ok' ? 'ok' : sleep.level === 'unknown' ? 'warn' : 'danger'}>{sleep.reason}</Line>
        {sleep.blockHardSession ? <span style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>⛔ {sleep.advice}</span> : null}
      </div>

      {/* 8.8 — тепло */}
      <div data-cb="measure-heat" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <Highlight>🌡️ Тепловой протокол</Highlight>
        <Line tone={heat.gate.blocked ? 'warn' : 'ok'}>
          Ступень: {heat.label} · {heat.sessionMin} мин при {heat.tempC} °C / {heat.humidityPct}% ВВ
        </Line>
        {heat.gate.reasons.map((r, i) => (
          <Line key={i} tone="warn">
            {r}
          </Line>
        ))}
        <span style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>{heat.hydration}</span>
        {/* Э5.6: доказательная база теплового протокола (раньше HEAT_EVIDENCE был мёртвым экспортом) */}
        <span data-cb="heat-evidence" style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
          {HEAT_EVIDENCE}
        </span>
      </div>

      {/* Э5.5 — журналы RMR и мощности: сигналы «весовых качелей» (weightCycleVerdict) */}
      <div data-cb="measure-cycle-signals" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
        <Highlight>📉 Весовые качели: RMR и мощность</Highlight>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <input
            aria-label="Дата RMR"
            data-cb="rmr-date"
            style={{ ...inp(rmrDate, 'ГГГГ-ММ-ДД'), flex: '1 1 130px' }}
            value={rmrDate}
            onChange={(e) => setRmrDate(e.target.value)}
          />
          <input
            aria-label="RMR ккал/сут"
            data-cb="rmr-kcal"
            inputMode="numeric"
            style={{ ...inp(rmrVal, 'ккал/сут'), flex: '1 1 90px' }}
            value={rmrVal}
            onChange={(e) => setRmrVal(e.target.value)}
          />
          <button
            data-cb="rmr-add"
            style={{ ...BTN, background: 'var(--success, #2ed573)', color: 'rgba(6,8,12,0.92)', border: 0, borderRadius: 'var(--ath-radius-sm, 10px)' }}
            onClick={() => {
              const ok = addRmr(rmrDate, Number(rmrVal.replace(',', '.')));
              if (!ok) {
                setWpMsg('⚠ Нужны дата и RMR 600–5000 ккал/сут');
                return;
              }
              setRmrDate('');
              setRmrVal('');
              setWpMsg('✅ RMR записан');
              setRmrRows(loadRmr());
            }}
          >
            ＋ RMR
          </button>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {/* Э5.5: у мощности своя дата — раньше запись уходила на дату RMR. */}
          <input
            aria-label="Дата мощности"
            data-cb="power-date"
            type="date"
            style={{ ...inp(pDate, 'ГГГГ-ММ-ДД'), flex: '1 1 130px' }}
            value={pDate}
            onChange={(e) => setPDate(e.target.value)}
          />
          <input
            aria-label="Мощность, Вт"
            data-cb="pwr-watts"
            inputMode="numeric"
            style={{ ...inp(pwrVal, 'Вт (макс.)'), flex: '1 1 90px' }}
            value={pwrVal}
            onChange={(e) => setPwrVal(e.target.value)}
          />
          <button
            data-cb="pwr-add"
            style={{ ...BTN, background: 'var(--info, #1e90ff)', color: 'rgba(6,8,12,0.92)', border: 0, borderRadius: 'var(--ath-radius-sm, 10px)' }}
            onClick={() => {
              const ok = addPower(pDate || localIsoDate(), Number(pwrVal.replace(',', '.')));
              if (!ok) {
                setWpMsg('⚠ Нужна мощность 30–2000 Вт');
                return;
              }
              setPDate('');
              setPwrVal('');
              setWpMsg('✅ Мощность записана');
              setPwrRows(loadPower());
            }}
          >
            ＋ Мощность
          </button>
        </div>
        {wpMsg ? (
          <div data-cb="wp-msg" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
            {wpMsg}
          </div>
        ) : null}
        <div data-cb="cycle-verdict" style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>
          {cycleVerdict.level === 'danger' ? '⛔' : cycleVerdict.level === 'watch' ? '⚠' : '✅'}{' '}
          {cycleVerdict.signals.join(' · ')}
        </div>
        <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>{cycleVerdict.source}</span>
      </div>
    </SectionCard>
  );
};
