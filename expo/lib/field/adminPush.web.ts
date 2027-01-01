// The browser preview cannot receive BST's phone alerts: they exist in the Android app only.
export type PushAvailability = "ready" | "web" | "android_only" | "missing";
export type EnableResult = "ok" | "denied" | "blocked" | "no_service" | "offline" | "failed" | "ended" | "not_admin";
export const pushAvailability = (): PushAvailability => "web";
export function initAdminPush() {}
export async function phoneRegistered(): Promise<boolean> {
  return false;
}
export async function enableOnThisPhone(): Promise<EnableResult> {
  return "failed";
}
export async function disableOnThisPhone(): Promise<"ok" | "offline" | "failed"> {
  return "failed";
}
export async function refreshToken(): Promise<void> {}
export function onLeftBehind(_listener: () => void) {
  return () => {};
}
export function onAlertTap(_listener: () => void) {
  return () => {};
}
