/**
 * Verificacion de credenciales para bloquear el acceso a las pantallas de
 * Configuracion Modbus y Variables. Credenciales fijas, definidas por el
 * usuario del proyecto (no es un sistema de usuarios real).
 */
const VALID_USERNAME = 'admin';
const VALID_PASSWORD = 'admin123';

function verifyCredentials(username, password) {
  return typeof username === 'string' &&
    typeof password === 'string' &&
    username === VALID_USERNAME &&
    password === VALID_PASSWORD;
}

module.exports = { verifyCredentials };
