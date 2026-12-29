/** One query parameter of the current URL, or null. */
export function readParam(key: string): string | null {
  return new URLSearchParams(window.location.search).get(key);
}

/** Replace the query string without adding a history entry. Empty values are left out. */
export function writeParams(params: Record<string, string>): void {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== ""));
  const text = query.toString();
  window.history.replaceState(null, "", `${window.location.pathname}${text ? `?${text}` : ""}`);
}
