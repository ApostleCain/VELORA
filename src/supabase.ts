import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && publishableKey && !url.includes("your_project"));
export const supabase = isSupabaseConfigured ? createClient(url, publishableKey) : null;

export function requireSupabase() {
  if (!supabase) throw new Error("Supabase is not configured. Add the project URL and publishable key to the environment.");
  return supabase;
}
