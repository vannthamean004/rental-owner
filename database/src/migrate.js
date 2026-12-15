import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const schemaMigrationsSql = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(255) NOT NULL PRIMARY KEY,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`;

export async function runMigrations(connection, migrationsDirectory) {
  await connection.query(schemaMigrationsSql);
  const [rows] = await connection.query('SELECT version FROM schema_migrations');
  const appliedVersions = new Set(rows.map((row) => row.version));
  const files = (await readdir(migrationsDirectory))
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const version = path.basename(file, '.sql');
    if (appliedVersions.has(version)) {
      continue;
    }

    const sql = await readFile(path.join(migrationsDirectory, file), 'utf8');
    await connection.beginTransaction();
    try {
      await connection.query(sql);
      await connection.query(
        'INSERT INTO schema_migrations (version) VALUES (?)',
        [version]
      );
      await connection.commit();
      appliedVersions.add(version);
    } catch (error) {
      await connection.rollback();
      throw error;
    }
  }

  return { applied: [...appliedVersions] };
}
