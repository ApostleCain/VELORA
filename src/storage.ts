import { requireSupabase } from "./supabase";

const bucket = "velora-books";

export async function uploadBookAsset(file: File, userId: string, kind: "cover" | "book", onProgress: (loaded: number) => void) {
  const client = requireSupabase();
  const { data: { session }, error } = await client.auth.getSession();
  if (error) throw error;
  if (!session) throw new Error("Your session has expired. Please sign in again.");
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension) throw new Error("The selected file has no extension.");
  const path = `${userId}/${kind === "cover" ? "covers" : "books"}/${crypto.randomUUID()}.${extension}`;
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const xhr = new XMLHttpRequest();
  xhr.open("POST", `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/${bucket}/${encodedPath}`);
  xhr.setRequestHeader("apikey", import.meta.env.VITE_SUPABASE_ANON_KEY);
  xhr.setRequestHeader("Authorization", `Bearer ${session.access_token}`);
  xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
  xhr.setRequestHeader("x-upsert", "false");
  xhr.upload.onprogress = (event) => {
    if (event.lengthComputable) onProgress(event.loaded);
  };
  await new Promise<void>((resolve, reject) => {
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
        return;
      }
      try {
        const payload = JSON.parse(xhr.responseText) as { message?: string; error?: string };
        reject(new Error(payload.message ?? payload.error ?? "The file could not be uploaded."));
      } catch {
        reject(new Error("Storage returned an unreadable response."));
      }
    };
    xhr.onerror = () => reject(new Error("The upload could not reach Supabase Storage. Check your connection and try again."));
    xhr.onabort = () => reject(new Error("The upload was cancelled."));
    xhr.send(file);
  });
  return path;
}

export async function deleteBookAsset(path: string) {
  const { error } = await requireSupabase().storage.from(bucket).remove([path]);
  if (error) throw error;
}
