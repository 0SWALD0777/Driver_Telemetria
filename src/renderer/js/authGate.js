/**
 * Bloquea el acceso a pantallas protegidas (Configuracion Modbus, Variables)
 * detras de una pequeña ventana de acceso (usuario/contraseña). Las
 * credenciales se piden una sola vez: la sesion queda abierta hasta que el
 * usuario pulse "Cerrar sesion" o cierre la aplicacion (se guarda solo en
 * memoria, nunca en disco). La verificacion real ocurre en el proceso
 * principal (auth:verify-credentials); este modulo solo controla la UI.
 */
const AuthGate = (() => {
  const PROTECTED_VIEWS = ['modbus-config', 'variables'];
  const DEFAULT_VIEW = 'live-values';

  let modal = null;
  let pendingView = null;
  let authenticated = false;

  function render() {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
      <div class="modal fade" id="auth-modal" tabindex="-1" aria-hidden="true" data-bs-backdrop="static">
        <div class="modal-dialog modal-sm modal-dialog-centered">
          <div class="modal-content">
            <form id="auth-form" novalidate>
              <div class="modal-header">
                <h5 class="modal-title">Acceso restringido</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
              </div>
              <div class="modal-body">
                <p class="text-muted small mb-3">Ingresa tus credenciales para continuar.</p>
                <div class="mb-3">
                  <label for="auth-username" class="form-label">Usuario</label>
                  <input type="text" class="form-control" id="auth-username" autocomplete="username" required />
                </div>
                <div class="mb-3">
                  <label for="auth-password" class="form-label">Contraseña</label>
                  <input type="password" class="form-control" id="auth-password" autocomplete="current-password" required />
                </div>
                <div id="auth-alert" class="alert alert-danger d-none" role="alert"></div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancelar</button>
                <button type="submit" class="btn btn-primary" id="btn-auth-submit">Entrar</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrapper.firstElementChild);
    modal = new bootstrap.Modal(document.getElementById('auth-modal'));
  }

  function showAlert(message) {
    const el = document.getElementById('auth-alert');
    el.textContent = message;
    el.classList.remove('d-none');
  }

  function hideAlert() {
    document.getElementById('auth-alert').classList.add('d-none');
  }

  function resetForm() {
    document.getElementById('auth-form').reset();
    hideAlert();
  }

  function setBusy(busy) {
    document.getElementById('btn-auth-submit').disabled = busy;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    hideAlert();
    setBusy(true);
    const username = document.getElementById('auth-username').value.trim();
    const password = document.getElementById('auth-password').value;
    try {
      const result = await window.electronAPI.verifyCredentials(username, password);
      if (result.success) {
        authenticated = true;
        updateSessionUI();
        const view = pendingView;
        pendingView = null;
        modal.hide();
        if (view) {
          Navigation.showView(view);
        }
      } else {
        showAlert('Usuario o contraseña incorrectos.');
      }
    } catch (err) {
      showAlert('Error al verificar las credenciales: ' + err.message);
    } finally {
      setBusy(false);
    }
  }

  function isProtected(viewName) {
    return PROTECTED_VIEWS.includes(viewName);
  }

  /**
   * Refleja el estado de la sesion en la interfaz: candados del menu
   * (cerrado / abierto) y visibilidad del boton "Cerrar sesion".
   */
  function updateSessionUI() {
    document.querySelectorAll('.nav-lock').forEach((lock) => {
      lock.textContent = authenticated ? '\u{1F513}' : '\u{1F512}';
      lock.title = authenticated ? 'Sesión iniciada' : 'Requiere acceso';
    });
    const btn = document.getElementById('btn-logout');
    if (btn) {
      btn.classList.toggle('d-none', !authenticated);
    }
  }

  /**
   * Cierra la sesion. Si el usuario esta en una pantalla protegida, se le
   * regresa a la vista por defecto.
   */
  function logout() {
    authenticated = false;
    updateSessionUI();
    const active = document.querySelector('.sidebar-nav .nav-link.active');
    if (active && isProtected(active.getAttribute('data-view'))) {
      Navigation.showView(DEFAULT_VIEW);
    }
  }

  /**
   * Navega a la vista protegida si ya hay sesion iniciada; si no, abre la
   * ventana de acceso y solo navega si las credenciales son correctas.
   */
  function requestAccess(viewName) {
    if (authenticated) {
      Navigation.showView(viewName);
      return;
    }
    pendingView = viewName;
    resetForm();
    modal.show();
    setTimeout(() => {
      const input = document.getElementById('auth-username');
      if (input) input.focus();
    }, 300);
  }

  function init() {
    render();
    document.getElementById('auth-form').addEventListener('submit', handleSubmit);
    document.getElementById('auth-modal').addEventListener('hidden.bs.modal', () => {
      pendingView = null;
    });
    const logoutBtn = document.getElementById('btn-logout');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', logout);
    }
    updateSessionUI();
  }

  return { init, isProtected, requestAccess, logout };
})();
