import * as FS from "expo-file-system/legacy";
import { Platform } from "react-native";

import { base64Bytes, cropBox } from "./invite";
import { ImageManipulator, ImagePicker } from "./native";

export type PortraitResult =
  | { photo: string }
  | { problem: "cancelled" | "denied" | "missing" | "failed" | "tooLarge" };

/** Take away a file the camera or the photo tools left behind. */
async function discard(uri: string | undefined) {
  if (!uri || Platform.OS === "web" || !uri.startsWith("file:")) return;
  await FS.deleteAsync(uri, { idempotent: true }).catch(() => {});
}

/**
 * A profile photo for registration, from the camera or the phone's pictures: cut to the wanted shape from the middle,
 * made small and written afresh, so nothing the camera recorded about place or time goes along. It is returned
 * as text for sending and exists nowhere else: every file made on the way is removed.
 */
export async function makePortrait(from: "camera" | "library", spec: { width: number; height: number; maxBytes: number }): Promise<PortraitResult> {
  if (!ImagePicker || !ImageManipulator) return { problem: "missing" };
  let original: string | undefined;
  const made: string[] = [];
  try {
    if (from === "camera") {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return { problem: "denied" };
    }
    const options = { mediaTypes: ["images"] as ["images"], quality: 1, exif: false };
    const picked = from === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (picked.canceled || !picked.assets[0]) return { problem: "cancelled" };
    original = picked.assets[0].uri;
    const tools = ImageManipulator.ImageManipulator;
    // Drawn once first: only then is the picture's real width and height known, the right way up.
    const whole = await tools.manipulate(original).renderAsync();
    const cut = await tools.manipulate(whole).crop(cropBox(whole.width, whole.height, spec.width, spec.height)).resize({ width: spec.width, height: spec.height }).renderAsync();
    whole.release();
    try {
      for (const compress of [0.8, 0.6, 0.4]) {
        const saved = await cut.saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress, base64: true });
        made.push(saved.uri);
        if (saved.base64 && base64Bytes(saved.base64) <= spec.maxBytes) return { photo: saved.base64 };
      }
      return { problem: "tooLarge" };
    } finally {
      cut.release();
    }
  } catch {
    return { problem: "failed" };
  } finally {
    await discard(original);
    for (const uri of made) await discard(uri);
  }
}
