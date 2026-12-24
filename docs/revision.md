# Revisión técnica

Diciembre de 2026. Alcance: aplicación de escritorio, API, base de datos, ventas, inventario, cartera, personal, respaldos, empaquetado, pruebas y documentación.

## Hallazgos y correcciones

| # | Gravedad | Hallazgo | Corrección |
|---|---|---|---|
| 1 | Alta | El README, el sitio y el documento impreso decían «conforme a la DIAN» y «factura electrónica de venta». La aplicación no transmite nada a la DIAN | Se retiraron esas afirmaciones. El documento dice que no reemplaza la factura electrónica |
| 2 | Alta | Cualquier cuenta podía ver y cambiar salarios, documentos y retiros del personal | Módulo solo para administradores, en el servidor y en la interfaz |
| 3 | Alta | Cualquiera que alcanzara el API podía registrarse, y el API escuchaba en toda la red | El registro se cierra después de la primera cuenta, salvo que se configure un código de sede. Escucha solo en el equipo |
| 4 | Alta | Sin `JWT_SECRET`, o con el valor de ejemplo, se firmaba con una clave publicada en el repositorio: se podía fabricar una sesión de administrador | Clave temporal aleatoria y aviso |
| 5 | Alta | Dos ventas simultáneas podían recibir el mismo número de factura; dos anulaciones, el mismo número de nota crédito | Se registran de a una y la base exige consecutivos únicos |
| 6 | Alta | Anular dos veces a la vez reponía el inventario dos veces. Igual al eliminar un lote | El estado se cambia en un solo paso |
| 7 | Alta | Si restaurar un respaldo fallaba a la mitad, los datos quedaban incompletos | Vuelven los datos anteriores |
| 8 | Media | Al cambiar de resolución, la numeración seguía desde la anterior y podía quedar fuera del nuevo rango, sin poder vender | Se cuenta dentro de cada resolución |
| 9 | Media | Repetir una venta tras un fallo de conexión creaba otra factura | Cada intento lleva un identificador |
| 10 | Media | El ajuste de inventario por conteo pisaba las ventas simultáneas | Ajuste en un solo paso |
| 11 | Media | Desactivar una cuenta dejaba de tener efecto al reiniciar el servidor, hasta por 24 horas | El corte se guarda en la base y se revisa en cada petición |
| 12 | Media | No había límite de intentos de inicio de sesión | 8 por correo y equipo cada 15 minutos |
| 13 | Media | Abrir la aplicación 14 veces en un día borraba los respaldos de los días anteriores | Uno por día |
| 14 | Media | La interfaz se servía desde `file://` sin política de contenido, y el API aceptaba el origen `null`, que puede tener cualquier página web | Origen propio `app://battiolab`, política de contenido, sin navegación externa ni permisos |
| 15 | Baja | Se aceptaban fechas futuras o inválidas, cantidades enormes, plazos imposibles y rangos de resolución invertidos | Se rechazan |
| 16 | Baja | Un texto que empieza por `=` se ejecutaba como fórmula al abrir el CSV en Excel | Se guarda como texto |
| 17 | Baja | Dos correos con el mismo nombre en dominios distintos no podían registrarse | Corregido |

Las tarifas de IVA, el redondeo, los vencimientos, los umbrales de stock y el formato de los consecutivos no cambiaron.

## Validación

| Prueba | Antes | Después |
|---|---|---|
| `npm test` | 79 pruebas | 106 correctas. De las 30 nuevas del API completo, 20 fallan con el código anterior |
| Cobertura de líneas | — | 82,6 % |
| `npm run lint`, tipos y `npm run build` | — | Correctos |
| `npm run test:electron` | No existía | 8 comprobaciones correctas con Electron 45: aislamiento, política de contenido, registro, venta y documento |
| Paquete de Linux (`electron-builder --dir`) | — | Se genera, abre y su API responde |
| Dependencias que se distribuyen | 2 avisos moderados | Actualizadas `axios` y `semver` |

## No verificado

- **MongoDB real.** El entorno no lo tenía. Las pruebas usan el controlador oficial contra un servidor en memoria escrito para este proyecto. La integración continua quedó configurada para repetirlas contra MongoDB 7, pero no se ha ejecutado.
- **Instalador de Windows.** Solo se empaquetó en Linux.
- **Validez tributaria.** Ningún contador ni abogado revisó los documentos, las tarifas ni la numeración.

## Decisiones pendientes

1. **Facturación electrónica.** Si el negocio está obligado, hay que integrar un proveedor tecnológico. Mientras tanto, la numeración de Battiolab y la del proveedor no deben usar el mismo rango.
2. **Abonos a cartera.** Hoy una venta a crédito se paga completa. Los pagos parciales cambian los reportes y necesitan definirse.
3. **Costo y saldo por lote.** Las ventas no descuentan de un lote concreto. Hacerlo exige elegir un método, por ejemplo primero en entrar, primero en salir.
4. **IVA de 0 %.** No distingue excluido de exento, que se tratan distinto en las declaraciones.
5. **Respaldos.** No están cifrados y los automáticos quedan en el mismo disco.

## Al actualizar

- Todos deben iniciar sesión de nuevo: la interfaz cambió de origen.
- Si la base tiene números de factura repetidos, el índice único no se crea y el servidor lo avisa al arrancar (`Índices de Sale`). Hay que resolverlos con el contador; no se corrigen solos.
- Quien use el API desde otro equipo debe definir `HOST`, y ponerlo detrás de HTTPS.
- La UVT y el salario mínimo cambian cada año: se actualizan en *Empresa*.

## Referencias a herramientas de IA

No se encontró ninguna en los archivos del repositorio.
