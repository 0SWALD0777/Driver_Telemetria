const fs = require('fs');
const path = require('path');
const { app } = require('electron');

function getLogFilePath() {
  const logsDir = path.join(app.getPath('userData'), 'logs');
  if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
  }
  return path.join(logsDir, 'app.log');
}

function write(level, message) {
  const line = `[${new Date().toISOString()}] [${level}] ${message}\n`;
  try {
    fs.appendFileSync(getLogFilePath(), line, 'utf-8');
  } catch (err) {
    console.error('No se pudo escribir en el archivo de log:', err.message);
  }
  if (level === 'ERROR') {
    console.error(line.trim());
  }
}

module.exports = {
  info: (message) => write('INFO', message),
  warn: (message) => write('WARN', message),
  error: (message) => write('ERROR', message)
};
