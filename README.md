<p align="center">
  <img src="docs/assets/banner.svg" alt="battiolab — Carga completa para el taller y la tienda" width="100%">
</p>

<p align="center">
  <strong>Ventas, inventario y cartera en un solo sistema.</strong><br>
  Registra ventas con la numeración de tu resolución, controla el stock y sigue la cartera.
</p>

<p align="center">
  <a href="https://github.com/bfailach/Battiolab/releases/latest"><img alt="Última versión" src="https://img.shields.io/github/v/release/bfailach/Battiolab?style=flat-square&color=a5b4fc&label=versi%C3%B3n"></a>
  <a href="https://github.com/bfailach/Battiolab/actions/workflows/nodejs-ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/bfailach/Battiolab/nodejs-ci.yml?branch=master&style=flat-square&label=CI"></a>
  <a href="LICENSE"><img alt="Licencia: MIT" src="https://img.shields.io/badge/licencia-MIT-f59e0b?style=flat-square"></a>
  <img alt="Windows" src="https://img.shields.io/badge/Windows-x64-0078d4?style=flat-square&logo=windows&logoColor=white">
  <img alt="Electron 45" src="https://img.shields.io/badge/Electron-45-47848f?style=flat-square&logo=electron&logoColor=white">
  <img alt="React 18" src="https://img.shields.io/badge/React-18-087ea4?style=flat-square&logo=react&logoColor=white">
  <img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-6%2B-47a248?style=flat-square&logo=mongodb&logoColor=white">
</p>

<p align="center">
  <a href="https://github.com/bfailach/Battiolab/releases/latest"><strong>Descargar para Windows</strong></a> ·
  <a href="#módulos">Módulos</a> ·
  <a href="#primeros-pasos">Primeros pasos</a> ·
  <a href="#reglas-de-negocio">Reglas de negocio</a> ·
  <a href="#desarrollo">Desarrollo</a> ·
  <a href="https://bfailach.github.io/Battiolab/">Sitio del proyecto</a>
</p>

<p align="center">
  <img src="docs/screenshots/inicio.webp" alt="Panel de inicio con ingresos del mes, carga del inventario y ventas recientes" width="100%">
</p>

## Acerca de

Battiolab es una aplicación de escritorio para operar una tienda y taller de vehículos eléctricos en Colombia. Reúne en un solo lugar las ventas, el inventario, la cartera, los clientes y los datos del personal, sobre una API REST con MongoDB.

> [!IMPORTANT]
> Battiolab **no es un sistema de facturación electrónica**. No transmite documentos a la DIAN, y lo que imprime no reemplaza la factura electrónica de venta. Quien esté obligado a expedirla necesita un proveedor tecnológico. Consulta tu caso con tu contador.

Las reglas importantes (totales, IVA, numeración, stock y permisos) se aplican en el servidor, así que ninguna pantalla puede saltárselas.

## Módulos

<p align="center">
  <img src="docs/assets/modulos.svg" alt="Los seis módulos de battiolab con sus páginas: Inicio, Ventas, Inventario, Clientes, Empleados y Empresa" width="100%">
</p>

<details>
<summary><strong>Alcance de cada módulo</strong></summary>

| Módulo | Alcance |
| --- | --- |
| Inicio | Ingresos del mes, ventas del día, cartera pendiente, carga del inventario y productos más vendidos. |
| Ventas | Facturas, nueva venta de contado o a crédito, consumidor final, cartera por antigüedad, reportes y configuración. |
| Inventario | Existencias, alertas de stock, catálogo con imágenes, lotes recibidos, historial de movimientos y escaneo de códigos. |
| Clientes | Directorio, segmentos (mejores, recurrentes, nuevos, sin actividad), historial de compras y reportes. |
| Empleados | Directorio, departamentos, reportes de salarios y antigüedad, retiros, cargos y áreas. Solo para administradores. No liquida nómina. |
| Empresa | Datos del emisor, resolución de facturación DIAN, pie de factura, UVT y salario mínimo; cuentas de usuario y respaldos. |

</details>

<details>
<summary><strong>Capturas</strong> (con datos de demostración)</summary>

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/factura.webp" alt="Documento de venta con numeración de la resolución DIAN, IVA discriminado y total en letras"><br><sub><b>Documento de venta.</b> Resolución DIAN, IVA por tarifa y total en letras.</sub></td>
    <td width="50%"><img src="docs/screenshots/nueva-venta.webp" alt="Registro de una nueva venta con selección de cliente y productos"><br><sub><b>Nueva venta.</b> Contado o crédito, con validación de existencias.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/cartera.webp" alt="Cartera por antigüedad con facturas vencidas y al día"><br><sub><b>Cartera.</b> Saldos por antigüedad y registro de pagos.</sub></td>
    <td><img src="docs/screenshots/facturas.webp" alt="Listado de facturas con estado de pago"><br><sub><b>Facturas.</b> Recaudo, IVA generado y anulaciones.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/existencias.webp" alt="Existencias con nivel de stock y valor del inventario"><br><sub><b>Existencias.</b> Nivel de stock y valor del inventario.</sub></td>
    <td><img src="docs/screenshots/alertas-stock.webp" alt="Alertas de productos agotados y bajo el mínimo"><br><sub><b>Alertas de stock.</b> Agotados, bajo mínimo y cantidad sugerida.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/clientes.webp" alt="Directorio de clientes con historial de compras"><br><sub><b>Clientes.</b> Personas naturales y jurídicas con historial.</sub></td>
    <td><img src="docs/screenshots/reportes.webp" alt="Reportes de ventas con ingresos diarios y ticket promedio"><br><sub><b>Reportes.</b> Ingresos, ticket promedio y ventas por categoría.</sub></td>
  </tr>
</table>

</details>

## Descarga

Descarga **`Battiolab-ERP-x.y.z-instalador.exe`** desde la [página de versiones](https://github.com/bfailach/Battiolab/releases/latest) y ejecútalo. El instalador deja elegir la carpeta y crea accesos en el escritorio y en el menú Inicio.

> [!NOTE]
> El instalador aún no tiene firma de código, así que Windows SmartScreen puede advertirlo la primera vez. Elige **Más información → Ejecutar de todas formas**.

La aplicación instalada inicia el API por sí sola. Solo necesita MongoDB:

1. Instala [MongoDB Community Server](https://www.mongodb.com/try/download/community) como servicio de Windows, o crea una base en MongoDB Atlas.
2. Abre Battiolab ERP. En el primer arranque crea `%APPDATA%\Battiolab ERP\config.env` con una clave de sesión aleatoria.
3. Si usas una base remota, escribe su cadena de conexión en `MONGODB_URI` de ese archivo. Si no encuentra la base, la aplicación lo dice y ofrece abrir el archivo.

Las imágenes de productos y los respaldos automáticos se guardan junto a `config.env`.

## Primeros pasos

1. **Crea tu cuenta.** La primera cuenta registrada es la administradora.
2. **Configura la empresa** en *Empresa*: NIT con DV, calidad tributaria, resolución de facturación DIAN (prefijo, rango y vigencia), pie de factura, UVT y salario mínimo.
3. **Carga el inventario** en *Inventario*: crea los productos con su tarifa de IVA y registra los lotes recibidos con costo, proveedor y garantía.
4. **Registra tu primera venta** en *Ventas → Nueva venta*, de contado o a crédito. La factura sale con su consecutivo y el stock se descuenta.
5. **Sigue la cartera** en *Ventas → Cartera* y registra los pagos a medida que llegan.
6. **Crea las cuentas** del equipo en *Empresa*. Desde allí también se descarga y restaura un respaldo.

## Cómo funciona una venta

<p align="center">
  <img src="docs/assets/flujo.svg" alt="Flujo de una venta: valida existencias, resolución DIAN y cliente; registra la salida de stock, la factura y el vencimiento; después vienen las alertas de stock, la nota crédito si se anula y los pagos; todo llega a Inicio y a los reportes" width="100%">
</p>

Cada venta toca tres áreas a la vez. Antes de guardarla, el servidor comprueba que haya existencias, que la resolución DIAN esté vigente y con rango disponible y, si es a crédito, que el cliente esté identificado. Al guardarla descuenta el stock, emite la factura con su consecutivo y fija el vencimiento. Si después hay que anularla, una nota crédito la deja sin efecto y devuelve el stock.

## Reglas de negocio

<details>
<summary><strong>Facturación</strong></summary>

- El documento de venta reúne los datos del art. 617 del Estatuto Tributario y del art. 11 de la Resolución DIAN 000165 de 2023 que la aplicación conoce: emisor con NIT y DV, calidad tributaria, resolución con prefijo, rango y vigencia, adquirente o consumidor final (`222222222222`), detalle con unidad de medida, IVA discriminado por tarifa, total en letras, forma y medio de pago.
- Con resolución registrada, la numeración usa su prefijo y rango. El sistema rechaza facturar fuera del rango o con la resolución vencida.
- Las facturas son inmutables: se anulan con nota crédito, con motivo y consecutivo propio, y el inventario se repone.
- El IVA se define por producto: 19 %, 5 % o excluido. Si el precio incluye IVA, la factura desagrega la base para que el total coincida.
- Las ventas a crédito exigen un cliente identificado y generan fecha de vencimiento según los días de crédito configurados.

- El IVA de cada línea se redondea al peso. La tarifa de 0 % no distingue entre bienes excluidos y exentos.
- Las ventas y las anulaciones se registran de a una, y la base de datos no admite un consecutivo repetido. Enviar dos veces la misma venta devuelve la misma factura.
- Los pagos se registran por el total de la venta: no hay abonos parciales.

> [!NOTE]
> El CUFE, la firma digital y el código QR los asigna un proveedor tecnológico al transmitir la factura. Las notas crédito de una factura electrónica también se transmiten.

</details>

<details>
<summary><strong>Inventario</strong></summary>

- Cada venta descuenta stock. La venta sin existencias está bloqueada salvo que se habilite en Configuración de ventas.
- Los lotes registran lo que se recibió, con costo, proveedor y garantía, y suman al stock del producto. Las ventas descuentan del total del producto: no se lleva cuánto queda de cada lote.
- Todo cambio de existencias queda en el historial de movimientos.
- Un producto con ventas o lotes no se elimina: se descontinúa.

</details>

<details>
<summary><strong>Clientes, empleados y usuarios</strong></summary>

- Los clientes se desactivan, no se eliminan. A los empleados se les registra la fecha y el motivo del retiro.
- Validaciones colombianas: cédula de 6 a 10 dígitos, NIT de 9 dígitos con dígito de verificación calculado, teléfonos de 10 dígitos (celular 3xx o fijo 601 a 608) y SKU en mayúsculas.
- La primera cuenta registrada es administradora. Solo los administradores modifican la configuración, crean cuentas, cambian roles, restauran respaldos y ven los datos y salarios del personal.
- Después de la primera cuenta, el registro queda cerrado: las demás se crean en *Empresa → Usuarios*. Con `SITE_CODE` definido, quien conozca ese código puede registrarse.
- Tras 8 intentos fallidos con un mismo correo, el inicio de sesión se bloquea 15 minutos para ese correo y equipo.
- Las cuentas no se eliminan: se desactivan. Siempre queda al menos un administrador activo y nadie se desactiva a sí mismo.
- Desactivar una cuenta, cambiar su rol o su contraseña cierra sus sesiones abiertas, también si el servidor se reinicia. Las contraseñas tienen 8 caracteres o más, con letras y números.

</details>

<details>
<summary><strong>Respaldos</strong></summary>

- **Empresa → Respaldo** descarga en un solo archivo todos los datos y las imágenes de productos, y restaura un respaldo.
- Antes de restaurar, el servidor guarda una copia de los datos actuales y, si la restauración falla, la vuelve a poner. Un respaldo dañado o sin administrador activo se rechaza. Al restaurar se cierran todas las sesiones.
- El servidor guarda un respaldo automático al iniciar y cada 24 horas. Conserva uno por día, de los 14 días más recientes.
- El archivo no está cifrado e incluye salarios, documentos y contraseñas con hash. Guárdalo como un documento confidencial, y también fuera del equipo: los automáticos quedan en el mismo disco.

</details>

## Arquitectura

```mermaid
flowchart LR
    subgraph Escritorio["Aplicación de escritorio"]
        E["Electron<br/>(proceso principal)"] --> UI["React + Material UI<br/>(interfaz)"]
    end
    UI -- "HTTP + JWT" --> API["API REST<br/>Express"]
    API --> DB[("MongoDB")]
    API --> FS["Imágenes de<br/>productos"]
```

- La interfaz corre aislada (`contextIsolation`, `sandbox`, sin `nodeIntegration`), se sirve desde `app://battiolab` con una política de contenido estricta y solo se comunica con la API. No hay canales IPC ni *preload*: la interfaz no puede pedirle nada al equipo.
- La API valida cada operación y aplica las reglas de negocio en el servidor: totales, IVA, numeración, stock y permisos.
- La autenticación usa JWT y contraseñas con hash bcrypt. El rol y el estado de la cuenta se leen de la base en cada petición.
- MongoDB en un solo equipo no tiene transacciones. Si un paso de una venta falla, el servidor devuelve el inventario; un corte de luz justo entre los dos pasos dejaría una salida de stock sin factura, visible en el historial de movimientos.

## Desarrollo

Requisitos: Node.js 20.19 o superior y MongoDB 6 o superior, local o remoto.

```sh
git clone https://github.com/bfailach/Battiolab.git
cd Battiolab
npm install
npm install --prefix server
cp server/.env.example server/.env
```

Con MongoDB en ejecución:

```sh
npm run app   # compila la interfaz, inicia la API y abre la aplicación
npm run dev   # modo desarrollo con recarga en caliente
```

Ambos comandos inician la API en `http://localhost:3006`.

<details>
<summary><strong>Variables de <code>server/.env</code></strong></summary>

| Variable | Requerida | Descripción |
| --- | --- | --- |
| `MONGODB_URI` | Sí | Cadena de conexión a MongoDB. |
| `JWT_SECRET` | Sí | Clave para firmar las sesiones: una cadena larga y aleatoria. Con el valor de ejemplo se usa una temporal y las sesiones se cierran al reiniciar. |
| `PORT` | No | Puerto de la API. Por defecto `3006`. |
| `SITE_CODE` | No | Abre el registro a quien conozca este código. Sin él, solo se registra la primera cuenta. |
| `CORS_ORIGINS` | No | Orígenes permitidos, separados por comas. |
| `UPLOAD_DIR` | No | Carpeta de imágenes de productos. Por defecto `server/uploads`. |
| `BACKUP_DIR` | No | Carpeta de respaldos automáticos. Por defecto `server/backups`. |
| `BACKUP_KEEP` | No | De cuántos días conservar respaldos automáticos. Por defecto `14`. |
| `BACKUP_DISABLED` | No | `true` desactiva los respaldos automáticos. |
| `HOST` | No | Interfaz de red en la que escucha la API. Por defecto `127.0.0.1`, solo este equipo. La API no usa HTTPS: no la expongas a la red sin un proxy que lo haga. |

</details>

<details>
<summary><strong>Scripts</strong></summary>

| Comando | Descripción |
| --- | --- |
| `npm run app` | Compila la interfaz, inicia la API y abre la aplicación. |
| `npm run dev` | API, servidor de desarrollo de React y Electron en paralelo. |
| `npm run build` | Build de producción de la interfaz en `build/`. |
| `npm run dist` | Instalador de Windows en `dist/` (ejecutar en Windows). |
| `npm test` | Pruebas de facturación, inventario, cuentas, respaldos, API y Electron. |
| `npm run test:electron` | Abre la aplicación con datos en memoria y prueba su aislamiento y una venta completa. Requiere `npm run build`. |
| `npm run coverage` | Pruebas con reporte de cobertura en `coverage/`. |
| `npm run lint` | Análisis estático con ESLint. |
| `npm run format` | Formato con Prettier. |

</details>

### Instalador

El instalador de Windows se genera en GitHub Actions (flujo **Instalador de Windows**): al publicar una versión en la pestaña *Releases*, el flujo crea el instalador y lo adjunta. También se puede ejecutar a mano para descargarlo como artefacto, o generar en un equipo con Windows con `npm run dist`.

### Calidad

- **Integración continua:** cada push y pull request a `master` ejecuta auditoría de dependencias de la interfaz y del servidor, lint, pruebas con cobertura y build.
- **Pruebas:** las reglas de facturación, inventario, cuentas y respaldos, y el API completo: ventas simultáneas, pagos, anulaciones, permisos y restauración. `npm test` usa un servidor en memoria que habla el protocolo de MongoDB (`tests/helpers/mongo-double.js`), así que no hace falta instalar nada. Para usar uno real: `TEST_MONGODB_URI=mongodb://localhost:27017/battiolab_pruebas npm test`. Las pruebas borran esa base.
- **Dependencias:** Dependabot propone actualizaciones automáticas.
- **Plan de calidad:** métricas y objetivos basados en ISO/IEC 25010 en [`docs/qaplan.md`](docs/qaplan.md).
- **Revisión técnica:** hallazgos, correcciones, validación y decisiones pendientes en [`docs/revision.md`](docs/revision.md).

## Estructura del proyecto

```text
Battiolab/
├── main.js            Proceso principal de Electron (inicia el API en la versión instalada)
├── electron/          Configuración de la aplicación instalada y servicio de la interfaz (app://)
├── assets/            Ícono de la aplicación
├── public/            HTML base, ícono y manifiesto
├── src/               Interfaz (React + TypeScript)
│   ├── components/    Módulos: sales, inventory, clients, employees, company
│   ├── contexts/      Sesión y estado de la interfaz
│   ├── services/      Clientes de la API por módulo
│   └── utils/         Formato, validaciones, CSV y total en letras
├── server/            API REST (Express + Mongoose)
│   ├── models/        Producto, Venta, Lote, Cliente, Empleado, Usuario, Configuración
│   ├── routes/        Endpoints por módulo
│   ├── services/      Facturación, stock, cuentas y respaldos
│   └── utils/         Validadores y manejo de errores
├── scripts/           readme_art.py: dibuja las imágenes del README con el tema de la app
├── site/              Sitio del proyecto (GitHub Pages)
├── tests/             Pruebas con Jest y Supertest
└── docs/              Revisión técnica, plan de calidad, capturas y recursos gráficos
```

## Tecnologías

| Capa | Herramientas |
| --- | --- |
| Escritorio | Electron 45, electron-builder |
| Interfaz | React 18, TypeScript, Material UI 5, Recharts, React Router 7, Vite |
| API | Node.js, Express 4, Mongoose 9, JWT, bcrypt |
| Datos | MongoDB |
| Calidad | Jest, Supertest, ESLint, Prettier, GitHub Actions |

## Licencia

Distribuido bajo la licencia MIT. Ver [`LICENSE`](LICENSE).

Las tipografías [Archivo](https://github.com/Omnibus-Type/Archivo) y [Figtree](https://github.com/erikdkennedy/figtree), bajo la SIL Open Font License, se distribuyen con la aplicación.

<p align="center"><sub>Desarrollado por <a href="https://github.com/bfailach">Bryan Failach</a></sub></p>
