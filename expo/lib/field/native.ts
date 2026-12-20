import { requireOptionalNativeModule } from "expo";
import type * as ImagePickerModule from "expo-image-picker";
import type * as LocationModule from "expo-location";
import type * as NotificationsModule from "expo-notifications";
import { Platform } from "react-native";

// Loaded only where the installed app has them, so a missing module shows a message instead of closing the app.
export const Location: typeof LocationModule | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExpoLocation") ? require("expo-location") : null;

export const ImagePicker: typeof ImagePickerModule | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExponentImagePicker") ? require("expo-image-picker") : null;

// Sound and banner when internet is back. Without it the phone still vibrates and asks on screen.
export const Notifications: typeof NotificationsModule | null =
  Platform.OS !== "web" && requireOptionalNativeModule("ExpoNotificationScheduler") ? require("expo-notifications") : null;

export { Mapbox } from "./mapbox";

// Android's satellite counter; reports nothing on iPhone and in the browser.
export { satellitesAvailable, watchSatellites, type Satellites } from "../../modules/bst-gnss";
