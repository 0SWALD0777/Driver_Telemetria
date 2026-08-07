/**
 * Utilidad compartida para pintar el indicador visual de estado de conexion
 * (punto de color + texto) en cualquier pantalla que lo necesite.
 * Verde: conectado. Rojo: desconectado o error. Amarillo: conectando.
 */
const StatusIndicator = (() => {
  const STATUS_MAP = {
    connected: { cls: 'status-connected', text: 'Conectado' },
    connecting: { cls: 'status-warning', text: 'Conectando…' },
    disconnected: { cls: 'status-disconnected', text: 'Desconectado' },
    error: { cls: 'status-disconnected', text: 'Error de comunicación' }
  };

  function apply(dotEl, textEl, status, detail) {
    const info = STATUS_MAP[status] || STATUS_MAP.disconnected;
    if (dotEl) {
      dotEl.classList.remove('status-connected', 'status-disconnected', 'status-warning');
      dotEl.classList.add(info.cls);
    }
    if (textEl) {
      textEl.textContent = detail ? `${info.text} (${detail})` : info.text;
    }
  }

  function applyGlobal(status, detail) {
    apply(
      document.getElementById('global-status-dot'),
      document.getElementById('global-status-text'),
      status,
      detail
    );
  }

  return { apply, applyGlobal };
})();
