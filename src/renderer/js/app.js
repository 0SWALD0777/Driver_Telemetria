/**
 * Punto de entrada del renderer. Inicializa la navegacion y cada modulo
 * de vista una unica vez al cargar la aplicacion.
 */
document.addEventListener('DOMContentLoaded', () => {
  AuthGate.init();
  Navigation.init();
  Dashboard.init();
  ModbusConfigView.init();
  VariablesView.init();
  LiveValuesView.init();
  RealtimeMonitorView.init();
  Navigation.showView('live-values');

  const footer = document.getElementById('sidebar-footer');
  if (footer && window.electronAPI && typeof window.electronAPI.getAppVersions === 'function') {
    const versions = window.electronAPI.getAppVersions();
    footer.textContent = `Electron ${versions.app}`;
  }

  if (window.electronAPI && typeof window.electronAPI.getModbusStatus === 'function') {
    window.electronAPI.getModbusStatus()
      .then((overview) => StatusIndicator.applyGlobalSummary(overview.summary))
      .catch(() => {});
  }
});

/**
 * Avisa a todas las pantallas que cambiaron las conexiones o variables
 * (alta, edicion, borrado, importacion), para que se recarguen: tabla de
 * conexiones (conteo de variables), tabla de variables (nombres de grupo),
 * columnas del monitor / valores en vivo y el dashboard.
 */
function notifyConfigChanged() {
  if (typeof ModbusConfigView !== 'undefined') ModbusConfigView.reload();
  if (typeof VariablesView !== 'undefined') VariablesView.reload();
  if (typeof RealtimeMonitorView !== 'undefined') RealtimeMonitorView.refreshColumns();
  if (typeof Dashboard !== 'undefined') Dashboard.refresh();
}
