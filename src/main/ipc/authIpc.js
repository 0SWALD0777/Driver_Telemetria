const { ipcMain } = require('electron');
const authService = require('../services/authService');
const logger = require('../utils/logger');

function registerAuthIpc() {
  ipcMain.handle('auth:verify-credentials', (event, credentials) => {
    const { username, password } = credentials || {};
    const success = authService.verifyCredentials(username, password);
    if (!success) {
      logger.info(`Intento de acceso fallido a sección protegida (usuario: "${username || ''}").`);
    }
    return { success };
  });
}

module.exports = { registerAuthIpc };
