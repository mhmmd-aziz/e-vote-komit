import { createClient } from "@/lib/supabase/server";

export interface AuthenticatedAdmin {
  userId: string;
  email: string;
}

/**
 * Verifies the current request session via getClaims() and confirms membership in admin_users.
 */
export async function requireAdmin(): Promise<AuthenticatedAdmin | null> {
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();

  if (claimsError || !claimsData?.claims?.sub) {
    return null;
  }

  const userId = claimsData.claims.sub;
  const { data: adminRecord, error: adminError } = await supabase
    .from("admin_users")
    .select("user_id, email")
    .eq("user_id", userId)
    .maybeSingle();

  if (adminError || !adminRecord) {
    return null;
  }

  return {
    userId: adminRecord.user_id,
    email: adminRecord.email,
  };
}
