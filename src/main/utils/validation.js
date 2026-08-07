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
 */
function validateVariable(variable, existingVariables, excludeId) {
  const errors = [];

  if (!variable || typeof variable !== 'object') {
    return { valid: false, errors: ['La variable recibida no es válida.'] };
  }

  const nombre = typeof variable.nombre === 'string' ? variable.nombre.trim() : '';
  if (!nombre) {
    errors.push('El nombre de la variable no puede estar vacío.');
  } else {
    const duplicada = (existingVariables || []).some(
      (v) => v.id !== excludeId && v.nombre.trim().toLowerCase() === nombre.toLowerCase()
    );
    if (duplicada) {
      errors.push(`Ya existe una variable con el nombre "${nombre}".`);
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
  validateVariable,
  VALID_VARIABLE_TYPES,
  VALID_WORD_ORDERS,
  VALID_EXTRA_OPERATIONS,
  TYPE_MIN_REGISTERS
};
