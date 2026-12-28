import {defineConfig} from 'vitest/config';

// `npm run test:db`: los tests de integración contra el servidor MySQL o TiDB del .env, más los de
// concurrencia, que en SQLite no prueban nada. Usan bases aparte (hotel_test_N), nunca DB_NAME.
export default defineConfig({
  test: {
    environment: 'node',
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret',
      TEST_ON_SERVER: 'true'
    },
    include: ['src/test/integration/**/*.test.ts', 'src/test/server/**/*.test.ts'],
    maxWorkers: 4,
    // Un servidor en la nube tarda más en responder que SQLite en memoria.
    testTimeout: 60000,
    hookTimeout: 120000,
    globalSetup: ['./src/test/server/create-databases.ts'],
    setupFiles: ['./src/test/setup.ts']
  }
});
