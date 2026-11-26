/**
 * Modulo Configuracion Modbus. Permite editar y guardar la configuracion en
 * modbus-config.json (via IPC), probar la conexion, y conectar/desconectar
 * la conexion Modbus TCP unica que mantiene el proceso principal.
 */
const ModbusConfigView = (() => {
  const BUTTON_IDS = [
    'btn-save-config',
    'btn-test-connection',
    'btn-connect',
    'btn-disconnect',
    'btn-export-config',
    'btn-import-config'
  ];

  function render() {
    const container = document.querySelector('#view-modbus-config .container-fluid');
    container.innerHTML = `
      <div class="row">
        <div class="col-lg-6">
          <div class="d-flex justify-content-end gap-2 mb-2">
            <button type="button" class="btn btn-outline-secondary btn-sm" id="btn-export-config">Exportar configuración</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" id="btn-import-config">Importar configuración</button>
          </div>
          <form id="modbus-config-form" class="card p-4 shadow-sm border-0">
            <div class="mb-3">
              <label for="cfg-ip" class="form-label">Dirección IP del dispositivo</label>
              <input type="text" class="form-control" id="cfg-ip" placeholder="192.168.1.100" required />
            </div>
            <div class="row">
              <div class="col-6 mb-3">
                <label for="cfg-port" class="form-label">Puerto TCP</label>
                <input type="number" class="form-control" id="cfg-port" value="502" min="1" max="65535" required />
              </div>
              <div class="col-6 mb-3">
                <label for="cfg-unit-id" class="form-label">Unit ID (esclavo)</label>
                <input type="number" class="form-control" id="cfg-unit-id" value="1" min="0" max="255" required />
              </div>
            </div>
            <div class="mb-3">
              <label for="cfg-timeout" class="form-label">Timeout (ms)</label>
              <input type="number" class="form-control" id="cfg-timeout" value="3000" min="100" required />
            </div>

            <div class="d-flex align-items-center gap-2 mb-3">
              <span class="status-dot status-disconnected" id="cfg-status-dot"></span>
              <span id="cfg-status-text">Desconectado</span>
            </div>

            <div id="modbus-config-alert" class="alert d-none" role="alert"></div>

            <div class="d-flex flex-wrap gap-2">
              <button type="submit" class="btn btn-primary" id="btn-save-config">Guardar configuración</button>
              <button type="button" class="btn btn-outline-secondary" id="btn-test-connection">Probar conexión</button>
              <button type="button" class="btn btn-success" id="btn-connect">Conectar</button>
              <button type="button" class="btn btn-outline-danger" id="btn-disconnect">Desconectar</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  function setBusy(busy) {
    BUTTON_IDS.forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.disabled = busy;
      }
    });
  }

  function showAlert(message, type) {
    const alertEl = document.getElementById('modbus-config-alert');
    if (!alertEl) return;
    alertEl.className = `alert alert-${type}`;
    alertEl.textContent = message;
    alertEl.classList.remove('d-none');
  }

  function hideAlert() {
    const alertEl = document.getElementById('modbus-config-alert');
    if (alertEl) alertEl.classList.add('d-none');
  }

  function fillForm(config) {
    document.getElementById('cfg-ip').value = config.ip;
    document.getElementById('cfg-port').value = config.port;
    document.getElementById('cfg-unit-id').value = config.unitId;
    document.getElementById('cfg-timeout').value = config.timeout;
  }

  function readForm() {
    return {
      ip: document.getElementById('cfg-ip').value.trim(),
      port: Number(document.getElementById('cfg-port').value),
      unitId: Number(document.getElementById('cfg-unit-id').value),
      timeout: Number(document.getElementById('cfg-timeout').value)
    };
  }

  function clientSideErrors(config) {
    const errors = [];
    if (!config.ip) {
      errors.push('La dirección IP es obligatoria.');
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

  function updateStatusUI(status) {
    const detail = status.status === 'error' ? status.lastError : null;
    StatusIndicator.apply(
      document.getElementById('cfg-status-dot'),
      document.getElementById('cfg-status-text'),
      status.status,
      detail
    );
    StatusIndicator.applyGlobal(status.status, detail);
  }

  /**
   * Guarda la configuracion actual del formulario. Se reutiliza antes de
   * probar/conectar para que esas acciones siempre operen sobre los valores
   * mas recientes del formulario, ya que el proceso principal lee la
   * configuracion desde el archivo, no recibe parametros en esos canales.
   */
  async function saveCurrentForm(showSuccessAlert) {
    const config = readForm();
    const errors = clientSideErrors(config);
    if (errors.length > 0) {
      showAlert(errors.join(' '), 'danger');
      return null;
    }

    const result = await window.electronAPI.saveModbusConfig(config);
    if (!result.success) {
      showAlert((result.errors || ['No se pudo guardar la configuración.']).join(' '), 'danger');
      return null;
    }
    if (showSuccessAlert) {
      showAlert('Configuración guardada correctamente.', 'success');
    }
    return result.config;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    hideAlert();
    setBusy(true);
    try {
      await saveCurrentForm(true);
    } catch (err) {
      showAlert('Error inesperado al guardar: ' + err.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function handleTestConnection() {
    hideAlert();
    setBusy(true);
    try {
      const saved = await saveCurrentForm(false);
      if (!saved) return;
      const result = await window.electronAPI.testModbusConnection();
      if (result.success) {
        showAlert('Conexión exitosa: el dispositivo respondió correctamente.', 'success');
      } else {
        showAlert('No se pudo establecer conexión: ' + result.message, 'danger');
      }
    } catch (err) {
      showAlert('Error inesperado al probar la conexión: ' + err.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function handleConnect() {
    hideAlert();
    setBusy(true);
    try {
      const saved = await saveCurrentForm(false);
      if (!saved) return;
      updateStatusUI({ status: 'connecting' });
      const result = await window.electronAPI.connectModbus();
      updateStatusUI(result.status);
      if (result.success) {
        showAlert('Conectado correctamente al dispositivo.', 'success');
        if (typeof RealtimeMonitorView !== 'undefined') {
          RealtimeMonitorView.start();
        }
      } else {
        showAlert('No se pudo conectar: ' + (result.errors || ['error desconocido']).join(' '), 'danger');
      }
    } catch (err) {
      showAlert('Error inesperado al conectar: ' + err.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    hideAlert();
    setBusy(true);
    try {
      const result = await window.electronAPI.disconnectModbus();
      updateStatusUI(result.status);
      showAlert('Conexión cerrada.', 'secondary');
      if (typeof RealtimeMonitorView !== 'undefined') {
        RealtimeMonitorView.pause();
      }
    } catch (err) {
      showAlert('Error inesperado al desconectar: ' + err.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function handleExportConfig() {
    hideAlert();
    setBusy(true);
    try {
      const result = await window.electronAPI.exportConfig();
      if (result.canceled) {
        return;
      }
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
      if (result.canceled) {
        return;
      }
      if (!result.success) {
        showAlert((result.errors || ['No se pudo importar la configuración.']).join(' '), 'danger');
        return;
      }

      // Si habia una conexion activa, se cierra para forzar una reconexion
      // limpia con la configuracion recien importada (puede apuntar a otro
      // dispositivo por completo).
      const currentStatus = await window.electronAPI.getModbusStatus();
      if (currentStatus.status === 'connected' || currentStatus.status === 'connecting') {
        await window.electronAPI.disconnectModbus();
        if (typeof RealtimeMonitorView !== 'undefined') {
          RealtimeMonitorView.pause();
        }
      }

      // Refresca las otras pantallas que dependen de esta configuracion.
      if (typeof VariablesView !== 'undefined') {
        VariablesView.reload();
      }
      if (typeof RealtimeMonitorView !== 'undefined') {
        RealtimeMonitorView.refreshColumns();
      }

      showAlert(`Configuración importada correctamente (${result.variables.length} variable(s)).`, 'success');
      await loadInitialData();
    } catch (err) {
      showAlert('Error inesperado al importar: ' + err.message, 'danger');
    } finally {
      setBusy(false);
    }
  }

  function attachHandlers() {
    document.getElementById('modbus-config-form').addEventListener('submit', handleSubmit);
    document.getElementById('btn-test-connection').addEventListener('click', handleTestConnection);
    document.getElementById('btn-connect').addEventListener('click', handleConnect);
    document.getElementById('btn-disconnect').addEventListener('click', handleDisconnect);
    document.getElementById('btn-export-config').addEventListener('click', handleExportConfig);
    document.getElementById('btn-import-config').addEventListener('click', handleImportConfig);
  }

  async function loadInitialData() {
    setBusy(true);
    let loadedConfig = null;
    try {
      const { config, recovered, recoveryMessage } = await window.electronAPI.getModbusConfig();
      fillForm(config);
      loadedConfig = config;
      if (recovered) {
        showAlert(recoveryMessage, 'warning');
      }
    } catch (err) {
      showAlert('No se pudo cargar la configuración guardada: ' + err.message, 'danger');
    }

    let status = null;
    try {
      status = await window.electronAPI.getModbusStatus();
      updateStatusUI(status);
    } catch (err) {
      // La consulta de estado no es crítica para mostrar el formulario.
    } finally {
      setBusy(false);
    }

    // Auto-conectar al iniciar la app si ya existe una configuración
    // completa y valida guardada, y todavia no hay una conexion activa.
    if (loadedConfig && status && status.status !== 'connected' && status.status !== 'connecting') {
      const errors = clientSideErrors({
        ip: String(loadedConfig.ip || '').trim(),
        port: Number(loadedConfig.port),
        unitId: Number(loadedConfig.unitId),
        timeout: Number(loadedConfig.timeout)
      });
      if (errors.length === 0) {
        handleConnect();
      }
    }
  }

  function init() {
    render();
    attachHandlers();
    loadInitialData();
  }

  return { init };
})();
