import {beforeAll, afterAll, afterEach} from 'vitest';
import {sequelize} from '../config/database';
import '../entities';

const isSqlite = sequelize.getDialect() === 'sqlite';

beforeAll(async () => {
  await sequelize.sync({force: true});
});

// Vaciar todas las tablas entre tests para que no compartan estado. Las claves foráneas se apagan
// mientras tanto: todas las tablas terminan vacías igual, y con las RESTRICT (reglas de tarifa ->
// categoría) el orden de los modelos importaría.
const emptySqlite = async () => {
  await sequelize.query('PRAGMA foreign_keys = OFF');
  try {
    for (const model of Object.values(sequelize.models)) {
      await model.destroy({where: {}, truncate: true, force: true});
    }
  } finally {
    await sequelize.query('PRAGMA foreign_keys = ON');
  }
};

// En un servidor el ajuste es por conexión: la transacción asegura que sea siempre la misma.
const emptyServer = () =>
  sequelize.transaction(async (transaction) => {
    await sequelize.query('SET FOREIGN_KEY_CHECKS = 0', {transaction});
    try {
      for (const model of Object.values(sequelize.models)) {
        await sequelize.query(`DELETE FROM \`${model.getTableName()}\``, {transaction});
      }
    } finally {
      await sequelize.query('SET FOREIGN_KEY_CHECKS = 1', {transaction});
    }
  });

afterEach(isSqlite ? emptySqlite : emptyServer);

afterAll(async () => {
  await sequelize.close();
});
