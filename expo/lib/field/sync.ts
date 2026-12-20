import { useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

import { mediaUri } from "./disk";
import { waitingToSend } from "./rules";
import { getState, patchRecord } from "./store";
import type { FieldRecord } from "./types";

// The Bamboo Synergy Technologies server. The key is the public one that ships in that project's web pages.
const SERVER = "https://c--3ea619f9-8fa1-4221-9195-0134bbbfee6c-prod.lovable.cloud";
const INTAKE_URL = `${SERVER}/functions/v1/field-intake`;
const PUBLIC_KEY = "sb_publishable_FhZNAz8f91XWWlf0FGxmvg_OqhBFaiy";

export type SyncPhase = "idle" | "sending" | "offline" | "serverNotReady" | "needsFarmerId" | "refused";
export interface SyncState {
  phase: SyncPhase;
  lastSuccess: number | null;
}

let sync: SyncState = { phase: "idle", lastSuccess: null };
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
function set(next: Partial<SyncState>) {
  sync = { ...sync, ...next };
  listeners.forEach((l) => l());
}
export function useSync(): SyncState {
  return useSyncExternalStore(subscribe, () => sync, () => sync);
}

type Outcome = "sent" | "offline" | "serverNotReady" | "refused";

async function upload(rec: FieldRecord, farmerId: string): Promise<Outcome> {
  const { mediaName, sync: _sync, sentAt: _sentAt, attempts: _attempts, ...payload } = rec;
  const form = new FormData();
  form.append("record", JSON.stringify({ ...payload, farmerId, platform: Platform.OS }));
  if (mediaName) {
    const uri = mediaUri(mediaName);
    if (Platform.OS === "web") {
      const blob = await (await fetch(uri)).blob();
      (form as unknown as { append(name: string, value: unknown, fileName: string): void }).append("file", blob, mediaName);
    } else {
      form.append("file", { uri, name: mediaName, type: rec.mime ?? "application/octet-stream" } as unknown as Blob);
    }
  }
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), mediaName ? 300000 : 30000);
  try {
    const res = await fetch(INTAKE_URL, { method: "POST", headers: { apikey: PUBLIC_KEY }, body: form, signal: abort.signal });
    if (res.status === 404) return "serverNotReady";
    if (!res.ok) return "refused";
    // Only the server's own confirmation of this exact record counts as sent.
    const body = (await res.json().catch(() => null)) as { ok?: boolean; id?: string } | null;
    return body?.ok === true && body.id === rec.id ? "sent" : "refused";
  } catch {
    return "offline";
  } finally {
    clearTimeout(timer);
  }
}

let running = false;
/** Upload what is waiting, oldest first. A record is marked sent only after the server confirms it; nothing is ever removed here. */
export async function runSync(): Promise<void> {
  const { ready, records, settings } = getState();
  if (running || !ready) return;
  const waiting = waitingToSend(records);
  if (!waiting.length) {
    set({ phase: "idle" });
    return;
  }
  if (!settings.farmerId.trim()) {
    set({ phase: "needsFarmerId" });
    return;
  }
  running = true;
  set({ phase: "sending" });
  let end: SyncPhase = "idle";
  try {
    for (const rec of waiting) {
      const outcome = await upload(rec, settings.farmerId.trim());
      if (outcome === "sent") {
        await patchRecord(rec.id, { sync: "sent", sentAt: Date.now() });
        set({ lastSuccess: Date.now() });
        continue;
      }
      if (outcome === "refused") {
        await patchRecord(rec.id, { attempts: rec.attempts + 1 });
        end = "refused";
        continue;
      }
      end = outcome;
      break;
    }
  } finally {
    running = false;
    set({ phase: end });
  }
}

let started = false;
/** Try again whenever the app comes to the front and every 45 seconds while it is open. */
export function startAutoSync() {
  if (started) return;
  started = true;
  runSync();
  AppState.addEventListener("change", (s) => {
    if (s === "active") runSync();
  });
  setInterval(runSync, 45000);
}
