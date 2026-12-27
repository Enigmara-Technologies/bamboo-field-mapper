import { SecureStore } from "./native";

// A helper's sign-in is kept only in the phone's protected storage, never in the app's ordinary storage.
export async function secureGet(key: string): Promise<string | null> {
  try {
    return SecureStore ? await SecureStore.getItemAsync(key) : null;
  } catch {
    return null;
  }
}
export async function secureSet(key: string, value: string): Promise<void> {
  try {
    await SecureStore?.setItemAsync(key, value);
  } catch {
    // The helper stays signed in until the app closes.
  }
}
export async function secureDelete(key: string): Promise<void> {
  try {
    await SecureStore?.deleteItemAsync(key);
  } catch {
    // Nothing was kept.
  }
}
