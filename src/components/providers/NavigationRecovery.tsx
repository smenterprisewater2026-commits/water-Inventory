"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { resetBodyScrollLock } from "@/lib/scroll-lock";

const RELOAD_GUARD_KEY = "aquatrack_chunk_reload_at";
const RELOAD_COOLDOWN_MS = 15_000;

function isStaleDeploymentError(reason: unknown): boolean {
  const text =
    reason instanceof Error
      ? `${reason.name} ${reason.message}`
      : typeof reason === "string"
      ? reason
      : "";
  const lower = text.toLowerCase();
  return (
    lower.includes("chunkloaderror") ||
    lower.includes("loading chunk") ||
    lower.includes("failed to find server action") ||
    lower.includes("cannot read properties of undefined (reading 'call')")
  );
}

function triggerSingleReload() {
  if (typeof window === "undefined") return;
  try {
    const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || "0");
    if (Date.now() - last < RELOAD_COOLDOWN_MS) return;
    sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // Continue with reload even if sessionStorage is restricted.
  }
  window.location.reload();
}

/**
 * Prevents the "app stops navigating until manual reload" issue caused by:
 * 1. Leaked document.body.style.overflow locks across mobile route changes.
 * 2. Stale JS chunks / Server Action hashes after a new Vercel deployment.
 */
export function NavigationRecovery() {
  const pathname = usePathname();

  // Always clear any leaked body scroll lock when navigating to a new route.
  React.useEffect(() => {
    resetBodyScrollLock();
  }, [pathname]);

  React.useEffect(() => {
    const onError = (event: ErrorEvent) => {
      if (isStaleDeploymentError(event.error || event.message)) {
        triggerSingleReload();
      }
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (isStaleDeploymentError(event.reason)) {
        triggerSingleReload();
      }
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, []);

  return null;
}
