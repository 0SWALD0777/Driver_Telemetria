const connectionService = require('./connectionService');
const variableService = require('./variableService');
const logger = require('../utils/logger');

const EXPORT_FORMAT_VERSION = 2;

/**
 * Junta todas las conexiones y variables en un unico paquete exportable,
 * para poder respaldarlas o llevarlas a otra instalacion.
 */
function buildExportBundle() {
  const { connections } = connectionService.list();
  const { variables } = variableService.list();
  return {
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    connections,
    variables
  };
}

/**
 * Obtiene la lista de conexiones del paquete. Acepta el formato actual
 * (connections: [...]) y el formato anterior de una sola conexion
 * (modbusConfig: {...}), que se convierte en "Conexión 1".
 */
function extractConnections(bundle) {
  if (Array.isArray(bundle.connections)) {
    return bundle.connections;
  }
  if (bundle.modbusConfig && typeof bundle.modbusConfig === 'object') {
    return [{ ...bundle.modbusConfig, id: 'conn_001', nombre: bundle.modbusConfig.nombre || 'Conexión 1' }];
  }
  return null;
}

/**
 * Valida y aplica un paquete importado: si alguna conexion o variable es
 * invalida, no se escribe nada (todo o nada). Reemplaza por completo las
 * conexiones y variables actuales.
 */
function applyImportedBundle(bundle) {
  if (!bundle || typeof bundle !== 'object') {
    return { success: false, errors: ['El archivo seleccionado no tiene un formato válido.'] };
  }

  const inputConnections = extractConnections(bundle);
  if (!inputConnections) {
    return { success: false, errors: ['El archivo no contiene conexiones Modbus.'] };
  }

  const connResult = connectionService.prepareAll(inputConnections);
  if (!connResult.success) {
    return { success: false, errors: connResult.errors };
  }

  const connectionIds = connResult.connections.map((c) => c.id);
  const fallbackId = connectionIds[0] || '';
  // Las variables del formato anterior no traen conexionId: van a la
  // primera conexion. Las del formato actual se remapean por si el id de
  // su conexion cambio al importarla.
  const inputVariables = (Array.isArray(bundle.variables) ? bundle.variables : []).map((v) => {
    if (!v || typeof v !== 'object') return v;
    const original = typeof v.conexionId === 'string' ? v.conexionId.trim() : '';
    return { ...v, conexionId: original ? (connResult.idMap[original] || original) : fallbackId };
  });

  const varResult = variableService.prepareAll(inputVariables, connectionIds);
  if (!varResult.success) {
    return { success: false, errors: varResult.errors };
  }

  connectionService.writeAll(connResult.connections);
  variableService.writeAll(varResult.variables);

  logger.info(`Configuración importada: ${connResult.connections.length} conexión(es) y ${varResult.variables.length} variable(s).`);
  return { success: true, connections: connResult.connections, variables: varResult.variables };
}

module.exports = { buildExportBundle, applyImportedBundle };
