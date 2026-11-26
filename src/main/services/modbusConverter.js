const { TYPE_MIN_REGISTERS } = require('../utils/validation');

/**
 * Combinaciones de orden de palabras/bytes soportadas, usando la
 * nomenclatura estandar de la industria: ABCD (normal / big endian),
 * CDAB (swap de palabras), BADC (swap de bytes) y DCBA (swap de
 * palabras y bytes / little endian completo).
 */
const WORD_ORDER_FLAGS = {
  normal: { swapWords: false, swapBytes: false },
  swap_words: { swapWords: true, swapBytes: false },
  swap_bytes: { swapWords: false, swapBytes: true },
  swap_words_bytes: { swapWords: true, swapBytes: true }
};

/**
 * Construye un Buffer de bytes a partir de los registros de 16 bits leidos,
 * reordenando palabras y/o bytes segun corresponda. El buffer resultante
 * siempre se interpreta despues en Big Endian, ya que el reordenamiento ya
 * deja los bytes en la secuencia final correcta.
 */
function buildBuffer(registers, ordenPalabras) {
  const flags = WORD_ORDER_FLAGS[ordenPalabras] || WORD_ORDER_FLAGS.normal;
  const words = flags.swapWords ? [...registers].reverse() : registers;

  const buffer = Buffer.alloc(words.length * 2);
  words.forEach((word, index) => {
    const offset = index * 2;
    if (flags.swapBytes) {
      buffer.writeUInt8(word & 0xff, offset);
      buffer.writeUInt8((word >> 8) & 0xff, offset + 1);
    } else {
      buffer.writeUInt16BE(word & 0xffff, offset);
    }
  });
  return buffer;
}

/**
 * Aplica la operacion extra opcional de una variable (suma/resta/
 * multiplicacion/division contra un valor fijo que define el usuario).
 */
function applyExtraOperation(value, operacionExtra, valorOperacion) {
  const operando = Number(valorOperacion);
  switch (operacionExtra) {
    case 'suma':
      return value + operando;
    case 'resta':
      return value - operando;
    case 'multiplicacion':
      return value * operando;
    case 'division':
      if (operando === 0) {
        throw new Error('No se puede dividir entre cero (operación extra).');
      }
      return value / operando;
    case 'ninguna':
    default:
      return value;
  }
}

function decodeValue(buffer, tipo) {
  switch (tipo) {
    case 'int16':
      return buffer.readInt16BE(0);
    case 'uint16':
      return buffer.readUInt16BE(0);
    case 'int32':
      return buffer.readInt32BE(0);
    case 'uint32':
      return buffer.readUInt32BE(0);
    case 'float32':
      return buffer.readFloatBE(0);
    default:
      throw new Error(`Tipo de dato no soportado: ${tipo}`);
  }
}

/**
 * Convierte los registros Holding Register crudos (enteros de 16 bits) de
 * una variable a su valor final, aplicando orden de palabras/bytes, factor
 * de escala y decimales. Este es el unico punto de conversion de la
 * aplicacion; ningun otro modulo debe reimplementar esta logica.
 *
 * @param {number[]} registers registros crudos devueltos por readHoldingRegisters.
 * @param {Object} variable la variable (tipo, ordenPalabras, factorEscala, decimales).
 * @returns {{ raw: number, value: number }} raw = valor sin escalar, value = valor final redondeado.
 */
function convertRegisters(registers, variable) {
  const minRegs = TYPE_MIN_REGISTERS[variable.tipo];
  if (!minRegs) {
    throw new Error(`Tipo de dato no soportado: ${variable.tipo}`);
  }
  if (!Array.isArray(registers) || registers.length < minRegs) {
    throw new Error(
      `Se esperaban ${minRegs} registro(s) para el tipo ${variable.tipo}, se recibieron ${registers ? registers.length : 0}.`
    );
  }

  const buffer = buildBuffer(registers.slice(0, minRegs), variable.ordenPalabras);
  const raw = decodeValue(buffer, variable.tipo);
  const scaled = raw * Number(variable.factorEscala);
  const withExtraOp = applyExtraOperation(scaled, variable.operacionExtra || 'ninguna', variable.valorOperacion);
  const decimales = Number(variable.decimales);
  const value = Number(withExtraOp.toFixed(decimales));

  return { raw, value };
}

module.exports = { convertRegisters };
