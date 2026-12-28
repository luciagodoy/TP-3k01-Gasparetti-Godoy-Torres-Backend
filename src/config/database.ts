import {Sequelize} from 'sequelize';
import dotenv from 'dotenv';
import fs from 'fs';
import tls from 'tls';
import mysql2 from 'mysql2';

dotenv.config();

const useSsl = process.env.DB_SSL === 'true';
const loadCaCertificate = (): string | Buffer | undefined => {
  if (process.env.DB_CA_CERT) {
    // Las plataformas suelen guardar los saltos de línea como un "\n" literal (barra + n):
    // se vuelven a convertir en saltos de línea reales.
    return process.env.DB_CA_CERT.replace(/\\n/g, '\n');
  }
  if (process.env.DB_CA_PATH) {
    try {
      return fs.readFileSync(process.env.DB_CA_PATH);
    } catch {
      console.warn(`Could not read the CA certificate at ${process.env.DB_CA_PATH}.`);
    }
  }
  return undefined;
};

// Siempre se verifica la identidad del servidor. Las autoridades públicas que trae Node alcanzan para
// TiDB Cloud; el certificado propio sólo hace falta si el proveedor firma con una autoridad privada.
const customCa = useSsl ? loadCaCertificate() : undefined;
const sslOptions = {
  minVersion: 'TLSv1.2',
  rejectUnauthorized: true,
  ...(customCa ? {ca: [...tls.rootCertificates, customCa]} : {})
};

// Una base compartida no se trata como la de desarrollo: ni se altera su esquema al arrancar, ni
// se le crea un admin con la contraseña por defecto.
export const isLocalDatabase = (): boolean => ['localhost', '127.0.0.1', '::1'].includes(process.env.DB_HOST || 'localhost');

export const databaseName = process.env.DB_NAME || 'DSW-hoteleria';

export const connectTo = (database: string): Sequelize =>
  new Sequelize(database, process.env.DB_USER || 'root', process.env.DB_PASSWORD || '', {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
    dialect: 'mysql',
    dialectModule: mysql2,
    logging: false,
    dialectOptions: useSsl ? {ssl: sslOptions} : {},
    // La de MySQL 8. Va explícita porque la de TiDB distingue mayúsculas: "Ana" y "ana" serían
    // dos usuarios distintos, y no se podría entrar con uno habiendo creado el otro.
    define: {charset: 'utf8mb4', collate: 'utf8mb4_0900_ai_ci'}
  });

// `npm run test:db` corre los tests contra un servidor real. Borran todo lo que encuentran, así que
// usan bases aparte, una por proceso de vitest, que no se pueden confundir con la de la app.
const createConnection = (): Sequelize => {
  if (process.env.NODE_ENV !== 'test') return connectTo(databaseName);
  if (process.env.TEST_ON_SERVER === 'true') return connectTo(`hotel_test_${process.env.VITEST_POOL_ID || 1}`);
  return new Sequelize({dialect: 'sqlite', storage: ':memory:', logging: false});
};

export const sequelize = createConnection();
