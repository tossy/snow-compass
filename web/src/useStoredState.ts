import { useEffect, useState } from "react";

/** useState that survives reloads. Falls back to `initial` when storage is unavailable. */
export function useStoredState(key: string, initial: string): [string, (value: string) => void] {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) ?? initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Private browsing: the choice just does not persist.
    }
  }, [key, value]);
  return [value, setValue];
}
