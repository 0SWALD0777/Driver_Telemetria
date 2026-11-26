/**
 * Helper compartido para construir columnas de Tabulator a partir de las
 * variables habilitadas (una columna por variable, identificada por su id).
 * Lo usan tanto el Monitor en tiempo real (historial de filas) como
 * Valores en Vivo (fila unica que se actualiza in-place).
 *
 * Si se pasan las conexiones, las columnas se agrupan bajo un encabezado
 * con el nombre de cada conexion (en el orden de la lista de conexiones).
 */
const VariableColumns = (() => {
  function variableColumn(v, hozAlign, headerHozAlign) {
    return {
      title: escapeHtml(v.nombre),
      field: v.id,
      hozAlign: hozAlign || 'right',
      headerHozAlign: headerHozAlign || hozAlign || 'right',
      // Ancho fijo (no auto-ajustado al contenido): con un layout que
      // recalcula anchos segun los datos, cada fila nueva reflowaba las
      // columnas y eso reiniciaba el scroll horizontal del usuario.
      width: 130,
      widthShrink: 0
    };
  }

  function build(enabledVariables, firstColumn, hozAlign, headerHozAlign, connections) {
    const columns = firstColumn ? [firstColumn] : [];

    if (!Array.isArray(connections)) {
      enabledVariables.forEach((v) => columns.push(variableColumn(v, hozAlign, headerHozAlign)));
      return columns;
    }

    connections.forEach((conn) => {
      const vars = enabledVariables.filter((v) => v.conexionId === conn.id);
      if (vars.length === 0) return;
      columns.push({
        title: escapeHtml(conn.nombre),
        headerHozAlign: 'center',
        columns: vars.map((v) => variableColumn(v, hozAlign, headerHozAlign))
      });
    });
    return columns;
  }

  return { build };
})();
