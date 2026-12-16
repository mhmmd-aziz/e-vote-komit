import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export function hasAdminSecretKey(): boolean {
  return Boolean(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

/**
 * Creates a privileged server-only Supabase client (bypasses RLS).
 * Never import this in Client Components.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !secretKey) {
    throw new Error(
      "SUPABASE_SECRET_KEY (atau SUPABASE_SERVICE_ROLE_KEY) belum dikonfigurasi di environment variables."
    );
  }

  return createSupabaseClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
