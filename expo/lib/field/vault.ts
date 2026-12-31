import type { Locale } from "./invite";

/** One document in a person's file vault at BST. The list is fetched for the signed-in person and never kept on the phone. */
export interface VaultFile {
  id: string;
  title: string;
  name: string;
  type: string;
  size: number | null;
  path: string;
  at: number;
  /** Someone else shared it with this person: it can be opened, never removed. */
  shared: boolean;
  sharedBy: string | null;
  /** Put there by a teammate. Only that teammate may remove it. */
  teamUpload: boolean;
  uploadedBy: string;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function parseFiles(rows: unknown): VaultFile[] {
  const list: VaultFile[] = [];
  for (const r of Array.isArray(rows) ? (rows as (Record<string, unknown> | null)[]) : []) {
    const id = str(r?.id);
    const path = str(r?.file_path);
    if (!r || !id || !path) continue;
    list.push({
      id, path, name: str(r.file_name), title: str(r.title) || str(r.file_name), type: str(r.file_type),
      size: typeof r.file_size === "number" && r.file_size >= 0 ? r.file_size : null,
      at: Date.parse(str(r.created_at)) || 0,
      shared: r.shared_with_me === true, sharedBy: r.shared_with_me === true ? str(r.uploader_email) || null : null,
      teamUpload: r.team_upload === true, uploadedBy: str(r.uploaded_by),
    });
  }
  return list;
}

/** The person's own documents and those shared with them, newest first, each once. */
export function mergeFiles(own: VaultFile[], received: VaultFile[]): VaultFile[] {
  const seen = new Set(own.map((f) => f.id));
  return [...own, ...received.filter((f) => !seen.has(f.id))].sort((a, b) => b.at - a.at);
}

/** A person may remove only what they put into their own vault themselves. */
export function mayRemove(file: VaultFile, uid: string): boolean {
  return !file.shared && !file.teamUpload && file.uploadedBy === uid && file.path.split("/")[0] === uid;
}

/** The kinds of document, as the back office names them. */
export const VAULT_CATEGORIES = ["Land title", "Tax declaration", "Community clearance", "Lease or stewardship agreement", "Identity document", "Land evidence", "Other"] as const;
export type VaultCategory = (typeof VAULT_CATEGORIES)[number];

const EXTENSIONS = ["pdf", "doc", "docx", "xls", "xlsx", "jpg", "jpeg", "png", "webp", "txt", "csv"];
export const VAULT_MIME = [
  "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/jpeg", "image/png", "image/webp", "text/plain", "text/csv",
];
/** The vault takes documents, sheets, pictures and text files. */
export function allowedFile(name: string): boolean {
  const dot = name.lastIndexOf(".");
  return dot > 0 && EXTENSIONS.includes(name.slice(dot + 1).toLowerCase());
}

/** Where a person's own document is stored: always under their own folder. */
export function vaultPath(uid: string, unique: string, name: string): string {
  return `${uid}/${unique}-${name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
}

export const VAULT_CONSENT_VERSION = "vault-upload-consent-v1";

/** What the back office records about an upload, with the person's confirmation that they may share the document. */
export function vaultRow(input: { uid: string; path: string; name: string; size: number | null; type: string; category: VaultCategory; locale: Locale }) {
  return {
    user_id: input.uid, uploaded_by: input.uid, team_upload: false,
    file_name: input.name, file_path: input.path, file_size: input.size, file_type: input.type || "application/octet-stream",
    title: `${input.category} — ${input.name}`, description: input.category,
    permission_confirmed: true, permission_confirmation_version: VAULT_CONSENT_VERSION, permission_confirmation_language: input.locale,
  };
}

/** Nothing is uploaded until the person has confirmed they have the owner's permission. */
export function canUploadVault(confirmed: boolean, files: number, busy: boolean): boolean {
  return confirmed && files > 0 && !busy;
}

/** The documents still to go up: one that already arrived is never sent a second time. */
export function leftToUpload<T extends { uri: string }>(files: T[], done: readonly string[]): T[] {
  return files.filter((f) => !done.includes(f.uri));
}

export function formatSize(bytes: number | null): string {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
