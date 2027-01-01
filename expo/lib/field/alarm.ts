import { Platform, Vibration } from "react-native";

import { success } from "../haptics";
import { mayShowAlert } from "./admin";
import { helperNow } from "./helperSession";
import { Notifications } from "./native";

const CHANNEL = "sync";
/** Android's channel for the alerts BST's admins opt in to. The back office sends to this name. */
export const ADMIN_CHANNEL = "admin-activity";
let handling = false;
let prepared = false;

/**
 * How a notice is shown while the app is open. The phone's own notices (internet is back, all sent) always show:
 * the farmer may be looking at the land, not the screen. An alert meant for BST's admins shows only while an admin
 * is signed in on this phone.
 */
export function prepareAlerts() {
  if (!Notifications || handling) return;
  handling = true;
  Notifications.setNotificationHandler({
    handleNotification: async (notice) => {
      const session = helperNow();
      const show = mayShowAlert(notice.request.content.data, { signedIn: session.status === "in", admin: session.admin });
      return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
    },
  });
}

async function prepare() {
  if (!Notifications || prepared) return;
  prepared = true;
  prepareAlerts();
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: "Sending records",
      importance: Notifications.AndroidImportance.HIGH,
      sound: "default",
      vibrationPattern: [0, 500, 250, 500],
    });
  }
}

export type AlertsState = "granted" | "ask" | "denied" | "missing";

/** Whether the phone may ring for the app. "missing": this version of the app has no notifications in it. */
export async function alertsState(): Promise<AlertsState> {
  if (!Notifications) return "missing";
  try {
    const p = await Notifications.getPermissionsAsync();
    return p.granted ? "granted" : p.canAskAgain ? "ask" : "denied";
  } catch {
    return "missing";
  }
}

/** Shows the phone's own question. Call it only after the app explained what the sound is for. */
export async function askAlerts(): Promise<boolean> {
  if (!Notifications) return false;
  try {
    await prepare();
    const p = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
    return p.granted;
  } catch {
    return false;
  }
}

async function notify(title: string, body: string) {
  if (!Notifications) return;
  try {
    await prepare();
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    await Notifications.scheduleNotificationAsync({
      identifier: "bst-sync",
      content: { title, body, sound: true },
      trigger: Platform.OS === "android" ? { channelId: CHANNEL } : null,
    });
  } catch {
    // The question on screen and the vibration still reach the farmer.
  }
}

/** Internet is back and records are waiting: vibrate hard and ring. */
export function ring(title: string, body: string) {
  Vibration.vibrate([0, 500, 250, 500, 250, 500]);
  void notify(title, body);
}

/** Everything reached the server. */
export function chime(title: string, body: string) {
  success();
  void notify(title, body);
}
