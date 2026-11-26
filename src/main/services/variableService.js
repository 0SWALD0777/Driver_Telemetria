const jsonStorageService = require('./jsonStorageService');
const connectionService = require('./connectionService');
const { validateVariable } = require('../utils/validation');
const logger = require('../utils/logger');

const VARIABLES_FILE = 'variables.json';
const DEFAULT_VARIABLES = [];

function readAll() {
  const result = jsonStorageService.readJsonFile(VARIABLES_FILE, DEFAULT_VARIABLES);
  return { ...result, data: Array.isArray(result.data) ? result.data : [] };
}

function currentConnectionIds() {
  return connectionService.list().connections.map((c) => c.id);
}

function writeAll(variables) {
  jsonStorageService.writeJsonFile(VARIABLES_FILE, variables);
}

function generateId(existingVariables) {
  const ids = new Set(existingVariables.map((v) => v.id));
  let n = existingVariables.length + 1;
  let id = `var_${String(n).padStart(3, '0')}`;
  while (ids.has(id)) {
    n += 1;
    id = `var_${String(n).padStart(3, '0')}`;
  }
  return id;
}

function normalize(input, id) {
  return {
    id,
    conexionId: String(input.conexionId).trim(),
    nombre: String(input.nombre).trim(),
    direccionRegistro: Number(input.direccionRegistro),
    cantidadRegistros: Number(input.cantidadRegistros),
    tipo: input.tipo,
    unidadMedida: input.unidadMedida ? String(input.unidadMedida).trim() : '',
    factorEscala: Number(input.factorEscala),
    decimales: Number(input.decimales),
    ordenPalabras: input.ordenPalabras,
    habilitada: Boolean(input.habilitada),
    operacionExtra: input.operacionExtra || 'ninguna',
    valorOperacion: input.operacionExtra && input.operacionExtra !== 'ninguna' ? Number(input.valorOperacion) : 0
  };
}

function list() {
  const { data, recovered, recoveryMessage } = readAll();
  return { variables: data, recovered, recoveryMessage };
}

function create(input) {
  const { data: variables } = readAll();
  const { valid, errors } = validateVariable(input, variables, null, currentConnectionIds());
  if (!valid) {
    return { success: false, errors };
  }

  const variable = normalize(input, generateId(variables));
  variables.push(variable);
  writeAll(variables);
  logger.info(`Variable creada: ${variable.id} (${variable.nombre})`);
  return { success: true, variable };
}

function update(input) {
  if (!input || !input.id) {
    return { success: false, errors: ['Falta el identificador de la variable a actualizar.'] };
  }

  const { data: variables } = readAll();
  const index = variables.findIndex((v) => v.id === input.id);
  if (index === -1) {
    return { success: false, errors: ['La variable no existe o ya fue eliminada.'] };
  }

  const { valid, errors } = validateVariable(input, variables, input.id, currentConnectionIds());
  if (!valid) {
    return { success: false, errors };
  }

  const updated = normalize(input, input.id);
  variables[index] = updated;
  writeAll(variables);
  logger.info(`Variable actualizada: ${updated.id} (${updated.nombre})`);
  return { success: true, variable: updated };
}

/**
 * Valida un lote completo de variables (usado al importar) SIN escribirlo.
 * Cada variable se valida contra las ya aceptadas dentro de este mismo
 * lote (nombres duplicados por conexion) y contra la lista de conexiones
 * que se van a importar junto con ellas.
 */
function prepareAll(inputVariables, connectionIds) {
  if (!Array.isArray(inputVariables)) {
    return { success: false, errors: ['El archivo no contiene una lista de variables válida.'] };
  }

  const accepted = [];
  for (let i = 0; i < inputVariables.length; i += 1) {
    const item = inputVariables[i];
    const { valid, errors } = validateVariable(item, accepted, null, connectionIds);
    if (!valid) {
      const nombre = item && item.nombre ? item.nombre : `#${i + 1}`;
      return { success: false, errors: [`Variable "${nombre}": ${errors.join(' ')}`] };
    }

    let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
    if (!id || accepted.some((v) => v.id === id)) {
      id = generateId(accepted);
    }
    accepted.push(normalize(item, id));
  }

  return { success: true, variables: accepted };
}

function remove(id) {
  const { data: variables } = readAll();
  const index = variables.findIndex((v) => v.id === id);
  if (index === -1) {
    return { success: false, errors: ['La variable no existe o ya fue eliminada.'] };
  }

  const [removed] = variables.splice(index, 1);
  writeAll(variables);
  logger.info(`Variable eliminada: ${removed.id} (${removed.nombre})`);
  return { success: true };
}

module.exports = { list, create, update, remove, prepareAll, writeAll };
