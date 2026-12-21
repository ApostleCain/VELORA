import "dotenv/config";
import path from "node:path";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { mkdir } from "node:fs/promises";
import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import nodemailer from "nodemailer";
import { z } from "zod";
import { COOKIE_NAME, createSession, getAuthenticatedUserId, hashToken, publicUser, requireAdmin, requireAuth, requireSupabaseAuth } from "./auth.js";
import { initializeDatabase, pool } from "./db.js";
import { createFileUrl, removeUpload, saveUpload, uploadDir, verifyUploadedFile } from "./storage.js";
import type { AuthRequest, User } from "./types.js";

const app = express();
const port = Number(process.env.PORT ?? 4000);
const maxBookSize = Number(process.env.MAX_BOOK_SIZE_MB ?? 60) * 1024 * 1024;
const maxCoverSize = Number(process.env.MAX_COVER_SIZE_MB ?? 10) * 1024 * 1024;
const imageMimes = new Set(["image/jpeg", "image/png", "image/webp"]);
const bookMimes = new Set(["application/pdf", "application/epub+zip", "application/epub"]);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Math.max(maxBookSize, maxCoverSize), files: 2 },
});

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

const signupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(128),
});
const loginSchema = z.object({ email: z.string().trim().email(), password: z.string().min(1) });
const signupVerificationSchema = z.object({
  email: z.string().trim().email().max(254),
  code: z.string().regex(/^\d{6}$/, "Enter the six-digit code from your email."),
});
const bookPathsSchema = z.object({
  coverPath: z.string().min(1),
  filePath: z.string().min(1),
});
const optionalBookPathsSchema = z.object({
  coverPath: z.string().min(1).optional(),
  filePath: z.string().min(1).optional(),
});
const bookFieldsSchema = z.object({
  title: z.string().trim().min(1).max(180),
  subtitle: z.string().trim().max(240).optional().default(""),
  authorName: z.string().trim().min(1).max(100),
  authorBio: z.string().trim().max(1200).optional().default(""),
  description: z.string().trim().min(20).max(6000),
  genre: z.string().trim().min(1).max(80),
  language: z.string().trim().min(2).max(60).default("English"),
  tags: z.string().optional().default("[]"),
  status: z.enum(["draft", "published"]).default("draft"),
  allowDownload: z.string().optional().default("true"),
});
const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,24}$/, "Username must be 3–24 characters using letters, numbers, and underscores."),
  bio: z.string().trim().max(1200),
});

function parseTags(raw: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw Object.assign(new Error("Tags must be a valid JSON list."), { status: 400 });
  }
  if (!Array.isArray(parsed) || parsed.length > 12 || parsed.some((tag) => typeof tag !== "string" || tag.length > 32)) {
    throw Object.assign(new Error("Use up to 12 tags, each no longer than 32 characters."), { status: 400 });
  }
  return [...new Set(parsed.map((tag: string) => tag.trim()).filter(Boolean))];
}

function validateUploads(files: { cover?: Express.Multer.File[]; book?: Express.Multer.File[] }, needsNewFiles = false) {
  const cover = files.cover?.[0];
  const book = files.book?.[0];
  if (cover && (!imageMimes.has(cover.mimetype) || cover.size > maxCoverSize)) {
    throw Object.assign(new Error("Cover must be a PNG, JPG, or WebP image within the configured size limit."), { status: 400 });
  }
  if (cover) {
    const bytes = cover.buffer;
    const extension = path.extname(cover.originalname).toLowerCase();
    const matchesType = cover.mimetype === "image/png" && extension === ".png"
      ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : cover.mimetype === "image/jpeg" && [".jpg", ".jpeg"].includes(extension)
        ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : cover.mimetype === "image/webp" && extension === ".webp"
          ? bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"
          : false;
    if (!matchesType) throw Object.assign(new Error("The cover file does not match its image format."), { status: 400 });
  }
  if (book) {
    const extension = path.extname(book.originalname).toLowerCase();
    const validMime = bookMimes.has(book.mimetype);
    if (!validMime || ![".pdf", ".epub"].includes(extension) || book.size > maxBookSize) {
      throw Object.assign(new Error("Book file must be a valid PDF or EPUB within the configured size limit."), { status: 400 });
    }
    const isPdf = extension === ".pdf" && book.buffer.subarray(0, 5).toString("ascii") === "%PDF-";
    const isEpub = extension === ".epub" && book.buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    if (!isPdf && !isEpub) throw Object.assign(new Error("The book file does not match its PDF or EPUB format."), { status: 400 });
  }
  if (needsNewFiles && (!cover || !book)) {
    throw Object.assign(new Error("A cover image and a PDF or EPUB book file are required."), { status: 400 });
  }
  return { cover, book };
}

function parseBookForm(body: Record<string, unknown>) {
  const parsed = bookFieldsSchema.safeParse(body);
  if (!parsed.success) {
    throw Object.assign(new Error(parsed.error.issues[0]?.message ?? "Please check the book details."), { status: 400 });
  }
  return { ...parsed.data, tags: parseTags(parsed.data.tags), allowDownload: parsed.data.allowDownload === "true" };
}

function hasSignupMailConfig() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM && process.env.SMTP_USER && process.env.SMTP_PASSWORD);
}

async function sendSignupVerificationEmail(email: string, name: string, code: string) {
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST!,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: Number(process.env.SMTP_PORT ?? 587) === 465,
    auth: { user: process.env.SMTP_USER!, pass: process.env.SMTP_PASSWORD! },
  });
  await transporter.sendMail({
    from: process.env.SMTP_FROM!,
    to: email,
    subject: "Your VELORA verification code",
    text: `Hello ${name},\n\nYour VELORA sign-up code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
  });
}

function handleUpload() {
  return upload.fields([{ name: "cover", maxCount: 1 }, { name: "book", maxCount: 1 }]);
}

function getFiles(req: Request) {
  return (req.files ?? {}) as { cover?: Express.Multer.File[]; book?: Express.Multer.File[] };
}

async function getSessionUserId(req: Request) {
  return getAuthenticatedUserId(req as AuthRequest);
}

function publicBook(row: Record<string, unknown>) {
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    authorName: row.author_name,
    authorBio: row.author_bio,
    authorId: row.owner_id,
    description: row.description,
    genre: row.genre,
    language: row.language,
    tags: row.tags,
    coverUrl: `/api/books/${row.id}/cover`,
    fileType: row.file_type,
    status: row.status,
    allowDownload: row.allow_download,
    featured: row.featured,
    reads: row.reads_count,
    publishedAt: row.published_at,
    createdAt: row.created_at,
  };
}

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.get("/api/config", (_req, res) => res.json({
  maxBookSizeMb: maxBookSize / (1024 * 1024),
  maxCoverSizeMb: maxCoverSize / (1024 * 1024),
}));

const retiredAuthEndpoint = (_req: Request, res: Response) =>
  res.status(410).json({ error: "Authentication is now managed by Supabase. Please update the app before using this endpoint." });
app.post([
  "/api/auth/signup",
  "/api/auth/verify-signup",
  "/api/auth/resend-signup-code",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
], retiredAuthEndpoint);

app.post("/api/auth/signup", async (req, res, next) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Please check your details." });
    if (!hasSignupMailConfig()) {
      return res.status(503).json({ error: "Email verification is not configured. Please contact the site administrator." });
    }
    const { name, email, password } = parsed.data;
    const normalizedEmail = email.toLowerCase();
    const existingUser = await pool.query("SELECT 1 FROM users WHERE email = $1", [normalizedEmail]);
    if (existingUser.rowCount) return res.status(409).json({ error: "An account with that email already exists." });

    const pending = await pool.query<{ expires_at: Date }>(
      "SELECT expires_at FROM pending_signups WHERE email = $1",
      [normalizedEmail],
    );
    if (pending.rows[0] && pending.rows[0].expires_at > new Date()) {
      return res.status(202).json({ verificationRequired: true, alreadyPending: true });
    }
    if (pending.rows[0]) await pool.query("DELETE FROM pending_signups WHERE email = $1", [normalizedEmail]);

    const passwordHash = await bcrypt.hash(password, 12);
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const codeHash = await bcrypt.hash(code, 10);
    await pool.query(
      `INSERT INTO pending_signups (email, name, password_hash, verification_code_hash, expires_at)
       VALUES ($1, $2, $3, $4, NOW() + INTERVAL '10 minutes')`,
      [normalizedEmail, name, passwordHash, codeHash],
    );
    try {
      await sendSignupVerificationEmail(normalizedEmail, name, code);
    } catch (mailError) {
      await pool.query("DELETE FROM pending_signups WHERE email = $1 AND verification_code_hash = $2", [normalizedEmail, codeHash]);
      console.error("Could not send sign-up verification email:", mailError);
      return res.status(503).json({ error: "We couldn't send the verification email. Check the email settings and try again." });
    }
    res.status(202).json({ verificationRequired: true, alreadyPending: false });
  } catch (error) {
    if ((error as { code?: string }).code === "23505") return res.status(409).json({ error: "An account with that email already exists." });
    next(error);
  }
});

app.post("/api/auth/verify-signup", async (req, res, next) => {
  const parsed = signupVerificationSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Enter a valid verification code." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const pendingResult = await client.query<{
      email: string;
      name: string;
      password_hash: string;
      verification_code_hash: string;
      attempts: number;
      expires_at: Date;
    }>("SELECT * FROM pending_signups WHERE email = $1 FOR UPDATE", [parsed.data.email.toLowerCase()]);
    const pending = pendingResult.rows[0];
    if (!pending) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "No active sign-up was found for this email. Please start again." });
    }
    if (pending.expires_at <= new Date()) {
      await client.query("DELETE FROM pending_signups WHERE email = $1", [pending.email]);
      await client.query("COMMIT");
      return res.status(410).json({ error: "That code has expired. Please start signing up again." });
    }
    if (pending.attempts >= 5) {
      await client.query("ROLLBACK");
      return res.status(429).json({ error: "Too many incorrect codes. Wait for the code to expire before trying again." });
    }

    const codeMatches = await bcrypt.compare(parsed.data.code, pending.verification_code_hash);
    if (!codeMatches) {
      if (pending.attempts >= 4) {
        await client.query("UPDATE pending_signups SET attempts = 5, resend_count = 3 WHERE email = $1", [pending.email]);
        await client.query("COMMIT");
        return res.status(429).json({ error: "Too many incorrect codes. Wait for the code to expire before trying again." });
      }
      await client.query("UPDATE pending_signups SET attempts = attempts + 1 WHERE email = $1", [pending.email]);
      await client.query("COMMIT");
      return res.status(400).json({ error: "That code is incorrect. Check your email and try again." });
    }

    const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map((item) => item.trim().toLowerCase());
    const role = admins.includes(pending.email) ? "admin" : "author";
    const result = await client.query<User>(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, bio, role, created_at`,
      [pending.name, pending.email, pending.password_hash, role],
    );
    await client.query("DELETE FROM pending_signups WHERE email = $1", [pending.email]);
    await client.query("COMMIT");
    await createSession(result.rows[0].id, res);
    res.status(201).json({ user: publicUser(result.rows[0]) });
  } catch (error) {
    await client.query("ROLLBACK");
    next(error);
  } finally {
    client.release();
  }
});

app.post("/api/auth/resend-signup-code", async (req, res, next) => {
  const email = z.string().trim().email().max(254).safeParse(req.body?.email);
  if (!email.success) return res.status(400).json({ error: "Enter a valid email address." });
  if (!hasSignupMailConfig()) {
    return res.status(503).json({ error: "Email verification is not configured. Please contact the site administrator." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const pendingResult = await client.query<{
      email: string;
      name: string;
      attempts: number;
      resend_count: number;
      expires_at: Date;
      last_sent_at: Date;
    }>("SELECT email, name, attempts, resend_count, expires_at, last_sent_at FROM pending_signups WHERE email = $1 FOR UPDATE", [email.data.toLowerCase()]);
    const pending = pendingResult.rows[0];
    if (!pending) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "No pending sign-up was found. Please start again." });
    }
    if (pending.expires_at <= new Date()) {
      await client.query("DELETE FROM pending_signups WHERE email = $1", [pending.email]);
      await client.query("COMMIT");
      return res.status(410).json({ error: "That sign-up has expired. Please start again." });
    }
    if (pending.attempts >= 5) {
      await client.query("ROLLBACK");
      return res.status(429).json({ error: "Too many incorrect codes. Wait for the code to expire before trying again." });
    }
    const waitMs = 60_000 - (Date.now() - pending.last_sent_at.getTime());
    if (waitMs > 0) {
      await client.query("ROLLBACK");
      return res.status(429).json({ error: `Please wait ${Math.ceil(waitMs / 1000)} seconds before requesting another code.` });
    }
    if (pending.resend_count >= 3) {
      await client.query("ROLLBACK");
      return res.status(429).json({ error: "You’ve reached the code resend limit. Please start signing up again." });
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const codeHash = await bcrypt.hash(code, 10);
    await client.query(
      `UPDATE pending_signups SET verification_code_hash = $1, resend_count = resend_count + 1,
       expires_at = NOW() + INTERVAL '10 minutes', last_sent_at = NOW() WHERE email = $2`,
      [codeHash, pending.email],
    );
    try {
      await sendSignupVerificationEmail(pending.email, pending.name, code);
    } catch (mailError) {
      await client.query("ROLLBACK");
      console.error("Could not resend sign-up verification email:", mailError);
      return res.status(503).json({ error: "We couldn't send the verification email. Please try again later." });
    }
    await client.query("COMMIT");
    res.json({ sent: true });
  } catch (error) {
    await client.query("ROLLBACK");
    next(error);
  } finally {
    client.release();
  }
});

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Enter a valid email and password." });
    const result = await pool.query<User & { password_hash: string }>(
      "SELECT id, name, email, bio, role, created_at, password_hash FROM users WHERE email = $1",
      [parsed.data.email.toLowerCase()],
    );
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(parsed.data.password, user.password_hash))) {
      return res.status(401).json({ error: "Email or password is incorrect." });
    }
    await createSession(user.id, res);
    res.json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/logout", async (req, res, next) => {
  try {
    const token = req.cookies?.[COOKIE_NAME] as string | undefined;
    if (token) await pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
    res.clearCookie(COOKIE_NAME, { path: "/" });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

app.get("/api/auth/me", requireSupabaseAuth, (req: AuthRequest, res) =>
  res.json({ user: publicUser(req.user!) }));

app.patch("/api/auth/profile", requireSupabaseAuth, async (req: AuthRequest, res, next) => {
  try {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Please check your profile." });
    const result = await pool.query<User>(
      "UPDATE users SET name = $1, username = $2, bio = $3 WHERE id = $4 RETURNING id, name, username, email, bio, role, created_at",
      [parsed.data.name, parsed.data.username, parsed.data.bio, req.user!.id],
    );
    res.json({ user: publicUser(result.rows[0]) });
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      res.status(409).json({ error: "That username is already taken. Please choose another one." });
      return;
    }
    next(error);
  }
});

app.post("/api/auth/forgot-password", async (req, res, next) => {
  try {
    const email = z.string().email().safeParse(req.body?.email);
    if (!email.success) return res.status(400).json({ error: "Enter a valid email address." });
    const smtpEnabled = Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
    if (!smtpEnabled && process.env.NODE_ENV === "production") {
      return res.status(503).json({ error: "Password reset email is not configured. Please contact the site administrator." });
    }
    const result = await pool.query<{ id: string; email: string; name: string }>(
      "SELECT id, email, name FROM users WHERE email = $1",
      [email.data.toLowerCase()],
    );
    let resetUrl: string | undefined;
    if (result.rows[0]) {
      const token = randomBytes(32).toString("base64url");
      await pool.query("DELETE FROM password_resets WHERE user_id = $1", [result.rows[0].id]);
      await pool.query(
        "INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '1 hour')",
        [hashToken(token), result.rows[0].id],
      );
      resetUrl = `${process.env.APP_URL ?? "http://localhost:5173"}/reset-password?token=${encodeURIComponent(token)}`;
      if (smtpEnabled) {
        const transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT ?? 587),
          secure: Number(process.env.SMTP_PORT ?? 587) === 465,
          auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
        });
        await transporter.sendMail({
          from: process.env.SMTP_FROM,
          to: result.rows[0].email,
          subject: "Reset your VELORA password",
          text: `Hello ${result.rows[0].name}, reset your password using this link (valid for one hour): ${resetUrl}`,
        });
      }
    }
    res.json({
      message: "If an account exists for that email, password reset instructions will be sent.",
      ...(process.env.NODE_ENV !== "production" && resetUrl ? { resetUrl } : {}),
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/reset-password", async (req, res, next) => {
  try {
    const schema = z.object({ token: z.string().min(20), password: z.string().min(10).max(128) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Use a reset link and a password of at least 10 characters." });
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const result = await pool.query(
      `UPDATE users SET password_hash = $1 WHERE id = (
         SELECT user_id FROM password_resets WHERE token_hash = $2 AND expires_at > NOW()
       ) RETURNING id`,
      [passwordHash, hashToken(parsed.data.token)],
    );
    if (!result.rowCount) return res.status(400).json({ error: "This password reset link is invalid or has expired." });
    await pool.query("DELETE FROM password_resets WHERE token_hash = $1", [hashToken(parsed.data.token)]);
    await pool.query("DELETE FROM sessions WHERE user_id = $1", [result.rows[0].id]);
    res.json({ message: "Your password has been updated. You can now sign in." });
  } catch (error) {
    next(error);
  }
});

app.get("/api/genres", async (_req, res, next) => {
  try {
    const result = await pool.query("SELECT name FROM genres ORDER BY name");
    res.json({ genres: result.rows.map((row) => row.name) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/books", async (req, res, next) => {
  try {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const genre = typeof req.query.genre === "string" ? req.query.genre : "";
    const sort = req.query.sort === "popular"
      ? "b.reads_count DESC, b.published_at DESC"
      : req.query.sort === "featured"
        ? "b.featured DESC, b.published_at DESC"
        : "b.published_at DESC";
    const result = await pool.query(
      `SELECT b.* FROM books b
       WHERE b.status = 'published'
         AND ($1 = '' OR to_tsvector('simple', b.title || ' ' || b.author_name || ' ' || b.description) @@ plainto_tsquery('simple', $1))
         AND ($2 = '' OR b.genre = $2)
       ORDER BY ${sort}
       LIMIT 100`,
      [search, genre],
    );
    res.json({ books: result.rows.map(publicBook) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/books/:id", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT b.*, u.name AS profile_name, u.bio AS profile_bio FROM books b
       JOIN users u ON u.id = b.owner_id WHERE b.id = $1 AND b.status = 'published'`,
      [req.params.id],
    );
    if (!result.rows[0]) return res.status(404).json({ error: "This book could not be found." });
    const book = result.rows[0];
    const related = await pool.query(
      "SELECT * FROM books WHERE status = 'published' AND genre = $1 AND id <> $2 ORDER BY featured DESC, reads_count DESC LIMIT 4",
      [book.genre, book.id],
    );
    res.json({ book: { ...publicBook(book), profileName: book.profile_name, profileBio: book.profile_bio }, related: related.rows.map(publicBook) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/books/:id/cover", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT b.cover_path, b.status, b.owner_id FROM books b WHERE b.id = $1`,
      [req.params.id],
    );
    const book = result.rows[0];
    if (!book) return res.sendStatus(404);
    if (book.status !== "published") {
      const sessionUserId = await getSessionUserId(req);
      if (sessionUserId !== book.owner_id) return res.sendStatus(404);
    }
    res.redirect(302, await createFileUrl(book.cover_path, 3600));
  } catch (error) {
    next(error);
  }
});

app.get(["/api/books/:id/file", "/api/books/:id/file/:filename"], async (req, res, next) => {
  try {
    const sessionUserId = await getSessionUserId(req);
    const result = await pool.query(
      "SELECT file_path, file_type, title, status, owner_id, allow_download FROM books WHERE id = $1",
      [req.params.id],
    );
    const book = result.rows[0];
    if (!book || (book.status !== "published" && sessionUserId !== book.owner_id)) {
      return res.sendStatus(404);
    }
    const download = req.query.download === "1";
    if (download && book.status === "published" && !book.allow_download) return res.status(403).json({ error: "Downloads are disabled for this book." });
    if (book.status === "published") await pool.query("UPDATE books SET reads_count = reads_count + 1 WHERE id = $1", [req.params.id]);
    const filename = `${String(book.title).replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 100)}.${book.file_type}`;
    res.redirect(302, await createFileUrl(book.file_path, 300, download ? filename : undefined));
  } catch (error) {
    next(error);
  }
});

app.get("/api/my/books", requireSupabaseAuth, async (req: AuthRequest, res, next) => {
  try {
    const result = await pool.query("SELECT * FROM books WHERE owner_id = $1 ORDER BY updated_at DESC", [req.user!.id]);
    res.json({ books: result.rows.map(publicBook) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/books", requireSupabaseAuth, async (req: AuthRequest, res, next) => {
  let uploadedCover: string | undefined;
  let uploadedBook: string | undefined;
  try {
    const fields = parseBookForm(req.body);
    const paths = bookPathsSchema.safeParse(req.body);
    if (!paths.success) throw Object.assign(new Error("Upload a cover image and a PDF or EPUB book file."), { status: 400 });
    const existingGenre = await pool.query("SELECT 1 FROM genres WHERE name = $1", [fields.genre]);
    if (!existingGenre.rowCount) throw Object.assign(new Error("Choose a genre from the available list."), { status: 400 });

    const [cover, book] = await Promise.all([
      verifyUploadedFile(paths.data.coverPath, req.user!.id, "cover", maxCoverSize),
      verifyUploadedFile(paths.data.filePath, req.user!.id, "book", maxBookSize),
    ]);
    uploadedCover = cover.path;
    uploadedBook = book.path;
    const result = await pool.query(
      `INSERT INTO books (owner_id, title, subtitle, author_name, author_bio, description, genre, language, tags, cover_path, file_path, file_type, status, allow_download, published_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,CASE WHEN $13 = 'published' THEN NOW() ELSE NULL END)
       RETURNING *`,
      [req.user!.id, fields.title, fields.subtitle, fields.authorName, fields.authorBio, fields.description, fields.genre, fields.language, fields.tags, cover.path, book.path, book.extension, fields.status, fields.allowDownload],
    );
    res.status(201).json({ book: publicBook(result.rows[0]) });
  } catch (error) {
    await Promise.all([removeUpload(uploadedCover), removeUpload(uploadedBook)]);
    next(error);
  }
});

app.patch("/api/books/:id", requireSupabaseAuth, async (req: AuthRequest, res, next) => {
  let newCover: string | undefined;
  let newBook: string | undefined;
  try {
    const fields = parseBookForm(req.body);
    const paths = optionalBookPathsSchema.safeParse(req.body);
    if (!paths.success) throw Object.assign(new Error("The uploaded file path is invalid."), { status: 400 });
    const current = await pool.query("SELECT * FROM books WHERE id = $1 AND owner_id = $2", [req.params.id, req.user!.id]);
    if (!current.rows[0]) throw Object.assign(new Error("This book could not be found in your library."), { status: 404 });
    const prior = current.rows[0];
    const existingGenre = await pool.query("SELECT 1 FROM genres WHERE name = $1", [fields.genre]);
    if (!existingGenre.rowCount) throw Object.assign(new Error("Choose a genre from the available list."), { status: 400 });

    const coverPath = paths.data.coverPath ?? prior.cover_path;
    const filePath = paths.data.filePath ?? prior.file_path;
    const [cover, book] = await Promise.all([
      coverPath !== prior.cover_path ? verifyUploadedFile(coverPath, req.user!.id, "cover", maxCoverSize) : null,
      filePath !== prior.file_path ? verifyUploadedFile(filePath, req.user!.id, "book", maxBookSize) : null,
    ]);
    newCover = cover?.path;
    newBook = book?.path;
    const result = await pool.query(
      `UPDATE books SET title=$1, subtitle=$2, author_name=$3, author_bio=$4, description=$5, genre=$6,
       language=$7, tags=$8, cover_path=$9, file_path=$10, file_type=$11, status=$12, allow_download=$13,
       published_at=CASE WHEN $12='published' THEN COALESCE(published_at, NOW()) ELSE NULL END, updated_at=NOW()
       WHERE id=$14 AND owner_id=$15 RETURNING *`,
      [fields.title, fields.subtitle, fields.authorName, fields.authorBio, fields.description, fields.genre, fields.language, fields.tags, cover?.path ?? prior.cover_path, book?.path ?? prior.file_path, book?.extension ?? prior.file_type, fields.status, fields.allowDownload, req.params.id, req.user!.id],
    );
    if (newCover) await removeUpload(prior.cover_path);
    if (newBook) await removeUpload(prior.file_path);
    res.json({ book: publicBook(result.rows[0]) });
  } catch (error) {
    await Promise.all([removeUpload(newCover), removeUpload(newBook)]);
    next(error);
  }
});

app.post("/api/books", requireSupabaseAuth, handleUpload(), async (req: AuthRequest, res, next) => {
  const files = getFiles(req);
  let coverPath: string | undefined;
  let bookPath: string | undefined;
  try {
    const fields = parseBookForm(req.body);
    const { cover, book } = validateUploads(files, true);
    const existingGenre = await pool.query("SELECT 1 FROM genres WHERE name = $1", [fields.genre]);
    if (!existingGenre.rowCount) return res.status(400).json({ error: "Choose a genre from the available list." });
    coverPath = await saveUpload(cover!);
    bookPath = await saveUpload(book!);
    const fileType = path.extname(book!.originalname).slice(1).toLowerCase();
    const result = await pool.query(
      `INSERT INTO books (owner_id, title, subtitle, author_name, author_bio, description, genre, language, tags, cover_path, file_path, file_type, status, allow_download, published_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,CASE WHEN $13 = 'published' THEN NOW() ELSE NULL END)
       RETURNING *`,
      [req.user!.id, fields.title, fields.subtitle, fields.authorName, fields.authorBio, fields.description, fields.genre, fields.language, fields.tags, coverPath, bookPath, fileType, fields.status, fields.allowDownload],
    );
    res.status(201).json({ book: publicBook(result.rows[0]) });
  } catch (error) {
    await Promise.all([removeUpload(coverPath), removeUpload(bookPath)]);
    next(error);
  }
});

app.patch("/api/books/:id", requireSupabaseAuth, handleUpload(), async (req: AuthRequest, res, next) => {
  const files = getFiles(req);
  let newCover: string | undefined;
  let newBook: string | undefined;
  try {
    const fields = parseBookForm(req.body);
    const { cover, book } = validateUploads(files);
    const current = await pool.query("SELECT * FROM books WHERE id = $1 AND owner_id = $2", [req.params.id, req.user!.id]);
    if (!current.rows[0]) return res.status(404).json({ error: "This book could not be found in your library." });
    const existingGenre = await pool.query("SELECT 1 FROM genres WHERE name = $1", [fields.genre]);
    if (!existingGenre.rowCount) return res.status(400).json({ error: "Choose a genre from the available list." });
    if (cover) newCover = await saveUpload(cover);
    if (book) newBook = await saveUpload(book);
    const prior = current.rows[0];
    const fileType = newBook ? path.extname(files.book![0].originalname).slice(1).toLowerCase() : prior.file_type;
    const result = await pool.query(
      `UPDATE books SET title=$1, subtitle=$2, author_name=$3, author_bio=$4, description=$5, genre=$6,
       language=$7, tags=$8, cover_path=$9, file_path=$10, file_type=$11, status=$12, allow_download=$13,
       published_at=CASE WHEN $12='published' THEN COALESCE(published_at, NOW()) ELSE NULL END, updated_at=NOW()
       WHERE id=$14 AND owner_id=$15 RETURNING *`,
      [fields.title, fields.subtitle, fields.authorName, fields.authorBio, fields.description, fields.genre, fields.language, fields.tags, newCover ?? prior.cover_path, newBook ?? prior.file_path, fileType, fields.status, fields.allowDownload, req.params.id, req.user!.id],
    );
    if (newCover) await removeUpload(prior.cover_path);
    if (newBook) await removeUpload(prior.file_path);
    res.json({ book: publicBook(result.rows[0]) });
  } catch (error) {
    await Promise.all([removeUpload(newCover), removeUpload(newBook)]);
    next(error);
  }
});

app.delete("/api/books/:id", requireSupabaseAuth, async (req: AuthRequest, res, next) => {
  try {
    const result = await pool.query(
      "DELETE FROM books WHERE id = $1 AND owner_id = $2 RETURNING cover_path, file_path",
      [req.params.id, req.user!.id],
    );
    if (!result.rows[0]) return res.status(404).json({ error: "This book could not be found in your library." });
    await Promise.all([removeUpload(result.rows[0].cover_path), removeUpload(result.rows[0].file_path)]);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/overview", requireSupabaseAuth, requireAdmin, async (_req, res, next) => {
  try {
    const [users, books, reads, drafts] = await Promise.all([
      pool.query("SELECT COUNT(*)::int AS count FROM users"),
      pool.query("SELECT COUNT(*)::int AS count FROM books WHERE status='published'"),
      pool.query("SELECT COALESCE(SUM(reads_count),0)::int AS count FROM books"),
      pool.query("SELECT COUNT(*)::int AS count FROM books WHERE status='draft'"),
    ]);
    res.json({ users: users.rows[0].count, books: books.rows[0].count, reads: reads.rows[0].count, drafts: drafts.rows[0].count });
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/users", requireSupabaseAuth, requireAdmin, async (_req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.created_at, COUNT(b.id)::int AS book_count
       FROM users u LEFT JOIN books b ON b.owner_id=u.id GROUP BY u.id ORDER BY u.created_at DESC`,
    );
    res.json({ users: result.rows });
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/books", requireSupabaseAuth, requireAdmin, async (_req, res, next) => {
  try {
    const result = await pool.query("SELECT b.*, u.name AS profile_name FROM books b JOIN users u ON u.id=b.owner_id WHERE b.status='published' ORDER BY b.created_at DESC");
    res.json({ books: result.rows.map((row) => ({ ...publicBook(row), profileName: row.profile_name })) });
  } catch (error) {
    next(error);
  }
});

app.patch("/api/admin/books/:id/feature", requireSupabaseAuth, requireAdmin, async (req, res, next) => {
  try {
    const featured = z.boolean().safeParse(req.body?.featured);
    if (!featured.success) return res.status(400).json({ error: "Choose whether this book should be featured." });
    const result = await pool.query("UPDATE books SET featured=$1 WHERE id=$2 RETURNING id", [featured.data, req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: "This book could not be found." });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/admin/books/:id", requireSupabaseAuth, requireAdmin, async (req, res, next) => {
  try {
    const result = await pool.query("DELETE FROM books WHERE id=$1 RETURNING cover_path, file_path", [req.params.id]);
    if (!result.rows[0]) return res.status(404).json({ error: "This book could not be found." });
    await Promise.all([removeUpload(result.rows[0].cover_path), removeUpload(result.rows[0].file_path)]);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

app.post("/api/admin/genres", requireSupabaseAuth, requireAdmin, async (req, res, next) => {
  try {
    const name = z.string().trim().min(2).max(80).safeParse(req.body?.name);
    if (!name.success) return res.status(400).json({ error: "Genre names must be between 2 and 80 characters." });
    const result = await pool.query("INSERT INTO genres (name) VALUES ($1) RETURNING name", [name.data]);
    res.status(201).json({ genre: result.rows[0].name });
  } catch (error) {
    if ((error as { code?: string }).code === "23505") return res.status(409).json({ error: "That genre already exists." });
    next(error);
  }
});

app.delete("/api/admin/genres/:name", requireSupabaseAuth, requireAdmin, async (req, res, next) => {
  try {
    const result = await pool.query("DELETE FROM genres WHERE name=$1 AND NOT EXISTS (SELECT 1 FROM books WHERE genre=$1) RETURNING name", [req.params.name]);
    if (!result.rowCount) return res.status(409).json({ error: "This genre is in use, or it could not be found." });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof multer.MulterError) {
    res.status(400).json({ error: error.code === "LIMIT_FILE_SIZE" ? "One of your files exceeds the configured size limit." : error.message });
    return;
  }
  const status = (error as { status?: number }).status ?? 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? "Something went wrong. Please try again." : (error as Error).message });
});

export default app;
