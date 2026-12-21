
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool } = pg;

const dbUrl = process.env.DATABASE_URL;

if (!dbUrl) {
  throw new Error("VELORA: DATABASE_URL is missing!");
}

const parsedDbUrl = new URL(dbUrl);
console.info("VELORA deployment environment:", process.env.VERCEL_ENV);

console.info("VELORA database configuration:", {
  username: parsedDbUrl.username,
  hostname: parsedDbUrl.hostname,
  port: parsedDbUrl.port,
  database: parsedDbUrl.pathname,
});

export const pool = new Pool({
  connectionString: dbUrl,
  max: 2,
});

export async function initializeDatabase() {
  console.log("VELORA: Testing database connection...");

  try {
    const result = await pool.query("SELECT NOW() AS database_time");
    console.log("VELORA: Database connection successful:", result.rows[0]);
  } catch (error) {
    console.error("VELORA: Database connection test failed:", error);
    throw error;
  }

  const schema = await readFile(
    fileURLToPath(new URL("./schema.sql", import.meta.url)),
    "utf8"
  );

  await pool.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
  await pool.query(schema);

  const storageSchema = await pool.query<{ storage_schema: string | null }>(
    "SELECT to_regnamespace('storage')::text AS storage_schema"
  );

  if (storageSchema.rows[0]?.storage_schema) {
    const storageSetup = await readFile(
      fileURLToPath(new URL("./storage-schema.sql", import.meta.url)),
      "utf8"
    );

    await pool.query(storageSetup);
  }
}
