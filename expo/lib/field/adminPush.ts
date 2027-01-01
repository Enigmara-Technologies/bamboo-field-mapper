import { AppState, Platform } from "react-native";

import { isAdminAlert, leavePlan, tokenPlan } from "./admin";
import { failed, registerToken, removeToken, savePrefs } from "./adminApi";
import { ADMIN_CHANNEL, prepareAlerts } from "./alarm";
import { helperNow, setLeaveHook } from "./helperSession";
import { Notifications } from "./native";
import { secureDelete, secureGet, secureSet } from "./secure";
import { fn, PUBLIC_KEY } from "./server";

/**
 * Phone alerts for BST's admins. Nothing here runs for farmers, Facilitators or Ambassadors, and the phone asks for
 * permission only after an admin taps "Enable phone alerts". The delivery token is the phone's own FCM token: it is
 * kept in protected storage, sent only to BST's admin service, and never logged, shown or copied. No device
 * identifier is collected.
 */
export type PushAvailability = "ready" | "web" | "android_only" | "missing";
export type EnableResult = "ok" | "denied" | "blocked" | "no_service" | "offline" | "failed" | "ended" | "not_admin";

// The token this phone registered for the admin who switched alerts on here.
const TOKEN = "bst_admin_push_token";
// Set when that admin left and the back office could not be told: the phone still has to be taken off the list.
const LEFT = "bst_admin_push_left";

export function pushAvailability(): PushAvailability {
  if (Platform.OS !== "android") return "android_only";
  return Notifications ? "ready" : "missing";
}

export async function phoneRegistered(): Promise<boolean> {
  return (await secureGet(TOKEN)) != null && (await secureGet(LEFT)) == null;
}

const leftListeners = new Set<() => void>();
/** Told when an admin left and this phone could not be taken off the alert list yet. */
export function onLeftBehind(listener: () => void) {
  leftListeners.add(listener);
  return () => {
    leftListeners.delete(listener);
  };
}
const tapListeners = new Set<() => void>();
/** Told when someone taps an admin alert. */
export function onAlertTap(listener: () => void) {
  tapListeners.add(listener);
  return () => {
    tapListeners.delete(listener);
  };
}

/** Give up the phone's token at Firebase itself, so the copy the back office may still hold stops working. */
async function dropDeviceToken(): Promise<boolean> {
  if (!Notifications) return false;
  try {
    await Notifications.unregisterForNotificationsAsync();
    return true;
  } catch {
    return false;
  }
}

/** A phone an admin left without internet is taken off as soon as it can be. Never registers anything. */
async function finishLeaving(): Promise<boolean> {
  if ((await secureGet(LEFT)) == null) return true;
  if (!(await dropDeviceToken())) return false;
  await secureDelete(TOKEN);
  await secureDelete(LEFT);
  return true;
}

async function deviceToken(): Promise<string | null> {
  if (!Notifications) return null;
  const got = await Notifications.getDevicePushTokenAsync();
  return got.type === "android" && typeof got.data === "string" && got.data ? got.data : null;
}

async function ensureChannel() {
  await Notifications?.setNotificationChannelAsync(ADMIN_CHANNEL, {
    name: "BST admin activity",
    importance: Notifications.AndroidImportance.HIGH,
    sound: "default",
  });
}

/**
 * The admin tapped "Enable phone alerts" and read what they are for: make the channel, let Android ask, register
 * this phone, and only then switch the alerts on.
 */
export async function enableOnThisPhone(): Promise<EnableResult> {
  if (pushAvailability() !== "ready" || !Notifications) return "failed";
  const session = helperNow();
  if (session.status !== "in" || session.admin !== true) return "not_admin";
  try {
    // A token a previous admin left behind never goes to this account.
    if (!(await finishLeaving())) return "offline";
    prepareAlerts();
    await ensureChannel();
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) {
      if (!permission.canAskAgain) return "blocked";
      permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted) return permission.canAskAgain ? "denied" : "blocked";
    }
    let token: string | null;
    try {
      token = await deviceToken();
    } catch {
      // This app file was built without BST's alert service, or the phone has no Google services.
      return "no_service";
    }
    if (!token) return "no_service";
    const registered = await registerToken(token);
    if (failed(registered)) return registered.problem === "offline" || registered.problem === "ended" || registered.problem === "not_admin" ? registered.problem : "failed";
    await secureSet(TOKEN, token);
    const saved = await savePrefs(registered, { enabled: true });
    if (saved && failed(saved)) return saved.problem === "offline" ? "offline" : "failed";
    return "ok";
  } catch {
    return "failed";
  }
}

/** Take this phone off the signed-in admin's alert list. Other phones and other admins are not touched. */
export async function disableOnThisPhone(): Promise<"ok" | "offline" | "failed"> {
  const token = await secureGet(TOKEN);
  if (!token) return "ok";
  const removed = await removeToken(token);
  if (failed(removed)) return removed.problem === "offline" ? "offline" : "failed";
  await secureDelete(TOKEN);
  return "ok";
}

let refreshing = false;
/** Android may replace the token at any time: the signed-in admin's registration follows it. */
export async function refreshToken(device?: string): Promise<void> {
  const session = helperNow();
  if (refreshing || !Notifications || session.status !== "in" || session.admin !== true) return;
  refreshing = true;
  try {
    if ((await secureGet(LEFT)) != null) return;
    const stored = await secureGet(TOKEN);
    if (!stored || !(await Notifications.getPermissionsAsync()).granted) return;
    const plan = tokenPlan(stored, device ?? (await deviceToken()));
    if (!plan.register) return;
    const registered = await registerToken(plan.register);
    if (failed(registered)) return;
    await secureSet(TOKEN, plan.register);
    if (plan.remove) await removeToken(plan.remove);
  } catch {
    // Tried again the next time the alert settings open.
  } finally {
    refreshing = false;
  }
}

async function removeWith(bearer: string, token: string): Promise<boolean> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 15000);
  try {
    const res = await fetch(fn("field-admin"), {
      method: "POST",
      headers: { apikey: PUBLIC_KEY, Authorization: `Bearer ${bearer}`, "content-type": "application/json" },
      body: JSON.stringify({ action: "push_token_remove", token }),
      signal: abort.signal,
    });
    return res.status === 200;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

let started = false;
/** Once, when the app opens. Asks for nothing and registers nothing. */
export function initAdminPush() {
  if (started) return;
  started = true;
  setLeaveHook({
    wants: async () => (await secureGet(TOKEN)) != null,
    // The account leaves this phone: sign-out, another person signing in, or the sign-in ending.
    run: async (bearer) => {
      const stored = await secureGet(TOKEN);
      const plan = leavePlan(stored, stored != null && bearer != null && (await removeWith(bearer, stored)));
      if (plan === "nothing") return;
      if (plan === "forget") {
        await secureDelete(TOKEN);
        await secureDelete(LEFT);
        return;
      }
      // The back office could not be told. The token is given up on the phone itself; if that fails too, it is tried again.
      await secureSet(LEFT, "1");
      if (!(await finishLeaving())) leftListeners.forEach((l) => l());
    },
  });
  if (!Notifications || Platform.OS !== "android") return;
  // Shows an admin alert in the open app only to a signed-in admin.
  prepareAlerts();
  void finishLeaving();
  AppState.addEventListener("change", (s) => {
    if (s === "active") void finishLeaving();
  });
  Notifications.addPushTokenListener((next) => {
    if (next.type === "android" && typeof next.data === "string" && next.data) void refreshToken(next.data);
  });
  const tapped = (data: unknown) => {
    if (isAdminAlert(data)) tapListeners.forEach((l) => l());
  };
  let last: string | null = null;
  const seen = (response: { notification: { request: { identifier: string; content: { data?: unknown } } } } | null) => {
    if (!response || response.notification.request.identifier === last) return;
    last = response.notification.request.identifier;
    tapped(response.notification.request.content.data);
  };
  Notifications.addNotificationResponseReceivedListener(seen);
  // The app was closed and the tap opened it.
  Notifications.getLastNotificationResponseAsync().then(seen).catch(() => {});
}
