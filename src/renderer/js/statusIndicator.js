/**
 * Utilidad compartida para pintar el indicador visual de estado de conexion
 * (punto de color + texto) en cualquier pantalla que lo necesite.
 * Verde: conectado. Rojo: desconectado o error. Amarillo: conectando o
 * conexion parcial (solo algunas conexiones activas).
 *
 * apply() pinta el estado de UNA conexion; applySummary() pinta el resumen
 * de todas (el que devuelve el proceso principal en overview.summary).
 */
const StatusIndicator = (() => {
  const STATUS_MAP = {
    connected: { cls: 'status-connected', text: 'Conectado' },
    connecting: { cls: 'status-warning', text: 'Conectando…' },
    partial: { cls: 'status-warning', text: 'Conexión parcial' },
    disconnected: { cls: 'status-disconnected', text: 'Desconectado' },
    error: { cls: 'status-disconnected', text: 'Error de comunicación' },
    none: { cls: 'status-disconnected', text: 'Sin conexiones configuradas' }
  };

  function paint(dotEl, textEl, status, text) {
    const info = STATUS_MAP[status] || STATUS_MAP.disconnected;
    if (dotEl) {
      dotEl.classList.remove('status-connected', 'status-disconnected', 'status-warning');
      dotEl.classList.add(info.cls);
    }
    if (textEl) {
      textEl.textContent = text || info.text;
    }
  }

  function apply(dotEl, textEl, status, detail) {
    const info = STATUS_MAP[status] || STATUS_MAP.disconnected;
    paint(dotEl, textEl, status, detail ? `${info.text} (${detail})` : info.text);
  }

  function summaryText(summary) {
    switch (summary.status) {
      case 'connected':
        return summary.total === 1 ? 'Conectado' : `Conectado (${summary.connected}/${summary.total})`;
      case 'partial':
        return `${summary.connected} de ${summary.total} conexiones activas`;
      case 'error':
        return summary.lastError
          ? `Error de comunicación (${summary.lastError})`
          : `Error de comunicación (${summary.errors} conexiones)`;
      default:
        return (STATUS_MAP[summary.status] || STATUS_MAP.disconnected).text;
    }
  }

  function applySummary(dotEl, textEl, summary) {
    if (!summary) return;
    paint(dotEl, textEl, summary.status, summaryText(summary));
  }

  function applyGlobalSummary(summary) {
    applySummary(
      document.getElementById('global-status-dot'),
      document.getElementById('global-status-text'),
      summary
    );
  }

  /** Clase CSS del punto de color para un estado (uso en tablas). */
  function dotClass(status) {
    return (STATUS_MAP[status] || STATUS_MAP.disconnected).cls;
  }

  function label(status) {
    return (STATUS_MAP[status] || STATUS_MAP.disconnected).text;
  }

  return { apply, applySummary, applyGlobalSummary, summaryText, dotClass, label };
})();

/**
 * Escapa texto para insertarlo en HTML (nombres escritos por el usuario
 * que Tabulator pinta con innerHTML).
 */
function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
