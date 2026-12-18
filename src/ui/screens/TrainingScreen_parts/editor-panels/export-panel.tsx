/**
 * editor-panels/export-panel.tsx — раскрывающаяся панель экспорта редактора программ.
 * Раньше группа из 9 контролов жила прямо в топбаре ProgramEditorView; теперь она
 * открывается по кнопке «📤 Экспорт» (progressive disclosure). Тексты, title/aria-label,
 * обработчики и disabled-условия контролов сохранены прежними.
 */
import React from 'react';
import { NumericDraftInput } from '../NumericDraftInput';

export interface EditorExportPanelProps {
  id?: string;
  exportBusy: string | null;
  plCycleMissing: boolean;
  icsHour: number;
  icsDur: number;
  onIcsHourChange: (v: number) => void;
  onIcsDurChange: (v: number) => void;
  onPrint: () => void;
  onHtml: () => void;
  onCsv: () => void;
  onXlsx: () => void;
  onJson: () => void;
  onIcs: () => void;
  onData: () => void;
}

const GROUP_LABEL_STYLE: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 800,
  color: 'rgba(255,255,255,0.55)',
  letterSpacing: 0.3,
  marginBottom: 6,
};

const GROUP_ROW_STYLE: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 4,
};

const exportBtnStyle = (color: string, dimmed: boolean): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 4,
  padding: '5px 10px',
  borderRadius: 8,
  cursor: 'pointer',
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.10)',
  color,
  fontSize: 11,
  fontWeight: 700,
  minHeight: 44,
  opacity: dimmed ? 0.55 : 1,
});

const ICS_FIELD_LABEL_STYLE: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  fontSize: 10,
  fontWeight: 600,
  color: 'rgba(255,255,255,0.65)',
  whiteSpace: 'nowrap',
};

export const EditorExportPanel: React.FC<EditorExportPanelProps> = ({
  id,
  exportBusy,
  plCycleMissing,
  icsHour,
  icsDur,
  onIcsHourChange,
  onIcsDurChange,
  onPrint,
  onHtml,
  onCsv,
  onXlsx,
  onJson,
  onIcs,
  onData,
}) => {
  const busy = exportBusy !== null;
  const weeksBlocked = busy || plCycleMissing;

  return (
    <div
      id={id}
      data-editor-export-panel="open"
      role="dialog"
      aria-label="Экспорт программы"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: '10px 12px',
        borderRadius: 14,
        background: 'linear-gradient(180deg, rgba(26,28,38,0.92), rgba(18,20,30,0.86))',
        border: '1px solid rgba(255,255,255,0.08)',
      }}
    >
      {plCycleMissing && (
        <span style={{ fontSize: 10, color: '#f59e0b', fontWeight: 700 }}>
          ⚠ Цикл не найден — недели CSV/XLSX/HTML/ICS недоступны
        </span>
      )}
      <div>
        <div style={GROUP_LABEL_STYLE}>📁 Файлы</div>
        <div style={GROUP_ROW_STYLE}>
          <button
            type="button"
            style={exportBtnStyle('#a78bfa', busy)}
            onClick={onPrint}
            disabled={busy}
            title="Печать / PDF (на APK — файл + Share)"
          >
            {exportBusy === 'print' ? '⏳ PDF' : '🖨 PDF'}
          </button>
          <button
            type="button"
            style={exportBtnStyle('#38bdf8', weeksBlocked)}
            disabled={weeksBlocked}
            title={
              plCycleMissing ? 'Цикл не найден — HTML-экспорт недоступен' : 'Скачать HTML файл для печати/отправки'
            }
            onClick={onHtml}
          >
            {exportBusy === 'html' ? '⏳ HTML' : '🖨 HTML'}
          </button>
          <button
            type="button"
            style={exportBtnStyle('#f59e0b', weeksBlocked)}
            disabled={weeksBlocked}
            title={
              plCycleMissing
                ? 'Цикл не найден — CSV-экспорт недель недоступен'
                : 'Скачать CSV (Неделя,День,Упражнение,Сеты×Повт,RIR,кг,%1RM,tempo)'
            }
            onClick={onCsv}
          >
            {exportBusy === 'csv' ? '⏳ CSV' : '📄 CSV'}
          </button>
          <button
            type="button"
            style={exportBtnStyle('#22c55e', weeksBlocked)}
            disabled={weeksBlocked}
            title={
              plCycleMissing
                ? 'Цикл не найден — XLSX-экспорт недель недоступен'
                : 'Скачать XLSX (лист Программа + Сводка)'
            }
            onClick={onXlsx}
          >
            {exportBusy === 'xlsx' ? '⏳ XLSX' : '📊 XLSX'}
          </button>
          <button
            type="button"
            style={exportBtnStyle('#a78bfa', busy)}
            disabled={busy}
            title="JSON для тренера (enriched + volume analysis)"
            onClick={onJson}
          >
            {exportBusy === 'json' ? '⏳ JSON' : '📤 JSON'}
          </button>
        </div>
      </div>

      <div>
        <div style={GROUP_LABEL_STYLE}>📅 Календарь (ICS)</div>
        <div style={GROUP_ROW_STYLE}>
          <label style={ICS_FIELD_LABEL_STYLE}>
            Час
            <NumericDraftInput
              value={icsHour}
              min={6}
              max={22}
              integer
              onCommit={(v) => {
                if (v !== undefined) onIcsHourChange(v);
              }}
              title="Час начала"
              ariaLabel="Час начала тренировки"
              style={{
                width: 44,
                padding: '4px 4px',
                fontSize: 11,
                minHeight: 44,
                borderRadius: 6,
                border: '1px solid rgba(255,255,255,0.12)',
                background: 'rgba(0,0,0,0.25)',
                color: '#fff',
                textAlign: 'center',
              }}
            />
          </label>
          <label style={ICS_FIELD_LABEL_STYLE}>
            Мин
            <NumericDraftInput
              value={icsDur}
              min={30}
              max={180}
              step={15}
              integer
              onCommit={(v) => {
                if (v !== undefined) onIcsDurChange(v);
              }}
              title="Длительность мин"
              ariaLabel="Длительность мин"
              style={{
                width: 50,
                padding: '4px 4px',
                fontSize: 11,
                minHeight: 44,
                borderRadius: 6,
                border: '1px solid rgba(255,255,255,0.12)',
                background: 'rgba(0,0,0,0.25)',
                color: '#fff',
                textAlign: 'center',
              }}
            />
          </label>
          <button
            type="button"
            style={exportBtnStyle('#00e68a', weeksBlocked)}
            disabled={weeksBlocked}
            title={plCycleMissing ? 'Цикл не найден — календарь собрать не из чего' : 'Скачать календарь (.ics)'}
            onClick={onIcs}
          >
            {exportBusy === 'ics' ? '⏳ ICS' : '📅 ICS'}
          </button>
        </div>
      </div>

      <div>
        <div style={GROUP_LABEL_STYLE}>🔗 Данные</div>
        <div style={GROUP_ROW_STYLE}>
          <button
            type="button"
            style={exportBtnStyle('rgba(255,255,255,0.60)', busy)}
            disabled={busy}
            title="Скопировать данные плана (JSON). Импорта по QR нет"
            onClick={onData}
          >
            {exportBusy === 'qr' ? '⏳ Данные' : '🔗 Данные'}
          </button>
          <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.50)', fontWeight: 600 }}>
            JSON в буфер; импорта по QR нет
          </span>
        </div>
      </div>
    </div>
  );
};
