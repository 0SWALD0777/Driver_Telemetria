/**
 * Modulo Variables. CRUD completo sobre variables Modbus: tabla Tabulator
 * agrupada por conexion, filtro por conexion, modal de alta/edicion (cada
 * variable pertenece a una conexion) y modal de confirmacion de borrado. Toda la
 * validacion se repite en el proceso principal (variablesIpc), este modulo
 * solo hace una validacion temprana para dar feedback inmediato al usuario.
 */
const VariablesView = (() => {
  const TYPE_MIN_REGISTERS = { int16: 1, uint16: 1, int32: 2, uint32: 2, float32: 2 };
  const WORD_ORDER_LABELS = {
    normal: 'Normal',
    swap_words: 'Swap de palabras',
    swap_bytes: 'Swap de bytes',
    swap_words_bytes: 'Swap de palabras y bytes'
  };
  const VALID_EXTRA_OPERATIONS = ['ninguna', 'suma', 'resta', 'multiplicacion', 'division'];
  const EXTRA_OP_SYMBOLS = { suma: '+', resta: '−', multiplicacion: '×', division: '÷' };

  let table = null;
  // Tabulator termina de inicializarse de forma asincrona (evento
  // tableBuilt); llamar a redraw() antes de eso rompe la tabla.
  let tableReady = false;
  let formModal = null;
  let deleteModal = null;
  let pendingDeleteId = null;
  let connections = [];
  let connectionNames = new Map(); // conexionId -> nombre

  function render() {
    const container = document.querySelector('#view-variables .container-fluid');
    container.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h5 class="m-0">Variables registradas</h5>
        <div class="d-flex flex-wrap align-items-center gap-2">
          <label for="var-filter-conexion" class="form-label m-0 small text-muted">Conexión</label>
          <select class="form-select form-select-sm w-auto" id="var-filter-conexion">
            <option value="">Todas</option>
          </select>
          <button type="button" class="btn btn-primary" id="btn-new-variable">+ Nueva variable</button>
        </div>
      </div>
      <div id="variables-alert" class="alert d-none" role="alert"></div>
      <div id="variables-table" class="card border-0 shadow-sm"></div>

      <div class="modal fade" id="variable-modal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog">
          <div class="modal-content">
            <form id="variable-form" novalidate>
              <div class="modal-header">
                <h5 class="modal-title" id="variable-modal-title">Nueva variable</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
              </div>
              <div class="modal-body">
                <input type="hidden" id="var-id" />
                <div class="mb-3">
                  <label for="var-conexion" class="form-label">Conexión (equipo)</label>
                  <select class="form-select" id="var-conexion" required></select>
                  <div class="form-text">Equipo Modbus del que se leerá esta variable.</div>
                </div>
                <div class="mb-3">
                  <label for="var-nombre" class="form-label">Nombre</label>
                  <input type="text" class="form-control" id="var-nombre" required />
                </div>
                <div class="row">
                  <div class="col-6 mb-3">
                    <label for="var-direccion" class="form-label">Dirección del Holding Register</label>
                    <input type="number" class="form-control" id="var-direccion" min="0" max="65535" required />
                  </div>
                  <div class="col-6 mb-3">
                    <label for="var-cantidad" class="form-label">Cant. de registros</label>
                    <input type="number" class="form-control" id="var-cantidad" readonly />
                    <div class="form-text">Se calcula automáticamente según el tipo de dato.</div>
                  </div>
                </div>
                <div class="row">
                  <div class="col-6 mb-3">
                    <label for="var-tipo" class="form-label">Tipo de dato</label>
                    <select class="form-select" id="var-tipo">
                      <option value="int16">int16</option>
                      <option value="uint16">uint16</option>
                      <option value="int32">int32</option>
                      <option value="uint32">uint32</option>
                      <option value="float32">float32</option>
                    </select>
                  </div>
                  <div class="col-6 mb-3">
                    <label for="var-unidad" class="form-label">Unidad de medida</label>
                    <input type="text" class="form-control" id="var-unidad" placeholder="°C, PSI, bar, RPM..." />
                  </div>
                </div>
                <div class="row">
                  <div class="col-4 mb-3">
                    <label for="var-factor" class="form-label">Factor de escala</label>
                    <input type="number" class="form-control" id="var-factor" step="any" value="1" required />
                  </div>
                  <div class="col-4 mb-3">
                    <label for="var-decimales" class="form-label">Decimales</label>
                    <input type="number" class="form-control" id="var-decimales" min="0" max="10" value="2" required />
                  </div>
                  <div class="col-4 mb-3">
                    <label for="var-orden" class="form-label">Orden de palabras</label>
                    <select class="form-select" id="var-orden">
                      <option value="normal">Normal</option>
                      <option value="swap_words">Swap de palabras</option>
                      <option value="swap_bytes">Swap de bytes</option>
                      <option value="swap_words_bytes">Swap de palabras y bytes</option>
                    </select>
                  </div>
                </div>
                <div class="row">
                  <div class="col-6 mb-3">
                    <label for="var-operacion" class="form-label">Operación extra</label>
                    <select class="form-select" id="var-operacion">
                      <option value="ninguna">Ninguna</option>
                      <option value="suma">Suma (+)</option>
                      <option value="resta">Resta (−)</option>
                      <option value="multiplicacion">Multiplicación (×)</option>
                      <option value="division">División (÷)</option>
                    </select>
                  </div>
                  <div class="col-6 mb-3">
                    <label for="var-valor-operacion" class="form-label">Valor</label>
                    <input type="number" class="form-control" id="var-valor-operacion" step="any" value="0" disabled />
                    <div class="form-text">Se aplica sobre el valor ya escalado.</div>
                  </div>
                </div>
                <div class="form-check form-switch">
                  <input class="form-check-input" type="checkbox" id="var-habilitada" checked />
                  <label class="form-check-label" for="var-habilitada">Habilitada</label>
                </div>
                <div id="variable-form-alert" class="alert d-none mt-3" role="alert"></div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancelar</button>
                <button type="submit" class="btn btn-primary" id="btn-save-variable">Guardar</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <div class="modal fade" id="delete-variable-modal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title">Confirmar eliminación</h5>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
            </div>
            <div class="modal-body">
              ¿Eliminar la variable <strong id="delete-variable-name"></strong>? Esta acción no se puede deshacer.
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancelar</button>
              <button type="button" class="btn btn-danger" id="btn-confirm-delete">Eliminar</button>
            </div>
          </div>
        </div>
      </div>
    `;

    table = new Tabulator('#variables-table', {
      layout: 'fitColumns',
      placeholder: 'Sin variables registradas',
      data: [],
      // Agrupa las variables bajo el nombre de su conexion.
      groupBy: 'conexionId',
      groupHeader: (value, count) => {
        const nombre = connectionNames.get(value);
        const title = nombre ? escapeHtml(nombre) : '<em>Sin conexión</em>';
        return `${title} <span class="text-muted fw-normal ms-1">(${count} variable${count === 1 ? '' : 's'})</span>`;
      },
      columns: [
        { title: 'Nombre', field: 'nombre', minWidth: 130, formatter: (cell) => escapeHtml(cell.getValue()) },
        { title: 'Dirección', field: 'direccionRegistro', hozAlign: 'right', width: 100 },
        { title: 'Cant.', field: 'cantidadRegistros', hozAlign: 'right', width: 70 },
        { title: 'Tipo', field: 'tipo', width: 90 },
        { title: 'Unidad', field: 'unidadMedida', width: 90, formatter: (cell) => escapeHtml(cell.getValue()) },
        { title: 'Factor', field: 'factorEscala', hozAlign: 'right', width: 80 },
        { title: 'Decimales', field: 'decimales', hozAlign: 'right', width: 95 },
        {
          title: 'Orden',
          field: 'ordenPalabras',
          width: 160,
          formatter: (cell) => WORD_ORDER_LABELS[cell.getValue()] || cell.getValue()
        },
        {
          title: 'Operación',
          field: 'operacionExtra',
          width: 110,
          hozAlign: 'center',
          formatter: (cell) => {
            const row = cell.getRow().getData();
            if (!row.operacionExtra || row.operacionExtra === 'ninguna') {
              return '—';
            }
            const symbol = EXTRA_OP_SYMBOLS[row.operacionExtra] || row.operacionExtra;
            return `${symbol} ${row.valorOperacion}`;
          }
        },
        {
          title: 'Estado',
          field: 'habilitada',
          width: 120,
          hozAlign: 'center',
          formatter: (cell) => (cell.getValue()
            ? '<span class="badge bg-success">Habilitada</span>'
            : '<span class="badge bg-secondary">Deshabilitada</span>')
        },
        {
          title: 'Acciones',
          field: 'acciones',
          width: 230,
          hozAlign: 'center',
          headerSort: false,
          formatter: (cell) => {
            const row = cell.getRow().getData();
            const toggleLabel = row.habilitada ? 'Deshabilitar' : 'Habilitar';
            return `
              <button class="btn btn-sm btn-outline-primary me-1 action-edit">Editar</button>
              <button class="btn btn-sm btn-outline-secondary me-1 action-toggle">${toggleLabel}</button>
              <button class="btn btn-sm btn-outline-danger action-delete">Eliminar</button>
            `;
          },
          cellClick: (event, cell) => {
            const row = cell.getRow().getData();
            if (event.target.classList.contains('action-edit')) {
              openEditModal(row);
            } else if (event.target.classList.contains('action-delete')) {
              openDeleteModal(row);
            } else if (event.target.classList.contains('action-toggle')) {
              toggleEnabled(row);
            }
          }
        }
      ]
    });
    table.on('tableBuilt', () => {
      tableReady = true;
    });

    formModal = new bootstrap.Modal(document.getElementById('variable-modal'));
    deleteModal = new bootstrap.Modal(document.getElementById('delete-variable-modal'));
  }

  function showListAlert(message, type) {
    const el = document.getElementById('variables-alert');
    if (!el) return;
    el.className = `alert alert-${type}`;
    el.textContent = message;
    el.classList.remove('d-none');
  }

  function hideListAlert() {
    const el = document.getElementById('variables-alert');
    if (el) el.classList.add('d-none');
  }

  function showFormAlert(message) {
    const el = document.getElementById('variable-form-alert');
    if (!el) return;
    el.className = 'alert alert-danger mt-3';
    el.textContent = message;
    el.classList.remove('d-none');
  }

  function hideFormAlert() {
    const el = document.getElementById('variable-form-alert');
    if (el) el.classList.add('d-none');
  }

  function updateCantidadFromTipo() {
    const tipo = document.getElementById('var-tipo').value;
    document.getElementById('var-cantidad').value = TYPE_MIN_REGISTERS[tipo] || 1;
  }

  function updateOperandState() {
    const operacion = document.getElementById('var-operacion').value;
    const input = document.getElementById('var-valor-operacion');
    input.disabled = operacion === 'ninguna';
    if (operacion === 'ninguna') {
      input.value = '0';
    }
  }

  /**
   * Rellena el selector de conexion del formulario y el filtro de la
   * tabla con las conexiones actuales, conservando la seleccion previa.
   */
  function populateConnectionSelects() {
    const filter = document.getElementById('var-filter-conexion');
    const previousFilter = filter.value;
    filter.innerHTML = '<option value="">Todas</option>';
    const formSelect = document.getElementById('var-conexion');
    formSelect.innerHTML = '';
    connections.forEach((c) => {
      filter.appendChild(new Option(c.nombre, c.id));
      formSelect.appendChild(new Option(`${c.nombre} (${c.ip}:${c.port}, ID ${c.unitId})`, c.id));
    });
    filter.value = connectionNames.has(previousFilter) ? previousFilter : '';
    applyFilter();
  }

  function applyFilter() {
    if (!table) return;
    const value = document.getElementById('var-filter-conexion').value;
    if (value) {
      table.setFilter('conexionId', '=', value);
    } else {
      table.clearFilter();
    }
  }

  function resetForm() {
    document.getElementById('variable-form').reset();
    document.getElementById('var-id').value = '';
    document.getElementById('var-factor').value = '1';
    document.getElementById('var-decimales').value = '2';
    document.getElementById('var-habilitada').checked = true;
    document.getElementById('var-operacion').value = 'ninguna';
    document.getElementById('var-valor-operacion').value = '0';
    updateCantidadFromTipo();
    updateOperandState();
    hideFormAlert();
  }

  function fillForm(variable) {
    document.getElementById('var-id').value = variable.id;
    // Si la conexion de la variable ya no existe, se obliga a elegir otra.
    document.getElementById('var-conexion').value = connectionNames.has(variable.conexionId) ? variable.conexionId : '';
    document.getElementById('var-nombre').value = variable.nombre;
    document.getElementById('var-direccion').value = variable.direccionRegistro;
    document.getElementById('var-tipo').value = variable.tipo;
    updateCantidadFromTipo();
    document.getElementById('var-unidad').value = variable.unidadMedida;
    document.getElementById('var-factor').value = variable.factorEscala;
    document.getElementById('var-decimales').value = variable.decimales;
    document.getElementById('var-orden').value = variable.ordenPalabras;
    document.getElementById('var-habilitada').checked = variable.habilitada;
    document.getElementById('var-operacion').value = variable.operacionExtra || 'ninguna';
    document.getElementById('var-valor-operacion').value = variable.valorOperacion || 0;
    updateOperandState();
    hideFormAlert();
  }

  function readForm() {
    return {
      id: document.getElementById('var-id').value || null,
      conexionId: document.getElementById('var-conexion').value,
      nombre: document.getElementById('var-nombre').value.trim(),
      direccionRegistro: Number(document.getElementById('var-direccion').value),
      cantidadRegistros: Number(document.getElementById('var-cantidad').value),
      tipo: document.getElementById('var-tipo').value,
      unidadMedida: document.getElementById('var-unidad').value.trim(),
      factorEscala: Number(document.getElementById('var-factor').value),
      decimales: Number(document.getElementById('var-decimales').value),
      ordenPalabras: document.getElementById('var-orden').value,
      habilitada: document.getElementById('var-habilitada').checked,
      operacionExtra: document.getElementById('var-operacion').value,
      valorOperacion: Number(document.getElementById('var-valor-operacion').value)
    };
  }

  function clientSideErrors(variable) {
    const errors = [];
    if (!variable.conexionId) {
      errors.push('Selecciona la conexión a la que pertenece la variable.');
    }
    if (!variable.nombre) {
      errors.push('El nombre no puede estar vacío.');
    }
    if (!Number.isInteger(variable.direccionRegistro) || variable.direccionRegistro < 0 || variable.direccionRegistro > 65535) {
      errors.push('La dirección debe ser un número entero entre 0 y 65535.');
    }
    const minimo = TYPE_MIN_REGISTERS[variable.tipo] || 1;
    if (!Number.isInteger(variable.cantidadRegistros) || variable.cantidadRegistros < minimo) {
      errors.push(`El tipo ${variable.tipo} requiere al menos ${minimo} registro(s).`);
    }
    if (!Number.isFinite(variable.factorEscala) || variable.factorEscala === 0) {
      errors.push('El factor de escala debe ser un número distinto de cero.');
    }
    if (!Number.isInteger(variable.decimales) || variable.decimales < 0 || variable.decimales > 10) {
      errors.push('Los decimales deben ser un número entero entre 0 y 10.');
    }
    if (!VALID_EXTRA_OPERATIONS.includes(variable.operacionExtra)) {
      errors.push('La operación extra no es válida.');
    } else if (variable.operacionExtra !== 'ninguna') {
      if (!Number.isFinite(variable.valorOperacion)) {
        errors.push('El valor de la operación extra debe ser un número.');
      } else if (variable.operacionExtra === 'division' && variable.valorOperacion === 0) {
        errors.push('El valor de la operación extra no puede ser cero cuando la operación es división.');
      }
    }
    return errors;
  }

  async function loadVariables() {
    hideListAlert();
    try {
      const [connResponse, { variables, recovered, recoveryMessage }] = await Promise.all([
        window.electronAPI.listConnections(),
        window.electronAPI.listVariables()
      ]);
      connections = connResponse.connections || [];
      connectionNames = new Map(connections.map((c) => [c.id, c.nombre]));
      populateConnectionSelects();
      // Ordena por el orden de las conexiones para que los grupos salgan
      // en el mismo orden que en la pantalla Conexiones.
      const order = new Map(connections.map((c, i) => [c.id, i]));
      const rank = (v) => (order.has(v.conexionId) ? order.get(v.conexionId) : Number.MAX_SAFE_INTEGER);
      const sorted = [...variables].sort((a, b) => rank(a) - rank(b));
      await table.setData(sorted);
      if (recovered) {
        showListAlert(recoveryMessage, 'warning');
      }
    } catch (err) {
      showListAlert('No se pudieron cargar las variables: ' + err.message, 'danger');
    }
  }

  function openCreateModal() {
    if (connections.length === 0) {
      showListAlert('Primero crea una conexión en "Configuración de Conexión": cada variable debe pertenecer a un equipo.', 'warning');
      return;
    }
    resetForm();
    // Preselecciona la conexion del filtro activo (o la primera).
    const filterValue = document.getElementById('var-filter-conexion').value;
    document.getElementById('var-conexion').value = filterValue || connections[0].id;
    document.getElementById('variable-modal-title').textContent = 'Nueva variable';
    formModal.show();
  }

  function openEditModal(variable) {
    resetForm();
    fillForm(variable);
    document.getElementById('variable-modal-title').textContent = 'Editar variable';
    formModal.show();
  }

  function openDeleteModal(variable) {
    pendingDeleteId = variable.id;
    document.getElementById('delete-variable-name').textContent = variable.nombre;
    deleteModal.show();
  }

  async function handleFormSubmit(event) {
    event.preventDefault();
    hideFormAlert();
    const variable = readForm();
    const errors = clientSideErrors(variable);
    if (errors.length > 0) {
      showFormAlert(errors.join(' '));
      return;
    }

    const saveBtn = document.getElementById('btn-save-variable');
    saveBtn.disabled = true;
    try {
      const result = variable.id
        ? await window.electronAPI.updateVariable(variable)
        : await window.electronAPI.createVariable(variable);

      if (!result.success) {
        showFormAlert((result.errors || ['No se pudo guardar la variable.']).join(' '));
        return;
      }

      formModal.hide();
      showListAlert(variable.id ? 'Variable actualizada correctamente.' : 'Variable creada correctamente.', 'success');
      notifyConfigChanged();
    } catch (err) {
      showFormAlert('Error inesperado al guardar: ' + err.message);
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDeleteId) return;
    const btn = document.getElementById('btn-confirm-delete');
    btn.disabled = true;
    try {
      const result = await window.electronAPI.deleteVariable(pendingDeleteId);
      deleteModal.hide();
      if (result.success) {
        showListAlert('Variable eliminada correctamente.', 'success');
        notifyConfigChanged();
      } else {
        showListAlert((result.errors || ['No se pudo eliminar la variable.']).join(' '), 'danger');
      }
    } catch (err) {
      showListAlert('Error inesperado al eliminar: ' + err.message, 'danger');
    } finally {
      btn.disabled = false;
      pendingDeleteId = null;
    }
  }

  async function toggleEnabled(variable) {
    try {
      const result = await window.electronAPI.updateVariable({ ...variable, habilitada: !variable.habilitada });
      if (result.success) {
        notifyConfigChanged();
      } else {
        showListAlert((result.errors || ['No se pudo cambiar el estado de la variable.']).join(' '), 'danger');
      }
    } catch (err) {
      showListAlert('Error inesperado al cambiar el estado: ' + err.message, 'danger');
    }
  }

  function attachHandlers() {
    document.getElementById('btn-new-variable').addEventListener('click', openCreateModal);
    document.getElementById('var-filter-conexion').addEventListener('change', applyFilter);
    document.getElementById('var-tipo').addEventListener('change', updateCantidadFromTipo);
    document.getElementById('var-operacion').addEventListener('change', updateOperandState);
    document.getElementById('variable-form').addEventListener('submit', handleFormSubmit);
    document.getElementById('btn-confirm-delete').addEventListener('click', handleConfirmDelete);
  }

  function init() {
    render();
    attachHandlers();
    loadVariables();
    // Tabulator calcula el layout con la altura del contenedor: si la
    // tabla recibe datos mientras la pestaña está oculta (d-none), las
    // filas no se pintan hasta forzar un recalculo al mostrarla.
    // Al entrar se recargan las conexiones por si se crearon o
    // renombraron desde la pantalla Conexiones.
    Navigation.onShow('variables', () => {
      loadVariables().then(() => {
        if (table && tableReady) table.redraw(true);
      });
    });
  }

  return { init, reload: loadVariables };
})();
