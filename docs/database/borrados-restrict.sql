-- Pasa a ON DELETE RESTRICT las claves foráneas que quedaron en CASCADE. Correr UNA vez
-- contra la base de producción, con un cliente que entienda DELIMITER (mysql o MySQL
-- Workbench) y con la base ya seleccionada. Repetirlo no hace nada: saltea las que ya están.
--
-- Por qué: sin onDelete explícito, Sequelize crea la clave en CASCADE cuando la columna no
-- admite nulos. Borrar una provincia borraba sus ciudades y los huéspedes de esas ciudades;
-- borrar una categoría, sus habitaciones; borrar un servicio, sus cupos, sus precios y los
-- consumos ya cargados a las reservas.
--
-- No borra ni modifica filas, sólo las restricciones. El nombre de cada clave se busca en
-- information_schema porque Sequelize no le pone uno fijo. ALTER TABLE confirma por sí solo
-- (no hay ROLLBACK): conviene tener un backup.
--
-- Quedan como están, a propósito: Huespedes -> Usuarios y ReservaServicios -> Reservas
-- (CASCADE), y Reservas -> Huespedes / Habitaciones (SET NULL).
--
-- Es compatible con la versión anterior del backend: se puede correr antes de desplegar.

DROP PROCEDURE IF EXISTS fk_a_restrict;

DELIMITER //

CREATE PROCEDURE fk_a_restrict(IN tabla VARCHAR(64), IN columna VARCHAR(64), IN referida VARCHAR(64))
BEGIN
  DECLARE vieja VARCHAR(64) DEFAULT NULL;
  DECLARE nueva VARCHAR(64) DEFAULT CONCAT('fk_', tabla, '_', columna);

  -- Un bucle porque puede haber más de una: en MySQL sobre Windows, sync({alter: true})
  -- agrega otra clave en cada arranque sin quitar la anterior.
  reemplazar: LOOP
    SELECT MAX(k.CONSTRAINT_NAME) INTO vieja
    FROM information_schema.KEY_COLUMN_USAGE k
    JOIN information_schema.REFERENTIAL_CONSTRAINTS r
      ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
     AND r.TABLE_NAME = k.TABLE_NAME
     AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
    WHERE k.CONSTRAINT_SCHEMA = DATABASE()
      AND k.TABLE_NAME = tabla
      AND k.COLUMN_NAME = columna
      AND r.DELETE_RULE = 'CASCADE';

    IF vieja IS NULL THEN
      LEAVE reemplazar;
    END IF;

    SET @ddl = CONCAT('ALTER TABLE `', tabla, '` DROP FOREIGN KEY `', vieja, '`');
    -- Quitar y agregar en la misma sentencia: la tabla nunca queda sin la restricción.
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = tabla AND CONSTRAINT_NAME = nueva
    ) THEN
      SET @ddl = CONCAT(
        @ddl, ', ADD CONSTRAINT `', nueva, '` FOREIGN KEY (`', columna, '`) ',
        'REFERENCES `', referida, '` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE'
      );
    END IF;
    PREPARE sentencia FROM @ddl;
    EXECUTE sentencia;
    DEALLOCATE PREPARE sentencia;
  END LOOP;
END //

DELIMITER ;

CALL fk_a_restrict('Ciudades', 'provinciaId', 'Provincias');
CALL fk_a_restrict('Huespedes', 'ciudadId', 'Ciudades');
CALL fk_a_restrict('Habitaciones', 'categoriaId', 'CategoriasHabitacion');
CALL fk_a_restrict('Cupos', 'servicioId', 'Servicios');
CALL fk_a_restrict('PreciosServicio', 'servicioId', 'Servicios');
CALL fk_a_restrict('ReservaServicios', 'cupoId', 'Cupos');

DROP PROCEDURE fk_a_restrict;

-- Control: las seis de arriba y ReglasTarifa tienen que figurar como RESTRICT.
SELECT TABLE_NAME, REFERENCED_TABLE_NAME, DELETE_RULE
FROM information_schema.REFERENTIAL_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
ORDER BY TABLE_NAME, REFERENCED_TABLE_NAME;
