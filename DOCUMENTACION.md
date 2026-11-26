# TCP Monitor (electron-modbus-monitor)

Aplicación de escritorio para configurar, crear y visualizar variables Modbus TCP (Holding Registers) de forma local, leyendo de **varios equipos a la vez** (múltiples conexiones).

| Dato | Valor |
|---|---|
| Nombre del paquete | `electron-modbus-monitor` |
| Nombre del producto | TCP Monitor |
| Versión | 1.0.0 |
| App ID | `com.local.electron-modbus-monitor` |
| Licencia | ISC |

---

## Credenciales de acceso

Las pantallas **Conexiones** y **Variables** (marcadas con 🔒 en el menú) piden usuario y contraseña antes de abrirse.

| Usuario | Contraseña |
|---|---|
| `admin` | `admin123` |

- Están definidas de forma fija en [src/main/services/authService.js](src/main/services/authService.js) (`VALID_USERNAME` / `VALID_PASSWORD`).
- Hay un solo usuario; no existe un sistema de usuarios ni forma de cambiar la clave desde la app.
- **Sesión:** las credenciales se piden una sola vez. Después los candados cambian a 🔓 y puedes entrar a ambas pantallas sin volver a escribirlas. La sesión termina al pulsar **Cerrar sesión** (botón rojo en la barra superior) o al cerrar la app; no se guarda en disco. Si cierras sesión estando en una pantalla protegida, la app regresa a *Valores en vivo*.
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
| Valores en vivo | Libre | Valor actual de cada variable, con columnas agrupadas por conexión |
| Monitor en tiempo real | Libre | Historial de lecturas (cada 5 s), agrupado por conexión, con estadísticas |
| Dashboard | Libre | Estado general y una tabla con el estado de cada conexión |
| Conexiones | 🔒 Protegido | Alta, edición y baja de conexiones; probar, conectar y desconectar cada una o todas; exportar e importar la configuración |
| Variables | 🔒 Protegido | Crear, editar y eliminar variables asignadas a una conexión; filtro y agrupación por conexión |

### Múltiples conexiones

Cada **conexión** representa un equipo Modbus TCP y tiene:

| Campo | Ejemplo | Regla |
|---|---|---|
| Nombre | `PLC Compresor 1` | Obligatorio, único, máx. 60 caracteres |
| IP | `192.168.1.100` | IPv4 válida |
| Puerto | `502` | 1 – 65535 |
| Unit ID | `1` | 0 – 255 |
| Timeout | `3000` ms | ≥ 100 ms |

- No se permiten dos conexiones con la misma IP + puerto + Unit ID.
- Cada conexión tiene su propia sesión Modbus: se leen **en paralelo** y la caída de un equipo no afecta a los demás.
- Si un equipo se cae sin que lo hayas desconectado, la app intenta reconectarlo sola en cada ciclo. Si lo desconectaste a mano, no se reconecta hasta que pulses **Conectar**.
- Al abrir la app se conectan automáticamente todas las conexiones guardadas.
- Si editas la IP, el puerto, el Unit ID o el timeout de una conexión activa, se reconecta sola con los datos nuevos.
- No se puede eliminar una conexión que tenga variables asignadas: primero elimínalas o cámbialas de conexión.
- Indicador de estado (barra superior): **Conectado (n/n)** en verde, **x de n conexiones activas** en amarillo, **Error de comunicación** o **Desconectado** en rojo.

### Variables

- Cada variable pertenece a **una conexión** (se elige en el formulario). El nombre debe ser único dentro de su conexión; dos equipos pueden tener una variable con el mismo nombre.
- Tipos de dato: `int16`, `uint16` (1 registro) e `int32`, `uint32`, `float32` (2 registros).
- Orden de palabras/bytes: `normal` (ABCD), `swap_words` (CDAB), `swap_bytes` (BADC), `swap_words_bytes` (DCBA).
- Operación extra opcional sobre el valor ya escalado (suma, resta, multiplicación o división).
- Si la conexión de una variable no está activa, en el monitor aparece como `SIN CONEXIÓN`. En Valores en vivo se conserva el último valor conocido.

### Exportar / importar

- La exportación genera un JSON (`formatVersion: 2`) con **todas** las conexiones y variables.
- La importación reemplaza todas las conexiones y variables, y es "todo o nada": si algo no es válido, no se guarda nada. Al importar se cierran todas las conexiones; pulsa **Conectar todas** para reanudar.
- También acepta archivos exportados con la versión anterior (una sola conexión), que se importan como "Conexión 1".

### Migración desde la versión de una sola conexión

La primera vez que se abre esta versión:
1. El contenido de `modbus-config.json` se convierte en una conexión llamada **"Conexión 1"** dentro de `connections.json`.
2. Todas las variables existentes se asignan a "Conexión 1".
3. `modbus-config.json` **no se borra**: queda como respaldo.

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
      connectionService.js CRUD de conexiones (connections.json)
      migrationService.js  Migración desde la versión de una sola conexión
      modbusService.js     Una sesión Modbus TCP por conexión: lecturas en paralelo y reconexión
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
| `connections.json` | Conexiones Modbus (nombre, IP, puerto, Unit ID, timeout) |
| `variables.json` | Variables definidas (cada una con su `conexionId`) |
| `modbus-config.json` | Solo de la versión anterior; se conserva como respaldo tras la migración |
| `logs/app.log` | Log de la app (INFO / WARN / ERROR), incluye intentos de acceso fallidos |

Si un JSON está dañado, se crea una copia `*.corrupted-<fecha>.bak` y se restauran los valores predeterminados.
