# TCP Monitor (electron-modbus-monitor)

Aplicación de escritorio para configurar, crear y visualizar variables Modbus TCP (Holding Registers) de forma local.

| Dato | Valor |
|---|---|
| Nombre del paquete | `electron-modbus-monitor` |
| Nombre del producto | TCP Monitor |
| Versión | 1.0.0 |
| App ID | `com.local.electron-modbus-monitor` |
| Licencia | ISC |

---

## Credenciales de acceso

Las pantallas **Configuración de Conexión** y **Variables** (marcadas con 🔒 en el menú) piden usuario y contraseña antes de abrirse.

| Usuario | Contraseña |
|---|---|
| `admin` | `admin123` |

- Están definidas de forma fija en [src/main/services/authService.js](src/main/services/authService.js) (`VALID_USERNAME` / `VALID_PASSWORD`).
- Hay un solo usuario; no existe un sistema de usuarios ni forma de cambiar la clave desde la app.
- Para cambiarlas, edita esas dos constantes y vuelve a generar el instalador.
- Los intentos fallidos quedan registrados en el log (ver [Datos y logs](#datos-y-logs)).

> ⚠️ **Seguridad:** la contraseña está en texto plano dentro del código y se incluye en el instalador, así que cualquiera con acceso al paquete puede leerla. No compartas este documento fuera del equipo. Para producción, se recomienda guardarla como hash en un archivo de configuración.

---

## Tecnologías

| Componente | Uso |
|---|---|
| Electron 43 | Contenedor de escritorio (proceso principal + renderer) |
| modbus-serial 8 | Cliente Modbus TCP |
| Bootstrap 5.3 | Estilos e interfaz |
| Tabulator 6.3 | Tablas de variables y valores |
| electron-builder 26 | Generación de instaladores |

---

## Requisitos e instalación

- Node.js y npm instalados.
- Acceso de red al equipo Modbus TCP (por defecto `192.168.1.100:502`).

```bash
npm install      # instalar dependencias
npm start        # ejecutar la app
npm run dev      # ejecutar en modo desarrollo (--dev)
npm run dist     # generar instalador en la carpeta dist/
```

Instaladores que genera `npm run dist`:

| Sistema | Formato |
|---|---|
| Windows | NSIS (`.exe`) |
| Linux | AppImage |
| macOS | DMG |

---

## Funcionalidad

| Sección del menú | Acceso | Descripción |
|---|---|---|
| Valores en vivo | Libre | Muestra los valores actuales de las variables |
| Monitor en tiempo real | Libre | Lecturas continuas y estadísticas de lectura |
| Dashboard | Libre | Resumen del estado de conexión y lecturas |
| Configuración de Conexión | 🔒 Protegido | IP, puerto, Unit ID y timeout del equipo Modbus; probar, conectar y desconectar |
| Variables | 🔒 Protegido | Crear, editar y eliminar variables; exportar e importar la configuración |

### Configuración de conexión por defecto

| Parámetro | Valor |
|---|---|
| IP | `192.168.1.100` |
| Puerto | `502` |
| Unit ID | `1` |
| Timeout | `3000` ms |

### Variables

- Tipos de dato: `int16`, `uint16` (1 registro) e `int32`, `uint32`, `float32` (2 registros).
- Orden de palabras/bytes: `normal` (ABCD), `swap_words` (CDAB), `swap_bytes` (BADC), `swap_words_bytes` (DCBA).
- Operación extra opcional sobre el valor leído (suma/resta, etc.).
- La exportación junta la configuración de conexión y las variables en un solo JSON. La importación es "todo o nada": si algo no es válido, no se guarda nada.

---

## Estructura del proyecto

```
main.js                  Arranque de Electron, ventana principal y cierre ordenado de la conexión
preload.js               API expuesta al renderer (window.electronAPI) mediante contextBridge
assets/                  Íconos de la app (log.ico, log.png)
src/
  main/
    ipc/                 Canales IPC: auth, modbus, settings, variables
    services/
      authService.js       Verificación de usuario/contraseña
      modbusService.js     Conexión Modbus TCP única, lecturas y reconexión
      modbusConverter.js   Conversión de registros según tipo y orden de bytes
      variableService.js   CRUD de variables
      settingsExportService.js  Exportar / importar configuración
      jsonStorageService.js     Lectura/escritura de JSON con respaldo de archivos dañados
    utils/
      logger.js            Log a archivo
      validation.js        Validación de configuración y variables
  renderer/
    index.html, css/, js/  Interfaz (navegación, pantallas, ventana de acceso authGate.js)
```

Seguridad de la ventana: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. El renderer solo se comunica con el proceso principal por los canales IPC de `preload.js`.

---

## Datos y logs

Se guardan en la carpeta de datos de usuario de Electron (`app.getPath('userData')`; en Windows suele ser `%APPDATA%\electron-modbus-monitor`):

| Archivo | Contenido |
|---|---|
| `modbus-config.json` | Configuración de conexión |
| `variables.json` | Variables definidas |
| `logs/app.log` | Log de la app (INFO / WARN / ERROR), incluye intentos de acceso fallidos |

Si un JSON está dañado, se crea una copia `*.corrupted-<fecha>.bak` y se restauran los valores predeterminados.
