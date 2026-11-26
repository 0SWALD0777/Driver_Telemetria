const { contextBridge, ipcRenderer } = require('electron');

/**
 * Superficie de API expuesta al renderer. Se amplia en fases posteriores
 * a medida que se agregan los canales IPC (modbus:*, variables:*, settings:*).
 * El renderer nunca recibe ipcRenderer directamente.
 */
contextBridge.exposeInMainWorld('electronAPI', {
  getAppVersions: () => ({
    app: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node
  }),

  // Configuración y conexión Modbus
  getModbusConfig: () => ipcRenderer.invoke('modbus:get-config'),
  saveModbusConfig: (config) => ipcRenderer.invoke('modbus:save-config', config),
  testModbusConnection: () => ipcRenderer.invoke('modbus:test-connection'),
  connectModbus: () => ipcRenderer.invoke('modbus:connect'),
  disconnectModbus: () => ipcRenderer.invoke('modbus:disconnect'),
  getModbusStatus: () => ipcRenderer.invoke('modbus:get-status'),
  readVariables: () => ipcRenderer.invoke('modbus:read-variables'),

  // CRUD de variables
  listVariables: () => ipcRenderer.invoke('variables:list'),
  createVariable: (variable) => ipcRenderer.invoke('variables:create', variable),
  updateVariable: (variable) => ipcRenderer.invoke('variables:update', variable),
  deleteVariable: (id) => ipcRenderer.invoke('variables:delete', id),

  // Acceso a pantallas protegidas
  verifyCredentials: (username, password) => ipcRenderer.invoke('auth:verify-credentials', { username, password }),

  // Exportar / importar configuración (conexión + variables)
  exportConfig: () => ipcRenderer.invoke('settings:export-config'),
  importConfig: () => ipcRenderer.invoke('settings:import-config')
});
