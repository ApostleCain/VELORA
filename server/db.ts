import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool } = pg;
export const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });

export async function initializeDatabase() {
  const schema = await readFile(fileURLToPath(new URL("./schema.sql", import.meta.url)), "utf8");
  await pool.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
  await pool.query(schema);
  const storageSchema = await pool.query<{ storage_schema: string | null }>("SELECT to_regnamespace('storage')::text AS storage_schema");
  if (storageSchema.rows[0]?.storage_schema) {
    const storageSetup = await readFile(fileURLToPath(new URL("./storage-schema.sql", import.meta.url)), "utf8");
    await pool.query(storageSetup);
  }
}
