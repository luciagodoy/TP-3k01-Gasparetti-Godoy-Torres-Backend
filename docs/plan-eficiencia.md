# Plan de eficiencia y estructura del backend

Propuesta para discutir en el grupo antes de implementar. Cada punto es un PR chico e
independiente; el orden importa porque algunos dependen de otros.

## Criterios

- **Prioridad:** primero el rendimiento de la base y de los requests, después la mantenibilidad.
- **Escala:** un hotel chico o mediano (decenas o pocos cientos de habitaciones, poca
  concurrencia). Sólo se optimiza lo que se justifica con un caso concreto.
- **Restricciones:** mismo stack (Express 5, Sequelize, MySQL) y misma API pública: el
  frontend no tiene que cambiar.
- **Producción en Vercel** (entrada `src/app.ts`); Docker queda para desarrollo local.
- **Cómo se justifica cada PR:** cantidad de queries por request antes y después y, para
  los índices, un `EXPLAIN` en MySQL que muestre que se usan. Sin benchmarks: a esta escala
  no dicen mucho.

## Diagnóstico

Lo que está bien: las capas (routes → controllers → services → repositories → entities) se
respetan casi siempre, las lecturas de detalle usan `include` y no tienen N+1, el pricing
hace 4 queries por cotización y calcula las noches en memoria, y el alta y la modificación
de reservas bloquean la habitación (`FOR UPDATE`) antes de validar la superposición.

Lo que hay que mejorar:

1. **Cada lectura de reservas abre una transacción de escritura.** `list`,
   `listOccupiedToday`, `getWithDetails` y `listForGuest` llaman primero a
   `expireOverdue()`, que hace un `SELECT … FOR UPDATE` aunque no haya nada vencido.
2. **`Reservas` no tiene índices sobre `estado`, `fechaInicio` ni `fechaFin`.** Sólo están
   los de las claves foráneas. Ese `FOR UPDATE` y la búsqueda de superposición recorren la
   tabla, y en MySQL un `FOR UPDATE` sin índice bloquea las filas que recorre.
3. **`countByCategory` cuenta en JavaScript.** Trae una fila por habitación (sólo `id` y
   `categoryId`) en cada cotización, en vez de un `COUNT … GROUP BY`. El impacto es chico.
4. **El pool de conexiones no está configurado.** Rige el default de Sequelize.
5. **Algunas capas se saltean:** `middleware/auth.ts` usa `userRepository` directo,
   `routes/cron.routes.ts` tiene lógica sin controller, y `round2` está duplicado en
   `pricing-calculator.ts` y `pricing.service.ts`.

## Plan, en orden

### 1. Simplificación de `reservation.service.ts` (refactor)

Ya está hecha, sin commitear. Extrae el chequeo de "El precio cambió" a
`assertQuoteMatches`, renombra la variable repetida de `checkIn` a `occupant` y nombra
`datesChange` en `update`. No cambia el comportamiento: los tests pasan igual antes y después.

### 2. Índices en `Reservas`

- `(habitacionId, fechaInicio, fechaFin)`: para la búsqueda de superposición
  (`findOverlapping`) y la ocupación del pricing.
- `(estado, fechaFin)`: para las vencidas (`findOverduePending`).

Se declaran en `indexes` de `reservation.entity.ts`, así los crean `sync` en desarrollo y
los tests con SQLite. Para producción se agrega `docs/database/indices-reservas.sql`, con
el mismo criterio que `reglas-tarifa.sql`: en Vercel `sync` no corre, así que se aplica a
mano una vez. Es aditivo, así que volver a la versión anterior no requiere borrarlos.

**Verificación:** `EXPLAIN` de las dos consultas en MySQL antes y después.

### 3. Consulta previa en `expireOverdue`

Antes de abrir la transacción, una consulta sin lock (¿hay alguna reserva pendiente con
`fechaFin <= hoy`?). Si no hay, se vuelve sin abrir la transacción; si hay, se sigue como
hoy. Se mantiene la garantía de que nunca se ve una reserva vencida aunque el cron falle, y
en el caso normal la lectura cuesta una consulta con índice (depende del punto 2).

**Verificación:** cantidad de queries de `GET /reservations` sin vencidas, antes y después.
Los tests de vencimiento existentes tienen que seguir pasando.

### 4. `countByCategory` con `COUNT … GROUP BY`

Misma respuesta (`Map<categoryId, cantidad>`), calculada en la base. Lo cubre
`pricing.test.ts`.

### 5. Pool configurable

`pool.max` e `idle` desde variables de entorno, con defaults explícitos (`max: 5`,
`idle: 10000`), documentados en `.env.example`. En Fluid Compute las instancias se
reutilizan; conviene que las conexiones ociosas se cierren y no agoten el límite de MySQL.

### 6. Arreglos de capas

- `middleware/auth.ts` pasa a usar un servicio en vez de `userRepository`.
- La lógica de `cron.routes.ts` va a un controller.
- `round2` queda en un solo lugar dentro de `shared/`.

Los servicios siguen importando el tipo `Transaction` de Sequelize: aislarlo no aporta.

## Deuda anotada (no se hace ahora)

- **Migraciones.** Los cambios de esquema siguen como scripts SQL en `docs/database/`. Si
  los cambios se vuelven frecuentes, adoptar `umzug` o `sequelize-cli` (ya existe un
  `config/config.js` sin uso).
- **N+1 en `expireOverdue`, `removeAllOfReservation` y `repriceForStay`.** Hacen queries
  dentro de loops, pero recorren pocas filas: las vencidas del día o los consumos de una
  reserva. Prioridad baja.
- **Paginación.** Ninguna lista está paginada. El riesgo es que las reservas se acumulen
  durante años; agregarla requiere que el frontend la adopte.
- **Tests contra MySQL real.** Los tests corren en SQLite en memoria, así que los
  `FOR UPDATE` y los ENUM de MySQL nunca se prueban. Una opción es un job de CI con MySQL.
- **Rate limit en memoria.** En Vercel cada instancia cuenta por separado, así que los
  límites de login y registro son aproximados. Si hace falta endurecer el login, una regla
  de rate limit del Firewall de Vercel para `/login`.
