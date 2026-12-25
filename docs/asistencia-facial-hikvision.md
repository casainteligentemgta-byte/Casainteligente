# Asistencia facial en obra y enlace del sindicato

Migraciones: `450_asistencia_facial_sindicato.sql` y `451_asistencia_origen_planilla.sql`.
No se aplican desde el PR. Aplicarlas antes de usar las pantallas.

## Pantallas

- `/rrhh/asistencia/facial`: kioscos (enlace + QR), registro de rostros y PIN, terminales Hikvision, enlaces del sindicato.
- `/rrhh/asistencia/planilla`: planilla semanal por obra, correcciones auditadas, aprobación.
- `/asistencia/kiosco/<token>`: kiosco para tablet o teléfono (sin sesión; valida el token).
- `/sindicato/<token>`: consulta de solo lectura del sindicato.

Se llega desde RRHH → Asistencia diaria, botones «Planilla semanal» y «Asistencia facial».

## Kiosco

1. RRHH crea el kiosco. El enlace y el QR se muestran una sola vez (en la base solo queda el hash SHA-256).
2. En la tablet se abre el enlace, se pulsa «Iniciar kiosco» y se permite cámara y ubicación.
3. El trabajador mira la cámara. Si la obra exige prueba de vida, se pide parpadear o girar la cabeza, y se revisan los modelos antispoof/liveness de la librería.
4. El navegador calcula el embedding (@vladmandic/human, modelo faceres) y lo compara con los rostros registrados de esa obra. El servidor vuelve a comparar el embedding antes de guardar.
5. Entrada/salida: automático (alterna según la última marcación del día) o elegido a mano.
6. Sin internet, la marcación queda en IndexedDB y se envía al volver la conexión. La primera carga necesita internet para guardar la librería y los modelos (unos 12 MB desde jsDelivr).
7. Respaldo: cédula + PIN, con foto. Queda pendiente de revisión en la planilla.

Registro del rostro: RRHH lo captura con la cámara, o usa la foto de la ficha (selfie de la hoja de vida si existe esa columna, si no `foto_perfil_url`). Solo se registra si RRHH marca el consentimiento biométrico. Revocar el consentimiento borra el embedding y la foto.

## Hikvision (push)

Supuestos, a confirmar con el equipo real:

- El equipo envía `EventNotificationAlert` (JSON o XML; con foto, multipart) cuando reconoce a una persona. Se aceptan eventos con número de empleado y, si viene, `majorEventType = 5`.
- El número de empleado es `employeeNoString` o `employeeNo`. Se compara con la cédula del trabajador (solo dígitos). Si no coincide, se puede mapear en `rrhh_asistencia_hik_mapa`.
- Si el equipo informa `attendanceStatus` y la terminal está en modo «estado», se usa para entrada/salida. Si no, se alterna.

Configuración prevista (los nombres de menú cambian según firmware):

1. En el CRM, pestaña «Terminales Hikvision», registrar la terminal. Copiar la URL: `https://casainteligente.company/api/asistencia/hikvision/<id>?s=<secreto>`.
2. En la terminal o en su interfaz web, buscar el envío de eventos a un servidor HTTP («HTTP Listening» / «Alarm Server» / «Notificación de eventos»).
3. Protocolo HTTPS, dominio `casainteligente.company`, puerto 443, ruta `/api/asistencia/hikvision/<id>?s=<secreto>`.
4. En la terminal, registrar a cada trabajador con número de empleado igual a su cédula (solo números).
5. Probar: un GET a esa URL con el secreto responde `{"ok":true}`.

El secreto va en la URL porque no está verificado que el equipo permita cabeceras propias. También se acepta `Authorization: Bearer <secreto>` o `X-Dispositivo-Secreto`.

## Hikvision (pull)

La terminal suele estar en la red local de la obra y Vercel no puede alcanzarla. Desde un equipo en esa red:

```bash
curl --digest -u admin:<clave> -X POST \
  "http://<ip-terminal>/ISAPI/AccessControl/AcsEvent?format=json" \
  -H "Content-Type: application/json" \
  -d '{"AcsEventCond":{"searchID":"1","searchResultPosition":0,"maxResults":30,"major":5,"minor":0,"startTime":"2026-12-21T00:00:00-04:00","endTime":"2026-12-27T23:59:59-04:00"}}'
```

Pegar la respuesta en «Importar eventos». Si responde `MORE`, repetir aumentando `searchResultPosition`. Los eventos repetidos no se duplican.

## Horas

Por trabajador y día, a partir de las marcaciones (hora de Venezuela):

- Horas trabajadas: suma de los pares entrada→salida.
- Día laborable: horas normales = mínimo(trabajadas, jornada). Horas extra = lo que pase de la jornada. La jornada sale de `ci_config_nomina_legal.horas_jornada_diaria` (8) o de la configuración de la obra.
- Sábado, domingo o feriado trabajado: el día cuenta como descanso o feriado trabajado (con su recargo en la nómina). Además, las horas por encima de la jornada se pagan también como hora extra (decidido por Luis el 25/12/2026). Es configurable por obra en `rrhh_asistencia_config.extra_en_descanso_feriado` (por defecto sí).
- Falta: día laborable que no es feriado, sin marcaciones y sin permiso o reposo cargado.
- Configuración por obra (`rrhh_asistencia_config`): minutos de descanso a descontar, redondeo y tolerancia de horas extra, umbral de similitud.

Los recargos no se recalculan aquí. Al aprobar la planilla, las celdas pasan a `rrhh_asistencias_diarias` (origen `planilla`), y la nómina semanal de obra ya prefija desde ahí días laborados, horas extra, feriados trabajados y descansos trabajados, con los recargos existentes en `lib/nomina/calcularRecargos.ts` y `ci_config_nomina_legal` (hora extra 50 %, feriado y descanso trabajado 50 %, LOTTT / CCT, el mayor).

Feriados: por defecto solo los nacionales de la LOTTT (art. 184), cargados en `rrhh_feriados` para 2026 y 2027. La fuente se configura por entidad en `rrhh_feriados_politica.fuente`:

- `lottt` (por defecto): solo LOTTT art. 184.
- `lottt_bancarios`: LOTTT más el calendario bancario SUDEBAN.
- `personalizada`: lista propia de la entidad o su convención, en `rrhh_feriados_entidad`. Si está vacía, se usa la LOTTT.

Se consulta y cambia con `/api/rrhh/asistencia-facial/feriados` (GET `?entidad_id=…`, PUT `{ entidad_id, fuente }` o `{ entidad_id, feriado: { fecha, nombre } }`). La planilla de asistencia, la asistencia diaria y el resumen semanal que prefija la nómina usan la misma lista. Migración 452.
