const { ipcMain, dialog, BrowserWindow } = require('electron');
const fs = require('fs');
const settingsExportService = require('../services/settingsExportService');
const modbusService = require('../services/modbusService');
const logger = require('../utils/logger');

function registerSettingsIpc() {
  ipcMain.handle('settings:export-config', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Exportar configuración',
      defaultPath: 'configuracion-tcp-monitor.json',
      filters: [{ name: 'Archivos JSON', extensions: ['json'] }]
    });

    if (canceled || !filePath) {
      return { success: false, canceled: true };
    }

    try {
      const bundle = settingsExportService.buildExportBundle();
      fs.writeFileSync(filePath, JSON.stringify(bundle, null, 2), 'utf-8');
      logger.info(`Configuración exportada a "${filePath}".`);
      return { success: true, filePath };
    } catch (err) {
      logger.error(`Error al exportar configuración: ${err.message}`);
      return { success: false, errors: [err.message] };
    }
  });

  ipcMain.handle('settings:import-config', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Importar configuración',
      properties: ['openFile'],
      filters: [{ name: 'Archivos JSON', extensions: ['json'] }]
    });

    if (canceled || !filePaths || filePaths.length === 0) {
      return { success: false, canceled: true };
    }

    try {
      const raw = fs.readFileSync(filePaths[0], 'utf-8');
      let bundle;
      try {
        bundle = JSON.parse(raw);
      } catch (parseErr) {
        return { success: false, errors: ['El archivo seleccionado no es un JSON válido.'] };
      }
      const result = settingsExportService.applyImportedBundle(bundle);
      if (!result.success) {
        logger.error(`Importación de configuración rechazada: ${(result.errors || []).join(' ')}`);
        return result;
      }
      // Las conexiones importadas pueden apuntar a otros equipos: se cierran
      // todas las sesiones para que se vuelva a conectar con los datos nuevos.
      await modbusService.clearSessions();
      return result;
    } catch (err) {
      logger.error(`Error al importar configuración: ${err.message}`);
      return { success: false, errors: ['No se pudo leer el archivo seleccionado: ' + err.message] };
    }
  });
}

module.exports = { registerSettingsIpc };
