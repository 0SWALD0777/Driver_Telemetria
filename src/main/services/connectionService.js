const jsonStorageService = require('./jsonStorageService');
const { validateConnection } = require('../utils/validation');
const logger = require('../utils/logger');

/**
 * CRUD de las conexiones Modbus TCP guardadas en connections.json. Cada
 * conexion representa un equipo (IP + puerto + Unit ID) y las variables se
 * asignan a una de ellas mediante su campo conexionId.
 *
 * Este modulo no depende de variableService para evitar una dependencia
 * circular: la regla "no borrar una conexion con variables" se aplica en
 * el canal IPC.
 */
const CONNECTIONS_FILE = 'connections.json';

function readAll() {
  const result = jsonStorageService.readJsonFile(CONNECTIONS_FILE, []);
  return { ...result, data: Array.isArray(result.data) ? result.data : [] };
}

function writeAll(connections) {
  jsonStorageService.writeJsonFile(CONNECTIONS_FILE, connections);
}

function generateId(existingConnections) {
  const ids = new Set(existingConnections.map((c) => c.id));
  let n = existingConnections.length + 1;
  let id = `conn_${String(n).padStart(3, '0')}`;
  while (ids.has(id)) {
    n += 1;
    id = `conn_${String(n).padStart(3, '0')}`;
  }
  return id;
}

function normalize(input, id) {
  return {
    id,
    nombre: String(input.nombre).trim(),
    ip: String(input.ip).trim(),
    port: Number(input.port),
    unitId: Number(input.unitId),
    timeout: Number(input.timeout)
  };
}

function list() {
  const { data, recovered, recoveryMessage } = readAll();
  return { connections: data, recovered, recoveryMessage };
}

function get(id) {
  return readAll().data.find((c) => c.id === id) || null;
}

function create(input) {
  const { data: connections } = readAll();
  const { valid, errors } = validateConnection(input, connections, null);
  if (!valid) {
    return { success: false, errors };
  }

  const connection = normalize(input, generateId(connections));
  connections.push(connection);
  writeAll(connections);
  logger.info(`Conexión creada: ${connection.id} "${connection.nombre}" (${connection.ip}:${connection.port}, Unit ID ${connection.unitId})`);
  return { success: true, connection };
}

/**
 * Actualiza una conexion existente. Devuelve tambien la version anterior
 * para que quien llama decida si hay que reconectar (cambio de IP, etc.).
 */
function update(input) {
  if (!input || !input.id) {
    return { success: false, errors: ['Falta el identificador de la conexión a actualizar.'] };
  }

  const { data: connections } = readAll();
  const index = connections.findIndex((c) => c.id === input.id);
  if (index === -1) {
    return { success: false, errors: ['La conexión no existe o ya fue eliminada.'] };
  }

  const { valid, errors } = validateConnection(input, connections, input.id);
  if (!valid) {
    return { success: false, errors };
  }

  const previous = connections[index];
  const updated = normalize(input, input.id);
  connections[index] = updated;
  writeAll(connections);
  logger.info(`Conexión actualizada: ${updated.id} "${updated.nombre}" (${updated.ip}:${updated.port}, Unit ID ${updated.unitId})`);
  return { success: true, connection: updated, previous };
}

function remove(id) {
  const { data: connections } = readAll();
  const index = connections.findIndex((c) => c.id === id);
  if (index === -1) {
    return { success: false, errors: ['La conexión no existe o ya fue eliminada.'] };
  }

  const [removed] = connections.splice(index, 1);
  writeAll(connections);
  logger.info(`Conexión eliminada: ${removed.id} "${removed.nombre}"`);
  return { success: true, connection: removed };
}

/**
 * Valida un lote completo de conexiones (usado al importar) SIN escribirlo.
 * Devuelve las conexiones normalizadas y un mapa idOriginal -> idFinal,
 * por si algun id del archivo venia vacio o repetido y hubo que generarlo.
 */
function prepareAll(inputConnections) {
  if (!Array.isArray(inputConnections)) {
    return { success: false, errors: ['El archivo no contiene una lista de conexiones válida.'] };
  }

  const accepted = [];
  const idMap = {};
  for (let i = 0; i < inputConnections.length; i += 1) {
    const item = inputConnections[i];
    const { valid, errors } = validateConnection(item, accepted, null);
    if (!valid) {
      const nombre = item && item.nombre ? item.nombre : `#${i + 1}`;
      return { success: false, errors: [`Conexión "${nombre}": ${errors.join(' ')}`] };
    }

    const originalId = typeof item.id === 'string' ? item.id.trim() : '';
    let id = originalId;
    if (!id || accepted.some((c) => c.id === id)) {
      id = generateId(accepted);
    }
    if (originalId) {
      idMap[originalId] = id;
    }
    accepted.push(normalize(item, id));
  }

  return { success: true, connections: accepted, idMap };
}

module.exports = { list, get, create, update, remove, prepareAll, writeAll, normalize };
