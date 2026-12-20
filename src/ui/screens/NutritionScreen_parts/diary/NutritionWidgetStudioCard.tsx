import React, { useState } from 'react';
import { isNativeWidgetHost, requestPinWidget } from '../../../../core/widget-bridge';
import { syncAllWidgets } from '../../../native/widget-sync';

/**
 * NutritionWidgetStudioCard — «Студия виджетов» в дневнике питания.
 *
 * Живое превью 4 размеров виджета «Питание» (4×1 полоса, 2×2 компакт,
 * 4×2 баланс, 3×5 полный) на реальных цифрах дня: ккал/цель/остаток,
 * Б/Ж/У факт/цель и прогресс-бары. Рядом — закрепление на рабочем столе
 * (`requestPinWidget('nutrition')`) и ручной синк (`syncAllWidgets()`).
 * Цель не задана — честно пишем «цель не задана», без 0% и выдуманных чисел.
 */

export interface NutritionWidgetStudioCardProps {
  dayTotals: { kcal: number; p: number; f: number; c: number };
  targets?: { kcal: number; protein: number; fats: number; carbs: number } | null;
}

type StatusTone = 'ok' | 'info' | 'error';

const PIN_REASON_RU: Record<string, string> = {
  'not-native': 'Виджеты доступны только в APK-версии',
  'not-supported': 'Лаунчер не поддерживает закрепление — добавьте виджет вручную',
  'api<26': 'Нужен Android 8.0+ — добавьте виджет вручную',
  'unknown-kind': 'Неизвестный виджет',
  error: 'Не удалось открыть диалог — добавьте виджет вручную',
};

const MACRO_COLORS = { p: '#60a5fa', f: '#fbbf24', c: '#fb923c' } as const;

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** 1380 → «1 380» (как в дневнике и на нативном виджете). */
function fmt(n: number): string {
  const v = Math.max(0, Math.round(num(n)));
  return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function pctOf(value: number, target: number): number | null {
  if (!(target > 0)) return null;
  return Math.min(100, Math.max(0, Math.round((value / target) * 100)));
}

const PreviewHeader: React.FC<{ title: string; badge?: string }> = ({ title, badge = 'HE · ПИТАНИЕ' }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, minWidth: 0 }}>
    <span
      style={{
        fontSize: 9,
        fontWeight: 800,
        letterSpacing: 0.4,
        textTransform: 'uppercase',
        color: 'rgba(255,255,255,0.45)',
        whiteSpace: 'nowrap',
      }}
    >
      {title}
    </span>
    <span
      style={{
        fontSize: 8.5,
        fontWeight: 800,
        letterSpacing: 0.5,
        color: 'var(--accent)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        minWidth: 0,
      }}
    >
      {badge}
    </span>
  </div>
);

const ProgressRing: React.FC<{
  pct: number | null;
  size: number;
  stroke: number;
  color: string;
  fontSize?: number;
}> = ({ pct, size, stroke, color, fontSize = 12 }) => {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const dash = pct == null ? 0 : (circ * pct) / 100;
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden
        style={{ display: 'block', transform: 'rotate(-90deg)' }}
      >
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth={stroke} />
        {pct != null && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${Math.max(0, circ - dash)}`}
          />
        )}
      </svg>
      <span
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize,
          fontWeight: 800,
          color: '#fff',
          fontVariantNumeric: 'tabular-nums',
          lineHeight: 1,
        }}
      >
        {pct == null ? '—' : `${pct}%`}
      </span>
    </div>
  );
};

export const NutritionWidgetStudioCard: React.FC<NutritionWidgetStudioCardProps> = ({ dayTotals, targets }) => {
  const [pinBusy, setPinBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [status, setStatus] = useState<{ text: string; tone: StatusTone } | null>(null);

  // В web/TG виджетов нет — показываем спокойное пояснение, а не обещание успеха.
  // typeof-проверка: в тестах мост могут замокать частично.
  const nativeHost = (() => {
    try {
      return typeof isNativeWidgetHost === 'function' ? !!isNativeWidgetHost() : null;
    } catch {
      return null;
    }
  })();

  const kcal = Math.round(num(dayTotals?.kcal));
  const p = Math.round(num(dayTotals?.p));
  const f = Math.round(num(dayTotals?.f));
  const c = Math.round(num(dayTotals?.c));

  const tKcal = Math.round(num(targets?.kcal));
  const tP = Math.round(num(targets?.protein));
  const tF = Math.round(num(targets?.fats));
  const tC = Math.round(num(targets?.carbs));

  const hasKcalTarget = tKcal > 0;
  const kcalPct = hasKcalTarget ? Math.min(100, Math.max(0, Math.round((kcal / tKcal) * 100))) : null;
  const pPct = pctOf(p, tP);
  const fPct = pctOf(f, tF);
  const cPct = pctOf(c, tC);

  const overKcal = hasKcalTarget && kcal > tKcal;
  const leftKcal = tKcal - kcal;
  const macrosRemain = [
    tP > 0 ? `Б ${Math.max(0, tP - p)}` : '',
    tF > 0 ? `Ж ${Math.max(0, tF - f)}` : '',
    tC > 0 ? `У ${Math.max(0, tC - c)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const summary = !hasKcalTarget
    ? kcal > 0
      ? `Съедено ${fmt(kcal)} ккал · цель не задана`
      : 'Добавьте еду · цель не задана'
    : leftKcal > 0
      ? `Осталось ${fmt(leftKcal)} ккал`
      : leftKcal === 0
        ? `Цель дня закрыта · ${fmt(tKcal)} ккал`
        : `Перебор ${fmt(-leftKcal)} ккал`;

  const stripSummary =
    hasKcalTarget && leftKcal > 0
      ? `Осталось ${fmt(leftKcal)} ккал${macrosRemain ? ` · ${macrosRemain}` : ''}`
      : summary;

  const macroLine = `Б ${fmt(p)}${tP > 0 ? `/${fmt(tP)}` : ''} · Ж ${fmt(f)}${tF > 0 ? `/${fmt(tF)}` : ''} · У ${fmt(c)}${tC > 0 ? `/${fmt(tC)}` : ''}`;
  const dayNote = kcal > 0 ? `Съедено ${fmt(kcal)} ккал · ${macroLine}` : 'Пока пусто — добавьте еду';

  const macroBars = [
    { key: 'Б', label: 'Белки', value: p, target: tP, pct: pPct, color: MACRO_COLORS.p },
    { key: 'Ж', label: 'Жиры', value: f, target: tF, pct: fPct, color: MACRO_COLORS.f },
    { key: 'У', label: 'Углеводы', value: c, target: tC, pct: cPct, color: MACRO_COLORS.c },
  ];

  const ringItems = [
    {
      key: 'kcal',
      label: 'Ккал',
      pct: kcalPct,
      color: overKcal ? '#ef4444' : 'var(--accent)',
      sub: hasKcalTarget ? `${fmt(kcal)}/${fmt(tKcal)}` : fmt(kcal),
    },
    {
      key: 'p',
      label: 'Б',
      pct: pPct,
      color: MACRO_COLORS.p,
      sub: tP > 0 ? `${fmt(p)}/${fmt(tP)}` : fmt(p),
    },
    {
      key: 'f',
      label: 'Ж',
      pct: fPct,
      color: MACRO_COLORS.f,
      sub: tF > 0 ? `${fmt(f)}/${fmt(tF)}` : fmt(f),
    },
    {
      key: 'c',
      label: 'У',
      pct: cPct,
      color: MACRO_COLORS.c,
      sub: tC > 0 ? `${fmt(c)}/${fmt(tC)}` : fmt(c),
    },
  ];

  const previewCard: React.CSSProperties = {
    minWidth: 0,
    maxWidth: '100%',
    padding: '10px 12px',
    borderRadius: 14,
    background: 'rgba(8, 10, 14, 0.55)',
    border: '1px solid rgba(255,255,255,0.08)',
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    boxSizing: 'border-box',
    overflow: 'hidden',
    color: '#fff',
  };

  const actionChip: React.CSSProperties = {
    width: 26,
    height: 26,
    borderRadius: 8,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'rgba(255,255,255,0.06)',
    border: '1px solid rgba(255,255,255,0.08)',
    fontSize: 11,
    fontWeight: 700,
  };

  const pin = async () => {
    if (pinBusy) return;
    setPinBusy(true);
    setStatus(null);
    try {
      const r = await requestPinWidget('nutrition');
      if (r?.requested) {
        setStatus({ text: 'Системный диалог открыт — подтвердите добавление', tone: 'ok' });
      } else {
        const reason = r?.reason || 'error';
        setStatus({
          text: PIN_REASON_RU[reason] ?? PIN_REASON_RU.error,
          tone: reason === 'not-native' ? 'info' : 'error',
        });
      }
    } catch {
      setStatus({ text: PIN_REASON_RU.error, tone: 'error' });
    } finally {
      setPinBusy(false);
    }
  };

  const refresh = async () => {
    if (syncing) return;
    setSyncing(true);
    setStatus(null);
    try {
      const result = await syncAllWidgets();
      if (nativeHost === false) {
        setStatus({ text: 'Виджеты доступны только в APK-версии', tone: 'info' });
      } else if (result?.nutritionOk === true) {
        setStatus({ text: 'Данные отправлены на виджеты', tone: 'ok' });
      } else {
        setStatus({ text: 'Не удалось обновить виджеты', tone: 'error' });
      }
    } catch {
      setStatus({ text: 'Не удалось обновить виджеты', tone: 'error' });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div
      className="nd-widget-studio"
      data-widget-studio="1"
      style={{
        padding: 12,
        borderRadius: 14,
        background: 'linear-gradient(135deg, rgba(255,255,255,0.045), rgba(255,255,255,0.015))',
        border: '1px solid rgba(255,255,255,0.08)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        minWidth: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <span
          aria-hidden
          style={{
            width: 28,
            height: 28,
            borderRadius: 9,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--accent-dim, rgba(255,255,255,0.06))',
            border: '1px solid var(--accent-line, rgba(255,255,255,0.1))',
            fontSize: 14,
          }}
        >
          📌
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', letterSpacing: -0.2, lineHeight: 1.15 }}>
            Студия виджетов
          </div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', marginTop: 2, lineHeight: 1.3 }}>
            Питание · 4 размера · без открытия приложения
          </div>
        </div>
      </div>

      <div
        className="nd-widget-preview-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
          gap: 8,
          minWidth: 0,
        }}
      >
        {/* 4×1 — полоса: ккал/цель, остаток и мини-действия */}
        <div data-widget-size="4x1" className="nd-widget-preview nd-widget-preview-4x1" style={previewCard}>
          <PreviewHeader title="4×1 · полоса" />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 800,
                  lineHeight: 1.15,
                  color: '#fff',
                  fontVariantNumeric: 'tabular-nums',
                  overflowWrap: 'anywhere',
                }}
              >
                {fmt(kcal)} / {hasKcalTarget ? fmt(tKcal) : '—'} ккал
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: 'rgba(255,255,255,0.68)',
                  marginTop: 3,
                  lineHeight: 1.35,
                  overflowWrap: 'anywhere',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {stripSummary}
              </div>
            </div>
            <div aria-hidden style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
              <span style={actionChip}>＋</span>
              <span style={actionChip}>💧</span>
            </div>
          </div>
          <div
            aria-hidden
            style={{ height: 5, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}
          >
            <div
              style={{
                height: '100%',
                width: `${kcalPct ?? 0}%`,
                background: overKcal ? '#ef4444' : 'var(--accent)',
                borderRadius: 999,
              }}
            />
          </div>
        </div>

        {/* 2×2 — компакт: кольцо/процент + Б/Ж/У */}
        <div data-widget-size="2x2" className="nd-widget-preview nd-widget-preview-2x2" style={previewCard}>
          <PreviewHeader title="2×2 · компакт" />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <ProgressRing
              pct={kcalPct}
              size={58}
              stroke={6}
              color={overKcal ? '#ef4444' : 'var(--accent)'}
              fontSize={12}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 800,
                  color: '#fff',
                  lineHeight: 1.15,
                  fontVariantNumeric: 'tabular-nums',
                  overflowWrap: 'anywhere',
                }}
              >
                {fmt(kcal)}{' '}
                <span style={{ fontSize: 10, fontWeight: 500, color: 'rgba(255,255,255,0.55)' }}>
                  {hasKcalTarget ? `из ${fmt(tKcal)} ккал` : 'ккал'}
                </span>
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: 'rgba(255,255,255,0.62)',
                  marginTop: 2,
                  lineHeight: 1.35,
                  overflowWrap: 'anywhere',
                }}
              >
                {hasKcalTarget ? summary : 'цель не задана'}
              </div>
            </div>
          </div>
          <div
            style={{
              fontSize: 10,
              fontWeight: 600,
              color: 'rgba(255,255,255,0.72)',
              lineHeight: 1.4,
              overflowWrap: 'anywhere',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {macroLine}
          </div>
        </div>

        {/* 4×2 — баланс дня: кольцо + Б/Ж/У + умные чипы */}
        <div data-widget-size="4x2" className="nd-widget-preview nd-widget-preview-4x2" style={previewCard}>
          <PreviewHeader title="4×2 · баланс" />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <ProgressRing
              pct={kcalPct}
              size={56}
              stroke={6}
              color={overKcal ? '#ef4444' : 'var(--accent)'}
              fontSize={12}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.55)', lineHeight: 1.3 }}>
                {hasKcalTarget ? `из ${fmt(tKcal)} ккал` : 'цель не задана'}
              </div>
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 800,
                  color: '#fff',
                  lineHeight: 1.1,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fmt(kcal)} <span style={{ fontSize: 10, fontWeight: 500, color: 'rgba(255,255,255,0.55)' }}>ккал</span>
              </div>
              <div
                style={{
                  fontSize: 10,
                  color: 'rgba(255,255,255,0.68)',
                  marginTop: 2,
                  lineHeight: 1.35,
                  overflowWrap: 'anywhere',
                }}
              >
                {summary}
              </div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
            {macroBars.map((m) => (
              <div key={m.key} style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 4 }}>
                  <span style={{ fontSize: 9.5, fontWeight: 800, color: m.color }}>{m.key}</span>
                  <span
                    style={{
                      fontSize: 9.5,
                      fontWeight: 700,
                      color: 'rgba(255,255,255,0.78)',
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {fmt(m.value)}
                    {m.target > 0 ? `/${fmt(m.target)}` : ''}
                  </span>
                </div>
                <div
                  aria-hidden
                  style={{
                    height: 4,
                    marginTop: 3,
                    borderRadius: 999,
                    background: 'rgba(255,255,255,0.08)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${m.pct ?? 0}%`,
                      background: m.color,
                      borderRadius: 999,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {['Обычный завтрак', 'Как вчера', '＋ Еда', '💧 +250'].map((chip) => (
              <span
                key={chip}
                style={{
                  padding: '4px 7px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  fontSize: 9.5,
                  fontWeight: 600,
                  color: 'rgba(255,255,255,0.78)',
                  maxWidth: '100%',
                  overflowWrap: 'anywhere',
                }}
              >
                {chip}
              </span>
            ))}
          </div>
        </div>

        {/* 3×5 — полный: круги КБЖУ, сводка, список-заглушка и действия */}
        <div data-widget-size="3x5" className="nd-widget-preview nd-widget-preview-3x5" style={previewCard}>
          <PreviewHeader title="3×5 · полный" />
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', minWidth: 0 }}>
            {['День', 'Неделя', 'Месяц'].map((period, idx) => (
              <span
                key={period}
                style={{
                  padding: '2px 7px',
                  borderRadius: 999,
                  fontSize: 9,
                  fontWeight: 700,
                  color: idx === 0 ? '#0b0e14' : 'rgba(255,255,255,0.65)',
                  background: idx === 0 ? 'var(--accent)' : 'rgba(255,255,255,0.06)',
                  border: idx === 0 ? '1px solid var(--accent)' : '1px solid rgba(255,255,255,0.08)',
                }}
              >
                {period}
              </span>
            ))}
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: 6,
              alignItems: 'start',
            }}
          >
            {ringItems.map((item) => (
              <div
                key={item.key}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, minWidth: 0 }}
              >
                <ProgressRing pct={item.pct} size={42} stroke={4} color={item.color} fontSize={9} />
                <div style={{ fontSize: 9, fontWeight: 800, color: item.color, letterSpacing: 0.4 }}>{item.label}</div>
                <div
                  style={{
                    fontSize: 9,
                    color: 'rgba(255,255,255,0.72)',
                    fontVariantNumeric: 'tabular-nums',
                    textAlign: 'center',
                    overflowWrap: 'anywhere',
                    lineHeight: 1.2,
                  }}
                >
                  {item.sub}
                </div>
              </div>
            ))}
          </div>
          <div
            style={{
              fontSize: 10,
              color: 'rgba(255,255,255,0.72)',
              lineHeight: 1.4,
              overflowWrap: 'anywhere',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {stripSummary}
          </div>
          <div
            style={{
              padding: '7px 9px',
              borderRadius: 10,
              border: '1px dashed rgba(255,255,255,0.14)',
              background: 'rgba(255,255,255,0.03)',
              fontSize: 10,
              fontWeight: 600,
              color: 'rgba(255,255,255,0.65)',
              lineHeight: 1.35,
              overflowWrap: 'anywhere',
            }}
          >
            {dayNote}
          </div>
          <div
            style={{
              padding: '6px 8px',
              borderRadius: 10,
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.08)',
              fontSize: 10,
              fontWeight: 700,
              color: 'rgba(255,255,255,0.8)',
              lineHeight: 1.35,
              overflowWrap: 'anywhere',
            }}
          >
            ＋ Еда · Скан · Фото
          </div>
        </div>
      </div>

      {nativeHost === false && (
        <div
          data-widget-non-native="1"
          style={{
            fontSize: 10,
            lineHeight: 1.4,
            color: 'rgba(255,255,255,0.55)',
            padding: '7px 10px',
            borderRadius: 10,
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          Виджеты доступны только в APK-версии
        </div>
      )}

      {status && (
        <div
          role="status"
          aria-live="polite"
          style={{
            fontSize: 11,
            lineHeight: 1.4,
            fontWeight: 600,
            color: status.tone === 'error' ? '#fca5a5' : 'rgba(255,255,255,0.82)',
            padding: '8px 10px',
            borderRadius: 10,
            background: status.tone === 'error' ? 'rgba(239,68,68,0.08)' : 'rgba(255,255,255,0.04)',
            border: `1px solid ${status.tone === 'error' ? 'rgba(239,68,68,0.22)' : 'rgba(255,255,255,0.08)'}`,
            overflowWrap: 'anywhere',
          }}
        >
          {status.text}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={pin}
          disabled={pinBusy}
          aria-label="📌 На стол — закрепить виджет «Питание»"
          className="nd-widget-pin"
          style={{
            flex: '1 1 140px',
            minHeight: 44,
            minWidth: 44,
            padding: '10px 12px',
            borderRadius: 12,
            border: '1px solid var(--accent)',
            background: 'var(--accent-dim, rgba(255,255,255,0.06))',
            color: 'var(--accent)',
            fontSize: 12,
            fontWeight: 800,
            cursor: pinBusy ? 'wait' : 'pointer',
            opacity: pinBusy ? 0.7 : 1,
          }}
        >
          {pinBusy ? 'Открываем диалог…' : '📌 На стол'}
        </button>
        <button
          type="button"
          onClick={refresh}
          disabled={syncing}
          aria-label="🔄 Обновить данные виджетов"
          className="nd-widget-refresh"
          style={{
            flex: '1 1 140px',
            minHeight: 44,
            minWidth: 44,
            padding: '10px 12px',
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(255,255,255,0.05)',
            color: 'rgba(255,255,255,0.86)',
            fontSize: 12,
            fontWeight: 700,
            cursor: syncing ? 'wait' : 'pointer',
            opacity: syncing ? 0.7 : 1,
          }}
        >
          {syncing ? 'Обновление…' : '🔄 Обновить данные'}
        </button>
      </div>

      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)', lineHeight: 1.45 }}>
        Размер, период, умные чипы и вода настраиваются на самом виджете (⚙/долгое нажатие)
      </div>
    </div>
  );
};
