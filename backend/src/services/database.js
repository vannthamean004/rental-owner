import mysql from 'mysql2/promise';

export function createDatabasePool() {
  return mysql.createPool({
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
    waitForConnections: true,
    connectionLimit: 10
  });
}

export async function checkDatabaseHealth(pool) {
  try {
    await pool.query('SELECT 1');
    return { database: 'ok' };
  } catch (error) {
    const unavailableError = new Error('Database health check failed');
    unavailableError.code = 'DATABASE_UNAVAILABLE';
    unavailableError.cause = error;
    throw unavailableError;
  }
}
