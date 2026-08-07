/**
 * Modulo de navegacion: controla el cambio entre las vistas del sidebar.
 * Cada vista se identifica por data-view y su contenedor #view-<data-view>.
 */
const Navigation = (() => {
  const SIDEBAR_STATE_KEY = 'sidebarHidden';

  const VIEW_TITLES = {
    dashboard: 'Dashboard',
    'modbus-config': 'Configuración de Conexión',
    variables: 'Variables',
    'realtime-monitor': 'Monitor en tiempo real',
    'live-values': 'Valores en vivo'
  };

  // Callback opcional invocado cada vez que se activa una vista.
  const onShowHandlers = {};

  function onShow(viewName, handler) {
    onShowHandlers[viewName] = handler;
  }

  function showView(viewName) {
    document.querySelectorAll('.view-container').forEach((section) => {
      section.classList.add('d-none');
    });
    document.querySelectorAll('.sidebar-nav .nav-link').forEach((link) => {
      link.classList.remove('active');
    });

    const target = document.getElementById(`view-${viewName}`);
    const link = document.querySelector(`.sidebar-nav .nav-link[data-view="${viewName}"]`);
    const title = document.getElementById('view-title');

    if (!target || !link) {
      return;
    }

    target.classList.remove('d-none');
    link.classList.add('active');
    title.textContent = VIEW_TITLES[viewName] || viewName;

    if (typeof onShowHandlers[viewName] === 'function') {
      onShowHandlers[viewName]();
    }
  }

  /**
   * Muestra u oculta el menu lateral, como un sidebar colapsable de una
   * web. El estado se recuerda entre sesiones (localStorage) y, al
   * terminar la transicion, se dispara un evento resize para que las
   * tablas Tabulator visibles reajusten el ancho de sus columnas.
   */
  function setSidebarHidden(hidden) {
    const sidebar = document.querySelector('.sidebar');
    if (!sidebar) return;
    sidebar.classList.toggle('sidebar-hidden', hidden);
    try {
      localStorage.setItem(SIDEBAR_STATE_KEY, hidden ? '1' : '0');
    } catch (err) {
      // localStorage puede no estar disponible; no es critico para la funcion.
    }
    setTimeout(() => window.dispatchEvent(new Event('resize')), 250);
  }

  function toggleSidebar() {
    const sidebar = document.querySelector('.sidebar');
    setSidebarHidden(sidebar ? !sidebar.classList.contains('sidebar-hidden') : false);
  }

  function initSidebarToggle() {
    const btn = document.getElementById('btn-toggle-sidebar');
    if (btn) {
      btn.addEventListener('click', toggleSidebar);
    }
    let storedHidden = false;
    try {
      storedHidden = localStorage.getItem(SIDEBAR_STATE_KEY) === '1';
    } catch (err) {
      storedHidden = false;
    }
    if (storedHidden) {
      const sidebar = document.querySelector('.sidebar');
      if (sidebar) sidebar.classList.add('sidebar-hidden');
    }
  }

  function init() {
    document.querySelectorAll('.sidebar-nav .nav-link').forEach((link) => {
      link.addEventListener('click', (event) => {
        event.preventDefault();
        const viewName = link.getAttribute('data-view');
        if (typeof AuthGate !== 'undefined' && AuthGate.isProtected(viewName)) {
          AuthGate.requestAccess(viewName);
          return;
        }
        showView(viewName);
      });
    });
    initSidebarToggle();
  }

  return { init, showView, onShow };
})();
