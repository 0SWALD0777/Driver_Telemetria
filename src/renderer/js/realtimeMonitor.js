/**
 * Modulo Monitor en tiempo real. Un unico intervalo global (creado una sola
 * vez, ya que este modulo se inicializa una unica vez en app.js) hace
 * polling cada POLLING_INTERVAL ms. Cada ciclo lee TODAS las conexiones y
 * agrega una fila con el valor formateado de cada variable habilitada
 * (columnas agrupadas por conexion; "SIN CONEXIÓN" si su equipo no esta
 * activo). La bandera isReading evita
 * solapar lecturas si una tarda mas de lo esperado.
 */
const RealtimeMonitorView = (() => {
  const POLLING_INTERVAL = 5000;
  const MAX_ROWS = 500;

  let table = null;
  // Tabulator termina de inicializarse de forma asincrona (evento
  // tableBuilt); llamar a redraw() antes de eso rompe la tabla.
  let tableReady = false;
  let pollTimer = null;
  let isReading = false;
  let isPaused = true;
  let rowIdCounter = 0;

  function render() {
    const container = document.querySelector('#view-realtime-monitor .container-fluid');
    container.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
        <div class="d-flex align-items-center gap-2">
          <span class="status-dot status-disconnected" id="monitor-status-dot"></span>
          <span id="monitor-status-text">Desconectado</span>
        </div>
        <div class="d-flex gap-2">
          <button type="button" class="btn btn-outline-secondary btn-sm" id="btn-pause-monitor">Pausar</button>
          <button type="button" class="btn btn-outline-secondary btn-sm" id="btn-resume-monitor">Reanudar</button>
          <button type="button" class="btn btn-outline-danger btn-sm" id="btn-clear-monitor">Limpiar</button>
        </div>
      </div>
      <div class="row g-3 mb-3">
        <div class="col-md-4">
          <div class="stat-card">
            <div class="stat-label">Última lectura</div>
            <div class="stat-value" id="monitor-last-read">--</div>
          </div>
        </div>
        <div class="col-md-4">
          <div class="stat-card">
            <div class="stat-label">Lecturas realizadas</div>
            <div class="stat-value" id="monitor-read-count">0</div>
          </div>
        </div>
        <div class="col-md-4">
          <div class="stat-card">
            <div class="stat-label">Errores</div>
            <div class="stat-value" id="monitor-error-count">0</div>
          </div>
        </div>
      </div>
      <div id="monitor-table" class="card border-0 shadow-sm"></div>
      <div class="form-text mt-2">Máximo ${MAX_ROWS} filas en pantalla. Las más antiguas se descartan automáticamente.</div>
    `;

    table = new Tabulator('#monitor-table', {
      // Altura fija: sin esto, la tabla crece con cada fila nueva, lo que
      // dispara el ResizeObserver interno de Tabulator y este fuerza un
      // redibujado completo que reinicia el scroll horizontal del usuario.
      height: '60vh',
      layout: 'fitDataFill',
      placeholder: 'Sin lecturas registradas',
      data: [],
      columns: [{ title: 'Tiempo', field: 'tiempo', width: 170, frozen: true }]
    });
    table.on('tableBuilt', () => {
      tableReady = true;
    });
  }

  function formatTimestamp(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
      `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  }

  /**
   * Pinta el resumen de todas las conexiones (overview.summary) y reparte
   * el estado por conexion a la pantalla Conexiones.
   */
  function updateStatusUI(overview) {
    if (!overview || !overview.summary) return;
    const { summary } = overview;
    StatusIndicator.applySummary(
      document.getElementById('monitor-status-dot'),
      document.getElementById('monitor-status-text'),
      summary
    );
    StatusIndicator.applyGlobalSummary(summary);
    document.getElementById('monitor-read-count').textContent = summary.totalReads;
    document.getElementById('monitor-error-count').textContent = summary.totalErrors;
    if (typeof ModbusConfigView !== 'undefined') {
      ModbusConfigView.applyOverview(overview);
    }
  }

  function setControlsState() {
    document.getElementById('btn-pause-monitor').disabled = isPaused;
    document.getElementById('btn-resume-monitor').disabled = !isPaused;
  }

  /**
   * Reconstruye las columnas de la tabla a partir de las variables
   * habilitadas actuales, agrupadas por conexion. Se llama al
   * iniciar/reanudar y cuando cambian conexiones o variables, no en cada
   * ciclo, para no perder la vista de la tabla mientras se monitorea.
   */
  async function rebuildColumns() {
    try {
      const [{ connections }, { variables }] = await Promise.all([
        window.electronAPI.listConnections(),
        window.electronAPI.listVariables()
      ]);
      const enabled = variables.filter((v) => v.habilitada);
      table.setColumns(VariableColumns.build(
        enabled,
        { title: 'Tiempo', field: 'tiempo', width: 170, frozen: true },
        null,
        null,
        connections
      ));
      // Valores en Vivo comparte este mismo ciclo de vida: reconstruye sus
      // columnas cada vez que el monitor lo hace.
      if (typeof LiveValuesView !== 'undefined') {
        LiveValuesView.rebuildColumns(enabled, connections);
      }
    } catch (err) {
      console.error('No se pudieron cargar las variables para el monitor:', err);
    }
  }

  /**
   * Borra las filas mas antiguas por encima del limite, operando fila por
   * fila (no reconstruye la tabla completa) para no alterar el scroll.
   */
  function trimOldRows() {
    const rows = table.getRows();
    if (rows.length > MAX_ROWS) {
      const excess = rows.length - MAX_ROWS;
      for (let i = 0; i < excess; i += 1) {
        rows[i].delete();
      }
    }
  }

  async function pollOnce() {
    if (isReading) {
      return;
    }
    isReading = true;
    try {
      const response = await window.electronAPI.readVariables();

      if (!response.success) {
        updateStatusUI(response.overview);
        if (typeof LiveValuesView !== 'undefined') {
          LiveValuesView.update(response);
        }
        return;
      }

      updateStatusUI(response.overview);

      const now = new Date();
      rowIdCounter += 1;
      const row = { id: rowIdCounter, tiempo: formatTimestamp(now) };
      response.results.forEach((r) => {
        row[r.id] = r.formatted;
        row[`${r.id}__raw`] = r.value; // valor numerico puro, sin unidad, para uso futuro
      });

      // Se agrega la fila nueva al final sin reconstruir toda la tabla,
      // para no perder la posicion de scroll (vertical u horizontal) del
      // usuario en cada ciclo de 5 segundos.
      await table.addRow(row, false);
      trimOldRows();
      document.getElementById('monitor-last-read').textContent = row.tiempo;

      if (typeof LiveValuesView !== 'undefined') {
        LiveValuesView.update(response);
      }
    } catch (err) {
      console.error('Error inesperado en el ciclo de monitoreo:', err);
    } finally {
      isReading = false;
      // Reutiliza este mismo ciclo para refrescar el Dashboard, en vez de
      // crear un segundo intervalo solo para esa pantalla.
      if (typeof Dashboard !== 'undefined') {
        Dashboard.refresh();
      }
    }
  }

  /**
   * Inicia (o reanuda) el polling. Es seguro llamarla varias veces: si ya
   * hay un intervalo activo no crea uno nuevo.
   */
  async function start() {
    isPaused = false;
    setControlsState();
    await rebuildColumns();
    if (!pollTimer) {
      pollTimer = setInterval(pollOnce, POLLING_INTERVAL);
    }
    pollOnce();
  }

  function pause() {
    isPaused = true;
    setControlsState();
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function clearTable() {
    table.clearData();
    document.getElementById('monitor-last-read').textContent = '--';
  }

  function attachHandlers() {
    document.getElementById('btn-pause-monitor').addEventListener('click', pause);
    document.getElementById('btn-resume-monitor').addEventListener('click', start);
    document.getElementById('btn-clear-monitor').addEventListener('click', clearTable);
  }

  function init() {
    render();
    attachHandlers();
    setControlsState();
    window.electronAPI.getModbusStatus().then(updateStatusUI).catch(() => {});
    start();
    // Tabulator calcula el layout con la altura del contenedor: si la
    // tabla recibe datos mientras la pestaña está oculta (d-none), las
    // filas no se pintan hasta forzar un recalculo al mostrarla.
    Navigation.onShow('realtime-monitor', () => {
      if (table && tableReady) table.redraw(true);
    });
  }

  return { init, start, pause, refreshColumns: rebuildColumns };
})();
