import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(here, '..', 'src', 'db', 'schema.pg.sql');

const raw = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL;
if (!raw) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}
const url = new URL(raw);
url.search = '';

const client = new pg.Client({
  connectionString: url.toString(),
  ssl: { rejectUnauthorized: false },
});

await client.connect();
try {
  const schema = fs.readFileSync(schemaPath, 'utf8');
  await client.query(schema);
  console.log('Schema applied successfully.');
} finally {
  await client.end();
}
