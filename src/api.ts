import type { ApiError, Book, User } from "./types";
import { supabase } from "./supabase";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const { data: { session }, error: sessionError } = supabase ? await supabase.auth.getSession() : { data: { session: null }, error: null };
  if (sessionError) throw sessionError;
  const response = await fetch(url, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
      ...init?.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error ?? "Something went wrong. Please try again.") as ApiError;
    error.status = response.status;
    throw error;
  }
  return payload as T;
}

export const api = {
  get: <T>(url: string) => request<T>(url),
  post: <T>(url: string, body?: unknown) => request<T>(url, { method: "POST", body: JSON.stringify(body ?? {}) }),
  patch: <T>(url: string, body: unknown) => request<T>(url, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T>(url: string) => request<T>(url, { method: "DELETE" }),
  form: <T>(url: string, body: FormData, method = "POST", onProgress?: (progress: number) => void) =>
    new Promise<T>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, url);
      xhr.withCredentials = true;
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
      };
      xhr.onload = () => {
        let payload: Record<string, unknown> = {};
        try {
          payload = JSON.parse(xhr.responseText) as Record<string, unknown>;
        } catch {
          reject(new Error("The server returned an unreadable response."));
          return;
        }
        if (xhr.status < 200 || xhr.status >= 300) {
          const error = new Error(String(payload.error ?? "Upload failed. Please try again.")) as ApiError;
          error.status = xhr.status;
          reject(error);
          return;
        }
        resolve(payload as T);
      };
      xhr.onerror = () => reject(new Error("The upload could not reach the server. Check your connection and try again."));
      xhr.onabort = () => reject(new Error("The upload was cancelled."));
      xhr.send(body);
    }),
};

export interface UserResponse { user: User | null }
export interface BooksResponse { books: Book[] }
