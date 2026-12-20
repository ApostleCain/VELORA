import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Express } from "express";
import { createClient } from "@supabase/supabase-js";

const bucket = "velora-books";
export const uploadDir = path.resolve(process.env.UPLOAD_DIR ?? "./data/uploads");
const supabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const storageAdmin = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
  : null;

function getStorageAdmin() {
  if (!storageAdmin) throw new Error("Supabase Storage is not configured on the server.");
  return storageAdmin.storage.from(bucket);
}

export async function verifyUploadedFile(path: string, userId: string, kind: "cover" | "book", maxSize: number) {
  const parts = path.split("/");
  const expectedFolder = kind === "cover" ? "covers" : "books";
  if (parts.length !== 3 || parts[0] !== userId || parts[1] !== expectedFolder || !/^[a-zA-Z0-9-]+\.[a-zA-Z0-9]+$/.test(parts[2])) {
    throw Object.assign(new Error(`Choose a valid ${kind === "cover" ? "cover image" : "book file"} that you uploaded.`), { status: 400 });
  }

  const storage = getStorageAdmin();
  const { data, error } = await storage.list(`${userId}/${expectedFolder}`, { search: parts[2], limit: 10 });
  if (error) throw error;
  const object = data.find((item) => item.name === parts[2]);
  if (!object) throw Object.assign(new Error(`The uploaded ${kind === "cover" ? "cover" : "book file"} could not be found.`), { status: 400 });

  const size = Number(object.metadata?.size);
  const mimeType = object.metadata?.mimetype;
  const extension = parts[2].split(".").pop()?.toLowerCase();
  const allowedTypes = kind === "cover"
    ? new Map([["jpg", ["image/jpeg"]], ["jpeg", ["image/jpeg"]], ["png", ["image/png"]], ["webp", ["image/webp"]]])
    : new Map([["pdf", ["application/pdf"]], ["epub", ["application/epub+zip", "application/epub"]]]);
  const acceptedTypes = allowedTypes.get(extension ?? "");
  if (!Number.isFinite(size) || size <= 0 || size > maxSize || !mimeType || !acceptedTypes?.includes(mimeType)) {
    throw Object.assign(new Error(`The uploaded ${kind === "cover" ? "cover image" : "book file"} has an invalid type or exceeds its size limit.`), { status: 400 });
  }
  return { path, extension: extension! };
}

export async function saveUpload(file: Express.Multer.File) {
  await mkdir(uploadDir, { recursive: true });
  const extension = path.extname(file.originalname).toLowerCase();
  const name = `${randomUUID()}${extension}`;
  await writeFile(path.join(uploadDir, name), file.buffer, { flag: "wx" });
  return name;
}

export async function createFileUrl(path: string, expiresIn: number, download?: string | boolean) {
  const { data, error } = await getStorageAdmin().createSignedUrl(path, expiresIn, download === undefined ? undefined : { download });
  if (error) throw error;
  return data.signedUrl;
}

export async function removeUpload(path?: string | null) {
  if (!path) return;
  const { error } = await getStorageAdmin().remove([path]);
  if (error) throw error;
}
