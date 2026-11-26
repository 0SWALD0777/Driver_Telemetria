const fs = require('fs');
const jsonStorageService = require('./jsonStorageService');
const connectionService = require('./connectionService');
const { validateModbusConfig } = require('../utils/validation');
const logger = require('../utils/logger');

/**
 * Migra los datos de la version con UNA sola conexion (modbus-config.json)
 * a la version con varias conexiones (connections.json + conexionId en
 * cada variable). Se ejecuta al arrancar y es idempotente: si los datos ya
 * estan migrados no hace nada.
 *
 * modbus-config.json no se borra; queda como respaldo de la version anterior.
 */
const LEGACY_CONFIG_FILE = 'modbus-config.json';
const CONNECTIONS_FILE = 'connections.json';
const VARIABLES_FILE = 'variables.json';
const DEFAULT_CONFIG = { ip: '192.168.1.100', port: 502, unitId: 1, timeout: 3000 };

function fileExists(fileName) {
  return fs.existsSync(jsonStorageService.getFilePath(fileName));
}

function legacyConnection(config) {
  return connectionService.normalize({ ...config, nombre: 'Conexión 1' }, 'conn_001');
}

function migrateConnections() {
  if (fileExists(CONNECTIONS_FILE)) {
    return connectionService.list().connections;
  }

  const connections = [];
  if (fileExists(LEGACY_CONFIG_FILE)) {
    const { data } = jsonStorageService.readJsonFile(LEGACY_CONFIG_FILE, DEFAULT_CONFIG);
    if (validateModbusConfig(data).valid) {
      connections.push(legacyConnection(data));
      logger.info(`Migración: la configuración anterior (${data.ip}:${data.port}) se convirtió en "Conexión 1".`);
    }
  }
  connectionService.writeAll(connections);
  return connections;
}

function migrateVariables(connections) {
  if (!fileExists(VARIABLES_FILE)) {
    return;
  }

  const { data: variables } = jsonStorageService.readJsonFile(VARIABLES_FILE, []);
  if (!Array.isArray(variables)) {
    return;
  }

  const pending = variables.filter((v) => v && typeof v === 'object' && !v.conexionId);
  if (pending.length === 0) {
    return;
  }

  // Hay variables de la version anterior pero ninguna conexion valida a la
  // cual asignarlas: se crea una con los valores predeterminados.
  if (connections.length === 0) {
    connections.push(legacyConnection(DEFAULT_CONFIG));
    connectionService.writeAll(connections);
    logger.info('Migración: se creó "Conexión 1" con valores predeterminados para asignarle las variables existentes.');
  }

  const targetId = connections[0].id;
  pending.forEach((v) => {
    v.conexionId = targetId;
  });
  jsonStorageService.writeJsonFile(VARIABLES_FILE, variables);
  logger.info(`Migración: ${pending.length} variable(s) asignada(s) a la conexión "${connections[0].nombre}".`);
}

function migrate() {
  try {
    const connections = migrateConnections();
    migrateVariables(connections);
  } catch (err) {
    logger.error(`Error durante la migración de datos a múltiples conexiones: ${err.message}`);
  }
}

module.exports = { migrate };
