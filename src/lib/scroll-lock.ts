let lockCount = 0;
let previousOverflow = "";

/**
 * Reference-counted body scroll lock so stacked dialogs, sheets, and mobile
 * route transitions can never leave document.body permanently stuck with
 * overflow: hidden.
 */
export function lockBodyScroll(): void {
  if (typeof document === "undefined") return;
  if (lockCount === 0) {
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  lockCount += 1;
}

export function unlockBodyScroll(): void {
  if (typeof document === "undefined") return;
  if (lockCount > 0) {
    lockCount -= 1;
  }
  if (lockCount === 0) {
    document.body.style.overflow = previousOverflow || "";
    previousOverflow = "";
  }
}

export function resetBodyScrollLock(): void {
  if (typeof document === "undefined") return;
  lockCount = 0;
  document.body.style.overflow = "";
  previousOverflow = "";
}
