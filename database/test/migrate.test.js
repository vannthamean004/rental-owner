import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMigrations } from '../src/migrate.js';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const migrationsDirectory = path.resolve(currentDirectory, '../migrations');

function createFakeConnection() {
  const applied = new Set();
  const migrationQueries = [];

  return {
    applied,
    migrationQueries,
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    async query(sql, values = []) {
      if (sql.includes('CREATE TABLE IF NOT EXISTS schema_migrations')) {
        return [{ affectedRows: 0 }];
      }
      if (sql.includes('SELECT version FROM schema_migrations')) {
        return [Array.from(applied, (version) => ({ version }))];
      }
      if (sql.includes('INSERT INTO schema_migrations')) {
        applied.add(values[0]);
        return [{ affectedRows: 1 }];
      }

      migrationQueries.push(sql);
      return [{ affectedRows: 1 }];
    }
  };
}

test('applies each migration once across repeated runs', async () => {
  const connection = createFakeConnection();

  await runMigrations(connection, migrationsDirectory);
  await runMigrations(connection, migrationsDirectory);

  assert.equal(connection.migrationQueries.length, 26);
  assert.deepEqual([...connection.applied], [
    '001_schema_version',
    '002_owners',
    '003_properties',
    '004_buildings',
    '005_units',
    '006_tenants',
    '007_leases',
    '008_telegram_links',
    '009_billing_periods',
    '010_meter_readings',
    '011_invoices',
    '012_payments',
    '013_payment_webhook_events',
    '014_payment_confirmation_audit',
    '015_receipts',
    '016_maintenance_requests',
    '017_notifications',
    '018_aba_payway_qr',
    '019_open_ended_leases',
    '020_payment_qr_delivery',
    '021_chat_messages',
    '022_owner_bank_details',
    '023_owner_signature',
    '024_owner_payment_qr',
    '025_owner_exchange_rate',
    '026_telegram_notification_delivery'
  ]);
});

test('owner bank details migration adds invoice payout fields', async () => {
  const connection = createFakeConnection();
  await runMigrations(connection, migrationsDirectory);

  const migration = connection.migrationQueries.find((sql) =>
    sql.includes('ALTER TABLE owners')
  );
  assert.match(migration, /ADD COLUMN bank_name VARCHAR\(80\) NULL/);
  assert.match(migration, /ADD COLUMN bank_account_name VARCHAR\(120\) NULL/);
  assert.match(migration, /ADD COLUMN bank_account_number VARCHAR\(50\) NULL/);
  assert.match(migration, /bank_currency CHAR\(3\) NOT NULL DEFAULT 'USD'/);
});

test('owner signature migration adds a private invoice signature field', async () => {
  const connection = createFakeConnection();
  await runMigrations(connection, migrationsDirectory);

  assert.match(
    connection.migrationQueries.find((sql) =>
      sql.includes('signature_data_url')
    ),
    /ADD COLUMN signature_data_url TEXT NULL/
  );
});

test('owner payment QR migration adds a private invoice QR field', async () => {
  const connection = createFakeConnection();
  await runMigrations(connection, migrationsDirectory);

  assert.match(
    connection.migrationQueries.find((sql) =>
      sql.includes('payment_qr_data_url')
    ),
    /ADD COLUMN payment_qr_data_url TEXT NULL/
  );
});

test('open-ended lease migration allows a missing lease end date', async () => {
  const connection = createFakeConnection();
  await runMigrations(connection, migrationsDirectory);

  assert.match(
    connection.migrationQueries.find((sql) =>
      sql.includes('ALTER TABLE leases')
    ),
    /ALTER TABLE leases\s+MODIFY COLUMN end_date DATE NULL/
  );
});

test('payment QR delivery migration tracks when a QR was sent', async () => {
  const connection = createFakeConnection();
  await runMigrations(connection, migrationsDirectory);

  const migration = connection.migrationQueries.find((sql) =>
    sql.includes('ADD COLUMN qr_sent_at')
  );
  assert.match(migration, /ALTER TABLE payments\s+ADD COLUMN qr_sent_at TIMESTAMP NULL/);
});

test('chat migration creates tenant-scoped messages with delivery and read state', async () => {
  const connection = createFakeConnection();
  await runMigrations(connection, migrationsDirectory);

  const migration = connection.migrationQueries.find((sql) =>
    sql.includes('CREATE TABLE IF NOT EXISTS chat_messages')
  );
  assert.match(migration, /CREATE TABLE IF NOT EXISTS chat_messages/);
  assert.match(migration, /FOREIGN KEY \(tenant_id\) REFERENCES tenants\(id\)/);
  assert.match(migration, /ENUM\('owner', 'tenant'\)/);
  assert.match(migration, /ENUM\('dashboard', 'mini_app', 'telegram'\)/);
  assert.match(
    migration,
    /ENUM\('not_applicable', 'queued', 'sent', 'failed'\)/
  );
  assert.match(migration, /owner_read_at TIMESTAMP NULL/);
  assert.match(migration, /tenant_read_at TIMESTAMP NULL/);
});

test('ABA QR migration adds invoice currency and payment QR metadata', async () => {
  const connection = createFakeConnection();
  await runMigrations(connection, migrationsDirectory);

  const migration = connection.migrationQueries.find((sql) =>
    sql.includes('ALTER TABLE invoices')
  );
  assert.match(migration, /ALTER TABLE invoices[\s\S]*ADD COLUMN currency CHAR\(3\) NULL/);
  assert.match(migration, /ADD COLUMN qr_image LONGTEXT NULL/);
  assert.match(migration, /ADD COLUMN qr_string TEXT NULL/);
  assert.match(migration, /ADD COLUMN payment_deeplink TEXT NULL/);
  assert.match(migration, /ADD COLUMN qr_expires_at TIMESTAMP NULL/);
});

test('M1 migrations define ownership foreign keys and unit uniqueness', async () => {
  const connection = createFakeConnection();

  await runMigrations(connection, migrationsDirectory);

  const sql = connection.migrationQueries.join('\n');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS owners/);
  assert.match(sql, /FOREIGN KEY \(owner_id\) REFERENCES owners\(id\)/);
  assert.match(sql, /FOREIGN KEY \(property_id\) REFERENCES properties\(id\)/);
  assert.match(sql, /FOREIGN KEY \(building_id\) REFERENCES buildings\(id\)/);
  assert.match(sql, /UNIQUE KEY uq_units_building_unit_number \(building_id, unit_number\)/);
});

test('M2 migrations define tenant and lease relationships', async () => {
  const connection = createFakeConnection();

  await runMigrations(connection, migrationsDirectory);

  const sql = connection.migrationQueries.join('\n');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS tenants/);
  assert.match(sql, /FOREIGN KEY \(owner_id\) REFERENCES owners\(id\)/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS leases/);
  assert.match(sql, /FOREIGN KEY \(tenant_id\) REFERENCES tenants\(id\)/);
  assert.match(sql, /FOREIGN KEY \(unit_id\) REFERENCES units\(id\)/);
  assert.match(sql, /ENUM\('draft', 'active', 'terminated', 'expired'\)/);
});

test('M3 migration defines Telegram link constraints', async () => {
  const connection = createFakeConnection();

  await runMigrations(connection, migrationsDirectory);

  const sql = connection.migrationQueries.join('\n');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS telegram_links/);
  assert.match(sql, /FOREIGN KEY \(tenant_id\) REFERENCES tenants\(id\)/);
  assert.match(sql, /UNIQUE KEY uq_telegram_links_code_hash \(link_code_hash\)/);
  assert.match(sql, /UNIQUE KEY uq_telegram_links_telegram_user_id \(telegram_user_id\)/);
  assert.match(sql, /ENUM\('pending', 'used', 'expired', 'revoked'\)/);
});

test('M4 migrations define billing, meter and invoice relationships', async () => {
  const connection = createFakeConnection();

  await runMigrations(connection, migrationsDirectory);

  const sql = connection.migrationQueries.join('\n');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS billing_periods/);
  assert.match(sql, /FOREIGN KEY \(lease_id\) REFERENCES leases\(id\)/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS meter_readings/);
  assert.match(sql, /ENUM\('water', 'electricity'\)/);
  assert.match(sql, /FOREIGN KEY \(unit_id\) REFERENCES units\(id\)/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS invoices/);
  assert.match(sql, /FOREIGN KEY \(lease_id\) REFERENCES leases\(id\)/);
  assert.match(sql, /FOREIGN KEY \(billing_period_id\) REFERENCES billing_periods\(id\)/);
  assert.match(sql, /UNIQUE KEY uq_invoices_billing_period \(billing_period_id\)/);
});

test('M5 migrations define payment and webhook event relationships', async () => {
  const connection = createFakeConnection();

  await runMigrations(connection, migrationsDirectory);

  const sql = connection.migrationQueries.join('\n');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS payments/);
  assert.match(sql, /FOREIGN KEY \(invoice_id\) REFERENCES invoices\(id\)/);
  assert.match(sql, /UNIQUE KEY uq_payments_provider_reference \(provider, provider_reference\)/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS payment_webhook_events/);
  assert.match(sql, /UNIQUE KEY uq_payment_webhook_events_provider_key \(provider, event_key\)/);
  assert.match(sql, /ENUM\('received', 'processing', 'processed', 'failed'\)/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS payment_confirmation_audit/);
  assert.match(sql, /UNIQUE KEY uq_payment_confirmation_audit_payment \(payment_id\)/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS receipts/);
  assert.match(sql, /UNIQUE KEY uq_receipts_payment \(payment_id\)/);
});

test('M6 migration defines maintenance relationships', async () => {
  const connection = createFakeConnection();
  await runMigrations(connection, migrationsDirectory);
  const sql = connection.migrationQueries.join('\n');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS maintenance_requests/);
  assert.match(sql, /FOREIGN KEY \(tenant_id\) REFERENCES tenants\(id\)/);
  assert.match(sql, /FOREIGN KEY \(unit_id\) REFERENCES units\(id\)/);
  assert.match(sql, /FOREIGN KEY \(assigned_to\) REFERENCES owners\(id\)/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS maintenance_notifications/);
});

test('M7 migration defines notifications table', async () => {
  const connection = createFakeConnection();
  await runMigrations(connection, migrationsDirectory);
  const sql = connection.migrationQueries.join('\n');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS notifications/);
  assert.match(sql, /FOREIGN KEY \(owner_id\) REFERENCES owners\(id\)/);
  assert.match(sql, /ENUM\('queued', 'sent', 'failed'\)/);
});

test('owner exchange-rate migration adds a nullable KHR-per-USD rate', async () => {
  const connection = createFakeConnection();
  await runMigrations(connection, migrationsDirectory);
  const sql = connection.migrationQueries.join('\n');
  assert.match(sql, /ADD COLUMN exchange_rate_khr_per_usd DECIMAL\(12,4\) NULL/);
});

test('Telegram notification migration adds delivery state and deduplication', async () => {
  const connection = createFakeConnection();
  await runMigrations(connection, migrationsDirectory);

  const migration = connection.migrationQueries.find((sql) =>
    sql.includes('ADD COLUMN dedupe_key')
  );
  assert.match(migration, /ENUM\('queued', 'sending', 'sent', 'failed'\)/);
  assert.match(migration, /ADD COLUMN dedupe_key VARCHAR\(191\) NULL/);
  assert.match(migration, /ADD COLUMN failure_reason VARCHAR\(500\) NULL/);
  assert.match(migration, /ADD COLUMN attempts SMALLINT UNSIGNED/);
  assert.match(migration, /UNIQUE KEY uq_notifications_dedupe_key \(dedupe_key\)/);
});
