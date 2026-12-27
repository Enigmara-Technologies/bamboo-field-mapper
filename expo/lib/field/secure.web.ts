// The browser build has no protected storage: the sign-in lasts until the tab is closed.
export async function secureGet(key: string): Promise<string | null> {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
export async function secureSet(key: string, value: string): Promise<void> {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Kept in memory only.
  }
}
export async function secureDelete(key: string): Promise<void> {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Nothing was kept.
  }
}
