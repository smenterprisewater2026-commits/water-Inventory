import type { SupabaseClient } from "@supabase/supabase-js";

export interface VerifiedAuthUser {
  id: string;
  email: string | null;
}

/**
 * Resolves the authenticated caller without a mandatory Auth network round trip.
 *
 * Supabase projects signed with asymmetric JWT keys (ES256/RS256) verify tokens
 * locally against a process-wide cached JWKS. `getClaims()` therefore preserves
 * cryptographic verification while removing a cross-region Auth request from
 * every read/write server action. `getUser()` remains the fallback for legacy
 * symmetric-key projects where local verification is unavailable.
 */
export async function getVerifiedUser(
  supabase: SupabaseClient
): Promise<VerifiedAuthUser | null> {
  try {
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims as
      | { sub?: string; email?: string; role?: string }
      | undefined;

    if (!error && claims?.sub) {
      return { id: claims.sub, email: claims.email ?? null };
    }
  } catch {
    // Fall through to network verification below.
  }

  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return null;
    }

    return { id: user.id, email: user.email ?? null };
  } catch {
    return null;
  }
}

/**
 * Convenience variant for server actions that only need the caller's id.
 */
export async function getVerifiedUserId(
  supabase: SupabaseClient
): Promise<string | null> {
  return (await getVerifiedUser(supabase))?.id ?? null;
}
