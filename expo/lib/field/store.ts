import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { APP_VERSION } from "./appVersion";
import { nextPlotNumber } from "./areas";
import { helperSignOut } from "./helperSession";
import { farmerLink } from "./network";
import { keepMedia, loadAll, loadAreas, loadGrid, removeArea, removeRecord, saveArea as writeArea, saveGrid, saveRecord } from "./disk";
import {
  DEFAULT_CURRENCY, DEFAULT_MIN_SPACING_M, DEFAULT_PAYMENT_MONTHS, farmerStats, helperList, mergeGrid, newId, PLANT_RES,
  validCurrency, validMonths, validRate, validSpacing, type GridUpdate,
} from "./rules";
import { mayRecordLand, type AppInfo } from "./release";
import type { AreaRecord, Farmer, FieldRecord, Helper, RecordKind, SharedGrid } from "./types";

export type Language = "en" | "fil";
export interface Settings {
  /** The farmer signed in right now; empty when nobody is. */
  farmerId: string;
  language: Language;
  /** Everyone who has signed in on this phone. */
  farmers: Farmer[];
  /** When the signed-in farmer last signed in or confirmed it is still them. */
  activeSince: number | null;
  /** Someone picked the language on this phone. Until then the registration screens open in Filipino. */
  languageChosen?: boolean;
  /** The app version "what is new" was last shown for. */
  seenVersion?: string;
  /** The newest app the back office offers, as last heard. */
  appInfo?: AppInfo | null;
  /** The person said "later" to this version at this time. */
  updateSnooze?: { version: string; at: number } | null;
}

interface State {
  ready: boolean;
  /** True once whoever holds the phone has passed the start screen since the app opened. Never kept. */
  entered: boolean;
  records: FieldRecord[];
  /** Every plot drawn on this phone, by any farmer. */
  areas: AreaRecord[];
  settings: Settings;
  /** Cells registered by any farmer, as last downloaded. Kept on the phone so blocking works with no internet. */
  taken: Set<string>;
  minSpacingM: number;
  gridUpdatedAt: number | null;
  /** Null until the server has sent BST's amount per clump. */
  ratePerClump: number | null;
  currency: string;
  paymentMonths: number;
  /** BST's facilitators and ambassadors, as last downloaded. */
  helpers: Helper[];
}

const SETTINGS_KEY = "bst-field/settings";
let grid: SharedGrid = { cells: [], cursor: null, minSpacingM: DEFAULT_MIN_SPACING_M, updatedAt: null };
let state: State = {
  ready: false,
  entered: false,
  records: [],
  areas: [],
  settings: { farmerId: "", language: "en", farmers: [], activeSince: null },
  taken: new Set(),
  minSpacingM: DEFAULT_MIN_SPACING_M,
  gridUpdatedAt: null,
  ratePerClump: null,
  currency: DEFAULT_CURRENCY,
  paymentMonths: DEFAULT_PAYMENT_MONTHS,
  helpers: [],
};
const listeners = new Set<() => void>();

const gridView = (g: SharedGrid) => ({
  taken: new Set(g.cells),
  minSpacingM: g.minSpacingM,
  gridUpdatedAt: g.updatedAt,
  ratePerClump: g.ratePerClump ?? null,
  currency: g.currency ?? DEFAULT_CURRENCY,
  paymentMonths: g.paymentMonths ?? DEFAULT_PAYMENT_MONTHS,
  helpers: g.helpers ?? [],
});

/** Give records that have no farmer yet to this one. Each is rewritten on the phone before it counts. */
async function claimUnowned(records: FieldRecord[], farmerId: string) {
  for (let i = 0; i < records.length; i++) {
    if (records[i].farmerId) continue;
    const next = { ...records[i], farmerId };
    try {
      await saveRecord(next);
      records[i] = next;
    } catch {
      // The record stays as it was and is tried again next time.
    }
  }
}

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const getState = () => state;
export function useField(): State {
  return useSyncExternalStore(subscribe, getState, getState);
}

let starting: Promise<void> | null = null;
/** Read everything saved on the phone. Safe to call more than once. */
export function initStore(): Promise<void> {
  starting ??= (async () => {
    let settings = state.settings;
    let fresh = false;
    try {
      const raw = await AsyncStorage.getItem(SETTINGS_KEY);
      if (raw) settings = { ...settings, ...JSON.parse(raw) };
      // A phone the app was just installed on has nothing new to be told about.
      else fresh = true;
    } catch {
      // Defaults stand.
    }
    if (!Array.isArray(settings.farmers)) settings.farmers = [];
    let changed = false;
    if (fresh) {
      settings = { ...settings, seenVersion: APP_VERSION };
      changed = true;
    }
    // A Farmer ID typed into an earlier version of the app stays signed in.
    if (settings.farmerId && !settings.farmers.some((f) => f.id === settings.farmerId)) {
      settings = { ...settings, farmers: [...settings.farmers, { id: settings.farmerId, name: "", addedAt: Date.now() }], activeSince: Date.now() };
      changed = true;
    }
    if (changed) await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)).catch(() => {});
    const records = await loadAll();
    records.sort((a, b) => b.createdAt - a.createdAt);
    // Records from before farmers signed in belong to the one Farmer ID the phone had.
    if (settings.farmerId) await claimUnowned(records, settings.farmerId);
    let areas: AreaRecord[] = [];
    try {
      areas = await loadAreas();
    } catch {
      // The plots stay on the phone and are read again next time the app opens.
    }
    try {
      const saved = await loadGrid();
      if (saved) {
        grid = {
          cells: saved.cells.filter((c) => typeof c === "string"),
          cursor: typeof saved.cursor === "string" ? saved.cursor : null,
          minSpacingM: validSpacing(saved.minSpacingM) ? saved.minSpacingM : DEFAULT_MIN_SPACING_M,
          updatedAt: typeof saved.updatedAt === "number" ? saved.updatedAt : null,
          ratePerClump: validRate(saved.ratePerClump) ? saved.ratePerClump : null,
          currency: validCurrency(saved.currency) ? saved.currency : DEFAULT_CURRENCY,
          paymentMonths: validMonths(saved.paymentMonths) ? saved.paymentMonths : DEFAULT_PAYMENT_MONTHS,
          helpers: helperList(saved.helpers) ?? [],
        };
      }
    } catch {
      // Without the list the phone still blocks the farmer's own cells and keeps the default distance.
    }
    set({ ready: true, records, areas, settings, ...gridView(grid) });
  })();
  return starting;
}

export async function updateSettings(patch: Partial<Settings>) {
  const settings = { ...state.settings, ...patch };
  set({ settings });
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

/** The server's bookmark for the shared list, sent back so only changes are downloaded. */
export const gridCursor = () => grid.cursor;

/** Fold a download of registered cells into the phone's list and keep it on the phone. */
export async function applyGrid(update: GridUpdate, farmerId = "") {
  const next = mergeGrid(grid, update, Date.now());
  await saveGrid(next);
  grid = next;
  set(gridView(next));
  const stats = farmerId ? farmerStats(update.farmer, Date.now()) : null;
  const known = state.settings.farmers.find((f) => f.id === farmerId);
  if (!stats || !known) return;
  const patch: Partial<Farmer> = { stats };
  const link = farmerLink(update.farmer);
  if (link) {
    // "Not a farmer" comes from the app check; the cell list may not know it and must not undo it.
    if (!(link.role === "farmer" && known.role === "user")) patch.role = link.role;
    // The server's link is the one that counts. A choice made on this phone that has not gone up yet is kept until it has.
    if (link.helper !== undefined && !(known.helper && !known.helperSent)) {
      patch.helper = link.helper;
      patch.helperSent = link.helper != null;
      if (link.helper) patch.helperRefused = false;
    }
  }
  await patchFarmer(farmerId, patch);
}

/** Change what the phone knows about someone who signed in on it. */
export async function patchFarmer(id: string, patch: Partial<Farmer>) {
  if (!state.settings.farmers.some((f) => f.id === id)) return;
  await updateSettings({ farmers: state.settings.farmers.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
}

/**
 * The farmer says who helped them sign up. It can be said once: after the server holds a link, only BST can change it.
 */
export async function setHelper(farmerId: string, helper: { id: string; name: string }) {
  const farmer = state.settings.farmers.find((f) => f.id === farmerId);
  if (!farmer || (farmer.helper && farmer.helperSent) || helper.id === farmerId) return;
  await patchFarmer(farmerId, { helper, helperSent: false, helperRefused: false });
}

/** The farmer signed in right now, or null. */
export function activeFarmer(s: State = state): Farmer | null {
  return s.settings.farmers.find((f) => f.id === s.settings.farmerId) ?? null;
}

/** Sign a farmer in on this phone. Works with no internet; the server checks the ID when records arrive. */
export async function signIn(input: { id: string; name: string; temporary?: boolean; helper?: { id: string; name: string } }) {
  const { helper, ...who } = input;
  // A helper's private pages never stay open for the next person.
  if (input.id !== state.settings.farmerId) void helperSignOut();
  const known = state.settings.farmers.find((f) => f.id === input.id);
  const farmer: Farmer = { ...known, ...who, name: input.name || known?.name || "", addedAt: known?.addedAt ?? Date.now() };
  // Who helped is said once: a link the server already holds, or an earlier answer on this phone, stays.
  if (helper && known?.helper == null && helper.id !== input.id) {
    farmer.helper = helper;
    farmer.helperSent = false;
    farmer.helperRefused = false;
  }
  const farmers = [...state.settings.farmers.filter((f) => f.id !== input.id), farmer];
  await updateSettings({ farmers, farmerId: input.id, activeSince: Date.now() });
  set({ entered: true });
  // Anything recorded before sign-in existed belongs to the first farmer who signs in.
  const records = [...state.records];
  await claimUnowned(records, input.id);
  set({ records });
}

/**
 * A Facilitator or Ambassador who has just signed in with their BST account becomes the person holding the phone.
 * Their ID, name and role are the back office's own. Their sign-in stays: it is theirs.
 */
export async function enterAsHelper(person: { id: string; name: string; role: "facilitator" | "ambassador" }, enter = true) {
  const known = state.settings.farmers.find((f) => f.id === person.id);
  const farmer: Farmer = { ...known, id: person.id, name: person.name || known?.name || "", addedAt: known?.addedAt ?? Date.now(), role: person.role };
  const farmers = [...state.settings.farmers.filter((f) => f.id !== person.id), farmer];
  await updateSettings({ farmers, farmerId: person.id, activeSince: Date.now() });
  // Someone who has just registered stays on the start screen until they tap on.
  if (enter) set({ entered: true });
}

/** Nothing is removed: the farmer's records stay on the phone under their ID until they are sent. */
export async function signOut() {
  await updateSettings({ farmerId: "", activeSince: null });
  set({ entered: false });
  void helperSignOut();
}

/**
 * Someone who has just registered with an invite code becomes the phone's farmer. Only their BST ID and name are kept.
 * The back office has already assigned them to their helper, so they are not asked who helped them.
 * The start screen stays until they tap on.
 */
export async function keepRegistered(person: { farmerId: string; name: string; facilitator: { id: string; name: string } | null }) {
  void helperSignOut();
  const farmer: Farmer = {
    id: person.farmerId, name: person.name, addedAt: Date.now(), role: "farmer",
    helper: person.facilitator, helperSent: person.facilitator != null, helperRefused: false,
  };
  const farmers = [...state.settings.farmers.filter((f) => f.id !== farmer.id), farmer];
  await updateSettings({ farmers, farmerId: farmer.id, activeSince: Date.now() });
}

/**
 * Take someone off this phone who registered here on another person's phone and recorded nothing on it:
 * their name must not stay behind. Someone with records or plots on the phone is only signed out.
 */
export async function forgetRegistered(id: string) {
  const used = state.records.some((r) => r.farmerId === id) || state.areas.some((a) => a.farmerId === id);
  const farmers = used ? state.settings.farmers : state.settings.farmers.filter((f) => f.id !== id);
  await updateSettings({ farmers, ...(state.settings.farmerId === id ? { farmerId: "", activeSince: null } : {}) });
  set({ entered: false });
}

/** The farmer confirmed the phone is still in their hands. */
export async function confirmStillMe() {
  set({ entered: true });
  await updateSettings({ activeSince: Date.now() });
}

export interface NewRecord {
  kind: RecordKind;
  cell: string;
  cellLat: number;
  cellLng: number;
  deviceLat: number;
  deviceLng: number;
  accuracyM: number | null;
  altitudeM: number | null;
  note?: string;
  media?: { uri: string; mime: string; extension: string };
}

/** Resolves only once the record, and its photo or video, are safely on the phone. */
export async function addRecord(input: NewRecord): Promise<FieldRecord> {
  const { media, ...rest } = input;
  const farmerId = state.settings.farmerId;
  // Every record must belong to a farmer: nothing is recorded while nobody is signed in.
  if (!farmerId) throw new Error("no_farmer");
  // Land is recorded by farmers, Facilitators and Ambassadors only.
  if (!mayRecordLand(activeFarmer()?.role)) throw new Error("not_allowed");
  const id = newId();
  const rec: FieldRecord = { ...rest, id, farmerId, resolution: PLANT_RES, createdAt: Date.now(), sync: "waiting", attempts: 0 };
  if (media) {
    rec.mediaName = `${id}.${media.extension}`;
    rec.mime = media.mime;
    await keepMedia(media.uri, rec.mediaName);
  }
  await saveRecord(rec);
  set({ records: [rec, ...state.records] });
  return rec;
}

export async function patchRecord(id: string, patch: Partial<FieldRecord>) {
  const current = state.records.find((r) => r.id === id);
  if (!current) return;
  const next = { ...current, ...patch };
  await saveRecord(next);
  set({ records: state.records.map((r) => (r.id === id ? next : r)) });
}

/** Only ever called after the two delete confirmations. */
export async function deleteRecords(ids: string[]) {
  const gone = new Set(ids);
  for (const rec of state.records.filter((r) => gone.has(r.id))) await removeRecord(rec);
  set({ records: state.records.filter((r) => !gone.has(r.id)) });
}

export interface PlotInput {
  /** The plot being changed; leave out for a new one. */
  id?: string;
  boundary: { lat: number; lng: number }[];
  areaM2: number;
  spacingM: number;
  cells: string[];
  skipped: number;
  deviceLat: number;
  deviceLng: number;
  accuracyM: number | null;
}

/** Save a new plot or a changed one. Resolves only once it is safely on the phone; it then waits to be sent again. */
export async function savePlot(input: PlotInput): Promise<AreaRecord> {
  const farmerId = state.settings.farmerId;
  if (!farmerId) throw new Error("no_farmer");
  // Land is recorded by farmers, Facilitators and Ambassadors only.
  if (!mayRecordLand(activeFarmer()?.role)) throw new Error("not_allowed");
  const { id, ...rest } = input;
  const current = id ? state.areas.find((a) => a.id === id && a.farmerId === farmerId) : undefined;
  const now = Date.now();
  const area: AreaRecord = current
    ? { ...current, ...rest, updatedAt: now, revision: current.revision + 1, sync: "waiting", refused: undefined }
    : { ...rest, id: newId(), farmerId, number: nextPlotNumber(state.areas, farmerId), createdAt: now, updatedAt: now, revision: 1, sync: "waiting", attempts: 0 };
  await writeArea(area);
  set({ areas: current ? state.areas.map((a) => (a.id === area.id ? area : a)) : [...state.areas, area] });
  return area;
}

export async function patchPlot(id: string, patch: Partial<AreaRecord>) {
  const current = state.areas.find((a) => a.id === id);
  if (!current) return;
  const next = { ...current, ...patch };
  await writeArea(next);
  set({ areas: state.areas.map((a) => (a.id === id ? next : a)) });
}

/** Take a plot off the phone for good: one never sent, or a deleted one the server has confirmed. */
export async function dropPlot(id: string) {
  await removeArea(id);
  set({ areas: state.areas.filter((a) => a.id !== id) });
}

/**
 * A plot the farmer deleted while it was being sent: the server took it, the phone no longer has it. It comes back
 * emptied and marked deleted, and waits until the server has removed it too.
 */
export async function takeBackPlot(sent: AreaRecord, heldCells: number) {
  if (state.areas.some((a) => a.id === sent.id)) return;
  const gone: AreaRecord = { ...sent, deleted: true, cells: [], sync: "waiting", updatedAt: Date.now(), revision: sent.revision + 1, sentCells: heldCells, refused: undefined, attempts: 0 };
  await writeArea(gone);
  set({ areas: [...state.areas, gone] });
}

/**
 * Only ever called after the two delete confirmations. A plot the server holds is kept, emptied and marked deleted,
 * until the server has been told, so its bamboo places are given free there too.
 */
export async function deletePlot(id: string) {
  const current = state.areas.find((a) => a.id === id);
  if (!current) return;
  if (current.sentCells == null && current.sync !== "sent") return dropPlot(id);
  await patchPlot(id, { deleted: true, cells: [], sync: "waiting", updatedAt: Date.now(), revision: current.revision + 1, sentCells: current.sentCells ?? current.cells.length });
}
