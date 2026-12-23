/**
 * StrengthSportExportStep.tsx — шаг «Экспорт» конструктора ТА/стронг
 * (вынесено из StrengthSportConstructor.tsx без изменения разметки).
 */
import React from 'react';
import { syncStrengthSportToCloud } from '../../../engines/strength-sport/strength-sport-storage';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import { StrengthExportActions } from './StrengthExportActions';
import { StrengthPlansLibraryCard } from './StrengthPlansLibraryCard';
import { StrengthSportSeasonCard } from './StrengthSportSeasonCard';
import type { StrengthSportSeasonController } from './strength-sport-season-controller';
import { useSsT } from './strength-sport-i18n';
import { BTN, BTN_PRIMARY, Divider, SectionCard } from './StrengthUI';

export type StrengthSportExportStepProps = {
  plan: StrengthSportPlan | null;
  annual: any;
  msg: string;
  setMsg: (s: string) => void;
  clearMsgLater: (ms: number) => void;
  demoBanner: React.ReactNode;
  weightCutProtocol: React.ReactNode;
  demoAck: React.ReactNode;
  demoBlocked: boolean;
  exportToUserProgram: () => void;
  handleExportJson: () => void;
  handleCoachPackage: () => void;
  handleImportPlanFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  importPlanInputRef: React.MutableRefObject<HTMLInputElement | null>;
  handleLibraryLoad: (loaded: StrengthSportPlan) => boolean;
  handleLibraryDeleted: (id: string) => void;
  mode: any;
  weeks: number;
  annualCycleSel: string[] | null;
  meet2Date: string;
  setMeet2Date: React.Dispatch<React.SetStateAction<string>>;
  meet3Date: string;
  setMeet3Date: React.Dispatch<React.SetStateAction<string>>;
  season: StrengthSportSeasonController;
  navEmpty: React.ReactNode;
  navFooter: React.ReactNode;
};

export const StrengthSportExportStep: React.FC<StrengthSportExportStepProps> = ({
  plan,
  annual,
  msg,
  setMsg,
  clearMsgLater,
  demoBanner,
  weightCutProtocol,
  demoAck,
  demoBlocked,
  exportToUserProgram,
  handleExportJson,
  handleCoachPackage,
  handleImportPlanFile,
  importPlanInputRef,
  handleLibraryLoad,
  handleLibraryDeleted,
  mode,
  weeks,
  annualCycleSel,
  meet2Date,
  setMeet2Date,
  meet3Date,
  setMeet3Date,
  season,
  navEmpty,
  navFooter,
}) => {
  const { L } = useSsT();
  return (
    <div className="ss-pane" data-pane="export" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <StrengthPlansLibraryCard onLoad={handleLibraryLoad} onDeleted={handleLibraryDeleted} />
      {!plan && !annual && (
        <>
          <SectionCard icon="📤" title={L('Пока пусто')} subtitle={L('Соберите план — откроются файлы, печать и год')}>
            <div style={{ fontSize: 14, color: 'var(--text, #f8fafc)', textAlign: 'center', lineHeight: 1.55 }}>
              {L('Выдача строится после сборки плана на шаге «5 План».')}
            </div>
          </SectionCard>
          {navEmpty}
        </>
      )}
      {(plan || annual) && (
        <>
          <SectionCard
            icon="📤"
            title={L('Экспорт и шаринг')}
            subtitle={
              plan
                ? L(`${plan.weeks}нед · ${plan.patternId}`, `${plan.weeks}wks · ${plan.patternId}`)
                : L(`${(annual as any)?.totalWeeks ?? 0}нед год`, `${(annual as any)?.totalWeeks ?? 0}wks year`)
            }
            summary={plan ? L('CSV · XLSX · ICS · печать') : L('Год · сезон · ICS')}
          >
            {plan && (
              <>
                {demoBanner}
                {weightCutProtocol}
                {/* Общие 7 действий (buildStrengthSportReport(plan), buildStrengthPrintHtml/printHtmlApk,
                    shareStrengthDigest, copyOrShareText, CSV/XLSX/ICS) — в StrengthExportActions. */}
                <StrengthExportActions
                  plan={plan}
                  msg={msg}
                  setMsg={setMsg}
                  clearMsgLater={clearMsgLater}
                  demoBlocked={demoBlocked}
                  onDemoBlocked={() => {
                    setMsg(L('⚠ Подтвердите демо-веса — план на placeholder-базе'));
                    clearMsgLater(2400);
                  }}
                />
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(140px,1fr))',
                    gap: 8,
                    marginTop: 8,
                  }}
                >
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const r = await syncStrengthSportToCloud();
                        if (r.status === 'queued') {
                          setMsg(L('☁ Поставлено в очередь синхронизации'));
                          clearMsgLater(2400);
                        } else if (r.reason === 'not-configured') {
                          setMsg(L('☁ Облако не настроено в этой сборке'));
                          clearMsgLater(2600);
                        } else if (r.reason === 'error') {
                          setMsg(L('⚠ Ошибка синхронизации — попробуйте позже'));
                          clearMsgLater(3200);
                        } else {
                          setMsg(L('☁ Облако недоступно: войдите через Telegram или привяжите аккаунт'));
                          clearMsgLater(3000);
                        }
                      } catch {
                        setMsg(L('⚠ Ошибка синхронизации — попробуйте позже'));
                        clearMsgLater(3200);
                      }
                    }}
                    style={BTN}
                  >
                    {L('☁ В облако')}
                  </button>
                  <button
                    type="button"
                    onClick={exportToUserProgram}
                    disabled={demoBlocked}
                    title={demoBlocked ? L('Подтвердите демо-веса') : undefined}
                    style={{
                      ...BTN_PRIMARY,
                      opacity: demoBlocked ? 0.45 : 1,
                      cursor: demoBlocked ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {L('✦ В программу')}
                  </button>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(140px,1fr))',
                    gap: 8,
                    marginTop: 8,
                  }}
                >
                  <button type="button" data-ss="export-json" onClick={handleExportJson} style={BTN}>
                    📦 JSON
                  </button>
                  <button
                    type="button"
                    data-ss="export-coach"
                    onClick={handleCoachPackage}
                    disabled={demoBlocked}
                    title={demoBlocked ? L('Подтвердите демо-веса') : undefined}
                    style={{
                      ...BTN,
                      opacity: demoBlocked ? 0.45 : 1,
                      cursor: demoBlocked ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {L('🧑‍🏫 Пакет тренеру')}
                  </button>
                  <button
                    type="button"
                    data-ss="import-plan-btn"
                    onClick={() => {
                      try {
                        importPlanInputRef.current?.click();
                      } catch {}
                    }}
                    style={BTN}
                  >
                    {L('📥 Импорт плана')}
                  </button>
                  <input
                    ref={importPlanInputRef}
                    type="file"
                    accept=".json,.csv,text/csv,application/json"
                    data-import-plan
                    aria-label={L('Импорт плана JSON/CSV')}
                    style={{ display: 'none' }}
                    onChange={handleImportPlanFile}
                  />
                </div>
                {demoAck}
                <Divider />
              </>
            )}
            <StrengthSportSeasonCard
              season={season}
              plan={plan}
              mode={mode}
              annual={annual}
              annualCycleSel={annualCycleSel}
              meet2Date={meet2Date}
              setMeet2Date={setMeet2Date}
              meet3Date={meet3Date}
              setMeet3Date={setMeet3Date}
              weeks={weeks}
              setMsg={setMsg}
              clearMsgLater={clearMsgLater}
            />
          </SectionCard>
          {navFooter}
        </>
      )}
    </div>
  );
};
