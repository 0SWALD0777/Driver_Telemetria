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

  // Conexiones Modbus (CRUD)
  listConnections: () => ipcRenderer.invoke('connections:list'),
  createConnection: (connection) => ipcRenderer.invoke('connections:create', connection),
  updateConnection: (connection) => ipcRenderer.invoke('connections:update', connection),
  deleteConnection: (id) => ipcRenderer.invoke('connections:delete', id),

  // Estado y control de las conexiones Modbus
  testModbusConnection: (config) => ipcRenderer.invoke('modbus:test-connection', config),
  connectModbus: (id) => ipcRenderer.invoke('modbus:connect', id),
  connectAllModbus: () => ipcRenderer.invoke('modbus:connect-all'),
  disconnectModbus: (id) => ipcRenderer.invoke('modbus:disconnect', id),
  disconnectAllModbus: () => ipcRenderer.invoke('modbus:disconnect-all'),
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
