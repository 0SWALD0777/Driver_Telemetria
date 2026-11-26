/**
 * Modulo Valores en Vivo. Igual que el Monitor en tiempo real pero, en vez
 * de acumular un historial de filas, mantiene una unica fila que se
 * actualiza in-place en cada ciclo. No tiene intervalo propio: se apoya en
 * el mismo ciclo de polling que ya conduce RealtimeMonitorView (evita un
 * segundo intervalo activo), que llama a rebuildColumns()/update() aqui.
 */
const LiveValuesView = (() => {
  let table = null;
  // Tabulator termina de inicializarse de forma asincrona (evento
  // tableBuilt). Como esta vista puede ser la primera en mostrarse al
  // arrancar la app, hay que esperar ese evento antes de llamar a redraw();
  // llamarlo antes de tiempo rompe (intenta medir un DOM que aun no existe).
  let tableReady = false;

  function render() {
    const container = document.querySelector('#view-live-values .container-fluid');
    container.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
        <div class="d-flex align-items-center gap-2">
          <span class="status-dot status-disconnected" id="live-status-dot"></span>
          <span id="live-status-text">Desconectado</span>
        </div>
        <div class="text-muted small">Última actualización: <span id="live-last-update">--</span></div>
      </div>
      <div id="live-values-table" class="card border-0 shadow-sm"></div>
      <div class="form-text mt-2">Los valores se actualizan en la misma fila cada 5 segundos; no se acumula historial.</div>
    `;

    table = new Tabulator('#live-values-table', {
      // Altura fija: evita que el contenedor cambie de tamaño en cada
      // actualizacion, lo que dispara el ResizeObserver interno de
      // Tabulator y reinicia el scroll horizontal del usuario.
      height: '160px',
      layout: 'fitColumns',
      placeholder: 'Sin variables habilitadas',
      data: [],
      columns: [{ title: 'Última actualización', field: 'tiempo', width: 200, hozAlign: 'center', headerHozAlign: 'center' }]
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

  function updateStatusUI(overview) {
    if (!overview || !overview.summary) return;
    StatusIndicator.applySummary(
      document.getElementById('live-status-dot'),
      document.getElementById('live-status-text'),
      overview.summary
    );
  }

  /**
   * Reconstruye las columnas (una por variable habilitada, agrupadas por
   * conexion). La llama RealtimeMonitorView cada vez que reconstruye las suyas.
   */
  function rebuildColumns(enabledVariables, connections) {
    if (!table) return;
    table.setColumns(
      VariableColumns.build(
        enabledVariables,
        { title: 'Última actualización', field: 'tiempo', width: 200, hozAlign: 'center', headerHozAlign: 'center' },
        'center',
        'center',
        connections
      )
    );
  }

  /**
   * Actualiza la unica fila de la tabla in-place a partir de la respuesta
   * de un ciclo de lectura (misma forma que recibe el Monitor). Si la
   * conexion se cae (el canal falla, o todas las variables del ciclo
   * fallan por igual), NO se pisan los valores en pantalla: se dejan los
   * ultimos conocidos y solo cambia el indicador de estado a rojo. Si solo
   * algunas variables fallan puntualmente, esas conservan su ultimo valor
   * y el resto se actualiza con normalidad.
   */
  function update(response) {
    if (!table) return;
    updateStatusUI(response.overview);
    if (!response.success) {
      return;
    }

    const successfulResults = response.results.filter((r) => r.ok);
    if (successfulResults.length === 0) {
      // Se perdio la comunicacion con todos los equipos: se deja la ultima
      // fila conocida tal cual. Si solo un equipo cae, sus columnas
      // conservan el ultimo valor y las demas se siguen actualizando.
      return;
    }

    const now = new Date();
    const previousRow = table.getData()[0] || {};
    const row = { ...previousRow, id: 'live', tiempo: formatTimestamp(now) };
    response.results.forEach((r) => {
      if (r.ok) {
        row[r.id] = r.formatted;
        row[`${r.id}__raw`] = r.value; // valor numerico puro, sin unidad, para uso futuro
      }
    });

    // updateOrAddData actualiza la fila existente (o la crea la primera vez)
    // sin reconstruir toda la tabla, para no perder el scroll horizontal
    // del usuario cada vez que llega un nuevo valor.
    table.updateOrAddData([row]);
    document.getElementById('live-last-update').textContent = row.tiempo;
  }

  function init() {
    render();
    window.electronAPI.getModbusStatus().then(updateStatusUI).catch(() => {});
    // Tabulator calcula el layout con la altura del contenedor: si la
    // tabla recibe datos mientras la pestaña está oculta (d-none), la fila
    // no se pinta hasta forzar un recalculo al mostrarla.
    Navigation.onShow('live-values', () => {
      if (table && tableReady) table.redraw(true);
    });
  }

  return { init, update, rebuildColumns };
})();
