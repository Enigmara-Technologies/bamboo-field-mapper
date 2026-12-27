import * as FS from "expo-file-system/legacy";
import { Platform } from "react-native";

import { currentBadge, parseBadges, type Badge } from "./badge";
import { authed, helperPass } from "./helperSession";
import type { Locale } from "./invite";
import { newId } from "./rules";
import { PUBLIC_KEY, SERVER } from "./server";
import { mergeFiles, parseFiles, vaultPath, vaultRow, type VaultCategory, type VaultFile } from "./vault";

/**
 * What belongs to a signed-in Facilitator's or Ambassador's BST account: the badge BST issued and the file vault.
 * All of it is fetched for the signed-in person and held on the screen only; nothing here is written to the phone.
 */
type Problem = { problem: "offline" | "failed" };
const BUCKET = "user-files";
const object = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export interface BadgeView {
  badge: Badge | null;
  /** A short-lived address of the person's own photo. */
  photoUrl: string | null;
}
export async function loadBadge(): Promise<BadgeView | Problem> {
  const [rows, me] = await Promise.all([
    authed("/rest/v1/representative_badges?select=*&order=issued_at.desc", { method: "GET" }),
    authed("/functions/v1/team-invitations", { body: { action: "my_representative" } }),
  ]);
  if (rows === "offline" || me === "offline") return { problem: "offline" };
  if (rows === "ended" || me === "ended" || rows.status !== 200) return { problem: "failed" };
  const url = (me.body as { member?: { photo_url?: unknown } | null } | null)?.member?.photo_url;
  return { badge: currentBadge(parseBadges(rows.body), Date.now()), photoUrl: typeof url === "string" && url.startsWith("https://") ? url : null };
}

export interface VaultView {
  files: VaultFile[];
  /** BST decides who may add documents. */
  canUpload: boolean;
  uid: string;
}
export async function loadVault(): Promise<VaultView | Problem> {
  const who = await helperPass();
  if (who === "offline") return { problem: "offline" };
  if (who === "ended") return { problem: "failed" };
  const [own, received, allowed] = await Promise.all([
    authed(`/rest/v1/user_files?select=*&user_id=eq.${who.uid}&order=created_at.desc`, { method: "GET" }),
    authed("/rest/v1/rpc/received_vault_files", { body: {} }),
    authed("/rest/v1/rpc/can_upload_vault", { body: { _user_id: who.uid } }),
  ]);
  if (own === "offline" || received === "offline" || allowed === "offline") return { problem: "offline" };
  if (own === "ended" || received === "ended" || allowed === "ended" || own.status !== 200) return { problem: "failed" };
  return {
    files: mergeFiles(parseFiles(own.body), received.status === 200 ? parseFiles(received.body) : []),
    canUpload: allowed.status === 200 && allowed.body === true,
    uid: who.uid,
  };
}

/** A short-lived address to open one document with. */
export async function fileLink(file: VaultFile): Promise<string | "offline" | "failed"> {
  const res = await authed(`/storage/v1/object/sign/${BUCKET}/${object(file.path)}`, { body: { expiresIn: 300 } });
  if (res === "offline") return "offline";
  const signed = res === "ended" ? null : (res.body as { signedURL?: unknown } | null)?.signedURL;
  return typeof signed === "string" && signed.startsWith("/") ? `${SERVER}/storage/v1${signed}` : "failed";
}

/** A document the person picked or photographed, still on the phone. */
export interface Picked {
  uri: string;
  name: string;
  type: string;
  size: number | null;
}

async function putObject(path: string, file: Picked, token: string): Promise<number | null> {
  const url = `${SERVER}/storage/v1/object/${BUCKET}/${object(path)}`;
  const headers = { apikey: PUBLIC_KEY, Authorization: `Bearer ${token}`, "content-type": file.type || "application/octet-stream", "x-upsert": "false" };
  try {
    if (Platform.OS === "web") {
      const data = await (await fetch(file.uri)).blob();
      return (await fetch(url, { method: "POST", headers, body: data })).status;
    }
    // Sent straight from the file, so a large scan never has to fit into the phone's memory.
    return (await FS.uploadAsync(url, file.uri, { httpMethod: "POST", uploadType: FS.FileSystemUploadType.BINARY_CONTENT, headers })).status;
  } catch {
    return null;
  }
}

/** Put one document into the person's own vault. It counts only when the back office has both the file and its record. */
export async function uploadFile(file: Picked, category: VaultCategory, locale: Locale): Promise<"ok" | "offline" | "refused" | "failed"> {
  const who = await helperPass();
  if (who === "offline") return "offline";
  if (who === "ended") return "failed";
  const path = vaultPath(who.uid, newId(), file.name);
  const status = await putObject(path, file, who.token);
  if (status == null) return "offline";
  if (status === 400 || status === 403 || status === 413 || status === 415) return "refused";
  if (status < 200 || status >= 300) return "failed";
  const row = await authed("/rest/v1/user_files", { body: vaultRow({ uid: who.uid, path, name: file.name, size: file.size, type: file.type, category, locale }), headers: { Prefer: "return=minimal" } });
  if (row !== "offline" && row !== "ended" && row.status >= 200 && row.status < 300) return "ok";
  // A file without its record would be invisible: it is taken back.
  await authed(`/storage/v1/object/${BUCKET}/${object(path)}`, { method: "DELETE" });
  return row === "offline" ? "offline" : "failed";
}

/** Remove a document the person put into their own vault. */
export async function removeFile(file: VaultFile): Promise<"ok" | "offline" | "failed"> {
  const stored = await authed(`/storage/v1/object/${BUCKET}/${object(file.path)}`, { method: "DELETE" });
  if (stored === "offline") return "offline";
  if (stored === "ended" || (stored.status >= 300 && stored.status !== 404)) return "failed";
  const row = await authed(`/rest/v1/user_files?id=eq.${encodeURIComponent(file.id)}`, { method: "DELETE", headers: { Prefer: "return=representation" } });
  if (row === "offline") return "offline";
  return row !== "ended" && row.status >= 200 && row.status < 300 && Array.isArray(row.body) && row.body.length > 0 ? "ok" : "failed";
}

/** A picture as text, so the printed page carries it along. */
export function pictureAsText(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    fetch(url)
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error("no picture"))))
      .then((data) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(data);
      })
      .catch(() => resolve(null));
  });
}
