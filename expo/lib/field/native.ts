import { requireOptionalNativeModule } from "expo";
import type * as CameraModule from "expo-camera";
import type * as DocumentPickerModule from "expo-document-picker";
import type * as ImageManipulatorModule from "expo-image-manipulator";
import type * as ImagePickerModule from "expo-image-picker";
import type * as LocationModule from "expo-location";
import type * as NotificationsModule from "expo-notifications";
import type * as PrintModule from "expo-print";
import type * as SecureStoreModule from "expo-secure-store";
import type * as SharingModule from "expo-sharing";
import { Platform } from "react-native";

// Loaded only where the installed app has them, so a missing module shows a message instead of closing the app.
export const Location: typeof LocationModule | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExpoLocation") ? require("expo-location") : null;

export const ImagePicker: typeof ImagePickerModule | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExponentImagePicker") ? require("expo-image-picker") : null;

// Sound and banner when internet is back. Without it the phone still vibrates and asks on screen.
export const Notifications: typeof NotificationsModule | null =
  Platform.OS !== "web" && requireOptionalNativeModule("ExpoNotificationScheduler") ? require("expo-notifications") : null;

// Reads a helper's printed invite code. Without it the code is typed.
export const Camera: typeof CameraModule | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExpoCamera") ? require("expo-camera") : null;

// Cuts the profile photo to size and removes what the camera wrote into it.
export const ImageManipulator: typeof ImageManipulatorModule | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExpoImageManipulator") ? require("expo-image-manipulator") : null;

// The phone's protected storage, for a helper's sign-in. Without it the helper signs in again each time the app opens.
export const SecureStore: typeof SecureStoreModule | null =
  Platform.OS !== "web" && requireOptionalNativeModule("ExpoSecureStore") ? require("expo-secure-store") : null;

// Prints the badge. Without it the badge is shown on the screen only.
export const Print: typeof PrintModule | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExpoPrint") ? require("expo-print") : null;

// Hands the badge to another app as a PDF, for a print shop or a message.
export const Sharing: typeof SharingModule | null =
  Platform.OS !== "web" && requireOptionalNativeModule("ExpoSharing") ? require("expo-sharing") : null;

// Picks a document for the file vault. Without it a document can still be photographed.
export const DocumentPicker: typeof DocumentPickerModule | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExpoDocumentPicker") ? require("expo-document-picker") : null;

export { Mapbox } from "./mapbox";

// Android's satellite counter; reports nothing on iPhone and in the browser.
export { satellitesAvailable, watchSatellites, type Satellites } from "../../modules/bst-gnss";
