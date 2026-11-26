/**
 * Modulo Conexiones Modbus. Administra VARIAS conexiones Modbus TCP (una
 * por equipo): tabla con su estado en vivo, modal de alta/edicion, prueba
 * de conexion, conectar/desconectar cada una o todas, y exportar/importar
 * la configuracion completa (conexiones + variables).
 *
 * Toda la validacion se repite en el proceso principal; aqui solo se hace
 * una validacion temprana para dar feedback inmediato.
 */
const ModbusConfigView = (() => {
  const TOOLBAR_BUTTON_IDS = [
    'btn-new-connection',
    'btn-connect-all',
    'btn-disconnect-all',
    'btn-export-config',
    'btn-import-config'
  ];
  const DEFAULTS = { port: 502, unitId: 1, timeout: 3000 };

  let table = null;
  // Tabulator termina de inicializarse de forma asincrona (evento
  // tableBuilt); llamar a redraw()/updateData() antes de eso rompe la tabla.
  let tableReady = false;
  let formModal = null;
  let deleteModal = null;
  let pendingDeleteId = null;
  let busy = false;

  function render() {
    const container = document.querySelector('#view-modbus-config .container-fluid');
    container.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h5 class="m-0">Conexiones Modbus TCP</h5>
        <div class="d-flex flex-wrap gap-2">
          <button type="button" class="btn btn-outline-secondary btn-sm" id="btn-export-config">Exportar configuración</button>
          <button type="button" class="btn btn-outline-secondary btn-sm" id="btn-import-config">Importar configuración</button>
          <button type="button" class="btn btn-outline-success btn-sm" id="btn-connect-all">Conectar todas</button>
          <button type="button" class="btn btn-outline-danger btn-sm" id="btn-disconnect-all">Desconectar todas</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-new-connection">+ Nueva conexión</button>
        </div>
      </div>
      <div id="modbus-config-alert" class="alert d-none" role="alert"></div>
      <div id="connections-table" class="card border-0 shadow-sm"></div>
      <div class="form-text mt-2">Cada conexión es un equipo (IP + puerto + Unit ID). Las variables se asignan a una conexión desde la pantalla Variables.</div>

      <div class="modal fade" id="connection-modal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog">
          <div class="modal-content">
            <form id="connection-form" novalidate>
              <div class="modal-header">
                <h5 class="modal-title" id="connection-modal-title">Nueva conexión</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
              </div>
              <div class="modal-body">
                <input type="hidden" id="conn-id" />
                <div class="mb-3">
                  <label for="conn-nombre" class="form-label">Nombre</label>
                  <input type="text" class="form-control" id="conn-nombre" maxlength="60" placeholder="PLC Compresor 1" required />
                </div>
                <div class="mb-3">
                  <label for="conn-ip" class="form-label">Dirección IP del dispositivo</label>
                  <input type="text" class="form-control" id="conn-ip" placeholder="192.168.1.100" required />
                </div>
                <div class="row">
                  <div class="col-4 mb-3">
                    <label for="conn-port" class="form-label">Puerto TCP</label>
                    <input type="number" class="form-control" id="conn-port" min="1" max="65535" required />
                  </div>
                  <div class="col-4 mb-3">
                    <label for="conn-unit-id" class="form-label">Unit ID</label>
                    <input type="number" class="form-control" id="conn-unit-id" min="0" max="255" required />
                  </div>
                  <div class="col-4 mb-3">
                    <label for="conn-timeout" class="form-label">Timeout (ms)</label>
                    <input type="number" class="form-control" id="conn-timeout" min="100" required />
                  </div>
                </div>
                <div id="connection-form-alert" class="alert d-none mb-0" role="alert"></div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-outline-secondary me-auto" id="btn-test-connection-form">Probar conexión</button>
                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancelar</button>
                <button type="submit" class="btn btn-primary" id="btn-save-connection">Guardar</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <div class="modal fade" id="delete-connection-modal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title">Confirmar eliminación</h5>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
            </div>
            <div class="modal-body">
              ¿Eliminar la conexión <strong id="delete-connection-name"></strong>? Esta acción no se puede deshacer.
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancelar</button>
              <button type="button" class="btn btn-danger" id="btn-confirm-delete-connection">Eliminar</button>
            </div>
          </div>
        </div>
      </div>
    `;

    table = new Tabulator('#connections-table', {
      layout: 'fitColumns',
      placeholder: 'Sin conexiones. Pulsa "+ Nueva conexión" para agregar un equipo.',
      data: [],
      columns: [
        {
          title: 'Estado',
          field: 'status',
          minWidth: 170,
          formatter: (cell) => {
            const row = cell.getRow().getData();
            const text = StatusIndicator.label(row.status);
            const tip = row.status === 'error' && row.lastError ? ` title="${escapeHtml(row.lastError)}"` : '';
            return `<span class="d-inline-flex align-items-center gap-2"${tip}>` +
              `<span class="status-dot ${StatusIndicator.dotClass(row.status)}"></span>${escapeHtml(text)}</span>`;
          }
        },
        { title: 'Nombre', field: 'nombre', minWidth: 150, formatter: (cell) => escapeHtml(cell.getValue()) },
        { title: 'IP', field: 'ip', width: 140 },
        { title: 'Puerto', field: 'port', hozAlign: 'right', width: 85 },
        { title: 'Unit ID', field: 'unitId', hozAlign: 'right', width: 85 },
        { title: 'Timeout', field: 'timeout', hozAlign: 'right', width: 95, formatter: (cell) => `${cell.getValue()} ms` },
        { title: 'Variables', field: 'variableCount', hozAlign: 'right', width: 95 },
        {
          title: 'Acciones',
          field: 'acciones',
          width: 330,
          hozAlign: 'center',
          headerSort: false,
          formatter: (cell) => {
            const row = cell.getRow().getData();
            const active = row.status === 'connected' || row.status === 'connecting';
            const toggle = active
              ? '<button class="btn btn-sm btn-outline-danger me-1 action-disconnect">Desconectar</button>'
              : '<button class="btn btn-sm btn-outline-success me-1 action-connect">Conectar</button>';
            return `${toggle}
              <button class="btn btn-sm btn-outline-secondary me-1 action-test">Probar</button>
              <button class="btn btn-sm btn-outline-primary me-1 action-edit">Editar</button>
              <button class="btn btn-sm btn-outline-danger action-delete">Eliminar</button>`;
          },
          cellClick: (event, cell) => {
            if (busy) return;
            const row = cell.getRow().getData();
            const cls = event.target.classList;
            if (cls.contains('action-connect')) handleConnect(row);
            else if (cls.contains('action-disconnect')) handleDisconnect(row);
            else if (cls.contains('action-test')) handleTestRow(row);
            else if (cls.contains('action-edit')) openEditModal(row);
            else if (cls.contains('action-delete')) openDeleteModal(row);
          }
        }
      ]
    });
    table.on('tableBuilt', () => {
      tableReady = true;
    });

    formModal = new bootstrap.Modal(document.getElementById('connection-modal'));
    deleteModal = new bootstrap.Modal(document.getElementById('delete-connection-modal'));
  }

  // ---------- alertas y estado ocupado ----------

  function showAlert(message, type) {
    const el = document.getElementById('modbus-config-alert');
    if (!el) return;
    el.className = `alert alert-${type}`;
    el.textContent = message;
    el.classList.remove('d-none');
  }

  function hideAlert() {
    const el = document.getElementById('modbus-config-alert');
    if (el) el.classList.add('d-none');
  }

  function showFormAlert(message, type) {
    const el = document.getElementById('connection-form-alert');
    el.className = `alert alert-${type || 'danger'} mb-0`;
    el.textContent = message;
    el.classList.remove('d-none');
  }

  function hideFormAlert() {
    document.getElementById('connection-form-alert').classList.add('d-none');
  }

  function setBusy(value) {
    busy = value;
    TOOLBAR_BUTTON_IDS.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.disabled = value;
    });
    const tableEl = document.getElementById('connections-table');
    if (tableEl) tableEl.classList.toggle('opacity-50', value);
  }

  // ---------- datos ----------

  /**
   * Recarga la tabla completa: conexiones, su estado y cuantas variables
   * tiene asignadas cada una.
   */
  async function reload() {
    if (!table) return;
    try {
      const [{ connections, recovered, recoveryMessage }, overview, { variables }] = await Promise.all([
        window.electronAPI.listConnections(),
        window.electronAPI.getModbusStatus(),
        window.electronAPI.listVariables()
      ]);
      const statusById = new Map(overview.connections.map((s) => [s.id, s]));
      const rows = connections.map((c) => {
        const st = statusById.get(c.id) || {};
        return {
          ...c,
          status: st.status || 'disconnected',
          lastError: st.lastError || null,
          variableCount: variables.filter((v) => v.conexionId === c.id).length
        };
      });
      await table.setData(rows);
      StatusIndicator.applyGlobalSummary(overview.summary);
      if (recovered) {
        showAlert(recoveryMessage, 'warning');
      }
    } catch (err) {
      showAlert('No se pudieron cargar las conexiones: ' + err.message, 'danger');
    }
  }

  /**
   * Actualiza solo el estado de cada fila (lo llama el ciclo de lectura
   * cada 5 s), sin reconstruir la tabla.
   */
  function applyOverview(overview) {
    if (!overview) return;
    StatusIndicator.applyGlobalSummary(overview.summary);
    if (!table || !tableReady) return;
    overview.connections.forEach((s) => {
      const row = table.getRow(s.id);
      if (!row) return;
      const data = row.getData();
      if (data.status === s.status && data.lastError === s.lastError) return;
      row.update({ status: s.status, lastError: s.lastError });
      row.reformat();
    });
  }

  function setRowStatus(id, status) {
    if (!table || !tableReady) return;
    const row = table.getRow(id);
    if (row) {
      row.update({ status, lastError: null });
      row.reformat();
    }
  }

  // ---------- formulario ----------

  function readForm() {
    return {
      id: document.getElementById('conn-id').value || null,
      nombre: document.getElementById('conn-nombre').value.trim(),
      ip: document.getElementById('conn-ip').value.trim(),
      port: Number(document.getElementById('conn-port').value),
      unitId: Number(document.getElementById('conn-unit-id').value),
      timeout: Number(document.getElementById('conn-timeout').value)
    };
  }

  function fillForm(c) {
    document.getElementById('conn-id').value = c.id || '';
    document.getElementById('conn-nombre').value = c.nombre || '';
    document.getElementById('conn-ip').value = c.ip || '';
    document.getElementById('conn-port').value = c.port;
    document.getElementById('conn-unit-id').value = c.unitId;
    document.getElementById('conn-timeout').value = c.timeout;
    hideFormAlert();
  }

  function clientSideErrors(config, requireName) {
    const errors = [];
    if (requireName && !config.nombre) {
      errors.push('El nombre de la conexión es obligatorio.');
    }
    if (!/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(config.ip) ||
        config.ip.split('.').some((p) => Number(p) > 255)) {
      errors.push('La dirección IP no es válida (ej. 192.168.1.100).');
    }
    if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
      errors.push('El puerto debe ser un número entero entre 1 y 65535.');
    }
    if (!Number.isInteger(config.unitId) || config.unitId < 0 || config.unitId > 255) {
      errors.push('El Unit ID debe ser un número entero entre 0 y 255.');
    }
    if (!Number.isInteger(config.timeout) || config.timeout < 100) {
      errors.push('El timeout debe ser un número entero mayor o igual a 100 ms.');
    }
    return errors;
  }

  function openCreateModal() {
    document.getElementById('connection-form').reset();
    const count = table ? table.getDataCount() : 0;
    fillForm({ id: '', nombre: `Conexión ${count + 1}`, ip: '', ...DEFAULTS });
    document.getElementById('connection-modal-title').textContent = 'Nueva conexión';
    formModal.show();
  }

  function openEditModal(row) {
    fillForm(row);
    document.getElementById('connection-modal-title').textContent = 'Editar conexión';
    formModal.show();
  }

  async function handleFormSubmit(event) {
    event.preventDefault();
    hideFormAlert();
    const connection = readForm();
    const errors = clientSideErrors(connection, true);
    if (errors.length > 0) {
      showFormAlert(errors.join(' '));
      return;
    }

    const saveBtn = document.getElementById('btn-save-connection');
    saveBtn.disabled = true;
    try {
      const result = connection.id
        ? await window.electronAPI.updateConnection(connection)
        : await window.electronAPI.createConnection(connection);
      if (!result.success) {
        showFormAlert((result.errors || ['No se pudo guardar la conexión.']).join(' '));
        return;
      }
      formModal.hide();
      showAlert(connection.id ? 'Conexión actualizada correctamente.' : 'Conexión creada correctamente. Pulsa "Conectar" para empezar a leerla.', 'success');
      notifyConfigChanged();
    } catch (err) {
      showFormAlert('Error inesperado al guardar: ' + err.message);
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function handleTestForm() {
    hideFormAlert();
    const config = readForm();
    const errors = clientSideErrors(config, false);
    if (errors.length > 0) {
      showFormAlert(errors.join(' '));
      return;
    }
    const btn = document.getElementById('btn-test-connection-form');
    btn.disabled = true;
    showFormAlert('Probando conexión…', 'secondary');
    try {
      const result = await window.electronAPI.testModbusConnection(config);
      if (result.success) {
        showFormAlert('Conexión exitosa: el dispositivo respondió correctamente.', 'success');
      } else {
        showFormAlert('No se pudo establecer conexión: ' + result.message, 'danger');
      }
    } catch (err) {
      showFormAlert('Error inesperado al probar la conexión: ' + err.message, 'danger');
    } finally {
      btn.disabled = false;
    }
  }

  // ---------- acciones por fila ----------

  async function handleTestRow(row) {
    hideAlert();
    setBusy(true);
    try {
      const result = await window.electronAPI.testModbusConnection(row);
      if (result.success) {
        showAlert(`"${row.nombre}": el dispositivo respondió correctamente.`, 'success');
      } else {
        showAlert(`"${row.nombre}": no se pudo establecer conexión: ${result.message}`, 'danger');
      }
    } catch (err) {
      showAlert('Error inesperado al probar la conexión: ' + err.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function handleConnect(row) {
    hideAlert();
    setBusy(true);
    setRowStatus(row.id, 'connecting');
    try {
      const result = await window.electronAPI.connectModbus(row.id);
      applyOverview(result.overview);
      if (result.success) {
        showAlert(`Conectado correctamente a "${row.nombre}".`, 'success');
        if (typeof RealtimeMonitorView !== 'undefined') {
          RealtimeMonitorView.start();
        }
      } else {
        showAlert(`No se pudo conectar a "${row.nombre}": ${(result.errors || ['error desconocido']).join(' ')}`, 'danger');
      }
    } catch (err) {
      showAlert('Error inesperado al conectar: ' + err.message, 'danger');
    } finally {
      setBusy(false);
      refreshDashboard();
    }
  }

  async function handleDisconnect(row) {
    hideAlert();
    setBusy(true);
    try {
      const result = await window.electronAPI.disconnectModbus(row.id);
      applyOverview(result.overview);
      showAlert(`Conexión "${row.nombre}" cerrada.`, 'secondary');
    } catch (err) {
      showAlert('Error inesperado al desconectar: ' + err.message, 'danger');
    } finally {
      setBusy(false);
      refreshDashboard();
    }
  }

  function openDeleteModal(row) {
    pendingDeleteId = row.id;
    document.getElementById('delete-connection-name').textContent = row.nombre;
    deleteModal.show();
  }

  async function handleConfirmDelete() {
    if (!pendingDeleteId) return;
    const btn = document.getElementById('btn-confirm-delete-connection');
    btn.disabled = true;
    try {
      const result = await window.electronAPI.deleteConnection(pendingDeleteId);
      deleteModal.hide();
      if (result.success) {
        showAlert('Conexión eliminada correctamente.', 'success');
        notifyConfigChanged();
      } else {
        showAlert((result.errors || ['No se pudo eliminar la conexión.']).join(' '), 'danger');
      }
    } catch (err) {
      showAlert('Error inesperado al eliminar: ' + err.message, 'danger');
    } finally {
      btn.disabled = false;
      pendingDeleteId = null;
    }
  }

  // ---------- acciones globales ----------

  async function connectAll(silentIfOk) {
    if (table && tableReady) {
      table.getRows().forEach((r) => {
        const st = r.getData().status;
        if (st !== 'connected') setRowStatus(r.getData().id, 'connecting');
      });
    }
    const result = await window.electronAPI.connectAllModbus();
    applyOverview(result.overview);
    if (!result.success) {
      showAlert('No se pudo conectar a: ' + result.errors.join(' · '), 'warning');
    } else if (!silentIfOk) {
      showAlert('Todas las conexiones están activas.', 'success');
    }
    if (result.overview.summary.connected > 0 && typeof RealtimeMonitorView !== 'undefined') {
      RealtimeMonitorView.start();
    }
    refreshDashboard();
  }

  async function handleConnectAll() {
    hideAlert();
    setBusy(true);
    try {
      await connectAll(false);
    } catch (err) {
      showAlert('Error inesperado al conectar: ' + err.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnectAll() {
    hideAlert();
    setBusy(true);
    try {
      const result = await window.electronAPI.disconnectAllModbus();
      applyOverview(result.overview);
      showAlert('Todas las conexiones fueron cerradas.', 'secondary');
      if (typeof RealtimeMonitorView !== 'undefined') {
        RealtimeMonitorView.pause();
      }
    } catch (err) {
      showAlert('Error inesperado al desconectar: ' + err.message, 'danger');
    } finally {
      setBusy(false);
      refreshDashboard();
    }
  }

  async function handleExportConfig() {
    hideAlert();
    setBusy(true);
    try {
      const result = await window.electronAPI.exportConfig();
      if (result.canceled) return;
      if (!result.success) {
        showAlert((result.errors || ['No se pudo exportar la configuración.']).join(' '), 'danger');
        return;
      }
      showAlert('Configuración exportada correctamente a "' + result.filePath + '".', 'success');
    } catch (err) {
      showAlert('Error inesperado al exportar: ' + err.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function handleImportConfig() {
    hideAlert();
    setBusy(true);
    try {
      const result = await window.electronAPI.importConfig();
      if (result.canceled) return;
      if (!result.success) {
        showAlert((result.errors || ['No se pudo importar la configuración.']).join(' '), 'danger');
        return;
      }
      // El proceso principal ya cerro todas las sesiones (las conexiones
      // importadas pueden apuntar a otros equipos).
      if (typeof RealtimeMonitorView !== 'undefined') {
        RealtimeMonitorView.pause();
      }
      notifyConfigChanged();
      showAlert(
        `Configuración importada: ${result.connections.length} conexión(es) y ${result.variables.length} variable(s). ` +
        'Pulsa "Conectar todas" para empezar a leer.',
        'success'
      );
    } catch (err) {
      showAlert('Error inesperado al importar: ' + err.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  function refreshDashboard() {
    if (typeof Dashboard !== 'undefined') Dashboard.refresh();
  }

  function attachHandlers() {
    document.getElementById('btn-new-connection').addEventListener('click', openCreateModal);
    document.getElementById('btn-connect-all').addEventListener('click', handleConnectAll);
    document.getElementById('btn-disconnect-all').addEventListener('click', handleDisconnectAll);
    document.getElementById('btn-export-config').addEventListener('click', handleExportConfig);
    document.getElementById('btn-import-config').addEventListener('click', handleImportConfig);
    document.getElementById('connection-form').addEventListener('submit', handleFormSubmit);
    document.getElementById('btn-test-connection-form').addEventListener('click', handleTestForm);
    document.getElementById('btn-confirm-delete-connection').addEventListener('click', handleConfirmDelete);
  }

  async function init() {
    render();
    attachHandlers();
    Navigation.onShow('modbus-config', () => {
      reload().then(() => {
        if (table && tableReady) table.redraw(true);
      });
    });
    await reload();
    // Al iniciar la app se conectan automaticamente todas las conexiones
    // guardadas (igual que antes se conectaba la conexion unica).
    try {
      await connectAll(true);
    } catch (err) {
      showAlert('Error inesperado al conectar: ' + err.message, 'danger');
    }
  }

  return { init, reload, applyOverview };
})();
