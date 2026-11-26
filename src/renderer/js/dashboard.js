/**
 * Modulo Dashboard. Muestra un resumen del estado del sistema (todas las
 * conexiones) y una tabla con el estado de cada conexion, a partir de
 * modbus:get-status y variables:list. No crea su propio intervalo: se
 * refresca al entrar a la pantalla y, mientras la app corre, se apoya en
 * el unico ciclo de polling que ya mantiene el Monitor en tiempo real
 * (ver RealtimeMonitorView -> Dashboard.refresh()).
 */
const Dashboard = (() => {
  function render() {
    const container = document.querySelector('#view-dashboard .container-fluid');
    container.innerHTML = `
      <div class="row g-3">
        <div class="col-md-3 col-sm-6">
          <div class="stat-card">
            <div class="stat-label">Estado general</div>
            <div class="d-flex align-items-center gap-2">
              <span class="status-dot status-disconnected" id="dash-status-dot"></span>
              <div class="stat-value" id="dash-connection-status">--</div>
            </div>
          </div>
        </div>
        <div class="col-md-3 col-sm-6">
          <div class="stat-card">
            <div class="stat-label">Conexiones activas</div>
            <div class="stat-value" id="dash-conn-active">--</div>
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
            <div class="stat-label">Ciclos de lectura</div>
            <div class="stat-value" id="dash-read-count">--</div>
          </div>
        </div>
        <div class="col-md-3 col-sm-6">
          <div class="stat-card">
            <div class="stat-label">Errores de comunicación</div>
            <div class="stat-value" id="dash-error-count">--</div>
          </div>
        </div>
      </div>

      <h6 class="mt-4 mb-2">Estado por conexión</h6>
      <div class="card border-0 shadow-sm">
        <div class="table-responsive">
          <table class="table table-sm align-middle mb-0">
            <thead>
              <tr>
                <th>Conexión</th>
                <th>Estado</th>
                <th>IP : Puerto</th>
                <th class="text-end">Unit ID</th>
                <th class="text-end">Variables (hab./total)</th>
                <th>Última lectura</th>
                <th class="text-end">Errores</th>
              </tr>
            </thead>
            <tbody id="dash-connections-body">
              <tr><td colspan="7" class="text-muted text-center py-3">Sin conexiones configuradas</td></tr>
            </tbody>
          </table>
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

  function renderConnectionRows(statuses, variables) {
    const body = document.getElementById('dash-connections-body');
    if (statuses.length === 0) {
      body.innerHTML = '<tr><td colspan="7" class="text-muted text-center py-3">Sin conexiones configuradas</td></tr>';
      return;
    }
    body.innerHTML = statuses.map((s) => {
      const own = variables.filter((v) => v.conexionId === s.id);
      const enabled = own.filter((v) => v.habilitada).length;
      const tip = s.status === 'error' && s.lastError ? ` title="${escapeHtml(s.lastError)}"` : '';
      return `<tr>
        <td>${escapeHtml(s.nombre)}</td>
        <td><span class="d-inline-flex align-items-center gap-2"${tip}>
          <span class="status-dot ${StatusIndicator.dotClass(s.status)}"></span>${escapeHtml(StatusIndicator.label(s.status))}
        </span></td>
        <td>${escapeHtml(s.ip)} : ${escapeHtml(s.port)}</td>
        <td class="text-end">${escapeHtml(s.unitId)}</td>
        <td class="text-end">${enabled} / ${own.length}</td>
        <td>${formatDateTime(s.lastReadAt)}</td>
        <td class="text-end">${s.totalErrors}</td>
      </tr>`;
    }).join('');
  }

  async function refresh() {
    if (!document.getElementById('dash-connection-status')) {
      return; // la vista aun no se ha renderizado
    }
    try {
      const [overview, varsResponse] = await Promise.all([
        window.electronAPI.getModbusStatus(),
        window.electronAPI.listVariables()
      ]);
      const { summary } = overview;
      const variables = varsResponse.variables || [];

      // En la tarjeta va el texto corto; el detalle esta en la tabla de abajo.
      StatusIndicator.applySummary(document.getElementById('dash-status-dot'), null, summary);
      document.getElementById('dash-connection-status').textContent = StatusIndicator.label(summary.status);
      document.getElementById('dash-conn-active').textContent = `${summary.connected} / ${summary.total}`;
      document.getElementById('dash-var-count').textContent = variables.length;
      document.getElementById('dash-var-enabled-count').textContent = variables.filter((v) => v.habilitada).length;
      document.getElementById('dash-last-read').textContent = formatDateTime(summary.lastReadAt);
      document.getElementById('dash-read-count').textContent = summary.totalReads;
      document.getElementById('dash-error-count').textContent = summary.totalErrors;
      renderConnectionRows(overview.connections, variables);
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
