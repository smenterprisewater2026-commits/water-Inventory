import { createBrowserClient } from "@supabase/ssr";
import { getPublicEnv } from "./env";

let browserClient: ReturnType<typeof createBrowserClient> | undefined;

/**
 * Creates a browser-safe Supabase client using public publishable credentials.
 * This client runs strictly in the browser and respects Row-Level Security (RLS).
 * Memoized as a singleton to avoid redundant connections and auth state listeners.
 */
export function createClient() {
  if (browserClient) return browserClient;

  const env = getPublicEnv();

  browserClient = createBrowserClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      global: {
        fetch: (input: RequestInfo | URL, init?: RequestInit) => {
          const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
          // Never aggressively abort auth token refresh calls on slow mobile networks;
          // aborting mid-refresh can leave Supabase's internal session lock stalled.
          if (urlStr.includes("/auth/v1/")) {
            return fetch(input, init);
          }

          const controller = new AbortController();
          const timeoutId = window.setTimeout(() => controller.abort(), 25_000);
          const onCallerAbort = () => controller.abort();

          init?.signal?.addEventListener("abort", onCallerAbort, { once: true });
          if (init?.signal?.aborted) onCallerAbort();

          return fetch(input, {
            ...init,
            signal: controller.signal,
          }).finally(() => {
            window.clearTimeout(timeoutId);
            init?.signal?.removeEventListener("abort", onCallerAbort);
          });
        },
      },
    }
  );

  return browserClient;
}
