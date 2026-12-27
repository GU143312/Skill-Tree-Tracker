// A browser may allow the app but disable persistent storage.
// The current tab can still authenticate and switch languages.
export function localValue(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function storeLocal(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // In-memory state remains valid for this tab.
  }
}
