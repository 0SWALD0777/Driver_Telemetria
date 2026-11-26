const ModbusRTU = require('modbus-serial');
const logger = require('../utils/logger');
const { convertRegisters } = require('./modbusConverter');

/**
 * Mantiene una sesion Modbus TCP por cada conexion configurada (una
 * conexion = un equipo: IP + puerto + Unit ID). Cada sesion tiene su
 * propio cliente, estado, reconexion automatica y estadisticas, de modo
 * que la caida de un equipo no afecta a los demas.
 *
 * Ningun otro modulo debe crear instancias de ModbusRTU por su cuenta:
 * toda lectura pasa por este servicio.
 */
const sessions = new Map(); // conexionId -> sesion

// Estadisticas globales de ciclos de lectura (Monitor y Dashboard).
let totalCycles = 0;
let lastCycleAt = null;

function createSession(config) {
  return {
    config,
    client: null,
    connectingPromise: null,
    status: 'disconnected', // disconnected | connecting | connected | error
    lastError: null,
    connectedAt: null,
    // true cuando el usuario pidio desconectar explicitamente, o mientras
    // aun no se ha conectado nunca. Distingue esos casos de una perdida de
    // conexion inesperada, para saber cuando vale la pena reconectar solo.
    manuallyDisconnected: true,
    lastReadAt: null,
    totalReads: 0,
    totalErrors: 0
  };
}

function ensureSession(config) {
  let session = sessions.get(config.id);
  if (!session) {
    session = createSession(config);
    sessions.set(config.id, session);
  } else {
    session.config = config;
  }
  return session;
}

function describe(config) {
  return `"${config.nombre}" (${config.ip}:${config.port})`;
}

/**
 * Estado de una conexion. Si nunca se ha usado, se reporta desconectada.
 */
function getStatus(connection) {
  const s = sessions.get(connection.id);
  return {
    id: connection.id,
    nombre: connection.nombre,
    ip: connection.ip,
    port: connection.port,
    unitId: connection.unitId,
    status: s ? s.status : 'disconnected',
    lastError: s ? s.lastError : null,
    connectedAt: s ? s.connectedAt : null,
    lastReadAt: s ? s.lastReadAt : null,
    totalReads: s ? s.totalReads : 0,
    totalErrors: s ? s.totalErrors : 0
  };
}

/**
 * Resume el estado de todas las conexiones en un solo indicador:
 * none (sin conexiones), connected (todas), partial (algunas),
 * connecting, error o disconnected.
 */
function summarize(statuses) {
  const total = statuses.length;
  const count = (st) => statuses.filter((s) => s.status === st).length;
  const connected = count('connected');
  const connecting = count('connecting');
  const errored = statuses.filter((s) => s.status === 'error');

  let status;
  if (total === 0) status = 'none';
  else if (connected === total) status = 'connected';
  else if (connected > 0) status = 'partial';
  else if (connecting > 0) status = 'connecting';
  else if (errored.length > 0) status = 'error';
  else status = 'disconnected';

  return {
    status,
    total,
    connected,
    connecting,
    errors: errored.length,
    lastError: errored.length === 1 ? `${errored[0].nombre}: ${errored[0].lastError}` : null,
    lastReadAt: lastCycleAt,
    totalReads: totalCycles,
    totalErrors: statuses.reduce((sum, s) => sum + s.totalErrors, 0)
  };
}

function getOverview(connections) {
  const statuses = connections.map(getStatus);
  return { connections: statuses, summary: summarize(statuses) };
}

function buildClient(config) {
  const newClient = new ModbusRTU();
  newClient.setTimeout(config.timeout);
  return newClient;
}

/**
 * Abre la conexion Modbus TCP de una conexion configurada. Si ya esta
 * abierta, la reutiliza. Si ya hay un intento en curso, retorna esa misma
 * promesa en lugar de abrir una segunda conexion en paralelo.
 */
async function connect(config) {
  const s = ensureSession(config);

  if (s.client && s.client.isOpen) {
    return getStatus(config);
  }
  if (s.connectingPromise) {
    return s.connectingPromise;
  }

  s.status = 'connecting';
  s.lastError = null;

  s.connectingPromise = (async () => {
    const newClient = buildClient(config);
    try {
      await newClient.connectTCP(config.ip, { port: config.port });
      newClient.setID(config.unitId);

      // Los eventos solo afectan a la sesion si este cliente sigue siendo
      // el activo (un socket ya descartado puede emitir 'close' tarde).
      newClient.on('close', () => {
        if (s.client === newClient) {
          s.status = 'disconnected';
          s.connectedAt = null;
        }
      });
      newClient.on('error', (err) => {
        if (s.client === newClient) {
          s.status = 'error';
          s.lastError = err.message;
        }
        logger.error(`Error en la conexión Modbus ${describe(config)}: ${err.message}`);
      });

      s.client = newClient;
      s.status = 'connected';
      s.connectedAt = new Date().toISOString();
      s.manuallyDisconnected = false;
      logger.info(`Conectado a ${describe(config)} (Unit ID ${config.unitId}, timeout ${config.timeout}ms)`);
      return getStatus(config);
    } catch (err) {
      s.status = 'error';
      s.lastError = err.message;
      s.client = null;
      logger.error(`Fallo al conectar a ${describe(config)}: ${err.message}`);
      throw err;
    } finally {
      s.connectingPromise = null;
    }
  })();

  return s.connectingPromise;
}

async function disconnect(id) {
  const s = sessions.get(id);
  if (!s) {
    return;
  }
  s.manuallyDisconnected = true;
  if (s.client) {
    try {
      await s.client.close();
    } catch (err) {
      logger.error(`Error al cerrar la conexión Modbus ${describe(s.config)}: ${err.message}`);
    }
    s.client = null;
  }
  s.status = 'disconnected';
  s.connectedAt = null;
}

async function disconnectAll() {
  await Promise.all([...sessions.keys()].map((id) => disconnect(id)));
}

/** Cierra y olvida la sesion de una conexion eliminada. */
async function removeSession(id) {
  await disconnect(id);
  sessions.delete(id);
}

/** Cierra y olvida todas las sesiones (p. ej. tras importar otra configuracion). */
async function clearSessions() {
  await disconnectAll();
  sessions.clear();
}

/**
 * Indica si vale la pena intentar una reconexion automatica: solo cuando
 * hubo una conexion previa que se perdio de forma inesperada (no cuando el
 * usuario desconecto explicitamente ni mientras ya se esta conectando).
 */
function shouldAttemptReconnect(s) {
  return !s.manuallyDisconnected && s.status !== 'connected' && s.status !== 'connecting';
}

/**
 * Abre una conexion temporal solo para verificar alcanzabilidad del
 * dispositivo, y la cierra inmediatamente. No afecta a las sesiones activas.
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

/**
 * Marca la sesion como perdida y destruye el socket para que el proximo
 * intento de conexion cree uno nuevo.
 *
 * Esto es necesario porque, ante una caida "silenciosa" (cable
 * desconectado, dispositivo apagado sin enviar FIN/RST), el socket TCP no
 * emite 'close' ni 'error' por si solo: sigue reportando isOpen=true
 * indefinidamente aunque ya no responda nada. La unica señal real de que
 * se perdio la comunicacion es que las lecturas empiezan a fallar por
 * timeout, asi que readSessionVariables() llama a esta funcion cuando
 * TODAS las variables de un ciclo fallan.
 */
function markConnectionLost(s, message) {
  if (s.status !== 'error') {
    logger.error(`Comunicación perdida con ${describe(s.config)}: ${message}`);
  }
  s.status = 'error';
  s.lastError = message;
  s.connectedAt = null;

  const deadClient = s.client;
  s.client = null;
  if (deadClient) {
    try {
      deadClient.destroy(() => {});
    } catch (err) {
      // el socket ya podria estar destruido; no es un error relevante para el usuario
    }
  }
}

function failedResult(variable, formatted, message) {
  return {
    id: variable.id,
    conexionId: variable.conexionId,
    nombre: variable.nombre,
    unidadMedida: variable.unidadMedida,
    ok: false,
    raw: null,
    value: null,
    formatted,
    error: message
  };
}

/**
 * Lee las variables de UNA conexion. Cada variable se lee y convierte de
 * forma independiente: si una falla (direccion fuera de rango, timeout,
 * etc.) se registra su error sin interrumpir la lectura del resto.
 */
async function readSessionVariables(s, variables) {
  const activeClient = s.client && s.client.isOpen ? s.client : null;
  if (!activeClient) {
    return variables.map((v) => failedResult(v, 'SIN CONEXIÓN', 'La conexión no está activa.'));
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
        conexionId: variable.conexionId,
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
        `Error leyendo variable ${variable.id} (${variable.nombre}) de ${describe(s.config)} en dirección ${variable.direccionRegistro}: ${err.message}`
      );
      results.push(failedResult(variable, 'ERROR', err.message));
    }
  }

  s.lastReadAt = new Date().toISOString();
  s.totalReads += 1;
  s.totalErrors += errorsInThisRead;

  // Si TODAS las variables del ciclo fallaron, se perdio la comunicacion
  // con este equipo (no es un problema puntual de una sola direccion).
  if (variables.length > 0 && errorsInThisRead === variables.length) {
    markConnectionLost(s, lastFailureMessage || 'Se perdió la comunicación con el dispositivo.');
  }

  return results;
}

/**
 * Ciclo de lectura de TODAS las conexiones, en paralelo. Por cada
 * conexion: intenta reconectar si se perdio, y lee sus variables
 * habilitadas. Las variables de una conexion inactiva se devuelven como
 * "SIN CONEXIÓN" sin bloquear a las demas.
 *
 * @returns {{attempted: boolean, results: Array, overview: Object}}
 *   attempted = true si al menos una conexion estaba activa y se leyo.
 */
async function readAll(connections, variables) {
  const enabled = variables.filter((v) => v.habilitada);
  let attempted = false;

  const perConnection = await Promise.all(connections.map(async (conn) => {
    const s = ensureSession(conn);
    if (shouldAttemptReconnect(s)) {
      try {
        await connect(conn);
        logger.info(`Reconexión automática exitosa con ${describe(conn)}.`);
      } catch (err) {
        logger.error(`Intento de reconexión automática con ${describe(conn)} falló: ${err.message}`);
      }
    }

    const vars = enabled.filter((v) => v.conexionId === conn.id);
    if (vars.length === 0) {
      return [];
    }
    if (s.status === 'connected') {
      attempted = true;
      return readSessionVariables(s, vars);
    }
    const reason = s.status === 'connecting' ? 'Conectando…' : (s.lastError || 'La conexión no está activa.');
    return vars.map((v) => failedResult(v, 'SIN CONEXIÓN', reason));
  }));

  if (attempted) {
    totalCycles += 1;
    lastCycleAt = new Date().toISOString();
  }

  return { attempted, results: perConnection.flat(), overview: getOverview(connections) };
}

module.exports = {
  connect,
  disconnect,
  disconnectAll,
  removeSession,
  clearSessions,
  testConnection,
  getStatus,
  getOverview,
  readAll
};
