const { ipcMain } = require('electron');
const jsonStorageService = require('../services/jsonStorageService');
const modbusService = require('../services/modbusService');
const variableService = require('../services/variableService');
const { validateModbusConfig } = require('../utils/validation');
const logger = require('../utils/logger');

const CONFIG_FILE = 'modbus-config.json';
const DEFAULT_CONFIG = { ip: '192.168.1.100', port: 502, unitId: 1, timeout: 3000 };

function sanitizeConfig(config) {
  return {
    ip: String(config.ip).trim(),
    port: Number(config.port),
    unitId: Number(config.unitId),
    timeout: Number(config.timeout)
  };
}

function readStoredConfig() {
  return jsonStorageService.readJsonFile(CONFIG_FILE, DEFAULT_CONFIG);
}

function registerModbusIpc() {
  ipcMain.handle('modbus:get-config', () => {
    const { data, recovered, recoveryMessage } = readStoredConfig();
    return { config: data, recovered, recoveryMessage };
  });

  ipcMain.handle('modbus:save-config', (event, config) => {
    const { valid, errors } = validateModbusConfig(config);
    if (!valid) {
      return { success: false, errors };
    }
    const sanitized = sanitizeConfig(config);
    jsonStorageService.writeJsonFile(CONFIG_FILE, sanitized);
    logger.info(`Configuración Modbus guardada: ${JSON.stringify(sanitized)}`);
    return { success: true, config: sanitized };
  });

  ipcMain.handle('modbus:test-connection', async () => {
    const { data } = readStoredConfig();
    const { valid, errors } = validateModbusConfig(data);
    if (!valid) {
      return { success: false, message: 'Configuración incompleta o inválida: ' + errors.join(' ') };
    }
    const result = await modbusService.testConnection(sanitizeConfig(data));
    logger.info(`Prueba de conexión ${data.ip}:${data.port} -> ${result.success ? 'OK' : 'FALLÓ (' + result.message + ')'}`);
    return result;
  });

  ipcMain.handle('modbus:connect', async () => {
    const { data } = readStoredConfig();
    const { valid, errors } = validateModbusConfig(data);
    if (!valid) {
      return { success: false, errors, status: modbusService.getStatus() };
    }
    try {
      const status = await modbusService.connect(sanitizeConfig(data));
      return { success: true, status };
    } catch (err) {
      return { success: false, errors: [err.message], status: modbusService.getStatus() };
    }
  });

  ipcMain.handle('modbus:disconnect', async () => {
    const status = await modbusService.disconnect();
    logger.info('Conexión Modbus cerrada por el usuario.');
    return { success: true, status };
  });

  ipcMain.handle('modbus:get-status', () => {
    return modbusService.getStatus();
  });

  ipcMain.handle('modbus:read-variables', async () => {
    // Reconexion automatica: solo si la conexion se perdio de forma
    // inesperada (no si el usuario desconecto explicitamente).
    if (modbusService.shouldAttemptReconnect()) {
      const { data: config } = readStoredConfig();
      const { valid } = validateModbusConfig(config);
      if (valid) {
        try {
          await modbusService.connect(sanitizeConfig(config));
          logger.info('Reconexión automática exitosa tras una pérdida de conexión.');
        } catch (err) {
          logger.error(`Intento de reconexión automática falló: ${err.message}`);
        }
      }
    }

    const status = modbusService.getStatus();
    if (status.status !== 'connected') {
      return { success: false, message: 'No hay una conexión Modbus activa.', status };
    }
    try {
      const { variables } = variableService.list();
      const enabled = variables.filter((v) => v.habilitada);
      const results = await modbusService.readVariables(enabled);
      return { success: true, timestamp: new Date().toISOString(), results, status: modbusService.getStatus() };
    } catch (err) {
      logger.error(`Fallo general al leer variables: ${err.message}`);
      return { success: false, message: err.message, status: modbusService.getStatus() };
    }
  });
}

module.exports = { registerModbusIpc };
