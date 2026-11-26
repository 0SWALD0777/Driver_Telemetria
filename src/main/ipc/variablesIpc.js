const { ipcMain } = require('electron');
const variableService = require('../services/variableService');

function registerVariablesIpc() {
  ipcMain.handle('variables:list', () => variableService.list());
  ipcMain.handle('variables:create', (event, variable) => variableService.create(variable));
  ipcMain.handle('variables:update', (event, variable) => variableService.update(variable));
  ipcMain.handle('variables:delete', (event, id) => variableService.remove(id));
}

module.exports = { registerVariablesIpc };
