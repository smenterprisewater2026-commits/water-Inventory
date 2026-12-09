import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { createClient } from "@/lib/supabase/client";

const SIGN_OUT_TIMEOUT_MS = 800;

function clearApplicationCaches(): void {
  if (typeof window === "undefined") return;

  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith("aquatrack_") || key.startsWith("sb-"))
      .forEach((key) => localStorage.removeItem(key));
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith("aquatrack_") || key.startsWith("sb-"))
      .forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Storage access can fail in restrictive/private browser contexts.
  }
}

export async function signOutAndReplaceLogin(router: AppRouterInstance): Promise<void> {
  clearApplicationCaches();

  try {
    await Promise.race([
      createClient().auth.signOut({ scope: "local" }),
      new Promise((resolve) => window.setTimeout(resolve, SIGN_OUT_TIMEOUT_MS)),
    ]);
  } catch {
    // Continue to login immediately even if Supabase is unreachable.
  } finally {
    clearApplicationCaches();
    router.replace("/login");
    router.refresh();
  }
}
