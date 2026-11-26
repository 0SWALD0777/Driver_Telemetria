function isValidIp(value) {
  if (typeof value !== 'string') {
    return false;
  }
  const parts = value.trim().split('.');
  if (parts.length !== 4) {
    return false;
  }
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) {
      return false;
    }
    const n = Number(part);
    return n >= 0 && n <= 255;
  });
}

/**
 * Vuelve a validar la configuracion Modbus en el proceso principal, sin
 * confiar en la validacion ya realizada en el formulario del renderer.
 */
function validateModbusConfig(config) {
  const errors = [];

  if (!config || typeof config !== 'object') {
    return { valid: false, errors: ['La configuración recibida no es válida.'] };
  }

  if (!isValidIp(config.ip)) {
    errors.push('La dirección IP no es válida. Formato esperado: 0-255.0-255.0-255.0-255.');
  }

  const port = Number(config.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('El puerto debe ser un número entero entre 1 y 65535.');
  }

  const unitId = Number(config.unitId);
  if (!Number.isInteger(unitId) || unitId < 0 || unitId > 255) {
    errors.push('El Unit ID (esclavo) debe ser un número entero entre 0 y 255.');
  }

  const timeout = Number(config.timeout);
  if (!Number.isInteger(timeout) || timeout < 100) {
    errors.push('El timeout debe ser un número entero mayor o igual a 100 ms.');
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Valida una conexion Modbus con nombre (una de las varias que puede tener
 * la app). Ademas de los parametros de red, exige un nombre unico y evita
 * dos conexiones identicas (misma IP, puerto y Unit ID).
 *
 * @param {Object} connection la conexion a validar.
 * @param {Array} existingConnections conexiones actuales (para chequear duplicados).
 * @param {string|null} excludeId id a excluir del chequeo de duplicados (uso en edicion).
 */
function validateConnection(connection, existingConnections, excludeId) {
  if (!connection || typeof connection !== 'object') {
    return { valid: false, errors: ['La conexión recibida no es válida.'] };
  }

  const errors = [];
  const others = (existingConnections || []).filter((c) => c.id !== excludeId);

  const nombre = typeof connection.nombre === 'string' ? connection.nombre.trim() : '';
  if (!nombre) {
    errors.push('El nombre de la conexión no puede estar vacío.');
  } else if (nombre.length > 60) {
    errors.push('El nombre de la conexión no puede tener más de 60 caracteres.');
  } else if (others.some((c) => String(c.nombre).trim().toLowerCase() === nombre.toLowerCase())) {
    errors.push(`Ya existe una conexión con el nombre "${nombre}".`);
  }

  const base = validateModbusConfig(connection);
  errors.push(...base.errors);

  if (base.valid) {
    const ip = String(connection.ip).trim();
    const port = Number(connection.port);
    const unitId = Number(connection.unitId);
    const twin = others.find((c) => String(c.ip).trim() === ip && Number(c.port) === port && Number(c.unitId) === unitId);
    if (twin) {
      errors.push(`La conexión "${twin.nombre}" ya usa ${ip}:${port} con Unit ID ${unitId}.`);
    }
  }

  return { valid: errors.length === 0, errors };
}

const VALID_VARIABLE_TYPES = ['int16', 'uint16', 'int32', 'uint32', 'float32'];
const VALID_WORD_ORDERS = ['normal', 'swap_words', 'swap_bytes', 'swap_words_bytes'];
const VALID_EXTRA_OPERATIONS = ['ninguna', 'suma', 'resta', 'multiplicacion', 'division'];

// Registros minimos que exige cada tipo de dato (16 bits = 1, 32 bits = 2).
const TYPE_MIN_REGISTERS = {
  int16: 1,
  uint16: 1,
  int32: 2,
  uint32: 2,
  float32: 2
};

/**
 * Vuelve a validar una variable en el proceso principal, sin confiar en la
 * validacion ya realizada en el formulario del renderer.
 *
 * @param {Object} variable la variable a validar.
 * @param {Array} existingVariables lista actual de variables (para chequear nombres duplicados).
 * @param {string|null} excludeId id a excluir del chequeo de duplicados (uso en edicion).
 * @param {Array<string>} connectionIds ids de las conexiones existentes; la variable debe
 *   pertenecer a una de ellas. El nombre solo debe ser unico dentro de su conexion.
 */
function validateVariable(variable, existingVariables, excludeId, connectionIds) {
  const errors = [];

  if (!variable || typeof variable !== 'object') {
    return { valid: false, errors: ['La variable recibida no es válida.'] };
  }

  const conexionId = typeof variable.conexionId === 'string' ? variable.conexionId.trim() : '';
  if (!conexionId) {
    errors.push('Selecciona la conexión a la que pertenece la variable.');
  } else if (Array.isArray(connectionIds) && !connectionIds.includes(conexionId)) {
    errors.push('La conexión seleccionada no existe.');
  }

  const nombre = typeof variable.nombre === 'string' ? variable.nombre.trim() : '';
  if (!nombre) {
    errors.push('El nombre de la variable no puede estar vacío.');
  } else {
    const duplicada = (existingVariables || []).some(
      (v) => v.id !== excludeId &&
        v.conexionId === conexionId &&
        String(v.nombre).trim().toLowerCase() === nombre.toLowerCase()
    );
    if (duplicada) {
      errors.push(`Ya existe una variable con el nombre "${nombre}" en esta conexión.`);
    }
  }

  const direccion = Number(variable.direccionRegistro);
  if (!Number.isInteger(direccion) || direccion < 0 || direccion > 65535) {
    errors.push('La dirección del registro debe ser un número entero entre 0 y 65535.');
  }

  if (!VALID_VARIABLE_TYPES.includes(variable.tipo)) {
    errors.push(`El tipo de dato debe ser uno de: ${VALID_VARIABLE_TYPES.join(', ')}.`);
  } else {
    const cantidad = Number(variable.cantidadRegistros);
    const minimo = TYPE_MIN_REGISTERS[variable.tipo];
    if (!Number.isInteger(cantidad) || cantidad < minimo) {
      errors.push(`El tipo ${variable.tipo} requiere al menos ${minimo} registro(s).`);
    }
  }

  if (!VALID_WORD_ORDERS.includes(variable.ordenPalabras)) {
    errors.push(`El orden de palabras debe ser uno de: ${VALID_WORD_ORDERS.join(', ')}.`);
  }

  const factor = Number(variable.factorEscala);
  if (!Number.isFinite(factor) || factor === 0) {
    errors.push('El factor de escala debe ser un número distinto de cero.');
  }

  const decimales = Number(variable.decimales);
  if (!Number.isInteger(decimales) || decimales < 0 || decimales > 10) {
    errors.push('Los decimales deben ser un número entero entre 0 y 10.');
  }

  const operacionExtra = variable.operacionExtra || 'ninguna';
  if (!VALID_EXTRA_OPERATIONS.includes(operacionExtra)) {
    errors.push(`La operación extra debe ser una de: ${VALID_EXTRA_OPERATIONS.join(', ')}.`);
  } else if (operacionExtra !== 'ninguna') {
    const valorOperacion = Number(variable.valorOperacion);
    if (!Number.isFinite(valorOperacion)) {
      errors.push('El valor de la operación extra debe ser un número.');
    } else if (operacionExtra === 'division' && valorOperacion === 0) {
      errors.push('El valor de la operación extra no puede ser cero cuando la operación es división.');
    }
  }

  return { valid: errors.length === 0, errors };
}

module.exports = {
  isValidIp,
  validateModbusConfig,
  validateConnection,
  validateVariable,
  VALID_VARIABLE_TYPES,
  VALID_WORD_ORDERS,
  VALID_EXTRA_OPERATIONS,
  TYPE_MIN_REGISTERS
};
