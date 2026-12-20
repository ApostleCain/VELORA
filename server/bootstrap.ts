import { initializeDatabase, pool } from "./db.js";

let ready: Promise<void> | undefined;

export function ensureAppReady() {
  ready ??= (async () => {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
    await initializeDatabase();
    const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
    if (admins.length) {
      await pool.query("UPDATE users SET role='admin' WHERE email = ANY($1::text[])", [admins]);
    }
  })();
  return ready;
}
