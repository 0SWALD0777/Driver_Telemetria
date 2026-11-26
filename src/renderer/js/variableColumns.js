/**
 * Helper compartido para construir columnas de Tabulator a partir de las
 * variables habilitadas (una columna por variable, identificada por su id).
 * Lo usan tanto el Monitor en tiempo real (historial de filas) como
 * Valores en Vivo (fila unica que se actualiza in-place).
 */
const VariableColumns = (() => {
  function build(enabledVariables, firstColumn, hozAlign, headerHozAlign) {
    const columns = firstColumn ? [firstColumn] : [];
    enabledVariables.forEach((v) => {
      columns.push({
        title: v.nombre,
        field: v.id,
        hozAlign: hozAlign || 'right',
        headerHozAlign: headerHozAlign || hozAlign || 'right',
        // Ancho fijo (no auto-ajustado al contenido): con un layout que
        // recalcula anchos segun los datos, cada fila nueva reflowaba las
        // columnas y eso reiniciaba el scroll horizontal del usuario.
        width: 130,
        widthShrink: 0
      });
    });
    return columns;
  }

  return { build };
})();
