// Prepara una base vacía: crea las tablas que falten y la cuenta admin inicial. No modifica las
// tablas que ya existen ni sus datos, así que se puede correr más de una vez.
//
// Hace falta porque en Vercel index.ts no corre: ahí nadie más crea las tablas.
//
// Uso: npm run db:setup

import {sequelize} from '../config/database';
import '../entities';
import {seedAdmin} from '../config/seed-admin';

async function main() {
  await sequelize.authenticate();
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
