/**
 * vbt-calc-tab.test.tsx — V-02/V-04: подписи источников MPV/e1RM и блок «Последний видео-разбор».
 * Проверяем: пустое состояние, поля последнего разбора (MPV, e1RM + метод/r², VL MCV/пик, темп,
 * trackQuality, «по видео-разбору»), live-обновление по событию хаба, предупреждение о низком качестве VL.
 */
import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { VBTCalcTab } from '../VBTCalcTab';
import { publishVideoHubResult } from '../../../../engines/cv/video-hub-bridge';

const TQ_OK = {
  detectionRate: 0.95,
  occludedPct: 2,
  meanConfidence: 0.9,
  spreadPct: 3.5,
  sourceMix: { LK: 1 },
  gapCount: 0,
};

describe('VBTCalcTab — V-02/V-04: источники и последний видео-разбор', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('пусто → честное «Видео-разборов пока нет»; подписи источников MPV/e1RM и vbtcoach-ориентир', () => {
    const { container } = render(<VBTCalcTab />);
    expect(screen.getByTestId('vbt-video-empty').textContent).toContain('Видео-разборов пока нет');
    const text = container.textContent || '';
    // V-02: формульная/ручная 1RM отделена от скоростной; канон LVP/MVT — pro/vbt.engine; vbtcoach — ориентир.
    expect(screen.getByTestId('vbt-e1rm-source').textContent).toContain('формульная/ручная оценка');
    expect(screen.getByTestId('vbt-lvp-table-note').textContent).toContain('ориентир');
    expect(screen.getByTestId('vbt-lvp-table-note').textContent).toContain('pro/vbt.engine.ts');
    expect(text).toContain('MPV — ориентир VBT');
    expect(text).toContain('a < −9.81 м/с² после пика');
    expect(text).toContain('vbtcoach');
    expect(text).toContain('ориентир');
  });

  it('e1RM по измеренной скорости: подписи источника (групповой/личный LVP) и MPV/шкала LVP', () => {
    localStorage.setItem(
      'he_vbt_tab_v1',
      JSON.stringify({
        lift: 'bench',
        intent: 'strength',
        e1RM: 120,
        measuredVelocity: 0.5,
        measuredWeight: 100,
        metric: 'mpv',
      }),
    );
    render(<VBTCalcTab />);
    const src = screen.getByTestId('vbt-e1rm-velocity-source').textContent || '';
    expect(src).toContain('e1RM по скорости (одиночная по LOAD_VELOCITY_PROFILE, pro/vbt.engine)');
    expect(src).toContain('таблицы vbtcoach — ориентир');
    const mpv = screen.getByTestId('vbt-mpv-source').textContent || '';
    expect(mpv).toContain('0.50 м/с');
    expect(mpv).toContain('MPV — средняя пропульсивная');
    expect(mpv).toContain('ориентир VBT');
    // Канонический LVP-прогноз pro/vbt.engine: bench 100 кг @ 0.5 м/с → 128.7 кг.
    expect(document.body.textContent).toContain('128.7 кг');
  });

  it('показывает последний видео-разбор: MPV, e1RM+метод/r², VL по MCV и пику, темп, трекинг, «по видео-разбору»', () => {
    publishVideoHubResult({
      sport: 'vbt',
      lift: 'bench',
      measured: true,
      ts: 1735400000000,
      mpvMps: 0.71,
      e1rmKg: 135.4,
      e1rmMethod: 'LVP',
      e1rmVelocityKg: 135.4,
      e1rmVelocityMethod: 'LVP',
      e1rmVelocityR2: 0.9823,
      vlByMcvPct: 18.4,
      vlByPeakPct: 12.6,
      tempoLabel: '1.6-0.3-0.8-0.4',
      trackQuality: TQ_OK,
      vlQuality: 'ok',
      barVelocity: 1.12,
    });
    render(<VBTCalcTab />);
    expect(screen.queryByTestId('vbt-video-empty')).toBeNull();
    const block = screen.getByTestId('vbt-video-report').textContent || '';
    expect(block).toContain('по видео-разбору');
    expect(block).toContain('0.71 м/с');
    expect(block).toContain('135.4 кг');
    expect(block).toContain('e1RM по скорости (LVP, r²=0.98)');
    expect(block).toContain('18.4%');
    expect(block).toContain('12.6%');
    expect(block).toContain('VL по MCV (primary)');
    expect(block).toContain('VL по пику');
    expect(block).toContain('1.6-0.3-0.8-0.4');
    expect(screen.getByTestId('vbt-video-quality').textContent).toContain('95% детекция');
    expect(screen.getByTestId('vbt-video-quality').textContent).toContain('ok');
    expect(block).toContain('vmax 1.12 м/с');
    expect(screen.queryByTestId('vbt-video-vl-warning')).toBeNull();
  });

  it('обновляется по событию хаба (cvAnalysis → вывод полей); формульная e1RM остаётся рядом; low VL → предупреждение', () => {
    render(<VBTCalcTab />);
    expect(screen.getByTestId('vbt-video-empty')).toBeTruthy();

    act(() => {
      publishVideoHubResult({
        sport: 'pl',
        lift: 'bench',
        measured: true,
        ts: 1735400001000,
        e1rmKg: 128.6, // формульная оценка — не перетирается
        cvAnalysis: {
          vbt: {
            mpvMps: 0.55,
            estimated1RMKg: 135.4,
            estimateMethod: 'LVP',
            estimateR2: 0.97,
            velocityLossPct: 17.2,
            trackQuality: { ...TQ_OK, detectionRate: 0.5 },
          },
          repAnalysis: {
            reps: [{ tempoLabel: '1.6-0.3-0.8-0.4' }],
            fatigueSummary: { vlByMcvPct: 17.2, vlByPeakPct: 11.9 },
          },
        },
      });
    });
    const block = screen.getByTestId('vbt-video-report').textContent || '';
    expect(block).toContain('0.55 м/с');
    expect(block).toContain('135.4 кг');
    expect(block).toContain('e1RM по скорости (LVP, r²=0.97)');
    expect(block).toContain('формульная оценка рядом: 128.6 кг');
    expect(block).toContain('17.2%');
    expect(block).toContain('11.9%');
    expect(block).toContain('1.6-0.3-0.8-0.4');
    expect(block).toContain('по видео-разбору');
    expect(screen.getByTestId('vbt-video-quality').textContent).toContain('50% детекция');
    expect(screen.getByTestId('vbt-video-quality').textContent).toContain('низкое');
    expect(screen.getByTestId('vbt-video-vl-warning').textContent).toContain('VL не принимается');
  });

  it('разбор без VBT-полей (старая запись) → честно «н/д» и подсказка переотправить', () => {
    publishVideoHubResult({ sport: 'pl', lift: 'squat', measured: true, ts: 1735400002000, barVelocity: 0.8 });
    render(<VBTCalcTab />);
    const block = screen.getByTestId('vbt-video-report').textContent || '';
    expect(block).toContain('н/д');
    expect(block).toContain('В разборе нет VBT-полей');
    expect(block).toContain('по видео-разбору');
  });
});
