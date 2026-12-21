import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { NextFunction, Response } from "express";
import { pool } from "./db.js";
import type { AuthRequest, User } from "./types.js";

const COOKIE_NAME = "velora_session";
const SESSION_DAYS = 30;
const supabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
const authClient = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, { auth: { autoRefreshToken: false, persistSession: false } })
  : null;

export async function getAuthenticatedUserId(req: AuthRequest) {
  const token = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || !authClient) return null;
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user.id;
}

export async function requireSupabaseAuth(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const token = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token || !authClient) {
      res.status(token ? 503 : 401).json({ error: token ? "Supabase authentication is not configured." : "Please sign in to continue." });
      return;
    }
    const { data, error } = await authClient.auth.getUser(token);
    const supabaseUser = data.user;
    const email = supabaseUser?.email?.toLowerCase();
    if (error || !supabaseUser || !email) {
      res.status(401).json({ error: "Your session is invalid or has expired. Please sign in again." });
      return;
    }

    const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map((item) => item.trim().toLowerCase());
    const role = admins.includes(email) ? "admin" : "author";
    const metadataName = [supabaseUser.user_metadata.full_name, supabaseUser.user_metadata.name]
      .find((value): value is string => typeof value === "string" && value.trim().length > 0);
    const name = (metadataName?.trim() || email.split("@")[0]).slice(0, 80);
    const result = await pool.query<User>(
      `INSERT INTO users (id, name, email, role) VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email
       RETURNING id, name, username, email, bio, role, created_at`,
      [supabaseUser.id, name, email, role],
    );
    req.user = result.rows[0];
    next();
  } catch (error) {
    next(error);
  }
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string, res: Response) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await pool.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [
    hashToken(token), userId, expiresAt,
  ]);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    path: "/",
  });
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[COOKIE_NAME] as string | undefined;
    if (!token) {
      res.status(401).json({ error: "Please sign in to continue." });
      return;
    }
    const result = await pool.query<User>(
      `SELECT u.id, u.name, u.username, u.email, u.bio, u.role, u.created_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
      [hashToken(token)],
    );
    if (!result.rows[0]) {
      res.clearCookie(COOKIE_NAME, { path: "/" });
      res.status(401).json({ error: "Your session has expired. Please sign in again." });
      return;
    }
    req.user = result.rows[0];
    next();
  } catch (error) {
    next(error);
  }
}

export { COOKIE_NAME };

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (req.user?.role !== "admin") {
    res.status(403).json({ error: "Administrator access is required." });
    return;
  }
  next();
}

export function publicUser(user: User) {
  return { id: user.id, name: user.name, username: user.username, email: user.email, bio: user.bio, role: user.role, createdAt: user.created_at };
}
