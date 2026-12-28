// Prepara la base: la crea si no existe, con las tablas que falten y la cuenta admin inicial. No modifica las
// tablas que ya existen ni sus datos, así que se puede correr más de una vez.
//
// Hace falta porque en Vercel index.ts no corre: ahí nadie más crea las tablas.
//
// Uso: npm run db:setup

import {connectTo, databaseName, sequelize} from '../config/database';
import '../entities';
import {seedAdmin} from '../config/seed-admin';

async function main() {
  const server = connectTo('');
  await server.query(`CREATE DATABASE IF NOT EXISTS \`${databaseName}\``);
  await server.close();

  const before = await sequelize.getQueryInterface().showAllTables();
  await sequelize.sync();
  const after = await sequelize.getQueryInterface().showAllTables();
  console.log(`Tables: ${after.length} (${after.length - before.length} created).`);
  await seedAdmin();
  console.log('Done.');
  await sequelize.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
