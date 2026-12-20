/**
 * widget-push.ts — fire-and-forget обновление homescreen-виджетов (APK).
 *
 * Виджет «Тренировка» и «Тренировки недели» показывают снапшот, который
 * пересобирается только при push. После смены дня и завершения тренировки
 * без push они продолжали показывать «● Идёт»/старые подходы до фона или
 * монтирования Dashboard. web/TG — no-op (модуля виджетов нет).
 */
export function pushWorkoutAndTrainingWidgets(): void {
  void import('../../../native/widget-sync')
    .then((m) => {
      void m.pushWorkoutWidget();
      void m.pushTrainingWidget();
      // W2–W4: «Итоги»/«Серия»/«Рекорд» пересобирают summary_json из журнала
      // после завершения/старта тренировки (коалесцируется внутри push).
      const pushSummary = (m as { pushSummaryWidget?: () => Promise<boolean> }).pushSummaryWidget;
      if (typeof pushSummary === 'function') void pushSummary();
    })
    .catch(() => {
      /* web/TG — виджетов нет */
    });
}
