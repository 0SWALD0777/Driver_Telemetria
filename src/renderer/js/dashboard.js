/**
 * Modulo Dashboard. Muestra un resumen del estado del sistema a partir de
 * modbus:get-status y variables:list. No crea su propio intervalo: se
 * refresca al entrar a la pantalla y, mientras la app corre, se apoya en
 * el unico ciclo de polling que ya mantiene el Monitor en tiempo real
 * (ver RealtimeMonitorView -> Dashboard.refresh()).
 */
const Dashboard = (() => {
  const STATUS_LABELS = {
    connected: 'Conectado',
    connecting: 'Conectando…',
    disconnected: 'Desconectado',
    error: 'Error de comunicación'
  };

  function render() {
    const container = document.querySelector('#view-dashboard .container-fluid');
    container.innerHTML = `
      <div class="row g-3">
        <div class="col-md-3 col-sm-6">
          <div class="stat-card">
            <div class="stat-label">Estado de conexión</div>
            <div class="d-flex align-items-center gap-2">
              <span class="status-dot status-disconnected" id="dash-status-dot"></span>
              <div class="stat-value" id="dash-connection-status">--</div>
            </div>
          </div>
        </div>
        <div class="col-md-3 col-sm-6">
          <div class="stat-card">
            <div class="stat-label">Dirección IP</div>
            <div class="stat-value" id="dash-ip">--</div>
          </div>
        </div>
        <div class="col-md-3 col-sm-6">
          <div class="stat-card">
            <div class="stat-label">Puerto</div>
            <div class="stat-value" id="dash-port">--</div>
          </div>
        </div>
        <div class="col-md-3 col-sm-6">
          <div class="stat-card">
            <div class="stat-label">Unit ID</div>
            <div class="stat-value" id="dash-unit-id">--</div>
          </div>
        </div>
        <div class="col-md-3 col-sm-6">
          <div class="stat-card">
            <div class="stat-label">Variables registradas</div>
            <div class="stat-value" id="dash-var-count">--</div>
          </div>
        </div>
        <div class="col-md-3 col-sm-6">
          <div class="stat-card">
            <div class="stat-label">Variables habilitadas</div>
            <div class="stat-value" id="dash-var-enabled-count">--</div>
          </div>
        </div>
        <div class="col-md-3 col-sm-6">
          <div class="stat-card">
            <div class="stat-label">Última lectura</div>
            <div class="stat-value" id="dash-last-read">--</div>
          </div>
        </div>
        <div class="col-md-3 col-sm-6">
          <div class="stat-card">
            <div class="stat-label">Errores de comunicación</div>
            <div class="stat-value" id="dash-error-count">--</div>
          </div>
        </div>
      </div>
    `;
  }

  function formatDateTime(iso) {
    if (!iso) return '--';
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
      `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  async function refresh() {
    if (!document.getElementById('dash-connection-status')) {
      return; // la vista aun no se ha renderizado
    }
    try {
      const [status, varsResponse] = await Promise.all([
        window.electronAPI.getModbusStatus(),
        window.electronAPI.listVariables()
      ]);

      StatusIndicator.apply(
        document.getElementById('dash-status-dot'),
        null,
        status.status,
        null
      );
      document.getElementById('dash-connection-status').textContent = STATUS_LABELS[status.status] || status.status;
      document.getElementById('dash-ip').textContent = status.ip || '--';
      document.getElementById('dash-port').textContent = status.port || '--';
      document.getElementById('dash-unit-id').textContent = status.unitId != null ? status.unitId : '--';

      const variables = varsResponse.variables || [];
      document.getElementById('dash-var-count').textContent = variables.length;
      document.getElementById('dash-var-enabled-count').textContent = variables.filter((v) => v.habilitada).length;
      document.getElementById('dash-last-read').textContent = formatDateTime(status.lastReadAt);
      document.getElementById('dash-error-count').textContent = status.totalErrors;
    } catch (err) {
      console.error('No se pudo actualizar el dashboard:', err);
    }
  }

  function init() {
    render();
    refresh();
    Navigation.onShow('dashboard', refresh);
  }

  return { init, refresh };
})();
