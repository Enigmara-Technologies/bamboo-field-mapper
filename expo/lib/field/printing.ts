import * as FS from "expo-file-system/legacy";

import { Print, Sharing } from "./native";

// A4 in the printer's points.
const A4 = { width: 595, height: 842 };

/** Whether this phone can print, and hand a PDF to another app. */
export const canPrint = Print != null;
export const canShare = Print != null && Sharing != null;

/** Open the phone's print dialog for a page. "cancelled" counts as fine: the person closed the dialog. */
export async function printPage(html: string): Promise<"ok" | "missing" | "failed"> {
  if (!Print) return "missing";
  try {
    await Print.printAsync({ html, ...A4 });
    return "ok";
  } catch (e) {
    // Closing the dialog is not a failure.
    return /cancel|did not complete/i.test(String(e)) ? "ok" : "failed";
  }
}

/** Make a PDF of the page and hand it to another app. The file is removed again afterwards. */
export async function sharePage(html: string, title: string): Promise<"ok" | "missing" | "failed"> {
  if (!Print || !Sharing) return "missing";
  let uri: string | undefined;
  try {
    uri = (await Print.printToFileAsync({ html, ...A4 })).uri;
    await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: title, UTI: "com.adobe.pdf" });
    return "ok";
  } catch {
    return "failed";
  } finally {
    if (uri) await FS.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }
}
