import { useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

import { mediaUri } from "./disk";
import { rejectReason, waitingToSend, type GridUpdate } from "./rules";
import { applyGrid, getState, gridCursor, patchRecord } from "./store";
import type { FieldRecord, RejectReason } from "./types";

// The Bamboo Synergy Technologies server. The key is the public one that ships in that project's web pages.
const SERVER = "https://c--3ea619f9-8fa1-4221-9195-0134bbbfee6c-prod.lovable.cloud";
const INTAKE_URL = `${SERVER}/functions/v1/field-intake`;
const GRID_URL = `${SERVER}/functions/v1/field-grid`;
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

type Outcome = "sent" | "offline" | "serverNotReady" | "refused" | { rejected: RejectReason };

async function upload(rec: FieldRecord, farmerId: string): Promise<Outcome> {
  const { mediaName, sync: _sync, sentAt: _sentAt, attempts: _attempts, ...payload } = rec;
  const { settings } = getState();
  const farmer = settings.farmers.find((f) => f.id === farmerId);
  const form = new FormData();
  // Each record goes out under the farmer who made it, whoever holds the phone now. No name or phone details are sent.
  form.append("record", JSON.stringify({ ...payload, farmerId, farmerTemporary: farmer?.temporary === true, platform: Platform.OS }));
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
    const body = (await res.json().catch(() => null)) as { ok?: boolean; id?: string; reason?: unknown } | null;
    if (res.status === 409) {
      // Another farmer's bamboo got there first. Only a clear answer about this exact record counts.
      const reason = rejectReason(body?.reason);
      return rec.kind === "spot" && reason && body?.id === rec.id ? { rejected: reason } : "refused";
    }
    if (!res.ok) return "refused";
    // Only the server's own confirmation of this exact record counts as sent.
    return body?.ok === true && body.id === rec.id ? "sent" : "refused";
  } catch {
    return "offline";
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Download the cells other farmers registered and the planting distance, a page at a time.
 * Needs no Farmer ID and changes nothing the farmer recorded.
 */
async function pullGrid(farmerId: string): Promise<"ok" | "offline" | "serverNotReady" | "refused"> {
  for (let page = 0; page < 200; page++) {
    const cursor = gridCursor();
    const query = [cursor ? `since=${encodeURIComponent(cursor)}` : "", farmerId ? `farmerId=${encodeURIComponent(farmerId)}` : ""].filter(Boolean).join("&");
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 30000);
    try {
      const res = await fetch(query ? `${GRID_URL}?${query}` : GRID_URL, { headers: { apikey: PUBLIC_KEY }, signal: abort.signal });
      if (res.status === 404) return "serverNotReady";
      if (!res.ok) return "refused";
      const body = (await res.json().catch(() => null)) as (GridUpdate & { ok?: unknown; more?: unknown }) | null;
      if (body?.ok !== true) return "refused";
      await applyGrid(body, farmerId);
      // Stop unless the server says there is more and moved its bookmark on.
      if (body.more !== true || gridCursor() === cursor) return "ok";
    } catch {
      return "offline";
    } finally {
      clearTimeout(timer);
    }
  }
  return "ok";
}

let running = false;
/** Upload what is waiting, oldest first. A record is marked sent only after the server confirms it; nothing is ever removed here. */
export async function runSync(): Promise<void> {
  const { ready, records, settings } = getState();
  if (running || !ready) return;
  const waiting = waitingToSend(records);
  const farmerId = settings.farmerId.trim();
  running = true;
  let end: SyncPhase = "idle";
  try {
    // First what others registered, so the phone blocks those cells as early as it can.
    const pulled = await pullGrid(farmerId);
    if (!waiting.length) {
      end = pulled === "offline" ? "offline" : "idle";
      return;
    }
    if (pulled === "offline") {
      end = "offline";
      return;
    }
    set({ phase: "sending" });
    let sentSpot = false;
    for (const rec of waiting) {
      if (!rec.farmerId) {
        // Recorded before anyone signed in: it waits for the first farmer to sign in.
        end = "needsFarmerId";
        continue;
      }
      const outcome = await upload(rec, rec.farmerId);
      if (typeof outcome === "object") {
        await patchRecord(rec.id, { sync: "rejected", rejectReason: outcome.rejected, attempts: rec.attempts + 1 });
        sentSpot = true;
        continue;
      }
      if (outcome === "sent") {
        await patchRecord(rec.id, { sync: "sent", sentAt: Date.now() });
        set({ lastSuccess: Date.now() });
        if (rec.kind === "spot") sentSpot = true;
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
    // Pick up at once whatever the server now holds, including the spots it just turned down.
    if (sentSpot) await pullGrid(farmerId);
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
