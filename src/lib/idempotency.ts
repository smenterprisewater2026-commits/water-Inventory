"use client";

import * as React from "react";

/**
 * Generates a collision-resistant idempotency key safe for mobile browsers.
 */
export function generateIdempotencyKey(prefix = "req"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

/**
 * Synchronous in-flight mutex + stable per-attempt idempotency key manager.
 *
 * Prevents double-taps / double-clicks on mobile from dispatching duplicate
 * Server Action requests before React flushes `isSubmitting = true`.
 * Reuses the same idempotency key across retries of a failed attempt, and
 * rotates the key only after success or an explicit `resetKey()`.
 */
export function useIdempotentSubmit(prefix: string) {
  const inFlightRef = React.useRef(false);
  const keyRef = React.useRef<string | null>(null);

  const getKey = React.useCallback((): string => {
    if (!keyRef.current) {
      keyRef.current = generateIdempotencyKey(prefix);
    }
    return keyRef.current;
  }, [prefix]);

  const resetKey = React.useCallback(() => {
    keyRef.current = null;
  }, []);

  const tryAcquire = React.useCallback((): boolean => {
    if (inFlightRef.current) return false;
    inFlightRef.current = true;
    return true;
  }, []);

  const release = React.useCallback(() => {
    inFlightRef.current = false;
  }, []);

  return { inFlightRef, getKey, resetKey, tryAcquire, release };
}
