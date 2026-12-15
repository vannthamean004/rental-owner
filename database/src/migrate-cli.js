import 'dotenv/config';
import mysql from 'mysql2/promise';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMigrations } from './migrate.js';

const connection = await mysql.createConnection({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: process.env.DB_SSL === 'true'
    ? {
        rejectUnauthorized: false,
        allowPublicKeyRetrieval: true
      }
    : undefined,
  multipleStatements: true
});

try {
  const currentDirectory =
    path.dirname(fileURLToPath(import.meta.url));
  const migrationsDirectory =
    path.resolve(currentDirectory, '../migrations');
  const result =
    await runMigrations(connection, migrationsDirectory);
  console.log(JSON.stringify({
    level: 'info',
    message: 'Database migrations complete',
    applied: result.applied,
    timestamp: new Date().toISOString()
  }));
} finally {
  await connection.end();
}
