const { app, BrowserWindow } = require('electron');
const path = require('path');
const { registerModbusIpc } = require('./src/main/ipc/modbusIpc');
const { registerVariablesIpc } = require('./src/main/ipc/variablesIpc');
const { registerAuthIpc } = require('./src/main/ipc/authIpc');
const { registerSettingsIpc } = require('./src/main/ipc/settingsIpc');
const modbusService = require('./src/main/services/modbusService');
const logger = require('./src/main/utils/logger');

let mainWindow = null;
let isQuitting = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    title: 'TCP Monitor',
    icon: path.join(__dirname, 'assets', 'icons', 'log.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'src', 'renderer', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  registerModbusIpc();
  registerVariablesIpc();
  registerAuthIpc();
  registerSettingsIpc();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Cierra la conexion Modbus correctamente antes de terminar el proceso.
app.on('before-quit', (event) => {
  if (isQuitting) {
    return;
  }
  event.preventDefault();
  isQuitting = true;
  modbusService.disconnect()
    .catch((err) => logger.error(`Error al desconectar durante el cierre: ${err.message}`))
    .finally(() => app.quit());
});
