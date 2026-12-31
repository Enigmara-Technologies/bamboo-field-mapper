import { useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

import { mediaUri } from "./disk";
import { tr } from "../i18n";
import { chime, ring } from "./alarm";
import { plotAfterSend, plotAnswer, waitingPlots } from "./areas";
import { linkAnswer, NETWORK_FRESH_MS, parseNetwork } from "./network";
import { checkApp } from "./appCheck";
import { fn, PUBLIC_KEY } from "./server";
import { connectionStep, rejectReason, waitingToSend, type GridUpdate } from "./rules";
import { applyGrid, dropPlot, takeBackPlot, getState, gridCursor, patchFarmer, patchPlot, patchRecord } from "./store";
import type { AreaRecord, FieldRecord, RejectReason } from "./types";

const INTAKE_URL = fn("field-intake");
const AREA_URL = fn("field-area");
const GRID_URL = fn("field-grid");
const LINK_URL = fn("field-link");
const NETWORK_URL = fn("field-network");

export type SyncPhase = "idle" | "sending" | "offline" | "serverNotReady" | "needsFarmerId" | "refused";
export interface SyncState {
  phase: SyncPhase;
  lastSuccess: number | null;
  /** Whether the server answered the last time the phone looked. Null until the first look. */
  online: boolean | null;
  /** The "internet is back" question is open. */
  ask: boolean;
  /** The farmer is looking at the progress panel. */
  watching: boolean;
  /** While records go up: how many of this run are dealt with, and how much of the current one is up (0 to 1). */
  progress: { done: number; total: number; part: number } | null;
  /** How the last run the farmer started ended. */
  result: { sent: number; left: number } | null;
}

let sync: SyncState = { phase: "idle", lastSuccess: null, online: null, ask: false, watching: false, progress: null, result: null };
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

/** One upload. Gives up only when nothing has moved for a minute, so a long video on a slow line still gets through. */
function post(url: string, body: FormData | string, onPart: (part: number) => void): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let stall: ReturnType<typeof setTimeout>;
    const alive = () => {
      clearTimeout(stall);
      stall = setTimeout(() => xhr.abort(), 60000);
    };
    const fail = () => {
      clearTimeout(stall);
      reject(new Error("network"));
    };
    xhr.open("POST", url);
    xhr.setRequestHeader("apikey", PUBLIC_KEY);
    if (typeof body === "string") xhr.setRequestHeader("Content-Type", "application/json");
    xhr.upload.onprogress = (e) => {
      alive();
      if (e.lengthComputable && e.total > 0) onPart(e.loaded / e.total);
    };
    xhr.onprogress = alive;
    xhr.onload = () => {
      clearTimeout(stall);
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // An answer that is not JSON confirms nothing.
      }
      resolve({ status: xhr.status, body });
    };
    xhr.onerror = fail;
    xhr.onabort = fail;
    alive();
    xhr.send(body);
  });
}

async function upload(rec: FieldRecord, farmerId: string, onPart: (part: number) => void): Promise<Outcome> {
  const { mediaName, sync: _sync, sentAt: _sentAt, attempts: _attempts, ...payload } = rec;
  const { settings } = getState();
  const farmer = settings.farmers.find((f) => f.id === farmerId);
  try {
    const form = new FormData();
    // Each record goes out under the farmer who made it, whoever holds the phone now. No phone number or device ID is sent.
    form.append(
      "record",
      JSON.stringify({ ...payload, farmerId, farmerName: farmer?.name || undefined, farmerTemporary: farmer?.temporary === true, platform: Platform.OS }),
    );
    if (mediaName) {
      const uri = mediaUri(mediaName);
      if (Platform.OS === "web") {
        const blob = await (await fetch(uri)).blob();
        (form as unknown as { append(name: string, value: unknown, fileName: string): void }).append("file", blob, mediaName);
      } else {
        form.append("file", { uri, name: mediaName, type: rec.mime ?? "application/octet-stream" } as unknown as Blob);
      }
    }
    const res = await post(INTAKE_URL, form, onPart);
    if (res.status === 404) return "serverNotReady";
    const body = res.body as { ok?: boolean; id?: string; reason?: unknown } | null;
    if (res.status === 409) {
      // Another farmer's bamboo got there first. Only a clear answer about this exact record counts.
      const reason = rejectReason(body?.reason);
      return rec.kind === "spot" && reason && body?.id === rec.id ? { rejected: reason } : "refused";
    }
    if (res.status < 200 || res.status >= 300) return "refused";
    // Only the server's own confirmation of this exact record counts as sent.
    return body?.ok === true && body.id === rec.id ? "sent" : "refused";
  } catch {
    return "offline";
  }
}

/**
 * One plot goes up whole: its outline and every clump in it, in a single request. The server keeps the newest version,
 * gives free the places an older version had, and names the clumps it turned down.
 */
async function uploadPlot(area: AreaRecord, onPart: (part: number) => void): Promise<"sent" | "offline" | "serverNotReady" | "refused"> {
  const { sync: _sync, sentAt: _sentAt, sentCells: _sentCells, refused: _refused, attempts: _attempts, number, ...payload } = area;
  const farmer = getState().settings.farmers.find((f) => f.id === area.farmerId);
  try {
    const res = await post(
      AREA_URL,
      JSON.stringify({
        area: { ...payload, plotNumber: number, deleted: area.deleted === true, farmerName: farmer?.name || undefined, farmerTemporary: farmer?.temporary === true, platform: Platform.OS },
      }),
      onPart,
    );
    if (res.status === 404) return "serverNotReady";
    if (res.status < 200 || res.status >= 300) return "refused";
    const answer = plotAnswer(res.body, area);
    if (!answer) return "refused";
    const next = plotAfterSend(area, getState().areas.find((a) => a.id === area.id));
    if (next === "nothing") return "sent";
    if (next === "takeBack") {
      // Deleted on the phone while it went up: the server is told to remove it in the next round.
      await takeBackPlot(area, area.cells.length - answer.refused.length);
      again = true;
      return "sent";
    }
    if (next === "drop") {
      await dropPlot(area.id);
      return "sent";
    }
    const turnedDown = new Set(answer.refused);
    const cells = turnedDown.size ? area.cells.filter((c) => !turnedDown.has(c)) : area.cells;
    await patchPlot(area.id, { sync: "sent", sentAt: Date.now(), cells, sentCells: cells.length, refused: area.cells.length - cells.length || undefined });
    return "sent";
  } catch {
    return "offline";
  }
}

/** Everything still to upload: records and plots. */
export function waitingCount(): number {
  const { records, areas } = getState();
  return waitingToSend(records).length + waitingPlots(areas).length;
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

/**
 * Tell the server who helped each farmer sign up. A few bytes, so it needs no agreement from the farmer.
 * The link counts as sent only when the server confirms it for that farmer; the server keeps the first one it was given.
 */
async function pushLinks(): Promise<void> {
  for (const farmer of getState().settings.farmers) {
    if (!farmer.helper || farmer.helperSent) continue;
    try {
      const res = await post(
        LINK_URL,
        JSON.stringify({ farmerId: farmer.id, farmerName: farmer.name || undefined, farmerTemporary: farmer.temporary === true, facilitatorId: farmer.helper.id }),
        () => {},
      );
      // The server is not ready for this yet: the choice waits on the phone.
      if (res.status === 404) return;
      const reason = (res.body as { reason?: unknown } | null)?.reason;
      if (res.status === 422 && (reason === "facilitator_unknown" || reason === "self")) {
        // Nobody at BST has that ID: the farmer is asked again.
        await patchFarmer(farmer.id, { helper: undefined, helperSent: false, helperRefused: true });
        continue;
      }
      const answer = res.status >= 200 && res.status < 300 ? linkAnswer(res.body, farmer.id) : null;
      if (answer) await patchFarmer(farmer.id, { helper: answer.helper, helperSent: answer.helper != null, helperRefused: false });
    } catch {
      return;
    }
  }
}

/** Download what the server counts for a facilitator's or ambassador's farmers. */
async function pullNetwork(farmerId: string): Promise<"ok" | "offline" | "serverNotReady" | "refused"> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 30000);
  try {
    const res = await fetch(`${NETWORK_URL}?id=${encodeURIComponent(farmerId)}`, { headers: { apikey: PUBLIC_KEY }, signal: abort.signal });
    if (res.status === 404) return "serverNotReady";
    if (!res.ok) return "refused";
    const network = parseNetwork(await res.json().catch(() => null), Date.now());
    if (!network) return "refused";
    await patchFarmer(farmerId, { network, role: network.role });
    return "ok";
  } catch {
    return "offline";
  } finally {
    clearTimeout(timer);
  }
}

/** The signed-in facilitator or ambassador asked for their network again. */
export function refreshNetwork(): Promise<"ok" | "offline" | "serverNotReady" | "refused"> {
  const id = getState().settings.farmerId;
  return id ? pullNetwork(id) : Promise.resolve("refused");
}

let running = false;
let again = false;
// The farmer said yes to sending on this connection. Losing the connection ends it.
let agreed = false;

/**
 * Look for the server: download what other farmers registered, then upload what is waiting, oldest first, when the farmer agreed.
 * A record is marked sent only after the server confirms it; nothing is ever removed here.
 */
export async function runSync(force = false): Promise<void> {
  const { ready, settings } = getState();
  if (!ready) return;
  if (running) {
    // A look is under way: the farmer's own "send now" follows straight after it.
    if (force) again = true;
    return;
  }
  const farmerId = settings.farmerId.trim();
  running = true;
  let end: SyncPhase = "idle";
  let sent = 0;
  let started = false;
  try {
    // First what others registered, so the phone blocks those cells as early as it can.
    const pulled = await pullGrid(farmerId);
    // The newest app, the person's role and whether the terms changed: a few bytes, asked without waiting.
    if (pulled !== "offline") void checkApp(farmerId);
    if (pulled === "ok") {
      await pushLinks();
      const me = getState().settings.farmers.find((f) => f.id === farmerId);
      if (me && (me.role === "facilitator" || me.role === "ambassador") && Date.now() - (me.network?.at ?? 0) > NETWORK_FRESH_MS) await pullNetwork(farmerId);
    }
    const waiting = waitingToSend(getState().records);
    // "Online" means BST's server answered: only then is there anything to send to.
    const online = pulled === "ok" || pulled === "refused";
    const plots = waitingPlots(getState().areas);
    const total = waiting.length + plots.length;
    const step = connectionStep(sync.online, agreed, online, total);
    agreed = force ? pulled !== "offline" : step.agreed;
    const ask = !force && (step.ask || (sync.ask && online && total > 0));
    set({ online, ask });
    if (step.ask && !force) ring(tr("netBackTitle"), tr("netBackBody").replace("{n}", String(total)));
    if (pulled === "offline" || pulled === "serverNotReady") {
      end = pulled;
      return;
    }
    if (!total || !agreed) return;
    started = true;
    set({ phase: "sending", progress: { done: 0, total, part: 0 }, result: null });
    let sentSpot = false;
    let done = 0;
    let shown = 0;
    let stopped = false;
    for (const rec of waiting) {
      if (!rec.farmerId) {
        // Recorded before anyone signed in: it waits for the first farmer to sign in.
        end = "needsFarmerId";
        set({ progress: { done: ++done, total, part: 0 } });
        continue;
      }
      const outcome = await upload(rec, rec.farmerId, (part) => {
        // A few updates a second are enough for the bar.
        if (Date.now() - shown < 250) return;
        shown = Date.now();
        set({ progress: { done, total, part } });
      });
      if (typeof outcome === "object") {
        await patchRecord(rec.id, { sync: "rejected", rejectReason: outcome.rejected, attempts: rec.attempts + 1 });
        sentSpot = true;
      } else if (outcome === "sent") {
        await patchRecord(rec.id, { sync: "sent", sentAt: Date.now() });
        set({ lastSuccess: Date.now() });
        sent++;
        if (rec.kind === "spot") sentSpot = true;
      } else if (outcome === "refused") {
        await patchRecord(rec.id, { attempts: rec.attempts + 1 });
        end = "refused";
      } else {
        end = outcome;
        stopped = true;
        break;
      }
      set({ progress: { done: ++done, total, part: 0 } });
    }
    // Plots go up after single spots, so a spot marked by hand is never turned down for a plot drawn around it.
    for (const area of stopped ? [] : plots) {
      const outcome = await uploadPlot(area, (part) => {
        if (Date.now() - shown < 250) return;
        shown = Date.now();
        set({ progress: { done, total, part } });
      });
      if (outcome === "sent") {
        set({ lastSuccess: Date.now() });
        sent++;
        sentSpot = true;
      } else if (outcome === "refused") {
        await patchPlot(area.id, { attempts: area.attempts + 1 });
        end = "refused";
      } else {
        end = outcome;
        break;
      }
      set({ progress: { done: ++done, total, part: 0 } });
    }
    // Pick up at once whatever the server now holds, including the spots it just turned down.
    if (sentSpot) await pullGrid(farmerId);
  } finally {
    running = false;
    if (end === "offline") {
      agreed = false;
      set({ online: false });
    }
    if (started) {
      const left = waitingCount();
      set({ phase: end, progress: null, result: { sent, left } });
      // Only a send the farmer started rings when it is done; a single spot going up by itself stays quiet.
      if (force && sent && !left) chime(tr("sentAllTitle"), tr("sentAllBody").replace("{n}", String(sent)));
    } else {
      set({ phase: end });
    }
    if (again) {
      again = false;
      void runSync(true);
    }
  }
}

/** The farmer asked to send: from the "internet is back" question or a Send now button. Opens the progress panel. */
export function sendNow() {
  set({ ask: false, watching: true, result: null });
  void runSync(true);
}

/** "Later": nothing is sent until the farmer asks, or the phone finds the server again after losing it. */
export function later() {
  set({ ask: false });
}

export function closeSyncPanel() {
  set({ watching: false, result: null });
}

let started = false;
/** Look for the server when the app comes to the front and every 45 seconds; every 15 seconds while records wait with no connection. */
export function startAutoSync() {
  if (started) return;
  started = true;
  runSync();
  AppState.addEventListener("change", (s) => {
    if (s === "active") runSync();
  });
  let beat = 0;
  setInterval(() => {
    beat++;
    const eager = sync.online !== true && waitingCount() > 0;
    if (eager || beat % 3 === 0) runSync();
  }, 15000);
}
