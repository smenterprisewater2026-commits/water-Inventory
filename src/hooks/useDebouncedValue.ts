"use client";

import * as React from "react";

/**
 * Returns a value that only updates after `delay` ms of stability.
 * Used to keep server-side search actions from firing on every keystroke.
 */
export function useDebouncedValue<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = React.useState(value);

  React.useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
