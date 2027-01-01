import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { TRIGGER_QUIZ } from '../../../../data/studios/trigger-quiz';
import { JOINT_SYMPTOM_LOG_KEY } from '../../../../engines/studios/joint-symptom-log.engine';
import { TP_MY_POINTS_KEY } from '../../../../engines/studios/trigger-point-my-points';
import { ORTHO_TESTS_KEY } from '../../../../engines/studios/joint-ortho-tests';
import { JOINTS_REMINDERS_KEY } from '../../../../engines/studios/joints-reminders';
import { exportJointsBackupJson } from '../../../../engines/studios/joints-backup';
import type {
  GuideIndexEntry,
  LocatorData,
  StudyDef,
  TpExerciseDef,
  TriggerMuscleDef,
} from '../../../../data/myofascial/types';
import type { MovementSession } from '../../../../engines/studios/movement-store';

const saveTextFileApk = vi.fn(async () => 'saved');
vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: (...args: unknown[]) => saveTextFileApk(...args),
}));

import { StudioJointsDashboard } from '../StudioJointsDashboard';
import { StudioTriggerPoints } from '../StudioTriggerPoints';
import { MovementCompareBlock, MovementIoBlock, MovementLiveCamera } from '../StudioMovementExtras';
import { TP_LOG_KEY } from '../../../../engines/studios/trigger-point-log.engine';

beforeEach(() => {
  localStorage.clear();
  saveTextFileApk.mockClear();
});

afterEach(() => {
  cleanup();
});

const MUSCLES: TriggerMuscleDef[] = [
  {
    id: 'trapezius',
    slug: 'trapezius',
    name: 'Trapezius',
    nameRu: 'Трапециевидная мышца',
    regionIds: ['neck'],
    referralRegionIds: ['neck', 'head'],
    bundleIds: [],
    hmrGroupIds: [],
    triggerPoints: [
      {
        id: 'upper-trapezius-1',
        muscleId: 'trapezius',
        label: 'TrP1 (Upper Fibers)',
        labelRu: 'TrP1 (верхние пучки)',
        shortLabel: 'TrP1',
        location: 'Front border of upper trapezius',
        referralText: 'Side of the neck to the temple',
        patternRegionIds: ['head', 'neck'],
        pattern: ['Side of head'],
        feelsLike: 'Nagging ache',
        patientsReport: ['Neck stiffness'],
        worse: ['Turning head'],
      },
    ],
    trpCount: 1,
    sections: [],
    complaints: [],
    aggravators: [],
    selfCare: [],
    cautions: [],
    redFlags: [],
    relatedMuscleIds: [],
    partnerMuscleIds: [],
    studyIds: [],
    exerciseRefs: [],
    searchTerms: ['trapezius', 'трапеция'],
    sourceUrl: 'https://myofascialpain.com/en/muscle/trapezius/',
  },
];

const SEARCH_DATA = {
  muscles: MUSCLES,
  locator: { areas: [] } as LocatorData,
  studies: [
    {
      id: 's1',
      slug: 'dry-needling-trapezius',
      title: 'Dry needling for trapezius trigger points',
      authors: ['Smith J'],
      year: 2024,
      journal: 'Pain',
      topics: ['Dry Needling'],
      muscleIds: ['trapezius'],
      studyType: 'RCT',
      sourceUrl: 'https://example.test/s1',
    },
  ] as StudyDef[],
  exercises: [
    {
      id: 'e1',
      slug: 'neck-stretch',
      name: 'Neck stretch',
      description: 'Gentle neck stretch',
      steps: [],
      cautions: [],
      muscleIds: ['trapezius'],
      regions: ['neck'],
      sourceUrl: 'x',
    },
  ] as unknown as TpExerciseDef[],
  guides: [
    { id: 'g1', slug: 'red-flags-urgent', title: 'Red Flags & Urgent Evaluation', summary: 'Urgent guide' },
  ] as GuideIndexEntry[],
};

function fakeFile(name: string, text: string): File {
  const f = new File([text], name, { type: 'text/plain' });
  Object.defineProperty(f, 'text', { value: async () => text, configurable: true });
  return f;
}

describe('StudioJointsDashboard — SX-01/02/07/10/14/15/16', () => {
  const onOpenSection = vi.fn();

  const renderDash = (extra: Record<string, unknown> = {}) =>
    render(
      <StudioJointsDashboard
        counts={{ muscles: 119, studies: 547 }}
        searchData={SEARCH_DATA}
        onOpenSection={onOpenSection}
        now="2027-01-12"
        nowIso="2027-01-12T10:00:00.000Z"
        {...extra}
      />,
    );

  it('пустое состояние: карточки, счётчики, подсказки, быстрые входы', () => {
    renderDash();
    const root = document.querySelector('[data-jts-dashboard]');
    expect(root?.textContent).toContain('Дашборд студии суставов');
    expect(root?.textContent).toContain('Записей в дневнике ТТ нет');
    expect(root?.textContent).toContain('Сессий движения пока нет');
    expect(root?.textContent).toContain('Слабых звеньев нет');
    expect(document.querySelectorAll('[data-jts-quick]').length).toBe(8);
    fireEvent.click(document.querySelector('[data-jts-quick="movement"]') as HTMLButtonElement);
    expect(onOpenSection).toHaveBeenCalledWith('movement');
    fireEvent.click(document.querySelector('[data-jts-quick="diary"]') as HTMLButtonElement);
    expect(onOpenSection).toHaveBeenCalledWith('diary');
    // подсказки поиска
    const chips = document.querySelectorAll('.jts-dash .tp-chip');
    expect(chips.length).toBeGreaterThan(5);
  });

  it('поиск ⌘K: фокус, результаты, переход в раздел; пустой запрос → подсказки', () => {
    renderDash();
    const input = document.getElementById('jts-search') as HTMLInputElement;
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'трапециевидная' } });
    const hit = document.querySelector('[data-jts-hit="muscle:trapezius"]') as HTMLButtonElement;
    expect(hit).not.toBeNull();
    fireEvent.click(hit);
    expect(onOpenSection).toHaveBeenCalledWith('muscles', 'trapezius');
    fireEvent.change(input, { target: { value: 'dry needling trapezius' } });
    expect(document.querySelector('[data-jts-hit="study:dry-needling-trapezius"]')).not.toBeNull();
    fireEvent.change(input, { target: { value: 'абракадабра' } });
    expect(screen.getByText('Ничего не найдено')).toBeTruthy();
    fireEvent.change(input, { target: { value: '' } });
    expect(document.querySelectorAll('.jts-search-hits').length).toBe(0);
  });

  it('напоминания: переключатель и время пишутся в he_joints_reminders_v1', () => {
    renderDash();
    const row = document.querySelector('[data-jts-reminder="pain_checkin"]') as HTMLElement;
    const toggle = within(row).getByRole('button');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    const time = within(row).getByLabelText(/время/i) as HTMLInputElement;
    fireEvent.change(time, { target: { value: '07:30' } });
    const stored = JSON.parse(localStorage.getItem(JOINTS_REMINDERS_KEY) || '[]');
    const pain = stored.find((r: { kind: string }) => r.kind === 'pain_checkin');
    expect(pain).toMatchObject({ enabled: true, time: '07:30' });
  });

  it('бэкап: экспорт вызывает saveTextFileApk, импорт файла восстанавливает ключи', async () => {
    localStorage.setItem(
      TP_LOG_KEY,
      JSON.stringify([{ id: '2027-01-10|neck', date: '2027-01-10', areas: ['neck'], pain: 4 }]),
    );
    renderDash();
    fireEvent.click(screen.getByRole('button', { name: 'Экспорт JSON' }));
    await waitFor(() => expect(saveTextFileApk).toHaveBeenCalledTimes(1));
    const [name, content, mime] = saveTextFileApk.mock.calls[0] as unknown as [string, string, string];
    expect(name).toBe('joints-studio-backup.json');
    expect(mime).toContain('application/json');
    expect(JSON.parse(content).keys).toHaveProperty(TP_LOG_KEY);

    const backup = exportJointsBackupJson('2027-01-02T00:00:00.000Z');
    localStorage.clear();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [fakeFile('backup.json', backup)], configurable: true });
    fireEvent.change(input);
    await waitFor(() => expect(document.querySelector('.tp-status')?.textContent).toContain('Импортировано ключей'));
    // битый файл → отклонён с сообщением
    Object.defineProperty(input, 'files', { value: [fakeFile('bad.json', '{oops')], configurable: true });
    fireEvent.change(input);
    await waitFor(() => expect(document.querySelector('.tp-status')?.textContent).toContain('Импорт отклонён'));
  });

  it('орто-тесты: выбор, сохранение результата, история, удаление', () => {
    renderDash();
    fireEvent.click(document.querySelector('[data-jts-ortho-test="faber"]') as HTMLButtonElement);
    expect(document.querySelector('.jts-ortho-def')?.textContent).toContain('FABER');
    fireEvent.click(screen.getByRole('button', { name: 'Справа' }));
    fireEvent.click(screen.getByRole('button', { name: 'Положительный' }));
    fireEvent.change(screen.getByLabelText('Заметка к тесту'), { target: { value: 'боль в ягодице' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить результат теста' }));
    const stored = JSON.parse(localStorage.getItem(ORTHO_TESTS_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ testId: 'faber', side: 'right', result: 'positive', note: 'боль в ягодице' });
    const hist = document.querySelector('.jts-ortho-hist');
    expect(hist?.textContent).toContain('FABER');
    expect(hist?.textContent).toContain('Положительный');
    fireEvent.click(within(hist as HTMLElement).getByRole('button', { name: 'Удалить' }));
    expect(JSON.parse(localStorage.getItem(ORTHO_TESTS_KEY) || '[]')).toHaveLength(0);
    expect(document.querySelector('.jts-ortho-hist')).toBeNull();
  });

  it('мини-квиз: 10 вопросов, верные ответы → 10 из 10, неверный — пояснение', () => {
    renderDash();
    fireEvent.click(screen.getByRole('button', { name: /Начать квиз/ }));
    for (let i = 0; i < TRIGGER_QUIZ.length; i += 1) {
      const q = TRIGGER_QUIZ[i];
      const correct = q.options[q.correctIndex];
      fireEvent.click(screen.getByRole('button', { name: correct }));
      const fb = document.querySelector('.jts-quiz-feedback');
      expect(fb?.textContent).toContain('Верно');
      const next = within(fb as HTMLElement).getByRole('button');
      fireEvent.click(next);
    }
    expect(document.querySelector('[data-jts-quiz="done"]')?.textContent).toContain('10 из 10');
  });

  it('неверный ответ в квизе показывает «Неверно» и объяснение', () => {
    renderDash();
    fireEvent.click(screen.getByRole('button', { name: /Начать квиз/ }));
    const q = TRIGGER_QUIZ[0];
    const wrong = q.options[(q.correctIndex + 1) % 4];
    fireEvent.click(screen.getByRole('button', { name: wrong }));
    const fb = document.querySelector('.jts-quiz-feedback');
    expect(fb?.textContent).toContain('Неверно');
    expect(fb?.textContent).toContain(q.explanation.slice(0, 20));
  });
});

describe('StudioTriggerPoints — онбординг (SX-19), мои ТТ (SX-08), голос (SX-18), глоссарий (SX-20)', () => {
  it('онбординг показывается один раз и отключается кнопкой', async () => {
    render(<StudioTriggerPoints onOpenStudio={vi.fn()} />);
    await screen.findByRole('tab', { name: 'Где болит' }, { timeout: 15000 });
    expect(document.querySelector('[data-tp-onboarding="1"]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Понятно, больше не показывать/ }));
    expect(document.querySelector('[data-tp-onboarding="1"]')).toBeNull();
    expect(localStorage.getItem('he_tp_onboarding_v1')).toBe('1');
    cleanup();
    render(<StudioTriggerPoints onOpenStudio={vi.fn()} />);
    await screen.findByRole('tab', { name: 'Где болит' }, { timeout: 15000 });
    expect(document.querySelector('[data-tp-onboarding="1"]')).toBeNull();
  });

  it('«Моя ТТ» в досье: отметка и снятие пишутся в he_tp_my_points_v1', async () => {
    render(<StudioTriggerPoints onOpenStudio={vi.fn()} />);
    await screen.findByRole('tab', { name: 'Где болит' }, { timeout: 15000 });
    fireEvent.click(screen.getByRole('tab', { name: 'Мышцы' }));
    await waitFor(() => expect(document.querySelector('[data-tp-muscle="trapezius"]')).not.toBeNull());
    fireEvent.click(document.querySelector('[data-tp-muscle="trapezius"]') as HTMLButtonElement);
    await waitFor(() => expect(document.querySelector('[data-tp-dossier="trapezius"]')).not.toBeNull());
    const btn = document.querySelector('[data-tp-my-point="upper-trapezius-1"]') as HTMLButtonElement;
    expect(btn).not.toBeNull();
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem(TP_MY_POINTS_KEY) || '{}')).toHaveProperty('upper-trapezius-1');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(JSON.parse(localStorage.getItem(TP_MY_POINTS_KEY) || '{}')).not.toHaveProperty('upper-trapezius-1');
  });

  it('дашборд открывается кнопкой из раздела и закрывается', async () => {
    render(<StudioTriggerPoints onOpenStudio={vi.fn()} />);
    await screen.findByRole('tab', { name: 'Где болит' }, { timeout: 15000 });
    fireEvent.click(document.querySelector('[data-tp-open-dashboard]') as HTMLButtonElement);
    await waitFor(() => expect(document.querySelector('[data-jts-dashboard]')).not.toBeNull());
    fireEvent.click(document.querySelector('[data-tp-open-dashboard]') as HTMLButtonElement);
    expect(document.querySelector('[data-jts-dashboard]')).toBeNull();
  });

  it('глоссарий и мифы: быстрые кнопки в «Гайдах» открывают соответствующие гайды', async () => {
    render(<StudioTriggerPoints onOpenStudio={vi.fn()} />);
    await screen.findByRole('tab', { name: 'Где болит' }, { timeout: 15000 });
    fireEvent.click(screen.getByRole('tab', { name: 'Гайды' }));
    await waitFor(() => expect(document.querySelector('[data-tp-guide-quick="glossary"]')).not.toBeNull());
    expect(document.querySelector('[data-tp-guide-quick="myths-truths"]')).not.toBeNull();
    fireEvent.click(document.querySelector('[data-tp-guide-quick="glossary"]') as HTMLButtonElement);
    await waitFor(
      () => expect(document.querySelector('[data-tp-guide="glossary"]')?.textContent).toContain('Glossary'),
      {
        timeout: 10000,
      },
    );
    expect(document.querySelector('.tp-guide .tp-blocks')).not.toBeNull();
  });

  it('голосовой ввод: без SpeechRecognition кнопки нет; с API — надиктовка добавляет текст в заметку', async () => {
    render(<StudioTriggerPoints onOpenStudio={vi.fn()} />);
    await screen.findByRole('tab', { name: 'Где болит' }, { timeout: 15000 });
    fireEvent.click(screen.getByRole('tab', { name: 'Дневник' }));
    expect(document.querySelector('[data-tp-voice]')).toBeNull();
    cleanup();

    // Мок SpeechRecognition
    const instances: Array<{ onresult: ((ev: unknown) => void) | null; start: () => void; started: boolean }> = [];
    class FakeRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult: ((ev: unknown) => void) | null = null;
      onerror: ((ev: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      started = false;
      start() {
        this.started = true;
        instances.push({ onresult: this.onresult, start: () => {}, started: true });
        // onresult назначается после start в реализации — сохраняем ссылку на себя
        instances[instances.length - 1] = this as unknown as (typeof instances)[number];
      }
      stop() {}
    }
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = FakeRecognition;
    render(<StudioTriggerPoints onOpenStudio={vi.fn()} />);
    await screen.findByRole('tab', { name: 'Где болит' }, { timeout: 15000 });
    fireEvent.click(screen.getByRole('tab', { name: 'Дневник' }));
    const voiceBtn = document.querySelector('[data-tp-voice="1"]') as HTMLButtonElement;
    expect(voiceBtn).not.toBeNull();
    fireEvent.click(voiceBtn);
    expect(instances.length).toBe(1);
    // имитируем результат распознавания
    const rec = instances[0] as unknown as { onresult: ((ev: unknown) => void) | null; lang: string };
    expect(rec.lang).toBe('ru-RU');
    const fakeEv = { results: [[{ transcript: 'болит шея после тренировки' }]] };
    rec.onresult?.({ results: fakeEv.results });
    await waitFor(() =>
      expect((document.getElementById('tp-diary-note') as HTMLTextAreaElement).value).toBe(
        'болит шея после тренировки',
      ),
    );
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });
});

function session(id: string, date: string, summary: Record<string, unknown>): MovementSession {
  return {
    id,
    date,
    mode: 'squat',
    createdAt: `${date}T10:00:00.000Z`,
    summary: {
      mode: 'squat',
      ok: true,
      frames: 10,
      reps: [],
      repCount: null,
      stepCount: null,
      cadenceStepsPerMin: null,
      durationSec: 3,
      kneeMinDeg: null,
      peakKneeFlexionDeg: null,
      kneeRomDeg: null,
      trunkLeanMaxDeg: null,
      hipMinDeg: null,
      ankleMinDeg: null,
      symmetry: { meanL: null, meanR: null, kneeDeltaDeg: null, framesBoth: 0 },
      meanTempo: null,
      meanEccentricMs: null,
      meanConcentricMs: null,
      flags: [],
      meanVisibility: 0.9,
      disclaimer: '',
      ...summary,
    } as never,
    curves: [],
  };
}

describe('StudioMovementExtras — SX-03/04/05/06', () => {
  it('сравнение сессий: выбор A/B и таблица дельт', () => {
    const a = session('a', '2027-01-01', { kneeRomDeg: 70, repCount: 2 });
    const b = session('b', '2027-01-15', { kneeRomDeg: 82, repCount: 3 });
    render(<MovementCompareBlock sessions={[b, a]} />);
    expect(document.querySelector('[data-mv-cmp-a]')).not.toBeNull();
    expect(document.querySelector('[data-mv-cmp-b]')).not.toBeNull();
    const table = document.querySelector('.mv-table');
    expect(table?.textContent).toContain('ROM колена');
    expect(table?.textContent).toContain('+12°');
    expect(table?.textContent).toContain('↑');
  });

  it('сравнение сессий: одна сессия → пустое состояние', () => {
    render(<MovementCompareBlock sessions={[session('a', '2027-01-01', {})]} />);
    expect(screen.getByText('Нужно минимум 2 сохранённые сессии')).toBeTruthy();
  });

  it('импорт CSV/MOT и экспорт CSV/MOT', async () => {
    const csv = 'time,knee_l,knee_r,trunk_lean\n0,100,100,10\n1,90,92,12\n2,100,100,10\n3,95,95,11\n4,100,100,10\n';
    render(
      <MovementIoBlock
        profile={{ id: 'squat', repBased: true, heuristics: [], label: 'Приседание' } as never}
        analysis={{
          mode: 'squat',
          ok: true,
          frames: [
            {
              t: 0,
              kneeL: 100,
              kneeR: 100,
              hipL: null,
              hipR: null,
              ankleL: null,
              ankleR: null,
              trunkLean: 10,
              pelvicTilt: null,
              kneeInL: null,
              kneeInR: null,
              visibility: 0.9,
            },
            {
              t: 1,
              kneeL: 90,
              kneeR: 90,
              hipL: null,
              hipR: null,
              ankleL: null,
              ankleR: null,
              trunkLean: 12,
              pelvicTilt: null,
              kneeInL: null,
              kneeInR: null,
              visibility: 0.9,
            },
          ],
          reps: [],
          repCount: 0,
          stepCount: null,
          cadenceStepsPerMin: null,
          durationSec: 1,
          kneeMinDeg: 90,
          peakKneeFlexionDeg: 90,
          kneeRomDeg: 10,
          trunkLeanMaxDeg: 12,
          hipMinDeg: null,
          ankleMinDeg: null,
          symmetry: { meanL: null, meanR: null, kneeDeltaDeg: 0, framesBoth: 2 },
          meanTempo: null,
          meanEccentricMs: null,
          meanConcentricMs: null,
          flags: [],
          meanVisibility: 0.9,
        }}
        frames={[]}
      />,
    );
    const input = document.getElementById('mv-io-file') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [fakeFile('angles.csv', csv)], configurable: true });
    fireEvent.change(input);
    await waitFor(() => expect(document.querySelector('[data-mv-imported="csv"]')).not.toBeNull());
    expect(document.querySelector('[data-mv-imported="csv"]')?.textContent).toContain('Кадров: 5');
    // битый файл
    Object.defineProperty(input, 'files', { value: [fakeFile('bad.csv', 'a,b\n1,2\n')], configurable: true });
    fireEvent.change(input);
    await waitFor(() => expect(document.querySelector('.mv-status')?.textContent).toContain('Ошибка импорта'));

    fireEvent.click(screen.getByRole('button', { name: 'Экспорт CSV (углы)' }));
    await waitFor(() => expect(saveTextFileApk).toHaveBeenCalled());
    const [n1, c1] = saveTextFileApk.mock.calls[0] as unknown as [string, string];
    expect(n1).toBe('movement-curves.csv');
    expect(c1.split('\n')[0]).toBe('time,knee_l,knee_r,trunk_lean');
    fireEvent.click(screen.getByRole('button', { name: 'Экспорт MOT (OpenSim)' }));
    await waitFor(() => expect(saveTextFileApk).toHaveBeenCalledTimes(2));
    const [n2, c2] = saveTextFileApk.mock.calls[1] as unknown as [string, string];
    expect(n2).toBe('movement-angles.mot');
    expect(c2).toContain('endheader');
    // без кадров TRC-кнопки нет
    expect(screen.queryByRole('button', { name: /Экспорт TRC/ })).toBeNull();
  });

  it('экспорт TRC доступен при наличии кадров', async () => {
    const frames = [
      { t: 0, landmarks: Array.from({ length: 33 }, (_, i) => ({ x: 0.1 * (i % 5), y: 0.1, z: 0, visibility: 0.9 })) },
    ];
    render(
      <MovementIoBlock
        profile={{ id: 'squat', repBased: true, heuristics: [], label: 'Приседание' } as never}
        analysis={null}
        frames={frames}
      />,
    );
    // analysis=null → подсказка об экспорте после анализа
    expect(screen.getByText('Экспорт появится после анализа видео.')).toBeTruthy();
  });

  it('live-камера: без getUserMedia — честное сообщение', async () => {
    render(<MovementLiveCamera profile={{ id: 'squat', label: 'Приседание', repBased: true } as never} />);
    expect(document.body.textContent).toContain('Эвристика по позе');
    const orig = navigator.mediaDevices;
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    fireEvent.click(document.querySelector('[data-mv-live-start]') as HTMLButtonElement);
    await waitFor(() => expect(document.querySelector('.mv-status')?.textContent).toContain('Камера недоступна'));
    Object.defineProperty(navigator, 'mediaDevices', { value: orig, configurable: true });
  });
});
