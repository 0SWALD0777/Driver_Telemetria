const { ipcMain } = require('electron');
const connectionService = require('../services/connectionService');
const modbusService = require('../services/modbusService');
const variableService = require('../services/variableService');
const { validateModbusConfig } = require('../utils/validation');
const logger = require('../utils/logger');

const ENDPOINT_FIELDS = ['ip', 'port', 'unitId', 'timeout'];

function loadConnections() {
  return connectionService.list().connections;
}

function overview() {
  return modbusService.getOverview(loadConnections());
}

function sanitizeConfig(config) {
  return {
    ip: String(config.ip).trim(),
    port: Number(config.port),
    unitId: Number(config.unitId),
    timeout: Number(config.timeout)
  };
}

function registerConnectionsIpc() {
  ipcMain.handle('connections:list', () => connectionService.list());

  ipcMain.handle('connections:create', (event, input) => connectionService.create(input));

  ipcMain.handle('connections:update', async (event, input) => {
    const result = connectionService.update(input);
    if (!result.success) {
      return result;
    }

    // Si cambio la direccion del equipo y la conexion estaba activa, se
    // reconecta con los datos nuevos para no seguir leyendo el equipo viejo.
    const { connection, previous } = result;
    const wasActive = ['connected', 'connecting'].includes(modbusService.getStatus(previous).status);
    const endpointChanged = ENDPOINT_FIELDS.some((k) => previous[k] !== connection[k]);
    if (wasActive && endpointChanged) {
      await modbusService.disconnect(connection.id);
      try {
        await modbusService.connect(connection);
      } catch (err) {
        // El estado de la sesion ya refleja el error.
      }
    }
    return { success: true, connection, overview: overview() };
  });

  ipcMain.handle('connections:delete', async (event, id) => {
    const { variables } = variableService.list();
    const assigned = variables.filter((v) => v.conexionId === id).length;
    if (assigned > 0) {
      return {
        success: false,
        errors: [`No se puede eliminar: la conexión tiene ${assigned} variable(s) asignada(s). Elimínalas o cámbialas de conexión primero.`]
      };
    }
    const result = connectionService.remove(id);
    if (!result.success) {
      return result;
    }
    await modbusService.removeSession(id);
    return { success: true };
  });
}

function registerModbusIpc() {
  registerConnectionsIpc();

  // Prueba unos parametros de red (guardados o no) con una conexion temporal.
  ipcMain.handle('modbus:test-connection', async (event, config) => {
    const { valid, errors } = validateModbusConfig(config);
    if (!valid) {
      return { success: false, message: 'Configuración incompleta o inválida: ' + errors.join(' ') };
    }
    const sanitized = sanitizeConfig(config);
    const result = await modbusService.testConnection(sanitized);
    logger.info(`Prueba de conexión ${sanitized.ip}:${sanitized.port} -> ${result.success ? 'OK' : 'FALLÓ (' + result.message + ')'}`);
    return result;
  });

  ipcMain.handle('modbus:connect', async (event, id) => {
    const connection = connectionService.get(id);
    if (!connection) {
      return { success: false, errors: ['La conexión no existe o ya fue eliminada.'], overview: overview() };
    }
    try {
      await modbusService.connect(connection);
      return { success: true, overview: overview() };
    } catch (err) {
      return { success: false, errors: [err.message], overview: overview() };
    }
  });

  ipcMain.handle('modbus:connect-all', async () => {
    const connections = loadConnections();
    const outcomes = await Promise.allSettled(connections.map((c) => modbusService.connect(c)));
    const errors = outcomes
      .map((o, i) => (o.status === 'rejected' ? `${connections[i].nombre}: ${o.reason.message}` : null))
      .filter(Boolean);
    return { success: errors.length === 0, errors, overview: overview() };
  });

  ipcMain.handle('modbus:disconnect', async (event, id) => {
    await modbusService.disconnect(id);
    const connection = connectionService.get(id);
    logger.info(`Conexión Modbus ${connection ? `"${connection.nombre}"` : id} cerrada por el usuario.`);
    return { success: true, overview: overview() };
  });

  ipcMain.handle('modbus:disconnect-all', async () => {
    await modbusService.disconnectAll();
    logger.info('Todas las conexiones Modbus cerradas por el usuario.');
    return { success: true, overview: overview() };
  });

  ipcMain.handle('modbus:get-status', () => overview());

  ipcMain.handle('modbus:read-variables', async () => {
    const connections = loadConnections();
    try {
      const { variables } = variableService.list();
      const { attempted, results, overview: ov } = await modbusService.readAll(connections, variables);
      if (!attempted) {
        const message = connections.length === 0
          ? 'No hay conexiones configuradas.'
          : 'No hay ninguna conexión Modbus activa con variables habilitadas.';
        return { success: false, message, results, overview: ov };
      }
      return { success: true, timestamp: new Date().toISOString(), results, overview: ov };
    } catch (err) {
      logger.error(`Fallo general al leer variables: ${err.message}`);
      return { success: false, message: err.message, overview: overview() };
    }
  });
}

module.exports = { registerModbusIpc };
