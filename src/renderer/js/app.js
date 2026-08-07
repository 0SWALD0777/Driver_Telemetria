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
      .then((status) => StatusIndicator.applyGlobal(status.status, status.status === 'error' ? status.lastError : null))
      .catch(() => {});
  }
});
