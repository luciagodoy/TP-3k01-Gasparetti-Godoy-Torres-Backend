import {connectTo} from '../../config/database';

// Crea las bases de prueba, una por proceso de vitest (maxWorkers en vitest.db.config.mts).
export default async function createDatabases(): Promise<void> {
  const server = connectTo('');
  for (let worker = 1; worker <= 4; worker++) {
    await server.query(`CREATE DATABASE IF NOT EXISTS hotel_test_${worker}`);
  }
  await server.close();
}
