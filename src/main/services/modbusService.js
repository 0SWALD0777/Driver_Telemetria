const ModbusRTU = require('modbus-serial');
const logger = require('../utils/logger');
const { convertRegisters } = require('./modbusConverter');

/**
 * Mantiene una unica conexion Modbus TCP viva mientras el sistema esta
 * conectado. Ningun otro modulo debe crear instancias de ModbusRTO por su
 * cuenta: toda lectura/escritura pasa por este servicio.
 */
let client = null;
let connectingPromise = null;
let status = 'disconnected'; // disconnected | connecting | connected | error
let lastError = null;
let currentConfig = null;
let connectedAt = null;
// true cuando el usuario pidio desconectar explicitamente, o al arrancar
// (aun no se ha conectado nunca). Distingue esos casos de una perdida de
// conexion inesperada, para saber cuando vale la pena reconectar solo.
let manuallyDisconnected = true;

// Estadisticas de lectura, compartidas por el Monitor en tiempo real y el Dashboard.
let lastReadAt = null;
let totalReads = 0;
let totalErrors = 0;

function getStatus() {
  return {
    status,
    ip: currentConfig ? currentConfig.ip : null,
    port: currentConfig ? currentConfig.port : null,
    unitId: currentConfig ? currentConfig.unitId : null,
    lastError,
    connectedAt,
    lastReadAt,
    totalReads,
    totalErrors
  };
}

function buildClient(config) {
  const newClient = new ModbusRTU();
  newClient.setTimeout(config.timeout);
  return newClient;
}

/**
 * Abre la conexion Modbus TCP usando la configuracion indicada. Si ya existe
 * una conexion abierta, la reutiliza (evita crear una conexion nueva por
 * cada solicitud). Si ya hay un intento de conexion en curso, retorna esa
 * misma promesa en lugar de iniciar una segunda conexion en paralelo.
 */
async function connect(config) {
  if (client && client.isOpen) {
    return getStatus();
  }

  if (connectingPromise) {
    return connectingPromise;
  }

  status = 'connecting';
  lastError = null;

  connectingPromise = (async () => {
    const newClient = buildClient(config);
    try {
      await newClient.connectTCP(config.ip, { port: config.port });
      newClient.setID(config.unitId);

      newClient.on('close', () => {
        status = 'disconnected';
        connectedAt = null;
      });
      newClient.on('error', (err) => {
        status = 'error';
        lastError = err.message;
        logger.error(`Error en la conexión Modbus (${config.ip}:${config.port}): ${err.message}`);
      });

      client = newClient;
      status = 'connected';
      connectedAt = new Date().toISOString();
      currentConfig = config;
      manuallyDisconnected = false;
      logger.info(`Conectado a ${config.ip}:${config.port} (Unit ID ${config.unitId}, timeout ${config.timeout}ms)`);
      return getStatus();
    } catch (err) {
      status = 'error';
      lastError = err.message;
      currentConfig = config;
      client = null;
      logger.error(`Fallo al conectar a ${config.ip}:${config.port}: ${err.message}`);
      throw err;
    } finally {
      connectingPromise = null;
    }
  })();

  return connectingPromise;
}

async function disconnect() {
  manuallyDisconnected = true;
  if (client) {
    try {
      await client.close();
    } catch (err) {
      logger.error(`Error al cerrar la conexión Modbus: ${err.message}`);
    }
    client = null;
  }
  status = 'disconnected';
  connectedAt = null;
  return getStatus();
}

/**
 * Indica si vale la pena intentar una reconexion automatica: solo cuando
 * hubo una conexion previa que se perdio de forma inesperada (no cuando el
 * usuario desconecto explicitamente ni mientras ya se esta conectando).
 */
function shouldAttemptReconnect() {
  return !manuallyDisconnected && status !== 'connected' && status !== 'connecting';
}

/**
 * Abre una conexion temporal solo para verificar alcanzabilidad del
 * dispositivo, y la cierra inmediatamente. No afecta la conexion principal
 * que pueda estar activa.
 */
async function testConnection(config) {
  const testClient = buildClient(config);
  try {
    await testClient.connectTCP(config.ip, { port: config.port });
    await testClient.close();
    return { success: true, message: 'Conexión establecida correctamente.' };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

function getClient() {
  return client && client.isOpen ? client : null;
}

/**
 * Marca la conexion como perdida y destruye el socket para que el proximo
 * intento de conexion cree uno nuevo.
 *
 * Esto es necesario porque, ante una caida "silenciosa" (cable
 * desconectado, dispositivo apagado sin enviar FIN/RST), el socket TCP no
 * emite 'close' ni 'error' por si solo: sigue reportando isOpen=true
 * indefinidamente aunque ya no responda nada. La unica señal real de que
 * se perdio la comunicacion es que las lecturas empiezan a fallar por
 * timeout, asi que readVariables() llama a esta funcion cuando TODAS las
 * variables de un ciclo fallan.
 */
function markConnectionLost(message) {
  if (status !== 'error') {
    logger.error(`Comunicación perdida con el dispositivo: ${message}`);
  }
  status = 'error';
  lastError = message;
  connectedAt = null;

  const deadClient = client;
  client = null;
  if (deadClient) {
    try {
      deadClient.destroy(() => {});
    } catch (err) {
      // el socket ya podria estar destruido; no es un error relevante para el usuario
    }
  }
}

/**
 * Lee un lote de variables Holding Register usando la conexion activa.
 * Cada variable se lee y convierte de forma independiente: si una falla
 * (direccion fuera de rango, timeout, etc.) se registra su error sin
 * interrumpir la lectura del resto.
 *
 * @param {Array} variables variables habilitadas a leer.
 * @returns {Array} un resultado por variable, con formatted="ERROR" si falló.
 */
async function readVariables(variables) {
  const activeClient = getClient();
  if (!activeClient) {
    throw new Error('No hay una conexión Modbus activa.');
  }

  const results = [];
  let errorsInThisRead = 0;
  let lastFailureMessage = null;

  for (const variable of variables) {
    try {
      const response = await activeClient.readHoldingRegisters(
        variable.direccionRegistro,
        variable.cantidadRegistros
      );
      const { raw, value } = convertRegisters(response.data, variable);
      const unidad = variable.unidadMedida ? ` ${variable.unidadMedida}` : '';
      results.push({
        id: variable.id,
        nombre: variable.nombre,
        unidadMedida: variable.unidadMedida,
        ok: true,
        raw,
        value,
        formatted: `${value.toFixed(variable.decimales)}${unidad}`,
        error: null
      });
    } catch (err) {
      errorsInThisRead += 1;
      lastFailureMessage = err.message;
      logger.error(
        `Error leyendo variable ${variable.id} (${variable.nombre}) en dirección ${variable.direccionRegistro}: ${err.message}`
      );
      results.push({
        id: variable.id,
        nombre: variable.nombre,
        unidadMedida: variable.unidadMedida,
        ok: false,
        raw: null,
        value: null,
        formatted: 'ERROR',
        error: err.message
      });
    }
  }

  lastReadAt = new Date().toISOString();
  totalReads += 1;
  totalErrors += errorsInThisRead;

  // Si TODAS las variables del ciclo fallaron, es la señal de que se perdio
  // la comunicacion con el dispositivo (no un problema puntual de una sola
  // direccion). El socket TCP puede seguir reportandose "abierto" aunque el
  // dispositivo ya no responda, asi que hay que forzar la deteccion aqui.
  if (variables.length > 0 && errorsInThisRead === variables.length) {
    markConnectionLost(lastFailureMessage || 'Se perdió la comunicación con el dispositivo.');
  }

  return results;
}

module.exports = {
  connect,
  disconnect,
  testConnection,
  getStatus,
  getClient,
  readVariables,
  shouldAttemptReconnect
};
