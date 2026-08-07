const jsonStorageService = require('./jsonStorageService');
const variableService = require('./variableService');
const { validateModbusConfig } = require('../utils/validation');
const logger = require('../utils/logger');

const CONFIG_FILE = 'modbus-config.json';
const DEFAULT_CONFIG = { ip: '192.168.1.100', port: 502, unitId: 1, timeout: 3000 };

/**
 * Junta la configuracion de conexion y las variables en un unico paquete
 * exportable, para poder respaldarlas o llevarlas a otra instalacion.
 */
function buildExportBundle() {
  const { data: modbusConfig } = jsonStorageService.readJsonFile(CONFIG_FILE, DEFAULT_CONFIG);
  const { variables } = variableService.list();
  return {
    exportedAt: new Date().toISOString(),
    modbusConfig,
    variables
  };
}

/**
 * Valida y aplica un paquete importado: si la configuracion de conexion o
 * alguna variable es invalida, no se escribe nada (todo o nada).
 */
function applyImportedBundle(bundle) {
  if (!bundle || typeof bundle !== 'object') {
    return { success: false, errors: ['El archivo seleccionado no tiene un formato válido.'] };
  }

  const { valid, errors } = validateModbusConfig(bundle.modbusConfig);
  if (!valid) {
    return { success: false, errors: ['Configuración de conexión inválida: ' + errors.join(' ')] };
  }

  const variablesResult = variableService.replaceAll(bundle.variables || []);
  if (!variablesResult.success) {
    return { success: false, errors: variablesResult.errors };
  }

  const sanitizedConfig = {
    ip: String(bundle.modbusConfig.ip).trim(),
    port: Number(bundle.modbusConfig.port),
    unitId: Number(bundle.modbusConfig.unitId),
    timeout: Number(bundle.modbusConfig.timeout)
  };
  jsonStorageService.writeJsonFile(CONFIG_FILE, sanitizedConfig);

  logger.info('Configuración importada correctamente desde archivo externo.');
  return { success: true, config: sanitizedConfig, variables: variablesResult.variables };
}

module.exports = { buildExportBundle, applyImportedBundle };
