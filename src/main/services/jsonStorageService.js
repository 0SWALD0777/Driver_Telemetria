const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const logger = require('../utils/logger');

function getFilePath(fileName) {
  return path.join(app.getPath('userData'), fileName);
}

/**
 * Crea una copia del archivo dañado junto al original, con sufijo de fecha,
 * para no perder el contenido original al restaurar valores predeterminados.
 */
function backupCorruptedFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const backupPath = `${filePath}.corrupted-${Date.now()}.bak`;
  try {
    fs.copyFileSync(filePath, backupPath);
    return backupPath;
  } catch (err) {
    logger.error(`No se pudo crear copia de respaldo de ${filePath}: ${err.message}`);
    return null;
  }
}

function writeJsonFile(fileName, data) {
  const filePath = getFilePath(fileName);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

/**
 * Lee un archivo JSON del directorio de datos de usuario. Si no existe, lo
 * crea con el valor predeterminado. Si existe pero esta vacio o dañado,
 * conserva una copia de respaldo, restaura el valor predeterminado e informa
 * la recuperacion mediante el campo "recovered".
 */
function readJsonFile(fileName, defaultValue) {
  const filePath = getFilePath(fileName);

  if (!fs.existsSync(filePath)) {
    writeJsonFile(fileName, defaultValue);
    return { data: defaultValue, recovered: false, recoveryMessage: null };
  }

  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    if (!raw.trim()) {
      throw new Error('el archivo está vacío');
    }
    const data = JSON.parse(raw);
    return { data, recovered: false, recoveryMessage: null };
  } catch (err) {
    const backupPath = backupCorruptedFile(filePath);
    writeJsonFile(fileName, defaultValue);
    const recoveryMessage = `El archivo "${fileName}" estaba dañado o vacío (${err.message}) y fue restaurado a sus valores predeterminados.` +
      (backupPath ? ` Se guardó una copia en "${path.basename(backupPath)}".` : '');
    logger.error(`${fileName} dañado: ${err.message}. Backup: ${backupPath || 'no se pudo crear'}`);
    return { data: defaultValue, recovered: true, recoveryMessage };
  }
}

module.exports = { readJsonFile, writeJsonFile, getFilePath };
