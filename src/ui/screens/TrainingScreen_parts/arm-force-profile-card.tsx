import React, { useMemo, useRef, useState } from 'react';
import { isIsoDate, localIsoDate } from '../../../core/local-date';
import { saveCsvApk, saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { ARM_ES, armPick, useArmLang, type ArmLang } from '../../../data/arm-i18n';
import { armConsentGranted } from '../../../engines/arm/arm-consent';
import {
  ARM_FORCE_GRIPS,
  ARM_FORCE_PROFILE_DISCLAIMER,
  ARM_FORCE_PROFILE_EVIDENCE,
  ARM_FORCE_PROTOCOLS,
  buildArmForceProfileCsv,
  buildArmForceProfileJson,
  compareArmForceToTargets,
  loadArmForceProfile,
  parseArmForceProfileJson,
  removeArmForceProfileRecord,
  saveArmForceProfileMany,
  saveArmForceProfileRecord,
  summarizeArmForceProfile,
  type ArmForceGrip,
  type ArmForceProfileRecord,
  type ArmForceProtocolId,
  type ArmForceSide,
  type ArmForceTargets,
  type ArmForceTargetComparison,
} from '../../../engines/arm/arm-force-profile.engine';
import { ArmNotice } from './arm-ui-states';

/**
 * P1-1: карточка профиля силы ARM (изометрия 3×3 с / 3×20 с, хваты, L/R, тренд, план vs факт).
 * Данные — только через consent-гейт движка (arm-force-profile.engine); localStorage напрямую не читаем.
 * Стиль — av2-* классы и CSS-токены; без raw hex и запрещённых APK API.
 */

const IMPORT_MAX_BYTES = 200 * 1024;

/** Пары «RU-строка движка → EN»: ES берёт точный ключ словаря, без рискованного шаблонного матчинга. */
function pickEngine(locale: ArmLang, ru: string, en: string): string {
  if (locale === 'ru') return ru;
  if (locale === 'en') return en;
  const direct = ARM_ES[ru];
  if (direct != null) return direct;
  return ARM_ES[ru.replace(/\s+/g, ' ').trim()] ?? en;
}

function parseDecimalInput(raw: string): { empty: boolean; valid: boolean; value?: number } {
  const s = raw.trim().replace(',', '.');
  if (!s) return { empty: true, valid: true };
  const n = Number(s);
  if (!Number.isFinite(n)) return { empty: false, valid: false };
  return { empty: false, valid: true, value: n };
}

function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsText(file);
  });
}

export function ArmForceProfileCard(props: { onToast?: (msg: string) => void }) {
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);

  const [protocol, setProtocol] = useState<ArmForceProtocolId>('iso_3x3');
  const [grip, setGrip] = useState<ArmForceGrip>('pron');
  const [side, setSide] = useState<ArmForceSide>('right');
  const [dateIso, setDateIso] = useState<string>(() => localIsoDate());
  const [bodyWeightText, setBodyWeightText] = useState('');
  const [valueText, setValueText] = useState('');
  const [rfdText, setRfdText] = useState('');
  const [holdText, setHoldText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [targets, setTargets] = useState<ArmForceTargets>({});
  const [targetText, setTargetText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [msgTone, setMsgTone] = useState<'info' | 'ok' | 'warn' | 'danger'>('info');
  const [records, setRecords] = useState<ArmForceProfileRecord[]>(() => {
    try {
      return loadArmForceProfile();
    } catch {
      return [];
    }
  });
  const fileRef = useRef<HTMLInputElement | null>(null);
  const consent = armConsentGranted();

  const setNotice = (text: string, tone: 'info' | 'ok' | 'warn' | 'danger' = 'info') => {
    setMsg(text);
    setMsgTone(tone);
  };

  const protocolLabel = (id: ArmForceProtocolId) => {
    const def = ARM_FORCE_PROTOCOLS.find((p) => p.id === id);
    return def ? pickEngine(locale, def.labelRu, def.labelEn) : id;
  };
  const protocolFocus = (id: ArmForceProtocolId) => {
    const def = ARM_FORCE_PROTOCOLS.find((p) => p.id === id);
    return def ? pickEngine(locale, def.focusRu, def.focusEn) : '';
  };
  const gripLabel = (id: ArmForceGrip) => {
    const def = ARM_FORCE_GRIPS.find((g) => g.id === id);
    return def ? pickEngine(locale, def.labelRu, def.labelEn) : id;
  };
  const sideLabel = (s: ArmForceSide) => (s === 'left' ? t('Левая', 'Left') : t('Правая', 'Right'));
  const fmtKg = (v: number | null | undefined) => (v == null ? '—' : `${v} ${t('кг', 'kg')}`);
  const fmtPct = (v: number | null) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v}%`);

  const summary = useMemo(() => summarizeArmForceProfile(records), [records]);
  const comparisons = useMemo(() => compareArmForceToTargets(records, targets), [records, targets]);

  const syncTargetText = (g: ArmForceGrip, s: ArmForceSide) => {
    const cur = targets[g];
    const v = cur ? (s === 'left' ? cur.left : cur.right) : undefined;
    setTargetText(typeof v === 'number' ? String(v) : '');
  };
  const selectGrip = (g: ArmForceGrip) => {
    setGrip(g);
    syncTargetText(g, side);
  };
  const selectSide = (s: ArmForceSide) => {
    setSide(s);
    syncTargetText(grip, s);
  };

  const submit = () => {
    if (!armConsentGranted()) {
      setNotice(
        t(
          'Включите согласие на health-данные в Арм-диагностике, чтобы сохранять тесты силы.',
          'Enable health-data consent in Arm diagnostics to save strength tests.',
        ),
        'warn',
      );
      return;
    }
    const date = dateIso.trim();
    if (!date || !isIsoDate(date)) {
      setNotice(t('Укажите корректную дату теста (ГГГГ-ММ-ДД).', 'Enter a valid test date (YYYY-MM-DD).'), 'warn');
      return;
    }
    const v = parseDecimalInput(valueText);
    const rf = parseDecimalInput(rfdText);
    const hd = parseDecimalInput(holdText);
    const bw = parseDecimalInput(bodyWeightText);
    if (!v.valid || !rf.valid || !hd.valid || !bw.valid) {
      setNotice(t('Числа должны быть корректными (кг / кг/с / с).', 'Numbers must be valid (kg / kg/s / s).'), 'warn');
      return;
    }
    if (!v.empty && (v.value! < 1 || v.value! > 400)) {
      setNotice(t('Значение должно быть в диапазоне 1–400 кг.', 'Value must be within 1–400 kg.'), 'warn');
      return;
    }
    if (!rf.empty && (rf.value! < 0 || rf.value! > 5000)) {
      setNotice(t('RFD должно быть в диапазоне 0–5000 кг/с.', 'RFD must be within 0–5000 kg/s.'), 'warn');
      return;
    }
    if (!hd.empty && (hd.value! < 0 || hd.value! > 120)) {
      setNotice(t('Удержание должно быть в диапазоне 0–120 с.', 'Hold must be within 0–120 s.'), 'warn');
      return;
    }
    if (!bw.empty && (bw.value! < 25 || bw.value! > 350)) {
      setNotice(t('Вес тела должен быть в диапазоне 25–350 кг.', 'Body weight must be within 25–350 kg.'), 'warn');
      return;
    }
    if (v.empty && rf.empty && hd.empty) {
      setNotice(
        t('Укажите хотя бы одно: значение кг, RFD или удержание с.', 'Enter at least one of: value kg, RFD or hold s.'),
        'warn',
      );
      return;
    }
    if (noteText.trim().length > 200) {
      setNotice(t('Заметка — не более 200 символов.', 'Note must be at most 200 characters.'), 'warn');
      return;
    }
    const record: ArmForceProfileRecord = {
      id: `arm-fp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      dateIso: date,
      protocol,
      grip,
      side,
      ...(v.value !== undefined ? { valueKg: v.value } : {}),
      ...(rf.value !== undefined ? { rfdKgPerSec: rf.value } : {}),
      ...(hd.value !== undefined ? { holdSec: hd.value } : {}),
      ...(bw.value !== undefined ? { bodyWeightKg: bw.value } : {}),
      ...(noteText.trim() ? { note: noteText.trim() } : {}),
    };
    const saved = saveArmForceProfileRecord(record);
    if (saved.length === 0) {
      setNotice(
        t(
          'Не удалось сохранить тест (проверьте согласие/Storage).',
          'Could not save the test (check consent/storage).',
        ),
        'danger',
      );
      return;
    }
    setRecords(saved);
    setValueText('');
    setRfdText('');
    setHoldText('');
    setNoteText('');
    const m = t(
      `Тест сохранён: ${gripLabel(grip)} · ${sideLabel(side)} · ${protocolLabel(protocol)}.`,
      `Test saved: ${gripLabel(grip)} · ${sideLabel(side)} · ${protocolLabel(protocol)}.`,
    );
    setNotice(m, 'ok');
    props.onToast?.(m);
  };

  const removeRecord = (id: string) => {
    const next = removeArmForceProfileRecord(id);
    if (next) {
      setRecords(next);
      setNotice(t('Запись удалена.', 'Record deleted.'), 'ok');
    } else {
      setNotice(t('Не удалось удалить (согласие/Storage).', 'Could not delete (consent/storage).'), 'warn');
    }
  };

  const applyTarget = () => {
    const p = parseDecimalInput(targetText);
    if (!p.valid) {
      setNotice(t('Цель должна быть числом (кг).', 'Target must be a number (kg).'), 'warn');
      return;
    }
    if (p.empty) {
      setTargets((prev) => {
        const next: ArmForceTargets = { ...prev };
        const cur = { ...(next[grip] || {}) };
        if (side === 'left') delete cur.left;
        else delete cur.right;
        if (cur.left === undefined && cur.right === undefined) delete next[grip];
        else next[grip] = cur;
        return next;
      });
      setNotice(t('Цель для выбранного хвата/стороны снята.', 'Target removed for the selected grip/side.'), 'info');
      return;
    }
    if (p.value === undefined || p.value <= 0) {
      setNotice(t('Цель должна быть больше 0 кг.', 'Target must be greater than 0 kg.'), 'warn');
      return;
    }
    const targetKg = Math.round(p.value * 10) / 10;
    setTargets((prev) => {
      const next: ArmForceTargets = { ...prev };
      const cur = { ...(next[grip] || {}) };
      if (side === 'left') cur.left = targetKg;
      else cur.right = targetKg;
      next[grip] = { ...cur, protocol };
      return next;
    });
    const m = t(
      `Цель задана: ${gripLabel(grip)} · ${sideLabel(side)} — ${targetKg} кг.`,
      `Target set: ${gripLabel(grip)} · ${sideLabel(side)} — ${targetKg} kg.`,
    );
    setNotice(m, 'info');
  };

  const clearTargets = () => {
    setTargets({});
    setTargetText('');
    setNotice(t('Цели сброшены.', 'Targets cleared.'), 'info');
  };

  const targetLabel = (c: ArmForceTargetComparison) => {
    if (locale === 'ru') return c.label;
    // EN/ES-строка эквивалентна RU `c.label`: хват · сторона (+ протокол цели, если задан): факт / цель (%).
    const targetProto = targets[c.grip]?.protocol;
    const protoDef = targetProto ? ARM_FORCE_PROTOCOLS.find((p) => p.id === targetProto) : undefined;
    const protoNote = protoDef ? ` (${pickEngine(locale, protoDef.labelRu, protoDef.labelEn)})` : '';
    const base = `${gripLabel(c.grip)} · ${sideLabel(c.side)}${protoNote}: `;
    const kg = pickEngine(locale, 'кг', 'kg');
    const targetWord = pickEngine(locale, 'цель', 'target');
    if (c.latestKg == null || c.deltaPct == null)
      return `${base}${pickEngine(locale, 'нет данных', 'no data')} (${targetWord} ${c.targetKg} ${kg})`;
    return `${base}${c.latestKg} ${kg} / ${targetWord} ${c.targetKg} ${kg} (${c.deltaPct > 0 ? '+' : ''}${c.deltaPct}%)`;
  };

  const exportCsv = async () => {
    try {
      const out = await saveCsvApk('arm-force-profile.csv', buildArmForceProfileCsv(records));
      const m = `CSV: ${armPick(locale, shareOutcomeLabel(out, 'ru'), shareOutcomeLabel(out, 'en'))}.`;
      setNotice(m, out === 'failed' ? 'warn' : 'ok');
      props.onToast?.(m);
    } catch (e: any) {
      setNotice(
        t(`Ошибка экспорта CSV: ${String(e?.message || e)}`, `CSV export error: ${String(e?.message || e)}`),
        'danger',
      );
    }
  };

  const exportJson = async () => {
    try {
      const out = await saveTextFileApk(
        'arm-force-profile.json',
        buildArmForceProfileJson(records),
        'application/json',
      );
      const m = `JSON: ${armPick(locale, shareOutcomeLabel(out, 'ru'), shareOutcomeLabel(out, 'en'))}.`;
      setNotice(m, out === 'failed' ? 'warn' : 'ok');
      props.onToast?.(m);
    } catch (e: any) {
      setNotice(
        t(`Ошибка экспорта JSON: ${String(e?.message || e)}`, `JSON export error: ${String(e?.message || e)}`),
        'danger',
      );
    }
  };

  const importFile = async (file: File | null) => {
    if (!file) return;
    if (file.size > IMPORT_MAX_BYTES) {
      setNotice(t('Файл больше 200 КБ — импорт отклонён.', 'File is larger than 200 KB — import rejected.'), 'warn');
      return;
    }
    if (!armConsentGranted()) {
      setNotice(
        t(
          'Включите согласие на health-данные в Арм-диагностике, чтобы импортировать профиль силы.',
          'Enable health-data consent in Arm diagnostics to import the strength profile.',
        ),
        'warn',
      );
      return;
    }
    let text = '';
    try {
      text = await readFileText(file);
    } catch {
      setNotice(t('Не удалось прочитать файл.', 'Could not read the file.'), 'danger');
      return;
    }
    const parsed = parseArmForceProfileJson(text);
    if (parsed.records.length === 0) {
      setNotice(
        parsed.rejected > 0
          ? t(`Импорт: принято 0, отклонено ${parsed.rejected}.`, `Import: accepted 0, rejected ${parsed.rejected}.`)
          : t('В файле не найдено записей профиля силы.', 'No strength profile records found in the file.'),
        'warn',
      );
      return;
    }
    const saved = saveArmForceProfileMany(parsed.records);
    if (saved.length === 0) {
      setNotice(
        t(
          'Не удалось сохранить импортированные записи (согласие/Storage).',
          'Could not save imported records (consent/storage).',
        ),
        'danger',
      );
      return;
    }
    setRecords(saved);
    const m = t(
      `Импорт: принято ${parsed.records.length}, отклонено ${parsed.rejected}.`,
      `Import: accepted ${parsed.records.length}, rejected ${parsed.rejected}.`,
    );
    setNotice(m, parsed.rejected > 0 ? 'warn' : 'ok');
    props.onToast?.(m);
  };

  const selectedProtocolFocus = protocolFocus(protocol);

  return (
    <div className="av2-card" data-arm="force-profile-card">
      <div className="av2-row av2-row-between">
        <h3 className="av2-card-title" style={{ margin: 0 }}>
          {t('Профиль силы · изометрия', 'Strength profile · isometric')}
        </h3>
        <span className="av2-sub">
          {t('Записей', 'Records')}: {records.length}
        </span>
      </div>
      <p className="av2-sub">
        {t(
          'Тесты 3×3 с (сила/RFD) и 3×20 с (выносливость хвата): L/R, хваты, тренд и план vs факт. Наблюдение/практика, не норматив.',
          'Tests 3×3 s (strength/RFD) and 3×20 s (grip endurance): L/R, grips, trend and plan vs fact. Observation/practice, not a normative.',
        )}
      </p>
      {!consent ? (
        <ArmNotice tone="warn">
          {t(
            'Включите согласие на health-данные в Арм-диагностике, чтобы сохранять и видеть профиль силы.',
            'Enable health-data consent in Arm diagnostics to save and view your strength profile.',
          )}
        </ArmNotice>
      ) : null}

      <div className="av2-stack" style={{ marginTop: 8 }}>
        <div className="av2-field">
          <span className="av2-label">{t('Протокол теста', 'Test protocol')}</span>
          <div className="av2-row" role="group" aria-label={t('Протокол теста', 'Test protocol')}>
            {ARM_FORCE_PROTOCOLS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="av2-chip"
                aria-pressed={protocol === p.id}
                title={pickEngine(locale, p.focusRu, p.focusEn)}
                onClick={() => setProtocol(p.id)}
              >
                {pickEngine(locale, p.labelRu, p.labelEn)}
              </button>
            ))}
          </div>
          {selectedProtocolFocus ? <span className="av2-hint">{selectedProtocolFocus}</span> : null}
        </div>

        <div className="av2-field">
          <span className="av2-label">{t('Хват / вектор', 'Grip / vector')}</span>
          <div className="av2-row" role="group" aria-label={t('Хват / вектор', 'Grip / vector')}>
            {ARM_FORCE_GRIPS.map((g) => (
              <button
                key={g.id}
                type="button"
                className="av2-chip"
                aria-pressed={grip === g.id}
                onClick={() => selectGrip(g.id)}
              >
                {pickEngine(locale, g.labelRu, g.labelEn)}
              </button>
            ))}
          </div>
        </div>

        <div className="av2-field">
          <span className="av2-label">{t('Сторона', 'Side')}</span>
          <div className="av2-row" role="group" aria-label={t('Сторона', 'Side')}>
            {(['left', 'right'] as const).map((s) => (
              <button
                key={s}
                type="button"
                className="av2-chip"
                aria-pressed={side === s}
                onClick={() => selectSide(s)}
              >
                {sideLabel(s)}
              </button>
            ))}
          </div>
        </div>

        <div className="av2-grid2">
          <label className="av2-field">
            <span className="av2-label">{t('Дата теста', 'Test date')}</span>
            <input
              className="av2-input"
              type="date"
              value={dateIso}
              onChange={(e) => setDateIso(e.target.value)}
              aria-label={t('Дата теста', 'Test date')}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{t('Вес тела, кг', 'Body weight, kg')}</span>
            <input
              className="av2-input"
              inputMode="decimal"
              value={bodyWeightText}
              onChange={(e) => setBodyWeightText(e.target.value)}
              placeholder={t('необязательно', 'optional')}
              aria-label={t('Вес тела, кг', 'Body weight, kg')}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{t('Значение, кг', 'Value, kg')}</span>
            <input
              className="av2-input"
              inputMode="decimal"
              value={valueText}
              onChange={(e) => setValueText(e.target.value)}
              placeholder="1–400"
              aria-label={t('Значение, кг', 'Value, kg')}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{t('RFD, кг/с', 'RFD, kg/s')}</span>
            <input
              className="av2-input"
              inputMode="decimal"
              value={rfdText}
              onChange={(e) => setRfdText(e.target.value)}
              placeholder="0–5000"
              aria-label={t('RFD, кг/с', 'RFD, kg/s')}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{t('Удержание, с', 'Hold, s')}</span>
            <input
              className="av2-input"
              inputMode="decimal"
              value={holdText}
              onChange={(e) => setHoldText(e.target.value)}
              placeholder="0–120"
              aria-label={t('Удержание, с', 'Hold, s')}
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">{t('Заметка', 'Note')}</span>
            <input
              className="av2-input"
              value={noteText}
              maxLength={200}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder={t('до 200 символов', 'up to 200 chars')}
              aria-label={t('Заметка', 'Note')}
            />
          </label>
        </div>

        <div className="av2-row">
          <button type="button" className="av2-btn av2-btn-primary" onClick={submit}>
            {t('Сохранить тест', 'Save test')}
          </button>
        </div>
        {msg ? <ArmNotice tone={msgTone}>{msg}</ArmNotice> : null}
      </div>

      {summary.total > 0 ? (
        <div className="av2-summary-card" data-arm="force-profile-summary" style={{ marginTop: 12 }}>
          <div className="av2-summary-title">{t('Сводка по хватам', 'Summary by grip')}</div>
          <div className="av2-stack">
            {summary.grips.map((g) => {
              const gLabel = pickEngine(locale, g.labelRu, g.labelEn);
              return (
                <div key={g.grip} className="av2-stack" data-arm="force-profile-grip" style={{ gap: 4 }}>
                  <div className="av2-row av2-row-between">
                    <strong>{gLabel}</strong>
                    <span className="av2-hint">
                      L: {fmtKg(g.latestLeft)} · R: {fmtKg(g.latestRight)}
                    </span>
                  </div>
                  <div className="av2-hint">
                    {t('Лучшие', 'Best')}: L {fmtKg(g.bestLeft)} · R {fmtKg(g.bestRight)}
                  </div>
                  <div className="av2-hint">
                    {g.asymmetryPct != null
                      ? (() => {
                          const asymNote =
                            g.asymmetryPct > 10
                              ? armPick(
                                  locale,
                                  'наблюдение, не диагноз/не норматив',
                                  'observation, not a diagnosis/normative',
                                )
                              : armPick(locale, 'наблюдение', 'observation');
                          return t(
                            `Асимметрия L/R ${g.asymmetryPct}% — ${asymNote}`,
                            `L/R asymmetry ${g.asymmetryPct}% — ${g.asymmetryPct > 10 ? 'observation, not a diagnosis/normative' : 'observation'}`,
                          );
                        })()
                      : t(
                          'Асимметрия L/R: нет пары L/R одного протокола (наблюдение).',
                          'L/R asymmetry: no same-protocol L/R pair yet (observation).',
                        )}
                  </div>
                  {g.trendPct.left != null || g.trendPct.right != null ? (
                    <div className="av2-hint">
                      {t('Тренд', 'Trend')}: L {fmtPct(g.trendPct.left)} · R {fmtPct(g.trendPct.right)}
                    </div>
                  ) : null}
                  {Object.keys(g.latestByProtocol).length > 0 ? (
                    <div className="av2-hint">
                      {ARM_FORCE_PROTOCOLS.filter((p) => g.latestByProtocol[p.id])
                        .map((p) => {
                          const lp = g.latestByProtocol[p.id]!;
                          const pLabel = pickEngine(locale, p.labelRu, p.labelEn);
                          return `${pLabel}: L ${fmtKg(lp.left ?? null)} · R ${fmtKg(lp.right ?? null)}`;
                        })
                        .join(' | ')}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="av2-sub" style={{ marginTop: 8 }}>
          {t('Пока нет тестов — сохраните первый замер.', 'No tests yet — save your first measurement.')}
        </p>
      )}

      <div className="av2-summary-card" data-arm="force-profile-targets" style={{ marginTop: 8 }}>
        <div className="av2-summary-title">{t('План vs факт', 'Plan vs fact')}</div>
        <p className="av2-hint">
          {t(
            `Цель для: ${gripLabel(grip)} · ${sideLabel(side)} · ${protocolLabel(protocol)}`,
            `Target for: ${gripLabel(grip)} · ${sideLabel(side)} · ${protocolLabel(protocol)}`,
          )}
        </p>
        <div className="av2-row">
          <input
            className="av2-input"
            style={{ flex: '1 1 140px' }}
            inputMode="decimal"
            value={targetText}
            onChange={(e) => setTargetText(e.target.value)}
            placeholder={t('Цель, кг', 'Target, kg')}
            aria-label={t('Цель, кг', 'Target, kg')}
          />
          <button type="button" className="av2-btn" onClick={applyTarget}>
            {t('Задать цель', 'Set target')}
          </button>
          {comparisons.length > 0 ? (
            <button type="button" className="av2-btn av2-btn-ghost" onClick={clearTargets}>
              {t('Сбросить цели', 'Clear targets')}
            </button>
          ) : null}
        </div>
        {comparisons.length > 0 ? (
          <div className="av2-stack" style={{ marginTop: 8 }}>
            {comparisons.map((c) => (
              <div key={`${c.grip}-${c.side}`} className="av2-hint" data-arm="force-profile-compare">
                {targetLabel(c)}
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <details data-arm="force-profile-evidence" style={{ marginTop: 12 }}>
        <summary className="av2-label">
          {pickEngine(locale, ARM_FORCE_PROFILE_EVIDENCE.label, ARM_FORCE_PROFILE_EVIDENCE.labelEn)}
        </summary>
        <p className="av2-hint" style={{ marginTop: 6 }}>
          {pickEngine(
            locale,
            ARM_FORCE_PROFILE_DISCLAIMER,
            'observation/practice; no population norms; not a diagnosis; L/R asymmetry is a monitoring reference, not a medical threshold',
          )}
        </p>
        <ul className="av2-hint" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
          {ARM_FORCE_PROFILE_EVIDENCE.items.map((it) => (
            <li key={it.id}>
              {it.citation} — {pickEngine(locale, it.note, it.noteEn)}
            </li>
          ))}
        </ul>
      </details>

      <div data-arm="force-profile-history" style={{ marginTop: 12 }}>
        <span className="av2-label">{t('Последние записи', 'Recent records')}</span>
        {records.length > 0 ? (
          <div className="av2-stack" style={{ marginTop: 4 }}>
            {records.slice(0, 5).map((r) => (
              <div key={r.id} className="av2-row av2-row-between" data-arm="force-profile-row">
                <span className="av2-hint">
                  {r.dateIso} · {protocolLabel(r.protocol)} · {gripLabel(r.grip)} · {sideLabel(r.side)}
                  {typeof r.valueKg === 'number' ? ` · ${r.valueKg} ${t('кг', 'kg')}` : ''}
                  {typeof r.rfdKgPerSec === 'number' ? ` · RFD ${r.rfdKgPerSec} ${t('кг/с', 'kg/s')}` : ''}
                  {typeof r.holdSec === 'number' ? ` · ${t('удержание', 'hold')} ${r.holdSec} ${t('с', 's')}` : ''}
                  {typeof r.bodyWeightKg === 'number'
                    ? ` · ${t('вес тела', 'body weight')} ${r.bodyWeightKg} ${t('кг', 'kg')}`
                    : ''}
                  {r.note ? ` · ${r.note}` : ''}
                </span>
                <button
                  type="button"
                  className="av2-btn av2-btn-ghost"
                  aria-label={t(
                    `Удалить запись: ${gripLabel(r.grip)}, ${sideLabel(r.side)}, ${r.dateIso}`,
                    `Delete record: ${gripLabel(r.grip)}, ${sideLabel(r.side)}, ${r.dateIso}`,
                  )}
                  onClick={() => removeRecord(r.id)}
                >
                  {t('Удалить', 'Delete')}
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="av2-hint">{t('Записей пока нет.', 'No records yet.')}</p>
        )}
      </div>

      <div className="av2-row" style={{ marginTop: 12 }}>
        <button type="button" className="av2-btn" onClick={() => void exportCsv()}>
          {t('Экспорт CSV', 'CSV export')}
        </button>
        <button type="button" className="av2-btn" onClick={() => void exportJson()}>
          {t('Экспорт JSON', 'JSON export')}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          aria-label={t('Импорт JSON профиля силы', 'Import strength profile JSON')}
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0] || null;
            e.target.value = '';
            void importFile(f);
          }}
        />
        <button type="button" className="av2-btn" onClick={() => fileRef.current?.click()}>
          {t('Импорт JSON', 'Import JSON')}
        </button>
      </div>
    </div>
  );
}
